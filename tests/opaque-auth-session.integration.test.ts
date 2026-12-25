import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { db as drizzleDb } from "../lib/db/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { persistOpaqueAuthSession } from "../lib/session";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;

test("OPAQUE session persistence requires the exact current credential version", {
  skip: !databaseUrl,
  timeout: 30_000,
}, async () => {
  if (!databaseUrl) return;

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const email = `${userId}@opaque-session-test.invalid`;
  const databaseExpiry = async (offsetMs: number) => {
    const rows = await db.$queryRaw<Array<{ expiresAt: Date }>>`
      SELECT clock_timestamp() + (${offsetMs} * INTERVAL '1 millisecond') AS "expiresAt"
    `;
    return requiredAt(rows, 0).expiresAt;
  };
  const expiresAt = await databaseExpiry(60_000);

  try {
    await createUserWithCredential(db, { id: userId, email }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("opaque-integration-test-record"),
      opaqueKeyId: "opaque-ristretto255-v1",
      credentialVersion: 7,
    });

    const validTokenHash = randomBytes(32).toString("hex");
    await persistOpaqueAuthSession(drizzleDb, {
      userId,
      expectedCredentialVersion: 7,
      tokenHash: validTokenHash,
      expiresAt,
    });

    const persisted = await db.authSession.findUniqueOrThrow({
      where: { tokenHash: validTokenHash },
      select: { userId: true, credentialVersion: true, revokedAt: true },
    });
    assert.equal(persisted.userId, userId);
    assert.equal(persisted.credentialVersion, 7);
    assert.equal(persisted.revokedAt, null);
    const successAudit = await db.authAuditEvent.findFirstOrThrow({
      where: { userId, eventType: "LOGIN_SUCCESS", result: "SUCCESS" },
    });
    assert.ok(successAudit.sessionId);
    assert.equal(
      await db.authSession.count({ where: { id: successAudit.sessionId, tokenHash: validTokenHash } }),
      1,
    );

    const staleTokenHash = randomBytes(32).toString("hex");
    await assert.rejects(
      () => persistOpaqueAuthSession(drizzleDb, {
        userId,
        expectedCredentialVersion: 6,
        tokenHash: staleTokenHash,
        expiresAt,
      }),
      (error: unknown) => error instanceof Error && error.message === "OPAQUE_CREDENTIAL_CHANGED",
    );
    assert.equal(await db.authSession.count({ where: { tokenHash: staleTokenHash } }), 0);

    await db.userCredential.update({
      where: { userId },
      data: { credentialVersion: { increment: 1 } },
    });
    const outdatedTokenHash = randomBytes(32).toString("hex");
    await assert.rejects(
      () => persistOpaqueAuthSession(drizzleDb, {
        userId,
        expectedCredentialVersion: 7,
        tokenHash: outdatedTokenHash,
        expiresAt,
      }),
      (error: unknown) => error instanceof Error && error.message === "OPAQUE_CREDENTIAL_CHANGED",
    );
    assert.equal(await db.authSession.count({ where: { tokenHash: outdatedTokenHash } }), 0);

    const expiredTokenHash = randomBytes(32).toString("hex");
    const expiredAt = await databaseExpiry(-60_000);
    await assert.rejects(
      () => persistOpaqueAuthSession(drizzleDb, {
        userId,
        expectedCredentialVersion: 8,
        tokenHash: expiredTokenHash,
        expiresAt: expiredAt,
      }),
      (error: unknown) => error instanceof Error && error.message === "OPAQUE_SESSION_EXPIRY_INVALID",
    );
    assert.equal(await db.authSession.count({ where: { tokenHash: expiredTokenHash } }), 0);

    await db.userCredential.update({
      where: { userId },
      data: { opaqueRecord: null, opaqueKeyId: null },
    });
    const missingRecordTokenHash = randomBytes(32).toString("hex");
    const missingRecordExpiresAt = await databaseExpiry(60_000);
    await assert.rejects(
      () => persistOpaqueAuthSession(drizzleDb, {
        userId,
        expectedCredentialVersion: 8,
        tokenHash: missingRecordTokenHash,
        expiresAt: missingRecordExpiresAt,
      }),
      (error: unknown) => error instanceof Error && error.message === "OPAQUE_CREDENTIAL_CHANGED",
    );
    assert.equal(await db.authSession.count({ where: { tokenHash: missingRecordTokenHash } }), 0);
  } finally {
    await deleteUserFixtures(db, userId);
    await db.$disconnect();
  }
});


test("OPAQUE session creation rolls back when LOGIN_SUCCESS audit persistence fails", {
  skip: !databaseUrl,
  timeout: 30_000,
}, async () => {
  if (!databaseUrl) return;

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const email = `${userId}@opaque-session-audit-test.invalid`;
  const tokenHash = randomBytes(32).toString("hex");
  let removeTrigger: (() => Promise<void>) | undefined;

  try {
    await createUserWithCredential(db, { id: userId, email }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("opaque-audit-failure-test-record"),
      opaqueKeyId: "opaque-ristretto255-v1",
      credentialVersion: 3,
    });

    const suffix = randomUUID().replace(/-/g, "");
    const functionName = "test_opaque_login_audit_abort_" + suffix;
    const triggerName = "test_opaque_login_audit_abort_trigger_" + suffix;
    await db.$executeRawUnsafe(
      "CREATE FUNCTION \"" + functionName + "\"() RETURNS trigger LANGUAGE plpgsql AS $$ " +
      "BEGIN IF NEW.\"userId\" = '" + userId + "'::uuid AND NEW.\"eventType\" = 'LOGIN_SUCCESS' " +
      "THEN RAISE EXCEPTION 'injected OPAQUE login audit persistence failure'; END IF; " +
      "RETURN NEW; END; $$",
    );
    try {
      await db.$executeRawUnsafe(
        "CREATE TRIGGER \"" + triggerName + "\" BEFORE INSERT ON \"AuthAuditEvent\" " +
        "FOR EACH ROW EXECUTE FUNCTION \"" + functionName + "\"()",
      );
    } catch (error) {
      await db.$executeRawUnsafe("DROP FUNCTION IF EXISTS \"" + functionName + "\"()");
      throw error;
    }
    removeTrigger = async () => {
      try {
        await db.$executeRawUnsafe(
          "DROP TRIGGER IF EXISTS \"" + triggerName + "\" ON \"AuthAuditEvent\"",
        );
      } finally {
        await db.$executeRawUnsafe("DROP FUNCTION IF EXISTS \"" + functionName + "\"()");
      }
    };

    const expiry = await db.$queryRaw<Array<{ expiresAt: Date }>>`
      SELECT clock_timestamp() + interval '60 seconds' AS "expiresAt"
    `;
    await assert.rejects(
      persistOpaqueAuthSession(drizzleDb, {
        userId,
        expectedCredentialVersion: 3,
        tokenHash,
        expiresAt: requiredAt(expiry, 0).expiresAt,
      }),
      (error: unknown) => hasNestedErrorMessage(error, "injected OPAQUE login audit persistence failure"),
    );

    assert.equal(await db.authSession.count({ where: { userId, tokenHash } }), 0);
    assert.equal(await db.authAuditEvent.count({ where: { userId, eventType: "LOGIN_SUCCESS" } }), 0);
  } finally {
    try {
      await removeTrigger?.();
    } finally {
      try {
        await deleteUserFixtures(db, userId);
      } finally {
        await db.$disconnect();
      }
    }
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

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
