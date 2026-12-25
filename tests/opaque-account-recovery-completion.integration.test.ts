import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { db as drizzleDb } from "../lib/db/client";
import { completeOpaqueAccountRecovery } from "../lib/security/opaque-account-recovery-completion";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

async function fixture() {
  if (!databaseUrl) throw new Error("AUTH_PERSISTENCE_TEST_DATABASE_URL is required");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const recoveryId = randomUUID();
  const challengeId = randomUUID();
  const legacyChallengeId = randomUUID();
  const enrollmentChallengeId = randomUUID();
  const credentialVersion = 12;
  try {
    const databaseClock = await db.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS "now"`;
    const now = new Date(requiredAt(databaseClock, 0).now.getTime() + 10 * 60_000);
    await createUserWithCredential(db, {
      id: userId,
      email: `${userId}@opaque-recovery-finish-test.invalid`,
    }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("old-opaque-record"),
      opaqueKeyId: "opaque-ristretto255-v1",
      credentialVersion,
    });
    await db.opaqueAccountRecovery.create({
      data: {
        id: recoveryId,
        userId,
        credentialVersion,
        status: "FACTOR_VERIFIED",
        expiresAt: now,
        emailVerifiedAt: new Date(),
        factorVerifiedAt: new Date(),
      },
    });
    await db.opaqueRecoveryRegistrationChallenge.create({
      data: { id: challengeId, userId, recoveryId, credentialVersion, expiresAt: now },
    });
    await db.opaqueRecoveryCode.create({
      data: { userId, credentialVersion, codeHash: createHash("sha256").update(randomUUID()).digest("hex") },
    });
    const device = await db.authDevice.create({
      data: { userId, publicKeySpki: Buffer.from("test-device-public-key") },
    });
    const session = await db.authSession.create({
      data: {
        userId,
        tokenHash: createHash("sha256").update(randomUUID()).digest("hex"),
        deviceId: device.id,
        deviceOwnerId: userId,
        credentialVersion,
        expiresAt: now,
      },
    });
    await db.secureChannel.create({
      data: {
        userId,
        sessionId: session.id,
        deviceId: device.id,
        keyVersion: "test-key-v1",
        wrappedTrafficKeys: Buffer.from("wrapped-keys"),
        noncePrefixClient: Buffer.from("client"),
        noncePrefixServer: Buffer.from("server"),
        expiresAt: now,
      },
    });
    await db.recoveryChallenge.create({
      data: {
        id: legacyChallengeId,
        userId,
        sessionId: session.id,
        deviceId: device.id,
        nonceHash: createHash("sha256").update(randomUUID()).digest("hex"),
        expiresAt: now,
      },
    });
    await db.deviceEnrollmentChallenge.create({
      data: {
        id: enrollmentChallengeId,
        userId,
        sessionId: session.id,
        credentialVersion,
        nonceHash: createHash("sha256").update(randomUUID()).digest("hex"),
        origin: "https://calendar.example.test",
        expiresAt: now,
      },
    });
    await db.opaqueLoginState.create({
      data: {
        userId,
        wrappedDek: { keyId: "test-kek", wrappedKey: "fixture" },
        nonce: Buffer.alloc(12),
        ciphertext: Buffer.from("encrypted-login-state"),
        authTag: Buffer.alloc(16),
        expiresAt: now,
      },
    });
    await db.opaqueRegistrationChallenge.create({
      data: { userId, credentialVersion, expiresAt: now },
    });
    return { db, userId, recoveryId, challengeId, legacyChallengeId, enrollmentChallengeId, deviceId: device.id, sessionId: session.id, credentialVersion };
  } catch (error) {
    await deleteUserFixtures(db, userId);
    await db.$disconnect();
    throw error;
  }
}

async function close(f: Awaited<ReturnType<typeof fixture>>) {
  try {
    await deleteUserFixtures(f.db, f.userId);
  } finally {
    // A failed fixture cleanup must not leave the PostgreSQL client connected.
    await f.db.$disconnect();
  }
}

test("recovery finish atomically replaces the credential and revokes prior authorization state without creating a session", integrationOptions, async () => {
  const f = await fixture();
  try {
    const nextRecord = Buffer.from("new-opaque-registration-record");
    const legacyResetTokenHash = createHash("sha256").update(randomUUID()).digest("hex");
    const resetExpiry = await f.db.$queryRaw<Array<{ expiresAt: Date }>>`
      SELECT clock_timestamp() + interval '30 minutes' AS "expiresAt"
    `;
    await f.db.passwordResetToken.create({
      data: { userId: f.userId, tokenHash: legacyResetTokenHash, expiresAt: requiredAt(resetExpiry, 0).expiresAt },
    });
    const result = await completeOpaqueAccountRecovery(drizzleDb, {
      challengeId: f.challengeId,
      registrationRecord: nextRecord,
      opaqueKeyId: "opaque-ristretto255-v1",
    });
    assert.deepEqual(result, { ok: true, userId: f.userId, credentialVersion: f.credentialVersion + 1 });

    const credential = await f.db.userCredential.findUniqueOrThrow({ where: { userId: f.userId } });
    assert.equal(credential.authScheme, "OPAQUE");
    assert.equal(credential.credentialVersion, f.credentialVersion + 1);
    assert.deepEqual(Buffer.from(credential.opaqueRecord ?? []), nextRecord);

    const recovery = await f.db.opaqueAccountRecovery.findUniqueOrThrow({ where: { id: f.recoveryId } });
    assert.equal(recovery.status, "COMPLETED");
    assert.ok(recovery.completedAt);

    assert.ok((await f.db.authSession.findFirstOrThrow({ where: { userId: f.userId } })).revokedAt);
    assert.equal((await f.db.authDevice.findFirstOrThrow({ where: { userId: f.userId } })).status, "REVOKED");
    assert.equal(await f.db.passwordResetToken.count({ where: { userId: f.userId } }), 0);
    assert.equal((await f.db.secureChannel.findFirstOrThrow({ where: { userId: f.userId } })).status, "REVOKED");
    assert.ok((await f.db.opaqueLoginState.findFirstOrThrow({ where: { userId: f.userId } })).consumedAt);
    assert.ok((await f.db.opaqueRegistrationChallenge.findFirstOrThrow({ where: { userId: f.userId } })).consumedAt);
    assert.ok((await f.db.opaqueRecoveryRegistrationChallenge.findUniqueOrThrow({ where: { id: f.challengeId } })).consumedAt);
    assert.ok((await f.db.opaqueRecoveryCode.findFirstOrThrow({ where: { userId: f.userId } })).revokedAt);
    assert.equal((await f.db.recoveryChallenge.findUniqueOrThrow({ where: { id: f.legacyChallengeId } })).status, "REVOKED");
    assert.equal((await f.db.deviceEnrollmentChallenge.findUniqueOrThrow({ where: { id: f.enrollmentChallengeId } })).status, "REVOKED");
    assert.equal(await f.db.authSession.count({ where: { userId: f.userId, revokedAt: null } }), 0);
    const recoveryAudit = await f.db.authAuditEvent.findFirstOrThrow({
      where: { userId: f.userId, eventType: "OPAQUE_ACCOUNT_RECOVERY_COMPLETED", result: "SUCCESS" },
    });
    assert.deepEqual(recoveryAudit.metadata, {
      recoveryId: f.recoveryId,
      credentialVersion: f.credentialVersion + 1,
      sessionsRevoked: 1,
      channelsRevoked: 1,
      devicesRevoked: 1,
      enrollmentChallengesRevoked: 1,
      challengesRevoked: 1,
    });
  } finally {
    await close(f);
  }
});

test("OPAQUE recovery completion locks devices before sessions to match device revocation order", integrationOptions, async () => {
  const f = await fixture();
  let completion: ReturnType<typeof completeOpaqueAccountRecovery> | undefined;
  try {
    await f.db.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(
        'SELECT "id" FROM "AuthDevice" WHERE "id" = $1::uuid FOR UPDATE',
        f.deviceId,
      );

      completion = completeOpaqueAccountRecovery(drizzleDb, {
        challengeId: f.challengeId,
        registrationRecord: Buffer.from("new-opaque-record"),
        opaqueKeyId: "opaque-ristretto255-v1",
      });

      let waitingForDevice = false;
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const waiting = await f.db.$queryRawUnsafe<Array<{ count: bigint }>>(
          "SELECT COUNT(*)::bigint AS count FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND wait_event_type = 'Lock' AND query LIKE '%\"AuthDevice\"%'",
        );
        if (Number(waiting[0]?.count ?? 0) > 0) {
          waitingForDevice = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      assert.equal(waitingForDevice, true, "recovery completion should wait for the device lock first");

      const sessionLock = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        'SELECT "id" FROM "AuthSession" WHERE "id" = $1::uuid FOR UPDATE NOWAIT',
        f.sessionId,
      );
      assert.equal(sessionLock.length, 1, "session must remain unlocked while recovery waits for device");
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
    assert.equal(await f.db.userCredential.findUniqueOrThrow({ where: { userId: f.userId } }).then((row) => row.credentialVersion), f.credentialVersion + 1);
    assert.equal(await f.db.authAuditEvent.count({
      where: { userId: f.userId, eventType: "OPAQUE_ACCOUNT_RECOVERY_COMPLETED", result: "SUCCESS" },
    }), 1);
  } finally {
    await close(f);
  }
});

test("recovery finish rejects expired challenges, stale credentials, and unsupported key identifiers without mutation", integrationOptions, async () => {
  const f = await fixture();
  try {
    await f.db.$executeRaw`
      UPDATE "OpaqueRecoveryRegistrationChallenge"
      SET "expiresAt" = clock_timestamp() - INTERVAL '1 second'
      WHERE "id" = ${f.challengeId}::uuid
    `;
    const expired = await completeOpaqueAccountRecovery(drizzleDb, {
      challengeId: f.challengeId,
      registrationRecord: Buffer.from("new-opaque-record"),
      opaqueKeyId: "opaque-ristretto255-v1",
    });
    assert.deepEqual(expired, { ok: false });

    await f.db.$executeRaw`
      UPDATE "OpaqueRecoveryRegistrationChallenge"
      SET "expiresAt" = clock_timestamp() + INTERVAL '5 minutes'
      WHERE "id" = ${f.challengeId}::uuid
    `;
    const unsupported = await completeOpaqueAccountRecovery(drizzleDb, {
      challengeId: f.challengeId,
      registrationRecord: Buffer.from("new-opaque-record"),
      opaqueKeyId: "unsupported-key-id",
    });
    assert.deepEqual(unsupported, { ok: false });

    const credential = await f.db.userCredential.findUniqueOrThrow({ where: { userId: f.userId } });
    assert.equal(credential.credentialVersion, f.credentialVersion);
    assert.deepEqual(Buffer.from(credential.opaqueRecord ?? []), Buffer.from("old-opaque-record"));
    assert.equal(await f.db.authSession.count({ where: { userId: f.userId, revokedAt: null } }), 1);
  } finally {
    await close(f);
  }
});


async function installRecoveryFinishFailureTrigger(
  db: PrismaClient,
  table: "AuthAuditEvent" | "AuthSession",
  userId: string,
) {
  const suffix = randomUUID().replace(/-/g, "");
  const functionName = `test_opaque_recovery_abort_${suffix}`;
  const triggerName = `test_opaque_recovery_abort_trigger_${suffix}`;
  const operation = table === "AuthAuditEvent" ? "INSERT" : "UPDATE";
  // Integration test files run concurrently against the same isolated
  // database. Scope the injected failure to this fixture user so it cannot
  // intercept another test's legitimate session revocation or audit write.
  const userPredicate = `NEW."userId" = '${userId}'::uuid`;
  const condition = table === "AuthAuditEvent"
    ? `${userPredicate} AND NEW."eventType" = 'OPAQUE_ACCOUNT_RECOVERY_COMPLETED'`
    : `${userPredicate} AND NEW."revokedAt" IS NOT NULL`;

  await db.$executeRawUnsafe(`
    CREATE FUNCTION "${functionName}"() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      IF ${condition} THEN
        RAISE EXCEPTION 'injected OPAQUE recovery completion failure';
      END IF;
      RETURN NEW;
    END;
    $$
  `);

  try {
    await db.$executeRawUnsafe(`
      CREATE TRIGGER "${triggerName}"
      BEFORE ${operation} ON "${table}"
      FOR EACH ROW EXECUTE FUNCTION "${functionName}"()
    `);
  } catch (error) {
    // Setup may fail after the function exists but before the trigger does.
    // Remove the partially-created fixture object before propagating failure.
    await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${functionName}"()`);
    throw error;
  }

  return async () => {
    // Always attempt to remove the function after dropping its dependent trigger.
    try {
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${triggerName}" ON "${table}"`);
    } finally {
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${functionName}"()`);
    }
  };
}

for (const failureTable of ["AuthAuditEvent", "AuthSession"] as const) {
  test(`recovery finish rolls back every mutation when ${failureTable} persistence fails`, integrationOptions, async () => {
    const f = await fixture();
    let removeFailureTrigger: (() => Promise<void>) | undefined;
    try {
      removeFailureTrigger = await installRecoveryFinishFailureTrigger(f.db, failureTable, f.userId);
      await assert.rejects(completeOpaqueAccountRecovery(drizzleDb, {
        challengeId: f.challengeId,
        registrationRecord: Buffer.from("new-opaque-record"),
        opaqueKeyId: "opaque-ristretto255-v1",
      }));

      const credential = await f.db.userCredential.findUniqueOrThrow({ where: { userId: f.userId } });
      assert.equal(credential.credentialVersion, f.credentialVersion);
      assert.deepEqual(Buffer.from(credential.opaqueRecord ?? []), Buffer.from("old-opaque-record"));

      const recovery = await f.db.opaqueAccountRecovery.findUniqueOrThrow({ where: { id: f.recoveryId } });
      assert.equal(recovery.status, "FACTOR_VERIFIED");
      assert.equal(recovery.completedAt, null);

      const challenge = await f.db.opaqueRecoveryRegistrationChallenge.findUniqueOrThrow({ where: { id: f.challengeId } });
      assert.equal(challenge.consumedAt, null);
      assert.equal(await f.db.authSession.count({ where: { userId: f.userId, revokedAt: null } }), 1);
      assert.equal((await f.db.authDevice.findFirstOrThrow({ where: { userId: f.userId } })).status, "ACTIVE");
      assert.equal((await f.db.deviceEnrollmentChallenge.findUniqueOrThrow({ where: { id: f.enrollmentChallengeId } })).status, "PENDING");
      assert.equal(await f.db.opaqueRecoveryCode.count({ where: { userId: f.userId, revokedAt: null } }), 1);
      assert.equal(await f.db.authAuditEvent.count({
        where: { userId: f.userId, eventType: "OPAQUE_ACCOUNT_RECOVERY_COMPLETED" },
      }), 0);
    } finally {
      try {
        await removeFailureTrigger?.();
      } finally {
        // Continue fixture cleanup even if trigger teardown itself fails.
        await close(f);
      }
    }
  });
}


function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
