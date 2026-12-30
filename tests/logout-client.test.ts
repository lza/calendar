import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { authUserSchema } from "../lib/schemas/auth";
import { requestLogout } from "../lib/logout-client";
const browserUser = { id: "123e4567-e89b-42d3-a456-426614174000", email: "user@example.invalid", nickname: "Calendar user", hasAvatar: false, role: "USER" as const };
test("browser identity DTO accepts only the explicit browser-safe fields", () => {
  assert.deepEqual(authUserSchema.parse(browserUser), browserUser);
  for (const key of ["sessionId", "credentialVersion", "deviceId", "deviceOwnerId", "tokenHash", "cookie"]) assert.equal(authUserSchema.safeParse({ ...browserUser, [key]: "secret" }).success, false);
});
test("logout requires HTTP success and the exact success response", async () => {
  let init: RequestInit | undefined;
  const ok: typeof fetch = async (_input, options) => { init = options; return new Response(JSON.stringify({ success: true }), { status: 200 }); };
  assert.equal(await requestLogout(ok), "success");
  assert.equal(init?.method, "POST");
  assert.equal(init?.credentials, "same-origin");
  assert.deepEqual(init?.headers, { Accept: "application/json" });
});
test("HTTP failures and malformed bodies never count as logout success", async () => {
  const failed: typeof fetch = async () => new Response(JSON.stringify({ success: false }), { status: 500 });
  const extra: typeof fetch = async () => new Response(JSON.stringify({ success: true, sessionId: "secret" }), { status: 200 });
  const invalid: typeof fetch = async () => new Response("not-json", { status: 200 });
  assert.equal(await requestLogout(failed), "http-failure");
  assert.equal(await requestLogout(extra), "http-failure");
  assert.equal(await requestLogout(invalid), "http-failure");
});
test("network failure remains an explicit ambiguous outcome", async () => {
  const offline: typeof fetch = async () => { throw new Error("network unavailable"); };
  assert.equal(await requestLogout(offline), "network-failure");
});
test("Calendar navigation and SSO account UI use a browser-safe component boundary", async () => {
  const [layout, header, menu] = await Promise.all([
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../components/site-header.tsx", import.meta.url), "utf8"),
    readFile(new URL("../components/account-menu.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(layout, /authUserSchema\.parse\(resolvedUser\)/);
  assert.match(header, /import AccountMenu from "@\/components\/account-menu"/);
  assert.match(header, /import type \{ AuthUser \}/);
  assert.doesNotMatch(header, /@\/lib\/(?:session|db|security)/);
  assert.match(menu, /import type \{ AuthUser \}/);
  assert.doesNotMatch(menu, /@\/lib\/(?:session|db|security)/);
  assert.match(menu, /event\.key === "Escape"/);
  assert.match(menu, /pointerdown/);
  assert.match(menu, /\[pathname\]/);
  assert.match(menu, /onError=\{\(\) => setAvatarUnavailable\(true\)\}/);
  assert.match(menu, /role="alert"/);
  assert.match(menu, /disabled=\{logoutState === "pending"\}/);
  assert.match(menu, /window\.location\.assign\("\/login"\)/);
});
