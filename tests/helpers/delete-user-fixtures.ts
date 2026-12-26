import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { db, type Database, type DatabaseTransaction } from "../../lib/db/client";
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
 * All SQL runs through the shared Drizzle pool; no legacy ORM client is accepted.
 * This helper does not rely on PostgreSQL foreign keys. Keep deletion order
 * aligned with logical references in the Drizzle schema.
 */
export async function deleteUserFixtures(
  userIdsInput: string | readonly string[],
): Promise<void> {
  const userIds = [...new Set(
    (typeof userIdsInput === "string" ? [userIdsInput] : userIdsInput)
      .filter((value) => typeof value === "string" && value.length > 0),
  )];
  if (userIds.length === 0) return;

  await db.transaction(async (tx) => {
    const recoveries = await tx
      .select({ id: opaqueAccountRecovery.id })
      .from(opaqueAccountRecovery)
      .where(inArray(opaqueAccountRecovery.userId, userIds));
    const recoveryIds = recoveries.map((recovery) => recovery.id);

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

    await tx.delete(deviceEnrollmentChallenge)
      .where(inArray(deviceEnrollmentChallenge.userId, userIds));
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
  });
}

/**
 * Creates an isolated test user and credential through Drizzle.
 */
export async function createUserWithCredential(
  userData: Omit<typeof user.$inferInsert, "id" | "updatedAt"> & { id?: string; updatedAt?: Date },
  credentialData: Omit<typeof userCredential.$inferInsert, "id" | "userId" | "updatedAt"> & {
    id?: string;
    updatedAt?: Date;
  },
): Promise<{ id: string; email: string | null }> {
  return db.transaction((tx) => createUserWithCredentialInTransaction(tx, userData, credentialData));
}

/** Inserts a user and credential into an existing test transaction. */
export async function createUserWithCredentialInTransaction(
  database: Database | DatabaseTransaction,
  userData: Omit<typeof user.$inferInsert, "id" | "updatedAt"> & { id?: string; updatedAt?: Date },
  credentialData: Omit<typeof userCredential.$inferInsert, "id" | "userId" | "updatedAt"> & {
    id?: string;
    updatedAt?: Date;
  },
): Promise<{ id: string; email: string | null }> {
  const [createdUser] = await database.insert(user).values({
    ...userData,
    id: userData.id ?? randomUUID(),
    updatedAt: userData.updatedAt ?? new Date(),
  }).returning({
    id: user.id,
    email: user.email,
  });
  if (!createdUser) throw new Error("Test user insert did not return a row.");

  await database.insert(userCredential).values({
    ...credentialData,
    id: credentialData.id ?? randomUUID(),
    userId: createdUser.id,
    updatedAt: credentialData.updatedAt ?? new Date(),
  });
  return createdUser;
}
