import assert from "node:assert/strict";
import { test } from "node:test";
import { createAuthRateLimitEnforcer } from "../lib/auth-rate-limit";

test("injects the bucket consumer and the separate Calendar cleanup adapter", async () => {
  const consumed: Array<{ scope: string; identifier: string; limit: number; windowMs: number }> = [];
  const cleaned: string[] = [];
  const enforce = createAuthRateLimitEnforcer({
    cleanupEvery: 100,
    consumeBucket: async (bucket) => {
      consumed.push(bucket);
      return { allowed: true, retryAfterSeconds: 1 };
    },
    cleanupExpiredBuckets: async () => { cleaned.push("calendar-cleanup"); },
  });
  const request = new Request("https://example.test/api/auth/login");
  for (let index = 0; index < 99; index += 1) {
    assert.equal(await enforce(request, [{ scope: "test", identifier: "user-" + index, limit: 10, windowMs: 1000 }]), null);
  }
  assert.deepEqual(cleaned, []);
  assert.equal(await enforce(request, [{ scope: "test", identifier: "final", limit: 10, windowMs: 1000 }]), null);
  await Promise.resolve();
  assert.equal(consumed.length, 100);
  assert.deepEqual(cleaned, ["calendar-cleanup"]);
  assert.equal(consumed[99]?.identifier, "final");
});

test("preserves fail-closed 429 and Retry-After while cleanup failures remain best-effort", async () => {
  let cleanupCalls = 0;
  const enforce = createAuthRateLimitEnforcer({
    cleanupEvery: 1,
    consumeBucket: async () => ({ allowed: false, retryAfterSeconds: 17 }),
    cleanupExpiredBuckets: async () => { cleanupCalls += 1; throw new Error("cleanup unavailable"); },
  });
  const response = await enforce(new Request("https://example.test"), [
    { scope: "login:ip", identifier: "$ip", limit: 1, windowMs: 1000 },
  ]);
  assert.equal(response?.status, 429);
  assert.equal(response?.headers.get("Retry-After"), "17");
  assert.equal(response?.headers.get("Cache-Control"), "no-store");
  await Promise.resolve();
  assert.equal(cleanupCalls, 1);
});

test("rejects an invalid cleanup cadence", () => {
  assert.throws(() => createAuthRateLimitEnforcer({
    cleanupEvery: 0,
    consumeBucket: async () => ({ allowed: true, retryAfterSeconds: 1 }),
  }), /AUTH_RATE_LIMIT_CLEANUP_INTERVAL_INVALID/);
});
