import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { sql, eq, and } from "drizzle-orm";
import { db as drizzleDb } from "../lib/db/client";
import { authAuditEvent, authSession, passwordResetToken, user, userCredential } from "../lib/db/schema";
import { consumePasswordResetToken } from "../lib/security/password-reset-consumption";
import { changeLegacyPassword } from "../lib/security/password-change";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

async function withLegacyCredential(run: (userId: string) => Promise<void>) {
  if (!databaseUrl) return;
  const userId = randomUUID();
  try {
    await createUserWithCredential(drizzleDb, {
      id: userId, email: userId + "@password-audit-test.invalid", passwordHash: "old-password-hash",
    }, { authScheme: "LEGACY_SCRYPT", credentialVersion: 4 });
    await run(userId);
  } finally {
    await deleteUserFixtures(drizzleDb, userId);
  }
}

async function createActiveSession(userId: string) {
  const tokenHash = randomBytes(32).toString("hex");
  const rows = await drizzleDb.insert(authSession).values({
    id: randomUUID(), userId, tokenHash,
    expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
  }).returning({ id: authSession.id });
  return requiredAt(rows, 0);
}

async function installAuditFailureTrigger(userId: string, eventType: string) {
  const suffix = randomUUID().replace(/-/g, "");
  const functionName = "test_password_audit_abort_" + suffix;
  const triggerName = "test_password_audit_abort_trigger_" + suffix;
  const functionSql =
    `CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$ ` +
    `BEGIN IF NEW."userId" = '${userId}'::uuid AND NEW."eventType" = '${eventType}' ` +
    "THEN RAISE EXCEPTION 'injected password audit persistence failure'; END IF; " +
    "RETURN NEW; END; $$";
  await drizzleDb.execute(sql.raw(functionSql));
  try {
    await drizzleDb.execute(sql.raw(
      `CREATE TRIGGER "${triggerName}" BEFORE INSERT ON "AuthAuditEvent" FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`,
    ));
  } catch (error) {
    await drizzleDb.execute(sql.raw(`DROP FUNCTION IF EXISTS "${functionName}"()`));
    throw error;
  }
  return async () => {
    try {
      await drizzleDb.execute(sql.raw(`DROP TRIGGER IF EXISTS "${triggerName}" ON "AuthAuditEvent"`));
    } finally {
      await drizzleDb.execute(sql.raw(`DROP FUNCTION IF EXISTS "${functionName}"()`));
    }
  };
}

test("password change writes a success audit event in the credential transaction", integrationOptions, async () => {
  await withLegacyCredential(async (userId) => {
    const session = await createActiveSession(userId);
    const version = await changeLegacyPassword(drizzleDb, {
      userId, expectedPasswordHash: "old-password-hash", nextPasswordHash: "new-password-hash",
    });
    assert.equal(version, 5);
    const [userRow, audit, activeSession] = await Promise.all([
      drizzleDb.select().from(user).where(eq(user.id, userId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "PASSWORD_CHANGED"),
        eq(authAuditEvent.result, "SUCCESS"),
      )).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(authSession).where(eq(authSession.id, session.id)).then((rows) => requiredAt(rows, 0)),
    ]);
    assert.equal(userRow.passwordHash, "new-password-hash");
    assert.deepEqual(audit.metadata, { credentialVersion: 5, sessionsRevoked: 1 });
    assert.ok(activeSession.revokedAt);
  });
});

test("password change rolls back credential mutation when audit persistence fails", integrationOptions, async () => {
  await withLegacyCredential(async (userId) => {
    const session = await createActiveSession(userId);
    let removeTrigger: (() => Promise<void>) | undefined;
    try {
      removeTrigger = await installAuditFailureTrigger(userId, "PASSWORD_CHANGED");
      await assert.rejects(changeLegacyPassword(drizzleDb, {
        userId, expectedPasswordHash: "old-password-hash", nextPasswordHash: "must-rollback",
      }), (error: unknown) => hasNestedErrorMessage(error, "injected password audit persistence failure"));
      const [userRow, credential, audits, activeSession] = await Promise.all([
        drizzleDb.select().from(user).where(eq(user.id, userId)).then((rows) => requiredAt(rows, 0)),
        drizzleDb.select().from(userCredential).where(eq(userCredential.userId, userId)).then((rows) => requiredAt(rows, 0)),
        drizzleDb.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
          eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "PASSWORD_CHANGED"),
        )),
        drizzleDb.select().from(authSession).where(eq(authSession.id, session.id)).then((rows) => requiredAt(rows, 0)),
      ]);
      assert.equal(userRow.passwordHash, "old-password-hash");
      assert.equal(credential.credentialVersion, 4);
      assert.equal(activeSession.revokedAt, null);
      assert.equal(audits.length, 0);
    } finally { await removeTrigger?.(); }
  });
});

test("password reset writes a success audit event and increments the credential version", integrationOptions, async () => {
  await withLegacyCredential(async (userId) => {
    const session = await createActiveSession(userId);
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const tokenId = randomUUID();
    await drizzleDb.insert(passwordResetToken).values({
      id: tokenId, userId, tokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
    });
    const result = await consumePasswordResetToken(drizzleDb, {
      tokenId, tokenHash, userId, passwordHash: "reset-password-hash",
    });
    assert.equal(result, "APPLIED");
    const [userRow, credential, remaining, audit, activeSession] = await Promise.all([
      drizzleDb.select().from(user).where(eq(user.id, userId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(userCredential).where(eq(userCredential.userId, userId)).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select({ id: passwordResetToken.id }).from(passwordResetToken).where(eq(passwordResetToken.userId, userId)),
      drizzleDb.select().from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "PASSWORD_RESET_COMPLETED"),
        eq(authAuditEvent.result, "SUCCESS"),
      )).then((rows) => requiredAt(rows, 0)),
      drizzleDb.select().from(authSession).where(eq(authSession.id, session.id)).then((rows) => requiredAt(rows, 0)),
    ]);
    assert.equal(userRow.passwordHash, "reset-password-hash");
    assert.equal(credential.credentialVersion, 5);
    assert.equal(remaining.length, 0);
    assert.deepEqual(audit.metadata, { credentialVersion: 5, sessionsRevoked: 1 });
    assert.ok(activeSession.revokedAt);
  });
});

test("password reset rolls back token and credential changes when audit persistence fails", integrationOptions, async () => {
  await withLegacyCredential(async (userId) => {
    const session = await createActiveSession(userId);
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const tokenId = randomUUID();
    await drizzleDb.insert(passwordResetToken).values({
      id: tokenId, userId, tokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
    });
    let removeTrigger: (() => Promise<void>) | undefined;
    try {
      removeTrigger = await installAuditFailureTrigger(userId, "PASSWORD_RESET_COMPLETED");
      await assert.rejects(consumePasswordResetToken(drizzleDb, {
        tokenId, tokenHash, userId, passwordHash: "must-rollback",
      }), (error: unknown) => hasNestedErrorMessage(error, "injected password audit persistence failure"));
      const [userRow, credential, remaining, audits, activeSession] = await Promise.all([
        drizzleDb.select().from(user).where(eq(user.id, userId)).then((rows) => requiredAt(rows, 0)),
        drizzleDb.select().from(userCredential).where(eq(userCredential.userId, userId)).then((rows) => requiredAt(rows, 0)),
        drizzleDb.select({ id: passwordResetToken.id }).from(passwordResetToken).where(eq(passwordResetToken.userId, userId)),
        drizzleDb.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
          eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "PASSWORD_RESET_COMPLETED"),
        )),
        drizzleDb.select().from(authSession).where(eq(authSession.id, session.id)).then((rows) => requiredAt(rows, 0)),
      ]);
      assert.equal(userRow.passwordHash, "old-password-hash");
      assert.equal(credential.credentialVersion, 4);
      assert.equal(activeSession.revokedAt, null);
      assert.equal(remaining.length, 1);
      assert.equal(audits.length, 0);
    } finally { await removeTrigger?.(); }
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
