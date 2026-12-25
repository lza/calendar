import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { db as drizzleDb } from "../lib/db/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { deleteUserFixtures } from "./helpers/delete-user-fixtures";
import { persistAuthSession } from "../lib/session";
import { revokeAuthSession } from "../lib/security/auth-persistence";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

async function withUser(run: (db: PrismaClient, userId: string) => Promise<void>) {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  try {
    await db.user.create({ data: { id: userId, email: userId + "@login-audit-test.invalid" } });
    await run(db, userId);
  } finally {
    try { await deleteUserFixtures(db, userId); }
    finally { await db.$disconnect(); }
  }
}

async function installFailureTrigger(db: PrismaClient, userId: string, eventType: "LOGIN_SUCCESS" | "LOGOUT") {
  const suffix = randomUUID().replace(/-/g, "");
  const fn = "test_login_audit_abort_" + suffix;
  const trigger = "test_login_audit_abort_trigger_" + suffix;
  const condition = "NEW.\"userId\" = '" + userId + "'::uuid AND NEW.\"eventType\" = '" + eventType + "'";
  await db.$executeRawUnsafe(
    "CREATE FUNCTION \"" + fn + "\"() RETURNS trigger LANGUAGE plpgsql AS $$ " +
    "BEGIN IF " + condition + " THEN RAISE EXCEPTION 'injected login audit persistence failure'; END IF; " +
    "RETURN NEW; END; $$",
  );
  try {
    await db.$executeRawUnsafe(
      "CREATE TRIGGER \"" + trigger + "\" BEFORE INSERT ON \"AuthAuditEvent\" FOR EACH ROW EXECUTE FUNCTION \"" + fn + "\"()",
    );
  } catch (error) {
    await db.$executeRawUnsafe("DROP FUNCTION IF EXISTS \"" + fn + "\"()");
    throw error;
  }
  return async () => {
    try { await db.$executeRawUnsafe("DROP TRIGGER IF EXISTS \"" + trigger + "\" ON \"AuthAuditEvent\""); }
    finally { await db.$executeRawUnsafe("DROP FUNCTION IF EXISTS \"" + fn + "\"()"); }
  };
}

async function attachSessionArtifacts(db: PrismaClient, userId: string, sessionId: string) {
  const deviceId = randomUUID();
  await db.authDevice.create({
    data: { id: deviceId, userId, publicKeySpki: randomBytes(91), status: "ACTIVE" },
  });
  await db.authSession.update({
    where: { id: sessionId },
    data: { deviceId, deviceOwnerId: userId },
  });
  const rows = await db.$queryRaw<Array<{ expiresAt: Date }>>`
    SELECT clock_timestamp() + interval '30 minutes' AS "expiresAt"
  `;
  await db.secureChannel.create({
    data: {
      userId, sessionId, deviceId, keyVersion: "test-v1",
      wrappedTrafficKeys: randomBytes(64),
      noncePrefixClient: randomBytes(4),
      noncePrefixServer: randomBytes(4),
      expiresAt: requiredAt(rows, 0).expiresAt,
    },
  });
  await db.recoveryChallenge.create({
    data: {
      userId, sessionId, deviceId,
      nonceHash: randomBytes(32).toString("hex"),
      expiresAt: requiredAt(rows, 0).expiresAt,
    },
  });
  await db.deviceEnrollmentChallenge.create({
    data: {
      userId, sessionId, credentialVersion: 0,
      nonceHash: randomBytes(32).toString("hex"),
      origin: "https://calendar.example.test",
      expiresAt: requiredAt(rows, 0).expiresAt,
    },
  });
}

async function persistTestSession(db: PrismaClient, userId: string, tokenHash: string) {
  const rows = await db.$queryRawUnsafe<Array<{ expiresAt: Date }>>("SELECT clock_timestamp() + interval '30 minutes' AS \"expiresAt\"");
  await persistAuthSession(drizzleDb, {
    userId,
    expectedCredentialVersion: 0,
    tokenHash,
    expiresAt: requiredAt(rows, 0).expiresAt,
  });
}

test("successful login and explicit logout are recorded against the same session", integrationOptions, async () => {
  await withUser(async (db, userId) => {
    const tokenHash = randomBytes(32).toString("hex");
    await persistTestSession(db, userId, tokenHash);
    const session = await db.authSession.findUniqueOrThrow({ where: { tokenHash } });
    await attachSessionArtifacts(db, userId, session.id);
    const loginAudit = await db.authAuditEvent.findFirstOrThrow({
      where: { userId, sessionId: session.id, eventType: "LOGIN_SUCCESS", result: "SUCCESS" },
    });
    assert.equal(loginAudit.sessionId, session.id);

    assert.equal(await revokeAuthSession(drizzleDb, tokenHash, "LOGOUT"), true);
    const logoutAudit = await db.authAuditEvent.findFirstOrThrow({
      where: { userId, sessionId: session.id, eventType: "LOGOUT", result: "SUCCESS" },
    });
    assert.equal(logoutAudit.sessionId, session.id);
    assert.deepEqual(logoutAudit.metadata, { enrollmentChallengesRevoked: 1, channelsRevoked: 1, challengesRevoked: 1 });
    assert.equal((await db.deviceEnrollmentChallenge.findFirstOrThrow({ where: { userId, sessionId: session.id } })).status, "REVOKED");
    assert.ok((await db.authSession.findUniqueOrThrow({ where: { id: session.id } })).revokedAt);
    assert.equal(await revokeAuthSession(drizzleDb, tokenHash, "LOGOUT"), false);
    assert.equal(await db.authAuditEvent.count({ where: { userId, sessionId: session.id, eventType: "LOGOUT" } }), 1);
  });
});

test("login session creation rolls back when success audit persistence fails", integrationOptions, async () => {
  await withUser(async (db, userId) => {
    const tokenHash = randomBytes(32).toString("hex");
    let removeTrigger: (() => Promise<void>) | undefined;
    try {
      removeTrigger = await installFailureTrigger(db, userId, "LOGIN_SUCCESS");
      await assert.rejects(persistTestSession(db, userId, tokenHash), (error: unknown) => hasNestedErrorMessage(error, "injected login audit persistence failure"));
      assert.equal(await db.authSession.count({ where: { userId } }), 0);
      assert.equal(await db.authAuditEvent.count({ where: { userId, eventType: "LOGIN_SUCCESS" } }), 0);
    } finally {
      await removeTrigger?.();
    }
  });
});


test("logout rolls back session revocation when logout audit persistence fails", integrationOptions, async () => {
  await withUser(async (db, userId) => {
    const tokenHash = randomBytes(32).toString("hex");
    await persistTestSession(db, userId, tokenHash);
    const session = await db.authSession.findUniqueOrThrow({ where: { tokenHash } });
    await attachSessionArtifacts(db, userId, session.id);
    let removeTrigger: (() => Promise<void>) | undefined;
    try {
      removeTrigger = await installFailureTrigger(db, userId, "LOGOUT");
      await assert.rejects(revokeAuthSession(drizzleDb, tokenHash, "LOGOUT"), (error: unknown) => hasNestedErrorMessage(error, "injected login audit persistence failure"));
      const unchanged = await db.authSession.findUniqueOrThrow({ where: { id: session.id } });
      assert.equal(unchanged.revokedAt, null);
      assert.equal((await db.secureChannel.findFirstOrThrow({ where: { sessionId: session.id } })).status, "ACTIVE");
      assert.equal((await db.recoveryChallenge.findFirstOrThrow({ where: { sessionId: session.id } })).status, "PENDING");
      assert.equal((await db.deviceEnrollmentChallenge.findFirstOrThrow({ where: { sessionId: session.id } })).status, "PENDING");
      assert.equal(await db.authAuditEvent.count({ where: { userId, sessionId: session.id, eventType: "LOGOUT" } }), 0);
    } finally {
      await removeTrigger?.();
    }
  });
});



function hasNestedErrorMessage(error: unknown, expected: string): boolean {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current.message.includes(expected)) return true;
    current = (current as Error & { cause?: unknown }).cause;
  }
  return false;
}

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
