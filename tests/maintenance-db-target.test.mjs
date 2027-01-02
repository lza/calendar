import assert from "node:assert/strict";
import { test } from "node:test";
import { assertSamePostgresTarget } from "../scripts/maintenance-db-target.mjs";

const expected = "postgresql://calendar_runtime:runtime-secret@127.0.0.1:5432/calendar_auth_test";

test("same PostgreSQL host, port and database are accepted even with a different role/password", () => {
  assert.doesNotThrow(() => assertSamePostgresTarget(
    expected,
    "postgresql://calendar_migrator:migration-secret@127.0.0.1:5432/calendar_auth_test",
  ));
});

test("different database names are rejected", () => {
  assert.throws(
    () => assertSamePostgresTarget(expected, "postgresql://calendar_migrator:x@127.0.0.1:5432/calendar_production"),
    /target identity does not match/,
  );
});

test("different hosts and ports are rejected", () => {
  assert.throws(
    () => assertSamePostgresTarget(expected, "postgresql://calendar_migrator:x@db.internal:5432/calendar_auth_test"),
    /target identity does not match/,
  );
  assert.throws(
    () => assertSamePostgresTarget(expected, "postgresql://calendar_migrator:x@127.0.0.1:5544/calendar_auth_test"),
    /target identity does not match/,
  );
});

test("invalid PostgreSQL URLs are rejected", () => {
  assert.throws(() => assertSamePostgresTarget(expected, "not-a-url"), /URLs must be valid/);
});
