# ADR-038：SSO rate-limit cleanup one-shot maintenance Job

- 状态：**G0 / G1 / G2 APPROVED AND DOCUMENTED；G3 IMPLEMENTED / CI_VERIFIED（SHA `14a523a76708e1665dc353e508f8bb9cf6ffa9b8`；PR Shared CI Run `53093019850` / Job `164408692932`）；G4 AuthAuditEvent ownership implementation CI_VERIFIED（SHA `fa33eaa9f169eddd067f41e26cf4eab25da3aaf3`；PR Shared CI Run `53117160387` / Job `164483937501`）**
- 适用范围：Stage 1 G4 / GOV-ARCH-010；未来 SSO-owned rate-limit maintenance Job
- 关联：ADR-037 §§4、5、12；ADR-033；ADR-005；GOV-ARCH-010；Blueprint §130.10.10–§130.10.11
- 决策边界：本文冻结目标所有权与一次性执行生命周期；不代表 Job、SSO schema/runtime ownership、scheduler、审计操作或生产运行已实现。

## 1. 背景与现状证据

当前 `lib/auth-rate-limit.ts` 以 PostgreSQL 原子 UPSERT 消费限流桶。每累计 100 次消费，仅当调用者传入的 database 对象严格等于 root `applicationDb` 时，模块级 `cleanupCounter` 才启动一次删除。删除条件为 `updatedAt < new Date(Date.now() - 48h)`；Promise detached、不等待，失败被吞掉。计数器依赖进程内请求量，多个 Web 实例各自独立，低流量实例可能长期不触发清理。

当前 21 个 Route Handler 调用方显式传递 transitional root executor。SSO schema projection 仍为空，`authRateLimit` 定义仍位于 root aggregate schema；SSO-owned runtime 仍处于测试准入状态。以上均是迁移前事实，不得将本 ADR 描述为已经完成 ownership migration。

## 2. G0 已批准的所有权与执行形态

1. `authRateLimit` 与其过期桶 retention cleanup 的最终 owner 为 **SSO**。
2. 由 Web/API 进程之外的外部 Scheduler 触发独立、一次性的 SSO maintenance Job；不依赖请求流量、进程内计数器或 Web 容器常驻。
3. Job 只使用 SSO-owned schema-scoped Drizzle runtime / Pool；Calendar 不运行、不拥有或代管此清理任务。
4. 每次 invocation 结束时必须关闭本次创建的 SSO Pool。
5. 不新增 shared server-runtime/database package，不引入 Redis，不建立第二套 Drizzle Kit migration authority。
6. 在 SSO ownership migration 与 runtime admission 完成前，legacy root executor / cleanup 行为保持原样；不得提前启用生产 App-owned Pool，不得让 legacy cleanup 与新 Job 未经协调地并行运行。

## 3. G1 冻结：一次性 Job 与 Pool 生命周期

### 3.1 Invocation 边界

- 一次外部调度触发对应一个独立 Job process 和一次 invocation；进程不常驻、不自行安排下一次运行。
- 启动时先完成环境、数据库目标与 Pool 参数校验，再创建 Pool。Pool 创建失败时传播原始创建错误；不得重试或创建替代 Pool。
- 每次 invocation 最多创建一个 SSO Pool 和一个绑定 SSO-owned schema 的 Drizzle client；SSO Pool `max=3`，沿用已批准的 SSO 连接预算。不得创建 root aggregate Pool、Calendar Pool 或第二个临时 Pool。
- Pool 创建后，无论清理成功、失败或收到取消信号，都必须且只调用一次 Pool close；关闭必须被 await。不得在 close 失败后重试、重建 Pool 或吞掉错误。
- Job 不得导入 Calendar 私有 schema/client/service，不得通过 root aggregate schema 绕过 SSO ownership。

### 3.2 清理操作

- 每次 invocation 执行且等待一个有界、单条 PostgreSQL DELETE statement；不使用 detached Promise，不把清理错误降级为 best-effort 成功。
- 保留现有 48 小时 retention 语义：仅删除 `updatedAt` **严格早于**本次 invocation cutoff 的桶；恰好等于 cutoff 的记录不得删除。
- G1 初始合同曾暂定使用应用 UTC wall-clock `Date.now() - 48h`；该临时约定已被用户批准的 G2 §6.5 明确取代。最终实现必须在已取得 transaction-scoped advisory lock 的清理事务中读取一次 PostgreSQL `clock_timestamp()`，以 DB time − 48h 形成 cutoff；不得使用应用 host clock 或 transaction-start `NOW()`，同一 DELETE 只使用该 cutoff。
- G1 保留单条 DELETE，不做分批、分页或跨批次 checkpoint；该 statement 的失败不得报告成功。若未来规模证据要求分批，必须在 G2 重新评估原子性、恢复和审计语义。
- 清理不是授权判定。Job 失败不得改变限流请求的 fail-closed 行为，也不得删除 48 小时以内的桶或其他数据。

### 3.3 Pool 关闭与成功判定

- 仅当清理 statement 成功且 Pool close 成功，invocation 才能以成功状态和 exit code 0 结束。
- 清理失败但 Pool close 成功：向调用者传播原始清理错误，exit code 非零。
- 清理成功但 Pool close 失败：向调用者传播原始 Pool close 错误；该错误是 terminal failure，exit code 非零。
- Pool 创建成功后，清理失败与 Pool close 同时失败：抛出 `AggregateError`，按 `[cleanupError, closeError]` 顺序包含两个原始 Error 对象，并以 cleanupError 为 cause；不得丢弃任一错误。该组合仍是 terminal failure，exit code 非零。
- Pool 尚未创建成功时，不存在可关闭的 Pool；创建错误原样传播。
- 顶层 CLI 只能在所有必要清理/close 流程结束后设置非零退出状态；不得使用提前终止进程的方式跳过 `finally` / Pool close。

## 4. G1 冻结：取消、超时与终止

1. Job 必须具有有限的执行时限；具体数值由部署配置提供，不能使用无界运行。平台硬终止时间必须为 statement timeout 与有界 Pool shutdown 留出 grace period。
2. 收到 SIGTERM / SIGINT 时设置取消状态，不再开始尚未开始的清理 statement。若 statement 已开始，不得与其并发调用 Pool close；必须先等待该 statement 成功或失败/超时，再进入 Pool close。
3. 即使正在执行的 DELETE 在取消信号后完成，invocation 仍按 cancelled 以非零终态结束；下次外部 invocation 可重新评估同一过期谓词。取消不是成功信号。
4. 数据库 statement timeout、连接超时或平台执行超时均为失败，不做进程内重试；只要进程仍可执行 finally，就必须 await Pool close。
5. 平台强制 kill / 断电等无法执行 finally 的情况不承诺 Pool close；此类 invocation 不得报告成功。进程被强制终止后的重新调度与次数限制属于 G2 外部 Scheduler 合同。
6. 取消/超时错误与清理错误、Pool close 错误同时发生时，必须保留所有已观察到的原始错误；多个失败以确定顺序的 `AggregateError` 传播，不能以取消信号覆盖数据库或 close 错误。

## 5. G1 明确禁止

- Web/API 请求路径中的 `cleanupCounter`、timer、detached cleanup Promise 或隐式后台任务。
- Job 内部自动重试、Pool close 重试、Pool 重建或 fallback 到 root/Calendar runtime。
- 在未完成 SSO ownership migration 前运行生产 Job。
- Job 与 legacy root cleanup 未经受控切换而并行运行。
- 把 Job 的普通日志当作持久化 AuditEvent，或在 G2 未批准前自行增加 audit event / operation key。
- 将本合同视为已实现、已部署或已通过 runtime CI。

## 6. G2 已批准：Scheduler、审计、并发、重试与数据库时钟合同

用户于 2027-01-01 批准本节全部设计边界。G2 仅冻结合同和后续准入要求，不代表 Scheduler、Worker、审计 schema、migration、operation catalog entry 或生产 runtime 已实现。

### 6.1 Scheduler workload identity

1. 外部 Scheduler 必须以短期 OIDC workload identity 触发 Job；不得使用静态共享 bearer secret、匿名触发或由请求方自行声明 actor。
2. Job 在创建 SSO Pool 前验证 OIDC token 签名，并校验配置的 trusted issuer、精确 audience、允许的 subject、有效期（`exp` / `nbf`）及必要的时钟有效性。issuer、audience、subject allowlist 来自受控部署配置，不接受调用方覆盖。
3. 审计 actor 从已验证的 `(issuer, subject)` 派生，使用明确的 workload actor 类型；不得伪造为 User、Session 或管理员。原始 token、Authorization header、签名材料和环境变量不得进入日志或审计 metadata。
4. 当前仓库未选定具体 Scheduler / 云厂商；本 ADR 冻结 provider-neutral OIDC 信任合同，不提前绑定平台实现。OIDC 验证失败是永久性安全失败，不执行数据库清理。

### 6.2 Audit operation 与事务语义

1. 固定 operation key：`maintenance.authratelimit.cleanup`。该操作必须登记在版本化 maintenance operation inventory 和 canonical audit operation catalog；目录发现/检查范围必须覆盖 `apps/sso` 中的 app-owned maintenance entrypoint，不能只发现 root `scripts/`。
2. 定义受控事件阶段：`STARTED`、`SUCCEEDED`、`FAILED`、`SKIPPED_OVERLAP`。它们是同一 operation 的受控事件语义；具体 canonical eventType 常量、schema version 与 migration 在后续实现准入中按本合同落地，不得由实现者临时拼写或绕过 catalog。
3. 每个 Scheduler run 有稳定 `runId`；每次实际进程尝试有唯一 `invocationId` 与单调 attempt number。actor、operation、run、invocation、attempt、结果码、cutoff 和删除数量必须可追溯。审计字段采用显式 schema/列与 metadata allowlist，不允许任意 JSON。
4. `STARTED` 事件必须在 OIDC identity validation 与 SSO Pool 成功创建后、DELETE 之前持久化并提交；写入失败时不得执行 DELETE，并按 G1 生命周期合同 await 关闭已创建 Pool。后续清理事务必须先取得数据库单飞锁，再执行删除；`SUCCEEDED` 事件与 DELETE 在同一 PostgreSQL 事务中提交，审计写入失败必须回滚 DELETE。
5. 若取得锁后清理失败，回滚清理事务，再用独立事务追加 `FAILED` 终态事件。若无法写入失败事件，原始业务失败仍必须传播，且该 run 保留可见的未完成 `STARTED` 记录；审计失败不能覆盖原始错误。若清理、失败审计和 Pool close 同时失败，必须以确定顺序的 AggregateError 保留全部原始错误。
6. 无法取得单飞锁时，不执行 DELETE；追加 `SKIPPED_OVERLAP` 终态记录并正常关闭 Pool，返回非失败的 skipped 结果。若该事件写入失败，invocation 失败。
7. 审计事件必须追加写入；runtime 不得 UPDATE / DELETE / TRUNCATE 审计记录。成功终态与清理同事务；审计故障不得被吞掉或以普通日志替代。

### 6.3 跨 invocation 单飞、重复触发与幂等

1. Scheduler concurrency limit 固定为 1，并配置为不排队执行重叠 invocation；若平台语义无法提供严格 no-queue 行为，数据库锁仍是权威防线。
2. Job 在实际 DELETE 所在的 PostgreSQL transaction 中使用固定、命名空间隔离的 `pg_try_advisory_xact_lock`。不得使用 session-scoped advisory lock；transaction-scoped lock 与 PgBouncer transaction pooling 兼容。锁常量由 operation 定义，不能来自调用方输入。
3. advisory lock 覆盖“检查已完成 run、读取 cutoff、DELETE、写入 SUCCEEDED”这一事务范围。锁冲突时写入 `SKIPPED_OVERLAP`，不等待锁、不执行第二个清理事务。
4. Scheduler 重试必须沿用同一个稳定 `runId`，每次进程尝试使用新 `invocationId`。持久化层必须对同一 operation/run 的成功终态实施唯一性约束；若前一次实际已提交成功但 Scheduler 未收到响应，后续 attempt 检测到既有成功终态后以幂等成功结束，不再次删除或产生第二条成功终态。不同 run 的 invocation 仍由 advisory lock 排斥并发。
5. G4 schema/migration 必须为 workload actor、operation key、runId、invocationId、attempt 和幂等约束提供可验证的持久化表示；不得仅依赖 JSON metadata 查询实现唯一性。

### 6.4 外部重试与结果分类

1. Job 内部不重试；Pool 创建、DELETE、Pool close 均不得由 Job 自行 retry / recreate。
2. 外部 Scheduler 最多执行 **3 次总尝试（首次执行计入）**；attempt 共享 runId、使用独立 invocationId。退避采用有界指数增长并加入 jitter；具体时间间隔由部署适配配置给出并受 Job / Scheduler 总时限约束。
3. 仅对暂时性基础设施故障自动重试，例如连接建立失败、可恢复的数据库连接中断、statement/platform timeout 或进程中断。OIDC 身份验证失败、配置错误、operation/schema 未登记、metadata schema 拒绝及审计权限/策略错误属于永久性失败，不自动重试。
4. `SKIPPED_OVERLAP` 与已成功 run 的幂等重放属于非失败结果，不触发 Scheduler retry。耗尽 3 次尝试仍未成功时告警，并保留 run 的未完成/失败证据；人工重放必须显式创建新的 runId 并留下可信操作记录。

### 6.5 PostgreSQL 时钟与 48 小时 cutoff

1. G2 明确取代 G1 暂定的应用 UTC wall-clock cutoff：权威时钟为 PostgreSQL `clock_timestamp()`。
2. 在已取得 advisory lock 的清理事务中读取一次 `clock_timestamp()`，以该值减去 48 小时形成本 invocation cutoff；同一事务的 DELETE 仅使用该 cutoff，不在批次、行或重试中重新计算。
3. 保留严格边界：仅删除 `updatedAt < cutoff`；`updatedAt = cutoff` 必须保留。数据库时间读取、cutoff 计算与边界测试必须覆盖时钟偏差和精确相等场景。
4. 不使用应用主机时钟决定清理资格；不把 `NOW()` 的 transaction-start 语义误称为 wall clock。清理时间由 PostgreSQL `clock_timestamp()` 权威确定。

### 6.6 规模、单语句与批次策略

1. 保留单条、await 的 PostgreSQL DELETE；G2 不引入批次、分页、checkpoint 或后台队列。
2. G4 验收必须在隔离 PostgreSQL 中以代表性桶数量测量 statement duration、affected-row count、锁等待/阻塞影响、连接占用和失败回滚；测试数据规模与结果必须记录。
3. 只有实际测量证明单条 DELETE 不满足有界执行时间或可接受锁影响时，才重新开启批次设计；任何批次化必须另行评审事务、幂等、审计、重试和部分恢复语义，不能在实现时自行改变。

### 6.7 超时与关闭配置关系

1. connection timeout、statement timeout、Job hard timeout、Scheduler invocation deadline 和 Pool shutdown grace period 均必须有限且显式配置。
2. statement timeout 必须小于 Job hard timeout；Job hard timeout 必须为 statement 结束、错误/审计处置和 Pool close 留出 shutdown grace period；Scheduler deadline 必须覆盖单次 Job hard timeout 与平台调度开销。
3. 平台强制终止时限必须大于数据库 statement timeout 加上有界 shutdown grace period，并保留必要安全余量。所有配置必须在 G4 部署适配中给出数值、校验不等式和超时注入测试；G2 不臆造跨平台统一秒数。
4. 任何超时都不得使 Job 报告成功；取消、超时、清理、审计和 close 的多重错误必须按 G1/G2 确定顺序保留。

### 6.8 G2 对后续准入的约束

- G3 必须增加 OIDC trust 正/负 fixtures、operation catalog / maintenance inventory coverage（含 app-owned entrypoint）、workload actor 与 metadata allowlist、STARTED/terminal 审计原子性、审计故障 fail-closed、advisory lock 并发/重复 run 幂等、重试分类、PostgreSQL 精确 cutoff 和 timeout-order 静态/集成门禁。
- G4 必须先完成 SSO schema/runtime ownership migration 与相应审计 schema/migration，再实现 Scheduler adapter 和 one-shot Job；受控切换前不得运行新 Job 或移除 legacy cleanup。
- 当前 operation catalog、AuthAuditEvent actor 字段与 SSO schema/runtime 均未完成上述扩展；本 ADR 的批准不允许提前创建 migration、Job、Scheduler 或生产运行配置。
## 7. G3 / G4 准入与迁移顺序

- G3 必须对静态所有权、单次 invocation、Pool max=3、无 root/Calendar fallback、await cleanup、所有路径 await close、close terminal failure、无内部 retry/recreate、错误保留、signal/timeout 与退出状态建立正向/负向门禁。
- G3 还必须验证 Web/API 路径不再含请求驱动清理逻辑；但该门禁启用与移除旧逻辑的时点必须与真实 ownership migration 同一受控切换，不得提前破坏现有行为。
- G4 先完成 SSO schema/runtime ownership migration 与真实 PostgreSQL lifecycle/close-failure 测试，再实施独立 Job；切换时原子地停用旧请求路径 cleanup，确认不存在双重 owner。
- G1/G2/G3 完成前，不创建可执行 Scheduler、Job、audit event/schema、migration 或 production runtime activation；G3 允许登记明确标记为 planned 的目录记录。


### 7.1 G3 静态准入合同（ADR-038）

G3 只验证本 ADR §6 的批准合同在权威文档、维护操作清单与机器可读 catalog 中一致、完整；不得将文档门禁描述为真实运行时证明。策略必须逐项覆盖：

- OIDC：短期 workload token 的签名、trusted issuer、精确 audience、subject allowlist、`exp` / `nbf` 和可信配置来源；actor 只能从已验证 issuer/subject 派生为 workload actor，禁止调用方自报 User/admin actor。
- Audit：固定 operation key `maintenance.authratelimit.cleanup`；四种阶段 `STARTED`、`SUCCEEDED`、`FAILED`、`SKIPPED_OVERLAP`；STARTED 在 DELETE 前提交；DELETE 与 SUCCEEDED 同事务；失败回滚后独立写 FAILED；审计失败 fail-closed；只允许 runId、invocationId、attempt、result、cutoff、deletedCount 等明确白名单字段。
- Catalog：版本化 canonical catalog 必须有独立 planned SSO maintenance operation 记录，标记 `owner=sso`、`implementationStatus=planned` 和未来 `apps/sso` entrypoint；该记录不得伪装成已存在的脚本或已验证运行实现。maintenance inventory 必须与之同键、同入口、同状态。
- 并发与幂等：Scheduler concurrency=1/no queue；transaction-scoped `pg_try_advisory_xact_lock`；同一 runId 跨重试稳定、invocationId 每次唯一；同一 operation/run 成功终态唯一；overlap 不执行 DELETE。
- Retry：最多三次总尝试、仅暂时性基础设施故障重试；OIDC/config/catalog/schema/audit-policy 永久错误不重试；Job 内无重试。
- 时间与规模：取得锁后只读取一次 PostgreSQL `clock_timestamp()`；48h cutoff 严格 `updatedAt < cutoff`；保留单条 DELETE，规模测量属于 G4。
- Timeout：connection、statement、Job hard timeout、Scheduler deadline、shutdown grace 均有界；校验 ADR §6.7 的顺序关系；具体数值只由 G4 部署适配提供。
- G3 fixtures 必须包括完整合同正向样本、每条必需条款独立删除、catalog/inventory 缺失或错配、OIDC/audit/lock/retry/cutoff/timeout 条款缺失，以及把 G4 行为错误标记为 G3 已实现的负向样本；策略模块 100% line/branch/function coverage，接入现有 Shared CI。

G3 不创建真实 SSO maintenance entrypoint、Scheduler、Job、audit event schema、migration 或运行配置；不执行 OIDC 验证、PostgreSQL 锁/DELETE、实际重试或 timeout 注入。G4 仍必须完成真实 schema/runtime ownership migration 和运行时验收后，才能部署并受控切换。

## 8. 状态

- G0：APPROVED / DOCUMENTED；外部 Scheduler + SSO-owned one-shot Job 的目标所有权已批准。
- G1：APPROVED / DOCUMENTED；单次 invocation、SSO Pool 生命周期、48h cleanup await、terminal failure、close error preservation、cancellation / timeout / exit semantics 已冻结。
- G2：APPROVED / DOCUMENTED；OIDC workload identity、maintenance audit operation、transaction-scoped advisory lock、run/invocation 幂等、3 次外部尝试、PostgreSQL `clock_timestamp()`、单条 DELETE 规模验证与 timeout ordering 已冻结（§6）。
- G3：IMPLEMENTED / CI_VERIFIED；静态准入策略、正向/逐条负向 fixtures 与现有 Shared CI 门禁已通过精确 HEAD 的 PR Shared CI（SHA `14a523a76708e1665dc353e508f8bb9cf6ffa9b8`；PR Shared CI Run `53093019850` / Job `164408692932`（49 个主步骤全部成功））。
- G4：IN_PROGRESS；AuthAuditEvent canonical SSO schema、additive migration、双 runtime ACL、root compatibility adapter、Calendar raw-SQL transition writer 与历史行验收已实现并通过隔离 CI；Worker/OIDC 源码、审计/并发/超时静态合同及隔离 PostgreSQL runtime 测试已通过 CI；central `sso_request_runtime` consumer cutover 已按 §16 单独批准并通过 CI。真实外部 OIDC/JWKS 信任、Scheduler provider adapter、生产凭据/PgBouncer、生产 Worker/Scheduler 启用、cleanupCounter/Calendar ACL 所有权原子切换及 Stage 10 真实运行验收仍未完成。


## 9. G4 ownership decision — existing AuthAuditEvent remains one SSO-owned ledger

用户于 2027-01-01 批准以下 G4 所有权决策：

1. **SSO 是现有 `public."AuthAuditEvent"` 的唯一领域 owner。** AuthAuditEvent 的唯一领域 owner 为 SSO。继续使用同一物理表、同一主键空间和现有历史记录；不得新建平行审计表、复制历史行、重建/替换原表或改写既有事件。
2. **SSO runtime 使用独立数据库身份 `sso_runtime`。** 在 G4 受控迁移中，为该身份配置最小权限，使其能够查询和追加统一审计记录；runtime identity 不获得表 owner、DDL、UPDATE、DELETE 或 TRUNCATE 权限。
3. **Calendar 仅保留 Stage 1 G4 过渡访问。** 在同一物理 PostgreSQL 过渡期，`calendar_runtime` 继续保留现有受限 `SELECT` / `INSERT` 能力，以支持 ADR-037 §10 已批准的 Calendar 业务事务内审计追加；不得获得 UPDATE、DELETE、TRUNCATE、DDL 或 ownership 权限。
4. **审计表继续 append-only。** 对 `PUBLIC`、`sso_runtime`、`calendar_runtime` 均不得开放 UPDATE、DELETE、TRUNCATE；运行时只允许明确授权的 SELECT / INSERT。审计写入失败继续遵守调用方既定事务 rollback / fail-closed 语义。
5. **迁移必须保留数据。** 使用唯一 root Drizzle Kit migration stream 执行前向、增量式 schema/ACL 迁移；保留全部既有行、ID、事件类型、结果、metadata 与 createdAt。G2 要求的 workload actor、operation key、runId、invocationId、attempt 必须以可约束、可查询的持久化字段表达，不能只放入 JSON metadata；具体列名、类型、索引和约束由 G4 schema implementation 根据完整消费者/查询证据确定。
6. **Drizzle 定义只有一个 canonical owner。** AuthAuditEvent 的权威 schema 定义归 SSO；不得在 SSO 与 Calendar schema projection 中重复声明同一张表。过渡期 root compatibility 的具体引用方式必须满足现有 G3 import-boundary gate，不能通过跨 app 私有源码导入绕过边界。
7. **过渡权限有明确退出条件。** Stage 6/7 物理数据库分离时，Calendar 必须移除对该表的直接 SELECT / INSERT，改为 Calendar-owned Outbox 与 SSO audit receiver；在 receiver、幂等投递、重试/恢复和 fail-closed 验收完成前，不得提前撤销现有过渡路径或造成审计丢失。

本决策只批准领域 owner、同表保留、数据库身份与过渡 ACL 边界；**不表示** `sso_runtime` role/ACL、schema projection、migration、workload actor columns、Scheduler adapter、maintenance Job 或生产 App Pool 已实现。G4 必须先完成源码消费者与 ACL 证据审查、向前迁移及真实 PostgreSQL 正/负向验收；不得因此提前启用生产 App Pool、并行启用新 Job 或移除 legacy request-path cleanup。


## 9.1 G4 当前源码消费者与 ACL 证据审查（source baseline `c88a7c164bbae0170009bad4e2b0a1542588524a`）

本节记录已批准 ownership decision 的当前实现证据；不把批准等同于实现。

- 当前唯一 canonical Drizzle 定义仍位于 `lib/db/schema/auth-security.ts`，表有 8 列：`id`、nullable `userId/sessionId/deviceId`、`eventType`、`result`、`metadata`、`createdAt`；索引为 `(userId, createdAt)` 与 `(eventType, createdAt)`。SSO schema projection 仍为空，Calendar projection 也未声明该表。
- 当前生产 writer 源文件共 19 个：SSO 域 18 个（`lib/session.ts`、`lib/security/auth-persistence.ts`、`login-audit.ts`、`device-enrollment.ts`、`opaque-login-state.ts`、`opaque-registration.ts`、`opaque-account-recovery-email.ts`、`opaque-recovery-registration.ts`、`opaque-recovery-code-consumption.ts`、`opaque-recovery-code-store.ts`、`opaque-account-recovery-completion.ts`、`password-change.ts`、`password-reset-consumption.ts`、`password-reset-request-audit.ts`、`account-devices.ts`、`account-page-audit.ts`、`account-profile-audit.ts`、`account-registration.ts`）；Calendar 域 1 个（`lib/security/calendar-audit.ts`），由 `lib/calendar-drizzle.ts` 与 `lib/calendar-version-drizzle.ts` 调用。
- `opaque-account-recovery-completion.ts` 在其业务事务内使用显式参数化 SQL INSERT；其余已识别 writer 使用 Drizzle insert。迁移/重构不得只检查 ORM AST 而漏掉 raw SQL。
- 事务语义并非统一：登录成功、设备/会话撤销、设备 enrollment、OPAQUE 状态转换、密码变更/重置、账户资料和 Calendar 业务操作保留各自的事务原子性；`login-audit.ts` 的 LOGIN_FAILURE 是显式 best-effort，失败会记录受限错误名并返回 null。必须逐 writer 保留既有语义，不可一概改成同一种 fail-closed wrapper。
- 当前 bounded production-reader review 未发现业务 Route Handler、页面或服务直接查询审计表；业务服务主要追加。读取发生在测试中，用于断言事件、actor/session/device、metadata 和 rollback。未发现生产 audit query API/UI 或 retention/export consumer；此类治理查询不属于本 G4 迁移。
- Catalog 当前为 39 API entries（39 个 implementation verified、39 个 outcome coverage pending）、9 个 Server Component sensitive reads、57 个 maintenance script entries；`maintenance.authratelimit.cleanup` 是唯一 planned maintenance operation。operationKey 当前存在于严格 metadata envelope，不是独立列。
- 测试基线包括 24 个 rollback-helper PostgreSQL integration suites 与 4 个 HTTP suites。普通事务测试通过 owner DB 的外层事务 rollback；并发/跨连接与 HTTP suites 是显式例外。测试 helper `deleteUserFixtures` 故意不删除 AuthAuditEvent，测试审计行保留；临时故障注入 trigger 由 migrator 在测试环境创建，并由 runner 清理。不可变性测试以 `calendar_runtime` 验证 SELECT/INSERT 成功、UPDATE/DELETE/TRUNCATE 与 DDL 失败。
- 当前 ACL 仍以 `calendar_migrator` 为表 owner；角色 provisioning 只创建 `calendar_migrator` 与 `calendar_runtime`；`0001_audit_ledger_runtime_acl.sql` 只给 `calendar_runtime` SELECT/INSERT，ACL catalog gate 也只验证该角色。尚无 `sso_runtime` role、grant/revoke、专属连接配置或真实正负向测试。SSO runtime 仍 test-only，使用通用 `DATABASE_URL`；SSO schema projection 仍为空。
- 当前 Drizzle baseline 用于空库初始化；不能把它当成既有数据库的历史迁移。现有表的 ownership/actor-field 变更必须通过唯一 root Drizzle Kit stream 的 forward-only additive migration 完成。既有行的 ID、eventType、result、metadata、createdAt 必须原样保留；旧记录缺少 workload actor/run 字段时不得伪造回填值。不得增加物理 FK。
- Calendar 过渡 writer 目前仍导入 root aggregate schema 并接受 root transaction。受控迁移时必须按 ADR-037 §10 改为 Calendar 事务内显式限定、参数化 INSERT；不能导入 SSO 私有 schema/client，也不能在本阶段撤销 Calendar SELECT/INSERT。Stage 6/7 才退出该例外并切换 Outbox → SSO receiver。
- `account-registration.ts` 当前仍在同一 root transaction 写 User、CalendarSettings 与 USER_REGISTERED；ADR-037 已批准同步可恢复 saga，但该源码仍未迁移。不得把当前跨域事务误记为已实现 saga。

**审查结论：** 已形成 AuthAuditEvent 当前 writer、事务语义、测试保留行为、生产读侧、canonical schema、迁移 authority 与 ACL 缺口的证据基线。目标 owner APPROVED；schema projection、sso_runtime、ACL migration、writer/runtime 切换与历史行正负向验收仍 NOT_IMPLEMENTED。下一完整实现包须将 additive migration、单一 SSO schema 定义、role provisioning/ACL/catalog checks、Calendar 过渡 raw SQL writer、全部受影响测试和历史行 preservation acceptance 聚合交付；不得先拆出小型权限 PR 或先切换任何生产消费者。

## 10. G4 AuthAuditEvent ownership implementation package — CI_VERIFIED (2027-01-01)

本实现包按 §9 用户批准的同表所有权与兼容边界落地，状态为 IMPLEMENTED / CI_PENDING，不得在 Shared CI 完成前标记 CI_VERIFIED：

1. apps/sso/db/schema/auth-audit-event.ts 是唯一 Drizzle AuthAuditEvent 表定义；apps/sso/db/schema/index.ts 将其纳入 SSO schema。@carve-time/sso/db-schema 是明确公开的只读 workspace 子路径。
2. Root legacy SSO writers 通过 lib/db/auth-audit-event.ts compatibility adapter 使用该公开导出；不再在 root aggregate schema 重复声明该表，不通过相对路径或 alias 导入 SSO 私有源码。根 package 对 SSO workspace package 的依赖是用户明确批准的例外边界。
3. Calendar calendar-audit.ts 使用显式 INSERT INTO public."AuthAuditEvent" 与 Drizzle sql 参数绑定，并继续使用调用方原业务事务；不导入 SSO schema/client/service。
4. Migration 0002_sso_auth_audit_ownership 在既有唯一 root migration stream 中仅追加 nullable workload columns：actorType、actorIssuer、actorSubject、operationKey、runId、invocationId、attempt、schemaVersion；附带 workload identity / execution tuple constraints、operation/run lookup index、invocationId lookup index 与成功终态唯一索引。历史行不回填。
5. sso_runtime 作为独立 LOGIN / NOINHERIT 角色由 role provisioning 创建；对 AuthAuditEvent 只授予 SELECT / INSERT，不授予其他 public 表权限、DDL 或 owner membership。calendar_runtime 保留 Stage 1 G4 临时 SELECT / INSERT。PUBLIC 对该表无任何权限。
6. CI 在应用 0002 前，先应用既有 0000 / 0001，以 Calendar runtime 写入一条旧格式历史行；迁移后使用 sso_runtime 验证原字段值不变且全部新增列为 NULL。两种 runtime identity 均有 PostgreSQL 正向 INSERT/SELECT 与负向 UPDATE/DELETE/TRUNCATE/DDL 验收。
7. 该包不启用生产 App Pool，不将现有 root SSO service 切换到生产 SSO pool，不实现 Scheduler/OIDC/Job，不移除 cleanupCounter / legacy request-path cleanup；G4 的完整 runtime admission 与受控 cutover 仍未关闭。


### 10.1 Exact Shared CI acceptance

Exact implementation commit `fa33eaa9f169eddd067f41e26cf4eab25da3aaf3`; PR Shared CI Run `53117160387` / Job `164483937501` completed successfully (all 103 workflow steps completed; no failed steps). Verified gates include Typecheck, migration baseline, pre-0002 legacy history seed, 0002 additive migration, historical AuthAuditEvent preservation, dual-runtime ACL catalog and PostgreSQL positive/negative tests, rollback/retry probe, unit/PostgreSQL integration tests, and Next.js production build.

本次 CI 关闭 §10 所列 AuthAuditEvent ownership implementation package 的 CI_PENDING 状态。它不关闭 ADR-038 G4 全部工作：OIDC token 实际验证、advisory-lock SQL、Scheduler/Job runtime、维护任务故障注入、规模/timeout 实测和受控 cleanup cutover 仍未完成；旧 request-path cleanup 保持运行，生产 App Pool 不启用。


### 10.2 Canonical AuthAuditEvent declaration enforcement (source correction; CI_VERIFIED)

A post-implementation source review found that `lib/db/schema/auth-security.ts` still contained a second legacy `pgTable("AuthAuditEvent", ...)` declaration even though the SSO-owned canonical table and public compatibility adapter had been added. This contradicted §9 item 6 and §10 items 1–2. The correction removes only that duplicate declaration, keeps the unrelated RecoveryChallenge / SecureChannel / AuthRateLimit definitions in place, and re-exports the same SSO-owned table object from the root aggregate schema through `@carve-time/sso/db-schema`. The root compatibility adapter continues to use that public subpath.

The existing Drizzle ownership gate now reads the five relevant source files and enforces: zero root declarations, exactly one SSO declaration, SSO runtime projection inclusion, and public-subpath exports from both root compatibility surfaces. Positive and negative policy fixtures cover duplicate, missing, private-path, and incomplete-projection cases. This is a source/schema ownership correction only: no table, migration, ACL, route, runtime consumer, Scheduler, Worker, or production cutover behavior changes. Exact PR Shared CI is required before marking this correction CI_VERIFIED.

## 11. 全项目真实运行验收统一后置的适用修订（2027-01-01）

用户批准将真实运行验收统一留到阶段 10。故本 ADR 原 §§6.6、6.7、6.8、§7 与 §8 中要求在当前 G4 完成真实 PostgreSQL 并发/锁竞争、OIDC/JWKS 实际联调、故障注入、规模/timeout 实测或部署运行验收的条款，均调整为最终验收债务，不再作为当前 G4 阶段关闭的前置条件。当前 G4 必须交付 Worker/OIDC 源码、schema/ACL 与静态契约、审计 metadata allowlist、操作目录和治理追踪；允许静态、类型、unit/fixture 等非真实环境检查。真实 OIDC/JWKS、数据库并发与 advisory-lock 竞争、真实 DELETE/回滚、运行时故障注入、规模/timeout 实测、Scheduler 调度与部署运行验证均标记 DEFERRED_TO_STAGE_10。Worker operation catalog 的 implementationStatus 保持 planned，直到最终真实运行验收全部完成；源码存在或静态 CI 通过均不得提升状态。旧 request-path cleanup 与生产 App Pool 仍按既有受控切换边界保持不变。


## 12. G4 source/static contract acceptance evidence (2027-01-01)

PR #74 HEAD `1b50baefa3205bcb0392f1dcf89d6d60846de7c3` passed Shared CI Run `53135167200` / Job `164540293046` (61/61 steps). This verifies the Worker/OIDC source contract, strict type checks, audit metadata/catalog coverage, schema ownership, ACL/migration assertions, static policy coverage, existing unit/PostgreSQL integration tests, and production build. The maintenance operation remains `planned`; no live Worker or Scheduler was started. Real OIDC/JWKS provider exchange, Worker invocation, concurrent cleanup/advisory-lock contention, actual DELETE/rollback/audit atomicity, scheduler retry/cancellation/timeout, Pool shutdown failure injection, representative scale/timeout, and deployment/runtime acceptance remain `DEFERRED_TO_STAGE_10`.


## 13. G4 request-path rate-limit runtime identity separation (2027-01-01)

用户明确批准将请求路径与维护 Worker 使用的 PostgreSQL identity 分离：

1. 新增独立 LOGIN / NOINHERIT 角色 `sso_request_runtime`，仅供请求路径原子消费 `AuthRateLimit` bucket；不得复用维护 Worker 的 `sso_runtime` 凭据。
2. `sso_request_runtime` 仅获得当前 `consumeAuthRateLimitBucket()` UPSERT 所需列级权限：SELECT(`key`, `count`, `windowStartedAt`)、INSERT(`key`, `count`, `windowStartedAt`, `updatedAt`)、UPDATE(`count`, `windowStartedAt`, `updatedAt`)。不得授予 DELETE、TRUNCATE、REFERENCES、TRIGGER、表级 SELECT/INSERT/UPDATE、其他 public 表权限、sequence 权限、DDL、owner membership 或角色继承。
3. 维护身份 `sso_runtime` 不扩大权限，继续仅承担已批准的 Worker 维护能力：AuthRateLimit DELETE + SELECT(`updatedAt`)；AuthAuditEvent 维持独立 append/read ACL。请求身份不得获得 AuthAuditEvent 权限。
4. 当前 21 个请求路由（33 次 rate-limit 调用）继续由 transitional `calendar_runtime` 执行；本次仅建立请求身份与精确 ACL，不切换 route consumer、不启用生产 App-owned Pool、不移除旧 `cleanupCounter`。全部 consumer 迁移并完成单独的 runtime/cutover admission 后，才可撤销 Calendar 对 AuthRateLimit 的过渡权限。
5. 角色 provisioning、唯一 root Drizzle ACL migration、CI PostgreSQL positive/negative privilege check 与实际 UPSERT probe 构成当前 G4 静态/隔离环境交付。真实部署凭据、生产请求池 admission、并发/故障恢复与部署运行验收仍遵循全局规则延期至 Stage 10。

此决策只建立职责隔离和最小权限，不代表请求路径已经切换到新身份，也不代表维护 Worker/Scheduler 已启动。


### 13.1 Request-path identity implementation evidence (2027-01-01)

The approved `sso_request_runtime` role, migration `0004_sso_request_rate_limit_acl.sql`, exact column-level ACL catalog assertions, and rollback-contained PostgreSQL UPSERT / DELETE-denial probe passed on combined PR #72 HEAD `e2bbb18e7fd33c4c4b56cf645419bbc4614e9e5f`. Push CI Run `53156158041` succeeded; authoritative PR Shared CI Run `53156165366` / Job `164606125898` completed successfully, including TypeScript, Drizzle migration/baseline/history, ACL checks, Unit/PostgreSQL integration tests, and production build. This evidence verifies the static and isolated PostgreSQL contract only. The 21 request routes / 33 calls remain on transitional `calendar_runtime`; no route cutover, Calendar privilege revocation, production SSO App Pool, Worker or Scheduler activation is authorized. Real deployment and runtime acceptance remains `DEFERRED_TO_STAGE_10`.


### 13.2 Corrected governance-matrix and combined-head CI evidence (2027-01-01)

The exact combined PR #72 HEAD `a9da47a7e0808bdfdb176dd3f028ebd378db7ac6` passed Push CI Run `53157605943` and authoritative PR Shared CI Run `53157610277` / Job `164610672147` (117 steps completed, no failures). The run verified the corrected six-cell Stage 1 G4 matrix row, governance and asset ownership gates, route type generation, TypeScript checks, Drizzle baseline/migration/history, AuthAuditEvent and rate-limit runtime ACLs, the isolated `sso_request_runtime` UPSERT / DELETE-denial contract, unit/PostgreSQL integration tests, and Next.js production build. This confirms the CI/static and isolated-test contract only. It does not authorize the 21 request routes / 33 calls to cut over, removal of legacy `cleanupCounter`, Calendar privilege revocation, production Pool/Worker/Scheduler activation, or real runtime acceptance; those remain subject to their separately approved gates and Stage 10 deferral.


## 14. SSO request-rate-limit App-owned Runtime source admission (2027-01-01)

用户批准先实现仅源码与隔离测试环境可用的 SSO request-rate-limit Runtime，不授权生产启用或消费者切换。该子任务边界如下：

1. 新增 `apps/sso/db/request-rate-limit-runtime.ts`，使用 `SSO_REQUEST_DATABASE_URL`，并在连接前强制 `DATABASE_ENVIRONMENT=test` 且 URL 用户名必须为 `sso_request_runtime`。
2. Runtime 的 Drizzle schema projection 只包含 canonical SSO-owned `authRateLimit` 表；不导入或暴露 `authAuditEvent`，不包含 DELETE/cleanup 行为。该身份只使用既有已批准的列级 SELECT/INSERT/UPDATE ACL。
3. Runtime 拥有独立 Pool（max=1），应用名与维护 Worker Pool 区分；显式 `assertOpen()` / `close()`，关闭失败为 terminal failure，不重试、不重建 Pool，原始失败传播。
4. 通过 `@carve-time/sso/request-rate-limit-runtime` 公开子路径导出；测试 factory 只允许由 owner-local test bridge 导入。
5. CI 使用 `sso_request_runtime` 真实数据库角色验证 database identity、UPSERT/conflict UPDATE，并通过事务回滚清理 probe；生命周期故障注入覆盖幂等 close 与 terminal close failure。
6. 此包不迁移 21 个 API route files / 33 次限流调用，不启用生产 Pool，不改变 `cleanupCounter`，不启用 Worker/Scheduler，也不撤销 Calendar transitional AuthRateLimit ACL。真实请求流量、连接池容量、并发/故障恢复及部署运行验收仍遵循全局规则延期至 Stage 10。

状态：CI_VERIFIED（仅限 Runtime source/static + isolated PostgreSQL test sub-scope）。此状态不代表生产 admission 或 route cutover 获批。


### 14.1 Runtime source/static + isolated PostgreSQL acceptance evidence

Exact combined PR #72 HEAD `69019b53f537eff5ded22e0a9741c0224092df33` passed Push CI Run `53162859095` and authoritative PR Shared CI Run `53162866251` / Job `164627161872` (64 steps completed successfully; no failed steps). Verified gates include asset ownership / traceability, SSO package public export and runtime static contract, strict TypeScript/type safety, Drizzle baseline and migration/history, both pre-existing AuthRateLimit ACL gates, Unit tests, PostgreSQL integration tests including the new `sso_request_runtime` owner-runtime suite, post-test ACL/trigger cleanup, and Next.js production build. PR Agent Review Run `53162866252` was skipped and is not a required quality gate.

CI harness remediation history:
- Shared CI Run `53162373605` failed at the Drizzle runtime static contract assertion because the integration runner did not yet register the new request-runtime suite/owner-local bridge.
- Shared CI Run `53162536962` failed at the same assertion; review of the exact committed runner showed the suite declaration/bridge registration had not landed in that tree.
- Commit `69019b53f537eff5ded22e0a9741c0224092df33` explicitly registers the request-runtime suite, excludes it from the legacy integration process, runs it in its own child process with its owner-local bridge, and includes its exit result in the integration failure aggregate. The exact final Shared CI then passed all 64 steps.

This closes only the approved source/static and isolated PostgreSQL Runtime sub-scope. Stage 1 G4 / GOV-ARCH-010 remains IN_PROGRESS. PR #72 remains Open / unmerged with PR #71 as its base. No route consumer cutover, `cleanupCounter` removal, production SSO Pool activation, Worker/Scheduler activation, Calendar transitional ACL revocation, merge, retarget, or history rewrite occurred. Real production runtime acceptance remains `DEFERRED_TO_STAGE_10`.


## 9. G4 transitional request-path adapter seam — source implementation status

The request-path source now exposes a two-argument `enforceAuthRateLimit(request, buckets)` interface. All 21 registered Route Handlers (33 invocations) call this central interface without passing a database executor. The production adapter remains explicitly bound to the transitional Calendar `applicationDb` for both bucket consumption and the legacy 48-hour cleanup. The cleanup cadence remains every 100 consumed buckets, including denied buckets; cleanup remains detached and best-effort until the separately approved SSO Worker ownership transfer.

The enforcer factory accepts independent bucket-consumption and expired-bucket-cleanup callbacks so isolated tests can inject an SSO request-role consumer while retaining a distinct Calendar cleanup adapter. Route source must not import or activate the SSO request runtime directly. This seam is not a production identity cutover: the SSO request runtime remains test-only, no production Pool is admitted, no Worker/Scheduler is activated, and no Calendar AuthRateLimit ACL is revoked beyond the previously approved transitional minimum.

This source milestone does not claim that the request counters are already consumed as `sso_request_runtime` in production. Actual route consumer identity cutover remains blocked on separate production Pool/lifecycle admission and its route-level PostgreSQL acceptance. Legacy cleanup retirement and full Calendar AuthRateLimit privilege revocation remain a later, separately authorized phase after Worker takeover.


## 10. Source milestone CI evidence — transitional request-path adapter seam

The two-argument route interface, independent consumer/cleanup injection seam, 21-route / 33-invocation static boundary and preserved Calendar production adapter are IMPLEMENTED / CI_VERIFIED at exact PR #72 HEAD `ae1a42a55ebc7363fd029478686df59d2b34a4ad`. Push CI Run `53275401001` and authoritative PR Shared CI Run `53275405768` / Job `164985596144` passed, including Typecheck, Unit/PostgreSQL Integration, audit catalog/route review, ACL gates and Next.js production build.

This evidence does not advance production request identity migration. The production request path still uses Calendar `applicationDb`; the SSO request Runtime remains isolated-test-only. Production Pool/lifecycle admission, route-level SSO identity acceptance, Worker/Scheduler activation and legacy cleanup/ACL ownership transfer remain separate future work and authorization gates.


## 15. SSO request-path Pool production admission and process lifecycle (2027-01-02)

用户已明确批准在 Stage 1 G4 设计并实现 `sso_request_runtime` 的生产 Pool admission 与进程级生命周期接入。授权仅覆盖 runtime 工厂的生产准入、进程内单例和 Pool 关闭协调；不授权 21 个 Route Handler / 33 次调用切换身份，不授权移除请求路径旧 cleanupCounter，不授权撤销 Calendar transitional ACL，也不授权 Worker/Scheduler 生产激活。

### 15.1 Admission

- `DATABASE_ENVIRONMENT=test` 保留既有隔离测试准入；生产只接受 `DATABASE_ENVIRONMENT=production` 且 `NODE_ENV=production`。
- 生产准入还必须由仓库受控的 Next.js standalone 进程入口标记为 lifecycle-managed；绕过该入口（例如直接使用未包装的 `next start`）时，生产 Pool getter 必须 fail closed。
- 连接串仍为 `SSO_REQUEST_DATABASE_URL`，必须使用 PostgreSQL 协议与 `sso_request_runtime` 数据库角色。生产配置必须指向平台批准的 PgBouncer transaction-pooling endpoint；本工作包不创建生产凭据、网络或部署配置。
- Pool 继续单实例、`max=1`，只暴露 `authRateLimit` schema projection；连接超时 5 秒、idle timeout 30 秒。创建保持 lazy：进程启动时仅注册关闭 callback，不预先建立未被请求路径使用的连接池。
- 生产 runtime 只允许由未来明确切换的 SSO-owned request consumer 获取；本次不修改任何 Route Handler 的 adapter 绑定。

### 15.2 Process lifecycle

- 根 Next.js `instrumentation.ts` 仅在 Node.js production runtime 注册 SSO runtime shutdown callback，不 eagerly create Pool；非 Node、开发、测试与 production build 阶段不激活生产 admission。
- OCI standalone image 使用仓库 `server-entrypoint.mjs` 启动 Next.js 自带的 standalone `server.js`。该入口在加载 Next server 前安装 exit coordinator，并标记当前进程为受管理进程。
- Next.js 自身 SIGTERM/SIGINT handler 先停止接受新 HTTP 连接并 drain in-flight requests，再调用 `process.exit`；entrypoint coordinator 在真正委托原始 `process.exit` 前 await 已注册的 SSO Pool shutdown callback。因此不自行替换 Next 的 signal handler，也不在 request handler 中创建/关闭 Pool。
- Pool 未创建时 shutdown 是 no-op；已创建时复用 runtime 的同一个 close Promise。close failure 不 retry、不 recreate、不吞掉；写脱敏错误分类并把原本成功的进程退出码改为非零，原本非零退出码保持不变。
- 该协调器不负责生产 readiness、负载均衡摘流或部署编排；这些属于 Stage 10 的目标环境验收与部署接入。

### 15.3 验收边界

- Stage 1 G4 当前验收：生产 admission source guard、lazy singleton、instrumentation callback、standalone exit ordering、Pool close failure/exit-code semantics 的静态契约、纯进程协调器单元测试、TypeScript / Next build 与 CI。
- 明确延期 Stage 10：真实生产 PgBouncer/数据库连接、真实容器启动与 SIGTERM/SIGINT、并发 HTTP drain 与 Pool close 的端到端时序、真实进程中的 Pool close failure 注入、生产配置/Secret/部署平台验证。
- 本工作包完成不表示 production Pool 已在任何环境实例化，不表示请求身份切换或旧清理 owner 转移已经发生。


### 15.4 Source/static and isolated CI evidence

Exact source/test head `7470a3219b4670a6777674d465b218b3b4cb69d0` passed authoritative PR #72 Shared CI Run `53292360413` / Job `165039464925`: success, all 66/66 steps completed. This includes the asset ownership and monorepo gates, SSO request Pool admission/process lifecycle static contract, 100% lifecycle helper and static-policy coverage, strict TypeScript, Unit/PostgreSQL integration tests, and Next.js production build.

The preceding failed attempts were corrected without weakening policy or changing business behavior:
- Run `53291544559`: asset manifest `source.trackedBlobCount` had not been incremented with the three new runtime/entrypoint assets; corrected.
- Run `53291899563`: the manifest summary count was incremented twice (552 instead of the 549 tracked paths); corrected both source and summary to 549.
- Run `53292183471`: a negative static-policy test used single-occurrence `replace` against a fragment appearing more than once, so one mutation did not invalidate the contract and the test aborted before full coverage. Changed the mutation to `replaceAll`; the next exact-head CI passed.
- Gemini PR review and push-triggered Shared CI were skipped under the current open-PR workflow policy; neither is counted as a passing gate.

This evidence closes only the production admission/process-lifecycle source/static + isolated-test sub-scope. It does not activate a production Pool, switch route consumers, retire `cleanupCounter`, revoke Calendar ACLs, activate Worker/Scheduler, or satisfy real production runtime acceptance. The latter remains `DEFERRED_TO_STAGE_10`.


## 16. Request-path consumer identity cutover (2027-01-02; separately approved)

**Status: USER APPROVED; SOURCE / STATIC / ISOLATED-POSTGRESQL / HTTP-SUITE ACCEPTANCE CI_VERIFIED.** On 2027-01-02 the user explicitly approved the single atomic central-adapter cutover described in §§16.2–16.3. The approval covers only request-path bucket consumption and its specified non-production acceptance. It does not authorize any separately listed cleanup, ACL, Worker/Scheduler or production deployment action.

### 16.1 Exact current consumer inventory

The route boundary checker registers exactly 21 Route Handler files and 33 calls to `enforceAuthRateLimit(request, buckets)`. All routes call the central two-argument interface; none imports the SSO request runtime directly. The central production adapter in `lib/auth-rate-limit.ts` now consumes through `getSsoRequestRateLimitRuntime().database`; the separate transitional cleanup callback remains bound to Calendar `applicationDb`.

| Consumer group | Route files | Calls | Registered paths |
|---|---:|---:|---|
| Account/profile/device/recovery-code/password | 6 | 7 | `app/api/account/avatar/route.ts`; `app/api/account/devices/route.ts`; `app/api/account/devices/[deviceId]/route.ts`; `app/api/account/opaque-recovery-codes/route.ts`; `app/api/account/password/route.ts`; `app/api/account/profile/route.ts` |
| Device enrollment | 2 | 2 | `app/api/auth/device-enrollment/start/route.ts`; `app/api/auth/device-enrollment/finish/route.ts` |
| Traditional login/register/password recovery | 4 | 7 | `app/api/auth/login/route.ts`; `app/api/auth/register/route.ts`; `app/api/auth/forgot-password/route.ts`; `app/api/auth/reset-password/route.ts` |
| OPAQUE login | 2 | 4 | `app/api/auth/opaque/login/start/route.ts`; `app/api/auth/opaque/login/finish/route.ts` |
| OPAQUE registration | 2 | 4 | `app/api/auth/opaque/registration/start/route.ts`; `app/api/auth/opaque/registration/finish/route.ts` |
| OPAQUE recovery | 5 | 9 | `app/api/auth/opaque/recovery/start/route.ts`; `app/api/auth/opaque/recovery/confirm-email/route.ts`; `app/api/auth/opaque/recovery/registration/start/route.ts`; `app/api/auth/opaque/recovery/registration/finish/route.ts`; `app/api/auth/opaque/recovery/verify-code/route.ts` |
| **Total** | **21** | **33** | Exact inventory owned by `scripts/lib/auth-rate-limit-route-boundary-policy.mjs`. |

### 16.2 Proposed cutover shape

1. Keep all Route Handlers on the existing central two-argument interface. Do not add route-local SSO imports, database arguments, alternate consumers or per-route migration flags.
2. In one atomic source change, replace only the central bucket-consumption adapter in `lib/auth-rate-limit.ts` so it lazily obtains `getSsoRequestRateLimitRuntime().database` and calls the existing `consumeAuthRateLimitBucket`. This yields one identity for all 33 calls; no mixed Calendar/SSO request-consumer state is permitted.
3. Keep the expired-bucket cleanup callback bound to Calendar `applicationDb` for this cutover. The existing `cleanupCounter`, every-100-consumption cadence, detached best-effort behavior and Calendar cleanup identity remain unchanged until the separately authorized Worker/Scheduler ownership switch. The request role must never perform DELETE.
4. Do not catch an SSO consumer connection/permission/UPSERT failure and fall back to Calendar. The rate-limit check must remain fail-closed; existing route-level error handling and business outcomes must be preserved.
5. Keep the SSO request Pool lazy and process-owned. The existing standalone lifecycle coordinator remains responsible for awaiting Pool close after Next.js HTTP drain. This cutover does not activate the maintenance Worker/Scheduler and does not change either role's ACL.
6. Do not revoke Calendar AuthRateLimit privileges as part of this consumer cutover. Calendar cleanup still needs its existing approved permission until the maintenance ownership transition is separately approved and accepted.

### 16.3 Required non-production acceptance before a source cutover

The implementation package, if separately approved, must include all of the following on the exact PR Shared CI head:

- Exercise all 21 registered route files / all 33 rate-limit call sites through their actual HTTP method/handler paths, reusing the existing isolated HTTP harnesses where possible. Assert the expected route status, response headers and durable business outcome; a static call-site count alone is insufficient.
- For each exercised request, prove the bucket UPSERT executes as PostgreSQL role `sso_request_runtime` (not merely that the runtime module can connect). Verify the expected bucket row exists in the SSO-owned request path and no fallback write occurs under `calendar_runtime`.
- Preserve existing allow/deny semantics, 429 response, `Retry-After`, `Cache-Control: no-store`, identifier/IP bucketing and bucket-window behavior.
- Prove an unavailable/misconfigured SSO request database fails closed and never retries the operation through Calendar `applicationDb`.
- Prove the legacy cleanup still executes only through Calendar `calendar_runtime`, retains the existing 48-hour predicate/cadence, and does not call DELETE through `sso_request_runtime`.
- Retain ACL negative tests: request role can only perform its approved AuthRateLimit column SELECT/INSERT/UPDATE; DELETE, unrelated tables/columns, sequence access and schema CREATE remain denied.
- Retain startup/lifecycle tests: no eager Pool creation, one process singleton, one Pool close after HTTP drain, idempotent close, terminal close failure, and non-zero process exit on close failure.
- Keep Stage 10 real-environment acceptance explicit: production PgBouncer/DB, live request traffic, real container signal/drain, deployment secret/config and operational recovery are not proven by CI.

### 16.4 Separate approvals and explicit non-goals

A separate explicit user approval for the central production consumer adapter has now been granted; implementation must remain atomic and satisfy §§16.2–16.3 before this sub-scope can be marked CI_VERIFIED. Further independent approvals remain required before removing `cleanupCounter`, activating the one-shot Worker/Scheduler, or revoking Calendar's transitional AuthRateLimit ACL. This approval does not authorize those changes, physical database separation, route-handler source imports, a second Pool, a new shared runtime package, or real production runtime tests in Stage 1.

### 16.5 Approval and implementation boundary

- User approval: **GRANTED 2027-01-02** for the single central-adapter switch only.
- Implementation commit: `10092aab47de8b3629f0a8c48692309115f5fc54` (central adapter source); supporting static-policy/test and integration-test changes are being completed on the same PR branch.
- The central consumer now obtains `getSsoRequestRateLimitRuntime().database` and calls the existing `consumeAuthRateLimitBucket`; it does not catch failures or fall back to Calendar.
- The Calendar cleanup callback remains bound to `applicationDb`, with the existing every-100-consumption best-effort behavior and 48-hour predicate. `cleanupCounter` is not retired by this approval.
- Existing isolated Next.js HTTP suites exercise all 21 registered route files: `tests/account-management-http.integration.test.ts` covers avatar, device-list, device-revocation and profile routes; `tests/opaque-login-http.integration.test.ts` covers the account password and OPAQUE recovery-code routes plus the authentication/recovery routes. The route-boundary test now maintains an explicit 21-file-to-HTTP-suite coverage map; the existing source inventory still asserts exactly 33 central-interface calls.
- The central-adapter PostgreSQL integration test invokes the actual exported `enforceAuthRateLimit`, verifies persisted bucket increments under `sso_request_runtime`, allow/429 plus `Retry-After` / `Cache-Control: no-store`, and a misconfigured runtime admission failure with no Calendar fallback write. Existing ACL, cleanup-composition and lifecycle tests remain in the same Shared CI suite.
- Exact-head PR Shared CI: commit `a24075b289acaa2ccc004ea03e82e07c92517e95`; Run [`53307385463`](https://github.com/lza/calendar/actions/runs/53307385463), Job `165086627377`: **SUCCESS**, 66/66 steps, zero failed steps. The logs confirm the account HTTP suite, central-adapter PostgreSQL case and OPAQUE/auth HTTP suite executed successfully.
- The source/static/isolated PostgreSQL/HTTP-suite cutover sub-scope is now **IMPLEMENTED / CI_VERIFIED** at that exact head. This remains CI evidence, not production deployment acceptance.
- No Calendar AuthRateLimit ACL revocation, Worker/Scheduler production activation, cleanupCounter retirement, merge, retarget or history rewrite is included.


### 15.5 Documentation-head CI verification

The documentation commit containing §§15.4 and 15.5 is exact PR #72 HEAD `1dd099bacb9e153b09bfd7fe376eb4431ec380b8`; authoritative PR Shared CI Run `53292962920` completed successfully, 66/66 steps, no failed steps. This verifies the documentation/ledger evidence update only; it does not expand the approved source scope or authorize request consumer cutover.


## 17. G4 Worker isolated PostgreSQL runtime acceptance (test-only)

**Status: IMPLEMENTED / CI_VERIFIED.** This work adds non-production execution evidence for the already approved one-shot Worker contract. It does not change the canonical operation catalog status (implementationStatus=planned) and does not activate a Scheduler or production Worker.

### 17.1 Runtime admission and cancellation correction

- The executable Worker is now explicitly restricted to DATABASE_ENVIRONMENT=test; the enable flag alone cannot admit a production or development invocation.
- SSO_DATABASE_URL must use PostgreSQL and the exact sso_runtime role. The Worker continues to create one independent SSO-owned Pool with max=3; it does not fall back to Calendar/root connections.
- After the single DELETE returns, the Worker rechecks its AbortSignal before appending SUCCEEDED. If cancellation arrived while PostgreSQL was waiting on or executing DELETE, the transaction throws and rolls back the DELETE; the outer failure path appends FAILED and closes the Pool. The existing STARTED/terminal audit semantics and terminal Pool-close behavior remain unchanged.

### 17.2 Isolated PostgreSQL evidence added to Shared CI

The existing isolated SSO runtime integration child process now also exercises the Worker against the CI disposable PostgreSQL database using the actual sso_runtime database identity. It creates a short-lived RSA signing key and injects a bounded in-process JWKS fetcher through the owner-local test bridge; this avoids global fetch monkey-patching and external network dependency. The production OIDC verification implementation still validates the real RS256 signature, issuer, audience, subject, expiry and key selection. This verifies cryptographic token handling without claiming a live external OIDC provider/JWKS integration.

The suite covers:
- 512 representative expired buckets removed by the single cleanup operation, a newer-than-48-hour bucket retained, and elapsed Worker time recorded in CI output;
- STARTED and SUCCEEDED audit rows with the verified workload actor, operation/run/invocation/attempt fields;
- transaction-scoped advisory-lock contention returning SKIPPED_OVERLAP without running a second cleanup;
- PostgreSQL statement timeout while DELETE is blocked by a row lock, proving DELETE rollback, FAILED audit persistence and Pool close;
- cancellation while DELETE is blocked, then release of the row lock, proving the post-DELETE cancellation check rolls back rather than committing a false SUCCEEDED result.

The suite is executed in the already isolated SSO request-runtime child process after the HTTP integration suites, so it cannot contaminate earlier global audit assertions. It uses the migration identity only to seed/inspect disposable test rows and hold deterministic test locks; the Worker itself connects only as sso_runtime.

### 17.3 Explicit exclusions

- This is isolated CI runtime evidence only. Real OIDC provider/JWKS network trust, Scheduler configuration, external retry/backoff, production credentials, PgBouncer endpoint, deployed Worker invocation, operational alerts/recovery and production scale remain deferred to Stage 10 or separately approved deployment work.
- The central request route consumer has since been switched to `sso_request_runtime` under the separately approved §16 cutover. The `cleanupCounter` behavior remains unchanged; no Calendar AuthRateLimit ACL is revoked; no production Worker/Scheduler is activated.
- The Worker remains planned in the canonical operation catalog until final real runtime acceptance and separately authorized activation.


## 18. G4 Worker isolated PostgreSQL runtime exact-head CI verification (2027-01-02)

- Exact PR #72 HEAD: `e8f17e7c700ba53ce0fa57b28ecb3b573382f9e6`.
- Authoritative PR Shared CI Run [`53301443947`](https://github.com/lza/calendar/actions/runs/53301443947), job `Shared CI quality gates / Typecheck, PostgreSQL tests and build`: **SUCCESS**, all 66/66 steps completed, no failed steps.
- This exact-head run verifies the Worker isolated PostgreSQL runtime suite, including the revised deterministic lock-wait observer using `pg_locks` and the maintenance Worker's `application_name`, plus the timeout and cancellation rollback cases. It also runs the combined TypeScript, governance/static policy, unit/PostgreSQL integration, migration and production-build gates in the Shared CI job.
- The preceding failed run `53300034588` remains historical evidence; the observer was corrected without weakening the lock/timeout/cancellation assertions. The passing run, not the earlier failed attempt, is the current exact-head acceptance evidence.
- Scope is limited to source/static and isolated CI PostgreSQL evidence. No request consumer cutover, `cleanupCounter` retirement, Calendar ACL revocation, production Worker/Scheduler activation, production OIDC/JWKS integration, or real deployment/runtime acceptance is implied. Real environment acceptance remains `DEFERRED_TO_STAGE_10`.


## 19. G4 isolated-CI PostgreSQL evidence versus Stage 10 real-runtime deferral (2027-01-02)

This section clarifies the scope of §11 and supersedes any broader reading of its earlier blanket deferral language:

- **Now verified in isolated CI PostgreSQL:** deterministic Worker execution against the disposable Shared CI database using the actual `sso_runtime` role; representative expired-bucket cleanup and retention-boundary preservation; STARTED/SUCCEEDED/FAILED audit lifecycle behavior; advisory-lock overlap; statement-timeout rollback; cancellation rollback; and Pool close on terminal paths. Exact implementation/test HEAD `e8f17e7c700ba53ce0fa57b28ecb3b573382f9e6` passed PR Shared CI Run [`53301443947`](https://github.com/lza/calendar/actions/runs/53301443947), 66/66 steps. The subsequent documentation head `757829f6a78c0148ce142945e3c0b1fa58980551` passed PR Shared CI Run [`53302313958`](https://github.com/lza/calendar/actions/runs/53302313958), 66/66 steps.
- **Still deferred to Stage 10:** live external OIDC provider/JWKS trust and network exchange; production credentials and production-equivalent PgBouncer/database; cross-process Scheduler invocation, retries and operational recovery; real deployment/process shutdown; representative production scale/capacity and deployment acceptance. CI fixture-backed token verification is not live identity-provider acceptance.
- The phrase “real DELETE/rollback” in §11 must be read as real production/deployed runtime acceptance, not as excluding the isolated PostgreSQL integration evidence now verified in §§17–18.
- Worker catalog `implementationStatus` remains `planned`; CI verification does not authorize production activation. The central request consumer cutover is separately approved and CI_VERIFIED in §16. `cleanupCounter` retirement, Calendar ACL revocation, production Worker/Scheduler activation, merge, retarget and history rewrite remain outside this clarification.

This is an evidence-scope clarification only; it does not change runtime behavior or approval boundaries. GOV-ARCH-010 and Stage 1 G4 remain IN_PROGRESS, and the 50-cell matrix remains unchanged.


### 10.2.1 Canonical AuthAuditEvent declaration enforcement — exact-head CI verification

The single-owner correction described in §10.2 is present at exact PR #72 HEAD `e8f17e7c700ba53ce0fa57b28ecb3b573382f9e6`. Authoritative PR Shared CI Run [`53301443947`](https://github.com/lza/calendar/actions/runs/53301443947) completed SUCCESS (66/66 steps, zero failed steps), including the Drizzle schema ownership policy and tests, TypeScript, PostgreSQL integration, migration/history and ACL gates, and production build. This closes only the canonical declaration source/static + CI acceptance sub-scope; it does not close GOV-ARCH-010 / Stage 1 G4 or authorize any production runtime/cutover action.


## 20. Worker / Scheduler activation-readiness preparation (2027-01-02; preparation only)

**Status: PREPARATION APPROVED; NO PRODUCTION ACTIVATION AUTHORIZED.** The user approved progressing the Worker/Scheduler activation-readiness preparation. This approval permits documentation, static governance checks, inventory reconciliation and non-production readiness analysis only. It does not authorize creating or enabling a production Scheduler, deploying/invoking a production Worker, provisioning production credentials, changing production ACLs, stopping the legacy cleanup path, or changing the canonical operation catalog from `planned`.

### 20.1 Verified preparation baseline

- The one-shot Worker source and OIDC verifier exist under `apps/sso/maintenance/`; its executable admission currently explicitly requires `DATABASE_ENVIRONMENT=test` and `SSO_MAINTENANCE_WORKER_ENABLED=true`. The test-only guard must not be relaxed as part of preparation.
- The Worker isolated PostgreSQL runtime sub-scope is CI_VERIFIED under §§17–19. This includes the actual `sso_runtime` role, retention boundary, audit lifecycle, advisory-lock overlap, timeout/cancellation rollback and terminal Pool close behavior.
- The central request consumer is already cut over to `sso_request_runtime` under §16. The Calendar cleanup callback still uses Calendar `applicationDb`; `cleanupCounter`, its cadence and best-effort semantics remain active.
- `sso_runtime` remains the maintenance-only database identity; `sso_request_runtime` remains the request-consumption identity and has no DELETE permission. Do not conflate their connection URLs, privileges, Pool lifecycles or owners.
- The canonical operation catalog entry `maintenance.authratelimit.cleanup` remains `planned`. CI source/runtime evidence is not production activation or an operation-catalog activation approval.

### 20.2 Readiness work permitted now

1. Reconcile current ADR, implementation blueprint, execution ledger, operation inventory and canonical catalog so they describe the already-completed request-consumer cutover accurately and consistently.
2. Maintain the provider-neutral Scheduler adapter readiness checklist in `docs/security/sso-rate-limit-worker-scheduler-readiness.md` without selecting a cloud/vendor, creating provider resources, adding production credentials, or changing the Worker test-only admission guard.
3. Specify the future deployment contract that must be supplied and reviewed before any activation request: workload issuer, exact audience, exact subject, trusted HTTPS JWKS URI, token lifetime/rotation behavior, outbound network policy, secretless workload-token acquisition, SSO database endpoint/role, connection budget, timeout inequalities, concurrency=1/no-queue, maximum three total attempts, bounded exponential backoff with jitter, alert routing and operator ownership.
4. Specify the coordinated ownership cutover package: a separately approved atomic transition that stops the Calendar request-path `cleanupCounter` cleanup and enables the SSO one-shot Worker/Scheduler as the sole cleanup owner, followed by Calendar AuthRateLimit ACL revocation only after consumer/cleanup ownership and permissions are proven. The exact ordering and rollback behavior must be reviewed before execution; no individual step is authorized by this preparation approval.
5. Add static checks and documentation tests for the readiness contract, while preserving `implementationStatus=planned`, the Worker production-deny guard, Calendar cleanup behavior and all existing ACLs.
6. Maintain a Stage 10 acceptance register for live OIDC/JWKS trust, provider token exchange, production-equivalent PgBouncer/database, deployed Scheduler invocation/retry, alerting/recovery, production-scale/timeout evidence, container/process lifecycle and end-to-end ownership cutover.

### 20.3 Activation blockers (must remain closed)

- No Scheduler provider has been selected or approved; no provider adapter or deployment resource may be provisioned under this preparation scope.
- No production OIDC issuer/audience/subject/JWKS trust configuration, workload identity binding, production token acquisition, database secret/configuration or production endpoint has been supplied and accepted.
- No live external OIDC/JWKS, Scheduler retry/no-queue semantics, production database/PgBouncer, deployed process shutdown, alert delivery or operational recovery evidence exists; these remain DEFERRED_TO_STAGE_10.
- The Worker entrypoint remains test-only. Do not relax `DATABASE_ENVIRONMENT=test`, add a production bypass, or alter the current fail-closed guard during readiness preparation.
- Do not change the operation catalog `implementationStatus=planned`; do not mark the operation implementation-verified or production-ready based on source or CI evidence.
- Do not stop `cleanupCounter`, change its cadence/semantics, revoke Calendar AuthRateLimit ACL, grant `sso_runtime` additional privileges, enable a production Worker/Scheduler, or claim sole SSO cleanup ownership.
- No PR merge, retarget, history rewrite or change to the 50-cell governance freeze order is included.

### 20.4 Required separate decisions after preparation

1. Provider selection and provider-specific adapter/deployment design, if one is needed.
2. Production workload identity and database configuration review.
3. The atomic cleanup ownership transition, including legacy cleanup retirement and Worker/Scheduler activation.
4. Calendar AuthRateLimit ACL revocation after proof that no Calendar cleanup consumer remains.
5. Stage 10 real-runtime acceptance and final production activation.

Preparation completion must be reported as **READINESS PREPARED / NOT ACTIVATED**. It must not be represented as Worker/Scheduler deployment, runtime acceptance, or completion of GOV-ARCH-010 / Stage 1 G4.

### 20.5 Exact-head static and CI reconciliation (2027-01-02)

- Exact PR #72 head `f95c1e7aaa14c2114b4c5b874113f52063ffba56` passed PR Shared CI Run `53313485212` (66/66 steps; zero failures): TypeScript, unit/PostgreSQL integration tests, static governance checks and build.
- The final source/config review reconfirmed the Worker test-only environment guard, explicit enable flag and dedicated `sso_runtime` identity; OIDC verification remains before Worker Pool creation. The canonical operation `maintenance.authratelimit.cleanup` remains `implementationStatus=planned`.
- Repository tree review found no Scheduler/Cron production deployment resource candidates. This is a bounded source-tree observation, not proof of provider readiness or deployed runtime behavior.
- Calendar `cleanupCounter`, its cadence and callback semantics remain unchanged; no Calendar AuthRateLimit ACL was revoked. No production resource, credential, endpoint or invocation was created.
- This closes the current documentation/static reconciliation batch only. Provider-specific design, production identity/configuration, atomic ownership cutover and Stage 10 runtime acceptance remain separate blockers. Status remains READINESS PREPARATION IN PROGRESS / NOT ACTIVATED.


### 20.6 Candidate ownership-transfer sequence for separate review (not approved for execution)

The provider-neutral readiness contract now records a candidate single-owner transfer and rollback protocol in §5.1. It is a design proposal only. The critical newly explicit prerequisite is that the current Calendar cleanup callback is detached/best-effort: disabling future callback scheduling does not prove already-started cleanup has drained. A verifiable drain mechanism or equivalent evidence is required before enabling the SSO Worker. The candidate sequence is Calendar quiescence → drain/prove no Calendar cleanup consumer → separately approved SSO Worker/Scheduler enablement → Stage 10 runtime verification → separately approved Calendar AuthRateLimit DELETE revocation. The rollback order is disable SSO scheduling → prove no Worker cleanup remains in flight → only then restore Calendar cleanup; if Worker quiescence is uncertain, fail closed with Calendar cleanup disabled and operator escalation. A no-owner interval may be safer than overlapping owners, but its acceptability remains an explicit review item.

This is not a production runbook, does not establish that drain controls exist, and does not approve any code change, deployment, Scheduler invocation, Worker admission change, ACL mutation or ownership transfer. implementationStatus=planned, the Worker test-only guard, Calendar cleanup behavior and current ACLs remain unchanged. GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS.


### 20.7 Distributed drain proof constraints (proposal only)

Readiness contract §5.2 records why a process-local Promise registry is insufficient if multiple Calendar application processes or replicas can run the detached cleanup callback. A future cutover needs a distributed stop-new-work control and verifiable quiescence across every live instance. A shared transaction-scoped advisory lock between Calendar and Worker is a candidate mutual-exclusion fence, but it does not stop Calendar from acquiring the lock after Worker activation; it must be combined with old-owner quiescence. Calendar DELETE ACL revocation is a final least-privilege step, not proof that in-flight statements have drained. Rolling deploys, autoscaling, crashed instances and partitions must have explicit fail-closed treatment. No runtime change is implemented or approved; exact mechanism and evidence require separate architecture review.


### 20.8 Candidate database-coordinated stop-and-drain fence (proposal only)

Readiness contract §5.3 records a candidate singleton control-row protocol: every gate-aware Calendar cleanup transaction takes a row-level share lock, checks the enabled generation and performs DELETE in the same READ COMMITTED transaction; a control-plane UPDATE to disabled conflicts with those locks, waits for admitted cleanups to finish, and prevents subsequent gate-aware cleanups after commit. Only after that commit could a separately approved Worker activation proceed. The Worker advisory lock remains a distinct SSO-side fence.

This protocol is conditional: any stale/ungated Calendar instance can bypass the row, so all cleanup producers must first run the gate-aware code and all pre-gate instances must be proven drained. Missing/unknown gate state and lock/statement timeout fail closed. Table ownership, migration, role privileges, audit evidence and any final ACL reduction require separate review. A REVOKE is not itself an in-flight drain proof. Multiple-pool PostgreSQL tests, stale-instance negative tests and rollback/timeout tests are required before approval; deployed multi-replica behavior remains Stage 10.

Design note only. No schema, migration, ACL, runtime behavior, cleanup cadence, Worker guard, Scheduler, production resource or catalog status changed. The proposal is not an implementation choice or execution approval; GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS.


### 20.9 Database-enforced Calendar cleanup gate (stronger candidate; proposal only)

Readiness contract §5.4 records a stronger variant because the §5.3 application-level control-row check can be bypassed by stale Calendar binaries retaining direct DELETE privilege. The repository's migration 0001 grants calendar_runtime broad DML on public tables; migration 0003 narrows sso_runtime but does not remove Calendar's AuthRateLimit DELETE privilege. A candidate is a narrowly owned SECURITY DEFINER cleanup function that locks/checks the control row and performs the bounded DELETE, with a dedicated non-login function owner holding only the necessary table privileges; calendar_runtime receives EXECUTE but loses effective direct DELETE (including inherited/PUBLIC paths). The function uses fixed search_path, schema-qualified names, no dynamic SQL, and fail-closed control-row behavior. Control-plane UPDATE authority remains separate.

This is not automatically safe: deploy function-calling code first; demonstrate the ACL transition's lock behavior, drain of pre-existing direct DELETE transactions, bounded impact on concurrent sso_request_runtime UPSERT, effective role-membership ACLs and function-owner isolation in multiple-pool PostgreSQL tests. If direct DELETE revocation cannot be performed without unacceptable request-path blocking, or if legacy in-flight DELETE cannot be drained, reject this variant. The SSO Worker remains a separate sso_runtime owner. No function/role/table/migration/ACL/code change is approved or implemented; provider selection and production activation remain outside readiness preparation.
