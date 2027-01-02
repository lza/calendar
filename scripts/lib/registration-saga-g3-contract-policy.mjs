const REQUIRED = {
  adr: [
    "#### 8.7.2 邮箱规范化、唯一性与并发证据",
    "pg_advisory_xact_lock",
    "email advisory xact lock → RegistrationIntent row",
    "leaseEpoch",
    "只有正式 SSO User 是可登录身份与 Session subject",
    "G3 只负责可在 schema/runtime 实施前验证的策略合同",
    "G4 运行时验收负责",
    "- **SSO pool：** `max = 3`",
    "- **Calendar pool：** `max = 2`",
    "3 + 2 = 5",
    "## 10. 2026-12-31 — Calendar AuthAuditEvent direct-append transition exception (G0 approved)",
    "必须移除 Calendar 对 `AuthAuditEvent` 的直接 INSERT",
  ],
  gates: [
    "## 7. ADR-037 registration saga — G3 pre-runtime policy contract",
    "Canonical identity normalization",
    "Global lock order",
    "Seed-admin protection",
    "Lease/fencing contract",
    "Recovery scan order",
    "Calendar terminal fence",
    "Authentication principal isolation",
    "Reconciliation security",
    "G4 runtime acceptance — explicitly deferred",
    "Independent-connection registration/seed-admin race tests",
    "SSO runtime pool 必须显式配置 `max = 3`",
    "Calendar runtime pool 必须显式配置 `max = 2`",
    "per-process PostgreSQL connection budget 必须为 `5`",
  ],
  blueprint: [
    "#### 130.7 G1/G2 冻结后的准入状态",
    "G1：RegistrationIntent 安全/生命周期合同冻结",
    "G2：SSO identity writer/consumer inventory 与邮箱仲裁合同",
    "## 130.9 G3 — registration saga pre-runtime policy automation",
    "G4 负责真实 schema/constraints/SQL",
    "SSO `max = 3`",
    "Calendar `max = 2`",
    "per-process aggregate connection budget 为 `5`",
    "## 130.11 GOV-ARCH-010 — Calendar audit direct-append transition exception (2026-12-31)",
    "Stage 6/7 物理 DB 分离必须移除直接 INSERT",
  ],
};

export function validateRegistrationSagaG3Contract(documents) {
  const errors = [];
  if (documents === null || typeof documents !== "object" || Array.isArray(documents)) {
    return ["Registration saga G3 contract documents must be an object."];
  }
  for (const [documentName, requiredFragments] of Object.entries(REQUIRED)) {
    const content = documents[documentName];
    if (typeof content !== "string") {
      errors.push("Missing registration saga G3 contract document: " + documentName + ".");
      continue;
    }
    for (const fragment of requiredFragments) {
      if (!content.includes(fragment)) {
        errors.push(documentName + " is missing required G3/G4 contract clause: " + fragment);
      }
    }
  }
  const gateContent = documents.gates;
  if (typeof gateContent === "string" && gateContent.includes("G3 必须实现真实 PostgreSQL 多连接并发行为")) {
    errors.push("G3 must not claim G4 PostgreSQL runtime behavior.");
  }
  return errors;
}
