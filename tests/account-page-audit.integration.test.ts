import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { and, eq } from "drizzle-orm";
import type { DatabaseTransaction } from "../lib/db/client";
import { authAuditEvent, user } from "../lib/db/schema";
import { recordAccountPageAccess } from "../lib/security/account-page-audit";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import { installAuditFailureTrigger } from "./helpers/install-audit-failure-trigger";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const options = { skip: !databaseUrl, timeout: 30_000 };

async function withUser(run: (tx: DatabaseTransaction, userId: string) => Promise<void>) {
  if (!databaseUrl) return;
  await withRollbackTransaction(testDb, async (tx) => {
    const userId = randomUUID();
    await tx.insert(user).values({ id: userId, email: `${userId}@account-page-audit-test.invalid`, updatedAt: new Date() });
    await run(tx, userId);
  });
}

test("account page read appends session- and device-bound operation audit", options, async () => {
  await withUser(async (tx, userId) => {
    const sessionId = randomUUID();
    const deviceId = randomUUID();
    await recordAccountPageAccess(tx, {
      user: { id: userId, email: `${userId}@account-page-audit-test.invalid`, nickname: "", hasAvatar: false, role: "USER" },
      sessionId, credentialVersion: 1, deviceId, deviceOwnerId: userId,
    }, "BOUND");
    const [event] = await tx.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "ACCOUNT_PAGE_ACCESSED"),
    ));
    assert.ok(event);
    assert.equal(event.sessionId, sessionId);
    assert.equal(event.deviceId, deviceId);
    assert.deepEqual(event.metadata, {
      currentSessionDeviceStatus: "BOUND",
      operationKey: "calendar.account.page.read",
    });
  });
});


test("account page rejects a missing user without appending a success audit event", options, async () => {
  if (!databaseUrl) return;
  await withRollbackTransaction(testDb, async (tx) => {
    const userId = randomUUID();
    const sessionId = randomUUID();
    await assert.rejects(() => recordAccountPageAccess(tx, {
      user: { id: userId, email: `${userId}@missing-account-page-audit-test.invalid`, nickname: "", hasAvatar: false, role: "USER" },
      sessionId, credentialVersion: 1, deviceId: null, deviceOwnerId: null,
    }, "UNBOUND"), (error: unknown) => error instanceof Error && error.message === "ACCOUNT_PAGE_USER_UNAVAILABLE");
    const events = await tx.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "ACCOUNT_PAGE_ACCESSED"),
    ));
    assert.deepEqual(events, []);
  });
});

test("account page fails closed if its audit append fails", options, async () => {
  await withUser(async (tx, userId) => {
    await installAuditFailureTrigger(tx, {
      userId, eventType: "ACCOUNT_PAGE_ACCESSED", message: "injected account page audit failure",
    });
    await assert.rejects(() => recordAccountPageAccess(tx, {
      user: { id: userId, email: `${userId}@account-page-audit-test.invalid`, nickname: "", hasAvatar: false, role: "USER" },
      sessionId: randomUUID(), credentialVersion: 1, deviceId: null, deviceOwnerId: null,
    }, "UNBOUND"), (error: unknown) => hasNestedErrorMessage(error, "injected account page audit failure"));
  });
});

function hasNestedErrorMessage(error: unknown, expected: string): boolean {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current.message.includes(expected)) return true;
    current = (current as Error & { cause?: unknown }).cause;
  }
  return false;
}
