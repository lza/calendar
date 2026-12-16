import type { PrismaClient } from "../../app/generated/prisma/client";

type ReservePasswordResetInput = {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  cooldownMs?: number;
};

/**
 * Atomically reserves the per-account password-reset cooldown and creates
 * the token. The user row is the serialization point for concurrent requests.
 */
export async function reservePasswordResetToken(
  db: PrismaClient,
  input: ReservePasswordResetInput,
): Promise<boolean> {
  const cooldownMs = input.cooldownMs ?? 60_000;

  return db.$transaction(async (tx) => {
    const users = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "User"
      WHERE "id" = ${input.userId}::uuid
      FOR UPDATE
    `;
    if (users.length !== 1) return false;

    const recentTokens = await tx.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS (
        SELECT 1
        FROM "PasswordResetToken"
        WHERE "userId" = ${input.userId}::uuid
          AND "createdAt" > clock_timestamp() - (${cooldownMs} * INTERVAL '1 millisecond')
      ) AS "exists"
    `;
    if (recentTokens[0]?.exists) return false;

    await tx.passwordResetToken.deleteMany({ where: { userId: input.userId } });
    await tx.passwordResetToken.create({
      data: {
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
      },
    });
    return true;
  }, {
    // The cooldown check must see tokens committed by a transaction that
    // held the same user-row lock immediately before this transaction.
    // Make that visibility guarantee explicit rather than inheriting a
    // deployment-specific PostgreSQL default isolation level.
    isolationLevel: "ReadCommitted",
  });
}
