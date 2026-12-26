import { createUserWithCredentialInTransaction } from "./helpers/delete-user-fixtures";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { test } from "node:test";
import { type DatabaseTransaction } from "../lib/db/client";
import { authAuditEvent, authSession, userCredential } from "../lib/db/schema";
import { persistOpaqueAuthSession } from "../lib/session";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;

async function databaseExpiry(tx: DatabaseTransaction, offsetMs: number): Promise<Date> {
  const result = await tx.execute(sql`
    SELECT clock_timestamp() + (${offsetMs} * INTERVAL '1 millisecond') AS "expiresAt"
  `);
  const row = result.rows[0] as { expiresAt: Date | string } | undefined;
  assert.ok(row);
  const expiresAt = row.expiresAt instanceof Date ? row.expiresAt : new Date(row.expiresAt);
  assert.ok(Number.isFinite(expiresAt.getTime()));
  return expiresAt;
}

async function withOpaqueUser(run: (tx: DatabaseTransaction, userId: string) => Promise<void>) {
  if (!databaseUrl) return;
  await withRollbackTransaction(async (tx) => {
    const userId = randomUUID();
    await createUserWithCredentialInTransaction(tx, {
      id: userId, email: `${userId}@opaque-session-test.invalid`,
    }, {
      authScheme: "OPAQUE", opaqueRecord: Buffer.from("opaque-integration-test-record"),
      opaqueKeyId: "opaque-ristretto255-v1", credentialVersion: 7,
    });
    await run(tx, userId);
  });
}

test("OPAQUE session persistence requires the exact current credential version", {
  skip: !databaseUrl,
  timeout: 30_000,
}, async () => {
  await withOpaqueUser(async (tx, userId) => {
    const validTokenHash = randomBytes(32).toString("hex");
    const expiresAt = await databaseExpiry(tx, 60_000);
    await persistOpaqueAuthSession(tx, { userId, expectedCredentialVersion: 7, tokenHash: validTokenHash, expiresAt });

    const [persisted] = await tx.select({
      userId: authSession.userId, credentialVersion: authSession.credentialVersion, revokedAt: authSession.revokedAt,
    }).from(authSession).where(eq(authSession.tokenHash, validTokenHash)).limit(1);
    assert.ok(persisted);
    assert.equal(persisted.userId, userId);
    assert.equal(persisted.credentialVersion, 7);
    assert.equal(persisted.revokedAt, null);
    const [successAudit] = await tx.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "LOGIN_SUCCESS"), eq(authAuditEvent.result, "SUCCESS"),
    )).limit(1);
    assert.ok(successAudit?.sessionId);
    assert.equal((await tx.select({ id: authSession.id }).from(authSession).where(and(
      eq(authSession.id, successAudit.sessionId), eq(authSession.tokenHash, validTokenHash),
    ))).length, 1);

    const staleTokenHash = randomBytes(32).toString("hex");
    await assert.rejects(
      () => persistOpaqueAuthSession(tx, { userId, expectedCredentialVersion: 6, tokenHash: staleTokenHash, expiresAt }),
      (error: unknown) => error instanceof Error && error.message === "OPAQUE_CREDENTIAL_CHANGED",
    );
    assert.equal((await tx.select({ id: authSession.id }).from(authSession).where(eq(authSession.tokenHash, staleTokenHash))).length, 0);

    await tx.update(userCredential).set({
      credentialVersion: sql`${userCredential.credentialVersion} + 1`,
      updatedAt: new Date(),
    }).where(eq(userCredential.userId, userId));
    const outdatedTokenHash = randomBytes(32).toString("hex");
    await assert.rejects(
      () => persistOpaqueAuthSession(tx, { userId, expectedCredentialVersion: 7, tokenHash: outdatedTokenHash, expiresAt }),
      (error: unknown) => error instanceof Error && error.message === "OPAQUE_CREDENTIAL_CHANGED",
    );
    assert.equal((await tx.select({ id: authSession.id }).from(authSession).where(eq(authSession.tokenHash, outdatedTokenHash))).length, 0);

    const expiredTokenHash = randomBytes(32).toString("hex");
    const expiredAt = await databaseExpiry(tx, -60_000);
    await assert.rejects(
      () => persistOpaqueAuthSession(tx, {
        userId, expectedCredentialVersion: 8, tokenHash: expiredTokenHash, expiresAt: expiredAt,
      }),
      (error: unknown) => error instanceof Error && error.message === "OPAQUE_SESSION_EXPIRY_INVALID",
    );
    assert.equal((await tx.select({ id: authSession.id }).from(authSession).where(eq(authSession.tokenHash, expiredTokenHash))).length, 0);

    await tx.update(userCredential).set({ opaqueRecord: null, opaqueKeyId: null })
      .where(eq(userCredential.userId, userId));
    const missingRecordTokenHash = randomBytes(32).toString("hex");
    const missingRecordExpiresAt = await databaseExpiry(tx, 60_000);
    await assert.rejects(
      () => persistOpaqueAuthSession(tx, {
        userId, expectedCredentialVersion: 8, tokenHash: missingRecordTokenHash, expiresAt: missingRecordExpiresAt,
      }),
      (error: unknown) => error instanceof Error && error.message === "OPAQUE_CREDENTIAL_CHANGED",
    );
    assert.equal((await tx.select({ id: authSession.id }).from(authSession).where(eq(authSession.tokenHash, missingRecordTokenHash))).length, 0);
  });
});

test("OPAQUE session creation rolls back when LOGIN_SUCCESS audit persistence fails", {
  skip: !databaseUrl,
  timeout: 30_000,
}, async () => {
  await withOpaqueUser(async (tx, userId) => {
    const tokenHash = randomBytes(32).toString("hex");
    const suffix = randomUUID().replace(/-/g, "");
    const functionName = "test_opaque_login_audit_abort_" + suffix;
    const triggerName = "test_opaque_login_audit_abort_trigger_" + suffix;
    await tx.execute(sql.raw(`
      CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW."userId" = '${userId}'::uuid AND NEW."eventType" = 'LOGIN_SUCCESS' THEN
          RAISE EXCEPTION 'injected OPAQUE login audit persistence failure';
        END IF;
        RETURN NEW;
      END;
      $$`));
    await tx.execute(sql.raw(`
      CREATE TRIGGER "${triggerName}" BEFORE INSERT ON "AuthAuditEvent"
      FOR EACH ROW EXECUTE FUNCTION "${functionName}"()
    `));

    await assert.rejects(
      persistOpaqueAuthSession(tx, {
        userId, expectedCredentialVersion: 7, tokenHash, expiresAt: await databaseExpiry(tx, 60_000),
      }),
      (error: unknown) => hasNestedErrorMessage(error, "injected OPAQUE login audit persistence failure"),
    );

    assert.equal((await tx.select({ id: authSession.id }).from(authSession).where(and(
      eq(authSession.userId, userId), eq(authSession.tokenHash, tokenHash),
    ))).length, 0);
    assert.equal((await tx.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, userId), eq(authAuditEvent.eventType, "LOGIN_SUCCESS"),
    ))).length, 0);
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
