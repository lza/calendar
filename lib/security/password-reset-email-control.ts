import type { PrismaClient } from "../../app/generated/prisma/client";

export type PasswordResetEmailReservation =
  | { allowed: true; generation: number; probe: boolean }
  | { allowed: false; reason: "BUDGET_EXHAUSTED" | "CIRCUIT_OPEN" | "PROBE_IN_PROGRESS" };

export type PasswordResetEmailPolicy = {
  hourlyBudget: number;
  failureThreshold: number;
  openDurationMs: number;
  probeLeaseMs: number;
};

const DEFAULT_POLICY: PasswordResetEmailPolicy = {
  hourlyBudget: 100,
  failureThreshold: 5,
  openDurationMs: 5 * 60_000,
  probeLeaseMs: 30_000,
};

function positiveIntegerEnv(name: string, fallback: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  if (!/^\\d+$/.test(raw)) throw new Error(`Invalid ${name} configuration`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new Error(`Invalid ${name} configuration`);
  }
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

type ControlRow = {
  budgetWindowStartedAt: Date;
  budgetCount: number;
  consecutiveFailures: number;
  circuitOpenedUntil: Date | null;
  probeLeaseUntil: Date | null;
  generation: number;
  databaseNow: Date;
};

/**
 * Reserve one global SMTP attempt. PostgreSQL row locking serializes all
 * application instances; every attempted SMTP delivery consumes budget,
 * including attempts that subsequently fail.
 */
export async function reservePasswordResetEmail(
  db: PrismaClient,
  policy: PasswordResetEmailPolicy = getPasswordResetEmailPolicy(),
): Promise<PasswordResetEmailReservation> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<ControlRow[]>\`
      SELECT "budgetWindowStartedAt", "budgetCount", "consecutiveFailures",
             "circuitOpenedUntil", "probeLeaseUntil", "generation",
             clock_timestamp() AS "databaseNow"
      FROM "PasswordResetEmailControl"
      WHERE "id" = 1
      FOR UPDATE
    \`;
    const row = rows[0];
    if (!row) throw new Error("Password reset email control row is missing");

    const now = row.databaseNow;
    const windowExpired = row.budgetWindowStartedAt.getTime() <= now.getTime() - 60 * 60_000;
    const count = windowExpired ? 0 : row.budgetCount;
    const windowStart = windowExpired ? now : row.budgetWindowStartedAt;
    if (count >= policy.hourlyBudget) {
      if (windowExpired) {
        await tx.$executeRaw\`UPDATE "PasswordResetEmailControl"
          SET "budgetWindowStartedAt" = ${windowStart}, "budgetCount" = 0, "updatedAt" = clock_timestamp()
          WHERE "id" = 1\`;
      }
      return { allowed: false, reason: "BUDGET_EXHAUSTED" };
    }

    const opened = row.circuitOpenedUntil !== null;
    const leaseActive = row.probeLeaseUntil !== null && row.probeLeaseUntil.getTime() > now.getTime();
    if (opened && row.circuitOpenedUntil!.getTime() > now.getTime()) {
      return { allowed: false, reason: "CIRCUIT_OPEN" };
    }
    if (leaseActive) return { allowed: false, reason: "PROBE_IN_PROGRESS" };

    const probe = opened;
    const nextLease = probe ? new Date(now.getTime() + policy.probeLeaseMs) : null;
    await tx.$executeRaw\`
      UPDATE "PasswordResetEmailControl"
      SET "budgetWindowStartedAt" = ${windowStart},
          "budgetCount" = ${count + 1},
          "probeLeaseUntil" = ${nextLease},
          "updatedAt" = clock_timestamp()
      WHERE "id" = 1
    \`;
    return { allowed: true, generation: row.generation, probe };
  }, { isolationLevel: "ReadCommitted" });
}

/**
 * Apply an SMTP outcome only if no later breaker transition superseded this
 * attempt. In particular, a late success from an older normal send cannot
 * close a circuit opened by a newer failure.
 */
export async function recordPasswordResetEmailOutcome(
  db: PrismaClient,
  reservation: Extract<PasswordResetEmailReservation, { allowed: true }>,
  succeeded: boolean,
  policy: PasswordResetEmailPolicy = getPasswordResetEmailPolicy(),
): Promise<void> {
  await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ generation: number; consecutiveFailures: number }>>\`
      SELECT "generation", "consecutiveFailures"
      FROM "PasswordResetEmailControl"
      WHERE "id" = 1
      FOR UPDATE
    \`;
    const row = rows[0];
    if (!row || row.generation !== reservation.generation) return;

    if (succeeded) {
      await tx.$executeRaw\`
        UPDATE "PasswordResetEmailControl"
        SET "consecutiveFailures" = 0,
            "circuitOpenedUntil" = CASE WHEN ${reservation.probe} THEN NULL ELSE "circuitOpenedUntil" END,
            "probeLeaseUntil" = CASE WHEN ${reservation.probe} THEN NULL ELSE "probeLeaseUntil" END,
            "generation" = CASE WHEN ${reservation.probe} THEN "generation" + 1 ELSE "generation" END,
            "updatedAt" = clock_timestamp()
        WHERE "id" = 1 AND "generation" = ${reservation.generation}
      \`;
      return;
    }

    const failures = row.consecutiveFailures + 1;
    const opens = reservation.probe || failures >= policy.failureThreshold;
    await tx.$executeRaw\`
      UPDATE "PasswordResetEmailControl"
      SET "consecutiveFailures" = ${opens ? policy.failureThreshold : failures},
          "circuitOpenedUntil" = CASE WHEN ${opens} THEN clock_timestamp() + (${policy.openDurationMs} * INTERVAL '1 millisecond') ELSE "circuitOpenedUntil" END,
          "probeLeaseUntil" = NULL,
          "generation" = CASE WHEN ${opens} THEN "generation" + 1 ELSE "generation" END,
          "updatedAt" = clock_timestamp()
      WHERE "id" = 1 AND "generation" = ${reservation.generation}
    \`;
  }, { isolationLevel: "ReadCommitted" });
}
