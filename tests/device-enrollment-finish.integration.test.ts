import assert from "node:assert/strict";
import { randomBytes, randomUUID, webcrypto } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { test } from "node:test";
import { db, type DatabaseTransaction } from "../lib/db/client";
import {
  authAuditEvent, authDevice, authSession, deviceEnrollmentChallenge, user,
} from "../lib/db/schema";
import { completeDeviceEnrollment, issueDeviceEnrollmentChallenge } from "../lib/security/device-enrollment";
import { deleteUserFixtures } from "./helpers/delete-user-fixtures";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const options = { skip: !databaseUrl, timeout: 45_000 };
const origin = "https://calendar.example.test";

async function withRollbackFixture(run: (tx: DatabaseTransaction, ids: { userId: string; sessionId: string }) => Promise<void>) {
  if (!databaseUrl) return;
  await withRollbackTransaction(async (tx) => {
    const userId = randomUUID();
    const sessionId = randomUUID();
    await tx.insert(user).values({ id: userId, email: userId + "@device-enrollment-finish-test.invalid", updatedAt: new Date() });
    const expiry = await tx.select({ expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'` }).from(user).where(eq(user.id, userId));
    await tx.insert(authSession).values({
      id: sessionId, userId, tokenHash: randomBytes(32).toString("hex"),
      expiresAt: new Date(requiredAt(expiry, 0).expiresAt as unknown as string),
    });
    await run(tx, { userId, sessionId });
  });
}

async function withCommittedFixture(run: (ids: { userId: string; sessionId: string }) => Promise<void>) {
  if (!databaseUrl) return;
  const userId = randomUUID();
  const sessionId = randomUUID();
  try {
    await db.insert(user).values({ id: userId, email: userId + "@device-enrollment-finish-test.invalid", updatedAt: new Date() });
    const expiry = await db.select({ expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'` }).from(user).where(eq(user.id, userId));
    await db.insert(authSession).values({
      id: sessionId, userId, tokenHash: randomBytes(32).toString("hex"),
      expiresAt: new Date(requiredAt(expiry, 0).expiresAt as unknown as string),
    });
    await run({ userId, sessionId });
  } finally {
    await deleteUserFixtures(userId);
  }
}

async function prepare(database: typeof db | DatabaseTransaction, ids: { userId: string; sessionId: string }) {
  const challenge = await issueDeviceEnrollmentChallenge(database, {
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

async function installAuditFailure(tx: DatabaseTransaction, userId: string) {
  const suffix = randomUUID().replace(/-/g, "");
  const fn = "test_device_enrollment_audit_fail_" + suffix;
  const trigger = "test_device_enrollment_audit_fail_trigger_" + suffix;
  await tx.execute(sql.raw(
    "CREATE FUNCTION \"" + fn + "\"() RETURNS trigger LANGUAGE plpgsql AS $$ " +
    "BEGIN IF NEW.\"userId\" = '" + userId + "'::uuid AND NEW.\"eventType\" = 'DEVICE_ENROLLED' " +
    "THEN RAISE EXCEPTION 'injected device enrollment audit failure'; END IF; RETURN NEW; END; $$",
  ));
  await tx.execute(sql.raw(
    "CREATE TRIGGER \"" + trigger + "\" BEFORE INSERT ON \"AuthAuditEvent\" FOR EACH ROW EXECUTE FUNCTION \"" + fn + "\"()",
  ));
}


test("valid P-256 proof atomically consumes challenge, creates ACTIVE device, binds Session and audits", options, async () => {
  await withRollbackFixture(async (tx, ids) => {
    const { input, publicKeySpki } = await prepare(tx, ids);
    const result = await completeDeviceEnrollment(tx, input);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    const [challenge] = await tx.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, input.challengeId));
    const [session] = await tx.select().from(authSession).where(eq(authSession.id, ids.sessionId));
    const [device] = await tx.select().from(authDevice).where(eq(authDevice.id, result.deviceId));
    const [audit] = await tx.select().from(authAuditEvent).where(and(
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
  await withRollbackFixture(async (tx, ids) => {
    const { input } = await prepare(tx, ids);
    assert.equal((await completeDeviceEnrollment(tx, input)).ok, true);
    assert.deepEqual(await completeDeviceEnrollment(tx, input), { ok: false });
    assert.equal((await tx.select().from(authDevice).where(eq(authDevice.userId, ids.userId))).length, 1);
    assert.equal((await tx.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "DEVICE_ENROLLED"),
    ))).length, 1);
  });
});

test("invalid signatures and cross-origin proofs cannot create devices or consume challenges", options, async () => {
  await withRollbackFixture(async (tx, ids) => {
    const { input } = await prepare(tx, ids);
    assert.deepEqual(await completeDeviceEnrollment(tx, { ...input, signature: randomBytes(64) }), { ok: false });
    assert.deepEqual(await completeDeviceEnrollment(tx, { ...input, origin: "https://attacker.example" }), { ok: false });
    assert.equal((await tx.select().from(authDevice).where(eq(authDevice.userId, ids.userId))).length, 0);
    const [challenge] = await tx.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, input.challengeId));
    assert.equal(challenge?.status, "PENDING");
  });
});

test("stale credential versions, revoked sessions and expired challenges fail closed", options, async () => {
  await withRollbackFixture(async (tx, ids) => {
    const { input } = await prepare(tx, ids);
    await tx.execute(sql`INSERT INTO "UserCredential" ("id", "userId", "credentialVersion", "updatedAt") VALUES (${randomUUID()}::uuid, ${ids.userId}::uuid, 1, clock_timestamp())`);
    assert.deepEqual(await completeDeviceEnrollment(tx, input), { ok: false });
    await tx.execute(sql`UPDATE "UserCredential" SET "credentialVersion" = 0 WHERE "userId" = ${ids.userId}::uuid`);
    await tx.update(authSession).set({ revokedAt: new Date() }).where(eq(authSession.id, ids.sessionId));
    assert.deepEqual(await completeDeviceEnrollment(tx, input), { ok: false });
  });
  await withRollbackFixture(async (tx, ids) => {
    const { input } = await prepare(tx, ids);
    await tx.update(deviceEnrollmentChallenge).set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(deviceEnrollmentChallenge.id, input.challengeId));
    assert.deepEqual(await completeDeviceEnrollment(tx, input), { ok: false });
  });
});

test("concurrent completion of one challenge creates exactly one device", options, async () => {
  await withCommittedFixture(async (ids) => {
    const { input } = await prepare(db, ids);
    const results = await Promise.all([completeDeviceEnrollment(db, input), completeDeviceEnrollment(db, input)]);
    assert.equal(results.filter((result) => result.ok).length, 1);
    assert.equal((await db.select().from(authDevice).where(eq(authDevice.userId, ids.userId))).length, 1);
    assert.equal((await db.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "DEVICE_ENROLLED"),
    ))).length, 1);
  });
});

test("audit failure rolls back challenge consumption, device creation and Session binding", options, async () => {
  await withRollbackFixture(async (tx, ids) => {
    const { input } = await prepare(tx, ids);
    await installAuditFailure(tx, ids.userId);
      await assert.rejects(completeDeviceEnrollment(tx, input), (error: unknown) => {
        let current: unknown = error;
        for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
          if (current.message.includes("injected device enrollment audit failure")) return true;
          current = "cause" in current ? current.cause : undefined;
        }
        return false;
      });
      const [challenge] = await tx.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, input.challengeId));
      const [session] = await tx.select().from(authSession).where(eq(authSession.id, ids.sessionId));
      assert.equal(challenge?.status, "PENDING");
      assert.equal(session?.deviceId, null);
      assert.equal(session?.deviceOwnerId, null);
      assert.equal((await tx.select().from(authDevice).where(eq(authDevice.userId, ids.userId))).length, 0);
      assert.equal((await tx.select().from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "DEVICE_ENROLLED"),
      ))).length, 0);
  });
});

test("proof cannot be transplanted to another user or Session", options, async () => {
  await withRollbackFixture(async (tx, ids) => {
    const { input } = await prepare(tx, ids);
    const otherUserId = randomUUID();
    const otherSessionId = randomUUID();
    await tx.insert(user).values({
        id: otherUserId, email: otherUserId + "@device-enrollment-other-user.invalid", updatedAt: new Date(),
      });
      const expiry = await tx.select({ expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'` }).from(user).where(eq(user.id, otherUserId));
    await tx.insert(authSession).values({
        id: otherSessionId, userId: otherUserId, tokenHash: randomBytes(32).toString("hex"),
        expiresAt: new Date(requiredAt(expiry, 0).expiresAt as unknown as string),
      });
    assert.deepEqual(await completeDeviceEnrollment(tx, {
        ...input, userId: otherUserId, sessionId: otherSessionId,
    }), { ok: false });
    assert.deepEqual(await completeDeviceEnrollment(tx, { ...input, sessionId: otherSessionId }), { ok: false });
    assert.equal((await tx.select().from(authDevice).where(eq(authDevice.userId, ids.userId))).length, 0);
    const [challenge] = await tx.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.id, input.challengeId));
    assert.equal(challenge?.status, "PENDING");
  });
});

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
