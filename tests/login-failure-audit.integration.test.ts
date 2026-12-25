import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { db as drizzleDb } from "../lib/db/client";
import { recordLoginFailure } from "../lib/security/login-audit";
import { deleteUserFixtures } from "./helpers/delete-user-fixtures";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 45_000 };

async function withUser(run: (db: PrismaClient, userId: string) => Promise<void>) {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  try {
    await db.user.create({ data: { id: userId, email: userId + "@login-failure-audit-test.invalid" } });
    await run(db, userId);
  } finally {
    try { await deleteUserFixtures(db, userId); }
    finally { await db.$disconnect(); }
  }
}

async function installFailureTrigger(db: PrismaClient, userId: string) {
  const suffix = randomUUID().replace(/-/g, "");
  const fn = "test_login_failure_audit_abort_" + suffix;
  const trigger = "test_login_failure_audit_abort_trigger_" + suffix;
  await db.$executeRawUnsafe(
    "CREATE FUNCTION \"" + fn + "\"() RETURNS trigger LANGUAGE plpgsql AS $$ " +
    "BEGIN IF NEW.\"userId\" = '" + userId + "'::uuid AND NEW.\"eventType\" = 'LOGIN_FAILURE' " +
    "THEN RAISE EXCEPTION 'injected login failure audit persistence failure'; END IF; " +
    "RETURN NEW; END; $$",
  );
  try {
    await db.$executeRawUnsafe(
      "CREATE TRIGGER \"" + trigger + "\" BEFORE INSERT ON \"AuthAuditEvent\" FOR EACH ROW EXECUTE FUNCTION \"" + fn + "\"()",
    );
  } catch (error) {
    await db.$executeRawUnsafe("DROP FUNCTION IF EXISTS \"" + fn + "\"()");
    throw error;
  }
  return async () => {
    try { await db.$executeRawUnsafe("DROP TRIGGER IF EXISTS \"" + trigger + "\" ON \"AuthAuditEvent\""); }
    finally { await db.$executeRawUnsafe("DROP FUNCTION IF EXISTS \"" + fn + "\"()"); }
  };
}

test("legacy and OPAQUE login failures are recorded without account identifiers in metadata", integrationOptions, async () => {
  await withUser(async (db, userId) => {
    const knownId = await recordLoginFailure(drizzleDb, { userId, method: "LEGACY_SCRYPT", reasonCode: "INVALID_CREDENTIALS" });
    const anonymousId = await recordLoginFailure(drizzleDb, { userId: null, method: "OPAQUE", reasonCode: "ACCOUNT_NOT_FOUND" });
    assert.ok(knownId);
    assert.ok(anonymousId);
    try {
      const [known, anonymous] = await Promise.all([
        db.authAuditEvent.findUniqueOrThrow({ where: { id: knownId } }),
        db.authAuditEvent.findUniqueOrThrow({ where: { id: anonymousId } }),
      ]);
      assert.equal(known.result, "FAILURE");
      assert.deepEqual(known.metadata, { method: "LEGACY_SCRYPT", reasonCode: "INVALID_CREDENTIALS" });
      assert.equal(anonymous.result, "FAILURE");
      assert.deepEqual(anonymous.metadata, { method: "OPAQUE", reasonCode: "ACCOUNT_NOT_FOUND" });
      assert.equal(JSON.stringify([known.metadata, anonymous.metadata]).includes("@login-failure-audit-test.invalid"), false);
    } finally {
      // Unknown-account events have no userId and therefore are not part of
      // deleteUserFixtures' user-scoped cleanup.
      await db.authAuditEvent.deleteMany({ where: { id: anonymousId } });
    }
  });
});

test("login failure audit storage errors do not escape into authentication handling", integrationOptions, async () => {
  await withUser(async (db, userId) => {
    let removeTrigger: (() => Promise<void>) | undefined;
    try {
      removeTrigger = await installFailureTrigger(db, userId);
      assert.equal(await recordLoginFailure(drizzleDb, {
        userId, method: "LEGACY_SCRYPT", reasonCode: "INVALID_CREDENTIALS",
      }), null);
      assert.equal(await db.authAuditEvent.count({ where: { userId, eventType: "LOGIN_FAILURE" } }), 0);
    } finally {
      await removeTrigger?.();
    }
  });
});
