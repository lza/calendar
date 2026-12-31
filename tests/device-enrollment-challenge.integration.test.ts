import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { test } from "node:test";
import { and, eq, count } from "drizzle-orm";
import { type DatabaseTransaction } from "../lib/db/client";
import { authSession, deviceEnrollmentChallenge, user } from "../lib/db/schema";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 30_000 };

async function withFixture(run: (tx: DatabaseTransaction, ids: { userId: string; sessionId: string }) => Promise<void>) {
  if (!databaseUrl) return;
  await withRollbackTransaction(testDb, async (tx) => {
    const userId = randomUUID();
    const sessionId = randomUUID();
    await tx.insert(user).values({ id: userId, email: userId + "@device-enrollment-test.invalid", updatedAt: new Date() });
    await tx.insert(authSession).values({ id: sessionId, userId, tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"), expiresAt: new Date(Date.now() + 60_000) });
    await run(tx, { userId, sessionId });
  });
}

function nonceHash(seed: string): string { return createHash("sha256").update(seed).digest("hex"); }

function postgresCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current instanceof Error; depth += 1) {
    if ("code" in current && typeof current.code === "string") return current.code;
    current = "cause" in current ? current.cause : undefined;
  }
  return undefined;
}

async function createChallenge(tx: DatabaseTransaction, input: { userId: string; sessionId: string; nonceHash: string; status?: "PENDING" | "CONSUMED" | "REVOKED" | "EXPIRED"; consumedAt?: Date | null }) {
  return tx.transaction(async (savepoint) => {
    const [created] = await savepoint.insert(deviceEnrollmentChallenge).values({
      id: randomUUID(), userId: input.userId, sessionId: input.sessionId, credentialVersion: 0, nonceHash: input.nonceHash,
      origin: "https://calendar.example.test", status: input.status ?? "PENDING", expiresAt: new Date(Date.now() + 60_000), consumedAt: input.consumedAt ?? null,
    }).returning();
    assert.ok(created);
    return created;
  });
}

test("device enrollment challenge stores a pending one-time challenge without requiring an existing device", integrationOptions, async () => {
  await withFixture(async (tx, ids) => {
    const challenge = await createChallenge(tx, { ...ids, nonceHash: nonceHash(randomUUID()) });
    assert.equal(challenge.userId, ids.userId); assert.equal(challenge.sessionId, ids.sessionId);
    assert.equal(challenge.status, "PENDING"); assert.equal(challenge.consumedAt, null); assert.equal(challenge.credentialVersion, 0);
  });
});

test("device enrollment challenge enforces unique nonce digests", integrationOptions, async () => {
  await withFixture(async (tx, ids) => {
    const digest = nonceHash(randomUUID());
    await createChallenge(tx, { ...ids, nonceHash: digest });
    await assert.rejects(createChallenge(tx, { ...ids, nonceHash: digest }), (error: unknown) => postgresCode(error) === "23505");
  });
});

test("a session can have only one pending device enrollment challenge", integrationOptions, async () => {
  await withFixture(async (tx, ids) => {
    await createChallenge(tx, { ...ids, nonceHash: nonceHash("first") });
    await assert.rejects(createChallenge(tx, { ...ids, nonceHash: nonceHash("second") }), (error: unknown) => postgresCode(error) === "23505");
  });
});

test("revoking the prior pending challenge allows a replacement for the same session", integrationOptions, async () => {
  await withFixture(async (tx, ids) => {
    const prior = await createChallenge(tx, { ...ids, nonceHash: nonceHash("prior") });
    await tx.update(deviceEnrollmentChallenge).set({ status: "REVOKED" }).where(eq(deviceEnrollmentChallenge.id, prior.id));
    const replacement = await createChallenge(tx, { ...ids, nonceHash: nonceHash("replacement") });
    assert.equal(replacement.status, "PENDING");
    const [pending] = await tx.select({ value: count() }).from(deviceEnrollmentChallenge).where(and(eq(deviceEnrollmentChallenge.sessionId, ids.sessionId), eq(deviceEnrollmentChallenge.status, "PENDING")));
    assert.equal(pending?.value, 1);
  });
});

test("different sessions can hold independent pending device enrollment challenges", integrationOptions, async () => {
  await withFixture(async (tx, ids) => {
    const secondSessionId = randomUUID();
    await tx.insert(authSession).values({ id: secondSessionId, userId: ids.userId, tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"), expiresAt: new Date(Date.now() + 60_000) });
    await createChallenge(tx, { ...ids, nonceHash: nonceHash("session-one") });
    const second = await createChallenge(tx, { userId: ids.userId, sessionId: secondSessionId, nonceHash: nonceHash("session-two") });
    assert.equal(second.sessionId, secondSessionId);
    const [pending] = await tx.select({ value: count() }).from(deviceEnrollmentChallenge).where(and(eq(deviceEnrollmentChallenge.userId, ids.userId), eq(deviceEnrollmentChallenge.status, "PENDING")));
    assert.equal(pending?.value, 2);
  });
});

test("consumedAt must be present exactly when a challenge is consumed", integrationOptions, async () => {
  await withFixture(async (tx, ids) => {
    await assert.rejects(createChallenge(tx, { ...ids, nonceHash: nonceHash("invalid-consumed"), status: "CONSUMED", consumedAt: null }));
    await assert.rejects(createChallenge(tx, { ...ids, nonceHash: nonceHash("invalid-pending"), status: "PENDING", consumedAt: new Date() }));
    const consumedAt = new Date();
    const valid = await createChallenge(tx, { ...ids, nonceHash: nonceHash("valid-consumed"), status: "CONSUMED", consumedAt });
    assert.equal(valid.status, "CONSUMED"); assert.ok(valid.consumedAt);
  });
});

test("device enrollment challenge rejects negative credential versions and malformed nonce digests", integrationOptions, async () => {
  await withFixture(async (tx, ids) => {
    await assert.rejects(tx.transaction((savepoint) => savepoint.insert(deviceEnrollmentChallenge).values({ id: randomUUID(), ...ids, credentialVersion: -1, nonceHash: nonceHash("negative-version"), origin: "https://calendar.example.test", expiresAt: new Date(Date.now() + 60_000) })));
    await assert.rejects(createChallenge(tx, { ...ids, nonceHash: "not-a-sha256-digest" }));
  });
});
