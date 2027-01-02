const STAGE_COUNT = 10;
const BACKLOG_HEADING = "### 27.2 逐阶段待办整改清单（只登记，不提前实施）";
const BACKLOG_HEADER = "| 目标阶段 | 待办整改项 | WP0 证据 / 现状 | 依赖与风险 | 后续验收条件 |";
const MATRIX_HEADER = "| 阶段 | 阶段名称 | 治理环节 | 当前状态 | 当前证据 / 阻塞 / 待办 | 下一步 |";
const WP0_ROW_PREFIX = "| Monorepo 迁移前盘点 |";
const IMPLEMENTATION_ROOTS = ["app/", "apps/", "packages/", "lib/", "src/", "components/", "drizzle/", "db/"];
const IMPLEMENTATION_EXTENSIONS = /\.(?:ts|tsx|js|jsx|mjs|cjs|sql)$/;
const WP0_STATES = new Set(["NOT_STARTED", "IN_PROGRESS", "CLOSED", "BLOCKED"]);

export function validateWp0RemediationDisposition(input) {
  if (!input || typeof input !== "object") return ["WP0 disposition input must be an object."];
  const { inventoryMarkdown, traceabilityMarkdown, changedPaths = [] } = input;
  if (typeof inventoryMarkdown !== "string") return ["WP0 inventory content must be a string."];
  if (typeof traceabilityMarkdown !== "string") return ["Traceability matrix content must be a string."];
  if (!Array.isArray(changedPaths)) return ["Changed paths must be an array."];
  if (changedPaths.some(path => typeof path !== "string")) return ["Every changed path must be a string."];

  const errors = [];
  const headingIndex = inventoryMarkdown.indexOf(BACKLOG_HEADING);
  if (headingIndex < 0) return ["WP0 stage remediation backlog heading is missing."];

  const boundary = inventoryMarkdown.slice(0, headingIndex);
  if (!boundary.includes("只读盘点") || !boundary.includes("事实核验")) errors.push("WP0 must be evidence-only and include read-only fact verification.");
  if (!boundary.includes("不得为了满足") && !boundary.includes("不得为了清空 WP0")) {
    errors.push("WP0 must explicitly prohibit pulling later-stage implementation forward to clear WP0.");
  }
  if (!boundary.includes("目标阶段未准入前") && !boundary.includes("目标阶段尚未准入时")) errors.push("WP0 must prohibit implementation before the target stage is admitted.");
  if (!boundary.includes("不要求后续阶段整改在 WP0 内完成")) errors.push("WP0 closure must not require later-stage remediation to be completed inside WP0.");
  if (!boundary.includes("证据充分") || !boundary.includes("验收条件")) {
    errors.push("WP0 closure must require sufficient evidence and verifiable acceptance conditions.");
  }

  const sectionLines = inventoryMarkdown.slice(headingIndex).split(/\r?\n/);
  const headerIndex = sectionLines.indexOf(BACKLOG_HEADER);
  if (headerIndex < 0) return errors.concat(["WP0 stage remediation backlog table header is missing."]);
  const seenStages = new Set();
  let sawRows = false;
  for (let index = headerIndex + 2; index < sectionLines.length; index += 1) {
    const line = sectionLines[index];
    if (!line.startsWith("|")) {
      if (sawRows) break;
      continue;
    }
    sawRows = true;
    const cells = line.split("|").slice(1, -1).map(cell => cell.trim());
    if (cells.length !== 5) {
      errors.push("WP0 backlog row " + (index + 1) + " must contain exactly five cells.");
      continue;
    }
    const stageMatch = cells[0].match(/^(\d+)\s+(.+)$/);
    if (!stageMatch) {
      errors.push("WP0 backlog row " + (index + 1) + " must declare a stage number and name.");
      continue;
    }
    const stage = Number(stageMatch[1]);
    if (!Number.isInteger(stage) || stage < 1 || stage > STAGE_COUNT) {
      errors.push("WP0 backlog row " + (index + 1) + " has an invalid stage number.");
      continue;
    }
    if (seenStages.has(stage)) errors.push("WP0 backlog has duplicate stage " + stage + ".");
    seenStages.add(stage);
    for (const [cellIndex, label] of [[1, "remediation item"], [2, "WP0 evidence"], [3, "dependency/risk"], [4, "acceptance condition"]]) {
      const value = cells[cellIndex];
      if (!value || /^(?:—|-|TBD|TODO|待补充|待确认|N\/A)$/i.test(value)) {
        errors.push("WP0 backlog stage " + stage + " must declare " + label + ".");
      }
    }
  }
  for (let stage = 1; stage <= STAGE_COUNT; stage += 1) {
    if (!seenStages.has(stage)) errors.push("WP0 backlog is missing stage " + stage + ".");
  }

  const traceabilityLines = traceabilityMarkdown.split(/\r?\n/);
  const wp0Line = traceabilityLines.find(line => line.startsWith(WP0_ROW_PREFIX));
  let wp0Status;
  if (!wp0Line) {
    errors.push("Traceability matrix WP0 prerequisite row is missing.");
  } else {
    wp0Status = wp0Line.split("|").slice(1, -1).map(cell => cell.trim())[1];
    if (!WP0_STATES.has(wp0Status)) errors.push("Traceability matrix has an invalid WP0 state: " + wp0Status + ".");
  }

  const matrixHeaderIndex = traceabilityLines.indexOf(MATRIX_HEADER);
  let activeG4 = false;
  if (matrixHeaderIndex < 0) {
    errors.push("Traceability matrix ten-stage G0-G4 header is missing.");
  } else {
    let sawMatrixRows = false;
    for (let index = matrixHeaderIndex + 2; index < traceabilityLines.length; index += 1) {
      const line = traceabilityLines[index];
      if (!line.startsWith("|")) {
        if (sawMatrixRows) break;
        continue;
      }
      sawMatrixRows = true;
      const cells = line.split("|").slice(1, -1).map(cell => cell.trim());
      if (cells.length !== 6) continue;
      if (cells[2] === "G4" && cells[3] === "IN_PROGRESS") activeG4 = true;
    }
  }

  const implementationPaths = changedPaths.filter(path =>
    IMPLEMENTATION_ROOTS.some(root => path.startsWith(root)) && IMPLEMENTATION_EXTENSIONS.test(path),
  );
  if (implementationPaths.length > 0 && wp0Status !== undefined && wp0Status !== "CLOSED") {
    errors.push("Business implementation changes are prohibited while WP0 is not CLOSED: " + implementationPaths.join(", ") + ".");
  } else if (implementationPaths.length > 0 && !activeG4) {
    errors.push("Business implementation changes require an admitted stage whose G4 implementation gate is IN_PROGRESS: " + implementationPaths.join(", ") + ".");
  }
  return errors;
}
