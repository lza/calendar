# Monorepo 迁移盘点（Phase 0）

> 基线：feat/opaque-rfc9807-prototype @ fde85ffa254bb18f37140ecabfa3676893f39de7。静态代码盘点，不代表已迁移或已完成测试。

## 工程概况
- 单一 Next.js 16.4.6 应用；pnpm 10.12.1；Node >=20.19；React 19；Tailwind 4；Prisma 7/PostgreSQL；Zod 4。
- 当前统计：300 个 tracked files、12 个页面入口、27 个 API Route Handler、23 个 Prisma Model、10 个 Prisma Enum、39 个 lib 文件、10 个 UI component、24 个测试文件、14 个脚本。
- Prisma Client 输出 app/generated/prisma；TypeScript @/* 指向仓库根目录。
- lib/prisma.ts 与 prisma.config.ts 使用全局 DATABASE_URL，缺失时回退本地 calendar 数据库。拆分后必须取消 fallback，分别使用 SSO_DATABASE_URL 和 CALENDAR_DATABASE_URL。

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
2. AuthSession、AuthDevice、RecoveryChallenge、SecureChannel 存在复合关系；OPAQUE recovery 的令牌、恢复码、挑战也有跨模型关系，必须按 FK 顺序迁移。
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
