import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";
import { opaqueAccountRecovery, opaqueAccountRecoveryToken, user, userCredential } from "@/lib/db/schema";

const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[0-9a-f]{64}$/;
const ACTIVE_RECOVERY_STATUSES = ["PENDING_EMAIL", "EMAIL_VERIFIED", "FACTOR_VERIFIED", "CREDENTIAL_PREPARED"] as const;

function hashToken(token: string): string {
  return createHash("sha256").update("carve-time:opaque-account-recovery-email:v1:", "utf8").update(token, "ascii").digest("hex");
}
export type StartOpaqueAccountRecoveryResult = {
  recoveryId: string; email: string; token: string; credentialVersion: number;
};
export async function startOpaqueAccountRecovery(
  db: Database | DatabaseTransaction,
  input: { userId: string; lifetimeMs?: number; operationKey?: string },
): Promise<StartOpaqueAccountRecoveryResult | null> {
  const lifetimeMs = input.lifetimeMs ?? 30 * 60_000;
  if (!Number.isSafeInteger(lifetimeMs) || lifetimeMs < 60_000 || lifetimeMs > 60 * 60_000) {
    throw new Error("Invalid OPAQUE recovery email token lifetime");
  }
  const token = randomBytes(TOKEN_BYTES).toString("hex");
  const tokenHash = hashToken(token);
  return db.transaction(async (tx) => {
    const users = await tx.select({ id: user.id, email: user.email }).from(user)
      .where(eq(user.id, input.userId)).for("update");
    const owner = users[0];
    if (!owner?.email) return null;

    const credentials = await tx.select({
      authScheme: userCredential.authScheme,
      credentialVersion: userCredential.credentialVersion,
      hasOpaqueRecord: sql<boolean>`${userCredential.opaqueRecord} IS NOT NULL`,
      hasOpaqueKeyId: sql<boolean>`${userCredential.opaqueKeyId} IS NOT NULL`,
    }).from(userCredential).where(eq(userCredential.userId, input.userId)).for("update");
    const credential = credentials[0];
    if (!credential || credentials.length !== 1 || credential.authScheme !== "OPAQUE" ||
        !credential.hasOpaqueRecord || !credential.hasOpaqueKeyId) return null;

    await tx.update(opaqueAccountRecovery).set({
      status: "REVOKED",
      revokedAt: sql`clock_timestamp()`,
      updatedAt: sql`clock_timestamp()`,
    }).where(and(
      eq(opaqueAccountRecovery.userId, input.userId),
      inArray(opaqueAccountRecovery.status, [...ACTIVE_RECOVERY_STATUSES]),
    ));

    const recoveryId = randomUUID();
    const clockRows = await tx.execute<{ now: Date | string; expiresAt: Date | string }>(
      sql`SELECT clock_timestamp() AS "now",
        clock_timestamp() + (${lifetimeMs} * INTERVAL '1 millisecond') AS "expiresAt"`,
    );
    const clock = clockRows.rows[0];
    if (!clock) throw new Error("Unable to generate OPAQUE recovery transaction metadata");
    const asDate = (value: Date | string) => value instanceof Date ? value : new Date(value);
    const now = asDate(clock.now);
    const expiresAt = asDate(clock.expiresAt);
    if (!Number.isFinite(now.getTime()) || !Number.isFinite(expiresAt.getTime())) {
      throw new Error("Invalid PostgreSQL OPAQUE recovery timestamp");
    }
    await tx.insert(opaqueAccountRecovery).values({
      id: recoveryId, userId: input.userId,
      credentialVersion: credential.credentialVersion,
      status: "PENDING_EMAIL", expiresAt, updatedAt: now,
    });
    await tx.insert(opaqueAccountRecoveryToken).values({
      id: randomUUID(), recoveryId, tokenHash, expiresAt,
    });
    await tx.insert(authAuditEvent).values({
      id: randomUUID(), userId: input.userId,
      eventType: "OPAQUE_ACCOUNT_RECOVERY_STARTED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("OPAQUE_ACCOUNT_RECOVERY_STARTED", { recoveryId, credentialVersion: credential.credentialVersion, ...(input.operationKey ? { operationKey: input.operationKey } : {}) }),
    });
    return { recoveryId, email: owner.email, token, credentialVersion: credential.credentialVersion };
  });
}
export type ConfirmOpaqueAccountRecoveryEmailResult = {
  recoveryId: string; userId: string; credentialVersion: number;
};
export async function confirmOpaqueAccountRecoveryEmail(
  db: Database | DatabaseTransaction,
  token: string,
  operationKey?: string,
): Promise<ConfirmOpaqueAccountRecoveryEmailResult | null> {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return null;
  const tokenHash = hashToken(token);
  const candidates = await db.select({
    userId: opaqueAccountRecovery.userId,
    recoveryId: opaqueAccountRecovery.id,
  }).from(opaqueAccountRecoveryToken)
    .innerJoin(opaqueAccountRecovery, eq(opaqueAccountRecoveryToken.recoveryId, opaqueAccountRecovery.id))
    .where(eq(opaqueAccountRecoveryToken.tokenHash, tokenHash)).limit(1);
  const candidate = candidates[0];
  if (!candidate) return null;

  return db.transaction(async (tx) => {
    const users = await tx.select({ id: user.id }).from(user)
      .where(eq(user.id, candidate.userId)).for("update");
    if (users.length !== 1) return null;
    const credentials = await tx.select({
      authScheme: userCredential.authScheme,
      credentialVersion: userCredential.credentialVersion,
      hasOpaqueRecord: sql<boolean>`${userCredential.opaqueRecord} IS NOT NULL`,
      hasOpaqueKeyId: sql<boolean>`${userCredential.opaqueKeyId} IS NOT NULL`,
    }).from(userCredential).where(eq(userCredential.userId, candidate.userId)).for("update");
    const credential = credentials[0];
    if (!credential || credentials.length !== 1 || credential.authScheme !== "OPAQUE" ||
        !credential.hasOpaqueRecord || !credential.hasOpaqueKeyId) return null;

    const recoveries = await tx.select({
      id: opaqueAccountRecovery.id,
      status: opaqueAccountRecovery.status,
      credentialVersion: opaqueAccountRecovery.credentialVersion,
      expiresAt: opaqueAccountRecovery.expiresAt,
    }).from(opaqueAccountRecovery).where(and(
      eq(opaqueAccountRecovery.id, candidate.recoveryId),
      eq(opaqueAccountRecovery.userId, candidate.userId),
    )).for("update");
    const recovery = recoveries[0];
    if (!recovery || recoveries.length !== 1 || recovery.status !== "PENDING_EMAIL" ||
        recovery.credentialVersion !== credential.credentialVersion) return null;

    const tokens = await tx.select({
      id: opaqueAccountRecoveryToken.id,
      consumedAt: opaqueAccountRecoveryToken.consumedAt,
      expiresAt: opaqueAccountRecoveryToken.expiresAt,
    }).from(opaqueAccountRecoveryToken).where(and(
      eq(opaqueAccountRecoveryToken.recoveryId, candidate.recoveryId),
      eq(opaqueAccountRecoveryToken.tokenHash, tokenHash),
    )).for("update");
    const storedToken = tokens[0];
    if (!storedToken || storedToken.consumedAt !== null) return null;

    const clockRows = await tx.execute<{ now: Date | string; valid: boolean }>(sql`
      SELECT clock_timestamp() AS "now",
        (${recovery.expiresAt} > clock_timestamp()
          AND ${storedToken.expiresAt} > clock_timestamp()) AS "valid"`);
    const clock = clockRows.rows[0];
    if (!clock?.valid) return null;
    const now = clock.now instanceof Date ? clock.now : new Date(clock.now);
    if (!Number.isFinite(now.getTime())) throw new Error("Invalid PostgreSQL recovery confirmation timestamp");

    const consumed = await tx.update(opaqueAccountRecoveryToken).set({ consumedAt: sql`clock_timestamp()` })
      .where(and(
        eq(opaqueAccountRecoveryToken.id, storedToken.id),
        eq(opaqueAccountRecoveryToken.tokenHash, tokenHash),
        isNull(opaqueAccountRecoveryToken.consumedAt),
        sql`${opaqueAccountRecoveryToken.expiresAt} > clock_timestamp()`,
      )).returning({ id: opaqueAccountRecoveryToken.id });
    if (consumed.length !== 1) return null;

    const advanced = await tx.update(opaqueAccountRecovery).set({
      status: "EMAIL_VERIFIED",
      emailVerifiedAt: sql`clock_timestamp()`,
      updatedAt: sql`clock_timestamp()`,
    }).where(and(
      eq(opaqueAccountRecovery.id, candidate.recoveryId),
      eq(opaqueAccountRecovery.userId, candidate.userId),
      eq(opaqueAccountRecovery.status, "PENDING_EMAIL"),
      eq(opaqueAccountRecovery.credentialVersion, credential.credentialVersion),
      sql`${opaqueAccountRecovery.expiresAt} > clock_timestamp()`,
    )).returning({ id: opaqueAccountRecovery.id });
    if (advanced.length !== 1) throw new Error("OPAQUE recovery email state changed unexpectedly");

    await tx.insert(authAuditEvent).values({
      id: randomUUID(), userId: candidate.userId,
      eventType: "OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED", { recoveryId: candidate.recoveryId, credentialVersion: credential.credentialVersion, ...(operationKey ? { operationKey } : {}) }),
    });
    return { recoveryId: candidate.recoveryId, userId: candidate.userId, credentialVersion: credential.credentialVersion };
  });
}
