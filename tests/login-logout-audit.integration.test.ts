import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { test } from "node:test";
import { db } from "../lib/db/client";
import {
  authAuditEvent, authDevice, authSession, deviceEnrollmentChallenge,
  recoveryChallenge, secureChannel, user,
} from "../lib/db/schema";
import { persistAuthSession } from "../lib/session";
import { revokeAuthSession } from "../lib/security/auth-persistence";
import { deleteUserFixtures } from "./helpers/delete-user-fixtures";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

async function withUser(run: (userId: string) => Promise<void>) {
  if (!databaseUrl) return;
  const userId = randomUUID();
  try {
    await db.insert(user).values({ id: userId, email: userId + "@login-audit-test.invalid", updatedAt: new Date() });
    await run(userId);
  } finally {
    await deleteUserFixtures(undefined, userId);
  }
}

async function installFailureTrigger(userId: string, eventType: "LOGIN_SUCCESS" | "LOGOUT") {
  const suffix = randomUUID().replace(/-/g, "");
  const fn = "test_login_audit_abort_" + suffix;
  const trigger = "test_login_audit_abort_trigger_" + suffix;
  const condition = "NEW.\\"userId\\" = '" + userId + "'::uuid AND NEW.\\"eventType\\" = '" + eventType + "'";
  await db.execute(sql.raw(
    "CREATE FUNCTION \\"" + fn + "\\"() RETURNS trigger LANGUAGE plpgsql AS $$ " +
    "BEGIN IF " + condition + " THEN RAISE EXCEPTION 'injected login audit persistence failure'; END IF; " +
    "RETURN NEW; END; $$",
  ));
  try {
    await db.execute(sql.raw(
      "CREATE TRIGGER \\"" + trigger + "\\" BEFORE INSERT ON \\"AuthAuditEvent\\" FOR EACH ROW EXECUTE FUNCTION \\"" + fn + "\\"()",
    ));
  } catch (error) {
    await db.execute(sql.raw("DROP FUNCTION IF EXISTS \\"" + fn + "\\"()"));
    throw error;
  }
  return async () => {
    try { await db.execute(sql.raw("DROP TRIGGER IF EXISTS \\"" + trigger + "\\" ON \\"AuthAuditEvent\\"")); }
    finally { await db.execute(sql.raw("DROP FUNCTION IF EXISTS \\"" + fn + "\\"()")); }
  };
}

async function attachSessionArtifacts(userId: string, sessionId: string) {
  const deviceId = randomUUID();
  await db.insert(authDevice).values({
    id: deviceId, userId, publicKeySpki: randomBytes(91), status: "ACTIVE",
  });
  await db.update(authSession).set({ deviceId, deviceOwnerId: userId })
    .where(eq(authSession.id, sessionId));
  const expiryResult = await db.execute(sql`SELECT clock_timestamp() + interval '30 minutes' AS "expiresAt"`);
  const expiryRow = expiryResult.rows[0] as { expiresAt: Date | string } | undefined;
  assert.ok(expiryRow);
  const expiresAt = expiryRow.expiresAt instanceof Date ? expiryRow.expiresAt : new Date(expiryRow.expiresAt);
  await db.insert(secureChannel).values({
    id: randomUUID(), userId, sessionId, deviceId, keyVersion: "test-v1",
    wrappedTrafficKeys: randomBytes(64), noncePrefixClient: randomBytes(4),
    noncePrefixServer: randomBytes(4), expiresAt,
  });
  await db.insert(recoveryChallenge).values({
    id: randomUUID(), userId, sessionId, deviceId,
    nonceHash: randomBytes(32).toString("hex"), expiresAt,
  });
  await db.insert(deviceEnrollmentChallenge).values({
    id: randomUUID(), userId, sessionId, credentialVersion: 0,
    nonceHash: randomBytes(32).toString("hex"), origin: "https://calendar.example.test", expiresAt,
  });
}

async function persistTestSession(userId: string, tokenHash: string) {
  const result = await db.execute(sql`SELECT clock_timestamp() + interval '30 minutes' AS "expiresAt"`);
  const row = result.rows[0] as { expiresAt: Date | string } | undefined;
  assert.ok(row);
  const expiresAt = row.expiresAt instanceof Date ? row.expiresAt : new Date(row.expiresAt);
  await persistAuthSession(db, { userId, expectedCredentialVersion: 0, tokenHash, expiresAt });
}

test("successful login and explicit logout are recorded against the same session", integrationOptions, async () => {
  await withUser(async (userId) => {
    const tokenHash = randomBytes(32).toString("hex");
    await persistTestSession(userId, tokenHash);
    const [session] = await db.select().from(authSession).where(eq(authSession.tokenHash, tokenHash)).limit(1);
    assert.ok(session);
    await attachSessionArtifacts(userId, session.id);
    const [loginAudit] = await db.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, userId), eq(authAuditEvent.sessionId, session.id),
      eq(authAuditEvent.eventType, "LOGIN_SUCCESS"), eq(authAuditEvent.result, "SUCCESS"),
    )).limit(1);
    assert.ok(loginAudit);
    assert.equal(loginAudit.sessionId, session.id);

    assert.equal(await revokeAuthSession(db, tokenHash, "LOGOUT"), true);
    const [logoutAudit] = await db.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, userId), eq(authAuditEvent.sessionId, session.id),
      eq(authAuditEvent.eventType, "LOGOUT"), eq(authAuditEvent.result, "SUCCESS"),
    )).limit(1);
    assert.ok(logoutAudit);
    assert.equal(logoutAudit.sessionId, session.id);
    assert.deepEqual(logoutAudit.metadata, { enrollmentChallengesRevoked: 1, channelsRevoked: 1, challengesRevoked: 1 });
    const [enrollment] = await db.select().from(deviceEnrollmentChallenge)
      .where(and(eq(deviceEnrollmentChallenge.userId, userId), eq(deviceEnrollmentChallenge.sessionId, session.id))).limit(1);
    assert.equal(enrollment?.status, "REVOKED");
    const [revokedSession] = await db.select().from(authSession).where(eq(authSession.id, session.id)).limit(1);
    assert.ok(revokedSession?.revokedAt);
    assert.equal(await revokeAuthSession(db, tokenHash, "LOGOUT"), false);
    const logoutRows = await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, userId), eq(authAuditEvent.sessionId, session.id), eq(authAuditEvent.eventType, "LOGOUT"),
    ));
    assert.equal(logoutRows.length, 1);
  });
});

test("login session creation rolls back when success audit persistence fails", integrationOptions, async () => {
  await withUser(async (userId) => {
    const tokenHash = randomBytes(32).toString("hex");
    let removeTrigger: (() => Promise<void>) | undefined;
    try {
      removeTrigger = await installFailureTrigger(userId, "LOGIN_SUCCESS");
      await assert.rejects(persistTestSession(userId, tokenHash), (error: unknown) => hasNestedErrorMessage(error, "injected login audit persistence failure"));
      assert.equal((await db.select({ id: authSession.id }).from(authSession).where(eq(authSession.userId, userId))).length, 0);
      assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "LOGIN_SUCCESS"),
      ))).length, 0);
    } finally {
      await removeTrigger?.();
    }
  });
});

test("logout rolls back session revocation when logout audit persistence fails", integrationOptions, async () => {
  await withUser(async (userId) => {
    const tokenHash = randomBytes(32).toString("hex");
    await persistTestSession(userId, tokenHash);
    const [session] = await db.select().from(authSession).where(eq(authSession.tokenHash, tokenHash)).limit(1);
    assert.ok(session);
    await attachSessionArtifacts(userId, session.id);
    let removeTrigger: (() => Promise<void>) | undefined;
    try {
      removeTrigger = await installFailureTrigger(userId, "LOGOUT");
      await assert.rejects(revokeAuthSession(db, tokenHash, "LOGOUT"), (error: unknown) => hasNestedErrorMessage(error, "injected login audit persistence failure"));
      const [unchanged] = await db.select().from(authSession).where(eq(authSession.id, session.id)).limit(1);
      assert.equal(unchanged?.revokedAt, null);
      const [channel] = await db.select().from(secureChannel).where(eq(secureChannel.sessionId, session.id)).limit(1);
      assert.equal(channel?.status, "ACTIVE");
      const [recovery] = await db.select().from(recoveryChallenge).where(eq(recoveryChallenge.sessionId, session.id)).limit(1);
      assert.equal(recovery?.status, "PENDING");
      const [enrollment] = await db.select().from(deviceEnrollmentChallenge).where(eq(deviceEnrollmentChallenge.sessionId, session.id)).limit(1);
      assert.equal(enrollment?.status, "PENDING");
      assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, userId), eq(authAuditEvent.sessionId, session.id), eq(authAuditEvent.eventType, "LOGOUT"),
      ))).length, 0);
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
