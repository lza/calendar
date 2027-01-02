import { access, readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

const catalog = JSON.parse(await readFile(resolve("config/audit-operation-catalog.json"), "utf8"));
const strict = process.argv.includes("--strict");
const errors = [];
const metadataSource = await readFile(resolve("packages/sso-contracts/src/audit-metadata.ts"), "utf8");
const metadataEventTypes = new Set([...metadataSource.matchAll(/^\s{2}([A-Z][A-Z0-9_]+): z\./gm)].map((match) => match[1]));
const seenKeys = new Set();
const seenRoutes = new Set();
const extensions = [".ts", ".tsx", ".mjs", ".sh"];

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
  if (typeof entry.operationKeyPersisted !== "boolean") errors.push(`Missing operationKey persistence status: ${routeKey}`);
  if (!entry.area || !entry.classification) errors.push(`Missing operation classification: ${routeKey}`);
  if (entry.implementationStatus !== "verified" && entry.implementationStatus !== "unverified") errors.push(`Invalid implementation status: ${routeKey}`);
  if (!["verified", "pending"].includes(entry.outcomeCoverageStatus)) errors.push("Missing outcome branch coverage status: " + routeKey);
  if (entry.outcomeCoverageStatus === "pending" && !entry.outcomeCoverageReason) errors.push("Pending outcome coverage requires an explicit gap reason: " + routeKey);
  if (strict && entry.outcomeCoverageStatus !== "verified") errors.push("Strict audit release gate blocked by incomplete outcome coverage: " + routeKey);
  if (entry.implementationStatus === "verified") {
    if (!entry.eventTypes?.length || !entry.evidence?.length) errors.push(`Verified operation lacks event/evidence references: ${routeKey}`);
    for (const eventType of entry.eventTypes ?? []) if (!metadataEventTypes.has(eventType)) errors.push(`Unknown audit event type ${eventType}: ${routeKey}`);
    for (const evidencePath of entry.evidence ?? []) {
      try { await access(resolve(evidencePath)); }
      catch { errors.push(`Missing audit evidence file ${evidencePath}: ${routeKey}`); }
    }
  } else if (!entry.reviewReason) errors.push(`Unverified operation must state its audit review gap: ${routeKey}`);
  if (entry.operationKeyPersisted === true) {
    let foundOperationKey = false;
    const implementationEvidence = (entry.evidence ?? []).filter((evidencePath) => !evidencePath.startsWith("tests/"));
    for (const evidencePath of implementationEvidence) {
      try {
        const source = await readFile(resolve(evidencePath), "utf8");
        if (source.includes(entry.operationKey)) foundOperationKey = true;
      } catch { /* evidence-path errors are reported above */ }
    }
    if (!foundOperationKey) errors.push(`Operation key is not bound by production implementation evidence: ${routeKey}`);
  }
  if (strict && (entry.implementationStatus !== "verified" || entry.operationKeyPersisted !== true)) {
    errors.push(`Strict audit release gate blocked: ${routeKey}`);
  }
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

const pageReads = catalog.serverComponentReads ?? [];
const seenPageReads = new Set();
for (const entry of pageReads) {
  const pageKey = String(entry.page) + " " + String(entry.operationKey);
  if (seenPageReads.has(pageKey)) errors.push("Duplicate server component read: " + pageKey);
  seenPageReads.add(pageKey);
  if (entry.auditRequired !== true) errors.push("Server component sensitive read cannot opt out: " + pageKey);
  if (entry.implementationStatus !== "verified") errors.push("Server component read is not verified: " + pageKey);
  if (!["verified", "pending"].includes(entry.outcomeCoverageStatus)) errors.push("Server Component read lacks outcome coverage status: " + pageKey);
  if (entry.outcomeCoverageStatus === "pending" && !entry.outcomeCoverageReason) errors.push("Pending Server Component outcome coverage requires a gap reason: " + pageKey);
  if (strict && entry.outcomeCoverageStatus !== "verified") errors.push("Strict audit release gate blocked by Server Component outcome coverage: " + pageKey);
  if (!metadataEventTypes.has(entry.eventTypes?.[0] ?? "")) errors.push("Unknown server component audit event: " + pageKey);
  if (!entry.evidence?.length) errors.push("Server component read lacks evidence: " + pageKey);
  let foundPage = false;
  let foundOperationKey = false;
  let foundAuditedService = false;
  const requiredEvents = entry.eventTypes ?? [];
  if (requiredEvents.length === 0) errors.push("Server component read lacks an audit event: " + pageKey);
  for (const evidencePath of (entry.evidence ?? []).filter((path) => !path.startsWith("tests/"))) {
    try {
      const source = await readFile(resolve(evidencePath), "utf8");
      if (evidencePath === entry.page) foundPage = true;
      if (source.includes(entry.operationKey)) {
        foundOperationKey = true;
        const hasAllEvents = requiredEvents.every((eventType) => source.includes(eventType));
        const hasAuditWriter = /appendCalendarAuditEvent|authAuditEvent/.test(source);
        if (hasAllEvents && hasAuditWriter) foundAuditedService = true;
      }
    } catch { errors.push("Missing server component evidence file " + evidencePath + ": " + pageKey); }
  }
  if (!foundPage) errors.push("Server component read lacks page evidence: " + pageKey);
  if (!foundOperationKey) errors.push("Server component operation key is not bound by evidence: " + pageKey);
  if (!foundAuditedService) errors.push("Server component operation lacks matching event type and audit writer evidence: " + pageKey);
}
const maintenanceScripts = catalog.maintenanceScripts ?? [];
const seenMaintenanceScripts = new Set();
const seenMaintenanceOperationKeys = new Set();
for (const entry of maintenanceScripts) {
  if (!entry.script?.startsWith("scripts/")) errors.push("Invalid maintenance script path: " + entry.script);
  if (seenMaintenanceScripts.has(entry.script)) errors.push("Duplicate maintenance script inventory entry: " + entry.script);
  seenMaintenanceScripts.add(entry.script);
  if (typeof entry.auditRequired !== "boolean") errors.push("Missing maintenance audit disposition: " + entry.script);
  if (!["verified", "unverified", "test-only", "read-only"].includes(entry.implementationStatus)) {
    errors.push("Invalid maintenance implementation status: " + entry.script);
  }
  if (!entry.classification || !entry.reason) errors.push("Maintenance script lacks classification/reason: " + entry.script);
  if (entry.auditRequired && !/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+$/.test(entry.operationKey ?? "")) {
    errors.push("Audited maintenance script lacks a stable operation key: " + entry.script);
  }
  if (entry.auditRequired) {
    if (seenMaintenanceOperationKeys.has(entry.operationKey)) errors.push("Duplicate maintenance operation key: " + entry.operationKey);
    seenMaintenanceOperationKeys.add(entry.operationKey);
  }
  try { await access(resolve(entry.script)); }
  catch { errors.push("Missing maintenance script file: " + entry.script); }
  if (strict && entry.auditRequired && entry.implementationStatus !== "verified") {
    errors.push("Strict audit release gate blocked by maintenance operation: " + entry.script);
  }
}
const plannedMaintenanceOperations = catalog.plannedMaintenanceOperations ?? [];
const plannedOperationKeys = new Set(seenMaintenanceOperationKeys);
for (const entry of plannedMaintenanceOperations) {
  if (!/^[a-z][a-z0-9]*(?:[.][a-z][a-z0-9]*)+$/.test(entry.operationKey ?? "")) errors.push("Invalid planned maintenance operation key: " + entry.operationKey);
  if (plannedOperationKeys.has(entry.operationKey)) errors.push("Duplicate planned maintenance operation key: " + entry.operationKey);
  plannedOperationKeys.add(entry.operationKey);
  if (entry.owner !== "sso") errors.push("Planned auth-rate-limit cleanup must be SSO-owned: " + entry.operationKey);
  if (!entry.entrypoint?.startsWith("apps/sso/")) errors.push("Planned SSO maintenance entrypoint must be under apps/sso/: " + entry.entrypoint);
  if (entry.implementationStatus !== "planned") errors.push("Planned SSO maintenance operation must remain planned until Stage 10 real runtime acceptance: " + entry.operationKey);
  if (entry.auditRequired !== true) errors.push("Planned SSO maintenance operation must require audit: " + entry.operationKey);
  if (entry.actorType !== "workload") errors.push("Planned SSO maintenance actor must be workload identity: " + entry.operationKey);
  if (JSON.stringify(entry.eventTypes) !== JSON.stringify(["STARTED", "SUCCEEDED", "FAILED", "SKIPPED_OVERLAP"])) errors.push("Planned SSO maintenance operation has an invalid event phase set: " + entry.operationKey);
  if (JSON.stringify(entry.metadataFields) !== JSON.stringify(["runId", "invocationId", "attempt", "result", "cutoff", "deletedCount"])) errors.push("Planned SSO maintenance operation has an invalid metadata allowlist: " + entry.operationKey);
  if (!entry.reason) errors.push("Planned SSO maintenance operation requires a G4 deferral reason: " + entry.operationKey);
}
const discoveredScripts = new Set((await walk(resolve("scripts"))).map((path) => relative(resolve("."), path).replaceAll("\\", "/")));
for (const script of discoveredScripts) if (!seenMaintenanceScripts.has(script)) errors.push("Maintenance script missing from inventory: " + script);
for (const script of seenMaintenanceScripts) if (!discoveredScripts.has(script)) errors.push("Stale maintenance script inventory entry: " + script);
const pageReadPaths = new Set(pageReads.map((entry) => entry.page));
const appFiles = await walk(resolve("app"));
for (const file of appFiles.filter((path) => path.endsWith("/page.tsx") || path.endsWith("/layout.tsx"))) {
  const relativePath = relative(resolve("."), file).replaceAll("\\", "/");
  const source = await readFile(file, "utf8");
  const hasDirectDatabaseQuery = /\bdb\.(?:select|insert|update|delete|execute|query)\s*\(/.test(source);
  if (hasDirectDatabaseQuery && !pageReadPaths.has(relativePath)) {
    errors.push("Server Component direct database access missing from sensitive-read catalog: " + relativePath);
  }
}
const deployScript = await readFile(resolve("scripts/deploy-ubuntu.sh"), "utf8");
if (!deployScript.includes("audit:check-operation-catalog:release")) {
  errors.push("Production deployment script must run the strict audit completeness release gate.");
}
const unverified = catalog.entries.filter((entry) => entry.implementationStatus !== "verified");
const pendingOutcomes = [...catalog.entries, ...pageReads].filter((entry) => entry.outcomeCoverageStatus !== "verified");
if (errors.length) {
  for (const error of errors) console.error("- " + error);
  throw new Error("Audit operation catalog contract failed.");
}
console.log(`Audit operation catalog passed: ${discovered.size} API operations and ${pageReads.length} sensitive Server Component reads plus ${maintenanceScripts.length} maintenance scripts and ${plannedMaintenanceOperations.length} planned SSO maintenance operation(s) inventoried; ${maintenanceScripts.filter((entry) => entry.auditRequired && entry.implementationStatus !== "verified").length} privileged maintenance operation(s) still require audit implementation; ${unverified.length} API implementation(s) still require evidence; ${pendingOutcomes.length} operation/page outcome matrix/matrices still require branch evidence.`);
if (strict && unverified.length) throw new Error("Strict audit release gate blocked by unverified operations.");
