import assert from "node:assert/strict";
import { test } from "node:test";
import { validateDatabaseTarget } from "../lib/database-target";

const localDev = {
  DATABASE_URL: "postgresql://calendar_runtime:secret@localhost:5432/calendar?schema=public",
  MIGRATION_DATABASE_URL: "postgresql://calendar_migrator:migration-secret@localhost:5432/calendar?schema=public",
  DATABASE_ENVIRONMENT: "development",
};

test("database commands reject a missing DATABASE_URL", () => {
  assert.throws(
    () => validateDatabaseTarget({ DATABASE_ENVIRONMENT: "development" }, "development"),
    /DATABASE_URL is required/,
  );
});

test("development migrations require an explicitly labeled local database", () => {
  assert.equal(validateDatabaseTarget(localDev, "development").databaseName, "calendar");
  assert.throws(
    () => validateDatabaseTarget({ ...localDev, DATABASE_ENVIRONMENT: "production" }, "development"),
    /explicitly labeled local PostgreSQL/,
  );
  assert.throws(
    () => validateDatabaseTarget({ ...localDev, DATABASE_URL: "postgresql://calendar_runtime:secret@db.example.com:5432/calendar" }, "development"),
    /restricted to an explicitly labeled local PostgreSQL/,
  );
  assert.throws(
    () => validateDatabaseTarget({ ...localDev, DATABASE_URL: "postgresql://calendar_runtime:secret@localhost:5432/calendar_test" }, "development"),
    /cannot be used as the development database/,
  );
});

test("database reset requires exact target confirmation and rejects production", () => {
  assert.throws(
    () => validateDatabaseTarget(localDev, "reset"),
    /DATABASE_RESET_CONFIRMATION/,
  );
  assert.equal(
    validateDatabaseTarget({ ...localDev, DATABASE_RESET_CONFIRMATION: "calendar" }, "reset").databaseName,
    "calendar",
  );
  assert.throws(
    () => validateDatabaseTarget({
      ...localDev,
      DATABASE_ENVIRONMENT: "production",
      DATABASE_RESET_CONFIRMATION: "calendar",
    }, "reset"),
    /forbidden for production/,
  );
});

test("test reset requires a dedicated *_test database and exact test URL", () => {
  const testUrl = "postgresql://calendar_runtime:secret@localhost:5432/calendar_auth_test?schema=public";
  const migrationTestUrl = "postgresql://calendar_migrator:migration-secret@localhost:5432/calendar_auth_test?schema=public";
  const env = {
    DATABASE_URL: testUrl,
    MIGRATION_DATABASE_URL: migrationTestUrl,
    AUTH_PERSISTENCE_TEST_DATABASE_URL: testUrl,
    DATABASE_ENVIRONMENT: "test",
    DATABASE_RESET_CONFIRMATION: "calendar_auth_test",
  };
  assert.equal(validateDatabaseTarget(env, "reset").databaseName, "calendar_auth_test");
  const otherTestUrl = "postgresql://calendar_runtime:secret@localhost:5432/other_calendar_test?schema=public";
  assert.throws(
    () => validateDatabaseTarget({
      ...env,
      DATABASE_URL: otherTestUrl,
      MIGRATION_DATABASE_URL: "postgresql://calendar_migrator:migration-secret@localhost:5432/other_calendar_test?schema=public",
      AUTH_PERSISTENCE_TEST_DATABASE_URL: testUrl,
      DATABASE_RESET_CONFIRMATION: "other_calendar_test",
    }, "reset"),
    /exactly match AUTH_PERSISTENCE_TEST_DATABASE_URL/,
  );
  assert.throws(
    () => validateDatabaseTarget({ ...env, DATABASE_URL: "postgresql://calendar_runtime:secret@localhost:5432/calendar", MIGRATION_DATABASE_URL: "postgresql://calendar_migrator:migration-secret@localhost:5432/calendar", AUTH_PERSISTENCE_TEST_DATABASE_URL: "postgresql://calendar_runtime:secret@localhost:5432/calendar", DATABASE_RESET_CONFIRMATION: "calendar" }, "reset"),
    /ending in _test/,
  );
});

test("test migrations require the dedicated test database URL", () => {
  const testUrl = "postgresql://calendar_runtime:secret@localhost:5432/calendar_auth_test";
  const migrationTestUrl = "postgresql://calendar_migrator:migration-secret@localhost:5432/calendar_auth_test";
  assert.equal(validateDatabaseTarget({
    DATABASE_URL: testUrl,
    MIGRATION_DATABASE_URL: migrationTestUrl,
    AUTH_PERSISTENCE_TEST_DATABASE_URL: testUrl,
    DATABASE_ENVIRONMENT: "test",
  }, "deploy").environment, "test");
  assert.throws(
    () => validateDatabaseTarget({
      DATABASE_URL: testUrl,
      MIGRATION_DATABASE_URL: migrationTestUrl,
      DATABASE_ENVIRONMENT: "test",
    }, "deploy"),
    /exactly match AUTH_PERSISTENCE_TEST_DATABASE_URL/,
  );
});

test("seed scripts cannot target production", () => {
  assert.throws(
    () => validateDatabaseTarget({
      DATABASE_URL: "postgresql://calendar_runtime:secret@db.example.com:5432/calendar",
      DATABASE_ENVIRONMENT: "production",
    }, "seed"),
    /blocked for production/,
  );
});

test("production reference-data seed requires exact database confirmation", () => {
  const production = {
    DATABASE_URL: "postgresql://calendar_runtime:secret@db.example.com:5432/calendar",
    DATABASE_ENVIRONMENT: "production",
  };
  assert.throws(
    () => validateDatabaseTarget(production, "seed-reference"),
    /DATABASE_SEED_CONFIRMATION/,
  );
  assert.equal(
    validateDatabaseTarget({
      ...production,
      DATABASE_SEED_CONFIRMATION: "calendar",
    }, "seed-reference").databaseName,
    "calendar",
  );
});
