/**
 * Compile-time identifiers shared across SSO-facing application boundaries.
 * These brands do not impose a runtime representation or database format.
 */
export type SubjectId = string & { readonly __brand: "SubjectId" };
export type TenantId = string & { readonly __brand: "TenantId" };

export {
  authAuditMetadataSchemas,
  buildAuthAuditMetadata,
} from "./audit-metadata.js";
export type {
  AuthAuditEventType,
  DeviceRevocationReason,
} from "./audit-metadata.js";

export {
  ssoIdentityContextSchema,
  ssoAccountViewSchema,
  ssoLogoutResponseSchema,
} from "./identity.js";
export type {
  SsoIdentityContext,
  SsoAccountView,
  SsoLogoutResponse,
} from "./identity.js";
