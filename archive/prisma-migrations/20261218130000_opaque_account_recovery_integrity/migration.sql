-- Tighten recovery digest formats and enforce same-account recovery-code linkage.
-- The previous migration is already applied in isolated environments; keep this additive.
ALTER TABLE "OpaqueAccountRecoveryToken"
  ADD CONSTRAINT "OpaqueAccountRecoveryToken_tokenHash_format_check"
  CHECK ("tokenHash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "OpaqueRecoveryCode"
  ADD CONSTRAINT "OpaqueRecoveryCode_codeHash_format_check"
  CHECK ("codeHash" ~ '^[0-9a-f]{64}$');

CREATE FUNCTION "enforce_opaque_recovery_code_owner"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."consumedByRecoveryId" IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM "OpaqueAccountRecovery" recovery
       WHERE recovery."id" = NEW."consumedByRecoveryId"
         AND recovery."userId" = NEW."userId"
     )
  THEN
    RAISE EXCEPTION 'recovery code and consuming recovery must belong to the same user'
      USING ERRCODE = '23514',
            CONSTRAINT = 'OpaqueRecoveryCode_consumedByRecoveryId_same_user_check';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "OpaqueRecoveryCode_same_user_recovery_trigger"
BEFORE INSERT OR UPDATE OF "userId", "consumedByRecoveryId"
ON "OpaqueRecoveryCode"
FOR EACH ROW
EXECUTE FUNCTION "enforce_opaque_recovery_code_owner"();
