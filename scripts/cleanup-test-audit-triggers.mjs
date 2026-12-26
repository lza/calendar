import process from "node:process";
import pg from "pg";
const url = process.env.MIGRATION_DATABASE_URL?.trim();
if (!process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL) process.exit(0);
if (!url || decodeURIComponent(new URL(url).username) !== "calendar_migrator") throw new Error("Test trigger cleanup requires calendar_migrator.");
const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5000, application_name: "carve-time-test-trigger-cleanup" });
try {
  await client.connect();
  await client.query('DROP TRIGGER IF EXISTS "carve_time_test_audit_failure_insert" ON public."AuthAuditEvent"');
  await client.query('DROP TRIGGER IF EXISTS "carve_time_test_session_failure_update" ON public."AuthSession"');
  await client.query('DROP FUNCTION IF EXISTS public."carve_time_test_audit_failure"()');
  await client.query('DROP FUNCTION IF EXISTS public."carve_time_test_audit_failure_session"()');
  console.log("Temporary test-only audit failure triggers removed.");
} finally { await client.end(); }
