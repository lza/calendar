# 全局规范追踪矩阵（Governance Traceability Matrix）

> 用户批准的集中治理工作包基线。此矩阵追踪逐条要求，不取代规范正文。基线 SHA：1cd43abf86221c1d04d4120f767471ece85d26a3（2026-12-27）。未核验的代码、测试、CI 和 SHA 一律 PENDING。每条 GOV 要求必须关联决策登记册中的 ADR；ADR 表示决策来源，不代表实施或验收完成。

## 状态定义
APPROVED=用户批准；DOCUMENTED=权威规范已写入；IMPLEMENTED=代码/配置已实现；CI_VERIFIED=确切 SHA 的适用 CI 通过；RELEASE_ACCEPTED=目标环境验收完成。状态独立，不得合并。

## 追踪矩阵

| Requirement ID | 关联决策 ID | 全局要求 | 权威规范 | 主要代码入口 | 自动化测试/检查 | CI 门禁 | 证据 SHA | 状态/缺口 |
|---|---|---|---|---|---|---|---|---|
| GOV-GOVERNANCE-001 | ADR-027 | 新项目要求必须提醒是否纳入全局规范；确认纳入后先完成 G0–G3，再进行业务代码实现；流程自身受同一治理 | requirement-intake-and-governance-lifecycle；PLATFORM-ARCHITECTURE-STANDARDS；AGENTS.md | scripts/check-requirement-governance-order.mjs；scripts/lib/requirement-governance-policy.mjs；PR 模板 | tests/requirement-governance-policy.test.mjs；GOV/ADR/文档登记和提交顺序负向测试 | Shared CI Checks: Enforce requirement intake and documentation-first governance + 100% policy coverage | 175623c7cadf1749b9aa45329652c2236442a5e0；PR Run 52039601571（success：Typecheck、PostgreSQL tests、build）；Push Run 52039597501（success） | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED；需求受理/文档先行检查及策略 100% 覆盖率门禁在该 SHA 通过 |
| GOV-GOVERNANCE-002 | ADR-028 | 每次继续项目时必须汇报并更新十阶段 × G0–G4 的 50 个逐项状态，包含证据、阻塞/待办和下一步；复用现有中央矩阵与执行台账，不建立平行体系 | ten-stage-g0-g4-governance；PLATFORM-ARCHITECTURE-STANDARDS；AGENTS.md | docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md；docs/PROJECT-EXECUTION-STATUS.md；scripts/check-requirements-traceability.mjs；scripts/lib/stage-progress-matrix-policy.mjs | tests/stage-progress-matrix-policy.test.mjs；50 单元完整性、唯一性、状态合法性、顺序约束测试 | 现有 Shared CI 的 Validate global requirement traceability matrix | ab55c65f38dbd3a3f2fa4fb6918ea02be7f31fe3；PR Run 52042498153（success：docs、Typecheck、PostgreSQL tests、build）；Push Run 52042492926（success） | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; G3_COVERAGE_100; G4_IN_PROGRESS；50 单元必填下一步门禁和 14 项测试均通过；WP0 CLOSED；阶段 1 G0 COMPLETE、G1 IN_PROGRESS |
| GOV-GOVERNANCE-003 | ADR-029 | WP0 只做证据盘点、只读核验、差距识别与阶段整改分流；后续整改进入既有十阶段待办；不得为清空 WP0 提前实施；WP0 关闭以证据充分、分流完整和验收条件明确为准 | ADR-029-wp0-evidence-only-remediation-disposition；ten-stage-g0-g4-governance；requirement-intake-and-governance-lifecycle；PLATFORM-ARCHITECTURE-STANDARDS；AGENTS.md | docs/architecture/wp0-monorepo-migration-inventory.md；docs/PROJECT-EXECUTION-STATUS.md；docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md | scripts/lib/wp0-remediation-disposition-policy.mjs；scripts/check-requirements-traceability.mjs; checks WP0 backlog, evidence/acceptance fields and G4 timing | 现有 Shared CI 的 Validate global requirement traceability matrix；Enforce WP0 evidence disposition and stage implementation timing（新增 G3 gate） | baa2ef41d856bfea3afe7960b72830a88c39e739；PR Run 52054406375；Push Run 52054401492（success：G0–G3 门禁与完整 Shared CI） | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; G0_COMPLETE; G1_COMPLETE; G2_COMPLETE; G3_CI_VERIFIED; G4_NOT_APPLICABLE（流程约束，不授权业务整改） |
| GOV-GOVERNANCE-004 | ADR-034 | 全项目单一 ACTIVE 工作项；工作包按共同目标、服务/领域/数据/事务边界、测试边界、依赖与共同验收聚合为最大可独立审查/验证/交付单元；禁止单接口/单表/单文件/单章节/单测试/单失败分支微型拆包；拆分仅限有证据的技术依赖/安全风险/独立发布测试边界/无法共同验收并记录跨包验收；一个完整工作包一个 commit，等待精确 PR Shared CI | ADR-034-single-active-work-item-governance；ten-stage-g0-g4-governance；development-and-delivery-governance；platform-architecture-governance-constitution；PLATFORM-ARCHITECTURE-STANDARDS；AGENTS.md | 唯一活动工作项字段；scripts/lib/single-active-work-item-policy.mjs；scripts/check-requirements-traceability.mjs | tests/single-active-work-item-policy.test.mjs；工作包范围/聚合依据/拆分说明正负向策略测试；策略模块 100% 行/分支/函数覆盖 | 现有 Shared CI：Validate global requirement traceability matrix；Enforce 100% coverage for single active work item policy | 历史单一 ACTIVE 门禁 SHA e7f56801d83d6400b3a4bd1a556e1cfad25c29de / Run 52213175620 success；文档基线 SHA 4869a1fc6899137cbd997720e328fe19cbe41a39 / PR Run 52463890279 success；G3 强化提交 `e5953c9452b1a7c94724529236c1c870010140d9` / PR Shared CI Run `52464907293` / Job `162302434937` success | APPROVED; DOCUMENTED; IMPLEMENTED（既有单一 ACTIVE 检查器）; CI_VERIFIED（既有唯一 ACTIVE 检查器）；AMENDMENT_G0_COMPLETE; AMENDMENT_G1_COMPLETE; AMENDMENT_G2_COMPLETE; AMENDMENT_G3_COMPLETE; CLOSED |
| GOV-ARCH-001 | ADR-025 | 唯一规范入口与文档冲突治理 | PLATFORM-ARCHITECTURE-STANDARDS；document-authority-and-conflict-resolution | docs/**；AGENTS.md；scripts/check-document-governance.mjs | pnpm docs:check-governance（当前范围：过时 Prisma 指令、权威误述、relationMode、Tag/OCI 自动发布） | Shared CI Checks: Enforce document governance and obsolete instruction policy | d06d990514ea060045547be46487195dd118d232；PR Run 51990518796（success） | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; DOCUMENTED; CI_VERIFIED; PENDING; APPROVED、DOCUMENTED、基础扫描 CI_VERIFIED；失效链接/完整状态冲突扫描待完成 |
| GOV-ARCH-003 | ADR-030 | 所有现有与未来模块必须继承全局架构宪章；新增模块须登记、完成 WP0 证据盘点与整改分流、按既有十阶段 × G0–G4 准入，并满足统一合规/发布门禁；例外须有批准人、补偿控制、期限和复核 | platform-architecture-governance-constitution；module-onboarding-and-governance-standard；PLATFORM-ARCHITECTURE-STANDARDS；PLATFORM-DECISION-REGISTER | 现有模块边界、package/依赖、API/Worker/Job/maintenance entry、schema、Operation/Audit Catalog；后续 G2/G3 确定 | 后续 G2/G3：模块登记完整性、规范适用性、缺失 GOV/ADR、例外过期、未授权入口和负向准入测试 | 复用现有 Shared CI 与 traceability/document governance checks；模块准入阻断待 G3 实施 | 本文档化提交 SHA 待 CI；基线文档已纳入本批 | APPROVED; DOCUMENTED; PENDING（模块登记系统、自动检查、CI 准入阻断和发布验收均尚未实现；不得将文档化误认为自动化通过） |
| GOV-ARCH-004 | ADR-031 | 阶段 1 G4 当前单一 PostgreSQL/Drizzle 持久化执行边界证据闭合；覆盖 24 表/225 列、Drizzle/raw SQL/whole-row 投影、事务/helper/provider、维护脚本及既有 39 个 HTTP 方法；未决生命周期按目标阶段保留，不推断 unused | platform-architecture-review-2026-12-27；stage-1-monorepo-sso-g4-implementation-blueprint §122；stage-1-g4-asset-ownership-manifest.persistenceExecutionBoundaryAudit | 当前根目录 Next.js / Drizzle executor；23 个事务模块；15 个运维脚本；OPAQUE recovery-code route 在事务前预初始化 key provider | 24/24 tables / 225/225 column crosswalk；212-file query-pattern reconciliation；23 modules / 50 callbacks；cold-process OPAQUE HTTP test；39/39 HTTP methods | Existing Shared CI: Drizzle/PostgreSQL tests, isolated OPAQUE HTTP suite, audit-trigger cleanup, Typecheck and build | Commit `929ebdd93af96929ee118f3af65400e76e48c950`; PR Shared CI Run 52713270643 / Job 163140496868 success (44/44 steps); Push Run 52713264950 success | APPROVED; DOCUMENTED; CI_VERIFIED; CLOSED（bounded evidence scope）；71 个未观察字段不判 unused；动态 helper/SQL 与 Stage 6/7/9/10 生命周期例外保留；冷 provider 预初始化及 cold-process HTTP test 已由精确 CI 验收；无物理 FK、schema/migration 变更或全局事务规则 |
| GOV-ARCH-005 | ADR-031 | 阶段 1 G4 Batch 0：建立且仅建立五个目标 workspace 骨架、最小纯 contracts/config 边界、根级质量门禁与锁文件编排，并将 G3 精确五包边界、Manifest 路径覆盖和 required-job coverage 接入既有 Shared CI；不迁移业务 runtime/源码、不拆物理数据库、不改变 ORM 权威 | stage-1-monorepo-sso-g4-implementation-blueprint §§1–6、§123；stage-1-g4-asset-ownership-manifest；PLATFORM-REQUIREMENTS-TRACEABILITY | pnpm-workspace.yaml；apps/sso/package.json；apps/calendar/package.json；packages/sso-contracts/package.json; packages/sso-contracts/src/index.ts；packages/sso-sdk/package.json；packages/config/package.json; packages/config/tsconfig.base.json；root package.json / pnpm-lock.yaml / tsconfig.base.json | exact-five workspace positive/negative fixtures；package graph/exports/dependency direction；browser/server transitive graph；root-only compatibility；manifest 492-path parity；root TypeScript config inheritance；locked workspace install、typecheck、unit/PostgreSQL/HTTP suites、production build | Existing Shared CI only: frozen workspace install, G3 package/import/browser/server/change-impact and required-job gates, Typecheck, tests and production build; no parallel workflow | Exact implementation SHA 52b797d7350886fd0250a5128d63d40f281943f6; Push workflow Run 52721748901 success (PR-dedup job success; duplicate Shared CI skipped); PR Shared CI Run 52721756912 / Job 163169011613 success, 46/46 steps; PR Agent Review Run 52721757962 skipped because Draft | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; CLOSED（仅 Batch 0 骨架与工具链验收）；exactly five workspace packages; no business source movement, DB split, migration/ORM authority change or sixth package |
| GOV-ARCH-002 | ADR-025 / ADR-026 | 追踪矩阵结构完整性、唯一 Requirement ID、有效 ADR 引用及状态声明可机器验证 | PLATFORM-ARCHITECTURE-STANDARDS；PLATFORM-GOVERNANCE-CLOSURE | scripts/check-requirements-traceability.mjs | pnpm docs:check-traceability | Shared CI Checks: Validate global requirement traceability matrix | d06d990514ea060045547be46487195dd118d232；PR Run 51990518796（success） | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; DOCUMENTED; CI_VERIFIED; APPROVED、DOCUMENTED、IMPLEMENTED、CI_VERIFIED；检查验证矩阵结构与 ADR 引用，不替代证据真实性审查 |
| GOV-DB-001 | ADR-002 | 禁止物理 FK、ORM relations、用户自定义 Trigger | database-and-api-contract-standard；postgresql-database-development-standard | drizzle/migrations/**；scripts/audit-database-policy.ts；scripts/assert-no-physical-foreign-keys.ts | PostgreSQL catalog + 静态策略检查 + 24 表 logical-reference / owner matrix | Shared CI Checks: Enforce static database policy + no physical FK/trigger | e838279d23d56edaab65a0da73f97421bd02eb2c；PR Run 52048118084；Push Run 52048113665（success）；24 表矩阵为静态第一轮 | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED（当前 baseline 无 FK/trigger）；PENDING（service/raw SQL 语义和逻辑引用完整性逐项验收） |
| GOV-DB-002 | ADR-003 / ADR-004 | Drizzle 是 schema/migration 权威；Prisma 仅历史档案 | database-and-api-contract-standard | lib/db/schema/**；drizzle/migrations/**；drizzle.config.*；package.json | scripts/check-drizzle-lifecycle-contract.mjs；scripts/verify-drizzle-baseline.mjs；archive integrity | Shared CI Checks: Drizzle lifecycle + empty baseline + archive integrity | d06d990514ea060045547be46487195dd118d232；PR Run 51990518796（success） | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; DOCUMENTED; IMPLEMENTED; PENDING; Calendar 已实施；旧文档治理中 |
| GOV-DB-003 | ADR-003 / ADR-012 | drizzle-zod 派生校验与 API/领域 schema 分层 | database-and-api-contract-standard | lib/db/schema/validators.ts；app/api/**；lib/**/schemas | tests/drizzle-zod-schema.test.ts；API integration tests | Shared CI Checks: Typecheck + Unit and PostgreSQL integration | d06d990514ea060045547be46487195dd118d232；PR Run 51990518796（success） | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; DOCUMENTED; IMPLEMENTED; PENDING; Calendar 主要 schema 已有；新模块门禁待建 |
| GOV-DB-004 | ADR-013 | DB integration 默认事务回滚，真实提交场景登记例外 | database-and-api-contract-standard | tests/helpers/with-rollback-transaction.ts；tests/**/*.integration.test.* | 回滚 helper 测试与真实 COMMIT/并发例外测试 | Shared CI Checks: Unit and PostgreSQL integration tests | PR #73 merged；逐测试例外登记待完成 | APPROVED; DOCUMENTED; IMPLEMENTED; PENDING; 主要 Calendar 测试已改；例外持续维护 |
| GOV-DB-005 | ADR-019 | 业务事务禁止外部 HTTP/SMTP/第三方网络 | database-and-api-contract-standard | app/**；lib/**；scripts/**；scripts/check-transaction-network-boundary.mjs | pnpm db:check-transaction-network（TypeScript AST scanner self-tests） | Shared CI Checks: Enforce no external network calls inside database transactions | d06d990514ea060045547be46487195dd118d232；PR Run 51990518796（success） | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; DOCUMENTED; PENDING; DOCUMENTED；硬门禁未完成 |
| GOV-DB-006 | ADR-003 / ADR-004 | Drizzle 持久化层必须建立24表/225列逐项CRUD、SQL/Drizzle、事务/helper、测试断言及Operation/Audit Catalog双向证据；未知字段不得推断unused | database-and-api-contract-standard；PLATFORM-ARCHITECTURE-STANDARDS | 既有G4 Manifest、24表Schema inventory、领域服务、39-entry Operation/Audit Catalog | 24/24表、225/225列精确crosswalk；23模块/50事务callback有界审查；所有未决字段/间接边界明确PENDING并分派未来阶段 | 阶段1 G4 bounded CRUD/catalog parity审查 | CLOSED：基线 `ba7390a4d841a1dc20593ff43ec21e4f10c0886c`；PR Shared CI Run 52249793983 / Job 161578155084 success（46/46）。39/39 implementation与operation-key persisted；39/39 outcome PENDING，转入下一项GOV-API-001。 | APPROVED; DOCUMENTED; CI_VERIFIED; CLOSED（bounded evidence scope；未决边界保留PENDING；无字段判unused） |
| GOV-API-001 | ADR-012 | API 输入严格 Zod 校验，不信任客户端身份/权限字段；31 个 Route Handler 路径 / 39 个唯一 HTTP 方法必须完成实际 HTTP 契约与适用失败分支验收 | database-and-api-contract-standard；global-engineering-quality-standard；Stage 1 G4 blueprint §107–§119 | app/api/**；lib schemas；routeHandlerAudit、39-method acceptance crosswalk 与 catch/finally inventory | 四套默认 PR Shared CI 隔离 HTTP suites；39/39 方法 FULLY_ACCEPTED（Auth/OPAQUE 18 + Calendar admin 10 + Account Management 6 + Calendar user 5）；44 audit-failure branches CI_VERIFIED | Stage 1 G4 PR Shared CI；Typecheck、PostgreSQL、四套 HTTP suites、Drizzle/DB policy、build | 39/39 method acceptance: commit 313880ad2e8bffad8798762d5cc6e649478821d5; PR Shared CI Run 52575971313; 44 branch evidence commit adcee4373d845ae494f52f23e326245f6198b0b0 Run 52542623584; formal closeout commit 2fb00c5c5fc0b2b2dcceedf3bcc8a02ca92d8367; PR Shared CI Run 52578167401 success | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; 39/39 FULLY_ACCEPTED; 44 audit-failure branches CI_VERIFIED; CLOSED |
| GOV-QUALITY-001 | ADR-012 | 禁止 any，TypeScript strict 与附加严格选项 | global-engineering-quality-standard | tsconfig；TS/TSX | compiler + lint | typecheck/lint | d06d990514ea060045547be46487195dd118d232；PR Run 51990518796（success） | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; DOCUMENTED; PENDING; 规则已纳入；附加选项待核 |
| GOV-QUALITY-002 | ADR-012 / ADR-026 | 全仓 ESLint + Prettier 阻断门禁 | global-engineering-quality-standard | eslint/prettier config；package scripts | lint + format check | CI job 待核/补齐 | — | APPROVED; DOCUMENTED; PENDING; DOCUMENTED；硬门禁未验收 |
| GOV-TEST-001 | ADR-012 / ADR-026 | Unit statements/branches 100% | global-engineering-quality-standard | tests/**；Node 24.24 built-in test runner | Node coverage report and per-scope 100% line/branch/function threshold | Shared CI Checks: Enforce 100% coverage for governance audit review policy | 本批 commit 待CI；仅覆盖 `lib/security/audit-operation-change-review.mjs` | APPROVED; DOCUMENTED; IMPLEMENTED; PENDING；首个关键治理模块设为100%硬门禁；全项目 Unit 100% 尚未达到 |
| GOV-TEST-002 | ADR-012 / ADR-026 | Integration API/DB 分支覆盖 100% | global-engineering-quality-standard | integration tests；scripts/run-integration-tests.mjs | route/DB branch coverage；test/cleanup 双失败与 spawn error 退出语义；27 个 integration files 的逐用例事务/清理映射 | PostgreSQL + coverage；runner 退出组合测试 | e838279d23d56edaab65a0da73f97421bd02eb2c；PR Run 52048118084；Push Run 52048113665（success）；WP0 lifecycle review e838279 | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED（runner）；PENDING（全量 route/DB branch coverage 与逐用例 cleanup ledger）；文件级 24/27 wrapper 计数不等于每用例覆盖 |
| GOV-TEST-003 | ADR-012 / ADR-026 | E2E 业务流程覆盖与结果断言 | global-engineering-quality-standard；monorepo-testing-strategy | tests/e2e；Playwright config（待建立/核实） | Playwright E2E | E2E job 待建 | — | APPROVED; DOCUMENTED; PENDING; DOCUMENTED；流程覆盖未完成 |
| GOV-TEST-004 | ADR-012 / ADR-026 | 每 PR 变更映射 Unit/Integration/E2E | global-engineering-quality-standard | .github/pull_request_template.md；scripts/check-pr-test-mapping.mjs | pnpm governance:check-pr-test-mapping | Shared CI Checks: Enforce PR test-layer mapping before review（Draft deferred; non-Draft required） | c26687f2708eceaddd95982327a6f15e1f641815；PR Run 51991167974（success） | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; Draft 延后、非Draft阻断已验证 |
| GOV-AUTH-001 | ADR-006 / ADR-007 | 所有受保护入口统一 PEP | unified-authorization-audit-execution | app/api；app pages；lib/security | Catalog + PEP bypass tests | strict release gate | — | APPROVED; DOCUMENTED; PENDING; SDK/Adapter 未完成 |
| GOV-AUTH-002 | ADR-007 | AuthorizationIntent 多阶段授权状态机 | unified-authorization-audit-execution | 待建 lib/authorization；Drizzle schema | 状态转换/过期/重放/并发测试 | 状态机 job 待建 | — | APPROVED; DOCUMENTED; PENDING; 运行时未实现 |
| GOV-AUTH-003 | ADR-008 | COMMIT_GRANTED + Execution Fence 唯一执行许可 | unified-authorization-audit-execution | 待建 PEP/Fence/transaction | 撤权竞态/双消费/资源替换测试 | security integration job 待建 | — | APPROVED; DOCUMENTED; PENDING; 运行时未实现 |
| GOV-AUDIT-001 | ADR-009 / ADR-010 | 所有受保护操作覆盖成功/拒绝/失败/回滚 | audit-ledger-architecture；audit-operation-branch-coverage | config/audit-operation-catalog.json；scripts/check-audit-operation-catalog.mjs；scripts/check-audit-operation-catalog-diff.mjs；lib/security/audit-operation-change-review.mjs；packages/sso-contracts/src/audit-metadata.ts；lib/security/auth-audit-metadata.ts；lib/security/calendar-audit.ts；app/api/admin/** | tests/audit-operation-catalog.test.mjs；tests/auth-audit-metadata.test.ts；tests/calendar-data.integration.test.ts；account audit integration suites | PR CI: full inventory + incremental route-change review + scoped 100% policy coverage；Production deploy: strict all-operations release gate（all outcomes verified required） | d862e88b / d6fd394；本批提交待CI验收；根目录 auth-audit-metadata 模块为共享契约兼容门面 | APPROVED; DOCUMENTED; IMPLEMENTED; PENDING; CI verifies inventory, changed-route review and one policy module at 100%; full operation outcome coverage remains pending. |
| GOV-AUDIT-002 | ADR-009 / ADR-019 | 子应用业务变更与 Outbox 同事务，跨库幂等投递 | audit-ledger-architecture；unified-authorization-audit-execution | 待建 audit-outbox；Drizzle schema | retry/idempotency/dead-letter/recovery | outbox job 待建 | — | APPROVED; DOCUMENTED; PENDING; 可靠 Outbox runtime 未完成 |
| GOV-AUDIT-003 | ADR-009 | 审计 append-only、DB ACL、永久保留、WORM/恢复 | audit-ledger-architecture | drizzle/migrations/0001_audit_ledger_runtime_acl.sql；scripts/assert-audit-ledger-privileges.mjs；backup/archive infra 待建 | tests/audit-ledger-immutability.integration.test.ts；restore drills 待建 | Shared CI Checks: Enforce AuthAuditEvent PostgreSQL ownership and ACL catalog policy；WORM/restore job 待建 | d06d990514ea060045547be46487195dd118d232；PR Run 51990518796（success） | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; DOCUMENTED; IMPLEMENTED; PENDING; ACL 已实现；WORM/PITR/演练待完成 |
| GOV-RETRIEVAL-001 | ADR-011 | 所有数据域查询基线、分页、索引、容量/归档演进 | DATA-GROWTH-AND-RETRIEVAL-ARCHITECTURE | Drizzle schema/services/queries | query plan/performance/restore benchmarks | data-domain gate 待建 | — | APPROVED; DOCUMENTED; PENDING; 数据域量化基线未完成 |
| GOV-DELIVERY-001 | ADR-014 / ADR-020 | Feature branch + PR；CI 只读；助手控制提交；不 ZIP | development-and-delivery-governance | .github/workflows；AGENTS | workflow permission scan | workflow policy check | 1cd43ab | APPROVED; DOCUMENTED; PENDING; 已文档化；持续核验 |
| GOV-DELIVERY-002 | ADR-016 | Push/PR reusable workflow 去重，CI 失败先修复 | development-and-delivery-governance | .github/workflows/ci-*.yml | workflow structure/run checks | PR/Push CI | 1cd43ab | APPROVED; DOCUMENTED; IMPLEMENTED; PENDING; 已实施；每 SHA 核验 |
| GOV-DELIVERY-003 | ADR-017 | 技术验证阶段禁用常规 OCI 构建/发布 | development-and-delivery-governance | .github/workflows；Dockerfile | workflow trigger/publish scan | workflow policy check | f15fcf6 | APPROVED; DOCUMENTED; IMPLEMENTED; PENDING; 普通 PR/Push/Tag 已调整；生产验证流程待建 |
| GOV-DOC-001 | ADR-025 / ADR-026 | 旧文档标记历史状态、替代规范和适用边界 | document-authority-and-conflict-resolution | docs/**；README.md；AGENTS.md；PRODUCT_ANALYSIS.md；scripts/check-document-governance.mjs | pnpm docs:check-governance（过时指令、canonical Draft、断裂本地链接） | Shared CI Checks: Enforce document governance and obsolete instruction policy | d06d990514ea060045547be46487195dd118d232；PR Run 51990518796（success） | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; DOCUMENTED; IMPLEMENTED; PENDING：此前基础扫描已通过，扩展后的完整链接与历史登记检查待验收 |
| GOV-DOC-002 | ADR-025 / ADR-026 | 每份 Markdown 文档必须唯一登记生命周期状态；历史文档保留且显式标注替代规范 | document-authority-and-conflict-resolution；PLATFORM-ARCHITECTURE-STANDARDS | docs/architecture/DOCUMENT-STATUS-REGISTRY.json；scripts/check-document-registry.mjs | pnpm docs:check-registry | Shared CI Checks: Validate document lifecycle registry | d06d990514ea060045547be46487195dd118d232；PR Run 51990518796（success） | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; DOCUMENTED; IMPLEMENTED; PENDING：首次CI验证待执行 |
| GOV-PLATFORM-001 | ADR-001 / ADR-005 / ADR-018 | SSO/子应用独立数据库、配置、测试和 CI | monorepo-sso-platform；database-and-api-contract-standard | 待拆分 apps/packages | DB/CI isolation tests | per-app CI | — | APPROVED; DOCUMENTED; PENDING; 架构已批准；独立化未完成 |

| GOV-ARCH-008 | ADR-031 / ADR-009 | 阶段 1 G4 Batch 1：仅抽取经源码证据确认的跨应用纯 Zod 审计事件 metadata 契约至 sso-contracts；保持 SSO 与 Calendar 事件字段/校验语义不变，保留旧导入兼容边界；不得将应用角色、Calendar 领域 schema、数据库模型或服务端实现推广为共享契约 | stage-1-monorepo-sso-g4-implementation-blueprint §124；unified-authorization-audit-execution；stage-1-g4-asset-ownership-manifest | packages/sso-contracts/src/audit-metadata.ts / src/index.ts / package.json；lib/security/auth-audit-metadata.ts 兼容 facade；root package.json / pnpm-lock.yaml；scripts/check-audit-operation-catalog.mjs；tests/audit-operation-catalog.test.mjs | SSO 与 Calendar event metadata 正/负 schema assertions；现有 auth-audit-metadata tests；catalog canonical-source regression；G3 workspace package/export/import/browser-server boundaries；typecheck、unit/PostgreSQL/HTTP tests、production build | Existing Shared CI only: locked workspace install, G3 package/import/browser/server/change-impact and required-job coverage, Typecheck, tests and production build | Final exact HEAD 80355b15f8bbec6fa6ac8cf774743abebe95931e; Push CI Run 52770377765 success; PR Shared CI Run 52770384006 / Job 163333385514 success, 46/46 steps; earlier failures 52723857219, 52725973942 and 52731218940 diagnosed and corrected within this package | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; CLOSED（Batch 1 pure cross-app audit metadata contract extraction only）；event fields/strict validation semantics/audit persistence/transaction behavior unchanged; AuthUser role and Calendar-only schemas excluded |
| GOV-ARCH-009 | ADR-035 / ADR-005 / ADR-007 | Stage 1 G4 Batch 2：建立最小 SSO SDK 与兼容接入边界；跨应用身份只传 SubjectId，浏览器账号视图只含 email/nickname/hasAvatar，Calendar app role 与 ApplicationSession 不混入 SSO identity；provider 必须注入且缺失时 fail closed；不新增 session API、不共享 Cookie/DB、不提前实现 OIDC/PDP/PEP runtime | ADR-035-sso-sdk-compatibility-boundary；stage-1-monorepo-sso-g4-implementation-blueprint §125；monorepo-sso-platform；sso-security-architecture | packages/sso-contracts/src/identity.ts；packages/sso-contracts/src/browser.ts；packages/sso-contracts/src/index.ts；packages/sso-sdk/package.json；packages/sso-sdk/src/server/index.ts；packages/sso-sdk/src/browser/index.ts；lib/security/sso-sdk-compat.ts；lib/logout-client.ts；root package.json / pnpm-lock.yaml | tests/sso-sdk.test.ts；tests/sso-sdk-browser.test.ts；tests/logout-client.test.ts；G3 package graph / explicit exports / browser-server transitive graph；existing typecheck, unit, PostgreSQL/HTTP suites and production build | Push Run 52787135712 success (duplicate Shared CI skipped by design); exact PR Shared CI Run 52787144859 / Job 163390680178 success, 46/46 steps | Implementation SHA ea396bf63bce0d00edfaee09c4dddb5139da65dc; unit 153/153, PostgreSQL integration 295/295, isolated OPAQUE HTTP 1/1; Manifest 501 blobs / 0 REVIEW_REQUIRED | APPROVED; DOCUMENTED; IMPLEMENTED; CI_VERIFIED; CLOSED; no new API/audit operation, no role/session leakage, no database or source ownership migration |
| GOV-ARCH-010 | ADR-035 / ADR-036 / ADR-037 / ADR-038（APPROVED）/ ADR-005 / ADR-007 | Stage 1 G4 Batch 3 SSO ownership migration；131 个 SSO Manifest 资产逐文件审查完成；方案 B、同步可恢复 registration saga、app pool budget、Calendar→AuthAuditEvent 过渡期追加例外与旧 User.role 兼容读取契约均已批准；Legacy Calendar Role Compatibility 与 pool/transaction/rollback G3 static admission 均由精确 PR Shared CI 验证 | ADR-037 §§4, 5, 8, 9.1, 10, 11, 12；ADR-038；audit-ledger-architecture §9.3；unified-authorization-audit-execution §9.1；stage-1-monorepo-sso-g4-implementation-blueprint §§130.7–130.11 | SSO pool max=3；Calendar pool max=2；同进程 aggregate max=5；显式 executor injection / transaction propagation / rollback helper；Calendar 审计仅限参数化、显式限定 AuthAuditEvent INSERT，使用 Calendar transaction；唯一 root migration authority | G1 RegistrationIntent 安全/生命周期合同 COMPLETE；G1 rate-limit cleanup one-shot lifecycle/failure contract DOCUMENTED / COMPLETE（ADR-038 §§3–5）；G2 identity writer/consumer inventory COMPLETE；G3 saga policy CI_VERIFIED / role compatibility admission CI_VERIFIED；Legacy Calendar Role Compatibility admission CI_VERIFIED；Legacy Calendar Role Compatibility G3 admission CI_VERIFIED；Legacy Calendar Role Compatibility G3 admission 已由精确 PR Shared CI Run 52948304015 验证通过（PR Shared CI Run 52948304015）；saga G3 policy CI_VERIFIED；Legacy Calendar Role Compatibility G3 admission CI_VERIFIED（PR Shared CI Run 52948304015）；pool/transaction/rollback G1 contract DOCUMENTED（ADR-037 §9.1 / Blueprint §130.10.1）；pool/transaction/rollback G3 static admission CI_VERIFIED（PR Shared CI Run 52953230987）；G4 direct runtime consumer/test exception inventory DOCUMENTED（Blueprint §130.10.4）；72 lib modules / 31 Route Handlers transaction/executor scan DOCUMENTED（Blueprint §130.10.5）；explicit executor closure IMPLEMENTED / CI_VERIFIED（commit a2dbc766c16b3f0adb543ff4d3264e0df658b5d4；Push CI Run 52969314645 Success；PR Shared CI Run 52969319708 Success, 53/53；Blueprint §130.10.6）；isolated App-owned runtime lifecycle IMPLEMENTED / CI_VERIFIED（commit 0dc80b35e4a683c06ef0eccbea35ac52578a9bf1；Push CI 53002452357 Success；PR Shared CI 53002462115 Success, 53/53；Blueprint §130.10.7）；App-owned Pool lifecycle fault injection IMPLEMENTED / CI_VERIFIED（commit 9ed234e52c253f35f8264db32c649a043996b664；Push CI Run 53075525481 Success；PR Shared CI Run 53075529818 Success, 53/53；Blueprint §130.10.8）；15 auth/recovery rate-limit callers plus 6 account Route Handler callers (21 total) explicitly pass transitional root executor; current legacy cleanup owner is identified but undrainable（Blueprint §130.10.10）；24 rollback-helper suites / 4 isolated HTTP suites / 14 concurrency-exception suites with named cases and actual cleanup postconditions are cross-referenced（Blueprint §130.10.10）；transitive callback/dynamic-import graph PARTIAL_OPEN；SSO rate-limit cleanup G1 one-shot lifecycle/failure contract DOCUMENTED / COMPLETE (ADR-038 §§3–5); G2 OIDC workload identity / audit fail-closed / transaction advisory lock / runId idempotency / 3-attempt external retry / PostgreSQL clock_timestamp / single-DELETE scale and timeout-order contracts APPROVED / DOCUMENTED (ADR-038 §6)；per-test exception matrix PARTIAL_OPEN；production runtime acceptance PENDING；G4 pool/transaction/test rollback runtime admission PENDING；G4 runtime admission 待验证 pool 数量/max/close、事务注入、逐用例 rollback；G4 runtime admission 待验证逐用例 rollback、App-owned HTTP/authorization 与并发/commit-visibility cleanup 例外；pool lifecycle G3 checker implemented at commit a57065b1；pool lifecycle/transaction/rollback G1 contract DOCUMENTED（ADR-037 §9.1 / Blueprint §130.10.1） | Prior accepted G3: Push CI Run 52953220084 Success; PR Shared CI Run 52953230987 Success；Manifest 513 blobs / 0 REVIEW_REQUIRED；GOV-API-001 39/39 FULLY_ACCEPTED、44 audit-failure branches CI_VERIFIED；executor closure commit a2dbc766c16b3f0adb543ff4d3264e0df658b5d4；PR Shared CI Run 52969319708 Success, 53/53；latest source baseline 2f72be21aff441c9eb6c08a47f33bb3ce313c52f Push CI Run 53078017733 Success (duplicate Shared CI skipped); PR Shared CI Run 53078021372 / Job 164360870051 Success, 53/53 | 本次只完成 bounded rate-limit/test-exception source evidence；当前 cleanup 仍由 legacy root singleton 触发且没有 drain hook，不代表未来 SSO lifecycle 已关闭；未改生产业务语义或启用 App pools；无本地 DB/测试声明；PR #72 Open / Draft / Unmerged | G0 APPROVED；G1 DOCUMENTED / COMPLETE；G2 DOCUMENTED / COMPLETE；G3 saga policy / role compatibility / pool lifecycle static admission CI_VERIFIED；G4 executor closure IMPLEMENTED / CI_VERIFIED；isolated App-owned pool lifecycle IMPLEMENTED / CI_VERIFIED；App-owned Pool lifecycle fault injection IMPLEMENTED / CI_VERIFIED；rate-limit cleanup G1 lifecycle DOCUMENTED / COMPLETE; G2 OIDC / audit / advisory-lock overlap / idempotency / retry / DB-clock / scale / timeout semantics APPROVED / DOCUMENTED；ADR-038 G3 static admission policy IMPLEMENTED / CI_VERIFIED（SHA `14a523a76708e1665dc353e508f8bb9cf6ffa9b8`；PR Shared CI Run `53093019850` / Job `164408692932`（49 个主步骤全部成功））；planned catalog entry `maintenance.authratelimit.cleanup`；G4 SSO schema/ACL 与 Worker/OIDC source/static contract 正在交付；真实运行验收 DEFERRED_TO_STAGE_10；AuthAuditEvent 同表 SSO ownership 已按批准边界实现，保留历史行与 Calendar 临时 SELECT/INSERT ACL；per-test rollback/concurrency/HTTP exception crosswalk PARTIAL_OPEN；production App-owned runtime / remaining real PostgreSQL HTTP acceptance DEFERRED_TO_STAGE_10；audit transition exception APPROVED / DOCUMENTED / CI_VERIFIED；AuthAuditEvent canonical schema uniqueness correction IMPLEMENTED / CI_PENDING（root duplicate removed; public SSO schema object re-export and checker fixtures added） |
| GOV-ARCH-006 | ADR-032 | 所有 Web 应用及其基础 UI 统一采用 shadcn/ui + Radix UI Primitives（非平行组件库）；Tailwind CSS 4/Lucide React；媒体专业编辑器与工作区仅在媒体模块按需评估 | ADR-032；PLATFORM-ARCHITECTURE-STANDARDS；PLATFORM-DECISION-REGISTER；media-platform-frontend-architecture | 目标 packages/ui、packages/design-tokens；现有/未来 Web 应用页面；未来 editor/media modules | Web 组件无障碍/视觉回归；媒体编辑器 schema/version/XSS/协作；上传恢复/越权；媒体兼容与资源释放；工作台性能和授权审计测试 | 复用现有 Shared CI；G2/G3 阶段确定文档/依赖/组件/媒体模块检查器，不创建平行 workflow | 用户批准 2026-12-27；本轮明确 Web-only 适用范围；本批提交 SHA 与 CI 待验收 | APPROVED; DOCUMENTED（本次范围澄清）；IMPLEMENTED/PENDING；CI_VERIFIED/PENDING；RELEASE_ACCEPTED/PENDING。候选媒体库未获准直接安装；当前仓库尚无目标 workspace/package |

## 当前唯一活动工作项

> 本字段是现有中央追踪矩阵的执行焦点，不是第二套任务清单。所有其他未解决发现留在既有阶段待办队列，不得并行激活。

- ACTIVE_WORK_ITEM: GOV-ARCH-010 — Stage 1 G4 Batch 3 SSO ownership migration / rate-limit maintenance Worker + request-path identity static/isolated-PostgreSQL package (ACTIVE; ADR-036/ADR-037 option B and synchronous recoverable registration saga approved; 131/131 SSO assets reviewed; G1/G2 COMPLETE; all three G3 static admission gates CI_VERIFIED; explicit executor injection closure, isolated App-owned runtime/test lifecycle and Pool lifecycle fault injection CI_VERIFIED; G4 Worker/OIDC source/static contract CI_VERIFIED（PR #74 HEAD `1b50baefa3205bcb0392f1dcf89d6d60846de7c3`；Shared CI Run `53135167200` / Job `164540293046`，61/61）；canonical AuthRateLimit schema ownership、least-privilege ACL、audit metadata allowlist、source static checker/100% policy tests、maintenance inventory、Manifest 与治理同步均已通过当前 Shared CI；real OIDC/JWKS, PostgreSQL concurrency/lock contention, Scheduler/Worker runtime, fault injection, scale/timeout and deployment acceptance are DEFERRED_TO_STAGE_10; no production Worker/App Pool or request-path cleanup cutover).
- 目标/边界：在既定五包 workspace 内完成 SSO app ownership migration，并遵守 ADR-037 的 app-scoped Drizzle runtime + 单一根级 migration authority。显式 executor closure 已通过精确 CI；15 个 rate-limit Route Handler 调用点均显式传入当前 transitional root executor。24 个普通 rollback integration suites 使用 app-neutral、显式 owner Database 的外层事务 helper；4 个真实 HTTP suites、跨连接并发/锁等待/commit visibility 与全局 singleton fixtures 必须保留独立提交和清理例外。当前 cleanup 仅由 legacy root singleton 每 100 个 consumed buckets 触发，异步 best-effort 且无 drain hook；未来 SSO runtime 生命周期仍待决。保持 nested savepoint、旧 User.role fail-closed 兼容、session/cookie/audit 语义；不在此子步骤启用生产 App Pools 或移动 schema/source。
- 当前 G4 source/static/ACL 证据：Worker/OIDC source-static contract HEAD `1b50baefa3205bcb0392f1dcf89d6d60846de7c3`；PR #74 Shared CI Run `53135167200` / Job `164540293046` Success（61/61 steps）。request-path identity package 最新组合 HEAD `e2bbb18e7fd33c4c4b56cf645419bbc4614e9e5f`；Push CI Run `53156158041` success；PR #72 Shared CI Run `53156165366` / Job `164606125898` success（117 steps，全部完成）。真实运行验收 DEFERRED_TO_STAGE_10。
- 历史 executor/lifecycle 子范围证据：HEAD `9ed234e52c253f35f8264db32c649a043996b664`；Push CI Run `53075525481` Success（open PR 导致重复 Shared CI job skipped）；精确 PR Shared CI Run `53075529818` / Job `164352885266` Success，53/53 steps。Blueprint §130.10.8–§130.10.9 与 Manifest `reviewAudit.rateLimitCleanupAndIntegrationExceptionAudit` 记录 Pool fault-injection、15 个限流调用点、24 个 rollback suites、4 个 HTTP suites 与 cleanup 例外。Manifest 537 tracked blobs / 0 REVIEW_REQUIRED（root-tooling=219 / SSO=140 / Calendar=163 / platform-shared=15）；GOV-API-001 39/39 FULLY_ACCEPTED、44 audit-failure branches CI_VERIFIED。
- 验收条件：SSO 与 Calendar runtime 各自只绑定本域 schema；应用业务代码无 root aggregate DB runtime/schema 与跨 app private import；唯一根 Drizzle Kit config/output/journal/command 覆盖两个 app schema；无第二 migrator/history；pool/transaction lifecycle 与 connection budget 明确；所有 service/route/page/session/rate-limit/holiday-data/test-helper executor 显式传递且无隐藏 root fallback；每个普通 DB test 默认逐例外层事务回滚，nested savepoint 行为保持；真实提交/并发/跨连接/HTTP 例外登记并清理；registration/seed saga、Calendar audit raw SQL、legacy session adapter 与 HTTP/DB 授权验收完成；Manifest/registry/traceability/ledger 一致；精确 Push 与 PR Shared CI 全部通过。
- 完成后的唯一下一项：继续在当前 GOV-ARCH-010 内完成剩余 SSO ownership/runtime admission 与受控 request-path cutover 前置合同；先基于已验证的 `sso_request_runtime` ACL，核对 route executor 注入、SSO app-owned runtime 的非生产接入边界、Calendar 过渡权限撤销条件及旧 cleanupCounter 的互斥切换条件。未经单独批准不得迁移 21 个 routes、撤销 Calendar 权限、启用生产 SSO App Pool 或移除 legacy cleanup。Worker/Scheduler 的真实 OIDC、并发、故障恢复与部署运行验收统一 DEFERRED_TO_STAGE_10。
- 完整工作包范围（含纳入项/排除项）：纳入 SSO app-owned Drizzle schema/runtime、显式 transaction client injection、根级唯一 migration authority schema discovery、SSO-owned source/service/script/test migration、root orchestration 的边界调整、account registration 跨域 bootstrap contract、seed-admin owner dispatch、audit operation catalog 分域、旧 session resolver 消费者兼容、完整 unit/PostgreSQL/HTTP tests、G3 gate automation、Manifest/ADR/blueprint/traceability/ledger/registry。排除 Calendar app ownership migration（后续串行工作包）、物理 DB/credentials/migration history split（Stage 6/7）、第六 package、跨 app private import、OIDC 未冻结参数的臆造、PDP/PEP runtime、未登记的新 route/method/audit operation。
- 聚合依据（共同目标/服务边界/测试边界/验收依赖）：SSO ownership migration 的 runtime/schema/transaction、注册与 seed 跨域一致性、审计归属、旧 session consumers、G3 静态边界及 PostgreSQL/HTTP 回归共同决定 app runtime 能否安全接管 SSO 资产；必须在同一工作包内完成证据、实现、测试、Manifest 和治理追踪，避免只移动文件却留下隐藏聚合 DB 依赖。
- 必要拆分说明（无则明确写无；有则写客观理由、边界和依赖）：有阶段性准入门槛但不并行激活新工作项：ADR-037 G3 automation 是本 G4 runtime/source migration 的强制前置门禁，先在当前 GOV-ARCH-010 内完成；只有 G3 CI 通过后才进入同一主线的 G4 实施。Calendar ownership migration 因独立应用所有权、消费者和验收边界，按既定 Batch 4 顺序在 SSO 包关闭后启动；物理 DB split 由 Stage 6/7 负责。

### 2027-01-02 current execution reconciliation

- Last exact PR #72 head before this documentation update: `1dd099bacb9e153b09bfd7fe376eb4431ec380b8`; its PR Shared CI Run `53292962920` passed 66/66.
- Stage 1 G4 / GOV-ARCH-010 remains the only ACTIVE item. The production request Pool admission/process lifecycle source/static + isolated-test sub-scope is CI_VERIFIED; production runtime acceptance remains DEFERRED_TO_STAGE_10.
- Request consumer cutover is now specified in ADR-038 §16 as a proposal only. No implementation or activation is authorized by the prior Pool/lifecycle approval; 21 route files / 33 calls remain on Calendar `applicationDb`.
- All 50 cell statuses remain unchanged: Stage 1 G0–G3 COMPLETE, Stage 1 G4 IN_PROGRESS, Stage 2–10 G0–G4 NOT_STARTED. WP0 remains CLOSED.

## 十阶段 × G0–G4 逐项追踪矩阵（现有中央矩阵的阶段视图）

> 本表是本文件既有全局追踪矩阵的阶段级视图，不是独立矩阵或状态库。每次项目继续推进时必须完整汇报并更新 50 个单元；每个单元均需记录状态、证据/阻塞及下一步。状态只有在对应证据核验后才能前进。

### 前置工作包 WP0

| 项目 | 状态 | 证据/待办 |
|---|---|---|
| Monorepo 迁移前盘点 | CLOSED | ADR-033 / GOV-ARCH-007 增量复核 COMPLETE。原始代码快照 184d285：580 tree entries / 463 blobs；当前 30a45a6 相对原快照 20 commits ahead，变更文件均为治理文档；当前 tree 586 / 469，未发现实现资产变更，原代码资产盘点可继承。已按 GOV-ARCH-007 复核 TypeScript/Next.js Web 范围、PostgreSQL/Drizzle 关系型范围、生产 PgBouncer、UI 标准实际落地状态、媒体专项与 Calendar 领域自治、新模块适用性矩阵；旧 IN_PROGRESS 文字明确为历史中间状态。原 31 routes / 39 API operations、52 tests / 150 integration declarations、13 page/layout、24 tables / 72 schemas、45 scripts、4 workflows 等资产证据不重算。未决 PEP/outcome、coverage、逻辑引用、正式 Drizzle 验收、PgBouncer/部署等仍按原阶段分流；WP0 保持 CLOSED，不代表后续整改完成。 |

### 50 个阶段治理单元

| 阶段 | 阶段名称 | 治理环节 | 当前状态 | 当前证据 / 阻塞 / 待办 | 下一步 |
|---:|---|---|---|---|---|
| 1 | Monorepo / SSO 总体架构 | G0 | COMPLETE | WP0 CLOSED；G0 冻结文档覆盖目标/范围/非目标、SSO/Calendar 所有权、package/依赖方向、数据库/测试/CI/deploy 边界、跨应用契约、风险与验收条件。2026-12-27 按 ADR-030–ADR-033 / GOV-ARCH-007 完成增量影响复核：平台共同能力与统一技术路线按适用范围继承；Next.js 仅 Web、Drizzle 仅关系型数据访问、PgBouncer 仅生产 PostgreSQL；Calendar 领域和媒体专项未被错误全局化；未改变 G0 冻结条件 | G0 保持 COMPLETE，不重开；G1 已完成，当前按既定 G0 冻结范围推进 G2 双向追踪 |
| 1 | Monorepo / SSO 总体架构 | G1 | COMPLETE | 权威文档与 ADR 基线完成并提交于 `9b3b8868198ae3d3cdb00c264df4c50234b39a28`；最终交叉核验覆盖全局规范索引、决策登记册、文档权威/生命周期、ADR-001–ADR-033、数据库/API/安全契约、运行时、检索、审计、测试、模块准入、Web/UI、媒体专项与 Calendar 领域边界。修正决策登记册混合范围定义、ADR-032/GOV-ARCH-006 Web-only UI 边界、全局索引表格结构、G0 权威输入引用及治理生命周期章节。确认无未解决的权威文档冲突；历史 Prisma 仅只读档案；未将模块专项要求提升为全局约束。仓库仍为根目录 Next.js 单体，目标 Monorepo/SSO-Calendar 独立数据库/SDK/PEP 尚未落地，差距已按责任阶段分流。精确 SHA PR CI Run `52071652888` / Job `161007648337` 全部通过；收口提交 `2195deae02b89cc36e99eeb6bfbd398ce0433fe2` 的 PR CI Run `52072822575` / Job `161011316793` success。 | G1 COMPLETE；本轮进入阶段 1 G2，逐项映射 G0 验收条款、G1 权威规范、现有实现入口、测试断言与 CI；不进入 G3/G4 |
| 1 | Monorepo / SSO 总体架构 | G2 | COMPLETE | G0 七项要求已逐项关联 G1 权威规范/ADR、现有入口、候选测试、当前 CI、失败语义、缺口和责任阶段；反向入口索引及逐项目标正/负向测试断言、阶段依赖分流均已补齐。现有目标实现缺口均明确标记 MISSING/PENDING，并有后续 G3/G4 或阶段 2/6/7/8/10 责任，不存在未分配缺口。文档快照 SHA `139e0792d43544b2d3df28169c720bdcb7d9e7cf`；该 SHA 的 PR CI Run `52072822575` / Job `161011316793` success。 | G2 CLOSED；下一步仅启动阶段 1 G3：将可自动验证的 package/import/server-browser/CI 边界要求接入现有 Shared CI，并验证正向与负向路径；不得进入 G4 运行实现 |
| 1 | Monorepo / SSO 总体架构 | G3 | COMPLETE | G2 收口 SHA `1854c61539a98e8eb757070a200ca0caf8af892e` PR Shared CI Run `52073511071` success；G3 设计基线 SHA `da27b078dc3b0df57be8f10273fcd538529a352f` PR Shared CI Run `52074182902` success；实现 SHA `5268d3451c079be6dad751656121feff88166554` PR Shared CI Run `52079389564` / Job `161032280199` success。真实 root-only 扫描 235 源文件通过；package graph/依赖方向/循环、TS AST import/export/dynamic/require、browser/server 本地及 package-export 传递依赖、显式 exports、change-impact/required-job coverage 均有正负 fixtures；策略测试 52 项通过，100% 行/分支/函数覆盖；Typecheck、Drizzle、PostgreSQL Unit/Integration、ACL/trigger cleanup、Next.js production build 全通过 | G3 已验收；G4 先完成资产所有权冻结、完整依赖/事务调用图、逐路由 HTTP 验收、shell/SDK 契约和全部 REVIEW_REQUIRED 处置。所有阻塞清除且既有 fail-closed 准入门禁通过前，不创建 workspace、不移动源码；不提前拆分 SSO/Calendar DB、部署或实现 PDP/PEP runtime |
| 1 | Monorepo / SSO 总体架构 | G4 | IN_PROGRESS | GOV-ARCH-005/008/009 CLOSED；GOV-ARCH-010 唯一 ACTIVE。已 CI_VERIFIED 子范围：ADR-037/G3 gates、SSO schema/ACL、Worker/OIDC source/static、request identity ACL + isolated PostgreSQL UPSERT/DELETE-denial、21-route/33-call central interface decoupling、real SSO consumer + separate Calendar cleanup composition integration、production request Pool admission/process lifecycle source/static + isolated tests。生产 Pool lifecycle source head `7470a3219b4670a6777674d465b218b3b4cb69d0` 的 PR Shared CI Run `53292360413` / Job `165039464925` 成功 66/66；包含该证据的文档 head `1dd099bacb9e153b09bfd7fe376eb4431ec380b8` 的 PR Shared CI Run `53292962920` 成功 66/66。当前 PR #72 Open / Unmerged，base `feat/auth-key-infrastructure`。 | 本轮确认 Pool admission/lifecycle 子范围与文档证据均 CI_VERIFIED；新增 ADR-038 §16 请求身份切换方案仅为 PROPOSAL，等待单独批准。当前 21 路由 / 33 调用仍由 Calendar `applicationDb` 消费，Calendar cleanupCounter/48h detached cleanup 保持原样；无 Calendar ACL 撤销、无 Worker/Scheduler 激活。下一步：在取得独立批准后才可实施单一 central adapter 原子切换，并按 §16.3 完成全部 route/HTTP/DB identity acceptance；真实生产运行验收 DEFERRED_TO_STAGE_10。 |
| 2 | 身份认证、授权、审计与多租户模型 | G0 | NOT_STARTED | 阶段 1 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 2 复核 | 阶段 1 完成 G0–G4 并 CLOSED 后，启动阶段 2 G0 |
| 2 | 身份认证、授权、审计与多租户模型 | G1 | NOT_STARTED | 阶段 1 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 2 复核 | 阶段 2 G0 完成后，建立本阶段权威文档/ADR 基线 |
| 2 | 身份认证、授权、审计与多租户模型 | G2 | NOT_STARTED | 阶段 1 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 2 复核 | 阶段 2 G1 完成后，映射本阶段 GOV 要求、实现、测试、CI 与证据 |
| 2 | 身份认证、授权、审计与多租户模型 | G3 | NOT_STARTED | 阶段 1 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 2 复核 | 阶段 2 G2 完成后，扩展现有 CI 并验证本阶段正/负向门禁 |
| 2 | 身份认证、授权、审计与多租户模型 | G4 | NOT_STARTED | 阶段 1 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 2 复核 | 阶段 2 G3 完成且 CI 通过后，开展本阶段运行实现与验收 |
| 3 | PostgreSQL 无物理外键规范 | G0 | NOT_STARTED | 阶段 2 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 3 复核 | 阶段 2 完成 G0–G4 并 CLOSED 后，启动阶段 3 G0 |
| 3 | PostgreSQL 无物理外键规范 | G1 | NOT_STARTED | 阶段 2 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 3 复核 | 阶段 3 G0 完成后，建立本阶段权威文档/ADR 基线 |
| 3 | PostgreSQL 无物理外键规范 | G2 | NOT_STARTED | 阶段 2 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 3 复核 | 阶段 3 G1 完成后，映射本阶段 GOV 要求、实现、测试、CI 与证据 |
| 3 | PostgreSQL 无物理外键规范 | G3 | NOT_STARTED | 阶段 2 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 3 复核 | 阶段 3 G2 完成后，扩展现有 CI 并验证本阶段正/负向门禁 |
| 3 | PostgreSQL 无物理外键规范 | G4 | NOT_STARTED | 阶段 2 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 3 复核 | 阶段 3 G3 完成且 CI 通过后，开展本阶段运行实现与验收 |
| 4 | 逻辑引用与应用层完整性 | G0 | NOT_STARTED | 阶段 3 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 4 复核 | 阶段 3 完成 G0–G4 并 CLOSED 后，启动阶段 4 G0 |
| 4 | 逻辑引用与应用层完整性 | G1 | NOT_STARTED | 阶段 3 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 4 复核 | 阶段 4 G0 完成后，建立本阶段权威文档/ADR 基线 |
| 4 | 逻辑引用与应用层完整性 | G2 | NOT_STARTED | 阶段 3 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 4 复核 | 阶段 4 G1 完成后，映射本阶段 GOV 要求、实现、测试、CI 与证据 |
| 4 | 逻辑引用与应用层完整性 | G3 | NOT_STARTED | 阶段 3 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 4 复核 | 阶段 4 G2 完成后，扩展现有 CI 并验证本阶段正/负向门禁 |
| 4 | 逻辑引用与应用层完整性 | G4 | NOT_STARTED | 阶段 3 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 4 复核 | 阶段 4 G3 完成且 CI 通过后，开展本阶段运行实现与验收 |
| 5 | ORM 权威切换、逻辑引用与历史外键清理 | G0 | NOT_STARTED | 阶段 4 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 5 复核 | 阶段 4 完成 G0–G4 并 CLOSED 后，启动阶段 5 G0 |
| 5 | ORM 权威切换、逻辑引用与历史外键清理 | G1 | NOT_STARTED | 阶段 4 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 5 复核 | 阶段 5 G0 完成后，建立本阶段权威文档/ADR 基线 |
| 5 | ORM 权威切换、逻辑引用与历史外键清理 | G2 | NOT_STARTED | 阶段 4 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 5 复核 | 阶段 5 G1 完成后，映射本阶段 GOV 要求、实现、测试、CI 与证据 |
| 5 | ORM 权威切换、逻辑引用与历史外键清理 | G3 | NOT_STARTED | 阶段 4 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 5 复核 | 阶段 5 G2 完成后，扩展现有 CI 并验证本阶段正/负向门禁 |
| 5 | ORM 权威切换、逻辑引用与历史外键清理 | G4 | NOT_STARTED | 阶段 4 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 5 复核 | 阶段 5 G3 完成且 CI 通过后，开展本阶段运行实现与验收 |
| 6 | SSO 独立化 | G0 | NOT_STARTED | 阶段 5 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 6 复核 | 阶段 5 完成 G0–G4 并 CLOSED 后，启动阶段 6 G0 |
| 6 | SSO 独立化 | G1 | NOT_STARTED | 阶段 5 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 6 复核 | 阶段 6 G0 完成后，建立本阶段权威文档/ADR 基线 |
| 6 | SSO 独立化 | G2 | NOT_STARTED | 阶段 5 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 6 复核 | 阶段 6 G1 完成后，映射本阶段 GOV 要求、实现、测试、CI 与证据 |
| 6 | SSO 独立化 | G3 | NOT_STARTED | 阶段 5 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 6 复核 | 阶段 6 G2 完成后，扩展现有 CI 并验证本阶段正/负向门禁 |
| 6 | SSO 独立化 | G4 | NOT_STARTED | 阶段 5 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 6 复核 | 阶段 6 G3 完成且 CI 通过后，开展本阶段运行实现与验收 |
| 7 | Calendar 子应用 | G0 | NOT_STARTED | 阶段 6 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 7 复核 | 阶段 6 完成 G0–G4 并 CLOSED 后，启动阶段 7 G0 |
| 7 | Calendar 子应用 | G1 | NOT_STARTED | 阶段 6 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 7 复核 | 阶段 7 G0 完成后，建立本阶段权威文档/ADR 基线 |
| 7 | Calendar 子应用 | G2 | NOT_STARTED | 阶段 6 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 7 复核 | 阶段 7 G1 完成后，映射本阶段 GOV 要求、实现、测试、CI 与证据 |
| 7 | Calendar 子应用 | G3 | NOT_STARTED | 阶段 6 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 7 复核 | 阶段 7 G2 完成后，扩展现有 CI 并验证本阶段正/负向门禁 |
| 7 | Calendar 子应用 | G4 | NOT_STARTED | 阶段 6 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 7 复核 | 阶段 7 G3 完成且 CI 通过后，开展本阶段运行实现与验收 |
| 8 | PDP / PEP 多租户授权 | G0 | NOT_STARTED | 阶段 7 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 8 复核 | 阶段 7 完成 G0–G4 并 CLOSED 后，启动阶段 8 G0 |
| 8 | PDP / PEP 多租户授权 | G1 | NOT_STARTED | 阶段 7 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 8 复核 | 阶段 8 G0 完成后，建立本阶段权威文档/ADR 基线 |
| 8 | PDP / PEP 多租户授权 | G2 | NOT_STARTED | 阶段 7 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 8 复核 | 阶段 8 G1 完成后，映射本阶段 GOV 要求、实现、测试、CI 与证据 |
| 8 | PDP / PEP 多租户授权 | G3 | NOT_STARTED | 阶段 7 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 8 复核 | 阶段 8 G2 完成后，扩展现有 CI 并验证本阶段正/负向门禁 |
| 8 | PDP / PEP 多租户授权 | G4 | NOT_STARTED | 阶段 7 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 8 复核 | 阶段 8 G3 完成且 CI 通过后，开展本阶段运行实现与验收 |
| 9 | 管理后台治理 | G0 | NOT_STARTED | 阶段 8 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 9 复核 | 阶段 8 完成 G0–G4 并 CLOSED 后，启动阶段 9 G0 |
| 9 | 管理后台治理 | G1 | NOT_STARTED | 阶段 8 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 9 复核 | 阶段 9 G0 完成后，建立本阶段权威文档/ADR 基线 |
| 9 | 管理后台治理 | G2 | NOT_STARTED | 阶段 8 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 9 复核 | 阶段 9 G1 完成后，映射本阶段 GOV 要求、实现、测试、CI 与证据 |
| 9 | 管理后台治理 | G3 | NOT_STARTED | 阶段 8 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 9 复核 | 阶段 9 G2 完成后，扩展现有 CI 并验证本阶段正/负向门禁 |
| 9 | 管理后台治理 | G4 | NOT_STARTED | 阶段 8 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 9 复核 | 阶段 9 G3 完成且 CI 通过后，开展本阶段运行实现与验收 |
| 10 | 集成、安全验收与部署 | G0 | NOT_STARTED | 阶段 9 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 10 复核 | 阶段 9 完成 G0–G4 并 CLOSED 后，启动阶段 10 G0 |
| 10 | 集成、安全验收与部署 | G1 | NOT_STARTED | 阶段 9 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 10 复核 | 阶段 10 G0 完成后，建立本阶段权威文档/ADR 基线 |
| 10 | 集成、安全验收与部署 | G2 | NOT_STARTED | 阶段 9 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 10 复核 | 阶段 10 G1 完成后，映射本阶段 GOV 要求、实现、测试、CI 与证据 |
| 10 | 集成、安全验收与部署 | G3 | NOT_STARTED | 阶段 9 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 10 复核 | 阶段 10 G2 完成后，扩展现有 CI 并验证本阶段正/负向门禁 |
| 10 | 集成、安全验收与部署 | G4 | NOT_STARTED | 阶段 9 尚未 CLOSED；既有实现仅为候选证据，尚未按阶段 10 复核 | 阶段 10 G3 完成且 CI 通过后，开展本阶段运行实现与验收 |


## 阶段 1 G2 要求拆分与双向追踪（完成）

> 追踪范围仅限阶段 1 G0 冻结的 Monorepo / SSO 总体架构边界。G1 权威基线为 `9b3b8868198ae3d3cdb00c264df4c50234b39a28`；当前现状快照为 `1854c61539a98e8eb757070a200ca0caf8af892e`（本次及首轮追踪提交均为治理文档变更，应用代码快照与 `2195deae02b89cc36e99eeb6bfbd398ce0433fe2` 相同）。PR CI Run `52073511071` / Job `161013491253` success。现有代码和 CI 仅作为实现候选证据，不把后续阶段产物倒签为阶段 1 已完成。沿用现有 GOV ID，不新增平行 ID 或状态系统。

| G0 冻结要求 | G1 权威规范 / 决策 | GOV ID（沿用） | 当前实现入口与现状 | 测试 / 明确断言 | CI / 当前证据 | 缺口、失败语义与责任分流 |
|---|---|---|---|---|---|---|
| 1. Monorepo/package 边界：目标 `apps/sso`、`apps/calendar`，共享 `sso-contracts`、`sso-sdk`、`config`；根目录只做 workspace 编排 | `stage-1-monorepo-sso-g0-scope.md` §2；`monorepo-sso-platform.md` §1–2；ADR-001、ADR-005、ADR-030、ADR-033 | GOV-PLATFORM-001；GOV-ARCH-003；GOV-ARCH-007 | 当前 `package.json` 仍为 `carve-time-calendar` 单根 Next.js 应用；当前树未发现 `pnpm-workspace.yaml`、`apps/*`、`packages/*`。目标路径仅为文档目标，非现状。 | MISSING：无 workspace package 唯一性/exports/依赖边界测试；现有 `tests/database-target.test.ts` 不验证 package 拆分 | `.github/workflows/ci-checks.yml` 只有单一 Shared CI job；PR Run `52072178318` / Job `161009321672` success 仅验证当前项目质量门禁，不证明 workspace 边界 | 当前边界未实现；错误/未知 workspace 依赖应在未来 G3 负向测试中阻断。目录/package 迁移归阶段 1 G4，应用各自独立构建/发布再由阶段 6/7/10 验收。 |
| 2. 领域所有权：SSO 唯一拥有 Subject/User、Credential、Session、Device、Tenant Membership、PDP/策略和平台审计；Calendar 只拥有日历业务数据/行为 | `stage-1-monorepo-sso-g0-scope.md` §2；`monorepo-sso-platform.md` §3；`data-ownership-map.md`；SSO/审计权威规范 | GOV-PLATFORM-001；GOV-AUTH-001–003；GOV-AUDIT-001–003 | 当前身份与 Calendar schema 同处 `lib/db/schema/*`；`lib/calendar-drizzle.ts` 同时读取 Calendar 数据和共享 `user` 表/角色；认证服务入口在 `lib/security/*`、`lib/session.ts` 与 `app/api/auth/**`。单体尚未形成物理所有权隔离。 | 候选：`tests/auth-persistence.integration.test.ts`、`tests/calendar-data.integration.test.ts`、`tests/account-devices-audit.integration.test.ts`；MISSING：无跨应用禁止写入/所有权隔离断言 | Shared CI Run `52072822575` 通过现有 PostgreSQL tests 与审计目录门禁；不证明 SSO/Calendar 独立所有权 | 需阻止 Calendar 直接写入 SSO-owned identity/credential/session/policy/audit；跨服务审计事件失败不得静默丢失。领域所有权的实际拆分归阶段 1 G4，完整身份/审计语义归阶段 2/6。 |
| 3. 依赖方向：apps 只依赖稳定 contracts/SDK；SDK 依赖 contracts；contracts 仅纯类型/schema；禁止跨应用源码导入、反向依赖、循环依赖及浏览器入口携带 server secrets/DB deps | `stage-1-monorepo-sso-g0-scope.md` §2；`monorepo-sso-platform.md` §2；`module-onboarding-and-governance-standard.md` | GOV-PLATFORM-001；GOV-ARCH-003；GOV-ARCH-007 | 当前不存在独立 app/package 图；业务代码通过根路径别名 `@/` 访问同一源码树。尚无 contracts/SDK exports 或 server/browser 子路径。 | MISSING：无 workspace dependency graph、循环依赖、跨 app import、browser bundle server-only import 的正/负向测试 | 当前 Shared CI 有 Typecheck 与 TS safety 检查，但没有 package graph / import-boundary 专项 step | 目标依赖图未落地；违规 import、循环依赖、browser 引入 DB/secret 必须 fail closed。边界检查器归阶段 1 G3；package 拆分归阶段 1 G4。 |
| 4. 数据库边界：SSO 与 Calendar 使用物理隔离 PostgreSQL、独立连接凭据/schema/migrations/config/seed/runtime/migrator；禁止物理 FK/ORM relation/用户 Trigger；跨库不假设事务原子性 | `stage-1-monorepo-sso-g0-scope.md` §2–3；`monorepo-sso-platform.md` §5–7；`database-and-api-contract-standard.md`；ADR-002–004 | GOV-PLATFORM-001；GOV-DB-001–004 | 当前 `lib/db/client.ts` 创建单个共享 `pg.Pool`，读取单一 `DATABASE_URL`；`lib/db/schema/index.ts` 汇总 Auth 与 Calendar schema；只有根 `drizzle/` migration 目录。当前 CI 只 provision 一个 `calendar_auth_test` 数据库。 | 候选：`tests/database-target.test.ts`、`tests/auth-persistence.integration.test.ts`、`tests/calendar-data.integration.test.ts`；MISSING：SSO/Calendar 不同 PostgreSQL server/cluster、凭据错配 fail-closed、独立 migration/seed/runtime 身份测试 | Shared CI Run `52072178318` 验证 Drizzle 空库基线、部署幂等、ACL、无物理 FK/Trigger；这些是候选 DB 策略证据，不是双数据库隔离验收 | 连接缺失/身份错配必须明确失败，禁止回退到另一 app DB；跨库操作不得宣称原子事务。物理 FK/ORM 及 Drizzle 权威正式验收分别归阶段 3/5；独立 DB 拆分归阶段 1 G4、6、7。 |
| 5. 跨应用契约：身份/登录/授权/资源注册/审计通过受控服务协议、contracts 与 SDK；可靠跨服务事件使用获批 Outbox/Inbox/Receipt、幂等与版本校验 | `stage-1-monorepo-sso-g0-scope.md` §2；`monorepo-sso-platform.md` §2、§8；`unified-authorization-audit-execution.md` | GOV-PLATFORM-001；GOV-AUTH-001–003；GOV-AUDIT-002 | 当前没有 `packages/sso-contracts`、`packages/sso-sdk` 或独立 SSO API contract package；Calendar 业务服务与 User 数据同处共享 DB/代码树；未发现跨应用 Outbox/Inbox/Receipt runtime。 | MISSING：无 contract version/compatibility、consumer idempotency、outbox retry/dead-letter/replay 或跨服务授权拒绝测试 | Shared CI 的现有 API/DB tests 和 audit catalog 不覆盖跨服务契约；没有独立 contract job | 网络/SSO 不可用、版本不兼容、重复投递、审计接收失败均需有明确拒绝/重试/幂等语义。contracts/SDK 属阶段 1 G4；授权与审计运行时分别归阶段 8/2/6，跨库可靠投递归阶段 6/10。 |
| 6. 工程隔离：每个 app 独立 build/typecheck/unit/integration/contract/e2e/config/DB/CI/deploy；根命令仅作编排 | `stage-1-monorepo-sso-g0-scope.md` §2；`monorepo-sso-platform.md` §2、§7；`monorepo-testing-strategy.md` | GOV-PLATFORM-001；GOV-TEST-001–004；GOV-DELIVERY-002 | 当前只有根 `package.json`、单套 Next.js 配置/测试目录/数据库环境变量和共享 CI；没有 workspace app filter 或 per-app CI。 | 候选：现有 Unit/PostgreSQL integration suites；MISSING：每 app 独立测试命令、DB isolation、contract/E2E ownership 和变更影响矩阵 | `ci-pr.yml` / `ci-push.yml` 调用同一 `ci-checks.yml`；Shared CI Run `52072822575` success，但没有每 app 独立 job 或变更选择矩阵 | 单个 app 测试失败必须阻断其 PR；无关 app 不应被隐式迁移/共享 DB。根脚本不得隐式 reset/migrate 所有 app。workflow 拆分/隔离归阶段 1 G3/G4 与阶段 6/7/10。 |
| 7. 安全边界：服务端 PEP 与浏览器授权视图分离；SSO PDP 为决策权威；默认拒绝、最小权限、审计完整性和 server-only import boundary | `stage-1-monorepo-sso-g0-scope.md` §2；`monorepo-sso-platform.md` §1–3；`unified-authorization-audit-execution.md`；`sso-authorization-architecture-v1.md` | GOV-AUTH-001–003；GOV-AUDIT-001–003；GOV-ARCH-003 | 当前已有 `lib/session.ts`、`lib/security/*`、`app/api/auth/**`、`app/api/admin/**` 和审计 Catalog；但仍由单体应用本地会话/角色逻辑执行，未形成独立 SSO PDP、共享 PEP SDK 或 browser/server package exports。 | 候选：`tests/opaque-login-http.integration.test.ts`、认证/设备/审计 integration tests；MISSING：跨 app PEP bypass、PDP unavailable default-deny、browser import server secret、SSO revocation fence 的阶段 1 边界测试 | Shared CI 有 Typecheck、TS safety、audit catalog/metadata、DB ACL 门禁；没有 server/browser package import boundary 或跨 app PEP 门禁 | SSO PDP 不可用、未知资源/动作或身份不一致必须拒绝；审计写入失败不得把受保护操作报告为成功。PDP/PEP 完整运行语义归阶段 8，身份/审计模型归阶段 2，SSO 拆分归阶段 6。 |

### 反向入口索引（实现入口 → 要求）

| 现有入口 / 资产 | 对应 G0 要求 | 证据解释与边界 |
|---|---|---|
| `package.json`、根 `app/**`、根 `lib/**` | 1、2、3、6、7 | 单根 Next.js 应用的现状证据；不能证明目标 workspace/package 已实现。 |
| `lib/db/client.ts`、`lib/db/schema/index.ts`、`drizzle/**`、`lib/calendar-drizzle.ts` | 2、4、5 | 共享 Pool/schema/数据访问现状；候选 Drizzle 实现不等于独立 SSO/Calendar DB 或跨服务契约。 |
| `app/api/auth/**`、`app/api/admin/**`、`lib/session.ts`、`lib/security/**` | 2、5、7 | 当前认证/管理/安全实现入口；完整身份/授权/审计语义按阶段 2、6、8复核。 |
| `tests/**`、`scripts/run-integration-tests.mjs`、`tests/helpers/with-rollback-transaction.ts` | 2、4、6、7 | 现有测试覆盖当前单体行为；没有 per-app/contract/E2E boundary 的测试不能被视为目标边界验收。 |
| `.github/workflows/ci-pr.yml`、`ci-push.yml`、`ci-checks.yml` | 1、3、4、5、6、7 | 共享质量门禁现状；当前没有 workspace graph、per-app matrix、跨 app DB/contract/security gate。 |

### G2 第二轮责任分流与目标测试断言

> 下表是 G2 的验收映射，不声称目标测试已存在。标为 MISSING 的目标测试必须在对应阶段 G3/G4 或后续阶段建立；其责任、失败语义和依赖已明确，因此不构成未分配的 G2 缺口。

| G0 要求 | G2 必须追踪的正向断言 | G2 必须追踪的负向/故障断言 | 测试责任与依赖 | 自动化/人工门禁责任 |
|---|---|---|---|---|
| 1. Monorepo/package 边界 | workspace 清单能解析两个 app 与批准的共享包；每个 package name 唯一；根命令仅编排 | 缺失 package、重复名称、未知 workspace dependency、非法 exports 必须失败 | 目标测试 MISSING；测试包结构归阶段 1 G4 后验证；边界扫描器归阶段 1 G3 | G3：workspace manifest、package exports、依赖图静态门禁；G4：真实 package 构建/导入验收 |
| 2. 领域所有权 | SSO-owned identity/credential/session/tenant/policy/audit 写入只由 SSO owner 暴露；Calendar 业务写入归 Calendar service | Calendar 绕过受控契约直接读写 SSO-owned 数据必须失败；审计接收不可用时受保护操作不得伪报成功 | 当前候选测试：`tests/auth-persistence.integration.test.ts`、`tests/calendar-data.integration.test.ts`、`tests/account-devices-audit.integration.test.ts`（仅验证单体行为）；跨 app 所有权测试 MISSING，阶段 6/7 建立，审计/授权完整语义依阶段 2/8 | G3：禁止跨 app 源码/DB client import；G4/阶段 6/7：独立 owner/DB 运行测试；阶段 2/8：审计和授权故障语义 |
| 3. 依赖方向 | app → contracts/SDK、SDK → contracts、contracts → 纯类型/schema 依赖的允许图通过 | app → app、contracts → app、SDK → app、循环依赖、browser → server-only/DB/secret import 必须失败 | 目标依赖图测试 MISSING；阶段 1 G3 实现静态检查与正/负向 fixture，G4 在真实 workspace 上验证 | G3：依赖图与 browser/server import 硬门禁；人工检查第三方打包产物中无服务端秘密 |
| 4. 数据库边界 | 每个 app 的 DB 配置、迁移入口、runtime/migrator identity 显式绑定所属 app；测试可分别连接各自目标库 | 缺失/错配 URL、同库误配置、凭据越权、迁移角色误用于 runtime 必须 fail-closed；不得跨库承诺原子事务 | 当前 `tests/database-target.test.ts` 只验证单一应用测试库保护；双 app 独立实例/角色测试 MISSING，阶段 6/7 建立；全局 FK/Trigger 与 ORM 权威由阶段 3/5 重验 | G3：静态配置/secret 名称/连接工厂边界检查；G4/阶段 6/7：独立 PostgreSQL 实例和权限正/负向测试 |
| 5. 跨应用契约 | 合法版本契约可解析；调用方使用 SDK/协议并验证主体、应用、租户和资源上下文；重复事件消费幂等 | 不兼容版本、SSO 不可用、未知操作/资源、重复/过期事件、审计投递失败按契约拒绝/重试/保留失败状态 | Contracts schema/兼容测试 MISSING，阶段 1 G4 建立；授权拒绝归阶段 8；Outbox/Inbox/Receipt retry、dead-letter、replay 归阶段 6/10 | G3：契约导出/版本检查；G4：schema compatibility；阶段 6/10：跨库事件恢复和 E2E |
| 6. 工程隔离 | 变更 app 的 PR 执行该 app 的 typecheck/unit/integration/contract/E2E/build；根命令只编排 | 任一 app 必需 job 失败必须阻断；不相关 app 不应被误执行破坏性 migration/reset；漏掉变更 app 的 job 必须失败 | 当前只有根级 Shared CI；per-app job/影响矩阵 MISSING；阶段 1 G3 定义 workflow 选择与负向测试，G4 建立 package 命令，阶段 6/7/10 验证独立流水线 | G3：复用现有 workflow 建立变更影响矩阵与 job 覆盖硬门禁；人工复核发布边界 |
| 7. 安全边界 | 所有受保护入口绑定可信服务端身份/operation 与受控 PEP；浏览器 bundle 仅含公开授权视图 | PDP 不可用、未知资源/动作、身份/租户不一致默认拒绝；PEP bypass、browser 导入 server secret/DB、审计写入失败冒充成功必须失败 | 当前认证/审计集成测试仅是单体候选；跨 app PEP bypass 与 PDP unavailable tests MISSING；阶段 2/8 建立运行语义，阶段 6 接入 SSO，阶段 1 G3 建立 import/static boundary tests | G3：server/browser import 和裸入口静态扫描；阶段 2/8：PDP/PEP/撤权/审计负向集成测试；阶段 10：跨应用 E2E |

### G2 当前结论与责任分流

- **双向追踪完成：** 七项 G0 冻结要求均已关联 G1 权威规范/ADR、GOV ID、现有实现入口、当前测试候选、CI workflow/job、目标正向与负向断言、失败语义、风险和责任阶段；反向入口索引已建立。
- **现状与目标严格分离：** 当前仍是单根 Next.js 应用、共享身份/Calendar schema 与单一 PostgreSQL Pool；workspace/package、独立 DB、contracts/SDK、per-app CI 和独立 SSO PDP/PEP 均未落地。没有将候选实现标为目标架构 IMPLEMENTED。
- **当前精确证据：** G1 文档基线 SHA `9b3b8868198ae3d3cdb00c264df4c50234b39a28`；当前代码/配置快照 SHA `139e0792d43544b2d3df28169c720bdcb7d9e7cf`（该提交仅改治理文档，代码状态继承首轮快照）；PR CI Run `52072822575` / Job `161011316793` completed / success。该 CI 验证现有 Shared CI 与文档矩阵，不证明目标边界已实现。
- **未分配缺口：NONE。** workspace/import 静态门禁归阶段 1 G3；目标 package/contracts 与结构性边界归阶段 1 G4；身份/租户/审计语义归阶段 2；无物理 FK/Trigger 归阶段 3；逻辑引用语义归阶段 4；Drizzle 权威与历史 Prisma 归阶段 5；SSO 独立应用/DB/契约接线归阶段 6；Calendar 独立 app/DB/CI 归阶段 7；PDP/PEP 多租户执行归阶段 8；管理后台归阶段 9；跨应用 E2E/生产恢复部署归阶段 10。
- **人工检查点与补偿控制：** 在 workspace/package 建立前，G3 的依赖图检查使用静态 fixture 与锁文件/manifest；无法静态证明的运行时隔离、DB owner、服务端秘密不进入 browser bundle，必须在 G4/阶段 6/7 用构建产物、独立 DB 和运行测试补齐。人工检查不得替代后续自动化验收。
- **G2 结论：COMPLETE。** 当前没有未解释的 MISSING/PENDING；所有缺失测试与运行实现均已明确映射到其准入阶段、依赖、失败语义和后续验收。G2 不授权修改 G3 门禁或实施 G4 业务运行代码。
- **下一步唯一工作：** 阶段 1 G3：复用现有 Shared CI，设计并实现 package/import/server-browser/变更影响等可自动化硬门禁，建立门禁自身正向/负向测试；在 G3 完成并通过精确 SHA CI 前不进入 G4。

## 证据规则
1. 证据 SHA 必须对应实际实现/配置；CI 另记录 workflow run、必需 jobs 和结论。
2. 没有自动化测试写 MISSING，不得用人工审查冒充自动化证据。
3. 宽松 Catalog 检查不能证明 strict release gate 已验证。
4. 新要求分配唯一 ID；替代/撤销保留决策链。


## 新增治理要求（GOV-ARCH-007）

| Requirement ID | 关联决策 ID | 全局要求 | 权威规范 | 主要代码入口 | 自动化测试/检查 | CI 门禁 | 证据 SHA | 状态/缺口 |
|---|---|---|---|---|---|---|---|---|
| GOV-ARCH-007 | ADR-033 | 全局架构仅纳入平台 3A、所有模块共同需要的通用技术底座及经评审批准的统一技术路线；禁止将单一业务领域模型、流程或专业技术栈强制推广。保留 TypeScript + Next.js Web 应用路线、关系型数据库 PostgreSQL + Drizzle + drizzle-zod、生产强制 PgBouncer | ADR-033；platform-architecture-governance-constitution；PLATFORM-ARCHITECTURE-STANDARDS；module-onboarding-and-governance-standard；media-platform-frontend-architecture | 全局规范索引、模块准入、业务专项架构文档 | 文档边界/链接/适用范围检查；后续 G2/G3 增加专项规范误标全局的自动检查 | 现有 Shared CI 文档/矩阵门禁；专项规范误标全局的语义检查仍待 G2/G3 | G1 文档基线 SHA `9b3b8868198ae3d3cdb00c264df4c50234b39a28`；PR CI Run `52071652888` / Job `161007648337` success | APPROVED；DOCUMENTED；G1 适用性语义人工复核 COMPLETE；本 SHA 文档/矩阵/TypeScript/PostgreSQL tests/build 门禁 CI_VERIFIED；专项规范误标全局的自动语义检查仍 PENDING（按 G2/G3 分流）；运行时代码不因本决策直接变更 |


### GOV-ARCH-007 — G1 一致性复核补充（2026-12-27）

| 复核项 | 发现 | 处置 | 状态 |
|---|---|---|---|
| PgBouncer 规范一致性 | `serverless-deployment-architecture.md` 曾将 PgBouncer 写为“需要时采用”，与 `serverless-runtime-hard-requirements.md` 的生产强制要求不一致 | 已将部署架构改为生产所有应用/API/Worker/定时任务/Migration Job 必须经 PgBouncer，并指向 transaction/session pooling 硬约束 | DOCUMENTED；等待精确 SHA CI |
| PostgreSQL 数据库规范历史措辞 | `postgresql-database-development-standard.md` 第 13 节标题仍称“与 Prisma”，正文已是 Drizzle 规则 | 标题和迁移措辞已更新为 Drizzle；历史 Prisma 仅保留在明确标记的迁移证据中 | DOCUMENTED；等待精确 SHA CI |
| 关系型数据库规范范围 | 数据库与 API 契约规范适用范围可能被误读为所有存储类型 | 明确 PostgreSQL + Drizzle + drizzle-zod 约束关系型数据，非关系型资源不被强制建模为关系数据库 | DOCUMENTED；等待精确 SHA CI |


### WP0 对 GOV-ARCH-007 的增量复核（2026-12-27）

| 复核项 | 结论 | 证据/处置 |
|---|---|---|
| 原资产快照是否失效 | 未失效 | 184d285 至 30a45a6 的比较仅含文档文件变更；原 580/463 代码资产快照可继续作为盘点基线，当前 586/469 的差异来自治理文档。 |
| 平台统一技术路线适用范围 | 已澄清 | Next.js 仅 Web 应用；PostgreSQL/Drizzle/drizzle-zod 仅关系型数据；PgBouncer 生产强制；共享库/SDK/CLI 与非关系型存储不被错误纳入。 |
| 基础 UI 标准的现状 | 差距已正确分流 | 当前 package 已有 Tailwind CSS 4 与 lucide-react；未见 shadcn/ui、Radix UI 或统一 UI package 的实现证据。保留目标规范，不把目标写成现状。 |
| 媒体业务专项与模块自治 | 一致 | 媒体专业模型、工作流和工具仅约束媒体模块；Calendar 领域模型保持 Calendar 自治；SSO/Calendar 不继承媒体专业栈。 |
| 新模块准入适用性矩阵 | 目标要求已识别 | 当前 SSO/Calendar 仍未拆成独立 package/module registration；在对应阶段建立真实模块边界时执行，不在 WP0 提前实现注册表或自动门禁。 |
| 整改分流 | 完整 | 原有后续整改继续归属阶段 1–10；无新增未分配发现，不新增 GOV ID。 |

本次补充复核仅校正适用范围、现状/目标标注和历史状态解释；不改变十阶段 × G0–G4 的任何状态。


### G1 一致性复核：规范索引与阶段 1 G0 输入引用

| 复核项 | 发现 | 处置 | 状态 |
|---|---|---|---|
| 全局规范索引表格结构 | 平台 Web/UI 技术路线与媒体业务专项两行被追加在第 8 节之后，脱离原规范域表格，容易被误读为未分类附注 | 将两行移入第 1 节规范域表格；明确 Web/UI 仅约束 Web 应用，媒体规范仅约束媒体业务模块 | DOCUMENTED；待本次 SHA CI |
| 阶段 1 G0 决策引用 | G0 范围文件仍只引用 ADR-001–ADR-029，未显式引用 G1 期间新增的 ADR-030–ADR-033 | 更新权威输入引用为 ADR-001–ADR-033，并说明仅补齐引用、不改变已冻结 G0 范围和验收结论 | DOCUMENTED；待本次 SHA CI |
| 需求受理生命周期标题 | 第 5、6 节标题均为“本规则自身的验收”，但分别对应 ADR-027/GOV-GOVERNANCE-001 与 ADR-029/GOV-GOVERNANCE-003 | 标题显式区分需求受理规则与 WP0 边界规则，保留原验收内容与 PENDING 状态 | DOCUMENTED；待本次 SHA CI |
| 运行时、检索、审计、测试与模块准入适用性 | 复核未发现媒体专业模型/工具越界为全局强制；Next.js、关系型数据库技术栈、生产 PgBouncer、OTel、测试分层、数据库回滚、审计永久保留及数据域检索均有明确适用范围或例外机制 | 不改动这些规范正文；保留各自权威文件和原阶段整改分流，不提前实施 PgBouncer、OTel、WORM、PEP、E2E 或模块注册代码 | G1 语义复核 COMPLETE；各后续实施项仍按对应阶段 PENDING |


### 阶段 1 G1 收口证据（2026-12-27）

- 权威文档交叉核验完成：索引、ADR/决策登记册、文档权威与生命周期、数据库/API/安全契约、运行时、检索、审计、测试、模块准入及业务专项适用范围均已复核；未发现未解决的权威规范冲突。
- G1 文档基线：`9b3b8868198ae3d3cdb00c264df4c50234b39a28`；PR #72 Shared CI Run `52071652888`、Job `161007648337` success，覆盖文档/矩阵门禁、TypeScript、PostgreSQL tests 与 Next.js production build。
- 结论：阶段 1 G1 COMPLETE。G2 准入；G2 双向追踪尚未开始。G3/G4 与阶段 2–10 保持 NOT_STARTED。GOV-ARCH-007 的后续自动语义检查仍归 G2/G3，不因人工 G1 复核而标记完成。


## 阶段 1 G3 边界静态门禁设计基线（进行中）

> 设计文档：stage-1-monorepo-sso-g3-boundary-gates.md。本节只定义 G3 自动门禁，不创建 workspace/package 或提前实施 G4。

- 前置确认：G0/G1/G2 已完成；G2 收口提交 1854c61539a98e8eb757070a200ca0caf8af892e 的 PR CI Run 52073511071 / Job 161013491253 success。
- G3 范围：package manifest/依赖图、TS AST import 与跨 app 依赖、browser/server 传递依赖、change-impact 与 required-job coverage、既有 Shared CI 接入。
- 实施边界：当前 root-only 单体必须作为兼容扫描模式通过；真实 apps/* / packages/* 结构、源码迁移、实际 per-app build/test/deploy 留在 G4/阶段 6/7/10。
- 测试要求：每条门禁具备合法与违规 fixtures；覆盖重复/未知 package、循环依赖、跨 app import、contracts/SDK 反向依赖、client 间接引入 server-only/DB/secret、未知 changed path 与漏选 required job。
- 失败语义：无法解析或无法归属的目标不得静默跳过；所有边界违规和 required-job 缺失 fail closed。
- 当前状态：设计基线已文档化；实现、fixture、真实仓库扫描和 CI 验证仍 PENDING。G3 未通过前 G4 保持 NOT_STARTED。


### 阶段 1 G3 实现证据（待新 SHA CI 验收）

- 新增 `scripts/lib/monorepo-boundary-policy.mjs`：package manifest/依赖方向/循环图校验、TypeScript AST import/export/dynamic import/require 提取、跨 app 与 shared-to-app 边界、browser/client 传递依赖、changed-path 影响传播、required-job coverage fail-closed 策略。
- 新增 `scripts/check-monorepo-boundaries.mjs`：从真实 workspace manifest 发现 package；在当前无 `pnpm-workspace.yaml` 的 root-only 状态显式识别单根 package；扫描真实源码；计算 PR/push changed paths；校验既有 Shared CI gate 与 job owner。
- 新增 `tests/monorepo-boundary-policy.test.mjs`：覆盖 root-only、合法 workspace graph、重复/未知依赖、非法依赖方向、循环依赖、AST import 类型、跨 app 源码引用、client 直接/传递 server-only 依赖、变更影响与 required-job 缺失。
- `package.json` 增加策略检查、覆盖率命令，并把策略测试纳入 unit suite；`.github/workflows/ci-checks.yml` 在 typecheck 前强制运行门禁。
- 首次实现 CI Run `52074988629`：文档治理/生命周期、G3 真实 root-only 扫描（235 个源码文件）、TypeScript typecheck 均成功；在 audit operation catalog 阶段失败，原因是新增的两个 scripts/ 文件未纳入维护脚本 inventory。已按只读 repository-validation 分类补登记，并在 Shared CI 增加 G3 策略 100% 行/分支/函数覆盖率门禁。
- 当前状态仍 IN_PROGRESS：修复提交的 CI 需重新证明维护脚本目录一致性、100% 目标覆盖、真实仓库扫描和完整数据库/构建质量门禁；G3 未验收前 G4 保持 NOT_STARTED。


### 阶段 1 G3 关闭证据

- 代码基线：`5268d3451c079be6dad751656121feff88166554`。
- PR Shared CI：Run `52079389564` / Job `161032280199` completed / success。
- G3 策略测试：52 tests passed；`monorepo-boundary-policy.mjs` 100.00% lines / 100.00% branches / 100.00% functions。
- 真实仓库扫描：root-only mode，根 package `carve-time-calendar`，235 个 TS/JS 源文件；required package root，required CI job `ci`。
- Package export graph 传递依赖检查通过：JS export specifier 映射 TS 源文件，browser export 入口间接导入 server-only/DB 模块会 fail closed。
- Shared CI 全部步骤 success：文档治理、静态策略、typecheck、Drizzle baseline/deploy/ACL/rollback/archive/catalog、Unit/PostgreSQL integration、audit ACL/trigger cleanup、Next.js production build。
- G3 状态 COMPLETE；G4 仍 NOT_STARTED，直到本轮收口提交 CI 通过后准入。


### 阶段 1 G4 Batch 0 — 精确 SHA CI 验收（2026-12-27）

- Commit `c2be1df702b3700ac655c99ed9e13208b8bd1fc1` 的 Push CI Run `52093153827` 与 PR Shared CI Run `52093159291` 均 completed / success；PR job `161076446608` 全部已执行步骤成功。
- CI 覆盖文档治理、50 单元矩阵、WP0 时序、G3 monorepo 边界与策略覆盖、TypeScript safety、Drizzle lifecycle/pool/baseline/deploy/ACL/rollback、历史 Prisma archive、静态 DB policy、无物理 FK/Trigger、PostgreSQL Unit/Integration、ACL/trigger cleanup 和 Next.js production build。
- 此证据只证明当前 root-only HEAD 的 CI 质量门禁通过，不表示 13 项 REVIEW_REQUIRED 已解除，也不授权 workspace skeleton、源码迁移或数据库拆分。
- 24 表与 31 路由仍需逐项 query/write/transaction/helper/HTTP assertion 映射；shell/SDK contract 的 DTO/logout 语义仍待源代码核验；logger canonical runtime owner 仍阻塞。


### 阶段 1 G4 — 31 路由直接入口与 shell 契约源代码审查（2026-12-27）

- 精确基线 `fc34ebd03b140f64249d83d6eb5093bc630a35fe` 的 PR Shared CI Run `52093930125` / Job `161078968130` completed / success，45/45 steps success；分支 HEAD 与 PR #72 head 一致，PR 保持 Open / Draft / Unmerged。
- 对 recursive Git tree 中全部31个 `app/api/**/route.ts` 逐文件提取直接本地 imports 与 HTTP methods；路径分组、服务候选和测试候选已记录于权威 G4 blueprint。此为直接入口清单，不代表事务/helper传递图或逐路由HTTP测试已验收。
- 核对24个 `pgTable` 声明、7个 schema模块；抽查 `calendar-drizzle`、`calendar-version-drizzle`、`session`、`auth-persistence`、`opaque-login-state`、`password-reset`、`account-devices`、`account-profile-audit` 的实际 schema引用。
- 源码确认 Calendar服务当前引用 SSO-owned `user`；`SiteHeader` 混合Calendar导航与SSO账户UI且依赖Next router；当前logout不检查HTTP结果即跳转；logger仅由DB client直接引用且没有获批server-runtime package。
- 13项 REVIEW_REQUIRED 保持打开；未修改代码、测试行为、数据库、migration或CI workflow；不创建workspace、不移动源码。


### 阶段 1 G4 — 测试分层核验与精确 SHA CI（2026-12-27）

- `c40f31f6f733bd11f42d44bdad48cf74deb68edb` 的 PR Shared CI Run `52094629052` / Job `161081186556` completed / success；PR #72 保持 Open / Draft / Unmerged。
- 已核验 OPAQUE HTTP 测试、OPAQUE feature-disabled Route Handler 测试，以及 Calendar、profile、auth persistence、login/logout service/DB integration 的真实测试内容和断言类别。服务层集成测试不再计作 HTTP Route Handler 覆盖；OPAQUE HTTP 测试也不被扩大解释为31条路由全部逐项覆盖。
- 31条直接入口清单和24表声明清单保持 COMPLETE；逐路由 HTTP assertion crosswalk、24表query/write/raw SQL/transaction helper graph仍 PARTIAL/PENDING。13项 REVIEW_REQUIRED不变。
- 本轮只新增证据文档，不改变运行时代码、数据库、Drizzle migration、测试行为或CI workflow；G4仍 IN_PROGRESS。


### 阶段 1 G4 — 矩阵格式门禁失败与修复（2026-12-27）

- Commit `6e69d4511d05d93d150144f33bf2f20d57b54e06` 的 PR Shared CI Run `52095296200` 失败，唯一失败步骤为 `Validate global requirement traceability matrix`；错误为阶段矩阵 G4 行缺少最后一个 Markdown 单元格分隔符，解析器因此同时报告行列数错误与 1:G4 缺失。修复仅补齐表格分隔符，不更改校验器、不降低门禁。
- 进一步核对 `.github/workflows/ci-checks.yml` 与 `scripts/run-integration-tests.mjs`：CI 会发现并启动全部 integration test files，但没有设置 `OPAQUE_HTTP_TEST_ENABLED=true`；因此 `opaque-login-http.integration.test.ts` 按自身 skip 条件跳过。当前 CI 的 HTTP Route Handler 实证来自 unit suite 中的 `opaque-login-routes.test.ts`（feature-disabled 404），不能声称 enabled OPAQUE HTTP login scenario 已在 CI 执行。
- 该 opt-in HTTP 测试仍保留为可显式运行的测试资产；是否将其纳入 Shared CI 需另行评估文件密钥 provider / CI 用户权限与运行成本，不在本次文档修复中擅改 workflow。


### 阶段 1 G4 — 31 Route Handler 与 24 表访问首轮映射（2026-12-27）

- 从非截断 Git tree 重新枚举并逐个读取全部31个 `app/api/**/route.ts`，记录每个入口的导出HTTP方法和直接服务模块；详见 G4 蓝图 §15.1。Calendar admin/festival/settings API 与 SSO account/auth API 的领域所有权已区分，当前共用session/DB的跨域依赖仍待后续阶段消除。
- 直接核验七个schema模块中的24个pgTable声明及其symbol/table名称；对选定SSO/Calendar持久化服务读取Drizzle表引用、raw SQL template使用和transaction调用点，形成首轮 table→service 关系图。它仍不是逐语句读写/列级影响图，也不是transitive transaction/helper graph。
- 测试复核：20个认证/安全/领域集成套件中的绝大多数为service/DB测试；当前CI没有启用OPAQUE opt-in HTTP场景；disabled route test只覆盖OPAQUE login start/finish。31路由逐条HTTP验收仍OPEN。
- 13项 REVIEW_REQUIRED 不变；workspace/source move/DB split仍禁止。当前只更新证据和文档。


### 阶段 1 G4 — Transaction callback helper 递归审查首轮（2026-12-27）

- 精确源码基线：`cd22301659ab4cba6313f0fdf782e7ab95124a98`。对Calendar列表/审计事务包装器、Calendar版本变更事务、SSO auth persistence、device enrollment、OPAQUE login state、recovery email/registration、password-reset consumption进行首轮callback/helper递归核验。
- Calendar `listChinaFestivalsAdminWithAudit` 与 `listPublicCustomFestivalsAdminWithAudit` 明确把事务内的 `tx` 传给下层list helper；`lockUser`、`lockAdmin`、`appendCalendarAuditEvent`、advisory transaction lock均为数据库操作。版本拒绝审计在主事务结束后通过独立事务写入。
- SSO已确认 `revokeUserAuthSessions(tx)`、device enrollment callback和相关审计metadata路径使用事务连接；OPAQUE key-provider wrap/unwrap在事务外执行；recovery email token hash在进入事务前计算。
- 保留未解析边：`completeRecoveryWithChallenge` 的注入式 `complete(tx)` 回调、password-reset可注入的revoke dependency，以及尚未遍历的transaction services。未将局部无网络调用扩大解释为全仓事务边界通过。
- 本批只追加蓝图、manifest、中央矩阵和执行台账证据；未修改runtime/schema/migration/test behavior/CI workflow。24表其余statement/column map和31路由HTTP验收继续OPEN；13项REVIEW_REQUIRED不变，workspace仍不得创建。

**下一步**：关闭注入回调的具体调用目标；继续遍历剩余事务服务及外部I/O边界；并行补齐23张表逐语句读写映射和31条Route Handler的HTTP结果断言映射。


### 阶段 1 G4 — Transaction callback 注入边界闭合与服务扩展审查（2026-12-27）

- 精确源码基线：`a4d445adc0be018e7e4368e9b712ebfe573dd19d`；PR Shared CI Run `52098745859` completed / success，Job `161094440067` 45/45 steps success。
- `completeRecoveryWithChallenge` 的已审调用位于 `tests/auth-persistence.integration.test.ts`，回调仅返回值、修改测试局部标记、模拟异常回滚或等待并发测试门闩；在本轮核验的31条生产Route Handler清单中未发现生产调用。该通用回调当前没有已识别的生产外部I/O路径；若未来引入生产调用，必须限制回调合同。
- `consumePasswordResetToken` 的生产调用来自 `POST /api/auth/reset-password`，不传入依赖覆盖；默认 `revokeUserAuthSessions(tx)` 只使用事务连接。唯一已审覆盖来自集成测试，故意抛出异常验证事务回滚。两项此前的注入依赖疑点均按“当前已审生产调用路径”关闭。
- 扩展审查 account registration/devices/profile audit、OPAQUE recovery-code consume/store、OPAQUE registration、password change、key rotation、password-reset email-control/token persistence、session creation等事务服务。已审callback以数据库读写/审计为主；proof verification、密码hash、token hash等局部计算在事务外或调用方预先完成。
- 明确SMTP边界：forgot-password Route Handler先预留token和邮件预算，随后在事务外调用 `sendPasswordResetEmail`，再以独立事务记录投递结果。明确OPAQUE login-state key-provider wrap/unwrap在事务外执行。禁止把这些provider/SMTP操作移入数据库事务。
- 本轮只追加蓝图、manifest、中央矩阵与执行台账；没有runtime/schema/migration/test behavior/CI workflow变更。事务helper全图仍PARTIAL_OPEN；23表statement/column map、31路由HTTP crosswalk、13项REVIEW_REQUIRED继续OPEN。

**下一步**：继续补齐事务服务剩余调用点与provider实现边界；同时按业务域逐表推进SQL/Drizzle statement→table→column→transaction映射，并开始逐路由HTTP断言证据表。


### 阶段 1 G4 — Calendar 五个公开 Route Handler 方法验收边界（2026-12-27）

- 精确源码基线：`c759e98e1dd25e8c23e98b28bbacaeeb64c63f73`。审阅 `app/api/festivals/route.ts`、`app/api/festivals/[id]/route.ts`、`app/api/settings/route.ts` 与 `tests/calendar-data.integration.test.ts`。
- 将 GET/POST festivals、PATCH/DELETE festivals/[id]、PATCH settings 五个方法的源代码可观察状态码、鉴权/输入校验/成功响应分支和必需 DB/audit 断言写入 G4 蓝图 §26 与 manifest `reviewAudit.calendarRouteAcceptanceAudit`。
- 确认现有 Calendar integration suite 直接调用 service/persistence functions，不调用 Route Handlers；当前没有证据证明这五个方法具备专用 HTTP integration tests。服务层的权限、事务和审计断言不得冒充 HTTP 验收。
- 该审查仅补齐验收 crosswalk，不新增或修改测试、运行时代码、schema、migration、workspace 或 CI workflow。五个方法 HTTP acceptance 仍 NOT IMPLEMENTED；其余26条 Route Handler、13项 REVIEW_REQUIRED、shell/logger阻塞保持开放。
- 当前 HEAD `c759e98e1dd25e8c23e98b28bbacaeeb64c63f73` 的 Push CI Run `52102809919` success；PR Shared CI Run `52102814396` success（79/79）。PR #72 保持 Open / Draft / Unmerged。


### 阶段 1 G4 — Calendar Admin 路由 HTTP 验收审查（2026-12-27）

- 以 `a95ded2c71817c92689e43be8f1fded657ec3dbc` 为源码基线，审阅六个 Admin Route Handler 文件，共十个方法：China Festival GET/POST/PATCH/DELETE、Holiday Rules import/PATCH/DELETE、Annual Schedules import/PATCH/DELETE。
- 各方法状态码分支、管理员身份边界、请求体大小限制、YAML schema/domain解析、响应和DB/audit验收要求已记录在 G4 蓝图 §27 与 manifest `reviewAudit.calendarAdminRouteAcceptanceAudit`。
- `calendar-data.integration.test.ts` 直接测试领域/持久化服务；`holiday-import.test.ts`测试YAML解析；`admin-api-schemas.test.ts`测试schema。没有证据表明这些测试调用上述Route Handler。
- 本轮仅新增源码审查证据，没有新增HTTP测试或更改运行时代码。五个公开Calendar方法和十个Admin方法仍未完成HTTP验收。


### 阶段 1 G4 — SSO / account Route Handler HTTP 验收审查（2026-12-27）
- 以 `29731131f7661efe710e428e9ef13705a4fbffa1` 为审计基线，覆盖 22 个 SSO/account Route Handler 文件、24 个导出 HTTP 方法；各路由直接服务边界、显式状态码字面量和现有 HTTP 测试处置记录在 G4 蓝图 §28 与 manifest `reviewAudit.ssoRouteAcceptanceAudit`。
- `opaque-login-http.integration.test.ts` 的 9 路径场景依赖显式 opt-in、隔离测试数据库及非 root file-key provider；当前 Shared CI 未设置 opt-in flag，不能计入当前 CI 覆盖。普通 CI 的 disabled route suite 只验证 OPAQUE login start/finish 两个方法在原型关闭时返回 404。
- 现有 service/DB integration、schema/parser tests 不调用 Route Handler；logout 的 HTTP/network failure 与客户端结果仍需验收。所有 SSO/account HTTP acceptance 保持 NOT IMPLEMENTED。
- 当前精确 HEAD `29731131f7661efe710e428e9ef13705a4fbffa1` 的 Push Run `52104049874` success，PR Shared CI Run `52104054604` success（Job `161111495861` 79/79 steps）。PR #72 继续 Open / Draft / Unmerged。


### 阶段 1 G4 — Drizzle schema column inventory（2026-12-27）
- 精确基线 `8eb377896aa95a41715fae08e4398c228259f0fa` 的7个schema模块声明24张表、225列；manifest `reviewAudit.schemaColumnInventory`记录表名、属性名、物理列名、builder和各源文件SHA。
- manifest `reviewAudit.serviceFieldUsageAudit`记录核心身份/session/device、OPAQUE、password reset、key rotation、rate limit、Calendar persistence/version/audit服务的正向字段引用证据。
- 字段引用扫描为PARTIAL：raw SQL、tagged SQL、whole-row `select()`、spread/computed access、脚本及测试断言尚未形成完整列级读写闭包；不得将未观察字段标记为unused。
- SSO 19表与Calendar 5表所有权维持不变；本批只增加审计清单/文档，不改schema、migration、runtime、tests、CI或workspace。


### 阶段 1 G4 — Raw SQL / tagged SQL / whole-row projection 首轮追踪（2026-12-27）

- 最新精确 HEAD `a1f9c0195148b2420ea6aea5b17900f2b97491cb` 的 Push CI Run `52105664833` 与 PR Shared CI Run `52105669354` 均 completed / success；PR Shared Job `161116715060` 的79个步骤全部成功。PR #72 保持 Open / Draft / Unmerged。
- 在此前20个服务文件和5个数据库/维护脚本中，识别 tagged SQL / execute、PostgreSQL row lock / clock / conditional update、Calendar advisory lock与whole-row `select()` / `returning()`。完整来源SHA与证据见G4蓝图§30和manifest `reviewAudit.rawSqlWholeRowAudit`。
- Calendar多条查询的全行读取覆盖其表的全部声明列；Calendar未投影 `returning()` 同样形成完整返回读集；维护脚本对 OpaqueServerKeyVersion 存在全行锁定读取。25文件范围内未发现字面量 `SELECT *`，不构成全仓不存在的证明。
- 本轮为有界源模式审查，不是完整SQL AST、列级CRUD闭包或unused-column判定；其余源文件、caller/test assertions和动态SQL仍OPEN。仅更新既有G4证据文档/manifest/矩阵/台账，无runtime/schema/migration/test/workspace/CI workflow变化。
- WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10全部G0–G4 NOT_STARTED。下一步扩展全仓SQL/投影扫描并连接调用者、HTTP与数据库断言；13项REVIEW_REQUIRED及logger owner blocker保持不变。


### 阶段 1 G4 — OPAQUE 恢复完成跨表 SQL 与路由入口补充审查（2026-12-27）

- 最新基线 `67749df9f24e96f0255eb8285d7e605d43b2763b` 的 Push CI Run `52106324985` 与 PR Shared CI Run `52106329516` 均 success；Shared CI 79/79 steps通过。PR #72保持Open / Draft / Unmerged。
- §31及manifest `reviewAudit.routeAndRecoveryRawSqlFollowup` 记录 `completeOpaqueAccountRecovery` 的跨表锁定顺序、凭据替换、旧授权状态撤销、审计写入，以及专用集成测试对并发单次成功、逻辑引用失败关闭和数据库后置状态的断言。
- 明确区分生产服务窄投影 `RETURNING id/userId` 与测试中的全行 `select()`；测试读集包含所选表全部列，但不能据此声称生产服务全行读取。
- `POST /api/auth/reset-password` 先读取 token id/userId，再在密码哈希后调用消费服务；需要进一步连接事务内锁定/条件消费与并发测试。31个Route Handler / 39个方法HTTP acceptance仍OPEN。
- 无运行时代码、schema、migration、测试行为、workspace或CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED。


### 阶段 1 G4 — Rate-limit 与 opt-in HTTP 覆盖范围精确复核（2026-12-27）

- 以精确 HEAD `eae0f007e1d28dc6ee5ade6b5cec01799c84aa3d` 为基线，新增 G4 蓝图 §39.4 / §40 与 manifest `reviewAudit.ssoPersistenceFollowup.optInHttpSuite`、`rateLimitAudit`。
- 明确 opt-in HTTP suite 只列出九条实际路径；Shared CI 未设置 `OPAQUE_HTTP_TEST_ENABLED`，所以本轮 Shared CI success 不代表该 suite 执行。普通 feature-disabled route tests 只验证 OPAQUE login start/finish 两条路径的404；邮件恢复、设备和 avatar 路由不在该九路径 suite 内。
- `auth-rate-limit.ts` 使用归一化 scope/identifier 的 SHA-256 bucket key、PostgreSQL 原子 UPSERT、顺序消费多 bucket、429 Retry-After/no-store 与异步 best-effort cleanup。现有 `client-ip.test.ts` 已覆盖可信代理配置、unknown fallback、IPv6 与无效/列表头拒绝；缺口是独立 PostgreSQL rate-limit 并发/窗口/部分消费/时钟边界/清理测试，而不是 client-IP helper 无测试。
- 精确 SHA CI：Push Run `52115151385` success；PR Shared CI Run `52115157073` success，Job `161146944430` all steps success。该结果不升级 opt-in HTTP 或31路由验收状态。
- 只更新既有 G4 蓝图、manifest、中央矩阵和执行台账；无 runtime/schema/migration/test behavior/workspace/CI workflow 变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项 REVIEW_REQUIRED 与 logger owner blocker不变。


### 阶段 1 G4 — Calendar 用户 API 五个 HTTP 方法证据交叉审查（2026-12-27）

- 精确基线 `72c876a9471ad213fb80e0259b919da999e3a1c2` 的 PR Shared CI Run `52128064316` / Job `161188154188` completed / success；所有79个 job steps均成功。PR #72保持 Open / Draft / Unmerged。
- G4蓝图新增§42；manifest新增/更新 `reviewAudit.calendarRouteAcceptanceAudit.handlerServiceTestCrosswalk`。覆盖 `GET/POST /api/festivals`、`PATCH/DELETE /api/festivals/[id]`、`PATCH /api/settings` 五个方法，记录源文件blob SHA、实际服务、HTTP状态/输入顺序和命名测试证据。
- 现有Calendar PostgreSQL集成测试提供角色复核、公开/用户可见性、所有权、settings默认/保留、逻辑用户引用、事务内审计及选定失败回滚证据；没有直接调用这三个Route Handler文件的HTTP测试。五个方法均保持HTTP_ACCEPTANCE_OPEN。
- 与§41合计已完成Calendar 15个方法的source→service→named-test交叉表；不是HTTP验收。31路由总矩阵、SSO HTTP验收、24表/225列访问图、事务helper递归图、13项REVIEW_REQUIRED及logger owner仍OPEN。
- 本批仅更新既有G4蓝图、资产清单、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED。


### 阶段 1 G4 — SSO 账户、设备、认证与恢复路由交叉审查（2026-12-27）

- 精确基线 `b875cf0ab748f5cd5ce57e805bbac8d2228e46bf` 的 PR Shared CI Run `52128885452` / Job `161190787115` completed / success，79/79步骤通过；PR #72仍Open / Draft / Unmerged。
- G4蓝图新增§43，资产清单新增 `reviewAudit.ssoRouteAcceptanceAudit`，记录18个SSO方法、源blob SHA、服务入口、命名service/DB测试证据和HTTP验收缺口。
- 覆盖account recovery codes/password/devices、device enrollment、legacy login/register/logout、OPAQUE registration/recovery registration、recovery start/confirm/verify、forgot/reset password。
- 现有测试提供服务/数据库层证据；本轮未找到直接调用这18个Route Handler的完整HTTP测试套件。全部18个方法保持HTTP_ACCEPTANCE_OPEN。§39既有审查与本轮存在部分重叠，不重复计为验收。
- logout client仍未检查response.ok/body；网络失败没有明确状态。OPAQUE recovery registration完成后还需通过真实HTTP验收确认旧会话撤销、无新会话创建。
- 仅更新既有G4蓝图、资产清单、中央矩阵、执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10全部G0–G4 NOT_STARTED。


### 阶段 1 G4 — SSO auth-persistence 八表 statement / transaction / test crosswalk（2026-12-28）

- 精确审计基线 `945d27be5e08dad06ec4617d79af8f6b2c5874b2`：PR Shared CI Run `52131219211` / Job `161198301449` success，79/79 steps；Push Run `52131213923` success。PR #72 保持 Open / Draft / Unmerged。
- 新增蓝图 §44 与 manifest `reviewAudit.authPersistenceStatementMap`：复核 `lib/security/auth-persistence.ts` 四个函数及对应 schema/test source，记录38个 operation sites、8张表的读/过滤/锁定/写入列、PostgreSQL时钟谓词、锁顺序、审计插入和命名集成测试。
- 已连接的数据库证据包括恢复挑战单次消费/过期/并发、设备撤销的跨所有者悬空引用清理与审计失败整体回滚、用户级撤权与会话创建串行化、单会话logout只撤销该会话授权产物。集成测试全行读取仅作为测试后置断言，不计为生产查询投影。
- 此项只关闭 `auth-persistence.ts` 四个函数的定向 statement map；不表示24表/225列全仓CRUD、所有Route Handler HTTP验收或事务helper传递图完成。未修改runtime/schema/migration/test behavior/workspace/CI workflow。
- 下一步映射 `device-enrollment.ts` 与 `session.ts`，重点比较共享 AuthSession/AuthDevice/DeviceEnrollmentChallenge 的锁顺序和测试断言；13项 REVIEW_REQUIRED 与 logger owner blocker不变。


### 阶段 1 G4 — Device Enrollment 与 Session 30 个数据库语句点交叉映射（2026-12-28）

- 精确基线 `be273cb60fb6119a43abe4794d537b5a74223dfe` 的 PR Shared CI Run `52134882961` / Job `161210005539` success；Push Run `52134876223` success。PR #72 仍 Open / Draft / Unmerged。
- 新增蓝图 §45 和 manifest `reviewAudit.deviceEnrollmentAndSessionStatementMap`：复核 `device-enrollment.ts`、`session.ts)、六组命名集成/单元测试、两个设备登记Route Handler、legacy/OPAQUE login和logout调用方。
- 共映射30个数据库查询/语句点：设备登记18个、Session 12个。设备登记锁顺序 User→UserCredential→AuthSession→DeviceEnrollmentChallenge；P-256 proof在事务外验证，入事务后重新检查挑战、凭据版本、Session绑定和过期状态。设备创建、挑战消费、Session绑定和DEVICE_ENROLLED审计同事务。
- Legacy/OPAQUE Session创建均以User行锁串行化，Session与LOGIN_SUCCESS审计同事务；cookie写入发生在DB提交后。已关联并发登出/设备登记、挑战重放、跨用户/Session证明移植、审计失败整体回滚、credential version竞争等命名测试。
- 新增审计待决项：过期或credential version失效时，`getCurrentAuthSessionContext`委托Session撤销但未显式指定LOGOUT事件；需按平台审计操作目录确定是否需要专用自动撤销事件，不在本轮擅自修改。
- 两个设备登记Route Handler没有识别到直接HTTP测试；HTTP状态码、响应体、Cache-Control/Pragma、数据库前后状态及审计失败行为继续OPEN。本批仅更新既有G4蓝图、manifest、中央矩阵、执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。
- 下一步：对齐自动Session清理的审计事件语义；继续剩余SSO持久化与Calendar SQL/Drizzle语句映射；不创建workspace、不迁移源码、不拆分数据库。


### 阶段 1 G4 — Account Registration / Password Change / OPAQUE Registration 交叉审查（2026-12-28）

- 精确基线 `cd0a909d080aac87e509f25611a4d5be8ed42b31` 的 PR Shared CI Run `52135771238` / Job `161212882943` success，45/45步骤；Push Run `52135765517` success。PR #72保持Open / Draft / Unmerged。
- 新增蓝图 §46 和manifest `reviewAudit.registrationPasswordOpaqueRegistrationMap`，覆盖 `account-registration.ts`、`password-change.ts`、`opaque-registration.ts` 及其四个Route Handler操作、schema、命名PostgreSQL测试和审计目录状态。
- 发现重要跨域依赖：资产清单把 `account-registration.ts` 暂定归SSO，但当前事务还写入Calendar-owned `CalendarSettings`。此耦合必须在阶段6/7分库时确定Calendar侧幂等初始化/编排或默认值方案；阶段1 G4不提前改写事务。
- 密码修改事务锁User→UserCredential，更新hash/credentialVersion，删除reset token，撤销用户级Session与关联安全状态，并同事务写PASSWORD_CHANGED审计。测试验证审计失败回滚；路由在提交后清理旧cookie并签发新Session，仍需真实HTTP验收。
- OPAQUE原型注册start/finish均先锁User；测试覆盖owner绑定、单次消费、并发替换、过期、密码快照/credential-version冲突。当前没有专门audit INSERT失败回滚或Route Handler HTTP suite证据。
- 四个相关Catalog entry均有生产operationKey绑定，但outcomeCoverageStatus仍pending。密码修改目录列有PASSWORD_CHANGED/LOGOUT/LOGIN_SUCCESS，当前服务先执行user-wide revoke再调用destroyAuthSession，需核实是否预期单独产生LOGOUT；本轮不改事件语义。
- 本批只更新既有G4蓝图、manifest、中央矩阵、执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。
- 下一步：继续剩余SSO persistence service / Calendar SQL映射，并把注册、密码修改、OPAQUE注册及设备登记纳入统一HTTP验收清单；分库所有权问题留待阶段6/7。



### 阶段 1 G4 — SSO 账户审计、登录失败遥测与 OPAQUE 恢复码生命周期交叉审查（2026-12-28）

- 精确基线 `15be84cbcf1dcf91a55ff0361f7df9e6a7e3058a`；新增G4蓝图§54与manifest `reviewAudit.ssoRecoveryCodeAndTelemetryCrosswalk`，记录账户页审计、登录失败审计、恢复注册挑战、恢复码消费/签发、直接Route Handler及命名PostgreSQL测试源blob SHA。
- `recordAccountPageAccess`锁定User并在同一事务写ACCOUNT_PAGE_ACCESSED；测试覆盖session/device绑定、metadata、用户不存在和审计写入失败关闭。相反，`recordLoginFailure`会捕获LOGIN_FAILURE审计持久化失败并返回null，以维持通用认证响应；未识别到专门的失败注入测试。这是需要阶段2/8明确分类的best-effort telemetry例外，不能推广到其他审计事件。
- 恢复注册挑战按User→UserCredential→Recovery→Challenge重新验证并锁定；旧待处理挑战消费、新五分钟挑战与审计同事务。命名测试覆盖owner/version绑定、过期/状态拒绝、替换和并发唯一待处理挑战。
- 恢复码消费按User→UserCredential→Recovery→Code锁定，使用PostgreSQL时钟和条件更新完成单次消费、恢复状态推进及审计；签发/轮换仅保存十个code digest，fresh proof与code set更新和审计共享事务。测试覆盖INITIAL/ROTATE、digest-only、失败证明、并发single-winner及审计失败回滚。
- 发现直接Route Handler在签发事务回调内执行OPAQUE finishLogin，意味着User/Credential锁覆盖密码学证明处理；未发现外部HTTP调用证据，但需阶段2/8测量事务锁持有时间，不能在未证明等价重放防护前拆开one-time proof与签发原子性。
- `POST /api/account/opaque-recovery-codes`仅出现在opt-in多路由HTTP suite；Shared CI未启用该suite，因此真实HTTP验收仍OPEN。未提升审计目录outcome coverage，也未关闭31路由HTTP矩阵。
- 本批只更新既有G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED和logger owner blocker不变。


### 阶段 1 G4 — 审计证据纠正与 OPAQUE 恢复完成逻辑引用/锁顺序复核（2026-12-28）

- 对§54.1进行证据纠正：上一轮文件名扫描遗漏 `tests/login-failure-audit.integration.test.ts`。直接读取确认其包含两个PostgreSQL集成测试：正常LOGIN_FAILURE metadata隐私断言，以及注入AuthAuditEvent INSERT失败后helper返回null且无事件行。故“缺少失败路径测试”结论撤销；best-effort策略是否符合平台审计完整性规范仍需阶段2/8治理分类。
- 新增G4蓝图§55与manifest `reviewAudit.opaqueRecoveryCompletionLogicalReferenceFollowup`。恢复完成流程在应用层验证challenge→recovery的owner一致性，无物理FK；测试显式构造跨用户引用、dangling recovery和missing credential并验证拒绝且不改变凭据/恢复状态。
- 恢复完成在同一事务中执行credential version CAS、恢复状态完成、其他恢复artifact撤销、密码重置token删除、session/device/channel/challenge撤销及审计写入。测试覆盖并发single-use、session revoke/audit故障时全事务回滚。
- 已有PostgreSQL锁顺序回归测试：人为持有AuthDevice行锁，恢复完成等待该锁时验证AuthSession尚未被锁定，证明该场景下device→session顺序；不夸大为全系统无死锁证明。
- 恢复码消费测试覆盖wrong owner、replay、并发single-winner、过期/状态拒绝及审计失败时code消费和factor transition同时回滚。
- 该批是逻辑引用和锁序列的局部证据，不关闭全24表逻辑引用/225列CRUD图，也不替代Recovery routes直接HTTP验收。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


### 阶段 1 G4 — SSO 认证持久化与 OPAQUE 登录执行边界补充审查（2026-12-28）

- 精确审查基线 `8ecf3dd0c22fee5d61f2c7ead0776f056f31a965`；上一提交 PR Shared CI Run `52142477770` / Job `161234406795` success，45/45步骤全部成功；PR #72保持Open / Draft / Unmerged，branch HEAD与PR head一致。
- 新增G4蓝图§56和manifest `reviewAudit.ssoAuthPersistenceAndOpaqueLoginExecutionBoundary`，复核 `auth-persistence.ts`、`login-audit.ts`、`opaque-login.ts`、`opaque-login-state.ts`、`auth-key-rotation.ts` 五个文件及源blob SHA。
- 设备撤销锁Device后按ID顺序锁Session、EnrollmentChallenge、SecureChannel、RecoveryChallenge，并同事务写DEVICE_REVOKED；用户级撤销以User为串行化点并撤销所有相关artifact；单Session撤销只有调用方显式指定LOGOUT才写LOGOUT审计。自动过期/credential-version撤销的审计事件语义留待Stage2/8分类。
- OPAQUE登录先消费一次性状态，再完成协议验证和credential-version检查，最后创建应用Session；协议sessionKey不是应用Session token。状态签发的DEK wrap/encryption发生在事务外，DB事务内重验User/Credential并写入密文状态及审计。状态消费在传入executor上claim后执行key unwrap/decrypt；若executor为外层事务，密码学处理也处于该事务作用域，真实生产调用路径和持续时间仍待核实。
- KEK rotation入口只创建受锁保护的PREPARING意图，不具备完整quiescence/reference scan/rewrap/reconcile/retirement执行器；继续禁止执行轮换或手工删除旧KEK。
- 本批只更新既有G4蓝图、资产清单、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化，未运行本地数据库或密钥操作。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED和logger owner blocker仍OPEN。31路由HTTP验收、24表/225列完整CRUD图和事务helper传递图继续OPEN。


### Stage 1 G4 — OPAQUE login production caller and database executor boundary (2026-12-28)

- On commit 17a22b382c84d0376e5fc08c268256210842bf2a, directly traced both production Route Handlers. POST /api/auth/opaque/login/finish supplies the shared drizzleDb Database instance to consumeOpaqueLoginState, not a DatabaseTransaction.
- The one-time conditional UPDATE, subsequent SELECT, PostgreSQL clock read, KEK unwrap and AES-GCM decrypt therefore run through the Database instance without an enclosing transaction. The claim UPDATE commits independently before unwrap/decrypt. The conditional transaction-scope concern in §56.2 does not apply to this production caller; no runtime timing measurement was made.
- completeOpaqueLogin claims/decrypts state and validates the credential-version snapshot, then performs OPAQUE protocol finish, then creates the application Session. Protocol finish is outside a database transaction. createOpaqueAuthSession subsequently opens a separate transaction to lock User, revalidate the OPAQUE credential, insert AuthSession and LOGIN_SUCCESS audit atomically; the HttpOnly cookie is written after commit.
- The start route also passes the Database instance to persistOpaqueLoginState; DEK wrap/encryption precedes its internal transaction, which revalidates User/Credential and writes encrypted state plus challenge-issued audit.
- This resolves the production executor boundary only. Enabled OPAQUE start/finish HTTP status/body/no-store/cookie/DB outcome acceptance remains OPEN. Preserve one-time claim-before-finish anti-replay semantics and session/audit atomicity.


### Stage 1 G4 — Drizzle schema and drizzle-zod persistence-validator boundary review (2026-12-28)

- 新增蓝图§58与manifest `reviewAudit.drizzleZodPersistenceValidatorBoundary`，审查7个Drizzle表模块、24张表、10个enum、72个drizzle-zod select/insert/update schema及其测试。
- 明确drizzle-zod schemas是trusted server-side persistence validators，不是HTTP DTO；route handlers继续使用strict、purpose-specific Zod contracts。服务端身份/owner/lifecycle/credential/token/audit字段在insert/update schemas中被omit；测试只对User、CalendarSettings、CustomFestival、PasswordResetToken、AuthAuditEvent做代表性断言。
- 当前测试验证24×3导出数量和少量代表性行为，尚未逐表证明字段allowlist、严格性、跨字段不变量或业务语义；validator生产import/call-site图未审查。不能将schema导出完整等同于验证覆盖完整。
- 本轮为源码证据，不是fresh PostgreSQL catalog parity；24表/225列完整CRUD图、catalog manifest、31路由HTTP验收仍OPEN。无runtime/schema/migration/test behavior/CI/workspace/数据库/密钥/部署变更。
- WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker保持OPEN。


### Stage 1 G4 — Drizzle-zod production call-site audit (2026-12-28)

- 在完整、未截断的475 tracked-blob Git tree（commit `a48198a984e0a274b0f39ad82dca8d7ccd7a4ce3`）上，逐项检查31个 `app/api/**/route.ts` 与71个 `lib/**/*.ts(x)` 源文件的 drizzle-zod validator import/reference。
- 审查范围内没有 Route Handler 或 `lib/` 生产源文件导入/引用 `lib/db/schema/validators.ts` 或其72个生成schema。已检查的测试源码中，唯一确认的importer是 `tests/drizzle-zod-schema.test.ts`；package.json将该测试纳入 `test:unit`，声明依赖 `drizzle-zod@0.8.3`。
- 结论：当前72个schema是独立定义并由测试消费的持久化validator模块；没有证据证明它们已参与生产读写路径。不得称其为全局生产验证层，也不得机械接入HTTP body或通用DB写入。生产HTTP DTO与服务层校验继续独立审查。
- 负向调用点结论仅限上述31个Route Handler、71个lib TS/TSX文件及已检查测试清单，不是对computed/dynamic loading或非TS入口的全仓语义证明。新增蓝图§59和manifest `reviewAudit.drizzleZodProductionCallSiteAudit`。
- 无代码/runtime/schema/migration/test behavior/CI/workspace/数据库/密钥/部署变更。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED及logger owner blocker仍OPEN。


### Stage 1 G4 — 24-table / 225-column inventory-to-property-scan reconciliation (2026-12-28)

- 将既有schema declaration inventory与20个service文件的正向property-reference scan进行机械比对：24表/225列中，71列没有在该有限scan的对应表字段观察中出现；仅AuthRateLimit、OpaqueLoginState、PasswordResetEmailControl三表全部字段均有property observation。其余21表至少有一个未观察字段。
- 这只是scan覆盖信号，不是unused/orphaned/可删除字段结论。未观察字段可能通过DB defaults/generated timestamps、tagged/raw SQL、whole-row select()/returning()、扫描范围外caller/helper或维护/测试路径被使用。Calendar的ChinaFestival、StatutoryRuleSet、AnnualHolidaySchedule已有whole-row caller证据；SecureChannel当前只映射部分撤销字段，其余生命周期/流量字段仍需定位owner与caller。
- 新增manifest `reviewAudit.schemaUsageGapTriage`，保存24表逐表列数、观察数和未观察列名。下一步必须结合schema约束、SQL读写过滤/锁、whole-row caller、route/service/maintenance及测试DB前后断言、数据owner逐列分类。禁止仅凭负向grep判定字段未使用或修改投影/schema。
- 仅证据 reconciliation；无代码/runtime/schema/migration/test behavior/CI/workspace/数据库/密钥/部署变更。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED及logger owner blocker保持OPEN。


### 阶段 1 G4 — SecureChannel 字段生命周期证据补充（§61）

- 审查 `SecureChannel` 17列声明、`auth-persistence.ts` 的设备/用户/会话撤销语句及对应PostgreSQL集成测试。生产撤销路径按ID顺序锁定行，按owner/session/device与ACTIVE/ROTATION_REQUIRED、revokedAt为空过滤，实际只更新status与revokedAt。
- 集成测试构造包含keyVersion、wrappedTrafficKeys、nonce前缀和expiresAt的记录，并验证撤销范围/状态/回滚；这证明测试夹具与撤销路径，不证明生产加密通道生命周期已实现。
- key创建与wrap、nonce分配/重放语义、policyVersion协商、request/byte计数、lastActivityAt、expiry清理和key rotation/re-wrap的生产owner/caller仍未定位。此为证据问题，不是已确认缺失功能或unused字段。不得删列或修改schema。
- 新增蓝图§61及manifest `reviewAudit.secureChannelLifecycleAudit`。维持G4 PARTIAL_OPEN；继续完整生产调用链、24表/225列CRUD图、catalog parity、事务helper图和HTTP验收。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10 G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


### 阶段 1 G4 — Calendar 版本历史表字段生命周期补充（§62）

- 完成 `AnnualHolidaySchedule` 与 `StatutoryRuleSet` 各13列的生产写入、版本激活/停用/删除、日历读取、管理历史映射及现有PostgreSQL集成测试交叉审查。导入均在事务内完成管理员重检、advisory lock、版本状态转换与审计；拒绝/不存在结果在独立事务写失败审计。
- 年度安排按country/year串行化；法定规则按country串行化并维护effective date timeline。Calendar读路径读取CN历史记录后按有效状态/日期过滤并验证schema，管理历史读取sourceYaml。createdAt由数据库默认并用于排序/导入时间展示。
- 两表importedById在导入时写入认证管理员ID，但本轮未定位历史读取投影对该字段的消费；其逻辑引用用途/保留要求仍需确认，不据此删除。
- 现有测试证明并发导入/激活、国家范围、管理员服务层重检、失败审计和审计事实；不是Route Handler HTTP验收。完整24表/225列、catalog parity、HTTP逐路由验收、历史数据规模性能基线仍OPEN。
- 新增蓝图§62与manifest `reviewAudit.calendarVersionHistoryLifecycleAudit`；无运行时代码、schema、migration、测试行为或CI变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10 NOT_STARTED；13项REVIEW_REQUIRED及logger owner blocker不变。


### Stage 1 G4 — OPAQUE recovery and recovery-registration challenge lifecycle review (2026-12-28)

- 新增蓝图§63与manifest `reviewAudit.opaqueAccountRecoveryLifecycleAudit`。审查 `OpaqueAccountRecovery`（12列）、`OpaqueRecoveryRegistrationChallenge`（7列）、相邻邮件token/恢复码持久化、生产服务、五个恢复HTTP入口及命名PostgreSQL集成测试。
- 已定位邮件确认、恢复码消费、恢复注册挑战签发和最终凭据替换的生产状态转换。主要锁序为User → UserCredential → Recovery → Token/Code/Challenge；最终完成还按确定顺序锁定授权撤销对象。完成事务原子更新凭据版本、消费挑战与恢复材料、撤销旧会话/设备/安全通道等，并写审计；不创建新Session。
- 恢复注册start先提交挑战和STARTED审计，再在事务外调用OPAQUE server生成registrationResponse。事务外执行密码学工作符合边界要求，但若响应生成/传输失败，挑战与STARTED审计仍已持久化；事件语义应明确为challenge issuance，而不是客户端已收到响应。此项作为待确认语义与失败清理/重试证据，不定性为已确认缺陷。
- 现有集成测试覆盖单次消费、过期/版本失效、并发确认/并发start、challenge替换、跨owner逻辑引用、并发完成单赢家、锁序及审计失败回滚。未定位五个恢复Route Handler的直接HTTP验收套件；HTTP状态/响应/no-store/rate-limit/网络失败和response delivery语义仍OPEN。
- 本轮仅源码审查并更新既有四份治理文件；无运行时代码、schema、migration、测试行为、CI、workspace、数据库、密钥或部署变更。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED及logger owner blocker保持OPEN。


### Stage 1 G4 — AuthSession 9-column lifecycle crosswalk (§69)

- 在精确源码基线 `0dd5ebc745b31bec97ebf271f8f35d0e67eaadca` 审查 AuthSession 9列：legacy/OPAQUE登录写入、tokenHash读取/登出、当前会话解析、credentialVersion校验、设备绑定、单会话/用户级/设备级撤销与恢复流程。
- 确认User行锁串行化凭据变更与session创建；AuthSession + LOGIN_SUCCESS审计原子写入；登出/撤销按PostgreSQL clock写revokedAt，并清理会话绑定的challenge/channel；设备撤销覆盖绑定设备的session，包括历史owner metadata不完整记录。
- deviceId/deviceOwnerId保留legacy nullable语义；schema check与恢复谓词约束owner一致性。createdAt由DB默认。tokenHash仅保存随机cookie token的SHA-256摘要。未证明session清单、归档、过期清扫/保留路径，继续PENDING。
- 命名测试：auth-session-version、opaque-auth-session、auth-persistence、device enrollment/revocation、OPAQUE recovery completion integration suites；覆盖版本失效、legacy version 0、expiry、并发锁序、审计回滚、撤销隔离与owner约束。测试需AUTH_PERSISTENCE_TEST_DATABASE_URL；本轮未执行。
- 新增蓝图§69及manifest `reviewAudit.authSessionLifecycleCrosswalk`。Catalog仍39/39 implementation、39/39 operation key persisted、39/39 outcome coverage PENDING；不启动31 Route Handler HTTP acceptance。无runtime/schema/migration/test behavior/CI/workspace/DB/key/deployment变更。


### Stage 1 G4 — RecoveryChallenge 10-column consume/revocation crosswalk (§70)

- 审查 `RecoveryChallenge` schema、`auth-persistence.ts` 生产消费路径和 `auth-persistence.integration.test.ts` 命名集成测试。完成路径按User→UserCredential→device→session→challenge锁序，校验owner/device/session/credentialVersion，并以PostgreSQL clock条件更新将PENDING一次性置为CONSUMED；回调与消费同事务，失败回滚。
- 单会话登出、用户级凭据撤销、设备撤销会按稳定ID顺序锁定pending challenge并置为REVOKED。测试覆盖并发单赢家、challenge/session锁等待过期、会话隔离、跨owner悬空引用清理及回调失败回滚。
- 生产challenge签发/INSERT owner在有限源码审查中未定位；createdAt生产写入、清理/保留/过期清扫策略仍PENDING。不能据此判unused：已有生产完成与撤销读写路径。Drizzle schema未声明consumedAt/status等价CHECK；测试断言不能替代数据库约束证据。
- 新增蓝图§70和manifest `reviewAudit.recoveryChallengeLifecycleCrosswalk`。测试依赖AUTH_PERSISTENCE_TEST_DATABASE_URL，本轮未执行。Catalog outcome仍39/39 PENDING；未启动Route Handler HTTP acceptance，无runtime/schema/migration/test behavior/CI/workspace/DB/key/deployment变更。


### Stage 1 G4 — CalendarSettings / CustomFestival / ChinaFestival 34-column evidence crosswalk (§75)

- 在精确基线 `fc214b6627be9680c5f2ec2ebcaf230e1d286530` 审查三张 Calendar 表共34列及生产调用方、Drizzle statements、事务/helper、命名测试。新增蓝图§75与既有 manifest `reviewAudit.calendarSettingsCustomFestivalChinaFestivalCrosswalk`。
- CalendarSettings：核验注册初始化、settings read 的非持久化默认值、User行锁、唯一userId upsert、偏好字段whole-row读取，以及读取/保存审计同事务。createdAt走DB default，updatedAt由生产路径显式写应用Date。
- CustomFestival：核验role锁定后scope派生、个人/公开可见性、owner/scope检查、patch合并后strict schema验证、日期区间约束、分页count/list与CRUD审计原子性。ChinaFestival：核验CN域限制、admin重检、dateRule与schema version、active状态、分页搜索及CRUD审计。
- 命名测试来自calendar-data.integration.test.ts（26 cases）及calendar.test.ts；覆盖settings默认/持久化、角色晋升降级、所有权、CN范围、日期规则版本/格式、空结果审计和审计失败回滚。测试依赖AUTH_PERSISTENCE_TEST_DATABASE_URL；本轮只审查源码与断言，未连接本地PostgreSQL或运行测试。
- 关联settings/custom festival/ChinaFestival operation families仍属于39 entries / 31 route paths；39/39 implementation与operation-key persistence verified，39/39 outcome coverage仍PENDING。不得将service/DB测试升级为HTTP验收。
- 无runtime/schema/migration/test behavior/CI/workspace/DB/key/deployment变更；无字段判定unused。GOV-DB-006仍唯一ACTIVE；31 Route Handler HTTP acceptance未启动。

### 十阶段 × G0–G4 当前追踪快照（2026-12-28）

| 阶段 | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO architecture | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 Identity / authz / audit / multitenancy | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL no physical FKs | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 Logical references / app-layer integrity | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM authority | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO separation | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar app | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP multitenant authorization | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 9 Admin governance | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 Integration / security acceptance / deploy | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |

WP0 remains CLOSED. GOV-DB-006 is the sole ACTIVE item. No parallel tracker or new work item is created.


### Stage 1 G4 — Calendar version-history tables: complete 26-column field/caller/transaction/test crosswalk (§76)

- 在精确基线 `4576d1e1d5728a61bccbe6fd820c7b79c685184a` 完成StatutoryRuleSet与AnnualHolidaySchedule各13列，共26列的生产字段写入/读取、约束、调用方、事务、维护和测试证据；新增蓝图§76及manifest `reviewAudit.calendarVersionHistoryFieldCallerTransactionTestCrosswalk`。
- 两张表均由 `calendar-version-drizzle.ts` 承担导入、启停、删除。每个domain mutation锁User并重检持久化ADMIN；年度安排使用country/year advisory transaction lock，法定规则使用country lock；成功审计与变更同事务，拒绝/并发目标结果在后续事务追加失败审计，失败审计不可写时fail closed。
- `holiday-data.ts:getHolidayDataForYear` 读取CN规则与年度安排，按active/effective date/year筛选并重验持久化JSON/schema version；管理历史读取全行并由history DTO显式展示sourceYaml。两表importedById写入管理员逻辑引用，但本次bounded caller graph未找到生产消费方，保持PENDING，不判unused。
- 测试证据包括并发导入/启用、CN域边界、角色重检、拒绝审计、审计失败、YAML重复键/未知字段/日期区间/规则语义验证、history JSON重验。仅审查源码与断言；未连接本地PostgreSQL或运行测试。
- 六个Calendar admin handler / 十个HTTP方法仍没有专用HTTP调用验收；服务/数据库测试不替代HTTP状态码、响应体、headers、认证、请求大小和catch分支验收。Catalog仍39 entries/31 routes，implementation与key persistence 39/39 verified，outcome 39/39 PENDING。
- 与§75及既有§62合并，Calendar五张业务表共60列的bounded field/caller evidence已覆盖；平台级24表/225列GOV-DB-006仍OPEN。无runtime/schema/migration/test behavior/CI/workspace/DB/key/deployment变更；无字段判定unused。

### 十阶段 × G0–G4 当前追踪快照（2026-12-28）

| 阶段 | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO architecture | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 Identity / authz / audit / multitenancy | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL no physical FKs | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 Logical references / app-layer integrity | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM authority | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO separation | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar app | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP multitenant authorization | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 9 Admin governance | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 Integration / security acceptance / deploy | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |

WP0 CLOSED；GOV-API-001为唯一ACTIVE；31/39方法已有默认PR Shared CI HTTP suite执行证据，8/39无suite，0/39完整接受；HTTP failure-injection/catch/rollback/fail-closed分支仍PENDING。


### GOV-DB-006 — §79 冷 Provider 事务内文件系统边界：调用顺序与处置门槛（2026-12-28）

- 在精确源码基线 `2fbf83c11f9459c5884d18d6abdd28a49b1f3030` 复核 §78 的冷 Provider 发现。恢复码路由先完成 credential lookup，再进入 `replaceOpaqueRecoveryCodeSet`；后者打开 PostgreSQL transaction 后才调用 `consumeFreshAuthorization(tx)`。
- 生产回调先通过 `consumeOpaqueLoginState(tx)` 消费/读取一次性状态并调用 `getKeyProvider()` 解包 DEK，随后 `withOpaqueServer()` 再次访问 Provider 加载 OPAQUE server setup。Provider factory 的 module-scoped promise 仅在当前进程缓存；进程重启后冷缓存可令 `FileKeyProvider.create` 的 realpath/lstat/open/stat/read/close 在事务内发生。
- 现有恢复码 HTTP 集成测试覆盖签发、轮换、重放、持久化 hash 与审计/DB 结果，但未覆盖 fresh-process + empty-provider-cache 的事务/文件系统调用顺序。直接将 DB executor 传给 state consumer 的测试不等价于本路由的 transaction-passed callback。
- 处置仍 UNDECIDED / PENDING；本工作包不修改 runtime、transaction、schema、migration 或测试行为。关闭前须明确是否允许 key-file filesystem I/O 位于 PostgreSQL transaction 内；如不允许，须在保留一次性证明、credentialVersion、原子替换、重放拒绝及审计回滚语义的前提下，将 provider/key access 移至事务前，并以冷进程集成测试证明。
- 十阶段 × G0–G4 矩阵：Stage 1 G0–G3 COMPLETE、G4 IN_PROGRESS；Stage 2–10 各 G0–G4 NOT_STARTED。WP0 CLOSED；GOV-DB-006 仍为唯一 ACTIVE；transaction/helper graph 保持 PARTIAL_OPEN；Catalog outcome 39/39 PENDING；31 Route Handler HTTP acceptance 未启动。


### GOV-DB-006 — §80 AuthAuditEvent 生产读路径与不可变 Ledger ACL 复核（2026-12-28）

- 在精确基线 `18e7a9ee27e05f3c045a429535a25e87511feb56` 对31个API Route Handler、13个应用页面和21个库服务/schema文件进行有界直接引用审查；未发现生产页面/路由直接读取 `AuthAuditEvent`，已审查服务路径为写入型 INSERT，未发现直接 SELECT reader 或 UPDATE/DELETE writer。
- 核对 `0001_audit_ledger_runtime_acl.sql`：对PUBLIC/runtime先REVOKE，再仅向 `calendar_runtime` GRANT SELECT、INSERT。ACL assertion与 `audit-ledger-immutability.integration.test.ts` 验证运行角色可读/追加，不可UPDATE/DELETE/TRUNCATE。其他命名集成测试的读回用于断言actor/session/event/result及事务回滚，不构成生产查询入口。
- 生产审计查询API、admin审计页面、retention/export消费者未在限定应用面建立；SELECT privilege不等于生产reader。读侧、保留和导出生命周期继续PENDING于GOV-DB-006；未来管理审计查询产品归阶段9，不在G4实现。
- 十阶段矩阵保持：Stage 1 G0–G3 COMPLETE、G4 IN_PROGRESS；Stage 2–10 G0–G4 NOT_STARTED。WP0 CLOSED；GOV-DB-006唯一ACTIVE；Catalog outcome 39/39 PENDING；31 Route Handler HTTP acceptance未启动。


### GOV-DB-006 — §81 User / UserCredential 时间戳与 authScheme 切换语义复核（2026-12-28）

- 在精确基线 `0aee623ec0585dc8735f1a0556522d259e2c6da7` 复核User.updatedAt、UserCredential.updatedAt/migratedAt/authScheme。两张表updatedAt均NOT NULL且无DB default；User注册显式写入，但昵称/头像/密码更新路径未统一更新User.updatedAt；OPAQUE recovery completion锁User但不修改该字段。UserCredential.updatedAt在legacy insert/upsert与OPAQUE注册写入时显式设置，但OPAQUE recovery completion raw UPDATE未更新该字段，继续按路径标记PENDING。
- migratedAt为nullable且无默认值，限定生产源码未发现writer/reader；不判unused。OPAQUE注册要求LEGACY_SCRYPT并写入opaqueRecord/keyId但保留authScheme=LEGACY_SCRYPT；OPAQUE login要求authScheme=OPAQUE；恢复完成只接受并保留OPAQUE。HTTP集成测试明确L1为LEGACY_SCRYPT+OPAQUE record，直到显式cutover；测试fixture seed直接创建OPAQUE不等于生产cutover writer。限定生产服务/路由未发现authScheme切换至OPAQUE的writer。
- 不在GOV-DB-006实施timestamp统一或credential cutover；记录为未闭合语义，等待对应架构/业务阶段。无字段判定unused，无runtime/schema/migration/test behavior改动。
- 十阶段矩阵：Stage 1 G0–G3 COMPLETE、G4 IN_PROGRESS；Stage 2–10各G0–G4 NOT_STARTED。WP0 CLOSED；GOV-DB-006唯一ACTIVE；Catalog outcome 39/39 PENDING；31 Route Handler HTTP acceptance未启动。


### GOV-DB-006 — §82 24表 / 225列 Schema 与既有字段交叉矩阵精确一致性核对（2026-12-28）

- 在基线 `ecab155d4997ac1c6e4cf714cb373f1350f68623`，程序化比较既有 `schemaColumnInventory` 与各领域 table-specific field crosswalk：Schema 24表/225列，crosswalk 24表/225列；missing/extra table 与 column 均为0。
- 24张表均逐表映射；结果写入既有 `reviewAudit.schemaUsageGapTriage.fieldCrosswalkParityAudit`，不建立平行矩阵。此结果证明字段清单覆盖一致，不代表所有生命周期都已实现或所有列均有生产writer。
- 71个正向属性扫描未观察字段仍为扫描信号；字段交叉矩阵保留数据库默认、整行/原生SQL、fixture-only及显式PENDING等证据，不能判unused。冷Provider事务边界、AuthAuditEvent读侧、User/credential时间戳与scheme切换等未决语义保持PENDING。
- 十阶段矩阵：Stage 1 G0–G3 COMPLETE、G4 IN_PROGRESS；Stage 2–10 G0–G4 NOT_STARTED。GOV-DB-006仍唯一ACTIVE；Catalog 39/39 outcome PENDING；31 Route Handler HTTP acceptance未启动。


### GOV-DB-006 bounded closure — 2026-12-28

- 关闭证据：24表/225列crosswalk exact parity；23 transaction-owning modules/50 literal callback bodies有界审查；39/39 Catalog implementation与operation-key persistence verified；精确HEAD PR Shared CI 46/46 success。
- 39/39 Catalog outcome仍PENDING，未声称HTTP acceptance完成。冷Provider文件I/O、User/credential生命周期、AuthAuditEvent读侧、SecureChannel及key rotation等边界已明确记录并分派未来阶段，不阻止本次有界证据审查关闭。
- 当前唯一ACTIVE转为GOV-API-001（31路径/39方法实际HTTP handler acceptance）；Stage1 G4总体仍IN_PROGRESS。


### GOV-API-001 — first account-management HTTP batch (2026-12-28)

- 新增实际HTTP integration suite覆盖profile PATCH、avatar GET/POST/DELETE、devices GET、device DELETE六方法；断言status/body/headers、认证、输入边界、DB持久化、审计事件、限流、设备所有权与session/cookie撤销。
- 默认PR Shared CI integration-test step设置 ACCOUNT_HTTP_TEST_ENABLED=true；本地仍需显式启用并使用用户配置的test DB。CI未通过前不计入accepted。
- HTTP audit/database failure injection尚未覆盖，保留PENDING；下一子批次为Calendar user/admin路由，不另开活动事项。


### GOV-API-001 — Calendar user HTTP acceptance batch (2026-12-28)

- 新增 `tests/calendar-user-http.integration.test.ts`，实际启动隔离Next.js dev server，覆盖GET/POST festivals、PATCH/DELETE festival by ID、PATCH settings五个方法。
- 覆盖匿名拒绝、query/body/Zod校验、ADMIN/USER派生scope、PUBLIC/PERSONAL可见性、跨用户所有权、创建/更新/删除、settings持久化、响应DTO和成功审计operationKey。
- 默认PR Shared CI集成步骤新增 `CALENDAR_USER_HTTP_TEST_ENABLED=true`；runner自动发现 `*.integration.test.ts`。本地仍需显式启用和用户配置的测试数据库。
- 此批次精确PR Shared CI尚待运行；HTTP audit/database failure injection未覆盖，保持PENDING。通过后唯一下一子批次为既有Calendar admin十个HTTP方法。


### GOV-API-001 — OPAQUE HTTP integration runner isolation correction (2026-12-28)

- Exact PR Shared CI Run `52263002846` failed one audit integration assertion (expected 2, observed 3) because the OPAQUE HTTP suite committed a forgot-password audit event concurrently with a test that globally queried `PASSWORD_RESET_REQUESTED` rows.
- Root cause is shared-test-database cross-process interference caused by concurrent integration test files, not demonstrated production behavior. Preserve the assertion and append-only audit ledger.
- Correct runner order: ordinary integration test files first; OPAQUE HTTP suite in a separate sequential test process; audit-trigger cleanup last. Keep all tests enabled and report each group failure independently.
- OPAQUE three-method suite remains IMPLEMENTED_PENDING_PR_SHARED_CI. No next SSO method batch until exact CI passes.


### GOV-API-001 — OPAQUE legacy-account registration HTTP acceptance batch (2026-12-28)

- 已审查两个真实 Route Handler、OPAQUE registration service、challenge/credential/audit Drizzle tables 与现有HTTP测试环境。
- 扩展默认PR Shared CI启用的 tests/opaque-login-http.integration.test.ts，通过真实登录cookie与OPAQUE client ceremony调用 registration start/finish 两个HTTP方法。
- 验证匿名拒绝、响应DTO/status/no-store/cookie、challenge与二进制record持久化、LEGACY_SCRYPT/authScheme及credentialVersion不变、STARTED/COMPLETED审计operationKey、finish replay拒绝。
- 两个新增方法当前仅为 IMPLEMENTED_PENDING_PR_SHARED_CI；上一提交的 runner isolation 已由 Run 52264821941 / Job 161627192537 成功验证。HTTP DB/audit failure injection与适用catch/fail-closed分支仍PENDING。
- 当前工作包仍属 GOV-API-001，不新开事项；Stage 1 G4保持IN_PROGRESS，Stage 2–10保持NOT_STARTED。


### GOV-API-001 — Registration HTTP suite TypeScript correction (2026-12-28)

- 精确 PR Shared CI Run 52268147413 / Job 161638156488 在 Typecheck 阶段因 TS2451 失败：测试文件第415与479行重复声明 `enrolledCredential`。
- 仅将新增注册断言变量改为 `registrationEnrolledCredential`，保留原 L1 断言和全部测试断言。失败发生在 PostgreSQL/HTTP suite 之前，不能据此认定产品代码存在缺陷。
- 计数保持24/39已执行、2待CI、13无HTTP suite、0完整接受；GOV-API-001仍为唯一ACTIVE事项。


### GOV-API-001 — Legacy password-reset email HTTP suite exact CI closeout (2026-12-29)

- Exact commit `8eec9678a17734cefab6b0421b2e7a87d8a19b00`; PR Shared CI Run `52335599373` / Job `161865474208`: success. The isolated HTTP suite reported 1 pass, 0 failures and 0 skipped.
- Newly evidenced actual HTTP methods: POST `/api/auth/forgot-password` and POST `/api/auth/reset-password`. Assertions cover SMTP delivery, quoted-printable decoding, reset URL/token extraction, digest persistence, successful HTTP consumption, replay rejection, credential/session state and audit outcome.
- The failed-login assertion now checks no new Session row and zero active sessions while retaining revoked historical Session rows.
- Updated count: **33/39** methods with default PR Shared CI HTTP-suite execution evidence; **6/39** without an HTTP suite; **0/39** fully accepted. HTTP-level DB/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING.
- GOV-API-001 remains the sole ACTIVE work item; Stage 1 G4 remains IN_PROGRESS. PR #72 remains Open / Draft / Unmerged.


### GOV-API-001 — canonical 39-method HTTP suite evidence reconciliation (2026-12-29)

- Exact current-head PR Shared CI commit `9ef0f013ca2b8be2004d643dcf40f82f6f8919c4`, Run `52428984504`, Job `162183441441`: success. Core integration group 153 tests passed; isolated OPAQUE HTTP suite 1 test passed with 0 failures and 0 skips. Typecheck, governance/database gates and production build passed.
- Reconciled the canonical inventory with four default-Shared-CI suites: account management 6, Calendar user 5, Calendar admin 10, and OPAQUE HTTP suite 19 actual method calls. The OPAQUE suite overlaps account profile PATCH; device GET/DELETE are evidenced by the account suite. Unique union = 39 methods.
- Six stale per-method gaps corrected: account password PATCH plus five OPAQUE recovery routes. All have real HTTP calls in the current OPAQUE suite and exact current-head CI execution evidence.
- Current state: 39/39 suite-executed; 0/39 without suite; 0/39 fully accepted. HTTP DB/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING. GOV-API-001 remains the sole ACTIVE item; no next G4 item is activated.


### GOV-API-001 — first cross-process HTTP audit-failure slice verified (2026-12-29)

- Exact current-head PR Shared CI commit `ad7bada73c80e990d596dcbce2923f6802cba5d3`, Run `52436673204`, Job `162209369083`: completed / success. PR #72 remains Open / Draft / Unmerged.
- The default account-management HTTP group passed. PostgreSQL logs confirm the isolated Next.js HTTP process reached the targeted `injected HTTP profile audit failure`; the test asserts the failure response, profile nickname rollback, and no persisted `PROFILE_UPDATED` success event. The successful profile mutation remains the control case.
- Typecheck, PostgreSQL Unit/Integration, production build, Drizzle baseline/deploy checks, audit ownership/ACL checks, temporary trigger cleanup and final no-trigger checks passed.
- Acceptance update: the `PATCH /api/account/profile` audit-failure slice is verified. This is a branch-level result only and does not make the entire method fully accepted while other applicable HTTP assertions remain outstanding.
- Counters remain **39/39** methods with default PR Shared CI HTTP-suite execution evidence, **0/39** without a suite, **0/39** fully accepted. GOV-API-001 remains the sole ACTIVE work item; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED.


### GOV-API-001 — next bounded HTTP avatar-upload audit-failure slice (2026-12-29)

- Previous exact PR Shared CI closeout: documentation commit d94f7c8f987c869192dc1028ad61dd45fe877899, Run 52442235595, Job 162227853012, success; PR #72 remains Open / Draft / Unmerged.
- Source review confirms POST /api/account/avatar catches persistence/audit errors with HTTP 500, while saveUserAvatarWithAudit updates avatar bytes/MIME/timestamp and appends AVATAR_UPLOADED in one transaction.
- The next bounded slice is documented in blueprint section 102: inject only the dedicated fixture's AVATAR_UPLOADED append failure in the isolated Next.js process; assert stable HTTP 500, all avatar fields rolled back to null, and no success audit row. Preserve existing success-path control.
- This implementation remains within GOV-API-001; no additional ACTIVE item. Counters remain 39/39 suite-executed, 0/39 without a suite, 0/39 fully accepted until exact CI evidence and all applicable branches are complete.


### GOV-API-001 — HTTP avatar-upload audit-failure rollback exact CI closeout (2026-12-29)

- Exact implementation commit `b7e8b7a4d38d4b1d2e4c6908a36ae2fd08bd20aa`; PR Shared CI Run `52443319921` / Job `162231471440`: success. PR #72 remains Open / Draft / Unmerged and its head matches the branch.
- The default account profile/avatar/device HTTP integration group passed. PostgreSQL logs contain `injected HTTP avatar upload audit failure` from the isolated Next.js process. The actual POST `/api/account/avatar` test asserts the stable HTTP 500 response, avatar bytes/MIME/timestamp rollback to null, and no persisted `AVATAR_UPLOADED` success event; successful upload remains the control path.
- PostgreSQL core integration group 153/153, governance/unit group 278/278 and isolated OPAQUE HTTP suite 1/1 passed. Typecheck, production build, Drizzle lifecycle/baseline, audit ownership/ACL, trigger cleanup and final no-trigger/zero-FK checks passed.
- The trigger helper's multi-spec JSON support retains transaction-local object compatibility. No production route/service/schema behavior changed. The G4 asset ownership Manifest was reviewed and left unchanged because no asset path/owner/runtime/disposition changed.
- This is one bounded failure-branch acceptance for POST avatar, not full method acceptance. Combined with the previously verified PATCH profile slice, two failure branches are now CI-verified. Counters remain 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted; remaining applicable method branches are PENDING.
- GOV-API-001 remains the sole ACTIVE work item; no other G4 item is activated.


### GOV-API-001 — HTTP avatar-deletion audit-failure rollback exact CI closeout (2026-12-29)

- Exact implementation commit `b97c69eddaaa5e80b6bdc897b4d2bb5e0432c1e0`; PR Shared CI Run `52445815250` / Job `162239661336`: success. PR #72 remains Open / Draft / Unmerged; branch and PR head match.
- The actual account-management HTTP suite reports `avatar deletion rolls back if its immutable audit append fails` passed. PostgreSQL logs contain `injected HTTP avatar deletion audit failure` from the isolated Next.js HTTP process.
- Actual DELETE `/api/account/avatar` failure assertions verify HTTP 500 and the stable error body, preservation of avatar bytes/MIME/timestamp after rollback, and absence of a persisted `AVATAR_DELETED` success audit event. The existing successful DELETE control path remains.
- The same job passed 153 core PostgreSQL integration tests, Typecheck, governance/database gates, Drizzle lifecycle/baseline/idempotency checks, audit owner/ACL checks, Next.js production build, temporary trigger cleanup and final catalog checks (0 user-defined triggers; 0 physical foreign keys).
- This is one branch-level acceptance only. Counters remain 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted; all remaining applicable per-method failure/catch/rollback/fail-closed branches stay PENDING. The G4 asset ownership Manifest remains unchanged because no asset ownership/runtime/path disposition changed.
- GOV-API-001 remains the sole ACTIVE item. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED.


### GOV-API-001 — next bounded slice: PATCH account password audit-failure rollback (2026-12-29)

- Source evidence: `app/api/account/password/route.ts` authenticates the current session, validates the bounded JSON body and current password, then calls `changeLegacyPassword`. The service transaction updates the password hash, increments/creates credential version, deletes outstanding password-reset tokens, revokes prior sessions and appends `PASSWORD_CHANGED` before commit. The handler catches unexpected persistence/audit failures and returns HTTP 500 with `{ message: "密码修改失败，请稍后重试" }`; session destruction/replacement occurs only after the transaction returns successfully.
- Bounded actual-handler test: extend the default isolated OPAQUE/password HTTP suite with a dedicated historical legacy account, login session and outstanding reset-token fixture. Inject only that fixture's `PASSWORD_CHANGED` append failure through the isolated Next.js process's PostgreSQL startup GUC. Assert HTTP 500 and stable body, no replacement cookie, unchanged password hash, no new UserCredential row/version, outstanding reset token preserved, original session remains active, and no successful PASSWORD_CHANGED audit row. Keep the existing successful password-change flow as the control path.
- The test imports the existing temporary trigger bootstrap and uses the established multi-spec base64 startup-GUC transport. No production route/service/schema behavior change is intended. Exact PR Shared CI evidence is pending; do not count this slice as accepted before the injected PostgreSQL error and all HTTP/database assertions appear in the exact job log.
- GOV-API-001 remains the sole ACTIVE item. Counters remain 39/39 HTTP-suite executed, 0/39 without suite, 0/39 fully accepted. The three prior profile/avatar audit-failure branches remain verified; all other applicable branches remain PENDING.


### GOV-API-001 — HTTP password-change audit-failure rollback exact CI closeout (2026-12-29)

- Exact implementation commit `2b601db6eb89ce4784898a7b553cd5cbc1f7e9e6`; PR Shared CI Run `52454430434` / Job `162268063178`: completed / success. PR #72 remains Open / Draft / Unmerged; branch and PR head match.
- The isolated OPAQUE/password HTTP suite executed its actual-handler test. PostgreSQL logs explicitly record `injected HTTP password change audit failure` from the isolated Next.js process. The test asserts HTTP 500 and the stable response body, no replacement cookie, unchanged password hash, no new credential row/version, preserved reset token, unrevoked original session, and no successful `PASSWORD_CHANGED` audit event. The successful password-change control path remains intact.
- The same Shared CI job passed 153 core PostgreSQL integration tests, 278 governance/unit tests, Typecheck, governance/database checks, Drizzle lifecycle/baseline/idempotency checks, AuthAuditEvent ownership/ACL, Next.js production build, temporary trigger cleanup, and final catalog checks (0 user-defined triggers; 0 physical foreign keys).
- This closes only the `PASSWORD_CHANGED` audit-append failure branch for PATCH `/api/account/password`; it does not fully accept the HTTP method. The four CI-verified branches are profile update, avatar upload, avatar deletion, and password change. Canonical counters remain 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted.
- No production route/service/schema/migration/runtime behavior changed. GOV-API-001 remains the sole ACTIVE item; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED.
- Remaining GOV-API-001 work must be regrouped by coherent service/test boundary rather than processed as one commit per endpoint or failure branch. Before selecting the next package, inventory all remaining applicable HTTP failure/catch/rollback/fail-closed branches, consolidate related branches into the largest independently reviewable work package, and update the existing blueprint, crosswalk, and execution ledger as one unit. No parallel work item may be opened.


### GOV-API-001 — Auth / OPAQUE consolidated HTTP failure package implementation pending CI (2026-12-29)

- Extended the existing default isolated OPAQUE HTTP suite and PostgreSQL startup-GUC trigger helper with 16 exact event-targeted audit-failure specifications. Coverage spans USER_REGISTERED, LOGIN_SUCCESS, LOGOUT, DEVICE_ENROLLMENT_CHALLENGE_ISSUED, DEVICE_ENROLLED, OPAQUE_LOGIN_CHALLENGE_ISSUED, OPAQUE_REGISTRATION_STARTED, OPAQUE_REGISTRATION_COMPLETED, OPAQUE_ACCOUNT_RECOVERY_STARTED, OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED, OPAQUE_RECOVERY_CODE_CONSUMED, OPAQUE_RECOVERY_REGISTRATION_STARTED, OPAQUE_ACCOUNT_RECOVERY_COMPLETED, PASSWORD_RESET_REQUESTED, PASSWORD_RESET_COMPLETED and PASSWORD_CHANGED.
- HTTP/database assertions cover account and credential rollback, login challenge consumption and session non-creation, registration challenge and credential rollback, device challenge/device/session-binding rollback, logout session preservation, recovery token/code/challenge/credential/session rollback, and anti-enumeration behavior with external email delivery explicitly distinguished from transactional state.
- An exact email fixture selector is used only for USER_REGISTERED because the route generates the user UUID internally; the other 15 event specs target dedicated fixture UUIDs. The trigger resolves the email against the User row within the registration transaction. This is test-only behavior; no production trigger or runtime behavior is introduced.
- Status is IMPLEMENTED_PENDING_PR_SHARED_CI. The exact Shared CI must show the injected PostgreSQL errors from the isolated Next.js process and pass the real HTTP/database assertions before these cases become CI_VERIFIED. No local database or local tests are claimed.
- The seven previously CI-verified Account Management failure branches remain the only verified branch count. Canonical inventory remains 31 route files / 39 unique HTTP methods, 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted. GOV-API-001 remains the sole ACTIVE item; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged.


### CI correction — nullable test fixture email narrowing (2026-12-29)

- First PR Shared CI Run `52474136165` stopped at Typecheck before PostgreSQL/HTTP tests. Four TS2345 diagnostics came from passing nullable `user.email` values returned by the existing `createUserWithCredential` helper into SMTP-message `String.includes` predicates.
- Corrected the test by binding the two fixture email values to local constants and asserting non-null before using them in asynchronous predicates. No production code, database behavior or test semantics changed.
- The failed run is not acceptance evidence. The corrected commit's exact PR Shared CI remains pending; keep all 16 Auth/OPAQUE event cases IMPLEMENTED_PENDING_PR_SHARED_CI and keep the verified branch counter at seven until the injected PostgreSQL errors and actual HTTP assertions pass.


- Follow-up Typecheck Run `52474501026` exposed two remaining `String.includes` predicates in the corresponding `.find` callbacks that still referenced nullable model properties directly. Updated those predicates to use the already asserted local email constants. This is the same test-only nullability correction; no production behavior or acceptance count changes. The next exact PR Shared CI is pending.


### GOV-API-001 — Auth / OPAQUE consolidated HTTP failure package exact CI closeout (2026-12-29)

- Exact implementation HEAD `c3cc71afc55f9bbc05b92ded1e40478c1b6c3975`; PR Shared CI Run `52474832015` / Job `162334938949`: success.
- All 16 event-targeted PostgreSQL failure injections were observed in CI logs from the isolated Next.js process; the default OPAQUE HTTP suite passed 1/1, 0 failures, 0 skips. Typecheck, 279 governance/unit tests, 153 core PostgreSQL integration tests, Drizzle lifecycle/baseline/idempotency, AuthAuditEvent owner/ACL, production build and temporary-trigger cleanup passed. Final catalog: zero user-defined triggers and zero physical foreign keys.
- Fifteen new failure branches are CI_VERIFIED; PASSWORD_CHANGED overlaps the earlier Account Management verified branch. Total verified branch count is 22. Canonical HTTP method acceptance remains 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted.
- Auth/OPAQUE package CLOSED. The sole ACTIVE GOV-API-001 item now advances serially to the Calendar admin sub-package; Calendar user remains queued. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged.


### GOV-API-001 — Calendar admin consolidated HTTP failure package implementation pending CI (2026-12-29)

- Six Route Handler files / ten unique methods / twelve catch sites / zero finally blocks were reviewed. The two YAML parser catches are local input-validation paths, distinct from database/audit transaction failures.
- The existing isolated Calendar admin HTTP suite now targets 15 event types across festival CRUD/listing, annual schedule import/version activation/deactivation/deletion, statutory rule import/version activation/deactivation/deletion and CALENDAR_OPERATION_REJECTED.
- Real HTTP and persisted-state assertions cover no-list-disclosure, no successful audit row, rollback of created/updated/toggled/deleted festivals, rollback of annual active-version changes, rollback of statutory overlapping effective-range and active-version changes, and rejected-target audit failure.
- Status: IMPLEMENTED_PENDING_PR_SHARED_CI. Existing CI-verified audit-failure branch count remains 22 until exact PR Shared CI verifies all 15 Calendar admin cases. Canonical inventory remains 31 route files / 39 methods; 39/39 suite-executed; 0/39 without suite; 0/39 fully accepted.
- Calendar admin is the current sub-package within the sole ACTIVE GOV-API-001 item. Calendar user remains queued. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged.


### GOV-API-001 — Calendar admin exact CI closeout (2026-12-29)

- Exact HEAD `9f30b7bba3ddb45c92ff52610a36d2b08b0528de`; PR Shared CI Run `52477754264` / Job `162344547306`: success.
- All 15 Calendar admin audit-failure injections were observed in PostgreSQL logs. Calendar admin HTTP integration test passed; it verifies the actual HTTP contracts and rollback of festival, annual schedule and statutory rule state, plus rejected-target audit failure and no list-data disclosure.
- Shared CI passed 279 governance/unit tests, 153 core PostgreSQL integration tests, Calendar admin HTTP 1/1, OPAQUE HTTP 1/1, Typecheck, governance/database/Drizzle lifecycle checks and production build. Temporary test-only triggers removed; final catalog: zero user-defined triggers and zero physical foreign keys.
- Calendar admin adds 15 CI-verified branches. Total verified audit-failure branches: 37. Canonical inventory remains 31 route files / 39 methods; 39/39 suite-executed; 0/39 without suite; 0/39 fully accepted.
- Calendar admin CLOSED. The sole ACTIVE GOV-API-001 item advances serially to Calendar user. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged.


## 2026-12-29 — GOV-API-001 Calendar user consolidated HTTP failure package implementation pending exact PR Shared CI

- Source scope: three Route Handler files / five unique methods: GET+POST `/api/festivals`, PATCH+DELETE `/api/festivals/[id]`, PATCH `/api/settings`. Five applicable transactional success events: CUSTOM_FESTIVALS_LISTED, CUSTOM_FESTIVAL_CREATED, CUSTOM_FESTIVAL_UPDATED, CUSTOM_FESTIVAL_DELETED and CALENDAR_SETTINGS_SAVED. CALENDAR_SETTINGS_ACCESSED is a separate service read not exposed by these five HTTP methods.
- Extended only the existing `tests/calendar-user-http.integration.test.ts` isolated Next.js suite. Reused the existing PostgreSQL startup-GUC audit-failure trigger, dedicated USER fixture and cookie-backed session. No new runner, workflow, database, production route/service/schema change or Docker Compose use.
- Added five exact event-targeted failures and actual HTTP assertions: list fails closed; create rolls back its row; update preserves original fields; delete preserves the row; settings save creates no partial row. Existing successful USER/ADMIN, ownership, DTO and validation controls remain.
- Status: IMPLEMENTED_PENDING_PR_SHARED_CI. Do not increment verified branches until exact CI logs prove all five injections and assertions. Existing verified total remains 37; canonical inventory 31 route files / 39 methods, 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted. GOV-API-001 remains sole ACTIVE; Calendar user is current sub-package. PR #72 remains Open / Draft / Unmerged. No local database/tests are claimed.


**CI correction record (2026-12-29):** PR Shared CI Run `52502740162` / Job `162428518050` failed in the Calendar user test fixture setup, before the HTTP suite ran. The fixture name exceeded `CustomFestival.name VARCHAR(50)` because its 15-character prefix plus UUID exceeded the column bound. The test-only fixture was shortened to `Rollback ` + UUID (45 characters). This run does not verify any of the five new HTTP failure cases; keep status pending and the verified counter at 37 until a subsequent exact PR Shared CI succeeds.


### GOV-API-001 — Calendar user exact PR Shared CI closeout (2026-12-29)

- Exact HEAD `891969fe45a5fecb920201ba5b159669bc956860`; PR Shared CI Run `52534300879` / Job `162535467270`: success. The isolated Calendar user HTTP suite passed and CI PostgreSQL logs show all five targeted audit-failure injections.
- The five cases verify HTTP fail-closed behavior and database rollback for custom festival list/create/update/delete and calendar settings save. Calendar user adds five CI-verified branches; GOV-API-001 total is **42** (7 Account Management + 15 Auth/OPAQUE + 15 Calendar admin + 5 Calendar user).
- Canonical inventory remains 31 route files / 39 unique methods; 39/39 suite-executed; 0/39 without suite; 0/39 fully accepted. Branch-level failure proof does not constitute full method acceptance.
- Calendar user package CLOSED. GOV-API-001 remains the sole ACTIVE Stage 1 G4 item. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local database/tests are claimed.


### GOV-API-001 — 39-method HTTP evidence crosswalk reconciliation (2026-12-29)

- PR Shared CI Run `52535333312` / Job `162539054893` on `0e75ef7e6a39aa0ca282f11bf534aaf63b809955` passed. Logs show all four default isolated HTTP suites passed; route-handler source blob comparison confirms 31/31 files unchanged from the audited direct-source baseline.
- Current suite mapping is Account Management 6, Auth/OPAQUE 18, Calendar admin 10, Calendar user 5 = 39 unique methods. All 39 have default Shared CI HTTP suite execution evidence; 0 lack a suite.
- The 42 unique audit-failure branches are CI_VERIFIED (7 + 15 + 15 + 5); overlapping PASSWORD_CHANGED evidence is counted once.
- Manifest stale statuses and evidence pointers were corrected; exact run/job/commit evidence is now bound to each route crosswalk entry and the four suite evidence records.
- **0/39 fully accepted remains unchanged.** Method-level full contract reconciliation is still required; suite execution and branch-level failure evidence are not interchangeable with full acceptance. GOV-API-001 remains the sole ACTIVE item; the 13 REVIEW_REQUIRED asset/logger-owner disposition work remains queued.


## 2026-12-31 — GOV-ARCH-010 entry evidence / blocked disposition

- GOV-ARCH-009 and its closeout record are both CI_VERIFIED (exact PR Shared CI Runs 52787144859 and 52789015107, each 46/46). GOV-ARCH-010 is the sole ACTIVE item and is BLOCKED before implementation.
- The current SSO-owned `lib/session.ts` is still a direct dependency of Calendar page/API entry points. Calendar consumes Subject identity plus Calendar role, sessionId and deviceId for authorization/audit correlation. The accepted SDK deliberately exports only SubjectId and safe browser account fields; it must not carry SSO AuthSession internals or Calendar roles.
- Calendar ApplicationSession and an approved trusted identity-exchange protocol do not yet exist. The root Drizzle pool/schema/migration stream is still aggregated across SSO and Calendar. Moving SSO session/schema/runtime now would break Calendar behavior or violate G3 through shared private imports/database access.
- No endpoint, cookie/token scheme, route method, audit event, database migration or source file was added/moved. Manifest remains 501 blobs / 0 REVIEW_REQUIRED. The next action is an explicit architecture resolution, followed by the existing G0–G3 approval/test sequence; Calendar migration and root convergence remain inactive.


## GOV-ARCH-010 — 2026-12-31 session resolver consumer evidence correction

- Source snapshot: branch commit ddc0f42a92997d6c00d2b7349ccf1af040d33bb9.
- Direct lib/session.ts consumers: **28 page/API modules** (6 pages + 22 Route Handlers), plus 2 infrastructure call sites (app/layout.tsx, lib/security/sso-sdk-compat.ts). The earlier 14-entry estimate in ADR-036 is superseded by the enumerated source evidence in ADR-036 §9.
- Consumer requirements include Subject identity, Calendar role, SSO session/device audit correlation, credentialVersion for device enrollment, and deviceOwnerId for device-session revocation. These are distinct ownership concerns and must not be collapsed into the SubjectId-only SDK.
- No source/route/schema/migration/cookie/runtime change was made. GOV-ARCH-010 remains the sole ACTIVE item; Stage 1 G4 remains IN_PROGRESS. GOV-API-001 remains CLOSED at 39/39 FULLY_ACCEPTED and 44 CI_VERIFIED audit-failure branches.


## 2026-12-31 — GOV-ARCH-010 complete SSO asset source/import audit

- Audit baseline: `022a7c72267d021f071017ce00fccc918fac7f42`. Read and reviewed all 131 SSO-owned Canonical Manifest paths (6 pages, 22 Route Handler files, 6 UI components, 1 workspace manifest, 1 audit catalog, 7 other lib files, 6 schema modules, 37 security modules, 9 maintenance scripts, 36 tests).
- Confirmed 28 page/API modules plus 2 infrastructure callsites consume `lib/session.ts`; ADR-036 §9 remains the canonical consumer path inventory.
- Cross-domain findings: User.role and AuthUser.role are Calendar role data; SSO login/register consume Calendar role and `sessionRedirectSchema`; registration and admin seed write CalendarSettings; the 39-entry calendar-api catalog combines 23 auth/account and 16 Calendar/admin operations; root aggregate Drizzle client/schema/migration remains the single shared database authority; `apps/sso/package.json` has no independent runtime/scripts/config.
- Updated 9 Manifest entries to `splitRequired=true` while retaining PROPOSED and 0 REVIEW_REQUIRED. No route/method/operationKey/audit event/source/schema/migration/cookie/runtime behavior changed.
- Exact audit/Manifest commit is pending its own Push CI and PR Shared CI. Current branch snapshot: 494 tracked blobs; owner counts root-tooling=188 / SSO=131 / Calendar=160 / platform-shared=15. GOV-API-001 remains CLOSED: 39/39 FULLY_ACCEPTED, 44 audit-failure branches CI_VERIFIED. PR #72 remains Open / Draft / Unmerged.
- GOV-ARCH-010 remains the sole ACTIVE item; source movement is BLOCKED pending explicit DB runtime/package boundary selection. Options and consequences are recorded in Blueprint §129.5; do not create a sixth package, cross-import app-private modules, split physical databases/migration histories, or move source before approval. No local DB or local tests are claimed.


### GOV-ARCH-010 — G2 SSO identity writer / email arbitration / consumer inventory (2026-12-31)

- 以精确 HEAD `cf24429fefcb95e6871d5d7538e8acc54b9ca9af` 审查生产 identity writers：register route/account-registration service、seed-admin、密码变更/重置、OPAQUE enrollment/recovery；并区分 test-only OPAQUE account fixture 与 profile/avatar 非身份字段更新。
- 已核实 User.email 由 Zod `trim().toLowerCase()` 规范化并受 User_email_key 唯一索引保护；普通注册 preflight 后事务写 User + CalendarSettings + USER_REGISTERED，23505 转通用 HTTP 200；seed-admin 对 email 冲突执行密码覆盖与 ADMIN 提升，必须加入同一邮箱仲裁且不能抢占 active RegistrationIntent。
- 已盘点 legacy/OPAQUE login、Session resolution/issuance、password reset/change、OPAQUE recovery/enrollment、Calendar protected API 与 account/device surfaces。认证主体仅为正式 User；intent/receipt/role binding 不得作为 principal。
- G2 冻结统一 email normalizer、跨表 PostgreSQL transaction-scoped advisory lock、User/active intent 双表内唯一约束、email → intent → User → UserCredential → dependent auth state 锁序、leaseEpoch/token/expiry fencing 与数据库时间恢复扫描。完整设计见 ADR-037 §8.7、Blueprint §130.8。
- 本次仅源码证据与治理文档；没有创建 schema/migration/helper、没有修改生产 route/seed-admin/session/credential runtime 或 audit catalog；没有运行本地数据库或本地测试。
- G2 的文档与设计范围 COMPLETE；G3 saga 自动化门禁尚未实现。GOV-ARCH-010 仍是唯一 ACTIVE，Stage 1 G4 IN_PROGRESS；GOV-API-001 CLOSED（39/39 HTTP methods FULLY_ACCEPTED，44 audit-failure branches CI_VERIFIED）；PR #72 Open / Draft / Unmerged。

## GOV-ARCH-010 — superseded G3 pending markers (historical checker evidence)
- The exact PR Shared CI Run `52953230987` supersedes the earlier pending markers `G3 static admission CI_PENDING` and `pool lifecycle contract G3 PENDING`; those phrases are retained here only as historical gate-state vocabulary, not as the current status.


### GOV-ARCH-010 — ADR-038 rate-limit cleanup ownership approval (2027-01-01)

- 用户批准最终由 SSO-owned one-shot maintenance Job 承担 `authRateLimit` 48-hour cleanup；由外部 scheduler 触发，使用 SSO-owned Pool，invocation 结束后关闭 Pool；禁止 Web 实例后台 timer，Calendar 不承担该维护职责。
- G0 decision is APPROVED / DOCUMENTED in ADR-037 §12 and ADR-038. This does not change the 21 current legacy-root Route Handler consumers or authorize consumer migration.
- G1 lifecycle/failure contract, G2 scheduler/maintenance audit identity and operation-catalog contract, and G3 static admission / negative tests remain PENDING. Cross-invocation concurrency, duplicate trigger, retries, batching and partial recovery must not be inferred; freeze them before implementation.
- No Job, scheduler, schema, audit operation, route, runtime consumer or production App Pool was implemented in this decision-recording pass.


## 2027-01-01 — GOV-ARCH-010 G4 AuthAuditEvent consumer and ACL evidence review

- 在精确源码基线 `c88a7c164bbae0170009bad4e2b0a1542588524a` 完成 bounded AuthAuditEvent writer/consumer/transaction/test/ACL evidence review，详见 Blueprint §130.10.14、ADR-038 §9.1 与 Manifest `reviewAudit.authAuditEventG4Evidence`。
- 当前生产 writer inventory 为 19 个模块（SSO 18、Calendar 1）；Calendar writer 仍绑定 root Drizzle schema/transaction，OPAQUE recovery completion 使用事务内参数化 raw SQL。LOGIN_FAILURE 是显式 best-effort，其余受保护状态写入按各自原子事务语义保留。
- 未发现生产审计 ledger reader/query API/UI；测试 SELECT/readback 不视为生产 reader。39 API catalog entries 均已标记 implementation verified，但 39/39 outcome coverage 仍 pending。
- 24 个 rollback-helper PostgreSQL suites、4 个 HTTP suites；fixture cleanup 保留 AuthAuditEvent 历史行。当前 ACL/role provisioning 只覆盖 calendar_runtime/calendar_migrator，尚无 sso_runtime role/ACL/真实测试。
- 本次仅完成证据与治理文档，不改源码、schema、migration、ACL、测试行为、Scheduler 或 Job。AuthAuditEvent ownership APPROVED；实现仍 PENDING。GOV-ARCH-010 仍为 Stage 1 G4 唯一 ACTIVE 工作项。


## 2027-01-01 — GOV-ARCH-010 G4 App-owned transaction / rollback helper runtime admission (CI pending)

- 新增 App-owned runtime integration acceptance：在 SSO 与 Calendar 各自 runtime database 上实际执行共享 `withRollbackTransaction` helper；owner transaction 显式注入测试 service，验证 nested savepoint、事务内 postcondition 与 helper 返回后的 rollback postcondition。
- 并发 runtime access 同时断言每个 app 只有一个 process singleton；既有 Pool max 3/2、aggregate 5、close lifecycle、terminal close failure 与 post-close rejection 断言保留。
- 本包仅改动 integration test 与治理文档；没有迁移业务源码、schema、migration、ACL、route 或 production Pool。当前状态 IMPLEMENTED / CI_PENDING，等待精确提交 PR Shared CI；AuthAuditEvent ownership implementation 与 G4 全部 runtime admission 仍 PENDING。


## 2027-01-01 — GOV-ARCH-010 App-owned transaction / rollback helper runtime sub-scope CI_VERIFIED

- Exact implementation commit `5514a8af241307a89d8308e8351acc8c6e5c02b6`; PR Shared CI Run `53100650100` / Job `164432684356` passed 55/55; Push CI Run `53100646436` succeeded.
- SSO and Calendar App-owned runtime databases both exercise the shared rollback helper; transaction injection, nested savepoint and post-helper rollback postconditions are asserted. Concurrent singleton access and 3/2/5 pool budgets remain verified.
- This closes only the shared rollback-helper/runtime injection sub-scope. Production activation, old root consumer migration, Legacy Calendar Role Compatibility, AuthAuditEvent sso_runtime ACL/migration and full G4 runtime admission remain PENDING.

## 2027-01-01 — GOV-ARCH-010 G4 AuthAuditEvent ownership implementation submitted (CI pending)

- 用户已批准 root legacy compatibility → @carve-time/sso/db-schema public export。实现将 AuthAuditEvent 唯一 Drizzle 定义迁入 SSO schema；17 个 TypeScript SSO writer modules 改用 root public compatibility adapter，OPAQUE completion 参数化 SQL 保留。
- Calendar audit adapter 改为显式 schema-qualified parameterized INSERT，并继续复用调用方事务；无 SSO 私有 schema/client/service import。
- 新增唯一 root migration 0002_sso_auth_audit_ownership，添加 nullable workload actor / operation / run / invocation / attempt / schemaVersion 列、约束和成功终态唯一索引；不回填历史行。
- 新增 sso_runtime 独立连接身份与 SELECT/INSERT-only ACL；Calendar calendar_runtime 保留 G4 临时 SELECT/INSERT；PUBLIC 零权限；catalog gate 与 PostgreSQL 正负向测试覆盖两种 runtime identity。
- CI 在 0002 之前 seed legacy AuthAuditEvent，再于迁移后通过 sso_runtime 验证旧字段原值与新字段 NULL，证明 additive migration 的历史保全。
- AuthAuditEvent ownership implementation package 已由精确 HEAD `fa33eaa9f169eddd067f41e26cf4eab25da3aaf3` 的 PR Shared CI Run `53117160387` / Job `164483937501` 验证通过（103 steps completed，0 failed），状态 CI_VERIFIED。GOV-ARCH-010 仍是唯一 ACTIVE；完整 G4 runtime admission、Scheduler/OIDC/Job、生产 App Pool、旧 request-path cleanup 移除及 Stage 6/7 数据库分离仍 PENDING。

## 2027-01-01 — G4 AuthAuditEvent first Shared CI failure isolated and corrected

- PR Shared CI Run `53108928447` / Job `164458266917`: migration baseline, pre-0002 history fixture, additive migration, historical preservation, dual runtime ACL catalog gates, rollback/retry probe, and unit/PostgreSQL integration tests all passed.
- Next.js build alone failed TypeScript TS4111 because CI-generated `artifacts/drizzle-pre-sso.config.ts` used dot access for `process.env.MIGRATION_DATABASE_URL`. The workflow template now uses bracket access. Implementation remains CI_PENDING until the next exact PR Shared CI succeeds.

## 2027-01-01 — GOV-ARCH-010 G4 AuthAuditEvent ownership package CI_VERIFIED

- Exact implementation commit `fa33eaa9f169eddd067f41e26cf4eab25da3aaf3`; PR Shared CI Run `53117160387` / Job `164483937501` completed successfully (all 103 workflow steps completed; no failed steps). Verified gates include Typecheck, migration baseline, pre-0002 legacy history seed, 0002 additive migration, historical AuthAuditEvent preservation, dual-runtime ACL catalog and PostgreSQL positive/negative tests, rollback/retry probe, unit/PostgreSQL integration tests, and Next.js production build.
- CI_VERIFIED scope: SSO canonical schema/public export, root compatibility, Calendar parameterized same-transaction INSERT, additive migration and legacy history preservation, SSO/Calendar runtime append-only ACLs, PUBLIC deny, PostgreSQL positive/negative tests, rollback/retry semantics, typecheck, unit/integration suites and production build.
- This evidence does not close full G4 runtime admission or authorize production activation, Scheduler/OIDC/Job, legacy cleanup removal, or Stage 6/7 DB separation. PR #72 remains Open / Draft / Unmerged.

## 全局验收时序决策（2027-01-01）

所有阶段的真实运行验收统一后置至阶段 10。各阶段仍需追踪架构/源码实现、静态契约、类型/构建、单元及非真实环境检查与 CI 证据；真实环境端到端、跨应用/跨进程、外部 OIDC/JWKS、真实并发/故障恢复/性能/部署等项目须单独登记为 DEFERRED_TO_STAGE_10，记录最终验收场景与证据要求。阶段关闭不等于这些运行验收债务关闭。详见 docs/architecture/final-runtime-acceptance-governance.md。


## GOV-ARCH-010 G4 Worker 当前验收状态（2027-01-01）

- 当前工作项仍唯一为 GOV-ARCH-010；本轮只交付 SSO rate-limit cleanup Worker 的 source/static contract、schema/ACL 与治理闭环，不切换请求路径、不启动 Worker/Scheduler。
- 当前树已包含 Worker/OIDC source、四阶段 audit metadata schema、catalog planned 状态、静态 contract checker 与 100% policy test gate；该树尚未 commit/PR/CI，因此这些源代码和测试尚未被 CI 验证。
- 真实 OIDC/JWKS、PostgreSQL 并发与 advisory-lock 竞争、真实 DELETE/rollback/audit 原子性、Scheduler retry/cancel/timeout、Pool close failure injection、规模/性能和部署运行验收统一标记 DEFERRED_TO_STAGE_10。


## 2027-01-01 — GOV-ARCH-010 G4 request-path AuthRateLimit runtime identity

- 用户批准 `sso_request_runtime` 与 Worker-only `sso_runtime` 分离；列级权限严格对应当前 UPSERT 读写列，禁止 DELETE 和任何其他表访问。
- 交付范围：role provisioning、0004 ACL migration、CI 精确权限目录和真实 PostgreSQL UPSERT / DELETE-denial probe；精确提交 Shared CI 通过后方可标记 CI_VERIFIED。
- 21 路由 / 33 次调用暂时仍由 calendar_runtime 执行；consumer cutover、旧 cleanupCounter 移除、生产 Pool/Worker/Scheduler activation 不在本包范围，真实运行验收延期 Stage 10。


## 2027-01-01 — GOV-ARCH-010 G4 request-path AuthRateLimit identity package CI_VERIFIED

- Exact combined PR #72 HEAD `e2bbb18e7fd33c4c4b56cf645419bbc4614e9e5f`; Push CI Run `53156158041` completed successfully; authoritative PR Shared CI Run `53156165366` / Job `164606125898` completed successfully (all steps successful, including typegen, Typecheck, Drizzle baseline/migrations/history, request-role ACL positive/negative checks, Unit/PostgreSQL integration tests, and Next.js production build).
- `sso_request_runtime` provisioning and migration `0004_sso_request_rate_limit_acl.sql` are CI_VERIFIED for exact column grants: SELECT(`key`,`count`,`windowStartedAt`), INSERT(`key`,`count`,`windowStartedAt`,`updatedAt`), UPDATE(`count`,`windowStartedAt`,`updatedAt`); DELETE and unrelated table/sequence/schema privileges are denied. PostgreSQL probe verified initial UPSERT, conflict UPDATE and DELETE denial.
- `sso_runtime` remains maintenance-only; no request privileges were added to it. The 21 request routes / 33 calls remain on transitional `calendar_runtime`. No route cutover, cleanupCounter removal, production App Pool/Worker/Scheduler activation or Calendar ACL revocation occurred.
- This closes only the request-path database identity / least-privilege ACL / isolated PostgreSQL UPSERT contract sub-scope. GOV-ARCH-010 and Stage 1 G4 remain IN_PROGRESS; real runtime acceptance remains DEFERRED_TO_STAGE_10.


## 2027-01-01 — GOV-ARCH-010 corrected matrix row / request-path identity combined-head CI evidence

- Exact PR #72 HEAD `a9da47a7e0808bdfdb176dd3f028ebd378db7ac6`; Push CI Run `53157605943` succeeded; authoritative PR Shared CI Run `53157610277` / Job `164610672147` succeeded with all 117 steps completed and no failed steps.
- Verified on this exact head: six-cell Stage 1 G4 matrix parsing; governance and asset Manifest gates; Next.js route type generation and TypeScript safety; Drizzle empty baseline, migration chain and historical AuthAuditEvent preservation; SSO maintenance and request-path least-privilege ACL assertions; PostgreSQL request-role UPSERT, conflict UPDATE and DELETE denial; unit/PostgreSQL integration suites; and Next.js production build.
- The prior matrix delimiter failure is resolved without changing or weakening policy. The run does not authorize request-route cutover, legacy cleanup removal, Calendar ACL revocation, production Pool/Worker/Scheduler activation, or merge/retarget. GOV-ARCH-010 remains the sole ACTIVE item and Stage 1 G4 remains IN_PROGRESS; real runtime acceptance remains DEFERRED_TO_STAGE_10.
