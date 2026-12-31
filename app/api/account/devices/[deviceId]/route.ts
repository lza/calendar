import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentAuthSessionContext, destroyAuthSession } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { db } from "@/lib/db/client";
import { revokeAuthDevice } from "@/lib/security/auth-persistence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const deviceIdSchema = z.string().uuid();

export async function DELETE(
  request: Request,
  context: { params: Promise<{ deviceId: string }> },
) {
  const auth = await getCurrentAuthSessionContext(db);
  if (!auth) return NextResponse.json({ message: "请先登录" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const limited = await enforceAuthRateLimit(request, [
    { scope: "account-device-revoke:ip", identifier: "$ip", limit: 30, windowMs: 60 * 60 * 1000 },
    { scope: "account-device-revoke:user", identifier: auth.user.id, limit: 10, windowMs: 60 * 60 * 1000 },
  ], db);
  if (limited) return limited;
  const params = await context.params;
  const parsed = deviceIdSchema.safeParse(params.deviceId);
  if (!parsed.success) return NextResponse.json({ message: "设备标识无效" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    const result = await revokeAuthDevice(db, {
      userId: auth.user.id,
      deviceId: parsed.data,
      reason: "USER_REQUEST",
      actorSessionId: auth.sessionId,
      operationKey: "calendar.account.devices.deviceid.delete",
    });
    if (!result.revoked) return NextResponse.json({ message: "设备不存在或已经撤销" }, {
      status: 404, headers: { "Cache-Control": "no-store" },
    });
    const currentSessionRevoked = auth.deviceId === parsed.data && auth.deviceOwnerId === auth.user.id;
    if (currentSessionRevoked) await destroyAuthSession(db, "calendar.account.devices.deviceid.delete");
    return NextResponse.json({ ...result, currentSessionRevoked }, {
      headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
    });
  } catch (error) {
    console.error("Account device revocation failed", { errorName: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ message: "设备撤销暂时不可用，请稍后重试。" }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}
