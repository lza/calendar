import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { test } from "node:test";
import { db } from "../lib/db/client";
import {
  authAuditEvent, authSession, opaqueAccountRecovery, opaqueAccountRecoveryToken,
  user, userCredential,
} from "../lib/db/schema";
import {
  confirmOpaqueAccountRecoveryEmail, startOpaqueAccountRecovery,
} from "../lib/security/opaque-account-recovery-email";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

function digest(token: string) {
  return createHash("sha256").update("carve-time:opaque-account-recovery-email:v1:", "utf8")
    .update(token, "ascii").digest("hex");
}

async function fixture() {
  if (!databaseUrl) throw new Error("AUTH_PERSISTENCE_TEST_DATABASE_URL is required");
  const userId = randomUUID();
  const credentialVersion = 7;
  const now = new Date();
  await db.insert(user).values({
    id: userId, email: `${userId}@opaque-recovery-email-test.invalid`, updatedAt: now,
  });
  await db.insert(userCredential).values({
    id: randomUUID(), userId, authScheme: "OPAQUE",
    opaqueRecord: Buffer.from("opaque-recovery-email-record"),
    opaqueKeyId: "opaque-test-key-v1", credentialVersion, updatedAt: now,
  });
  return { userId, credentialVersion };
}

async function cleanup(f: Awaited<ReturnType<typeof fixture>>) {
  await db.transaction(async (tx) => {
    const recoveries = await tx.select({ id: opaqueAccountRecovery.id })
      .from(opaqueAccountRecovery).where(eq(opaqueAccountRecovery.userId, f.userId));
    const ids = recoveries.map((row) => row.id);
    if (ids.length) await tx.delete(opaqueAccountRecoveryToken)
      .where(inArray(opaqueAccountRecoveryToken.recoveryId, ids));
    await tx.delete(opaqueAccountRecovery).where(eq(opaqueAccountRecovery.userId, f.userId));
    await tx.delete(authSession).where(eq(authSession.userId, f.userId));
    await tx.delete(authAuditEvent).where(eq(authAuditEvent.userId, f.userId));
    await tx.delete(userCredential).where(eq(userCredential.userId, f.userId));
    await tx.delete(user).where(eq(user.id, f.userId));
  });
}

test("recovery start stores only a token digest and creates a pending email transaction", integrationOptions, async () => {
  const f = await fixture();
  try {
    const started = await startOpaqueAccountRecovery(db, { userId: f.userId });
    assert.ok(started);
    assert.equal(started.email, `${f.userId}@opaque-recovery-email-test.invalid`);
    assert.equal(started.credentialVersion, f.credentialVersion);
    assert.match(started.token, /^[0-9a-f]{64}$/);
    const [recovery] = await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, started.recoveryId)).limit(1);
    assert.ok(recovery);
    assert.equal(recovery.status, "PENDING_EMAIL");
    assert.equal(recovery.userId, f.userId);
    assert.equal(recovery.credentialVersion, f.credentialVersion);
    const [stored] = await db.select().from(opaqueAccountRecoveryToken)
      .where(eq(opaqueAccountRecoveryToken.recoveryId, started.recoveryId)).limit(1);
    assert.ok(stored);
    assert.equal(stored.tokenHash, digest(started.token));
    assert.notEqual(stored.tokenHash, started.token);
    assert.equal(stored.consumedAt, null);
    const [sessions] = await db.select({ total: count() }).from(authSession)
      .where(eq(authSession.userId, f.userId));
    assert.equal(sessions?.total, 0);
  } finally { await cleanup(f); }
});

test("email confirmation is single-use and advances only to EMAIL_VERIFIED", integrationOptions, async () => {
  const f = await fixture();
  try {
    const started = await startOpaqueAccountRecovery(db, { userId: f.userId });
    assert.ok(started);
    const confirmed = await confirmOpaqueAccountRecoveryEmail(db, started.token);
    assert.ok(confirmed);
    assert.equal(confirmed.recoveryId, started.recoveryId);
    assert.equal(confirmed.userId, f.userId);
    const [recovery] = await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, started.recoveryId)).limit(1);
    assert.ok(recovery);
    assert.equal(recovery.status, "EMAIL_VERIFIED");
    assert.ok(recovery.emailVerifiedAt);
    assert.equal(recovery.factorVerifiedAt, null);
    assert.equal(await confirmOpaqueAccountRecoveryEmail(db, started.token), null);
    const [sessions] = await db.select({ total: count() }).from(authSession)
      .where(eq(authSession.userId, f.userId));
    assert.equal(sessions?.total, 0);
  } finally { await cleanup(f); }
});

test("a new recovery request revokes the previous pending transaction", integrationOptions, async () => {
  const f = await fixture();
  try {
    const first = await startOpaqueAccountRecovery(db, { userId: f.userId });
    const second = await startOpaqueAccountRecovery(db, { userId: f.userId });
    assert.ok(first); assert.ok(second);
    assert.notEqual(first.recoveryId, second.recoveryId);
    const [previous] = await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, first.recoveryId)).limit(1);
    assert.ok(previous);
    assert.equal(previous.status, "REVOKED");
    assert.equal(await confirmOpaqueAccountRecoveryEmail(db, first.token), null);
    assert.ok(await confirmOpaqueAccountRecoveryEmail(db, second.token));
  } finally { await cleanup(f); }
});

test("email confirmation rejects expired tokens and stale credential versions", integrationOptions, async () => {
  const f = await fixture();
  try {
    const expired = await startOpaqueAccountRecovery(db, { userId: f.userId });
    assert.ok(expired);
    await db.execute(sql`UPDATE "OpaqueAccountRecoveryToken"
      SET "expiresAt" = clock_timestamp() - INTERVAL '1 minute'
      WHERE "recoveryId" = ${expired.recoveryId}::uuid`);
    assert.equal(await confirmOpaqueAccountRecoveryEmail(db, expired.token), null);
    const stale = await startOpaqueAccountRecovery(db, { userId: f.userId });
    assert.ok(stale);
    await db.update(userCredential).set({
      credentialVersion: f.credentialVersion + 1, updatedAt: new Date(),
    }).where(eq(userCredential.userId, f.userId));
    assert.equal(await confirmOpaqueAccountRecoveryEmail(db, stale.token), null);
    const [recovery] = await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.id, stale.recoveryId)).limit(1);
    assert.ok(recovery);
    assert.equal(recovery.status, "PENDING_EMAIL");
  } finally { await cleanup(f); }
});

test("concurrent email confirmation attempts have one winner", integrationOptions, async () => {
  const f = await fixture();
  try {
    const started = await startOpaqueAccountRecovery(db, { userId: f.userId });
    assert.ok(started);
    const results = await Promise.all([
      confirmOpaqueAccountRecoveryEmail(db, started.token),
      confirmOpaqueAccountRecoveryEmail(db, started.token),
    ]);
    assert.equal(results.filter(Boolean).length, 1);
    const [consumed] = await db.select({ total: count() }).from(opaqueAccountRecoveryToken)
      .where(eq(opaqueAccountRecoveryToken.recoveryId, started.recoveryId));
    assert.equal(consumed?.total, 1);
    const [audits] = await db.select({ total: count() }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, f.userId),
      eq(authAuditEvent.eventType, "OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED"),
      eq(authAuditEvent.result, "SUCCESS"),
    ));
    assert.equal(audits?.total, 1);
  } finally { await cleanup(f); }
});

test("concurrent recovery start requests serialize per user and leave only one active transaction", integrationOptions, async () => {
  const f = await fixture();
  try {
    const [first, second] = await Promise.all([
      startOpaqueAccountRecovery(db, { userId: f.userId }),
      startOpaqueAccountRecovery(db, { userId: f.userId }),
    ]);
    assert.ok(first); assert.ok(second);
    assert.notEqual(first.recoveryId, second.recoveryId);
    const recoveries = await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.userId, f.userId))
      .orderBy(asc(opaqueAccountRecovery.createdAt));
    assert.equal(recoveries.length, 2);
    assert.equal(recoveries.filter((item) => item.status === "PENDING_EMAIL").length, 1);
    assert.equal(recoveries.filter((item) => item.status === "REVOKED").length, 1);
    const active = recoveries.find((item) => item.status === "PENDING_EMAIL");
    const revoked = recoveries.find((item) => item.status === "REVOKED");
    assert.ok(active); assert.ok(revoked);
    const activeStart = [first, second].find((item) => item.recoveryId === active.id);
    const revokedStart = [first, second].find((item) => item.recoveryId === revoked.id);
    assert.ok(activeStart); assert.ok(revokedStart);
    assert.ok(await confirmOpaqueAccountRecoveryEmail(db, activeStart.token));
    assert.equal(await confirmOpaqueAccountRecoveryEmail(db, revokedStart.token), null);
    const [verified] = await db.select({ total: count() }).from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.userId, f.userId));
    assert.equal(verified?.total, 2);
    const finalRows = await db.select().from(opaqueAccountRecovery)
      .where(eq(opaqueAccountRecovery.userId, f.userId));
    assert.equal(finalRows.filter((item) => item.status === "EMAIL_VERIFIED").length, 1);
    assert.equal(finalRows.filter((item) => item.status === "REVOKED").length, 1);
  } finally { await cleanup(f); }
});
