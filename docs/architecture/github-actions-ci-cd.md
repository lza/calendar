# GitHub Actions 自动测试验收与 CI/CD 规范

> 状态：首期根目录 Calendar 应用 CI 实施规范（Draft）
>
> 本文区分当前可自动完成的代码验收、OCI 镜像发布，以及未来需要云厂商部署适配器的运行环境部署。GitHub Actions 成功不等于生产环境已经部署或生产数据迁移成功。

## 1. 当前仓库状态

当前代码仍位于仓库根目录，使用 Next.js、Drizzle ORM、PostgreSQL、pnpm。Monorepo workspace、独立 apps/sso 与 apps/calendar、各自独立 Prisma/测试 job 尚未完成。

首期 CI 必须直接验证当前真实根目录项目，不提前假设 Monorepo 已完成，也不把两个项目的测试混合伪装成项目级隔离。Monorepo 完成后，再拆分为 SSO、Calendar、shared contracts/SDK 的独立 job。

## 2. Pull Request / Push 自动验收

每次 Pull Request 和分支 Push 自动执行：

1. Checkout 固定提交。
2. 安装仓库固定的 Node.js 24（从 .nvmrc 读取）和固定 pnpm 版本。
3. 使用 pnpm-lock.yaml 执行 frozen install；lockfile 不一致直接失败。
4. 运行 pn typecheck。
5. 启动 GitHub Actions 临时 PostgreSQL service container。
6. 使用 CI 专用数据库运行 pn db:deploy，从空数据库应用全部 Migration。
7. 运行 pn test，覆盖 unit 与 PostgreSQL integration。
8. 运行 pn build。
9. 执行 Docker build，确保实际生产镜像可构建。

CI 使用一次性数据库 calendar_auth_test，DATABASE_ENVIRONMENT=test，DATABASE_URL 与 AUTH_PERSISTENCE_TEST_DATABASE_URL 必须完全相同。不得注入任何开发或生产数据库连接、生产密钥、真实邮箱凭据。

当前 OPAQUE HTTP routes 测试因原型开关关闭而有一个已知 Skip；CI 保持 OPAQUE_PROTOTYPE_ENABLED=false，不运行 OPAQUE 1.1.0 压力测试。该 Skip 必须持续可见，不能把它描述为通过。

## 3. CI 质量门禁

以下任一失败均阻断 PR 合并：

- pnpm frozen install
- TypeScript typecheck
- Unit tests
- PostgreSQL Migration from empty database
- PostgreSQL integration tests
- Next.js production build
- OCI Docker image build

Migration 测试必须使用临时 PostgreSQL，不使用 SQLite，不连接生产数据库。后续增加 Migration 升级测试时，使用独立的历史版本测试库/fixture。

`db:check-policy` 严格静态门禁与 `db:assert-no-physical-fks` PostgreSQL catalog 门禁已加入独立 Migration validation 和主 CI job；必须阻断任何 Drizzle ORM relation、物理 FK、REFERENCES 或用户定义 Trigger。不能为了 CI 绿灯降低或绕过数据库完整性政策。

## 4. 镜像发布

版本 Tag（v*）推送时，必须等待本次 Workflow 的 CI job 成功后才能发布镜像：

- 镜像仓库首期使用 GitHub Container Registry（GHCR）。
- 同时标记不可变 Git SHA 和版本 Tag。
- 部署使用 OCI digest，不以 latest 作为生产部署输入。
- 生成 BuildKit provenance 与 SBOM。
- 生成 GitHub artifact attestation，记录仓库、提交、Workflow 和制品摘要。
- 镜像构建使用与 CI 相同的 Dockerfile；不得在发布阶段重新解析依赖或使用非锁定安装。

GHCR 是首期制品仓库，不是运行平台绑定。后续可将同一 OCI 镜像复制到其他厂商 Registry，或由运行平台直接拉取。

## 5. CD 与云端部署的边界

自动发布 OCI 镜像可以做到云厂商中立；真正部署到 Serverless Container 平台时，仍需要配置该平台的服务、网络、IAM、Secret、数据库和域名资源。因此：

- 首期自动化到“测试验收 + 构建 + GHCR 发布 + 制品证明”。
- 暂不自动部署到某家云平台，避免在未选定环境时伪造一个通用 deploy 命令。
- 选定云平台后，增加单一薄部署适配器；部署输入固定为镜像 digest、环境名和标准 RuntimeConfig。
- GitHub Actions 优先使用 OIDC 换取短期云凭证，不保存长期 Access Key。
- Staging 可在 main 分支 CI 成功后自动部署；Production 通过 GitHub Environment 审批和受限 Tag 发布。
- Migration 使用单独的一次性任务，先于新版本实例切流执行；不得让每个容器启动时自行 migrate。

## 6. Workflow 安全

- 默认 GITHUB_TOKEN 仅授予 contents:read。
- 发布 job 单独申请 packages:write、id-token:write、attestations:write。
- PR job 不获得云端部署凭证或生产 Secret。
- OIDC trust policy 必须限制 repository、ref、environment 和 workflow 身份，不能只检查仓库名。
- Production Environment 必须设置 Required reviewers、允许部署的分支/Tag 和环境保护规则。
- 第三方 GitHub Actions 应固定到经过审查的版本；成熟后固定完整 commit SHA 并使用自动化依赖更新。
- Workflow 不输出环境变量、连接串、Token、密钥或完整敏感请求内容。

## 7. Monorepo 完成后的演进

目标流水线：

- SSO CI：独立 typecheck、unit、SSO PostgreSQL Migration、integration、contract、build。
- Calendar CI：独立 typecheck、unit、Calendar PostgreSQL Migration、integration、contract、build。
- Shared packages CI：contracts/SDK 自身测试及所有受影响消费者的兼容性测试。
- System E2E：只通过 OIDC、HTTP API 和用户流程连接 SSO 与 Calendar；两者使用独立测试数据库。
- Release：SSO、Calendar 分别构建镜像、分别版本化、分别发布和部署。
- Security regression：认证、授权、租户、审计、数据范围、撤权与执行栅栏相关测试不得因路径过滤而跳过。

## 8. 当前验收状态说明

工作流文件提交后，GitHub Actions 才会真正执行。不能因为 Workflow 文件存在或镜像构建步骤已写入，就声称 CI 已通过。只有对应提交的 GitHub Actions run 全部成功，才可以将该提交标记为自动验收通过。


## 9. 已确认的 Serverless 运行硬约束补充

详细约束以 [serverless-runtime-hard-requirements.md](./serverless-runtime-hard-requirements.md) 为准，尤其是：

- 所有应用、Worker 和 Migration Job 均通过独立 PgBouncer；应用进程内 pg.Pool/Drizzle DB 使用 globalThis 单例，pool max 只能为 3～5。
- 常规业务流量使用经过兼容性验证的 transaction pool；Migration 使用 PgBouncer 独立 session-pooling 端点。
- 容器启动脚本严禁执行 Drizzle Migration；CI 空库 Migration 验证是独立 Job，生产 Migration 也必须是独立的一次性前置 Job。
- Next.js standalone、多阶段 Docker、PORT/HOSTNAME、跨实例共享缓存、stdout/stderr JSON 日志和 OTLP 均为硬性要求。
- Monorepo 完成后按应用执行 turbo prune --docker 或 pnpm deploy；当前根目录项目不提前运行 prune。
- Unit、PostgreSQL/PgBouncer integration、Playwright E2E 和 standalone/Docker build 均属于最终发布验收矩阵。

当前 Workflow 已拆出独立的空库 Migration 验证 Job，但尚未配置真实云环境的生产 Migration/滚动部署 Job；Playwright E2E、PgBouncer 集成测试和 OTel SDK Job 仍待实施。不得将它们描述为已通过。
