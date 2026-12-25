import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { db as drizzleDb } from "../lib/db/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { consumePasswordResetToken } from "../lib/security/password-reset-consumption";
import { changeLegacyPassword } from "../lib/security/password-change";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

async function withLegacyCredential(run: (db: PrismaClient, userId: string) => Promise<void>) {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  try {
    await createUserWithCredential(db, {
      id: userId, email: userId + "@password-audit-test.invalid", passwordHash: "old-password-hash",
    }, { authScheme: "LEGACY_SCRYPT", credentialVersion: 4 });
    await run(db, userId);
  } finally {
    try { await deleteUserFixtures(db, userId); }
    finally { await db.$disconnect(); }
  }
}

async function createActiveSession(db: PrismaClient, userId: string) {
  const tokenHash = randomBytes(32).toString("hex");
  const rows = await db.$queryRaw<Array<{ expiresAt: Date }>>`
    SELECT clock_timestamp() + interval '30 minutes' AS "expiresAt"
  `;
  return db.authSession.create({
    data: { userId, tokenHash, expiresAt: requiredAt(rows, 0).expiresAt },
    select: { id: true },
  });
}

async function installAuditFailureTrigger(db: PrismaClient, userId: string, eventType: string) {
  const suffix = randomUUID().replace(/-/g, "");
  const functionName = "test_password_audit_abort_" + suffix;
  const triggerName = "test_password_audit_abort_trigger_" + suffix;
  const condition = "NEW.\"userId\" = '" + userId + "'::uuid AND NEW.\"eventType\" = '" + eventType + "'";
  await db.$executeRawUnsafe(
    "CREATE FUNCTION \"" + functionName + "\"() RETURNS trigger LANGUAGE plpgsql AS $$ " +
    "BEGIN IF " + condition + " THEN RAISE EXCEPTION 'injected password audit persistence failure'; END IF; " +
    "RETURN NEW; END; $$",
  );
  try {
    await db.$executeRawUnsafe(
      "CREATE TRIGGER \"" + triggerName + "\" BEFORE INSERT ON \"AuthAuditEvent\" FOR EACH ROW EXECUTE FUNCTION \"" + functionName + "\"()",
    );
  } catch (error) {
    await db.$executeRawUnsafe("DROP FUNCTION IF EXISTS \"" + functionName + "\"()");
    throw error;
  }
  return async () => {
    try { await db.$executeRawUnsafe("DROP TRIGGER IF EXISTS \"" + triggerName + "\" ON \"AuthAuditEvent\""); }
    finally { await db.$executeRawUnsafe("DROP FUNCTION IF EXISTS \"" + functionName + "\"()"); }
  };
}

test("password change writes a success audit event in the credential transaction", integrationOptions, async () => {
  await withLegacyCredential(async (db, userId) => {
    const session = await createActiveSession(db, userId);
    const version = await changeLegacyPassword(drizzleDb, {
      userId, expectedPasswordHash: "old-password-hash", nextPasswordHash: "new-password-hash",
    });
    assert.equal(version, 5);
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: userId } })).passwordHash, "new-password-hash");
    const audit = await db.authAuditEvent.findFirstOrThrow({
      where: { userId, eventType: "PASSWORD_CHANGED", result: "SUCCESS" },
    });
    assert.deepEqual(audit.metadata, { credentialVersion: 5, sessionsRevoked: 1 });
    assert.ok((await db.authSession.findUniqueOrThrow({ where: { id: session.id } })).revokedAt);
  });
});

test("password change rolls back credential mutation when audit persistence fails", integrationOptions, async () => {
  await withLegacyCredential(async (db, userId) => {
    const session = await createActiveSession(db, userId);
    let removeTrigger: (() => Promise<void>) | undefined;
    try {
      removeTrigger = await installAuditFailureTrigger(db, userId, "PASSWORD_CHANGED");
      await assert.rejects(changeLegacyPassword(drizzleDb, {
        userId, expectedPasswordHash: "old-password-hash", nextPasswordHash: "must-rollback",
      }), (error: unknown) => hasNestedErrorMessage(error, "injected password audit persistence failure"));
      const [user, credential, audits] = await Promise.all([
        db.user.findUniqueOrThrow({ where: { id: userId } }),
        db.userCredential.findUniqueOrThrow({ where: { userId } }),
        db.authAuditEvent.count({ where: { userId, eventType: "PASSWORD_CHANGED" } }),
      ]);
      assert.equal(user.passwordHash, "old-password-hash");
      assert.equal(credential.credentialVersion, 4);
      assert.equal((await db.authSession.findUniqueOrThrow({ where: { id: session.id } })).revokedAt, null);
      assert.equal(audits, 0);
    } finally { await removeTrigger?.(); }
  });
});

test("password reset writes a success audit event and increments the credential version", integrationOptions, async () => {
  await withLegacyCredential(async (db, userId) => {
    const session = await createActiveSession(db, userId);
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const expiryRows = await db.$queryRawUnsafe<Array<{ expiresAt: Date }>>("SELECT clock_timestamp() + interval '30 minutes' AS \"expiresAt\"");
    const token = await db.passwordResetToken.create({
      data: { userId, tokenHash, expiresAt: requiredAt(expiryRows, 0).expiresAt },
    });
    const result = await consumePasswordResetToken(drizzleDb, {
      tokenId: token.id, tokenHash, userId, passwordHash: "reset-password-hash",
    });
    assert.equal(result, "APPLIED");
    const [user, credential, remaining, audit] = await Promise.all([
      db.user.findUniqueOrThrow({ where: { id: userId } }),
      db.userCredential.findUniqueOrThrow({ where: { userId } }),
      db.passwordResetToken.count({ where: { userId } }),
      db.authAuditEvent.findFirstOrThrow({ where: { userId, eventType: "PASSWORD_RESET_COMPLETED", result: "SUCCESS" } }),
    ]);
    assert.equal(user.passwordHash, "reset-password-hash");
    assert.equal(credential.credentialVersion, 5);
    assert.equal(remaining, 0);
    assert.deepEqual(audit.metadata, { credentialVersion: 5, sessionsRevoked: 1 });
    assert.ok((await db.authSession.findUniqueOrThrow({ where: { id: session.id } })).revokedAt);
  });
});

test("password reset rolls back token and credential changes when audit persistence fails", integrationOptions, async () => {
  await withLegacyCredential(async (db, userId) => {
    const session = await createActiveSession(db, userId);
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const expiryRows = await db.$queryRawUnsafe<Array<{ expiresAt: Date }>>("SELECT clock_timestamp() + interval '30 minutes' AS \"expiresAt\"");
    const token = await db.passwordResetToken.create({
      data: { userId, tokenHash, expiresAt: requiredAt(expiryRows, 0).expiresAt },
    });
    let removeTrigger: (() => Promise<void>) | undefined;
    try {
      removeTrigger = await installAuditFailureTrigger(db, userId, "PASSWORD_RESET_COMPLETED");
      await assert.rejects(consumePasswordResetToken(drizzleDb, {
        tokenId: token.id, tokenHash, userId, passwordHash: "must-rollback",
      }), (error: unknown) => hasNestedErrorMessage(error, "injected password audit persistence failure"));
      const [user, credential, remaining, audits] = await Promise.all([
        db.user.findUniqueOrThrow({ where: { id: userId } }),
        db.userCredential.findUniqueOrThrow({ where: { userId } }),
        db.passwordResetToken.count({ where: { userId } }),
        db.authAuditEvent.count({ where: { userId, eventType: "PASSWORD_RESET_COMPLETED" } }),
      ]);
      assert.equal(user.passwordHash, "old-password-hash");
      assert.equal(credential.credentialVersion, 4);
      assert.equal((await db.authSession.findUniqueOrThrow({ where: { id: session.id } })).revokedAt, null);
      assert.equal(remaining, 1);
      assert.equal(audits, 0);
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
