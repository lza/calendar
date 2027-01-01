import assert from "node:assert/strict";
import { test } from "node:test";

interface PoolDiagnostics {
  readonly max: number; readonly totalCount: number; readonly idleCount: number; readonly waitingCount: number;
}
interface RuntimeContract {
  readonly database: object; readonly poolMax: number; readonly poolDiagnostics: PoolDiagnostics;
  assertOpen(): void; close(): Promise<void>;
}
interface RuntimeTestBridge {
  getRuntime(): RuntimeContract; databaseName(): Promise<string | null>; verifyRollback(): Promise<boolean>;
  verifyLifecycleFaultInjection(): Promise<boolean>; queryAfterClose(): Promise<unknown>;
}
type RuntimeTestGlobal = typeof globalThis & {
  __carveTimeSsoRuntimeTestBridge?: RuntimeTestBridge;
  __carveTimeCalendarRuntimeTestBridge?: RuntimeTestBridge;
};
const runtimeTestGlobal = globalThis as RuntimeTestGlobal;

test("isolated App-owned pools enforce ownership, budget, transaction rollback and close lifecycle", async () => {
  const ssoBridge = runtimeTestGlobal.__carveTimeSsoRuntimeTestBridge;
  const calendarBridge = runtimeTestGlobal.__carveTimeCalendarRuntimeTestBridge;
  assert.ok(ssoBridge); assert.ok(calendarBridge);
  const originalEnvironment = process.env["DATABASE_ENVIRONMENT"];
  const originalPoolMax = process.env["DATABASE_POOL_MAX"];
  const originalDatabaseUrl = process.env.DATABASE_URL;
  let ssoRuntime: RuntimeContract | undefined; let calendarRuntime: RuntimeContract | undefined;
  try {
    process.env["DATABASE_ENVIRONMENT"] = "development";
    assert.throws(() => ssoBridge.getRuntime(), /restricted to isolated test environments/);
    assert.throws(() => calendarBridge.getRuntime(), /restricted to isolated test environments/);
    if (originalEnvironment === undefined) delete process.env["DATABASE_ENVIRONMENT"];
    else process.env["DATABASE_ENVIRONMENT"] = originalEnvironment;
    process.env["DATABASE_POOL_MAX"] = "1";
    const sso = ssoBridge.getRuntime(); ssoRuntime = sso;
    const calendar = calendarBridge.getRuntime(); calendarRuntime = calendar;
    if (originalPoolMax === undefined) delete process.env["DATABASE_POOL_MAX"];
    else process.env["DATABASE_POOL_MAX"] = originalPoolMax;
    assert.strictEqual(ssoBridge.getRuntime(), sso); assert.strictEqual(calendarBridge.getRuntime(), calendar);
    assert.notStrictEqual(sso, calendar); assert.notStrictEqual(sso.database, calendar.database);
    assert.equal(sso.poolMax, 3); assert.equal(calendar.poolMax, 2); assert.equal(sso.poolMax + calendar.poolMax, 5);
    assert.ok(originalDatabaseUrl);
    process.env.DATABASE_URL = originalDatabaseUrl + "#runtime-identity-check";
    assert.throws(() => ssoBridge.getRuntime(), /DATABASE_URL cannot change/);
    assert.throws(() => calendarBridge.getRuntime(), /DATABASE_URL cannot change/);
    process.env.DATABASE_URL = originalDatabaseUrl;
    const [ssoDatabaseName, calendarDatabaseName] = await Promise.all([ssoBridge.databaseName(), calendarBridge.databaseName()]);
    assert.ok(ssoDatabaseName); assert.equal(ssoDatabaseName, calendarDatabaseName);
    assert.equal(sso.poolDiagnostics.max, 3); assert.equal(calendar.poolDiagnostics.max, 2);
    assert.equal(sso.poolDiagnostics.totalCount, 1); assert.equal(calendar.poolDiagnostics.totalCount, 1);
    assert.equal(await ssoBridge.verifyRollback(), true); assert.equal(await calendarBridge.verifyRollback(), true);
    assert.equal(await ssoBridge.verifyLifecycleFaultInjection(), true);
    assert.equal(await calendarBridge.verifyLifecycleFaultInjection(), true);
    const ssoClose = sso.close(); const calendarClose = calendar.close();
    assert.strictEqual(sso.close(), ssoClose); assert.strictEqual(calendar.close(), calendarClose);
    await Promise.all([ssoClose, calendarClose]);
    await assert.rejects(() => ssoBridge.queryAfterClose()); await assert.rejects(() => calendarBridge.queryAfterClose());
    assert.throws(() => sso.assertOpen(), /closing or closed/); assert.throws(() => calendar.assertOpen(), /closing or closed/);
    assert.throws(() => ssoBridge.getRuntime(), /closing or closed/); assert.throws(() => calendarBridge.getRuntime(), /closing or closed/);
    assert.throws(() => sso.database, /closing or closed/); assert.throws(() => calendar.database, /closing or closed/);
  } finally {
    const closes: Promise<void>[] = [];
    if (ssoRuntime) closes.push(ssoRuntime.close()); if (calendarRuntime) closes.push(calendarRuntime.close());
    await Promise.allSettled(closes);
    if (originalEnvironment === undefined) delete process.env["DATABASE_ENVIRONMENT"];
    else process.env["DATABASE_ENVIRONMENT"] = originalEnvironment;
    if (originalPoolMax === undefined) delete process.env["DATABASE_POOL_MAX"];
    else process.env["DATABASE_POOL_MAX"] = originalPoolMax;
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
  }
});
