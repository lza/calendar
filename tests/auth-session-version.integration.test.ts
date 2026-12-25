import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { db as drizzleDb } from "../lib/db/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { persistAuthSession } from "../lib/session";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const options = { skip: !databaseUrl, timeout: 30_000 };

async function databaseExpiry(db: PrismaClient, offsetMs: number): Promise<Date> {
  const rows = await db.$queryRaw<Array<{ expiresAt: Date }>>`
    SELECT clock_timestamp() + (${offsetMs} * INTERVAL '1 millisecond') AS "expiresAt"
  `;
  return requiredAt(rows, 0).expiresAt;
}

test("legacy sessions capture and enforce the current credential version", options, async () => {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const tokenHash = () => randomBytes(32).toString("hex");
  const expiresAt = await databaseExpiry(db, 60_000);

  try {
    await db.user.create({
      data: { id: userId, email: `${userId}@legacy-session-test.invalid` },
    });

    // Historical users without UserCredential are treated as version zero.
    const legacyToken = tokenHash();
    assert.equal(await persistAuthSession(drizzleDb, {
      userId, expectedCredentialVersion: 0, tokenHash: legacyToken, expiresAt,
    }), 0);
    const legacySession = await db.authSession.findUniqueOrThrow({
      where: { tokenHash: legacyToken },
    });
    assert.equal(legacySession.credentialVersion, 0);

    // A password reset/change must provision and increment a credential row,
    // otherwise a version-zero session could survive the compatibility path.
    await db.userCredential.upsert({
      where: { userId },
      update: { credentialVersion: { increment: 1 } },
      create: { userId, credentialVersion: 1 },
    });
    const currentCredential = await db.userCredential.findUniqueOrThrow({ where: { userId } });
    assert.equal(currentCredential.credentialVersion, 1);
    assert.notEqual(legacySession.credentialVersion, currentCredential.credentialVersion);

    await assert.rejects(
      () => persistAuthSession(drizzleDb, {
        userId, expectedCredentialVersion: 0, tokenHash: tokenHash(), expiresAt,
      }),
      (error: unknown) => error instanceof Error && error.message === "AUTH_CREDENTIAL_CHANGED",
    );

    const currentToken = tokenHash();
    assert.equal(await persistAuthSession(drizzleDb, {
      userId, expectedCredentialVersion: 1, tokenHash: currentToken, expiresAt,
    }), 1);
    const currentSession = await db.authSession.findUniqueOrThrow({
      where: { tokenHash: currentToken },
    });
    assert.equal(currentSession.credentialVersion, 1);

    const expiredToken = tokenHash();
    const expiredAt = await databaseExpiry(db, -60_000);
    await assert.rejects(
      () => persistAuthSession(drizzleDb, {
        userId,
        expectedCredentialVersion: 1,
        tokenHash: expiredToken,
        expiresAt: expiredAt,
      }),
      (error: unknown) => error instanceof Error && error.message === "AUTH_SESSION_EXPIRY_INVALID",
    );
    assert.equal(await db.authSession.count({ where: { tokenHash: expiredToken } }), 0);
  } finally {
    await deleteUserFixtures(db, userId);
    await db.$disconnect();
  }
});

test("legacy session persistence serializes with credential changes on the User row", options, async () => {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const expiresAt = await databaseExpiry(db, 60_000);

  try {
    await createUserWithCredential(db, {
      id: userId,
      email: `${userId}@legacy-session-race.invalid`,
    }, { authScheme: "LEGACY_SCRYPT", credentialVersion: 0 });

    let stalePersistence: Promise<number> | undefined;
    await db.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE
      `;
      await tx.userCredential.update({
        where: { userId },
        data: { credentialVersion: { increment: 1 } },
      });
      stalePersistence = persistAuthSession(drizzleDb, {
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
    assert.equal(await db.authSession.count({ where: { userId } }), 0);
  } finally {
    await deleteUserFixtures(db, userId);
    await db.$disconnect();
  }
});


function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
