# SSO 与 Calendar 数据所有权及迁移映射

> 基线：feat/opaque-rfc9807-prototype @ fde85ffa254bb18f37140ecabfa3676893f39de7。基于 Prisma schema 静态分析；仍需核验 migration SQL、原始 SQL 与实际数据。

## 1. 数据库边界
- SSO 与 Calendar 使用独立 PostgreSQL server/cluster、独立凭据、网络策略、备份恢复域。
- 禁止跨库 SQL、FDW/dblink、共享数据库账号和跨应用外键；同一实例不同 database/schema 不算物理隔离。
- Calendar 仅保存不可变 SSO subject ID，不复制密码、OPAQUE record、设备、Session 或权威角色。
- 跨应用身份/展示信息通过受控 SSO API 获取；展示快照不得作为身份或授权依据。

## 2. Prisma Model 所有权
### SSO：18 个
| Model | 职责 |
|---|---|
| User | 平台主体与当前账户资料；迁移为 SSO Subject |
| UserCredential | LEGACY_SCRYPT/OPAQUE 凭据与版本 |
| OpaqueServerKeyVersion | 密钥元数据登记 |
| AuthKeyRotation | KEK 轮换状态机 |
| AuthSession | 登录会话 |
| AuthDevice | 设备公钥与撤销状态 |
| RecoveryChallenge | 设备恢复挑战 |
| SecureChannel | 设备安全通道状态与密钥封装 |
| AuthAuditEvent | 当前认证审计；未来统一追加式 AuditEvent |
| AuthRateLimit | 持久化限速 |
| PasswordResetToken | 密码重置 token 摘要 |
| PasswordResetEmailControl | 邮件预算/熔断状态 |
| OpaqueLoginState | 加密的单次 OPAQUE 登录状态 |
| OpaqueRegistrationChallenge | OPAQUE 凭据登记挑战 |
| OpaqueAccountRecovery | 账号恢复状态机 |
| OpaqueAccountRecoveryToken | 邮件确认 token 摘要 |
| OpaqueRecoveryCode | 一次性恢复码摘要 |
| OpaqueRecoveryRegistrationChallenge | 恢复后重新登记挑战 |

### Calendar：5 个
| Model | 职责 | 目标变化 |
|---|---|---|
| CalendarSettings | 用户日历展示配置 | userId 改为不可变 subject ID |
| CustomFestival | 个人/公开自定义节日 | userId 改为 subject ID；保留所有权检查 |
| ChinaFestival | 中国节日定义库 | 不依赖 User，留 Calendar |
| StatutoryRuleSet | 法定规则版本 | importedById 改为导入者 subject ID |
| AnnualHolidaySchedule | 年度放假调休版本 | importedById 改为导入者 subject ID |

机械搬迁阶段不得修改上述四处 User 关联。身份映射和跨库迁移方案审核通过后，才在独立 migration 中移除 Calendar 对 SSO User 的外键。

## 3. 关键关系
- 当前 Calendar 外键：CalendarSettings.userId -> User.id；CustomFestival.userId -> User.id；StatutoryRuleSet.importedById -> User.id；AnnualHolidaySchedule.importedById -> User.id。
- SSO 内部关系必须留在 SSO 同库：User/UserCredential；User/AuthSession/AuthDevice；User+Session+Device 的 RecoveryChallenge 与 SecureChannel 复合约束；AuthKeyRotation 与 OpaqueServerKeyVersion 的 old/new KEK 复合外键；OpaqueAccountRecovery 与 token/code/challenge。
- 不得把 SSO 内部关系错误拆散成跨库外键。

## 4. 迁移顺序
1. 确定旧 User.id 是否直接保留为不可变 SSO subject ID；若保留 UUID，必须保证全局唯一、永不复用。
2. 在隔离环境先迁 SSO 主体和安全数据，按外键依赖顺序迁移并核对数量、唯一约束和关系完整性。
3. 迁移 Calendar 五个业务模型；用户和导入者引用改为 subject ID，保留历史可追溯性。
4. 按 subject ID 核对设置归属、个人节日所有权、导入者及停用/删除用户后的数据保留策略。
5. 非生产环境先切换身份 API，再让 Calendar 通过 OIDC 与 SDK 接入；逐步移除 Calendar 对 User/Session/credential 的访问。
6. 保留可回滚映射与核对窗口；跨库双写必须先定义幂等、冲突解决和失败补偿。

## 5. 事务与审计边界
- Calendar 设置/节日操作只在 Calendar DB 内提交；授权决策来自 SSO，具体对象/租户条件由 Calendar 本地执行。
- SSO 凭据、设备、Session、恢复操作只在 SSO DB 内提交，并写同库审计/outbox。
- Calendar 业务审计进入 SSO 时使用服务端审计 API 或 transactional outbox + 重试/幂等；不能声称两个数据库原子提交。
- 撤权不能只依赖最终一致的异步事件；敏感操作应在线向 PDP 决策或使用可即时失效的版本/撤销机制。

## 6. 待核验
- [ ] migration SQL 中未体现在 Prisma schema 的外键、trigger、index 和数据变换。
- [ ] 原始 SQL/事务是否依赖跨域 User 行锁或级联删除。
- [x] 账号删除策略已确定：只做逻辑删除；SSO 与所有子应用中的用户引用数据保持不变。
- [ ] 管理员导入者的历史展示和审计保留期限。
- [ ] 头像二进制由 SSO 所有；Calendar 如需展示则通过受控 API，不复制身份数据。
- [ ] User.role 到 SSO RoleAssignment 的映射与最小权限策略。
- [ ] AuthAuditEvent metadata 的敏感字段审查。

## 7. Migration SQL 审查发现

已读取当前分支全部 22 个 migration SQL 文件。以下是对拆分最重要的数据库事实：

1. 初始 migration 将 `CalendarSettings.userId` 与 `CustomFestival.userId` 外键指向 `User.id`，删除 User 会级联删除两类 Calendar 数据（`ON DELETE CASCADE`）。
2. 后续导入数据 migration 将 `StatutoryRuleSet.importedById` 与 `AnnualHolidaySchedule.importedById` 指向 User，并采用 `ON DELETE RESTRICT`。删除用户会被历史导入者引用阻止。
3. 身份安全 migration 将 `UserCredential`、`AuthSession`、`AuthDevice`、`RecoveryChallenge`、`SecureChannel`、密码重置与 OPAQUE 状态关联到 User；这些关系应完整留在 SSO 同一数据库。
4. `20261215100000_auth_composite_ownership_constraints` 将 Session/Device/RecoveryChallenge/SecureChannel 绑定关系提升为复合外键，约束 owner、session、device 必须一致。迁移不能退化成只按单列 ID 导入。
5. KEK rotation migration 使用对旧/新 key version 的复合外键，并在后续 migration 中增加 purpose 约束；必须按引用顺序保留完整性。
6. OPAQUE recovery migrations 建立 Recovery -> Token/RecoveryCode/RegistrationChallenge 的关系，并用额外完整性约束保护 user/recovery 归属。应作为一个完整 SSO 安全域迁移。
7. 当前 migration SQL 未发现 Calendar 表直接引用认证子表（Session/Credential/Device）的证据；已确认的跨域耦合集中在 User 外键。但原始 SQL、运行时事务和实际数据仍需进一步核验。

## 8. 账号逻辑删除与用户引用保留（已确认的架构约束）

账号删除只执行逻辑删除，不物理删除主体记录。该约束适用于 SSO 模块及所有子应用：

- SSO Subject 的稳定 ID 永久保持不变、不复用；逻辑删除只更新主体状态/删除标记及必要的时间戳、操作者和原因元数据。
- SSO 内部用户引用（凭据、会话、设备、恢复、安全审计等）不得因账号删除而触发数据库级联删除。认证凭据、活跃会话和设备的安全处置由明确的账号删除状态机执行，例如禁止新登录、撤销活动会话/设备和阻止恢复流程；这属于安全状态变更，不是删除用户引用记录。
- Calendar 及其他子应用中的 `subjectId`、`userId`、`importedById` 等用户引用字段保持原值，不清空、不改写、不匿名化、不转移，也不删除对应业务记录。
- 子应用保留历史用户归属；当需要展示已逻辑删除用户时，应通过受控 SSO 查询返回明确的已删除/不可用状态。不得因为 SSO 不再允许登录就把历史引用视为无效或重新分配。
- 逻辑删除与账号停用、单个应用权限撤销是不同操作。停用可限制认证；应用权限撤销只影响指定应用/资源；逻辑删除是主体生命周期终态标记，三者需有独立审计事件与状态语义。
- 独立数据库之间不建立跨库外键；子应用仍保存原始稳定 subject ID。数据完整性由应用服务层校验和审计保证，而不是跨库级联。
- 账号逻辑删除应幂等、可审计；重复请求不得改变既有 subject ID 或子应用数据。不得实现后台任务清空历史用户引用的补偿逻辑。

因此，当前 schema 中原本指向 User 的 Calendar 外键在拆分时会因物理数据库隔离而改为稳定 subject ID 字段（无跨库 FK），但字段值及关联业务记录必须原样保留。旧 schema 的 `ON DELETE CASCADE` / `RESTRICT` 语义不得被迁移成账号删除时的跨应用数据删除行为。
