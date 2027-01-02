import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const roots = ["lib", "app", "scripts"].map((directory) => resolve(directory));
const violations = [];
const extensions = [".ts", ".tsx", ".js", ".mjs"];

async function inspectFile(path) {
  const source = await readFile(path, "utf8");
  const drizzleWrites = [...source.matchAll(/\.insert\s*\(\s*authAuditEvent\s*\)\s*\.values\s*\(\s*\{([\s\S]*?)\}\s*\)/gi)];
  for (const match of drizzleWrites) {
    if (!/metadata\s*:\s*buildAuthAuditMetadata\s*\(/.test(match[1])) {
      violations.push(path + " (Drizzle INSERT without buildAuthAuditMetadata)");
    }
  }
  const rawWrites = [...source.matchAll(/INSERT\s+INTO\s+(?:(?:"public"|public)\.)?(?:"AuthAuditEvent"|AuthAuditEvent)\b[\s\S]*?\`/gi)];
  for (const match of rawWrites) {
    if (!/buildAuthAuditMetadata\s*\(/.test(match[0])) {
      violations.push(path + " (raw SQL INSERT without buildAuthAuditMetadata)");
    }
  }
}

async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await walk(path);
    else if (entry.isFile() && extensions.some((extension) => path.endsWith(extension))) await inspectFile(path);
  }
}

for (const root of roots) await walk(root);
if (violations.length) {
  for (const violation of violations) console.error("- " + violation);
  throw new Error("All AuthAuditEvent writes must use the strict metadata allowlist.");
}
console.log("Audit metadata write policy passed: every application INSERT uses buildAuthAuditMetadata.");
