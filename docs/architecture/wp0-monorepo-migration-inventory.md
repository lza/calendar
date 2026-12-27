# WP0：Monorepo 迁移前现状盘点与证据清单

- 状态：**IN_PROGRESS**
- 性质：阶段 1 的强制先决工作包，不是第十一阶段。
- 快照提交：`175623c7cadf1749b9aa45329652c2236442a5e0`
- 核验日期：2026-12-27
- PR：[#72](https://github.com/lza/calendar/pull/72)（Open / Draft / Unmerged）
- 规则：本文件记录当前代码事实和待核验清单；旧 `monorepo-inventory.md` 与 `monorepo-testing-migration-baseline.md` 是历史快照，不能用其中的旧数量替代本文件。

## 1. 仓库结构快照

| 项目 | 当前值 |
|---|---:|
| Git tree entries | 574 |
| API Route Handler | 31 |
| test/spec 文件 | 52 |
| 测试 helper | 3 |
| page/layout 文件 | 11 |
| Drizzle SQL migrations | 2 |
| 历史 Prisma SQL migrations（只读归档） | 28 |
| scripts 文件 | 43 |
| GitHub Actions workflow | 4 |
| pnpm workspace | 不存在 |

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

## 3. 测试资产（52 test/spec + 3 helpers）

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

## 4. 页面与 Server Component 入口（11）

- `app/account/page.tsx`
- `app/admin/china-festivals/page.tsx`
- `app/admin/festivals/page.tsx`
- `app/admin/holidays/page.tsx`
- `app/calendar/[year]/festivals/page.tsx`
- `app/calendar/[year]/page.tsx`
- `app/forgot-password/page.tsx`
- `app/login/page.tsx`
- `app/opaque-recovery/confirm/page.tsx`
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

WP0 **尚未关闭**。本快照仅完成仓库树静态盘点，不代表 API 安全审计、测试生命周期审计、SQL 语义审计或迁移准备已完成。下一项工作是逐项审查测试生命周期和 API 授权映射，不能开始 workspace 迁移或阶段 1 G0。
