import assert from "node:assert/strict";
import { test } from "node:test";
import { validateWp0RemediationDisposition } from "../scripts/lib/wp0-remediation-disposition-policy.mjs";

const stageNames = [
  "Monorepo / SSO architecture", "Identity and tenancy", "PostgreSQL policy",
  "Logical references", "Drizzle authority", "SSO separation", "Calendar app",
  "PDP / PEP", "Admin governance", "Security and deployment",
];
const inventory = (overrides = {}) => {
  const rows = stageNames.map((name, index) =>
    `| ${index + 1} ${name} | Remediation ${index + 1} | Evidence ${index + 1} | Dependency and risk ${index + 1} | Acceptance ${index + 1} |`,
  );
  if (overrides.rows) rows.splice(0, rows.length, ...overrides.rows);
  return [
    "### 27.1 WP0 evidence boundary",
    "WP0 performs 只读盘点 and 事实核验 as evidence collection.",
    "不得为了满足 WP0 completion pull forward later implementation.",
    "目标阶段尚未准入时不得实施整改。",
    "WP0 closes when 证据充分 and 验收条件 are clear；不要求后续阶段整改在 WP0 内完成。",
    "",
    "### 27.2 逐阶段待办整改清单（只登记，不提前实施）",
    "| 目标阶段 | 待办整改项 | WP0 证据 / 现状 | 依赖与风险 | 后续验收条件 |",
    "|---|---|---|---|---|",
    ...rows,
  ].join("\n");
};
const matrix = (overrides = {}) => {
  const wp0 = overrides.wp0 ?? "IN_PROGRESS";
  const activeG4 = overrides.activeG4 ?? false;
  const rows = stageNames.flatMap((name, index) => ["G0", "G1", "G2", "G3", "G4"].map(gate =>
    `| ${index + 1} | ${name} | ${gate} | ${activeG4 && index === 0 && gate === "G4" ? "IN_PROGRESS" : "NOT_STARTED"} | evidence | next step |`,
  ));
  return [
    `| Monorepo 迁移前盘点 | ${wp0} | evidence | next step |`,
    "",
    "| 阶段 | 阶段名称 | 治理环节 | 当前状态 | 当前证据 / 阻塞 / 待办 | 下一步 |",
    "|---:|---|---|---|---|---|",
    ...rows,
  ].join("\n");
};
const valid = (overrides = {}) => ({
  inventoryMarkdown: inventory(),
  traceabilityMarkdown: matrix(),
  changedPaths: [],
  ...overrides,
});

test("accepts a complete ten-stage evidence backlog without implementation changes", () => {
  assert.deepEqual(validateWp0RemediationDisposition(valid()), []);
});

test("rejects invalid input and invalid field types", () => {
  assert.ok(validateWp0RemediationDisposition(null)[0].includes("input must be an object"));
  assert.ok(validateWp0RemediationDisposition({ ...valid(), inventoryMarkdown: null })[0].includes("inventory content"));
  assert.ok(validateWp0RemediationDisposition({ ...valid(), traceabilityMarkdown: null })[0].includes("Traceability matrix content"));
  assert.ok(validateWp0RemediationDisposition({ ...valid(), changedPaths: "app/page.tsx" })[0].includes("array"));
  assert.ok(validateWp0RemediationDisposition({ ...valid(), changedPaths: [42] })[0].includes("must be a string"));
});

test("requires the WP0 remediation backlog heading", () => {
  const errors = validateWp0RemediationDisposition({ ...valid(), inventoryMarkdown: "no backlog here" });
  assert.ok(errors.some(error => error.includes("heading is missing")));
});

test("accepts alternate target-stage admission wording", () => {
  const source = inventory().replace("目标阶段尚未准入时", "目标阶段未准入前");
  assert.deepEqual(validateWp0RemediationDisposition({ ...valid(), inventoryMarkdown: source }), []);
});

test("accepts the alternate explicit no-pull-forward wording", () => {
  const source = inventory().replace("不得为了满足 WP0 completion pull forward later implementation.", "不得为了清空 WP0而提前实施后续阶段任务。");
  assert.deepEqual(validateWp0RemediationDisposition({ ...valid(), inventoryMarkdown: source }), []);
});

test("requires explicit WP0 evidence-only boundary and closure conditions", () => {
  const source = inventory().replace("只读盘点", "implementation work");
  const altered = source
    .replace("不得为了满足 WP0 completion pull forward later implementation.", "no special rule")
    .replace("目标阶段尚未准入时不得实施整改。", "stage policy")
    .replace("不要求后续阶段整改在 WP0 内完成。", "all fixes must be done in WP0");
  const errors = validateWp0RemediationDisposition({ ...valid(), inventoryMarkdown: altered });
  assert.ok(errors.some(error => error.includes("read-only fact verification")));
  assert.ok(errors.some(error => error.includes("prohibit pulling later-stage")));
  assert.ok(errors.some(error => error.includes("before the target stage is admitted")));
  assert.ok(errors.some(error => error.includes("must not require later-stage remediation")));
  const missingEvidence = inventory().replace("证据充分", "evidence");
  assert.ok(validateWp0RemediationDisposition({ ...valid(), inventoryMarkdown: missingEvidence }).some(error => error.includes("sufficient evidence")));
  const missingAcceptance = inventory().replaceAll("验收条件", "acceptance");
  assert.ok(validateWp0RemediationDisposition({ ...valid(), inventoryMarkdown: missingAcceptance }).some(error => error.includes("sufficient evidence")));
});

test("accepts blank lines before the first backlog and matrix rows", () => {
  const source = inventory().replace("|---|---|---|---|---|\n| 1", "|---|---|---|---|---|\n\n| 1");
  const trace = matrix().replace("|---:|---|---|---|---|---|\n| 1", "|---:|---|---|---|---|---|\n\n| 1");
  assert.deepEqual(validateWp0RemediationDisposition({ ...valid(), inventoryMarkdown: source, traceabilityMarkdown: trace }), []);
});

test("requires the five-column backlog table", () => {
  const source = inventory().replace("| 目标阶段 | 待办整改项 | WP0 证据 / 现状 | 依赖与风险 | 后续验收条件 |", "| wrong | header |");
  assert.ok(validateWp0RemediationDisposition({ ...valid(), inventoryMarkdown: source }).some(error => error.includes("table header is missing")));
});

test("rejects malformed rows, invalid stage numbers, duplicates, and missing stages", () => {
  const baseRows = inventory().split("\n").filter(line => line.startsWith("| ") && /^\| \d+ /.test(line));
  const errors = validateWp0RemediationDisposition({
    ...valid(),
    inventoryMarkdown: inventory({ rows: [
      "| malformed | row |",
      "| invalid stage name | item | evidence | dependency | acceptance |",
      "| 0 Invalid | item | evidence | dependency | acceptance |",
      "| 1 Duplicate | item | evidence | dependency | acceptance |",
      ...baseRows.slice(0, 9),
    ] }),
  });
  assert.ok(errors.some(error => error.includes("exactly five cells")));
  assert.ok(errors.some(error => error.includes("stage number and name")));
  assert.ok(errors.some(error => error.includes("invalid stage number")));
  assert.ok(errors.some(error => error.includes("duplicate stage 1")));
  assert.ok(errors.some(error => error.includes("missing stage 10")));
});

test("rejects blank or placeholder remediation evidence and acceptance fields", () => {
  const rows = inventory().split("\n").filter(line => /^\| \d+ /.test(line));
  rows[0] = "| 1 Stage 1 | TODO | Evidence | — | Acceptance |";
  const errors = validateWp0RemediationDisposition({ ...valid(), inventoryMarkdown: inventory({ rows }) });
  assert.ok(errors.some(error => error.includes("remediation item")));
  assert.ok(errors.some(error => error.includes("dependency/risk")));
});

test("rejects malformed stage-matrix rows", () => {
  const source = matrix().replace("| 1 | Monorepo / SSO architecture | G0 | NOT_STARTED | evidence | next step |", "| malformed | row |");
  assert.deepEqual(validateWp0RemediationDisposition({ ...valid(), traceabilityMarkdown: source }), []);
});

test("requires a WP0 row and a valid WP0 state", () => {
  const missing = matrix().replace("| Monorepo 迁移前盘点 | IN_PROGRESS | evidence | next step |", "| unrelated | IN_PROGRESS | evidence | next step |");
  assert.ok(validateWp0RemediationDisposition({ ...valid(), traceabilityMarkdown: missing, changedPaths: ["app/example.ts"] }).some(error => error.includes("WP0 prerequisite row")));
  const invalid = matrix({ wp0: "DONE" });
  assert.ok(validateWp0RemediationDisposition({ ...valid(), traceabilityMarkdown: invalid }).some(error => error.includes("invalid WP0 state")));
});

test("requires the ten-stage G0-G4 matrix header", () => {
  const source = matrix().replace("| 阶段 | 阶段名称 | 治理环节 | 当前状态 | 当前证据 / 阻塞 / 待办 | 下一步 |", "| wrong | matrix |");
  assert.ok(validateWp0RemediationDisposition({ ...valid(), traceabilityMarkdown: source }).some(error => error.includes("G0-G4 header is missing")));
});

test("blocks business implementation changes while WP0 remains open", () => {
  const errors = validateWp0RemediationDisposition({ ...valid(), changedPaths: ["app/calendar/page.tsx", "lib/security/auth.ts"] });
  assert.ok(errors.some(error => error.includes("WP0 is not CLOSED")));
});

test("allows documentation, scripts, tests, and non-source paths while WP0 remains open", () => {
  const paths = ["docs/architecture/ADR-029.md", "scripts/check.mjs", "tests/check.test.mjs", "app/README.md"];
  assert.deepEqual(validateWp0RemediationDisposition({ ...valid(), changedPaths: paths }), []);
});

test("blocks implementation after WP0 closes until a G4 implementation gate is active", () => {
  const errors = validateWp0RemediationDisposition({
    ...valid(),
    traceabilityMarkdown: matrix({ wp0: "CLOSED" }),
    changedPaths: ["packages/calendar/src/index.ts"],
  });
  assert.ok(errors.some(error => error.includes("G4 implementation gate is IN_PROGRESS")));
});

test("allows implementation only when WP0 is closed and a G4 gate is active", () => {
  assert.deepEqual(validateWp0RemediationDisposition({
    ...valid(),
    traceabilityMarkdown: matrix({ wp0: "CLOSED", activeG4: true }),
    changedPaths: ["app/calendar/page.tsx", "drizzle/0003_stage.sql"],
  }), []);
});

test("skips blank lines before backlog and matrix rows and stops after each table", () => {
  const source = inventory().replace("| 1 Monorepo", "\n| 1 Monorepo") + "\n\n## following section";
  const trace = matrix().replace("| 1 | Monorepo", "\n| 1 | Monorepo") + "\n\n## following section";
  assert.deepEqual(validateWp0RemediationDisposition({ ...valid(), inventoryMarkdown: source, traceabilityMarkdown: trace }), []);
});
