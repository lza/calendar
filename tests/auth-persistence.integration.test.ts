import { deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { test } from "node:test";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db as drizzleDb } from "../lib/db/client";
import { authAuditEvent, authDevice, authKeyRotation, authRateLimit, authSession, deviceEnrollmentChallenge, opaqueServerKeyVersion, passwordResetToken, recoveryChallenge, secureChannel, user, userCredential } from "../lib/db/schema";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { completeRecoveryWithChallenge, revokeAuthDevice, revokeAuthSession, revokeUserAuthSessions } from "../lib/security/auth-persistence";
import { consumeAuthRateLimitBucket, enforceAuthRateLimit } from "../lib/auth-rate-limit";
import { discardPasswordResetToken, reservePasswordResetToken } from "../lib/security/password-reset";
import { consumePasswordResetToken } from "../lib/security/password-reset-consumption";
import { startAuthKeyRotation } from "../lib/security/auth-key-rotation";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 30_000 };

async function withFixture(run: (db: PrismaClient, ids: {
  userId: string; deviceId: string; sessionId: string; challengeId: string; enrollmentChallengeId: string; nonceHash: string; tokenHash: string;
}) => Promise<void>) {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const deviceId = randomUUID();
  const sessionId = randomUUID();
  const challengeId = randomUUID();
  const enrollmentChallengeId = randomUUID();
  const nonceHash = createHash("sha256").update(randomBytes(32)).digest("hex");
  const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
  try {
    const now = new Date();
    await drizzleDb.insert(user).values({
      id: userId,
      email: `${userId}@auth-persistence-test.invalid`,
      updatedAt: now,
    });
    await drizzleDb.insert(authDevice).values({
      id: deviceId, userId, publicKeySpki: randomBytes(91), status: "ACTIVE",
    });
    await drizzleDb.insert(authSession).values({
      id: sessionId, userId, deviceId, deviceOwnerId: userId, tokenHash,
      expiresAt: new Date(Date.now() + 60_000),
    });
    await drizzleDb.insert(recoveryChallenge).values({
      id: challengeId, userId, sessionId, deviceId, nonceHash,
      expiresAt: new Date(Date.now() + 60_000),
    });
    await drizzleDb.insert(deviceEnrollmentChallenge).values({
      id: enrollmentChallengeId, userId, sessionId, credentialVersion: 0,
      nonceHash, origin: "https://calendar.example.test", expiresAt: new Date(Date.now() + 60_000),
    });
    await drizzleDb.insert(secureChannel).values({
      id: randomUUID(), userId, sessionId, deviceId, keyVersion: "test-v1",
      wrappedTrafficKeys: randomBytes(64), noncePrefixClient: randomBytes(4),
      noncePrefixServer: randomBytes(4), expiresAt: new Date(Date.now() + 60_000),
    });
    // The persistence layer deliberately treats PostgreSQL as the authoritative
    // clock. Generate valid fixture expiries from that same clock rather than
    // relying on the Node process clock being synchronized with the DB host.
    await drizzleDb.update(authSession)
      .set({ expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'` })
      .where(eq(authSession.id, sessionId));
    await drizzleDb.update(recoveryChallenge)
      .set({ expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'` })
      .where(eq(recoveryChallenge.id, challengeId));
    await drizzleDb.update(deviceEnrollmentChallenge)
      .set({ expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'` })
      .where(eq(deviceEnrollmentChallenge.id, enrollmentChallengeId));
    await drizzleDb.update(secureChannel)
      .set({ expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'` })
      .where(eq(secureChannel.sessionId, sessionId));
    await run(db, { userId, deviceId, sessionId, challengeId, enrollmentChallengeId, nonceHash, tokenHash });
  } finally {
    await deleteUserFixtures(db, userId);
    await db.$disconnect();
  }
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
    await deleteUserFixtures(drizzleDb, userId);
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
  await withDrizzleFixture(async (ids) => {
    const otherSessionId = randomUUID();
    const otherChallengeId = randomUUID();
    const otherTokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const otherNonceHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    await drizzleDb.insert(authSession).values({
      id: otherSessionId, userId: ids.userId, deviceId: ids.deviceId,
      deviceOwnerId: ids.userId, tokenHash: otherTokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await drizzleDb.insert(recoveryChallenge).values({
      id: otherChallengeId, userId: ids.userId, sessionId: otherSessionId,
      deviceId: ids.deviceId, nonceHash: otherNonceHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await drizzleDb.insert(secureChannel).values({
      id: randomUUID(), userId: ids.userId, sessionId: otherSessionId,
      deviceId: ids.deviceId, keyVersion: "test-v1", wrappedTrafficKeys: randomBytes(64),
      noncePrefixClient: randomBytes(4), noncePrefixServer: randomBytes(4),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });

    assert.equal(await revokeAuthSession(drizzleDb, ids.tokenHash), true);
    const [session, channel, challenge, enrollmentChallenge, otherSession, otherChannel, otherChallenge] = await Promise.all([
      drizzleDb.select().from(authSession).where(eq(authSession.id, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(secureChannel).where(eq(secureChannel.sessionId, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, ids.enrollmentChallengeId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(authSession).where(eq(authSession.id, otherSessionId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(secureChannel).where(eq(secureChannel.sessionId, otherSessionId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, otherChallengeId)).then((rows) => requiredAt(rows, 0)),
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
    assert.equal(await revokeAuthSession(drizzleDb, ids.tokenHash), false);
  });
});

test("user-wide credential revocation invalidates pending and dangling enrollment challenges", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    const danglingChallengeId = randomUUID();
    await drizzleDb.insert(deviceEnrollmentChallenge).values({
      id: danglingChallengeId, userId: ids.userId, sessionId: randomUUID(),
      credentialVersion: 0, nonceHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      origin: "https://calendar.example.test",
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    const revokedCount = await drizzleDb.transaction((tx) => revokeUserAuthSessions(tx, ids.userId));
    assert.equal(revokedCount, 1);
    const challenges = await drizzleDb.select().from(deviceEnrollmentChallenge)
      .where(eq(deviceEnrollmentChallenge.userId, ids.userId));
    assert.equal(challenges.length, 2);
    assert.ok(challenges.every((challenge) => challenge.status === "REVOKED"));
  });
});

test("device revocation invalidates every session bound to the device even with incomplete legacy owner metadata", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    const ownerlessSessionId = randomUUID();
    await drizzleDb.insert(authSession).values({
      id: ownerlessSessionId, userId: ids.userId, deviceId: ids.deviceId,
      deviceOwnerId: null, tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });

    const result = await revokeAuthDevice(drizzleDb, {
      userId: ids.userId, deviceId: ids.deviceId, reason: "integration-test",
    });
    assert.deepEqual(result, {
      revoked: true, sessionsRevoked: 2, channelsRevoked: 1,
      challengesRevoked: 1, enrollmentChallengesRevoked: 1,
    });

    const [device, session, ownerlessSession, channel, challenge] = await Promise.all([
      drizzleDb.select().from(authDevice).where(eq(authDevice.id, ids.deviceId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(authSession).where(eq(authSession.id, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(authSession).where(eq(authSession.id, ownerlessSessionId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(secureChannel).where(eq(secureChannel.deviceId, ids.deviceId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0)),
    ]);
    assert.equal(device.status, "REVOKED");
    assert.ok(device.revokedAt);
    assert.ok(session.revokedAt);
    assert.ok(ownerlessSession.revokedAt);
    assert.equal(channel.status, "REVOKED");
    assert.ok(channel.revokedAt);
    assert.equal(challenge.status, "REVOKED");

    const auditEvents = await drizzleDb.select().from(authAuditEvent).where(and(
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

    assert.deepEqual(await revokeAuthDevice(drizzleDb, {
      userId: ids.userId, deviceId: ids.deviceId, reason: "duplicate-attempt",
    }), {
      revoked: false, sessionsRevoked: 0, channelsRevoked: 0,
      challengesRevoked: 0, enrollmentChallengesRevoked: 0,
    });
    const successEvents = await drizzleDb.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId),
      eq(authAuditEvent.deviceId, ids.deviceId),
      eq(authAuditEvent.eventType, "DEVICE_REVOKED"),
      eq(authAuditEvent.result, "SUCCESS"),
    ));
    assert.equal(successEvents.length, 1);

    const recovery = await completeRecoveryWithChallenge(drizzleDb, { ...ids }, async () => "unexpected");
    assert.equal(recovery, null);
  });
});

test("device revocation clears cross-owner dangling references without granting recovery", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    const otherUserId = randomUUID();
    const otherSessionId = randomUUID();
    const otherChallengeId = randomUUID();
    const otherEnrollmentChallengeId = randomUUID();
    const otherChannelId = randomUUID();
    const otherTokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const otherNonceHash = createHash("sha256").update(randomBytes(32)).digest("hex");

    await drizzleDb.insert(user).values({
      id: otherUserId, email: `${otherUserId}@auth-persistence-test.invalid`, updatedAt: new Date(),
    });
    try {
      const constraints = await drizzleDb.execute(sql`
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
      await assert.rejects(() => drizzleDb.insert(authSession).values({
        id: rejectedOwnerSessionId, userId: otherUserId, deviceId: ids.deviceId,
        deviceOwnerId: ids.userId,
        tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
        expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
      }));
      const rejectedRows = await drizzleDb.select({ id: authSession.id }).from(authSession)
        .where(eq(authSession.id, rejectedOwnerSessionId));
      assert.equal(rejectedRows.length, 0, "the CHECK must reject an explicit owner/user mismatch");

      await drizzleDb.insert(authSession).values({
        id: otherSessionId, userId: otherUserId, deviceId: ids.deviceId,
        deviceOwnerId: otherUserId, tokenHash: otherTokenHash,
        expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
      });
      await drizzleDb.insert(recoveryChallenge).values({
        id: otherChallengeId, userId: otherUserId, sessionId: otherSessionId,
        deviceId: ids.deviceId, nonceHash: otherNonceHash,
        expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
      });
      await drizzleDb.insert(deviceEnrollmentChallenge).values({
        id: otherEnrollmentChallengeId, userId: otherUserId, sessionId: otherSessionId,
        credentialVersion: 0, nonceHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
        origin: "https://calendar.example.test",
        expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
      });
      await drizzleDb.insert(secureChannel).values({
        id: otherChannelId, userId: otherUserId, sessionId: otherSessionId,
        deviceId: ids.deviceId, keyVersion: "test-v1", wrappedTrafficKeys: randomBytes(64),
        noncePrefixClient: randomBytes(4), noncePrefixServer: randomBytes(4),
        expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
      });

      let callbackCalled = false;
      const recovery = await completeRecoveryWithChallenge(drizzleDb, {
        userId: otherUserId, deviceId: ids.deviceId, sessionId: otherSessionId,
        challengeId: otherChallengeId, nonceHash: otherNonceHash,
      }, async () => {
        callbackCalled = true;
        return "must-not-complete";
      });
      assert.equal(recovery, null);
      assert.equal(callbackCalled, false);

      const beforeRevoke = await drizzleDb.select().from(recoveryChallenge)
        .where(eq(recoveryChallenge.id, otherChallengeId)).then((rows) => requiredAt(rows, 0));
      assert.equal(beforeRevoke.status, "PENDING");
      assert.equal(beforeRevoke.consumedAt, null);

      const result = await revokeAuthDevice(drizzleDb, {
        userId: ids.userId, deviceId: ids.deviceId, reason: "cross-owner-dangling-reference-test",
      });
      assert.deepEqual(result, {
        revoked: true, sessionsRevoked: 2, channelsRevoked: 2,
        challengesRevoked: 2, enrollmentChallengesRevoked: 2,
      });

      const [otherSession, otherChallenge, otherChannel, otherEnrollmentChallenge] = await Promise.all([
        drizzleDb.select().from(authSession).where(eq(authSession.id, otherSessionId)).then((rows) => requiredAt(rows, 0)),
        drizzleDb.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, otherChallengeId)).then((rows) => requiredAt(rows, 0)),
        drizzleDb.select().from(secureChannel).where(eq(secureChannel.id, otherChannelId)).then((rows) => requiredAt(rows, 0)),
        drizzleDb.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, otherEnrollmentChallengeId)).then((rows) => requiredAt(rows, 0)),
      ]);
      assert.ok(otherSession.revokedAt);
      assert.equal(otherChallenge.status, "REVOKED");
      assert.equal(otherChannel.status, "REVOKED");
      assert.equal(otherEnrollmentChallenge.status, "REVOKED");
    } finally {
      await deleteUserFixtures(drizzleDb, otherUserId);
    }
  });
});

test("failed recovery completion rolls back challenge consumption", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    await assert.rejects(
      () => completeRecoveryWithChallenge(drizzleDb, { ...ids }, async () => {
        throw new Error("simulated channel persistence failure");
      }),
      /simulated channel persistence failure/,
    );
    const challenge = await drizzleDb.select().from(recoveryChallenge)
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
  await withDrizzleFixture(async (ids) => {
    await drizzleDb.insert(userCredential).values({
      id: randomUUID(), userId: ids.userId, authScheme: "LEGACY_SCRYPT",
      credentialVersion: 1, updatedAt: new Date(),
    });

    let callbackCalled = false;
    const result = await completeRecoveryWithChallenge(drizzleDb, { ...ids }, async () => {
      callbackCalled = true;
      return "must-not-complete";
    });
    assert.equal(result, null);
    assert.equal(callbackCalled, false);
    const [session, challenge] = await Promise.all([
      drizzleDb.select().from(authSession).where(eq(authSession.id, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0)),
    ]);
    assert.equal(session.revokedAt, null);
    assert.equal(session.credentialVersion, 0);
    assert.equal(challenge.status, "PENDING");
    assert.equal(challenge.consumedAt, null);
  });
});
test("application recovery guard rejects mismatched session and device references", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    const otherDeviceId = randomUUID();
    const otherSessionId = randomUUID();
    await drizzleDb.insert(authDevice).values({
      id: otherDeviceId, userId: ids.userId, publicKeySpki: randomBytes(91), status: "ACTIVE",
    });
    await drizzleDb.insert(authSession).values({
      id: otherSessionId, userId: ids.userId, deviceOwnerId: ids.userId,
      deviceId: otherDeviceId,
      tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });

    const mismatchedDevice = await completeRecoveryWithChallenge(
      drizzleDb, { ...ids, deviceId: otherDeviceId }, async () => "must-not-complete",
    );
    assert.equal(mismatchedDevice, null);
    const mismatchedSession = await completeRecoveryWithChallenge(
      drizzleDb, { ...ids, sessionId: otherSessionId, deviceId: otherDeviceId },
      async () => "must-not-complete",
    );
    assert.equal(mismatchedSession, null);

    const challenge = await drizzleDb.select().from(recoveryChallenge)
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
  if (!databaseUrl) return;
  const suffix = randomUUID();
  const createdIds: string[] = [];
  const purposes = [
    { purpose: "OPAQUE_SERVER_SETUP" as const, code: "opaque", algorithm: "OPAQUE-3DH" },
    { purpose: "SERVER_SIGNING" as const, code: "sign", algorithm: "ECDSA_P256" },
    { purpose: "KEK" as const, code: "kek", algorithm: "AES-256-GCM" },
  ];

  try {
    for (const { purpose, code, algorithm } of purposes) {
      const existingActive = await drizzleDb.select({ id: opaqueServerKeyVersion.id })
        .from(opaqueServerKeyVersion)
        .where(and(
          eq(opaqueServerKeyVersion.purpose, purpose),
          eq(opaqueServerKeyVersion.status, "ACTIVE"),
        ))
        .limit(1);

      if (existingActive.length === 0) {
        const anchorId = `tka-${code}-${suffix}`;
        await drizzleDb.insert(opaqueServerKeyVersion).values({
          id: anchorId, purpose, status: "ACTIVE", algorithm,
        });
        createdIds.push(anchorId);
      }

      await assert.rejects(
        () => drizzleDb.insert(opaqueServerKeyVersion).values({
          id: `tkd-${code}-${suffix}`, purpose, status: "ACTIVE", algorithm,
        }),
        (error: unknown) => {
          if (typeof error !== "object" || error === null || !("cause" in error)) return false;
          const cause = error.cause;
          return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23505";
        },
      );
    }

    const retiringId = `tkr-${suffix}`;
    await drizzleDb.insert(opaqueServerKeyVersion).values({
      id: retiringId, purpose: "KEK", status: "RETIRING", algorithm: "AES-256-GCM",
    });
    createdIds.push(retiringId);
  } finally {
    if (createdIds.length > 0) {
      await drizzleDb.delete(opaqueServerKeyVersion).where(inArray(opaqueServerKeyVersion.id, createdIds));
    }
  }
});

test("password changes revoke active sessions without deleting session records", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    const secondSessionId = randomUUID();
    const secondChallengeId = randomUUID();
    const secondEnrollmentChallengeId = randomUUID();
    await drizzleDb.insert(authSession).values({
      id: secondSessionId, userId: ids.userId, deviceId: ids.deviceId, deviceOwnerId: ids.userId,
      tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await drizzleDb.insert(recoveryChallenge).values({
      id: secondChallengeId, userId: ids.userId, sessionId: secondSessionId,
      deviceId: ids.deviceId, nonceHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await drizzleDb.insert(deviceEnrollmentChallenge).values({
      id: secondEnrollmentChallengeId, userId: ids.userId, sessionId: secondSessionId,
      credentialVersion: 0, nonceHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      origin: "https://calendar.example.test",
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });
    await drizzleDb.insert(secureChannel).values({
      id: randomUUID(), userId: ids.userId, sessionId: secondSessionId, deviceId: ids.deviceId,
      keyVersion: "test-v1", wrappedTrafficKeys: randomBytes(64),
      noncePrefixClient: randomBytes(4), noncePrefixServer: randomBytes(4),
      expiresAt: sql<Date>`clock_timestamp() + interval '60 seconds'`,
    });

    assert.equal(await drizzleDb.transaction((tx) => revokeUserAuthSessions(tx, ids.userId)), 2);
    const sessions = await drizzleDb.select().from(authSession).where(eq(authSession.userId, ids.userId))
      .orderBy(authSession.id);
    assert.equal(sessions.length, 2);
    assert.ok(sessions.every((session) => session.revokedAt !== null));
    assert.equal(requiredAt(sessions, 0).revokedAt?.getTime(), requiredAt(sessions, 1).revokedAt?.getTime());

    const sessionIds = [ids.sessionId, secondSessionId];
    const [channels, challenges, enrollmentChallenges] = await Promise.all([
      drizzleDb.select().from(secureChannel).where(inArray(secureChannel.sessionId, sessionIds)),
      drizzleDb.select().from(recoveryChallenge).where(inArray(recoveryChallenge.sessionId, sessionIds)),
      drizzleDb.select().from(deviceEnrollmentChallenge).where(inArray(deviceEnrollmentChallenge.sessionId, sessionIds)),
    ]);
    assert.equal(channels.length, 2);
    assert.ok(channels.every((channel) => channel.status === "REVOKED" && channel.revokedAt !== null));
    assert.equal(challenges.length, 2);
    assert.ok(challenges.every((challenge) => challenge.status === "REVOKED"));
    assert.equal(enrollmentChallenges.length, 2);
    assert.ok(enrollmentChallenges.every((challenge) => challenge.status === "REVOKED"));
    assert.equal(await drizzleDb.transaction((tx) => revokeUserAuthSessions(tx, ids.userId)), 0);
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
  await withDrizzleFixture(async (ids) => {
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    await drizzleDb.insert(passwordResetToken).values({
      id: randomUUID(), userId: ids.userId, tokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
    });
    const countForOwner = async (userId: string) => (await drizzleDb.select({ id: passwordResetToken.id })
      .from(passwordResetToken).where(and(
        eq(passwordResetToken.userId, userId), eq(passwordResetToken.tokenHash, tokenHash),
      ))).length;

    assert.equal(await discardPasswordResetToken(drizzleDb, { userId: randomUUID(), tokenHash }), false);
    assert.equal(await countForOwner(ids.userId), 1);
    assert.equal(await discardPasswordResetToken(drizzleDb, { userId: ids.userId, tokenHash }), true);
    assert.equal(await countForOwner(ids.userId), 0);
    assert.equal(await discardPasswordResetToken(drizzleDb, { userId: ids.userId, tokenHash }), false);
  });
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

test("password reset consumption rolls back token, credential, and session changes when revocation fails", integrationOptions, async () => {
  await withDrizzleFixture(async (ids) => {
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const oldPasswordHash = "legacy-password-hash-before-reset";
    await drizzleDb.update(user).set({ passwordHash: oldPasswordHash }).where(eq(user.id, ids.userId));
    await drizzleDb.insert(userCredential).values({
      id: randomUUID(), userId: ids.userId, authScheme: "LEGACY_SCRYPT",
      credentialVersion: 8, updatedAt: new Date(),
    });
    const tokenId = randomUUID();
    await drizzleDb.insert(passwordResetToken).values({
      id: tokenId, userId: ids.userId, tokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
    });
    await assert.rejects(
      () => consumePasswordResetToken(drizzleDb, {
        tokenId, tokenHash, userId: ids.userId, passwordHash: "should-rollback",
      }, { revokeSessions: async () => { throw new Error("INJECTED_SESSION_REVOCATION_FAILURE"); } }),
      /INJECTED_SESSION_REVOCATION_FAILURE/,
    );
    const [userRow, credential, session, channel, challenge, tokens] = await Promise.all([
      drizzleDb.select().from(user).where(eq(user.id, ids.userId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(userCredential).where(eq(userCredential.userId, ids.userId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(authSession).where(eq(authSession.id, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(secureChannel).where(eq(secureChannel.sessionId, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(recoveryChallenge).where(eq(recoveryChallenge.id, ids.challengeId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select({ id: passwordResetToken.id }).from(passwordResetToken).where(eq(passwordResetToken.userId, ids.userId)),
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
  await withDrizzleFixture(async (ids) => {
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const secondTokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const oldPasswordHash = "retained-legacy-hash";
    await drizzleDb.update(user).set({ passwordHash: oldPasswordHash }).where(eq(user.id, ids.userId));
    await drizzleDb.insert(userCredential).values({
      id: randomUUID(), userId: ids.userId, authScheme: "OPAQUE",
      opaqueRecord: randomBytes(128), opaqueKeyId: "opaque-ristretto255-v1",
      credentialVersion: 11, updatedAt: new Date(),
    });
    const tokenId = randomUUID();
    await drizzleDb.insert(passwordResetToken).values([
      { id: tokenId, userId: ids.userId, tokenHash, expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'` },
      { id: randomUUID(), userId: ids.userId, tokenHash: secondTokenHash, expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'` },
    ]);
    const result = await consumePasswordResetToken(drizzleDb, {
      tokenId, tokenHash, userId: ids.userId, passwordHash: "must-not-be-applied",
    });
    assert.equal(result, "UNSUPPORTED_SCHEME");
    const [userRow, credential, session, tokens] = await Promise.all([
      drizzleDb.select().from(user).where(eq(user.id, ids.userId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(userCredential).where(eq(userCredential.userId, ids.userId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(authSession).where(eq(authSession.id, ids.sessionId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select({ id: passwordResetToken.id }).from(passwordResetToken).where(eq(passwordResetToken.userId, ids.userId)),
    ]);
    assert.equal(userRow.passwordHash, oldPasswordHash);
    assert.equal(credential.credentialVersion, 11);
    assert.equal(credential.authScheme, "OPAQUE");
    assert.equal(session.revokedAt, null);
    assert.equal(tokens.length, 0);
  });
});

test("concurrent password reset requests reserve at most one token per cooldown", integrationOptions, async () => {
  await withFixture(async (db, ids) => {
    const tokenHashes = [
      createHash("sha256").update(randomBytes(32)).digest("hex"),
      createHash("sha256").update(randomBytes(32)).digest("hex"),
    ];

    const reservations = await Promise.all(tokenHashes.map((tokenHash) =>
      reservePasswordResetToken(drizzleDb, {
        userId: ids.userId,
        tokenHash,
        expiresInMs: 30 * 60 * 1000,
      }),
    ));

    assert.equal(reservations.filter(Boolean).length, 1);
    const tokens = await db.passwordResetToken.findMany({ where: { userId: ids.userId } });
    assert.equal(tokens.length, 1);
    assert.ok(tokenHashes.includes(requiredAt(tokens, 0).tokenHash));
    const expiry = await db.$queryRaw<Array<{ validLifetime: boolean }>>`
      SELECT "expiresAt" > clock_timestamp() + interval '29 minutes'
        AND "expiresAt" <= clock_timestamp() + interval '30 minutes' AS "validLifetime"
      FROM "PasswordResetToken"
      WHERE "id" = ${requiredAt(tokens, 0).id}::uuid
    `;
    assert.equal(requiredAt(expiry, 0).validLifetime, true);
  });
});


test("password reset reservation refuses OPAQUE credentials without consuming the cooldown", integrationOptions, async () => {
  await withFixture(async (db, ids) => {
    await db.userCredential.create({
      data: {
        userId: ids.userId,
        authScheme: "OPAQUE",
        opaqueRecord: randomBytes(128),
        opaqueKeyId: "opaque-ristretto255-v1",
        credentialVersion: 4,
      },
    });
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const reserved = await reservePasswordResetToken(drizzleDb, {
      userId: ids.userId,
      tokenHash,
      expiresInMs: 30 * 60 * 1000,
    });
    assert.equal(reserved, false);
    assert.equal(await db.passwordResetToken.count({ where: { userId: ids.userId } }), 0);
    const rows = await db.$queryRaw<Array<{ cooldownUnused: boolean }>>`
      SELECT "passwordResetRequestedAt" IS NULL AS "cooldownUnused"
      FROM "User" WHERE "id" = ${ids.userId}::uuid
    `;
    assert.equal(rows[0]?.cooldownUnused, true);
  });
});

test("password reset reservations accept only SHA-256 digests and bounded timing policy", integrationOptions, async () => {
  await withFixture(async (db, ids) => {
    await assert.rejects(
      () => reservePasswordResetToken(drizzleDb, {
        userId: ids.userId,
        tokenHash: "plaintext-token",
        expiresInMs: 30 * 60 * 1000,
      }),
      /Invalid password reset token digest/,
    );
    await assert.rejects(
      () => reservePasswordResetToken(drizzleDb, {
        userId: ids.userId,
        tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
        expiresInMs: 30 * 60 * 1000,
        cooldownMs: 0,
      }),
      /Invalid password reset cooldown/,
    );
    await assert.rejects(
      () => reservePasswordResetToken(drizzleDb, {
        userId: ids.userId,
        tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
        expiresInMs: 24 * 60 * 60 * 1000 + 1,
      }),
      /Invalid password reset token lifetime/,
    );
    assert.equal(await db.passwordResetToken.count({ where: { userId: ids.userId } }), 0);
  });
});

test("password reset token replacement is atomic and rejects expired caller-supplied expiry", integrationOptions, async () => {
  await withFixture(async (db, ids) => {
    const oldHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const nextHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    assert.equal(await reservePasswordResetToken(drizzleDb, {
      userId: ids.userId,
      tokenHash: oldHash,
      expiresInMs: 30 * 60 * 1000,
    }), true);

    // Expire the cooldown deterministically so the next attempt reaches
    // the token-expiry validation rather than being rejected by throttling.
    await db.$executeRaw`
      UPDATE "User"
      SET "passwordResetRequestedAt" = clock_timestamp() - interval '2 minutes'
      WHERE "id" = ${ids.userId}::uuid
    `;

    // An invalid successor must roll back both the previous-token deletion
    // and the cooldown reservation.
    await assert.rejects(
      () => reservePasswordResetToken(drizzleDb, {
        userId: ids.userId,
        tokenHash: nextHash,
        expiresAt: new Date(0),
        cooldownMs: 1,
      }),
      /Password reset token expiry must be in the future/,
    );
    assert.equal(await db.passwordResetToken.count({ where: { userId: ids.userId, tokenHash: oldHash } }), 1);
    assert.equal(await db.passwordResetToken.count({ where: { userId: ids.userId, tokenHash: nextHash } }), 0);

    const cooldown = await db.$queryRaw<Array<{ stillExpired: boolean }>>`
      SELECT "passwordResetRequestedAt" <= clock_timestamp() - interval '1 minute' AS "stillExpired"
      FROM "User"
      WHERE "id" = ${ids.userId}::uuid
    `;
    assert.equal(cooldown[0]?.stillExpired, true);

    assert.equal(await reservePasswordResetToken(drizzleDb, {
      userId: ids.userId,
      tokenHash: nextHash,
      expiresInMs: 30 * 60 * 1000,
    }), true);
    const tokens = await db.passwordResetToken.findMany({
      where: { userId: ids.userId },
      select: { tokenHash: true },
    });
    assert.deepEqual(tokens.map((token) => token.tokenHash), [nextHash]);
  });
});


test("account write rate limiting rejects before the protected user update", integrationOptions, async () => {
  await withFixture(async (db, ids) => {
    const request = new Request("https://example.test/api/account/profile", { method: "PATCH" });
    const scope = "profile-patch:user";
    const identifier = ids.userId;
    const key = createHash("sha256").update(`${scope}:${identifier.trim().toLowerCase()}`).digest("hex");
    const bucket = { scope, identifier, limit: 1, windowMs: 60_000 };

    try {
      const first = await enforceAuthRateLimit(request, [bucket], drizzleDb);
      assert.equal(first, null);
      await db.user.update({ where: { id: ids.userId }, data: { nickname: "first-write" } });

      const rejected = await enforceAuthRateLimit(request, [bucket], drizzleDb);
      assert.ok(rejected);
      assert.equal(rejected.status, 429);
      assert.ok(Number(rejected.headers.get("Retry-After")) >= 1);
      assert.equal(rejected.headers.get("Cache-Control"), "no-store");

      // Mirror the Route Handler's guard: a rejected result returns before the write.
      if (!rejected) await db.user.update({ where: { id: ids.userId }, data: { nickname: "must-not-write" } });
      const user = await db.user.findUniqueOrThrow({ where: { id: ids.userId }, select: { nickname: true } });
      assert.equal(user.nickname, "first-write");
    } finally {
      await db.authRateLimit.deleteMany({ where: { key } });
    }
  });
});


test("device revocation rolls back every state change when audit persistence fails", integrationOptions, async () => {
  await withFixture(async (db, ids) => {
    const suffix = randomUUID().replace(/-/g, "");
    const functionName = "test_device_revoke_audit_abort_" + suffix;
    const triggerName = "test_device_revoke_audit_abort_trigger_" + suffix;
    let removeTrigger: (() => Promise<void>) | undefined;

    await db.$executeRawUnsafe(
      "CREATE FUNCTION \"" + functionName + "\"() RETURNS trigger LANGUAGE plpgsql AS $$ " +
      "BEGIN IF NEW.\"userId\" = '" + ids.userId + "'::uuid AND NEW.\"eventType\" = 'DEVICE_REVOKED' " +
      "THEN RAISE EXCEPTION 'injected device revocation audit failure'; END IF; " +
      "RETURN NEW; END; $$",
    );
    try {
      await db.$executeRawUnsafe(
        "CREATE TRIGGER \"" + triggerName + "\" BEFORE INSERT ON \"AuthAuditEvent\" " +
        "FOR EACH ROW EXECUTE FUNCTION \"" + functionName + "\"()",
      );
    } catch (error) {
      await db.$executeRawUnsafe("DROP FUNCTION IF EXISTS \"" + functionName + "\"()");
      throw error;
    }
    removeTrigger = async () => {
      try {
        await db.$executeRawUnsafe(
          "DROP TRIGGER IF EXISTS \"" + triggerName + "\" ON \"AuthAuditEvent\"",
        );
      } finally {
        await db.$executeRawUnsafe("DROP FUNCTION IF EXISTS \"" + functionName + "\"()");
      }
    };

    try {
      await assert.rejects(
        revokeAuthDevice(drizzleDb, { userId: ids.userId, deviceId: ids.deviceId, reason: "audit-failure-test" }),
        (error: unknown) => hasNestedErrorMessage(error, "injected device revocation audit failure"),
      );

      const [device, session, channel, challenge, enrollmentChallenge, auditCount] = await Promise.all([
        db.authDevice.findUniqueOrThrow({ where: { id: ids.deviceId } }),
        db.authSession.findUniqueOrThrow({ where: { id: ids.sessionId } }),
        db.secureChannel.findFirstOrThrow({ where: { sessionId: ids.sessionId } }),
        db.recoveryChallenge.findUniqueOrThrow({ where: { id: ids.challengeId } }),
        db.deviceEnrollmentChallenge.findUniqueOrThrow({ where: { id: ids.enrollmentChallengeId } }),
        db.authAuditEvent.count({ where: { userId: ids.userId, eventType: "DEVICE_REVOKED" } }),
      ]);
      assert.equal(device.status, "ACTIVE");
      assert.equal(device.revokedAt, null);
      assert.equal(session.revokedAt, null);
      assert.equal(channel.status, "ACTIVE");
      assert.equal(channel.revokedAt, null);
      assert.equal(challenge.status, "PENDING");
      assert.equal(enrollmentChallenge.status, "PENDING");
      assert.equal(auditCount, 0);
    } finally {
      await removeTrigger?.();
    }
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
