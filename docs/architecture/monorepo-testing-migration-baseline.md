# 测试拆分实施基线与迁移清单

> **HISTORICAL / SUPERSEDED — 历史迁移盘点快照：** 本文中的 Prisma 路径、旧 HEAD、旧测试数量和旧 workflow 名称仅反映 2026-12-23 的盘点事实，不能用于描述当前代码或指导当前迁移。当前 ORM 为 Drizzle，当前状态以 [全局规范索引](./PLATFORM-ARCHITECTURE-STANDARDS.md)、[Monorepo 自动化测试架构与质量门禁](./monorepo-testing-strategy.md)、[Drizzle 生命周期权威迁移记录](./drizzle-migration-authority-transition.md) 和项目执行台账为准。


> 盘点日期：2026-12-23  
> 对应 PR：#72  
> 状态：现状盘点与实施顺序；不是代码拆分完成声明。

## 1. 当前仓库事实

本次检查 PR #72 当前 HEAD 的 Git tree、根 package、Prisma 配置和部分测试文件后，确认：

- PR #72 当前 HEAD 为 `4dbb807aec19d71514a2b229f6145fbbfbbad2bd`，仍为 Open + Draft + 未合并。
- 当前分支仍是单一 Next.js 应用布局：仓库根目录有 `app/`、`components/`、`lib/`、`prisma/`、`tests/`。
- 当前没有 `pnpm-workspace.yaml`，没有 `apps/sso/`、`apps/calendar/` 或 `packages/`。因此不能把当前代码描述为已经完成 pnpm Monorepo 拆分。
- 根 `package.json` 仍是单应用包 `carve-time-calendar`；`test` 脚本为 `pnpm test:all`；`test:unit` 与 `test:integration` 已分离，`test:all` 顺序执行两者。尚未建立项目级 workspace filter、contract tests 或跨项目 E2E。
- 当前 `prisma.config.ts` 与 `lib/prisma.ts` 在缺少 `DATABASE_URL` 时使用不可连接的 `127.0.0.1:1/UNCONFIGURED_DO_NOT_CONNECT` sentinel；不会回退到本机开发库或生产库。数据库命令还必须通过显式目标校验。
- 当前根脚本 `db:reset` 已先执行 `scripts/assert-database-target.ts reset`，并由 Prisma CLI config 再次校验目标环境；拆分后各 app 仍须保留各自的目标保护。
- 当前树中存在 `docker-compose.yml`，但本测试策略不以它作为本地或 CI 测试数据库的前提，也不要求使用它。
- 当前 `.github/workflows/ci-cd.yml` 已建立 Node 24 + PostgreSQL 16 CI，包含独立 Migration validation、隔离 PostgreSQL integration、Typecheck、Next.js Build 和 OCI Image Build。

以上均为仓库静态检查结果；没有连接任何数据库，没有运行 Migration、Seed、测试或 Build。

## 2. 当前测试文件清单与初步归属

当前根目录共发现 27 个测试文件；按最新逐文件 import/调用归属复核，其中 24 个归属 SSO、2 个归属 Calendar、1 个归属根级工程工具。该归属与 `monorepo-inventory.md` 第 13 节保持一致；搬迁前仍须逐文件检查完整 setup/teardown、fixture、数据库访问和测试环境副作用。

### 2.1 SSO / Identity / Security（24 个）

| 当前路径 | 初步归属 |
|---|---|
| `tests/atomic-key-file.test.ts` | SSO：密钥文件原子操作 |
| `tests/auth-persistence.integration.test.ts` | SSO：认证持久化集成 |
| `tests/auth-session-version.integration.test.ts` | SSO：Session/凭据版本集成 |
| `tests/client-ip.test.ts` | SSO：认证入口 IP 风控与代理信任边界 |
| `tests/file-key-provider.test.ts` | SSO：密钥 Provider |
| `tests/init-auth-key-file.test.ts` | SSO：密钥初始化 |
| `tests/key-provider-factory.test.ts` | SSO：密钥 Provider 工厂 |
| `tests/key-registry-audit.test.ts` | SSO：密钥注册表审计 |
| `tests/opaque-account-recovery-completion.integration.test.ts` | SSO：OPAQUE 账户恢复 |
| `tests/opaque-account-recovery-email.integration.test.ts` | SSO：邮件恢复流程 |
| `tests/opaque-auth-session.integration.test.ts` | SSO：OPAQUE Session |
| `tests/opaque-login-completion.integration.test.ts` | SSO：OPAQUE 登录完成 |
| `tests/opaque-login-http.integration.test.ts` | SSO：真实 HTTP 登录集成 |
| `tests/opaque-login-routes.test.ts` | SSO：OPAQUE 路由 |
| `tests/opaque-login-state.integration.test.ts` | SSO：OPAQUE 登录状态 |
| `tests/opaque-protocol.integration.test.ts` | SSO：OPAQUE 协议 |
| `tests/opaque-recovery-code-consumption.integration.test.ts` | SSO：恢复码消费 |
| `tests/opaque-recovery-code-store.integration.test.ts` | SSO：恢复码存储 |
| `tests/opaque-recovery-code.test.ts` | SSO：恢复码纯逻辑 |
| `tests/opaque-recovery-registration.integration.test.ts` | SSO：恢复注册 |
| `tests/opaque-registration-challenge.integration.test.ts` | SSO：OPAQUE 注册挑战 |
| `tests/password-reset-email-control.integration.test.ts` | SSO：密码重置邮件控制 |
| `tests/password.test.ts` | SSO：密码纯逻辑 |
| `tests/read-limited-json.test.ts` | SSO：认证/安全入口请求体大小与解析边界 |

### 2.2 Calendar 候选（2 个）

| 当前路径 | 初步归属 |
|---|---|
| `tests/calendar.test.ts` | Calendar：日历和节日规则纯逻辑 |
| `tests/calendar-data.integration.test.ts` | Calendar：设置/自定义节日归属和并发完整性 |

### 2.3 根级工程工具（1 个，不提前抽包）

| 当前路径 | 初步归属 |
|---|---|
| `tests/database-target.test.ts` | 工程工具单元测试：数据库连接目标保护；后续可放在根级 tooling tests 或按项目拆入对应 package，不属于 SSO/Calendar 业务测试 |

**迁移原则：** 不按文件名直接移动后就认为完成。先核对每个测试 import 的源码归属、数据库连接、测试 setup/teardown、密钥和临时目录副作用，再确定最终路径。第一阶段不为两个通用测试提前创建共享 package。

## 3. 已确认的阻塞项

当前测试拆分不能先做成两个项目的独立测试命令，因为代码和 workspace 边界尚未建立。根目录已先增加 `test:unit`、`test:integration`、`test:all` 三类命令；这只是单体阶段的测试类型拆分，不代表 SSO/Calendar 项目边界已建立。必须先完成或至少明确以下依赖顺序：

1. Work Package 0：完整应用/数据/环境变量/测试资产盘点，建立当前提交基线。
2. Work Package 1：创建 pnpm workspace，将现有应用机械迁移到 `apps/calendar`，保持业务行为和现有测试语义；这一阶段不把 SSO 数据迁移和 OIDC 切换混进来。
3. 在 Calendar 独立包可运行后，将 Calendar 测试迁入 `apps/calendar/tests` 并建立独立 unit/integration 命令。
4. 建立 `apps/sso` 后，再把认证、凭据、Session、OPAQUE、恢复和审计测试迁入 SSO；SSO 测试只能使用 SSO 专属测试数据库。
5. 共享 contracts/SDK 出现后，增加独立契约测试；最后才增加需要同时启动两个项目的系统 E2E。

不能在当前单体根目录里仅靠重命名测试文件，伪造出 SSO 与 Calendar 已经独立的测试边界。

## 4. 测试数据库保护实施顺序

每个项目都必须有独立的测试连接变量和独立 PostgreSQL 实例/集群。变量名以最终 app package 配置为准，目标约定为：

- SSO：专属 SSO 测试 PostgreSQL 实例和专属凭据。
- Calendar：专属 Calendar 测试 PostgreSQL 实例和专属凭据。
- 跨项目 E2E：同时使用上述两个独立实例，不允许共用。

本地没有 CI 工具或自动提供的临时 PostgreSQL 时：

1. 先运行不依赖数据库的 unit tests，不提示创建数据库。
2. 只有用户准备运行 integration/E2E 时，才提示手动创建对应项目的测试 PostgreSQL 实例。
3. 提供创建 SQL/命令、连接身份验证和项目专属环境变量设置步骤。
4. 用户创建后，测试脚本必须在 Migration/Seed/写入之前校验 server identity、database、专属用户和项目标识。
5. 缺失、无法识别或不匹配时立即终止；不自动创建、不猜测、不回退到开发库或生产库。

CI 可使用临时 PostgreSQL 服务或专用隔离环境；不依赖 Docker Compose。单元测试不得因为数据库暂不可用而失败。

## 5. 第一轮代码实施的最小范围

待 Work Package 0 的完整盘点与基线确认后，第一轮代码 PR 应只做：

- workspace 根配置和 Calendar package 的机械迁移；
- Calendar 自己的 package scripts；
- 测试目录迁移时保持现有测试断言和行为；
- 为 Calendar integration tests 加入明确的测试 DB guard；
- 禁止缺失连接配置时运行任何数据库写入/迁移/清理；
- 不创建 SSO 业务代码，不迁移 SSO 用户数据，不改变生产认证方式；
- 不引入 Docker Compose；
- 不创建尚无实际用途的共享测试工具包。

SSO 测试拆分应在 SSO 应用包和独立测试数据库边界建立后实施，不能提前将现有认证代码伪装成 `apps/sso` 已存在。

## 6. 当前未完成事项

- [ ] 完整读取并审查 24 个测试文件的所有 import 和 setup/teardown。
- [ ] 完成所有 Prisma 访问入口与测试 fixture 的逐文件迁移归属复核；当前已有统一测试 DB guard 和 CI catalog gate。
- [x] 记录当前分支的 typecheck、测试、build 与 OCI image CI 基线（Push `51274290353` / PR `51274297275` 全部通过）。
- [ ] 完成应用文件、Prisma Model、Migration、环境变量和脚本归属表的逐文件最终复核；初版目录映射已在 `monorepo-inventory.md`。
- [ ] 完成 pnpm workspace 和 Calendar 机械迁移。
- [ ] 建立 SSO 独立应用和 SSO 测试数据库。
- [ ] 分别建立项目级 CI 与跨项目契约/E2E 工作流。

本文件是迁移计划和静态盘点，不代表上述代码、数据库隔离或自动化工作流已经实现。


## 7. 当前 CI 与数据库基线更新（2026-12-23）

- 当前分支仍为单体根目录布局；尚未建立 pnpm workspace 和 `apps/sso` / `apps/calendar`。
- 当前测试文件 27 个：24 个 SSO、2 个 Calendar、1 个根级工程工具；单体阶段已有 12 个 unit tests 与 15 个 PostgreSQL integration tests 的命令分离。
- 根 `db:reset` 已有双层数据库目标保护；`DATABASE_URL` 缺失使用不可连接 sentinel，不回退本地/生产数据库。
- GitHub Actions 已运行 Node 24 + PostgreSQL 16；Push run `51274290353` 与 PR run `51274297275`（HEAD `4dbb807`）均通过 Migration validation、静态数据库策略、物理 FK/Trigger catalog gate、Typecheck、Unit + Integration、Next.js Build、OCI Image Build。
- Prisma Schema 与测试库已完成标量 ID / 无物理 FK 整改；生产 DB 尚未执行前向清理 Migration。
- WP0 尚未全部关闭：仍需逐文件完成 27 个测试的 import/setup/teardown 审查、API 字段级授权盘点、Server Component 身份依赖盘点及 SQL/迁移跨域依赖复核。
