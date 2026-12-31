import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { and, eq, count } from "drizzle-orm";
import { db } from "../lib/db/client";
import { authAuditEvent, authDevice, authSession, deviceEnrollmentChallenge, user, userCredential } from "../lib/db/schema";
import { issueDeviceEnrollmentChallenge } from "../lib/security/device-enrollment";
import { revokeAuthSession } from "../lib/security/auth-persistence";
import { deleteUserFixtures } from "./helpers/delete-user-fixtures";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import type { DatabaseTransaction } from "../lib/db/client";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const options = { skip: !databaseUrl, timeout: 30_000 };

async function withFixture(run: (ids: { userId: string; sessionId: string; tokenHash: string }) => Promise<void>) {
  if (!databaseUrl) return;
  const userId = randomUUID(); const sessionId = randomUUID();
  const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
  try {
    await db.insert(user).values({ id: userId, email: userId + "@device-enrollment-service-test.invalid", updatedAt: new Date() });
    await db.insert(authSession).values({ id: sessionId, userId, tokenHash, expiresAt: new Date(Date.now() + 60_000) });
    await run({ userId, sessionId, tokenHash });
  } finally { await deleteUserFixtures(testDb, userId); }
}

test("issuance returns a one-time nonce while persisting only its digest", options, async () => {
  await withRollbackFixture(async (tx, ids) => {
    const result = await issueDeviceEnrollmentChallenge(tx, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test", operationKey: "calendar.auth.deviceenrollment.start.post" });
    assert.equal(result.ok, true); if (!result.ok) return;
    assert.match(result.nonce, /^[A-Za-z0-9_-]{43}$/);
    const [stored] = await tx.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, result.challengeId));
    assert.ok(stored); assert.equal(stored.nonceHash, createHash("sha256").update(result.nonce).digest("hex"));
    assert.notEqual(stored.nonceHash, result.nonce); assert.equal(stored.status, "PENDING");
    assert.ok(stored.expiresAt.getTime() > Date.now()); assert.ok(stored.expiresAt.getTime() <= Date.now() + 5 * 60 * 1000 + 5000);
    const audit = (await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, ids.userId)))
      .find((event) => event.eventType === "DEVICE_ENROLLMENT_CHALLENGE_ISSUED");
    assert.equal((audit?.metadata as Record<string, unknown> | null)?.["operationKey"], "calendar.auth.deviceenrollment.start.post");
  });
});


async function withRollbackFixture(
  run: (tx: DatabaseTransaction, ids: { userId: string; sessionId: string; tokenHash: string }) => Promise<void>,
) {
  if (!databaseUrl) return;
  const userId = randomUUID(); const sessionId = randomUUID();
  const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
  await withRollbackTransaction(testDb, async (tx) => {
    await tx.insert(user).values({ id: userId, email: userId + "@device-enrollment-service-test.invalid", updatedAt: new Date() });
    await tx.insert(authSession).values({ id: sessionId, userId, tokenHash, expiresAt: new Date(Date.now() + 60_000) });
    await run(tx, { userId, sessionId, tokenHash });
  });
}

test("reissuing revokes the prior pending challenge", options, async () => {
  await withRollbackFixture(async (tx, ids) => {
    const first = await issueDeviceEnrollmentChallenge(tx, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" });
    const second = await issueDeviceEnrollmentChallenge(tx, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" });
    assert.equal(first.ok, true); assert.equal(second.ok, true); if (!first.ok || !second.ok) return;
    assert.notEqual(first.challengeId, second.challengeId);
    const [prior] = await tx.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, first.challengeId));
    const [replacement] = await tx.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, second.challengeId));
    assert.equal(prior?.status, "REVOKED"); assert.equal(replacement?.status, "PENDING");
  });
});

test("issuance rejects a stale credential version", options, async () => {
  await withRollbackFixture(async (tx, ids) => {
    await tx.insert(userCredential).values({ id: randomUUID(), userId: ids.userId, credentialVersion: 2, updatedAt: new Date() });
    const result = await issueDeviceEnrollmentChallenge(tx, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" });
    assert.deepEqual(result, { ok: false, reason: "CREDENTIAL_CHANGED" });
    const [rows] = await tx.select({ value: count() }).from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.sessionId, ids.sessionId));
    assert.equal(rows?.value, 0);
  });
});

test("issuance rejects expired and revoked sessions", options, async () => {
  await withRollbackFixture(async (tx, ids) => {
    await tx.update(authSession).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(authSession.id, ids.sessionId));
    assert.deepEqual(await issueDeviceEnrollmentChallenge(tx, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" }), { ok: false, reason: "SESSION_UNAVAILABLE" });
    await tx.update(authSession).set({ expiresAt: new Date(Date.now() + 60_000), revokedAt: new Date() }).where(eq(authSession.id, ids.sessionId));
    assert.deepEqual(await issueDeviceEnrollmentChallenge(tx, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" }), { ok: false, reason: "SESSION_UNAVAILABLE" });
  });
});

test("issuance rejects an already device-bound session", options, async () => {
  await withRollbackFixture(async (tx, ids) => {
    const deviceId = randomUUID();
    await tx.insert(authDevice).values({ id: deviceId, userId: ids.userId, publicKeySpki: Buffer.from([1, 2, 3]) });
    await tx.update(authSession).set({ deviceId, deviceOwnerId: ids.userId }).where(eq(authSession.id, ids.sessionId));
    assert.deepEqual(await issueDeviceEnrollmentChallenge(tx, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" }), { ok: false, reason: "SESSION_ALREADY_BOUND" });
  });
});

test("concurrent issuance leaves exactly one pending challenge", options, async () => {
  await withFixture(async (ids) => {
    const results = await Promise.all([1, 2].map(() => issueDeviceEnrollmentChallenge(db, { ...ids, expectedCredentialVersion: 0, origin: "https://calendar.example.test" })));
    assert.equal(results.every((result) => result.ok), true);
    const [pending] = await db.select({ value: count() }).from(deviceEnrollmentChallenge).where(and(eq(deviceEnrollmentChallenge.sessionId, ids.sessionId), eq(deviceEnrollmentChallenge.status, "PENDING")));
    assert.equal(pending?.value, 1);
  });
});

test("concurrent logout and enrollment issuance never leave a pending challenge", options, async () => {
  await withFixture(async (ids) => {
    const [issued, revoked] = await Promise.all([
      issueDeviceEnrollmentChallenge(db, { userId: ids.userId, sessionId: ids.sessionId, expectedCredentialVersion: 0, origin: "https://calendar.example.test" }),
      revokeAuthSession(db, ids.tokenHash),
    ]);
    assert.equal(revoked, true); assert.ok(issued.ok || (!issued.ok && issued.reason === "SESSION_UNAVAILABLE"));
    const [pending] = await db.select({ value: count() }).from(deviceEnrollmentChallenge).where(and(eq(deviceEnrollmentChallenge.sessionId, ids.sessionId), eq(deviceEnrollmentChallenge.status, "PENDING")));
    assert.equal(pending?.value, 0);
    const [session] = await db.select().from(authSession).where(eq(authSession.id, ids.sessionId));
    assert.ok(session?.revokedAt);
  });
});
