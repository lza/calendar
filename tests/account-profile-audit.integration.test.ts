import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import type { DatabaseTransaction } from "../lib/db/client";
import { authAuditEvent, user } from "../lib/db/schema";
import {
  deleteUserAvatarWithAudit,
  readUserAvatarWithAudit,
  saveUserAvatarWithAudit,
  updateUserProfileWithAudit,
} from "../lib/security/account-profile-audit";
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

async function withUser(run: (tx: DatabaseTransaction, userId: string, context: { user: { id: string }; sessionId: string; deviceId: string }) => Promise<void>) {
  if (!databaseUrl) return;
  await withRollbackTransaction(testDb, async (tx) => {
    const userId = randomUUID();
    await tx.insert(user).values({
      id: userId,
      email: `${userId}@account-audit-test.invalid`,
      updatedAt: new Date(),
    });
    await run(tx, userId, { user: { id: userId }, sessionId: randomUUID(), deviceId: randomUUID() });
  });
}

test("profile and avatar reads/writes persist bounded audit events in their mutation/read transactions", options, async () => {
  await withUser(async (tx, userId, context) => {
    const updated = await updateUserProfileWithAudit(tx, context, "测试昵称");
    assert.equal(updated?.nickname, "测试昵称");

    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x01, 0x02]);
    assert.equal(await saveUserAvatarWithAudit(tx, context, bytes, "image/png"), true);
    const avatar = await readUserAvatarWithAudit(tx, context);
    assert.deepEqual(Buffer.from(avatar?.avatarData ?? []), bytes);
    assert.equal(avatar?.avatarMimeType, "image/png");
    assert.equal(await deleteUserAvatarWithAudit(tx, context), true);
    const afterDelete = await readUserAvatarWithAudit(tx, context);
    assert.equal(afterDelete?.avatarData, null);

    const events = await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, userId));
    const expected = new Map([
      ["PROFILE_UPDATED", "calendar.account.profile.patch"],
      ["AVATAR_UPLOADED", "calendar.account.avatar.post"],
      ["AVATAR_ACCESSED", "calendar.account.avatar.get"],
      ["AVATAR_DELETED", "calendar.account.avatar.delete"],
    ]);
    for (const [eventType, operationKey] of expected) {
      const event = events.find((candidate) => candidate.eventType === eventType);
      assert.ok(event, `missing ${eventType}`);
      assert.equal((event.metadata as Record<string, unknown> | null)?.["operationKey"], operationKey);
      assert.equal(event.sessionId, context.sessionId);
      assert.equal(event.deviceId, context.deviceId);
    }
    assert.equal(events.some((event) => JSON.stringify(event.metadata).includes(bytes.toString("base64"))), false);
    const avatarAccessEvents = events.filter((event) => event.eventType === "AVATAR_ACCESSED");
    assert.equal(avatarAccessEvents.length, 2);
    const foundAvatarEvent = avatarAccessEvents.find((event) => (event.metadata as Record<string, unknown> | null)?.["found"] === true);
    const missingAvatarEvent = avatarAccessEvents.find((event) => (event.metadata as Record<string, unknown> | null)?.["found"] === false);
    assert.deepEqual(foundAvatarEvent?.metadata, {
      found: true, mimeType: "image/png", byteLength: bytes.byteLength, operationKey: "calendar.account.avatar.get",
    });
    assert.deepEqual(missingAvatarEvent?.metadata, {
      found: false, operationKey: "calendar.account.avatar.get",
    });
  });
});

test("avatar mutation rolls back if its immutable audit append fails", options, async () => {
  await withUser(async (tx, userId) => {
    await installAuditFailureTrigger(tx, {
      userId,
      eventType: "AVATAR_UPLOADED",
      message: "injected avatar audit failure",
    });
    await assert.rejects(
      () => saveUserAvatarWithAudit(tx, { user: { id: userId }, sessionId: randomUUID(), deviceId: null }, Buffer.from([1, 2, 3]), "image/png"),
      (error: unknown) => hasNestedErrorMessage(error, "injected avatar audit failure"),
    );
    const [stored] = await tx.select({ avatarData: user.avatarData, avatarMimeType: user.avatarMimeType })
      .from(user).where(eq(user.id, userId));
    assert.equal(stored?.avatarData, null);
    assert.equal(stored?.avatarMimeType, null);
    assert.equal((await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, userId))).length, 0);
  });
});

test("profile and avatar mutations return not-found without appending success audit events", options, async () => {
  await withRollbackTransaction(testDb, async (tx) => {
    const missingUserId = randomUUID();
    const context = { user: { id: missingUserId }, sessionId: randomUUID(), deviceId: null };
    assert.equal(await updateUserProfileWithAudit(tx, context, "不可写入"), null);
    assert.equal(await saveUserAvatarWithAudit(tx, context, Buffer.from([1, 2, 3]), "image/png"), false);
    assert.equal(await deleteUserAvatarWithAudit(tx, context), false);
    assert.equal((await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, missingUserId))).length, 0);
  });
});

test("profile mutation rolls back if its immutable audit append fails", options, async () => {
  await withUser(async (tx, userId, context) => {
    const [before] = await tx.select({ nickname: user.nickname }).from(user).where(eq(user.id, userId));
    assert.ok(before);
    await installAuditFailureTrigger(tx, {
      userId,
      eventType: "PROFILE_UPDATED",
      message: "injected profile audit failure",
    });
    await assert.rejects(
      () => updateUserProfileWithAudit(tx, context, "不得持久化"),
      (error: unknown) => hasNestedErrorMessage(error, "injected profile audit failure"),
    );
    const [stored] = await tx.select({ nickname: user.nickname }).from(user).where(eq(user.id, userId));
    assert.equal(stored?.nickname, before.nickname);
    assert.equal((await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, userId))).length, 0);
  });
});

test("avatar deletion rolls back if its immutable audit append fails", options, async () => {
  await withUser(async (tx, userId, context) => {
    const originalBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x07, 0x08]);
    await tx.update(user).set({ avatarData: originalBytes, avatarMimeType: "image/png", avatarUpdatedAt: new Date() })
      .where(eq(user.id, userId));
    await installAuditFailureTrigger(tx, {
      userId,
      eventType: "AVATAR_DELETED",
      message: "injected avatar deletion audit failure",
    });
    await assert.rejects(
      () => deleteUserAvatarWithAudit(tx, context),
      (error: unknown) => hasNestedErrorMessage(error, "injected avatar deletion audit failure"),
    );
    const [stored] = await tx.select({ avatarData: user.avatarData, avatarMimeType: user.avatarMimeType })
      .from(user).where(eq(user.id, userId));
    assert.deepEqual(Buffer.from(stored?.avatarData ?? []), originalBytes);
    assert.equal(stored?.avatarMimeType, "image/png");
    assert.equal((await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, userId))).length, 0);
  });
});
