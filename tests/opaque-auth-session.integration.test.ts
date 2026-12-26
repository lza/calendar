import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { test } from "node:test";
import { db } from "../lib/db/client";
import { authAuditEvent, authSession, userCredential } from "../lib/db/schema";
import { persistOpaqueAuthSession } from "../lib/session";
import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;

async function databaseExpiry(offsetMs: number): Promise<Date> {
  const result = await db.execute(sql`
    SELECT clock_timestamp() + (${offsetMs} * INTERVAL '1 millisecond') AS "expiresAt"
  `);
  const row = result.rows[0] as { expiresAt: Date | string } | undefined;
  assert.ok(row);
  const expiresAt = row.expiresAt instanceof Date ? row.expiresAt : new Date(row.expiresAt);
  assert.ok(Number.isFinite(expiresAt.getTime()));
  return expiresAt;
}

test("OPAQUE session persistence requires the exact current credential version", {
  skip: !databaseUrl,
  timeout: 30_000,
}, async () => {
  if (!databaseUrl) return;
  const userId = randomUUID();
  const email = `${userId}@opaque-session-test.invalid`;
  try {
    await createUserWithCredential(undefined, { id: userId, email }, {
      authScheme: "OPAQUE", opaqueRecord: Buffer.from("opaque-integration-test-record"),
      opaqueKeyId: "opaque-ristretto255-v1", credentialVersion: 7,
    });

    const validTokenHash = randomBytes(32).toString("hex");
    const expiresAt = await databaseExpiry(60_000);
    await persistOpaqueAuthSession(db, { userId, expectedCredentialVersion: 7, tokenHash: validTokenHash, expiresAt });

    const [persisted] = await db.select({
      userId: authSession.userId, credentialVersion: authSession.credentialVersion, revokedAt: authSession.revokedAt,
    }).from(authSession).where(eq(authSession.tokenHash, validTokenHash)).limit(1);
    assert.ok(persisted);
    assert.equal(persisted.userId, userId);
    assert.equal(persisted.credentialVersion, 7);
    assert.equal(persisted.revokedAt, null);
    const [successAudit] = await db.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "LOGIN_SUCCESS"), eq(authAuditEvent.result, "SUCCESS"),
    )).limit(1);
    assert.ok(successAudit?.sessionId);
    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(and(
      eq(authSession.id, successAudit.sessionId), eq(authSession.tokenHash, validTokenHash),
    ))).length, 1);

    const staleTokenHash = randomBytes(32).toString("hex");
    await assert.rejects(
      () => persistOpaqueAuthSession(db, { userId, expectedCredentialVersion: 6, tokenHash: staleTokenHash, expiresAt }),
      (error: unknown) => error instanceof Error && error.message === "OPAQUE_CREDENTIAL_CHANGED",
    );
    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(eq(authSession.tokenHash, staleTokenHash))).length, 0);

    await db.update(userCredential).set({
      credentialVersion: sql`${userCredential.credentialVersion} + 1`,
      updatedAt: new Date(),
    }).where(eq(userCredential.userId, userId));
    const outdatedTokenHash = randomBytes(32).toString("hex");
    await assert.rejects(
      () => persistOpaqueAuthSession(db, { userId, expectedCredentialVersion: 7, tokenHash: outdatedTokenHash, expiresAt }),
      (error: unknown) => error instanceof Error && error.message === "OPAQUE_CREDENTIAL_CHANGED",
    );
    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(eq(authSession.tokenHash, outdatedTokenHash))).length, 0);

    const expiredTokenHash = randomBytes(32).toString("hex");
    const expiredAt = await databaseExpiry(-60_000);
    await assert.rejects(
      () => persistOpaqueAuthSession(db, {
        userId, expectedCredentialVersion: 8, tokenHash: expiredTokenHash, expiresAt: expiredAt,
      }),
      (error: unknown) => error instanceof Error && error.message === "OPAQUE_SESSION_EXPIRY_INVALID",
    );
    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(eq(authSession.tokenHash, expiredTokenHash))).length, 0);

    await db.update(userCredential).set({ opaqueRecord: null, opaqueKeyId: null })
      .where(eq(userCredential.userId, userId));
    const missingRecordTokenHash = randomBytes(32).toString("hex");
    const missingRecordExpiresAt = await databaseExpiry(60_000);
    await assert.rejects(
      () => persistOpaqueAuthSession(db, {
        userId, expectedCredentialVersion: 8, tokenHash: missingRecordTokenHash, expiresAt: missingRecordExpiresAt,
      }),
      (error: unknown) => error instanceof Error && error.message === "OPAQUE_CREDENTIAL_CHANGED",
    );
    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(eq(authSession.tokenHash, missingRecordTokenHash))).length, 0);
  } finally {
    await deleteUserFixtures(undefined, userId);
  }
});

test("OPAQUE session creation rolls back when LOGIN_SUCCESS audit persistence fails", {
  skip: !databaseUrl,
  timeout: 30_000,
}, async () => {
  if (!databaseUrl) return;
  const userId = randomUUID();
  const email = `${userId}@opaque-session-audit-test.invalid`;
  const tokenHash = randomBytes(32).toString("hex");
  let removeTrigger: (() => Promise<void>) | undefined;
  try {
    await createUserWithCredential(undefined, { id: userId, email }, {
      authScheme: "OPAQUE", opaqueRecord: Buffer.from("opaque-audit-failure-test-record"),
      opaqueKeyId: "opaque-ristretto255-v1", credentialVersion: 3,
    });

    const suffix = randomUUID().replace(/-/g, "");
    const functionName = "test_opaque_login_audit_abort_" + suffix;
    const triggerName = "test_opaque_login_audit_abort_trigger_" + suffix;
    await db.execute(sql.raw(
      "CREATE FUNCTION \"" + functionName + "\"() RETURNS trigger LANGUAGE plpgsql AS $$ " +
      "BEGIN IF NEW.\"userId\" = '" + userId + "'::uuid AND NEW.\"eventType\" = 'LOGIN_SUCCESS' " +
      "THEN RAISE EXCEPTION 'injected OPAQUE login audit persistence failure'; END IF; " +
      "RETURN NEW; END; $$",
    ));
    try {
      await db.execute(sql.raw(
        "CREATE TRIGGER \"" + triggerName + "\" BEFORE INSERT ON \"AuthAuditEvent\" " +
        "FOR EACH ROW EXECUTE FUNCTION \"" + functionName + "\"()",
      ));
    } catch (error) {
      await db.execute(sql.raw("DROP FUNCTION IF EXISTS \"" + functionName + "\"()"));
      throw error;
    }
    removeTrigger = async () => {
      try { await db.execute(sql.raw("DROP TRIGGER IF EXISTS \"" + triggerName + "\" ON \"AuthAuditEvent\"")); }
      finally { await db.execute(sql.raw("DROP FUNCTION IF EXISTS \"" + functionName + "\"()")); }
    };

    await assert.rejects(
      persistOpaqueAuthSession(db, {
        userId, expectedCredentialVersion: 3, tokenHash, expiresAt: await databaseExpiry(60_000),
      }),
      (error: unknown) => hasNestedErrorMessage(error, "injected OPAQUE login audit persistence failure"),
    );

    assert.equal((await db.select({ id: authSession.id }).from(authSession).where(and(
      eq(authSession.userId, userId), eq(authSession.tokenHash, tokenHash),
    ))).length, 0);
    assert.equal((await db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "LOGIN_SUCCESS"),
    ))).length, 0);
  } finally {
    try { await removeTrigger?.(); }
    finally { await deleteUserFixtures(undefined, userId); }
  }
});

function hasNestedErrorMessage(error: unknown, expected: string): boolean {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current.message.includes(expected)) return true;
    current = (current as Error & { cause?: unknown }).cause;
  }
  return false;
}
