import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [client, prisma] = await Promise.all([
  readFile(new URL("../lib/db/client.ts", import.meta.url), "utf8"),
  readFile(new URL("../lib/prisma.ts", import.meta.url), "utf8"),
]);

assert.match(client, /new Pool\s*\(/, "the shared runtime must own the PostgreSQL pool");
assert.match(client, /drizzle\s*\(\s*pool\s*,\s*\{\s*schema\s*\}\s*\)/,
  "Drizzle must be constructed from the shared pool and typed schema");
assert.match(client, /globalForDatabase\.pgPool\s*=\s*pool/,
  "the shared pool must be retained in the process-global runtime");
assert.match(prisma, /new PrismaPg\s*\(\s*pool\s*\)/,
  "the transitional Prisma adapter must receive the exact shared pool");
assert.doesNotMatch(prisma, /new Pool\s*\(/,
  "the transitional Prisma module must not create a second pool");

console.log("Shared Drizzle/Prisma PostgreSQL pool contract passed.");
