import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { randomUUID } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { sql } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { opaqueRegistrationChallenge, user, userCredential } from "@/lib/db/schema";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

const OPAQUE_KEY_ID = "opaque-ristretto255-v1";
const MAX_REGISTRATION_RECORD_BYTES = 16 * 1024;

export type StartOpaqueRegistrationChallengeResult = {
  accountId: string;
  challengeId: string;
};

/**
 * Starts a legacy-account OPAQUE enrollment challenge.
 *
 * The password hash is a snapshot from the pre-transaction password check.
 * User is locked and the snapshot is revalidated before credential/challenge
 * writes, so a concurrent password change or credential transition wins.
 */
export async function startOpaqueRegistrationChallenge(
  database: Database | DatabaseTransaction,
  input: { userId: string; expectedPasswordHash: string; operationKey?: string; actor?: { sessionId: string; deviceId: string | null } },
): Promise<StartOpaqueRegistrationChallengeResult> {
  return database.transaction(async (tx) => {
    const lockedUsers = await tx.execute(sql`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `);
    if (lockedUsers.rows.length !== 1) throw new Error("OPAQUE_ACCOUNT_UNAVAILABLE");

    const accounts = await tx.select({
      id: user.id,
      email: user.email,
      passwordHash: user.passwordHash,
    }).from(user).where(eq(user.id, input.userId)).limit(1);
    const account = accounts[0];
    if (
      !account?.email ||
      !account.passwordHash ||
      account.passwordHash !== input.expectedPasswordHash
    ) throw new Error("OPAQUE_ACCOUNT_UNAVAILABLE");

    await tx.execute(sql`
      SELECT "userId" FROM "UserCredential"
      WHERE "userId" = ${account.id}::uuid
      FOR UPDATE
    `);
    const credentials = await tx.select({
      authScheme: userCredential.authScheme,
      credentialVersion: userCredential.credentialVersion,
      opaqueRecord: userCredential.opaqueRecord,
      opaqueKeyId: userCredential.opaqueKeyId,
    }).from(userCredential).where(eq(userCredential.userId, account.id)).limit(1);
    let credential = credentials[0];
    if (!credential) {
      const nowRows = await tx.execute(sql`SELECT clock_timestamp() AS "now"`);
      const nowValue = (nowRows.rows[0] as { now?: Date | string } | undefined)?.now;
      if (!nowValue) throw new Error("Unable to read PostgreSQL clock");
      const now = nowValue instanceof Date ? nowValue : new Date(nowValue);
      if (!Number.isFinite(now.getTime())) throw new Error("PostgreSQL returned an invalid clock value");
      const inserted = await tx.insert(userCredential).values({
        id: randomUUID(),
        userId: account.id,
        authScheme: "LEGACY_SCRYPT",
        credentialVersion: 0,
        updatedAt: now,
      }).returning({
        authScheme: userCredential.authScheme,
        credentialVersion: userCredential.credentialVersion,
        opaqueRecord: userCredential.opaqueRecord,
        opaqueKeyId: userCredential.opaqueKeyId,
      });
      credential = inserted[0];
    }
    if (!credential || credential.authScheme !== "LEGACY_SCRYPT") {
      throw new Error("OPAQUE_SCHEME_UNAVAILABLE");
    }
    if (credential.opaqueRecord !== null || credential.opaqueKeyId !== null) {
      throw new Error("OPAQUE_ALREADY_REGISTERED");
    }

    await tx.delete(opaqueRegistrationChallenge).where(and(
      eq(opaqueRegistrationChallenge.userId, account.id),
      isNull(opaqueRegistrationChallenge.consumedAt),
    ));
    const clockRows = await tx.execute(sql`SELECT clock_timestamp() AS "now"`);
    const now = (clockRows.rows[0] as { now?: Date | string } | undefined)?.now;
    if (!now) throw new Error("Unable to read PostgreSQL clock");
    const nowDate = now instanceof Date ? now : new Date(now);
    if (!Number.isFinite(nowDate.getTime())) throw new Error("PostgreSQL returned an invalid clock value");

    const challengeId = randomUUID();
    await tx.insert(opaqueRegistrationChallenge).values({
      id: challengeId,
      userId: account.id,
      credentialVersion: credential.credentialVersion,
      expiresAt: new Date(nowDate.getTime() + 5 * 60 * 1000),
    });
    await tx.insert(authAuditEvent).values({
      id: randomUUID(), userId: account.id, sessionId: input.actor?.sessionId ?? null, deviceId: input.actor?.deviceId ?? null, eventType: "OPAQUE_REGISTRATION_STARTED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("OPAQUE_REGISTRATION_STARTED", {
        credentialVersion: credential.credentialVersion,
        ...(input.operationKey ? { operationKey: input.operationKey } : {}),
      }),
    });
    return { accountId: account.id, challengeId };
  }, { isolationLevel: "read committed" });
}

/**
 * Consumes one owner-bound registration challenge and stores the prototype
 * record in the same transaction. A failed credential check rolls back the
 * challenge claim, and a concurrent/replayed finish cannot win twice.
 */
export async function finishOpaqueRegistrationChallenge(
  database: Database | DatabaseTransaction,
  input: { userId: string; challengeId: string; registrationRecord: Buffer; operationKey?: string; actor?: { sessionId: string; deviceId: string | null } },
): Promise<void> {
  if (
    !Buffer.isBuffer(input.registrationRecord) ||
    input.registrationRecord.length < 1 ||
    input.registrationRecord.length > MAX_REGISTRATION_RECORD_BYTES
  ) throw new Error("OPAQUE_REGISTRATION_RECORD_INVALID");

  await database.transaction(async (tx) => {
    const lockedUsers = await tx.execute(sql`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `);
    if (lockedUsers.rows.length !== 1) throw new Error("OPAQUE_CHALLENGE_INVALID");

    const challenges = await tx.update(opaqueRegistrationChallenge)
      .set({ consumedAt: sql`clock_timestamp()` })
      .where(and(
        eq(opaqueRegistrationChallenge.id, input.challengeId),
        eq(opaqueRegistrationChallenge.userId, input.userId),
        isNull(opaqueRegistrationChallenge.consumedAt),
        gt(opaqueRegistrationChallenge.expiresAt, sql`clock_timestamp()`),
      ))
      .returning({ credentialVersion: opaqueRegistrationChallenge.credentialVersion });
    const challenge = challenges[0];
    if (!challenge) throw new Error("OPAQUE_CHALLENGE_INVALID");

    await tx.execute(sql`
      SELECT "userId" FROM "UserCredential"
      WHERE "userId" = ${input.userId}::uuid
      FOR UPDATE
    `);
    const credentials = await tx.select({
      authScheme: userCredential.authScheme,
      credentialVersion: userCredential.credentialVersion,
      opaqueRecord: userCredential.opaqueRecord,
      opaqueKeyId: userCredential.opaqueKeyId,
    }).from(userCredential).where(eq(userCredential.userId, input.userId)).limit(1);
    let credential = credentials[0];
    if (!credential) {
      const nowRows = await tx.execute(sql`SELECT clock_timestamp() AS "now"`);
      const now = (nowRows.rows[0] as { now?: Date } | undefined)?.now;
      if (!now) throw new Error("Unable to read PostgreSQL clock");
      const inserted = await tx.insert(userCredential).values({
        id: randomUUID(),
        userId: input.userId,
        authScheme: "LEGACY_SCRYPT",
        credentialVersion: 0,
        updatedAt: now,
      }).returning({
        authScheme: userCredential.authScheme,
        credentialVersion: userCredential.credentialVersion,
        opaqueRecord: userCredential.opaqueRecord,
        opaqueKeyId: userCredential.opaqueKeyId,
      });
      credential = inserted[0];
    }
    if (
      !credential ||
      credential.authScheme !== "LEGACY_SCRYPT" ||
      credential.credentialVersion !== challenge.credentialVersion
    ) throw new Error("OPAQUE_CREDENTIAL_CHANGED");
    if (credential.opaqueRecord !== null || credential.opaqueKeyId !== null) {
      throw new Error("OPAQUE_ALREADY_REGISTERED");
    }

    const updated = await tx.update(userCredential)
      .set({
        opaqueRecord: Buffer.from(input.registrationRecord),
        opaqueKeyId: OPAQUE_KEY_ID,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(and(
        eq(userCredential.userId, input.userId),
        eq(userCredential.authScheme, "LEGACY_SCRYPT"),
        eq(userCredential.credentialVersion, challenge.credentialVersion),
        isNull(userCredential.opaqueRecord),
        isNull(userCredential.opaqueKeyId),
      ))
      .returning({ userId: userCredential.userId });
    if (updated.length !== 1) throw new Error("OPAQUE_CREDENTIAL_CHANGED");
    await tx.insert(authAuditEvent).values({
      id: randomUUID(), userId: input.userId, sessionId: input.actor?.sessionId ?? null, deviceId: input.actor?.deviceId ?? null, eventType: "OPAQUE_REGISTRATION_COMPLETED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("OPAQUE_REGISTRATION_COMPLETED", {
        credentialVersion: challenge.credentialVersion,
        ...(input.operationKey ? { operationKey: input.operationKey } : {}),
      }),
    });
  }, { isolationLevel: "read committed" });
}
