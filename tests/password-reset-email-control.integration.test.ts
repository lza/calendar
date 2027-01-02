import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { db, type Database, type DatabaseTransaction } from "../lib/db/client";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import { passwordResetEmailControl } from "../lib/db/schema";
import { reservePasswordResetEmail, recordPasswordResetEmailOutcome, type PasswordResetEmailPolicy } from "../lib/security/password-reset-email-control";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 30_000 };
const policy: PasswordResetEmailPolicy = { hourlyBudget: 7, failureThreshold: 2, openDurationMs: 10_000, probeLeaseMs: 30_000 };

async function resetControl(database: Database | DatabaseTransaction = db) {
  await database.update(passwordResetEmailControl).set({
    budgetWindowStartedAt: sql<Date>`clock_timestamp()`, budgetCount: 0, consecutiveFailures: 0,
    circuitOpenedUntil: null, probeLeaseUntil: null, generation: sql<number>`"generation" + 1`,
    updatedAt: sql<Date>`clock_timestamp()`,
  }).where(eq(passwordResetEmailControl.id, 1));
}

test("global password reset email budget is atomic across concurrent requests", integrationOptions, async () => {
  try {
    await resetControl();
    const reservations = await Promise.all(Array.from({ length: 40 }, () => reservePasswordResetEmail(db, policy)));
    assert.equal(reservations.filter((r) => r.allowed).length, policy.hourlyBudget);
    assert.equal(reservations.filter((r) => !r.allowed && r.reason === "BUDGET_EXHAUSTED").length, 33);
    const rows = await db.select({ budgetCount: passwordResetEmailControl.budgetCount })
      .from(passwordResetEmailControl).where(eq(passwordResetEmailControl.id, 1));
    assert.equal(requiredAt(rows, 0).budgetCount, policy.hourlyBudget);
  } finally { await resetControl(); }
});

test("SMTP breaker opens, permits one half-open probe, and recovers only after probe success", integrationOptions, async () => {
  try {
    await resetControl();
    const first = await reservePasswordResetEmail(db, policy), second = await reservePasswordResetEmail(db, policy);
    assert.equal(first.allowed, true); assert.equal(second.allowed, true);
    if (!first.allowed || !second.allowed) throw new Error("expected normal reservations");
    await recordPasswordResetEmailOutcome(db, first, false, policy);
    await recordPasswordResetEmailOutcome(db, second, false, policy);
    assert.deepEqual(await reservePasswordResetEmail(db, policy), { allowed: false, reason: "CIRCUIT_OPEN" });
    await db.update(passwordResetEmailControl).set({
      circuitOpenedUntil: sql<Date>`clock_timestamp() - interval '1 second'`, probeLeaseUntil: null,
    }).where(eq(passwordResetEmailControl.id, 1));
    const probes = await Promise.all(Array.from({ length: 12 }, () => reservePasswordResetEmail(db, policy)));
    assert.equal(probes.filter((r) => r.allowed && r.probe).length, 1);
    assert.equal(probes.filter((r) => !r.allowed && r.reason === "PROBE_IN_PROGRESS").length, 11);
    const probe = probes.find((r) => r.allowed);
    if (!probe || !probe.allowed || !probe.probe) throw new Error("expected one half-open probe");
    await recordPasswordResetEmailOutcome(db, probe, false, policy);
    assert.deepEqual(await reservePasswordResetEmail(db, policy), { allowed: false, reason: "CIRCUIT_OPEN" });
    await db.update(passwordResetEmailControl).set({
      circuitOpenedUntil: sql<Date>`clock_timestamp() - interval '1 second'`, probeLeaseUntil: null,
    }).where(eq(passwordResetEmailControl.id, 1));
    const recoveryProbe = await reservePasswordResetEmail(db, policy);
    if (!recoveryProbe.allowed || !recoveryProbe.probe) throw new Error("expected recovery probe");
    await recordPasswordResetEmailOutcome(db, recoveryProbe, true, policy);
    const recovered = await reservePasswordResetEmail(db, policy);
    if (!recovered.allowed || recovered.probe) throw new Error("expected normal reservation after recovery");
    const state = await db.select({
      consecutiveFailures: passwordResetEmailControl.consecutiveFailures,
      circuitOpenedUntil: passwordResetEmailControl.circuitOpenedUntil,
      probeLeaseUntil: passwordResetEmailControl.probeLeaseUntil,
    }).from(passwordResetEmailControl).where(eq(passwordResetEmailControl.id, 1));
    assert.equal(requiredAt(state, 0).consecutiveFailures, 0);
    assert.equal(requiredAt(state, 0).circuitOpenedUntil, null);
    assert.equal(requiredAt(state, 0).probeLeaseUntil, null);
  } finally { await resetControl(); }
});

test("SMTP breaker ignores a late success from an older generation", integrationOptions, async () => {
  await withRollbackTransaction(testDb, async (tx) => {
    await resetControl(tx);
    const older = await reservePasswordResetEmail(tx, policy);
    const failureOne = await reservePasswordResetEmail(tx, policy);
    const failureTwo = await reservePasswordResetEmail(tx, policy);
    if (!older.allowed || !failureOne.allowed || !failureTwo.allowed) throw new Error("expected normal reservations");
    await recordPasswordResetEmailOutcome(tx, failureOne, false, policy);
    await recordPasswordResetEmailOutcome(tx, failureTwo, false, policy);
    await recordPasswordResetEmailOutcome(tx, older, true, policy);
    const state = await tx.select({ circuitOpenedUntil: passwordResetEmailControl.circuitOpenedUntil })
      .from(passwordResetEmailControl).where(eq(passwordResetEmailControl.id, 1));
    assert.ok(requiredAt(state, 0).circuitOpenedUntil);
  });
});

test("SMTP budget reservation fails closed when PostgreSQL is unavailable", async () => {
  const unavailable = { transaction: async () => { throw new Error("database unavailable"); } } as unknown as typeof db;
  await assert.rejects(() => reservePasswordResetEmail(unavailable, policy), /database unavailable/);
});
function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index]; assert.ok(value, `Expected a value at index ${index}`); return value;
}
