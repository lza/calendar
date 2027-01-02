# 通用无服务器部署与云厂商中立运行架构

> 状态：用户批准的平台级部署目标架构；尚未部署的基础设施不得标记为已上线。
>
> 适用范围：SSO、Calendar 及未来所有业务子应用。
>
> 本文定义可移植的运行时契约、服务拆分、基础设施适配边界、数据与密钥策略、弹性运行要求和发布模型。本文不是某一家云平台的资源清单，也不代表所有部署组件已经实施。当前 ORM 权威为 Drizzle + drizzle-zod；Prisma 仅作为只读历史归档。

## 1. 目标与约束

目标是在 AWS、Google Cloud、Microsoft Azure、Oracle Cloud、其他公有云、私有云及自建容器环境之间迁移应用时，尽量只替换部署适配层，不重写业务代码。

必须遵守：

1. 以 OCI 兼容容器镜像作为统一交付物；应用不得依赖云厂商专有构建产物。
2. 以 HTTP/HTTPS、标准 PostgreSQL 协议、OIDC、SMTP、OTLP 等公开协议作为服务边界。
3. 云厂商托管服务只作为可替换实现；业务领域层不得直接依赖厂商 SDK。
4. 运行实例默认无状态、可随时销毁和重建；本地文件系统仅用于临时文件。
5. 不在业务代码中依赖云函数专有事件格式、云厂商专有数据库语法、专有队列消息或专有身份 SDK。
6. 不为了“无服务器”而把系统拆成大量函数或微服务；先保持清晰模块边界，再按独立扩缩容和故障隔离需求拆部署单元。
7. 当前不引入 Redis；只定义未来适配接口和数据一致性规则。
8. 继续使用 PostgreSQL；SSO 与每个业务应用拥有独立数据库和独立凭据，不共享 Drizzle database client、Schema、Migration 或数据库连接。
9. 不使用 Docker Compose 作为开发或部署前提。GitHub Actions 的 PostgreSQL service container 仅用于 CI 的临时测试依赖。

## 2. 推荐的运行时形态

### 2.1 无服务器容器优先，不以 FaaS 作为应用主运行模型

推荐部署到提供按请求/负载自动扩缩容、托管 HTTPS 入口、健康检查和容器运行能力的 Serverless Container / Managed Container 平台。

可映射到不同厂商的服务类别包括：

| 通用能力 | 可选厂商实现示例 |
|---|---|
| 无服务器容器运行 | Google Cloud Run、Azure Container Apps、AWS ECS Express Mode / Fargate 等 |
| 托管 PostgreSQL | 各厂商托管 PostgreSQL 服务，或兼容 PostgreSQL 协议的独立数据库服务 |
| 容器镜像仓库 | GHCR、各厂商 OCI/Docker Registry、兼容 OCI 的私有仓库 |
| 密钥与 Secret 注入 | 厂商 Secret 服务、Vault、受控 Secret 文件挂载 |
| 对象存储 | S3 API 兼容服务、Azure Blob、Google Cloud Storage 等，通过适配器接入 |
| 日志、指标、链路 | OpenTelemetry SDK/OTLP + 任意兼容后端 |

以上是能力类别映射，不是要求同时使用这些服务。AWS App Runner 不作为新部署默认选项：AWS 已公告其自 2026-04-30 起不再接受新客户。

### 2.2 容器运行契约

每个服务容器必须：

- 监听 0.0.0.0:$PORT；默认端口仅用于本地开发。
- 提供独立的存活与就绪检查端点，例如 /health/live 和 /health/ready。
- 以非 root 用户运行。
- 收到 SIGTERM 后停止接收新请求，完成有界的请求排空，再退出。
- 不依赖容器本地磁盘保存会话、上传文件、密钥或业务状态。
- 不依赖进程内 Map/内存作为跨实例共享状态。
- 支持实例重复启动、并行启动、缩容、冷启动和随时销毁。
- 将日志写入 stdout/stderr，输出结构化 JSON；不得记录密码、OPAQUE 消息/record、Cookie、Token、恢复码、密钥或原始敏感请求体。
- 默认使用 Node.js 标准运行时；不把 Edge Runtime 或某云厂商专有运行时作为业务执行基础。

Next.js 服务必须使用可移植 Node.js Server/容器部署方式。不得依赖平台专有 Next.js Adapter 才能运行。

## 3. Web 与 API 分离

全栈 Next.js 不意味着必须把前端和后端部署成不可拆分的单体。

### 3.1 目标部署单元

~~~text
Internet
   |
Standard HTTPS Ingress / Reverse Proxy
   |
   +------------------ SSO Web / BFF (Next.js)
   |                         |
   |                         +---- SSO API
   |
   +------------------ Calendar Web / BFF (Next.js)
                             |
                             +---- Calendar API

SSO API -------- SSO PostgreSQL
Calendar API --- Calendar PostgreSQL

Calendar API ---- OIDC / PDP API ---- SSO API
~~~

- **Web/BFF**：Next.js 页面、Server Components、浏览器会话 Cookie、页面数据聚合和轻量 BFF。负责浏览器边界，不直接连接其他应用数据库。
- **API**：独立 HTTP API 进程，承载业务用例、Zod 输入验证、PEP、事务和数据访问；通过版本化 HTTP/OpenAPI 契约提供服务。
- **领域/应用服务**：业务规则、授权前置检查、状态机和事务逻辑，不依赖 Next.js Request/Response、云厂商 SDK 或具体部署平台。
- **基础设施适配层**：Drizzle/PostgreSQL、SMTP、对象存储、密钥提供器、缓存、队列和遥测等具体实现。

### 3.2 渐进拆分顺序

当前仓库仍是根目录 Next.js Calendar 应用，Monorepo 与 SSO 数据库拆分尚未完成。因此不在本轮一次性迁移所有代码：

1. 当前阶段：保留根目录 Next.js 应用，先建立统一 CI、容器构建和部署契约。
2. 完成 Monorepo 迁移后：将现有 Calendar 页面与 BFF 迁入 apps/calendar，保持行为不变。
3. 抽离 SSO 后：SSO 独立成为 apps/sso，拥有独立 Drizzle Schema、Migration、数据库和测试流水线。
4. 再将 Calendar 的业务 API 从 Next.js Route Handler 迁入独立 API 进程；Next.js 只通过内部 HTTP API 调用它。
5. 需要独立扩缩容时，分别部署 sso-web、sso-api、calendar-web、calendar-api。初期允许同一应用的 Web 与 API 使用同一容器部署，但不得因此合并领域边界或数据库所有权。

不要让 API 服务导入 Next.js 页面/组件，也不要让 Web 服务直接导入 API 的数据库实现。共享内容仅限稳定 contracts/SDK，不共享 Drizzle database client。

### 3.3 身份与 API 安全

- 浏览器使用 SSO OIDC Authorization Code + PKCE 登录；Web/BFF 使用 HttpOnly、Secure、适当 SameSite 的 Cookie 保存应用会话。
- 浏览器不持有 PDP 服务凭证，不直接调用 SSO 内部 PDP，也不将 access token/refresh token 放入 localStorage。
- BFF 到 API、API 到 SSO 使用服务端认证；应用身份、受众、租户和 Subject 上下文必须由服务端可信验证。
- API 每个请求独立执行身份、应用权限、资源权限和数据范围校验；不能因为请求来自内部网络就默认可信。
- 跨服务只通过正式 API/协议，不跨数据库查询或写入。

## 4. 数据与持久化服务

### 4.1 PostgreSQL

PostgreSQL 是身份、授权、业务数据和审计的权威持久化层。

- SSO 与每个业务应用分别拥有数据库、账号、连接池和 Migration。
- 使用 PostgreSQL 标准协议与 TLS 连接；避免依赖厂商专有 SQL 扩展、代理协议或数据库触发器。
- 数据库迁移由发布流水线的独立一次性任务执行，不在每个 Web/API 实例启动时执行。
- Migration 使用向前兼容的 Expand -> Migrate -> Contract 顺序；先部署兼容代码，再迁移数据，最后移除旧字段/旧路径。
- 生产必须启用自动备份、时间点恢复、加密、监控和恢复演练。
- Serverless 扩容会放大数据库连接数。每个实例显式限制 PostgreSQL pool size，并为连接总量设置预算。**生产环境所有应用模块、API、Worker、定时任务和 Migration Job 必须通过 PgBouncer 访问 PostgreSQL，不允许绕过 PgBouncer 直连**；PgBouncer 独立部署，transaction/session pooling 按 [运行硬约束](./serverless-runtime-hard-requirements.md) 配置并完成 Drizzle/pg 驱动兼容性验证。不得以厂商专有连接代理替代平台 PgBouncer 标准。
- 连接池事务模式必须经过 Drizzle/pg 驱动兼容性验证；不要假设所有 pooler 模式都兼容 prepared statements 或会话级状态。

### 4.2 文件与对象存储

当前头像等数据仍可按现有数据库设计保存；当文件量或容量需求确实需要独立对象存储时，再引入 ObjectStoragePort。

接口只暴露业务需要的操作，例如 put/get/delete/head、受限上传和短时下载授权；不暴露厂商 SDK 类型、Bucket ARN、Cloud Storage URI 或厂商事件对象。

适配器可以分别实现 S3 API、Azure Blob、Google Cloud Storage。S3 API 是常见互操作接口，但不能假定所有对象存储的高级功能、签名行为、生命周期策略和一致性语义完全相同；只使用经过兼容性测试的最小公共能力。

### 4.3 邮件

保留 SMTP 作为通用邮件传输协议。邮件发送使用统一 Mailer 接口；模板、幂等键、发送结果、重试和审计由应用控制。不能把业务逻辑绑定到某一家邮件厂商的模板 ID 或事件格式。

### 4.4 后台任务

首期不强制引入云消息队列。跨服务审计、邮件和需要异步处理的业务优先使用数据库 Outbox + 独立 Worker 容器：

- 业务事务与 Outbox 记录在同一应用数据库事务中提交。
- Worker 使用租约/条件更新领取任务，支持幂等、重试、退避和死信状态。
- 跨数据库仍通过服务端 API、Receipt 和 Outbox 协作，不声称跨数据库原子提交。
- 未来需要队列时增加 QueuePort，再适配 AMQP、Redis Streams 或云厂商队列；业务服务不直接导入队列 SDK。

## 5. Redis 未来接入边界

当前不部署 Redis，也不把 Redis 作为身份、授权、审计或事务正确性的基础。

预留接口：

- CachePort：可丢弃缓存；数据库仍是权威数据源。
- RateLimitStore：速率限制状态存储；当前 PostgreSQL 原子实现继续可用。
- QueuePort：只有在任务量和吞吐确有需求时才引入。
- SessionLookupCache：只可缓存可验证的会话查找结果，必须绑定 credential/authz version 与短 TTL，撤销后不能复用旧 ALLOW。

严格禁止：

1. 用 Redis 代替 PostgreSQL 中的授权事实、Subject/Role/Grant、审计记录或执行许可。
2. 用 Redis 分布式锁替代已确定的 SSO COMMIT_GRANTED / REVOKE_COMMITTED 线性化仲裁。
3. 把 Redis Pub/Sub 当成唯一的撤权广播或审计投递机制；消息可能丢失，必须有版本校验和持久化补偿。
4. 将 Redis 不可用处理成 fail-open。安全相关路径必须遵循明确的 fail-closed 规则。
5. 把 Redis key 格式暴露为业务领域契约。

引入 Redis 后必须同时保留 PostgreSQL 权威状态、缓存失效/版本校验策略、服务不可用测试和无 Redis 降级测试。

## 6. 密钥、Secret 与无状态容器

- 不把密钥、数据库密码、SMTP 凭据或 OIDC client secret 写入镜像、仓库、构建参数或普通日志。
- GitHub Actions 通过 OIDC 获取云端短期凭证；运行时通过 Secret 文件挂载或环境变量注入获得运行凭据。
- 应用只依赖环境变量/文件路径等通用注入契约，不调用厂商 Secret Manager SDK。
- 容器文件系统视为临时空间。当前 FileKeyProvider 是现有密钥适配器，不得把其文件放在镜像层或依赖实例本地持久化。生产部署必须为密钥文件提供受控、持久、可审计的外部供给与轮换流程；只读 Secret mount 与需要原子写入的轮换操作不能直接混为一谈。
- 后续可通过统一 KeyProvider 接口增加 Vault、PKCS#11/HSM 或各云 KMS 适配器；厂商 KMS SDK 只能存在于对应 adapter，不得进入认证/加密领域逻辑。
- 密钥轮换必须保持版本化、双读窗口、受控写入、审计和恢复演练；未完成适配和演练前，不得因为“已部署到 Serverless”就启用生产 OPAQUE 原型或改变当前认证开关。

## 7. 网络、弹性与可用性

- 入口使用标准 HTTPS；内部服务优先私有网络访问，但仍执行服务身份认证和授权。
- API、Web、Worker 分别设置并发、CPU、内存、超时、最大实例数和连接池预算。
- 对 SSO 登录、授权、撤权等低延迟关键路径，按冷启动和最小实例需求设置可配置策略；不假设所有服务都适合缩容到零。
- 所有外部调用设置连接/读取超时、有限重试、指数退避和熔断；非幂等请求不能盲目重试。
- 健康检查区分进程存活与服务就绪；数据库暂时不可用不能让存活探针形成重启风暴。
- 采用 OpenTelemetry 采集 traces/metrics/logs，通过 OTLP 导出；监控后端可替换。禁止把某一家 APM SDK 放入领域层。
- 重要安全事件仍写入持久化审计；普通应用日志与永久审计事件不是同一数据通道。

## 8. 发布、迁移与回滚

1. CI 验证源码、类型、单元测试、PostgreSQL 集成测试、Migration 和生产构建。
2. 构建 OCI 镜像，按 Git commit SHA 和版本 Tag 标记；发布后以 digest 固定部署，不用可变 latest 作为生产发布依据。
3. 为镜像生成 SBOM 和构建来源证明；镜像推送到 GHCR 或其他 OCI Registry。
4. 部署平台拉取相同镜像 digest；不同环境只改变配置和 Secret，不重新构建不同代码。
5. Migration 作为一次性任务运行，成功后再滚动部署应用实例。
6. Staging 自动部署；Production 使用 GitHub Environment 审批和受限分支/Tag。
7. 部署后运行健康检查、关键 API smoke test 和版本兼容检查；支持按平台能力切流/回滚到上一镜像 digest。
8. 应用回滚不能自动回滚破坏性数据库 Migration；数据库变更必须按 Expand/Contract 保证旧版本短期兼容。

## 9. 云厂商适配层边界

业务仓库只维护一套运行契约：

- ContainerImage：OCI 镜像、端口、健康检查、启动/关闭信号。
- RuntimeConfig：环境变量、Secret 文件路径、CPU/内存/并发/超时。
- DatabaseConfig：标准 PostgreSQL URL、TLS、pool size。
- ObjectStoragePort、MailerPort、KeyProvider、CachePort、QueuePort。
- Telemetry：OpenTelemetry/OTLP。
- DeploymentAdapter：将统一镜像 digest 和运行参数映射到具体平台 API。

每个云厂商最多提供一个薄的部署适配目录/脚本和基础设施配置；不得为某家厂商复制业务代码、维护第二套运行时或引入专属领域分支。云端资源的创建、IAM、网络和数据库实例仍需要厂商适配配置，这是不可完全消除的边界；目标是把差异限制在部署适配层。

## 10. 实施阶段

### 阶段 A：当前根目录应用

- 修正并稳定 OCI Dockerfile。
- GitHub Actions 自动运行 typecheck、unit、临时 PostgreSQL Migration、integration、Next build 和 Docker build。
- 版本 Tag 不得自动触发应用 OCI 构建或发布；只有经用户明确批准的真实生产部署验证/发布流程才可构建镜像并生成 provenance/SBOM。
- 不自动部署到任何云厂商，直到选定目标环境并完成适配器、Secret、网络和数据库保护。

### 阶段 B：Monorepo 与独立 SSO/Calendar

- 按现有 Monorepo 目标目录拆分应用和 contracts/SDK。
- SSO、Calendar 独立数据库、独立 Drizzle schema/Migration/client、独立测试 job；OCI 仅在明确批准的生产部署验证中构建。
- 根级 workflow 通过路径影响分析运行相关项目；认证/授权/租户/审计安全回归不得被错误跳过。
- 增加契约测试和必要跨应用 E2E。

### 阶段 C：无服务器运行时接入

- 先在任一符合容器契约的平台部署 Staging。
- 验证 PostgreSQL 连接预算、健康检查、冷启动、SIGTERM 排空、密钥挂载、日志/指标/追踪、Migration 和回滚。
- 再配置 Production Environment 审批、最小权限 OIDC 和发布策略。
- 需要 Redis、对象存储或消息队列时，分别按适配接口独立引入，不一次性绑定同一厂商全家桶。

## 11. 当前实施状态

截至本规范编写时：

- 代码仍是根目录 Next.js Calendar 项目；Monorepo workspace 与独立 SSO/Calendar 应用目录尚未实际迁移完成。
- 已有 PostgreSQL 目标保护、数据库迁移命令、集成测试、Dockerfile 和 Monorepo 测试策略草案。
- 已新增 GitHub Actions CI/OCI Release workflow，自动化运行状态以对应 commit 的 Actions 结果为准；尚未完成云平台部署适配器。
- 当前 OPAQUE 生产开关保持关闭；OPAQUE 1.1.0 压力测试仍暂停。
- 本文是架构与实施规范，不表示生产无服务器部署、密钥外部供给或多云部署已经完成。
