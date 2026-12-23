import type { PrismaClient } from "../../app/generated/prisma/client";

type ReservePasswordResetInput = {
  userId: string;
  tokenHash: string;
  expiresAt?: Date;
  expiresInMs?: number;
  cooldownMs?: number;
};

const MAX_RESET_LIFETIME_MS = 24 * 60 * 60_000;
const MAX_COOLDOWN_MS = 24 * 60 * 60_000;

/**
 * Atomically reserves the per-account password-reset cooldown and creates
 * the token. PostgreSQL arbitrates concurrent reservations through a
 * conditional UPDATE of the user's cooldown timestamp.
 *
 * Only a SHA-256 token digest may enter persistence. Expiry and cooldown
 * arithmetic use PostgreSQL's clock, not an application host clock.
 */
export async function reservePasswordResetToken(
  db: PrismaClient,
  input: ReservePasswordResetInput,
): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(input.tokenHash)) {
    throw new Error("Invalid password reset token digest");
  }

  const cooldownMs = input.cooldownMs ?? 60_000;
  if (!Number.isSafeInteger(cooldownMs) || cooldownMs < 1 || cooldownMs > MAX_COOLDOWN_MS) {
    throw new Error("Invalid password reset cooldown");
  }

  if (input.expiresInMs !== undefined &&
      (!Number.isSafeInteger(input.expiresInMs) || input.expiresInMs < 1 || input.expiresInMs > MAX_RESET_LIFETIME_MS)) {
    throw new Error("Invalid password reset token lifetime");
  }
  if (input.expiresInMs === undefined) {
    if (!(input.expiresAt instanceof Date) || !Number.isFinite(input.expiresAt.getTime())) {
      throw new Error("Password reset token expiry is required");
    }
  }

  try {
    return await db.$transaction(async (tx) => {
      // A concurrent UPDATE to this user row waits, then PostgreSQL rechecks
      // this WHERE predicate against the latest committed row version.
      // Therefore only one transaction can claim a given cooldown window.
      const reserved = await tx.$queryRaw<Array<{ id: string }>>`
        UPDATE "User"
        SET "passwordResetRequestedAt" = clock_timestamp()
        WHERE "id" = ${input.userId}::uuid
          AND (
            "passwordResetRequestedAt" IS NULL
            OR "passwordResetRequestedAt" <=
              clock_timestamp() - (${cooldownMs} * INTERVAL '1 millisecond')
          )
        RETURNING "id"
      `;
      if (reserved.length !== 1) return false;

      // The User UPDATE above owns the same row lock as credential transitions.
      // Recheck the scheme after acquiring it so a stale forgot-password read
      // cannot issue a legacy token after OPAQUE enrollment/recovery commits.
      const credential = await tx.userCredential.findUnique({
        where: { userId: input.userId },
        select: { authScheme: true },
      });
      if (credential && credential.authScheme !== "LEGACY_SCRYPT") {
        throw new Error("PASSWORD_RESET_UNSUPPORTED_SCHEME");
      }

      // Replacing a token and creating its successor are one transaction:
      // a failed insert rolls back both the cooldown claim and prior-token deletion.
      await tx.passwordResetToken.deleteMany({ where: { userId: input.userId } });
      const clockRows = await tx.$queryRaw<Array<{ now: Date }>>`
        SELECT clock_timestamp() AS "now"
      `;
      const databaseNow = clockRows[0]?.now;
      if (!databaseNow) throw new Error("Unable to read PostgreSQL clock");
      const expiresAt = input.expiresInMs === undefined
        ? input.expiresAt!
        : (await tx.$queryRaw<Array<{ expiresAt: Date }>>`
            SELECT clock_timestamp() + (${input.expiresInMs} * INTERVAL '1 millisecond') AS "expiresAt"
          `)[0]?.expiresAt;
      if (!expiresAt || expiresAt.getTime() <= databaseNow.getTime()) {
        throw new Error("Password reset token expiry must be in the future");
      }

      await tx.passwordResetToken.create({
        data: {
          userId: input.userId,
          tokenHash: input.tokenHash,
          expiresAt,
        },
      });
      return true;
    }, {
      isolationLevel: "ReadCommitted",
    });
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
  db: PrismaClient,
  input: { userId: string; tokenHash: string },
): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(input.tokenHash)) {
    throw new Error("Invalid password reset token digest");
  }

  return db.$transaction(async (tx) => {
    const users = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `;
    if (users.length !== 1) return false;

    const deleted = await tx.$queryRaw<Array<{ id: string }>>`
      DELETE FROM "PasswordResetToken"
      WHERE "userId" = ${input.userId}::uuid
        AND "tokenHash" = ${input.tokenHash}
      RETURNING "id"
    `;
    return deleted.length === 1;
  }, { isolationLevel: "ReadCommitted" });
}
