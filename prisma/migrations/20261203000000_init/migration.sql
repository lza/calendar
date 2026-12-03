CREATE TABLE "User" (
  "id" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CalendarSettings" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "year" INTEGER NOT NULL DEFAULT 2027,
  "paperSize" VARCHAR(16) NOT NULL DEFAULT 'A4',
  "orientation" VARCHAR(16) NOT NULL DEFAULT 'landscape',
  "weekStart" VARCHAR(16) NOT NULL DEFAULT 'monday',
  "lunarFormat" VARCHAR(16) NOT NULL DEFAULT 'short',
  "showLunar" BOOLEAN NOT NULL DEFAULT TRUE,
  "showSolarTerms" BOOLEAN NOT NULL DEFAULT TRUE,
  "showFestivals" BOOLEAN NOT NULL DEFAULT TRUE,
  "showChinaHolidays" BOOLEAN NOT NULL DEFAULT TRUE,
  "showCustomFestivals" BOOLEAN NOT NULL DEFAULT TRUE,
  "themeColor" VARCHAR(7) NOT NULL DEFAULT '#6486a5',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "CalendarSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CustomFestival" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "name" VARCHAR(50) NOT NULL,
  "startDate" DATE NOT NULL,
  "endDate" DATE NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "CustomFestival_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CustomFestival_date_range_check" CHECK ("endDate" >= "startDate")
);

CREATE UNIQUE INDEX "CalendarSettings_userId_key" ON "CalendarSettings"("userId");
CREATE INDEX "CustomFestival_userId_startDate_idx" ON "CustomFestival"("userId", "startDate");
CREATE INDEX "CustomFestival_userId_endDate_idx" ON "CustomFestival"("userId", "endDate");

ALTER TABLE "CalendarSettings" ADD CONSTRAINT "CalendarSettings_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomFestival" ADD CONSTRAINT "CustomFestival_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
