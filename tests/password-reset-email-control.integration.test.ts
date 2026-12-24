import assert from "node:assert/strict";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import {
  reservePasswordResetEmail,
  recordPasswordResetEmailOutcome,
  type PasswordResetEmailPolicy,
} from "../lib/security/password-reset-email-control";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 30_000 };
const policy: PasswordResetEmailPolicy = {
  hourlyBudget: 7,
  failureThreshold: 2,
  openDurationMs: 10_000,
  probeLeaseMs: 30_000,
};

async function resetControl(db: PrismaClient) {
  await db.$executeRaw`
    UPDATE "PasswordResetEmailControl"
    SET "budgetWindowStartedAt" = clock_timestamp(),
        "budgetCount" = 0,
        "consecutiveFailures" = 0,
        "circuitOpenedUntil" = NULL,
        "probeLeaseUntil" = NULL,
        "generation" = "generation" + 1,
        "updatedAt" = clock_timestamp()
    WHERE "id" = 1
  `;
}

test("global password reset email budget is atomic across concurrent requests", integrationOptions, async () => {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  try {
    await resetControl(db);
    const reservations = await Promise.all(
      Array.from({ length: 40 }, () => reservePasswordResetEmail(db, policy)),
    );
    assert.equal(reservations.filter((result) => result.allowed).length, policy.hourlyBudget);
    assert.equal(reservations.filter((result) => !result.allowed && result.reason === "BUDGET_EXHAUSTED").length, 33);
    const rows = await db.$queryRaw<Array<{ budgetCount: number }>>`
      SELECT "budgetCount" FROM "PasswordResetEmailControl" WHERE "id" = 1
    `;
    assert.equal(requiredAt(rows, 0).budgetCount, policy.hourlyBudget);
  } finally {
    await resetControl(db);
    await db.$disconnect();
  }
});

test("SMTP breaker opens, permits one half-open probe, and recovers only after probe success", integrationOptions, async () => {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  try {
    await resetControl(db);
    const first = await reservePasswordResetEmail(db, policy);
    const second = await reservePasswordResetEmail(db, policy);
    assert.equal(first.allowed, true);
    assert.equal(second.allowed, true);
    if (!first.allowed || !second.allowed) throw new Error("expected normal reservations");

    await recordPasswordResetEmailOutcome(db, first, false, policy);
    await recordPasswordResetEmailOutcome(db, second, false, policy);
    assert.deepEqual(await reservePasswordResetEmail(db, policy), { allowed: false, reason: "CIRCUIT_OPEN" });

    await db.$executeRaw`
      UPDATE "PasswordResetEmailControl"
      SET "circuitOpenedUntil" = clock_timestamp() - interval '1 second',
          "probeLeaseUntil" = NULL
      WHERE "id" = 1
    `;
    const probes = await Promise.all(Array.from({ length: 12 }, () => reservePasswordResetEmail(db, policy)));
    assert.equal(probes.filter((result) => result.allowed && result.probe).length, 1);
    assert.equal(probes.filter((result) => !result.allowed && result.reason === "PROBE_IN_PROGRESS").length, 11);
    const probe = probes.find((result) => result.allowed);
    if (!probe || !probe.allowed || !probe.probe) throw new Error("expected one half-open probe");
    await recordPasswordResetEmailOutcome(db, probe, false, policy);
    assert.deepEqual(await reservePasswordResetEmail(db, policy), { allowed: false, reason: "CIRCUIT_OPEN" });

    await db.$executeRaw`
      UPDATE "PasswordResetEmailControl"
      SET "circuitOpenedUntil" = clock_timestamp() - interval '1 second',
          "probeLeaseUntil" = NULL
      WHERE "id" = 1
    `;
    const recoveryProbe = await reservePasswordResetEmail(db, policy);
    if (!recoveryProbe.allowed || !recoveryProbe.probe) throw new Error("expected recovery probe");
    await recordPasswordResetEmailOutcome(db, recoveryProbe, true, policy);

    const recovered = await reservePasswordResetEmail(db, policy);
    if (!recovered.allowed || recovered.probe) throw new Error("expected normal reservation after recovery");
    const state = await db.$queryRaw<Array<{ consecutiveFailures: number; circuitOpenedUntil: Date | null; probeLeaseUntil: Date | null }>>`
      SELECT "consecutiveFailures", "circuitOpenedUntil", "probeLeaseUntil"
      FROM "PasswordResetEmailControl" WHERE "id" = 1
    `;
    assert.equal(requiredAt(state, 0).consecutiveFailures, 0);
    assert.equal(requiredAt(state, 0).circuitOpenedUntil, null);
    assert.equal(requiredAt(state, 0).probeLeaseUntil, null);
  } finally {
    await resetControl(db);
    await db.$disconnect();
  }
});

test("SMTP breaker ignores a late success from an older generation", integrationOptions, async () => {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  try {
    await resetControl(db);
    const older = await reservePasswordResetEmail(db, policy);
    const failureOne = await reservePasswordResetEmail(db, policy);
    const failureTwo = await reservePasswordResetEmail(db, policy);
    if (!older.allowed || !failureOne.allowed || !failureTwo.allowed) throw new Error("expected normal reservations");
    await recordPasswordResetEmailOutcome(db, failureOne, false, policy);
    await recordPasswordResetEmailOutcome(db, failureTwo, false, policy);
    await recordPasswordResetEmailOutcome(db, older, true, policy);
    const state = await db.$queryRaw<Array<{ circuitOpenedUntil: Date | null }>>`
      SELECT "circuitOpenedUntil" FROM "PasswordResetEmailControl" WHERE "id" = 1
    `;
    assert.ok(requiredAt(state, 0).circuitOpenedUntil);
  } finally {
    await resetControl(db);
    await db.$disconnect();
  }
});

test("SMTP budget reservation fails closed when PostgreSQL is unavailable", async () => {
  const unavailable = {
    $transaction: async () => { throw new Error("database unavailable"); },
  } as unknown as PrismaClient;
  await assert.rejects(() => reservePasswordResetEmail(unavailable, policy), /database unavailable/);
});


function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
