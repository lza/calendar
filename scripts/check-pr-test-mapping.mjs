import { readFile } from "node:fs/promises";

const eventPath = process.env.GITHUB_EVENT_PATH;
if (!eventPath) {
  console.log("PR test-mapping check skipped outside GitHub Actions event context.");
  process.exit(0);
}
const event = JSON.parse(await readFile(eventPath, "utf8"));
const pullRequest = event.pull_request;
if (!pullRequest) {
  console.log("PR test-mapping check skipped for a non-pull-request event.");
  process.exit(0);
}
if (pullRequest.draft === true) {
  console.log("PR test-mapping check deferred while the pull request is Draft; it becomes mandatory before Ready for review.");
  process.exit(0);
}
const body = String(pullRequest.body ?? "");
const required = [
  "Summary",
  "Governance requirements (GOV IDs)",
  "Unit tests",
  "PostgreSQL integration tests",
  "Contract tests",
  "E2E tests",
  "Authorization & audit",
  "Migration & data retrieval",
  "CI evidence",
];
const errors = [];
const lines = body.split(/\r?\n/);
for (const heading of required) {
  const lineIndex = lines.findIndex(line => line.trim() === "## " + heading);
  if (lineIndex < 0) {
    errors.push("Missing required PR section: " + heading);
    continue;
  }
  const nextIndex = lines.findIndex((line, i) => i > lineIndex && /^##\s+/.test(line));
  const section = lines.slice(lineIndex + 1, nextIndex < 0 ? undefined : nextIndex)
    .join("\n").replace(/<!--[\s\S]*?-->/g, "").trim();
  if (!section) {
    errors.push("PR section contains no evidence: " + heading);
    continue;
  }
  if (["Unit tests", "PostgreSQL integration tests", "Contract tests", "E2E tests"].includes(heading) &&
      !/(?:tests?\/|\.test\.|\.spec\.|N\/A|不适用)/i.test(section)) {
    errors.push("PR test section must list test evidence or explicitly state N/A with a reason: " + heading);
  }
  if (heading === "Governance requirements (GOV IDs)" && !/(?:GOV-[A-Z0-9]+-\d{3}|N\/A|不适用)/i.test(section)) errors.push("Governance section must list GOV IDs or justified N/A.");
  if (heading === "Authorization & audit" && !/(?:[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*){2,}|N\/A|不适用)/i.test(section)) errors.push("Authorization & audit section must list operationKey values or justified N/A.");
  if (heading === "CI evidence" && !/(?:Run\s+\d+|pending|待执行|N\/A|不适用)/i.test(section)) errors.push("CI evidence section must list a workflow run or explicitly state pending/N/A.");
  if (/N\/A|不适用/i.test(section) && !/(?:because|reason|原因|由于|范围|不涉及|不需要|未触及)/i.test(section)) {
    errors.push("N/A requires a concrete reason: " + heading);
  }
}
if (errors.length) {
  for (const error of errors) console.error("ERROR: " + error);
  process.exitCode = 1;
} else {
  console.log("PR test-layer mapping passed: all required sections contain evidence or justified N/A.");
}
