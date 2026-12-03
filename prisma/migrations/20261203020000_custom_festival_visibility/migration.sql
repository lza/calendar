-- Admin-created custom festivals are shared with all ordinary users.
-- Ordinary users' existing festivals remain private to their owner.
CREATE TYPE "CustomFestivalScope" AS ENUM ('PERSONAL', 'PUBLIC');

ALTER TABLE "CustomFestival"
  ADD COLUMN "scope" "CustomFestivalScope" NOT NULL DEFAULT 'PERSONAL';

-- Promote existing festivals owned by administrators to the public scope.
UPDATE "CustomFestival" AS festival
SET "scope" = 'PUBLIC'
FROM "User" AS account
WHERE festival."userId" = account."id"
  AND account."role" = 'ADMIN';

CREATE INDEX "CustomFestival_scope_startDate_idx"
  ON "CustomFestival"("scope", "startDate");

CREATE INDEX "CustomFestival_scope_endDate_idx"
  ON "CustomFestival"("scope", "endDate");
