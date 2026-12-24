import type { PrismaClient } from "@/app/generated/prisma/client";
import { revokeUserAuthSessions } from "@/lib/security/auth-persistence";

/** Changes a legacy password and invalidates prior authorization state atomically. */
export async function changeLegacyPassword(
  db: PrismaClient,
  input: { userId: string; expectedPasswordHash: string; nextPasswordHash: string },
): Promise<number> {
  return db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `;
    if (locked.length !== 1) throw new Error("PASSWORD_CHANGED_CONCURRENTLY");
    const state = await tx.userCredential.findUnique({
      where: { userId: input.userId }, select: { authScheme: true },
    });
    if (state?.authScheme === "OPAQUE") throw new Error("PASSWORD_SCHEME_UNSUPPORTED");
    const updated = await tx.user.updateMany({
      where: { id: input.userId, passwordHash: input.expectedPasswordHash },
      data: { passwordHash: input.nextPasswordHash },
    });
    if (updated.count !== 1) throw new Error("PASSWORD_CHANGED_CONCURRENTLY");
    const credential = await tx.userCredential.upsert({
      where: { userId: input.userId },
      update: { credentialVersion: { increment: 1 } },
      create: { userId: input.userId, credentialVersion: 1 },
      select: { credentialVersion: true },
    });
    await tx.passwordResetToken.deleteMany({ where: { userId: input.userId } });
    const sessionsRevoked = await revokeUserAuthSessions(tx, input.userId);
    await tx.authAuditEvent.create({
      data: {
        userId: input.userId, eventType: "PASSWORD_CHANGED", result: "SUCCESS",
        metadata: { credentialVersion: credential.credentialVersion, sessionsRevoked },
      },
    });
    return credential.credentialVersion;
  }, { isolationLevel: "ReadCommitted" });
}
