import { eq, sql } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { passwordResetEmailControl } from "@/lib/db/schema";

export type PasswordResetEmailReservation =
  | { allowed: true; generation: number; probe: boolean }
  | { allowed: false; reason: "BUDGET_EXHAUSTED" | "CIRCUIT_OPEN" | "PROBE_IN_PROGRESS" };
export type PasswordResetEmailPolicy = { hourlyBudget: number; failureThreshold: number; openDurationMs: number; probeLeaseMs: number };
const DEFAULT_POLICY: PasswordResetEmailPolicy = { hourlyBudget: 100, failureThreshold: 5, openDurationMs: 5 * 60_000, probeLeaseMs: 60_000 };

function positiveIntegerEnv(name: string, fallback: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  if (!/^\d+$/.test(raw)) throw new Error(`Invalid ${name} configuration`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > max) throw new Error(`Invalid ${name} configuration`);
  return value;
}
export function getPasswordResetEmailPolicy(): PasswordResetEmailPolicy {
  return {
    hourlyBudget: positiveIntegerEnv("PASSWORD_RESET_EMAIL_HOURLY_BUDGET", DEFAULT_POLICY.hourlyBudget, 100_000),
    failureThreshold: positiveIntegerEnv("PASSWORD_RESET_EMAIL_FAILURE_THRESHOLD", DEFAULT_POLICY.failureThreshold, 100),
    openDurationMs: positiveIntegerEnv("PASSWORD_RESET_EMAIL_CIRCUIT_OPEN_MS", DEFAULT_POLICY.openDurationMs, 24 * 60 * 60_000),
    probeLeaseMs: positiveIntegerEnv("PASSWORD_RESET_EMAIL_PROBE_LEASE_MS", DEFAULT_POLICY.probeLeaseMs, 5 * 60_000),
  };
}
function asDate(value: Date | string | undefined): Date {
  const date = value instanceof Date ? value : new Date(value ?? "");
  if (!Number.isFinite(date.getTime())) throw new Error("PASSWORD_RESET_EMAIL_CLOCK_INVALID");
  return date;
}

/** Reserve one global SMTP attempt under a PostgreSQL singleton-row lock. */
export async function reservePasswordResetEmail(
  database: Database | DatabaseTransaction, policy: PasswordResetEmailPolicy = getPasswordResetEmailPolicy(),
): Promise<PasswordResetEmailReservation> {
  return database.transaction(async (tx) => {
    const rows = await tx.select({
      budgetWindowStartedAt: passwordResetEmailControl.budgetWindowStartedAt,
      budgetCount: passwordResetEmailControl.budgetCount,
      consecutiveFailures: passwordResetEmailControl.consecutiveFailures,
      circuitOpenedUntil: passwordResetEmailControl.circuitOpenedUntil,
      probeLeaseUntil: passwordResetEmailControl.probeLeaseUntil,
      generation: passwordResetEmailControl.generation,
    }).from(passwordResetEmailControl).where(eq(passwordResetEmailControl.id, 1)).for("update").limit(1);
    const row = rows[0];
    if (!row) throw new Error("Password reset email control row is missing");
    const clock = await tx.execute<{ now: Date | string }>(sql`SELECT clock_timestamp() AS "now"`);
    const now = asDate(clock.rows[0]?.now);
    const windowExpired = row.budgetWindowStartedAt.getTime() <= now.getTime() - 60 * 60_000;
    const count = windowExpired ? 0 : row.budgetCount;
    const windowStart = windowExpired ? now : row.budgetWindowStartedAt;
    if (count >= policy.hourlyBudget) {
      if (windowExpired) await tx.update(passwordResetEmailControl).set({
        budgetWindowStartedAt: windowStart, budgetCount: 0, updatedAt: sql<Date>`clock_timestamp()`,
      }).where(eq(passwordResetEmailControl.id, 1));
      return { allowed: false, reason: "BUDGET_EXHAUSTED" };
    }
    const opened = row.circuitOpenedUntil !== null;
    const leaseActive = row.probeLeaseUntil !== null && row.probeLeaseUntil.getTime() > now.getTime();
    if (opened && row.circuitOpenedUntil!.getTime() > now.getTime()) return { allowed: false, reason: "CIRCUIT_OPEN" };
    if (leaseActive) return { allowed: false, reason: "PROBE_IN_PROGRESS" };
    const probe = opened;
    await tx.update(passwordResetEmailControl).set({
      budgetWindowStartedAt: windowStart, budgetCount: count + 1,
      probeLeaseUntil: probe ? new Date(now.getTime() + policy.probeLeaseMs) : null,
      updatedAt: sql<Date>`clock_timestamp()`,
    }).where(eq(passwordResetEmailControl.id, 1));
    return { allowed: true, generation: row.generation, probe };
  }, { isolationLevel: "read committed" });
}

/** Apply an SMTP result only while the reservation's generation remains current. */
export async function recordPasswordResetEmailOutcome(
  database: Database | DatabaseTransaction, reservation: Extract<PasswordResetEmailReservation, { allowed: true }>,
  succeeded: boolean, policy: PasswordResetEmailPolicy = getPasswordResetEmailPolicy(),
): Promise<void> {
  await database.transaction(async (tx) => {
    const rows = await tx.select({
      generation: passwordResetEmailControl.generation,
      consecutiveFailures: passwordResetEmailControl.consecutiveFailures,
    }).from(passwordResetEmailControl).where(eq(passwordResetEmailControl.id, 1)).for("update").limit(1);
    const row = rows[0];
    if (!row || row.generation !== reservation.generation) return;
    if (succeeded) {
      await tx.update(passwordResetEmailControl).set({
        consecutiveFailures: 0,
        circuitOpenedUntil: reservation.probe ? null : sql<Date | null>`"circuitOpenedUntil"`,
        probeLeaseUntil: reservation.probe ? null : sql<Date | null>`"probeLeaseUntil"`,
        generation: reservation.probe ? sql<number>`"generation" + 1` : sql<number>`"generation"`,
        updatedAt: sql<Date>`clock_timestamp()`,
      }).where(eq(passwordResetEmailControl.id, 1));
      return;
    }
    const failures = row.consecutiveFailures + 1;
    const opens = reservation.probe || failures >= policy.failureThreshold;
    await tx.update(passwordResetEmailControl).set({
      consecutiveFailures: opens ? policy.failureThreshold : failures,
      circuitOpenedUntil: opens
        ? sql<Date>`clock_timestamp() + (${policy.openDurationMs} * INTERVAL '1 millisecond')`
        : sql<Date | null>`"circuitOpenedUntil"`,
      probeLeaseUntil: null,
      generation: opens ? sql<number>`"generation" + 1` : sql<number>`"generation"`,
      updatedAt: sql<Date>`clock_timestamp()`,
    }).where(eq(passwordResetEmailControl.id, 1));
  }, { isolationLevel: "read committed" });
}
