import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { passwordResetToken, user, userCredential } from "@/lib/db/schema";
import { revokeUserAuthSessions } from "@/lib/security/auth-persistence";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

/** Changes a legacy password and invalidates prior authorization state atomically. */
export async function changeLegacyPassword(
  database: Database | DatabaseTransaction,
  input: { userId: string; expectedPasswordHash: string; nextPasswordHash: string; operationKey?: string; actor?: { sessionId: string; deviceId: string | null } },
): Promise<number> {
  return database.transaction(async (tx) => {
    const locked = await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, input.userId))
      .for("update");
    if (locked.length !== 1) throw new Error("PASSWORD_CHANGED_CONCURRENTLY");

    const credentials = await tx
      .select({ authScheme: userCredential.authScheme })
      .from(userCredential)
      .where(eq(userCredential.userId, input.userId))
      .for("update")
      .limit(1);
    if (credentials[0]?.authScheme === "OPAQUE") {
      throw new Error("PASSWORD_SCHEME_UNSUPPORTED");
    }

    const updated = await tx
      .update(user)
      .set({ passwordHash: input.nextPasswordHash })
      .where(and(
        eq(user.id, input.userId),
        eq(user.passwordHash, input.expectedPasswordHash),
      ))
      .returning({ id: user.id });
    if (updated.length !== 1) throw new Error("PASSWORD_CHANGED_CONCURRENTLY");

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
      throw new Error("PASSWORD_CREDENTIAL_VERSION_UNAVAILABLE");
    }

    await tx.delete(passwordResetToken).where(eq(passwordResetToken.userId, input.userId));
    const sessionsRevoked = await revokeUserAuthSessions(tx, input.userId);
    await tx.insert(authAuditEvent).values({
      id: randomUUID(),
      userId: input.userId,
      sessionId: input.actor?.sessionId ?? null,
      deviceId: input.actor?.deviceId ?? null,
      eventType: "PASSWORD_CHANGED",
      result: "SUCCESS",
      metadata: buildAuthAuditMetadata("PASSWORD_CHANGED", { credentialVersion, sessionsRevoked, ...(input.operationKey ? { operationKey: input.operationKey } : {}) }),
    });
    return credentialVersion;
  });
}
