-- A single PostgreSQL row coordinates password-reset SMTP budget and breaker state
-- across every application instance. The row is seeded by the migration so runtime
-- requests never race to initialize it.
CREATE TABLE "PasswordResetEmailControl" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "budgetWindowStartedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT clock_timestamp(),
  "budgetCount" INTEGER NOT NULL DEFAULT 0,
  "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
  "circuitOpenedUntil" TIMESTAMPTZ(3),
  "probeLeaseUntil" TIMESTAMPTZ(3),
  "generation" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT "PasswordResetEmailControl_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PasswordResetEmailControl_singleton_id_check" CHECK ("id" = 1),
  CONSTRAINT "PasswordResetEmailControl_budget_count_check" CHECK ("budgetCount" >= 0),
  CONSTRAINT "PasswordResetEmailControl_failures_check" CHECK ("consecutiveFailures" >= 0),
  CONSTRAINT "PasswordResetEmailControl_generation_check" CHECK ("generation" >= 0)
);
INSERT INTO "PasswordResetEmailControl" ("id") VALUES (1);
