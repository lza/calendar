# 全局规范追踪矩阵（Governance Traceability Matrix）

> 用户批准的集中治理工作包基线。此矩阵追踪逐条要求，不取代规范正文。基线 SHA：1cd43abf86221c1d04d4120f767471ece85d26a3（2026-12-27）。未核验的代码、测试、CI 和 SHA 一律 PENDING。每条 GOV 要求必须关联决策登记册中的 ADR；ADR 表示决策来源，不代表实施或验收完成。

## 状态定义
APPROVED=用户批准；DOCUMENTED=权威规范已写入；IMPLEMENTED=代码/配置已实现；CI_VERIFIED=确切 SHA 的适用 CI 通过；RELEASE_ACCEPTED=目标环境验收完成。状态独立，不得合并。

## 追踪矩阵

| Requirement ID | 关联决策 ID | 全局要求 | 权威规范 | 主要代码入口 | 自动化测试/检查 | CI 门禁 | 证据 SHA | 状态/缺口 |
|---|---|---|---|---|---|---|---|---|
| GOV-ARCH-001 | ADR-025 | 唯一规范入口与文档冲突治理 | PLATFORM-ARCHITECTURE-STANDARDS；document-authority-and-conflict-resolution | docs/**；AGENTS.md；scripts/check-document-governance.mjs | pnpm docs:check-governance（当前范围：过时 Prisma 指令、权威误述、relationMode、Tag/OCI 自动发布） | Shared CI Checks: Enforce document governance and obsolete instruction policy | de6acf5a；Run 51985955818（PR CI success） | APPROVED、DOCUMENTED、基础扫描 CI_VERIFIED；失效链接/完整状态冲突扫描待完成 |
| GOV-ARCH-002 | ADR-025 / ADR-026 | 追踪矩阵结构完整性、唯一 Requirement ID、有效 ADR 引用及状态声明可机器验证 | PLATFORM-ARCHITECTURE-STANDARDS；PLATFORM-GOVERNANCE-CLOSURE | scripts/check-requirements-traceability.mjs | pnpm docs:check-traceability | Shared CI Checks: Validate global requirement traceability matrix | 334fb56b2b095f68d68c094ab88a15b1da5e30c5；PR Run 51986729550（success） | APPROVED、DOCUMENTED、IMPLEMENTED、CI_VERIFIED；检查验证矩阵结构与 ADR 引用，不替代证据真实性审查 |
| GOV-DB-001 | ADR-002 | 禁止物理 FK、ORM relations、用户自定义 Trigger | database-and-api-contract-standard；postgresql-database-development-standard | drizzle/migrations/**；scripts/audit-database-policy.ts；scripts/assert-no-physical-foreign-keys.ts | PostgreSQL catalog + 静态策略检查 | Shared CI Checks: Enforce static database policy + no physical FK/trigger | b321a786 / c1f98b3c；Run 51947902671 / 51948429509 | 主要已实现；持续验证 |
| GOV-DB-002 | ADR-003 / ADR-004 | Drizzle 是 schema/migration 权威；Prisma 仅历史档案 | database-and-api-contract-standard | lib/db/schema/**；drizzle/migrations/**；drizzle.config.*；package.json | scripts/check-drizzle-lifecycle-contract.mjs；scripts/verify-drizzle-baseline.mjs；archive integrity | Shared CI Checks: Drizzle lifecycle + empty baseline + archive integrity | PR #73 merged；当前基线验证 SHA 待精确回填 | Calendar 已实施；旧文档治理中 |
| GOV-DB-003 | ADR-003 / ADR-012 | drizzle-zod 派生校验与 API/领域 schema 分层 | database-and-api-contract-standard | lib/db/schema/validators.ts；app/api/**；lib/**/schemas | tests/drizzle-zod-schema.test.ts；API integration tests | Shared CI Checks: Typecheck + Unit and PostgreSQL integration | 549d780d；Run 51936870324 | Calendar 主要 schema 已有；新模块门禁待建 |
| GOV-DB-004 | ADR-013 | DB integration 默认事务回滚，真实提交场景登记例外 | database-and-api-contract-standard | tests/helpers/with-rollback-transaction.ts；tests/**/*.integration.test.* | 回滚 helper 测试与真实 COMMIT/并发例外测试 | Shared CI Checks: Unit and PostgreSQL integration tests | PR #73 merged；逐测试例外登记待完成 | 主要 Calendar 测试已改；例外持续维护 |
| GOV-DB-005 | ADR-019 | 业务事务禁止外部 HTTP/SMTP/第三方网络 | database-and-api-contract-standard | lib/**；app/**；scripts/** | 待建事务边界静态分析/架构测试 | 待建 static-policy job | — | DOCUMENTED；硬门禁未完成 |
| GOV-API-001 | ADR-012 | API 输入严格 Zod 校验，不信任客户端身份/权限字段 | database-and-api-contract-standard；global-engineering-quality-standard | app/api/**；lib schemas | route/schema contract tests | typecheck + unit + integration | — | 逐路由映射待完成 |
| GOV-QUALITY-001 | ADR-012 | 禁止 any，TypeScript strict 与附加严格选项 | global-engineering-quality-standard | tsconfig；TS/TSX | compiler + lint | typecheck/lint | — | 规则已纳入；附加选项待核 |
| GOV-QUALITY-002 | ADR-012 / ADR-026 | 全仓 ESLint + Prettier 阻断门禁 | global-engineering-quality-standard | eslint/prettier config；package scripts | lint + format check | CI job 待核/补齐 | — | DOCUMENTED；硬门禁未验收 |
| GOV-TEST-001 | ADR-012 / ADR-026 | Unit statements/branches 100% | global-engineering-quality-standard | tests/**；当前 Node test runner 配置 | coverage threshold | 100% hard threshold job 待建 | — | DOCUMENTED；未证明达标 |
| GOV-TEST-002 | ADR-012 / ADR-026 | Integration API/DB 分支覆盖 100% | global-engineering-quality-standard | integration tests | route/DB branch coverage | PostgreSQL + coverage | — | 分支矩阵待完成 |
| GOV-TEST-003 | ADR-012 / ADR-026 | E2E 业务流程覆盖与结果断言 | global-engineering-quality-standard；monorepo-testing-strategy | tests/e2e；Playwright config（待建立/核实） | Playwright E2E | E2E job 待建 | — | DOCUMENTED；流程覆盖未完成 |
| GOV-TEST-004 | ADR-012 / ADR-026 | 每 PR 变更映射 Unit/Integration/E2E | global-engineering-quality-standard | PR template；scripts | 变更测试映射检查待建 | governance PR job | — | DOCUMENTED；自动验证未完成 |
| GOV-AUTH-001 | ADR-006 / ADR-007 | 所有受保护入口统一 PEP | unified-authorization-audit-execution | app/api；app pages；lib/security | Catalog + PEP bypass tests | strict release gate | — | SDK/Adapter 未完成 |
| GOV-AUTH-002 | ADR-007 | AuthorizationIntent 多阶段授权状态机 | unified-authorization-audit-execution | 待建 lib/authorization；Drizzle schema | 状态转换/过期/重放/并发测试 | 状态机 job 待建 | — | 运行时未实现 |
| GOV-AUTH-003 | ADR-008 | COMMIT_GRANTED + Execution Fence 唯一执行许可 | unified-authorization-audit-execution | 待建 PEP/Fence/transaction | 撤权竞态/双消费/资源替换测试 | security integration job 待建 | — | 运行时未实现 |
| GOV-AUDIT-001 | ADR-009 / ADR-010 | 所有受保护操作覆盖成功/拒绝/失败/回滚 | audit-ledger-architecture；audit-operation-branch-coverage | config/audit-operation-catalog.json；scripts/check-audit-operation-catalog.mjs；lib/security/auth-audit-metadata.ts；lib/security/calendar-audit.ts；app/api/admin/** | tests/audit-operation-catalog.test.mjs；tests/auth-audit-metadata.test.ts；tests/calendar-data.integration.test.ts；account audit integration suites | Shared CI Checks: audit operation catalog + PostgreSQL integration；严格 release 模式尚未纳入 | d862e88b / d6fd394；本批代码提交与CI待验证 | 年度安排/法定规则四个服务级目标缺失失败事件已补实现与测试；CI待验收；Calendar其他拒绝分支和48个入口 outcome matrix仍未全部 verified |
| GOV-AUDIT-002 | ADR-009 / ADR-019 | 子应用业务变更与 Outbox 同事务，跨库幂等投递 | audit-ledger-architecture；unified-authorization-audit-execution | 待建 audit-outbox；Drizzle schema | retry/idempotency/dead-letter/recovery | outbox job 待建 | — | 可靠 Outbox runtime 未完成 |
| GOV-AUDIT-003 | ADR-009 | 审计 append-only、DB ACL、永久保留、WORM/恢复 | audit-ledger-architecture | drizzle/migrations/0001_audit_ledger_runtime_acl.sql；scripts/assert-audit-ledger-privileges.mjs；backup/archive infra 待建 | tests/audit-ledger-immutability.integration.test.ts；restore drills 待建 | Shared CI Checks: Enforce AuthAuditEvent PostgreSQL ownership and ACL catalog policy；WORM/restore job 待建 | b321a786 / c1f98b3c；Run 51947902671 / 51948429509 | ACL 已实现；WORM/PITR/演练待完成 |
| GOV-RETRIEVAL-001 | ADR-011 | 所有数据域查询基线、分页、索引、容量/归档演进 | DATA-GROWTH-AND-RETRIEVAL-ARCHITECTURE | Drizzle schema/services/queries | query plan/performance/restore benchmarks | data-domain gate 待建 | — | 数据域量化基线未完成 |
| GOV-DELIVERY-001 | ADR-014 / ADR-020 | Feature branch + PR；CI 只读；助手控制提交；不 ZIP | development-and-delivery-governance | .github/workflows；AGENTS | workflow permission scan | workflow policy check | 1cd43ab | 已文档化；持续核验 |
| GOV-DELIVERY-002 | ADR-016 | Push/PR reusable workflow 去重，CI 失败先修复 | development-and-delivery-governance | .github/workflows/ci-*.yml | workflow structure/run checks | PR/Push CI | 1cd43ab | 已实施；每 SHA 核验 |
| GOV-DELIVERY-003 | ADR-017 | 技术验证阶段禁用常规 OCI 构建/发布 | development-and-delivery-governance | .github/workflows；Dockerfile | workflow trigger/publish scan | workflow policy check | f15fcf6 | 普通 PR/Push/Tag 已调整；生产验证流程待建 |
| GOV-DOC-001 | ADR-025 / ADR-026 | 旧文档标记历史状态、替代规范和适用边界 | document-authority-and-conflict-resolution | docs/**；README.md；PRODUCT_ANALYSIS.md；scripts/check-document-governance.mjs | pnpm docs:check-governance（当前扫描过时 Prisma 指令、当前权威误述、relationMode 和 Tag/OCI 自动发布） | Shared CI Checks: Enforce document governance and obsolete instruction policy | 334fb56b；Run 51986729550（PR CI success） | 基础扫描在精确 SHA 上 CI_VERIFIED；失效链接、全部 Draft 状态、历史段落边界扫描仍待扩展 |
| GOV-PLATFORM-001 | ADR-001 / ADR-005 / ADR-018 | SSO/子应用独立数据库、配置、测试和 CI | monorepo-sso-platform；database-and-api-contract-standard | 待拆分 apps/packages | DB/CI isolation tests | per-app CI | — | 架构已批准；独立化未完成 |

## 证据规则
1. 证据 SHA 必须对应实际实现/配置；CI 另记录 workflow run、必需 jobs 和结论。
2. 没有自动化测试写 MISSING，不得用人工审查冒充自动化证据。
3. 宽松 Catalog 检查不能证明 strict release gate 已验证。
4. 新要求分配唯一 ID；替代/撤销保留决策链。
