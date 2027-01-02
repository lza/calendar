import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

const CHALLENGE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RECOVERY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RECOVERY_OPAQUE_KEY_ID = "opaque-ristretto255-v1";
const MAX_RECORD_BYTES = 16 * 1024;

export type CompleteOpaqueAccountRecoveryResult =
  | { ok: true; userId: string; credentialVersion: number }
  | { ok: false };

export async function completeOpaqueAccountRecovery(
  db: Database | DatabaseTransaction,
  input: { challengeId: string; registrationRecord: Uint8Array; opaqueKeyId: string; operationKey?: string },
): Promise<CompleteOpaqueAccountRecoveryResult> {
  if (
    !CHALLENGE_ID_PATTERN.test(input.challengeId) ||
    input.opaqueKeyId !== RECOVERY_OPAQUE_KEY_ID ||
    !(input.registrationRecord instanceof Uint8Array) ||
    input.registrationRecord.byteLength < 1 ||
    input.registrationRecord.byteLength > MAX_RECORD_BYTES
  ) return { ok: false };

  return db.transaction(async (tx) => {
    const candidateResult = await tx.execute<{ userId: string; recoveryId: string }>(sql`
      SELECT "userId", "recoveryId"
      FROM "OpaqueRecoveryRegistrationChallenge"
      WHERE "id" = ${input.challengeId}::uuid
    `);
    const candidate = candidateResult.rows[0];
    if (!candidate || !RECOVERY_ID_PATTERN.test(candidate.recoveryId)) return { ok: false };
    const { userId, recoveryId } = candidate;

    const users = await tx.execute<{ id: string }>(sql`
      SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE
    `);
    if (users.rows.length !== 1) return { ok: false };

    const credentials = await tx.execute<{
      authScheme: string;
      credentialVersion: number;
      hasOpaqueRecord: boolean;
      hasOpaqueKeyId: boolean;
    }>(sql`
      SELECT "authScheme", "credentialVersion",
        ("opaqueRecord" IS NOT NULL) AS "hasOpaqueRecord",
        ("opaqueKeyId" IS NOT NULL) AS "hasOpaqueKeyId"
      FROM "UserCredential" WHERE "userId" = ${userId}::uuid FOR UPDATE
    `);
    const credential = credentials.rows[0];
    if (credentials.rows.length !== 1 || !credential) return { ok: false };

    // Legacy password-reset links must not survive an OPAQUE credential recovery.
    await tx.execute(sql`
      SELECT "id" FROM "PasswordResetToken"
      WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE
    `);
    if (credential.authScheme !== "OPAQUE" || !credential.hasOpaqueRecord || !credential.hasOpaqueKeyId) {
      return { ok: false };
    }

    const recoveries = await tx.execute<{
      status: string;
      credentialVersion: number;
      hasFactorVerification: boolean;
      isUnexpired: boolean;
    }>(sql`
      SELECT "status", "credentialVersion",
        ("factorVerifiedAt" IS NOT NULL) AS "hasFactorVerification",
        ("expiresAt" > clock_timestamp()) AS "isUnexpired"
      FROM "OpaqueAccountRecovery"
      WHERE "id" = ${recoveryId}::uuid AND "userId" = ${userId}::uuid
      FOR UPDATE
    `);
    const recovery = recoveries.rows[0];
    if (recoveries.rows.length !== 1 || !recovery) return { ok: false };
    if (
      recovery.status !== "FACTOR_VERIFIED" ||
      recovery.hasFactorVerification !== true ||
      recovery.credentialVersion !== credential.credentialVersion ||
      recovery.isUnexpired !== true
    ) return { ok: false };

    const challenges = await tx.execute<{
      credentialVersion: number;
      isUnexpired: boolean;
    }>(sql`
      SELECT "credentialVersion", ("expiresAt" > clock_timestamp()) AS "isUnexpired"
      FROM "OpaqueRecoveryRegistrationChallenge"
      WHERE "id" = ${input.challengeId}::uuid
        AND "userId" = ${userId}::uuid
        AND "recoveryId" = ${recoveryId}::uuid
        AND "consumedAt" IS NULL
      FOR UPDATE
    `);
    const challenge = challenges.rows[0];
    if (
      !challenge ||
      challenge.credentialVersion !== credential.credentialVersion ||
      challenge.isUnexpired !== true
    ) return { ok: false };

    // Lock dependent authorization and revocation rows in a deterministic order before mutation.
    await tx.execute(sql`
      SELECT token."id"
      FROM "OpaqueAccountRecoveryToken" token
      JOIN "OpaqueAccountRecovery" recovery ON recovery."id" = token."recoveryId"
      WHERE recovery."userId" = ${userId}::uuid
      ORDER BY token."id"
      FOR UPDATE OF token
    `);
    await tx.execute(sql`SELECT "id" FROM "OpaqueRecoveryCode" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`);
    // Device revocation locks device -> session -> enrollment challenge ->
    // channel -> recovery challenge. Acquire the same dependent rows in order
    // before mutation so recovery completion and device revocation cannot deadlock.
    await tx.execute(sql`SELECT "id" FROM "AuthDevice" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`);
    await tx.execute(sql`SELECT "id" FROM "AuthSession" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`);
    await tx.execute(sql`SELECT "id" FROM "DeviceEnrollmentChallenge" WHERE "userId" = ${userId}::uuid AND "status" = 'PENDING' ORDER BY "id" FOR UPDATE`);
    await tx.execute(sql`SELECT "id" FROM "SecureChannel" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`);
    await tx.execute(sql`SELECT "id" FROM "RecoveryChallenge" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`);
    await tx.execute(sql`SELECT "id" FROM "OpaqueLoginState" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`);
    await tx.execute(sql`SELECT "id" FROM "OpaqueRegistrationChallenge" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`);
    await tx.execute(sql`SELECT "id" FROM "OpaqueRecoveryRegistrationChallenge" WHERE "userId" = ${userId}::uuid ORDER BY "id" FOR UPDATE`);

    const clockRows = await tx.execute<{ now: Date | string }>(sql`SELECT clock_timestamp() AS "now"`);
    const clockValue = clockRows.rows[0]?.now;
    const now = clockValue instanceof Date ? clockValue : clockValue ? new Date(clockValue) : null;
    if (!now || !Number.isFinite(now.getTime())) throw new Error("Unable to read PostgreSQL clock");

    const updatedCredential = await tx.execute<{ userId: string }>(sql`
      UPDATE "UserCredential"
      SET "opaqueRecord" = ${Buffer.from(input.registrationRecord)},
          "opaqueKeyId" = ${input.opaqueKeyId},
          "credentialVersion" = "credentialVersion" + 1
      WHERE "userId" = ${userId}::uuid
        AND "authScheme" = 'OPAQUE'
        AND "credentialVersion" = ${credential.credentialVersion}
        AND "opaqueRecord" IS NOT NULL
        AND "opaqueKeyId" IS NOT NULL
      RETURNING "userId"
    `);
    if (updatedCredential.rows.length !== 1) throw new Error("OPAQUE_RECOVERY_CREDENTIAL_RACE");

    const completed = await tx.execute<{ id: string }>(sql`
      UPDATE "OpaqueAccountRecovery"
      SET "status" = 'COMPLETED', "completedAt" = ${now}, "updatedAt" = ${now}
      WHERE "id" = ${recoveryId}::uuid
        AND "userId" = ${userId}::uuid
        AND "status" = 'FACTOR_VERIFIED'
        AND "credentialVersion" = ${credential.credentialVersion}
        AND "expiresAt" > ${now}
      RETURNING "id"
    `);
    if (completed.rows.length !== 1) throw new Error("OPAQUE_RECOVERY_STATE_RACE");

    await tx.execute(sql`
      UPDATE "OpaqueRecoveryRegistrationChallenge"
      SET "consumedAt" = ${now}
      WHERE "userId" = ${userId}::uuid AND "consumedAt" IS NULL
    `);
    await tx.execute(sql`
      UPDATE "OpaqueAccountRecovery"
      SET "status" = 'REVOKED', "revokedAt" = ${now}, "updatedAt" = ${now}
      WHERE "userId" = ${userId}::uuid
        AND "id" <> ${recoveryId}::uuid
        AND "status" IN ('PENDING_EMAIL', 'EMAIL_VERIFIED', 'FACTOR_VERIFIED', 'CREDENTIAL_PREPARED')
    `);
    await tx.execute(sql`
      UPDATE "OpaqueRecoveryCode" SET "revokedAt" = ${now}
      WHERE "userId" = ${userId}::uuid AND "revokedAt" IS NULL
    `);
    await tx.execute(sql`DELETE FROM "PasswordResetToken" WHERE "userId" = ${userId}::uuid`);
    await tx.execute(sql`
      UPDATE "OpaqueAccountRecoveryToken" token
      SET "consumedAt" = ${now}
      FROM "OpaqueAccountRecovery" recovery
      WHERE token."recoveryId" = recovery."id"
        AND recovery."userId" = ${userId}::uuid
        AND token."consumedAt" IS NULL
    `);

    const revokedSessions = await tx.execute<{ id: string }>(sql`
      UPDATE "AuthSession" SET "revokedAt" = ${now}
      WHERE "userId" = ${userId}::uuid AND "revokedAt" IS NULL
      RETURNING "id"
    `);
    const revokedEnrollmentChallenges = await tx.execute<{ id: string }>(sql`
      UPDATE "DeviceEnrollmentChallenge" SET "status" = 'REVOKED'
      WHERE "userId" = ${userId}::uuid AND "status" = 'PENDING'
      RETURNING "id"
    `);
    const revokedChannels = await tx.execute<{ id: string }>(sql`
      UPDATE "SecureChannel" SET "status" = 'REVOKED', "revokedAt" = ${now}
      WHERE "userId" = ${userId}::uuid AND "revokedAt" IS NULL
      RETURNING "id"
    `);
    const revokedDevices = await tx.execute<{ id: string }>(sql`
      UPDATE "AuthDevice" SET "status" = 'REVOKED', "revokedAt" = ${now}
      WHERE "userId" = ${userId}::uuid AND "status" = 'ACTIVE'
      RETURNING "id"
    `);
    const revokedChallenges = await tx.execute<{ id: string }>(sql`
      UPDATE "RecoveryChallenge" SET "status" = 'REVOKED'
      WHERE "userId" = ${userId}::uuid AND "status" = 'PENDING'
      RETURNING "id"
    `);
    await tx.execute(sql`
      UPDATE "OpaqueLoginState" SET "consumedAt" = ${now}
      WHERE "userId" = ${userId}::uuid AND "consumedAt" IS NULL
    `);
    await tx.execute(sql`
      UPDATE "OpaqueRegistrationChallenge" SET "consumedAt" = ${now}
      WHERE "userId" = ${userId}::uuid AND "consumedAt" IS NULL
    `);

    const metadata = JSON.stringify(buildAuthAuditMetadata("OPAQUE_ACCOUNT_RECOVERY_COMPLETED", {
      recoveryId,
      credentialVersion: credential.credentialVersion + 1,
      sessionsRevoked: revokedSessions.rows.length,
      channelsRevoked: revokedChannels.rows.length,
      devicesRevoked: revokedDevices.rows.length,
      enrollmentChallengesRevoked: revokedEnrollmentChallenges.rows.length,
      challengesRevoked: revokedChallenges.rows.length,
      ...(input.operationKey ? { operationKey: input.operationKey } : {}),
    }));
    await tx.execute(sql`
      INSERT INTO "AuthAuditEvent" ("id", "userId", "eventType", "result", "metadata")
      VALUES (${randomUUID()}::uuid, ${userId}::uuid, 'OPAQUE_ACCOUNT_RECOVERY_COMPLETED', 'SUCCESS', ${metadata}::jsonb)
    `);

    return { ok: true, userId, credentialVersion: credential.credentialVersion + 1 };
  }, { isolationLevel: "read committed" });
}
