import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { performance } from "node:perf_hooks";
import { Pool as PgPool } from "pg";
import { eq, lt, sql } from "drizzle-orm";
import { db as calendarDatabase, type DatabaseTransaction } from "@/lib/db/client";
import { consumeAuthRateLimitBucket, createAuthRateLimitEnforcer, enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { authRateLimit } from "@carve-time/sso/db-schema";
import { getSsoRequestRateLimitRuntime } from "@carve-time/sso/request-rate-limit-runtime";
import { test } from "node:test";

interface RuntimeContract {
  readonly poolMax: number;
  assertOpen(): void;
  close(): Promise<void>;
}
interface RuntimeTestBridge {
  getRuntime(): RuntimeContract;
  databaseIdentity(): Promise<{ databaseName: string | null; roleName: string | null }>;
  verifyUpsertRollback(): Promise<boolean>;
  verifyLifecycleFaultInjection(): Promise<boolean>;
  runMaintenanceWorker(input: {
    readonly token: string;
    readonly runId: string;
    readonly attempt: number;
    readonly signal?: AbortSignal;
  }, fetcher: typeof fetch): Promise<{ readonly status: "SUCCEEDED" | "SKIPPED_OVERLAP" | "IDEMPOTENT_REPLAY"; readonly deletedCount: number }>;
}
type RuntimeTestGlobal = typeof globalThis & {
  __carveTimeSsoRequestRateLimitRuntimeTestBridge?: RuntimeTestBridge;
};
const runtimeTestGlobal = globalThis as RuntimeTestGlobal;

test("real SSO bucket consumption and Calendar cleanup use separate PostgreSQL identities", async () => {
  assert.equal(process.env["DATABASE_ENVIRONMENT"], "test");
  const runtime = getSsoRequestRateLimitRuntime();
  const bucket = { scope: "integration:rate-limit-composition", identifier: "composition-" + randomUUID(), limit: 1, windowMs: 60_000 };
  const key = createHash("sha256").update(bucket.scope + ":" + bucket.identifier.trim().toLowerCase()).digest("hex");
  const rollback = new Error("SSO_RATE_LIMIT_COMPOSITION_ROLLBACK");
  let calendarCleanupRole: string | null = null;
  let cleanupError: unknown;
  let resolveCleanup!: () => void;
  const cleanupObserved = new Promise<void>((resolve) => { resolveCleanup = resolve; });
  try {
    await runtime.database.transaction(async (transaction) => {
      const identity = await transaction.execute(sql`SELECT current_user AS role_name`);
      assert.equal(identity.rows[0]?.["role_name"], "sso_request_runtime");
      const enforce = createAuthRateLimitEnforcer({
        cleanupEvery: 2,
        consumeBucket: (candidate) => consumeAuthRateLimitBucket(transaction as unknown as DatabaseTransaction, candidate),
        cleanupExpiredBuckets: async () => {
          try {
            const calendarIdentity = await calendarDatabase.execute(sql`SELECT current_user AS role_name`);
            calendarCleanupRole = typeof calendarIdentity.rows[0]?.["role_name"] === "string" ? String(calendarIdentity.rows[0]["role_name"]) : null;
            await calendarDatabase.delete(authRateLimit).where(lt(authRateLimit.updatedAt, new Date(Date.now() - 48 * 60 * 60 * 1000))).execute();
          } catch (error) {
            cleanupError = error;
          } finally {
            resolveCleanup();
          }
        },
      });
      const request = new Request("https://example.test/api/auth/login");
      assert.equal(await enforce(request, [bucket]), null);
      const denied = await enforce(request, [bucket]);
      assert.equal(denied?.status, 429);
      assert.ok(denied?.headers.get("Retry-After"));
      assert.equal(denied?.headers.get("Cache-Control"), "no-store");
      const rows = await transaction.select({ count: authRateLimit.count }).from(authRateLimit).where(eq(authRateLimit.key, key)).limit(1);
      assert.equal(rows[0]?.count, 2);
      await cleanupObserved;
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  assert.equal(cleanupError, undefined);
  assert.equal(calendarCleanupRole, "calendar_runtime");
  const afterRollback = await runtime.database.select({ key: authRateLimit.key }).from(authRateLimit).where(eq(authRateLimit.key, key)).limit(1);
  assert.equal(afterRollback.length, 0);
});
test("central request adapter consumes through sso_request_runtime and fails closed without Calendar fallback", async () => {
  assert.equal(process.env["DATABASE_ENVIRONMENT"], "test");
  const migrationUrl = process.env["MIGRATION_DATABASE_URL"];
  assert.ok(migrationUrl, "MIGRATION_DATABASE_URL must be configured by isolated PostgreSQL CI.");
  const runtime = getSsoRequestRateLimitRuntime();
  const admin = new PgPool({ connectionString: migrationUrl, max: 1 });
  const bucket = { scope: "integration:central-request-adapter", identifier: randomUUID(), limit: 1, windowMs: 60_000 };
  const key = createHash("sha256").update(bucket.scope + ":" + bucket.identifier.trim().toLowerCase()).digest("hex");
  try {
    assert.equal(await enforceAuthRateLimit(new Request("https://example.test/api/auth/login"), [bucket]), null);
    const identity = await runtime.database.execute(sql`SELECT current_user AS role_name`);
    assert.equal(identity.rows[0]?.["role_name"], "sso_request_runtime");
    const first = await admin.query<{ count: number }>('SELECT "count" FROM public."AuthRateLimit" WHERE "key" = $1', [key]);
    assert.equal(first.rows[0]?.count, 1);
    const denied = await enforceAuthRateLimit(new Request("https://example.test/api/auth/login"), [bucket]);
    assert.equal(denied?.status, 429);
    assert.ok(denied?.headers.get("Retry-After"));
    assert.equal(denied?.headers.get("Cache-Control"), "no-store");
    const second = await admin.query<{ count: number }>('SELECT "count" FROM public."AuthRateLimit" WHERE "key" = $1', [key]);
    assert.equal(second.rows[0]?.count, 2);

    const failClosedBucket = { ...bucket, scope: "integration:central-request-adapter-fail-closed", identifier: randomUUID() };
    const failClosedKey = createHash("sha256").update(failClosedBucket.scope + ":" + failClosedBucket.identifier.trim().toLowerCase()).digest("hex");
    const originalUrl = process.env["SSO_REQUEST_DATABASE_URL"];
    assert.ok(originalUrl);
    process.env["SSO_REQUEST_DATABASE_URL"] = "postgresql://sso_request_runtime:invalid@127.0.0.1:1/invalid";
    try {
      await assert.rejects(enforceAuthRateLimit(new Request("https://example.test/api/auth/login"), [failClosedBucket]), /SSO_REQUEST_DATABASE_URL cannot change/);
    } finally {
      process.env["SSO_REQUEST_DATABASE_URL"] = originalUrl;
    }
    const fallback = await admin.query<{ count: number }>('SELECT "count" FROM public."AuthRateLimit" WHERE "key" = $1', [failClosedKey]);
    assert.equal(fallback.rowCount, 0, "SSO runtime admission failure must not write through Calendar applicationDb.");
  } finally {
    await admin.query('DELETE FROM public."AuthRateLimit" WHERE "key" = $1', [key]);
    await admin.end();
  }
});

test("SSO request-rate-limit runtime is isolated, role-bound and terminally closeable", async () => {
  const bridge = runtimeTestGlobal.__carveTimeSsoRequestRateLimitRuntimeTestBridge;
  assert.ok(bridge);
  assert.equal(process.env["DATABASE_ENVIRONMENT"], "test");
  const runtime = bridge.getRuntime();
  try {
    assert.equal(runtime.poolMax, 1);
    const identity = await bridge.databaseIdentity();
    assert.equal(identity.databaseName, "calendar_auth_test");
    assert.equal(identity.roleName, "sso_request_runtime");
    assert.equal(await bridge.verifyUpsertRollback(), true);
    assert.equal(await bridge.verifyLifecycleFaultInjection(), true);
    const close = runtime.close();
    assert.strictEqual(runtime.close(), close);
    await close;
    assert.throws(() => runtime.assertOpen(), /closing or closed/);
    assert.throws(() => bridge.getRuntime(), /closing or closed/);
  } finally {
    await Promise.allSettled([runtime.close()]);
  }
});


const maintenanceTrust = {
  issuer: "https://maintenance-issuer.example.test",
  audience: "carve-time-maintenance-test",
  subject: "repo:lza/calendar:environment:maintenance-test",
  jwksUri: "https://maintenance-issuer.example.test/.well-known/jwks.json",
} as const;
const maintenanceKeyPair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const maintenanceJwk = {
  ...maintenanceKeyPair.publicKey.export({ format: "jwk" }),
  kid: "maintenance-integration-key",
  use: "sig",
  alg: "RS256",
  key_ops: ["verify"],
};

function createMaintenanceToken(): string {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", kid: "maintenance-integration-key" })).toString("base64url");
  const claims = Buffer.from(JSON.stringify({
    iss: maintenanceTrust.issuer,
    sub: maintenanceTrust.subject,
    aud: maintenanceTrust.audience,
    iat: now - 1,
    exp: now + 180,
  })).toString("base64url");
  const signed = header + "." + claims;
  const signature = sign("RSA-SHA256", Buffer.from(signed, "ascii"), maintenanceKeyPair.privateKey).toString("base64url");
  return signed + "." + signature;
}

async function withMaintenanceWorkerHarness<T>(
  statementTimeoutMs: number,
  action: (context: { admin: PgPool; observer: PgPool; token: string; fetcher: typeof fetch; jwksFetchCount: () => number }) => Promise<T>,
): Promise<T> {
  const databaseUrl = process.env["SSO_DATABASE_URL"];
  const migrationUrl = process.env["MIGRATION_DATABASE_URL"];
  assert.ok(databaseUrl, "SSO_DATABASE_URL must be configured by isolated PostgreSQL CI.");
  assert.ok(migrationUrl, "MIGRATION_DATABASE_URL must be configured by isolated PostgreSQL CI.");
  const envKeys = [
    "SSO_MAINTENANCE_WORKER_ENABLED",
    "SSO_MAINTENANCE_OIDC_ISSUER",
    "SSO_MAINTENANCE_OIDC_AUDIENCE",
    "SSO_MAINTENANCE_OIDC_SUBJECT",
    "SSO_MAINTENANCE_OIDC_JWKS_URI",
    "SSO_MAINTENANCE_STATEMENT_TIMEOUT_MS",
    "SSO_MAINTENANCE_JOB_HARD_TIMEOUT_MS",
  ] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  for (const [key, value] of [
    ["SSO_MAINTENANCE_WORKER_ENABLED", "true"],
    ["SSO_MAINTENANCE_OIDC_ISSUER", maintenanceTrust.issuer],
    ["SSO_MAINTENANCE_OIDC_AUDIENCE", maintenanceTrust.audience],
    ["SSO_MAINTENANCE_OIDC_SUBJECT", maintenanceTrust.subject],
    ["SSO_MAINTENANCE_OIDC_JWKS_URI", maintenanceTrust.jwksUri],
    ["SSO_MAINTENANCE_STATEMENT_TIMEOUT_MS", String(statementTimeoutMs)],
    ["SSO_MAINTENANCE_JOB_HARD_TIMEOUT_MS", "10000"],
  ] as const) process.env[key] = value;

  let jwksFetches = 0;
  const fetcher: typeof fetch = async (input: RequestInfo | URL): Promise<Response> => {
    jwksFetches += 1;
    const url = input instanceof URL ? input : new URL(String(input));
    assert.equal(url.href, maintenanceTrust.jwksUri);
    return new Response(JSON.stringify({ keys: [maintenanceJwk] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  const admin = new PgPool({ connectionString: migrationUrl, max: 2 });
  const observer = new PgPool({ connectionString: databaseUrl, max: 1 });
  try {
    const identity = await observer.query<{ database_name: string; role_name: string }>(
      "SELECT current_database() AS database_name, current_user AS role_name",
    );
    assert.equal(identity.rows[0]?.database_name, "calendar_auth_test");
    assert.equal(identity.rows[0]?.role_name, "sso_runtime");
    return await action({ admin, observer, token: createMaintenanceToken(), fetcher, jwksFetchCount: () => jwksFetches });
  } finally {
    for (const key of envKeys) {
      const previous = previousEnv.get(key);
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    }
    await Promise.all([admin.end(), observer.end()]);
  }
}

async function waitForMaintenanceDeleteLock(admin: PgPool, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastWaiters: Array<{
    pid: number;
    application_name: string | null;
    locktype: string;
    mode: string;
    wait_event_type: string | null;
    wait_event: string | null;
  }> = [];
  while (Date.now() < deadline) {
    // pg_stat_activity hides some per-backend fields from ordinary roles. Observe
    // the ungranted transactionid lock directly, then use application_name only
    // to attribute that waiter to the isolated maintenance Worker.
    const result = await admin.query<{
      pid: number;
      application_name: string | null;
      locktype: string;
      mode: string;
      wait_event_type: string | null;
      wait_event: string | null;
    }>(
      "SELECT a.pid, a.application_name, l.locktype, l.mode, a.wait_event_type, a.wait_event " +
      "FROM pg_locks AS l JOIN pg_stat_activity AS a ON a.pid = l.pid " +
      "WHERE a.application_name = 'carve-time-sso-rate-limit-maintenance' " +
      "AND l.locktype = 'transactionid' AND NOT l.granted",
    );
    lastWaiters = result.rows;
    if (lastWaiters.length > 0) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("Maintenance Worker did not reach PostgreSQL transaction-id lock wait; matching waiters: " + JSON.stringify(lastWaiters));
}

async function seedMaintenanceRows(admin: PgPool, prefix: string, staleCount: number): Promise<string> {
  await admin.query(
    'INSERT INTO public."AuthRateLimit" ("key", "count", "windowStartedAt", "updatedAt")\n' +
    "SELECT $1 || '-' || lpad(sequence::text, 4, '0'), 1, clock_timestamp(), clock_timestamp() - interval '49 hours'\n" +
    "FROM generate_series(1, $2::integer) AS series(sequence)",
    [prefix, staleCount],
  );
  const freshKey = prefix + "-fresh";
  await admin.query(
    'INSERT INTO public."AuthRateLimit" ("key", "count", "windowStartedAt", "updatedAt") VALUES ($1, 1, clock_timestamp(), clock_timestamp() - interval \'47 hours\')',
    [freshKey],
  );
  return freshKey;
}

async function readMaintenanceAudit(observer: PgPool, runId: string): Promise<Array<{
  event_type: string;
  actor_type: string | null;
  actor_issuer: string | null;
  actor_subject: string | null;
  invocation_id: string | null;
  attempt: number | null;
}>> {
  const result = await observer.query<{
    event_type: string;
    actor_type: string | null;
    actor_issuer: string | null;
    actor_subject: string | null;
    invocation_id: string | null;
    attempt: number | null;
  }>(
    'SELECT "eventType" AS event_type, "actorType" AS actor_type, "actorIssuer" AS actor_issuer,\n' +
    '"actorSubject" AS actor_subject, "invocationId" AS invocation_id, "attempt"\n' +
    'FROM public."AuthAuditEvent" WHERE "operationKey" = $1 AND "runId" = $2 ORDER BY "createdAt", "id"',
    ["maintenance.authratelimit.cleanup", runId],
  );
  return result.rows;
}

test("SSO maintenance Worker uses sso_runtime, removes expired buckets and preserves newer buckets", async () => {
  await withMaintenanceWorkerHarness(5_000, async ({ admin, observer, token, fetcher, jwksFetchCount }) => {
    const runId = randomUUID();
    const prefix = "maint-" + runId;
    const freshKey = await seedMaintenanceRows(admin, prefix, 512);
    const startedAt = performance.now();
    const result = await runtimeTestGlobal.__carveTimeSsoRequestRateLimitRuntimeTestBridge!.runMaintenanceWorker({ token, runId, attempt: 1 }, fetcher);
    const elapsedMs = Math.round((performance.now() - startedAt) * 100) / 100;
    assert.equal(result.status, "SUCCEEDED");
    assert.equal(jwksFetchCount(), 1);
    assert.ok(result.deletedCount >= 512);
    const remaining = await admin.query<{ key: string }>(
      'SELECT "key" FROM public."AuthRateLimit" WHERE "key" LIKE $1 || \'%\' ORDER BY "key"',
      [prefix],
    );
    assert.deepEqual(remaining.rows.map((row) => row.key), [freshKey]);
    const audit = await readMaintenanceAudit(observer, runId);
    assert.deepEqual(audit.map((event) => event.event_type).sort(), ["STARTED", "SUCCEEDED"].sort());
    assert.ok(audit.every((event) =>
      event.actor_type === "workload"
      && event.actor_issuer === maintenanceTrust.issuer
      && event.actor_subject === maintenanceTrust.subject
      && event.invocation_id !== null
      && event.attempt === 1
    ));
    process.stdout.write(JSON.stringify({
      event: "sso.maintenance.integration.measurement",
      databaseRole: "sso_runtime",
      seededExpiredRows: 512,
      deletedRows: result.deletedCount,
      elapsedWorkerMs: elapsedMs,
    }) + "\n");
    await admin.query(
      'DELETE FROM public."AuthRateLimit" WHERE "key" LIKE $1 || \'%\'',
      [prefix],
    );
  });
});

test("SSO maintenance Worker records SKIPPED_OVERLAP without deleting while another invocation owns the lock", async () => {
  await withMaintenanceWorkerHarness(5_000, async ({ admin, observer, token, fetcher, jwksFetchCount }) => {
    const runId = randomUUID();
    const prefix = "maint-overlap-" + runId;
    await seedMaintenanceRows(admin, prefix, 1);
    const blocker = await admin.connect();
    try {
      await blocker.query("BEGIN");
      await blocker.query("SELECT pg_advisory_xact_lock(20270101, 38010)");
      const result = await runtimeTestGlobal.__carveTimeSsoRequestRateLimitRuntimeTestBridge!.runMaintenanceWorker({ token, runId, attempt: 1 }, fetcher);
      assert.deepEqual(result, { status: "SKIPPED_OVERLAP", deletedCount: 0 });
      assert.equal(jwksFetchCount(), 1);
      const remaining = await admin.query<{ key: string }>(
        'SELECT "key" FROM public."AuthRateLimit" WHERE "key" LIKE $1 || \'%\' ORDER BY "key"',
        [prefix],
      );
      assert.equal(remaining.rowCount, 2);
      const audit = await readMaintenanceAudit(observer, runId);
      assert.deepEqual(audit.map((event) => event.event_type).sort(), ["STARTED", "SKIPPED_OVERLAP"].sort());
    } finally {
      await blocker.query("ROLLBACK");
      blocker.release();
      await admin.query('DELETE FROM public."AuthRateLimit" WHERE "key" LIKE $1 || \'%\'', [prefix]);
    }
  });
});

test("SSO maintenance Worker rolls back DELETE and records FAILED when PostgreSQL statement timeout fires", async () => {
  await withMaintenanceWorkerHarness(8_000, async ({ admin, observer, token, fetcher, jwksFetchCount }) => {
    const runId = randomUUID();
    const prefix = "maint-timeout-" + runId;
    await seedMaintenanceRows(admin, prefix, 1);
    const lockedKey = prefix + "-0001";
    const blocker = await admin.connect();
    try {
      await blocker.query("BEGIN");
      await blocker.query('SELECT "updatedAt" FROM public."AuthRateLimit" WHERE "key" = $1 FOR UPDATE', [lockedKey]);
      const running = runtimeTestGlobal.__carveTimeSsoRequestRateLimitRuntimeTestBridge!.runMaintenanceWorker({ token, runId, attempt: 1 }, fetcher);
      await waitForMaintenanceDeleteLock(admin);
      let workerError: unknown;
      try {
        await running;
      } catch (error) {
        workerError = error;
      }
      assert.ok(workerError instanceof Error);
      assert.match(workerError.message, /^Failed query: DELETE/);
      const cause = (workerError as Error & { cause?: unknown }).cause;
      assert.ok(typeof cause === "object" && cause !== null && "code" in cause);
      assert.equal(cause.code, "57014");
      assert.equal(jwksFetchCount(), 1);
      const remaining = await admin.query<{ key: string }>(
        'SELECT "key" FROM public."AuthRateLimit" WHERE "key" LIKE $1 || \'%\' ORDER BY "key"',
        [prefix],
      );
      assert.equal(remaining.rowCount, 2);
      const audit = await readMaintenanceAudit(observer, runId);
      assert.deepEqual(audit.map((event) => event.event_type).sort(), ["STARTED", "FAILED"].sort());
    } finally {
      await blocker.query("ROLLBACK");
      blocker.release();
      await admin.query('DELETE FROM public."AuthRateLimit" WHERE "key" LIKE $1 || \'%\'', [prefix]);
    }
  });
});

test("SSO maintenance Worker observes cancellation during DELETE, rolls back and records FAILED", async () => {
  await withMaintenanceWorkerHarness(9_000, async ({ admin, observer, token, fetcher, jwksFetchCount }) => {
    const runId = randomUUID();
    const prefix = "maint-cancel-" + runId;
    await seedMaintenanceRows(admin, prefix, 1);
    const lockedKey = prefix + "-0001";
    const blocker = await admin.connect();
    const controller = new AbortController();
    try {
      await blocker.query("BEGIN");
      await blocker.query('SELECT "updatedAt" FROM public."AuthRateLimit" WHERE "key" = $1 FOR UPDATE', [lockedKey]);
      const running = runtimeTestGlobal.__carveTimeSsoRequestRateLimitRuntimeTestBridge!.runMaintenanceWorker({ token, runId, attempt: 1, signal: controller.signal }, fetcher);
      let workerState = "pending";
      void running.then(
        (result) => { workerState = "resolved:" + result.status; },
        (error: unknown) => { workerState = "rejected:" + (error instanceof Error ? error.message : String(error)); },
      );
      try {
        await waitForMaintenanceDeleteLock(admin, 7000);
      } catch (error) {
        throw new Error("Cancellation test failed to observe the DELETE lock wait; Worker state: " + workerState + "; JWKS fetch calls: " + jwksFetchCount(), { cause: error });
      }
      controller.abort();
      await blocker.query("ROLLBACK");
      let workerError: unknown;
      try {
        await running;
      } catch (error) {
        workerError = error;
      }
      assert.ok(workerError instanceof Error);
      assert.match(workerError.message, /SSO_MAINTENANCE_CANCELLED_AFTER_DELETE/);
      assert.equal(jwksFetchCount(), 1);
      const remaining = await admin.query<{ key: string }>(
        'SELECT "key" FROM public."AuthRateLimit" WHERE "key" LIKE $1 || \'%\'',
        [prefix],
      );
      assert.equal(remaining.rowCount, 2);
      const audit = await readMaintenanceAudit(observer, runId);
      assert.deepEqual(audit.map((event) => event.event_type).sort(), ["STARTED", "FAILED"].sort());
    } finally {
      await blocker.query("ROLLBACK").catch(() => undefined);
      blocker.release();
      await admin.query('DELETE FROM public."AuthRateLimit" WHERE "key" LIKE $1 || \'%\'', [prefix]);
    }
  });
});
