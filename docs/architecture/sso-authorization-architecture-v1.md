# SSO Authorization Architecture v1.0

> 状态：架构规范草案（Draft）
>
> 本文收敛已确认的 SSO 身份、资源、授权、数据范围、PDP/PEP、版本一致性、执行栅栏与审计原则。本文是设计基线，不代表 Prisma Schema、API、SDK 或运行时代码已经实施。
>
> **P0 决策（已确认）：** 采用语义 A，以 SSO 的 `COMMIT_GRANTED` 作为敏感操作的授权线性化点。`COMMIT_GRANTED` 与 `REVOKE_COMMITTED` 必须在 SSO 同一协调序列中串行仲裁：提交许可先赢则该操作允许随后完成；撤权先赢则禁止新的提交许可，并取消尚未取得许可的在途操作。该语义不等同于以子应用数据库实际 commit 时间为准，也不承诺跨数据库原子提交。设计必须优先采用满足安全不变量的最简单、可维护方案。详见第 10.2 节。

## 1. 目标与架构原则

SSO 是平台身份、资源定义、授权治理、PDP 和统一审计的控制中心。业务应用保留业务数据及业务关系事实，并通过 PEP 在本地执行访问控制。

采用：

- 集中治理、分层管理、分布式执行。
- RBAC + ABAC + ReBAC。
- 默认拒绝（fail closed）。
- SSO 管理资源定义、动作、Permission、Role、AuthorizationGrant、策略和授权版本。
- 子应用管理业务资源实例的真实状态、业务属性和应用内部关系。
- SSO 与每个业务应用使用物理隔离的 PostgreSQL 实例；不跨库查询、不共享数据库账号、不使用跨应用外键。
- 跨库通过受认证 API、版本校验、Transactional Outbox 和执行协调协议协作；不宣称跨库原子提交。
- 所有授权由服务端 PDP 决策，业务应用服务端 PEP 强制执行；浏览器、JWT 中的角色声明和 Web Component 均不是授权权威。
- 授权记录、审批、撤权、资源注册、PDP 决策及敏感操作均纳入永久审计。

### 1.1 首期范围

首期包括：

- 多 Tenant 成员关系和统一全局注册政策。
- USER / TENANT 两类授权对象。
- PLATFORM / APPLICATION 等明确授权 scope；Tenant 是授权对象和成员归属，不是 Role/Permission scope 类型。
- Resource Manifest 及版本化审核发布。
- ResourceDefinition、ResourceAction、Permission、ResourceBinding。
- 精确资源实例登记及 RESOURCE_SET。
- AuthorizationGrant、AuthorizationChangeRequest、Role/RolePermission、显式 DENY Override。
- RBAC、受限 ABAC/ReBAC 和数据范围 DSL。
- PDP/PEP 标准接口、版本向量及 fail-closed。
- 敏感操作 Authorization Execution Fence。
- 永久审计及跨应用 Outbox/Receipt。

首期不包括任意 SQL/JavaScript 策略、角色嵌套、角色继承、跨应用组合角色、跨库直接访问、任意执行代码策略、iframe/Module Federation/Worker 等额外 Renderer。

## 2. 核心领域边界

### 2.1 SSO 权威管理

SSO 是以下平台事实的权威管理方：

- Subject 身份、账号状态、TenantMembership、平台 Organization/Department。
- Application 注册、服务身份、应用生命周期和 ApplicationTenant。
- 已审核 Resource Manifest、ResourceDefinition、ResourceAction、ResourceBinding、AttributeBinding、RelationContract。
- Permission、Role、RolePermission、AuthorizationSubject、AuthorizationGrant。
- AuthorizationChangeRequest、ApprovalDecision、SubjectPermissionOverride。
- AuthorizationPolicy、OperationRiskPolicy、PDP 决策、授权版本和 Execution Fence。
- 平台 AuditEvent、跨应用审计接收回执。

### 2.2 子应用权威管理

每个业务应用是以下事实的权威来源：

- 本应用业务数据库中的资源实例真实存在与否、生命周期和业务状态。
- 资源的业务字段、所有者、项目组成员、业务负责人、共享关系等应用内事实。
- 应用内部关系的创建、变更和状态。
- PEP 将 SSO 返回的结构化范围约束转换为本地 Prisma/SQL 查询条件。
- API、Server Action、后台任务和数据写入的最终执行与本地事务。

SSO 不连接子应用数据库，不直接查询或修改业务表，也不将应用上报的业务属性无条件视为可信事实。

### 2.3 两边共同遵守的边界

- SSO 管理“谁可以对什么类型的资源执行什么操作，以及适用哪些范围策略”。
- 子应用管理“这个业务对象是否真实存在、当前状态是什么、应用内关系是否成立”。
- SSO 的 ALLOW 不代表子应用可以跳过本地对象状态、关系和 Tenant 约束。
- 子应用不能自行创建已生效角色、授予权限、修改 SSO 策略或批准自己的 Manifest。
- Resource Manifest 中新增资源或 Action 不会自动产生 RolePermission 或 AuthorizationGrant。

## 3. 统一资源模型

### 3.1 单一 Resource Type 命名空间

**ResourceDefinition 中的 resourceType 是唯一资源类型标识。** 资源实例登记中的 resourceType 必须引用同一个已审核 ResourceDefinition，不得另建一套实例资源类型注册表。

资源层级：

```text
Application
  └── ResourceDefinition (resourceType)
        ├── ResourceAction (action)
        │     └── Permission (permissionKey)
        ├── ResourceBinding (page / component / API / Server Action)
        ├── AttributeBinding
        ├── RelationContract
        └── ResourceInstance
              └── externalResourceId
```

概念示例：

- Application：`project-management`
- ResourceDefinition：`PROJECT`
- ResourceAction：`read`、`create`、`update`、`delete`
- Permission：`project.read`、`project.update` 等
- ResourceInstance：`project_001`、`project_002`

其中：

- ResourceDefinition 定义“资源是什么”。
- ResourceAction 定义“可以对该资源执行什么动作”。
- Permission 是经过 SSO 注册的标准化授权单元，引用一个 ResourceDefinition + Action。
- ResourceInstance 是子应用中的具体业务对象在 SSO 资源登记目录中的对应记录。
- AuthorizationGrant 表达授权对象获得的 Role 或 Permission，以及对应的 scope/data-scope。

### 3.2 Resource Manifest

每个应用提交版本化 Resource Manifest。Manifest 至少声明：

- applicationKey / applicationId。
- `manifestSchemaVersion`、`submissionRevision`、`publishedManifestVersion`、`contentHash` 与 PEP 兼容范围；三种版本标识含义不同，具体兼容/变更/审核/发布/回滚规则以 `docs/architecture/sso-resource-manifest-rbac.md` 第 3.4 节为准。
- ResourceDefinition：resourceType、displayName、描述、敏感级别。
- ResourceAction：action、permissionKey、动作说明和风险 operationKey。
- ResourceBinding：UI route/page/component、API route/method、Server Action/后台任务绑定。
- AttributeDefinition / AttributeBinding：属性类型、权威来源（source）、赋值方式（assignment）、可变性（mutability）、写入策略（writePolicy）及可用于哪些约束；必须遵循 `docs/architecture/sso-resource-manifest-rbac.md` 第 3.1.1–3.1.2 节定义的 Zod Contract 语义。
- RelationContract：关系名称、主体/对象类型、关系语义、ACTIVE 状态语义及查询契约。
- supportsResourceSet：该 ResourceDefinition 是否允许登记具体实例并用于精确资源集合授权。

Manifest 是应用的声明/提案，不是权限授予。生产生效必须经 SSO 校验、审核、版本化发布。应用运行时不得自行批准或直接发布生效 Manifest。

### 3.3 资源定义与动作的统一约束

- `resourceType` 在同一 applicationId 下唯一、稳定。
- `permissionKey` 全局命名空间唯一，必须引用同一应用下已审核的 ResourceDefinition 和 ResourceAction。
- ResourceAction 必须属于且只属于一个 ResourceDefinition。
- RolePermission 只能引用已发布且 ACTIVE 的 Permission。
- ResourceBinding 必须引用已发布的 resource/action；CI 应检查受保护页面/API/Server Action 是否有绑定。
- ResourceDefinition 停用、Action 弃用或 Manifest 版本变更，必须检查 RolePermission、AuthorizationGrant、Policy、Binding、ResourceInstance 和 Overview 引用。
- 新增 Action 不自动授予任何角色；修改 Manifest 不得静默改变已有授权语义。
- Manifest 版本保留不可变历史；回滚只能选择曾经审核发布的版本，不能回滚已经发生的用户撤权事实。

## 4. ResourceInstance 登记与 RESOURCE_SET

### 4.1 登记范围

采用完整资源登记方案 A，但只登记**需要支持精确资源级授权**的资源实例。

不要求把应用内全部业务数据登记到 SSO。大量明细记录、仅由 Tenant/Owner/Organization/Relation 控制的对象不需要逐条登记。是否支持 ResourceInstance 登记由 ResourceDefinition 的 `supportsResourceSet` 明确声明。

### 4.2 登记流程

1. 子应用在自己的数据库中创建业务资源，并生成稳定、不可复用的 externalResourceId。
2. 子应用服务端通过已登记的 ServiceIdentity 调用 SSO 资源登记 API；浏览器不得直接登记资源。
3. SSO 验证调用方应用身份、应用状态、ResourceDefinition 状态、Manifest 版本、登记能力和资源 ID 格式。
4. SSO 对重复登记执行幂等处理；相同资源 ID 的重复请求不能生成第二条实例记录。
5. SSO 保存 ResourceInstance 登记元数据及来源应用、登记时间、最后同步时间和状态。
6. 管理员在 SSO 授权界面查询已登记实例，选择授权对象、Permission/Role 和理由。
7. SSO Authorization Service 校验管理员授权管理范围、ResourceDefinition、实例状态和 Permission 适用性后创建 AuthorizationGrant 及范围关联。
8. 子应用 PEP 在访问时仍须验证本地业务对象存在、状态有效且业务关系成立。

建议接口（概念契约，具体 URL 可在 API 设计阶段固定）：

- `registerResourceInstance`：登记或幂等更新资源实例元数据。
- `updateResourceInstanceStatus`：同步 ACTIVE / DISABLED / DELETED 状态。
- `searchResourceInstances`：供 SSO 管理端按应用、资源类型、名称/ID 和状态分页查询。
- `getResourceInstanceRegistration`：读取登记元数据与状态。

登记请求示意：

```json
{
  "applicationKey": "project-management",
  "manifestVersion": 3,
  "resourceType": "PROJECT",
  "externalResourceId": "project_001",
  "displayName": "项目 A"
}
```

调用方身份来自服务端凭据，不接受请求体自报 applicationKey 作为身份依据。租户、Owner、组织、成员等业务属性不能因为出现在登记请求中就自动成为可信授权事实；其权威来源和验证契约必须在 Manifest 中分别声明。

### 4.3 ResourceInstance 数据模型

建议 SSO 侧登记表：

**ResourceInstance**

- id：SSO 内部不可变主键。
- applicationId。
- resourceDefinitionId。
- externalResourceId：子应用内稳定 ID。
- displayName：仅用于管理界面检索和展示，不作为授权事实。
- status：ACTIVE / DISABLED / DELETED。
- registeredAt、updatedAt、lastVerifiedAt。
- sourceManifestVersion。
- sourceEventId / registrationRequestId：幂等追踪信息。

约束：

- UNIQUE(resourceDefinitionId, externalResourceId)。
- resourceDefinitionId 必须属于同一个 applicationId。
- ResourceDefinition 不支持 ResourceSet 时禁止登记或授权实例集合。
- ResourceInstance 的外部 ID 不允许复用；删除后保留墓碑/历史记录。
- SSO 内部 id 与 externalResourceId 均不得被重新分配给另一业务对象。

### 4.4 生命周期同步

子应用资源创建、停用、删除、恢复时，通过本地事务 Outbox 向 SSO 同步状态。SSO 按来源应用和 sourceEventId 幂等消费。

- 重复事件且 payloadHash 相同：返回原处理结果。
- 相同 sourceEventId 但 payloadHash 不同：拒绝并告警。
- Outbox 事件用于加速 SSO 登记状态更新，不代替子应用本地访问时的对象状态检查。
- SSO 登记状态不是业务数据库实时状态的绝对证明；子应用本地对象不存在、已删除或不可访问时必须拒绝。
- 资源登记同步失败不得导致子应用误认为 SSO 已完成登记；需要重试、死信和可观测告警。

### 4.5 RESOURCE_SET 的授权语义

RESOURCE_SET 是数据范围约束，不是 Permission，也不授予 Action。

- Permission 决定可以执行什么操作。
- RESOURCE_SET 决定该 Permission 适用于哪些已登记的具体资源实例。
- 没有 Permission，即使 RESOURCE_SET 包含资源 ID，也不能执行操作。
- 有 Permission 但没有匹配的范围约束，不能推导为允许访问所有实例。
- ResourceSet 只能引用同一 Application、同一 ResourceDefinition 下 ACTIVE 的已登记 ResourceInstance。
- 管理员不能把未经登记、已停用或属于其他应用/资源类型的 ID 加入集合。
- ResourceSet 中的 ID 是静态有限集合；新建资源不会自动进入已有集合。
- 资源被停用/删除后，子应用立即按本地事实拒绝访问；SSO 同步状态后，PDP 也不再把该实例作为有效集合成员。

建议将 ResourceSet 成员关系规范化存储，而不是只把无限增长的 ID 数组塞入 JSON：

- AuthorizationGrantScope：授权范围配置及 DSL 元数据。
- AuthorizationGrantScopeResource：grant/scope 与 ResourceInstance 的关联。
- 使用应用层复合引用校验或等价约束，保证资源实例与 grant 的 applicationId/resourceDefinitionId 一致。
- 查询接口仍可向 PEP 返回规范化的外部资源 ID 集合或受限集合表达式。

## 5. 授权对象、Grant 与角色模型

### 5.1 AuthorizationSubject

统一抽象授权授予对象：

- USER：具体 Subject。
- TENANT：具体 Tenant。

Tenant 是成员归属和授权对象，不是 Role/Permission scope 类型。Tenant 授予的角色/权限由 ACTIVE TenantMembership 动态继承，不为每个成员复制 Grant。

### 5.2 AuthorizationGrant

USER/TENANT、ROLE/PERMISSION 四种组合统一使用 AuthorizationGrant：

- granteeType / granteeId。
- grantType（ROLE / PERMISSION）。
- grantTargetId（Role 或 Permission）。
- applicationId。
- status、source、scopeConfig。
- grantedBy、approvedBy、reason。
- effectiveAt、expiresAt、revokedAt。
- authorizationVersion / policy snapshot references。

来源至少区分 ADMIN_DIRECT、USER_REQUEST、ADMIN_REQUEST 等。

同一用户可从个人直接授权、多个 Tenant 授权和多个角色获得相同 Permission。不同来源独立保存、独立撤销。Tenant Membership 非 ACTIVE 时，停止继承该 Tenant 的授权，不删除原授权来源。

### 5.3 角色治理

- PLATFORM 角色只包含 SSO 平台权限。
- 业务角色属于单一 Application。
- 首期不支持跨应用组合角色、角色嵌套或角色继承。
- RolePermission 必须同应用；平台角色只引用平台 Permission。
- 应用可以提交角色模板提案，但不能自行创建已生效 Role 或执行 RoleAssignment。
- 停用角色不删除历史 Grant、审批和审计；停用后按统一策略停止授权生效。

### 5.4 AuthorizationChangeRequest 与审批

- 用户申请 GRANT/REVOKE Role/Permission 只创建 AuthorizationChangeRequest，不立即改变授权。
- 每项用户授权/撤权申请由一名有权管理员审批，申请人不得自批。
- 审批通过后由唯一 Authorization Service 重新校验 Subject、TenantMembership、ApplicationTenant、Manifest/Permission/Role 版本、管理员审批范围和风险策略，再执行 Grant 变更。
- 管理员直接授权由一名有权管理员执行，不伪造用户申请、不要求第二审批人；必须填写理由并永久审计。
- 审批决定、Grant 变更、授权版本推进和 SSO AuditEvent 应在同一个 SSO DB 事务内完成。
- 重复审批、并发审批、过期申请和重放必须幂等且可审计。

### 5.5 SubjectPermissionOverride

首期仅支持显式 DENY：

- 绑定 Subject、Application、Permission 和 typed scope。
- 有效 DENY 优先于任何 ALLOW。
- 不修改共享 RolePermission，不撤销其他授权来源。
- 到期或撤销 DENY 只移除拒绝，不自动产生 ALLOW。
- DENY 的创建/撤销推进相应授权版本并永久审计。

## 6. 数据范围 DSL、六种标准范围类型与来源合并

本节定义首期唯一的数据范围约束模型。六种范围类型不是六套独立授权机制，而是同一套版本化 DSL 的标准约束类型。SSO 统一治理其语义、登记契约和授权配置；业务应用维护本地业务事实；PEP 将经验证的约束落实为本地数据库查询和写入条件。

### 6.1 统一安全语义

必须区分：

- Permission：主体是否有权对某种 ResourceDefinition 执行某个 ResourceAction。
- Data Scope：该 Permission 可以作用于哪些资源实例。
- Resource/Business Guard：资源是否真实存在、状态是否允许、Tenant 隔离和业务不变量是否满足。
- Operation Authorization：某次具体敏感操作是否满足完整授权、风险义务和执行栅栏要求。

数据范围不能创建 Permission，也不能代替对象级授权。没有有效 Permission 时，即使范围为 ALL，也不得访问资源。

**默认拒绝规则：**

1. 没有有效 Permission，拒绝。
2. 没有显式、有效且可解释的数据范围配置，不得推导为 ALL，拒绝受范围控制的数据访问。
3. 空集合表示零条资源，不表示不限制范围。
4. 未登记的 ResourceDefinition、属性映射、RelationContract、范围类型或 DSL 版本均拒绝。
5. 约束无法验证、数据来源不可信、版本不一致或 PDP/PEP 依赖不可用时，拒绝本次访问。
6. PEP 只能收紧 SSO 返回的范围，不得删除约束、扩大集合或改变组合语义。

### 6.2 统一 DSL 结构

首期统一使用受限 JSON 声明式结构。单条约束的概念结构如下：

\`\`\`ts
type DataScopeConstraint = {
  schemaVersion: number;
  constraintId: string;
  type:
    | "ALL"
    | "TENANT_SET"
    | "OWNER"
    | "ORGANIZATION"
    | "RESOURCE_SET"
    | "RELATION";
  resourceDefinitionKey: string;
  authority: "PLATFORM_MANAGED" | "APPLICATION_MANAGED";
  bindingKey?: string;
  value?: Record<string, unknown>;
};
\`\`\`

字段约束：

- \`schemaVersion\`：该约束结构版本；不兼容版本必须拒绝，不能猜测兼容。
- \`constraintId\`：稳定标识，用于策略引用、审计、差异比较和故障追踪。
- \`type\`：只能取本节登记的六种标准类型。
- \`resourceDefinitionKey\`：必须引用当前 applicationKey 下已审核发布的唯一 ResourceDefinition。
- \`authority\`：由 SSO 根据已审核 Manifest 和约束契约确定，应用和客户端不能在运行时自行指定。
- \`bindingKey\`：引用已审核的 AttributeBinding 或 RelationContract；不适用时省略。
- \`value\`：按类型使用严格 schema 校验的参数；不得包含 SQL、脚本、模板或任意表达式。

一个授权来源的范围配置使用固定结构：

\`\`\`ts
type DataScopeExpression = {
  schemaVersion: number;
  operator: "AND";
  constraints: DataScopeConstraint[];
};
\`\`\`

同一来源内部首期只允许顶层 AND。多个有效 ALLOW 来源由授权服务在来源之间执行 OR。不得允许应用自行提交任意深度嵌套的 AND/OR 树。PDP 的响应还必须绑定 applicationKey、permissionKey、resourceDefinitionKey、decisionId 和版本向量；这些上下文不是约束 value 的自由字段。

\`constraints\` 不得为空。若业务确实需要不施加额外数据范围限制，必须由有权管理员显式配置 ALL，而不是用空数组表达。

### 6.3 六种标准范围类型

#### 6.3.1 ALL — 当前授权边界内的全部资源

**语义：** 对当前 Permission 和 ResourceDefinition，不增加额外的数据范围收窄条件。

ALL 不是平台超级管理员权限，也不是跨应用、跨资源类型或跨 Tenant 的通行证。它始终受以下强制边界约束：

- 当前 applicationKey 和 ResourceDefinition。
- 当前有效 Permission、AuthorizationGrant、Policy 和显式 DENY。
- 当前会话的可信 Tenant 上下文及应用开放范围。
- 资源实例存在、状态有效和业务不变量。
- 数据库 RLS（如已启用）及其他不可由 Data Scope 取消的安全边界。

对于 Tenant-bound 资源，ALL 默认只在当前已验证的活动 Tenant 操作上下文内生效；需要跨 Tenant 访问时，必须由独立、明确的授权和 TENANT_SET 等范围表达，不能通过 ALL 隐式跨越 Tenant。非 Tenant-bound 资源须在 ResourceDefinition/Manifest 中明确声明，不能由 PEP 临时推断。

ALL 必须显式配置并经过 SSO 授权治理。它可以单独作为某个授权来源的范围，也可以与其他约束共同出现；在同一来源内，\`ALL AND OWNER\` 的结果是 OWNER，\`ALL AND TENANT_SET\` 的结果是 TENANT_SET。ALL 不会扩大其他约束。

#### 6.3.2 TENANT_SET — 指定 Tenant 集合

**语义：** 仅允许访问资源 Tenant 归属属于指定、有效 Tenant 集合的资源。

- Tenant ID 必须来自 SSO 管理的 Tenant 目录。
- 每个适用的 ResourceDefinition 必须登记可信 Tenant 属性映射；Tenant-bound 资源不得缺少该映射。
- 授权创建/变更时，SSO 必须验证 Tenant 存在、状态有效、应用已开放给该 Tenant，且操作者有权管理该授权范围。
- Tenant 授予的 Role/Permission 只有在对应 TenantMembership 为 ACTIVE 时才由用户动态继承；Membership 本身不自动产生应用权限。
- 当前活动 Tenant 是服务端会话上下文；TENANT_SET 是授权范围。两者不能互相替代。客户端 tenantId 只能作为切换提示，服务端必须重新验证 ACTIVE Membership 和 ApplicationTenant。
- 普通 Tenant 内操作默认使用当前活动 Tenant；跨 Tenant 查询必须具有明确的跨 Tenant 授权，并由服务端构造经过验证的 Tenant 集合上下文。
- Tenant 停用、Membership 非 ACTIVE、ApplicationTenant 关闭或授权撤销后，相关继承/范围立即按授权版本规则失效。不得依赖旧缓存 ALLOW。
- 空 Tenant 集合表示无资源可访问。

资源的 tenantId 必须由 PEP 从可信业务记录读取或由受审核的数据访问层提供，不能信任请求体、URL 参数或 Web Component 属性。

#### 6.3.3 OWNER — Creator/唯一 Owner 的不可变身份

**语义：** 资源的 Creator 与唯一 Owner 是同一个身份。OWNER 范围只允许访问可信 ownerSubjectId 等于当前认证 Subject ID 的资源。

- 资源创建时，服务端从认证上下文取得 subjectId，同时写入 Creator/Owner 身份；Creator 与 Owner 不允许分别指定。
- ownerSubjectId 是不可变字段，创建后永不变更、永不转让、永不重新指定。不得用邮箱、昵称或客户端提交的 ownerId 代替 Subject ID。
- 每个支持 OWNER 的 ResourceDefinition 必须登记 ownerSubjectId AttributeBinding，并声明其类型、可信来源和适用操作；PEP 必须从子应用可信数据库读取，不得采用浏览器提交的 owner 值。
- 不设置“指定其他 Owner”或“所有权转移”业务操作。其他人员的维护者、负责人、成员、协作者、审批人等身份均属于业务关系，应通过经过审核的 RELATION 契约表达，不改变 Creator/Owner。
- 账号停用或逻辑删除不清除、不改写 ownerSubjectId，也不自动转移资源。账号不可用期间，原 Owner 不能凭 OWNER 范围访问；恢复时使用同一 Subject ID，仍按当前权限重新判定。
- OWNER 与 TENANT_SET、ORGANIZATION、RELATION 等约束同时出现时必须同时满足；OWNER 不得绕过 Tenant 或其他强制边界。

**Owner 组织变化与资源组织归属相互独立：**

- createdOrganizationId（创建时组织归属）是资源创建时的组织快照；若资源定义采用组织归属，该字段应保留创建时的可信组织 ID，不随 Owner 后续调岗、转部门或离开组织而改写。
- currentOrganizationId（当前资源组织归属）是资源自身的业务属性，与 Owner 当前所属组织不是同一个字段。Owner 个人组织关系变化，不自动改变资源的 currentOrganizationId。
- 资源当前组织归属如确有业务需要，可以由独立的资源业务/组织治理操作调整；该操作只改变资源组织属性，不改变 Owner，并按对应应用权限和审计规则执行。首期不额外引入所有权转让或复杂审批工作流。
- 组织仅改名或调整父子层级而组织 ID 不变时，不改写资源保存的组织 ID；ORGANIZATION 范围的匹配结果按 SSO 当前组织树计算。组织合并、撤销等组织治理事件如需调整资源归属，应作为独立业务/组织治理变更处理，不以 Owner 个人调动作为触发条件。
- 因此，OWNER(A) 只匹配 ownerSubjectId = A；ORGANIZATION(R) 则匹配资源自身的 currentOrganizationId（及 SSO 组织树规则）。两者分别判断，不互相推导。

#### 6.3.4 ORGANIZATION — SSO 平台组织范围

**语义：** 仅允许访问归属于指定 SSO Organization/Department 节点及按配置包含的下级节点的资源。

- Tenant、Organization、Department、组织上下级关系及用户平台组织归属由 SSO 统一维护。
- 每个 Organization 必须属于明确 Tenant；组织范围不得越过 Tenant 边界。
- ResourceDefinition 必须登记可信组织属性映射，例如 \`organizationId\`。
- 约束必须显式声明组织 ID 和 \`includeDescendants\`，不得默认包含下级组织。
- 组织 ID 必须存在、有效，且属于该授权允许的 Tenant。
- 组织树调整、组织停用、用户调岗、用户组织归属变化和资源组织归属变化必须触发相应版本推进或缓存失效；后续请求必须使用最新组织事实。
- 首期资源使用单一主组织归属。多组织归属及其 OR/AND 语义不在首期隐式支持。
- 业务应用内的项目组、项目成员、工作小组等不属于 SSO 平台组织树，应通过 RELATION 表达，不能复制进 SSO Organization。

PEP 必须将组织范围转换为数据库查询条件；不得把组织过滤放在全量查询后的内存阶段。

#### 6.3.5 RESOURCE_SET — 指定资源实例集合

**语义：** 仅允许访问明确列出的、属于同一 Application 和 ResourceDefinition 的有限资源实例。

- 只有 Manifest 声明支持精确实例授权且经 SSO 审核的 ResourceDefinition 才能使用 RESOURCE_SET。
- 成员必须引用 SSO 已登记、ACTIVE 的 ResourceInstance；资源 ID 不得跨应用或跨 ResourceDefinition 混用。
- SSO 管理授权集合及成员关系；业务应用维护实例真实存在、业务状态和本地对象事实。
- 集合是静态有限集合，新创建资源不会自动进入既有集合。
- 资源 ID 必须稳定且不可复用；资源删除后保留 SSO 授权历史/墓碑，不得把旧 ID 分配给另一个业务对象。
- 资源被停用或删除后，PEP 立即依据本地事实拒绝；SSO 收到 Outbox 状态事件后同步登记状态。登记状态不能替代本地对象检查。
- 新增、移除、整体替换集合成员均须经统一 Authorization Service 校验、版本推进和审计。
- 集合成员建议规范化存储，不把无界 ID 数组塞入单个 JSON。必须设置统一的集合大小上限；超过上限应改用 TENANT_SET、OWNER、ORGANIZATION 或 RELATION 等动态范围。
- PEP 必须验证资源对象真实存在且属于对应 ResourceDefinition；仅凭 ID 出现在集合中不能放行。
- 空集合表示零条资源。

#### 6.3.6 RELATION — 子应用业务关系范围

**语义：** 仅允许访问满足已审核 RelationContract 所定义的主体—资源关系的资源。

Relation 必须区分定义与事实：

- RelationDefinition/RelationContract：关系标识、主体类型、客体 ResourceDefinition、语义、状态/有效期规则、权威维护方和 PEP 查询契约。由子应用在 Resource Manifest 中声明，SSO 审核、版本化发布；策略只能引用已审核版本。
- Relation Facts：实际项目成员、负责人、参与者、共享关系等事实，由对应子应用数据库维护，不上传、不复制到 SSO。
- Relation Evaluation：由业务应用 PEP 基于本地可信数据库事实执行；SSO 不连接业务数据库，也不代替应用判断项目成员关系。

首期 RelationContract 至少明确：

- 稳定 relationKey 和契约版本。
- subjectType（首期以 USER 为主）。
- objectResourceDefinitionKey。
- 关系语义和适用 Permission/ResourceDefinition。
- 有效状态规则及生效/到期规则。
- 关系事实维护方和本地查询契约标识。
- 关系事实变化所推进的 ApplicationRelationshipVersion。

关系记录不能只判断“存在”；必须按契约验证状态和有效期。关系查询超时、数据库不可用、版本无法确认、契约不兼容或事实无法验证时均拒绝本次访问。

新增或修改 RelationContract 必须走 Manifest 提交、SSO 审核、版本发布和兼容性迁移；应用不得悄悄改变已发布关系的语义。首期不建设通用关系图数据库、独立关系服务或任意对象图执行引擎。

### 6.4 六种类型的权威归属与 Manifest 登记

| 类型 | 授权语义/配置治理 | 事实权威 | PEP 执行 |
|---|---|---|---|
| ALL | SSO | 不依赖业务关系事实；仍依赖强制资源边界 | 应用 PEP |
| TENANT_SET | SSO | SSO Tenant/Membership；应用资源 Tenant 属性 | 应用 PEP |
| OWNER | SSO 审核约束和映射 | 子应用所有权事实 | 应用 PEP |
| ORGANIZATION | SSO | SSO 组织事实；应用资源组织属性 | 应用 PEP |
| RESOURCE_SET | SSO 管理集合 | 子应用资源实例真实状态 | 应用 PEP |
| RELATION | SSO 审核 RelationContract | 子应用关系事实 | 应用 PEP |

Resource Manifest 必须为每个 ResourceDefinition 声明：

- 支持的标准范围类型；未声明即不支持。
- 每种类型所需的 AttributeBinding 或 RelationContract。
- 属性的类型、可信来源、维护方、可用操作和校验方式。
- Tenant-bound / non-Tenant-bound 资源属性及其边界规则。
- 是否支持 RESOURCE_SET 和对应实例登记能力。
- RelationContract 的版本与兼容策略。

应用只能声明“支持什么”和“如何提供可信业务事实”，不能自行决定哪些用户或角色获得授权，也不能自行批准 Manifest。SSO 审核后的 Manifest 是 PDP 和 PEP 共同遵循的唯一资源/属性/关系契约来源。

### 6.5 组合规则与授权来源合并

统一采用以下确定性语义：

1. 每个有效 ALLOW 授权来源独立计算。
2. 单个来源内部所有约束取交集（AND）。
3. 多个有效 ALLOW 来源之间取并集（OR）。
4. 任一适用的有效显式 DENY 优先于全部 ALLOW。
5. 撤销、到期或停用一个来源只影响该来源，不删除其他来源。
6. Tenant Membership 非 ACTIVE 时停止继承该 Tenant 来源。
7. 任何强制安全边界均不能被 ALL 或其他 ALLOW 来源取消。
8. 约束缺失、空集合、属性缺失、关系无法验证或版本不兼容均不得被解释为无限制范围。

概念表达：

\`\`\`text
EffectiveScope =
  (SourceA.Constraint1 AND SourceA.Constraint2)
  OR
  (SourceB.Constraint1 AND SourceB.Constraint2)
  OR
  ...

FinalAccess =
  EffectivePermission
  AND EffectiveScope
  AND MandatorySecurityGuards
  AND NOT ApplicableExplicitDeny
\`\`\`

同一用户从个人直接授权、多个 Tenant 授权和多个角色获得相同 Permission 时，逻辑能力可合并展示，但必须保留每个授权来源及其独立范围。撤销一个来源不能删除其他来源的有效能力。

显式 DENY 必须按其绑定的 Permission、资源定义和 typed scope 判断适用性；不能将一个局部 DENY 错误扩大为全局 DENY，也不能让任何 ALLOW 范围抵消有效 DENY。DENY 的范围事实无法验证时，相关访问应拒绝，而不是忽略该 DENY。

### 6.6 PEP 查询执行要求

PEP 必须将最终范围落实为数据库层条件，并在同一最终查询中完成来源内 AND、来源间 OR 和强制边界合并。

- 列表、分页、搜索、统计、报表、导出、批量读取和批量修改共用同一范围构造器。
- 不允许先执行无范围的全量查询，再在内存中筛选。
- 不允许只保护页面而遗漏 API、Server Action、后台任务或数据写入。
- 不允许把客户端传入的 tenantId、ownerSubjectId、organizationId、resourceId 或 relation 结果直接当作可信授权事实。
- PEP 必须验证 SSO 响应的 applicationKey、permissionKey、resourceDefinitionKey、decisionId、schemaVersion 和版本向量。
- 未识别约束、属性映射缺失、集合不完整或查询条件构造失败时拒绝。
- 数据库查询必须保留强制 Tenant/应用隔离、对象状态和本地业务不变量；RLS 是纵深防御，不替代 PEP。
- 分页总数、聚合、导出文件和实际返回行必须使用相同范围语义，不能出现统计或导出越权。
- 批量操作首期默认整批授权、整批执行；任一对象不满足授权则整批拒绝，不得静默跳过未授权对象后报告全部成功。未来如支持部分成功，必须逐项授权、逐项审计并明确返回部分结果。
- 敏感操作仍必须调用 authorizeOperation 并遵循 Execution Fence；读取列表时得到的范围不能充当后续敏感操作许可。

### 6.7 空值、错误和故障语义

| 情况 | 统一处理 |
|---|---|
| 未配置范围 | DENY |
| constraints 为空 | DENY |
| TENANT_SET / ORGANIZATION / RESOURCE_SET 为空集合 | 零条资源 |
| OWNER 属性缺失或类型错误 | DENY |
| ORGANIZATION 节点不存在/跨 Tenant | DENY |
| ResourceSet 引用未登记、停用或其他资源类型的实例 | DENY |
| RelationContract 未登记或版本不兼容 | DENY |
| 关系事实查询无结果 | DENY |
| 关系查询超时/数据库不可用 | DENY |
| 未知约束类型/未知字段/未知 schemaVersion | DENY |
| PDP 不可用、响应不完整或版本不一致 | INDETERMINATE，PEP 拒绝 |
| 约束转换或最终 SQL 构造失败 | DENY |

不得将 null、空数组、未知字段或解析失败转换为“跳过该条件”。不得在故障时退化成 ALL。

### 6.8 版本、一致性与缓存

SSO 授权版本向量继续使用已确认的 SubjectAuthorizationVersion、TenantAuthorizationVersion、TenantMembershipVersion、RoleVersion、PolicyVersion、ResourceManifestVersion。子应用另行维护 ApplicationRelationshipVersion 和必要的业务资源版本；不得把应用本地版本冒充 SSO 版本。

- TENANT_SET 依赖 Tenant 授权、Membership 和 ApplicationTenant 的最新状态。
- ORGANIZATION 依赖组织树、用户组织归属和资源组织属性的最新事实。
- OWNER 依赖业务所有权事实及对应业务版本。
- RESOURCE_SET 依赖 Grant/范围集合、ResourceInstance 登记状态和本地资源状态。
- RELATION 依赖 RelationContract 版本、ApplicationRelationshipVersion 和本地关系事实。
- ALL 仍依赖 Permission/Grant/Policy/Manifest 版本及所有强制安全边界，不得缓存为跨上下文的永久放行结果。

Outbox 用于传播变更和加速缓存失效，不替代请求时版本校验。任何必要版本无法确认或不匹配时 fail closed。不得复用旧 ALLOW。普通读取与敏感操作仍遵循本架构已确认的授权变更生效和 Execution Fence 语义。

### 6.9 生命周期、治理与审计

范围配置及其引用的契约必须经过统一生命周期治理：

- 创建/提案：管理员或经授权的应用提交。
- 校验：检查 ResourceDefinition、属性映射、Tenant、组织、ResourceInstance、RelationContract 和 schema。
- 审核/发布：由 SSO 有权管理员发布；应用不得自行使其生效。
- 变更：创建新版本或新授权变更，不静默覆盖历史语义。
- 停用/撤销/到期：停止后续授权使用，保留历史记录。
- 兼容性迁移：Manifest/DSL 不兼容变更必须显式迁移或停止受影响策略。
- 审计：记录操作者、理由、对象、变更前后摘要、来源、审批、版本和生效时间；不得记录密钥、Token 或敏感业务数据正文。

范围变更通过唯一 Authorization Service 完成；与 Grant、授权版本和 SSO AuditEvent 的一致性遵循同一 SSO DB 事务规则。跨应用关系/资源事实仍由本地 Outbox 和 SSO Receipt 协作，不宣称跨数据库原子提交。

### 6.10 首期实现边界

首期只实现六种标准类型及上述固定组合语义。明确不实现：

- 任意 SQL、JavaScript、模板或用户可执行策略。
- 任意深层嵌套布尔表达式。
- 通用关系图数据库或独立关系服务。
- 自动将业务应用的项目组/团队同步为 SSO Organization。
- 多所有者 OWNER 的隐式语义。
- 任意跨应用资源集合。
- 通过空范围、缺失约束或错误降级获得 ALL。
- 将 Data Scope 决策缓存为长期授权凭证。

如未来新增范围类型，必须先扩展统一 DSL、Manifest schema、PDP/PEP SDK、版本兼容和审计规范；不得只在单个子应用中增加私有类型并宣称其为平台标准。

## 7. PDP / PEP 统一接口

所有 PDP 接口均为服务端到服务端。浏览器、Web Component 和普通客户端不得持有 PDP 服务凭证。

共享 AuthorizationContext：

- subjectId。
- applicationKey。
- activeTenantId。
- sessionId。
- requestId。
- authenticationContext（认证强度、step-up 状态等）。

身份、应用和当前 Tenant 上下文来自服务端可信会话/服务身份。客户端 tenantId 只能作为切换提示，必须重新验证 ACTIVE TenantMembership 和 ApplicationTenant。

### 7.1 checkPermission

判断当前 Subject 是否拥有指定 Permission。适用于普通功能入口和操作能力判断；不代替对象级资源检查。

### 7.2 evaluateResourceAccess

输入 resourceType、externalResourceId 和子应用从可信数据库加载的属性/关系事实。判断对具体资源是否允许访问。SSO 校验属性来源契约；PEP 不得将浏览器提交的属性冒充可信事实。

### 7.3 authorizeOperation

用于删除、导出、批量修改及 HIGH/CRITICAL 操作。执行完整 Permission、资源范围、风险 obligations、MFA、理由、二次确认、审批和执行栅栏检查。

未完成的 obligation 不得被解释为 ALLOW。

### 7.4 getEffectivePermissions

供 SSO 个人权限页面展示有效权限、Tenant/角色/资源范围和所有授权来源。该结果是展示数据，不得作为业务 API 的授权凭证。

### 7.5 evaluateDataScope

集合型数据范围能力，用于列表、分页、统计、搜索和导出前范围计算。底层复用同一 PDP 决策服务，不另建授权引擎。返回受限 DSL，不返回 SQL/代码。

### 7.6 统一决策响应

建议字段：

- decision：ALLOW / DENY / REQUIRES_MFA / REQUIRES_APPROVAL / INDETERMINATE。
- decisionId、evaluatedAt。
- subjectId、applicationKey、permissionKey。
- versionVector。
- obligations。
- reasonCode。
- dataScope（仅在相应接口需要时）。

错误语义：

- 未注册/未授予/显式 DENY/成员非 ACTIVE：DENY。
- MFA 或审批未完成：REQUIRES_MFA / REQUIRES_APPROVAL。
- PDP 超时、不可用、版本不一致、属性无法验证、Manifest 不兼容：INDETERMINATE，PEP 拒绝。
- 不允许 fail open，不允许用旧缓存 ALLOW 或 JWT 角色回退。

## 8. PEP SDK 与本地数据查询

SSO SDK 的服务端入口负责：

- 子应用服务身份认证。
- AuthorizationContext 绑定与校验。
- PDP 请求/响应 schema 校验。
- 版本向量校验。
- 决策和 obligations 处理。
- Execution Fence 获取、推进与状态查询。
- 统一审计关联和 fail-closed 错误处理。

子应用 PEP 负责：

- 从本地数据库加载资源可信属性和业务关系。
- 验证资源存在、状态、Tenant、Owner 和应用关系。
- 将 SSO DSL 转换为本地 Prisma/SQL 条件。
- 将来源内部 AND、来源之间 OR 组合为单个最终查询。
- 对分页、统计、搜索、导出和写操作使用相同范围约束。
- 不接受浏览器提供的可信属性或最终查询条件。
- 不允许 PEP 放宽 SSO 约束；空范围、未知类型和映射失败均拒绝。

批量操作首期默认整批授权、整批执行；任何目标未授权则整批拒绝，不得静默跳过部分对象并报告成功。未来如支持部分成功，必须显式声明并逐项记录授权与执行结果。

PostgreSQL RLS 可用于稳定 Tenant 隔离等纵深防御，但不替代应用 PEP、对象关系验证和授权版本检查。

## 9. 授权版本与跨数据库一致性

### 9.1 版本向量

至少包含：

- SubjectAuthorizationVersion。
- TenantAuthorizationVersion。
- TenantMembershipVersion。
- RoleVersion。
- PolicyVersion。
- ResourceManifestVersion（指向当前已发布且不可变的 `publishedManifestVersion`；切换发布版本或回滚发布时均推进）。

子应用关系变化维护自己的 ApplicationRelationshipVersion，不冒充 SSO 版本。

授权版本与对应 SSO 授权变更在同一 SSO DB 事务内推进。授权变更提交后，新请求必须基于最新版本，不得复用旧 ALLOW。

### 9.2 Outbox / Receipt

- SSO 授权变更事务同时写入 SSO Outbox。
- Outbox 至少一次投递；消费端幂等。
- 子应用使用本地 Outbox 同步业务资源生命周期和审计事件。
- 接收端保存 sourceApplicationId + sourceEventId 唯一回执及 payloadHash。
- 相同事件 ID、不同 payloadHash 必须拒绝并告警。
- 事件用于加速缓存失效、登记状态同步和审计摄入，不代替 PDP 版本校验。
- 不宣称跨数据库原子事务。

### 9.3 缓存规则

首期不缓存长期 ALLOW。任何后续短时缓存必须绑定完整 Subject、Session、Application、Manifest、Permission、资源/属性摘要和版本向量。PDP 不可用、版本未知或失配时 fail closed。

## 10. Authorization Execution Fence

敏感操作许可短期有效，绑定：

- executionId、decisionId。
- subjectId、applicationKey、operationKey。
- resourceReferences。
- versionVector。
- issuedAt、expiresAt。
- executionStatus。

许可由 SSO 服务端签发，不可由浏览器生成，不可作为长期授权凭证。

建议状态：

- ISSUED：已签发，尚未开始。
- EXECUTING：子应用已登记开始执行。
- COMMIT_PENDING：子应用请求提交协调。
- COMMITTED：子应用已报告业务提交完成。
- CANCEL_REQUESTED：SSO 已请求中止。
- CANCELLED：子应用确认中止。
- EXPIRED：许可过期且未进入有效执行。
- CANCELLATION_PENDING：无法确认安全终止，持续阻止后续敏感操作并告警。

### 10.1 撤权语义（已确认）

- 撤权事务提交后，阻止新的敏感操作许可签发。
- 已取得许可但尚未开始操作的执行必须中止。
- 正在执行但尚未提交的敏感操作原则上中止并回滚。
- 已完成业务提交的不追溯回滚。
- 尚未发布的导出中止并清理临时文件；已发布导出按策略撤销后续下载能力。
- 无法安全中止的执行进入 CANCELLATION_PENDING，阻止后续敏感操作并持续协调/告警。
- 撤权不无限等待所有执行记录清空；未确认终止记录保留并告警。
- 不能只依赖异步通知或普通 HTTP 二次检查作为绝对竞态保证。

### 10.2 COMMIT_GRANTED 与撤权的授权线性化（已确认）

**正式采用语义 A：SSO 的 `COMMIT_GRANTED` 是敏感操作的授权线性化点。** 系统以 SSO 协调序列中的先后顺序确定授权先后，而不是以子应用数据库实际 commit 的墙钟时间确定。

核心规则：

1. `COMMIT_GRANTED` 与 `REVOKE_COMMITTED` 必须由 SSO 在同一权威协调序列中串行仲裁，不能由两个互不协调的异步流程分别宣布成功。
2. 若 `COMMIT_GRANTED` 先完成，该执行在授权顺序上先于后续撤权。即使子应用数据库事务稍后才 commit，也允许该操作完成；后续撤权不追溯取消该执行。
3. 若 `REVOKE_COMMITTED` 先完成，SSO 必须阻止该授权来源产生新的 `COMMIT_GRANTED`。尚未取得 `COMMIT_GRANTED` 的在途敏感操作必须取消并回滚；无法确认终止时进入 `CANCELLATION_PENDING`，阻止后续敏感操作并告警。
4. 撤权不无限等待已经取得 `COMMIT_GRANTED` 的执行，也不追溯回滚已完成的业务提交。
5. 每个敏感执行使用不可由客户端伪造的 `executionId`，在 SSO 与子应用分别持久化必要的执行状态；提交许可、执行启动、结果回报和消息消费均须幂等。
6. 子应用在本地事务中执行并提交自己的业务数据；SSO 不访问子应用数据库，不使用跨数据库外键或跨库原子事务。
7. Outbox/Receipt 用于可靠传递取消、执行结果和审计事件；它们不替代 SSO 对提交许可与撤权的同步仲裁。
8. SSO 协调服务不可用、状态不确定、许可过期或版本不匹配时，未取得有效 `COMMIT_GRANTED` 的敏感操作必须 fail closed。已经取得且可验证的提交许可按上述线性化规则处理。

### 10.3 复杂度与可维护性约束

本协议以满足明确安全边界为目标，不追求跨数据库实际 commit 的严格全序。首期采用最小必要机制：

- 一个 SSO 权威仲裁点和一条可审计的授权协调序列。
- 一个稳定的执行 ID、一份 SSO 执行状态记录，以及子应用必要的本地执行记录。
- 必要的幂等请求、Outbox/Receipt、超时处理和故障恢复。
- 对撤权先赢、提交许可先赢、重复请求、网络超时和服务恢复进行针对性测试。

首期不引入跨数据库 2PC、通用分布式锁平台、复杂租约/心跳体系或多个相互竞争的协调器。只有在明确的安全需求无法由当前协议满足、且有测试和故障模型证明必要时，才评估增加机制。不得把普通 HTTP 二次检查、短期 Token 或异步通知单独描述为消除提交竞态的保证。

## 11. 审计与风险控制

### 11.1 永久审计

SSO AuditEvent 追加式、永久保留。记录：

- actor、actorType、Subject/Application/Service identity。
- session/device、applicationId、Tenant scope。
- operationKey、resourceType、action/permission、resource ID（按隐私策略处理）。
- decision/outcome、reasonCode、policyVersion、versionVector。
- requestId/correlationId、发生时间。
- 脱敏后的变更摘要。

禁止记录密码、OPAQUE 消息/record、恢复码、token、Cookie、密钥和原始请求 body。

### 11.2 审计查询

- SSO 管理后台提供只读 Audit Explorer。
- 查询、详情读取和导出分别授权并分别追加访问审计。
- 查询身份使用 SELECT-only DB 权限；独立 Audit Writer 负责追加访问事件。
- 不提供修改、删除、覆盖或手工补写历史审计的 API。
- 永久保留通过独立 WORM/不可变归档、签名完整性检查点、独立备份和恢复演练强化。
- 哈希链按 stream 分片，包含 streamSequence、previousHash、eventHash；避免单一全局链并发热点。
- 分区表唯一性约束必须包含分区键；eventId 全局幂等通过独立 AuditEventIdentity/Receipt 或等价表保证。

### 11.3 风险操作

风险等级和审批人数分离：

- 管理员直接操作由一名有权管理员执行，不要求第二审批人。
- 用户发起授权/撤权申请由一名有权管理员审批，申请人不得自批。
- HIGH/CRITICAL 可要求 step-up/MFA、理由、二次确认、冷却、通知和增强审计；不自动转化为双人审批。
- 风险策略按稳定 operationKey 版本化；租户级覆盖不作为首期注册/风险政策机制。
- 平台安全底线不可由普通策略配置关闭。

## 12. 失败关闭与安全不变量

以下是不应被实现细节破坏的安全不变量：

1. 未注册、未审核、已停用资源或 Action 默认拒绝。
2. Permission 与 RESOURCE_SET 是两个独立条件；资源集合不授予操作权限。
3. ResourceInstance 登记不证明业务对象当前存在或可访问。
4. SSO 不读取子应用数据库；子应用不读取 SSO 数据库。
5. 浏览器不能提供可信 Subject、TenantMembership、Owner、Organization 或业务关系事实。
6. 前端隐藏页面/按钮不构成安全控制；每个 API、Server Action 和后台任务都执行 PEP。
7. PDP 不可用、超时、版本失配、属性无法验证、约束未知时 fail closed。
8. 不允许旧缓存 ALLOW、JWT 角色回退或本地独立授权映射绕过 SSO。
9. 每个 ALLOW 来源单独可撤销；来源内 AND、来源间 OR；有效 DENY 优先。
10. TenantMembership 非 ACTIVE 时停止该 Tenant 授权继承。
11. 账号逻辑删除保留 Subject ID 和全部个人资料；禁止级联删除、匿名化或改写子应用引用；恢复时使用同一 Subject ID。
12. 审计永久保留，管理员只能查询，不得修改。
13. 跨数据库 Outbox/Receipt 是可靠消息协作，不是原子事务。
14. 敏感操作以 SSO `COMMIT_GRANTED` 为授权线性化点；提交许可先于撤权时允许该操作完成，撤权先于提交许可时必须阻止许可并取消尚未获许可的执行。不得将此语义误述为子应用数据库实际 commit 的严格全序。

## 13. 核心 ER 实体清单（概念级）

下表是领域模型清单，不是最终 Prisma Schema。Resource Manifest 的详细 ER 关系、应用层复合引用校验、唯一约束、发布指针和不可变性要求以同目录《sso-resource-manifest-rbac.md》第 3.6 节为准；ResourceManifestVersion 是授权版本向量中的版本维度，不等同于 Manifest 快照表。

| 领域 | 核心实体 |
|---|---|
| 身份与租户 | Subject、Tenant、TenantMembership、Organization、Department、OrganizationMembership、ApplicationTenant |
| 应用注册 | Application、ServiceIdentity、ApplicationCredential、ApplicationRelease |
| Manifest 治理 | ManifestSubmission、ManifestReview、PublishedManifestVersion、ApplicationManifestChannel、ResourceDefinitionIdentity、ResourceActionIdentity |
| 版本化资源定义 | PublishedResourceDefinition、PublishedResourceAction、PublishedAttributeDefinition、PublishedResourceBinding、Permission、RelationContract |
| 资源实例登记 | ResourceInstance、ResourceInstanceSyncReceipt |
| 角色权限 | Role、RolePermission、AuthorizationSubject、AuthorizationGrant、AuthorizationGrantScope、AuthorizationGrantScopeResource |
| 申请审批 | AuthorizationChangeRequest、ApprovalRequest、ApprovalDecision |
| 显式拒绝 | SubjectPermissionOverride |
| 策略与版本 | AuthorizationPolicy、OperationRiskPolicy、OperationRiskBinding、AuthorizationVersion |
| PDP/执行 | AuthorizationDecision、AuthorizationExecutionFence、ApplicationExecutionReceipt |
| 消息可靠性 | OutboxEvent、AuditIngestionReceipt |
| 审计 | AuditEvent、AuditEventIdentity、AuditArchiveCheckpoint |

关键完整性要求：

- ResourceAction、Permission、ResourceBinding 均引用同一 Application/ResourceDefinition 命名空间。
- ResourceInstance 引用已审核 ResourceDefinition。
- AuthorizationGrant 的 Permission/Role 必须与 applicationId 匹配。
- ResourceSet 成员必须与 grant 的 Application 和 ResourceDefinition 匹配。
- TENANT 授权对象必须存在；成员继承时必须验证 ACTIVE TenantMembership。
- 任何非 PLATFORM 授权必须满足对应 ApplicationTenant、TenantMembership 和资源 scope 约束。
- 授权变更、版本推进和 SSO AuditEvent 在同一 SSO DB 事务中提交。
- 业务数据变更与本地 Outbox 在同一子应用 DB 事务中提交。

## 14. 推荐实施顺序

1. 按已确认的语义 A 实现最小化 `COMMIT_GRANTED` / `REVOKE_COMMITTED` 串行仲裁协议，并先定义执行记录、幂等性、超时和故障恢复验收。
2. 完成 Resource Manifest / ResourceDefinition / Action / Permission 的 Zod contracts。
3. 完成 ResourceInstance 登记 API、幂等、状态同步和管理员检索界面契约。
4. 完成 AuthorizationSubject / AuthorizationGrant / Scope / GrantResource 关系及数据库约束。
5. 完成受限 Data Scope DSL schema、验证器和 AND/OR 合并测试。
6. 完成 PDP 五项能力与统一响应契约。
7. 完成 PEP SDK、可信属性映射和本地查询约束。
8. 完成版本向量、Outbox/Receipt、缓存失效和 fail-closed 验收。
9. 完成 Execution Fence 协调协议、撤权竞态测试和故障恢复测试。
10. 完成永久审计、Audit Explorer 只读权限、归档完整性与恢复演练。
11. Calendar 作为首个业务子应用接入，验证端到端前后端授权。
12. 新子应用通过 Manifest、ResourceInstance（按需）、PDP/PEP 和统一审计契约接入，不修改 SSO Dashboard 的应用专属业务逻辑。

## 15. 验收门槛

- 两个应用不能共享数据库实例、连接凭据或 Prisma Client。
- 子应用不能自行批准 Manifest、创建生效角色或授予用户/Tenant 权限。
- ResourceInstance 登记必须引用同一个已审核 ResourceDefinition。
- 不支持 ResourceSet 的资源类型不能进行实例集合授权。
- ResourceSet 中的资源 ID 必须已登记、属于同一应用和资源类型，且登记状态有效。
- 新增资源实例不会自动进入既有 RESOURCE_SET。
- 资源 ID 不可复用；重复登记幂等。
- Permission 缺失时，即使 ResourceSet 匹配也拒绝。
- Permission 存在但资源范围不匹配时拒绝。
- 子应用对象已删除/不存在时，即使 SSO 仍短暂保留登记或授权，也拒绝。
- 同一来源的范围条件取 AND，不同 ALLOW 来源取 OR，有效 DENY 优先。
- 分页、统计、搜索、导出和写操作执行相同的数据范围条件。
- PDP 超时、版本失配、未知 DSL 或可信属性缺失时拒绝。
- 授权撤销后新敏感许可不再签发；未开始执行的许可被取消。
- 执行中撤权与实际业务 commit 的竞态必须通过选定协议和故障注入测试验证；不能只以正常路径测试通过作为证明。
- 审计查询、详情、导出本身均追加访问审计，历史事件不可由管理 API 修改。
- 文档、schema、API、代码和测试状态分别标注，不把架构草案描述为已经实施。


## 全局数据库约束：禁止物理外键（2026-12-22，最高优先级）

本节是 SSO、Calendar 及所有未来子应用数据库的全局强制约束；与本文其他章节中任何“外键”“复合外键”“typed FK”“级联删除”或数据库引用约束的旧表述冲突时，以本节为准。

### 1. 禁止范围

- 所有数据库均不得创建或依赖物理外键约束（Foreign Key Constraint）。
- 禁止在 Prisma Schema、SQL migration、手写 DDL 或数据库管理脚本中声明 `FOREIGN KEY`、`REFERENCES`、`ON DELETE CASCADE`、`ON DELETE SET NULL` 等物理外键及其级联行为。
- Prisma Schema 仅允许标量 ID 表达逻辑引用；禁止声明任何 `@relation` 或 model-to-model relation navigation fields；`relationMode = "prisma"` 明确禁止。即使没有物理 FK，Prisma Client 仍可能模拟部分参照动作，因此不能用 ORM relation 模拟替代显式领域服务校验。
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



## 16. 全局统一授权审计执行管线与多阶段授权（强制规范）

全平台统一采用 `docs/architecture/unified-authorization-audit-execution.md` 定义的 Authorization & Audit Execution Pipeline 与 Policy-driven Multi-stage Authorization Execution Framework。该规范适用于 SSO、Calendar、所有现有模块和未来模块，跨仓库/技术栈/对话上下文持续有效。

- 子应用通过统一 PEP SDK 和入口 Adapter 接入；不得自行实现 PDP/PEP 或审计 writer。子应用声明 operationKey、资源语义、业务执行器和领域完整性规则。
- 支持 PREPARE、RECHECK、STEP_UP、DUAL_APPROVAL、CONTEXT_RECHECK、TIME_DELAYED_COMMIT、COMMIT、EXECUTE 等可组合阶段。
- 多阶段高风险操作只有最终 `COMMIT_GRANTED` 才能获得一次性执行许可；许可绑定主体、会话/设备、应用、tenant、operationKey、资源摘要、策略/授权/manifest 版本和期限，并受 Authorization Execution Fence 约束。
- PREPARE 不得执行敏感业务变更；必须防止撤权竞态、重放、并发双消费、资源替换、过期使用和跨主体/租户使用。
- 业务 Service 仍负责资源所有权、状态和业务数据完整性，不能由通用 PEP 取代。
- DUAL_APPROVAL 是框架能力，不自动改变已确认的治理规则：管理员直接管理操作仍为单人执行；用户角色/权限申请仍由一名有权管理员审批且申请人不得自批。只有明确批准的 operation policy 才可启用独立双人审批。
- 授权阶段和业务结果由统一审计管线关联记录；SSO 状态变化与审计同库事务，子应用业务变化与本地 Outbox/Receipt 同事务，跨库采用幂等投递与恢复，不宣称分布式原子。
- CI 必须覆盖阶段状态机、最终许可、撤权线性化、step-up、审批主体分离、资源上下文变化、重放/幂等、事务一致性、审计故障和恢复。未通过不得发布。

本文原有的 PDP、PEP、AuthorizationExecutionFence、Outbox/Receipt 和审计模型继续有效；多阶段框架是其统一执行层扩展，不允许绕过既有撤权仲裁协议。
