import { NextResponse } from "next/server";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { db } from "@/lib/db/client";
import { getValidatedDeviceEnrollmentOrigin, issueDeviceEnrollmentChallenge } from "@/lib/security/device-enrollment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const context = await getCurrentAuthSessionContext(db);
  if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  const origin = getValidatedDeviceEnrollmentOrigin(request);
  if (!origin) return NextResponse.json({ message: "请求来源无效" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const limited = await enforceAuthRateLimit(request, [
    { scope: "device-enrollment-start:ip", identifier: "$ip", limit: 30, windowMs: 60 * 60 * 1000 },
    { scope: "device-enrollment-start:user", identifier: context.user.id, limit: 10, windowMs: 60 * 60 * 1000 },
  ], db);
  if (limited) return limited;
  try {
    const result = await issueDeviceEnrollmentChallenge(db, {
      userId: context.user.id, sessionId: context.sessionId,
      expectedCredentialVersion: context.credentialVersion, origin,
      operationKey: "calendar.auth.deviceenrollment.start.post",
    });
    if (!result.ok) {
      return NextResponse.json({ message: "当前会话无法开始设备登记，请重新登录后重试。" }, {
        status: result.reason === "SESSION_ALREADY_BOUND" ? 409 : 401,
        headers: { "Cache-Control": "no-store" },
      });
    }
    return NextResponse.json({
      challengeId: result.challengeId, nonce: result.nonce, expiresAt: result.expiresAt.toISOString(),
      proofMessage: result.proofMessage,
    }, { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });
  } catch (error) {
    console.error("Device enrollment challenge issuance failed", error);
    return NextResponse.json({ message: "设备登记暂时不可用，请稍后重试。" }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}
