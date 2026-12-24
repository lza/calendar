import assert from "node:assert/strict";
import { test } from "node:test";
import nextConfig from "../next.config";

test("all authentication API paths receive a no-store response header", async () => {
  const rules = await nextConfig.headers?.();
  assert.ok(rules);
  const authRule = rules.find((rule) => rule.source === "/api/auth/:path*");
  assert.ok(authRule, "authentication API header rule must exist");
  assert.deepEqual(authRule.headers, [{ key: "Cache-Control", value: "no-store" }]);
});
