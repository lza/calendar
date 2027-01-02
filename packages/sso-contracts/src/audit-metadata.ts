import { z } from "zod";

const nonNegativeCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const credentialVersion = nonNegativeCount;
const recoveryId = z.string().uuid();
const resourceId = z.string().uuid();
const versionLabel = z.string().min(1).max(40);
const calendarScope = z.enum(["PERSONAL", "PUBLIC"]);
const operationKeySchema = z.string().regex(/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+$/).max(160);

export const authAuditMetadataSchemas = {
  STARTED: z.object({
    runId: z.string().min(1).max(128),
    invocationId: z.string().uuid(),
    attempt: z.number().int().min(1).max(3),
    result: z.literal("STARTED"),
    cutoff: z.string().datetime().nullable(),
    deletedCount: nonNegativeCount.nullable(),
  }).strict(),
  SUCCEEDED: z.object({
    runId: z.string().min(1).max(128),
    invocationId: z.string().uuid(),
    attempt: z.number().int().min(1).max(3),
    result: z.literal("SUCCEEDED"),
    cutoff: z.string().datetime(),
    deletedCount: nonNegativeCount,
  }).strict(),
  FAILED: z.object({
    runId: z.string().min(1).max(128),
    invocationId: z.string().uuid(),
    attempt: z.number().int().min(1).max(3),
    result: z.literal("FAILED"),
    cutoff: z.string().datetime().nullable(),
    deletedCount: nonNegativeCount.nullable(),
  }).strict(),
  SKIPPED_OVERLAP: z.object({
    runId: z.string().min(1).max(128),
    invocationId: z.string().uuid(),
    attempt: z.number().int().min(1).max(3),
    result: z.literal("SKIPPED_OVERLAP"),
    cutoff: z.string().datetime().nullable(),
    deletedCount: z.literal(0),
  }).strict(),
  LOGIN_SUCCESS: z.object({}).strict(),
  LOGIN_FAILURE: z.object({
    method: z.enum(["LEGACY_SCRYPT", "OPAQUE"]),
    reasonCode: z.enum(["ACCOUNT_NOT_FOUND", "INVALID_CREDENTIALS", "CREDENTIAL_VERSION_CHANGED", "OPAQUE_CREDENTIAL_UNAVAILABLE", "OPAQUE_FINISH_REJECTED"]),
  }).strict(),
  LOGOUT: z.object({
    enrollmentChallengesRevoked: nonNegativeCount,
    channelsRevoked: nonNegativeCount,
    challengesRevoked: nonNegativeCount,
  }).strict(),
  DEVICE_REVOKED: z.object({
    reason: z.enum(["USER_REQUEST", "ADMIN_REQUEST", "SECURITY_POLICY", "UNSPECIFIED", "OTHER"]),
    sessionsRevoked: nonNegativeCount,
    channelsRevoked: nonNegativeCount,
    challengesRevoked: nonNegativeCount,
    enrollmentChallengesRevoked: nonNegativeCount,
  }).strict(),
  DEVICE_ENROLLED: z.object({ algorithm: z.literal("ECDSA_P256_SHA256"), credentialVersion }).strict(),
  DEVICE_ENROLLMENT_CHALLENGE_ISSUED: z.object({ credentialVersion }).strict(),
  OPAQUE_REGISTRATION_STARTED: z.object({ credentialVersion }).strict(),
  OPAQUE_REGISTRATION_COMPLETED: z.object({ credentialVersion }).strict(),
  OPAQUE_LOGIN_CHALLENGE_ISSUED: z.object({ credentialVersion }).strict(),
  USER_REGISTERED: z.object({}).strict(),
  PASSWORD_RESET_REQUESTED: z.object({}).strict(),
  DEVICES_LISTED: z.object({ deviceCount: nonNegativeCount }).strict(),
  CUSTOM_FESTIVALS_LISTED: z.object({ itemCount: nonNegativeCount, audience: z.enum(["PERSONAL_AND_PUBLIC", "PUBLIC_ONLY"]) }).strict(),
  ADMIN_CHINA_FESTIVALS_LISTED: z.object({ itemCount: nonNegativeCount, page: z.number().int().positive(), pageSize: z.number().int().positive().max(50) }).strict(),
  OPAQUE_ACCOUNT_RECOVERY_STARTED: z.object({ recoveryId, credentialVersion }).strict(),
  OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED: z.object({ recoveryId, credentialVersion }).strict(),
  OPAQUE_ACCOUNT_RECOVERY_COMPLETED: z.object({
    recoveryId, credentialVersion,
    sessionsRevoked: nonNegativeCount,
    channelsRevoked: nonNegativeCount,
    devicesRevoked: nonNegativeCount,
    enrollmentChallengesRevoked: nonNegativeCount,
    challengesRevoked: nonNegativeCount,
  }).strict(),
  OPAQUE_RECOVERY_CODE_CONSUMED: z.object({ credentialVersion, recoveryId }).strict(),
  OPAQUE_RECOVERY_CODES_CREATED: z.object({ credentialVersion, codeCount: z.literal(10) }).strict(),
  OPAQUE_RECOVERY_CODES_ROTATED: z.object({ credentialVersion, codeCount: z.literal(10) }).strict(),
  OPAQUE_RECOVERY_REGISTRATION_STARTED: z.object({ recoveryId, credentialVersion }).strict(),
  PASSWORD_CHANGED: z.object({ credentialVersion, sessionsRevoked: nonNegativeCount }).strict(),
  PASSWORD_RESET_COMPLETED: z.object({ credentialVersion, sessionsRevoked: nonNegativeCount }).strict(),
  PROFILE_UPDATED: z.object({ changedFields: z.array(z.enum(["nickname"])).length(1) }).strict(),
  ACCOUNT_PAGE_ACCESSED: z.object({ currentSessionDeviceStatus: z.enum(["UNBOUND", "BOUND", "INCONSISTENT"]) }).strict(),
  AVATAR_ACCESSED: z.discriminatedUnion("found", [
    z.object({ found: z.literal(true), mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]), byteLength: z.number().int().positive().max(2 * 1024 * 1024) }).strict(),
    z.object({ found: z.literal(false) }).strict(),
  ]),
  AVATAR_UPLOADED: z.object({ mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]), byteLength: z.number().int().positive().max(2 * 1024 * 1024) }).strict(),
  AVATAR_DELETED: z.object({}).strict(),
  CALENDAR_SETTINGS_SAVED: z.object({ year: z.number().int().min(1900).max(2100) }).strict(),
  CALENDAR_SETTINGS_ACCESSED: z.object({ year: z.number().int().min(1900).max(2100), stored: z.boolean() }).strict(),
  ADMIN_HOLIDAY_HISTORY_LISTED: z.object({ ruleSetCount: nonNegativeCount, scheduleCount: nonNegativeCount }).strict(),
  CALENDAR_OPERATION_REJECTED: z.object({ resourceType: z.enum(["ANNUAL_SCHEDULE", "STATUTORY_RULE_SET"]), reasonCode: z.enum(["TARGET_NOT_FOUND", "CONCURRENT_CHANGE"]) }).strict(),
  CUSTOM_FESTIVAL_CREATED: z.object({ resourceId, scope: calendarScope }).strict(),
  CUSTOM_FESTIVAL_UPDATED: z.object({ resourceId, scope: calendarScope }).strict(),
  CUSTOM_FESTIVAL_DELETED: z.object({ resourceId, scope: calendarScope }).strict(),
  CHINA_FESTIVAL_CREATED: z.object({ resourceId }).strict(),
  CHINA_FESTIVAL_UPDATED: z.object({ resourceId }).strict(),
  CHINA_FESTIVAL_ACTIVATED: z.object({ resourceId }).strict(),
  CHINA_FESTIVAL_DEACTIVATED: z.object({ resourceId }).strict(),
  CHINA_FESTIVAL_DELETED: z.object({ resourceId }).strict(),
  ANNUAL_SCHEDULE_IMPORTED: z.object({ resourceId, year: z.number().int().min(1900).max(2100), version: versionLabel }).strict(),
  ANNUAL_SCHEDULE_ACTIVATED: z.object({ resourceId, year: z.number().int().min(1900).max(2100) }).strict(),
  ANNUAL_SCHEDULE_DEACTIVATED: z.object({ resourceId, year: z.number().int().min(1900).max(2100) }).strict(),
  ANNUAL_SCHEDULE_DELETED: z.object({ resourceId, year: z.number().int().min(1900).max(2100) }).strict(),
  STATUTORY_RULE_SET_IMPORTED: z.object({ resourceId, version: versionLabel }).strict(),
  STATUTORY_RULE_SET_ACTIVATED: z.object({ resourceId }).strict(),
  STATUTORY_RULE_SET_DEACTIVATED: z.object({ resourceId }).strict(),
  STATUTORY_RULE_SET_DELETED: z.object({ resourceId }).strict(),
} as const;

export type AuthAuditEventType = keyof typeof authAuditMetadataSchemas;
export type DeviceRevocationReason = "USER_REQUEST" | "ADMIN_REQUEST" | "SECURITY_POLICY" | "UNSPECIFIED" | "OTHER";

/** Reject unknown keys and values before audit metadata reaches permanent storage. */
export function buildAuthAuditMetadata(eventType: AuthAuditEventType, metadata?: unknown): Record<string, unknown> | null {
  const source = metadata ?? {};
  let payload: unknown = source;
  let operationKey: string | undefined;
  if (source !== null && typeof source === "object" && !Array.isArray(source) && Object.hasOwn(source, "operationKey")) {
    const record = source as Record<string, unknown>;
    const parsedOperationKey = operationKeySchema.safeParse(record["operationKey"]);
    if (!parsedOperationKey.success) throw new Error(`AUTH_AUDIT_METADATA_INVALID:${eventType}`);
    operationKey = parsedOperationKey.data;
    const { operationKey: _operationKey, ...rest } = record;
    payload = rest;
  }
  const parsed = authAuditMetadataSchemas[eventType].safeParse(payload);
  if (!parsed.success) throw new Error(`AUTH_AUDIT_METADATA_INVALID:${eventType}`);
  const value = { ...(parsed.data as Record<string, unknown>), ...(operationKey ? { operationKey } : {}) };
  return Object.keys(value).length === 0 ? null : value;
}
