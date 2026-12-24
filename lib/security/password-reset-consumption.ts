import type { Prisma, PrismaClient } from "@/app/generated/prisma/client";
import { revokeUserAuthSessions } from "@/lib/security/auth-persistence";

export type ConsumePasswordResetTokenResult =
  | "APPLIED"
  | "UNSUPPORTED_SCHEME"
  | "INVALID";

type ConsumePasswordResetTokenInput = {
  tokenId: string;
  tokenHash: string;
  userId: string;
  passwordHash: string;
};

type ConsumePasswordResetTokenDependencies = {
  revokeSessions?: (tx: Prisma.TransactionClient, userId: string) => Promise<number>;
};

/**
 * Consumes one reset token and changes the legacy password in a single
 * PostgreSQL transaction. The User row is the serialization point shared
 * with password changes, OPAQUE enrollment, and token reservations.
 *
 * The optional revocation dependency is used by integration tests to prove
 * that a failure after credential mutation rolls the whole transaction back.
 */
export async function consumePasswordResetToken(
  db: PrismaClient,
  input: ConsumePasswordResetTokenInput,
  dependencies: ConsumePasswordResetTokenDependencies = {},
): Promise<ConsumePasswordResetTokenResult> {
  if (!/^[a-f0-9]{64}$/.test(input.tokenHash)) {
    throw new Error("Invalid password reset token digest");
  }

  const revokeSessions = dependencies.revokeSessions ?? revokeUserAuthSessions;

  return db.$transaction(async (tx) => {
    // Global credential mutation lock order: User -> UserCredential ->
    // PasswordResetToken -> AuthSession / dependent authorization state.
    const users = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `;
    if (users.length !== 1) return "INVALID";

    const credential = await tx.userCredential.findUnique({
      where: { userId: input.userId },
      select: { authScheme: true },
    });

    const consumed = await tx.$queryRaw<Array<{ id: string }>>`
      DELETE FROM "PasswordResetToken"
      WHERE "id" = ${input.tokenId}::uuid
        AND "userId" = ${input.userId}::uuid
        AND "tokenHash" = ${input.tokenHash}
        AND "expiresAt" > clock_timestamp()
      RETURNING "id"
    `;
    if (consumed.length !== 1) return "INVALID";

    // A pre-cutover reset token may still exist for an OPAQUE account.
    // Consume every legacy reset token, but never mutate its retained password hash.
    if (credential && credential.authScheme !== "LEGACY_SCRYPT") {
      await tx.passwordResetToken.deleteMany({ where: { userId: input.userId } });
      return "UNSUPPORTED_SCHEME";
    }

    await tx.user.update({
      where: { id: input.userId },
      data: { passwordHash: input.passwordHash },
    });
    const credentialState = await tx.userCredential.upsert({
      where: { userId: input.userId },
      update: { credentialVersion: { increment: 1 } },
      create: { userId: input.userId, authScheme: "LEGACY_SCRYPT", credentialVersion: 1 },
      select: { credentialVersion: true },
    });

    const sessionsRevoked = await revokeSessions(tx, input.userId);
    await tx.passwordResetToken.deleteMany({ where: { userId: input.userId } });
    await tx.authAuditEvent.create({
      data: {
        userId: input.userId,
        eventType: "PASSWORD_RESET_COMPLETED",
        result: "SUCCESS",
        metadata: { credentialVersion: credentialState.credentialVersion, sessionsRevoked },
      },
    });
    return "APPLIED";
  }, { isolationLevel: "ReadCommitted" });
}