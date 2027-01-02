import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { opaqueAccountRecovery, opaqueRecoveryCode, user, userCredential } from "@/lib/db/schema";
import { hashOpaqueRecoveryCode } from "./opaque-recovery-code";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

export type ConsumeOpaqueRecoveryCodeInput = {
  userId: string;
  recoveryId: string;
  credentialVersion: number;
  code: string;
  operationKey?: string;
};
export type OpaqueRecoveryCodeDiagnostics = { rejectionReason?: string };

export async function consumeOpaqueRecoveryCode(
  database: Database | DatabaseTransaction,
  input: ConsumeOpaqueRecoveryCodeInput,
  diagnostics?: OpaqueRecoveryCodeDiagnostics,
): Promise<boolean> {
  const reject = (reason: string): false => {
    if (diagnostics) diagnostics.rejectionReason = reason;
    return false;
  };
  if (!Number.isSafeInteger(input.credentialVersion) || input.credentialVersion < 0 ||
      typeof input.userId !== "string" || typeof input.recoveryId !== "string") return reject("invalid-input");

  let codeHash: string;
  try { codeHash = hashOpaqueRecoveryCode(input.code); }
  catch { return reject("invalid-recovery-code-format"); }

  return database.transaction(async (tx) => {
    const users = await tx.select({ id: user.id }).from(user)
      .where(eq(user.id, input.userId)).for("update").limit(1);
    if (users.length !== 1) return reject("user-row-not-found");

    const credentials = await tx.select({
      authScheme: userCredential.authScheme,
      credentialVersion: userCredential.credentialVersion,
      opaqueRecord: userCredential.opaqueRecord,
      opaqueKeyId: userCredential.opaqueKeyId,
    }).from(userCredential).where(eq(userCredential.userId, input.userId)).for("update").limit(2);
    const credential = credentials[0];
    if (!credential || credentials.length !== 1 || credential.authScheme !== "OPAQUE" ||
        credential.credentialVersion !== input.credentialVersion ||
        !credential.opaqueRecord || !credential.opaqueKeyId) return reject("opaque-credential-precondition-failed");

    const recoveries = await tx.select({
      id: opaqueAccountRecovery.id,
      status: opaqueAccountRecovery.status,
      credentialVersion: opaqueAccountRecovery.credentialVersion,
      expiresAt: opaqueAccountRecovery.expiresAt,
    }).from(opaqueAccountRecovery).where(and(
      eq(opaqueAccountRecovery.id, input.recoveryId),
      eq(opaqueAccountRecovery.userId, input.userId),
    )).for("update").limit(2);
    const recovery = recoveries[0];
    if (!recovery || recoveries.length !== 1) return reject("recovery-row-not-found");
    if (recovery.status !== "EMAIL_VERIFIED") return reject("recovery-status-mismatch");
    if (recovery.credentialVersion !== input.credentialVersion) return reject("recovery-credential-version-mismatch");

    const codes = await tx.select({ id: opaqueRecoveryCode.id }).from(opaqueRecoveryCode).where(and(
      eq(opaqueRecoveryCode.userId, input.userId),
      eq(opaqueRecoveryCode.credentialVersion, input.credentialVersion),
      eq(opaqueRecoveryCode.codeHash, codeHash),
      isNull(opaqueRecoveryCode.consumedAt),
      isNull(opaqueRecoveryCode.revokedAt),
    )).for("update").limit(2);
    const codeRow = codes[0];
    if (!codeRow || codes.length !== 1) return reject("recovery-code-not-found-or-unavailable");

    const clock = await tx.execute<{ now: Date | string; valid: boolean }>(sql`
      SELECT clock_timestamp() AS "now",
        (${recovery.expiresAt} > clock_timestamp()) AS "valid"
    `);
    const rawNow = clock.rows[0]?.now;
    if (!rawNow) throw new Error("Unable to read PostgreSQL clock");
    const now = rawNow instanceof Date ? rawNow : new Date(rawNow);
    if (!Number.isFinite(now.getTime())) throw new Error("PostgreSQL returned an invalid clock timestamp");
    if (clock.rows[0]?.valid !== true) return reject("recovery-expired");

    const consumed = await tx.update(opaqueRecoveryCode).set({
      consumedAt: now,
      consumedByRecoveryId: input.recoveryId,
    }).where(and(
      eq(opaqueRecoveryCode.id, codeRow.id),
      eq(opaqueRecoveryCode.userId, input.userId),
      eq(opaqueRecoveryCode.credentialVersion, input.credentialVersion),
      isNull(opaqueRecoveryCode.consumedAt),
      isNull(opaqueRecoveryCode.revokedAt),
    )).returning({ id: opaqueRecoveryCode.id });
    if (consumed.length !== 1) return reject("recovery-code-consume-race");

    const advanced = await tx.update(opaqueAccountRecovery).set({
      status: "FACTOR_VERIFIED",
      factorVerifiedAt: now,
    }).where(and(
      eq(opaqueAccountRecovery.id, input.recoveryId),
      eq(opaqueAccountRecovery.userId, input.userId),
      eq(opaqueAccountRecovery.credentialVersion, input.credentialVersion),
      eq(opaqueAccountRecovery.status, "EMAIL_VERIFIED"),
      sql`${opaqueAccountRecovery.expiresAt} > ${now}`,
    )).returning({ id: opaqueAccountRecovery.id });
    if (advanced.length !== 1) throw new Error("OPAQUE recovery transaction state changed unexpectedly");

    await tx.insert(authAuditEvent).values({
      id: randomUUID(),
      userId: input.userId,
      eventType: "OPAQUE_RECOVERY_CODE_CONSUMED",
      result: "SUCCESS",
      metadata: buildAuthAuditMetadata("OPAQUE_RECOVERY_CODE_CONSUMED", { credentialVersion: input.credentialVersion, recoveryId: input.recoveryId, ...(input.operationKey ? { operationKey: input.operationKey } : {}) }),
    });
    return true;
  }, { isolationLevel: "read committed" });
}

const RECOVERY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function consumeOpaqueRecoveryCodeForTransaction(
  database: Database | DatabaseTransaction,
  input: { recoveryId: string; code: string; operationKey?: string },
  diagnostics?: OpaqueRecoveryCodeDiagnostics,
): Promise<boolean> {
  if (typeof input.recoveryId !== "string" || !RECOVERY_ID_PATTERN.test(input.recoveryId)) {
    if (diagnostics) diagnostics.rejectionReason = "invalid-recovery-id";
    return false;
  }
  const rows = await database.select({
    userId: opaqueAccountRecovery.userId,
    credentialVersion: opaqueAccountRecovery.credentialVersion,
  }).from(opaqueAccountRecovery).where(eq(opaqueAccountRecovery.id, input.recoveryId)).limit(1);
  const recovery = rows[0];
  if (!recovery) {
    if (diagnostics) diagnostics.rejectionReason = "recovery-lookup-not-found";
    return false;
  }
  return consumeOpaqueRecoveryCode(database, {
    userId: recovery.userId,
    recoveryId: input.recoveryId,
    credentialVersion: recovery.credentialVersion,
    code: input.code,
    ...(input.operationKey ? { operationKey: input.operationKey } : {}),
  }, diagnostics);
}
