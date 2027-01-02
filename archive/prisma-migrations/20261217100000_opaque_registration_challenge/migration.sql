-- Short-lived, single-use challenges for authenticated OPAQUE credential enrollment.
CREATE TABLE "OpaqueRegistrationChallenge" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "credentialVersion" INTEGER NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "consumedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OpaqueRegistrationChallenge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OpaqueRegistrationChallenge_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "OpaqueRegistrationChallenge_userId_expiresAt_idx"
  ON "OpaqueRegistrationChallenge"("userId", "expiresAt");
CREATE INDEX "OpaqueRegistrationChallenge_expiresAt_consumedAt_idx"
  ON "OpaqueRegistrationChallenge"("expiresAt", "consumedAt");

-- Prevent unbounded outstanding enrollment challenges for a single account.
CREATE UNIQUE INDEX "OpaqueRegistrationChallenge_one_pending_per_user_idx"
  ON "OpaqueRegistrationChallenge"("userId")
  WHERE "consumedAt" IS NULL;
