-- Bind each enrollment proof to the browser origin that requested its challenge.
-- Pending pre-origin challenges cannot be safely completed and are revoked.
ALTER TABLE "DeviceEnrollmentChallenge"
  ADD COLUMN "origin" VARCHAR(255) NOT NULL DEFAULT 'https://invalid.invalid';
UPDATE "DeviceEnrollmentChallenge" SET "status" = 'REVOKED' WHERE "status" = 'PENDING';
ALTER TABLE "DeviceEnrollmentChallenge" ALTER COLUMN "origin" DROP DEFAULT;
ALTER TABLE "DeviceEnrollmentChallenge"
  ADD CONSTRAINT "DeviceEnrollmentChallenge_origin_format"
  CHECK ("origin" ~ '^https?://[^/]+$');
