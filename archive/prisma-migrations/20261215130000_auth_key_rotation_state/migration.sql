-- Add a non-active staging state for newly prepared key material.
ALTER TYPE "AuthKeyStatus" ADD VALUE 'PREPARED';

CREATE TYPE "AuthKeyRotationStatus" AS ENUM (
  'PREPARING',
  'READY_TO_SWITCH',
  'SWITCHING',
  'RECONCILING',
  'ACTIVE',
  'REWRAPPING',
  'READY_TO_RETIRE',
  'RETIRED',
  'ABORTED'
);

CREATE TABLE "AuthKeyRotation" (
  "id" UUID NOT NULL,
  "oldKekId" VARCHAR(80) NOT NULL,
  "newKekId" VARCHAR(80) NOT NULL,
  "status" "AuthKeyRotationStatus" NOT NULL DEFAULT 'PREPARING',
  "failureCode" VARCHAR(80),
  "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  "completedAt" TIMESTAMPTZ(3),
  CONSTRAINT "AuthKeyRotation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AuthKeyRotation_distinct_keks_check" CHECK ("oldKekId" <> "newKekId"),
  CONSTRAINT "AuthKeyRotation_oldKekId_fkey"
    FOREIGN KEY ("oldKekId") REFERENCES "OpaqueServerKeyVersion"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "AuthKeyRotation_newKekId_fkey"
    FOREIGN KEY ("newKekId") REFERENCES "OpaqueServerKeyVersion"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "AuthKeyRotation_status_startedAt_idx"
  ON "AuthKeyRotation"("status", "startedAt");
CREATE INDEX "AuthKeyRotation_oldKekId_idx"
  ON "AuthKeyRotation"("oldKekId");
CREATE INDEX "AuthKeyRotation_newKekId_idx"
  ON "AuthKeyRotation"("newKekId");

-- Only one non-terminal rotation may exist at a time. Retired and aborted
-- operations remain as immutable history and do not block future rotations.
CREATE UNIQUE INDEX "AuthKeyRotation_one_in_flight_key"
  ON "AuthKeyRotation" ((1))
  WHERE "status" NOT IN ('RETIRED', 'ABORTED');
