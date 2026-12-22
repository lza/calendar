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

  return db.$transaction(async (tx) => {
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

    // Replacing a token and creating its successor are one transaction:
    // a failed insert rolls back both the cooldown claim and prior-token deletion.
    await tx.passwordResetToken.deleteMany({ where: { userId: input.userId } });
    const expiryRows = input.expiresInMs === undefined
      ? await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS "now"`
      : await tx.$queryRaw<Array<{ expiresAt: Date }>>`
          SELECT clock_timestamp() + (${input.expiresInMs} * INTERVAL '1 millisecond') AS "expiresAt"
        `;
    const expiresAt = input.expiresInMs === undefined
      ? input.expiresAt!
      : (expiryRows[0] as { expiresAt: Date } | undefined)?.expiresAt;
    if (!expiresAt || expiresAt.getTime() <=
      (input.expiresInMs === undefined
        ? (expiryRows[0] as { now: Date } | undefined)?.now.getTime() ?? Number.POSITIVE_INFINITY
        : 0)) {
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
}
