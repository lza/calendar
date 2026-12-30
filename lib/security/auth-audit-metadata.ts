import type { DeviceRevocationReason } from "@carve-time/sso-contracts/audit-metadata";

export {
  authAuditMetadataSchemas,
  buildAuthAuditMetadata,
} from "@carve-time/sso-contracts/audit-metadata";
export type {
  AuthAuditEventType,
  DeviceRevocationReason,
} from "@carve-time/sso-contracts/audit-metadata";

/** Reduce free-form internal reason strings to a bounded, non-sensitive code. */
export function normalizeDeviceRevocationReason(reason?: string): DeviceRevocationReason {
  if (reason === "USER_REQUEST" || reason === "ADMIN_REQUEST" || reason === "SECURITY_POLICY" || reason === "UNSPECIFIED") return reason;
  return reason === undefined || reason.length === 0 ? "UNSPECIFIED" : "OTHER";
}
