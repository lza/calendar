import assert from "node:assert/strict";
import { test } from "node:test";
import { buildAuthAuditMetadata, normalizeDeviceRevocationReason } from "../lib/security/auth-audit-metadata";

test("audit metadata accepts only the declared fields for each event type", () => {
  assert.deepEqual(buildAuthAuditMetadata("LOGIN_FAILURE", { method: "OPAQUE", reasonCode: "INVALID_CREDENTIALS" }), { method: "OPAQUE", reasonCode: "INVALID_CREDENTIALS" });
  assert.deepEqual(buildAuthAuditMetadata("PASSWORD_CHANGED", { credentialVersion: 3, sessionsRevoked: 2 }), { credentialVersion: 3, sessionsRevoked: 2 });
  assert.deepEqual(buildAuthAuditMetadata("PROFILE_UPDATED", { changedFields: ["nickname"], operationKey: "calendar.account.profile.patch" }), { changedFields: ["nickname"], operationKey: "calendar.account.profile.patch" });
  assert.deepEqual(buildAuthAuditMetadata("AVATAR_UPLOADED", { mimeType: "image/png", byteLength: 1024, operationKey: "calendar.account.avatar.post" }), { mimeType: "image/png", byteLength: 1024, operationKey: "calendar.account.avatar.post" });
  assert.equal(buildAuthAuditMetadata("AVATAR_DELETED", { operationKey: "calendar.account.avatar.delete" })?.["operationKey"], "calendar.account.avatar.delete");
  assert.deepEqual(buildAuthAuditMetadata("OPAQUE_RECOVERY_CODES_CREATED", { credentialVersion: 4, codeCount: 10 }), { credentialVersion: 4, codeCount: 10 });
  assert.deepEqual(buildAuthAuditMetadata("OPAQUE_RECOVERY_CODES_ROTATED", { credentialVersion: 4, codeCount: 10 }), { credentialVersion: 4, codeCount: 10 });
  assert.deepEqual(buildAuthAuditMetadata("CALENDAR_SETTINGS_SAVED", { year: 2098, operationKey: "calendar.settings.patch" }), { year: 2098, operationKey: "calendar.settings.patch" });
  assert.deepEqual(buildAuthAuditMetadata("CUSTOM_FESTIVAL_CREATED", { resourceId: "00000000-0000-4000-8000-000000000001", scope: "PERSONAL" }), { resourceId: "00000000-0000-4000-8000-000000000001", scope: "PERSONAL" });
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
  assert.throws(() => buildAuthAuditMetadata("AVATAR_ACCESSED", { mimeType: "image/png", byteLength: 2 * 1024 * 1024 + 1 }), /AUTH_AUDIT_METADATA_INVALID/);
});

test("device revocation reasons are reduced to a bounded code set", () => {
  assert.equal(normalizeDeviceRevocationReason("USER_REQUEST"), "USER_REQUEST");
  assert.equal(normalizeDeviceRevocationReason("integration-test"), "OTHER");
  assert.equal(normalizeDeviceRevocationReason(undefined), "UNSPECIFIED");
});
