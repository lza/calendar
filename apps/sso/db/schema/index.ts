import { authAuditEvent } from "./auth-audit-event";
import { authRateLimit } from "./auth-rate-limit";

/** Canonical SSO-owned runtime schema projection; table definitions remain in owner-local schema files. */
export const ssoSchema = { authAuditEvent, authRateLimit } as const;

export { authAuditEvent, authRateLimit };
