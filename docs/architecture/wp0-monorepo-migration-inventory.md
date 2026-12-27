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


## 16. 测试生命周期语义初审（未关闭）

- 27 个 integration tests 中，24 个调用 `withRollbackTransaction`，3 个不调用：`opaque-login-completion.integration.test.ts`（提交式 DB 流程 + finally 删除 fixture）、`opaque-login-http.integration.test.ts`（独立 Next.js 子进程、真实 HTTP、跨连接 DB + finally 停止进程/清理 fixture）、`opaque-protocol.integration.test.ts`（纯协议测试，不访问 DB）。
- 另有 9 个 integration tests 直接使用全局 `db`：`calendar-data`、`device-enrollment-finish`、`device-enrollment-issuance`、`opaque-account-recovery-completion`、`opaque-login-completion`、`opaque-login-http`、`opaque-recovery-code-consumption`、`opaque-registration-challenge`、`password-reset-email-control`。其中部分同时调用 rollback wrapper；必须逐项确认全局 DB 写入是否在 wrapper 的传入 transaction 内，或由 finally cleanup 覆盖。
- `withRollbackTransaction` 只回滚传入的外层 transaction；嵌套服务 transaction 使用 savepoint。它不会自动拦截测试内直接使用的全局 `db`。
- `device-enrollment-finish`、`opaque-account-recovery-email` 等包含 committed fixture 路径；`calendar-data`、`device-enrollment-issuance`、`opaque-account-recovery-completion`、`opaque-recovery-code-consumption`、`opaque-registration-challenge` 等包含直接 DB fixture/cleanup。
- `deleteUserFixtures` 在一个事务中按逻辑引用顺序删除 18 类 user-owned rows；不删除不可变 `AuthAuditEvent`。提交式和跨进程测试可能留下不可变审计事件；CI 使用每次新建的隔离 PostgreSQL DB，本地持久 test DB 的累计/隔离策略仍待确认。
- 27 个 integration tests 未发现 `beforeEach`、`afterEach`、`beforeAll` 或 `afterAll` hooks；当前采用 per-test wrapper、committed fixture 和 finally cleanup。仍需审查每个 finally 分支、失败清理、临时密钥文件、子进程和独立 build directory。
- `run-integration-tests.mjs` 只发现根目录 `.integration.test.ts` 并在执行后调用 audit-trigger cleanup；它不等价于清空业务 fixture 或审计 ledger。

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
| 测试生命周期 | PARTIAL | 52 test/spec、27 integration、24 rollback wrapper / 3 non-wrapper、9 direct global DB use、helper/cleanup 规则已初步映射 | 逐文件核实事务归属、fixture、finally、audit residue、并发/跨连接例外 |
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


### 16.1 九个存在全局 DB 访问的集成测试文件：逐文件事务语义

以下文件存在直接使用共享 Drizzle pool 的 DB 访问。该事实不等于错误：并发/锁等待/提交可见性测试必须使用独立连接或真实提交；普通单连接业务断言仍应优先放入 rollback transaction。

| 文件 | 事务/提交语义 | 隔离与清理证据 |
|---|---|---|
| calendar-data.integration.test.ts | 常规用例使用 withRollbackUsers；4 类版本导入/激活并发用例使用已提交 fixture | withUsers finally 调用 deleteUserFixtures；并发需要独立事务 |
| device-enrollment-finish.integration.test.ts | 常规用例使用 withRollbackFixture；同一 challenge 并发完成用已提交 fixture | withCommittedFixture finally 清理用户 fixture |
| device-enrollment-issuance.integration.test.ts | 常规用例使用 withRollbackFixture；并发签发/注销竞态用已提交 fixture | withFixture finally 清理用户 fixture |
| opaque-account-recovery-completion.integration.test.ts | 普通完成/失败分支使用 fixture(tx) + rollback；锁顺序与并发单次提交用已提交 fixture | close/finally 清理；需要跨连接锁竞争与真实提交 |
| opaque-login-completion.integration.test.ts | 完整 OPAQUE 登录完成使用已提交 DB 操作，不使用 rollback wrapper | finally 删除用户 fixture、恢复 AUTH_KEY_FILE 环境变量并移除临时密钥目录 |
| opaque-login-http.integration.test.ts | 独立 Next.js 子进程 + 真实 HTTP + 跨连接数据库，必须使用提交可见 fixture | finally 停止子进程、删除用户 fixture、临时密钥目录和独立 Next build 目录 |
| opaque-recovery-code-consumption.integration.test.ts | 普通分支使用 rollback；同一恢复码并发消费用已提交 fixture | closeFixture 删除 fixture；并发需要独立连接 |
| opaque-registration-challenge.integration.test.ts | 常规分支使用 withRollbackUsers；并发注册开始/完成用已提交 fixture | withUsers finally 删除用户 fixture |
| password-reset-email-control.integration.test.ts | 并发预算与半开探测用全局单例状态；旧 generation 竞态用 rollback；DB 不可用用 fake executor | 全局状态用 finally resetControl 恢复；不能用单一外层事务替代并发语义 |

- 其余 3 个不使用 rollback wrapper 的 integration tests 中，opaque-protocol.integration.test.ts 是纯 OPAQUE 协议测试，不访问数据库；另外两个真实提交/HTTP 场景已列于上表。
- install-audit-failure-trigger.ts 使用 node:test 的 before hook，以 calendar_migrator 和 PostgreSQL advisory lock 安装临时测试触发器/函数；run-integration-tests.mjs 在测试进程结束后调用 cleanup 脚本。CI 的 post-test ACL/no-trigger catalog 检查通过。
- deleteUserFixtures 按逻辑引用顺序清理 18 类 user-owned rows，但有意不删除不可变 AuthAuditEvent。CI 每轮使用隔离 PostgreSQL service；持久本地 test DB 会保留审计事件，因此必须按 disposable test DB 管理，不能将其视为每用例完全清空。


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

- 31 个 Route Handler 共 39 个 HTTP operations，按 Catalog area 分布：account 8、admin 10、authentication 16、calendar 5；39 项 outcomeCoverageStatus 全部 pending。
- 当前 route/service 仍以 session context、角色快照、领域服务内授权检查为主；未找到可确认的统一运行时 PEP SDK/adapter。proxy.ts 只做 CSRF/origin 检查、HTTPS redirect 和安全响应头，不是 PEP。
- 6 个 app/api/admin route 文件直接检查 ADMIN 角色；app/api/festivals/route.ts 也存在 ADMIN 分支。必须在后续阶段统一映射到可信主体、资源/字段/租户范围与策略决策；页面隐藏和角色快照不能替代 PEP。
- Catalog 中部分 operationKey/audit 不在 route 文件直接出现，而由领域 service 写入；必须沿调用链和数据库事务核验。当前 39 API operation 与 9 Server Component read outcome 仍 pending，不能仅凭 operationKey/事件已登记宣称审计完整。

### 20.4 WP0 对本轮复核的结论

- 测试事务边界已经能区分普通 rollback 用例与必须真实提交/跨连接的例外；仍需逐项审查剩余 52 个 test/spec 的完整副作用、失败清理和业务断言。
- 数据库 schema 已形成 5 Calendar / 19 SSO 候选归属，但 AuthAuditEvent 跨域写入、User 逻辑引用及跨库 Outbox/Receipt 仍需形成表级 ownership/reference matrix。
- API/PEP/outcome 和全局三层测试覆盖率门禁仍是明确未决项。WP0 继续 IN_PROGRESS；不启动阶段 1 G0。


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

上述“目标阶段归属”只是 WP0 的依赖/发现分派，不代表启动对应阶段。十阶段仍严格按 1→10，G0→G4 顺序推进；WP0 关闭前阶段 1 G0 不得开始。
