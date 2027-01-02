# 阶段 1 G0：Monorepo / SSO 总体架构范围冻结

> 状态：**G0 COMPLETE**（2026-12-27）
> 本文件只冻结阶段目标、范围、边界、依赖、风险和验收条件；不构成 G1 架构文档定稿，也不授权 G4 代码实现。
> 依据：WP0 CLOSED；用户此前已批准且与本阶段相关的全局架构决策（ADR-001–ADR-033，按各决策明确的适用范围执行）、全局架构规范索引及 Monorepo / SSO 目标架构文档。本 G0 汇总既有决策，不引入新的技术选型或变更。G1 期间对 ADR-030–ADR-033 的引用补齐仅更新权威输入索引，不改变本文件已冻结的 G0 目标、范围、非目标、依赖或验收结论。

## 1. 阶段目标

将当前单体应用有序演进为 pnpm workspace Monorepo：SSO 成为独立、可部署的身份与访问控制平台；Calendar 成为第一个独立业务子应用。两者通过稳定、版本化的服务契约与 SDK 协作，不共享数据库连接、不复制身份/授权/审计权威逻辑。迁移必须保持现有业务行为与安全约束，不采用一次性大重写。

## 2. 纳入阶段 1 的范围

1. **仓库与 package 边界**：目标包含 `apps/sso`、`apps/calendar`，以及最少量共享包 `sso-contracts`、`sso-sdk`、`config`；根目录仅负责 workspace 编排与开发工具。具体目录方案以现有 `monorepo-sso-platform.md` 为输入，G1 负责统一和消除冲突。
2. **领域所有权**：SSO 唯一拥有 Subject/User、Credential、Session、Device、Tenant Membership、授权策略/PDP、资源注册和平台审计；Calendar 只拥有日历业务数据与业务行为。Calendar 不直接读写 SSO 数据库，不维护第二套用户凭据、角色或授权决策。
3. **依赖方向**：应用只依赖稳定 contracts/SDK；SDK 依赖 contracts；contracts 只依赖纯类型与 schema 能力。禁止跨应用源码导入、反向依赖、循环依赖，以及浏览器入口携带服务端密钥或数据库依赖。
4. **数据库边界**：SSO 与 Calendar 最终使用物理隔离的 PostgreSQL 数据库、独立凭据、Drizzle schema/migrations/config/seed、runtime/migrator 身份和独立数据生命周期。全平台禁止物理 FK、ORM relation navigation 与用户自定义 trigger；跨库不宣称事务原子性。
5. **跨应用契约**：身份、登录、授权、资源注册和审计通过受控服务协议、contracts 与 SDK 暴露；需要跨服务可靠事件时使用批准的 Transactional Outbox / Inbox / Receipt、幂等消费和版本校验，不由 Calendar 私有写入 SSO 审计表。
6. **工程隔离**：每个 app 独立 build、typecheck、unit/integration/contract/e2e test、配置、数据库目标、CI 门禁与 deploy；根级命令仅作编排，不隐式合并数据源或安全配置。
7. **安全边界**：服务端 PEP 与浏览器授权视图分离；SSO PDP 是授权决策权威；服务端默认拒绝、最小权限、审计完整性和 server-only import boundary 为架构约束。具体运行时实现按阶段 2–10 推进。

## 3. 明确不包含的工作

| 后续阶段 | 本阶段不实施的事项 |
|---|---|
| 2 | 身份/凭据/租户/授权/审计数据模型的业务扩展与完整语义实现；device feature flag 服务端 gate 等整改 |
| 3 | 全局 PostgreSQL 无物理 FK/trigger 的策略落地扩展、数据库目录门禁扩展 |
| 4 | 31 个候选逻辑引用字段的 service-layer 完整性、tenant/object scope、删除/撤销/并发/raw SQL 语义实现 |
| 5 | Drizzle 权威切换的正式 G0–G4 复核、DTO/Zod 全入口验收、测试事务/异常中断最终验收；现有代码只作候选证据 |
| 6 | SSO 独立应用/数据库/部署切分、跨库 Outbox/Receipt 实际接线 |
| 7 | Calendar 独立 app/package、数据库、配置、测试和部署迁移 |
| 8 | 统一 PDP/PEP runtime adapter、多租户授权执行、39 API 与 9 Server Component outcome coverage |
| 9 | 管理后台治理、operator ledger、审批和高风险操作控制 |
| 10 | 跨应用 E2E、安全/恢复演练、生产 Migration、部署、备份恢复和运行环境验收 |

阶段 1 G0/G1 本身也不实施 workspace 创建、目录移动、依赖重写、数据库迁移、API/PEP 改造或部署变更；这些属于阶段 1 后续治理环节或后续阶段。

## 4. 输入、依赖与风险

- **前置输入**：WP0 已于 `1f4893eed9a6f0cfa176c330b7a16a78e5574b0f` 关闭；资产盘点、API/Server Component、测试生命周期、环境变量、维护脚本、部署差距及 31 个 schema-level logical-reference field candidates 均已归档。
- **权威约束**：全局架构标准索引、ADR-001–ADR-033 中与本阶段相关的决策（尤其 ADR-030 全平台治理宪章、ADR-031 全平台技术架构复审、ADR-032 平台基础 UI 路线、ADR-033 全局职责边界与统一技术路线）、数据库与 API 契约、Drizzle 权威规范、统一授权/审计执行管线、数据增长与检索架构、十阶段 G0–G4 顺序治理规范。
- **关键风险**：当前仍是单 root package / 单数据库运行边界；Calendar 当前存在对 SSO-owned User/AuthAuditEvent 的逻辑引用或访问；39 API outcomes、9 Server Component read outcomes 仍 pending；无 E2E artifacts；OPAQUE HTTP test 未作为默认 CI 必需门禁；Compose/Docker/Ubuntu 部署注入差距未修复。
- **依赖原则**：阶段 1 只定义目标边界与迁移约束；阶段 2–10 的未完成项不得反向阻断 G0，也不得被提前实施。跨阶段依赖必须通过稳定契约、风险登记和后续阶段验收，不得假设未来阶段已完成。

## 5. 阶段 1 G0 验收条件

- [x] 目标、范围、明确不包含项、输入、输出和依赖阶段已写明。
- [x] SSO 与 Calendar 的领域所有权、目标 package 边界和允许/禁止依赖方向已明确，并指向现有架构方案。
- [x] 数据库、Migration、runtime/migrator 身份、测试、CI、build 和 deploy 的独立边界已明确。
- [x] 跨应用身份/授权/审计接口与 Outbox/Receipt 原则已明确；禁止跨库事务原子性假设。
- [x] WP0 发现的风险与后续整改已映射到阶段 2–10；没有将后续阶段实施列为阶段 1 G0 前置条件。
- [x] 本阶段 G0 不触发业务代码、workspace、数据库或部署改动；下一步进入 G1 文档/ADR 基线核验。

**G0 结论：COMPLETE。** G1 开始前不得进入 G2/G3/G4；本阶段后续实施仍须严格遵循现有 G0→G1→G2→G3→G4 顺序。

## 6. 全局治理规范修订对 G0 的增量影响复核（2026-12-27）

**复核依据：** ADR-030–ADR-033、GOV-ARCH-007、全局架构规范索引、全局决策登记册及本文件冻结的目标/范围/非目标/依赖/验收条件。此次复核只判断新规范是否改变 G0 冻结基线，不重新执行 WP0 资产盘点，也不提前实施后续阶段任务。

**逐项影响判断：**
- 平台级共同能力（身份、授权、审计、通用技术底座及获批统一技术路线）仍属于本阶段 Monorepo / SSO 总体架构的适用输入；具体能力仍按对应 ADR 和阶段边界实施。
- TypeScript + Next.js 路线仅约束 Web 应用；PostgreSQL + Drizzle + drizzle-zod 仅约束关系型数据库及 TypeScript 数据访问；PgBouncer 是生产 PostgreSQL 连接池要求。G0 对应用、数据库、Migration 和部署的目标边界与此一致，没有将这些要求扩展到不适用资源。
- Calendar 的节假日、日期规则及产品行为仍由 Calendar 领域自治；G0 未将其推广为全平台产品规则。
- 媒体稿件/资产/编审发布模型及专业编辑器、上传、音视频、实时协作等仅属于媒体业务专项；G0 未将其列为 SSO、Calendar 或全平台的继承要求。
- ADR-032 的基础 UI 路线按 Web 应用及基础 UI 范围理解，不要求非 Web 模块采用 Web 组件体系，也不要求在 G0 阶段安装或迁移 UI 依赖。
- 决策登记册中平台级决策与模块/产品级决策的适用范围需要在登记册首页及全局索引中进一步澄清；这是 G1 文档一致性修正，不改变 G0 冻结的架构目标或验收条件。

**结论：** 未发现新治理规范改变 G0 的目标、纳入范围、明确不包含项、输入/依赖或验收条件；未发现 G0 将媒体专项或 Calendar 领域要求错误提升为全局约束。G0 保持 **COMPLETE**，不重开、不重做。以上为增量影响复核证据，不构成 G0 重新冻结或阶段 1 G2/G3/G4 准入。
