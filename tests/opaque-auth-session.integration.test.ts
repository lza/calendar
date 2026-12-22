import { deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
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
    return rows[0].expiresAt;
  };
  const expiresAt = await databaseExpiry(60_000);

  try {
    await db.user.create({
      data: {
        id: userId,
        email,
        credential: {
          create: {
            authScheme: "OPAQUE",
            opaqueRecord: Buffer.from("opaque-integration-test-record"),
            opaqueKeyId: "opaque-ristretto255-v1",
            credentialVersion: 7,
          },
        },
      },
    });

    const validTokenHash = randomBytes(32).toString("hex");
    await persistOpaqueAuthSession(db, {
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

    const staleTokenHash = randomBytes(32).toString("hex");
    await assert.rejects(
      () => persistOpaqueAuthSession(db, {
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
      () => persistOpaqueAuthSession(db, {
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
      () => persistOpaqueAuthSession(db, {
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
      () => persistOpaqueAuthSession(db, {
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
