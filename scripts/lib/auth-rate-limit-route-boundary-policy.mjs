export const ROUTE_FILES = [
  "app/api/account/avatar/route.ts",
  "app/api/account/devices/route.ts",
  "app/api/account/devices/[deviceId]/route.ts",
  "app/api/account/opaque-recovery-codes/route.ts",
  "app/api/account/password/route.ts",
  "app/api/account/profile/route.ts",
  "app/api/auth/device-enrollment/finish/route.ts",
  "app/api/auth/device-enrollment/start/route.ts",
  "app/api/auth/forgot-password/route.ts",
  "app/api/auth/login/route.ts",
  "app/api/auth/opaque/login/finish/route.ts",
  "app/api/auth/opaque/login/start/route.ts",
  "app/api/auth/opaque/recovery/confirm-email/route.ts",
  "app/api/auth/opaque/recovery/registration/finish/route.ts",
  "app/api/auth/opaque/recovery/registration/start/route.ts",
  "app/api/auth/opaque/recovery/start/route.ts",
  "app/api/auth/opaque/recovery/verify-code/route.ts",
  "app/api/auth/opaque/registration/finish/route.ts",
  "app/api/auth/opaque/registration/start/route.ts",
  "app/api/auth/register/route.ts",
  "app/api/auth/reset-password/route.ts",
];

export function validateAuthRateLimitRouteBoundary(routes, library) {
  const errors = [];
  if (!Array.isArray(routes) || routes.length !== ROUTE_FILES.length) {
    return ["Auth rate-limit route boundary must inspect exactly 21 registered route files."];
  }
  let invocationCount = 0;
  for (let index = 0; index < ROUTE_FILES.length; index += 1) {
    const route = routes[index];
    const expectedPath = ROUTE_FILES[index];
    if (route?.path !== expectedPath || typeof route?.content !== "string") {
      errors.push("Missing or misordered auth rate-limit route source: " + expectedPath + ".");
      continue;
    }
    const calls = route.content.match(/enforceAuthRateLimit\s*\(\s*request\s*,/g) ?? [];
    invocationCount += calls.length;
    if (calls.length === 0) errors.push(expectedPath + " has no registered rate-limit invocation.");
    if (/enforceAuthRateLimit\s*\(\s*request\s*,\s*\[[^\]]*\]\s*,/.test(route.content)) {
      errors.push(expectedPath + " passes a route-owned database argument to enforceAuthRateLimit.");
    }
    if (/request-rate-limit-runtime|@carve-time\/sso\/request-rate-limit-runtime/.test(route.content)) {
      errors.push(expectedPath + " imports or activates the SSO request runtime directly.");
    }
  }
  if (invocationCount !== 33) errors.push("Auth rate-limit route inventory must contain exactly 33 invocations; found " + invocationCount + ".");
  if (typeof library !== "string") return [...errors, "Auth rate-limit implementation source is missing."];
  const required = [
    "createAuthRateLimitEnforcer",
    "consumeAuthRateLimitBucket(getSsoRequestRateLimitRuntime().database as unknown as Database, bucket)",
    "cleanupExpiredBuckets: () => applicationDb",
    "getSsoRequestRateLimitRuntime",
    "cleanupCounter % cleanupEvery",
    "export function enforceAuthRateLimit(request: Request, buckets: RateLimitBucket[])",
  ];
  for (const fragment of required) if (!library.includes(fragment)) errors.push("Auth rate-limit implementation is missing required transitional boundary: " + fragment + ".");
  if (/consumeAuthRateLimitBucket\(applicationDb,\s*bucket\)/.test(library)) errors.push("Request-path bucket consumption must not use Calendar applicationDb.");
  if (/catch\s*\([^)]*\)[\s\S]{0,240}applicationDb/.test(library)) errors.push("SSO request consumer failures must not fall back to Calendar applicationDb.");
  return errors;
}
