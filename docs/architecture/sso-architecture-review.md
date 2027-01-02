# SSO / Monorepo 整体架构审查与待确认事项

> **HISTORICAL / SUPERSEDED — 历史架构审查记录：** 本文早期“进入 Prisma Schema 前”的审查门槛、Prisma Schema 生成计划和旧数据库模型统计属于历史设计阶段。当前 ORM 已统一为 Drizzle + drizzle-zod；多阶段授权与统一审计以 [SSO 授权架构](./sso-authorization-architecture-v1.md)、[统一授权审计执行规范](./unified-authorization-audit-execution.md) 和 [全局规范索引](./PLATFORM-ARCHITECTURE-STANDARDS.md) 为准。本文保留历史发现，不作为当前实施命令。


> 状态：基于当前分支架构文档进行的设计审查记录。本文是文档级架构审查，不代表代码安全审计、渗透测试、数据库迁移或生产控制已完成。

## 1. 审查范围与结论

本次审查交叉核对：

- monorepo-sso-platform.md：Monorepo、独立部署、数据库物理隔离、Dashboard、Web Components Renderer 和 WP0-WP4。
- monorepo-inventory.md：当前单体工程、页面/API、身份入口和迁移映射。
- data-ownership-map.md：现有 18 个 SSO Prisma Model、5 个 Calendar Model 和跨库身份引用。
- sso-resource-manifest-rbac.md：Application/Resource Manifest、RBAC、PDP/PEP 和粗细结合治理边界。
- sso-security-architecture.md：威胁模型、OPAQUE、OIDC/JOSE、Session/Device、混合授权、密钥、审计和组件供应链。
- sso-database-er-model.md：SSO 概念实体、关系、复合约束、OIDC/MFA 状态、审批和审计模型。

**历史结论（已被 Drizzle 迁移和全局规范替代）：** 当时不应直接创建 Prisma Schema。当前数据库权威为 Drizzle；本文只保留早期设计审查发现，不构成当前 schema/migration 的待办指令。

架构主线应保持：

```text
pnpm Monorepo
  ├── apps/sso       身份、认证、应用信任、资源注册、授权、审计、Dashboard
  ├── apps/calendar  日历业务、业务数据、业务关系、Overview Web Component/API
  └── packages
      ├── sso-contracts  稳定协议、Zod schemas、DTO
      └── sso-sdk        服务端身份验证、PDP client、PEP helpers、审计 outbox client

SSO PostgreSQL Cluster  <--- HTTPS/OIDC/API --->  Calendar PostgreSQL Cluster
        |                                          |
  SSO 权威数据                                Calendar 业务数据
```

SSO 与 Calendar 必须使用不同 PostgreSQL server/cluster、凭据、网络访问策略和备份恢复域；不能以同一实例中的不同 database/schema 代替。子应用数据库保留稳定 Subject ID 标量，不建跨库 FK。

## 2. 已确认的架构决策（本轮不再反复询问）

### 2.1 身份与数据所有权

- SSO 是唯一身份权威；Subject ID 不可变、永不复用。
- Calendar 和未来子应用只保存 Subject ID，不复制密码、OPAQUE record、Session、设备或权威角色表。
- 账号删除只做逻辑删除；SSO 和所有子应用的用户引用不级联删除、不改写、不匿名化、不转移所有权。
- 账号删除、账号停用、单应用权限撤销是不同操作，分别建模和审计。
- SSO 与每个业务应用数据库物理隔离，不建立跨库 FK、FDW、dblink 或跨库 SQL。
- 迁移必须保留原 User.id 值作为 Subject ID，Calendar 原有个人节日、设置、导入者和历史归属不改变。

### 2.2 授权治理边界：集中治理、分层管理、分布式执行

此前“粗细结合”的讨论已确认采用以下最终边界，而不是“SSO 只管粗粒度 RBAC、每个业务应用各自维护最终按钮/数据权限映射”的双重授权体系：

**SSO 集中管理授权事实和最终决策：**
- Subject、组织/部门关系。
- 平台角色、应用角色、角色分配和授权作用域。
- 应用访问权、Resource Manifest 审核和版本。
- Resource/Action、Permission、RolePermission、RoleAssignment。
- 受控 ABAC/ReBAC Policy、DelegationPolicy、AuthorizationVersion。
- PDP 最终决策、撤权和统一授权审计。

**业务应用负责资源声明和业务事实：**
- 在自身仓库声明资源、动作、属性 schema，以及页面/菜单/按钮/字段/API/Server Action binding。
- 提供从自身业务数据库可信读取的 ownerSubjectId、tenant、status、membership 等属性/关系。
- 资源 Creator 与唯一 Owner 是同一 Subject；ownerSubjectId 创建后不可变，不存在 Owner 转让或重新指定。其他维护者、负责人、成员、协作者等通过业务 RELATION 表达。
- 资源组织归属独立于 Owner 的个人组织关系：createdOrganizationId 保留创建时组织快照，currentOrganizationId 表示资源当前组织归属；Owner 调岗不自动改变资源组织归属。
- 通过服务端 SDK/PEP 执行 SSO PDP 决策，并在本地 SQL/ORM 查询中强制对象和数据范围。
- 可以提供权限管理 UI，但 UI 调用 SSO 授权 API；不得另建独立的最终 Role -> Button/API 权限映射表。

因此：菜单隐藏不是安全边界；每个服务端入口独立鉴权；PDP ALLOW 也不能替代业务数据库中的对象范围条件。

### 2.3 Dashboard Renderer

- 第一阶段只实现 Web Components + Shadow DOM。
- SSO 提供标准容器、注册审核、模块加载、实例生命周期和应用入口元数据。
- 子应用提供自己的概览 Custom Element、Overview API 和业务逻辑。
- 不实现 iframe、Module Federation、Worker/WASM、多 Renderer 或复杂插件运行时。
- Shadow DOM 只隔离 DOM/CSS，不是 JavaScript 安全边界；内部可信应用代码必须审核、固定版本、限制来源并受 CSP/供应链控制。

### 2.4 工程与迁移约束

- WP0 盘点 -> WP1 Monorepo 机械迁移 -> WP2 Contracts/SDK -> WP3 独立 SSO 与数据库 -> WP4 OIDC/授权/Dashboard。
- 每个工作包独立提交和验收，不把目录搬迁、认证切换、数据库迁移和授权重构合成一次大改。
- 保留本地 PostgreSQL 工作流，不引入 Docker Compose。
- 不接触生产数据库；测试只使用隔离测试数据库。
- PR #71/#72 保持 Open + Draft + 未合并，除非用户明确授权。
- OPAQUE 1.1.0 压力测试继续暂停，等待正式 1.1.1 发布并核验来源、tarball、WASM 和上游修复。

## 3. 本次审查发现并要求修正的设计缺口

### 历史 P0 — 进入早期 Prisma Schema 前的审查事项（已被后续决策替代）

#### 3.1 Manifest 版本与稳定资源身份的关系

原 ER 描述存在歧义：一处把 ResourceDefinition 放在 ManifestVersion 之下，另一处又要求 resourceKey/actionKey 跨版本稳定。

修订后规则：
- ResourceDefinition/ResourceAction 是 Application 命名空间下的稳定身份。
- ManifestVersion 只保存不可变的 ManifestResourceSnapshot 和 ResourceBinding。
- ResourceBinding 必须引用同一 application、同一 ManifestVersion 中的 Snapshot 和 ResourceAction。
- Permission 引用稳定 ResourceAction；资源废弃需迁移/停用流程，不能因路由变更静默破坏既有授权。
- 关键关系使用 applicationId + 目标 ID 的复合逻辑引用（标量字段），由 SSO 服务在同一事务中验证目标存在、application 归属与状态；禁止物理外键。

#### 3.2 Role / Permission / Action 跨应用约束

修订后建议：
- Role 对所有命名空间都具有 NOT NULL applicationId。
- 平台角色归属保留的 SSO 控制面 Application（appKey=sso）。
- 业务角色归属唯一业务 Application。
- RolePermission 同时携带 applicationId；SSO 服务在同一事务中验证 Role 与 Permission 均属于同一 Application，不创建复合物理 FK。
- PLATFORM Role 只能关联 SSO 控制面 Permission；业务 Role 不能关联其他应用的 Permission。
- 禁止“同名角色”跨应用隐式继承。

这是防止 A 应用角色误授 B 应用权限的应用层事务防线；数据库仅保留必要 UNIQUE / CHECK，不创建 FK。

#### 3.3 RoleAssignment 作用域必须使用类型化标量引用

不应把自由的 scopeType + scopeId 当作完整约束。修订方案：
- 使用 typed nullable scalar ID：applicationScopeId、organizationScopeId、tenantScopeId、resourceDefinitionScopeId。
- CHECK 保证 scopeType 与恰好一个目标列匹配；PLATFORM scope 不携带目标列。
- SSO 授权服务在同一事务中验证目标存在、scope 类型匹配，并验证目标 Application 与 Role.applicationId 一致；不得创建物理 FK。
- RESOURCE 作用域定义为 RESOURCE_DEFINITION（资源类型/集合），不表示业务库中的单条记录。
- 单条业务记录的不可变 Owner 通过 ownerSubjectId/OWNER 范围属性表达；member/manager/shared-with 等可变化业务关系留在业务应用数据库，由 PEP 提供可信 ReBAC 属性。
- Tenant 与 Organization 分开建模；部门不是租户，部门成员关系也不会自动成为管理员权限。

#### 3.4 OIDC 协议状态必须持久化建模

仅有 OIDCClient、RedirectURI 和 SigningKey 不足以安全实现 Authorization Code Flow。ER 设计已补入：
- OIDCLoginTransaction：state/nonce 摘要、PKCE S256 challenge、精确 redirect URI、有效期和单次消费。
- AuthorizationCode：code 摘要、client/subject/session/redirect/PKCE 绑定、短时有效、单次消费。
- OAuthGrant：subject、client、scope、audience 和撤销状态。
- RefreshTokenFamily/RefreshToken：token 摘要、generation、parent、消费/撤销状态；轮换必须原子消费旧 token 并创建新 token，检测重放时撤销整个 family。
- 首期 Access Token 固定为短有效期 JWT；不建立 opaque Access Token 表。
- 原始 Authorization Code 和 Refresh Token 不得入库；仅保存摘要。

#### 3.5 MFA、step-up 与高风险审批不能只停留在文字要求

ER 模型补入：
- MfaPolicy、SubjectMfaPolicyOverride、SubjectMfaFactor、MfaRecoveryCode、StepUpChallenge。沿用已确定的全局 MFA 策略 + 管理员按用户强制开关；密码步骤成功后，策略要求时必须完成 TOTP。用户不能自行关闭管理员要求的 MFA。
- ApprovalRequest、ApprovalDecision，用于平台权限提升、关键密钥/应用信任变更、Manifest 高风险审批等。
- TOTP secret 加密保存；恢复码只保存摘要；TOTP 时间步重放保护需要事务内检查。
- 高风险审批必须职责分离，发起者不能批准自己的请求；审批达标后才执行变更。

#### 3.6 撤权的真实一致性语义

“立即撤权”不能被解释为跨两个物理隔离数据库的原子回滚。

推荐语义：
- 撤权事务在 SSO DB 提交后，之后开始的 PDP 决策必须看到新授权版本并拒绝。
- 已在撤权提交前取得 ALLOW 的在途请求，可能继续完成本地业务事务。
- 第一阶段每次受保护请求实时查询 PDP，不缓存 ALLOW；版本变更在 SSO 同库事务中推进。
- 高风险操作可在提交前增加一次短时 step-up/PDP 检查，但不能声称它与业务 DB commit 跨库原子。
- 决策应有短有效期和版本向量/可校验版本；PDP 不可用、版本不一致、属性缺失时 fail closed。

这是跨库架构必须明确的边界，不应使用“所有撤权瞬间取消所有正在执行的请求”这样的承诺。

#### 3.7 现有 Prisma Schema 与 23 个历史 Migration 的静态审查

本次核对当前 prisma/schema.prisma 与 prisma/migrations 下 23 个 migration.sql，并对照 data-ownership-map.md 的 18 个 SSO + 5 个 Calendar 模型清单。发现：

- 历史 Migration 曾为多个 Subject/User 子表创建 ON DELETE CASCADE；当前 Prisma Schema 已移除全部关系声明，前向 Migration 已删除存量物理 FK。账号逻辑删除仍只改变状态并撤销授权，不级联删除用户引用数据。
- AuthSession、RecoveryChallenge、SecureChannel 保留 subject/session/device 组合唯一索引与 CHECK；历史复合 FK 已移除，创建/消费服务必须在同一事务内验证完整 tuple。
- AuthKeyRotation 保留 old/new KEK purpose CHECK、单个进行中轮换的部分唯一约束；KeyVersion 存在性、purpose 和状态由 startAuthKeyRotation 事务服务验证。生产轮换工作流尚未接入。
- UserCredential 保留 OPAQUE record/keyId 一致性 CHECK；Recovery Token 和 Recovery Code 保留摘要格式 CHECK。
- AuthAuditEvent.userId 采用标量历史 Subject ID；前向 Migration 已移除历史 ON DELETE SET NULL FK，审计 actor 关联必须永久保留。
- OpaqueRecoveryCode.consumedByRecoveryId 保留标量 Recovery ID；消费服务在事务内验证 code.userId 与 recovery.userId 相同，集成测试覆盖跨用户拒绝。
- OpaqueAccountRecoveryToken、OpaqueRecoveryRegistrationChallenge、OpaqueRecoveryCode 的创建/消费/清理由事务服务显式维护；不依赖 CASCADE 或 SET NULL。
- CalendarSettings、CustomFestival、StatutoryRuleSet、AnnualHolidaySchedule 均使用标量 user/importedBy ID；Calendar 领域服务负责 User 存在性、角色、归属、scope 和 country/year 锁校验。
- 当前 User.email 可空，并对原始字符串建立唯一约束；新 Subject 需要明确 emailNormalized、大小写规范化、验证状态和唯一性。
- 当前 User.role 仍为 USER/ADMIN；迁移必须使用显式角色映射和人工复核，不得把 ADMIN 自动转成无限制的平台管理员或所有应用管理员。
- 当前 AuthSession 只有单一 expiresAt，缺少独立 idle timeout、absolute lifetime、authTime 和 assuranceLevel；新模型必须补齐。
- 当前 AuthAuditEvent.metadata 是通用 JSON；迁移时必须按事件类型做白名单/脱敏转换，不能无条件原样复制。

这些级联约束不会被解释为当前逻辑删除会执行物理删除；但它们不应原样成为新 SSO Schema 的最终约束。新 Subject 及安全历史关联应禁止物理删除。短期挑战/一次性状态若要 TTL 清理，必须有单独的保留规则和审计摘要，不得通过删除 Subject 触发级联。

本次只是静态核对 Schema 与迁移文件；没有连接数据库执行 introspection，也没有验证生产实例中的实际约束或数据。

### P1 — 开始实现前需要明确

#### 3.7 每个 Web 应用的 OIDC/BFF 会话

推荐首期 Web 子应用默认采用 confidential OIDC client + 服务端 BFF：
- 浏览器只持有应用自己的 Secure/HttpOnly/SameSite session cookie。
- Authorization Code 在服务端兑换；Access/Refresh Token 留在服务端，Refresh Token 加密保存并轮换。
- 不把长期 token 放入 localStorage、Web Component 属性或 Dashboard 浏览器上下文。
- 子应用维护自己的本地 ApplicationSession；SSO AuthSession 和子应用会话是两个不同会话域。
- public client 只在明确需要原生应用/纯 SPA 时单独批准，不作为默认。

#### 3.8 授权模型的最小实现范围

采用 RBAC + 受限 ABAC + 基础 ReBAC，但不要首期实现通用策略语言：
- RBAC：岗位/职责和授权范围。
- ABAC：主体、资源、环境、风险和 step-up 属性。
- ReBAC：member/manager/shared-with 等业务关系由业务应用提供；Creator/唯一 Owner 通过不可变 ownerSubjectId 和 OWNER 标准范围表达，不作为可转让的普通关系。
- 显式 DENY 规则只用于受控策略；默认无匹配即 DENY，禁止应用自定义覆盖 SSO 决策。
- Role 不隐式继承；RolePermission 必须显式授权；DelegationPolicy 默认禁止委派。
- 字段权限采用 obligations + 服务端输出/输入 schema 执行，不能只在前端隐藏字段。

#### 3.9 审计来源、可靠投递与保留

- SSO 自身状态变更、AuditEvent 和 Outbox 同库事务提交。
- 子应用业务事务写本地 outbox，再通过认证 service identity 投递 SSO；以 (sourceApplicationId,eventId) 幂等。
- SSO 统一检索不意味着业务 DB 与 SSO DB 的审计写入是跨库原子。
- AuditEvent 应用角色只允许 INSERT/SELECT，不允许 UPDATE/DELETE；外部 WORM/独立归档是防数据库管理员篡改的后续控制。
- 必须确定在线保留、归档保留、删除/法律保全和敏感字段脱敏策略。

#### 3.10 Web Component 供应链与运行时

- module URL 应使用不可变版本路径；注册版本绑定产物 SHA-256、来源仓库/构建版本和依赖清单。
- 审核组件名称、来源域、依赖、CSP、构建来源；版本变更走 Manifest 审核。
- 组件不接收 SSO Cookie、client secret、Refresh Token 或可跨应用复用的长期 token。
- 组件只能访问最小 Overview API；Overview 权限与完整应用权限分开。
- 组件崩溃/超时只影响自身概览容器，不得影响 SSO 权限判定。

#### 3.11 可用性、备份恢复和密钥演练

SSO 是平台控制面和 PDP，故障会影响所有受保护应用。实施前必须有：
- SSO 多实例部署、健康检查、限流、超时、熔断和容量基线。
- PostgreSQL 备份、PITR、恢复演练和密钥文件备份/恢复方案。
- OIDC Signing Key、OPAQUE Server Key、服务身份凭据分别轮换和紧急撤销演练。
- PDP 不可用时 fail closed；健康检查、告警和恢复演练必须覆盖应用侧表现。
- 需要确定 SSO 的可用性目标、RTO/RPO、单区/多可用区部署要求和维护窗口；否则无法判断 PostgreSQL HA、备份频率和故障降级方案。
- 不能让 Calendar 通过直连 SSO DB 作为降级方案。

## 4. 整体数据模型分区

| 数据域 | SSO 持有 | 业务应用持有 |
|---|---|---|
| 身份 | Subject、资料、生命周期、组织成员关系 | 不复制身份主表；保存 Subject ID |
| 认证 | Credential、OPAQUE、MFA、Device、Session、Recovery、Step-up | 本地 BFF/ApplicationSession |
| 应用信任 | Application、Environment、OIDC Client、Service Identity、SigningKey 元数据 | 本应用部署配置和服务端凭据副本（受控） |
| 资源注册 | Manifest、稳定 Resource/Action、Snapshot、Binding、Attribute schema | Manifest 源文件、实际路由/API/组件实现 |
| 授权 | Role、Permission、RolePermission、RoleAssignment、Policy、AuthorizationVersion | 本地业务关系事实和 PEP 调用 |
| 审计 | 平台身份/授权/注册/密钥事件及子应用接收的业务审计 | 业务事务 outbox 和必要的本地业务审计 |
| 业务数据 | 不保存 | Calendar、项目、财务等各自数据 |

## 5. 推荐 OIDC / Token 方案

为降低首期复杂度，推荐：

1. SSO 作为 OIDC Provider，业务应用使用 Authorization Code Flow + PKCE S256。
2. 首期 Next.js Web 子应用默认 confidential BFF client；所有 code exchange 在服务端完成。
3. ID Token 使用签名 JWT；推荐使用 jose 作为统一 JOSE 实现库，集中处理签名、验证、JWK/JWKS、算法白名单和 claim 校验。当前根 package.json 尚未安装 jose；应在 SSO/OIDC 实施工作包中加入 apps/sso 和 SDK 服务端入口，而不是在 Monorepo 机械搬迁阶段提前添加。浏览器 SDK 不暴露服务端密钥，也不应无必要地打包服务端依赖。
4. Access Token 首期优先采用短有效期 JWT，受保护 API 每次仍向 PDP 查询；不能仅凭 JWT 中角色声明授权。
5. Refresh Token 使用高熵 opaque token、服务端摘要存储、rotation 和 reuse detection；子应用 BFF 服务端安全保存。
6. JWE 不默认启用；只有存在明确 token 内容保密需求时再评估。
7. 不把 OIDC ID Token 当作 API Access Token；严格区分 issuer、audience、token type 和用途。

该方案让 JOSE 处理标准令牌密码学，SSO PDP 负责实时授权；不把 JWT 签名验证误当成权限判定。

## 6. 迁移与实施顺序审查

建议保持 WP0-WP4，但增加以下门禁：

### Gate 0：架构冻结前

- 本次 ER 复合 FK、Manifest Snapshot、OIDC 状态、MFA/Step-up、Approval、AuthorizationVersion 设计完成。
- 用户确认第 7 节列出的业务/风险策略决策。
- 对现有 18 个 SSO Model 和全部 migration SQL 做逐表映射；不能只按 Prisma schema 名称推断。
- 明确 OIDC Provider/Client、BFF Session 和部署信任边界。

### WP1：pnpm Monorepo 机械迁移

- 仅移动现有工程到 apps/calendar，保持业务行为和认证协议不变。
- 根 workspace、scripts、Next/Prisma/Tailwind/CI 路径调整。
- 不在此阶段删除 User、Session 或重写授权。

### WP2：Contracts 与 SDK

- contracts 只包含跨 app 的稳定协议/Zod schema，不包含 Prisma/Next/业务规则。
- SDK 提供服务端身份验证、PDP client、PEP helper、授权视图和审计 outbox client。
- 对 contract version 和兼容性建立测试。

### WP3：SSO 独立部署与数据迁移

- 建立独立 SSO PostgreSQL cluster；Calendar 使用独立 Calendar cluster。
- 逐表迁移 18 个身份模型；新增 OIDC/MFA/RBAC 模型独立建迁移。
- Calendar 业务数据迁移到独立实例，原 User UUID 保留为 subjectId。
- 使用冻结写入/一致性快照、数量与摘要核验、关联完整性核验、切换审批和回滚窗口；不做跨库双写伪原子方案。
- 生产迁移前在隔离环境完整演练；生产切换另行审批。

### WP4：OIDC、授权、审计与 Dashboard

- 先让 Calendar 通过 OIDC 登录并建立本地 BFF Session。
- 再按 Manifest 逐页面/API/Server Action 接入 PEP。
- 最后接入 Dashboard Overview Web Component。
- 用跨用户、跨 app、跨组织、字段级、撤权竞态、token 重放、审计 outbox 和组件供应链测试验收。

## 7. 需要用户确认的事项

以下不是技术实现细节，而是会改变数据模型、风险边界或产品行为的决策。标注“推荐”是当前建议，不代表已获用户批准。

### 7.1 撤权与在途请求语义

**推荐：** SSO 撤权事务提交后，所有新 PDP 决策立即拒绝；已经在撤权提交前取得 ALLOW 的在途请求允许完成当前业务事务。高风险操作额外要求短时 step-up 和提交前二次 PDP 检查。

原因：SSO 与业务数据库物理隔离，无法通过普通 PostgreSQL 事务原子取消已经进入业务 DB 的操作。

**请确认是否接受这一语义。**

### 7.2 首期是否启用 Tenant 多租户

**已确认：** 首期必须启用多租户。Tenant 是实际隔离边界；Subject 可加入多个 Tenant，使用 TenantMembership 管理成员关系；Organization/Department 必须归属明确 Tenant；ApplicationTenant 控制应用对租户的开放范围。

### 7.3 高风险操作审批

**已确认：** 管理员直接执行管理操作采用单人执行，不要求第二名管理员审批；所有管理员操作均永久审计。用户授权/撤权申请由一名具备相应 scope 权限的管理员审批，申请人不得自批。风险等级由管理员配置，并可组合 MFA/Step-up、理由、二次确认、冷却和通知；HIGH/CRITICAL 不自动转为双人审批。

### 7.4 账号逻辑删除后的个人资料保留

已确认所有 Subject ID 和子应用用户引用必须保持原值；但还需确定 SSO 个人资料字段：
- 邮箱、昵称是否保留用于历史审计和归属展示？
- 头像二进制是否保留，还是只清除头像内容而保留 Subject ID？
- 是否允许管理员在特定流程中恢复同一 Subject？

建议保留 Subject ID、历史审计关联和必要的操作者/归属快照；个人资料字段按明确的内部数据保留制度处理。不要在未确认前自动清除或匿名化。

### 7.5 审计保留期限

需要确定：
- 在线可检索审计保留期限。
- 归档保留期限和归档介质。
- 是否要求 WORM/独立账号/独立存储。
- 哪些业务事件必须同步确认审计成功后才能提交，哪些允许 outbox 异步补投。

建议先按事件风险分级，不要把所有日常读取都写成高频审计，也不要把所有审计永久留在主 PostgreSQL 热表。

### 7.6 首期 Access Token 类型

**推荐：** ID Token 使用 JWT；Access Token 首期使用短有效期 JWT，服务端仍逐请求查询 PDP；Refresh Token 使用 opaque rotation。这样 jose 可统一处理 JWT/JWKS，且不需要首期额外维护 opaque Access Token introspection 表。

请确认是否接受此默认方案；如果要求 Access Token 本身在 SSO 撤销后立即失效，则需要采用 opaque introspection 或额外的在线状态检查，不能只依赖 JWT 签名。

### 7.7 首期客户端类型

**推荐：** 首期只支持服务端 confidential BFF Web Client；暂不开放纯 SPA/public client。未来原生客户端或确有必要的纯 SPA 再扩展 public client。

请确认首期是否只有 Next.js 等服务端 Web 子应用。

### 7.8 SSO 可用性与恢复目标

SSO/PDP 故障会同时影响所有受保护子应用。请确认首期是否要求多可用区，以及可接受的 RTO（恢复时间目标）和 RPO（数据恢复点目标）。若暂时没有正式指标，建议先采用单区域多实例、自动备份/PITR 和定期恢复演练，不提前引入跨区域复杂架构。

## 8. 当前不应做的事情

- 不直接生成最终 Prisma Schema；先完成 Gate 0 决策和现有 migration 逐表映射。
- 不把所有 ABAC/ReBAC 做成可编程策略平台。
- 不在业务应用复制 SSO 角色/权限最终映射。
- 不把 Subject ID 改写为每个应用自己的用户 ID。
- 不允许子应用访问 SSO 数据库或 SSO 访问业务数据库。
- 不用长寿命 JWT 内嵌角色代替 PDP。
- 不宣称跨数据库审计/撤权天然原子。
- 不把 Shadow DOM 当成 JS 沙箱。
- 不引入 Redis、OpenFGA、SpiceDB、OPA、KMS/HSM 作为首期强依赖。
- 不改变生产 OPAQUE 开关，不运行 OPAQUE 1.1.0 压力测试。

## 9. 审查状态

- 已完成：架构文档交叉审查、ER 关键关系修订、OIDC/MFA/Approval 概念实体补充、授权作用域和撤权语义明确化。
- 待完成：用户确认第 7 节决策；对现有全部 SSO migration SQL 做逐表审查；将 ER 设计转化为最终 Prisma Schema 设计。
- 未实施：Monorepo 目录搬迁、SSO 独立服务、独立数据库部署、OIDC Provider、PDP/PEP 代码、MFA、审批流、审计 outbox、Dashboard Renderer。
- 未运行：本轮没有运行代码测试、数据库迁移或生产操作。


## 8. 用户已确认的最终决策（2026-12-22）

本节为第 3.7、3.9、3.11 节及旧第 7 节“待确认事项”的正式决策更新；如旧段落仍写有“待确认”，以本节为准。

1. **撤权语义：确认采用推荐方案。** SSO 撤权事务提交后，之后开始的 PDP 决策必须拒绝；撤权提交前已取得 ALLOW 的在途请求允许完成当前业务事务。首期不缓存 ALLOW。跨物理隔离数据库不承诺原子取消在途写入。
2. **多租户：首期支持。** Tenant 是首期真实领域实体，不是仅预留字段。身份归属、组织关系、应用启用、角色作用域、授权决策和审计上下文均须明确 tenant 维度；跨租户默认拒绝，平台级操作必须显式定义跨租户权限。
3. **管理员操作审批：确认单人执行。** 管理员直接执行操作不需要第二名管理员审批，所有操作进入永久审计；用户发起的授权/撤权申请由一名管理员审批，申请人不得自批。
4. **逻辑删除后的资料保留：永久保留并允许恢复。** 邮箱、昵称、头像等个人资料永久保留；逻辑删除不物理删除 Subject、不修改或匿名化资料、不改变子应用 Subject 引用。恢复原账号时沿用原 Subject ID。删除、停用、应用权限撤销仍是不同状态/操作。该决定意味着必须保护永久保留资料的访问权限、备份和恢复能力。
5. **审计日志：永久保留。** 不设置自动到期删除。AuditEvent 追加式、不可由应用身份 UPDATE/DELETE；必须设计在线检索、归档、完整性校验、独立备份/恢复、访问审计和法律保全。永久保留不等于所有事件都应无限制保存原始敏感数据；事件字段仍须白名单、最小化和脱敏。
6. **Token：确认推荐方案。** ID Token 使用签名 JWT；Access Token 使用短有效期 JWT；Refresh Token 使用 opaque rotating token、服务端摘要存储和重放检测。每次受保护 API 请求仍查询 PDP，不能只依赖 Token 中的角色或权限声明。
7. **客户端类型：首期仅支持 Web Client。** 使用服务端 confidential BFF；Authorization Code + PKCE。首期不开放纯 SPA/public client。浏览器只持有应用自己的安全 Session Cookie，长期 Access/Refresh Token 留在服务端。
8. **可用性与恢复：确认推荐基线。** 首期按单区域多实例设计，配置自动备份和 PostgreSQL PITR，并进行定期恢复演练；RTO/RPO 具体数值后续在容量和业务影响分析后制定。

### 8.1 对 ER、部署和验收的直接影响

- Tenant 及其唯一性边界必须进入首期 ER；Organization/Department 与 Tenant 分开，部门不能被当作租户。
- 角色分配、资源授权和 PDP 请求必须携带并验证 tenant 上下文；必须防止调用方伪造 tenantId。平台控制面跨租户操作采用明确的 platform scope 与审批策略。
- Subject 逻辑删除状态必须可恢复；恢复只能恢复原 Subject，不重新分配身份 ID。永久保留 PII 与 Subject 的约束需通过 RESTRICT/NO ACTION、权限控制和备份策略落实。
- AuditEvent 与归档数据均不得配置自动清除 TTL；审计归档需具备可验证完整性和独立恢复能力。
- BFF 是首期唯一 OIDC client 模式；不为 public SPA 设计首期授权码兑换或浏览器 Token 存储路径。
- 可用性方案以单区域多实例 + 自动备份/PITR + 恢复演练为基线，不代表已完成 HA 部署或 RTO/RPO 验收。

### 8.2 仍需在实施阶段确定的参数（不阻塞本轮架构方向）

- Tenant 的创建、停用、跨租户用户成员资格及用户是否允许加入多个 Tenant 的业务规则。
- 单项 Permission 撤销已确认采用 SubjectPermissionOverride DENY；该模型已纳入 ER，具体数据库约束在 Prisma Schema 设计阶段落实。
- 永久保留个人资料的访问授权、账号恢复验证强度、法律请求处理和加密密钥生命周期。
- 审计在线热存储与归档介质、归档格式、校验频率、检索 SLA、独立副本数量和灾难恢复 RPO。
- JWT Access Token 的精确有效期、issuer/audience、key rotation overlap 和 Refresh Token family 生命周期。
- 具体 RTO/RPO、实例数量、备份频率、PITR 窗口和恢复演练周期。

这些是参数和运维策略的细化，不改变上述八项已确认方向。


## 9. 注册治理、管理员开户与用户授权自助中心（已确认，2026-12-22）

### 9.1 个人注册全局策略

- SSO 管理后台提供两个独立全局开关：`selfServiceRegistrationEnabled`（是否允许个人注册）和 `selfServiceRegistrationApprovalRequired`（个人注册是否需要管理员审核）。
- 个人注册关闭时，前端隐藏注册入口，后端注册创建接口必须独立拒绝请求；不能把 UI 隐藏当作安全控制。
- 个人注册开启且无需审核时，邮箱验证通过后可进入启用流程；开启审核时，邮箱验证通过后进入 `PENDING_REVIEW`，批准后才正式启用。
- 审核拒绝进入 `REJECTED`，通过邮件通知申请人；邮件不得泄露内部审核备注或安全信息。
- 审核开关关闭不自动批准已处于待审核状态的历史申请；必须由管理员明确处理。
- 两个开关的修改必须授权并写入永久审计。注册申请、邮箱验证、审核决定及通知投递均应可追踪。

### 9.2 管理员开户与 OPAQUE 首次升级

- 管理员创建用户不默认授予任何业务应用权限；开户时可选择 Tenant/组织，并通过 SSO RoleAssignment 明确授予其有权分配的角色。
- 管理员开户采用系统生成的一次性临时传统密码；仅保存 Argon2id 哈希，邮件只发送一次性临时密码，不在日志/审计中记录明文。
- 临时密码建议短有效期（默认设计目标 24 小时，最终值作为配置参数），首次验证后立即失效；过期后只能由有权限管理员重新签发，旧凭据立即失效。
- 首次传统密码验证只允许进入短时、一次性的 OPAQUE 升级事务；不得作为正常登录或 OPAQUE 降级通道。
- 升级事务绑定 Subject、凭据版本、认证上下文和过期时间；OPAQUE 注册成功后原子消费升级事务并撤销临时凭据。并发升级只允许一个成功。
- 邮件投递采用事务 Outbox；投递失败不能使临时密码明文落库或使账号进入可绕过升级的状态。

### 9.3 个人授权中心与授权申请

- SSO 个人页面提供“我的角色/权限”“权限目录”“我的申请”视图。
- 用户可查看当前有效角色、权限、应用、Tenant/组织及授权 scope；也可查看 SSO 已发布的角色和权限目录，并区分已拥有、未拥有、申请中、已拒绝和已撤销。
- 目录必须展示权限说明、适用范围及申请条件；“未拥有”不代表必然符合申请条件。
- 用户可申请尚未拥有的角色/权限，也可申请撤销自己当前拥有的角色/权限；申请本身不改变有效 RoleAssignment。
- 所有用户发起的授权/撤权申请均须管理员审批。批准后才通过 SSO 授权服务变更 RoleAssignment；拒绝、撤回、过期均保留申请历史和审计。
- 管理员可在自身委派范围内直接调整授权，采用单人执行；所有操作纳入审计，并按风险策略要求 step-up/理由/确认。
- 授权中心的前端显示仅为信息视图；PDP 决策和后端 PEP 仍是实际访问控制依据。

### 9.4 关键边界

- 管理员开户时显式分配角色不等于默认角色；没有明确 RoleAssignment 时业务应用权限默认拒绝。
- 用户权限申请不是自助授权；申请人与审批人分离，申请人不得批准自己的请求。
- 用户可见权限目录应只公开经批准可向该用户展示的资源/角色说明；内部敏感策略、风控条件和管理端专用资源元数据不向普通用户泄露。
- 个人注册审核、管理员开户、用户授权申请、管理员直接授权均使用不同来源/状态，但统一进入 SSO 审计体系。


## 管理操作审计、风险策略与审批模型（已确认，2026-12-22）

本节覆盖并取代本文较早版本中“所有管理员高风险操作必须双人审批”的建议。用户已明确：管理员人力有限，管理员执行的操作不要求第二名管理员审批；管理员操作由具备相应权限的一名管理员执行，并全部纳入永久审计。

### 治理原则

- **所有管理员操作纳入审计。** 覆盖成功、失败、拒绝、取消和异常中止的管理命令；管理端敏感信息读取、导出、授权查看、凭据重置、审批处理和策略配置变更也应记录。普通页面渲染/静态资源请求不作为独立管理操作事件。
- 管理员直接执行管理操作采用单人执行，不要求第二名管理员审批。执行者必须具备对应资源、动作、Tenant 和 scope 的权限；高风险操作可要求重新认证/MFA、填写原因、二次确认、冷却时间或通知，但不增加第二名审批人。
- 用户提交的角色/权限授予或撤销申请，统一由一名具备审批权限的管理员审批；申请人不得审批自己的申请。批准后由 SSO 授权变更服务执行，不允许审批动作直接绕过授权服务。
- 不再将双人审批作为任何管理员操作的默认或强制要求。历史文档中关于双人审批的描述以本节为准。
- 风险等级与审批方式分离。HIGH 风险不自动意味着双人审批；可组合单人审批、step-up/MFA、二次确认、冷却期、通知和增强审计。

### 风险分级与可配置策略

- SSO 提供统一的操作风险目录，按稳定的 operation/resource-action key 识别操作；建议等级为 LOW、MEDIUM、HIGH、CRITICAL。
- 管理员可在 SSO 管理后台配置操作风险等级及策略：是否要求 step-up/MFA、是否要求填写理由、是否需要二次确认、是否设置冷却期、是否通知其他管理员/受影响用户、是否要求审批，以及审计详情级别。
- 对用户发起的授权变更申请，审批策略为无需审批或一名管理员审批；本项目当前已确认所有用户授权/撤权申请均需一名管理员审批。
- 对管理员直接执行的操作，审批人数固定为执行者一人，不启用第二管理员审批。风险策略通过额外认证、确认、冷却和告警降低风险。
- 风险策略配置变更本身必须授权并永久审计，记录操作者、策略版本、变更前后值、理由和生效时间。
- 风险配置不能关闭或削弱永久审计、默认拒绝、后端 PEP/PDP、Tenant 隔离、凭据秘密不落日志等平台安全底线。平台不可覆盖的安全底线由代码/受保护配置保证。
- 策略按 SSO 全局统一配置，不允许 Tenant 自行覆盖风险分级、注册政策或审批人数。

### 审计事件最低字段

记录 actor Subject、actor role/scope、当前 Tenant 上下文、operation key、target type/id、结果、时间、request/correlation ID、来源应用、必要的来源网络/客户端元数据、理由、风险策略版本，以及允许记录的变更摘要。before/after 仅记录字段白名单和脱敏后的差异；禁止记录密码、临时密码、OPAQUE 消息/record、Token、Cookie、恢复码、密钥、原始请求 body 或完整秘密字段。

### ER 与实施影响

- 使用统一 OperationRiskPolicy/OperationRiskBinding（或等价模型）管理风险等级与策略版本。
- 使用 AuthorizationChangeRequest 表达用户申请 GRANT/REVOKE；ApprovalRequest/ApprovalDecision 记录单人管理员审批和结果。批准与实际 RoleAssignment 变更必须在可审计事务/可靠 outbox 设计中关联。
- AuditEvent 作为所有管理操作的权威事件流；禁止为管理员操作另建可绕过统一审计的日志通道。
- 验收必须覆盖管理员成功/失败/拒绝操作、用户申请/批准/拒绝/撤回、风险策略修改、审计访问/导出、单人审批、自批阻止、审批重放和租户上下文伪造。

### 全局注册政策统一化

- 个人注册开关、个人注册审核开关和相关注册策略均为 SSO 全局配置，适用于所有 Tenant。
- 不设计 Tenant 级注册策略覆盖、继承或优先级规则；所有租户遵循同一注册政策版本。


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


## 10. 管理员只读审计查询与 ER 全面复审（2026-12-22）

### 审计查询功能

已纳入首期 SSO 管理后台：Audit Explorer 只读查询/筛选/详情；导出单独授权。按 Tenant/PLATFORM scope 限制可见范围。每次查询、详情读取和导出均追加 AuditEvent；查询数据库身份仅 SELECT，独立 Audit Writer 负责追加访问事件；禁止应用/管理身份 UPDATE/DELETE/TRUNCATE 历史审计事件。

### 本轮 ER 全面复审

已在 `sso-database-er-model.md` 第 15 节记录 P0/P1/P2 发现。主要修正：首期 TenantMembership、ApplicationTenant、RoleAssignment Tenant 上下文、管理员只读审计查询权限、单人执行/审批语义、仅 confidential BFF 与 JWT Access Token。

本轮审查前待确认的两项产品语义现已由用户明确：单项 Permission 撤销采用 SubjectPermissionOverride DENY；自助注册和管理员开户均从 ACTIVE Tenant 清单中选择一个或多个 Tenant。对应模型和安全约束已补入架构文档。

历史记录：当轮只进行概念 ER/文档静态审查，没有修改当时的 Prisma Schema、执行数据库迁移、连接生产数据库或运行测试。

## 10. 本轮新增决策关闭项（2026-12-22）

- **单项权限撤销：已关闭。** 采用 SubjectPermissionOverride，仅允许 DENY，绑定 Subject + Permission + Application + typed scope；经一名有权管理员审批后生效。PDP 显式 DENY 优先于任何 ALLOW，不改变共享 RolePermission，也不影响同一角色的其他权限。
- **Tenant 加入：已关闭。** 自助注册用户在注册时从 SSO 提供的 ACTIVE Tenant 清单中勾选一个或多个；管理员开户时由管理员在同一清单中选择。后端重新验证所有 Tenant ID，TenantMembership 只表示成员关系，不授予应用访问权。
- **邮箱唯一性：已关闭。** 规范化邮箱全局唯一，包括逻辑删除账号；产品逻辑层使用邮箱作为用户唯一标识，内部主键、授权关系和跨服务引用仍使用不可变 Subject ID。逻辑删除不释放邮箱。

上述决定仍属于概念 ER/架构层；当时尚未生成 Prisma Schema、migration 或业务代码；后续技术栈已迁移至 Drizzle。本轮文档审查不构成运行时验证。
