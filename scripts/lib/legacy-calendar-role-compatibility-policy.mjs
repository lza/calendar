export const REQUIRED = {
  adr36: [
    "## 10. 2026-12-31 — Legacy Calendar Role Compatibility（G0 approved）",
    "现有 SSO User 行中的 role 值仍是旧根应用 Calendar USER | ADMIN 的唯一兼容读取事实来源",
    "明确标记为临时兼容用途的 adapter/resolver",
    "角色缺失、未知、数据不一致、读取错误或兼容 adapter 不可用时，受保护操作必须拒绝",
    "不得默认 USER",
    "不得进入 SSO SDK、Subject identity、OIDC claims、SSO app schema projection、平台角色模型",
    "不得与正式启用的 SSO/Calendar 双 app pools 并存",
    "全部旧消费者和两个基础设施调用点完成迁移",
  ],
  adr37: [
    "## 11. 2026-12-31 — Legacy Calendar Role Compatibility runtime admission",
    "不得与两个正式 app-scoped pools 并存形成第三个业务 pool",
    "Calendar app runtime 不得承载旧 User.role 读取",
    "全部 28 个页面/API 消费模块、2 个基础设施调用点",
    "G4 自动化合同必须检查",
  ],
  gates: [
    "## 8. Legacy Calendar Role Compatibility — G3 pre-runtime admission contract",
    "现有 User.role 是旧根目录单体应用唯一兼容角色事实来源",
    "显式标记的 root compatibility adapter",
    "缺失、未知、不一致、读取失败或 adapter 不可用均必须 fail closed",
    "不得默认 USER",
    "旧角色不得进入 SSO SDK、Subject identity、OIDC claims、SSO schema projection",
    "不得与正式双 app pools 并存形成第三个业务 pool",
    "全部 28 个页面/API 模块、2 个基础设施调用点及相关 role/session/device consumers",
    "已批准合同在权威文档间一致、完整",
    "G4 runtime / migration 验收",
  ],
  blueprint: [
    "## 130.12 — Legacy Calendar Role Compatibility（2026-12-31，G0 approved）",
    "只能经明确标记的 root compatibility adapter 读取",
    "缺失、未知、不一致或读取失败一律 fail closed",
    "旧根聚合 runtime 不得与正式双 app pools 并存形成第三个 pool",
    "G3 自动化准入合同已实现并由精确 PR Shared CI Run 52948304015 CI_VERIFIED",
  ],
  matrix: [
    "Legacy Calendar Role Compatibility G3 admission 已由精确 PR Shared CI Run 52948304015 验证通过",
    "Legacy Calendar Role Compatibility admission CI_VERIFIED",
    "G3 saga policy CI_VERIFIED / role compatibility admission CI_VERIFIED",
  ],
  decisionRegister: [
    "ADR-036（过渡读取补充）",
    "用户于 2026-12-31 APPROVED",
    "G3 自动化 admission gate CI_VERIFIED（PR Shared CI Run 52948304015）",
  ],
};

export function validateLegacyCalendarRoleCompatibilityContract(documents) {
  if (documents === null || typeof documents !== "object" || Array.isArray(documents)) {
    return ["Legacy Calendar Role Compatibility documents must be an object."];
  }
  const errors = [];
  for (const [name, fragments] of Object.entries(REQUIRED)) {
    const content = documents[name];
    if (typeof content !== "string") {
      errors.push("Missing Legacy Calendar Role Compatibility document: " + name + ".");
      continue;
    }
    for (const fragment of fragments) {
      if (!content.includes(fragment)) {
        errors.push(name + " is missing required compatibility admission clause: " + fragment);
      }
    }
  }
  const gates = documents.gates;
  if (typeof gates === "string" &&
      (gates.includes("G3 已实现旧 role adapter") ||
       gates.includes("G3 已完成 Calendar ApplicationSession runtime"))) {
    errors.push("G3 must not claim that the legacy adapter or Calendar runtime has been implemented.");
  }
  return errors;
}
