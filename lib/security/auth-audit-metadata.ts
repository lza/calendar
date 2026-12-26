import { z } from "zod";

const nonNegativeCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const credentialVersion = nonNegativeCount;
const recoveryId = z.string().uuid();

const metadataSchemas = {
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
} as const;

export type AuthAuditEventType = keyof typeof metadataSchemas;
export type DeviceRevocationReason = "USER_REQUEST" | "ADMIN_REQUEST" | "SECURITY_POLICY" | "UNSPECIFIED" | "OTHER";

/** Reject unknown keys and values before audit metadata reaches permanent storage. */
export function buildAuthAuditMetadata(eventType: AuthAuditEventType, metadata?: unknown): Record<string, unknown> | null {
  const parsed = metadataSchemas[eventType].safeParse(metadata ?? {});
  if (!parsed.success) throw new Error(`AUTH_AUDIT_METADATA_INVALID:${eventType}`);
  const value = parsed.data as Record<string, unknown>;
  return Object.keys(value).length === 0 ? null : value;
}

/** Reduce free-form internal reason strings to a bounded, non-sensitive code. */
export function normalizeDeviceRevocationReason(reason?: string): DeviceRevocationReason {
  if (reason === "USER_REQUEST" || reason === "ADMIN_REQUEST" || reason === "SECURITY_POLICY" || reason === "UNSPECIFIED") return reason;
  return reason === undefined || reason.length === 0 ? "UNSPECIFIED" : "OTHER";
}
