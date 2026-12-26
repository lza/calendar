import { createUserWithCredentialInTransaction } from "./helpers/delete-user-fixtures";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { sql, eq, and } from "drizzle-orm";
import { type DatabaseTransaction } from "../lib/db/client";
import { authAuditEvent, authSession, passwordResetToken, user, userCredential } from "../lib/db/schema";
import { consumePasswordResetToken } from "../lib/security/password-reset-consumption";
import { changeLegacyPassword } from "../lib/security/password-change";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

async function withLegacyCredential(run: (tx: DatabaseTransaction, userId: string) => Promise<void>) {
  if (!databaseUrl) return;
  await withRollbackTransaction(async (tx) => {
    const userId = randomUUID();
    await createUserWithCredentialInTransaction(tx, {
      id: userId,
      email: userId + "@password-audit-test.invalid",
      passwordHash: "old-password-hash",
    }, {
      authScheme: "LEGACY_SCRYPT",
      credentialVersion: 4,
    });
    await run(tx, userId);
  });
}

async function createActiveSession(tx: DatabaseTransaction, userId: string) {
  const tokenHash = randomBytes(32).toString("hex");
  const rows = await tx.insert(authSession).values({
    id: randomUUID(), userId, tokenHash,
    expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
  }).returning({ id: authSession.id });
  return requiredAt(rows, 0);
}

async function installAuditFailureTrigger(tx: DatabaseTransaction, userId: string, eventType: string) {
  const suffix = randomUUID().replace(/-/g, "");
  const functionName = "test_password_audit_abort_" + suffix;
  const triggerName = "test_password_audit_abort_trigger_" + suffix;
  await tx.execute(sql.raw(`
    CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW."userId" = '${userId}'::uuid AND NEW."eventType" = '${eventType}' THEN
        RAISE EXCEPTION 'injected password audit persistence failure';
      END IF;
      RETURN NEW;
    END;
    $$`));
  await tx.execute(sql.raw(`
    CREATE TRIGGER "${triggerName}" BEFORE INSERT ON "AuthAuditEvent"
    FOR EACH ROW EXECUTE FUNCTION "${functionName}"()
  `));
}

test("password change writes a success audit event in the credential transaction", integrationOptions, async () => {
  await withLegacyCredential(async (tx, userId) => {
    const session = await createActiveSession(tx, userId);
    const version = await changeLegacyPassword(tx, {
      userId, expectedPasswordHash: "old-password-hash", nextPasswordHash: "new-password-hash",
    });
    assert.equal(version, 5);
    const [userRow, audit, activeSession] = await Promise.all([
      tx.select().from(user).where(eq(user.id, userId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "PASSWORD_CHANGED"),
        eq(authAuditEvent.result, "SUCCESS"),
      )).then((rows) => requiredAt(rows, 0)),
      tx.select().from(authSession).where(eq(authSession.id, session.id)).then((rows) => requiredAt(rows, 0)),
    ]);
    assert.equal(userRow.passwordHash, "new-password-hash");
    assert.deepEqual(audit.metadata, { credentialVersion: 5, sessionsRevoked: 1 });
    assert.ok(activeSession.revokedAt);
  });
});

test("password change rolls back credential mutation when audit persistence fails", integrationOptions, async () => {
  await withLegacyCredential(async (tx, userId) => {
    const session = await createActiveSession(tx, userId);
    await installAuditFailureTrigger(tx, userId, "PASSWORD_CHANGED");
    await assert.rejects(changeLegacyPassword(tx, {
      userId, expectedPasswordHash: "old-password-hash", nextPasswordHash: "must-rollback",
    }), (error: unknown) => hasNestedErrorMessage(error, "injected password audit persistence failure"));
    const [userRow, credential, audits, activeSession] = await Promise.all([
      tx.select().from(user).where(eq(user.id, userId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(userCredential).where(eq(userCredential.userId, userId)).then((rows) => requiredAt(rows, 0)),
      tx.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "PASSWORD_CHANGED"),
      )),
      tx.select().from(authSession).where(eq(authSession.id, session.id)).then((rows) => requiredAt(rows, 0)),
    ]);
    assert.equal(userRow.passwordHash, "old-password-hash");
    assert.equal(credential.credentialVersion, 4);
    assert.equal(activeSession.revokedAt, null);
    assert.equal(audits.length, 0);
  });
});

test("password reset writes a success audit event and increments the credential version", integrationOptions, async () => {
  await withLegacyCredential(async (tx, userId) => {
    const session = await createActiveSession(tx, userId);
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const tokenId = randomUUID();
    await tx.insert(passwordResetToken).values({
      id: tokenId, userId, tokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
    });
    const result = await consumePasswordResetToken(tx, {
      tokenId, tokenHash, userId, passwordHash: "reset-password-hash",
    });
    assert.equal(result, "APPLIED");
    const [userRow, credential, remaining, audit, activeSession] = await Promise.all([
      tx.select().from(user).where(eq(user.id, userId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(userCredential).where(eq(userCredential.userId, userId)).then((rows) => requiredAt(rows, 0)),
      tx.select({ id: passwordResetToken.id }).from(passwordResetToken).where(eq(passwordResetToken.userId, userId)),
      tx.select().from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "PASSWORD_RESET_COMPLETED"),
        eq(authAuditEvent.result, "SUCCESS"),
      )).then((rows) => requiredAt(rows, 0)),
      tx.select().from(authSession).where(eq(authSession.id, session.id)).then((rows) => requiredAt(rows, 0)),
    ]);
    assert.equal(userRow.passwordHash, "reset-password-hash");
    assert.equal(credential.credentialVersion, 5);
    assert.equal(remaining.length, 0);
    assert.deepEqual(audit.metadata, { credentialVersion: 5, sessionsRevoked: 1 });
    assert.ok(activeSession.revokedAt);
  });
});

test("password reset rolls back token and credential changes when audit persistence fails", integrationOptions, async () => {
  await withLegacyCredential(async (tx, userId) => {
    const session = await createActiveSession(tx, userId);
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const tokenId = randomUUID();
    await tx.insert(passwordResetToken).values({
      id: tokenId, userId, tokenHash,
      expiresAt: sql<Date>`clock_timestamp() + interval '30 minutes'`,
    });
    await installAuditFailureTrigger(tx, userId, "PASSWORD_RESET_COMPLETED");
    await assert.rejects(consumePasswordResetToken(tx, {
      tokenId, tokenHash, userId, passwordHash: "must-rollback",
    }), (error: unknown) => hasNestedErrorMessage(error, "injected password audit persistence failure"));
    const [userRow, credential, remaining, audits, activeSession] = await Promise.all([
      tx.select().from(user).where(eq(user.id, userId)).then((rows) => requiredAt(rows, 0)),
      tx.select().from(userCredential).where(eq(userCredential.userId, userId)).then((rows) => requiredAt(rows, 0)),
      tx.select({ id: passwordResetToken.id }).from(passwordResetToken).where(eq(passwordResetToken.userId, userId)),
      tx.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "PASSWORD_RESET_COMPLETED"),
      )),
      tx.select().from(authSession).where(eq(authSession.id, session.id)).then((rows) => requiredAt(rows, 0)),
    ]);
    assert.equal(userRow.passwordHash, "old-password-hash");
    assert.equal(credential.credentialVersion, 4);
    assert.equal(activeSession.revokedAt, null);
    assert.equal(remaining.length, 1);
    assert.equal(audits.length, 0);
  });
});

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}

function hasNestedErrorMessage(error: unknown, expected: string): boolean {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current.message.includes(expected)) return true;
    current = (current as Error & { cause?: unknown }).cause;
  }
  return false;
}
