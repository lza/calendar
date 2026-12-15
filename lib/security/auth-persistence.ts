import type { Prisma, PrismaClient } from "@/app/generated/prisma/client";

export type RecoveryChallengeInput = {
  challengeId: string;
  nonceHash: string;
  userId: string;
  sessionId: string;
  deviceId: string;
  now?: Date;
};

/**
 * Consumes a recovery challenge and performs the recovery completion inside
 * the same PostgreSQL transaction. The callback must create the resulting
 * channel/session state before it returns; throwing rolls the consumption back.
 *
 * Lock order is device -> session -> challenge. Device revocation uses the
 * same first lock, serializing recovery against revocation across instances.
 */
export async function completeRecoveryWithChallenge<T>(
  db: PrismaClient,
  input: RecoveryChallengeInput,
  complete: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T | null> {
  return db.$transaction(async (tx) => {
    const devices = await tx.$queryRaw<Array<{ id: string; status: string; revokedAt: Date | null }>>`
      SELECT "id", "status", "revokedAt"
      FROM "AuthDevice"
      WHERE "id" = ${input.deviceId}::uuid AND "userId" = ${input.userId}::uuid
      FOR UPDATE
    `;
    if (devices.length !== 1 || devices[0].status !== "ACTIVE" || devices[0].revokedAt) {
      return null;
    }

    const sessions = await tx.$queryRaw<Array<{ id: string; expiresAt: Date }>>`
      SELECT "id", "expiresAt"
      FROM "AuthSession"
      WHERE "id" = ${input.sessionId}::uuid
        AND "userId" = ${input.userId}::uuid
        AND "deviceId" = ${input.deviceId}::uuid
        AND "revokedAt" IS NULL
      FOR UPDATE
    `;
    if (sessions.length !== 1) return null;

    const challenges = await tx.$queryRaw<Array<{ id: string; expiresAt: Date }>>`
      SELECT "id", "expiresAt"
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

    // Evaluate expiry only after every row lock has been acquired. A request
    // may wait on the session or challenge row as well as the device row.
    const now = input.now ?? new Date();
    if (sessions[0].expiresAt <= now || challenges[0].expiresAt <= now) return null;

    const consumed = await tx.recoveryChallenge.updateMany({
      where: {
        id: input.challengeId,
        nonceHash: input.nonceHash,
        userId: input.userId,
        sessionId: input.sessionId,
        deviceId: input.deviceId,
        purpose: "DEVICE_RECOVERY",
        status: "PENDING",
        expiresAt: { gt: now },
      },
      data: { status: "CONSUMED", consumedAt: now },
    });
    if (consumed.count !== 1) return null;

    return complete(tx);
  }, { isolationLevel: "ReadCommitted" });
}

export type RevokeAuthDeviceResult = {
  revoked: boolean;
  sessionsRevoked: number;
  channelsRevoked: number;
  challengesRevoked: number;
};

/**
 * Revokes a device and all server-side state that could authorize it.
 * This is idempotent: a missing or already-revoked device returns revoked=false.
 */
export async function revokeAuthDevice(
  db: PrismaClient,
  input: { userId: string; deviceId: string; now?: Date; reason?: string },
): Promise<RevokeAuthDeviceResult> {
  return db.$transaction(async (tx) => {
    const devices = await tx.$queryRaw<Array<{ id: string; status: string; revokedAt: Date | null }>>`
      SELECT "id", "status", "revokedAt"
      FROM "AuthDevice"
      WHERE "id" = ${input.deviceId}::uuid AND "userId" = ${input.userId}::uuid
      FOR UPDATE
    `;
    if (devices.length !== 1 || devices[0].status !== "ACTIVE" || devices[0].revokedAt) {
      return { revoked: false, sessionsRevoked: 0, channelsRevoked: 0, challengesRevoked: 0 };
    }

    const now = input.now ?? new Date();
    const deviceUpdate = await tx.authDevice.updateMany({
      where: { id: input.deviceId, userId: input.userId, status: "ACTIVE", revokedAt: null },
      data: { status: "REVOKED", revokedAt: now },
    });
    if (deviceUpdate.count !== 1) {
      return { revoked: false, sessionsRevoked: 0, channelsRevoked: 0, challengesRevoked: 0 };
    }

    const [sessions, channels, challenges] = await Promise.all([
      tx.authSession.updateMany({
        where: { userId: input.userId, deviceId: input.deviceId, revokedAt: null },
        data: { revokedAt: now },
      }),
      tx.secureChannel.updateMany({
        where: {
          userId: input.userId,
          deviceId: input.deviceId,
          status: { in: ["ACTIVE", "ROTATION_REQUIRED"] },
          revokedAt: null,
        },
        data: { status: "REVOKED", revokedAt: now },
      }),
      tx.recoveryChallenge.updateMany({
        where: {
          userId: input.userId,
          deviceId: input.deviceId,
          status: "PENDING",
        },
        data: { status: "REVOKED" },
      }),
    ]);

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
        },
      },
    });

    return {
      revoked: true,
      sessionsRevoked: sessions.count,
      channelsRevoked: channels.count,
      challengesRevoked: challenges.count,
    };
  }, { isolationLevel: "ReadCommitted" });
}
