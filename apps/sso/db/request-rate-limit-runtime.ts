import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { authRateLimit } from "./schema/auth-rate-limit";

export const SSO_REQUEST_RATE_LIMIT_POOL_MAX = 1 as const;
const APPLICATION_NAME = "carve-time-sso-request-rate-limit";
const requestRateLimitSchema = { authRateLimit } as const;

export type SsoRequestRateLimitDatabase = NodePgDatabase<typeof requestRateLimitSchema>;

export interface SsoRequestRateLimitRuntime {
  readonly database: SsoRequestRateLimitDatabase;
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
export interface SsoRequestRateLimitRuntimeTestDependencies {
  createPool(configuration: PoolConfiguration): RuntimePool;
  createDatabase(pool: RuntimePool): SsoRequestRateLimitDatabase;
}

type RuntimeGlobal = typeof globalThis & {
  __carveTimeSsoRequestRateLimitRuntime?: SsoRequestRateLimitRuntime;
  __carveTimeSsoRequestRateLimitDatabaseUrl?: string;
};
const globalForSsoRequestRateLimit = globalThis as RuntimeGlobal;

function requireTestDatabaseUrl(): string {
  if (process.env["DATABASE_ENVIRONMENT"] !== "test") {
    throw new Error("SSO request-rate-limit runtime is restricted to isolated test environments; production Pool admission is not authorized.");
  }
  const databaseUrl = process.env["SSO_REQUEST_DATABASE_URL"]?.trim();
  if (!databaseUrl) throw new Error("SSO_REQUEST_DATABASE_URL is required for the SSO request-rate-limit runtime.");
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error("SSO request-rate-limit runtime requires a valid PostgreSQL SSO_REQUEST_DATABASE_URL.");
  }
  if ((parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") ||
      decodeURIComponent(parsed.username) !== "sso_request_runtime") {
    throw new Error("SSO_REQUEST_DATABASE_URL must use the sso_request_runtime PostgreSQL identity.");
  }
  return databaseUrl;
}

function createRuntime(databaseUrl: string, dependencies: SsoRequestRateLimitRuntimeTestDependencies): SsoRequestRateLimitRuntime {
  const pool = dependencies.createPool({
    connectionString: databaseUrl,
    max: SSO_REQUEST_RATE_LIMIT_POOL_MAX,
    application_name: APPLICATION_NAME,
  });
  const database = dependencies.createDatabase(pool);
  pool.on("error", (error) => {
    const errorCode = "code" in error && typeof error.code === "string" ? error.code : error.name;
    console.error(JSON.stringify({ level: "error", event: "sso.request_rate_limit.pool.client_error", errorCode }));
  });

  let lifecycle: "open" | "closing" | "closed" = "open";
  let closePromise: Promise<void> | undefined;
  const assertOpen = (): void => {
    if (lifecycle !== "open") throw new Error("SSO request-rate-limit runtime is closing or closed.");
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

function productionDependencies(): SsoRequestRateLimitRuntimeTestDependencies {
  return {
    createPool: (configuration) => new Pool(configuration),
    createDatabase: (pool) => drizzle(pool as Pool, { schema: requestRateLimitSchema }),
  };
}

/** Test-bridge-only seam; only apps/sso/tests may import this factory. */
export function createSsoRequestRateLimitRuntimeForTest(
  dependencies: SsoRequestRateLimitRuntimeTestDependencies,
): SsoRequestRateLimitRuntime {
  return createRuntime(requireTestDatabaseUrl(), dependencies);
}

/** Isolated-test-only singleton; production request consumers remain on the transitional root runtime. */
export function getSsoRequestRateLimitRuntime(): SsoRequestRateLimitRuntime {
  const databaseUrl = requireTestDatabaseUrl();
  const existing = globalForSsoRequestRateLimit.__carveTimeSsoRequestRateLimitRuntime;
  if (existing) {
    if (globalForSsoRequestRateLimit.__carveTimeSsoRequestRateLimitDatabaseUrl !== databaseUrl) {
      throw new Error("SSO_REQUEST_DATABASE_URL cannot change while the SSO request-rate-limit runtime is initialized.");
    }
    existing.assertOpen();
    return existing;
  }
  const runtime = createRuntime(databaseUrl, productionDependencies());
  globalForSsoRequestRateLimit.__carveTimeSsoRequestRateLimitDatabaseUrl = databaseUrl;
  globalForSsoRequestRateLimit.__carveTimeSsoRequestRateLimitRuntime = runtime;
  return runtime;
}
