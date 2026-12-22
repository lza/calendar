import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const schemaPath = path.join(root, "prisma", "schema.prisma");
const migrationsPath = path.join(root, "prisma", "migrations");
const strict = process.argv.includes("--strict");

async function listSqlFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listSqlFiles(absolute));
    else if (entry.isFile() && entry.name.endsWith(".sql")) files.push(absolute);
  }
  return files.sort();
}

function locations(source: string, pattern: RegExp) {
  const matches: Array<{ line: number; text: string }> = [];
  for (const match of source.matchAll(pattern)) {
    const offset = match.index ?? 0;
    const line = source.slice(0, offset).split("\n").length;
    const lineText = source.split("\n")[line - 1]?.trim() ?? "";
    matches.push({ line, text: lineText });
  }
  return matches;
}

const schema = await readFile(schemaPath, "utf8");
const relationModeEnabled = /^\s*relationMode\s*=\s*"prisma"\s*$/m.test(schema);
const prismaRelations = locations(schema, /@relation\s*\(/g);
console.log("PostgreSQL schema policy audit (static; no database connection)");
console.log(`Prisma relationMode=prisma: ${relationModeEnabled ? "present" : "MISSING"}`);
console.log(`Prisma @relation declarations: ${prismaRelations.length}`);
if (!relationModeEnabled && prismaRelations.length) {
  console.log("  Schema relation mode must be reviewed before generating future migrations.");
}

const checks = [
  { label: "Physical FOREIGN KEY declarations", pattern: /\bFOREIGN\s+KEY\b/gi },
  { label: "REFERENCES clauses", pattern: /\bREFERENCES\b/gi },
  { label: "Foreign-key referential actions", pattern: /\bON\s+(?:DELETE|UPDATE)\s+(?:CASCADE|SET\s+NULL|SET\s+DEFAULT|RESTRICT|NO\s+ACTION)\b/gi },
  { label: "Trigger definitions (manual review required)", pattern: /\bCREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER\b/gi },
  { label: "Function definitions (manual review required)", pattern: /\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\b/gi },
];

const sqlFiles = await listSqlFiles(migrationsPath);
const totals = new Map(checks.map((check) => [check.label, 0]));
for (const file of sqlFiles) {
  const source = await readFile(file, "utf8");
  const relative = path.relative(root, file);
  for (const check of checks) {
    const found = locations(source, check.pattern);
    totals.set(check.label, (totals.get(check.label) ?? 0) + found.length);
    for (const item of found) {
      console.log(`- ${check.label}: ${relative}:${item.line}: ${item.text}`);
    }
  }
}

console.log(`\nScanned ${sqlFiles.length} SQL migration files.`);
for (const [label, count] of totals) console.log(`${label}: ${count}`);

const physicalForeignKeyCount =
  (totals.get("Physical FOREIGN KEY declarations") ?? 0) +
  (totals.get("REFERENCES clauses") ?? 0) +
  (totals.get("Foreign-key referential actions") ?? 0);
const triggerCount = totals.get("Trigger definitions (manual review required)") ?? 0;

if (strict && (!relationModeEnabled || physicalForeignKeyCount > 0 || triggerCount > 0)) {
  console.error("\nSTRICT POLICY CHECK FAILED. Resolve the reported legacy schema/migration items before enabling this as a CI gate.");
  process.exitCode = 1;
} else if (strict) {
  console.log("\nSTRICT POLICY CHECK PASSED.");
} else {
  console.log("\nReport mode only. Use --strict after the legacy database cleanup is complete.");
}
