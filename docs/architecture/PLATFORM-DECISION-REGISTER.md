# 全局架构与工程决策登记册

> 本登记册同时记录平台级架构/工程决策，以及适用范围明确限定的产品/模块决策。**并非登记册中的每一项决策都跨模块有效**：每项决策只能在其“适用范围”列及对应 ADR/专项规范明确声明的范围内生效；模块级决策不得因收录于本登记册而扩展为全局约束。平台级共同约束仅按 ADR-033 界定的平台 3A、通用技术底座和经评审批准的统一技术路线执行。每项决策的 APPROVED、DOCUMENTED、IMPLEMENTED、CI_VERIFIED、RELEASE_ACCEPTED 是独立里程碑；状态必须按证据更新。

## 状态定义

- `APPROVED`：用户明确同意。
- `DOCUMENTED`：已写入当前权威规范。
- `IMPLEMENTED`：代码或配置实现。
- `CI_VERIFIED`：确切提交 SHA 的适用 CI 全部通过。
- `RELEASE_ACCEPTED`：生产/目标发布环境验收通过。

## 决策

| ID | 决策 | 适用范围 | 当前状态 / 说明 |
|---|---|---|---|
| ADR-001 | PostgreSQL 为权威业务数据源；每个独立应用使用独立数据库实例、凭据、Migration 和测试环境 | 全平台 | APPROVED、DOCUMENTED；Monorepo/独立部署仍未完成 |
| ADR-002 | 全系统禁止物理 FK、ORM relation navigation 和用户自定义 Trigger；逻辑引用由事务内服务验证 | 全平台 | APPROVED、DOCUMENTED、主要 Calendar 代码/CI 已实施；新模块仍需接入 |
| ADR-003 | Drizzle ORM + drizzle-zod 是数据库 schema、运行时和派生校验权威；Prisma 仅历史只读档案 | 当前项目及未来模块 | APPROVED、DOCUMENTED；Calendar 替换已完成，PR #73 合并；未来模块接入仍需验收 |
| ADR-004 | 新数据库从 Drizzle 空库初始基线开始，不重放/依赖 Prisma 历史 Migration | 全平台 | APPROVED、DOCUMENTED、当前 Calendar CI 已验证 |
| ADR-005 | SSO 是身份、认证、授权、资源注册和平台审计控制面；子应用经标准协议和 SDK 接入 | 全平台 | APPROVED、DOCUMENTED；SSO 独立化尚未完成 |
| ADR-006 | RBAC + ABAC + ReBAC、默认拒绝、多租户隔离、服务端 PEP 强制执行、SSO PDP 决策 | 全平台 | APPROVED、DOCUMENTED；统一运行时和全部租户接入未完成 |
| ADR-007 | 统一 PEP、Operation Catalog、AuthorizationIntent 和多阶段授权框架 | 全模块 | APPROVED、DOCUMENTED；统一 SDK、Intent/Fence 运行时及 CI 状态机门禁未完成 |
| ADR-008 | 高风险操作必须以最终 COMMIT_GRANTED 作为唯一执行许可；必须防重放、并发双消费、资源替换和撤权竞态 | 全平台 | APPROVED、DOCUMENTED；运行时实现未完成 |
| ADR-009 | 全系统审计完整性、append-only、数据库 ACL 不可修改、永久保留、可靠 Outbox/Receipt | 全平台 | APPROVED、DOCUMENTED；Calendar 部分实现/CI 已验证；完整覆盖、WORM/备份恢复未完成 |
| ADR-010 | 审计字段白名单和脱敏，禁止密码、Token、Cookie、OPAQUE record、恢复码、密钥等进入永久审计 | 全平台 | APPROVED、DOCUMENTED；Calendar metadata schema 与部分 CI 已实施 |
| ADR-011 | 数据增长与检索采用分阶段演进；权威数据、检索投影、归档和权限边界分离 | 全数据域 | APPROVED、DOCUMENTED；各数据域基线和恢复演练未完成 |
| ADR-012 | TypeScript strict、安全类型、Zod 边界校验、ESLint/Prettier、100% Unit/Integration/E2E 业务覆盖目标 | 全模块 | APPROVED、DOCUMENTED；多项硬门禁尚待实现 |
| ADR-013 | 数据库测试默认每用例事务回滚；真实提交/并发/跨连接场景登记例外 | 全模块 | APPROVED、DOCUMENTED；当前 Calendar 已有回滚机制，例外清单持续维护 |
| ADR-014 | 研发交付采用功能分支 + PR；CI 只读，提交由助手/授权人员控制；不使用 ZIP 交付 | 全仓库 | APPROVED、DOCUMENTED；按分支保护和 workflow 实际配置持续核验 |
| ADR-015 | Node.js 24、pnpm 锁定版本、PostgreSQL 16 Alpine CI | 全模块/CI | APPROVED、DOCUMENTED、当前 workflow 已实施 |
| ADR-016 | Push/PR 复用同一 reusable workflow；存在开放 PR 时避免重复执行完整 CI | 全仓库 | APPROVED、DOCUMENTED、当前 workflow 已实施 |
| ADR-017 | 技术验证阶段普通 PR/Push 不构建/发布 OCI；OCI 仅用于明确批准的生产部署验证 | 全仓库 | APPROVED、DOCUMENTED；普通分支/PR/Tag workflow 已移除应用 OCI 构建/发布；独立生产验证流程尚未建立 |
| ADR-018 | 本地数据库开发不依赖 Docker Compose，使用本机 PostgreSQL；CI 可使用隔离服务容器 | 全模块 | APPROVED、DOCUMENTED、当前开发/CI 路径已实施 |
| ADR-019 | 业务事务中不调用外部 HTTP/SMTP/第三方网络；跨系统使用 Outbox/Receipt 和幂等恢复 | 全模块 | APPROVED、DOCUMENTED；全仓静态门禁待完善 |
| ADR-020 | GitHub Actions 不自动提交/推送/修改仓库文件；PR-Agent 不能代替质量门禁或提交控制 | 全仓库 | APPROVED、DOCUMENTED；需持续检查所有 workflow permissions 和 actions |
| ADR-024 | PR-Agent 自动审查当前暂停；如恢复使用仓库 Secret `GEMINI_API_KEY`，仅提供受限只读辅助审查，不得提交代码 | 全仓库 | APPROVED、DOCUMENTED；恢复前需重新核验 Gemini 配额、diff 限制和 workflow 权限 |
| ADR-021 | Calendar 中国节假日产品规则、中文界面和账户展示约束 | Calendar | APPROVED、模块级记录；不是所有子应用共用的 UI 规则 |
| ADR-022 | 密码恢复邮件采用腾讯企业邮箱 SMTP 方向，不使用 Resend | SSO/邮件服务 | 用户已批准选型方向；生产邮件配置/投递验收未完成 |
| ADR-023 | OPAQUE 1.1.0 压力测试暂停，待官方 1.1.1 后再恢复专项验证 | SSO | APPROVED；依赖版本与压力测试恢复门槛见 OPAQUE 专项文档 |

## 集中治理工作包决策

| ID | 决策 | 适用范围 | 当前状态 / 说明 |
|---|---|---|---|
| ADR-025 | 建立全局规范唯一入口、决策登记册、规范追踪矩阵和文档冲突治理 | 全仓库 | APPROVED、DOCUMENTED；矩阵基础版已创建，逐项映射进行中 |
| ADR-026 | 全局工程质量和交付要求必须由自动化 CI 硬门禁执行；未实现门禁明确 PENDING | 全仓库 | APPROVED、DOCUMENTED；覆盖率、E2E、PEP、Outbox、网络调用和文档门禁待实施 |
| ADR-027 | 用户提出任何新项目要求时，助手必须提醒确认是否纳入全局规范；确认纳入后必须先完成 G0–G3 文档/追踪/CI治理，再开始业务代码实现；该流程自身受同样硬约束 | 全仓库、所有项目对话与交付 | APPROVED、DOCUMENTED；G0–G2 本批文档建立；G3 自动检查器与 CI 门禁待实现/验收 |
| ADR-028 | 十阶段按 1→10 顺序推进，每阶段依次完成 G0–G4；WP0 是阶段 1 前置工作包；每次继续必须汇报并更新十阶段 × G0–G4 50 单元矩阵 | 全平台、所有项目推进与恢复 | APPROVED、DOCUMENTED、G2 MAPPED、G3 CI_VERIFIED（PR Run `52042498153` / SHA `ab55c65f`）；当前 G4 执行阶段 1；WP0 CLOSED、阶段 1 G0 COMPLETE、G1 IN_PROGRESS，阶段 2–10 未启动 |
| ADR-030 | 全平台架构与治理宪章及新模块强制继承、登记、WP0/G0–G4 准入、统一门禁和受控例外 | 全平台现有及未来所有模块/应用/服务/数据域/运维单元 | APPROVED、DOCUMENTED（本批文档）；模块登记系统、自动合规门禁和发布阻断尚未实现，均 PENDING |
| ADR-031 | 接受 2026-12-27 全平台技术架构复审方向：以现有 PostgreSQL/Drizzle/SSO/PDP-PEP/统一审计/Outbox/检索/OTel 规范为基础，优先补齐边界、协议、线性化、故障语义和验收证据；不无依据引入 Kafka、Redis、Service Mesh、独立搜索引擎或额外 ORM；复审差距严格按十阶段分流，不提前实施；2026-12-30 用户批准将 Node server logger 临时保留于现有根目录路径，作为 Stage 1 G4 显式登记的 root-runtime exception，永久归属在 Stage 6/7 DB/client 分离前复核，不批准第六 package/复制/跨 app 迁移；临时归属文档提交 `009a6865064635db18d5e422d61a3ffb0ad365c7` 的 Push CI Run `52695071530` 与 PR Shared CI Run `52695077460` 均成功 | 全平台现有及未来所有模块 | APPROVED、DOCUMENTED、临时归属决议 CI_VERIFIED；各责任阶段的设计/实现/CI/发布验收按阶段 PENDING；不代表目标能力已落地或批准永久共享 runtime package |
| ADR-029 | WP0 仅做证据盘点、只读核验、差距识别与阶段整改分流；后续整改进入十阶段对应待办，不得为清空 WP0 而提前实施；WP0 以证据与分流充分为关闭条件 | 所有项目、仓库、模块及跨对话恢复 | APPROVED、G0/G1/G2 DOCUMENTED；G3 CI_VERIFIED（PR Run 52054406375 / SHA baa2ef41d856bfea3afe7960b72830a88c39e739）；不授权任何阶段提前实施 |

## 变更规则

- 不得静默改变已批准决策；需要改变时新增决策记录，说明原决策、变更理由、影响和用户批准。
- 决策登记册不能代替专项规范；若摘要与规范正文有差异，以全局规范索引指向的规范正文为准。
- 每次实现/CI/发布状态变化后更新相应状态，必须提供 commit SHA、CI run 或发布证据。

| ADR-032 | Web 应用统一采用 shadcn/ui 组件源码与设计体系，Radix UI Primitives 作为底层交互原语；Tailwind CSS 4 与 Lucide React 保留；媒体专业编辑器/工作区独立模块化 | 所有 Web 应用及其基础 UI；不要求纯共享库、SDK、CLI、Worker 或无 Web UI 的服务采用 Web 组件体系 | APPROVED、DOCUMENTED；尚未安装/实施统一 packages/ui、design tokens 或专业媒体模块；库级候选需专项验证 |
| ADR-033 | 全局架构职责边界：仅将平台 3A、通用技术底座及经评审批准的统一技术路线纳入全局；业务领域模型/流程/专业技术栈归模块自治；保留 TypeScript + Next.js Web 应用路线及 PostgreSQL + Drizzle + drizzle-zod + PgBouncer 关系型数据路线 | 全平台；Next.js 适用于 Web 应用，数据库技术栈适用于关系型数据库及生产连接池 | APPROVED；本次文档提交后 DOCUMENTED；IMPLEMENTED / CI_VERIFIED / RELEASE_ACCEPTED 待后续证据 |

| ADR-034 | 全项目单一 ACTIVE 工作项；工作包按共同目标、服务/数据/事务/测试边界、依赖和共同验收聚合为最大可独立交付单元；禁止按单接口/文件/章节/测试/失败分支微型拆包；例外拆分须有客观证据、独立边界、依赖和跨包验收条件；一个完整工作包一个 commit 并等待精确 PR Shared CI | 全项目十阶段、全部 G0–G4、SSO、Calendar、现有及未来模块和所有执行者 | APPROVED；本次强化 G0/G1/G2 DOCUMENTED；G3 门禁字段校验及 100% 覆盖率待实现与精确 CI 验收；见 GOV-GOVERNANCE-004 |

| ADR-036（过渡读取补充） | 旧根应用在 Calendar ApplicationSession/role mapping 完成前，限期通过根级兼容 adapter 读取现有 User.role；异常 fail closed；旧消费者迁移和 HTTP/DB/授权验收前不得正式启用双 app runtime，禁止第三 pool 或 Calendar 读取 SSO 私有表 | Stage 1 G4 GOV-ARCH-010 的旧根目录单体兼容范围；不扩展到 SSO SDK、OIDC、平台角色或最终 Calendar 所有权 | 用户于 2026-12-31 APPROVED；G0 APPROVED；G1/G2 DOCUMENTED；G3 自动化 admission gate CI_VERIFIED（PR Shared CI Run 52948304015）；不代表 adapter/runtime 已实现 |
| ADR-037 | SSO 与 Calendar 分别拥有 schema-scoped Drizzle runtime clients；Stage 1 G4 过渡期共用同一物理 PostgreSQL 与唯一根级 Drizzle Kit migration authority；不新增第六 package、不跨 app 私有导入；Stage 6/7 再拆物理数据库、credentials 与 migration history。注册采用同步、可恢复 provisioning saga；Stage 1 G4 另批准 Calendar 对统一 AuthAuditEvent 的限期、参数化、显式限定直接 INSERT 例外，Stage 6/7 必须退出并切换 Calendar Outbox → SSO audit receiver | Stage 1 G4 SSO/Calendar ownership transition；Stage 6/7 final database separation | APPROVED（方案 B、saga、连接预算与 Calendar audit 过渡例外均由用户 2026-12-31 明确批准）；G0 COMPLETE；G1/G2 DOCUMENTED / COMPLETE；G3 saga policy CI_VERIFIED（PR Run 52927289926）；Calendar audit exception DOCUMENTED / CI_VERIFIED（PR Shared CI Run 52948304015）；pool lifecycle/transaction/rollback G1 contract DOCUMENTED（ADR-037 §9.1）；G3 static admission implementation commit a57065b1；pool/transaction/rollback G3 static admission CI_VERIFIED（PR Shared CI Run 52953230987；Push CI Run 52953220084 Success）；G4 direct runtime consumer/test exception inventory DOCUMENTED（Blueprint §130.10.4）；72 lib modules / 31 Route Handlers transaction/executor scan DOCUMENTED（Blueprint §130.10.5）；explicit executor injection closure IMPLEMENTED / CI_VERIFIED（commit a2dbc766c16b3f0adb543ff4d3264e0df658b5d4；PR Shared CI Run 52969319708 Success, 53/53；Blueprint §130.10.6）；transitive callback/dynamic-import graph PARTIAL_OPEN；isolated App-owned runtime lifecycle IMPLEMENTED / CI_VERIFIED（Blueprint §130.10.7；commit 0dc80b35e4a683c06ef0eccbea35ac52578a9bf1；Push CI 53002452357 Success；PR Shared CI 53002462115 Success, 53/53；App-local bridges preload both pools in one isolated process, aggregate max=5）；production App-owned runtime and real PostgreSQL runtime acceptance PENDING；G4 runtime acceptance PENDING；不代表任何 runtime/source 已迁移 |


### ADR-037 G3/G4 registration saga gate boundary clarification（2026-12-31）

- G1 security/lifecycle contract 与 G2 identity writer/consumer inventory 已 DOCUMENTED / COMPLETE（ADR-037 §8.6–§8.7）。
- G3 只自动验证权威文档合同完整性与 G3/G4 边界：canonical email normalizer、跨表 advisory-lock 仲裁、全局锁序、lease/fencing、recovery scan order、User-only principal、Calendar terminal fence、reconciliation trusted identity/dry-run/approval/independent audit/fail-closed、audit atomicity。
- G3 不运行或声称验证真实 PostgreSQL 多连接竞争、schema/index/SQL、lease CAS、Calendar ensure/close、HTTP/Session/cookie 或 DB rollback 行为。
- 上述运行时行为、pool/transaction lifecycle、连接预算和逐用例 rollback 统一属于 G4 强制验收。此澄清不改变已批准的 saga 业务合同，只纠正治理环节与证据类型的归属。


- ADR-037 历史状态词汇：`G3 acceptance PENDING` 曾适用于 PR Shared CI Run 52952188329 / 52952707659 / 52952961625 的前序失败与修复过程；已由精确 PR Shared CI Run `52953230987` 的完整成功取代。G4 Worker/OIDC source static contract 正在交付；真实运行验收 DEFERRED_TO_STAGE_10。


| ADR-038 | SSO 的 `authRateLimit` 过期桶清理由 SSO-owned one-shot maintenance Job 承担，由外部调度器触发，使用 SSO-owned Pool 执行并在任务结束后关闭；Scheduler 采用短期 OIDC workload identity；固定 audit operation `maintenance.authratelimit.cleanup`，审计 fail-closed；Scheduler concurrency=1 + PostgreSQL `pg_try_advisory_xact_lock` 单飞；同一 runId 幂等；最多 3 次外部尝试；cutoff 由 PostgreSQL `clock_timestamp()` 确定；保留单条 DELETE 并按实测验收规模与 timeout ordering | Stage 1 G4 的限流清理 ownership transition；未来 SSO 独立运行环境 | 用户于 2027-01-01 APPROVED G0/G1/G2；G2 完整合同见 ADR-038 §6；G3 static admission policy IMPLEMENTED / CI_VERIFIED（SHA `14a523a76708e1665dc353e508f8bb9cf6ffa9b8`；PR Shared CI Run `53093019850` / Job `164408692932`（49 个主步骤全部成功））；G3 admission historical baseline (superseded by current G4 implementation submission): G4 schema/runtime/Job 实现仍 PENDING；AuthAuditEvent 同表 SSO ownership APPROVED / implementation pending；AuthAuditEvent 同表归 SSO 所有、保留历史记录与 Calendar 临时 SELECT/INSERT ACL；AuthAuditEvent 同表 SSO ownership implementation CI_VERIFIED（SHA `fa33eaa9f169eddd067f41e26cf4eab25da3aaf3`；PR Shared CI Run `53117160387` / Job `164483937501`；canonical SSO schema、0002 additive migration、sso_runtime/Calendar transitional ACL、root public compatibility、Calendar parameterized writer、pre-migration history preservation 与双身份 ACL tests）；Scheduler/OIDC/Job 与生产 cutover 仍 PENDING；G4 consumers/transaction/test/ACL evidence review DOCUMENTED（Blueprint §130.10.14–§130.15）；Worker/OIDC source/static contract CI_VERIFIED（PR #74 HEAD `1b50baefa3205bcb0392f1dcf89d6d60846de7c3`；Shared CI Run `53135167200` / Job `164540293046`，61/61）；真实 Worker/Scheduler/OIDC/JWKS/数据库并发与部署验收 DEFERRED_TO_STAGE_10；不代表 Job、调度器或生产 App runtime 已实现；AuthAuditEvent 单一 canonical Drizzle declaration correction IMPLEMENTED / CI_PENDING（ADR-038 §10.2；PR #72 exact CI pending） |


- ADR-037 G4 App-owned runtime transaction/rollback helper sub-scope: CI_VERIFIED（commit 5514a8af241307a89d8308e8351acc8c6e5c02b6；PR Shared CI Run 53100650100 / Job 164432684356，55/55；Blueprint §130.10.15–§130.10.16）；不代表完整 G4 runtime admission 或生产激活完成。

- GOV-ARCH-010 G4 AuthAuditEvent implementation CI correction: first PR Shared CI Run `53108928447` / Job `164458266917` passed migration/history/ACL/integration gates and failed only Next.js build TS4111 in CI-generated pre-SSO Drizzle config. Workflow template corrected; corrected exact HEAD `fa33eaa9f169eddd067f41e26cf4eab25da3aaf3` passed PR Shared CI Run `53117160387` / Job `164483937501`; ownership package is CI_VERIFIED.
## 2027-01-01 — 全项目真实运行验收统一后置

用户批准：Carve Time 十阶段后续工作统一采用“阶段内架构/源码/静态与非真实环境检查先交付，真实运行验收最后集中完成”的验收时序。各阶段可在本阶段静态/非真实环境门禁和精确 CI 通过后关闭，不再要求每阶段分别完成真实部署/真实外部服务/跨进程端到端验收；相关验收债务统一登记为 DEFERRED_TO_STAGE_10，不得标记为 verified。阶段 10 对最终拆分后的完整系统集中完成真实运行、集成、安全、恢复、性能与部署验收。权威细则见 final-runtime-acceptance-governance.md；该决策不取消 G0–G4 或阶段内静态质量门禁。
