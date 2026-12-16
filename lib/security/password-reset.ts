import type { PrismaClient } from "../../app/generated/prisma/client";

type ReservePasswordResetInput = {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  cooldownMs?: number;
};

/**
 * Atomically reserves the per-account password-reset cooldown and creates
 * the token. A transaction-scoped advisory lock serializes reservations for
 * the same user across application instances.
 */
export async function reservePasswordResetToken(
  db: PrismaClient,
  input: ReservePasswordResetInput,
): Promise<boolean> {
  const cooldownMs = input.cooldownMs ?? 60_000;

  return db.$transaction(async (tx) => {
    // Evaluate the volatile lock function directly in the SELECT expression.
    // IS NULL converts its PostgreSQL void result to a Prisma-safe boolean;
    // the boolean value itself is intentionally unused.
    // Hash collisions can only serialize unrelated users, never bypass cooldown.
    await tx.$queryRaw<Array<{ locked: boolean }>>`
      SELECT pg_advisory_xact_lock(
        hashtextextended('password-reset:' || ${input.userId}, 0)
      ) IS NULL AS "locked"
    `;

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
    isolationLevel: "ReadCommitted",
  });
}
