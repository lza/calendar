import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { db as drizzleDb } from "../lib/db/client";
import { authAuditEvent, opaqueAccountRecovery, opaqueRecoveryRegistrationChallenge } from "../lib/db/schema";
import { replaceOpaqueRecoveryCodeSet } from "../lib/security/opaque-recovery-code-store";
import { consumeOpaqueRecoveryCode } from "../lib/security/opaque-recovery-code-consumption";
import { startOpaqueRecoveryRegistration } from "../lib/security/opaque-recovery-registration";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

async function fixture() {
  if (!databaseUrl) throw new Error("AUTH_PERSISTENCE_TEST_DATABASE_URL is required");
  const db = drizzleDb;
  const userId = randomUUID();
  const recoveryId = randomUUID();
  const credentialVersion = 7;
  try {
    await createUserWithCredential(db, {
      id: userId,
      email: `${userId}@opaque-recovery-registration-test.invalid`,
    }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("opaque-recovery-registration-fixture"),
      opaqueKeyId: "opaque-test-key-v1",
      credentialVersion,
    });
    await db.insert(opaqueAccountRecovery).values({
      id: recoveryId,
      userId,
      credentialVersion,
      status: "EMAIL_VERIFIED",
      expiresAt: sql<Date>`clock_timestamp() + INTERVAL '10 minutes'`,
      emailVerifiedAt: new Date(),
      updatedAt: new Date(),
    });
    const issued = await replaceOpaqueRecoveryCodeSet(db, { userId, credentialVersion, mode: "INITIAL" }, async () => true);
    assert.ok(issued);
    const accepted = await consumeOpaqueRecoveryCode(db, {
      userId, recoveryId, credentialVersion, code: requiredAt(issued.codes, 0),
    });
    assert.equal(accepted, true);
    return { db, userId, recoveryId, credentialVersion };
  } catch (error) {
    await deleteUserFixtures(db, userId);
    throw error;
  }
}

async function close(f: Awaited<ReturnType<typeof fixture>>) {
  await deleteUserFixtures(f.db, f.userId);
}

test("recovery registration challenge is bound to the factor-verified owner and credential version", integrationOptions, async () => {
  const f = await fixture();
  try {
    const started = await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId });
    assert.equal(started.ok, true);
    if (!started.ok) return;
    assert.equal(started.userId, f.userId);
    assert.equal(started.credentialVersion, f.credentialVersion);

    const row = requiredAt(await f.db.select().from(opaqueRecoveryRegistrationChallenge)
      .where(eq(opaqueRecoveryRegistrationChallenge.id, started.challengeId)), 0);
    assert.equal(row.userId, f.userId);
    assert.equal(row.recoveryId, f.recoveryId);
    assert.equal(row.credentialVersion, f.credentialVersion);
    assert.equal(row.consumedAt, null);
    assert.ok(row.expiresAt.getTime() > Date.now());
    assert.equal((await f.db.select().from(authAuditEvent).where(eq(authAuditEvent.userId, f.userId)))
      .filter((event) => event.eventType === "OPAQUE_RECOVERY_REGISTRATION_STARTED" && event.result === "SUCCESS").length, 1);
  } finally {
    await close(f);
  }
});

test("starting again revokes the prior outstanding recovery registration challenge", integrationOptions, async () => {
  const f = await fixture();
  try {
    const first = await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId });
    const second = await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId });
    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    if (!first.ok || !second.ok) return;
    assert.notEqual(first.challengeId, second.challengeId);
    const old = requiredAt(await f.db.select().from(opaqueRecoveryRegistrationChallenge)
      .where(eq(opaqueRecoveryRegistrationChallenge.id, first.challengeId)), 0);
    const current = requiredAt(await f.db.select().from(opaqueRecoveryRegistrationChallenge)
      .where(eq(opaqueRecoveryRegistrationChallenge.id, second.challengeId)), 0);
    assert.ok(old.consumedAt);
    assert.equal(current.consumedAt, null);
    assert.equal((await f.db.select().from(opaqueRecoveryRegistrationChallenge)
      .where(eq(opaqueRecoveryRegistrationChallenge.recoveryId, f.recoveryId)))
      .filter((challenge) => challenge.consumedAt === null).length, 1);
  } finally {
    await close(f);
  }
});

test("registration challenge cannot start before recovery factor verification or after expiry/version change", integrationOptions, async () => {
  const f = await fixture();
  try {
    await f.db.update(opaqueAccountRecovery)
      .set({ status: "EMAIL_VERIFIED", factorVerifiedAt: null })
      .where(eq(opaqueAccountRecovery.id, f.recoveryId));
    assert.deepEqual(await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId }), { ok: false });

    await f.db.update(opaqueAccountRecovery)
      .set({ status: "FACTOR_VERIFIED", factorVerifiedAt: new Date() })
      .where(eq(opaqueAccountRecovery.id, f.recoveryId));
    await f.db.execute(sql`UPDATE "OpaqueAccountRecovery" SET "expiresAt" = clock_timestamp() - INTERVAL '1 second' WHERE "id" = ${f.recoveryId}::uuid`);
    assert.deepEqual(await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId }), { ok: false });

    await f.db.execute(sql`UPDATE "OpaqueAccountRecovery" SET "expiresAt" = clock_timestamp() + INTERVAL '10 minutes', "credentialVersion" = "credentialVersion" + 1 WHERE "id" = ${f.recoveryId}::uuid`);
    assert.deepEqual(await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId }), { ok: false });
    assert.deepEqual(await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: "invalid" }), { ok: false });
  } finally {
    await close(f);
  }
});

test("concurrent recovery registration starts leave exactly one pending challenge", integrationOptions, async () => {
  const f = await fixture();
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
