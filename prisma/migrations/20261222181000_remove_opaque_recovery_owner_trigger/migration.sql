-- The recovery-code consumption service validates the User/Recovery ownership
-- pair inside one PostgreSQL transaction before setting consumedByRecoveryId.
-- Keep the invariant in the application layer; do not emulate a foreign key
-- with a database trigger.
DROP TRIGGER IF EXISTS "OpaqueRecoveryCode_same_user_recovery_trigger"
  ON "OpaqueRecoveryCode";

DROP FUNCTION IF EXISTS "enforce_opaque_recovery_code_owner"();
