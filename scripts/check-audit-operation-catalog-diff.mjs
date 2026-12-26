import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { relative, resolve } from "node:path";
import { validateAuditOperationChangeReviews } from "../lib/security/audit-operation-change-review.mjs";

const eventPath = process.env.GITHUB_EVENT_PATH;
if (!eventPath) {
  console.log("Audit operation change review skipped outside GitHub Actions.");
  process.exit(0);
}
const event = JSON.parse(await readFile(eventPath, "utf8"));
const pullRequest = event.pull_request;
if (!pullRequest) {
  console.log("Audit operation change review skipped for a non-PR event.");
  process.exit(0);
}
if (pullRequest.draft === true) {
  console.log("Audit operation change review deferred while the PR is Draft; it is mandatory before review.");
  process.exit(0);
}
const baseSha = pullRequest.base?.sha;
const headSha = pullRequest.head?.sha;
if (!baseSha || !headSha) throw new Error("PR event is missing immutable base/head SHAs.");
const changedPaths = execFileSync("git", ["diff", "--name-only", "--diff-filter=ACMR", \`\${baseSha}...\${headSha}\`], { encoding: "utf8" })
  .split(/\r?\n/).filter(Boolean);
const routePaths = changedPaths.filter(path => /^app\/api\/.+\/route\.tsx?$/.test(path));
if (routePaths.length === 0) {
  console.log("No API route handler changed; incremental audit review is not required.");
  process.exit(0);
}
const catalogChanged = changedPaths.includes("config/audit-operation-catalog.json");
const catalog = JSON.parse(await readFile("config/audit-operation-catalog.json", "utf8"));
const changedOperations = [];
for (const routePath of routePaths) {
  if (!existsSync(routePath)) continue;
  const source = await readFile(routePath, "utf8");
  const route = "/" + relative(resolve("app"), resolve(routePath)).replaceAll("\\", "/").replace(/\/route\.tsx?$/, "").replace(/\[([^\]]+)\]/g, "[$1]");
  const methods = new Set([
    ...[...source.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)/g)].map(match => match[1]),
    ...[...source.matchAll(/export\s+const\s+(GET|POST|PUT|PATCH|DELETE)\s*=/g)].map(match => match[1]),
  ]);
  for (const method of methods) changedOperations.push({ method, route });
}
const errors = validateAuditOperationChangeReviews({ changedOperations, catalog, catalogChanged });
for (const error of errors) console.error("ERROR: " + error);
if (errors.length) process.exitCode = 1;
else console.log("Incremental audit catalog review passed for " + changedOperations.length + " changed API operation(s).");
