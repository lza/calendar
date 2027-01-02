/**
 * Drizzle-derived persistence validators.
 *
 * These schemas describe database rows and deliberately exclude server-owned
 * columns from generic insert/update inputs. They are NOT HTTP DTOs: route
 * handlers must continue to use their strict, purpose-specific Zod contracts.
 */
import { createInsertSchema, createSelectSchema, createUpdateSchema } from "drizzle-zod";

import { user, userCredential, authDevice, authSession, deviceEnrollmentChallenge } from "./auth-core";
import { opaqueServerKeyVersion, authKeyRotation } from "./auth-keys";
import { opaqueAccountRecovery, opaqueAccountRecoveryToken, opaqueRecoveryCode, opaqueRecoveryRegistrationChallenge } from "./auth-recovery";
import { recoveryChallenge, secureChannel } from "./auth-security";
import { authRateLimit } from "@carve-time/sso/db-schema";
import { authAuditEvent } from "../auth-audit-event";
import { calendarSettings, customFestival, chinaFestival, statutoryRuleSet, annualHolidaySchedule } from "./calendar";
import { opaqueLoginState, opaqueRegistrationChallenge } from "./opaque-login-state";
import { passwordResetEmailControl, passwordResetToken } from "./password-reset";

// Select schemas retain the complete persisted representation for trusted,
// server-side reads. Insert/update schemas omit identity, ownership, lifecycle,
// credential, token, and audit fields that must only be assigned by services.

export const userSelectSchema = createSelectSchema(user);
export const userInsertSchema = createInsertSchema(user).omit({
  id: true, role: true, passwordHash: true, avatarData: true, avatarMimeType: true,
  avatarUpdatedAt: true, passwordResetRequestedAt: true, createdAt: true, updatedAt: true,
});
export const userUpdateSchema = createUpdateSchema(user).omit({
  id: true, email: true, role: true, passwordHash: true, avatarData: true,
  avatarMimeType: true, avatarUpdatedAt: true, passwordResetRequestedAt: true,
  createdAt: true, updatedAt: true,
});

export const userCredentialSelectSchema = createSelectSchema(userCredential);
export const userCredentialInsertSchema = createInsertSchema(userCredential).omit({
  id: true, userId: true, authScheme: true, opaqueRecord: true, opaqueKeyId: true,
  credentialVersion: true, migratedAt: true, createdAt: true, updatedAt: true,
});
export const userCredentialUpdateSchema = createUpdateSchema(userCredential).omit({
  id: true, userId: true, authScheme: true, opaqueRecord: true, opaqueKeyId: true,
  credentialVersion: true, migratedAt: true, createdAt: true, updatedAt: true,
});

export const authDeviceSelectSchema = createSelectSchema(authDevice);
export const authDeviceInsertSchema = createInsertSchema(authDevice).omit({
  id: true, userId: true, publicKeySpki: true, status: true, credentialVersion: true,
  createdAt: true, lastSeenAt: true, revokedAt: true,
});
export const authDeviceUpdateSchema = createUpdateSchema(authDevice).omit({
  id: true, userId: true, publicKeySpki: true, status: true, credentialVersion: true,
  createdAt: true, lastSeenAt: true, revokedAt: true,
});

export const authSessionSelectSchema = createSelectSchema(authSession);
export const authSessionInsertSchema = createInsertSchema(authSession).omit({
  id: true, tokenHash: true, userId: true, expiresAt: true, createdAt: true,
  deviceId: true, credentialVersion: true, revokedAt: true, deviceOwnerId: true,
});
export const authSessionUpdateSchema = createUpdateSchema(authSession).omit({
  id: true, tokenHash: true, userId: true, expiresAt: true, createdAt: true,
  deviceId: true, credentialVersion: true, revokedAt: true, deviceOwnerId: true,
});

export const deviceEnrollmentChallengeSelectSchema = createSelectSchema(deviceEnrollmentChallenge);
export const deviceEnrollmentChallengeInsertSchema = createInsertSchema(deviceEnrollmentChallenge).omit({
  id: true, userId: true, sessionId: true, credentialVersion: true, nonceHash: true,
  status: true, expiresAt: true, consumedAt: true, createdAt: true, origin: true,
});
export const deviceEnrollmentChallengeUpdateSchema = createUpdateSchema(deviceEnrollmentChallenge).omit({
  id: true, userId: true, sessionId: true, credentialVersion: true, nonceHash: true,
  status: true, expiresAt: true, consumedAt: true, createdAt: true, origin: true,
});

export const opaqueServerKeyVersionSelectSchema = createSelectSchema(opaqueServerKeyVersion);
export const opaqueServerKeyVersionInsertSchema = createInsertSchema(opaqueServerKeyVersion).omit({
  id: true, purpose: true, status: true, algorithm: true, createdAt: true, activatedAt: true, retiredAt: true,
});
export const opaqueServerKeyVersionUpdateSchema = createUpdateSchema(opaqueServerKeyVersion).omit({
  id: true, purpose: true, status: true, algorithm: true, createdAt: true, activatedAt: true, retiredAt: true,
});

export const authKeyRotationSelectSchema = createSelectSchema(authKeyRotation);
export const authKeyRotationInsertSchema = createInsertSchema(authKeyRotation).omit({
  id: true, oldKekId: true, newKekId: true, status: true, failureCode: true, startedAt: true,
  updatedAt: true, completedAt: true, oldKekPurpose: true, newKekPurpose: true,
});
export const authKeyRotationUpdateSchema = createUpdateSchema(authKeyRotation).omit({
  id: true, oldKekId: true, newKekId: true, status: true, failureCode: true, startedAt: true,
  updatedAt: true, completedAt: true, oldKekPurpose: true, newKekPurpose: true,
});

export const opaqueAccountRecoverySelectSchema = createSelectSchema(opaqueAccountRecovery);
export const opaqueAccountRecoveryInsertSchema = createInsertSchema(opaqueAccountRecovery).omit({
  id: true, userId: true, credentialVersion: true, status: true, expiresAt: true,
  emailVerifiedAt: true, factorVerifiedAt: true, completedAt: true, revokedAt: true,
  createdAt: true, updatedAt: true,
});
export const opaqueAccountRecoveryUpdateSchema = createUpdateSchema(opaqueAccountRecovery).omit({
  id: true, userId: true, credentialVersion: true, status: true, expiresAt: true,
  emailVerifiedAt: true, factorVerifiedAt: true, completedAt: true, revokedAt: true,
  createdAt: true, updatedAt: true,
});

export const opaqueAccountRecoveryTokenSelectSchema = createSelectSchema(opaqueAccountRecoveryToken);
export const opaqueAccountRecoveryTokenInsertSchema = createInsertSchema(opaqueAccountRecoveryToken).omit({
  id: true, recoveryId: true, tokenHash: true, expiresAt: true, consumedAt: true, createdAt: true,
});
export const opaqueAccountRecoveryTokenUpdateSchema = createUpdateSchema(opaqueAccountRecoveryToken).omit({
  id: true, recoveryId: true, tokenHash: true, expiresAt: true, consumedAt: true, createdAt: true,
});

export const opaqueRecoveryCodeSelectSchema = createSelectSchema(opaqueRecoveryCode);
export const opaqueRecoveryCodeInsertSchema = createInsertSchema(opaqueRecoveryCode).omit({
  id: true, userId: true, credentialVersion: true, codeHash: true, consumedAt: true,
  revokedAt: true, consumedByRecoveryId: true, createdAt: true,
});
export const opaqueRecoveryCodeUpdateSchema = createUpdateSchema(opaqueRecoveryCode).omit({
  id: true, userId: true, credentialVersion: true, codeHash: true, consumedAt: true,
  revokedAt: true, consumedByRecoveryId: true, createdAt: true,
});

export const opaqueRecoveryRegistrationChallengeSelectSchema = createSelectSchema(opaqueRecoveryRegistrationChallenge);
export const opaqueRecoveryRegistrationChallengeInsertSchema = createInsertSchema(opaqueRecoveryRegistrationChallenge).omit({
  id: true, userId: true, recoveryId: true, credentialVersion: true, expiresAt: true,
  consumedAt: true, createdAt: true,
});
export const opaqueRecoveryRegistrationChallengeUpdateSchema = createUpdateSchema(opaqueRecoveryRegistrationChallenge).omit({
  id: true, userId: true, recoveryId: true, credentialVersion: true, expiresAt: true,
  consumedAt: true, createdAt: true,
});

export const recoveryChallengeSelectSchema = createSelectSchema(recoveryChallenge);
export const recoveryChallengeInsertSchema = createInsertSchema(recoveryChallenge).omit({
  id: true, userId: true, sessionId: true, deviceId: true, nonceHash: true, purpose: true,
  status: true, expiresAt: true, consumedAt: true, createdAt: true,
});
export const recoveryChallengeUpdateSchema = createUpdateSchema(recoveryChallenge).omit({
  id: true, userId: true, sessionId: true, deviceId: true, nonceHash: true, purpose: true,
  status: true, expiresAt: true, consumedAt: true, createdAt: true,
});

export const secureChannelSelectSchema = createSelectSchema(secureChannel);
export const secureChannelInsertSchema = createInsertSchema(secureChannel).omit({
  id: true, userId: true, sessionId: true, deviceId: true, keyVersion: true,
  wrappedTrafficKeys: true, noncePrefixClient: true, noncePrefixServer: true, status: true,
  policyVersion: true, requestCount: true, bytesClientToServer: true, bytesServerToClient: true,
  lastActivityAt: true, expiresAt: true, revokedAt: true, createdAt: true,
});
export const secureChannelUpdateSchema = createUpdateSchema(secureChannel).omit({
  id: true, userId: true, sessionId: true, deviceId: true, keyVersion: true,
  wrappedTrafficKeys: true, noncePrefixClient: true, noncePrefixServer: true, status: true,
  policyVersion: true, requestCount: true, bytesClientToServer: true, bytesServerToClient: true,
  lastActivityAt: true, expiresAt: true, revokedAt: true, createdAt: true,
});

export const authAuditEventSelectSchema = createSelectSchema(authAuditEvent);
export const authAuditEventInsertSchema = createInsertSchema(authAuditEvent).omit({
  id: true, userId: true, sessionId: true, deviceId: true, eventType: true, result: true,
  metadata: true, createdAt: true,
});
export const authAuditEventUpdateSchema = createUpdateSchema(authAuditEvent).omit({
  id: true, userId: true, sessionId: true, deviceId: true, eventType: true, result: true,
  metadata: true, createdAt: true,
});

export const authRateLimitSelectSchema = createSelectSchema(authRateLimit);
export const authRateLimitInsertSchema = createInsertSchema(authRateLimit).omit({
  key: true, count: true, windowStartedAt: true, updatedAt: true,
});
export const authRateLimitUpdateSchema = createUpdateSchema(authRateLimit).omit({
  key: true, count: true, windowStartedAt: true, updatedAt: true,
});

export const calendarSettingsSelectSchema = createSelectSchema(calendarSettings);
export const calendarSettingsInsertSchema = createInsertSchema(calendarSettings).omit({
  id: true, userId: true, createdAt: true, updatedAt: true,
});
export const calendarSettingsUpdateSchema = createUpdateSchema(calendarSettings).omit({
  id: true, userId: true, createdAt: true, updatedAt: true,
});

export const customFestivalSelectSchema = createSelectSchema(customFestival);
export const customFestivalInsertSchema = createInsertSchema(customFestival).omit({
  id: true, userId: true, scope: true, createdAt: true, updatedAt: true,
});
export const customFestivalUpdateSchema = createUpdateSchema(customFestival).omit({
  id: true, userId: true, scope: true, createdAt: true, updatedAt: true,
});

export const chinaFestivalSelectSchema = createSelectSchema(chinaFestival);
export const chinaFestivalInsertSchema = createInsertSchema(chinaFestival).omit({
  id: true, createdAt: true, updatedAt: true,
});
export const chinaFestivalUpdateSchema = createUpdateSchema(chinaFestival).omit({
  id: true, createdAt: true, updatedAt: true,
});

export const statutoryRuleSetSelectSchema = createSelectSchema(statutoryRuleSet);
export const statutoryRuleSetInsertSchema = createInsertSchema(statutoryRuleSet).omit({
  id: true, importedById: true, isActive: true, createdAt: true,
});
export const statutoryRuleSetUpdateSchema = createUpdateSchema(statutoryRuleSet).omit({
  id: true, importedById: true, isActive: true, createdAt: true,
});

export const annualHolidayScheduleSelectSchema = createSelectSchema(annualHolidaySchedule);
export const annualHolidayScheduleInsertSchema = createInsertSchema(annualHolidaySchedule).omit({
  id: true, importedById: true, isActive: true, createdAt: true,
});
export const annualHolidayScheduleUpdateSchema = createUpdateSchema(annualHolidaySchedule).omit({
  id: true, importedById: true, isActive: true, createdAt: true,
});

export const opaqueLoginStateSelectSchema = createSelectSchema(opaqueLoginState);
export const opaqueLoginStateInsertSchema = createInsertSchema(opaqueLoginState).omit({
  id: true, userId: true, wrappedDek: true, nonce: true, ciphertext: true, authTag: true,
  expiresAt: true, consumedAt: true, createdAt: true,
});
export const opaqueLoginStateUpdateSchema = createUpdateSchema(opaqueLoginState).omit({
  id: true, userId: true, wrappedDek: true, nonce: true, ciphertext: true, authTag: true,
  expiresAt: true, consumedAt: true, createdAt: true,
});

export const opaqueRegistrationChallengeSelectSchema = createSelectSchema(opaqueRegistrationChallenge);
export const opaqueRegistrationChallengeInsertSchema = createInsertSchema(opaqueRegistrationChallenge).omit({
  id: true, userId: true, credentialVersion: true, expiresAt: true, consumedAt: true, createdAt: true,
});
export const opaqueRegistrationChallengeUpdateSchema = createUpdateSchema(opaqueRegistrationChallenge).omit({
  id: true, userId: true, credentialVersion: true, expiresAt: true, consumedAt: true, createdAt: true,
});

export const passwordResetEmailControlSelectSchema = createSelectSchema(passwordResetEmailControl);
export const passwordResetEmailControlInsertSchema = createInsertSchema(passwordResetEmailControl).omit({
  id: true, budgetWindowStartedAt: true, budgetCount: true, consecutiveFailures: true,
  circuitOpenedUntil: true, probeLeaseUntil: true, generation: true, updatedAt: true,
});
export const passwordResetEmailControlUpdateSchema = createUpdateSchema(passwordResetEmailControl).omit({
  id: true, budgetWindowStartedAt: true, budgetCount: true, consecutiveFailures: true,
  circuitOpenedUntil: true, probeLeaseUntil: true, generation: true, updatedAt: true,
});

export const passwordResetTokenSelectSchema = createSelectSchema(passwordResetToken);
export const passwordResetTokenInsertSchema = createInsertSchema(passwordResetToken).omit({
  id: true, tokenHash: true, userId: true, expiresAt: true, createdAt: true,
});
export const passwordResetTokenUpdateSchema = createUpdateSchema(passwordResetToken).omit({
  id: true, tokenHash: true, userId: true, expiresAt: true, createdAt: true,
});
