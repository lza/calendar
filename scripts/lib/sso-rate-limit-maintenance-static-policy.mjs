const REQUIRED = {
  worker: [
    "SSO_MAINTENANCE_WORKER_ENABLED",
    "await verifyOidcWorkloadToken",
    "new Pool({",
    "max: 3",
    "drizzle(pool, { schema: ssoSchema })",
    "IDEMPOTENT_REPLAY",
    "SKIPPED_OVERLAP",
    "MAX_ATTEMPTS = 3",
    "new AggregateError([primaryError, close]",
    "await database.insert(authAuditEvent).values(auditValues(identity, input.runId, invocationId, input.attempt, \"STARTED\"",
    "database.transaction(async (tx) =>",
    "pg_try_advisory_xact_lock",
    "clock_timestamp()",
    "DELETE FROM public.\"AuthRateLimit\"",
    "\"updatedAt\" <",
    "auditValues(identity, input.runId, invocationId, input.attempt, \"SUCCEEDED\"",
    "auditValues(identity, input.runId, invocationId, input.attempt, \"FAILED\"",
    "await pool.end()",
    "pathToFileURL(process.argv[1]).href",
    "buildAuthAuditMetadata(phase, metadata)"
  ],
  oidc: [
    "header.alg !== \"RS256\"",
    "header.jku !== undefined",
    "header.x5u !== undefined",
    "jwksUrl.protocol !== \"https:\"",
    "redirect: \"error\"",
    "AbortSignal.timeout(3000)",
    "claims.iss !== trust.issuer",
    "claims.sub !== trust.subject",
    "claims.exp",
    "claims.iat",
    "claims.aud.length === 1"
  ],
  metadata: [
    "STARTED: z.object(",
    "SUCCEEDED: z.object(",
    "FAILED: z.object(",
    "SKIPPED_OVERLAP: z.object("
  ],
  governance: [
    "DEFERRED_TO_STAGE_10",
    "implementationStatus` 保持 `planned",
    "真实 OIDC/JWKS"
  ]
};

function count(source, fragment) {
  return source.split(fragment).length - 1;
}

export function validateSsoRateLimitMaintenanceStaticContract(input) {
  const errors = [];
  for (const [name, fragments] of Object.entries(REQUIRED)) {
    for (const fragment of fragments) {
      if (!input[name].includes(fragment)) errors.push(name + " missing required contract: " + fragment);
    }
  }
  if (count(input.worker, "new Pool(") !== 1) errors.push("Worker must construct exactly one independent Pool.");
  if (count(input.worker, "await pool.end()") !== 1) errors.push("Worker must await Pool close exactly once.");
  if (count(input.worker, "clock_timestamp()") !== 1) errors.push("Worker must read PostgreSQL clock_timestamp exactly once.");
  if (count(input.worker, "DELETE FROM public.\"AuthRateLimit\"") !== 1) errors.push("Worker must issue exactly one AuthRateLimit DELETE.");
  const verifyIndex = input.worker.indexOf("await verifyOidcWorkloadToken");
  const poolIndex = input.worker.indexOf("new Pool(");
  if (verifyIndex < 0 || poolIndex < 0 || verifyIndex >= poolIndex) errors.push("OIDC identity must be verified before Pool construction.");
  const startIndex = input.worker.indexOf("auditValues(identity, input.runId, invocationId, input.attempt, \"STARTED\"");
  const transactionIndex = input.worker.indexOf("database.transaction(async (tx) =>");
  const deleteIndex = input.worker.indexOf("DELETE FROM public.\"AuthRateLimit\"");
  const successIndex = input.worker.indexOf("auditValues(identity, input.runId, invocationId, input.attempt, \"SUCCEEDED\"");
  const failedIndex = input.worker.indexOf('auditValues(identity, input.runId, invocationId, input.attempt, "FAILED"');
  const catchIndex = input.worker.indexOf("} catch (error) {");
  const closeIndex = input.worker.indexOf("await pool.end()");
  if (!(startIndex < transactionIndex && transactionIndex < deleteIndex && deleteIndex < successIndex && successIndex < catchIndex && catchIndex < failedIndex && failedIndex < closeIndex)) {
    errors.push("STARTED, transactional DELETE/SUCCEEDED, and awaited Pool close are out of order.");
  }
  if (input.catalog.implementationStatus !== "planned") errors.push("Maintenance operation must remain planned until final real runtime acceptance.");
  if (input.catalog.operationKey !== "maintenance.authratelimit.cleanup") errors.push("Maintenance operation key is not canonical.");
  if (input.worker.includes("CANCELLED_AFTER_STATEMENT")) errors.push("A post-commit cancellation must not turn a committed success into a FAILED audit.");
  return errors;
}
