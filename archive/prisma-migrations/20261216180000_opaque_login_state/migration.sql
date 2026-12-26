-- Persist short-lived OPAQUE server login state across requests and instances.
-- The state payload is encrypted with an ephemeral DEK; only the wrapped DEK is stored.
CREATE TABLE "OpaqueLoginState" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "wrappedDek" JSONB NOT NULL,
  "nonce" BYTEA NOT NULL,
  "ciphertext" BYTEA NOT NULL,
  "authTag" BYTEA NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "consumedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OpaqueLoginState_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OpaqueLoginState_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "OpaqueLoginState_userId_expiresAt_idx"
  ON "OpaqueLoginState"("userId", "expiresAt");
CREATE INDEX "OpaqueLoginState_expiresAt_consumedAt_idx"
  ON "OpaqueLoginState"("expiresAt", "consumedAt");

-- Bound memory use from concurrent login starts: only one pending state per user.
CREATE UNIQUE INDEX "OpaqueLoginState_one_pending_per_user_idx"
  ON "OpaqueLoginState"("userId")
  WHERE "consumedAt" IS NULL;
