import assert from "node:assert/strict";
import { test } from "node:test";
import { validateStageProgressMatrix } from "../scripts/lib/stage-progress-matrix-policy.mjs";

const names = [
  "Monorepo / SSO 总体架构",
  "身份认证、授权、审计与多租户模型",
  "PostgreSQL 无物理外键规范",
  "逻辑引用与应用层完整性",
  "ORM 权威切换、逻辑引用与历史外键清理",
  "SSO 独立化",
  "Calendar 子应用",
  "PDP / PEP 多租户授权",
  "管理后台治理",
  "集成、安全验收与部署",
];
const gates = ["G0", "G1", "G2", "G3", "G4"];
const matrix = (overrides = {}) => {
  const wp0 = overrides.wp0 ?? "IN_PROGRESS";
  const cells = new Map(overrides.cells ?? []);
  const body = names.flatMap((name, index) => gates.map(gate => {
    const key = `${index + 1}:${gate}`;
    return `| ${index + 1} | ${name} | ${gate} | ${cells.get(key) ?? "NOT_STARTED"} | evidence / blocker | next step |`;
  }));
  if (overrides.duplicate) body.push(body[0]);
  if (overrides.omitLast) body.pop();
  if (overrides.badRow) body.unshift("| malformed | row |");
  return [
    "| Monorepo 迁移前盘点 | " + wp0 + " | pending |",
    "",
    "| 阶段 | 阶段名称 | 治理环节 | 当前状态 | 当前证据 / 阻塞 / 待办 | 下一步 |",
    "|---:|---|---|---|---|---|",
    ...body,
  ].join("\n");
};

test("accepts all 50 not-started cells while WP0 remains in progress", () => {
  assert.deepEqual(validateStageProgressMatrix(matrix()), []);
});


test("requires evidence, blocker details, and a next step for every cell", () => {
  const missingNext = matrix().replace(
    "| 1 | Monorepo / SSO 总体架构 | G0 | NOT_STARTED | evidence / blocker | next step |",
    "| 1 | Monorepo / SSO 总体架构 | G0 | NOT_STARTED | evidence / blocker |  |",
  );
  assert.ok(validateStageProgressMatrix(missingNext).some(error => error.includes("must include a next step")));
  const missingEvidence = matrix().replace(
    "| 1 | Monorepo / SSO 总体架构 | G0 | NOT_STARTED | evidence / blocker | next step |",
    "| 1 | Monorepo / SSO 总体架构 | G0 | NOT_STARTED |  | next step |",
  );
  assert.ok(validateStageProgressMatrix(missingEvidence).some(error => error.includes("must include evidence and blocker details")));
});


test("skips blank lines before the first matrix row", () => {
  const lines = matrix().split("\\n");
  lines.splice(4, 0, "");
  assert.deepEqual(validateStageProgressMatrix(lines.join("\\n")), []);
});


test("stops matrix parsing at the first non-table line after rows", () => {
  const lines = matrix().split("\\n");
  lines.push("", "## following section");
  assert.deepEqual(validateStageProgressMatrix(lines.join("\\n")), []);
});

test("requires a string matrix", () => {
  assert.ok(validateStageProgressMatrix(null).some(error => error.includes("must be a string")));
});

test("requires the WP0 prerequisite row and a valid WP0 state", () => {
  assert.ok(validateStageProgressMatrix("| other | IN_PROGRESS |").some(error => error.includes("WP0 prerequisite row")));
  assert.ok(validateStageProgressMatrix(matrix({ wp0: "DONE" })).some(error => error.includes("invalid state")));
});

test("requires the canonical stage matrix header", () => {
  assert.ok(validateStageProgressMatrix("| Monorepo 迁移前盘点 | IN_PROGRESS | x |").some(error => error.includes("header is missing")));
});

test("rejects malformed rows and missing cells", () => {
  const errors = validateStageProgressMatrix(matrix({ badRow: true, omitLast: true }));
  assert.ok(errors.some(error => error.includes("exactly six cells")));
  assert.ok(errors.some(error => error.includes("Missing matrix cell 10:G4")));
});

test("rejects invalid stage, gate, name, and state values", () => {
  let source = matrix();
  source = source.replace("| 1 | Monorepo / SSO 总体架构 | G0 | NOT_STARTED | evidence / blocker | next step |", "| 11 | Wrong | G0 | NOT_STARTED | evidence / blocker | next step |");
  source = source.replace("| 1 | Monorepo / SSO 总体架构 | G1 | NOT_STARTED | evidence / blocker | next step |", "| 1 | Wrong | G9 | NOT_STARTED | evidence / blocker | next step |");
  source = source.replace("| 1 | Monorepo / SSO 总体架构 | G2 | NOT_STARTED | evidence / blocker | next step |", "| 1 | Wrong | G2 | UNKNOWN | evidence / blocker | next step |");
  const errors = validateStageProgressMatrix(source);
  assert.ok(errors.some(error => error.includes("invalid stage number")));
  assert.ok(errors.some(error => error.includes("invalid governance gate")));
  assert.ok(errors.some(error => error.includes("unexpected name")));
  assert.ok(errors.some(error => error.includes("invalid state")));
});

test("rejects duplicate cells", () => {
  assert.ok(validateStageProgressMatrix(matrix({ duplicate: true })).some(error => error.includes("Duplicate matrix cell 1:G0")));
});

test("does not allow Stage 1 G0 before WP0 is closed", () => {
  const cells = new Map([["1:G0", "IN_PROGRESS"]]);
  assert.ok(validateStageProgressMatrix(matrix({ cells })).some(error => error.includes("until WP0 is CLOSED")));
});

test("allows the first gate after WP0 closes", () => {
  const cells = new Map([["1:G0", "IN_PROGRESS"]]);
  assert.deepEqual(validateStageProgressMatrix(matrix({ wp0: "CLOSED", cells })), []);
});

test("requires the previous gate to complete before advancing", () => {
  const cells = new Map([["1:G0", "COMPLETE"], ["1:G1", "IN_PROGRESS"]]);
  assert.deepEqual(validateStageProgressMatrix(matrix({ wp0: "CLOSED", cells })), []);
  const invalid = new Map([["1:G0", "IN_PROGRESS"], ["1:G1", "IN_PROGRESS"]]);
  assert.ok(validateStageProgressMatrix(matrix({ wp0: "CLOSED", cells: invalid })).some(error => error.includes("before 1:G0 is COMPLETE")));
});

test("requires the prior stage to complete before starting the next stage", () => {
  const cells = new Map([["1:G0", "COMPLETE"], ["2:G0", "IN_PROGRESS"]]);
  assert.ok(validateStageProgressMatrix(matrix({ wp0: "CLOSED", cells })).some(error => error.includes("before 1:G1 is COMPLETE")));
});
