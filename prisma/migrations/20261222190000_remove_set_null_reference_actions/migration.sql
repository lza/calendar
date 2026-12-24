-- Preserve historical scalar references instead of clearing them through SetNull.
-- Application services own reference validation; no physical FK is retained.
ALTER TABLE "AuthAuditEvent"
  DROP CONSTRAINT IF EXISTS "AuthAuditEvent_userId_fkey";

ALTER TABLE "OpaqueRecoveryCode"
  DROP CONSTRAINT IF EXISTS "OpaqueRecoveryCode_consumedByRecoveryId_fkey";
