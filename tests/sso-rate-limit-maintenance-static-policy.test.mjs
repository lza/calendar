import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { validateSsoRateLimitMaintenanceStaticContract } from "../scripts/lib/sso-rate-limit-maintenance-static-policy.mjs";

const [worker, oidc, metadata, governance, adr, catalogText] = await Promise.all([
  readFile("apps/sso/maintenance/auth-rate-limit-cleanup.ts", "utf8"),
  readFile("apps/sso/maintenance/oidc-workload-identity.ts", "utf8"),
  readFile("packages/sso-contracts/src/audit-metadata.ts", "utf8"),
  readFile("docs/architecture/final-runtime-acceptance-governance.md", "utf8"),
  readFile("docs/architecture/ADR-038-sso-rate-limit-cleanup-maintenance-job.md", "utf8"),
  readFile("config/audit-operation-catalog.json", "utf8"),
]);
const catalog = JSON.parse(catalogText).plannedMaintenanceOperations.find((entry) => entry.operationKey === "maintenance.authratelimit.cleanup");
const validInput = { worker, oidc, metadata, governance: governance + adr, catalog };

test("accepts the complete static Worker contract while runtime status remains planned", () => {
  assert.deepEqual(validateSsoRateLimitMaintenanceStaticContract(validInput), []);
});

test("rejects each missing required source or governance fragment", () => {
  const required = {
    worker: ["SSO_MAINTENANCE_WORKER_ENABLED","await verifyOidcWorkloadToken","new Pool({","max: 3","drizzle(pool, { schema: ssoSchema })","IDEMPOTENT_REPLAY","SKIPPED_OVERLAP","MAX_ATTEMPTS = 3","new AggregateError([primaryError, close]","auditValues(identity, input.runId, invocationId, input.attempt, \"STARTED\"","database.transaction(async (tx) =>","pg_try_advisory_xact_lock","clock_timestamp()","DELETE FROM public.\"AuthRateLimit\"","\"updatedAt\" <","auditValues(identity, input.runId, invocationId, input.attempt, \"SUCCEEDED\"","auditValues(identity, input.runId, invocationId, input.attempt, \"FAILED\"","await pool.end()","pathToFileURL(process.argv[1]).href","buildAuthAuditMetadata(phase, metadata)"],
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
