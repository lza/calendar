# PostgreSQL 数据库设计与开发规范

> **2026-12-27 权威修订：** 本文早期 Prisma、`@relation`、Drizzle database client/CLI 章节是历史治理记录，不再是当前可执行技术要求。当前及未来模块统一使用 Drizzle ORM + drizzle-zod；Drizzle schema、Migration、runtime/migrator 权限和 API 派生校验以 [全局数据库与 API 契约规范](./database-and-api-contract-standard.md) 为准。物理 FK、ORM relation navigation、用户自定义 Trigger 仍全局禁止。


> 状态：用户批准的平台级数据库规范；当前实施事实以全局数据库与 API 契约规范及 CI 证据为准。
>
> 适用范围：SSO、Calendar 及所有未来业务子应用的 PostgreSQL 数据库、Drizzle Schema、SQL Migration、数据库访问代码和数据库运维流程。
>
> 本规范将阿里巴巴《Java 开发手册》、美团公开数据库治理实践中的通用原则，结合本项目 PostgreSQL、Drizzle ORM、物理数据库隔离和 SSO 授权架构要求进行适配。阿里手册中的 MySQL 专属类型、语法和存储引擎规则不直接套用于 PostgreSQL。
>
> 本文是数据库设计与开发基线，不代表所有条款已经在现有 Schema、Migration 或运行环境中实施。存量整改必须通过独立迁移计划完成。

## 1. 目标与基本原则

数据库设计必须同时满足数据正确性、安全性、可维护性、可观测性和可演进性。

1. **数据权威清晰**：每个事实只有一个权威写入方；不得在多个应用数据库中维护同一事实的可独立编辑副本。
2. **物理隔离**：SSO、Calendar 和未来每个子应用使用各自独立的 PostgreSQL 实例/集群、数据库凭据、网络访问策略、备份与恢复域。
3. **禁止物理外键**：所有表间引用和跨服务引用均为逻辑引用，由应用层负责校验；数据库不得声明或生成物理 Foreign Key Constraint。
4. **默认安全**：数据库连接、迁移、数据写入、审计和高风险查询均采用 fail-closed；配置缺失不得回退到可能包含真实数据的数据库。
5. **事务边界明确**：单数据库内需要保持一致的引用校验与写入必须在同一事务内完成；跨数据库不宣称原子事务。
6. **约束优先**：使用主键、唯一约束、非外键 CHECK、NOT NULL 和索引表达数据库能够可靠保证的局部不变量。
7. **最小权限**：应用运行账号、迁移账号、审计查询账号和审计写入账号分离。
8. **可验证**：Schema、Migration、SQL 和关键数据访问模式必须通过自动化检查；索引优化以真实 SQL 和执行计划为依据。
9. **渐进迁移**：新设计直接遵守本规范；存量表通过可审查、可回滚的迁移逐步整改，不进行无业务验证的大范围机械重命名或字段改造。

## 2. 数据库实例与应用边界

### 2.1 独立数据库实例

- SSO 数据库仅由 SSO 服务访问。
- Calendar 数据库仅由 Calendar 服务访问。
- 每个未来子应用使用独立 PostgreSQL 实例/集群和独立凭据。
- 不共享数据库账号，不允许子应用读取或写入 SSO 数据库。
- 禁止跨应用 SQL、跨库 JOIN、FDW、dblink，以及任何绕过服务 API 的跨库访问。
- 禁止通过共享数据库实例中的不同 schema 模拟物理隔离。不同应用应具有独立实例/集群、网络策略和备份恢复边界。
- 跨服务数据协作使用受认证服务端 API、版本校验、Transactional Outbox 和 Receipt；不得将其描述为跨数据库原子事务。

### 2.2 数据归属

- SSO 权威保存 Subject、认证凭据、Session、TenantMembership、平台组织、应用注册、资源 Manifest、权限、授权、授权策略和平台审计。
- Calendar 权威保存日历业务数据、节日、法定节假日规则、年度调休安排、用户日历设置和自定义节日。
- 子应用不得复制 SSO 用户凭据、角色表或授权决策事实。
- 子应用可保存不可变 Subject ID 作为业务记录的逻辑引用；账号逻辑删除不得级联删除、清空、匿名化或改写这些引用。
- 业务数据中的 Subject ID、Tenant ID、Organization ID、Application ID 等均是逻辑引用，不是物理外键。

## 3. 命名规范

### 3.1 新建数据库对象

新建表、列、索引、约束、枚举类型和数据库函数统一使用：

- 小写英文。
- 多个单词使用下划线分隔（snake_case）。
- 表名优先使用单数名词，表达单个实体或事实集合。
- 列名使用明确、稳定的业务词汇，避免拼音、缩写歧义和无意义前缀。
- 布尔列使用可读的状态语义，例如 `is_active`、`email_verified`；避免含糊的 `flag`、`status1`。
- 时间列明确表达时间含义，例如 `created_at`、`updated_at`、`expires_at`、`occurred_at`。
- 索引和约束命名应能识别表、字段和用途，例如 `uq_subject_email_normalized`、`idx_session_subject_expires_at`、`ck_schedule_year_range`。

历史 Prisma 命名映射说明仅供迁移追溯。当前 Drizzle TypeScript schema 使用项目统一命名映射规则，具体以全局数据库与 API 契约规范为准。数据库命名与应用语言命名不必强制相同。

### 3.2 存量兼容

- 不为追求命名统一而一次性重命名所有现有表和列。
- 存量 PascalCase/camelCase 对象在新功能开发中可以暂时保留。
- 新表、新列和新索引必须遵守本规范。
- 存量对象重命名必须有独立 Drizzle Migration 计划，评估 SQL、Drizzle schema/queries、报表、运维脚本、备份恢复和部署兼容性。
- 不允许在同一表中无理由混用多套命名风格。

## 4. 主键、逻辑引用与完整性

### 4.1 主键

- 每张业务表必须有稳定主键。
- 分布式服务、跨服务引用和客户端不可预测标识优先使用 UUID。
- 主键一经创建不得因业务状态变化而修改或复用。
- 不得把邮箱、昵称、业务名称等可变业务字段作为主键。
- 复合主键只在确有自然复合身份且能降低复杂度时使用；一般业务实体使用单列主键，业务唯一性另用 UNIQUE。

### 4.2 全局禁止物理外键（强制）

所有应用数据库均禁止物理外键约束，包括：

- SQL `FOREIGN KEY`、`REFERENCES`。
- `ON DELETE CASCADE`、`ON DELETE SET NULL`、`ON UPDATE CASCADE` 等外键动作。
- 任何 ORM 隐式生成的物理外键。
- Trigger、函数或其他数据库机制模拟外键、复合外键或跨表归属校验。
- 跨数据库外键或以 FDW/dblink 实现的跨库引用完整性。

历史 Drizzle schema 只允许标量 ID 的约束已由迁移完成；当前 Drizzle schema 不声明 ORM relation navigation。所有逻辑引用由领域服务在同一事务中校验。

### 4.3 应用层引用校验

所有逻辑引用必须由负责该事实的应用服务校验，至少包括：

1. 被引用记录是否存在。
2. 被引用记录是否处于允许的生命周期状态。
3. 引用双方的 Application、Tenant、Environment、ResourceDefinition、Manifest Version 等作用域是否一致。
4. 目标是否允许当前操作者或服务身份使用。
5. 目标是否已停用、撤销、过期或逻辑删除。
6. 写入时是否存在并发修改或状态切换风险。

对于同一数据库中的引用：

- 引用检查与依赖写入应处于同一个数据库事务。
- 根据并发风险使用行锁、条件更新、唯一约束或版本字段防止 TOCTOU 竞态。
- 不能只在事务外先查询目标存在，再无条件插入引用。
- 删除/停用目标前，应用服务应按业务规则检查并处理依赖；不得依赖级联删除。
- 对不可变历史引用，优先保留原 ID 和历史状态，不得擅自清理或改写。

对于跨数据库引用：

- 通过受认证的服务端 API 校验权威状态。
- 使用稳定 ID、版本号、幂等键、Outbox/Receipt 和必要的执行前复核。
- 明确处理超时、重复投递、版本不一致和目标服务不可用。
- 不得声称两个独立数据库能够通过本地事务实现原子提交。

### 4.4 可保留的数据库约束

禁止外键不等于放弃数据库完整性。允许并鼓励：

- PRIMARY KEY。
- UNIQUE / 部分唯一索引。
- NOT NULL。
- 非外键 CHECK。
- 普通索引、表达式索引和必要的部分索引。
- 适当的排他约束（确有时间区间或资源冲突需求时）。

约束只表达数据库自身能够稳定验证的局部不变量，不得把业务授权或跨表生命周期逻辑塞进 CHECK、Trigger 或数据库函数。

## 5. 字段类型与空值

### 5.1 类型选择

- 标识符按实际语义使用 UUID。
- 日期型业务事实（如节日日期、法定假期日期）使用 DATE。
- 需要精确时间点的字段使用带时区时间类型，统一按 UTC 写入；PostgreSQL 推荐 `TIMESTAMPTZ`。
- 布尔值使用 BOOLEAN，不使用整数模拟布尔值。
- 计数器、版本号、排序号和容量值使用合适的整数类型，并定义合法范围。
- 金额使用 NUMERIC/DECIMAL，不使用 REAL、DOUBLE PRECISION 或 JavaScript 浮点数承载精确金额。
- 文本长度按业务边界设定；不要为了“保险”将所有字段都设为无限 TEXT，也不要把可能增长的文本无依据地限制为过短 VARCHAR。
- 二进制数据使用 BYTEA；必须同时定义最大字节数、内容类型和读取/写入限制。
- 不使用 PostgreSQL 不支持或语义不等价的 MySQL 专属类型规则机械迁移。

### 5.2 时间字段

- 时间点统一以 UTC 存储，展示时按用户时区转换。
- 仅表示日历日期的字段使用 DATE，不得用午夜时间戳代替纯日期。
- 统一时间精度；新表建议使用 `TIMESTAMPTZ(3)`，避免不必要的精度差异。
- 业务事件发生时间与数据库写入时间需要区分时，分别保存 `occurred_at` 和 `recorded_at`。
- 可变记录按需使用 `created_at`、`updated_at`；不可变事件表不应为了字段形式统一而虚设可更新的 `updated_at`。
- 更新时间由 Drizzle 写入服务显式维护；原生 SQL、批处理和其他写入路径必须遵守相同更新时间契约。

### 5.3 NULL 与默认值

- 能确定必填的字段使用 NOT NULL。
- NULL 表示“未知/不存在/不适用”等明确语义，不得把 NULL 当作普通默认值。
- 对业务上必填的身份标识、规范化邮箱、状态、版本和时间字段，不得仅为迁移方便长期保持可空。
- 默认值必须代表稳定业务默认语义；不得用默认值掩盖调用方未提供必需数据。
- PostgreSQL UNIQUE 允许多个 NULL；需要全局必填唯一标识时必须同时使用 NOT NULL。
- 文本唯一性需先定义规范化规则。邮箱按去除首尾空白、统一小写进行规范化，不做 Gmail 点号或加号等供应商特定折叠；唯一性作用于规范化值。逻辑删除账号仍占用邮箱，不能释放邮箱给其他 Subject。

## 6. CHECK、UNIQUE 与状态不变量

### 6.1 CHECK

对数据库可独立验证的数值、日期和字段组合不变量使用 CHECK，例如：

- 结束日期不得早于开始日期。
- 年份、版本号、计数器、请求次数和容量值处于合法范围。
- 成对字段必须同时为空或同时非空。
- 固定单例配置表的主键值只能为规定值。
- 枚举值或状态字符串限制在明确集合内（如果未采用 PostgreSQL ENUM）。

新增计数器和版本字段时，应明确其是否允许 0；不得默认所有数字都必须大于 0。

CHECK 不得用于跨表存在性、用户权限、Tenant 成员关系、业务状态机或跨数据库校验。

### 6.2 UNIQUE

- 每项业务唯一性必须明确唯一范围和规范化规则。
- 多列 UNIQUE 应体现真实业务身份，不得为了支持 ORM 外键而重复创建无业务意义的组合唯一索引。
- 如果主键已经保证某列唯一，不得仅为引用关系再创建重复的 `(owner_id, id)` 唯一索引，除非该组合本身有独立业务语义。
- 部分唯一索引用于表达明确的条件唯一性；其谓词必须覆盖完整业务生命周期。
- 唯一约束是并发正确性保障的一部分，应用层仍需将冲突转换为稳定业务错误。

### 6.3 状态机

- 状态枚举、允许的转换、操作者权限和副作用由应用领域服务统一管理。
- 关键状态变更应在事务中使用条件更新或版本校验，防止并发重复消费。
- 不通过 Trigger 隐藏复杂业务状态机。
- 过期挑战或令牌不能只依赖定时清理释放唯一约束；创建新流程时应在同一事务中先把已过期记录显式转为 EXPIRED/REVOKED，再创建新记录。
- 状态字段和时间字段应共同定义终态语义，避免“expires_at 已过去但 status 仍 ACTIVE”无限阻塞新流程。

## 7. 索引与 SQL 性能

### 7.1 索引原则

- 索引必须服务于已知查询、排序、唯一性或清理任务。
- 先明确查询谓词、排序字段、分页方式和数据分布，再决定索引。
- 复合索引按常见过滤条件和排序顺序设计；关注 PostgreSQL B-tree 左前缀特征。
- 对高选择性、稳定过滤条件可评估部分索引。
- 对大小写不敏感或规范化查询，可评估表达式索引或专用规范化列。
- 不得对每个字段机械添加索引；索引会增加写入、存储、维护和 VACUUM 成本。
- 不得仅凭索引名称或列数判断冗余，需检查实际 SQL 和执行计划。
- 对低选择性布尔字段单独建索引前必须证明收益。

### 7.2 查询要求

- 禁止无业务边界的全表扫描式后台操作。
- 列表接口必须定义分页上限和稳定排序；大数据量场景优先评估 keyset pagination。
- 避免 `SELECT *`，只读取业务所需字段。
- 避免在循环中逐条查询导致 N+1；批量读取并控制结果集大小。
- 对批量更新/删除设置明确范围、数量上限和事务策略。
- LIKE/ILIKE 前置通配符、复杂 JSONB 条件和大范围排序必须通过真实执行计划验证。
- 统计、列表、导出和分页查询应复用一致的业务过滤条件，尤其是多租户和数据范围授权条件。

### 7.3 执行计划与监控

- 对核心查询使用 `EXPLAIN (ANALYZE, BUFFERS)` 在代表性测试数据上验证；不得在生产环境对可能有副作用的语句随意执行 ANALYZE。
- 关注实际行数与估算行数偏差、扫描方式、排序、临时文件、共享缓冲命中和执行时间。
- 根据慢查询、调用频率、锁等待、连接池饱和和写入放大持续治理。
- 索引新增或删除必须有查询证据、迁移风险评估和回归验证。
- 不以固定索引数量作为质量指标。

## 8. JSONB、半结构化数据与版本化

- JSONB 只用于结构天然可扩展、结构版本化或需要整体快照的字段，不替代核心关系字段和高频过滤列。
- 每类 JSONB 必须有对应的 Zod Schema 或等价运行时校验。
- 对外部导入、API 输入和持久化 JSON 均需校验类型、范围、必填字段和未知字段策略。
- 长期持久化的 JSON 结构必须有 `schemaVersion` 或等价版本信息，并定义升级/兼容策略。
- 原始导入快照与规范化业务结构应明确区分；保留原始内容时可记录 content hash、来源和导入时间。
- JSONB 不得成为绕过授权、唯一性、引用完整性或审计要求的通道。
- 高频查询字段应在必要时规范化为独立列或受控投影；不得无依据地为所有 JSON key 建立 GIN 索引。
- Manifest、授权策略和数据范围 DSL 必须使用受限、版本化、机器可验证的 Schema；禁止存储任意 SQL/JavaScript 并在运行时执行。

## 9. 二进制字段与敏感数据

- BYTEA 必须有应用层最大字节限制；必要时再用数据库 CHECK 限制长度。
- 头像等媒体字段应验证 MIME allowlist、真实文件格式、尺寸和解码安全；内容类型字段与二进制字段的空值关系必须明确。
- OPAQUE record、wrapped key、nonce、auth tag、SPKI 等协议数据必须校验长度、编码和用途。
- 不在数据库中保存明文密码、恢复码、Bearer Token、Cookie、密钥或完整敏感协议消息。
- 密钥材料应使用专门密钥管理方案；数据库中只存必要的密钥标识、密文或受控包装数据。
- 业务日志、错误日志、审计 metadata 不得泄露凭据或原始敏感请求体。
- 数据保留、删除和恢复必须遵循平台账号逻辑删除、历史引用保留和永久审计政策，不得擅自清理用户资料或用户引用。

## 10. 事务、并发与幂等

- 事务边界围绕一个数据库实例内的业务不变量设计。
- 不跨越外部网络请求长时间持有数据库事务或行锁。
- 事务内完成逻辑引用校验、写入、版本更新和 Outbox 事件创建。
- 对并发消费、一次性挑战、Refresh Token rotation、恢复流程和幂等请求，使用唯一约束、条件更新和明确状态转换。
- 对关键更新使用乐观版本号或条件谓词，检测丢失更新。
- 对锁定操作定义稳定锁顺序，减少死锁；对死锁和序列化失败设计有限重试与幂等保证。
- 不使用跨库 2PC、通用分布式锁平台或复杂租约体系替代清晰的服务边界。
- 跨库事件至少一次投递；消费者必须幂等。相同来源事件 ID 但 payload hash 不同应拒绝并告警。
- Outbox 事件与源业务变更在同一数据库事务中提交；Receipt 记录目标服务接收情况，不宣称跨库原子性。

## 11. 迁移与数据库变更管理

### 11.1 Migration 基线

- 所有结构变更必须通过版本化 Migration；禁止直接在生产数据库手工改 Schema 后不回填迁移文件。
- Migration 必须可审查、可追踪、可在隔离环境重复验证。
- 不修改已应用的历史 Migration；需要修复时新增前向 Migration。
- Migration 必须与目标 Drizzle schema 一致；不能只改 Schema 而遗漏 SQL，也不能只改 SQL 而使 Drizzle schema 漂移。
- Drizzle Migration 中不得创建物理外键或外键模拟 Trigger。
- 数据迁移需定义来源、目标、校验方式、批次、失败恢复和重复执行行为。

### 11.2 安全执行

- 迁移命令不得在缺少 DATABASE_URL 时回退到默认本地数据库或其他非明确目标。
- `DATABASE_URL` 缺失、格式不合法、目标实例不符合预期时必须 fail closed。
- `db:reset` 等破坏性命令必须显式确认数据库身份，并限制仅可在隔离开发/测试库使用。
- 测试、开发和生产数据库必须使用独立连接串、凭据和访问策略。
- 生产迁移使用独立迁移账号；应用运行账号不得拥有 DDL 权限。
- Migration 前应备份并验证恢复路径；高风险变更应使用 expand/contract：先兼容扩展，再迁移数据和应用，最后移除旧结构。
- 不允许在生产库上运行测试、reset 或开发迁移命令。

### 11.3 变更审查

每个数据库变更 PR 至少说明：

1. 变更目的和业务场景。
2. 影响的表、列、索引、约束及数据量。
3. 是否影响逻辑引用、租户隔离、资源归属、审计和权限查询。
4. 是否可能锁表、重写大表、造成长事务或显著写放大。
5. 迁移、回滚/前向修复策略。
6. 自动化测试和数据校验方式。
7. 对旧应用版本、后台任务和并发写入的兼容窗口。

## 12. 数据库权限、审计与运维安全

### 12.1 账号分离

至少区分：

- Migration/DDL 账号：只用于受控发布流程。
- Application Runtime 账号：仅拥有运行所需的 SELECT/INSERT/UPDATE/DELETE 等最小权限，不拥有 DDL 权限。
- Audit Query 账号：只读，不能修改或删除审计数据。
- Audit Writer：仅能按受控接口追加审计记录，不允许 UPDATE/DELETE/TRUNCATE。
- Backup/Restore 账号：由运维流程单独管理。

凭据不得提交到仓库、写入日志或通过共享开发配置传播。

### 12.2 审计

- 认证、授权、管理员操作、敏感数据读取和导出均纳入统一审计设计。
- 审计事件追加写入；业务角色不得修改或删除历史审计。
- 审计查询本身也必须记录访问事件。
- 审计记录不得包含密码、OPAQUE 消息/record、恢复码、Token、Cookie、密钥或原始请求体。
- 永久保留要求必须配套不可变归档/WORM、完整性验证、独立备份和恢复演练；仅设置数据库表权限不足以单独证明永久不可篡改。
- 审计数据分区、唯一标识、哈希链和跨服务 Receipt 的设计遵守 SSO 授权与审计架构规范。

### 12.3 备份与恢复

- 每个数据库实例独立定义备份策略、RPO、RTO、保留周期和恢复负责人。
- 备份必须加密，访问权限独立于应用运行账号。
- 定期执行恢复演练，验证数据一致性、密钥依赖、迁移顺序和服务恢复。
- 不能把“备份任务成功”视为“恢复能力已验证”。

## 13. PostgreSQL 与 Prisma 实施约束

- Drizzle schema 是应用模型声明，不是物理数据库约束的唯一证据；必须检查实际生成的 Migration SQL。
- Drizzle schema 必须保持零 `@relation` 和零 model-to-model relation fields；所有逻辑引用使用标量 ID。
- 对 旧 ORM 自动更新时间字段、默认值、事务隔离和原生 SQL 的行为差异必须有明确约定。
- 原生 SQL 必须参数化；禁止拼接不可信输入生成 SQL。
- 原生 SQL 修改记录时必须同步维护 Drizzle 写入契约要求的更新时间、版本字段和 Outbox。
- 使用连接池时，明确连接上限、超时、空闲回收和事务连接占用；不同应用不能共享数据库连接池凭据。
- 数据库迁移、Drizzle database client 生成和应用构建应有明确顺序；每个应用独立管理自己的 schema、migration 和数据库连接配置。
- PostgreSQL 特有能力（JSONB、部分索引、表达式索引、RLS 等）可按业务需要使用，但必须有测试和运维说明。
- RLS 可作为稳定租户隔离边界的纵深防御；不能替代服务端 PEP、业务对象关系校验和 SSO 授权决策。

## 14. 自动化验收门禁

CI 和数据库治理脚本至少应逐步覆盖以下检查：

### P0：必须阻断

- [x] Drizzle schema 不包含 ORM relation navigation；全部 Migration 应用后的 CI PostgreSQL 目录中不存在物理 FOREIGN KEY。
- [x] 历史 Migration 保留不改写；前向清理 Migration 删除存量 FK，静态门禁禁止新增 `FOREIGN KEY` / `REFERENCES` / `ON DELETE CASCADE/SET NULL`。
- [x] CI PostgreSQL 目录中不存在用户定义 Trigger；静态门禁禁止新增模拟外键 Trigger。
- [x] Drizzle schema 不包含 `@relation`、model-to-model relation fields 或 `relationMode = "prisma"`。
- [ ] 数据库连接配置缺失时迁移命令 fail closed，不回退到默认数据库。
- [ ] 破坏性 reset 命令拒绝生产目标和未明确识别的数据库目标。
- [ ] 应用运行账号没有 DDL 权限。
- [ ] SSO、Calendar 和子应用不共享数据库连接凭据。

### P1：结构与正确性

- [ ] 必填字段使用 NOT NULL。
- [ ] 业务唯一性有 UNIQUE/部分唯一索引支撑，NULL 和大小写语义明确。
- [ ] 数值范围、日期区间和成对字段有必要 CHECK。
- [ ] 所有 JSONB 输入均有版本化运行时 Schema 校验。
- [ ] BYTEA 字段有最大尺寸和内容类型限制。
- [ ] 逻辑引用在应用层校验，并在并发场景中与写入保持事务一致。
- [ ] 过期挑战不会因未更新状态而长期占用活动唯一索引。
- [ ] 账号逻辑删除不会清除 Subject ID、邮箱、个人资料或子应用历史引用。

### P2：性能与运维

- [ ] 核心查询有代表性执行计划记录。
- [ ] 索引新增/删除有查询证据和回归结果。
- [ ] 慢查询、锁等待、连接池和容量指标可观测。
- [ ] 备份恢复演练有记录。
- [ ] 审计只读/追加写账号权限经过验证。
- [ ] 生产 Migration 有备份、兼容窗口和恢复方案。

自动化扫描不得只依赖简单字符串 grep；应结合 Drizzle schema 解析、Migration SQL 检查和 PostgreSQL 系统目录检查。字符串扫描可以作为快速门禁，但不能作为唯一证明。

补充说明：历史 ORM 的 `relationMode = "prisma"` 不会在数据库创建物理外键，但 Drizzle database client 仍会模拟部分引用约束和 referential actions；创建记录时不会模拟外键存在性检查，原生 SQL 也不受模拟保护。因此本项目明确禁止 `relationMode = "prisma"` 和所有 `@relation` 导航字段，统一使用标量 ID 与显式应用层事务校验。


## 15. 存量数据库整改路线

存量数据库不应一次性大改。建议按以下顺序推进：

### 阶段一：连接与结构安全基线

1. 移除 Drizzle schema 中全部 `@relation` 和 model-to-model relation fields，仅保留标量逻辑引用；禁止使用 `relationMode = "prisma"`。
2. 新增前向 Migration，移除现存物理外键。
3. 将由 Trigger 实现的跨表归属/引用校验迁移到应用服务事务。
4. 修复 DATABASE_URL 缺失时的默认连接回退。
5. 对 reset、migrate、deploy 命令增加环境和目标数据库保护。
6. 增加自动化扫描，阻止新增物理外键和外键模拟 Trigger。

### 阶段二：数据模型完整性

1. 审查可空字段、唯一性和规范化语义。
2. 补充数值、日期、成对字段等 CHECK。
3. 修复过期挑战与部分唯一索引的生命周期协调。
4. 删除仅为旧物理外键服务、且无独立业务意义的冗余组合唯一约束。
5. 为 JSONB、BYTEA 和协议数据补充运行时校验与大小限制。

### 阶段三：SSO / Calendar 物理拆分

1. 分别建立 SSO 与 Calendar 的独立 PostgreSQL 实例、凭据、备份和网络策略。
2. 分离 Drizzle schema、Migration、Seed 和连接配置。
3. 迁移身份认证、会话、凭据、密钥、恢复和平台审计到 SSO。
4. Calendar 仅保留日历业务数据，并通过 OIDC/SSO SDK 获取身份与授权能力。
5. 使用稳定 Subject ID 作为逻辑引用，不复制用户凭据或授权表。

### 阶段四：平台授权与审计模型

1. 按 SSO 授权架构建立 Resource Manifest、AuthorizationGrant、Role、Policy、PDP 和版本模型。
2. 审计采用追加写入、独立查询身份和不可变归档。
3. 子应用通过 PEP 将 SSO 数据范围约束转换为本地查询条件。
4. Outbox/Receipt 与版本校验负责跨服务协作，不依赖跨库外键或原子事务。

### 阶段五：持续数据库治理

1. CI 强制执行 Schema/Migration 静态检查和隔离 PostgreSQL 集成测试。
2. 对关键 SQL 建立执行计划基线。
3. 定期审查慢查询、索引、锁、连接池和容量。
4. 定期演练备份恢复和审计完整性验证。

## 16. 规范优先级与例外

- 本规范适用于所有新数据库设计和新 Migration。
- 本规范与已确认的 SSO 安全、授权、审计、账号保留和物理数据库隔离决策共同生效。
- 若某条规范与平台已经明确确认的安全不变量冲突，以更严格的安全不变量为准，并修订规范文本。
- 不得以 ORM 默认行为、框架生成结果或“业界通常如此”为理由绕过本规范。
- 例外必须记录原因、影响范围、风险、补偿控制和到期复审时间；物理外键禁令、跨应用数据库物理隔离和禁止生产数据破坏性操作不设普通项目例外。
- 任何规范修订必须经过架构审查并记录版本变化。


## 17. 存量数据库安全基线整改进度（2026-12-22）

本节记录现有单体项目向平台级数据库规范收敛的实施状态。规范条款与代码实施状态必须分开标记。

### 17.1 已实施的保护性改动

- [x] 新增 `lib/database-target.ts`，集中校验数据库连接串、`DATABASE_ENVIRONMENT`、操作类型、数据库名称和危险操作确认值。
- [x] 新增 `scripts/assert-database-target.ts`，在数据库命令执行前连接 PostgreSQL，并核对 `current_database()` 与连接串中的目标数据库名称；可通过 `DATABASE_EXPECTED_SERVER_ADDRESS` 进一步固定服务端地址。
- [x] Drizzle 配置和运行时 Drizzle database client 在缺少 `DATABASE_URL` 时不再指向真实本地 `calendar` 数据库，而使用不可路由的 `127.0.0.1:1/UNCONFIGURED_DO_NOT_CONNECT` 哨兵连接。该哨兵只为数据库无关的 Drizzle database client 生成/模块导入提供占位，任何数据库操作都不能通过它访问真实数据库。
- [x] `db:init`、`db:migrate`、`db:deploy`、`db:reset`、`db:studio`、`db:seed-admin`、`db:seed-festivals`、密钥注册表审计/登记及 OPAQUE 测试账号 fixture 命令已增加目标校验前置步骤。
- [x] Drizzle Kit 配置对直接执行的 `migrate dev/reset/deploy`、`studio` 进行环境与目标校验；禁用绕过 Migration 的 `prisma db push`。
- [x] `db:reset` 禁止生产环境；开发环境仅允许 loopback PostgreSQL，且必须把 `DATABASE_RESET_CONFIRMATION` 设置为目标数据库名；测试环境必须使用 `*_test` 数据库，且 `DATABASE_URL` 与 `AUTH_PERSISTENCE_TEST_DATABASE_URL` 完全一致。
- [x] 测试环境 Seed 仅允许写入与专用测试 URL 完全匹配的 `*_test` 数据库；Seed 命令禁止生产环境。
- [x] 新增纯单元测试覆盖缺失连接串、环境不匹配、远程开发库、危险重置确认、测试库名称/连接串和生产 Seed 拒绝等规则。
- [x] 测试命令已区分 `test:unit`（不需要数据库）、`test:integration`（必须先验证专用 `*_test` PostgreSQL 身份）、`test:all`；默认 `pn test` 和 `pn check` 均执行完整测试，不再因测试库缺失而静默跳过整组集成测试。
- [x] `pnpm db:audit-policy` 提供静态报告；`pnpm db:check-policy` 严格检查零 ORM relation、零危险 referential action 和禁止新增 FK/Trigger Migration，已纳入 CI 阻断门禁；`pnpm db:assert-no-physical-fks` 在隔离 PostgreSQL 中验证 FK/用户 Trigger 目录为零。
- [x] `.env.example` 已补充 `DATABASE_ENVIRONMENT=development`、专用测试数据库变量和 reset 确认变量说明。

本轮没有连接 PostgreSQL、没有执行 Migration/Seed/Reset，没有访问或修改任何真实数据库。

### 17.2 本地使用要求

本地开发环境在 `.env` 中明确设置：

```dotenv
DATABASE_ENVIRONMENT=development
DATABASE_URL=postgresql://<local-user>:<password>@localhost:5432/<development-database>?schema=public
```

执行开发数据库重置前，另行设置：

```dotenv
DATABASE_RESET_CONFIRMATION=<exact-development-database-name>
```

测试环境必须先由开发者手动创建独立 PostgreSQL 数据库，再设置：

```dotenv
DATABASE_ENVIRONMENT=test
AUTH_PERSISTENCE_TEST_DATABASE_URL=postgresql://<test-user>:<password>@localhost:5432/<project_name>_test?schema=public
DATABASE_URL=postgresql://<test-user>:<password>@localhost:5432/<project_name>_test?schema=public
DATABASE_RESET_CONFIRMATION=<exact-test-database-name>
```

不得把开发数据库 URL 复制为测试 URL。没有专用测试库时，不运行数据库集成测试或 reset；先提示创建并验证，不自动创建数据库。

### 17.3 尚未完成的结构性整改

- [x] 当前 Drizzle schema 已移除全部 `@relation` 和 model-to-model relation fields；`relationMode = "prisma"` 禁止使用。
- [x] 新增前向 Migration `20261223120000_remove_physical_foreign_keys`，清理全部历史物理 FK；CI 空库与隔离库目录检查通过。
- [x] 已新增前向 Migration `20261222181000_remove_opaque_recovery_owner_trigger` 删除历史同账号归属 Trigger/Function，并增加跨用户恢复事务引用拒绝集成断言；[ ] 尚未在隔离 PostgreSQL 上执行 Migration 和回归测试。
- [ ] 尚未完成所有 Prisma 写入路径、原生 SQL、批处理和并发路径的应用层引用完整性审计。
- [ ] 尚未生成覆盖所有现存逻辑引用的应用层校验矩阵和负向测试。
- [x] Schema/Migration 静态门禁与 PostgreSQL catalog 门禁已加入 CI；禁止新增物理 FK、REFERENCES 和 Trigger。
- [ ] 尚未在生产数据库执行前向清理 Migration；生产目录、存量孤儿数据和索引需在独立发布窗口核验。

**当前状态：** Schema 标量 ID 化、应用层引用服务审计、前向 FK 清理 Migration、CI 静态与 catalog 门禁均已完成。剩余工作是按独立生产发布流程执行 Migration 并核验生产目录；不得修改已应用的历史 Migration。

以上进度只表示保护性代码已提交；尚未经过本地 typecheck、单元测试、集成测试或数据库实测验收。


### 17.4 现有 Drizzle schema / Migration 历史基线快照（2026-12-22）

本次逐文件读取当前 PR 分支中的 Schema 和全部历史 Migration，得到以下仓库级事实：

| 检查项 | 静态结果 |
|---|---:|
| Prisma Model | 23 |
| Prisma Enum | 10 |
| Prisma `@relation` 声明（历史基线） | 29 |
| ORM relation navigation | 未配置 |
| 历史 SQL Migration | 22 |
| 历史物理外键约束定义（历史基线） | 32 |
| 用于同账号归属校验的 Trigger | 1 |
| 对应 Trigger Function | 1 |

32 个物理外键定义主要分布在：

- 初始用户设置/自定义节日与 User 的关联。
- Session、Credential、Device、RecoveryChallenge、SecureChannel 与 User/Session/Device 的关联。
- StatutoryRuleSet、AnnualHolidaySchedule 的导入者关联。
- AuthKeyRotation 与 OpaqueServerKeyVersion 的单列及复合用途关联。
- OpaqueLoginState、OpaqueRegistrationChallenge、OpaqueAccountRecovery、OpaqueRecoveryCode 和恢复注册挑战之间的关联。

需要特别注意的语义冲突：

1. 多处 `ON DELETE CASCADE` 与账号逻辑删除、永久保留个人资料及用户引用的已确认规则冲突。后续必须先确认账号删除/停用只改变状态，不通过物理删除 User 触发关联数据删除。
2. `AuthAuditEvent.userId` 使用 `ON DELETE SET NULL`，与审计主体引用永久保留的要求冲突；必须保留原 Subject ID。
3. `OpaqueRecoveryCode.consumedByRecoveryId` 使用 `ON DELETE SET NULL`，需要确认恢复记录保留策略和引用完整性，不能简单清空历史引用。
4. AuthSession/AuthDevice、AuthKeyRotation/KeyVersion、OpaqueRecoveryCode/Recovery 等复合关联，需要将“目标存在、同一用户、同一用途/版本、状态合法”的校验落实到服务层事务。
5. 当前 Trigger `enforce_opaque_recovery_code_owner` 负责阻止恢复码和消费恢复事务属于不同 User。移除前必须确认消费服务在同一事务中完成相同校验，并有跨用户、并发和原生 SQL 绕过路径的负向测试。

**审计边界：** 上述数字来自 Git 仓库中的 Drizzle schema 和 22 个 Migration 文件，不代表当前 PostgreSQL 实例的实际约束数量。本轮没有连接数据库系统目录查询 `pg_constraint`、`pg_trigger`，没有执行 `EXPLAIN ANALYZE`，也没有验证存量数据是否存在孤儿引用。

### 17.5 下一步结构性整改任务

1. 按 29 个 ORM relation 建立“引用字段—写入入口—校验服务—事务边界—并发保护—负向测试”矩阵。
2. 逐项确认所有 `onDelete` 行为对应的业务语义，删除所有依赖级联删除/置空的业务假设。
3. 先补应用层校验与集成测试，再调整 ORM relation 配置。
4. 恢复码消费服务已在同一事务中按 User ID 查询 Recovery，并以同一 User ID 定位/更新 RecoveryCode；已补充跨用户 recoveryId 负向集成断言，并新增前向 Migration 删除 Trigger/Function。必须先在隔离测试库验证该负向测试，再将 Migration 应用到其他环境。
5. 对全部历史外键通过新增前向 Migration 移除；不得修改已经应用的历史 Migration。
6. 在隔离 PostgreSQL 测试实例上执行完整 Migration、并发和数据完整性回归；本地无测试库时先提示用户手动创建。
7. 静态审计 `pnpm db:audit-policy` 报告确认无遗留后，再启用 `pnpm db:check-policy` 严格门禁。

在以上任务完成前，不得将“禁止物理外键”描述为已经在数据库实例中落实。


### 17.5 当前整改状态（2026-12-23）

- 当前 Drizzle schema：0 条 `@relation`、0 个 model-to-model relation fields、0 个 `onDelete` referential actions。
- 当前 Drizzle 配置：不使用 `relationMode = "prisma"`。
- 前向 Migration：`20261223120000_remove_physical_foreign_keys`。
- CI 独立空库和主隔离测试库：Migration 后 `pg_constraint.contype = 'f'` 为零，用户定义 Trigger 为零。
- 严格静态门禁与数据库目录门禁均在 Push / Pull Request CI 中阻断执行。
- 生产数据库尚未执行该 Migration；须在生产发布流程中备份、执行、复核目录并验证应用读写。


## 2026-12-26 ORM authority update

当前 Calendar 数据库 Schema、Migration、运行时查询和表级派生校验均以 Drizzle 为唯一权威。本文此前有关 Drizzle schema、Drizzle database client、Drizzle Kit 和 `@relation` 的约束属于历史治理记录，不再描述当前可执行技术栈；当前静态门禁检查 `lib/db/schema/` 中的 Drizzle `foreignKey()`、`.references()`、`relations()` 和危险删除动作，并检查 Drizzle migrations 与 PostgreSQL 目录。原始 Prisma SQL 仅作为只读证据保存在 `archive/prisma-migrations/`。
