import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { isCanonicalBase64, readLimitedJson } from "@/lib/security/read-limited-json";
import { completeOpaqueAccountRecovery } from "@/lib/security/opaque-account-recovery-completion";

export const runtime = "nodejs";

const requestSchema = z.object({
  challengeId: z.string().uuid(),
  registrationRecord: z.string().min(1).max(32768).refine(isCanonicalBase64),
}).strict();

const PROTOTYPE_ENABLED = process.env.OPAQUE_PROTOTYPE_ENABLED === "true";
const RECOVERY_OPAQUE_KEY_ID = "opaque-ristretto255-v1";

export async function POST(request: Request) {
  if (!PROTOTYPE_ENABLED) {
    return NextResponse.json({ message: "OPAQUE 原型接口尚未启用" }, { status: 404 });
  }

  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-recovery-registration-finish:ip", identifier: "$ip", limit: 5, windowMs: 15 * 60 * 1000 },
  ], db);
  if (ipLimit) return ipLimit;

  const body = await readLimitedJson(request, 40 * 1024);
  if (!body.ok) {
    return NextResponse.json(
      { message: body.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: body.reason === "too_large" ? 413 : 400 },
    );
  }
  const parsed = requestSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ message: "恢复注册结果不合法" }, { status: 422 });

  const challengeLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-recovery-registration-finish:challenge", identifier: parsed.data.challengeId, limit: 5, windowMs: 15 * 60 * 1000 },
  ], db);
  if (challengeLimit) return challengeLimit;

  const normalized = parsed.data.registrationRecord.replace(/-/g, "+").replace(/_/g, "/");
  const record = Buffer.from(normalized, "base64");
  if (record.length < 1 || record.length > 16 * 1024) {
    record.fill(0);
    return NextResponse.json({ message: "恢复注册结果不合法" }, { status: 422 });
  }

  try {
    const result = await completeOpaqueAccountRecovery(db, {
      challengeId: parsed.data.challengeId,
      registrationRecord: record,
      opaqueKeyId: RECOVERY_OPAQUE_KEY_ID,
      operationKey: "calendar.auth.opaque.recovery.registration.finish.post",
    });
    if (!result.ok) {
      return NextResponse.json({ message: "恢复注册挑战已失效，请重新发起恢复。" }, { status: 409 });
    }

    return NextResponse.json({
      success: true,
      message: "账号凭据已更新。请使用新凭据重新登录。",
      credentialVersion: result.credentialVersion,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("OPAQUE recovery registration finish failed");
    return NextResponse.json({ message: "暂时无法完成账号恢复，请稍后重试。" }, { status: 503 });
  } finally {
    record.fill(0);
  }
}
