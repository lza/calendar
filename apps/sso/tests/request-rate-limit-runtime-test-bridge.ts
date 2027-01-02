import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  createSsoRequestRateLimitRuntimeForTest,
  getSsoRequestRateLimitRuntime,
  type SsoRequestRateLimitDatabase,
  type SsoRequestRateLimitRuntime,
} from "../db/request-rate-limit-runtime";
import { authRateLimit } from "../db/schema/auth-rate-limit";
import { runAuthRateLimitCleanupWithFetcherForTest } from "../maintenance/auth-rate-limit-cleanup";

type RuntimeTestGlobal = typeof globalThis & {
  __carveTimeSsoRequestRateLimitRuntimeTestBridge?: {
    getRuntime(): SsoRequestRateLimitRuntime;
    databaseIdentity(): Promise<{ databaseName: string | null; roleName: string | null }>;
    verifyUpsertRollback(): Promise<boolean>;
    verifyLifecycleFaultInjection(): Promise<boolean>;
    runMaintenanceWorker(input: Parameters<typeof runAuthRateLimitCleanupWithFetcherForTest>[0], fetcher: typeof fetch): ReturnType<typeof runAuthRateLimitCleanupWithFetcherForTest>;
  };
};
const runtimeTestGlobal = globalThis as RuntimeTestGlobal;

function getRuntime(): SsoRequestRateLimitRuntime {
  return getSsoRequestRateLimitRuntime();
}

async function databaseIdentity(): Promise<{ databaseName: string | null; roleName: string | null }> {
  const result = await getRuntime().database.execute(sql`SELECT current_database() AS database_name, current_user AS role_name`);
  const row = result.rows[0];
  return {
    databaseName: typeof row?.["database_name"] === "string" ? row["database_name"] : null,
    roleName: typeof row?.["role_name"] === "string" ? row["role_name"] : null,
  };
}

async function verifyUpsertRollback(): Promise<boolean> {
  const database = getRuntime().database;
  const rollback = new Error("SSO_REQUEST_RATE_LIMIT_UPSERT_ROLLBACK");
  try {
    await database.transaction(async (transaction) => {
      const key = "runtime-probe-" + randomUUID();
      const first = await transaction.insert(authRateLimit).values({
        key, count: 1, windowStartedAt: new Date(), updatedAt: new Date(),
      }).returning({ count: authRateLimit.count });
      const second = await transaction.insert(authRateLimit).values({
        key, count: 1, windowStartedAt: new Date(), updatedAt: new Date(),
      }).onConflictDoUpdate({
        target: authRateLimit.key,
        set: { count: sql`"AuthRateLimit"."count" + 1`, updatedAt: new Date() },
      }).returning({ count: authRateLimit.count });
      assert.equal(first[0]?.count, 1);
      assert.equal(second[0]?.count, 2);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  return true;
}

async function verifyLifecycleFaultInjection(): Promise<boolean> {
  if (process.env["DATABASE_ENVIRONMENT"] !== "test") throw new Error("Lifecycle fault injection is test-environment-only.");
  const originalUrl = process.env["SSO_REQUEST_DATABASE_URL"];
  if (!originalUrl) throw new Error("SSO_REQUEST_DATABASE_URL is required for lifecycle fault injection.");

  let poolCreations = 0;
  let endCalls = 0;
  let errorListener: ((error: Error) => void) | undefined;
  let capturedConfiguration: { readonly max: number; readonly connectionString: string; readonly application_name: string } | undefined;
  let resolveEnd!: () => void;
  const pendingEnd = new Promise<void>((resolve) => { resolveEnd = resolve; });
  const fakePool = {
    options: { max: 1 }, totalCount: 0, idleCount: 0, waitingCount: 0,
    on(_event: "error", listener: (error: Error) => void) { errorListener = listener; },
    end() { endCalls += 1; return pendingEnd; },
  };
  const runtime = createSsoRequestRateLimitRuntimeForTest({
    createPool(configuration) { poolCreations += 1; capturedConfiguration = configuration; return fakePool; },
    createDatabase() { return {} as SsoRequestRateLimitDatabase; },
  });
  assert.equal(poolCreations, 1);
  assert.equal(capturedConfiguration?.max, 1);
  assert.equal(capturedConfiguration?.connectionString, originalUrl);
  assert.equal(capturedConfiguration?.application_name, "carve-time-sso-request-rate-limit");
  assert.ok(errorListener);

  const logEntries: string[] = [];
  const originalConsoleError = console.error;
  console.error = (...values: unknown[]) => { logEntries.push(values.map(String).join(" ")); };
  try {
    errorListener(new Error("sensitive connection string must never be logged"));
  } finally {
    console.error = originalConsoleError;
  }
  assert.equal(logEntries.length, 1);
  assert.match(logEntries[0] ?? "", /sso\.request_rate_limit\.pool\.client_error/);
  assert.doesNotMatch(logEntries[0] ?? "", /sensitive connection string|postgres(?:ql)?:\/\//i);

  const closePromise = runtime.close();
  assert.strictEqual(runtime.close(), closePromise);
  assert.throws(() => runtime.assertOpen(), /closing or closed/);
  assert.throws(() => runtime.database, /closing or closed/);
  await Promise.resolve();
  assert.equal(endCalls, 1);
  resolveEnd();
  await closePromise;
  assert.strictEqual(runtime.close(), closePromise);
  assert.throws(() => runtime.assertOpen(), /closing or closed/);
  assert.equal(poolCreations, 1);
  assert.equal(endCalls, 1);

  let failedEndCalls = 0;
  const terminalFailure = new Error("SSO request-rate-limit Pool shutdown failure");
  const failedRuntime = createSsoRequestRateLimitRuntimeForTest({
    createPool() {
      return { ...fakePool, end() { failedEndCalls += 1; return Promise.reject(terminalFailure); } };
    },
    createDatabase() { return {} as SsoRequestRateLimitDatabase; },
  });
  const failedClose = failedRuntime.close();
  assert.strictEqual(failedRuntime.close(), failedClose);
  await assert.rejects(failedClose, (error: unknown) => error === terminalFailure);
  assert.strictEqual(failedRuntime.close(), failedClose);
  assert.throws(() => failedRuntime.assertOpen(), /closing or closed/);
  assert.equal(failedEndCalls, 1);
  return true;
}

runtimeTestGlobal.__carveTimeSsoRequestRateLimitRuntimeTestBridge = {
  getRuntime, databaseIdentity, verifyUpsertRollback, verifyLifecycleFaultInjection,
  runMaintenanceWorker: (input, fetcher) => runAuthRateLimitCleanupWithFetcherForTest(input, fetcher),
};
