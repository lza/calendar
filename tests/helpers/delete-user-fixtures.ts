import type { Prisma, PrismaClient } from "../../app/generated/prisma/client";

/**
 * Explicitly removes rows owned by isolated integration-test users.
 *
 * This helper intentionally does not rely on PostgreSQL foreign keys or
 * Prisma referential-action emulation. Keep the deletion order aligned with
 * the logical references in schema.prisma.
 */
export async function deleteUserFixtures(
  db: PrismaClient,
  userIdsInput: string | readonly string[],
): Promise<void> {
  const userIds = [...new Set(
    (typeof userIdsInput === "string" ? [userIdsInput] : userIdsInput)
      .filter((value) => typeof value === "string" && value.length > 0),
  )];
  if (userIds.length === 0) return;

  await db.$transaction(async (tx) => {
    const recoveries = await tx.opaqueAccountRecovery.findMany({
      where: { userId: { in: userIds } },
      select: { id: true },
    });
    const recoveryIds = recoveries.map((recovery) => recovery.id);

    // Remove rows that reference recovery transactions before the transactions.
    await tx.opaqueRecoveryRegistrationChallenge.deleteMany({
      where: { userId: { in: userIds } },
    });
    await tx.opaqueRecoveryCode.deleteMany({
      where: { userId: { in: userIds } },
    });
    if (recoveryIds.length > 0) {
      await tx.opaqueAccountRecoveryToken.deleteMany({
        where: { recoveryId: { in: recoveryIds } },
      });
    }
    await tx.opaqueAccountRecovery.deleteMany({
      where: { userId: { in: userIds } },
    });

    // Enrollment challenges are session-scoped logical references.
    await tx.deviceEnrollmentChallenge.deleteMany({ where: { userId: { in: userIds } } });

    // Session-bound artifacts must be removed before sessions and devices.
    await tx.secureChannel.deleteMany({ where: { userId: { in: userIds } } });
    await tx.recoveryChallenge.deleteMany({ where: { userId: { in: userIds } } });
    await tx.authSession.deleteMany({ where: { userId: { in: userIds } } });
    await tx.authDevice.deleteMany({ where: { userId: { in: userIds } } });

    await tx.opaqueLoginState.deleteMany({ where: { userId: { in: userIds } } });
    await tx.opaqueRegistrationChallenge.deleteMany({ where: { userId: { in: userIds } } });
    await tx.passwordResetToken.deleteMany({ where: { userId: { in: userIds } } });
    await tx.userCredential.deleteMany({ where: { userId: { in: userIds } } });
    await tx.authAuditEvent.deleteMany({ where: { userId: { in: userIds } } });
    await tx.calendarSettings.deleteMany({ where: { userId: { in: userIds } } });
    await tx.customFestival.deleteMany({ where: { userId: { in: userIds } } });
    await tx.statutoryRuleSet.deleteMany({ where: { importedById: { in: userIds } } });
    await tx.annualHolidaySchedule.deleteMany({ where: { importedById: { in: userIds } } });

    await tx.user.deleteMany({ where: { id: { in: userIds } } });
  });
}


/**
 * Creates an isolated test user and credential without relying on Prisma
 * relation writes or database foreign-key enforcement.
 */
export async function createUserWithCredential(
  db: PrismaClient,
  userData: Prisma.UserUncheckedCreateInput,
  credentialData: Omit<Prisma.UserCredentialUncheckedCreateInput, "userId">,
): Promise<{ id: string; email: string | null }> {
  return db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: userData,
      select: { id: true, email: true },
    });
    await tx.userCredential.create({
      data: { ...credentialData, userId: user.id },
    });
    return user;
  });
}
