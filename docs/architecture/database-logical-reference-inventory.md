# 历史 Prisma 逻辑引用整改清单（2026-12-23 快照）

> 状态：HISTORICAL / SUPERSEDED。历史基线：`feat/opaque-rfc9807-prototype`，提交 `8062f434c4c54354a01ba98e49603bdaea2fca36`。当前数据库权威为 Drizzle；本文件仅保留当时 Prisma 逻辑引用整改证据，不得作为当前 schema 或 migration 指令。替代规范：[全局数据库与 API 契约规范](./database-and-api-contract-standard.md)、[当前逻辑引用清单](../LOGICAL-REFERENCE-INVENTORY.md)。
>
> 本文全部 Prisma Schema、Migration、命令和状态均为历史记录，不再描述当前执行状态。
>
> 本文是基于历史 `prisma/schema.prisma` 的静态结构盘点，不代表业务写入入口、并发校验或测试已全部审查。不得将“已列入清单”解释为“应用层完整性已实现”。

## 1. 当前 Schema 统计

- 当前 Prisma `@relation` 声明：0 条（所有 relation scalar navigation 已移除）。
- Prisma 反向导航字段与正向关系字段均已移除；数据库引用全部由标量 ID 表示。
- 显式 Prisma referential action：0 条。所有历史 `Cascade` / `SetNull` / `Restrict` 关系声明已从 Prisma Schema 移除。
- `relationMode = "prisma"` 未配置且明确禁止；不以 Prisma 模拟引用行为替代应用层完整性。
- 该统计是 Schema 级统计。GitHub Actions 的独立空库与主隔离测试库均已在全部 Migration 后确认物理 FK 和用户定义 Trigger 为零。当前系统仍处于研发/测试阶段，生产环境尚未上线；现阶段不要求执行生产 Migration，生产迁移与数据保全统一留到阶段 10。

> 注：矩阵中的 Cascade / Restrict 等仅记录历史约束动作；自 2026-12-23 的 Schema 清理提交起，当前 Prisma Schema 不再声明这些动作，历史物理 FK 由前向 Migration 清理。

## 2. 逐模型逻辑引用矩阵

| 模型 | 引用字段 / 目标 | 历史 FK / Prisma 动作（已移除） | 应用层必须承担的完整性语义 | 优先级 / 状态 |
|---|---|---|---|---|
| User | 反向导航：StatutoryRuleSet.importedById、AnnualHolidaySchedule.importedById | 反向导航已移除 | 无需为反向导航创建字段；写入端必须验证导入人存在、可执行管理员导入操作，并保留导入历史 | P2，导入/激活/删除均在事务内锁定管理员 User 并保留历史 ID |
| UserCredential | userId → User.id | Cascade | 创建/更新凭据时验证 User 存在且账号状态允许；凭据 userId 唯一；账号逻辑删除不得级联删除凭据 | P0，已审查注册、密码重置和恢复写入服务；事务内锁 User 并验证凭据版本 |
| OpaqueServerKeyVersion | 反向导航：AuthKeyRotation.oldKek/newKek | 反向导航已移除 | 反向导航本身不构成完整性保障；轮换服务必须校验 KEK 的存在、purpose、状态及轮换状态 | P0，写入服务部分已实现 |
| AuthKeyRotation | oldKekId + oldKekPurpose、newKekId + newKekPurpose → OpaqueServerKeyVersion(id,purpose) | Restrict / Restrict | 在同一事务内验证两端 KeyVersion 存在、purpose=KEK、旧/新状态符合轮换状态机；禁止并发创建冲突轮换；生产轮换入口必须统一调用 startAuthKeyRotation | P0，服务与并发冲突测试已完成；生产入口尚未接入 |
| AuthSession | userId → User.id；deviceOwnerId + deviceId → AuthDevice(userId,id) | Cascade / Cascade | 创建 Session 时验证用户状态、设备属于同一用户且可用；设备字段允许空值时校验二者成对；会话恢复、撤销必须按 userId 约束 | P0，Legacy/OPAQUE 两个创建服务和撤销路径已审查并有集成测试 |
| AuthDevice | userId → User.id | Cascade | 创建设备时验证用户可用；设备 ID 在用户范围内唯一；撤销/删除设备必须显式处理其会话、通道和挑战，不能依赖 Cascade | P0，撤销及依赖清理已审查；当前未定位生产创建设备入口，新增前必须提供领域服务 |
| RecoveryChallenge | userId → User.id；(userId,sessionId,deviceId) → AuthSession；(userId,deviceId) → AuthDevice | Cascade ×3 | 一个事务内验证 User、Session、Device 存在且三者属于同一用户；Session 绑定的 deviceId 必须与挑战一致；消费必须单次、过期和版本状态校验 | P0，消费/撤销路径已审查；当前未定位生产创建入口，新增前必须提供领域服务 |
| SecureChannel | userId → User.id；(userId,sessionId,deviceId) → AuthSession；(userId,deviceId) → AuthDevice | Cascade ×3 | 创建通道时验证同用户的有效 Session 和 ACTIVE Device；更新/撤销按 userId + sessionId + deviceId 限定；会话或设备撤销时显式失效相关通道 | P0，撤销/恢复完成路径已审查；当前未定位生产创建入口，新增前必须提供领域服务 |
| AuthAuditEvent | userId? → User.id | 纯标量 ID（已移除 Prisma relation） | 审计事件必须保留原始 subject/user ID，不因用户删除而清空或改写；账号逻辑删除保留 User 行，审计查询按原 ID 关联 | P0，Schema 已调整；前向 Migration 已移除历史 SetNull 外键 |
| CalendarSettings | userId → User.id | Cascade | 设置只能属于存在的用户；创建时按 userId 幂等；删除用户不得自动删除设置（账号逻辑删除保留数据） | P1，bootstrap/API 已统一调用事务服务并锁 User |
| CustomFestival | userId → User.id | Cascade | 个人节日必须绑定真实创建者；PERSONAL 数据读写必须按 userId 隔离；全站范围与个人范围必须按 scope 校验；账号逻辑删除保留记录 | P1，创建/更新/删除已统一事务服务；scope 在 User 锁内按当前角色派生 |
| StatutoryRuleSet | importedById → User.id | Restrict | 导入人必须存在且具备管理员权限；导入历史必须保留原 importedById，不得因账号删除级联或改写 | P1，导入/激活/删除已使用管理员 User 锁与 country advisory lock |
| AnnualHolidaySchedule | importedById → User.id | Restrict | 与 StatutoryRuleSet 相同；验证管理员身份、导入人存在并保留历史引用 | P1，导入/激活/删除已使用管理员 User 锁与 country+year advisory lock |
| PasswordResetToken | userId → User.id | Cascade | 签发前验证用户状态和邮箱；消费时在同一事务内验证 token、用户和 credential version；撤销/清理必须显式执行，账号逻辑删除不级联删除历史 | P0，签发/消费/SMTP 拒绝清理均由事务服务处理；Route 不再直接写 Token |
| OpaqueLoginState | userId → User.id | Cascade | 创建时绑定已识别用户；消费时校验用户、状态、过期时间和单次使用；账号停用/删除后拒绝使用；清理显式执行 | P0，User/credential 行锁、锁后 TTL、加密存储、并发 start/consume 与防重放测试已覆盖 |
| OpaqueRegistrationChallenge | userId → User.id | Cascade | 创建时验证用户和注册前置条件；finish 时重新验证用户状态、challenge 归属、版本和单次使用；清理显式执行 | P0，start/finish 已提取事务领域服务；owner、密码快照、版本、TTL、并发与单次消费测试已覆盖 |
| OpaqueAccountRecovery | userId → User.id | Cascade | 恢复事务必须绑定同一 Subject、当前 credential version 和恢复状态机；用户逻辑删除/停用后不得继续签发或完成；保留审计历史 | P0，Recovery Email/Completion 服务均在事务内验证 owner、credentialVersion、状态和有效期 |
| OpaqueAccountRecoveryToken | recoveryId → OpaqueAccountRecovery.id | Cascade | 创建/确认时验证恢复事务存在、状态、期限和 token 单次使用；recovery 与 token 的创建、撤销、消费必须在同一事务显式处理 | P0，Recovery Email 服务同事务创建/消费 Token digest 并验证 owner/state/TTL |
| OpaqueRecoveryCode | userId → User.id；consumedByRecoveryId? 为纯标量历史 ID | 两个字段均为纯标量 ID | code 必须归属同一 Subject；消费事务验证恢复事务 userId 与 code userId 一致；保留 consumedByRecoveryId 历史关联 | P0，签发/轮换/消费均由服务事务处理；跨用户、版本、并发和消费关联测试已覆盖；SetNull 外键已移除 |
| OpaqueRecoveryRegistrationChallenge | (userId,recoveryId) → OpaqueAccountRecovery(userId,id) | Cascade | 创建/完成时在事务内验证恢复记录属于 userId、factor 已验证、版本/期限有效、challenge 单次使用；不得仅凭客户端 recoveryId 信任归属 | P0，创建/完成服务已审查；owner、factor、版本、TTL、并发和单次消费均有集成测试 |

## 3. 不能直接替换的关系动作

### Cascade

不能简单地把所有 Cascade 替换为“不做任何事情”。每个调用方必须明确选择：
- 保留历史数据：账号逻辑删除、审计、日历用户数据和安全事件记录。
- 显式撤销/失效：Session、Device、SecureChannel、Challenge、Token 等有生命周期的数据。
- 显式清理：仅限有明确保留期限且允许物理清理的临时数据，并由事务服务显式执行。

所有显式清理必须在应用服务事务中按确定顺序完成，不能依赖 ORM 隐式动作或数据库 Trigger。

### SetNull

当前两个 SetNull 与“保留不可变 Subject ID / 恢复关联历史”的原则不一致：
- AuthAuditEvent.userId 不应被置空。
- OpaqueRecoveryCode.consumedByRecoveryId 应保留消费该码的恢复事务引用。

后续应改为保留原标量 ID，并在读取展示时处理目标记录不存在或状态变化；不得通过删除目标记录来触发置空。

### Restrict

AuthKeyRotation 对 KeyVersion 的 Restrict 语义应由轮换服务显式保证：被轮换记录引用的 KeyVersion 不得在存在活动轮换或历史审计要求时被删除/改写。StatutoryRuleSet、AnnualHolidaySchedule 的 importedById 应保留导入人历史引用，不允许账号删除时级联删除或改写。

## 4. 应用层引用校验统一要求

1. 单数据库内，目标存在性、归属、状态、版本检查与写入应处于同一事务；必要时锁定目标行或使用条件更新，避免检查后并发改变。
2. 多字段归属引用必须整体验证。例如 Session、Device、Challenge、SecureChannel 不能分别验证 ID 存在就算通过，必须验证它们属于同一个 userId。
3. 所有服务端写入入口必须调用同一领域服务或共享校验函数；不能只在某一个 API route 校验。
4. Prisma scalar ID 写入、原生 SQL、批处理、后台脚本、seed、测试 fixture 都必须纳入审查。
5. 账号逻辑删除不得级联删除 UserCredential、AuthAuditEvent、CalendarSettings、CustomFestival、导入历史或恢复历史。
6. 不能用 Trigger、物理 FK、跨库事务或隐式 Prisma referential action 代替应用层校验。
7. 对外部/跨应用引用只能通过服务端协议、版本校验和 Outbox/Receipt 管理，不声称跨数据库原子性。

## 5. 整改顺序与验收门槛

### P0：身份与认证安全引用
- UserCredential、AuthSession、AuthDevice、RecoveryChallenge、SecureChannel。
- OpaqueLoginState、OpaqueRegistrationChallenge、OpaqueAccountRecovery、OpaqueAccountRecoveryToken、OpaqueRecoveryCode、OpaqueRecoveryRegistrationChallenge。
- AuthKeyRotation、OpaqueServerKeyVersion。
- AuthAuditEvent。

验收：每个引用写入入口可追踪；跨用户/跨设备负向测试；并发竞争测试；事务回滚测试；无 ORM Cascade/SetNull 依赖；账号逻辑删除不破坏历史引用。

### P1：日历用户数据与密码重置
- CalendarSettings、CustomFestival、PasswordResetToken。

验收：所有权隔离、账号逻辑删除保留、token 消费单次、并发和事务回滚测试。

### P2：导入历史
- StatutoryRuleSet.importedById、AnnualHolidaySchedule.importedById。

验收：管理员权限服务端验证；导入人历史 ID 保留；管理员账号逻辑删除不破坏历史记录。

### 当前 Schema / Migration 的统一门槛
- 所有历史正向引用的创建、更新、删除和读取路径已审查并登记；当前 Schema 中不保留 ORM 关系字段。
- 所有应用层校验和并发保护已有对应测试。
- 所有 Cascade / SetNull / Restrict 行为已由明确业务逻辑替代或确认不需要。
- Prisma Schema 必须保持零 `@relation`、零 model-to-model relation fields；`relationMode = "prisma"` 禁止使用。
- 新增 Migration 删除存量物理 FK；不得修改历史 Migration。
- 独立测试数据库中确认无物理 FK、无模拟外键 Trigger。
- 自动化门禁检查后续 Migration 不得新增 FK/Trigger，Schema 不得引入破坏性 referential actions。
- 全量 typecheck、unit、integration、必要 E2E 通过后，才可标记完成。

## 6. 当前进度边界

已知已有部分应用层整改：
- 恢复完成路径增加 Session/Device 用户归属校验。
- Recovery Code 消费校验恢复事务与 code 的 userId 一致，并有跨用户负向测试。
- AuthKeyRotation 新增事务服务，校验 KEK 端点和 in-flight rotation；生产轮换入口接入情况尚未确认。
- 11 个集成测试文件已改为显式 fixture 清理，不再依赖 User 级 Prisma 删除动作。
- 7 条认证读取路径已移除 User/UserCredential 嵌套关系导航，并在本地通过 typecheck 和当前集成测试。

以上不表示所有 25 条引用均已完成应用层校验。尤其 AuthDevice、RecoveryChallenge、SecureChannel、OpaqueRegistrationChallenge、PasswordResetToken、CalendarSettings、CustomFestival、导入记录等写入入口仍须逐项审查。

历史记录：该轮只新增静态整改清单，不修改当时的 Prisma Schema、Migration 或业务代码。

## 7. P0 写入路径复核补充（2026-12-22）

继续检查 `completeOpaqueAccountRecovery()` 与 `revokeAuthDevice()` 后，发现两条事务原先采用不同锁顺序：设备撤销先锁 AuthDevice 再处理 AuthSession；OPAQUE 恢复完成原先先锁 AuthSession，随后才更新 AuthDevice。并发时可能出现锁等待环。

已在当前分支调整 `completeOpaqueAccountRecovery()`：
- 在锁定 AuthSession 前，按 ID 顺序显式锁定该用户的 AuthDevice。
- 随后按设备撤销路径的顺序锁定 AuthSession、SecureChannel、RecoveryChallenge。
- 恢复完成时显式将该用户仍为 PENDING 的 RecoveryChallenge 更新为 REVOKED，避免遗留可见的待处理挑战状态。
- 集成测试 fixture 增加 RecoveryChallenge，并断言恢复完成后状态为 REVOKED。
- 新增并发锁顺序测试：持有设备行锁期间启动恢复完成，确认恢复事务等待设备行锁时尚未锁定 Session；释放设备锁后恢复流程应完成。

该修正已提交代码和测试，但尚未在用户本地测试数据库运行。需要执行定向集成测试、全量 `pn typecheck` 和 `pn test:integration` 后才能验收。

## 8. 会话失效统一撤销路径（2026-12-22）

复核 `lib/session.ts:getCurrentUser()` 时发现，凭据版本不匹配、Session 过期或账户邮箱不可用时，原实现只更新 `AuthSession.revokedAt`；而主动退出使用的 `revokeAuthSession()` 会在同一事务中同时撤销该 Session 下的 SecureChannel，并将关联的 PENDING RecoveryChallenge 标记为 REVOKED。

已将 `getCurrentUser()` 的两处失效分支改为调用 `revokeAuthSession(prisma, hashToken(token))`，统一执行 Session、SecureChannel、RecoveryChallenge 的原子撤销，不再保留只撤销 Session 的第二套实现。

现有集成测试 `single-session logout atomically revokes its channels and pending challenges` 已覆盖被复用服务的事务行为；但本次没有增加直接驱动 Next.js `cookies()` 上下文的 `getCurrentUser()` 路由级测试。此次代码修改仍需用户本地重新运行 typecheck 和 integration tests 验收。

## 9. AuthDevice / SecureChannel / RecoveryChallenge 写入入口盘点补充（2026-12-22）

在本轮检查的认证服务、认证 API 路由和相关集成测试范围内，写入入口呈现以下状态：

| 模型 | 当前已定位的生产写入入口 | 当前结论 |
|---|---|---|
| AuthDevice | 本轮检查的生产认证服务中未发现 `create/createMany/upsert`；`revokeAuthDevice()` 负责撤销 | 当前设备创建/注册流程尚未在已检查的生产路径中落地；测试通过 fixture 直接创建 |
| AuthSession | `persistAuthSession()`、`persistOpaqueAuthSession()` | 两个生产创建入口均先锁 User，再读取并验证当前 credential version；当前写入不绑定 AuthDevice |
| SecureChannel | 本轮检查的生产认证服务中未发现创建入口；撤销由设备/会话撤销服务负责 | 当前安全通道创建/轮换流程尚未在已检查的生产路径中落地；测试通过 fixture 创建 |
| RecoveryChallenge | 本轮检查的生产认证服务中未发现创建入口；`completeRecoveryWithChallenge()` 消费挑战，设备/会话撤销服务将待处理挑战置为 REVOKED | 当前 DEVICE_RECOVERY 挑战签发入口尚未在已检查的生产路径中落地；测试通过 fixture 创建 |

因此，不能把这些模型的测试 fixture 当成已实现的生产写入流程。未来真正启用设备注册、安全通道建立或设备恢复挑战签发时，必须先实现统一领域服务，并在同一事务中校验 User、AuthDevice、AuthSession 的归属和状态；不能让 API route 直接写入这些表。

另外，`persistAuthSession()` 和 `persistOpaqueAuthSession()` 当前只创建不绑定设备的 Session。这与未来完整的设备绑定会话模型之间仍有实施差距，不能提前宣称设备级认证已经完整接入。

本节结论限定于本轮实际检查的认证服务/API 路由范围；仍需在全仓库写入入口审计中复核脚本、后台任务和未来新增路径。

## 10. OPAQUE 登录状态与凭据版本原子绑定（2026-12-22）

本轮扩大审查 OPAQUE 登录、注册和账户恢复子域后，发现 `persistOpaqueLoginState()` 原先只在事务内锁定 User，并未锁定/核验 UserCredential。登录开始路由在执行 OPAQUE 协议运算前读取 credentialVersion 和 opaqueKeyId；如果期间发生凭据轮换，旧协议状态仍可能被写入数据库，尽管登录完成阶段的二次版本检查会阻止它签发 Session。

已完成以下修正：
- `persistOpaqueLoginState()` 现在要求调用方传入 `expectedCredentialVersion` 和 `expectedOpaqueKeyId`。
- 事务锁顺序明确为 User -> UserCredential -> OpaqueLoginState 清理/创建。
- 在 User 行锁之后，使用 `SELECT ... FOR UPDATE` 锁定 UserCredential，并验证 authScheme=OPAQUE、credentialVersion 精确匹配、opaqueKeyId 精确匹配、opaqueRecord 非空。
- 凭据快照不匹配时拒绝写入，抛出 `OPAQUE_CREDENTIAL_CHANGED`；登录开始路由返回 409，要求客户端重新开始登录。
- 更新 OPAQUE 登录开始路由，传入实际协议运算使用的凭据快照。
- 更新 OPAQUE 登录状态和登录完成集成测试 Fixture，均建立明确 OPAQUE 凭据记录。
- 新增测试：模拟凭据版本已轮换，再用旧版本尝试持久化，必须拒绝且不能留下登录状态。

这属于创建端的并发边界收紧；登录完成仍保留原有挑战单次消费、OPAQUE 协议验证、credentialVersion 二次检查和 Session 签发时再次校验。没有改变生产环境 OPAQUE 功能开关，也没有启用 OPAQUE 压力测试。

### 本轮扩展审查结论

已检查以下 P0 子域的主要服务实现：
- OpaqueLoginState：单次 claim、User 绑定、数据库时钟、加密 Envelope 校验；本轮补上创建时 credentialVersion / keyId 原子校验。
- OpaqueAccountRecovery / OpaqueAccountRecoveryToken：User -> UserCredential -> Recovery -> Token 锁顺序；邮件 token 只存摘要、单次消费、版本和期限复核。
- OpaqueRecoveryCode：User -> UserCredential -> Recovery -> Code 锁顺序；跨用户归属校验、单次消费、并发竞争测试。
- OpaqueRecoveryRegistrationChallenge：由恢复事务服务端解析 userId，重新锁定 User、Credential、Recovery 并校验 FACTOR_VERIFIED、版本、期限；旧挑战显式消费。
- OpaqueRegistrationChallenge：注册 start/finish 均先锁 User；finish 条件消费挑战并重新验证凭据状态与版本。
- AuthSession / SecureChannel / RecoveryChallenge：撤销路径显式更新依赖状态；设备恢复与设备撤销共享 device -> session -> channel/challenge 锁顺序。

仍未满足第 4 阶段整体验收门槛：
- AuthDevice、SecureChannel、RecoveryChallenge 尚无已定位的完整生产创建入口；不能将测试 Fixture 当成生产功能。
- AuthKeyRotation 服务已有应用层校验，但生产密钥轮换入口是否全部统一调用该服务仍未确认。
- AuthAuditEvent.userId 的 SetNull 与不可变 Subject 引用保留原则冲突；OpaqueRecoveryCode.consumedByRecoveryId 的 SetNull 同样冲突，需在 Schema/调用方整改阶段一并处理。
- PasswordResetToken、UserCredential、CalendarSettings、CustomFestival、StatutoryRuleSet、AnnualHolidaySchedule 等写入入口仍需完成系统审查。
- 以上代码变更尚待用户本地 typecheck、全量 integration tests 验收；未运行 OPAQUE 压力测试。

## 11. Session 签发前置条件与数据库时钟统一（2026-12-22）

在同一批 P0 认证审查中，继续收紧 Session 创建与读取边界：

- `persistAuthSession()`、`persistOpaqueAuthSession()` 均校验 tokenHash 为 64 位小写十六进制摘要、expiresAt 为有效 Date，并在持有 User 行锁及核验凭据后，使用 PostgreSQL `clock_timestamp()` 拒绝已过期 Session。
- OPAQUE Session 签发除检查 authScheme、credentialVersion 和 opaqueKeyId 外，还要求当前 opaqueRecord 存在且非空，避免仅凭元数据状态签发 Session。
- `getCurrentUser()` 在同一条 JOIN 查询中使用 PostgreSQL 时钟计算 Session 是否有效，不再使用 Next.js 应用进程的本地时钟判断 expiresAt；失效时继续调用统一撤销服务。
- 新增集成断言：传统 Session 和 OPAQUE Session 均不得持久化已过期记录；OPAQUE 凭据缺失 registration record 时不得签发 Session。

以上不改变 Session 的 30 天业务期限，也不改变生产认证方式；数据库时钟只用于验证传入的绝对过期时间是否仍有效。应用层仍需保证 Session 过期时间由受信任服务端生成。


## 12. Session 过期时间的数据库时钟生成（2026-12-22）

上一版只在 Session 持久化时使用 PostgreSQL 时钟验证绝对过期时间，但生产创建 helper 和部分集成测试仍以 Node.js `Date.now()` 生成 expiresAt。应用主机与数据库主机存在时钟偏差时，短期有效期可能被错误判定为已过期。

本轮调整：
- `createAuthSession()` 与 `createOpaqueAuthSession()` 在签发前通过 PostgreSQL `clock_timestamp()` 计算 30 天 expiresAt，再将该绝对时间传入持久化事务。
- 持久化服务继续在锁定 User、复核凭据版本/OPAQUE record 后，再使用 PostgreSQL 时钟检查 expiresAt；不放宽过期拒绝规则。
- 相关集成测试改为通过 PostgreSQL 时钟构造未来和过去时间，避免测试依赖应用主机时钟。
- OPAQUE 登录状态测试在模拟 credentialVersion 从 3 递增到 4 后，损坏 Envelope 测试数据改用版本 4；旧版本 3 的负向断言仍保留。

本节仅记录实现与测试基准调整。待用户在隔离 PostgreSQL 上重新执行完整测试前，不标记为通过。


## 13. 移除两处 SetNull 历史引用关系（2026-12-22）

本轮将两处与历史引用保留原则冲突的 Prisma 关系改为纯标量 ID：
- `AuthAuditEvent.userId` 保留可空原始 Subject ID，不再声明到 User 的 Prisma relation。
- `OpaqueRecoveryCode.consumedByRecoveryId` 保留消费该码的恢复事务 ID，不再声明到 OpaqueAccountRecovery 的 Prisma relation。

新增 migration `20261222190000_remove_set_null_reference_actions` 只删除这两条存量物理约束，不删除、不置空、不改写任何业务记录或标量 ID。对应反向导航字段也从 Prisma Schema 移除，避免 Prisma Client 再模拟 SetNull。

应用层继续负责创建时验证引用目标及归属；读取历史记录时按标量 ID 展示关联状态。该 migration 仅清理两处 SetNull，不代表整个数据库已无物理外键。其余 FK 和 Cascade/Restrict 关系仍按逻辑引用整改矩阵继续处理。


## 14. AuthKeyRotation 生产入口状态复核（2026-12-22）

当前分支存在 `lib/security/auth-key-rotation.ts` 的 `startAuthKeyRotation()` 事务服务：在一个 Serializable 事务中按固定顺序锁定旧/新 KeyVersion，验证两者存在、purpose=KEK、旧状态为 ACTIVE/RETIRING、新状态为 PREPARED，并拒绝已有 in-flight rotation；唯一索引负责最后并发保护。

本轮检查的认证 API 路由、认证服务和密钥管理脚本范围内，尚未定位到生产轮换流程调用该服务的入口，也未发现独立的生产 AuthKeyRotation 创建流程。因此该服务当前属于已实现的安全领域原语，不代表密钥轮换产品工作流已经接通。后续若增加轮换入口，必须统一调用该服务，禁止 route/script 直接创建 AuthKeyRotation；在轮换流程真正设计和接入前，不增加占位 API。


## 15. PasswordResetToken 生命周期复核（2026-12-22）

本轮将密码重置 token 作为完整生命周期审查，而不是只检查 API 的单次消费：

- 签发仍只保存 SHA-256 token digest；预留服务现在拒绝非 64 位小写十六进制摘要，避免调用方误将明文 token 写入数据库。
- cooldown 必须是 1 毫秒至 24 小时之间的安全整数；有效期必须是 1 毫秒至 24 小时之间的安全整数，拒绝负数、零值、非整数和超范围配置。
- token 过期时间与 cooldown 统一使用 PostgreSQL 时钟；调用方传入绝对 expiresAt 时，服务在事务内验证它仍晚于数据库当前时间。
- 预留、删除旧 token、创建新 token 在同一事务内完成。新 token 创建失败或 expiresAt 无效时，旧 token 和 cooldown 更新一起回滚。
- 并发预留仍通过 User 行条件 UPDATE 仲裁；同一 cooldown 窗口最多一个请求获得 token。预留事务在持有 User 行锁后再次读取 UserCredential，只有 LEGACY_SCRYPT 或尚未建立凭据行的旧账户可以签发，避免 forgot-password 的过期预检与 OPAQUE 凭据切换竞态。
- 密码重置消费路径在同一事务内锁定 User、读取凭据类型、条件删除未过期 token，再更新密码/credentialVersion、撤销旧 Session 和删除其余 token。OPAQUE 账号的旧式重置 token 会被消费但不会修改 OPAQUE 凭据。
- OPAQUE 注册 start/finish 与密码重置均先锁 User，再处理 UserCredential；注册 finish 通过 challenge 的 credentialVersion 和条件更新防止覆盖已变化凭据。此锁顺序使两条写入路径串行化。

新增/扩展集成覆盖：
- 摘要格式与 cooldown/lifetime 边界校验。
- 过期 expiresAt 被拒绝时，旧 token 保留且 cooldown 事务回滚。
- cooldown 到期后新 token 替换旧 token，用户只保留一个有效 token。
- 既有并发预留测试继续验证同一窗口单一赢家。

本轮尚未完成：
- 还需在集成测试中直接验证 reset-password 消费端的并发双提交、凭据更新与 Session 撤销整体回滚。
- 账号逻辑删除目前尚未形成统一 SSO Subject 状态模型；未来账号停用/逻辑删除服务必须显式撤销 PasswordResetToken，不能依赖 Prisma Cascade。
- UserCredential 与 PasswordResetToken 的 Prisma relation / 存量物理 FK 尚未在本轮移除；须等待所有调用方审计、relationMode 策略和全库 FK 清理批次。
- 本轮只提交代码和测试，尚无本地 typecheck / integration test 结果。


## 16. PasswordResetToken 消费端事务边界与凭据类型隔离（2026-12-22）

本轮将密码重置消费逻辑从 Next.js route 移入 `lib/security/password-reset-consumption.ts`，由单一领域服务负责 User 行锁、Token 单次消费、凭据更新、授权状态撤销和剩余 Token 清理。

- 消费事务采用固定锁顺序：User -> UserCredential -> PasswordResetToken -> AuthSession / SecureChannel / RecoveryChallenge。
- 条件删除同时验证 token ID、userId、token digest 和 PostgreSQL 当前时间；同一 Token 的并发提交只能有一个事务成功。
- 只有 `LEGACY_SCRYPT`（或尚未创建 UserCredential 的旧账户）才会更新 User.passwordHash 并递增 credentialVersion。
- OPAQUE 账户的遗留密码重置 Token 会被单次消费并清理该账户所有残留重置 Token，但不会修改保留的 legacy hash、OPAQUE record、opaqueKeyId 或 credentialVersion，也不会撤销现有会话。
- OPAQUE 账户恢复完成时，在同一事务中锁定并清理遗留 PasswordResetToken，避免凭据恢复后仍保留旧式密码重置入口。
- Token 签发也在取得 User 行锁后重新检查 UserCredential；若账户已切换到 OPAQUE，则回滚 cooldown 预留并拒绝创建 legacy reset token，覆盖 forgot-password 预检与凭据切换之间的竞态。
- 成功修改密码时，User.passwordHash、UserCredential.credentialVersion、AuthSession、SecureChannel、RecoveryChallenge 撤销和剩余 Token 清理处于同一事务；任一步骤失败均整体回滚。
- 领域服务允许集成测试注入会话撤销失败，以验证事务回滚；生产路由使用默认的 `revokeUserAuthSessions()` 实现。

新增 PostgreSQL 集成测试覆盖：
- 两个并发请求消费同一 Token，恰好一个成功；同时验证 credentialVersion 递增、Session/Channel/Challenge 全部撤销、其他 Token 清理。
- 模拟会话撤销失败，验证 Token、密码、credentialVersion、Session、Channel、Challenge 全部恢复原状。
- OPAQUE 账号旧式 Token 被消费且同账户其他残留 Token 一并清理，但 OPAQUE 凭据、保留的 legacy hash 和 Session 均不改变。
- OPAQUE 凭据下的重置 Token 预留被拒绝，且不会消耗密码重置 cooldown。

以上为代码与测试新增记录；尚待用户本地 typecheck 和集成测试验收。此处的集成失败注入只验证数据库事务回滚，不模拟 PostgreSQL/网络故障的所有类别。


## 17. 设备恢复与撤销的锁顺序及凭据版本复核（2026-12-22）

本轮继续审查 AuthDevice、AuthSession、SecureChannel、RecoveryChallenge 的现有事务边界：

- `completeRecoveryWithChallenge()` 现在先锁 User，再锁 UserCredential，读取当前 credentialVersion；随后按 Device -> Session -> Challenge 锁定归属记录。
- 恢复挑战只有在 Session 的 credentialVersion 与当前 UserCredential 版本一致时才能消费；即使某条旧 Session 因历史异常未设置 revokedAt，也不能绕过凭据版本失效。
- 缺少 UserCredential 的历史账户按既有兼容语义使用版本 0；新建凭据行后必须与 Session 版本精确匹配。
- `revokeAuthDevice()` 明确按 Session -> SecureChannel -> RecoveryChallenge 顺序依次更新，不再用 Promise.all 并发发起行更新。
- `revokeAuthSession()` 同样按 SecureChannel -> RecoveryChallenge 顺序依次撤销，避免依赖 ORM 对事务内 Promise.all 请求的调度顺序。
- User 级 Session 撤销保持 Session -> SecureChannel -> RecoveryChallenge 顺序。
- 设备撤销仍以 AuthDevice 行作为并发仲裁点；它不需要反向锁 User，因此恢复路径新增 User / Credential 前置锁不会与设备撤销形成循环等待。

新增集成测试：即使 Session.revokedAt 仍为空，只要 UserCredential.credentialVersion 已变化，恢复挑战也必须拒绝消费，回调不得执行，挑战仍保持 PENDING。

### 当前生产写入入口边界

再次核查 `app/api`、`lib/security` 和 `lib/session.ts`：
- AuthSession 只有 `persistAuthSession()` / `persistOpaqueAuthSession()` 两个已定位生产创建入口，均锁 User 并验证凭据版本。
- AuthDevice、SecureChannel、RecoveryChallenge 尚未定位到生产创建入口；目前创建只存在于集成测试 Fixture。
- 因此本轮不新增设备注册、通道建立或恢复挑战签发 API，也不把测试 Fixture 描述为生产能力。
- 未来实现上述功能时，应在单一事务服务中验证 User -> UserCredential -> AuthDevice -> AuthSession 的归属和状态，再创建下游挑战/通道记录；API route 不得直接写表。

本轮只修改应用层事务与集成测试，没有修改 Prisma Schema 或 Migration。物理外键清理仍属于后续独立批次。

## 18. 设备撤销覆盖不完整 Session 绑定（2026-12-23）

继续检查设备撤销与逻辑引用不变量时，发现 `revokeAuthDevice()` 原先只撤销同时满足 `userId`、`deviceId` 和 `deviceOwnerId=userId` 的 Session。由于 `AuthSession.deviceId` 与 `deviceOwnerId` 均允许为空，历史或部分写入记录可能出现 `userId`、`deviceId` 已指向目标设备、但 `deviceOwnerId` 缺失的情况；这类 Session 会被设备撤销遗漏。

已调整设备撤销条件：在同一用户范围内，所有 `deviceId` 指向被撤销设备且尚未撤销的 Session 均纳入撤销，不再依赖冗余的 `deviceOwnerId` 字段作为撤销前提。该处理采用 fail-closed 原则：即使引用记录不完整，也不能让其继续保持有效。

新增 PostgreSQL 集成覆盖：创建一个 `deviceId` 匹配但 `deviceOwnerId=NULL` 的 Session，执行设备撤销后，原绑定 Session 与该不完整绑定 Session 均必须被撤销，撤销计数必须准确。

本次只调整设备撤销服务、对应集成测试和本清单；没有新增生产设备注册能力，没有修改 Prisma Schema 或 Migration。该修正尚待用户本地 typecheck 与完整测试验收。


## 19. 设备撤销按不可变设备 ID 覆盖全部关联 Session（2026-12-23）

在第 18 节修正后继续检查设备撤销边界，发现仅以 `userId + deviceId` 查询 Session 仍会遗漏不完整的历史设备引用。当前 `AuthSession.deviceId` 与 `deviceOwnerId` 均可空，数据库 CHECK 约束允许 `deviceId` 指向设备但 `deviceOwnerId=NULL` 的不完整记录；设备撤销不能依赖冗余的 owner 字段完整性。

已将设备撤销的依赖状态选择条件统一改为使用全局唯一的 `deviceId`：
- AuthSession：撤销所有 `deviceId` 匹配且尚未撤销的 Session，不以 Session.userId 或 deviceOwnerId 是否完整作为撤销前提。
- SecureChannel：撤销所有绑定该 deviceId 且仍处于 ACTIVE / ROTATION_REQUIRED 的通道。
- RecoveryChallenge：撤销所有绑定该 deviceId 且仍处于 PENDING 的挑战。
- 设备本身仍必须先按 `deviceId + 输入 userId` 锁定并验证所有权；不能仅凭客户端 deviceId 撤销其他用户的设备。设备行锁、事务和统一数据库时间戳保持不变。

本轮本地集成测试尝试构造 `deviceOwnerId` 指向设备用户、但 `AuthSession.userId` 指向另一 Subject 的记录时，被 PostgreSQL CHECK 约束 `AuthSession_deviceOwner_matches_user_check` 拒绝（SQLSTATE 23514）。该状态不是当前数据库允许持久化的合法状态，因此测试不再试图绕过约束或将其移除。测试调整为覆盖数据库允许的不完整引用状态：`deviceId` 匹配但 `deviceOwnerId=NULL`；正常 Session 与该不完整 Session 均必须被设备撤销，撤销计数必须准确。

本次没有修改 Schema 或 Migration。设备撤销按 deviceId 清理仍保留防御性覆盖，集成测试只验证当前数据库约束允许构造的状态。

## 20. Session 撤销以 sessionId 清理全部依赖授权状态（2026-12-23）

本轮将单 Session 撤销与用户级全 Session 撤销统一为“先确定 Session 主键集合，再按 sessionId 清理依赖记录”的处理方式：

- `revokeAuthSession()`：先锁定目标 AuthSession 并完成单次撤销，再按全局唯一 `sessionId` 撤销 SecureChannel 和 PENDING RecoveryChallenge；不再把依赖表中的冗余 `userId` 作为清理过滤条件。
- `revokeUserAuthSessions()`：先按 `userId`、主键顺序锁定该用户全部 AuthSession，并取得完整 sessionId 集合；再用该集合撤销 Session、SecureChannel 和 RecoveryChallenge。依赖记录即使已经存在于先前已撤销的 Session 下，也会在本次用户级清理中被检查。
- 两条路径均使用 PostgreSQL `clock_timestamp()` 为 Session 与 SecureChannel 生成同一撤销时间；RecoveryChallenge 沿用状态转换模型。
- 锁定顺序保持 Session -> SecureChannel -> RecoveryChallenge；用户级批量锁定 Session 时按 ID 排序，减少并发事务锁顺序不一致的风险。

测试覆盖：
- 单 Session 登出只撤销目标 Session 的 Channel / Challenge，不影响同一用户另一个 Session 的依赖状态。
- 用户级撤销覆盖该用户多个 Session 下的所有 Channel / Challenge，并保留 Session 历史记录。
- 重复执行用户级撤销不重复改写已撤销记录。

这里的 `sessionId` 是依赖记录关联到 AuthSession 的规范标识。业务层仍必须在创建和更新时校验 userId、deviceId 与 Session 的归属一致；撤销时不重复依赖这些冗余字段来缩小清理范围。本轮未修改 Schema 或 Migration，尚待本地 typecheck 与 PostgreSQL 集成测试验收。

## 21. 用户级 Session 撤销与并发登录串行化（2026-12-23）

继续审查 Session 创建与批量撤销的并发边界时，发现 `revokeUserAuthSessions()` 原先只锁定当时已存在的 AuthSession 行。已知密码修改和密码重置调用方虽然都会先锁定 User，但领域服务本身没有封闭这一前置条件；未来新增调用方若遗漏 User 锁，就可能在批量撤销取得 Session ID 快照后并发创建新 Session，导致新 Session 漏出撤销范围。

已将 User 行锁收敛到 `revokeUserAuthSessions()` 内部：
- 先按 userId 锁定 User；用户不存在时返回 0。
- 再按主键顺序锁定并取得该用户完整 Session ID 集合。
- 最后按 sessionId 集合撤销 Session、SecureChannel 和 RecoveryChallenge。
- 现有密码修改、密码重置调用方在外层已持有同一 User 锁，事务内重复获取同一行锁不会改变锁顺序。
- Session 创建路径继续必须先锁 User；因此并发登录与用户级撤销由同一 User 行串行化。

新增 PostgreSQL 并发集成测试：一个事务先锁定 User 并插入新 Session、暂不提交；另一个事务开始用户级撤销并等待同一 User 锁；创建事务提交后，撤销事务必须取得包含新 Session 的完整快照，并撤销原有及新建的两个 Session。

本轮只增强用户级撤销服务、并发测试和本清单；未改变登录流程、Session 有效期、OPAQUE 开关或数据库 Schema。该批次尚待用户本地 typecheck 与全量测试验收。


## 22. 撤销路径按规范关联 ID 完整清理（2026-12-23）

复核第 19、20、21 节的既定不变量后，统一撤销服务的过滤语义：

- 设备撤销：先按 `deviceId + 输入 userId` 锁定并验证 AuthDevice 所有权；设备一旦确认归属于调用者，依赖状态清理分别仅按全局唯一 `deviceId` 选择 AuthSession、SecureChannel、RecoveryChallenge。不能再附加依赖记录中的冗余 `userId` 或 `deviceOwnerId` 条件，否则历史不完整元数据可能使已撤销设备仍残留可用状态。
- 单 Session 撤销：先按 tokenHash 锁定 AuthSession 并取得其规范 `sessionId`；随后只按 `sessionId` 清理 SecureChannel 和 RecoveryChallenge。
- 用户级 Session 撤销：先锁 User 并按主键顺序取得完整 sessionId 集合；随后依赖记录只按该集合清理，不再附加冗余 userId 条件。
- 创建、更新、恢复挑战消费仍须严格验证 userId、sessionId、deviceId 的完整组合、目标状态和凭据版本；放宽撤销清理条件不等于放宽写入校验。
- 本轮纠正此前将冗余 userId 条件加入撤销依赖查询的实现偏差，使代码重新符合第 19、20、21 节的既定原则。现有数据库 CHECK 约束会拒绝部分跨用户组合，因此不通过移除 CHECK 或绕过数据库约束来构造不合法测试数据。

本轮未修改 Prisma Schema、历史 Migration 或物理外键；相关测试由 GitHub Actions 在隔离 PostgreSQL 上执行，结果以本轮提交对应 workflow 为准。


## 23. OPAQUE 账号恢复与密钥轮换引用边界（2026-12-23）

本轮对 OPAQUE Recovery 服务、HTTP 入口、PostgreSQL 集成测试及 KEK 轮换服务进行了静态审查。相关 GitHub Actions 验收以提交 `e4ded6a618d9c2c8ba12668e4f10060284eb3924` 对应的 workflow run `51257795146` 为准：独立 PostgreSQL migration validation、typecheck/PostgreSQL tests/build/container 均成功。

### OPAQUE Recovery

- 邮箱恢复启动：先锁 User，再锁 UserCredential；只接受完整 OPAQUE 凭据；旧的进行中恢复事务转为 REVOKED；Recovery 与 Token 在同一事务创建。Token 使用 32 字节随机值，数据库只保存带域分隔前缀的 SHA-256 digest。
- 邮箱确认：先通过 token digest 做无锁候选解析，再按 User → UserCredential → Recovery → Token 顺序锁定并重新验证所有权；检查 OPAQUE 凭据、credentialVersion、恢复状态和双方有效期；Token 单次消费与 Recovery 状态推进在同一事务完成。
- 恢复码消费：客户端只提交 recoveryId 和恢复码；服务端从 Recovery 解析 userId / credentialVersion，再按 User → UserCredential → Recovery → RecoveryCode 顺序锁定并复核；恢复码必须属于同一用户和凭据版本，且未消费、未撤销；消费与 FACTOR_VERIFIED 状态推进在同一事务完成。
- 恢复注册开始：userId 从 Recovery 记录解析，不接受客户端指定；锁 User、Credential、Recovery，要求 OPAQUE 凭据、FACTOR_VERIFIED、credentialVersion 一致且未过期；旧待处理注册挑战先消费，再创建绑定 userId、recoveryId、credentialVersion 的新挑战。
- 恢复注册完成：从 challenge 解析候选 owner/recovery，再锁 User、Credential、Recovery 和具体 challenge，并重新验证 userId、recoveryId、credentialVersion、状态及有效期；凭据替换、credentialVersion 增加、恢复事务完成、其他恢复事务/恢复码/Token 失效、设备与 Session 授权状态撤销以及审计事件在同一 PostgreSQL 事务中提交。该流程不创建新 Session。
- Recovery 服务中的候选解析查询本身不承担授权；最终写入前均在锁定事务中复核规范关联 ID 和状态。测试覆盖邮箱 Token digest/单次消费、恢复码消费与错误 owner、注册挑战重发/并发、完成并发单次成功、授权状态撤销和失败回滚。

### KEK 轮换

- `startAuthKeyRotation` 是当前唯一已定位的创建服务：同一 Serializable 事务内按 key ID 排序锁定两个 OpaqueServerKeyVersion，检查两者存在、purpose 均为 KEK、旧 Key 为 ACTIVE/RETIRING、新 Key 为 PREPARED，再创建 AuthKeyRotation。
- 部分唯一索引继续防止同时存在多个进行中的轮换；测试覆盖不存在 Key、错误 purpose、第二个并行轮换拒绝，以及 ABORTED 后允许新轮换。
- 尚未定位生产轮换入口或生产工作流调用方；当前不能把该服务描述为已经接入生产密钥轮换。后续如启用，所有创建入口必须调用该服务，禁止 route 或脚本直接 Prisma create。
- Prisma Schema 中 AuthKeyRotation 到 OpaqueServerKeyVersion 的复合 `@relation` 及历史 Migration 物理外键仍然存在，本轮没有移除或修改。

本轮只更新审计清单，不改变认证流程、密钥轮换状态机、Schema 或 Migration。OPAQUE 1.1.0 压力测试继续暂停，生产环境 OPAQUE 原型开关继续保持关闭。


## 24. Calendar 用户归属与节日版本并发边界（2026-12-23）

本轮将 Calendar 用户数据与节日版本写入路径收敛到应用服务：

### 用户设置与自定义节日

- `upsertCalendarSettings()` 在同一 PostgreSQL 事务内先锁定 User，再执行按 userId 的设置 upsert；日历页面 bootstrap 与设置 API 共用该服务，用户不存在时拒绝写入。
- `createCustomFestival()` 在 User 行锁内读取当前数据库 role，并由服务端决定 scope：当前 ADMIN 创建为 PUBLIC，普通用户创建为 PERSONAL；不信任客户端 scope，也不依赖请求开始时读取的旧角色值。
- `patchCustomFestival()` 在同一事务内锁 User、按当前角色和 owner/scope 读取目标记录、合并并校验完整日期区间，再更新；越权或目标不存在统一返回 not-found。
- `deleteCustomFestival()` 在同一事务内锁 User 并执行 owner/scope 条件删除。
- PUBLIC 节日的可见性只由持久化 scope 决定，不再要求创建者当前仍是 ADMIN。管理员角色变化不会导致既有 PUBLIC 节日从普通用户日历消失。
- 管理员 bootstrap 仍只读取 PUBLIC 节日；普通用户读取自己的 PERSONAL 节日和所有 PUBLIC 节日。

### 法定规则与年度调休版本

- 法定规则导入/激活/删除在事务内锁定管理员 User，再使用按 country 派生的 PostgreSQL transaction advisory lock 串行化版本时间线变更。
- 年度调休导入/激活/删除在事务内锁定管理员 User，再使用按 country + year 派生的 advisory lock 串行化同一年度版本变更。
- 激活操作在取得业务键锁后重新读取目标版本；导入、激活、删除共享相同业务键锁，避免并发操作基于旧快照修改当前活动版本集合。
- 管理员身份在写事务中重新读取并锁定，不只依赖 route 开始时的 Session role 快照。
- ChinaFestival 的创建、更新、启停和删除写入也在事务中锁定 User 并复核当前管理员角色。

### 集成测试

新增 `tests/calendar-data.integration.test.ts`，使用独立 PostgreSQL 测试库覆盖：
- 创建者从 ADMIN 降为 USER 后，既有 PUBLIC 节日仍对其他普通用户可见。
- 跨用户修改/删除 PERSONAL 节日被拒绝，原记录保持不变。
- 创建节日的 scope 依据事务内读取的当前数据库角色决定。
- 缺失 User 的 CalendarSettings 写入被拒绝。
- 并发导入同一年度的不同安排版本，最终最多一个活动版本。
- 并发导入同一生效起始日的法定规则版本，最终只保留一个活动版本。
- 非管理员直接调用年度安排领域服务也会被拒绝。

本轮未修改 Prisma Schema 或历史 Migration，未移除任何物理外键。该批次代码和测试结果以本轮提交对应 GitHub Actions 为准；文档不代表 CI 已通过。


## 25. Calendar advisory lock 的 Prisma 返回类型兼容修正（2026-12-23）

提交 `79d02d8` 的 GitHub Actions 已通过 typecheck 和独立 Migration 验证，但 PostgreSQL 集成测试发现 Prisma 7 无法反序列化 `pg_advisory_xact_lock()` 的 PostgreSQL `void` 返回值。年度安排与法定规则两项并发导入测试因此失败，其他集成测试通过。

修正方式：事务级 advisory lock 仍由 PostgreSQL 持有，只将 SQL 查询结果显式转换为 text 供 Prisma 读取；不会改变锁键、锁范围或事务生命周期。同时，CustomFestival 修改和删除在锁定 User 后再锁定目标节日行，避免不同管理员对同一 PUBLIC 节日并发写入时出现 lost update。

该修正等待后续提交对应 GitHub Actions 重新验收。不得将失败提交 `79d02d8` 描述为完整 CI 通过。


## 26. ChinaFestival JSONB 版本化与 Calendar 并发测试强化（2026-12-23）

- `ChinaFestival.dateRule` 增加独立整数版本字段 `dateRuleSchemaVersion`，新 Migration 默认回填为 1，并添加正数 CHECK。
- 新增 `parseChinaFestivalDateRule(value, schemaVersion)`：仅接受已实现的版本 1，未知版本明确拒绝；版本 1 的 JSONB 使用严格 Zod discriminated union 校验。
- 日历页面、管理员页面和管理员列表 API 均在读取 JSONB 后验证版本和内容，不再使用 `as any` 把数据库 JSON 直接交给日历计算或管理组件。
- 管理员创建/更新节日时，服务端将 schemaVersion 固定为 1；客户端不能指定版本号。Seed upsert 同步写入版本 1。
- 新集成测试覆盖未知 JSONB 版本和版本 1 下格式错误的日期规则，必须 fail closed。
- 并发导入/激活测试改用两个不同管理员 Subject，避免被同一个 User 行锁偶然串行化；测试直接验证 country/year advisory lock 承担跨管理员并发仲裁。

新增 Migration：`20261223100000_china_festival_date_rule_version`。不修改历史 Migration，不引入物理外键。


## 27. 认证领域生产引用写入入口盘点（2026-12-23）

对当前分支 83 个应用 API、lib/security、lib/session、普通 lib 和 scripts TypeScript 源文件进行生产写入路径扫描，并对命中服务逐项审查。

### 已定位且有应用层事务校验的生产写入路径

- AuthSession：`persistAuthSession()` 与 `persistOpaqueAuthSession()`（`lib/session.ts`）。均在事务内锁 User；Legacy 路径读取当前 credentialVersion 并比较调用方快照；OPAQUE 路径校验 authScheme、credentialVersion、opaqueKeyId、opaqueRecord；两者都在事务内用 PostgreSQL 时钟复核 expiresAt 后创建 Session。
- OpaqueLoginState：`persistOpaqueLoginState()`（`lib/security/opaque-login-state.ts`）。在事务内按 User → UserCredential 锁顺序校验 OPAQUE scheme、credentialVersion、keyId 和 record，再清理旧状态并创建新状态。修正了 TTL 采样时机：expiresAt 现在在 User/Credential 锁取得后生成，避免等待行锁期间状态已经过期。
- OpaqueAccountRecovery / OpaqueAccountRecoveryToken：`startOpaqueAccountRecovery()`（`lib/security/opaque-account-recovery-email.ts`）。锁 User → UserCredential，校验邮箱和 OPAQUE 凭据后在同一事务创建 Recovery 与 Token；Token 只存 digest。
- OpaqueRecoveryCode：`replaceOpaqueRecoveryCodeSet()`（`lib/security/opaque-recovery-code-store.ts`）。锁 User → UserCredential，检查 owner/version/OPAQUE 凭据与 INITIAL/ROTATE 状态，再在同一事务消费 fresh proof、撤销旧集合和创建十个 digest。Plaintext code 现在仅在所有前置检查和 fresh proof 成功后生成；失败时清除数组引用。
- OpaqueRecoveryRegistrationChallenge：`startOpaqueRecoveryRegistration()`（`lib/security/opaque-recovery-registration.ts`）。从 Recovery 派生 owner，锁 User → UserCredential → Recovery，校验 owner/version/status/expiry，消费旧 pending challenge 后创建新 challenge。
- AuthKeyRotation：`startAuthKeyRotation()`（`lib/security/auth-key-rotation.ts`）。按 Key ID 排序锁定两个 OpaqueServerKeyVersion，验证两端存在、purpose=KEK、旧 Key 状态和新 Key PREPARED 状态，再在 Serializable 事务创建 Rotation。

### 尚无生产创建入口的设备授权模型

在上述 83 个生产源文件范围内，未发现 AuthDevice、SecureChannel、RecoveryChallenge 的 Prisma create/createMany/upsert 或 SQL INSERT 生产写入入口。当前命中这些模型的创建操作仅出现在 PostgreSQL 集成测试 fixture；生产代码已有 recovery consume / device revoke / session revoke 等更新和校验路径。

因此：
- 不能把这些模型描述为已有完整生产注册/建立流程。
- 未来实现设备注册、SecureChannel 建立或 RecoveryChallenge 签发时，必须先新增事务服务，按 User → UserCredential（如适用）→ Device → Session → Challenge/Channel 的统一锁顺序，显式校验完整 owner/session/device 组合、credentialVersion、状态与有效期；禁止 route 直接 Prisma create。
- 当前没有这些生产 create 入口，不代表可绕过引用完整性；已有更新/撤销服务仍必须按规范 ID 和完整授权上下文工作。

本轮没有删除 Prisma relation 或历史外键；AuthDevice、AuthSession、RecoveryChallenge、SecureChannel、OpaqueAccountRecovery、OpaqueAccountRecoveryToken、OpaqueRecoveryRegistrationChallenge 等模型的物理外键仍待最终迁移批次统一处理。


## 28. OpaqueRegistrationChallenge 生产写入服务化与集成测试（2026-12-23）

此前 OPAQUE 原型注册 start/finish API Route 内含 UserCredential 与 OpaqueRegistrationChallenge 的事务写入。本轮将其提取到 `lib/security/opaque-registration.ts`：

- `startOpaqueRegistrationChallenge()`：按 User → UserCredential 顺序加锁，复核预验证密码 hash 快照、账号状态、Legacy scheme 和未注册 OPAQUE 状态；在同一事务替换旧 pending challenge 并创建新 challenge。过期时间在锁取得后使用 PostgreSQL clock 计算。
- `finishOpaqueRegistrationChallenge()`：先锁 User，再以 challengeId + userId + 未消费 + 未过期条件原子 claim challenge；在同一事务复核 credentialVersion、Legacy scheme 和 opaqueRecord/keyId 空值，再写入 OPAQUE 原型 record。失败会回滚 challenge claim；并发 finish 只有一个成功。
- Route 仅负责请求解析、密码验证、OPAQUE 协议响应生成/接收及调用领域服务，不再直接写 UserCredential 或 OpaqueRegistrationChallenge。
- 新增 `tests/opaque-registration-challenge.integration.test.ts`，覆盖 owner 不匹配、一次性消费、重复注册、并发 start 替换、密码快照变化、credentialVersion 冲突回滚、过期 challenge 和并发 finish 单一胜者。

该接口仍受 `OPAQUE_PROTOTYPE_ENABLED` 控制，生产保持关闭；服务化不代表启用 OPAQUE 登录，也不改变生产认证方式。


## 25. KEK 轮换并发仲裁补强（2026-12-23）

- `startAuthKeyRotation()` 继续在 Serializable 事务内按 Key ID 排序锁定旧/新 KeyVersion，并检查两端存在、purpose=KEK、旧 Key 状态为 ACTIVE/RETIRING、新 Key 状态为 PREPARED。
- 并发创建遇到部分唯一索引冲突（P2002）或 PostgreSQL Serializable 冲突（Prisma P2034）时，统一作为“已有轮换竞争获胜”返回 null；不把并发竞争作为未处理服务异常抛给调用方。
- 新增隔离 PostgreSQL 并发集成测试，使用不同 KeyVersion 对同时发起两个轮换请求，断言仅一个获得创建许可，数据库中至多一个非终态轮换。
- 当前仍没有已定位的生产轮换工作流调用入口；此服务仍是领域原语。AuthKeyRotation 与 OpaqueServerKeyVersion 复合物理外键保留，待完整逻辑引用路径和目录门禁验收后再统一移除。
- 对应本轮基础提交 `a8449af991b7544eff8c5297bf9baf20f50699f5` 的 GitHub Actions runs `51263632530`、`51263638199` 均已完成：独立 migration validation 与 typecheck/PostgreSQL tests/build/container 全部成功。以上并发补强需以新提交 CI 为准。


## 26. PasswordResetToken 清理入口服务化（2026-12-23）

- 发现 forgot-password Route 在 SMTP 全局预算拒绝时直接执行 `PasswordResetToken.deleteMany`，属于 Route 直接写入认证引用表。
- 新增 `discardPasswordResetToken()`，在同一事务内先锁定 User，再按 `userId + tokenHash` 删除并返回是否命中；与 token reservation/consumption 保持 User → PasswordResetToken 锁顺序。
- forgot-password Route 改为调用领域服务，不再直接写 PasswordResetToken。
- 集成测试覆盖错误 owner 不得删除、正确 owner 可删除、重复清理幂等返回 false。
- PasswordResetToken → User 的 Prisma 物理外键暂时保留，待所有认证引用路径完成盘点后统一整改。


## 27. 认证与业务引用写入入口静态复核（2026-12-23）

本轮对 52 个候选 TypeScript 源文件（认证 API Routes、`lib/security`、Session 服务和 scripts）进行写入调用扫描，并逐项复核引用模型的 Prisma create/upsert/update/delete 入口：

- `AuthSession` 的两个生产创建入口为 `persistAuthSession` 与 `persistOpaqueAuthSession`；均在事务内锁 User 并校验凭据/设备绑定。
- `UserCredential` 的生产创建/升级路径集中在 OPAQUE 注册服务与密码重置消费服务；OPAQUE 恢复完成在事务内更新并递增 credentialVersion。
- `OpaqueLoginState`、`OpaqueRegistrationChallenge`、Recovery 邮件 Token、Recovery Code、Recovery Registration Challenge 均由领域服务执行写入和状态推进。
- `PasswordResetToken` 的签发、消费、清理均由领域服务处理；SMTP 预算拒绝时的 Route 直写已在提交 `89714b9` 修复。
- `AuthDevice`、`SecureChannel`、`RecoveryChallenge` 当前未定位到生产创建入口；其撤销/恢复完成失效路径已审查。未来新增创建功能必须先实现事务服务。
- `AuthKeyRotation` 当前唯一创建入口是 `startAuthKeyRotation()`，但尚未接入生产轮换工作流。
- 注册 Route 的 `User.create` 是创建身份根记录，不是向上述引用模型直接写入关联记录。

上述源码盘点最初是静态审计快照。其后的提交 `9e82c82` 已新增前向 Migration 删除历史物理 FK，提交 `6cc27ae` 的 CI run `51271048967` 和 `51271058072` 均通过 PostgreSQL 目录检查，确认隔离测试库无物理 FK / 用户 Trigger。


## 29. Prisma ORM 关系导航清理与物理外键前向移除（2026-12-23）

当前 `prisma/schema.prisma` 已不再声明任何 `@relation`，也不保留反向 relation navigation 字段；所有引用均使用显式标量 ID。没有使用 `relationMode = "prisma"` 替代物理约束。用户、凭据、设备、Session、SecureChannel、Recovery、Calendar 设置/节日、导入人、Key Rotation 等引用边界由领域服务负责验证。

注册流程不再使用 `User.create({ settings: { create } })`；现在在同一 PostgreSQL 事务中先创建 User，再显式创建 CalendarSettings。测试 fixture 不再依赖 `User.create({ credential: { create } })`，统一通过显式事务创建 User 与 UserCredential。

新增前向 Migration `20261223120000_remove_physical_foreign_keys`，通过 PostgreSQL catalog 枚举并删除应用 schema 中所有历史 FK 约束；历史 Migration 不修改。CI 将在空库 Migration 和隔离测试库 Migration 后检查 `pg_constraint.contype = 'f'` 必须为零。静态策略检查同时要求 Prisma relation 声明为零，并禁止后续 Migration 新增 FOREIGN KEY、REFERENCES 或 Trigger。


## 16. Calendar API 国家范围复核（2026-12-23）

审查 `app/api/admin/china-festivals/[id]/route.ts` 时发现普通字段 PATCH 分支原先仅按 `id` 更新记录，没有限定 `country = 'CN'`。同一路由的启停和删除分支已限定 CN，因此普通字段更新构成对象范围不一致。

已修复：
- 新增 `patchChinaFestival()` 事务领域服务，先锁定并重新验证管理员 User，再以 `id + country = 'CN'` 执行条件更新。
- 非 CN 目标不会被修改，返回 not-found 语义；CN 目标正常更新。
- Route 统一调用领域服务，不再直接按全局 ID 更新 ChinaFestival。
- 新增 PostgreSQL 集成测试覆盖非 CN 拒绝且原值不变，以及 CN 更新成功。

对应提交：
- `ea6d277ebd030a9bf6f0f33fd224e4ea91c68ac4`：领域服务。
- `04e34b5cefc89b546cb4f13be3e4fffa3b036d89`：Route 接入。
- `ee0b88f855fb398e87790b76a3533c837a74d7fe`：回归测试。

**验收状态：** 等待上述最新提交对应的 GitHub Actions Push / PR CI；本节是代码静态修复与测试用例新增记录，不代表集成测试已经通过。


## 30. Calendar 管理入口的领域服务与国家范围收敛（2026-12-23）

本轮继续阶段 4 的写入入口和对象范围审计，修复三处 Calendar 管理路径：

### CalendarSettings 写入统一

- app/admin/festivals/page.tsx 原先在 Server Component 中直接调用 prisma.calendarSettings.upsert()，绕过统一的 upsertCalendarSettings() 领域服务。
- 页面现在调用 upsertCalendarSettings(prisma, user.id, { year })，由领域服务在同一事务内先锁 User、确认逻辑引用目标存在，再执行按 userId 的 upsert。
- 页面 bootstrap、设置 API 和管理员节日页面因此复用相同的 CalendarSettings 写入边界。

### 假期管理读取范围限定

- app/admin/holidays/page.tsx 原先读取全部国家的 StatutoryRuleSet 与 AnnualHolidaySchedule。
- 两个读取查询现在均显式限定 country = CN，与当前产品仅管理中国法定规则和年度调休安排的范围一致。

### 法定规则与年度安排写入范围限定

- setAnnualScheduleActive()、setStatutoryRuleActive() 现在只接受 country = CN 的目标记录；查找、重新读取和最终条件更新均包含国家条件。
- deleteAnnualSchedule()、deleteStatutoryRuleSet() 的目标查找和最终删除同样限定 CN。
- advisory lock key 固定使用中国业务键，避免非 CN 记录进入中国版本时间线。
- 非 CN 记录的启停返回 null、删除返回 false；原记录和 active 状态保持不变。

### 回归测试

新增 PostgreSQL 集成测试，分别构造 US AnnualHolidaySchedule 与 StatutoryRuleSet 记录，验证：
- 两种记录均不能通过领域服务启用或停用。
- 两种记录均不能通过领域服务删除。
- 所有拒绝操作后，境外记录仍存在且保持 active。
- 测试结束显式清理两条 fixture 记录。

**提交**
- a5244d42982b27eb87fbc2d9460e28c49ecc9721：管理员节日页设置写入改为领域服务。
- e8fbc46fd946e3254380591b0e538fe943ffb679：假期管理读取限定 CN。
- 49181cc39ebedff4c720bdb170a62f5359ca6ab3：年度安排/法定规则启停与删除限定 CN。
- 87c3fe2e0ad1b79bbda48ec43600d4ec3a861be8：新增境外记录拒绝回归测试。

**验收状态**
- 代码已提交。
- Push run 51284306414 与 PR run 51284313603 正在执行；尚未获得最终结果，不能标记本批次 CI 通过。
- 当前没有执行本地测试；以对应 HEAD 的 GitHub Actions PostgreSQL 集成测试为验收依据。


## 31. ChinaFestival 写入路径全部收敛到领域服务（2026-12-23）

### 路由级审计结果

| Route Handler | 操作 | 领域服务 | 身份/对象约束 |
|---|---|---|---|
| POST /api/admin/china-festivals | 创建 | createChinaFestival | 事务内锁 User 并复核 ADMIN；服务端固定 country=CN 与 dateRuleSchemaVersion=1 |
| PATCH /api/admin/china-festivals/[id]（普通字段） | 更新 | patchChinaFestival | 事务内复核 ADMIN；updateMany 条件包含 id + country=CN |
| PATCH /api/admin/china-festivals/[id]（仅 isActive） | 启停 | setChinaFestivalActive | 事务内复核 ADMIN；updateMany 条件包含 id + country=CN |
| DELETE /api/admin/china-festivals/[id] | 删除 | deleteChinaFestival | 事务内复核 ADMIN；deleteMany 条件包含 id + country=CN |
| GET /api/admin/china-festivals | 分页读取 | 暂保留 Route 查询 | ADMIN 会话检查；count/findMany 统一限定 country=CN；search 仅作用 name/key |

### 改造内容

- 新增 createChinaFestival()、setChinaFestivalActive()、deleteChinaFestival() 三个事务领域服务。
- POST 创建路径不再在 Route Handler 内重复实现 User 行锁与角色检查；创建国家和 JSONB schema version 由服务端强制指定。
- PATCH 启停路径与普通字段更新路径统一调用领域服务；移除 Route Handler 自己定义的 lockAdmin()。
- DELETE 路径改为领域服务执行，确保权限复核和目标范围约束位于同一事务。
- 所有写服务均在事务内锁定 User 并重新读取当前数据库角色；非 ADMIN 调用即使绕过 HTTP 层也会被拒绝。
- 启停和删除的最终条件均为 id + country=CN；非 CN 记录返回 false，不修改、不删除境外数据。

### 回归测试

新增 PostgreSQL 集成测试覆盖：
- 管理员创建时服务端强制 country=CN、dateRuleSchemaVersion=1。
- 普通用户直接调用创建领域服务会被拒绝。
- 境外 US 节日记录不能通过领域服务启停或删除，且原记录保持 active。
- CN 节日记录可通过领域服务停用并删除。
- 测试 fixture 在 finally 中清理。

**提交**
- cf712ed69de13a9b3ef166844459e04968fa28bf：新增三个领域服务。
- d0a3450e274e4df68d4f3c3c2abb0bb4d2255525：POST 路由接入创建服务。
- 2bfd284f8d92da3c8d9e47dc22098c1e009b098a：修正并保留 Prisma Client 注入。
- 136d18386084427e15e7abbd9585678fcc068a33：PATCH 启停与 DELETE 接入领域服务。
- cdec4e5697996e7e8a66dcb3f846a1f4059c6a61：新增服务边界集成测试。

**当前边界**
- GET 仍在 Route Handler 内执行只读查询；其管理员身份检查与 country=CN 过滤已明确。
- Route 层会话检查用于尽早返回 401/403；真正写入授权仍由事务领域服务重新锁定 User 并复核角色。
- 本次只收敛 ChinaFestival 写入，不代表 27 个 API 的对象级/字段级审计全部完成。
- 代码已提交；CI 结果以最新提交对应的 Push run 51289717488 为准。核对时 run queued，尚无 PR workflow run 结果。


## 32. 管理员历史数据读取校验与 Seed 入口审计（2026-12-23）

### 管理员历史 JSONB 读取边界

- 复核发现 `app/admin/holidays/page.tsx` 虽然把查询限定在 `country=CN`，但在向客户端组件传递历史记录时，仍使用 TypeScript 双重断言将 `legalBasis`、`rules`、`notice`、`holidayPeriods` 和 `makeupWorkdays` 直接转换为业务类型。
- 这会让数据库中格式错误或版本未知的历史 JSONB 绕过运行时校验；导入入口校验正确，不代表持久化读取可以信任任意 JSON。
- 新增 `lib/holiday-history.ts`，分别通过 `statutoryRulesDocumentSchema` 与 `annualScheduleDocumentSchema` 重新验证每条历史记录，再生成管理页 DTO。
- 管理页面不再对 JSONB 使用 `as unknown as` 断言；未知 schemaVersion、字段结构错误、日期越界和年份不一致均 fail closed。
- 新增 unit tests，覆盖有效历史记录映射和畸形历史 JSONB 拒绝。

### Seed / 初始化脚本入口保护

- `db:seed-admin` 与 `db:seed-festivals` 的 pnpm scripts 原本先执行数据库目标检查，但直接调用对应 tsx 文件可以绕过 package-script 前置命令。
- `scripts/seed-admin.ts` 现在在任何数据库访问前调用 `validateDatabaseTarget(process.env, "seed")`。
- `scripts/seed-china-festivals.ts` 现在在任何数据库访问前调用 `validateDatabaseTarget(process.env, "seed-reference")`。
- 因而直接执行脚本也必须显式标记数据库环境；生产普通 Seed 被拒绝，生产参考数据 Seed 仍需精确设置 `DATABASE_SEED_CONFIRMATION` 为目标数据库名。
- `seed-admin` 将已有管理员邮箱对应账号密码重置/提升为 ADMIN，并把该账号名下节日改为 PUBLIC；这是显式高权限初始化副作用，继续保留但受到 Seed 数据库目标保护。不得把该脚本当作普通账号角色管理 API。
- `seed-opaque-test-account.ts` 已有更严格的独立测试库名称、连接 URL、loopback 与密钥文件检查；本轮未改变其约束。

### 读取与授权审计的阶段性矩阵

| 入口 | 当前约束 / 结论 | 本轮状态 |
|---|---|---|
| `GET /api/festivals` | USER 仅读取本人 PERSONAL + PUBLIC；ADMIN 只读取 PUBLIC；ADMIN 分页查询 | 已确认对象范围 |
| `POST /api/festivals` | `createCustomFestival` 锁 User 并按数据库当前角色决定 PERSONAL / PUBLIC | 已确认写入服务 |
| `PATCH/DELETE /api/festivals/[id]` | 服务内锁 User 与目标节日；USER 限本人 PERSONAL，ADMIN 限 PUBLIC | 已确认对象范围 |
| `PATCH /api/settings` | `upsertCalendarSettings` 锁定当前 User 并按 userId 写入 | 已确认写入服务 |
| ChinaFestival 管理接口/页面 | ADMIN 检查、country=CN 过滤；所有写入经事务领域服务 | 已确认 |
| 法定规则/年度安排导入与管理 | 文档 schema 固定 country=CN；写服务事务内复核 ADMIN；页面读取 CN | 已确认；历史 JSONB 新增读时验证 |
| Account avatar/profile | 直接按 `getCurrentUser().id` 更新/读取本人 User 字段；不接受客户端 userId，字段白名单固定 | 已确认 self-scope；非引用关系写入 |
| Account password | User 行锁、密码 hash compare-and-swap、credentialVersion 递增、撤销旧 Session 与 reset token | 已确认事务边界 |
| Auth / OPAQUE / Recovery | 多数凭据和恢复状态写入已收敛到 security/session 领域服务；若干认证查找使用参数化 JOIN / raw SQL | 已完成第一轮入口定位，仍需逐服务复核 |
| Seed / fixture | Seed 入口具备进程内 DB target 检查；OPAQUE fixture 另有隔离测试库限制 | 已修复两条可绕过 package script 的入口 |
| Server Actions | 当前 app tree 未发现独立 `actions.ts` / `actions.tsx` 文件；仍需检查组件内表单是否调用 Server Action | 初步未发现，不等同于完整证明 |

本节仅记录本轮已读取并核对的入口；不能据此关闭 27 个 API 的全部对象/字段授权审计。后续仍需复核 Auth 原生 SQL 的状态条件、Account multipart 上传边界、页面与组件数据传递、脚本副作用和全部集成测试 fixture 的 setup/teardown。


## 33. 法定规则运行时 schema 版本校验与剩余 DB 脚本入口保护（2026-12-23）

### 日历运行时读取法定规则

- 复核发现管理员历史页已通过 `statutoryRulesDocumentSchema` 验证完整文档，但 `lib/holiday-data.ts` 的日历运行时路径此前只验证 `rules` 数组，没有验证 `StatutoryRuleSet.schemaVersion`、country 和完整 `legalBasis`。
- 新增共享解析函数 `parseStatutoryRuleSetDocument()`，统一验证完整规则文档，并要求数据库标量列 `effectiveFrom` 与 JSONB `legalBasis.effectiveFrom` 一致。
- 管理员历史 DTO 与日历运行时数据读取复用同一个解析函数；未知 schemaVersion、损坏 JSONB 或标量/JSONB 生效日期不一致均 fail closed。
- 增加 unit regression coverage：schemaVersion=2 与 effectiveFrom 不一致均被拒绝。

### 剩余数据库脚本入口

- `scripts/register-auth-key-metadata.ts` 会写入 OpaqueServerKeyVersion；此前只有 package script 前置检查，直接运行 TS 文件时只检查 DATABASE_URL 是否存在。现在加载 dotenv 并在任何数据库操作前调用 `validateDatabaseTarget(process.env, "deploy")`。
- `scripts/audit-auth-key-registry.ts` 是只读数据库审计，也统一加载 dotenv 并执行 `deploy` 数据库目标验证。
- `scripts/seed-opaque-test-account.ts` 原有严格 local / calendar_auth_test / AUTH_PERSISTENCE_TEST_DATABASE_URL / AUTH_KEY_FILE 检查继续保留，并新增 `DATABASE_ENVIRONMENT=test` 与通用数据库目标验证；直接运行脚本也不能绕过测试环境标记。
- `scripts/assert-no-physical-foreign-keys.ts` 已有独立 test-only DB target 验证；`scripts/audit-database-policy.ts` 仅扫描仓库文件，不连接数据库。


## 35. API 请求体大小限制与 multipart 解析前置约束（2026-12-23）

- 发现头像上传先调用 `request.formData()` 后检查文件大小；仅有 File.size 限制不能防止整个 multipart 请求体在解析阶段占用过量内存。
- 新增 `readLimitedFormData()`：先按 Content-Length 快速拒绝，再对 ReadableStream 实际字节数计数；超过上限立即取消读取，只有通过上限的请求才进入 multipart parser。
- 头像请求总大小上限为 2 MiB + 64 KiB；头像文件本身仍限制 2 MiB，并校验 PNG/JPEG/WebP 魔数。
- YAML 导入 Route 使用 1 MiB 流式 JSON 限制；Calendar settings、CustomFestival 和 ChinaFestival JSON 写入使用 16 KiB 流式 JSON 限制。
- 新增 multipart 单元测试，覆盖有效表单、超限请求与非 multipart 请求拒绝。
- 本次修改仅限制 Next.js Route Handler 读取；部署入口仍应配置请求体上限和读取超时，避免请求在抵达应用前耗尽平台资源。

## 36. 管理员版本启停接口请求体边界补齐（2026-12-23）

### 全量 Route Handler 请求体入口盘点

- 在当前分支 HEAD c77d0a130020ffb4b55b4b2b0e98d8365d037467 对完整 app/api/**/route.ts 文件树进行扫描，共 27 个 Route Handler 文件。
- 盘点 request.json()、request.formData()、request.text()、request.arrayBuffer() 与 request.blob() 直接解析调用；除两个管理员版本 PATCH 外，其余请求体入口均已通过共享有界 reader 或无请求体方法处理。
- 新发现未受限入口：PATCH /api/admin/annual-schedules/[id] 与 PATCH /api/admin/holiday-rules/[id]。两者只接受单一 isActive 布尔字段，但原先直接调用 request.json()，可被任意大的 JSON 请求体消耗解析内存。

### 修复

- 两个 PATCH Route 均改用默认 16 KiB 的 readLimitedJson()，与其他普通 JSON 写接口保持统一上限。
- 超限返回 HTTP 413；无效 JSON / UTF-8 返回 HTTP 400；现有对象结构、单字段白名单、管理员身份检查和领域服务调用保持不变。
- DELETE、GET、logout 等无请求体操作不引入无意义的 body parser。

### 当前审计边界

- 27 个 Route Handler 中，直接 request.json/formData/text/arrayBuffer/blob 解析入口现已全部清理；各有请求体的 Route 使用有界 reader。
- 这只是应用层 Route Handler 请求体审计结论，不代表反向代理/平台层 body size、header size、读取超时已核实；该部署边界仍待检查。
- 也不代表 API 对象/字段级授权、认证 raw SQL 状态条件、Server Component 读路径、Seed/后台任务和测试 fixture setup/teardown 审计已完成。

## 37. Caddy 入口请求边界与超时策略（2026-12-23）

### 发现

- 应用层 27 个 Route Handler 的请求体入口现已全部使用有界 reader，但自托管部署的 Caddyfile 原先只有 encode + reverse_proxy，没有明确 request body 大小上限、请求体总读取时限或请求头读取时限。
- Caddy 当前默认 read_body 没有总时限；read_body_idle 默认 1 分钟，max_header_size 默认 16 KiB。仅依赖 Node/Route Handler 的流式限制不能替代入口代理层的资源保护。
- Caddy request_body max_size 指令自 v2.10.0 起可用，但官方标注为实验性；因此不能继续使用浮动的 caddy:2-alpine 标签而不验证实际版本。

### 修复

- 自托管 Compose 部署将 Caddy 镜像固定为 2.11.9-alpine，并固定多架构镜像 index digest。
- Caddy ingress 全局设置：请求体总读取时限 5 分钟、请求体 idle 读取时限 30 秒、请求头读取时限 10 秒、最大请求头 16 KiB。
- 每个 Caddy site 使用 request_body max_size 3 MiB；该值高于 Avatar 的 2 MiB + 64 KiB 总请求限制，应用层各 Route 仍保留更细粒度限制。
- deploy/Caddyfile.example 与 Ubuntu 部署脚本生成的有域名/无域名配置保持一致。
- CI 增加固定版本 Caddy 容器的 caddy validate，避免配置语法或版本不兼容在部署时才暴露。

### 适用边界

- 本轮只修改仓库内自托管 Caddy 部署路径，不执行部署，不改变任何生产环境。
- 未来 Serverless/托管容器平台必须在各自 Managed Ingress / Load Balancer 配置等效 body size、header size 和 request read timeout；本地 Caddy 配置不能代表云端入口已完成。
- request_body 仍是 Caddy 实验性指令，版本升级必须同时更新镜像版本/digest并通过 CI 配置验证。


## 38. Server Component 页面读取与会话/设备撤销边界（2026-12-23）

### 页面访问范围

- `/account` 在读取页面组件前要求有效 Session；只向 AccountSettings 传递当前用户 DTO。
- `/admin/china-festivals` 与 `/admin/holidays` 均要求当前数据库角色 ADMIN；前者查询限定 `country=CN`，后者 statutory rules / annual schedules 均限定 CN。
- `/admin/festivals` 要求 ADMIN，列表 count 与分页数据均限定 `scope=PUBLIC`。
- `/calendar/[year]` 要求有效 Session；ChinaFestival 查询限定 `country=CN AND isActive=true`；节日 dateRule 使用版本化 schema parser；自定义节日通过角色与 scope 过滤器读取。
- `/calendar/[year]/festivals` 仅允许 USER 使用个人管理模式，ADMIN 重定向到公共节日管理页。
- 已检查的页面没有发现 PERSONAL CustomFestival 跨用户读取的证据；本节不替代 API Route 的逐端点授权审计。

### Session 与设备撤销

- `getCurrentUser()` 在同一 SQL statement snapshot 中读取 AuthSession、User 当前 role/profile 和 UserCredential credentialVersion；检查 Session revokedAt、数据库时钟 expiry 与 credentialVersion 一致性。
- 角色来自当前 User 行，不是 Session 创建时的旧 role 快照；因此后续请求能观察到管理员降权。
- `revokeAuthDevice()` 在单一 ReadCommitted 事务中锁定设备、标记 REVOKED，并撤销关联 Session、SecureChannel 与 RecoveryChallenge。已检查路径不依赖物理外键级联。
- 页面身份查询没有直接 JOIN AuthDevice；在设备撤销事务成功提交后，关联 Session 的 revokedAt 已更新，getCurrentUser 会拒绝该 Session。后续仍需审查其他设备状态变更入口是否全部复用该撤销服务。

### 待确认的 CalendarSettings GET 写入

- `getCalendarBootstrap()` 与管理员公共节日页面为取得用户设置均调用 `upsertCalendarSettings(userId, {year})`。
- 因此 GET 可能创建设置行、更新当前 year 和 updatedAt。该副作用可能是持久化最近打开年份的产品语义，但需要产品决策确认。
- 在确认之前保留现状，不将其标记为已授权问题，也不擅自把其改成只读查询。


## 39. API 对象范围与认证事务锁序第一轮矩阵（2026-12-23）

### Calendar / 管理 API

| 端点 | 角色 / 身份 | 对象范围与完整性条件 |
|---|---|---|
| `PATCH /api/settings` | 当前 Session | userId 来自 Session；服务层锁 User 后 upsert |
| `GET/POST /api/festivals` | 当前 Session | ADMIN 仅 PUBLIC；USER PERSONAL owner + PUBLIC；创建 scope 由服务端 role 决定 |
| `PATCH/DELETE /api/festivals/:id` | 当前 Session | 先锁 User，再锁目标；ADMIN 仅 PUBLIC，USER 仅本人 PERSONAL |
| `GET/POST /api/admin/china-festivals` | ADMIN | 服务层再次锁 User/验证 role；country=CN |
| `PATCH/DELETE /api/admin/china-festivals/:id` | ADMIN | id + country=CN；服务层锁 ADMIN User |
| `POST /api/admin/annual-schedules/import` | ADMIN | 服务层锁 ADMIN User；按 country/year advisory lock 串行化 |
| `PATCH/DELETE /api/admin/annual-schedules/:id` | ADMIN | id + country=CN；启用/删除按 country/year advisory lock |
| `POST /api/admin/holiday-rules/import` | ADMIN | 服务层锁 ADMIN User；按 country advisory lock 串行化 |
| `PATCH/DELETE /api/admin/holiday-rules/:id` | ADMIN | id + country=CN；启用/删除按 statutory-rules:CN advisory lock |

### Account / Authentication API

| 端点类别 | 身份 / 限制 | 关键数据约束 |
|---|---|---|
| Account profile / avatar | 当前 Session | 仅当前 userId；头像 multipart 有界读取、magic-byte 类型验证、private no-store |
| Account password | 当前 Session + rate limit + 当前密码 | OPAQUE 拒绝 legacy 修改；User 行锁、hash CAS、credentialVersion++、撤销旧会话/通道/挑战 |
| OPAQUE recovery codes | 当前 Session + IP/user rate limit + fresh OPAQUE proof | proof state 在代码替换事务中一次性消费；INITIAL 单次；ROTATE 撤销旧代码 |
| Legacy login | IP/email rate limit | 仅 LEGACY_SCRYPT 或无 credential row 的历史兼容账号；Session 创建再次核对 credentialVersion |
| OPAQUE login | feature flag + IP/email rate limit | OPAQUE scheme/key id/state/version 校验；一次性 state；创建 Session 时再次核验凭据版本 |
| Forgot password | IP/email rate limit | 统一外部响应；token digest only；DB clock expiry/cooldown；OPAQUE scheme 不发 legacy reset token |
| Reset password | IP rate limit | User 锁、token 一次性消费、scheme gate、credentialVersion++、旧 Session/Channel/Challenge 撤销 |
| OPAQUE registration / account recovery | feature flag、Session 或 email recovery state、rate limit | userId / credentialVersion / purpose / expiry / status 绑定；一次性挑战/Token；事务条件消费 |

### 锁序与撤销原则

- User 是凭据变更与 Session 创建/撤销的主要串行化行锁。
- User -> Session -> SecureChannel -> RecoveryChallenge 是全用户 Session 撤销的依赖顺序。
- User -> UserCredential -> device -> session -> challenge 是设备恢复完成路径的依赖顺序。
- Device revoke 以 device 行开始，随后依次处理 session、channel、challenge。
- 密码重置 token 申请使用 User 条件 UPDATE 抢占 cooldown；token 消费先锁 User，再消费 token，再更新凭据与撤销 Session。
- OPAQUE recovery completion 统一在事务内锁定并更新 credential、recovery token/code、device、session、channel、challenge 和 OPAQUE pending state。
- 无物理外键时，上述 owner/version/status/expiry 条件及测试中的孤儿/错属负向场景是应用层引用完整性的主要保障。

### 待补测试

- 设备撤销目前按全局唯一 deviceId 清理关联 Session/Channel/Challenge，属于 fail-closed 清理策略；若存在错属/ownerless 历史引用，可能产生其他 owner 会话被撤销的可用性影响。不要简单追加 userId 过滤，以免遗留失效设备授权状态。需要补充跨用户错属引用负向测试，并核对最终 DB CHECK/UNIQUE 约束后，再决定是否增加隔离/告警或修复策略。
- 同一用户并发密码重置、旧密码修改、OPAQUE login/session creation、Session revoke 的竞争矩阵。
- Recovery completion 与 device revoke/logout/session revoke 的并发交错及 rollback injection。
- 对所有 API method 核对请求/响应字段白名单，特别是 ID 参数、status 字段、role 字段与 JSONB response mapper。


## 41. Device revoke 跨用户错属引用的 fail-closed 边界（2026-12-23）

- `revokeAuthDevice` 先按 `deviceId + userId` 锁定并更新目标 AuthDevice，再按全局唯一 `deviceId` 清理 Session、SecureChannel、RecoveryChallenge。
- 这种实现可清除 ownerless 或错属的遗留引用，但对错误引用同一 deviceId 的其他用户会话可能造成可用性影响；不能未经分析就把依赖更新增加 `userId` 条件。
- `completeRecoveryWithChallenge` 对 AuthDevice 使用 `id + userId`，对 AuthSession 使用 `id + userId + deviceId + deviceOwnerId`，拒绝错属设备恢复。
- 现有集成测试覆盖 ownerless legacy Session 和 recovery 的错配拒绝；跨用户引用的可达性、Channel/Challenge 完整性及最终 DB CHECK 约束仍待补测/核对。
- 旧 migration `20261215100000_auth_composite_ownership_constraints` 中曾定义 `AuthSession_deviceOwner_matches_user_check`，而当前测试注释描述 ownerless device-bound Session 可被接受。两者存在待核实的不一致；必须检查最终迁移后实际约束定义，不能只依据早期 migration 或注释做结论。


## 42. PostgreSQL CHECK 三值逻辑与跨用户设备引用边界（2026-12-23）

`AuthSession_deviceOwner_matches_user_check` 的表达式为：

```sql
(deviceId IS NULL AND deviceOwnerId IS NULL)
OR
(deviceId IS NOT NULL AND deviceOwnerId = userId)
```

PostgreSQL CHECK 对 UNKNOWN 结果同样放行。因此 deviceId 非空、deviceOwnerId 为 NULL 时，比较产生 UNKNOWN，记录可写入；明确非空但 deviceOwnerId 与 userId 不同则为 FALSE，会被拒绝。

该 CHECK 不会跨表验证 AuthDevice 的实际所有者。物理 FK 移除后，以下错属记录仍可能满足 CHECK：Session.userId 与 deviceOwnerId 同为 User B，但 deviceId 指向 User A 的 AuthDevice。应用层恢复服务必须继续分别验证 AuthDevice 的 `id + userId`，Session 的 `id + userId + deviceId + deviceOwnerId`，不得只依赖该 CHECK。

新增 PostgreSQL 集成测试覆盖此边界：错属引用不能通过 recovery completion；由设备真实所有者撤销设备时，按全局唯一 deviceId 清理其关联 Session、SecureChannel、RecoveryChallenge。此 fail-closed 策略防止异常引用保留可用状态，但可能撤销错属记录所属用户的会话状态，属于可用性代价，不是授权扩张。

未修改历史 Migration、Schema 或生产服务。新增测试提交 `38a705619f60c198a6148041209a76d07928685e`，待 CI 验收。

## 2026-12-26 — Script and seed write-path audit

- `seed-admin.ts` now limits its transaction to administrator upsert and CalendarSettings bootstrap. It no longer bulk-promotes that account's existing PERSONAL custom festivals to PUBLIC; custom-festival scope is derived by the Calendar domain service at creation, and historical PERSONAL rows are preserved.
- `seed-china-festivals.ts` performs idempotent CN/key upserts inside one Drizzle transaction and does not overwrite the existing active flag.
- `seed-drizzle-system-data.ts` idempotently creates and verifies the password-reset email-control singleton using a dedicated one-connection pool after target validation.
- `register-auth-key-metadata.ts` validates key-file/DB metadata consistency and inserts missing rows in a SERIALIZABLE transaction with deterministic row locking.
- `seed-opaque-test-account.ts` is constrained to local `calendar_auth_test`, requires explicit test environment and key file, rejects existing email reuse, and atomically inserts User + UserCredential.
- `reset-drizzle-database.ts` is an intentional destructive reset, guarded by database environment/identity checks and an explicit production refusal; raw PostgreSQL catalog/baseline verification scripts do not write application data.
- The first pass found no Prisma runtime calls in tracked scripts; remaining `archive/prisma-migrations` utilities are read-only historical checksum verification/export.

## 2026-12-26 — App/lib/background-task inventory

- Enumerated 54 TypeScript/TSX files under `app/` and `components/` (31 Route Handler files, 13 pages/layouts, 10 client components) and 64 TypeScript/TSX files under `lib/`. No `use server` directive / Server Action module or separate timer/worker scheduler was found in these tracked paths.
- Client components communicate through API routes and do not import the Drizzle DB client. Server pages use session-derived identity; admin pages gate ADMIN before reading CN-only holiday history; Calendar pages read only active CN festivals and CN holiday data.
- Direct self-service profile/avatar mutations are scoped to the current session user. Session resolver returns an explicit safe AuthUser projection and never includes passwordHash, avatarData, UserCredential, token hashes or cryptographic material.
- The only Next.js `after()` task is OPAQUE account-recovery email delivery after an enumeration-safe public response; DB-backed email reservation/breaker state is retained. No durable queue or retry worker is currently implemented.
- Runtime raw SQL uses tagged templates with bound values; `sql.raw` is used for constant clock expressions. PostgreSQL DDL in the reset script is guarded by explicit target identity and production refusal.
- This inventory does not close Stage 4; final response-field allowlist and negative owner/scope tests remain to be completed.
