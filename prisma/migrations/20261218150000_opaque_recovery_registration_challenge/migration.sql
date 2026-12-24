-- Dedicated single-use registration challenges bound to an email- and factor-verified recovery.
CREATE TABLE "OpaqueRecoveryRegistrationChallenge" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "recoveryId" UUID NOT NULL,
  "credentialVersion" INTEGER NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "consumedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OpaqueRecoveryRegistrationChallenge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OpaqueRecoveryRegistrationChallenge_credentialVersion_check"
    CHECK ("credentialVersion" >= 0),
  CONSTRAINT "OpaqueRecoveryRegistrationChallenge_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "OpaqueRecoveryRegistrationChallenge_userId_recoveryId_fkey"
    FOREIGN KEY ("userId", "recoveryId")
    REFERENCES "OpaqueAccountRecovery"("userId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "OpaqueRecoveryRegistrationChallenge_userId_expiresAt_idx"
  ON "OpaqueRecoveryRegistrationChallenge"("userId", "expiresAt");
CREATE INDEX "OpaqueRecoveryRegistrationChallenge_recoveryId_expiresAt_idx"
  ON "OpaqueRecoveryRegistrationChallenge"("recoveryId", "expiresAt");
CREATE INDEX "OpaqueRecoveryRegistrationChallenge_expiresAt_consumedAt_idx"
  ON "OpaqueRecoveryRegistrationChallenge"("expiresAt", "consumedAt");

-- At most one outstanding recovery-registration challenge per recovery transaction.
CREATE UNIQUE INDEX "OpaqueRecoveryRegistrationChallenge_one_pending_per_recovery_idx"
  ON "OpaqueRecoveryRegistrationChallenge"("recoveryId")
  WHERE "consumedAt" IS NULL;
