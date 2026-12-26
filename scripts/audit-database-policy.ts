import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const schemaDirectory = path.join(root, "lib", "db", "schema");
const legacyMigrationsPath = path.join(root, "archive", "prisma-migrations");
const drizzleMigrationsPath = path.join(root, "drizzle", "migrations");
const strict = process.argv.includes("--strict");

// Migrations at or before this immutable historical baseline are inventory
// inputs. They must not be edited; later forward migrations remove their
// physical constraints. New migrations must never add them again.
const historicalBaseline = "20261222181000";

async function listTypeScriptFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listTypeScriptFiles(absolute));
    else if (entry.isFile() && /\.tsx?$/.test(entry.name)) files.push(absolute);
  }
  return files.sort();
}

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

// Remove SQL comments without changing offsets or line numbers, so policy
// findings point to the original migration source and comment examples are not
// mistaken for executable DDL.
function stripSqlComments(source: string): string {
  const chars = source.split("");
  let state: "normal" | "single" | "double" | "line" | "block" | "dollar" = "normal";
  let blockDepth = 0;
  let dollarDelimiter = "";

  const blank = (index: number) => {
    if (chars[index] !== "\n" && chars[index] !== "\r") chars[index] = " ";
  };

  for (let i = 0; i < source.length; i += 1) {
    const current = source[i];
    const next = source[i + 1];

    if (state === "line") {
      if (current === "\n" || current === "\r") state = "normal";
      else blank(i);
      continue;
    }

    if (state === "block") {
      if (current === "/" && next === "*") {
        blank(i);
        blank(i + 1);
        blockDepth += 1;
        i += 1;
      } else if (current === "*" && next === "/") {
        blank(i);
        blank(i + 1);
        blockDepth -= 1;
        i += 1;
        if (blockDepth === 0) state = "normal";
      } else {
        blank(i);
      }
      continue;
    }

    if (state === "single") {
      if (current === "'" && next === "'") {
        i += 1;
      } else if (current === "'") {
        state = "normal";
      }
      continue;
    }

    if (state === "double") {
      if (current === '"' && next === '"') {
        i += 1;
      } else if (current === '"') {
        state = "normal";
      }
      continue;
    }

    if (state === "dollar") {
      if (source.startsWith(dollarDelimiter, i)) {
        i += dollarDelimiter.length - 1;
        state = "normal";
      }
      continue;
    }

    if (current === "-" && next === "-") {
      blank(i);
      blank(i + 1);
      i += 1;
      state = "line";
    } else if (current === "/" && next === "*") {
      blank(i);
      blank(i + 1);
      i += 1;
      blockDepth = 1;
      state = "block";
    } else if (current === "'") {
      state = "single";
    } else if (current === '"') {
      state = "double";
    } else if (current === "$") {
      const delimiter = source.slice(i).match(/^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/)?.[0];
      if (delimiter) {
        dollarDelimiter = delimiter;
        i += delimiter.length - 1;
        state = "dollar";
      }
    }
  }

  return chars.join("");
}

function locations(source: string, pattern: RegExp, originalSource = source) {
  const matches: Array<{ line: number; text: string }> = [];
  for (const match of source.matchAll(pattern)) {
    const offset = match.index ?? 0;
    const line = source.slice(0, offset).split("\n").length;
    const lineText = originalSource.split("\n")[line - 1]?.trim() ?? "";
    matches.push({ line, text: lineText });
  }
  return matches;
}

const schemaFiles = await listTypeScriptFiles(schemaDirectory);
const drizzleSchemaFindings: Array<{ file: string; line: number; label: string; text: string }> = [];
const drizzleSchemaChecks = [
  { label: "Drizzle foreignKey declarations", pattern: /\bforeignKey\s*\(/g },
  { label: "Drizzle references declarations", pattern: /\.references\s*\(/g },
  { label: "Drizzle relations declarations", pattern: /\brelations\s*\(/g },
  { label: "Drizzle unsafe delete actions", pattern: /\bonDelete\s*:\s*["']?(?:cascade|set null|set default)\b/gi },
];
for (const file of schemaFiles) {
  const source = await readFile(file, "utf8");
  const relative = path.relative(root, file);
  for (const check of drizzleSchemaChecks) {
    for (const item of locations(source, check.pattern)) {
      drizzleSchemaFindings.push({ file: relative, line: item.line, label: check.label, text: item.text });
    }
  }
}
console.log("PostgreSQL schema policy audit (static; no database connection)");
console.log(`Drizzle schema TypeScript files: ${schemaFiles.length}`);
console.log(`Drizzle ORM relation/foreign-key declarations: ${drizzleSchemaFindings.length}`);
for (const item of drizzleSchemaFindings) {
  console.log(`- DRIZZLE SCHEMA POLICY: ${item.file}:${item.line}: ${item.label}: ${item.text}`);
}

const checks = [
  { label: "Physical FOREIGN KEY declarations", pattern: /\bFOREIGN\s+KEY\b/gi },
  { label: "REFERENCES clauses", pattern: /\bREFERENCES\b/gi },
  { label: "Foreign-key referential actions", pattern: /\bON\s+(?:DELETE|UPDATE)\s+(?:CASCADE|SET\s+NULL|SET\s+DEFAULT|RESTRICT|NO\s+ACTION)\b/gi },
  { label: "Trigger definitions", pattern: /\bCREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER\b/gi },
  { label: "Function definitions (manual review)", pattern: /\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\b/gi },
];

const sqlFiles = (await Promise.all([
  listSqlFiles(legacyMigrationsPath),
  listSqlFiles(drizzleMigrationsPath),
])).flat().sort();
const historicalFiles: string[] = [];
const futureFiles: string[] = [];
const totals = new Map(checks.map((check) => [check.label, 0]));
let futureViolationCount = 0;
let hasForeignKeyCleanupMigration = false;
let hasTriggerCleanupMigration = false;

for (const file of sqlFiles) {
  const source = await readFile(file, "utf8");
  const scanSource = stripSqlComments(source);
  const relative = path.relative(root, file);
  const legacyArchive = relative.startsWith("archive/prisma-migrations/");
  const migrationName = legacyArchive
    ? path.basename(path.dirname(file))
    : path.basename(file, ".sql");
  const historical = legacyArchive && migrationName.slice(0, 14) <= historicalBaseline;
  if (historical) historicalFiles.push(relative);
  else futureFiles.push(relative);

  if (/pg_constraint[\s\S]*?contype\s*=\s*'f'/i.test(source) ||
      /DROP\s+CONSTRAINT[\s\S]{0,120}(?:FOREIGN KEY|fkey)/i.test(source)) {
    hasForeignKeyCleanupMigration = true;
  }
  if (/DROP\s+TRIGGER/i.test(source) && /DROP\s+FUNCTION/i.test(source)) {
    hasTriggerCleanupMigration = true;
  }

  for (const check of checks) {
    const found = locations(scanSource, check.pattern, source);
    totals.set(check.label, (totals.get(check.label) ?? 0) + found.length);
    for (const item of found) {
      const isCreationRule = check.label !== "Function definitions (manual review)";
      if (!historical && isCreationRule) futureViolationCount += 1;
      console.log(`- ${historical ? "HISTORICAL" : "NEW"} ${check.label}: ${relative}:${item.line}: ${item.text}`);
    }
  }
}

console.log(`\nScanned ${sqlFiles.length} SQL migration files (${historicalFiles.length} historical, ${futureFiles.length} after baseline).`);
for (const [label, count] of totals) console.log(`${label}: ${count}`);
console.log(`Foreign-key cleanup migration present: ${hasForeignKeyCleanupMigration}`);
console.log(`Trigger/function cleanup migration present: ${hasTriggerCleanupMigration}`);

if (strict) {
  const failures: string[] = [];
  if (drizzleSchemaFindings.length > 0) {
    failures.push(`${drizzleSchemaFindings.length} Drizzle schema relation/foreign-key declarations remain; use scalar IDs and application-layer validation.`);
  }
  if (futureViolationCount > 0) failures.push(`${futureViolationCount} new physical foreign-key/trigger declarations found after the historical baseline.`);
  if (!hasForeignKeyCleanupMigration) failures.push("No forward migration removing historical physical foreign keys has been found.");
  if (!hasTriggerCleanupMigration) failures.push("No forward migration removing the historical trigger/function has been found.");
  if (failures.length) {
    console.error("\nSTRICT POLICY CHECK FAILED:");
    for (const failure of failures) console.error(`- ${failure}`);
    process.exitCode = 1;
  } else {
    console.log("\nSTRICT POLICY CHECK PASSED.");
  }
} else {
  console.log("\nReport mode only. Historical migration creation statements are immutable archive; strict mode requires Drizzle schemas without ORM relations and forward migrations without physical foreign keys or triggers.");
}
