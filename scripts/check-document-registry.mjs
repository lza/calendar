import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";

const registry = JSON.parse(await readFile("docs/architecture/DOCUMENT-STATUS-REGISTRY.json", "utf8"));
const ignored = new Set([".git", "node_modules", ".next", "coverage", "dist", "build", ".turbo"]);
const discovered = new Set();
async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignored.has(entry.name)) await walk(path.join(directory, entry.name));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
      discovered.add(path.relative(".", path.join(directory, entry.name)).replaceAll("\\", "/"));
    }
  }
}
await walk("docs");
for (const file of ["README.md", "AGENTS.md", "PRODUCT_ANALYSIS.md"]) {
  try { await access(file); discovered.add(file); } catch {}
}
const errors = [];
const entries = new Map();
for (const entry of registry.documents ?? []) {
  if (entries.has(entry.path)) errors.push("Duplicate document registry entry: " + entry.path);
  entries.set(entry.path, entry);
  if (!["AUTHORITATIVE", "ACTIVE", "HISTORICAL_SUPERSEDED", "EXECUTION_LEDGER"].includes(entry.status)) errors.push("Invalid lifecycle status: " + entry.path);
  if (!Array.isArray(entry.supersededBy)) errors.push("supersededBy must be an array: " + entry.path);
  try { await access(entry.path); } catch { errors.push("Registry path does not exist: " + entry.path); }
  if (entry.status === "HISTORICAL_SUPERSEDED") {
    if (!entry.supersededBy?.length) errors.push("Historical document lacks replacement authority: " + entry.path);
    const content = await readFile(entry.path, "utf8");
    const head = content.slice(0, 2200);
    if (!/HISTORICAL\s*\/\s*SUPERSEDED|历史快照，不作为当前实施依据/i.test(head)) {
      errors.push("Historical document must declare HISTORICAL / SUPERSEDED at the top: " + entry.path);
    }
    const linked = new Set();
    for (const match of head.matchAll(/\]\(([^)]+)\)/g)) {
      let target = match[1].trim().replace(/^<|>$/g, "");
      if (!target || /^(?:https?:|mailto:|tel:)/i.test(target)) continue;
      target = decodeURIComponent(target.split("#")[0].split("?")[0]);
      if (!target) continue;
      const resolved = path.resolve(path.dirname(entry.path), target);
      linked.add(path.relative(".", resolved).replaceAll("\\", "/"));
    }
    if (!(entry.supersededBy ?? []).some(replacement => linked.has(replacement))) {
      errors.push("Historical document must directly link at least one registered replacement authority near the top: " + entry.path);
    }
  }
  for (const replacement of entry.supersededBy ?? []) {
    try { await access(replacement); } catch { errors.push("Missing replacement document " + replacement + " for " + entry.path); }
  }
}
for (const file of discovered) if (!entries.has(file)) errors.push("Markdown document missing from lifecycle registry: " + file);
for (const file of entries.keys()) if (!discovered.has(file)) errors.push("Stale document registry entry: " + file);
if (errors.length) {
  for (const error of errors) console.error("ERROR: " + error);
  process.exitCode = 1;
} else {
  console.log("Document lifecycle registry passed: " + discovered.size + " Markdown files classified; every historical document has a direct replacement link.");
}
