import { NextResponse } from "next/server";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const context = await getCurrentAuthSessionContext();
  if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const limited = await enforceAuthRateLimit(request, [
    { scope: "account-device-list:ip", identifier: "$ip", limit: 120, windowMs: 60 * 60 * 1000 },
    { scope: "account-device-list:user", identifier: context.user.id, limit: 120, windowMs: 60 * 60 * 1000 },
  ]);
  if (limited) return limited;
  const devices = await prisma.authDevice.findMany({
    where: { userId: context.user.id },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: 100,
    select: {
      id: true, label: true, algorithm: true, status: true, credentialVersion: true,
      createdAt: true, lastSeenAt: true, revokedAt: true,
    },
  });
  return NextResponse.json({
    devices: devices.map((device) => ({
      ...device,
      isCurrentSession: context.deviceId === device.id && context.deviceOwnerId === context.user.id,
    })),
  }, { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });
}
