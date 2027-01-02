import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { test } from "node:test";
import { db, type DatabaseTransaction } from "../lib/db/client";
import { authSession, user, userCredential } from "../lib/db/schema";
import { persistAuthSession } from "../lib/session";
import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const options = { skip: !databaseUrl, timeout: 30_000 };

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

test("legacy sessions capture and enforce the current credential version", options, async () => {
  if (!databaseUrl) return;
  await withRollbackTransaction(testDb, async (tx) => {
    const userId = randomUUID();
    const tokenHash = () => randomBytes(32).toString("hex");
    const expiresAt = await databaseExpiry(tx, 60_000);

    await tx.insert(user).values({
      id: userId,
      email: `${userId}@legacy-session-test.invalid`,
      updatedAt: new Date(),
    });

    // Historical users without UserCredential are treated as version zero.
    const legacyToken = tokenHash();
    assert.equal(await persistAuthSession(tx, {
      userId, expectedCredentialVersion: 0, tokenHash: legacyToken, expiresAt,
    }), 0);
    const [legacySession] = await tx.select().from(authSession)
      .where(eq(authSession.tokenHash, legacyToken)).limit(1);
    assert.ok(legacySession);
    assert.equal(legacySession.credentialVersion, 0);

    // Provisioning a credential row invalidates compatibility sessions.
    await tx.insert(userCredential).values({
      id: randomUUID(),
      userId,
      credentialVersion: 1,
      updatedAt: new Date(),
    });
    const [currentCredential] = await tx.select().from(userCredential)
      .where(eq(userCredential.userId, userId)).limit(1);
    assert.ok(currentCredential);
    assert.equal(currentCredential.credentialVersion, 1);
    assert.notEqual(legacySession.credentialVersion, currentCredential.credentialVersion);

    await assert.rejects(
      () => persistAuthSession(tx, {
        userId, expectedCredentialVersion: 0, tokenHash: tokenHash(), expiresAt,
      }),
      (error: unknown) => error instanceof Error && error.message === "AUTH_CREDENTIAL_CHANGED",
    );

    const currentToken = tokenHash();
    assert.equal(await persistAuthSession(tx, {
      userId, expectedCredentialVersion: 1, tokenHash: currentToken, expiresAt,
    }), 1);
    const [currentSession] = await tx.select().from(authSession)
      .where(eq(authSession.tokenHash, currentToken)).limit(1);
    assert.ok(currentSession);
    assert.equal(currentSession.credentialVersion, 1);

    const expiredToken = tokenHash();
    const expiredAt = await databaseExpiry(tx, -60_000);
    await assert.rejects(
      () => persistAuthSession(tx, {
        userId,
        expectedCredentialVersion: 1,
        tokenHash: expiredToken,
        expiresAt: expiredAt,
      }),
      (error: unknown) => error instanceof Error && error.message === "AUTH_SESSION_EXPIRY_INVALID",
    );
    const [expiredSession] = await tx.select({ id: authSession.id }).from(authSession)
      .where(eq(authSession.tokenHash, expiredToken)).limit(1);
    assert.equal(expiredSession, undefined);
  });
});

test("legacy session persistence serializes with credential changes on the User row", options, async () => {
  if (!databaseUrl) return;
  const userId = randomUUID();
  const expiresAt = await db.transaction((tx) => databaseExpiry(tx, 60_000));

  try {
    await createUserWithCredential(testDb, {
      id: userId,
      email: `${userId}@legacy-session-race.invalid`,
    }, { authScheme: "LEGACY_SCRYPT", credentialVersion: 0 });

    let stalePersistence: Promise<number> | undefined;
    await db.transaction(async (tx) => {
      await tx.execute(sql`
        SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE
      `);
      await tx.update(userCredential)
        .set({ credentialVersion: sql`${userCredential.credentialVersion} + 1`, updatedAt: new Date() })
        .where(eq(userCredential.userId, userId));
      stalePersistence = persistAuthSession(db, {
        userId,
        expectedCredentialVersion: 0,
        tokenHash: randomBytes(32).toString("hex"),
        expiresAt,
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    const persistence = stalePersistence;
    assert.ok(persistence);
    await assert.rejects(
      persistence,
      (error: unknown) => error instanceof Error && error.message === "AUTH_CREDENTIAL_CHANGED",
    );
    const [remaining] = await db.select({ id: authSession.id }).from(authSession)
      .where(eq(authSession.userId, userId)).limit(1);
    assert.equal(remaining, undefined);
  } finally {
    await deleteUserFixtures(testDb, userId);
  }
});
