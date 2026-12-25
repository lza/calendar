import { createHash, randomBytes } from "node:crypto";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { db } from "@/lib/db/client";
import { sendPasswordResetEmail } from "@/lib/password-reset-email";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { discardPasswordResetToken, reservePasswordResetToken } from "@/lib/security/password-reset";
import { reservePasswordResetEmail, recordPasswordResetEmailOutcome } from "@/lib/security/password-reset-email-control";
import { z } from "zod";

export const runtime = "nodejs";
const requestSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()).refine((value) => value.length <= 254) }).strict();
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function POST(request: Request) {
  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "forgot-password:ip", identifier: "$ip", limit: 10, windowMs: 60 * 60 * 1000 },
  ]);
  if (ipLimit) return ipLimit;

  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }
  const body = bodyResult.value;
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: "请输入有效的邮箱地址" }, { status: 422 });

  const emailLimit = await enforceAuthRateLimit(request, [
    { scope: "forgot-password:email", identifier: parsed.data.email, limit: 3, windowMs: 60 * 60 * 1000 },
  ]);
  if (emailLimit) return emailLimit;

  try {
    const users = await prisma.$queryRaw<Array<{ id: string; email: string | null; authScheme: string | null }>>`
      SELECT u."id", u."email", c."authScheme"
      FROM "User" u
      LEFT JOIN "UserCredential" c ON c."userId" = u."id"
      WHERE u."email" = ${parsed.data.email}
      LIMIT 1
    `;
    const user = users[0];
    // Keep the public response identical, but do not issue a legacy reset
    // token for an account whose primary credential is OPAQUE.
    if (user?.email && user.id && user.authScheme !== "OPAQUE") {
      const baseUrl = process.env.APP_URL;
      if (!baseUrl) throw new Error("APP_URL 未配置");

      const token = randomBytes(32).toString("hex");
      const tokenHash = hashToken(token);
      const reserved = await reservePasswordResetToken(db, {
        userId: user.id,
        tokenHash,
        expiresInMs: 30 * 60 * 1000,
      });

      if (reserved) {
        const resetUrl = new URL(`/reset-password?token=${encodeURIComponent(token)}`, baseUrl).toString();
        const emailReservation = await reservePasswordResetEmail(prisma);
        if (!emailReservation.allowed) {
          // The cooldown remains consumed, but an unsent token must not remain usable.
          await discardPasswordResetToken(db, { userId: user.id, tokenHash });
        } else {
          let delivered = false;
          try {
            await sendPasswordResetEmail(user.email, resetUrl);
            delivered = true;
          } catch {
            try {
              await recordPasswordResetEmailOutcome(prisma, emailReservation, false);
            } catch {
              console.error("Password reset email breaker state update failed");
            }
            // SMTP failures can be ambiguous: the relay may have accepted the
            // message before the connection timed out. Preserve this token so
            // a delivered link is not invalidated. It remains unguessable,
            // expires normally, and is replaced by the next permitted request.
            console.error("Password reset email delivery outcome uncertain");
          }

          // A successful SMTP handoff may already have delivered the link.
          // Preserve its token even if persisting the success outcome fails.
          if (delivered) {
            try {
              await recordPasswordResetEmailOutcome(prisma, emailReservation, true);
            } catch {
              console.error("Password reset email success state update failed");
            }
          }
        }
      }
    }
    return NextResponse.json({ message: "如果该邮箱已注册，你将收到一封密码重置邮件。请检查收件箱。" });
  } catch {
    console.error("Password recovery request failed");
    return NextResponse.json({ message: "如果该邮箱已注册，你将收到一封密码重置邮件。请检查收件箱。" });
  }
}
