import { readFile } from "node:fs/promises";

const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const expected = {
  "db:init": "tsx scripts/assert-database-target.ts development && drizzle-kit migrate && pnpm db:seed-system-data && pnpm db:seed-festivals",
  "db:reset": "tsx scripts/assert-database-target.ts reset && tsx scripts/reset-drizzle-database.ts && drizzle-kit migrate && pnpm db:seed-system-data && pnpm db:seed-festivals",
  "db:migrate": "drizzle-kit generate",
  "db:deploy": "tsx scripts/assert-database-target.ts deploy && drizzle-kit migrate",
  "db:studio": "tsx scripts/assert-database-target.ts development && drizzle-kit studio",
  "db:roles:provision": "node scripts/provision-database-roles.mjs",
  "db:assert-audit-privileges": "node scripts/assert-audit-ledger-privileges.mjs",
  "audit:check-metadata-writes": "node scripts/check-audit-metadata-write-policy.mjs",
  "test:integration": "tsx scripts/assert-database-target.ts deploy && node scripts/run-integration-tests.mjs",
};
for (const [name, command] of Object.entries(expected)) {
  if (pkg.scripts?.[name] !== command) throw new Error(`Expected ${name} to be: ${command}`);
  if (/prisma/i.test(command)) throw new Error(`${name} must not invoke Prisma.`);
}
console.log("Drizzle-only database lifecycle command contract passed.");
