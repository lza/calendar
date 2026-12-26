import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { authAuditEvent, authDevice } from "@/lib/db/schema";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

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
  const devices = await db.transaction(async (tx) => {
    const rows = await tx.select({
      id: authDevice.id,
      label: authDevice.label,
      algorithm: authDevice.algorithm,
      status: authDevice.status,
      credentialVersion: authDevice.credentialVersion,
      createdAt: authDevice.createdAt,
      lastSeenAt: authDevice.lastSeenAt,
      revokedAt: authDevice.revokedAt,
    }).from(authDevice)
      .where(eq(authDevice.userId, context.user.id))
      .orderBy(desc(authDevice.createdAt), asc(authDevice.id))
      .limit(100);
    await tx.insert(authAuditEvent).values({
      id: randomUUID(), userId: context.user.id, sessionId: context.sessionId,
      eventType: "DEVICES_LISTED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("DEVICES_LISTED", {
        deviceCount: rows.length, operationKey: "calendar.account.devices.get",
      }),
    });
    return rows;
  });
  return NextResponse.json({
    devices: devices.map((device) => ({
      ...device,
      isCurrentSession: context.deviceId === device.id && context.deviceOwnerId === context.user.id,
    })),
  }, { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });
}
