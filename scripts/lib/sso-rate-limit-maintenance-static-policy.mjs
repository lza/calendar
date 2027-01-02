const REQUIRED = {
  worker: [
    "process.env[\"DATABASE_ENVIRONMENT\"] !== \"test\"",
    "SSO_MAINTENANCE_WORKER_ENABLED",
    "parsedDatabaseUrl.username !== \"sso_runtime\"",
    "await verifyOidcWorkloadToken",
    "}, { fetcher });",
    "runAuthRateLimitCleanupWithFetcherForTest",
    "return runAuthRateLimitCleanupWithFetcher(input, fetch);",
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
    "if (input.signal?.aborted) throw new Error(\"SSO_MAINTENANCE_CANCELLED_AFTER_DELETE\")",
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
    "implementationStatus 保持 planned",
    "真实 OIDC/JWKS",
    "READINESS PREPARATION IN PROGRESS / NOT ACTIVATED",
    "PREPARATION APPROVED; NO PRODUCTION ACTIVATION AUTHORIZED",
    "provider-neutral",
    "without static client secrets",
    "concurrency to exactly one",
    "at most three total attempts",
    "Calendar \\`cleanupCounter\\`",
    "implementationStatus=planned",
    "DEFERRED_TO_STAGE_10"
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
  const cancellationIndex = input.worker.indexOf('if (input.signal?.aborted) throw new Error("SSO_MAINTENANCE_CANCELLED_AFTER_DELETE")');
  const successIndex = input.worker.indexOf("auditValues(identity, input.runId, invocationId, input.attempt, \"SUCCEEDED\"");
  const failedIndex = input.worker.indexOf('auditValues(identity, input.runId, invocationId, input.attempt, "FAILED"');
  const catchIndex = input.worker.indexOf("} catch (error) {");
  const closeIndex = input.worker.indexOf("await pool.end()");
  if (!(startIndex < transactionIndex && transactionIndex < deleteIndex && deleteIndex < cancellationIndex && cancellationIndex < successIndex && successIndex < catchIndex && catchIndex < failedIndex && failedIndex < closeIndex)) {
    errors.push("STARTED, transactional DELETE/cancellation/SUCCEEDED, and awaited Pool close are out of order.");
  }
  if (input.catalog.implementationStatus !== "planned") errors.push("Maintenance operation must remain planned until final real runtime acceptance.");
  if (input.catalog.operationKey !== "maintenance.authratelimit.cleanup") errors.push("Maintenance operation key is not canonical.");
  if (input.worker.includes("CANCELLED_AFTER_STATEMENT")) errors.push("A post-commit cancellation must not turn a committed success into a FAILED audit.");
  for (const stale of ["The entrypoint does not exist yet.", "No Job, Scheduler, audit schema, migration or runtime implementation is claimed."]) {
    if (input.governance.includes(stale)) errors.push("Readiness inventory contains stale pre-implementation claim: " + stale);
  }
  return errors;
}


const PROCESS_LIFECYCLE_REQUIRED = {
  runtime: [
    'environment !== "test" && environment !== "production"',
    "ProcessLifecycleManaged !== true",
    '__carveTimeSsoRequestRateLimitShutdown !== "function"',
    "function requireTestDatabaseUrl()",
    "return requireDatabaseUrl()",
    "connectionTimeoutMillis: 5_000",
    "idleTimeoutMillis: 30_000",
    "closeSsoRequestRateLimitRuntimeForProcessShutdown",
    "if (runtime) await runtime.close()"
  ],
  instrumentation: [
    'process.env["NEXT_RUNTIME"] !== "nodejs"',
    'process.env["DATABASE_ENVIRONMENT"] !== "production"',
    "ProcessLifecycleManaged !== true",
    "Shutdown = closeSsoRequestRateLimitRuntimeForProcessShutdown"
  ],
  entrypoint: [
    "installProcessExitLifecycle",
    'await import("./server.js")',
    "globalThis[lifecycleKey] = true",
    "const shutdown = globalThis[shutdownKey]"
  ],
  lifecycle: [
    ".then(() => shutdown())",
    ".then((finalCode) => originalExit(finalCode))",
    "pool_close_failed",
    "requestedCode === undefined || requestedCode === 0"
  ],
  dockerfile: [
    "COPY --from=builder /app/server-entrypoint.mjs ./server-entrypoint.mjs",
    "COPY --from=builder /app/server-process-exit-lifecycle.mjs ./server-process-exit-lifecycle.mjs",
    'CMD ["node", "server-entrypoint.mjs"]'
  ]
};

export function validateSsoRequestRateLimitProcessLifecycle(input) {
  const errors = [];
  for (const [name, fragments] of Object.entries(PROCESS_LIFECYCLE_REQUIRED)) {
    const source = input?.[name];
    if (typeof source !== "string") {
      errors.push(name + " source must be supplied.");
      continue;
    }
    for (const fragment of fragments) {
      if (!source.includes(fragment)) errors.push(name + " missing required lifecycle contract: " + fragment);
    }
  }
  if (typeof input?.runtime === "string" && input.runtime.split("new Pool(").length - 1 !== 1) {
    errors.push("SSO request-rate-limit runtime must construct exactly one Pool.");
  }
  if (typeof input?.instrumentation === "string" && input.instrumentation.includes("getSsoRequestRateLimitRuntime")) {
    errors.push("Next.js instrumentation must register shutdown without eagerly creating the request Pool.");
  }
  if (typeof input?.entrypoint === "string" && typeof input?.lifecycle === "string") {
    const shutdownIndex = input.lifecycle.indexOf(".then(() => shutdown())");
    const exitIndex = input.lifecycle.indexOf(".then((finalCode) => originalExit(finalCode))");
    if (shutdownIndex < 0 || exitIndex < 0 || shutdownIndex >= exitIndex) {
      errors.push("Standalone process exit must await Pool shutdown before invoking the original process.exit.");
    }
  }
  return errors;
}
