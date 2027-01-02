import pg from "pg";

const { Client } = pg;
const url = process.env.SSO_DATABASE_URL?.trim();
if (!url || decodeURIComponent(new URL(url).username) !== "sso_runtime") {
  throw new Error("SSO_DATABASE_URL must connect as sso_runtime for the maintenance ACL gate.");
}
const client = new Client({
  connectionString: url,
  connectionTimeoutMillis: 5000,
  application_name: "carve-time-sso-maintenance-acl-gate",
});
try {
  await client.connect();
  const result = await client.query(`
    SELECT current_user AS runtime_role,
      owner.rolname AS table_owner,
      has_table_privilege(current_user, rate_limit.oid, 'DELETE') AS can_delete,
      has_table_privilege(current_user, rate_limit.oid, 'SELECT') AS can_table_select,
      has_table_privilege(current_user, rate_limit.oid, 'INSERT') AS can_insert,
      has_table_privilege(current_user, rate_limit.oid, 'UPDATE') AS can_update,
      has_table_privilege(current_user, rate_limit.oid, 'TRUNCATE') AS can_truncate,
      has_table_privilege(current_user, rate_limit.oid, 'REFERENCES') AS can_references,
      has_table_privilege(current_user, rate_limit.oid, 'TRIGGER') AS can_trigger,
      has_column_privilege(current_user, rate_limit.oid, 'updatedAt', 'SELECT') AS can_select_updated_at,
      has_column_privilege(current_user, rate_limit.oid, 'key', 'SELECT') AS can_select_key,
      has_column_privilege(current_user, rate_limit.oid, 'count', 'SELECT') AS can_select_count,
      has_column_privilege(current_user, rate_limit.oid, 'windowStartedAt', 'SELECT') AS can_select_window_started_at,
      has_column_privilege(current_user, rate_limit.oid, 'updatedAt', 'INSERT') AS can_insert_updated_at,
      has_column_privilege(current_user, rate_limit.oid, 'updatedAt', 'UPDATE') AS can_update_updated_at,
      EXISTS (
        SELECT 1 FROM aclexplode(COALESCE(rate_limit.relacl, acldefault('r', rate_limit.relowner))) acl
        WHERE acl.grantee = 0
      ) AS public_has_table_privilege,
      EXISTS (
        SELECT 1 FROM pg_attribute attribute
        CROSS JOIN LATERAL aclexplode(attribute.attacl) acl
        WHERE attribute.attacl IS NOT NULL
          AND attribute.attrelid = rate_limit.oid
          AND attribute.attnum > 0 AND NOT attribute.attisdropped
          AND acl.grantee = 0
      ) AS public_has_column_privilege,
      EXISTS (
        SELECT 1 FROM pg_class other
        JOIN pg_namespace namespace ON namespace.oid = other.relnamespace
        WHERE namespace.nspname = 'public'
          AND other.relkind IN ('r','p')
          AND other.oid <> rate_limit.oid
          AND other.relname <> 'AuthAuditEvent'
          AND (
            has_table_privilege(current_user, other.oid, 'SELECT')
            OR has_table_privilege(current_user, other.oid, 'INSERT')
            OR has_table_privilege(current_user, other.oid, 'UPDATE')
            OR has_table_privilege(current_user, other.oid, 'DELETE')
            OR has_table_privilege(current_user, other.oid, 'TRUNCATE')
            OR has_table_privilege(current_user, other.oid, 'REFERENCES')
            OR has_table_privilege(current_user, other.oid, 'TRIGGER')
          )
      ) AS has_other_public_table_privileges
    FROM pg_class rate_limit
    JOIN pg_namespace namespace ON namespace.oid = rate_limit.relnamespace
    JOIN pg_roles owner ON owner.oid = rate_limit.relowner
    WHERE namespace.nspname = 'public'
      AND rate_limit.relname = 'AuthRateLimit'
      AND rate_limit.relkind IN ('r','p')
  `);
  const row = result.rows[0];
  const failures = [];
  if (!row) failures.push("public.AuthRateLimit or its owner role is missing");
  else {
    if (row.runtime_role !== "sso_runtime") failures.push("connected role is not sso_runtime");
    if (row.table_owner !== "calendar_migrator") failures.push("AuthRateLimit owner is not calendar_migrator");
    if (!row.can_delete || row.can_table_select || row.can_insert || row.can_update || row.can_truncate || row.can_references || row.can_trigger) {
      failures.push("sso_runtime table ACL must grant DELETE only");
    }
    if (!row.can_select_updated_at || row.can_select_key || row.can_select_count || row.can_select_window_started_at || row.can_insert_updated_at || row.can_update_updated_at) {
      failures.push("sso_runtime column ACL must grant SELECT(updatedAt) only");
    }
    if (row.public_has_table_privilege || row.public_has_column_privilege) failures.push("PUBLIC has AuthRateLimit table or column privileges");
    if (row.has_other_public_table_privileges) failures.push("sso_runtime has privileges on other public tables");
  }
  if (failures.length) {
    for (const failure of failures) console.error("sso_runtime: " + failure);
    throw new Error("SSO AuthRateLimit maintenance ACL gate failed.");
  }
  console.log("SSO AuthRateLimit maintenance ACL gate passed: table DELETE + column SELECT(updatedAt) only; PUBLIC denied; no other public table privileges.");
} finally {
  await client.end();
}
