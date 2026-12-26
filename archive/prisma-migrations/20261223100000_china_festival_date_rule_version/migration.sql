-- Version the JSONB dateRule payload so readers can validate and fail closed on unknown formats.
ALTER TABLE "ChinaFestival"
  ADD COLUMN "dateRuleSchemaVersion" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "ChinaFestival"
  ADD CONSTRAINT "ChinaFestival_dateRuleSchemaVersion_check"
  CHECK ("dateRuleSchemaVersion" > 0);
