-- Persist the password-reset cooldown on the user row so PostgreSQL can
-- atomically arbitrate concurrent reservations with a conditional UPDATE.
ALTER TABLE "User"
  ADD COLUMN "passwordResetRequestedAt" TIMESTAMPTZ(3);
