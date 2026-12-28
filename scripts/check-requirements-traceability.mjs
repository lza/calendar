import { access, readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { validateStageProgressMatrix } from "./lib/stage-progress-matrix-policy.mjs";
import { validateWp0RemediationDisposition } from "./lib/wp0-remediation-disposition-policy.mjs";
import { validateSingleActiveWorkItem } from "./lib/single-active-work-item-policy.mjs";

const matrixPath = "docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md";
const registerPath = "docs/architecture/PLATFORM-DECISION-REGISTER.md";
const inventoryPath = "docs/architecture/wp0-monorepo-migration-inventory.md";
const matrix = await readFile(matrixPath, "utf8");
const register = await readFile(registerPath, "utf8");
const inventory = await readFile(inventoryPath, "utf8");
const header = "| Requirement ID | 关联决策 ID | 全局要求 | 权威规范 | 主要代码入口 | 自动化测试/检查 | CI 门禁 | 证据 SHA | 状态/缺口 |";
const lines = matrix.split(/\r?\n/);
const headerIndex = lines.indexOf(header);
const errors = [];
const lifecycle = ["APPROVED", "DOCUMENTED", "IMPLEMENTED", "CI_VERIFIED", "RELEASE_ACCEPTED", "PENDING", "MISSING"];
const decisionIds = new Set([...register.matchAll(/\|\s*(ADR-\d{3})\s*\|/g)].map(match => match[1]));
const pathPattern = /(?:^|[\s;；\x60])((?:docs|lib|app|tests|scripts|config|drizzle|archive|packages|\.github)\/[^\s;；,\x60]+)/g;

if (headerIndex < 0) {
  errors.push("Traceability matrix header is missing or has drifted.");
} else {
  const rows = [];
  for (let index = headerIndex + 2; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.startsWith("| GOV-")) {
      if (rows.length > 0 && line.startsWith("|")) continue;
      if (rows.length > 0) break;
      continue;
    }
    const cells = line.split("|").slice(1, -1).map(cell => cell.trim());
    if (cells.length !== 9) {
      errors.push("Line " + (index + 1) + ": expected 9 cells, received " + cells.length + ".");
      continue;
    }
    rows.push({ line: index + 1, cells });
  }
  if (rows.length < 20) errors.push("Expected at least 20 governance requirements; found " + rows.length + ".");
  const seen = new Set();
  for (const row of rows) {
    const [id, adrCell, requirement, authority, code, tests, ci, evidence, status] = row.cells;
    if (!/^GOV-[A-Z0-9]+-\d{3}$/.test(id)) errors.push("Line " + row.line + ": invalid Requirement ID " + id + ".");
    if (seen.has(id)) errors.push("Line " + row.line + ": duplicate Requirement ID " + id + ".");
    seen.add(id);
    const adrRefs = [...adrCell.matchAll(/ADR-\d{3}/g)].map(match => match[0]);
    if (adrRefs.length === 0) errors.push("Line " + row.line + ": no ADR decision source for " + id + ".");
    for (const adr of adrRefs) if (!decisionIds.has(adr)) errors.push("Line " + row.line + ": " + id + " references unknown " + adr + ".");
    for (const [label, value] of [["requirement", requirement], ["authoritative standard", authority], ["code entry", code], ["test/check", tests], ["CI gate", ci], ["status/gap", status]]) {
      if (!value || value === "—" || value === "-") errors.push("Line " + row.line + ": " + id + " has no " + label + " declaration.");
    }
    const declared = lifecycle.filter(state => new RegExp("\\b" + state + "\\b").test(status));
    if (!declared.includes("APPROVED")) errors.push("Line " + row.line + ": " + id + " must explicitly declare APPROVED.");
    if (!declared.includes("DOCUMENTED")) errors.push("Line " + row.line + ": " + id + " must explicitly declare DOCUMENTED.");
    if (!declared.some(state => ["IMPLEMENTED", "CI_VERIFIED", "RELEASE_ACCEPTED", "PENDING", "MISSING"].includes(state))) {
      errors.push("Line " + row.line + ": " + id + " must declare implementation/verification state or explicit gap.");
    }
    if (declared.includes("CI_VERIFIED")) {
      const hasCommitSha = /\b(?=[0-9a-f]{7,40}\b)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/i.test(evidence);
      const hasRun = /\bRun\s+\d+/i.test(evidence);
      if (!hasCommitSha || !hasRun) errors.push("Line " + row.line + ": " + id + " claims CI_VERIFIED without a commit SHA and workflow run.");
    }
    if (declared.includes("RELEASE_ACCEPTED") && !/(release|deployment|发布|部署|验收)/i.test(evidence)) {
      errors.push("Line " + row.line + ": " + id + " claims RELEASE_ACCEPTED without release/deployment evidence.");
    }
    for (const cell of [code, tests]) {
      for (const match of cell.matchAll(pathPattern)) {
        const candidate = match[1].replace(/[.)]+$/g, "");
        if (candidate.includes("*")) continue;
        try { await access(candidate); }
        catch { if (!/(待建|待创建|尚未建立|尚未创建|planned)/i.test(cell)) errors.push("Line " + row.line + ": " + id + " references missing repository path " + candidate + "."); }
      }
    }
    if ((evidence === "—" || evidence === "-") && !declared.includes("PENDING") && !declared.includes("MISSING")) {
      errors.push("Line " + row.line + ": " + id + " has no evidence and does not declare PENDING/MISSING.");
    }
  }
}
errors.push(...validateStageProgressMatrix(matrix).map(error => "Stage progress matrix: " + error));
errors.push(...validateSingleActiveWorkItem(matrix).map(error => "Active work item: " + error));

let changedPaths = [];
if (process.env.GITHUB_EVENT_PATH) {
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, "utf8"));
  if (event.pull_request) {
    const govRow = lines.find(line => line.startsWith("| GOV-GOVERNANCE-003 |"));
    const evidence = govRow?.split("|").slice(1, -1).map(cell => cell.trim())[7] ?? "";
    const baselineSha = evidence.match(/\b[0-9a-f]{40}\b/i)?.[0];
    if (!baselineSha) errors.push("GOV-GOVERNANCE-003 must declare its documentation baseline SHA before enforcing stage implementation timing.");
    else {
      try {
        changedPaths = execFileSync("git", ["diff", "--name-only", "--diff-filter=ACMR", baselineSha + "..." + event.pull_request.head.sha], { encoding: "utf8" }).trim().split(/\r?\n/).filter(Boolean);
      } catch {
        errors.push("Unable to compute changed paths since the approved WP0 disposition baseline commit.");
      }
    }
  }
}
errors.push(...validateWp0RemediationDisposition({ inventoryMarkdown: inventory, traceabilityMarkdown: matrix, changedPaths }));

if (errors.length) {
  for (const error of errors) console.error("ERROR: " + error);
  process.exitCode = 1;
} else {
  console.log("Requirement traceability passed: unique IDs, valid ADRs, explicit lifecycle states, existing code/test paths, and CI evidence declarations.");
}
