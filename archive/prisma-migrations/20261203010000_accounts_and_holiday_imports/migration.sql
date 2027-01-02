CREATE TYPE "UserRole" AS ENUM ('USER', 'ADMIN');

ALTER TABLE "User"
  ADD COLUMN "email" VARCHAR(254),
  ADD COLUMN "passwordHash" TEXT,
  ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'USER';
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

CREATE TABLE "AuthSession" (
  "id" UUID NOT NULL,
  "tokenHash" VARCHAR(64) NOT NULL,
  "userId" UUID NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AuthSession_tokenHash_key" ON "AuthSession"("tokenHash");
CREATE INDEX "AuthSession_userId_expiresAt_idx" ON "AuthSession"("userId", "expiresAt");

CREATE TABLE "StatutoryRuleSet" (
  "id" UUID NOT NULL,
  "country" VARCHAR(2) NOT NULL DEFAULT 'CN',
  "schemaVersion" INTEGER NOT NULL,
  "version" VARCHAR(40) NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "legalBasis" JSONB NOT NULL,
  "effectiveFrom" DATE NOT NULL,
  "effectiveTo" DATE,
  "rules" JSONB NOT NULL,
  "sourceYaml" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "importedById" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StatutoryRuleSet_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StatutoryRuleSet_importedById_fkey" FOREIGN KEY ("importedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "StatutoryRuleSet_effective_range_check" CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom")
);
CREATE UNIQUE INDEX "StatutoryRuleSet_country_version_key" ON "StatutoryRuleSet"("country", "version");
CREATE INDEX "StatutoryRuleSet_country_isActive_effectiveFrom_idx" ON "StatutoryRuleSet"("country", "isActive", "effectiveFrom");

CREATE TABLE "AnnualHolidaySchedule" (
  "id" UUID NOT NULL,
  "country" VARCHAR(2) NOT NULL DEFAULT 'CN',
  "schemaVersion" INTEGER NOT NULL,
  "year" INTEGER NOT NULL,
  "version" VARCHAR(40) NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "notice" JSONB NOT NULL,
  "holidayPeriods" JSONB NOT NULL,
  "makeupWorkdays" JSONB NOT NULL,
  "sourceYaml" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "importedById" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AnnualHolidaySchedule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AnnualHolidaySchedule_importedById_fkey" FOREIGN KEY ("importedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "AnnualHolidaySchedule_year_check" CHECK ("year" BETWEEN 1900 AND 2100)
);
CREATE UNIQUE INDEX "AnnualHolidaySchedule_country_year_version_key" ON "AnnualHolidaySchedule"("country", "year", "version");
CREATE INDEX "AnnualHolidaySchedule_country_year_isActive_idx" ON "AnnualHolidaySchedule"("country", "year", "isActive");
