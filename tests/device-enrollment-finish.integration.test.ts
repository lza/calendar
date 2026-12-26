import assert from "node:assert/strict";
import { randomBytes, randomUUID, webcrypto } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { test } from "node:test";
import { db } from "../lib/db/client";
import {
  authAuditEvent, authDevice, authSession, deviceEnrollmentChallenge, user,
} from "../lib/db/schema";
import { completeDeviceEnrollment, issueDeviceEnrollmentChallenge } from "../lib/security/device-enrollment";
import { deleteUserFixtures } from "./helpers/delete-user-fixtures";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const options = { skip: !databaseUrl, timeout: 45_000 };
const origin = "https://calendar.example.test";

async function withFixture(run: (ids: { userId: string; sessionId: string }) => Promise<void>) {
  if (!databaseUrl) return;
  const userId = randomUUID();
  const sessionId = randomUUID();
  try {
    await db.insert(user).values({
      id: userId, email: userId + "@device-enrollment-finish-test.invalid", updatedAt: new Date(),
    });
    const expiry = await db.select({
      expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
    }).from(user).where(eq(user.id, userId));
    await db.insert(authSession).values({
      id: sessionId, userId, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(requiredAt(expiry, 0).expiresAt as unknown as string),
    });
    await run({ userId, sessionId });
  } finally {
    await deleteUserFixtures(db, userId);
  }
}

async function prepare(ids: { userId: string; sessionId: string }) {
  const challenge = await issueDeviceEnrollmentChallenge(db, {
    ...ids, expectedCredentialVersion: 0, origin,
  });
  assert.equal(challenge.ok, true);
  if (!challenge.ok) throw new Error("fixture challenge issuance failed");
  const pair = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"],
  ) as CryptoKeyPair;
  assert.equal(pair.privateKey.extractable, false);
  const publicKeySpki = Buffer.from(await webcrypto.subtle.exportKey("spki", pair.publicKey));
  const signature = Buffer.from(await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, pair.privateKey, new TextEncoder().encode(challenge.proofMessage),
  ));
  assert.equal(signature.byteLength, 64);
  return {
    input: {
      ...ids, expectedCredentialVersion: 0, challengeId: challenge.challengeId,
      nonce: challenge.nonce, origin, publicKeySpki, signature,
    },
    publicKeySpki,
  };
}

async function installAuditFailure(userId: string) {
  const suffix = randomUUID().replace(/-/g, "");
  const fn = "test_device_enrollment_audit_fail_" + suffix;
  const trigger = "test_device_enrollment_audit_fail_trigger_" + suffix;
  await db.execute(sql.raw(
    "CREATE FUNCTION \"" + fn + "\"() RETURNS trigger LANGUAGE plpgsql AS $$ " +
    "BEGIN IF NEW.\"userId\" = '" + userId + "'::uuid AND NEW.\"eventType\" = 'DEVICE_ENROLLED' " +
    "THEN RAISE EXCEPTION 'injected device enrollment audit failure'; END IF; RETURN NEW; END; $$",
  ));
  try {
    await db.execute(sql.raw(
      "CREATE TRIGGER \"" + trigger + "\" BEFORE INSERT ON \"AuthAuditEvent\" FOR EACH ROW EXECUTE FUNCTION \"" + fn + "\"()",
    ));
  } catch (error) {
    await db.execute(sql.raw("DROP FUNCTION IF EXISTS \"" + fn + "\"()"));
    throw error;
  }
  return async () => {
    try { await db.execute(sql.raw("DROP TRIGGER IF EXISTS \"" + trigger + "\" ON \"AuthAuditEvent\"")); }
    finally { await db.execute(sql.raw("DROP FUNCTION IF EXISTS \"" + fn + "\"()")); }
  };
}

test("valid P-256 proof atomically consumes challenge, creates ACTIVE device, binds Session and audits", options, async () => {
  await withFixture(async (ids) => {
    const { input, publicKeySpki } = await prepare(ids);
    const result = await completeDeviceEnrollment(db, input);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    const [challenge] = await db.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, input.challengeId));
    const [session] = await db.select().from(authSession).where(eq(authSession.id, ids.sessionId));
    const [device] = await db.select().from(authDevice).where(eq(authDevice.id, result.deviceId));
    const [audit] = await db.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "DEVICE_ENROLLED"),
    ));
    assert.ok(challenge && session && device && audit);
    assert.equal(challenge.status, "CONSUMED");
    assert.ok(challenge.consumedAt);
    assert.equal(session.deviceId, device.id);
    assert.equal(session.deviceOwnerId, ids.userId);
    assert.equal(device.status, "ACTIVE");
    assert.equal(device.algorithm, "ECDSA_P256_SHA256");
    assert.equal(device.credentialVersion, 0);
    assert.deepEqual(Buffer.from(device.publicKeySpki), publicKeySpki);
    assert.equal(audit.sessionId, ids.sessionId);
    assert.equal(audit.deviceId, device.id);
    assert.deepEqual(audit.metadata, { algorithm: "ECDSA_P256_SHA256", credentialVersion: 0 });
  });
});

test("the same enrollment proof cannot be replayed", options, async () => {
  await withFixture(async (ids) => {
    const { input } = await prepare(ids);
    assert.equal((await completeDeviceEnrollment(db, input)).ok, true);
    assert.deepEqual(await completeDeviceEnrollment(db, input), { ok: false });
    assert.equal((await db.select().from(authDevice).where(eq(authDevice.userId, ids.userId))).length, 1);
    assert.equal((await db.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "DEVICE_ENROLLED"),
    ))).length, 1);
  });
});

test("invalid signatures and cross-origin proofs cannot create devices or consume challenges", options, async () => {
  await withFixture(async (ids) => {
    const { input } = await prepare(ids);
    assert.deepEqual(await completeDeviceEnrollment(db, { ...input, signature: randomBytes(64) }), { ok: false });
    assert.deepEqual(await completeDeviceEnrollment(db, { ...input, origin: "https://attacker.example" }), { ok: false });
    assert.equal((await db.select().from(authDevice).where(eq(authDevice.userId, ids.userId))).length, 0);
    const [challenge] = await db.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, input.challengeId));
    assert.equal(challenge?.status, "PENDING");
  });
});

test("stale credential versions, revoked sessions and expired challenges fail closed", options, async () => {
  await withFixture(async (ids) => {
    const { input } = await prepare(ids);
    await db.execute(sql`INSERT INTO "UserCredential" ("id", "userId", "credentialVersion", "updatedAt") VALUES (${randomUUID()}::uuid, ${ids.userId}::uuid, 1, clock_timestamp())`);
    assert.deepEqual(await completeDeviceEnrollment(db, input), { ok: false });
    await db.execute(sql`UPDATE "UserCredential" SET "credentialVersion" = 0 WHERE "userId" = ${ids.userId}::uuid`);
    await db.update(authSession).set({ revokedAt: new Date() }).where(eq(authSession.id, ids.sessionId));
    assert.deepEqual(await completeDeviceEnrollment(db, input), { ok: false });
  });
  await withFixture(async (ids) => {
    const { input } = await prepare(ids);
    await db.update(deviceEnrollmentChallenge).set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(deviceEnrollmentChallenge.id, input.challengeId));
    assert.deepEqual(await completeDeviceEnrollment(db, input), { ok: false });
  });
});

test("concurrent completion of one challenge creates exactly one device", options, async () => {
  await withFixture(async (ids) => {
    const { input } = await prepare(ids);
    const results = await Promise.all([completeDeviceEnrollment(db, input), completeDeviceEnrollment(db, input)]);
    assert.equal(results.filter((result) => result.ok).length, 1);
    assert.equal((await db.select().from(authDevice).where(eq(authDevice.userId, ids.userId))).length, 1);
    assert.equal((await db.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "DEVICE_ENROLLED"),
    ))).length, 1);
  });
});

test("audit failure rolls back challenge consumption, device creation and Session binding", options, async () => {
  await withFixture(async (ids) => {
    const { input } = await prepare(ids);
    let removeTrigger: (() => Promise<void>) | undefined;
    try {
      removeTrigger = await installAuditFailure(ids.userId);
      await assert.rejects(completeDeviceEnrollment(db, input), (error: unknown) => {
        let current: unknown = error;
        for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
          if (current.message.includes("injected device enrollment audit failure")) return true;
          current = "cause" in current ? current.cause : undefined;
        }
        return false;
      });
      const [challenge] = await db.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, input.challengeId));
      const [session] = await db.select().from(authSession).where(eq(authSession.id, ids.sessionId));
      assert.equal(challenge?.status, "PENDING");
      assert.equal(session?.deviceId, null);
      assert.equal(session?.deviceOwnerId, null);
      assert.equal((await db.select().from(authDevice).where(eq(authDevice.userId, ids.userId))).length, 0);
      assert.equal((await db.select().from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "DEVICE_ENROLLED"),
      ))).length, 0);
    } finally { await removeTrigger?.(); }
  });
});

test("proof cannot be transplanted to another user or Session", options, async () => {
  await withFixture(async (ids) => {
    const { input } = await prepare(ids);
    const otherUserId = randomUUID();
    const otherSessionId = randomUUID();
    try {
      await db.insert(user).values({
        id: otherUserId, email: otherUserId + "@device-enrollment-other-user.invalid", updatedAt: new Date(),
      });
      const expiry = await db.select({ expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'` }).from(user).where(eq(user.id, otherUserId));
      await db.insert(authSession).values({
        id: otherSessionId, userId: otherUserId, tokenHash: randomBytes(32).toString("hex"),
        expiresAt: new Date(requiredAt(expiry, 0).expiresAt as unknown as string),
      });
      assert.deepEqual(await completeDeviceEnrollment(db, {
        ...input, userId: otherUserId, sessionId: otherSessionId,
      }), { ok: false });
      assert.deepEqual(await completeDeviceEnrollment(db, { ...input, sessionId: otherSessionId }), { ok: false });
      assert.equal((await db.select().from(authDevice).where(eq(authDevice.userId, ids.userId))).length, 0);
      const [challenge] = await db.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, input.challengeId));
      assert.equal(challenge?.status, "PENDING");
    } finally {
      await deleteUserFixtures(db, otherUserId);
    }
  });
});

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
