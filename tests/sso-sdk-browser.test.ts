"use client";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ssoAccountViewSchema, ssoLogoutResponseSchema } from "@carve-time/sso-contracts/browser";
import { isSsoLogoutSuccessful, parseSsoAccountView } from "@carve-time/sso-sdk/browser";

test("browser account DTO parser accepts only the safe presentation fields", () => {
  const account = { email: "user@example.com", nickname: "User", hasAvatar: true };
  assert.deepEqual(parseSsoAccountView(account), account);
  assert.equal(ssoAccountViewSchema.safeParse({ ...account, role: "ADMIN" }).success, false);
  assert.throws(() => parseSsoAccountView({ ...account, role: "ADMIN" }));
});

test("browser logout parser only accepts the exact current success body", () => {
  assert.equal(ssoLogoutResponseSchema.safeParse({ success: true }).success, true);
  assert.equal(isSsoLogoutSuccessful({ success: true }), true);
  assert.equal(isSsoLogoutSuccessful({ success: true, extra: "x" }), false);
  assert.equal(isSsoLogoutSuccessful({ success: false, code: "LOGOUT_UNAVAILABLE" }), false);
});
