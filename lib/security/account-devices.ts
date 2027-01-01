import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { randomUUID } from "node:crypto";
import { asc, desc, eq } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { authDevice } from "@/lib/db/schema";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

type Executor = Database | DatabaseTransaction;
type DeviceListContext = {
  user: { id: string };
  sessionId: string;
  deviceId: string | null;
  deviceOwnerId: string | null;
};

export async function listAuthDevicesWithAudit(database: Executor, context: DeviceListContext) {
  return database.transaction(async (tx) => {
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
      id: randomUUID(), userId: context.user.id, sessionId: context.sessionId, deviceId: context.deviceId,
      eventType: "DEVICES_LISTED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("DEVICES_LISTED", {
        deviceCount: rows.length, operationKey: "calendar.account.devices.get",
      }),
    });
    return rows.map((device) => ({
      ...device,
      isCurrentSession: context.deviceId === device.id && context.deviceOwnerId === context.user.id,
    }));
  });
}
