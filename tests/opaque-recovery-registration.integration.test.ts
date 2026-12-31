import { db as testDb } from "../lib/db/client";
import { createUserWithCredentialInTransaction, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { db as drizzleDb, type Database, type DatabaseTransaction } from "../lib/db/client";
import { authAuditEvent, opaqueAccountRecovery, opaqueRecoveryRegistrationChallenge, user } from "../lib/db/schema";
import { replaceOpaqueRecoveryCodeSet } from "../lib/security/opaque-recovery-code-store";
import { consumeOpaqueRecoveryCode } from "../lib/security/opaque-recovery-code-consumption";
import { startOpaqueRecoveryRegistration } from "../lib/security/opaque-recovery-registration";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

async function fixture(database: Database | DatabaseTransaction, cleanupOnError = false) {
  if (!databaseUrl) throw new Error("AUTH_PERSISTENCE_TEST_DATABASE_URL is required");
  const userId = randomUUID();
  const recoveryId = randomUUID();
  const credentialVersion = 7;
  try {
    await createUserWithCredentialInTransaction(database, {
      id: userId,
      email: `${userId}@opaque-recovery-registration-test.invalid`,
    }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("opaque-recovery-registration-fixture"),
      opaqueKeyId: "opaque-test-key-v1",
      credentialVersion,
    });
    await database.insert(opaqueAccountRecovery).values({
      id: recoveryId,
      userId,
      credentialVersion,
      status: "EMAIL_VERIFIED",
      expiresAt: sql<Date>`clock_timestamp() + INTERVAL '10 minutes'`,
      emailVerifiedAt: new Date(),
      updatedAt: new Date(),
    });
    const issued = await replaceOpaqueRecoveryCodeSet(database, { userId, credentialVersion, mode: "INITIAL" }, async () => true);
    assert.ok(issued);
    const accepted = await consumeOpaqueRecoveryCode(database, {
      userId, recoveryId, credentialVersion, code: requiredAt(issued.codes, 0),
    });
    assert.equal(accepted, true);
    return { db: database, userId, recoveryId, credentialVersion };
  } catch (error) {
    if (cleanupOnError) await deleteUserFixtures(testDb, userId);
    throw error;
  }
}

async function close(f: Awaited<ReturnType<typeof fixture>>) {
  await deleteUserFixtures(testDb, f.userId);
}

test("recovery registration challenge is bound to the factor-verified owner and credential version", integrationOptions, async () => {
  const userId = await withRollbackTransaction(testDb, async (tx) => {
    const f = await fixture(tx);
    const started = await startOpaqueRecoveryRegistration(tx, { recoveryId: f.recoveryId, operationKey: "calendar.auth.opaque.recovery.registration.start.post" });
    assert.equal(started.ok, true);
    if (!started.ok) throw new Error("Expected a recovery registration challenge");
    assert.equal(started.userId, f.userId);
    assert.equal(started.credentialVersion, f.credentialVersion);

    const row = requiredAt(await tx.select().from(opaqueRecoveryRegistrationChallenge)
      .where(eq(opaqueRecoveryRegistrationChallenge.id, started.challengeId)), 0);
    assert.equal(row.userId, f.userId);
    assert.equal(row.recoveryId, f.recoveryId);
    assert.equal(row.credentialVersion, f.credentialVersion);
    assert.equal(row.consumedAt, null);
    assert.ok(row.expiresAt.getTime() > Date.now());
    const startAudit = (await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, f.userId)))
      .find((event) => event.eventType === "OPAQUE_RECOVERY_REGISTRATION_STARTED" && event.result === "SUCCESS");
    assert.ok(startAudit);
    assert.equal((startAudit.metadata as Record<string, unknown> | null)?.["operationKey"], "calendar.auth.opaque.recovery.registration.start.post");
    return f.userId;
  });
  assert.equal((await drizzleDb.select({ id: user.id }).from(user).where(eq(user.id, userId))).length, 0,
    "the test fixture must be absent after the outer transaction rolls back");
});

test("starting again revokes the prior outstanding recovery registration challenge", integrationOptions, async () => {
  await withRollbackTransaction(testDb, async (tx) => {
    const f = await fixture(tx);
    const first = await startOpaqueRecoveryRegistration(tx, { recoveryId: f.recoveryId });
    const second = await startOpaqueRecoveryRegistration(tx, { recoveryId: f.recoveryId });
    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    if (!first.ok || !second.ok) return;
    assert.notEqual(first.challengeId, second.challengeId);
    const old = requiredAt(await tx.select().from(opaqueRecoveryRegistrationChallenge)
      .where(eq(opaqueRecoveryRegistrationChallenge.id, first.challengeId)), 0);
    const current = requiredAt(await tx.select().from(opaqueRecoveryRegistrationChallenge)
      .where(eq(opaqueRecoveryRegistrationChallenge.id, second.challengeId)), 0);
    assert.ok(old.consumedAt);
    assert.equal(current.consumedAt, null);
    assert.equal((await tx.select().from(opaqueRecoveryRegistrationChallenge)
      .where(eq(opaqueRecoveryRegistrationChallenge.recoveryId, f.recoveryId)))
      .filter((challenge) => challenge.consumedAt === null).length, 1);
  });
});

test("registration challenge cannot start before recovery factor verification or after expiry/version change", integrationOptions, async () => {
  await withRollbackTransaction(testDb, async (tx) => {
    const f = await fixture(tx);
    await tx.update(opaqueAccountRecovery)
      .set({ status: "EMAIL_VERIFIED", factorVerifiedAt: null })
      .where(eq(opaqueAccountRecovery.id, f.recoveryId));
    assert.deepEqual(await startOpaqueRecoveryRegistration(tx, { recoveryId: f.recoveryId }), { ok: false });

    await tx.update(opaqueAccountRecovery)
      .set({ status: "FACTOR_VERIFIED", factorVerifiedAt: new Date() })
      .where(eq(opaqueAccountRecovery.id, f.recoveryId));
    await tx.execute(sql`UPDATE "OpaqueAccountRecovery" SET "expiresAt" = clock_timestamp() - INTERVAL '1 second' WHERE "id" = ${f.recoveryId}::uuid`);
    assert.deepEqual(await startOpaqueRecoveryRegistration(tx, { recoveryId: f.recoveryId }), { ok: false });

    await tx.execute(sql`UPDATE "OpaqueAccountRecovery" SET "expiresAt" = clock_timestamp() + INTERVAL '10 minutes', "credentialVersion" = "credentialVersion" + 1 WHERE "id" = ${f.recoveryId}::uuid`);
    assert.deepEqual(await startOpaqueRecoveryRegistration(tx, { recoveryId: f.recoveryId }), { ok: false });
    assert.deepEqual(await startOpaqueRecoveryRegistration(tx, { recoveryId: "invalid" }), { ok: false });
  });
});

test("concurrent recovery registration starts leave exactly one pending challenge", integrationOptions, async () => {
  const f = await fixture(drizzleDb, true);
  try {
    const results = await Promise.all([
      startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId }),
      startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId }),
    ]);
    assert.equal(results.filter((x) => x.ok).length, 2);
    assert.equal((await f.db.select().from(opaqueRecoveryRegistrationChallenge)
      .where(eq(opaqueRecoveryRegistrationChallenge.recoveryId, f.recoveryId)))
      .filter((challenge) => challenge.consumedAt === null).length, 1);
  } finally {
    await close(f);
  }
});

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
