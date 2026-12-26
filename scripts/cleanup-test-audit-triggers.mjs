import process from "node:process";
import pg from "pg";
import { assertSamePostgresTarget } from "./maintenance-db-target.mjs";

const expectedRaw = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL?.trim();
if (!expectedRaw) process.exit(0);
if (process.env.DATABASE_ENVIRONMENT !== "test") {
  throw new Error("Test trigger cleanup requires DATABASE_ENVIRONMENT=test.");
}
const runtimeRaw = process.env.DATABASE_URL?.trim();
const migrationRaw = process.env.MIGRATION_DATABASE_URL?.trim();
if (!runtimeRaw || !migrationRaw) throw new Error("Test trigger cleanup requires both runtime and migration database URLs.");
const runtime = new URL(runtimeRaw);
const migration = new URL(migrationRaw);
if (decodeURIComponent(runtime.username) !== "calendar_runtime"
  || decodeURIComponent(migration.username) !== "calendar_migrator") {
  throw new Error("Test trigger cleanup requires the separated runtime and migration roles.");
}
assertSamePostgresTarget(expectedRaw, runtimeRaw);
assertSamePostgresTarget(expectedRaw, migrationRaw);

const client = new pg.Client({ connectionString: migrationRaw, connectionTimeoutMillis: 5000, application_name: "carve-time-test-trigger-cleanup" });
try {
  await client.connect();
  const identity = await client.query("SELECT current_database() AS database_name");
  if (identity.rows[0]?.database_name !== decodeURIComponent(new URL(expectedRaw).pathname.slice(1))) {
    throw new Error("Connected PostgreSQL database does not match the disposable test target.");
  }
  await client.query('DROP TRIGGER IF EXISTS "carve_time_test_audit_failure_insert" ON public."AuthAuditEvent"');
  await client.query('DROP TRIGGER IF EXISTS "carve_time_test_session_failure_update" ON public."AuthSession"');
  await client.query('DROP FUNCTION IF EXISTS public."carve_time_test_audit_failure"()');
  await client.query('DROP FUNCTION IF EXISTS public."carve_time_test_audit_failure_session"()');
  console.log("Temporary test-only audit failure triggers removed.");
} finally { await client.end(); }
