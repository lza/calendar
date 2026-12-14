ALTER TABLE "User"
  ADD COLUMN "nickname" VARCHAR(40),
  ADD COLUMN "avatarUrl" VARCHAR(2048);

UPDATE "User"
SET "nickname" = COALESCE(NULLIF(split_part("email", '@', 1), ''), '用户')
WHERE "nickname" IS NULL;

ALTER TABLE "User"
  ALTER COLUMN "nickname" SET NOT NULL,
  ALTER COLUMN "nickname" SET DEFAULT '用户';
