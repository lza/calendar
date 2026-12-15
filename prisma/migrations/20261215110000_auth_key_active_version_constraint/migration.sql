-- A key purpose may have at most one active version at a time.
-- This is a partial unique index because Prisma schema syntax cannot express
-- PostgreSQL partial indexes; keep this SQL migration as the source of truth.
CREATE UNIQUE INDEX "OpaqueServerKeyVersion_one_active_per_purpose_key"
  ON "OpaqueServerKeyVersion" ("purpose")
  WHERE "status" = 'ACTIVE';
