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

    await db.user.create({
      data: { id: userId, email: `${userId}@opaque-state-test.invalid` },
    });
    await db.user.create({
      data: { id: otherUserId, email: `${otherUserId}@opaque-state-test.invalid` },
    });

    // The database must contain only ciphertext and a wrapped DEK, never the
    // serverLoginState plaintext.
    const roundTrip = await persistOpaqueLoginState(db, { userId, serverLoginState: marker });
    const stored = await db.opaqueLoginState.findUniqueOrThrow({ where: { id: roundTrip.id } });
    assert.equal(Buffer.from(stored.ciphertext).toString("utf8").includes(marker), false);
    assert.equal(JSON.stringify(stored.wrappedDek).includes(marker), false);
    // Capture the exact database-side claim predicates before calling the
    // helper. If the claim returns null, inspect whether the row was updated.
    const [claimBefore] = await db.$queryRaw<Array<{
      id: string;
      userId: string;
      isUnconsumed: boolean;
      isNotExpired: boolean;
      expiresAt: Date;
      databaseNow: Date;
    }>>`
      SELECT
        "id"::text AS "id",
        "userId"::text AS "userId",
        ("consumedAt" IS NULL) AS "isUnconsumed",
        ("expiresAt" > clock_timestamp()) AS "isNotExpired",
        "expiresAt" AS "expiresAt",
        clock_timestamp() AS "databaseNow"
      FROM "OpaqueLoginState"
      WHERE "id" = ${roundTrip.id}::uuid
    `;
    const firstConsume = await consumeOpaqueLoginState(db, { id: roundTrip.id, userId });
    const [claimAfter] = await db.$queryRaw<Array<{
      consumedAt: Date | null;
      userId: string;
    }>>`
      SELECT "consumedAt" AS "consumedAt", "userId"::text AS "userId"
      FROM "OpaqueLoginState"
      WHERE "id" = ${roundTrip.id}::uuid
    `;
    assert.equal(
      firstConsume,
      marker,
      `OPAQUE state claim diagnostics: before=${JSON.stringify(claimBefore)} after=${JSON.stringify(claimAfter)}`,
    );
    assert.equal(await consumeOpaqueLoginState(db, { id: roundTrip.id, userId }), null);

    // A mismatched user cannot claim the state; the intended owner can still
    // consume it afterwards.
    const identityBound = await persistOpaqueLoginState(db, {
      userId,
      serverLoginState: `identity-bound-${suffix}`,
    });
    assert.equal(await consumeOpaqueLoginState(db, {
      id: identityBound.id,
      userId: otherUserId,
    }), null);
    assert.equal(await consumeOpaqueLoginState(db, {
      id: identityBound.id,
      userId,
    }), `identity-bound-${suffix}`);

    // Expired state cannot be claimed even if its row has not yet been cleaned.
    const expired = await persistOpaqueLoginState(db, {
      userId,
      serverLoginState: `expired-${suffix}`,
    });
    await db.$executeRaw`
      UPDATE "OpaqueLoginState"
      SET "expiresAt" = clock_timestamp() - interval '1 second'
      WHERE "id" = ${expired.id}::uuid
    `;
    assert.equal(await consumeOpaqueLoginState(db, { id: expired.id, userId }), null);

    // The partial unique index prevents two outstanding login states for one
    // user, including concurrent application instances.
    const pending = await persistOpaqueLoginState(db, {
      userId,
      serverLoginState: `pending-${suffix}`,
    });
    await assert.rejects(
      () => persistOpaqueLoginState(db, {
        userId,
        serverLoginState: `second-pending-${suffix}`,
      }),
      (error: unknown) => typeof error === "object" && error !== null &&
        "code" in error && error.code === "P2002",
    );
    assert.equal(await consumeOpaqueLoginState(db, { id: pending.id, userId }), `pending-${suffix}`);

    // Competing finish requests can atomically consume the same state only once.
    const concurrent = await persistOpaqueLoginState(db, {
      userId,
      serverLoginState: `concurrent-${suffix}`,
    });
    const results = await Promise.all([
      consumeOpaqueLoginState(db, { id: concurrent.id, userId }),
      consumeOpaqueLoginState(db, { id: concurrent.id, userId }),
    ]);
    assert.equal(results.filter((value) => value === `concurrent-${suffix}`).length, 1);
    assert.equal(results.filter((value) => value === null).length, 1);

    // Authentication failure after claim must not make a tampered state
    // reusable: the first consume rejects and the second returns null.
    const tampered = await persistOpaqueLoginState(db, {
      userId,
      serverLoginState: `tampered-${suffix}`,
    });
    const tamperedRow = await db.opaqueLoginState.findUniqueOrThrow({
      where: { id: tampered.id },
    });
    const changedCiphertext = Buffer.from(tamperedRow.ciphertext);
    changedCiphertext[0] ^= 0xff;
    await db.opaqueLoginState.update({
      where: { id: tampered.id },
      data: { ciphertext: changedCiphertext },
    });
    changedCiphertext.fill(0);
    await assert.rejects(() => consumeOpaqueLoginState(db, { id: tampered.id, userId }));
    assert.equal(await consumeOpaqueLoginState(db, { id: tampered.id, userId }), null);

    // A modified GCM authentication tag must also fail closed and remain consumed.
    const badTag = await persistOpaqueLoginState(db, {
      userId,
      serverLoginState: `bad-tag-${suffix}`,
    });
    const badTagRow = await db.opaqueLoginState.findUniqueOrThrow({ where: { id: badTag.id } });
    const changedTag = Buffer.from(badTagRow.authTag);
    changedTag[0] ^= 0xff;
    await db.opaqueLoginState.update({
      where: { id: badTag.id },
      data: { authTag: changedTag },
    });
    changedTag.fill(0);
    await assert.rejects(() => consumeOpaqueLoginState(db, { id: badTag.id, userId }));
    assert.equal(await consumeOpaqueLoginState(db, { id: badTag.id, userId }), null);

    // A malformed wrapped-DEK envelope is rejected after atomic claim and cannot be replayed.
    const malformedEnvelope = await persistOpaqueLoginState(db, {
      userId,
      serverLoginState: `malformed-envelope-${suffix}`,
    });
    await db.opaqueLoginState.update({
      where: { id: malformedEnvelope.id },
      data: { wrappedDek: { version: 1, algorithm: "A256GCM", unexpected: true } },
    });
    await assert.rejects(() => consumeOpaqueLoginState(db, {
      id: malformedEnvelope.id,
      userId,
    }));
    assert.equal(await consumeOpaqueLoginState(db, {
      id: malformedEnvelope.id,
      userId,
    }), null);
  } finally {
    await db.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } });
    await db.$disconnect();
    if (previousKeyFile === undefined) delete process.env.AUTH_KEY_FILE;
    else process.env.AUTH_KEY_FILE = previousKeyFile;
    await rm(keyDirectory, { recursive: true, force: true });
  }
});
