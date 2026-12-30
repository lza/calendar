import assert from "node:assert/strict";
import { test } from "node:test";
import { buildAuthAuditMetadata, normalizeDeviceRevocationReason } from "../lib/security/auth-audit-metadata";
import { authAuditMetadataSchemas } from "@carve-time/sso-contracts/audit-metadata";

test("audit metadata accepts only the declared fields for each event type", () => {
  assert.deepEqual(buildAuthAuditMetadata("LOGIN_FAILURE", { method: "OPAQUE", reasonCode: "INVALID_CREDENTIALS" }), { method: "OPAQUE", reasonCode: "INVALID_CREDENTIALS" });
  assert.deepEqual(buildAuthAuditMetadata("PASSWORD_CHANGED", { credentialVersion: 3, sessionsRevoked: 2 }), { credentialVersion: 3, sessionsRevoked: 2 });
  assert.deepEqual(buildAuthAuditMetadata("PROFILE_UPDATED", { changedFields: ["nickname"], operationKey: "calendar.account.profile.patch" }), { changedFields: ["nickname"], operationKey: "calendar.account.profile.patch" });
  assert.deepEqual(buildAuthAuditMetadata("AVATAR_UPLOADED", { mimeType: "image/png", byteLength: 1024, operationKey: "calendar.account.avatar.post" }), { mimeType: "image/png", byteLength: 1024, operationKey: "calendar.account.avatar.post" });
  assert.deepEqual(buildAuthAuditMetadata("AVATAR_ACCESSED", { found: true, mimeType: "image/png", byteLength: 1024, operationKey: "calendar.account.avatar.get" }), { found: true, mimeType: "image/png", byteLength: 1024, operationKey: "calendar.account.avatar.get" });
  assert.deepEqual(buildAuthAuditMetadata("AVATAR_ACCESSED", { found: false, operationKey: "calendar.account.avatar.get" }), { found: false, operationKey: "calendar.account.avatar.get" });
  assert.deepEqual(buildAuthAuditMetadata("DEVICE_ENROLLMENT_CHALLENGE_ISSUED", { credentialVersion: 2, operationKey: "calendar.auth.deviceenrollment.start.post" }), { credentialVersion: 2, operationKey: "calendar.auth.deviceenrollment.start.post" });
  assert.deepEqual(buildAuthAuditMetadata("OPAQUE_REGISTRATION_STARTED", { credentialVersion: 0, operationKey: "calendar.auth.opaque.registration.start.post" }), { credentialVersion: 0, operationKey: "calendar.auth.opaque.registration.start.post" });
  assert.deepEqual(buildAuthAuditMetadata("OPAQUE_REGISTRATION_COMPLETED", { credentialVersion: 0, operationKey: "calendar.auth.opaque.registration.finish.post" }), { credentialVersion: 0, operationKey: "calendar.auth.opaque.registration.finish.post" });
  assert.deepEqual(buildAuthAuditMetadata("OPAQUE_LOGIN_CHALLENGE_ISSUED", { credentialVersion: 1, operationKey: "calendar.auth.opaque.login.start.post" }), { credentialVersion: 1, operationKey: "calendar.auth.opaque.login.start.post" });
  assert.deepEqual(buildAuthAuditMetadata("USER_REGISTERED", { operationKey: "calendar.auth.register.post" }), { operationKey: "calendar.auth.register.post" });
  assert.deepEqual(buildAuthAuditMetadata("PASSWORD_RESET_REQUESTED", { operationKey: "calendar.auth.forgotpassword.post" }), { operationKey: "calendar.auth.forgotpassword.post" });
  assert.deepEqual(buildAuthAuditMetadata("DEVICES_LISTED", { deviceCount: 3, operationKey: "calendar.account.devices.get" }), { deviceCount: 3, operationKey: "calendar.account.devices.get" });
  assert.deepEqual(buildAuthAuditMetadata("CUSTOM_FESTIVALS_LISTED", { itemCount: 7, audience: "PERSONAL_AND_PUBLIC", operationKey: "calendar.festivals.get" }), { itemCount: 7, audience: "PERSONAL_AND_PUBLIC", operationKey: "calendar.festivals.get" });
  assert.deepEqual(buildAuthAuditMetadata("ADMIN_CHINA_FESTIVALS_LISTED", { itemCount: 10, page: 1, pageSize: 10, operationKey: "calendar.admin.chinafestivals.get" }), { itemCount: 10, page: 1, pageSize: 10, operationKey: "calendar.admin.chinafestivals.get" });
  assert.equal(buildAuthAuditMetadata("AVATAR_DELETED", { operationKey: "calendar.account.avatar.delete" })?.["operationKey"], "calendar.account.avatar.delete");
  assert.deepEqual(buildAuthAuditMetadata("OPAQUE_RECOVERY_CODES_CREATED", { credentialVersion: 4, codeCount: 10 }), { credentialVersion: 4, codeCount: 10 });
  assert.deepEqual(buildAuthAuditMetadata("OPAQUE_RECOVERY_CODES_ROTATED", { credentialVersion: 4, codeCount: 10 }), { credentialVersion: 4, codeCount: 10 });
  assert.deepEqual(buildAuthAuditMetadata("CALENDAR_SETTINGS_SAVED", { year: 2098, operationKey: "calendar.settings.patch" }), { year: 2098, operationKey: "calendar.settings.patch" });
  assert.deepEqual(buildAuthAuditMetadata("CUSTOM_FESTIVAL_CREATED", { resourceId: "00000000-0000-4000-8000-000000000001", scope: "PERSONAL" }), { resourceId: "00000000-0000-4000-8000-000000000001", scope: "PERSONAL" });
  assert.deepEqual(buildAuthAuditMetadata("CALENDAR_OPERATION_REJECTED", { operationKey: "calendar.admin.annualschedules.id.patch", resourceType: "ANNUAL_SCHEDULE", reasonCode: "TARGET_NOT_FOUND" }), { operationKey: "calendar.admin.annualschedules.id.patch", resourceType: "ANNUAL_SCHEDULE", reasonCode: "TARGET_NOT_FOUND" });
  assert.equal(buildAuthAuditMetadata("LOGIN_SUCCESS"), null);
});

test("audit metadata rejects unknown and sensitive fields", () => {
  for (const metadata of [
    { method: "OPAQUE", reasonCode: "INVALID_CREDENTIALS", accessToken: "secret" },
    { method: "OPAQUE", reasonCode: "INVALID_CREDENTIALS", requestBody: { password: "secret" } },
    { method: "OPAQUE", reasonCode: "INVALID_CREDENTIALS", opaqueRecord: "credential" },
    { method: "OPAQUE", reasonCode: "INVALID_CREDENTIALS", cookie: "session" },
  ]) assert.throws(() => buildAuthAuditMetadata("LOGIN_FAILURE", metadata), /AUTH_AUDIT_METADATA_INVALID:LOGIN_FAILURE/);
});

test("audit metadata rejects invalid enum values, UUIDs, and counters", () => {
  assert.throws(() => buildAuthAuditMetadata("LOGIN_FAILURE", { method: "OPAQUE", reasonCode: "user-input" }), /AUTH_AUDIT_METADATA_INVALID/);
  assert.throws(() => buildAuthAuditMetadata("OPAQUE_RECOVERY_CODE_CONSUMED", { credentialVersion: -1, recoveryId: "not-a-uuid" }), /AUTH_AUDIT_METADATA_INVALID/);
  assert.throws(() => buildAuthAuditMetadata("LOGOUT", { enrollmentChallengesRevoked: 1, channelsRevoked: 0, challengesRevoked: 0, extra: "unexpected" }), /AUTH_AUDIT_METADATA_INVALID/);
  assert.throws(() => buildAuthAuditMetadata("OPAQUE_RECOVERY_CODES_CREATED", { credentialVersion: 4, codeCount: 11 }), /AUTH_AUDIT_METADATA_INVALID/);
  assert.throws(() => buildAuthAuditMetadata("CUSTOM_FESTIVAL_CREATED", { resourceId: "bad", scope: "PERSONAL", name: "unbounded" }), /AUTH_AUDIT_METADATA_INVALID/);
  assert.throws(() => buildAuthAuditMetadata("LOGIN_SUCCESS", { operationKey: "not-a-valid-key" }), /AUTH_AUDIT_METADATA_INVALID/);
  assert.throws(() => buildAuthAuditMetadata("AVATAR_UPLOADED", { mimeType: "image/svg+xml", byteLength: 10 }), /AUTH_AUDIT_METADATA_INVALID/);
  assert.throws(() => buildAuthAuditMetadata("AVATAR_ACCESSED", { found: true, mimeType: "image/png", byteLength: 2 * 1024 * 1024 + 1 }), /AUTH_AUDIT_METADATA_INVALID/);
  assert.throws(() => buildAuthAuditMetadata("AVATAR_ACCESSED", { found: false, mimeType: "image/png", byteLength: 10 }), /AUTH_AUDIT_METADATA_INVALID/);
  assert.throws(() => buildAuthAuditMetadata("CALENDAR_OPERATION_REJECTED", { operationKey: "calendar.admin.annualschedules.id.patch", resourceType: "ANNUAL_SCHEDULE", reasonCode: "TARGET_NOT_FOUND", resourceId: "00000000-0000-4000-8000-000000000001" }), /AUTH_AUDIT_METADATA_INVALID/);
  assert.throws(() => buildAuthAuditMetadata("CALENDAR_OPERATION_REJECTED", { operationKey: "calendar.admin.annualschedules.id.patch", resourceType: "ANNUAL_SCHEDULE", reasonCode: "user-supplied" }), /AUTH_AUDIT_METADATA_INVALID/);
});

test("device revocation reasons are reduced to a bounded code set", () => {
  assert.equal(normalizeDeviceRevocationReason("USER_REQUEST"), "USER_REQUEST");
  assert.equal(normalizeDeviceRevocationReason("integration-test"), "OTHER");
  assert.equal(normalizeDeviceRevocationReason(undefined), "UNSPECIFIED");
});


test("shared audit metadata contracts cover both SSO and Calendar event payloads", () => {
  assert.equal(authAuditMetadataSchemas.LOGIN_FAILURE.safeParse({
    method: "OPAQUE",
    reasonCode: "INVALID_CREDENTIALS",
  }).success, true);
  assert.equal(authAuditMetadataSchemas.CALENDAR_SETTINGS_SAVED.safeParse({ year: 2027 }).success, true);
  assert.equal(authAuditMetadataSchemas.CALENDAR_SETTINGS_SAVED.safeParse({ year: 2027, extra: true }).success, false);
  assert.equal(authAuditMetadataSchemas.LOGIN_FAILURE.safeParse({
    method: "OPAQUE",
    reasonCode: "user-controlled",
  }).success, false);
});
