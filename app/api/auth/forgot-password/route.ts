import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { eq } from "drizzle-orm";
import { authAuditEvent, user, userCredential } from "@/lib/db/schema";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";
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
  const parsed = requestSchema.safeParse(bodyResult.value);
  if (!parsed.success) return NextResponse.json({ message: "请输入有效的邮箱地址" }, { status: 422 });

  const emailLimit = await enforceAuthRateLimit(request, [
    { scope: "forgot-password:email", identifier: parsed.data.email, limit: 3, windowMs: 60 * 60 * 1000 },
  ]);
  if (emailLimit) return emailLimit;

  let auditUserId: string | null = null;
  try {
    const users = await db.select({
      id: user.id, email: user.email, authScheme: userCredential.authScheme,
    }).from(user).leftJoin(userCredential, eq(userCredential.userId, user.id))
      .where(eq(user.email, parsed.data.email)).limit(1);
    const account = users[0];
    auditUserId = account?.id ?? null;
    if (account?.email && account.id && account.authScheme !== "OPAQUE") {
      const baseUrl = process.env.APP_URL;
      if (!baseUrl) throw new Error("APP_URL 未配置");
      const token = randomBytes(32).toString("hex");
      const tokenHash = hashToken(token);
      const reserved = await reservePasswordResetToken(db, {
        userId: account.id, tokenHash, expiresInMs: 30 * 60 * 1000,
      });
      if (reserved) {
        const resetUrl = new URL(`/reset-password?token=${encodeURIComponent(token)}`, baseUrl).toString();
        const emailReservation = await reservePasswordResetEmail(db);
        if (!emailReservation.allowed) {
          await discardPasswordResetToken(db, { userId: account.id, tokenHash });
        } else {
          let delivered = false;
          try {
            await sendPasswordResetEmail(account.email, resetUrl);
            delivered = true;
          } catch {
            try { await recordPasswordResetEmailOutcome(db, emailReservation, false); }
            catch { console.error("Password reset email breaker state update failed"); }
            console.error("Password reset email delivery outcome uncertain");
          }
          if (delivered) {
            try { await recordPasswordResetEmailOutcome(db, emailReservation, true); }
            catch { console.error("Password reset email success state update failed"); }
          }
        }
      }
    }
    await db.insert(authAuditEvent).values({
      id: randomUUID(), userId: auditUserId, eventType: "PASSWORD_RESET_REQUESTED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("PASSWORD_RESET_REQUESTED", { operationKey: "calendar.auth.forgotpassword.post" }),
    });
    return NextResponse.json({ message: "如果该邮箱已注册，你将收到一封密码重置邮件。请检查收件箱。" });
  } catch {
    try {
      await db.insert(authAuditEvent).values({
        id: randomUUID(), userId: auditUserId, eventType: "PASSWORD_RESET_REQUESTED", result: "FAILURE",
        metadata: buildAuthAuditMetadata("PASSWORD_RESET_REQUESTED", { operationKey: "calendar.auth.forgotpassword.post" }),
      });
    } catch { console.error("Password reset request audit persistence failed"); }
    console.error("Password recovery request failed");
    return NextResponse.json({ message: "如果该邮箱已注册，你将收到一封密码重置邮件。请检查收件箱。" });
  }
}
