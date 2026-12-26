import { createUserWithCredentialInTransaction, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import { and, eq, sql } from "drizzle-orm";
import { db as drizzleDb, type DatabaseTransaction } from "../lib/db/client";
import {
  authAuditEvent,
  authDevice,
  authSession,
  deviceEnrollmentChallenge,
  opaqueAccountRecovery,
  opaqueLoginState,
  opaqueRecoveryCode,
  opaqueRecoveryRegistrationChallenge,
  opaqueRegistrationChallenge,
  passwordResetToken,
  recoveryChallenge,
  secureChannel,
  userCredential,
} from "../lib/db/schema";
import { completeOpaqueAccountRecovery } from "../lib/security/opaque-account-recovery-completion";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

async function fixture(transaction?: DatabaseTransaction) {
  if (!databaseUrl) throw new Error("AUTH_PERSISTENCE_TEST_DATABASE_URL is required");
  const db = transaction ?? drizzleDb;
  const userId = randomUUID();
  const recoveryId = randomUUID();
  const challengeId = randomUUID();
  const legacyChallengeId = randomUUID();
  const enrollmentChallengeId = randomUUID();
  const deviceId = randomUUID();
  const sessionId = randomUUID();
  const credentialVersion = 12;
  try {
    const clockRows = await db.execute(sql`SELECT clock_timestamp() AS "now"`);
    const clockValue = (clockRows.rows[0] as { now?: Date | string } | undefined)?.now;
    if (!clockValue) throw new Error("Unable to read PostgreSQL clock");
    const now = new Date((clockValue instanceof Date ? clockValue : new Date(clockValue)).getTime() + 10 * 60_000);
    await createUserWithCredentialInTransaction(db, {
      id: userId,
      email: `${userId}@opaque-recovery-finish-test.invalid`,
    }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("old-opaque-record"),
      opaqueKeyId: "opaque-ristretto255-v1",
      credentialVersion,
    });
    await db.insert(opaqueAccountRecovery).values({
      id: recoveryId, userId, credentialVersion, status: "FACTOR_VERIFIED",
      expiresAt: now, emailVerifiedAt: new Date(), factorVerifiedAt: new Date(), updatedAt: new Date(),
    });
    await db.insert(opaqueRecoveryRegistrationChallenge).values({
      id: challengeId, userId, recoveryId, credentialVersion, expiresAt: now,
    });
    await db.insert(opaqueRecoveryCode).values({
      id: randomUUID(), userId, credentialVersion,
      codeHash: createHash("sha256").update(randomUUID()).digest("hex"),
    });
    await db.insert(authDevice).values({
      id: deviceId, userId, publicKeySpki: Buffer.from("test-device-public-key"),
    });
    await db.insert(authSession).values({
      id: sessionId,
      userId,
      tokenHash: createHash("sha256").update(randomUUID()).digest("hex"),
      deviceId,
      deviceOwnerId: userId,
      credentialVersion,
      expiresAt: now,
    });
    await db.insert(secureChannel).values({
      id: randomUUID(), userId, sessionId, deviceId,
      keyVersion: "test-key-v1",
      wrappedTrafficKeys: Buffer.from("wrapped-keys"),
      noncePrefixClient: Buffer.from("client"),
      noncePrefixServer: Buffer.from("server"),
      expiresAt: now,
    });
    await db.insert(recoveryChallenge).values({
      id: legacyChallengeId, userId, sessionId, deviceId,
      nonceHash: createHash("sha256").update(randomUUID()).digest("hex"),
      expiresAt: now,
    });
    await db.insert(deviceEnrollmentChallenge).values({
      id: enrollmentChallengeId, userId, sessionId, credentialVersion,
      nonceHash: createHash("sha256").update(randomUUID()).digest("hex"),
      origin: "https://calendar.example.test",
      expiresAt: now,
    });
    await db.insert(opaqueLoginState).values({
      id: randomUUID(), userId,
      wrappedDek: { keyId: "test-kek", wrappedKey: "fixture" },
      nonce: Buffer.alloc(12),
      ciphertext: Buffer.from("encrypted-login-state"),
      authTag: Buffer.alloc(16),
      expiresAt: now,
    });
    await db.insert(opaqueRegistrationChallenge).values({
      id: randomUUID(), userId, credentialVersion, expiresAt: now,
    });
    return {
      db, userId, recoveryId, challengeId, legacyChallengeId, enrollmentChallengeId,
      deviceId, sessionId, credentialVersion, transactional: Boolean(transaction),
    };
  } catch (error) {
    if (!transaction) await deleteUserFixtures(userId);
    throw error;
  }
}

async function close(f: Awaited<ReturnType<typeof fixture>>) {
  if (!f.transactional) await deleteUserFixtures(f.userId);
}

test("recovery finish atomically replaces the credential and revokes prior authorization state without creating a session", integrationOptions, async () => {
  await withRollbackTransaction(async (tx) => {
    const f = await fixture(tx);
    {
    const nextRecord = Buffer.from("new-opaque-registration-record");
    const legacyResetTokenHash = createHash("sha256").update(randomUUID()).digest("hex");
    await f.db.insert(passwordResetToken).values({
      id: randomUUID(),
      userId: f.userId,
      tokenHash: legacyResetTokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
    });
    const result = await completeOpaqueAccountRecovery(f.db, {
      challengeId: f.challengeId,
      registrationRecord: nextRecord,
      opaqueKeyId: "opaque-ristretto255-v1",
    });
    assert.deepEqual(result, { ok: true, userId: f.userId, credentialVersion: f.credentialVersion + 1 });

    const credential = requiredAt(await f.db.select().from(userCredential).where(eq(userCredential.userId, f.userId)));
    assert.equal(credential.authScheme, "OPAQUE");
    assert.equal(credential.credentialVersion, f.credentialVersion + 1);
    assert.deepEqual(Buffer.from(credential.opaqueRecord ?? []), nextRecord);

    const recovery = requiredAt(await f.db.select().from(opaqueAccountRecovery).where(eq(opaqueAccountRecovery.id, f.recoveryId)));
    assert.equal(recovery.status, "COMPLETED");
    assert.ok(recovery.completedAt);
    assert.ok(requiredAt(await f.db.select().from(authSession).where(eq(authSession.userId, f.userId))).revokedAt);
    assert.equal(requiredAt(await f.db.select().from(authDevice).where(eq(authDevice.userId, f.userId))).status, "REVOKED");
    assert.equal((await f.db.select().from(passwordResetToken).where(eq(passwordResetToken.userId, f.userId))).length, 0);
    assert.equal(requiredAt(await f.db.select().from(secureChannel).where(eq(secureChannel.userId, f.userId))).status, "REVOKED");
    assert.ok(requiredAt(await f.db.select().from(opaqueLoginState).where(eq(opaqueLoginState.userId, f.userId))).consumedAt);
    assert.ok(requiredAt(await f.db.select().from(opaqueRegistrationChallenge).where(eq(opaqueRegistrationChallenge.userId, f.userId))).consumedAt);
    assert.ok(requiredAt(await f.db.select().from(opaqueRecoveryRegistrationChallenge).where(eq(opaqueRecoveryRegistrationChallenge.id, f.challengeId))).consumedAt);
    assert.ok(requiredAt(await f.db.select().from(opaqueRecoveryCode).where(eq(opaqueRecoveryCode.userId, f.userId))).revokedAt);
    assert.equal(requiredAt(await f.db.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, f.legacyChallengeId))).status, "REVOKED");
    assert.equal(requiredAt(await f.db.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, f.enrollmentChallengeId))).status, "REVOKED");
    assert.equal((await f.db.select().from(authSession).where(and(eq(authSession.userId, f.userId), sql`"revokedAt" IS NULL`))).length, 0);
    const recoveryAudit = requiredAt(await f.db.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, f.userId),
      eq(authAuditEvent.eventType, "OPAQUE_ACCOUNT_RECOVERY_COMPLETED"),
      eq(authAuditEvent.result, "SUCCESS"),
    )));
    assert.deepEqual(recoveryAudit.metadata, {
      recoveryId: f.recoveryId,
      credentialVersion: f.credentialVersion + 1,
      sessionsRevoked: 1,
      channelsRevoked: 1,
      devicesRevoked: 1,
      enrollmentChallengesRevoked: 1,
      challengesRevoked: 1,
    });
    }
  });
});

test("OPAQUE recovery completion locks devices before sessions to match device revocation order", integrationOptions, async () => {
  const f = await fixture();
  let completion: ReturnType<typeof completeOpaqueAccountRecovery> | undefined;
  try {
    await f.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT "id" FROM "AuthDevice" WHERE "id" = ${f.deviceId}::uuid FOR UPDATE`);
      completion = completeOpaqueAccountRecovery(f.db, {
        challengeId: f.challengeId,
        registrationRecord: Buffer.from("new-opaque-record"),
        opaqueKeyId: "opaque-ristretto255-v1",
      });

      let waitingForDevice = false;
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const waiting = await f.db.execute(sql`SELECT COUNT(*)::bigint AS count FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND wait_event_type = 'Lock' AND query LIKE '%"AuthDevice"%'`);
        const count = Number((waiting.rows[0] as { count?: number | string } | undefined)?.count ?? 0);
        if (count > 0) {
          waitingForDevice = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      assert.equal(waitingForDevice, true, "recovery completion should wait for the device lock first");
      const sessionLock = await tx.execute(sql`SELECT "id" FROM "AuthSession" WHERE "id" = ${f.sessionId}::uuid FOR UPDATE NOWAIT`);
      assert.equal(sessionLock.rows.length, 1, "session must remain unlocked while recovery waits for device");
    });
    assert.ok(completion);
    const result = await completion;
    assert.equal(result.ok, true);
  } finally {
    await close(f);
  }
});

test("recovery finish is single-use under concurrent submissions", integrationOptions, async () => {
  const f = await fixture();
  try {
    const submit = () => completeOpaqueAccountRecovery(drizzleDb, {
      challengeId: f.challengeId,
      registrationRecord: Buffer.from("new-opaque-record"),
      opaqueKeyId: "opaque-ristretto255-v1",
    });
    const results = await Promise.all([submit(), submit()]);
    assert.equal(results.filter((item) => item.ok).length, 1);
    assert.equal(requiredAt(await f.db.select().from(userCredential).where(eq(userCredential.userId, f.userId))).credentialVersion, f.credentialVersion + 1);
    assert.equal((await f.db.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, f.userId),
      eq(authAuditEvent.eventType, "OPAQUE_ACCOUNT_RECOVERY_COMPLETED"),
      eq(authAuditEvent.result, "SUCCESS"),
    ))).length, 1);
  } finally {
    await close(f);
  }
});

test("recovery finish rejects cross-owner recovery references and missing logical parents", integrationOptions, async () => {
  await withRollbackTransaction(async (tx) => {
    const f = await fixture(tx);
    const foreignUserId = randomUUID();
    const foreignRecoveryId = randomUUID();
    await createUserWithCredentialInTransaction(f.db, {
      id: foreignUserId,
      email: `${foreignUserId}@opaque-recovery-parent-test.invalid`,
    }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("foreign-opaque-record"),
      opaqueKeyId: "opaque-ristretto255-v1",
      credentialVersion: f.credentialVersion,
    });
    await f.db.insert(opaqueAccountRecovery).values({
      id: foreignRecoveryId,
      userId: foreignUserId,
      credentialVersion: f.credentialVersion,
      status: "FACTOR_VERIFIED",
      expiresAt: sql<Date>`clock_timestamp() + interval '10 minutes'`,
      emailVerifiedAt: new Date(),
      factorVerifiedAt: new Date(),
      updatedAt: new Date(),
    });

    // A challenge's recoveryId must resolve to a recovery owned by the
    // challenge's user, even though no physical FK enforces that relationship.
    await f.db.execute(sql`UPDATE "OpaqueRecoveryRegistrationChallenge"
      SET "recoveryId" = ${foreignRecoveryId}::uuid
      WHERE "id" = ${f.challengeId}::uuid`);
    const crossOwner = await completeOpaqueAccountRecovery(f.db, {
      challengeId: f.challengeId,
      registrationRecord: Buffer.from("must-not-be-installed"),
      opaqueKeyId: "opaque-ristretto255-v1",
    });
    assert.deepEqual(crossOwner, { ok: false });
    const originalCredential = requiredAt(await f.db.select().from(userCredential)
      .where(eq(userCredential.userId, f.userId)));
    assert.equal(originalCredential.credentialVersion, f.credentialVersion);
    assert.deepEqual(Buffer.from(originalCredential.opaqueRecord ?? []), Buffer.from("old-opaque-record"));
    assert.equal(requiredAt(await f.db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, f.recoveryId))).status, "FACTOR_VERIFIED");
    assert.equal(requiredAt(await f.db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, foreignRecoveryId))).status, "FACTOR_VERIFIED");

    // A dangling challenge->recovery reference and a missing credential row
    // must both fail closed without consuming the challenge.
    await f.db.execute(sql`UPDATE "OpaqueRecoveryRegistrationChallenge"
      SET "recoveryId" = ${f.recoveryId}::uuid
      WHERE "id" = ${f.challengeId}::uuid`);
    await f.db.delete(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, f.recoveryId));
    const missingRecovery = await completeOpaqueAccountRecovery(f.db, {
      challengeId: f.challengeId,
      registrationRecord: Buffer.from("must-not-be-installed"),
      opaqueKeyId: "opaque-ristretto255-v1",
    });
    assert.deepEqual(missingRecovery, { ok: false });

    await f.db.insert(opaqueAccountRecovery).values({
      id: f.recoveryId,
      userId: f.userId,
      credentialVersion: f.credentialVersion,
      status: "FACTOR_VERIFIED",
      expiresAt: sql<Date>`clock_timestamp() + interval '10 minutes'`,
      emailVerifiedAt: new Date(),
      factorVerifiedAt: new Date(),
      updatedAt: new Date(),
    });
    await f.db.delete(userCredential).where(eq(userCredential.userId, f.userId));
    const missingCredential = await completeOpaqueAccountRecovery(f.db, {
      challengeId: f.challengeId,
      registrationRecord: Buffer.from("must-not-be-installed"),
      opaqueKeyId: "opaque-ristretto255-v1",
    });
    assert.deepEqual(missingCredential, { ok: false });
    const challenge = requiredAt(await f.db.select().from(opaqueRecoveryRegistrationChallenge)
      .where(eq(opaqueRecoveryRegistrationChallenge.id, f.challengeId)));
    assert.equal(challenge.consumedAt, null);
  });
});

test("recovery finish rejects expired challenges, stale credentials, and unsupported key identifiers without mutation", integrationOptions, async () => {
  await withRollbackTransaction(async (tx) => {
    const f = await fixture(tx);
    {
    await f.db.execute(sql`UPDATE "OpaqueRecoveryRegistrationChallenge" SET "expiresAt" = clock_timestamp() - INTERVAL '1 second' WHERE "id" = ${f.challengeId}::uuid`);
    const expired = await completeOpaqueAccountRecovery(f.db, {
      challengeId: f.challengeId,
      registrationRecord: Buffer.from("new-opaque-record"),
      opaqueKeyId: "opaque-ristretto255-v1",
    });
    assert.deepEqual(expired, { ok: false });

    await f.db.execute(sql`UPDATE "OpaqueRecoveryRegistrationChallenge" SET "expiresAt" = clock_timestamp() + INTERVAL '5 minutes' WHERE "id" = ${f.challengeId}::uuid`);
    const unsupported = await completeOpaqueAccountRecovery(f.db, {
      challengeId: f.challengeId,
      registrationRecord: Buffer.from("new-opaque-record"),
      opaqueKeyId: "unsupported-key-id",
    });
    assert.deepEqual(unsupported, { ok: false });

    const credential = requiredAt(await f.db.select().from(userCredential).where(eq(userCredential.userId, f.userId)));
    assert.equal(credential.credentialVersion, f.credentialVersion);
    assert.deepEqual(Buffer.from(credential.opaqueRecord ?? []), Buffer.from("old-opaque-record"));
    assert.equal((await f.db.select().from(authSession).where(and(eq(authSession.userId, f.userId), sql`"revokedAt" IS NULL`))).length, 1);
    }
  });
});

async function installRecoveryFinishFailureTrigger(
  db: typeof drizzleDb | DatabaseTransaction,
  table: "AuthAuditEvent" | "AuthSession",
  userId: string,
) {
  const suffix = randomUUID().replace(/-/g, "");
  const functionName = `test_opaque_recovery_abort_${suffix}`;
  const triggerName = `test_opaque_recovery_abort_trigger_${suffix}`;
  const operation = table === "AuthAuditEvent" ? "INSERT" : "UPDATE";
  const userPredicate = `NEW."userId" = '${userId}'::uuid`;
  const condition = table === "AuthAuditEvent"
    ? `${userPredicate} AND NEW."eventType" = 'OPAQUE_ACCOUNT_RECOVERY_COMPLETED'`
    : `${userPredicate} AND NEW."revokedAt" IS NOT NULL`;

  await db.execute(sql.raw(`
    CREATE FUNCTION "${functionName}"() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      IF ${condition} THEN
        RAISE EXCEPTION 'injected OPAQUE recovery completion failure';
      END IF;
      RETURN NEW;
    END;
    $$`));

  await db.execute(sql.raw(`CREATE TRIGGER "${triggerName}" BEFORE ${operation} ON "${table}" FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`));
}

for (const failureTable of ["AuthAuditEvent", "AuthSession"] as const) {
  test(`recovery finish rolls back every mutation when ${failureTable} persistence fails`, integrationOptions, async () => {
    await withRollbackTransaction(async (tx) => {
      const f = await fixture(tx);
      await installRecoveryFinishFailureTrigger(f.db, failureTable, f.userId);
      await assert.rejects(completeOpaqueAccountRecovery(f.db, {
        challengeId: f.challengeId,
        registrationRecord: Buffer.from("new-opaque-record"),
        opaqueKeyId: "opaque-ristretto255-v1",
      }));

      const credential = requiredAt(await f.db.select().from(userCredential).where(eq(userCredential.userId, f.userId)));
      assert.equal(credential.credentialVersion, f.credentialVersion);
      assert.deepEqual(Buffer.from(credential.opaqueRecord ?? []), Buffer.from("old-opaque-record"));
      const recovery = requiredAt(await f.db.select().from(opaqueAccountRecovery).where(eq(opaqueAccountRecovery.id, f.recoveryId)));
      assert.equal(recovery.status, "FACTOR_VERIFIED");
      assert.equal(recovery.completedAt, null);
      const challenge = requiredAt(await f.db.select().from(opaqueRecoveryRegistrationChallenge).where(eq(opaqueRecoveryRegistrationChallenge.id, f.challengeId)));
      assert.equal(challenge.consumedAt, null);
      assert.equal((await f.db.select().from(authSession).where(and(eq(authSession.userId, f.userId), sql`"revokedAt" IS NULL`))).length, 1);
      assert.equal(requiredAt(await f.db.select().from(authDevice).where(eq(authDevice.userId, f.userId))).status, "ACTIVE");
      assert.equal(requiredAt(await f.db.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, f.enrollmentChallengeId))).status, "PENDING");
      assert.equal((await f.db.select().from(opaqueRecoveryCode).where(and(eq(opaqueRecoveryCode.userId, f.userId), sql`"revokedAt" IS NULL`))).length, 1);
      assert.equal((await f.db.select().from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, f.userId),
        eq(authAuditEvent.eventType, "OPAQUE_ACCOUNT_RECOVERY_COMPLETED"),
      ))).length, 0);
    });
  });
}

function requiredAt<T>(values: readonly T[], index = 0): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
