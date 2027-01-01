export const REQUIRED = {
  adr: ["### 6.1 Scheduler workload identity", "短期 OIDC workload identity", "trusted issuer、精确 audience、允许的 subject", "固定 operation key：`maintenance.authratelimit.cleanup`", "STARTED", "`pg_try_advisory_xact_lock`", "稳定 `runId`", "最多执行 **3 次总尝试（首次执行计入）**", "`clock_timestamp()`", "`updatedAt < cutoff`", "statement timeout 必须小于 Job hard timeout", "当前 operation catalog、AuthAuditEvent actor 字段与 SSO schema/runtime 均未完成", "AuthAuditEvent 的唯一领域 owner"],
  gates: ["## 9. ADR-038 SSO rate-limit cleanup — G3 pre-runtime admission contract", "### 9.1 G3 必须验证的权威合同", "### 9.2 G3 静态自动化与证据", "### 9.3 G4 runtime / migration acceptance — explicitly deferred", "transaction-scoped `pg_try_advisory_xact_lock`", "最多 3 次总尝试", "G3 通过不代表 G4 runtime 已实现"],
  blueprint: ["### 130.10.12 ADR-038 G3 — SSO rate-limit cleanup static admission", "Canonical catalog 使用独立 `plannedMaintenanceOperations` 记录 `maintenance.authratelimit.cleanup`", "entrypoint 为未来 `apps/sso/maintenance/auth-rate-limit-cleanup.ts`", "100% line/branch/function coverage", "21 个 Route Handler 仍使用 transitional root executor", "AuthAuditEvent 同表 SSO ownership APPROVED / implementation pending"],
  inventory: ["## Planned maintenance operation — SSO auth-rate-limit cleanup (ADR-038 G2 approved; G3 admission)", "maintenance.authratelimit.cleanup", "apps/sso/maintenance/auth-rate-limit-cleanup.ts", "plannedMaintenanceOperations[]", "`STARTED`, `SUCCEEDED`, `FAILED`, `SKIPPED_OVERLAP`", "`runId`, `invocationId`, `attempt`, `result`, `cutoff`, `deletedCount`", "No Job, Scheduler, audit schema, migration or runtime implementation is claimed."],
  matrix: ["ADR-038 G3 static admission policy IMPLEMENTED / CI_VERIFIED", "maintenance.authratelimit.cleanup", "G4 SSO audit schema/migration、Scheduler adapter 与 Job runtime PENDING；AuthAuditEvent 同表 SSO ownership APPROVED / implementation pending", "AuthAuditEvent 同表 SSO ownership APPROVED / implementation pending"],
  decisionRegister: ["用户于 2027-01-01 APPROVED G0/G1/G2；G2 完整合同见 ADR-038 §6；G3 static admission policy IMPLEMENTED / CI_VERIFIED", "G4 schema/runtime/Job 实现仍 PENDING；AuthAuditEvent 同表 SSO ownership APPROVED / implementation pending", "AuthAuditEvent 同表归 SSO 所有"],
};

export const FORBIDDEN = ["G3 已实现真实 OIDC token 验证", "G3 已实现真实 PostgreSQL advisory lock", "G3 已实现 maintenance Job runtime", "G3 已完成 SSO audit schema/migration", "G3 已启用生产 App Pool"];
const EXPECTED_EVENTS = ["STARTED", "SUCCEEDED", "FAILED", "SKIPPED_OVERLAP"];
const EXPECTED_METADATA = ["runId", "invocationId", "attempt", "result", "cutoff", "deletedCount"];

export function validateSsoRateLimitCleanupG3Contract(documents) {
  if (documents === null || typeof documents !== "object" || Array.isArray(documents)) return ["SSO rate-limit cleanup G3 contract documents must be an object."];
  const errors = [];
  for (const [name, fragments] of Object.entries(REQUIRED)) {
    const content = documents[name];
    if (typeof content !== "string") { errors.push("Missing SSO rate-limit cleanup G3 contract document: " + name + "."); continue; }
    for (const fragment of fragments) if (!content.includes(fragment)) errors.push(name + " is missing required ADR-038 G3 clause: " + fragment);
  }
  if (typeof documents.gates === "string") for (const fragment of FORBIDDEN) if (documents.gates.includes(fragment)) errors.push("G3 must not claim deferred G4 runtime behavior: " + fragment);
  let catalog;
  try { catalog = JSON.parse(documents.catalog); } catch { errors.push("Canonical audit operation catalog must be valid JSON."); }
  if (catalog !== undefined) {
    const entries = catalog.plannedMaintenanceOperations;
    if (!Array.isArray(entries)) errors.push("Canonical audit operation catalog must declare plannedMaintenanceOperations.");
    else {
      const entry = entries.find((item) => item?.operationKey === "maintenance.authratelimit.cleanup");
      if (entry === undefined) errors.push("Canonical audit operation catalog is missing maintenance.authratelimit.cleanup.");
      else {
        if (entry.owner !== "sso") errors.push("Planned cleanup catalog owner must be sso.");
        if (entry.entrypoint !== "apps/sso/maintenance/auth-rate-limit-cleanup.ts") errors.push("Planned cleanup catalog entrypoint is incorrect.");
        if (entry.implementationStatus !== "planned") errors.push("Planned cleanup catalog status must remain planned.");
        if (entry.auditRequired !== true) errors.push("Planned cleanup catalog must require audit.");
        if (entry.actorType !== "workload") errors.push("Planned cleanup catalog actorType must be workload.");
        if (JSON.stringify(entry.eventTypes) !== JSON.stringify(EXPECTED_EVENTS)) errors.push("Planned cleanup catalog event phases are incomplete or out of order.");
        if (JSON.stringify(entry.metadataFields) !== JSON.stringify(EXPECTED_METADATA)) errors.push("Planned cleanup catalog metadata allowlist is invalid.");
        if (typeof entry.reason !== "string" || entry.reason.length === 0) errors.push("Planned cleanup catalog requires an explicit G4 deferral reason.");
      }
    }
  }
  return errors;
}
