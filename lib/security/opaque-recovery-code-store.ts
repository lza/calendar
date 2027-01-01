import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { opaqueRecoveryCode, user, userCredential } from "@/lib/db/schema";
import { buildAuthAuditMetadata } from "./auth-audit-metadata";
import {
  generateOpaqueRecoveryCodeSet,
  hashOpaqueRecoveryCode,
} from "./opaque-recovery-code";

export type OpaqueRecoveryCodeAuthorization = {
  userId: string;
  credentialVersion: number;
};

/**
 * The caller must verify and consume a fresh, single-use OPAQUE proof using
 * this transaction. A long-lived application Session is not sufficient.
 */
export type ConsumeFreshOpaqueRecoveryAuthorization = (
  tx: DatabaseTransaction,
  authorization: OpaqueRecoveryCodeAuthorization,
) => Promise<boolean>;

export type ReplaceOpaqueRecoveryCodeSetInput = {
  userId: string;
  credentialVersion: number;
  mode: "INITIAL" | "ROTATE";
  operationKey?: string;
  actor?: { sessionId: string; deviceId: string | null };
};

export type ReplaceOpaqueRecoveryCodeSetResult = {
  codes: string[];
  credentialVersion: number;
};

/**
 * Creates or rotates ten one-time recovery codes. Fresh OPAQUE proof
 * consumption and code replacement share one Drizzle transaction.
 */
export async function replaceOpaqueRecoveryCodeSet(
  database: Database | DatabaseTransaction,
  input: ReplaceOpaqueRecoveryCodeSetInput,
  consumeFreshAuthorization: ConsumeFreshOpaqueRecoveryAuthorization,
): Promise<ReplaceOpaqueRecoveryCodeSetResult | null> {
  if (!Number.isSafeInteger(input.credentialVersion) || input.credentialVersion < 0) {
    throw new Error("OPAQUE credential version is invalid");
  }

  const generatedCodes = { value: null as string[] | null };
  try {
    const result = await database.transaction(async (tx) => {
      const users = await tx.select({ id: user.id })
        .from(user).where(eq(user.id, input.userId)).for("update").limit(1);
      if (users.length !== 1) return null;

      const credentials = await tx.select({
        id: userCredential.id,
        authScheme: userCredential.authScheme,
        credentialVersion: userCredential.credentialVersion,
        opaqueRecord: userCredential.opaqueRecord,
        opaqueKeyId: userCredential.opaqueKeyId,
      }).from(userCredential)
        .where(eq(userCredential.userId, input.userId)).for("update").limit(2);
      const credential = credentials[0];
      if (!credential || credentials.length !== 1 ||
          credential.authScheme !== "OPAQUE" ||
          credential.credentialVersion !== input.credentialVersion ||
          !credential.opaqueRecord || !credential.opaqueKeyId) return null;

      const existing = await tx.select({ id: opaqueRecoveryCode.id })
        .from(opaqueRecoveryCode)
        .where(and(
          eq(opaqueRecoveryCode.userId, input.userId),
          eq(opaqueRecoveryCode.credentialVersion, input.credentialVersion),
        ));
      if (input.mode === "INITIAL" && existing.length !== 0) return null;
      if (input.mode === "ROTATE" && existing.length === 0) return null;

      const authorized = await consumeFreshAuthorization(tx, {
        userId: input.userId,
        credentialVersion: input.credentialVersion,
      });
      if (!authorized) return null;

      const codes = generateOpaqueRecoveryCodeSet();
      generatedCodes.value = codes;
      const codeHashes = codes.map(hashOpaqueRecoveryCode);
      const clock = await tx.execute<{ now: Date | string }>(sql`SELECT clock_timestamp() AS "now"`);
      const rawNow = clock.rows[0]?.now;
      if (!rawNow) throw new Error("Unable to read PostgreSQL clock");
      const now = rawNow instanceof Date ? rawNow : new Date(rawNow);
      if (!Number.isFinite(now.getTime())) throw new Error("PostgreSQL returned an invalid clock timestamp");

      if (input.mode === "ROTATE") {
        await tx.update(opaqueRecoveryCode).set({ revokedAt: now }).where(and(
          eq(opaqueRecoveryCode.userId, input.userId),
          eq(opaqueRecoveryCode.credentialVersion, input.credentialVersion),
          sql`${opaqueRecoveryCode.consumedAt} IS NULL`,
          sql`${opaqueRecoveryCode.revokedAt} IS NULL`,
        ));
      }

      const inserted = await tx.insert(opaqueRecoveryCode).values(codeHashes.map((codeHash) => ({
        id: randomUUID(),
        userId: input.userId,
        credentialVersion: input.credentialVersion,
        codeHash,
      }))).returning({ id: opaqueRecoveryCode.id });
      if (inserted.length !== 10) throw new Error("OPAQUE recovery code set was not fully persisted");

      await tx.insert(authAuditEvent).values({
        id: randomUUID(),
        userId: input.userId,
        sessionId: input.actor?.sessionId ?? null,
        deviceId: input.actor?.deviceId ?? null,
        eventType: input.mode === "INITIAL" ? "OPAQUE_RECOVERY_CODES_CREATED" : "OPAQUE_RECOVERY_CODES_ROTATED",
        result: "SUCCESS",
        metadata: buildAuthAuditMetadata(
          input.mode === "INITIAL" ? "OPAQUE_RECOVERY_CODES_CREATED" : "OPAQUE_RECOVERY_CODES_ROTATED",
          { credentialVersion: input.credentialVersion, codeCount: inserted.length, ...(input.operationKey ? { operationKey: input.operationKey } : {}) },
        ),
      });

      return { codes, credentialVersion: input.credentialVersion };
    }, { isolationLevel: "read committed" });

    if (!result) generatedCodes.value?.fill("");
    return result;
  } catch (error) {
    generatedCodes.value?.fill("");
    throw error;
  }
}
