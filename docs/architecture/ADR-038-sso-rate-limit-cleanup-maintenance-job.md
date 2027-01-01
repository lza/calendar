# ADR-038：SSO rate-limit cleanup one-shot maintenance Job

- 状态：**G0 APPROVED；G1 LIFECYCLE / FAILURE CONTRACT APPROVED（用户于 2027-01-01 批准）**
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
- 为兼容当前实现，cutoff 在执行该 DELETE 前仅计算一次，采用 UTC wall-clock `Date.now() - 48h`；不得在批次/行之间重新计算。当前 `updatedAt` 由 PostgreSQL `NOW()` 写入，应用时钟与数据库时钟偏差是已知差异。将来改为数据库时钟必须作为明确的 G2 决策并增加边界测试，不能在实现时静默改变。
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

## 6. G2 尚待冻结的独立合同

G1 已固定单次 invocation 的生命周期与失败语义；以下事项不得从 G1 推断：

1. **Scheduler identity / authentication**：谁有权触发 Job、如何验证触发来源、如何防止非授权调用。
2. **Audit operation contract**：actor/scheduler identity、operation key、结果分类、metadata allowlist、审计写入方式、审计失败是否阻止 Job 成功，以及与现有 maintenance inventory / operation catalog 的关系。
3. **跨 invocation 并发与重复触发**：是否由 Scheduler concurrency limit、PostgreSQL advisory lock 或 lease/fencing 实现单飞；重复触发如何记录与返回。
4. **外部重试政策**：Job 自身不重试；Scheduler 是否重试、退避、最大尝试次数、人工重放与告警条件。
5. **时钟权威与 48h 边界**：是否继续使用应用 UTC wall clock，或迁移到 PostgreSQL `NOW()`；必须有时钟偏差和恰好边界的测试。
6. **运行规模与批次策略**：单条 DELETE 的耗时/锁影响证据是否足以支持保留单 statement；只有数据规模证据表明需要时才重新考虑批次/checkpoint。
7. **部署时限参数**：statement/connection timeout、平台硬时限、shutdown grace period 的具体配置与验收值。

## 7. G3 / G4 准入与迁移顺序

- G3 必须对静态所有权、单次 invocation、Pool max=3、无 root/Calendar fallback、await cleanup、所有路径 await close、close terminal failure、无内部 retry/recreate、错误保留、signal/timeout 与退出状态建立正向/负向门禁。
- G3 还必须验证 Web/API 路径不再含请求驱动清理逻辑；但该门禁启用与移除旧逻辑的时点必须与真实 ownership migration 同一受控切换，不得提前破坏现有行为。
- G4 先完成 SSO schema/runtime ownership migration 与真实 PostgreSQL lifecycle/close-failure 测试，再实施独立 Job；切换时原子地停用旧请求路径 cleanup，确认不存在双重 owner。
- G1/G2/G3 完成前，不创建 scheduler、Job、audit operation、schema/migration 或 production runtime activation。

## 8. 状态

- G0：APPROVED / DOCUMENTED；外部 Scheduler + SSO-owned one-shot Job 的目标所有权已批准。
- G1：APPROVED / DOCUMENTED；单次 invocation、SSO Pool 生命周期、48h cleanup await、terminal failure、close error preservation、cancellation / timeout / exit semantics 已冻结。
- G2：PENDING；Scheduler identity、审计操作、重复触发/并发、外部重试、时钟权威与规模/批次策略待冻结。
- G3：PENDING；静态 admission checks 与负向 fixtures 尚未实现/验证。
- G4：PENDING；SSO ownership migration、Job runtime 与实际部署均未实现。
