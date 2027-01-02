import "dotenv/config";
import { Client } from "pg";
import { validateDatabaseTarget } from "../lib/database-target";

const target = validateDatabaseTarget(process.env, "deploy");
if (target.environment !== "test") {
  throw new Error("Physical foreign-key catalog assertions may only run against an explicitly labeled test database.");
}

const client = new Client({
  connectionString: target.url,
  connectionTimeoutMillis: 5_000,
  application_name: "carve-time-db-no-physical-fks",
});

try {
  await client.connect();
  const identity = await client.query<{ database_name: string }>(
    "SELECT current_database() AS database_name",
  );
  if (identity.rows[0]?.database_name !== target.databaseName) {
    throw new Error("Connected PostgreSQL identity does not match the validated test database.");
  }

  const foreignKeys = await client.query<{
    schema_name: string;
    table_name: string;
    constraint_name: string;
  }>(`
    SELECT
      namespace.nspname AS schema_name,
      relation.relname AS table_name,
      constraint_row.conname AS constraint_name
    FROM pg_constraint AS constraint_row
    JOIN pg_class AS relation ON relation.oid = constraint_row.conrelid
    JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE constraint_row.contype = 'f'
      AND namespace.nspname NOT IN ('pg_catalog', 'information_schema')
      AND namespace.nspname NOT LIKE 'pg_toast%'
    ORDER BY namespace.nspname, relation.relname, constraint_row.conname
  `);

  const triggers = await client.query<{
    schema_name: string;
    table_name: string;
    trigger_name: string;
  }>(`
    SELECT
      namespace.nspname AS schema_name,
      relation.relname AS table_name,
      trigger_row.tgname AS trigger_name
    FROM pg_trigger AS trigger_row
    JOIN pg_class AS relation ON relation.oid = trigger_row.tgrelid
    JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE NOT trigger_row.tgisinternal
      AND namespace.nspname NOT IN ('pg_catalog', 'information_schema')
      AND namespace.nspname NOT LIKE 'pg_toast%'
    ORDER BY namespace.nspname, relation.relname, trigger_row.tgname
  `);

  console.log(`Verified PostgreSQL test database: ${target.databaseName}`);
  console.log(`Physical foreign-key constraints: ${foreignKeys.rowCount ?? 0}`);
  console.log(`User-defined triggers: ${triggers.rowCount ?? 0}`);

  if (foreignKeys.rowCount || triggers.rowCount) {
    for (const row of foreignKeys.rows) {
      console.error(`FOREIGN KEY: ${row.schema_name}.${row.table_name}.${row.constraint_name}`);
    }
    for (const row of triggers.rows) {
      console.error(`TRIGGER: ${row.schema_name}.${row.table_name}.${row.trigger_name}`);
    }
    throw new Error("PostgreSQL database policy violation: physical foreign keys and user-defined triggers are forbidden.");
  }

  console.log("PostgreSQL physical-reference policy passed.");
} finally {
  await client.end().catch(() => undefined);
}
