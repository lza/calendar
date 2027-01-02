CREATE TYPE "AuthScheme" AS ENUM ('LEGACY_SCRYPT', 'OPAQUE');
CREATE TYPE "AuthDeviceStatus" AS ENUM ('ACTIVE', 'REVOKED');
CREATE TYPE "AuthChallengeStatus" AS ENUM ('PENDING', 'CONSUMED', 'REVOKED', 'EXPIRED');
CREATE TYPE "SecureChannelStatus" AS ENUM ('ACTIVE', 'ROTATION_REQUIRED', 'REVOKED', 'EXPIRED');
CREATE TYPE "AuthKeyPurpose" AS ENUM ('OPAQUE_SERVER_SETUP', 'SERVER_SIGNING', 'KEK');
CREATE TYPE "AuthKeyStatus" AS ENUM ('ACTIVE', 'RETIRING', 'RETIRED');

CREATE TABLE "UserCredential" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "authScheme" "AuthScheme" NOT NULL DEFAULT 'LEGACY_SCRYPT',
  "opaqueRecord" BYTEA,
  "opaqueKeyId" VARCHAR(80),
  "credentialVersion" INTEGER NOT NULL DEFAULT 0,
  "migratedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "UserCredential_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "UserCredential_userId_key" ON "UserCredential"("userId");
CREATE INDEX "UserCredential_authScheme_updatedAt_idx" ON "UserCredential"("authScheme", "updatedAt");
ALTER TABLE "UserCredential" ADD CONSTRAINT "UserCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "OpaqueServerKeyVersion" (
  "id" VARCHAR(80) NOT NULL,
  "purpose" "AuthKeyPurpose" NOT NULL,
  "status" "AuthKeyStatus" NOT NULL DEFAULT 'ACTIVE',
  "algorithm" VARCHAR(80) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "activatedAt" TIMESTAMPTZ(3),
  "retiredAt" TIMESTAMPTZ(3),
  CONSTRAINT "OpaqueServerKeyVersion_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OpaqueServerKeyVersion_purpose_status_idx" ON "OpaqueServerKeyVersion"("purpose", "status");

ALTER TABLE "AuthSession" ADD COLUMN "deviceId" UUID;
ALTER TABLE "AuthSession" ADD COLUMN "credentialVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "AuthSession" ADD COLUMN "revokedAt" TIMESTAMPTZ(3);

CREATE TABLE "AuthDevice" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "publicKeySpki" BYTEA NOT NULL,
  "algorithm" VARCHAR(40) NOT NULL DEFAULT 'ECDSA_P256_SHA256',
  "status" "AuthDeviceStatus" NOT NULL DEFAULT 'ACTIVE',
  "credentialVersion" INTEGER NOT NULL DEFAULT 0,
  "label" VARCHAR(100),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMPTZ(3),
  "revokedAt" TIMESTAMPTZ(3),
  CONSTRAINT "AuthDevice_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuthDevice_userId_status_createdAt_idx" ON "AuthDevice"("userId", "status", "createdAt");
ALTER TABLE "AuthDevice" ADD CONSTRAINT "AuthDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "AuthDevice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "AuthSession_deviceId_revokedAt_idx" ON "AuthSession"("deviceId", "revokedAt");

CREATE TABLE "RecoveryChallenge" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "sessionId" UUID NOT NULL,
  "deviceId" UUID NOT NULL,
  "nonceHash" VARCHAR(64) NOT NULL,
  "purpose" VARCHAR(40) NOT NULL DEFAULT 'DEVICE_RECOVERY',
  "status" "AuthChallengeStatus" NOT NULL DEFAULT 'PENDING',
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "consumedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RecoveryChallenge_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RecoveryChallenge_nonceHash_key" ON "RecoveryChallenge"("nonceHash");
CREATE INDEX "RecoveryChallenge_sessionId_status_expiresAt_idx" ON "RecoveryChallenge"("sessionId", "status", "expiresAt");
CREATE INDEX "RecoveryChallenge_deviceId_status_expiresAt_idx" ON "RecoveryChallenge"("deviceId", "status", "expiresAt");
CREATE INDEX "RecoveryChallenge_expiresAt_idx" ON "RecoveryChallenge"("expiresAt");
ALTER TABLE "RecoveryChallenge" ADD CONSTRAINT "RecoveryChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RecoveryChallenge" ADD CONSTRAINT "RecoveryChallenge_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AuthSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RecoveryChallenge" ADD CONSTRAINT "RecoveryChallenge_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "AuthDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "SecureChannel" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "sessionId" UUID NOT NULL,
  "deviceId" UUID NOT NULL,
  "keyVersion" VARCHAR(80) NOT NULL,
  "wrappedTrafficKeys" BYTEA NOT NULL,
  "noncePrefixClient" BYTEA NOT NULL,
  "noncePrefixServer" BYTEA NOT NULL,
  "status" "SecureChannelStatus" NOT NULL DEFAULT 'ACTIVE',
  "policyVersion" INTEGER NOT NULL DEFAULT 1,
  "requestCount" BIGINT NOT NULL DEFAULT 0,
  "bytesClientToServer" BIGINT NOT NULL DEFAULT 0,
  "bytesServerToClient" BIGINT NOT NULL DEFAULT 0,
  "lastActivityAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "revokedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SecureChannel_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SecureChannel_sessionId_status_expiresAt_idx" ON "SecureChannel"("sessionId", "status", "expiresAt");
CREATE INDEX "SecureChannel_deviceId_status_expiresAt_idx" ON "SecureChannel"("deviceId", "status", "expiresAt");
CREATE INDEX "SecureChannel_userId_status_expiresAt_idx" ON "SecureChannel"("userId", "status", "expiresAt");
ALTER TABLE "SecureChannel" ADD CONSTRAINT "SecureChannel_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SecureChannel" ADD CONSTRAINT "SecureChannel_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AuthSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SecureChannel" ADD CONSTRAINT "SecureChannel_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "AuthDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AuthAuditEvent" (
  "id" UUID NOT NULL,
  "userId" UUID,
  "sessionId" UUID,
  "deviceId" UUID,
  "eventType" VARCHAR(80) NOT NULL,
  "result" VARCHAR(24) NOT NULL,
  "metadata" JSONB,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuthAuditEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuthAuditEvent_userId_createdAt_idx" ON "AuthAuditEvent"("userId", "createdAt");
CREATE INDEX "AuthAuditEvent_eventType_createdAt_idx" ON "AuthAuditEvent"("eventType", "createdAt");
ALTER TABLE "AuthAuditEvent" ADD CONSTRAINT "AuthAuditEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
