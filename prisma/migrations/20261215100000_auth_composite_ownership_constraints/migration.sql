-- Enforce that auth sessions, recovery challenges, and secure channels
-- reference a device owned by the same user and bound to the same session.
ALTER TABLE "AuthSession" ADD COLUMN "deviceOwnerId" UUID;

-- Preserve ownership for any device-bound sessions created before this migration.
UPDATE "AuthSession"
SET "deviceOwnerId" = "userId"
WHERE "deviceId" IS NOT NULL;

ALTER TABLE "AuthSession"
  ADD CONSTRAINT "AuthSession_deviceOwner_matches_user_check"
  CHECK (
    ("deviceId" IS NULL AND "deviceOwnerId" IS NULL)
    OR
    ("deviceId" IS NOT NULL AND "deviceOwnerId" = "userId")
  );

CREATE UNIQUE INDEX "AuthDevice_userId_id_key"
  ON "AuthDevice"("userId", "id");

CREATE UNIQUE INDEX "AuthSession_userId_id_deviceId_key"
  ON "AuthSession"("userId", "id", "deviceId");

-- Replace the single-column session -> device relation with a nullable
-- composite relation. Both columns are nullable, so legacy sessions without
-- device binding remain valid. Deleting a device deletes its bound sessions.
ALTER TABLE "AuthSession" DROP CONSTRAINT "AuthSession_deviceId_fkey";
ALTER TABLE "AuthSession"
  ADD CONSTRAINT "AuthSession_deviceOwnerId_deviceId_fkey"
  FOREIGN KEY ("deviceOwnerId", "deviceId")
  REFERENCES "AuthDevice"("userId", "id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- A challenge's user, session, and device must describe the same session.
ALTER TABLE "RecoveryChallenge" DROP CONSTRAINT "RecoveryChallenge_sessionId_fkey";
ALTER TABLE "RecoveryChallenge" DROP CONSTRAINT "RecoveryChallenge_deviceId_fkey";
ALTER TABLE "RecoveryChallenge"
  ADD CONSTRAINT "RecoveryChallenge_userId_sessionId_deviceId_fkey"
  FOREIGN KEY ("userId", "sessionId", "deviceId")
  REFERENCES "AuthSession"("userId", "id", "deviceId")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RecoveryChallenge"
  ADD CONSTRAINT "RecoveryChallenge_userId_deviceId_fkey"
  FOREIGN KEY ("userId", "deviceId")
  REFERENCES "AuthDevice"("userId", "id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Secure channels are bound to the exact same user/session/device tuple.
ALTER TABLE "SecureChannel" DROP CONSTRAINT "SecureChannel_sessionId_fkey";
ALTER TABLE "SecureChannel" DROP CONSTRAINT "SecureChannel_deviceId_fkey";
ALTER TABLE "SecureChannel"
  ADD CONSTRAINT "SecureChannel_userId_sessionId_deviceId_fkey"
  FOREIGN KEY ("userId", "sessionId", "deviceId")
  REFERENCES "AuthSession"("userId", "id", "deviceId")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SecureChannel"
  ADD CONSTRAINT "SecureChannel_userId_deviceId_fkey"
  FOREIGN KEY ("userId", "deviceId")
  REFERENCES "AuthDevice"("userId", "id")
  ON DELETE CASCADE ON UPDATE CASCADE;
