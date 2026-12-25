import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import process from "node:process";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

const { Pool } = pg;
const url = process.env.DATABASE_URL?.trim();
if (process.env.DATABASE_ENVIRONMENT !== "test" || !url || url !== process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL?.trim()) throw new Error("Explicit disposable test database required.");
const database = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (!database.endsWith("_test")) throw new Error("Database name must end in _test.");
const folder = resolve(process.argv[2] ?? "artifacts/drizzle-baseline");
const catalogPath = resolve(process.argv[3] ?? "artifacts/drizzle-baseline-catalog.json");
const journal = JSON.parse(await readFile(join(folder, "meta", "_journal.json"), "utf8"));
const sqlFiles = (await readdir(folder)).filter((name) => name.endsWith(".sql"));
const snapshots = (await readdir(join(folder, "meta"))).filter((name) => /^\d+_snapshot\.json$/.test(name));
if (sqlFiles.length !== 1 || journal.entries?.length !== 1 || snapshots.length !== 1) throw new Error("Baseline must contain exactly one SQL file, journal entry and snapshot.");

const pool = new Pool({ connectionString:url, max:2, connectionTimeoutMillis:5000, application_name:"drizzle-empty-baseline-probe" });
const appTables = ["AnnualHolidaySchedule","CalendarSettings","ChinaFestival","CustomFestival","StatutoryRuleSet","User","UserCredential","AuthDevice","AuthSession","DeviceEnrollmentChallenge","OpaqueServerKeyVersion","AuthKeyRotation","RecoveryChallenge","SecureChannel","AuthAuditEvent","AuthRateLimit","OpaqueAccountRecovery","OpaqueAccountRecoveryToken","OpaqueRecoveryCode","OpaqueRecoveryRegistrationChallenge","OpaqueLoginState","OpaqueRegistrationChallenge","PasswordResetEmailControl","PasswordResetToken"];
const enumNames = ["UserRole","CustomFestivalScope","AuthScheme","AuthDeviceStatus","AuthChallengeStatus","OpaqueAccountRecoveryStatus","SecureChannelStatus","AuthKeyPurpose","AuthKeyStatus","AuthKeyRotationStatus"];
const fields = {
  tables:["schema_name","table_name","relation_kind","comment"],
  columns:["schema_name","table_name","ordinal_position","column_name","formatted_type","internal_type","type_schema","is_nullable","column_default","identity_kind","generated_kind","comment"],
  enums:["schema_name","enum_name","enum_value","sort_order"],
  indexes:["schema_name","table_name","index_name","is_primary","is_unique","is_valid","is_ready","access_method","definition","predicate","expressions"],
  constraints:["schema_name","table_name","constraint_name","constraint_type","is_validated","definition"],
  triggers:["schema_name","table_name","trigger_name","definition"],
};
const ids = {tables:["schema_name","table_name"],columns:["schema_name","table_name","ordinal_position"],enums:["schema_name","enum_name","sort_order"],indexes:["schema_name","table_name","index_name"],constraints:["schema_name","table_name","constraint_name"],triggers:["schema_name","table_name","trigger_name"]};
const stable = (v) => Array.isArray(v) ? "["+v.map(stable).join(",")+"]" : v && typeof v==="object" ? "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+stable(v[k])).join(",")+"}" : JSON.stringify(v);
async function catalogDigest() {
  const result=spawnSync(process.execPath,["scripts/export-postgres-catalog.mjs",catalogPath],{encoding:"utf8",env:{...process.env,DATABASE_ENVIRONMENT:"test",DATABASE_URL:url,AUTH_PERSISTENCE_TEST_DATABASE_URL:url}});
  if(result.status!==0){process.stderr.write(result.stdout??"");process.stderr.write(result.stderr??"");throw new Error("Catalog export failed.");}
  const catalog=JSON.parse(await readFile(catalogPath,"utf8")), shape={};
  for(const [category,selected] of Object.entries(fields)){
    const rows=catalog[category].filter(row=>category==="enums"?enumNames.includes(row.enum_name):appTables.includes(row.table_name)).map(row=>Object.fromEntries(selected.map(field=>[field,row[field]])));
    rows.sort((a,b)=>{const x=ids[category].map(k=>String(a[k])).join("\\u001f"),y=ids[category].map(k=>String(b[k])).join("\\u001f");return x<y?-1:x>y?1:0;});
    shape[category]=rows;
  }
  const digest=createHash("sha256").update(stable(shape)).digest("hex");
  const expected="57a4fb31d0e73d71e13f5feee245d652f7e800d3e0a2555aec4f164f5530206b";
  const counts={tables:shape.tables.length,columns:shape.columns.length,enumLabels:shape.enums.length,indexes:shape.indexes.length,constraints:shape.constraints.length,triggers:shape.triggers.length};
  if(digest!==expected)throw new Error("Catalog fingerprint mismatch: "+digest+"; expected "+expected);
  if(counts.tables!==24||counts.columns!==225||counts.enumLabels!==41||counts.indexes!==88||counts.constraints!==47||counts.triggers!==0)throw new Error("Fresh Drizzle catalog counts differ from accepted D1.10 schema.");
  return {digest,counts,postgresVersion:catalog.postgresVersion};
}
try{
  const identity=await pool.query("SELECT current_database() AS db,current_setting('server_version_num')::integer AS version_num");
  if(identity.rows[0].db!==database||Math.floor(identity.rows[0].version_num/10000)!==16)throw new Error("Expected PostgreSQL 16 disposable database.");
  const objects=await pool.query("SELECT count(*)::integer AS count FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p','v','m','S') AND n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%'");
  const enums=await pool.query("SELECT count(*)::integer AS count FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE t.typtype='e' AND n.nspname NOT IN ('pg_catalog','information_schema')");
  if(objects.rows[0].count!==0||enums.rows[0].count!==0)throw new Error("Database is not empty; refusing baseline application.");
  const db=drizzle(pool);
  await migrate(db,{migrationsFolder:folder});
  const ledger1=await pool.query("SELECT count(*)::integer AS count FROM drizzle.__drizzle_migrations");
  if(ledger1.rows[0].count!==1)throw new Error("Expected exactly one baseline ledger entry.");
  const first=await catalogDigest();
  await migrate(db,{migrationsFolder:folder});
  const ledger2=await pool.query("SELECT count(*)::integer AS count FROM drizzle.__drizzle_migrations");
  if(ledger2.rows[0].count!==ledger1.rows[0].count)throw new Error("Second migrate run changed ledger history.");
  const second=await catalogDigest();
  if(first.digest!==second.digest)throw new Error("Second migrate run changed the application catalog.");
  const prisma=await pool.query("SELECT to_regclass('public._prisma_migrations') AS relation");
  if(prisma.rows[0].relation!==null)throw new Error("Prisma migration ledger unexpectedly exists.");
  console.log(JSON.stringify({database,postgresVersion:first.postgresVersion,migration:sqlFiles[0],journalEntries:journal.entries.length,snapshotFiles:snapshots.length,drizzleLedgerEntries:ledger1.rows[0].count,firstRun:first,secondRun:second,secondRunNoOp:true,prismaLedgerPresent:false},null,2));
}finally{await pool.end();}
