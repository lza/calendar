import assert from "node:assert/strict";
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
