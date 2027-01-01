import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { opaqueLoginState, user, userCredential } from "@/lib/db/schema";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import type { WrappedKey } from "./key-provider";
import { getKeyProvider } from "./key-provider-factory";

const MAX_STATE_BYTES = 16 * 1024;
const DEFAULT_TTL_MS = 5 * 60 * 1000;

const wrappedKeySchema = z.object({
  version: z.literal(1),
  algorithm: z.literal("A256GCM"),
  keyId: z.string().min(1).max(80),
  nonce: z.string().regex(/^[A-Za-z0-9_-]{16}$/),
  ciphertext: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  tag: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
}).strict();

function aad(id: string, userId: string) {
  return Buffer.from(`carve-time:opaque-login-state:v1:${id}:${userId}`, "utf8");
}

/**
 * Stores serverLoginState encrypted at rest with a fresh DEK wrapped by the
 * active KEK. The row is short-lived and bound to one user and one random ID.
 */
export async function persistOpaqueLoginState(
  db: Database | DatabaseTransaction,
  input: { userId: string; expectedCredentialVersion: number; expectedOpaqueKeyId: string; serverLoginState: string; ttlMs?: number; operationKey?: string },
): Promise<{ id: string; expiresAt: Date }> {
  const stateBytes = Buffer.from(input.serverLoginState, "utf8");
  if (stateBytes.length === 0 || stateBytes.length > MAX_STATE_BYTES ||
      stateBytes.toString("utf8") !== input.serverLoginState) {
    stateBytes.fill(0);
    throw new Error("OPAQUE server login state has an invalid size or encoding");
  }
  if (!Number.isSafeInteger(input.expectedCredentialVersion) ||
      input.expectedCredentialVersion < 0 ||
      input.expectedOpaqueKeyId !== "opaque-ristretto255-v1") {
    stateBytes.fill(0);
    throw new Error("OPAQUE login state credential binding is invalid");
  }
  const ttlMs = input.ttlMs ?? DEFAULT_TTL_MS;
  if (!Number.isSafeInteger(ttlMs) || ttlMs < 10_000 || ttlMs > 10 * 60 * 1000) {
    stateBytes.fill(0);
    throw new Error("OPAQUE login state TTL must be between 10 seconds and 10 minutes");
  }
  const id = randomUUID();
  const dek = randomBytes(32);
  const nonce = randomBytes(12);
  const context = `opaque-login-state:v1:${id}:${input.userId}`;
  try {
    const provider = await getKeyProvider();
    const wrappedDek = await provider.wrapDek(dek, context);
    const cipher = createCipheriv("aes-256-gcm", dek, nonce);
    cipher.setAAD(aad(id, input.userId));
    const encrypted = Buffer.concat([cipher.update(stateBytes), cipher.final()]);
    const authTag = cipher.getAuthTag();
    try {
      const expiresAt = await db.transaction(async (tx) => {
        const lockedUsers = await tx.select({ id: user.id }).from(user)
          .where(eq(user.id, input.userId)).for("update");
        if (lockedUsers.length !== 1) throw new Error("OPAQUE login account is unavailable");

        const credentials = await tx.select({
          authScheme: userCredential.authScheme,
          credentialVersion: userCredential.credentialVersion,
          opaqueKeyId: userCredential.opaqueKeyId,
          hasOpaqueRecord: sql<boolean>`${userCredential.opaqueRecord} IS NOT NULL`,
        }).from(userCredential)
          .where(eq(userCredential.userId, input.userId)).for("update");
        const credential = credentials[0];
        if (!credential || credentials.length !== 1 ||
            credential.authScheme !== "OPAQUE" ||
            credential.credentialVersion !== input.expectedCredentialVersion ||
            credential.opaqueKeyId !== input.expectedOpaqueKeyId ||
            !credential.hasOpaqueRecord) {
          throw new Error("OPAQUE_CREDENTIAL_CHANGED");
        }

        const clockRows = await tx.execute<{ expiresAt: Date | string }>(
          sql`SELECT clock_timestamp() + (${ttlMs} * INTERVAL '1 millisecond') AS "expiresAt"`,
        );
        const rawExpiry = clockRows.rows[0]?.expiresAt;
        if (!rawExpiry) throw new Error("Unable to calculate OPAQUE login state expiry");
        const expiresAt = rawExpiry instanceof Date ? rawExpiry : new Date(rawExpiry);
        if (!Number.isFinite(expiresAt.getTime())) throw new Error("Invalid OPAQUE login state expiry");

        await tx.delete(opaqueLoginState).where(and(
          eq(opaqueLoginState.userId, input.userId),
          sql`(
            ${opaqueLoginState.consumedAt} IS NULL
            OR ${opaqueLoginState.expiresAt} <= clock_timestamp()
            OR (
              ${opaqueLoginState.consumedAt} IS NOT NULL
              AND ${opaqueLoginState.createdAt} < clock_timestamp() - INTERVAL '24 hours'
            )
          )`,
        ));
        await tx.insert(opaqueLoginState).values({
          id, userId: input.userId, wrappedDek, nonce, ciphertext: encrypted, authTag, expiresAt,
        });
        await tx.insert(authAuditEvent).values({
          id: randomUUID(), userId: input.userId, eventType: "OPAQUE_LOGIN_CHALLENGE_ISSUED", result: "SUCCESS",
          metadata: buildAuthAuditMetadata("OPAQUE_LOGIN_CHALLENGE_ISSUED", {
            credentialVersion: input.expectedCredentialVersion,
            ...(input.operationKey ? { operationKey: input.operationKey } : {}),
          }),
        });
        return expiresAt;
      });
      return { id, expiresAt };
    } finally {
      encrypted.fill(0);
      authTag.fill(0);
    }
  } finally {
    stateBytes.fill(0);
    dek.fill(0);
    nonce.fill(0);
  }
}
/** 
 * Atomically claims the state before decrypting it. A concurrent or replayed
 * finish request receives null; failed decryption still leaves it consumed.
 * The supplied transaction is reused so callers can compose proof consumption
 * with another state change atomically.
 */
export async function consumeOpaqueLoginState(
  database: Database | DatabaseTransaction,
  input: { id: string; userId: string },
): Promise<string | null> {
  const executor = database as Pick<DatabaseTransaction, "update" | "select" | "execute">;
  const claimed = await executor.update(opaqueLoginState).set({
    consumedAt: sql.raw("clock_timestamp()"),
  }).where(and(
    eq(opaqueLoginState.id, input.id),
    eq(opaqueLoginState.userId, input.userId),
    isNull(opaqueLoginState.consumedAt),
    gt(opaqueLoginState.expiresAt, sql.raw("clock_timestamp()")),
  )).returning({ id: opaqueLoginState.id });
  if (claimed.length !== 1) return null;

  const rows = await executor.select({
    id: opaqueLoginState.id,
    userId: opaqueLoginState.userId,
    wrappedDek: opaqueLoginState.wrappedDek,
    nonce: opaqueLoginState.nonce,
    ciphertext: opaqueLoginState.ciphertext,
    authTag: opaqueLoginState.authTag,
    expiresAt: opaqueLoginState.expiresAt,
  }).from(opaqueLoginState).where(eq(opaqueLoginState.id, input.id)).limit(1);
  const row = rows[0];
  if (!row) return null;

  try {
    const clockRows = await executor.execute<{ now: Date | string }>(sql.raw('SELECT clock_timestamp() AS "now"'));
    const rawNow = clockRows.rows[0]?.now;
    if (!rawNow) throw new Error("Unable to read PostgreSQL clock");
    const databaseNow = rawNow instanceof Date ? rawNow : new Date(rawNow);
    if (!Number.isFinite(databaseNow.getTime())) throw new Error("PostgreSQL returned an invalid clock timestamp");
    if (row.userId !== input.userId || row.expiresAt.getTime() <= databaseNow.getTime()) return null;

    const parsedEnvelope = wrappedKeySchema.safeParse(row.wrappedDek);
    if (!parsedEnvelope.success || row.nonce.length !== 12 || row.authTag.length !== 16 ||
        row.ciphertext.length === 0 || row.ciphertext.length > MAX_STATE_BYTES) {
      throw new Error("Stored OPAQUE login state envelope is invalid");
    }

    const wrappedDek = parsedEnvelope.data as WrappedKey;
    const context = `opaque-login-state:v1:${row.id}:${row.userId}`;
    const provider = await getKeyProvider();
    const dek = await provider.unwrapDek(wrappedDek, context);
    try {
      if (dek.length !== 32) throw new Error("Unwrapped OPAQUE login-state DEK has an invalid length");
      const decipher = createDecipheriv("aes-256-gcm", dek, row.nonce);
      decipher.setAAD(aad(row.id, row.userId));
      decipher.setAuthTag(row.authTag);
      let partial: Buffer | undefined;
      let final: Buffer | undefined;
      try {
        partial = decipher.update(row.ciphertext);
        final = decipher.final();
        const plaintext = Buffer.concat([partial, final]);
        try {
          const state = plaintext.toString("utf8");
          if (!state || Buffer.from(state, "utf8").compare(plaintext) !== 0) {
            throw new Error("Stored OPAQUE login state is not valid UTF-8");
          }
          return state;
        } finally {
          plaintext.fill(0);
        }
      } finally {
        partial?.fill(0);
        final?.fill(0);
      }
    } finally {
      dek.fill(0);
    }
  } finally {
    row.nonce.fill(0);
    row.ciphertext.fill(0);
    row.authTag.fill(0);
  }
}
