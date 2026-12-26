import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import process from "node:process";
import pg from "pg";

const { Client } = pg;
const baseUrl = process.env.DATABASE_URL?.trim();
const expectedBaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL?.trim();
if (process.env.DATABASE_ENVIRONMENT !== "test" || !baseUrl || baseUrl !== expectedBaseUrl) {
  throw new Error("Fresh Drizzle catalog validation requires the explicitly configured disposable test database.");
}
const source = new URL(baseUrl);
const sourceDatabase = decodeURIComponent(source.pathname.replace(/^\//, ""));
if (!sourceDatabase.endsWith("_test")) throw new Error("Source database must end in _test.");
const candidateDatabase = "calendar_drizzle_candidate_test";
const sqlPath = resolve(process.argv[2] ?? "artifacts/drizzle-candidate-migrations/0000_candidate.sql");
const baselinePath = resolve(process.argv[3] ?? "artifacts/postgres-catalog.json");
const candidatePath = resolve(process.argv[4] ?? "artifacts/drizzle-candidate-catalog.json");
const adminUrl = new URL(baseUrl);
adminUrl.pathname = "/postgres";
const admin = new Client({ connectionString: adminUrl.toString(), application_name: "drizzle-fresh-catalog-bootstrap" });
try {
  await admin.connect();
  await admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", [candidateDatabase]);
  await admin.query('DROP DATABASE IF EXISTS "' + candidateDatabase + '"');
  await admin.query('CREATE DATABASE "' + candidateDatabase + '"');
} finally {
  await admin.end().catch(() => undefined);
}
const candidateUrl = new URL(baseUrl);
candidateUrl.pathname = "/" + candidateDatabase;
const candidate = new Client({ connectionString: candidateUrl.toString(), application_name: "drizzle-fresh-schema-apply" });
try {
  await candidate.connect();
  const sql = await readFile(sqlPath, "utf8");
  const statements = sql.split(/-->\s*statement-breakpoint\s*/i).map((part) => part.trim()).filter(Boolean);
  if (statements.length < 20) throw new Error("Generated candidate DDL appears incomplete: only " + statements.length + " statements.");
  for (const statement of statements) await candidate.query(statement);
} finally {
  await candidate.end().catch(() => undefined);
}
const exported = spawnSync(process.execPath, ["scripts/export-postgres-catalog.mjs", candidatePath], {
  encoding: "utf8",
  env: { ...process.env, DATABASE_ENVIRONMENT: "test", DATABASE_URL: candidateUrl.toString(), AUTH_PERSISTENCE_TEST_DATABASE_URL: candidateUrl.toString() },
});
if (exported.status !== 0) {
  process.stderr.write(exported.stdout ?? "");
  process.stderr.write(exported.stderr ?? "");
  throw new Error("Could not export the freshly applied Drizzle candidate catalog.");
}
const baseline = JSON.parse(await readFile(baselinePath, "utf8"));
const candidateCatalog = JSON.parse(await readFile(candidatePath, "utf8"));
const tables = ["AnnualHolidaySchedule", "CalendarSettings", "ChinaFestival", "CustomFestival", "StatutoryRuleSet", "User", "UserCredential", "AuthDevice", "AuthSession", "DeviceEnrollmentChallenge", "OpaqueServerKeyVersion", "AuthKeyRotation", "RecoveryChallenge", "SecureChannel", "AuthAuditEvent", "AuthRateLimit", "OpaqueAccountRecovery", "OpaqueAccountRecoveryToken", "OpaqueRecoveryCode", "OpaqueRecoveryRegistrationChallenge", "OpaqueLoginState", "OpaqueRegistrationChallenge", "PasswordResetEmailControl", "PasswordResetToken"];
const enumNames = ["UserRole", "CustomFestivalScope", "AuthScheme", "AuthDeviceStatus", "AuthChallengeStatus", "OpaqueAccountRecoveryStatus", "SecureChannelStatus", "AuthKeyPurpose", "AuthKeyStatus", "AuthKeyRotationStatus"];
const select = (rows, predicate, fields) => rows.filter(predicate).map((row) => Object.fromEntries(fields.map((field) => [field, row[field]])));
const shapes = (catalog) => ({
  tables: select(catalog.tables, (row) => tables.includes(row.table_name), ["schema_name", "table_name", "relation_kind", "comment"]),
  columns: select(catalog.columns, (row) => tables.includes(row.table_name), ["schema_name", "table_name", "ordinal_position", "column_name", "formatted_type", "internal_type", "type_schema", "is_nullable", "column_default", "identity_kind", "generated_kind", "comment"]),
  enums: select(catalog.enums, (row) => enumNames.includes(row.enum_name), ["schema_name", "enum_name", "enum_value", "sort_order"]),
  indexes: select(catalog.indexes, (row) => tables.includes(row.table_name), ["schema_name", "table_name", "index_name", "is_primary", "is_unique", "is_valid", "is_ready", "access_method", "definition", "predicate", "expressions"]),
  constraints: select(catalog.constraints, (row) => tables.includes(row.table_name), ["schema_name", "table_name", "constraint_name", "constraint_type", "is_validated", "definition"]),
  triggers: select(catalog.triggers, (row) => tables.includes(row.table_name), ["schema_name", "table_name", "trigger_name", "definition"]),
});
const identityFields = {
  tables: ["schema_name", "table_name"],
  columns: ["schema_name", "table_name", "ordinal_position"],
  enums: ["schema_name", "enum_name", "sort_order"],
  indexes: ["schema_name", "table_name", "index_name"],
  constraints: ["schema_name", "table_name", "constraint_name"],
  triggers: ["schema_name", "table_name", "trigger_name"],
};
const stable = (value) => {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + stable(value[key])).join(",") + "}";
  return JSON.stringify(value);
};
const expected = shapes(baseline), actual = shapes(candidateCatalog), differences = [];
for (const category of Object.keys(expected)) {
  const fields = identityFields[category];
  const keyOf = (row) => fields.map((field) => String(row[field])).join("\\u001f");
  const expectedRows = new Map(expected[category].map((row) => [keyOf(row), row]));
  const actualRows = new Map(actual[category].map((row) => [keyOf(row), row]));
  const rowDifferences = [];
  for (const key of [...new Set([...expectedRows.keys(), ...actualRows.keys()])].sort()) {
    const left = expectedRows.get(key), right = actualRows.get(key);
    if (!left || !right) {
      rowDifferences.push({ identity:key, kind:left ? "missing_from_candidate" : "unexpected_in_candidate", expected:left ?? null, actual:right ?? null });
      continue;
    }
    const fieldDifferences = {};
    for (const field of Object.keys(left).sort()) {
      if (stable(left[field]) !== stable(right[field])) fieldDifferences[field] = { expected:left[field], actual:right[field] };
    }
    if (Object.keys(fieldDifferences).length) rowDifferences.push({ identity:key, kind:"field_mismatch", fields:fieldDifferences });
  }
  if (rowDifferences.length) differences.push({ category, expectedCount:expected[category].length, actualCount:actual[category].length, mismatchCount:rowDifferences.length, mismatches:rowDifferences.slice(0, 100) });
}
const summary = { postgresVersion:candidateCatalog.postgresVersion, candidateDatabase, tables:actual.tables.length, columns:actual.columns.length, enumLabels:actual.enums.length, indexes:actual.indexes.length, constraints:actual.constraints.length, triggers:actual.triggers.length, differences };
await mkdir(dirname(candidatePath), { recursive:true });
await writeFile(candidatePath, JSON.stringify({ ...candidateCatalog, comparison:summary }, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
if (candidateCatalog.postgresVersion.split(".")[0] !== "16") throw new Error("Fresh candidate database is not PostgreSQL 16.");
if (actual.tables.length !== 24 || actual.columns.length !== 225 || actual.enums.length !== 41 || actual.indexes.length !== 88 || actual.constraints.length !== 47 || actual.triggers.length !== 0) throw new Error("Fresh Drizzle catalog counts differ from the expected two-batch shape.");
if (differences.length) throw new Error("Fresh Drizzle schema catalog does not match the historical PostgreSQL 16 catalog.");
console.log("Fresh PostgreSQL 16 Drizzle DDL application matches the historical catalog exactly for twenty-four tables and all ten enums.");
