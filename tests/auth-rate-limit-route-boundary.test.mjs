import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { ROUTE_FILES, validateAuthRateLimitRouteBoundary } from "../scripts/lib/auth-rate-limit-route-boundary-policy.mjs";

test("all 21 request routes use the central two-argument rate-limit interface without activating SSO production runtime", async () => {
  const routes = await Promise.all(ROUTE_FILES.map(async (path) => ({ path, content: await readFile(path, "utf8") })));
  const library = await readFile("lib/auth-rate-limit.ts", "utf8");
  assert.deepEqual(validateAuthRateLimitRouteBoundary(routes, library), []);
});

test("rejects database injection, direct SSO runtime imports and missing route invocations", () => {
  const routeSource = 'enforceAuthRateLimit(request, [{ scope: "x", identifier: "y", limit: 1, windowMs: 1000 }]);';
  const routes = ROUTE_FILES.map((path) => ({ path, content: routeSource }));
  for (let index = 0; index < 12; index += 1) routes[index].content += "\n" + routeSource;
  const library = [
    "createAuthRateLimitEnforcer",
    "consumeAuthRateLimitBucket(getSsoRequestRateLimitRuntime().database as unknown as Database, bucket)",
    "cleanupExpiredBuckets: () => applicationDb",
    "getSsoRequestRateLimitRuntime",
    "cleanupCounter % cleanupEvery",
    "export function enforceAuthRateLimit(request: Request, buckets: RateLimitBucket[])",
  ].join("\n");
  assert.deepEqual(validateAuthRateLimitRouteBoundary(routes, library), []);
  routes[0].content = 'enforceAuthRateLimit(request, [{ scope: "x", identifier: "y", limit: 1, windowMs: 1000 }], db);';
  assert.ok(validateAuthRateLimitRouteBoundary(routes, library).some((error) => error.includes("database argument")));
  routes[1].content += '\nimport { getSsoRequestRateLimitRuntime } from "@carve-time/sso/request-rate-limit-runtime";';
  assert.ok(validateAuthRateLimitRouteBoundary(routes, library).some((error) => error.includes("SSO request runtime directly")));
  const calendarConsumer = library.replace("consumeAuthRateLimitBucket(getSsoRequestRateLimitRuntime().database as unknown as Database, bucket)", "consumeAuthRateLimitBucket(applicationDb, bucket)");
  assert.ok(validateAuthRateLimitRouteBoundary(routes, calendarConsumer).some((error) => error.includes("must not use Calendar applicationDb")));
  routes[2].content = "export async function GET() { return null; }";
  assert.ok(validateAuthRateLimitRouteBoundary(routes, library).some((error) => error.includes("no registered rate-limit invocation")));
  assert.ok(validateAuthRateLimitRouteBoundary(routes.slice(1), library).some((error) => error.includes("exactly 21")));
});
