import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { randomUUID } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { passwordResetToken, user, userCredential } from "@/lib/db/schema";
import { revokeUserAuthSessions } from "@/lib/security/auth-persistence";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

export type ConsumePasswordResetTokenResult =
  | "APPLIED"
  | "UNSUPPORTED_SCHEME"
  | "INVALID";

type ConsumePasswordResetTokenInput = {
  tokenId: string;
  tokenHash: string;
  userId: string;
  passwordHash: string;
  operationKey?: string;
};

type ConsumePasswordResetTokenDependencies = {
  revokeSessions?: (tx: DatabaseTransaction, userId: string) => Promise<number>;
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
  database: Database | DatabaseTransaction,
  input: ConsumePasswordResetTokenInput,
  dependencies: ConsumePasswordResetTokenDependencies = {},
): Promise<ConsumePasswordResetTokenResult> {
  if (!/^[a-f0-9]{64}$/.test(input.tokenHash)) {
    throw new Error("Invalid password reset token digest");
  }

  const revokeSessions = dependencies.revokeSessions ?? revokeUserAuthSessions;

  return database.transaction(async (tx) => {
    // Global credential mutation lock order: User -> UserCredential ->
    // PasswordResetToken -> AuthSession / dependent authorization state.
    const users = await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, input.userId))
      .for("update");
    if (users.length !== 1) return "INVALID";

    const credentials = await tx
      .select({ authScheme: userCredential.authScheme })
      .from(userCredential)
      .where(eq(userCredential.userId, input.userId))
      .for("update")
      .limit(1);
    const credential = credentials[0];

    const consumed = await tx
      .delete(passwordResetToken)
      .where(and(
        eq(passwordResetToken.id, input.tokenId),
        eq(passwordResetToken.userId, input.userId),
        eq(passwordResetToken.tokenHash, input.tokenHash),
        gt(passwordResetToken.expiresAt, sql`clock_timestamp()`),
      ))
      .returning({ id: passwordResetToken.id });
    if (consumed.length !== 1) return "INVALID";

    // A pre-cutover reset token may still exist for an OPAQUE account.
    // Consume every legacy reset token, but never mutate its retained password hash.
    if (credential && credential.authScheme !== "LEGACY_SCRYPT") {
      await tx.delete(passwordResetToken).where(eq(passwordResetToken.userId, input.userId));
      return "UNSUPPORTED_SCHEME";
    }

    await tx.update(user).set({ passwordHash: input.passwordHash }).where(eq(user.id, input.userId));

    const credentialRows = await tx
      .insert(userCredential)
      .values({
        id: randomUUID(),
        userId: input.userId,
        authScheme: "LEGACY_SCRYPT",
        credentialVersion: 1,
        updatedAt: sql<Date>`CURRENT_TIMESTAMP`,
      })
      .onConflictDoUpdate({
        target: userCredential.userId,
        set: {
          credentialVersion: sql<number>`${userCredential.credentialVersion} + 1`,
          updatedAt: sql<Date>`CURRENT_TIMESTAMP`,
        },
      })
      .returning({ credentialVersion: userCredential.credentialVersion });
    const credentialVersion = credentialRows[0]?.credentialVersion;
    if (typeof credentialVersion !== "number" || !Number.isSafeInteger(credentialVersion)) {
      throw new Error("PASSWORD_RESET_CREDENTIAL_VERSION_UNAVAILABLE");
    }

    const sessionsRevoked = await revokeSessions(tx, input.userId);
    await tx.delete(passwordResetToken).where(eq(passwordResetToken.userId, input.userId));
    await tx.insert(authAuditEvent).values({
      id: randomUUID(),
      userId: input.userId,
      eventType: "PASSWORD_RESET_COMPLETED",
      result: "SUCCESS",
      metadata: buildAuthAuditMetadata("PASSWORD_RESET_COMPLETED", { credentialVersion, sessionsRevoked, ...(input.operationKey ? { operationKey: input.operationKey } : {}) }),
    });
    return "APPLIED";
  });
}
