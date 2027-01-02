import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { ROUTE_FILES, validateAuthRateLimitRouteBoundary } from "../scripts/lib/auth-rate-limit-route-boundary-policy.mjs";

test("all 21 request routes use the central two-argument rate-limit interface without activating SSO production runtime", async () => {
  const routes = await Promise.all(ROUTE_FILES.map(async (path) => ({ path, content: await readFile(path, "utf8") })));
  const library = await readFile("lib/auth-rate-limit.ts", "utf8");
  assert.deepEqual(validateAuthRateLimitRouteBoundary(routes, library), []);
});


test("all 21 registered rate-limit route files are exercised by the real Next.js HTTP integration suites", async () => {
  const [accountHttp, opaqueHttp] = await Promise.all([
    readFile("tests/account-management-http.integration.test.ts", "utf8"),
    readFile("tests/opaque-login-http.integration.test.ts", "utf8"),
  ]);
  const httpSources = [accountHttp, opaqueHttp];
  const routeEndpoints = new Map([
    ["app/api/account/avatar/route.ts", "/api/account/avatar"],
    ["app/api/account/devices/route.ts", "/api/account/devices"],
    ["app/api/account/devices/[deviceId]/route.ts", "/api/account/devices/"],
    ["app/api/account/opaque-recovery-codes/route.ts", "/api/account/opaque-recovery-codes"],
    ["app/api/account/password/route.ts", "/api/account/password"],
    ["app/api/account/profile/route.ts", "/api/account/profile"],
    ["app/api/auth/device-enrollment/finish/route.ts", "/api/auth/device-enrollment/finish"],
    ["app/api/auth/device-enrollment/start/route.ts", "/api/auth/device-enrollment/start"],
    ["app/api/auth/forgot-password/route.ts", "/api/auth/forgot-password"],
    ["app/api/auth/login/route.ts", "/api/auth/login"],
    ["app/api/auth/opaque/login/finish/route.ts", "/api/auth/opaque/login/finish"],
    ["app/api/auth/opaque/login/start/route.ts", "/api/auth/opaque/login/start"],
    ["app/api/auth/opaque/recovery/confirm-email/route.ts", "/api/auth/opaque/recovery/confirm-email"],
    ["app/api/auth/opaque/recovery/registration/finish/route.ts", "/api/auth/opaque/recovery/registration/finish"],
    ["app/api/auth/opaque/recovery/registration/start/route.ts", "/api/auth/opaque/recovery/registration/start"],
    ["app/api/auth/opaque/recovery/start/route.ts", "/api/auth/opaque/recovery/start"],
    ["app/api/auth/opaque/recovery/verify-code/route.ts", "/api/auth/opaque/recovery/verify-code"],
    ["app/api/auth/opaque/registration/finish/route.ts", "/api/auth/opaque/registration/finish"],
    ["app/api/auth/opaque/registration/start/route.ts", "/api/auth/opaque/registration/start"],
    ["app/api/auth/register/route.ts", "/api/auth/register"],
    ["app/api/auth/reset-password/route.ts", "/api/auth/reset-password"],
  ]);
  assert.equal(routeEndpoints.size, ROUTE_FILES.length);
  for (const route of ROUTE_FILES) {
    const endpoint = routeEndpoints.get(route);
    assert.ok(endpoint, "missing HTTP coverage mapping for " + route);
    assert.ok(httpSources.some((source) => source.includes(endpoint)), route + " is not referenced by a real HTTP integration suite.");
  }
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
