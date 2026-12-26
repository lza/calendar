# 3A 安全控制、RBAC 授权与操作审计实施方案

> **HISTORICAL / SUPERSEDED — 早期 3A / RBAC / 分散式审计实施计划。** 本文保留历史实现背景；当前所有受保护操作必须遵循 [统一授权审计执行规范](../architecture/unified-authorization-audit-execution.md)，不得以本文旧 helper 方案建立新的子应用审计管线。
>
> **架构迁移说明（2026-12-27）：** 本文是早期 3A/审计实施计划。统一 PEP、多阶段授权和统一审计执行管线现已成为全局强制规范；本文中逐模块直接调用审计 helper 的旧实施方式仅作为迁移历史，不能作为未来子应用的独立审计架构。当前接入必须遵循 [统一授权审计执行规范](../architecture/unified-authorization-audit-execution.md) 和 [全局规范索引](../architecture/PLATFORM-ARCHITECTURE-STANDARDS.md)。


## 目标与边界

本方案将管理员用户/设备管理纳入统一的 3A（Authentication、Authorization、Accounting）安全控制体系。目标是落实可验证的身份认证、默认拒绝的授权决策和可追溯的操作审计。工程实现对齐 3A 控制原则，不等同于取得任何法规、标准或第三方合规认证；正式合规结论仍需结合部署、运维、组织制度和独立审计。

本方案继续遵循现有项目约束：
- PostgreSQL 作为持久化与事务边界，不引入 Redis。
- 生产 OPAQUE 原型开关保持关闭；不因 RBAC/审计工作改变认证协议或生产登录方式。
- 所有权限检查在服务端执行，UI 隐藏不是安全边界。
- 资源所有权与角色权限分开校验；普通用户只能访问自己的账户、设备、会话、设置和个人节日。
- 高风险状态变更与审计记录在同一 PostgreSQL 事务提交。
- 不记录密码、OPAQUE 消息/凭据、恢复码、邮箱 token、Cookie、Session token、SecureChannel 密钥或原始请求体。

## 3A 控制模型

### Authentication（身份认证）

- 复用现有认证入口、AuthSession、AuthDevice、credentialVersion 和 OPAQUE/legacy 认证边界。
- 每个管理请求都重新从服务端会话解析 actor；不能信任请求体中的 userId、role、deviceId 或权限列表。
- 会话必须未撤销、未过期，credentialVersion 必须与当前凭据版本一致；设备绑定会话必须检查设备仍为 ACTIVE。
- 高风险操作采用 step-up authentication：角色/权限变更、强制撤销其他管理员会话、导出审计日志等必须要求近期重新认证；未来启用 TOTP 后可将第二因子纳入策略。
- 当前尚未实现的 TOTP 不作为已具备能力，不允许用普通 Session 冒充 MFA。

### Authorization（访问授权）

采用数据库驱动的 RBAC：
- Role：角色定义。
- Permission：稳定的权限标识及说明。
- RolePermission：角色到权限的显式授权关系。
- UserRoleAssignment：用户角色分配，包含授予者、时间、可选到期时间和撤销信息。
- 角色不隐式继承；权限必须显式授予，避免隐式扩大授权范围。
- 默认拒绝（deny by default），无权限或授权数据不可用时拒绝访问。
- RBAC 决定“能否执行某类操作”；资源归属/状态等 ABAC 条件决定“能否对这个具体对象执行”。两者必须同时满足。

首批系统角色建议：
- USER：个人账户、个人设置、个人节日和本人设备/会话管理。
- CONTENT_ADMIN：维护中国节日、法定规则和年度调休数据。
- USER_ADMIN：查询用户、查看设备/会话元数据、执行受控的用户/设备管理。
- SECURITY_ADMIN：管理安全策略、角色分配及高风险安全操作；自身角色变更必须由另一名有权主体完成。
- AUDITOR：只读访问审计日志和安全事件，不拥有业务写权限。
- SUPER_ADMIN：仅作为受控紧急管理角色；默认不分配，使用需强认证并完整审计。

旧 User.role（USER/ADMIN）仅用于迁移兼容。迁移时将 ADMIN 映射为明确的管理角色组合，将 USER 映射为 USER；迁移完成后业务代码统一使用权限标识，不再散落比较 role 字段。禁止因旧 ADMIN 字段自动获得未来新增的所有权限。

建议的权限命名空间（以权限种子数据为准）：
- user.read、user.update、user.disable
- user.roles.read、user.roles.assign、user.roles.revoke
- device.read、device.revoke
- session.read、session.revoke、session.revoke_all
- audit.read、audit.export
- festival.read、festival.create、festival.update、festival.delete
- holiday_rules.read、holiday_rules.import、holiday_rules.activate、holiday_rules.delete
- annual_schedule.read、annual_schedule.import、annual_schedule.activate、annual_schedule.delete
- rbac.roles.read、rbac.roles.manage、rbac.permissions.read

关键授权约束：
- 管理员只能授予自己拥有且被明确允许委派的权限；不得通过角色管理给自己提权。
- 不允许移除最后一个可用的安全管理员；角色变更需检查锁定/并发竞争。
- 高风险权限分离：AUDITOR 不得修改业务数据或授权；CONTENT_ADMIN 不得管理用户凭据、角色和会话；USER_ADMIN 不得读取秘密凭据材料。
- 用户自助操作始终加 userId 所有权条件，不允许仅凭资源 ID 操作其他用户对象。
- 访问控制决策集中在统一 authorize/requirePermission 服务，API route、Server Action、页面数据加载都调用同一授权层。

### Accounting（操作审计）

建立统一、追加式 AuditEvent（或扩展现有 AuthAuditEvent）审计模型，记录：
- actorUserId、actorSessionId、actorDeviceId（允许匿名/系统 actor）。
- action / permission、resourceType、resourceId。
- outcome：SUCCESS、DENIED、FAILURE。
- occurredAt（PostgreSQL 时钟）、requestId/correlationId。
- 来源 IP（按隐私和保留策略处理）、User-Agent 摘要。
- 经过白名单筛选、脱敏的 before/after 摘要或变更字段。
- failureCode / reasonCode；不保存原始异常、SQL、请求体或秘密材料。

审计覆盖：
- 登录成功/失败、登出、凭据变更、恢复流程、恢复码签发/轮换/消费、设备注册/撤销、Session/安全通道撤销。
- 用户资料、账户设置、个人节日的创建/修改/删除。
- 管理员查询用户/设备等敏感数据、角色分配/撤销、强制登出、节日规则/年度安排导入与启停/删除。
- 权限拒绝、step-up 失败、异常授权状态。
- 普通日历只读渲染不逐次记业务审计，避免高频噪声；敏感数据查看、导出和所有管理变更必须记录。

完整性和访问保护：
- 审计记录只能追加；应用层不提供 UPDATE/DELETE API。
- 数据库迁移建立必要索引、约束；应用数据库角色应尽可能限制审计表 UPDATE/DELETE。
- 高风险变更和对应审计写入同一事务，审计失败则变更回滚（fail closed）。
- 查询审计日志需要 audit.read；导出需要 audit.export + step-up，并记录导出行为。
- 审计页面支持按时间、操作者、动作、对象、结果筛选和分页；敏感字段默认脱敏。
- 明确保留期限、归档和删除策略；如需防 DBA 篡改，后续增加外部不可变/WORM 日志归档或独立审计存储。单靠同一 PostgreSQL 管理域内的 append-only 约束不能宣称抵御数据库超级用户篡改。

## 管理功能范围

- 用户目录：分页、邮箱/昵称搜索、状态与角色筛选；列表仅展示业务所需的最少信息。
- 用户详情：基本资料、角色、设备、会话、安全事件摘要；禁止展示密码 hash、OPAQUE record、恢复码摘要或密钥材料。
- 设备管理：设备状态、标签、创建时间、最近活动、关联会话；当前操作者设备明确标识。
- 会话管理：有效/已撤销/过期状态；当前会话明确标识。
- 强制撤销设备/Session/用户全部 Session：复用原子撤销服务，联动撤销 SecureChannel 与待处理 RecoveryChallenge。
- RBAC 管理：角色与权限只读目录、角色分配/撤销、授权有效期、授予者审计；高风险操作 step-up。
- 审计中心：只读筛选、详情和受控导出；审计员与安全管理员权限分离。

## 实施阶段与验收

1. **数据模型与迁移**：Role、Permission、RolePermission、UserRoleAssignment、统一 AuditEvent；旧 User.role 数据映射；种子数据可重复执行。
2. **授权核心**：集中权限解析、requirePermission、资源所有权检查、deny-by-default；并发安全的角色授予/撤销；高风险 step-up 接口边界。
3. **审计核心**：统一审计写入服务、脱敏白名单、事务内审计、拒绝/失败事件；追加式访问策略。
4. **安全管理 API**：用户/设备/Session 查询和强制撤销；RBAC 管理 API；所有接口统一鉴权与审计。
5. **管理 UI**：用户、设备、角色/权限、审计页面；当前用户/设备标记；分页筛选和敏感字段脱敏。
6. **回归与威胁测试**：跨用户越权、角色提权、最后管理员锁死、并发授权竞争、撤销竞态、审计写入失败回滚、审计敏感字段泄漏、管理员自我撤销保护。

验收必须包括：
- 未认证 401；已认证但无权限 403；未知权限默认拒绝。
- 用户 A 不能访问/修改/撤销用户 B 的资源。
- 直接构造 API 请求不能绕过 UI 权限。
- 角色撤销后旧 Session 的权限立即失效（每次请求读取/验证当前授权版本或等价的可靠失效机制）。
- 角色变更和高风险管理操作均有 actor、目标、结果和时间审计。
- 审计写入失败时高风险变更不提交。
- 不出现秘密凭据、token、恢复码或加密材料进入审计日志。
- 所有集成测试使用隔离 PostgreSQL；不接触生产数据库。


### 登录失败事件的补充约定

- 传统密码验证失败、未知账号、凭据版本竞争拒绝，以及 OPAQUE finish 的无效凭据/挑战拒绝，统一记录 `LOGIN_FAILURE / FAILURE`。
- 未知账号事件允许 actor/user 引用为空；事件 metadata 仅允许固定认证方式与 reasonCode。禁止写入邮箱、密码、请求体、OPAQUE 消息、挑战 ID、token、Cookie、IP 或原始异常。
- 登录失败审计为 best-effort，不得改变认证接口对外的通用响应；成功认证与 Session 签发仍要求审计同事务提交。

- OPAQUE finish 必须区分 challenge/state、协议证明和 Session 签发阶段；Session 持久化或 LOGIN_SUCCESS 审计故障不得误记为 `LOGIN_FAILURE`。

- OPAQUE finish 阶段标记由异步依赖回调更新，TypeScript 类型应避免错误地将回调赋值忽略后窄化为初始字面量；阶段边界运行时逻辑保持 challenge/protocol/session。
