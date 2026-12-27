# 全局数据库与 API 契约规范

> 状态：用户批准的全项目强制规范。
> 适用范围：平台所有关系型数据库及其 TypeScript 数据访问层，以及所有 API、Worker、Migration、测试和维护工具的适用契约。PostgreSQL + Drizzle + drizzle-zod 是关系型数据库统一技术路线；对象存储、文件存储等非关系型资源不因此转化为关系数据库。

## 1. 数据库权威技术栈

- Drizzle ORM 是当前项目及未来模块数据库 Schema、运行时查询和 Migration 的唯一权威。
- drizzle-zod 是数据库表派生 select/insert/update 校验 schema 的标准来源；不得在每个模块重新手写与数据库列重复的基础 schema。
- 历史 Prisma Migration 仅作为只读历史证据保存在 archive；不得执行、重放、用于空库初始化、迁移基线或运行时依赖。
- 不允许 Prisma 与 Drizzle 双重 Migration Authority、双写或长期兼容运行时。
- 新数据库必须从已审查、已提交的 Drizzle 初始基线 Migration 从空库初始化，再按顺序应用前向 Migration；不得依赖 Prisma 历史初始化。
- 每个独立应用拥有自己的 Drizzle schema、migration history、seed、连接配置、runtime/migrator 身份和测试数据库。

## 2. drizzle-zod 的全局使用边界

每张 Drizzle 业务表必须按需生成并维护：

- select schema：数据库读取行的可信结构校验/边界验证。
- insert schema：可写字段基础约束。
- update schema：可更新字段基础约束。

具体规则：

1. 使用 `createSelectSchema`、`createInsertSchema`、`createUpdateSchema` 或经审查的等价 drizzle-zod 派生方式。
2. 数据库派生 schema 只负责列类型、nullability、默认值和数据库字段边界；不能代替领域规则、授权、资源所有权、跨表逻辑引用、租户隔离和业务状态机。
3. API 输入 schema 必须从数据库派生 schema 做显式 pick/omit/extend/strict 组合，绝不能直接暴露整张表的 insert/update schema。
4. 服务端派生字段（id、ownerSubjectId、tenantId、role、scope、audit fields、credentialVersion、timestamps 等）必须 omit，并由可信上下文/领域服务生成。
5. 业务字段的长度、格式、枚举组合、跨字段约束、资源范围和业务不变量由 domain Zod schema 继续 refine/superRefine。
6. 外部对象默认 `.strict()`；unknown keys 必须拒绝，不得静默 strip 后继续执行敏感操作。
7. 任何表结构变更必须同步更新 Drizzle schema、drizzle-zod 派生契约、API DTO、Migration、测试和文档；CI 必须检查新表/字段是否遗漏派生校验。
8. 不得把 drizzle-zod schema 误当作权限校验或数据库完整性约束；逻辑引用仍由事务内权威 Service 验证。

## 3. API 输入/输出契约

- 所有 API 的 path params、query、headers、cookies、body 和 multipart metadata 均须使用 Zod 验证。
- 每个 Route Handler / Server Action / 外部事件入口必须声明输入 schema、可信 actor/context 来源、授权 operationKey、输出 DTO schema 和错误语义。
- API DTO 与 DB row 分离；响应使用显式 allowlist，禁止直接序列化 Drizzle row。
- 不接受客户端传入的 actorId、subjectId、tenantId、role、permission、ownerId 等安全主体字段作为授权依据。
- API contract 版本变化必须有兼容策略、消费者测试和必要迁移期。

## 4. 逻辑引用、事务和数据库权限

- 全项目禁止物理 Foreign Key、ORM relation navigation、外键模拟 Trigger、用户自定义 Trigger 和跨库 FK。
- 允许主键、唯一约束、索引、NOT NULL、非外键 CHECK 和其他单行局部约束。
- 逻辑引用由所属服务验证目标存在、状态、owner、tenant、scope、version 和关系一致性。
- 同一数据库内校验与写入必须在同一事务；按风险采用行锁、条件更新、advisory lock、唯一约束和版本控制。
- 跨数据库不宣称原子；使用正式 API、Outbox/Inbox/Receipt、幂等键、重试和恢复。
- Migration/Table Owner、Runtime、Backup/Restore、Audit Reader 等数据库身份必须分离；Runtime 不是表 owner。审计表 Runtime 仅 SELECT/INSERT。

## 5. 数据库测试回滚默认策略

- **默认每一个数据库集成测试用例使用独立事务，并在用例结束时自动回滚。** 这是所有未来模块的默认策略，不限于 Calendar。
- 测试 helper 必须确保成功、断言失败、异常和超时路径均执行 rollback/release；测试之间不得共享未清理的可变数据库状态。
- 以下场景允许不采用单事务回滚，但必须在测试旁/测试策略中登记原因、隔离方式和清理保证：
  - 需要验证真实 COMMIT 对其他连接可见性；
  - 需要真实并发竞争、独立连接、advisory lock 或锁等待；
  - 需要通过独立 HTTP 子进程/应用进程验证真实连接边界；
  - 需要验证 Migration、DDL、连接池、角色 ACL 或跨事务 Outbox 投递；
  - 测试目标本身是事务提交/回滚/恢复行为。
- 例外必须使用独立 disposable database/schema 或唯一数据命名空间，并有可靠 teardown；不得因自动回滚而破坏所测试的真实语义。
- 每个例外在测试代码中标注原因，并在 PR 测试映射中说明。

## 6. 数据库环境和连接保护

- 本地开发使用用户本机 PostgreSQL；不以 Docker Compose 为前提，不自动创建测试数据库，不猜测或回退连接目标。
- CI 使用 PostgreSQL 16 Alpine service 或受控隔离实例；各独立应用测试库和账号隔离。
- 任何 Migration/Seed/Reset/Integration Test 在写入前必须验证目标环境、数据库身份和专属凭据；无法确认即 fail closed。
- Runtime 与 Migration 凭据分离；迁移账号拥有 schema/table owner 权限，Runtime 只拥有运行所需最小权限。
- 不得将测试 URL、开发 URL 和生产 URL 混用。

## 7. 数据增长、检索和恢复

所有新增数据域遵守 [数据增长与检索架构](../DATA-GROWTH-AND-RETRIEVAL-ARCHITECTURE.md)：查询基线、索引、稳定游标分页、容量/性能指标、分区演进、冷热分层、只读副本、可重建投影、归档、备份和恢复。搜索/缓存/分析投影不得取代权威 PostgreSQL 数据源或绕过实时授权。
