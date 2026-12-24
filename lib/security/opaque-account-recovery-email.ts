import { createHash, randomBytes } from "node:crypto";
import type { PrismaClient } from "@/app/generated/prisma/client";

const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

function hashToken(token: string): string {
  return createHash("sha256").update("carve-time:opaque-account-recovery-email:v1:", "utf8").update(token, "ascii").digest("hex");
}

export type StartOpaqueAccountRecoveryResult = {
  recoveryId: string;
  email: string;
  token: string;
  credentialVersion: number;
};

/**
 * Starts a short-lived recovery transaction for an existing OPAQUE credential.
 * The caller is responsible for rate limiting and SMTP budget reservation.
 * The returned bearer token is display/send-once; only its digest is stored.
 */
export async function startOpaqueAccountRecovery(
  db: PrismaClient,
  input: { userId: string; lifetimeMs?: number },
): Promise<StartOpaqueAccountRecoveryResult | null> {
  const lifetimeMs = input.lifetimeMs ?? 30 * 60_000;
  if (!Number.isSafeInteger(lifetimeMs) || lifetimeMs < 60_000 || lifetimeMs > 60 * 60_000) {
    throw new Error("Invalid OPAQUE recovery email token lifetime");
  }

  const token = randomBytes(TOKEN_BYTES).toString("hex");
  const tokenHash = hashToken(token);

  return db.$transaction(async (tx) => {
    // All credential-changing flows use the same lock order:
    // User -> UserCredential -> recovery transaction -> token.
    const users = await tx.$queryRaw<Array<{ id: string; email: string | null }>>`
      SELECT "id", "email"
      FROM "User"
      WHERE "id" = ${input.userId}::uuid
      FOR UPDATE
    `;
    const user = users[0];
    if (!user?.email) return null;

    const credentials = await tx.$queryRaw<Array<{
      authScheme: string;
      credentialVersion: number;
      hasOpaqueRecord: boolean;
      hasOpaqueKeyId: boolean;
    }>>`
      SELECT "authScheme", "credentialVersion",
             ("opaqueRecord" IS NOT NULL) AS "hasOpaqueRecord",
             ("opaqueKeyId" IS NOT NULL) AS "hasOpaqueKeyId"
      FROM "UserCredential"
      WHERE "userId" = ${input.userId}::uuid
      FOR UPDATE
    `;
    const credential = credentials[0];
    if (!credential ||
      credentials.length !== 1 ||
      credential.authScheme !== "OPAQUE" ||
      !credential.hasOpaqueRecord ||
      !credential.hasOpaqueKeyId
    ) return null;

    // A new request invalidates any older in-progress recovery transaction,
    // but never changes the current credential or existing Sessions.
    await tx.$executeRaw`
      UPDATE "OpaqueAccountRecovery"
      SET "status" = 'REVOKED'::"OpaqueAccountRecoveryStatus",
          "revokedAt" = clock_timestamp(),
          "updatedAt" = clock_timestamp()
      WHERE "userId" = ${input.userId}::uuid
        AND "status" IN (
          'PENDING_EMAIL'::"OpaqueAccountRecoveryStatus",
          'EMAIL_VERIFIED'::"OpaqueAccountRecoveryStatus",
          'FACTOR_VERIFIED'::"OpaqueAccountRecoveryStatus",
          'CREDENTIAL_PREPARED'::"OpaqueAccountRecoveryStatus"
        )
    `;

    const generatedRows = await tx.$queryRaw<Array<{ recoveryId: string; expiresAt: Date }>>`
      SELECT gen_random_uuid()::text AS "recoveryId",
             clock_timestamp() + (${lifetimeMs} * INTERVAL '1 millisecond') AS "expiresAt"
    `;
    const generated = generatedRows[0];
    if (!generated) throw new Error("Unable to generate OPAQUE recovery transaction metadata");
    const { recoveryId, expiresAt } = generated;
    await tx.opaqueAccountRecovery.create({
      data: {
        id: recoveryId,
        userId: input.userId,
        credentialVersion: credential.credentialVersion,
        status: "PENDING_EMAIL",
        expiresAt,
      },
    });
    await tx.opaqueAccountRecoveryToken.create({
      data: {
        recoveryId,
        tokenHash,
        expiresAt,
      },
    });
    await tx.authAuditEvent.create({
      data: {
        userId: input.userId,
        eventType: "OPAQUE_ACCOUNT_RECOVERY_STARTED",
        result: "SUCCESS",
        metadata: {
          recoveryId,
          credentialVersion: credential.credentialVersion,
        },
      },
    });

    return {
      recoveryId,
      email: user.email,
      token,
      credentialVersion: credential.credentialVersion,
    };
  }, { isolationLevel: "ReadCommitted" });
}

export type ConfirmOpaqueAccountRecoveryEmailResult = {
  recoveryId: string;
  userId: string;
  credentialVersion: number;
};

/**
 * Confirms possession of the mailbox for one recovery transaction.
 * The email token is consumed once and never creates an application Session.
 */
export async function confirmOpaqueAccountRecoveryEmail(
  db: PrismaClient,
  token: string,
): Promise<ConfirmOpaqueAccountRecoveryEmailResult | null> {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return null;
  const tokenHash = hashToken(token);

  // Resolve the lock owner without taking a lock; then acquire locks in the
  // global User -> UserCredential -> Recovery -> Token order and revalidate.
  const candidates = await db.$queryRaw<Array<{ userId: string; recoveryId: string }>>`
    SELECT r."userId", r."id" AS "recoveryId"
    FROM "OpaqueAccountRecoveryToken" t
    JOIN "OpaqueAccountRecovery" r ON r."id" = t."recoveryId"
    WHERE t."tokenHash" = ${tokenHash}
  `;
  const candidate = candidates[0];
  if (!candidate) return null;

  return db.$transaction(async (tx) => {
    const users = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User"
      WHERE "id" = ${candidate.userId}::uuid
      FOR UPDATE
    `;
    if (users.length !== 1) return null;

    const credentials = await tx.$queryRaw<Array<{ authScheme: string; credentialVersion: number; hasOpaqueRecord: boolean; hasOpaqueKeyId: boolean }>>`
      SELECT "authScheme", "credentialVersion",
             ("opaqueRecord" IS NOT NULL) AS "hasOpaqueRecord",
             ("opaqueKeyId" IS NOT NULL) AS "hasOpaqueKeyId"
      FROM "UserCredential"
      WHERE "userId" = ${candidate.userId}::uuid
      FOR UPDATE
    `;
    const credential = credentials[0];
    if (!credential ||
      credentials.length !== 1 ||
      credential.authScheme !== "OPAQUE" ||
      !credential.hasOpaqueRecord ||
      !credential.hasOpaqueKeyId
    ) return null;

    const recoveries = await tx.$queryRaw<Array<{ id: string; status: string; credentialVersion: number; expiresAt: Date }>>`
      SELECT "id", "status", "credentialVersion", "expiresAt"
      FROM "OpaqueAccountRecovery"
      WHERE "id" = ${candidate.recoveryId}::uuid
        AND "userId" = ${candidate.userId}::uuid
      FOR UPDATE
    `;
    const recovery = recoveries[0];
    if (!recovery ||
      recoveries.length !== 1 ||
      recovery.status !== "PENDING_EMAIL" ||
      recovery.credentialVersion !== credential.credentialVersion
    ) return null;

    const tokens = await tx.$queryRaw<Array<{ id: string; consumedAt: Date | null; expiresAt: Date }>>`
      SELECT "id", "consumedAt", "expiresAt"
      FROM "OpaqueAccountRecoveryToken"
      WHERE "recoveryId" = ${candidate.recoveryId}::uuid
        AND "tokenHash" = ${tokenHash}
      FOR UPDATE
    `;
    const storedToken = tokens[0];
    if (!storedToken || storedToken.consumedAt !== null) return null;

    const clockRows = await tx.$queryRaw<Array<{ now: Date; valid: boolean }>>`
      SELECT clock_timestamp() AS "now",
             (${recovery.expiresAt} > clock_timestamp()
               AND ${storedToken.expiresAt} > clock_timestamp()) AS "valid"
    `;
    const clock = clockRows[0];
    if (!clock || !clock.valid) return null;
    const { now } = clock;

    const consumed = await tx.opaqueAccountRecoveryToken.updateMany({
      where: { id: storedToken.id, tokenHash, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) return null;

    const advanced = await tx.opaqueAccountRecovery.updateMany({
      where: {
        id: candidate.recoveryId,
        userId: candidate.userId,
        status: "PENDING_EMAIL",
        credentialVersion: credential.credentialVersion,
        expiresAt: { gt: now },
      },
      data: { status: "EMAIL_VERIFIED", emailVerifiedAt: now },
    });
    if (advanced.count !== 1) throw new Error("OPAQUE recovery email state changed unexpectedly");

    await tx.authAuditEvent.create({
      data: {
        userId: candidate.userId,
        eventType: "OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED",
        result: "SUCCESS",
        metadata: {
          recoveryId: candidate.recoveryId,
          credentialVersion: credential.credentialVersion,
        },
      },
    });

    return {
      recoveryId: candidate.recoveryId,
      userId: candidate.userId,
      credentialVersion: credential.credentialVersion,
    };
  }, { isolationLevel: "ReadCommitted" });
}
