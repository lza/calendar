import type { PrismaClient } from "@/app/generated/prisma/client";

const RECOVERY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type StartOpaqueRecoveryRegistrationResult =
  | { ok: true; userId: string; challengeId: string; credentialVersion: number }
  | { ok: false };

export async function startOpaqueRecoveryRegistration(
  db: PrismaClient,
  input: { recoveryId: string },
): Promise<StartOpaqueRecoveryRegistrationResult> {
  if (!RECOVERY_ID_PATTERN.test(input.recoveryId)) return { ok: false };

  return db.$transaction(async (tx) => {
    const owners = await tx.$queryRaw<Array<{ userId: string }>>`
      SELECT "userId" FROM "OpaqueAccountRecovery"
      WHERE "id" = ${input.recoveryId}::uuid
    `;
    if (owners.length !== 1) return { ok: false };
    const owner = owners[0];
    if (!owner) return { ok: false };
    const userId = owner.userId;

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
      FROM "UserCredential" WHERE "userId" = ${userId}::uuid
      FOR UPDATE
    `;
    const credential = credentials[0];
    if (!credential ||
      credentials.length !== 1 ||
      credential.authScheme !== "OPAQUE" ||
      !credential.hasOpaqueRecord ||
      !credential.hasOpaqueKeyId
    ) return { ok: false };

    const recoveries = await tx.$queryRaw<Array<{
      id: string;
      status: string;
      credentialVersion: number;
      isUnexpired: boolean;
    }>>`
      SELECT "id", "status", "credentialVersion",
        ("expiresAt" > clock_timestamp()) AS "isUnexpired"
      FROM "OpaqueAccountRecovery"
      WHERE "id" = ${input.recoveryId}::uuid AND "userId" = ${userId}::uuid
      FOR UPDATE
    `;
    const recovery = recoveries[0];
    if (!recovery ||
      recoveries.length !== 1 ||
      recovery.status !== "FACTOR_VERIFIED" ||
      recovery.credentialVersion !== credential.credentialVersion ||
      recovery.isUnexpired !== true
    ) return { ok: false };

    await tx.$queryRaw`
      SELECT "id" FROM "OpaqueRecoveryRegistrationChallenge"
      WHERE "recoveryId" = ${input.recoveryId}::uuid
        AND "consumedAt" IS NULL
      FOR UPDATE
    `;
    const nowRows = await tx.$queryRaw<Array<{ now: Date }>>`
      SELECT clock_timestamp() AS "now"
    `;
    const now = nowRows[0]?.now;
    if (!now) throw new Error("Unable to read PostgreSQL clock");

    await tx.$executeRaw`
      UPDATE "OpaqueRecoveryRegistrationChallenge"
      SET "consumedAt" = ${now}
      WHERE "recoveryId" = ${input.recoveryId}::uuid
        AND "consumedAt" IS NULL
    `;
    const expiryRows = await tx.$queryRaw<Array<{ expiresAt: Date }>>`
      SELECT ${now}::timestamptz + INTERVAL '5 minutes' AS "expiresAt"
    `;
    const expiresAt = expiryRows[0]?.expiresAt;
    if (!expiresAt) throw new Error("Unable to calculate recovery challenge expiry");

    const challenge = await tx.opaqueRecoveryRegistrationChallenge.create({
      data: {
        userId,
        recoveryId: input.recoveryId,
        credentialVersion: credential.credentialVersion,
        expiresAt,
      },
      select: { id: true },
    });

    await tx.authAuditEvent.create({
      data: {
        userId,
        eventType: "OPAQUE_RECOVERY_REGISTRATION_STARTED",
        result: "SUCCESS",
        metadata: {
          recoveryId: input.recoveryId,
          credentialVersion: credential.credentialVersion,
        },
      },
    });

    return {
      ok: true,
      userId,
      challengeId: challenge.id,
      credentialVersion: credential.credentialVersion,
    };
  }, { isolationLevel: "ReadCommitted" });
}
