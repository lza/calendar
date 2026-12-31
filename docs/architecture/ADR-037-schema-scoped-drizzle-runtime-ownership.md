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
- G1：本 ADR、G4 blueprint、G3 boundary addendum、decision register、central traceability 与 execution ledger 已按批准决策更新；RegistrationIntent 敏感字段保护、pending retention/expiry、重试身份校验、reconciliation 权限/审计与操作手册仍需在本工作包内冻结，IN_PROGRESS。
- G2：已有注册/seed-admin 源码证据完成定点复核；完整 User identity writers、邮箱规范化/唯一性/并发路径、seed-admin 竞争和所有 login/OPAQUE/session consumers 的系统盘点仍待完成，PENDING。
- G3：ADR-037 静态 migration-authority / app DB import checker、正负 fixtures、100% 策略覆盖率与 Shared CI 集成已在精确 SHA b4f3106252fdce1eaa1c3f8f841a6ee3244f29bd 的 PR Shared CI Run 52897460168 通过；本轮批准文档提交的 PR Shared CI Run 52904915594 亦 success。静态 G3 子门禁 CI_VERIFIED；registration saga 的自动化正负向门禁与完整策略覆盖仍待 G1/G2 冻结后实现。
- G4：GOV-ARCH-010 保持唯一 ACTIVE。方案 B 与 saga G0 决策已解除架构决策阻塞；尚未开始 app runtime/schema/source 迁移。必须先完成 saga G1/G2/G3 与 pool/transaction/test rollback 的实施准入，再执行 G4 runtime/source migration；不得启动 Calendar ownership migration 并行工作包。



## 8. 跨域账户注册与 Calendar provisioning 合同（G0 已批准）

### 8.1 源码证据与现有外部行为

- app/api/auth/register/route.ts 先执行 IP rate limit、limited JSON parsing、Zod validation、email rate limit 与密码 KDF；已存在邮箱与新账号均返回相同的通用 HTTP 200 body。新账号成功时不签发 session/cookie。
- lib/security/account-registration.ts 当前在一个 Drizzle transaction 中写入 SSO User（含 passwordHash、nickname 与旧 Calendar USER role）、Calendar CalendarSettings，以及 AuthAuditEvent(USER_REGISTERED, SUCCESS)。审计 metadata 保留 operationKey calendar.auth.register.post。
- 现有 actual HTTP integration test 验证 422、200、通用重复响应、无 cookie/session、USER 默认角色、USER_REGISTERED 单次持久化；注入 USER_REGISTERED audit failure 时要求 HTTP 500 且 User 行不存在。另有 PostgreSQL rollback integration test 验证 User、CalendarSettings、AuthAuditEvent 同一事务。
- scripts/seed-admin.ts 当前在同一事务 upsert SSO User、写入 Calendar ADMIN role 并确保 CalendarSettings；该脚本无独立的审计 event。
- CalendarSettings.userId 有唯一索引；当前 User.role 使用 UserRole(USER, ADMIN)，但该 role 是 Calendar application role，不应继续留在 SSO identity ownership。现有 root audit catalog 为 calendar-api scope，calendar.auth.register.post 是已存在的 39 个 operation entries 之一；不得更名或删除该 operationKey。

### 8.2 推荐方案：同步、可恢复的跨域 provisioning saga

为遵守 ADR-037 的 app-scoped runtime ownership，同时避免把注册改成“先返回成功、以后异步补齐”的最终一致模式，建议采用同步完成后才成功响应、失败后可重试恢复的编排合同：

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

- G1：RegistrationIntent 的敏感字段保护、pending retention/expiry、重试身份校验、reconciliation 的权限/审计与操作手册；默认 Calendar role/settings 与 receipt 的 owner contract。
- G2：完整枚举所有 SSO User identity writers、邮箱规范化/唯一性/并发路径、seed-admin 与 registration 竞争、所有 login/OPAQUE/session consumers；确认 pending intent 不会被任何认证入口当成正式 User。
- G3/G4 tests：成功路径、已有邮箱重复路径、pending 同凭据重试、pending 不同凭据拒绝且不泄露、并发重复注册、Calendar 写入中途失败 rollback、Calendar commit 后 SSO finalize 失败、USER_REGISTERED audit failure rollback、进程在每个跨域步骤崩溃后的 reconciliation、seed-admin 部分成功与重跑。每个 case 都断言 HTTP status/body/cookie、SSO User/Intent/Audit、Calendar role/settings/receipt 的真实 PostgreSQL postconditions；测试按各 app transaction-bound client 逐用例 rollback，跨连接/HTTP 测试明确登记例外。
- 保留 calendar.auth.register.post、USER_REGISTERED、既有 rate-limit scopes/limits、通用 response body、无 session/cookie 语义；Catalog 只调整 ownership/evidence，不更名既有 key。
- 用户已明确批准本节同步、可恢复 saga，G0 COMPLETE。批准仅冻结目标合同，不代表实现授权；在 G1 敏感数据/保留与恢复治理、G2 writer/consumer inventory、G3 自动化门禁完成并通过精确 CI 前，不得创建 RegistrationIntent、Calendar receipt/role schema，不得修改注册路由、改变事务语义或移动任何业务源码。

### 8.5 G0 决策批准记录

- 用户于 2026-12-31 明确批准 §8.2–§8.4 的“同步、可恢复 saga”方案，作为 ADR-037 方案 B 下注册与 Calendar provisioning 的唯一批准方向。用户请求仍等待两个域均完成后才返回成功；失败不产生可登录但未 provision 的 SSO User；跨域部分提交通过稳定 subjectId、持久 RegistrationIntent、幂等 Calendar receipt 与受控 reconciliation 恢复。
- 数据库层严格 all-or-nothing 仍不是本决策的一部分。若未来要求该语义，必须另行修订 ADR-037 并明确批准受限 transaction coordinator / shared connection exception；不得在当前方案 B 下暗中实现。无确认的异步最终一致方案仍不允许。
- G0 已完成；G1/G2/G3 是实施前置，未完成前不创建 intent/receipt/role schema、不改 route/事务、不移动业务源码。
