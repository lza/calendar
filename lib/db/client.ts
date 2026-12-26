import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/lib/db/schema";
import { logEvent } from "@/lib/observability/logger";

type DrizzleDatabase = NodePgDatabase<typeof schema>;

const globalForDatabase = globalThis as unknown as {
  pgPool?: Pool;
  drizzle?: DrizzleDatabase;
  databaseUrl?: string;
  poolMax?: number;
};

// Keep database-independent unit tests importable. Without DATABASE_URL,
// attempted queries target an intentionally unreachable sentinel and can never
// silently connect to a developer or production database.
const databaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://invalid:invalid@127.0.0.1:1/UNCONFIGURED_DO_NOT_CONNECT";

const configuredPoolMax = Number(process.env.DATABASE_POOL_MAX ?? "5");
if (
  !Number.isInteger(configuredPoolMax) ||
  configuredPoolMax < 3 ||
  configuredPoolMax > 5
) {
  throw new Error("DATABASE_POOL_MAX must be an integer between 3 and 5.");
}

if (
  globalForDatabase.databaseUrl !== undefined &&
  globalForDatabase.databaseUrl !== databaseUrl
) {
  throw new Error("DATABASE_URL cannot change during a running process.");
}

if (
  globalForDatabase.poolMax !== undefined &&
  globalForDatabase.poolMax !== configuredPoolMax
) {
  throw new Error("DATABASE_POOL_MAX cannot change during a running process.");
}

// Drizzle owns the single shared PostgreSQL pool for the application.
// Database consumers must reuse this pool rather than constructing another.
const pool =
  globalForDatabase.pgPool ??
  new Pool({
    connectionString: databaseUrl,
    max: configuredPoolMax,
    application_name: "carve-time-calendar",
  });

const database =
  globalForDatabase.drizzle ??
  drizzle(pool, { schema });

globalForDatabase.pgPool = pool;
globalForDatabase.drizzle = database;
globalForDatabase.databaseUrl = databaseUrl;
globalForDatabase.poolMax = configuredPoolMax;

pool.on("error", (error: Error & { code?: string }) => {
  logEvent("ERROR", "database.pool.client_error", {
    errorCode: error.code ?? error.name,
  });
});

logEvent("INFO", "database.pool.initialized", {
  outcome: "ready",
});

export { pool };
export const db = database;
export type Database = typeof db;
export type DatabaseTransaction = Parameters<
  Parameters<Database["transaction"]>[0]
>[0];

/** Run a typed Drizzle transaction on the shared application pool. */
export function withDatabaseTransaction<T>(
  operation: (tx: DatabaseTransaction) => Promise<T>,
): Promise<T> {
  return db.transaction(operation);
}
