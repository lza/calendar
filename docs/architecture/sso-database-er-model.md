# SSO 数据库 ER 模型设计

> 状态：概念 ER 设计稿，供数据库评审；不是 Prisma Schema，也不代表数据库迁移已经实施。模型仅覆盖独立 SSO PostgreSQL 集群，不包含 Calendar 或未来业务应用的业务表。

## 1. 设计目标与边界

SSO 数据划分为六个领域：Subject/组织、Authentication、Application Trust、Resource Registry、Authorization、Accounting。

硬约束：

- SSO 与 Calendar、未来每个业务应用使用独立 PostgreSQL server/cluster；不建立跨库外键，不跨库 SQL。
- 子应用仅保存不可变 Subject ID 标量，不复制 SSO 权威角色/权限表，不直接访问 SSO 数据库。
- 账号逻辑删除保留 Subject 行和 Subject ID；不级联删除、不改写、不匿名化任何子应用引用。
- SSO 是授权数据唯一权威写入方和 PDP；业务应用声明资源、提供可信业务属性/关系，并通过 PEP 执行。
- 第一阶段不引入 Redis、独立 ReBAC 数据库、通用策略 DSL 或 KMS/HSM 强制依赖。
- 核心历史实体默认 RESTRICT/NO ACTION；逻辑删除、撤权、停用和撤销通过状态表达，不通过 DELETE。

## 2. 主键、命名空间和生命周期

- Subject 使用不可变 UUID/稳定 opaque ID；迁移时优先保留现有 User.id，永不复用。
- 内部实体使用 UUID 主键；外部稳定标识（appKey、resourceKey、actionKey、roleKey、clientId）与数据库 UUID 分离。
- 时间戳使用 timestamptz，统一 UTC；有效期使用 validFrom/validUntil 半开区间。
- 并发修改的配置实体使用 version/revision 乐观锁。
- Subject 状态：ACTIVE、SUSPENDED、DELETED。DELETED 是逻辑删除标记；如支持恢复，仍恢复同一 Subject ID。
- Application：DRAFT、PENDING_REVIEW、ACTIVE、SUSPENDED、RETIRED。
- Manifest Submission：SUBMITTED、VALIDATED、REJECTED、APPROVED。
- Manifest Version：DRAFT、APPROVED、ACTIVE、SUPERSEDED、REVOKED。
- Role、Permission、Policy、Client、Key 使用各自明确的 ACTIVE、DISABLED、REVOKED 等状态。
- RoleAssignment：ACTIVE、EXPIRED、REVOKED。

## 3. 核心实体关系

以下为概念关系摘要，完整外键和约束见后续各节。

- Subject 1:N SubjectCredential、AuthSession、AuthDevice、RecoveryCase、RoleAssignment、AuditEvent。
- AuthSession 1:N SecureChannel；AuthDevice 1:N SecureChannel。SecureChannel 必须复合约束 session、device、subject 属于同一主体。
- RecoveryCase 1:N RecoveryToken、RecoveryCode、RecoveryRegistrationChallenge；子表必须复合约束 recoveryId 与 subjectId。
- Organization 可形成受控 parent-child 树；Subject 与 Organization 通过 OrganizationMembership 多对多关联。
- Application 1:N ApplicationEnvironment；Environment 1:N OIDCClient、ServiceIdentity。
- OIDCClient 1:N OIDCRedirectURI、ClientCredentialVersion。
- ServiceIdentity 1:N ServiceCredentialVersion。
- Application 1:N ManifestSubmission、ManifestVersion；ManifestVersion 1:N ResourceDefinition/ResourceBinding。
- ResourceDefinition 1:N ResourceAction、AttributeDefinition；ResourceAction 1:N ResourceBinding、Permission。
- Role 与 Permission 通过 RolePermission 多对多关联；Subject 与 Role 通过 RoleAssignment 关联并带 scope。
- AuthorizationPolicy 1:N PolicyVersion；PolicyVersion 通过 PolicyActionBinding 关联 ResourceAction。
- Subject/Application/Role/Scope 授权变更推进 AuthorizationVersion。
- AuditEvent 记录主体、应用、资源动作和授权决策；AuditOutbox 支持可靠投递。

## 4. Subject 与组织领域

### 4.1 Subject

主要字段：
- id：PK，不可变、永不复用。
- emailNormalized：按邮箱验证状态和产品规则建立唯一约束。
- nickname、avatar metadata：账户资料，不作为授权事实。
- lifecycleStatus、deletedAt、deletedBySubjectId、deletionReasonCode。
- createdAt、updatedAt、version。

约束：
- id 不可更新；应用层与数据库权限共同禁止 ID 重写。
- 逻辑删除只更新生命周期状态和必要元数据，不 DELETE Subject。
- 不因删除 Subject 级联删除 Credential、Session、Device、Recovery、AuditEvent；安全状态机单独撤销会话/凭据并保留证据。
- 恢复账号时沿用同一个 id。

### 4.2 Organization 与 OrganizationMembership

Organization 表示平台组织/部门/租户节点；组织层级只允许同一组织树内建立 parent 关系。

OrganizationMembership 字段：id、subjectId、organizationId、membershipType、status、validFrom、validUntil、createdBySubjectId、createdAt、updatedAt。

约束：
- subjectId FK -> Subject.id；organizationId FK -> Organization.id。
- 建立 subjectId/organizationId/status/validity 查询索引。
- 对同一主体、组织和成员类型防止重叠 ACTIVE membership；可采用 PostgreSQL exclusion constraint 或事务逻辑加集成测试。
- 组织归属是主体属性/关系，不自动等同于角色，不自动产生管理员权限。

## 5. Authentication 领域

现有 18 个 SSO Prisma Model 的迁移归属以 data-ownership-map.md 为基线。概念层不要求机械合并现有模型：

- SubjectCredential 对应 UserCredential，保存凭据类型、credentialVersion、OPAQUE record 或 legacy verifier 的受保护数据。
- OpaqueServerKeyVersion、AuthKeyRotation 保留用途、版本、状态及 old/new key version 复合约束。
- AuthSession 绑定 Subject、credentialVersion、认证时间/强度、空闲和绝对过期、撤销状态及设备上下文。
- AuthDevice 绑定 Subject、公钥/设备元数据、注册与撤销状态。
- RecoveryChallenge、OpaqueAccountRecovery、OpaqueAccountRecoveryToken、OpaqueRecoveryCode、OpaqueRecoveryRegistrationChallenge 保留完整恢复状态机。
- SecureChannel 复合约束保证 subject/session/device 一致。
- AuthRateLimit、PasswordResetToken、PasswordResetEmailControl、OpaqueLoginState、OpaqueRegistrationChallenge 保留各自状态、唯一性和过期约束。
- AuthAuditEvent 逐步并入统一 AuditEvent；迁移期间保留来源类型和原始事件 ID。

关系约束：
- Session.subjectId FK -> Subject；撤销更新状态，不删除历史 Session。
- Device.subjectId FK -> Subject；设备撤销保留记录。
- SecureChannel 使用 sessionId+subjectId、deviceId+subjectId 等复合 FK/唯一约束，防止跨主体拼接。
- Recovery 子表保留 recoveryId+subjectId 复合约束，确保 token/code/challenge 属于同一主体和恢复事务。
- OPAQUE key rotation 保留 old/new key version 与 purpose 的复合完整性约束。
- 短期 challenge/token 可按明确 TTL 清理，但须保留必要的消费/撤销摘要和审计；不得清理 Subject 或业务引用。

## 6. Application Trust 领域

### 6.1 Application

字段：id PK、appKey UNIQUE、displayName、description、lifecycleStatus、ownerTeam、createdAt、updatedAt、version。appKey 是稳定命名空间，例如 calendar，不随显示名称变化。Application ACTIVE 不代表用户自动拥有应用访问权。

### 6.2 ApplicationEnvironment

字段：id PK、applicationId FK、environmentKey、status、issuer、audience、allowedOrigins、createdAt、updatedAt。

约束：UNIQUE(applicationId, environmentKey)。同一应用不同环境独立配置，不复用生产凭据。

### 6.3 OIDCClient 与回调

OIDCClient 字段：id PK、environmentId FK、clientId UNIQUE、clientType（CONFIDENTIAL/PUBLIC）、tokenEndpointAuthMethod、status、createdAt、updatedAt。

OIDCRedirectURI 字段：id PK、clientId FK、uri、kind（LOGIN/POST_LOGOUT）、status。精确匹配，不使用宽泛通配符；UNIQUE(clientId, kind, uri)。

ClientCredentialVersion 字段：id PK、clientId FK、credentialType、secretDigest 或公钥/证书指纹、keyId、status、validFrom、validUntil、rotatedFromId。禁止存储明文 client secret；私钥只存在服务端密钥提供器。

### 6.4 ServiceIdentity 与凭据

ServiceIdentity 属于 ApplicationEnvironment，具有独立 serviceIdentityKey 和状态。ServiceCredentialVersion 管理凭据版本、摘要/公钥、有效期和轮换关系。服务身份只获得显式登记的服务端权限，不能冒充普通用户或作为无边界管理员主体。

### 6.5 SigningKey

SigningKeyVersion 字段：id、kid、purpose、algorithm、publicJwk、privateKeyProviderRef、status、validFrom、validUntil、rotatedFromId、createdAt、activatedAt、retiredAt。

约束：
- issuer + kid 唯一；purpose 与 algorithm 必须匹配服务端允许列表。
- 数据库不保存明文私钥；privateKeyProviderRef 指向受控 Key Provider 的密钥句柄/元数据。
- OIDC Signing Key 与 OPAQUE Server Key、Device Key、Data Encryption Key 等用途隔离。
- JWKS 只发布当前及验证过渡期需要的公钥；旧 key 按令牌最大寿命和缓存窗口保留验证公钥。
- 轮换、紧急撤销和访问均产生 AuditEvent。

## 7. Resource Registry 领域

### 7.1 ManifestSubmission 与 ManifestVersion

ManifestSubmission 记录 app、environment/release、提交者 service identity、源文件摘要、验证结果、审批状态和提交时间。

ManifestVersion 是审核通过的不可变版本：
- applicationId FK -> Application.id。
- manifestVersion、contentHash、applicationRelease、status、提交/审核者、审批时间、生效时间、撤销原因。
- UNIQUE(applicationId, manifestVersion)。
- 同一应用同一时刻只有一个当前 ACTIVE 版本（部分唯一索引）。
- 内容变化必须创建新版本；已批准版本不原地修改。回滚不能回滚 RoleAssignment 历史。

### 7.2 ResourceDefinition、ResourceAction、ResourceBinding

ResourceDefinition：id PK、applicationId FK、resourceKey、moduleKey、resourceType、sensitivity、status。UNIQUE(applicationId, resourceKey)。

ResourceAction：id PK、resourceDefinitionId FK、actionKey、riskLevel、requiresStepUp、auditLevel、status。UNIQUE(resourceDefinitionId, actionKey)。

ResourceBinding：id PK、manifestVersionId FK、resourceActionId FK、bindingKind、bindingKey、httpMethod、routePattern、componentKey、status。UNIQUE(manifestVersionId, bindingKind, bindingKey)；另约束同版本 method+route/action 不产生歧义。

AttributeDefinition：id PK、resourceDefinitionId FK、attributeKey、valueType、trustedSource、required、sensitivity。UNIQUE(resourceDefinitionId, attributeKey)。

稳定 ResourceDefinition/Action 与版本化 Binding 分离：路由/组件可随发布变化，稳定 resourceKey/actionKey 不随意改变。Manifest 新增 action 不自动创建 RolePermission。

### 7.3 Permission

Permission 是 SSO 对已注册 ResourceAction 的可授权引用，不是自由文本权限。字段：id PK、applicationId FK、resourceActionId FK、permissionKey、status。

约束：UNIQUE(applicationId, permissionKey)、UNIQUE(applicationId, resourceActionId)。使用复合 FK/唯一约束保证 ResourceAction 所属 Application 与 Permission.applicationId 一致，防止跨应用误绑定。

## 8. Authorization 领域

### 8.1 Role

字段：id PK、namespaceType（PLATFORM/APPLICATION）、applicationId nullable、roleKey、displayName、status、version。

约束：
- PLATFORM Role 的 applicationId IS NULL；APPLICATION Role 必须有 applicationId。
- 平台角色按 roleKey 唯一；应用角色按 applicationId+roleKey 唯一（使用部分唯一索引处理 NULL 语义）。
- PLATFORM 角色只作用于 SSO 控制面，不隐式获得所有子应用权限。
- APPLICATION Role 只能关联同一 appId 的 Permission；同名 role key 不跨应用传播。

### 8.2 RolePermission

字段：roleId、permissionId、grantedBySubjectId、createdAt、validFrom、validUntil、status。UNIQUE(roleId, permissionId)。

必须通过复合 FK 或事务级约束保证：
- APPLICATION Role 与 Permission 属于同一 Application。
- PLATFORM Role 只能关联明确允许的 SSO 控制面 Permission。
- Permission 必须引用已批准且当前有效的 ResourceAction。
- 新资源/动作不会自动加入任何 RolePermission。

### 8.3 RoleAssignment

字段：id PK、subjectId FK、roleId FK、scopeType、scopeId、grantedBySubjectId FK、validFrom、validUntil、status、revokedAt、revokedBySubjectId、reasonCode。

scopeType：PLATFORM、APPLICATION、ORGANIZATION、TENANT、RESOURCE。

多态 scopeId 不能仅靠普通 FK 保证；推荐按 scopeType 使用受控关联表/专用 nullable FK，并用 CHECK 保证恰好一个 scope 目标与 scopeType 匹配。若采用 polymorphic scopeId，事务服务层必须验证目标存在且属于正确 app/namespace，并有完整性测试。

约束：
- 禁止自我授予高权限角色；授予者必须符合 DelegationPolicy。
- 有效期使用半开区间；按主体、角色、scope 防止重复/重叠有效分配。
- 撤销更新状态和元数据，不物理删除 assignment。

### 8.4 DelegationPolicy

定义哪些角色可以授予哪些角色、适用 scope、是否允许委派/再委派、有效期和审批要求。默认不可委派；禁止通过低风险权限授予更高权限。

### 8.5 AuthorizationPolicy、PolicyVersion 与关系策略

AuthorizationPolicy 表示受控策略身份；PolicyVersion 保存不可变 typed condition AST/JSON、版本状态、审批元数据和摘要。PolicyActionBinding 将 PolicyVersion 绑定到明确 ResourceAction。

策略条件只允许 schema 定义的运算符与属性类型；禁止任意 JS、SQL、模板执行或 Prisma where 注入。ReBAC 关系类型（owner/member/manager/shared-with）需定义方向、主体/对象类型和可信来源。策略评估失败、属性缺失或类型不匹配时 DENY。

### 8.6 AuthorizationVersion

维护主体级、应用级、角色/作用域级版本。角色分配/撤销、Subject 状态、Session 撤销、应用停用、Manifest 紧急撤销和策略发布必须推进相关版本或产生同步失效记录。

第一阶段不引入 Redis。敏感请求实时查询 PDP；若未来缓存，键必须包含 subject、session、app、manifest、resource/action、resourceId/属性摘要和 authorizationVersion。版本无法确认时拒绝。

## 9. Audit 与 Outbox

### 9.1 AuditEvent

建议字段：
- id PK、eventId UNIQUE（幂等）、occurredAt、recordedAt。
- actorType（SUBJECT/APPLICATION/SERVICE/SYSTEM）、actorSubjectId nullable FK、actorApplicationId nullable FK、serviceIdentityId nullable FK。
- targetSubjectId nullable FK、applicationId nullable FK、resourceActionId nullable FK、resourceId（业务对象标识，仅作为值，不跨库 FK）。
- eventType、outcome、reasonCode、requestId、correlationId、policyVersion、authorizationVersion、manifestVersion。
- metadataRedacted JSONB，只允许 schema 白名单中的脱敏字段。

禁止记录密码、OPAQUE 消息/record、恢复码、token、Cookie、client secret、私钥和原始敏感 body。Subject 逻辑删除不删除 AuditEvent；历史 actor/target 引用使用 RESTRICT/NO ACTION。

### 9.2 AuditOutbox

SSO 同库状态变更与 AuditEvent/Outbox 在一个 PostgreSQL 事务内提交。Outbox 支持 eventId 幂等、投递次数、下次重试时间、确认时间和失败状态。

Calendar 等业务库的事务不能与 SSO DB 原子提交。业务应用在本地事务中写 outbox，再通过受认证 SDK/API 投递 SSO；SSO 回执后标记已确认。不得宣称跨数据库原子性。

## 10. 索引与唯一约束清单

至少评审以下约束：

| 实体 | 唯一约束/索引 |
|---|---|
| Subject | PK id；emailNormalized 按验证状态/规则部分唯一 |
| Organization | organizationKey 唯一；parentId 索引 |
| OrganizationMembership | subjectId/organizationId/status/validity 索引；防重叠有效成员关系 |
| AuthSession | session token digest 唯一；subjectId/status/expiresAt 索引 |
| AuthDevice | subjectId/device key fingerprint 唯一；撤销状态索引 |
| Application | appKey 唯一 |
| ApplicationEnvironment | applicationId+environmentKey 唯一 |
| OIDCClient | clientId 唯一；environmentId/status 索引 |
| OIDCRedirectURI | clientId+kind+uri 唯一 |
| ClientCredentialVersion | clientId+version 唯一；kid/指纹按用途唯一 |
| ServiceIdentity | environmentId+serviceIdentityKey 唯一 |
| SigningKeyVersion | issuer+kid 唯一；purpose/status 索引 |
| ManifestVersion | applicationId+manifestVersion 唯一；每 app 一个 ACTIVE 版本 |
| ResourceDefinition | applicationId+resourceKey 唯一 |
| ResourceAction | resourceDefinitionId+actionKey 唯一 |
| ResourceBinding | manifestVersionId+bindingKind+bindingKey 唯一 |
| AttributeDefinition | resourceDefinitionId+attributeKey 唯一 |
| Permission | applicationId+permissionKey 唯一；applicationId+resourceActionId 唯一 |
| Role | 平台 roleKey 唯一；应用 applicationId+roleKey 唯一 |
| RolePermission | roleId+permissionId 唯一 |
| RoleAssignment | subject/role/scope/status/validity 查询索引；防重叠有效授权 |
| PolicyVersion | policyId+version 唯一；当前 ACTIVE 版本部分唯一 |
| AuthorizationVersion | versionType+subject/app/scope key 唯一 |
| AuditEvent | eventId 唯一；occurredAt、actor、app、resource/action、requestId 索引 |
| AuditOutbox | eventId 唯一；status/nextAttemptAt 索引 |

时间范围、防止有效期重叠和多态 scope 的约束，Prisma schema 可能无法完整表达；需要独立 migration SQL 与集成测试，不能为了 Prisma 表达方便弱化数据库约束。

## 11. 外键与删除策略

- Subject、Application、Role、Permission、ResourceDefinition、ManifestVersion、PolicyVersion、AuditEvent 等历史核心实体默认 ON DELETE RESTRICT / NO ACTION。
- RolePermission、ResourceBinding 等关联优先显式停用；若未来允许物理清理，必须证明不影响审计、授权历史或不可变版本。
- 不对 Subject、Application、Role、ManifestVersion、AuditEvent 使用级联删除。
- 逻辑删除、撤权、停用和撤销通过状态和时间戳表达。
- 不建立 SSO 表到 Calendar/Project/Finance 业务表的 FK，也不建立反向 FK。

## 12. 与子应用数据库的边界

Calendar 数据库保留 CalendarSettings、CustomFestival、ChinaFestival、StatutoryRuleSet、AnnualHolidaySchedule 等业务模型。原 User.id 值迁移为稳定 subjectId，保留每一行原值；importedById 等历史操作者引用同样保留。

业务库可维护本地业务关系（项目成员、资源 owner、共享关系），但这些关系事实由服务端 PEP 提供给 SSO PDP，不能把本地关系复制为 SSO 的第二套角色/权限真相。跨应用共享关系需先定义受认证、版本化的关系查询契约，再评估独立关系授权引擎。

## 13. Prisma Schema 前的评审门槛

1. 对照现有全部 SSO Prisma Model 和 migration SQL，逐项映射，保留复合 FK、purpose 约束、唯一性和恢复状态机。
2. 对每个表确定 UUID/稳定 key、nullability、状态机、时间字段和版本语义。
3. 明确 Role/Permission/Application 复合约束，防止跨应用角色授权。
4. 明确 RoleAssignment 多态 scope 的数据库强约束方案。
5. 明确 Manifest 稳定资源身份与不可变版本绑定的存储方式。
6. 明确 ABAC typed condition schema 和 ReBAC 关系来源，不实现任意执行表达式。
7. 明确 AuthorizationVersion 粒度、同步撤权路径和缓存失效测试。
8. 明确 AuditEvent 追加式权限边界、保留策略、归档和敏感字段白名单。
9. 对 Subject 逻辑删除、Session/Device 撤销和所有子应用 Subject 引用保留做集成验收。
10. 对数据库级联规则做 schema/migration 检查；核心历史表不得出现误删级联。
11. 使用隔离 SSO 测试 PostgreSQL 验证约束、并发角色授予/撤销、token 消费和 outbox 幂等；绝不连接生产数据库。

## 14. 当前不做

- 本阶段不创建 Prisma Schema 或 migration。
- 不执行任何生产数据库操作。
- 不改变生产认证方式、OPAQUE 开关或密钥部署。
- 不引入 Redis、OpenFGA、SpiceDB、OPA、KMS/HSM 作为首期强依赖。
- 不运行 OPAQUE 1.1.0 压力测试。
- 不把概念 ER 图误称为已实施数据库结构。
