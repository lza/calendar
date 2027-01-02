import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { eq, lt, sql } from "drizzle-orm";
import { db as calendarDatabase, type DatabaseTransaction } from "@/lib/db/client";
import { consumeAuthRateLimitBucket, createAuthRateLimitEnforcer } from "@/lib/auth-rate-limit";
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
