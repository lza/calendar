-- Independent, one-time challenge state for first-time device enrollment.
-- This table intentionally uses scalar logical references and has no physical foreign keys.
CREATE TABLE "DeviceEnrollmentChallenge" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "credentialVersion" INTEGER NOT NULL,
    "nonceHash" VARCHAR(64) NOT NULL,
    "status" "AuthChallengeStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "consumedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DeviceEnrollmentChallenge_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeviceEnrollmentChallenge_credentialVersion_nonnegative" CHECK ("credentialVersion" >= 0),
    CONSTRAINT "DeviceEnrollmentChallenge_nonceHash_sha256_hex" CHECK ("nonceHash" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "DeviceEnrollmentChallenge_consumedAt_matches_status" CHECK (("status" = 'CONSUMED') = ("consumedAt" IS NOT NULL))
);

CREATE UNIQUE INDEX "DeviceEnrollmentChallenge_nonceHash_key"
    ON "DeviceEnrollmentChallenge"("nonceHash");
CREATE INDEX "DeviceEnrollmentChallenge_userId_status_expiresAt_idx"
    ON "DeviceEnrollmentChallenge"("userId", "status", "expiresAt");
CREATE INDEX "DeviceEnrollmentChallenge_sessionId_status_expiresAt_idx"
    ON "DeviceEnrollmentChallenge"("sessionId", "status", "expiresAt");
CREATE INDEX "DeviceEnrollmentChallenge_expiresAt_idx"
    ON "DeviceEnrollmentChallenge"("expiresAt");
CREATE UNIQUE INDEX "DeviceEnrollmentChallenge_one_pending_per_session_key"
    ON "DeviceEnrollmentChallenge"("sessionId")
    WHERE "status" = 'PENDING';
