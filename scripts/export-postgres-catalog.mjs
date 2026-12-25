import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import process from "node:process";
import pg from "pg";

const { Client } = pg;
const raw = process.env.DATABASE_URL?.trim();
const expected = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL?.trim();
if (process.env.DATABASE_ENVIRONMENT !== "test" || !raw || raw !== expected) {
  throw new Error("Catalog export requires an explicitly configured test database.");
}
const parsed = new URL(raw);
const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
if (!databaseName.toLowerCase().endsWith("_test")) {
  throw new Error("Catalog export requires a *_test database.");
}
const outputPath = resolve(process.argv[2] ?? "artifacts/postgres-catalog.json");
const client = new Client({ connectionString: raw, connectionTimeoutMillis: 5000, application_name: "carve-time-drizzle-catalog-audit" });

try {
  await client.connect();
  const identity = await client.query("SELECT current_database() AS database_name, current_setting('server_version') AS server_version");
  if (identity.rows[0]?.database_name !== databaseName) throw new Error("Connected database identity mismatch.");

  const queries = {
    schemas: `SELECT nspname AS schema_name FROM pg_namespace WHERE nspname NOT IN ('pg_catalog','information_schema') AND nspname NOT LIKE 'pg_toast%' AND nspname NOT LIKE 'pg_temp_%' ORDER BY nspname`,
    tables: `SELECT n.nspname AS schema_name,c.relname AS table_name,c.relkind AS relation_kind,obj_description(c.oid,'pg_class') AS comment FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' ORDER BY n.nspname,c.relname`,
    columns: `SELECT n.nspname AS schema_name,c.relname AS table_name,row_number() OVER (PARTITION BY c.oid ORDER BY a.attnum) AS ordinal_position,a.attname AS column_name,format_type(a.atttypid,a.atttypmod) AS formatted_type,t.typname AS internal_type,tn.nspname AS type_schema,NOT a.attnotnull AS is_nullable,pg_get_expr(ad.adbin,ad.adrelid) AS column_default,a.attidentity AS identity_kind,a.attgenerated AS generated_kind,col_description(c.oid,a.attnum) AS comment FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_type t ON t.oid=a.atttypid JOIN pg_namespace tn ON tn.oid=t.typnamespace LEFT JOIN pg_attrdef ad ON ad.adrelid=c.oid AND ad.adnum=a.attnum WHERE a.attnum>0 AND NOT a.attisdropped AND c.relkind IN ('r','p') AND n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' ORDER BY n.nspname,c.relname,a.attnum`,
    enums: `SELECT n.nspname AS schema_name,t.typname AS enum_name,e.enumlabel AS enum_value,e.enumsortorder AS sort_order FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace JOIN pg_enum e ON e.enumtypid=t.oid WHERE n.nspname NOT IN ('pg_catalog','information_schema') ORDER BY n.nspname,t.typname,e.enumsortorder`,
    indexes: `SELECT ns.nspname AS schema_name,tbl.relname AS table_name,idx.relname AS index_name,i.indisprimary AS is_primary,i.indisunique AS is_unique,i.indisvalid AS is_valid,i.indisready AS is_ready,am.amname AS access_method,pg_get_indexdef(i.indexrelid) AS definition,pg_get_expr(i.indpred,i.indrelid) AS predicate,pg_get_expr(i.indexprs,i.indrelid) AS expressions FROM pg_index i JOIN pg_class idx ON idx.oid=i.indexrelid JOIN pg_class tbl ON tbl.oid=i.indrelid JOIN pg_namespace ns ON ns.oid=tbl.relnamespace JOIN pg_am am ON am.oid=idx.relam WHERE ns.nspname NOT IN ('pg_catalog','information_schema') AND ns.nspname NOT LIKE 'pg_toast%' ORDER BY ns.nspname,tbl.relname,idx.relname`,
    constraints: `SELECT ns.nspname AS schema_name,tbl.relname AS table_name,con.conname AS constraint_name,con.contype AS constraint_type,con.convalidated AS is_validated,pg_get_constraintdef(con.oid,true) AS definition FROM pg_constraint con JOIN pg_class tbl ON tbl.oid=con.conrelid JOIN pg_namespace ns ON ns.oid=tbl.relnamespace WHERE ns.nspname NOT IN ('pg_catalog','information_schema') AND ns.nspname NOT LIKE 'pg_toast%' ORDER BY ns.nspname,tbl.relname,con.conname`,
    triggers: `SELECT ns.nspname AS schema_name,tbl.relname AS table_name,trg.tgname AS trigger_name,pg_get_triggerdef(trg.oid,true) AS definition FROM pg_trigger trg JOIN pg_class tbl ON tbl.oid=trg.tgrelid JOIN pg_namespace ns ON ns.oid=tbl.relnamespace WHERE NOT trg.tgisinternal AND ns.nspname NOT IN ('pg_catalog','information_schema') AND ns.nspname NOT LIKE 'pg_toast%' ORDER BY ns.nspname,tbl.relname,trg.tgname`
  };
  const result = {};
  for (const [key, sql] of Object.entries(queries)) result[key] = (await client.query(sql)).rows;
  const foreignKeys = result.constraints.filter((item) => item.constraint_type === "f");
  if (foreignKeys.length || result.triggers.length) throw new Error("Database policy violation: physical foreign keys or user triggers exist.");
  const document = {
    formatVersion: 1,
    generatedAt: new Date().toISOString(),
    database: identity.rows[0].database_name,
    postgresVersion: identity.rows[0].server_version,
    policy: { physicalForeignKeys: 0, userDefinedTriggers: 0 },
    counts: Object.fromEntries(Object.entries(result).map(([key, rows]) => [key, rows.length])),
    ...result
  };
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(document, null, 2) + "\n");
  console.log("PostgreSQL catalog exported: " + outputPath);
  console.log(JSON.stringify(document.counts, null, 2));
} finally {
  await client.end().catch(() => undefined);
}
