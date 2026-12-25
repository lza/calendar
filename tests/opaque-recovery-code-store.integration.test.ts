import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { hashOpaqueRecoveryCode } from "../lib/security/opaque-recovery-code";
import { db as drizzleDb } from "../lib/db/client";
import { eq } from "drizzle-orm";
import { userCredential } from "../lib/db/schema";
import { replaceOpaqueRecoveryCodeSet } from "../lib/security/opaque-recovery-code-store";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = {
  skip: !databaseUrl,
  timeout: 45_000,
};

async function withOpaqueCredential(
  run: (db: PrismaClient, ids: { userId: string; credentialVersion: number }) => Promise<void>,
) {
  if (!databaseUrl) return;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const userId = randomUUID();
  const credentialVersion = 7;

  try {
    await createUserWithCredential(db, {
      id: userId,
      email: `${userId}@opaque-recovery-code-test.invalid`,
    }, {
      authScheme: "OPAQUE",
      opaqueRecord: Buffer.from("opaque-record-fixture"),
      opaqueKeyId: "opaque-test-key-v1",
      credentialVersion,
    });
    await run(db, { userId, credentialVersion });
  } finally {
    await deleteUserFixtures(db, userId);
    await db.$disconnect();
  }
}

test("initial recovery code issuance persists only ten digests", integrationOptions, async () => {
  await withOpaqueCredential(async (db, ids) => {
    const result = await replaceOpaqueRecoveryCodeSet(
      drizzleDb,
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

    const stored = await db.opaqueRecoveryCode.findMany({
      where: { userId: ids.userId, credentialVersion: ids.credentialVersion },
    });
    assert.equal(stored.length, 10);
    assert.deepEqual(
      new Set(stored.map((row) => row.codeHash)),
      new Set(result.codes.map(hashOpaqueRecoveryCode)),
    );
    for (const code of result.codes) {
      assert.equal(stored.some((row) => row.codeHash === code), false);
    }
    assert.ok(stored.every((row) => row.consumedAt === null && row.revokedAt === null));

    const audit = await db.authAuditEvent.findFirstOrThrow({
      where: { userId: ids.userId, eventType: "OPAQUE_RECOVERY_CODES_CREATED" },
    });
    assert.deepEqual(audit.metadata, {
      credentialVersion: ids.credentialVersion,
      codeCount: 10,
    });
  });
});

test("initial issuance cannot silently recreate an existing recovery code set", integrationOptions, async () => {
  await withOpaqueCredential(async (db, ids) => {
    await replaceOpaqueRecoveryCodeSet(drizzleDb, { ...ids, mode: "INITIAL" }, async () => true);
    let authorizationCalled = false;

    const duplicate = await replaceOpaqueRecoveryCodeSet(
      drizzleDb,
      { ...ids, mode: "INITIAL" },
      async () => {
        authorizationCalled = true;
        return true;
      },
    );

    assert.equal(duplicate, null);
    assert.equal(authorizationCalled, false);
    assert.equal(await db.opaqueRecoveryCode.count({
      where: { userId: ids.userId, credentialVersion: ids.credentialVersion },
    }), 10);
  });
});

test("rotation revokes the previous set and stores a fresh set atomically", integrationOptions, async () => {
  await withOpaqueCredential(async (db, ids) => {
    const initial = await replaceOpaqueRecoveryCodeSet(
      drizzleDb, { ...ids, mode: "INITIAL" }, async () => true,
    );
    assert.ok(initial);

    const rotated = await replaceOpaqueRecoveryCodeSet(
      drizzleDb, { ...ids, mode: "ROTATE" }, async () => true,
    );
    assert.ok(rotated);
    assert.equal(rotated.codes.length, 10);
    assert.equal(new Set(rotated.codes).size, 10);
    assert.equal(rotated.codes.some((code) => initial.codes.includes(code)), false);

    const rows = await db.opaqueRecoveryCode.findMany({
      where: { userId: ids.userId, credentialVersion: ids.credentialVersion },
    });
    assert.equal(rows.length, 20);
    assert.equal(rows.filter((row) => row.revokedAt === null && row.consumedAt === null).length, 10);
    assert.equal(rows.filter((row) => row.revokedAt !== null).length, 10);
    assert.deepEqual(
      new Set(rows.filter((row) => row.revokedAt === null).map((row) => row.codeHash)),
      new Set(rotated.codes.map(hashOpaqueRecoveryCode)),
    );
    assert.equal(await db.authAuditEvent.count({
      where: { userId: ids.userId, eventType: "OPAQUE_RECOVERY_CODES_ROTATED", result: "SUCCESS" },
    }), 1);
  });
});

test("stale credential versions and failed fresh proofs cannot issue recovery codes", integrationOptions, async () => {
  await withOpaqueCredential(async (db, ids) => {
    let staleAuthorizationCalled = false;
    const stale = await replaceOpaqueRecoveryCodeSet(
      drizzleDb,
      { userId: ids.userId, credentialVersion: ids.credentialVersion + 1, mode: "INITIAL" },
      async () => {
        staleAuthorizationCalled = true;
        return true;
      },
    );
    assert.equal(stale, null);
    assert.equal(staleAuthorizationCalled, false);

    const unauthorized = await replaceOpaqueRecoveryCodeSet(
      drizzleDb,
      { ...ids, mode: "INITIAL" },
      async () => false,
    );
    assert.equal(unauthorized, null);
    assert.equal(await db.opaqueRecoveryCode.count({ where: { userId: ids.userId } }), 0);
  });
});

test("concurrent rotations using the same one-time proof allow only one winner", integrationOptions, async () => {
  await withOpaqueCredential(async (db, ids) => {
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

    const rows = await db.opaqueRecoveryCode.findMany({
      where: { userId: ids.userId, credentialVersion: ids.credentialVersion },
    });
    assert.equal(rows.filter((row) => row.revokedAt === null && row.consumedAt === null).length, 10);
    assert.equal(await db.authAuditEvent.count({
      where: { userId: ids.userId, eventType: "OPAQUE_RECOVERY_CODES_ROTATED", result: "SUCCESS" },
    }), 1);
  });
});

async function installAuditFailureTrigger(db: PrismaClient, userId: string, eventType: string) {
  const suffix = randomUUID().replace(/-/g, "");
  const functionName = "test_recovery_code_audit_abort_" + suffix;
  const triggerName = "test_recovery_code_audit_abort_trigger_" + suffix;
  const condition = `NEW."userId" = '${userId}'::uuid AND NEW."eventType" = '${eventType}'`;
  await db.$executeRawUnsafe([
    `CREATE FUNCTION "${functionName}"() RETURNS trigger`,
    "LANGUAGE plpgsql AS $$",
    "BEGIN",
    `  IF ${condition} THEN RAISE EXCEPTION 'injected recovery-code audit persistence failure'; END IF;`,
    "  RETURN NEW;",
    "END;",
    "$$"
  ].join("\n"));
  try {
    await db.$executeRawUnsafe(`CREATE TRIGGER "${triggerName}" BEFORE INSERT ON "AuthAuditEvent" FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`);
  } catch (error) {
    await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${functionName}"()`);
    throw error;
  }
  return async () => {
    try { await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${triggerName}" ON "AuthAuditEvent"`); }
    finally { await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${functionName}"()`); }
  };
}
test("recovery code issuance rolls back code digests when audit persistence fails", integrationOptions, async () => {
  await withOpaqueCredential(async (db, ids) => {
    let removeTrigger: (() => Promise<void>) | undefined;
    try {
      removeTrigger = await installAuditFailureTrigger(db, ids.userId, "OPAQUE_RECOVERY_CODES_CREATED");
      await assert.rejects(replaceOpaqueRecoveryCodeSet(drizzleDb, { ...ids, mode: "INITIAL" }, async () => true));
      assert.equal(await db.opaqueRecoveryCode.count({ where: { userId: ids.userId, credentialVersion: ids.credentialVersion } }), 0);
      assert.equal(await db.authAuditEvent.count({ where: { userId: ids.userId, eventType: "OPAQUE_RECOVERY_CODES_CREATED" } }), 0);
    } finally { await removeTrigger?.(); }
  });
});
