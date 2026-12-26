# SSO 安全架构总纲

> 本文的身份、认证和安全控制要求必须与全局授权审计执行管线、多阶段授权框架共同实施；全局入口见 [PLATFORM-ARCHITECTURE-STANDARDS.md](../architecture/PLATFORM-ARCHITECTURE-STANDARDS.md)。不得在 SSO 之外建立平行的子应用鉴权/审计体系。


> 状态：架构设计稿，作为 SSO 数据模型、OIDC 接入、授权 SDK/PEP、应用接入和安全验收的约束。本文不代表相关代码、数据库表或安全控制已经实施。

## 1. 目标与安全原则

SSO 是多子应用平台的统一身份、信任、授权和审计控制面。安全设计遵循最小权限、默认拒绝、纵深防御、职责分离、可审计和失效关闭。

核心边界：

- SSO 是 Subject、认证凭据、设备、会话、OIDC Client、应用注册、资源注册、授权分配、PDP 决策和平台审计的权威数据所有者。
- 每个业务应用拥有独立业务数据库；不访问 SSO 数据库，不建立跨库外键。
- 应用声明资源和执行绑定；SSO 审核并管理注册、角色权限关系和授权决策。
- 业务应用提供可信业务属性/关系，并通过服务端 PEP 执行授权；业务应用不得自行授予权限或绕开 SSO 决策。
- 前端授权视图只用于显示和交互；所有服务端 API、Server Action 和数据访问入口独立执行授权。
- 账号逻辑删除保留不可变 Subject ID 和所有子应用中的历史引用，不级联删除、不改写、不匿名化。
- 第一阶段 Dashboard Renderer 仅采用 Web Components + Shadow DOM；Shadow DOM 不是 JavaScript 安全边界，组件来源必须受信任和审核。

## 2. 威胁模型与信任边界

### 2.1 主要保护资产

- Subject 身份、认证凭据、OPAQUE 状态、MFA 因子、恢复材料。
- Session、Device、SecureChannel 和账户生命周期状态。
- OIDC Client、授权码、ID Token、Access Token、Refresh Token。
- OIDC 签名私钥、OPAQUE 服务端密钥、设备密钥及其他用途密钥。
- Application Registry、Resource Manifest、Role、Permission、RoleAssignment、AuthorizationPolicy。
- 业务数据中的 ownerSubjectId、tenantId、敏感字段和审计关联。
- AuditEvent、密钥操作记录和安全事件。

### 2.2 主要威胁

- 凭据窃取、钓鱼、会话劫持、令牌重放和 Refresh Token 重用。
- OAuth/OIDC redirect、audience、issuer、nonce、state、PKCE 验证错误。
- 跨应用令牌混用、客户端冒充、服务身份凭据泄露。
- 越权提权、角色/权限配置错误、跨租户访问、BOLA/IDOR、字段级越权。
- 撤权延迟、缓存陈旧、PDP 不可用时错误放行。
- Manifest 投毒、恶意或被篡改的概览组件、依赖供应链攻击。
- 审计缺失、审计伪造或敏感凭据进入日志。
- 密钥泄露、错误轮换、用途混用和恢复失败。

### 2.3 信任边界

1. 浏览器是不可信环境；不能信任客户端传入的 subjectId、role、ownerSubjectId、tenantId 或权限布尔值。
2. SSO 服务端是身份和授权事实的权威来源；只有经过认证的应用服务端 PEP 可以请求 PDP。
3. 业务应用服务端是其业务数据属性/关系的权威来源；PDP 不直接访问业务数据库。
4. 子应用的 Web Component 在 SSO 页面内运行，第一阶段视为受信任代码；必须审核来源、版本、摘要和依赖。
5. SSO 与各应用的 PostgreSQL server/cluster、凭据、备份恢复域物理隔离。

## 3. 身份认证与账户生命周期

- OPAQUE 是 SSO 内部的密码认证协议；业务应用不自行实现 OPAQUE。
- MFA、设备登记、恢复流程、Session、SecureChannel 和 credentialVersion 统一由 SSO 管理；MFA 支持平台全局策略和管理员按用户强制开关，用户不能自行关闭管理员要求的 MFA。
- 首期 TOTP 在密码步骤成功后按全局/用户策略要求执行；TOTP secret 加密保存，恢复码只保存摘要，并防止时间步重放。
- 登录、恢复、设备变更、凭据变更和高风险操作按风险要求执行 step-up authentication。
- 账号停用、逻辑删除、单应用授权撤销是不同状态和操作，分别建模、分别审计。
- 逻辑删除保留 Subject 记录和不可变 ID；禁止登录、授权码/令牌签发、Session 恢复和新授权决策；按删除状态机撤销活动会话。所有子应用的原始 Subject 引用保持不变。
- 账户恢复不得通过邮件验证单独获得超出流程设计的完整控制权；恢复后沿用原 Subject ID。

## 4. OIDC、OAuth 2.0 与 JOSE

### 4.1 协议基线

- 业务应用采用 OIDC Authorization Code Flow + PKCE，PKCE 使用 S256。
- 精确登记 redirect URI、post-logout redirect URI、issuer、audience 和允许的 scope。
- Authorization Code 短时、单次消费，并绑定 client、redirect URI、PKCE challenge 和 OIDC transaction。
- 严格校验 state、nonce、issuer、audience、签名、有效期及适用的 token type。
- 每个应用、环境使用独立 client_id、凭据、redirect URI 和 audience；禁止 DEV/STAGING/PRODUCTION 共用生产密钥。
- 首期 Web 子应用默认采用服务端 confidential BFF client：Authorization Code 在服务端兑换，浏览器只持有应用自己的 Secure/HttpOnly/SameSite Session Cookie；不把长期 Access/Refresh Token 放入浏览器、localStorage 或 Web Component 上下文。public client 需另行评估批准。
- SSO AuthSession 与每个子应用的 ApplicationSession 是不同会话域；子应用维护自己的服务端 Session，不共享 SSO Cookie，也不访问 SSO 数据库。
- OIDC 登录成功不代表获得应用全部业务权限；应用访问权和每个 resource/action 权限分别检查。

### 4.2 JOSE 使用边界

推荐使用维护中的 `jose` npm 库统一处理 JWS/JWK/JWKS/JWT：SSO Provider 负责签名和 JWKS 发布，SDK 的服务端入口负责验证；浏览器权限视图入口不应引入服务端密钥或不必要的令牌验证依赖。业务应用优先通过 SSO SDK 验证令牌，不自行复制密码学逻辑。`jose` 只负责令牌密码学验证/签名，不负责 RBAC、ABAC、ReBAC 或 PDP 决策。

- ID Token 使用 OIDC 规定的签名 JWT。
- Access Token 可在签名 JWT 与不透明令牌间按撤销和部署需求选择；不得为使用 JWT 而强制所有令牌 JWT 化。
- Refresh Token 使用高熵不透明随机值，服务端只保存安全摘要/状态，采用轮换和重放检测。
- JWE 暂不启用，除非存在明确的令牌内容保密需求。
- 算法使用服务端白名单；拒绝 none 和不受支持/不匹配的算法。
- 校验 iss、aud、exp、nbf、iat、nonce、azp（适用时）、typ/用途和 client 绑定。
- ID Token 不得当作 API Access Token；不同 token type、audience 和用途严格隔离。

### 4.3 令牌撤销与防重放

- Authorization Code 单次消费；检测重复兑换。
- Refresh Token rotation，检测旧 token 再次使用；检测到重放时撤销关联 token family 并审计。
- Access Token 生命周期保持短；敏感 API 仍通过 PDP/Session/授权版本检查即时状态，不能仅凭 JWT 内嵌角色授权。
- 撤权事务在 SSO 数据库提交后，之后开始的 PDP 决策必须读取新版本并拒绝；已在撤权提交前取得 ALLOW 的在途请求可能完成当前业务事务。物理隔离的 SSO/业务数据库不存在普通跨库事务可原子取消在途写入。高风险操作可增加短时 step-up/提交前二次 PDP 检查，但必须明确最后一次授权检查的线性化点。
- 第一阶段不缓存 ALLOW；如后续引入缓存，必须绑定完整授权版本向量并可失效。版本无法确认时 fail closed。
- DPoP 或 mTLS sender-constrained token 作为高风险场景的后续增强，不作为第一阶段所有 API 的硬依赖。
- 不将长期 token、client secret 或服务端密钥放入 localStorage 或浏览器 bundle。

## 5. Session、Cookie 与设备安全

- SSO 维护自身认证 Session；每个业务应用维护独立的本地 BFF/ApplicationSession。二者通过 OIDC code/token 契约关联，不共享数据库、Cookie 或会话表。
- Web 应用优先采用服务端 BFF/session 模式；浏览器 Cookie 使用 Secure、HttpOnly、适当的 SameSite 策略，并实施 CSRF 防护和 Origin/Fetch Metadata 校验。
- Cookie 不承载可被客户端脚本读取的长期 Refresh Token。
- Session 具备 idle timeout、absolute lifetime、credentialVersion、设备绑定和撤销状态。
- 支持当前设备/历史设备查看、单设备登出、指定设备撤销、全部设备登出和强制下线。
- 新设备、异常登录、恢复完成、凭据/MFA 变更和高危管理操作可触发通知。
- 高风险操作要求近期 step-up，后端验证认证时间、认证强度和有效期；前端提示不能代替服务端验证。
- 账号逻辑删除、主体停用、凭据版本变更和安全事件按策略撤销相关 Session。

## 6. 统一混合授权模型

采用 RBAC + ABAC + ReBAC，不将授权简化为全局 ADMIN/USER，也不把角色膨胀作为动态条件的替代方案。

### 6.1 粗细结合的授权治理

**授权管理集中、业务资源定义分散、授权执行分布式。**

SSO 统一管理：
- 平台身份、组织/部门关系及其生命周期。
- PLATFORM 与 APPLICATION 角色；角色分配及 PLATFORM/APPLICATION/ORGANIZATION/TENANT/RESOURCE_DEFINITION scope。
- 应用注册、资源/动作注册、Manifest 审核和版本。
- Permission、RolePermission、RoleAssignment、受控 AuthorizationPolicy。
- PDP 最终决策、授权版本、撤权和统一授权审计。

业务应用负责：
- 在自己的仓库声明业务资源、动作、属性 schema 和 UI/API/Server Action binding。
- 提供业务数据库中可信的 owner、tenant、状态、成员关系等事实。
- 将页面、导航、组件、按钮、字段、API 映射到稳定 Resource Key/Action。
- 通过服务端 PEP 执行决策，并在 SQL/ORM 查询中强制对象和数据范围。
- 提供符合 SSO 规范的权限管理界面入口（如需要）；界面调用 SSO 授权 API，不建立独立的最终授权数据源。

业务应用可以提供属性和关系事实，但不能自行给用户授予角色、权限或覆盖 SSO 的 DENY 决策。

### 6.2 RBAC

RBAC 表达稳定的岗位/职责授权：平台角色、应用角色、组织范围角色。Role 必须有命名空间和明确 scope；平台角色不会自动继承所有业务应用权限。新增 Manifest action 不自动授予任何 Role。

### 6.3 ABAC

ABAC 评估 subject、resource、action、environment 属性，例如账号状态、组织范围、资源状态、数据分类和 step-up 状态。第一阶段只允许受限、类型化、版本化的条件，不实现任意 JS/SQL 或通用 ABAC DSL 编辑器。

### 6.4 ReBAC

ReBAC 评估主体与组织、项目、资源之间的业务关系，例如 member、manager、shared-with。资源 Creator 与唯一 Owner 是同一身份，ownerSubjectId 在创建时由服务端从已验证的 subjectId 写入并永久不可变；OWNER 通过标准 OWNER 范围属性判断，不作为可转让的普通关系。其他维护者、负责人、成员、协作者等关系事实由拥有该业务数据的应用服务端提供或通过受控、版本化关系接口提供；不得信任浏览器自报关系。第一阶段不引入 OpenFGA/SpiceDB 等独立关系授权数据库。

Owner 的个人组织关系变化不自动改变资源组织归属。资源创建时组织快照与资源当前组织归属应作为独立业务属性处理；资源组织归属如需调整，由独立业务/组织治理操作完成，不改变 Owner。

### 6.5 PDP / PEP

- SSO PDP 是最终授权决策权威，返回 ALLOW/DENY、稳定 reasonCode、policyVersion、authorizationVersion、manifestVersion、expiresAt 和必要 obligations。
- 每个应用通过 SSO SDK 的服务端 PEP 调用 PDP；前端仅消费授权视图。
- PEP 必须覆盖页面服务端加载、Route Handler、Server Action、后台任务和数据访问入口。
- 业务对象属性由应用服务端加载后传给 PDP；客户端不能指定可信 ownerSubjectId/tenantId/status。
- PDP ALLOW 后，应用仍以相同 subject/resource scope 执行数据库操作，避免检查与使用之间的对象替换。
- 未注册资源、未知动作、上下文不完整、版本不兼容、PDP 不可用或无法确认权限时 fail closed。
- 授权撤销不能只依赖 JWT 内嵌角色。敏感请求实时决策；后续缓存必须短 TTL、绑定授权版本并可即时失效。

### 6.6 授权粒度

统一 Resource Key/Action 可绑定：
- Application / Page / Navigation。
- Component / Button / UI action。
- API / Server Action / background job。
- Object / relationship / data scope。
- Field read/write / masking obligations。

菜单隐藏只是 UX；不能代替页面路由和 API 服务端鉴权。对象权限不能只检查 action，还必须验证对象归属/关系；字段权限必须由服务端 schema 和输出裁剪执行。

## 7. 应用信任与服务身份

- 每个 Application 和 Environment 有独立生命周期、client credentials、redirect URI、audience、allowed origins 和服务身份。
- 应用身份、用户身份、业务资源授权是三个不同概念。
- 服务到服务调用使用独立 service identity 和最小权限 scope；不得将用户 Access Token 当作通用应用凭据。
- 服务凭据仅保存在服务端，支持版本化、轮换、撤销和调用审计。
- 应用注册、Manifest 注册和应用 ACTIVE 状态均不自动授予业务权限。
- 跨应用数据访问必须通过经认证、授权、审计的 API/事件契约，不直接跨库访问。

## 8. 密钥管理

密钥按用途隔离，禁止跨用途复用：
- OPAQUE server key。
- OIDC signing key。
- OAuth client authentication secret/private key。
- Application service credential。
- Device key。
- Recovery material/key。
- Data encryption key。
- Audit integrity key（若后续启用）。

统一记录 keyId、purpose、algorithm、version、状态、创建/启用/停用时间、轮换关系和审计元数据。私钥/秘密不得写入数据库明文、日志或客户端。使用已有文件 Key Provider 时继续执行目录/文件权限、原子写入、符号链接防护、锁、元数据登记和审计。预留 KMS/HSM Provider 接口；第一阶段不强制部署 KMS/HSM。

轮换要支持新旧 key 过渡、kid/JWKS 发布、验证窗口、旧 key 停用和紧急撤销；撤销密钥不得错误地删除历史审计或业务数据。

## 9. 账户恢复与高风险操作

以下操作按风险策略要求 step-up、通知、冷却或增强审计；管理员直接执行仍为单人执行：
- 凭据/MFA/可信设备变更。
- 账户恢复、恢复码签发和消费。
- 全部设备撤销。
- 平台/应用管理员授予或权限提升。
- Application/Redirect URI/Service Credential 变更。
- Resource Manifest 审批、紧急撤销。
- OIDC Signing Key 轮换/撤销。
- 高敏感数据导出和跨组织访问。

高风险操作需记录操作者、目标、前置认证强度、适用的用户申请审批决定、原因、requestId 和结果。管理员直接操作不要求第二管理员审批；用户授权/撤权申请由一名有权管理员审批，申请人不能自批。

## 10. 审计、监控与事件响应

统一 AuditEvent 至少记录 actor/subject、session/device、application、resource/action、resourceId（按隐私策略）、scope、decision、reasonCode、policyVersion、authorizationVersion、manifestVersion、requestId/correlationId、时间和脱敏变更摘要。

必须禁止记录密码、OPAQUE 消息/record、恢复码、token、Cookie、client secret、私钥、原始敏感请求 body。

- SSO 内部状态变更与审计/outbox 在同库事务内提交。
- 业务应用通过受认证、幂等的审计 API 或 transactional outbox 投递事件；跨数据库不声称天然原子。
- 应用层追加式不等于数据库管理员不可篡改；WORM/外部归档作为后续完整性增强。
- 对异常登录、恢复失败、token replay、权限提升、批量 DENY、密钥操作、Manifest 变更和审计投递失败建立监控与告警。
- 建立安全事件响应流程：密钥/客户端撤销、应用停用、Manifest 紧急撤销、Session 全局撤销、审计保全和事后复盘。

## 11. Web Components 概览组件与供应链安全

第一阶段仅使用 Web Components + Shadow DOM；不引入 iframe、Module Federation、Worker/WASM 或多 Renderer。

- 组件 module URL、Custom Element 名称、版本、来源和构建摘要由 SSO 审核登记。
- 发布产物不可变；升级需新版本和审核；支持紧急停用。
- 使用严格 CSP、依赖锁定、SCA/SAST、构建来源证明和 SHA-256 产物摘要。
- 限制动态脚本、未审核第三方依赖和运行时远程代码加载。
- Shadow DOM 仅隔离 DOM/CSS，不提供 JS 安全隔离；概览组件在 SSO 页面内按受信任代码对待。
- 组件只能调用受认证、最小权限的 Overview API；概览权限与完整业务应用访问权分离。
- 组件故障不得绕过 SSO 授权或影响其他应用的权限判定。

## 12. 数据库与数据所有权

- SSO 与每个业务应用使用独立 PostgreSQL server/cluster、凭据、网络策略和备份恢复域。
- SSO 拥有 Subject、凭据、设备、Session、恢复、OIDC Client、应用/资源注册、角色/权限/策略和平台审计。
- Calendar 及未来业务应用拥有各自业务数据和本地业务关系；只保存不可变 Subject ID，不复制密码、OPAQUE record、Session 或权威角色表。
- 禁止跨库外键、FDW/dblink、跨库 SQL、共享数据库账号。
- 逻辑删除账号后，子应用所有 subject 引用保持原值；禁止级联删除、改写、匿名化或所有权转移。
- 授权所需业务属性由应用 API/PEP 提供，不能让 SSO 直接查询业务数据库。

## 13. 安全开发、验证与验收

将 OWASP ASVS、OWASP API Security Top 10、OAuth 2.0 Security BCP、OIDC Core、NIST Zero Trust 和 NIST SSDF 作为设计/验证参考。具体版本在实施前核验。

CI 与测试至少覆盖：
- OIDC redirect/issuer/audience/nonce/state/PKCE/token type 验证。
- Authorization Code 重放、Refresh Token rotation/reuse detection。
- Session/Device/credentialVersion/账号删除撤销。
- 未注册资源、未知 action、错误 scope、过期 role assignment 默认拒绝。
- 跨应用、跨组织、跨用户 BOLA/IDOR。
- 字段级读写越权、数据范围绕过和 owner/tenant 属性伪造。
- 页面/按钮隐藏后直接调用 API 仍被拒绝。
- PDP 超时/不可用 fail closed；授权版本更新后缓存失效。
- Manifest 篡改、未审核版本、应用停用和紧急撤销。
- 密钥轮换、旧 key 停用、kid/JWKS 缓存刷新和错误用途密钥拒绝。
- 审计敏感信息扫描、幂等投递、丢失/重复事件处理。
- Shadow DOM 组件来源、版本摘要、CSP 和依赖漏洞检查。

不得把文档设计视为代码实现或测试通过。每个安全控制必须有明确实现工作项、自动化测试和验收证据。

## 14. 分阶段实施

### 第一阶段：架构与核心控制
- OIDC Authorization Code + PKCE、JOSE 验证/签名、应用与环境注册。
- Session/Device/MFA/恢复状态管理。
- 统一 RBAC + 受限 ABAC + 基础 ReBAC、PDP/PEP SDK。
- Resource Manifest 审核、版本化和细粒度 binding。
- 密钥用途隔离、轮换基础能力、统一 AuditEvent。
- 应用数据库物理隔离和 Subject ID 生命周期约束。

### 第二阶段：纵深防御
- 高风险 API 的 DPoP/mTLS 评估。
- 风险检测、异常行为告警和安全事件响应自动化。
- 审计外部归档/WORM、管理员风险策略配置和更完整的密钥恢复演练。管理员直接操作保持单人执行。
- 供应链构建证明、SBOM、依赖策略和更严格 CSP。

### 第三阶段：企业级扩展
- KMS/HSM Provider 实际部署。
- 独立关系授权引擎或策略引擎（只有规模/需求证明必要时）。
- SIEM 集成、设备风险评估和更高级的跨组织授权治理。

## 15. 明确暂缓事项

- 不引入 Redis，除非 PostgreSQL 的实测负载和可用性需求证明必要。
- 不立即部署 OpenFGA、SpiceDB 或 OPA；保留接口和迁移边界。
- 不实现任意 ABAC DSL 或任意可执行策略代码。
- 不强制所有 Access Token 使用 JWT；不因采用 JOSE 而启用 JWE。
- 不对所有 API 第一阶段强制 DPoP/mTLS。
- 不在第一阶段部署 KMS/HSM、Service Mesh 或新的 Renderer。
- 不执行已明确暂停的 OPAQUE 1.1.0 压力测试，也不改变生产 OPAQUE 开关。
- 本文只定义架构，不表示任何代码、数据库迁移或生产配置已经完成。


## 已确认的安全策略决策（2026-12-22）

1. **撤权边界**：撤权事务提交后，新 PDP 决策必须拒绝；提交前已取得 ALLOW 的在途请求可完成当前业务事务。首期不缓存 ALLOW。高风险操作可在提交前再次执行 step-up/PDP 校验，但不宣称跨数据库原子撤销。
2. **多租户**：首期启用 Tenant。所有应用访问、资源授权和 PDP 请求必须验证 tenant 上下文；跨租户默认拒绝。Tenant 与 Organization/Department 是不同概念。
3. **管理员操作审批**：管理员直接执行所有管理操作采用单人执行，不要求第二名管理员审批；用户发起的授权/撤权申请由一名有权管理员审批，申请人不得自批。高风险管理员操作通过 MFA/Step-up、理由、二次确认、冷却/通知和增强审计控制。
4. **账号删除与恢复**：账号逻辑删除后邮箱、昵称、头像等资料永久保留；允许恢复原账号并沿用同一 Subject ID。删除状态下拒绝认证、Session 恢复、OIDC 签发和授权。不得物理删除、匿名化或改写子应用中的 Subject 引用。删除、停用和应用权限撤销必须分开处理。
5. **永久审计**：AuditEvent 永久保留、追加写入；应用身份不得 UPDATE/DELETE。审计数据仍必须最小化、字段白名单和脱敏，禁止记录密码、Token、Cookie、OPAQUE 消息/record、恢复码、密钥和原始请求 body。归档必须保留完整性证明、独立备份和可恢复能力。
6. **Token**：签名 JWT ID Token、短有效期 JWT Access Token、opaque rotating Refresh Token。Refresh Token 服务端摘要存储、原子轮换并检测重放；每个受保护 API 请求仍需 PDP 决策。
7. **OIDC Client**：首期仅支持服务端 confidential BFF Web Client，不支持纯 SPA/public client。浏览器只持有本应用安全 Session Cookie，长期 Token 不进入浏览器存储或 Web Component。
8. **可用性与恢复**：单区域多实例、自动备份/PITR 和定期恢复演练为首期基线；具体 RTO/RPO 待实施容量评估确定。PDP 不可用时 fail closed。

永久保留个人资料与审计数据会扩大长期数据保护责任：必须实施严格的恢复权限、审计访问控制、加密和密钥轮换、备份隔离及访问告警。永久保留不意味着扩大日常用户或应用对已删除账号资料的读取权限。


## 注册治理、管理员开户与个人授权中心安全要求（2026-12-22）

### 注册控制

- 全局个人注册开关必须在服务端强制执行；关闭时所有个人注册创建端点拒绝请求，隐藏入口仅是 UX。
- 审核开关开启时，邮箱验证后进入待审状态，管理员批准后才启用；拒绝邮件不得包含内部审核备注。
- 开关修改、申请状态迁移、审核操作必须授权并写入永久审计。开关关闭不自动批准历史待审申请。

### 管理员创建用户与临时密码

- 管理员开户不默认授予业务应用权限，但允许在开户事务中显式创建受委派范围内的 RoleAssignment。
- 初始传统密码必须是系统生成的一次性临时密码；数据库只保存 Argon2id 哈希，邮件投递采用事务 Outbox，明文不得进入日志、AuditEvent 或长期数据库字段。
- 临时密码短时有效、单次消费；首次验证只能创建短时 OPAQUE 升级事务，不得签发可访问业务应用的普通会话。
- 升级事务绑定 Subject、credential version、认证上下文并防重放；OPAQUE 注册完成后原子消费升级事务、撤销临时凭据。后续只允许 OPAQUE 登录。
- 临时密码过期后由授权管理员重新签发，旧密码立即失效。管理员不得读取或设置用户的长期密码，也不得代替用户生成 OPAQUE Record。

### 个人授权中心

- 用户可以查看当前有效角色/权限、Tenant 与 scope，并浏览经过可见性过滤的 SSO 角色/权限目录。
- 目录区分已拥有、未拥有、申请中、已拒绝和已撤销；不得泄露内部策略代码、敏感属性和管理端专用资源。
- 用户发起 GRANT/REVOKE 申请不改变有效授权；所有申请必须管理员审批，申请人不得自批。
- 只有审批通过后的 SSO 授权事务才能创建/撤销 RoleAssignment；执行时重新检查目标 Subject 状态、Tenant、scope、资源/角色版本及审批有效性。
- 管理员直接授权仍须执行委派范围校验、Tenant/scope 校验和风险控制；采用单人执行并记录永久审计。任何 UI 状态均不能替代 PDP/PEP。


## 管理员操作、风险配置与单人审批（已确认，2026-12-22）

本节取代本文较早版本中将若干管理员操作设为强制双人审批的建议。

- 所有管理员操作均纳入永久、追加式 AuditEvent，包括成功、失败、拒绝、取消、敏感信息读取、导出、授权变更、凭据操作、审批处理和风险/注册配置变更。普通页面渲染不单独记为管理操作。
- 管理员直接执行操作由一名具备对应权限的管理员完成，不要求第二名管理员审批。管理员操作不得因为风险等级高而自动引入双人审批。
- 用户提交的授权 GRANT/REVOKE 申请必须由一名有权管理员审批；申请人不得自批。审批后再由 SSO 授权服务执行，不能由前端或审批接口直接写授权表。
- 风险等级与审批策略分离。管理员可配置 operation key 的 LOW/MEDIUM/HIGH/CRITICAL 风险级别，以及 step-up/MFA、理由、二次确认、冷却期、通知和审计详情要求。用户授权申请的审批策略固定为一名管理员审批；管理员直接操作为单人执行。
- 风险策略配置修改本身必须经过权限检查、必要的 step-up，并永久审计；记录配置版本及变更前后差异。
- 不允许风险配置关闭永久审计、默认拒绝、后端 PDP/PEP、Tenant 隔离、临时凭据单次消费或禁止秘密写日志等平台安全底线。
- 注册开关和注册审核策略是全局 SSO 配置，所有 Tenant 统一使用；不提供租户级注册策略覆盖。
- 高风险管理员操作可以通过 step-up/MFA、二次确认、冷却期、告警和强化审计降低风险，而不是增加第二名管理员审批。PDP 不可用时仍 fail closed。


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


## 管理员审计日志查询中心（只读）

- 管理后台提供只读 Audit Explorer；允许 list/read，export 作为单独授权动作。不存在修改、删除、覆盖或手工补写历史事件的管理接口。
- 查询权限按 Tenant/PLATFORM scope 控制，不因管理员角色自动获得跨租户审计访问权；所有查询条件由服务端做范围校验。
- 查询支持时间、actor、Tenant、来源应用、operation/event type、风险等级、结果、target 和 request/correlation ID 等过滤；只展示白名单脱敏字段，采用游标分页并限制跨度、条数和导出体积。
- 查询、详情读取、导出均作为敏感读取操作追加 AuditEvent；记录过滤条件摘要、时间范围、结果数量、操作者/会话/scope 和导出摘要，不复制被查询事件的敏感正文。
- 查询服务使用 SELECT-only DB 身份；访问审计通过统一 PEP/审计执行管线写入，子应用业务变更通过本地 Transactional Outbox 可靠投递至中央接收端，不允许子应用各自实现私有 Audit Writer。应用/管理身份禁止 UPDATE/DELETE/TRUNCATE AuditEvent。
- 永久审计需要独立不可变归档、完整性检查点、备份恢复和归档访问审计。数据库超级用户仍在信任边界内，需用独立归档副本与校验检测绕过应用权限的篡改。

## Subject Permission Override 与 Tenant 注册选择安全约束（2026-12-22）

- SubjectPermissionOverride 首期只允许 DENY；不提供 Subject 级 ALLOW。任何写入必须来自已批准的 REVOKE_PERMISSION 申请或经授权管理员直接执行的管理操作，并记录操作者、审批/操作理由、scope、版本和永久审计。
- PDP 必须识别适用的有效 DENY Override；显式 DENY 优先于 RBAC、ABAC、ReBAC 和其他 ALLOW，不能通过另一个角色或策略覆盖 DENY。
- Override 仅影响目标 Subject、Permission 和 scope；不得修改共享 RolePermission 或连带撤销同一角色的其他权限。DENY 撤销/到期不等于自动授予 ALLOW。
- 自助注册页面展示 SSO 返回的 ACTIVE Tenant 清单，允许用户勾选一个或多个 Tenant；后端必须重新验证每个 ID、Tenant 状态及注册事务状态，防止伪造、停用 Tenant 和跨请求替换。
- 管理员开户时由管理员从同一 Tenant 清单选择一个或多个 Tenant；操作必须检查管理员对目标 Tenant 的管理权限并审计。
- 不提供租户级注册开关或审核政策。全局注册配置统一作用于所有 Tenant；TenantMembership 不等于应用授权，不能据此创建默认 RoleAssignment 或绕过 ApplicationTenant。
- 邮箱规范化值全局唯一，包括 DELETED Subject；邮箱用于产品逻辑用户标识，但内部授权与跨应用主体引用必须使用不可变 Subject ID。删除账号不得释放邮箱或匿名化个人资料。



## 全平台审计完整性强制约束（2026-12-26）

SSO、Calendar 及所有未来子应用共同执行 `docs/security/audit-ledger-architecture.md` 的平台级审计完整性要求，并以 `docs/DATA-GROWTH-AND-RETRIEVAL-ARCHITECTURE.md` 第 10 节作为全局架构与发布门槛。

- SSO 是平台身份、认证、Session/Device、OIDC、PDP/PEP 决策、角色权限和平台治理事件的权威审计来源；每个子应用是其本地业务变更、敏感读取、导入导出和后台任务的权威事实来源。
- 所有应用共用版本化 Audit Event Contract 和 operation/event catalog。任何受保护操作必须定义稳定 operation key、事件类型、可信 actor/subject/application/tenant/resource/action、结果与受控 metadata。
- SSO 状态变更与审计事件同库事务提交；子应用本地业务变更与 Outbox 事件同库提交，通过认证、幂等的 SSO 审计接收接口可靠投递。不得假设跨数据库原子事务。
- API、Server Action、服务端敏感操作、后台任务、脚本、管理员操作、敏感读取、导出、运维和跨应用调用均必须纳入覆盖清单。
- CI 必须验证操作目录覆盖、受控写入入口、事件 schema、敏感字段禁止策略、事务/Outbox 语义、幂等重试、ACL 和故障负向测试。受保护操作未登记或缺少验收证据时禁止发布。
- 审计不可用时，认证/授权/账户/密钥/管理员治理/敏感读取/高风险操作默认 fail closed；任何低风险降级必须事先登记替代持久化路径和恢复要求。
- 普通页面渲染和无敏感信息的普通导航可不逐次记录，但敏感读取、管理读取、Audit Explorer 查询/详情/导出必须审计。
- 审计永久保留、追加写入、运行身份不可 UPDATE/DELETE/TRUNCATE，独立 WORM 归档、签名完整性证明和恢复演练按审计账本文档实施。

该约束是平台级、长期、不可因对话上下文切换而豁免的发布基线。SSO、Calendar 和未来每个子应用的 PR 必须引用并提供逐项适用性与 CI 证据；仅有文档声明不代表代码已实现或验收通过。
