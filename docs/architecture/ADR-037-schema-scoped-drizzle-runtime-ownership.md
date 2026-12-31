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

以下门禁是本 ADR 的强制准入条件。G3 设计已记录；自动化实现及精确 CI 验收仍为 PENDING，在其通过前不得实施 app-scoped runtime/source migration。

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

- G0：用户明确批准，COMPLETE。
- G1：本 ADR、G4 blueprint、G3 boundary addendum、Manifest、decision register、central traceability、execution ledger 与 document registry 同步后，DOCUMENTED。
- G2：schema ownership、runtime/import、migration authority、transaction/pool、cross-domain bootstrap、audit、test rollback 与 migration lifecycle 均已映射；IMPLEMENTATION MAPPING COMPLETE，runtime-specific exact inventory 仍须随 G4 实施包验证。
- G3：ADR-037 静态 migration-authority / app DB import checker、正负 fixtures 与 Shared CI 集成已实现；精确 SHA CI 验收待完成。pool/transaction/test rollback 与跨域 provisioning 的真实运行时验收仍属于 G4 实施准入/验收，不由静态 checker 替代。
- G4：GOV-ARCH-010 保持唯一 ACTIVE。DB runtime/package boundary 选择阻塞已解除；剩余迁移前置包括 G3 门禁自动化、跨域注册一致性合同、app runtime/schema/transaction/test ownership 及旧 session consumer 兼容验收。不得启动 Calendar ownership migration 并行工作包。

