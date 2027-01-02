import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { authDevice, authSession, deviceEnrollmentChallenge, recoveryChallenge, secureChannel, user } from "@/lib/db/schema";
import { buildAuthAuditMetadata, normalizeDeviceRevocationReason } from "@/lib/security/auth-audit-metadata";

export type RecoveryChallengeInput = {
  challengeId: string;
  nonceHash: string;
  userId: string;
  sessionId: string;
  deviceId: string;
};

/**
 * Consumes a recovery challenge and performs the recovery completion inside
 * the same PostgreSQL transaction. The callback must create the resulting
 * channel/session state before it returns; throwing rolls the consumption back.
 *
 * Lock order is User -> UserCredential -> device -> session -> challenge.
 * Device revocation begins at the device row and follows the same dependent
 * session/channel/challenge order; it never needs to acquire the User row.
 */
export async function completeRecoveryWithChallenge<T>(
  database: Database | DatabaseTransaction,
  input: RecoveryChallengeInput,
  complete: (tx: DatabaseTransaction) => Promise<T>,
): Promise<T | null> {
  return database.transaction(async (tx) => {
    const users = await tx.execute<{ id: string }>(sql`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `);
    if (users.rows.length !== 1) return null;

    const credentials = await tx.execute<{ credentialVersion: number }>(sql`
      SELECT "credentialVersion"
      FROM "UserCredential"
      WHERE "userId" = ${input.userId}::uuid
      FOR UPDATE
    `);
    const currentCredentialVersion = credentials.rows[0]?.credentialVersion ?? 0;

    const devices = await tx.execute<{ id: string; status: string; revokedAt: Date | null }>(sql`
      SELECT "id", "status", "revokedAt"
      FROM "AuthDevice"
      WHERE "id" = ${input.deviceId}::uuid AND "userId" = ${input.userId}::uuid
      FOR UPDATE
    `);
    const device = devices.rows[0];
    if (!device || device.status !== "ACTIVE" || device.revokedAt) return null;

    const sessions = await tx.execute<{ id: string; credentialVersion: number }>(sql`
      SELECT "id", "credentialVersion"
      FROM "AuthSession"
      WHERE "id" = ${input.sessionId}::uuid
        AND "userId" = ${input.userId}::uuid
        AND "deviceId" = ${input.deviceId}::uuid
        AND "deviceOwnerId" = ${input.userId}::uuid
        AND "revokedAt" IS NULL
      FOR UPDATE
    `);
    const session = sessions.rows[0];
    if (!session || session.credentialVersion !== currentCredentialVersion) return null;

    const challenges = await tx.execute<{ id: string }>(sql`
      SELECT "id"
      FROM "RecoveryChallenge"
      WHERE "id" = ${input.challengeId}::uuid
        AND "userId" = ${input.userId}::uuid
        AND "sessionId" = ${input.sessionId}::uuid
        AND "deviceId" = ${input.deviceId}::uuid
        AND "nonceHash" = ${input.nonceHash}
        AND "purpose" = 'DEVICE_RECOVERY'
        AND "status" = 'PENDING'
      FOR UPDATE
    `);
    if (challenges.rows.length !== 1) return null;

    // PostgreSQL remains the time authority; the conditional UPDATE closes
    // the expiry window between row locking and single-use challenge claim.
    const consumed = await tx.execute<{ id: string }>(sql`
      WITH db_clock AS MATERIALIZED (
        SELECT clock_timestamp() AS "now"
      )
      UPDATE "RecoveryChallenge" AS challenge
      SET "status" = 'CONSUMED', "consumedAt" = db_clock."now"
      FROM db_clock
      WHERE challenge."id" = ${input.challengeId}::uuid
        AND challenge."nonceHash" = ${input.nonceHash}
        AND challenge."userId" = ${input.userId}::uuid
        AND challenge."sessionId" = ${input.sessionId}::uuid
        AND challenge."deviceId" = ${input.deviceId}::uuid
        AND challenge."purpose" = 'DEVICE_RECOVERY'
        AND challenge."status" = 'PENDING'
        AND challenge."expiresAt" > db_clock."now"
        AND EXISTS (
          SELECT 1
          FROM "AuthSession" AS session
          WHERE session."id" = ${input.sessionId}::uuid
            AND session."userId" = ${input.userId}::uuid
            AND session."deviceId" = ${input.deviceId}::uuid
            AND session."deviceOwnerId" = ${input.userId}::uuid
            AND session."revokedAt" IS NULL
            AND session."expiresAt" > db_clock."now"
        )
      RETURNING challenge."id"
    `);
    if (consumed.rows.length !== 1) return null;

    return complete(tx);
  }, { isolationLevel: "read committed" });
}
export type RevokeAuthDeviceResult = {
  revoked: boolean;
  sessionsRevoked: number;
  channelsRevoked: number;
  challengesRevoked: number;
  enrollmentChallengesRevoked: number;
};

/**
 * Revokes a device and all server-side state that could authorize it.
 * This is idempotent: a missing or already-revoked device returns revoked=false.
 */
export async function revokeAuthDevice(
  database: Database | DatabaseTransaction,
  input: { userId: string; deviceId: string; reason?: string; operationKey?: string; actorSessionId?: string },
): Promise<RevokeAuthDeviceResult> {
  return database.transaction(async (tx) => {
    const devices = await tx
      .select({
        id: authDevice.id,
        status: authDevice.status,
        revokedAt: authDevice.revokedAt,
      })
      .from(authDevice)
      .where(and(
        eq(authDevice.id, input.deviceId),
        eq(authDevice.userId, input.userId),
      ))
      .for("update")
      .limit(1);
    const device = devices[0];
    if (!device || device.status !== "ACTIVE" || device.revokedAt) {
      return {
        revoked: false,
        sessionsRevoked: 0,
        channelsRevoked: 0,
        challengesRevoked: 0,
        enrollmentChallengesRevoked: 0,
      };
    }

    // Sample PostgreSQL's clock only after acquiring the device lock so all
    // dependent state transitions share one authoritative timestamp.
    const clock = await tx.execute<{ now: Date }>(sql`
      SELECT clock_timestamp() AS "now"
    `);
    const rawNow = clock.rows[0]?.now;
    const now = rawNow instanceof Date ? rawNow : new Date(rawNow as unknown as string);
    if (!Number.isFinite(now.getTime())) throw new Error("Unable to read PostgreSQL clock");

    const deviceUpdate = await tx
      .update(authDevice)
      .set({ status: "REVOKED", revokedAt: now })
      .where(and(
        eq(authDevice.id, input.deviceId),
        eq(authDevice.userId, input.userId),
        eq(authDevice.status, "ACTIVE"),
        isNull(authDevice.revokedAt),
      ))
      .returning({ id: authDevice.id });
    if (deviceUpdate.length !== 1) {
      return {
        revoked: false,
        sessionsRevoked: 0,
        channelsRevoked: 0,
        challengesRevoked: 0,
        enrollmentChallengesRevoked: 0,
      };
    }

    // Lock dependent rows in stable primary-key order. This prevents a bulk
    // UPDATE plan from choosing an inconsistent lock order against user/session
    // revocation transactions.
    const deviceSessions = await tx
      .select({ id: authSession.id })
      .from(authSession)
      .where(eq(authSession.deviceId, input.deviceId))
      .orderBy(authSession.id)
      .for("update");
    const deviceSessionIds = deviceSessions.map((session) => session.id);

    if (deviceSessionIds.length > 0) {
      await tx
        .select({ id: deviceEnrollmentChallenge.id })
        .from(deviceEnrollmentChallenge)
        .where(and(
          inArray(deviceEnrollmentChallenge.sessionId, deviceSessionIds),
          eq(deviceEnrollmentChallenge.status, "PENDING"),
        ))
        .orderBy(deviceEnrollmentChallenge.id)
        .for("update");
    }
    await tx
      .select({ id: secureChannel.id })
      .from(secureChannel)
      .where(and(
        eq(secureChannel.deviceId, input.deviceId),
        inArray(secureChannel.status, ["ACTIVE", "ROTATION_REQUIRED"]),
        isNull(secureChannel.revokedAt),
      ))
      .orderBy(secureChannel.id)
      .for("update");
    await tx
      .select({ id: recoveryChallenge.id })
      .from(recoveryChallenge)
      .where(and(
        eq(recoveryChallenge.deviceId, input.deviceId),
        eq(recoveryChallenge.status, "PENDING"),
      ))
      .orderBy(recoveryChallenge.id)
      .for("update");

    const sessions = await tx
      .update(authSession)
      .set({ revokedAt: now })
      .where(and(
        eq(authSession.deviceId, input.deviceId),
        isNull(authSession.revokedAt),
      ))
      .returning({ id: authSession.id });
    const channels = await tx
      .update(secureChannel)
      .set({ status: "REVOKED", revokedAt: now })
      .where(and(
        eq(secureChannel.deviceId, input.deviceId),
        inArray(secureChannel.status, ["ACTIVE", "ROTATION_REQUIRED"]),
        isNull(secureChannel.revokedAt),
      ))
      .returning({ id: secureChannel.id });
    const enrollmentChallenges = deviceSessionIds.length === 0
      ? []
      : await tx
          .update(deviceEnrollmentChallenge)
          .set({ status: "REVOKED" })
          .where(and(
            inArray(deviceEnrollmentChallenge.sessionId, deviceSessionIds),
            eq(deviceEnrollmentChallenge.status, "PENDING"),
          ))
          .returning({ id: deviceEnrollmentChallenge.id });
    const challenges = await tx
      .update(recoveryChallenge)
      .set({ status: "REVOKED" })
      .where(and(
        eq(recoveryChallenge.deviceId, input.deviceId),
        eq(recoveryChallenge.status, "PENDING"),
      ))
      .returning({ id: recoveryChallenge.id });

    await tx.insert(authAuditEvent).values({
      id: randomUUID(),
      userId: input.userId,
      sessionId: input.actorSessionId ?? null,
      deviceId: input.deviceId,
      eventType: "DEVICE_REVOKED",
      result: "SUCCESS",
      metadata: buildAuthAuditMetadata("DEVICE_REVOKED", {
        reason: normalizeDeviceRevocationReason(input.reason),
        sessionsRevoked: sessions.length,
        channelsRevoked: channels.length,
        challengesRevoked: challenges.length,
        enrollmentChallengesRevoked: enrollmentChallenges.length,
        ...(input.operationKey ? { operationKey: input.operationKey } : {}),
      }),
    });

    return {
      revoked: true,
      sessionsRevoked: sessions.length,
      channelsRevoked: channels.length,
      challengesRevoked: challenges.length,
      enrollmentChallengesRevoked: enrollmentChallenges.length,
    };
  }, { isolationLevel: "read committed" });
}

export async function revokeUserAuthSessions(
  tx: DatabaseTransaction,
  userId: string,
): Promise<number> {
  // User is the serialization point shared with every session-creation and
  // credential-mutation path. Keep this first lock before snapshotting sessions.
  const users = await tx
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, userId))
    .for("update");
  if (users.length !== 1) return 0;

  const sessions = await tx
    .select({ id: authSession.id })
    .from(authSession)
    .where(eq(authSession.userId, userId))
    .orderBy(authSession.id)
    .for("update");
  const sessionIds = sessions.map((session) => session.id);

  // Preserve canonical lock order: user-owned enrollment challenges, then
  // session-owned secure channels, then recovery challenges.
  await tx
    .select({ id: deviceEnrollmentChallenge.id })
    .from(deviceEnrollmentChallenge)
    .where(and(
      eq(deviceEnrollmentChallenge.userId, userId),
      eq(deviceEnrollmentChallenge.status, "PENDING"),
    ))
    .orderBy(deviceEnrollmentChallenge.id)
    .for("update");

  // These rows carry their own owner IDs. Revoke by owner rather than
  // traversing session IDs so orphaned rows cannot survive a user-wide logout.
  await tx
    .select({ id: secureChannel.id })
    .from(secureChannel)
    .where(and(
      eq(secureChannel.userId, userId),
      inArray(secureChannel.status, ["ACTIVE", "ROTATION_REQUIRED"]),
      isNull(secureChannel.revokedAt),
    ))
    .orderBy(secureChannel.id)
    .for("update");
  await tx
    .select({ id: recoveryChallenge.id })
    .from(recoveryChallenge)
    .where(and(
      eq(recoveryChallenge.userId, userId),
      eq(recoveryChallenge.status, "PENDING"),
    ))
    .orderBy(recoveryChallenge.id)
    .for("update");

  const clock = await tx.execute<{ now: Date }>(sql`
    SELECT clock_timestamp() AS "now"
  `);
  const rawNow = clock.rows[0]?.now;
  const now = rawNow instanceof Date ? rawNow : new Date(rawNow as unknown as string);
  if (!Number.isFinite(now.getTime())) throw new Error("Unable to read PostgreSQL clock");

  const revokedSessions = sessionIds.length === 0
    ? []
    : await tx
        .update(authSession)
        .set({ revokedAt: now })
        .where(and(
          inArray(authSession.id, sessionIds),
          isNull(authSession.revokedAt),
        ))
        .returning({ id: authSession.id });

  await tx
    .update(deviceEnrollmentChallenge)
    .set({ status: "REVOKED" })
    .where(and(
      eq(deviceEnrollmentChallenge.userId, userId),
      eq(deviceEnrollmentChallenge.status, "PENDING"),
    ));

  await tx
    .update(secureChannel)
    .set({ status: "REVOKED", revokedAt: now })
    .where(and(
      eq(secureChannel.userId, userId),
      inArray(secureChannel.status, ["ACTIVE", "ROTATION_REQUIRED"]),
      isNull(secureChannel.revokedAt),
    ));
  await tx
    .update(recoveryChallenge)
    .set({ status: "REVOKED" })
    .where(and(
      eq(recoveryChallenge.userId, userId),
      eq(recoveryChallenge.status, "PENDING"),
    ));

  return revokedSessions.length;
}

/**
 * Revoke one application session and every authorization artifact bound to it.
 * The session row is locked first so logout serializes with recovery completion.
 */
export async function revokeAuthSession(
  database: Database | DatabaseTransaction,
  tokenHash: string,
  auditEventType?: "LOGOUT",
  operationKey?: string,
): Promise<boolean> {
  return database.transaction(async (tx) => {
    const sessions = await tx
      .select({
        id: authSession.id,
        userId: authSession.userId,
        revokedAt: authSession.revokedAt,
      })
      .from(authSession)
      .where(eq(authSession.tokenHash, tokenHash))
      .for("update")
      .limit(1);
    const session = sessions[0];
    if (!session || session.revokedAt) return false;

    const clock = await tx.execute<{ now: Date }>(sql`
      SELECT clock_timestamp() AS "now"
    `);
    const rawNow = clock.rows[0]?.now;
    const now = rawNow instanceof Date ? rawNow : new Date(rawNow as unknown as string);
    if (!Number.isFinite(now.getTime())) throw new Error("Unable to read PostgreSQL clock");

    const updated = await tx
      .update(authSession)
      .set({ revokedAt: now })
      .where(and(eq(authSession.id, session.id), isNull(authSession.revokedAt)))
      .returning({ id: authSession.id });
    if (updated.length !== 1) return false;

    // Preserve the existing dependent lock order and deterministic primary-key
    // acquisition order before changing any authorization artifact.
    await tx
      .select({ id: deviceEnrollmentChallenge.id })
      .from(deviceEnrollmentChallenge)
      .where(and(
        eq(deviceEnrollmentChallenge.sessionId, session.id),
        eq(deviceEnrollmentChallenge.status, "PENDING"),
      ))
      .orderBy(deviceEnrollmentChallenge.id)
      .for("update");
    await tx
      .select({ id: secureChannel.id })
      .from(secureChannel)
      .where(and(
        eq(secureChannel.sessionId, session.id),
        inArray(secureChannel.status, ["ACTIVE", "ROTATION_REQUIRED"]),
        isNull(secureChannel.revokedAt),
      ))
      .orderBy(secureChannel.id)
      .for("update");
    await tx
      .select({ id: recoveryChallenge.id })
      .from(recoveryChallenge)
      .where(and(
        eq(recoveryChallenge.sessionId, session.id),
        eq(recoveryChallenge.status, "PENDING"),
      ))
      .orderBy(recoveryChallenge.id)
      .for("update");

    const channels = await tx
      .update(secureChannel)
      .set({ status: "REVOKED", revokedAt: now })
      .where(and(
        eq(secureChannel.sessionId, session.id),
        inArray(secureChannel.status, ["ACTIVE", "ROTATION_REQUIRED"]),
        isNull(secureChannel.revokedAt),
      ))
      .returning({ id: secureChannel.id });
    const challenges = await tx
      .update(recoveryChallenge)
      .set({ status: "REVOKED" })
      .where(and(
        eq(recoveryChallenge.sessionId, session.id),
        eq(recoveryChallenge.status, "PENDING"),
      ))
      .returning({ id: recoveryChallenge.id });
    const enrollmentChallenges = await tx
      .update(deviceEnrollmentChallenge)
      .set({ status: "REVOKED" })
      .where(and(
        eq(deviceEnrollmentChallenge.sessionId, session.id),
        eq(deviceEnrollmentChallenge.status, "PENDING"),
      ))
      .returning({ id: deviceEnrollmentChallenge.id });

    if (auditEventType === "LOGOUT") {
      await tx.insert(authAuditEvent).values({
        id: randomUUID(),
        userId: session.userId,
        sessionId: session.id,
        eventType: "LOGOUT",
        result: "SUCCESS",
        metadata: buildAuthAuditMetadata("LOGOUT", {
          enrollmentChallengesRevoked: enrollmentChallenges.length,
          channelsRevoked: channels.length,
          challengesRevoked: challenges.length,
          ...(operationKey ? { operationKey } : {}),
        }),
      });
    }

    return true;
  }, { isolationLevel: "read committed" });
}
