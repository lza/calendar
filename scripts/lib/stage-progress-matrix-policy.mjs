const STAGES = Object.freeze([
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
]);
const GATES = Object.freeze(["G0", "G1", "G2", "G3", "G4"]);
const VALID_STATES = new Set(["NOT_STARTED", "IN_PROGRESS", "COMPLETE", "PENDING", "BLOCKED"]);
const ACTIVE_STATES = new Set(["IN_PROGRESS", "COMPLETE"]);

export function validateStageProgressMatrix(markdown) {
  const errors = [];
  if (typeof markdown !== "string") return ["Matrix content must be a string."];

  const lines = markdown.split(/\r?\n/);
  const wp0Line = lines.find(line => line.startsWith("| Monorepo 迁移前盘点 |"));
  if (!wp0Line) {
    errors.push("WP0 prerequisite row is missing.");
  }
  const wp0Cells = wp0Line?.split("|").slice(1, -1).map(cell => cell.trim()) ?? [];
  const wp0Status = wp0Cells[1];
  if (wp0Line && !["NOT_STARTED", "IN_PROGRESS", "CLOSED", "BLOCKED"].includes(wp0Status)) {
    errors.push("WP0 has an invalid state: " + wp0Status + ".");
  }

  const header = "| 阶段 | 阶段名称 | 治理环节 | 当前状态 | 当前证据 / 阻塞 / 待办 | 下一步 |";
  const headerIndex = lines.indexOf(header);
  if (headerIndex < 0) return errors.concat(["The ten-stage G0-G4 matrix header is missing."]);

  const cellsByKey = new Map();
  let sawRows = false;
  for (let index = headerIndex + 2; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.startsWith("|")) {
      if (sawRows) break;
      continue;
    }
    sawRows = true;
    const cells = line.split("|").slice(1, -1).map(cell => cell.trim());
    if (cells.length !== 6) {
      errors.push("Matrix line " + (index + 1) + " must contain exactly six cells.");
      continue;
    }
    const stage = Number(cells[0]);
    const [, stageName, gate, state, evidence, nextStep] = cells;
    if (!evidence) errors.push("Matrix line " + (index + 1) + " must include evidence and blocker details.");
    if (!nextStep) errors.push("Matrix line " + (index + 1) + " must include a next step.");
    if (!Number.isInteger(stage) || stage < 1 || stage > STAGES.length) {
      errors.push("Matrix line " + (index + 1) + " has an invalid stage number.");
      continue;
    }
    if (stageName !== STAGES[stage - 1]) errors.push("Stage " + stage + " has an unexpected name.");
    if (!GATES.includes(gate)) {
      errors.push("Stage " + stage + " has an invalid governance gate: " + gate + ".");
      continue;
    }
    if (!VALID_STATES.has(state)) {
      errors.push("Stage " + stage + " " + gate + " has an invalid state: " + state + ".");
      continue;
    }
    const key = stage + ":" + gate;
    if (cellsByKey.has(key)) errors.push("Duplicate matrix cell " + key + ".");
    cellsByKey.set(key, state);
  }

  for (let stage = 1; stage <= STAGES.length; stage += 1) {
    for (const gate of GATES) {
      const key = stage + ":" + gate;
      if (!cellsByKey.has(key)) errors.push("Missing matrix cell " + key + ".");
    }
  }

  const orderedKeys = [];
  for (let stage = 1; stage <= STAGES.length; stage += 1) {
    for (const gate of GATES) orderedKeys.push(stage + ":" + gate);
  }
  for (let index = 0; index < orderedKeys.length; index += 1) {
    const key = orderedKeys[index];
    const state = cellsByKey.get(key);
    if (!ACTIVE_STATES.has(state)) continue;
    const earlierIncomplete = orderedKeys.slice(0, index).find(previous => cellsByKey.get(previous) !== "COMPLETE");
    if (earlierIncomplete) errors.push("Cannot advance " + key + " before " + earlierIncomplete + " is COMPLETE.");
  }

  if (wp0Status !== "CLOSED" && cellsByKey.get("1:G0") !== "NOT_STARTED") {
    errors.push("Stage 1 G0 must remain NOT_STARTED until WP0 is CLOSED.");
  }
  return errors;
}
