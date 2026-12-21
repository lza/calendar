# Monorepo 与独立 SSO 平台架构方案

## 1. 目标

将当前单体“雕刻时光”应用演进为 pnpm workspace Monorepo。SSO 是独立、可部署的公共身份与访问控制平台；日历是第一个业务子项目。后续业务应用通过标准接入协议和 SDK 接入，不复制用户、认证、RBAC、审计实现。

核心原则：

1. **身份、授权、资源注册和安全审计集中归属 SSO。** 业务应用不维护独立用户体系、角色表或权限判定规则。
2. **应用声明资源，SSO 管理资源。** 子项目通过版本化资源清单声明资源类型、动作、页面/API 绑定和属性约束；SSO 审核、注册、版本化并管理这些定义。
3. **前端与后端同源授权。** 前端通过 SSO 提供的授权视图控制菜单、页面和组件；服务端每个 API/Server Action 仍必须独立执行授权决策。
4. **RBAC + ABAC + 资源关系。** RBAC 判断主体可执行的动作，ABAC/关系策略判断目标对象、租户、归属、状态和字段范围。
5. **默认拒绝、最小权限、可审计。** 未注册资源、未知动作、策略服务不可用、权限数据不一致均拒绝。
6. **渐进式拆分。** 先模块化边界，再拆部署单元；不一次性重写认证协议或破坏现有数据。

## 2. Monorepo 目录目标

建议目录（按迁移阶段逐步形成）：

```text
/
├─ apps/
│  ├─ sso/                    # 独立 SSO 身份/授权/审计平台（独立部署）
│  └─ calendar/               # 雕刻时光业务应用（独立部署）
├─ packages/
│  ├─ sso-contracts/          # API、事件、资源清单、权限决策的类型与 Zod schema
│  ├─ sso-sdk/                # 业务应用接入 SDK：会话解析、授权、审计、前端权限视图
│  ├─ sso-resource-manifest/  # 资源注册清单工具、校验器、兼容性检查
│  ├─ sso-server/             # SSO 服务端领域逻辑（仅 SSO app 可组合写入能力）
│  ├─ sso-client/             # 浏览器端安全接入能力（不暴露秘密）
│  ├─ ui/                     # 可选：共享、无业务授权逻辑的 UI 基础组件
│  └─ config/                 # 共享 lint/tsconfig 等
├─ tooling/
│  ├─ scripts/
│  └─ generators/             # 新业务子项目脚手架与资源清单模板
├─ pnpm-workspace.yaml
├─ pnpm-lock.yaml
└─ package.json               # workspace 根脚本与工具链
```

边界要求：

- `apps/sso` 是唯一身份与权限数据的权威写入方。
- `apps/calendar` 不直接导入 SSO Prisma Client，不直接读写 SSO 数据库。
- `sso-sdk` 只调用稳定的 SSO API/协议；服务端 SDK 提供 Policy Enforcement Point（PEP），SSO 服务提供 Policy Decision Point（PDP）。
- `sso-contracts` 不依赖 Next.js、Prisma 或具体业务应用。
- 业务包不得反向依赖 `apps/*`；禁止循环依赖。
- 每个 app 独立 build、test、typecheck、deploy；根目录提供递归命令和受影响包检查。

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
- AttributeDefinition：对象属性/关系约束的 schema（如 ownerId、tenantId、status、classification）。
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
      ownerId: { type: user-id, required: true }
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

## 4. 统一 RBAC 与细粒度授权

### 4.1 角色和授权作用域

不要将角色固定成全局 USER/ADMIN。授权分配应有明确作用域：

- PLATFORM：平台全局权限，仅适用于 SSO 控制面。
- APPLICATION：某个 appId 内的权限。
- ORGANIZATION/TENANT：某个组织/租户内的权限（预留，当前可不启用）。
- RESOURCE：特定资源实例/资源集合的权限（必要时采用，不默认给每条记录建角色）。

核心实体：

- Role：角色定义及命名空间（平台角色或 app 角色）。
- Permission：指向已注册的 ResourceAction，不再维护与资源注册脱节的自由文本权限。
- RolePermission：角色包含的显式资源动作。
- RoleAssignment：主体、角色、scopeType、scopeId、授予者、有效期、撤销信息。
- DelegationPolicy：允许某角色将哪些角色/权限委派给谁；默认不可委派。
- AuthorizationPolicy：ABAC/关系条件，如 ownerId = subject.id、tenantId 匹配、资源状态允许。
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
  resourceContext: { resourceId, ownerId, status },
  requestContext: { requestId, ip, userAgent },
}): Promise<AuthorizationDecision>
```

决策结果应包含 allow/deny、稳定 reasonCode、policyVersion、authorizationVersion、必要的 obligations（如字段脱敏、step-up、审计级别），不能向客户端暴露内部敏感策略细节。

### 4.2 前端和后端统一

- SSO SDK 提供 `getAuthorizationView(appId)`，返回当前用户可见的导航、页面和操作能力；这是 UI 呈现数据，不是授权凭证。
- 页面加载使用 page-level resource/action；组件使用 action-level resource/action；字段展示遵循 field-level obligations。
- 服务端 route handler、Server Action、数据访问入口使用 `requirePermission/authorize`；每个请求都必须绑定明确的 appId/resource/action。
- 业务应用的 UI/API binding 必须与已批准 manifest 一致；CI 检查未登记绑定。
- 资源实例仍需传入可信服务端加载的 ownerId/tenantId/status；不能信任客户端传来的 ownerId 或角色。
- 高风险操作执行 step-up，并对角色授予、权限变更、导出、跨用户操作等启用职责分离。
- 权限撤销应立即生效：初期对敏感请求实时向 SSO PDP 查询；后续可用短 TTL 缓存 + 授权版本/事件失效。不能依赖长寿命 JWT 内嵌角色作为唯一授权依据。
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

建议逻辑上分离 SSO 与业务数据所有权，即使初期部署在同一个 PostgreSQL 实例：

- SSO 数据库/Schema：用户、凭据、会话、设备、恢复、应用注册、资源注册、Role/Permission/Assignment、策略版本、授权审计。
- Calendar 数据库/Schema：日历设置、个人节日、中国节日、法定规则、年度调休安排等业务数据。
- Calendar 业务表不再通过数据库外键直接引用 SSO User 表；使用不可变 subject/user ID，并通过 SSO claims/服务端 introspection 验证身份。
- 每个 app 拥有自己的 Prisma schema、migration history、seed、连接配置和数据访问层；SSO 不直接运行 Calendar migration。
- 初期可以同一 PostgreSQL 实例、不同 database/schema；后续可独立实例部署，不改变应用契约。
- 禁止跨应用直接读写对方数据库；跨边界使用 SSO API 或明确的事件契约。
- 用户迁移采用双阶段：先迁移身份与安全数据并验证，再切换 Calendar 认证；保留可回滚窗口和一致性校验。不得把生产 OPAQUE 原型开关随目录移动而开启。

## 7. pnpm workspace 与工程约束

- 根 `package.json` 使用 `private: true`，统一 `packageManager` 和 Node engine。
- `pnpm-workspace.yaml` 声明 `apps/*`、`packages/*`。
- 每个 workspace package 使用唯一 `name`、显式 exports、声明依赖；禁止依赖 hoist 偶然可用。
- 使用 `workspace:*` 引用内部包；统一 lockfile。
- 根脚本提供 `dev`、`build`、`typecheck`、`test`、`lint`、`check`；支持 `--filter` 与 affected package。
- Prisma Client 输出到各自 app/package 的生成目录，不共享跨领域 Prisma Client。
- 环境变量按 app 划分：SSO_* 与 CALENDAR_*；根目录只放非秘密公共配置模板。密钥文件仍按用途、服务身份隔离。
- CI 分别构建/测试 SSO、Calendar 和共享包；检查依赖图、资源 manifest、migration 与 API contract。
- 新子项目脚手架应自动生成 app skeleton、SSO client registration manifest、API/page binding、权限测试模板和独立数据库迁移目录。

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
- 保持 Calendar 现有行为、路由、Prisma schema、migration、环境变量语义不变。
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
2. Calendar 移入 `apps/calendar` 后路由、静态资源、字体、Prisma migration、seed、认证行为保持一致。
3. SSO contracts 与 resource manifest 可独立构建、测试，不依赖 Next.js/Prisma。
4. manifest 能表达应用、模块、资源类型、动作、页面/API 绑定和属性约束。
5. 未注册资源、未批准 manifest、未知动作、无权限主体均默认拒绝。
6. 页面/组件权限视图和服务端 API 检查使用同一资源动作定义；直接 API 请求无法绕过。
7. RBAC 角色授权带应用/平台/租户/资源作用域，支持撤销和版本失效。
8. 审计统一记录跨应用 actor、resource、action、outcome 和 requestId，且不泄漏秘密。
9. 新增示例应用只需注册应用和 manifest、接入 SDK，不修改 SSO 数据模型与核心授权逻辑。
10. 全部数据库验证仅使用隔离 PostgreSQL；生产认证与生产数据行为保持不变。
