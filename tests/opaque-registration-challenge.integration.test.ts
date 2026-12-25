import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { db as drizzleDb } from "../lib/db/client";
import { deleteUserFixtures } from "./helpers/delete-user-fixtures";
import {
  finishOpaqueRegistrationChallenge,
  startOpaqueRegistrationChallenge,
} from "../lib/security/opaque-registration";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 30_000 };

async function withUsers(run: (db: PrismaClient, userId: string, otherUserId: string) => Promise<void>) {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const otherUserId = randomUUID();
  try {
    await db.user.create({
      data: {
        id: userId,
        email: `${userId}@opaque-registration-test.invalid`,
        passwordHash: "legacy-password-hash-fixture",
      },
    });
    await db.user.create({
      data: {
        id: otherUserId,
        email: `${otherUserId}@opaque-registration-test.invalid`,
        passwordHash: "other-legacy-password-hash-fixture",
      },
    });
    await run(db, userId, otherUserId);
  } finally {
    await deleteUserFixtures(db, [userId, otherUserId]);
    await db.$disconnect();
  }
}

function registrationRecord(label: string) {
  return Buffer.from(`opaque-registration-record:${label}`, "utf8");
}

test("OPAQUE registration challenge is owner-bound and can be consumed only once", integrationOptions, async () => {
  await withUsers(async (db, userId, otherUserId) => {
    const started = await startOpaqueRegistrationChallenge(drizzleDb, {
      userId,
      expectedPasswordHash: "legacy-password-hash-fixture",
    });
    const challenge = await db.opaqueRegistrationChallenge.findUniqueOrThrow({
      where: { id: started.challengeId },
    });
    assert.equal(challenge.userId, userId);
    assert.equal(challenge.consumedAt, null);
    assert.ok(challenge.expiresAt.getTime() > Date.now());

    const record = registrationRecord("single-use");
    await assert.rejects(
      () => finishOpaqueRegistrationChallenge(drizzleDb, {
        userId: otherUserId,
        challengeId: started.challengeId,
        registrationRecord: record,
      }),
      /OPAQUE_CHALLENGE_INVALID/,
    );
    assert.equal((await db.opaqueRegistrationChallenge.findUniqueOrThrow({
      where: { id: started.challengeId },
    })).consumedAt, null);

    await finishOpaqueRegistrationChallenge(drizzleDb, {
      userId,
      challengeId: started.challengeId,
      registrationRecord: record,
    });
    record.fill(0);

    const credential = await db.userCredential.findUniqueOrThrow({ where: { userId } });
    assert.equal(credential.authScheme, "LEGACY_SCRYPT");
    assert.equal(credential.opaqueKeyId, "opaque-ristretto255-v1");
    assert.deepEqual(Buffer.from(credential.opaqueRecord ?? []), registrationRecord("single-use"));

    await assert.rejects(
      () => finishOpaqueRegistrationChallenge(drizzleDb, {
        userId,
        challengeId: started.challengeId,
        registrationRecord: registrationRecord("replay"),
      }),
      /OPAQUE_CHALLENGE_INVALID/,
    );
    await assert.rejects(
      () => startOpaqueRegistrationChallenge(drizzleDb, {
        userId,
        expectedPasswordHash: "legacy-password-hash-fixture",
      }),
      /OPAQUE_ALREADY_REGISTERED/,
    );
  });
});

test("concurrent OPAQUE registration starts replace the previous pending challenge", integrationOptions, async () => {
  await withUsers(async (db, userId) => {
    const results = await Promise.all([
      startOpaqueRegistrationChallenge(drizzleDb, { userId, expectedPasswordHash: "legacy-password-hash-fixture" }),
      startOpaqueRegistrationChallenge(drizzleDb, { userId, expectedPasswordHash: "legacy-password-hash-fixture" }),
    ]);
    assert.notEqual(results[0].challengeId, results[1].challengeId);
    const pending = await db.opaqueRegistrationChallenge.findMany({
      where: { userId, consumedAt: null, expiresAt: { gt: new Date() } },
    });
    assert.equal(pending.length, 1);
    assert.equal(requiredAt(pending, 0).id, results[1].challengeId);
    await finishOpaqueRegistrationChallenge(drizzleDb, {
      userId,
      challengeId: results[1].challengeId,
      registrationRecord: registrationRecord("concurrent-start"),
    });
  });
});

test("OPAQUE registration start rejects a stale password-hash snapshot", integrationOptions, async () => {
  await withUsers(async (db, userId) => {
    await db.user.update({ where: { id: userId }, data: { passwordHash: "changed-password-hash" } });
    await assert.rejects(
      () => startOpaqueRegistrationChallenge(drizzleDb, {
        userId,
        expectedPasswordHash: "legacy-password-hash-fixture",
      }),
      /OPAQUE_ACCOUNT_UNAVAILABLE/,
    );
    assert.equal(await db.opaqueRegistrationChallenge.count({ where: { userId } }), 0);
  });
});

test("OPAQUE registration finish rolls back challenge consumption on credential-version mismatch", integrationOptions, async () => {
  await withUsers(async (db, userId) => {
    const started = await startOpaqueRegistrationChallenge(drizzleDb, {
      userId,
      expectedPasswordHash: "legacy-password-hash-fixture",
    });
    await db.userCredential.update({
      where: { userId },
      data: { credentialVersion: { increment: 1 } },
    });
    await assert.rejects(
      () => finishOpaqueRegistrationChallenge(drizzleDb, {
        userId,
        challengeId: started.challengeId,
        registrationRecord: registrationRecord("stale-version"),
      }),
      /OPAQUE_CREDENTIAL_CHANGED/,
    );
    const challenge = await db.opaqueRegistrationChallenge.findUniqueOrThrow({
      where: { id: started.challengeId },
    });
    assert.equal(challenge.consumedAt, null);
    assert.equal((await db.userCredential.findUniqueOrThrow({ where: { userId } })).opaqueRecord, null);
  });
});

test("expired OPAQUE registration challenge cannot be consumed", integrationOptions, async () => {
  await withUsers(async (db, userId) => {
    const started = await startOpaqueRegistrationChallenge(drizzleDb, {
      userId,
      expectedPasswordHash: "legacy-password-hash-fixture",
    });
    await db.opaqueRegistrationChallenge.update({
      where: { id: started.challengeId },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });
    await assert.rejects(
      () => finishOpaqueRegistrationChallenge(drizzleDb, {
        userId,
        challengeId: started.challengeId,
        registrationRecord: registrationRecord("expired"),
      }),
      /OPAQUE_CHALLENGE_INVALID/,
    );
    assert.equal((await db.userCredential.findUniqueOrThrow({ where: { userId } })).opaqueRecord, null);
  });
});

test("concurrent OPAQUE registration finish attempts have exactly one winner", integrationOptions, async () => {
  await withUsers(async (db, userId) => {
    const started = await startOpaqueRegistrationChallenge(drizzleDb, {
      userId,
      expectedPasswordHash: "legacy-password-hash-fixture",
    });
    const outcomes = await Promise.allSettled([
      finishOpaqueRegistrationChallenge(drizzleDb, {
        userId,
        challengeId: started.challengeId,
        registrationRecord: registrationRecord("finish-a"),
      }),
      finishOpaqueRegistrationChallenge(drizzleDb, {
        userId,
        challengeId: started.challengeId,
        registrationRecord: registrationRecord("finish-b"),
      }),
    ]);
    assert.equal(outcomes.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(outcomes.filter((result) => result.status === "rejected").length, 1);
    const credential = await db.userCredential.findUniqueOrThrow({ where: { userId } });
    assert.ok(credential.opaqueRecord);
    assert.equal(credential.opaqueKeyId, "opaque-ristretto255-v1");
  });
});


function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
