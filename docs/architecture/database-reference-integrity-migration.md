# 存量数据库逻辑引用完整性审计矩阵

> **HISTORICAL / SUPERSEDED — 历史审计工作底稿：** 本文中的 Prisma / `@relation` / 旧 FK 统计仅描述历史基线，不是当前 ORM 或迁移指令。Drizzle 是当前唯一数据库权威；历史 Prisma SQL 只读归档且禁止执行。当前实施规则以 [全局数据库与 API 契约规范](./database-and-api-contract-standard.md) 和 [逻辑引用清单](../LOGICAL-REFERENCE-INVENTORY.md) 为准。


> 状态：静态代码审计工作底稿（2026-12-22）。  
> 适用范围：初始审计基线为 23 个 Model、27 个 `@relation` 声明（23 条正向关系 + 4 条反向导航）；当前关系清理状态见第 14、15 节。  
> 重要：早期章节保留当时的审计快照。当前仓库已包含前向 FK 清理 Migration，且 GitHub Actions 隔离数据库目录检查通过；生产数据库是否执行该 Migration 仍需通过独立发布流程确认。

## 1. 审计目标与口径

初始审计基线曾有 27 个 Prisma `@relation` 声明，其中 23 条为正向关系、4 条为反向导航字段。该数量已通过历史提交 `7944dec6a20fd4a46f122b86ca7f39ca882ba013` 的 `prisma/schema.prisma` 复核。该数量是历史盘点快照，不代表当前 Schema；当前 Schema 已清理为零关系声明。审计目标不是机械删除关系字段，而是逐一确认：

- 哪个服务负责写入引用；
- 目标记录是否存在、状态是否合法；
- 复合引用的所有者/用途/版本是否一致；
- 检查与写入是否在同一事务；
- 并发状态变化是否通过行锁、条件更新或唯一约束保护；
- 原生 SQL、批量写入和脚本是否绕过应用校验；
- 是否有负向测试证明跨用户/跨用途引用被拒绝。

## 2. 关系矩阵

| 引用关系 | 当前写入/校验入口（静态观察） | 当前状态与整改要求 |
|---|---|---|
| UserCredential.userId → User.id | OPAQUE 注册开始/完成、密码重置、Session 持久化 | Session 持久化会锁 User；注册和密码重置也有 User 行检查/锁。仍需逐一验证所有 Credential 写入入口和并发测试。 |
| AuthSession.userId → User.id | `lib/session.ts` 的 `persistAuthSession`、`persistOpaqueAuthSession` | 两个服务均在事务中锁定 User，并检查凭据版本；可作为应用层校验基线。 |
| AuthSession(deviceOwnerId, deviceId) → AuthDevice(userId, id) | `lib/security/auth-persistence.ts` | 恢复完成查询现在同时校验 `userId`、`deviceOwnerId`、`deviceId`；设备撤销只更新三者一致的 Session。Session 创建目前不设置设备字段；仍需定位其他潜在写入入口。 |
| AuthDevice.userId → User.id | 设备恢复/撤销服务 | 撤销服务会按 userId + deviceId 锁定设备；当前树中尚未定位完整生产设备创建入口，需继续核查。 |
| RecoveryChallenge.userId → User.id | `completeRecoveryWithChallenge` | 完成服务先锁定 AuthDevice，再按 userId/sessionId/deviceId 查询 Session 和 Challenge；校验关系与状态。Challenge 创建入口仍需完整定位。 |
| RecoveryChallenge(userId, sessionId, deviceId) → AuthSession(userId, id, deviceId) | `completeRecoveryWithChallenge` | 完成时按完整三元组校验 Session；必须确保所有 Challenge 写入入口采用同一约束。 |
| RecoveryChallenge(userId, deviceId) → AuthDevice(userId, id) | `completeRecoveryWithChallenge` | 完成时按 userId + deviceId 校验并锁定设备；撤销路径按同一设备范围更新。 |
| SecureChannel.userId → User.id | `auth-persistence.ts`、OPAQUE 恢复完成 | 撤销/恢复路径按 userId 批量更新；需定位 SecureChannel 创建入口并验证 User/Session/Device 复合关系。 |
| SecureChannel(userId, sessionId, deviceId) → AuthSession(userId, id, deviceId) | `auth-persistence.ts` | Session 撤销与恢复服务按 sessionId/userId/deviceId 处理；创建入口仍需定位和补测。 |
| SecureChannel(userId, deviceId) → AuthDevice(userId, id) | `auth-persistence.ts` | 设备撤销按 userId/deviceId 撤销 Channels；创建入口仍需定位和补测。 |
| AuthAuditEvent.userId → User.id | 多个认证/恢复服务 | 事件写入使用服务端用户上下文；尚无账号逻辑删除实现。目标是保留 Subject ID，不允许 SET NULL；需要为未来逻辑删除验证审计关联。 |
| CalendarSettings.userId → User.id | `calendar-bootstrap.ts`、`app/api/settings/route.ts` | 使用已认证用户 ID 执行 upsert；需要将身份存在/ACTIVE 状态校验收口到 Calendar 服务端认证上下文，不能依赖物理 FK。 |
| CustomFestival.userId → User.id | `app/api/festivals/*` | 创建/更新按当前认证用户 ID 和 PERSONAL scope 过滤；需检查所有写入路径及管理员 PUBLIC 数据语义。 |
| StatutoryRuleSet.importedById → User.id | `app/api/admin/holiday-rules/import/route.ts` | 写入者来自已认证管理员；需要保留导入者历史 ID，不依赖删除/级联。 |
| AnnualHolidaySchedule.importedById → User.id | `app/api/admin/annual-schedules/import/route.ts` | 写入者来自已认证管理员；需要保留导入者历史 ID，不依赖删除/级联。 |
| PasswordResetToken.userId → User.id | `password-reset.ts`、忘记/重置密码 routes | 预留 Token 时先条件更新 User，再同事务写 Token；消费时锁 User 并校验 Token。应用层校验较完整，仍需测试无 User/并发过期路径。 |
| OpaqueLoginState.userId → User.id | `opaque-login-state.ts` | 创建时锁 User 并替换待处理状态；消费时按 id + userId 原子领取。 |
| OpaqueRegistrationChallenge.userId → User.id | OPAQUE registration start/finish routes | 开始时锁 User、创建 Challenge；完成时锁 User 并按 challengeId + userId + 未消费状态校验。 |
| OpaqueAccountRecovery.userId → User.id | `opaque-account-recovery-email.ts`、恢复完成服务 | 创建/确认/完成流程锁 User，并复核 credentialVersion、状态和有效期。 |
| OpaqueAccountRecoveryToken.recoveryId → OpaqueAccountRecovery.id | `opaque-account-recovery-email.ts` | Recovery 与 Token 在同一事务创建；确认流程联合读取并校验 Recovery/User 归属。需增加跨恢复事务负向覆盖。 |
| OpaqueRecoveryCode.userId → User.id | `opaque-recovery-code-store.ts`、`opaque-recovery-code-consumption.ts` | 创建和消费前锁 User，并校验 OPAQUE credential/version；有集成测试覆盖消费、重放和错误用户。 |
| OpaqueRecoveryCode.consumedByRecoveryId → OpaqueAccountRecovery.id | `opaque-recovery-code-consumption.ts` | 同一事务先按 id + userId + credentialVersion 锁定 Recovery，再按同一 userId 锁定 Code 后写入 consumedByRecoveryId；已补充跨用户 recoveryId 负向断言。历史模拟外键 Trigger 已有前向删除 Migration，尚待隔离 DB 验证。 |
| OpaqueRecoveryRegistrationChallenge(userId, recoveryId) → OpaqueAccountRecovery(userId, id) | `opaque-recovery-registration.ts`、恢复完成服务 | 开始时由 Recovery 解析 userId 并锁 User/Recovery；完成时按 userId + recoveryId + challengeId 复核。需补齐跨用户和并发状态负向测试。 |
| AuthKeyRotation.oldKekId/oldKekPurpose → OpaqueServerKeyVersion(id, purpose) | 新增 `lib/security/auth-key-rotation.ts` 的 `startAuthKeyRotation` | 服务在同一 Serializable 事务中按 ID 排序锁定两个 KeyVersion，验证存在性、purpose=KEK 和状态后创建 Rotation；集成测试已改为调用服务，不再依赖 P2003 外键错误。尚未接入生产轮换工作流。 |
| AuthKeyRotation.newKekId/newKekPurpose → OpaqueServerKeyVersion(id, purpose) | `startAuthKeyRotation` | 与旧 KEK 相同事务锁定并校验；仅允许 PREPARED 的新 KEK。部分唯一索引继续作为并发唯一性约束。尚未接入生产轮换工作流。 |

反向导航声明（User 的导入记录集合、OpaqueServerKeyVersion 的轮换集合）不额外形成独立数据库引用，但会影响 Prisma Client 查询导航。

## 3. 已发现的重点风险

### 3.1 用户数据级联行为

现有历史 Migration 多处使用 `ON DELETE CASCADE`，包括凭据、Session、设备、恢复记录、日历设置和自定义节日。该行为与已确定的账号逻辑删除和永久保留历史资料/引用原则冲突。

整改原则：

- 账号删除只更新 SSO Subject 状态，不物理删除 User/Subject 行。
- 子应用中的 Subject ID、导入者 ID、审计主体 ID 和业务归属全部保留。
- 不通过删除用户来清理 Session、Challenge、Credential；使用显式状态变更和撤销事务。
- 不将级联动作转换成另一个数据库 Trigger。

### 3.2 SET NULL 历史引用

- `AuthAuditEvent.userId` 不得因账号删除而置空；审计主体引用必须保留。
- `OpaqueRecoveryCode.consumedByRecoveryId` 的历史关系应保留；恢复事务记录采用明确生命周期，而不是删除后清空引用。

### 3.3 复合引用

复合引用必须在同一事务中检查完整业务身份，不能只检查目标主键存在：

- Session / Device：同一 User。
- RecoveryChallenge / Session / Device：三者 userId、sessionId、deviceId 一致。
- SecureChannel / Session / Device：三者 userId、sessionId、deviceId 一致。
- KeyRotation / KeyVersion：keyId 与 purpose 同时匹配，且状态符合轮换状态机。
- RecoveryRegistrationChallenge / Recovery：userId 与 recoveryId 同时匹配。
- RecoveryCode / consuming Recovery：同一 userId，且 Recovery 状态/credentialVersion/有效期满足消费规则。

## 4. 已实施的 Trigger 移除前置工作

- [x] 恢复码消费服务在同一事务内校验 User、Credential、Recovery、RecoveryCode 的归属与版本。
- [x] 增加跨用户 recoveryId 负向集成断言，证明应用服务拒绝把用户 A 的恢复码绑定到用户 B 的 Recovery。
- [x] 新增 `20261222181000_remove_opaque_recovery_owner_trigger` 前向 Migration，删除历史 Trigger/Function。
- [ ] 尚未在隔离 PostgreSQL 上执行该 Migration 和集成测试。
- [ ] 尚未应用到其他数据库环境。

## 5. 仍需补齐的审计

1. 定位 AuthDevice、RecoveryChallenge、SecureChannel 的全部创建路径。
2. 定位 AuthKeyRotation 的实际写入路径；若功能尚未启用，明确标记为未使用模型并避免留下未经保护的写入口。
3. 对 CalendarSettings、CustomFestival、导入者和 AuthAuditEvent 写入路径，验证认证主体有效性和账号逻辑删除后的行为。
4. 对所有原生 SQL、`createMany`、批量更新和脚本进行绕过检查。
5. 为每项引用补齐目标不存在、跨用户、跨用途、状态失效、并发删除/撤销和重复请求测试。
6. 测试通过后，才能在新 Migration 中移除其余历史物理外键。

## 6. 验收边界

- 本矩阵是基于 Git 仓库源码的静态审计，不代表数据库实际约束已被删除。
- 本轮没有连接数据库、没有运行 Migration/Seed/Reset、没有运行集成测试。
- 历史 Migration 不得修改；所有约束移除都必须新增前向 Migration。
- `relationMode = "prisma"` 在本项目明确禁止；所有引用均以标量 ID 和同事务应用层验证实现。


## 6. 集成测试夹具清理整改（2026-12-22）

新增 `tests/helpers/delete-user-fixtures.ts`，将测试用户及其关联记录的清理改为显式事务操作，不再通过删除 User 触发数据库级联。

已接入该清理函数的集成测试：
- `auth-persistence.integration.test.ts`
- `auth-session-version.integration.test.ts`
- `opaque-account-recovery-completion.integration.test.ts`
- `opaque-account-recovery-email.integration.test.ts`
- `opaque-auth-session.integration.test.ts`
- `opaque-login-completion.integration.test.ts`
- `opaque-login-http.integration.test.ts`
- `opaque-login-state.integration.test.ts`
- `opaque-recovery-code-consumption.integration.test.ts`
- `opaque-recovery-code-store.integration.test.ts`
- `opaque-recovery-registration.integration.test.ts`

清理顺序先删除恢复事务、恢复码和恢复令牌等关联记录，再删除会话通道、恢复挑战、会话和设备，最后删除用户及其他用户关联数据。多用户 fixture 按明确 ID 集合清理，避免影响并行测试。

该整改仅覆盖上述测试 fixture 清理路径，不代表所有测试、脚本和生产业务写入路径已完成逻辑引用整改；仍需继续检查其他删除入口，并在隔离测试数据库中验证。


## 7. Prisma 关系导航逐步移除（2026-12-22）

- [x] `lib/session.ts:getCurrentUser()` 已将 `AuthSession → User → UserCredential` 嵌套 `include` 改为显式 SQL `JOIN`。
- 查询仍在单条 PostgreSQL 语句中读取 Session、User 和 Credential Version，避免拆分查询后产生不同语句快照；关联条件只使用标量 ID。
- 会话撤销、过期、邮箱缺失和 Credential Version 不匹配时仍按原逻辑拒绝，并对过期/版本不匹配的会话执行条件撤销。
- 本项仅移除了一个运行路径中的 Prisma 关系导航，不代表 Schema 的 `@relation` 已移除，也不代表其他 API 的关系导航已清理。
- 尚待隔离 PostgreSQL 上执行 `pn typecheck`、相关集成测试及全量测试；在验证前不标记为运行时通过。

### 后续关系导航清理清单

静态检索还发现以下认证入口通过 `User.credential` 导航读取 `UserCredential`，尚未整改：

- [x] `app/api/auth/login/route.ts`：改为单条显式 SQL JOIN 读取用户与凭据方案/版本，保留无凭据旧账号兼容和 `persistAuthSession` 的版本二次校验。
- [x] `app/api/auth/forgot-password/route.ts`：改为单条显式 SQL JOIN 读取 authScheme，保留 OPAQUE 账号不签发传统密码重置令牌的规则。
- [x] `app/api/account/password/route.ts`：密码变更前改为按 `UserCredential.userId` 显式查询 authScheme；事务内保留按 userId 的二次校验、User 行锁和并发保护。
- [x] `app/api/auth/opaque/login/start/route.ts`：改为单条显式 SQL JOIN 读取 OPAQUE record、keyId 和 credentialVersion。
- [x] `app/api/auth/opaque/login/finish/route.ts`：改为单条显式 SQL JOIN 读取 OPAQUE scheme、keyId 和 credentialVersion。
- [x] `app/api/auth/opaque/recovery/start/route.ts`：改为单条显式 SQL JOIN 读取 OPAQUE scheme、record 和 keyId。

下一批应逐个改成按 `User.id` / `User.email` 显式 JOIN `UserCredential.userId` 的查询。涉及登录和恢复的关键读取应优先保持单条 SQL 语句快照；密码变更仍须保留事务内 User 行锁及二次 authScheme 检查。此清单来自静态检索，不能视为已完成整改。


## 7. 撤销查询与引用创建校验的分层边界（2026-12-23）

认证设备与 Session 域采用以下一致规则：

- 撤销设备前必须按 AuthDevice 主键及调用者 userId 锁定并验证设备所有权；验证成功后，按不可变 deviceId 清理全部依赖 Session、SecureChannel、RecoveryChallenge，不使用依赖行中的冗余 userId/deviceOwnerId 缩小清理范围。
- 撤销单个 Session 时先通过 tokenHash 锁定 AuthSession，随后按其全局唯一 sessionId 清理 Channel/Challenge；用户级撤销先锁 User、取得完整 sessionId 集合，再按该集合清理。
- 所有创建/更新入口仍需在同一事务中校验 User、Credential、Device、Session、Challenge 的复合归属与状态；撤销路径的规范 ID 清理规则不能作为写入校验的替代。
- 当前 AuthDevice、SecureChannel、RecoveryChallenge 的生产创建入口尚未定位；AuthSession 生产创建入口为 persistAuthSession/persistOpaqueAuthSession。新增相关生产功能前必须先提供领域服务，不允许 API route 直接写入这些表。

此处是静态源码审计结果，不代表 Schema 外键已移除。后续继续对 OPAQUE Recovery 和 KeyVersion 业务域逐一核查。


## 8. OPAQUE Recovery 与 KEK 轮换业务域审计（2026-12-23）

本轮已完成以下静态审查：

1. OPAQUE 邮箱恢复 Token：确认 Token 只存 digest；确认启动、确认均按 User → UserCredential → Recovery → Token 的事务锁顺序执行，并在最终消费时重新验证 owner、状态、credentialVersion 和有效期。
2. OPAQUE 恢复码：确认 recoveryId 由服务端解析 owner/version，消费服务在锁定事务内复核用户、凭据、恢复事务和恢复码的归属及状态；消费与状态推进原子提交。
3. 恢复注册挑战：确认 userId 由 Recovery 派生，创建/完成均复核 userId、recoveryId、credentialVersion、状态和 TTL；重复开始会消费旧待处理挑战。
4. 恢复完成：确认凭据替换、版本递增、恢复事务完成、其他恢复材料失效、用户设备/Session/Channel/Challenge 撤销及审计事件在同一数据库事务中执行；并发完成只允许一个成功，且不会创建 Session。
5. KEK 轮换：确认 `startAuthKeyRotation` 在 Serializable 事务中锁定并校验两个 KeyVersion；测试覆盖错误用途、缺失 Key、单个进行中轮换和 ABORTED 后重新启动。当前未定位生产调用入口。

对应代码测试已由 GitHub Actions run `51257795146` 在隔离 PostgreSQL 环境验收成功（migration validation、typecheck/PostgreSQL tests/build/container 均成功）。

### 尚未完成

- AuthDevice、SecureChannel、RecoveryChallenge 的生产创建入口仍需定位；在领域服务和完整组合校验落地前，不允许新增 route 直接写入。
- AuthKeyRotation 尚无已定位的生产轮换工作流；保持为未接入生产的领域服务。
- AuthKeyRotation 与 OpaqueServerKeyVersion 的复合物理外键仍在 Prisma Schema 和历史 Migration 中。
- OPAQUE 1.1.0 压力测试与性能评估仍暂停，等待核验正式 1.1.1 发布及上游修复来源。

本节为静态源码审计记录，不代表物理外键已经移除，也不代表密钥轮换已投入生产。

## 9. Calendar 用户归属与版本时间线事务整改（2026-12-23）

已在当前代码批次中将以下写入路径改为显式应用层校验：

- CalendarSettings：事务内锁定 User，再按 userId upsert；bootstrap 和设置 API 共用服务。
- CustomFestival：创建时在 User 锁内读取当前 role 并派生 PERSONAL/PUBLIC；更新、删除在同一事务内验证 owner、scope 和当前 role；PUBLIC 可见性仅由持久化 scope 决定，不再依赖创建者当前角色。
- StatutoryRuleSet：导入、激活和删除通过 country 级 transaction advisory lock 串行化。
- AnnualHolidaySchedule：导入、激活和删除通过 country + year 级 transaction advisory lock 串行化。
- 管理员写操作在事务内锁定 User 并重新核验当前 ADMIN role；ChinaFestival 写操作也采用同一规则。
- 导入/激活/删除目标版本在取得业务键锁后重新读取，避免使用锁等待前读取的过期状态。

新增 PostgreSQL 集成测试覆盖 PUBLIC 节日创建者角色变化、跨用户修改/删除、scope 的数据库角色来源、缺失用户设置写入，以及年度安排/法定规则并发导入。

### 仍未完成

- 本轮尚未移除 CalendarSettings、CustomFestival、StatutoryRuleSet、AnnualHolidaySchedule 等模型的 Prisma @relation 或历史物理外键。
- 需要由 GitHub Actions 验证新服务类型检查、独立 PostgreSQL 集成测试、空库 Migration、Next.js Build 和 OCI 镜像构建。
- 尚未对所有 Calendar 查询 API 和后台只读 API 完成全面角色快照审查；当前批次重点保证写事务重新验证身份与权限。
- 数据库目录无物理外键门禁仍待所有模型整改完成后启用。

本节描述的是本次代码变更范围；不代表物理外键已经移除，也不代表本轮 CI 已通过。

## 10. Calendar 并发锁与目标记录锁补充

提交 `79d02d8` 的 CI 证明 Prisma 7 对 PostgreSQL `pg_advisory_xact_lock()` 返回的 `void` 类型无法通过 `$queryRaw` 反序列化。后续修正保留数据库事务级 advisory lock，只把返回值显式 cast 为 text，避免 Prisma 反序列化错误。

CustomFestival 的修改/删除路径在 User 行锁之后再锁定目标节日行，之后才执行 owner/scope 读取和变更。这样同一 PUBLIC 节日被不同管理员同时维护时也由目标记录锁串行化。

当前仅完成代码修正和文档记录，需由后续 GitHub Actions 在隔离 PostgreSQL 环境重新验证。

## 11. ChinaFestival JSONB 版本化读取与并发验收

`ChinaFestival.dateRule` 已新增 `dateRuleSchemaVersion` 整数列，初始值 1。读路径必须调用版本分派函数和严格 Zod schema；未知版本或不符合版本 1 结构的数据均拒绝继续进入日历计算/管理页面。写入路径由服务端设置版本号，客户端不能选择版本。

新增 Migration `20261223100000_china_festival_date_rule_version`，为存量行回填版本 1 并添加正数 CHECK；没有修改历史 Migration，也没有增加物理外键。

并发导入与激活集成测试采用不同管理员 Subject 执行，以确保验证的是 PostgreSQL 业务键 advisory lock，而不是同一 User 行锁带来的偶然串行化。等待当前提交对应 GitHub Actions 验收。

## 12. 认证生产引用写入路径盘点

当前分支扫描范围为 83 个应用 API、lib/security、lib/session、lib 和 scripts TypeScript 源文件。已确认 AuthSession、OpaqueLoginState、OpaqueAccountRecovery/Token、OpaqueRecoveryCode、OpaqueRecoveryRegistrationChallenge、AuthKeyRotation 的生产创建路径均集中在领域服务，并在事务中执行 owner、credentialVersion、状态或 key purpose 校验。

AuthDevice、SecureChannel、RecoveryChallenge 尚未发现生产 create/createMany/upsert 或 SQL INSERT 入口；其创建操作仅在集成测试 fixture 中出现。后续若实现对应业务功能，必须先实现事务服务并显式校验 user/device/session 完整组合，不能直接由 HTTP route 写入。

本轮另外修正：
- OpaqueLoginState 的过期时间必须在 User 和 UserCredential 行锁取得后采样，避免长时间等待造成已过期记录。
- OPAQUE Recovery Code 明文仅在用户/凭据/模式/fresh proof 校验通过后生成；写入失败时清除内存数组引用。

本轮没有移除任何 Prisma relation 或物理外键。物理外键清理仍需在所有引用模型盘点完成后统一实施。

## 13. OpaqueRegistrationChallenge 写入路径服务化

OPAQUE 原型注册 start/finish 的事务写入已从 HTTP Route 提取至 `lib/security/opaque-registration.ts`。服务分别负责创建并替换 pending challenge、owner 绑定、有效期、credentialVersion 与 Legacy scheme 检查，以及原子消费和凭据 record 更新。Route 不再直接 Prisma 写入 UserCredential 或 OpaqueRegistrationChallenge。

新增 PostgreSQL 集成测试覆盖 owner mismatch、挑战单次消费、并发 start/finish、密码 hash 快照变化、credentialVersion 变更回滚、过期挑战和重复注册。

该原型路由生产开关仍关闭；此改动仅整理应用层引用完整性，不代表启用 OPAQUE 登录。


## 10. KEK 轮换并发冲突的应用层收敛（2026-12-23）

`startAuthKeyRotation()` 现将 Prisma 唯一索引冲突 P2002 与 Serializable 事务冲突 P2034 都转换为无副作用的拒绝结果（null），避免并发竞争以未处理异常逸出。新增 PostgreSQL 并发集成测试，使用两组不同 KeyVersion 并发申请轮换，验证只有一个请求获胜且非终态轮换数量不超过一条。

这只强化轮换领域服务的应用层并发完整性，不代表生产密钥轮换入口已经接通。Schema 与历史 Migration 中的 AuthKeyRotation 复合物理外键暂时保留，待后续统一完成逻辑引用替代和数据库目录验收后再删除。


## 11. PasswordResetToken 清理写入路径收敛（2026-12-23）

forgot-password Route 在邮件预算拒绝时不再直接调用 Prisma `deleteMany`，改为调用 `discardPasswordResetToken()`。该服务在 PostgreSQL 事务内先锁 User，再按 userId 与 tokenHash 删除，阻止调用方误删其他用户的 token。新增集成测试验证错误 owner、正确 owner 和重复清理行为。

PasswordResetToken 的 User 物理外键仍保留；本轮只收敛应用层写入入口，后续仍需完成完整认证关系盘点及物理外键统一清理。


## 12. 认证引用入口盘点结果与 CI 证据更新（2026-12-23）

对 52 个候选认证 API、security/session 服务与脚本 TypeScript 文件完成静态写入扫描。认证引用模型的生产写入均已归类到事务领域服务；当前未定位 AuthDevice、SecureChannel、RecoveryChallenge 的生产创建入口。forgot-password Route 曾直接删除 PasswordResetToken 的路径已迁移至 `discardPasswordResetToken()`，并增加 owner-scoped 集成测试。

并发 KEK 轮换服务、PasswordResetToken 清理服务和对应文档/测试的代码批次分别为：

- `6e35281fedb1928f81935fcee3f5b7a5002d9fe3`：CI run `51264630711` 全部成功（独立 migration validation、Typecheck、隔离 PostgreSQL tests、Next build、OCI image build）。同 SHA 的重复运行 `51264639860` 因后续提交触发而取消。
- `89714b96b120736cc6dbf49e1df62b4137782925`：CI run `51265131168` 全部成功（独立 migration validation、Typecheck、隔离 PostgreSQL tests、Next build、OCI image build）。

以上 CI 成功只证明对应提交在当前 workflow 下通过，不代表生产 KEK 轮换工作流已接入，也不代表 Schema/历史 Migration 的物理外键已经移除。所有剩余关系仍需逐域完成应用层替代与数据库目录验收。


## 13. 历史 Prisma 关系声明数量复核（2026-12-23 初始盘点快照）

当时的 `prisma/schema.prisma` 静态计数为 27 条 `@relation`：其中反向导航字段 4 条、正向逻辑引用字段 23 条。该记录仅用于解释审计过程，已被第 14、15 节的最终清理状态取代；当前关系声明和 referential action 均为零。

此处是 Prisma Schema 计数，不直接等同于生产数据库当前目录计数。后续物理外键清理 Migration 完成后，必须在隔离 PostgreSQL 中查询 `pg_constraint`，验证所有业务 schema 的 `contype = 'f'` 记录为零；并增加 Migration 静态门禁，禁止新增 FOREIGN KEY、REFERENCES 或 Trigger。


## 14. Prisma relation 导航与存量物理外键集中清理

所有 Prisma `@relation` 和反向导航字段均已删除，避免 Prisma Client 在关系创建/删除时引入隐式参照行为。应用写入使用标量 ID，必须由领域服务在同一事务中验证 owner、状态、版本、purpose、user/session/device tuple 等逻辑引用。

`20261223120000_remove_physical_foreign_keys` 是前向清理 Migration。它从 PostgreSQL 系统目录枚举应用 schema 的全部物理外键约束并逐项删除，不修改既有 Migration。唯一索引、普通索引、CHECK 约束不受影响。

CI 在独立空库 Migration 和主隔离测试库 Migration 后执行 catalog gate，要求非系统 schema 中不存在任何 `contype = 'f'` 约束。静态 gate 要求 Prisma Schema 不含 `@relation`，且历史基线之后的 Migration 不得创建 FOREIGN KEY、REFERENCES 或 Trigger。Migration 通过不代表生产数据库已执行；生产变更仍需独立发布流程。


## 15. 最新提交与 CI 验收记录（2026-12-23）

- Commit `9e82c82519a3b65775ddff828793040861267b32`：移除所有 Prisma `@relation` 和反向模型导航字段；新增前向 Migration `20261223120000_remove_physical_foreign_keys`；为注册和测试 fixture 改用显式事务写入；新增静态 Schema gate 与 PostgreSQL catalog gate。
- Commit `4263039e17cb64f310c34672a11d4d72e50f1ef7`：修正静态 gate，明确禁止 `relationMode = "prisma"`，并检查 model-to-model relation fields。
- Commit `6cc27ae850e4ccc25bdca983a83bd421f18540c2`：修复管理员 seed、OPAQUE 测试账号 seed 的残余嵌套关系写入，并修正测试 helper 的 email 可空类型。

GitHub Actions run `51271048967`（push）和 `51271058072`（pull_request）均已通过：独立空库 Migration、静态策略、隔离 PostgreSQL 物理外键/用户 Trigger 目录检查、Typecheck、Unit + Integration、Next.js Build、OCI Image Build 全部成功。版本化 OCI 镜像发布按触发条件跳过。

这证明 GitHub CI 的隔离测试数据库在应用全部 Migration 后不存在物理外键和用户定义 Trigger；不代表生产数据库已执行该前向 Migration。生产变更仍需通过独立 Migration 发布流程完成。

文档状态更新提交 `4548e1b84a20d9d73c9d5ed945d8e25f53f312a1` 的 Push CI run `51271773269` 与 PR CI run `51271784821` 也均通过。该提交只修订审计状态说明，没有改变应用代码或数据库结构。
