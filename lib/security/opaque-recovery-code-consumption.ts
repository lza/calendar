import type { PrismaClient } from "@/app/generated/prisma/client";
import { hashOpaqueRecoveryCode } from "./opaque-recovery-code";

export type ConsumeOpaqueRecoveryCodeInput = {
  userId: string;
  recoveryId: string;
  credentialVersion: number;
  code: string;
};

export type OpaqueRecoveryCodeDiagnostics = {
  rejectionReason?: string;
};

/**
 * Verifies and consumes one recovery code for an email-verified recovery
 * transaction. A code is bound to its owner and credential version and can
 * transition the recovery transaction to FACTOR_VERIFIED only once.
 */
export async function consumeOpaqueRecoveryCode(
  db: PrismaClient,
  input: ConsumeOpaqueRecoveryCodeInput,
  diagnostics?: OpaqueRecoveryCodeDiagnostics,
): Promise<boolean> {
  const reject = (reason: string): false => {
    if (diagnostics) diagnostics.rejectionReason = reason;
    return false;
  };
  if (
    !Number.isSafeInteger(input.credentialVersion) ||
    input.credentialVersion < 0 ||
    typeof input.userId !== "string" ||
    typeof input.recoveryId !== "string"
  ) {
    return reject("invalid-input");
  }

  let codeHash: string;
  try {
    codeHash = hashOpaqueRecoveryCode(input.code);
  } catch {
    return reject("invalid-recovery-code-format");
  }

  return db.$transaction(async (tx) => {
    // Keep the global lock order consistent with credential mutations:
    // User -> UserCredential -> OpaqueAccountRecovery -> OpaqueRecoveryCode.
    const users = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "User"
      WHERE "id" = ${input.userId}::uuid
      FOR UPDATE
    `;
    if (users.length !== 1) return reject("user-row-not-found");

    const credentials = await tx.$queryRaw<Array<{
      authScheme: string;
      credentialVersion: number;
      hasOpaqueRecord: boolean;
      hasOpaqueKeyId: boolean;
    }>>`
      SELECT
        "authScheme",
        "credentialVersion",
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
      credential.credentialVersion !== input.credentialVersion ||
      !credential.hasOpaqueRecord ||
      !credential.hasOpaqueKeyId
    ) {
      return reject("opaque-credential-precondition-failed");
    }

    const recoveries = await tx.$queryRaw<Array<{
      id: string;
      status: string;
      credentialVersion: number;
      isUnexpired: boolean;
    }>>`
      SELECT
        "id",
        "status",
        "credentialVersion",
        ("expiresAt" > clock_timestamp()) AS "isUnexpired"
      FROM "OpaqueAccountRecovery"
      WHERE "id" = ${input.recoveryId}::uuid
        AND "userId" = ${input.userId}::uuid
      FOR UPDATE
    `;
    const recovery = recoveries[0];
    if (!recovery) {
      return reject("recovery-row-not-found");
    }
    if (recovery.status !== "EMAIL_VERIFIED") {
      return reject("recovery-status-mismatch");
    }
    if (recovery.credentialVersion !== input.credentialVersion) {
      return reject("recovery-credential-version-mismatch");
    }
    if (recovery.isUnexpired !== true) {
      return reject("recovery-expired");
    }

    const codes = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "OpaqueRecoveryCode"
      WHERE "userId" = ${input.userId}::uuid
        AND "credentialVersion" = ${input.credentialVersion}
        AND "codeHash" = ${codeHash}
        AND "consumedAt" IS NULL
        AND "revokedAt" IS NULL
      FOR UPDATE
    `;
    const codeRow = codes[0];
    if (!codeRow) return reject("recovery-code-not-found-or-unavailable");

    const clockRows = await tx.$queryRaw<Array<{ now: Date }>>`
      SELECT clock_timestamp() AS "now"
    `;
    const now = clockRows[0]?.now;
    if (!now) throw new Error("Unable to read PostgreSQL clock");
    const consumed = await tx.opaqueRecoveryCode.updateMany({
      where: {
        id: codeRow.id,
        userId: input.userId,
        credentialVersion: input.credentialVersion,
        consumedAt: null,
        revokedAt: null,
      },
      data: {
        consumedAt: now,
        consumedByRecoveryId: input.recoveryId,
      },
    });
    if (consumed.count !== 1) return reject("recovery-code-consume-race");

    const advanced = await tx.opaqueAccountRecovery.updateMany({
      where: {
        id: input.recoveryId,
        userId: input.userId,
        credentialVersion: input.credentialVersion,
        status: "EMAIL_VERIFIED",
        expiresAt: { gt: now },
      },
      data: {
        status: "FACTOR_VERIFIED",
        factorVerifiedAt: now,
      },
    });
    if (advanced.count !== 1) {
      throw new Error("OPAQUE recovery transaction state changed unexpectedly");
    }

    await tx.authAuditEvent.create({
      data: {
        userId: input.userId,
        eventType: "OPAQUE_RECOVERY_CODE_CONSUMED",
        result: "SUCCESS",
        metadata: {
          credentialVersion: input.credentialVersion,
          recoveryId: input.recoveryId,
        },
      },
    });

    return true;
  }, { isolationLevel: "ReadCommitted" });
}


const RECOVERY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Resolves the owner and credential version from the recovery transaction.
 * Neither value is accepted from the HTTP client; the consuming service then
 * revalidates both under its normal row-lock sequence.
 */
export async function consumeOpaqueRecoveryCodeForTransaction(
  db: PrismaClient,
  input: { recoveryId: string; code: string },
  diagnostics?: OpaqueRecoveryCodeDiagnostics,
): Promise<boolean> {
  if (typeof input.recoveryId !== "string" || !RECOVERY_ID_PATTERN.test(input.recoveryId)) {
    if (diagnostics) diagnostics.rejectionReason = "invalid-recovery-id";
    return false;
  }

  const rows = await db.$queryRaw<Array<{ userId: string; credentialVersion: number }>>`
    SELECT "userId", "credentialVersion"
    FROM "OpaqueAccountRecovery"
    WHERE "id" = ${input.recoveryId}::uuid
  `;
  const recovery = rows[0];
  if (!recovery) {
    if (diagnostics) diagnostics.rejectionReason = "recovery-lookup-not-found";
    return false;
  }

  return consumeOpaqueRecoveryCode(db, {
    userId: recovery.userId,
    recoveryId: input.recoveryId,
    credentialVersion: recovery.credentialVersion,
    code: input.code,
  }, diagnostics);
}
