import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db as drizzleDb, type DatabaseTransaction } from "../lib/db/client";
import { authAuditEvent, opaqueRegistrationChallenge, user, userCredential } from "../lib/db/schema";
import { deleteUserFixtures } from "./helpers/delete-user-fixtures";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import {
  finishOpaqueRegistrationChallenge,
  startOpaqueRegistrationChallenge,
} from "../lib/security/opaque-registration";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 30_000 };

async function withUsers(run: (db: typeof drizzleDb, userId: string, otherUserId: string) => Promise<void>) {
  if (!databaseUrl) return;
  const db = drizzleDb;
  const userId = randomUUID();
  const otherUserId = randomUUID();
  const now = new Date();
  try {
    await db.insert(user).values([
      { id: userId, email: `${userId}@opaque-registration-test.invalid`, passwordHash: "legacy-password-hash-fixture", updatedAt: now },
      { id: otherUserId, email: `${otherUserId}@opaque-registration-test.invalid`, passwordHash: "other-legacy-password-hash-fixture", updatedAt: now },
    ]);
    await run(db, userId, otherUserId);
  } finally {
    await deleteUserFixtures(testDb, [userId, otherUserId]);
  }
}


async function withRollbackUsers(
  run: (tx: DatabaseTransaction, userId: string, otherUserId: string) => Promise<void>,
) {
  if (!databaseUrl) return;
  await withRollbackTransaction(testDb, async (tx) => {
    const userId = randomUUID();
    const otherUserId = randomUUID();
    const now = new Date();
    await tx.insert(user).values([
      { id: userId, email: `${userId}@opaque-registration-test.invalid`, passwordHash: "legacy-password-hash-fixture", updatedAt: now },
      { id: otherUserId, email: `${otherUserId}@opaque-registration-test.invalid`, passwordHash: "other-legacy-password-hash-fixture", updatedAt: now },
    ]);
    await run(tx, userId, otherUserId);
  });
}

function registrationRecord(label: string) {
  return Buffer.from(`opaque-registration-record:${label}`, "utf8");
}

test("OPAQUE registration challenge is owner-bound and can be consumed only once", integrationOptions, async () => {
  await withRollbackUsers(async (tx, userId, otherUserId) => {
    const sessionId = randomUUID();
    const deviceId = randomUUID();
    const started = await startOpaqueRegistrationChallenge(tx, {
      userId,
      expectedPasswordHash: "legacy-password-hash-fixture",
      operationKey: "calendar.auth.opaque.registration.start.post",
      actor: { sessionId, deviceId },
    });
    const challenge = requiredAt(await tx.select().from(opaqueRegistrationChallenge)
      .where(eq(opaqueRegistrationChallenge.id, started.challengeId)), 0);
    assert.equal(challenge.userId, userId);
    assert.equal(challenge.consumedAt, null);
    assert.ok(challenge.expiresAt.getTime() > Date.now());
    const startAudit = (await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, userId)))
      .find((event) => event.eventType === "OPAQUE_REGISTRATION_STARTED");
    assert.equal((startAudit?.metadata as Record<string, unknown> | null)?.["operationKey"], "calendar.auth.opaque.registration.start.post");
    assert.equal(startAudit?.sessionId, sessionId);
    assert.equal(startAudit?.deviceId, deviceId);

    const record = registrationRecord("single-use");
    await assert.rejects(
      () => finishOpaqueRegistrationChallenge(tx, {
        userId: otherUserId,
        challengeId: started.challengeId,
        registrationRecord: record,
      }),
      /OPAQUE_CHALLENGE_INVALID/,
    );
    assert.equal(requiredAt(await tx.select().from(opaqueRegistrationChallenge)
      .where(eq(opaqueRegistrationChallenge.id, started.challengeId)), 0).consumedAt, null);

    await finishOpaqueRegistrationChallenge(tx, {
      userId,
      challengeId: started.challengeId,
      registrationRecord: record,
      operationKey: "calendar.auth.opaque.registration.finish.post",
      actor: { sessionId, deviceId },
    });
    record.fill(0);

    const credential = requiredAt(await tx.select().from(userCredential)
      .where(eq(userCredential.userId, userId)), 0);
    assert.equal(credential.authScheme, "LEGACY_SCRYPT");
    assert.equal(credential.opaqueKeyId, "opaque-ristretto255-v1");
    assert.deepEqual(Buffer.from(credential.opaqueRecord ?? []), registrationRecord("single-use"));
    const finishAudit = (await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, userId)))
      .find((event) => event.eventType === "OPAQUE_REGISTRATION_COMPLETED");
    assert.equal((finishAudit?.metadata as Record<string, unknown> | null)?.["operationKey"], "calendar.auth.opaque.registration.finish.post");
    assert.equal(finishAudit?.sessionId, sessionId);
    assert.equal(finishAudit?.deviceId, deviceId);

    await assert.rejects(
      () => finishOpaqueRegistrationChallenge(tx, {
        userId,
        challengeId: started.challengeId,
        registrationRecord: registrationRecord("replay"),
      }),
      /OPAQUE_CHALLENGE_INVALID/,
    );
    await assert.rejects(
      () => startOpaqueRegistrationChallenge(tx, {
        userId,
        expectedPasswordHash: "legacy-password-hash-fixture",
      }),
      /OPAQUE_ALREADY_REGISTERED/,
    );
  });
});

test("concurrent OPAQUE registration starts replace the previous pending challenge", integrationOptions, async () => {
  await withUsers(async (db, userId) => {
    const results = await Promise.all([
      startOpaqueRegistrationChallenge(drizzleDb, { userId, expectedPasswordHash: "legacy-password-hash-fixture" }),
      startOpaqueRegistrationChallenge(drizzleDb, { userId, expectedPasswordHash: "legacy-password-hash-fixture" }),
    ]);
    assert.notEqual(results[0].challengeId, results[1].challengeId);
    const pending = await db.select().from(opaqueRegistrationChallenge).where(and(
      eq(opaqueRegistrationChallenge.userId, userId),
      isNull(opaqueRegistrationChallenge.consumedAt),
      gt(opaqueRegistrationChallenge.expiresAt, new Date()),
    ));
    assert.equal(pending.length, 1);
    assert.equal(requiredAt(pending, 0).id, results[1].challengeId);
    await finishOpaqueRegistrationChallenge(drizzleDb, {
      userId,
      challengeId: results[1].challengeId,
      registrationRecord: registrationRecord("concurrent-start"),
    });
  });
});

test("OPAQUE registration start rejects a stale password-hash snapshot", integrationOptions, async () => {
  await withRollbackUsers(async (tx, userId) => {
    await tx.update(user).set({ passwordHash: "changed-password-hash" }).where(eq(user.id, userId));
    await assert.rejects(
      () => startOpaqueRegistrationChallenge(tx, {
        userId,
        expectedPasswordHash: "legacy-password-hash-fixture",
      }),
      /OPAQUE_ACCOUNT_UNAVAILABLE/,
    );
    assert.equal((await tx.select().from(opaqueRegistrationChallenge)
      .where(eq(opaqueRegistrationChallenge.userId, userId))).length, 0);
  });
});

test("OPAQUE registration finish rolls back challenge consumption on credential-version mismatch", integrationOptions, async () => {
  await withRollbackUsers(async (tx, userId) => {
    const started = await startOpaqueRegistrationChallenge(tx, {
      userId,
      expectedPasswordHash: "legacy-password-hash-fixture",
    });
    await tx.update(userCredential)
      .set({ credentialVersion: sql`"credentialVersion" + 1` })
      .where(eq(userCredential.userId, userId));
    await assert.rejects(
      () => finishOpaqueRegistrationChallenge(tx, {
        userId,
        challengeId: started.challengeId,
        registrationRecord: registrationRecord("stale-version"),
      }),
      /OPAQUE_CREDENTIAL_CHANGED/,
    );
    const challenge = requiredAt(await tx.select().from(opaqueRegistrationChallenge)
      .where(eq(opaqueRegistrationChallenge.id, started.challengeId)), 0);
    assert.equal(challenge.consumedAt, null);
    assert.equal(requiredAt(await tx.select().from(userCredential)
      .where(eq(userCredential.userId, userId)), 0).opaqueRecord, null);
  });
});

test("expired OPAQUE registration challenge cannot be consumed", integrationOptions, async () => {
  await withRollbackUsers(async (tx, userId) => {
    const started = await startOpaqueRegistrationChallenge(tx, {
      userId,
      expectedPasswordHash: "legacy-password-hash-fixture",
    });
    await tx.update(opaqueRegistrationChallenge)
      .set({ expiresAt: sql`clock_timestamp() - INTERVAL '1 second'` })
      .where(eq(opaqueRegistrationChallenge.id, started.challengeId));
    await assert.rejects(
      () => finishOpaqueRegistrationChallenge(tx, {
        userId,
        challengeId: started.challengeId,
        registrationRecord: registrationRecord("expired"),
      }),
      /OPAQUE_CHALLENGE_INVALID/,
    );
    assert.equal(requiredAt(await tx.select().from(userCredential)
      .where(eq(userCredential.userId, userId)), 0).opaqueRecord, null);
  });
});

test("concurrent OPAQUE registration finish attempts have exactly one winner", integrationOptions, async () => {
  await withUsers(async (db, userId) => {
    const started = await startOpaqueRegistrationChallenge(drizzleDb, {
      userId,
      expectedPasswordHash: "legacy-password-hash-fixture",
    });
    const outcomes = await Promise.allSettled([
      finishOpaqueRegistrationChallenge(drizzleDb, {
        userId,
        challengeId: started.challengeId,
        registrationRecord: registrationRecord("finish-a"),
      }),
      finishOpaqueRegistrationChallenge(drizzleDb, {
        userId,
        challengeId: started.challengeId,
        registrationRecord: registrationRecord("finish-b"),
      }),
    ]);
    assert.equal(outcomes.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(outcomes.filter((result) => result.status === "rejected").length, 1);
    const credential = requiredAt(await db.select().from(userCredential)
      .where(eq(userCredential.userId, userId)), 0);
    assert.ok(credential.opaqueRecord);
    assert.equal(credential.opaqueKeyId, "opaque-ristretto255-v1");
  });
});

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
