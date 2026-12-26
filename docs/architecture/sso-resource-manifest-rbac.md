# SSO Application、Resource Manifest 与 RBAC 注册模型

> 状态：用户批准的全局资源注册与 RBAC 架构规范。本文定义目标契约，不代表相关 Drizzle 表、API、SDK 或控制台已经实现；实施状态以追踪矩阵为准。

## 1. 设计目标与不可突破的边界

SSO 是应用、资源、动作、角色、授权分配和授权决策的唯一控制面。业务应用只负责声明自身有哪些资源、动作和执行绑定，并在服务端执行 SSO 的授权决策。

必须满足：

1. 应用注册、资源注册、角色定义、角色权限关系和角色分配统一由 SSO 管理。
2. 应用可以提交 Resource Manifest，但不能通过 Manifest 给自己或用户授予权限。
3. Resource Manifest 定义“有什么资源、动作和执行点”；RBAC/ABAC 策略定义“谁在什么条件下可以做什么”。
4. 页面、导航、组件、按钮、字段和后端 API 都能映射到同一组稳定的 resource/action 标识。
5. 前端授权视图只是展示提示；Route Handler、Server Action 和服务端数据访问入口必须独立调用 PEP/PDP。
6. 默认拒绝。未知应用、未审核 Manifest、未知资源/动作、过期版本、策略服务不可用、授权上下文不完整均拒绝受保护操作。
7. SSO 不连接业务应用数据库；业务应用不连接 SSO 数据库。PDP 接收可信上下文，不直接查询 Calendar 数据库。
8. 账号逻辑删除只改变 SSO 主体状态；所有子应用原有 subject ID 引用和业务数据保持不变，不级联删除、不改写、不匿名化。
9. 第一阶段 Dashboard Renderer 仅使用 Web Components + Shadow DOM；Manifest 可声明概览组件，但不能因此引入 iframe、Module Federation 或其他运行时。

## 2. 三类注册中心

### 2.1 Application Registry

负责登记“哪个应用可以接入平台”，不负责声明业务数据权限。

建议字段：

| 字段 | 说明 |
|---|---|
| appId | 全局不可变应用标识，例如 `calendar` |
| clientId | OIDC client 标识，与 appId 分开管理 |
| displayName / description | 控制台和 Dashboard 展示信息 |
| owner / maintainers | 应用责任人或维护团队 |
| lifecycleStatus | DRAFT、PENDING_REVIEW、ACTIVE、SUSPENDED、RETIRED |
| environments | DEV、STAGING、PRODUCTION 的独立配置 |
| redirectUris / postLogoutRedirectUris | 精确登记的 OIDC 回调与登出地址 |
| allowedOrigins | 仅登记确实需要的浏览器来源 |
| audience | 应用 API 的令牌受众 |
| serviceIdentity | 服务端调用 PDP、审计和概览 API 的应用身份 |
| manifestVersion | 当前生效的资源清单版本 |
| overviewContract | 概览组件与 API 的版本化注册信息 |
| createdAt / approvedAt / approvedBy | 注册与审核记录 |

应用状态变化由 SSO 管理并审计。SUSPENDED 或 RETIRED 应阻止新授权码、令牌和 PDP 请求；不自动删除其业务数据或历史审计。

环境隔离要求：DEV、STAGING、PRODUCTION 使用不同 client credentials、redirect URI、audience 和服务身份。测试环境不得复用生产密钥。

### 2.2 Resource Registry

Resource Registry 是经审核的应用资源清单的规范化注册结果。

建议概念实体：

| 实体 | 关键字段/职责 |
|---|---|
| ResourceManifestSubmission | appId、提交版本、提交者、提交时间、源文件摘要、验证结果 |
| ResourceManifestVersion | appId、version、contentHash、状态、审核人、生效时间、兼容性信息 |
| ResourceDefinition | 稳定 resourceKey、appId、module、resourceType、说明、敏感级别 |
| ResourceAction | resourceKey、actionKey、风险等级、是否要求 step-up、是否审计 |
| ResourceBinding | resource/action 与 page、navigation、component、UI action、API route、Server Action 的绑定 |
| AttributeDefinition | 属性名、类型、可信来源、是否必需、是否可供策略比较 |
| ResourceDeprecation | 旧 resource/action 到替代标识的映射、生效期限、迁移说明 |

注册中心要区分**稳定资源身份**与**某个版本的绑定配置**。resourceKey/actionKey 不应随路由重构随意改变；路由、组件名可随 Manifest 新版本更新。废弃动作需要明确迁移窗口，不能悄悄删除后让既有 RolePermission 失去语义。

### 2.3 Role Binding Registry

角色和权限关系仍然集中在 SSO：

| 实体 | 关键字段/职责 |
|---|---|
| Role | roleId、namespaceType、applicationId、roleKey、名称、状态、版本；PLATFORM 角色归属保留的 SSO 控制面 Application |
| Permission | permissionId、applicationId、resourceActionId；必须引用已审核资源动作 |
| RolePermission | applicationId、roleId、permissionId、有效期/状态；应用层复合引用校验保证同一应用命名空间 |
| RoleAssignment | subjectId、roleId、scopeType、typed scope reference、授予者、有效期、撤销信息 |
| DelegationPolicy | 哪些角色可向哪些主体授予哪些角色；默认禁止自我提权 |
| AuthorizationPolicy | ABAC/关系条件、策略版本、适用资源动作和优先级 |
| AuthorizationVersion | 主体/应用/角色授权版本，用于缓存失效和即时撤权 |

Role namespace 约束：

- PLATFORM 角色只管理平台控制面，不能因为是平台角色就自动拥有 Calendar 业务数据的所有权限。
- APPLICATION 角色必须绑定一个 appId，例如 `calendar.CONTENT_ADMIN`。
- ORGANIZATION/TENANT scope 可按业务需要启用；Tenant 与部门 Organization 是不同实体。
- RESOURCE_DEFINITION scope 只指已注册资源类型/集合，不指业务数据库中的单条记录；单条记录 owner/member/shared-with 关系由业务应用提供给 PDP。
- RoleAssignment 使用 applicationScopeId、organizationScopeId、tenantScopeId、resourceDefinitionScopeId 等 typed nullable reference，并由 CHECK 保证 scopeType 与目标列严格匹配；不使用无类型约束的自由多态 scopeId。
- RoleAssignment 必须指定 scope，不能存在含义不清的“全局管理员”默认传播到所有应用。
- 应用 Manifest 不能声明 Role、RolePermission 或 RoleAssignment，也不能申请时自动生成授权。

## 3. Resource Manifest 契约

### 3.1 文件结构

Manifest 是应用提交给 SSO 的版本化声明。由 `@carve-time/sso-contracts` 提供 Zod schema 校验；业务应用仓库保存源文件，SSO 保存审核通过的版本和摘要。

建议 YAML 结构：

```yaml
manifestVersion: 1
applicationId: calendar
applicationRelease: 0.1.0

resources:
  - key: festival.personal
    module: festivals
    type: record-collection
    displayName: 个人节日
    sensitivity: personal
    attributes:
      ownerSubjectId:
        type: subject-id
        source: AUTHENTICATED_SUBJECT
        assignment: CREATE_CONTEXT
        mutability: IMMUTABLE
        writePolicy: CREATE_ONLY
        required: true
        usableIn: [OWNER]
      visibility:
        type: enum
        values: [PERSONAL, PUBLIC]
        source: APPLICATION_BUSINESS_STATE
        assignment: APPLICATION_MANAGED
        mutability: MUTABLE
        writePolicy: AUTHORIZED_UPDATE
        required: true
    actions:
      - key: list
        risk: low
        audit: false
      - key: create
        risk: normal
        audit: true
      - key: read
        risk: low
        audit: false
      - key: update
        risk: normal
        audit: true
      - key: delete
        risk: high
        stepUp: false
        audit: true
    bindings:
      ui:
        - kind: page
          key: festivals.personal.page
          route: /calendar/festivals
          action: list
        - kind: component-action
          key: festival.create.button
          component: festival-manager
          action: create
      api:
        - method: GET
          route: /api/festivals
          action: list
        - method: POST
          route: /api/festivals
          action: create
        - method: PATCH
          route: /api/festivals/{id}
          action: update
        - method: DELETE
          route: /api/festivals/{id}
          action: delete
```

示例只说明契约形状；实际资源、动作与 API 路由必须以代码审查后的 Manifest 为准。不要把示例中的动作当作已注册权限。

### 3.1.1 属性声明的可信来源、赋值时机与可变性

每个参与 PDP/PEP 授权的数据属性，必须明确声明三个彼此独立的维度，不能只写一个含义模糊的 source：

1. `source`：属性事实的权威来源，说明谁有权提供该值。
2. `assignment`：属性值在资源生命周期中的赋值方式，说明何时以及由谁从可信上下文确定初始值。
3. `mutability`：属性创建后的可变性，以及对应的写入策略。

首期允许的枚举值：

| 字段 | 允许值 | 语义 |
|---|---|---|
| `source` | `AUTHENTICATED_SUBJECT` | SSO 验证后的当前 Subject 身份；不能由请求体指定 |
| `source` | `SSO_CONTEXT` | SSO 服务端验证并签发的上下文事实，例如当前有效 Tenant/Organization；涉及组织时必须确认当前 TenantMembership/组织成员关系有效 |
| `source` | `APPLICATION_BUSINESS_STATE` | 子应用从自身可信数据库读取并维护的业务事实 |
| `source` | `APPLICATION_RELATION` | 子应用维护并验证的业务关系事实，供 RELATION 契约使用 |
| `assignment` | `CREATE_CONTEXT` | 创建资源时由服务端从已验证上下文赋值 |
| `assignment` | `SERVER_DERIVED` | 每次授权时由服务端从权威来源读取或推导，不接受客户端覆盖 |
| `assignment` | `APPLICATION_MANAGED` | 由子应用的受保护业务流程维护；授权读取仍必须来自服务端可信数据 |
| `mutability` | `IMMUTABLE` | 创建后不得改变；应用 API、后台任务和管理工具均不得提供修改路径 |
| `mutability` | `MUTABLE` | 可按已审核的业务规则改变；每次写入仍须经过对应 Permission/PEP |
| `writePolicy` | `CREATE_ONLY` | 只允许资源创建流程写入初始值，之后禁止更新 |
| `writePolicy` | `AUTHORIZED_UPDATE` | 仅允许经授权的业务更新流程修改 |

契约交叉约束：

- `IMMUTABLE` 必须配对 `CREATE_ONLY`；`MUTABLE` 必须配对 `AUTHORIZED_UPDATE`。
- `AUTHENTICATED_SUBJECT` 属性的 `assignment` 必须是 `CREATE_CONTEXT` 或 `SERVER_DERIVED`，不能是客户端可控的 `APPLICATION_MANAGED`。
- `SSO_CONTEXT` 属性只能由 SSO 可信上下文赋值或推导，不能接受浏览器提交值作为权威值。
- `APPLICATION_BUSINESS_STATE` 与 `APPLICATION_RELATION` 的值必须由子应用服务端读取或维护；不能把客户端传入值直接送入 PDP 作为可信属性。
- `IMMUTABLE` 表示资源实例字段不可变，不代表该属性的外部权威事实永远不变。例如 Subject 当前组织关系可以变化，但资源创建时保存的组织快照不变。
- Manifest Schema 只验证声明结构和组合规则；运行时 PEP/数据库写入路径仍必须落实不可变约束。不能把通过 Zod 校验视为运行时字段已受到保护。
- 首期不允许在属性声明中嵌入 SQL、JavaScript、Prisma where、任意表达式或自定义可执行转换器。

Creator/Owner 与组织归属的标准声明示例：

```yaml
attributes:
  ownerSubjectId:
    type: subject-id
    source: AUTHENTICATED_SUBJECT
    assignment: CREATE_CONTEXT
    mutability: IMMUTABLE
    writePolicy: CREATE_ONLY
    required: true
    usableIn: [OWNER]
  createdOrganizationId:
    type: organization-id
    source: SSO_CONTEXT
    assignment: CREATE_CONTEXT
    mutability: IMMUTABLE
    writePolicy: CREATE_ONLY
    required: true
    usableIn: []
  currentOrganizationId:
    type: organization-id
    source: APPLICATION_BUSINESS_STATE
    assignment: CREATE_CONTEXT
    mutability: MUTABLE
    writePolicy: AUTHORIZED_UPDATE
    required: true
    usableIn: [ORGANIZATION]
```

`usableIn` 是应用在 Manifest 中声明的范围用途白名单；SSO 审核发布时将其规范化为内部 AttributeBinding 记录。每个范围类型到资源属性的绑定必须唯一、类型兼容且来源可信。未列入 `usableIn` 的属性不得被 PDP 用于该范围判断；`createdOrganizationId` 因此不绑定 ORGANIZATION 当前范围。

说明：`createdOrganizationId` 是创建时组织快照；`currentOrganizationId` 是资源当前业务组织归属。Owner 的组织成员关系变化不得自动更新后者。若某资源定义不采用组织归属，可不声明这两个组织属性；若采用 ORGANIZATION 数据范围，则必须明确声明其用于授权判断的当前组织属性及可信来源。

### 3.1.2 Zod Contract 校验设计（规范草案）

以下为 `@carve-time/sso-contracts` 的目标校验语义，不是已落地的运行时代码。实现时使用严格对象校验，拒绝未知字段；下例展示关键字段和跨字段规则，完整 schema 还需复用既有 ResourceDefinition/Action/Binding schema。

```ts
const AttributeSource = z.enum([
  "AUTHENTICATED_SUBJECT",
  "SSO_CONTEXT",
  "APPLICATION_BUSINESS_STATE",
  "APPLICATION_RELATION",
]);

const AttributeAssignment = z.enum([
  "CREATE_CONTEXT",
  "SERVER_DERIVED",
  "APPLICATION_MANAGED",
]);

const AttributeMutability = z.enum(["IMMUTABLE", "MUTABLE"]);
const AttributeWritePolicy = z.enum(["CREATE_ONLY", "AUTHORIZED_UPDATE"]);

const AttributeDefinitionSchema = z.object({
  type: AttributeTypeSchema,
  source: AttributeSource,
  assignment: AttributeAssignment,
  mutability: AttributeMutability,
  writePolicy: AttributeWritePolicy,
  required: z.boolean(),
  usableIn: z.array(ScopeTypeSchema).default([]),
}).strict().superRefine((attribute, ctx) => {
  if (attribute.mutability === "IMMUTABLE" && attribute.writePolicy !== "CREATE_ONLY") {
    ctx.addIssue({ code: "custom", path: ["writePolicy"], message: "IMMUTABLE requires CREATE_ONLY" });
  }
  if (attribute.mutability === "MUTABLE" && attribute.writePolicy !== "AUTHORIZED_UPDATE") {
    ctx.addIssue({ code: "custom", path: ["writePolicy"], message: "MUTABLE requires AUTHORIZED_UPDATE" });
  }
  if (attribute.source === "AUTHENTICATED_SUBJECT" && attribute.assignment === "APPLICATION_MANAGED") {
    ctx.addIssue({ code: "custom", path: ["assignment"], message: "Authenticated Subject cannot be client/application supplied" });
  }
  if (attribute.source === "SSO_CONTEXT" && attribute.assignment === "APPLICATION_MANAGED") {
    ctx.addIssue({ code: "custom", path: ["assignment"], message: "SSO context facts must be server-derived" });
  }
});
```

ResourceDefinition 级别还必须执行语义校验，而不只是字段类型校验：

- 若 `usableIn` 包含 `OWNER`，必须声明且只允许一个规范 Owner 属性 `ownerSubjectId`；其类型为 `subject-id`、source 为 `AUTHENTICATED_SUBJECT`、assignment 为 `CREATE_CONTEXT`、mutability 为 `IMMUTABLE`、writePolicy 为 `CREATE_ONLY`。
- 禁止在同一 ResourceDefinition 中另行声明可变的 `ownerId`、`creatorId` 或第二个 Owner 属性，避免出现多套所有权事实。若业务需要创建者展示字段，应引用同一 Subject 身份，不得产生第二个可独立变化的 Owner。
- 若 `usableIn` 包含 `ORGANIZATION`，必须声明一个明确的当前组织属性映射；该映射必须来自 SSO 可信上下文或子应用可信业务状态，不能以 Owner 当前所属组织替代资源组织归属。
- 若声明 `createdOrganizationId`，必须是 `organization-id`、`IMMUTABLE`、`CREATE_ONLY`；它是历史快照，不得被配置为当前 ORGANIZATION 过滤属性。
- `currentOrganizationId` 可以是 `MUTABLE`，但必须为 `organization-id`、`AUTHORIZED_UPDATE`，且其变更只能走子应用受保护业务操作；Owner 个人组织关系变化不得触发自动改写。
- 所有 `usableIn` 引用的范围类型必须存在于统一 ScopeType 枚举；OWNER/ORGANIZATION 等范围到属性的映射必须唯一且类型兼容。
- 同一 ResourceDefinition 内属性 key 唯一；引用未声明属性、类型不匹配、缺少可信来源或违反上述固定语义时，整个 Manifest 拒绝发布。

ResourceDefinition 级 Zod 语义校验可按以下逻辑实现（示意代码，复用实际项目中的既有 schema 类型）：

```ts
const ResourceDefinitionSchema = z.object({
  key: ResourceKeySchema,
  attributes: z.record(z.string(), AttributeDefinitionSchema),
}).strict().superRefine((resource, ctx) => {
  const ownerBindings = Object.entries(resource.attributes)
    .filter(([, attribute]) => attribute.usableIn.includes("OWNER"));
  if (ownerBindings.length > 0) {
    const owner = resource.attributes.ownerSubjectId;
    if (ownerBindings.length !== 1 || !owner ||
        owner.type !== "subject-id" ||
        owner.source !== "AUTHENTICATED_SUBJECT" ||
        owner.assignment !== "CREATE_CONTEXT" ||
        owner.mutability !== "IMMUTABLE" ||
        owner.writePolicy !== "CREATE_ONLY" ||
        !owner.usableIn.includes("OWNER")) {
      ctx.addIssue({ code: "custom", path: ["attributes"], message: "OWNER requires one immutable ownerSubjectId from authenticated Subject" });
    }
  }
  if (resource.attributes.ownerId || resource.attributes.creatorId) {
    ctx.addIssue({ code: "custom", path: ["attributes"], message: "Use ownerSubjectId as the single Creator/Owner identity" });
  }
  const organizationBindings = Object.entries(resource.attributes)
    .filter(([, attribute]) => attribute.usableIn.includes("ORGANIZATION"));
  if (organizationBindings.length > 0) {
    const current = resource.attributes.currentOrganizationId;
    if (organizationBindings.length !== 1 || !current ||
        current.type !== "organization-id" ||
        !current.usableIn.includes("ORGANIZATION") ||
        !["SSO_CONTEXT", "APPLICATION_BUSINESS_STATE"].includes(current.source)) {
      ctx.addIssue({ code: "custom", path: ["attributes"], message: "ORGANIZATION requires one trusted currentOrganizationId binding" });
    }
  }
  const created = resource.attributes.createdOrganizationId;
  if (created && (created.type !== "organization-id" ||
      created.source !== "SSO_CONTEXT" ||
      created.assignment !== "CREATE_CONTEXT" ||
      created.mutability !== "IMMUTABLE" ||
      created.writePolicy !== "CREATE_ONLY" ||
      created.usableIn.includes("ORGANIZATION"))) {
    ctx.addIssue({ code: "custom", path: ["attributes", "createdOrganizationId"], message: "Creation snapshot cannot be used as current organization scope" });
  }
});
```

首期验收用例至少覆盖：

| 输入/场景 | 预期结果 |
|---|---|
| `ownerSubjectId` 来自 `AUTHENTICATED_SUBJECT`，创建时赋值且不可变 | 接受 |
| OWNER 绑定缺少 `ownerSubjectId` | 拒绝整个 Manifest |
| `ownerSubjectId` 声明为 `MUTABLE` 或 `AUTHORIZED_UPDATE` | 拒绝 |
| OWNER 绑定指向 `ownerId`、`creatorId` 或第二个 Owner 属性 | 拒绝 |
| `ownerSubjectId` 声明为 `APPLICATION_MANAGED` | 拒绝 |
| `createdOrganizationId` 为不可变创建快照，不参与当前 ORGANIZATION 过滤 | 接受 |
| ORGANIZATION 绑定指向可信 `currentOrganizationId` | 接受 |
| ORGANIZATION 绑定只提供 `createdOrganizationId`，没有当前组织属性 | 拒绝 |
| `createdOrganizationId` 声明为可变或可用于 ORGANIZATION 当前范围过滤 | 拒绝 |
| 属性包含未知字段、未知枚举或不兼容的 source/assignment/writePolicy 组合 | 拒绝 |

其中，Zod 用例验证的是 Manifest 声明；资源创建后尝试更新 `ownerSubjectId` 或 `createdOrganizationId` 的运行时测试，必须在未来 PEP/数据写入实现阶段另行完成，不能由 Manifest 单元测试替代。

审核与运行时职责：

- Zod：校验结构、枚举、必填项、跨字段不变量和 ResourceDefinition 级语义。
- SSO Manifest 审核：确认应用声明的来源是否真实可信、属性是否与已登记 ResourceDefinition/ScopeContract 匹配，并审核版本发布。
- 子应用 PEP：从可信数据库/服务端上下文加载属性；执行 OWNER/ORGANIZATION 等范围过滤。
- 子应用写入层：对 `IMMUTABLE` 属性实施创建后禁止更新；禁止客户端、普通 API、后台任务或管理脚本绕过。违反时拒绝并产生安全审计。
- SSO 不直接访问子应用数据库，也不以 Manifest 声明替代子应用的数据库约束。

### 3.2 Manifest 可以声明什么

- 应用内稳定的 resourceKey、actionKey、模块、类型和说明。
- 资源属性 schema、属性可信来源和是否必需。
- UI 页面、导航、组件/按钮动作绑定。
- API method/path、Server Action 标识与对应 resource/action。
- 风险级别、是否要求 step-up、是否要求审计。
- 概览组件的 Custom Element 名称、模块 URL、版本、标准容器规格和 Overview API 契约。

### 3.3 Manifest 不可以声明什么

- 哪个用户、部门或角色拥有权限。
- 默认给应用管理员或提交者授予权限。
- 可执行的任意 JavaScript/SQL/Prisma 查询作为授权策略。
- 可以由客户端传入并被 PDP 当成可信的 ownerSubjectId、tenantId、classification。
- 绕过 SSO 的角色继承、通配符权限或隐式管理员权限。
- 子应用自定义 PDP 决策结果或自行签发 SSO 授权凭据。

应用可声明属性 schema，但属性值的可信来源必须明确。比如 ownerSubjectId 应由 Calendar 服务端从已验证的 subject 和数据库对象中取得，不能接受客户端请求体的 ownerSubjectId。

### 3.4 Manifest 版本兼容、变更审核与发布

Manifest 更新必须区分 Schema 格式版本、应用提交修订和 SSO 已发布版本，避免把三个概念混为一谈：

- `manifestSchemaVersion`：Manifest 文件格式/契约版本，决定由哪个 Zod Schema 解析。它不是应用发布版本，也不是授权版本。
- `submissionRevision`：应用提交的单调递增修订号，用于标识一次提交及其审核记录；同一修订内容摘要不可变。
- `publishedManifestVersion`：SSO 审核发布后分配的不可变版本标识。授权决策、审计、PEP 兼容检查和版本向量均引用该版本。
- `applicationRelease`：应用软件发布版本，仅用于应用交付兼容性描述，不能替代 Manifest 版本。

每个已发布 Manifest 必须保存完整规范化内容、contentHash、Schema 版本、审核记录、发布者/审核者和生效时间。已发布版本不可原地修改；任何修改都产生新的提交和候选发布版本。

#### 3.4.1 变更分类

| 分类 | 典型变化 | 处理规则 |
|---|---|---|
| 展示性变更 | displayName、description、文案、非安全性展示顺序 | 仍需 Schema 校验和版本记录；可走简化审核，但不得改变资源标识或授权语义 |
| 兼容性扩展 | 新增不参与授权的可选展示属性；新增独立 resource/action；新增不替换既有绑定的 UI 展示入口 | 新版本审核发布；新 Permission 不自动授予任何角色；既有 Permission/Grant 语义保持不变 |
| 授权语义变更 | 属性类型/来源/赋值方式/可变性变化、required 变化、usableIn 或 AttributeBinding 变化、OWNER/ORGANIZATION/RELATION 语义变化、Action 与 Permission 绑定变化、资源标识替换、风险级别或审计要求变化 | 必须执行影响分析和专项安全审核；未完成迁移方案不得发布 |

不能仅根据字段是否“新增/删除”判断兼容性。凡可能扩大访问范围、削弱可信来源、改变资源归属或让既有 Permission 指向不同操作的变化，都属于授权语义变更。

#### 3.4.2 必须视为授权语义变更的情况

- `ownerSubjectId` 的类型、source、assignment、mutability、writePolicy 或 OWNER 绑定发生任何变化；首期不允许将 Owner 改为可变、客户端指定、其他 Subject 字段或多 Owner。
- 属性的 source 从 SSO/认证可信来源改为应用可写来源，或反向改变可信边界。
- 属性从 IMMUTABLE 改为 MUTABLE，或从 CREATE_ONLY 改为 AUTHORIZED_UPDATE；反向收紧也需评估现有写入流程与存量数据。
- `required`、属性类型、枚举取值、可信属性映射、usableIn 或范围类型到属性的绑定发生变化。
- `createdOrganizationId` 与 `currentOrganizationId` 的语义互换，或将创建时快照用作当前 ORGANIZATION 范围。
- RELATION 契约的关系主体/对象、ACTIVE 状态语义、查询条件或权威来源发生变化。
- ResourceAction 对应的 permissionKey、resourceKey、API/UI/Server Action 绑定发生变化，可能导致既有授权覆盖不同执行点。
- Action 的风险等级、step-up、审计要求降低或提高；风险降低尤其不得作为普通兼容更新处理。
- 删除或停用资源/动作/属性，或改变其数据范围解释。

#### 3.4.3 发布前影响分析

SSO 在授权语义变更发布前必须生成可审查的影响报告，至少包括：

1. 变更前后 Manifest 的结构化差异和 contentHash。
2. 受影响的 ResourceDefinition、ResourceAction、Permission、RolePermission、AuthorizationGrant、AuthorizationPolicy、AttributeBinding、ResourceInstance 和 ResourceDeprecation。
3. 现有角色/主体/Tenant 授权中哪些将继续有效、哪些可能变为 DENY/INDETERMINATE，哪些引用将失效。
4. 可信来源、Owner 不可变约束、Tenant/Organization 范围、RELATION 契约和数据范围 DSL 的安全影响。
5. 子应用 PEP/SDK、数据库字段、查询映射和应用发布版本是否满足新契约。
6. 迁移步骤、兼容窗口、回滚目标、负责人和验证结果。

影响报告是审核材料，不是自动修改授权的指令。SSO 不得因 Manifest 更新而自动创建、扩大、转移或重新授予 AuthorizationGrant/RolePermission；业务数据也不得因属性定义变化而被自动改写或转移 Owner。

#### 3.4.4 发布与运行时切换

- 候选版本先完成严格 Zod 校验，再进行与当前已发布版本的结构化 diff、引用完整性检查和影响分析。
- 展示性变更可走简化审核；兼容性扩展和授权语义变更均需 SSO 审核通过。涉及授权语义的变更必须有明确迁移计划及 PEP 兼容证明。
- SSO 以单个数据库事务切换该应用的当前 `publishedManifestVersion` 指针，并推进 `ResourceManifestVersion`。该切换不宣称与子应用数据库发布构成跨库原子事务。
- PDP 只基于当前 ACTIVE 的已发布 Manifest 版本作出新决策。版本不匹配、PEP 未声明支持当前版本、必要 AttributeBinding 不存在或属性校验失败时，返回 INDETERMINATE 并由 PEP fail closed。
- 发布后通过 Outbox 通知子应用和缓存层失效；通知仅用于加速，不能代替每次授权所需的版本向量校验。
- 已开始的普通操作遵循既定授权线性化规则；敏感操作仍遵循 Authorization Execution Fence 和 COMMIT_GRANTED / REVOKE_COMMITTED 的既定仲裁语义。Manifest 发布不另造一套执行竞态规则。

#### 3.4.5 标识迁移、废弃和存量授权

- `resourceKey`、`actionKey`、`permissionKey` 一经发布不得复用；停用后保留 tombstone 和历史引用。
- 重命名应使用新标识并声明显式 `ResourceDeprecation` 映射、迁移期限和替代标识。旧标识在迁移窗口内的行为必须明确；不得静默把旧 Permission 映射到语义不同的新 Action。
- 新增 Action/Permission 不自动授予任何角色或主体。若需将旧授权迁移到新 Permission，必须作为独立授权变更，经授权治理流程审批、记录理由并审计；不得由 Manifest 发布自动完成。
- 删除或停用 Action 前，必须先处理所有 RolePermission、Grant、Policy、Binding 和在途操作引用；无法证明无引用或无法安全迁移时拒绝发布。
- 属性删除或重命名必须先完成所有策略、范围绑定、PEP 和数据查询映射迁移；不能在仍有有效策略引用时直接移除。
- Manifest 变更不得修改资源实例的 `ownerSubjectId`、历史创建组织快照或业务数据所有权；数据迁移如确有业务必要，必须是独立业务操作并遵守既定不可变 Owner 原则。

#### 3.4.6 回滚规则

- 只能回滚到曾经审核发布且内容摘要完整的历史 Manifest 版本，不能对已发布版本做原地编辑。
- 回滚本身也是一次新发布事件，必须重新执行引用完整性和兼容性检查，并推进 Manifest 版本及相关授权版本。
- 回滚只恢复 Manifest 声明/绑定配置，不回滚用户撤权、Grant 撤销、Role 停用、审计事件或已完成的业务操作。
- 如果新版本已经引入新 Permission 或新资源标识，回滚不得自动授予旧 Permission，也不得抹除新版本期间发生的授权治理记录。
- 若旧版本已不再被当前 PEP/应用版本支持，或回滚会恢复已知不安全的属性来源/绑定，则禁止回滚，必须发布修复版本。

#### 3.4.7 最小验收矩阵

| 场景 | 预期结果 |
|---|---|
| 只修改展示名称 | 新版本记录；不改变 Permission/Grant |
| 新增独立 Action | 新 Permission 待治理；任何角色均不自动获得 |
| 修改 ownerSubjectId 的可信来源或可变性 | 拒绝普通发布；要求专项安全评审，违反 Creator/Owner 不变量时直接拒绝 |
| 将 createdOrganizationId 绑定为当前 ORGANIZATION 范围 | Zod/Manifest 语义校验拒绝 |
| 修改 currentOrganizationId 的类型或可信来源 | 授权语义变更，要求影响分析、PEP 兼容证明和审核 |
| 删除仍被 RolePermission/Policy/Binding 引用的 Action | 拒绝发布 |
| 新版本已生效但 PEP 仍支持旧版本 | PEP 对受保护请求 fail closed，直到完成兼容升级 |
| 回滚旧 Manifest | 生成新的发布事件和版本；不恢复已撤销授权或已删除主体状态 |
| 同一标识被重新用于不同资源/动作 | 永久拒绝 |


### 3.5 Resource Manifest 注册、审核与发布生命周期

本节定义 Resource Manifest 的唯一治理生命周期。它与 3.4 的版本兼容规则配合：3.4 规定“变更内容如何判断和安全发布”，本节规定“提交物由谁推进到什么状态”。首期采用提交快照、审核记录和不可变发布快照三层概念，不引入通用工作流引擎。

#### 3.5.1 三类对象及状态

**A. ManifestSubmission：一次不可变的提交快照**

每次提交都创建新的 ManifestSubmission，至少记录：

- submissionId、appId、submissionRevision。
- 提交者的 SSO service identity、提交时间。
- manifestSchemaVersion、applicationRelease。
- 规范化内容摘要，以及供审核的完整提交内容或不可变内容引用。
- validationStatus、验证器版本、验证结果摘要。
- submissionStatus、当前审核决定引用。
- 可选的 publishedManifestVersionId，仅在该提交成功发布后填写。

提交快照一经创建不可原地编辑。修改内容必须产生新的 submissionRevision 和新的提交快照。应用本地尚未提交的草稿属于应用自己的源码管理，不作为 SSO 生命周期状态。

提交状态采用最小集合：

| submissionStatus | 含义 | 后续允许动作 |
|---|---|---|
| VALIDATION_FAILED | SSO 契约、命名空间、引用或安全静态检查未通过；尚未进入人工审核 | 应用修正后创建新修订并重新提交 |
| PENDING_REVIEW | 自动校验通过，等待 SSO 资源审核 | 审核通过、拒绝；应用可在审核决定前撤回 |
| APPROVED | 已有权审核员批准，尚未成功发布 | 执行发布；发布失败可安全重试 |
| REJECTED | 审核员拒绝，记录原因和审核决定 | 应用修改后创建新修订 |
| WITHDRAWN | 应用在审核决定前主动撤回 | 创建新修订后重新提交 |

validationStatus 与 submissionStatus 不重复建模：校验失败是提交结果；只有校验通过的提交才进入 PENDING_REVIEW。审核通过不等于已经生效，APPROVED 也不允许直接参与 PDP 决策。

**B. ManifestReview：审核决定记录**

审核决定应记录在独立、追加式的审核记录中，至少包含：

- reviewId、submissionId、审核人 Subject ID。
- 决定：APPROVE 或 REJECT。
- 审核理由、审核时间。
- 本次审核对应的 contentHash、变更分类和影响分析报告摘要。
- 适用的专项安全检查/PEP 兼容证明引用（授权语义变更时必需）。

审核记录不可覆盖。若批准后、发布前发现问题，不得修改原审核结论来掩盖历史；应通过追加的撤销批准事件记录原因，再要求应用提交新修订。首期不需要额外的通用审批状态机。

**C. PublishedManifestVersion：不可变的已发布快照**

发布成功时生成新的 PublishedManifestVersion，保存完整规范化 Manifest、publishedManifestVersion、contentHash、Schema 版本、来源 submission、审核记录、发布者和生效时间。

已发布版本只使用以下生命周期标记：

| publishedVersionStatus | 含义 |
|---|---|
| ACTIVE | 当前应用正在使用的已发布版本；同一应用同一环境最多一个 |
| SUPERSEDED | 曾经生效，但已被后续版本替代；永久保留供审计、比较和受控回滚 |

历史版本不做物理删除，也不因被替代而失去审计价值。当前版本由 SSO 中该应用/环境的 publishedManifestVersion 指针确定；指针切换和旧版本转为 SUPERSEDED 必须在同一 SSO 数据库事务中完成。

#### 3.5.2 状态转移

主流程如下：

1. 应用通过已登记的 service identity 提交完整 Manifest 快照。
2. SSO 校验提交身份、应用状态、Schema、命名空间、资源/动作引用、属性可信来源、Binding、标识唯一性和修订号。
3. 校验失败：保存 VALIDATION_FAILED 结果和错误摘要，不进入人工审核；应用修正后提交新修订。
4. 校验通过：提交进入 PENDING_REVIEW，生成结构化 diff、变更分类和所需影响分析。
5. 有权限的 SSO 资源审核员作出 APPROVE 或 REJECT。拒绝必须记录理由；批准后进入 APPROVED。
6. 发布服务再次检查批准记录、contentHash、引用完整性、当前 Manifest 版本、PEP 兼容证明和必要迁移条件。
7. 全部满足后，在一个 SSO 数据库事务内创建 PublishedManifestVersion、切换当前版本指针、将旧版本标记为 SUPERSEDED、推进 ResourceManifestVersion 并写入 Outbox 与永久审计事件。
8. 发布事务失败则整体回滚，当前 ACTIVE 版本保持不变；原提交仍为 APPROVED，可在修复发布故障后幂等重试。
9. 发布成功后，提交记录关联新发布版本；PDP 只读取当前 ACTIVE 的发布快照。

审核前撤回只允许将 PENDING_REVIEW 转为 WITHDRAWN。已批准提交不能通过普通撤回抹去批准历史；需要停止已批准但尚未发布的候选版本时，记录明确的批准撤销事件。已发布版本不能被“撤回”或原地改写；需要紧急停止时使用资源/动作停用，或发布新的安全修订。

#### 3.5.3 资源和动作自身的生命周期

Manifest 提交版本的生命周期与单个 ResourceDefinition / ResourceAction 的可用状态分开管理。资源/动作状态首期只定义：

- ACTIVE：可被新授权策略、RolePermission 和 Grant 引用；实际访问仍须 PDP/PEP 决策。
- DEPRECATED：已宣布废弃并进入迁移窗口。禁止新增授权引用；既有引用按已审核的迁移计划和明确截止时间处理。是否继续服务既有授权必须在废弃记录中明确，不得默认扩大权限。
- DISABLED：立即停止新的授权决策和执行；PDP 对其返回 DENY。保留标识、定义、历史引用和审计记录，不物理删除。

废弃记录应关联原 resource/action key、替代标识（如有）、原因、公告时间、迁移截止时间和迁移说明。迁移截止后，未完成迁移的旧资源/动作必须转为 DISABLED，而不是静默映射到替代项。

ResourceDefinition 或 ResourceAction 的停用/废弃必须通过新的、审核发布的 Manifest 变更表达；紧急安全停用可以由具备专门权限的 SSO 管理员直接执行即时控制面操作，记录理由、影响范围、操作者和永久审计，再补充后续 Manifest 修订。紧急停用不得删除历史授权关系。

#### 3.5.4 操作权限边界

| 操作主体 | 允许操作 | 明确禁止 |
|---|---|---|
| 应用 service identity | 提交本应用的新 Manifest 修订；在审核决定前撤回本应用提交；查询本应用提交/发布状态 | 审核、批准、发布、修改已发布快照、操作其他应用、创建 Role/RolePermission/AuthorizationGrant/RoleAssignment |
| SSO 资源审核员 | 查看提交、校验结果、diff、影响分析；批准或拒绝其有权管理范围内的提交 | 通过审核直接授予业务权限；绕过校验或缺失的迁移/兼容证明 |
| SSO Manifest 发布服务 | 对已批准且再次校验通过的提交执行原子发布 | 发布未经批准、摘要不一致或引用失效的提交 |
| SSO 资源治理管理员 | 对资源/动作执行受控废弃、停用、紧急停用和恢复；管理迁移记录 | 物理删除已发布标识或改写历史版本；借资源治理隐式授予权限 |

应用提交凭证只能代表应用身份，不能代表 SSO 管理员。资源审核/发布权限由 SSO 自身的管理权限目录控制，并按应用范围授权。首期由一名具备相应权限的管理员完成审核/治理操作即可，不要求第二名管理员审批；用户权限变更申请中的“申请人不得自批”规则不扩展为 Manifest 双人审批要求。

#### 3.5.5 审核门槛

所有提交均必须通过自动校验。人工审核强度按 3.4 的变更分类执行：

- 展示性变更：允许简化审核，但仍需有审核决定、版本记录和审计。
- 兼容性扩展：由 SSO 资源审核员确认新资源/动作独立、引用完整，且没有自动扩大任何角色或授权。
- 授权语义变更：必须有影响分析、迁移计划、PEP/SDK 兼容证明和专项安全检查；缺一项不得批准。
- 涉及 Owner 不可变规则、可信属性来源降级、Tenant 隔离削弱、跨应用标识混用或默认拒绝被破坏的变更：直接拒绝，不得通过普通管理员配置豁免。

审核不是对应用业务数据真实性的替代验证。SSO 不连接子应用数据库；应用必须通过已审核的属性/关系契约，在运行时由自己的 PEP 提供可信事实。

#### 3.5.6 失败恢复与安全不变量

- 自动校验失败不会生成可发布版本，也不会影响当前 ACTIVE Manifest。
- 审核拒绝、撤回或批准撤销不改变当前 ACTIVE Manifest。
- 发布事务失败时当前指针和旧版本状态保持原样，不允许出现“新版本已 ACTIVE 但指针未切换”的部分状态。
- 发布成功后 Outbox 通知可重复投递；接收方按事件 ID 幂等处理。通知失败不能回滚已提交的 SSO 发布事务，也不能替代运行时版本向量校验。
- 子应用部署未兼容新 Manifest 时，PEP 必须 fail closed；发布前应先完成向后兼容部署或证明运行版本兼容。
- DEPRECATED / DISABLED 不删除 RolePermission、AuthorizationGrant、Policy、AuditEvent、ResourceInstance 历史记录；不能通过停用资源来改写既有授权历史。
- Manifest 发布、回滚、资源停用均不得自动创建、扩大、转移或恢复 AuthorizationGrant/RolePermission。
- 任何新请求只使用当前 ACTIVE 的 publishedManifestVersion；历史版本只用于审计、比较和经过重新校验的回滚发布。

#### 3.5.7 最小验收矩阵

| 场景 | 预期结果 |
|---|---|
| 未登记应用提交 Manifest | 拒绝；不创建可审核提交 |
| 应用提交未知字段、重复 key 或非法属性来源 | VALIDATION_FAILED；当前 ACTIVE 版本不变 |
| 自动校验通过 | 进入 PENDING_REVIEW，生成 diff/影响分析 |
| 应用在审核决定前撤回 | WITHDRAWN；不可发布 |
| 审核员拒绝 | REJECTED，保存理由；修订后必须创建新提交 |
| 审核员批准但尚未发布 | APPROVED，PDP 仍继续使用旧 ACTIVE 版本 |
| contentHash 在审核后与批准摘要不一致 | 发布拒绝，要求重新提交/审核 |
| 发布事务中途失败 | 事务回滚，旧 ACTIVE 版本和指针不变 |
| 新版本发布成功 | 新版本 ACTIVE，旧版本 SUPERSEDED，版本指针与授权版本同事务推进 |
| 应用凭证尝试批准或发布 | 拒绝并审计安全事件 |
| 新增 ResourceAction | 新 Permission 不自动进入任何 RolePermission/Grant |
| 资源/动作进入 DEPRECATED | 阻止新增授权引用；按迁移计划处理既有引用 |
| 资源/动作进入 DISABLED | 新 PDP 决策拒绝；历史关系保留 |
| 紧急停用后尝试继续使用旧 Manifest | 对被停用资源/动作返回 DENY；其他未受影响资源不被无差别停用 |
| 发布新 Manifest 后应用 PEP 仍不兼容 | 对不兼容请求 fail closed，不回退旧授权缓存 |


### 3.6 Resource Manifest ER 模型与数据库完整性约束（概念设计）

本节将 3.1—3.5 的契约和生命周期映射为 SSO PostgreSQL 概念模型。它是 Drizzle schema 实施前的数据库设计，不代表相关表、迁移或 API 已经创建。

设计原则：

- 一份提交快照、一份审核记录、一份不可变发布快照；不引入通用工作流引擎。
- Manifest 的完整规范化 JSON 快照是发布内容的权威载体；关系表是同一事务生成的查询投影，不能独立修改或与快照产生第二套事实。
- ResourceDefinition / ResourceAction 的稳定身份与每个发布版本中的定义快照分离。版本更新不会创建新的资源身份；标识停用后永不复用。
- SSO 只保存应用声明和授权治理元数据，不保存或读取子应用业务资源的实际数据。

#### 3.6.1 核心实体关系

概念关系如下（基数以一个应用、一个部署环境为范围）：

```text
Application
  └── 1:N ManifestSubmission
          └── 1:N ManifestReview
          └── 0:1..N PublishedManifestVersion
                         ├── 1:N PublishedResourceDefinition
                         │       ├── 1:N PublishedResourceAction
                         │       ├── 1:N PublishedAttributeDefinition
                         │       └── 1:N PublishedResourceBinding
                         └── canonicalManifest (immutable JSON)

Application + environment
  └── 1:1 ApplicationManifestChannel
          └── currentPublishedManifestVersionId
                 └── PublishedManifestVersion

Application
  └── 1:N ResourceDefinitionIdentity
          └── 1:N ResourceActionIdentity
                  └── 1:1 Permission identity
```

说明：

- ManifestSubmission 是应用一次提交的不可变内容快照；其状态字段可按状态机推进，但提交内容、contentHash、Schema 版本和 applicationRelease 不可修改。
- ManifestReview 是追加式审核决定。一个提交可以有多条审核事件，例如批准后追加撤销批准事件；不能覆盖原审核结论。
- PublishedManifestVersion 是成功发布的不可变版本。发布失败不创建半成品可见版本。
- ApplicationManifestChannel 是某个应用/环境的当前发布指针。PDP 只读取该指针指向的发布版本。
- ResourceDefinitionIdentity、ResourceActionIdentity 和 Permission 是跨发布版本稳定的身份登记；Published* 子表保存该版本的具体定义、属性、绑定和状态。
- 同一份已批准提交可按发布策略分别发布到不同环境；每个环境有独立发布版本号和当前指针。若首期只部署单一环境，仍保留 environmentKey 维度，不需要实现复杂的多环境晋级流水线。

#### 3.6.2 建议的最小表集合

| 表 | 关键字段 | 作用 |
|---|---|---|
| ManifestSubmission | submissionId、applicationId、submissionRevision、manifestSchemaVersion、applicationRelease、canonicalManifest、contentHash、validationStatus、validationReport、submissionStatus、submittedBy、submittedAt | 保存不可变提交内容及当前流程状态 |
| ManifestReview | reviewId、applicationId、submissionId、reviewerSubjectId、decision、reason、contentHash、impactReportHash、supersedesReviewId、createdAt | 追加式保存审核/撤销批准决定 |
| PublishedManifestVersion | publishedManifestVersionId、applicationId、environmentKey、versionNumber、sourceSubmissionId、manifestSchemaVersion、applicationRelease、canonicalManifest、contentHash、publishedBy、publishedAt | 不可变发布快照 |
| ApplicationManifestChannel | applicationId、environmentKey、currentPublishedManifestVersionId、nextVersionNumber、updatedAt | 保存当前版本指针和该环境的单调版本序号 |
| ResourceDefinitionIdentity | resourceDefinitionId、applicationId、resourceKey、createdAt、retiredAt | 跨版本稳定的资源身份与永不复用登记 |
| ResourceActionIdentity | resourceActionId、applicationId、resourceDefinitionId、actionKey、createdAt、retiredAt | 跨版本稳定的动作身份 |
| Permission | permissionId、applicationId、resourceDefinitionId、resourceActionId、permissionKey、createdAt、retiredAt | 由同一资源定义和动作形成的稳定授权单元 |
| PublishedResourceDefinition | publishedManifestVersionId、applicationId、resourceDefinitionId、definitionType、displayName、sensitivity、lifecycleStatus、definitionSnapshot | 某发布版本中的资源定义投影 |
| PublishedResourceAction | publishedManifestVersionId、applicationId、resourceDefinitionId、resourceActionId、permissionId、riskLevel、auditRequirement、lifecycleStatus、actionSnapshot | 某发布版本中的动作和权限映射投影 |
| PublishedAttributeDefinition | publishedManifestVersionId、applicationId、resourceDefinitionId、attributeKey、type、source、assignment、mutability、writePolicy、required、usableIn、definitionSnapshot | 某发布版本中的可信属性定义 |
| PublishedResourceBinding | publishedManifestVersionId、applicationId、resourceDefinitionId、resourceActionId、bindingKind、bindingKey、bindingSnapshot | 页面、组件、字段、API 与统一动作的绑定 |

上述是逻辑表集合。首期可以将 PublishedAttributeDefinition 和 PublishedResourceBinding 作为 PublishedManifestVersion 的 JSONB 子结构保存，不必为了完全规范化而拆表；但 ResourceDefinition、Action、Permission 的稳定身份及发布版本索引必须可由关系约束验证。若采用 JSONB 子结构，PDP 仍必须读取已校验的规范化快照，不能绕过 Schema 校验。

validationReport、impactReport 和 actionSnapshot 可使用受限 JSONB 保存机器可读结果；审核理由、决定、contentHash、操作者和时间等审计关键字段必须独立列存储，不能只藏在 JSONB 中。

#### 3.6.3 唯一键与逻辑引用

至少建立以下约束：

1. ManifestSubmission：UNIQUE(applicationId, submissionRevision)；并建立 (submissionId, applicationId) 复合唯一键，供下游应用层复合引用校验引用。
2. ManifestReview：以 (submissionId, applicationId) 应用层复合引用校验指向同一 application 的提交；supersedesReviewId 只能指向同一 submission 的更早审核事件。审核事件只 INSERT，不 UPDATE/DELETE。
3. PublishedManifestVersion：UNIQUE(applicationId, environmentKey, versionNumber)、UNIQUE(applicationId, environmentKey, publishedManifestVersionId) 和 UNIQUE(publishedManifestVersionId, applicationId)；UNIQUE(applicationId, environmentKey, sourceSubmissionId)，防止同一提交在同一环境重复发布；应用层复合引用校验保证来源提交属于同一 application。
4. ApplicationManifestChannel：主键为 (applicationId, environmentKey)；当前版本使用应用层复合引用校验 (applicationId, environmentKey, currentPublishedManifestVersionId) 指向同一应用、同一环境的发布版本，禁止指针跨应用或跨环境。
5. ResourceDefinitionIdentity：UNIQUE(applicationId, resourceKey)；该记录即使 retired 也保留，禁止相同 key 在同一应用内重新登记。
6. ResourceActionIdentity：UNIQUE(applicationId, resourceDefinitionId, actionKey)；应用层复合引用校验保证 ResourceDefinition 属于相同 application。
7. Permission：UNIQUE(applicationId, resourceDefinitionId, resourceActionId) 和 UNIQUE(applicationId, permissionKey)；应用层复合引用校验保证 Action 属于同一 ResourceDefinition 和 Application。Permission 不由另一个独立资源类型体系定义。
8. 所有 Published* 投影表都必须同时引用 PublishedManifestVersion 和对应稳定身份表，并以 (publishedManifestVersionId, applicationId, resourceDefinitionId) 等复合键保证应用与版本一致。
9. PublishedResourceAction 必须引用同版本、同应用、同 ResourceDefinition 的 PublishedResourceDefinition，并引用相同身份下的 ResourceActionIdentity 和 Permission。
10. PublishedResourceBinding 引用同版本有效的 ResourceDefinition/Action；UI/API binding 的 actionKey 必须能解析到该发布版本中同一资源定义下的 Action。

禁止仅使用单列 resourceDefinitionId 或 resourceActionId 作为跨表关联而省略 applicationId/versionId 的一致性校验。Prisma 若不能直接表达某项复合引用约束，应在应用服务层实现目标存在性、同应用/同版本归属和状态校验，并在同一数据库事务中配合唯一约束、行锁或条件更新；不得创建数据库 FOREIGN KEY 或依赖触发器模拟外键。数据库级 UNIQUE 与非外键性质的 CHECK 仍可使用。

#### 3.6.4 版本指针与不可变性

- ApplicationManifestChannel.currentPublishedManifestVersionId 是 ACTIVE 的唯一权威判据；不再在 PublishedManifestVersion 重复存储一个可独立修改的 ACTIVE 状态字段。当前指针指向的版本即 ACTIVE，其他成功发布的历史版本即 SUPERSEDED。这样避免状态字段和指针双写不一致。
- nextVersionNumber 由发布事务锁定对应 Channel 行后分配并递增，避免并发发布产生重复版本号；不能由应用提交方指定。
- 发布事务必须验证提交状态为 APPROVED、审核决定仍有效、contentHash 一致、应用/环境状态有效、所有引用完整，并验证目标应用版本兼容要求。
- 同一事务中插入 PublishedManifestVersion 和投影行、更新 Channel 指针/序号、推进 ResourceManifestVersion、更新 Submission 发布关联、写入 Outbox 与永久 AuditEvent。
- 指针更新使用旧指针或版本号作为条件执行 compare-and-swap；并发发布若发现目标版本已变化，必须重新计算 diff/影响分析并重新审核，不允许覆盖新版本。
- 已发布快照及投影行禁止 UPDATE/DELETE。应用数据库角色没有发布表写权限；发布服务仅通过受控事务写入。必要时由数据库触发器拒绝已发布快照修改，并以独立 migration/运维权限管理触发器。
- canonicalManifest 的规范化算法和 Schema 版本必须可追溯；contentHash 对规范化后的确定性字节计算。JSONB 读取后重新序列化不能被当作原始 hash 输入，避免键排序、数值格式或 Unicode 规范化差异。

#### 3.6.5 稳定身份与版本快照的职责边界

ResourceDefinitionIdentity / ResourceActionIdentity 只回答“这是哪个永不复用的资源/动作标识”；PublishedResourceDefinition / PublishedResourceAction 回答“该标识在某个已发布版本中的定义和状态”。

- Manifest 新增 resource/action：在发布事务中登记新身份，并写入对应发布版本投影。
- Manifest 后续修改展示名或兼容字段：复用原身份，生成新的发布版本投影。
- resourceKey/actionKey 重命名：创建新的身份 key，并通过 3.4 的显式 deprecation mapping 关联旧身份；不得 UPDATE 原 key。
- 资源/动作废弃或停用：在新发布版本中记录 DEPRECATED/DISABLED；稳定身份登记保留 tombstone，旧版本内容不变。
- 删除 Manifest 中的条目不能物理删除身份、Permission、RolePermission、Grant、Policy 或审计引用；若条目仍被引用，发布前按 3.4 规则执行影响分析，无法证明安全则拒绝。
- Permission 是 ResourceDefinition + ResourceAction 的稳定授权单元。新 Action 发布只登记 Permission，不自动创建 RolePermission 或 AuthorizationGrant。

#### 3.6.6 提交、审核与发布的事务边界

**提交事务：**

1. 校验应用 service identity 和 applicationId 绑定。
2. 分配单调 submissionRevision（或以应用修订号为输入并检查唯一性）。
3. 保存规范化提交快照、contentHash、Schema 版本和验证结果。
4. 校验失败则状态为 VALIDATION_FAILED；通过则状态为 PENDING_REVIEW。
5. 写入提交审计事件和 Outbox。重复提交使用 idempotency key 或唯一修订约束幂等处理。

**审核事务：**

1. 校验操作者拥有对应应用范围的 Manifest review 权限及必要 step-up。
2. 锁定提交行，确认仍为 PENDING_REVIEW，确认审核 contentHash 与提交快照一致。
3. 写入不可变 ManifestReview 和审核审计事件。
4. 同事务推进 submissionStatus 为 APPROVED 或 REJECTED。
5. 若批准已撤销或提交已撤回，不允许后续发布。

**发布事务：**

1. 锁定 ApplicationManifestChannel 行。
2. 重新校验 APPROVED 状态、有效审核决定、hash、引用、兼容证明及目标环境。
3. 分配版本号，写入不可变发布快照和关系投影。
4. 切换当前指针、推进 ResourceManifestVersion、更新提交关联。
5. 写入 Outbox 与 AuditEvent 后提交。
6. 任一步骤失败全部回滚；发布接口按 submissionId + environmentKey 幂等，重试不得产生第二个版本或重复审计业务结果。

上述事务只覆盖 SSO 数据库。子应用部署、数据库迁移和业务数据转换仍是独立部署步骤；必须通过兼容窗口、PEP 支持版本和 fail-closed 校验协作，不宣称跨库原子发布。

#### 3.6.7 访问控制与数据库角色

- 应用 service identity 仅可调用本应用 Manifest 提交、撤回和状态查询 API；不能直接 INSERT/UPDATE 发布快照、审核记录或当前指针。
- 审核员通过 SSO 管理 API 写入 ManifestReview；应用凭证不得伪装为审核员。
- 发布服务是唯一能够推进 ApplicationManifestChannel 的业务服务。
- PDP 运行身份对当前发布快照拥有只读权限；不应从待审核 Submission 读取授权定义。
- 普通 SSO API 角色不能 UPDATE/DELETE 已发布快照和审核历史。
- 数据库管理员/迁移身份属于受控运维边界，其操作仍须纳入永久审计；不能把应用运行账号授予 DDL 或绕过不可变约束的权限。

#### 3.6.8 最小验收矩阵

| 场景 | 数据库/服务端预期 |
|---|---|
| 同一应用重复提交相同修订号 | 唯一约束拒绝或按幂等键返回原提交，不产生第二份快照 |
| 应用修改已提交 Manifest 内容 | 无更新接口；必须新建 submissionRevision |
| 审核记录被 UPDATE/DELETE | 数据库权限/触发器拒绝，追加新事件保留历史 |
| 同一应用重复 resourceKey/actionKey | 身份表唯一约束拒绝，即使旧身份已 retired |
| Action 指向其他应用或其他 ResourceDefinition | 应用层复合引用校验拒绝 |
| Permission 关联其他 ResourceDefinition 的 Action | 应用层复合引用校验拒绝 |
| Published 投影引用其他应用/版本身份 | 应用层复合引用校验拒绝 |
| 当前版本指针指向其他应用/环境 | 应用层复合引用校验拒绝 |
| 两个发布请求并发分配同一环境版本号 | Channel 行锁/唯一约束保证只产生一个顺序 |
| 发布中途失败 | 事务回滚；旧指针保持不变，无部分 ACTIVE 版本 |
| 同一提交在同一环境重复发布 | 幂等返回已发布版本，不创建新版本 |
| 审核后 contentHash 变化 | 发布拒绝，要求新提交与重新审核 |
| 已发布快照或投影被应用运行账号修改 | 数据库权限/不可变保护拒绝 |
| 新 Action 发布 | 创建稳定 Permission 身份，但不自动创建 RolePermission/Grant |
| 旧资源标识废弃后再次提交同 key | 身份唯一约束拒绝，必须使用新 key |
| PDP 读取待审核提交 | 权限边界拒绝；只能读取当前 Channel 指针所指发布版本 |


## 4. Calendar 第一版资源目录建议

下面是供首轮 Manifest 评审的候选清单，不是已授权清单。

| Resource Key | 候选动作 | 说明 |
|---|---|---|
| `calendar.settings` | read、update | 当前主体自己的日历设置；update 还需字段白名单 |
| `calendar.festival.personal` | list、read、create、update、delete | 仅本人 PERSONAL 记录；必须 ownerSubjectId = subjectId |
| `calendar.festival.public` | list、read | 全站可见数据；写入权限另行按管理职责授予 |
| `calendar.festival.catalog` | list、read、create、update、toggle、delete | 中国节日库管理 |
| `calendar.statutory_rule` | list、read、import、activate、deactivate、delete、export | 法定节假日规则版本 |
| `calendar.annual_schedule` | list、read、import、activate、deactivate、delete、export | 年度放假调休安排 |
| `calendar.overview` | overview.read | SSO Dashboard 中的日历概览，独立于完整 Calendar 访问权 |

动作必须细分到可独立授予和审计的程度。例：PATCH 不能自动意味着 update + activate + deactivate；若一个 HTTP endpoint 接受多种业务命令，应按实际命令选择不同 action，或拆分 endpoint。

个人节日查询应在 Calendar 数据访问层强制 subject scope；PDP 允许操作也不能取代 SQL where 条件。管理员跨用户管理需要显式资源动作和相应对象范围策略。

## 5. 页面、组件、字段与 API 的一致映射

### 5.1 页面与导航

- 页面 route 映射到页面级 read/list action。
- 导航只根据授权视图决定是否展示；隐藏导航不代表页面路由安全。
- 页面 Server Component 加载数据前必须执行服务端 PEP。
- 深链访问同样执行页面授权，不依赖用户是否从导航进入。

### 5.2 组件和按钮

- 组件交互动作映射到相同 resource/action。
- 浏览器权限视图可返回 canRead/canCreate/canUpdate 等展示布尔值，但不能作为 API 凭证。
- 对于需要 step-up 的动作，前端可提示重新认证；后端仍要验证 SSO step-up 状态与有效期。

### 5.3 字段级控制

字段级授权优先通过动作的 obligations/field policy 表达，而不是为每个普通字段建立独立 Role。

例：`calendar.settings.update` 可附带允许更新的字段集合；服务端 schema 只接受当前策略允许字段。读取接口可按字段分类执行脱敏或裁剪。客户端传入的字段列表不能扩大授权。

### 5.4 API 与 Server Actions

每个 Route Handler/Server Action 必须声明一个或多个受保护 binding，并在服务端独立调用 PEP。PEP 至少验证：

- 已认证 subject、有效 SSO 会话/应用会话和应用 audience。
- 应用状态 ACTIVE，Manifest 版本已批准且与运行版本兼容。
- resource/action 已注册且当前未弃用。
- RoleAssignment 在正确 scope 内有效。
- ABAC/关系条件满足。
- 所需 step-up 仍有效。
- 决策未过期，且撤权版本仍是最新。

缺少 binding 的受保护 endpoint 应由 CI 静态检查阻止合并；公开健康检查等例外需显式声明为 public，并禁止返回敏感数据。

## 6. PDP / PEP 授权协议

### 6.1 决策请求

建议 contracts 定义：

```ts
type AuthorizationRequest = {
  requestId: string;
  subject: {
    subjectId: string;
    sessionId: string;
    deviceId?: string;
    authTime: string;
    assuranceLevel: string;
  };
  applicationId: string;
  manifestVersion: number;
  resource: {
    key: string;
    action: string;
    resourceId?: string;
    attributes?: Record<string, unknown>;
  };
  environment: {
    requestTime: string;
    ipRisk?: string;
    userAgentClass?: string;
  };
};
```

此请求只能由受认证的服务端 SDK/PEP 发给 SSO。subject、session、device、assurance 等身份声明来自已验证的 SSO 令牌/服务端会话；资源属性来自业务应用服务端读取的数据。浏览器不能直接调用 PDP 并指定 subjectId 来取得授权。

### 6.2 决策响应

```ts
type AuthorizationDecision = {
  decisionId: string;
  outcome: "ALLOW" | "DENY";
  reasonCode: string;
  decidedAt: string;
  expiresAt: string;
  policyVersion: number;
  authorizationVersion: number;
  manifestVersion: number;
  obligations?: {
    stepUp?: { required: true; maxAgeSeconds: number };
    allowedFields?: string[];
    maskedFields?: string[];
    auditLevel?: "NONE" | "STANDARD" | "HIGH";
  };
};
```

客户端不应获得内部策略表达式、角色枚举细节或敏感 reason 文本。外部响应使用稳定、非泄漏 reasonCode；完整决策详情写入受保护审计记录。

### 6.3 可信属性与对象所有权

- subjectId 来自 SSO 签发且经验证的身份上下文。
- resourceId 来自路由参数，但只用于定位；对象属性必须由业务应用 DB 读取。
- ownerSubjectId、tenantId、status、visibility 等关键属性必须由 Calendar 服务端查库得到。
- 对支持 OWNER 的资源，ownerSubjectId 必须表示资源 Creator/唯一 Owner：创建时由服务端从已验证的 subjectId 写入，创建后不可变，不允许指定其他 Owner 或转让。
- Manifest 应明确 ownerSubjectId 的可信来源和不可变语义。维护者、负责人、成员、协作者、审批人等其他身份属于独立业务关系，通过已审核的 RELATION 契约表达，不得覆盖 Owner。
- 若资源使用 SSO 组织范围，createdOrganizationId 表示创建时组织快照，currentOrganizationId 表示资源当前业务组织归属；Owner 调岗、转部门或离开组织不得自动改写 currentOrganizationId。资源组织归属如需变化，应由独立业务/组织治理操作完成。
- PDP 返回 ALLOW 后，Calendar 仍需以相同 subject scope 执行写入，例如 update where id = resourceId AND ownerSubjectId = subjectId。
- 对象不存在与无权访问的外部响应可按隐私策略统一，避免 IDOR 和资源枚举。

### 6.4 撤权和缓存

第一阶段建议受保护写操作及敏感读取实时向 PDP 查询。若后续引入短时缓存，缓存键至少包含 subjectId、sessionId、applicationId、manifestVersion、resource/action、resourceId/属性摘要和 authorizationVersion。

角色分配撤销、账号逻辑删除、Session 撤销、应用停用和 Manifest 紧急撤销必须推进对应版本或失效事件。缓存不能跨 subject、跨 app 或跨对象复用。PDP 不可用时 fail closed；不得用旧 JWT 中的角色继续授权。

## 7. 注册、审核、发布与回滚流程

本节为流程概览；提交快照、状态转移、审核权限、资源/动作停用及失败恢复的规范定义以 **3.5 Resource Manifest 注册、审核与发布生命周期** 为准。

1. 应用维护者在自身仓库提交 Manifest 文件及版本变更。
2. CI 执行 Zod schema、命名空间、重复 key、动作引用、UI/API binding、未登记受保护 endpoint 和兼容性检查。
3. 应用以受认证 service identity 将候选 Manifest 提交 SSO；提交者身份由 SSO 验证，不能信任 YAML 自报。
4. SSO 校验 appId、应用状态、命名空间所有权、版本单调性、字段来源、风险等级和弃用关系。
5. 有权限的资源审核员审批；提交者不能审批自己的高风险变更。审批记录、摘要和审核理由写入 SSO AuditEvent。
6. 审核通过后生成不可变 ManifestVersion，绑定 contentHash、app release 和生效状态。
7. RolePermission 只能引用已批准且 ACTIVE 的 resource/action。新增资源不会自动给任何角色增加权限。
8. 部署时应用声明自己运行的 manifestVersion；与 SSO 当前兼容版本不匹配时拒绝受保护调用。
9. 回滚必须选择之前已批准的 ManifestVersion；不能回滚授权数据库以恢复已撤销的用户权限。
10. 资源弃用前检查所有 RolePermission、Policy、Binding、Dashboard Overview 引用；完成迁移窗口后才可停用。

紧急撤销流程允许 SSO 立即停用存在风险的 resource/action 或应用版本，并记录操作者、原因、影响范围和后续恢复审批。

## 8. Dashboard 概览权限与应用访问权限分离

Calendar 概览资源 `calendar.overview:overview.read` 与 Calendar 完整业务页面/API 权限分开管理：

- 用户可以有权看到某个应用的 Dashboard 概览，但不一定拥有进入完整业务应用的权限（若产品策略允许此模式）。
- 用户拥有应用访问权限，不代表自动获得该应用全部资源动作。
- SSO Dashboard 只读取注册信息、用户授权视图和标准容器元数据；不读取 Calendar 数据库。
- Calendar 自己提供 Web Component 与 Overview API。Overview API 通过 SSO 认证的服务身份/用户委托上下文验证，并按 overview.read 做服务端授权。
- 概览 API 只返回最小摘要数据，不返回完整用户数据或管理数据。
- 组件的 module URL、Custom Element 名称、版本、允许来源、容器规格和 API contract 经过 SSO 审核；Shadow DOM 只隔离 DOM/CSS，不是 JS 安全边界。
- 子应用负责组件 UI、月历数据、用户时区下的今日高亮及其 API；SSO 不添加 appId 专属渲染分支。

## 9. 账号逻辑删除与 Subject 生命周期

账号删除采用逻辑删除，不物理删除主体记录：

- SSO 保留主体记录和原始 subjectId，标记 `deletedAt` / `lifecycleStatus=DELETED`；subjectId 永不复用。
- 删除后禁止新登录、授权码/令牌签发、Session 恢复和新授权决策；现有会话按 SSO 策略撤销。
- 各子应用的 subjectId 引用保持原值，不级联删除、不改写、不匿名化、不转移所有权。
- 历史业务数据和审计关联保持完整；子应用可以通过受控状态快照展示“账号已删除”，但不能因此重写业务行。
- 账号停用、逻辑删除和单应用权限撤销是不同操作，分别建模、分别审计。
- 如支持恢复账号，恢复同一 subjectId；不能创建新 subject 替换历史引用。

## 10. 首期实施顺序

1. **Contracts**：定义 Application/Manifest/Resource/Action/Decision/Audit/Overview Zod schema 与版本兼容测试。
2. **Application Registry**：应用注册、环境、client、回调、服务身份和生命周期管理。
3. **Resource Registry**：Manifest 提交、校验、审核、版本、绑定和弃用管理。
4. **Role Binding Registry**：Role、Permission、RolePermission、RoleAssignment、DelegationPolicy。
5. **PDP**：默认拒绝的 RBAC + ABAC/ownership 决策、授权版本和审计。
6. **PEP SDK**：服务端身份验证、授权请求、对象范围辅助方法、fail-closed 行为；浏览器只消费授权视图。
7. **Calendar 首批接入**：按第 4 节候选清单逐页面、组件、API 接入，补齐跨用户和字段级测试。
8. **Dashboard Overview**：单独注册 overview.read 和组件契约，按既定 Web Components + Shadow DOM 方案接入。

### 第一版验收门槛

- 应用无法自行批准自己的 Manifest 或给自身角色授予权限。
- 未审核/未知 resource/action 默认拒绝。
- Manifest 新增动作不会自动生成 RolePermission。
- 用户没有应用访问权时不能调用其 API 或 Overview API。
- 页面/按钮隐藏后，直接构造 API 请求仍然被服务端拒绝。
- 用户 A 不能通过替换 resourceId/ownerSubjectId 访问用户 B 的个人节日。
- 修改 ownerSubjectId 等关键属性不能通过客户端请求体完成。
- 角色撤销、Session 撤销、账号逻辑删除和应用停用在受保护操作上及时生效。
- PDP 不可用时受保护操作失败关闭。
- 审计包含 actor、app、resource/action、对象、结果、requestId、policyVersion 和 authorizationVersion，不包含秘密凭据。
- 子应用数据库保留逻辑删除用户的原始 subjectId 引用，不产生级联清理。
- Dashboard 仅使用已批准的应用概览注册信息；新增应用不需要修改 SSO Dashboard 业务代码。

## 11. 当前明确不做的事情

- 不在 Manifest 中嵌入任意可执行策略代码。
- 不在第一阶段引入 ABAC DSL 编辑器或通用策略编程语言；先使用受控、版本化的策略类型。
- 不引入 Redis；授权版本和必要状态先使用 PostgreSQL。
- 不在 Calendar 复制用户角色表或自行缓存长期有效的角色授权。
- 不把应用概览权限等同于完整应用访问权限。
- 不因这份设计启用生产 OPAQUE 原型，也不执行 OPAQUE 1.1.0 压力测试。
- 不在此阶段移动目录、修改数据库 schema 或变更生产登录行为。


## 12. 粗细结合的授权治理边界（已确认）

本项目采用**集中治理、分层管理、分布式执行**，而不是“SSO 只管粗粒度、每个业务应用各自维护最终细粒度权限映射”的双重授权体系。

### 12.1 SSO 统一管理的授权事实

SSO 是以下信息的权威写入方和最终决策方：

- Subject、组织/部门成员关系及其状态。
- PLATFORM 与 APPLICATION 命名空间的 Role。
- 应用访问授权、RoleAssignment 及其 scope。
- 已审核 Resource Manifest、ResourceDefinition、ResourceAction、ResourceBinding。
- Permission、RolePermission 和受控 ABAC/ReBAC policy。
- 授权版本、撤权状态、PDP 决策和统一授权审计。

组织/部门是 Subject 的属性或关系，不应简单等同于角色。平台管理员角色不自动继承所有业务应用的管理员权限。应用角色必须处于明确 appId 命名空间，禁止不同应用的同名角色发生隐式权限传播。

### 12.2 业务应用负责的内容

业务应用在自己的代码仓库声明业务资源、动作、属性 schema，以及页面、菜单、组件、按钮、字段、API、Server Action 的执行绑定。SSO 审核并注册这些声明。

业务应用同时是本地业务数据及其关系的权威来源，负责提供由服务端可信加载的 ownerSubjectId、tenantId、status、membership 等事实，并通过统一 SDK/PEP 执行授权决策和数据范围过滤。

业务应用可以提供权限管理 UI，但该 UI 必须调用 SSO 授权 API；不得另建一套与 SSO 不一致的 Role -> Button/API 权限最终映射表。Manifest 声明资源不代表获得权限，新增 action 不自动授予任何角色。

### 12.3 前后端统一资源绑定

同一稳定 resource/action 可以绑定多个执行点，例如：

`calendar.festival.personal:delete`
- 前端：删除按钮和相关菜单动作。
- 页面：对应管理页面的访问要求。
- API：`DELETE /api/festivals/{id}`。
- 服务端：Server Action 或领域服务中的删除操作。

前端授权视图仅用于 UX；服务端页面、Route Handler、Server Action、后台任务和数据访问入口必须独立执行 PEP。后端仍须按 subject/object scope 构造数据库条件，不能以 PDP ALLOW 替代对象级 SQL 约束。

### 12.4 授权模型与拒绝语义

RBAC 表达平台/应用/组织岗位职责；ABAC 表达账号、资源、环境和风险属性条件；ReBAC 表达 owner、member、manager、shared-with 等关系。三者由 SSO PDP 统一决策，业务 PEP 执行。

默认拒绝：未注册资源/动作、Manifest 未批准、RoleAssignment scope 不匹配、属性/关系来源不可信、授权上下文不完整、PDP 不可用或版本过期，均不得放行。撤权不得只依赖 JWT 中的长期角色声明。

### 12.5 数据模型约束

SSO ER 模型必须表达组织/成员关系、角色命名空间、应用 scope、Manifest 版本、资源/动作、binding、Permission、RolePermission、RoleAssignment、受限策略、授权版本和审计关系。业务数据库只保留业务数据、Subject ID 和本地资源关系，不复制 SSO 权威角色/权限表。

验收至少证明：
- 业务应用不能自行授予用户权限或批准自己的 Manifest。
- 新增资源/动作不会自动增加 RolePermission。
- UI 隐藏按钮后，直接请求 API 仍由后端拒绝。
- 同名应用角色不会跨 app 生效。
- 用户对某类资源的 action 权限不自动绕过 owner/tenant/object scope。
- 角色、会话、账号状态或应用撤销后，敏感操作按授权版本/在线 PDP 检查及时拒绝。


## 13. 用户权限目录与授权变更申请（2026-12-22）

### 13.1 用户授权中心

SSO 提供统一的个人授权中心，至少包含：

- **我的角色**：当前有效角色、所属应用、Tenant、组织和 scope。
- **我的权限**：根据当前有效 RoleAssignment、RolePermission、scope、属性/关系约束计算的有效权限。
- **权限目录**：已发布且允许向当前用户公开的角色、资源和 action 说明。
- **我的申请**：GRANT/REVOKE 申请的待审批、已批准、已拒绝、已撤回、已过期状态及处理历史。

目录必须区分“已拥有”“未拥有”“申请中”“已拒绝”“已撤销”。“未拥有”仅表示当前没有有效授权，不代表申请人满足授予条件。公开目录不能暴露内部策略表达式、敏感属性 schema、风险阈值或管理端专用资源。

### 13.2 授权申请语义

- 用户可对目录中允许申请的角色/权限发起 GRANT 请求，也可对自己当前拥有且允许自助申请撤销的授权发起 REVOKE 请求。
- 申请记录不构成权限，不改变 PDP 决策，不创建/删除 RoleAssignment。
- 所有用户发起的授权和撤权申请均须管理员审批；申请人不得审批自己的申请。
- 批准后由 SSO 授权服务执行 RoleAssignment 变更；审批与变更应具备幂等性、版本检查和事务一致性。
- 拒绝、撤回、过期及批准后的执行结果都保留历史和永久审计。
- 管理员可直接调整授权，但只能在自身可委派的 app/Tenant/scope 范围内；管理员单人执行并记录永久审计，高风险操作按配置要求 step-up/理由/确认，不启用第二管理员审批。

### 13.3 管理员开户授权

管理员开户默认不授予任何业务应用权限；管理员可在开户流程中便捷选择明确的 RoleAssignment。每项分配必须校验委派权限、Tenant 和 scope，不允许通过开户流程绕过审批或默认拒绝原则。创建用户和授予角色分别审计。

### 13.4 注册和凭据迁移

个人注册由 SSO 全局开关控制；后端必须强制检查开关。审核开关开启时，邮箱验证后的申请进入 PENDING_REVIEW，批准后才启用；拒绝后通知申请人。管理员开户采用短时一次性传统临时密码，仅用于首次认证并强制 OPAQUE 升级，绝不作为 OPAQUE 降级通道。


## 操作风险策略与授权申请（全局 SSO 治理补充，2026-12-22）

- 每个可执行资源动作使用稳定 operation/resource-action key，并在 SSO 风险策略目录中登记风险等级。
- 用户个人授权中心可对目录中允许申请的角色/权限发起 GRANT 或 REVOKE 请求；请求仅形成 AuthorizationChangeRequest，不直接修改 RoleAssignment。
- 所有用户授权/撤权申请由一名具备相应 Tenant、Application、scope 审批权限的管理员审批；申请人不得自批。审批通过后由 SSO Authorization Service 重新校验并执行 RoleAssignment 变更。
- 管理员直接创建、调整或撤销 RoleAssignment 时，由一名具备委派权限的管理员执行，不要求第二名管理员审批；所有操作均写入永久 AuditEvent。
- 风险等级（LOW/MEDIUM/HIGH/CRITICAL）与审批人数分离。管理员可配置风险级别、step-up/MFA、理由、二次确认、冷却、通知和审计细节；管理员直接操作不启用双人审批。
- 风险策略与 OperationRiskBinding 由 SSO 集中管理，子应用只能声明资源动作及必要属性，不得自行降低风险级别、绕过审批或修改最终授权策略。
- 风险策略变更必须版本化并审计；平台安全底线（默认拒绝、Tenant 隔离、服务端 PEP、永久审计、秘密不入日志）不可由普通策略配置关闭。
- 注册政策和风险策略均为 SSO 全局标准，不提供 Tenant 级注册策略或风险策略覆盖。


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


## 14. SSO 管理员审计查询资源（只读）

- SSO 提供 Audit Explorer，使用统一 Resource Manifest 注册管理端资源：`sso.audit.events`。
- 动作至少包括 `list`、`read`、`export`；查询/详情读取与导出分别授权。管理员身份本身不自动授予全局审计可见权。
- Tenant-scoped audit role 只能查询其授权 Tenant；PLATFORM 审计角色须显式授予跨租户读取权限。服务端 PDP/PEP 必须强制 tenant/scope 过滤。
- Audit Explorer 仅允许读取、筛选和查看，不提供修改、删除、覆盖或补写历史事件的 API。导出属于单独的只读数据输出动作，必须独立授权、限量并审计。
- 每次查询、详情读取和导出都追加 AuditEvent，记录查询者、Session、scope、过滤条件摘要、时间范围、结果数和导出摘要。访问日志不可修改，写入通过统一 PEP/审计管线与本地 Transactional Outbox 完成。
- 查询接口使用 SELECT-only 数据库身份；普通管理 API 身份没有 AuditEvent UPDATE/DELETE/TRUNCATE 权限。

## Subject 级 Permission DENY Override 与 Tenant 加入流程（已确认，2026-12-22）

### 单项 Permission 撤销

- SSO 增加 SubjectPermissionOverride，首期只允许显式 DENY，不允许 Subject 级 ALLOW。
- Override 绑定 Subject、Application、Permission 和 typed scope；非 PLATFORM scope 必须绑定有效 TenantMembership。租户成员关系、应用开放范围和资源 scope 均由服务端复核。
- 用户申请撤销单项 Permission 时提交 REVOKE_PERMISSION AuthorizationChangeRequest；申请本身不改变 PDP 决策。由一名有权管理员审批，申请人不得自批。
- 审批通过后由 SSO Authorization Service 创建 DENY Override、推进 AuthorizationVersion 并追加永久 AuditEvent。不得删除共享 RolePermission，也不得撤销同一 RoleAssignment 的其他权限。
- PDP 中有效 DENY Override 优先于 RBAC、ABAC、ReBAC 的任何 ALLOW；其他授权来源不能覆盖显式 DENY。Override 到期/撤销只移除该拒绝，不自动授予权限。
- 所有页面、按钮、API 和 Server Action 继续使用统一 Permission key；前端展示只是体验，后端 PEP 每次请求都必须由 SSO PDP 作出决策。

### Tenant 选择

- 自助注册时，SSO 提供 ACTIVE Tenant 清单供申请人勾选，可选择一个或多个；后端提交时重新验证 Tenant 状态和清单成员资格，不信任客户端 tenantId。
- 管理员开户时，管理员从同一 Tenant 清单选择一个或多个 Tenant，由 SSO 在开户流程创建 TenantMembership。
- 不引入租户级注册开关或注册审核策略；是否开放个人注册、是否要求管理员审核仍由全局配置决定。
- TenantMembership 仅代表租户成员关系，不自动授予任何应用、Role 或 Permission；应用访问仍需 ApplicationTenant 与显式 RoleAssignment/授权决策。


## 全局数据库约束：禁止物理外键（2026-12-22，最高优先级）

本节是 SSO、Calendar 及所有未来子应用数据库的全局强制约束；与本文其他章节中任何“外键”“复合外键”“typed FK”“级联删除”或数据库引用约束的旧表述冲突时，以本节为准。

### 1. 禁止范围

- 所有数据库均不得创建或依赖物理外键约束（Foreign Key Constraint）。
- 禁止在 Prisma Schema、SQL migration、手写 DDL 或数据库管理脚本中声明 `FOREIGN KEY`、`REFERENCES`、`ON DELETE CASCADE`、`ON DELETE SET NULL` 等物理外键及其级联行为。
- Prisma Schema 仅允许标量 ID 表达逻辑引用；禁止声明任何 `@relation` 或 model-to-model relation navigation fields；`relationMode = "prisma"` 明确禁止。即使没有物理 FK，Drizzle database client 仍可能模拟部分参照动作，因此不能用 ORM relation 模拟替代显式领域服务校验。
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

### 4. ER、Prisma 与迁移表达规则

- ER 图中的连线、基数、组合键及“引用”仅描述逻辑关系，不代表数据库物理外键。
- 文档中旧有的“复合外键”“typed FK”“外键保证”等表述，统一解释为应用层复合引用校验；实施文档、Prisma Schema 和 SQL migration 必须写出对应的服务层校验、事务边界及并发保护。
- Prisma 模型只保留普通 ID 标量字段，不保留 `@relation` 或反向关系导航字段。ER 关系仅描述逻辑引用，由所属应用服务在同一事务中校验目标存在、状态、归属和版本。
- 每个逻辑引用都应在设计中标注：引用方、目标方、所属权威服务、存在性/状态校验位置、作用域一致性规则、事务/并发策略及目标停用/删除行为。
- 验收必须检查生成 migration 和数据库目录，确认没有物理外键；同时用集成测试覆盖目标不存在、目标状态失效、跨作用域引用、并发目标状态变化和历史引用保留。

