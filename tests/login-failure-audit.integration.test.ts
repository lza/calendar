import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { test } from "node:test";
import { db } from "../lib/db/client";
import { authAuditEvent, user } from "../lib/db/schema";
import { recordLoginFailure } from "../lib/security/login-audit";
import { deleteUserFixtures } from "./helpers/delete-user-fixtures";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

async function withUser(run: (userId: string) => Promise<void>) {
  if (!databaseUrl) return;
  const userId = randomUUID();
  try {
    await db.insert(user).values({
      id: userId,
      email: userId + "@login-failure-audit-test.invalid",
      updatedAt: new Date(),
    });
    await run(userId);
  } finally {
    await deleteUserFixtures(undefined, userId);
  }
}

async function installFailureTrigger(userId: string) {
  const suffix = randomUUID().replace(/-/g, "");
  const fn = "test_login_failure_audit_abort_" + suffix;
  const trigger = "test_login_failure_audit_abort_trigger_" + suffix;
  await db.execute(sql.raw(
    'CREATE FUNCTION "' + fn + '"() RETURNS trigger LANGUAGE plpgsql AS $$ ' +
    "BEGIN IF NEW.\"userId\" = '" + userId + "'::uuid AND NEW.\"eventType\" = 'LOGIN_FAILURE' " +
    "THEN RAISE EXCEPTION 'injected login failure audit persistence failure'; END IF; " +
    "RETURN NEW; END; $$",
  ));
  try {
    await db.execute(sql.raw(
      'CREATE TRIGGER "' + trigger + '" BEFORE INSERT ON "AuthAuditEvent" FOR EACH ROW EXECUTE FUNCTION "' + fn + '"()',
    ));
  } catch (error) {
    await db.execute(sql.raw('DROP FUNCTION IF EXISTS "' + fn + '"()'));
    throw error;
  }
  return async () => {
    try { await db.execute(sql.raw('DROP TRIGGER IF EXISTS "' + trigger + '" ON "AuthAuditEvent"')); }
    finally { await db.execute(sql.raw('DROP FUNCTION IF EXISTS "' + fn + '"()')); }
  };
}

test("legacy and OPAQUE login failures are recorded without account identifiers in metadata", integrationOptions, async () => {
  await withUser(async (userId) => {
    const knownId = await recordLoginFailure(db, { userId, method: "LEGACY_SCRYPT", reasonCode: "INVALID_CREDENTIALS" });
    const anonymousId = await recordLoginFailure(db, { userId: null, method: "OPAQUE", reasonCode: "ACCOUNT_NOT_FOUND" });
    assert.ok(knownId);
    assert.ok(anonymousId);
    const [knownRows, anonymousRows] = await Promise.all([
      db.select().from(authAuditEvent).where(eq(authAuditEvent.id, knownId)),
      db.select().from(authAuditEvent).where(eq(authAuditEvent.id, anonymousId)),
    ]);
    const known = knownRows[0], anonymous = anonymousRows[0];
    assert.ok(known && anonymous);
    assert.equal(known.result, "FAILURE");
    assert.deepEqual(known.metadata, { method: "LEGACY_SCRYPT", reasonCode: "INVALID_CREDENTIALS" });
    assert.equal(anonymous.result, "FAILURE");
    assert.deepEqual(anonymous.metadata, { method: "OPAQUE", reasonCode: "ACCOUNT_NOT_FOUND" });
    assert.equal(JSON.stringify([known.metadata, anonymous.metadata]).includes("@login-failure-audit-test.invalid"), false);
    // Unknown-account events have no userId and therefore need explicit cleanup.
    await db.delete(authAuditEvent).where(eq(authAuditEvent.id, anonymousId));
  });
});

test("login failure audit storage errors do not escape into authentication handling", integrationOptions, async () => {
  await withUser(async (userId) => {
    let removeTrigger: (() => Promise<void>) | undefined;
    try {
      removeTrigger = await installFailureTrigger(userId);
      assert.equal(await recordLoginFailure(db, {
        userId, method: "LEGACY_SCRYPT", reasonCode: "INVALID_CREDENTIALS",
      }), null);
      const rows = await db.select({ id: authAuditEvent.id }).from(authAuditEvent)
        .where(sql`${authAuditEvent.userId} = ${userId}::uuid AND ${authAuditEvent.eventType} = 'LOGIN_FAILURE'`);
      assert.equal(rows.length, 0);
    } finally {
      await removeTrigger?.();
    }
  });
});
