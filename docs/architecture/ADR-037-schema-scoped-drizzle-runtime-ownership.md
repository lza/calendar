# ADR-037：Schema-scoped Drizzle runtime ownership 与单一 Migration Authority

- 状态：**APPROVED（用户于 2026-12-31 明确批准方案 B）**
- 适用阶段：Stage 1 G4 Batch 3（过渡运行时所有权）；Stage 6 / Stage 7（最终物理数据库隔离）
- 关联：ADR-002、ADR-003、ADR-004、ADR-005、ADR-033、ADR-035、ADR-036；GOV-ARCH-010
- 决策性质：批准目标边界与过渡约束；不代表 runtime、schema、source 或 migration 已实现。

## 1. 背景

GOV-ARCH-010 对 131 个 SSO-owned Manifest assets 的逐文件源码/import 审查确认：SSO 服务大量依赖根目录聚合 Drizzle client/schema；当前根数据库运行时同时包含 SSO 与 Calendar 数据域。直接把 SSO 文件移动到 `apps/sso` 会保留根级私有依赖或制造跨应用导入。G4 不允许提前拆分物理 PostgreSQL 数据库，也不允许创建第二套 Drizzle Kit migration authority。

2026-12-31，用户明确批准方案 B，以解决过渡期 app runtime ownership 与唯一 migration authority 之间的边界冲突。

## 2. 已批准决策

1. **应用运行时各自所有：** `apps/sso` 与 `apps/calendar` 分别拥有 app-scoped Drizzle runtime entrypoint / instance，以及仅属于本应用数据域的 Drizzle schema export。应用业务代码只能通过本应用的数据库入口访问本应用 schema；不得依赖根级聚合 runtime/schema，也不得导入另一应用的私有 schema、client、service 或 transaction helper。
2. **过渡期共用物理数据库：** Stage 1 G4 期间，两个 app-scoped runtime clients 仍连接当前同一个物理 PostgreSQL 实例。该决策不创建独立数据库、不要求本阶段建立独立生产凭据，也不改变现有部署拓扑。
3. **唯一 Migration Authority：** 全仓仅保留一个根级 Drizzle Kit migration authority：一个 canonical Drizzle Kit configuration、一个 migration output directory、一个 migration journal/history 与一个受控 migration command path。该 authority 的 schema discovery 必须覆盖两个 app-owned schema source trees；应用运行时不得自行生成或执行独立 migration history。
4. **五包边界不变：** 继续仅允许既定五个 workspace packages；不新增第六个 shared server-runtime/database package。根目录只保留迁移编排、仓库工具链与明确登记的 orchestration，不得成为隐藏的共享业务数据库运行时。
5. **物理隔离后置：** SSO 与 Calendar 的物理数据库实例、独立 credentials、独立 migration history 与各自完整部署/CI 隔离，在 Stage 6 / Stage 7 按阶段计划实施；不得在 Stage 1 G4 提前实施。
6. **不改变业务语义：** 本决策不授权更改任何 HTTP route/method、cookie、OIDC 协议、session 语义、审计 event/operationKey、数据库表/列或既有事务失败语义。所有变更必须在对应 GOV-ARCH-010 子范围中先完成 G0–G3 冻结和证据映射。

## 3. “Schema-scoped”的精确定义与限制

- 本 ADR 中的 schema-scoped 指 **Drizzle runtime 所暴露的应用表/schema 对象集合**，即 SSO client 只绑定 SSO-owned schema exports，Calendar client 只绑定 Calendar-owned schema exports。
- 除非另有获批的数据库命名空间迁移，不能据此推断要把现有表移动到新的 PostgreSQL namespace/schema；现有物理表命名空间和对象标识保持不变。
- 两个 app-scoped Drizzle clients 是代码所有权与静态依赖边界，不自动构成数据库安全隔离。Stage 1 G4 不得将其描述为独立数据库/凭据/权限域；数据库角色、schema grants、连接池容量与凭据隔离的精确配置必须在实现工作包 G0/G1 冻结，并明确当前同库同凭据的实际安全限制。
- 不得通过 `search_path`、未限定 raw SQL、通用聚合 schema 或宽泛类型断言绕过 app schema scope。所有 raw SQL/table access 必须归属到明确 app owner 并由测试覆盖。

## 4. 事务、跨域一致性与测试约束

1. **应用事务边界：** SSO 事务只能直接操作 SSO-owned tables；Calendar 事务只能直接操作 Calendar-owned tables。禁止 SSO 业务服务在同一事务中写入 Calendar schema，反之亦然。每个 app runtime 必须显式提供事务 client 注入能力，避免业务服务绕过所属 client。
2. **连接池与生命周期：** 每个 runtime 的 pool/driver 生命周期、最大连接预算、测试并发与关闭行为必须在 G0/G1 冻结；不得仅因创建两个 Drizzle instances 就默认复制两份无限制 pool，也不得在无连接预算证据时把总连接上限加倍。
3. **跨域流程：** 现有 account registration 同事务写入 SSO User 与 Calendar CalendarSettings 的耦合，必须在源码迁移前设计并批准新的跨域 orchestration / idempotency / failure-recovery contract。可使用已批准的 Outbox/Receipt 原则，但不得自行假设异步最终一致、降低当前注册 API 的成功/失败或审计回滚语义。跨域服务不能通过直接导入另一个 app 私有 client/schema 维持原子性。
4. **维护与种子流程：** 根级维护编排可以按公开的 app-owned command/contract 顺序调用 SSO 与 Calendar provisioning；每个域仅由其 owner 写入本域表。失败恢复、重跑幂等和部分成功处置必须有明确断言。
5. **测试回滚：** app-specific PostgreSQL tests 必须使用各自 runtime 的 transaction-bound client，并逐用例 rollback；需要真实 commit、并发或跨连接的测试必须登记为显式例外。跨域测试不得假定两个独立 client 的 transaction 自动共享同一连接/事务。
6. **审计：** 每个 app 的审计写入仍由事件所属域拥有；数据库 ACL/append-only/cleanup 与 audit failure rollback 的原有约束不得因 runtime 拆分而弱化。不得复制审计实现或更名既有 operationKey。

## 5. G3 自动化门禁与 G4 验收条件

以下门禁是本 ADR 的强制准入条件。静态 migration-authority / app DB import checker、正负 fixtures 与 100% 策略覆盖率门禁已实现，并在提交 b4f3106252fdce1eaa1c3f8f841a6ee3244f29bd 的 PR Shared CI Run 52897460168 全部通过；pool/transaction lifecycle、app transaction injection、逐用例 rollback 与跨域 provisioning 的真实运行时验收仍为 G4 PENDING。静态门禁通过不授权提前迁移 runtime/source。

| Gate | 正向断言 | 负向断言 / 必须拒绝 |
|---|---|---|
| App runtime ownership | SSO runtime 只绑定 SSO schema；Calendar runtime 只绑定 Calendar schema | app runtime 导入根 aggregate DB client/schema 或另一 app 私有 client/schema |
| Package/import boundary | 仍为五个 workspace；应用通过批准的 contracts/SDK 边界通信 | 第六 shared DB package、app-to-app dependency、跨 app 相对路径或 root private-runtime bypass |
| Migration authority | 单一 root Drizzle Kit config、单一 output directory/journal/command；schema discovery 覆盖两个 app-owned schema trees | app-local Drizzle Kit config、第二 migration directory/history、重复 migrator/独立 app migration command |
| SQL ownership | 每条 app query/raw SQL 归属清晰，表访问限于本域或显式批准的 orchestration | 未归属表访问、跨域 raw SQL、宽泛聚合 schema 导入或靠 search_path 隐式扩大访问 |
| Transaction / pool | transaction injection、pool budget、close lifecycle 与 rollback 测试通过 | 事务中跨 app 私有 schema 写入、连接泄漏、并发测试污染、测试用例未 rollback |
| Cross-domain bootstrap | registration/seed orchestration 的成功、失败、重试、幂等与审计后置条件均有实际 DB/HTTP 断言 | 部分成功被误报成功、重复 provisioning、失败留下不一致状态、审计失败被吞掉 |
| Migration lifecycle | 从空研发/测试数据库应用唯一 baseline 与后续 Drizzle migrations；重复 deploy 幂等 | 依赖历史 Prisma migrations、并行 migration history、迁移后 schema 漂移 |

G4 实施验收还必须保留现有 131 个 SSO 资产的完整消费者/测试边界、28 个页面/API 模块与 2 个基础设施调用点的 session resolver 兼容性、39/39 HTTP methods 与 44 audit-failure branches 的既有接受基线。Calendar ApplicationSession、role mapping、logout 与 Back-Channel Logout adapter 未通过实际 HTTP + PostgreSQL 验收前，不得删除旧 resolver。

## 6. 明确非目标

- 不在 Stage 1 G4 创建独立物理 PostgreSQL 数据库或独立生产 credentials。
- 不创建第六 workspace/package，不创建共享数据库 runtime package。
- 不保留根级聚合 Drizzle runtime 作为两个 app 的隐式业务访问入口。
- 不创建第二套 Drizzle Kit config、migration output、journal 或部署 migrator。
- 不提前实现 OIDC 参数、session/token/cookie 新协议、PDP/PEP runtime 或跨库授权 Fence。
- 不把本 ADR 的批准等同于 schema/client/source/migration 已经迁移或 CI 已验证。

## 7. 当前状态与后续顺序

- G0：方案 B 与本 ADR §8 同步、可恢复 provisioning saga 均已获用户明确批准，COMPLETE。
- G1：RegistrationIntent 敏感字段最小化与擦除、24 小时公开重试窗口、pending recovery 保留与终态处置、凭据重试校验、Calendar close fence、reconciliation trusted-operator 权限/独立审计与运行手册已在本 ADR §8.6、G4 blueprint §130.7、maintenance inventory 中冻结，DOCUMENTED / COMPLETE；advisory-lock、独立连接竞争与 lease/fencing 的运行时实现及验证归 G4。
- G2：SSO identity writer/consumer inventory 与邮箱仲裁合同已完成并冻结（ADR-037 §8.7、Blueprint §130.8），DOCUMENTED / COMPLETE。
- G3：registration saga 正/负向合同门禁、100% 策略覆盖率及 Shared CI 集成已在精确 HEAD ``6d46f42332ec97f46be0182ef0ec25725c626ffe` 的 PR Shared CI Run 52927289926 全部通过；本次连接预算条款已纳入 G3 policy contract，待本提交 CI 再验收。
- G4：GOV-ARCH-010 保持唯一 ACTIVE。方案 B、saga G0 与 pool allocation（SSO 3 / Calendar 2 / same-process aggregate 5）均已批准；pool/transaction/test rollback 的真实运行时准入仍 PENDING。不得在该准入通过前创建 saga schema、修改 route/seed-admin 或启动 SSO runtime/source migration；不得并行启动 Calendar ownership migration。



## 8. 跨域账户注册与 Calendar provisioning 合同（G0 已批准）

### 8.1 源码证据与现有外部行为

- app/api/auth/register/route.ts 先执行 IP rate limit、limited JSON parsing、Zod validation、email rate limit 与密码 KDF；已存在邮箱与新账号均返回相同的通用 HTTP 200 body。新账号成功时不签发 session/cookie。
- lib/security/account-registration.ts 当前在一个 Drizzle transaction 中写入 SSO User（含 passwordHash、nickname 与旧 Calendar USER role）、Calendar CalendarSettings，以及 AuthAuditEvent(USER_REGISTERED, SUCCESS)。审计 metadata 保留 operationKey calendar.auth.register.post。
- 现有 actual HTTP integration test 验证 422、200、通用重复响应、无 cookie/session、USER 默认角色、USER_REGISTERED 单次持久化；注入 USER_REGISTERED audit failure 时要求 HTTP 500 且 User 行不存在。另有 PostgreSQL rollback integration test 验证 User、CalendarSettings、AuthAuditEvent 同一事务。
- scripts/seed-admin.ts 当前在同一事务 upsert SSO User、写入 Calendar ADMIN role 并确保 CalendarSettings；该脚本无独立的审计 event。
- CalendarSettings.userId 有唯一索引；当前 User.role 使用 UserRole(USER, ADMIN)，但该 role 是 Calendar application role，不应继续留在 SSO identity ownership。现有 root audit catalog 为 calendar-api scope，calendar.auth.register.post 是已存在的 39 个 operation entries 之一；不得更名或删除该 operationKey。

### 8.2 已批准方案：同步、可恢复的跨域 provisioning saga

为遵守 ADR-037 的 app-scoped runtime ownership，同时避免把注册改成“先返回成功、以后异步补齐”的最终一致模式，采用同步完成后才成功响应、失败后可重试恢复的编排合同：

1. **SSO Begin / reserve：** SSO-owned transaction 创建持久化 RegistrationIntent，至少绑定稳定 subjectId、规范化 email、password hash、nickname 和状态/时间元数据。此时不创建可登录的 SSO User，不写 USER_REGISTERED 成功审计。不得保存明文密码。
2. **Calendar ensure provisioning：** orchestration 在任何数据库事务之外调用 Calendar public command。Calendar-owned transaction 幂等创建默认 USER role binding、默认 CalendarSettings 与可核验的 provisioning receipt。该事务失败时，以上 Calendar 写入整体 rollback；重复调用不得重置用户已修改的设置。
3. **SSO finalize：** Calendar command 成功返回后，orchestration 调用 SSO public command。SSO-owned transaction 创建正式 SSO User（不含 Calendar role），写入既有 USER_REGISTERED / SUCCESS 审计事件并消费/完成 RegistrationIntent。User 与该成功审计仍必须同一事务提交。
4. **HTTP response：** 只有 Calendar provisioning 与 SSO finalize 均成功后，POST /api/auth/register 才返回现有通用 HTTP 200 body；不新增 Cookie/session。既有 413/400/422、rate-limit、重复邮箱通用响应和基础设施失败 HTTP 500 body 均保持。
5. **Retry / recovery：** 相同 email 的未完成 intent 保留同一 subjectId。相同凭据的重试复用 intent，重复执行 Calendar ensure（receipt 使其幂等）后继续 SSO finalize。不同凭据不得覆盖 pending intent；为防邮箱枚举，外部响应仍采用既有通用响应且不执行 provisioning。增加受控 root maintenance reconciliation command，按公开 SSO/Calendar commands 恢复 pending intents；不跨 app 读取对方数据库。
6. **Audit failure：** 若 SSO finalize 的 USER_REGISTERED audit insert 失败，SSO transaction 必须 rollback，正式 User 与成功审计均不存在，RegistrationIntent 保留；此前已提交的 Calendar settings/role/receipt 作为不可访问的待完成 provisioning 数据保留，并通过相同 subjectId 重试，不做跨 app 私有删除或补偿性 SQL。HTTP 返回既有 500。重试成功后只存在一个 User、一个 USER_REGISTERED event 和一套 Calendar provisioning。
7. **Concurrency / email uniqueness：** pending intent 与正式 User 的 email uniqueness 必须由同一个 SSO-owned reservation/serialization contract 保护；registration 与 seed/admin identity writers 共用该原语，防止跨表、并发请求或管理员种子产生双重身份。具体数据库约束/锁实现由 G2 源码 writer inventory 后冻结。
8. **No false success / no cross-domain transaction：** 两个 app commands 顺序调用，均在各自 runtime 与事务内写入本域表；orchestration 不持有跨 app Drizzle transaction，不导入另一 app 私有 client/schema/service，不在数据库事务中执行 HTTP/外部 I/O。不采用无确认的异步最终一致，不删除 SSO profile，也不以跨 app compensation 破坏永久 profile 规则。

### 8.3 管理员种子合同

- scripts/seed-admin.ts 转为 root orchestration：先调用 SSO-owned identity upsert，再调用 Calendar-owned ensureAdminProvisioning（ADMIN role binding + CalendarSettings），两者各自事务、顺序执行、幂等重跑。
- Calendar admin provisioning 失败时脚本必须非零退出，不得打印成功；SSO identity 可以保留，但缺少 Calendar ADMIN binding 时 Calendar 授权必须 fail closed。重新运行同一命令完成缺失步骤，不允许 SSO 写入 Calendar role。
- 不新增或改写该脚本既有的 audit event（当前无独立 event）；不得将 ADMIN 变成 SSO platform role。

### 8.4 迁移前必须冻结的 G1/G2/G3 与验收

- G1：已冻结 RegistrationIntent 数据最小化/擦除、24 小时公开重试窗口、RECOVERY_REQUIRED 保留、终态回收、重试凭据验证、Calendar reservation close fence、reconciliation 权限/独立审计与操作手册（§8.6）。
- G2：完整枚举所有 SSO User identity writers、邮箱规范化/唯一性/并发路径、seed-admin 与 registration 竞争、所有 login/OPAQUE/session consumers；确认 pending intent 不会被任何认证入口当成正式 User。
- G3/G4 tests：成功路径、已有邮箱重复路径、pending 同凭据重试、pending 不同凭据拒绝且不泄露、并发重复注册、Calendar 写入中途失败 rollback、Calendar commit 后 SSO finalize 失败、USER_REGISTERED audit failure rollback、进程在每个跨域步骤崩溃后的 reconciliation、seed-admin 部分成功与重跑。每个 case 都断言 HTTP status/body/cookie、SSO User/Intent/Audit、Calendar role/settings/receipt 的真实 PostgreSQL postconditions；测试按各 app transaction-bound client 逐用例 rollback，跨连接/HTTP 测试明确登记例外。
- 保留 calendar.auth.register.post、USER_REGISTERED、既有 rate-limit scopes/limits、通用 response body、无 session/cookie 语义；Catalog 只调整 ownership/evidence，不更名既有 key。
- 用户已明确批准本节同步、可恢复 saga，G0 COMPLETE；G1 安全/生命周期合同现已冻结。批准不等于实现授权；在 G2 writer/consumer inventory、G3 saga 自动化门禁及 pool/transaction/test rollback 准入全部完成并通过精确 CI 前，不得创建 RegistrationIntent、Calendar receipt/role schema，不得修改注册路由、改变事务语义或移动任何业务源码。

### 8.5 G0 决策批准记录

- 用户于 2026-12-31 明确批准 §8.2–§8.4 的“同步、可恢复 saga”方案，作为 ADR-037 方案 B 下注册与 Calendar provisioning 的唯一批准方向。用户请求仍等待两个域均完成后才返回成功；失败不产生可登录但未 provision 的 SSO User；跨域部分提交通过稳定 subjectId、持久 RegistrationIntent、幂等 Calendar receipt 与受控 reconciliation 恢复。
- 数据库层严格 all-or-nothing 仍不是本决策的一部分。若未来要求该语义，必须另行修订 ADR-037 并明确批准受限 transaction coordinator / shared connection exception；不得在当前方案 B 下暗中实现。无确认的异步最终一致方案仍不允许。
- G0 已完成；G1/G2/G3 是实施前置，未完成前不创建 intent/receipt/role schema、不改 route/事务、不移动业务源码。


### 8.6 G1 安全、生命周期与运维合同（已冻结）

本节是 G1 的强制实现输入。其目的不是让 pending intent 成为第二套身份源，而是把它限定为 SSO 内部、不可认证、可恢复的临时预留记录。

#### 8.6.1 数据最小化与敏感字段保护

- RegistrationIntent 仅允许包含：不可变 intentId、稳定 subjectId、规范化 email、现有密码 KDF 生成的 passwordHash、完成正式身份创建所需的 nickname、状态、createdAt、publicRetryUntil、lastAttemptAt、attemptCount、correlationId，以及并发恢复所需的 lease/fencing metadata。不得复制完整 HTTP body、IP、User-Agent、密码明文、session/cookie、token、OPAQUE message/record、MFA 或 recovery material。
- email 规范化沿用当前 registerSchema 的 trim + lowercase 规则；不得在 intent writer 内另建一套规范化语义。唯一性与 User.email 由同一 SSO-owned reservation/serialization contract 保护，具体 DB constraint/lock/所有 writer 集合在 G2 冻结。
- passwordHash 必须由现有生产密码 KDF 产生，使用现有 verifier 对用户重试密码做验证；禁止直接比较 salted hash 字符串。不得降低 KDF 成本或为 intent 建立独立密码算法/参数。
- passwordHash 只允许 SSO runtime 在 reserve/retry/finalize/reconciliation 路径读取；不得返回 Calendar command、普通查询/API、日志、trace、错误报告或审计 metadata。nickname/email 也不得进入普通日志或审计 metadata。所有读取/写入均由 SSO owner command 控制。
- Calendar command 只接收稳定 subjectId、受控 role intent（USER 或 ADMIN）、correlation/idempotency reference 与最小必要 command metadata；不得接收 email、passwordHash、nickname 或任何认证凭据。
- SSO finalize 成功时，在同一 SSO transaction 中创建正式 User、写入 USER_REGISTERED / SUCCESS、将 intent 转为 COMPLETED，并清除 intent 中 passwordHash、email、nickname 等可复制个人/凭据字段；只保留最小 tombstone（intentId、subjectId、terminal state、terminal timestamp、correlationId）。正式 User 成为 email/profile 的唯一持有者。
- terminal tombstone 最长保留 30 天后可由受控清理删除；该清理不触及永久保留的 AuthAuditEvent、正式 User、Calendar provisioning receipt 或 profile。审计账本仍遵循永久保留规则。

#### 8.6.2 状态机、重试窗口与终态处置

状态只允许单向推进：

PENDING → RECOVERY_REQUIRED → COMPLETED
或
PENDING / RECOVERY_REQUIRED → ABANDONED

- intent 创建时设 publicRetryUntil = createdAt + 24 hours。该 24 小时是用户公开凭据重试窗口，不是自动删除或释放 email reservation 的 TTL。
- 24 小时内，相同规范化 email + 正确原始密码验证通过，才可复用原 intent/subjectId 并继续 saga；不同密码、无法验证或 intent 已进入恢复专用状态时，不得覆盖 hash、nickname、subjectId，不得触发 Calendar provisioning，外部仍返回既有通用 HTTP 200 body，避免邮箱枚举。
- 对已存在正式 User 的重复注册继续保持既有通用 HTTP 200；既有 IP/email rate-limit scopes、limits 与 request-body bounds 不变。重试不得清空或绕过限流桶。
- 公开重试窗口到期仍未完成的 intent 转为 RECOVERY_REQUIRED，保持 email reservation，不自动删除、不自动释放、不允许客户端提交新凭据覆盖。reconciliation 只能在受控运维身份下继续。
- 若 Calendar 已成功 provision 但 SSO finalize/audit 失败，intent 必须保持 RECOVERY_REQUIRED；使用相同 subjectId、Calendar receipt 与幂等 key 完成 SSO finalize。不得删除 Calendar role/settings/receipt，不得创建第二个 subject。
- 对确认放弃的 intent，必须先调用 Calendar owner 的 closeProvisioningReservation(subjectId) 命令。该命令与 ensureProvisioning 必须在 Calendar 域内对同一 subjectId 串行化：若已 provision 则返回已 provision 状态并禁止 abandon；若尚未 provision 则写入不可逆 ABANDONED receipt/fence，阻止迟到或重放的 ensure 命令。只有收到 Calendar ABANDONED 确认后，SSO 才能在自己的事务中把 intent 标记 ABANDONED、擦除 email/passwordHash/nickname 并释放 SSO reservation。
- COMPLETED 与 ABANDONED 均为终态；不得复活、反向迁移或复用其 subjectId。ABANDONED 只释放 email reservation，之后新的注册可分配全新 subjectId。不得以定时清理代替上述状态检查与 fence。

#### 8.6.3 凭据重试与并发安全

- 重试必须先由 SSO owner 锁定/claim intent，再用现有 password verifier 校验提交密码；验证前不得调用 Calendar。验证失败不改变 intent，不更新 attempt state 中可被外部观察的差异，不触发 provisioning。
- 同一 intent 的并发 retry/reconciliation 使用 SSO-owned compare-and-swap/lease + monotonic fencing token；Calendar ensure/close 以 subjectId 为唯一幂等边界，并以 Calendar 域内唯一 receipt/锁保证 ensure 与 close 不可能双成功。
- 并发同 email 的新注册、pending retry、seed-admin identity upsert 必须由同一个 SSO-owned email reservation primitive 串行化；G2 必须先枚举所有 writers，冻结具体数据库约束与锁顺序，禁止先实现再补 writer。
- Calendar ensureProvisioning 必须 create-if-absent：仅创建默认 USER role binding、CalendarSettings 与 receipt；若 settings 已存在，绝不重置用户设置；重复调用返回同一 receipt/稳定结果。ADMIN provisioning 使用独立 ensureAdminProvisioning，不得通过提升/复用 USER intent 造成权限升级。
- Calendar receipt 对 subjectId 唯一，包含状态、provisioning version、创建时间和可验证 correlation/idempotency reference；不包含 SSO email/passwordHash/nickname。USER 与 ADMIN receipt/role intent 必须显式区分。

#### 8.6.4 Reconciliation 权限、审计与执行边界

- reconciliation 是受控 root maintenance orchestration，不是公开 HTTP endpoint、Server Action 或普通 SSO/Calendar app API。只能调用 SSO/Calendar public owner commands；不得跨 app 直接查询对方 schema/client、共享事务或执行补偿性 SQL。
- 执行身份必须来自可信 SSH principal 或 CI workload identity；不得接受任意 CLI actor 字符串作为操作者身份。每次执行必须具备稳定 runId、change/approval reference、目标环境、开始/终止时间与终态结果。
- 默认 dry-run；实际执行必须显式 apply、指定目标或受限 batch limit，并采用幂等、可重入步骤。每个 subject 的 claim、Calendar ensure/close、SSO finalize/abandon 都要有独立结果；中断 run 保持 visibly incomplete，后续必须先核验并接续原 run/correlation，而不是静默重开。
- reconciliation 必须 fail closed：operator identity、approval/change reference、target environment、SSO/Calendar owner command、receipt 状态或审计 sink 任一无法确认时停止；不得跳过失败项后报告整体 success。
- 所有生产能力 reconciliation 命令必须在实现时加入 config/audit-operation-catalog.json maintenanceScripts，使用稳定 operationKey maintenance.registration.reconcile，并写入独立 append-only control-plane audit sink 的 start/terminal records；目标数据库可用时另写 SSO/Calendar 域内状态审计。控制面审计 sink 不可用时禁止 apply。
- SSO 域审计事件至少定义 REGISTRATION_INTENT_RESERVED、REGISTRATION_PROVISIONING_RECOVERY_REQUIRED、REGISTRATION_INTENT_ABANDONED；成功完成仍只写既有 USER_REGISTERED。状态变更与对应事件必须同一 SSO transaction。Calendar provisioning/close 由 Calendar owner 写本域事件/receipt，并与本域状态变更同一事务。
- 审计 metadata 仅允许稳定 intentId、subjectId、correlationId、受控 step/reasonCode、attempt count 与 outcome；禁止 email、nickname、passwordHash、密码、token、cookie、OPAQUE payload、原始异常或请求 body。新增 event/operation 定义必须在实现前更新既有 catalog/schema/coverage，不得在本次文档冻结中伪称已实现。
- 操作手册必须覆盖 dry-run、显式 apply、目标环境校验、可信身份/approval、单 subject 与 batch 操作、部分成功、进程中断、audit sink 不可用、Calendar receipt 为 PROVISIONED/ABANDONED/NOT_FOUND、重试/重复运行、人工升级路径及禁止的直接 SQL 操作。

#### 8.6.5 G1 验收条件与未决依赖

- 文档验收：本节、Blueprint §130.7 与 maintenance-operation-inventory 的 planned reconciliation contract 一致；G1 不创建新 script/package/schema/migration，也不修改 API/audit runtime。
- G2 前置：枚举全部 User writers、email normalization/uniqueness、seed-admin 与 registration 的并发写路径、login/OPAQUE/session consumers；确认任何认证入口只读取正式 User，永不把 RegistrationIntent 当成可登录主体。
- G2 冻结 SSO reservation 的具体唯一性/锁顺序、lease/fencing 字段和恢复扫描查询；必须证明 reserve、finalize、seed-admin、abandon 的并发不会产生重复 email/subjectId 或死锁。
- G3 正负向门禁至少覆盖状态机非法跃迁、24h 窗口边界、正确/错误密码重试、错误凭据不调用 Calendar、敏感字段日志/审计拒绝、Calendar ensure/close 竞争、重复 receipt、terminal tombstone 清理边界、可信 operator/approval 缺失、dry-run 默认、apply fail-closed、审计 sink 故障与中断 run 恢复；100% line/branch/function coverage。
- G1 COMPLETE 仅表示安全/生命周期合同已冻结，不代表代码/数据库/审计操作目录已实现。G2/G3 与 pool/transaction/test rollback 准入通过精确 CI 前，仍禁止创建 schema/migration、改注册/seed-admin 代码或移动源码。


### 8.7 G2 身份写入者、邮箱仲裁与认证消费者盘点（源码证据冻结）

#### 8.7.1 生产身份/凭据写入者清单

| 写入路径 | 实际写入范围 | 身份/邮箱语义 | G4 迁移约束 |
|---|---|---|---|
| `POST /api/auth/register` → `lib/security/account-registration.ts` | 新建 `User`、CalendarSettings、USER_REGISTERED/SUCCESS | Zod email `trim().toLowerCase()`；先查 User.email，再事务插入；并发唯一冲突 23505 转通用 HTTP 200 | 改为 SSO reserve/finalize public commands；不得把 Calendar 表放入 SSO transaction；保留通用响应与成功审计原子性 |
| `scripts/seed-admin.ts` | User email upsert、密码哈希覆盖、role=ADMIN；Calendar ADMIN/CalendarSettings | 使用同一 registerSchema；冲突时覆盖密码并提升角色；无独立审计 event | 根级 orchestration；SSO identity upsert 必须使用邮箱仲裁原语并拒绝抢占 active intent；Calendar ADMIN provisioning 由 Calendar owner command 执行；运维审计另行实现 |
| `scripts/seed-opaque-test-account.ts` | 新建 User + UserCredential | 仅隔离测试库；要求 DATABASE_ENVIRONMENT=test、DATABASE_URL 与 AUTH_PERSISTENCE_TEST_DATABASE_URL 完全相同、本机 calendar_auth_test；邮箱规范化；拒绝覆盖已存在用户 | 明确标记 test-only fixture；未来迁移后只能通过测试专用 owner fixture API，不得成为生产 writer |
| 密码修改/重置服务 | 更新 User.passwordHash、创建/递增 UserCredential、撤销会话与写审计 | 不创建身份、不修改 email；User 行是凭据变更串行化点 | 留在 SSO credential owner；保持 User → UserCredential → dependent auth state 锁序与 credentialVersion 语义 |
| OPAQUE recovery completion | 更新 UserCredential OPAQUE record/version，撤销旧恢复/会话状态 | 不创建 User、不修改 email | 留在 SSO credential owner；不得把 RegistrationIntent 当成恢复主体 |

账户 profile/avatar 服务只更新 User 的 nickname/avatar 字段，不创建身份、不修改 email；设备、Session、恢复码和审计 fixture 中的 User 插入属于测试夹具或既有 User 子资源，不构成额外生产身份注册入口。当前源码树未发现其他生产 User identity create/email mutation writer；本结论限定于本次审查的 HEAD 与当前仓库源码，不外推到未接入的未来 app。

#### 8.7.2 邮箱规范化、唯一性与并发证据

- 规范化基线：所有外部 email 输入必须复用一个 SSO-owned canonical normalizer，语义与当前 Zod `trim().toLowerCase()` 完全一致；最大长度 254；登录、注册、找回密码、OPAQUE login/recovery 与 admin seed 不得各自漂移。最终 schema 由 drizzle-zod 派生；本 G2 文档不创建代码。
- 当前数据库只有 `User.email` 唯一索引 `User_email_key`。未来 `RegistrationIntent.normalizedEmail` 的 active-state partial unique index 只能约束 intent 表自身，PostgreSQL 不提供跨两张表的普通唯一约束；因此仅添加 intent unique index 不足以保护 User 与 intent 之间的 email 唯一性。
- 冻结的跨表仲裁协议：所有生产 SSO identity writers（注册 reserve/finalize、seed-admin identity upsert，以及未来任何 email create/change writer）必须先在同一 SSO transaction 内获取基于 canonical email 的 PostgreSQL transaction-scoped advisory lock；推荐固定 namespace seed + `hashtextextended(normalizedEmail, seed)` 映射到 bigint，再调用 `pg_advisory_xact_lock`。Hash collision 只会造成额外串行，不影响正确性。User.email unique index 与 RegistrationIntent active-email unique index / subjectId unique constraint 作为各自表内最后防线。任何 writer 绕过共享仲裁入口都视为 G3 门禁失败。
- 锁顺序冻结为：**email advisory xact lock → RegistrationIntent row（若存在）→ User row → UserCredential row → 依赖认证状态（reset token / OPAQUE challenge / device / session 等，按各自既有稳定顺序）**。现有密码变更与 Session issuance 从 User 开始且不反向申请 email lock；不得新增 User-row-held → email-lock 的反向路径。
- reserve：KDF 在事务外完成；事务取得 email lock 后检查正式 User 与 active intent，再创建/复用 intent。retry 的密码 verifier 在事务外执行；事务内必须重新锁定 intent 并确认被验证的 passwordHash/intent version 未变化。错误或不同凭据不得改写 intent、不得调用 Calendar。
- finalize：先取得 email lock，再锁 intent 并验证状态/lease fence，随后创建 User 与 USER_REGISTERED audit，并在同一 SSO transaction 中完成 intent、擦除 email/passwordHash/nickname；User.email 唯一索引仍保留。不得在 Calendar transaction 内写 User。
- seed-admin：先取得同一 email lock，再检查并锁定 active intent；存在 active intent 时必须 fail closed，不得覆盖/接管其密码或 subjectId。无 active intent 时执行 SSO-owned identity upsert；Calendar ADMIN binding/settings 由独立 Calendar owner command 处理。哈希计算和所有网络/Calendar 调用必须在数据库事务外。
- abandon：SSO email reservation 只能在 Calendar owner 的 close fence 明确确认 ABANDONED 后释放。Calendar ensure 与 close 在 Calendar 域串行化；任何未知/超时结果均保留 SSO reservation 并进入恢复，不得猜测成功或直接删 intent。

#### 8.7.3 Lease、fencing 与恢复扫描

- RegistrationIntent 的并发恢复字段冻结为：`leaseEpoch`（单调递增整数）、`leaseToken`（随机 UUID，非 operator identity）、`leaseExpiresAt`、`nextAttemptAt`、`lastAttemptAt`、`attemptCount`、`publicRetryUntil`、`correlationId`。时间判断统一使用 PostgreSQL `clock_timestamp()`。
- claim 使用条件 UPDATE / compare-and-swap：仅允许未完成状态且 lease 未持有或已过期的 intent；原子递增 leaseEpoch、写入新 leaseToken 与 leaseExpiresAt。每次 finalize/recovery/terminal state update 都必须同时匹配 intentId、当前 status、leaseEpoch 与 leaseToken；过期 worker 不得提交状态。
- 恢复扫描先以只读、有限批量查询候选 intentId/email（按 nextAttemptAt、createdAt、intentId 稳定排序），再逐条获取 email advisory lock、锁定 intent row、重新验证状态/lease 并 claim；禁止先 `FOR UPDATE SKIP LOCKED` 锁 intent 再获取 email advisory lock，以免违反全局锁序。
- 公开重试窗口到期后由数据库时间判定转入 RECOVERY_REQUIRED；不得自动释放 email reservation。reconciliation 默认 dry-run；apply 仍需 trusted operator、approval/change reference、独立 append-only audit sink 与 bounded target。
- G2 已冻结锁协议与字段语义；具体 SQL/Drizzle schema、约束、索引、claim helper、扫描脚本和运行时代码属于后续 G3/G4，不在本工作包实现。

#### 8.7.4 正式认证主体与消费者清单

| 消费者 | 当前证据 | 目标边界 |
|---|---|---|
| Legacy login | `app/api/auth/login/route.ts` 按 User.email 查 User + UserCredential；仅 LEGACY_SCRYPT 可用 retained passwordHash | 只查正式 User；不得查 RegistrationIntent |
| OPAQUE login start/finish | 两个 OPAQUE login routes 按 User.email 查 UserCredential；真实凭据状态绑定 User ID / credentialVersion | 只查正式 User；dummy 路径不得创建正式状态或 Session |
| Session resolution | `lib/session.ts` 通过 AuthSession.tokenHash → User inner join，并校验 expiresAt / revokedAt / credentialVersion | Session 的主体仍是 User；RegistrationIntent 不可签发 cookie/session |
| Session issuance | legacy / OPAQUE persistence 锁 User、复核 credentialVersion，同事务写 AuthSession + LOGIN_SUCCESS；HTTP cookie 在提交后设置 | 仅在 SSO User finalization 后允许；保持 cookie 与 Session 原语不变 |
| Password reset/change | User email lookup / User row lock；只允许 LEGACY_SCRYPT 修改；递增 credentialVersion、撤销旧 Session | 只作用于正式 User |
| OPAQUE enrollment/recovery | User + UserCredential + recovery/challenge rows；恢复完成更新凭据版本并撤销相关旧状态 | 只作用于正式 User；RegistrationIntent 不是恢复账户 |
| Calendar protected API / account/device surfaces | 通过当前 User/session context 获取 subjectId、email、nickname 与 Calendar role；设备/审计绑定现有 session/device | app 迁移后经批准的 OIDC ApplicationSession/SDK 边界消费身份；不得跨 app 读取 SSO 私有 DB |

认证主体不变量：**只有正式 SSO User 是可登录身份与 Session subject。RegistrationIntent、Calendar provisioning receipt、Calendar role binding 均不是认证主体。** 不允许任何 login、OPAQUE、password reset、session、device、recovery 或 protected API resolver 将 intentId/subjectId reservation 当作 User principal。

#### 8.7.5 G2 验收与 G3/G4 责任边界

- G2 源码盘点与合同设计已完成：覆盖生产 User identity create/email writers、凭据变更者、test-only fixture，以及 legacy/OPAQUE login、Session、reset/recovery 与受保护资源消费者。
- G3 只负责可在 schema/runtime 实施前验证的策略合同：canonical normalizer 单一所有权、所有 identity writer 统一 advisory-lock 仲裁、固定锁顺序、lease/fencing 与恢复扫描顺序、正式 User principal 隔离、seed-admin 不得抢占 active intent、Calendar 未知结果保留 reservation、reconciliation trusted operator/dry-run/独立审计/fail-closed。
- G3 必须通过自动化合同完整性测试与正/负向 fixtures，并纳入现有 Shared CI；该测试只证明权威合同未漂移，不声称 PostgreSQL 并发或运行时状态机已实现。
- G4 运行时验收负责：真实 schema/index/constraint、advisory lock SQL、独立 PostgreSQL connections 的注册/seed-admin 竞争、lease CAS/stale worker fencing、Calendar ensure/close 竞态、未知 receipt 恢复、审计失败回滚、所有认证消费者 User-only、HTTP/cookie/session 与 DB postconditions。
- G4 普通 DB tests 必须默认 transaction rollback；只有需要观察真实 commit 或跨连接竞争的测试才允许显式 commit，并须隔离目标与清理策略。Pool/transaction lifecycle、连接预算与 test rollback runtime admission 同样是 G4 前置。
- G2/G3 文档及静态合同门禁通过，不等于 runtime 已实现。G3 与 pool/transaction/test rollback 准入通过精确 CI 前，禁止创建 RegistrationIntent/Calendar receipt schema 或修改生产 writer/consumer。

- 本节清单覆盖当前生产 User identity create/email writer、密码/OPAQUE credential mutation、test-only User fixture，以及 legacy/OPAQUE login、Session、reset/recovery 与受保护资源消费者。
- G3 必须为 canonical email normalizer、advisory-lock key derivation、reserve/finalize/seed-admin/abandon lock order、lease CAS/fencing、恢复扫描和 active email/subject uniqueness 建立正负向 PostgreSQL tests；并发测试必须使用真实独立连接，不得用单连接事务伪造并发。
- 必须验证注册与 seed-admin 同 email 竞争只有一个合法终态；两个不同 email 不互相阻塞（除 hash collision 可允许偶发额外串行）；intent retry 不创建新 subjectId；错误凭据不触发 Calendar；stale lease 无法 finalize；Calendar ensure/close 只能一个终态胜出；未知 receipt 保留 reservation。
- 必须验证全部认证消费者仅接受 User principal，且 intent 状态变化不会创建 Session/cookie、不会被登录查询命中。
- G2 文档冻结不等于 runtime 实现。G3 saga policy tests、pool/transaction/test rollback admission 和精确 PR Shared CI 通过前，禁止创建 RegistrationIntent/Calendar receipt schema 或修改生产 writer/consumer。


## 9. 2026-12-31 — app-scoped Drizzle connection budget（G0 已批准）

用户已明确批准以下连接预算，作为 ADR-037 §4.2 的具体化配置：

- **SSO pool：** `max = 3`。
- **Calendar pool：** `max = 2`。
- **两个 app runtime 在同一 Node.js 进程共存时的合计上限：** `3 + 2 = 5`；不得为两个 pool 各自配置 `max = 5`，不得因 runtime 拆分将原有进程级连接预算翻倍。
- 每个 pool 必须由其 app owner 显式创建、持有、关闭；两个 pool 生命周期独立，均连接 Stage 1 G4 过渡期的同一物理 PostgreSQL。不得重新引入根级共享业务 pool，也不得通过懒加载/重试路径额外创建未计入预算的 pool。
- 只有 SSO runtime 的进程，其 pool 上限为 3；只有 Calendar runtime 的进程，其 pool 上限为 2；当两者同进程运行时，进程内两个 pool 总上限为 5。该预算是每个 Node.js 进程的上限，不是跨副本/集群的数据库全局上限；部署副本总连接数仍须按实际进程数乘以各进程所承载的 pool 上限计算，并在 Stage 10 部署验收中核算。
- 配置必须拒绝非整数、负数、超出各自批准上限或导致同进程 aggregate budget 超过 5 的值；不得静默回退到旧根级 pool 或默认扩大容量。
- 本决策只冻结 pool capacity / lifecycle admission，不代表两个 app runtime、事务注入或 rollback harness 已实现。G4 仍须以真实 PostgreSQL tests 验证 pool 创建数量、上限、错误关闭/释放、transaction-bound client injection、逐用例 rollback 与显式 commit 例外。

本决策不改变 ADR-037 方案 B、单一根级 Drizzle Kit migration authority、同一过渡物理 PostgreSQL、五包边界或 Stage 6/7 物理数据库分离顺序。


### 9.1 G1 runtime lifecycle, transaction injection and rollback harness contract (2026-12-31)

This subsection freezes the implementation contract for the approved §9 pool allocation. It does not create app runtime code or authorize production activation.

**Pool ownership and configuration**

1. Each app owns exactly one PostgreSQL `Pool` per Node.js process: SSO `max=3`; Calendar `max=2`. Both point to the existing transition-period `DATABASE_URL`. The same-process maximum is therefore 5, not 5 per app.
2. The approved max values are constants owned by each app runtime. They are not independently configurable through `DATABASE_POOL_MAX`, app-local environment overrides, per-request options, retry paths or test defaults. Invalid/missing database configuration fails closed; production code must never silently fall back to a root client or a sentinel database.
3. Pool construction is app-owned and process-singleton. Concurrent first access must share one initialization; repeated imports/HMR must not create another pool. Runtime configuration (database URL, max, application name) is immutable for the lifetime of that instance.
4. Each owner exposes an explicit idempotent asynchronous close operation that awaits `pool.end()`. Closing prevents new work through that instance; no hidden replacement pool or automatic pool recreation is allowed. A later explicit test/runtime instance is a new lifecycle and must be independently owned and closed.
5. Pool errors are observed and logged without connection strings, credentials or query parameters. An error is not permission to construct a replacement pool. Process shutdown must invoke each loaded app runtime's close operation once and await completion.
6. No root shared business pool may coexist with the two production app pools. Until all legacy root consumers have migrated and the Legacy Calendar Role Compatibility activation gate passes, app runtimes may be exercised only in isolated CI/test contexts; they must not be activated for production business traffic. This avoids a third pool and preserves the approved compatibility exception.
7. Stage 1 G4 uses the existing shared database role/credentials and physical PostgreSQL instance. Separate grants/credentials and physical isolation are not implied by two Drizzle clients and remain Stage 6/7 work.

**Transaction ownership and injection**

1. Each app exposes a typed transaction entrypoint derived from its own Drizzle database type. Every database service must accept its owner transaction client explicitly when called inside a larger business transaction.
2. A supplied transaction client is authoritative: nested services must use it for every query and must not fall back to the app singleton, root aggregate client or a newly opened connection.
3. Only the owning app runtime may begin/commit/rollback its transaction. Cross-domain registration and seed flows call the public owner commands sequentially under the already approved recoverable saga; they do not share a Drizzle transaction or connection.
4. Calendar's approved `AuthAuditEvent` direct-append exception uses the caller's Calendar transaction and a parameterized, schema-qualified INSERT. It must not obtain an SSO client or import an SSO table definition.
5. No external HTTP/SMTP/third-party network call may occur while an app transaction is open.

**Per-test rollback and explicit exceptions**

1. Ordinary PostgreSQL integration tests receive the owning app database runtime and run the entire test body inside one outer transaction. The transaction-bound client is passed through all service calls; nested Drizzle transactions are savepoints; a private sentinel forces rollback after successful assertions.
2. The rollback helper is app-neutral only at the test utility level: the caller must pass the exact SSO or Calendar runtime. It must never import a default/root `db`, select an app implicitly, or silently open another pool.
3. Rollback is awaited before the test completes. The helper rethrows every error except its own sentinel, preserves the callback result, and does not mask rollback/connection errors.
4. Explicit non-rollback tests are limited to documented cases that require separate connections or real commit visibility: concurrency/lock-wait races, cross-connection isolation, commit visibility, pool lifecycle, and actual HTTP handlers running in a separate process. Each exception must declare its reason, target isolation, and cleanup/verification strategy.
5. Tests must prove that ordinary test writes are absent after rollback, that no transaction escapes to the pool singleton, and that test cleanup leaves no checked-out clients or open pools.

**G1 source evidence and G4 acceptance**

- Current source evidence: `lib/db/client.ts` still owns the legacy root aggregate pool; `tests/helpers/with-rollback-transaction.ts` still imports that root `db`; the two app manifests are workspace-only; app-owned schema/runtime entrypoints do not yet exist. Several services already accept injected `Database | DatabaseTransaction`, but this is not a complete owner-scoped injection graph.
- The current root pool is a transitional legacy runtime, not a third pool authorized to coexist with the two app pools. No app runtime may be enabled for production until old root consumers and role/session compatibility conditions have passed their own activation gate.
- G4 tests must verify exact pool count, immutable max 3/2, aggregate max 5 when both are loaded in one process, single-flight initialization, idempotent close, no post-close use, error handling without replacement, explicit transaction injection, nested savepoints, per-test rollback, and each registered commit/concurrency/HTTP exception.
- This G1 contract is DOCUMENTED only. It does not mean either app runtime, transaction adapter, rollback helper or production activation gate is IMPLEMENTED.


## 10. 2026-12-31 — Calendar AuthAuditEvent direct-append transition exception (G0 approved)

用户于 2026-12-31 明确选择方案 B。该选择是 ADR-037 对全局审计 Outbox 架构的**有范围、有期限、有退出条件的过渡例外**，仅适用于 Stage 1 G4 的同一物理 PostgreSQL 运行期。

1. **允许范围：** 在 SSO 与 Calendar app-scoped Drizzle clients 仍连接同一物理 PostgreSQL 的 Stage 1 G4 过渡期，Calendar owner 可以继续把已登记的 Calendar 领域审计事件直接追加到现有统一 `public."AuthAuditEvent"` 账本；审计 INSERT 必须与对应 Calendar 业务状态变更处于同一个 Calendar transaction，写入失败必须回滚该业务事务。
2. **访问形式：** Calendar audit writer 只允许使用显式限定表名、参数化的 INSERT；不得导入根级聚合 schema、SSO 私有 Drizzle table/schema/client/service，不得通过 `search_path` 或未限定 raw SQL 扩大访问。该例外是一个明确登记的表级 raw-SQL capability，不把 AuthAuditEvent 伪装成 Calendar-owned schema，也不要求在两个 app schema projections 中重复定义该表。
3. **最小权限：** 继续受现有 PostgreSQL AuthAuditEvent ACL 约束；Calendar runtime 仅使用允许的 SELECT/INSERT 权限中的 INSERT 能力。禁止 UPDATE、DELETE、TRUNCATE、DDL、ownership、trigger 或任何历史事件改写。不得扩大 runtime role 权限或改变 append-only/永久保留/WORM/完整性要求。
4. **事件范围：** 只覆盖现有 Catalog 已登记的 Calendar operationKey/eventType 与严格 metadata allowlist；不允许 Calendar 写入 SSO 身份、凭据、Session、OPAQUE、设备或平台授权治理事件，不允许新增/更名 operationKey 来绕开目录治理。
5. **不改变现有语义：** Calendar 业务写入与其审计事件仍保持同事务原子性和 audit-failure rollback；不把关键审计改为无确认的异步最终一致，不改变 HTTP response、route、session/cookie、事件名称或 metadata contract。
6. **退出条件：** Stage 6/7 完成 SSO 与 Calendar 物理数据库分离时，必须移除 Calendar 对 `AuthAuditEvent` 的直接 INSERT，改为 Calendar-owned Outbox 与业务状态同事务提交，再由可信投递器调用 SSO 审计接收入口；接收端幂等、重试、告警、死信/恢复和审计完整性必须通过对应阶段的 G3/G4 与精确 CI。不得在直接写入和 Outbox 之间无审计地双写，也不得把本例外自动延长到 Stage 6/7。
7. **当前实施状态：** 本节只记录批准的目标过渡边界，不代表 app runtime、raw SQL writer、ACL、Outbox 或业务源码已经迁移/实现。pool/transaction/test rollback runtime admission 通过前，不修改现有 Calendar audit writer 或其他业务源码。

该例外只覆盖 Calendar → AuthAuditEvent 的直接追加路径；全局规范的长期规则仍是子应用业务状态与本地 Outbox 同事务提交、SSO 统一审计接收入口负责账本写入。

## 11. 2026-12-31 — Legacy Calendar Role Compatibility runtime admission

ADR-036 §10 的旧单体角色兼容读取契约是 GOV-ARCH-010 双 app runtime 正式启用的前置准入条件：

- 根目录旧 resolver/adapter 在旧消费者迁移完成前可以作为限期兼容路径保留，但不得与两个正式 app-scoped pools 并存形成第三个业务 pool。
- 旧兼容路径不得通过 Calendar runtime 直接读取 SSO schema/table 来替代；Calendar app runtime 不得承载旧 User.role 读取。
- 双 app runtime 的正式生产流量启用必须等待旧 resolver 的全部 28 个页面/API 消费模块、2 个基础设施调用点及相关 role/session/device consumers 完成所有权迁移与实际 HTTP/DB/授权验收。
- 该条件不禁止在独立测试中验证 app-scoped pool 的容量、生命周期和 transaction-bound client；但隔离验证不得被解释为旧单体与双 app runtime 可同时投入生产流量。
- G4 自动化合同必须检查：旧 role adapter 的显式临时标识、fail-closed 分支、无 SSO SDK/OIDC/SSO schema projection 泄漏、无 Calendar→SSO 私有 DB import、无第三 pool，以及正式 runtime activation gate 与旧消费者清单的对应关系。

本节只补充 runtime admission，不改变 ADR-037 的连接预算、唯一 migration authority、audit transition exception、saga 或五 package 边界。

## 12. 2027-01-01 — SSO-owned rate-limit cleanup maintenance Job (G0 approved)

用户明确批准：未来 `authRateLimit` 过期桶清理由 **SSO-owned one-shot maintenance Job** 承担，由外部调度器触发，使用 SSO-owned Pool 执行清理，并在任务完成后关闭该 Pool。不得在 Web 实例中运行后台 timer；不得把 SSO-owned `authRateLimit` 表的最终维护责任交给 Calendar。

本决策确定目标 ownership 与执行形态，不授权当前迁移或实现：

1. **Owner**：`authRateLimit` 及其 retention cleanup 属于 SSO。当前 21 个 legacy Route Handler 调用方仍显式使用 root executor；在后续 G4 ownership / runtime admission 完成前，保持现状，不提前切换。
2. **Trigger / lifecycle**：由 Web 进程之外的外部调度器触发一次性 Job。Job 完成或失败后必须关闭本次 invocation 使用的 SSO Pool；不得依赖 Web 容器常驻、请求流量或进程内 timer。
3. **Isolation**：Job 只能使用 SSO-owned runtime / Pool，不创建 root Pool、Calendar Pool 或额外长期运行的 worker Pool；遵守 SSO 固定 Pool 预算及 PgBouncer 路由约束。
4. **Auditability**：每次维护执行必须有可追溯的操作记录。具体 operation key、actor / scheduler identity、结果字段、失败语义及写入方式须在 G1/G2 合同中对齐现有 maintenance inventory 与 audit operation catalog；未经治理不得自行增加事件或扩大 metadata。
5. **Failure / overlap**：跨 invocation 的并发防护、重复触发语义、部分批次恢复、超时 / 取消、失败退出码及调度重试边界尚未在本 G0 决策中定案，必须在 G1/G2 冻结并由 G3 检查后才能实现。不得把本决策解释为允许无界重试或并发清理。
6. **Transition**：在 SSO-owned Job 具备对应 G3/G4 验收前，现有 legacy root cleanup 行为不变；Job 与 root cleanup 不得未经设计地双重运行。迁移时必须明确停用旧触发路径及其 48-hour best-effort 清理责任转移。
7. **Scope boundary**：本决策不改变 48 小时保留窗口，不授权删除其他数据，不改变 AuthAuditEvent append-only 规则，不启用生产 App-owned Pool，也不改变 ADR-037 的共享物理 PostgreSQL / 唯一根级 migration stream 过渡安排。

状态：G0 APPROVED / DOCUMENTED；G1 生命周期/失败合同 APPROVED / DOCUMENTED（ADR-038 §§3–5）；G2 Scheduler / audit / overlap / retry / clock contract PENDING；G3 静态准入门禁 PENDING；G4 ownership migration / Job runtime / CI 验收 PENDING。


## 13. 2027-01-01 — G4 App-owned transaction / rollback helper runtime acceptance (CI pending)

- 本工作包在 `tests/app-owned-runtime.integration.test.ts` 中将共享 `withRollbackTransaction` helper 实际用于 SSO 与 Calendar 各自的 App-owned Drizzle database。
- 两个 runtime 均通过并发访问断言同一进程内返回同一 runtime instance；保留 SSO max=3、Calendar max=2、aggregate max=5、single close、terminal close failure 与 post-close rejection 断言。
- 每个 owner 的测试在外层 rollback transaction 内创建临时表，由显式注入的 owner transaction service callback 写入，并在 nested transaction/savepoint 中追加第二行；事务内断言两行可见，helper 返回后通过 owner database 验证临时表已不存在。该断言证明事务 client 由 owner runtime 提供、nested savepoint 工作且共享 helper 实际回滚。
- 本包只补充 G4 runtime/test admission 证据，不迁移生产 writer、schema、migration、ACL、Route Handler 或 production Pool；SSO/Calendar runtime 仍仅在隔离测试环境使用。AuthAuditEvent 的 sso_runtime role/ACL 与历史行迁移仍是后续独立完整工作包。
- 当前状态：IMPLEMENTED / CI_PENDING；必须等待本提交精确 PR Shared CI 通过后，才能把该 admission 子项标为 CI_VERIFIED。不得以此宣称 G4 全部 runtime admission 或生产激活已完成。


## 14. 2027-01-01 — G4 App-owned transaction / rollback helper runtime acceptance (CI verified)

- Implementation commit: `5514a8af241307a89d8308e8351acc8c6e5c02b6`.
- PR Shared CI Run `53100650100` / Job `164432684356` completed successfully; all 55 workflow steps passed. Push CI Run `53100646436` also succeeded.
- The exact CI-executed integration test now exercises the shared rollback helper against both SSO and Calendar App-owned database runtimes, injects each owner transaction into a service callback, verifies nested savepoint visibility, and confirms the temporary table is absent after helper rollback. Concurrent access checks preserve one singleton runtime per app and the existing 3/2/5 pool budget.
- This closes only the tested pool/transaction/rollback helper admission sub-scope. It does not enable production App pools, complete Legacy Calendar Role Compatibility, migrate business consumers, establish sso_runtime ACL, or close all G4 runtime admission.
