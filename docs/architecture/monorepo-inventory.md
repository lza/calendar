# Monorepo 迁移盘点（Phase 0）

> **HISTORICAL / SUPERSEDED — 历史盘点快照 / 非当前技术栈说明：** 本文记录的是 2026-12-23 前后的 Prisma 单体基线，包含旧 HEAD、旧目录和旧模型计数；不得据此推断当前 ORM 或当前代码事实。Drizzle 已成为唯一数据库权威，Prisma 仅保留只读历史 SQL。当前结构和状态以 [全局规范索引](./PLATFORM-ARCHITECTURE-STANDARDS.md)、[Monorepo 与独立 SSO 平台架构](./monorepo-sso-platform.md)、[Drizzle 迁移计划](../DRIZZLE-MIGRATION-PLAN.md) 与项目执行台账为准。


> 基线：feat/opaque-rfc9807-prototype @ 4dbb807aec19d71514a2b229f6145fbbfbbad2bd。静态代码盘点；CI 结果另在第 12 节记录。

## 工程概况
- 单一 Next.js 16.4.6 应用；pnpm 10.12.1；Node 24.24.0（engines >=24.0.0）；React 19；Tailwind 4；Prisma 7/PostgreSQL；Zod 4。
- 当前统计：334 个 tracked files、12 个页面入口、27 个 API Route Handler、23 个 Prisma Model、10 个 Prisma Enum、45 个 lib TypeScript 文件、10 个 UI component、27 个测试文件、17 个脚本文件。
- Prisma Client 输出 app/generated/prisma；TypeScript @/* 指向仓库根目录。
- lib/prisma.ts 与 prisma.config.ts 使用全局 DATABASE_URL；缺失时只使用不可连接的 loopback sentinel（127.0.0.1:1），不会回退到本地开发库或生产库。拆分后分别使用 SSO_DATABASE_URL 和 CALENDAR_DATABASE_URL。

## 页面目标归属
| 当前路径 | 目标 |
|---|---|
| /calendar/[year]、/calendar/[year]/festivals | Calendar |
| /admin/china-festivals、/admin/festivals、/admin/holidays | Calendar |
| /login、/register、/forgot-password、/reset-password | SSO |
| /opaque-recovery/confirm | SSO |
| /account | SSO；Calendar 保留跳转入口 |
| / | 待确认最终由 SSO Dashboard 承载还是跳转 Calendar |

## API 目标归属
### SSO
| 路径 | 方法 | 当前保护方式 |
|---|---|---|
| /api/auth/login、register、logout | POST | 登录/注册公开入口；logout 撤销当前会话 |
| /api/auth/forgot-password、reset-password | POST | 限速、邮件预算/熔断、token 校验 |
| /api/auth/opaque/login/start、finish | POST | 原型开关、协议挑战和限速 |
| /api/auth/opaque/registration/start、finish | POST | 当前 Session、旧密码重新验证、单次挑战 |
| /api/auth/opaque/recovery/** | POST | 恢复事务、邮件令牌/恢复码、限速 |
| /api/account/avatar | GET/POST/DELETE | 当前登录用户 |
| /api/account/profile | PATCH | 当前登录用户 |
| /api/account/password | PATCH | 当前登录用户、旧密码验证、会话撤销 |
| /api/account/opaque-recovery-codes | POST | 当前用户、OPAQUE 新鲜证明、限速 |

### Calendar
| 路径 | 方法 | 当前保护方式 |
|---|---|---|
| /api/festivals | GET/POST | 登录用户；USER/ADMIN 与 PERSONAL/PUBLIC 规则 |
| /api/festivals/[id] | PATCH/DELETE | 登录用户；管理员或记录所有权 |
| /api/settings | PATCH | 当前登录用户，按 userId 读写 |
| /api/admin/annual-schedules/** | POST/PATCH/DELETE | 直接检查 role === ADMIN |
| /api/admin/china-festivals/** | GET/POST/PATCH/DELETE | 直接检查 ADMIN |
| /api/admin/holiday-rules/** | POST/PATCH/DELETE | 直接检查 role === ADMIN |

当前 ADMIN 判断只是旧实现事实。目标是注册资源动作并由 SSO PDP 决策，Calendar 后端 SDK/PEP 强制执行；前端隐藏菜单不构成授权。

## 模块归属
- lib/session.ts：当前 Cookie、Session 查询、撤销/过期、credentialVersion 检查和签发；属于 SSO 迁移核心。
- lib/security/**：密钥文件、KeyProvider、OPAQUE、恢复、Session 持久化和限速，目标归 SSO。
- Calendar 领域：calendar.ts、calendar-bootstrap.ts、china-holidays.ts、holiday-data.ts、holiday-defaults.ts、holiday-types.ts、festival-dto.ts、server/holiday-import.ts。
- schemas/auth.ts 归 SSO；calendar/china-festival/holiday-import schemas 归 Calendar。
- account-settings、auth-form、password-recovery-form、opaque-registration-prototype、opaque-recovery-codes 归 SSO；日历及节日管理组件归 Calendar。
- 顶部导航需拆分平台入口与 Calendar 导航职责。纯通用代码只有被两个 app 实际复用时才抽包。

## 配置与脚本
- 根 package.json 混合 Next/React、lunar-javascript、OPAQUE、Prisma、SMTP、YAML 和测试依赖；迁移后根目录只保留 workspace 工具。
- 当前只有一套 prisma/schema.prisma 和 migrations；未来分为 apps/sso/prisma 与 apps/calendar/prisma。
- next.config.ts、tsconfig、PostCSS/Tailwind、字体同步脚本、public assets、部署和备份恢复脚本都假设单体根目录。
- Calendar：seed-china-festivals.ts、sync-fonts.mjs。
- SSO：seed-admin.ts（需重新设计安全管理员引导）、auth key scripts、OPAQUE scripts。
- backup-db.sh、restore-db.sh、deploy-ubuntu.sh 必须改成明确 app 目标，不能模糊选择数据库。

## 关键风险与未完成核验
1. CalendarSettings.userId、CustomFestival.userId、StatutoryRuleSet.importedById、AnnualHolidaySchedule.importedById 当前关联 User。先完成主体映射与跨库迁移设计，再在独立 migration 中改为不可变 SSO subject ID；机械搬迁不得删除关系。
2. AuthSession、AuthDevice、RecoveryChallenge、SecureChannel 及 OPAQUE Recovery 仅保留标量 ID 逻辑引用；Prisma relation 与物理 FK 已清理，所有 owner/session/device/recovery 组合必须由领域服务在同一事务内验证。
3. 还需逐个审查 27 个 API 的对象所有权、字段写入范围、批量操作和错误路径。
4. 还需审查 Server Component、Server Action、客户端组件对身份模块和 Prisma 的直接依赖。
5. 还需审查 migration SQL、原始 SQL、事务和 User 行锁是否存在跨域依赖。
6. 本次没有连接数据库，也没有运行 typecheck/test/build；不作测试通过声明。

## Phase 0 状态
- [x] 仓库文件树、页面、API、Prisma Model、配置和脚本初步统计。
- [x] 23 个 Model 的 SSO/Calendar 所有权初判。
- [x] 27 个 API 的路由级归属和明显鉴权入口初步分类。
- [ ] API 数据范围/字段授权全量审查。
- [ ] Server Component、Server Action、组件身份依赖全量审查。
- [ ] migration 与原始 SQL 跨域依赖审查。
- [ ] 逐文件迁移映射和迁移前测试基线。

## 8. 页面与身份依赖审查（已核验路径）

- `app/layout.tsx` 调用 `getCurrentUser()` 并把用户传入全局布局；未来 SSO/Calendar 分离后，必须定义由 SSO 登录跳转、Calendar BFF/SDK 校验后的应用身份上下文，不能让 Calendar 直接查询 SSO Prisma。
- `app/calendar/[year]/page.tsx` 同时调用 `getCurrentUser()` 和 Calendar Prisma（读取 ChinaFestival）。这是最典型的双域页面：身份由 SSO 提供，节日数据由 Calendar 本地 DB 提供。
- `app/calendar/[year]/festivals/page.tsx` 根据 `user.role` 分支重定向，未来改为 SSO PDP 的页面访问决策/权限视图；API 仍须单独鉴权。
- `app/admin/china-festivals/page.tsx`、`app/admin/festivals/page.tsx`、`app/admin/holidays/page.tsx` 直接判断 `user.role === ADMIN`，并直接查询 Calendar Prisma。拆分后应由 Calendar PEP 请求 SSO PDP 检查具体资源动作，再访问 Calendar DB。
- `app/account/page.tsx` 与 `components/site-header.tsx` 使用身份用户上下文；账户功能目标归 SSO，Calendar 顶栏只消费最小化的应用用户上下文。
- `components/site-header.tsx` 目前直接调用 `/api/auth/logout`，并按 USER/ADMIN 显示菜单；未来退出应走 SSO OIDC logout/应用会话清理流程，菜单显示由权限视图驱动。
- `components/calendar-studio.tsx` 调用 `/api/settings`；`festival-manager.tsx` 调用 `/api/festivals`；`china-festival-manager.tsx` 与 `admin-holiday-manager.tsx` 调用各自 Calendar API。业务组件可留 Calendar，但所有写 API 必须在服务端执行 PEP/PDP 授权与对象范围校验。
- 当前 `proxy.ts` 主要处理安全响应头、规范化重定向和 API 响应头；不能将它视为完整的页面或 API 授权层。
- 当前仓库未发现独立 Server Action 文件；需在迁移时继续检查 Route Handler 之外的 Server Component 数据访问与组件内 fetch 调用。

## 9. API/组件权限边界补充

- 前端按钮/菜单的显示控制只能改善交互，不是安全边界。
- 管理端导入、启用/禁用、删除、导出等操作应拆成独立资源动作；不可用一个粗粒度 ADMIN 权限代替。
- 个人节日读取需区分本人私有记录与管理员公开记录；更新/删除必须在 Calendar DB 查询条件中同时绑定目标 subject ID，不能只依赖先前 UI 检查。
- Calendar Settings 更新必须限定当前 subject 的记录及允许写入字段。
- 中国节日库、法定规则和年度安排需要区分 list/read/create/import/activate/deactivate/delete/export 等动作。
- 页面和 API 的授权结果应由同一资源 Manifest 定义，但每个 API/Server Action 必须独立重新执行服务端授权。


## 10. API Route Handler 逐路由授权初审（27 个路由）

本节是静态代码审查，不代表已实现 SSO PDP/PEP。当前所有 Route Handler 仍运行在单体 Next.js/单 Prisma Client 内。

### 10.1 身份账户 API（4）

| 路由 | 当前身份/对象边界 | 迁移归属与后续要求 |
|---|---|---|
| `/api/account/avatar` GET/POST/DELETE | `getCurrentUser()`；查询/更新均绑定 `current.id` | SSO；动作拆为 profile.avatar.read/update/delete；头像数据留 SSO |
| `/api/account/profile` PATCH | 仅更新当前用户 nickname | SSO；profile.update，字段白名单保留 |
| `/api/account/password` PATCH | 当前用户 ID；事务锁 User、验证旧密码、更新凭据并撤销会话 | SSO；credential.password.change，保留原子事务 |
| `/api/account/opaque-recovery-codes` POST | 当前会话用户 + rate limit + 新鲜 OPAQUE 证明；credentialVersion/挑战归属校验 | SSO；recovery-code.issue，强证明和一次性消费不可弱化 |

### 10.2 管理业务数据 API（6）

| 路由 | 当前身份/对象边界 | 迁移归属与后续要求 |
|---|---|---|
| `/api/admin/annual-schedules/import` POST | 管理员角色检查；导入记录 importedById=user.id | Calendar；schedule.import，导入动作独立授权 |
| `/api/admin/annual-schedules/[id]` PATCH/DELETE | 管理员角色检查；按全局 ID 查找/修改/删除 | Calendar；schedule.activate/deactivate/delete，逐对象检查 |
| `/api/admin/holiday-rules/import` POST | 管理员角色检查；导入事务维护版本有效期 | Calendar；statutory-rules.import |
| `/api/admin/holiday-rules/[id]` PATCH/DELETE | 管理员角色检查；按全局 ID 修改/删除 | Calendar；statutory-rules.activate/deactivate/delete |
| `/api/admin/china-festivals` GET/POST | 管理员角色检查；分页搜索/创建，country 固定 CN | Calendar；china-festival.list/create |
| `/api/admin/china-festivals/[id]` PATCH/DELETE | 管理员角色检查；按 ID + country=CN 修改/删除；启用状态单独分支 | Calendar；china-festival.update/toggle/delete |

现有实现没有 SSO Resource Manifest，也没有细分角色 scope；后续要按动作注册资源，不可将 ADMIN 直接映射为全部权限。

### 10.3 认证与恢复 API（14）

| 路由 | 当前边界 | 迁移归属与后续要求 |
|---|---|---|
| `/api/auth/register` | Zod 注册输入；服务端固定 USER；按 email 查重 | SSO；registration.create，角色不能由客户端指定 |
| `/api/auth/login` | 按 email 查用户、验证 legacy 密码、创建 Session | SSO；OIDC 登录流程最终由 SSO 持有 |
| `/api/auth/logout` | 撤销当前 Cookie 对应 Session | SSO；统一会话注销 |
| `/api/auth/forgot-password` | Zod 邮箱输入、限流/防枚举、只为适用凭据发邮件 | SSO；恢复请求不泄露账户存在性 |
| `/api/auth/reset-password` | 一次性 token 摘要查找；事务锁 User、更新凭据、撤销会话并消费 token | SSO；保持一次性和事务顺序 |
| `/api/auth/opaque/login/start` | 公共入口；按 email 取 OPAQUE 记录，不存在时走 dummy record | SSO；保留账户枚举防护 |
| `/api/auth/opaque/login/finish` | 验证登录状态/账户凭据版本后创建认证 Session | SSO；认证成功后签发 SSO 会话/OIDC code |
| `/api/auth/opaque/registration/start` | 当前用户会话发起注册挑战 | SSO；需要认证用户上下文 |
| `/api/auth/opaque/registration/finish` | 当前用户 + 限流 + 数据库行锁 + challenge/credential 归属验证 | SSO；保留防重放和并发控制 |
| `/api/auth/opaque/recovery/start` | 公共入口；邮箱查找后发起恢复，但对外统一响应 | SSO；不得泄露账号存在性 |
| `/api/auth/opaque/recovery/confirm-email` | 依赖恢复 token/挑战状态 | SSO；一次性 token 校验 |
| `/api/auth/opaque/recovery/verify-code` | 依赖恢复交易 ID、限流和恢复码原子消费 | SSO；恢复码不可重放 |
| `/api/auth/opaque/recovery/registration/start`、`finish` | 恢复流程授权挑战；绑定 recovery/user 并限流 | SSO；保留复合归属约束 |

### 10.4 Calendar API（3）

| 路由 | 当前身份/对象边界 | 迁移归属与后续要求 |
|---|---|---|
| `/api/festivals` GET/POST | GET 按 ADMIN/本人 PERSONAL/ADMIN 创建 PUBLIC 过滤；POST 服务端决定 PERSONAL/PUBLIC | Calendar；festival.list/create，所有查询都需按 subject ID 限定 |
| `/api/festivals/[id]` PATCH/DELETE | 通过 editableFestivalWhere 将 USER 限定为本人 PERSONAL，ADMIN 可管理全局 | Calendar；festival.update/delete，PDP 动作 + SQL 对象条件双重执行 |
| `/api/settings` PATCH | upsert 使用当前 user.id；输入为完整 settings schema | Calendar；settings.update；字段级允许列表需要在 schema 与授权策略中明确 |

注：当前目录树共 27 个 Route Handler 文件：账户 4、管理业务 6、认证/恢复 14、Calendar 3。表格按路由文件计数，不按 HTTP 方法计数。

### 10.5 发现的统一授权缺口

- 绝大多数业务 API 使用本地 `getCurrentUser()`，并在管理员路由直接判断 `role === "ADMIN"`；尚无统一 PDP 决策 ID、Resource Manifest 版本或授权审计关联。
- Calendar API 的对象级保护目前集中在自定义节日和设置；管理数据按全局 ID 操作，未来需让 PEP 在操作前向 PDP 提供 resource type、resource ID、action、subject、application、tenant/context。
- Calendar Settings schema 允许整组设置字段更新；如果将来需要细粒度授权，应明确字段组/字段动作，不应只靠一个 `settings.update`。
- 中国节日编辑 schema 对输入字段有约束，但需要区分字段更新与启停动作，避免一个 PATCH 动作覆盖所有操作。
- API 的 Zod 校验解决输入形状，不等同于授权；所有 API/Server Action 必须独立检查身份、应用访问权、资源动作和对象范围。
- 当前单体用户/Session 查询使用显式标量 ID 与服务端会话校验，不依赖 Prisma model relation；拆分后 Calendar SDK 必须验证来自 SSO 的签名主体上下文，不能信任客户端传来的 userId。
- 新增逻辑删除状态后，SSO 登录/会话恢复和 OIDC code/token 签发都必须拒绝已逻辑删除主体；Calendar 侧不得删除/改写其 subject ID 标量逻辑引用。现有业务 API 不应把“用户存在”作为删除子应用数据的条件。


## 11. 逐目录迁移映射（Phase 0 规划基线）

以下为路径归属建议；WP1 只做机械迁移，不在同一提交中改变认证协议、授权语义或数据结构。

### 11.1 根目录与 workspace

| 当前路径 | 目标位置/处理 |
|---|---|
| `package.json`、`pnpm-lock.yaml` | 根 workspace；脚本改为显式 `--filter` 或 workspace 命令 |
| `pnpm-workspace.yaml` | 新增根 workspace 清单，纳入 apps 与 packages |
| `tsconfig.json`、`next.config.ts`、`postcss.config.mjs` | Next.js 应用配置分别进入 apps；根只保留必要的共享 TS 基础配置 |
| `.env.example` | 根提供变量索引；apps/sso 与 apps/calendar 各自提供专属示例，明确 `SSO_DATABASE_URL` / `CALENDAR_DATABASE_URL` |
| `README.md`、`AGENTS.md`、`PRODUCT_ANALYSIS.md` | 根级项目说明与协作规范，按需拆分子应用说明 |
| `docs/**` | 保留根目录，架构与安全规范作为全仓统一规范 |
| `Dockerfile`、`docker-compose.yml`、`install.sh`、`deploy/**` | 先盘点生产部署依赖再调整；本地开发继续使用现有本地 PostgreSQL，不引入 Docker Compose 工作流 |

### 11.2 apps/sso

| 当前路径 | 目标位置 |
|---|---|
| `app/login`、`app/register`、`app/forgot-password`、`app/reset-password`、`app/opaque-recovery` | `apps/sso/app/**` |
| `app/account` | `apps/sso/app/account` |
| `app/api/auth/**`、`app/api/account/**` | `apps/sso/app/api/**` |
| `components/auth-form.tsx`、`components/password-recovery-form.tsx`、`components/account-settings.tsx`、`components/opaque-recovery-codes.tsx`、`components/opaque-registration-prototype.tsx` | `apps/sso/components/**` |
| `lib/session.ts`、`lib/password.ts`、`lib/auth-rate-limit.ts`、`lib/security/**`、`lib/opaque-account-recovery-email.ts`、`lib/password-reset-email.ts` | `apps/sso/lib/**` |
| `scripts/init-auth-key-file.ts`、`scripts/check-auth-key-file.ts`、`scripts/audit-auth-key-registry.ts`、`scripts/register-auth-key-metadata.ts`、`scripts/init-opaque-*.ts`、`scripts/seed-admin.ts` | `apps/sso/scripts/**` |
| `tests/auth-*.test.ts`、`tests/opaque-*.test.ts`、`tests/password*.test.ts`、密钥/恢复相关测试 | `apps/sso/tests/**` |
| `prisma/schema.prisma` 中 18 个身份/认证/安全模型 | `apps/sso/prisma/schema.prisma`，独立 migration 历史和生成客户端 |

### 11.3 apps/calendar

| 当前路径 | 目标位置 |
|---|---|
| `app/calendar/**`、`app/admin/**` | `apps/calendar/app/**` |
| `app/api/festivals/**`、`app/api/settings/**`、`app/api/admin/**` | `apps/calendar/app/api/**` |
| `components/calendar-studio.tsx`、`components/festival-manager.tsx`、`components/china-festival-manager.tsx`、`components/admin-holiday-manager.tsx` | `apps/calendar/components/**` |
| `lib/calendar.ts`、`lib/calendar-bootstrap.ts`、`lib/china-holidays.ts`、`lib/festival-dto.ts`、`lib/holiday-*.ts`、`lib/server/holiday-import.ts`、Calendar schemas | `apps/calendar/lib/**` |
| `data/holiday-standards/**` | `apps/calendar/data/holiday-standards/**` |
| `public/favicon.svg`、`public/fonts/**`、`app/globals.css`、`app/fonts.generated.css` | `apps/calendar/**` |
| `scripts/seed-china-festivals.ts`、`scripts/sync-fonts.mjs`、Calendar 测试 | `apps/calendar/scripts/**`、`apps/calendar/tests/**` |
| `prisma/schema.prisma` 中 5 个 Calendar 模型 | `apps/calendar/prisma/schema.prisma`，独立 migration 历史和生成客户端 |

### 11.4 跨应用共享 packages

- `packages/sso-contracts`：OIDC claims、Subject ID、应用注册 Manifest、资源/动作标识、PDP request/decision、审计事件 schema；纯类型/协议，不包含 Prisma Client。
- `packages/sso-sdk`：Calendar 服务端验证 SSO 身份上下文、调用 PDP、构造 PEP helper；不暴露可由浏览器伪造的 userId 授权入口。
- `packages/config`：仅共享稳定的 lint/tsconfig/build 配置；不把业务逻辑或 DB client 放入共享包。
- 不提前抽取更多 packages；只有存在真实跨应用复用时再拆。

### 11.5 迁移边界提醒

- `app/layout.tsx` 不能机械复制其当前 `getCurrentUser()` 调用；Calendar layout 应消费 SSO SDK 提供的最小身份上下文。
- 根路径 `app/page.tsx` 的最终职责应重新定义为 SSO Dashboard 或应用入口，不在 WP1 机械移动时擅自改变路由体验。
- `app/api/admin/**` 全部是 Calendar 业务数据 API，不因路径含 admin 就迁入 SSO；SSO 提供 PDP，Calendar 保留业务 PEP 和数据库操作。
- `app/api/account/**` 是身份账户与凭据管理，迁入 SSO；头像也属于身份档案。
- `proxy.ts` 当前安全头与重定向逻辑需分别归属；不要将其当作授权中枢。
- `lib/prisma.ts` / `prisma.config.ts` 不应成为跨应用共享模块；每个 app 有自己的 Prisma Client、schema、migration、连接环境变量。
- `types/lunar-javascript.d.ts` 属于 Calendar。
- 字体、节日标准 YAML、节日 seed 不应进入 SSO。
- 数据迁移采用原始 Subject ID 保留策略；用户逻辑删除不触发子应用数据变更。


## 12. Phase 0 状态与当前工程基线（2026-12-23）

本次 Git tree 重新统计：334 个 tracked files、12 个页面入口、27 个 Route Handler、23 个 Prisma Model、10 个 Prisma Enum、45 个 lib TypeScript 文件、10 个 UI component、27 个测试文件、17 个脚本文件、26 个历史/前向 Migration 文件。

运行时和工程基线已更新为 Node.js 24.24.0、pnpm 10.12.1、Next.js 16.4.6、Prisma 7.10.1。根目录仍是单一 Next.js 应用；尚未创建 `pnpm-workspace.yaml`、`apps/sso`、`apps/calendar` 或共享 packages。

数据库策略状态：Prisma Schema 零 `@relation` / model-to-model relation fields；`relationMode = "prisma"` 禁止；前向 Migration `20261223120000_remove_physical_foreign_keys` 已新增。CI 在隔离 PostgreSQL 中验证全部 Migration 后物理 FK 和用户定义 Trigger 均为零。生产数据库尚未执行该 Migration。

CI 基线：Node 24、PostgreSQL 16、独立空库 Migration validation、隔离 PostgreSQL integration、Typecheck、Next.js production build 和 OCI image build 已纳入 `.github/workflows/ci-cd.yml`。Push run `51274290353` 与 PR run `51274297275`（提交 `4dbb807`）均通过。当前 PR #72 仍为 Open + Draft + 未合并。

Phase 0 仍有待完成项：27 个 API 的完整字段级/对象级授权映射、Server Component 数据访问与身份依赖全量盘点、所有迁移/原生 SQL 的跨域依赖逐文件复核，以及 27 个测试文件的 import/setup/teardown 逐文件迁移审查。完成这些后再开始 WP1 的 Calendar 机械迁移；不得把 SSO 数据迁移或 OIDC 切换混入 WP1。


## 13. 测试文件逐文件导入与隔离边界复核（2026-12-23）

本轮按当前分支 feat/opaque-rfc9807-prototype 逐个读取 27 个测试文件的 import、数据库客户端初始化标记、测试辅助函数和临时资源生命周期线索。该复核用于确定迁移归属和拆分风险；不替代逐个测试用例断言审查，也不代表已经移动测试或创建 workspace。

### 13.1 更新后的归属初判

| 目标归属 | 文件 | 数量 | 说明 |
|---|---|---:|---|
| SSO | atomic-key-file、auth-persistence.integration、auth-session-version.integration、client-ip、file-key-provider、init-auth-key-file、key-provider-factory、key-registry-audit、opaque-account-recovery-completion.integration、opaque-account-recovery-email.integration、opaque-auth-session.integration、opaque-login-completion.integration、opaque-login-http.integration、opaque-login-routes、opaque-login-state.integration、opaque-protocol.integration、opaque-recovery-code-consumption.integration、opaque-recovery-code-store.integration、opaque-recovery-code、opaque-recovery-registration.integration、opaque-registration-challenge.integration、password-reset-email-control.integration、password、read-limited-json | 24 | client-ip 与 read-limited-json 当前位于 lib/security 并服务于认证/安全入口，第一阶段随 SSO 迁移；只有未来出现真实跨应用复用时才重新评估共享包。 |
| Calendar | calendar、calendar-data.integration | 2 | 纯日历规则逻辑与 Calendar 数据归属/并发集成测试。 |
| 根级工程工具 | database-target | 1 | 测试数据库目标保护逻辑，不属于任一业务域；WP1 保留根级 tooling test，待根工具结构确定后再迁移。 |

### 13.2 数据库与测试资源边界

- 当前共有 15 个 *.integration.test.ts；其中 Calendar 数据集成测试为 1 个，其他 14 个属于 SSO 认证/安全子域或其协议集成。
- 数据库集成文件直接使用 @prisma/adapter-pg 和当前根目录生成的 Prisma Client；它们不是跨应用测试，也没有发现 Calendar 测试直接导入 SSO 领域服务的证据。
- 数据库集成测试读取 AUTH_PERSISTENCE_TEST_DATABASE_URL，迁移后必须分别改为 SSO_TEST_DATABASE_URL 与 CALENDAR_TEST_DATABASE_URL，不能让两个 app 共用一个可写测试库。
- OPAQUE HTTP 集成测试会启动独立 Node 子进程/Next.js 服务，并使用临时密钥目录、临时构建目录和独立监听端口；迁移到 SSO 后必须将 cwd、Next.js 配置、构建输出目录和临时环境变量全部限定在 apps/sso。
- OPAQUE 登录/恢复相关集成测试普遍通过 tests/helpers/delete-user-fixtures.ts 创建/清理用户及其逻辑引用；该 helper 应随 SSO 测试迁移，不得被 Calendar 测试复用。
- 密钥文件、KeyProvider 和初始化脚本测试创建系统临时目录/文件；不读取用户正式 AUTH_KEY_FILE，迁移时保留临时目录隔离和 finally 清理。
- calendar-data.integration.test.ts 当前也使用根生成的 Prisma Client 和同一测试 URL；WP1 将它与 Calendar schema/client 一起迁入，必须先接入 Calendar 专属测试连接保护。
- opaque-protocol.integration.test.ts 是协议级集成测试，不依赖 Prisma 数据库；迁移后仍归 SSO，但可在无数据库的 SSO unit/contract 阶段运行。

### 13.3 对迁移计划的修订

1. 原 22 个 SSO 候选 + 3 个待确认候选，更新为 24 个 SSO、2 个 Calendar、1 个根级工程工具。此调整只明确当前源码依赖归属，不代表将来永远禁止共享。
2. WP1 机械迁移 Calendar 时，只移动 calendar.test.ts、calendar-data.integration.test.ts 及其 Calendar 依赖；不提前搬动 SSO tests，也不把 database-target.test.ts 塞入 Calendar。
3. WP2 建立 apps/sso 后，再移动其余 24 个测试及 SSO 专属 fixtures；生成客户端 import 必须改为 SSO 自己的 Prisma Client。
4. 所有测试脚本必须按 app 显式选择测试文件，不允许继续使用根级 tests/*.integration.test.ts 跨项目 glob。
5. 测试迁移前后需保持断言语义、并发场景、隔离密钥/临时目录和清理行为；仅改变路径、import 与环境变量归属，不在机械搬迁中顺便重写测试。
6. 本轮只完成 import/资源边界的第一轮静态复核；仍需在迁移前逐文件审查完整 setup/teardown、fixture 清理覆盖、并发测试是否共享全局资源，并以独立 CI 验收确认。

因此，Phase 0 的“测试文件初步归属”子项可视为完成；“迁移前逐文件 setup/teardown 深度审查”仍保持未完成，不提前关闭整个 Work Package 0。
