-- Dedicated OPAQUE account recovery persistence. This does not expose recovery endpoints.
CREATE TYPE "OpaqueAccountRecoveryStatus" AS ENUM (
  'PENDING_EMAIL',
  'EMAIL_VERIFIED',
  'FACTOR_VERIFIED',
  'CREDENTIAL_PREPARED',
  'COMPLETED',
  'EXPIRED',
  'REVOKED',
  'FAILED'
);

CREATE TABLE "OpaqueAccountRecovery" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "credentialVersion" INTEGER NOT NULL,
  "status" "OpaqueAccountRecoveryStatus" NOT NULL DEFAULT 'PENDING_EMAIL',
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "emailVerifiedAt" TIMESTAMPTZ(3),
  "factorVerifiedAt" TIMESTAMPTZ(3),
  "completedAt" TIMESTAMPTZ(3),
  "revokedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "OpaqueAccountRecovery_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OpaqueAccountRecovery_credentialVersion_check" CHECK ("credentialVersion" >= 0),
  CONSTRAINT "OpaqueAccountRecovery_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "OpaqueAccountRecovery_userId_id_key"
  ON "OpaqueAccountRecovery"("userId", "id");
CREATE INDEX "OpaqueAccountRecovery_userId_status_expiresAt_idx"
  ON "OpaqueAccountRecovery"("userId", "status", "expiresAt");
CREATE INDEX "OpaqueAccountRecovery_expiresAt_status_idx"
  ON "OpaqueAccountRecovery"("expiresAt", "status");
CREATE UNIQUE INDEX "OpaqueAccountRecovery_one_active_per_user_idx"
  ON "OpaqueAccountRecovery"("userId")
  WHERE "status" IN ('PENDING_EMAIL', 'EMAIL_VERIFIED', 'FACTOR_VERIFIED', 'CREDENTIAL_PREPARED');

CREATE TABLE "OpaqueAccountRecoveryToken" (
  "id" UUID NOT NULL,
  "recoveryId" UUID NOT NULL,
  "tokenHash" VARCHAR(64) NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "consumedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OpaqueAccountRecoveryToken_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OpaqueAccountRecoveryToken_recoveryId_fkey"
    FOREIGN KEY ("recoveryId") REFERENCES "OpaqueAccountRecovery"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "OpaqueAccountRecoveryToken_recoveryId_key"
  ON "OpaqueAccountRecoveryToken"("recoveryId");
CREATE UNIQUE INDEX "OpaqueAccountRecoveryToken_tokenHash_key"
  ON "OpaqueAccountRecoveryToken"("tokenHash");
CREATE INDEX "OpaqueAccountRecoveryToken_expiresAt_consumedAt_idx"
  ON "OpaqueAccountRecoveryToken"("expiresAt", "consumedAt");

CREATE TABLE "OpaqueRecoveryCode" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "credentialVersion" INTEGER NOT NULL,
  "codeHash" VARCHAR(64) NOT NULL,
  "consumedAt" TIMESTAMPTZ(3),
  "revokedAt" TIMESTAMPTZ(3),
  "consumedByRecoveryId" UUID,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OpaqueRecoveryCode_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OpaqueRecoveryCode_credentialVersion_check" CHECK ("credentialVersion" >= 0),
  CONSTRAINT "OpaqueRecoveryCode_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "OpaqueRecoveryCode_consumedByRecoveryId_fkey"
    FOREIGN KEY ("consumedByRecoveryId") REFERENCES "OpaqueAccountRecovery"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "OpaqueRecoveryCode_codeHash_key"
  ON "OpaqueRecoveryCode"("codeHash");
CREATE INDEX "OpaqueRecoveryCode_userId_credentialVersion_consumedAt_revokedAt_idx"
  ON "OpaqueRecoveryCode"("userId", "credentialVersion", "consumedAt", "revokedAt");
CREATE INDEX "OpaqueRecoveryCode_consumedByRecoveryId_idx"
  ON "OpaqueRecoveryCode"("consumedByRecoveryId");
