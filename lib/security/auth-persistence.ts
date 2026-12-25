import type { Prisma, PrismaClient } from "@/app/generated/prisma/client";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { authAuditEvent, authSession, deviceEnrollmentChallenge, recoveryChallenge, secureChannel } from "@/lib/db/schema";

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
  db: PrismaClient,
  input: RecoveryChallengeInput,
  complete: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T | null> {
  return db.$transaction(async (tx) => {
    const users = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `;
    if (users.length !== 1) return null;

    const credentials = await tx.$queryRaw<Array<{ credentialVersion: number }>>`
      SELECT "credentialVersion"
      FROM "UserCredential"
      WHERE "userId" = ${input.userId}::uuid
      FOR UPDATE
    `;
    const currentCredentialVersion = credentials[0]?.credentialVersion ?? 0;

    const devices = await tx.$queryRaw<Array<{ id: string; status: string; revokedAt: Date | null }>>`
      SELECT "id", "status", "revokedAt"
      FROM "AuthDevice"
      WHERE "id" = ${input.deviceId}::uuid AND "userId" = ${input.userId}::uuid
      FOR UPDATE
    `;
    const device = devices[0];
    if (!device || device.status !== "ACTIVE" || device.revokedAt) return null;

    const sessions = await tx.$queryRaw<Array<{ id: string; credentialVersion: number }>>`
      SELECT "id", "credentialVersion"
      FROM "AuthSession"
      WHERE "id" = ${input.sessionId}::uuid
        AND "userId" = ${input.userId}::uuid
        AND "deviceId" = ${input.deviceId}::uuid
        AND "deviceOwnerId" = ${input.userId}::uuid
        AND "revokedAt" IS NULL
      FOR UPDATE
    `;
    const session = sessions[0];
    if (!session || session.credentialVersion !== currentCredentialVersion) return null;

    const challenges = await tx.$queryRaw<Array<{ id: string }>>`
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
    `;
    if (challenges.length !== 1) return null;

    // Use PostgreSQL's clock at the final conditional update, not an
    // application-instance clock sampled before the write. This also closes
    // the small expiry window between checking and consuming the challenge.
    const consumed = await tx.$queryRaw<Array<{ id: string }>>`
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
    `;
    if (consumed.length !== 1) return null;

    return complete(tx);
  }, { isolationLevel: "ReadCommitted" });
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
  db: PrismaClient,
  input: { userId: string; deviceId: string; reason?: string },
): Promise<RevokeAuthDeviceResult> {
  return db.$transaction(async (tx) => {
    const devices = await tx.$queryRaw<Array<{ id: string; status: string; revokedAt: Date | null }>>`
      SELECT "id", "status", "revokedAt"
      FROM "AuthDevice"
      WHERE "id" = ${input.deviceId}::uuid AND "userId" = ${input.userId}::uuid
      FOR UPDATE
    `;
    const device = devices[0];
    if (!device || device.status !== "ACTIVE" || device.revokedAt) {
      return { revoked: false, sessionsRevoked: 0, channelsRevoked: 0, challengesRevoked: 0, enrollmentChallengesRevoked: 0 };
    }

    // Sample the authoritative database clock only after acquiring the
    // device lock, so all rows revoked by this transaction share one timestamp.
    const clockRows = await tx.$queryRaw<Array<{ now: Date }>>`
      SELECT clock_timestamp() AS "now"
    `;
    const now = clockRows[0]?.now;
    if (!now) throw new Error("Unable to read PostgreSQL clock");

    const deviceUpdate = await tx.authDevice.updateMany({
      where: { id: input.deviceId, userId: input.userId, status: "ACTIVE", revokedAt: null },
      data: { status: "REVOKED", revokedAt: now },
    });
    if (deviceUpdate.count !== 1) {
      return { revoked: false, sessionsRevoked: 0, channelsRevoked: 0, challengesRevoked: 0, enrollmentChallengesRevoked: 0 };
    }

    // Acquire every dependent row explicitly in a stable primary-key order.
    // updateMany does not promise a row-lock acquisition order; relying on its
    // query plan can deadlock against user/session-wide revocation transactions.
    const deviceSessions = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "AuthSession"
      WHERE "deviceId" = ${input.deviceId}::uuid
      ORDER BY "id" FOR UPDATE
    `;
    const deviceSessionIds = deviceSessions.map((session) => session.id);
    if (deviceSessionIds.length > 0) {
      await tx.$queryRaw`
        SELECT "id" FROM "DeviceEnrollmentChallenge"
        WHERE "sessionId" IN (
          SELECT "id" FROM "AuthSession" WHERE "deviceId" = ${input.deviceId}::uuid
        ) AND "status" = 'PENDING'
        ORDER BY "id" FOR UPDATE
      `;
    }
    await tx.$queryRaw`
      SELECT "id" FROM "SecureChannel"
      WHERE "deviceId" = ${input.deviceId}::uuid
        AND "status" IN ('ACTIVE', 'ROTATION_REQUIRED')
        AND "revokedAt" IS NULL
      ORDER BY "id" FOR UPDATE
    `;
    await tx.$queryRaw`
      SELECT "id" FROM "RecoveryChallenge"
      WHERE "deviceId" = ${input.deviceId}::uuid AND "status" = 'PENDING'
      ORDER BY "id" FOR UPDATE
    `;

    const sessions = await tx.authSession.updateMany({
      where: { deviceId: input.deviceId, revokedAt: null },
      data: { revokedAt: now },
    });
    const channels = await tx.secureChannel.updateMany({
      where: {
        deviceId: input.deviceId,
        status: { in: ["ACTIVE", "ROTATION_REQUIRED"] },
        revokedAt: null,
      },
      data: { status: "REVOKED", revokedAt: now },
    });
    const enrollmentChallenges = deviceSessionIds.length === 0
      ? { count: 0 }
      : await tx.deviceEnrollmentChallenge.updateMany({
          where: { sessionId: { in: deviceSessionIds }, status: "PENDING" },
          data: { status: "REVOKED" },
        });
    const challenges = await tx.recoveryChallenge.updateMany({
      where: {
        deviceId: input.deviceId,
        status: "PENDING",
      },
      data: { status: "REVOKED" },
    });

    await tx.authAuditEvent.create({
      data: {
        userId: input.userId,
        deviceId: input.deviceId,
        eventType: "DEVICE_REVOKED",
        result: "SUCCESS",
        metadata: {
          reason: input.reason ?? "unspecified",
          sessionsRevoked: sessions.count,
          channelsRevoked: channels.count,
          challengesRevoked: challenges.count,
          enrollmentChallengesRevoked: enrollmentChallenges.count,
        },
      },
    });

    return {
      revoked: true,
      sessionsRevoked: sessions.count,
      channelsRevoked: channels.count,
      challengesRevoked: challenges.count,
      enrollmentChallengesRevoked: enrollmentChallenges.count,
    };
  }, { isolationLevel: "ReadCommitted" });
}


/**
 * Revoke every still-active session for a user without deleting its audit
 * history. The timestamp comes from PostgreSQL so all sessions in this
 * operation share the database's authoritative clock.
 */
export async function revokeUserAuthSessions(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<number> {
  // Serialize against every session-creation path, which must acquire the
  // same User row lock before inserting AuthSession. This makes the session
  // ID snapshot below complete with respect to concurrent logins.
  const users = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE
  `;
  if (users.length !== 1) return 0;

  // Lock and snapshot every session ID for this user first. Dependent
  // authorization artifacts are selected by their canonical sessionId,
  // rather than repeating userId from denormalized ownership columns.
  const sessions = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "AuthSession"
    WHERE "userId" = ${userId}::uuid
    ORDER BY "id"
    FOR UPDATE
  `;
  const sessionIds = sessions.map((session) => session.id);

  // Lock by canonical user ownership so dangling session references are also
  // invalidated; preserve the dependent order before channel/recovery rows.
  await tx.$queryRaw`
    SELECT "id" FROM "DeviceEnrollmentChallenge"
    WHERE "userId" = ${userId}::uuid AND "status" = 'PENDING'
    ORDER BY "id" FOR UPDATE
  `;

  // Lock dependent rows explicitly and consistently before bulk updates.
  // The session IDs come from the locked canonical AuthSession snapshot.
  if (sessionIds.length > 0) {
    await tx.$queryRaw`
      SELECT "id" FROM "SecureChannel"
      WHERE "sessionId" IN (
        SELECT "id" FROM "AuthSession" WHERE "userId" = ${userId}::uuid
      )
        AND "status" IN ('ACTIVE', 'ROTATION_REQUIRED')
        AND "revokedAt" IS NULL
      ORDER BY "id" FOR UPDATE
    `;
    await tx.$queryRaw`
      SELECT "id" FROM "RecoveryChallenge"
      WHERE "sessionId" IN (
        SELECT "id" FROM "AuthSession" WHERE "userId" = ${userId}::uuid
      )
        AND "status" = 'PENDING'
      ORDER BY "id" FOR UPDATE
    `;
  }

  const clockRows = await tx.$queryRaw<Array<{ now: Date }>>`
    SELECT clock_timestamp() AS "now"
  `;
  const now = clockRows[0]?.now;
  if (!now) throw new Error("Unable to read PostgreSQL clock");

  const result = sessionIds.length === 0
    ? { count: 0 }
    : await tx.authSession.updateMany({
        where: { id: { in: sessionIds }, revokedAt: null },
        data: { revokedAt: now },
      });

  // Session revocation must also invalidate every dependent authorization
  // artifact, including records whose denormalized user metadata is
  // incomplete. Keep one database timestamp for the entire operation.
  await tx.deviceEnrollmentChallenge.updateMany({
    where: { userId, status: "PENDING" },
    data: { status: "REVOKED" },
  });
  if (sessionIds.length > 0) {
    await tx.secureChannel.updateMany({
      where: {
        sessionId: { in: sessionIds },
        status: { in: ["ACTIVE", "ROTATION_REQUIRED"] },
        revokedAt: null,
      },
      data: { status: "REVOKED", revokedAt: now },
    });
    await tx.recoveryChallenge.updateMany({
      where: { sessionId: { in: sessionIds }, status: "PENDING" },
      data: { status: "REVOKED" },
    });
  }

  return result.count;
}

/**
 * Revoke one application session and every authorization artifact bound to it.
 * The session row is locked first so logout serializes with recovery completion.
 */
/**
 * Revoke one application session and every authorization artifact bound to it.
 * The session row is locked first so logout serializes with recovery completion.
 */
export async function revokeAuthSession(
  database: Database,
  tokenHash: string,
  auditEventType?: "LOGOUT",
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
    const now = clock.rows[0]?.now;
    if (!now) throw new Error("Unable to read PostgreSQL clock");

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
        metadata: {
          enrollmentChallengesRevoked: enrollmentChallenges.length,
          channelsRevoked: channels.length,
          challengesRevoked: challenges.length,
        },
      });
    }

    return true;
  }, { isolationLevel: "read committed" });
}
