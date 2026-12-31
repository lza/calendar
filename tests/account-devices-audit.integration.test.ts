import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import type { DatabaseTransaction } from "../lib/db/client";
import { authAuditEvent, authDevice, user } from "../lib/db/schema";
import { listAuthDevicesWithAudit } from "../lib/security/account-devices";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import { installAuditFailureTrigger } from "./helpers/install-audit-failure-trigger";

function hasNestedErrorMessage(error: unknown, expected: string): boolean {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current.message.includes(expected)) return true;
    current = (current as Error & { cause?: unknown }).cause;
  }
  return false;
}

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const options = { skip: !databaseUrl, timeout: 30_000 };

async function withUser(run: (tx: DatabaseTransaction, userId: string, deviceId: string) => Promise<void>) {
  if (!databaseUrl) return;
  await withRollbackTransaction(testDb, async (tx) => {
    const userId = randomUUID();
    const deviceId = randomUUID();
    await tx.insert(user).values({ id: userId, email: `${userId}@account-devices-audit-test.invalid`, updatedAt: new Date() });
    await tx.insert(authDevice).values({ id: deviceId, userId, publicKeySpki: Buffer.from([1, 2, 3]) });
    await run(tx, userId, deviceId);
  });
}

test("device list read appends its operation key and returns only the bounded device DTO", options, async () => {
  await withUser(async (tx, userId, deviceId) => {
    const sessionId = randomUUID();
    const devices = await listAuthDevicesWithAudit(tx, {
      user: { id: userId }, sessionId, deviceId, deviceOwnerId: userId,
    });
    assert.equal(devices.length, 1);
    assert.equal(devices[0]?.id, deviceId);
    assert.equal(devices[0]?.isCurrentSession, true);
    const event = (await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, userId)))
      .find((row) => row.eventType === "DEVICES_LISTED");
    assert.ok(event);
    assert.equal(event.sessionId, sessionId);
    assert.equal(event.deviceId, deviceId);
    assert.equal((event.metadata as Record<string, unknown> | null)?.["operationKey"], "calendar.account.devices.get");
    assert.equal((event.metadata as Record<string, unknown> | null)?.["deviceCount"], 1);
  });
});


test("empty device-list read still appends a durable zero-result audit event", options, async () => {
  if (!databaseUrl) return;
  await withRollbackTransaction(testDb, async (tx) => {
    const userId = randomUUID();
    const sessionId = randomUUID();
    await tx.insert(user).values({ id: userId, email: `${userId}@account-devices-audit-test.invalid`, updatedAt: new Date() });
    const devices = await listAuthDevicesWithAudit(tx, {
      user: { id: userId }, sessionId, deviceId: null, deviceOwnerId: null,
    });
    assert.deepEqual(devices, []);
    const [event] = await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, userId));
    assert.ok(event);
    assert.equal(event.eventType, "DEVICES_LISTED");
    assert.equal(event.sessionId, sessionId);
    assert.equal(event.deviceId, null);
    assert.deepEqual(event.metadata, { deviceCount: 0, operationKey: "calendar.account.devices.get" });
  });
});

test("device list fails closed when its audit append fails", options, async () => {
  await withUser(async (tx, userId) => {
    await installAuditFailureTrigger(tx, {
      userId, eventType: "DEVICES_LISTED", message: "injected device-list audit failure",
    });
    await assert.rejects(() => listAuthDevicesWithAudit(tx, {
      user: { id: userId }, sessionId: randomUUID(), deviceId: null, deviceOwnerId: null,
    }), (error: unknown) => hasNestedErrorMessage(error, "injected device-list audit failure"));
  });
});
