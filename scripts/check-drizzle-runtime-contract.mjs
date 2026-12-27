import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const [client, schemaFiles, packageJson] = await Promise.all([
  readFile(new URL("../lib/db/client.ts", import.meta.url), "utf8"),
  Promise.all([
    "index.ts",
    "calendar.ts",
    "auth-core.ts",
    "auth-keys.ts",
    "auth-security.ts",
    "auth-recovery.ts",
    "opaque-login-state.ts",
    "password-reset.ts",
  ].map((file) => readFile(new URL("../lib/db/schema/" + file, import.meta.url), "utf8"))),
  readFile(new URL("../package.json", import.meta.url), "utf8"),
]);

assert.equal((client.match(/new Pool\s*\(/g) ?? []).length, 1,
  "the Drizzle runtime must own exactly one PostgreSQL pool");
assert.match(client, /drizzle\s*\(\s*pool\s*,\s*\{\s*schema\s*\}\s*\)/,
  "Drizzle must be constructed from the shared pool and typed schema");
assert.match(client, /globalForDatabase\.pgPool\s*=\s*pool/,
  "the shared pool must be retained in the process-global runtime");
assert.doesNotMatch(client, /Prisma|@prisma/,
  "the database runtime must not retain a Prisma compatibility layer");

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
const sourceRoots = ["app", "components", "lib", "scripts", "tests"];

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

console.log("Drizzle-only PostgreSQL runtime, schema resolution, and Prisma-free source contracts passed.");
