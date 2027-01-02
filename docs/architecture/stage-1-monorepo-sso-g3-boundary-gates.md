# 阶段 1 G3：Monorepo 边界静态门禁与变更影响验证

> 状态：**G3 ACCEPTED / COMPLETE（原始 Monorepo 边界门禁）；ADR-037 数据库 runtime ownership addendum：设计完成，自动化实现/CI 验收待完成**
> 适用范围：仅阶段 1 G0 冻结的 Monorepo / SSO 总体架构边界。本文定义 G3 可自动验证的边界与门禁，不创建 workspace、不移动业务代码、不建立真实 SSO/Calendar package，也不授权阶段 1 G4 运行实现。
> 前置：阶段 1 G0、G1、G2 均已完成；G2 收口提交 1854c61539a98e8eb757070a200ca0caf8af892e 的 PR Shared CI Run 52073511071 / Job 161013491253 success。

## 1. G3 目标与非目标
G3 将 G2 已追踪的七项 G0 边界要求转化为可重复、可负向验证的静态门禁，并接入既有 .github/workflows/ci-checks.yml。每一条规则必须有明确输入与允许规则、合法 fixture、违规 fixture、真实仓库扫描结果及 Shared CI 强制执行步骤。
**本阶段允许：** 新增只读扫描脚本、纯策略模块、fixture、单元测试、现有 Shared CI step、G3 规范和中央追踪证据。
**本阶段禁止：** 创建 apps/* / packages/*、移动或重命名业务源码、拆分 package/数据库/部署、引入 SSO runtime/PEP/PDP 实现、建立 per-app 独立构建/发布流水线，或提前完成阶段 6/7/8/10 的工作。

## 2. 门禁范围
### 2.1 Package manifest 与依赖图
- 解析 pnpm workspace 清单及每个 package 的 package.json；当前仓库仍是单根 package，因此扫描器必须显式支持 root-only pre-monorepo 模式，不得因目标 workspace 尚未在 G4 创建而误报。
- package name 必须唯一；workspace dependency 必须解析到真实 package；不允许未知 workspace package、循环依赖或依赖方向违规。
- 目标允许依赖方向沿用 G0：apps → contracts/SDK；SDK → contracts；contracts 仅依赖纯类型/schema 能力；任何 package 不得依赖另一个 app。
- 不允许通过根 package 的隐式 alias 或相对路径跨越未来 app/package 边界。
- 对已声明 `exports` 的 workspace package，禁止通配符导出、混合 subpath/condition 层级和无目标导出；`./browser` / `./client` 不得指向 server/DB/secret 目标，`./server` 不得指向 browser/client 目标。
- 对可解析到仓库源码的 package export target，browser/server import graph 必须沿导出映射继续扫描传递依赖；JS specifier 映射到 TS/TSX 源文件时也必须追踪。
- 跨 package bare import 必须同时满足源 package manifest 声明 `workspace:` dependency、目标 package 显式 exports 对应 subpath；browser/client 入口不得导入 `./server`，server 入口不得导入 `./browser` / `./client`。client 根导入仅在目标 root export 明确提供 browser/client condition 时允许。

### 2.2 Source import 与领域边界
- 扫描 TS/TSX/JS/JSX 的静态 import、export-from、动态 import 和 require 字面量。
- 对未来 apps/sso 与 apps/calendar，拒绝任意跨 app 源码导入；拒绝 app 对 app 的 package dependency；仅允许通过已批准的 contracts/SDK package name 建立跨应用契约。
- 拒绝 contracts/SDK 反向导入 app 源码；拒绝循环依赖。
- 对当前 root-only 仓库，保留既有 @/* 解析语义，不将普通根内相对引用误判为跨 app 导入。

### 2.3 Browser / server 边界
- browser/client 入口不得导入 server-only 模块、数据库驱动/ORM、Node-only 内建模块、服务端密钥/环境配置或 SSO server implementation。
- server entry 可使用 server-only 模块；browser entry 必须通过 package exports 的 browser/client 子路径解析。
- 对 use client 文件及 browser/client exports 做传递依赖扫描，不能只检查直接 import。
- 扫描器不得把字符串、注释、类型文本或测试 fixture 中的普通示例误判为运行时代码；应使用 TypeScript AST，而非简单正则。
- 本门禁只验证 import/打包边界，不代替阶段 2/8 的 PEP/PDP 运行时授权和审计语义测试。

### 2.4 Change-impact / required-job coverage
- 由一个纯函数将 Git changed paths 映射到受影响 package/app 及其依赖消费者；根级共享配置、锁文件、CI workflow、全局规范变更必须触发全局 Shared CI。
- 每个被影响 package 必须出现在 workflow 计算出的 required package/job 集合中；漏选、未知 package、无 job owner 或仅因路径未识别而跳过必须失败。
- root-only 模式下当前 root package 必须始终被选中；G4 创建 workspace 后，同一策略自动按 manifest 解析，不另建第二套状态系统。
- G3 只验证影响计算和 job coverage contract；真正的 per-app job 执行、独立数据库与部署隔离留在 G4/阶段 6/7/10。

### 2.5 CI integration
- 只扩展 .github/workflows/ci-checks.yml 现有 reusable workflow，不新增平行质量门禁 workflow。
- CI 在 typecheck / unit / integration / build 之前执行边界静态检查与 fixture tests；任一扫描失败或 required-job coverage 不完整即 fail closed。
- 继续沿用现有 PR/Push workflow 的 reusable workflow 复用方式；不引入自动提交、不改变 OCI 策略、不改变 PR 生命周期。

## 3. 失败语义与例外
- 无法解析 workspace manifest、package metadata、import specifier 或 changed-path 映射时，受影响目标不得被静默跳过；对不支持的语法明确失败并报告文件与位置。
- 未知 package、循环依赖、跨 app 源码 import、contracts 反向导入 app、browser 引入 server-only/DB/secret、漏选 required job 均为硬失败。
- 不允许通过忽略目录、路径白名单或注释绕过规则。确有必要的例外必须先按全局例外治理登记批准人、理由、补偿控制、期限与复核；G3 初始实现不预设通用豁免。
- G3 不判断业务授权正确性、不扫描运行时数据库引用完整性、不执行跨库操作，也不将媒体专项或 Calendar 领域规则推广为平台门禁。

## 4. 测试设计与验收
| 门禁 | 正向断言 | 负向断言 |
|---|---|---|
| Manifest / package graph | root-only 模式与合法 workspace package graph 被接受 | 重复 package name、未知 workspace dependency、循环依赖、app-to-app dependency 被拒绝 |
| Source import | 合法 app → contracts/SDK、SDK → contracts 通过 | 跨 app 相对路径、contracts → app、SDK → app、跨 app alias 被拒绝 |
| Browser/server | browser 入口只依赖 browser-safe 模块；server 入口可依赖 server-only 模块 | use client 传递依赖 DB/Node secret/server-only 被拒绝 |
| Change impact | 根-only 与 workspace fixture 正确选出受影响 package 和消费者 | 未知路径/包、漏选 required job、全局配置变更未触发 Shared CI 被拒绝 |
| CI contract | 现有 Shared CI 执行 G3 gate 且保留 PR/Push workflow 复用 | gate 缺失、失败后继续、job coverage 少于 required set 被拒绝 |

G3 完成条件：
1. 所有门禁有独立纯策略模块和 fixture tests，正/负向断言齐备。
2. TypeScript AST import 扫描覆盖静态、导出、动态和 CommonJS 字面量导入。
3. Browser/server 传递依赖检查可发现间接违规依赖。
4. Change-impact 结果与 required job 集合逐项一致，未知路径/漏跑 job fail closed。
5. 真实当前仓库扫描通过，root-only 模式有明确证据。
6. 所有 G3 tests 与检查接入现有 Shared CI，精确 SHA 的 PR CI 全部通过。
7. 中央矩阵和执行台账记录实现、测试、CI 证据；G3 通过前 G4 保持 NOT_STARTED。

## 5. 依赖与责任边界
- G0/G1/G2 的冻结架构、权威文档和双向追踪为唯一输入；本文件不重开 G0/G1/G2。
- G4 负责真实 workspace/package 结构、源码移动、package exports/commands 与实际构建。
- 阶段 2/6/8 负责身份、审计、SSO 服务及 PDP/PEP 运行语义。
- 阶段 3/5 负责数据库策略与 Drizzle 权威验收。
- 阶段 6/7/10 负责独立数据库、per-app 完整 CI/deploy、跨应用 E2E 与生产验收。
- 当前 root-only 兼容模式仅是 G3 门禁实施时对现状的识别，不是最终目标架构，也不授权将 root app 结构保留为 G4 完成状态。


## 6. ADR-037 数据库 runtime ownership 边界门禁增补（静态自动化已实现，精确 CI 待验收）

本节增补不改变既有 G3 已验收门禁；它为 Stage 1 G4 方案 B 增加必须通过的数据库 runtime 所有权正/负向检查。权威决策见 ADR-037，执行边界见 G4 Blueprint §130。

### 6.1 Runtime/schema ownership

- 正向：`apps/sso` 的 Drizzle runtime 仅绑定 SSO-owned schema object set；`apps/calendar` 的 Drizzle runtime 仅绑定 Calendar-owned schema object set。
- 正向：每个 app 的业务代码仅从本 app 的 server-only DB entrypoint 获得 client/transaction API；app-specific transaction client 可显式注入。
- 负向：app runtime 或业务模块导入根 aggregate DB client/schema，或导入另一 app 的 private schema/client/service/transaction helper。
- 负向：通过 wildcard schema barrel、类型断言、未限定 raw SQL 或隐式 search_path 逃逸 owner scope。
- 说明：schema-scoped 指 Drizzle schema object set，不推断 PostgreSQL namespace relocation；它不是数据库 ACL/凭据隔离的替代品。

### 6.2 Single Drizzle Kit migration authority

- 正向：唯一根级 Drizzle Kit configuration 通过受控 schema discovery 覆盖 SSO 与 Calendar app-owned schema source trees；唯一 migration output directory、journal/history 与 command path。
- 负向：任何 app-local Drizzle Kit config、第二 migration output/journal/history、独立 app migrator 或绕过根级 command 的部署 migration。
- 正向：空研发/测试数据库可以由唯一 Drizzle baseline + 后续 Drizzle migrations 初始化；重复 deploy 保持幂等。
- 负向：初始化依赖历史 Prisma migrations，或 app schema 漏出 canonical migration schema discovery。

### 6.3 Transaction / pool / test rollback

- 正向：SSO 与 Calendar runtime 的 pool/driver 生命周期、总连接预算、关闭行为和 transaction injection 均显式配置并有 tests。
- 正向：每个 PostgreSQL integration test 默认使用所属 app runtime 的 transaction-bound client，并在用例结束 rollback；真实 commit/concurrency/cross-connection 例外有登记。
- 负向：跨 app 私有表写入、事务 callback 逃逸 client、连接泄漏、测试数据跨用例污染、未登记的真实 commit。
- 正向：audit append-only ACL、audit failure rollback 与 cleanup 行为在 app runtime split 后继续验证。

### 6.4 Cross-domain provisioning and audit

- 正向：registration bootstrap 与 root maintenance seed orchestration 明确调用各自数据域 owner；验证成功、失败、重试、幂等、部分成功恢复和审计后置条件。
- 负向：SSO 直接写 CalendarSettings/Calendar role，Calendar 直接写 SSO identity/credential/session tables，或跨 app private import。
- 负向：因两个 app clients 使用不同 transaction contexts 而静默改变原有 registration success/failure/rollback semantics。
- 所有既有 operationKey、audit event type 与 GOV-API-001 39/39 acceptance baseline 必须保持。

### 6.5 准入状态

- ADR-037 静态 migration-authority / app DB import 检查器、正/负向 fixtures 与 Shared CI 集成已实现，并在精确 PR Shared CI Run 52897460168 通过；批准决策文档提交对应 PR Shared CI Run 52904915594 亦 success。静态 ownership G3 子门禁 CI_VERIFIED。
- 用户已批准 ADR-037 §8 的同步、可恢复 registration/provisioning saga，G0 COMPLETE；G1 安全/生命周期合同已在 ADR-037 §8.6 / Blueprint §130.7 冻结并 DOCUMENTED / COMPLETE。G2 identity writer/consumer inventory 与 G3 自动化门禁仍待完成。静态 ownership gate 不替代 saga-specific gates。
- 在 saga G2/G3 与 pool/transaction/test rollback 运行时准入全部完成并通过精确 CI 前，GOV-ARCH-010 不得进入 app-scoped Drizzle runtime/source migration。
- 本节不授权创建第六 package、物理 DB split、第二 migration authority、提前 source movement 或未经 G1–G3 准入的 business behavior change。



### 6.6 已实现的静态 G3 门禁

- 检查器：\`scripts/check-drizzle-app-runtime-boundaries.mjs\`；纯策略：\`scripts/lib/drizzle-runtime-ownership-policy.mjs\`；正/负向 fixtures：\`tests/drizzle-runtime-ownership-policy.test.mjs\`。
- 真实仓库扫描要求恰好一个根级 \`drizzle.config.ts\`、一个 \`drizzle/migrations\` output、根级 \`db:migrate\` / \`db:deploy\` command authority。
- 唯一根级 config 同时发现当前过渡 schema entry 与未来 \`apps/sso/db/schema/**/*.ts\`、\`apps/calendar/db/schema/**/*.ts\` 两个 app-owned schema source trees；不创建 app-local config、journal 或 migrator。
- 两个 app package manifest 不得引入 \`drizzle-kit\` 或定义独立 migration commands。
- 对 apps 下 TS/JS 源码使用既有 TypeScript AST specifier extractor，拒绝 app 对根 aggregate \`lib/db/client\` / \`lib/db/schema\` 的导入，以及 SSO/Calendar 私有源码互导。
- 两个新增检查脚本均登记在既有 \`config/audit-operation-catalog.json\` maintenanceScripts 清单中，分类为只读 repository-validation；未新增审计 operationKey 或运行时审计语义。
- 策略模块要求 100% line / branch / function coverage，并由现有 Shared CI reusable workflow 执行；未新增 workflow 或 package。

### 6.7 尚未由静态门禁替代的 G4 运行时验收

- 当前仓库仍只有根级 aggregate runtime；本次没有创建 app-scoped client、移动 schema/source、改变业务事务或数据库对象。
- pool/driver 生命周期、两个 app client 的总连接预算、事务 client 注入、连接关闭与泄漏必须在 G4 实现时用真实 runtime tests 验收。
- app-specific PostgreSQL tests 的 transaction-bound client 与逐用例 rollback、真实 commit/concurrency/cross-connection 例外，必须在 G4 测试运行器中验收。
- account registration 的 SSO identity + CalendarSettings 跨域一致性、失败恢复、幂等、审计 rollback，以及 seed-admin 根级 orchestration，仍须先形成明确合同并用 HTTP + PostgreSQL 断言；本次静态门禁不声称覆盖这些运行时语义。


## 7. ADR-037 registration saga — G3 pre-runtime policy contract

G2 source inventory and cross-table arbitration design are frozen in ADR-037 §8.7 / Blueprint §130.8. This G3 gate validates the completeness and consistency of that frozen contract before any RegistrationIntent or Calendar receipt schema/runtime implementation.

### 7.1 G3 static policy scope

1. **Canonical identity normalization:** one SSO-owned canonical normalizer; exact current semantics `trim().toLowerCase()`; 254-character maximum; register, login, reset/recovery, OPAQUE and seed-admin must share it.
2. **Cross-table arbitration:** every production identity writer (register reserve/finalize, seed-admin upsert and future email create/change writers) must acquire the canonical-email PostgreSQL transaction-scoped advisory lock before touching intent/User rows. User.email, active intent email and intent subjectId retain their respective table-local uniqueness constraints. Hash collision may serialize unrelated emails but must not weaken correctness.
3. **Global lock order:** email advisory transaction lock → RegistrationIntent row → User row → UserCredential row → dependent auth state. No code path may hold User/intent row locks and then request the email advisory lock.
4. **Seed-admin protection:** an active intent for the canonical email is a hard conflict. Seed-admin must not replace its password, subjectId or reservation state; it must not perform hashing/network/Calendar calls while holding a database transaction.
5. **Lease/fencing contract:** monotonic leaseEpoch, rotated opaque leaseToken, leaseExpiresAt and DB clock; every mutating completion/recovery/terminal transition compares intentId + status + leaseEpoch + leaseToken. Stale workers cannot mutate.
6. **Recovery scan order:** bounded, stable, read-only candidate discovery; then email advisory lock; then intent row lock; then revalidate and claim. No pre-locking with FOR UPDATE/SKIP LOCKED.
7. **Calendar terminal fence:** ensure and close are serialized in Calendar ownership. Only PROVISIONED or ABANDONED wins; an unknown/timeout result preserves the SSO email reservation. No cross-domain delete/compensation.
8. **Authentication principal isolation:** only finalized SSO User is an authentication/session principal. RegistrationIntent, receipt and Calendar role binding cannot authenticate, issue cookies/sessions or satisfy login/reset/recovery lookups.
9. **Reconciliation security:** trusted SSH principal or CI workload identity (never caller-supplied actor), dry-run default, explicit apply, bounded target, change/approval reference, independent append-only control-plane audit sink, public owner commands only, fail closed on any unverifiable prerequisite.
10. **Audit/data minimization:** USER_REGISTERED remains atomic with User finalization; SSO audit failure rolls back User and terminal intent update. Calendar partial success is recovered by stable subjectId/receipt, never cross-domain deletion. Audit/run metadata is allowlisted and excludes credentials, email, nickname, request bodies and raw exceptions.

### 7.2 G3 automation and evidence

- The contract test reads the actual ADR-037 §8.7, this gate section and Blueprint §130.7–§130.9; missing or contradictory normative clauses fail CI.
- Positive fixtures accept the complete frozen policy; negative fixtures remove each required clause, malformed document inputs, or reintroduce runtime assertions into G3.
- The pure policy module must maintain 100% line, branch and function coverage and run in the existing Shared CI reusable workflow. No new workflow/package is permitted.
- This is a documentation/policy integrity gate, not a keyword-based claim that runtime behavior works. It does not create schema, SQL, app owner commands, receipt, reconciliation script, audit catalog row, or runtime tests.

### 7.3 G4 runtime acceptance — explicitly deferred

The following are mandatory G4 runtime acceptance, not G3 implementation or evidence:

- Real PostgreSQL schema, partial/unique indexes, subjectId uniqueness and advisory-lock SQL.
- Independent-connection registration/seed-admin race tests; stale lease and fencing tests; Calendar ensure/close serialization; unknown receipt recovery.
- HTTP and PostgreSQL assertions for successful registration, duplicate/generic response, retry, failure, audit rollback, session/cookie non-issuance before finalization and User-only authentication.
- Ordinary DB tests rollback each test transaction. Explicit committed tests are restricted to genuine multi-connection races/commit visibility and require deterministic isolation/cleanup.
- Pool/client lifecycle, aggregate connection budget, transaction client injection, no external HTTP inside transactions, and test rollback harness admission.

G3 completion cannot be used to mark any of these G4 runtime requirements implemented or verified. G4 remains blocked until this static policy gate and its exact PR Shared CI pass, then the remaining pool/transaction/test rollback admission is independently accepted.


### 7.4 已批准的 app-scoped pool budget（2026-12-31）

- SSO runtime pool 必须显式配置 `max = 3`。
- Calendar runtime pool 必须显式配置 `max = 2`。
- 当两个 app runtimes 在同一 Node.js 进程共存时，per-process PostgreSQL connection budget 必须为 `5`（SSO 3 + Calendar 2）；禁止两个 pool 各自取 5 或另建未计入预算的 pool。
- 单 app 进程分别不得超过该 app 的 allocation（SSO 3 / Calendar 2）。该值是进程内预算，不是跨副本数据库总预算；部署副本数的乘数在 Stage 10 核算。
- G3 只验证以上批准值存在于权威 ADR/蓝图，不能声称运行时 pool 已实现。G4 必须通过实际 pool 实例数量、max、连接释放/close、transaction injection 与逐测试 rollback 验收。

## 8. Legacy Calendar Role Compatibility — G3 pre-runtime admission contract

本节将 ADR-036 §10 已批准的 Legacy Calendar Role Compatibility 决策转化为可自动验证的 G3 文档/策略合同。G3 不实现兼容 adapter，不改变 session resolver、角色数据、schema、runtime、route 或业务授权行为。

### 8.1 必须保持的架构合同

- 现有 User.role 是旧根目录单体应用唯一兼容角色事实来源；只允许经显式标记的 root compatibility adapter 读取。
- 缺失、未知、不一致、读取失败或 adapter 不可用均必须 fail closed；不得默认 USER，不得在无法确认角色时放行 ADMIN。
- 旧角色不得进入 SSO SDK、Subject identity、OIDC claims、SSO schema projection、平台角色模型或新跨 app 契约。
- 不新增角色表、schema、package、API，不复制/转换角色，不建立永久共享 session。
- Calendar app runtime 不得读取 SSO 私有 User 表；旧根聚合 runtime 不得与正式双 app pools 并存形成第三个业务 pool。
- 双 app runtime 正式生产启用前，必须迁移全部 28 个页面/API 模块、2 个基础设施调用点及相关 role/session/device consumers，并完成逐用户角色核对。

### 8.2 G3 静态策略门禁

- 检查 ADR-036 §10、ADR-037 §11、本文件 §8、Blueprint §130.12、中央矩阵 GOV-ARCH-010 行及 Decision Register 对同一决策的双向映射。
- 正向 fixture 必须接受当前权威文档；负向 fixture 必须逐项删除必需条款、传入 malformed document inventory，并拒绝把 G3 写成 runtime 已实现。
- 纯策略模块必须达到 100% line / branch / function coverage，并接入现有 Shared CI reusable workflow；不得新建平行 workflow/package。
- 该门禁只验证已批准合同在权威文档间一致、完整，不以关键词存在声称源码 adapter、runtime、授权或数据库行为已实现。

### 8.3 G4 runtime / migration 验收（不得由 G3 替代）

- 明确标记并实现 root compatibility adapter，证明所有仍在使用的旧消费者只能经此边界读取旧 role；所有异常分支 fail closed。
- 完成 28 个页面/API 模块、2 个基础设施调用点及相关 session/device/role consumers 的逐项迁移映射与 HTTP/DB/授权验收。
- 对角色数据逐用户核对总量、角色分布、缺失、重复、未知和不一致项；任何异常未解决前不得移除旧读取路径。
- Calendar-owned ApplicationSession、role mapping、local logout 与 Back-Channel Logout adapter 完成并通过实际 PostgreSQL/HTTP/撤销验收后，方可退出旧 resolver/adapter。
- 双 app runtime 正式启用必须满足旧消费者不再依赖根聚合 runtime，且不得形成第三个业务 pool 或 Calendar 对 SSO 私有表的越权读取。

G3 通过不代表上述 G4 行为已实现或验收；当前旧根 resolver、根级聚合 Drizzle runtime 和业务消费者保持不变。

### 8.4 精确 CI 验收证据

- 本 G3 policy checker、正/负向 fixtures、100% line/branch/function coverage 与 Typecheck 已在精确 PR Shared CI Run `52948304015`（HEAD `4de74f40fdc93350fb552412365e4fa1a318246d`）通过。
- 该状态只代表 Legacy Calendar Role Compatibility G3 静态合同 CI_VERIFIED；不代表 root compatibility adapter、Calendar ApplicationSession、角色迁移、pool lifecycle、transaction injection 或 rollback harness 已实现/验收。
- 下一项仍是 GOV-ARCH-010 内既有 pool/transaction/test rollback runtime admission；业务 schema/route/source migration 继续禁止提前启动。

### 6.8 G1 pool / transaction / rollback contract — static admission requirements

The normative contract is ADR-037 §9.1 and G4 Blueprint §130.10.1. G3 must reject drift in both documents and validate the following clauses independently:

- Exactly one owner-created pool per app process; fixed SSO max=3 and Calendar max=2; same-process aggregate max=5; no environment override, per-request pool, retry-created pool or hidden root fallback.
- Single-flight initialization; immutable runtime configuration; idempotent awaited close; no post-close use, automatic recreation or replacement pool; sanitized pool-error logging.
- Legacy root pool is transitional only. App runtimes are isolated-test/CI-only until all legacy consumers and role/session activation conditions pass. A root pool plus two active app pools is forbidden.
- Owner-specific transaction types; caller-supplied transaction is authoritative across nested services; no singleton fallback, cross-app transaction or external network inside a transaction.
- Rollback helper receives the exact owner runtime; one outer transaction per ordinary integration test; transaction client propagated through the call graph; nested savepoints; sentinel rollback; rollback errors are not masked.
- Explicit commit exceptions are limited to separately connected concurrency/lock-wait, commit-visibility, pool-lifecycle and isolated HTTP-process tests; each requires a declared reason, isolation boundary and cleanup/postcondition.
- G3 validates the normative clauses and negative fixtures only. Real pool behavior, transaction propagation, rollback and cleanup remain G4 PostgreSQL/runtime acceptance.

### 6.8.1 G3 checker implementation and first CI correction (2026-12-31)

- Added `scripts/check-pool-transaction-rollback-g3-contract.mjs` and its policy module to validate the normative ADR-037 §9.1, Blueprint §130.10.1, this gate, traceability matrix and decision register.
- Added independent removal fixtures for every required clause and forbidden-claim fixtures; the coverage command enforces 100% line, branch and function coverage.
- The first exact PR Shared CI Run `52952188329` failed only because two Blueprint fragments in the checker used paraphrases instead of the canonical wording: “nested services” vs “nested service calls”, and a reordered outer-transaction phrase. The authoritative contract was not changed and no gate was weakened; checker fragments are being corrected to match the canonical Blueprint text.
- G3 static admission is CI_VERIFIED by exact PR Shared CI Run `52953230987` (Push CI Run `52953220084` also Success). This verifies the normative static contract and clause-by-clause negative fixtures only. G4 pool behavior, transaction propagation, rollback postconditions and cleanup remain unimplemented and unverified.

## 9. ADR-038 SSO rate-limit cleanup — G3 pre-runtime admission contract

### 9.1 G3 必须验证的权威合同

- OIDC workload identity：签名、trusted issuer、精确 audience、subject allowlist、`exp` / `nbf` 与受控配置；actor 只能由验证后的 issuer/subject 派生，且类型为 workload。
- Maintenance audit：固定 `maintenance.authratelimit.cleanup`；STARTED / SUCCEEDED / FAILED / SKIPPED_OVERLAP；STARTED 先提交，DELETE + SUCCEEDED 同事务，失败后独立 FAILED；审计写入失败 fail-closed；metadata 只允许 runId、invocationId、attempt、result、cutoff、deletedCount 等白名单字段。
- Versioned catalog 与 inventory 必须具有相同的 planned SSO maintenance operation、operation key 和未来 `apps/sso` entrypoint；状态必须明确为 planned，不得要求尚不存在的 Job 文件，也不得将其计为 verified implementation。
- Scheduler concurrency=1/no queue；数据库 transaction-scoped `pg_try_advisory_xact_lock` 是权威单飞；runId 稳定、invocationId 唯一；成功终态持久化唯一；overlap 不执行 DELETE。
- 外部最多 3 次总尝试，只重试暂时性基础设施故障；OIDC、配置、catalog/schema 和审计策略错误永久失败；Job 内部无 retry。
- PostgreSQL `clock_timestamp()` 在取得锁后读取一次；cutoff=DB time−48h；严格 `updatedAt < cutoff`；单条 DELETE 保留。
- 所有连接/statement/Job/Scheduler/shutdown timeout 有界，并符合 ADR-038 §6.7 顺序；G3 不填写或臆造部署秒数。

### 9.2 G3 静态自动化与证据

- checker 必须读取 ADR-038、G3 boundary gates、G4 Blueprint、maintenance inventory、canonical audit operation catalog、中央 traceability matrix 和 Decision Register。
- 正向 fixture 接受完整权威合同；负向 fixtures 对每个必需文档条款逐条删除，并分别覆盖 catalog 缺项、错误 owner/entrypoint/status/event/metadata、OIDC/audit/lock/retry/clock/timeout 关键合同缺失及 G3/G4 状态越界。
- 纯策略模块必须达到 100% line / branch / function coverage，并接入现有 Shared CI；不得新增 workflow、package 或运行时依赖。
- 该门禁只验证合同与登记一致性，不扫描或声称验证尚未创建的 SSO Job 源码，也不声称 OIDC、审计事务、advisory lock、DELETE、Scheduler retry 或 timeout 已在运行时实现。

### 9.3 G4 runtime / migration acceptance — explicitly deferred

- G4 实现真实 SSO audit actor/operation/run/invocation/attempt schema 与唯一约束、Drizzle migration 和 SSO-owned runtime；不得在 G3 添加 migration。
- 实际 OIDC JWT 验证须覆盖签名/issuer/audience/subject/exp/nbf 和永久失败；实际 PostgreSQL 测试须覆盖 STARTED 顺序、DELETE/SUCCEEDED 原子性、FAILED 独立追加、审计故障 fail-closed、append-only ACL。
- 使用独立连接验证 advisory lock overlap、稳定 runId 幂等、成功提交但响应丢失重放、Scheduler attempt 分类；以 PostgreSQL 精确时间边界验证 `clock_timestamp()` 与 `updatedAt < cutoff`。
- 在代表性数据量下测量单条 DELETE 耗时/锁影响/回滚/连接占用；在部署适配层验证全部 timeout 数值关系、取消、Pool close 与错误保留。
- 只有完成 SSO schema/runtime ownership migration、真实 PostgreSQL acceptance 和受控停用旧 root cleanup 后，才允许启用 Job；禁止双 owner 并行。

G3 通过不代表 G4 runtime 已实现；当前 21 个 Route Handler、legacy root cleanup 和 App runtime 状态保持不变。