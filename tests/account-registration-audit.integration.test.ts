import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import type { DatabaseTransaction } from "../lib/db/client";
import { authAuditEvent, calendarSettings, user } from "../lib/db/schema";
import { createRegisteredAccountWithAudit } from "../lib/security/account-registration";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const options = { skip: !databaseUrl, timeout: 30_000 };

test("account registration, default calendar settings and audit event commit together", options, async () => {
  await withRollbackTransaction(testDb, async (tx: DatabaseTransaction) => {
    const userId = randomUUID();
    const email = `${userId}@account-registration-audit-test.invalid`;
    await createRegisteredAccountWithAudit(tx, {
      id: userId,
      email,
      passwordHash: "test-password-hash",
      nickname: "注册测试",
    });
    const [created] = await tx.select().from(user).where(eq(user.id, userId));
    assert.equal(created?.email, email);
    assert.equal(created?.role, "USER");
    const [settings] = await tx.select().from(calendarSettings).where(eq(calendarSettings.userId, userId));
    assert.ok(settings);
    const [event] = await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, userId));
    assert.equal(event?.eventType, "USER_REGISTERED");
    assert.equal((event?.metadata as Record<string, unknown> | null)?.["operationKey"], "calendar.auth.register.post");
  });
});
