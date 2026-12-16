import type { PrismaClient } from "../../app/generated/prisma/client";

type ReservePasswordResetInput = {
  userId: string;
  tokenHash: string;
  expiresAt?: Date;
  expiresInMs?: number;
  cooldownMs?: number;
};

/**
 * Atomically reserves the per-account password-reset cooldown and creates
 * the token. PostgreSQL arbitrates concurrent reservations through a
 * conditional UPDATE of the user's cooldown timestamp.
 */
export async function reservePasswordResetToken(
  db: PrismaClient,
  input: ReservePasswordResetInput,
): Promise<boolean> {
  const cooldownMs = input.cooldownMs ?? 60_000;
  if (input.expiresInMs !== undefined &&
      (!Number.isSafeInteger(input.expiresInMs) || input.expiresInMs < 1 || input.expiresInMs > 24 * 60 * 60_000)) {
    throw new Error("Invalid password reset token lifetime");
  }
  if (input.expiresInMs === undefined && !input.expiresAt) {
    throw new Error("Password reset token expiry is required");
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

    await tx.passwordResetToken.deleteMany({ where: { userId: input.userId } });
    const expiresAt = input.expiresInMs === undefined
      ? input.expiresAt!
      : (await tx.$queryRaw<Array<{ expiresAt: Date }>>\`
          SELECT clock_timestamp() + (${input.expiresInMs} * INTERVAL '1 millisecond') AS "expiresAt"
        \`)[0].expiresAt;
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
