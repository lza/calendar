import { after, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { user, userCredential } from "@/lib/db/schema";
import { db } from "@/lib/db/client";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { reservePasswordResetEmail, recordPasswordResetEmailOutcome } from "@/lib/security/password-reset-email-control";
import { startOpaqueAccountRecovery } from "@/lib/security/opaque-account-recovery-email";
import { sendOpaqueAccountRecoveryEmail } from "@/lib/opaque-account-recovery-email";

export const runtime = "nodejs";

const requestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()).refine((value) => value.length <= 254),
}).strict();

const PUBLIC_RESPONSE = {
  message: "如果该邮箱对应可用的 OPAQUE 账号，你将收到一封账号恢复确认邮件。请检查收件箱。",
};

export async function POST(request: Request) {
  if (process.env.OPAQUE_PROTOTYPE_ENABLED !== "true") {
    return NextResponse.json({ message: "Not found" }, { status: 404 });
  }

  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-recovery-start:ip", identifier: "$ip", limit: 10, windowMs: 60 * 60 * 1000 },
  ], db);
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
    { scope: "opaque-recovery-start:email", identifier: parsed.data.email, limit: 3, windowMs: 60 * 60 * 1000 },
  ], db);
  if (emailLimit) return emailLimit;

  // Run account lookup and SMTP work after returning the same public response
  // for unknown, legacy, and OPAQUE addresses. This avoids making SMTP latency
  // an account-enumeration signal on the request itself.
  after(async () => {
    try {
      const users = await db.select({
        id: user.id,
        authScheme: userCredential.authScheme,
        opaqueRecord: userCredential.opaqueRecord,
        opaqueKeyId: userCredential.opaqueKeyId,
      }).from(user).leftJoin(userCredential, eq(userCredential.userId, user.id))
        .where(eq(user.email, parsed.data.email)).limit(1);
      const account = users[0];
      if (
        !account ||
        account.authScheme !== "OPAQUE" ||
        !account.opaqueRecord ||
        !account.opaqueKeyId
      ) return;

      const baseUrl = process.env.APP_URL;
      if (!baseUrl) throw new Error("APP_URL is not configured");
      const emailReservation = await reservePasswordResetEmail(db);
      if (!emailReservation.allowed) return;

      const recovery = await startOpaqueAccountRecovery(db, { userId: account.id, operationKey: "calendar.auth.opaque.recovery.start.post" });
      if (!recovery) return;

      const link = new URL("/opaque-recovery/confirm", baseUrl);
      // Keep the bearer token in the URL fragment so it is not sent in HTTP
      // requests, server access logs, or Referer headers.
      link.hash = new URLSearchParams({ token: recovery.token }).toString();

      let delivered = false;
      try {
        await sendOpaqueAccountRecoveryEmail(recovery.email, link.toString());
        delivered = true;
      } catch {
        try {
          await recordPasswordResetEmailOutcome(db, emailReservation, false);
        } catch {
          console.error("OPAQUE recovery email breaker state update failed");
        }
        // SMTP delivery may be ambiguous; retain the token until expiry.
        console.error("OPAQUE recovery email delivery outcome uncertain");
      }
      if (delivered) {
        try {
          await recordPasswordResetEmailOutcome(db, emailReservation, true);
        } catch {
          console.error("OPAQUE recovery email success state update failed");
        }
      }
    } catch {
      console.error("OPAQUE account recovery start failed");
    }
  });

  return NextResponse.json(PUBLIC_RESPONSE, { headers: { "Cache-Control": "no-store" } });
}
