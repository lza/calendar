import { readFile } from "node:fs/promises";

const [rootAuth, ssoAuth, ssoIndex, rootIndex, adapter, manifest] = await Promise.all([
  readFile("lib/db/schema/auth-security.ts", "utf8"),
  readFile("apps/sso/db/schema/auth-rate-limit.ts", "utf8"),
  readFile("apps/sso/db/schema/index.ts", "utf8"),
  readFile("lib/db/schema/index.ts", "utf8"),
  readFile("lib/db/auth-rate-limit.ts", "utf8"),
  readFile("apps/sso/package.json", "utf8").then(JSON.parse),
]);
const errors = [];
const tablePattern = /pgTable\s*\(\s*["']AuthRateLimit["']/g;
if ([...rootAuth.matchAll(tablePattern)].length !== 0) errors.push("Root auth-security schema must not declare AuthRateLimit.");
if ([...ssoAuth.matchAll(tablePattern)].length !== 1) errors.push("SSO must contain exactly one canonical AuthRateLimit table declaration.");
if (!/import\s*\{\s*authRateLimit\s*\}\s*from\s*["']\.\/auth-rate-limit["']/.test(ssoIndex) || !/ssoSchema\s*=\s*\{[^}]*authRateLimit/.test(ssoIndex)) {
  errors.push("SSO schema projection must include the canonical AuthRateLimit declaration.");
}
const publicExport = /export\s*\{[^}]*authRateLimit[^}]*\}\s*from\s*["']@carve-time\/sso\/db-schema["']/;
if (!publicExport.test(rootIndex)) errors.push("Root aggregate schema must re-export AuthRateLimit through the SSO public db-schema subpath.");
if (!publicExport.test(adapter)) errors.push("Root AuthRateLimit compatibility adapter must use the SSO public db-schema subpath.");
const target = "./db/schema/index.ts";
const exportEntry = manifest.exports?.["./db-schema"];
if (exportEntry?.types !== target || exportEntry?.import !== target || exportEntry?.require !== target) {
  errors.push("SSO public db-schema export must resolve the canonical schema index for types, ESM and CommonJS.");
}
if (errors.length) {
  for (const error of errors) console.error("ERROR: " + error);
  process.exitCode = 1;
} else {
  console.log("SSO AuthRateLimit canonical schema ownership and public compatibility boundary passed.");
}
