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
  readonly connectionTimeoutMillis: number;
  readonly idleTimeoutMillis: number;
}
export interface SsoRequestRateLimitRuntimeTestDependencies {
  createPool(configuration: PoolConfiguration): RuntimePool;
  createDatabase(pool: RuntimePool): SsoRequestRateLimitDatabase;
}
type RuntimeGlobal = typeof globalThis & {
  __carveTimeSsoRequestRateLimitRuntime?: SsoRequestRateLimitRuntime;
  __carveTimeSsoRequestRateLimitDatabaseUrl?: string;
  __carveTimeSsoRequestRateLimitProcessLifecycleManaged?: boolean;
  __carveTimeSsoRequestRateLimitShutdown?: () => Promise<void>;
};
const globalForSsoRequestRateLimit = globalThis as RuntimeGlobal;

function requireDatabaseUrl(): string {
  const environment = process.env["DATABASE_ENVIRONMENT"];
  if (environment !== "test" && environment !== "production") {
    throw new Error("SSO request-rate-limit runtime requires DATABASE_ENVIRONMENT=test or production.");
  }
  if (environment === "production" &&
      (process.env["NODE_ENV"] !== "production" ||
       globalForSsoRequestRateLimit.__carveTimeSsoRequestRateLimitProcessLifecycleManaged !== true ||
       typeof globalForSsoRequestRateLimit.__carveTimeSsoRequestRateLimitShutdown !== "function")) {
    throw new Error("Production SSO request-rate-limit Pool admission requires the managed Next.js standalone process lifecycle.");
  }
  const databaseUrl = process.env["SSO_REQUEST_DATABASE_URL"]?.trim();
  if (!databaseUrl) throw new Error("SSO_REQUEST_DATABASE_URL is required for the SSO request-rate-limit runtime.");
  let parsed: URL;
  try { parsed = new URL(databaseUrl); } catch {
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
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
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
function runtimeDependencies(): SsoRequestRateLimitRuntimeTestDependencies {
  return {
    createPool: (configuration) => new Pool(configuration),
    createDatabase: (pool) => drizzle(pool as Pool, { schema: requestRateLimitSchema }),
  };
}

function requireTestDatabaseUrl(): string {
  if (process.env["DATABASE_ENVIRONMENT"] !== "test") {
    throw new Error("SSO request-rate-limit test factory is restricted to isolated test environments.");
  }
  return requireDatabaseUrl();
}

/** Test-bridge-only seam; only apps/sso/tests may import this factory. */
export function createSsoRequestRateLimitRuntimeForTest(dependencies: SsoRequestRateLimitRuntimeTestDependencies): SsoRequestRateLimitRuntime {
  return createRuntime(requireTestDatabaseUrl(), dependencies);
}

/** Lazily creates the process singleton for test or explicitly managed production consumers. */
export function getSsoRequestRateLimitRuntime(): SsoRequestRateLimitRuntime {
  const databaseUrl = requireDatabaseUrl();
  const existing = globalForSsoRequestRateLimit.__carveTimeSsoRequestRateLimitRuntime;
  if (existing) {
    if (globalForSsoRequestRateLimit.__carveTimeSsoRequestRateLimitDatabaseUrl !== databaseUrl) {
      throw new Error("SSO_REQUEST_DATABASE_URL cannot change while the SSO request-rate-limit runtime is initialized.");
    }
    existing.assertOpen();
    return existing;
  }
  const runtime = createRuntime(databaseUrl, runtimeDependencies());
  globalForSsoRequestRateLimit.__carveTimeSsoRequestRateLimitDatabaseUrl = databaseUrl;
  globalForSsoRequestRateLimit.__carveTimeSsoRequestRateLimitRuntime = runtime;
  return runtime;
}

/** Called only by the standalone process exit coordinator after Next.js has drained HTTP requests. */
export async function closeSsoRequestRateLimitRuntimeForProcessShutdown(): Promise<void> {
  const runtime = globalForSsoRequestRateLimit.__carveTimeSsoRequestRateLimitRuntime;
  if (runtime) await runtime.close();
}
