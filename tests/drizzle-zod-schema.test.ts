import assert from "node:assert/strict";
import test from "node:test";

import * as validators from "../lib/db/schema/validators";

test("Drizzle Zod exports select, insert, and update validators for all 24 tables", () => {
  const exports = Object.keys(validators);
  assert.equal(exports.filter((name) => name.endsWith("SelectSchema")).length, 24);
  assert.equal(exports.filter((name) => name.endsWith("InsertSchema")).length, 24);
  assert.equal(exports.filter((name) => name.endsWith("UpdateSchema")).length, 24);
});

test("user persistence validators strip server-owned identity and credential fields", () => {
  const inserted = validators.userInsertSchema.parse({
    nickname: "reader",
    role: "ADMIN",
    passwordHash: "not-an-api-field",
  });
  assert.equal(inserted.nickname, "reader");
  assert.equal("role" in inserted, false);
  assert.equal("passwordHash" in inserted, false);

  const updated = validators.userUpdateSchema.parse({
    nickname: "changed",
    email: "attacker@example.test",
    role: "ADMIN",
  });
  assert.equal(updated.nickname, "changed");
  assert.equal("email" in updated, false);
  assert.equal("role" in updated, false);
});

test("calendar persistence validators derive writable fields without accepting owner or scope", () => {
  const settings = validators.calendarSettingsInsertSchema.parse({
    userId: "00000000-0000-4000-8000-000000000001",
    themeColor: "#6486a5",
  });
  assert.deepEqual(settings, { themeColor: "#6486a5" });

  const festival = validators.customFestivalInsertSchema.parse({
    userId: "00000000-0000-4000-8000-000000000001",
    scope: "PUBLIC",
    name: "Test",
    startDate: new Date("2026-12-26T00:00:00.000Z"),
    endDate: new Date("2026-12-27T00:00:00.000Z"),
  });
  assert.equal(festival.name, "Test");
  assert.equal("userId" in festival, false);
  assert.equal("scope" in festival, false);
});

test("credential, token, and audit validators do not accept service-owned secrets", () => {
  const resetToken = validators.passwordResetTokenInsertSchema.parse({
    tokenHash: "a".repeat(64),
    userId: "00000000-0000-4000-8000-000000000001",
    expiresAt: new Date(),
  });
  assert.deepEqual(resetToken, {});

  const audit = validators.authAuditEventInsertSchema.parse({
    eventType: "LOGIN",
    result: "SUCCESS",
    metadata: { forged: true },
  });
  assert.deepEqual(audit, {});
});
