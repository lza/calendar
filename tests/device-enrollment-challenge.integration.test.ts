import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { deleteUserFixtures } from "./helpers/delete-user-fixtures";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 30_000 };

async function withFixture(run: (db: PrismaClient, ids: { userId: string; sessionId: string }) => Promise<void>) {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const sessionId = randomUUID();
  try {
    await db.user.create({ data: { id: userId, email: `${userId}@device-enrollment-test.invalid` } });
    await db.authSession.create({
      data: {
        id: sessionId,
        userId,
        tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    await run(db, { userId, sessionId });
  } finally {
    await deleteUserFixtures(db, userId);
    await db.$disconnect();
  }
}

function nonceHash(seed: string): string {
  return createHash("sha256").update(seed).digest("hex");
}

async function createChallenge(db: PrismaClient, input: {
  userId: string; sessionId: string; nonceHash: string; status?: "PENDING" | "CONSUMED" | "REVOKED" | "EXPIRED"; consumedAt?: Date | null;
}) {
  return db.deviceEnrollmentChallenge.create({
    data: {
      userId: input.userId,
      sessionId: input.sessionId,
      credentialVersion: 0,
      nonceHash: input.nonceHash,
      origin: "https://calendar.example.test",
      status: input.status ?? "PENDING",
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: input.consumedAt ?? null,
    },
  });
}

test("device enrollment challenge stores a pending one-time challenge without requiring an existing device", integrationOptions, async () => {
  await withFixture(async (db, ids) => {
    const challenge = await createChallenge(db, { ...ids, nonceHash: nonceHash(randomUUID()) });
    assert.equal(challenge.userId, ids.userId);
    assert.equal(challenge.sessionId, ids.sessionId);
    assert.equal(challenge.status, "PENDING");
    assert.equal(challenge.consumedAt, null);
    assert.equal(challenge.credentialVersion, 0);
  });
});

test("device enrollment challenge enforces unique nonce digests", integrationOptions, async () => {
  await withFixture(async (db, ids) => {
    const digest = nonceHash(randomUUID());
    await createChallenge(db, { ...ids, nonceHash: digest });
    await assert.rejects(
      createChallenge(db, { ...ids, nonceHash: digest }),
      (error: unknown) => error instanceof Error && "code" in error && error.code === "P2002",
    );
  });
});

test("a session can have only one pending device enrollment challenge", integrationOptions, async () => {
  await withFixture(async (db, ids) => {
    await createChallenge(db, { ...ids, nonceHash: nonceHash("first") });
    await assert.rejects(
      createChallenge(db, { ...ids, nonceHash: nonceHash("second") }),
      (error: unknown) => error instanceof Error && "code" in error && error.code === "P2002",
    );
  });
});

test("revoking the prior pending challenge allows a replacement for the same session", integrationOptions, async () => {
  await withFixture(async (db, ids) => {
    const prior = await createChallenge(db, { ...ids, nonceHash: nonceHash("prior") });
    await db.deviceEnrollmentChallenge.update({ where: { id: prior.id }, data: { status: "REVOKED" } });
    const replacement = await createChallenge(db, { ...ids, nonceHash: nonceHash("replacement") });
    assert.equal(replacement.status, "PENDING");
    assert.equal(await db.deviceEnrollmentChallenge.count({ where: { sessionId: ids.sessionId, status: "PENDING" } }), 1);
  });
});

test("different sessions can hold independent pending device enrollment challenges", integrationOptions, async () => {
  await withFixture(async (db, ids) => {
    const secondSessionId = randomUUID();
    await db.authSession.create({
      data: {
        id: secondSessionId,
        userId: ids.userId,
        tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    await createChallenge(db, { ...ids, nonceHash: nonceHash("session-one") });
    const second = await createChallenge(db, { userId: ids.userId, sessionId: secondSessionId, nonceHash: nonceHash("session-two") });
    assert.equal(second.sessionId, secondSessionId);
    assert.equal(await db.deviceEnrollmentChallenge.count({ where: { userId: ids.userId, status: "PENDING" } }), 2);
  });
});

test("consumedAt must be present exactly when a challenge is consumed", integrationOptions, async () => {
  await withFixture(async (db, ids) => {
    await assert.rejects(createChallenge(db, {
      ...ids, nonceHash: nonceHash("invalid-consumed"), status: "CONSUMED", consumedAt: null,
    }));
    await assert.rejects(createChallenge(db, {
      ...ids, nonceHash: nonceHash("invalid-pending"), status: "PENDING", consumedAt: new Date(),
    }));
    const consumedAt = new Date();
    const valid = await createChallenge(db, {
      ...ids, nonceHash: nonceHash("valid-consumed"), status: "CONSUMED", consumedAt,
    });
    assert.equal(valid.status, "CONSUMED");
    assert.ok(valid.consumedAt);
  });
});

test("device enrollment challenge rejects negative credential versions and malformed nonce digests", integrationOptions, async () => {
  await withFixture(async (db, ids) => {
    await assert.rejects(db.deviceEnrollmentChallenge.create({
      data: {
        ...ids, credentialVersion: -1, nonceHash: nonceHash("negative-version"), origin: "https://calendar.example.test",
        expiresAt: new Date(Date.now() + 60_000),
      },
    }));
    await assert.rejects(createChallenge(db, { ...ids, nonceHash: "not-a-sha256-digest" }));
  });
});
