ALTER TABLE "User"
  DROP COLUMN "avatarUrl",
  ADD COLUMN "avatarData" BYTEA,
  ADD COLUMN "avatarMimeType" VARCHAR(50),
  ADD COLUMN "avatarUpdatedAt" TIMESTAMPTZ(3);
