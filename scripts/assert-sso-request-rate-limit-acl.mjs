import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import pg from "pg";

const { Client } = pg;
const url = process.env.SSO_REQUEST_DATABASE_URL?.trim();
if (!url || decodeURIComponent(new URL(url).username) !== "sso_request_runtime") {
  throw new Error("SSO_REQUEST_DATABASE_URL must connect as sso_request_runtime for the request ACL gate.");
}
const client = new Client({
  connectionString: url,
  connectionTimeoutMillis: 5000,
  application_name: "carve-time-sso-request-rate-limit-acl-gate",
});
try {
  await client.connect();
  const result = await client.query(`
    SELECT current_user AS runtime_role,
      owner.rolname AS table_owner,
      runtime.rolsuper AS runtime_superuser,
      runtime.rolbypassrls AS runtime_bypassrls,
      runtime.rolinherit AS runtime_inherit,
      runtime.rolcreatedb AS runtime_createdb,
      runtime.rolcreaterole AS runtime_createrole,
      has_schema_privilege(current_user, 'public', 'USAGE') AS schema_usage,
      has_schema_privilege(current_user, 'public', 'CREATE') AS schema_create,
      has_table_privilege(current_user, rate_limit.oid, 'SELECT') AS can_table_select,
      has_table_privilege(current_user, rate_limit.oid, 'INSERT') AS can_table_insert,
      has_table_privilege(current_user, rate_limit.oid, 'UPDATE') AS can_table_update,
      has_table_privilege(current_user, rate_limit.oid, 'DELETE') AS can_delete,
      has_table_privilege(current_user, rate_limit.oid, 'TRUNCATE') AS can_truncate,
      has_table_privilege(current_user, rate_limit.oid, 'REFERENCES') AS can_references,
      has_table_privilege(current_user, rate_limit.oid, 'TRIGGER') AS can_trigger,
      has_column_privilege(current_user, rate_limit.oid, 'key', 'SELECT') AS select_key,
      has_column_privilege(current_user, rate_limit.oid, 'count', 'SELECT') AS select_count,
      has_column_privilege(current_user, rate_limit.oid, 'windowStartedAt', 'SELECT') AS select_window_started_at,
      has_column_privilege(current_user, rate_limit.oid, 'updatedAt', 'SELECT') AS select_updated_at,
      has_column_privilege(current_user, rate_limit.oid, 'key', 'INSERT') AS insert_key,
      has_column_privilege(current_user, rate_limit.oid, 'count', 'INSERT') AS insert_count,
      has_column_privilege(current_user, rate_limit.oid, 'windowStartedAt', 'INSERT') AS insert_window_started_at,
      has_column_privilege(current_user, rate_limit.oid, 'updatedAt', 'INSERT') AS insert_updated_at,
      has_column_privilege(current_user, rate_limit.oid, 'key', 'UPDATE') AS update_key,
      has_column_privilege(current_user, rate_limit.oid, 'count', 'UPDATE') AS update_count,
      has_column_privilege(current_user, rate_limit.oid, 'windowStartedAt', 'UPDATE') AS update_window_started_at,
      has_column_privilege(current_user, rate_limit.oid, 'updatedAt', 'UPDATE') AS update_updated_at,
      EXISTS (
        SELECT 1 FROM aclexplode(COALESCE(rate_limit.relacl, acldefault('r', rate_limit.relowner))) acl
        WHERE acl.grantee = 0
      ) AS public_has_table_privilege,
      EXISTS (
        SELECT 1 FROM pg_attribute attribute
        CROSS JOIN LATERAL aclexplode(attribute.attacl) acl
        WHERE attribute.attacl IS NOT NULL AND attribute.attrelid = rate_limit.oid
          AND attribute.attnum > 0 AND NOT attribute.attisdropped AND acl.grantee = 0
      ) AS public_has_column_privilege,
      EXISTS (
        SELECT 1 FROM pg_class seq
        JOIN pg_namespace seq_schema ON seq_schema.oid = seq.relnamespace
        WHERE seq_schema.nspname = 'public' AND seq.relkind = 'S'
          AND (has_sequence_privilege(current_user, seq.oid, 'USAGE') OR has_sequence_privilege(current_user, seq.oid, 'SELECT') OR has_sequence_privilege(current_user, seq.oid, 'UPDATE'))
      ) AS has_public_sequence_privileges,
      EXISTS (
        SELECT 1 FROM pg_class other
        JOIN pg_namespace namespace ON namespace.oid = other.relnamespace
        WHERE namespace.nspname = 'public' AND other.relkind IN ('r','p')
          AND other.oid <> rate_limit.oid
          AND (
            has_table_privilege(current_user, other.oid, 'SELECT')
            OR has_table_privilege(current_user, other.oid, 'INSERT')
            OR has_table_privilege(current_user, other.oid, 'UPDATE')
            OR has_table_privilege(current_user, other.oid, 'DELETE')
            OR has_table_privilege(current_user, other.oid, 'TRUNCATE')
            OR has_table_privilege(current_user, other.oid, 'REFERENCES')
            OR has_table_privilege(current_user, other.oid, 'TRIGGER')
            OR EXISTS (
              SELECT 1 FROM pg_attribute attribute
              CROSS JOIN LATERAL aclexplode(attribute.attacl) column_acl
              WHERE attribute.attrelid = other.oid AND attribute.attnum > 0 AND NOT attribute.attisdropped
                AND column_acl.grantee = runtime.oid
            )
          )
      ) AS has_other_public_table_privileges,
      EXISTS (
        SELECT 1 FROM pg_auth_members membership
        JOIN pg_roles member ON member.oid = membership.member
        WHERE member.rolname = current_user
      ) AS has_role_membership
    FROM pg_class rate_limit
    JOIN pg_namespace namespace ON namespace.oid = rate_limit.relnamespace
    JOIN pg_roles owner ON owner.oid = rate_limit.relowner
    JOIN pg_roles runtime ON runtime.rolname = current_user
    WHERE namespace.nspname = 'public' AND rate_limit.relname = 'AuthRateLimit'
      AND rate_limit.relkind IN ('r','p')
  `);
  const row = result.rows[0];
  assert.ok(row, "public.AuthRateLimit or its owner role is missing");
  assert.equal(row.runtime_role, "sso_request_runtime");
  assert.equal(row.table_owner, "calendar_migrator");
  for (const flag of ["runtime_superuser","runtime_bypassrls","runtime_inherit","runtime_createdb","runtime_createrole","schema_create","can_table_select","can_table_insert","can_table_update","can_delete","can_truncate","can_references","can_trigger","select_updated_at","update_key","public_has_table_privilege","public_has_column_privilege","has_other_public_table_privileges","has_public_sequence_privileges","has_role_membership"]) {
    assert.equal(row[flag], false, flag + " must be false");
  }
  assert.equal(row.schema_usage, true);
  for (const flag of ["select_key","select_count","select_window_started_at","insert_key","insert_count","insert_window_started_at","insert_updated_at","update_count","update_window_started_at","update_updated_at"]) {
    assert.equal(row[flag], true, flag + " must be true");
  }

  const key = createHash("sha256").update(randomUUID()).digest("hex");
  await client.query("BEGIN");
  try {
    const sql = `
      INSERT INTO public."AuthRateLimit" ("key", "count", "windowStartedAt", "updatedAt")
      VALUES ($1, 1, NOW(), NOW())
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "AuthRateLimit"."windowStartedAt" <= NOW() - ($2 * INTERVAL '1 millisecond') THEN 1 ELSE "AuthRateLimit"."count" + 1 END,
        "windowStartedAt" = CASE WHEN "AuthRateLimit"."windowStartedAt" <= NOW() - ($2 * INTERVAL '1 millisecond') THEN NOW() ELSE "AuthRateLimit"."windowStartedAt" END,
        "updatedAt" = NOW()
      RETURNING "count", "windowStartedAt"
    `;
    const first = await client.query(sql, [key, 60000]);
    const second = await client.query(sql, [key, 60000]);
    assert.equal(first.rows[0]?.count, 1);
    assert.equal(second.rows[0]?.count, 2);
    await client.query("SAVEPOINT deny_delete");
    await assert.rejects(
      client.query('DELETE FROM public."AuthRateLimit" WHERE "key" = $1', [key]),
      (error) => error?.code === "42501",
    );
    await client.query("ROLLBACK TO SAVEPOINT deny_delete");
  } finally {
    await client.query("ROLLBACK");
  }
  console.log("SSO request AuthRateLimit ACL passed: exact column-scoped UPSERT; DELETE and unrelated table access denied.");
} finally {
  await client.end();
}
