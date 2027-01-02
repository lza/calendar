import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { validateSsoRateLimitMaintenanceStaticContract, validateSsoRequestRateLimitProcessLifecycle } from "../scripts/lib/sso-rate-limit-maintenance-static-policy.mjs";
import { installProcessExitLifecycle } from "../server-process-exit-lifecycle.mjs";

const [worker, oidc, metadata, governance, adr, blueprint, inventory, readiness, catalogText, runtime, instrumentation, entrypoint, lifecycle, dockerfile] = await Promise.all([
  readFile("apps/sso/maintenance/auth-rate-limit-cleanup.ts", "utf8"),
  readFile("apps/sso/maintenance/oidc-workload-identity.ts", "utf8"),
  readFile("packages/sso-contracts/src/audit-metadata.ts", "utf8"),
  readFile("docs/architecture/final-runtime-acceptance-governance.md", "utf8"),
  readFile("docs/architecture/ADR-038-sso-rate-limit-cleanup-maintenance-job.md", "utf8"),
  readFile("docs/architecture/stage-1-monorepo-sso-g4-implementation-blueprint.md", "utf8"),
  readFile("docs/security/maintenance-operation-inventory.md", "utf8"),
  readFile("docs/security/sso-rate-limit-worker-scheduler-readiness.md", "utf8"),
  readFile("config/audit-operation-catalog.json", "utf8"),
  readFile("apps/sso/db/request-rate-limit-runtime.ts", "utf8"),
  readFile("instrumentation.ts", "utf8"),
  readFile("server-entrypoint.mjs", "utf8"),
  readFile("server-process-exit-lifecycle.mjs", "utf8"),
  readFile("Dockerfile", "utf8"),
]);
const catalog = JSON.parse(catalogText).plannedMaintenanceOperations.find((entry) => entry.operationKey === "maintenance.authratelimit.cleanup");
const validInput = { worker, oidc, metadata, governance: governance + adr + blueprint + inventory + readiness, catalog };

test("accepts the complete static Worker contract while runtime status remains planned", () => {
  assert.deepEqual(validateSsoRateLimitMaintenanceStaticContract(validInput), []);
});

test("rejects stale pre-implementation readiness inventory claims", () => {
  for (const stale of [
    "The entrypoint does not exist yet.",
    "No Job, Scheduler, audit schema, migration or runtime implementation is claimed."
  ]) {
    const errors = validateSsoRateLimitMaintenanceStaticContract({
      ...validInput,
      governance: validInput.governance + "\\n" + stale
    });
    assert.ok(errors.some((error) => error.includes("stale pre-implementation claim")), stale);
  }
});

test("rejects each missing required source or governance fragment", () => {
  const required = {
    worker: ["process.env[\"DATABASE_ENVIRONMENT\"] !== \"test\"","SSO_MAINTENANCE_WORKER_ENABLED","parsedDatabaseUrl.username !== \"sso_runtime\"","await verifyOidcWorkloadToken","}, { fetcher });","runAuthRateLimitCleanupWithFetcherForTest","return runAuthRateLimitCleanupWithFetcher(input, fetch);","new Pool({","max: 3","drizzle(pool, { schema: ssoSchema })","IDEMPOTENT_REPLAY","SKIPPED_OVERLAP","MAX_ATTEMPTS = 3","new AggregateError([primaryError, close]","auditValues(identity, input.runId, invocationId, input.attempt, \"STARTED\"","database.transaction(async (tx) =>","pg_try_advisory_xact_lock","clock_timestamp()","DELETE FROM public.\"AuthRateLimit\"","if (input.signal?.aborted) throw new Error(\"SSO_MAINTENANCE_CANCELLED_AFTER_DELETE\")","\"updatedAt\" <","auditValues(identity, input.runId, invocationId, input.attempt, \"SUCCEEDED\"","auditValues(identity, input.runId, invocationId, input.attempt, \"FAILED\"","await pool.end()","pathToFileURL(process.argv[1]).href","buildAuthAuditMetadata(phase, metadata)"],
    oidc: ["header.alg !== \"RS256\"","header.jku !== undefined","header.x5u !== undefined","jwksUrl.protocol !== \"https:\"","redirect: \"error\"","AbortSignal.timeout(3000)","claims.iss !== trust.issuer","claims.sub !== trust.subject","claims.exp","claims.iat","claims.aud.length === 1"],
    metadata: ["STARTED: z.object(","SUCCEEDED: z.object(","FAILED: z.object(","SKIPPED_OVERLAP: z.object("],
    governance: ["DEFERRED_TO_STAGE_10","implementationStatus 保持 planned","真实 OIDC/JWKS"]
  };
  for (const [name, fragments] of Object.entries(required)) {
    for (const fragment of fragments) {
      const mutated = { ...validInput, [name]: validInput[name].replaceAll(fragment, "") };
      assert.ok(validateSsoRateLimitMaintenanceStaticContract(mutated).length > 0, name + ": " + fragment);
    }
  }
});

test("rejects duplicate resources, wrong ordering, non-planned status and post-commit cancellation", () => {
  const mutations = [
    { worker: worker + "\nnew Pool({", expected: "exactly one independent Pool" },
    { worker: worker + "\nawait pool.end()", expected: "exactly once" },
    { worker: worker.replace("clock_timestamp()", "clock_timestamp(); clock_timestamp()"), expected: "exactly once" },
    { worker: worker + "\nDELETE FROM public.\"AuthRateLimit\"", expected: "exactly one AuthRateLimit DELETE" },
    { worker: worker.replace("await verifyOidcWorkloadToken", "new Pool({}); await verifyOidcWorkloadToken"), expected: "before Pool construction" },
    { worker: worker + "\nCANCELLED_AFTER_STATEMENT", expected: "post-commit cancellation" }
  ];
  for (const mutation of mutations) {
    const result = validateSsoRateLimitMaintenanceStaticContract({ ...validInput, ...mutation });
    assert.ok(result.some((item) => item.includes(mutation.expected)));
  }
  assert.ok(validateSsoRateLimitMaintenanceStaticContract({ ...validInput, catalog: { ...catalog, implementationStatus: "verified" } }).some((item) => item.includes("remain planned")));
  assert.ok(validateSsoRateLimitMaintenanceStaticContract({ ...validInput, catalog: { ...catalog, operationKey: "wrong.operation" } }).some((item) => item.includes("not canonical")));
  const reordered = worker.replace("auditValues(identity, input.runId, invocationId, input.attempt, \"STARTED\"", "STARTED_REMOVED").replace("auditValues(identity, input.runId, invocationId, input.attempt, \"SUCCEEDED\"", "SUCCEEDED_REMOVED");
  assert.ok(validateSsoRateLimitMaintenanceStaticContract({ ...validInput, worker: reordered }).some((item) => item.includes("out of order")));
});


const validLifecycleInput = { runtime, instrumentation, entrypoint, lifecycle, dockerfile };
function fakeProcess() {
  const exitCalls = [];
  const logs = [];
  return { exitCalls, logs, stderr: { write: (value) => logs.push(value) }, exit(code) { exitCalls.push(code); } };
}

test("accepts lazy production admission and awaited standalone process lifecycle", () => {
  assert.deepEqual(validateSsoRequestRateLimitProcessLifecycle(validLifecycleInput), []);
});

test("rejects missing lifecycle fragments, duplicate Pool creation, eager startup and wrong shutdown order", () => {
  const required = {
    runtime: ['environment !== "test" && environment !== "production"', "connectionTimeoutMillis: 5_000", '__carveTimeSsoRequestRateLimitShutdown !== "function"'],
    instrumentation: ['process.env["NEXT_RUNTIME"] !== "nodejs"', "Shutdown = closeSsoRequestRateLimitRuntimeForProcessShutdown"],
    entrypoint: ["installProcessExitLifecycle", 'await import("./server.js")'],
    lifecycle: [".then(() => shutdown())", "pool_close_failed"],
    dockerfile: ['CMD ["node", "server-entrypoint.mjs"]']
  };
  for (const [name, fragments] of Object.entries(required)) {
    for (const fragment of fragments) {
      assert.ok(validateSsoRequestRateLimitProcessLifecycle({ ...validLifecycleInput, [name]: validLifecycleInput[name].replaceAll(fragment, "") }).length > 0);
    }
  }
  assert.ok(validateSsoRequestRateLimitProcessLifecycle({ ...validLifecycleInput, runtime: runtime + "\nnew Pool(" }).some((error) => error.includes("exactly one Pool")));
  assert.ok(validateSsoRequestRateLimitProcessLifecycle({ ...validLifecycleInput, instrumentation: instrumentation + "\ngetSsoRequestRateLimitRuntime()" }).some((error) => error.includes("eagerly")));
  assert.ok(validateSsoRequestRateLimitProcessLifecycle({ ...validLifecycleInput, lifecycle: lifecycle.replace(".then(() => shutdown())", "") }).some((error) => error.includes("await Pool shutdown")));
  assert.ok(validateSsoRequestRateLimitProcessLifecycle({ ...validLifecycleInput, lifecycle: lifecycle.replace(".then((finalCode) => originalExit(finalCode))", "") }).some((error) => error.includes("await Pool shutdown")));
  const reversed = ".then((finalCode) => originalExit(finalCode)).then(() => shutdown())";
  assert.ok(validateSsoRequestRateLimitProcessLifecycle({ ...validLifecycleInput, lifecycle: reversed }).some((error) => error.includes("await Pool shutdown")));
  assert.ok(validateSsoRequestRateLimitProcessLifecycle({ ...validLifecycleInput, runtime: null }).some((error) => error.includes("source must be supplied")));
  assert.ok(validateSsoRequestRateLimitProcessLifecycle(undefined).length > 0);
});

test("waits for Pool shutdown before delegating to Next.js final process exit", async () => {
  const fake = fakeProcess();
  let release;
  let calls = 0;
  const gate = new Promise((resolve) => { release = resolve; });
  const pending = installProcessExitLifecycle({ processObject: fake, shutdown: async () => { calls += 1; await gate; } });
  await pending();
  fake.exit(143);
  fake.exit(0);
  await Promise.resolve();
  assert.equal(calls, 1);
  assert.deepEqual(fake.exitCalls, []);
  release();
  await pending();
  assert.deepEqual(fake.exitCalls, [143]);
  assert.deepEqual(fake.logs, []);
});

test("turns successful exit into non-zero when Pool close fails without logging secrets", async () => {
  const fake = fakeProcess();
  const pending = installProcessExitLifecycle({ processObject: fake, shutdown: async () => { throw new Error("secret detail"); } });
  fake.exit(0);
  await pending();
  assert.deepEqual(fake.exitCalls, [1]);
  assert.match(fake.logs[0], /pool_close_failed/);
  assert.doesNotMatch(fake.logs[0], /secret detail/);
});

test("preserves undefined and existing failure exit codes when Pool close fails", async () => {
  const undefinedCode = fakeProcess();
  const pendingUndefined = installProcessExitLifecycle({ processObject: undefinedCode, shutdown: async () => { throw "unknown"; } });
  undefinedCode.exit(undefined);
  await pendingUndefined();
  assert.deepEqual(undefinedCode.exitCalls, [1]);
  assert.match(undefinedCode.logs[0], /UnknownError/);

  const failedCode = fakeProcess();
  const pendingFailed = installProcessExitLifecycle({ processObject: failedCode, shutdown: async () => { throw "opaque"; } });
  failedCode.exit(143);
  await pendingFailed();
  assert.deepEqual(failedCode.exitCalls, [143]);
});


test("still terminates when stderr itself fails while reporting a Pool close failure", async () => {
  const fake = fakeProcess();
  fake.stderr.write = () => { throw new Error("stderr unavailable"); };
  const pending = installProcessExitLifecycle({ processObject: fake, shutdown: async () => { throw new Error("close failed"); } });
  fake.exit(0);
  await pending();
  assert.deepEqual(fake.exitCalls, [1]);
});
