import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { test } from "node:test";
import { authAuditEvent } from "../lib/db/auth-audit-event";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const options = { skip: !databaseUrl, timeout: 30_000 };
function hasPermissionDenied(error: unknown): boolean {
  let current: unknown = error;
  while (current instanceof Error) { if ("code" in current && (current as Error & { code?: string }).code === "42501") return true; current = (current as Error & { cause?: unknown }).cause; }
  return false;
}
test("calendar_runtime can append/read audit events but cannot mutate or truncate the ledger", options, async () => {
  await withRollbackTransaction(testDb, async (tx) => {
    const identity = await tx.execute(sql`
      SELECT current_user AS runtime_role, pg_get_userbyid(audit.relowner) AS table_owner,
        runtime.rolsuper AS runtime_superuser, runtime.rolbypassrls AS runtime_bypassrls, runtime.rolinherit AS runtime_inherit,
        has_table_privilege(current_user, audit.oid, 'SELECT') AS can_select,
        has_table_privilege(current_user, audit.oid, 'INSERT') AS can_insert,
        has_table_privilege(current_user, audit.oid, 'UPDATE') AS can_update,
        has_table_privilege(current_user, audit.oid, 'DELETE') AS can_delete,
        has_table_privilege(current_user, audit.oid, 'TRUNCATE') AS can_truncate,
        has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_objects,
        pg_has_role(current_user, 'calendar_migrator', 'MEMBER') AS is_migration_member
      FROM pg_class audit JOIN pg_namespace schema ON schema.oid = audit.relnamespace
      JOIN pg_roles runtime ON runtime.rolname = current_user
      WHERE schema.nspname = 'public' AND audit.relname = 'AuthAuditEvent'
    `);
    const role = identity.rows[0] as Record<string, unknown> | undefined;
    assert.ok(role);
    assert.equal(role["runtime_role"], "calendar_runtime"); assert.equal(role["table_owner"], "calendar_migrator");
    assert.equal(role["runtime_superuser"], false); assert.equal(role["runtime_bypassrls"], false); assert.equal(role["runtime_inherit"], false);
    assert.equal(role["can_select"], true); assert.equal(role["can_insert"], true);
    assert.equal(role["can_update"], false); assert.equal(role["can_delete"], false); assert.equal(role["can_truncate"], false);
    assert.equal(role["can_create_objects"], false); assert.equal(role["is_migration_member"], false);
    const id = randomUUID();
    await tx.insert(authAuditEvent).values({ id, eventType: "AUDIT_IMMUTABILITY_TEST", result: "SUCCESS", metadata: { purpose: "runtime-acl-regression" } });
    const [persisted] = await tx.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(eq(authAuditEvent.id, id), eq(authAuditEvent.eventType, "AUDIT_IMMUTABILITY_TEST")));
    assert.equal(persisted?.id, id);
    const denied = async (statement: SQL) => assert.rejects(tx.transaction(async (savepoint) => { await savepoint.execute(statement); }), hasPermissionDenied);
    await denied(sql`UPDATE "AuthAuditEvent" SET "result" = 'TAMPERED' WHERE "id" = ${id}::uuid`);
    await denied(sql`DELETE FROM "AuthAuditEvent" WHERE "id" = ${id}::uuid`);
    await denied(sql`TRUNCATE TABLE "AuthAuditEvent"`);
    await denied(sql`ALTER TABLE "AuthAuditEvent" ADD COLUMN "runtime_tamper_probe" text`);
    await denied(sql`DROP TABLE "AuthAuditEvent"`);
  });
});
