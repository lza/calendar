import assert from "node:assert/strict";
import { randomBytes, randomUUID, webcrypto } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { db as drizzleDb } from "../lib/db/client";
import { completeDeviceEnrollment, issueDeviceEnrollmentChallenge } from "../lib/security/device-enrollment";
import { deleteUserFixtures } from "./helpers/delete-user-fixtures";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const options = { skip: !databaseUrl, timeout: 45_000 };
const origin = "https://calendar.example.test";

async function withFixture(run: (db: PrismaClient, ids: { userId: string; sessionId: string }) => Promise<void>) {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const sessionId = randomUUID();
  try {
    await db.user.create({ data: { id: userId, email: userId + "@device-enrollment-finish-test.invalid" } });
    const expiry = await db.$queryRaw<Array<{ expiresAt: Date }>>`
      SELECT clock_timestamp() + interval '30 minutes' AS "expiresAt"
    `;
    await db.authSession.create({ data: { id: sessionId, userId, tokenHash: randomBytes(32).toString("hex"), expiresAt: requiredAt(expiry, 0).expiresAt } });
    await run(db, { userId, sessionId });
  } finally {
    try { await deleteUserFixtures(db, userId); }
    finally { await db.$disconnect(); }
  }
}

async function prepare(db: PrismaClient, ids: { userId: string; sessionId: string }) {
  const challenge = await issueDeviceEnrollmentChallenge(drizzleDb, {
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

async function installAuditFailure(db: PrismaClient, userId: string) {
  const suffix = randomUUID().replace(/-/g, "");
  const fn = "test_device_enrollment_audit_fail_" + suffix;
  const trigger = "test_device_enrollment_audit_fail_trigger_" + suffix;
  await db.$executeRawUnsafe(
    "CREATE FUNCTION \"" + fn + "\"() RETURNS trigger LANGUAGE plpgsql AS $$ " +
    "BEGIN IF NEW.\"userId\" = '" + userId + "'::uuid AND NEW.\"eventType\" = 'DEVICE_ENROLLED' " +
    "THEN RAISE EXCEPTION 'injected device enrollment audit failure'; END IF; RETURN NEW; END; $$",
  );
  try {
    await db.$executeRawUnsafe("CREATE TRIGGER \"" + trigger + "\" BEFORE INSERT ON \"AuthAuditEvent\" FOR EACH ROW EXECUTE FUNCTION \"" + fn + "\"()");
  } catch (error) {
    await db.$executeRawUnsafe("DROP FUNCTION IF EXISTS \"" + fn + "\"()");
    throw error;
  }
  return async () => {
    try { await db.$executeRawUnsafe("DROP TRIGGER IF EXISTS \"" + trigger + "\" ON \"AuthAuditEvent\""); }
    finally { await db.$executeRawUnsafe("DROP FUNCTION IF EXISTS \"" + fn + "\"()"); }
  };
}

test("valid P-256 proof atomically consumes challenge, creates ACTIVE device, binds Session and audits", options, async () => {
  await withFixture(async (db, ids) => {
    const { input, publicKeySpki } = await prepare(db, ids);
    const result = await completeDeviceEnrollment(drizzleDb, input);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    const [challenge, session, device, audit] = await Promise.all([
      db.deviceEnrollmentChallenge.findUniqueOrThrow({ where: { id: input.challengeId } }),
      db.authSession.findUniqueOrThrow({ where: { id: ids.sessionId } }),
      db.authDevice.findUniqueOrThrow({ where: { id: result.deviceId } }),
      db.authAuditEvent.findFirstOrThrow({ where: { userId: ids.userId, eventType: "DEVICE_ENROLLED" } }),
    ]);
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
  await withFixture(async (db, ids) => {
    const { input } = await prepare(db, ids);
    assert.equal((await completeDeviceEnrollment(drizzleDb, input)).ok, true);
    assert.deepEqual(await completeDeviceEnrollment(drizzleDb, input), { ok: false });
    assert.equal(await db.authDevice.count({ where: { userId: ids.userId } }), 1);
    assert.equal(await db.authAuditEvent.count({ where: { userId: ids.userId, eventType: "DEVICE_ENROLLED" } }), 1);
  });
});

test("invalid signatures and cross-origin proofs cannot create devices or consume challenges", options, async () => {
  await withFixture(async (db, ids) => {
    const { input } = await prepare(db, ids);
    const invalidSignature = { ...input, signature: randomBytes(64) };
    assert.deepEqual(await completeDeviceEnrollment(drizzleDb, invalidSignature), { ok: false });
    assert.deepEqual(await completeDeviceEnrollment(drizzleDb, { ...input, origin: "https://attacker.example" }), { ok: false });
    assert.equal(await db.authDevice.count({ where: { userId: ids.userId } }), 0);
    assert.equal((await db.deviceEnrollmentChallenge.findUniqueOrThrow({ where: { id: input.challengeId } })).status, "PENDING");
  });
});

test("stale credential versions, revoked sessions and expired challenges fail closed", options, async () => {
  await withFixture(async (db, ids) => {
    const { input } = await prepare(db, ids);
    await db.userCredential.create({ data: { userId: ids.userId, credentialVersion: 1 } });
    assert.deepEqual(await completeDeviceEnrollment(drizzleDb, input), { ok: false });
    await db.userCredential.update({ where: { userId: ids.userId }, data: { credentialVersion: 0 } });
    await db.authSession.update({ where: { id: ids.sessionId }, data: { revokedAt: new Date() } });
    assert.deepEqual(await completeDeviceEnrollment(drizzleDb, input), { ok: false });
  });
  await withFixture(async (db, ids) => {
    const { input } = await prepare(db, ids);
    await db.deviceEnrollmentChallenge.update({ where: { id: input.challengeId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.deepEqual(await completeDeviceEnrollment(drizzleDb, input), { ok: false });
  });
});

test("concurrent completion of one challenge creates exactly one device", options, async () => {
  await withFixture(async (db, ids) => {
    const { input } = await prepare(db, ids);
    const results = await Promise.all([completeDeviceEnrollment(drizzleDb, input), completeDeviceEnrollment(drizzleDb, input)]);
    assert.equal(results.filter((result) => result.ok).length, 1);
    assert.equal(await db.authDevice.count({ where: { userId: ids.userId } }), 1);
    assert.equal(await db.authAuditEvent.count({ where: { userId: ids.userId, eventType: "DEVICE_ENROLLED" } }), 1);
  });
});

test("audit failure rolls back challenge consumption, device creation and Session binding", options, async () => {
  await withFixture(async (db, ids) => {
    const { input } = await prepare(db, ids);
    let removeTrigger: (() => Promise<void>) | undefined;
    try {
      removeTrigger = await installAuditFailure(db, ids.userId);
      await assert.rejects(completeDeviceEnrollment(drizzleDb, input), (error: unknown) => {
        let current: unknown = error;
        for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
          if (current.message.includes("injected device enrollment audit failure")) return true;
          current = "cause" in current ? current.cause : undefined;
        }
        return false;
      });
      assert.equal((await db.deviceEnrollmentChallenge.findUniqueOrThrow({ where: { id: input.challengeId } })).status, "PENDING");
      const session = await db.authSession.findUniqueOrThrow({ where: { id: ids.sessionId } });
      assert.equal(session.deviceId, null);
      assert.equal(session.deviceOwnerId, null);
      assert.equal(await db.authDevice.count({ where: { userId: ids.userId } }), 0);
      assert.equal(await db.authAuditEvent.count({ where: { userId: ids.userId, eventType: "DEVICE_ENROLLED" } }), 0);
    } finally { await removeTrigger?.(); }
  });
});

test("proof cannot be transplanted to another user or Session", options, async () => {
  await withFixture(async (db, ids) => {
    const { input } = await prepare(db, ids);
    const otherUserId = randomUUID();
    const otherSessionId = randomUUID();
    try {
      await db.user.create({ data: { id: otherUserId, email: otherUserId + "@device-enrollment-other-user.invalid" } });
      const expiry = await db.$queryRaw<Array<{ expiresAt: Date }>>`
        SELECT clock_timestamp() + interval '30 minutes' AS "expiresAt"
      `;
      await db.authSession.create({ data: {
        id: otherSessionId, userId: otherUserId, tokenHash: randomBytes(32).toString("hex"), expiresAt: requiredAt(expiry, 0).expiresAt,
      } });
      assert.deepEqual(await completeDeviceEnrollment(drizzleDb, { ...input, userId: otherUserId, sessionId: otherSessionId }), { ok: false });
      assert.deepEqual(await completeDeviceEnrollment(drizzleDb, { ...input, sessionId: otherSessionId }), { ok: false });
      assert.equal(await db.authDevice.count({ where: { userId: ids.userId } }), 0);
      assert.equal((await db.deviceEnrollmentChallenge.findUniqueOrThrow({ where: { id: input.challengeId } })).status, "PENDING");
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
