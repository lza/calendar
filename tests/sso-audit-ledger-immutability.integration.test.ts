import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { test } from "node:test";

const url = process.env["SSO_DATABASE_URL"];
const expectedTestUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const options = { skip: !url, timeout: 30_000 };

function isPermissionDenied(error: unknown): boolean {
  let current: unknown = error;
  while (current instanceof Error) {
    if ("code" in current && current.code === "42501") return true;
    current = "cause" in current ? current.cause : undefined;
  }
  return false;
}

test(
  "sso_runtime can append/read AuthAuditEvent but cannot mutate, truncate or alter it",
  options,
  async () => {
    assert.ok(url);
    assert.equal(process.env["DATABASE_ENVIRONMENT"], "test");
    assert.ok(expectedTestUrl);
    const target = new URL(url);
    const expected = new URL(expectedTestUrl);
    assert.equal(target.hostname, expected.hostname);
    assert.equal(target.port, expected.port);
    assert.equal(target.pathname, expected.pathname);
    assert.ok(["localhost", "127.0.0.1", "::1"].includes(target.hostname));
    assert.ok(target.pathname.slice(1).endsWith("_test"));
    assert.equal(decodeURIComponent(target.username), "sso_runtime");
    const client = new pg.Client({
      connectionString: url,
      connectionTimeoutMillis: 5000,
      application_name: "carve-time-sso-audit-ledger-immutability-test",
    });

    try {
      await client.connect();
      await client.query("BEGIN");

      const identity = await client.query(`
        SELECT current_user AS runtime_role, pg_get_userbyid(audit.relowner) AS table_owner,
          runtime.rolsuper AS runtime_superuser, runtime.rolbypassrls AS runtime_bypassrls,
          runtime.rolinherit AS runtime_inherit,
          has_table_privilege(current_user, audit.oid, 'SELECT') AS can_select,
          has_table_privilege(current_user, audit.oid, 'INSERT') AS can_insert,
          has_table_privilege(current_user, audit.oid, 'UPDATE') AS can_update,
          has_table_privilege(current_user, audit.oid, 'DELETE') AS can_delete,
          has_table_privilege(current_user, audit.oid, 'TRUNCATE') AS can_truncate,
          has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_objects,
          has_table_privilege(current_user, 'public."User"', 'SELECT') AS can_read_user,
          has_table_privilege(current_user, 'public."User"', 'INSERT') AS can_insert_user,
          pg_has_role(current_user, 'calendar_migrator', 'MEMBER') AS is_migration_member
        FROM pg_class audit JOIN pg_namespace schema ON schema.oid = audit.relnamespace
        JOIN pg_roles runtime ON runtime.rolname = current_user
        WHERE schema.nspname = 'public' AND audit.relname = 'AuthAuditEvent'
      `);
      const role = identity.rows[0];

      assert.ok(role);
      assert.equal(role.runtime_role, "sso_runtime");
      assert.equal(role.table_owner, "calendar_migrator");
      assert.equal(role.runtime_superuser, false);
      assert.equal(role.runtime_bypassrls, false);
      assert.equal(role.runtime_inherit, false);
      assert.equal(role.can_select, true);
      assert.equal(role.can_insert, true);
      assert.equal(role.can_update, false);
      assert.equal(role.can_delete, false);
      assert.equal(role.can_truncate, false);
      assert.equal(role.can_create_objects, false);
      assert.equal(role.can_read_user, false);
      assert.equal(role.can_insert_user, false);
      assert.equal(role.is_migration_member, false);

      const id = randomUUID();
      await client.query(
        `
          INSERT INTO public."AuthAuditEvent" ("id", "eventType", "result", "metadata")
          VALUES ($1::uuid, $2, 'SUCCESS', $3::jsonb)
        `,
        [id, "SSO_RUNTIME_ACL_TEST", JSON.stringify({ purpose: "append-only-runtime-acceptance" })],
      );
      const persisted = await client.query(
        'SELECT "id" FROM public."AuthAuditEvent" WHERE "id" = $1::uuid',
        [id],
      );
      assert.equal(persisted.rows[0]?.id, id);

      const denied = async (name: string, statement: string): Promise<void> => {
        await client.query("SAVEPOINT " + name);
        let rejected = false;
        try {
          await client.query(statement);
        } catch (error) {
          rejected = isPermissionDenied(error);
        }
        await client.query("ROLLBACK TO SAVEPOINT " + name);
        await client.query("RELEASE SAVEPOINT " + name);
        assert.equal(rejected, true, name + " must be rejected by PostgreSQL ACL");
      };

      await denied(
        "deny_update",
        `UPDATE public."AuthAuditEvent" SET "result" = 'TAMPERED' WHERE "id" = '${id}'::uuid`,
      );
      await denied(
        "deny_delete",
        `DELETE FROM public."AuthAuditEvent" WHERE "id" = '${id}'::uuid`,
      );
      await denied("deny_truncate", 'TRUNCATE TABLE public."AuthAuditEvent"');
      await denied(
        "deny_alter",
        'ALTER TABLE public."AuthAuditEvent" ADD COLUMN "runtime_tamper_probe" text',
      );
      await denied("deny_drop", 'DROP TABLE public."AuthAuditEvent"');
      await client.query("ROLLBACK");
    } finally {
      await client.end();
    }
  },
);
