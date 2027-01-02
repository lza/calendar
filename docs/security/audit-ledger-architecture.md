# 审计事件不可变、永久保留与规模化架构

> 状态：既有 calendar_runtime AuthAuditEvent ACL 已由历史 CI Run 51947902671 验证；G4 SSO ownership package 已提交 canonical SSO schema、0002 additive migration、sso_runtime SELECT/INSERT ACL、Calendar transitional writer、历史行保全与双身份 PostgreSQL 正负向测试，当前 IMPLEMENTED / CI_PENDING，等待本提交 Shared CI。WORM 永久归档、PITR/WAL 备份流水线、历史检索扩展和恢复演练仍未实施；生产角色与独立备份部署仍需后续配置。
> 全项目通用的数据增长与检索演进要求见 [全项目数据增长与检索架构规范](../DATA-GROWTH-AND-RETRIEVAL-ARCHITECTURE.md)；审计账本必须同时满足两份规范。

## 1. 目标与强制原则

1. AuthAuditEvent 是安全审计事实记录。应用正常业务流程只能追加，不得修改或删除既有事件。
2. PostgreSQL 数据库层必须拒绝应用运行身份对审计事件执行 UPDATE、DELETE、TRUNCATE 或 DDL。不能只依赖 TypeScript、Drizzle API、代码 review 或约定。
3. 审计事件永久保留。不得设置 TTL、按时间自动删除、普通清理任务或因用户/设备/Session 删除而级联清理。
4. 永久保留必须同时覆盖在线数据、不可变备份、WAL/PITR 所需链路、长期归档副本和恢复验证；只保留主库一份数据不满足要求。
5. 审计数据增长不能无限拖慢认证/业务事务。写入、在线检索、历史检索、归档和备份必须分层设计。
6. 审计数据完整性、可用性、机密性是不同控制目标：数据库权限控制阻止应用误改；外部不可变副本与签名校验用于降低高权限管理员或底层存储被攻破后的篡改风险。

## 2. 当前实现事实与差距

- AuthAuditEvent 唯一 Drizzle 定义现归 apps/sso/db/schema/auth-audit-event.ts；字段包含原有 8 列及 nullable actorType、actorIssuer、actorSubject、operationKey、runId、invocationId、attempt、schemaVersion；保留原索引并增加 operationKey/runId lookup 与成功终态唯一索引。
- 安全状态变更与对应审计事件在同一事务写入；审计写入失败会使相应状态变更回滚。
- Migration owner 仍为 calendar_migrator；Calendar transitional runtime 为 calendar_runtime，SSO-owned runtime 使用独立 sso_runtime。0001 保留 Calendar SELECT/INSERT，0002 对同一 AuthAuditEvent 追加 workload schema 并分别授予两种 runtime SELECT/INSERT。
- Root legacy compatibility / Calendar 过渡连接 `DATABASE_URL` 使用 `calendar_runtime`；SSO App-owned runtime 使用独立 `SSO_DATABASE_URL`（`sso_runtime`）；Drizzle CLI 使用 `MIGRATION_DATABASE_URL`（`calendar_migrator`）。现阶段 root legacy SSO writers 仍经 transitional root runtime 执行，生产 SSO App Pool 未激活。`DATABASE_ADMIN_URL` 仅用于一次性角色配置，不能进入 Web 进程。
- 当前未定义正式审计保留期限、永久归档介质、PITR/WAL 归档、异地副本、RPO/RTO、恢复演练和历史检索服务。
- 首次 CI 通过后，可以确认应用 runtime role 的 PostgreSQL ACL 不允许修改审计表；该保证不覆盖 superuser/可信 DBA、数据库主机 root 或存储层被攻破。生产角色配置仍需部署时执行。永久备份尚未实现。

## 3. 数据库不可变性：不使用 Trigger 的强制方案

项目全局数据库规范禁止用户 Trigger。本设计使用 PostgreSQL 原生对象权限与角色分离实现数据库强制拒绝。

### 3.1 身份分离

- Migration/DDL owner：拥有 schema 和表，执行经过审查的 Drizzle migration；凭据不得进入应用运行环境。
- Runtime application role：应用连接池使用的非 owner、非 superuser、无 BYPASSRLS 特权账号；不得继承 owner/migration role。
- Backup/restore role：仅由备份/恢复作业使用，权限单独管理，不提供给 Web 进程。
- Audit reader role：只读检索身份；按需要限制可见列/行或只访问受控查询接口。
- Break-glass DBA：极少数受控运维场景使用，强 MFA、短时授权、双人/审批流程、全程记录；不得作为应用连接身份。

### 3.2 AuthAuditEvent 权限

迁移时显式撤销 PUBLIC 和 runtime role 的不必要权限，并只授予应用 INSERT 与所需 SELECT：

- Runtime：SELECT、INSERT。
- Runtime：明确无 UPDATE、DELETE、TRUNCATE、REFERENCES、TRIGGER、ALTER、DROP、OWNERSHIP。
- Runtime 不得拥有表、schema、数据库，不得继承 owner role，不得为 superuser 或 BYPASSRLS。
- 默认权限必须防止未来新表或新 schema 授权意外扩大；CI catalog/privilege 检查验证实际 ACL、owner、role membership 和 superuser/bypass 属性。
- 迁移账号和 runtime 账号通过独立连接配置运行。Drizzle migration 只允许使用 migration URL；Next.js/Route Handler 只允许使用 runtime URL。
- 应用仍直接 INSERT 以维持业务状态与审计事件的同事务原子性；不通过异步队列把关键审计写入移出原事务。

注意：表 owner、superuser 或具有等价管理权限的角色可以改变 ACL/表结构。数据库 ACL 保护的是受控应用运行身份，不等于抵御所有数据库管理员。对此必须叠加外部 WORM 副本、独立凭据和 tamper-evident 校验。

### 3.3 不可变性验收

- 用 runtime role 对 AuthAuditEvent 执行 UPDATE、DELETE、TRUNCATE、ALTER、DROP 的负向集成测试必须全部失败。
- 同一 runtime role 能成功 INSERT，且在原业务事务内保持原子性。
- 检查 runtime role 不是 owner/superuser，不继承 owner，不能 SET ROLE 到 owner。
- 检查 PUBLIC、schema 默认权限、未来对象默认权限没有重新授予写权限。
- CI 在 PostgreSQL catalog 中验证 owner、ACL、角色属性和成员关系；仅静态 grep 不算通过。
- migration role 可以部署迁移，但不进入运行环境；所有 break-glass 改动需要独立审批和审计。

### 3.4 当前实施与运行时权限边界

- Root legacy / Calendar 过渡连接 `DATABASE_URL` 必须认证为 `calendar_runtime`；SSO App-owned runtime 通过独立 `SSO_DATABASE_URL` 认证为 `sso_runtime`；该角色为 NOLOGIN? 不，必须为 LOGIN，但配置为 NOSUPERUSER、NOCREATEDB、NOCREATEROLE、NOINHERIT、NOBYPASSRLS，且不属于任何其他角色。
- Drizzle CLI 与所有 schema-changing 命令使用 `MIGRATION_DATABASE_URL`，认证为 `calendar_migrator`。它拥有应用 schema、业务表与迁移账本，但不是 superuser；不得将该连接注入 Next.js 运行进程。
- `DATABASE_ADMIN_URL` 只用于 `pnpm db:roles:provision` 的一次性角色与 owner 配置。CI 只在该步骤临时注入 admin URL，构建与测试步骤不接收该值。
- `0001_audit_ledger_runtime_acl.sql` 对 Calendar transitional runtime 授予业务表 CRUD；随后对 AuthAuditEvent 撤销全部权限并仅授予 SELECT、INSERT。`0002_sso_auth_audit_ownership.sql` 为 sso_runtime 与 calendar_runtime 显式授予同表 SELECT、INSERT，并添加 workload columns/constraints/indexes。未来 migrator 在 public schema 创建的普通业务表通过 Calendar default privileges 获得 CRUD；sso_runtime 不继承这些权限。
- `scripts/assert-audit-ledger-privileges.mjs` 分别以 calendar_runtime 与 sso_runtime 读取 PostgreSQL catalogs，检查 AuthAuditEvent owner、runtime/migrator 角色属性、role membership、schema CREATE、PUBLIC 零权限、SELECT/INSERT-only 权限，以及 sso_runtime 对其他 public 表无访问权限。CI 在迁移后和集成测试清理后各执行一次。
- `tests/audit-ledger-immutability.integration.test.ts` 通过真实 runtime 连接验证 INSERT/SELECT 成功，UPDATE/DELETE/TRUNCATE 均因 PostgreSQL 权限拒绝失败。
- 为保留“应用运行身份无 DDL 权限”，故障注入测试不再由 runtime 创建 trigger。统一 runner 通过 migrator 预置两条仅测试使用的通用 trigger，测试事务用 `SET LOCAL` 风格的自定义 GUC 精确启用，测试结束后统一删除；这些 trigger 不属于产品 schema，CI 前后均验证无残留。
- 该 ACL 保证针对应用 runtime principal。拥有表的迁移身份、PostgreSQL superuser、数据库主机 root 和存储管理员仍属于受信任高权限边界；防御这些主体需要独立 WORM/Object Lock 副本、签名 manifest 与恢复校验。

### 3.5 本地研发连接配置

1. 在本机 PostgreSQL 创建目标数据库，准备一个有角色管理和 schema owner 配置权限的本地管理员连接。
2. 在私有环境文件中配置 `DATABASE_URL`（calendar_runtime）、`SSO_DATABASE_URL`（sso_runtime）、`MIGRATION_DATABASE_URL`（calendar_migrator）和临时 `DATABASE_ADMIN_URL`；四者必须指向同一过渡数据库。
3. 执行 `pnpm db:roles:provision`，确认成功后立即从应用启动环境中移除 `DATABASE_ADMIN_URL`。
4. 执行 `pnpm db:init`；后续 migration/reset 由 migrator 身份执行，seed、业务服务和测试由 runtime 身份执行。
5. 测试环境另建 `*_test` 数据库，并为 calendar_runtime 与 sso_runtime 分别配置连接；`AUTH_PERSISTENCE_TEST_DATABASE_URL` 必须与 Calendar `DATABASE_URL` 完全一致，SSO runtime tests 使用 `SSO_DATABASE_URL`。

不要将管理员、迁移或运行时密码写入 Git；不要复用生产角色凭据到开发/CI。

## 4. 永久保留与防篡改副本

### 4.1 权威数据与副本

- PostgreSQL 主库是在线事务与近期检索的权威数据源。
- 连续 WAL 归档 + 定期基础备份支持时间点恢复（PITR）。
- 独立账号/独立云账户或独立故障域的对象存储保存加密备份；启用 WORM/Object Lock（合规保留模式优先），禁止普通运维账号缩短保留期或删除对象。
- 周期性导出不可变审计数据文件（建议 Parquet 用于分析、JSONL 用于可移植核验），连同 schema/version、时间范围、行数、最小/最大事件时间、内容摘要、签名 manifest 一起写入 WORM 存储。
- 至少保留独立故障域副本；密钥、签名私钥和恢复凭据不得与备份对象放在同一权限域。
- 备份、WAL、manifest 和签名密钥的恢复可用性必须纳入定期演练。

### 4.2 完整性证明

- 事件写入后生成规范化内容摘要；规范化规则必须固定版本，覆盖事件身份、时间、主体引用、类型、结果和审计 metadata。
- 按批次生成 Merkle root 或等价批次摘要，由独立签名密钥签名；签名 manifest 写入 WORM 存储。
- 归档导出必须可重新计算摘要并与已签名 manifest 对比。
- 不将单条事件的同步全局 hash-chain 作为第一版强制方案，以免引入全局串行热点；若未来需要更强的实时篡改检测，再评估按分片/时间窗口链式摘要。
- PostgreSQL 内部摘要列不能单独证明防篡改，因为高权限数据库管理员可以同时修改事件和摘要。

### 4.3 永久保留的边界

- 审计事件及其必要的归档/备份永久保留；不做 TTL、定期 purge 或普通业务删除。
- WAL 可在确认对应事务已包含于受保护的基础备份、归档导出及恢复链后按备份协议轮转；不得因 WAL 轮转而失去永久审计事件副本。
- 永久保留不意味着所有历史数据都必须常驻主库 SSD。可将完整、校验通过的历史分区/导出转为低成本不可变存储，但必须保持可发现、可恢复、可验证。
- 用户隐私字段最小化：metadata 禁止密码、token、secret、私钥、完整认证载荷等；永久保留不是扩大敏感数据采集的理由。纠错采用追加更正事件，不回写历史事件。

## 5. 数据增长、索引与查询性能

### 5.1 第一阶段：保持简单，建立基线

当前规模未提供生产流量与数据量证据，先保留单表，避免过早分区迁移：

- 评估并基准测试现有 (userId, createdAt) 与 (eventType, createdAt) 索引；典型查询使用时间范围、明确排序和 LIMIT。
- 增加按 createdAt 的 BRIN 索引候选，只有在真实数据规模、物理相关性和 EXPLAIN (ANALYZE, BUFFERS) 证明收益后才采用。
- 检索统一采用 keyset/cursor pagination（createdAt + id 稳定排序），禁止大 OFFSET 深分页。
- 默认查询必须有时间范围、最大页大小和结果字段 allowlist；metadata 大字段按需加载。
- 监控写入延迟、索引大小、表膨胀、缓存命中、慢查询、WAL 生成速率、备份窗口和恢复耗时。

### 5.2 第二阶段：按时间分区

达到由压测与生产指标确定的阈值后，评估按月或季度 RANGE(createdAt) 分区：

- 分区粒度根据数据增长、保留访问模式、备份恢复粒度和运维复杂度确定，不预设固定月份。
- PostgreSQL 分区表的唯一约束必须包含分区键；当前 UUID 单列主键语义不能未经设计直接迁移。需要明确改为 (createdAt,id) 复合唯一键/主键，或采用独立 UUID registry 保证全局唯一性。
- 迁移前检查所有按 id 单列更新/读取、测试 fixture、Drizzle schema、索引和查询计划；分区不改变事件永久保留原则。
- 分区创建/校验自动化，但不得自动 DROP 旧分区。冷分区只读化、导出、校验和卸载必须是可审计的显式流程。
- 避免每个分区无节制复制大量索引；根据真实查询模式选择本地 B-tree、BRIN 和覆盖索引。

### 5.3 第三阶段：冷热分层与检索服务

- 热数据：主 PostgreSQL，支持近期审计和安全调查。
- 温数据：只读副本或专用检索副本，隔离重查询与在线认证写入。
- 冷数据：WORM 对象存储中的 Parquet/JSONL 分区归档；通过受控异步查询/恢复任务检索，不能让冷数据查询阻塞认证事务。
- 可增加独立检索索引（例如搜索引擎/列式分析引擎）作为可重建投影；其数据不是权威审计记录，丢失后可从签名归档重建。
- 统一检索 API 提供主体、事件类型、结果、时间范围、cursor、权限范围和审计查询自身的审计事件；敏感 metadata 默认脱敏。
- 对大规模导出使用异步任务、配额、限速、审批和可追溯下载；禁止无界同步导出。

## 6. 备份、恢复和灾难恢复

- 采用 PostgreSQL base backup + continuous WAL archiving 的 PITR 方案；备份加密、传输加密、跨故障域复制。
- 定期生成可验证的长期审计归档，并保留签名 manifest；对象启用不可变保留和独立权限控制。
- 恢复流程从已知时间点恢复数据库，再验证 migration/schema version、行数/时间范围、批次摘要与签名；完成后才能开放检索。
- 恢复演练必须覆盖整库恢复、指定时间点恢复、单个归档批次校验、归档查询重建、密钥不可用/轮换恢复。
- 生产前由产品/运维明确 RPO、RTO、备份频率、归档频率、跨区域要求、对象锁期限/合规模式、加密密钥托管和灾难恢复审批；不得在没有业务要求时虚构数值。
- 永久保留与云厂商账户关闭/供应商退出的迁移方案必须同时设计，归档格式应可移植且不依赖单一专有检索服务。

## 7. 交付阶段与验收门槛

### A. 当前研发阶段（先完成）

- [x] 将数据库不可变、永久保留、长期备份和规模化检索列为强制产品要求。
- [x] 记录当前 Schema/权限/备份能力差距。
- [x] 定义独立 migration owner 与 runtime role 的连接和 secret 生命周期（`MIGRATION_DATABASE_URL` / `DATABASE_URL`）。
- [x] 实现 AuthAuditEvent ACL forward migration、CI catalog privilege gate 和 runtime-role UPDATE/DELETE/TRUNCATE 负向集成测试（CI Run 51947902671 已通过）。
- [ ] 审核全部 AuthAuditEvent 写入点，确保只追加并与安全状态变更原子提交。
- [x] 为当前全部 AuthAuditEvent 写入点建立按 eventType 区分的严格 metadata schema；未知字段、敏感字段、自由文本枚举和非法计数在写入前拒绝（代码已提交，待最新 CI 验收）。
- [ ] 建立数据增长、索引和查询基准测试。

### B. 生产上线前

- [ ] 选定并部署 PITR/WAL 归档与加密基础备份。
- [ ] 配置跨故障域、独立权限域的 WORM/Object Lock 备份。
- [ ] 部署签名归档 manifest 和周期性完整性校验。
- [ ] 明确并演练 RPO/RTO、整库恢复、时间点恢复、归档检索重建。
- [ ] 建立审计查询 RBAC、异步导出、限速和查询自身审计。
- [ ] 按实际容量测试决定是否启用时间分区和冷热分层。

### C. 规模化运行期

- [ ] 根据增长曲线和慢查询阈值决定分区粒度、只读副本与归档检索。
- [ ] 定期检查备份完整性、签名 manifest、对象锁状态和恢复可用性。
- [ ] 定期演练跨区域/跨供应商导出与恢复。
- [ ] 任何存储降级、索引重建、分区迁移或归档格式升级都保留操作记录与验证报告。

## 8. 设计边界

- 不新增物理外键。
- 不新增用户 Trigger；数据库权限是应用身份层面的强制控制。
- 不把审计写入改成异步 outbox，避免失去安全状态与审计记录的事务原子性。
- 不在当前研发阶段提前引入 Kafka、Redis 或专用搜索集群；先建立数据模型、ACL、测试、基准和可替换接口。
- 不把只读副本、搜索索引或对象归档当成唯一权威数据源。
- 超级用户/表 owner 仍具有改变数据库结构或权限的能力，需由外部 WORM 副本、签名校验、独立权限域和 break-glass 审批形成纵深防御。


#### 当前 metadata event inventory

| Event type | Allowed metadata |
| --- | --- |
| LOGIN_SUCCESS | none |
| LOGIN_FAILURE | method, reasonCode (closed enums) |
| LOGOUT | revoked enrollment/channel/challenge counts |
| DEVICE_REVOKED | bounded reason code and revoked counts |
| DEVICE_ENROLLED | fixed algorithm identifier and credential version |
| OPAQUE_ACCOUNT_RECOVERY_STARTED / EMAIL_VERIFIED | recovery UUID and credential version |
| OPAQUE_ACCOUNT_RECOVERY_COMPLETED | recovery UUID, credential version and revoked-state counts |
| OPAQUE_RECOVERY_CODE_CONSUMED / REGISTRATION_STARTED | recovery UUID and credential version |
| PASSWORD_CHANGED / PASSWORD_RESET_COMPLETED | credential version and revoked session count |

The schema rejects additional properties, free-form strings outside closed enums, malformed UUIDs, negative/non-integer counters, and credential/version values outside the safe integer range. It is a minimization allowlist, not a general-purpose payload sanitizer: callers must never pass request objects, exception objects, headers, credentials, token material, recovery codes, or message bodies.



## 9. 全系统审计完整性保障（SSO / Calendar / 所有子应用强制）

本节将审计账本从单一 AuthAuditEvent 的安全实现扩展为平台级完整性保障要求。它是全局发布门槛，不因子项目独立数据库、代码仓库拆分、技术栈变化或对话上下文切换而失效。

### 9.1 完整性定义

审计完整同时要求：覆盖完整（每个受保护操作有稳定 operation key 和事件语义）；身份可信（actor、subject、application、tenant、session/device 从服务端认证上下文派生）；执行受控（Route、Server Action、job、script、内部 Service 均不可绕过）；写入可靠（同事务或 Outbox）；存储持久（追加写入、运行身份无修改/删除权限、永久保留和独立可恢复副本）；可验证（CI、集成测试、监控和恢复演练逐项提供证据）。

### 9.2 统一事件契约与事件目录

平台维护版本化 Audit Event Contract 和全局 operation/event catalog。每条事件定义 event schema/version、eventType、operationKey、actorSubjectId、targetSubjectId（适用时）、applicationId、tenantId、session/device/requestId/correlationId、resourceType/resourceId、action、scope、受控 outcome/reasonCode、policy/authorization/manifest version（适用时）、occurredAt、ingestedAt 和 metadata allowlist。

不适用字段明确为空；不得用任意 JSON 承载未定义字段。禁止记录密码、OPAQUE 消息/record、恢复码、token、Cookie、client secret、私钥、原始敏感请求 body 或未脱敏异常对象。未知字段默认拒绝。

### 9.3 各系统写入语义

**Stage 1 G4 有限过渡例外（ADR-037 §10，用户 2026-12-31 选择方案 B）：** 在 SSO 与 Calendar 仍连接同一物理 PostgreSQL 的过渡期，Calendar owner 可继续通过显式限定、参数化 INSERT，将现有 Catalog 登记的 Calendar 事件直接追加到统一 `public."AuthAuditEvent"`，并与 Calendar 业务变更处于同一事务。此例外不改变 append-only ACL、永久保留、metadata allowlist 或 audit-failure rollback；不允许 Calendar 导入 SSO 私有 schema/client/service，也不授予 UPDATE/DELETE/TRUNCATE/DDL。它仅是 ADR-037 登记的表级 raw-SQL capability，不构成长期跨域访问授权。Stage 6/7 物理数据库分离时必须退出该路径，改为 Calendar-owned Outbox 与业务状态同事务提交，再由受控投递器调用 SSO 审计接收入口；未经该阶段验收不得把过渡例外延长。

- **SSO**：身份、认证、会话、设备、恢复、OIDC、PDP、授权治理、平台配置和密钥操作由 SSO 服务写入；状态变更与 AuditEvent 必须同一 SSO 数据库事务提交。审计写入失败则事务回滚。
- **子应用**：本地业务变更与本地 Outbox 事件同一业务数据库事务提交；Outbox 投递器以服务身份调用 SSO 审计接收 API。接收端校验应用身份、事件 schema/version、operation registration、租户范围和幂等键。
- **幂等与恢复**：使用稳定 eventId/idempotencyKey；重复请求不产生重复权威事件。失败重试、退避、积压告警、死信/人工重放与投递状态必须可观测。重放保留原 eventId 和 occurredAt，另记投递/恢复事实。
- **跨库边界**：不声称 SSO 与子应用数据库具备分布式原子提交；Outbox 解决业务提交与待投递事件的原子性，最终投递采用至少一次传输 + 接收端幂等。

### 9.4 入口覆盖与完整性门禁

操作目录至少覆盖 Route Handler、Server Action、服务端敏感操作、后台任务/定时任务/队列消费者、服务间调用、管理员操作、配置/权限/Tenant/应用治理、业务写入/导入/删除/恢复/批量操作、敏感读取/审计查询/详情/导出、数据库维护脚本、备份恢复、密钥操作及归档运维。

CI 必须阻止以下情况：
- operation catalog 与路由/Service/job/script/resource-action binding 未覆盖；
- 存在绕过统一 Contract/受控 Writer 的裸审计写入；
- metadata schema 未严格白名单或包含秘密/敏感字段；
- 成功/失败/拒绝/取消/事务回滚/Outbox 故障/重复投递/重试缺少测试；
- SSO 同库事务原子性、子应用 Outbox 原子性或接收端幂等性未验证；
- runtime 身份能够修改/删除/截断审计记录；
- 审计查询/导出自身未生成审计事件。

覆盖率以 operation catalog 中所有受保护操作为分母，逐项关联代码入口、事件定义、持久化策略、测试和 CI 证据。不能用“当前发现的 insert 都有 helper”替代“所有需要审计的操作都已发现”。新增入口若未登记或未通过检查，CI 必须失败。

### 9.5 故障策略

认证、授权、凭据、角色权限、账户生命周期、密钥、管理员治理、敏感读取和高风险写入不得在审计不可用时静默继续，默认 fail closed。可降级低风险操作必须在 operation catalog 明确风险、持久化替代路径和恢复时限。监控至少覆盖 Outbox oldest age、pending count、delivery failure、dead-letter count、schema rejection、ingestion latency 和审计存储容量。

### 9.6 发布门槛与长期适用

SSO、Calendar 以及每个未来子应用的架构评审、PR 和正式发布都必须引用本节及全局数据增长规范，并提交审计适用性清单与自动化证据。没有事件定义、可信执行入口、可靠写入、不可篡改存储和 CI 覆盖证据的受保护操作，不得发布。普通页面渲染等明确不适用行为必须说明理由。

该要求是持久架构约束；对话上下文、仓库拆分、ORM/数据库替换或团队交接均不能降低它。更改必须通过架构评审并同步更新全局规范、SSO 总纲、子应用规范和执行台账。


#### Recovery-code event metadata additions (2026-12-26)

- Recovery-code set creation and rotation are explicit event types: `OPAQUE_RECOVERY_CODES_CREATED` and `OPAQUE_RECOVERY_CODES_ROTATED`.
- Both allow only `credentialVersion` and the fixed `codeCount: 10`; the actual recovery codes and their hashes are never audit metadata.
- The writer calls `buildAuthAuditMetadata` before inserting the audit row, preserving the same transaction as recovery-code replacement and fresh-proof consumption.


## 10. Versioned operation catalog and API entrypoint inventory

The first executable catalog baseline is `config/audit-operation-catalog.json`. It inventories every current `app/api/**/route.ts` HTTP method as a stable `operationKey`, including sensitive reads, authentication, account lifecycle, calendar writes and privileged administration.

- `scripts/check-audit-operation-catalog.mjs` discovers route handlers from source and requires a one-to-one method/route mapping with the catalog. Missing, stale, duplicated or malformed entries fail CI.
- Each entry explicitly requires audit applicability and declares an area, classification and implementation status. New routes cannot silently escape inventory.
- `implementationStatus: "unverified"` is an explicit audit-coverage debt marker, not an assertion that the endpoint is already audited. The normal CI gate validates inventory completeness; `--strict` is the release gate and rejects any unverified entry.
- Current first pass deliberately leaves the implementation status unverified until each endpoint is traced through route, service, transaction and event evidence. It does not convert the inventory into a false claim of complete audit coverage.
- Initial scope is the HTTP API surface. The next catalog expansion must include sensitive Server Component reads, service entrypoints, scripts, maintenance commands and any future jobs/consumers. The repository was previously inspected for current Server Actions and background worker/cron modules; any new entrypoint type must be added to the discovery gate before use.
- Each verified catalog item must carry event type(s) and test/evidence references; cross-database child apps must declare local transactional outbox semantics rather than pretending to share the SSO transaction.
- Run `pnpm audit:check-operation-catalog -- --strict` as the release readiness check. CI currently enforces complete inventory, while full strict release readiness remains blocked until all items have verified implementation evidence.


### Verified-operation evidence discipline

An operation is marked `verified` only when its catalog entry names one or more event types from the strict metadata schema and references both implementation and regression-test files. The catalog checker validates those references against the repository. An entry with a code write but no assertion of the event/outcome/rollback behavior remains `unverified`; adding an event INSERT alone is insufficient.


### Calendar and administrator business-write coverage

Calendar settings, personal/public custom festivals, the global China festival catalog, statutory-rule versions and annual holiday schedules now append allowlisted audit events inside the same Drizzle transaction as their state changes. Events carry only stable resource identifiers, scope/status, year and version identifiers; source YAML, user-provided descriptions and full business payloads are excluded. The Calendar integration suite asserts the full mutation event set and injects an audit-write failure to prove the custom-festival mutation rolls back with the audit insert.

The operation catalog marks these 13 API write operations verified against the shared Calendar service and integration evidence. Sensitive reads and remaining account/authentication endpoints are still tracked separately as unverified.


### Runtime operation-key binding

Calendar audit writers now persist the catalog's stable `operationKey` in the strict metadata envelope. The shared metadata builder treats this as a reserved, syntax-validated field while continuing to reject all other undeclared keys. The Calendar writer also checks the allowed event-type-to-operation-key mapping before inserting. The catalog checker verifies that entries marked `operationKeyPersisted` have the key in their implementation evidence; strict release mode rejects entries without runtime key binding.


### Authentication operation-key binding

Authentication and account lifecycle writers accept the stable catalog operation key from their Route Handler and persist it in the same audit event transaction. This includes legacy/OPAQUE login success and failure, device enrollment/revocation, password change/reset, and the logout/session-renewal side effects initiated by account lifecycle operations. Route Handler evidence is part of each catalog entry so a service's optional test call shape cannot silently imply production coverage.


OPAQUE recovery lifecycle and recovery-code operations also pass their catalog operation keys from the Route Handler into the existing transactional writers: recovery start, email confirmation, recovery registration start/completion, recovery-code verification, and recovery-code creation/rotation. The operation key is stored in the same audit metadata envelope as the event-specific allowlisted fields; no recovery secrets are added.


### Account profile and avatar audit coverage

Nickname updates and avatar upload/deletion write their audit facts in the same database transaction as the profile/avatar mutation. Successful avatar reads append a sensitive-read event in the same transaction as the avatar row read. The event metadata is bounded to the changed-field identifier or image MIME type/byte length; image bytes, nickname values, and request bodies are never copied into the audit ledger.


### Registration, password recovery and device-enrollment audit coverage

Account registration writes USER_REGISTERED in the same transaction as User and CalendarSettings creation. OPAQUE registration start/completion writes audit facts in the same transaction as challenge creation and credential persistence. Device-enrollment challenge issuance writes its event in the challenge transaction. OPAQUE login challenge persistence writes a challenge-issued event in the same transaction; the dummy/unsupported-credential path records a bounded LOGIN_FAILURE event without disclosing account existence to the caller. Password-reset requests append a generic request event without storing the submitted email or token.


### Sensitive calendar and device reads

The account-device list, user-visible custom-festival list (including its PERSONAL/PUBLIC visibility decision), and admin ChinaFestival list now append bounded read events in the same database transaction as their query. These events contain only result counts and bounded query classification/page metadata; they do not duplicate returned records or search text.


### PostgreSQL integration evidence for operation-key binding

Targeted integration suites now assert that device-enrollment challenge issuance, OPAQUE login-state creation, OPAQUE registration start/completion, and custom-festival sensitive reads persist the expected operation key. Account profile/avatar audit logic is extracted into a shared transactional service and covered for all four operations, including a negative test proving an audit insert failure rolls back the avatar mutation.


### API operation catalog acceptance

All 39 currently cataloged Calendar API operations now have runtime operation-key persistence and targeted implementation evidence. The remaining four entries (device listing, admin ChinaFestival listing, password-reset request, and account registration) have dedicated PostgreSQL integration tests for the audit event contract. This closes the current API catalog gate only; it does not imply that future SSO, Server Component sensitive reads, maintenance scripts, or background/remote consumers are already implemented or accepted.


### Server Component sensitive-read coverage

Calendar Server Components are now included in the operation catalog's separate `serverComponentReads` inventory. The calendar bootstrap reads user calendar settings through `getCalendarSettingsWithAudit` and personal/public festival visibility through the audited listing transaction. Admin ChinaFestival, public custom-festival, and statutory/annual holiday-history pages use audited services that recheck the persisted ADMIN role while holding the User row lock.

A settings page render is a read, not a save: `CALENDAR_SETTINGS_ACCESSED` with `calendar.settings.read` records the year and whether a persisted settings row existed. `CALENDAR_SETTINGS_SAVED` remains exclusive to the PATCH mutation. When settings do not yet exist, the read returns documented defaults without creating or rewriting a row.

The catalog checker now validates the explicit Server Component sensitive-read inventory and its evidence paths. This is a targeted inventory of sensitive page reads, not a blanket audit of ordinary navigation or global public reference-data reads. Session resolution and non-sensitive static rendering remain documented exclusions.


The account settings Server Component is also a sensitive read: it exposes profile fields and the current session's device-binding state. It now appends `ACCOUNT_PAGE_ACCESSED` with the exact session ID and bounded device-status classification before rendering. Audit persistence failure blocks the page response. Global navigation's minimal session-principal resolution remains a non-sensitive authentication prerequisite and is not treated as a separate account-detail read.


### Privileged maintenance and control-plane audit

All repository scripts are now explicitly inventoried in `config/audit-operation-catalog.json`. Production-capable backup/restore, deployment, role provisioning, schema reset, seed, key-management, and sensitive database-inspection commands have stable operation keys but remain release debt until they emit trusted-actor start and terminal outcome records.

Backup, restore, schema reset, and database-role provisioning require an independent append-only control-plane audit sink because the target database ledger may be unavailable or being replaced. The detailed per-script dispositions and required evidence are maintained in `docs/security/maintenance-operation-inventory.md`. The strict release command `pnpm audit:check-operation-catalog:release` must remain a release gate; it intentionally fails while any production-capable maintenance operation is unverified.


The operation-catalog CI check also scans every Server Component page/layout for direct database query calls and requires those pages to appear in the sensitive-read inventory. The Ubuntu deployment entrypoint invokes the strict release check inside the built app container before starting PostgreSQL or applying migrations; unresolved maintenance audit debt therefore blocks deployment rather than being silently waived.


### Explicit outcome branch status

The API and Server Component catalogs now distinguish primary operation-key/event-path evidence from full outcome-branch evidence. All 48 current API/page entries remain `outcomeCoverageStatus=pending` until their applicable success, empty/not-found, invalid-input, authorization-denial, audit-failure/rollback, concurrency/replay and retry branches are covered by named automated tests. The strict release check rejects any pending outcome matrix. The branch-coverage plan is in `docs/security/audit-operation-branch-coverage.md`.


The Server Component inventory gate validates more than a page/evidence-file association: at least one evidence source must contain the stable operation key, every declared event type, and a concrete audit writer reference (`appendCalendarAuditEvent` or `authAuditEvent`). This prevents an inventory row from being marked verified merely because its operation key appears in a page or test fixture.


## 11. 统一授权审计执行管线与多阶段授权的审计要求（全模块强制）

本节与 `docs/architecture/unified-authorization-audit-execution.md` 配套，适用于所有模块和未来子应用。

审计不再由各子应用分别拼接鉴权调用和审计 writer；所有受保护入口通过统一 PEP SDK/Adapter，统一执行 Operation Catalog、授权阶段策略、审计事件契约和可靠写入。业务模块仍须提供 operationKey、资源语义及业务结果，不得省略领域完整性校验。

多阶段操作至少要能关联 PREPARE/Intent、RECHECK、STEP_UP、审批决定（适用时）、最终 COMMIT_GRANTED/拒绝、执行结果、过期/取消/重放拒绝和恢复事实。使用 intentId、decisionId、executionFenceId、eventId、operationKey、request/correlation ID 建立审计关联。每个阶段事件只记录严格 allowlist 字段；不得记录认证秘密、原始请求体、token 或敏感凭据。

PREPARE 不代表执行许可。多阶段高风险操作只有最终 COMMIT_GRANTED 能授权进入执行围栏。审计事件必须区分“授权通过”与“业务成功”：授权通过后业务失败仍需保留两个不同事实；拒绝不得被伪装为业务失败，业务回滚不得留下虚假的成功结果。

事务与存储沿用本文件既有规则：SSO 同库事务；子应用业务状态与本地 Outbox/Receipt 同事务；接收端幂等、重试、告警和恢复；审计数据库 runtime 身份不可修改/删除，永久保留并具备独立可恢复副本。不得因为引入 PEP 或 Intent 而弱化既有不可修改与覆盖完整性要求。

CI 必须证明多阶段状态机、COMMIT_GRANTED 唯一执行许可、撤权竞态、主体/tenant/resource 绑定、step-up、适用的审批主体分离、重放与幂等、业务事务/Outbox 原子性、事件完整性和审计故障 fail-closed 行为。该门禁是 SSO、Calendar 和未来每个模块的发布门槛。

### 3.6 G4 SSO ownership migration — implementation submitted, CI pending

- Canonical table definition is apps/sso/db/schema/auth-audit-event.ts. Root legacy code uses the explicit @carve-time/sso/db-schema export through lib/db/auth-audit-event.ts; no duplicate root Drizzle table declaration remains.
- Calendar writes use explicit INSERT INTO public."AuthAuditEvent" with bound parameters inside the caller's existing transaction. This is the ADR-037 §10 temporary exception and must exit at Stage 6/7 via Calendar Outbox → SSO audit receiver.
- Migration 0002 is additive and leaves all new columns NULL for historical rows. The workload actor identity and operation/run/invocation/attempt/schemaVersion fields have dedicated columns; operation/run and invocationId lookup, plus successful-run uniqueness, are database-enforced.
- CI seeds a legacy row after 0001 and before 0002, then verifies the row through sso_runtime after migration. This is the history-preservation acceptance, not a production-data migration claim.
- sso_runtime has SELECT/INSERT only on AuthAuditEvent and no privileges on other public business tables. calendar_runtime retains the approved temporary SELECT/INSERT exception. PUBLIC has no table privilege. Both identities have positive and negative PostgreSQL integration coverage.
- Current status is IMPLEMENTED / CI_PENDING until the exact PR Shared CI run passes. No Scheduler, OIDC adapter, Job, production SSO Pool activation, or legacy request cleanup removal is included.

### 3.7 First Shared CI result and correction (2027-01-01)

- PR Shared CI Run `53108928447` / Job `164458266917` completed migration baseline, pre-migration history seeding, SSO additive migration, historical preservation, calendar_runtime and sso_runtime ACL catalog checks, rollback/retry probe, and all PostgreSQL integration tests successfully.
- The only failed step was Next.js production build TypeScript validation: CI's generated `artifacts/drizzle-pre-sso.config.ts` used dot property access on `process.env`, triggering TS4111. The workflow-generated template is corrected to bracket access. Await a fresh Shared CI before marking the ownership package CI_VERIFIED.