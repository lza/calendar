import assert from "node:assert/strict";
import { test } from "node:test";
import { validateSingleActiveWorkItem } from "../scripts/lib/single-active-work-item-policy.mjs";

const valid = `# Matrix

## 当前唯一活动工作项

- ACTIVE_WORK_ITEM: GOV-GOVERNANCE-004 — 完成单一主线执行规则的 G3 CI 门禁建设与验收。
- 目标/边界：只扩展现有 traceability CI 检查器，不实现业务功能。
- 验收条件：正向与负向策略测试通过，Shared CI 在精确 SHA 通过。
- 完成后的唯一下一项：恢复 G4 既有顺序中的第一个未完成事项。
- 完整工作包范围（含纳入项/排除项）：纳入同一目标的全部相关证据、实现、测试和文档；排除无关目标。
- 聚合依据（共同目标/服务边界/测试边界/验收依赖）：共享服务边界、测试设施和统一验收条件。
- 必要拆分说明（无则明确写无；有则写客观理由、边界和依赖）：无。

## 十阶段矩阵
`;

test("accepts exactly one fully specified active work item", () => {
  assert.deepEqual(validateSingleActiveWorkItem(valid), []);
});

test("rejects non-string matrix content", () => {
  assert.ok(validateSingleActiveWorkItem(null).some(error => error.includes("must be a string")));
});

test("rejects a missing active-work-item section", () => {
  assert.ok(validateSingleActiveWorkItem(valid.replace("## 当前唯一活动工作项", "## Other")).some(error => error.includes("exactly one")));
});

test("rejects a missing active-work-item declaration", () => {
  const source = valid.replace(/^\s*- ACTIVE_WORK_ITEM:.*\n/m, "");
  assert.ok(validateSingleActiveWorkItem(source).some(error => error.includes("exactly one ACTIVE_WORK_ITEM")));
});

test("rejects multiple active-work-item declarations", () => {
  const source = valid.replace("- 目标/边界：", "- ACTIVE_WORK_ITEM: GOV-GOVERNANCE-005 — 不允许并行工作。\n- 目标/边界：");
  assert.ok(validateSingleActiveWorkItem(source).some(error => error.includes("exactly one ACTIVE_WORK_ITEM")));
});

test("rejects malformed identifiers and empty titles", () => {
  const malformedId = valid.replace("GOV-GOVERNANCE-004", "GOV-INVALID");
  assert.ok(validateSingleActiveWorkItem(malformedId).some(error => error.includes("valid GOV ID")));
  const emptyTitle = valid.replace("GOV-GOVERNANCE-004 — 完成单一主线执行规则的 G3 CI 门禁建设与验收。", "GOV-GOVERNANCE-004 — ");
  assert.ok(validateSingleActiveWorkItem(emptyTitle).some(error => error.includes("valid GOV ID")));
});

test("requires each governance field exactly once", () => {
  const missing = valid.replace(/^- 验收条件：.*\n/m, "");
  assert.ok(validateSingleActiveWorkItem(missing).some(error => error.includes("验收条件")));
  const duplicate = valid.replace("- 目标/边界：", "- 目标/边界：\n- 目标/边界：重复声明。");
  assert.ok(validateSingleActiveWorkItem(duplicate).some(error => error.includes("exactly one '目标/边界'")));
});

test("rejects empty required field values", () => {
  const source = valid.replace(/^- 目标\/边界：.*$/m, "- 目标/边界：   ");
  assert.ok(validateSingleActiveWorkItem(source).some(error => error.includes("must not be empty")));
});

test("requires the active declaration to be inside its section", () => {
  const source = valid.replace("## 当前唯一活动工作项\n", "## 当前唯一活动工作项\n## Premature next section\n");
  assert.ok(validateSingleActiveWorkItem(source).some(error => error.includes("inside")));
});

test("accepts a final active-work-item section without a following heading", () => {
  const source = valid.replace("\n## 十阶段矩阵\n", "");
  assert.deepEqual(validateSingleActiveWorkItem(source), []);
});

test("rejects an active declaration placed before its section", () => {
  const declaration = valid.split("\n").find(line => line.startsWith("- ACTIVE_WORK_ITEM:"));
  const source = valid.replace(declaration + "\n", "").replace("## 当前唯一活动工作项\n", declaration + "\n\n## 当前唯一活动工作项\n");
  assert.ok(validateSingleActiveWorkItem(source).some(error => error.includes("inside")));
});

test("rejects a title containing only whitespace", () => {
  const source = valid.replace("GOV-GOVERNANCE-004 — 完成单一主线执行规则的 G3 CI 门禁建设与验收。", "GOV-GOVERNANCE-004 —    ");
  assert.ok(validateSingleActiveWorkItem(source).some(error => error.includes("non-empty title")));
});

test("does not let whitespace matching consume a following field line", () => {
  const source = valid.replace("- 目标/边界：只扩展现有 traceability CI 检查器，不实现业务功能。", "- 目标/边界：   \n- 验收条件：仍然存在。");
  assert.ok(validateSingleActiveWorkItem(source).some(error => error.includes("目标/边界") && error.includes("must not be empty")));
});


test("requires complete work-package scope, aggregation rationale and split rationale exactly once", () => {
  const fields = [
    "完整工作包范围（含纳入项/排除项）",
    "聚合依据（共同目标/服务边界/测试边界/验收依赖）",
    "必要拆分说明（无则明确写无；有则写客观理由、边界和依赖）",
  ];
  for (const field of fields) {
    const line = valid.split("\n").find(item => item.startsWith("- " + field + "："));
    assert.ok(line, "fixture must contain " + field);
    const missing = valid.replace(line + "\n", "");
    assert.ok(validateSingleActiveWorkItem(missing).some(error => error.includes(field) && error.includes("exactly one")));
    const duplicate = valid.replace(line, line + "\n" + line);
    assert.ok(validateSingleActiveWorkItem(duplicate).some(error => error.includes(field) && error.includes("exactly one")));
    const empty = valid.replace(line, "- " + field + "：   ");
    assert.ok(validateSingleActiveWorkItem(empty).some(error => error.includes(field) && error.includes("must not be empty")));
  }
});
