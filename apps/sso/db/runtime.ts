import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { ssoSchema } from "./schema/index";

export const SSO_DATABASE_POOL_MAX = 3 as const;
const APPLICATION_NAME = "carve-time-sso";

export type SsoDatabase = NodePgDatabase<typeof ssoSchema>;
export type SsoDatabaseTransaction = Parameters<Parameters<SsoDatabase["transaction"]>[0]>[0];

export interface SsoDatabaseRuntime {
  readonly database: SsoDatabase;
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

export interface SsoRuntimeTestDependencies {
  createPool(configuration: PoolConfiguration): RuntimePool;
  createDatabase(pool: RuntimePool): SsoDatabase;
}

type RuntimeGlobal = typeof globalThis & {
  __carveTimeSsoDatabaseRuntime?: SsoDatabaseRuntime;
  __carveTimeSsoDatabaseUrl?: string;
};
const globalForSso = globalThis as RuntimeGlobal;

function requireTestDatabaseUrl(): string {
  if (process.env["DATABASE_ENVIRONMENT"] !== "test") {
    throw new Error("SSO App-owned database runtime is restricted to isolated test environments during the legacy-root transition.");
  }
  const databaseUrl = process.env["SSO_DATABASE_URL"]?.trim();
  if (!databaseUrl) throw new Error("SSO_DATABASE_URL is required for the SSO App-owned database runtime.");
  if (!databaseUrl.startsWith("postgresql://") && !databaseUrl.startsWith("postgres://")) {
    throw new Error("SSO App-owned database runtime requires a PostgreSQL SSO_DATABASE_URL.");
  }
  return databaseUrl;
}

function createRuntime(databaseUrl: string, dependencies: SsoRuntimeTestDependencies): SsoDatabaseRuntime {
  const pool = dependencies.createPool({
    connectionString: databaseUrl,
    max: SSO_DATABASE_POOL_MAX,
    application_name: APPLICATION_NAME,
  });
  const database = dependencies.createDatabase(pool);
  pool.on("error", (error) => {
    const errorCode = "code" in error && typeof error.code === "string" ? error.code : error.name;
    console.error(JSON.stringify({ level: "error", event: "sso.database.pool.client_error", errorCode }));
  });

  let lifecycle: "open" | "closing" | "closed" = "open";
  let closePromise: Promise<void> | undefined;
  const assertOpen = (): void => {
    if (lifecycle !== "open") throw new Error("SSO App-owned database runtime is closing or closed.");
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

function productionDependencies(): SsoRuntimeTestDependencies {
  return {
    createPool: (configuration) => new Pool(configuration),
    createDatabase: (pool) => drizzle(pool as Pool, { schema: ssoSchema }),
  };
}

/** Test-bridge-only seam; G3 policy restricts its consumer to apps/sso/tests. */
export function createSsoDatabaseRuntimeForTest(dependencies: SsoRuntimeTestDependencies): SsoDatabaseRuntime {
  const databaseUrl = requireTestDatabaseUrl();
  return createRuntime(databaseUrl, dependencies);
}

export function getSsoDatabaseRuntime(): SsoDatabaseRuntime {
  const databaseUrl = requireTestDatabaseUrl();
  const existing = globalForSso.__carveTimeSsoDatabaseRuntime;
  if (existing) {
    if (globalForSso.__carveTimeSsoDatabaseUrl !== databaseUrl) {
      throw new Error("SSO_DATABASE_URL cannot change while the SSO App-owned runtime is initialized.");
    }
    existing.assertOpen();
    return existing;
  }
  const runtime = createRuntime(databaseUrl, productionDependencies());
  globalForSso.__carveTimeSsoDatabaseUrl = databaseUrl;
  globalForSso.__carveTimeSsoDatabaseRuntime = runtime;
  return runtime;
}
