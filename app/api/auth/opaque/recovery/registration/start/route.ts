import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { isCanonicalBase64, readLimitedJson } from "@/lib/security/read-limited-json";
import { withOpaqueServer } from "@/lib/security/opaque-server";
import { OPAQUE_IDENTIFIERS } from "@/lib/security/opaque-identifiers";
import { startOpaqueRecoveryRegistration } from "@/lib/security/opaque-recovery-registration";

export const runtime = "nodejs";

const requestSchema = z.object({
  recoveryId: z.string().uuid(),
  registrationRequest: z.string().min(1).max(8192).refine(isCanonicalBase64),
}).strict();

const PROTOTYPE_ENABLED = process.env.OPAQUE_PROTOTYPE_ENABLED === "true";

export async function POST(request: Request) {
  if (!PROTOTYPE_ENABLED) {
    return NextResponse.json({ message: "OPAQUE 原型接口尚未启用" }, { status: 404 });
  }

  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-recovery-registration-start:ip", identifier: "$ip", limit: 5, windowMs: 15 * 60 * 1000 },
  ], db);
  if (ipLimit) return ipLimit;

  const body = await readLimitedJson(request, 12 * 1024);
  if (!body.ok) {
    return NextResponse.json(
      { message: body.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: body.reason === "too_large" ? 413 : 400 },
    );
  }
  const parsed = requestSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ message: "恢复注册请求不合法" }, { status: 422 });

  const transactionLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-recovery-registration-start:transaction", identifier: parsed.data.recoveryId, limit: 5, windowMs: 15 * 60 * 1000 },
  ], db);
  if (transactionLimit) return transactionLimit;

  try {
    const challenge = await startOpaqueRecoveryRegistration(db, {
      recoveryId: parsed.data.recoveryId,
      operationKey: "calendar.auth.opaque.recovery.registration.start.post",
    });
    if (!challenge.ok) {
      return NextResponse.json({ message: "恢复事务不可用或已过期，请重新发起恢复。" }, { status: 409 });
    }

    const { registrationResponse } = await withOpaqueServer((server, serverSetup) =>
      server.createRegistrationResponse({
        serverSetup,
        userIdentifier: challenge.userId,
        registrationRequest: parsed.data.registrationRequest,
      }),
    );
    if (typeof registrationResponse !== "string" || registrationResponse.length < 1 || registrationResponse.length > 8192) {
      throw new Error("OPAQUE recovery registration response has an invalid size");
    }

    return NextResponse.json({
      challengeId: challenge.challengeId,
      registrationResponse,
      identifiers: OPAQUE_IDENTIFIERS,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("OPAQUE recovery registration start failed");
    return NextResponse.json({ message: "暂时无法开始恢复注册，请稍后重试。" }, { status: 503 });
  }
}
