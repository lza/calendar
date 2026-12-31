import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { finishOpaqueRegistrationChallenge } from "@/lib/security/opaque-registration";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { isCanonicalBase64, readLimitedJson } from "@/lib/security/read-limited-json";

export const runtime = "nodejs";

const requestSchema = z.object({
  challengeId: z.string().uuid(),
  registrationRecord: z.string()
    .min(1)
    .max(32768)
    .refine(isCanonicalBase64),
}).strict();

const PROTOTYPE_ENABLED = process.env.OPAQUE_PROTOTYPE_ENABLED === "true";

export async function POST(request: Request) {
  if (!PROTOTYPE_ENABLED) {
    return NextResponse.json({ message: "OPAQUE 原型接口尚未启用" }, { status: 404 });
  }

  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-register-finish:ip", identifier: "$ip", limit: 5, windowMs: 15 * 60 * 1000 },
  ], db);
  if (ipLimit) return ipLimit;

  const context = await getCurrentAuthSessionContext(db);
  if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  const user = context.user;

  const userLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-register-finish:user", identifier: user.id, limit: 5, windowMs: 15 * 60 * 1000 },
  ], db);
  if (userLimit) return userLimit;

  const body = await readLimitedJson(request, 40 * 1024);
  if (!body.ok) {
    return NextResponse.json(
      { message: body.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: body.reason === "too_large" ? 413 : 400 },
    );
  }
  const parsed = requestSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ message: "OPAQUE 注册结果不合法" }, { status: 422 });

  const normalizedRecord = parsed.data.registrationRecord.replace(/-/g, "+").replace(/_/g, "/");
  const record = Buffer.from(normalizedRecord, "base64");
  if (record.length < 1 || record.length > 16 * 1024) {
    record.fill(0);
    return NextResponse.json({ message: "OPAQUE 注册结果不合法" }, { status: 422 });
  }

  try {
    await finishOpaqueRegistrationChallenge(db, {
      userId: user.id,
      challengeId: parsed.data.challengeId,
      registrationRecord: record,
      operationKey: "calendar.auth.opaque.registration.finish.post",
      actor: { sessionId: context.sessionId, deviceId: context.deviceId },
    });

    return NextResponse.json({
      success: true,
      message: "OPAQUE 凭据原型记录已保存；当前账号仍使用原有 scrypt 登录。",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "OPAQUE_ALREADY_REGISTERED") {
      return NextResponse.json({ message: "当前账号已有 OPAQUE 原型凭据；为避免覆盖，已阻止重复注册。" }, { status: 409 });
    }
    if (error instanceof Error && (error.message === "OPAQUE_CHALLENGE_INVALID" || error.message === "OPAQUE_CREDENTIAL_CHANGED")) {
      return NextResponse.json({ message: "注册挑战已失效，请重新开始。" }, { status: 409 });
    }
    console.error("OPAQUE registration finish failed");
    return NextResponse.json({ message: "暂时无法保存 OPAQUE 注册结果" }, { status: 503 });
  } finally {
    record.fill(0);
  }
}
