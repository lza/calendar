import type { PrismaClient } from "@/app/generated/prisma/client";

const CHALLENGE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RECOVERY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RECOVERY_OPAQUE_KEY_ID = "opaque-ristretto255-v1";
const MAX_RECORD_BYTES = 16 * 1024;

export type CompleteOpaqueAccountRecoveryResult =
  | { ok: true; userId: string; credentialVersion: number }
  | { ok: false };

export async function completeOpaqueAccountRecovery(
  db: PrismaClient,
  input: { challengeId: string; registrationRecord: Uint8Array; opaqueKeyId: string },
): Promise<CompleteOpaqueAccountRecoveryResult> {
  if (
    !CHALLENGE_ID_PATTERN.test(input.challengeId) ||
    input.opaqueKeyId !== RECOVERY_OPAQUE_KEY_ID ||
    !(input.registrationRecord instanceof Uint8Array) ||
    input.registrationRecord.byteLength < 1 ||
    input.registrationRecord.byteLength > MAX_RECORD_BYTES
  ) return { ok: false };

  return db.$transaction(async (tx) => {
    const candidates = await tx.$queryRaw<Array<{ userId: string; recoveryId: string }>>`
      SELECT "userId", "recoveryId"
      FROM "OpaqueRecoveryRegistrationChallenge"
      WHERE "id" = ${input.challengeId}::uuid
    `;
    const candidate = candidates[0];
    if (!candidate || !RECOVERY_ID_PATTERN.test(candidate.recoveryId)) return { ok: false };
    const { userId, recoveryId } = candidate;

    const users = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE
    `;
    if (users.length !== 1) return { ok: false };

    const credentials = await tx.$queryRaw<Array<{
      authScheme: string;
      credentialVersion: number;
      hasOpaqueRecord: boolean;
      hasOpaqueKeyId: boolean;
    }>>`
      SELECT "authScheme", "credentialVersion",
        ("opaqueRecord" IS NOT NULL) AS "hasOpaqueRecord",
        ("opaqueKeyId" IS NOT NULL) AS "hasOpaqueKeyId"
      FROM "UserCredential" WHERE "userId" = ${userId}::uuid FOR UPDATE
    `;
    if (credentials.length !== 1) return { ok: false };
    const credential = credentials[0];
    if (!credential) return { ok: false };

    // Legacy password-reset links must not survive an OPAQUE credential recovery.
    await tx.$queryRaw`SELECT "id" FROM "PasswordResetToken" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`;
    if (credential.authScheme !== "OPAQUE" || !credential.hasOpaqueRecord || !credential.hasOpaqueKeyId) {
      return { ok: false };
    }

    const recoveries = await tx.$queryRaw<Array<{
      status: string;
      credentialVersion: number;
      hasFactorVerification: boolean;
      isUnexpired: boolean;
    }>>`
      SELECT "status", "credentialVersion",
        ("factorVerifiedAt" IS NOT NULL) AS "hasFactorVerification",
        ("expiresAt" > clock_timestamp()) AS "isUnexpired"
      FROM "OpaqueAccountRecovery"
      WHERE "id" = ${recoveryId}::uuid AND "userId" = ${userId}::uuid
      FOR UPDATE
    `;
    if (recoveries.length !== 1) return { ok: false };
    const recovery = recoveries[0];
    if (!recovery) return { ok: false };
    if (
      recovery.status !== "FACTOR_VERIFIED" ||
      recovery.hasFactorVerification !== true ||
      recovery.credentialVersion !== credential.credentialVersion ||
      recovery.isUnexpired !== true
    ) return { ok: false };

    const challenges = await tx.$queryRaw<Array<{
      credentialVersion: number;
      isUnexpired: boolean;
    }>>`
      SELECT "credentialVersion", ("expiresAt" > clock_timestamp()) AS "isUnexpired"
      FROM "OpaqueRecoveryRegistrationChallenge"
      WHERE "id" = ${input.challengeId}::uuid
        AND "userId" = ${userId}::uuid
        AND "recoveryId" = ${recoveryId}::uuid
        AND "consumedAt" IS NULL
      FOR UPDATE
    `;
    const challenge = challenges[0];
    if (
      !challenge ||
      challenge.credentialVersion !== credential.credentialVersion ||
      challenge.isUnexpired !== true
    ) return { ok: false };

    // Lock dependent authorization and revocation rows in a deterministic order before mutation.
    await tx.$queryRaw`
      SELECT token."id"
      FROM "OpaqueAccountRecoveryToken" token
      JOIN "OpaqueAccountRecovery" recovery ON recovery."id" = token."recoveryId"
      WHERE recovery."userId" = ${userId}::uuid
      ORDER BY token."id"
      FOR UPDATE OF token
    `;
    await tx.$queryRaw`SELECT "id" FROM "OpaqueRecoveryCode" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`;
    // Device revocation locks device -> session -> enrollment challenge ->
    // channel -> recovery challenge. Acquire the same dependent rows in order
    // before mutation so recovery completion and device revocation cannot deadlock.
    await tx.$queryRaw`SELECT "id" FROM "AuthDevice" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "AuthSession" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "DeviceEnrollmentChallenge" WHERE "userId" = ${userId}::uuid AND "status" = 'PENDING' ORDER BY "id" FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "SecureChannel" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "RecoveryChallenge" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "OpaqueLoginState" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "OpaqueRegistrationChallenge" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "OpaqueRecoveryRegistrationChallenge" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`;

    const clockRows = await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS "now"`;
    const now = clockRows[0]?.now;
    if (!now) throw new Error("Unable to read PostgreSQL clock");

    const updatedCredential = await tx.userCredential.updateMany({
      where: {
        userId,
        authScheme: "OPAQUE",
        credentialVersion: credential.credentialVersion,
        opaqueRecord: { not: null },
        opaqueKeyId: { not: null },
      },
      data: {
        opaqueRecord: Buffer.from(input.registrationRecord),
        opaqueKeyId: input.opaqueKeyId,
        credentialVersion: { increment: 1 },
      },
    });
    if (updatedCredential.count !== 1) throw new Error("OPAQUE_RECOVERY_CREDENTIAL_RACE");

    const completed = await tx.opaqueAccountRecovery.updateMany({
      where: {
        id: recoveryId,
        userId,
        status: "FACTOR_VERIFIED",
        credentialVersion: credential.credentialVersion,
        expiresAt: { gt: now },
      },
      data: { status: "COMPLETED", completedAt: now },
    });
    if (completed.count !== 1) throw new Error("OPAQUE_RECOVERY_STATE_RACE");

    await tx.opaqueRecoveryRegistrationChallenge.updateMany({
      where: { userId, consumedAt: null },
      data: { consumedAt: now },
    });
    await tx.opaqueAccountRecovery.updateMany({
      where: {
        userId,
        id: { not: recoveryId },
        status: { in: ["PENDING_EMAIL", "EMAIL_VERIFIED", "FACTOR_VERIFIED", "CREDENTIAL_PREPARED"] },
      },
      data: { status: "REVOKED", revokedAt: now },
    });
    await tx.opaqueRecoveryCode.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.passwordResetToken.deleteMany({ where: { userId } });
    await tx.$executeRaw`
      UPDATE "OpaqueAccountRecoveryToken" token
      SET "consumedAt" = ${now}
      FROM "OpaqueAccountRecovery" recovery
      WHERE token."recoveryId" = recovery."id"
        AND recovery."userId" = ${userId}::uuid
        AND token."consumedAt" IS NULL
    `;
    const revokedSessions = await tx.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    });
    const revokedEnrollmentChallenges = await tx.deviceEnrollmentChallenge.updateMany({
      where: { userId, status: "PENDING" },
      data: { status: "REVOKED" },
    });
    const revokedChannels = await tx.secureChannel.updateMany({
      where: { userId, revokedAt: null },
      data: { status: "REVOKED", revokedAt: now },
    });
    const revokedDevices = await tx.authDevice.updateMany({
      where: { userId, status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: now },
    });
    const revokedChallenges = await tx.recoveryChallenge.updateMany({
      where: { userId, status: "PENDING" },
      data: { status: "REVOKED" },
    });
    await tx.opaqueLoginState.updateMany({
      where: { userId, consumedAt: null },
      data: { consumedAt: now },
    });
    await tx.opaqueRegistrationChallenge.updateMany({
      where: { userId, consumedAt: null },
      data: { consumedAt: now },
    });

    await tx.authAuditEvent.create({
      data: {
        userId,
        eventType: "OPAQUE_ACCOUNT_RECOVERY_COMPLETED",
        result: "SUCCESS",
        metadata: {
          recoveryId,
          credentialVersion: credential.credentialVersion + 1,
          sessionsRevoked: revokedSessions.count,
          channelsRevoked: revokedChannels.count,
          devicesRevoked: revokedDevices.count,
          enrollmentChallengesRevoked: revokedEnrollmentChallenges.count,
          challengesRevoked: revokedChallenges.count,
        },
      },
    });

    return { ok: true, userId, credentialVersion: credential.credentialVersion + 1 };
  }, { isolationLevel: "ReadCommitted" });
}
