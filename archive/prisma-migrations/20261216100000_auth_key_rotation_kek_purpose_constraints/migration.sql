-- Rotation endpoints must always reference KEK versions, not merely any key purpose.
-- The purpose columns default to KEK and composite foreign keys make this invariant
-- enforceable even for direct SQL writes that bypass Prisma.
ALTER TABLE "OpaqueServerKeyVersion"
  ADD CONSTRAINT "OpaqueServerKeyVersion_id_purpose_key" UNIQUE ("id", "purpose");

ALTER TABLE "AuthKeyRotation"
  ADD COLUMN "oldKekPurpose" "AuthKeyPurpose" NOT NULL DEFAULT 'KEK',
  ADD COLUMN "newKekPurpose" "AuthKeyPurpose" NOT NULL DEFAULT 'KEK',
  ADD CONSTRAINT "AuthKeyRotation_oldKekPurpose_is_KEK_check" CHECK ("oldKekPurpose" = 'KEK'),
  ADD CONSTRAINT "AuthKeyRotation_newKekPurpose_is_KEK_check" CHECK ("newKekPurpose" = 'KEK');

ALTER TABLE "AuthKeyRotation"
  DROP CONSTRAINT "AuthKeyRotation_oldKekId_fkey",
  DROP CONSTRAINT "AuthKeyRotation_newKekId_fkey";

ALTER TABLE "AuthKeyRotation"
  ADD CONSTRAINT "AuthKeyRotation_oldKekId_oldKekPurpose_fkey"
    FOREIGN KEY ("oldKekId", "oldKekPurpose")
    REFERENCES "OpaqueServerKeyVersion" ("id", "purpose")
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "AuthKeyRotation_newKekId_newKekPurpose_fkey"
    FOREIGN KEY ("newKekId", "newKekPurpose")
    REFERENCES "OpaqueServerKeyVersion" ("id", "purpose")
    ON DELETE RESTRICT ON UPDATE RESTRICT;
