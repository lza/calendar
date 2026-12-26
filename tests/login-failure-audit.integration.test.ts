import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { test } from "node:test";
import { type DatabaseTransaction } from "../lib/db/client";
import { authAuditEvent, user } from "../lib/db/schema";
import { recordLoginFailure } from "../lib/security/login-audit";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

async function withUser(run: (tx: DatabaseTransaction, userId: string) => Promise<void>) {
  if (!databaseUrl) return;
  await withRollbackTransaction(async (tx) => {
    const userId = randomUUID();
    await tx.insert(user).values({
      id: userId,
      email: userId + "@login-failure-audit-test.invalid",
      updatedAt: new Date(),
    });
    await run(tx, userId);
  });
}

async function installFailureTrigger(tx: DatabaseTransaction, userId: string) {
  const suffix = randomUUID().replace(/-/g, "");
  const fn = "test_login_failure_audit_abort_" + suffix;
  const trigger = "test_login_failure_audit_abort_trigger_" + suffix;
  await tx.execute(sql.raw(`
    CREATE FUNCTION "${fn}"() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW."userId" = '${userId}'::uuid AND NEW."eventType" = 'LOGIN_FAILURE' THEN
        RAISE EXCEPTION 'injected login failure audit persistence failure';
      END IF;
      RETURN NEW;
    END;
    $$`));
  await tx.execute(sql.raw(`
    CREATE TRIGGER "${trigger}" BEFORE INSERT ON "AuthAuditEvent"
    FOR EACH ROW EXECUTE FUNCTION "${fn}"()
  `));
}

test("legacy and OPAQUE login failures are recorded without account identifiers in metadata", integrationOptions, async () => {
  await withUser(async (tx, userId) => {
    const knownId = await recordLoginFailure(tx, { userId, method: "LEGACY_SCRYPT", reasonCode: "INVALID_CREDENTIALS" });
    const anonymousId = await recordLoginFailure(tx, { userId: null, method: "OPAQUE", reasonCode: "ACCOUNT_NOT_FOUND" });
    assert.ok(knownId);
    assert.ok(anonymousId);
    const [knownRows, anonymousRows] = await Promise.all([
      tx.select().from(authAuditEvent).where(eq(authAuditEvent.id, knownId)),
      tx.select().from(authAuditEvent).where(eq(authAuditEvent.id, anonymousId)),
    ]);
    const known = knownRows[0], anonymous = anonymousRows[0];
    assert.ok(known && anonymous);
    assert.equal(known.result, "FAILURE");
    assert.deepEqual(known.metadata, { method: "LEGACY_SCRYPT", reasonCode: "INVALID_CREDENTIALS" });
    assert.equal(anonymous.result, "FAILURE");
    assert.deepEqual(anonymous.metadata, { method: "OPAQUE", reasonCode: "ACCOUNT_NOT_FOUND" });
    assert.equal(JSON.stringify([known.metadata, anonymous.metadata]).includes("@login-failure-audit-test.invalid"), false);
  });
});

test("login failure audit storage errors do not escape into authentication handling", integrationOptions, async () => {
  await withUser(async (tx, userId) => {
    await installFailureTrigger(tx, userId);
    assert.equal(await recordLoginFailure(tx, {
      userId, method: "LEGACY_SCRYPT", reasonCode: "INVALID_CREDENTIALS",
    }), null);
    const rows = await tx.select({ id: authAuditEvent.id }).from(authAuditEvent)
      .where(sql`${authAuditEvent.userId} = ${userId}::uuid AND ${authAuditEvent.eventType} = 'LOGIN_FAILURE'`);
    assert.equal(rows.length, 0);
  });
});
