import { createUserWithCredential, createUserWithCredentialInTransaction, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import type { DatabaseTransaction } from "../lib/db/client";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { and, eq, sql } from "drizzle-orm";
import { authAuditEvent, opaqueRecoveryCode, userCredential } from "../lib/db/schema";
import { hashOpaqueRecoveryCode } from "../lib/security/opaque-recovery-code";
import { db as drizzleDb } from "../lib/db/client";
import { replaceOpaqueRecoveryCodeSet } from "../lib/security/opaque-recovery-code-store";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = {
  skip: !databaseUrl,
  timeout: 45_000,
};

async function withOpaqueCredential(
  run: (ids: { userId: string; credentialVersion: number }) => Promise<void>,
) {
  if (!databaseUrl) return;
  const userId = randomUUID();
  const credentialVersion = 7;

  try {
    await createUserWithCredential( {
      id: userId,
      email: `${userId}@opaque-recovery-code-test.invalid`,
    }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("opaque-record-fixture"),
      opaqueKeyId: "opaque-test-key-v1",
      credentialVersion,
    });
    await run({ userId, credentialVersion });
  } finally {
    await deleteUserFixtures( userId);
  }
}

async function createOpaqueCredentialInTransaction(tx: DatabaseTransaction) {
  const userId = randomUUID();
  const credentialVersion = 7;
  await createUserWithCredentialInTransaction(tx, {
    id: userId,
    email: `${userId}@opaque-recovery-code-test.invalid`,
  }, {
    authScheme: "OPAQUE",
    opaqueRecord: Buffer.from("opaque-record-fixture"),
    opaqueKeyId: "opaque-test-key-v1",
    credentialVersion,
  });
  return { userId, credentialVersion };
}

test("initial recovery code issuance persists only ten digests", integrationOptions, async () => {
  await withRollbackTransaction(async (tx) => {
    const ids = await createOpaqueCredentialInTransaction(tx);
    const result = await replaceOpaqueRecoveryCodeSet(
      tx,
      { ...ids, mode: "INITIAL" },
      async (tx, authorization) => {
        assert.equal(authorization.userId, ids.userId);
        assert.equal(authorization.credentialVersion, ids.credentialVersion);
        const rows = await tx.select({ id: userCredential.id }).from(userCredential)
          .where(eq(userCredential.userId, ids.userId));
        assert.equal(rows.length, 1);
        return true;
      },
    );

    assert.ok(result);
    assert.equal(result.codes.length, 10);
    assert.equal(new Set(result.codes).size, 10);

    const stored = await tx.select().from(opaqueRecoveryCode).where(and(
      eq(opaqueRecoveryCode.userId, ids.userId), eq(opaqueRecoveryCode.credentialVersion, ids.credentialVersion),
    ));
    assert.equal(stored.length, 10);
    assert.deepEqual(
      new Set(stored.map((row) => row.codeHash)),
      new Set(result.codes.map(hashOpaqueRecoveryCode)),
    );
    for (const code of result.codes) {
      assert.equal(stored.some((row) => row.codeHash === code), false);
    }
    assert.ok(stored.every((row) => row.consumedAt === null && row.revokedAt === null));

    const auditRows = await drizzleDb.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODES_CREATED"),
    ));
    const audit = requiredAt(auditRows, 0);
    assert.deepEqual(audit.metadata, {
      credentialVersion: ids.credentialVersion,
      codeCount: 10,
    });
  });
});

test("initial issuance cannot silently recreate an existing recovery code set", integrationOptions, async () => {
  await withRollbackTransaction(async (tx) => {
    const ids = await createOpaqueCredentialInTransaction(tx);
    await replaceOpaqueRecoveryCodeSet(tx, { ...ids, mode: "INITIAL" }, async () => true);
    let authorizationCalled = false;

    const duplicate = await replaceOpaqueRecoveryCodeSet(
      tx,
      { ...ids, mode: "INITIAL" },
      async () => {
        authorizationCalled = true;
        return true;
      },
    );

    assert.equal(duplicate, null);
    assert.equal(authorizationCalled, false);
    const stored = await tx.select({ id: opaqueRecoveryCode.id }).from(opaqueRecoveryCode).where(and(
      eq(opaqueRecoveryCode.userId, ids.userId), eq(opaqueRecoveryCode.credentialVersion, ids.credentialVersion),
    ));
    assert.equal(stored.length, 10);
  });
});

test("rotation revokes the previous set and stores a fresh set atomically", integrationOptions, async () => {
  await withRollbackTransaction(async (tx) => {
    const ids = await createOpaqueCredentialInTransaction(tx);
    const initial = await replaceOpaqueRecoveryCodeSet(
      tx, { ...ids, mode: "INITIAL" }, async () => true,
    );
    assert.ok(initial);

    const rotated = await replaceOpaqueRecoveryCodeSet(
      tx, { ...ids, mode: "ROTATE" }, async () => true,
    );
    assert.ok(rotated);
    assert.equal(rotated.codes.length, 10);
    assert.equal(new Set(rotated.codes).size, 10);
    assert.equal(rotated.codes.some((code) => initial.codes.includes(code)), false);

    const rows = await tx.select().from(opaqueRecoveryCode).where(and(
      eq(opaqueRecoveryCode.userId, ids.userId), eq(opaqueRecoveryCode.credentialVersion, ids.credentialVersion),
    ));
    assert.equal(rows.length, 20);
    assert.equal(rows.filter((row) => row.revokedAt === null && row.consumedAt === null).length, 10);
    assert.equal(rows.filter((row) => row.revokedAt !== null).length, 10);
    assert.deepEqual(
      new Set(rows.filter((row) => row.revokedAt === null).map((row) => row.codeHash)),
      new Set(rotated.codes.map(hashOpaqueRecoveryCode)),
    );
    const rotationAudits = await tx.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODES_ROTATED"),
      eq(authAuditEvent.result, "SUCCESS"),
    ));
    assert.equal(rotationAudits.length, 1);
  });
});

test("stale credential versions and failed fresh proofs cannot issue recovery codes", integrationOptions, async () => {
  await withRollbackTransaction(async (tx) => {
    const ids = await createOpaqueCredentialInTransaction(tx);
    let staleAuthorizationCalled = false;
    const stale = await replaceOpaqueRecoveryCodeSet(
      tx,
      { userId: ids.userId, credentialVersion: ids.credentialVersion + 1, mode: "INITIAL" },
      async () => {
        staleAuthorizationCalled = true;
        return true;
      },
    );
    assert.equal(stale, null);
    assert.equal(staleAuthorizationCalled, false);

    const unauthorized = await replaceOpaqueRecoveryCodeSet(
      tx,
      { ...ids, mode: "INITIAL" },
      async () => false,
    );
    assert.equal(unauthorized, null);
    const stored = await tx.select({ id: opaqueRecoveryCode.id }).from(opaqueRecoveryCode)
      .where(eq(opaqueRecoveryCode.userId, ids.userId));
    assert.equal(stored.length, 0);
  });
});

test("concurrent rotations using the same one-time proof allow only one winner", integrationOptions, async () => {
  await withOpaqueCredential(async (ids) => {
    await replaceOpaqueRecoveryCodeSet(drizzleDb, { ...ids, mode: "INITIAL" }, async () => true);
    let proofAvailable = true;
    const consumeSameProof = async () => {
      if (!proofAvailable) return false;
      proofAvailable = false;
      return true;
    };

    const results = await Promise.all([
      replaceOpaqueRecoveryCodeSet(drizzleDb, { ...ids, mode: "ROTATE" }, consumeSameProof),
      replaceOpaqueRecoveryCodeSet(drizzleDb, { ...ids, mode: "ROTATE" }, consumeSameProof),
    ]);
    assert.equal(results.filter(Boolean).length, 1);

    const rows = await drizzleDb.select().from(opaqueRecoveryCode).where(and(
      eq(opaqueRecoveryCode.userId, ids.userId), eq(opaqueRecoveryCode.credentialVersion, ids.credentialVersion),
    ));
    assert.equal(rows.filter((row) => row.revokedAt === null && row.consumedAt === null).length, 10);
    const rotationAudits = await drizzleDb.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODES_ROTATED"),
      eq(authAuditEvent.result, "SUCCESS"),
    ));
    assert.equal(rotationAudits.length, 1);
  });
});

async function installAuditFailureTrigger(db: DatabaseTransaction, userId: string, eventType: string) {
  const suffix = randomUUID().replace(/-/g, "");
  const functionName = "test_recovery_code_audit_abort_" + suffix;
  const triggerName = "test_recovery_code_audit_abort_trigger_" + suffix;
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
  await db.execute(sql.raw(`CREATE TRIGGER "${triggerName}" BEFORE INSERT ON "AuthAuditEvent" FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`));
}

test("recovery code issuance rolls back code digests when audit persistence fails", integrationOptions, async () => {
  await withRollbackTransaction(async (tx) => {
    const ids = await createOpaqueCredentialInTransaction(tx);
    await installAuditFailureTrigger(tx, ids.userId, "OPAQUE_RECOVERY_CODES_CREATED");
    await assert.rejects(replaceOpaqueRecoveryCodeSet(tx, { ...ids, mode: "INITIAL" }, async () => true));
    const [codes, audits] = await Promise.all([
      tx.select({ id: opaqueRecoveryCode.id }).from(opaqueRecoveryCode).where(and(
        eq(opaqueRecoveryCode.userId, ids.userId), eq(opaqueRecoveryCode.credentialVersion, ids.credentialVersion),
      )),
      tx.select({ id: authAuditEvent.id }).from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "OPAQUE_RECOVERY_CODES_CREATED"),
      )),
    ]);
    assert.equal(codes.length, 0);
    assert.equal(audits.length, 0);
  });
});

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  assert.ok(value, `Expected a value at index ${index}`);
  return value;
}
