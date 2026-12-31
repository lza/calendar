import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { ssoSchema } from "./schema/index";

export const SSO_DATABASE_POOL_MAX = 3 as const;
const APPLICATION_NAME = "carve-time-sso";

export type SsoDatabase = NodePgDatabase<typeof ssoSchema>;

export type SsoDatabaseTransaction = Parameters<
  Parameters<SsoDatabase["transaction"]>[0]
>[0];

export interface SsoDatabaseRuntime {
  readonly database: SsoDatabase;
  readonly poolMax: number;
  readonly poolDiagnostics: {
    readonly max: number;
    readonly totalCount: number;
    readonly idleCount: number;
    readonly waitingCount: number;
  };
  assertOpen(): void;
  close(): Promise<void>;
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
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required for the SSO App-owned database runtime.");
  }
  if (!databaseUrl.startsWith("postgresql://") && !databaseUrl.startsWith("postgres://")) {
    throw new Error("SSO App-owned database runtime requires a PostgreSQL DATABASE_URL.");
  }
  return databaseUrl;
}

export function getSsoDatabaseRuntime(): SsoDatabaseRuntime {
  const databaseUrl = requireTestDatabaseUrl();
  const existing = globalForSso.__carveTimeSsoDatabaseRuntime;
  if (existing) {
    if (globalForSso.__carveTimeSsoDatabaseUrl !== databaseUrl) {
      throw new Error("DATABASE_URL cannot change while the SSO App-owned runtime is initialized.");
    }
    existing.assertOpen();
    return existing;
  }

  const pool = new Pool({
    connectionString: databaseUrl,
    max: SSO_DATABASE_POOL_MAX,
    application_name: APPLICATION_NAME,
  });
  const database = drizzle(pool, { schema: ssoSchema });

  pool.on("error", (error: Error & { code?: string }) => {
    console.error(JSON.stringify({
      level: "error",
      event: "sso.database.pool.client_error",
      errorCode: error.code ?? error.name,
    }));
  });

  let lifecycle: "open" | "closing" | "closed" = "open";
  let closePromise: Promise<void> | undefined;
  const assertOpen = (): void => {
    if (lifecycle !== "open") {
      throw new Error("SSO App-owned database runtime is closing or closed.");
    }
  };

  const runtime: SsoDatabaseRuntime = {
    get database() {
      assertOpen();
      return database;
    },
    get poolMax() {
      return pool.options.max ?? 0;
    },
    get poolDiagnostics() {
      assertOpen();
      return {
        max: pool.options.max ?? 0,
        totalCount: pool.totalCount,
        idleCount: pool.idleCount,
        waitingCount: pool.waitingCount,
      };
    },
    assertOpen,
    close() {
      if (!closePromise) {
        lifecycle = "closing";
        closePromise = Promise.resolve().then(() => pool.end()).finally(() => {
          lifecycle = "closed";
        });
      }
      return closePromise;
    },
  };

  globalForSso.__carveTimeSsoDatabaseUrl = databaseUrl;
  globalForSso.__carveTimeSsoDatabaseRuntime = runtime;
  return runtime;
}
