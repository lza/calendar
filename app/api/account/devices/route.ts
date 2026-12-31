import { NextResponse } from "next/server";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { db } from "@/lib/db/client";
import { listAuthDevicesWithAudit } from "@/lib/security/account-devices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const context = await getCurrentAuthSessionContext(db);
  if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const limited = await enforceAuthRateLimit(request, [
    { scope: "account-device-list:ip", identifier: "$ip", limit: 120, windowMs: 60 * 60 * 1000 },
    { scope: "account-device-list:user", identifier: context.user.id, limit: 120, windowMs: 60 * 60 * 1000 },
  ], db);
  if (limited) return limited;
  const devices = await listAuthDevicesWithAudit(db, context);
  return NextResponse.json({ devices }, { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });
}
