# Monorepo 与独立 SSO 平台架构方案

> **2026-12-27 当前技术栈权威说明：** 本文早期阶段盘点和迁移历史中出现的 Prisma Client / Prisma Schema / Prisma Migration 仅为历史事实；不得作为当前目标或可执行指令。当前和未来所有模块统一使用 Drizzle ORM + drizzle-zod，每个独立应用拥有自己的 Drizzle schema、`drizzle/` migrations、`drizzle.config.ts`、seed、连接配置及 runtime/migrator 身份。历史 Prisma SQL 仅只读保存在 `archive/prisma-migrations/`，不得执行或用于初始化。当前技术规范以 [全局数据库与 API 契约规范](./database-and-api-contract-standard.md) 为准。

## 1. 目标

将当前单体“雕刻时光”应用演进为 pnpm workspace Monorepo。SSO 是独立、可部署的公共身份与访问控制平台；日历是第一个业务子项目。后续业务应用通过标准接入协议和 SDK 接入，不复制用户、认证、RBAC、审计实现。

配套设计文档：
- [SSO 安全架构总纲](../security/sso-security-architecture.md)
- [SSO Authorization Architecture v1.0（授权架构规范草案）](./sso-authorization-architecture-v1.md)
- [SSO Resource Manifest 与 RBAC 模型](./sso-resource-manifest-rbac.md)
- [SSO 数据库 ER 模型](./sso-database-er-model.md)
- [PostgreSQL 数据库设计与开发规范](./postgresql-database-development-standard.md)
- [存量数据库逻辑引用完整性审计矩阵](./database-reference-integrity-migration.md)
- [历史逻辑引用整改清单（只读盘点快照）](./database-logical-reference-inventory.md)
- [全局架构规范索引（唯一入口）](./PLATFORM-ARCHITECTURE-STANDARDS.md)
- [全平台架构与治理宪章](./platform-architecture-governance-constitution.md)
- [新模块登记与治理准入规范](./module-onboarding-and-governance-standard.md)
- [Monorepo 自动化测试架构与质量门禁](./monorepo-testing-strategy.md)
- [通用无服务器部署与云厂商中立运行架构](./serverless-deployment-architecture.md)
- [GitHub Actions 自动测试验收与 CI/CD 规范](./github-actions-ci-cd.md)
- [测试拆分实施基线与迁移清单](./monorepo-testing-migration-baseline.md)
- [SSO / Monorepo 整体架构审查与待确认事项](./sso-architecture-review.md)

核心原则：

1. **身份、授权、资源注册和安全审计集中归属 SSO。** 业务应用不维护独立用户体系、角色表或权限判定规则。
2. **应用声明资源，SSO 管理资源。** 子项目通过版本化资源清单声明资源类型、动作、页面/API 绑定和属性约束；SSO 审核、注册、版本化并管理这些定义。
3. **前端与后端同源授权。** 前端通过 SSO 提供的授权视图控制菜单、页面和组件；服务端每个 API/Server Action 仍必须独立执行授权决策。
4. **RBAC + ABAC + 资源关系。** RBAC 判断主体可执行的动作，ABAC/关系策略判断目标对象、租户、归属、状态和字段范围。
5. **默认拒绝、最小权限、可审计。** 未注册资源、未知动作、策略服务不可用、权限数据不一致均拒绝。
6. **渐进式拆分。** 先模块化边界，再拆部署单元；不一次性重写认证协议或破坏现有数据。

## 2. Monorepo 目录目标

建议目标目录如下。该结构是逐步迁移后的目标，不要求在一次提交中创建全部目录：

```text
/
├─ apps/
│  ├─ sso/                         # 独立身份、授权、资源注册、审计与 Dashboard
│  │  ├─ app/                      # SSO Next.js 页面与 Route Handlers
│  │  ├─ components/
│  │  ├─ lib/                      # SSO 专属领域逻辑与服务
│  │  ├─ drizzle/                  # SSO 专属 schema、migrations、seed
│  │  ├─ drizzle.config.ts
│  │  ├─ package.json
│  │  └─ .env.example
│  └─ calendar/                    # 雕刻时光，独立部署的业务应用
│     ├─ app/
│     ├─ components/
│     ├─ lib/                      # Calendar 专属业务逻辑
│     ├─ drizzle/                  # Calendar 专属 schema、migrations、seed
│     ├─ drizzle.config.ts
│     ├─ package.json
│     └─ .env.example
├─ packages/
│  ├─ sso-contracts/                # 稳定 API/事件/manifest/授权决策契约与 Zod schema
│  ├─ sso-sdk/                      # 业务应用 PEP、服务端接入和浏览器权限视图
│  └─ config/                       # 共享 TypeScript/ESLint 等开发配置
├─ tooling/
│  └─ generators/                   # 后续需要时再增加应用脚手架
├─ pnpm-workspace.yaml
├─ pnpm-lock.yaml
└─ package.json                     # 仅 workspace 编排与开发工具
```

第一阶段刻意保持共享包数量少：

- `@carve-time/sso-contracts`：包含 OIDC/授权 API 类型、Resource Manifest schema、Overview Contract、审计事件 schema、错误码和版本兼容规则。使用 TypeScript + Zod；不依赖 Next.js、Drizzle、React 或任何 app。
- `@carve-time/sso-sdk`：为业务应用提供服务端 PEP（如 `requirePermission`、身份/委托上下文验证、审计提交）及浏览器端授权视图能力。通过明确的 package exports 分离 server/browser 入口，浏览器入口不得打包服务端依赖或秘密。
- `@platform/config`：只放共享开发工具配置，不放业务运行时代码。

第一阶段**不单独创建** `sso-server`、`sso-client`、`sso-resource-manifest` 等多个细碎包：SSO 的身份认证、PDP、资源注册、RBAC、审计领域逻辑直接归 `apps/sso`；manifest 的 schema 放在 contracts；业务接入能力统一由 SDK 暴露。只有出现明确独立发布、复用或依赖隔离需求时，才拆出新包。

依赖方向：

```text
apps/sso ───────────────► @carve-time/sso-contracts
   │
   └── SSO 专属领域逻辑（不作为共享包发布）

apps/calendar ──────────► @carve-time/sso-contracts
       │                 @carve-time/sso-sdk
       └── Calendar 专属领域逻辑

@carve-time/sso-sdk ──────► @carve-time/sso-contracts
@carve-time/sso-contracts  ──► Zod（及必要的纯类型依赖）
```

边界要求：

- `apps/sso` 是身份、凭据、会话、授权、资源注册和平台审计数据的唯一权威写入方。
- `apps/calendar` 不导入 SSO 数据库 client、不读写 SSO 数据库，也不复制 SSO 用户凭据或角色表。
- SSO 领域实现留在 `apps/sso`；不为了“复用”而把内部服务抽到共享包。
- `sso-sdk` 只通过稳定的 SSO API/协议工作，不直接访问 SSO 数据库；服务端入口提供 PEP，SSO 服务提供 PDP。
- `sso-contracts` 不依赖 Next.js、React、任何 ORM/数据库实现或具体业务应用。
- 业务包不得反向依赖 `apps/*`；禁止循环依赖和跨应用源码导入。
- 每个 app 独立 build、test、typecheck、deploy；根目录只负责编排，不隐式合并应用配置或数据库连接。
- 共享 UI 包暂不建立；出现多个应用真实复用同一无业务语义组件时再评估。
## 3. SSO 领域边界

SSO 是平台控制面，至少包含以下领域：

### 3.1 Identity & Authentication

- User、Credential、AuthSession、AuthDevice、Recovery、SecureChannel、认证策略和 step-up。
- 现有 OPAQUE/legacy 认证状态、credentialVersion、设备撤销和恢复事务迁入 SSO 所有权。
- OPAQUE 1.1.0 已知 WASM 风险及当前生产开关约束独立保留；Monorepo 拆分不构成升级或启用理由。
- SSO 对外提供标准化登录与授权码流程。推荐以 OIDC Authorization Code + PKCE 作为业务应用登录接入协议；OPAQUE 是 SSO 内部认证方式，不直接让每个业务应用实现 OPAQUE。
- 每个应用使用独立 client_id、精确登记 redirect URI、受众和令牌策略。授权码短时、单次消费；校验 state、nonce、PKCE。应用获得面向自身 audience 的身份结果，不共享 SSO 数据库会话 Cookie 作为业务 API 凭据。
- 不把访问令牌、刷新令牌或 Session 凭据放入 localStorage；优先使用服务端 BFF/HttpOnly Secure Cookie 模式。

### 3.2 Application Registry

SSO 管理每一个接入应用：

- appId（不可变）、clientId、名称、状态、环境、所有者、回调地址、登出地址、允许的来源和令牌受众。
- 应用状态：DRAFT、PENDING_REVIEW、ACTIVE、SUSPENDED、RETIRED。
- 应用密钥/凭据采用独立用途、版本化、可轮换和撤销；禁止把客户端密钥放入浏览器。
- 资源清单版本与应用发布版本关联；未经批准的资源清单不能自动获得有效权限。
- 一个用户可在不同应用中拥有不同角色；平台级角色与应用级角色明确分层。

### 3.3 Resource Registry（核心）

资源注册统一收口 SSO。建议资源层级：

```text
Application
  └─ Module
      └─ ResourceType
          └─ Action
              ├─ UI bindings (navigation/page/component/action)
              ├─ API bindings (route/method/server action)
              └─ Attribute schema (owner/tenant/status/field constraints)
```

资源标识采用稳定、全局命名空间，例如：

- `calendar.calendar.read`
- `calendar.profile.update`
- `calendar.festival.personal.create`
- `calendar.festival.global.delete`
- `calendar.holiday_rules.import`
- `calendar.user.roles.assign`（若该管理能力属于平台控制面，则应归入 SSO 命名空间，而非 Calendar）
- `project-x.invoice.approve`

推荐注册实体：

- Application：应用身份和生命周期。
- ResourceNamespace：应用拥有的资源命名空间。
- ResourceType：资源类型、描述、所属模块、敏感级别、是否包含个人数据。
- ResourceAction：动作定义（read/create/update/delete/export/approve/revoke 等可扩展动作）。
- ResourceBinding：资源动作与页面、组件、API route、Server Action 的绑定。
- AttributeDefinition：对象属性/关系约束的 schema（如 ownerSubjectId、tenantId、status、classification）。
- ResourceManifestVersion：完整清单、版本、摘要、提交者、审核者、生效时间和兼容状态。
- ResourceDeprecation：弃用/迁移映射，防止移除资源时遗留未清理授权。

资源清单示例（仅表达结构，实际 schema 由 contracts 包校验）：

```yaml
application: calendar
manifestVersion: 1
resources:
  - key: festival.personal
    module: calendar
    actions: [read, create, update, delete]
    attributes:
      ownerSubjectId: { type: subject-id, required: true }
    bindings:
      ui:
        - route: /calendar/settings/festivals
          action: read
        - component: festival.create
          action: create
      api:
        - method: GET
          route: /api/festivals
          action: read
        - method: POST
          route: /api/festivals
          action: create
  - key: festival.global
    module: content-admin
    actions: [read, create, update, delete, activate]
    attributes:
      scope: { enum: [global] }
    bindings:
      api:
        - method: POST
          route: /api/admin/festivals
          action: create
```

注册治理规则：

1. 应用提交 manifest，SSO 校验命名空间归属、schema、动作、绑定唯一性和版本兼容性。
2. 资源注册是平台管理操作，必须由有权的应用管理员/平台管理员批准；应用运行时不能自行注册任意权限或授予自身角色。
3. manifest 只能声明“存在什么资源/动作”，不能声明“谁拥有权限”。权限授予由 SSO RBAC 管理。
4. manifest 更新必须审计；删除/弃用资源前必须检查角色授权、策略引用和活动绑定。
5. 未注册、未批准、已停用或版本不兼容的资源一律拒绝。
6. CI 校验业务代码中受保护的 route/page/action 是否都能映射到 manifest，防止出现未登记接口。
7. 资源注册可由部署流水线提交候选版本，但生产生效必须经过 SSO 控制的审批/签名流程。

> Resource Manifest、三类注册中心、Calendar 首批资源目录、PDP/PEP 协议及注册审核流程的详细规范见 [SSO Resource Manifest 与 RBAC 注册模型](./sso-resource-manifest-rbac.md)。该文档是本方案第 3、4、8 节的实施细化，不改变本文件确定的边界。

> 安全总纲、威胁模型、OIDC/JOSE、Session/Device、混合授权治理、密钥生命周期、应用信任、审计与安全验收约束见 [SSO 安全架构总纲](../security/sso-security-architecture.md)。

> SSO 数据库概念实体、ER 关系、唯一约束、应用层复合引用校验、授权作用域、密钥/令牌生命周期及审计/outbox 边界见 [SSO 数据库 ER 模型设计](./sso-database-er-model.md)。

## 4. 统一 RBAC 与细粒度授权

### 4.1 角色和授权作用域

不要将角色固定成全局 USER/ADMIN。授权分配应有明确作用域：

- PLATFORM：平台全局权限，仅适用于 SSO 控制面。
- APPLICATION：某个 appId 内的权限。
- ORGANIZATION/TENANT：某个组织/租户内的权限（预留，当前可不启用）。
- RESOURCE_DEFINITION：某个已注册资源类型/集合的授权范围；不用于给业务数据库中的单条记录建立角色分配。单条记录的 owner/member/shared-with 关系由业务应用本地维护并作为可信 ReBAC 属性提交 PDP。

核心实体：

- Role：角色定义及命名空间（平台角色或 app 角色）。
- Permission：指向已注册的 ResourceAction，不再维护与资源注册脱节的自由文本权限。
- RolePermission：角色包含的显式资源动作。
- RoleAssignment：主体、角色、scopeType、typed scope reference、授予者、有效期、撤销信息；使用明确的类型化标量引用字段，由 SSO 应用服务校验目标存在性、目标类型和 scope 一致性，并以 CHECK 约束保证 scopeType 与字段组合匹配；不得创建物理外键。
- DelegationPolicy：允许某角色将哪些角色/权限委派给谁；默认不可委派。
- AuthorizationPolicy：ABAC/关系条件，如 ownerSubjectId = authenticated subjectId、tenantId 匹配、资源状态允许。
- AuthorizationVersion：主体/角色/应用授权版本，用于及时失效缓存。

授权判定：

```text
authenticated subject
  -> active application + registered resource/action
  -> active session/device + credential version
  -> role assignment in matching scope
  -> role grants resource action
  -> ABAC/ownership/relationship conditions
  -> step-up / risk policy if required
  -> ALLOW or DENY (default)
  -> append audit event
```

统一决策 API 概念：

```ts
authorize({
  subject: { userId, sessionId, deviceId },
  applicationId: "calendar",
  resource: "festival.personal",
  action: "update",
  resourceContext: { resourceId, ownerSubjectId, status },
  requestContext: { requestId, ip, userAgent },
}): Promise<AuthorizationDecision>
```

决策结果应包含 allow/deny、稳定 reasonCode、policyVersion、authorizationVersion、必要的 obligations（如字段脱敏、step-up、审计级别），不能向客户端暴露内部敏感策略细节。

### 4.2 前端和后端统一

- SSO SDK 提供 `getAuthorizationView(appId)`，返回当前用户可见的导航、页面和操作能力；这是 UI 呈现数据，不是授权凭证。
- 页面加载使用 page-level resource/action；组件使用 action-level resource/action；字段展示遵循 field-level obligations。
- 服务端 route handler、Server Action、数据访问入口使用 `requirePermission/authorize`；每个请求都必须绑定明确的 appId/resource/action。
- 业务应用的 UI/API binding 必须与已批准 manifest 一致；CI 检查未登记绑定。
- 资源实例仍需传入可信服务端加载的 ownerSubjectId/tenantId/status；不能信任客户端传来的 ownerSubjectId 或角色。
- 对支持 OWNER 的资源，Creator 与唯一 Owner 是同一 Subject：创建时由服务端从认证上下文写入 ownerSubjectId，之后不可变，不允许所有权转让或指定其他 Owner。维护者、负责人、成员、协作者等其他身份通过业务 RELATION 表达。
- 资源的 createdOrganizationId 是创建时组织归属快照；currentOrganizationId 是资源自身的当前组织归属。Owner 的个人组织关系变化不自动改变资源组织归属；资源组织归属如需调整，必须由独立业务/组织治理操作完成。
- 高风险操作执行 step-up，并对角色授予、权限变更、导出、跨用户操作等启用职责分离。
- 权限撤销语义：撤权事务在 SSO DB 提交后，之后开始的 PDP 决策必须看到新版本并拒绝；已在撤权提交前取得 ALLOW 的在途请求可能完成当前业务事务。首期不缓存 ALLOW；不能依赖长寿命 JWT 内嵌角色作为唯一授权依据。
- SSO 不可用时，受保护操作 fail closed；可单独定义不涉及敏感数据的公开只读页面例外。

## 5. Accounting：统一审计

SSO 维护平台级统一 AuditEvent，事件至少包含：

- actor（用户/应用/系统）、session/device、applicationId。
- resource/action/permission、resourceId（按隐私策略处理）。
- outcome：SUCCESS、DENIED、FAILURE。
- occurredAt、requestId/correlationId、reasonCode、policyVersion。
- 脱敏后的字段变更摘要；不得记录密码、OPAQUE 消息/record、恢复码、token、Cookie、密钥、原始 body。
- 业务应用通过 SSO SDK 的受认证审计入口提交业务事件；应用事件需带 app 身份、签名/服务端凭据和幂等 eventId，SSO 校验来源并统一入库。
- 高风险业务变更与本地业务事务采用 transactional outbox：业务事务内写入变更和 outbox，可靠投递至 SSO；SSO 确认后可追踪投递状态。若法规/安全策略要求“审计必须与业务写入原子成功”，则采用同一数据库事务或同步审计确认模式，不能仅依赖异步日志声称原子性。
- 授权拒绝、资源注册、角色分配、策略变更、应用启停、令牌/密钥轮换、审计导出均纳入 SSO 审计。
- SSO 审计记录应用层追加式；独立归档/WORM 是防数据库管理员篡改的后续控制，不夸大单库 append-only 的能力。

## 6. 数据库与迁移边界

SSO 与每个业务应用采用**独立 PostgreSQL server/cluster 级别的物理隔离**，不是初期逻辑隔离、以后再拆：

- SSO 数据库：用户、凭据、会话、设备、恢复、安全策略、应用注册、资源注册、Role/Permission/Assignment、策略版本和平台审计。
- Calendar 数据库：日历设置、个人节日、中国节日、法定规则、年度调休安排等 Calendar 业务数据。
- 每个未来应用拥有自己的独立数据库实例、Drizzle schema、migration history、seed、连接配置和数据访问层。
- Calendar 业务表不通过数据库外键引用 SSO User 表；使用不可变 SSO subject ID，并通过 OIDC/受认证 API 验证身份。
- SSO 不直接运行 Calendar migration；Calendar 不导入 SSO 数据库 client。
- 禁止跨应用直接读写对方数据库、跨库 SQL、FDW/dblink、共享数据库账号或跨应用外键。
- 跨应用数据交换只通过认证 HTTPS API、OIDC/OAuth 或明确版本化的异步事件契约。
- 用户迁移采用双阶段：先迁移身份与安全数据并核对，再切换 Calendar 身份接入；保留可回滚窗口和一致性校验。不得把生产 OPAQUE 原型开关随目录移动而开启。

数据库配置约定：

| 应用 | 唯一连接变量 | Drizzle schema / migrations |
|---|---|---|
| SSO | `SSO_DATABASE_URL` | `apps/sso/drizzle/` |
| Calendar | `CALENDAR_DATABASE_URL` | `apps/calendar/drizzle/` |
| Future App X | `PROJECT_X_DATABASE_URL` | `apps/project-x/drizzle/` |

每个 app 的 `drizzle.config.ts` 与运行时配置必须显式读取本应用连接变量；连接变量缺失或目标身份不匹配时，Migration、seed 和运行时连接必须明确失败，不能静默回退到另一个 app 或默认数据库。

本地开发继续使用用户现有的本地 PostgreSQL 工作流，不引入 Docker Compose。由于物理隔离是架构硬要求，本地验收时 SSO 与 Calendar 应连接不同的 PostgreSQL server/cluster（可由本机独立 PostgreSQL 集群分别管理）；仅使用同一实例中的不同 database/schema 不能作为物理隔离验收通过的证据。所有测试数据库同样必须与生产实例隔离。
## 7. pnpm workspace 与工程约束

- 根 `package.json` 使用 `private: true`，固定 `packageManager` 和 Node engine；根目录不再承载 SSO 或 Calendar 的运行时依赖。
- `pnpm-workspace.yaml` 声明 `apps/*`、`packages/*`；统一使用根 `pnpm-lock.yaml`。
- 每个 app/package 有唯一 package name、显式 exports 和自己的依赖声明；内部依赖使用 `workspace:*`，禁止依赖 hoist 偶然可用。
- 根脚本只做 workspace 编排：`dev`、`build`、`typecheck`、`test`、`lint`、`check`。根命令不得隐式对所有 app 执行数据库迁移、seed 或 reset。
- 每个 app 自己定义 `db:generate`、`db:migrate`、`db:deploy`、`db:seed`、`db:studio`；调用时必须显式指定 workspace，例如 `pnpm --filter @carve-time/calendar db:deploy`。
- SSO 和 Calendar 不共享数据库 client、schema、migration history 或连接池。
- 环境变量按 app 划分：SSO 只读取 `SSO_*`，Calendar 只读取 `CALENDAR_*`；各 app 提供自己的 `.env.example`。根目录只放非秘密 workspace 工具配置，不放可被多个 app 误读的数据库连接变量。
- 密钥文件、SMTP 凭据、OIDC client secret 等按服务身份和用途隔离；浏览器 bundle 不得包含服务端秘密。
- CI 分别构建/测试 SSO、Calendar 和共享包；检查 workspace 依赖图、Resource Manifest、migration 和 API contract。
- 只有当至少第二个业务应用接入、且脚手架模式已稳定后，才实现应用 generator；第一阶段不为尚不存在的应用引入复杂生成器。
- 不使用 Docker Compose 替代用户现有的本地 PostgreSQL 开发流程。
## 8. 新增子项目接入流程

新增应用不改 SSO 核心模型，只新增应用配置和资源清单：

1. 从 generator 创建 `apps/<app>`。
2. 定义唯一 appId/clientId、环境和精确 redirect URI。
3. 编写版本化资源 manifest：资源类型、动作、属性、页面/API 绑定。
4. CI 运行 manifest schema、命名空间、重复绑定、未保护路由检查。
5. 提交 manifest 到 SSO 注册审核；审核通过后资源动作成为可授权对象。
6. 在 SSO 控制台建立应用角色并关联已注册权限；给用户/组织分配角色。
7. 应用接入 SSO OIDC 登录和 SDK PEP；前端请求授权视图，后端逐接口强制 PDP 决策。
8. 配置审计事件出口、requestId 传播、错误和撤销处理。
9. 执行跨应用身份、跨租户、对象所有权、角色撤销、审计完整性测试。
10. 应用发布时锁定 manifest 版本；回滚时一并回滚资源绑定版本。

## 9. 从当前单体迁移的阶段

### Phase 0：架构基线与盘点
- 固定 Monorepo/SSO ADR、边界图、数据所有权和接入协议。
- 盘点当前 `User`、`UserCredential`、AuthSession/Device/Recovery/SecureChannel/AuthAuditEvent、User.role，以及所有认证和 role 检查点。
- 盘点所有页面、组件操作、Route Handler、Server Action 和资源归属规则。
- 输出数据迁移映射、接口清单和回滚方案；此阶段不改生产行为。

### Phase 1：pnpm Monorepo 机械迁移
- 引入 workspace；将当前 Next.js 日历完整移动到 `apps/calendar`。
- 保持 Calendar 现有行为、路由、Drizzle schema、migration、环境变量语义不变。
- 修正路径别名、构建上下文、脚本和 CI；确保只做目录结构变化时功能无回归。
- 此阶段暂不抽取认证代码，避免移动目录与身份模型重构混在一个不可诊断变更中。

### Phase 2：提取共享 contracts 与 SDK
- 建立 contracts、resource manifest schema、SDK 的最小包。
- 先让 Calendar 通过 SDK 适配现有认证边界；仍由原有实现提供后端能力。
- 建立 manifest CI 检查和权限测试 harness。

### Phase 3：建立独立 SSO 应用与数据所有权
- 建立 `apps/sso`，迁移用户/凭据/会话/设备/恢复/安全审计数据和服务。
- 上线应用注册、资源注册、RBAC/PDP、统一审计。
- 引入 OIDC Authorization Code + PKCE 接入 Calendar；OPAQUE 仍是 SSO 内部认证方法。
- 迁移使用可回滚、可校验的双阶段流程；生产认证协议变更另立安全验收，不与 Monorepo 搬迁捆绑。

### Phase 4：Calendar 全面接入统一权限
- Calendar 提交并注册自己的资源 manifest。
- 逐页面、组件、API、Server Action 替换旧的本地 role 判断。
- 所有数据操作增加 ownership/ABAC；审计经 SDK 汇聚至 SSO。
- 完成前端与后端权限矩阵、跨用户越权和撤销即时生效测试。

### Phase 5：平台化与新应用验证
- 提供应用/资源注册控制台、角色权限管理、审计中心、接入脚手架。
- 使用一个最小示例应用验证新增子项目只需注册 manifest 和配置 client，不需要修改 SSO schema 或核心授权代码。
- 评估独立部署、灾备、密钥轮换、日志归档和运维权限分离。

## 10. 必须保持的安全与兼容约束

- 现有 PR #71、PR #72 的 Draft/未合并状态不因架构文档或迁移自动改变。
- 当前 OPAQUE 1.1.0 的已知风险、生产开关关闭要求和压力测试暂停要求全部保留；Monorepo 拆分不能视为风险修复。
- 不在生产数据库上运行迁移试验、测试、重置或 seed。
- 所有 migration rehearsal 和测试使用隔离 PostgreSQL；先备份、演练和校验，再制定生产切换窗口。
- 不删除旧 User.role 或旧认证路径，直到新 SSO 授权/身份链路完成双向核对并通过迁移验收。
- 不将 Calendar 业务规则、节日数据或 UI 组件放进 SSO；SSO 只管理其资源定义和权限，不拥有业务数据。
- 任何子项目都不能绕过 SSO PDP 自行授权；任何子项目也不能通过 manifest 自行给自己授予权限。
- SSO 的平台超级管理员、应用管理员、内容管理员、安全管理员、审计员职责分离；不得默认让旧 ADMIN 获得全部平台权限。

## 11. 第一阶段验收标准

1. workspace 可从根目录安装依赖、执行过滤构建和全量检查。
2. Calendar 移入 `apps/calendar` 后路由、静态资源、字体、Drizzle migration、seed、认证行为保持一致。
3. SSO contracts 与 resource manifest 可独立构建、测试，不依赖 Next.js/Drizzle。
4. manifest 能表达应用、模块、资源类型、动作、页面/API 绑定和属性约束。
5. 未注册资源、未批准 manifest、未知动作、无权限主体均默认拒绝。
6. 页面/组件权限视图和服务端 API 检查使用同一资源动作定义；直接 API 请求无法绕过。
7. RBAC 角色授权带应用/平台/租户/资源作用域，支持撤销和版本失效。
8. 审计统一记录跨应用 actor、resource、action、outcome 和 requestId，且不泄漏秘密。
9. 新增示例应用只需注册应用和 manifest、接入 SDK，不修改 SSO 数据模型与核心授权逻辑。
10. 全部数据库验证仅使用隔离 PostgreSQL；生产认证与生产数据行为保持不变。


## 12. 物理隔离的数据库拓扑（强制约束）

数据库隔离从“逻辑所有权”提升为**独立 PostgreSQL 实例级物理隔离**。不同应用不得共用同一个 PostgreSQL server/cluster，也不得仅用不同 database/schema 冒充物理隔离。

目标拓扑：

```text
                    SSO Platform
                 ┌──────────────────┐
                 │ apps/sso         │
                 │ Identity / RBAC  │
                 │ Resource Registry│
                 │ Audit / Dashboard│
                 └────────┬─────────┘
                          │
                 PostgreSQL Instance A
                    SSO Database


  Calendar App                         Future App X
┌─────────────────────┐             ┌─────────────────────┐
│ apps/calendar       │             │ apps/project-x      │
│ Calendar business   │             │ Project-X business  │
└──────────┬──────────┘             └──────────┬──────────┘
           │                                   │
 PostgreSQL Instance B                  PostgreSQL Instance C
   Calendar Database                      Project-X Database
```

强制规则：

1. SSO、Calendar、每一个未来业务应用分别拥有独立 PostgreSQL 实例（独立 server/cluster、独立备份恢复域和独立凭据），不是同一实例中的不同 schema/database。
2. 每个应用独立拥有数据库管理员/运行时账号、网络访问策略、连接池、迁移流水线、备份、恢复、监控和密钥；运行时账号仅授予本应用数据库权限。
3. Calendar 凭据不得连接 SSO 数据库；SSO 凭据不得连接 Calendar 业务数据库；其他应用同理。禁止跨实例 FDW、dblink、共享只读账号或跨应用 SQL。
4. 应用间只通过认证的 HTTPS API、OIDC/OAuth 令牌或明确的异步事件契约交换数据；禁止数据库外键跨应用引用。
5. 业务记录引用用户时仅保存不可变的 SSO subject ID（必要时保存应用侧最小化的非权威展示快照）；用户状态、认证状态和角色以 SSO 为权威来源。应用侧快照不能用于身份认证或权限决策。
6. SSO 不保存日历事件/节日业务数据；Calendar 不复制用户凭据、密码哈希、认证设备或 SSO 角色表。
7. SSO Dashboard 访问 Calendar 概览时调用 Calendar 受认证的 Overview API；不得由 SSO 直接连接 Calendar 数据库。
8. 实例隔离需在部署/IaC 层验证：不同实例标识、网络策略、凭据、备份策略和故障域；本地开发也应使用独立 PostgreSQL 实例或隔离的独立容器/进程集群，不以 schema 区分替代。
9. 若开发/CI 环境因资源限制采用临时模拟，必须明确标注为测试替身，不能作为生产架构或隔离验收通过的证据。
10. SSO 实例故障不应破坏业务数据库完整性；授权/身份服务不可用时，业务应用对受保护数据与操作 fail closed。是否允许短时已验证只读访问必须由单独的风险策略定义，不默认放行。

每个应用的数据库配置必须独立命名，例如 `SSO_DATABASE_URL`、`CALENDAR_DATABASE_URL`、`PROJECT_X_DATABASE_URL`。禁止继续用含义模糊的全局 `DATABASE_URL` 让不同 app 意外连接同一数据库。根目录脚本通过 workspace filter 调用具体应用脚本，避免错误地对所有数据库执行同一 migration/reset。

## 13. SSO Dashboard 与应用入口中心

SSO 新增面向已登录用户的 Dashboard，作为所有已授权子应用的统一入口。它不仅是应用链接列表，还聚合每个子应用提供的轻量级“应用功能概览视图”。

### 13.1 Dashboard 职责

- 只展示当前用户有权访问且状态为 ACTIVE 的应用。
- 每个应用入口包含名称、图标、简要说明、主要功能入口、最近状态（如应用不可用）和该应用提供的 Overview 视图。
- 应用是否显示由 SSO 对该用户执行应用级访问授权决定；不能仅根据前端传入的 appId 或客户端缓存判断。
- 应用被暂停、用户授权被撤销、应用注册失效时，入口应从有效列表中消失；进入应用时仍须重新认证/授权。
- Dashboard 不授予任何业务权限。点击入口后，业务应用仍需建立自己的安全会话并对每个 API 独立授权。
- SSO 自身的用户资料、安全设置、设备/会话管理等平台功能也可作为平台入口，但平台权限与业务应用权限分开管理。

### 13.2 标准概览容器与 Web Components 接入契约

第一阶段采用**单一前端实现：Web Components + Shadow DOM**。这是内部 ToB 系统，子应用均由组织内部团队开发、审核和维护；当前不引入多套微前端运行时或多种隔离机制。架构只预留轻量 Renderer 扩展点，不提前实现其他 Renderer。

职责边界：

- SSO 负责应用入口元数据、应用级/概览级权限检查、标准概览容器、组件模块加载、Custom Element 实例创建与卸载、加载状态和错误降级。
- 子应用负责提供并发布自己的 Custom Element 模块、Shadow DOM 内部 UI、业务逻辑、概览数据 API、时区与业务数据计算。
- SSO 不实现任何子应用专属概览内容，不按 appId 编写专属渲染分支，也不解析业务概览数据。
- Shadow DOM 用于隔离组件 DOM 结构和 CSS 样式；它不是 JavaScript 安全沙箱。组件代码仍运行在宿主页面的 JavaScript 环境中，因此第一阶段仅适用于经过审核的内部可信子应用。

#### 13.2.1 子应用注册信息

每个子应用在 Application Manifest 中注册概览组件信息，至少包含：

- `renderer`：第一阶段固定为 `web-component`。
- `elementName`：符合 Custom Element 命名规则且全局唯一的标签名，建议使用应用前缀，例如 `calendar-overview`。
- `moduleUrl`：经审核的组件模块入口地址，必须属于该应用登记的可信来源。
- `version`：组件发布版本；模块地址应采用不可变版本路径，避免同一 URL 内容静默变化。
- `contractVersion`：SSO 与组件之间的上下文/生命周期契约版本。
- `containerProfile`：从 SSO 支持的标准尺寸规格中选择，不允许应用任意改变 Dashboard 布局。
- `permission`：查看概览所需的已注册资源动作，例如 `calendar.dashboard.overview.read`。

SSO 只保存并审核上述元数据，不保存、不执行应用的业务渲染逻辑。组件模块应由子应用自身的静态资源服务发布；发布、回滚和缓存策略由应用发布流程管理。

#### 13.2.2 最小 Renderer 扩展点

SSO 内部定义稳定的 Renderer 接口和简单注册表。第一阶段只实现并注册 `web-component`：

```ts
interface OverviewRenderer {
  readonly type: string;
  mount(
    container: HTMLElement,
    registration: OverviewRegistration,
    context: OverviewContext,
  ): Promise<OverviewInstance>;
}

interface OverviewInstance {
  unmount(): Promise<void>;
}
```

`OverviewRenderer` 是未来扩展点，不代表第一阶段需要实现多种策略。第一阶段只提供一个 `WebComponentRenderer`，Dashboard 通过注册表按 `renderer` 选择实现。不要提前建设通用插件运行时、动态策略引擎、多个加载器或复杂适配层；新增隔离策略时再增加对应实现和必要的契约版本。

Web Component Renderer 的职责限制为：

1. 校验注册信息中的 renderer、组件名、版本和模块来源。
2. 按需加载已审核的模块，并对相同模块/版本进行去重加载。
3. 等待 `customElements.whenDefined(elementName)`，再创建自定义元素实例。
4. 通过版本化、最小化的组件属性或属性对象传入非秘密上下文。
5. 将组件挂载到 SSO 提供的标准容器，处理加载中、加载失败和卸载。
6. 卸载时移除组件，并由组件通过 `disconnectedCallback` 清理监听器、请求和订阅。

组件注册遵循浏览器 Custom Element Registry 的约束：同一页面中的自定义元素名称只能定义一次，不能注销或重复定义。模块应使用稳定的唯一标签名和不可变版本 URL；升级时通过发布版本管理及页面生命周期切换，避免在同一页面重复定义同名元素。

#### 13.2.3 子应用组件规范

每个子应用提供独立的概览 Custom Element，例如 Calendar 提供 `<calendar-overview>`。组件至少应：

- 在 `connectedCallback` 中启动概览初始化，在 `disconnectedCallback` 中清理事件监听、请求和订阅。
- 使用 Shadow DOM 封装内部 DOM 和样式；样式不得依赖 SSO 页面内部 class 或全局 CSS。
- 遵循 SSO 标准容器尺寸和响应式约束；容器内部布局完全由子应用负责。
- 通过自身后端 API 获取业务数据，不访问其他应用数据库或 SSO 内部状态。
- 只接收完成概览所需的最小上下文，不接收 SSO Cookie、私钥、服务端凭据或可跨应用使用的长期令牌。
- 对加载失败、API 超时、空数据和组件卸载提供可预测行为。

#### 13.2.4 身份、权限与信任边界

- Dashboard 仅在用户具备应用访问权限、概览读取权限且应用状态为 ACTIVE 时加载组件。
- 概览展示权限不等于该应用的其他业务权限；组件不能凭成功加载获得额外权限。
- 子应用前端调用概览 API 时，采用 SSO 定义的短时、限定 audience 和 scope 的用户委托方式；不得把 SSO 服务端凭据或长期令牌交给浏览器。
- 子应用后端必须独立验证调用身份、用户 subject、应用 audience、概览权限和数据范围；对象归属/租户条件由子应用从可信数据源读取并执行。
- 前端隐藏组件或按钮不构成授权。每个后端 API 仍必须独立执行 PDP/PEP 授权检查。
- 由于 Shadow DOM 不隔离 JavaScript 全局对象、网络请求或宿主可访问状态，第一阶段必须将组件代码视为宿主页面的可信代码。SSO 应限制模块来源、审核发布版本、执行 CSP/依赖供应链管理，并避免在浏览器暴露敏感凭据；不能把 Shadow DOM 描述为安全沙箱。
- 后续若引入第三方或低信任子应用，再通过新增 Renderer 实现独立隔离策略；不改变现有业务应用的 Overview 契约和 Dashboard 业务逻辑。

注册治理规则：

1. 应用提交 Application Manifest、组件入口、版本和所需概览权限；SSO 审核来源、组件契约和权限绑定。
2. 运行时不能自助注册组件或为自身授予权限。
3. Manifest/组件版本更新必须可追踪、可回滚，并遵循审核流程。
4. 未注册、未批准、已停用或版本不兼容的概览不加载。
5. 新应用只需实现约定的 Custom Element 和概览 API，并提交注册信息；不得要求修改 SSO Dashboard 页面或增加 appId 专属代码。

### 13.3 Calendar Overview：由 Calendar 自主提供的示例

Calendar 是第一个 Overview Contract 提供方。以下内容是 **Calendar 应用自己的概览实现要求**，不是 SSO Dashboard 的业务逻辑：

- Calendar 自行提供月历概览前端展示入口，并负责在 SSO 分配的标准容器尺寸内完成布局和响应式适配。
- Calendar 自行提供受认证的 Overview API，返回当前月份完整月历、周起始配置、当前日期、农历、节气、节日及放假调休等允许展示的数据。
- Calendar 服务端按用户时区计算月份和今天，并返回 `asOf`、`timeZone`、`month`、`today` 等字段；SSO 不计算日期、不解释业务字段。
- Calendar 自己实现当前日期高亮、辅助文本、键盘可达性、摘要标签和业务样式。
- Calendar 自己控制预览内容、数据最小化、访问授权、缓存失效和业务故障处理。
- 点击应用入口由注册的目标 URL 跳转到 Calendar 正式页面；概览内部是否提供其他交互，由 Calendar 的前端契约和权限决定。
- SSO 只校验 Calendar 的注册契约、用户是否有权查看概览，并在标准容器中加载 Calendar 提供的视图；不得写入任何 Calendar 专属 UI 或 API 逻辑。

后续新增应用按同样方式提供自己的概览。SSO 不需要知道概览是月历、项目统计、工单列表还是其他业务内容。

### 13.4 Dashboard 的授权和数据流

```text
User Browser
    │
    ▼
SSO Dashboard (BFF)
    │ 1. authenticate user
    │ 2. query accessible ACTIVE applications
    │ 3. authorize application + overview.read
    │
    ├──► Calendar Overview API
    │       service authentication
    │       + short-lived delegated user context
    │       + calendar-side authorization
    │       + read Calendar DB only
    │
    ├──► Future App X Overview API
    │       service authentication
    │       + delegated user context
    │       + app-side authorization
    │       + read its own DB only
    │
    ▼
Validate registered contracts and permissions
    │
    ▼
Create standard containers and load app-provided overview frontends
```

浏览器不直接持有子应用 Overview API 的服务凭据，也不直接跨应用请求数据库。Dashboard 聚合调用必须设置并发上限、超时、熔断/降级、响应大小限制和 trace/request ID。SSO 不可用时不提供新的受保护应用入口；缓存不能绕过撤销和权限版本检查。

## 14. 新增应用的 Dashboard 接入要求

每个新子项目除注册 OIDC client 和 Resource Manifest 外，还必须在 Application Manifest 中提交：

1. 独立数据库实例及其迁移、备份、恢复和运行时凭据策略。
2. 应用入口元数据：名称、图标、摘要、目标 URL、状态和排序信息。
3. Web Component 概览入口：全局唯一的 `elementName`、不可变版本 `moduleUrl`、组件版本和 `contractVersion`。
4. 容器规格档：从 SSO 定义的标准尺寸和响应式规则中选择。
5. 受认证的 Overview API：请求/响应 Schema、字段白名单、数据隐私分级、缓存、超时和最大响应体配置。
6. 概览资源动作及其前端/API binding；由 SSO 审核注册，再由 SSO RBAC 管理授权。
7. 用户委托身份校验、应用侧数据授权和权限撤销处理。
8. 组件生命周期、加载失败/卸载清理、概览契约测试、跨用户数据隔离测试和权限撤销测试。

第一阶段 SSO 只实现 `web-component` Renderer。SSO Dashboard 根据审核通过的注册信息创建标准容器、检查用户权限、加载对应 Custom Element，并管理其生命周期；组件内部展示和业务逻辑由子应用负责。Renderer 扩展接口只作为未来扩展点，不要求当前实现其他隔离机制。

**新应用接入不得要求修改 SSO Dashboard 页面、增加 appId 专属分支、开发专属 Dashboard 卡片组件或修改 SSO 核心数据模型。**未来新增 Renderer 时，只新增对应实现并通过注册表接入；是否需要扩展注册契约应另行评估兼容性，不预先引入多套运行时。

## 15. 更新后的阶段与验收标准

本节与第 9 节采用同一迁移顺序，避免“先拆 SSO”与“先抽 contracts”两种不同顺序并存。

### Phase 0：边界盘点与物理隔离部署设计
- 盘点身份数据、业务数据、外键、事务、跨库查询、认证入口和权限检查点。
- 确定 SSO、Calendar 的独立 PostgreSQL 实例、网络拓扑、凭据和备份恢复边界。
- 明确不可变 subject ID、OIDC、授权决策、事件和 Overview 契约。
- 产出目录归属、数据库归属、迁移映射和回滚方案；不改变生产行为。

### Phase 1：pnpm Monorepo 机械迁移
- 引入 workspace，将当前 Next.js 应用整体迁入 `apps/calendar`。
- 保留 Calendar 页面、API、Drizzle schema/migrations、seed、认证行为和环境变量语义。
- 不在本阶段拆分 User/认证数据，不启用 OIDC，不改变生产认证协议。
- 完成独立 app 脚本、路径配置和 CI 后，通过回归验收。

### Phase 2：提取最小 Contracts 与 SDK
- 建立 `@carve-time/sso-contracts` 与 `@carve-time/sso-sdk`。
- Resource Manifest、授权决策、审计事件和 Overview Contract schema 由 contracts 统一定义。
- SDK 通过稳定 API/协议接入，不读取 SSO 数据库。
- Calendar 先做兼容适配，身份和数据权威仍暂时保持在现有实现中。

### Phase 3：建立独立 SSO 应用与数据库
- 建立 `apps/sso` 和独立 PostgreSQL server/cluster。
- 迁移用户、凭据、会话、设备、恢复、安全密钥元数据和平台审计数据。
- 建立 OIDC Authorization Code + PKCE、Application Registry、Resource Registry、RBAC/PDP 和审计服务。
- 身份迁移必须单独备份、演练、核对、审批并具备回滚方案；OPAQUE 仍是 SSO 内部认证方式，生产开关不因目录迁移而变化。

### Phase 4：Calendar 接入统一身份与细粒度授权
- Calendar 通过 OIDC 和 SDK 接入 SSO。
- 将 Calendar 业务记录对用户的引用改为不可变 SSO subject ID，不保留跨库外键。
- 逐页面、组件、按钮、API 和 Server Action 迁移到统一资源动作。
- 后端逐请求执行 PEP/PDP 授权，补齐 ABAC/ownership、审计和撤销即时生效测试。

### Phase 5：Dashboard、Overview 与多应用验证
- SSO Dashboard 仅展示当前用户有权访问且状态 ACTIVE 的应用。
- 第一阶段仅实现 Web Components + Shadow DOM Renderer；Calendar 自主提供 Custom Element、概览 UI 和 Overview API。
- 验证概览权限独立、组件卸载、加载失败降级、用户时区下的今天高亮和跨用户数据隔离。
- 使用最小示例应用验证新应用只需注册 Application Manifest、Resource Manifest 和 Overview Contract，不修改 SSO Dashboard 核心代码。

验收条件：

1. SSO、Calendar 和未来每个 app 运行在不同 PostgreSQL server/cluster；不同凭据、网络规则和备份恢复域可验证。
2. 数据库网络策略禁止业务 app 连接其他 app 的数据库。
3. workspace 可按 app 独立安装依赖、构建、测试、类型检查和部署。
4. SSO Dashboard 只展示当前用户可访问的 ACTIVE 应用；伪造 appId 不能读取其他应用概览。
5. 第一阶段 SSO 仅实现 Web Components + Shadow DOM Renderer；Calendar 自主提供 Custom Element、当前月份月历前端和后台 API，并准确标记 Calendar 服务端按用户时区计算的今天。
6. SSO 不直接查询 Calendar 数据库；Calendar Overview API 只返回允许的最小摘要数据。
7. 新应用实现 Web Component Overview Contract 并通过审核后可出现在 Dashboard，不需要新增专属 Dashboard 代码；未来其他 Renderer 仅通过预留接口扩展。
8. 概览服务不可用时单卡片降级，不影响其他应用入口。
9. 用户权限撤销、应用停用和会话撤销均能阻止后续受保护概览请求；缓存不能绕过撤销。
10. 每个应用数据库迁移、seed、备份和恢复命令必须通过对应 workspace app 显式调用；根脚本不得盲目 reset/deploy 所有数据库。

### 16.6 当前仓库 Phase 0 初步盘点快照

以下内容为早期拆分前静态盘点快照（HISTORICAL，基于当时 Prisma 技术栈），仅解释当时的模型归属和迁移背景，不代表当前代码树或当前待办。当前数据库事实以 Drizzle schema、Migration 和规范追踪矩阵为准。

当前仓库概况：

| 项目 | 当前数量/状态 | 初步归属 |
|---|---:|---|
| Next.js 页面入口 | 12 | Calendar 业务页面与 SSO 账户/认证页面混合 |
| API Route Handler | 27 | Calendar 业务 API 与 SSO 认证/账户 API 混合 |
| Prisma Model | 23 | 18 个身份/认证/安全相关模型，5 个 Calendar 业务模型 |
| Prisma Enum | 10 | 认证/密钥状态与 Calendar 业务枚举混合 |
| `lib/` 文件 | 39 | Calendar 领域、认证、安全和邮件能力混合 |
| UI Components | 10 | Calendar 管理/日历 UI 与认证/账户 UI 混合 |
| Tests | 24 | Calendar 计算测试与认证/OPAQUE/密钥持久化测试混合 |
| Scripts | 14 | Calendar seed、认证密钥管理、OPAQUE 初始化和 DB 运维脚本混合 |

#### Prisma Model 初步归属

**迁入 SSO 的 18 个身份/认证/安全模型：**

`User`、`UserCredential`、`OpaqueServerKeyVersion`、`AuthKeyRotation`、`AuthSession`、`AuthDevice`、`RecoveryChallenge`、`SecureChannel`、`AuthAuditEvent`、`AuthRateLimit`、`PasswordResetToken`、`PasswordResetEmailControl`、`OpaqueLoginState`、`OpaqueRegistrationChallenge`、`OpaqueAccountRecovery`、`OpaqueAccountRecoveryToken`、`OpaqueRecoveryCode`、`OpaqueRecoveryRegistrationChallenge`。

**留在 Calendar 的 5 个业务模型：**

`CalendarSettings`、`CustomFestival`、`ChinaFestival`、`StatutoryRuleSet`、`AnnualHolidaySchedule`。

这只是所有权初判。迁移前必须进一步检查 `StatutoryRuleSet.importedById`、`AnnualHolidaySchedule.importedById`、`CalendarSettings.userId`、`CustomFestival.userId` 等字段：SSO User relation 需在数据迁移阶段转换为不可变 subject ID，不能在机械搬迁阶段直接删除或改写生产关系。

#### 页面与 API 初步归属

- Calendar 页面：`/calendar/[year]`、`/calendar/[year]/festivals`、`/admin/china-festivals`、`/admin/festivals`、`/admin/holidays`。
- SSO 页面：`/login`、`/register`、`/forgot-password`、`/reset-password`、`/opaque-recovery/confirm`、`/account`。账户页面未来由 SSO 提供；Calendar 只保留跳转至 SSO 账户中心的入口。
- Calendar API：`/api/festivals`、`/api/settings`、`/api/admin/annual-schedules/**`、`/api/admin/china-festivals/**`、`/api/admin/holiday-rules/**`。
- SSO API：`/api/auth/**`、`/api/account/**`。其中 OPAQUE 登录、注册、恢复、密码恢复和设备/恢复码管理必须归 SSO。
- 上述页面/API 路由归属是目标边界，不代表当前已经拆分或完成 OIDC 迁移。

#### 配置与迁移风险点

1. 历史快照：当时根 `package.json` 同时承载 Next.js、Calendar、OPAQUE、Prisma 和邮件依赖；当前技术栈已迁移 Drizzle，未来拆分依赖以各 app 实际 workspace 结构为准。
2. 历史快照：当时 `prisma.config.ts` 使用全局 `DATABASE_URL` 并存在回退风险；该配置已被 Drizzle 配置体系替代。各 app 必须使用专属数据库变量并禁止跨 app fallback。
3. 当前根 `.env.example` 混合数据库、SMTP、密钥和 OPAQUE 原型配置；迁移后分别拆为 SSO 与 Calendar 的环境模板，敏感值不进入共享配置。
4. 当前根 `tsconfig.json` 使用 `@/* -> ./*` 路径别名；搬入 `apps/calendar` 后必须确认别名根、Next 类型生成路径和共享包 exports，避免 alias 指向 workspace 根目录。
5. 当前 Next.js `next.config.ts`、PostCSS、字体同步脚本、public assets、部署脚本和数据库备份/恢复脚本都假设单体根目录；必须在机械迁移阶段逐项调整路径，不可遗漏静态资源和运维脚本。
6. 当前认证/OPAQUE 集成测试依赖专用测试数据库和环境开关；迁移后测试配置应归属 SSO，并继续强制隔离数据库，不能因为 workspace filter 而退回生产连接。
7. 当前仓库存在 Docker 相关文件，但本项目本地开发与数据库验证继续沿用现有本地 PostgreSQL 工作流；本架构迁移不要求使用 Docker Compose。

**历史 Phase 0 待办（已被后续全局治理计划替代）：** 当时计划建立 API 身份读取、数据访问、授权和事务调用图。当前实际入口盘点及剩余工作以 PLATFORM-REQUIREMENTS-TRACEABILITY.md 和 PROJECT-EXECUTION-STATUS.md 为准；不得继续执行旧 Prisma relation 盘点指令。

## 16. Monorepo 依赖边界与落地迁移清单

本节将目标结构转换为可执行的工程约束。除非某项验收明确通过，不跨阶段同时搬迁目录、重构身份协议和切换生产数据库。

### 16.1 共享包最小集合

第一阶段只维护两个运行时共享包：

| 包 | 内容 | 明确禁止 |
|---|---|---|
| `@carve-time/sso-contracts` | Zod schema、DTO、错误码、事件、Resource Manifest、Overview Contract、授权决策类型 | Drizzle schema/table、Next.js、React、数据库访问、业务规则 |
| `@carve-time/sso-sdk` | SSO API client、服务端 PEP、浏览器权限视图、审计提交适配 | 直接连接 SSO DB、内嵌平台密钥、在业务应用自行决策角色授权 |

SSO 的认证、OPAQUE、OIDC Provider、PDP、RBAC、资源审核、角色分配、审计持久化和 Dashboard 全部留在 `apps/sso`。Calendar 的日历计算、节日、调休、导入导出和概览组件全部留在 `apps/calendar`。

### 16.2 依赖规则

允许：

- `apps/sso -> @carve-time/sso-contracts`
- `apps/calendar -> @carve-time/sso-contracts`
- `apps/calendar -> @carve-time/sso-sdk`
- `@carve-time/sso-sdk -> @carve-time/sso-contracts`

禁止：

- `packages/* -> apps/*`
- `apps/sso -> apps/calendar` 或 `apps/calendar -> apps/sso`
- Calendar 导入 SSO 数据库 client、内部 service 或源码路径。
- SSO 导入 Calendar 数据库 client、日历领域模块或业务组件。
- contracts/sdk 通过动态 import 反向依赖业务 app。
- 共享包暴露可绕过 PDP 的“本地管理员角色判断”接口。

依赖图检查应进入 CI；新增例外必须在架构评审中说明原因，不能用路径别名绕过规则。

### 16.3 当前单体依赖迁移映射

当前根目录 Next.js 项目同时包含 Calendar 与认证基础设施。迁移时按业务所有权拆分：

- Calendar 保留日历页面、节日/节气计算、年度放假规则、个人/全站自定义节日、Calendar API、Calendar Drizzle schema/migrations、日历 UI、日历 seed。
- SSO 接收 User、UserCredential、AuthSession、AuthDevice、RecoveryChallenge、SecureChannel、OPAQUE 登录/注册/恢复、认证密钥元数据、密码恢复、OIDC、应用/资源注册、RBAC、PDP 和平台安全审计。
- Calendar 用户逻辑引用改为不可变 SSO subject ID；Calendar 业务表不再依赖 SSO User ORM relation。
- 业务操作审计与平台认证/授权审计分清所有权；Calendar 通过受认证 SDK/事件契约提交业务审计，SSO 负责统一检索与平台审计策略。
- 不在机械搬迁阶段拆分 User 表或重写认证 route；先保持当前单体可运行，再在身份迁移阶段实施数据所有权切换。

### 16.4 数据库配置和脚本验收

每个 app 的 Drizzle 配置必须只读取本 app 的连接变量。禁止保留会让 Calendar 误读 `SSO_DATABASE_URL` 或让 SSO 误读 `CALENDAR_DATABASE_URL` 的 fallback。

根脚本只负责调用：

```sh
pnpm --filter @carve-time/calendar db:deploy
pnpm --filter @carve-time/sso db:deploy

pnpm --filter @carve-time/calendar test
pnpm --filter @carve-time/sso test
pnpm --filter @platform/contracts test
```

以上命令为目标 workspace 结构示例；实际 package name 与脚本以迁移提交为准。任何 reset 命令都必须在 app 内显式定义，并要求连接目标为隔离测试/开发数据库；不得提供不带 app filter 的全局 reset。

### 16.5 迁移阶段门禁

**Gate A — 盘点完成**

- 产出当前文件/路由/服务/Drizzle table 的 Calendar 与 SSO 归属清单。
- 产出所有 User 外键、跨领域事务、role 判断、session 读取、审计写入调用点清单。
- 确认 OPAQUE 风险约束、生产开关和密钥文件路径在搬迁中保持不变。
- 未完成前不移动目录。

**Gate B — Calendar 机械迁移完成**

- 当前根应用整体移动到 `apps/calendar`，保留页面、API、组件、静态资源、字体、Drizzle schema、全部 migration 和 seed 的语义。
- 仅调整相对路径、Next.js 配置、Drizzle 配置和 workspace scripts；不拆 User、不切换 OIDC、不改变认证行为。
- 本地现有 PostgreSQL 开发流程保留；测试只连接隔离测试数据库。
- 在独立分支通过 typecheck、tests、build 和关键登录/日历手工回归后，才进入下阶段。

**Gate C — Contracts/SDK 建立**

- contracts 不依赖框架和数据库；schema 有版本、兼容性测试。
- SDK 通过 HTTP/标准协议访问 SSO，不读取 SSO 数据库。
- Calendar 可在不改变当前身份数据所有权的前提下完成 SDK 适配试点。

**Gate D — 独立 SSO 与身份数据迁移**

- SSO 独立部署、独立 PostgreSQL 实例、独立 Drizzle schema/migrations。
- 身份/凭据/设备/会话/恢复/密钥元数据迁移有行数、摘要、关联完整性核对。
- 先在隔离环境完整演练，再单独审批生产迁移、备份、回滚和切换窗口。
- 生产 OPAQUE 方案和开关不因 Monorepo 搬迁自动变化。

**Gate E — Calendar 接入授权与 Dashboard**

- OIDC、Resource Manifest、RBAC/PDP、服务端 PEP 和统一审计完成。
- 前端页面、组件和按钮有细粒度权限视图；每个 API 独立授权。
- Dashboard 第一阶段只实现 Web Components + Shadow DOM Renderer。
- Calendar 概览组件及 Overview API 完成跨用户隔离、权限撤销和组件卸载测试。



## 16. 工程实施工作包与阶段门禁

本节将前述架构阶段转化为可执行的工程工作包。每个工作包必须单独提交、单独验收；不得把目录迁移、认证协议切换、数据库迁移和 RBAC 重构合并成一次大规模变更。

### Work Package 0：迁移前盘点（当前工作）

**目标：建立可核验的现状基线，不改变运行行为。**

需要形成以下盘点清单：

1. **工程入口**
   - 根目录 \`package.json\`、pnpm 版本、Node engine、锁文件和全部 scripts。
   - Next.js、TypeScript、Tailwind、Drizzle、测试工具和构建配置。
   - \`tsconfig\` 路径别名、Next.js 配置、静态资源、字体、public 文件和构建期生成文件。
   - CI workflow、部署脚本、环境变量读取位置及运行时启动入口。

2. **应用代码归属**
   - 页面、布局、组件、Route Handler、Server Action。
   - 日历领域服务、日期/农历/节气/节日计算、导入导出和管理功能。
   - 用户资料、登录注册、密码重置、OPAQUE、设备、会话、恢复、安全密钥和审计代码。
   - 共享工具函数按“平台身份安全 / Calendar 业务 / 纯通用工具”分类；不因目录相似而提前抽包。

3. **数据库所有权**
   - 列出全部 Drizzle table、enum、migration、seed 和数据库脚本。
   - 标记每个表归 SSO 还是 Calendar 所有。
   - 标记跨域外键、事务内跨域写入、查询联表、原始 SQL 和后台任务依赖。
   - 明确当前数据库连接变量在代码、脚本、CI 和部署环境中的读取路径。
   - 输出身份数据与 Calendar 业务数据的迁移映射；此阶段不执行生产迁移。

4. **身份与授权调用点**
   - 搜索并列出所有 session/user 获取入口、登录态判断、\`role\`/\`ADMIN\` 判断和 API 权限检查。
   - 记录每个页面、组件操作、API 和 Server Action 对应的资源动作候选项。
   - 标记需要 step-up、对象所有权、字段级限制和审计的高风险操作。
   - 记录 OPAQUE 生产开关、密钥提供方、恢复流程和兼容旧凭据的边界；目录迁移不得改变这些行为。

5. **数据与部署边界**
   - 盘点 SSO 与 Calendar 各自需要的环境变量、密钥、邮件配置、存储和外部服务。
   - 明确独立 PostgreSQL server/cluster 的部署拓扑、网络访问策略、备份恢复域和本地开发方式。
   - 本地和 CI 的隔离测试库与生产数据库分别登记；任何测试、重置和迁移演练不得指向生产实例。

**Work Package 0 交付物：**

- \`docs/architecture/monorepo-inventory.md\`：文件/模块归属、Drizzle table 归属、认证授权调用点、环境变量和脚本清单。
- \`docs/architecture/data-ownership-map.md\`：SSO 与 Calendar 数据所有权、跨域关系、迁移映射和回滚约束。
- Phase 1 的文件移动映射表：旧路径 -> \`apps/calendar\` 新路径。
- 一份迁移前基线记录：当前分支/提交、typecheck、测试、build 结果及其数据库目标。没有实际运行证据的项目必须标记为“待验证”，不得推定通过。

### Work Package 1：pnpm workspace 机械迁移

只有 Work Package 0 盘点完成并审核后才开始：

1. 新增根 \`pnpm-workspace.yaml\` 和最小根 \`package.json\`。
2. 将现有应用整体移动到 \`apps/calendar\`，保持内部文件相对结构，避免顺手重命名或重写业务模块。
3. 为 Calendar 建立独立 \`package.json\`，明确声明它实际使用的依赖和脚本。
4. 调整 Next.js、TypeScript、Tailwind、Drizzle、测试和 CI 的路径引用。
5. 先保持 Calendar 现有数据库 schema、migration、seed 和连接变量语义；独立数据库连接变量切换应作为单独、可回滚的后续工作，不与机械搬迁混合。
6. 根脚本只通过 pnpm workspace filter 编排；数据库迁移、seed、reset 必须明确指定目标 app。
7. 机械迁移提交不得同时删除旧认证实现、启用 OIDC、改写权限判定或变更生产数据库结构。

### Work Package 2：最小共享契约与 SDK

1. 先抽取无框架依赖的 TypeScript + Zod contracts。
2. 只包含被 SSO 和 Calendar 同时需要的稳定协议；业务 DTO 和日历领域类型留在 Calendar。
3. SDK 先提供最小服务端 PEP 与浏览器授权视图入口；不得直接依赖 SSO 数据库 client。
4. SSO PDP、RBAC、审计和应用注册的领域实现仍留在 \`apps/sso\`，不提前拆成多个小包。
5. 先通过兼容适配层接入，不立即替换生产身份来源。

### Work Package 3：独立 SSO 与数据库所有权迁移

1. 建立 \`apps/sso\` 应用和独立 PostgreSQL server/cluster。
2. 将身份、凭据、设备、会话、恢复、安全密钥元数据、应用注册、授权和平台审计数据迁入 SSO。
3. Calendar 业务数据留在 Calendar 独立数据库；Calendar 仅保存不可变 SSO subject ID。
4. 使用双阶段迁移、数量核对、抽样校验、回滚窗口和切换审批。
5. 只有迁移验收通过后，才逐步移除 Calendar 对旧身份表的读写依赖。

### Work Package 4：OIDC、统一授权和 Dashboard

1. 先接入 OIDC Authorization Code + PKCE，再逐步将 Calendar 登录会话切换到应用自身会话/BFF。
2. 按资源清单逐页面、组件、API、Server Action 接入统一授权。
3. SSO 统一提供 Dashboard、应用注册、权限过滤和 Web Component Renderer。
4. Calendar 自主提供概览 Custom Element 和 Overview API。
5. 完成撤权即时生效、跨用户/对象越权、审计完整性和组件生命周期验收。

### 阶段门禁与禁止事项

- 每个 Work Package 使用独立 PR 或清晰独立提交，保持 Draft 状态直到对应验收完成。
- 不 force-push、不重写现有 PR 历史；不合并 PR #71 或 PR #72，除非用户明确授权。
- 不在生产数据库上执行测试、迁移演练、reset 或 seed。
- 不把同一 PostgreSQL 实例中的不同 database/schema 作为物理隔离验收通过。
- 不因 Monorepo 搬迁启用生产 OPAQUE 原型；OPAQUE 1.1.0 畸形输入压力测试继续暂停，等待正式 1.1.1 包及来源完整性核验。
- 任何“通过”状态必须来自该工作包当前提交的实际测试或 CI 证据；旧提交的测试结果不能自动覆盖新改动。


## 首期平台决策补充（2026-12-22）

### 多租户是首期能力

- SSO 首期即支持 Tenant；Tenant 不是仅为未来预留的扩展字段。
- Tenant、Organization/Department 分层建模：Tenant 是租户边界，Organization/Department 是租户内部组织结构。
- SSO Dashboard、Application Registry、Resource Manifest、RoleAssignment、PDP/PEP 和 AuditEvent 均需定义 tenant 上下文及跨租户边界。
- 子应用数据库中的业务记录必须有可信 tenant 归属；应用 PEP 同时校验 subject、tenant、resource 和业务关系，禁止仅信任浏览器提交的 tenantId。
- 首期多租户为正式能力：一个 Subject 可加入多个 Tenant，通过 TenantMembership 管理；登录后由服务端维护当前 Tenant；跨租户平台管理必须显式授权。

### 账号、审计与认证策略

- 账号逻辑删除后个人资料永久保留，并允许恢复同一 Subject；不物理删除、不匿名化、不改写子应用用户引用。
- 审计日志永久保留，采用追加式事件、不可变归档、完整性校验、独立备份和恢复演练；不配置自动 TTL 清理。
- 首期 OIDC 仅支持服务端 confidential BFF Web Client；ID Token 为签名 JWT，Access Token 为短有效期 JWT，Refresh Token 为 opaque rotating token；每个受保护 API 请求仍查询 PDP。
- 撤权提交后新 PDP 决策拒绝，已 ALLOW 的在途请求允许完成当前事务；首期不缓存 ALLOW。
- 管理员直接执行管理操作采用单人执行，不要求第二名管理员审批；用户授权/撤权申请由一名有权管理员审批，申请人不得自批。所有管理员操作永久审计。
- 首期部署基线为单区域多实例、自动备份/PITR 和定期恢复演练；具体 RTO/RPO 在容量评估阶段确定。


## 注册治理与个人授权中心（首期 SSO 能力，2026-12-22）

### 个人注册与审核

- SSO 管理后台提供全局“允许个人注册”和“个人注册需要管理员审核”两个独立开关。
- 关闭个人注册时，隐藏注册入口并由后端所有注册创建端点拒绝请求。
- 开启审核时，个人申请完成邮箱验证后进入待审核状态；批准后才正式启用，拒绝后邮件通知申请人。
- 注册策略由 SSO 统一控制，Calendar 等子应用不得自行开放注册或绕过 SSO。

### 管理员开户与凭据升级

- 管理员可在 SSO 后台创建用户；开户默认不授予业务应用权限，但允许管理员在创建流程中明确分配自己有权委派的 SSO RoleAssignment。
- 管理员开户生成一次性传统临时密码，仅用于首次认证和强制 OPAQUE 升级；数据库只保存哈希，邮件通过 Outbox 发送。临时密码过期后由授权管理员重新签发。
- OPAQUE 升级完成前不允许进入普通业务应用；完成后撤销临时凭据，后续只使用 OPAQUE。

### 个人授权中心

- 每个用户登录 SSO 后可查看自己的角色、权限、Tenant/组织和授权 scope。
- 用户可浏览已发布且对其可见的 SSO 角色/权限目录，区分已拥有、未拥有、申请中、已拒绝、已撤销。
- 用户可申请授予自己尚未拥有的角色/权限，也可申请撤销自己现有的角色/权限；所有申请均由管理员审批后才生效。
- 申请不直接修改 RoleAssignment；审批通过后由 SSO 授权服务统一执行。管理员仍可直接调整授权，但受委派范围、Tenant scope 和风险策略约束，采用单人执行并永久审计。
- 个人授权中心属于 SSO 公共功能；各子应用不得另建权威角色权限表或绕过 SSO 授权申请流程。


## 管理操作审计、风险策略与统一注册治理（已确认，2026-12-22）

### 管理员操作与审批复杂度

- 管理员的所有管理操作必须进入 SSO 永久 AuditEvent；覆盖成功、失败、拒绝、取消、敏感读取/导出、用户管理、授权变更、审批、凭据处理和策略配置。普通页面渲染不单独记为管理操作。
- 管理员直接操作采用单人执行：一名具备对应权限和 Tenant/scope 委派范围的管理员即可执行，不要求第二名管理员审批。此前文档中“管理员高风险操作强制双人审批”的建议由本决策取代。
- 用户发起的授权授予/撤销申请必须由一名有权管理员审批；申请人不得自批。审批通过后由 SSO Authorization Service 执行授权变更。
- 风险等级和审批人数分离。管理员可在 SSO 管理后台配置操作风险级别、step-up/MFA、填写理由、二次确认、冷却时间、通知和审计细节。管理员直接操作仍为单人执行；不得配置双人管理员审批。
- 风险策略配置、审批决定和策略生效版本都必须审计。永久审计、默认拒绝、Tenant 隔离、后端 PEP/PDP 和秘密不入日志为不可被普通风险配置关闭的安全底线。

### 全局统一注册政策

- 个人注册开关和个人注册审核开关均由 SSO 全局配置统一管理，适用于全部 Tenant。
- 不增加租户级注册政策字段、覆盖规则或优先级；不同 Tenant 不允许配置不同注册开关或审核政策。
- Tenant 继续用于身份成员关系、组织、应用访问、RoleAssignment scope 和 PDP 隔离，不参与注册政策选择。


### 首期风险操作目录与策略默认值（基线，可由管理员调整）

以下是首期建议默认分类，不是不可变的业务枚举。管理员可按 operation key 调整风险等级及附加控制，但不能关闭平台安全底线；调整必须留存版本化审计。

| 风险等级 | 首期操作示例 | 建议控制 |
|---|---|---|
| LOW | 查看普通非敏感资料、查看个人权限、读取普通应用配置 | 正常权限检查；对管理端敏感读取仍记录审计 |
| MEDIUM | 修改普通用户昵称/非认证资料、维护普通应用业务元数据、授予普通且低影响的应用角色 | 单人管理员执行；必要时填写原因；记录变更前后白名单差异 |
| HIGH | 创建/停用/恢复/逻辑删除用户；变更 Tenant/组织成员关系；授予或撤销管理员/敏感业务角色；修改全局注册开关；变更 OIDC Client redirect URI、服务身份或组件来源；发布高权限 Manifest；批量导出个人资料或审计数据 | 管理员单人执行；强制近期 MFA/step-up、明确理由、二次确认；可配置冷却期和通知；完整记录目标、scope、策略版本和结果 |
| CRITICAL | OIDC 签名密钥或 OPAQUE Server Key 轮换/紧急撤销；平台 SUPER_ADMIN/关键 SECURITY_ADMIN 权限变更；紧急 break-glass；修改授权引擎核心信任边界或审计完整性/归档机制 | 管理员仍单人执行，不要求第二审批人；强制 step-up/MFA、二次确认、理由、强告警和更严格审计；可配置短冷却期，但密钥泄露/紧急撤销等响应动作不得被不合理冷却阻塞 |

补充规则：

- 管理员执行上述任何等级的操作，都由一名有权管理员完成；HIGH/CRITICAL 不转化为双人审批。
- 用户发起的任何角色/权限 GRANT 或 REVOKE 申请，统一由一名有权管理员审批；高风险申请应要求审批人 step-up，并在审批通过后由授权服务重新校验和执行。
- 用户账号停用/删除、Tenant 迁移、管理员角色授予等高影响操作应使用稳定 operation key 单独绑定风险策略，不以页面名称或 URL 作为策略标识。
- 审计保留策略、AuditEvent 写入能力、Tenant 隔离、默认拒绝、PDP/PEP 强制执行、秘密字段禁止入日志等不可由管理员风险配置关闭。
- 若管理员降低某个操作的风险级别或移除 step-up/确认/通知要求，必须把策略变更本身标记为 HIGH，要求 MFA、填写理由并立即审计；变更后的策略版本应延迟生效或经重新认证后生效，避免当前会话即时削弱保护。


## SSO 管理员只读审计查询中心（首期能力）

- SSO 管理后台提供 Audit Explorer，管理员可按时间、Tenant、操作者、来源应用、操作/事件类型、风险等级、结果、目标对象及 request/correlation ID 查询审计事件。
- 仅提供查询、筛选、详情查看；导出如启用则作为单独权限。禁止任何管理端修改、删除、覆盖、补写历史审计事件。
- 审计查询权限按 Tenant scope 控制；跨租户查询需要明确 PLATFORM audit permission。
- 查询、详情读取、导出本身都追加审计事件；审计访问事件记录过滤摘要和结果数，不包含敏感查询结果。
- 查询 API 使用只读数据库身份；所有审计事件通过统一 PEP/审计执行管线写入。子应用业务事务仅写入本地 Transactional Outbox，不实现私有 Audit Writer；统一接收端负责验证、去重和持久化。永久保留、不可变归档、完整性校验和独立备份仍是硬约束。

## 用户标识、Tenant 加入与单项权限撤销（已确认，2026-12-22）

### 邮箱与 Subject 身份

- 邮箱规范化值全局唯一，并在产品逻辑层作为用户唯一标识；规范化规则统一，所有注册、登录、找回和用户检索使用同一规则。
- 内部数据库主键、RoleAssignment、审计主体和所有子应用用户引用仍使用不可变、永不复用的 Subject ID。邮箱不是跨数据库外键，也不替代 Subject ID。
- 逻辑删除后 Subject 及全部个人资料永久保留，邮箱仍被原 Subject 占用；恢复时恢复原 Subject，不允许新账号复用该邮箱。

### Tenant 加入方式

- 自助注册用户在注册页面从 SSO 返回的 ACTIVE Tenant 清单中勾选一个或多个 Tenant。
- 管理员后台开户时，由管理员从同一 Tenant 清单中选择一个或多个 Tenant。
- 后端必须重新验证 Tenant ID 与 ACTIVE 状态，创建 TenantMembership；不信任浏览器提交的租户列表。
- 全局个人注册开关和审核开关继续统一适用于所有 Tenant，不增加租户级注册政策。TenantMembership 只建立租户成员关系，不自动授予应用或资源权限。

### SubjectPermissionOverride

- 首期增加 SubjectPermissionOverride，仅表达显式 DENY，不允许 Subject 级 ALLOW。
- 该记录绑定 Subject、Application、Permission 和 typed scope；非平台作用域关联对应 TenantMembership。
- 用户撤销单项 Permission 必须创建申请并经一名有权管理员审批；批准后 SSO 授权服务创建 DENY Override、推进 AuthorizationVersion 并审计。
- PDP 中显式 DENY 优先于 RBAC、ABAC、ReBAC 的任何 ALLOW；该机制只撤销目标 Permission，不修改共享 RolePermission 或同一 RoleAssignment 的其他权限。
- Override 到期或撤销只移除 DENY，不自动生成 ALLOW；恢复访问仍需按现有授权流程重新评估。


## 全局数据库约束：禁止物理外键（2026-12-22，最高优先级）

本节是 SSO、Calendar 及所有未来子应用数据库的全局强制约束；与本文其他章节中任何“外键”“复合外键”“typed FK”“级联删除”或数据库引用约束的旧表述冲突时，以本节为准。

### 1. 禁止范围

- 所有数据库均不得创建或依赖物理外键约束（Foreign Key Constraint）。
- 禁止在 Drizzle schema、SQL migration、手写 DDL 或数据库管理脚本中声明 `foreignKey()`、`.references()`、`FOREIGN KEY`、`REFERENCES`、`ON DELETE CASCADE`、`ON DELETE SET NULL` 等物理外键及其级联行为。
- Drizzle schema 仅允许标量 ID 表达逻辑引用；禁止 Drizzle `relations()`、`foreignKey()`、`.references()` 和 ORM relation navigation。逻辑引用必须由显式领域服务在事务中校验，不得依赖 ORM 模拟参照动作。
- 本规则适用于同一数据库内的表间关系，也适用于 SSO 与子应用之间的跨数据库关系；跨数据库本来就不得建立物理引用。
- 禁止物理外键不等于禁止逻辑关联。Subject、Tenant、Organization、Application、ResourceDefinition、Role、Permission、Grant、ManifestVersion、AuditEvent 等标识仍可作为普通标量字段保存和引用。

### 2. 应用层完整性责任

所有过去通常由外键表达的约束，必须由所属服务的应用层显式实现，包括：

- 引用目标存在性、目标状态有效性和生命周期校验；
- 同一 Application、Tenant、Environment、ResourceDefinition 等作用域的一致性校验；
- 多列组合引用的类型/归属匹配，防止跨应用、跨租户或跨版本错误关联；
- 创建、更新、撤销、停用、逻辑删除和恢复时的引用处理；
- 不允许删除仍被有效对象引用的定义；停用/退役采用状态和 tombstone 保留历史引用；
- 原本由 CASCADE/SET NULL 隐式完成的行为，必须改为明确、可审计的应用服务流程；不得以后台清理任务悄悄删除或改写历史引用；
- 对跨数据库引用，只通过稳定 ID、经过认证的服务间协议和必要的版本/状态校验协作；SSO 不直接访问子应用数据库。

### 3. 并发与事务要求

- 在单个数据库边界内，引用校验与写入必须置于同一事务，并根据竞争风险使用唯一约束、行锁、条件更新、版本号或适当隔离级别，避免“先检查存在、并发删除后仍写入”的竞态。
- 对需要保护的目标记录，应用服务应在事务中重新读取并校验状态；必要时锁定目标行或使用带状态/版本条件的原子写入。
- 对跨服务/跨数据库引用，不宣称跨库原子性；使用既定的服务端校验、版本向量、Transactional Outbox/Receipt、幂等消费和执行前授权协调。
- 唯一约束、主键、非外键性质的 CHECK 约束和索引仍可使用；本规则只禁止物理外键及其隐式级联，不要求放弃数据库原生唯一性和单行数据约束。
- 任何无法确认引用完整性的情况必须拒绝写入或返回明确的 INDETERMINATE/冲突结果，不得 fail open。

### 4. ER、Drizzle 与迁移表达规则

- ER 图中的连线、基数、组合键及“引用”仅描述逻辑关系，不代表数据库物理外键。
- 文档中旧有的“复合外键”“typed FK”“外键保证”等表述，统一解释为应用层复合引用校验；实施文档、Drizzle schema 和 SQL migration 必须写出对应的服务层校验、事务边界及并发保护。
- Drizzle 表只保留普通 ID 标量字段，不声明 ORM relation navigation 或物理外键。ER 关系仅描述逻辑引用，由所属应用服务在同一事务中校验目标存在、状态、归属和版本。
- 每个逻辑引用都应在设计中标注：引用方、目标方、所属权威服务、存在性/状态校验位置、作用域一致性规则、事务/并发策略及目标停用/删除行为。
- 验收必须检查生成 migration 和数据库目录，确认没有物理外键；同时用集成测试覆盖目标不存在、目标状态失效、跨作用域引用、并发目标状态变化和历史引用保留。

