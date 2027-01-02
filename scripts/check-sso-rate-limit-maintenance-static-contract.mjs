import { readFile } from "node:fs/promises";
import { validateSsoRateLimitMaintenanceStaticContract, validateSsoRequestRateLimitProcessLifecycle } from "./lib/sso-rate-limit-maintenance-static-policy.mjs";

const [worker, oidc, metadata, catalogText, governance, adr, blueprint, inventory, readiness, runtime, instrumentation, entrypoint, lifecycle, dockerfile] = await Promise.all([
  readFile("apps/sso/maintenance/auth-rate-limit-cleanup.ts", "utf8"),
  readFile("apps/sso/maintenance/oidc-workload-identity.ts", "utf8"),
  readFile("packages/sso-contracts/src/audit-metadata.ts", "utf8"),
  readFile("config/audit-operation-catalog.json", "utf8"),
  readFile("docs/architecture/final-runtime-acceptance-governance.md", "utf8"),
  readFile("docs/architecture/ADR-038-sso-rate-limit-cleanup-maintenance-job.md", "utf8"),
  readFile("docs/architecture/stage-1-monorepo-sso-g4-implementation-blueprint.md", "utf8"),
  readFile("docs/security/maintenance-operation-inventory.md", "utf8"),
  readFile("docs/security/sso-rate-limit-worker-scheduler-readiness.md", "utf8"),
  readFile("apps/sso/db/request-rate-limit-runtime.ts", "utf8"),
  readFile("instrumentation.ts", "utf8"),
  readFile("server-entrypoint.mjs", "utf8"),
  readFile("server-process-exit-lifecycle.mjs", "utf8"),
  readFile("Dockerfile", "utf8"),
]);
const catalog = JSON.parse(catalogText);
const operation = catalog.plannedMaintenanceOperations?.find((entry) => entry.operationKey === "maintenance.authratelimit.cleanup");
if (!operation) throw new Error("Planned SSO rate-limit cleanup operation is missing from the canonical catalog.");
const errors = [
  ...validateSsoRateLimitMaintenanceStaticContract({ worker, oidc, metadata, governance: governance + adr + blueprint + inventory + readiness, catalog: operation }),
  ...validateSsoRequestRateLimitProcessLifecycle({ runtime, instrumentation, entrypoint, lifecycle, dockerfile }),
];
if (errors.length) {
  for (const error of errors) console.error("ERROR: " + error);
  process.exitCode = 1;
} else {
  console.log("SSO rate-limit maintenance Worker static source/audit/deferral contract passed; real runtime acceptance remains deferred to Stage 10.");
}
