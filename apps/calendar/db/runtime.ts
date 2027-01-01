import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { calendarSchema } from "./schema/index";

export const CALENDAR_DATABASE_POOL_MAX = 2 as const;
const APPLICATION_NAME = "carve-time-calendar";

export type CalendarDatabase = NodePgDatabase<typeof calendarSchema>;
export type CalendarDatabaseTransaction = Parameters<Parameters<CalendarDatabase["transaction"]>[0]>[0];

export interface CalendarDatabaseRuntime {
  readonly database: CalendarDatabase;
  readonly poolMax: number;
  readonly poolDiagnostics: { readonly max: number; readonly totalCount: number; readonly idleCount: number; readonly waitingCount: number };
  assertOpen(): void;
  close(): Promise<void>;
}

interface RuntimePool {
  readonly options: { readonly max?: number };
  readonly totalCount: number;
  readonly idleCount: number;
  readonly waitingCount: number;
  on(event: "error", listener: (error: Error) => void): unknown;
  end(): Promise<void>;
}

interface PoolConfiguration {
  readonly connectionString: string;
  readonly max: number;
  readonly application_name: string;
}

export interface CalendarRuntimeTestDependencies {
  createPool(configuration: PoolConfiguration): RuntimePool;
  createDatabase(pool: RuntimePool): CalendarDatabase;
}

type RuntimeGlobal = typeof globalThis & {
  __carveTimeCalendarDatabaseRuntime?: CalendarDatabaseRuntime;
  __carveTimeCalendarDatabaseUrl?: string;
};
const globalForCalendar = globalThis as RuntimeGlobal;

function requireTestDatabaseUrl(): string {
  if (process.env["DATABASE_ENVIRONMENT"] !== "test") {
    throw new Error("CALENDAR App-owned database runtime is restricted to isolated test environments during the legacy-root transition.");
  }
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) throw new Error("DATABASE_URL is required for the CALENDAR App-owned database runtime.");
  if (!databaseUrl.startsWith("postgresql://") && !databaseUrl.startsWith("postgres://")) {
    throw new Error("CALENDAR App-owned database runtime requires a PostgreSQL DATABASE_URL.");
  }
  return databaseUrl;
}

function createRuntime(databaseUrl: string, dependencies: CalendarRuntimeTestDependencies): CalendarDatabaseRuntime {
  const pool = dependencies.createPool({
    connectionString: databaseUrl,
    max: CALENDAR_DATABASE_POOL_MAX,
    application_name: APPLICATION_NAME,
  });
  const database = dependencies.createDatabase(pool);
  pool.on("error", (error) => {
    const errorCode = "code" in error && typeof error.code === "string" ? error.code : error.name;
    console.error(JSON.stringify({ level: "error", event: "calendar.database.pool.client_error", errorCode }));
  });

  let lifecycle: "open" | "closing" | "closed" = "open";
  let closePromise: Promise<void> | undefined;
  const assertOpen = (): void => {
    if (lifecycle !== "open") throw new Error("CALENDAR App-owned database runtime is closing or closed.");
  };
  return {
    get database() { assertOpen(); return database; },
    get poolMax() { return pool.options.max ?? 0; },
    get poolDiagnostics() {
      assertOpen();
      return { max: pool.options.max ?? 0, totalCount: pool.totalCount, idleCount: pool.idleCount, waitingCount: pool.waitingCount };
    },
    assertOpen,
    close() {
      if (!closePromise) {
        lifecycle = "closing";
        closePromise = Promise.resolve().then(() => pool.end()).finally(() => { lifecycle = "closed"; });
      }
      return closePromise;
    },
  };
}

function productionDependencies(): CalendarRuntimeTestDependencies {
  return {
    createPool: (configuration) => new Pool(configuration),
    createDatabase: (pool) => drizzle(pool as Pool, { schema: calendarSchema }),
  };
}

/** Test-bridge-only seam; G3 policy restricts its consumer to apps/calendar/tests. */
export function createCalendarDatabaseRuntimeForTest(dependencies: CalendarRuntimeTestDependencies): CalendarDatabaseRuntime {
  const databaseUrl = requireTestDatabaseUrl();
  return createRuntime(databaseUrl, dependencies);
}

export function getCalendarDatabaseRuntime(): CalendarDatabaseRuntime {
  const databaseUrl = requireTestDatabaseUrl();
  const existing = globalForCalendar.__carveTimeCalendarDatabaseRuntime;
  if (existing) {
    if (globalForCalendar.__carveTimeCalendarDatabaseUrl !== databaseUrl) {
      throw new Error("DATABASE_URL cannot change while the CALENDAR App-owned runtime is initialized.");
    }
    existing.assertOpen();
    return existing;
  }
  const runtime = createRuntime(databaseUrl, productionDependencies());
  globalForCalendar.__carveTimeCalendarDatabaseUrl = databaseUrl;
  globalForCalendar.__carveTimeCalendarDatabaseRuntime = runtime;
  return runtime;
}
