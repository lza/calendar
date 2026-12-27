# WP0：Monorepo 迁移前现状盘点与证据清单

- 状态：**CLOSED**（2026-12-27；原始关闭验收见第 34 节）
- ADR-033 / GOV-ARCH-007 补充复核：**COMPLETE**（2026-12-27；不重开原 WP0，不重做未变化的代码资产盘点；复核证据见第 35 节）
- 性质：阶段 1 的强制先决工作包，不是第十一阶段。
- 当前核验快照提交：`184d285ba33a969be4469d1c95272294e1767aef`（Git tree 580 entries / 463 blobs）
- 核验日期：2026-12-27
- PR：[#72](https://github.com/lza/calendar/pull/72)（Open / Draft / Unmerged）
- 规则：本文件记录当前代码事实和待核验清单；旧 `monorepo-inventory.md` 与 `monorepo-testing-migration-baseline.md` 是历史快照，不能用其中的旧数量替代本文件。第 15、19.4、20.4、22、23、27.5 节中早于第 34 节的 WP0 IN_PROGRESS / G0 NOT_STARTED 结论均为形成当时的历史中间状态，以第 34 节原始关闭记录及第 35 节补充复核为准。

## 1. 仓库结构快照

| 项目 | 当前值 |
|---|---:|
| Git tree entries | 580 |
| API Route Handler | 31 |
| test/spec 文件 | 52 |
| Unit test files | 25 |
| Integration test files | 27 |
| E2E test files | 0 |
| 测试 helper | 3 |
| page/layout 文件 | 13 |
| Drizzle SQL migrations | 2 |
| 历史 Prisma SQL migrations（只读归档） | 28 |
| scripts 文件 | 45 |
| GitHub Actions workflow | 4 |
| pnpm workspace | 不存在 |
| `.env.example` 环境变量声明 | 23 |

当前仍以根应用包为主；本轮没有创建 workspace、移动代码或变更运行时行为。

## 2. API Route Handler 清单（31）

- `app/api/account/avatar/route.ts`
- `app/api/account/devices/[deviceId]/route.ts`
- `app/api/account/devices/route.ts`
- `app/api/account/opaque-recovery-codes/route.ts`
- `app/api/account/password/route.ts`
- `app/api/account/profile/route.ts`
- `app/api/admin/annual-schedules/[id]/route.ts`
- `app/api/admin/annual-schedules/import/route.ts`
- `app/api/admin/china-festivals/[id]/route.ts`
- `app/api/admin/china-festivals/route.ts`
- `app/api/admin/holiday-rules/[id]/route.ts`
- `app/api/admin/holiday-rules/import/route.ts`
- `app/api/auth/device-enrollment/finish/route.ts`
- `app/api/auth/device-enrollment/start/route.ts`
- `app/api/auth/forgot-password/route.ts`
- `app/api/auth/login/route.ts`
- `app/api/auth/logout/route.ts`
- `app/api/auth/opaque/login/finish/route.ts`
- `app/api/auth/opaque/login/start/route.ts`
- `app/api/auth/opaque/recovery/confirm-email/route.ts`
- `app/api/auth/opaque/recovery/registration/finish/route.ts`
- `app/api/auth/opaque/recovery/registration/start/route.ts`
- `app/api/auth/opaque/recovery/start/route.ts`
- `app/api/auth/opaque/recovery/verify-code/route.ts`
- `app/api/auth/opaque/registration/finish/route.ts`
- `app/api/auth/opaque/registration/start/route.ts`
- `app/api/auth/register/route.ts`
- `app/api/auth/reset-password/route.ts`
- `app/api/festivals/[id]/route.ts`
- `app/api/festivals/route.ts`
- `app/api/settings/route.ts`

**待审查：** 每个 route 的 HTTP 方法、公开/认证边界、主体来源、对象级与字段级范围、租户/资源范围、step-up/授权版本、审计 operationKey、事务边界、失败/拒绝语义和对应测试。仅路由级分类不算完成。

## 3. 测试资产（52 test/spec + 3 helpers；其中 27 个 integration）

### Test/spec

- `tests/account-devices-audit.integration.test.ts`
- `tests/account-page-audit.integration.test.ts`
- `tests/account-profile-audit.integration.test.ts`
- `tests/account-registration-audit.integration.test.ts`
- `tests/admin-api-schemas.test.ts`
- `tests/atomic-key-file.test.ts`
- `tests/audit-ledger-immutability.integration.test.ts`
- `tests/audit-operation-catalog.test.mjs`
- `tests/audit-operation-change-review.test.mjs`
- `tests/audit-typescript-safety.test.ts`
- `tests/auth-audit-metadata.test.ts`
- `tests/auth-persistence.integration.test.ts`
- `tests/auth-response-policy.test.ts`
- `tests/auth-session-version.integration.test.ts`
- `tests/avatar-form-data.test.ts`
- `tests/calendar-data.integration.test.ts`
- `tests/calendar.test.ts`
- `tests/client-ip.test.ts`
- `tests/database-target.test.ts`
- `tests/device-enrollment-challenge.integration.test.ts`
- `tests/device-enrollment-finish.integration.test.ts`
- `tests/device-enrollment-issuance.integration.test.ts`
- `tests/device-enrollment-origin.test.ts`
- `tests/drizzle-zod-schema.test.ts`
- `tests/file-key-provider.test.ts`
- `tests/holiday-import.test.ts`
- `tests/init-auth-key-file.test.ts`
- `tests/key-provider-factory.test.ts`
- `tests/key-registry-audit.test.ts`
- `tests/login-failure-audit.integration.test.ts`
- `tests/login-logout-audit.integration.test.ts`
- `tests/maintenance-db-target.test.mjs`
- `tests/opaque-account-recovery-completion.integration.test.ts`
- `tests/opaque-account-recovery-email.integration.test.ts`
- `tests/opaque-auth-session.integration.test.ts`
- `tests/opaque-login-completion.integration.test.ts`
- `tests/opaque-login-http.integration.test.ts`
- `tests/opaque-login-routes.test.ts`
- `tests/opaque-login-state.integration.test.ts`
- `tests/opaque-protocol.integration.test.ts`
- `tests/opaque-recovery-code-consumption.integration.test.ts`
- `tests/opaque-recovery-code-store.integration.test.ts`
- `tests/opaque-recovery-code.test.ts`
- `tests/opaque-recovery-registration.integration.test.ts`
- `tests/opaque-registration-challenge.integration.test.ts`
- `tests/password-credential-audit.integration.test.ts`
- `tests/password-reset-email-control.integration.test.ts`
- `tests/password-reset-request-audit.integration.test.ts`
- `tests/password.test.ts`
- `tests/read-limited-json.test.ts`
- `tests/requirement-governance-policy.test.mjs`
- `tests/stage-progress-matrix-policy.test.mjs`

### Helpers

- `tests/helpers/delete-user-fixtures.ts`
- `tests/helpers/install-audit-failure-trigger.ts`
- `tests/helpers/with-rollback-transaction.ts`

**逐文件审查状态：** 尚未完成。必须逐项核对 setup/teardown、共享数据库连接、事务 rollback helper、显式 COMMIT、跨连接可见性、并发测试、触发器/DDL、测试数据清理、密钥/临时文件、HTTP/SMTP/mock 和测试隔离。默认每用例回滚；真实提交/跨事务场景必须登记例外，不得为了回滚而掩盖真实行为。

## 4. 页面与 Server Component 入口（13）

- `app/account/page.tsx`
- `app/admin/china-festivals/page.tsx`
- `app/admin/festivals/page.tsx`
- `app/admin/holidays/page.tsx`
- `app/calendar/[year]/festivals/page.tsx`
- `app/calendar/[year]/page.tsx`
- `app/forgot-password/page.tsx`
- `app/layout.tsx`
- `app/login/page.tsx`
- `app/opaque-recovery/confirm/page.tsx`
- `app/page.tsx`
- `app/register/page.tsx`
- `app/reset-password/page.tsx`

**待审查：** 页面/layout 的身份获取、角色/权限快照、Drizzle 查询、Server-only 模块、Cookie/headers 使用、跨域导入及客户端序列化边界。还需扫描 Route Handler 之外的 Server Action、React Server Component 和动态导入；不可仅凭文件名推断。

## 5. Migration

### Drizzle SQL migrations（2）

- `drizzle/migrations/0000_kind_madrox.sql`
- `drizzle/migrations/0001_audit_ledger_runtime_acl.sql`

### Historical Prisma SQL archive（28）

- `archive/prisma-migrations/20261203000000_init/migration.sql`
- `archive/prisma-migrations/20261203010000_accounts_and_holiday_imports/migration.sql`
- `archive/prisma-migrations/20261203020000_custom_festival_visibility/migration.sql`
- `archive/prisma-migrations/20261204090000_add_china_festival_library/migration.sql`
- `archive/prisma-migrations/20261214090000_add_user_profile_fields/migration.sql`
- `archive/prisma-migrations/20261214120000_auth_rate_limits/migration.sql`
- `archive/prisma-migrations/20261214120000_store_user_avatars/migration.sql`
- `archive/prisma-migrations/20261214130000_add_password_reset_tokens/migration.sql`
- `archive/prisma-migrations/20261214150000_auth_security_foundation/migration.sql`
- `archive/prisma-migrations/20261215100000_auth_composite_ownership_constraints/migration.sql`
- `archive/prisma-migrations/20261215110000_auth_key_active_version_constraint/migration.sql`
- `archive/prisma-migrations/20261215130000_auth_key_rotation_state/migration.sql`
- `archive/prisma-migrations/20261216100000_auth_key_rotation_kek_purpose_constraints/migration.sql`
- `archive/prisma-migrations/20261216120000_password_reset_reservation_cooldown/migration.sql`
- `archive/prisma-migrations/20261216130000_password_reset_email_control/migration.sql`
- `archive/prisma-migrations/20261216180000_opaque_login_state/migration.sql`
- `archive/prisma-migrations/20261217100000_opaque_registration_challenge/migration.sql`
- `archive/prisma-migrations/20261217130000_opaque_dummy_record_key_purpose/migration.sql`
- `archive/prisma-migrations/20261218090000_opaque_record_metadata_consistency/migration.sql`
- `archive/prisma-migrations/20261218110000_opaque_account_recovery_persistence/migration.sql`
- `archive/prisma-migrations/20261218130000_opaque_account_recovery_integrity/migration.sql`
- `archive/prisma-migrations/20261218150000_opaque_recovery_registration_challenge/migration.sql`
- `archive/prisma-migrations/20261222181000_remove_opaque_recovery_owner_trigger/migration.sql`
- `archive/prisma-migrations/20261222190000_remove_set_null_reference_actions/migration.sql`
- `archive/prisma-migrations/20261223100000_china_festival_date_rule_version/migration.sql`
- `archive/prisma-migrations/20261223120000_remove_physical_foreign_keys/migration.sql`
- `archive/prisma-migrations/20261224100000_device_enrollment_challenge/migration.sql`
- `archive/prisma-migrations/20261224110000_device_enrollment_origin/migration.sql`

历史 Prisma migration 只读归档，不参与新库初始化。待逐文件识别每张表/列/索引/约束/ACL/数据转换及跨域引用；Drizzle 当前 baseline 以空库初始化为准。

## 6. Scripts 与 CI

### Scripts（44）

- `scripts/assert-audit-ledger-privileges.mjs`
- `scripts/assert-database-target.ts`
- `scripts/assert-no-physical-foreign-keys.ts`
- `scripts/assert-typescript-config-policy.ts`
- `scripts/audit-auth-key-registry.ts`
- `scripts/audit-database-policy.ts`
- `scripts/audit-typescript-safety.ts`
- `scripts/backup-db.sh`
- `scripts/check-audit-metadata-write-policy.mjs`
- `scripts/check-audit-operation-catalog-diff.mjs`
- `scripts/check-audit-operation-catalog.mjs`
- `scripts/check-auth-key-file.ts`
- `scripts/check-document-governance.mjs`
- `scripts/check-document-registry.mjs`
- `scripts/check-drizzle-lifecycle-contract.mjs`
- `scripts/check-drizzle-runtime-contract.mjs`
- `scripts/check-legacy-prisma-migrations.mjs`
- `scripts/check-pr-test-mapping.mjs`
- `scripts/check-requirement-governance-order.mjs`
- `scripts/check-requirements-traceability.mjs`
- `scripts/check-transaction-network-boundary.mjs`
- `scripts/cleanup-test-audit-triggers.mjs`
- `scripts/deploy-ubuntu.sh`
- `scripts/export-postgres-catalog.mjs`
- `scripts/init-auth-key-file.ts`
- `scripts/init-opaque-dummy-record.ts`
- `scripts/init-opaque-server-setup.ts`
- `scripts/lib/requirement-governance-policy.mjs`
- `scripts/lib/stage-progress-matrix-policy.mjs`
- `scripts/maintenance-db-target.mjs`
- `scripts/provision-database-roles.mjs`
- `scripts/register-auth-key-metadata.ts`
- `scripts/reset-drizzle-database.ts`
- `scripts/restore-db.sh`
- `scripts/run-integration-tests.mjs`
- `scripts/seed-admin.ts`
- `scripts/seed-china-festivals.ts`
- `scripts/seed-drizzle-system-data.ts`
- `scripts/seed-opaque-test-account.ts`
- `scripts/stress-opaque-malformed-input.ts`
- `scripts/sync-fonts.mjs`
- `scripts/verify-drizzle-baseline.mjs`
- `scripts/verify-drizzle-forward-migration.mjs`

### Workflows（4）

- `.github/workflows/ci-checks.yml`
- `.github/workflows/ci-pr.yml`
- `.github/workflows/ci-push.yml`
- `.github/workflows/pr-agent.yml`

环境变量来源至少包括 `.env.example`、workflow env/secrets、Docker/Caddy/部署脚本和 Node/pnpm 配置；变量值不得写入本清单。变量名与用途、SSO/Calendar/根级 tooling 归属仍待逐项审查。

部署/运维资产还需核对 Dockerfile、Caddy 配置、deploy、backup、restore、DB role provisioning、seed、font/assets 同步和运行时环境。CI workflow 的服务容器、权限、缓存、artifact、部署触发条件需与目标 app 边界映射。

## 7. WP0 关闭清单

> 完成表示 WP0 范围内证据已采集、事实边界已核实、差距已分流；不表示后续阶段整改或全部 outcome coverage 已完成。

- [x] 当前 HEAD 的 Git tree 静态资产计数和路径清单（580 entries / 463 blobs）。
- [x] 52 个 test/spec 文件完成文件级副作用、fixture、数据库依赖和 teardown 分类；27 个 integration 文件的 150 个测试声明、rollback/committed/HTTP/concurrency/pure-protocol 路径已登记。逐用例异常清理和业务 outcome 的剩余验收归阶段 5/8/10。
- [x] 31 个 API Route Handler / 39 个 HTTP operations 完成方法、主体来源、对象/字段授权入口、审计调用链与 HTTP 证据边界映射；完整 PEP/outcome 分支归阶段 8，管理授权归阶段 9。
- [x] 13 个 page/layout、10 个 Client Components、27 个 API fetch call sites 和 9 个 Server Component read entries 完成身份、数据访问依赖及证据边界映射；页面 outcome/PEP 归阶段 8/9。
- [x] 24 张 Drizzle 表、31 个候选逻辑引用字段、72 个 drizzle-zod schema、2 条 Drizzle migration、28 条历史 Prisma SQL archive 与原生 SQL/逻辑引用候选完成静态归属和跨域差距分流；引用语义和阶段性迁移验收归阶段 2–6。
- [x] 23 个 .env.example 声明、8 个 DB/operator/test-only 变量、Compose/deploy/build/CI/ambient variables，以及 45 个 scripts/maintenance entries、4 个 workflows、备份恢复和部署资产完成 consumer/owner/guard/injection 证据映射；差距归阶段 2/5/8/9/10。
- [x] 所有已识别差距均进入既有十阶段待办整改清单，包含 WP0 证据、依赖/风险和可执行验收条件；无未分配发现。后续整改未完成不阻止 WP0 关闭。
- [x] 更新唯一中央追踪矩阵和项目执行台账；WP0 CLOSED，阶段 1 G0 转为 IN_PROGRESS，阶段 1 G1–G4 与阶段 2–10 的 45 个单元（合计 49 个治理单元）保持 NOT_STARTED。

## 8. 当前结论

WP0 已按第 27.1 节和 ADR-029 的关闭规则完成证据盘点与整改分流。已知差距均有明确目标阶段、依赖/风险和可执行验收条件；39 个 API outcomes、9 个页面读取 outcomes、统一 PEP、全局覆盖率、逻辑引用语义、SSO/Calendar 拆分及部署整改仍未完成，但不属于 WP0 的实施关闭条件。阶段 1 G0 已准入并进入 IN_PROGRESS；不得提前启动阶段 1 G1–G4 或阶段 2–10。


## 13. Operation Catalog / 审计覆盖映射

| 对象 | 当前数量 | 当前状态 |
|---|---:|---|
| API Route Handler | 31 | 全部存在于 operation catalog route path 集合 |
| API HTTP operation entries | 39 | 基础 operationKey/event 已登记；39 项 outcomeCoverageStatus 均 pending |
| Server Component read entries | 9 | 9 项 outcomeCoverageStatus 均 pending |
| Maintenance script entries | 44 | 与当前 scripts 数量一致，均已登记 |

当前目录可证明主要操作键和基础事件已登记，但不能证明成功、拒绝、失败、回滚、重试、幂等和并发分支均完成。此处必须逐项追踪到服务层、审计事务和对应测试；不能将 Catalog 的 `implementationStatus=verified` 误读为 `outcomeCoverageStatus=verified`。

## 14. 环境变量、package 与部署资产归属初审

### .env.example（23 个变量名；不记录任何值）

- `DATABASE_URL`
- `MIGRATION_DATABASE_URL`
- `DATABASE_ENVIRONMENT`
- `DATABASE_POOL_MAX`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_SECURE`
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_FROM`
- `APP_URL`
- `AUTH_KEY_FILE`
- `AUTH_TRUSTED_CLIENT_IP_HEADER`
- `PASSWORD_RESET_EMAIL_HOURLY_BUDGET`
- `PASSWORD_RESET_EMAIL_FAILURE_THRESHOLD`
- `PASSWORD_RESET_EMAIL_CIRCUIT_OPEN_MS`
- `PASSWORD_RESET_EMAIL_PROBE_LEASE_MS`
- `OPAQUE_PROTOTYPE_ENABLED`
- `OPAQUE_TEST_ALLOW_EXTERNAL_EMAIL`
- `NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY`
- `DEVICE_ENROLLMENT_PROTOTYPE_ENABLED`

### 当前包边界

- 根包：`carve-time-calendar@1.0.0`。
- 当前不存在 `pnpm-workspace.yaml`；SSO 与 Calendar 仍在单一应用包和当前单一 PostgreSQL 运行边界内。
- 本地开发数据库按用户既定规则直接使用本机 PostgreSQL；不把 Docker Compose 当成本地测试数据库前置条件。
- CI 使用 PostgreSQL 16 Alpine 服务；生产部署资产使用 Docker Compose、PostgreSQL 16 Alpine 和固定 digest 的 Caddy。

### 已识别的生产部署不一致（转交阶段 10，WP0 只盘点）

- `scripts/deploy-ubuntu.sh` 生成的 `DATABASE_URL` 使用 `POSTGRES_USER`（默认 `calendar_user`），未建立 `calendar_runtime` 与 `calendar_migrator` 双角色，也未调用 `scripts/provision-database-roles.mjs`。
- `docker-compose.yml` 的 app 容器只注入 `NODE_ENV`、`PORT`、`DATABASE_URL`、`ADMIN_EMAIL`、`ADMIN_PASSWORD`；未注入 `MIGRATION_DATABASE_URL`、`DATABASE_ENVIRONMENT`、`DATABASE_ADMIN_URL`、SMTP、`AUTH_KEY_FILE`、`APP_URL` 和 `AUTH_TRUSTED_CLIENT_IP_HEADER` 等配置。
- `drizzle.config.ts` 在缺少 `MIGRATION_DATABASE_URL` 时使用不可连接 sentinel；`db:deploy` 的 target guard 明确要求 migration/runtime 两个 URL 指向同一 DB、使用 `calendar_migrator` / `calendar_runtime`，且必须显式设置 `DATABASE_ENVIRONMENT`。因此现有 Ubuntu Compose 部署路径与当前 Drizzle 运行/迁移契约不兼容，生产迁移会在连接目标校验或 Drizzle CLI 阶段失败。
- `backup-db.sh` 通过 pg_dump + gzip 生成本地备份；`restore-db.sh` 会删除并重建 public schema 后导入。加密、异地副本、保留策略、完整性校验和恢复演练仍需阶段 10 验收。
- 上述内容是已识别并明确归属阶段 10 的候选整改项；当前阶段不修改部署代码，不提前启动阶段 10。

## 15. WP0 当前结论补充

WP0 已完成静态资产计数、API route/operation 数量对齐、测试资产初步分类、Server Component 入口枚举、Drizzle/历史 Prisma Migration 初步分类、Operation Catalog 规模核对和部署配置不一致发现。仍未完成逐项语义审计与跨域归属矩阵，因此 WP0 继续保持 **IN_PROGRESS**（本节形成时的历史中间状态；正式关闭见第 34 节），阶段 1 G0 不得启动。


## 16. 测试生命周期语义复核（静态盘点已完成；行为验收仍未关闭）

- 已对 52 个 test/spec 文件完成文件级静态扫描：25 unit、27 PostgreSQL integration；另有 3 个共享测试 helper。静态扫描覆盖测试声明、断言形态、数据库/网络/子进程/临时文件依赖、事务 wrapper、并发标记与清理路径；它不替代逐条业务流程验收，也不代表整体 coverage 达标。
- 27 个 integration tests 中，24 个至少有用例使用 `withRollbackTransaction`；3 个不使用：`opaque-login-completion.integration.test.ts`（真实提交式 DB 流程）、`opaque-login-http.integration.test.ts`（独立 Next.js 子进程、真实 HTTP、跨连接 DB）和 `opaque-protocol.integration.test.ts`（纯协议，不访问 DB）。前两者必须保留提交可见 fixture；第三个没有数据库写入。
- 精确按运行时 import（排除 `import type`）统计，15 个 integration files 引入共享 Drizzle pool：`auth-persistence`、`auth-session-version`、`calendar-data`、`device-enrollment-finish`、`device-enrollment-issuance`、`opaque-account-recovery-completion`、`opaque-account-recovery-email`、`opaque-login-completion`、`opaque-login-http`、`opaque-login-state`、`opaque-recovery-code-consumption`、`opaque-recovery-code-store`、`opaque-recovery-registration`、`opaque-registration-challenge`、`password-reset-email-control`。其中 13 个文件同时存在 rollback-wrapped 普通路径；**导入共享 pool 不等于所有 DB 写入都在 wrapper 事务内**，fixture 创建/清理和跨连接并发路径仍需按用例区分。
- 另有 10 个 integration files 仅以 `import type` 引入 Database / DatabaseTransaction，不会因此建立运行时共享 pool 连接：account-devices-audit、account-page-audit、account-profile-audit、account-registration-audit、device-enrollment-challenge、login-failure-audit、login-logout-audit、opaque-auth-session、password-credential-audit、password-reset-request-audit。audit-ledger-immutability 通过 rollback helper 执行事务但不直接导入 client；opaque-protocol 为纯协议测试。
- `withRollbackTransaction` 以共享 Drizzle pool 开启外层事务，回调成功后抛出 sentinel error 强制 rollback；服务层嵌套 transaction 转为 savepoint。它只回滚传入的 transaction，不会自动捕获测试中另行调用共享全局 pool 的 SQL，也不能用于跨连接并发、锁等待、提交可见性或独立 HTTP 进程场景。
- 15 个 runtime-pool 测试文件的用例语义归类：
  | 文件 | 回滚/提交边界 | 清理与例外 |
  |---|---|---|
  | auth-persistence.integration.test.ts | 普通持久化断言使用 rollback；锁竞争/跨连接可见性保留独立事务 | finally 清理用户 fixture；需逐用例确保全局 pool 写入没有逃出传入事务 |
  | auth-session-version.integration.test.ts | 普通 session/version 断言 rollback；User 行锁与 credentialVersion race 使用独立事务 | finally 调用 deleteUserFixtures |
  | calendar-data.integration.test.ts | 常规数据路径 rollback；版本导入/激活并发使用已提交 fixture | finally 删除 fixture；并发语义不可被外层 rollback 替代 |
  | device-enrollment-finish.integration.test.ts | 普通 proof/owner/session 分支 rollback；同一 challenge 并发完成保留已提交 fixture | finally 清理用户 fixture |
  | device-enrollment-issuance.integration.test.ts | 普通签发/替换/失效分支 rollback；签发/注销 race 使用独立连接 | finally 清理用户 fixture |
  | opaque-account-recovery-completion.integration.test.ts | 普通完成/失败分支 rollback；设备锁顺序及 single-winner 保留提交可见 fixture | finally/close 清理；并发需要真实跨连接锁竞争 |
  | opaque-account-recovery-email.integration.test.ts | 普通 token/确认/过期分支 rollback；并发确认与并发 start 使用独立连接 | 并发 fixture 在 finally 清理 |
  | opaque-login-completion.integration.test.ts | 完整 OPAQUE 登录流程真实提交，不使用 rollback wrapper | finally 删除用户 fixture、恢复 AUTH_KEY_FILE、移除临时 key directory |
  | opaque-login-http.integration.test.ts | 独立 Next.js 子进程 + 真实 HTTP + 跨连接 DB，必须提交可见 | finally 停止子进程、删除用户 fixture、临时 key directory 与独立 Next build directory |
  | opaque-login-state.integration.test.ts | 普通加密/身份绑定/过期/篡改/旧版本路径 rollback；锁等待与并发 consume 使用独立连接 | finally 删除用户 fixture；保留真实并发验证 |
  | opaque-recovery-code-consumption.integration.test.ts | 普通成功/重放/拒绝/审计失败 rollback；同一恢复码 single-winner 使用独立连接 | fixture cleanup；并发测试不得改为单事务 |
  | opaque-recovery-code-store.integration.test.ts | 普通签发/重复/轮换/旧版本/审计失败路径 rollback；并发 rotation 保留独立事务 | finally 删除用户 fixture |
  | opaque-recovery-registration.integration.test.ts | 普通注册恢复码流程 rollback | finally 删除用户 fixture |
  | opaque-registration-challenge.integration.test.ts | 常规 start/finish 路径 rollback；并发 start/finish 保留提交 fixture | finally 删除用户 fixture |
  | password-reset-email-control.integration.test.ts | DB stale-generation 场景 rollback；并发预算/half-open 使用独立连接；DB unavailable 使用 fake executor | finally resetControl 恢复全局 singleton 状态 |
- 其他 12 个 integration files 通过 transaction 参数注入或 rollback helper 执行；代表性业务断言覆盖返回 DTO、DB 行状态、session/device/challenge 状态、审计事件 operationKey/metadata、失败时状态未改变和审计写入失败时原子回滚。不能将这些局部证据外推为 39 API operations 全覆盖。
- `deleteUserFixtures` 在事务中按逻辑引用顺序删除 18 类 user-owned rows，不删除不可变 `AuthAuditEvent`。CI 每轮使用隔离 PostgreSQL service；本地持久 test DB 会累积不可变审计事件，应仅用于 disposable test target。
- `install-audit-failure-trigger.ts` 通过 node:test `before` hook、calendar_migrator 和 PostgreSQL advisory lock 安装临时触发器/函数；runner 完成后调用 cleanup 脚本，CI 还有 post-test ACL/no-trigger catalog 检查。
- 历史 runner 双失败退出码缺陷已由第 23 节修复并通过 CI；专项测试覆盖 test/cleanup 双失败、spawn error 和子进程 signal termination。runner 自身遭外部 SIGTERM/SIGKILL 时 cleanup 是否执行仍未证明，作为阶段 5/10 的测试生命周期验收项。
- 当前未发现 integration tests 使用 beforeEach/afterEach/beforeAll/afterAll 全局 fixture hooks；主要采用 per-test wrapper、committed fixture 和 finally cleanup。静态扫描不能证明进程被强制终止时 finally 一定执行。

## 17. API Operation Catalog 语义状态

| 对象 | 数量 | 当前状态 |
|---|---:|---|
| API Route Handler | 31 | 31 个 route path 均已登记 |
| API HTTP operation entries | 39 | 39 项 outcomeCoverageStatus 均 pending |
| Server Component read entries | 9 | 9 项 outcomeCoverageStatus 均 pending |
| Maintenance script entries | 45 | 45 项均已登记并分类 |

所有 route path 与 Operation Catalog 路径集合已对齐；但 39 个 API operation 和 9 个 Server Component read 的成功/拒绝/失败/回滚/重试/幂等/并发 outcome 尚未全部核验。Admin API 的直接 ADMIN role snapshot 检查尚未映射到统一 PEP；部分 route 文件未显式出现 operationKey 时，必须继续追踪 service 层证明审计可靠性。

## 18. WP0 证据成熟度与整改分流状态

| 盘点域 | WP0 状态 | 已完成证据 | WP0 后续整改归属 |
|---|---|---|---|
| 仓库静态资产 | COMPLETE | 580 tree entries；31 routes、52 tests/spec、3 helpers、13 page/layout、2 Drizzle migrations、28 Prisma archive migrations、45 scripts、4 workflows、23 env declarations；root package / no workspace | 结构变化时刷新快照；workspace/package 边界归阶段 1 |
| 测试生命周期 | EVIDENCE_COMPLETE | 52 个 test/spec 文件静态扫描；27 integration / 150 declarations；rollback、committed、HTTP、concurrency、pure protocol 例外分类；runner 缺陷修复有 CI 证据 | Drizzle 测试生命周期、逐用例事务传播与异常中断清理归阶段 5/10；业务 outcome 归阶段 8/10 |
| API / Operation Catalog | EVIDENCE_COMPLETE | 31 routes / 39 operations；主体来源、对象/字段授权入口、审计调用链、9 个真实 HTTP operation evidence 及其强度边界 | 统一 PEP 与 39 operation outcomes 归阶段 8；admin governance 归阶段 9 |
| Server Components | EVIDENCE_COMPLETE | 13 page/layout、12 Server + 1 Client、10 Client Components、27 fetch call sites、9 read entries / 6 pages 与服务测试证据映射 | server-only boundary / package imports 归阶段 1；read outcome / PEP 归阶段 8/9 |
| Migration / SQL | EVIDENCE_COMPLETE | 24 tables、72 drizzle-zod schemas、2 Drizzle migrations、28 历史 Prisma SQL archive、无物理 FK/trigger CI 证据、初始 owner/reference map | 权威模型和逻辑引用语义归阶段 2–5；跨域 Outbox/Receipt 归阶段 6 |
| Environment / package / deploy | EVIDENCE_COMPLETE | 23 env vars + 8 operational/test-only variables；45 scripts/maintenance entries；4 workflows；Compose/Docker/Ubuntu/Caddy/backup/restore 差异已核验 | package ownership 归阶段 1/6/7；脚本/管理员治理归阶段 9；部署/备份/secret/operator audit 归阶段 10 |
| WP0 closure | CLOSED | 十阶段 1–10 待办表完整；每项有证据、依赖/风险、验收条件；无未分配发现 | 阶段 1 G0 已进入 IN_PROGRESS；后续整改按阶段顺序实施 |

WP0 的完成标准是证据充分、差距有阶段归属、验收条件明确；不以所有后续整改完成或所有 outcome 状态转为 verified 为条件。

## 19. Scripts、环境变量、package 与 CI 的语义审查（代码快照 f51da07）

### 19.1 脚本与数据库操作边界

- 已对 44 个 scripts 文件完成第一轮逐文件静态扫描，均能在 Operation Catalog 的 44 个 maintenance entries 中找到登记。Catalog 状态分布为 17 unverified、20 read-only、7 test-only；17 个 unverified 包含数据库 ACL/约束检查、备份/恢复、部署、角色 provisioning、数据库 reset、管理员/系统/节日 seed、密钥文件与 OPAQUE setup/registry 等高权限操作，仍需可靠 operator identity 与外部/持久化执行记录。
- lib/database-target.ts 要求显式 DATABASE_ENVIRONMENT；运行时身份必须是 calendar_runtime，schema-changing deploy/reset 必须同时提供同库的 DATABASE_URL 与 MIGRATION_DATABASE_URL，分别使用 calendar_runtime / calendar_migrator。
- db:reset 还要求 DATABASE_RESET_CONFIRMATION 精确匹配目标库名，并拒绝 production；测试库必须以 _test 结尾且与 AUTH_PERSISTENCE_TEST_DATABASE_URL 完全一致。重置脚本在事务中执行 public schema drop/create。
- seed-admin 使用普通 seed 操作目标守卫，明确拒绝 DATABASE_ENVIRONMENT=production；但当前 deploy-ubuntu.sh 首次部署流程会调用 pnpm db:seed-admin。这是独立于双角色配置缺失的第二个生产部署阻断项，必须在阶段 10 统一设计受控的一次性管理员初始化流程，不得通过放宽通用 seed 守卫绕过。
- run-integration-tests.mjs 运行根目录 integration tests 后执行 audit-trigger cleanup。若测试和 cleanup 同时失败，最终退出码由 cleanup 状态覆盖；两种错误的日志仍会输出，但机器可见的退出码不能同时表达两个失败。已作为本轮测试基础设施整改项，修复时必须保证任一失败均使 CI 失败，并保留两项诊断。
- backup-db.sh 生成本地 gzip SQL 备份；restore-db.sh 会先 drop/recreate public schema 再导入。备份加密、异地副本、保留策略、备份完整性、恢复前校验及定期恢复演练尚无验收证据。

### 19.2 环境变量与 package

- .env.example 有 23 个非注释变量声明：DB runtime/migration/environment/pool、admin bootstrap、SMTP 与 APP_URL、AUTH_KEY_FILE/可信代理头、密码重置预算、OPAQUE 开关/公钥、设备登记开关。额外运行变量还包括 DATABASE_ADMIN_URL、AUTH_PERSISTENCE_TEST_DATABASE_URL、DATABASE_RESET_CONFIRMATION、DATABASE_SEED_CONFIRMATION、DATABASE_ROLE_PROVISION_CONFIRMATION、DATABASE_EXPECTED_SERVER_ADDRESS、OPAQUE_TEST_EMAIL/OPAQUE_TEST_PASSWORD，以及 Compose/deploy 专用 POSTGRES_DB/POSTGRES_USER/POSTGRES_PASSWORD/APP_DOMAIN/ADMIN_INITIALIZED。CI 另注入测试库双角色、DATABASE_ENVIRONMENT、CI、NEXT_TELEMETRY_DISABLED 和 OPAQUE disabled；GitHub runner/event/token 环境变量由平台提供。当前仍未形成完整的“变量 → owner（SSO/Calendar/platform/tooling）→ secret/public → runtime consumer → CI/deploy injection”映射。
- 根 package 为 carve-time-calendar@1.0.0，使用 pnpm 10.12.1；当前没有 pnpm-workspace.yaml，SSO 与 Calendar 尚未形成独立 package / datasource / CI 边界。
- 根 package.json 无 Prisma runtime/dev dependency，Drizzle ORM、drizzle-kit、drizzle-zod 为当前数据库技术栈。pnpm lockfile 中的 prisma / @prisma/client 字符串仅出现在 Drizzle ORM 的可选 peerDependencies / peerDependenciesMeta 元数据，不是安装的 Prisma Client 运行时包；历史 28 个 Prisma SQL migration 仍只读归档，并由 CI 校验归档完整性。
- 当前 Drizzle baseline 建立 24 张表；静态 SQL 有 24 个 primary key、22 个 CHECK constraint，未发现 FOREIGN KEY / REFERENCES 或用户 trigger 定义。运行时数据库无物理 FK / user trigger 的 CI catalog gate 已通过；ACL migration 独立执行并限制 AuthAuditEvent runtime 权限。

### 19.3 CI 与部署资产

- 当前 4 个 workflow：PR / Push workflow 复用 Shared CI；同一 SHA 的完整质量门禁不会因 PR + Push 事件重复执行两次。PR Agent workflow 独立存在。
- Shared CI PostgreSQL service 使用 postgres:16-alpine；生产 Compose 数据库也使用 postgres:16-alpine。应用 Dockerfile 当前为 node:24-bookworm-slim 构建/运行基础，不应与 PostgreSQL 服务镜像混淆。
- Shared CI 包含文档治理、中央追踪矩阵、transaction/network boundary、TypeScript、Audit Catalog、Drizzle baseline/forward migration、ACL、静态数据库策略、PostgreSQL integration tests 和 Next.js build。普通 PR/Push CI 不构建 OCI 镜像。
- 现有 Ubuntu Compose 部署不兼容项：deploy-ubuntu.sh 仍创建 calendar_user 单角色并只生成 DATABASE_URL；Compose app 只传 DATABASE_URL、ADMIN_EMAIL、ADMIN_PASSWORD，缺少 MIGRATION_DATABASE_URL、DATABASE_ENVIRONMENT、SMTP、APP_URL、AUTH_KEY_FILE 和重置预算等必要变量；首次管理员 seed 与 production guard 冲突。当前 Drizzle deploy guard 要求 calendar_runtime/calendar_migrator 双角色，必须在阶段 10 统一修复，不在 WP0 修改生产部署行为。

### 19.4 当前审查结论

- Scripts / environment / package / CI / deployment 已完成第一轮集中语义审查：45 scripts / 45 Catalog entries，维护脚本 17 unverified、21 read-only、7 test-only；外部网络使用集中在部署/字体同步等工具脚本，DB/seed/key/backup/restore 高权限操作仍缺执行者与结果审计闭环。跨应用归属、变量 secret owner、各脚本授权主体/审计 outcome、备份恢复和部署初始化方案仍未关闭。
- 本节不改变任何运行时代码，不改变十阶段 × G0–G4 的状态；WP0 继续为 IN_PROGRESS（本节形成时的历史中间状态；正式关闭见第 34 节）。


## 20. 测试覆盖、API 契约与数据库域归属复核

### 20.1 三层测试资产与覆盖率门禁

- 当前 test/spec 共 52 个：25 个 unit、27 个 PostgreSQL integration；仓库没有 e2e / Playwright / Cypress / WebDriver 测试资产，也没有对应 package script。
- package 的 test:unit 与 test:integration 未设置全套业务代码 100% line/statement/branch coverage 阈值。Shared CI 当前的 100% coverage gates 只针对三个治理策略模块（requirement governance、stage progress matrix、audit operation change review），不能证明整个 Unit suite 达到 100%。
- Integration CI 执行全部 27 个 integration 文件，但没有 API route 全覆盖 / 数据库业务分支 100% 的全局覆盖率门禁；Operation Catalog 39 API entries 和 9 Server Component read entries 的 outcomeCoverageStatus 均 pending。
- check-pr-test-mapping.mjs 对非 Draft PR 要求 Unit、PostgreSQL Integration、Contract、E2E 等章节有测试证据或有理由的 N/A；它是 PR 证据映射门禁，不是实际 E2E 执行或覆盖率门禁。PR #72 仍为 Draft，当前该检查按既定规则 defer。
- 这是项目已批准质量目标与当前执行门禁之间的差距：Unit 全量 100% statements/branches、Integration 全 API + DB branches、E2E 全业务流程 100% 均未被当前整体 CI 证明。WP0 关闭前必须完成差距与分阶段补齐计划；不得把三个治理策略模块的 100% 覆盖率外推为业务代码覆盖率。

### 20.2 Drizzle schema 与跨应用数据域候选归属

- 当前 Drizzle schema 共 24 张表：Calendar 业务域 5 张（CalendarSettings、CustomFestival、ChinaFestival、StatutoryRuleSet、AnnualHolidaySchedule）；身份/认证/密钥/恢复/审计域 19 张（User、UserCredential、AuthDevice、AuthSession、DeviceEnrollmentChallenge、OpaqueServerKeyVersion、AuthKeyRotation、OpaqueAccountRecovery、OpaqueAccountRecoveryToken、OpaqueRecoveryCode、OpaqueRecoveryRegistrationChallenge、RecoveryChallenge、SecureChannel、AuthAuditEvent、AuthRateLimit、OpaqueLoginState、OpaqueRegistrationChallenge、PasswordResetEmailControl、PasswordResetToken）。
- 当前所有 schema 文件均未声明 Drizzle .references() 或 relations()；这与无物理 FK 决策一致。Calendar 的 CalendarSettings.userId、CustomFestival.userId、StatutoryRuleSet.importedById、AnnualHolidaySchedule.importedById 是指向身份主体的逻辑引用候选；拆库后必须通过 SSO/PEP 契约和本地业务完整性校验维持引用语义。
- AuthAuditEvent 当前与 Calendar/SSO 表共处单一 PostgreSQL 数据库；Calendar 业务读取/写入也使用该审计表。拆库后必须按已批准的 Authorization & Audit Execution Pipeline、Outbox/Receipt 和跨库恢复契约处理，不能让 Calendar 直接依赖 SSO 数据库事务。
- lib/db/schema/validators.ts 为 24 张表生成 72 个 drizzle-zod schema（每表 Insert/Select/Update 各一）；这证明 Drizzle-Zod schema generation 已存在，不等于所有 API request DTO 都直接使用这些表级 schema。
- API JSON body/query 输入普遍使用 Zod request schema；但 account/avatar multipart 入口使用 parseAvatarFormData 手写字段/类型解析，不是 Zod schema。GET、logout 和 device-enrollment/start 等无 body 操作不适用 body schema；avatar 是当前明确的输入验证一致性待办。

### 20.3 API 授权与审计入口映射

- 31 个 Route Handler 共 39 个 HTTP operations，按 Catalog area 分布：account 8、admin 10、authentication 16、calendar 5。
- Audit Operation Catalog 的 39 个 API entries 均标记 implementationStatus=verified、operationKeyPersisted=true、auditRequired=true；但 39 项 outcomeCoverageStatus 全部 pending。9 个 Server Component read entries 也全部 pending。**这代表主操作键/主审计事件已实现登记，不代表成功、拒绝、失败、回滚、重试、幂等和并发结果已经全分支验收。**
- 服务层追踪已确认多个 route 文件未直接出现 audit 字符串但会沿调用链写审计：account/avatar 的 read/save/deleteUserAvatarWithAudit；account/devices 的 listAuthDevicesWithAudit；annual schedule / statutory rule 的 import、activate、delete service；ChinaFestival 与 CustomFestival 的 create/list/patch/activate/delete service；logout 的 destroyAuthSession(operationKey)；device-enrollment/start 将 operationKey 传入 challenge service。后续必须逐 operation 验证审计是否与业务状态变更处于同一事务、失败是否 fail-closed，以及拒绝分支是否留下所需记录。
- 6 个 app/api/admin route files 的 10 个 HTTP operations 直接检查 authContext.user.role === ADMIN；app/api/festivals/route.ts 另有 ADMIN 与普通用户分支。管理 API 目前依赖 session role snapshot + service 层 CALENDAR_ADMIN_REQUIRED 检查；未发现可确认的统一运行时 PEP adapter / AuthorizationIntent 执行入口。页面隐藏和角色快照不能替代可信 PEP。
- proxy.ts 只执行 CSRF/origin 检查、HTTPS redirect 和安全响应头，不是 PEP。Route Handler 的 session context 与 service 层授权检查仍需按主体、资源、字段、租户和操作范围逐项映射。
- account/avatar 的 multipart body 使用 parseAvatarFormData，而不是 Zod；其他 JSON body/query 大多使用 Zod schema。无 body 的 GET/logout/device-enrollment/start 不应被误报为缺少 body schema。
- 当前 Catalog 中部分 operationKey/audit 不在 route 文件直接出现，而由领域 service 写入；必须沿调用链和数据库事务核验。不得只靠 route 文件字符串扫描得出审计缺失结论。

### 20.4 WP0 对本轮复核的结论

- 测试事务边界已区分普通 rollback 用例与必须真实提交/跨连接的例外；52 个 test/spec 已完成文件级静态扫描，但整体业务覆盖率和每个失败清理分支仍未验收。
- 数据库 schema 已形成 5 Calendar / 19 SSO 候选归属，但 AuthAuditEvent 跨域写入、User 逻辑引用及跨库 Outbox/Receipt 仍需形成表级 ownership/reference matrix。
- API 主操作键与事件登记存在 39 项 verified 证据，但 39 API operation 与 9 Server Component read outcome 仍 pending；PEP 和全局三层测试覆盖率门禁仍是明确未决项。WP0 继续 IN_PROGRESS（本节形成时的历史中间状态；正式关闭见第 34 节）；不启动阶段 1 G0。

## 21. RSC、Client Component 与服务端依赖边界复核

- 13 个 page/layout 入口中，12 个是 Server Components，1 个（opaque-recovery/confirm/page.tsx）是 Client Component。
- 当前 10 个 components 均声明 use client；静态扫描未发现它们直接导入 lib/db/client、lib/session、pg、calendar-drizzle 或 auth-persistence。10 个 Client Components 合计有 27 个 fetch call sites，全部通过 app/api 路由与服务端交互。
- Client Components 的共享依赖以浏览器安全模块为主：opaque-identifiers 是公开协议常量；device-enrollment-client 使用 WebCrypto 与 IndexedDB 保存不可导出的 P-256 设备私钥；calendar-studio 的 import("@/lib/calendar").ChinaFestivalRule 只出现在类型位置，不形成运行时动态导入。
- 12 个 Server Components 中，account/page、admin/festivals/page、admin/holidays/page、calendar/[year]/page 直接导入 Drizzle client/schema；其余页面主要通过 session 与 Calendar service/bootstrap 读取数据。root layout 获取当前用户并把 AuthUser DTO 传给 Client SiteHeader。
- 管理页面仍有基于当前角色快照的页面跳转/显示控制；这不是 API 授权，也不能替代 PEP。页面权限与每个 API/service 的可信授权必须分开验收。
- 当前未发现 Server Action 文件或 use server 指令；未发现显式 server-only import 标记；页面文件未发现运行时动态 import。虽然当前 Client Components 没有直接导入数据库模块，但缺少显式 server-only 边界保护，后续 workspace/package 拆分时必须建立可执行的 server/client import boundary，避免服务端数据库、密钥和 session 模块进入客户端依赖图。
- 本节为静态 import/路径审查，不代表完整 bundle analyzer、Next.js RSC payload、序列化字段和依赖图 CI 已验收。

## 22. WP0 发现项的阶段归属（只登记，不启动后续阶段）

| WP0 发现域 | 目标阶段归属 | 当前 disposition |
|---|---|---|
| Monorepo / workspace、SSO 与 Calendar package ownership、Server/Client import boundary | 阶段 1 | 作为阶段 1 G0/G1 范围与依赖输入；WP0 关闭前不创建 workspace |
| User / Credential / Session / Device / Key / Audit 数据域和身份主体权威 | 阶段 2 | 当前 19 张身份/认证/审计候选表；需要 SSO ownership 与授权契约 |
| Drizzle baseline 无物理 FK/trigger | 阶段 3 | CI 已验证当前 baseline；后续按正式阶段复核全库约束 |
| Calendar.userId/importedById、AuthSession/AuthDevice 等逻辑引用与 fixture cleanup | 阶段 4 | 需要表/列级 logical-reference matrix、存在性/所有权/生命周期校验 |
| Drizzle 权威、24 表 baseline、72 drizzle-zod schema、Prisma archive-only | 阶段 5 | 当前技术实现存在但正式阶段尚未启动；需按顺序重新验收 |
| SSO 独立 package、独立 datasource/DB/CI，AuthAuditEvent 跨库 Outbox/Receipt | 阶段 6 | 作为 SSO 独立化依赖；当前仍单根 package/单数据库 |
| Calendar 5 张业务表、Calendar Server/Client 入口与 API | 阶段 7 | 作为 Calendar 子应用边界输入 |
| 39 API operations、9 Server Component reads、统一 PEP、Operation Catalog outcome coverage | 阶段 8 | 39 + 9 outcomes 仍 pending；当前未确认统一运行时 PEP |
| 6 个 admin API route 与管理页面直接 ADMIN 快照检查 | 阶段 9 | 需要统一 admin governance 与授权/审计策略 |
| 25 unit / 27 integration / 0 E2E、全量 coverage gates、生产部署/backup/restore | 阶段 10 | 当前整体三层 coverage 不达证据要求；生产 Compose/Ubuntu 部署契约不兼容已登记 |

上述“目标阶段归属”只是 WP0 的依赖/发现分派，不代表启动阶段 2–10。十阶段仍严格按 1→10，G0→G4 顺序推进；WP0 关闭前阶段 1 G0 不得开始。


## 23. Integration runner 双失败退出语义修复与验收

- 文档契约基线父 SHA：`75ae6d9fdf119362500433c615a0d4a286e3e495`；实现提交：`9355f1163a9a0fb90629e406df78b9e011b5089d`；maintenance catalog / WP0 对齐提交：`42fe5d0980f39a3e7ec5e3397ec650aa8dc5965b`；独立 spawn-error 测试提交：`a74cb989988fbe8695faabe44c2056a2b638b682`。
- `scripts/lib/integration-test-runner.mjs` 提供纯结果汇总；`scripts/run-integration-tests.mjs` 执行测试后仍执行 cleanup，并保留 test 与 cleanup 各自的退出/启动错误诊断。
- `tests/integration-test-runner.test.mjs` 已纳入 `test:unit`；覆盖双成功、test-only failure、cleanup-only failure、双失败、test spawn error、cleanup spawn error、双 spawn error、signal termination。
- PR CI run `52047661012` 与 Push workflow run `52047657173` 均 success。PR CI 中 typecheck、TypeScript safety、audit catalog、Drizzle lifecycle、empty baseline、deploy idempotency、ACL、rollback/retry、历史 Prisma archive、no physical FK/trigger、unit + PostgreSQL integration、post-test cleanup、Next.js production build 全部通过。
- 首次 CI 失败根因（run `52047151240`）是新 helper 未登记在 maintenanceScripts；已登记为 `policy-helper / read-only / auditRequired=false`，并把 scripts / maintenance catalog 计数从 43 更新到 44（17 unverified、20 read-only、7 test-only）。没有豁免门禁。
- WP0 测试生命周期域仍 PARTIAL：runner 的特定退出语义已实现并 CI 验证；剩余逐用例 transaction propagation、真实提交/并发/HTTP 例外 cleanup、业务 outcome 断言和全局 coverage 仍需核验。WP0 继续 IN_PROGRESS（本节形成时的历史中间状态；正式关闭见第 34 节）。

## 24. Drizzle 表所有权与逻辑引用初始矩阵（静态 schema 证据）

审查基线：`a74cb989988fbe8695faabe44c2056a2b638b682`。从 7 个 Drizzle schema 文件枚举 24 张表：19 张 SSO/Auth 候选表、5 张 Calendar 业务表。所有 7 个 schema 文件均未声明 `.references()`；本矩阵记录的是应用层逻辑引用候选，不是物理约束或已验收的完整性证明。

| 表 | 候选所有者 | 逻辑引用字段 → 目标 |
|---|---|---|
| User | SSO/Auth | 身份根实体，无表内逻辑引用 |
| UserCredential | SSO/Auth | userId → User.id |
| AuthDevice | SSO/Auth | userId → User.id |
| AuthSession | SSO/Auth | userId/deviceOwnerId → User.id；deviceId → AuthDevice.id |
| DeviceEnrollmentChallenge | SSO/Auth | userId → User.id；sessionId → AuthSession.id |
| OpaqueServerKeyVersion | SSO/Auth | 无表间逻辑引用 |
| AuthKeyRotation | SSO/Auth | oldKekId/newKekId → OpaqueServerKeyVersion.id |
| OpaqueAccountRecovery | SSO/Auth | userId → User.id |
| OpaqueAccountRecoveryToken | SSO/Auth | recoveryId → OpaqueAccountRecovery.id |
| OpaqueRecoveryCode | SSO/Auth | userId → User.id；consumedByRecoveryId → OpaqueAccountRecovery.id |
| OpaqueRecoveryRegistrationChallenge | SSO/Auth | userId → User.id；recoveryId → OpaqueAccountRecovery.id |
| RecoveryChallenge | SSO/Auth | userId → User.id；sessionId → AuthSession.id；deviceId → AuthDevice.id |
| SecureChannel | SSO/Auth | userId → User.id；sessionId → AuthSession.id；deviceId → AuthDevice.id |
| AuthAuditEvent | SSO/Auth | userId → User.id；sessionId → AuthSession.id；deviceId → AuthDevice.id |
| AuthRateLimit | SSO/Auth | 无表间逻辑引用 |
| OpaqueLoginState | SSO/Auth | userId → User.id |
| OpaqueRegistrationChallenge | SSO/Auth | userId → User.id |
| PasswordResetEmailControl | SSO/Auth | 无表间逻辑引用 |
| PasswordResetToken | SSO/Auth | userId → User.id |
| CalendarSettings | Calendar | userId → SSO User.id（跨域） |
| CustomFestival | Calendar | userId → SSO User.id（跨域） |
| ChinaFestival | Calendar | 无表间逻辑引用 |
| StatutoryRuleSet | Calendar | importedById → SSO User.id（跨域） |
| AnnualHolidaySchedule | Calendar | importedById → SSO User.id（跨域） |

### 24.1 跨域边界与未决验收

- Calendar 的 4 个身份主体引用字段（CalendarSettings.userId、CustomFestival.userId、StatutoryRuleSet.importedById、AnnualHolidaySchedule.importedById）必须在 SSO 独立化后通过稳定 subject ID 与应用层 reference validation 维护；禁止恢复物理 FK。
- AuthAuditEvent 的表所有权候选为 SSO/Auth，但当前 Calendar 路径也读写该表。拆库后不得继续跨库事务或由 Calendar 直接访问 SSO 数据库；必须按已批准的 Authorization & Audit Execution Pipeline、Outbox/Receipt 与恢复契约迁移。
- AuthSession / AuthDevice / challenge / secure-channel / recovery / token 之间的引用还需逐字段核验：创建时目标存在、所有权匹配、状态与生命周期一致、删除/撤销后的处理、并发竞争和失败回滚。
- 本矩阵完成了表名、候选 owner 与明显引用列的第一轮静态映射；尚未覆盖全部业务 service 写入点、raw SQL、历史 migration 语义、租户维度和数据保留策略。此项为 WP0 的 PARTIAL 证据，不代表阶段 3/4/6 已启动或完成。

## 25. Environment variable / runtime / CI / deployment 注入矩阵（第一轮）

本节只登记变量名、候选 owner、敏感性与注入事实，不记录值。审查基线 `a74cb989988fbe8695faabe44c2056a2b638b682`。

| Owner（候选） | 变量 | 敏感性 / 用途 | 当前注入与差异 |
|---|---|---|---|
| Platform / DB | DATABASE_URL、MIGRATION_DATABASE_URL | 数据库凭据，secret；runtime 与 schema migration 分离 | Shared CI 两者均注入；Compose app 仅注入 DATABASE_URL，缺 MIGRATION_DATABASE_URL |
| Platform / DB | DATABASE_ENVIRONMENT、DATABASE_POOL_MAX | 非 secret；target guard / pool sizing | CI 显式注入 DATABASE_ENVIRONMENT，pool max 使用默认值；Compose 缺 DATABASE_ENVIRONMENT，pool max 使用默认值 |
| SSO / admin bootstrap | ADMIN_EMAIL、ADMIN_PASSWORD | 管理员身份信息；密码为 secret | Compose 传入 app；CI 不注入；seed-admin 受 production target guard 阻断，部署初始化另有待设计流程 |
| SSO / email | SMTP_HOST、SMTP_PORT、SMTP_SECURE、SMTP_USER、SMTP_PASS、SMTP_FROM | SMTP_PASS 为 secret；SMTP_USER 属凭据标识 | .env.example 有声明；CI 与 Compose app 未注入，当前部署脚本不能完成邮件运行时配置 |
| Platform / app origin | APP_URL | 公共 origin 配置，非 secret | .env.example 有声明；Compose app 未注入 |
| SSO / key management | AUTH_KEY_FILE | 指向外部密钥文件的路径；文件内容属于 secret，不能进入 repo/image | .env.example 有声明；Compose app 未注入，部署必须先建立受控 secret mount |
| Platform / proxy trust | AUTH_TRUSTED_CLIENT_IP_HEADER | 代理信任配置，非 secret 但安全敏感 | deploy 脚本写入 .env；Compose app 未透传该变量，配置实际未进入应用进程 |
| SSO / password recovery | PASSWORD_RESET_EMAIL_HOURLY_BUDGET、PASSWORD_RESET_EMAIL_FAILURE_THRESHOLD、PASSWORD_RESET_EMAIL_CIRCUIT_OPEN_MS、PASSWORD_RESET_EMAIL_PROBE_LEASE_MS | 非 secret；限额与 circuit-breaker 策略 | .env.example 有声明；CI / Compose 未显式注入，依赖应用默认值 |
| SSO / OPAQUE prototype | OPAQUE_PROTOTYPE_ENABLED、OPAQUE_TEST_ALLOW_EXTERNAL_EMAIL | feature/test policy flags，非 secret | CI 显式关闭 OPAQUE_PROTOTYPE_ENABLED；Compose 未注入；生产必须保持关闭直至独立安全验收 |
| SSO / OPAQUE browser | NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY | 公开协议公钥，不是 secret；Next.js build-time public config | Dockerfile 无对应 ARG/build env；CI 未注入；如启用原型构建，必须在 build 阶段明确传入 |
| SSO / device enrollment | DEVICE_ENROLLMENT_PROTOTYPE_ENABLED | prototype flag，非 secret | .env.example 有声明；CI / Compose 未显式注入，依赖默认关闭 |

### 25.1 其他非 .env.example 操作变量与平台变量

- DB/operator/test-only（8 项）：DATABASE_ADMIN_URL、AUTH_PERSISTENCE_TEST_DATABASE_URL、DATABASE_RESET_CONFIRMATION、DATABASE_SEED_CONFIRMATION、DATABASE_ROLE_PROVISION_CONFIRMATION、DATABASE_EXPECTED_SERVER_ADDRESS、OPAQUE_TEST_EMAIL、OPAQUE_TEST_PASSWORD。前者是高权限 secret connection；test URL 与确认变量只能由受控命令/CI 注入，不应进入 web runtime。
- Compose/deploy 专用变量：POSTGRES_DB、POSTGRES_USER、POSTGRES_PASSWORD、APP_DOMAIN、ADMIN_INITIALIZED；其中 POSTGRES_PASSWORD 为 secret。它们由 deploy 脚本生成或由 Compose 读取，不属于应用 .env.example 的 23 个 active declarations。
- Process / test / platform typed names 另包括 OPAQUE_HTTP_TEST_ENABLED、NEXT_DIST_DIR、DEPLOYMENT_ENVIRONMENT、OTEL_SERVICE_NAME、npm_package_version、PATH、CI、NEXT_TELEMETRY_DISABLED。它们应按测试、部署元数据或平台注入归属，不应误认为用户必须配置的业务 secrets。
- `types/environment.d.ts` 是 ambient typing，不是 runtime validation；声明可选变量不代表变量必需或已注入。每个 entrypoint 的实际消费、默认值、验证器和 fail-closed 行为仍需逐项对照源代码。
- 第一轮 owner/sensitivity/injection 归类已完成；变量到具体 consumer/validator/default 的逐项 source map，以及 Compose/Ubuntu 双角色、secret mount、SMTP、public build-time key 注入整改，作为 WP0 未决项登记，实施归属阶段 10，不在 WP0 提前修改部署实现。


## 26. Integration test transaction propagation / commit exception second-pass review

Review baseline: branch HEAD `e838279d23d56edaab65a0da73f97421bd02eb2c`; PR CI run `52048118084` and Push CI run `52048113665` both completed successfully. This section records a second-pass source review of all 27 PostgreSQL integration test files; it does not claim complete per-assertion or coverage verification.

### 26.1 Correct interpretation of rollback coverage

- 24 of 27 integration files contain at least one `withRollbackTransaction`-based path (some through local fixture wrappers such as `withRollbackUsers` / `withRollbackFixture`). This is a **file-level presence count only**; it does not mean every test case in those files rolls back.
- The 3 files without the rollback helper remain:
  - `opaque-login-completion.integration.test.ts`: service-level OPAQUE login completion with committed PostgreSQL state and concurrency assertions.
  - `opaque-login-http.integration.test.ts`: independent Next.js process + real HTTP + database visibility; outer test transaction cannot cover the child process.
  - `opaque-protocol.integration.test.ts`: pure protocol test without database writes.
- `withRollbackTransaction` runs one outer transaction and throws a private sentinel after a successful callback to force rollback. Nested service transactions are savepoints. It must not be used to simulate cross-connection commit visibility, lock waits, independent HTTP processes or other tests that require committed state.

### 26.2 Representative fixture / concurrency patterns verified

| Test file | Ordinary path | Committed / cross-connection exception |
|---|---|---|
| `opaque-account-recovery-completion.integration.test.ts` | `fixture(tx)` binds its fixture DB handle to the passed transaction; recovery success, logical-parent negative cases and injected persistence failures execute within the rollback transaction | lock-order / lock-wait and concurrent single-use tests create committed fixtures with `fixture()`, then call `close()` / `deleteUserFixtures` in `finally` |
| `device-enrollment-finish.integration.test.ts` | `withRollbackFixture` passes the transaction to fixture creation and ordinary service paths | same-challenge concurrency uses `withCommittedFixture` and explicit cleanup |
| `opaque-account-recovery-email.integration.test.ts` | ordinary validation paths use rollback transactions | concurrent email confirmation / recovery-start tests use committed fixtures and explicit cleanup |
| `auth-persistence.integration.test.ts` | `withRollbackDrizzleFixture` creates user/session/device/recovery fixtures in the supplied transaction | dedicated concurrency / cross-connection paths use committed state and the shared pool |
| `calendar-data.integration.test.ts` | ordinary service and logical-reference cases use `withRollbackUsers` / `withRollbackTransaction` | import / activation serialization cases run through independent service transactions and verify committed state |
| `opaque-login-state.integration.test.ts` | encryption, identity-binding and tamper cases include rollback paths | concurrent start / consume and row-lock timing paths use shared-pool connections |
| `opaque-recovery-code-consumption.integration.test.ts` and `opaque-recovery-code-store.integration.test.ts` | ordinary consumption / rotation / failure paths use rollback transactions | single-use / rotation race cases require concurrent committed operations |
| `opaque-recovery-registration.integration.test.ts` and `opaque-registration-challenge.integration.test.ts` | ordinary owner/version/expiry cases use rollback fixtures | concurrent start / finish paths use independent service calls and verify one-winner state |

A potential transaction-propagation concern raised during the first regex pass in `opaque-account-recovery-completion.integration.test.ts` was checked against the fixture implementation and **ruled out**: when a test calls `fixture(tx)`, the fixture's `db` property is the transaction handle, not the shared pool. Do not record this as a defect.

### 26.3 生命周期证据范围与后续验收分流

- [x] 已核对 rollback helper 的外层事务与嵌套 savepoint 语义，并区分文件级 wrapper 与逐用例事务边界。
- [x] 已对 27 个 integration 文件、150 个测试声明建立 fixture / rollback / committed / direct pool / HTTP / concurrency / pure protocol 分类；代表性 fixture 事务传播与真实提交例外均有源码证据。
- [x] 已核对 runner 的双失败、spawn error、子进程 signal termination 退出语义并通过 CI；runner 进程自身被外部强制终止时的 cleanup 仍未证明。
- [x] 已将未证明的逐用例业务 outcome、外部中断清理和全局 coverage 要求分流至阶段 5/8/10；WP0 不再把这些后续验收作为未完成任务。
- [ ] 对具体用例新增/调整断言，仅在对应阶段的验收矩阵证明存在缺口后实施；不得为关闭 WP0 blanket 改写 27 个文件。

本节完成 WP0 所需的生命周期事实盘点与风险分流；未证明的运行时保证保留为目标阶段验收条件，不阻止 WP0 关闭。

## 27. WP0 证据边界、阶段整改分流与第二轮入口复核（2026-12-27）

### 27.1 WP0 的职责边界（本轮补充规则）

WP0 是**证据盘点、只读盘点与事实核验、差距识别与整改分流**工作包，不是提前完成十个阶段整改的实施阶段。WP0 不得为了满足“WP0 任务清零”而提前实施后续阶段的架构设计、代码改造、数据库拆分、权限模型、应用迁移、部署修复或阶段性测试建设。

每项发现必须按以下方式处置：

1. WP0 范围内可完成的只读盘点、源码/配置核验、证据整理、风险说明和目标阶段归属，应在 WP0 留下可复核证据。
2. 需要目标阶段设计、决策、依赖或实施的工作，不作为 WP0 的未完成实施任务；应登记到本节的对应阶段待办整改清单，并保留证据、现状、依赖、风险和验收条件。
3. 目标阶段尚未准入时，只允许记录和必要的只读核验，不得实施该阶段整改。不得因 WP0 发现问题就提前启动阶段 2–10。
4. 归属暂不确定的发现保留为“待分流”，不得猜测归属或提前修改代码。
5. WP0 的关闭标准是：盘点范围证据充分、已发现差距有明确阶段归属或获批例外、每项整改都有可执行验收条件；不要求后续阶段整改在 WP0 内完成。

### 27.2 逐阶段待办整改清单（只登记，不提前实施）

| 目标阶段 | 待办整改项 | WP0 证据 / 现状 | 依赖与风险 | 后续验收条件 |
|---:|---|---|---|---|
| 1 Monorepo / SSO 总体架构 | 冻结 workspace / package 边界、SSO 与 Calendar 依赖方向、Server/Client 与 server-only 边界 | 当前无 pnpm workspace；根包仍为单应用；12 Server / 1 Client page-layout 入口，10 Client Components；未发现 Server Action，但缺少显式 server-only import 防护 | WP0 先完成资产/依赖证据；不得在 WP0 创建 workspace 或移动代码 | ADR/依赖图批准；包边界可执行；server-only/client import boundary 有 CI 正反向测试 |
| 2 身份认证、授权、审计与多租户模型 | 冻结 User/credential/session/device/key/audit 的权威归属、主体/租户/角色/权限数据契约与生命周期；确认设备登记原型开关的服务端执行语义 | 19 张身份/认证/密钥/恢复/审计候选表；现状仍为单数据库；已有身份与角色快照检查；DEVICE_ENROLLMENT_PROTOTYPE_ENABLED 仅由 app/account/page.tsx 传入 UI prop，device-enrollment start/finish API routes 未读取该开关；生产环境另由 NODE_ENV origin gate 拒绝 | 依赖阶段 1 架构边界；WP0 仅记录 flag/UI/API 事实，不在 WP0 修改受保护 API | 权威数据模型、租户关系、身份生命周期、角色/权限语义及审计契约获批；设备登记 feature flag 是否必须服务端强制及其拒绝/审计行为明确，并有正负向 API 测试 |
| 3 PostgreSQL 无物理外键规范 | 对所有新旧表、索引、约束、trigger、ACL 建立持续无物理 FK / 禁止用户 trigger 门禁 | 当前 24 表 Drizzle baseline；CI 已验证无物理 FK / user trigger；历史 Prisma SQL 仅归档 | 当前证据是当前 baseline 与 CI 状态，不替代未来 schema 演进门禁 | 空库与升级路径均通过 catalog 检查；禁止项的负向测试可证明门禁会失败 |
| 4 逻辑引用与应用层完整性 | 完成逐字段逻辑引用契约、跨表所有权、租户范围、生命周期、删除/撤销与并发一致性校验 | 24 表 owner/reference 第一轮矩阵；Calendar 4 个字段引用 SSO User；Session/Device/Recovery 等引用仍需服务层逐项证明 | 依赖阶段 2/3 的权威身份和数据库约束；WP0 只补齐引用证据，不实现业务校验 | 每个引用字段均有 owner、目标类型、scope、写入/读取校验、失败语义、并发/回滚测试 |
| 5 Drizzle 权威切换、逻辑引用与历史外键清理 | 对已完成的 Drizzle-only cutover 做正式阶段 G0–G4 复核；核验 baseline→final schema、drizzle-zod/API DTO 契约、历史 Prisma archive-only 与逐用例事务策略 | 当前源码/脚本/测试已完成 Drizzle cutover；lib/prisma.ts、prisma.config.ts、可执行 Prisma schema 与 Prisma dependencies 已移除；28 条 Prisma SQL 仅保留只读 archive；2 Drizzle migrations、24 tables、72 drizzle-zod schemas；avatar multipart 仍为自定义 parser；27 integration 的异常清理边界已分类 | 依赖阶段 4 逻辑引用契约；历史实现只作候选证据，不倒签正式阶段完成；WP0 不重复迁移或批量改测试 | 阶段 5 准入后重新验收空库重建、前向迁移幂等/失败恢复、无 Prisma runtime/import/dependency、Zod/drizzle-zod DTO 入口覆盖、普通测试回滚及并发/HTTP/提交例外的清理证据 |
| 6 SSO 独立化 | 拆分 SSO package、独立数据库/连接/配置/测试/CI；将 Calendar 对 AuthAuditEvent 的跨域访问改为批准的 Outbox/Receipt 管线 | 当前单 package/单 PostgreSQL；Calendar 仍读写 AuthAuditEvent；4 个 Calendar 身份引用跨域指向 User | 依赖阶段 1/2/4/5 的边界、主体 ID 与逻辑引用契约；不得在 WP0 拆库 | 独立 DB 无跨库事务；Outbox/Receipt 幂等、重试、恢复、审计完整性通过集成测试 |
| 7 Calendar 子应用 | 将 Calendar 业务表、服务、页面/API、配置和测试迁入独立应用边界 | 5 张 Calendar 候选表；Calendar 页面/API 与 SSO 身份/审计有当前耦合 | 依赖阶段 1 package 边界及阶段 6 SSO 契约；WP0 不移动业务代码 | Calendar 可独立构建、测试、部署；仅通过稳定 SSO/授权/审计契约交互 |
| 8 PDP / PEP 多租户授权 | 建立统一 PEP/PDP、AuthorizationIntent 多阶段状态机、Execution Fence、租户/对象/字段范围与撤权竞态控制 | 39 API operations、9 Server Component reads outcome 均 pending；9 个 operations 有真实 Next.js HTTP integration evidence，其余 30 个无直接 HTTP integration evidence；9 个 Server Component reads 分布于 6 个页面，仅由 calendar-data / account-page-audit 两个 service-level integration files 提供证据，尚无直接 Server Component render/serialized DTO test；未确认统一运行时 PEP adapter；部分 admin route 直接检查 ADMIN role snapshot | 依赖阶段 2 身份/租户模型、阶段 6/7 应用边界；WP0 只追踪入口与调用链，不实施 PEP | 所有受保护入口走统一 PEP；拒绝/撤权/并发/重放/对象替换/字段范围有完整测试与审计，所有 API/read outcomes 逐项闭环 |
| 9 管理后台治理 | 统一管理操作的授权、审批策略、审计事件、只读审计查询和高风险操作控制 | 6 个 admin route files 的 10 个 operations 直接检查 ADMIN snapshot；管理页面有角色快照控制 | 依赖阶段 2 授权模型与阶段 8 PEP；不得在 WP0 改管理 API | 管理操作目录、权限策略、审计与高风险控制完整；无直接绕过 PEP 的入口 |
| 10 集成、安全验收与部署 | 建立完整 E2E/三层 coverage gates；修复生产双角色、环境变量、SMTP/key mount、管理员初始化；加固备份/恢复与演练 | 25 unit / 27 integration / 0 E2E；全局 100% coverage 未证明；Ubuntu/Compose 与 Drizzle 双角色契约不兼容；Compose app 仅注入 NODE_ENV/PORT/DATABASE_URL/ADMIN_EMAIL/ADMIN_PASSWORD，缺 MIGRATION_DATABASE_URL、DATABASE_ENVIRONMENT、SMTP_*/APP_URL/AUTH_KEY_FILE mount/AUTH_TRUSTED_CLIENT_IP_HEADER/密码重置策略；Dockerfile 无 NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY build ARG；deploy 默认 calendar_user 与 runtime/migrator 双角色契约不一致；备份仅本地 gzip，缺加密/异地/演练 | 依赖阶段 1–9 的稳定架构和应用；WP0 只记录部署/coverage/backup 证据，不改生产部署链路 | 业务流程 E2E 与覆盖门禁达到批准目标；Compose/Ubuntu 注入与 Drizzle 双角色、SMTP/APP_URL/key mount/public build key、最小权限初始化及备份恢复演练全部通过 |

上述清单是十阶段既有计划的阶段待办分流视图，不是新的阶段矩阵或平行状态系统。后续每项整改仍须回填既有中央矩阵与 GOV ID；没有适用 GOV ID 的项目先标注“待关联既有要求/待审批新增要求”，不得伪造 ID。

### 27.3 API / Server Component 第二轮只读复核

- API 资产仍为 31 个 Route Handler / 39 个 HTTP operations；绝大多数有请求体/查询参数的 JSON 输入采用 Zod safeParse。/api/account/avatar 的 multipart 输入由自定义 parseAvatarFormData 解析，不是 Zod schema；无 body 操作不构成缺陷。
- account/auth 路由主要使用 session context；admin 路由仍有直接 user.role === ADMIN 检查，尚不能视为统一 PEP。当前 integration tests 的 service/DB/audit 断言不能自动证明全部 39 个 HTTP route response 分支。
- 9 个 Server Component read entries 分布于 6 个页面：app/calendar/[year]/page.tsx、app/calendar/[year]/festivals/page.tsx、app/admin/china-festivals/page.tsx、app/admin/festivals/page.tsx、app/admin/holidays/page.tsx、app/account/page.tsx。页面已有身份/角色检查与 audit-aware service/read path；account page 有独立 access audit integration test。
- 39 API operations 与 9 Server Component reads 的 outcomeCoverageStatus 均保持 pending，直到逐项具备成功、拒绝、失败、审计失败、回滚/重试/幂等/并发及 HTTP/DTO 结果证据。此项后续整改归阶段 8（PEP/outcome），管理 API 直接角色快照治理归阶段 9；WP0 只完成入口与证据映射。

### 27.4 本轮 CI 证据

- 最新 HEAD：8e05e7c6b59337752cfd8577eb464b8cc44f78f3。
- PR #72 CI run 52049319040：completed / success；Shared CI job 160936333580 全部步骤 success，包括 traceability、typecheck、Drizzle lifecycle、空库 baseline、deploy idempotency、ACL、rollback/retry、历史 Prisma archive integrity、无物理 FK/trigger、Unit + PostgreSQL integration、post-test cleanup、Next.js production build。
- Push CI run 52049313443：success。
- PR #72 保持 Open / Draft / Unmerged；未合并、未改变 Draft 状态、未重写历史。

### 27.5 当前边界结论

WP0 继续 IN_PROGRESS（本节形成时的历史中间状态；正式关闭见第 34 节）。本节把“WP0 只记录证据、后续整改回到目标阶段待办”固化为本项目执行规则，并把已发现事项分流到十个阶段。下一步只继续 WP0 证据缺口（逐用例 callsite/cleanup ledger、逐 operation/read outcome 证据、维护脚本与环境变量 consumer map、表/列/逻辑引用语义）；不得为了清空 WP0 而提前实施上述阶段整改。阶段 1 G0 与全部十阶段 50 个 G0–G4 单元继续 NOT_STARTED。


### 2026-12-27：ADR-029 / GOV-GOVERNANCE-003 文档基线 CI 验证

- ADR-029 与 GOV-GOVERNANCE-003 已纳入全局决策登记册、全局索引、需求治理生命周期、十阶段规范、AGENTS、中央追踪矩阵、治理闭环与文档生命周期登记册。
- 文档基线提交：`d061cae775a7741ab4861f0a97a024bcb495cb9f`；第一次 PR CI 在 traceability gate 暴露状态字段契约缺失。提交 `353e45e942dc6672739be8fdbd5c91af2e3e73d3` 修正后，检查器指出待验证状态中不应出现 `CI_VERIFIED` token。最终在 `d147059607910d2a62e7d34f254cfd74dc3bad4d` 将实现/验证缺口如实声明为 PENDING，未修改或放宽检查器。
- 最终 PR CI Run `52051765487` / Job `160944238389`：42/42 steps success；Push CI Run `52051761823` success。覆盖 traceability、document registry、Typecheck、Drizzle lifecycle、空库 baseline、ACL、rollback/retry、Unit + PostgreSQL integration、cleanup 与 Next.js production build。
- GOV-GOVERNANCE-003 当前 G0/G1/G2 文档基线有 CI 证据；G3 自动处置门禁代码与 100% coverage 测试已接入现有 Shared CI；当前待本次 PR CI 正负向验证，不能提前标记 CI_VERIFIED。


## 28. Integration 测试逐文件/逐测试入口第二轮证据台账（2026-12-27）

本节记录测试声明数量、fixture/事务路径类别和已知清理语义。测试声明数来自对当前分支 27 个 `.integration.test.ts` 文件的逐文件源码扫描；不是覆盖率数据，也不等同于每条测试的事务回滚证明。

| Integration 文件 | 测试声明数 | WP0 观察到的执行路径 | 需要保留/复核的语义 |
|---|---:|---|---|
| account-devices-audit | 3 | 回滚 fixture / withUser helper | 每个测试均在 withUser 或显式 rollback wrapper 内执行 |
| account-page-audit | 3 | 回滚 fixture / withUser helper | 每个测试均回滚；审计失败 fail-closed |
| account-profile-audit | 5 | 回滚 fixture / withUser helper | 每个测试均回滚；头像/资料写入与审计失败原子性 |
| account-registration-audit | 1 | 回滚事务 | 注册、默认日历设置和审计同事务 |
| audit-ledger-immutability | 1 | 回滚事务 + savepoint | 通过权限拒绝断言验证不可变性；savepoint 失败不污染外层事务 |
| auth-persistence | 29 | 混合：rollback fixture、committed fixture、直接 pool transaction | 锁等待、并发撤销/创建、限流和 key rotation 需要真实提交/跨连接语义；部分路径用 finally 清理 |
| auth-session-version | 2 | 混合：1 rollback、1 committed | User 行锁与 credential 变更竞争使用真实事务并 finally 清理 |
| calendar-data | 26 | 混合：rollback users + committed users | 4 个年度安排/法定规则并发导入/启用场景使用 committed fixture；普通业务/审计路径回滚 |
| device-enrollment-challenge | 7 | 回滚 fixture helper | helper 内部使用 withRollbackTransaction；测试内 savepoint 用于约束拒绝断言 |
| device-enrollment-finish | 7 | 混合：6 rollback、1 committed | 单挑战并发完成必须跨连接观察；committed fixture finally 清理 |
| device-enrollment-issuance | 7 | 混合：5 rollback、2 committed | 并发签发、并发 logout/签发需要真实提交；finally 删除用户 fixture |
| login-failure-audit | 2 | 回滚 fixture / withUser helper | 成功和 audit storage failure 路径均回滚 |
| login-logout-audit | 3 | 回滚 fixture / withUser helper | 登录/登出与 audit failure 原子性 |
| opaque-account-recovery-completion | 6 | 混合：rollback fixture + committed fixture | 锁顺序/并发单次消费用真实提交与显式清理；普通失败/跨 owner 路径回滚；fixture(tx) 会绑定传入 tx |
| opaque-account-recovery-email | 7 | 混合：5 rollback、2 committed | 并发确认/并发 start 使用 committedFixture，并在 finally cleanup；普通流程回滚 |
| opaque-auth-session | 2 | 回滚 fixture / withOpaqueUser helper | helper 内部使用 withRollbackTransaction |
| opaque-login-completion | 1 | committed fixture + finally cleanup | 完整 OPAQUE login completion 真实持久化路径，不应强制外层 rollback |
| opaque-login-http | 1 | committed fixture + HTTP 子进程 + finally cleanup | 真实 Next.js HTTP/cookie 行为及进程清理；不应改成事务回滚测试 |
| opaque-login-state | 1 | 混合：rollback wrapper + committed transaction path | 单测试同时包含普通事务与跨连接路径；finally 清理真实提交 fixture |
| opaque-protocol | 4 | 纯协议，无数据库 | 不需要 DB rollback |
| opaque-recovery-code-consumption | 7 | 混合：6 rollback、1 committed | 并发消费使用 committed fixture / closeFixture；普通消费与审计失败回滚 |
| opaque-recovery-code-store | 6 | 混合：5 rollback、1 committed | 并发 proof rotation 使用 committed fixture；finally 删除用户 fixture |
| opaque-recovery-registration | 4 | 混合：3 rollback、1 committed | 并发 registration start 使用 committed fixture / finally cleanup |
| opaque-registration-challenge | 6 | 混合：4 rollback、2 committed | 并发 start/finish 使用 withUsers committed fixture 并 finally 清理；普通路径回滚 |
| password-credential-audit | 4 | 回滚 fixture / withLegacyCredential helper | helper 内部使用 withRollbackTransaction |
| password-reset-email-control | 4 | 混合：rollback + committed control reset + no-DB guard | 并发预算与 SMTP breaker 使用真实全局控制记录并 resetControl；失败分支回滚；无 DB 场景验证 fail-closed |
| password-reset-request-audit | 1 | 回滚事务 | 请求审计泛化与身份/token 脱敏 |

- 合计：27 个文件、150 个测试声明。
- 24/27 文件存在 rollback helper 路径；该数字仅是文件级指标。以上混合文件证明同一文件中可同时存在 rollback 和 committed 场景，因此不得用 24/27 推导“所有测试已回滚”。
- 3 个无 rollback helper 的文件是 opaque-login-completion、opaque-login-http、opaque-protocol；分别是 committed login fixture、真实 HTTP 子进程/数据库 fixture、纯协议测试。它们有各自正确的生命周期策略，不构成自动整改项。
- 15 个文件直接导入共享 Drizzle runtime pool；另有 10 个文件仅 type-import DB 类型。直接 pool 使用必须区分 fixture setup/cleanup、并发/锁场景、事务外断言和 rollback wrapper 内事务，不能仅凭 import 认定绕过 rollback。
- 本轮是源码路径证据审查，不代表清理在断言失败、进程被终止或数据库连接中断时已全部得到证明。剩余 WP0 只继续核对 cleanup failure/interruption paths、fixture owner 和每个测试的业务结果断言；发现需要改造的行为登记到对应阶段，不在 WP0 批量重写测试。


## 29. Maintenance / operator script source-level evidence review（2026-12-27）

本节为 WP0 只读源码核验，不执行任何维护脚本，不连接或修改数据库，不初始化密钥、不触发部署/备份/恢复。审查对象包括 package.json 命令入口，以及 assert-database-target、maintenance-db-target、backup-db、restore-db、deploy-ubuntu、provision-database-roles、reset-drizzle-database、seed-admin、seed-china-festivals、seed-drizzle-system-data、init-auth-key-file、check-auth-key-file 等脚本。

### 29.1 已由源码直接确认的保护行为

- package scripts 对 db:init/reset/deploy/studio、seed-admin/reference、auth key registry/test-account 等命令设置了显式 guard 前置入口；assert-database-target.ts 会连接目标库核验 current_database，并可核对 DATABASE_EXPECTED_SERVER_ADDRESS。
- reset-drizzle-database.ts 再次调用 validateDatabaseTarget(..., "reset")，在事务内核对数据库身份，并显式拒绝 production；但这是目标保护，不是独立操作者审批/审计证据。
- provision-database-roles.mjs 要求 runtime/migration/admin URL 指向同一数据库、runtime/migrator 使用专用角色，并对 development 限制 loopback、production 要求精确数据库名确认；尚未看到可信操作者身份、变更单和独立审计记录。
- seed-china-festivals.ts 与 seed-drizzle-system-data.ts 都先校验 seed-reference target，并使用幂等 upsert / singleton check；这证明了目标 guard 和数据初始化幂等性，不证明操作者审计完整。
- init-auth-key-file.ts 要求绝对规范路径、非 root 专用服务账号、目录归属与严格权限、拒绝覆盖、文件创建使用 O_EXCL/O_NOFOLLOW；检查输出不包含密钥材料。check-auth-key-file.ts 只报告 provider health/provider 类型，不打印密钥内容。

### 29.2 已确认的维护风险与差距（只记录，不在 WP0 修复）

- backup-db.sh 当前创建本地 backups/ 并以 gzip 输出 pg_dump，文件权限 0600、目录权限 0700；源码未见加密、异地副本、签名/manifest/checksum、保留策略、备份完成后的可恢复性验证或独立操作审计。风险与验收归阶段 10。
- restore-db.sh 有交互式 RESTORE 确认并在恢复前重建 public schema，但源码未见备份 manifest/checksum 验证、来源/目标环境强绑定、恢复前快照、恢复后完整性验证、恢复演练记录或独立审计。此脚本具有破坏性，WP0 不执行；风险与验收归阶段 10。
- deploy-ubuntu.sh 以 root/sudo 执行，生成/覆盖 .env 并运行 Docker/部署流程；脚本中写入 AUTH_TRUSTED_CLIENT_IP_HEADER，但既有 Compose 注入矩阵已记录 app 容器未透传该变量。部署身份、变更 ID、制品 digest、独立审计和配置差异仍需完整证据；整改归阶段 10。
- seed-admin.ts 使用 registerSchema.safeParse 和 validateDatabaseTarget("seed")，但对相同邮箱执行 upsert 时会更新 passwordHash 并将 role 设为 ADMIN。该行为需要正式管理员初始化/恢复审批语义，不能将被创建的管理员视为操作者；归阶段 9/10 的待办清单，不在 WP0 调整。
- provision-database-roles.mjs 有目标一致性与角色约束，但其角色 DDL 和权限变更尚无可信 operator/run/change record；归阶段 10。
- assert-database-target.ts 的连接核验及错误处理不等同于完整维护审计；target guard、操作审计和审批是不同控制，不可相互替代。

### 29.3 WP0 分流结论

- 已完成：上述 12 个入口/脚本的源码级保护行为与显著风险记录；无脚本被执行，无数据库/文件/密钥/部署状态被修改。
- 仍属 WP0 证据工作：对其余维护脚本逐项核对调用链、目标保护、权限、敏感输出、幂等性、失败/中断语义，并把 44 项 machine catalog 与源码逐项交叉验证。
- 阶段 9：管理员初始化/提权操作的权限、审批、审计与恢复语义。
- 阶段 10：备份/恢复、部署、数据库角色 provisioning、维护命令独立审计、运行记录、加密/校验/恢复演练。
- 不得为了关闭 WP0 而在当前阶段实现上述维护审计、备份/恢复加固或部署修复；只需让证据、责任阶段、风险与验收条件可追踪。



## 30. Maintenance catalog second-pass source evidence（2026-12-27）

本节继续执行 WP0 证据盘点，不运行这些脚本、不访问本地测试数据库、不修改密钥文件或 PostgreSQL。

### 30.1 只读审计与治理门禁

- `audit-auth-key-registry.ts`：读取 KeyProvider 的 key inventory、active KEK ID 与数据库元数据，调用 `auditKeyRegistry` 比较一致性；未发现密钥材料输出。它使用 deploy target validation，但该验证不等同于操作者审批/执行审计。
- `assert-audit-ledger-privileges.mjs`：要求 `DATABASE_URL` 使用 `calendar_runtime`，检查 AuthAuditEvent owner、runtime/migrator 权限、role membership、PUBLIC ACL 和 UPDATE/DELETE/TRUNCATE 权限；属于 PostgreSQL ACL catalog gate，不是维护操作审计。
- `assert-no-physical-foreign-keys.ts`：仅接受显式 test 环境，校验连接后的数据库身份，再检查 FK 与 user-defined triggers；不写业务数据。
- `audit-database-policy.ts`：扫描 Drizzle schema 与历史/新增 SQL migration 的关系、FK、trigger/function 声明；strict mode 才把新违规作为失败；它是静态源代码检查，不证明运行库状态（运行库由独立 catalog gate 验证）。
- `export-postgres-catalog.mjs`：要求 DATABASE_ENVIRONMENT=test 且 DATABASE_URL 与 AUTH_PERSISTENCE_TEST_DATABASE_URL 完全相同，数据库名以 _test 结尾；导出 schema/table/column/enum/index/constraint/trigger 元数据，且检测到物理 FK 或 user trigger 会失败。输出可能包含数据库结构元数据，应按测试工件管理，不包含业务行数据。
- `cleanup-test-audit-triggers.mjs`：仅在明确 test 环境、runtime/migration URL 与专用角色匹配、目标与测试 URL 相同的情况下删除固定命名的临时测试 trigger/function；无测试 URL 时退出。此脚本有 DDL 删除能力，但限制在隔离测试库。
- `check-document-governance.mjs`、`check-document-registry.mjs`、`check-audit-operation-catalog.mjs`、`check-requirements-traceability.mjs`、`check-transaction-network-boundary.mjs`：均为仓库静态治理检查；其结论受规则覆盖范围约束，不能代替运行时行为与业务结果验证。

### 30.2 OPAQUE / 测试工具与密钥操作

- `register-auth-key-metadata.ts`：从 KeyProvider 读取 key metadata，在 serializable DB transaction 中锁定并比对现有 registry，只插入缺失记录；发现 key-file / DB lifecycle 不一致时失败，不自动修复现有状态。它会修改数据库，必须保留 operator/run audit 待办（阶段 10）。
- `init-opaque-server-setup.ts` 与 `init-opaque-dummy-record.ts`：验证 key-file 结构、比较 SHA-256 防并发覆盖、原子替换受保护 key file，并拒绝覆盖已有 key；setup 脚本会打印公开 server public key（不是私钥）。两者属于一次性敏感密钥初始化，不应纳入普通 CI 或无审计人工操作。
- `seed-opaque-test-account.ts`：严格要求 DATABASE_ENVIRONMENT=test、DATABASE_URL 与 AUTH_PERSISTENCE_TEST_DATABASE_URL 完全相同、数据库名 calendar_auth_test 且 host 为 loopback；只创建新用户/OPAQUE credential，不复用或覆盖既有用户。**脚本会把测试账号 email 与随机/配置 password 打印到 stdout**；若 CI 或终端日志被持久化/共享，存在测试凭据泄露风险。此项不在 WP0 修改，记录到阶段 10 的测试凭据输出与日志保留整改清单；禁止使用真实账号或真实密码。
- `stress-opaque-malformed-input.ts`：对 OPAQUE 七个 client/server entrypoints 进行每入口 5,000 次畸形输入测试，含子进程隔离、RSS 上限和超时保护；属于耗时测试工具，不证明浏览器端到端、WASM 恢复或生产负载安全。
- `run-integration-tests.mjs` 与 `integration-test-runner.mjs`：测试 runner 编排集成测试及清理；实际失败/中断语义由 runner 专项单测和 CI 验证。测试清理能力不等同于每个业务用例都在事务内回滚。
- `verify-drizzle-baseline.mjs` / `verify-drizzle-forward-migration.mjs`：使用隔离测试 PostgreSQL 验证空库基线、前向 migration 与失败恢复语义；属于 CI/test harness，不是生产数据库迁移操作。

### 30.3 本轮发现的边界与整改分流

- 测试账号脚本向 stdout 输出密码：阶段 10（测试凭据与日志安全），验收要求为默认不输出可复用密码/秘密，测试只使用一次性 fixture secret，日志扫描与 CI 验证无 secret 泄露。
- Key metadata 注册、key-file 初始化与 dummy/setup 初始化缺少独立可信 operator/change/run audit 的证据：阶段 10；不得把目标保护或文件原子写入当作审计完成。
- 测试 trigger 清理、catalog export、OPAQUE test fixture 都有测试环境隔离保护；仍需验证调用入口与 CI job 权限边界，不应在生产运维流程中复用。
- Drizzle baseline/forward migration harness 已有 CI 证据；正式 schema authority、完整 Prisma 运行时代码剥离与历史迁移处置仍归阶段 5 的正式 G0–G4，不在 WP0 提前启动。
- 静态治理脚本的扫描覆盖边界、误报/漏报和规则单测属于证据；规则增强只有在对应阶段治理设计批准后再实施。

### 30.4 证据完成范围

本轮新增核验覆盖 catalog 中的静态审计门禁、数据库 catalog export/cleanup、OPAQUE key/fixture 工具、Drizzle migration harness 与文档治理脚本。此为源码层观察，不等于运行时执行验证。维护 catalog 的生产操作状态保持原值；未将任何 `unverified` 条目升级为 `verified`。


### 2026-12-27：WP0 governance validator maintenance inventory 对齐

- `scripts/lib/wp0-remediation-disposition-policy.mjs` 已登记为 `repository-validation / read-only / auditRequired=false`；CI 不允许 scripts tree 与 machine catalog 不一致。
- 当前 scripts / maintenance catalog 为 45/45（17 unverified、21 read-only、7 test-only）。该 helper 不访问数据库、不产生外部副作用、不接触受保护业务数据。


### 2026-12-27：ADR-029 / GOV-GOVERNANCE-003 G3 门禁验收

- G3 gate 已通过：PR Run `52054406375` / Job `160952724189` 43/43 steps success；Push Run `52054401492` success。
- 100% policy coverage、WP0 十阶段 backlog completeness、证据/依赖/验收字段、WP0 未关闭时禁止业务实现、WP0 关闭后要求某阶段 G4 IN_PROGRESS 等检查均已接入现有 Shared CI。
- WP0 仍只记录证据和整改分流；不得为完成 WP0 提前实施阶段 1–10 的任务。十阶段 50 个 G0–G4 单元仍全部 NOT_STARTED。


## 31. Environment-variable consumer / validation / deployment cross-check（2026-12-27）

本节为第一轮源码交叉核验，仅记录已直接检查的消费者和部署注入差异；不把 TypeScript ambient declaration 当作运行时校验，也不在 WP0 修复部署配置。

### 31.1 已确认的消费者与保护语义

| 变量/变量组 | 已检查消费者 | 源码证据与约束 |
|---|---|---|
| `DATABASE_URL` / `DATABASE_POOL_MAX` | `lib/db/client.ts` | 缺少 URL 时使用不可连接 sentinel，避免隐式连到真实数据库；pool max 必须为 3–5，进程内不可变。 |
| `MIGRATION_DATABASE_URL` | `drizzle.config.ts`、`lib/database-target.ts` | Drizzle CLI 缺失时使用不可连接 sentinel；reset/deploy 必须使用 `calendar_migrator`，与 `calendar_runtime` URL 指向同一 server/database。 |
| `DATABASE_ENVIRONMENT`、`AUTH_PERSISTENCE_TEST_DATABASE_URL`、reset/seed confirmation、expected server address | `lib/database-target.ts`、`scripts/assert-database-target.ts`、角色 provisioning / test fixture | 数据库操作要求显式环境；development 限 loopback；test seed 要求 `*_test` 且 URL 精确匹配；可选 server address 核验；production destructive/role 操作有精确名称确认。 |
| `DATABASE_ADMIN_URL`、`DATABASE_ROLE_PROVISION_CONFIRMATION` | `scripts/provision-database-roles.mjs` | 仅 role provisioning 使用；要求 runtime/migrator/admin 连接身份分离、同一目标库和管理员角色能力；production 需要数据库名确认。 |
| `AUTH_KEY_FILE` | `lib/security/key-provider-factory.ts`、key init/check/test-account scripts | 认证 key 操作必需；不允许运行时回退到开发密钥；初始化要求非 root 专用服务账号、目录/文件权限和拒绝覆盖。 |
| `APP_URL`、`SMTP_*` | forgot-password / OPAQUE recovery routes、`lib/password-reset-email.ts` | APP_URL 缺失时拒绝构造邮件链接；SMTP host/port/user/pass/from 必须完整且端口合法；secure 按显式配置或 465 默认推导。 |
| password-reset budget / failure / circuit / probe lease | `lib/security/password-reset-email-control.ts` | 运行时逐项验证正整数、安全整数和上限；默认值分别 100、5、300000ms、60000ms。 |
| `AUTH_TRUSTED_CLIENT_IP_HEADER` | `lib/security/client-ip.ts` | 只有精确配置 `x-real-ip` 才读取该 header；其他值均返回 unknown，不信任任意 forwarding header。 |
| `OPAQUE_PROTOTYPE_ENABLED`、`NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY` | OPAQUE API route、`components/opaque-registration-prototype.tsx` | API 仅在开关精确为 true 时开放；浏览器组件要求构建时公钥 pin 且验证服务端返回公钥一致。 |
| `NEXT_DIST_DIR` | `next.config.ts` | 仅用于隔离 HTTP integration test 的 Next.js build directory；默认 `.next`。 |
| `POSTGRES_*`、`ADMIN_*`、`APP_DOMAIN`、`ADMIN_INITIALIZED` | `docker-compose.yml`、`scripts/deploy-ubuntu.sh` | Compose DB 服务使用 POSTGRES_*；app 当前仅注入 DATABASE_URL / ADMIN_EMAIL / ADMIN_PASSWORD；deploy 脚本负责生成 .env 与首次管理员状态。 |

### 31.2 已由源码复核的部署注入缺口（分流阶段 10）

- `docker-compose.yml` 的 app 环境未传入 `MIGRATION_DATABASE_URL` 和 `DATABASE_ENVIRONMENT`，但 `scripts/deploy-ubuntu.sh` 在容器中调用 `pnpm run db:deploy`；该命令通过 target guard 要求两者均显式存在，并使用 migrator 身份。当前部署链路存在配置契约不一致风险。
- Compose app 未注入 SMTP、`APP_URL`、`AUTH_KEY_FILE`、`AUTH_TRUSTED_CLIENT_IP_HEADER`、password-reset policy 和 OPAQUE/device prototype flags；deploy 脚本虽写入 `AUTH_TRUSTED_CLIENT_IP_HEADER=x-real-ip`，但 Compose 未透传。
- Compose 未挂载 `AUTH_KEY_FILE` 所指向的宿主机 key file；Dockerfile 未声明 `NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY` build arg。若生产/预生产启用相关能力，当前配置无法证明密钥文件可用或浏览器公钥 pin 已按预期进入 build。
- 以上属于部署契约、secret mount、build-time public configuration 和运行时变量注入问题；不在 WP0 修改。阶段 10 验收需覆盖最小权限、环境变量完整性、密钥挂载权限、build-time/public key 一致性、SMTP 连通与 trusted proxy 行为。

### 31.3 环境变量 consumer / validation / injection 盘点完成与整改分流

- [x] 已交叉核对 .env.example 23 项、8 项 DB/operator/test-only variables、Compose/deploy/build/CI-only 与 ambient/process variables 的消费者、默认值、运行时验证、secret scope 和注入位置。
- [x] 已将 DATABASE/MIGRATION 双身份、AUTH_KEY_FILE、APP_URL/SMTP、password-reset policy、trusted proxy、OPAQUE/device flags、test-only variables、observability metadata、Compose/Docker build args 与 operator confirmation 分组记录在 31.1/31.4。
- [x] 已识别的部署注入缺口和 feature-flag 差异均有阶段归属：设备登记服务端开关语义归阶段 2；Compose/Ubuntu/Docker/secret mount/SMTP/backup/operator audit 归阶段 10；不在 WP0 修复。
- [x] ambient typing 与真实 runtime consumer 已区分；无消费者/平台注入的变量不推断为业务配置。

本节 WP0 证据映射完成；未来配置变化在对应阶段或配置变更 PR 中更新，不构成 WP0 未完成项。

### 31.4 第二轮逐项 consumer 复核与未完成变量分流

- DEVICE_ENROLLMENT_PROTOTYPE_ENABLED：app/account/page.tsx 仅把布尔值传给 components/account-settings.tsx；app/api/auth/device-enrollment/start/route.ts 与 finish/route.ts 均不读取该 flag。lib/security/device-enrollment.ts 另以 NODE_ENV=production 拒绝 origin。服务端是否必须同时检查 prototype flag、关闭时的 HTTP/审计语义，归阶段 2 冻结；WP0 不修改 route。
- AUTH_TRUSTED_CLIENT_IP_HEADER：lib/auth-rate-limit.ts 将该值传给 lib/security/client-ip.ts；helper 只允许精确值 x-real-ip。deploy-ubuntu.sh 写入 x-real-ip，但 docker-compose.yml app environment 未透传；归阶段 10。
- DEPLOYMENT_ENVIRONMENT / OTEL_SERVICE_NAME / npm_package_version：lib/observability/logger.ts 消费；默认依次回退 NODE_ENV、carve-time-calendar、unknown。它们是日志资源元数据，不等于数据库环境校验；DB 操作仍由 lib/database-target.ts 单独验证 DATABASE_ENVIRONMENT。
- NEXT_DIST_DIR：next.config.ts 使用，隔离 HTTP integration test build directory；OPAQUE_HTTP_TEST_ENABLED：tests/opaque-login-http.integration.test.ts 控制真实 HTTP 子进程测试；OPAQUE_TEST_EMAIL/PASSWORD 与 OPAQUE_TEST_ALLOW_EXTERNAL_EMAIL 由 scripts/seed-opaque-test-account.ts 消费。
- DATABASE_ADMIN_URL / DATABASE_ROLE_PROVISION_CONFIRMATION：scripts/provision-database-roles.mjs；DATABASE_RESET_CONFIRMATION / DATABASE_SEED_CONFIRMATION：lib/database-target.ts；DATABASE_EXPECTED_SERVER_ADDRESS：scripts/assert-database-target.ts。均为 operator-only，不得注入 app service。
- ADMIN_INITIALIZED：仅 deploy-ubuntu.sh 首次管理员流程；POSTGRES_DB/USER/PASSWORD：Compose DB service 与 deploy 脚本；APP_DOMAIN：deploy 脚本生成 Caddy ingress 配置。它们不是 web app runtime feature flags。
- PATH 为 shell/process ambient；CI 由 lib/database-target.ts 用于 test-target guard；NEXT_TELEMETRY_DISABLED 由 Dockerfile/CI 使用。types/environment.d.ts 的 optional declarations 不替代 runtime validation。
- 以上仍是只读证据；DEVICE_ENROLLMENT flag 语义归阶段 2，Compose/Dockerfile/Ubuntu 环境注入归阶段 10。不得在 WP0 改 API、Compose、Dockerfile 或部署脚本。


## 32. API operation ↔ direct HTTP evidence 第二轮核验（2026-12-27）

- 当前 API catalog：39 operations / 31 unique Route Handler files；39/39 的 outcomeCoverageStatus 仍为 pending。Operation key、persisted、implementationStatus 和 audit event 定义不等于 HTTP outcome coverage 完成。
- 只找到一个真实 Next.js 子进程 HTTP integration file：tests/opaque-login-http.integration.test.ts。它使用独立 Next dev server、真实 HTTP/cookie、PostgreSQL fixture 和 finally cleanup；同一测试对以下 9 个 operations 有直接 HTTP 请求证据：POST /api/auth/login、POST /api/auth/register、POST /api/auth/forgot-password、POST /api/auth/reset-password、POST /api/auth/opaque/login/start、POST /api/auth/opaque/login/finish、PATCH /api/account/password、POST /api/account/opaque-recovery-codes、PATCH /api/account/profile。
- 证据强度有差异：login/OPAQUE login/reset/forgot/password mutation/recovery-code operations 包含业务成功或拒绝、cookie/session/DB/audit assertions；register 与 account profile 在该测试中只覆盖 oversized-body 413，不能当作完整业务成功覆盖。
- 已把该 HTTP test path 追加到上述 9 个 operation 的 config/audit-operation-catalog.json evidence 数组；没有改变任何 outcomeCoverageStatus，全部保持 pending。其余 30 operations 没有直接 HTTP integration evidence，当前 unit/service/DB tests 不能自动证明 route response contract。
- 9 个 Server Component reads 仍全部 pending；account page 有独立 access-audit integration test，其余页面的 audit-aware read/service tests 仍需逐 read 证明 actor/tenant/resource scope、missing/error、DTO minimization、audit failure 和 serialized output。
- 后续逐 operation/read 的全面 outcome proof 分流阶段 8；admin role snapshot 直接检查归阶段 9。WP0 只登记真实 HTTP 证据及其覆盖边界，不扩建 E2E、不改 API routes、不提前实施 PEP。


### 32.1 Server Component read evidence map

| 页面 | Catalog read entries | 当前 evidence | 结果状态 |
|---|---|---|---|
| app/calendar/[year]/page.tsx | calendar.settings.read；calendar.festivals.get | lib/calendar-bootstrap.ts；lib/calendar-drizzle.ts；tests/calendar-data.integration.test.ts | 两项均 pending；当前测试覆盖 service/DB/audit，不直接渲染 Server Component |
| app/calendar/[year]/festivals/page.tsx | calendar.settings.read；calendar.festivals.get | lib/calendar-bootstrap.ts；lib/calendar-drizzle.ts；tests/calendar-data.integration.test.ts | 两项均 pending；无直接 page-render assertion |
| app/admin/china-festivals/page.tsx | calendar.admin.chinafestivals.get | lib/calendar-drizzle.ts；tests/calendar-data.integration.test.ts | pending；页面级拒绝/序列化结果未形成独立证据 |
| app/admin/festivals/page.tsx | calendar.festivals.get；calendar.settings.read | lib/calendar-drizzle.ts；tests/calendar-data.integration.test.ts | 两项均 pending；页面级权限与 DTO 输出未完整覆盖 |
| app/admin/holidays/page.tsx | calendar.admin.holidayhistory.get | lib/calendar-drizzle.ts；tests/calendar-data.integration.test.ts | pending；页面级权限/审计失败/序列化结果未形成独立证据 |
| app/account/page.tsx | calendar.account.page.read | lib/security/account-page-audit.ts；tests/account-page-audit.integration.test.ts | pending；已有独立 access-audit service integration，但仍需页面输出与拒绝路径证明 |

- 合计 9 read entries / 6 unique pages / 2 distinct integration evidence files；9/9 outcomeCoverageStatus 保持 pending。
- 当前证据不能推导 Server Component render 成功、HTTP/HTML/DTO 序列化、tenant/resource scope、missing/error/audit-failure 分支已全覆盖。Admin pages 的直接 ADMIN role snapshot 检查另分流阶段 9；统一 PEP/read outcome 归阶段 8。
- WP0 仅完成页面、read key、service/test evidence 和缺口登记；不新增 render harness、不改页面、不提前实施 PEP。
 

## 33. Logical reference field candidates — schema-level second pass (2026-12-27)

- 从 7 个 Drizzle schema 模块静态核对 24 张表，识别 31 个候选逻辑引用字段，分布于 19 张源表；其余 5 张表没有对其他表的 ID 引用字段。
- 所有已检查 Drizzle table definitions 的 `.references()` 数量为 0；当前无物理 FK 由 CI catalog gate 再次验证。该事实只说明 schema 没有声明 FK，不代表业务层引用完整性已证明。

| 源表 | 字段 | schema 类型 / nullability | 候选目标 |
|---|---|---|---|
| UserCredential | userId | uuid NOT NULL | User.id |
| AuthDevice | userId | uuid NOT NULL | User.id |
| AuthSession | userId | uuid NOT NULL | User.id |
| AuthSession | deviceOwnerId | uuid NULL | User.id |
| AuthSession | deviceId | uuid NULL | AuthDevice.id |
| DeviceEnrollmentChallenge | userId | uuid NOT NULL | User.id |
| DeviceEnrollmentChallenge | sessionId | uuid NOT NULL | AuthSession.id |
| AuthKeyRotation | oldKekId | varchar(80) NOT NULL | OpaqueServerKeyVersion.id |
| AuthKeyRotation | newKekId | varchar(80) NOT NULL | OpaqueServerKeyVersion.id |
| OpaqueAccountRecovery | userId | uuid NOT NULL | User.id |
| OpaqueAccountRecoveryToken | recoveryId | uuid NOT NULL | OpaqueAccountRecovery.id |
| OpaqueRecoveryCode | userId | uuid NOT NULL | User.id |
| OpaqueRecoveryCode | consumedByRecoveryId | uuid NULL | OpaqueAccountRecovery.id |
| OpaqueRecoveryRegistrationChallenge | userId | uuid NOT NULL | User.id |
| OpaqueRecoveryRegistrationChallenge | recoveryId | uuid NOT NULL | OpaqueAccountRecovery.id |
| RecoveryChallenge | userId | uuid NOT NULL | User.id |
| RecoveryChallenge | sessionId | uuid NOT NULL | AuthSession.id |
| RecoveryChallenge | deviceId | uuid NOT NULL | AuthDevice.id |
| SecureChannel | userId | uuid NOT NULL | User.id |
| SecureChannel | sessionId | uuid NOT NULL | AuthSession.id |
| SecureChannel | deviceId | uuid NOT NULL | AuthDevice.id |
| AuthAuditEvent | userId | uuid NULL | User.id |
| AuthAuditEvent | sessionId | uuid NULL | AuthSession.id |
| AuthAuditEvent | deviceId | uuid NULL | AuthDevice.id |
| OpaqueLoginState | userId | uuid NOT NULL | User.id |
| OpaqueRegistrationChallenge | userId | uuid NOT NULL | User.id |
| PasswordResetToken | userId | uuid NOT NULL | User.id |
| CalendarSettings | userId | uuid NOT NULL | SSO User.id |
| CustomFestival | userId | uuid NOT NULL | SSO User.id |
| StatutoryRuleSet | importedById | uuid NOT NULL | SSO User.id |
| AnnualHolidaySchedule | importedById | uuid NOT NULL | SSO User.id |

- Calendar → SSO 的 4 个跨域字段是 CalendarSettings.userId、CustomFestival.userId、StatutoryRuleSet.importedById、AnnualHolidaySchedule.importedById，均指向 SSO User.id；物理拆分后不得依赖跨库事务或外键，具体稳定契约归阶段 4/6。
- AuthAuditEvent 的 userId/sessionId/deviceId 均 nullable，且 Calendar 当前读写该 SSO-owned table；跨库审计应使用批准的 Authorization & Audit Execution Pipeline / Outbox-Receipt，归阶段 6/8，不在 WP0 改写。
- AuthSession.deviceId/deviceOwnerId 与 OpaqueRecoveryCode.consumedByRecoveryId 是 nullable logical refs；AuthAuditEvent 的三个引用也是 nullable。其空值语义、删除/撤销后的保留策略、历史记录一致性仍需服务层调用链核验。
- 当前表格只证明 schema-level source field/type/nullability 与候选目标；尚未证明每个写入入口、读取 join/filter、tenant scope、对象归属、删除/撤销、并发竞态、raw SQL 和错误/审计语义。所有这些后续整改归阶段 4；WP0 继续只补证据，不实施引用校验。

## 34. WP0 关闭验收记录（2026-12-27）

### 34.1 关闭依据与当前快照

- WP0 状态：**CLOSED**。关闭仅代表证据盘点、事实核验、差距识别与整改分流完成；不代表后续阶段整改、业务 outcome coverage 或全局测试覆盖率已完成。
- 核验 HEAD：`184d285ba33a969be4469d1c95272294e1767aef`；Git tree 580 entries / 463 blobs；45 scripts；4 workflows。
- 资产范围：31 Route Handler / 39 API operations；52 test/spec（25 unit、27 integration）/ 150 integration test declarations / 0 E2E；3 test helpers；13 page/layout（12 Server Components + 1 Client Component）；10 Client Components / 27 API fetch call sites；24 Drizzle tables（5 Calendar / 19 SSO/Auth candidates）；31 logical-reference field candidates / 19 source tables；72 drizzle-zod schemas；2 Drizzle SQL migrations；28 historical Prisma SQL migrations in read-only archive；45 maintenance catalog entries；23 .env.example declarations + 8 DB/operator/test-only variables。
- 数据库约束证据：当前 Drizzle baseline 的 PostgreSQL CI catalog gate 已验证无物理 foreign keys / user-defined triggers；历史 Prisma SQL archive 通过完整性校验。该证据不代替后续 schema 演进和业务逻辑引用验收。

### 34.2 各域证据与边界

- 测试：52 个 test/spec 文件已完成文件级静态审查；27 个 integration 文件按 150 个测试声明建立事务/fixture/提交/HTTP/并发/纯协议分类。24/27 rollback helper 是文件级事实，不宣称每条测试均回滚。runner 双失败/spawn/子进程 signal termination 语义已有专项测试与 CI；runner 自身被外部强制终止的清理仍未证明，分流阶段 5/10。
- API：31 routes / 39 operations 已映射请求方法、主体来源、对象/字段授权入口、service/audit 调用链与 HTTP 证据强度。9 operations 有真实 Next.js HTTP test evidence，其中 register/profile 仅证明 oversized-body 413；其余 30 operations 无直接 HTTP integration evidence。39/39 outcomeCoverageStatus 保持 pending，分流阶段 8；admin role snapshot governance 分流阶段 9。
- Server Components：13 page/layout、9 read entries / 6 pages 的身份、数据读取、service/test evidence 与缺口已登记。9/9 outcomeCoverageStatus 保持 pending，分流阶段 8；admin page authorization governance 分流阶段 9。
- 数据模型与迁移：24 表 owner/reference 初始映射、4 个 Calendar→SSO User 字段引用、72 drizzle-zod schema、2 Drizzle migrations、28 Prisma archive、无物理 FK/trigger gate 与 raw SQL 入口已盘点。逻辑引用完整性和授权范围分流阶段 2–5；SSO/Calendar 跨库 Outbox/Receipt 分流阶段 6。
- 环境、脚本与部署：23 个公开 env declarations、8 个 operator/test-only variables、45 scripts/maintenance entries、4 workflows、Docker/Compose/Ubuntu/Caddy、backup/restore、secret mount、admin bootstrap、CI test-only flags 的消费者/权限/注入/差距已映射。设备登记 feature flag 分流阶段 2；Drizzle 生命周期/测试 cleanup 分流阶段 5；admin governance 分流阶段 9；部署、backup/restore、operator audit、test secret log exposure 分流阶段 10。
- 包边界：当前单 root package、单 PostgreSQL runtime boundary、SSO 与 Calendar 耦合、Server/Client import boundary 缺口已确认，分流阶段 1/6/7。

### 34.3 整改分流完整性

- 第 27.2 节十阶段待办表覆盖阶段 1–10；每行均包含待办整改、WP0 证据、依赖/风险、可执行验收条件。
- 第 22 节发现域分派和第 27.2 节具体 backlog 已相互对应；API/Server Component outcomes、PEP、逻辑引用、Drizzle formal acceptance、SSO/Calendar package/database separation、admin governance、E2E/coverage、production deployment/backup 等均有明确目标阶段。
- 没有把后续阶段实施作为 WP0 关闭条件；没有未分配发现；没有通过虚构“已验证”或提前修改业务实现来清空差距。
- 当前已知未完成项继续保持原有 pending/unverified 状态，直到对应阶段的 G0–G4 证据满足验收条件。

### 34.4 关闭与准入决定

- WP0：**CLOSED**。
- 阶段 1 G0：**IN_PROGRESS**；范围仅限 Monorepo / SSO 总体架构的目标、边界、约束、依赖和验收范围冻结，先形成文档与决策基线。
- 阶段 1 G1–G4：NOT_STARTED；阶段 2–10 的 45 个 G0–G4 单元：NOT_STARTED。
- 本记录不授权创建 workspace、移动代码、拆库、修改 API/PEP、改变生产部署、合并 PR #72 或将 PR #72 转 Ready。


## 35. ADR-033 / GOV-ARCH-007 全局治理规范修订后的 WP0 增量复核（2026-12-27）

### 35.1 复核目的、基线与方法

本节是对原 WP0 关闭结果的增量复核，不是重新开启 WP0，也不是重建资产清单。复核只确认新治理规范是否改变原证据的解释、适用范围或整改分流。

- 原始 WP0 关闭快照：184d285ba33a969be4469d1c95272294e1767aef（580 tree entries / 463 blobs）。
- 本次复核基线：30a45a6dbf1870c509e4135b5004895fe1c86fdd；相对原快照 ahead 20 commits、behind 0。比较结果中的 19 个变更文件全部属于 docs 文档；未发现 package、应用源码、测试、Migration、脚本、workflow、Docker/Compose、Caddy 或部署代码变更。
- 当前 Git tree：586 entries / 469 blobs。相对原快照增加的 6 个 tree entries / blobs 来自治理文档与文档登记变更，不改变原代码资产数量和路径事实。
- 已复核 ADR-033、ADR-032、平台治理宪章、模块准入规范、全局架构索引、媒体业务专项规范、数据库/API 契约规范、工程质量规范、数据增长与检索规范、中央追踪矩阵、决策登记册、文档登记册及执行台账。
- 已直接核对当前 package.json：根包仍为 carve-time-calendar@1.0.0；使用 Next.js 16.4.6、React 19.2、TypeScript 5.8、Tailwind CSS 4.3、lucide-react、PostgreSQL pg、Drizzle ORM 0.45.4 与 drizzle-zod 0.8.3；未声明 shadcn/ui 或 Radix UI 运行依赖。未发现 pnpm workspace 的证据，仍不得将目标 Monorepo 描述为当前实现。

### 35.2 新全局治理规范的适用边界核验

| 标准/要求 | 复核后的适用范围 | 当前资产事实与处置 |
|---|---|---|
| 平台 3A、跨模块身份/授权/审计契约 | 所有适用模块、服务、受保护操作与数据域 | 属于平台共同能力；原 WP0 中 API、审计、维护操作和数据域证据继续有效，尚未完成的 PEP/outcome/跨库审计整改仍按原阶段分流。 |
| TypeScript + Next.js + React | TypeScript 全栈；Next.js 仅约束具有 Web 应用形态的模块 | 当前根包是 Next.js Web 应用；纯共享库、SDK、CLI、脚本工具不因该路线被要求依赖 Next.js。 |
| shadcn/ui + Radix UI + Tailwind CSS 4 + Lucide React | 平台 Web 应用基础 UI | 当前 package 已有 Tailwind CSS 4 与 lucide-react；未发现 shadcn/ui 或 Radix UI 依赖/统一 UI package。该项是已批准的目标基础 UI 规范，不得写成当前已安装或已落地；共享 UI package 的设计/实现按阶段 1/7 既有待办处理，不阻断原 WP0 关闭。 |
| PostgreSQL + Drizzle + drizzle-zod | 关系型数据库及 TypeScript 关系型数据访问 | 当前 24 张 Drizzle 表、72 个派生 schema 与 2 条 Drizzle migrations 的原始证据继续有效；阶段 5 正式权威切换验收仍未启动，不能倒签完成。对象存储、文件存储等非关系型资源不被强制套入关系数据库模型。 |
| PgBouncer | 生产 PostgreSQL 连接池；适用于生产应用、Worker、Job 与 Migration Job 的连接路径 | 生产强制要求已由 ADR-033 与运行时硬约束统一；当前部署兼容性和实际部署仍无验收证据，保持阶段 10 待办，不在 WP0 修改部署。 |
| 数据增长与检索治理 | 所有数据域共同遵守的容量、权限、投影权威性、归档/恢复和分阶段演进原则 | 该规范没有要求所有模块采用同一搜索引擎或业务检索模型；具体查询模式、索引和专业检索方案由数据域按证据选择。原 WP0 的数据域/检索差距分流继续有效。 |
| 媒体业务模型、工作流与专业工具 | 仅媒体内容、媒体资产、编审发布及相关媒体模块 | 媒体稿件/内容块/版本/批注、媒体资产/上传、编审/发布流程，以及 ProseMirror/Tiptap、Uppy/Tus、WaveSurfer、Yjs 等不得成为 SSO、Calendar 或其他非媒体模块的强制继承项。 |
| Calendar 领域模型 | Calendar 模块自身 | 中国节假日、日期规则、年度安排等仍是 Calendar 业务专属模型；不得推广为 SSO 或其他模块的全局数据模型。 |
| 新模块准入与适用性矩阵 | 新增或拆分出的应用、服务、Worker、Job、数据域、维护工具和外部集成 | 该规范要求逐域标记 APPLICABLE / NOT_APPLICABLE_WITH_EVIDENCE / PENDING。当前 SSO 与 Calendar 仍是单根应用内的候选业务边界，尚非已拆分并登记的独立 package；不得声称模块注册/自动门禁已经实现。待阶段 1/6/7 建立真实模块边界时，按其适用范围继承标准。 |

### 35.3 原 WP0 资产与整改分流是否需要重算

- 原 31 Route Handler、39 API operations、52 test/spec、150 integration test declarations、13 page/layout、10 Client Components、24 Drizzle tables、31 logical-reference candidates、72 drizzle-zod schemas、2 Drizzle migrations、28 历史 Prisma archive migrations、45 scripts/maintenance entries、4 workflows 和环境变量清单均可继承原快照；本次比较未发现实现资产变化。
- 原始 WP0 中的目标阶段分派与 ADR-033 没有冲突：阶段 1 负责 Monorepo/模块边界；阶段 2 负责身份与授权模型；阶段 3/4 负责数据库约束和逻辑引用；阶段 5 负责 Drizzle 权威切换正式验收；阶段 6/7 负责 SSO/Calendar 独立化；阶段 8/9 负责 PEP 与管理治理；阶段 10 负责 PgBouncer、部署、备份恢复和运行验收。
- 新增的全局职责边界不要求重做 39 API / 9 Server Component outcome 验收，不要求在 WP0 实现 PEP、UI package、PgBouncer、模块注册表或媒体业务能力；这些仍按各自目标阶段的 G0–G4 门槛处理。
- 需要纠正的文档表达仅为：旧章节中形成于 WP0 关闭前的 IN_PROGRESS / G0 NOT_STARTED 中间状态，已由第 34 节正式关闭记录取代；本节进一步确认原关闭结论在 ADR-033 下仍成立。旧记录作为历史过程保留，不再作为当前状态引用。

### 35.4 复核结论与当前状态

- 原 WP0：**CLOSED，保持关闭**。
- ADR-033 / GOV-ARCH-007 增量复核：**COMPLETE**。新全局边界已映射到当前资产事实、模块适用范围和既有十阶段整改分流；没有新增未分配发现，不需要创建新的 GOV ID，沿用 GOV-GOVERNANCE-003 与 GOV-ARCH-007。
- 阶段 1 G0：COMPLETE；阶段 1 G1：IN_PROGRESS。G1 继续进行全局架构文档与权威规范一致性审查；本次复核不授权 workspace 移动、数据库拆分、PEP 实施、UI package 实现或生产部署。
- 阶段 1 G1–G4 及阶段 2–10 的 48 个治理单元保持 NOT_STARTED；矩阵总状态仍为 1 COMPLETE、1 IN_PROGRESS、48 NOT_STARTED。
- 本节仅为只读证据和文档状态校正，不修改运行时代码、数据库、Migration、测试逻辑、CI workflow 或部署配置。
