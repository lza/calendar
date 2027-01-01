import { authAuditEvent } from "./auth-audit-event";

/** Canonical SSO-owned runtime schema projection; table definitions remain in owner-local schema files. */
export const ssoSchema = { authAuditEvent } as const;
