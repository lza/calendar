# Drizzle ORM 迁移实施历史

> **HISTORICAL / SUPERSEDED — Prisma → Drizzle ORM 迁移实施记录。** Drizzle 替换已通过 PR #73 合并；本文 D1-D5 是按时间记录的迁移计划和证据，不是当前待执行步骤。当前活动数据库契约以 [全局数据库与 API 契约规范](./architecture/database-and-api-contract-standard.md) 为准；历史 Prisma SQL 只读归档。


> 状态：Drizzle 业务代码切换、Prisma runtime/CLI 剥离、表级 drizzle-zod validators、D4 集成测试回滚分类与 CI 验收已完成。Stage 4 逻辑引用/授权审计及 CI wall-clock 优化仍在主线继续；此状态不代表生产数据库 Migration 或生产部署已执行。

## 1. 迁移原则

1. 不改变现有业务语义、表名、列名、enum 值、索引、唯一约束、check 约束、数据库策略或授权边界。
2. 不修改或删除既有 28 个 Prisma SQL migration 文件；它们作为历史迁移审计档案保留，只读归档。
3. 新数据库结构以 Drizzle TypeScript Schema 为唯一 ORM Schema source of truth；新迁移使用 Drizzle Kit 生成 SQL，提交 SQL 和 snapshot。
4. 不使用 drizzle-kit push 作为正式迁移流程；部署只执行经过审阅并提交的 SQL migration。
5. 当前项目尚未上线，数据库仅含测试数据；不实施生产数据迁移流程。任何本地数据库重建必须经过 database target guard，禁止连接生产目标。
6. 不降低 TypeScript 严格选项、数据库策略、无物理 FK / 用户 Trigger 门禁、锁顺序、并发 single-winner、失败回滚和审计原子性要求。
7. 不在一次大提交中替换所有代码；按模块分批迁移，每批通过 Typecheck、Unit、PostgreSQL integration、空库 Migration 和 production build 后再推进。
8. 迁移期可短暂并存，但每个表/模块必须明确唯一写入 ORM，不允许 Prisma 与 Drizzle 双写。

## 2. 技术选型

- drizzle-orm：采用稳定 0.45.x 版本线；PostgreSQL 通过现有 pg node-postgres Pool 连接，避免引入第二套连接池。
- drizzle-kit：开发依赖，负责 schema snapshot、SQL migration generation / migration apply。
- drizzle-zod：采用支持当前 Zod 4 的稳定版本；安装前核对 peerDependencies 并锁定版本。
- zod：继续作为 API DTO、外部输入和业务规则校验的主契约。drizzle-zod 推导表级 select / insert / update validators，不直接把数据库字段暴露为 HTTP API 契约。
- pg：继续保留，应用和测试共用明确配置的 Pool。
- 当前不采用 Drizzle 1.0 RC / beta，避免在 ORM 迁移时叠加 breaking migration-engine 变化。

## 3. 仓库盘点（基线 5174679402c09a662d1c7a42e2eec2652ac54d46）

- Prisma Schema：24 个 model、10 个 enum。
- Prisma SQL migrations：28 个。
- app / lib / scripts / tests 下约 152 个 TypeScript / TSX 文件。
- 当前数据库入口已经使用 node-postgres Pool（max 3–5），Drizzle 可以沿用现有 Pool。
- 事务领域服务使用 Prisma interactive transaction 与参数化 raw SQL；安全路径依赖 PostgreSQL FOR UPDATE、CTE、条件 UPDATE、数据库时钟、显式锁顺序和原子回滚。
- 集成测试主要通过独立 PrismaClient、fixture 创建和 finally cleanup 实现隔离；并发测试使用真实独立事务，不能简单包进一个共享事务。
- CI 当前有两个顺序执行的 job：Migration validation 与主 CI。两个 job 分别安装依赖、启动 PostgreSQL service；主 job 再次执行 migrations。这种重复准备本身是 CI 慢的重要来源，ORM 替换不会自动消除。

## 4. 分阶段实施

### D0 — 基线与迁移设计（当前）

- [x] 确认当前 PR #72 最新提交 5174679 的 Push / PR required checks 均通过。
- [x] 盘点 24 models、10 enums、28 SQL migrations、node-postgres Pool、事务和测试现状。
- [x] 建立独立 feat/drizzle-migration 分支，不修改 PR #72。
- [ ] 补充逐表 Schema parity 清单：类型、nullable、default、enum、索引、唯一约束、check、generated expression、数据库注释。
- [ ] 为每个 Prisma 查询模块建立迁移清单和完成证据。

### D1 — Drizzle 基础设施与 Schema parity

- 建立 db/schema 分模块文件，映射全部 24 models / 10 enums。
- 精确映射 PostgreSQL UUID、timestamptz(3)、date、bytea、jsonb、bigint、numeric、enum 等列类型和既有标识符。
- 为每个表导出 drizzle-zod select / insert / update schema；限制服务端字段，避免客户端提交 id、role、credentialVersion、token digest、audit metadata 等字段。
- 加入 schema parity 检查，通过空库生成结构并与现有 catalog / 历史 migration 预期结构对照。
- 建立 lib/db.ts，沿用现有 Pool 参数、连接上限、日志和 DATABASE_URL 不可运行时更改约束。
- 此阶段不迁移业务查询、不删除 Prisma。

### D2 — Migration 工具链切换

- 保留 archive/prisma-migrations 原始 28 个 SQL 文件，只读归档。
- 创建 Drizzle baseline SQL + snapshot，表示基线提交时完整的现有数据库结构。
- 新空库从 Drizzle baseline 初始化；现有开发测试库在环境保护后，采用显式受控重建流程进入 Drizzle 管理状态。
- 将 db:init、db:reset、db:migrate、db:deploy 改为 Drizzle 命令/脚本。
- 迁移脚本验证 DATABASE_ENVIRONMENT、目标数据库名、服务器地址；危险操作拒绝 production。
- 继续执行无物理 FK / Trigger catalog 与静态 DB policy 检查。
- 不直接使用 drizzle-kit push 修改数据库；部署只执行已提交 SQL migration。

### D3 — Repository / service / route 查询迁移

按业务边界逐组迁移：
1. Festival / CalendarSettings / Calendar bootstrap 只读与普通 CRUD。
2. User / profile / avatar / password reset / rate limit。
3. AuthSession / AuthDevice / DeviceEnrollment / SecureChannel。
4. AuthKey registry / rotation metadata / audit。
5. OPAQUE login / registration / recovery / recovery-code / credential version。

- 将查询抽到 repository，领域服务依赖明确的 Drizzle DB / transaction 类型。
- 原始 SQL 使用 Drizzle sql tag 与参数化绑定；复杂 SQL 可以保留，不为了 ORM 化牺牲 CTE、FOR UPDATE、数据库时钟或原子条件更新。
- 每组迁移保留原有锁顺序、隔离级别、single-winner、幂等性、审计与失败回滚。
- 对照旧实现与新实现的行为测试，不允许只验证类型编译。

### D4 — 测试事务隔离与自动回滚

- 建立 withRollbackTransaction(testName, callback)：独立 PostgreSQL connection 开启事务，将 Drizzle transaction handle 注入测试/服务，测试结束无论成功失败均 rollback 并释放连接。
- 普通 CRUD、查询、单事务状态转换、约束和审计测试默认使用该工具。
- 服务和 route handler 通过依赖注入/工厂入口接受 DB handle；测试期间禁止偷偷使用全局 Pool 绕过事务。
- 需要真实并发、多个独立连接、已提交状态可见、提交后副作用、锁等待/死锁验证的测试明确标记为 requiresIndependentTransactions，使用真实独立连接与专用 fixture 清理。
- 若测试要验证 COMMIT 后另一连接可见，必须真实 COMMIT；不能用一个外层回滚事务伪造并发或提交语义。
- 每个测试验证 rollback：用第二连接确认测试写入不可见；检查连接无遗留事务。
- 每个普通测试用例拥有独立连接/事务，不共享 transaction handle。

### D5 — 移除 Prisma 与 CI 优化

- 移除 @prisma/client、@prisma/adapter-pg、prisma CLI、generated Prisma files 和运行时 schema 依赖。
- 保留 archive/prisma-migrations 历史 SQL 归档及迁移说明；原始文件不得改写。
- 所有 scripts、seed、backup/restore 文档、README、deploy 文档和 env example 全面切换。
- 取消每次 dev/build/typecheck/test 前的 prisma generate。
- 合并当前两个顺序 CI jobs，复用同一个 PostgreSQL service 和一次依赖安装；先创建独立 migration database 验证空库，再运行主测试数据库。保留空库 Migration gate 与主质量 gate 的独立结果/required check 名称。
- 保留 Push / PR 去重逻辑、Node 24、Caddy 验证、TypeScript safety、DB policy、无物理 FK/Trigger catalog、PostgreSQL tests、Next.js production build。
- 继续保留研发阶段 OCI 构建延后策略。

## 5. 测试回滚策略边界

可以默认自动 rollback：单连接 CRUD、查询、同一事务内状态推进、唯一约束/校验失败、审计原子性、普通 service 测试。

不能直接用单一外层事务包裹：
- 两个或更多并发 PostgreSQL transaction 的竞争 / single-winner 测试。
- 需要另一连接读取已提交数据的测试。
- advisory lock、FOR UPDATE 跨连接等待和死锁验证。
- 依赖 COMMIT 触发的行为或外部事务可见性。

这些测试仍须隔离，但必须保持真实独立连接和提交语义。不能为了“所有测试都回滚”让并发和提交测试失真。

## 6. 完成验收标准

- [ ] 24/24 表、10/10 enum 完成 Schema parity。
- [ ] 28 个旧 Migration 原样保留并有哈希校验；新空库只走 Drizzle migrations。
- [x] 所有 Prisma Client / CLI / adapter / generated import 清零；静态数据库策略检查已改为审计 Drizzle Schema（历史 Migration 归档及 Drizzle ORM 自身声明的可选 peer metadata 除外）。
- [x] 所有 API、Server Actions、scripts、seed、jobs 和 auth/security services 改为 Drizzle。
- [x] 24 张表均导出 select/insert/update drizzle-zod validators（共 72 个）；insert/update 排除服务端管理字段，HTTP DTO 仍是严格、独立、最小权限 Zod schema。
- [x] 22 个 PostgreSQL integration test 文件已完成普通回滚场景与独立连接例外分类；外部进程、文件密钥、全局 breaker 状态和纯协议测试保留各自隔离/清理方式。
- [x] OPAQUE recovery、登录、设备登记/撤销、Session 撤销、密码重置、KEK 元数据、审计等事务/并发回归在当前 CI HEAD 全部通过。
- [x] 空库 Migration、DB policy、无物理 FK/Trigger、TypeScript safety、Unit、PostgreSQL integration、Next.js production build 全部通过。
- [x] 当前 HEAD 的 Push / PR CI、Dependency Probe、PostgreSQL 16 Catalog Audit 均通过；PR #72 保持 Open / Draft / Unmerged。
- [ ] 对比迁移前后 CI wall-clock 与 PostgreSQL integration test 时长，使用实际 Actions 时间数据。

## 7. 当前明确不做

- 不改业务表结构或用户/授权语义。
- 不新增物理外键、用户 Trigger、Redis 或 Docker Compose。
- 不改 Node 24 / Next.js 16 / PostgreSQL 16 技术栈。
- 不在本次 ORM 迁移中同时升级 Next.js、React、PostgreSQL major 或 Zod major。
- 不降低覆盖率、测试、Migration 或安全门禁。
- 不合并或修改 PR #72 状态。
## 8. 当前实施状态更新（2026-12-26；覆盖早期规划状态）

> 本节是当前分支的实施状态快照。第 3–7 节保留迁移启动时的历史规划与基线描述；若其“当前/尚未开始”等文字与本节冲突，以本节及最新 GitHub HEAD / CI 证据为准。

### D0 — 基线与迁移设计

- [x] 独立分支 `feat/drizzle-migration` 与 PR #73 已建立；PR #72 保持独立，不被本迁移分支覆盖。
- [x] 表/枚举 Schema parity、迁移基线、连接池与数据库目标保护已落实到 Drizzle Schema、迁移脚本和 CI 审计。

### D1 — Drizzle 基础设施与 Schema parity

- [x] Drizzle PostgreSQL Schema、共享 node-postgres Pool、Database / DatabaseTransaction 类型和事务封装已建立。
- [x] drizzle-zod 已作为表级 schema 工具依赖；HTTP DTO 仍使用独立 Zod 契约。
- [x] TypeScript 安全检查、静态数据库策略检查和 PostgreSQL catalog 审计已接入 CI。

### D2 — Migration 工具链切换

- [x] 新空库从 Drizzle baseline 初始化；Migration apply / no-op、失败回滚与重试、catalog fingerprint、seed 幂等性均有 CI 验收。
- [x] `db:init`、`db:reset`、`db:migrate`、`db:deploy`、`db:studio` 均使用 Drizzle Kit / Drizzle 脚本与数据库目标保护。
- [x] `drizzle/migrations/` 是活动迁移目录；`archive/prisma-migrations/` 仅保留历史 SQL 与哈希审计，不参与初始化或部署。

### D3 — Repository / service / route 查询迁移

- [x] Auth、OPAQUE、Session、Device、Recovery、Password Reset、Key Registry、Calendar Settings、Custom Festival、ChinaFestival、法定规则和年度安排等服务/路由/脚本/Seed 已切换到 Drizzle。
- [x] 当前仓库树没有活动 `schema.prisma`、顶层 `prisma/` 或 `lib/prisma/`；`package.json` 无 `@prisma/client` / `prisma` 依赖及 Prisma 数据库生命周期命令。
- [x] 历史 Prisma Migration 只读归档；归档校验脚本只做 checksum 验证，不执行数据库初始化。
- [ ] 完成剩余所有 API / Server Component / Server Action / SQL / bulk / script / background job 的逻辑引用和字段级授权审计；这属于主线 Stage 4 的关闭条件，不能因为 ORM 切换完成而提前关闭。

### D4 — 测试事务隔离与自动回滚

- [x] 共享 `withRollbackTransaction` 外层事务与嵌套 savepoint 测试工具已建立。
- [x] Auth persistence、OPAQUE recovery / registration / recovery-code、device enrollment、session revocation、password reset、rate limit、Calendar 普通 CRUD/授权/作用域测试中的普通场景已分批改为事务回滚。
- [x] 真正的跨连接并发、锁等待、提交可见性和 single-winner 测试继续使用独立连接与已提交 fixture。
- [x] 22 个 integration test 文件已逐类核对：普通单事务路径使用 rollback helper；并发、跨连接、HTTP 子进程、文件密钥与协议路径保留独立执行边界。
- [x] 非回滚例外按测试文件/场景登记理由和清理方式；独立 fixture 在 finally 删除，HTTP 子进程停止并清理 dist/key directory，全局 email breaker 测试 finally 重置控制行，纯协议测试不触碰 DB。

### D5 — 移除 Prisma 与 CI 优化

- [x] Prisma Client / CLI / adapter / generated runtime import / active schema 已从项目运行时与开发依赖剥离。
- [x] 历史 Prisma SQL migration 文件原样保留在 `archive/prisma-migrations/`，不得改写或用于新空库初始化。
- [x] CI 已通过 Node 24、PostgreSQL 16、TypeScript、Unit + Integration、Next.js production build/container、Drizzle baseline/catalog 和依赖解析门禁。
- [ ] 对 CI workflow 的重复安装、重复 PostgreSQL service 与阶段 wall-clock 进行实际 Actions 数据对比；优化时必须保留独立空库 Migration gate 和主质量门。

### 当前精确验收基线

- 代码 HEAD：`84f315f7d6c9391b0e406facc9ea1fe0430f32aa`。
- PR #73：Open / Draft / Unmerged，base `feat/opaque-rfc9807-prototype`；PR #72：Open / Draft / Unmerged。
- PR 主质量门 `51932084286`：Typecheck、Unit + PostgreSQL integration、Next.js production build 全部成功。
- PostgreSQL 16 Catalog Audit `51932084152`：成功。
- Drizzle Dependency Probe `51932084113`：成功。
- Push CI `51932080652`：成功。
- PR Agent Review `51932084131`：skipped，非质量门。
- 未执行本地 pnpm 命令；以上验收结论仅依据对应 SHA 的 GitHub Actions 结果。

### 当前下一步

1. Drizzle 子任务 D0–D5 的代码与 CI 验收完成；按用户授权合并 PR #73 至 `feat/opaque-rfc9807-prototype`，然后回到该主线分支。
2. 继续主线 Stage 4 的 27 个 Route Handler、Server Components、Server Actions、raw SQL、bulk writes、scripts 和后台任务授权/逻辑引用审计。
3. 在 Stage 4 完成后，核对 Stage 5 研发/测试数据库 Migration 与空库/现有测试库 catalog 证据；生产 Migration 统一留到 Stage 10。
4. 最后再处理 CI wall-clock 优化，不牺牲质量门或真实并发测试。
### D4 非回滚测试例外分类（首轮核实，2026-12-26）

以下测试不应被强行包进一个外层事务；它们分别验证跨连接竞争、真实 HTTP 进程、文件系统密钥 Provider 或纯协议行为。后续仍需逐用例复核 fixture 清理和资源释放，不能仅凭本表关闭 D4。

- `tests/opaque-login-completion.integration.test.ts`：保留独立连接。一个测试覆盖 OPAQUE 成功完成、两次并发完成 single-winner、凭据版本变化、篡改消息和版本竞争；同时创建隔离的 AUTH_KEY_FILE 与临时密钥目录。并发完成不能共享未提交 fixture 或同一 transaction handle。
- `tests/opaque-login-http.integration.test.ts`：保留独立数据库 fixture 与真实 Next.js child process。测试通过 HTTP 调用实际 Route Handler，验证 Cookie、重放、篡改、旧凭据版本、密码重置拒绝和未知用户 dummy 路径；子进程无法加入调用方外层事务，测试结束必须停止进程并清理用户、临时密钥目录和构建输出。
- `tests/opaque-protocol.integration.test.ts`：无数据库访问，是 Ristretto255 OPAQUE 客户端/服务端协议互操作与错误密码/篡改消息测试；不需要数据库回滚包装。
- `tests/drizzle-runtime.integration.test.ts`：直接验证显式测试数据库连接身份，以及 Drizzle transaction callback 失败后的真实 rollback；第二个用例本身就是 rollback 机制探针，不应再嵌套到共享测试包装器。
- `tests/auth-session-version.integration.test.ts`：旧 Session 普通版本校验用回滚事务；User 行锁与 Session 创建竞争用例保留独立连接，以验证 credential update 与 session persistence 的真实串行化。
- `tests/opaque-account-recovery-completion.integration.test.ts`：普通成功/过期/失败注入场景用回滚事务；设备锁顺序验证和并发 single-use 提交保留独立连接。
- `tests/calendar-data.integration.test.ts`：11 个普通 scope/role/CRUD/settings 场景用回滚事务；年度安排与法定规则导入/激活的 4 个并发串行化场景保留独立连接。
- 设备登记、Session 撤销、Recovery Code、Recovery Email、Password Reset Email 等测试中的并发 single-winner、锁等待、预算争抢和 half-open probe 竞争同样保留独立连接；其普通负向/状态转换/审计失败用例已按文件分批迁入回滚事务。



## 2026-12-26 — D4 完整测试矩阵验收与 Drizzle 分支合并门槛

- 当前测试目录共 22 个 `*.integration.test.ts` 文件。逐文件分类结果：
  - **普通回滚事务路径**：`auth-persistence`、`auth-session-version`（普通版本校验）、`calendar-data`（11 个普通场景）、`device-enrollment-challenge`、`device-enrollment-finish`、`device-enrollment-issuance`、`login-failure-audit`、`login-logout-audit`、`opaque-account-recovery-completion`（普通场景）、`opaque-account-recovery-email`（普通场景）、`opaque-auth-session`、`opaque-login-state`（普通场景）、`opaque-recovery-code-consumption`（普通场景）、`opaque-recovery-code-store`（普通场景）、`opaque-recovery-registration`（普通场景）、`opaque-registration-challenge`（普通场景）、`password-credential-audit`、`password-reset-email-control`（普通 generation/state 场景）。
  - **真实独立连接/已提交 fixture**：上述文件中的并发 single-winner、User/Device 行锁等待、Session 创建/撤销竞态、并发 key rotation、rate-limit UPSERT、reset-token cooldown 竞争、recovery/registration challenge 并发、email budget 与 SMTP half-open probe 等测试。它们不能由共享外层事务替代；fixture 通过 finally 清理或在测试结束重置全局控制行。
  - **独立运行的专项例外**：`opaque-login-completion` 使用独立 User/credential、临时 AUTH_KEY_FILE 与 key directory，测试并发 challenge 消费，finally 删除用户和临时密钥目录；`opaque-login-http` 启动独立 Next.js 子进程，finally 停止进程、删除用户、密钥目录和临时 build 输出；`opaque-protocol` 纯密码学协议互操作，不访问数据库；`drizzle-runtime` 验证测试库身份与 rollback 本身，不再嵌套 rollback helper。
- 辅助 fixture 已核实：`withUser`、`withOpaqueUser`、`withLegacyCredential` 内部均调用 `withRollbackTransaction`；`withRollbackDrizzleFixture` 通过事务注入 DB handle；`withDrizzleFixture` 为需要独立连接的场景创建已提交 fixture 并在 finally 删除。
- `password-reset-email-control` 的并发测试在 finally 调用 `resetControl()`；数据库不可用 fail-closed 测试不创建 fixture。
- 新增 `lib/db/schema/validators.ts`：24 张表 × select/insert/update = 72 个 validators；服务端拥有字段从 insert/update schema 排除。新增 `tests/drizzle-zod-schema.test.ts` 验证表覆盖数与关键字段边界，并加入 `pn test:unit`。
- 当前 HEAD 的 Push CI、PR 主质量门、Dependency Probe、PostgreSQL 16 Catalog Audit 均成功；主质量门包含 Typecheck、Unit + PostgreSQL integration、Next.js production build。
- 以上是研发测试层 D4 验收，不代表生产 Migration / 部署，也不关闭主线 Stage 4 的授权审计。


## 2026-12-26 — Drizzle 子任务合并状态（主线快照）

- PR #73 已于 2026-12-26 合并至 feat/opaque-rfc9807-prototype，merge commit e4d2f91ae78c57d5807218fa9dac2c6210503b26。
- 合并前精确 HEAD ef8fc3ecb34815b6aabf5c643efc21fd0a7e3a52 的 Push CI、PR 主质量门、Drizzle Dependency Probe、PostgreSQL 16 Catalog Audit 全部 success。
- PR #72 仍 Open / Draft / Unmerged。
- D0–D5 与 D4 回滚隔离清单已完成；CI wall-clock 的实际耗时比较仍未完成。
- 本文第 8 节中的历史分支/PR 状态和验收 SHA 是当时快照；以本节的合并记录为准。生产 Migration / 部署仍留到 Stage 10。


## 2026-12-26 — Mainline continuation after Drizzle merge

Drizzle migration has been merged (see merge record above). D0–D5 are closed. The remaining work tracked here is limited to historical CI duration comparison; mainline Stage 4 authorization and logical-reference audit proceeds in PROJECT-EXECUTION-STATUS.md and is not a Drizzle migration blocker.

## 2026-12-26 — CI gate consolidation (recovery)

- The main shared CI job retains essential Drizzle migration acceptance checks without separate Catalog Audit / Dependency Probe workflows: runtime and lifecycle contracts; empty PostgreSQL baseline and catalog fingerprint; additive forward migration failure rollback/retry; real `pnpm db:deploy` no-op; historical Prisma SQL SHA-256 archive verification; static DB policy and physical-FK/trigger checks.
- All checks share one PostgreSQL 16 service and one `pnpm install --frozen-lockfile`, avoiding duplicate workflow preparation while retaining the original D2 acceptance evidence.
- `drizzle.config.ts` explicitly sets `dbCredentials.url` from `DATABASE_URL`; without it the real CLI `drizzle-kit migrate` cannot connect even though the lower-level migrator works.
