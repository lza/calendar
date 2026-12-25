import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { db as drizzleDb } from "../lib/db/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { issueDeviceEnrollmentChallenge } from "../lib/security/device-enrollment";
import { revokeAuthSession } from "../lib/security/auth-persistence";
import { deleteUserFixtures } from "./helpers/delete-user-fixtures";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const options = { skip: !databaseUrl, timeout: 30_000 };

async function withFixture(run: (db: PrismaClient, ids: { userId: string; sessionId: string; tokenHash: string }) => Promise<void>) {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const sessionId = randomUUID();
  const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
  try {
    await db.user.create({ data: { id: userId, email: `${userId}@device-enrollment-service-test.invalid` } });
    await db.authSession.create({
      data: { id: sessionId, userId, tokenHash, expiresAt: new Date(Date.now() + 60_000) },
    });
    await run(db, { userId, sessionId, tokenHash });
  } finally {
    await deleteUserFixtures(db, userId);
    await db.$disconnect();
  }
}

test("issuance returns a one-time nonce while persisting only its digest", options, async () => {
  await withFixture(async (db, ids) => {
    const result = await issueDeviceEnrollmentChallenge(drizzleDb, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.match(result.nonce, /^[A-Za-z0-9_-]{43}$/);
    const stored = await db.deviceEnrollmentChallenge.findUniqueOrThrow({ where: { id: result.challengeId } });
    assert.equal(stored.nonceHash, createHash("sha256").update(result.nonce).digest("hex"));
    assert.notEqual(stored.nonceHash, result.nonce);
    assert.equal(stored.status, "PENDING");
    assert.ok(stored.expiresAt.getTime() > Date.now());
    assert.ok(stored.expiresAt.getTime() <= Date.now() + 5 * 60 * 1000 + 5000);
  });
});

test("reissuing revokes the prior pending challenge", options, async () => {
  await withFixture(async (db, ids) => {
    const first = await issueDeviceEnrollmentChallenge(drizzleDb, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" });
    const second = await issueDeviceEnrollmentChallenge(drizzleDb, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" });
    assert.equal(first.ok, true); assert.equal(second.ok, true);
    if (!first.ok || !second.ok) return;
    assert.notEqual(first.challengeId, second.challengeId);
    assert.equal((await db.deviceEnrollmentChallenge.findUniqueOrThrow({ where: { id: first.challengeId } })).status, "REVOKED");
    assert.equal((await db.deviceEnrollmentChallenge.findUniqueOrThrow({ where: { id: second.challengeId } })).status, "PENDING");
  });
});

test("issuance rejects a stale credential version", options, async () => {
  await withFixture(async (db, ids) => {
    await db.userCredential.create({ data: { userId: ids.userId, credentialVersion: 2 } });
    const result = await issueDeviceEnrollmentChallenge(drizzleDb, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" });
    assert.deepEqual(result, { ok: false, reason: "CREDENTIAL_CHANGED" });
    assert.equal(await db.deviceEnrollmentChallenge.count({ where: { sessionId: ids.sessionId } }), 0);
  });
});

test("issuance rejects expired and revoked sessions", options, async () => {
  await withFixture(async (db, ids) => {
    await db.authSession.update({ where: { id: ids.sessionId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.deepEqual(await issueDeviceEnrollmentChallenge(drizzleDb, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" }), { ok: false, reason: "SESSION_UNAVAILABLE" });
    await db.authSession.update({ where: { id: ids.sessionId }, data: { expiresAt: new Date(Date.now() + 60_000), revokedAt: new Date() } });
    assert.deepEqual(await issueDeviceEnrollmentChallenge(drizzleDb, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" }), { ok: false, reason: "SESSION_UNAVAILABLE" });
  });
});

test("issuance rejects an already device-bound session", options, async () => {
  await withFixture(async (db, ids) => {
    const deviceId = randomUUID();
    await db.authDevice.create({ data: { id: deviceId, userId: ids.userId, publicKeySpki: Buffer.from([1, 2, 3]) } });
    await db.authSession.update({ where: { id: ids.sessionId }, data: { deviceId, deviceOwnerId: ids.userId } });
    assert.deepEqual(await issueDeviceEnrollmentChallenge(drizzleDb, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" }), { ok: false, reason: "SESSION_ALREADY_BOUND" });
  });
});

test("concurrent issuance leaves exactly one pending challenge", options, async () => {
  await withFixture(async (db, ids) => {
    const results = await Promise.all([
      issueDeviceEnrollmentChallenge(drizzleDb, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" }),
      issueDeviceEnrollmentChallenge(drizzleDb, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" }),
    ]);
    assert.equal(results.every((result) => result.ok), true);
    assert.equal(await db.deviceEnrollmentChallenge.count({ where: { sessionId: ids.sessionId, status: "PENDING" } }), 1);
  });
});


test("concurrent logout and enrollment issuance never leave a pending challenge", options, async () => {
  await withFixture(async (db, ids) => {
    const [issued, revoked] = await Promise.all([
      issueDeviceEnrollmentChallenge(drizzleDb, { userId: ids.userId, sessionId: ids.sessionId, expectedCredentialVersion: 0, origin: "https://calendar.example.test" }),
      revokeAuthSession(drizzleDb, ids.tokenHash),
    ]);
    assert.equal(revoked, true);
    assert.ok(issued.ok || (!issued.ok && issued.reason === "SESSION_UNAVAILABLE"));
    assert.equal(await db.deviceEnrollmentChallenge.count({ where: { sessionId: ids.sessionId, status: "PENDING" } }), 0);
    assert.ok((await db.authSession.findUniqueOrThrow({ where: { id: ids.sessionId } })).revokedAt);
  });
});
