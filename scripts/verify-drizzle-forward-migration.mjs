import { readFile, readdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import process from "node:process";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

const url = process.env.MIGRATION_DATABASE_URL?.trim();
const runtimeUrl = process.env.DATABASE_URL?.trim();
if (process.env.DATABASE_ENVIRONMENT !== "test" || !url || !runtimeUrl || runtimeUrl !== process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL?.trim()) throw new Error("Explicit disposable test database and separated runtime/migration URLs required.");
const runtimeTarget = new URL(runtimeUrl), migrationTarget = new URL(url);
if (runtimeTarget.hostname !== migrationTarget.hostname || (runtimeTarget.port || "5432") !== (migrationTarget.port || "5432") || runtimeTarget.pathname !== migrationTarget.pathname) throw new Error("Runtime and migration URLs must target the same test database.");
const database = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (!database.endsWith("_test")) throw new Error("Database name must end in _test.");
const folder = resolve(process.argv[2] ?? "artifacts/drizzle-baseline");
const journal = JSON.parse(await readFile(join(folder, "meta", "_journal.json"), "utf8"));
const sqlFiles = (await readdir(folder)).filter((name) => name.endsWith(".sql")).sort();
const snapshots = (await readdir(join(folder, "meta"))).filter((name) => /^\d+_snapshot\.json$/.test(name));
if (
  journal.entries?.length < 2 ||
  sqlFiles.length !== journal.entries.length ||
  snapshots.length !== journal.entries.length
) throw new Error("Expected the committed migration history plus one generated additive migration with matching journal and snapshots.");
const committedMigrationCount = journal.entries.length - 1;
const additiveEntry = journal.entries.at(-1);
if (!additiveEntry?.tag) throw new Error("Generated additive migration journal entry is missing its tag.");
const migrationPath = join(folder, additiveEntry.tag + ".sql");
const originalSql = await readFile(migrationPath, "utf8");
if (!originalSql.trim()) throw new Error("Generated additive migration is empty.");
const pool = new pg.Pool({ connectionString:url, max:2, connectionTimeoutMillis:5000, application_name:"drizzle-forward-migration-probe" });
try {
  const identity = await pool.query("SELECT current_database() AS db, current_setting('server_version_num')::integer AS version_num");
  if (identity.rows[0].db !== database || Math.floor(identity.rows[0].version_num / 10000) !== 16) throw new Error("Expected PostgreSQL 16 disposable database.");
  const db = drizzle(pool);
  const before = await pool.query("SELECT count(*)::integer AS count FROM drizzle.__drizzle_migrations");
  if (before.rows[0].count !== committedMigrationCount) throw new Error("Database migration ledger does not match the committed forward-probe baseline.");
  let failureObserved = false;
  try {
    await writeFile(migrationPath, originalSql + "\n--> statement-breakpoint\nSELECT 1 / 0;\n");
    try { await migrate(db, { migrationsFolder:folder }); } catch { failureObserved = true; }
  } finally {
    await writeFile(migrationPath, originalSql);
  }
  if (!failureObserved) throw new Error("Injected migration failure unexpectedly succeeded.");
  const afterFailure = await pool.query("SELECT count(*)::integer AS count FROM drizzle.__drizzle_migrations");
  const tableAfterFailure = await pool.query("SELECT to_regclass('public.drizzle_migration_probe') AS relation");
  if (afterFailure.rows[0].count !== committedMigrationCount || tableAfterFailure.rows[0].relation !== null) throw new Error("Failed migration left DDL or ledger side effects; rollback was not atomic.");

  await migrate(db, { migrationsFolder:folder });
  const afterRetry = await pool.query("SELECT count(*)::integer AS count FROM drizzle.__drizzle_migrations");
  const tableAfterRetry = await pool.query("SELECT to_regclass('public.drizzle_migration_probe') AS relation");
  if (afterRetry.rows[0].count !== committedMigrationCount + 1 || tableAfterRetry.rows[0].relation === null) throw new Error("Corrected additive migration did not apply on retry.");

  await migrate(db, { migrationsFolder:folder });
  const afterNoOp = await pool.query("SELECT count(*)::integer AS count FROM drizzle.__drizzle_migrations");
  if (afterNoOp.rows[0].count !== committedMigrationCount + 1) throw new Error("Second forward migrate invocation changed the ledger.");
  const appTables = ["AnnualHolidaySchedule","CalendarSettings","ChinaFestival","CustomFestival","StatutoryRuleSet","User","UserCredential","AuthDevice","AuthSession","DeviceEnrollmentChallenge","OpaqueServerKeyVersion","AuthKeyRotation","RecoveryChallenge","SecureChannel","AuthAuditEvent","AuthRateLimit","OpaqueAccountRecovery","OpaqueAccountRecoveryToken","OpaqueRecoveryCode","OpaqueRecoveryRegistrationChallenge","OpaqueLoginState","OpaqueRegistrationChallenge","PasswordResetEmailControl","PasswordResetToken"];
  const existing = await pool.query("SELECT count(*)::integer AS count FROM information_schema.tables WHERE table_schema='public' AND table_name = ANY($1::text[])", [appTables]);
  if (existing.rows[0].count !== 24) throw new Error("An original application table was removed or changed.");
  console.log(JSON.stringify({database,migration:additiveEntry.tag,existingLedgerEntries:before.rows[0].count,failedMigrationRolledBack:true,ledgerAfterFailure:afterFailure.rows[0].count,retrySucceeded:true,ledgerAfterRetry:afterRetry.rows[0].count,secondRunNoOp:true,ledgerAfterNoOp:afterNoOp.rows[0].count,originalApplicationTablesPreserved:existing.rows[0].count,sentinelTablePresent:true},null,2));
} finally { await pool.end(); }
