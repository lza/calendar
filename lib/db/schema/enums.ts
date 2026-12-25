import { pgEnum } from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("UserRole", ["USER", "ADMIN"]);
export const customFestivalScopeEnum = pgEnum("CustomFestivalScope", ["PERSONAL", "PUBLIC"]);
export const authSchemeEnum = pgEnum("AuthScheme", ["LEGACY_SCRYPT", "OPAQUE"]);
export const authDeviceStatusEnum = pgEnum("AuthDeviceStatus", ["ACTIVE", "REVOKED"]);
export const authChallengeStatusEnum = pgEnum("AuthChallengeStatus", [
  "PENDING",
  "CONSUMED",
  "REVOKED",
  "EXPIRED",
]);
export const opaqueAccountRecoveryStatusEnum = pgEnum("OpaqueAccountRecoveryStatus", [
  "PENDING_EMAIL",
  "EMAIL_VERIFIED",
  "FACTOR_VERIFIED",
  "CREDENTIAL_PREPARED",
  "COMPLETED",
  "EXPIRED",
  "REVOKED",
  "FAILED",
]);
export const secureChannelStatusEnum = pgEnum("SecureChannelStatus", [
  "ACTIVE",
  "ROTATION_REQUIRED",
  "REVOKED",
  "EXPIRED",
]);
export const authKeyPurposeEnum = pgEnum("AuthKeyPurpose", [
  "OPAQUE_SERVER_SETUP",
  "SERVER_SIGNING",
  "KEK",
  "OPAQUE_DUMMY_RECORD",
]);
export const authKeyStatusEnum = pgEnum("AuthKeyStatus", [
  "PREPARED",
  "ACTIVE",
  "RETIRING",
  "RETIRED",
]);
export const authKeyRotationStatusEnum = pgEnum("AuthKeyRotationStatus", [
  "PREPARING",
  "READY_TO_SWITCH",
  "SWITCHING",
  "RECONCILING",
  "ACTIVE",
  "REWRAPPING",
  "READY_TO_RETIRE",
  "RETIRED",
  "ABORTED",
]);
