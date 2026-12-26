# Prisma → Drizzle ORM 迁移实施计划

> 状态：已批准启动，分阶段实施；当前仅完成盘点与方案基线，尚未替换生产代码。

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
- [ ] drizzle-zod 用于表级 select/insert/update schema；HTTP DTO 仍是严格、独立、最小权限 Zod schema。
- [ ] 所有普通 integration test 自动 rollback；例外测试有显式理由、独立连接与清理断言。
- [ ] OPAQUE recovery、登录、设备登记/撤销、Session 撤销、密码重置、KEK 元数据、审计等事务/并发回归全部通过。
- [ ] 空库 Migration、DB policy、无物理 FK/Trigger、TypeScript safety、Unit、PostgreSQL integration、build 全部通过。
- [ ] 新 HEAD 的 Push / PR CI 均独立通过；PR #72 保持 Open / Draft / Unmerged。
- [ ] 对比迁移前后 CI wall-clock 与 PostgreSQL integration test 时长，使用实际 Actions 时间数据。

## 7. 当前明确不做

- 不改业务表结构或用户/授权语义。
- 不新增物理外键、用户 Trigger、Redis 或 Docker Compose。
- 不改 Node 24 / Next.js 16 / PostgreSQL 16 技术栈。
- 不在本次 ORM 迁移中同时升级 Next.js、React、PostgreSQL major 或 Zod major。
- 不降低覆盖率、测试、Migration 或安全门禁。
- 不合并或修改 PR #72 状态。
