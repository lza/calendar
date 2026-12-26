import { readFile } from "node:fs/promises";

const matrixPath = "docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md";
const registerPath = "docs/architecture/PLATFORM-DECISION-REGISTER.md";
const matrix = await readFile(matrixPath, "utf8");
const register = await readFile(registerPath, "utf8");

const header = "| Requirement ID | 关联决策 ID | 全局要求 | 权威规范 | 主要代码入口 | 自动化测试/检查 | CI 门禁 | 证据 SHA | 状态/缺口 |";
const lines = matrix.split(/\r?\n/);
const headerIndex = lines.indexOf(header);
const errors = [];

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
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    if (cells.length !== 9) {
      errors.push("Line " + (index + 1) + ": expected 9 cells, received " + cells.length + ".");
      continue;
    }
    rows.push({ line: index + 1, cells });
  }

  if (rows.length < 20) errors.push("Expected at least 20 governance requirements; found " + rows.length + ".");

  const seen = new Set();
  const decisionIds = new Set(
    [...register.matchAll(/\|\s*(ADR-\d{3})\s*\|/g)].map((match) => match[1]),
  );
  const statusPattern = /\b(APPROVED|DOCUMENTED|IMPLEMENTED|CI_VERIFIED|RELEASE_ACCEPTED|PENDING|MISSING)\b|已批准|已文档化|已写入|已实施|已实现|已通过|待|未|缺口|进行中|尚未|持续验证|持续维护/iu;

  for (const row of rows) {
    const [id, adrCell, requirement, authority, code, tests, ci, evidence, status] = row.cells;
    if (!/^GOV-[A-Z0-9]+-\d{3}$/.test(id)) errors.push("Line " + row.line + ": invalid Requirement ID " + id + ".");
    if (seen.has(id)) errors.push("Line " + row.line + ": duplicate Requirement ID " + id + ".");
    seen.add(id);

    const adrRefs = [...adrCell.matchAll(/ADR-\d{3}/g)].map((match) => match[0]);
    if (adrRefs.length === 0) errors.push("Line " + row.line + ": no ADR decision source for " + id + ".");
    for (const adr of adrRefs) {
      if (!decisionIds.has(adr)) errors.push("Line " + row.line + ": " + id + " references unknown " + adr + ".");
    }

    const required = [
      ["requirement", requirement],
      ["authoritative standard", authority],
      ["code entry", code],
      ["test/check", tests],
      ["CI gate", ci],
      ["status/gap", status],
    ];
    for (const [label, value] of required) {
      if (!value || value === "—" || value === "-") errors.push("Line " + row.line + ": " + id + " has no " + label + " declaration.");
    }
    if (!statusPattern.test(status)) errors.push("Line " + row.line + ": " + id + " must declare an explicit lifecycle state or pending gap.");
    if ((evidence === "—" || evidence === "-") && !/(PENDING|MISSING|待|未|缺口|进行中)/iu.test(status)) {
      errors.push("Line " + row.line + ": " + id + " has no evidence and does not explicitly declare the evidence gap.");
    }
    if (/\bCI_VERIFIED\b/.test(status) && (!/[a-f0-9]{7,40}/i.test(evidence) || !/\bRun\s+\d+/i.test(evidence))) {
      errors.push("Line " + row.line + ": " + id + " claims CI_VERIFIED without a commit SHA and workflow run.");
    }
    if (/\bRELEASE_ACCEPTED\b/.test(status) && !/(release|deployment|发布|部署|验收)/i.test(evidence)) {
      errors.push("Line " + row.line + ": " + id + " claims RELEASE_ACCEPTED without release/deployment evidence.");
    }
  }
}

if (errors.length > 0) {
  process.stderr.write(errors.map((error) => "ERROR: " + error).join("\n") + "\n");
  process.exitCode = 1;
} else {
  process.stdout.write("Requirement traceability matrix structure passed: unique IDs, ADR references, required evidence fields, and explicit lifecycle states.\n");
}
