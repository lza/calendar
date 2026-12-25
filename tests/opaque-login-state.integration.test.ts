import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { realpath } from "node:fs/promises";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { consumeOpaqueLoginState, persistOpaqueLoginState } from "../lib/security/opaque-login-state";
import { db as drizzleDb } from "../lib/db/client";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const canUseFileKeyProvider =
  typeof process.geteuid === "function" && process.geteuid() !== 0;
const integrationOptions = {
  skip: !databaseUrl || !canUseFileKeyProvider,
  timeout: 45_000,
};

test("OPAQUE login state is encrypted, identity-bound, short-lived, and consumed exactly once", integrationOptions, async () => {
  if (!databaseUrl) return;

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const otherUserId = randomUUID();
  const suffix = randomUUID();
  const marker = `opaque-server-state-secret-${suffix}`;
  const previousKeyFile = process.env.AUTH_KEY_FILE;
  const tempRoot = await realpath(tmpdir());
  const keyDirectory = await mkdtemp(path.join(tempRoot, "carve-opaque-state-"));
  const keyFile = path.join(keyDirectory, "auth-keys.json");

  try {
    await writeFile(keyFile, JSON.stringify({
      version: 1,
      activeKekId: "opaque-state-test-kek",
      keys: [{
        keyId: "opaque-state-test-kek",
        purpose: "KEK",
        algorithm: "AES-256-GCM",
        material: randomBytes(32).toString("base64"),
      }],
    }), { mode: 0o600 });
    process.env.AUTH_KEY_FILE = keyFile;

    await createUserWithCredential(db, {
      id: userId,
      email: `${userId}@opaque-state-test.invalid`,
    }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("opaque-state-record"),
      opaqueKeyId: "opaque-ristretto255-v1",
      credentialVersion: 3,
    });
    await createUserWithCredential(db, {
      id: otherUserId,
      email: `${otherUserId}@opaque-state-test.invalid`,
    }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("other-opaque-state-record"),
      opaqueKeyId: "opaque-ristretto255-v1",
      credentialVersion: 3,
    });

    // The database must contain only ciphertext and a wrapped DEK, never the
    // serverLoginState plaintext.
    const roundTrip = await persistOpaqueLoginState(drizzleDb, { userId, expectedCredentialVersion: 3, expectedOpaqueKeyId: "opaque-ristretto255-v1", serverLoginState: marker });
    const stored = await db.opaqueLoginState.findUniqueOrThrow({ where: { id: roundTrip.id } });
    assert.equal(Buffer.from(stored.ciphertext).toString("utf8").includes(marker), false);
    assert.equal(JSON.stringify(stored.wrappedDek).includes(marker), false);
    const databaseClockRows = await db.$queryRaw<Array<{ databaseNow: Date }>>`
      SELECT clock_timestamp() AS "databaseNow"
    `;
    const databaseNow = requiredAt(databaseClockRows, 0).databaseNow;
    assert.ok(roundTrip.expiresAt.getTime() > databaseNow.getTime());
    assert.equal(
      await consumeOpaqueLoginState(drizzleDb, { id: roundTrip.id, userId }),
      marker,
    );
    assert.equal(await consumeOpaqueLoginState(drizzleDb, { id: roundTrip.id, userId }), null);

    // A mismatched user cannot claim the state; the intended owner can still
    // consume it afterwards.
    const identityBound = await persistOpaqueLoginState(drizzleDb, {
      userId,
      expectedCredentialVersion: 3,
      expectedOpaqueKeyId: "opaque-ristretto255-v1",
      serverLoginState: `identity-bound-${suffix}`,
    });
    assert.equal(await consumeOpaqueLoginState(drizzleDb, {
      id: identityBound.id,
      userId: otherUserId,
    }), null);
    assert.equal(await consumeOpaqueLoginState(drizzleDb, {
      id: identityBound.id,
      userId,
    }), `identity-bound-${suffix}`);

    // Expired state cannot be claimed even if its row has not yet been cleaned.
    const expired = await persistOpaqueLoginState(drizzleDb, {
      userId,
      expectedCredentialVersion: 3,
      expectedOpaqueKeyId: "opaque-ristretto255-v1",
      serverLoginState: `expired-${suffix}`,
    });
    await db.$executeRaw`
      UPDATE "OpaqueLoginState"
      SET "expiresAt" = clock_timestamp() - interval '1 second'
      WHERE "id" = ${expired.id}::uuid
    `;
    assert.equal(await consumeOpaqueLoginState(drizzleDb, { id: expired.id, userId }), null);

    // A new start supersedes the previous pending state so an abandoned
    // challenge cannot block the account owner until the old TTL expires.
    // The partial unique index still ensures at most one pending state per user.
    const pending = await persistOpaqueLoginState(drizzleDb, {
      userId,
      expectedCredentialVersion: 3,
      expectedOpaqueKeyId: "opaque-ristretto255-v1",
      serverLoginState: `pending-${suffix}`,
    });
    const replacement = await persistOpaqueLoginState(drizzleDb, {
      userId,
      expectedCredentialVersion: 3,
      expectedOpaqueKeyId: "opaque-ristretto255-v1",
      serverLoginState: `replacement-${suffix}`,
    });
    assert.notEqual(replacement.id, pending.id);
    assert.equal(await consumeOpaqueLoginState(drizzleDb, { id: pending.id, userId }), null);
    assert.equal(
      await consumeOpaqueLoginState(drizzleDb, { id: replacement.id, userId }),
      `replacement-${suffix}`,
    );

    // Concurrent starts for one account are serialized by the User row lock.
    // Both callers should complete; only the last persisted challenge remains usable.
    const concurrentStarts = await Promise.all([
      persistOpaqueLoginState(drizzleDb, { userId, expectedCredentialVersion: 3, expectedOpaqueKeyId: "opaque-ristretto255-v1", serverLoginState: `concurrent-start-a-${suffix}` }),
      persistOpaqueLoginState(drizzleDb, { userId, expectedCredentialVersion: 3, expectedOpaqueKeyId: "opaque-ristretto255-v1", serverLoginState: `concurrent-start-b-${suffix}` }),
    ]);
    const concurrentStartStates = await Promise.all(
      concurrentStarts.map((item) => consumeOpaqueLoginState(drizzleDb, { id: item.id, userId })),
    );
    assert.equal(concurrentStartStates.filter((value) =>
      value === `concurrent-start-a-${suffix}` || value === `concurrent-start-b-${suffix}`
    ).length, 1);
    assert.equal(concurrentStartStates.filter((value) => value === null).length, 1);

    // Expiry must be sampled after the User lock is acquired. Holding that
    // lock for several seconds makes a pre-lock timestamp measurably stale.
    let delayedStart: Promise<{ id: string; expiresAt: Date }> | undefined;
    await db.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE
      `;
      delayedStart = persistOpaqueLoginState(drizzleDb, {
        userId,
        expectedCredentialVersion: 3,
        expectedOpaqueKeyId: "opaque-ristretto255-v1",
        serverLoginState: `delayed-start-${suffix}`,
        ttlMs: 10_000,
      });
      await new Promise((resolve) => setTimeout(resolve, 3_500));
    });
    assert.ok(delayedStart);
    const delayedState = await delayedStart;
    const delayedClockRows = await db.$queryRaw<Array<{ delayedDatabaseNow: Date }>>`
      SELECT clock_timestamp() AS "delayedDatabaseNow"
    `;
    const delayedDatabaseNow = requiredAt(delayedClockRows, 0).delayedDatabaseNow;
    assert.ok(delayedState.expiresAt.getTime() - delayedDatabaseNow.getTime() > 8_000);

    // Competing finish requests can atomically consume the same state only once.
    const concurrent = await persistOpaqueLoginState(drizzleDb, {
      userId,
      expectedCredentialVersion: 3,
      expectedOpaqueKeyId: "opaque-ristretto255-v1",
      serverLoginState: `concurrent-${suffix}`,
    });
    const results = await Promise.all([
      consumeOpaqueLoginState(drizzleDb, { id: concurrent.id, userId }),
      consumeOpaqueLoginState(drizzleDb, { id: concurrent.id, userId }),
    ]);
    assert.equal(results.filter((value) => value === `concurrent-${suffix}`).length, 1);
    assert.equal(results.filter((value) => value === null).length, 1);

    // Authentication failure after claim must not make a tampered state
    // reusable: the first consume rejects and the second returns null.
    const tampered = await persistOpaqueLoginState(drizzleDb, {
      userId,
      expectedCredentialVersion: 3,
      expectedOpaqueKeyId: "opaque-ristretto255-v1",
      serverLoginState: `tampered-${suffix}`,
    });
    const tamperedRow = await db.opaqueLoginState.findUniqueOrThrow({
      where: { id: tampered.id },
    });
    const changedCiphertext = Buffer.from(tamperedRow.ciphertext);
    const ciphertextFirstByte = changedCiphertext.at(0);
    if (ciphertextFirstByte === undefined) throw new Error("Expected encrypted OPAQUE state bytes");
    changedCiphertext[0] = ciphertextFirstByte ^ 0xff;
    await db.opaqueLoginState.update({
      where: { id: tampered.id },
      data: { ciphertext: changedCiphertext },
    });
    changedCiphertext.fill(0);
    await assert.rejects(() => consumeOpaqueLoginState(drizzleDb, { id: tampered.id, userId }));
    assert.equal(await consumeOpaqueLoginState(drizzleDb, { id: tampered.id, userId }), null);

    // A modified GCM authentication tag must also fail closed and remain consumed.
    const badTag = await persistOpaqueLoginState(drizzleDb, {
      userId,
      expectedCredentialVersion: 3,
      expectedOpaqueKeyId: "opaque-ristretto255-v1",
      serverLoginState: `bad-tag-${suffix}`,
    });
    const badTagRow = await db.opaqueLoginState.findUniqueOrThrow({ where: { id: badTag.id } });
    const changedTag = Buffer.from(badTagRow.authTag);
    const tagFirstByte = changedTag.at(0);
    if (tagFirstByte === undefined) throw new Error("Expected OPAQUE authentication tag bytes");
    changedTag[0] = tagFirstByte ^ 0xff;
    await db.opaqueLoginState.update({
      where: { id: badTag.id },
      data: { authTag: changedTag },
    });
    changedTag.fill(0);
    await assert.rejects(() => consumeOpaqueLoginState(drizzleDb, { id: badTag.id, userId }));
    assert.equal(await consumeOpaqueLoginState(drizzleDb, { id: badTag.id, userId }), null);

    // Credential rotation between protocol start and persistence must reject
    // the stale snapshot rather than creating a challenge that can never finish.
    await db.userCredential.update({
      where: { userId },
      data: { credentialVersion: { increment: 1 } },
    });
    await assert.rejects(() => persistOpaqueLoginState(drizzleDb, {
      userId,
      expectedCredentialVersion: 3,
      expectedOpaqueKeyId: "opaque-ristretto255-v1",
      serverLoginState: `stale-credential-${suffix}`,
    }), /OPAQUE_CREDENTIAL_CHANGED/);

    // A malformed wrapped-DEK envelope is rejected after atomic claim and cannot be replayed.
    const malformedEnvelope = await persistOpaqueLoginState(drizzleDb, {
      userId,
      expectedCredentialVersion: 4,
      expectedOpaqueKeyId: "opaque-ristretto255-v1",
      serverLoginState: `malformed-envelope-${suffix}`,
    });
    await db.opaqueLoginState.update({
      where: { id: malformedEnvelope.id },
      data: { wrappedDek: { version: 1, algorithm: "A256GCM", unexpected: true } },
    });
    await assert.rejects(() => consumeOpaqueLoginState(drizzleDb, {
      id: malformedEnvelope.id,
      userId,
    }));
    assert.equal(await consumeOpaqueLoginState(drizzleDb, {
      id: malformedEnvelope.id,
      userId,
    }), null);
  } finally {
    await deleteUserFixtures(db, [userId, otherUserId]);
    await db.$disconnect();
    if (previousKeyFile === undefined) delete process.env.AUTH_KEY_FILE;
    else process.env.AUTH_KEY_FILE = previousKeyFile;
    await rm(keyDirectory, { recursive: true, force: true });
  }
});


function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
