import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

const catalog = JSON.parse(await readFile(resolve("config/audit-operation-catalog.json"), "utf8"));
const strict = process.argv.includes("--strict");
const errors = [];
const seenKeys = new Set();
const seenRoutes = new Set();
const extensions = [".ts", ".tsx"];

async function walk(directory) {
  const found = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...await walk(path));
    else if (entry.isFile() && extensions.some((extension) => path.endsWith(extension))) found.push(path);
  }
  return found;
}

for (const entry of catalog.entries ?? []) {
  if (!/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+$/.test(entry.operationKey ?? "")) errors.push(`Invalid operation key: ${entry.operationKey}`);
  if (seenKeys.has(entry.operationKey)) errors.push(`Duplicate operation key: ${entry.operationKey}`);
  seenKeys.add(entry.operationKey);
  const routeKey = `${entry.method} ${entry.route}`;
  if (seenRoutes.has(routeKey)) errors.push(`Duplicate catalog route: ${routeKey}`);
  seenRoutes.add(routeKey);
  if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(entry.method)) errors.push(`Unsupported method: ${routeKey}`);
  if (entry.auditRequired !== true) errors.push(`Protected API operation cannot silently opt out: ${routeKey}`);
  if (!entry.area || !entry.classification) errors.push(`Missing operation classification: ${routeKey}`);
  if (entry.implementationStatus !== "verified" && entry.implementationStatus !== "unverified") errors.push(`Invalid implementation status: ${routeKey}`);
  if (strict && entry.implementationStatus !== "verified") errors.push(`Unverified audit implementation: ${routeKey}`);
}

const routeFiles = await walk(resolve("app/api"));
const discovered = new Set();
for (const file of routeFiles.filter((path) => path.endsWith("route.ts") || path.endsWith("route.tsx"))) {
  const source = await readFile(file, "utf8");
  const route = "/" + relative(resolve("app"), file).replaceAll("\\", "/").replace(/\/route\.tsx?$/, "").replace(/\[([^\]]+)\]/g, "[$1]");
  const methods = new Set([
    ...[...source.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)/g)].map((match) => match[1]),
    ...[...source.matchAll(/export\s+const\s+(GET|POST|PUT|PATCH|DELETE)\s*=/g)].map((match) => match[1]),
  ]);
  for (const method of methods) discovered.add(`${method} ${route}`);
}

for (const operation of discovered) if (!seenRoutes.has(operation)) errors.push(`API operation missing from catalog: ${operation}`);
for (const operation of seenRoutes) if (!discovered.has(operation)) errors.push(`Stale catalog entry without API handler: ${operation}`);

const unverified = catalog.entries.filter((entry) => entry.implementationStatus !== "verified");
if (errors.length) {
  for (const error of errors) console.error("- " + error);
  throw new Error("Audit operation catalog contract failed.");
}
console.log(`Audit operation catalog passed: ${discovered.size} API operations inventoried; ${unverified.length} implementation(s) still require evidence.`);
if (strict && unverified.length) throw new Error("Strict audit release gate blocked by unverified operations.");
