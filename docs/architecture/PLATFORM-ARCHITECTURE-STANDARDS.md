# 全局架构规范索引（唯一入口）

> 状态：用户批准的全项目强制规范索引。适用于 SSO、Calendar、所有现有模块、未来新增应用/服务/Worker/脚本/数据域；不得因对话切换、仓库拆分、语言或技术栈变化而失效。
> 本文件是规范导航和权威性入口，不重复复制所有规则。全局规范仅覆盖平台 3A、通用技术底座及经 ADR 评审批准的统一技术路线；业务专项规范不得自动成为全平台约束。具体边界见 [ADR-033](./ADR-033-global-architecture-boundary-and-platform-technology-stack.md)。项目执行台账只记录实施进度，不得覆盖规范。

## 1. 最高层级约束

所有模块必须遵守以下适用的全局共同规范与统一技术路线；业务专项规范仅约束其明确业务边界：

| 规范域 | 权威文件 | 强制范围 |
|---|---|---|
| 身份、租户、授权和撤权 | [SSO 授权架构](./sso-authorization-architecture-v1.md)、[资源 Manifest/RBAC](./sso-resource-manifest-rbac.md) | 所有身份与授权消费者 |
| 统一 PEP、多阶段授权和统一审计管线 | [统一授权审计执行规范](./unified-authorization-audit-execution.md) | 所有受保护操作、模块和入口 |
| 审计不可变、永久保留、完整性 | [审计账本架构](../security/audit-ledger-architecture.md)、[审计覆盖矩阵](../security/audit-operation-branch-coverage.md) | 所有模块、维护操作和数据域 |
| 数据增长与检索演进 | [数据增长与检索架构](../DATA-GROWTH-AND-RETRIEVAL-ARCHITECTURE.md) | 所有数据域 |
| 数据库和 API 契约 | [全局数据库与 API 契约规范](./database-and-api-contract-standard.md)、[ADR-033 统一技术路线](./ADR-033-global-architecture-boundary-and-platform-technology-stack.md) | 所有关系型数据库使用 PostgreSQL；TypeScript 数据访问使用 Drizzle + drizzle-zod；生产 PostgreSQL 使用 PgBouncer；API/数据契约按模块适用 |
| 工程质量与自动化测试 | [全局工程质量规范](./global-engineering-quality-standard.md)、[Monorepo 测试策略](./monorepo-testing-strategy.md) | 所有源代码、测试和工具 |
| Git、PR、CI 和助手执行 | [全局研发交付规范](./development-and-delivery-governance.md)、[GitHub Actions 规范](./github-actions-ci-cd.md) | 所有研发变更和交付 |
| 容器与运行时 | [Serverless 运行硬约束](./serverless-runtime-hard-requirements.md)、[部署架构](./serverless-deployment-architecture.md) | 所有生产应用、API、Worker 和 Migration Job |
| 平台架构与工程决策 | [全局决策登记册](./PLATFORM-DECISION-REGISTER.md)、[ADR-033 全局职责边界与统一技术路线](./ADR-033-global-architecture-boundary-and-platform-technology-stack.md) | 仅对平台级决策明确声明的模块/能力生效；逐项遵守 ADR 的适用范围，不因收录于本登记册而扩大范围 |
| 产品与业务决策 | [产品决策登记册](./product-decision-register.md)、[全局决策登记册](./PLATFORM-DECISION-REGISTER.md) | 仅适用于各项决策明确列出的产品、模块或业务域；不自动成为全平台约束 |
| 用户需求受理与 G0–G3 治理生命周期 | [用户需求受理与全局规范治理生命周期](./requirement-intake-and-governance-lifecycle.md) | 所有新项目要求、架构决策、代码变更和跨对话恢复 |
| 全平台架构宪章与新模块准入 | [全平台架构与治理宪章](./platform-architecture-governance-constitution.md)、[新模块登记与治理准入规范](./module-onboarding-and-governance-standard.md) | 所有现有/未来应用、模块、服务、Worker、Job、脚本、数据域、外部集成和基础设施单元 |
| 全平台技术架构复审证据与整改分流 | [2026-12-27 全平台技术架构复审](./platform-architecture-review-2026-12-27.md) | 当前目标架构与实现差距、跨库协议、身份授权、审计、数据库、运行时、可观测性、恢复与阶段整改分流 |
| 十阶段路线与逐阶段 G0–G4 顺序门禁 | [十阶段路线与 G0–G4 顺序治理规范](./ten-stage-g0-g4-governance.md)、[阶段 1 G0 范围冻结](./stage-1-monorepo-sso-g0-scope.md) | 十阶段路线的阶段顺序、每阶段治理生命周期、阶段 1 目标/边界/依赖/验收与下一阶段准入 |
| 文档权威与冲突处理 | [文档权威与冲突解决规范](./document-authority-and-conflict-resolution.md) | 全仓库所有规范、计划和历史快照 |
| 平台 Web 与基础 UI 技术路线 | [ADR-033](./ADR-033-global-architecture-boundary-and-platform-technology-stack.md)、[ADR-032](./PLATFORM-DECISION-REGISTER.md) | TypeScript + Next.js Web 应用路线；shadcn/ui、Radix UI、Tailwind CSS 4、Lucide React 基础 UI 体系；仅适用于 Web 应用及其基础 UI |
| 媒体业务专项架构（非全局强制） | [媒体行业多模态内容平台前端架构规范](./media-platform-frontend-architecture.md) | 仅媒体内容、媒体资产、编审发工作台及相关模块；SSO、Calendar 和其他非媒体模块不继承其专业业务模型、流程或媒体工具 |

## 2. 新要求的全局化受理与文档优先原则

任何新的项目要求必须先提醒用户确认是否纳入全局规范。用户确认后，必须按 [用户需求受理与全局规范治理生命周期](./requirement-intake-and-governance-lifecycle.md) 完成 G0–G3；先提交规范/决策/追踪文档，再实现治理 CI 门禁，最后才开展业务代码实现。用户已明确要求全局化时不重复询问。该顺序是全项目强制规则。所有实质执行同时遵守 [ADR-034 单一主线工作项治理](./ADR-034-single-active-work-item-governance.md)：任一时点只推进一个 ACTIVE 工作项；完成验收或正式分流后才切换；同一完整工作包集中完成相关源码证据审查，随后一次性更新蓝图、Manifest、中央矩阵和执行台账，内部核对后一个 commit，等待该 SHA 的 PR Shared CI；通过后继续、失败先修复；仅在有明确技术/风险/验收依据时拆分，并记录边界。

## 3. 十阶段顺序与阶段关闭

十阶段必须严格按 1→10 顺序逐一推进；每个阶段必须依序应用**现有** G0→G1→G2→G3→G4 治理生命周期，阶段 N 未关闭不得开始阶段 N+1。此项是对现有治理机制的路线级补充，不得另建平行治理流程、审批链、GOV ID 命名空间、追踪矩阵、状态库或 CI workflow；阶段证据统一登记在现有中央追踪矩阵、文档登记册和项目执行台账中。每次继续项目时必须完整汇报并更新该矩阵的十阶段 × G0–G4 50 个单元，逐项显示状态、证据、阻塞/待办和下一步。WP0 是阶段 1 的先决工作包，不是第十一阶段。WP0 只承担证据盘点、只读核验、差距识别与整改分流；无法或不应在 WP0 实施的整改必须登记到既有十阶段对应待办清单，禁止为清空 WP0 而提前实施后续阶段任务。WP0 以证据充分、差距有目标阶段归属和可验证验收条件为关闭标准，不要求后续整改在 WP0 内完成。十阶段和每个 G0–G4 内的工作项必须按 ADR-034 单一主线串行推进，不得同时开启多个独立开放事项。具体准入/退出条件以[十阶段路线与 G0–G4 顺序治理规范](./ten-stage-g0-g4-governance.md)及 ADR-029 为准；既有后续阶段成果只能作为候选证据重新核验，不构成跳阶段依据。

## 4. 新模块、新数据域和新入口的强制接入条件

具体继承、登记、例外和准入流程以[全平台架构与治理宪章](./platform-architecture-governance-constitution.md)及[新模块登记与治理准入规范](./module-onboarding-and-governance-standard.md)为准。

任何新增应用、模块、API、Server Action、Server Component 敏感读取、后台任务、定时任务、维护脚本、数据库表或外部集成，在合并前必须说明：

1. 身份主体、Tenant/Scope、资源和授权策略归属。
2. operationKey、Operation Catalog 绑定、授权阶段、风险级别和统一 PEP 接入方式。
3. 成功、拒绝、失败、回滚、重试、幂等和恢复场景的审计覆盖。
4. Drizzle schema/migration、drizzle-zod 派生校验、API schema、领域 DTO 和逻辑引用完整性。
5. 数据库事务、锁、并发、测试回滚和允许的真实提交例外。
6. 查询基线、索引、分页、容量阈值、归档和恢复路径。
7. Unit / Integration / Contract / E2E 适用测试及 CI 证据。
8. 运行时资源、Secret、连接池、日志脱敏和部署边界。

确实不适用的项目必须写明原因、风险和替代控制；不能静默跳过。没有所需审计、授权、数据完整性和质量门禁证据的受保护能力不得发布。

## 5. 规范状态与完成状态

每项要求必须分别记录以下状态，不得合并成一个含糊的“完成”：

- `APPROVED`：用户已经批准。
- `DOCUMENTED`：已经写入权威规范。
- `IMPLEMENTED`：代码/配置已经实现。
- `CI_VERIFIED`：确切提交 SHA 的全部适用 CI 门禁通过。
- `RELEASE_ACCEPTED`：目标发布环境的验收完成。

某项可以已经 APPROVED + DOCUMENTED，但仍未 IMPLEMENTED；CI 通过也不自动意味着生产发布验收完成。

## 6. 文档优先级

发生冲突时，依照 [文档权威与冲突解决规范](./document-authority-and-conflict-resolution.md) 处理。任何旧文档、历史 Prisma 快照、过期进度记录都不能覆盖本索引引用的当前全局规范。

## 7. 规范追踪与治理工作包

- [文档生命周期登记册](./DOCUMENT-STATUS-REGISTRY.json)：逐份登记所有 Markdown 的权威/活动/历史/执行台账状态。
- [全局规范追踪矩阵](./PLATFORM-REQUIREMENTS-TRACEABILITY.md)：逐条关联 Requirement ID、权威规范、代码入口、测试、CI、证据 SHA 和状态。
- [Platform Governance & Closure 工作包](./PLATFORM-GOVERNANCE-CLOSURE.md)：记录 G0–G4 治理阶段。

矩阵中 PENDING/MISSING 项不得视为已验收；每次实现或 CI 变化必须更新矩阵和执行台账。

## 8. 项目恢复入口

跨对话恢复时，先阅读本文件，再阅读 [项目执行台账](../PROJECT-EXECUTION-STATUS.md) 中的当前阶段与最新记录，最后阅读当前任务对应的专项规范和实现文档。台账是进度事实入口，不是架构规范的替代品。



### 工作包完整性（全局强制）

所有项目与阶段均按 ADR-034 / GOV-GOVERNANCE-004 将相关工作聚合为最大可独立审查、验证和交付的完整工作包；禁止按单接口、单文件、单章节或单失败分支微型拆包。包内集中完成相关源码证据、实现/测试、文档/矩阵/台账和内部核对，一个完整工作包一个 commit，并等待精确 PR Shared CI。拆分仅限有证据的技术依赖、安全风险隔离、独立发布/测试边界或无法共同验收，并须记录理由、范围、依赖和跨包验收条件。唯一活动工作项须声明完整工作包范围、聚合依据和必要拆分说明；详细规则见 ADR-034。

## 全项目最终真实运行验收统一后置

适用于所有阶段与模块的验收时序权威规则见 [最终真实运行验收统一后置治理规范](./final-runtime-acceptance-governance.md)。阶段内完成架构/源码实现、静态门禁和非真实环境检查；真实部署拓扑、外部身份/服务、跨进程/跨应用、真实并发/恢复/性能及端到端证据统一留到阶段 10 集中完成。阶段 CI 不得冒充真实运行验收，延期项目必须持续登记并在阶段 10 逐项关闭。
