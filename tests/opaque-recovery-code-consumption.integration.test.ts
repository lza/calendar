import { createUserWithCredentialInTransaction, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import type { DatabaseTransaction } from "../lib/db/client";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { and, eq, sql } from "drizzle-orm";
import { authAuditEvent, opaqueAccountRecovery, opaqueRecoveryCode, userCredential } from "../lib/db/schema";
import { replaceOpaqueRecoveryCodeSet } from "../lib/security/opaque-recovery-code-store";
import { db as drizzleDb } from "../lib/db/client";
import { consumeOpaqueRecoveryCode, consumeOpaqueRecoveryCodeForTransaction } from "../lib/security/opaque-recovery-code-consumption";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = {
  skip: !databaseUrl,
  timeout: 45_000,
};

async function createRecoveryFixture(transaction?: DatabaseTransaction) {
  if (!databaseUrl) throw new Error("AUTH_PERSISTENCE_TEST_DATABASE_URL is required");
  const db = transaction ?? drizzleDb;
  const userId = randomUUID();
  const recoveryId = randomUUID();
  const credentialVersion = 11;

  await createUserWithCredentialInTransaction(db, {
    id: userId,
    email: `${userId}@opaque-recovery-consumption-test.invalid`,
  }, {
    authScheme: "OPAQUE",
    opaqueRecord: Buffer.from("opaque-record-fixture"),
    opaqueKeyId: "opaque-test-key-v1",
    credentialVersion,
  });

  try {
    await db.insert(opaqueAccountRecovery).values({ id: recoveryId, userId, credentialVersion, status: "EMAIL_VERIFIED", expiresAt: sql<Date>`clock_timestamp() + interval '10 minutes'`, emailVerifiedAt: new Date(), updatedAt: new Date() });
    // Use PostgreSQL's clock for timestamptz fixtures. The adapter's Date
    // parameter serialization can otherwise inherit a local UTC+8 offset.
    const issued = await replaceOpaqueRecoveryCodeSet(
      db,
      { userId, credentialVersion, mode: "INITIAL" },
      async () => true,
    );
    assert.ok(issued);
    return { db, userId, recoveryId, credentialVersion, codes: issued.codes, transactional: Boolean(transaction) };
  } catch (error) {
    if (!transaction) await deleteUserFixtures(userId);
    
    throw error;
  }
}

async function closeFixture(fixture: Awaited<ReturnType<typeof createRecoveryFixture>>) {
  if (!fixture.transactional) await deleteUserFixtures(fixture.userId);
  
}

test("valid recovery code is consumed once and advances the recovery transaction", integrationOptions, async () => {
  await withRollbackTransaction(async (tx) => {
    const fixture = await createRecoveryFixture(tx);

    // Assert each persisted precondition independently before exercising the
    // service. This makes a fixture/schema mismatch fail at its exact boundary.
    const credential = await fixture.db.select().from(userCredential).where(eq(userCredential.userId, fixture.userId)).then((rows) => requiredAt(rows, 0));
    assert.equal(credential.authScheme, "OPAQUE", "fixture credential scheme");
    assert.equal(credential.credentialVersion, fixture.credentialVersion, "fixture credential version");
    assert.ok(credential.opaqueRecord, "fixture OPAQUE record");
    assert.ok(credential.opaqueKeyId, "fixture OPAQUE key id");

    const recoveryBefore = await fixture.db.select().from(opaqueAccountRecovery).where(eq(opaqueAccountRecovery.id, fixture.recoveryId)).then((rows) => requiredAt(rows, 0));
    assert.equal(recoveryBefore.userId, fixture.userId, "recovery owner");
    assert.equal(recoveryBefore.status, "EMAIL_VERIFIED", "recovery status");
    assert.equal(recoveryBefore.credentialVersion, fixture.credentialVersion, "recovery credential version");
    assert.ok(recoveryBefore.expiresAt.getTime() > Date.now(), "recovery expiry");

    const expectedHash = (await import("../lib/security/opaque-recovery-code"))
      .hashOpaqueRecoveryCode(requiredAt(fixture.codes, 0));
    const storedCode = await fixture.db.select().from(opaqueRecoveryCode).where(and(eq(opaqueRecoveryCode.userId, fixture.userId), eq(opaqueRecoveryCode.credentialVersion, fixture.credentialVersion), eq(opaqueRecoveryCode.codeHash, expectedHash), sql`"consumedAt" IS NULL`, sql`"revokedAt" IS NULL`)).then((rows) => rows[0]);
    assert.ok(storedCode, "matching unused recovery-code digest must exist");

    const diagnostics: { rejectionReason?: string } = {};
    const accepted = await consumeOpaqueRecoveryCode(fixture.db, {
      userId: fixture.userId,
      recoveryId: fixture.recoveryId,
      credentialVersion: fixture.credentialVersion,
      code: requiredAt(fixture.codes, 0),
    }, diagnostics);
    assert.equal(accepted, true, diagnostics.rejectionReason ?? "unexpected recovery-code rejection");

    const recovery = await fixture.db.select().from(opaqueAccountRecovery).where(eq(opaqueAccountRecovery.id, fixture.recoveryId)).then((rows) => requiredAt(rows, 0));
    assert.equal(recovery.status, "FACTOR_VERIFIED");
    assert.ok(recovery.factorVerifiedAt);

    const row = await fixture.db.select().from(opaqueRecoveryCode).where(and(eq(opaqueRecoveryCode.userId, fixture.userId), eq(opaqueRecoveryCode.consumedByRecoveryId, fixture.recoveryId))).then((rows) => requiredAt(rows, 0));
    assert.ok(row.consumedAt);
    assert.equal(row.codeHash === requiredAt(fixture.codes, 0), false);

    const auditCount = await (await fixture.db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(eq(authAuditEvent.userId, fixture.userId), eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODE_CONSUMED")))).length;
    assert.equal(auditCount, 1);

  });
});

test("a consumed recovery code cannot be replayed", integrationOptions, async () => {
  await withRollbackTransaction(async (tx) => {
    const fixture = await createRecoveryFixture(tx);

    const input = {
      userId: fixture.userId,
      recoveryId: fixture.recoveryId,
      credentialVersion: fixture.credentialVersion,
      code: requiredAt(fixture.codes, 0),
    };
    assert.equal(await consumeOpaqueRecoveryCode(drizzleDb, input), true);
    assert.equal(await consumeOpaqueRecoveryCode(drizzleDb, input), false);
    assert.equal(await (await fixture.db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(eq(authAuditEvent.userId, fixture.userId), eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODE_CONSUMED")))).length, 1);

  });
});

test("wrong-user, malformed, and stale-version recovery codes are rejected", integrationOptions, async () => {
  const fixture = await createRecoveryFixture();
  const otherUserId = randomUUID();
  const otherRecoveryId = randomUUID();
  try {
    await createUserWithCredentialInTransaction(fixture.db, {
      id: otherUserId,
      email: `${otherUserId}@opaque-recovery-consumption-test.invalid`,
    }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("other-opaque-record"),
      opaqueKeyId: "opaque-test-key-v1",
      credentialVersion: fixture.credentialVersion,
    });
    await fixture.db.insert(opaqueAccountRecovery).values({ id: otherRecoveryId, userId: otherUserId, credentialVersion: fixture.credentialVersion, status: "EMAIL_VERIFIED", expiresAt: sql<Date>`clock_timestamp() + interval '10 minutes'`, emailVerifiedAt: new Date(), updatedAt: new Date() });

    assert.equal(await consumeOpaqueRecoveryCode(drizzleDb, {
      userId: otherUserId,
      recoveryId: otherRecoveryId,
      credentialVersion: fixture.credentialVersion,
      code: requiredAt(fixture.codes, 0),
    }), false);

    // A recovery transaction owned by another user must not be attached to
    // this user's recovery code, even without a database trigger/FK.
    assert.equal(await consumeOpaqueRecoveryCode(drizzleDb, {
      userId: fixture.userId,
      recoveryId: otherRecoveryId,
      credentialVersion: fixture.credentialVersion,
      code: requiredAt(fixture.codes, 0),
    }), false);

    assert.equal(await consumeOpaqueRecoveryCode(drizzleDb, {
      userId: fixture.userId,
      recoveryId: fixture.recoveryId,
      credentialVersion: fixture.credentialVersion,
      code: "NOT-A-VALID-RECOVERY-CODE",
    }), false);

    assert.equal(await consumeOpaqueRecoveryCode(drizzleDb, {
      userId: fixture.userId,
      recoveryId: fixture.recoveryId,
      credentialVersion: fixture.credentialVersion + 1,
      code: requiredAt(fixture.codes, 0),
    }), false);

    assert.equal(await (await fixture.db.select({ id: opaqueRecoveryCode.id }).from(opaqueRecoveryCode).where(and(eq(opaqueRecoveryCode.userId, fixture.userId), sql`"consumedAt" IS NOT NULL`))).length, 0);
  } finally {
    await deleteUserFixtures( otherUserId);
    await closeFixture(fixture);
  }
});

test("expired or non-email-verified recovery transactions cannot consume a code", integrationOptions, async () => {
  await withRollbackTransaction(async (tx) => {
    const fixture = await createRecoveryFixture(tx);

    await fixture.db.update(opaqueAccountRecovery).set({ expiresAt: sql<Date>`clock_timestamp() - interval '1 minute'` }).where(eq(opaqueAccountRecovery.id, fixture.recoveryId));
    assert.equal(await consumeOpaqueRecoveryCode(drizzleDb, {
      userId: fixture.userId,
      recoveryId: fixture.recoveryId,
      credentialVersion: fixture.credentialVersion,
      code: requiredAt(fixture.codes, 0),
    }), false);

    await fixture.db.update(opaqueAccountRecovery).set({ expiresAt: sql<Date>`clock_timestamp() + interval '10 minutes'`, status: "PENDING_EMAIL" }).where(eq(opaqueAccountRecovery.id, fixture.recoveryId));
    assert.equal(await consumeOpaqueRecoveryCode(drizzleDb, {
      userId: fixture.userId,
      recoveryId: fixture.recoveryId,
      credentialVersion: fixture.credentialVersion,
      code: requiredAt(fixture.codes, 0),
    }), false);
    assert.equal(await (await fixture.db.select({ id: opaqueRecoveryCode.id }).from(opaqueRecoveryCode).where(and(eq(opaqueRecoveryCode.userId, fixture.userId), sql`"consumedAt" IS NOT NULL`))).length, 0);

  });
});

test("concurrent attempts to consume the same recovery code have one winner", integrationOptions, async () => {
  await withRollbackTransaction(async (tx) => {
    const fixture = await createRecoveryFixture(tx);

    const input = {
      userId: fixture.userId,
      recoveryId: fixture.recoveryId,
      credentialVersion: fixture.credentialVersion,
      code: requiredAt(fixture.codes, 0),
    };
    const results = await Promise.all([
      consumeOpaqueRecoveryCode(drizzleDb, input),
      consumeOpaqueRecoveryCode(drizzleDb, input),
    ]);
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(await (await fixture.db.select({ id: opaqueRecoveryCode.id }).from(opaqueRecoveryCode).where(and(eq(opaqueRecoveryCode.userId, fixture.userId), sql`"consumedAt" IS NOT NULL`))).length, 1);
    assert.equal(await (await fixture.db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(eq(authAuditEvent.userId, fixture.userId), eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODE_CONSUMED")))).length, 1);

  });
});


test("recovery code transaction lookup derives its owner and version server-side", integrationOptions, async () => {
  await withRollbackTransaction(async (tx) => {
    const fixture = await createRecoveryFixture(tx);

    assert.equal(await consumeOpaqueRecoveryCodeForTransaction(fixture.db, {
      recoveryId: fixture.recoveryId,
      code: requiredAt(fixture.codes, 0),
    }), true);

    const recovery = await fixture.db.select().from(opaqueAccountRecovery).where(eq(opaqueAccountRecovery.id, fixture.recoveryId)).then((rows) => requiredAt(rows, 0));
    assert.equal(recovery.userId, fixture.userId);
    assert.equal(recovery.credentialVersion, fixture.credentialVersion);
    assert.equal(recovery.status, "FACTOR_VERIFIED");

    assert.equal(await consumeOpaqueRecoveryCodeForTransaction(drizzleDb, {
      recoveryId: randomUUID(),
      code: requiredAt(fixture.codes, 1),
    }), false);
    assert.equal(await consumeOpaqueRecoveryCodeForTransaction(drizzleDb, {
      recoveryId: "not-a-uuid",
      code: requiredAt(fixture.codes, 1),
    }), false);
    assert.equal(await (await fixture.db.select({ id: opaqueRecoveryCode.id }).from(opaqueRecoveryCode).where(and(eq(opaqueRecoveryCode.userId, fixture.userId), sql`"consumedAt" IS NOT NULL`))).length, 1);

  });
});

async function installAuditFailureTrigger(db: typeof drizzleDb, userId: string, eventType: string) {
  const suffix = randomUUID().replace(/-/g, "");
  const functionName = "test_recovery_consume_audit_abort_" + suffix;
  const triggerName = "test_recovery_consume_audit_abort_trigger_" + suffix;
  const condition = `NEW."userId" = '${userId}'::uuid AND NEW."eventType" = '${eventType}'`;
  await db.execute(sql.raw([
    `CREATE FUNCTION "${functionName}"() RETURNS trigger`,
    "LANGUAGE plpgsql AS $$",
    "BEGIN",
    `  IF ${condition} THEN RAISE EXCEPTION 'injected recovery-code audit persistence failure'; END IF;`,
    "  RETURN NEW;",
    "END;",
    "$$"
  ].join("\n")));
  try {
    await db.execute(sql.raw(`CREATE TRIGGER "${triggerName}" BEFORE INSERT ON "AuthAuditEvent" FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`));
  } catch (error) {
    await db.execute(sql.raw(`DROP FUNCTION IF EXISTS "${functionName}"()`));
    throw error;
  }
  return async () => {
    try { await db.execute(sql.raw(`DROP TRIGGER IF EXISTS "${triggerName}" ON "AuthAuditEvent"`)); }
    finally { await db.execute(sql.raw(`DROP FUNCTION IF EXISTS "${functionName}"()`)); }
  };
}
test("recovery code consumption rolls back code consumption and factor transition when audit persistence fails", integrationOptions, async () => {
  const fixture = await createRecoveryFixture();
  let removeTrigger: (() => Promise<void>) | undefined;
  try {
    removeTrigger = await installAuditFailureTrigger(fixture.db, fixture.userId, "OPAQUE_RECOVERY_CODE_CONSUMED");
    await assert.rejects(consumeOpaqueRecoveryCode(drizzleDb, {
      userId: fixture.userId, recoveryId: fixture.recoveryId,
      credentialVersion: fixture.credentialVersion, code: requiredAt(fixture.codes, 0),
    }));
    const { hashOpaqueRecoveryCode } = await import("../lib/security/opaque-recovery-code");
    const code = await fixture.db.select().from(opaqueRecoveryCode).where(and(eq(opaqueRecoveryCode.userId, fixture.userId), eq(opaqueRecoveryCode.codeHash, hashOpaqueRecoveryCode(requiredAt(fixture.codes, 0))))).then((rows) => requiredAt(rows, 0));
    assert.equal(code.consumedAt, null);
    assert.equal(code.consumedByRecoveryId, null);
    const recovery = await fixture.db.select().from(opaqueAccountRecovery).where(eq(opaqueAccountRecovery.id, fixture.recoveryId)).then((rows) => requiredAt(rows, 0));
    assert.equal(recovery.status, "EMAIL_VERIFIED");
    assert.equal(recovery.factorVerifiedAt, null);
    assert.equal(await (await fixture.db.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(eq(authAuditEvent.userId, fixture.userId), eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODE_CONSUMED")))).length, 0);
  } finally {
    try { await removeTrigger?.(); }
    finally { await closeFixture(fixture); }
  }
});


function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
