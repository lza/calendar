import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { replaceOpaqueRecoveryCodeSet } from "../lib/security/opaque-recovery-code-store";
import { consumeOpaqueRecoveryCode } from "../lib/security/opaque-recovery-code-consumption";
import { startOpaqueRecoveryRegistration } from "../lib/security/opaque-recovery-registration";
import { db as drizzleDb } from "../lib/db/client";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

async function fixture() {
  if (!databaseUrl) throw new Error("AUTH_PERSISTENCE_TEST_DATABASE_URL is required");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const recoveryId = randomUUID();
  const credentialVersion = 7;
  try {
    await createUserWithCredential(db, {
      id: userId,
      email: `${userId}@opaque-recovery-registration-test.invalid`,
    }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("opaque-recovery-registration-fixture"),
      opaqueKeyId: "opaque-test-key-v1",
      credentialVersion,
    });
    await db.opaqueAccountRecovery.create({
      data: {
        id: recoveryId,
        userId,
        credentialVersion,
        status: "EMAIL_VERIFIED",
        expiresAt: new Date(Date.now() + 10 * 60_000),
        emailVerifiedAt: new Date(),
      },
    });
    await db.$executeRaw`
      UPDATE "OpaqueAccountRecovery"
      SET "expiresAt" = clock_timestamp() + INTERVAL '10 minutes'
      WHERE "id" = ${recoveryId}::uuid
    `;
    const issued = await replaceOpaqueRecoveryCodeSet(drizzleDb, { userId, credentialVersion, mode: "INITIAL" }, async () => true);
    assert.ok(issued);
    const accepted = await consumeOpaqueRecoveryCode(drizzleDb, {
      userId, recoveryId, credentialVersion, code: requiredAt(issued.codes, 0),
    });
    assert.equal(accepted, true);
    return { db, userId, recoveryId, credentialVersion };
  } catch (error) {
    await deleteUserFixtures(db, userId);
    await db.$disconnect();
    throw error;
  }
}

async function close(f: Awaited<ReturnType<typeof fixture>>) {
  await deleteUserFixtures(f.db, f.userId);
  await f.db.$disconnect();
}

test("recovery registration challenge is bound to the factor-verified owner and credential version", integrationOptions, async () => {
  const f = await fixture();
  try {
    const started = await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId });
    assert.equal(started.ok, true);
    if (!started.ok) return;
    assert.equal(started.userId, f.userId);
    assert.equal(started.credentialVersion, f.credentialVersion);

    const row = await f.db.opaqueRecoveryRegistrationChallenge.findUniqueOrThrow({
      where: { id: started.challengeId },
    });
    assert.equal(row.userId, f.userId);
    assert.equal(row.recoveryId, f.recoveryId);
    assert.equal(row.credentialVersion, f.credentialVersion);
    assert.equal(row.consumedAt, null);
    assert.ok(row.expiresAt.getTime() > Date.now());
    assert.equal(await f.db.authAuditEvent.count({
      where: { userId: f.userId, eventType: "OPAQUE_RECOVERY_REGISTRATION_STARTED", result: "SUCCESS" },
    }), 1);
  } finally {
    await close(f);
  }
});

test("starting again revokes the prior outstanding recovery registration challenge", integrationOptions, async () => {
  const f = await fixture();
  try {
    const first = await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId });
    const second = await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId });
    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    if (!first.ok || !second.ok) return;
    assert.notEqual(first.challengeId, second.challengeId);
    const old = await f.db.opaqueRecoveryRegistrationChallenge.findUniqueOrThrow({ where: { id: first.challengeId } });
    const current = await f.db.opaqueRecoveryRegistrationChallenge.findUniqueOrThrow({ where: { id: second.challengeId } });
    assert.ok(old.consumedAt);
    assert.equal(current.consumedAt, null);
    assert.equal(await f.db.opaqueRecoveryRegistrationChallenge.count({
      where: { recoveryId: f.recoveryId, consumedAt: null },
    }), 1);
  } finally {
    await close(f);
  }
});

test("registration challenge cannot start before recovery factor verification or after expiry/version change", integrationOptions, async () => {
  const f = await fixture();
  try {
    await f.db.opaqueAccountRecovery.update({
      where: { id: f.recoveryId },
      data: { status: "EMAIL_VERIFIED", factorVerifiedAt: null },
    });
    assert.deepEqual(await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId }), { ok: false });

    await f.db.opaqueAccountRecovery.update({
      where: { id: f.recoveryId },
      data: { status: "FACTOR_VERIFIED", factorVerifiedAt: new Date() },
    });
    await f.db.$executeRaw`
      UPDATE "OpaqueAccountRecovery" SET "expiresAt" = clock_timestamp() - INTERVAL '1 second'
      WHERE "id" = ${f.recoveryId}::uuid
    `;
    assert.deepEqual(await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId }), { ok: false });

    await f.db.$executeRaw`
      UPDATE "OpaqueAccountRecovery" SET "expiresAt" = clock_timestamp() + INTERVAL '10 minutes',
        "credentialVersion" = "credentialVersion" + 1
      WHERE "id" = ${f.recoveryId}::uuid
    `;
    assert.deepEqual(await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId }), { ok: false });
    assert.deepEqual(await startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: "invalid" }), { ok: false });
  } finally {
    await close(f);
  }
});

test("concurrent recovery registration starts leave exactly one pending challenge", integrationOptions, async () => {
  const f = await fixture();
  try {
    const results = await Promise.all([
      startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId }),
      startOpaqueRecoveryRegistration(drizzleDb, { recoveryId: f.recoveryId }),
    ]);
    assert.equal(results.filter((x) => x.ok).length, 2);
    assert.equal(await f.db.opaqueRecoveryRegistrationChallenge.count({
      where: { recoveryId: f.recoveryId, consumedAt: null },
    }), 1);
  } finally {
    await close(f);
  }
});


function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
