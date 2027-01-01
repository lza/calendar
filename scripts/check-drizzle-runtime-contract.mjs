import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const [client, ssoRuntime, calendarRuntime, ssoRequestRuntime, ssoTestBridge, calendarTestBridge, ssoRequestTestBridge, appRuntimeTest, ssoRequestRuntimeTest, integrationRunner, schemaFiles, packageJson, ssoPackageJson] = await Promise.all([
  readFile(new URL("../lib/db/client.ts", import.meta.url), "utf8"),
  readFile(new URL("../apps/sso/db/runtime.ts", import.meta.url), "utf8"),
  readFile(new URL("../apps/calendar/db/runtime.ts", import.meta.url), "utf8"),
  readFile(new URL("../apps/sso/db/request-rate-limit-runtime.ts", import.meta.url), "utf8"),
  readFile(new URL("../apps/sso/tests/runtime-test-bridge.ts", import.meta.url), "utf8"),
  readFile(new URL("../apps/calendar/tests/runtime-test-bridge.ts", import.meta.url), "utf8"),
  readFile(new URL("../apps/sso/tests/request-rate-limit-runtime-test-bridge.ts", import.meta.url), "utf8"),
  readFile(new URL("../tests/app-owned-runtime.integration.test.ts", import.meta.url), "utf8"),
  readFile(new URL("../tests/sso-request-rate-limit-runtime.integration.test.ts", import.meta.url), "utf8"),
  readFile(new URL("../scripts/run-integration-tests.mjs", import.meta.url), "utf8"),
  Promise.all([
    "index.ts",
    "calendar.ts",
    "auth-core.ts",
    "auth-keys.ts",
    "auth-security.ts",
    "auth-recovery.ts",
    "opaque-login-state.ts",
    "password-reset.ts",
  ].map((file) => readFile(new URL("../lib/db/schema/" + file, import.meta.url), "utf8"))
    .concat([
      readFile(new URL("../apps/sso/db/schema/index.ts", import.meta.url), "utf8"),
      readFile(new URL("../apps/calendar/db/schema/index.ts", import.meta.url), "utf8"),
    ])),
  readFile(new URL("../package.json", import.meta.url), "utf8"),
  readFile(new URL("../apps/sso/package.json", import.meta.url), "utf8"),
]);

assert.equal((client.match(/new Pool\s*\(/g) ?? []).length, 1,
  "the Drizzle runtime must own exactly one PostgreSQL pool");
assert.match(client, /drizzle\s*\(\s*pool\s*,\s*\{\s*schema\s*\}\s*\)/,
  "Drizzle must be constructed from the shared pool and typed schema");
assert.match(client, /globalForDatabase\.pgPool\s*=\s*pool/,
  "the shared pool must be retained in the process-global runtime");
assert.doesNotMatch(client, /Prisma|@prisma/,
  "the database runtime must not retain a Prisma compatibility layer");

assert.equal((ssoRuntime.match(/new Pool\s*\(/g) ?? []).length, 1,
  "the SSO App runtime must own exactly one PostgreSQL pool");
assert.equal((calendarRuntime.match(/new Pool\s*\(/g) ?? []).length, 1,
  "the Calendar App runtime must own exactly one PostgreSQL pool");
assert.match(ssoRuntime, /export const SSO_DATABASE_POOL_MAX = 3 as const/);
assert.match(calendarRuntime, /export const CALENDAR_DATABASE_POOL_MAX = 2 as const/);
assert.match(ssoRuntime, /max:\s*SSO_DATABASE_POOL_MAX/);
assert.match(calendarRuntime, /max:\s*CALENDAR_DATABASE_POOL_MAX/);

assert.equal((ssoRequestRuntime.match(/new Pool\s*\(/g) ?? []).length, 1,
  "the SSO request-rate-limit runtime must own exactly one PostgreSQL pool");
assert.match(ssoRequestRuntime, /SSO_REQUEST_RATE_LIMIT_POOL_MAX = 1 as const/);
assert.match(ssoRequestRuntime, /drizzle\(pool as Pool, \{ schema: requestRateLimitSchema \}\)/);
assert.match(ssoRequestRuntime, /const requestRateLimitSchema = \{ authRateLimit \} as const/);
assert.match(ssoRequestRuntime, /DATABASE_ENVIRONMENT"\] !== "test"/);
assert.match(ssoRequestRuntime, /decodeURIComponent\(parsed.username\) !== "sso_request_runtime"/);
assert.doesNotMatch(ssoRequestRuntime, /authAuditEvent|AuthAuditEvent|cleanupCounter|DELETE FROM/i,
  "request runtime must expose only AuthRateLimit and must not own cleanup or audit access");
assert.match(ssoRequestRuntime, /closePromise = Promise.resolve\(\)\.then\(\(\) => pool\.end\(\)\)\.finally/);
assert.match(ssoRequestRuntime, /event: "sso\.request_rate_limit\.pool\.client_error"/);
assert.match(ssoRequestTestBridge, /createSsoRequestRateLimitRuntimeForTest/);
assert.match(ssoRequestRuntimeTest, /sso_request_runtime/);
assert.match(ssoRequestRuntimeTest, /verifyLifecycleFaultInjection/);
const ssoPackage = JSON.parse(ssoPackageJson);
assert.equal(ssoPackage.exports?.["./request-rate-limit-runtime"]?.import, "./db/request-rate-limit-runtime.ts",
  "SSO request runtime must be exposed through its explicit public package subpath");

assert.match(ssoRuntime, /drizzle\(pool as Pool, \{ schema: ssoSchema \}\)/);
assert.match(calendarRuntime, /drizzle\(pool as Pool, \{ schema: calendarSchema \}\)/);
for (const [name, source] of [["SSO", ssoRuntime], ["Calendar", calendarRuntime]]) {
  assert.match(source, /process\.env\["DATABASE_ENVIRONMENT"\] !== "test"/,
    name + " App pool must remain isolated from production while the legacy root runtime exists");
  assert.match(source, /closePromise = Promise\.resolve\(\)\.then\(\(\) => pool\.end\(\)\)\.finally/,
    name + " App pool close must await pool.end() and remain idempotent");
  assert.doesNotMatch(source, /process\.env\.DATABASE_POOL_MAX/,
    name + " App pool capacity must not be environment-overridable");
  assert.match(source, /JSON\.stringify\(\{\s*level:\s*"error",\s*event:\s*"[^"]+",\s*errorCode\s*\}\)/,
    name + " pool error logging must expose only the approved error code, not error messages or connection details");
  assert.match(source, /lifecycle = "closed"/, name + " close failures must be terminal");
  assert.match(source, /export function create(?:Sso|Calendar)DatabaseRuntimeForTest/, name + " test factory must be present");
}



assert.doesNotMatch(appRuntimeTest, /from\s+["'][^"']*(?:lib\/db\/client|apps\/(?:sso|calendar)\/db\/runtime)["']/,
  "Root App-owned runtime acceptance tests must use the explicit test bridge, not import root or App-private runtime modules");
assert.match(ssoTestBridge, /from ["']\.\.\/db\/runtime["']/);
assert.match(calendarTestBridge, /from ["']\.\.\/db\/runtime["']/);
assert.match(ssoTestBridge, /verifyLifecycleFaultInjection/);
assert.match(calendarTestBridge, /verifyLifecycleFaultInjection/);
assert.match(appRuntimeTest, /verifyLifecycleFaultInjection\(\)/);
assert.doesNotMatch(ssoTestBridge, /apps\/calendar\//);
assert.doesNotMatch(calendarTestBridge, /apps\/sso\//);
const ssoMax = /SSO_DATABASE_POOL_MAX = (\d+) as const/.exec(ssoRuntime);
const calendarMax = /CALENDAR_DATABASE_POOL_MAX = (\d+) as const/.exec(calendarRuntime);
assert.ok(ssoMax && calendarMax, "both App runtime pool budgets must be source-owned constants");
assert.equal(Number(ssoMax[1]) + Number(calendarMax[1]), 5,
  "same-process SSO and Calendar App pool maximum must aggregate to exactly five connections");
assert.match(integrationRunner, /file !== appRuntimeFile/,
  "App-owned runtime tests must be excluded from the legacy-root integration process");
assert.match(integrationRunner, /spawnSync\([\s\S]*?appRuntimePreloads[\s\S]*?appRuntimeFile/,
  "App-owned runtime tests must execute in their own child process");
assert.ok(integrationRunner.includes("./apps/sso/tests/request-rate-limit-runtime-test-bridge.ts") && integrationRunner.includes("ssoRequestRuntimeFile"),
  "the request-rate-limit runtime must run in a separate isolated process with its owner-local bridge");
assert.ok(integrationRunner.includes("./apps/sso/tests/runtime-test-bridge.ts") && integrationRunner.includes("./apps/calendar/tests/runtime-test-bridge.ts"),
  "the isolated runtime process must preload both owner-local test bridges");
assert.ok(
  integrationRunner.indexOf("const coreResult = spawnSync") < integrationRunner.indexOf("const appRuntimeResult =") &&
  integrationRunner.indexOf("const appRuntimeResult =") < integrationRunner.indexOf("const opaqueHttpResult ="),
  "Legacy-root, App-owned runtime, and OPAQUE HTTP test processes must run sequentially",
);

for (const source of schemaFiles) {
  assert.doesNotMatch(
    source,
    /from\s+["']\.\/[^"']+\.js["']|export\s+\*\s+from\s+["']\.\/[^"']+\.js["']/,
    "schema TypeScript modules must not use .js specifiers that Turbopack cannot resolve",
  );
}

// Keep the runtime cutover enforceable: historical Prisma SQL and its audit
// utilities are intentionally excluded, but executable application sources
// must never reintroduce a Prisma import, client, or query call.
// Repository-only policy and migration-forensics scripts are not application
// runtime sources. The document-governance checker intentionally contains
// legacy-token patterns so it can reject obsolete instructions in Markdown;
// scanning those patterns as executable Prisma dependencies would be a false
// positive. Keep the actual application/runtime source scan strict.
const excludedNonRuntimeChecks = new Set([
  "scripts/check-drizzle-runtime-contract.mjs",
  "scripts/check-document-governance.mjs",
  "scripts/lib/monorepo-boundary-policy.mjs",
  "scripts/check-legacy-prisma-migrations.mjs",
  "scripts/export-legacy-prisma-migration-sha256.mjs",
]);
const sourceExtensions = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const sourceRoots = ["app", "apps", "components", "lib", "scripts", "tests"];

async function collectSourceFiles(directory) {
  const entries = await readdir(new URL("../" + directory + "/", import.meta.url), { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relativePath = directory + "/" + entry.name;
    if (entry.isDirectory()) {
      files.push(...await collectSourceFiles(relativePath));
    } else if (entry.isFile()) {
      const extension = entry.name.slice(entry.name.lastIndexOf("."));
      if (sourceExtensions.has(extension) && !excludedNonRuntimeChecks.has(relativePath)) {
        files.push(relativePath);
      }
    }
  }
  return files;
}

const sourceFiles = (await Promise.all(sourceRoots.map(collectSourceFiles))).flat();
const legacyRuntimePattern = /@prisma\/|PrismaClient|\bprisma\.(?:\$|[a-z])/i;
for (const relativePath of sourceFiles) {
  const source = await readFile(new URL("../" + relativePath, import.meta.url), "utf8");
  const ssoRequestTestSeamImport = /import\s*\{[^}]*\bcreateSsoRequestRateLimitRuntimeForTest\b[^}]*\}\s*from\s*["'][^"']+["']/s;
  if (ssoRequestTestSeamImport.test(source)) assert.equal(relativePath, "apps/sso/tests/request-rate-limit-runtime-test-bridge.ts", "SSO request runtime test seam may only be imported by its owner-local bridge");
  const ssoTestSeamImport = /import\s*\{[^}]*\bcreateSsoDatabaseRuntimeForTest\b[^}]*\}\s*from\s*["'][^"']+["']/s;
  if (ssoTestSeamImport.test(source)) assert.equal(relativePath, "apps/sso/tests/runtime-test-bridge.ts", "SSO test seam may only be imported by its owner-local bridge");
  const calendarTestSeamImport = /import\s*\{[^}]*\bcreateCalendarDatabaseRuntimeForTest\b[^}]*\}\s*from\s*["'][^"']+["']/s;
  if (calendarTestSeamImport.test(source)) assert.equal(relativePath, "apps/calendar/tests/runtime-test-bridge.ts", "Calendar test seam may only be imported by its owner-local bridge");
  assert.doesNotMatch(source, legacyRuntimePattern,
    relativePath + " must not depend on Prisma runtime APIs");
  assert.doesNotMatch(source, /from\s+["']prisma["']|require\(["']prisma["']\)/i,
    relativePath + " must not import the Prisma CLI package");
}

const manifest = JSON.parse(packageJson);
const runtimeDependencies = {
  ...manifest.dependencies,
  ...manifest.devDependencies,
};
assert.equal(
  Object.keys(runtimeDependencies).some((name) => name === "prisma" || name.startsWith("@prisma/")),
  false,
  "Prisma packages must not return to the project dependency graph",
);

console.log("Legacy and App-owned Drizzle PostgreSQL pool lifecycles, schema resolution, and Prisma-free source contracts passed.");
