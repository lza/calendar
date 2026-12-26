import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [client, schemaFiles] = await Promise.all([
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
  ].map((file) => readFile(new URL(\`../lib/db/schema/\${file}\`, import.meta.url), "utf8"))),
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

console.log("Shared Drizzle PostgreSQL pool and schema resolution contract passed.");
