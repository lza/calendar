import process from "node:process";
import pg from "pg";

const { Client } = pg;
const runtimeRaw = process.env.DATABASE_URL?.trim();
const ssoRaw = process.env.SSO_DATABASE_URL?.trim();
const ssoRequestRaw = process.env.SSO_REQUEST_DATABASE_URL?.trim();
const migrationRaw = process.env.MIGRATION_DATABASE_URL?.trim();
const adminRaw = process.env.DATABASE_ADMIN_URL?.trim();
const runtimePassword = runtimeRaw ? decodeURIComponent(new URL(runtimeRaw).password) : "";
const ssoPassword = ssoRaw ? decodeURIComponent(new URL(ssoRaw).password) : "";
const ssoRequestPassword = ssoRequestRaw ? decodeURIComponent(new URL(ssoRequestRaw).password) : "";
const migrationPassword = migrationRaw ? decodeURIComponent(new URL(migrationRaw).password) : "";
const environment = process.env.DATABASE_ENVIRONMENT;
if (!runtimeRaw || !ssoRaw || !ssoRequestRaw || !migrationRaw || !adminRaw || !runtimePassword || !ssoPassword || !ssoRequestPassword || !migrationPassword) throw new Error("Role provisioning requires DATABASE_ADMIN_URL, DATABASE_URL, SSO_DATABASE_URL, SSO_REQUEST_DATABASE_URL and MIGRATION_DATABASE_URL with passwords.");
if (!["development", "test", "production"].includes(environment ?? "")) throw new Error("DATABASE_ENVIRONMENT must explicitly identify the role provisioning target.");
const runtime = new URL(runtimeRaw), sso = new URL(ssoRaw), ssoRequest = new URL(ssoRequestRaw), migration = new URL(migrationRaw), admin = new URL(adminRaw);
const databaseName = decodeURIComponent(runtime.pathname.slice(1));
const sameTarget = (candidate) => candidate.protocol === runtime.protocol && candidate.hostname.toLowerCase() === runtime.hostname.toLowerCase() && (candidate.port || "5432") === (runtime.port || "5432") && decodeURIComponent(candidate.pathname.slice(1)) === databaseName;
if (!databaseName || !sameTarget(sso) || !sameTarget(ssoRequest) || !sameTarget(migration) || !sameTarget(admin)) throw new Error("Runtime, migration and admin URLs must identify the same PostgreSQL server and database.");
if (decodeURIComponent(runtime.username) !== "calendar_runtime" || decodeURIComponent(sso.username) !== "sso_runtime" || decodeURIComponent(ssoRequest.username) !== "sso_request_runtime" || decodeURIComponent(migration.username) !== "calendar_migrator") throw new Error("DATABASE_URL must use calendar_runtime, SSO_DATABASE_URL must use sso_runtime, SSO_REQUEST_DATABASE_URL must use sso_request_runtime and MIGRATION_DATABASE_URL must use calendar_migrator.");
if (environment === "development" && !["localhost", "127.0.0.1", "::1"].includes(runtime.hostname)) throw new Error("Development role provisioning is restricted to loopback PostgreSQL.");
if (environment === "production" && process.env.DATABASE_ROLE_PROVISION_CONFIRMATION !== databaseName) throw new Error("Production role provisioning requires DATABASE_ROLE_PROVISION_CONFIRMATION to equal the exact database name.");

const client = new Client({ connectionString: adminRaw, connectionTimeoutMillis: 5000, application_name: "carve-time-database-role-provisioning" });
const runDdl = async (statement) => client.query(statement);
const runGenerated = async (template, value) => {
  const result = await client.query("SELECT format($1::text, $2::text) AS ddl", [template, value]);
  await client.query(result.rows[0].ddl);
};
try {
  await client.connect();
  const identity = await client.query("SELECT current_database() AS database_name");
  if (identity.rows[0]?.database_name !== databaseName) throw new Error("DATABASE_ADMIN_URL connected to a different database.");
  const adminRole = await client.query("SELECT rolsuper, rolcreaterole FROM pg_roles WHERE rolname = current_user");
  if (!adminRole.rows[0] || (!adminRole.rows[0].rolsuper && !adminRole.rows[0].rolcreaterole)) throw new Error("DATABASE_ADMIN_URL must authenticate as a PostgreSQL role administrator.");
  for (const [roleName, password] of [["calendar_migrator", migrationPassword], ["calendar_runtime", runtimePassword], ["sso_runtime", ssoPassword], ["sso_request_runtime", ssoRequestPassword]]) {
    const exists = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [roleName]);
    const action = exists.rowCount === 0 ? "CREATE ROLE " : "ALTER ROLE ";
    await runGenerated(action + roleName + " WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS", password);
  }
  const quotedDatabase = '"' + databaseName.replace(/"/g, '""') + '"';
  const databaseOwner = await client.query("SELECT pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname = current_database()");
  if (["calendar_runtime", "sso_runtime"].includes(databaseOwner.rows[0]?.owner)) await runDdl("ALTER DATABASE " + quotedDatabase + " OWNER TO CURRENT_USER");
  await runDdl(`GRANT CONNECT ON DATABASE ${quotedDatabase} TO calendar_migrator, calendar_runtime, sso_runtime, sso_request_runtime`);
  await runDdl(`GRANT CREATE ON DATABASE ${quotedDatabase} TO calendar_migrator`);
  await runDdl("ALTER SCHEMA public OWNER TO calendar_migrator");
  await runDdl("REVOKE CREATE ON SCHEMA public FROM PUBLIC");
  await runDdl("GRANT USAGE ON SCHEMA public TO calendar_runtime, sso_runtime, sso_request_runtime");
  await runDdl("CREATE SCHEMA IF NOT EXISTS drizzle AUTHORIZATION calendar_migrator");
  await runDdl("ALTER SCHEMA drizzle OWNER TO calendar_migrator");
  const tables = await client.query("SELECT schemaname, tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename");
  for (const row of tables.rows) await runDdl("ALTER TABLE \"" + row.schemaname.replace(/"/g, '""') + "\".\"" + row.tablename.replace(/"/g, '""') + "\" OWNER TO calendar_migrator");
  const sequences = await client.query("SELECT sequence_schema, sequence_name FROM information_schema.sequences WHERE sequence_schema = 'public' ORDER BY sequence_name");
  for (const row of sequences.rows) await runDdl("ALTER SEQUENCE \"" + row.sequence_schema.replace(/"/g, '""') + "\".\"" + row.sequence_name.replace(/"/g, '""') + "\" OWNER TO calendar_migrator");
  const types = await client.query("SELECT n.nspname AS schema_name, t.typname AS type_name FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typtype IN ('e','d') ORDER BY t.typname");
  for (const row of types.rows) {
    const name = "\"" + row.schema_name.replace(/"/g, '""') + "\".\"" + row.type_name.replace(/"/g, '""') + "\"";
    await runDdl("ALTER TYPE " + name + " OWNER TO calendar_migrator");
    await runDdl("GRANT USAGE ON TYPE " + name + " TO calendar_runtime");
  }
  await runDdl("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO calendar_runtime");
  await runDdl("GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO calendar_runtime");
  await runDdl("ALTER DEFAULT PRIVILEGES FOR ROLE calendar_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO calendar_runtime");
  await runDdl("ALTER DEFAULT PRIVILEGES FOR ROLE calendar_migrator IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO calendar_runtime");
  await runDdl("ALTER DEFAULT PRIVILEGES FOR ROLE calendar_migrator IN SCHEMA public GRANT USAGE ON TYPES TO calendar_runtime");
  const audit = await client.query("SELECT to_regclass('public.\"AuthAuditEvent\"') AS relation");
  if (audit.rows[0]?.relation) {
    await runDdl('REVOKE ALL PRIVILEGES ON TABLE public."AuthAuditEvent" FROM PUBLIC, calendar_runtime, sso_runtime');
    await runDdl('GRANT SELECT, INSERT ON TABLE public."AuthAuditEvent" TO calendar_runtime, sso_runtime');
  }
  const rateLimit = await client.query("SELECT to_regclass('public.\"AuthRateLimit\"') AS relation");
  if (rateLimit.rows[0]?.relation) {
    await runDdl('REVOKE ALL PRIVILEGES ON TABLE public."AuthRateLimit" FROM PUBLIC, sso_runtime');
    await runDdl('REVOKE ALL PRIVILEGES ( "updatedAt" ) ON TABLE public."AuthRateLimit" FROM PUBLIC, sso_runtime');
    await runDdl('GRANT DELETE ON TABLE public."AuthRateLimit" TO sso_runtime');
    await runDdl('GRANT SELECT ("updatedAt") ON TABLE public."AuthRateLimit" TO sso_runtime');
  }
  const memberships = await client.query("SELECT parent.rolname FROM pg_auth_members m JOIN pg_roles member ON member.oid = m.member JOIN pg_roles parent ON parent.oid = m.roleid WHERE member.rolname IN ('calendar_runtime','calendar_migrator','sso_runtime','sso_request_runtime')");
  if (memberships.rows.length) throw new Error("calendar_runtime, sso_runtime, sso_request_runtime and calendar_migrator must not inherit or be members of any other PostgreSQL role.");
  const roles = await client.query("SELECT runtime.rolsuper AS runtime_superuser, runtime.rolbypassrls AS runtime_bypassrls, migration.rolsuper AS migration_superuser, migration.rolbypassrls AS migration_bypassrls, sso.rolsuper AS sso_superuser, sso.rolbypassrls AS sso_bypassrls, sso.rolinherit AS sso_inherit, sso.rolcreatedb AS sso_createdb, sso.rolcreaterole AS sso_createrole, request.rolsuper AS request_superuser, request.rolbypassrls AS request_bypassrls, request.rolinherit AS request_inherit, request.rolcreatedb AS request_createdb, request.rolcreaterole AS request_createrole FROM pg_roles runtime CROSS JOIN pg_roles migration CROSS JOIN pg_roles sso CROSS JOIN pg_roles request WHERE runtime.rolname = 'calendar_runtime' AND migration.rolname = 'calendar_migrator' AND sso.rolname = 'sso_runtime' AND request.rolname = 'sso_request_runtime'");
  const row = roles.rows[0];
  if (!row || row.runtime_superuser || row.runtime_bypassrls || row.migration_superuser || row.migration_bypassrls || row.sso_superuser || row.sso_bypassrls || row.sso_inherit || row.sso_createdb || row.sso_createrole || row.request_superuser || row.request_bypassrls || row.request_inherit || row.request_createdb || row.request_createrole) throw new Error("Database roles failed least-privilege verification.");
  console.log(`PostgreSQL roles provisioned for ${databaseName}: calendar_migrator (DDL owner), calendar_runtime (Calendar runtime), sso_runtime (SSO maintenance runtime) and sso_request_runtime (SSO request-path rate-limit runtime).`);
} finally { await client.end().catch(() => undefined); }
