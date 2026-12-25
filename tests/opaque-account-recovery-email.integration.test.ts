import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { db as drizzleDb } from "../lib/db/client";
import {
  confirmOpaqueAccountRecoveryEmail,
  startOpaqueAccountRecovery,
} from "../lib/security/opaque-account-recovery-email";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

function digest(token: string) {
  return createHash("sha256")
    .update("carve-time:opaque-account-recovery-email:v1:", "utf8")
    .update(token, "ascii")
    .digest("hex");
}

async function fixture() {
  if (!databaseUrl) throw new Error("AUTH_PERSISTENCE_TEST_DATABASE_URL is required");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const credentialVersion = 7;
  await createUserWithCredential(db, {
    id: userId,
    email: `${userId}@opaque-recovery-email-test.invalid`,
  }, {
    authScheme: "OPAQUE",
    opaqueRecord: Buffer.from("opaque-recovery-email-record"),
    opaqueKeyId: "opaque-test-key-v1",
    credentialVersion,
  });
  return { db, userId, credentialVersion };
}

async function cleanup(f: Awaited<ReturnType<typeof fixture>>) {
  await deleteUserFixtures(f.db, f.userId);
  await f.db.$disconnect();
}

test("recovery start stores only a token digest and creates a pending email transaction", integrationOptions, async () => {
  const f = await fixture();
  try {
    const started = await startOpaqueAccountRecovery(drizzleDb, { userId: f.userId });
    assert.ok(started);
    assert.equal(started.email, `${f.userId}@opaque-recovery-email-test.invalid`);
    assert.equal(started.credentialVersion, f.credentialVersion);
    assert.match(started.token, /^[0-9a-f]{64}$/);

    const recovery = await f.db.opaqueAccountRecovery.findUniqueOrThrow({ where: { id: started.recoveryId } });
    assert.equal(recovery.status, "PENDING_EMAIL");
    assert.equal(recovery.userId, f.userId);
    assert.equal(recovery.credentialVersion, f.credentialVersion);

    const stored = await f.db.opaqueAccountRecoveryToken.findUniqueOrThrow({ where: { recoveryId: started.recoveryId } });
    assert.equal(stored.tokenHash, digest(started.token));
    assert.notEqual(stored.tokenHash, started.token);
    assert.equal(stored.consumedAt, null);

    assert.equal(await f.db.authSession.count({ where: { userId: f.userId } }), 0);
  } finally {
    await cleanup(f);
  }
});

test("email confirmation is single-use and advances only to EMAIL_VERIFIED", integrationOptions, async () => {
  const f = await fixture();
  try {
    const started = await startOpaqueAccountRecovery(drizzleDb, { userId: f.userId });
    assert.ok(started);
    const confirmed = await confirmOpaqueAccountRecoveryEmail(drizzleDb, started.token);
    assert.ok(confirmed);
    assert.equal(confirmed.recoveryId, started.recoveryId);
    assert.equal(confirmed.userId, f.userId);

    const recovery = await f.db.opaqueAccountRecovery.findUniqueOrThrow({ where: { id: started.recoveryId } });
    assert.equal(recovery.status, "EMAIL_VERIFIED");
    assert.ok(recovery.emailVerifiedAt);
    assert.equal(recovery.factorVerifiedAt, null);
    assert.equal(await confirmOpaqueAccountRecoveryEmail(drizzleDb, started.token), null);
    assert.equal(await f.db.authSession.count({ where: { userId: f.userId } }), 0);
  } finally {
    await cleanup(f);
  }
});

test("a new recovery request revokes the previous pending transaction", integrationOptions, async () => {
  const f = await fixture();
  try {
    const first = await startOpaqueAccountRecovery(drizzleDb, { userId: f.userId });
    const second = await startOpaqueAccountRecovery(drizzleDb, { userId: f.userId });
    assert.ok(first);
    assert.ok(second);
    assert.notEqual(first.recoveryId, second.recoveryId);

    const previous = await f.db.opaqueAccountRecovery.findUniqueOrThrow({ where: { id: first.recoveryId } });
    assert.equal(previous.status, "REVOKED");
    assert.equal(await confirmOpaqueAccountRecoveryEmail(drizzleDb, first.token), null);
    assert.ok(await confirmOpaqueAccountRecoveryEmail(drizzleDb, second.token));
  } finally {
    await cleanup(f);
  }
});

test("email confirmation rejects expired tokens and stale credential versions", integrationOptions, async () => {
  const f = await fixture();
  try {
    const expired = await startOpaqueAccountRecovery(drizzleDb, { userId: f.userId });
    assert.ok(expired);
    await f.db.$executeRaw`
      UPDATE "OpaqueAccountRecoveryToken"
      SET "expiresAt" = clock_timestamp() - INTERVAL '1 minute'
      WHERE "recoveryId" = ${expired.recoveryId}::uuid
    `;
    assert.equal(await confirmOpaqueAccountRecoveryEmail(drizzleDb, expired.token), null);

    const stale = await startOpaqueAccountRecovery(drizzleDb, { userId: f.userId });
    assert.ok(stale);
    await f.db.userCredential.update({
      where: { userId: f.userId },
      data: { credentialVersion: f.credentialVersion + 1 },
    });
    assert.equal(await confirmOpaqueAccountRecoveryEmail(drizzleDb, stale.token), null);
    const recovery = await f.db.opaqueAccountRecovery.findUniqueOrThrow({ where: { id: stale.recoveryId } });
    assert.equal(recovery.status, "PENDING_EMAIL");
  } finally {
    await cleanup(f);
  }
});

test("concurrent email confirmation attempts have one winner", integrationOptions, async () => {
  const f = await fixture();
  try {
    const started = await startOpaqueAccountRecovery(drizzleDb, { userId: f.userId });
    assert.ok(started);
    const results = await Promise.all([
      confirmOpaqueAccountRecoveryEmail(drizzleDb, started.token),
      confirmOpaqueAccountRecoveryEmail(drizzleDb, started.token),
    ]);
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(await f.db.opaqueAccountRecoveryToken.count({
      where: { recoveryId: started.recoveryId, consumedAt: { not: null } },
    }), 1);
    assert.equal(await f.db.authAuditEvent.count({
      where: { userId: f.userId, eventType: "OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED", result: "SUCCESS" },
    }), 1);
  } finally {
    await cleanup(f);
  }
});

test("concurrent recovery start requests serialize per user and leave only one active transaction", integrationOptions, async () => {
  const f = await fixture();
  try {
    const [first, second] = await Promise.all([
      startOpaqueAccountRecovery(drizzleDb, { userId: f.userId }),
      startOpaqueAccountRecovery(drizzleDb, { userId: f.userId }),
    ]);
    assert.ok(first);
    assert.ok(second);
    assert.notEqual(first.recoveryId, second.recoveryId);

    const recoveries = await f.db.opaqueAccountRecovery.findMany({
      where: { userId: f.userId },
      orderBy: { createdAt: "asc" },
    });
    assert.equal(recoveries.length, 2);
    assert.equal(recoveries.filter((item) => item.status === "PENDING_EMAIL").length, 1);
    assert.equal(recoveries.filter((item) => item.status === "REVOKED").length, 1);

    const active = recoveries.find((item) => item.status === "PENDING_EMAIL");
    const revoked = recoveries.find((item) => item.status === "REVOKED");
    assert.ok(active);
    assert.ok(revoked);
    const activeStart = [first, second].find((item) => item.recoveryId === active.id);
    const revokedStart = [first, second].find((item) => item.recoveryId === revoked.id);
    assert.ok(activeStart);
    assert.ok(revokedStart);

    assert.ok(await confirmOpaqueAccountRecoveryEmail(drizzleDb, activeStart.token));
    assert.equal(await confirmOpaqueAccountRecoveryEmail(drizzleDb, revokedStart.token), null);
    assert.equal(await f.db.opaqueAccountRecovery.count({
      where: { userId: f.userId, status: "EMAIL_VERIFIED" },
    }), 1);
  } finally {
    await cleanup(f);
  }
});
