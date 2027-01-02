import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import {
  createSsoDatabaseRuntimeForTest,
  getSsoDatabaseRuntime,
  type SsoDatabaseRuntime,
  type SsoDatabase,
} from "../db/runtime";

type SsoRuntimeTestGlobal = typeof globalThis & {
  __carveTimeSsoRuntimeTestBridge?: {
    getRuntime(): SsoDatabaseRuntime;
    databaseName(): Promise<string | null>;
    verifyRollback(): Promise<boolean>;
    verifyLifecycleFaultInjection(): Promise<boolean>;
    queryAfterClose(): Promise<unknown>;
  };
};
const runtimeTestGlobal = globalThis as SsoRuntimeTestGlobal;
let lastDatabase: SsoDatabaseRuntime["database"] | undefined;

function getRuntime(): SsoDatabaseRuntime {
  const runtime = getSsoDatabaseRuntime();
  lastDatabase = runtime.database;
  return runtime;
}

async function databaseName(): Promise<string | null> {
  const result = await getRuntime().database.execute(sql`SELECT current_database() AS database_name`);
  const name = result.rows[0]?.["database_name"];
  return typeof name === "string" ? name : null;
}

async function verifyRollback(): Promise<boolean> {
  const database = getRuntime().database;
  const rollback = new Error("SSO_APP_RUNTIME_ROLLBACK_PROBE");
  try {
    await database.transaction(async (transaction) => {
      await transaction.execute(sql`CREATE TEMP TABLE carve_time_sso_rollback_probe (id integer PRIMARY KEY)`);
      await transaction.execute(sql`INSERT INTO carve_time_sso_rollback_probe (id) VALUES (1)`);
      await transaction.transaction(async (savepoint) => {
        await savepoint.execute(sql`INSERT INTO carve_time_sso_rollback_probe (id) VALUES (2)`);
      });
      const rows = await transaction.execute(sql`SELECT count(*)::integer AS count FROM carve_time_sso_rollback_probe`);
      if (Number(rows.rows[0]?.["count"]) !== 2) throw new Error("Sso nested savepoint probe did not persist both writes inside the outer transaction.");
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  const probe = await database.execute(sql`SELECT to_regclass('pg_temp.carve_time_sso_rollback_probe')::text AS relation`);
  const relation = probe.rows[0]?.["relation"];
  return relation === null || relation === undefined;
}

async function verifyLifecycleFaultInjection(): Promise<boolean> {
  if (process.env["DATABASE_ENVIRONMENT"] !== "test") throw new Error("Lifecycle fault injection is test-environment-only.");
  const originalUrl = process.env["SSO_DATABASE_URL"];
  if (!originalUrl) throw new Error("SSO_DATABASE_URL is required for lifecycle fault injection.");

  let poolCreations = 0;
  let endCalls = 0;
  let errorListener: ((error: Error) => void) | undefined;
  let capturedConfiguration: { readonly max: number; readonly connectionString: string } | undefined;
  let resolveEnd!: () => void;
  const pendingEnd = new Promise<void>((resolve) => { resolveEnd = resolve; });
  const fakePool = {
    options: { max: 3 },
    totalCount: 0,
    idleCount: 0,
    waitingCount: 0,
    on(_event: "error", listener: (error: Error) => void) { errorListener = listener; },
    end() { endCalls += 1; return pendingEnd; },
  };
  const runtime = createSsoDatabaseRuntimeForTest({
    createPool(configuration) {
      poolCreations += 1;
      capturedConfiguration = configuration;
      return fakePool;
    },
    createDatabase() { return {} as SsoDatabase; },
  });
  assert.equal(poolCreations, 1);
  assert.equal(capturedConfiguration?.max, 3);
  assert.equal(capturedConfiguration?.connectionString, originalUrl);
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
  assert.match(logEntries[0] ?? "", /sso\.database\.pool\.client_error/);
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
  const terminalFailure = new Error("Sso pool shutdown failure");
  const failedRuntime = createSsoDatabaseRuntimeForTest({
    createPool() {
      return {
        ...fakePool,
        end() { failedEndCalls += 1; return Promise.reject(terminalFailure); },
      };
    },
    createDatabase() { return {} as SsoDatabase; },
  });
  const failedClose = failedRuntime.close();
  assert.strictEqual(failedRuntime.close(), failedClose);
  await assert.rejects(failedClose, (error: unknown) => error === terminalFailure);
  assert.strictEqual(failedRuntime.close(), failedClose);
  assert.throws(() => failedRuntime.assertOpen(), /closing or closed/);
  assert.equal(failedEndCalls, 1);
  return true;
}

async function queryAfterClose(): Promise<unknown> {
  if (!lastDatabase) throw new Error("Sso runtime test database was not initialized.");
  return lastDatabase.execute(sql`SELECT 1`);
}

runtimeTestGlobal.__carveTimeSsoRuntimeTestBridge = {
  getRuntime, databaseName, verifyRollback, verifyLifecycleFaultInjection, queryAfterClose,
};
