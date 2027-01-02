import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { validateRequirementGovernance } from "./lib/requirement-governance-policy.mjs";

const eventPath = process.env.GITHUB_EVENT_PATH;
if (!eventPath) {
  console.log("Requirement governance check skipped outside GitHub Actions event context.");
  process.exit(0);
}
const event = JSON.parse(await readFile(eventPath, "utf8"));
const pullRequest = event.pull_request;
if (!pullRequest) {
  console.log("Requirement governance check skipped for a non-pull-request event.");
  process.exit(0);
}
if (pullRequest.draft === true) {
  console.log("Requirement governance check deferred while the pull request is Draft; it becomes mandatory before Ready for review.");
  process.exit(0);
}
const body = String(pullRequest.body ?? "");
const lines = body.split(/\r?\n/);
const heading = "## Requirement intake & documentation-first governance";
const headingIndex = lines.findIndex(line => line.trim() === heading);
const errors = [];
if (headingIndex < 0) errors.push("Missing required PR section: " + heading);
else {
  const nextIndex = lines.findIndex((line, index) => index > headingIndex && /^##\s+/.test(line));
  const section = lines.slice(headingIndex + 1, nextIndex < 0 ? undefined : nextIndex).join("\n").replace(/<!--[\s\S]*?-->/g, "");
  const fields = new Map();
  for (const line of section.split(/\r?\n/)) {
    const separator = line.indexOf(":");
    if (separator > 0) fields.set(line.slice(0, separator).trim(), line.slice(separator + 1).trim());
  }
  const read = key => fields.get(key);
  const intake = {
    newRequirement: read("New user requirement")?.toUpperCase(),
    globalScope: read("Global scope approved by user")?.toUpperCase(),
    govId: read("GOV ID"),
    adrId: read("ADR"),
    authorityDocument: read("Authority document"),
    documentationCommitSha: read("Documentation baseline commit"),
    implementationCommitSha: read("Implementation commit(s)"),
    reason: read("Scope/reason"),
  };
  const baseRef = "origin/" + pullRequest.base.ref;
  const headSha = pullRequest.head.sha;
  const commitShas = execFileSync("git", ["rev-list", "--reverse", baseRef + ".." + headSha], { encoding: "utf8" }).trim().split(/\r?\n/).filter(Boolean);
  const commits = commitShas.map(sha => ({
    sha,
    files: execFileSync("git", ["diff-tree", "--no-commit-id", "--name-only", "-r", sha], { encoding: "utf8" }).trim().split(/\r?\n/).filter(Boolean),
  }));
  const changedPaths = execFileSync("git", ["diff", "--name-only", "--diff-filter=ACMR", baseRef + "..." + headSha], { encoding: "utf8" }).trim().split(/\r?\n/).filter(Boolean);
  const [registry, decisionRegister, traceability] = await Promise.all([
    readFile("docs/architecture/DOCUMENT-STATUS-REGISTRY.json", "utf8").then(JSON.parse),
    readFile("docs/architecture/PLATFORM-DECISION-REGISTER.md", "utf8"),
    readFile("docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md", "utf8"),
  ]);
  errors.push(...validateRequirementGovernance({ intake, changedPaths, registry, decisionRegister, traceability, commits }));
}
if (errors.length) {
  for (const error of errors) console.error("ERROR: " + error);
  process.exitCode = 1;
} else console.log("Requirement intake and documentation-first governance checks passed.");
