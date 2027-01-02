import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import type { DatabaseTransaction } from "../lib/db/client";
import { authAuditEvent, user } from "../lib/db/schema";
import { recordPasswordResetRequestAudit } from "../lib/security/password-reset-request-audit";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const options = { skip: !databaseUrl, timeout: 30_000 };

test("password reset request audit is generic and does not retain submitted identity or token material", options, async () => {
  await withRollbackTransaction(testDb, async (tx: DatabaseTransaction) => {
    const userId = randomUUID();
    await tx.insert(user).values({ id: userId, email: `${userId}@password-reset-audit-test.invalid`, updatedAt: new Date() });
    await recordPasswordResetRequestAudit(tx, userId, "SUCCESS");
    await recordPasswordResetRequestAudit(tx, null, "FAILURE");
    const rows = await tx.select().from(authAuditEvent).where(eq(authAuditEvent.eventType, "PASSWORD_RESET_REQUESTED"));
    assert.equal(rows.length, 2);
    const owned = rows.find((row) => row.userId === userId);
    const anonymous = rows.find((row) => row.userId === null);
    assert.equal(owned?.result, "SUCCESS");
    assert.equal(anonymous?.result, "FAILURE");
    for (const row of rows) {
      assert.deepEqual(row.metadata, { operationKey: "calendar.auth.forgotpassword.post" });
      assert.equal(JSON.stringify(row.metadata).includes("password-reset-audit-test.invalid"), false);
      assert.equal(JSON.stringify(row.metadata).includes("token"), false);
    }
  });
});
