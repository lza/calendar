CREATE TABLE "ChinaFestival" (
  "id" UUID NOT NULL,
  "country" VARCHAR(2) NOT NULL DEFAULT 'CN',
  "key" VARCHAR(60) NOT NULL,
  "name" VARCHAR(50) NOT NULL,
  "dateRule" JSONB NOT NULL,
  "description" VARCHAR(300),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ChinaFestival_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ChinaFestival_country_key_key" ON "ChinaFestival"("country", "key");
CREATE INDEX "ChinaFestival_country_isActive_sortOrder_idx" ON "ChinaFestival"("country", "isActive", "sortOrder");
