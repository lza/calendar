import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { db, pool } from "../lib/db/client";
import { opaqueLoginState } from "../lib/db/schema/opaque-login-state";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const safeTestDatabase =
  Boolean(databaseUrl) &&
  process.env.DATABASE_URL === databaseUrl &&
  /_test(?:$|[?])/i.test(databaseUrl ?? "");

test("Drizzle runtime shares the one application PostgreSQL pool", {
  skip: !safeTestDatabase,
}, async () => {
  assert.equal(db.$client, pool);
  const result = await db.execute<{ databaseName: string }>(
    sql`SELECT current_database() AS "databaseName"`,
  );
  assert.match(result.rows[0]?.databaseName ?? "", /_test$/i);
});

test("Drizzle transaction rolls back writes when its callback fails", {
  skip: !safeTestDatabase,
}, async () => {
  const id = randomUUID();
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.insert(opaqueLoginState).values({
        id,
        userId: randomUUID(),
        wrappedDek: {},
        nonce: Buffer.from("nonce"),
        ciphertext: Buffer.from("ciphertext"),
        authTag: Buffer.from("auth-tag"),
        expiresAt: new Date(Date.now() + 60_000),
      });
      throw new Error("DRIZZLE_TRANSACTION_ROLLBACK_PROBE");
    }),
    /DRIZZLE_TRANSACTION_ROLLBACK_PROBE/,
  );

  const rows = await db
    .select({ id: opaqueLoginState.id })
    .from(opaqueLoginState)
    .where(eq(opaqueLoginState.id, id));
  assert.equal(rows.length, 0);
});
