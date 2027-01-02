import pg from "pg";

const { Client } = pg;
const identities = [
  { variable: "DATABASE_URL", role: "calendar_runtime" },
  { variable: "SSO_DATABASE_URL", role: "sso_runtime" },
];

for (const identity of identities) {
  const url = process.env[identity.variable]?.trim();
  if (!url || decodeURIComponent(new URL(url).username) !== identity.role) {
    throw new Error(
      identity.variable + " must connect as " + identity.role + " for the AuthAuditEvent ACL catalog gate.",
    );
  }

  const client = new Client({
    connectionString: url,
    connectionTimeoutMillis: 5000,
    application_name: "carve-time-audit-acl-catalog-gate-" + identity.role,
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
        migration.rolsuper AS migration_superuser,
        migration.rolbypassrls AS migration_bypassrls,
        migration.rolinherit AS migration_inherit,
        migration.rolcreatedb AS migration_createdb,
        migration.rolcreaterole AS migration_createrole,
        has_table_privilege(current_user, audit.oid, 'SELECT') AS can_select,
        has_table_privilege(current_user, audit.oid, 'INSERT') AS can_insert,
        has_table_privilege(current_user, audit.oid, 'UPDATE') AS can_update,
        has_table_privilege(current_user, audit.oid, 'DELETE') AS can_delete,
        has_table_privilege(current_user, audit.oid, 'TRUNCATE') AS can_truncate,
        has_table_privilege(current_user, audit.oid, 'REFERENCES') AS can_references,
        has_table_privilege(current_user, audit.oid, 'TRIGGER') AS can_trigger,
        has_schema_privilege(current_user, 'public', 'USAGE') AS schema_usage,
        has_schema_privilege(current_user, 'public', 'CREATE') AS schema_create,
        pg_has_role(current_user, owner.oid, 'MEMBER') AS inherits_table_owner,
        pg_get_userbyid(db_info.datdba) AS database_owner,
        EXISTS (
          SELECT 1 FROM pg_auth_members membership
          WHERE membership.member = runtime.oid
        ) AS has_any_role_membership,
        EXISTS (
          SELECT 1 FROM pg_auth_members membership
          WHERE membership.member = migration.oid
        ) AS migration_has_membership,
        EXISTS (
          SELECT 1
          FROM aclexplode(COALESCE(audit.relacl, acldefault('r', audit.relowner))) acl
          WHERE acl.grantee = 0
            AND acl.privilege_type IN ('UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')
        ) AS public_can_mutate,
        EXISTS (
          SELECT 1
          FROM aclexplode(COALESCE(audit.relacl, acldefault('r', audit.relowner))) acl
          WHERE acl.grantee = 0
        ) AS public_has_any_privilege,
        EXISTS (
          SELECT 1
          FROM pg_class other
          JOIN pg_namespace other_schema ON other_schema.oid = other.relnamespace
          WHERE other_schema.nspname = 'public'
            AND other.relkind IN ('r', 'p')
            AND other.oid <> audit.oid
            AND other.relname <> 'AuthRateLimit'
            AND (
              has_table_privilege(current_user, other.oid, 'SELECT')
              OR has_table_privilege(current_user, other.oid, 'INSERT')
              OR has_table_privilege(current_user, other.oid, 'UPDATE')
              OR has_table_privilege(current_user, other.oid, 'DELETE')
              OR has_table_privilege(current_user, other.oid, 'TRUNCATE')
            )
        ) AS runtime_has_other_table_privileges
      FROM pg_class audit
      JOIN pg_namespace schema ON schema.oid = audit.relnamespace
      JOIN pg_roles owner ON owner.oid = audit.relowner
      JOIN pg_roles runtime ON runtime.rolname = current_user
      JOIN pg_roles migration ON migration.rolname = 'calendar_migrator'
      JOIN pg_database db_info ON db_info.datname = current_database()
      WHERE schema.nspname = 'public'
        AND audit.relname = 'AuthAuditEvent'
        AND audit.relkind IN ('r', 'p')
    `);

    const row = result.rows[0];
    const failures = [];
    if (!row) {
      failures.push("AuthAuditEvent table or migration/runtime roles are missing");
    } else {
      if (row.runtime_role !== identity.role) failures.push("connected role is not " + identity.role);
      if (row.table_owner !== "calendar_migrator") failures.push("AuthAuditEvent owner is not calendar_migrator");
      if (row.runtime_superuser || row.runtime_bypassrls) failures.push("runtime role has superuser/BYPASSRLS privilege");
      if (row.migration_superuser || row.migration_bypassrls) failures.push("migration role has superuser/BYPASSRLS privilege");
      if (
        row.runtime_inherit ||
        row.has_any_role_membership ||
        row.inherits_table_owner ||
        row.migration_has_membership ||
        row.migration_inherit
      ) {
        failures.push("runtime/migration role inherits another role or owner privileges");
      }
      if (
        row.runtime_createdb ||
        row.runtime_createrole ||
        row.migration_createdb ||
        row.migration_createrole
      ) {
        failures.push("runtime/migration role has database/role administration privileges");
      }
      if (row.database_owner === identity.role || row.database_owner === "calendar_migrator") {
        failures.push("runtime/migration role must not own the database");
      }
      if (!row.can_select || !row.can_insert) failures.push("runtime role lacks required SELECT/INSERT privileges");
      if (
        row.can_update ||
        row.can_delete ||
        row.can_truncate ||
        row.can_references ||
        row.can_trigger ||
        row.public_can_mutate ||
        row.public_has_any_privilege
      ) {
        failures.push("runtime/PUBLIC has forbidden mutation or PUBLIC has any table privilege");
      }
      if (identity.role === "sso_runtime" && row.runtime_has_other_table_privileges) {
        failures.push("sso_runtime has privileges on tables outside the approved AuthAuditEvent/AuthRateLimit set");
      }
      if (!row.schema_usage || row.schema_create) failures.push("runtime schema privileges are not least-privilege");
    }

    if (failures.length) {
      for (const failure of failures) console.error(identity.role + ": " + failure);
      throw new Error("AuthAuditEvent PostgreSQL ACL catalog gate failed for " + identity.role + ".");
    }
    console.log(
      "AuthAuditEvent ACL catalog gate passed for " +
        identity.role +
        ": SELECT+INSERT only; no mutation, DDL, owner or inherited privileges.",
    );
  } finally {
    await client.end();
  }
}
