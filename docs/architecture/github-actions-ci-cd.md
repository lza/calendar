# GitHub Actions 自动测试验收与 CI/CD 规范

> 状态：全局强制研发交付规范的一部分。
> 适用范围：当前根目录 Calendar、未来 SSO/Calendar workspace、共享 packages、所有 PR/Push 和生产发布工作流。
> GitHub Actions 只验证；不得自动提交、推送或改写仓库文件。

## 1. 当前仓库与工作流事实

- 当前代码仍位于根目录 Calendar 单体；pnpm Monorepo、独立 apps/sso 与 apps/calendar 尚未完成。
- 当前 ORM 权威为 Drizzle + drizzle-zod；历史 Prisma SQL 仅只读归档。
- PR 入口调用唯一 reusable workflow `.github/workflows/ci-checks.yml`。
- Push 入口先检测该分支是否已有开放 PR：有开放 PR 时不重复运行完整质量门禁；没有开放 PR 时调用相同 reusable workflow。
- CI PostgreSQL 使用 `postgres:16-alpine`，Node.js 24 和仓库固定 pnpm 版本，安装必须使用 frozen lockfile。
- Caddyfile 配置校验是轻量配置验证，不属于应用 OCI 镜像构建。

## 2. 常规 PR / Push 质量门禁

适用质量门包括：

1. Checkout 精确提交 SHA、Node/pnpm 固定版本和 frozen dependency install。
2. TypeScript 配置策略与 typecheck。
3. TypeScript 安全 escape-hatch 策略。
4. 审计 metadata allowlist 与 Operation Catalog 静态覆盖。
5. Drizzle runtime/lifecycle 契约、空 PostgreSQL 基线、前向 Migration 失败回滚/重试和幂等性。
6. PostgreSQL migration/runtime 角色分离、审计表 ACL、无物理 FK/用户 Trigger 的 catalog 检查。
7. Unit 与真实 PostgreSQL integration tests。
8. Next.js production build。
9. 适用的 Caddy 配置、静态数据库策略和安全回归。

常规质量门使用一次 PostgreSQL 16 Alpine service 和一次依赖安装，避免重复启动数据库、重复安装和重复执行同一质量套件。

## 3. OCI 镜像策略（强制）

**当前研发/技术验证阶段，普通 PR、分支 Push、Tag Push 均不得自动构建或发布应用 OCI 镜像。**

- 不在共享质量门中运行 Dockerfile 应用镜像构建。
- 不因版本 Tag 自动发布 GHCR 镜像。
- 不把 OCI build、SBOM、provenance 或 registry publish 当作普通 CI 必需步骤。
- OCI 构建、签名、SBOM、provenance、发布和部署仅在用户明确批准的真实生产部署验证/发布工作流中执行。
- 该生产工作流必须使用经过完整 CI 验收的确切 commit SHA，输出不可变 digest，并独立审批。
- Caddy 配置语法校验可保留；它不构建应用镜像。

## 4. 运行与测试环境安全

- CI 数据库只能是一次性/专用隔离 PostgreSQL；禁止注入开发或生产连接、生产密钥和真实邮箱凭据。
- 数据库操作必须通过显式目标保护；不能识别数据库目标时 fail closed。
- Runtime 和 Migration 身份分离；审计表 runtime 仅 SELECT/INSERT。
- 历史 Prisma migration archive integrity check 只读校验，不执行 SQL。
- 本地开发使用本机 PostgreSQL，不依赖 Docker Compose；CI service container 不改变本地工作流。

## 5. Workflow 权限与自动化提交

- 默认 `GITHUB_TOKEN` 使用最小权限，常规质量门禁为 `contents: read`。
- Workflow 不得执行 `git commit`、`git push`、自动修改锁文件或写回进度台账。
- 不授予普通 PR job 云部署凭证、生产 Secret 或 packages:write。
- AI/PR-Agent 只能作为辅助审查，不可替代类型、测试、安全和审计门禁，也不能自动提交。
- 第三方 Actions 固定经过审查的版本；生产凭证只在受保护 Environment 和明确批准的发布流程中使用。

## 6. Monorepo 完成后的演进

- SSO、Calendar、共享 contracts/SDK 分别拥有适用的 typecheck、lint、unit、独立 PostgreSQL migration/integration、contract 和 build。
- 跨应用 E2E 通过正式 OIDC/API/事件契约连接，数据库实例和凭据保持独立。
- 安全回归、授权阶段状态机、审计覆盖、Outbox/Receipt 和 Execution Fence 不得因路径过滤跳过。
- 同一 PR 的所有适用项目门禁尽可能并行；共享基础设施尽量只启动一次，但必须保留项目级隔离和结果可追溯。

## 7. 状态与证据

Workflow 文件存在不代表运行成功。验收必须引用确切 HEAD SHA、run ID、job 结果和被 skip 的原因。旧 SHA 的 CI 不能证明新 SHA；CI 通过不代表 OCI 发布、生产 Migration 或生产部署已经完成。
