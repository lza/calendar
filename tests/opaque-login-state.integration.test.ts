import { db as testDb } from "../lib/db/client";
import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { realpath } from "node:fs/promises";
import { test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { consumeOpaqueLoginState, persistOpaqueLoginState } from "../lib/security/opaque-login-state";
import { db as drizzleDb } from "../lib/db/client";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import { authAuditEvent, opaqueLoginState, userCredential } from "../lib/db/schema";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const canUseFileKeyProvider =
  typeof process.geteuid === "function" && process.geteuid() !== 0;
const integrationOptions = {
  skip: !databaseUrl || !canUseFileKeyProvider,
  timeout: 45_000,
};

test("OPAQUE login state is encrypted, identity-bound, short-lived, and consumed exactly once", integrationOptions, async () => {
  if (!databaseUrl) return;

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

    await createUserWithCredential(testDb, {
      id: userId,
      email: `${userId}@opaque-state-test.invalid`,
    }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("opaque-state-record"),
      opaqueKeyId: "opaque-ristretto255-v1",
      credentialVersion: 3,
    });
    await createUserWithCredential(testDb, {
      id: otherUserId,
      email: `${otherUserId}@opaque-state-test.invalid`,
    }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("other-opaque-state-record"),
      opaqueKeyId: "opaque-ristretto255-v1",
      credentialVersion: 3,
    });

    await withRollbackTransaction(testDb, async (tx) => {
      // The database must contain only ciphertext and a wrapped DEK, never the
      // serverLoginState plaintext.
      const roundTrip = await persistOpaqueLoginState(tx, { userId, expectedCredentialVersion: 3, expectedOpaqueKeyId: "opaque-ristretto255-v1", serverLoginState: marker, operationKey: "calendar.auth.opaque.login.start.post" });
      const storedRows = await tx.select().from(opaqueLoginState).where(eq(opaqueLoginState.id, roundTrip.id));
      const stored = requiredAt(storedRows, 0);
      assert.equal(Buffer.from(stored.ciphertext).toString("utf8").includes(marker), false);
      assert.equal(JSON.stringify(stored.wrappedDek).includes(marker), false);
      const audit = (await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, userId)))
        .find((event) => event.eventType === "OPAQUE_LOGIN_CHALLENGE_ISSUED");
      assert.equal((audit?.metadata as Record<string, unknown> | null)?.["operationKey"], "calendar.auth.opaque.login.start.post");
      const databaseClockResult = await tx.execute(sql`SELECT clock_timestamp() AS "databaseNow"`);
      const databaseClockRows = databaseClockResult.rows as Array<{ databaseNow: string | Date }>;
      const databaseNow = new Date(requiredAt(databaseClockRows, 0).databaseNow);
      assert.ok(roundTrip.expiresAt.getTime() > databaseNow.getTime());
      assert.equal(
        await consumeOpaqueLoginState(tx, { id: roundTrip.id, userId }),
        marker,
      );
      assert.equal(await consumeOpaqueLoginState(tx, { id: roundTrip.id, userId }), null);
  
      // A mismatched user cannot claim the state; the intended owner can still
      // consume it afterwards.
      const identityBound = await persistOpaqueLoginState(tx, {
        userId,
        expectedCredentialVersion: 3,
        expectedOpaqueKeyId: "opaque-ristretto255-v1",
        serverLoginState: `identity-bound-${suffix}`,
      });
      assert.equal(await consumeOpaqueLoginState(tx, {
        id: identityBound.id,
        userId: otherUserId,
      }), null);
      assert.equal(await consumeOpaqueLoginState(tx, {
        id: identityBound.id,
        userId,
      }), `identity-bound-${suffix}`);
  
      // Expired state cannot be claimed even if its row has not yet been cleaned.
      const expired = await persistOpaqueLoginState(tx, {
        userId,
        expectedCredentialVersion: 3,
        expectedOpaqueKeyId: "opaque-ristretto255-v1",
        serverLoginState: `expired-${suffix}`,
      });
      await tx.update(opaqueLoginState)
        .set({ expiresAt: sql<Date>`clock_timestamp() - interval '1 second'` })
        .where(eq(opaqueLoginState.id, expired.id));
      assert.equal(await consumeOpaqueLoginState(tx, { id: expired.id, userId }), null);
  
      // A new start supersedes the previous pending state so an abandoned
      // challenge cannot block the account owner until the old TTL expires.
      // The partial unique index still ensures at most one pending state per user.
      const pending = await persistOpaqueLoginState(tx, {
        userId,
        expectedCredentialVersion: 3,
        expectedOpaqueKeyId: "opaque-ristretto255-v1",
        serverLoginState: `pending-${suffix}`,
      });
      const replacement = await persistOpaqueLoginState(tx, {
        userId,
        expectedCredentialVersion: 3,
        expectedOpaqueKeyId: "opaque-ristretto255-v1",
        serverLoginState: `replacement-${suffix}`,
      });
      assert.notEqual(replacement.id, pending.id);
      assert.equal(await consumeOpaqueLoginState(tx, { id: pending.id, userId }), null);
      assert.equal(
        await consumeOpaqueLoginState(tx, { id: replacement.id, userId }),
        `replacement-${suffix}`,
      );
  
  
    });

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
    await drizzleDb.transaction(async (tx) => {
      await tx.execute(sql`SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`);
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
    const delayedClockResult = await drizzleDb.execute(sql`SELECT clock_timestamp() AS "delayedDatabaseNow"`);
    const delayedClockRows = delayedClockResult.rows as Array<{ delayedDatabaseNow: string | Date }>;
    const delayedDatabaseNow = new Date(requiredAt(delayedClockRows, 0).delayedDatabaseNow);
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

    await withRollbackTransaction(testDb, async (tx) => {
      // Authentication failure after claim must not make a tampered state
      // reusable: the first consume rejects and the second returns null.
      const tampered = await persistOpaqueLoginState(tx, {
        userId,
        expectedCredentialVersion: 3,
        expectedOpaqueKeyId: "opaque-ristretto255-v1",
        serverLoginState: `tampered-${suffix}`,
      });
      const tamperedRows = await tx.select().from(opaqueLoginState)
        .where(eq(opaqueLoginState.id, tampered.id));
      const tamperedRow = requiredAt(tamperedRows, 0);
      const changedCiphertext = Buffer.from(tamperedRow.ciphertext);
      const ciphertextFirstByte = changedCiphertext.at(0);
      if (ciphertextFirstByte === undefined) throw new Error("Expected encrypted OPAQUE state bytes");
      changedCiphertext[0] = ciphertextFirstByte ^ 0xff;
      await tx.update(opaqueLoginState).set({ ciphertext: changedCiphertext })
        .where(eq(opaqueLoginState.id, tampered.id));
      changedCiphertext.fill(0);
      await assert.rejects(() => consumeOpaqueLoginState(tx, { id: tampered.id, userId }));
      assert.equal(await consumeOpaqueLoginState(tx, { id: tampered.id, userId }), null);
  
      // A modified GCM authentication tag must also fail closed and remain consumed.
      const badTag = await persistOpaqueLoginState(tx, {
        userId,
        expectedCredentialVersion: 3,
        expectedOpaqueKeyId: "opaque-ristretto255-v1",
        serverLoginState: `bad-tag-${suffix}`,
      });
      const badTagRows = await tx.select().from(opaqueLoginState)
        .where(eq(opaqueLoginState.id, badTag.id));
      const badTagRow = requiredAt(badTagRows, 0);
      const changedTag = Buffer.from(badTagRow.authTag);
      const tagFirstByte = changedTag.at(0);
      if (tagFirstByte === undefined) throw new Error("Expected OPAQUE authentication tag bytes");
      changedTag[0] = tagFirstByte ^ 0xff;
      await tx.update(opaqueLoginState).set({ authTag: changedTag })
        .where(eq(opaqueLoginState.id, badTag.id));
      changedTag.fill(0);
      await assert.rejects(() => consumeOpaqueLoginState(tx, { id: badTag.id, userId }));
      assert.equal(await consumeOpaqueLoginState(tx, { id: badTag.id, userId }), null);
  
      // Credential rotation between protocol start and persistence must reject
      // the stale snapshot rather than creating a challenge that can never finish.
      await tx.update(userCredential)
        .set({ credentialVersion: sql<number>`"credentialVersion" + 1` })
        .where(eq(userCredential.userId, userId));
      await assert.rejects(() => persistOpaqueLoginState(tx, {
        userId,
        expectedCredentialVersion: 3,
        expectedOpaqueKeyId: "opaque-ristretto255-v1",
        serverLoginState: `stale-credential-${suffix}`,
      }), /OPAQUE_CREDENTIAL_CHANGED/);
  
      // A malformed wrapped-DEK envelope is rejected after atomic claim and cannot be replayed.
      const malformedEnvelope = await persistOpaqueLoginState(tx, {
        userId,
        expectedCredentialVersion: 4,
        expectedOpaqueKeyId: "opaque-ristretto255-v1",
        serverLoginState: `malformed-envelope-${suffix}`,
      });
      await tx.update(opaqueLoginState)
        .set({ wrappedDek: { version: 1, algorithm: "A256GCM", unexpected: true } })
        .where(eq(opaqueLoginState.id, malformedEnvelope.id));
      await assert.rejects(() => consumeOpaqueLoginState(tx, {
        id: malformedEnvelope.id,
        userId,
      }));
      assert.equal(await consumeOpaqueLoginState(tx, {
        id: malformedEnvelope.id,
        userId,
      }), null);
    });


  } finally {
    await deleteUserFixtures(testDb, [userId, otherUserId]);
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
