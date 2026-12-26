import { deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { test } from "node:test";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db as drizzleDb } from "../lib/db/client";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import { authAuditEvent, authDevice, authKeyRotation, authRateLimit, authSession, deviceEnrollmentChallenge, opaqueServerKeyVersion, passwordResetToken, recoveryChallenge, secureChannel, user, userCredential } from "../lib/db/schema";
import { completeRecoveryWithChallenge, revokeAuthDevice, revokeAuthSession, revokeUserAuthSessions } from "../lib/security/auth-persistence";
import { consumeAuthRateLimitBucket, enforceAuthRateLimit } from "../lib/auth-rate-limit";
import { discardPasswordResetToken, reservePasswordResetToken } from "../lib/security/password-reset";
import { consumePasswordResetToken } from "../lib/security/password-reset-consumption";
import { startAuthKeyRotation } from "../lib/security/auth-key-rotation";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 30_000 };

async function withRollbackDrizzleFixture(run: (tx: import("../lib/db/client").DatabaseTransaction, ids: {
  userId: string; deviceId: string; sessionId: string; challengeId: string;
  enrollmentChallengeId: string; nonceHash: string; tokenHash: string;
}) => Promise<void>) {
  if (!databaseUrl) return;
  const ids = {
    userId: randomUUID(), deviceId: randomUUID(), sessionId: randomUUID(),
    challengeId: randomUUID(), enrollmentChallengeId: randomUUID(),
    nonceHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
    tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
  };
  await withRollbackTransaction(async (tx) => {
    await tx.insert(user).values({
      id: ids.userId, email: `${ids.userId}@auth-persistence-test.invalid`, updatedAt: new Date(),
    });
    await tx.insert(authDevice).values({
      id: ids.deviceId, userId: ids.userId, publicKeySpki: randomBytes(91), status: "ACTIVE",
    });
    await tx.insert(authSession).values({
      id: ids.sessionId, userId: ids.userId, deviceId: ids.deviceId, deviceOwnerId: ids.userId,
      tokenHash: ids.tokenHash, expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await tx.insert(recoveryChallenge).values({
      id: ids.challengeId, userId: ids.userId, sessionId: ids.sessionId, deviceId: ids.deviceId,
      nonceHash: ids.nonceHash, expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await tx.insert(deviceEnrollmentChallenge).values({
      id: ids.enrollmentChallengeId, userId: ids.userId, sessionId: ids.sessionId,
      credentialVersion: 0, nonceHash: ids.nonceHash, origin: "https://calendar.example.test",
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await tx.insert(secureChannel).values({
      id: randomUUID(), userId: ids.userId, sessionId: ids.sessionId, deviceId: ids.deviceId,
      keyVersion: "test-v1", wrappedTrafficKeys: randomBytes(64), noncePrefixClient: randomBytes(4),
      noncePrefixServer: randomBytes(4), expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await run(tx, ids);
  });
  assert.equal((await drizzleDb.select({ id: user.id }).from(user).where(eq(user.id, ids.userId))).length, 0,
    "the user fixture must be absent after the outer transaction rolls back");
}

async function withDrizzleFixture(run: (ids: {
  userId: string; deviceId: string; sessionId: string; challengeId: string;
  enrollmentChallengeId: string; nonceHash: string; tokenHash: string;
}) => Promise<void>) {
  if (!databaseUrl) return;
  const userId = randomUUID();
  const deviceId = randomUUID();
  const sessionId = randomUUID();
  const challengeId = randomUUID();
  const enrollmentChallengeId = randomUUID();
  const nonceHash = createHash("sha256").update(randomBytes(32)).digest("hex");
  const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
  try {
    await drizzleDb.insert(user).values({
      id: userId, email: `${userId}@auth-persistence-test.invalid`, updatedAt: new Date(),
    });
    await drizzleDb.insert(authDevice).values({
      id: deviceId, userId, publicKeySpki: randomBytes(91), status: "ACTIVE",
    });
    await drizzleDb.insert(authSession).values({
      id: sessionId, userId, deviceId, deviceOwnerId: userId, tokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await drizzleDb.insert(recoveryChallenge).values({
      id: challengeId, userId, sessionId, deviceId, nonceHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await drizzleDb.insert(deviceEnrollmentChallenge).values({
      id: enrollmentChallengeId, userId, sessionId, credentialVersion: 0,
      nonceHash, origin: "https://calendar.example.test",
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await drizzleDb.insert(secureChannel).values({
      id: randomUUID(), userId, sessionId, deviceId, keyVersion: "test-v1",
      wrappedTrafficKeys: randomBytes(64), noncePrefixClient: randomBytes(4),
      noncePrefixServer: randomBytes(4),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await run({ userId, deviceId, sessionId, challengeId, enrollmentChallengeId, nonceHash, tokenHash });
  } finally {
    await deleteUserFixtures( userId);
  }
}

test("recovery challenge is consumed exactly once under concurrent requests", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    let completed = 0;
    const input = { ...ids };
    const results = await Promise.all([
      completeRecoveryWithChallenge(drizzleDb, input, async () => { completed += 1; return "ok"; }),
      completeRecoveryWithChallenge(drizzleDb, input, async () => { completed += 1; return "ok"; }),
    ]);
    assert.equal(results.filter((value) => value === "ok").length, 1);
    assert.equal(completed, 1);
    const challenge = await drizzleDb.select().from(recoveryChallenge)
      .where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0));
    assert.equal(challenge.status, "CONSUMED");
    assert.ok(challenge.consumedAt);
  });
});

test("recovery rejects a challenge that expires while waiting for the challenge lock", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    let recoveryPromise: Promise<string | null> | undefined;
    await drizzleDb.transaction(async (tx) => {
      await tx.execute(sql`
        SELECT "id" FROM "RecoveryChallenge" WHERE "id" = ${ids.challengeId}::uuid FOR UPDATE
      `);
      await tx.update(recoveryChallenge)
        .set({ expiresAt: sql<Date>`clock_timestamp() + interval '100 milliseconds'` })
        .where(eq(recoveryChallenge.id, ids.challengeId));
      recoveryPromise = completeRecoveryWithChallenge(
        drizzleDb, { ...ids }, async () => "must-not-complete",
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    assert.ok(recoveryPromise);
    assert.equal(await recoveryPromise, null);
    const challenge = await drizzleDb.select().from(recoveryChallenge)
      .where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0));
    assert.equal(challenge.status, "PENDING");
    assert.equal(challenge.consumedAt, null);
  });
});

test("recovery rejects a session that expires while waiting for the session lock", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    let recoveryPromise: Promise<string | null> | undefined;
    await drizzleDb.transaction(async (tx) => {
      await tx.execute(sql`
        SELECT "id" FROM "AuthSession" WHERE "id" = ${ids.sessionId}::uuid FOR UPDATE
      `);
      await tx.update(authSession)
        .set({ expiresAt: sql<Date>`clock_timestamp() + interval '100 milliseconds'` })
        .where(eq(authSession.id, ids.sessionId));
      recoveryPromise = completeRecoveryWithChallenge(
        drizzleDb, { ...ids }, async () => "must-not-complete",
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    assert.ok(recoveryPromise);
    assert.equal(await recoveryPromise, null);
    const challenge = await drizzleDb.select().from(recoveryChallenge)
      .where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0));
    assert.equal(challenge.status, "PENDING");
    assert.equal(challenge.consumedAt, null);
  });
});

test("single-session logout revokes only artifacts bound to that session", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    const otherSessionId = randomUUID();
    const otherChallengeId = randomUUID();
    const otherTokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const otherNonceHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    await tx.insert(authSession).values({
      id: otherSessionId, userId: ids.userId, deviceId: ids.deviceId,
      deviceOwnerId: ids.userId, tokenHash: otherTokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await tx.insert(recoveryChallenge).values({
      id: otherChallengeId, userId: ids.userId, sessionId: otherSessionId,
      deviceId: ids.deviceId, nonceHash: otherNonceHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await tx.insert(secureChannel).values({
      id: randomUUID(), userId: ids.userId, sessionId: otherSessionId,
      deviceId: ids.deviceId, keyVersion: "test-v1", wrappedTrafficKeys: randomBytes(64),
      noncePrefixClient: randomBytes(4), noncePrefixServer: randomBytes(4),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });

    assert.equal(await revokeAuthSession(tx, ids.tokenHash), true);
    const [session, channel, challenge, enrollmentChallenge, otherSession, otherChannel, otherChallenge] = await Promise.all([
      tx.select().from(authSession).where(eq(authSession.id, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(secureChannel).where(eq(secureChannel.sessionId, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, ids.enrollmentChallengeId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(authSession).where(eq(authSession.id, otherSessionId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(secureChannel).where(eq(secureChannel.sessionId, otherSessionId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, otherChallengeId)).then((rows) => requiredAt(rows, 0)),
    ]);
    assert.ok(session.revokedAt);
    assert.equal(channel.status, "REVOKED");
    assert.ok(channel.revokedAt);
    assert.equal(challenge.status, "REVOKED");
    assert.equal(enrollmentChallenge.status, "REVOKED");
    assert.equal(otherSession.revokedAt, null);
    assert.equal(otherChannel.status, "ACTIVE");
    assert.equal(otherChannel.revokedAt, null);
    assert.equal(otherChallenge.status, "PENDING");
    assert.equal(await revokeAuthSession(tx, ids.tokenHash), false);
  });
});

test("user-wide credential revocation invalidates pending and dangling user-owned authorization references", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    const danglingEnrollmentChallengeId = randomUUID();
    const danglingRecoveryChallengeId = randomUUID();
    const danglingChannelId = randomUUID();
    const danglingSessionId = randomUUID();
    await tx.insert(deviceEnrollmentChallenge).values({
      id: danglingEnrollmentChallengeId, userId: ids.userId, sessionId: danglingSessionId,
      credentialVersion: 0, nonceHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      origin: "https://calendar.example.test",
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await tx.insert(recoveryChallenge).values({
      id: danglingRecoveryChallengeId, userId: ids.userId, sessionId: danglingSessionId,
      deviceId: ids.deviceId, nonceHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await tx.insert(secureChannel).values({
      id: danglingChannelId, userId: ids.userId, sessionId: danglingSessionId,
      deviceId: ids.deviceId, keyVersion: "test-v1", wrappedTrafficKeys: randomBytes(64),
      noncePrefixClient: randomBytes(4), noncePrefixServer: randomBytes(4),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });

    const revokedCount = await revokeUserAuthSessions(tx, ids.userId);
    assert.equal(revokedCount, 1);
    const enrollmentChallenges = await tx.select().from(deviceEnrollmentChallenge)
      .where(eq(deviceEnrollmentChallenge.userId, ids.userId));
    assert.equal(enrollmentChallenges.length, 2);
    assert.ok(enrollmentChallenges.every((challenge) => challenge.status === "REVOKED"));

    const recoveryChallenges = await tx.select().from(recoveryChallenge)
      .where(eq(recoveryChallenge.userId, ids.userId));
    assert.equal(recoveryChallenges.length, 2);
    assert.ok(recoveryChallenges.every((challenge) => challenge.status === "REVOKED"));

    const channels = await tx.select().from(secureChannel)
      .where(eq(secureChannel.userId, ids.userId));
    assert.equal(channels.length, 2);
    assert.ok(channels.every((channel) => channel.status === "REVOKED" && channel.revokedAt));
  });
});

test("device revocation invalidates every session bound to the device even with incomplete legacy owner metadata", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    const ownerlessSessionId = randomUUID();
    await tx.insert(authSession).values({
      id: ownerlessSessionId, userId: ids.userId, deviceId: ids.deviceId,
      deviceOwnerId: null, tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });

    const result = await revokeAuthDevice(tx, {
      userId: ids.userId, deviceId: ids.deviceId, reason: "integration-test",
    });
    assert.deepEqual(result, {
      revoked: true, sessionsRevoked: 2, channelsRevoked: 1,
      challengesRevoked: 1, enrollmentChallengesRevoked: 1,
    });

    const [device, session, ownerlessSession, channel, challenge] = await Promise.all([
      tx.select().from(authDevice).where(eq(authDevice.id, ids.deviceId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(authSession).where(eq(authSession.id, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(authSession).where(eq(authSession.id, ownerlessSessionId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(secureChannel).where(eq(secureChannel.deviceId, ids.deviceId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0)),
    ]);
    assert.equal(device.status, "REVOKED");
    assert.ok(device.revokedAt);
    assert.ok(session.revokedAt);
    assert.ok(ownerlessSession.revokedAt);
    assert.equal(channel.status, "REVOKED");
    assert.ok(channel.revokedAt);
    assert.equal(challenge.status, "REVOKED");

    const auditEvents = await tx.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId),
      eq(authAuditEvent.deviceId, ids.deviceId),
      eq(authAuditEvent.eventType, "DEVICE_REVOKED"),
    ));
    const auditEvent = requiredAt(auditEvents, 0);
    assert.equal(auditEvent.result, "SUCCESS");
    assert.deepEqual(auditEvent.metadata, {
      reason: "integration-test",
      sessionsRevoked: 2,
      channelsRevoked: 1,
      challengesRevoked: 1,
      enrollmentChallengesRevoked: 1,
    });

    assert.deepEqual(await revokeAuthDevice(tx, {
      userId: ids.userId, deviceId: ids.deviceId, reason: "duplicate-attempt",
    }), {
      revoked: false, sessionsRevoked: 0, channelsRevoked: 0,
      challengesRevoked: 0, enrollmentChallengesRevoked: 0,
    });
    const successEvents = await tx.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId),
      eq(authAuditEvent.deviceId, ids.deviceId),
      eq(authAuditEvent.eventType, "DEVICE_REVOKED"),
      eq(authAuditEvent.result, "SUCCESS"),
    ));
    assert.equal(successEvents.length, 1);

    const recovery = await completeRecoveryWithChallenge(tx, { ...ids }, async () => "unexpected");
    assert.equal(recovery, null);
  });
});

test("device revocation clears cross-owner dangling references without granting recovery", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    const otherUserId = randomUUID();
    const otherSessionId = randomUUID();
    const otherChallengeId = randomUUID();
    const otherEnrollmentChallengeId = randomUUID();
    const otherChannelId = randomUUID();
    const otherTokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const otherNonceHash = createHash("sha256").update(randomBytes(32)).digest("hex");

    await tx.insert(user).values({
      id: otherUserId, email: `${otherUserId}@auth-persistence-test.invalid`, updatedAt: new Date(),
    });
      const constraints = await tx.execute(sql`
        SELECT pg_get_constraintdef(oid) AS "definition", convalidated AS "validated"
        FROM pg_constraint
        WHERE conrelid = '"AuthSession"'::regclass
          AND conname = 'AuthSession_deviceOwner_matches_user_check'
      `);
      const constraintRows = constraints.rows as Array<{ definition: string; validated: boolean }>;
      assert.equal(constraintRows.length, 1);
      assert.equal(requiredAt(constraintRows, 0).validated, true);
      assert.match(requiredAt(constraintRows, 0).definition, /deviceOwnerId.*userId/);

      const rejectedOwnerSessionId = randomUUID();
      await assert.rejects(() => tx.transaction(async (savepoint) => {
        await savepoint.insert(authSession).values({
          id: rejectedOwnerSessionId, userId: otherUserId, deviceId: ids.deviceId,
          deviceOwnerId: ids.userId,
          tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
          expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
        });
      }));
      const rejectedRows = await tx.select({ id: authSession.id }).from(authSession)
        .where(eq(authSession.id, rejectedOwnerSessionId));
      assert.equal(rejectedRows.length, 0, "the CHECK must reject an explicit owner/user mismatch");

      await tx.insert(authSession).values({
        id: otherSessionId, userId: otherUserId, deviceId: ids.deviceId,
        deviceOwnerId: otherUserId, tokenHash: otherTokenHash,
        expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
      });
      await tx.insert(recoveryChallenge).values({
        id: otherChallengeId, userId: otherUserId, sessionId: otherSessionId,
        deviceId: ids.deviceId, nonceHash: otherNonceHash,
        expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
      });
      await tx.insert(deviceEnrollmentChallenge).values({
        id: otherEnrollmentChallengeId, userId: otherUserId, sessionId: otherSessionId,
        credentialVersion: 0, nonceHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
        origin: "https://calendar.example.test",
        expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
      });
      await tx.insert(secureChannel).values({
        id: otherChannelId, userId: otherUserId, sessionId: otherSessionId,
        deviceId: ids.deviceId, keyVersion: "test-v1", wrappedTrafficKeys: randomBytes(64),
        noncePrefixClient: randomBytes(4), noncePrefixServer: randomBytes(4),
        expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
      });

      let callbackCalled = false;
      const recovery = await completeRecoveryWithChallenge(tx, {
        userId: otherUserId, deviceId: ids.deviceId, sessionId: otherSessionId,
        challengeId: otherChallengeId, nonceHash: otherNonceHash,
      }, async () => {
        callbackCalled = true;
        return "must-not-complete";
      });
      assert.equal(recovery, null);
      assert.equal(callbackCalled, false);

      const beforeRevoke = await tx.select().from(recoveryChallenge)
        .where(eq(recoveryChallenge.id, otherChallengeId)).then((rows) => requiredAt(rows, 0));
      assert.equal(beforeRevoke.status, "PENDING");
      assert.equal(beforeRevoke.consumedAt, null);

      const result = await revokeAuthDevice(tx, {
        userId: ids.userId, deviceId: ids.deviceId, reason: "cross-owner-dangling-reference-test",
      });
      assert.deepEqual(result, {
        revoked: true, sessionsRevoked: 2, channelsRevoked: 2,
        challengesRevoked: 2, enrollmentChallengesRevoked: 2,
      });

      const [otherSession, otherChallenge, otherChannel, otherEnrollmentChallenge] = await Promise.all([
        tx.select().from(authSession).where(eq(authSession.id, otherSessionId)).then((rows) => requiredAt(rows, 0)),
        tx.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, otherChallengeId)).then((rows) => requiredAt(rows, 0)),
        tx.select().from(secureChannel).where(eq(secureChannel.id, otherChannelId)).then((rows) => requiredAt(rows, 0)),
        tx.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, otherEnrollmentChallengeId)).then((rows) => requiredAt(rows, 0)),
      ]);
      assert.ok(otherSession.revokedAt);
      assert.equal(otherChallenge.status, "REVOKED");
      assert.equal(otherChannel.status, "REVOKED");
      assert.equal(otherEnrollmentChallenge.status, "REVOKED");
  });
});
test("failed recovery completion rolls back challenge consumption", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    await assert.rejects(
      () => completeRecoveryWithChallenge(tx, { ...ids }, async () => {
        throw new Error("simulated channel persistence failure");
      }),
      /simulated channel persistence failure/,
    );
    const challenge = await tx.select().from(recoveryChallenge)
      .where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0));
    assert.equal(challenge.status, "PENDING");
    assert.equal(challenge.consumedAt, null);
  });
});

test("device revocation waits for an in-flight recovery transaction and then invalidates its state", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    let markCallbackStarted!: () => void;
    let releaseRecovery!: () => void;
    const callbackStarted = new Promise<void>((resolve) => { markCallbackStarted = resolve; });
    const recoveryGate = new Promise<void>((resolve) => { releaseRecovery = resolve; });
    const recoveryPromise = completeRecoveryWithChallenge(drizzleDb, { ...ids }, async () => {
      markCallbackStarted();
      await recoveryGate;
      return "recovery-completed";
    });

    const startup = await Promise.race([
      callbackStarted.then(() => ({ callbackStarted: true as const })),
      recoveryPromise.then((result) => ({ callbackStarted: false as const, result })),
    ]);
    assert.equal(
      startup.callbackStarted,
      true,
      `recovery should reach its callback before revocation starts; got ${"result" in startup ? String(startup.result) : "no result"}`,
    );

    const revocationPromise = revokeAuthDevice(drizzleDb, {
      userId: ids.userId, deviceId: ids.deviceId, reason: "concurrent-recovery-test",
    });
    let lockWaitObserved = false;
    try {
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const waiting = await drizzleDb.execute(sql`
          SELECT COUNT(*)::bigint AS "count"
          FROM pg_stat_activity
          WHERE pid <> pg_backend_pid()
            AND wait_event_type = 'Lock'
            AND query ILIKE '%from "AuthDevice"%'
        `);
        const rows = waiting.rows as Array<{ count: bigint | string }>;
        if (Number(requiredAt(rows, 0).count) > 0) {
          lockWaitObserved = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    } finally {
      releaseRecovery();
    }

    const recoveryResult = await recoveryPromise;
    const revocation = await revocationPromise;
    assert.equal(lockWaitObserved, true, "revocation should wait on the device row held by recovery");
    assert.equal(recoveryResult, "recovery-completed");
    assert.deepEqual(revocation, {
      revoked: true, sessionsRevoked: 1, channelsRevoked: 1,
      challengesRevoked: 0, enrollmentChallengesRevoked: 1,
    });

    const [device, session, channel, challenge, auditEvent] = await Promise.all([
      drizzleDb.select().from(authDevice).where(eq(authDevice.id, ids.deviceId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(authSession).where(eq(authSession.id, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(secureChannel).where(eq(secureChannel.deviceId, ids.deviceId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "DEVICE_REVOKED"),
      )).then((rows) => requiredAt(rows, 0)),
    ]);
    assert.equal(device.status, "REVOKED");
    assert.ok(device.revokedAt);
    assert.ok(session.revokedAt);
    assert.equal(channel.status, "REVOKED");
    assert.ok(channel.revokedAt);
    assert.equal(challenge.status, "CONSUMED");
    assert.ok(challenge.consumedAt);
    assert.equal(auditEvent.result, "SUCCESS");
    assert.deepEqual(auditEvent.metadata, {
      reason: "concurrent-recovery-test",
      sessionsRevoked: 1,
      channelsRevoked: 1,
      challengesRevoked: 0,
      enrollmentChallengesRevoked: 1,
    });
  });
});

test("recovery rejects a session whose credential version is stale even when it was not revoked", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    await tx.insert(userCredential).values({
      id: randomUUID(), userId: ids.userId, authScheme: "LEGACY_SCRYPT",
      credentialVersion: 1, updatedAt: new Date(),
    });

    let callbackCalled = false;
    const result = await completeRecoveryWithChallenge(tx, { ...ids }, async () => {
      callbackCalled = true;
      return "must-not-complete";
    });
    assert.equal(result, null);
    assert.equal(callbackCalled, false);
    const [session, challenge] = await Promise.all([
      tx.select().from(authSession).where(eq(authSession.id, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0)),
    ]);
    assert.equal(session.revokedAt, null);
    assert.equal(session.credentialVersion, 0);
    assert.equal(challenge.status, "PENDING");
    assert.equal(challenge.consumedAt, null);
  });
});
test("application recovery guard rejects mismatched session and device references", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    const otherDeviceId = randomUUID();
    const otherSessionId = randomUUID();
    await tx.insert(authDevice).values({
      id: otherDeviceId, userId: ids.userId, publicKeySpki: randomBytes(91), status: "ACTIVE",
    });
    await tx.insert(authSession).values({
      id: otherSessionId, userId: ids.userId, deviceOwnerId: ids.userId,
      deviceId: otherDeviceId,
      tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });

    const mismatchedDevice = await completeRecoveryWithChallenge(
      tx, { ...ids, deviceId: otherDeviceId }, async () => "must-not-complete",
    );
    assert.equal(mismatchedDevice, null);
    const mismatchedSession = await completeRecoveryWithChallenge(
      tx, { ...ids, sessionId: otherSessionId, deviceId: otherDeviceId },
      async () => "must-not-complete",
    );
    assert.equal(mismatchedSession, null);

    const challenge = await tx.select().from(recoveryChallenge)
      .where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0));
    assert.equal(challenge.status, "PENDING");
    assert.equal(challenge.consumedAt, null);
  });
});

test("key rotation records require KEK endpoints and only one in-flight rotation", integrationOptions, async () => {
  if (!databaseUrl) return;
  const suffix = randomUUID();
  const oldKekId = `rot-old-${suffix}`;
  const newKekId = `rot-new-${suffix}`;
  const otherKekId = `rot-next-${suffix}`;
  const signingKeyId = `rot-sign-${suffix}`;
  const rotationIds: string[] = [];
  const keyIds = [oldKekId, newKekId, otherKekId, signingKeyId];

  try {
    await drizzleDb.insert(opaqueServerKeyVersion).values([
      { id: oldKekId, purpose: "KEK", status: "RETIRING", algorithm: "AES-256-GCM" },
      { id: newKekId, purpose: "KEK", status: "PREPARED", algorithm: "AES-256-GCM" },
      { id: otherKekId, purpose: "KEK", status: "PREPARED", algorithm: "AES-256-GCM" },
      { id: signingKeyId, purpose: "SERVER_SIGNING", status: "RETIRED", algorithm: "ECDSA_P256" },
    ]);

    assert.equal(
      await startAuthKeyRotation(drizzleDb, { oldKekId: signingKeyId, newKekId }),
      null,
      "a SERVER_SIGNING key cannot be used as a KEK rotation endpoint",
    );
    assert.equal(
      await startAuthKeyRotation(drizzleDb, { oldKekId: `missing-${suffix}`, newKekId }),
      null,
      "a missing key version must be rejected by the application service",
    );
    await assert.rejects(() => drizzleDb.insert(authKeyRotation).values({
      id: randomUUID(),
      oldKekId: signingKeyId,
      oldKekPurpose: "SERVER_SIGNING",
      newKekId,
      updatedAt: new Date(),
    }));

    const first = await startAuthKeyRotation(drizzleDb, { oldKekId, newKekId });
    assert.ok(first);
    rotationIds.push(first.id);

    assert.equal(
      await startAuthKeyRotation(drizzleDb, { oldKekId, newKekId: otherKekId }),
      null,
      "a second in-flight rotation must be rejected",
    );

    await drizzleDb.update(authKeyRotation)
      .set({ status: "ABORTED", completedAt: new Date(), updatedAt: new Date() })
      .where(eq(authKeyRotation.id, first.id));

    const second = await startAuthKeyRotation(drizzleDb, { oldKekId, newKekId: otherKekId });
    assert.ok(second);
    rotationIds.push(second.id);
  } finally {
    if (rotationIds.length > 0) {
      await drizzleDb.delete(authKeyRotation).where(inArray(authKeyRotation.id, rotationIds));
    }
    await drizzleDb.delete(opaqueServerKeyVersion).where(inArray(opaqueServerKeyVersion.id, keyIds));
  }
});

test("concurrent key rotation starts have one winner and reject serialization conflicts", integrationOptions, async () => {
  if (!databaseUrl) return;
  const suffix = randomUUID();
  const keyIds = [
    `rot-race-old-a-${suffix}`,
    `rot-race-new-a-${suffix}`,
    `rot-race-old-b-${suffix}`,
    `rot-race-new-b-${suffix}`,
  ];
  const rotationIds: string[] = [];

  try {
    await drizzleDb.insert(opaqueServerKeyVersion).values([
      { id: requiredAt(keyIds, 0), purpose: "KEK", status: "RETIRING", algorithm: "AES-256-GCM" },
      { id: requiredAt(keyIds, 1), purpose: "KEK", status: "PREPARED", algorithm: "AES-256-GCM" },
      { id: requiredAt(keyIds, 2), purpose: "KEK", status: "RETIRING", algorithm: "AES-256-GCM" },
      { id: requiredAt(keyIds, 3), purpose: "KEK", status: "PREPARED", algorithm: "AES-256-GCM" },
    ]);

    const results = await Promise.all([
      startAuthKeyRotation(drizzleDb, { oldKekId: requiredAt(keyIds, 0), newKekId: requiredAt(keyIds, 1) }),
      startAuthKeyRotation(drizzleDb, { oldKekId: requiredAt(keyIds, 2), newKekId: requiredAt(keyIds, 3) }),
    ]);
    const winners = results.filter((result): result is { id: string } => result !== null);
    assert.equal(winners.length, 1);
    rotationIds.push(requiredAt(winners, 0).id);
    const activeRotations = await drizzleDb.select({ id: authKeyRotation.id })
      .from(authKeyRotation)
      .where(notInArray(authKeyRotation.status, ["ABORTED", "RETIRED"]));
    assert.equal(activeRotations.length, 1);
  } finally {
    if (rotationIds.length > 0) {
      await drizzleDb.delete(authKeyRotation).where(inArray(authKeyRotation.id, rotationIds));
    }
    await drizzleDb.delete(opaqueServerKeyVersion).where(inArray(opaqueServerKeyVersion.id, keyIds));
  }
});

test("database permits at most one ACTIVE key version per purpose", integrationOptions, async () => {
  const suffix = randomUUID();
  const purposes = [
    { purpose: "OPAQUE_SERVER_SETUP" as const, code: "opaque", algorithm: "OPAQUE-3DH" },
    { purpose: "SERVER_SIGNING" as const, code: "sign", algorithm: "ECDSA_P256" },
    { purpose: "KEK" as const, code: "kek", algorithm: "AES-256-GCM" },
  ];

  await withRollbackTransaction(async (tx) => {
    for (const { purpose, code, algorithm } of purposes) {
      const existingActive = await tx.select({ id: opaqueServerKeyVersion.id })
        .from(opaqueServerKeyVersion)
        .where(and(
          eq(opaqueServerKeyVersion.purpose, purpose),
          eq(opaqueServerKeyVersion.status, "ACTIVE"),
        ))
        .limit(1);

      if (existingActive.length === 0) {
        const anchorId = `tka-${code}-${suffix}`;
        await tx.insert(opaqueServerKeyVersion).values({
          id: anchorId, purpose, status: "ACTIVE", algorithm,
        });
      }

      await assert.rejects(
        () => tx.transaction(async (savepoint) => {
          await savepoint.insert(opaqueServerKeyVersion).values({
            id: `tkd-${code}-${suffix}`, purpose, status: "ACTIVE", algorithm,
          });
        }),
        (error: unknown) => {
          if (typeof error !== "object" || error === null || !("cause" in error)) return false;
          const cause = error.cause;
          return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23505";
        },
      );
    }

    const retiringId = `tkr-${suffix}`;
    await tx.insert(opaqueServerKeyVersion).values({
      id: retiringId, purpose: "KEK", status: "RETIRING", algorithm: "AES-256-GCM",
    });
  });
});
test("password changes revoke active sessions without deleting session records", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    const secondSessionId = randomUUID();
    const secondChallengeId = randomUUID();
    const secondEnrollmentChallengeId = randomUUID();
    await tx.insert(authSession).values({
      id: secondSessionId, userId: ids.userId, deviceId: ids.deviceId, deviceOwnerId: ids.userId,
      tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await tx.insert(recoveryChallenge).values({
      id: secondChallengeId, userId: ids.userId, sessionId: secondSessionId,
      deviceId: ids.deviceId, nonceHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await tx.insert(deviceEnrollmentChallenge).values({
      id: secondEnrollmentChallengeId, userId: ids.userId, sessionId: secondSessionId,
      credentialVersion: 0, nonceHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      origin: "https://calendar.example.test",
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await tx.insert(secureChannel).values({
      id: randomUUID(), userId: ids.userId, sessionId: secondSessionId, deviceId: ids.deviceId,
      keyVersion: "test-v1", wrappedTrafficKeys: randomBytes(64),
      noncePrefixClient: randomBytes(4), noncePrefixServer: randomBytes(4),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });

    assert.equal(await revokeUserAuthSessions(tx, ids.userId), 2);
    const sessions = await tx.select().from(authSession).where(eq(authSession.userId, ids.userId))
      .orderBy(authSession.id);
    assert.equal(sessions.length, 2);
    assert.ok(sessions.every((session) => session.revokedAt !== null));
    assert.equal(requiredAt(sessions, 0).revokedAt?.getTime(), requiredAt(sessions, 1).revokedAt?.getTime());

    const sessionIds = [ids.sessionId, secondSessionId];
    const [channels, challenges, enrollmentChallenges] = await Promise.all([
      tx.select().from(secureChannel).where(inArray(secureChannel.sessionId, sessionIds)),
      tx.select().from(recoveryChallenge).where(inArray(recoveryChallenge.sessionId, sessionIds)),
      tx.select().from(deviceEnrollmentChallenge).where(inArray(deviceEnrollmentChallenge.sessionId, sessionIds)),
    ]);
    assert.equal(channels.length, 2);
    assert.ok(channels.every((channel) => channel.status === "REVOKED" && channel.revokedAt !== null));
    assert.equal(challenges.length, 2);
    assert.ok(challenges.every((challenge) => challenge.status === "REVOKED"));
    assert.equal(enrollmentChallenges.length, 2);
    assert.ok(enrollmentChallenges.every((challenge) => challenge.status === "REVOKED"));
    assert.equal(await tx.transaction((tx) => revokeUserAuthSessions(tx, ids.userId)), 0);
  });
});

test("user session revocation serializes with a concurrent session creation", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    const newSessionId = randomUUID();
    const newTokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    let sessionInserted!: () => void;
    let releaseCreation!: () => void;
    const inserted = new Promise<void>((resolve) => { sessionInserted = resolve; });
    const creationGate = new Promise<void>((resolve) => { releaseCreation = resolve; });

    const creationPromise = drizzleDb.transaction(async (tx) => {
      await tx.execute(sql`SELECT "id" FROM "User" WHERE "id" = ${ids.userId}::uuid FOR UPDATE`);
      await tx.insert(authSession).values({
        id: newSessionId, userId: ids.userId, tokenHash: newTokenHash,
        expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
      });
      sessionInserted();
      await creationGate;
    });

    await inserted;
    let revocationPromise: Promise<number> | undefined;
    try {
      revocationPromise = drizzleDb.transaction((tx) => revokeUserAuthSessions(tx, ids.userId));
      let userLockWaitObserved = false;
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const waiting = await drizzleDb.execute(sql`
          SELECT COUNT(*)::bigint AS "count"
          FROM pg_stat_activity
          WHERE pid <> pg_backend_pid()
            AND wait_event_type = 'Lock'
            AND query ILIKE '%from "User"%'
        `);
        const rows = waiting.rows as Array<{ count: bigint | string }>;
        if (Number(requiredAt(rows, 0).count) > 0) {
          userLockWaitObserved = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      assert.equal(userLockWaitObserved, true, "revocation must wait for the in-flight session creator's User lock");
    } finally {
      releaseCreation();
    }

    await creationPromise;
    assert.ok(revocationPromise);
    assert.equal(await revocationPromise, 2);
    const sessions = await drizzleDb.select().from(authSession)
      .where(eq(authSession.userId, ids.userId)).orderBy(authSession.id);
    assert.equal(sessions.length, 2);
    assert.ok(sessions.every((session) => session.revokedAt !== null));
  });
});

test("rate limit bucket increments atomically under concurrent PostgreSQL requests", integrationOptions, async () => {
  const identifier = `concurrent-rate-limit-${randomUUID()}`;
  const scope = "integration-test";
  const key = createHash("sha256").update(`${scope}:${identifier.trim().toLowerCase()}`).digest("hex");
  const requestCount = 40;
  const limit = 7;

  try {
    const results = await Promise.all(
      Array.from({ length: requestCount }, () =>
        consumeAuthRateLimitBucket(drizzleDb, { scope, identifier, limit, windowMs: 60_000 }),
      ),
    );

    assert.equal(results.filter((result) => result.allowed).length, limit);
    assert.equal(results.filter((result) => !result.allowed).length, requestCount - limit);

    const rows = await drizzleDb.select({ count: authRateLimit.count })
      .from(authRateLimit).where(eq(authRateLimit.key, key));
    assert.equal(rows.length, 1);
    assert.equal(requiredAt(rows, 0).count, requestCount);
  } finally {
    await drizzleDb.delete(authRateLimit).where(eq(authRateLimit.key, key));
  }
});

test("rate limit bucket resets atomically after its database window expires", integrationOptions, async () => {
  const identifier = `window-reset-rate-limit-${randomUUID()}`;
  const scope = "integration-test";
  const key = createHash("sha256").update(`${scope}:${identifier.trim().toLowerCase()}`).digest("hex");

  try {
    const first = await consumeAuthRateLimitBucket(drizzleDb, {
      scope, identifier, limit: 1, windowMs: 5,
    });
    assert.equal(first.allowed, true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const second = await consumeAuthRateLimitBucket(drizzleDb, {
      scope, identifier, limit: 1, windowMs: 5,
    });
    assert.equal(second.allowed, true);

    const rows = await drizzleDb.select({ count: authRateLimit.count })
      .from(authRateLimit).where(eq(authRateLimit.key, key));
    assert.equal(rows.length, 1);
    assert.equal(requiredAt(rows, 0).count, 1);
  } finally {
    await drizzleDb.delete(authRateLimit).where(eq(authRateLimit.key, key));
  }
});

test("password reset token cleanup is owner-scoped and uses the application service", integrationOptions, async () => {
  const userId = randomUUID();
  const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
  await withRollbackTransaction(async (tx) => {
    await tx.insert(user).values({
      id: userId, email: `${userId}@password-reset-cleanup-test.invalid`, updatedAt: new Date(),
    });
    await tx.insert(passwordResetToken).values({
      id: randomUUID(), userId, tokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
    });
    const countForOwner = async (ownerId: string) => (await tx.select({ id: passwordResetToken.id })
      .from(passwordResetToken).where(and(
        eq(passwordResetToken.userId, ownerId), eq(passwordResetToken.tokenHash, tokenHash),
      ))).length;

    assert.equal(await discardPasswordResetToken(tx, { userId: randomUUID(), tokenHash }), false);
    assert.equal(await countForOwner(userId), 1);
    assert.equal(await discardPasswordResetToken(tx, { userId, tokenHash }), true);
    assert.equal(await countForOwner(userId), 0);
    assert.equal(await discardPasswordResetToken(tx, { userId, tokenHash }), false);
  });
  assert.equal((await drizzleDb.select({ id: user.id }).from(user).where(eq(user.id, userId))).length, 0,
    "the user fixture must be absent after the outer transaction rolls back");
});

test("password reset consumption is single-use and atomically revokes authorization state", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const oldPasswordHash = "legacy-password-hash-before-reset";
    const nextPasswordHash = "legacy-password-hash-after-reset";
    await drizzleDb.update(user).set({ passwordHash: oldPasswordHash }).where(eq(user.id, ids.userId));
    await drizzleDb.insert(userCredential).values({
      id: randomUUID(), userId: ids.userId, authScheme: "LEGACY_SCRYPT",
      credentialVersion: 5, updatedAt: new Date(),
    });
    const tokenId = randomUUID();
    await drizzleDb.insert(passwordResetToken).values({
      id: tokenId, userId: ids.userId, tokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
    });
    const input = { tokenId, tokenHash, userId: ids.userId, passwordHash: nextPasswordHash };
    const results = await Promise.all([
      consumePasswordResetToken(drizzleDb, input), consumePasswordResetToken(drizzleDb, input),
    ]);
    assert.equal(results.filter((result) => result === "APPLIED").length, 1);
    assert.equal(results.filter((result) => result === "INVALID").length, 1);

    const [userRow, credential, session, channel, challenge, remainingTokens] = await Promise.all([
      drizzleDb.select().from(user).where(eq(user.id, ids.userId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(userCredential).where(eq(userCredential.userId, ids.userId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(authSession).where(eq(authSession.id, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(secureChannel).where(eq(secureChannel.sessionId, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select({ id: passwordResetToken.id }).from(passwordResetToken).where(eq(passwordResetToken.userId, ids.userId)),
    ]);
    assert.equal(userRow.passwordHash, nextPasswordHash);
    assert.equal(credential.credentialVersion, 6);
    assert.ok(session.revokedAt);
    assert.equal(channel.status, "REVOKED");
    assert.equal(challenge.status, "REVOKED");
    assert.equal(remainingTokens.length, 0);
  });
});

test("password reset token ID cannot be transplanted across account owners", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const originalPasswordHash = "other-account-password-before-cross-owner-reset";
    const attackerPasswordHash = "must-not-be-applied";
    const otherUserId = randomUUID();
    const tokenId = randomUUID();

    await tx.update(user).set({ passwordHash: originalPasswordHash }).where(eq(user.id, ids.userId));
    await tx.insert(passwordResetToken).values({
      id: tokenId,
      userId: ids.userId,
      tokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
    });
    await tx.insert(user).values({
      id: otherUserId,
      email: `${otherUserId}@password-reset-owner-test.invalid`,
      passwordHash: originalPasswordHash,
      updatedAt: new Date(),
    });
    await tx.insert(userCredential).values({
      id: randomUUID(),
      userId: otherUserId,
      authScheme: "LEGACY_SCRYPT",
      credentialVersion: 4,
      updatedAt: new Date(),
    });

    const result = await consumePasswordResetToken(tx, {
      tokenId,
      tokenHash,
      userId: otherUserId,
      passwordHash: attackerPasswordHash,
    });
    assert.equal(result, "INVALID");

    const [token, targetUser, targetCredential] = await Promise.all([
      tx.select().from(passwordResetToken).where(eq(passwordResetToken.id, tokenId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(user).where(eq(user.id, otherUserId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(userCredential).where(eq(userCredential.userId, otherUserId)).then((rows) => requiredAt(rows, 0)),
    ]);
    assert.equal(token.userId, ids.userId, "original token owner must remain unchanged");
    assert.equal(targetUser.passwordHash, originalPasswordHash);
    assert.equal(targetCredential.credentialVersion, 4);
  });
});

test("password reset consumption rolls back token, credential, and session changes when revocation fails", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const oldPasswordHash = "legacy-password-hash-before-reset";
    await tx.update(user).set({ passwordHash: oldPasswordHash }).where(eq(user.id, ids.userId));
    await tx.insert(userCredential).values({
      id: randomUUID(), userId: ids.userId, authScheme: "LEGACY_SCRYPT",
      credentialVersion: 8, updatedAt: new Date(),
    });
    const tokenId = randomUUID();
    await tx.insert(passwordResetToken).values({
      id: tokenId, userId: ids.userId, tokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
    });
    await assert.rejects(
      () => consumePasswordResetToken(tx, {
        tokenId, tokenHash, userId: ids.userId, passwordHash: "should-rollback",
      }, { revokeSessions: async () => { throw new Error("INJECTED_SESSION_REVOCATION_FAILURE"); } }),
      /INJECTED_SESSION_REVOCATION_FAILURE/,
    );
    const [userRow, credential, session, channel, challenge, tokens] = await Promise.all([
      tx.select().from(user).where(eq(user.id, ids.userId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(userCredential).where(eq(userCredential.userId, ids.userId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(authSession).where(eq(authSession.id, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(secureChannel).where(eq(secureChannel.sessionId, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0)),
      tx.select({ id: passwordResetToken.id }).from(passwordResetToken).where(eq(passwordResetToken.userId, ids.userId)),
    ]);
    assert.equal(userRow.passwordHash, oldPasswordHash);
    assert.equal(credential.credentialVersion, 8);
    assert.equal(session.revokedAt, null);
    assert.equal(channel.status, "ACTIVE");
    assert.equal(challenge.status, "PENDING");
    assert.equal(tokens.length, 1);
  });
});

test("OPAQUE password reset token is consumed without changing the OPAQUE credential", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const secondTokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const oldPasswordHash = "retained-legacy-hash";
    await tx.update(user).set({ passwordHash: oldPasswordHash }).where(eq(user.id, ids.userId));
    await tx.insert(userCredential).values({
      id: randomUUID(), userId: ids.userId, authScheme: "OPAQUE",
      opaqueRecord: randomBytes(128), opaqueKeyId: "opaque-ristretto255-v1",
      credentialVersion: 11, updatedAt: new Date(),
    });
    const tokenId = randomUUID();
    await tx.insert(passwordResetToken).values([
      { id: tokenId, userId: ids.userId, tokenHash, expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'` },
      { id: randomUUID(), userId: ids.userId, tokenHash: secondTokenHash, expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'` },
    ]);
    const result = await consumePasswordResetToken(tx, {
      tokenId, tokenHash, userId: ids.userId, passwordHash: "must-not-be-applied",
    });
    assert.equal(result, "UNSUPPORTED_SCHEME");
    const [userRow, credential, session, tokens] = await Promise.all([
      tx.select().from(user).where(eq(user.id, ids.userId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(userCredential).where(eq(userCredential.userId, ids.userId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(authSession).where(eq(authSession.id, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      tx.select({ id: passwordResetToken.id }).from(passwordResetToken).where(eq(passwordResetToken.userId, ids.userId)),
    ]);
    assert.equal(userRow.passwordHash, oldPasswordHash);
    assert.equal(credential.credentialVersion, 11);
    assert.equal(credential.authScheme, "OPAQUE");
    assert.equal(session.revokedAt, null);
    assert.equal(tokens.length, 0);
  });
});

test("concurrent password reset requests reserve at most one token per cooldown", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    const tokenHashes = [
      createHash("sha256").update(randomBytes(32)).digest("hex"),
      createHash("sha256").update(randomBytes(32)).digest("hex"),
    ];
    const reservations = await Promise.all(tokenHashes.map((tokenHash) =>
      reservePasswordResetToken(drizzleDb, { userId: ids.userId, tokenHash, expiresInMs: 30 * 60 * 1000 }),
    ));
    assert.equal(reservations.filter(Boolean).length, 1);
    const tokens = await drizzleDb.select().from(passwordResetToken).where(eq(passwordResetToken.userId, ids.userId));
    assert.equal(tokens.length, 1);
    assert.ok(tokenHashes.includes(requiredAt(tokens, 0).tokenHash));
    const expiry = await drizzleDb.select({
      validLifetime: sql<boolean>`"expiresAt" > clock_timestamp() + interval '29 minutes'
        AND "expiresAt" <= clock_timestamp() + interval '30 minutes'`,
    }).from(passwordResetToken).where(eq(passwordResetToken.id, requiredAt(tokens, 0).id));
    assert.equal(requiredAt(expiry, 0).validLifetime, true);
  });
});

test("password reset reservation refuses OPAQUE credentials without consuming the cooldown", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    await tx.insert(userCredential).values({
      id: randomUUID(), userId: ids.userId, authScheme: "OPAQUE",
      opaqueRecord: randomBytes(128), opaqueKeyId: "opaque-ristretto255-v1",
      credentialVersion: 4, updatedAt: new Date(),
    });
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    assert.equal(await reservePasswordResetToken(tx, {
      userId: ids.userId, tokenHash, expiresInMs: 30 * 60 * 1000,
    }), false);
    const tokens = await tx.select({ id: passwordResetToken.id }).from(passwordResetToken)
      .where(eq(passwordResetToken.userId, ids.userId));
    assert.equal(tokens.length, 0);
    const rows = await tx.select({
      cooldownUnused: sql<boolean>`"passwordResetRequestedAt" IS NULL`,
    }).from(user).where(eq(user.id, ids.userId));
    assert.equal(requiredAt(rows, 0).cooldownUnused, true);
  });
});

test("password reset reservations accept only SHA-256 digests and bounded timing policy", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    await assert.rejects(() => reservePasswordResetToken(tx, {
      userId: ids.userId, tokenHash: "plaintext-token", expiresInMs: 30 * 60 * 1000,
    }), /Invalid password reset token digest/);
    await assert.rejects(() => reservePasswordResetToken(tx, {
      userId: ids.userId, tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      expiresInMs: 30 * 60 * 1000, cooldownMs: 0,
    }), /Invalid password reset cooldown/);
    await assert.rejects(() => reservePasswordResetToken(tx, {
      userId: ids.userId, tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      expiresInMs: 24 * 60 * 60 * 1000 + 1,
    }), /Invalid password reset token lifetime/);
    const tokens = await tx.select({ id: passwordResetToken.id }).from(passwordResetToken)
      .where(eq(passwordResetToken.userId, ids.userId));
    assert.equal(tokens.length, 0);
  });
});

test("password reset token replacement is atomic and rejects expired caller-supplied expiry", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    const oldHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const nextHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    assert.equal(await reservePasswordResetToken(tx, {
      userId: ids.userId, tokenHash: oldHash, expiresInMs: 30 * 60 * 1000,
    }), true);
    await tx.update(user)
      .set({ passwordResetRequestedAt: sql<Date>`clock_timestamp() - interval '2 minutes'` })
      .where(eq(user.id, ids.userId));
    await assert.rejects(() => reservePasswordResetToken(tx, {
      userId: ids.userId, tokenHash: nextHash, expiresAt: new Date(0), cooldownMs: 1,
    }), /Password reset token expiry must be in the future/);
    const [oldTokens, nextTokens] = await Promise.all([
      tx.select({ id: passwordResetToken.id }).from(passwordResetToken)
        .where(and(eq(passwordResetToken.userId, ids.userId), eq(passwordResetToken.tokenHash, oldHash))),
      tx.select({ id: passwordResetToken.id }).from(passwordResetToken)
        .where(and(eq(passwordResetToken.userId, ids.userId), eq(passwordResetToken.tokenHash, nextHash))),
    ]);
    assert.equal(oldTokens.length, 1);
    assert.equal(nextTokens.length, 0);
    const cooldown = await tx.select({
      stillExpired: sql<boolean>`"passwordResetRequestedAt" <= clock_timestamp() - interval '1 minute'`,
    }).from(user).where(eq(user.id, ids.userId));
    assert.equal(requiredAt(cooldown, 0).stillExpired, true);
    assert.equal(await reservePasswordResetToken(tx, {
      userId: ids.userId, tokenHash: nextHash, expiresInMs: 30 * 60 * 1000,
    }), true);
    const tokens = await tx.select({ tokenHash: passwordResetToken.tokenHash })
      .from(passwordResetToken).where(eq(passwordResetToken.userId, ids.userId));
    assert.deepEqual(tokens.map((token) => token.tokenHash), [nextHash]);
  });
});

test("account write rate limiting rejects before the protected user update", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    const request = new Request("https://example.test/api/account/profile", { method: "PATCH" });
    const scope = "profile-patch:user";
    const bucket = { scope, identifier: ids.userId, limit: 1, windowMs: 60_000 };
      const first = await enforceAuthRateLimit(request, [bucket], tx);
      assert.equal(first, null);
      await tx.update(user).set({ nickname: "first-write" }).where(eq(user.id, ids.userId));
      const rejected = await enforceAuthRateLimit(request, [bucket], tx);
      assert.ok(rejected);
      assert.equal(rejected.status, 429);
      assert.ok(Number(rejected.headers.get("Retry-After")) >= 1);
      assert.equal(rejected.headers.get("Cache-Control"), "no-store");
      if (!rejected) await tx.update(user).set({ nickname: "must-not-write" }).where(eq(user.id, ids.userId));
      const userRow = await tx.select({ nickname: user.nickname }).from(user)
        .where(eq(user.id, ids.userId)).then((rows) => requiredAt(rows, 0));
      assert.equal(userRow.nickname, "first-write");
  });
});

test("device revocation rolls back every state change when audit persistence fails", integrationOptions, async () => {
  await withRollbackDrizzleFixture(async (tx, ids) => {
    const suffix = randomUUID().replace(/-/g, "");
    const functionName = "test_device_revoke_audit_abort_" + suffix;
    const triggerName = "test_device_revoke_audit_abort_trigger_" + suffix;
    const functionSql =
      `CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$ ` +
      `BEGIN IF NEW."userId" = '${ids.userId}'::uuid AND NEW."eventType" = 'DEVICE_REVOKED' ` +
      "THEN RAISE EXCEPTION 'injected device revocation audit failure'; END IF; " +
      "RETURN NEW; END; $$";
    await tx.execute(sql.raw(functionSql));
    await tx.execute(sql.raw(
      `CREATE TRIGGER "${triggerName}" BEFORE INSERT ON "AuthAuditEvent" FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`,
    ));
      await assert.rejects(
        revokeAuthDevice(tx, { userId: ids.userId, deviceId: ids.deviceId, reason: "audit-failure-test" }),
        (error: unknown) => hasNestedErrorMessage(error, "injected device revocation audit failure"),
      );
      const [device, session, channel, challenge, enrollmentChallenge, audits] = await Promise.all([
        tx.select().from(authDevice).where(eq(authDevice.id, ids.deviceId)).then((rows) => requiredAt(rows, 0)),
        tx.select().from(authSession).where(eq(authSession.id, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
        tx.select().from(secureChannel).where(eq(secureChannel.sessionId, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
        tx.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0)),
        tx.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, ids.enrollmentChallengeId)).then((rows) => requiredAt(rows, 0)),
        tx.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
          eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "DEVICE_REVOKED"),
        )),
      ]);
      assert.equal(device.status, "ACTIVE");
      assert.equal(device.revokedAt, null);
      assert.equal(session.revokedAt, null);
      assert.equal(channel.status, "ACTIVE");
      assert.equal(channel.revokedAt, null);
      assert.equal(challenge.status, "PENDING");
      assert.equal(enrollmentChallenge.status, "PENDING");
      assert.equal(audits.length, 0);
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

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
