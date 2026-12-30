import assert from "node:assert/strict";
import { test } from "node:test";
import { ssoAccountViewSchema, ssoIdentityContextSchema, ssoLogoutResponseSchema } from "@carve-time/sso-contracts";
import { createSsoIdentityResolver, requireSsoAuthorizationProvider, type SsoAuthorizationProvider } from "@carve-time/sso-sdk/server";
import { isSsoLogoutSuccessful, parseSsoAccountView } from "@carve-time/sso-sdk/browser";

const validSubjectId = "7b4f2f20-0c87-4e0d-ae43-43f96f6f1a11";

test("identity contract contains only a UUID Subject ID", () => {
  assert.equal(ssoIdentityContextSchema.parse({ subjectId: validSubjectId }).subjectId, validSubjectId);
  assert.equal(ssoIdentityContextSchema.safeParse({ subjectId: "not-a-uuid" }).success, false);
  assert.equal(ssoIdentityContextSchema.safeParse({ subjectId: validSubjectId, role: "ADMIN" }).success, false);
});

test("browser account view is strict and excludes application roles", () => {
  const account = { email: "user@example.com", nickname: "User", hasAvatar: true };
  assert.deepEqual(parseSsoAccountView(account), account);
  assert.equal(ssoAccountViewSchema.safeParse({ ...account, role: "ADMIN" }).success, false);
  assert.equal(ssoAccountViewSchema.safeParse({ ...account, email: "invalid" }).success, false);
});

test("logout response parser accepts only the exact existing success body", () => {
  assert.equal(ssoLogoutResponseSchema.safeParse({ success: true }).success, true);
  assert.equal(ssoLogoutResponseSchema.safeParse({ success: false, code: "LOGOUT_UNAVAILABLE" }).success, true);
  assert.equal(isSsoLogoutSuccessful({ success: true }), true);
  assert.equal(isSsoLogoutSuccessful({ success: true, extra: "x" }), false);
  assert.equal(isSsoLogoutSuccessful({ success: false, code: "LOGOUT_UNAVAILABLE" }), false);
  assert.equal(ssoLogoutResponseSchema.safeParse({ success: false, code: "OTHER" }).success, false);
});

test("identity resolver distinguishes unauthenticated from valid identity", async () => {
  assert.equal(await createSsoIdentityResolver({ async resolveIdentity() { return null; } })(), null);
  const resolve = createSsoIdentityResolver({ async resolveIdentity() { return { subjectId: validSubjectId }; } });
  assert.deepEqual(await resolve(), { subjectId: validSubjectId });
});

test("identity resolver rejects malformed identity and propagates provider failures", async () => {
  const malformed = createSsoIdentityResolver({ async resolveIdentity() { return { subjectId: validSubjectId, role: "ADMIN" }; } });
  await assert.rejects(malformed(), /SSO_IDENTITY_CONTEXT_INVALID/);
  const failed = createSsoIdentityResolver({ async resolveIdentity() { throw new Error("provider unavailable"); } });
  await assert.rejects(failed(), /provider unavailable/);
  assert.throws(() => createSsoIdentityResolver(null as unknown as { resolveIdentity(): Promise<unknown> }), /SSO_IDENTITY_PROVIDER_REQUIRED/);
});

test("authorization provider is required and never defaults to ALLOW", async () => {
  assert.throws(() => requireSsoAuthorizationProvider<string, "ALLOW" | "DENY">(null), /SSO_AUTHORIZATION_PROVIDER_UNAVAILABLE/);
  const provider: SsoAuthorizationProvider<string, "ALLOW" | "DENY"> = {
    async authorize(request) { return request === "granted" ? "ALLOW" : "DENY"; },
  };
  const required = requireSsoAuthorizationProvider(provider);
  assert.equal(await required.authorize("granted"), "ALLOW");
  assert.equal(await required.authorize("rejected"), "DENY");
});
