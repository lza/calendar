import { before } from "node:test";
import { sql } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "../../lib/db/client";
import { Client } from "pg";

type Options = { table?: "AuthAuditEvent" | "AuthSession"; operation?: "INSERT" | "UPDATE"; userId: string; eventType?: string; failWhenRevoked?: boolean; message: string };
const auditFunction = "carve_time_test_audit_failure";
const auditTrigger = "carve_time_test_audit_failure_insert";
const sessionTrigger = "carve_time_test_session_failure_update";
const lockKey1 = 20261226, lockKey2 = 4107;

before(async () => {
  if (!process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL) return;
  const url = process.env["MIGRATION_DATABASE_URL"]?.trim();
  if (!url || decodeURIComponent(new URL(url).username) !== "calendar_migrator") throw new Error("Test-only failure triggers require calendar_migrator.");
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 5000, application_name: "carve-time-test-trigger-bootstrap" });
  try {
    await client.connect();
    await client.query("SELECT pg_advisory_lock($1, $2)", [lockKey1, lockKey2]);
    await client.query(`
      CREATE OR REPLACE FUNCTION public."${auditFunction}"() RETURNS trigger LANGUAGE plpgsql AS $body$
      DECLARE specs jsonb; spec jsonb;
      BEGIN
        specs := COALESCE(
          NULLIF(current_setting('carve_time.audit_failure', true), '')::jsonb,
          NULLIF(convert_from(decode(current_setting('carve_time.audit_failure_b64', true), 'base64'), 'UTF8'), '')::jsonb
        );
        IF specs IS NULL THEN RETURN NEW; END IF;
        IF jsonb_typeof(specs) <> 'array' THEN specs := jsonb_build_array(specs); END IF;
        FOR spec IN SELECT value FROM jsonb_array_elements(specs) AS entries(value) LOOP
          IF spec ->> 'table' = 'AuthAuditEvent'
            AND (
              spec ->> 'userId' IS NULL
              OR to_jsonb(NEW) ->> 'userId' = spec ->> 'userId'
            )
            AND (
              spec ->> 'email' IS NULL
              OR EXISTS (
                SELECT 1 FROM public."User" AS account_row
                WHERE account_row."id" = (to_jsonb(NEW) ->> 'userId')::uuid
                  AND account_row."email" = spec ->> 'email'
              )
            )
            AND to_jsonb(NEW) ->> 'eventType' = spec ->> 'eventType' THEN
            RAISE EXCEPTION '%', spec ->> 'message';
          END IF;
        END LOOP;
        RETURN NEW;
      END;
      $body$
    `);
    await client.query(`
      CREATE OR REPLACE FUNCTION public."${auditFunction}_session"() RETURNS trigger LANGUAGE plpgsql AS $body$
      DECLARE specs jsonb; spec jsonb;
      BEGIN
        specs := COALESCE(
          NULLIF(current_setting('carve_time.audit_failure', true), '')::jsonb,
          NULLIF(convert_from(decode(current_setting('carve_time.audit_failure_b64', true), 'base64'), 'UTF8'), '')::jsonb
        );
        IF specs IS NULL THEN RETURN NEW; END IF;
        IF jsonb_typeof(specs) <> 'array' THEN specs := jsonb_build_array(specs); END IF;
        FOR spec IN SELECT value FROM jsonb_array_elements(specs) AS entries(value) LOOP
          IF spec ->> 'table' = 'AuthSession'
            AND to_jsonb(NEW) ->> 'userId' = spec ->> 'userId'
            AND to_jsonb(NEW) ->> 'revokedAt' IS NOT NULL THEN
            RAISE EXCEPTION '%', spec ->> 'message';
          END IF;
        END LOOP;
        RETURN NEW;
      END;
      $body$
    `);
    const auditExists = await client.query("SELECT 1 FROM pg_trigger WHERE tgname = $1 AND NOT tgisinternal", [auditTrigger]);
    if (!auditExists.rowCount) await client.query(`CREATE TRIGGER "${auditTrigger}" BEFORE INSERT ON public."AuthAuditEvent" FOR EACH ROW EXECUTE FUNCTION public."${auditFunction}"()`);
    const sessionExists = await client.query("SELECT 1 FROM pg_trigger WHERE tgname = $1 AND NOT tgisinternal", [sessionTrigger]);
    if (!sessionExists.rowCount) await client.query(`CREATE TRIGGER "${sessionTrigger}" BEFORE UPDATE ON public."AuthSession" FOR EACH ROW EXECUTE FUNCTION public."${auditFunction}_session"()`);
  } finally {
    await client.query("SELECT pg_advisory_unlock($1, $2)", [lockKey1, lockKey2]).catch(() => undefined);
    await client.end();
  }
});

type Executor = Database | DatabaseTransaction;
export async function installAuditFailureTrigger(db: Executor, options: Options): Promise<void> {
  const table = options.table ?? "AuthAuditEvent", operation = options.operation ?? "INSERT";
  if (!/^[0-9a-f-]{36}$/i.test(options.userId)) throw new Error("Failure fixture userId must be a UUID.");
  if (table === "AuthAuditEvent" && (operation !== "INSERT" || !options.eventType || !/^[A-Z0-9_]+$/.test(options.eventType))) throw new Error("AuthAuditEvent failure injection requires INSERT and a canonical event type.");
  if (table === "AuthSession" && (operation !== "UPDATE" || !options.failWhenRevoked)) throw new Error("AuthSession failure injection only supports revokedAt UPDATE.");
  await db.execute(sql`SELECT set_config('carve_time.audit_failure', ${JSON.stringify({
    table, userId: options.userId, eventType: options.eventType ?? null, message: options.message,
  })}, true)`);
}
