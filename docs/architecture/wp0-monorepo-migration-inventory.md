# WP0：Monorepo 迁移前现状盘点与证据清单

- 状态：**IN_PROGRESS**
- 性质：阶段 1 的强制先决工作包，不是第十一阶段。
- 代码资产快照提交：`f51da07cde83a287e923e0fbafcd336df1335f4c`（本轮文档提交前的核验基线）
- 核验日期：2026-12-27
- PR：[#72](https://github.com/lza/calendar/pull/72)（Open / Draft / Unmerged）
- 规则：本文件记录当前代码事实和待核验清单；旧 `monorepo-inventory.md` 与 `monorepo-testing-migration-baseline.md` 是历史快照，不能用其中的旧数量替代本文件。

## 1. 仓库结构快照

| 项目 | 当前值 |
|---|---:|
| Git tree entries | 575 |
| API Route Handler | 31 |
| test/spec 文件 | 52 |
| Unit test files | 25 |
| Integration test files | 27 |
| E2E test files | 0 |
| 测试 helper | 3 |
| page/layout 文件 | 13 |
| Drizzle SQL migrations | 2 |
| 历史 Prisma SQL migrations（只读归档） | 28 |
| scripts 文件 | 43 |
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

### Scripts（43）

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

- [x] 以当前 HEAD 的 Git tree 建立可复核的静态资产计数和路径清单。
- [ ] 52 个 test/spec 文件逐文件副作用、fixture、数据库和 teardown 审查完成。
- [ ] 31 个 API Route Handler 完成方法/对象/字段授权和审计映射。
- [ ] 所有 page/layout/Server Component/Server Action 的身份与数据库依赖映射完成。
- [ ] 所有 Drizzle migration、历史 SQL 归档及原生 SQL 的跨域依赖复核完成。
- [ ] 环境变量、package、脚本、CI、部署、备份恢复和资产归属表完成。
- [ ] 所有未决项为零，或已有用户明确批准的例外及风险/补偿控制记录。
- [ ] 更新现有中央矩阵与项目执行台账；只有全部证据通过后才能关闭 WP0，并启动阶段 1 G0。

## 8. 当前结论

WP0 **尚未关闭**。当前已完成仓库树静态盘点，并已对测试生命周期、API/Operation Catalog、Server Component、Drizzle/历史 Prisma、环境变量、脚本、CI 和部署资产开展分域初审；这些初审仍不等同于逐项语义验收。剩余工作包括逐测试核验事务/清理、逐 operation 核验授权与审计结果、完整服务端依赖图、表/列/逻辑引用映射，以及跨 SSO/Calendar 的 package 与数据库所有权。不得开始 workspace 迁移或阶段 1 G0。


## 13. Operation Catalog / 审计覆盖映射

| 对象 | 当前数量 | 当前状态 |
|---|---:|---|
| API Route Handler | 31 | 全部存在于 operation catalog route path 集合 |
| API HTTP operation entries | 39 | 基础 operationKey/event 已登记；39 项 outcomeCoverageStatus 均 pending |
| Server Component read entries | 9 | 9 项 outcomeCoverageStatus 均 pending |
| Maintenance script entries | 43 | 与当前 scripts 数量一致，均已登记 |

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

WP0 已完成静态资产计数、API route/operation 数量对齐、测试资产初步分类、Server Component 入口枚举、Drizzle/历史 Prisma Migration 初步分类、Operation Catalog 规模核对和部署配置不一致发现。仍未完成逐项语义审计与跨域归属矩阵，因此 WP0 继续保持 **IN_PROGRESS**，阶段 1 G0 不得启动。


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
- runner 当前有一个明确可靠性缺口：`scripts/run-integration-tests.mjs` 在测试失败且 cleanup 也失败时，以 cleanup 退出码覆盖 test 退出码。两者日志都会输出，但最终状态不能同时表达。已登记为测试基础设施修复项；应保证任一失败都令 CI 失败，并同时保留两项诊断。
- 当前未发现 integration tests 使用 beforeEach/afterEach/beforeAll/afterAll 全局 fixture hooks；主要采用 per-test wrapper、committed fixture 和 finally cleanup。静态扫描不能证明进程被强制终止时 finally 一定执行。

## 17. API Operation Catalog 语义状态

| 对象 | 数量 | 当前状态 |
|---|---:|---|
| API Route Handler | 31 | 31 个 route path 均已登记 |
| API HTTP operation entries | 39 | 39 项 outcomeCoverageStatus 均 pending |
| Server Component read entries | 9 | 9 项 outcomeCoverageStatus 均 pending |
| Maintenance script entries | 43 | 43 项均已登记 |

所有 route path 与 Operation Catalog 路径集合已对齐；但 39 个 API operation 和 9 个 Server Component read 的成功/拒绝/失败/回滚/重试/幂等/并发 outcome 尚未全部核验。Admin API 的直接 ADMIN role snapshot 检查尚未映射到统一 PEP；部分 route 文件未显式出现 operationKey 时，必须继续追踪 service 层证明审计可靠性。

## 18. WP0 当前成熟度

| 盘点域 | 当前状态 | 已完成证据 | 剩余工作 |
|---|---|---|---|
| 仓库静态资产 | COMPLETE | 575 tree entries；31 routes、52 tests/spec、3 helpers、13 page/layout、2 Drizzle migrations、28 Prisma archive migrations、43 scripts、4 workflows、23 env declarations；root package / no workspace | 仅需在结构变化时刷新 |
| 测试生命周期 | PARTIAL | 52 test/spec 已完成文件级静态扫描；27 integration（24 使用 rollback wrapper、3 不使用），15 个 runtime shared-pool imports、10 个 type-only DB imports；真实提交/HTTP/并发例外已归类 | 逐用例核验全局 pool 写入是否逃出 wrapper、所有失败清理分支；修复 runner 双失败退出码；业务 API/E2E 覆盖仍待建立 |
| API / Operation Catalog | PARTIAL | 31 routes、39 methods、39 operation entries 对齐 | 主体/对象/字段/租户范围、统一 PEP、服务层 audit outcome 和负向分支逐项映射 |
| Server Components | PARTIAL | 13 page/layout：12 Server + 1 Client；10 个 Client Components、27 个 API fetch call sites；4 个 Server page 直接依赖 Drizzle；无 Server Action 文件/运行时动态 import | server-only 边界保护、模块依赖与 API DTO 序列化/跨包导入约束仍需登记 |
| Migration / SQL | PARTIAL | 2 Drizzle migrations、28 历史 Prisma SQL、24 baseline tables、无物理 FK/trigger CI 证据 | 每表/列/索引/ACL、逻辑引用、跨 SSO/Calendar 域所有权与迁移语义 |
| Environment / package / deploy | PARTIAL | 23 env vars；43 scripts/4 workflows 全量目录已分类；根 package 无 Prisma 依赖；Compose/Ubuntu/Caddy/backup/restore 不兼容项已核验 | 变量来源/secret owner、SSO/Calendar package ownership、部署身份与 role provisioning 方案映射；备份恢复安全验收 |
| WP0 closure | BLOCKED | 静态与初步审计证据已记录 | 所有语义映射完成，未决项清零或取得明确批准例外 |

WP0 尚未关闭；不能以本节的 PARTIAL 或 COMPLETE 子项推导整体 WP0 完成。


## 19. Scripts、环境变量、package 与 CI 的语义审查（代码快照 f51da07）

### 19.1 脚本与数据库操作边界

- 43 个 scripts 文件均能在当前 Operation Catalog 的 43 个 maintenance entries 中找到登记；目录登记不代表每条脚本的运行权限、失败清理和发布验收已完成。
- lib/database-target.ts 要求显式 DATABASE_ENVIRONMENT；运行时身份必须是 calendar_runtime，schema-changing deploy/reset 必须同时提供同库的 DATABASE_URL 与 MIGRATION_DATABASE_URL，分别使用 calendar_runtime / calendar_migrator。
- db:reset 还要求 DATABASE_RESET_CONFIRMATION 精确匹配目标库名，并拒绝 production；测试库必须以 _test 结尾且与 AUTH_PERSISTENCE_TEST_DATABASE_URL 完全一致。重置脚本在事务中执行 public schema drop/create。
- seed-admin 使用普通 seed 操作目标守卫，明确拒绝 DATABASE_ENVIRONMENT=production；但当前 deploy-ubuntu.sh 首次部署流程会调用 pnpm db:seed-admin。这是独立于双角色配置缺失的第二个生产部署阻断项，必须在阶段 10 统一设计受控的一次性管理员初始化流程，不得通过放宽通用 seed 守卫绕过。
- run-integration-tests.mjs 运行根目录 integration tests 后执行 audit-trigger cleanup。若测试和 cleanup 同时失败，最终退出码由 cleanup 状态覆盖；两种错误的日志仍会输出，但机器可见的退出码不能同时表达两个失败。需要在测试 runner 专项整改时保留两者结果。
- backup-db.sh 生成本地 gzip SQL 备份；restore-db.sh 会先 drop/recreate public schema 再导入。备份加密、异地副本、保留策略、备份完整性、恢复前校验及定期恢复演练尚无验收证据。

### 19.2 环境变量与 package

- .env.example 有 23 个非注释变量声明；变量来源还分散在 Node 类型声明、脚本运行时校验、GitHub Actions、Docker Compose 与 Ubuntu 部署脚本。当前未形成完整的“变量 → owner（SSO/Calendar/platform/tooling）→ secret/public → runtime consumer → CI/deploy injection”映射。
- 根 package 为 carve-time-calendar@1.0.0，使用 pnpm 10.12.1；当前没有 pnpm-workspace.yaml，SSO 与 Calendar 尚未形成独立 package / datasource / CI 边界。
- 根 package.json 无 Prisma runtime/dev dependency，Drizzle ORM、drizzle-kit、drizzle-zod 为当前数据库技术栈。pnpm lockfile 中的 prisma / @prisma/client 字符串仅出现在 Drizzle ORM 的可选 peerDependencies / peerDependenciesMeta 元数据，不是安装的 Prisma Client 运行时包；历史 28 个 Prisma SQL migration 仍只读归档，并由 CI 校验归档完整性。
- 当前 Drizzle baseline 建立 24 张表；静态 SQL 有 24 个 primary key、22 个 CHECK constraint，未发现 FOREIGN KEY / REFERENCES 或用户 trigger 定义。运行时数据库无物理 FK / user trigger 的 CI catalog gate 已通过；ACL migration 独立执行并限制 AuthAuditEvent runtime 权限。

### 19.3 CI 与部署资产

- 当前 4 个 workflow：PR / Push workflow 复用 Shared CI；同一 SHA 的完整质量门禁不会因 PR + Push 事件重复执行两次。PR Agent workflow 独立存在。
- Shared CI PostgreSQL service 使用 postgres:16-alpine；生产 Compose 数据库也使用 postgres:16-alpine。应用 Dockerfile 当前为 node:24-bookworm-slim 构建/运行基础，不应与 PostgreSQL 服务镜像混淆。
- Shared CI 包含文档治理、中央追踪矩阵、transaction/network boundary、TypeScript、Audit Catalog、Drizzle baseline/forward migration、ACL、静态数据库策略、PostgreSQL integration tests 和 Next.js build。普通 PR/Push CI 不构建 OCI 镜像。
- 现有 Ubuntu Compose 部署不兼容项：缺少双数据库角色及 DATABASE_ENVIRONMENT；Compose 未向 app 注入迁移 URL、SMTP、密钥路径等必要运行变量；首次管理员 seed 与 production guard 冲突。上述全部转交阶段 10，不在 WP0 修改生产部署行为。

### 19.4 当前审查结论

- Scripts / environment / package / CI / deployment 已完成第一轮集中语义审查，但跨应用归属、变量 secret owner、各脚本授权主体/审计 outcome、备份恢复和部署初始化方案仍未关闭。
- 本节不改变任何运行时代码，不改变十阶段 × G0–G4 的状态；WP0 继续为 IN_PROGRESS。
