# SSO 数据库 ER 模型设计

> 状态：用户批准的 SSO 目标数据架构设计；不是 Drizzle Schema，也不代表数据库迁移已经实施。模型仅覆盖独立 SSO PostgreSQL 集群，不包含 Calendar 或未来业务应用的业务表。

> 当前实现约束：所有物理外键、ORM relation navigation 和用户自定义 Trigger 均禁止。本文 ER 连线仅表示逻辑引用，以标量 ID 保存，由权威服务在同一事务中验证目标存在、状态、归属、Tenant/Application/Version 一致性及并发变化。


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

以下为概念关系摘要；所有关系均为逻辑引用，完整标量字段、UNIQUE / CHECK 与应用服务校验见后续各节。

- Subject 1:N SubjectCredential、AuthSession、AuthDevice、RecoveryCase、RoleAssignment、AuditEvent。
- AuthSession 1:N SecureChannel；AuthDevice 1:N SecureChannel。SecureChannel 必须复合约束 session、device、subject 属于同一主体。
- RecoveryCase 1:N RecoveryToken、RecoveryCode、RecoveryRegistrationChallenge；子表必须复合约束 recoveryId 与 subjectId。
- Organization 可形成受控 parent-child 树；Subject 与 Organization 通过 OrganizationMembership 多对多关联。
- Application 1:N ApplicationEnvironment；Environment 1:N OIDCClient、ServiceIdentity。
- OIDCClient 1:N OIDCRedirectURI、ClientCredentialVersion、OIDCLoginTransaction、AuthorizationCode、OAuthGrant。
- OAuthGrant 1:N RefreshTokenFamily；RefreshTokenFamily 1:N RefreshToken。
- ServiceIdentity 1:N ServiceCredentialVersion。
- Subject 1:N SubjectMfaFactor、StepUpChallenge。
- Application 1:N ManifestSubmission、ManifestVersion；ManifestVersion 1:N ManifestResourceSnapshot、ResourceBinding。
- ResourceDefinition 是应用内稳定身份，不隶属于单个 ManifestVersion；ResourceDefinition 1:N ResourceAction、AttributeDefinition。
- ManifestResourceSnapshot 将某一 ManifestVersion 与当时声明的 ResourceAction/属性契约关联；ResourceBinding 必须引用同一应用、同一版本中的 Snapshot 和 Action。
- ResourceAction 1:N Permission；Permission 通过 RolePermission 授予 Role。
- Role 与 Permission 通过 RolePermission 多对多关联；Role 与允许的作用域通过 RoleAllowedScope 关联；Subject 与 Role 通过带 typed scope 标量逻辑引用 的 RoleAssignment 关联。
- Subject 1:N SubjectPermissionOverride；Override 仅表达经审批的显式 DENY，并绑定 Permission、Application 和 typed scope。
- AuthorizationPolicy 1:N PolicyVersion；PolicyVersion 通过 PolicyActionBinding 关联 ResourceAction。
- ApprovalRequest 1:N ApprovalDecision；SubjectMfaPolicyOverride/SubjectMfaFactor/StepUpChallenge 关联 Subject 与认证会话。
- Subject/Application/Role/Scope 授权变更推进 AuthorizationVersion。
- AuditEvent 记录主体、应用、资源动作和授权决策；AuditOutbox 支持可靠投递。

## 4. Subject 与组织领域

### 4.1 Subject

主要字段：
- id：PK，不可变、永不复用。
- email：展示/联系邮箱；emailNormalized：服务端规范化后的全局唯一用户标识键；emailVerifiedAt：邮箱验证时间。产品逻辑层以规范化邮箱作为用户唯一标识，所有注册、登录、找回和用户检索均使用该值；内部关联和跨服务身份仍使用不可变 Subject ID。规范化规则固定为去除首尾空白并统一转小写，不做 Gmail 点号/加号等供应商特定折叠；emailNormalized 对全部 Subject（包括 DELETED）建立全局唯一约束。邮箱变更必须验证新邮箱并审计，逻辑删除不释放邮箱。
- nickname、avatar metadata：账户资料，不作为授权事实；头像二进制可独立存储/保留策略管理。
- lifecycleStatus、deletedAt、deletedBySubjectId、deletionReasonCode。
- createdAt、updatedAt、version。

约束：
- id 不可更新；应用层与数据库权限共同禁止 ID 重写。
- 逻辑删除只更新生命周期状态和必要元数据，不 DELETE Subject。
- 不因删除 Subject 级联删除 Credential、Session、Device、Recovery、AuditEvent；安全状态机单独撤销会话/凭据并保留证据。
- 恢复账号时沿用同一个 id。

### 4.2 Tenant、TenantMembership、Organization 与 ApplicationTenant

`Tenant` 表示业务隔离/客户租户边界。首期必须启用多租户。`TenantMembership` 是 Subject 加入 Tenant 的权威关系：字段至少包括 id、subjectId、tenantId、status（PENDING_ACTIVATION/ACTIVE/SUSPENDED/ENDED）、membershipType、validFrom、validUntil、isDefault、createdBySubjectId、createdAt、updatedAt、endedAt；UNIQUE `(subjectId, tenantId)`，并提供 `(subjectId, tenantId, status)` 复合唯一键供其他表引用。一个 Subject 可以加入多个 Tenant；同一 Subject 最多一个 ACTIVE 默认 Tenant（部分唯一索引）。登录后由服务端会话维护当前 Tenant，客户端传入的 tenantId 只能作为选择提示，必须重新验证有效 TenantMembership。

**Tenant 加入流程（已确认）：**个人自助注册页面从 SSO 返回的 Tenant 清单中展示 ACTIVE Tenant，申请人可勾选一个或多个；提交时后端重新读取并验证每个 Tenant 的状态，禁止信任客户端任意传入的 tenantId。邮箱验证和全局注册审核流程完成前，所选 TenantMembership 保持 PENDING_ACTIVATION；账号获准启用后才转为 ACTIVE。注册申请需通过 RegistrationApplicationTenant（registrationApplicationId、tenantId、requestedAt）保存用户选择，待审批/验证完成后再创建或激活 TenantMembership，确保待处理申请不会提前形成有效租户成员资格。管理员后台开户由管理员从同一 Tenant 清单中勾选一个或多个 Tenant；开户事务创建对应 PENDING_ACTIVATION TenantMembership，用户完成邮箱验证和 OPAQUE 升级后才转为 ACTIVE。两种入口使用同一成员关系模型和审计规则。不引入租户级注册开关/注册政策；全局注册开关与审核策略对所有 Tenant 一致。用户选择 Tenant 只建立成员关系，不授予任何应用或资源权限。

`Organization` 表示部门/组织树，字段包括 id、tenantId NOT NULL、parentOrganizationId、organizationKey、displayName、status、version；UNIQUE `(tenantId, organizationKey)`。parent 必须属于同一 Tenant。`OrganizationMembership` 通过 subjectId、tenantId、organizationId 关联，复合逻辑引用（非物理外键） 确保 Subject 有该 Tenant 的 ACTIVE membership，且 Organization 属于同一 Tenant；组织归属不自动授予角色。

`ApplicationTenant`（或 `TenantApplication`）显式表示某应用是否对某 Tenant 开放：applicationId、tenantId、status、enabledAt、disabledAt、createdBySubjectId；UNIQUE `(applicationId, tenantId)`。应用注册本身不代表对所有 Tenant 开放。RoleAssignment 的非平台作用域必须关联一个有效 ApplicationTenant。

Tenant 字段：id PK、tenantKey UNIQUE、displayName、status、createdAt、updatedAt。Tenant lifecycle 停用时，相关 membership、应用访问和授权决策必须 fail closed，但历史关系保留。

约束：
- TenantMembership 的 Subject 与 Tenant 使用真实 FK；组织成员关系必须复合约束 subjectId+tenantId 和 organizationId+tenantId。
- 一个 Subject 可以属于多个 Tenant；不得把 TenantMembership 与 OrganizationMembership 混为一张表。
- 所有 tenant-owned 唯一键、引用和查询索引包含 tenantId；跨租户关联通过复合逻辑引用（非物理外键） 强制一致性。
- 防止同一主体、组织和成员类型出现重叠 ACTIVE membership；可采用 exclusion constraint 或事务逻辑加集成测试。
- 建立 subjectId/organizationId/status/validity 查询索引。
- 对同一主体、组织和成员类型防止重叠 ACTIVE membership；可采用 PostgreSQL exclusion constraint 或事务逻辑加集成测试。
- 组织归属是主体属性/关系，不自动等同于角色，不自动产生管理员权限。

## 5. Authentication 领域

现有 18 个 SSO Drizzle table 的迁移归属以 data-ownership-map.md 为基线。迁移必须逐表映射，不能只按概念名称推断：

| 当前 Drizzle table | SSO 目标归属/处理 |
|---|---|
| User | Subject；保留原 UUID，资料字段和生命周期语义分开 |
| UserCredential | SubjectCredential；保留 authScheme、credentialVersion、OPAQUE record/key metadata 一致性 |
| OpaqueServerKeyVersion | 保留密钥用途、版本、状态和活动版本约束 |
| AuthKeyRotation | 保留 old/new KEK purpose CHECK、单个进行中轮换约束和状态机；KeyVersion 归属由应用服务事务验证 |
| AuthSession | AuthSession；保留 tokenHash 唯一、credentialVersion、设备绑定和撤销状态 |
| AuthDevice | AuthDevice；保留 subjectId+deviceId 复合唯一和设备公钥/撤销状态 |
| RecoveryChallenge | RecoveryChallenge；保留 subject/session/device 复合归属约束 |
| SecureChannel | SecureChannel；保留 subject/session/device 复合逻辑引用（非物理外键）、密钥封装和生命周期状态 |
| AuthAuditEvent | 迁移为统一 AuditEvent 的认证事件来源；保留原事件 ID/sourceType 和 actor Subject ID |
| AuthRateLimit | AuthRateLimit；保留持久化限速状态和清理策略 |
| PasswordResetToken | PasswordResetToken；只保留 token 摘要、有效期和单次消费状态 |
| PasswordResetEmailControl | PasswordResetEmailControl；保留预算/熔断/探测租约状态 |
| OpaqueLoginState | OpaqueLoginState；保留加密状态、过期和单次消费 |
| OpaqueRegistrationChallenge | OpaqueRegistrationChallenge；保留 subject/credentialVersion/过期和消费约束 |
| OpaqueAccountRecovery | OpaqueAccountRecovery；保留状态机、credentialVersion、email/factor 验证状态 |
| OpaqueAccountRecoveryToken | OpaqueAccountRecoveryToken；保留 recovery 归属、token 摘要、格式检查和单次消费 |
| OpaqueRecoveryCode | OpaqueRecoveryCode；保留 code 摘要格式、credentialVersion、消费/撤销状态 |
| OpaqueRecoveryRegistrationChallenge | OpaqueRecoveryRegistrationChallenge；保留 subject+recovery 复合归属和单次消费 |

迁移发现的数据库约束处理：
- 历史 User 子表外键曾配置 CASCADE；当前 Schema 和前向 Migration 已移除所有物理 FK。SSO 通过 Subject 状态机和显式事务服务保留凭据、安全历史及所有用户引用数据。
- 当前 AuthAuditEvent.userId 使用 SET NULL；统一 AuditEvent 必须保留 actorSubjectId，Subject 记录永久保留，禁止因物理删除而丢失历史操作者关联。
- OpaqueAccountRecoveryToken 与 OpaqueRecoveryRegistrationChallenge 当前对 Recovery 使用 CASCADE；新 schema 不应通过删除 RecoveryCase 清除 token/challenge 历史，短期状态只能按显式 TTL/保留策略清理并保留必要审计摘要。
- AuthSession/RecoveryChallenge/SecureChannel 保留 subject/session/device 组合唯一索引与 CHECK；应用服务在同一事务中验证完整 tuple，不创建复合物理 FK。
- 当前 User.email 是可空字段并对原始字符串建立唯一约束；新 Subject 需要明确邮箱规范化、大小写处理、验证状态和唯一性策略。
- 当前 AuthSession 只有单一 expiresAt，缺少独立 idle timeout、absolute lifetime、authTime 和 assuranceLevel；这些是新 Session 模型需要补齐的字段。
- 当前 User.role 是 USER/ADMIN 旧枚举；需有显式迁移映射表和管理员人工复核，禁止把 ADMIN 转成不受限的平台/所有应用管理员。
- 当前 AuthAuditEvent.metadata 为通用 JSON 字段；迁移时必须经过事件 schema 白名单/脱敏转换，不能原样复制未知元数据。
- AuthKeyRotation 保留 purpose CHECK 和单个进行中轮换的部分唯一约束；old/new KeyVersion 的存在性、purpose 和状态由事务服务验证。
- 当前 UserCredential 的 OPAQUE record/keyId 一致性检查、OpaqueAccountRecoveryToken/OpaqueRecoveryCode 的摘要格式检查必须保留。
- 当前 OpaqueRecoveryCode.consumedByRecoveryId 只关联 Recovery ID，尚未以 userId + recoveryId 复合逻辑引用（非物理外键） 保证消费恢复事务属于同一 Subject；新 schema 应补足该复合约束，并保留消费恢复事务关联，避免 SET NULL 丢失历史。
- CalendarSettings/CustomFestival 当前 userId -> User 为 CASCADE；拆库后删除跨库 FK，改为不可变 subjectId scalar，逐行保留原 UUID。StatutoryRuleSet/AnnualHolidaySchedule 的 importedById 同样保留原 UUID，不建立跨库 FK。
- 以上是对当前 Drizzle Schema 与 23 个历史 migration SQL 的静态核对；生产数据、部署数据库约束和运行时 SQL 仍需在迁移演练阶段核验。

概念层不要求机械合并现有模型：

- SubjectCredential 对应 UserCredential，保存凭据类型、credentialVersion、OPAQUE record 或 legacy verifier 的受保护数据。User.role 是旧单字段角色，迁移时必须映射为经审核的初始 RoleAssignment/RolePermission；不得把旧 ADMIN 自动解释为所有未来应用、资源和动作的通配权限。
- OpaqueServerKeyVersion、AuthKeyRotation 保留用途、版本、状态及 old/new key version 复合约束。
- AuthSession 绑定 Subject、credentialVersion、authTime、assuranceLevel/authenticationMethods、idleExpiresAt、absoluteExpiresAt、撤销状态及设备上下文。当前旧 AuthSession 主要只有 expiresAt，迁移时需明确拆分空闲超时与绝对寿命，并补认证强度/时间字段；不能把单一 expiresAt 当作完整 Session 安全策略。
- AuthDevice 绑定 Subject、公钥/设备元数据、注册与撤销状态。
- RecoveryChallenge、OpaqueAccountRecovery、OpaqueAccountRecoveryToken、OpaqueRecoveryCode、OpaqueRecoveryRegistrationChallenge 保留完整恢复状态机。
- SecureChannel 复合约束保证 subject/session/device 一致。
- AuthRateLimit、PasswordResetToken、PasswordResetEmailControl、OpaqueLoginState、OpaqueRegistrationChallenge 保留各自状态、唯一性和过期约束。
- AuthAuditEvent 逐步并入统一 AuditEvent；迁移期间保留来源类型和原始事件 ID。

关系约束：
- Session.subjectId FK -> Subject；撤销更新状态，不删除历史 Session。
- Device.subjectId FK -> Subject；设备撤销保留记录。
- SecureChannel 使用 sessionId+subjectId、deviceId+subjectId 等复合逻辑引用（非物理外键）/唯一约束，防止跨主体拼接。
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

OIDCClient 字段：id PK、environmentId FK、clientId UNIQUE、clientType 固定为 CONFIDENTIAL（首期仅服务端 Web BFF）、tokenEndpointAuthMethod、status、createdAt、updatedAt。首期不创建 PUBLIC/纯 SPA Client 路径。

OIDCRedirectURI 字段：id PK、clientId FK、uri、kind（LOGIN/POST_LOGOUT）、status。精确匹配，不使用宽泛通配符；UNIQUE(clientId, kind, uri)。

ClientCredentialVersion 字段：id PK、clientId FK、credentialType、secretDigest 或公钥/证书指纹、keyId、status、validFrom、validUntil、rotatedFromId。禁止存储明文 client secret；私钥只存在服务端密钥提供器。

### 6.4 ServiceIdentity 与凭据

ServiceIdentity 属于 ApplicationEnvironment，具有独立 serviceIdentityKey 和状态。ServiceCredentialVersion 管理凭据版本、摘要/公钥、有效期和轮换关系。服务身份只获得显式登记的服务端权限，不能冒充普通用户或作为无边界管理员主体。

### 6.5 SigningKey

SigningKeyVersion 字段：id、issuer、kid、purpose、algorithm、publicJwk、privateKeyProviderRef、status、validFrom、validUntil、rotatedFromId、createdAt、activatedAt、retiredAt。

约束：
- `(issuer, kid)` 唯一；purpose 与 algorithm 必须匹配服务端允许列表。
- 数据库不保存明文私钥；privateKeyProviderRef 指向受控 Key Provider 的密钥句柄/元数据。
- OIDC Signing Key 与 OPAQUE Server Key、Device Key、Data Encryption Key 等用途隔离。
- JWKS 只发布当前及验证过渡期需要的公钥；旧 key 按令牌最大寿命和缓存窗口保留验证公钥。
- 轮换、紧急撤销和访问均产生 AuditEvent。

### 6.6 MFA 与 Step-up

当前架构已要求支持全局 MFA 策略、按主体启停/强制策略及高风险操作 step-up，ER 模型必须为此留出持久化实体：

- `MfaPolicy`：平台全局默认策略、是否全局强制、适用的 assurance level、版本和生效状态。首期不允许业务应用降低平台最低要求。
- `SubjectMfaPolicyOverride`：按主体记录管理员控制的 per-user MFA 强制开关、原因、操作者、有效期和版本；用户本人不能自行关闭管理员要求的 MFA。全局强制策略优先级高于 per-user override。
- `SubjectMfaFactor`：subjectId、factorType（首期 TOTP）、加密后的 factor secret/provider reference、状态、绑定/验证/撤销时间、最后成功计数/时间。TOTP secret 不得明文保存。
- `MfaRecoveryCode`：只保存高熵恢复码摘要、消费/撤销状态和所属 subject/factor；不得回显或写入审计日志。
- `StepUpChallenge`：绑定 subject、session、device、目标 action/transaction、要求的 assurance level、过期时间、一次性消费状态和验证结果。

密码步骤成功后，若平台全局策略或该主体管理员配置要求 MFA，则必须完成 TOTP 才能完成登录/签发 OIDC code。MFA 因子注册、替换、禁用和恢复码轮换必须要求适当的现有认证强度/step-up，并写审计。TOTP 重放防护必须记录最后接受的时间步/计数并在事务内比较更新。

### 6.7 OIDC/OAuth 协议状态

Application/Client 注册并不等于已经具备安全的 Authorization Code Flow。至少需要以下协议状态实体：

- `OIDCLoginTransaction`：clientId、精确 redirectUri、stateDigest、nonceValue（短期受限/加密存储，nonce 不是 bearer credential，签发 ID Token 时需原样回填）、PKCE challenge（仅 S256）、发起时间、过期时间、绑定浏览器 BFF transaction 和消费状态。state 保存摘要；短期交易必须单次消费。
- `AuthorizationCode`：codeDigest（唯一）、clientId、subjectId、sessionId、redirectUri 快照、PKCE challenge/method、OIDC transaction、授权范围/audience、issuedAt、expiresAt、consumedAt、revokedAt。授权码必须短时有效、单次消费，并在事务中原子标记消费与创建/返回令牌结果。
- `OAuthGrant`：subjectId、clientId、application/environment、允许的 scopes/audiences、状态、授权时间、撤销时间。内部 ToB 可按组织策略免除交互式 consent，但授权关系仍需持久化和可撤销。
- `RefreshTokenFamily`：grantId、clientId、subjectId、family 状态、创建/过期/撤销时间。
- `RefreshToken`：tokenDigest（唯一）、familyId、generation、parentTokenId、issuedAt、expiresAt、consumedAt、revokedAt。轮换时必须在同一事务中消费旧 token 并创建新 token；旧 token 再次使用时撤销整个 family 并审计。
- 首期 Access Token 固定为短有效期签名 JWT，不建立 opaque Access Token 分支。每个受保护 API 请求仍须验证 JWT、当前 Subject/Session 状态和 Tenant membership，并调用 PDP；不能仅凭 JWT 中的角色/权限 claims 放行。

授权码和 Refresh Token 只存摘要，不存可重放原文。ID Token 是签名 JWT，Access Token 是短有效期签名 JWT；JOSE 库统一处理签名、验证、JWK/JWKS 和算法白名单。首期仅服务端 BFF/confidential Web Client，浏览器不持有长期 Access/Refresh Token，不创建 public client 路径。

## 7. Resource Registry 领域

### 7.1 ManifestSubmission 与 ManifestVersion

ManifestSubmission 记录 application、environment/release、提交者 service identity、源文件摘要、验证结果、审批状态和提交时间。

ManifestVersion 是审核通过的不可变版本：
- `id` PK、`applicationId` FK、`manifestVersion`、`contentHash`、`applicationRelease`、状态、提交/审核者、审批时间、生效时间、撤销原因。
- UNIQUE `(applicationId, manifestVersion)`；可按业务身份需要保留 UNIQUE `(id, applicationId)`；不得仅为物理外键引用而创建。
- 同一应用同一时刻只有一个当前 ACTIVE 版本（部分唯一索引）。
- 内容变化必须创建新版本；已批准版本不原地修改。回滚不能回滚 RoleAssignment 历史。

### 7.2 稳定资源身份与版本快照

`ResourceDefinition` 是应用内稳定资源身份，不属于某个 Manifest 版本：`id`、`applicationId`、`resourceKey`、`moduleKey`、`resourceType`、`sensitivity`、`status`。UNIQUE `(applicationId, resourceKey)`，并设 UNIQUE `(id, applicationId)`。

`ResourceAction` 是稳定可授权动作：`id`、`applicationId`、`resourceDefinitionId`、`actionKey`、`riskLevel`、`requiresStepUp`、`auditLevel`、`status`。UNIQUE `(resourceDefinitionId, actionKey)`，并设 UNIQUE `(id, applicationId)`。使用复合逻辑引用（非物理外键） `(resourceDefinitionId, applicationId)` 保证资源与动作属于同一应用。

`ManifestResourceSnapshot` 表示某个 ManifestVersion 声明的资源/动作及属性契约快照：`id`、`applicationId`、`manifestVersionId`、`resourceActionId`、`metadataHash`、兼容性/状态信息。UNIQUE `(manifestVersionId, resourceActionId)`，并设复合唯一键供 Binding 引用。复合逻辑引用（非物理外键） 必须保证 ManifestVersion、ResourceAction、Snapshot 的 applicationId 一致。

`ResourceBinding` 版本化保存执行绑定：`id`、`applicationId`、`manifestVersionId`、`manifestResourceSnapshotId`、`resourceActionId`、`bindingKind`、`bindingKey`、`httpMethod`、规范化 `routePattern`、`componentKey`、`status`。必须通过复合逻辑引用（非物理外键） 保证 manifest、snapshot、action 属于同一 application 和 manifestVersion。UNIQUE `(manifestVersionId, bindingKind, bindingKey)`；另设 endpoint 唯一/冲突检查，防止同一版本同一 method+route 映射到多个互相冲突的 action。

`AttributeDefinition`：`id`、`applicationId`、`resourceDefinitionId`、`attributeKey`、`valueType`、`trustedSource`、`required`、`sensitivity`。UNIQUE `(resourceDefinitionId, attributeKey)`；复合逻辑引用（非物理外键） 保证同一 app。

关键原则：ManifestVersion 只拥有版本快照和绑定，不拥有稳定 ResourceDefinition/ResourceAction。资源 key/action key 跨版本稳定；路由、组件名和属性契约变化必须产生新版本快照。新 action 只有经审核后才能被 Permission 引用，且不会自动创建 RolePermission。

### 7.3 Permission

Permission 是 SSO 对已注册 ResourceAction 的可授权引用，不是自由文本权限。字段：`id` PK、`applicationId` FK、`resourceActionId` FK、`permissionKey`、`status`。

约束：UNIQUE `(applicationId, permissionKey)`、UNIQUE `(applicationId, resourceActionId)`；复合逻辑引用（非物理外键） `(resourceActionId, applicationId)` -> ResourceAction，保证 Permission 与 Action 属于同一应用。Permission 必须引用当前已批准且未撤销的资源动作。

## 8. Authorization 领域

### 8.1 Role

Role 字段：`id` PK、`namespaceType`（PLATFORM/APPLICATION）、`applicationId`、`roleKey`、`displayName`、`status`、`version`。

为使跨应用约束可由数据库强制执行，建议 `applicationId` 对所有 Role 均为 NOT NULL：
- PLATFORM Role 归属保留的 SSO 控制面 Application（`appKey=sso`）。
- APPLICATION Role 归属一个具体业务 Application。
- CHECK 约束禁止 PLATFORM Role 归属非 SSO Application，也禁止 APPLICATION Role 归属 SSO 控制面 Application。
- UNIQUE `(applicationId, roleKey)`；可按业务身份需要保留 UNIQUE `(id, applicationId)`；不得仅为物理外键引用而创建。
- PLATFORM 角色只作用于 SSO 控制面，不隐式获得任何业务应用权限。

这一做法避免 NULL 唯一语义和平台角色跨应用授权的特殊分支；所有 RolePermission 均由应用服务验证 Role、Permission 与 applicationId 的一致性；不创建物理外键。

### 8.2 RolePermission

另增加 `RoleAllowedScope`（applicationId、roleId、scopeType），UNIQUE `(roleId, applicationId, scopeType)`，复合逻辑引用（非物理外键） `(roleId, applicationId)` -> Role。RoleAssignment 通过 `(roleId, applicationId, scopeType)` 复合逻辑引用（非物理外键） 引用该表，确保每个角色只能被分配到明确允许的 scope。

字段：`id`、`applicationId`、`roleId`、`permissionId`、`createdAt`、`status`、`version`。UNIQUE `(roleId, permissionId)`。RolePermission 是 Role 定义的一部分，不应混入某个用户的授予者、有效期或撤销者字段；这些属性属于 RoleAssignment。若需审计 RolePermission 映射变更，记录 AuditEvent 并保留配置版本。

数据库约束必须包含：
- FK `(roleId, applicationId)` -> Role `(id, applicationId)`。
- FK `(permissionId, applicationId)` -> Permission `(id, applicationId)`。
- 因此角色和权限必须属于同一个应用命名空间；平台角色只可能关联 SSO 控制面 Permission。
- Permission 必须引用已批准且当前有效的 ResourceAction；发布/撤销流程须在同一事务内维护状态和授权版本。
- 新资源/动作不会自动加入任何 RolePermission。

### 8.3 SubjectPermissionOverride（单项 Permission 显式拒绝）

用户已确认采用 Subject 级权限覆盖，以支持撤销单项 Permission 而保留同一 RoleAssignment 中的其他权限。该实体仅允许 DENY，不提供 Subject 级 ALLOW。

字段至少包括：id、subjectId、applicationId、permissionId、tenantId、tenantMembershipId、scopeType、与 scopeType 对应的 typed nullable target FK、status、validFrom、validUntil、reasonCode、sourceRequestId、approvedBySubjectId、createdAt、revokedAt、revokedBySubjectId、authorizationVersion。

约束与语义：
- Permission 必须属于 applicationId；subjectId 必须引用 Subject。非 PLATFORM scope 必须绑定该 Subject 的 TenantMembership，并以复合逻辑引用（非物理外键） (tenantMembershipId, subjectId, tenantId) -> TenantMembership(id, subjectId, tenantId) 保证租户成员关系一致；PDP 仍须检查 membership 当前 ACTIVE。
- scopeType 采用与 RoleAssignment 相同的 typed scope 枚举和 CHECK/FK 约束；PLATFORM scope 不得带 tenant/member/target 字段，其他 scope 必须带 tenantId、tenantMembershipId 和恰好一个与 scopeType 匹配的目标。
- 记录语义固定为 DENY；不需要可写的 effect 字段，或必须由数据库 CHECK 将 effect 限定为 DENY。禁止通过该表创建 ALLOW。
- 用户申请撤销单项 Permission 时创建 AuthorizationChangeRequest（REVOKE_PERMISSION），审批前不写入 Override。由一名有权管理员审批，申请人不得自批；审批通过后由唯一 Authorization Service 在事务中创建 DENY Override、推进 AuthorizationVersion 并追加 AuditEvent。
- PDP 评估必须保证有效 SubjectPermissionOverride DENY 优先于 RolePermission/RBAC、ABAC、ReBAC 或任何其他 ALLOW；显式 DENY 不可被其他角色授权抵消。默认拒绝仍适用。
- Override 仅影响指定 Subject、Permission 和 scope，不修改共享 RolePermission，不撤销来源 RoleAssignment 的其他权限。撤销/到期只使该 DENY 不再生效，恢复该权限仍须重新评估其他授权来源并按策略审批，不能自动创建 ALLOW。
- 对相同 subject/permission/scope 禁止重叠的有效 DENY 记录；采用唯一/排他约束或事务锁定。所有创建、审批、撤销、到期和恢复相关操作均审计。
- Override 变化必须推进 AuthorizationVersion；首期不缓存 ALLOW，确保撤销提交后新 PDP 决策立即看到 DENY。

### 8.4 RoleAssignment 与显式作用域目标

RoleAssignment 字段：`id` PK、`subjectId`、`tenantId`（非 PLATFORM scope 必填）、`tenantMembershipId`（非 PLATFORM scope 必填）、`applicationId`、`roleId`、`scopeType`、`applicationScopeId` nullable、`organizationScopeId` nullable、`tenantScopeId` nullable、`resourceDefinitionScopeId` nullable、`grantedBySubjectId`、`validFrom`、`validUntil`、`status`、`revokedAt`、`revokedBySubjectId`、`reasonCode`、`sourceType`（ADMIN_DIRECT/USER_REQUEST/SYSTEM_POLICY）、`sourceRequestId` nullable、`authorizationVersion`。

scopeType 首期枚举：PLATFORM、APPLICATION、ORGANIZATION、TENANT、RESOURCE_DEFINITION。RoleAssignment 还必须以 `(roleId, applicationId)` 复合逻辑引用（非物理外键） 引用 Role，并以 `(roleId, applicationId, scopeType)` 复合逻辑引用（非物理外键） 引用 RoleAllowedScope。使用 CHECK 保证：PLATFORM 时 tenantId 和所有目标列为空；其他类型 tenantId 和 tenantMembershipId 必填，并通过复合逻辑引用（非物理外键） (tenantMembershipId, subjectId, tenantId) 引用 TenantMembership (id, subjectId, tenantId)；PDP 还必须实时检查该 membership 当前为 ACTIVE；非 PLATFORM 时恰好一个 scope target 非空且与 scopeType 对应；TENANT 时 tenantScopeId=tenantId；ORGANIZATION 时 organization 必须属于 tenantId；APPLICATION 时 applicationScopeId=applicationId 且存在 ApplicationTenant；RESOURCE_DEFINITION 时资源定义必须属于 applicationId，tenantId 表示该授权生效的租户上下文。各目标列使用真实 FK/复合逻辑引用（非物理外键）。

- `Tenant` 是首期强制启用的隔离实体；`TenantMembership` 是主体加入租户的唯一权威关系；`ApplicationTenant` 控制应用在租户中的可用性。
- `Organization` 表示部门/组织树；可关联 tenant，但部门归属本身不自动产生角色。
- RESOURCE_DEFINITION scope 只表示对某个已注册资源类型/集合的授权，不表示业务数据库中的单条记录。
- 单条业务记录的 owner/member/shared-with 关系由业务应用本地保存并作为可信 ReBAC 属性提交 PDP；SSO 不存跨库业务记录外键。
- APPLICATION scope 必须等于 Role.applicationId；PLATFORM scope 只允许 SSO 控制面角色。

约束：
- 禁止自我授予高权限角色；授予者必须符合 DelegationPolicy 和分离职责规则。
- 有效期使用半开区间；按主体、角色、scope 防止重复/重叠有效分配，使用 exclusion constraint 或事务级串行化保护。
- 撤销更新状态和元数据，不物理删除 assignment。

### 8.5 DelegationPolicy

定义哪些角色可以授予哪些角色、适用 scope、是否允许委派/再委派、有效期和审批要求。默认不可委派；禁止通过低风险权限授予更高权限。

### 8.6 AuthorizationPolicy、PolicyVersion 与关系策略

AuthorizationPolicy 表示受控策略身份；PolicyVersion 保存不可变 typed condition AST/JSON、版本状态、审批元数据和摘要。PolicyActionBinding 将 PolicyVersion 绑定到明确 ResourceAction。

策略条件只允许 schema 定义的运算符与属性类型；禁止任意 JS、SQL、模板执行或 Prisma where 注入。ReBAC 关系类型（member/manager/shared-with 等）需定义方向、主体/对象类型和可信来源。策略评估失败、属性缺失或类型不匹配时 DENY。

资源 Creator 与唯一 Owner 是同一身份，由子应用在创建资源时从已验证的 subjectId 写入 ownerSubjectId；该字段不可变，不存在 Owner 转让或重新指定。owner 作为 OWNER 标准范围属性处理，不作为可变的普通 ReBAC 关系。其他维护者、负责人、成员、协作者等身份仍由子应用通过经审核的关系契约维护。

资源若采用组织归属，应分别保留 createdOrganizationId（创建时组织快照）和 currentOrganizationId（资源当前业务组织归属）。Owner 的组织成员关系变化不自动改变资源的 currentOrganizationId；资源组织归属变化属于独立业务/组织治理事实。

### 8.7 AuthorizationVersion 与撤权一致性

AuthorizationVersion 使用明确的版本域记录，而不是一个含义不清的全局计数器。至少覆盖 SUBJECT、SUBJECT_APPLICATION、APPLICATION、ROLE、MANIFEST、POLICY 等 scope；每条记录有稳定 scope key、单调递增 version、updatedAt。对主体在某应用中的角色分配变更，应在同一 SSO DB 事务中推进 SUBJECT_APPLICATION 与相关 ROLE 版本；应用级策略/Manifest 变更推进 APPLICATION/MANIFEST/POLICY 版本；账号删除推进主体全局版本。

第一阶段不引入 Redis，受保护请求每次实时查询 PDP，不缓存 ALLOW。PDP 决策应返回参与判定的版本向量或可校验的 aggregate authorizationVersion，且 decision 有很短的有效期。后续如引入缓存，缓存键必须包含 subject、session、app、manifest、resource/action、resourceId/属性摘要和全部相关版本；版本无法确认时拒绝。

撤权一致性语义必须明确：SSO 撤权事务提交后，**之后开始的 PDP 决策**必须看到新版本并 DENY；已经在撤权提交前取得 ALLOW 的在途请求，可能继续完成其本地业务事务。SSO 与业务数据库物理隔离，不存在普通跨库事务可以保证撤权与业务写入原子排序。高风险动作可要求短时 step-up/二次 PDP 检查，但仍需定义最后一次授权检查作为请求的授权线性化点。不得对外宣称撤权能回滚或取消已经开始的业务事务。

### 8.8 审批与授权变更

`ApprovalRequest` / `ApprovalDecision` 用于用户授权/撤权申请，以及明确配置为需要审批的用户发起流程。每个用户授权/撤权申请由一名有权限管理员审批，申请人不得自批；`ApprovalDecision.requestId` 只允许一个有效决定。管理员直接执行管理操作采用一名有权管理员单人执行，不创建等待第二管理员的审批流程。审批通过后由唯一 Authorization Service 在同一 SSO 数据库事务中重新验证 Subject、Tenant membership、Role/Permission 版本、typed scope、DelegationPolicy 和风险策略版本，再写入 RoleAssignment/权限例外、推进 AuthorizationVersion 并追加 AuditEvent。审批人数模型只允许 0（无需审批）或 1（单人审批），不得配置双人管理员审批。高风险管理员操作通过 step-up/MFA、理由、二次确认、冷却/通知和强化审计控制。

## 9. Audit 与 Outbox

### 9.1 AuditEvent

建议字段：
- occurredAt、eventId、recordedAt、schemaVersion；eventId 由独立 AuditEventIdentity 全局唯一登记，分区表主键/唯一约束按 occurredAt 分区键设计。
- actorType（SUBJECT/APPLICATION/SERVICE/SYSTEM）、actorSubjectId nullable FK、actorApplicationId nullable FK、serviceIdentityId nullable FK。
- targetSubjectId nullable FK、applicationId nullable FK、resourceActionId nullable FK、resourceId（业务对象标识，仅作为值，不跨库 FK）。
- eventType、operationKey、riskLevel、outcome、reasonCode、requestId、correlationId、policyVersion、authorizationVersion、manifestVersion、tenantId、sourceApplicationId、sourceEventId、streamId、streamSequence、previousHash、eventHash。
- metadataRedacted JSONB，只允许 schema 白名单中的脱敏字段。

禁止记录密码、OPAQUE 消息/record、恢复码、token、Cookie、client secret、私钥和原始敏感 body。Subject 逻辑删除不删除 AuditEvent；历史 actor/target 引用使用 RESTRICT/NO ACTION。

### 9.2 AuditOutbox 与跨应用审计接收

SSO 同库状态变更与 AuditEvent/Outbox 在一个 PostgreSQL 事务内提交。Outbox 支持 eventId 幂等、投递次数、下次重试时间、确认时间和失败状态。

Calendar 等业务库的事务不能与 SSO DB 原子提交。业务应用在本地业务事务中写入本地 outbox，再通过受认证 service identity/API 投递 SSO；SSO 按 `(sourceApplicationId, sourceEventId)` 去重并返回持久化 AuditIngestionReceipt，业务应用收到回执后标记已确认。事件必须带来源应用、requestId/correlationId、actor/subject、resource/action、结果和脱敏摘要；SSO 校验来源应用和幂等 ID，不能信任客户端直接上报的审计事件。

跨数据库不宣称原子性。若审计服务不可用，业务应用按事件风险等级决定阻断高风险操作或进入可靠 outbox 重试；具体策略需在实施前定级。



### 9.3 Audit Explorer 查询访问审计

Audit Explorer 不创建可变审计副本。管理员 list/read/export 操作都通过统一 AuditEvent 记录访问审计；查询访问事件至少包括 actorSubjectId、actorSessionId、tenantId/scope、queryRange、normalizedFilterDigest、resultCount、exportArtifactDigest（如适用）、outcome 和 requestId。查询结果只显示脱敏白名单字段。访问事件在当前查询结果形成后追加，避免把本次查询日志本身递归加入结果。Audit Explorer 使用只读 SELECT 数据库身份，统一审计接收/持久化服务使用受控最小权限身份追加事件；管理员/普通 API 角色均无 AuditEvent UPDATE/DELETE/TRUNCATE 权限。

## 10. 索引与唯一约束清单

至少评审以下约束：

| 实体 | 唯一约束/索引 |
|---|---|
| Subject | PK id；emailNormalized 按验证状态/规则部分唯一 |
| Tenant | tenantKey 唯一；status 索引 |
| Organization | (tenantId, organizationKey) 唯一；parentOrganizationId 索引 |
| OrganizationMembership | subjectId/organizationId/status/validity 索引；防重叠有效成员关系 |
| AuthSession | session token digest 唯一；subjectId/status/expiresAt 索引 |
| AuthDevice | subjectId/device key fingerprint 唯一；撤销状态索引 |
| Application | appKey 唯一 |
| ApplicationEnvironment | applicationId+environmentKey 唯一 |
| OIDCClient | clientId 唯一；environmentId/status 索引 |
| OIDCRedirectURI | clientId+kind+uri 唯一 |
| OIDCLoginTransaction | stateDigest 唯一；clientId/expiresAt/status 索引 |
| AuthorizationCode | codeDigest 唯一；clientId/subjectId/expiresAt 索引；单次消费状态 |
| OAuthGrant | clientId+subjectId+audience/status 索引 |
| RefreshToken | tokenDigest 唯一；familyId/generation 唯一；重放检测索引 |
| MfaPolicy | policyKey/status/version 唯一或查询索引；全局策略版本 |
| SubjectMfaPolicyOverride | subjectId 唯一或按有效期索引；操作者/状态索引 |
| SubjectMfaFactor | subjectId/factorType/status 索引；秘密仅加密存储 |
| StepUpChallenge | challengeDigest 唯一；subjectId/sessionId/expiresAt/status 索引 |
| ApprovalRequest | status/expiresAt/targetType 索引；payloadHash 唯一性按业务定义 |
| ApprovalDecision | requestId 唯一有效决定；审批人具备 scope 权限；禁止申请人自批；单人审批 |
| ClientCredentialVersion | clientId+version 唯一；kid/指纹按用途唯一 |
| ServiceIdentity | environmentId+serviceIdentityKey 唯一 |
| SigningKeyVersion | issuer+kid 唯一；purpose/status 索引 |
| ManifestVersion | applicationId+manifestVersion 唯一；每 app 一个 ACTIVE 版本；(id, applicationId) 复合唯一 |
| ManifestResourceSnapshot | manifestVersionId+resourceActionId 唯一；复合键包含 applicationId |
| ResourceDefinition | applicationId+resourceKey 唯一；(id, applicationId) 复合唯一 |
| ResourceAction | resourceDefinitionId+actionKey 唯一；(id, applicationId) 复合唯一 |
| ResourceBinding | manifestVersionId+bindingKind+bindingKey 唯一；同版本 method+route/action 冲突检查 |
| AttributeDefinition | resourceDefinitionId+attributeKey 唯一；复合逻辑引用（非物理外键） 校验 applicationId |
| Permission | applicationId+permissionKey 唯一；applicationId+resourceActionId 唯一；(id, applicationId) 复合唯一 |
| Role | applicationId+roleKey 唯一；(id, applicationId) 复合唯一 |
| RoleAllowedScope | roleId+scopeType 唯一；复合逻辑引用（非物理外键） 校验应用命名空间 |
| RolePermission | roleId+permissionId 唯一；复合逻辑引用（非物理外键） 强制 Role 与 Permission 同 app |
| RoleAssignment | subjectId/roleId/scope/status/validity 查询索引；typed scope 标量逻辑引用；防重叠有效授权 |
| PolicyVersion | policyId+version 唯一；当前 ACTIVE 版本部分唯一 |
| AuthorizationVersion | scopeType+scopeKey 唯一；单调递增版本 |
| AuditEvent | eventId 全局幂等；occurredAt、tenant、actor、app、operation/risk、target、requestId 索引；不可变 |
| AuditEventIdentity | eventId PK；sourceApplicationId+sourceEventId 唯一；payloadHash 索引 |
| AuditIngestionReceipt | sourceApplicationId+sourceEventId 唯一；receivedAt/result 索引 |
| AuditOutbox | eventId 唯一；status/nextAttemptAt 索引 |

时间范围、防止有效期重叠、typed scope CHECK、复合逻辑引用由应用服务在同一事务中校验；可用 UNIQUE、CHECK 和索引表达数据库局部不变量，不得创建物理外键或模拟外键 Trigger。

## 11. 逻辑引用与删除策略

- Subject、Application、Role、Permission、ResourceDefinition、ManifestVersion、PolicyVersion、AuditEvent 等历史核心实体默认 ON DELETE RESTRICT / NO ACTION。
- RolePermission、ResourceBinding 等关联优先显式停用；若未来允许物理清理，必须证明不影响审计、授权历史或不可变版本。
- 不对 Subject、Application、Role、ManifestVersion、AuditEvent 使用级联删除。
- 逻辑删除、撤权、停用和撤销通过状态和时间戳表达。
- 不建立 SSO 表到 Calendar/Project/Finance 业务表的 FK，也不建立反向 FK。

## 12. 与子应用数据库的边界

Calendar 数据库保留 CalendarSettings、CustomFestival、ChinaFestival、StatutoryRuleSet、AnnualHolidaySchedule 等业务模型。原 User.id 值迁移为稳定 subjectId，保留每一行原值；importedById 等历史操作者引用同样保留。

业务库可维护本地业务关系（项目成员、资源 owner、共享关系），但这些关系事实由服务端 PEP 提供给 SSO PDP，不能把本地关系复制为 SSO 的第二套角色/权限真相。跨应用共享关系需先定义受认证、版本化的关系查询契约，再评估独立关系授权引擎。

## 13. Drizzle Schema 与授权领域评审门槛

1. 对照现有全部 18 个 SSO Drizzle table 和 migration SQL，逐项映射，保留复合逻辑引用（非物理外键）、purpose 约束、唯一性和恢复状态机。
2. 为新增 OIDC code/grant/refresh token、MFA factor、step-up、approval、manifest snapshot 等实体建立独立迁移设计，不把概念实体误当成现有表。
3. 对每个表确定 UUID/稳定 key、nullability、状态机、时间字段和版本语义。
4. 用复合逻辑引用（非物理外键） 实际强制 Role/Permission/ResourceAction/Application 的同 app 关系，并对错误跨 app 组合写数据库集成测试。
5. RoleAssignment scope 采用 typed nullable FK + CHECK；不使用未经数据库约束的自由多态 scopeId。
6. 明确 Tenant 与 Organization 的语义；单条业务记录授权留在应用本地 ReBAC 关系中。
7. 明确 Manifest 稳定资源身份、版本快照和 Binding 的复合逻辑引用及同应用/同版本事务校验。
8. 明确 ABAC typed condition schema 和 ReBAC 关系来源，不实现任意执行表达式。
9. 明确 AuthorizationVersion 版本域、撤权线性化点、在途请求语义和缓存策略。
10. 明确 AuditEvent 追加式权限边界、来源应用幂等、保留策略、归档和敏感字段白名单。
11. 明确用户授权申请的单人管理员审批、管理员直接操作单人执行、风险策略和事务边界。
12. 对 Subject 逻辑删除、Session/Device/MFA 撤销和所有子应用 Subject 引用保留做集成验收。
13. 对数据库级联规则做 schema/migration 检查；核心历史表不得出现误删级联。
14. 使用隔离 SSO 测试 PostgreSQL 验证复合约束、并发角色授予/撤销、OIDC code/token 重放、Refresh Token reuse、MFA 重放、审批并发和 outbox 幂等；绝不连接生产数据库。

## 14. 当前不做

- 本阶段不创建 Drizzle Schema 或 migration。
- 不执行任何生产数据库操作。
- 不改变生产认证方式、OPAQUE 开关或密钥部署。
- 不引入 Redis、OpenFGA、SpiceDB、OPA、KMS/HSM 作为首期强依赖。
- 不运行 OPAQUE 1.1.0 压力测试。
- 不把概念 ER 图误称为已实施数据库结构。


## 用户确认的首期领域约束补充（2026-12-22）

以下约束是 ER 模型进入 Drizzle Schema 前的正式输入：

### Tenant 首期启用

- Tenant 是首期实体，不得只作为 nullable 字段或未来预留。
- Subject 的 TenantMembership 是首期正式实体：Subject 可加入多个 Tenant，成员状态/有效期/加入离开审计均需持久化；同一 Subject 最多一个 ACTIVE 默认 Tenant，当前 Tenant 由服务端会话维护。
- Organization/Department 独立于 Tenant。组织必须属于明确 Tenant；部门不是 Tenant，组织成员关系不自动授予平台或应用管理员权限。
- Application 的可用范围、RoleAssignment scope、授权策略和 PDP 输入必须带有可验证的 Tenant 上下文。所有 tenant-owned 唯一键应将 tenantId 纳入唯一性边界；跨租户关联使用标量 ID，并由所属服务事务验证 Tenant 归属和状态；不得创建物理外键。
- PLATFORM scope 仅适用于 SSO 控制面专用角色。平台管理员跨租户动作必须由独立平台权限显式允许并审计；不把平台角色自动映射为业务应用角色。

### Subject 逻辑删除、资料保留和恢复

- Subject 逻辑删除不执行物理删除；邮箱、昵称、头像等个人资料永久保留。
- Subject 必须有可审计的 lifecycle 状态/时间字段，区分 ACTIVE、DISABLED、DELETED 等语义；DELETED 不允许登录、恢复 Session、签发 OIDC code/token 或获得 PDP ALLOW。
- 恢复账号时恢复同一 Subject ID，不创建新主体，不改写任何业务应用中的 Subject 引用。
- 个人资料永久保留不意味着删除后继续开放读取；访问必须由专门的恢复/平台管理权限保护，并记录审计。
- Subject、审计事件、凭据安全历史及业务应用 Subject 引用不得通过 FK CASCADE 删除。新 Schema 对关键身份和审计引用使用 RESTRICT/NO ACTION。

### 永久审计

- AuditEvent 不设置自动 TTL 删除；数据库权限层禁止应用身份 UPDATE/DELETE。
- AuditEvent 仍应保留事件类型白名单、字段级脱敏和禁止写入 secret/token/OPAQUE payload 的规则。
- 若引入归档，归档是可检索的持久保留层，不是删除源事件的许可；需定义不可篡改/可验证完整性、独立副本、备份恢复和访问审计。
- ApprovalRequest/ApprovalDecision、账号删除/恢复、Tenant 生命周期、跨租户操作、授权变更和审计归档访问均须进入审计模型。

### Token 与首期 OIDC Client

- 首期只支持服务端 confidential Web BFF Client，不建纯 SPA/public client 的首期路径。
- ID Token 为签名 JWT；Access Token 为短有效期 JWT；Refresh Token 为 opaque rotating token，服务端仅保存摘要并检测重放。
- API 不能仅凭 JWT claims 决定业务权限；每次受保护请求调用 PDP，失败时 fail closed。

### 高风险操作与单人执行

- 管理员直接执行所有管理操作采用单人执行，不要求第二名管理员审批；高风险操作通过 step-up/MFA、理由、二次确认、冷却/通知和增强审计控制。
- 用户授权/撤权申请由一名有权限管理员审批，申请人不得自批；审批决定和执行结果必须永久审计。
- 审批通过和实际执行必须可关联，执行前校验审批未撤销、未过期且目标版本/参数未变化；变更参数变化时重新审批。

### 可用性与恢复基线

- 部署目标为单区域多实例；数据库自动备份和 PITR；必须定期执行恢复演练并保存演练审计。
- RTO/RPO 数值、备份频率、PITR 窗口、实例数和恢复演练周期作为实施参数另行确定，不在本 ER 文档中臆定。


## 注册治理、临时凭据与用户授权申请（ER 增量，2026-12-22）

以下为逻辑模型要求；落地时应与现有模型命名和复合约束统一，不代表 Drizzle Schema 已实施。

### 注册策略与申请

- `SystemSetting`（或等价强类型配置模型）保存全局 `selfServiceRegistrationEnabled` 与 `selfServiceRegistrationApprovalRequired`；修改需权限校验、版本号和 AuditEvent。
- `RegistrationApplication` 记录注册来源、邮箱规范化值、Tenant 目标、邮箱验证状态、申请状态、创建/过期时间及幂等标识。唯一性和重试策略必须防止并发重复开户。
- `RegistrationReview` 记录审核决定、审核主体、理由分类、时间和申请版本；审核拒绝触发安全邮件通知，但内部备注不进入邮件。
- 个人注册关闭时，后端创建接口必须拒绝；开关变化与已存在申请之间按显式状态规则处理，不自动批准历史待审申请。

### 管理员开户与 OPAQUE 升级

- `UserProvisioning` 记录 ADMIN_CREATED 来源、创建管理员、目标 Tenant/组织、开户状态和邮件投递关联。
- `TemporaryCredential` 仅存 Argon2id 哈希、credential version、expiresAt、consumedAt、revokedAt 和失败计数/锁定状态；禁止保存明文。
- `CredentialUpgradeTransaction` 绑定 subjectId、temporaryCredentialId、credentialVersion、认证事务、OPAQUE registration transaction、expiresAt、consumedAt；并发消费必须由数据库唯一约束/条件更新保证单赢家。
- 临时凭据过期后只能由有权限管理员重新签发；重新签发在同一事务中撤销旧凭据。首次临时密码认证只能进入 OPAQUE 升级，不创建普通长期登录会话。
- 邮件通过事务 Outbox 投递；Outbox payload 应避免长期持久化明文临时密码。若投递设计短暂需要机密载荷，必须采用一次性 envelope encryption、严格 TTL/访问控制并在投递后销毁密文密钥；优先采用可验证的短时交付设计。

### 用户授权申请与目录

- `AuthorizationChangeRequest` 记录申请主体、目标 Subject、Tenant、申请类型（GRANT_ROLE/REVOKE_ROLE/GRANT_PERMISSION/REVOKE_PERMISSION）、Role/Permission、scope、理由、状态、审批结果、版本和时间。REVOKE_PERMISSION 批准后创建 SubjectPermissionOverride DENY；REVOKE_ROLE 批准后撤销对应 RoleAssignment。
- `AuthorizationChangeDecision` 或统一 `ApprovalRequest/ApprovalDecision` 关联申请与审批人；申请人不得自批。批准与 RoleAssignment 变更必须在同一 SSO 数据库事务中提交，并记录变更前后状态。
- 用户提交 GRANT/REVOKE 请求不直接写入或撤销 RoleAssignment，也不直接创建 SubjectPermissionOverride；只有批准后的授权执行事务才改变有效授权。单项 Permission 撤销创建 DENY Override，不删除共享 RolePermission。
- 用户可读的权限目录从已发布 Resource Manifest/Role/Permission 生成视图；必须按公开可见性过滤，不能暴露内部策略代码、敏感属性条件或管理专用资源。
- 我的权限视图基于当前有效 RoleAssignment、RolePermission、scope 和 PDP 结果生成；必须显示 Tenant/组织/资源范围，不能仅按角色名称推断用户实际拥有全部权限。

### 管理员开户时显式授权

- 管理员创建用户时可在同一流程选择多个 RoleAssignment；没有选择时不生成任何业务角色分配。
- 每个 RoleAssignment 仍校验管理员对目标 Tenant、应用和 role scope 的分配权限；超出管理员可委派范围时拒绝或进入更高权限审批。
- 用户创建与每项角色分配应分别留痕；管理员在开户流程中显式授予角色仍由一名有权管理员执行，并按风险策略要求 step-up/理由/确认，不增加第二名管理员审批。


## 管理审计、操作风险策略与用户授权申请（已确认，2026-12-22）

本节为 ER 中审批、审计和注册策略实体的补充约束，并取代早期双人审批建议。管理员人力有限，管理员直接执行操作采用单人执行；不要求第二名管理员审批。

### 建议实体与关系

- **AuthorizationChangeRequest**：用户提交的授权变更申请。字段至少包括 subjectId、requestType（GRANT/REVOKE）、applicationId、roleId/permissionId（按申请类型约束）、typed scope、reason、status、submittedAt、resolvedAt、createdAuthorizationVersion。申请本身不改变 RoleAssignment。
- **ApprovalRequest / ApprovalDecision**：承载需要审批的用户授权申请及其他明确配置为需审批的工作流。当前授权/撤权申请由一名具备审批权限的管理员作出决定；ApprovalDecision 对 requestId 保留唯一有效决定，并记录 approverSubjectId、decision、reason、时间和策略版本。申请人不得审批自己的申请。
- **OperationRiskPolicy**：风险策略定义及版本，包含风险级别、step-up/MFA 要求、理由要求、二次确认、冷却期、通知策略、审计级别，以及用户发起请求是否需要管理员审批等可配置属性。
- **OperationRiskBinding**：将稳定 operationKey（与 ResourceAction/resource action key 对应）绑定到风险策略版本；支持全局默认策略和明确的操作级覆盖，但不支持 Tenant 级覆盖。
- **AuditEvent**：继续作为统一权威审计事件表；管理员操作、用户授权申请、审批、策略修改、审计读取/导出均写入该表。不要另建可绕过 AuditEvent 的管理员日志表。

### 约束与事务语义

- 用户的 GRANT/REVOKE 申请只创建 AuthorizationChangeRequest，不创建/删除 RoleAssignment。
- 批准时重新验证申请人 Subject 状态、目标 Tenant、角色/权限版本、scope、管理员当前委派/审批权限和策略版本；随后由唯一 SSO Authorization Service 执行 RoleAssignment 变更。
- 审批决定和授权变更应具备幂等键/唯一约束，防止重复点击、并发审批或重放产生重复授权。
- 用户申请审批人数固定为一名授权管理员；申请人自批禁止。拒绝、撤回、过期、撤销审批和执行失败均保留状态及审计。
- 管理员直接执行操作由一名有权管理员完成，不要求另一管理员批准。高风险策略可要求执行前 step-up/MFA、原因、二次确认、冷却期和通知。
- 审批人数只允许 0 或 1；管理员直接执行操作为单人执行（不创建第二审批任务），用户授权/撤权申请为一名管理员审批。
- 风险策略变更必须带版本号，写入 AuditEvent，并在变更事务中推进授权/策略版本，确保新请求使用新策略。
- 永久审计不配置 TTL；AuditEvent 的 UPDATE/DELETE 权限仅保留给受控数据库维护角色之外的主体均禁止，归档保留可验证完整性证明。

### 全局注册策略

个人注册是否开放、是否需要审核由 SSO 全局配置控制，所有 Tenant 共享同一配置。ER 不增加 TenantRegistrationPolicy 或租户级 override 关系。Tenant 仍然参与成员资格、授权 scope 和 PDP 隔离，但不参与注册政策选择。


### 首期风险操作目录与策略默认值（ER 策略基线）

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


## 15. 管理员只读审计查询与 ER 全面复审结论（2026-12-22）

本节是本轮完整复审的规范性补充；若前文仍有与本节或用户已确认决策冲突的旧描述，以本节及对应决策为准。复审是概念模型静态审查，不是 Drizzle Schema 实施或数据库运行验证。

### 15.1 管理员审计查询中心（只读）

- SSO 管理后台提供 Audit Explorer：仅查询、筛选、查看详情；可单独授权导出。不得提供修改、删除、覆盖、补写或手工伪造审计事件的管理界面/API。
- 建议资源权限：`sso.audit.events` 的 `list`、`read`、`export`；查看与导出分开授权。任何管理员角色不因其管理员身份自动获得全局审计读取权。
- 租户管理员仅能查询其被授权 Tenant 范围内的事件；平台审计角色只有在显式授予 PLATFORM scope 时才能跨 Tenant 查询。查询 API 必须由服务端执行 Tenant/Scope 过滤，不能信任浏览器传入的 tenantId 或任意 SQL/JSON path。
- 支持按时间范围、actor Subject/类型、Tenant、来源 Application/Service、operationKey/eventType、风险等级、结果、target 类型/ID、requestId/correlationId 等过滤；敏感字段仅显示 schema 白名单脱敏字段。使用 keyset/cursor pagination，限制最大时间跨度、结果量和导出大小。
- 审计查询本身属于管理员敏感读取操作：每次查询、详情读取和导出都向同一 AuditEvent 追加审计事件，记录操作者、会话、授权 scope、查询时间范围、规范化过滤条件摘要、结果数、导出任务/文件摘要和结果。不要把查询结果中的敏感内容复制进查询访问事件。查询访问事件在本次结果快照生成后追加，避免递归结果集。
- 审计查询访问事件只能追加，不能改变被查询的历史事件。管理员查询 API 使用 SELECT-only 数据库身份；审计写入由统一 PEP/审计执行管线触发，并由受控中央 ingestion/persistence path 完成；子应用通过本地事务 Outbox 可靠投递。业务/管理 API 身份不得对 AuditEvent 执行 UPDATE、DELETE 或 TRUNCATE。
- 数据库层撤销普通应用/管理 API 对 AuditEvent 的 UPDATE/DELETE/TRUNCATE 权限，并以触发器/受控写入接口作为纵深防护。数据库超级用户仍属于信任边界，必须通过独立归档副本、完整性校验和运维访问审计检测越权篡改。
- AuditEvent 建议字段补齐 schemaVersion、tenantId、sourceApplicationId、operationKey、riskLevel、actorSessionId、actorTenantMembershipId、targetType、targetId、sourceEventId、eventHash、previousHash、streamId/streamSequence 或等价完整性字段。actor 类型必须与 Subject/Application/ServiceIdentity 标量 ID 组合一致，并由统一审计接收端验证；system actor 使用明确 system identity，不允许伪装普通 Subject。
- AuditEventIdentity（或 AuditIngestionReceipt 的全局唯一部分）保存 eventId PK、sourceApplicationId、sourceEventId、payloadHash、firstReceivedAt、auditEventOccurredAt/partition locator，保证分区 AuditEvent 的全局幂等去重。AuditEvent 分区键若为 occurredAt，则分区表 UNIQUE/PK 必须包含 occurredAt，不能错误假设 eventId 单列可全局唯一。
- AuditIngestionReceipt 保存 sourceApplicationId、sourceEventId、payloadHash、receivedAt、result、auditEventId/partition locator；UNIQUE (sourceApplicationId, sourceEventId)。仅认证的来源 Application/ServiceIdentity 可提交本应用事件，重复 eventId 且 payloadHash 不同必须拒绝并告警。
- AuditOutbox 仅用于 SSO 本地事务内可靠派发；子应用各自维护本地 outbox。跨库接收回执不意味着跨数据库原子事务。
- 哈希链按明确 streamId 分片，每个 stream 使用单调 sequence 和受控并发追加；eventHash 覆盖规范化事件字段与 previousHash。检查点定期签名并外部归档，避免全局单链成为写入热点或并发竞态。
- 永久保留不设置 TTL。若按 occurredAt 分区，需注意 PostgreSQL 分区表的 UNIQUE/PRIMARY KEY 必须包含分区键：全局 eventId 幂等由独立不分区 AuditEventIdentity/Receipt 表保证，或采用其他数据库可验证的全局去重方案。分区不得作为删除历史事件的理由。
- 哈希链/签名检查点应按可并发写入的明确 stream/partition 建模；避免无序并发导致 previousHash 竞态。定期将签名检查点和事件归档到独立、不可变/WORM 保留层，备份与 PITR 不替代独立归档。密钥轮换和完整性验证过程也需审计。
- 跨应用审计通过受认证 ServiceIdentity + Outbox/Receipt 接入；源应用只能提交自身事件，不能代表其他应用或伪造 SSO actor。每个 sourceApplicationId+sourceEventId 幂等；AuditIngestionReceipt 保存接收状态/摘要，防止重复摄入。

### 15.2 完整 ER 复审发现与修正项

**P0：必须在 Drizzle Schema 前修正**

1. **TenantMembership 先前只有增量提及，没有完整实体定义。** 已补充 TenantMembership、单一默认 Tenant 约束、OrganizationMembership 复合租户归属和 ApplicationTenant；Subject 可以属于多个 Tenant。
2. **RoleAssignment 缺少所有非平台授权的 Tenant 上下文。** 已要求 tenantId + Subject TenantMembership 复合约束；Organization/tenant/resource/application scope 均校验同一 Tenant；PLATFORM scope 单独约束。
3. **审计只读查询权限与审计事件不可变性此前未落入 ER。** 已补充只读查询资源权限、租户范围过滤、查询/详情/导出访问审计、SELECT-only 查询身份、受控中央审计接收路径和数据库 UPDATE/DELETE/TRUNCATE 防护。
4. **旧审批章节仍残留双人审批描述。** 已将模型基线统一为：管理员直接操作单人执行；用户授权/撤权申请由一名管理员审批；不配置第二名管理员审批。
5. **首期 OIDC Client 仍允许 PUBLIC 类型，Access Token 仍保留 opaque 分支。** 已收敛为仅 CONFIDENTIAL Web BFF、JWT ID Token、短期 JWT Access Token、opaque rotating Refresh Token。

**P1：需要在 Drizzle Schema 设计/实施前完成**（已确认的产品语义不再列为待决策）

1. **单项 Permission 撤销语义已确认并纳入模型。** 新增 SubjectPermissionOverride，仅允许 DENY，按 Subject、Permission 和 typed scope 生效；经一名有权管理员审批后写入，PDP 显式 DENY 优先。它不修改共享 RolePermission，也不撤销同一 RoleAssignment 的其他权限。
2. **注册目标 Tenant 的准入方式已确认。** 自助注册用户从 SSO 返回的 ACTIVE Tenant 清单中勾选一个或多个；管理员开户由管理员从同一清单选择。后端重新验证 Tenant ID 和状态；全局注册审核策略统一适用，不提供租户级注册政策；TenantMembership 不自动授予应用权限。
3. **Subject 邮箱唯一性与恢复后的邮箱占用规则。** 已确认 emailNormalized 全局唯一，包括 DELETED Subject；邮箱作为产品逻辑用户标识，Subject ID 仍是内部主键和跨服务引用。邮箱变更必须验证并审计。
4. **OIDC nonce 存储语义。** nonce 不是登录凭证，只有 digest 无法在签发 ID Token 时原样放入 nonce claim；建议将 nonce 作为短期交易数据加密/受限存储，state 仍保存 digest，或以可安全恢复的方式存储 nonce。必须绑定 client、redirect URI、PKCE S256、浏览器 BFF transaction 和 AuthorizationCode。
5. **OAuthGrant/RefreshTokenFamily/RefreshToken 复合完整性约束。** family 必须与同一 subject/client/grant 一致；parentTokenId 必须属于同一 family；generation 唯一、递增；旧 token 消费和新 token 创建原子提交；检测重放时撤销整个 family。


6. **管理员开户邮箱验证状态缺少专用挑战实体。** 管理员开户已确认必须由用户完成邮箱所有权验证；应新增 EmailVerificationChallenge（仅 token digest、subjectId、purpose、expiresAt、consumedAt、attempt counters），并与 UserProvisioning/TemporaryCredential/CredentialUpgradeTransaction 关联。用户完成邮箱验证和 OPAQUE 升级前，账号保持 PENDING_ACTIVATION，不能进入正常应用会话。
7. **管理员开户邮件与临时密码交付。** EmailOutbox 不得长期保存明文临时密码；短时 envelope encryption、一次性解密材料、严格 TTL 和发送后销毁必须形成明确状态机。邮件发送失败时不得误标凭据已交付。
8. **授权变更审批与 RoleAssignment 原子关系。** AuthorizationChangeRequest 应与 ApprovalRequest 形成 1:1 或明确一对多关系；批准、执行、RoleAssignment 变更、AuthorizationVersion 和 AuditEvent 必须在同一 SSO DB 事务中提交，或用明确状态/outbox 处理非原子外部副作用。
9. **审计完整性与查询性能。** 需要确定事件 schema/version、eventId 全局幂等、分区唯一约束、hash-chain 并发策略、归档检索方式、索引/分区保留和独立副本。永久保留意味着分区归档但不删除。
10. **跨应用审计可靠性。** 增加接收回执/去重实体或等价机制，记录来源应用、sourceEventId、摘要、接收时间和处理状态；跨库不能声称原子提交。
11. **MFA/Step-up 与管理员风险策略。** 将风险策略版本快照记录在操作事件；审批人对高风险用户申请执行 step-up。管理员直接操作仍单人执行，不因风险级别变成双人审批。

**P2：实施阶段需定义**

1. Audit Explorer 的查询时间跨度、每页上限、导出大小、速率限制、脱敏显示、审计查询访问日志字段和归档检索 SLA。
2. 审计归档的具体 WORM/对象锁技术、密钥管理、检查点频率、RTO/RPO 和恢复演练周期。
3. ApplicationTenant 停用时现有 OAuthGrant、RoleAssignment、RefreshTokenFamily 的统一撤销/冻结策略。
4. Tenant 关闭、合并（如未来支持）、成员移除和默认 Tenant 切换的状态机；首期不自动合并历史主体或改写跨应用 Subject 引用。
5. Manifest Overview component 注册与 Web Component artifact provenance 的版本/哈希/来源字段，确保 Dashboard 只加载已审核应用发布的组件。

### 15.3 当前审查结论

当前 ER 已纳入本轮已确认的单项 Permission DENY Override、注册用户选择 Tenant、管理员开户选择 Tenant，以及邮箱全局唯一标识规则。剩余实施级审查重点为 OIDC nonce 存储、Refresh Token 复合约束、邮件临时秘密交付、审计分区与完整性链等；本轮不代表 Drizzle Schema 或数据库迁移已实施。当前审查只基于架构文档与现有 Drizzle Schema 的静态检查，不包含生产数据库 introspection、迁移演练、代码实现或运行时测试。
