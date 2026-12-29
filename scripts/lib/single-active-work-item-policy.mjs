export function validateSingleActiveWorkItem(markdown) {
  if (typeof markdown !== "string") return ["Traceability matrix content must be a string for active work-item validation."];

  const headings = [...markdown.matchAll(/^## 当前唯一活动工作项\s*$/gm)];
  if (headings.length !== 1) return ["Traceability matrix must contain exactly one '当前唯一活动工作项' section."];

  const declarations = [...markdown.matchAll(/^\s*-\s*ACTIVE_WORK_ITEM:\s*(.*?)\s*$/gm)];
  if (declarations.length !== 1) return ["Traceability matrix must declare exactly one ACTIVE_WORK_ITEM."];

  const declaration = declarations[0];
  const parsed = declaration[1].match(/^(GOV-[A-Z0-9]+-\d{3})\s+—\s+(.+)$/);
  if (!parsed || !parsed[2].trim()) return ["ACTIVE_WORK_ITEM must contain a valid GOV ID and a non-empty title separated by an em dash."];

  const sectionStart = headings[0].index + headings[0][0].length;
  const nextHeading = markdown.slice(sectionStart).search(/^##\s/m);
  const sectionEnd = nextHeading < 0 ? markdown.length : sectionStart + nextHeading;
  if (declaration.index < sectionStart || declaration.index >= sectionEnd) {
    return ["ACTIVE_WORK_ITEM declaration must be inside the '当前唯一活动工作项' section."];
  }

  const section = markdown.slice(sectionStart, sectionEnd);
  const requiredFields = ["目标/边界", "验收条件", "完成后的唯一下一项", "完整工作包范围（含纳入项/排除项）", "聚合依据（共同目标/服务边界/测试边界/验收依赖）", "必要拆分说明（无则明确写无；有则写客观理由、边界和依赖）"];
  const errors = [];
  for (const field of requiredFields) {
    const matches = [...section.matchAll(new RegExp("^[\\t ]*-[\\t ]*" + field + "[:：][\\t ]*(.*?)[\\t ]*$", "gm"))];
    if (matches.length !== 1) {
      errors.push("Active work item must declare exactly one '" + field + "' field.");
    } else if (!matches[0][1].trim()) {
      errors.push("Active work item field '" + field + "' must not be empty.");
    }
  }
  return errors;
}
