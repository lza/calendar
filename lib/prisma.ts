import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "@/app/generated/prisma/client";
import { logEvent } from "@/lib/observability/logger";

const globalForDatabase = globalThis as unknown as {
  pgPool?: Pool;
  prisma?: PrismaClient;
  databaseUrl?: string;
  poolMax?: number;
};

// Keep imports usable by database-independent unit tests. When DATABASE_URL is
// missing, any attempted query targets an intentionally unreachable sentinel;
// it can never silently connect to a developer or production database.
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

const pool =
  globalForDatabase.pgPool ??
  new Pool({
    connectionString: databaseUrl,
    max: configuredPoolMax,
    application_name: "carve-time-calendar",
  });

const prismaClient =
  globalForDatabase.prisma ??
  new PrismaClient({
    adapter: new PrismaPg(pool),
  });

// Keep both the driver pool and Prisma Client on globalThis in every
// environment, including production. A container process owns one shared pool;
// separate container instances are aggregated by the external PgBouncer tier.
globalForDatabase.pgPool = pool;
globalForDatabase.prisma = prismaClient;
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
export const prisma = globalForDatabase.prisma;
