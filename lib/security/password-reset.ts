import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { passwordResetToken, user, userCredential } from "@/lib/db/schema";

type ReservePasswordResetInput = {
  userId: string;
  tokenHash: string;
  expiresAt?: Date;
  expiresInMs?: number;
  cooldownMs?: number;
};

const MAX_RESET_LIFETIME_MS = 24 * 60 * 60_000;
const MAX_COOLDOWN_MS = 24 * 60 * 60_000;

function asDatabaseDate(value: Date | string | undefined): Date | null {
  if (value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

/**
 * Atomically reserves the per-account password-reset cooldown and creates
 * the token. PostgreSQL arbitrates concurrent reservations through a
 * conditional UPDATE of the user's cooldown timestamp.
 *
 * Only a SHA-256 token digest may enter persistence. Expiry and cooldown
 * arithmetic use PostgreSQL's clock, not an application host clock.
 */
export async function reservePasswordResetToken(
  database: Database | DatabaseTransaction,
  input: ReservePasswordResetInput,
): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(input.tokenHash)) {
    throw new Error("Invalid password reset token digest");
  }

  const cooldownMs = input.cooldownMs ?? 60_000;
  if (!Number.isSafeInteger(cooldownMs) || cooldownMs < 1 || cooldownMs > MAX_COOLDOWN_MS) {
    throw new Error("Invalid password reset cooldown");
  }

  if (
    input.expiresInMs !== undefined &&
    (!Number.isSafeInteger(input.expiresInMs) ||
      input.expiresInMs < 1 ||
      input.expiresInMs > MAX_RESET_LIFETIME_MS)
  ) {
    throw new Error("Invalid password reset token lifetime");
  }
  if (input.expiresInMs === undefined) {
    if (!(input.expiresAt instanceof Date) || !Number.isFinite(input.expiresAt.getTime())) {
      throw new Error("Password reset token expiry is required");
    }
  }

  try {
    return await database.transaction(async (tx) => {
      // A concurrent UPDATE to this user row waits, then PostgreSQL rechecks
      // this WHERE predicate against the latest committed row version.
      const reserved = await tx.execute<{ id: string }>(sql`
        UPDATE "User"
        SET "passwordResetRequestedAt" = clock_timestamp()
        WHERE "id" = ${input.userId}::uuid
          AND (
            "passwordResetRequestedAt" IS NULL
            OR "passwordResetRequestedAt" <=
              clock_timestamp() - (${cooldownMs} * INTERVAL '1 millisecond')
          )
        RETURNING "id"
      `);
      if (reserved.rows.length !== 1) return false;

      // The User UPDATE owns the serialization lock shared with credential
      // transitions. Recheck the scheme after acquiring it.
      const credentials = await tx
        .select({ authScheme: userCredential.authScheme })
        .from(userCredential)
        .where(eq(userCredential.userId, input.userId))
        .limit(1);
      const credential = credentials[0];
      if (credential && credential.authScheme !== "LEGACY_SCRYPT") {
        throw new Error("PASSWORD_RESET_UNSUPPORTED_SCHEME");
      }

      await tx.delete(passwordResetToken).where(eq(passwordResetToken.userId, input.userId));

      const clock = await tx.execute<{ now: Date | string }>(sql`
        SELECT clock_timestamp() AS "now"
      `);
      const databaseNow = asDatabaseDate(clock.rows[0]?.now);
      if (!databaseNow) throw new Error("Unable to read PostgreSQL clock");

      let expiresAt = input.expiresAt ?? null;
      if (input.expiresInMs !== undefined) {
        const expiry = await tx.execute<{ expiresAt: Date | string }>(sql`
          SELECT clock_timestamp() + (${input.expiresInMs} * INTERVAL '1 millisecond') AS "expiresAt"
        `);
        expiresAt = asDatabaseDate(expiry.rows[0]?.expiresAt);
      }
      if (!expiresAt || expiresAt.getTime() <= databaseNow.getTime()) {
        throw new Error("Password reset token expiry must be in the future");
      }

      await tx.insert(passwordResetToken).values({
        id: randomUUID(),
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt,
      });
      return true;
    }, { isolationLevel: "read committed" });
  } catch (error) {
    if (error instanceof Error && error.message === "PASSWORD_RESET_UNSUPPORTED_SCHEME") return false;
    throw error;
  }
}

/**
 * Discard a newly reserved token when the SMTP budget refuses delivery.
 * The owning User row is locked first so cleanup follows the same
 * User -> PasswordResetToken order as reservation and consumption.
 */
export async function discardPasswordResetToken(
  database: Database | DatabaseTransaction,
  input: { userId: string; tokenHash: string },
): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(input.tokenHash)) {
    throw new Error("Invalid password reset token digest");
  }

  return database.transaction(async (tx) => {
    const users = await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, input.userId))
      .for("update");
    if (users.length !== 1) return false;

    const deleted = await tx
      .delete(passwordResetToken)
      .where(and(
        eq(passwordResetToken.userId, input.userId),
        eq(passwordResetToken.tokenHash, input.tokenHash),
      ))
      .returning({ id: passwordResetToken.id });
    return deleted.length === 1;
  }, { isolationLevel: "read committed" });
}
