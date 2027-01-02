import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import { authAuditEvent, ssoSchema } from "../db/schema/index";
import { buildAuthAuditMetadata } from "@carve-time/sso-contracts";
import { verifyOidcWorkloadToken } from "./oidc-workload-identity";

const OPERATION_KEY = "maintenance.authratelimit.cleanup";
const ADVISORY_LOCK_NAMESPACE = 20270101;
const ADVISORY_LOCK_OPERATION = 38010;
const RETENTION_MS = 48 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 3;

type Phase = "STARTED" | "SUCCEEDED" | "FAILED" | "SKIPPED_OVERLAP";
type Identity = { issuer: string; subject: string };
type AuditMetadata = { runId: string; invocationId: string; attempt: number; result: Phase; cutoff: string | null; deletedCount: number | null };

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error("SSO_MAINTENANCE_CONFIGURATION_MISSING:" + name);
  return value;
}
function boundedInteger(name: string, minimum: number, maximum: number): number {
  const value = Number(required(name));
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new Error("SSO_MAINTENANCE_CONFIGURATION_INVALID:" + name);
  return value;
}
function auditValues(identity: Identity, runId: string, invocationId: string, attempt: number, phase: Phase, cutoff: string | null, deletedCount: number | null) {
  const metadata: AuditMetadata = { runId, invocationId, attempt, result: phase, cutoff, deletedCount };
  return {
    id: randomUUID(), eventType: phase, result: phase === "FAILED" ? "FAILURE" : "SUCCESS",
    actorType: "workload", actorIssuer: identity.issuer, actorSubject: identity.subject,
    operationKey: OPERATION_KEY, runId, invocationId, attempt, schemaVersion: 1, metadata: buildAuthAuditMetadata(phase, metadata),
  };
}
function asError(value: unknown): Error { return value instanceof Error ? value : new Error(String(value)); }

type CleanupInput = {
  readonly token: string;
  readonly runId: string;
  readonly attempt: number;
  readonly signal?: AbortSignal;
};
type CleanupResult = {
  readonly status: "SUCCEEDED" | "SKIPPED_OVERLAP" | "IDEMPOTENT_REPLAY";
  readonly deletedCount: number;
};

async function runAuthRateLimitCleanupWithFetcher(input: CleanupInput, fetcher: typeof fetch): Promise<CleanupResult> {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(input.runId)) throw new Error("SSO_MAINTENANCE_RUN_ID_INVALID");
  if (!Number.isSafeInteger(input.attempt) || input.attempt < 1 || input.attempt > MAX_ATTEMPTS) throw new Error("SSO_MAINTENANCE_ATTEMPT_OUT_OF_RANGE");
  if (process.env["DATABASE_ENVIRONMENT"] !== "test") throw new Error("SSO_MAINTENANCE_WORKER_TEST_ONLY");
  if (process.env["SSO_MAINTENANCE_WORKER_ENABLED"] !== "true") throw new Error("SSO_MAINTENANCE_WORKER_NOT_ENABLED");

  const identity = await verifyOidcWorkloadToken(input.token, {
    issuer: required("SSO_MAINTENANCE_OIDC_ISSUER"),
    audience: required("SSO_MAINTENANCE_OIDC_AUDIENCE"),
    subject: required("SSO_MAINTENANCE_OIDC_SUBJECT"),
    jwksUri: required("SSO_MAINTENANCE_OIDC_JWKS_URI"),
  }, { fetcher });
  const databaseUrl = required("SSO_DATABASE_URL");
  let parsedDatabaseUrl: URL;
  try {
    parsedDatabaseUrl = new URL(databaseUrl);
  } catch {
    throw new Error("SSO_MAINTENANCE_DATABASE_URL_INVALID");
  }
  if ((parsedDatabaseUrl.protocol !== "postgresql:" && parsedDatabaseUrl.protocol !== "postgres:") || parsedDatabaseUrl.username !== "sso_runtime") {
    throw new Error("SSO_MAINTENANCE_DATABASE_ROLE_INVALID");
  }
  const statementTimeout = boundedInteger("SSO_MAINTENANCE_STATEMENT_TIMEOUT_MS", 100, 60_000);
  const jobHardTimeout = boundedInteger("SSO_MAINTENANCE_JOB_HARD_TIMEOUT_MS", 1000, 300_000);
  if (statementTimeout >= jobHardTimeout) throw new Error("SSO_MAINTENANCE_TIMEOUT_ORDER_INVALID");

  if (input.signal?.aborted) throw new Error("SSO_MAINTENANCE_CANCELLED_BEFORE_POOL");
  const invocationId = randomUUID();
  const pool = new Pool({
    connectionString: databaseUrl, max: 3, connectionTimeoutMillis: 5000,
    statement_timeout: statementTimeout, application_name: "carve-time-sso-rate-limit-maintenance",
  });
  const createDatabase = () => drizzle(pool, { schema: ssoSchema });
  let database: ReturnType<typeof createDatabase> | undefined;
  let startedPersisted = false;
  let cutoff: string | null = null;
  let primaryError: Error | undefined;
  let result: { status: "SUCCEEDED" | "SKIPPED_OVERLAP" | "IDEMPOTENT_REPLAY"; deletedCount: number } | undefined;
  try {
    database = createDatabase();
    await database.insert(authAuditEvent).values(auditValues(identity, input.runId, invocationId, input.attempt, "STARTED", null, null));
    startedPersisted = true;
    if (input.signal?.aborted) throw new Error("SSO_MAINTENANCE_CANCELLED");
    result = await database.transaction(async (tx) => {
      const lockResult = await tx.execute<{ acquired: boolean }>(sql`SELECT pg_try_advisory_xact_lock(${ADVISORY_LOCK_NAMESPACE}, ${ADVISORY_LOCK_OPERATION}) AS acquired`);
      const acquired = lockResult.rows[0]?.acquired === true;
      if (!acquired) {
        await tx.insert(authAuditEvent).values(auditValues(identity, input.runId, invocationId, input.attempt, "SKIPPED_OVERLAP", null, 0));
        return { status: "SKIPPED_OVERLAP" as const, deletedCount: 0 };
      }
      if (input.signal?.aborted) throw new Error("SSO_MAINTENANCE_CANCELLED_AFTER_LOCK");
      const previousSuccess = await tx.select({ id: authAuditEvent.id }).from(authAuditEvent)
        .where(and(eq(authAuditEvent.operationKey, OPERATION_KEY), eq(authAuditEvent.runId, input.runId), eq(authAuditEvent.eventType, "SUCCEEDED")))
        .limit(1);
      if (previousSuccess.length > 0) return { status: "IDEMPOTENT_REPLAY" as const, deletedCount: 0 };
      const clock = await tx.execute<{ now: Date | string }>(sql`SELECT clock_timestamp() AS now`);
      const databaseNow = clock.rows[0]?.now;
      if (!databaseNow) throw new Error("SSO_MAINTENANCE_DATABASE_CLOCK_MISSING");
      if (input.signal?.aborted) throw new Error("SSO_MAINTENANCE_CANCELLED_BEFORE_DELETE");
      const cutoffDate = new Date(new Date(databaseNow).getTime() - RETENTION_MS);
      cutoff = cutoffDate.toISOString();
      const deleted = await tx.execute<{ deleted: number }>(sql`DELETE FROM public."AuthRateLimit" WHERE "updatedAt" < ${cutoffDate} RETURNING 1 AS deleted`);
      const deletedCount = deleted.rows.length;
      if (input.signal?.aborted) throw new Error("SSO_MAINTENANCE_CANCELLED_AFTER_DELETE");
      await tx.insert(authAuditEvent).values(auditValues(identity, input.runId, invocationId, input.attempt, "SUCCEEDED", cutoff, deletedCount));
      return { status: "SUCCEEDED" as const, deletedCount };
    });
  } catch (error) {
    primaryError = asError(error);
    if (startedPersisted && database) {
      try {
        await database.insert(authAuditEvent).values(auditValues(identity, input.runId, invocationId, input.attempt, "FAILED", cutoff, null));
      } catch (auditError) {
        primaryError = new AggregateError([primaryError, asError(auditError)], "Maintenance cleanup and FAILED audit persistence both failed.", { cause: primaryError });
      }
    }
  }
  try {
    await pool.end();
  } catch (closeError) {
    const close = asError(closeError);
    if (primaryError) throw new AggregateError([primaryError, close], "Maintenance cleanup and Pool close failed.", { cause: primaryError });
    throw close;
  }
  if (primaryError) throw primaryError;
  if (!result) throw new Error("SSO_MAINTENANCE_RESULT_MISSING");
  return result;
}

/** Production entry: always uses the process-native HTTPS fetch implementation. */
export function runAuthRateLimitCleanup(input: CleanupInput): Promise<CleanupResult> {
  return runAuthRateLimitCleanupWithFetcher(input, fetch);
}

/** Owner-local integration bridge only; never exported from the SSO package surface. */
export function runAuthRateLimitCleanupWithFetcherForTest(input: CleanupInput, fetcher: typeof fetch): Promise<CleanupResult> {
  if (process.env["DATABASE_ENVIRONMENT"] !== "test") throw new Error("SSO_MAINTENANCE_WORKER_TEST_ONLY");
  return runAuthRateLimitCleanupWithFetcher(input, fetcher);
}

async function main(): Promise<void> {
  const token = required("SSO_MAINTENANCE_OIDC_TOKEN");
  const runId = required("SSO_MAINTENANCE_RUN_ID");
  const attempt = boundedInteger("SSO_MAINTENANCE_ATTEMPT", 1, MAX_ATTEMPTS);
  const controller = new AbortController();
  const onSignal = () => controller.abort();
  process.once("SIGTERM", onSignal);
  process.once("SIGINT", onSignal);
  try {
    const result = await runAuthRateLimitCleanup({ token, runId, attempt, signal: controller.signal });
    process.stdout.write(JSON.stringify({ operationKey: OPERATION_KEY, runId, status: result.status, deletedCount: result.deletedCount }) + "\n");
  } finally {
    process.removeListener("SIGTERM", onSignal);
    process.removeListener("SIGINT", onSignal);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    const safeError = asError(error);
    process.stderr.write(JSON.stringify({ level: "error", event: "sso.maintenance.auth_rate_limit_cleanup.failed", errorCode: safeError.name }) + "\n");
    process.exitCode = 1;
  });
}
