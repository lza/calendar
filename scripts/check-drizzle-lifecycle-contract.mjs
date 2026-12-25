import { readFile } from "node:fs/promises";

const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const expected = {
  "db:migrate": "drizzle-kit generate",
  "db:deploy": "tsx scripts/assert-database-target.ts deploy && drizzle-kit migrate",
};
for (const [name, command] of Object.entries(expected)) {
  if (pkg.scripts?.[name] !== command) {
    throw new Error(`Expected ${name} to be: ${command}`);
  }
  if (/prisma/i.test(command)) {
    throw new Error(`${name} must not invoke Prisma.`);
  }
}
console.log("Drizzle database lifecycle command contract passed.");
