import { inArray } from "drizzle-orm";
import { db, type DatabaseTransaction } from "../../lib/db/client";
import {
  annualHolidaySchedule,
  authAuditEvent,
  authDevice,
  authSession,
  calendarSettings,
  customFestival,
  deviceEnrollmentChallenge,
  opaqueAccountRecovery,
  opaqueAccountRecoveryToken,
  opaqueLoginState,
  opaqueRecoveryCode,
  opaqueRecoveryRegistrationChallenge,
  opaqueRegistrationChallenge,
  passwordResetToken,
  recoveryChallenge,
  secureChannel,
  statutoryRuleSet,
  user,
  userCredential,
} from "../../lib/db/schema";

/**
 * Explicitly removes rows owned by isolated integration-test users.
 *
 * This helper intentionally does not rely on PostgreSQL foreign keys.
 * Keep the deletion order aligned with logical references in the Drizzle schema.
 */
export async function deleteUserFixtures(
  tx: DatabaseTransaction,
  userIdsInput: string | readonly string[],
): Promise<void> {
  const userIds = [...new Set(
    (typeof userIdsInput === "string" ? [userIdsInput] : userIdsInput)
      .filter((value) => typeof value === "string" && value.length > 0),
  )];
  if (userIds.length === 0) return;

  const recoveries = await tx
    .select({ id: opaqueAccountRecovery.id })
    .from(opaqueAccountRecovery)
    .where(inArray(opaqueAccountRecovery.userId, userIds));
  const recoveryIds = recoveries.map((recovery) => recovery.id);

  // Remove rows that reference recovery transactions before the transactions.
  await tx.delete(opaqueRecoveryRegistrationChallenge)
    .where(inArray(opaqueRecoveryRegistrationChallenge.userId, userIds));
  await tx.delete(opaqueRecoveryCode)
    .where(inArray(opaqueRecoveryCode.userId, userIds));
  if (recoveryIds.length > 0) {
    await tx.delete(opaqueAccountRecoveryToken)
      .where(inArray(opaqueAccountRecoveryToken.recoveryId, recoveryIds));
  }
  await tx.delete(opaqueAccountRecovery)
    .where(inArray(opaqueAccountRecovery.userId, userIds));

  // Enrollment challenges are session-scoped logical references.
  await tx.delete(deviceEnrollmentChallenge)
    .where(inArray(deviceEnrollmentChallenge.userId, userIds));

  // Session-bound artifacts must be removed before sessions and devices.
  await tx.delete(secureChannel).where(inArray(secureChannel.userId, userIds));
  await tx.delete(recoveryChallenge).where(inArray(recoveryChallenge.userId, userIds));
  await tx.delete(authSession).where(inArray(authSession.userId, userIds));
  await tx.delete(authDevice).where(inArray(authDevice.userId, userIds));

  await tx.delete(opaqueLoginState).where(inArray(opaqueLoginState.userId, userIds));
  await tx.delete(opaqueRegistrationChallenge)
    .where(inArray(opaqueRegistrationChallenge.userId, userIds));
  await tx.delete(passwordResetToken).where(inArray(passwordResetToken.userId, userIds));
  await tx.delete(userCredential).where(inArray(userCredential.userId, userIds));
  await tx.delete(authAuditEvent).where(inArray(authAuditEvent.userId, userIds));
  await tx.delete(calendarSettings).where(inArray(calendarSettings.userId, userIds));
  await tx.delete(customFestival).where(inArray(customFestival.userId, userIds));
  await tx.delete(statutoryRuleSet).where(inArray(statutoryRuleSet.importedById, userIds));
  await tx.delete(annualHolidaySchedule).where(inArray(annualHolidaySchedule.importedById, userIds));

  await tx.delete(user).where(inArray(user.id, userIds));
}

/**
 * Creates an isolated test user and credential without relying on relation writes
 * or database foreign-key enforcement. The caller owns the transaction boundary.
 */
export async function createUserWithCredential(
  tx: DatabaseTransaction,
  userData: typeof user.$inferInsert,
  credentialData: Omit<typeof userCredential.$inferInsert, "userId">,
): Promise<{ id: string; email: string | null }> {
  const [createdUser] = await tx.insert(user).values(userData).returning({
    id: user.id,
    email: user.email,
  });
  if (!createdUser) throw new Error("Test user insert did not return a row.");

  await tx.insert(userCredential).values({
    ...credentialData,
    userId: createdUser.id,
  });
  return createdUser;
}
