# Serverless 容器运行硬性约束（架构补充决议）

> 状态：已确认的架构约束；与旧部署草案冲突时，以本文为准。
> 适用范围：SSO、Calendar、未来所有子应用、API、Worker、Migration Job 和独立基础设施容器。
> 当前仓库仍是根目录 Calendar 应用。本文规定目标架构和逐步实施门禁，不表示尚未完成的 Monorepo、PgBouncer、Redis、OTel 或云端部署已经上线。

## 1. PostgreSQL 与 PgBouncer

### 1.1 统一连接拓扑

生产环境中，所有应用模块、API、Worker、定时任务和 Migration Job 均通过 PgBouncer 访问 PostgreSQL，不允许应用容器绕过 PgBouncer 直连数据库。

PgBouncer 是独立 OCI 容器/服务，不与任一业务应用进程捆绑；具备独立健康检查、资源限制、连接容量预算和水平伸缩能力。应用实例数量变化不应直接导致 PostgreSQL 连接数同比增长。

- PgBouncer 与 PostgreSQL 分别部署、分别扩缩容。
- 所有连接使用 TLS；数据库凭据由运行环境注入，不写入镜像。
- PgBouncer 对外提供稳定的 PostgreSQL 协议端点；应用只配置标准 DATABASE_URL，不依赖厂商连接代理 SDK。
- PgBouncer 的容量以数据库可承受的 server connection 总预算为上限，必须预留管理连接、故障切换和迁移窗口余量。
- PgBouncer 多实例扩容时，必须防止每个实例都按完整数据库容量创建 server pool；按实例数分配 pool budget，并监控总连接数。

### 1.2 应用进程内连接池

每个数据库访问模块必须遵循：

1. 使用 globalThis 保存该 Node.js 进程的 pg.Pool 和 Drizzle database client 单例；开发、测试、生产环境一致，不能只在非生产环境缓存。
2. 单个容器实例内的并发请求复用同一连接池，不得按请求或业务函数创建新 Pool/Drizzle database client。
3. 单个容器实例、单个数据库模块的连接池上限必须为 3～5，默认 5；通过 DATABASE_POOL_MAX 注入时必须校验为整数且范围为 3 到 5，超出即启动失败。
4. 不把进程内连接池误认为跨容器共享连接池；跨实例连接复用与数据库连接总量治理由 PgBouncer 完成。
5. 连接池需要设置连接超时、空闲回收、错误日志和优雅关闭策略；不得输出连接串或认证信息。

连接预算按“应用实例数 × 每实例数据库模块数 × 每模块 pool max”计算。这是 PgBouncer 客户端连接压力预算；PgBouncer 的 server pool 另行按数据库容量控制。

### 1.3 PgBouncer Pool Mode 与 Migration

- 常规 Web/API/Worker 请求优先使用 PgBouncer transaction pooling。
- 必须对所选 PgBouncer 版本、Drizzle ORM/node-postgres adapter、pg 驱动、prepared statements、事务、临时表、session 参数和 advisory lock 行为执行自动化兼容性测试。
- Migration Job 仍必须通过 PgBouncer；为 Migration 提供独立、受限的 session-pooling 端点/池，以保留 Drizzle Migration 所需的会话级 advisory lock 和连接语义。该池只供单实例 Migration Job 使用，不能被普通请求复用。
- 事务池与 Migration 池使用不同连接配置/环境变量；生产凭据最小权限化。Migration 连接池不得绕过 PgBouncer 直连数据库。

## 2. 数据库 Migration 发布门禁

- 严禁 Web/API/Worker 容器启动脚本执行 任何 Schema 变更命令 或任何 Schema 变更。
- CI 对空 PostgreSQL 数据库执行 Migration 验证，作为独立 Job；单独 Job 成功后，才允许继续构建验收/发布链。
- 生产发布时，Migration 是独立的一次性 Job，单实例执行，并使用 PgBouncer 的 Migration session-pooling 端点。
- 应用滚动部署必须依赖 Migration Job 成功；Migration 失败时立即停止发布，不启动新版本应用实例。
- Migration Job 必须锁定待发布镜像/提交、Migration 目录和目标环境；禁止多个发布流水线同时对同一数据库执行迁移。
- Migration 按 Expand -> Backfill -> Contract 设计，保证滚动发布期间旧、新应用版本短期兼容。
- 容器入口只启动应用服务器，不执行数据库迁移、seed、reset 或数据库审计写操作。
- Migration 的成功、失败、执行者、版本、耗时和目标环境写入结构化日志及发布审计。

## 3. 环境配置与密钥

- 数据库连接串、PgBouncer 地址、Redis 地址、SMTP、OIDC/JWT 密钥、加密密钥、OTel endpoint 和运行参数通过环境变量或受控 Secret 文件注入。
- 代码仓库只保留变量名称、类型、默认非敏感值和 .env.example 模板；不得提交真实凭据、私钥、云厂商配置文件或云服务账号 JSON。
- 不在 Docker build args、镜像层、Next.js public 环境变量、日志或构建产物中写入 Secret。
- 应用代码只读取标准环境变量/文件路径，不导入 AWS/Azure/GCP/OCI Secret Manager SDK。
- 云厂商身份凭据仅在部署适配层使用 GitHub OIDC 获取短期凭据；应用运行时不持有长期云访问密钥。
- Redis 首期仍不作为权威数据源；启用时地址和认证通过环境变量注入，缓存失效与版本检查规则保持 fail-closed。

## 4. 日志、追踪与指标

### 4.1 结构化日志

所有容器统一输出单行 JSON 日志到 stdout/stderr，禁止写入容器本地日志文件。日志至少包含 timestamp（UTC ISO 8601）、severity、service.name、service.version、deployment.environment、event.name、trace_id、span_id、request_id/correlation_id，以及安全允许的业务对象标识、结果码、耗时和错误分类。

关键节点必须记录开始/成功/失败结果和耗时，包括登录与认证状态转换、授权决策、租户上下文解析、敏感操作许可/撤权、数据库事务边界、Outbox 投递、邮件发送、密钥轮换、Migration 和外部服务调用。

严禁记录密码、OPAQUE 消息/record、Cookie、Access/Refresh Token、恢复码、JWT 私钥、数据库连接串、Secret、原始敏感请求体或完整个人资料。异常日志只记录经过脱敏的错误类型、稳定错误码和必要堆栈；不能直接序列化请求对象。

### 4.2 OpenTelemetry

- 所有应用和 Worker 使用 OpenTelemetry 标准 API/SDK，输出 traces、metrics，并通过 OTLP/HTTP 或 OTLP/gRPC 导出。
- 通过环境变量配置 OTEL_SERVICE_NAME、OTEL_EXPORTER_OTLP_ENDPOINT、OTEL_EXPORTER_OTLP_PROTOCOL、采样率和资源属性。
- 业务代码不得依赖单一 APM 厂商 SDK、私有 trace 格式或日志 agent API。
- 自动传播 W3C Trace Context；跨服务调用和 Outbox/Worker 应保留可关联的 trace/correlation ID。
- 数据库查询、外部 HTTP、PgBouncer 连接等待、Migration、Outbox、授权决策应有适当 span/metric。
- 普通应用日志与永久 AuditEvent 是不同通道：审计仍写入权威数据库及不可变归档，不能仅依赖 stdout 日志保留审计证据。

## 5. Next.js 无厂商绑定运行方式

- 所有 Next.js 应用必须启用 output: "standalone"，通过 Next.js 自带 Node server 在 OCI 容器中运行。
- 运行容器必须绑定 HOSTNAME=0.0.0.0，监听平台注入的 PORT；不得假设生产端口恒为 3000。
- Docker 使用多阶段构建：依赖安装/编译阶段包含开发工具链，运行阶段仅复制 standalone server、静态资源、public 资源及明确需要的运行时资产。
- 容器使用非 root 用户；运行镜像不包含完整源码、测试文件、Git 历史、开发依赖或其他无关应用。
- 不依赖 Vercel 专有 Runtime、部署配置或平台专属 Next.js Adapter。

### 5.1 跨实例缓存

- 容器内存和本地磁盘都视为实例私有、易失、不可共享。
- 禁止依赖 Next.js 默认本地文件系统缓存实现跨实例 ISR/Data Cache 一致性。
- 需要 ISR/Next Data Cache 时，必须配置共享 Cache Handler；未配置共享 Handler 前，禁用依赖跨实例一致性的 ISR/缓存功能。
- Rate limit、Session、授权版本和其他共享状态必须放入 PostgreSQL 或经过明确设计的共享存储；不得使用进程内 Map 或本地文件作为权威状态。
- Redis 后续可作为共享缓存/限流存储适配器，但不能替代 PostgreSQL 权威授权状态、审计或执行栅栏。

## 6. Monorepo 镜像裁剪

当前仓库尚未完成 pnpm workspace/Turborepo 拆分，因此本阶段不能提前执行 turbo prune，也不能伪造不存在的 workspace package。

Monorepo 完成后，每个应用单独构建镜像：

1. CI 从目标应用目录识别依赖关系。
2. 使用 turbo prune <app> --docker 或经过验证的 pnpm deploy 生成该应用的最小 workspace 子集。
3. Docker 只复制目标应用、其直接依赖的 shared packages、锁文件和构建配置；不复制无关子应用源码。
4. 在裁剪后的依赖图上执行 frozen install 和构建。
5. Next.js standalone 再次裁剪 Node.js runtime 文件。
6. 镜像按应用分别打 Tag、生成 SBOM/provenance，并以 digest 发布。

turbo prune 与 pnpm deploy 是按 Monorepo 实际 workspace 结构选择的替代策略，不要求两者同时使用。选择前必须以 CI 验证 workspace dependency graph、Drizzle schema 与 migration assets、Next.js tracing 和运行时依赖完整性。

## 7. GitHub Actions 最低验收矩阵

每个可部署应用的 CI 至少覆盖：

| 层级 | 最低覆盖 |
|---|---|
| Unit | 纯函数、领域规则、状态机、输入校验、错误映射 |
| Integration | 真实 PostgreSQL、PgBouncer 兼容性、Migration、事务并发、Outbox、应用层逻辑引用 |
| E2E | Playwright 浏览器关键流程、登录/会话、权限边界、核心业务路径和跨应用 OIDC 流程 |
| Build | Next.js standalone 构建、Docker 多阶段镜像构建、镜像启动/健康检查 |

- CI 不连接生产数据库、不读取生产 Secret；使用临时隔离 PostgreSQL 和专用测试凭据。
- PgBouncer 集成测试应独立验证 transaction pool 与 Migration session pool 两种连接模式。
- E2E 使用 Playwright 浏览器自动化；邮件流程使用邮件捕获服务，不发送真实用户邮件。
- Monorepo 完成后 SSO 与 Calendar 各自独立运行 unit/integration/build；跨应用只增加契约测试和必要 system E2E。
- 发布必须依赖所有必需测试 Job 成功；不得把 Skip、未执行或无测试用例的 Job 伪装为通过。
- 生产 Migration Job 成功是滚动部署的硬前置条件。

## 8. 当前实施状态与顺序

已完成的代码层改动以 GitHub 当前提交和 Actions 结果为准：Next.js standalone 已开启；当前 Calendar 的 Drizzle/pg 连接池已改为 globalThis 单例，默认上限 5 且只允许 3～5；Dockerfile 已改为多阶段构建；CI 已增加独立的空库 Migration 验证 Job。

仍待实施：
- PgBouncer 独立容器部署、连接预算、transaction/session 双池配置和兼容性集成测试；
- OTel SDK 初始化、JSON logger 和关键业务节点埋点；
- Redis/ISR 共享缓存适配器；在适配前禁用依赖本地文件系统的跨实例缓存；
- Monorepo workspace 完成后引入 Turborepo prune 或 pnpm deploy；
- Playwright E2E 测试及 CI Job；
- 生产环境 Migration 一次性 Job 与滚动部署适配器（需在选定平台后接入）。

本文是架构约束和实施清单，不代表上述待实施项已经部署。

## 9. Node.js 运行时版本基线

- 当前项目统一使用 Node.js 24 LTS；开发版本固定在仓库根目录 `.nvmrc`（24.24.0），package.json 的 `engines.node` 最低要求为 `>=24.0.0`。
- GitHub Actions 的 Node.js 任务必须使用 Node.js 24，并通过 `.nvmrc` 读取版本，避免 CI 与本地开发环境漂移。
- 所有执行 JavaScript 的 GitHub Actions 必须选择其明确声明 `runs.using: node24` 的兼容主版本；不能仅依赖 Runner 强制把旧 Node 20 Action 切换到 Node 24。
- OCI 构建阶段与运行阶段统一使用 Node.js 24 Debian Bookworm slim 基础镜像；构建产物不得在 Node 20 下生成后再交给 Node 24 运行。
- Node.js 主版本升级必须同步检查 Drizzle、Next.js、原生模块、WASM、pnpm 和镜像基础系统兼容性，并由 PostgreSQL Migration、typecheck、unit/integration、Next build 与 Docker build 的 GitHub Actions 验收。
- Node.js 版本升级不等于自动升级 pnpm 或业务依赖；包管理器仍由 packageManager 与 lockfile 固定，只有兼容性证据要求时才单独升级。
