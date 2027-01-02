# 阶段 1 G4：Monorepo workspace 与源码所有权迁移实施蓝图

> 当前阶段：G4 IN_PROGRESS；GOV-ARCH-005 Batch 0 与 GOV-ARCH-008 Batch 1 均已 CLOSED。两批分别由精确 PR Shared CI Runs 52721756912（46/46）与 52770384006（46/46）验收。GOV-ARCH-009 Batch 2「最小 SSO SDK 与兼容接入边界」已 CLOSED：实现 PR Shared CI Run 52787144859 与关闭记录 PR Shared CI Run 52789015107 均 46/46。GOV-ARCH-010 Batch 3 SSO ownership migration 为唯一 ACTIVE；ADR-036 与 ADR-037 方案 B 均已获用户批准，131 个 SSO 资产完成逐文件源码/import 审查。方案 B 已解除 DB runtime/package boundary 阻塞：apps/sso 与 apps/calendar 分别拥有 schema-scoped Drizzle clients，过渡期共用同一物理 PostgreSQL，唯一根级 Drizzle Kit migration authority，不新增第六 package、不跨 app 私有导入，Stage 6/7 再拆物理数据库/credentials/migration history。ADR-037 migration-authority/app DB import G3 gate 与 registration saga G3 contract 均已在最新精确 PR Shared CI Run 52927289926 通过；用户已批准 SSO pool max=3、Calendar pool max=2、同进程 aggregate max=5。pool/transaction/test rollback helper/runtime injection sub-scope 已 CI_VERIFIED；AuthAuditEvent ownership 基础与 AuthRateLimit canonical schema/ACL 已准备；GOV-ARCH-010 G4 Worker/OIDC source/static contract 已由 PR #74 提交并 CI_VERIFIED（HEAD `1b50baefa3205bcb0392f1dcf89d6d60846de7c3`；Shared CI Run `53135167200`，61/61）；不启动 Scheduler/Worker，不执行真实运行验收或生产 runtime cutover，真实运行验收统一 DEFERRED_TO_STAGE_10。PR #74 stacked on PR #72，保持 Draft / Unmerged。当前目标顺序为 Batch 0 → Batch 1 → Batch 2 SDK/adapter → Batch 3 SSO ownership（GOV-ARCH-010）→ Batch 4 Calendar ownership → Batch 5 root convergence；不得以破坏 SDK 安全边界或放宽 G3 的方式强行推进。GOV-API-001 CLOSED：31 Route Handler files / 39 unique HTTP methods，39/39 FULLY_ACCEPTED，44 audit-failure branches CI_VERIFIED。Canonical Manifest 在本包前为 493 tracked blobs / 0 REVIEW_REQUIRED；本包新增 6 个 tracked blobs（含 ADR-035 决策文档），目标 501。当前最新资产清单已扩展登记本工作包新增的三个 G3 checker/policy/test 文件：当前资产清单为 537 tracked blobs，owner counts root-tooling=219 / SSO=140 / Calendar=163 / platform-shared=15，0 REVIEW_REQUIRED；已登记本次 AuthAuditEvent schema/migration/adapter/test 新增资产。PR #72 保持 Open / Draft / Unmerged；不新增 session-context API，不共享 SSO Cookie 或跨 app 私有 runtime；过渡期共用同一物理 PostgreSQL 与唯一根级 migration authority，物理数据库分离留待 Stage 6/7。
> 准入证据：修复后 SHA `99ebff649dd7a802c29e34a75ab1f2cdd946046a`；PR Shared CI Run `52080890916` / Job `161037112648` success；Push CI Run `52080884561` success。
> 适用范围：阶段 1 G0 冻结的 Monorepo / SSO 总体架构；本文件是 G4 的实施顺序、迁移边界与验收基线。
> 前置：阶段 1 G0–G3 COMPLETE。G3 实现 SHA `5268d3451c079be6dad751656121feff88166554` 的 PR Shared CI Run `52079389564` / Job `161032280199` success；G3 收口 SHA `b0d3b912fb895270a5e3588775bc192720c3d424` 的 PR Shared CI Run `52079817287` success。

## 1. G4 目标与非目标

将当前根目录 Next.js 单体按既定所有权拆成 pnpm workspace Monorepo。迁移必须保留既有业务行为、API 语义、数据库 schema/migration 权威、认证会话与审计完整性；以 G3 已通过的静态边界门禁作为持续硬约束。

目标 workspace 集合（首期仅以下五个）：

- `apps/sso`：身份、凭据、认证会话、设备、租户成员关系、授权策略/资源注册、平台审计及其 SSO 管理界面。
- `apps/calendar`：Calendar 页面、API、领域服务、Calendar 数据访问与 Calendar 专属管理界面。
- `packages/sso-contracts`：跨应用稳定类型、Zod schema、API/事件/资源 manifest/授权结果契约；仅纯类型与 schema，不含数据库/Next.js/React/app runtime。
- `packages/sso-sdk`：SSO 服务端接入与 PEP、浏览器端授权视图；通过 exports 分离 browser/server 入口，只依赖 contracts。
- `packages/config`：共享 TypeScript/ESLint 等开发配置；不放业务运行时代码。

根目录仅保留 workspace 编排、锁文件、统一工具配置和 CI 入口；不得保留隐式的第三个业务应用。

**G4 允许：** 建立 pnpm workspace、package manifests、共享 contracts/config 最小包、迁移应用源码与静态资源、显式 package exports、根/应用脚本编排、边界门禁适配与迁移回归测试。

**G4 禁止：**
- 不拆分 SSO 与 Calendar 的物理 PostgreSQL 数据库、credentials、migrator/runtime 身份；数据库独立化属于阶段 6/7。
- 不改变 Drizzle + drizzle-zod 的关系型数据访问权威，不恢复 Prisma runtime，不执行历史 Prisma migration；Drizzle baseline/迁移权威属于阶段 5验收。
- 不改变无物理 FK、逻辑引用和应用层完整性规则（阶段 3/4/5）。
- 不重写认证/授权/撤权/审计业务语义，不提前实现新的 PDP/PEP runtime 或管理治理流程（阶段 2/8/9）。
- 不拆分生产部署、域名、密钥/环境管理、OCI 发布和生产数据迁移（阶段 10）。
- 不增加未批准的共享包、UI 包、业务抽象层或平行 CI workflow。

## 2. 实施前冻结：源码与资源所有权清单

在移动任何源码前，必须基于当前 HEAD 生成并审阅一份迁移清单，至少覆盖以下资产；不能仅凭目录名称推断所有权：

1. 页面与布局：所有 Next.js page/layout/loading/error/not-found/template、Server Components、Client Components、静态资源、字体和样式。
2. API 与服务端入口：全部 Route Handlers、Server Actions、middleware/proxy、headers/cookies/session 边界、cron/maintenance/CLI/seed 脚本。
3. 领域源码：认证、凭据、OPAQUE、账户、设备、恢复、租户/角色/资源/审计，以及 Calendar 日期/节假日/节气/节日/个人设置等领域服务。
4. 数据访问：Drizzle schema、migrations、drizzle config、query/repository、连接池、事务 helper、DB test helpers、数据库 target 与 ACL/catalog 检查。
5. 安全与平台基础设施：密钥 provider、session、rate limit、audit catalog/ledger、审计写入、授权检查、错误策略、输入 schema、加密/上传下载。
6. 契约与共享配置：可跨应用共享的纯类型、Zod schema、错误码、资源 manifest、API/event contract；区分 SDK 实现与 contracts。
7. 测试与 fixtures：每个测试文件、helper、fixture、临时文件/密钥、数据库事务与连接归属；保留 unit/integration/contract/e2e 的现有语义与断言。
8. 工具与交付：scripts、package scripts、GitHub Actions、Dockerfile/部署模板、文档链接、环境变量样例、生成代码与 lockfile。

每个资产条目必须包含：当前路径、目标 package/路径、领域 owner（SSO / Calendar / platform shared / root tooling）、运行环境（browser/server/build/test/maintenance）、导入者/消费者、数据库归属、是否共享及理由、迁移批次、依赖/风险、测试与验收证据。存在双领域混合的文件必须先拆分职责或明确唯一 owner，不能复制实现。

清单应覆盖仓库实际文件并可机器校验：无遗漏、无重复 owner、无未分配运行时入口；仅允许经明确登记的 root tooling/config 留在根目录。此盘点属于 G4 实施前置，不重开已关闭 WP0。

## 3. 迁移批次与顺序

### Batch 0 — workspace 骨架与工具链

- 新建 `pnpm-workspace.yaml`，仅声明 `apps/*`、`packages/*`。
- 根 `package.json` 改为 private workspace orchestrator；保留锁文件一致性和根级质量门禁命令。
- 创建五个目标目录和最小 package manifests；所有内部依赖使用 `workspace:` 协议。
- 先完成 packages/config 与 contracts 的最小边界，不在此批迁移业务 runtime。
- CI 安装、变更影响、文档路径和工具命令适配必须 fail closed。

### Batch 1 — contracts 与配置

- 从现有代码中抽取真正跨 app 的纯类型/Zod schema；不复制 DB schema、query、服务端实现或业务逻辑。
- contracts 仅依赖必要的纯类型/schema 库；禁止 Next.js、React、Drizzle、数据库驱动和 Node-only runtime。
- config 仅承载开发配置，不携带 app runtime。
- 为 contracts 明确 exports（如根入口及必要的显式 subpath），不使用 wildcard exports。

### Batch 2 — 最小 SSO SDK 与兼容接入边界（GOV-ARCH-009）

- 在既有 packages/sso-contracts 与预留的 packages/sso-sdk 中建立最小稳定边界；SDK 仅依赖 contracts，contracts 不依赖应用，禁止 app-to-app 依赖。
- @carve-time/sso-sdk/server 通过显式注入的 SsoIdentityProvider 解析最小身份上下文；当前只包含不可变 SubjectId。未认证返回 null；缺少 provider、畸形身份或 provider 故障不得被解释为已认证。
- SsoAuthorizationProvider<Request, Decision> 只定义注入式授权传输接口；缺少 provider 必须抛出配置错误。此批不定义 PDP HTTP endpoint、请求/决策 payload、token 方案、授权缓存、PDP/PEP 执行状态机或跨库 Fence；这些由已批准的协议设计和阶段 8 负责。
- @carve-time/sso-sdk/browser 提供严格浏览器账号 DTO（email、nickname、hasAvatar）及当前 logout response 的严格解析；不包含 role、session ID、device ID、credentialVersion、Cookie、token 或服务端密钥。
- 根目录 lib/security/sso-sdk-compat.ts 暂时作为 SSO-owned compatibility adapter：只把现有 getCurrentAuthSessionContext().user.id 映射为 SubjectId；账号视图映射仅取 email/nickname/hasAvatar。旧 session implementation 仍留在原位置，不搬入 SDK。
- Calendar 的 USER | ADMIN 是 Calendar app role，不是 universal SSO role；当前 AuthUser 保持原样，未来随 Calendar ownership migration 转入 Calendar 域。当前旧 Calendar audit caller 依赖的 sessionId/deviceId 不通过共享 SDK 传递；Calendar ownership migration 必须建立 Calendar-owned ApplicationSession 并明确其审计关联迁移，不能把 SSO AuthSession 当作 Calendar ApplicationSession。
- 现有 POST /api/auth/logout 路由与响应语义不变；browser helper 仅接受精确 { success: true }，网络失败、HTTP 失败或畸形响应继续 fail closed。此批不新增任何 Route Handler/API method/audit event。
- server/browser exports 显式隔离；browser 入口带 use client 且传递图只依赖纯 contracts。SDK 不导入 Next.js、React、Drizzle、数据库驱动、Cookie、Node secrets 或任何 app 私有模块。
- 一次性完成 contracts schema、SDK server/browser entry、SSO compatibility adapter、现有 logout client 的纯解析复用、完整单元测试、package exports/dependency/lockfile、Manifest、矩阵、执行台账和文档注册更新。

### Batch 3 — SSO 应用所有权迁移

- 在 GOV-ARCH-009 通过精确 CI 后，迁移身份认证、凭据、OPAQUE、SSO AuthSession、device、recovery、tenant membership、资源注册、授权策略与平台审计的页面/API/服务端实现到 apps/sso。
- 保持现有 endpoint、Cookie/session、密钥、审计 operationKey 和失败语义；除迁移必需的 import/path 修复外不顺带改业务逻辑。
- SSO 的 Drizzle schema/migrations/runtime 仍按阶段 5现状保留其既有权威，物理 DB 隔离不在此批。
- 不将 Calendar 应用角色或 Calendar audit/session consumer 强行搬入 SSO。

### Batch 4 — Calendar 应用所有权迁移

- 迁移 Calendar 页面/API/日期节假日节气节日模型/服务/查询/静态资产到 apps/calendar。
- Calendar 不导入 SSO 数据库或 SSO 私有源码；Subject identity 通过稳定 contracts/SDK，Calendar 自己维护 ApplicationSession、应用角色及业务授权接入。
- 将现有对 SSO getCurrentAuthSessionContext 的直接依赖按已批准 BFF/SDK 协议替换；不得共享 SSO Cookie 或 SSO AuthSession 表。
- 不在此批更改 Calendar 业务规则、农历/法定节假日口径或产品 UI 行为。

### Batch 5 — 根目录收敛与独立命令

- 根目录只负责 workspace 编排；应用专属 Next config、环境变量、Drizzle config、测试配置、静态资源和构建入口归对应 app。
- 每个 app 至少提供独立 `typecheck`、`build`、`test` 命令；按适用性提供 lint、integration、migration contract 命令。
- 根级命令编排目标 package，任一目标失败必须 fail closed；禁止“无匹配 package 时成功”。
- 保留一套共享 CI reusable workflow；可按受影响 package 选择工作，但必须验证 required-job coverage，不能复制平行 workflow。

## 4. 依赖与导出硬约束

- apps → contracts / SDK / config；SDK → contracts；contracts → 纯类型/schema依赖；config 不依赖 apps。
- 禁止跨 app import、共享包反向依赖 app、循环依赖和通过 alias/相对路径绕过 package exports。
- 所有 workspace package 的 exports 显式列出 subpath 与 browser/server condition；禁止 wildcard、混合层级、无效 target。
- browser/client exports 及其传递依赖不得引入 Node built-ins、数据库驱动/ORM、server-only、密钥/私有配置。
- server exports 可以依赖 server-only 能力，但不能被 browser graph 选中。
- TypeScript path aliases 只用于包内源码；跨 package 引用必须使用 package name + 已声明 workspace dependency + exports。
- 每次迁移批次都必须通过 G3 静态边界检查与 100% 行/分支/函数策略覆盖；若新策略逻辑加入，必须补齐分支测试，不能降低阈值。

## 5. 测试与 CI 验收

每批至少执行并记录：
- G3 package graph、AST import/export、browser/server transitive graph、change-impact 与 required-job coverage。
- 相关 package typecheck、unit tests、integration tests；测试数据库由 CI 隔离 PostgreSQL 提供，本地不自动创建数据库。
- 既有 API contract / HTTP route / audit outcome / database outcome 断言必须保持；测试层不得因迁移被删除、降级或只做 snapshot。
- app build 必须分别运行，根级 orchestrator 需验证两个 app 均被选中并执行。
- 运行完整 Shared CI；Push 与 PR workflow 的结果分别记录；CI 通过不等于生产部署或生产 Migration。
- 数据库测试默认每 test transaction rollback；真实提交、跨连接、并发与 DDL 例外必须登记理由与清理证明。

## 6. G4 验收条件

全部满足方可关闭 G4：

1. `pnpm-workspace.yaml` 与 package graph 恰好包含目标五个 workspace package；无未批准额外 package。
2. 源码/路由/API/Server Component/DB/query/auth/session/audit/tests/scripts/CI 的所有权清单覆盖完整、无重复与无未分配入口。
3. 根目录仅保留 workspace orchestration/tooling；SSO 与 Calendar 业务源码归属清晰且无重复实现。
4. 所有内部依赖使用 workspace 协议；依赖方向与 exports 符合本蓝图和 G0/G3。
5. browser/server exports 及其传递依赖通过 G3 检查；策略测试行/分支/函数覆盖均为 100%。
6. SSO 与 Calendar 分别可独立 typecheck/build/test；根级命令完整编排并 fail closed。
7. 现有业务 API、认证会话、审计、Calendar 行为、DB schema/migration 与安全语义回归通过。
8. 适用 unit/integration/contract/E2E 测试层均有明确映射；不以测试减少或跳过换取通过。
9. 最新精确 HEAD 的 PR Shared CI 与 Push CI 全部成功，所有 required jobs 均已执行；PR #72 仍保持 Open / Draft / Unmerged。
10. 中央十阶段 × G0–G4 矩阵、执行台账、文档注册表和本蓝图证据一致。

## 7. 依赖、风险与停止条件

- **所有权误判风险：** 未完成资产清单前不得移动代码；遇到 SSO/Calendar 混合文件先拆职责或形成可审计的唯一 owner 决议。
- **运行时行为漂移：** 迁移批次只允许 import/path/config 适配；任何 API、认证、审计、业务行为变化单独登记到对应阶段，不混入 G4。
- **DB 归属提前固化风险：** G4 可迁移 schema/query 文件的目录所有权，但不得建立独立物理数据库、独立 production credentials 或跨库同步。
- **共享包膨胀风险：** 只有真实跨应用稳定契约进入 contracts/SDK；不将业务领域逻辑或媒体专项技术栈推广为平台共享包。
- **CI 选择遗漏风险：** package change impact 与 required-job coverage 必须 fail closed；不能只运行根 job 或将未知路径忽略。
- **停止条件：** 文件归属不明、测试层断裂、依赖图违规、browser/server 泄漏、API/审计行为回归失败、Drizzle migration 权威不清或完整 CI 未通过时，停止后续批次并修复。

## 8. 文档与阶段边界

- 本蓝图不修改 G0 冻结架构，不重开 WP0，不提前实施阶段 2–10。
- 阶段 1 G4 结束后，阶段 2–10 仍按既有十阶段顺序分别完成 G0–G4；不得因 workspace 已创建而跳过阶段门槛。
- 阶段 5负责 Drizzle 权威切换与历史 Prisma 档案最终验收；阶段 6/7负责 SSO/Calendar 独立数据库与运行环境；阶段 8/9负责 PDP/PEP 与管理治理；阶段 10负责集成、安全、生产部署和恢复验收。
- G4 蓝图准入 CI 已通过（SHA `99ebff649dd7a802c29e34a75ab1f2cdd946046a`，PR Run `52080890916` / Job `161037112648` success；Push Run `52080884561` success）；中央矩阵/执行台账现已更新为 G4 IN_PROGRESS，准许启动 Batch 0。


## 9. Batch 0 importer/runtime audit checkpoint (2026-12-27)

**Audit baseline:** source inventory remains anchored to its original tree snapshot; this partial source review was performed against HEAD `02474b5cb8ffc83977e90041f78d1a74ec2b6eef`. The latest exact HEAD had both Push CI Run `52085517187` and PR Shared CI Run `52085524589` completed successfully. This proves the current quality gates, not completion of the asset audit.

**Confirmed findings (all remain REVIEW_REQUIRED):**
- `app/layout.tsx` resolves the SSO session through `getCurrentUser()` and passes the result into the client `SiteHeader`; `components/site-header.tsx` mixes Calendar navigation with login/register, account profile/avatar and logout behavior. Split responsibilities and define the SSO shell contract before assigning final destinations.
- `lib/db/client.ts` owns one `pg.Pool` and one Drizzle instance over the aggregate schema. Confirmed direct consumers span Calendar query modules and SSO session/security services. It is transitional cross-domain runtime and must not be moved unchanged into a shared package or either app.
- `lib/db/schema/index.ts` aggregates Calendar and SSO tables; `enums.ts` mixes Calendar and auth enums; `validators.ts` derives drizzle-zod persistence schemas for both domains. These are persistence internals, not cross-app HTTP contracts.
- `drizzle.config.ts`, the single baseline and follow-up ACL migration, snapshots and journal form one migration authority. The baseline includes both Calendar and SSO objects; the ACL migration applies `calendar_migrator` / `calendar_runtime` and restricted `AuthAuditEvent` privileges. Keep the combined stream intact during G4; Stage 5 verifies Drizzle authority/baseline, Stage 6/7 own physical DB separation.
- `lib/observability/logger.ts` is a Node server logger writing structured output to stdout/stderr; `lib/db/client.ts` is a confirmed direct importer. Exhaustive consumers and canonical platform runtime ownership remain unresolved; do not duplicate it or silently expand the five-package target.

**Still blocking:** the 13 entries remain `REVIEW_REQUIRED`. This checkpoint is not a complete AST/import graph, transaction call graph, or route/layout/test ownership audit. Logger ownership needs an explicit target compatible with the approved package graph. No workspace manifests, business source moves, DB split, migration rewrite, or runtime behavior changes are permitted until these gaps are closed and fail-closed manifest validation is in place.

**Next:** complete exhaustive importer and route-entry scans; record table/query/transaction ownership, test-layer evidence, migration batch and risk per asset; resolve the logger boundary; then add validation to the existing G3 monorepo boundary gate before creating the Batch 0 workspace skeleton.


## 10. Batch 0 direct-import scan expansion and inventory self-coverage (2026-12-27)

- The source tree at HEAD `915ddefdb7c9f2285f2a607008ebed98ddc21517` is complete (recursive Git tree not truncated) and contains 475 tracked blobs. The inventory now includes itself as a root-tooling/documentation asset; owner counts are root-tooling=181, SSO=126, Calendar=157, platform-shared=11.
- A text-level scan covered all 72 `lib/**` TypeScript/JavaScript sources and all 156 `app/**`, `components/**`, `scripts/**`, and `tests/**` TypeScript/JavaScript sources. Direct database-client imports are recorded per path in the manifest; they span Calendar page/query consumers and SSO account/auth/API/session/security consumers. No direct references were found in components/scripts/tests during this scan.
- The only confirmed direct importer of `lib/observability/logger.ts` is `lib/db/client.ts`; `logEvent` has no other call sites in the 228 scanned source files. This narrows the current consumer set but does not resolve the logger's canonical platform runtime owner.
- This scan is not a persisted AST/transitive import graph, nor a transaction call graph. Dynamic/relative imports and route-to-service behavior still require machine validation and targeted review. All 13 items remain REVIEW_REQUIRED.


## 11. Batch 0 asset-manifest fail-closed gate

The existing G3 monorepo boundary policy now also validates the G4 asset ownership manifest against `git ls-files`: every tracked path appears exactly once; each entry has a known owner/runtime and complete domain/target/shared/split/disposition/evidence fields; owner counts and `REVIEW_REQUIRED` summary are bidirectionally consistent; source and summary blob counts match the repository. If a workspace manifest is declared while any `REVIEW_REQUIRED` entry remains, the gate fails closed. The root-only state may retain explicitly tracked review blockers; this does not authorize source migration. The gate reuses the existing policy module and its 100% line/branch/function coverage requirement; no parallel inventory checker is introduced.


### 11.1. First CI correction

The first PR Shared CI execution of the manifest gate exposed a checker input bug: the `git ls-files -z` NUL delimiter had been escaped as a literal backslash-plus-zero, so the tracked path list was read as one item. The policy itself correctly failed closed. The checker now uses the actual NUL delimiter, and negative tests cover duplicate entry paths, malformed paths/vocabularies, and inconsistent review summaries. This is a scanner correction, not a relaxation of inventory requirements.


### 11.2. Coverage correction

After the NUL delimiter correction, the manifest path gate passed. The next CI step correctly enforced the existing 100% coverage requirement and identified two uncovered branches in the new summary validator: a non-array `reviewRequired` value and a mismatched review-path count. Negative tests now exercise both branches and preserve the 100% line/branch/function threshold.


## 12. Batch 0 cross-domain persistence and shell ownership review (2026-12-27)

The review was refreshed against HEAD `8609f2200734ddda39071016f42c894aaea066e3` after both Push CI Run `52087954891` and PR Shared CI Run `52087960489` completed successfully.

- The tracked-asset manifest covers 475 blobs (root-tooling 181, SSO 126, Calendar 157, platform-shared 11) and is referenced by this AUTHORITATIVE G4 blueprint. The existing document lifecycle registry intentionally covers Markdown documents only; the JSON manifest is validated by the existing asset-manifest gate and is not a lifecycle-registry entry.
- All 31 `app/api/**/route.ts` handlers were reviewed for direct imports. Authentication/account/device/OPAQUE recovery/password-reset handlers use the current shared DB/session/security services; Calendar festival/settings/holiday handlers use Calendar query services while crossing the same session boundary. This is direct route-entry evidence only, not a completed transitive or transaction call graph.
- Seven schema modules declare 24 PostgreSQL tables: auth-core (5), auth-keys (2), auth-recovery (4), auth-security (4), calendar (5), opaque-login-state (2), and password-reset (2). Ten PostgreSQL enums span authentication/security, Calendar `CustomFestivalScope`, and `UserRole`.
- `lib/db/client.ts` remains one `pg.Pool` plus one Drizzle instance over the aggregate schema; the manifest records 26 direct `lib` importers and 26 direct `app` importers. `drizzle.config.ts`, the combined 0000 baseline, 0001 runtime/audit ACL migration, both snapshots and the journal remain one cross-domain migration authority. G4 must not split or duplicate it.
- `app/layout.tsx` resolves the current user and passes it to `SiteHeader`, which mixes Calendar navigation with SSO account/session UI. The intended boundary is Calendar-owned shell/navigation plus SSO SDK-provided identity/account presentation; route layout consumers, browser/server contract and UI/session test ownership remain to be mapped.
- `lib/observability/logger.ts` has one confirmed direct importer (`lib/db/client.ts`) and database-pool initialization/error call sites. The approved five-package target has no generic server-runtime package. Do not duplicate the logger, put it in a domain app or development config, or create an unapproved sixth package; this remains an explicit G4 architecture blocker.

All 13 items remain `REVIEW_REQUIRED`. Next: produce the persistent transitive and route-to-service/transaction graph, map all 24 tables to query/service/routes and unit/integration/HTTP acceptance, define the shell SDK contract/tests, and resolve the platform logger owner. Workspace skeleton creation and source moves remain blocked until every review item has an evidence-backed disposition and the existing fail-closed gate passes.


### 12.1. Document-registry scope correction

The first CI run after the inventory update passed on push but failed the Markdown document lifecycle registry because the JSON asset manifest had been added to a registry that intentionally discovers Markdown files only. The registry policy is correct. The JSON entry was removed; no registry script or scope was broadened. The machine-readable manifest remains tracked and is referenced by this authoritative blueprint, while its completeness is enforced by the existing asset-manifest validator.


## 12.2. Document-registry correction CI acceptance (2026-12-27)

The correction at commit `1a0058f780477c166831530442dd9a6a1e0d2efb` removes the JSON inventory from the Markdown-only document lifecycle registry while keeping it tracked and referenced by this AUTHORITATIVE blueprint. The existing manifest gate remains responsible for tracked-path coverage and consistency.

- Push CI Run `52089160677`: completed / success.
- PR Shared CI Run `52089165059`: completed / success; job `161063583492` completed successfully.
- PR #72 remains Open / Draft / Unmerged.
- This CI result validates the documentation correction and current root-only repository state; it does not clear any of the 13 `REVIEW_REQUIRED` asset dispositions or authorize workspace creation/source movement.


## 12.3. Route/service/transaction/test evidence refinement (2026-12-27)

**Exact CI baseline:** commit `ce52f2cda8924bd1da3a1a427514684b8b7f3913`; Push Run `52089846490` success; PR Shared Run `52089849533` success; job `161065820146` completed all 45/45 steps successfully. PR #72 remains Open / Draft / Unmerged.

### Representative route-to-service edges

| Route family / verified entry examples | Direct service / persistence boundary | Candidate tests and evidence status |
|---|---|---|
| OPAQUE login start/finish | `opaque-login-state`, `opaque-login`, `login-audit`, shared Drizzle user/credential schema, session creation | `opaque-login-http.integration.test.ts`, `opaque-login-routes.test.ts`; route-level and HTTP coverage is partial, not a per-route certification |
| OPAQUE registration start/finish | `opaque-registration`, shared session context, shared Drizzle client | `opaque-registration.integration.test.ts` and `opaque-registration-challenge.integration.test.ts` are persistence/service candidates; independent HTTP assertions still need mapping |
| Logout | `destroyAuthSession` in `lib/session.ts` | `login-logout-audit.integration.test.ts` is the persistence/audit candidate; verify direct HTTP cookie/session assertions separately |
| Account profile PATCH | `updateUserProfileWithAudit` in `lib/security/account-profile-audit.ts` | `account-profile-audit.integration.test.ts` covers read/write audit atomicity; route HTTP contract mapping remains partial |
| Account device list | `listAuthDevicesWithAudit` in `lib/security/account-devices.ts` | `account-devices-audit.integration.test.ts` is the persistence/audit candidate |
| Password reset request/consume | `password-reset`, `password-reset-email-control`, `password-reset-consumption`, audit and mail delivery modules | `password-reset-request-audit.integration.test.ts`, `auth-persistence.integration.test.ts`; mail delivery boundary and HTTP outcome assertions need explicit mapping |
| Calendar festival collection/item | `calendar-drizzle` create/list/patch/delete services; shared session context | `calendar-data.integration.test.ts` covers DB/service ownership and audit behavior; direct route HTTP schema/response assertions require separate mapping |
| Calendar settings PATCH | `upsertCalendarSettings` in `calendar-drizzle` | `calendar-data.integration.test.ts` candidate; per-route HTTP mapping remains partial |
| ChinaFestival administration | `calendar-drizzle` CRUD/list-with-audit | `calendar-data.integration.test.ts` candidate; per-route HTTP mapping remains partial |
| Annual schedule / statutory rules import | `calendar-version-drizzle` plus `server/holiday-import` parsing | `calendar-data.integration.test.ts` covers import concurrency and domain rejection/rollback; import HTTP/YAML validation mapping remains partial |

The 31-handler direct-import inventory remains the exhaustive route-entry baseline; the examples above are a focused service/test trace, not a claim that all handlers or all 24 tables have complete end-to-end coverage.

### Existing scanner capability and limitations

- `validateSourceBoundaries` uses the TypeScript AST to collect static import/export, string-literal dynamic import and `require` specifiers; it resolves relative/alias paths into a source dependency graph and traverses browser entry dependencies for server-only imports. It validates boundaries but does not persist a full edge inventory or report a complete cross-domain dependency graph as an artifact. Computed import expressions and unresolved runtime loading are not proof of absence.
- `check-transaction-network-boundary.mjs` detects configured direct HTTP/SMTP call names inside syntactically recognized transaction callbacks. It does not follow helper-function call edges from the callback, so it is not a complete transaction call graph.
- `check-pr-test-mapping.mjs` deliberately exits early for Draft PRs. The current PR #72 Draft state therefore defers the PR-body test-layer gate; it is not evidence that route-by-route test mapping is complete.

### Shell / SDK boundary still unresolved

`app/layout.tsx` resolves the session server-side and passes `AuthUser | null` into `SiteHeader`. The client header currently combines Calendar navigation and SSO account/login/register/avatar/logout behavior and reads Next pathname state. The target contract must keep Calendar route navigation in `apps/calendar` and expose only the necessary browser-facing identity/account view and logout operation through the approved SSO SDK/contracts. Anonymous, authenticated, expired-session, session-read failure, logout outcome, keyboard and accessibility behavior require explicit test ownership before the shell assets can leave `REVIEW_REQUIRED`.

No runtime, database, migration, test behavior, or CI workflow was changed in this evidence-only pass. All 13 `REVIEW_REQUIRED` entries remain open; workspace creation and source moves remain blocked.



## 12.4. Table ownership and acceptance mapping (2026-12-27)

**Exact CI baseline:** commit `d87837b93f32d16dddd8c3cb5c653191402541ae`; Push CI Run `52092015131` success; PR Shared CI Run `52092021651` success; job `161072780280` completed all 79 steps successfully. PR #72 remains Open / Draft / Unmerged.

The seven Drizzle schema modules declare the following 24 tables. This is a schema-owner inventory, not yet proof that every table has a complete runtime call graph or independent HTTP coverage.

| Schema module / domain owner | PostgreSQL tables | Current service/query candidates | Test evidence and remaining gap |
|---|---|---|---|
| `auth-core.ts` / SSO | `User`, `UserCredential`, `AuthDevice`, `AuthSession`, `DeviceEnrollmentChallenge` | `lib/session.ts`; `lib/security/auth-persistence.ts`; `account-devices.ts`; OPAQUE login/registration services; device-enrollment services | `auth-persistence.integration.test.ts`, `opaque-login-http.integration.test.ts`, `account-devices-audit.integration.test.ts` are candidate evidence. Per-table query sites and independent HTTP assertions remain to be recorded. |
| `auth-keys.ts` / SSO | `OpaqueServerKeyVersion`, `AuthKeyRotation` | `lib/security/auth-key-rotation.ts`; key-provider and key-registry maintenance paths | Key rotation unit/integration coverage and maintenance entry mapping remain unverified in this pass. |
| `auth-security.ts` / SSO | `RecoveryChallenge`, `SecureChannel`, `AuthAuditEvent`, `AuthRateLimit` | `lib/security/auth-persistence.ts`; `lib/security/login-audit.ts`; session/security services; audit ACL boundary | `auth-persistence.integration.test.ts` and audit integration suites are candidates. `AuthAuditEvent` additionally requires the existing owner/ACL/append-only controls; a successful CI catalog check is not full operation-outcome coverage. |
| `auth-recovery.ts` / SSO | `OpaqueAccountRecovery`, `OpaqueAccountRecoveryToken`, `OpaqueRecoveryCode`, `OpaqueRecoveryRegistrationChallenge` | `opaque-account-recovery-email.ts`; `opaque-recovery-code-store.ts`; `opaque-recovery-code-consumption.ts`; `opaque-recovery-registration.ts` | Recovery email/code/registration integration suites are candidates. Exact table-by-table service edges, HTTP error/replay assertions and concurrency coverage still need explicit evidence. |
| `opaque-login-state.ts` / SSO | `OpaqueLoginState`, `OpaqueRegistrationChallenge` | `opaque-login-state.ts`; OPAQUE login/registration service modules | `opaque-login-http.integration.test.ts`, `opaque-registration-challenge.integration.test.ts` are candidates. Login and registration routes are known; exact per-table read/write and expiry/replay assertions remain to be mapped. |
| `password-reset.ts` / SSO | `PasswordResetEmailControl`, `PasswordResetToken` | `password-reset.ts`; `password-reset-email-control.ts`; `password-reset-consumption.ts`; request/audit and email delivery paths | `password-reset-request-audit.integration.test.ts` and `auth-persistence.integration.test.ts` are candidates. Token issuance/consumption and email circuit-control table-specific assertions, plus HTTP outcomes, remain to be mapped. |
| `calendar.ts` / Calendar | `CalendarSettings`, `CustomFestival`, `ChinaFestival`, `StatutoryRuleSet`, `AnnualHolidaySchedule` | `lib/calendar-drizzle.ts`; `lib/calendar-version-drizzle.ts`; `server/holiday-import` | `calendar-data.integration.test.ts` covers service ownership, audit atomicity, concurrent version changes and rollback as a suite. Each table's CRUD/query/route and HTTP validation assertions still need a row-level trace. |

### Required evidence columns before any disposition can leave REVIEW_REQUIRED

For each table, the final inventory must identify: (1) schema declaration and owning domain; (2) every direct query/service consumer; (3) every API, page, job, CLI or maintenance entry; (4) transaction boundary and helper calls reachable from it; (5) Unit, PostgreSQL Integration and HTTP/E2E tests with concrete business-result assertions; (6) audit/ACL/retention requirements; (7) target package and migration batch; and (8) unresolved static/dynamic edges. A suite-level candidate is not a substitute for per-table evidence. Unverified fields remain explicitly PENDING.

### Proposed Calendar shell / SSO SDK contract (design candidate only)

The ownership split is now constrained as follows; this is a proposal for G4 review, not an implemented API:

- Calendar owns the document shell, route navigation, active-route state, and Calendar-specific navigation items. It must not resolve or query SSO persistence directly from client components.
- SSO owns the safe account-view DTO and same-origin logout operation. A server-only adapter resolves the current session and returns a serializable `AccountView | null`; browser-facing SDK exports must not expose DB clients, server secrets, raw session tokens, or Node-only modules.
- The Calendar header composition passes a single viewer input (authenticated account view or `null`) to an SSO account-control component. The SSO control owns account presentation and login/register/account destinations; Calendar retains pathname and navigation ownership.
- Browser command surface is limited to a typed `logout()` operation returning an explicit success/failure result. No cross-app source import or implicit global event bus is proposed; if state notification is needed, it must be an explicit typed callback owned by the composition boundary.
- Required states: anonymous, authenticated, expired/revoked session, server session-read failure, logout success, logout failure, loading/hydration, keyboard navigation and accessibility. The server adapter, browser SDK, Calendar composition and HTTP route tests must each have a named owner before source movement.

The exact DTO fields, error discriminants, route destinations and callback shape remain unresolved until checked against existing UI consumers and current logout response semantics. Do not infer them from the component name or invent a new auth endpoint.

### Dependency graph artifact design (no gate change in this pass)

Reuse the existing TypeScript AST parser and boundary policy implementation; do not introduce a second dependency scanner. The future report should be deterministic and machine-readable, keyed by repository-relative normalized paths, with typed edges for static import, re-export, literal dynamic import and literal require. It should include resolved internal target, package/export condition where applicable, source location, browser/server entry reachability, and resolution status. Computed specifiers, nonliteral loaders, unresolved aliases and external packages outside the resolver's supported model must be emitted as explicit `UNRESOLVED` records with reason and source location; never silently treat them as absent. A separate transaction-call report must trace callback→local helper→nested helper edges and mark external/indirect calls unresolved. The current gate remains unchanged until the report format, deterministic fixtures, negative cases and 100% policy coverage are designed and approved through the existing G0–G3 workflow.

### Blocking disposition

All 13 asset entries remain `REVIEW_REQUIRED`. The logger is still only confirmed as directly imported by `lib/db/client.ts`, but that does not establish a canonical owner. The approved five-package target has no generic server-runtime package. Do not copy the logger, place a Node server runtime in `packages/config` or `packages/sso-sdk`, put it arbitrarily in one app, or create a sixth package without an explicit architecture decision. No workspace skeleton, source move, migration split or runtime behavior change is authorized by this evidence update.


## 12.5. Exact-head CI acceptance and next audit boundary (2026-12-27)

**Exact baseline:** commit `c2be1df702b3700ac655c99ed9e13208b8bd1fc1`; Push CI Run `52093153827` completed / success; PR Shared CI Run `52093159291` completed / success; job `161076446608` completed all executed steps successfully. PR #72 head equals the branch head and remains Open / Draft / Unmerged.

The Shared CI evidence includes document governance and registry, the 50-cell stage matrix, WP0 timing, monorepo boundary and its 100% policy coverage, TypeScript safety, Drizzle lifecycle and shared PostgreSQL pool contracts, empty-database baseline, deploy idempotency, audit ownership/ACL, rollback/retry semantics, immutable historical Prisma archive integrity, static DB policy, no physical foreign keys/user triggers, PostgreSQL unit/integration tests, post-test ACL/trigger cleanup, and Next.js production build. This verifies the exact root-only repository state; it does not clear G4 ownership blockers or certify production deployment.

### Audit disposition after this CI

- The 24-table inventory and seven schema-module ownership groups remain the authoritative schema-level census. No new evidence in this pass upgrades any table from candidate service/test mapping to complete table→query→transaction→route→HTTP/E2E acceptance.
- The 31 Route Handler review remains direct-entry evidence. Transitive helper calls, computed/dynamic runtime loading, and transaction callback→helper→nested-helper edges remain explicitly incomplete; the current G3 boundary scanner and transaction/network checker are not misrepresented as complete persisted graphs.
- The Calendar shell / SSO account-control proposal remains design-only. Exact DTO fields, error discriminants, logout result semantics, all layout consumers, and named UI/session test owners must be established from source and tests before asset disposition.
- The 13 `REVIEW_REQUIRED` items remain blocking. In particular, the logger's direct consumer evidence does not resolve canonical platform server-runtime ownership within the approved five-package target.
- No workspace manifest, package skeleton, source move, database split, migration rewrite, runtime change, test behavior change, or CI workflow change is authorized by this checkpoint.

### Next evidence batch

1. Complete source-level query/write-site mapping for each of the 24 tables, including raw SQL and indirect Drizzle access; record exact file/symbol evidence and any unresolved references.
2. Complete the 31-handler route→service→transaction/helper→HTTP test matrix, distinguishing direct route tests from shared integration-suite candidates and recording concrete status/body/database/audit assertions.
3. Trace all root layout/header consumers and current browser/server data flow; compare the proposed account-view/logout contract against actual DTOs, cookie behavior, response codes, and UI states.
4. Resolve each of the 13 review entries with evidence-backed disposition, migration batch, dependencies, and acceptance criteria. Preserve the logger blocker until a package-graph-compatible owner is explicitly justified.
5. Only after all blockers have explicit dispositions, extend the existing G3 policy with deterministic persisted dependency/call-graph artifacts and unresolved-edge fixtures; retain 100% policy coverage and fail-closed semantics before workspace creation.


## 13. Route-entry and shell-contract audit (2026-12-27, source baseline `fc34ebd03b140f64249d83d6eb5093bc630a35fe`)

This pass inspected all 31 `app/api/**/route.ts` files in the recursive Git tree and extracted their direct local imports and exported HTTP methods. This is direct-entry evidence only: it does not claim complete transitive helper, transaction, HTTP assertion, or E2E coverage.

### 13.1 Complete direct-entry inventory

| Route group | Route handlers | Direct service / boundary imports observed | Candidate test suites (not yet accepted as per-route proof) |
|---|---|---|---|
| Account | `account/avatar` (GET/POST/DELETE) | `db/client`, `account-profile-audit`, `session`, rate limit, bounded form-data/avatar parsers | `account-profile-audit.integration`, `avatar-form-data`, `account-page-audit.integration` |
| Account | `account/devices` (GET), `account/devices/[deviceId]` (DELETE) | `session`, rate limit, `db/client`, `account-devices` / `auth-persistence` | `account-devices-audit.integration`, `auth-persistence.integration` |
| Account | `account/opaque-recovery-codes` (POST) | `db/client`, schema, `session`, rate limit, bounded JSON, `opaque-recovery-code-store`, `opaque-login-state`, `opaque-server` | `opaque-recovery-code-store.integration`, `opaque-recovery-code-consumption.integration`, `opaque-login-state.integration` |
| Account | `account/password` (PATCH), `account/profile` (PATCH) | bounded JSON, schema, `db/client`, `session`, auth schema/rate limit, `password-change` / `account-profile-audit` | `account-profile-audit.integration`, `password-credential-audit.integration`, `auth-persistence.integration` |
| Admin Calendar | `admin/annual-schedules/[id]` (PATCH/DELETE), `admin/annual-schedules/import` (POST) | admin/holiday schemas, bounded JSON, `session`, `calendar-version-drizzle`, `server/holiday-import` | `calendar-data.integration`, `holiday-import`, `admin-api-schemas` |
| Admin Calendar | `admin/china-festivals` (GET/POST), `admin/china-festivals/[id]` (PATCH/DELETE) | admin/china-festival schemas, bounded JSON, `session`, `calendar-drizzle` | `calendar-data.integration`, `admin-api-schemas` |
| Admin Calendar | `admin/holiday-rules/[id]` (PATCH/DELETE), `admin/holiday-rules/import` (POST) | admin/holiday schemas, bounded JSON, `session`, `calendar-version-drizzle`, `server/holiday-import` | `calendar-data.integration`, `holiday-import`, `admin-api-schemas` |
| Auth basic | `auth/device-enrollment/start` and `finish` (POST) | `session`, rate limit, `db/client`, `device-enrollment`, bounded JSON on finish | `device-enrollment-issuance.integration`, `device-enrollment-finish.integration`, `device-enrollment-challenge.integration`, `device-enrollment-origin` |
| Auth basic | `auth/forgot-password` (POST), `auth/reset-password` (POST) | bounded JSON, `db/client`, schema, `password-reset`, email-control, consumption and request-audit services | `password-reset-request-audit.integration`, `password-reset-email-control.integration`, `auth-persistence.integration` |
| Auth basic | `auth/login` (POST), `auth/register` (POST), `auth/logout` (POST) | login: schema/password/session/rate-limit/login-audit; register: account-registration/schema/password; logout: session | `login-logout-audit.integration`, `login-failure-audit.integration`, `account-registration-audit.integration`, `password.test` |
| OPAQUE | `auth/opaque/login/start` and `finish` (POST) | schema, `db/client`, rate limit, bounded JSON, OPAQUE server/dummy-record/identifiers/login-state/login and login-audit | `opaque-login-http.integration`, `opaque-login-completion.integration`, `opaque-login-state.integration`, `opaque-login-routes` |
| OPAQUE | `auth/opaque/registration/start` and `finish` (POST) | `db/client`, `session`, rate limit, bounded JSON, OPAQUE server/identifiers/registration | `opaque-registration-challenge.integration`, `opaque-protocol.integration`, `opaque-auth-session.integration` |
| OPAQUE recovery | `auth/opaque/recovery/start`, `confirm-email`, `verify-code`, `registration/start`, `registration/finish` (POST) | `db/client`, rate limit, bounded JSON, email-control, recovery email/code-consumption/recovery-registration/completion services | `opaque-account-recovery-email.integration`, `opaque-recovery-registration.integration`, `opaque-account-recovery-completion.integration`, `opaque-recovery-code-consumption.integration` |
| Calendar | `festivals` (GET/POST), `festivals/[id]` (PATCH/DELETE), `settings` (PATCH) | `calendar-drizzle`, `session`, bounded JSON, Calendar schemas/DTO; collection also imports DB client | `calendar-data.integration`, Calendar schema tests |

**Inventory count:** 31 Route Handler files. The group descriptions above include every path under `app/api`; route methods are shown where exported. Candidate suites are only a starting crosswalk: before acceptance, inspect assertions for HTTP status/body, database before/after state, audit row outcome, rollback, and denial behavior. A shared integration test that calls a service directly is not an HTTP route test.

### 13.2 Service/schema source evidence

- `lib/calendar-drizzle.ts` directly imports the shared DB client/schema and references `user`, `calendarSettings`, `statutoryRuleSet`, `annualHolidaySchedule`, `customFestival`, and `chinaFestival`. Its exported operations cover Calendar settings, custom/public festivals, China festival administration and read paths. `lib/calendar-version-drizzle.ts` references `user`, `annualHolidaySchedule`, and `statutoryRuleSet` for schedule/rule import, activation and deletion.
- `lib/session.ts` references `userCredential`, `authSession`, and `authAuditEvent`, and delegates persistence operations to `auth-persistence`.
- `lib/security/auth-persistence.ts` references `authDevice`, `authSession`, `deviceEnrollmentChallenge`, `secureChannel`, `recoveryChallenge`, `authAuditEvent`, and `user`.
- `lib/security/opaque-login-state.ts` references `user`, `userCredential`, `opaqueLoginState`, and `authAuditEvent`; `lib/security/password-reset.ts` references `userCredential`, `passwordResetToken`, and `user`; `account-devices.ts` references `authDevice` and `authAuditEvent`; `account-profile-audit.ts` references `user` and `authAuditEvent`.
- Schema modules declare 24 tables: Calendar (5); auth-core (5); auth-keys (2); auth-security (4); auth-recovery (4); opaque-login-state (2); password-reset (2). This module-level count is verified from `pgTable` declarations. It is not yet a complete inventory of every read/write site or raw SQL reference.
- The mixed Calendar service currently reads the SSO-owned `user` table as well as Calendar-owned data. This is a cross-domain dependency to eliminate through the approved identity/authorization contract, not permission for Calendar to own or duplicate User data.

### 13.3 Root layout / browser header contract findings

Source inspection confirms `app/layout.tsx` is the only observed composition entry in the root tree: the Server Component calls `getCurrentUser()` and passes `AuthUser | null` into the client `SiteHeader`. `SiteHeader` mixes Calendar navigation and role-based Calendar admin links with login/register links, avatar/nickname display, account navigation and logout. It also imports `next/navigation` (`usePathname`) and uses Next Link, so it cannot be moved wholesale into a framework-neutral SSO SDK.

The current logout handler awaits `POST /api/auth/logout` but does not inspect `response.ok`, response body, or a typed error result before unconditionally redirecting to `/login`. Therefore no reliable logout-success contract can be inferred from this UI. The contract must be split into:
- Calendar-owned navigation view derived from Calendar route state and explicit role/visibility inputs.
- SSO-owned browser account view (nickname/avatar/login state) and logout command/result contract, exposed through approved browser SDK/contracts.
- Server-only session resolution stays behind the SSO server boundary; browser bundles must not import `lib/session`, DB, cookie or secret-bearing modules.

Required test states before shell/header asset disposition: anonymous, authenticated user, administrator, expired/revoked session, SSO unavailable, logout success, logout failure, keyboard/outside-click menu behavior, avatar unavailable, and route transitions. Exact DTO fields and result discriminants remain to be derived from the current auth schemas/routes and approved before implementation.

### 13.4 Logger ownership remains unresolved

`lib/db/client.ts` directly imports `logEvent` for pool initialization and pool error events. The logger is a Node stdout/stderr implementation and is not a browser-safe utility. The approved G4 package target has no general server-runtime package; putting it in `sso-sdk`, `sso-contracts`, `config`, or either application would violate the intended ownership/dependency graph or create coupling. Keep this as an explicit architecture blocker; do not duplicate, silently leave a root server module after the root becomes orchestration-only, or create an unapproved sixth package.

### 13.5 Disposition after this pass

- Direct-entry inventory: COMPLETE for all 31 Route Handler files.
- Schema declaration inventory: COMPLETE for all 24 tables and seven schema modules.
- Selected service-to-table evidence: PARTIAL; not a complete query/write-site or raw SQL graph.
- Per-route HTTP assertion mapping: PARTIAL; candidate suites listed, assertions not yet verified for every route.
- Calendar shell / SSO browser-server contract: PARTIAL; actual coupling and logout result gap now evidenced; contract not frozen.
- 13 `REVIEW_REQUIRED` assets: remain open. The ten mixed DB/schema/migration artifacts are intentionally retained as one root maintenance authority until Stage 5/6/7 ownership work; the two shell assets await a contract/test plan; logger owner remains unresolved.
- No workspace skeleton, source move, DB split, migration rewrite, runtime/test/CI change is made by this evidence pass.


## 14. Batch 0 HTTP / database test evidence classification and exact-SHA CI checkpoint (2026-12-27)

- Exact source baseline: `c40f31f6f733bd11f42d44bdad48cf74deb68edb`. PR Shared CI Run `52094629052` / Job `161081186556` completed with `success`; all 40 primary steps and post-job cleanup steps succeeded. The run covered document governance, the central matrix, G3 monorepo boundary and 100% policy coverage, TypeScript safety, audit catalog checks, Drizzle lifecycle/pool/empty baseline/deploy idempotency/ACL/rollback, historical Prisma archive integrity, no-physical-FK/no-user-trigger checks, PostgreSQL unit/integration tests, ACL cleanup, and Next.js production build. This is root-only quality-gate evidence; it does not close G4 ownership blockers.
- Direct test-source review now distinguishes test layers instead of treating every candidate suite as route proof:
  - `tests/opaque-login-http.integration.test.ts`: one isolated Next.js HTTP integration scenario. It asserts HTTP status and response behavior for OPAQUE login start/finish, legacy login/reset paths, account password/profile body limits, account password changes, forgot-password behavior, recovery-code issue/replay/rotation, cookie issuance and cookie attributes, plus DB state for sessions/credentials/tokens/recovery codes. It is conditional on `OPAQUE_HTTP_TEST_ENABLED=true`, a test database URL, and a non-root file-key-provider-capable user. It is meaningful multi-route HTTP evidence, but not a separate exhaustive assertion set for every route it touches.
  - `tests/opaque-login-routes.test.ts`: direct Route Handler test for OPAQUE login start/finish while the feature is disabled; verifies 404 status and exact response bodies.
  - `tests/calendar-data.integration.test.ts`: service/database integration only (26 test cases in the source); covers Calendar ownership/authorization, same-transaction audit, concurrent version operations, rejection and rollback. It does not issue HTTP requests.
  - `tests/account-profile-audit.integration.test.ts`: service/database integration only (5 test cases); verifies profile/avatar audit and rollback semantics. It does not issue HTTP requests.
  - `tests/auth-persistence.integration.test.ts`: service/database integration only (29 test cases); verifies concurrency, single-use state, credential/session revocation and rollback. It does not issue HTTP requests.
  - `tests/login-logout-audit.integration.test.ts`: service/database integration only (3 test cases); verifies login/logout audit persistence and rollback. It does not issue HTTP requests.
  - `tests/admin-api-schemas.test.ts` and `tests/holiday-import.test.ts` are unit/schema-parser tests, not HTTP route tests.
- Consequence for the route inventory: all 31 Route Handler direct-entry files remain inventoried, but the per-route HTTP assertion crosswalk is still PARTIAL. Candidate service-level integration tests may support service/DB evidence only; they cannot satisfy HTTP status/body/session/cookie/audit-outcome mapping for a Route Handler unless that test actually calls the handler or a running HTTP server.
- The test audit found no basis to reduce the 13 `REVIEW_REQUIRED` asset count. It also does not resolve the cross-domain Calendar→SSO `user` dependency, mixed root shell, incomplete table→query/write/raw-SQL→transaction graph, or the missing approved server-runtime owner for `lib/observability/logger.ts`.
- No runtime, schema, migration, test behavior, or CI workflow was changed in this evidence checkpoint. No workspace skeleton or source move is authorized.

**Next evidence batch:** complete the route-by-route HTTP assertion crosswalk for all 31 handlers; finish the 24-table query/write/raw-SQL and transaction-helper mapping; freeze the Calendar navigation / SSO browser account and logout contract; and resolve logger ownership within the approved five-package target (or obtain an explicit architecture decision before changing that target).


### 14.1 CI execution-scope correction

- The shared CI workflow sets `OPAQUE_PROTOTYPE_ENABLED=false` but does **not** set `OPAQUE_HTTP_TEST_ENABLED=true`. The integration runner discovers all `*.integration.test.ts` files, but `opaque-login-http.integration.test.ts` declares `skip: !explicitlyEnabled || !databaseUrl || !canUseFileKeyProvider`; therefore the shared CI run does not execute that real HTTP scenario. It must be described as source-level/opt-in HTTP test evidence, not as HTTP coverage supplied by the current Shared CI run.
- `tests/opaque-login-routes.test.ts` is in the unit-test command and does run in Shared CI; it verifies the feature-disabled 404 path for OPAQUE login start/finish. It does not validate enabled HTTP login.
- Any future CI enablement of the opt-in HTTP scenario must be a separately reviewed change with explicit test DB/key-provider constraints and safe cleanup; do not silently change the current workflow as part of this documentation correction.


## 15. Batch 0 route ownership and database access evidence (2026-12-27)

### 15.1 Complete Route Handler direct-entry inventory

The 31 `app/api/**/route.ts` files were re-enumerated from the non-truncated recursive Git tree and individually inspected for exported HTTP methods and direct `@/lib/*` imports. This is a complete direct-entry/method/service-import inventory, not a transitive call graph or per-route behavioral acceptance matrix.

| Route Handler | Methods | Direct domain/service boundary evidence |
|---|---|---|
| `/api/account/avatar` | GET · POST · DELETE | account-profile-audit; session; rate-limit; bounded form/avatar parsing |
| `/api/account/devices/[deviceId]` | DELETE | session; rate-limit; auth-persistence |
| `/api/account/devices` | GET | session; rate-limit; account-devices |
| `/api/account/opaque-recovery-codes` | POST | session; rate-limit; opaque-recovery-code-store; opaque-login-state; opaque-server |
| `/api/account/password` | PATCH | session; rate-limit; password-change; auth schemas |
| `/api/account/profile` | PATCH | session; rate-limit; account-profile-audit; auth schemas |
| `/api/admin/annual-schedules/[id]` | PATCH · DELETE | admin schemas; session; calendar-version-drizzle |
| `/api/admin/annual-schedules/import` | POST | session; holiday-import parser/service; calendar-version-drizzle |
| `/api/admin/china-festivals/[id]` | PATCH · DELETE | admin schemas; session; calendar-drizzle; China festival schemas |
| `/api/admin/china-festivals` | GET · POST | admin schemas; session; calendar-drizzle; China festival schemas |
| `/api/admin/holiday-rules/[id]` | PATCH · DELETE | admin schemas; session; calendar-version-drizzle |
| `/api/admin/holiday-rules/import` | POST | session; holiday-import parser/service; calendar-version-drizzle |
| `/api/auth/device-enrollment/finish` | POST | session; rate-limit; device-enrollment |
| `/api/auth/device-enrollment/start` | POST | session; rate-limit; device-enrollment |
| `/api/auth/forgot-password` | POST | password-reset; password-reset-request-audit; email-control; rate-limit |
| `/api/auth/login` | POST | password verification; session; login-audit; rate-limit |
| `/api/auth/logout` | POST | session |
| `/api/auth/opaque/login/finish` | POST | opaque-login-state; opaque-server; opaque-login; session; login-audit; rate-limit |
| `/api/auth/opaque/login/start` | POST | opaque-server; opaque-dummy-record; opaque-identifiers; opaque-login-state; login-audit; rate-limit |
| `/api/auth/opaque/recovery/confirm-email` | POST | opaque-account-recovery-email; rate-limit |
| `/api/auth/opaque/recovery/registration/finish` | POST | opaque-account-recovery-completion; rate-limit |
| `/api/auth/opaque/recovery/registration/start` | POST | opaque-recovery-registration; opaque-server; opaque-identifiers; rate-limit |
| `/api/auth/opaque/recovery/start` | POST | opaque-account-recovery-email; password-reset-email-control; rate-limit |
| `/api/auth/opaque/recovery/verify-code` | POST | opaque-recovery-code-consumption; rate-limit |
| `/api/auth/opaque/registration/finish` | POST | opaque-registration; session; rate-limit |
| `/api/auth/opaque/registration/start` | POST | opaque-registration; opaque-server; session; rate-limit |
| `/api/auth/register` | POST | account-registration; password; auth schemas; rate-limit |
| `/api/auth/reset-password` | POST | password-reset-consumption; password; auth schemas; rate-limit |
| `/api/festivals/[id]` | PATCH · DELETE | session; festival DTO; calendar-drizzle; calendar schemas |
| `/api/festivals` | GET · POST | session; festival DTO; calendar-drizzle; calendar schemas |
| `/api/settings` | PATCH | session; calendar schemas; calendar-drizzle |

Ownership interpretation:
- `/api/admin/**`, `/api/festivals/**`, and `/api/settings` are Calendar business API surfaces; their current server handlers consume Calendar persistence modules but also resolve the current SSO session. Future app split must replace direct shared-session imports with an explicit SSO server-side contract without app-to-app source imports.
- `/api/account/**` and `/api/auth/**` are SSO identity, credential, session, device, recovery, and account surfaces. Their route ownership is SSO even when they update profile/avatar data.
- Calendar API routes currently share one root DB client/schema with SSO; direct handler ownership does not imply physical database independence.
- The inventory records exported methods and direct service imports only. Each handler still needs status/body/schema/auth-denial/session-cookie/DB-before-after/audit/rollback assertions mapped individually before route acceptance.

### 15.2 Test-layer evidence and limits

- Directly inspected 20 auth/security/domain integration suites plus the named HTTP and route tests. Most auth/recovery/device/audit integration suites call service functions and assert database/audit/rollback semantics; they do not import Route Handler modules or issue HTTP requests. This evidence belongs to service/database integration, not route coverage.
- `tests/opaque-login-routes.test.ts` exercises the OPAQUE login start/finish handlers only in the feature-disabled configuration and checks 404 behavior.
- `tests/opaque-login-http.integration.test.ts` exercises nine endpoint paths in one opt-in HTTP scenario: OPAQUE login start/finish, legacy login/register/forgot/reset password, account password, recovery-code issuance, and profile. The test is skipped unless `OPAQUE_HTTP_TEST_ENABLED=true`, a test DB URL exists, and the file key provider can be used. Shared CI currently does not set the opt-in flag, so this scenario is source-level/opt-in evidence, not executed Shared CI coverage.
- No evidence currently supports claiming all 31 handlers have independent HTTP-level business-result assertions. Route-by-route crosswalk remains OPEN.

### 15.3 Table ownership and service access inventory

The seven schema modules declare 24 tables; the current single schema barrel and single DB client remain cross-domain. The following is a first-pass symbol-to-service access map based on direct Drizzle table references and raw SQL occurrences in inspected DB service modules; it is not yet a complete SQL read/write/column map or a transaction-helper call graph.

| Domain/table group | Tables | Directly inspected service modules |
|---|---|---|
| SSO identity and sessions | `User`, `UserCredential`, `AuthDevice`, `AuthSession`, `DeviceEnrollmentChallenge` | `session`, `auth-persistence`, `account-devices`, `account-page-audit`, `account-profile-audit`, `account-registration`, `device-enrollment`, `password-change`, `password-reset`, OPAQUE login/recovery/registration modules |
| SSO key management | `OpaqueServerKeyVersion`, `AuthKeyRotation` | `auth-key-rotation` |
| SSO recovery | `OpaqueAccountRecovery`, `OpaqueAccountRecoveryToken`, `OpaqueRecoveryCode`, `OpaqueRecoveryRegistrationChallenge`, `RecoveryChallenge` | `opaque-account-recovery-email`, `opaque-account-recovery-completion`, `opaque-recovery-code-consumption`, `opaque-recovery-code-store`, `opaque-recovery-registration`, `auth-persistence` |
| SSO security and audit | `SecureChannel`, `AuthAuditEvent`, `AuthRateLimit` | `auth-persistence`, `auth-rate-limit`, `calendar-audit`, `login-audit`, account audit modules, password-reset audit modules, OPAQUE modules, device-enrollment |
| SSO password reset | `PasswordResetEmailControl`, `PasswordResetToken` | `password-reset-email-control`, `password-reset`, `password-reset-consumption`, `password-change` |
| Calendar domain | `CalendarSettings`, `CustomFestival`, `ChinaFestival`, `StatutoryRuleSet`, `AnnualHolidaySchedule` | `calendar-drizzle`, `calendar-version-drizzle`; registration also initializes `CalendarSettings` |
| Cross-domain identity reference | `User` referenced by Calendar persistence | `calendar-drizzle`, `calendar-version-drizzle` read identity data alongside Calendar-owned data; this is an SSO-owned identity dependency, not Calendar ownership of User |

- Raw SQL template use exists in selected persistence services, including auth persistence, device enrollment, OPAQUE recovery/registration, session, password reset, and Calendar versioning. A reliable statement-by-statement read/write inventory still requires tracing SQL fragments, helper indirection and callback call sites; simple Drizzle symbol regexes are insufficient.
- Transaction call sites exist in Calendar services and SSO persistence/audit services. Existing direct transaction-boundary lint does not trace callback-invoked helper bodies. The transitive transaction/helper graph therefore remains an explicit G4 blocker; no claim of complete transaction isolation or external-I/O exclusion is made from this static pass.

### 15.4 G4 disposition remains blocked

All 13 `REVIEW_REQUIRED` assets remain unchanged. The shell pair requires a documented composition contract and tests; the eight DB/schema/migration authority assets remain one transitional root authority until Stage 5/6/7; logger remains unresolved because the approved five-package target has no generic server-runtime package. No workspace skeleton, source move, schema split, migration rewrite or DB split is authorized by this evidence batch.


## 16. Calendar shell / SSO account-control source contract audit (2026-12-27)

**Audited source baseline:** `59e8405722b510a52158134c60f94cf3e1f650c0`. This pass is source-contract evidence only; no runtime or UI behavior is changed.

### 16.1 Server composition and identity DTO

- `app/layout.tsx` is an async Server Component. It calls `getCurrentUser()` from `lib/session` for every root layout render and passes the returned `AuthUser | null` to the client `SiteHeader`. The layout also owns document metadata, global CSS, and the `zh-CN` document shell.
- The current `AuthUser` schema includes the account-facing identity fields consumed by the header, including `nickname`, `hasAvatar`, and `role`. The header uses the role for Calendar-specific navigation visibility; this does not make role policy a Calendar-owned identity source.
- The server session resolver and its DB/session dependencies must remain server-only. No browser component or browser SDK export may import `lib/session`, DB client/schema, cookies, or secret-bearing modules.

### 16.2 Client header mixed responsibilities

- `components/site-header.tsx` is a client component and imports Next.js `Link` and `usePathname`; it cannot be moved wholesale into framework-neutral `packages/sso-sdk`.
- Calendar-owned behavior currently includes calendar-year route derivation, active route state, personal festival navigation, and administrator links to Calendar management pages.
- SSO-owned behavior currently includes anonymous login/register links, account nickname/avatar presentation, account-profile navigation, and logout command initiation.
- The avatar is loaded through the same-origin `/api/account/avatar` endpoint when `hasAvatar` is true. The component currently renders the English subtitle `PRINTABLE CALENDAR`; retain this as a product/UI issue for the Calendar application stage, not as a new global architecture requirement.
- The account menu closes on outside pointer interaction and Escape. Those behaviors belong in the eventual shell/account component test plan.

### 16.3 Logout request/result gap

- `POST /api/auth/logout` awaits `destroyAuthSession("calendar.auth.logout.post")` and returns JSON `{ success: true }` on the normal completion path.
- The client calls `fetch("/api/auth/logout", { method: "POST" })` but does not inspect `response.ok`, response JSON, or a typed error result; it redirects to `/login` after any resolved fetch response. A network rejection prevents the redirect but is not represented as a user-visible typed failure state.
- Therefore the current UI does not implement a reliable logout-success contract. The handler's thrown-error path is not mapped to a stable discriminated response by the current source. Do not treat the current `success: true` happy-path payload as a complete success/failure protocol.

### 16.4 Required ownership and test boundary before disposition

- Calendar composition owns pathname, route selection, navigation labels/visibility, and the document shell. SSO owns the serializable account-view DTO, login/register/account destinations, avatar/nickname presentation, and a typed browser logout command/result.
- The SSO server boundary owns session resolution and logout endpoint semantics. The browser SDK may expose only safe DTOs and same-origin command results; it must not expose raw session tokens or server persistence.
- Required test cases: anonymous shell; authenticated USER; authenticated ADMIN; expired/revoked session; session resolver failure/SSO unavailable; logout success; HTTP logout failure; network failure; logout result/cookie state; avatar unavailable; Escape/outside-pointer menu close; keyboard accessibility; and Calendar route transitions.
- No evidence was found in this pass that establishes a dedicated exhaustive header/session/logout UI test suite. Existing service-level logout/audit integration tests do not prove the client redirect/error behavior.
- The two shell assets remain `REVIEW_REQUIRED`. DTO serialization details, exact error discriminants, error presentation, and named component/HTTP test owners must be frozen before final target-path disposition. This pass does not authorize an app-to-app import, a new internal HTTP endpoint, or a sixth package.

### 16.5 Disposition

The shell audit is more specific but remains partial: direct root composition and current logout behavior are verified; exhaustive layout consumers, full browser/server graph, and all required UI/HTTP assertions remain open. Keep the five-package target unchanged and do not create the workspace skeleton.


## 17. OPAQUE account-recovery completion: statement-level table and transaction audit (2026-12-27)

**Audited baseline:** `cf946902fa790d58183d4d929024414f586ad2fe`; sources `lib/security/opaque-account-recovery-completion.ts` and `tests/opaque-account-recovery-completion.integration.test.ts`.

### 17.1 Transaction and lock sequence

- The service executes a single PostgreSQL `READ COMMITTED` transaction. It locks the candidate recovery-registration challenge, `User`, `UserCredential`, password-reset tokens, selected recovery and challenge rows, then dependent recovery tokens/codes, devices, sessions, enrollment challenges, secure channels, recovery challenges, OPAQUE login state, registration challenges.
- The explicit dependent lock sequence is deterministic by primary key where applicable. Device rows are locked before sessions to match the device-revocation ordering contract. No external HTTP, SMTP, or other network call appears in this service body.
- The User row is a logical ownership/serialization anchor and is locked but not mutated. The service has no Calendar-owned table dependency.

### 17.2 Fifteen-table operation map

| Table | Domain | Reads / locks | Writes |
|---|---|---|---|
| `OpaqueRecoveryRegistrationChallenge` | SSO recovery | Candidate lookup; ownership/version/expiry/single-use row lock | Set `consumedAt` for user's unconsumed challenges |
| `User` | SSO identity | Lock owner row | None |
| `UserCredential` | SSO identity | Lock and validate OPAQUE scheme/key/record/version | Replace OPAQUE record/key; increment credentialVersion |
| `PasswordResetToken` | SSO password reset | Lock all user reset tokens | Delete all user reset tokens |
| `OpaqueAccountRecovery` | SSO recovery | Lock and validate selected recovery | Selected row COMPLETED; other eligible rows REVOKED |
| `OpaqueAccountRecoveryToken` | SSO recovery | Join recovery by owner; lock in ID order | Consume all unconsumed user recovery tokens |
| `OpaqueRecoveryCode` | SSO recovery | Lock user's codes | Set revokedAt |
| `AuthDevice` | SSO identity/session | Lock user's devices in ID order | Revoke ACTIVE devices |
| `AuthSession` | SSO identity/session | Lock user's sessions in ID order | Set revokedAt on active sessions |
| `DeviceEnrollmentChallenge` | SSO identity/session | Lock pending challenges in ID order | Set pending challenges REVOKED |
| `SecureChannel` | SSO security | Lock user's channels in ID order | Set status REVOKED and revokedAt |
| `RecoveryChallenge` | SSO recovery | Lock user's challenges in ID order | Set pending challenges REVOKED |
| `OpaqueLoginState` | SSO identity/session | Lock user's login states in ID order | Set consumedAt |
| `OpaqueRegistrationChallenge` | SSO identity/session | Lock user's registration challenges in ID order | Set consumedAt |
| `AuthAuditEvent` | SSO security/audit | None | Insert OPAQUE_ACCOUNT_RECOVERY_COMPLETED SUCCESS event |

### 17.3 Existing integration evidence and assertion gaps

The current suite contains seven PostgreSQL integration cases covering atomic credential replacement/revocation, device-before-session lock ordering, concurrent single-use completion, cross-owner and missing-parent rejection, expiry/stale-version/unsupported-key guards, and rollback after injected audit-insert or session-revocation failures.

Remaining assertion gaps are explicit: successful completion does not assert every other eligible recovery becomes REVOKED, every recovery token becomes consumed, every pending recovery-registration challenge becomes consumed, or exact final counts for every dependent row class. Invalid challenge UUID and empty/oversized registration-record boundaries, missing recovery row, invalid stored OPAQUE record/key guards, and multi-token reset deletion cardinality also lack dedicated assertions in this suite.

These are service-level DB integration tests, not HTTP Route Handler tests. Most cases use per-test rollback; lock-order and concurrent-submission cases intentionally use independent transactions/connections and explicit fixture cleanup rather than a single outer rollback.

### 17.4 Disposition

This closes the statement/table operation map for this one high-impact SSO service only. It does not close the 24-table platform-wide query map, transaction helper graph, or 31-route HTTP acceptance matrix. No implementation or test behavior changed in this audit pass.


## 18. Transaction callback helper audit — first recursive pass (2026-12-27)

**Audited source baseline:** `cd22301659ab4cba6313f0fdf782e7ab95124a98`. This is a bounded source review of selected transaction-owning services and their directly invoked helpers; it is not a complete platform transaction call graph.

### 18.1 Calendar transaction helpers

- In `lib/calendar-drizzle.ts`, `lockUser` and `lockAdmin` use only the supplied `DatabaseTransaction` for row reads/locks. `appendCalendarAuditEvent` receives the same transaction and inserts `AuthAuditEvent`; its metadata builder is synchronous.
- `listChinaFestivalsAdminWithAudit` passes its callback transaction explicitly to `listChinaFestivalsAdmin`; the lower-level helper performs count/select queries through the supplied database executor. `listPublicCustomFestivalsAdminWithAudit` does the same for `listPublicCustomFestivalsAdmin`. The wrapper path therefore reuses the active transaction rather than falling back to the module-level `db`.
- `listAdminHolidayHistoryWithAudit` and `listVisibleCustomFestivals` perform their reads inline through the callback transaction. The reviewed helper paths contain no HTTP, SMTP, filesystem, or external provider calls.
- In `lib/calendar-version-drizzle.ts`, `lockAdmin`, `lockVersionKey` (PostgreSQL transaction advisory lock), and audit append operations are database-only. `recordRejectedVersionMutation` starts its own transaction, but its current call sites are after the mutation transaction has returned/thrown or after its outcome is evaluated; the reviewed call sites do not invoke it from inside the active callback. It writes a rejection audit in a separate transaction by design.

### 18.2 SSO transaction helpers

- `lib/security/auth-persistence.ts`: `revokeUserAuthSessions(tx, userId)` uses the supplied transaction for database reads/locks/writes. `completeRecoveryWithChallenge` accepts an injected `complete(tx)` callback; the callback's concrete call-site/implementation must be resolved before this edge can be marked closed. The generic callback contract alone is not proof that all implementations are database-only.
- `lib/security/device-enrollment.ts`: both challenge issuance and completion callbacks use the supplied transaction for PostgreSQL operations and audit insertion. Proof verification and input validation occur outside the transaction callback; the reviewed callback bodies contain no HTTP/SMTP/filesystem/provider I/O.
- `lib/security/opaque-login-state.ts`: `getKeyProvider()` and `wrapDek()` execute before the persistence transaction. `consumeOpaqueLoginState` operates on the supplied database/transaction executor. During state decryption, provider lookup and `unwrapDek()` occur outside a transaction. These key-provider operations must remain outside DB transactions.
- `lib/security/opaque-account-recovery-email.ts`: token hashing and random-token generation occur before entering the transaction; audit metadata construction is synchronous; callback database work is performed through `tx`.
- `lib/security/opaque-recovery-registration.ts`: the reviewed transaction callback uses database operations and the synchronous audit metadata builder; no external I/O was found in that callback.
- `lib/security/password-reset-consumption.ts`: the transaction passes `tx` to `revokeUserAuthSessions`; that helper is database-only. Its injectable dependency boundary remains subject to call-site verification before the full graph can be closed.

### 18.3 Current classification and unresolved edges

| Area | Evidence classification | Result |
|---|---|---|
| Calendar list/audit wrappers | Direct callback + helper body reviewed | Supplied transaction is propagated; reviewed helpers are DB-only |
| Calendar version rejection audit | Call sites reviewed | Separate audit transaction occurs after the mutation transaction; no nested call in reviewed paths |
| Device enrollment | Callback bodies reviewed | DB-only callback; proof validation is outside transaction |
| OPAQUE login-state persistence | Before/inside/after transaction boundary reviewed | Key-provider wrap/unwrap is outside DB transaction |
| OPAQUE recovery email and registration | Callback bodies reviewed | Token hash / metadata helpers are local computation; DB work uses tx |
| Auth persistence generic completion callback | Injected callback edge | Concrete callback target/call-site remains unresolved |
| Password-reset injectable revocation dependency | Dependency boundary identified | Default helper is DB-only; all injected implementations/call sites still require closure |
| Remaining transaction-owning services | Not fully traversed | OPEN |

A source-level absence of direct network calls in a callback is not sufficient when a callback/helper is injected, dynamically selected, or can fall back to the root database client. The remaining graph must record unresolved edges explicitly and fail closed; do not infer complete transaction isolation from this partial pass.

### 18.4 Disposition

This pass advances the transaction-helper audit but does not close it. No runtime code, schema, migration, test behavior, or CI workflow changed. Continue with the unresolved callback edges and remaining transaction-owning services, then complete the remaining 23-table statement/column map and 31-route HTTP assertion crosswalk. G4 workspace creation and source movement remain unauthorized.


## 19. Transaction callback dependency closure — second pass (2026-12-27)

**Audited source baseline:** `a4d445adc0be018e7e4368e9b712ebfe573dd19d`. This section refines the open injected-callback findings from §18 and expands the reviewed transaction-owner inventory. It remains a bounded source audit, not a claim that every dynamic or indirect repository call has been exhaustively resolved.

### 19.1 Injected callback edges

- `completeRecoveryWithChallenge` in `lib/security/auth-persistence.ts` accepts a caller-supplied `complete(tx)`. The reviewed call sites are in `tests/auth-persistence.integration.test.ts`: callbacks return a value, set test-local flags, or deliberately throw / wait on a test gate; they do not perform network, SMTP, filesystem, or provider I/O. The function is exercised by integration tests. No production Route Handler in the reviewed route inventory calls this generic completion helper. The helper therefore has no production external-I/O callback identified in this pass; its generic callback contract remains a design surface that must be constrained if a production caller is introduced.
- `consumePasswordResetToken` in `lib/security/password-reset-consumption.ts` defaults `revokeSessions` to the statically imported `revokeUserAuthSessions`. The production `POST /api/auth/reset-password` caller supplies no override. The only reviewed override is the integration-test fault injection in `tests/auth-persistence.integration.test.ts`, which throws deliberately to assert transaction rollback. The default helper receives the active `tx` and performs DB reads/locks/writes only. The earlier open item is closed for current production call paths; the test injection is explicitly classified as test-only.
- `recordRejectedVersionMutation` is invoked from the reviewed Calendar version mutation paths after the main transaction outcome; it opens a separate audit transaction rather than nesting an independent transaction inside the mutation callback.

### 19.2 Expanded transaction-owner review

| Source / operation | Transaction callback behavior | External work boundary | Result |
|---|---|---|---|
| `lib/security/account-registration.ts` | Inserts User, CalendarSettings and AuthAuditEvent using `tx` | No external work in callback | DB-only |
| `lib/security/account-devices.ts` | Reads device rows and writes list audit using `tx` | No external work in callback | DB-only |
| `lib/security/account-profile-audit.ts` | Reads/updates profile/avatar and appends audit using `tx` | Avatar bytes are supplied before callback; no file/network access in callback | DB-only |
| `lib/security/opaque-recovery-code-consumption.ts` | Hashes submitted code before transaction; locks/consumes code, advances recovery state, writes audit through `tx` | Hashing is local CPU work before transaction | DB-only callback |
| `lib/security/opaque-recovery-code-store.ts` | Locks user/credential and replaces code rows with audit through `tx` | Random generation/hash are local crypto; verify exact placement in source before any future refactor | No network/provider call found in reviewed callback |
| `lib/security/opaque-registration.ts` | Registration challenge and credential transitions use `tx` | OPAQUE protocol response generation belongs to Route Handler boundary, not these DB callbacks | DB-only callbacks |
| `lib/security/password-change.ts` | Locks User/Credential, changes credential version, revokes sessions and writes audit | Password hash is prepared by caller before entering service | DB-only callback |
| `lib/security/auth-key-rotation.ts` | Locks and transitions OPAQUE key-version rows | Key-file/provider provisioning must remain outside the callback; this pass reviewed the DB transaction body only | DB callback; provider boundary separately tracked |
| `lib/security/password-reset-email-control.ts` | Reserves email budget and records delivery outcome with row locks and updates | SMTP delivery is performed by `POST /api/auth/forgot-password` between the reservation and outcome transactions | Correctly separated from DB transaction |
| `lib/security/password-reset.ts` | Token reservation/consumption metadata operations use DB transactions | Email delivery is not performed by these transaction callbacks | DB-only callbacks |
| `lib/session.ts` | Session creation and credential-version synchronization use DB transaction | Cookie writes occur after the database operation; token hashing is local CPU work | No external network I/O in reviewed callback |
| `lib/security/opaque-login-state.ts` | Persists encrypted login state with `tx` | Key-provider lookup/wrap and unwrap remain outside transaction; encryption is local CPU work | Boundary confirmed |
| `lib/security/opaque-account-recovery-email.ts` | Token confirmation and recovery state/audit updates use `tx` | Token generation/hash occurs before callback; email delivery belongs to route/service orchestration outside the callback | DB-only callbacks |
| `lib/security/device-enrollment.ts` | Challenge and device/session transitions plus audit use `tx` | Signature/proof verification is performed before the completion transaction | DB-only callbacks |

### 19.3 Email and cryptographic provider boundaries

- The password-reset Route Handler reserves a token and email-delivery budget through database services, constructs the reset URL, then calls `sendPasswordResetEmail` outside those database transactions. Delivery success/failure is recorded by a subsequent transaction. Do not move SMTP into a transaction callback.
- OPAQUE login-state DEK wrapping/unwrapping is performed by the configured key provider outside database transactions. The database callback only persists or reads the wrapped envelope and ciphertext.
- Device-enrollment proof verification and OPAQUE protocol response generation are route/service orchestration work outside the reviewed persistence callbacks.
- This pass does not prove that every provider implementation is safe under all runtime conditions; it proves only that the reviewed call paths do not invoke those providers from the listed database callbacks.

### 19.4 Updated disposition

- The two §18 injected dependency questions are closed for current production call paths: recovery completion callback use is test-only in the reviewed source inventory; password-reset production uses the default DB-only revocation helper, while the injected throwing callback is a rollback test.
- The wider transaction/helper audit remains **PARTIAL_OPEN**. Dynamic/computed imports, all callsites outside the reviewed inventory, full filesystem/provider implementation traversal, and remaining service/table statement maps are not certified complete.
- No runtime code, schema, migration, test behavior, or CI workflow changed in this documentation batch. The 23-table statement/column map and 31-route HTTP assertion crosswalk remain open; G4 workspace creation and source movement remain unauthorized.



## 20. Calendar domain statement-level table and route evidence (2026-12-27)

**Audited source baseline:** `9946e1c3af90868a7d031a62bf767b75464f015f`. Sources: `lib/calendar-drizzle.ts`, `lib/calendar-version-drizzle.ts`, `lib/db/schema/calendar.ts`, `tests/calendar-data.integration.test.ts`, and the three Calendar Route Handler files listed below. This is a bounded Calendar-domain statement/column review, not completion of the remaining SSO table inventory or the 31-route HTTP acceptance matrix.

### 20.1 Calendar table operations and column impact

| Table | Read / lock predicates and projections | Writes / affected columns | Transaction and evidence |
|---|---|---|---|
| `User` (SSO-owned logical identity) | Calendar services select `id, role` by `id` with `FOR UPDATE`; used to verify existence, admin role and current scope | No Calendar service mutation | Lock is performed inside the Calendar transaction; User remains SSO-owned and is not transferred to Calendar. |
| `CalendarSettings` | Read full row by `userId` with limit 1; absent row yields in-memory defaults | Insert/upsert: `id, userId, year, paperSize, orientation, weekStart, lunarFormat, showLunar, showSolarTerms, showFestivals, showChinaHolidays, showCustomFestivals, themeColor, updatedAt`; conflict target `userId` | Read and write each append the corresponding `AuthAuditEvent` in the same transaction. |
| `CustomFestival` | Personal/public list: `scope, userId`; optional year overlap: `startDate, endDate`; search: `name`; count and page projection; mutation lookup/lock by `id`, then owner/scope checks | Insert `id, userId, name, startDate, endDate, scope, createdAt, updatedAt`; update `name, startDate, endDate, updatedAt`; delete by `id` | Create/update/delete and audited reads use the supplied transaction and append audit events through it. |
| `ChinaFestival` | Country-scoped list/count by `country`; optional search on `name, key`; ordered by `sortOrder, name, id`; mutation predicates use `id, country` | Insert `id, country, key, name, dateRule, dateRuleSchemaVersion, description, sortOrder, createdAt, updatedAt`; patch selected `key, name, dateRule, dateRuleSchemaVersion, description, sortOrder, updatedAt`; activation updates `isActive, updatedAt`; delete by `id, country` | Admin role lock and audit append are inside each transaction. |
| `AnnualHolidaySchedule` | History by `country`; activation candidate/current by `id, country`; active-version selection by `country, year, isActive`; deletion candidate by `id, country` | Import deactivates prior active row(s) then inserts `id, country, schemaVersion, year, version, title, notice, holidayPeriods, makeupWorkdays, sourceYaml, isActive, importedById`; activation updates `isActive`; delete by `id, country` | Import/activation/deletion use transaction-scoped advisory lock keyed by country/year; success audit is in the mutation transaction. Rejection audit is deliberately written in a separate transaction after the mutation transaction outcome. |
| `StatutoryRuleSet` | History by `country`; active timeline by `country, isActive`; activation overlap by `country, isActive, effectiveFrom, effectiveTo, id`; delete candidate by `id, country` | Import may update prior `isActive` and `effectiveTo`, then inserts `id, country, schemaVersion, version, title, legalBasis, effectiveFrom, effectiveTo, rules, sourceYaml, isActive, importedById`; activation updates `isActive`; delete by `id, country` | Country-scoped advisory transaction lock serializes timeline changes; success audit is in-transaction, rejection audit is a separate post-outcome transaction. |
| `AuthAuditEvent` (SSO-owned platform audit) | Calendar services do not read it for business decisions; tests query by `userId, eventType` and inspect metadata/session/device | Calendar service inserts operation/event facts, including bounded metadata and actor session/device identifiers | Audit append shares the business transaction for normal reads/mutations; an append failure rejects and rolls back the protected Calendar operation. |

The schema-level constraints remain distinct from application behavior: `CalendarSettings.userId` has a unique index; `CustomFestival` has date-range check and user/scope date indexes; `ChinaFestival` has country/key uniqueness and positive date-rule schema version; annual schedules have country/year/version uniqueness and year bounds; statutory rules have country/version uniqueness and effective-date range check. None of these creates a physical foreign key.

### 20.2 Calendar service and integration-test evidence

- `tests/calendar-data.integration.test.ts` exercises the service/domain transaction layer with rollback fixtures for settings defaults/upsert, logical User existence, persisted-role/scope checks, festival ownership and country scoping, annual/statutory version serialization, audit metadata, empty-result audit events, and rollback when audit append fails.
- The same suite includes independent-connection concurrency cases for annual schedule import/activation and statutory rule import/activation. Those cases intentionally cannot be represented as ordinary single-transaction rollback-only tests; fixture cleanup and resulting active-version cardinality are asserted.
- The suite is PostgreSQL service/DB integration evidence. It does not invoke the Next.js Route Handlers and therefore does not establish HTTP status/body/cookie behavior.

### 20.3 Route-to-service crosswalk and missing HTTP assertions

| Route | Handler behavior verified from source | Existing test evidence | HTTP acceptance status |
|---|---|---|---|
| `GET /api/festivals` | Query schema 422; unauthenticated 401; ADMIN and USER service branches; response DTO schema validation; catch path 500 | Service-level visibility, role, query and audit behavior in Calendar DB integration suite | No dedicated Route Handler HTTP assertions identified |
| `POST /api/festivals` | Bounded JSON 400/413; input schema 422; unauthenticated 401; create response 201; catch path 500 | Service-level create, scope and audit rollback tests | No dedicated Route Handler HTTP assertions identified |
| `PATCH /api/festivals/[id]` | Invalid ID 400; bounded JSON 400/413; patch schema 422; unauthenticated 401; not-found/ownership 404; invalid merged date range 422; success response | Service-level ownership, mutation and audit tests | No dedicated Route Handler HTTP assertions identified |
| `DELETE /api/festivals/[id]` | Invalid ID 400; unauthenticated 401; not-found/ownership 404; success response schema | Service-level ownership/delete and audit tests | No dedicated Route Handler HTTP assertions identified |
| `PATCH /api/settings` | Bounded JSON 400/413; schema 422; unauthenticated 401; success response validation; catch path 500 | Service-level settings defaults/upsert and audit tests | No dedicated Route Handler HTTP assertions identified |

No Calendar-specific Route Handler HTTP integration suite was found in the tracked `tests/**` inventory at this baseline. This is a verified test-gap classification, not a claim that the handlers have no unit-level schema coverage. The next route audit must add independent status/body/auth/DB-before-after/audit/rollback assertions without counting service tests as HTTP coverage.

### 20.4 Transaction boundary findings and limits

- `calendar-drizzle.ts` uses the provided `Database | DatabaseTransaction` executor; user/admin locks, business reads/writes and success audit appends execute within the transaction callback. The two audited list wrappers explicitly pass `tx` to lower-level list functions.
- `calendar-version-drizzle.ts` uses transaction-scoped PostgreSQL advisory locks for annual-schedule and statutory-rule serialization. `recordRejectedVersionMutation` is called only after the main transaction has returned or thrown in the reviewed call paths and opens a separate audit transaction.
- The reviewed Calendar persistence callbacks contain database operations and synchronous local mapping/metadata work; no HTTP, SMTP, filesystem, or external provider call was found in these reviewed bodies.
- This does not close the repository-wide transaction/helper graph, computed/dynamic call edges, provider implementation audit, or all SSO-owned table statements.

### 20.5 Disposition

This batch closes a bounded statement/column map for the five Calendar-owned tables plus the two explicitly referenced platform tables (`User` and `AuthAuditEvent`) in the reviewed Calendar services. It also converts five Calendar HTTP method entries into an evidence-backed route crosswalk with explicit missing HTTP test status. It does not reduce the 13 `REVIEW_REQUIRED` asset blockers, authorize workspace creation, or close G4. No runtime, schema, migration, test behavior, or CI workflow changed in this evidence-only batch.



## 21. SSO persistence statement-level operation map — first complete table pass (2026-12-27)

**Audited source baseline:** `8cfaa63b461c05514e8969bbc258d20613598d50`. Sources include the auth-core/security/recovery/key/login-state/password-reset schema modules; `auth-persistence`, account registration/devices/profile, device enrollment, OPAQUE login/recovery/registration, password change/reset, rate limiting, key rotation and key-registry scripts; and the corresponding PostgreSQL integration suites. This pass establishes a first source-operation map for all 19 SSO-owned tables. It does not claim that every SQL statement, dynamic call edge, HTTP route, or test assertion has been exhaustively traced.

### 21.1 SSO table operation inventory

| Table | Read / lock operations | Write operations and important columns | Primary source evidence |
|---|---|---|---|
| `User` | Identity lookup and `FOR UPDATE` locks by `id`; reads email, role, password hash, profile/avatar fields where needed | Registration inserts identity; profile updates `nickname`; avatar operations update `avatarData, avatarMimeType, avatarUpdatedAt`; password reset/change updates `passwordHash` | `account-registration`, `account-profile-audit`, `session`, `auth-persistence`, `device-enrollment`, password services |
| `UserCredential` | Lock/read by `userId`; inspect `authScheme, credentialVersion, opaqueRecord, opaqueKeyId` | Create legacy credential row when absent; update OPAQUE record/key metadata; increment credential version during credential replacement/change/reset | `opaque-registration`, `opaque-recovery-registration`, `opaque-account-recovery-completion`, `password-change`, `password-reset-consumption`, `device-enrollment` |
| `AuthDevice` | List user devices with bounded projection/order; lock device by `id,userId`; inspect status and revocation fields | Enrollment inserts public-key/algorithm/status/version/label; revocation updates `status, revokedAt` | `account-devices`, `device-enrollment`, `auth-persistence` |
| `AuthSession` | Lookup by token hash or session/user/device identifiers; lock rows in deterministic order; inspect expiry, revocation and credential version | Login inserts token hash/user/version/expiry; enrollment binds `deviceId, deviceOwnerId`; logout/revocation updates `revokedAt` | `session`, `auth-persistence`, `device-enrollment`, password/OPAQUE completion |
| `DeviceEnrollmentChallenge` | Lookup pending challenge by session/user/status; lock ordered candidates; verify nonce digest, origin, version and expiry | Issue challenge with nonce digest and expiry; reissue/revoke pending rows; finish updates `status, consumedAt` | `device-enrollment`, `auth-persistence` |
| `OpaqueServerKeyVersion` | Registry script reads all rows ordered and locked; rotation start reads old/new IDs and locks in ID order | Initial registry script inserts missing key metadata `id,purpose,algorithm,status,activatedAt`; current rotation start does not itself advance key lifecycle states | `scripts/register-auth-key-metadata.ts`, `scripts/audit-auth-key-registry.ts`, `auth-key-rotation` |
| `AuthKeyRotation` | Rotation start checks for any in-flight status in the active lifecycle set | Inserts a serializable rotation record with old/new KEK IDs and purposes | `auth-key-rotation`; integration cases in `auth-persistence.integration.test.ts`. The reviewed source inventory contains start/guard behavior, not a complete rewrap/reconcile/retire executor. |
| `OpaqueAccountRecovery` | Lock/read owner, status, credential version and expiry; validate active recovery | Revoke previous pending recovery; insert PENDING_EMAIL; advance EMAIL_VERIFIED / FACTOR_VERIFIED; completion transitions selected recovery to COMPLETED and others to REVOKED | `opaque-account-recovery-email`, `opaque-recovery-code-consumption`, `opaque-account-recovery-completion` |
| `OpaqueAccountRecoveryToken` | Join by token digest; lock/select token state and expiry | Insert token digest only; consume by setting `consumedAt` | `opaque-account-recovery-email`, `opaque-account-recovery-completion` |
| `OpaqueRecoveryCode` | Read by owner/version/digest and unused/unrevoked state; lock code rows | Consume with `consumedAt, consumedByRecoveryId`; rotate by revoking old unused set; insert exactly ten code digests | `opaque-recovery-code-consumption`, `opaque-recovery-code-store`, `opaque-account-recovery-completion` |
| `OpaqueRecoveryRegistrationChallenge` | Read/lock unconsumed challenge rows by recovery ID; validate owner/version/expiry | Revoke/consume old pending challenges; insert new challenge with owner/recovery/version/expiry; completion consumes pending rows | `opaque-recovery-registration`, `opaque-account-recovery-completion` |
| `RecoveryChallenge` | Lock pending challenge by owner/session/device and inspect expiry/consumption | Recovery completion consumes challenge; device/session/credential revocation marks pending challenge REVOKED | `auth-persistence`, `opaque-account-recovery-completion` |
| `SecureChannel` | Lock active/rotation-required channel rows by user/device/session | Revoke by updating `status, revokedAt` | `auth-persistence`, `opaque-account-recovery-completion` |
| `AuthAuditEvent` | Business services generally append rather than read; tests query by owner/event and inspect metadata/session/device | Insert immutable operation facts for login, logout, enrollment, profile/avatar, recovery, key and password flows | Session, account, Calendar audit and all reviewed SSO persistence services |
| `AuthRateLimit` | Atomic conflict-key lookup through PostgreSQL UPSERT | Insert or atomically increment/reset `count, windowStartedAt, updatedAt`; best-effort stale-row cleanup runs outside the request transaction every 100 app-DB bucket consumptions | `lib/auth-rate-limit.ts`; concurrent increment/window-reset cases in `auth-persistence.integration.test.ts` |
| `OpaqueLoginState` | Read by ID; claim by conditional update requiring unconsumed and unexpired state; cleanup expired/consumed rows | Insert encrypted state plus wrapped DEK; consume by setting `consumedAt`; key-provider wrap/unwrap stays outside DB transactions | `opaque-login-state`, `opaque-login-completion` |
| `OpaqueRegistrationChallenge` | Read/lock by owner and challenge ID; validate pending/expiry/version | Delete prior pending challenge; insert replacement; finish conditionally sets `consumedAt` | `opaque-registration`; `opaque-registration-challenge.integration.test.ts` |
| `PasswordResetEmailControl` | Read singleton budget/circuit/probe/generation state; lock before delivery outcome | Update budget window/count, probe lease, consecutive failures, circuit-open time and generation | `password-reset-email-control`; concurrent budget and SMTP-breaker integration cases |
| `PasswordResetToken` | Owner-scoped lookup/consume by token hash/ID and expiry | Replace/delete prior tokens; insert token digest; consume/delete token and clear remaining owner tokens during password reset/recovery | `password-reset`, `password-reset-consumption`, `opaque-account-recovery-completion` |

The above maps the 19 SSO-owned tables; the five Calendar-owned tables are mapped in §20. The two cross-domain references in the Calendar map (`User` and `AuthAuditEvent`) remain SSO/platform-owned. No physical foreign key is introduced or inferred.

### 21.2 Integration evidence by persistence boundary

- `auth-persistence.integration.test.ts`: challenge single-use and expiry under lock contention; session logout artifact isolation; user-wide credential revocation; device revocation and dangling logical-reference cleanup; key-rotation guards/concurrency; password reset single-use, owner binding and rollback; atomic rate-limit increments/window reset; audit-failure rollback.
- `account-registration-audit.integration.test.ts` and `account-profile-audit.integration.test.ts`: User + default CalendarSettings + registration audit atomicity; profile/avatar persistence, audit metadata, no sensitive avatar bytes in audit metadata, and rollback on audit failure.
- `device-enrollment-issuance.integration.test.ts` and `device-enrollment-finish.integration.test.ts`: nonce digest persistence, pending-challenge replacement, credential/session/origin/expiry checks, one-winner concurrency, Session binding, device creation and audit rollback.
- `opaque-login-state.integration.test.ts`, `opaque-registration-challenge.integration.test.ts`, `opaque-recovery-registration.integration.test.ts`, `opaque-account-recovery-email.integration.test.ts`, `opaque-recovery-code-consumption.integration.test.ts`, and `opaque-recovery-code-store.integration.test.ts`: identity/version binding, single-use/expiry, concurrency, digest-only storage, exact ten-code cardinality, rotation and audit rollback.
- `password-reset-email-control.integration.test.ts`: atomic global email budget, SMTP circuit breaker, one half-open probe, generation fencing and database-unavailable fail-closed behavior.
- These are service/DB PostgreSQL integration tests. They do not substitute for the 31 Route Handler HTTP acceptance matrix.

### 21.3 External work and transaction boundary findings

- Password-reset email delivery is between the token/budget reservation transaction and the delivery-outcome transaction; SMTP is not called inside either transaction.
- OPAQUE login-state DEK wrap/unwrap, OPAQUE protocol processing, device proof verification, token hashing and password hashing are performed outside the reviewed persistence callbacks.
- Key-file filesystem operations in the atomic key-file/provider implementation occur outside database transaction callbacks. The key registry script obtains file metadata before opening its serializable DB transaction; that transaction locks existing registry rows and inserts missing metadata.
- `AuthRateLimit` stale-row cleanup is a best-effort asynchronous database delete outside the request's transactional increment path; it is not an external network/provider call.
- Reviewed SSO transaction callbacks perform DB operations and synchronous local transformations. The global transaction/helper graph remains PARTIAL_OPEN because the repository-wide dynamic/computed edge inventory and exhaustive provider/filesystem caller traversal are not complete.

### 21.4 Remaining limits and disposition

- First-pass read/write operation maps now cover all 24 declared PostgreSQL tables across §17, §20 and this section. This is not yet a complete per-column map for every caller, nor proof that every table has independent route-level HTTP assertions.
- `AuthKeyRotation` currently has a guarded serializable start operation in the reviewed service source; do not describe the full key rewrap/reconciliation/retirement lifecycle as implemented based on this evidence.
- 31 Route Handler direct entries remain inventoried. Five Calendar methods now have source-to-service crosswalks and an explicit missing-HTTP-test finding; the other handlers still require individual HTTP result mapping. The existing opt-in OPAQUE HTTP scenario remains distinct from the current CI-executed disabled-route tests.
- Thirteen `REVIEW_REQUIRED` assets remain unchanged, including mixed shell assets, the combined Drizzle runtime/schema/migration authority and unresolved logger owner. Workspace creation and source movement remain unauthorized.
- This was an evidence/documentation-only batch: no runtime, schema, migration, test behavior, or CI workflow changed.



## 22. Thirty-one Route Handler source-behavior and HTTP-test crosswalk (2026-12-27)

**Audited source baseline:** `d697328a3171ad9bec15ce13a429bee8f6241aef`. All 31 tracked `app/api/**/route.ts` files were re-read. This section records exported methods, explicit literal status codes found in the handler source, the previously inventoried direct service boundary, and the current HTTP-test evidence classification. Shared helpers may add common responses (for example rate-limit 429); the code list below contains only explicit status literals in each route file and is not an exhaustive runtime response catalog.

### 22.1 Route source crosswalk

| Route | Methods | Explicit status literals | HTTP test evidence |
|---|---|---|---|
| `/api/account/avatar` | GET, POST, DELETE | 400, 401, 404, 413, 415, 500 | No dedicated Route Handler HTTP test identified |
| `/api/account/devices/[deviceId]` | DELETE | 400, 401, 404, 503 | No dedicated Route Handler HTTP test identified |
| `/api/account/devices` | GET | 401 | No dedicated Route Handler HTTP test identified |
| `/api/account/opaque-recovery-codes` | POST | 401, 404, 409, 422, 503 | Appears in opt-in multi-route HTTP suite; skipped in current Shared CI |
| `/api/account/password` | PATCH | 400, 401, 409, 422, 500 | Appears in opt-in multi-route HTTP suite; skipped in current Shared CI |
| `/api/account/profile` | PATCH | 401, 404, 422, 500 | Appears in opt-in multi-route HTTP suite; skipped in current Shared CI |
| `/api/admin/annual-schedules/[id]` | PATCH, DELETE | 401, 403, 404, 422, 500 | No dedicated Route Handler HTTP test identified |
| `/api/admin/annual-schedules/import` | POST | 201, 401, 403, 409, 422 | No dedicated Route Handler HTTP test identified |
| `/api/admin/china-festivals/[id]` | PATCH, DELETE | 401, 403, 404, 422, 500 | No dedicated Route Handler HTTP test identified |
| `/api/admin/china-festivals` | GET, POST | 201, 400, 401, 403, 409, 422 | No dedicated Route Handler HTTP test identified |
| `/api/admin/holiday-rules/[id]` | PATCH, DELETE | 401, 403, 404, 422, 500 | No dedicated Route Handler HTTP test identified |
| `/api/admin/holiday-rules/import` | POST | 201, 401, 403, 409, 422 | No dedicated Route Handler HTTP test identified |
| `/api/auth/device-enrollment/finish` | POST | 401, 403, 409, 415, 422, 503 | Service/DB integration only; no dedicated HTTP test identified |
| `/api/auth/device-enrollment/start` | POST | 401, 403, 503 | Service/DB integration only; no dedicated HTTP test identified |
| `/api/auth/forgot-password` | POST | 422 | Appears in opt-in multi-route HTTP suite; skipped in current Shared CI |
| `/api/auth/login` | POST | 401, 422, 500 | Appears in opt-in multi-route HTTP suite; skipped in current Shared CI |
| `/api/auth/logout` | POST | implicit 200 success | Service/audit integration is not a Route Handler HTTP test |
| `/api/auth/opaque/login/finish` | POST | 401, 404, 422 | Opt-in HTTP source skipped; disabled-prototype 404 unit route test runs |
| `/api/auth/opaque/login/start` | POST | 404, 409, 422, 503 | Opt-in HTTP source skipped; disabled-prototype 404 unit route test runs |
| `/api/auth/opaque/recovery/confirm-email` | POST | 400, 404, 503 | Service/DB integration only; no dedicated HTTP test identified |
| `/api/auth/opaque/recovery/registration/finish` | POST | 404, 409, 422, 503 | Service/DB integration only; no dedicated HTTP test identified |
| `/api/auth/opaque/recovery/registration/start` | POST | 404, 409, 422, 503 | Service/DB integration only; no dedicated HTTP test identified |
| `/api/auth/opaque/recovery/start` | POST | 404, 422 | Service/DB integration only; no dedicated HTTP test identified |
| `/api/auth/opaque/recovery/verify-code` | POST | 400, 404, 503 | Service/DB integration only; no dedicated HTTP test identified |
| `/api/auth/opaque/registration/finish` | POST | 401, 404, 409, 422, 503 | Service/DB integration only; no dedicated HTTP test identified |
| `/api/auth/opaque/registration/start` | POST | 401, 404, 409, 422, 503 | Service/DB integration only; no dedicated HTTP test identified |
| `/api/auth/register` | POST | 200, 422, 500 | Appears in opt-in multi-route HTTP suite; skipped in current Shared CI |
| `/api/auth/reset-password` | POST | 400, 422, 500 | Appears in opt-in multi-route HTTP suite; skipped in current Shared CI |
| `/api/festivals/[id]` | PATCH, DELETE | 400, 401, 404, 422, 500 | No dedicated Route Handler HTTP test identified |
| `/api/festivals` | GET, POST | 201, 401, 422, 500 | No dedicated Route Handler HTTP test identified |
| `/api/settings` | PATCH | 401, 422, 500 | No dedicated Route Handler HTTP test identified |

### 22.2 Actual HTTP test execution boundary

- `tests/opaque-login-http.integration.test.ts` is one opt-in multi-route HTTP scenario. Its source exercises nine paths: OPAQUE login start/finish, legacy login/register/forgot-password/reset-password, account password update, OPAQUE recovery-code issuance and account profile update.
- It requires `OPAQUE_HTTP_TEST_ENABLED=true` plus its isolated PostgreSQL/key-provider prerequisites. The current Shared CI does not set that opt-in flag; the suite is therefore source evidence, not an executed result in the current CI run.
- `tests/opaque-login-routes.test.ts` executes the feature-disabled OPAQUE login start/finish 404 behavior. It does not cover the enabled protocol path or the other 29 Route Handler files.
- Calendar, account, device, password, recovery and audit PostgreSQL integration suites predominantly call service functions and assert database/audit/rollback results. They remain valid service/DB evidence but are not counted as Route Handler HTTP coverage.
- The current PR test-layer mapping gate defers Draft PRs; PR #72 remaining Draft is not evidence that its per-route HTTP test mapping has passed.

### 22.3 Acceptance gaps and next actions

The 31-file source inventory is complete, and all methods/direct service imports are recorded. The source behavior crosswalk now records explicit status literals, but no claim is made that each route has an executed HTTP test. The remaining route acceptance work is to build isolated HTTP tests with status/body/schema/auth-denial/session-cookie assertions and before/after DB, audit and rollback outcomes for each method. Shared rate-limit responses and implicit success statuses must be asserted where applicable. Tests must execute in Shared CI rather than remain opt-in and skipped; coverage must not be achieved by weakening gates or counting service-level tests as HTTP coverage.

This section is evidence-only. No Route Handler behavior, runtime, schema, migration, test implementation or CI workflow changed.



## 23. Transaction owner lexical inventory and remaining audit/logger edges (2026-12-27)

**Audited source baseline:** `461f42541a1726deaeca793dfae671afef7a298b`. A bounded lexical scan covered all 72 tracked `lib/**` TypeScript/JavaScript source files and all 31 Route Handler files. It identified 23 library modules containing 50 literal `.transaction(` call sites/entrypoints (including the shared transaction wrapper). All 31 Route Handler files contain zero direct `.transaction(` calls.

### 23.1 Transaction-owning module inventory

| Module | Literal transaction call sites | Primary responsibility |
|---|---:|---|
| `lib/calendar-drizzle.ts` | 13 | Calendar settings, custom festivals, China festivals, User locks and Calendar audit |
| `lib/calendar-version-drizzle.ts` | 7 | Annual schedule/statutory-rule version locking, mutation and audit |
| `lib/db/client.ts` | 1 | Shared typed transaction wrapper entrypoint |
| `lib/security/account-devices.ts` | 1 | Device listing plus audit |
| `lib/security/account-page-audit.ts` | 1 | Account-page User lock plus audit |
| `lib/security/account-profile-audit.ts` | 4 | Profile/avatar read and mutation audit |
| `lib/security/account-registration.ts` | 1 | User, default CalendarSettings and registration audit |
| `lib/security/auth-key-rotation.ts` | 1 | Serializable key-rotation start guard/insert |
| `lib/security/auth-persistence.ts` | 3 | Device/session/challenge/channel revocation and recovery guard |
| `lib/security/device-enrollment.ts` | 2 | Enrollment issue/finish state transitions |
| `lib/security/login-audit.ts` | 1 | Login failure audit append |
| `lib/security/opaque-account-recovery-completion.ts` | 1 | OPAQUE recovery completion raw SQL transaction |
| `lib/security/opaque-account-recovery-email.ts` | 2 | Recovery start/email confirmation persistence |
| `lib/security/opaque-login-state.ts` | 1 | Encrypted OPAQUE login state persistence |
| `lib/security/opaque-recovery-code-consumption.ts` | 1 | Recovery-code consume and factor transition |
| `lib/security/opaque-recovery-code-store.ts` | 1 | Ten-code issue/rotation |
| `lib/security/opaque-recovery-registration.ts` | 1 | Recovery registration challenge issue |
| `lib/security/opaque-registration.ts` | 2 | OPAQUE registration challenge and credential update |
| `lib/security/password-change.ts` | 1 | Credential update and session revocation |
| `lib/security/password-reset-consumption.ts` | 1 | Password-reset token consume and credential/session update |
| `lib/security/password-reset-email-control.ts` | 2 | Email budget/circuit reservation and outcome |
| `lib/security/password-reset.ts` | 2 | Reset-token reservation/consumption |
| `lib/session.ts` | 2 | Session creation and revocation |
| **Total** | **50** | **23 library modules** |

This is a lexical source inventory, not a proof of every runtime/dynamic call edge. Modules such as `calendar-audit.ts` append through an already supplied transaction rather than opening their own; `password-reset-request-audit.ts` performs a direct audit insert; `auth-rate-limit.ts` uses an atomic UPSERT and an out-of-transaction best-effort cleanup.

### 23.2 External I/O separation

- The 31 Route Handlers contain no direct transaction callback. Two routes invoke mail delivery: `POST /api/auth/forgot-password` and `POST /api/auth/opaque/recovery/start`.
- Legacy password-reset flow reserves token/email budget in database transactions, sends SMTP outside those transactions, and records delivery outcome in a separate transaction.
- OPAQUE recovery start schedules account lookup and mail work through Next.js `after()`; its recovery state, email budget and delivery outcome use separate DB operations/transactions. SMTP is not called from a database transaction callback.
- File-key provider reads and validates the protected key file outside DB transactions. Atomic key-file updates use filesystem lock/temp-file/fsync/rename operations in their own filesystem workflow; no DB transaction is held around them.
- OPAQUE DEK wrap/unwrap, OPAQUE protocol work, device proof verification, password/token hashing and local metadata mapping remain outside the reviewed DB transaction callbacks.
- `AuthRateLimit` cleanup is an asynchronous database delete outside the request's atomic UPSERT; it is not an external network/provider call.

### 23.3 Audit helper behavior requiring explicit classification

- `account-page-audit.ts` locks the User row and appends `ACCOUNT_PAGE_ACCESSED` in the same transaction.
- `calendar-audit.ts` accepts the caller's transaction and appends the allowlisted Calendar event through that transaction; it does not create a hidden second transaction.
- `password-reset-request-audit.ts` performs a direct `AuthAuditEvent` insert. The forgot-password route preserves a generic public response if that insert fails.
- `login-audit.ts` opens a transaction to append `LOGIN_FAILURE`, but catches persistence failure, emits a sanitized stderr record and returns null so the generic login response is preserved. This is best-effort failed-login telemetry, not a successful protected mutation. Its exception classification must remain explicit under the platform audit completeness policy; do not silently generalize it to protected writes.
- Protected success operations reviewed in this inventory append audit within their business transaction; injected audit-failure tests verify rollback for account profile/avatar, device enrollment/revocation, recovery code consumption/issuance and other covered persistence operations.

### 23.4 Logger ownership evidence and G4 boundary

- `lib/observability/logger.ts` is imported directly only by `lib/db/client.ts` in the current source inventory.
- The implementation is Node-only: it serializes a bounded structured record and writes to `process.stdout` / `process.stderr`. It has no browser-safe contract and no generic runtime abstraction.
- Moving it into `sso-sdk`, `sso-contracts` or `config` would violate those packages' responsibilities; copying it into both apps is not accepted. The five approved target workspaces still contain no generic server-runtime owner. A sixth package or another shared-runtime owner remains a user-level architecture decision; do not create one unilaterally.
- The global transaction/helper graph remains `PARTIAL_OPEN`: this pass closes the lexical inventory of library transaction owners and direct Route Handler transaction absence, but computed/dynamic imports, all indirect helper dispatch, and exhaustive provider/filesystem caller edges are not proven complete.

### 23.5 Disposition

This batch advances transaction-owner coverage and makes the logger ownership blocker explicit. It does not close G4, reduce the 13 `REVIEW_REQUIRED` assets, authorize a sixth package, create workspaces, or move source. No runtime, schema, migration, test behavior or CI workflow changed.


## 24. Transaction callback helper and runtime-edge follow-up (2026-12-27)

**Audited source baseline:** 4bb79f89b4aaf917e6dbf43323ba5de68681c97d. This follow-up re-read the current transaction-owning implementations for Calendar persistence/versioning, SSO persistence, device enrollment, OPAQUE recovery/registration, password-reset consumption, session handling and audit helpers. It is a targeted recursive review of named production paths, not a whole-program proof for computed imports or runtime-generated dispatch.

### 24.1 Reviewed helper propagation

- Calendar mutation callbacks pass the same Drizzle transaction executor into lockUser, lockAdmin, version advisory-lock helpers and appendCalendarAuditEvent. The two admin list wrappers pass the executor into the lower-level list helper; no hidden second transaction is opened by the reviewed audit helper.
- Calendar version rejection audit is deliberately opened after the main mutation transaction has returned/rolled back; it is not nested external work inside the business transaction.
- Device-enrollment challenge issuance/finish performs random nonce generation and nonce hashing before transaction entry. Signature/public-key proof verification is performed before the completion transaction. Inside callbacks, databaseNow(tx) issues only a PostgreSQL clock query; state transitions and audit inserts use the same tx.
- Password-reset consumption accepts an injectable revokeSessions dependency and invokes it with the transaction executor. The production caller reviewed at POST /api/auth/reset-password uses the default revokeUserAuthSessions DB-only helper; the explicit throwing override found in the reviewed test path is a rollback test seam, not a production provider.
- OPAQUE recovery/registration and session persistence callbacks reviewed here perform database reads/writes and synchronous local transformations. Session cookie access/write operations occur outside the database persistence transaction boundary; session expiry is resolved before the persistence helper is called.
- Login-failure audit remains best-effort by explicit catch-and-sanitize behavior. Password-reset request audit remains a direct best-effort insert under the generic forgot-password response. These are failed/anonymous request telemetry exceptions, not exceptions for protected successful state changes.

### 24.2 External work boundary classification

| Operation | Reviewed placement | Disposition |
|---|---|---|
| SMTP password-reset/recovery email | Between independent DB reservation and delivery-outcome persistence operations | Outside DB transactions |
| Device proof cryptographic verification | Before completion transaction | Outside DB transaction |
| OPAQUE protocol processing and key wrap/unwrap | Before/after persistence callbacks; key-file provider work is separate | Outside DB transactions |
| Password/token hashing and nonce generation | Caller/service preparation before persistence callback | Outside DB transactions |
| Key-file lock/temp-file/fsync/rename | Dedicated filesystem workflow | Outside DB transactions |
| Database clock lookup | SELECT clock_timestamp() using supplied tx | DB-only transaction operation |
| Audit append helpers | Receive and reuse caller tx where atomicity is required | Same transaction as protected mutation |

### 24.3 Remaining proof boundary

- This review closes the named helper edges above for the reviewed production paths only. It does not establish a complete whole-repository call graph for computed/dynamic imports, reflective dispatch, unenumerated provider implementations or future callbacks.
- The global transaction/helper graph therefore remains PARTIAL_OPEN; no assertion is made that every possible runtime path has been proven.
- All 31 Route Handler HTTP behavior acceptance gaps remain open. The current Shared CI passing service/DB integration suites does not turn service tests into per-route HTTP assertions.
- The 13 REVIEW_REQUIRED assets remain unchanged. The logger still has no owner in the approved five-package target; this follow-up does not approve a sixth package.
- No runtime, schema, migration, test behavior, package manifest or CI workflow changed.

### 24.4 Disposition

The evidence narrows the unresolved transaction graph to unproven repository-wide dynamic/indirect edges rather than the reviewed named production callback paths. G4 remains IN_PROGRESS; workspace creation and source movement remain unauthorized.


## 25. Disposition classification for the 13 G4 review assets (2026-12-27)

**Audited baseline:** `324e092d8e7a06e5141c16cea86239910a0a6fe5`. The 13 entries are now classified into four explicit groups; this resolves their scheduling and retention treatment, not their acceptance status.

| Asset group | Count | G4 treatment | Later acceptance owner |
|---|---:|---|---|
| Root layout and mixed SiteHeader | 2 | Calendar shell retained; SSO account/session view split is a G4 prerequisite, but source movement waits for complete consumer/DTO/logout/UI test evidence | Stage 1 G4 |
| Drizzle config, combined migrations, snapshots and journal | 6 | Keep one root maintenance authority unchanged; no per-app migration streams | Stage 5 baseline; Stage 6/7 database split |
| Mixed DB client, enums, schema barrel and drizzle-zod validators | 4 | Keep one root runtime/schema authority unchanged; no move into either app or SDK/contracts | Stage 5 ORM authority; Stage 6/7 domain ownership |
| Server logger | 1 | Unresolved platform server-runtime owner; explicit architecture decision required | Stage 1 G4 blocker |

### 25.1 Acceptance conditions

- **Shell (2):** inventory every root layout consumer including loading/error/not-found/template; define browser-safe identity DTO and logout success/failure/network/session-revoked outcomes; map anonymous/authenticated/session-failure/route visibility/keyboard/accessibility tests; browser code must not import server session, DB or cookie modules.
- **Migration authority (6):** preserve the current root Drizzle config, combined SQL migrations, snapshots and journal as one immutable G4 unit. Stage 5 must prove empty-database baseline and snapshot parity. Stage 6/7 must prove independent SSO/Calendar databases, migrator identities and ACLs before creating independent migration histories.
- **DB runtime/schema (4):** complete all 24 tables' query/column/transaction ownership maps; map enums to owning tables/domains; keep drizzle-zod persistence validators with their owning schemas; split clients/pools/schema only with Stage 6/7 physical DB ownership.
- **Logger (1):** do not duplicate or place it in either app, SDK or development config. The approved five-package target has no valid shared server-runtime owner. A separate explicit architecture decision is required before assigning ownership; no sixth package is authorized by this classification.

### 25.2 Status and authorization

All 13 manifest entries remain `REVIEW_REQUIRED`: this batch classifies when and how each is handled but does not claim acceptance. No workspace manifest, package skeleton, source move, database split, migration edit or runtime behavior change is authorized. G4 remains `IN_PROGRESS`.


## 26. Calendar public festival and settings Route Handler acceptance crosswalk (2026-12-27)

**Audited source baseline:** `c759e98e1dd25e8c23e98b28bbacaeeb64c63f73`. This is a bounded review of the three Calendar Route Handler files and the existing Calendar PostgreSQL integration suite. It records source-observed outcomes and the HTTP acceptance evidence still required; it does not claim that route tests exist or have passed.

| Route / method | Source-observed HTTP outcomes | HTTP acceptance still required |
|---|---|---|
| `GET /api/festivals` | Query schema rejection 422; anonymous 401; USER receives schema-validated visible-festival array; ADMIN receives paginated admin result; internal failure 500. Read services append operation audit events. | Query parsing; anonymous 401; USER/ADMIN response shape and visibility; DTO schema; read-only DB before/after; expected audit metadata; audit failure fail-closed. |
| `POST /api/festivals` | Invalid JSON 400; oversized body 413; invalid input 422; anonymous 401; created response 201; internal failure 500. | USER/ADMIN creation scope; response DTO; persisted row; mutation/audit atomicity; audit failure rollback. |
| `PATCH /api/festivals/[id]` | Invalid ID 400; invalid JSON 400; oversized body 413; invalid patch 422; anonymous 401; missing/not-owned 404; invalid date range 422; success 200; internal failure 500. | Owner success; cross-owner/missing target no mutation; date rejection; response schema; audit atomicity and rollback. |
| `DELETE /api/festivals/[id]` | Invalid ID 400; anonymous 401; missing/not-owned 404; success 200; internal failure 500. | Owner deletion and response schema; cross-owner protection; row before/after; audit atomicity and rollback. |
| `PATCH /api/settings` | Invalid JSON 400; oversized body 413; invalid settings 422; anonymous 401; success 200 with response schema and ISO `updatedAt`; internal failure 500. | Body/schema validation; authenticated upsert; partial-update preservation; response schema; DB before/after; audit atomicity and rollback. |

### 26.1 Existing evidence boundary

- `tests/calendar-data.integration.test.ts` verifies Calendar service/DB behavior including festival visibility, ownership, mutations, settings upsert, operation audit and audit-failure rollback.
- That suite calls domain/persistence functions directly; it does not invoke these Next.js Route Handlers. Its results must not be counted as HTTP route acceptance.
- No dedicated Calendar Route Handler HTTP integration suite was identified in the tracked `tests/` directory at this baseline.
- The five methods above are only the public festival/settings subset. Calendar admin routes and all SSO routes remain open in the 31-route acceptance crosswalk.

### 26.2 Required closeout evidence

For each method, a future HTTP test must invoke the actual handler through the supported Next.js HTTP test harness and assert:
1. HTTP status and response JSON shape/schema for success and representative failure branches.
2. Authentication behavior and, where relevant, role/ownership denial.
3. Database before/after state, including absence of mutation on rejected requests.
4. The expected audit event and actor/session/device metadata for protected operations.
5. Audit persistence failure semantics: protected successful mutations fail closed and leave no partial business write.
6. Request-body limit and malformed-input behavior for JSON mutation methods.

**Disposition:** source review complete for this five-method subset; HTTP acceptance remains NOT IMPLEMENTED. No runtime, test, schema, migration, workspace or CI workflow changed in this evidence pass.


## 27. Calendar Admin Route Handler acceptance crosswalk (2026-12-27)

**Audited source baseline:** `a95ded2c71817c92689e43be8f1fded657ec3dbc`. This section covers the six Calendar Admin Route Handler files and ten exported HTTP methods. It records source-observed behavior and the HTTP evidence still required; it does not claim these handlers have been exercised by tests.

| Route / method | Source-observed branches | HTTP acceptance still required |
|---|---|---|
| `GET /api/admin/china-festivals` | Anonymous/non-admin 403; duplicate query key 400; invalid query 422; success 200. | Role/session denial; duplicate-key and query validation; paginated response schema; DB read-only state; audit metadata and fail-closed behavior. |
| `POST /api/admin/china-festivals` | Anonymous 401; non-admin 403; malformed JSON 400; oversized body 413; invalid input 422; create 201; service-level admin denial 403; conflict/persistence error 409. | HTTP auth/input branches; response DTO; persisted row; duplicate conflict; audit event and rollback on audit failure. |
| `PATCH /api/admin/china-festivals/[id]` | 401/403; ID 422; malformed/oversized body 400/413; invalid patch 422; missing 404; update 200; service denial 403; other failure 500. | Both active-only and partial-record patch paths; both response schemas; DB before/after; audit atomicity. |
| `DELETE /api/admin/china-festivals/[id]` | 401/403; invalid ID 422; missing 404; delete 200; service denial 403; failure 500. | Role/ID rejection; successful deletion; missing-target no-op; audit metadata and rollback. |
| `POST /api/admin/holiday-rules/import` | 401/403; malformed JSON 400; 1 MiB limit 413; request/YAML validation 422; import 201; service denial 403; conflict/persistence failure 409. | Body limit; YAML/domain validation; 201 DTO and DB state; version conflict; audit atomicity and rollback. |
| `PATCH /api/admin/holiday-rules/[id]` | 401/403; malformed/oversized body 400/413; invalid body or ID 422; missing 404; update 200; service denial 403; failure 500. | Strict active-only body; response/DB transition; missing target; audit and rollback. |
| `DELETE /api/admin/holiday-rules/[id]` | 401/403; invalid ID 422; missing 404; delete 200; service denial 403; failure 500. | Role/ID rejection; deletion/no-op; audit metadata and rollback. |
| `POST /api/admin/annual-schedules/import` | 401/403; malformed JSON 400; 1 MiB limit 413; request/YAML validation 422; import 201; service denial 403; conflict/persistence failure 409. | Body limit; YAML/date/domain validation; response DTO and DB state; version conflict; audit atomicity and rollback. |
| `PATCH /api/admin/annual-schedules/[id]` | 401/403; malformed/oversized body 400/413; invalid body or ID 422; missing 404; update 200; service denial 403; failure 500. | Strict active-only body; response/DB transition; missing target; audit and rollback. |
| `DELETE /api/admin/annual-schedules/[id]` | 401/403; invalid ID 422; missing 404; delete 200; service denial 403; failure 500. | Role/ID rejection; deletion/no-op; audit metadata and rollback. |

### 27.1 Existing test evidence boundary

- `tests/calendar-data.integration.test.ts` directly calls Calendar persistence/domain functions. It covers admin-only service behavior, country boundaries, import and active-state operations, deletion outcomes, and audit behavior/rollback.
- `tests/holiday-import.test.ts` tests YAML parsing/validation; `tests/admin-api-schemas.test.ts` tests schema behavior.
- These suites do not invoke the six Admin Next.js Route Handler files. Service-layer permission and audit tests do not establish HTTP status, body parsing, response DTO, session-cookie or handler wiring coverage.
- The ten methods remain open in the 31-route acceptance programme; do not count their domain tests as HTTP acceptance.

### 27.2 Required HTTP closeout

Each method requires actual handler invocation and assertions for status/body/schema, anonymous/USER/ADMIN and invalid-session behavior, request parsing and size limits, database before/after state, audit event metadata, and rollback/no-partial-write semantics. Import endpoints additionally require version-conflict and YAML/domain-validation branches.

**Disposition:** source review complete for these ten methods; HTTP acceptance remains NOT IMPLEMENTED. No runtime, tests, schema, migrations, workspace or CI workflow changed.


## 28. SSO / account Route Handler acceptance crosswalk (2026-12-27)

**Audited source baseline:** `29731131f7661efe710e428e9ef13705a4fbffa1`. This pass covers the 22 SSO/account Route Handler files and 24 exported HTTP methods. The method inventory and direct service boundaries are cross-checked against the existing exhaustive 31-handler inventory in the asset manifest. Explicit status codes below are source literals only; implicit success responses and shared-helper outcomes may not appear in this column.

| Route | Exported methods | Explicit status literals | Direct service boundary | Existing HTTP evidence |
|---|---|---|---|---|
| `/api/account/avatar` | GET, POST, DELETE | `400`, `401`, `404`, `413`, `415`, `500` | account-profile-audit; session; rate-limit; bounded form/avatar parsing | NO_DEDICATED_ROUTE_HTTP_TEST_IDENTIFIED |
| `/api/account/devices/[deviceId]` | DELETE | `400`, `401`, `404`, `503` | session; rate-limit; auth-persistence | NO_DEDICATED_ROUTE_HTTP_TEST_IDENTIFIED |
| `/api/account/devices` | GET | `401` | session; rate-limit; account-devices | NO_DEDICATED_ROUTE_HTTP_TEST_IDENTIFIED |
| `/api/account/opaque-recovery-codes` | POST | `401`, `404`, `409`, `422`, `503` | session; rate-limit; opaque-recovery-code-store; opaque-login-state; opaque-server | OPT_IN_HTTP_SOURCE_ONLY_NOT_RUN_IN_CURRENT_SHARED_CI |
| `/api/account/password` | PATCH | `400`, `401`, `409`, `422`, `500` | session; rate-limit; password-change; auth schemas | OPT_IN_HTTP_SOURCE_ONLY_NOT_RUN_IN_CURRENT_SHARED_CI |
| `/api/account/profile` | PATCH | `401`, `404`, `422`, `500` | session; rate-limit; account-profile-audit; auth schemas | OPT_IN_HTTP_SOURCE_ONLY_NOT_RUN_IN_CURRENT_SHARED_CI |
| `/api/auth/device-enrollment/finish` | POST | `401`, `403`, `409`, `415`, `422`, `503` | session; rate-limit; device-enrollment | NO_DEDICATED_ROUTE_HTTP_TEST_IDENTIFIED |
| `/api/auth/device-enrollment/start` | POST | `401`, `403`, `503` | session; rate-limit; device-enrollment | NO_DEDICATED_ROUTE_HTTP_TEST_IDENTIFIED |
| `/api/auth/forgot-password` | POST | `422` | password-reset; password-reset-request-audit; email-control; rate-limit | OPT_IN_HTTP_SOURCE_ONLY_NOT_RUN_IN_CURRENT_SHARED_CI |
| `/api/auth/login` | POST | `401`, `422`, `500` | password verification; session; login-audit; rate-limit | OPT_IN_HTTP_SOURCE_ONLY_NOT_RUN_IN_CURRENT_SHARED_CI |
| `/api/auth/logout` | POST | No explicit status literal | session | NO_DEDICATED_ROUTE_HTTP_TEST_IDENTIFIED |
| `/api/auth/opaque/login/finish` | POST | `401`, `404`, `422` | opaque-login-state; opaque-server; opaque-login; session; login-audit; rate-limit | OPT_IN_HTTP_SOURCE_ONLY_NOT_RUN_IN_CURRENT_SHARED_CI;DISABLED_ROUTE_404_UNIT_TEST |
| `/api/auth/opaque/login/start` | POST | `404`, `409`, `422`, `503` | opaque-server; opaque-dummy-record; opaque-identifiers; opaque-login-state; login-audit; rate-limit | OPT_IN_HTTP_SOURCE_ONLY_NOT_RUN_IN_CURRENT_SHARED_CI;DISABLED_ROUTE_404_UNIT_TEST |
| `/api/auth/opaque/recovery/confirm-email` | POST | `400`, `404`, `503` | opaque-account-recovery-email; rate-limit | NO_DEDICATED_ROUTE_HTTP_TEST_IDENTIFIED |
| `/api/auth/opaque/recovery/registration/finish` | POST | `404`, `409`, `422`, `503` | opaque-account-recovery-completion; rate-limit | NO_DEDICATED_ROUTE_HTTP_TEST_IDENTIFIED |
| `/api/auth/opaque/recovery/registration/start` | POST | `404`, `409`, `422`, `503` | opaque-recovery-registration; opaque-server; opaque-identifiers; rate-limit | NO_DEDICATED_ROUTE_HTTP_TEST_IDENTIFIED |
| `/api/auth/opaque/recovery/start` | POST | `404`, `422` | opaque-account-recovery-email; password-reset-email-control; rate-limit | NO_DEDICATED_ROUTE_HTTP_TEST_IDENTIFIED |
| `/api/auth/opaque/recovery/verify-code` | POST | `400`, `404`, `503` | opaque-recovery-code-consumption; rate-limit | NO_DEDICATED_ROUTE_HTTP_TEST_IDENTIFIED |
| `/api/auth/opaque/registration/finish` | POST | `401`, `404`, `409`, `422`, `503` | opaque-registration; session; rate-limit | NO_DEDICATED_ROUTE_HTTP_TEST_IDENTIFIED |
| `/api/auth/opaque/registration/start` | POST | `401`, `404`, `409`, `422`, `503` | opaque-registration; opaque-server; session; rate-limit | NO_DEDICATED_ROUTE_HTTP_TEST_IDENTIFIED |
| `/api/auth/register` | POST | `200`, `422`, `500` | account-registration; password; auth schemas; rate-limit | OPT_IN_HTTP_SOURCE_ONLY_NOT_RUN_IN_CURRENT_SHARED_CI |
| `/api/auth/reset-password` | POST | `400`, `422`, `500` | password-reset-consumption; password; auth schemas; rate-limit | OPT_IN_HTTP_SOURCE_ONLY_NOT_RUN_IN_CURRENT_SHARED_CI |

### 28.1 Existing HTTP test evidence and limits

- `tests/opaque-login-http.integration.test.ts` contains one opt-in HTTP integration scenario. Its nine route paths are `POST /api/auth/opaque/login/start`, `POST /api/auth/opaque/login/finish`, `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `PATCH /api/account/password`, `POST /api/account/opaque-recovery-codes`, and `PATCH /api/account/profile`.
- The scenario is skipped unless `OPAQUE_HTTP_TEST_ENABLED=true`, `AUTH_PERSISTENCE_TEST_DATABASE_URL` is present, and the process can use the file-key provider (non-root). Current Shared CI does not set the opt-in flag, so none of these nine-path scenario assertions are current Shared CI execution evidence.
- `tests/opaque-login-routes.test.ts` is executed in ordinary CI but imports only OPAQUE login start/finish handlers with `OPAQUE_PROTOTYPE_ENABLED=false`; it asserts the feature-disabled 404 response and body for those two methods only.
- Service/DB integration suites, schema tests and parser tests do not invoke the Next.js Route Handler. They remain useful lower-layer evidence but cannot establish HTTP status/body/headers/cookie or handler-wiring acceptance.
- The PR test-layer mapping gate defers Draft PRs. PR #72 remaining Draft is not evidence that the route acceptance matrix or test-layer mapping has passed.

### 28.2 Required HTTP closeout

Each of the 24 methods requires actual Route Handler HTTP invocation and assertions for status/body/schema, authentication and role/ownership denial, expired/revoked sessions, request parsing and size limits where applicable, database before/after state, audit event metadata and fail-closed rollback. Session-issuing endpoints additionally require cookie attributes, token persistence and no-cookie/no-session assertions on failure. OPAQUE flows require single-use/replay, concurrency, credential-version invalidation and malformed protocol-message outcomes. Avatar/device/enrollment/recovery endpoints require their own upload/media, ownership, enrollment proof, email confirmation, code-consumption and replay contracts. Logout requires success, HTTP failure, network failure and revoked-session client outcomes.

**Disposition:** source review complete for the 22 SSO/account files and 24 methods; HTTP acceptance remains NOT IMPLEMENTED. The 9-path opt-in scenario is not enabled in current Shared CI; the 2-method disabled-feature test is narrow evidence only. No runtime, test behavior, schema, migration, workspace or CI workflow changed in this evidence pass.

## 29. Complete Drizzle schema-column inventory and partial service-field reference scan (2026-12-27)

**Audited source baseline:** `8eb377896aa95a41715fae08e4398c228259f0fa`. The seven registered schema modules declare **24 PostgreSQL tables and 225 columns**. The machine-readable manifest records every table's Drizzle property, physical column name, and builder in `reviewAudit.schemaColumnInventory`; schema source SHAs are retained per module. This covers 19 SSO-owned tables and 5 Calendar-owned tables; logical User references and audit references remain SSO-owned.

### 29.1 Field-level positive evidence

A bounded source-property scan covered core identity/session/device, device enrollment, account profile/avatar, OPAQUE login/registration/recovery, password reset, key rotation, rate limit, Calendar persistence/version, and Calendar audit modules. Positive property-reference observations are recorded per table in `reviewAudit.serviceFieldUsageAudit`, with inspected source file SHAs. This supplements §20–§21 operation maps; it does not replace them.

### 29.2 Important limits and disposition

- This pass establishes the complete declared schema-column inventory, not complete per-column read/write caller closure. A referenced column is positive evidence; absence from this bounded scan is not evidence that it is unused.
- Raw SQL, tagged SQL expressions, `SELECT *` / unprojected `select()`, spread values, computed access, scripts, and test assertions need explicit follow-up. Calendar persistence uses full-row `select()` in some paths, so its read-set is wider than the property-reference list.
- Existing `ssoStatementAudit` remains a first-pass operation map for 19 SSO tables; `calendarStatementAudit` remains a bounded Calendar statement map. Neither is promoted to exhaustive per-column CRUD closure by this inventory.
- Key rotation source confirms guarded serializable rotation-start persistence, not a complete rewrap/reconcile/retire executor. Do not infer those transitions from schema status values or columns.
- No unused-column, no-caller, or deletion decision is made. No runtime/schema/migration/test/CI behavior changes; no workspace or source movement.

**Next audit boundary:** enumerate raw SQL and whole-row projections by table, join the property scan to test assertions and route/service callers, then close remaining per-column read/write/filter/update/delete paths. Keep unproven edges explicitly open.


## 30. Raw SQL, tagged fragments and whole-row projection audit (2026-12-27)

**Audited source baseline:** `a1f9c0195148b2420ea6aea5b17900f2b97491cb`. A bounded follow-up reviewed the 20 service files used by §29's property scan and five database/maintenance scripts. Exact file SHAs, pattern observations, limitations and next steps are recorded in manifest `reviewAudit.rawSqlWholeRowAudit`.

### 30.1 SQL and lock evidence

- SSO persistence paths use tagged SQL / `execute()` for row locks and conditional state transitions. The reviewed `auth-persistence.ts` locks User, UserCredential, AuthDevice, AuthSession and RecoveryChallenge rows, then claims a RecoveryChallenge through a conditional CTE `UPDATE`.
- OPAQUE recovery/registration/login-state and device-enrollment services use tagged SQL for PostgreSQL `clock_timestamp()`, expiry predicates, row locks and single-use claims. `opaque-recovery-registration.ts` has explicit SQL reads/locks across User, UserCredential, OpaqueAccountRecovery and OpaqueRecoveryRegistrationChallenge.
- `password-reset.ts` uses a conditional SQL `UPDATE` of `User.passwordResetRequestedAt`; Calendar version persistence uses `pg_advisory_xact_lock` and tagged SQL overlap predicates.
- No literal `SELECT *` was found in the bounded 25-file set. This is not a repository-wide absence claim.

### 30.2 Whole-row read and returning sets

- Calendar persistence has unprojected `select()` reads for CalendarSettings, StatutoryRuleSet, AnnualHolidaySchedule, CustomFestival and ChinaFestival paths. Each such read includes every declared column in the selected table, regardless of which properties a caller later consumes.
- Calendar insert/update paths include unprojected `returning()`; returned rows therefore contribute a full-row readback set in addition to the write set.
- `scripts/register-auth-key-metadata.ts` reads all OpaqueServerKeyVersion rows with `select()` under `FOR UPDATE`, making this a maintenance-path whole-row read. The reviewed seed-admin and system-data scripts use explicit returning/select projections.
- The bounded scan did not establish generic object-spread updates or computed property access. Their absence must not be inferred without AST-level and full-repository review.

### 30.3 Disposition and remaining closure

This is partial SQL/projection evidence, not exhaustive SQL AST analysis, per-column CRUD closure, or an unused-column decision. The remaining work is to scan all tracked `lib`, `app/api`, `scripts` and `tests` sources; trace whole-row results to callers and test assertions; and map each raw statement to table, selected/filtered/locked/updated columns, transaction owner and route/service caller. No runtime, schema, migration, test behavior, workspace or CI workflow changed in this evidence pass.


## 31. Recovery completion cross-table SQL and route-entrypoint follow-up (2026-12-27)

**Audited source baseline:** `67749df9f24e96f0255eb8285d7e605d43b2763b`. This targeted follow-up records the cross-table SQL transaction in `opaque-account-recovery-completion.ts`, its integration-test postconditions, and selected route-entrypoint persistence observations. Exact source SHAs and the bounded findings are stored in manifest `reviewAudit.routeAndRecoveryRawSqlFollowup`.

### 31.1 Recovery completion SQL transaction

- `completeOpaqueAccountRecovery` executes explicit tagged SQL over the challenge, User, UserCredential, PasswordResetToken, OpaqueAccountRecovery, OpaqueRecoveryRegistrationChallenge, OpaqueAccountRecoveryToken, OpaqueRecoveryCode, AuthDevice, AuthSession, DeviceEnrollmentChallenge, SecureChannel, RecoveryChallenge, OpaqueLoginState and OpaqueRegistrationChallenge records.
- It locks ownership and authorization state in a deterministic order, replaces the OPAQUE credential and increments credentialVersion, completes the recovery, consumes pending challenges/states, revokes prior recovery artifacts, password-reset tokens, sessions, devices, channels and enrollment/legacy challenges, and inserts the success audit event in the same transaction.
- Its SQL `RETURNING` clauses are narrow (principally `id` / `userId`) and should not be confused with Calendar's unprojected full-row `returning()` calls.

### 31.2 Existing integration evidence

The dedicated PostgreSQL integration suite checks credential replacement/version, recovery completion, revocation/consumption across authorization artifacts, audit metadata, exactly-one success under concurrent submissions, deterministic device-before-session lock order, cross-owner logical-reference rejection, dangling/missing logical-parent fail-closed behavior, and expired/stale/unsupported-key rejection. Primary success/failure cases use rollback transactions. Some test postcondition queries use whole-row `select()`, so their test read sets include all declared columns of those tables even where assertions inspect only selected fields. This is not evidence that the production service itself performs those whole-row reads.

### 31.3 Route persistence observations and remaining joins

- `POST /api/auth/reset-password` selects only token `id` and `userId`, applies a PostgreSQL `clock_timestamp()` expiry predicate, hashes the new password before calling `consumePasswordResetToken`, then delegates the state transition. The pre-transaction lookup must be joined to the service's transactional lock/conditional-consume logic and concurrency tests.
- Direct Drizzle projections are also present at selected login, OPAQUE login start/finish, OPAQUE recovery start, registration and Calendar festival route entrypoints. Most route handlers delegate persistence to service modules; direct-entrypoint scans do not establish complete transitive reachability.
- The recovery suite's strong service/DB assertions do not replace per-route HTTP status/body/cookie acceptance. The 31 Route Handler / 39 method acceptance matrix remains open.

**Disposition:** targeted cross-table SQL evidence is added; no complete 24-table raw-SQL map, per-column CRUD closure, route HTTP acceptance, or unused-column conclusion is claimed. No runtime, schema, migration, test behavior, workspace or CI workflow changed.


## 32. Password-reset token prelookup, transactional consumption and HTTP evidence (2026-12-27)

**Audited source baseline:** `6c1cbc0d36818c0454ae42c1d8deb8b3f0346825`. This follow-up joins `POST /api/auth/reset-password`, `consumePasswordResetToken`, the shared session-revocation helper, password-change serialization, and the existing PostgreSQL / opt-in HTTP tests. Exact source SHAs and bounded findings are recorded in manifest `reviewAudit.passwordResetTransactionAndRouteFollowup`.

### 32.1 Pre-transaction lookup and TOCTOU boundary

- The Route Handler validates a 64-character hexadecimal token and password schema, hashes the submitted token with SHA-256, then performs a narrow candidate lookup of `PasswordResetToken.id` and `userId` with `expiresAt > clock_timestamp()`. Password hashing occurs after this lookup and before the consumption transaction; no row lock is held during the expensive password hash.
- The candidate lookup is not treated as authorization to mutate state. The service revalidates the candidate inside its transaction using token ID, owner ID, token digest and a fresh PostgreSQL `clock_timestamp()` expiry predicate.
- The service first locks the owning `User` row, then locks `UserCredential`, then conditionally deletes the exact `PasswordResetToken` by ID + user ID + digest + unexpired predicate and requires exactly one `RETURNING id`. Missing/deleted/expired/replaced/replayed candidates return `INVALID` before password mutation.
- The shared User-row lock serializes this transition with password-change and reset-token reservation paths. Two simultaneous consumers of the same token are tested at the service layer: one returns `APPLIED`, the other `INVALID`. Thus the pre-transaction candidate read does not itself create a second-use path; correctness rests on the transactional recheck and conditional consume.

### 32.2 Atomic successful transition and rollback evidence

On `APPLIED`, one transaction:
1. updates `User.passwordHash`;
2. inserts a `LEGACY_SCRYPT` `UserCredential` at version 1 if absent, or increments the existing credential version;
3. revokes sessions and dependent authorization state through `revokeUserAuthSessions(tx)` (sessions, pending device-enrollment challenges, active secure channels and pending recovery challenges);
4. deletes every remaining password-reset token for the user; and
5. inserts `PASSWORD_RESET_COMPLETED / SUCCESS` with credential version, revoked-session count and optional operation key metadata.

The helper reacquires the same User lock before enumerating/locking sessions and dependent authorization artifacts. Database failure in the transition propagates and rolls back the transaction. Existing integration coverage verifies single-use concurrency, owner-binding, password/credential version mutation, session/channel/challenge revocation, token cleanup, and injected session-revocation failure restoring the old password, credential version, live session/channel/challenge and original token. Existing password-change source also uses User → UserCredential ordering, invalidates reset tokens, revokes authorization state and writes its success audit in the same transaction.

### 32.3 Unsupported credential scheme and remaining audit/HTTP gaps

- For an OPAQUE credential, the service consumes the presented legacy reset token and deletes the account's other legacy reset tokens, returns `UNSUPPORTED_SCHEME`, and does not change the retained legacy password hash, OPAQUE credential/version or current session. The integration suite verifies these database outcomes.
- Dedicated audit evidence exists in tests/password-credential-audit.integration.test.ts: it asserts PASSWORD_RESET_COMPLETED / SUCCESS and the allowlisted credentialVersion/sessionsRevoked metadata, and injects an audit INSERT failure to prove the password, credential version, Session, token and audit effects roll back. The separate auth-persistence.integration.test.ts suite does not itself assert the audit row, but the repository does have this dedicated service/DB coverage.
- The audit operation catalog marks /api/auth/reset-password as auditRequired=true, lists PASSWORD_RESET_COMPLETED, records operation-key persistence, and keeps outcomeCoverageStatus=pending. The dedicated service audit test does not supply the Route Handler operation key; the opt-in HTTP scenario does not correlate the HTTP call with the persisted operation key/audit row. Invalid, expired, replayed and OPAQUE-unsupported outcomes therefore remain open in the operation outcome matrix. Whether those branches require a distinct failure event must be resolved against the existing audit contract; this review does not assume that every anonymous invalid-token probe should create an account-attributed event.
- The opt-in HTTP scenario includes a real legacy reset success (HTTP 200, credential version 1) and an OPAQUE-account reset rejection (HTTP 400, reset token consumed, legacy password unchanged), as well as oversized-body HTTP 413. It is skipped unless `OPAQUE_HTTP_TEST_ENABLED=true`, a dedicated test database is configured, and the file-key provider can run as non-root; the current Shared CI does not enable this scenario.
- No dedicated HTTP evidence was found for expired/replayed/invalid reset tokens, concurrent requests racing after the candidate lookup, success audit response-to-database correlation, or failure-path audit policy. Service-level concurrency and rollback tests do not replace these Route Handler assertions.

**Disposition:** the prelookup/transaction TOCTOU boundary is closed at the service/database level by owner-scoped transactional revalidation, User serialization lock, conditional single-row deletion and concurrency tests. Route-level replay/concurrency and audit assertion coverage remain OPEN. This is a bounded source/test review, not a complete per-column CRUD map or full HTTP acceptance. No runtime, schema, migration, test behavior, workspace or CI workflow changed.

## 33. OPAQUE recovery completion table-level raw SQL statement map (2026-12-27)

Audited source baseline: 6c1cbc0d36818c0454ae42c1d8deb8b3f0346825; production service SHA 11142292b9d800aea021b7254ed35178d99c8289. This expands §31 into 31 ordered SQL statements touching 15 tables, plus one PostgreSQL clock read. The machine-readable per-table map is stored in reviewAudit.recoveryCompletionSqlStatementMap.

| Table | Read / predicate / lock evidence | Write / delete evidence | Returned columns |
| --- | --- | --- | --- |
| OpaqueRecoveryRegistrationChallenge | Candidate userId/recoveryId by id without lock; later credentialVersion and expiry expression by id/userId/recoveryId/consumedAt IS NULL FOR UPDATE; bulk lock user-owned IDs in ID order | Set consumedAt for unconsumed user-owned rows | candidate/challenge projections only; no write RETURNING |
| User | Read id by id FOR UPDATE; first serialization lock after candidate read | None | id |
| UserCredential | Read authScheme, credentialVersion and null-state expressions for opaqueRecord/opaqueKeyId by userId FOR UPDATE | Replace opaqueRecord/opaqueKeyId; increment credentialVersion under scheme/version/non-null guards | userId |
| PasswordResetToken | Lock token IDs by userId ordered by ID | Delete all legacy reset tokens for user | id on lock SELECT; no DELETE RETURNING |
| OpaqueAccountRecovery | Read status, credentialVersion, factor-verification presence and expiry expression by id/userId FOR UPDATE; joined owner lookup for recovery-token locking | Complete selected recovery; revoke other active/pending recovery rows | selected recovery id |
| OpaqueAccountRecoveryToken | Lock token IDs joined through OpaqueAccountRecovery for owner, ordered by token ID, FOR UPDATE OF token | Set consumedAt for unconsumed tokens belonging to owner recoveries | id on lock SELECT; no write RETURNING |
| OpaqueRecoveryCode | Lock code IDs for user ordered by ID | Set revokedAt for unrevoked codes | id on lock SELECT |
| AuthDevice | Lock device IDs for user ordered by ID | Set status=REVOKED and revokedAt for ACTIVE devices | id |
| AuthSession | Lock session IDs for user ordered by ID | Set revokedAt for unrevoked sessions | id |
| DeviceEnrollmentChallenge | Lock pending challenge IDs for user ordered by ID | Set status=REVOKED for pending challenges | id |
| SecureChannel | Lock channel IDs for user ordered by ID | Set status=REVOKED and revokedAt for unrevoked channels | id |
| RecoveryChallenge | Lock challenge IDs for user ordered by ID | Set status=REVOKED for pending challenges | id |
| OpaqueLoginState | Lock state IDs for user ordered by ID | Set consumedAt for unconsumed states | id on lock SELECT |
| OpaqueRegistrationChallenge | Lock challenge IDs for user ordered by ID | Set consumedAt for unconsumed challenges | id on lock SELECT |
| AuthAuditEvent | No read | Insert id/userId/eventType/result/metadata with OPAQUE_ACCOUNT_RECOVERY_COMPLETED / SUCCESS | no RETURNING |

### 33.1 Transaction ordering and test linkage

- The initial challenge candidate read is not treated as a lock or authorization decision. The transaction then locks User → UserCredential → PasswordResetToken → OpaqueAccountRecovery → the exact recovery-registration challenge, followed by recovery tokens/codes and dependent device/session/enrollment/channel/recovery/login/registration rows in deterministic ID order.
- The PostgreSQL clock is read once after locks; state transitions use that captured timestamp. The credential update and recovery completion both have conditional predicates and assert exactly one returned row; a lost race throws and rolls back the complete transaction.
- The integration suite covers successful replacement/version increment, recovery completion, revocation/consumption of dependent state, audit metadata, exactly-one concurrent success and one success audit, device-before-session lock ordering, cross-owner references, dangling/missing logical parents, expiry/stale-version rejection and failure rollback.
- Several test postcondition queries use unprojected Drizzle select(); these test read sets include every declared column of the selected table. They are test-side reads and do not enlarge the production SQL projection map above.

Disposition: this is a statement-to-table/column/lock/write map for this one recovery-completion service, not the full 24-table repository-wide SQL/CRUD closure. No schema, migration, runtime or test behavior changed.
## 34. Repository-wide query-pattern scan and additional whole-row production reads (2026-12-27)

Audited source baseline: 07d80baf11514464bda434998d278d842fa633a3. A line-pattern scan enumerated 205 TypeScript/JavaScript source files across lib (72), app/api Route Handlers (31), scripts (44) and tests (58). A targeted Server Component follow-up also inspected the Calendar year page. Machine-readable counts, matched source SHAs and dispositions are stored in reviewAudit.repositoryQueryPatternScan.

### 34.1 Scan results

- The lib scan found Drizzle tagged SQL / execute usage in authentication, OPAQUE, session, rate-limit, Calendar persistence and Calendar-version services. SQL template expressions in the seven schema modules are primarily schema CHECK/DDL expressions, not runtime query calls.
- Production whole-row reads already identified in §30 remain in calendar-drizzle.ts and calendar-version-drizzle.ts. The expanded scan additionally found lib/holiday-data.ts selecting every column from StatutoryRuleSet and AnnualHolidaySchedule; getHolidayDataForYear then filters and parses those complete rows.
- The Calendar Server Component app/calendar/[year]/page.tsx selects full ChinaFestival rows for active CN records, then maps only key, name, dateRule and dateRuleSchemaVersion into the CalendarStudio props. The database read set is still every declared ChinaFestival column.
- scripts/register-auth-key-metadata.ts retains its whole-row OpaqueServerKeyVersion lock/read. The app/api scan found no unprojected select() or returning() in the 31 Route Handler files; reset-password has the already reviewed tagged PostgreSQL clock expiry predicate. Direct route-entrypoint queries elsewhere use explicit projections.
- The tests scan found whole-row reads and tagged SQL in 26 test/helper files. These are test-side read sets and must not be attributed to production services.
- No literal SELECT * pattern matched in the scanned source lines. This is not proof that no dynamically assembled or split SQL can produce that query.

### 34.2 Remaining closure

- Add caller-consumed-field mapping for holiday-data.ts and the Calendar year page ChinaFestival projection; preserve the distinction between full database read sets and the subset serialized to the browser.
- Continue mapping production whole-row select()/returning() sites to table declarations, caller consumption, response DTOs and test assertions before any column-impact or unused-column decision.
- This scan is line-pattern evidence, not a TypeScript AST dependency analysis or SQL parser. It does not prove absence of computed property access, object spreads, SQL assembled across lines/helpers, reflective calls, or dynamic identifiers; nor does it close transaction/helper reachability or per-column CRUD.

Disposition: the expanded scan improves repository-wide source coverage and identifies two additional Calendar production read paths (StatutoryRuleSet / AnnualHolidaySchedule and ChinaFestival). No runtime, schema, migration, test behavior, workspace or CI workflow changed.
## 35. Calendar whole-row read caller-field closure (2026-12-27)

Audited source baseline: 75eb644233e5d8289baeeef264e4b102fd0d119c. This follows §34's two newly discovered Calendar production read sites through schema declarations, helper parsing and Server Component DTO construction. It records full database read sets separately from fields consumed by this specific caller; no field is declared globally unused.

| Read site / table | All declared columns read | Query predicates / ordering | Fields consumed by this caller | Caller-local fields not otherwise consumed |
| --- | --- | --- | --- | --- |
| lib/holiday-data.ts — StatutoryRuleSet | id, country, schemaVersion, version, title, legalBasis, effectiveFrom, effectiveTo, rules, sourceYaml, isActive, importedById, createdAt | country=CN; order by effectiveFrom, createdAt; then filter isActive and effectiveFrom/effectiveTo against requested year | country, schemaVersion, version, title, legalBasis, effectiveFrom, effectiveTo, rules, isActive, createdAt | id, sourceYaml, importedById |
| lib/holiday-data.ts — AnnualHolidaySchedule | id, country, schemaVersion, year, version, title, notice, holidayPeriods, makeupWorkdays, sourceYaml, isActive, importedById, createdAt | country=CN; order by createdAt; then choose isActive row matching year | country, schemaVersion, year, version, title, notice, holidayPeriods, makeupWorkdays, isActive, createdAt | id, sourceYaml, importedById |
| app/calendar/[year]/page.tsx — ChinaFestival | id, country, key, name, dateRule, description, isActive, sortOrder, createdAt, updatedAt, dateRuleSchemaVersion | country=CN and isActive=true; order by sortOrder, name | country, isActive, sortOrder, key, name, dateRule, dateRuleSchemaVersion | id, description, createdAt, updatedAt |

### 35.1 Consumer and serialization boundary

- StatutoryRuleSet rows are passed to parseStatutoryRuleSetDocument, which consumes country/schemaVersion/version/title/legalBasis/rules; the caller separately uses isActive/effectiveFrom/effectiveTo for filtering and effectiveFrom/effectiveTo/createdAt for selection/order. The resulting StatutoryRuleSetData DTO exposes version/title/effective date/document number/rules, not the raw source YAML or importer identity.
- AnnualHolidaySchedule rows are validated from schemaVersion/country/year/version/title/notice/holidayPeriods/makeupWorkdays. The page-facing ChinaHolidaySchedule contains year/version/publishedAt/documentNo/sourceUrl/holidayPeriods/makeupWorkdays; sourceYaml and importedById are not forwarded.
- ChinaFestival rows are transformed into the CalendarStudio initialChinaFestivals prop using key/name and the parsed dateRule derived from dateRule + dateRuleSchemaVersion. id/description/timestamps are not serialized to that prop; country/isActive/sortOrder are used only by query filtering/order.
- The columns described as caller-local non-consumption are not declared unused. Other services, admin history, mutation, audit, maintenance or future callers may legitimately consume them.

**Disposition:** caller-field closure is now recorded for these three specific full-row read sites and their direct DTO/parser paths. The full table read remains the actual database read set until a separately reviewed projection change is implemented and tested. No runtime, schema, migration, test behavior, workspace or CI workflow changed.
### 35.2 Additional admin and mutation callers

The initial three-row map is not the complete set of callers. Follow-up tracing found the following additional paths:

| Read/write site | Table and full-row behavior | Caller-consumed fields / result boundary |
| --- | --- | --- |
| app/admin/holidays/page.tsx → listAdminHolidayHistoryWithAudit → toAdminStatutoryRuleHistory | StatutoryRuleSet full-row SELECT | Consumes id/title/version/createdAt/isActive/country/schemaVersion/effectiveFrom/legalBasis/rules/sourceYaml; effectiveTo and importedById are not consumed by this history DTO. sourceYaml is intentionally included in admin details. |
| app/admin/holidays/page.tsx → listAdminHolidayHistoryWithAudit → toAdminAnnualScheduleHistory | AnnualHolidaySchedule full-row SELECT | Consumes id/title/version/createdAt/isActive/country/schemaVersion/year/notice/holidayPeriods/makeupWorkdays/sourceYaml; importedById is not consumed by this history DTO. sourceYaml is intentionally included in admin details. |
| app/api/admin/china-festivals GET/POST/PATCH → list/create/patch ChinaFestival services | ChinaFestival full-row SELECT or RETURNING | toResponse spreads the complete row and parses dateRule; all 11 declared fields are represented in the admin response (timestamps are serialized). This is not an unnecessary read under the current response contract. |
| importStatutoryRules | StatutoryRuleSet full-row SELECT of active prior versions | The loop consumes only id/effectiveFrom/effectiveTo to close/deactivate overlapping versions; country/isActive are SQL predicates. Other columns are not consumed by this mutation path. |
| setAnnualScheduleActive | AnnualHolidaySchedule full-row candidate/current SELECT and full-row UPDATE RETURNING | Candidate/current use year for version-key serialization and same-year deactivation; returned row uses id/year for audit and id/isActive for the Route Handler response. Other columns are not consumed by this mutation path. |
| setStatutoryRuleActive | StatutoryRuleSet full-row candidate/current SELECT and full-row UPDATE RETURNING | Candidate SELECT is used for existence only; current row uses effectiveFrom/effectiveTo for overlap calculation; returned row uses id/isActive for audit and Route Handler response. Other columns are not consumed by this mutation path. |

### 35.3 Projection disposition

- Admin history DTOs intentionally expose sourceYaml and most business fields; their complete-row behavior is broader than the public Calendar page but reflects a different administrative consumer.
- ChinaFestival admin GET/POST/PATCH currently serialize the complete row through the strict response schema. Narrowing those projections would require an explicit response-contract review, not an automatic optimization.
- The version mutation paths have the clearest caller-local projection opportunities: prior StatutoryRuleSet rows need id/effectiveFrom/effectiveTo; AnnualHolidaySchedule candidate/current rows need year; StatutoryRuleSet candidate/current rows need existence plus effectiveFrom/effectiveTo; their UPDATE RETURNING rows need only the fields consumed by audit/Route Handler. This is evidence for a future reviewed projection change, not authorization to change it during G4.
- These are caller-local observations only. No field is classified globally unused, and no SQL projection was changed.
## 36. Direct table-reference scan across production, scripts, routes and tests (2026-12-27)

Audited source baseline: 20af115439377fa5514d720d3a03e354b7ac91e2. A literal identifier scan was run across the same 72 lib, 31 app/api, 44 scripts and 58 tests source files, plus 13 non-API app pages. It supplements §34's query-pattern scan and §35's caller-field audit; it does not replace import/call-graph or AST analysis.

### 36.1 Direct-reference findings

- In lib, table identifiers occur in calendar-drizzle.ts and calendar-version-drizzle.ts (production persistence), holiday-data.ts (Calendar year reads), calendar.ts (domain/type mapping), db/schema/calendar.ts and db/schema/validators.ts (schema/validator definitions), and the ChinaFestival/admin schema validators. No additional lib persistence module was found by this literal identifier scan.
- In scripts, seed-china-festivals.ts is the only direct table-name match; it is a Calendar reference-data seed/write path. The previously recorded register-auth-key-metadata.ts whole-row OpaqueServerKeyVersion read is unrelated to these three Calendar tables.
- In app/api, the two ChinaFestival Route Handler files reference the response/input schemas and delegate persistence to calendar-drizzle.ts. The holiday-rules and annual-schedules handlers delegate to calendar-version-drizzle.ts. No other direct table-name matches were found in the 31 Route Handler files.
- In non-API app pages, app/calendar/[year]/page.tsx is the only direct table-name match. The admin holidays page imports the history service and row-to-DTO transformers rather than the table declarations directly.
- In tests, direct identifier references are limited to admin-api-schemas.test.ts, calendar-data.integration.test.ts and tests/helpers/delete-user-fixtures.ts. The Calendar integration suite covers service/database behavior; it is not HTTP Route Handler acceptance.

### 36.2 Consolidated ownership and caller map

| Table | Production read/write owners found | Route / page / test consumers |
| --- | --- | --- |
| StatutoryRuleSet | calendar-drizzle.ts history read; calendar-version-drizzle.ts import/activate mutation; holiday-data.ts year read | admin holidays Server Component/history DTO; holiday-rules import/patch/delete routes; Calendar year Server Component; calendar-data integration and generic delete-user fixture |
| AnnualHolidaySchedule | calendar-drizzle.ts history read; calendar-version-drizzle.ts import/activate mutation; holiday-data.ts year read | admin holidays Server Component/history DTO; annual-schedules import/patch/delete routes; Calendar year Server Component; calendar-data integration and generic delete-user fixture |
| ChinaFestival | calendar-drizzle.ts list/create/patch/activate/delete; seed-china-festivals.ts reference-data seed | ChinaFestival admin GET/POST/PATCH/DELETE routes and response schema; Calendar year Server Component; admin API schema and Calendar data integration tests |

**Disposition:** within the enumerated literal source scope, no additional production persistence owner was found beyond the existing Calendar services, Calendar year reader and seed script. This does not prove there are no indirect aliases, generated queries, dynamic imports or SQL assembled without these literal identifiers. All 31 Route Handler HTTP acceptance gaps remain governed by §§26–28; direct service/test references do not close them.

## 37. Root shell consumer, identity DTO and logout contract evidence (2026-12-27)

**Audited source baseline:** `89fa40cbb2c19b78f8fba55645b359567110f6d5`. This pass closes the root-layout file inventory for the current tree and sharpens the shell contract findings; it does not authorize source movement or runtime changes.

### 37.1 Root layout consumers

- The recursive Git tree contains 46 `app/**` blobs and exactly one layout file: `app/layout.tsx`. No nested `layout`, `loading`, `error`, `not-found` or `template` files were present in this audited tree.
- The root layout wraps the 12 page entrypoints: account, three admin pages, Calendar year/festivals, forgot-password, login, opaque-recovery confirmation, root page, register and reset-password. Therefore SiteHeader is a universal shell dependency, not a Calendar-only page component.
- The Server Component calls `getCurrentUser()` and passes `AuthUser | null` to the client component. Session resolution must remain server-side; the browser component must not import session, cookie or DB implementation.

### 37.2 Identity DTO and browser responsibilities

- `authUserSchema` declares `id`, `email`, `nickname`, `hasAvatar` and `role`; SiteHeader consumes `nickname`, `hasAvatar` and `role`. Email is not rendered by the header.
- SiteHeader combines Calendar route navigation/year derivation with SSO login/register/account menu, avatar retrieval and logout. It is coupled to Next Link/usePathname and React document pointer/keyboard listeners; it cannot be moved wholesale into a framework-neutral SDK.
- The existing brand subtitle is the English text `PRINTABLE CALENDAR`. This conflicts with the previously recorded Calendar UI requirement to avoid English subtitles and must be handled as a Calendar UI acceptance item, not promoted to a global architecture rule.
- The current DTO schema is in a root `lib` module. Its eventual cross-app contract location and browser-safe exports remain unresolved; no package ownership is inferred from current importability.

### 37.3 Logout result semantics

- The POST handler awaits `destroyAuthSession("calendar.auth.logout.post")` and returns JSON `{ success: true }` only after it resolves; a thrown failure propagates as an HTTP failure.
- The client awaits `fetch` but does not inspect `response.ok`, the JSON body or a typed result. It redirects to `/login` after any resolved HTTP response, including a non-2xx response. A rejected network request has no explicit user-visible failure state.
- `tests/login-logout-audit.integration.test.ts` verifies session revocation, same-session LOGOUT audit, idempotent second revoke and audit-write rollback. It invokes persistence functions, not the Route Handler or browser redirect. `tests/auth-session-version.integration.test.ts` is likewise service/database evidence, not shell UI acceptance.
- Required follow-up: define a browser-safe typed logout result/error contract; distinguish successful revocation from HTTP/network failure; test the actual handler and client behavior, including audit failure. Do not claim logout UI acceptance from the existing DB tests.

**Disposition:** root layout consumer inventory is complete for the audited tree; shell contract remains PARTIAL_BLOCKED. The two shell assets remain `REVIEW_REQUIRED`. No runtime, test behavior, schema, migration, workspace or CI workflow changed.


## 38. SSO persistence statement and caller follow-up (2026-12-27)

**Audited source baseline:** `d0c75d819d5e829c87009dfd7f80d94f2fd63a24`. The eight source blobs below were fetched from that exact branch HEAD. This is a targeted continuation of the 24-table / 225-column inventory and prior service-field scan; it does not close repository-wide SQL/CRUD, transaction reachability, or route acceptance.

### 38.1 Source and ownership observations

| Source | Confirmed behavior / persistence boundary | Remaining evidence needed |
| --- | --- | --- |
| `lib/security/account-devices.ts` | Device list uses an explicit field projection; the list operation and its `DEVICES_LISTED` audit write share a transaction. Device revoke path writes audit with the mutation. | Join each route's response/authentication branches to DB before/after assertions, including missing/already-revoked device and audit failure. |
| `lib/security/account-profile-audit.ts` | Nickname update uses explicit `RETURNING` fields and inserts `PROFILE_UPDATED` audit in the same transaction; avatar read/write/delete paths use explicit data/result boundaries. | Join profile/avatar HTTP response schemas, binary limits, failure handling and audit rollback to route-level tests. |
| `lib/security/opaque-account-recovery-email.ts` | Recovery/token operations use explicit User/Credential/Recovery/Token persistence, row locking and conditional state transitions; audit writes are part of the reviewed persistence flow. | Map every state transition to its owning route, expiry/replay/concurrency branches and persisted audit assertions. |
| `lib/security/opaque-login-state.ts` | Login-state payload is encrypted before persistence; DEK wrap/unwrap through the key provider occurs outside the DB transaction; state persistence/consumption and related DB audit remain transactional. | Trace every provider implementation, key-unavailable/decrypt failure cleanup and caller-visible HTTP outcomes; this review does not prove all provider paths. |
| `lib/security/password-reset.ts` | Reset reservation combines a conditional PostgreSQL cooldown update with token persistence; token digests, not raw reset tokens, enter persistence. | Join reservation/replay/cooldown branches to route outcomes, email-control decisions and DB assertions. |
| `lib/security/password-reset-email-control.ts` | Email budget, probe lease, failure counter and circuit state are coordinated through PostgreSQL state transitions. | Complete branch-by-branch tests for budget exhausted, open circuit, probe lease contention, success, failure and stale generation. |
| `lib/auth-rate-limit.ts` | Rate-limit bucket increments/resets use an atomic PostgreSQL UPSERT; expired-row cleanup is best-effort maintenance behavior. | Verify concurrent boundary behavior and document/ test cleanup failure semantics without turning cleanup into an authorization bypass. |
| `lib/security/auth-key-rotation.ts` | Rotation initiation serializes competing starts and validates key-version state under database locks; a partial unique index provides a concurrent-writer guard. | Do not infer a complete rewrap/reconcile/retire executor from start-state creation; trace the full lifecycle, provider calls, failure recovery and tests separately. |

### 38.2 Source identity

- `lib/security/account-devices.ts` — blob `71647ea92fd22bd3a27ab559a977019f40b67955`.
- `lib/security/account-profile-audit.ts` — blob `c94b45b3fa70e26eef2b63200f31234c95d6aeee`.
- `lib/security/opaque-account-recovery-email.ts` — blob `c25c1d7fed58aee4f1a8e9e98b73ca457cb26c4f`.
- `lib/security/opaque-login-state.ts` — blob `0d376d540ccae92f1a653ebd1eef8b1c7d457c60`.
- `lib/security/password-reset.ts` — blob `58165b320f13d3f93741ed1e907c9e15efc98c74`.
- `lib/security/password-reset-email-control.ts` — blob `ad8e432998d37417ac141b37043cfa4e8cac0967`.
- `lib/auth-rate-limit.ts` — blob `411c1fb03fe15f3fd687ae57919124d8f662b9f7`.
- `lib/security/auth-key-rotation.ts` — blob `1a9347ed8a95a2857cc4efe405cac558f4e11549`.

### 38.3 Disposition and limits

- These observations are positive source evidence for the named functions only. They are not a complete per-table/per-column CRUD map, a whole-program call graph, or proof that every error/concurrency branch has an integration test.
- Explicit projections and transaction-local audit writes are recorded as observed; no global unused-column conclusion is drawn.
- Key-provider work, email delivery and other external operations must remain outside DB transaction callbacks; the targeted review does not replace the still-open transitive transaction/helper audit.
- The 31 Route Handler HTTP acceptance crosswalk remains open. Existing service/database tests are not counted as HTTP status/body/cookie/client-result acceptance.
- The 13 `REVIEW_REQUIRED` assets and logger owner blocker remain unchanged. No workspace manifest, source move, runtime, schema, migration, test behavior or CI workflow changed.


## 39. SSO route-caller, test-layer and key-lifecycle crosswalk (2026-12-27)

**Audited baseline:** `fa1ec35ba9586d5e58b48994f91076cd6f9f3aed`, whose Push CI Run `52114529993` and PR Shared CI Run `52114535851` both completed successfully. The route/test source blobs below were read from that exact commit.

### 39.1 Route caller to persistence/test evidence

| Route entry | Persistence/call boundary observed | Existing test evidence | G4 disposition |
| --- | --- | --- | --- |
| `GET /api/account/devices` | Auth session → IP/user rate limits → `listAuthDevicesWithAudit`; returns no-store bounded DTO. | `account-devices-audit.integration.test.ts` verifies service projection, current-device marker, zero-result audit and fail-closed audit append using a DB transaction. | Service/DB evidence only; no real Route Handler HTTP status/header/body test identified in this targeted crosswalk. |
| `DELETE /api/account/devices/[deviceId]` | Auth session → IP/user rate limits → UUID validation → `revokeAuthDevice`; 404 if absent/already revoked; current-session revoke additionally destroys current session; catches persistence failures as 503. | Device/session persistence tests exist in the broader auth-persistence suite; the named account-devices audit suite covers list, not this handler's HTTP branch mapping. | Need HTTP assertions for 401/400/404/200/503, cross-user ownership, current-session cookie/session behavior and audit rollback. |
| `PATCH /api/account/profile` | Auth session/rate limit → bounded JSON → `profilePatchSchema` → audited profile update; 404 missing account, 500 persistence failure. | `account-profile-audit.integration.test.ts` verifies update, audit, missing-user and audit-failure rollback at service/DB layer. | Need handler-level 401/413/400/422/404/500 and response DTO assertions. |
| `GET/POST/DELETE /api/account/avatar` | Auth session; POST/DELETE rate limit; bounded multipart, MIME signature and 2 MiB payload validation; audited DB read/write/delete; no-store image response. | Same profile/avatar integration suite verifies persistence, bounded audit metadata, read-found/read-missing and rollback on mutation audit failure. | Need HTTP coverage for authentication, multipart limits, malformed form, unsupported MIME, binary headers/body, 404 and 500 paths. |
| `POST /api/auth/opaque/recovery/start` | Feature gate → IP/email rate limits → bounded JSON/email schema → generic public response; Next `after()` performs account lookup, email budget reservation, recovery persistence and SMTP outside request transaction. | `opaque-account-recovery-email.integration.test.ts` verifies digest-only token persistence, pending state, audit rollback, supersession, expiry/stale credential and concurrency. `password-reset-email-control.integration.test.ts` verifies global budget and SMTP breaker behavior. | Service/DB tests do not exercise the deferred Next handler, public response, feature gate, SMTP failure or actual email scheduling. Add handler-level tests with injected dependencies or a controlled HTTP harness. |
| `POST /api/auth/opaque/recovery/confirm-email` | Feature gate → IP rate limit → strict 64-hex token schema → single-use persistence transition; bounded diagnostic metadata on DB failure. | Recovery email integration suite verifies single-use, expiry, stale credential and concurrent single winner. | Need HTTP status/body/cache headers and failure-safe diagnostic assertions. |
| `POST /api/auth/opaque/recovery/verify-code` | Feature gate → IP rate limit → strict recoveryId/code schema → transaction-scoped rate limit → recovery-code consume service; fixed public rejection and 503 failure. | Separate recovery-code consumption integration coverage exists in the suite inventory, but this route's response/status and rate-limit branches remain distinct acceptance requirements. | Need real HTTP assertions for malformed input, rate limiting, invalid/expired/replayed code, success and audit/DB outcome. |
| `POST /api/auth/forgot-password` | IP/email limits → bounded JSON/email schema → account lookup → token digest reservation → email budget; SMTP outside DB transactions; audit result persisted; public response intentionally generic. | `password-reset-request-audit.integration.test.ts` is service/DB evidence; email-control integration suite covers budget/breaker behavior. | Need actual HTTP/after() execution tests for enumeration-safe response, unsupported/unknown account, token cleanup, SMTP failure and audit result. |
| `POST /api/auth/reset-password` | IP limit → bounded JSON/password schema → token digest lookup → password hash outside transaction → `consumePasswordResetToken` transactional consumption/session revocation. | Password-reset consumption and auth persistence suites provide service/DB evidence; no dedicated named HTTP test was identified in this targeted crosswalk. | Need HTTP assertions for malformed/expired/replayed/unsupported scheme, success, session revoke, audit and DB rollback. |

### 39.2 Provider, rate-limit and rotation test boundaries

- `tests/opaque-login-state.integration.test.ts` verifies encrypted, identity-bound, short-lived, single-consumption state with the file key provider; it is a service/DB integration test, not a route test.
- `tests/file-key-provider.test.ts` verifies authenticated DEK wrap/unwrap, context binding, tamper rejection, inventory and a simulated old/new KEK read/write compatibility scenario. The simulated rotation rewrites a test file directly; it does not coordinate PostgreSQL metadata, application process restart, reference discovery, rewrap jobs or retirement approval.
- `tests/atomic-key-file.test.ts` verifies digest CAS, 0600 replacement, symlink rejection, same-snapshot writer exclusion and directory-fsync uncertainty lock retention. This is a safe file primitive, not a lifecycle executor.
- `tests/key-registry-audit.test.ts` verifies read-only file/DB inventory consistency findings; it does not mutate lifecycle state.
- `tests/password-reset-email-control.integration.test.ts` verifies concurrent global budget, breaker open/half-open single probe, stale-generation result rejection and PostgreSQL-unavailable fail-closed behavior.
- The repository recursive tree at the audited HEAD contains no dedicated `auth-key-rotation` lifecycle integration test and no dedicated `auth-rate-limit` test file. This inventory statement is limited to named test assets; it does not claim no incidental assertions elsewhere.
- `docs/security/kek-rotation-runbook.md` explicitly states that rotation state-transition service, global lock, preflight, prepare/switch/reconcile commands, persistent envelope-reference scan, online rewrap and retirement approval/command are not implemented. Do not execute production key rotation or manually remove old KEKs.

### 39.3 Required acceptance additions and limits

1. Build a shared Route Handler HTTP test harness with injectable DB/session/rate-limit/mail dependencies; do not substitute service-only tests for HTTP assertions.
2. Cover the listed status/body/header/cookie outcomes and verify database before/after, audit persistence and rollback for every mutation route.
3. Add dedicated PostgreSQL concurrency/expiry/cleanup tests for `auth-rate-limit`; cleanup failure must remain non-authorizing and fail-safe.
4. Design KEK rotation as a separate governed lifecycle implementation, following the existing runbook; do not infer completion from provider/atomic-file primitives or registry audit.
5. Continue remaining 31-route crosswalk, 24-table/225-column statement mapping and transitive transaction/helper review. The opt-in multi-route HTTP suite remains separate from the current always-on Shared CI coverage unless CI explicitly enables and provisions its prerequisites.

No runtime, schema, migration, test behavior, workspace or CI workflow changed in this audit. No route is marked HTTP-accepted by virtue of its service integration test.


## 40. Authentication rate-limit implementation and test crosswalk (2026-12-27)

**Audited baseline:** `eae0f007e1d28dc6ee5ade6b5cec01799c84aa3d`. Source identities: `lib/auth-rate-limit.ts` blob `411c1fb03fe15f3fd687ae57919124d8f662b9f7`; `tests/client-ip.test.ts` blob `461fff96849605184f8eeac9f11978d3da279bce`; `tests/opaque-login-http.integration.test.ts` blob `21683ab1e9990c2202717060f3568cd183386344`.

### 40.1 Observed implementation

- Bucket identity is SHA-256 over normalized `scope:identifier` (trimmed and lowercased); the raw identifier/IP is not persisted in the rate-limit key.
- Client IP is accepted only through the explicitly configured trusted proxy header. With no trusted-header configuration, malformed/list-valued/untrusted values resolve to the shared `unknown` bucket. The existing `tests/client-ip.test.ts` covers absent trust configuration, explicit `x-real-ip`, IPv6, malformed values and list-valued header rejection; therefore the gap is not “no client-IP tests”.
- Each bucket mutation uses one PostgreSQL `INSERT ... ON CONFLICT DO UPDATE` to increment or reset its window atomically. The window uses PostgreSQL `NOW()`; `Retry-After` is calculated using application `Date.now()`. This is a clock-source difference to exercise under clock skew and boundary tests, not a confirmed defect.
- `enforceAuthRateLimit` consumes buckets sequentially. If an earlier bucket is allowed and a later bucket rejects, the earlier bucket's increment remains consumed; this partial-consumption behavior must be explicit in tests and accepted semantics.
- A 429 response includes `Retry-After` and `Cache-Control: no-store`.
- Best-effort cleanup is scheduled asynchronously after every 100 consumed buckets only when the supplied database object is exactly `applicationDb`; it removes rows whose `updatedAt` is older than 48 hours and swallows cleanup errors. Cleanup is maintenance, not an authorization decision, and its failure must never turn a rejected request into an allowed one.
- The repository has no dedicated named `tests/auth-rate-limit.integration.test.ts` at this baseline. Existing client-IP helper tests and password-reset email-control tests are separate evidence and must not be represented as rate-limit bucket tests.

### 40.2 Required PostgreSQL acceptance

1. Same-key concurrent consumption across independent connections: no lost increments, exactly the configured number of allowed requests, and deterministic over-limit outcomes.
2. Expired-window reset and boundary behavior using PostgreSQL time; exercise the application/database clock difference affecting `Retry-After`.
3. Key normalization and SHA-256 persistence privacy; verify raw IP/identifier values do not appear in stored bucket keys.
4. Multi-bucket partial consumption: prove and document that earlier bucket increments remain when a later bucket rejects.
5. 429 status, body, `Retry-After` and `Cache-Control: no-store` assertions.
6. Cleanup threshold, age predicate, successful deletion and swallowed cleanup failure; verify cleanup failure has no authorization effect.
7. Keep cross-connection concurrency tests on committed fixtures with deterministic cleanup; a rollback-only per-test transaction cannot isolate writes made by other connections.

### 40.3 Limits

This is a source/test crosswalk, not proof of concurrency correctness or branch closure. No rate-limit runtime behavior or tests were changed in this audit. The dedicated rate-limit PostgreSQL test suite remains OPEN.

## 39.4 Exact opt-in HTTP suite scope and current CI execution

The source at the audited baseline lists exactly these nine paths in `tests/opaque-login-http.integration.test.ts`:

- `/api/auth/opaque/login/start`
- `/api/auth/opaque/login/finish`
- `/api/auth/login`
- `/api/auth/register`
- `/api/auth/forgot-password`
- `/api/auth/reset-password`
- `/api/account/password`
- `/api/account/opaque-recovery-codes`
- `/api/account/profile`

The suite is guarded by `OPAQUE_HTTP_TEST_ENABLED === "true"`, a configured `AUTH_PERSISTENCE_TEST_DATABASE_URL`, and a non-root file-key-provider environment. The audited `.github/workflows/ci-checks.yml` does not set `OPAQUE_HTTP_TEST_ENABLED`; the PR workflow delegates to that shared workflow. Therefore the successful Shared CI run does **not** mean this opt-in scenario ran. The normal feature-disabled route suite still supplies only the two OPAQUE login start/finish 404 assertions. The nine-path suite does not cover OPAQUE email recovery start/confirm/verify-code, account devices or avatar.

For the exact current HEAD `eae0f007e1d28dc6ee5ade6b5cec01799c84aa3d`, Push CI Run `52115151385` and PR Shared CI Run `52115157073` both completed successfully; PR Shared Job `161146944430` completed all listed steps successfully, including typecheck, Drizzle baseline/deploy/archive/database policy checks, unit and PostgreSQL integration tests, and production build. This CI result is a quality-gate result, not evidence that the opt-in HTTP scenario executed or that all 31 Route Handler methods passed HTTP acceptance.

No runtime, schema, migration, test behavior, workspace or CI workflow changed. Stage 1 G4 remains IN_PROGRESS; the 31-route HTTP acceptance, transaction/helper transitive graph, complete table/column map, 13 REVIEW_REQUIRED asset dispositions and logger owner remain open.


## 41. Calendar admin Route Handler → service → test evidence crosswalk (2026-12-27)

**Audited baseline:** `4b1240ef195d3e0dd37a53ef3710e4b9489755d7`; this is a source/test evidence review only. Source blob identities:

| Source | Blob SHA |
| --- | --- |
| `app/api/admin/china-festivals/route.ts` | `4d7a003cbdfad418e72639cb7a1ae07f148144cb` |
| `app/api/admin/china-festivals/[id]/route.ts` | `bab7d76a462db8bc3848e89ee0d6972a4bb8dab5` |
| `app/api/admin/holiday-rules/[id]/route.ts` | `9bff5ab90181c423b50aa48a73a13782585ef8d4` |
| `app/api/admin/holiday-rules/import/route.ts` | `5a53a5b97d5252852a889034e742550f5d9726cc` |
| `app/api/admin/annual-schedules/[id]/route.ts` | `89420449d1445451d535bb28f0f8091cf0c5d2b0` |
| `app/api/admin/annual-schedules/import/route.ts` | `cce03abdffe19f7c82220b38800f6e530f645d1e` |
| `lib/calendar-drizzle.ts` | `830343ad1ac9ce10d98217be22e6b1d34062e71e` |
| `lib/calendar-version-drizzle.ts` | `b911aa90709714b6f1adf989951d9f1333cd3b6c` |
| `tests/calendar-data.integration.test.ts` | `3650948ead3cdc8be11d67d7d1b4a2771afc4fb7` |
| `tests/admin-api-schemas.test.ts` | `5253fe9b0714031ed7ff4d5c38285a9cd728e683` |
| `tests/holiday-import.test.ts` | `2fb684818cd3592752fc5606b1b5de29892a3207` |

### 41.1 Ten HTTP methods and their actual service/test boundary

| Route method | Handler → service call | Existing evidence | HTTP acceptance still required |
| --- | --- | --- | --- |
| `GET /api/admin/china-festivals` | Session/admin gate → duplicate query-key check → `chinaFestivalAdminQuerySchema` → `listChinaFestivalsAdminWithAudit` | `calendar-data.integration.test.ts`: admin list role recheck, bounded audit metadata, empty-result audit and read-audit failure; `admin-api-schemas.test.ts`: pagination/search schema. | Invoke the real handler for anonymous/USER/ADMIN, duplicate keys, 422 query, pagination/DTO, audit actor metadata and fail-closed audit failure. Note the handler currently maps absent/non-admin context to 403 for GET, unlike POST's 401/403 distinction. |
| `POST /api/admin/china-festivals` | Session then role gate → bounded JSON → `chinaFestivalInputSchema` → `createChinaFestival` | Service tests cover CN creation, admin recheck, country boundary and transaction/audit behavior. | 401/403/400/413/422/201/409, response schema, persisted row and audit atomicity through the actual handler. |
| `PATCH /api/admin/china-festivals/[id]` | Session/admin gate → UUID → bounded JSON → active-only patch or partial data patch → `setChinaFestivalActive` / `patchChinaFestival` | Service tests cover CN-only update, activation and audit metadata. | Both patch branches, 401/403/422/400/413/404/200/500, response DTOs, DB before/after and handler-level audit rollback. |
| `DELETE /api/admin/china-festivals/[id]` | Session/admin gate → UUID → `deleteChinaFestival` | Service test covers deletion, country boundary and transaction/audit behavior. | 401/403/422/404/200/500, row removal/no-op and audit rollback through HTTP. |
| `POST /api/admin/holiday-rules/import` | Session/admin gate → 1 MiB bounded JSON → `yamlImportRequestSchema` → YAML parser → `importStatutoryRules` | Parser unit tests cover malformed/duplicate/unknown fields and rule/date constraints; PostgreSQL suite covers concurrent imports, admin recheck, version mutation and audit transaction behavior. | 401/403/400/413/422/201/409, exact response schema, persisted version timeline, no partial write and audit metadata/rollback through HTTP. |
| `PATCH /api/admin/holiday-rules/[id]` | Session/admin gate → bounded JSON → strict `adminActivePatchSchema` → UUID → `setStatutoryRuleActive` | PostgreSQL tests cover concurrent activation, admin recheck, foreign-country rejection, not-found failure audit and actor metadata. | 401/403/400/413/422/404/200/500, strict body, response and DB/audit outcome through HTTP. |
| `DELETE /api/admin/holiday-rules/[id]` | Session/admin gate → UUID → `deleteStatutoryRuleSet` | PostgreSQL tests cover foreign-country rejection, not-found failure audit, role recheck and same-transaction audit facts. | 401/403/422/404/200/500, deletion/no-op, audit metadata and rollback through HTTP. |
| `POST /api/admin/annual-schedules/import` | Session/admin gate → 1 MiB bounded JSON → request schema → YAML parser → `importAnnualSchedule` | Parser unit tests cover malformed/duplicate/unknown fields and date/overlap constraints; PostgreSQL suite covers concurrent imports, admin recheck and audit transaction behavior. | 401/403/400/413/422/201/409, response schema, persisted schedule, active-version invariant, no partial write and audit rollback through HTTP. |
| `PATCH /api/admin/annual-schedules/[id]` | Session/admin gate → bounded JSON → strict active patch → UUID → `setAnnualScheduleActive` | PostgreSQL tests cover concurrent activation, admin recheck, foreign-country rejection, not-found failure audit and actor metadata. | 401/403/400/413/422/404/200/500, active transition and DB/audit outcome through HTTP. |
| `DELETE /api/admin/annual-schedules/[id]` | Session/admin gate → UUID → `deleteAnnualSchedule` | PostgreSQL tests cover foreign-country rejection, not-found failure audit, role recheck and same-transaction audit facts. | 401/403/422/404/200/500, row deletion/no-op, audit metadata and rollback through HTTP. |

### 41.2 What the current tests prove—and do not prove

- The tracked test tree has no dedicated Admin Route Handler HTTP test file and no direct invocation of these six handler modules. The existing `tests/calendar-data.integration.test.ts` calls persistence/domain functions directly; it verifies important database behavior but cannot prove HTTP authentication, status mapping, request parsing, route params, response body/headers or handler catch branches.
- `tests/admin-api-schemas.test.ts` validates admin UUID, strict active patch and China Festival list query schemas only. `tests/holiday-import.test.ts` validates YAML parsing only. Neither invokes a route.
- The PostgreSQL suite includes 26 named Calendar integration scenarios at this baseline. It covers concurrent annual/statutory imports and activations; admin role rechecks; foreign-country scope; not-found failure audit; same-transaction audit facts; empty-result read audit; and audit-failure rollback cases. This is meaningful service/DB evidence, not ten-method HTTP acceptance.
- Admin GET China Festivals currently returns 403 whenever its helper has no admin context, including anonymous requests; the POST and other admin handlers distinguish no session (401) from non-admin (403). Preserve this observed contract in the route tests unless a separately governed behavior change is approved; do not silently normalize statuses as part of a test-only task.
- Import handlers use a 1 MiB body limit; other JSON mutations use the shared default bounded reader. Imports parse YAML before invoking transactional persistence; external network calls are not present in these handlers' shown import path.
- The domain services recheck ADMIN inside locked transactions. Version mutations use advisory transaction locks and append success/rejection audit facts; rejected outcomes may be recorded in a separate follow-up audit transaction after the main transaction. Tests verify not-found rejection facts and fail-closed rejection-audit failure.
- Existing same-transaction audit tests cover a set of Calendar/admin mutations, but the suite does not inject audit append failure independently through every one of the ten HTTP methods. Handler-level fail-closed behavior remains unproven.

### 41.3 G4 disposition

The six Calendar admin route files / ten HTTP methods now have a source → service → named-test crosswalk. Their HTTP acceptance remains OPEN; no route is marked accepted. The 31-route/39-method overall matrix remains open. No runtime, schema, migration, test behavior, workspace or CI workflow changed in this review.


## 42. Calendar user Route Handler → service → test evidence crosswalk (2026-12-27)

**Audited baseline:** `72c876a9471ad213fb80e0259b919da999e3a1c2`; PR Shared CI Run `52128064316` / Job `161188154188` completed successfully at this exact SHA. This is a source/service/test evidence review only. Source blob identities:

| Source | Blob SHA |
| --- | --- |
| `app/api/festivals/route.ts` | `ccd0f9007c912627ea7f83f731c399a5fc052447` |
| `app/api/festivals/[id]/route.ts` | `299047864c08d15c87a2b1821aeddd649d351994` |
| `app/api/settings/route.ts` | `81c702d80b652d6dd32e91ff9e9681654683ae32` |
| `lib/calendar-drizzle.ts` | `830343ad1ac9ce10d98217be22e6b1d34062e71e` |
| `tests/calendar-data.integration.test.ts` | `3650948ead3cdc8be11d67d7d1b4a2771afc4fb7` |

### 42.1 Five HTTP methods and service/test boundary

| Route method | Handler → service | Existing named evidence | HTTP acceptance still required |
| --- | --- | --- | --- |
| `GET /api/festivals` | Query schema → auth; ADMIN: `listPublicCustomFestivalsAdminWithAudit`; USER: `listVisibleCustomFestivals` | Public festival visibility after creator loses ADMIN; admin list role recheck/audit. | Actual handler: invalid query 422, anonymous 401, USER/ADMIN visibility and DTO shape, admin pagination, read-only DB before/after, audit metadata and fail-closed audit failure. |
| `POST /api/festivals` | Bounded JSON → schema → auth → `createCustomFestival` | Ownership enforced in mutation transaction; scope derived from locked current role; audit rollback. | Actual handler: 413/400/422/401/201/500; response schema; persisted row; audit atomicity and injected failure rollback. |
| `PATCH /api/festivals/[id]` | UUID → bounded JSON → patch schema → auth → `patchCustomFestival` | Ownership/scope transaction tests and audit rollback. | Actual handler: invalid UUID 400, body 413/400, schema 422, anonymous 401, missing/not-owned 404, invalid date 422, success 200; DB before/after and audit rollback. |
| `DELETE /api/festivals/[id]` | UUID → auth → `deleteCustomFestival` | Ownership/deletion and same-transaction audit scenarios. | Actual handler: invalid UUID 400, anonymous 401, missing/not-owned 404, success 200; ensure another owner's row is unchanged and audit failure fails closed. |
| `PATCH /api/settings` | Bounded JSON → `calendarSettingsSchema` → auth → `upsertCalendarSettings` | Settings defaults/upsert, missing logical user reference, audit and selected rollback scenarios. | Actual handler: 413/400/422/401/200/500; response DTO including ISO `updatedAt`; partial-update preservation; DB/audit atomicity and injected failure rollback. |

### 42.2 Existing test evidence and limits

- `tests/calendar-data.integration.test.ts` contains 26 named Calendar PostgreSQL scenarios. Relevant evidence includes: public custom festival visibility after creator role changes; admin list role recheck/audit; settings read audit without rewriting settings; custom festival ownership and role-derived scope; missing logical user reference rejection; settings bootstrap/default and year-change preservation; same-transaction audit facts; sensitive-read fail-closed behavior; mutation rollback when audit append fails.
- These are service/DB assertions. The tracked tests do not directly invoke the three Route Handler modules; they therefore do not prove HTTP status/body/headers/cookies, request parsing order, route authentication mapping or handler catch branches.
- GET validates its query before auth. POST reads bounded JSON before auth. PATCH validates UUID before body/auth. DELETE validates UUID before auth. PATCH settings validates bounded JSON/schema before auth. Preserve these observed ordering/status contracts in route tests unless a separately governed behavior change is approved.
- The five methods remain HTTP-unaccepted. No runtime, schema, migration, test behavior, workspace or CI workflow changed in this review.

### 42.3 G4 disposition

The three Calendar user Route Handler files / five methods now have a source → service → named-test crosswalk. Their HTTP acceptance remains OPEN. Combined with §41, this covers 15 Calendar methods at source/service/test-crosswalk level, not HTTP acceptance. SSO route HTTP acceptance, the overall 31-route matrix, complete table/column access map, transitive transaction/helper graph, 13 REVIEW_REQUIRED dispositions and logger runtime owner remain open.


## 43. SSO account, device, authentication and recovery Route Handler evidence crosswalk (2026-12-27)

**Audited baseline:** `b875cf0ab748f5cd5ce57e805bbac8d2228e46bf`; PR Shared CI Run `52128885452` / Job `161190787115` succeeded (79/79 steps). The review covers 18 SSO Route Handler methods across account credentials/devices, device enrollment, legacy authentication, OPAQUE registration/recovery and password recovery. Source blob SHAs are recorded in `reviewAudit.ssoRouteAcceptanceAudit.sourceBlobs`.

### 43.1 Handler → service → test evidence

| Route method | Service / external boundary | Existing named service/DB evidence | HTTP acceptance |
| --- | --- | --- | --- |
| `POST /api/account/opaque-recovery-codes` | `replaceOpaqueRecoveryCodeSet`, one-time OPAQUE login-state consume and proof verification | Recovery-code persistence/consumption integration coverage | OPEN: feature gate, auth/rate limit, proof replay, credential state, response secrets/cache headers, audit rollback. |
| `PATCH /api/account/password` | `changeLegacyPassword`, session destruction/recreation | Password-change and auth-session-version integration coverage | OPEN: actual handler 401/400/409/422, session cookie rotation, DB/audit atomicity. |
| `GET /api/account/devices` | `listAuthDevicesWithAudit` | `account-devices-audit.integration.test.ts` | OPEN: actual 401/200, no-store headers, DTO and audit failure. |
| `DELETE /api/account/devices/[deviceId]` | `revokeAuthDevice`, conditional current-session destruction | Auth persistence and account-device integration coverage | OPEN: UUID/auth/rate-limit mapping, 404/200, cookie clearing, audit rollback. |
| `POST /api/auth/device-enrollment/start` | `issueDeviceEnrollmentChallenge`, validated Origin | Device-enrollment service/DB integration coverage | OPEN: auth/origin/rate-limit/409/503, challenge DTO and no-store headers. |
| `POST /api/auth/device-enrollment/finish` | `completeDeviceEnrollment`, Origin and signature proof | Device-enrollment service/DB integration coverage | OPEN: content type/body/proof/status mapping, device row, audit and replay behavior. |
| `POST /api/auth/login` | password verify, login failure audit, session creation | Login/logout audit and auth-session-version service/DB evidence | OPEN: rate limit, malformed input, invalid credentials/audit, success DTO/cookie and failure paths. |
| `POST /api/auth/register` | password KDF and `createRegisteredAccountWithAudit` | Account-registration service/DB integration coverage | OPEN: bounded body, duplicate-account generic response, account/settings/audit creation and race behavior. |
| `POST /api/auth/logout` | `destroyAuthSession` | `login-logout-audit.integration.test.ts` | OPEN: actual handler/cookie behavior and client result handling; service tests do not prove HTTP. |
| `POST /api/auth/opaque/registration/start` | `startOpaqueRegistrationChallenge`, password verification and OPAQUE server | OPAQUE registration service/DB integration coverage | OPEN: prototype gate, auth/rate-limit, password, challenge response and error mapping. |
| `POST /api/auth/opaque/registration/finish` | `finishOpaqueRegistrationChallenge` | OPAQUE registration service/DB integration coverage | OPEN: challenge/credential race, status, persisted record, audit and buffer lifecycle. |
| `POST /api/auth/opaque/recovery/registration/start` | `startOpaqueRecoveryRegistration`, OPAQUE server response | OPAQUE recovery-registration service/DB integration coverage | OPEN: recovery transaction state, rate limits, response and 409/503 mapping. |
| `POST /api/auth/opaque/recovery/registration/finish` | `completeOpaqueAccountRecovery` | OPAQUE account-recovery completion service/DB coverage | OPEN: challenge state, credential replacement, prior-session revocation, audit and no-session behavior. |
| `POST /api/auth/opaque/recovery/start` | recovery persistence, email budget, deferred `after()` and SMTP | `opaque-account-recovery-email.integration.test.ts`, `password-reset-email-control.integration.test.ts` | OPEN: real handler/deferred work, generic response, email scheduling/delivery outcome and audit. |
| `POST /api/auth/opaque/recovery/confirm-email` | `confirmOpaqueAccountRecoveryEmail` | `opaque-account-recovery-email.integration.test.ts` | OPEN: malformed/expired/replayed token status, no-store headers and handler error mapping. |
| `POST /api/auth/opaque/recovery/verify-code` | `consumeOpaqueRecoveryCodeForTransaction` | OPAQUE recovery-code consumption integration coverage | OPEN: malformed/rate-limited/invalid/expired/replayed/success HTTP branches and audit. |
| `POST /api/auth/forgot-password` | token reservation, email budget, SMTP and request audit | `password-reset-request-audit.integration.test.ts`, `password-reset-email-control.integration.test.ts` | OPEN: generic response across account states, token/DB/audit outcome and SMTP boundary. |
| `POST /api/auth/reset-password` | `consumePasswordResetToken`, session revocation | Password-reset consumption and auth-session-version integration coverage | OPEN: invalid/expired/replayed token, unsupported scheme, credential/session update and audit rollback. |

### 43.2 Cross-cutting findings and limitations

- The 18 handlers have been read at source level and mapped to service functions and identifiable service/DB test suites. No dedicated suite directly invoking all these Route Handler modules was identified in this review.
- Existing service/DB tests are valuable but do not establish route status/body/header/cookie behavior, request validation order, auth/rate-limit mapping, Next.js `after()` execution, SMTP delivery outcome or browser behavior.
- Logout remains a concrete shell contract gap: the route returns `{success:true}` only after session destruction, but the client does not inspect `response.ok`/body and does not provide an explicit network-failure state.
- The OPAQUE recovery registration finish path replaces credentials and revokes prior authorization state; HTTP acceptance must verify it does not create a new session and that old sessions are rejected.
- This crosswalk complements §39's focused account/recovery test-layer review. Overlapping routes are not counted twice as accepted coverage. No HTTP acceptance is claimed for any of the 18 methods.
- No runtime, schema, migration, test behavior, workspace or CI workflow changed in this documentation-only review.

### 43.3 G4 disposition

SSO account/device/authentication/recovery source → service → test mapping is recorded for 18 methods. All remain HTTP_ACCEPTANCE_OPEN. Combined Calendar and SSO source crosswalks do not close the overall 31 Route Handler inventory; remaining work includes actual HTTP harness coverage, full table/column CRUD and transaction/helper closure, rate-limit concurrency/cleanup, KEK lifecycle, 13 REVIEW_REQUIRED dispositions and logger runtime ownership.

## 44. SSO auth-persistence statement, column, transaction and test crosswalk (2026-12-28)

**Audited baseline:** `945d27be5e08dad06ec4617d79af8f6b2c5874b2`. Source blobs: `lib/security/auth-persistence.ts` `17ba2e6b0cb064f8a77ad8eed224719b8f578148`; `tests/auth-persistence.integration.test.ts` `1679b1ed51b4c3149ead0f156610daba5ac3ffa6`; schema sources `lib/db/schema/auth-core.ts` `623fc5dc58202c87c7dc18468c0a7765c3bee4ce` and `lib/db/schema/auth-security.ts` `2459624d3769b4dbf888100ac9012f14cf8169f2`.

### 44.1 Scope and table/column operations

This is a targeted map of four functions in one SSO persistence service: **38 operation sites** (including PostgreSQL clock reads and the conditional LOGOUT audit insert) across eight tables. It is not whole-repository CRUD closure.

| Function | Table | Read / predicate / lock columns | Written columns |
|---|---|---|---|
| `completeRecoveryWithChallenge` | `User` | `id` (row lock) | — |
|  | `UserCredential` | `userId` predicate; `credentialVersion` read/lock | — |
|  | `AuthDevice` | `id,userId` predicate; `id,status,revokedAt` read/lock | — |
|  | `AuthSession` | `id,userId,deviceId,deviceOwnerId,revokedAt` predicates; `id,credentialVersion` read/lock; `expiresAt` rechecked | — |
|  | `RecoveryChallenge` | `id,userId,sessionId,deviceId,nonceHash,purpose,status,expiresAt` predicates; `id` read/lock | `status,consumedAt` |
| `revokeAuthDevice` | `AuthDevice` | `id,userId` predicate; `id,status,revokedAt` read/lock | `status,revokedAt` |
|  | `AuthSession` | `deviceId,revokedAt` predicate; `id` read/lock; dependent sessions ordered by `id` | `revokedAt` |
|  | `DeviceEnrollmentChallenge` | `sessionId,status` predicate; `id` read/lock and ordered | `status` |
|  | `SecureChannel` | `deviceId,status,revokedAt` predicate; `id` read/lock and ordered | `status,revokedAt` |
|  | `RecoveryChallenge` | `deviceId,status` predicate; `id` read/lock and ordered | `status` |
|  | `AuthAuditEvent` | — | `id,userId,sessionId,deviceId,eventType,result,metadata` |
| `revokeUserAuthSessions` | `User` | `id` read/lock | — |
|  | `AuthSession` | `userId` predicate; `id` read/lock and ordered | `revokedAt` |
|  | `DeviceEnrollmentChallenge` | `userId,status` predicate; `id` read/lock and ordered | `status` |
|  | `SecureChannel` | `userId,status,revokedAt` predicate; `id` read/lock and ordered | `status,revokedAt` |
|  | `RecoveryChallenge` | `userId,status` predicate; `id` read/lock and ordered | `status` |
| `revokeAuthSession` | `AuthSession` | `tokenHash` predicate; `id,userId,revokedAt` read/lock | `revokedAt` |
|  | `DeviceEnrollmentChallenge` | `sessionId,status` predicate; `id` read/lock and ordered | `status` |
|  | `SecureChannel` | `sessionId,status,revokedAt` predicate; `id` read/lock and ordered | `status,revokedAt` |
|  | `RecoveryChallenge` | `sessionId,status` predicate; `id` read/lock and ordered | `status` |
|  | `AuthAuditEvent` | — | Conditional `LOGOUT` insert: `id,userId,sessionId,eventType,result,metadata` |

The production query projections and RETURNING clauses are narrow. Full-row `select()` calls in the integration suite are postcondition reads and are not production read projections.

### 44.2 Transaction and lock-order evidence

- Recovery completion: `User → UserCredential → AuthDevice → AuthSession → RecoveryChallenge`; after the lock checks, a guarded UPDATE claims exactly one still-pending, unexpired challenge using PostgreSQL `clock_timestamp()` and rechecks the bound, live session in an `EXISTS` predicate.
- Device revocation: `AuthDevice → AuthSession → DeviceEnrollmentChallenge → SecureChannel → RecoveryChallenge`; dependent rows are ordered by primary key before mutation. One PostgreSQL timestamp is reused for the revocation.
- User-wide revocation: `User → AuthSession → DeviceEnrollmentChallenge → SecureChannel → RecoveryChallenge`; User is the serialization point shared with session creation and credential mutation.
- Single-session revocation: `AuthSession → DeviceEnrollmentChallenge → SecureChannel → RecoveryChallenge`; session lock serializes logout with recovery completion.
- No external HTTP/SMTP, filesystem or key-provider work appears inside the reviewed callbacks. The generic recovery completion callback is only used by the reviewed integration tests; the reviewed production route inventory has no production caller. `revokeUserAuthSessions` receives a caller-owned transaction, so audit behavior remains the responsibility of the enclosing credential mutation.

### 44.3 Named PostgreSQL test crosswalk

| Persistence function | Existing named test evidence |
|---|---|
| `completeRecoveryWithChallenge` | Concurrent single consumption; challenge/session expiry while waiting on locks; callback failure rollback; stale credential version; mismatched session/device; device revocation racing recovery completion. |
| `revokeAuthDevice` | Revokes sessions despite incomplete legacy owner metadata; clears cross-owner dangling references without granting recovery; audit append failure rolls back every state change. |
| `revokeUserAuthSessions` | Revokes pending/dangling user-owned artifacts; serializes against concurrent session creation. |
| `revokeAuthSession` | Single-session logout revokes only artifacts bound to that session. |

The named tests assert database postconditions and selected concurrency/rollback outcomes. They do not invoke the Route Handler or establish HTTP status/body/header/cookie acceptance. The suite is guarded by `AUTH_PERSISTENCE_TEST_DATABASE_URL`; its tests are skipped when the variable is absent.

### 44.4 Limits and next work

- This closes only the four named functions in `auth-persistence.ts`, not the full 24-table/225-column access graph, all SSO/Calendar raw SQL, or the transitive whole-program transaction graph.
- No schema, migration, runtime behavior, tests, workspace or CI workflow changed. No column is declared globally unused.
- Next: map `device-enrollment.ts` and `session.ts` statement sites, caller ownership, shared lock ordering and named DB assertions; then continue the remaining production persistence owners and maintenance scripts.

## 45. SSO device-enrollment and Session statement, lock-order and test crosswalk (2026-12-28)

**Audited baseline:** `be273cb60fb6119a43abe4794d537b5a74223dfe`. This section covers two persistence modules, five caller routes and 30 database query/statement sites: 18 in `lib/security/device-enrollment.ts`, 12 in `lib/session.ts`. Delegated `revokeAuthSession` is cross-referenced to §44 and is not counted twice.

### 45.1 Device enrollment

| Function | Tables | Operation / column evidence |
|---|---|---|
| `issueDeviceEnrollmentChallenge` | `User`, `UserCredential`, `AuthSession`, `DeviceEnrollmentChallenge`, `AuthAuditEvent` | Locks User.id → UserCredential.userId → AuthSession.id; checks credential version, session liveness and unbound device state. Locks pending challenges ordered by id, revokes prior pending rows, samples PostgreSQL `clock_timestamp()`, inserts challenge with nonce digest/origin/version/expiry and writes `DEVICE_ENROLLMENT_CHALLENGE_ISSUED` audit in the same transaction. |
| `completeDeviceEnrollment` | `DeviceEnrollmentChallenge`, `User`, `UserCredential`, `AuthSession`, `AuthDevice`, `AuthAuditEvent` | Reads candidate challenge before transaction and verifies canonical P-256 SPKI/ECDSA proof outside transaction. Then locks User → UserCredential → AuthSession → challenge, rechecks all state and expiry, consumes exactly one challenge, inserts ACTIVE AuthDevice, conditionally binds Session and inserts `DEVICE_ENROLLED` audit in the same transaction. |

Column-level details are recorded in manifest `reviewAudit.deviceEnrollmentAndSessionStatementMap.deviceEnrollment.tableAccess`. Candidate lookup and cryptographic proof verification occur before the write transaction; security-relevant state and expiry are rechecked after locks. Nonce generation/hash and P-256 verification are local computation, not external I/O in the transaction.

### 45.2 Session persistence and resolution

| Function | Tables | Operation / column evidence |
|---|---|---|
| `getDatabaseSessionExpiry` | none | Reads PostgreSQL clock plus configured 30-day lifetime. |
| `getCurrentAuthSessionContext` | `AuthSession`, `User`, `UserCredential` | One raw SQL join filtered by tokenHash; reads session identity/version/revocation/expiry/device binding, user identity/email/nickname/avatar MIME/role and current credentialVersion; expiry uses PostgreSQL clock. Stale/expired cleanup delegates to §44 `revokeAuthSession`. |
| `persistAuthSession` | `User`, `UserCredential`, `AuthSession`, `AuthAuditEvent` | Locks User.id as serialization row, reads credentialVersion, checks expiry against PostgreSQL clock, inserts AuthSession then `LOGIN_SUCCESS` audit in the same transaction. |
| `persistOpaqueAuthSession` | `User`, `UserCredential`, `AuthSession`, `AuthAuditEvent` | Same User-first serialization; requires exact OPAQUE scheme, expected credentialVersion, supported opaqueKeyId and nonempty opaqueRecord; then atomically inserts Session + `LOGIN_SUCCESS` audit. |

Legacy/OPAQUE token generation and database expiry lookup occur before persistence transaction; HttpOnly/SameSite cookie write occurs after commit. Logout delegates to §44 Session-first revocation, then deletes the cookie.

### 45.3 Named PostgreSQL test evidence

- Challenge constraints: unique nonce digest, one pending challenge per session, consumedAt/status consistency, nonnegative credential version and digest format.
- Issuance: only digest persisted; replacement revokes prior pending challenge; stale credential, expired/revoked or bound session rejected; concurrent issuance leaves one pending challenge; concurrent logout and issuance leave no pending challenge after logout.
- Completion: atomic challenge consumption/device creation/session binding/audit; replay, invalid signature, cross-origin, stale version, revoked/expired session and proof transplant fail closed; concurrent completion creates exactly one device; audit failure rolls back all writes.
- Session: legacy version capture/stale rejection/expiry and concurrent credential mutation serialization; OPAQUE exact credential version/scheme/key/record/expiry checks; LOGIN_SUCCESS audit failure rollback; logout dependent-state revocation, idempotence and audit-failure rollback.
- Origin helper tests canonical HTTPS/loopback origins and exact same-origin browser Origin.

These are service/DB and helper tests; they do not invoke the device-enrollment Route Handler exports.

### 45.4 Caller and HTTP acceptance crosswalk

| Route | Persistence caller | HTTP acceptance |
|---|---|---|
| `POST /api/auth/login` | `createAuthSession` | Existing §43 crosswalk; no route acceptance claimed here. |
| `POST /api/auth/opaque/login/finish` | `createOpaqueAuthSession` | Existing §43 crosswalk; no route acceptance claimed here. |
| `POST /api/auth/logout` | `destroyAuthSession → revokeAuthSession` | Existing §37/§43 logout gaps remain. |
| `POST /api/auth/device-enrollment/start` | `getCurrentAuthSessionContext → issueDeviceEnrollmentChallenge` | OPEN: 401/403/rate-limit/409/503 branches and 200 challenge JSON + no-store/Pragma headers need direct assertions. |
| `POST /api/auth/device-enrollment/finish` | `getCurrentAuthSessionContext → completeDeviceEnrollment` | OPEN: 401/403/415/rate-limit/400/413/422/409/503 branches and 200 ACTIVE result + no-store/Pragma headers need direct assertions. |

No dedicated HTTP tests invoking the two device-enrollment Route Handler exports were identified in the reviewed test tree. The §43 route inventory remains authoritative; this section adds caller/persistence evidence only.

### 45.5 Audit disposition and remaining work

- `LOGIN_SUCCESS`, `DEVICE_ENROLLMENT_CHALLENGE_ISSUED` and `DEVICE_ENROLLED` are written atomically with their persistence transitions.
- `getCurrentAuthSessionContext` calls `revokeAuthSession` without explicit `LOGOUT` event type when cleaning up stale-version or expired sessions. This is an observed behavior, not silently classified as defect or accepted exception; reconcile it with the platform audit operation catalog and completeness requirement.
- Continue the shared HTTP acceptance harness for both device-enrollment handlers and the remaining SSO/Calendar persistence statement maps.
- No runtime, schema, migration, test behavior, workspace or CI workflow changed. This does not close the full 24-table/225-column map, 31-route HTTP acceptance, KEK lifecycle, rate-limit concurrency suite or G4 asset ownership blockers.

## 46. SSO registration, password-change and OPAQUE registration statement/test crosswalk (2026-12-28)

**Audited baseline:** `cd0a909d080aac87e509f25611a4d5be8ed42b31`. Scope: `account-registration.ts`, `password-change.ts`, `opaque-registration.ts`, their named PostgreSQL suites and four direct Route Handler callers. Delegated session/artifact revocation and session persistence remain cross-referenced to §§44–45.

### 46.1 Account registration

`createRegisteredAccountWithAudit` inserts `User`, `CalendarSettings` and `USER_REGISTERED` `AuthAuditEvent` in one transaction. The route hashes the password and performs duplicate-email preflight before the transaction; a concurrent unique-email conflict is returned through the same generic response.

**Cross-domain ownership finding:** the manifest currently assigns `lib/security/account-registration.ts` to SSO, but the same transaction creates Calendar-owned `CalendarSettings`. The target architecture assigns identity/credentials to SSO and settings to Calendar; Stage 6/7 will separate their databases. This is a real ownership/provisioning dependency, not permission to move or rewrite code in G4. Stage 6/7 must decide Calendar-owned idempotent provisioning/orchestration or whether documented implicit defaults can replace row creation without changing product semantics. Preserve current behavior until that stage.

Named DB evidence proves the three rows commit together. Only the success path is named; no dedicated audit-INSERT failure rollback or direct registration HTTP test was identified.

### 46.2 Legacy password change

`changeLegacyPassword` locks `User` then `UserCredential`; compare-and-swaps the expected `User.passwordHash`; inserts/updates `UserCredential` and increments credentialVersion; deletes the user's password-reset tokens; delegates user-wide Session/device-enrollment/channel/recovery revocation to the §44 helper; then writes `PASSWORD_CHANGED` audit in the same transaction.

The route verifies the current password and computes the new password hash before the transaction. After the credential transaction commits, it clears the old cookie/session and creates a replacement Session through the §45 persistence path. Thus the credential mutation, old-session revocation and audit are atomic, while cookie clearing and replacement-session issuance are subsequent operations and need route-level failure assertions.

Named PostgreSQL tests prove successful credential-version increment, session revocation, trusted session/device audit attribution and full rollback when the audit insert fails. They do not invoke the PATCH Route Handler.

The operation catalog lists `PASSWORD_CHANGED`, `LOGOUT` and `LOGIN_SUCCESS` for this route. Since user-wide revocation happens before `destroyAuthSession`, the latter may encounter an already-revoked Session and be idempotent; confirm whether `PASSWORD_CHANGED + LOGIN_SUCCESS` is the intended event sequence or whether a separate logout event is required. Do not alter event behavior in this evidence-only pass.

### 46.3 OPAQUE prototype registration

- Start locks User and UserCredential, revalidates the password-hash snapshot supplied by the route, creates a legacy credential row only if absent, revokes prior unconsumed owner challenges, inserts a five-minute `OpaqueRegistrationChallenge` and `OPAQUE_REGISTRATION_STARTED` audit in one transaction. OPAQUE server response generation happens after the transaction.
- Finish locks User, conditionally consumes the owner-bound/unexpired challenge, locks and rechecks UserCredential scheme/version, conditionally stores `opaqueRecord` and `opaqueKeyId`, and writes `OPAQUE_REGISTRATION_COMPLETED` audit in the same transaction. This prototype intentionally leaves `authScheme = LEGACY_SCRYPT`, preserving the existing legacy login path.
- Both operations acquire the User row first. Their secondary lock order differs (start locks UserCredential before replacing challenge rows; finish claims challenge before UserCredential), but same-user operations serialize on the User row before reaching those locks.
- Existing tests cover owner binding, one-time consumption, concurrent start replacement, stale password-hash snapshot, credential-version rollback, expiry and concurrent finish single-winner. No named audit-insert failure rollback or direct HTTP handler suite was identified.

### 46.4 Operation catalog and acceptance gaps

| Operation | Catalog event(s) | Current outcome coverage |
|---|---|---|
| `POST /api/auth/register` | `USER_REGISTERED` | pending |
| `PATCH /api/account/password` | `PASSWORD_CHANGED`, `LOGOUT`, `LOGIN_SUCCESS` | pending |
| `POST /api/auth/opaque/registration/start` | `OPAQUE_REGISTRATION_STARTED` | pending |
| `POST /api/auth/opaque/registration/finish` | `OPAQUE_REGISTRATION_COMPLETED` | pending |

All four entries currently have production operation-key bindings, but their catalog `outcomeCoverageStatus` remains pending. Service/DB tests do not substitute for Route Handler HTTP status/body/header/cookie and database before/after assertions.

### 46.5 Follow-up

- Resolve SSO registration versus CalendarSettings ownership at the Stage 6/7 database boundary; no early cross-domain rewrite.
- Add registration audit-failure rollback evidence.
- Add OPAQUE registration audit-failure rollback and direct HTTP assertions for disabled, rate-limited, invalid, stale, duplicate and success branches.
- Clarify password-change event ordering and test post-commit cookie/session renewal outcomes.
- No runtime, schema, migration, test behavior, workspace or CI workflow changed. No catalog outcome is promoted and no G4 asset disposition is silently changed.



## 47. Password-reset reservation, consumption, audit and route crosswalk (2026-12-28)

**Audited baseline:** `c19d3ee9b4549723924bb732be7b22a5cf60d53a`. Scope: `lib/security/password-reset.ts`, `lib/security/password-reset-consumption.ts`, `lib/security/password-reset-request-audit.ts`, the forgot/reset Route Handlers, password-reset schema, named PostgreSQL integration tests, rollback helper and the two audit-catalog operations. This is a bounded persistence/route crosswalk, not whole-repository SQL or HTTP acceptance closure.

### 47.1 Reservation and token lifecycle

- `reservePasswordResetToken` validates a 64-character lowercase SHA-256 digest and bounded cooldown/lifetime inputs. It updates `User.passwordResetRequestedAt` with PostgreSQL `clock_timestamp()` and a conditional cooldown predicate; the User row update is the serialization lock shared with credential transitions. It then reads `UserCredential.authScheme`, rejects non-`LEGACY_SCRYPT` accounts, deletes prior owner tokens, derives/checks expiry from the PostgreSQL clock and inserts only the token digest. The transaction uses READ COMMITTED; unsupported-scheme rejection rolls the reservation transaction back and is returned as `false`.
- `discardPasswordResetToken` locks the User row first, then deletes only the matching owner+digest token. The forgot-password route uses it when the global email budget refuses delivery.
- The forgot-password route performs IP and normalized-email rate limits, validates a bounded JSON body, resolves the account and credential scheme, reserves a token, then reserves the SMTP budget. SMTP is invoked outside database transactions. Delivery outcome/breaker state is recorded in separate persistence calls; uncertain delivery and state-update failures are logged without exposing account existence. The public response is generic for success and caught failures.
- `recordPasswordResetRequestAudit` writes `PASSWORD_RESET_REQUESTED` with the route operation key and only the owner/result metadata; the named test confirms submitted email/token material is not retained. The route attempts a FAILURE audit after a caught error, but audit insertion is not atomic with the earlier reservation/email workflow.

### 47.2 Consumption and credential mutation

- The reset Route Handler performs a preliminary lookup by token digest and PostgreSQL expiry before computing the new password hash. This lookup is intentionally only a candidate locator; it does not authorize consumption.
- `consumePasswordResetToken` validates the digest, then serializes the state transition in one transaction with lock order User → UserCredential → PasswordResetToken → AuthSession/dependent authorization state. It locks the User and credential, conditionally deletes exactly the matching unexpired token using PostgreSQL `clock_timestamp()`, and rejects missing/stale candidates as `INVALID`.
- If a legacy reset token is presented for a non-`LEGACY_SCRYPT` account, the service consumes the candidate and deletes the remaining owner reset tokens, returns `UNSUPPORTED_SCHEME`, and does not mutate the retained password hash or credential. Otherwise it updates `User.passwordHash`, inserts/upserts `UserCredential` with an incremented `credentialVersion`, revokes user sessions and dependent authorization artifacts using the caller transaction, deletes remaining owner tokens, and writes `PASSWORD_RESET_COMPLETED` SUCCESS audit with credential version and revoked-session count. All successful mutation/audit effects are atomic.
- The route maps INVALID and UNSUPPORTED_SCHEME to HTTP 400; success returns the reset confirmation; unexpected failures return HTTP 500. Rate-limit, bounded-body, JSON/schema and candidate-token checks occur before the persistence transition.

### 47.3 Named test evidence and limitations

- `tests/password-credential-audit.integration.test.ts` has named PostgreSQL cases for password-change success/rollback and password-reset success/rollback. Reset success asserts new password hash, credentialVersion increment, all owner tokens removed, PASSWORD_RESET_COMPLETED metadata and prior session revocation. Injected audit INSERT failure asserts password/credential/session/token/audit state all roll back.
- `tests/password-reset-request-audit.integration.test.ts` asserts generic owner/anonymous request audit outcomes and absence of submitted identity/token material in metadata.
- `tests/with-rollback-transaction.ts` (helper path `tests/helpers/with-rollback-transaction.ts`) confirms ordinary integration cases run in an outer rollback transaction; it explicitly cannot prove cross-connection concurrency, commit visibility or a separate-process HTTP route.
- The opt-in `tests/opaque-login-http.integration.test.ts` includes the forgot/reset endpoints among its nine paths, but Shared CI does not set `OPAQUE_HTTP_TEST_ENABLED`; its presence is not evidence that those HTTP scenarios ran in the always-on PR gate. The inspected named password credential suite calls the persistence service, not the Route Handler.
- The audit catalog entries `calendar.auth.forgotpassword.post` / `calendar.auth.resetpassword.post` both have operation-key bindings and primary event types, while `outcomeCoverageStatus` remains `pending`. No outcome is promoted by this review.
- Open HTTP branches include reset candidate expiry/unknown/replay/concurrent consumption, unsupported OPAQUE scheme, invalid body/schema/rate limit, successful state change, audit failure and unexpected persistence failure; assert status/body/headers, token/password/credential/session before/after and audit outcome. Forgot-password still needs direct HTTP coverage for malformed/oversized/rate-limited requests, unknown/legacy/OPAQUE accounts, budget refusal, SMTP success/failure/uncertain delivery and audit failure while preserving generic responses.
- No runtime, schema, migration, test behavior, workspace or CI workflow changed. This does not close the 31-route HTTP acceptance set, rate-limit concurrency/cleanup tests, the full 24-table/225-column graph or the transitive transaction/helper graph.

### 47.4 Next work

Continue the remaining SSO maintenance/persistence statement maps and Calendar versioning/raw-SQL callers, then consolidate the route-specific HTTP outcome requirements into the existing G4 acceptance inventory. Keep all business changes, test additions and audit-catalog outcome promotion separately gated; do not create workspaces or split databases during this evidence-only batch.


## 48. KEK rotation metadata, key-file mutation and lifecycle execution boundary (2026-12-28)

**Audited baseline:** `f11cce79bda427ef089a3ec5ee70e38deabea7b1`. Scope: `auth-key-rotation.ts`, auth key schema, FileKeyProvider, atomic key-file replacement, key registry audit and registration scripts, named unit tests, and the KEK rotation runbook. This section distinguishes implemented primitives from the not-yet-implemented rotation lifecycle; it does not authorize real key rotation.

### 48.1 PostgreSQL metadata and initial intent creation

- `OpaqueServerKeyVersion` declares globally unique key ID, purpose, status, algorithm and lifecycle timestamps. It has a partial unique index allowing at most one ACTIVE record per purpose, plus purpose/status lookup index.
- `AuthKeyRotation` stores operation ID, old/new KEK IDs, status, failure code and timestamps. Its Drizzle declaration has a single in-flight partial unique index, distinct-old/new CHECK, and old/new purpose CHECKs. **It declares no physical foreign-key references to `OpaqueServerKeyVersion`**; this is consistent with the platform no-physical-FK rule. The logical endpoints are verified by the service.
- `startAuthKeyRotation` validates non-empty bounded distinct IDs, locks both key-version rows in deterministic ID order, verifies both are KEK, old status is ACTIVE or RETIRING and new status is PREPARED, rejects an existing in-flight operation, and inserts a PREPARING row. It uses SERIALIZABLE isolation; PostgreSQL unique violation (23505) and serialization failure (40001) are returned as a null refusal. This is only the initial intent-creation operation, not a state-machine executor.
- The active status set used to reject a second rotation includes PREPARING, READY_TO_SWITCH, SWITCHING, RECONCILING, ACTIVE, REWRAPPING and READY_TO_RETIRE. RETIRED and ABORTED are terminal history.

### 48.2 Key-file and registry primitives

- `FileKeyProvider` validates a normalized absolute path outside the project, POSIX owner/mode, no symlink traversal, regular-file type, 64 KiB maximum and strict key-file schema. It provides key inventory and DEK wrap/unwrap; it does not perform KEK lifecycle mutation.
- `replaceKeyFileAtomically` is a generic protected-file replacement primitive: same-directory exclusive lock, PID diagnostic, SHA-256 compare-and-swap before and immediately before rename, 0600 temporary file, file fsync, atomic rename and parent-directory fsync. A visible rename followed by directory-fsync failure preserves the lock and returns an explicit uncertain-durability error. It is cooperative protection for writers using this module, not a cross-process/database rotation protocol or automatic stale-lock recovery.
- `auditKeyRegistry` and `pnpm auth:keys:audit` are read-only comparisons of key-file inventory/active selector against PostgreSQL metadata. They detect missing/mismatched/retired/ambiguous records; they do not scan wrapped-DEK references or prove that an old KEK is safe to retire.
- `pnpm auth:keys:register` validates the deploy database target, locks existing metadata rows in a SERIALIZABLE transaction, rejects file/database mismatches and inserts missing inventory rows. It is initial metadata registration, not a prepare/switch/rewrap/retire command.
- Named unit evidence: `tests/key-registry-audit.test.ts` exercises consistent and inconsistent in-memory inventories; `tests/atomic-key-file.test.ts` covers permissions, stale digest, symlink refusal, same-snapshot writer exclusion, parent-directory fsync uncertainty and retained-lock fail-closed behavior. These do not constitute a PostgreSQL lifecycle integration suite or process-restart recovery test.

### 48.3 Explicit lifecycle gaps and documentation correction

- No dedicated `auth-key-rotation` lifecycle integration test was found in the audited repository tree. No service was identified for PREPARE, SWITCH, RECONCILE, REWRAP, ABORT, RETIRE or crash recovery transitions.
- The runbook explicitly states there is no cross-process/database global rotation lock, no complete preflight, no persisted wrapped-DEK reference scan, no online rewrap worker and no retirement approval/command. It also records that `SecureChannel.keyVersion` has no implemented read/write consumer path; an empty query result cannot authorize retirement.
- The runbook sentence claiming that AuthKeyRotation endpoints are protected by foreign keys contradicted the current Drizzle schema and the platform no-physical-FK rule. It is corrected in this commit: endpoint integrity is a service-layer logical reference check under locked key rows, reinforced by purpose CHECK constraints and the in-flight unique index; no physical FK is declared.
- The atomic file module's retained-lock recovery remains manual and macOS-specific in the runbook. Do not remove a lock based solely on PID absence; all writers must be stopped, file/database inventory reconciled, and read-only audit rerun before removing the exact lock path.
- Do not run a production key rotation, edit a key file manually, remove old KEKs, or infer zero references from currently visible rows. The implementation is limited to safe primitives and initial intent creation.

### 48.4 Acceptance disposition

- Implemented evidence: metadata schema constraints; initial rotation-intent service; file/provider safety checks; atomic replacement primitive; read-only registry audit and initial registration; bounded unit tests.
- Still OPEN: service-level state-transition validation beyond start; purpose-bound logical-reference lifecycle under every mutation; global writer quiescence; preflight and recovery commands; cross-file/database crash reconciliation; full envelope reference model/scan including backups and offline consumers; idempotent online rewrap; retirement approval and command; dedicated PostgreSQL concurrency/restart/failure-injection integration tests.
- No runtime, schema, migration, test behavior or CI workflow changes were made in this review. No lifecycle outcome is promoted to accepted.

## 49. Calendar versioning persistence statement and transaction/test crosswalk (2026-12-28)

**Audited baseline:** `f11cce79bda427ef089a3ec5ee70e38deabea7b1`. Scope: `lib/calendar-version-drizzle.ts` and its named PostgreSQL integration tests, linked to the existing §41 Calendar Admin Route crosswalk. This is a bounded four-table service map, not full Calendar schema or HTTP acceptance closure.

### 49.1 Table and statement map

- `User` (SSO-owned logical identity): `lockAdmin` selects ID/role and locks the user row FOR UPDATE before every mutation. This is the service-side role recheck; it does not transfer User ownership to Calendar.
- `AnnualHolidaySchedule` (Calendar-owned): annual import deactivates the current active version for the same country/year and inserts the incoming version; activation first locates a CN candidate, acquires the country/year advisory transaction lock, re-reads the candidate, deactivates any active peer for that year when activating, updates the target and writes an audit event; delete locks the same version key and deletes only the CN row.
- `StatutoryRuleSet` (Calendar-owned): import acquires a country-level advisory transaction lock, reads the active timeline, deactivates same-start/later overlapping versions or truncates an earlier overlapping version to the preceding UTC day, then inserts the new active version. Activation locks the country timeline, re-reads the target, identifies overlapping active ranges and deactivates them before updating the target and auditing. Delete serializes on the same country lock.
- `AuthAuditEvent` (SSO-owned platform audit): successful version mutations append their event within the mutation transaction. Rejected not-found/concurrent-change outcomes are recorded through `recordRejectedVersionMutation` in a separate transaction after the mutation transaction returns/rolls back. Audit failure is fail-closed for the rejection result; it does not turn a rejected mutation into a success.
- Concurrency keys use PostgreSQL `pg_advisory_xact_lock(hashtextextended(...))`: `annual-schedule:{country}:{year}` and `statutory-rules:{country}`. This is transaction-scoped serialization, not a process-local mutex.

### 49.2 Named test evidence

- `tests/calendar-data.integration.test.ts` includes separate-connection/committed-fixture concurrency scenarios for annual imports, statutory timeline imports, annual activation and statutory activation; each asserts the resulting active-version invariant.
- The same suite covers non-admin service rejection, country-scope restrictions, missing-target rejection audit metadata, four rejected-operation audit events, audit failure fail-closed, successful mutation/audit same-transaction behavior and rollback when a mutation audit insert fails.
- These are PostgreSQL service/domain tests. The existing §41 crosswalk records the six admin route handlers and their service callers; it also confirms there is no dedicated direct HTTP suite for those handlers. Do not count service-level concurrency or audit tests as HTTP status/body/header acceptance.

### 49.3 Boundaries and open acceptance

- The service file uses Drizzle query builders plus explicit SQL fragments for advisory locks, overlap predicates and row-exclusion conditions. No external HTTP/SMTP calls occur in the reviewed transaction paths.
- Calendar version service transaction evidence is stronger than the generic rollback-only suites for concurrency: the named `withUsers` scenarios invoke operations through the shared database connection while asserting committed database outcomes. They still do not prove browser/Route Handler behavior.
- Remaining route acceptance includes authentication ordering, HTTP status/body, bounded import payload behavior, validation errors, concurrency outcomes, audit failure and database before/after assertions for all six admin handlers.
- This section maps only User, AnnualHolidaySchedule, StatutoryRuleSet and AuthAuditEvent usage in this service. It does not close all five Calendar tables, all SSO tables, 225-column inventory or transitive transaction/helper graph.
- No runtime, schema, migration, test behavior, workspace or CI workflow changed.

### 49.4 Next work

Continue remaining SSO maintenance/operational persistence entrypoints and any unmapped Calendar query services. Consolidate already discovered route-level gaps into the existing G4 acceptance inventory. Keep all implementation and test-behavior changes separately gated; do not create workspace manifests, move source or split databases in Stage 1 G4.


## 50. Calendar settings, festival query and Server Component read-path statement/test crosswalk (2026-12-28)

**Audited baseline:** `dc0a3e45fcdded3992b1c56b9fcff9b5795dca70`. Scope: `lib/calendar-drizzle.ts` read/query and settings mutation functions, `lib/calendar-bootstrap.ts`, Calendar audit helper, the user festival/settings Route Handlers, and named Calendar PostgreSQL/unit suites. This section supplements §§41–42 and §49; it does not claim direct HTTP acceptance or complete Calendar SQL closure.

### 50.1 User-bound settings and read paths

- `getCalendarSettingsWithAudit` starts a transaction, locks the SSO-owned `User` row, then reads the Calendar-owned `CalendarSettings` row. If no row exists it returns the documented in-memory defaults without inserting or rewriting settings. It appends `CALENDAR_SETTINGS_ACCESSED` in the same transaction, including requested year and whether a stored row existed.
- `upsertCalendarSettings` locks the same `User` row, inserts settings with explicit defaults, and uses the unique logical user key for conflict update. It appends `CALENDAR_SETTINGS_SAVED` in the same transaction. The missing-user path fails closed; the database has no physical FK.
- `listVisibleCustomFestivals` locks `User` and derives visibility from the persisted current role rather than a session snapshot. ADMIN sees PUBLIC rows; ordinary users see their own PERSONAL rows plus PUBLIC rows. Results are ordered by start date, name and ID. When an operation key is supplied, the list audit is appended in the same transaction, including empty result sets.
- `listAdminHolidayHistoryWithAudit` rechecks ADMIN under the User row lock, reads CN statutory-rule and annual-schedule history, then appends a bounded `ADMIN_HOLIDAY_HISTORY_LISTED` audit in the same transaction.
- `listChinaFestivalsAdminWithAudit` and `listPublicCustomFestivalsAdminWithAudit` recheck ADMIN under lock, execute count and page queries through the same transaction executor, and append list audit facts with bounded counts/page/audience metadata. Their lower-level pagination helpers do not independently establish an authorization or audit boundary; the audited wrappers are the protected entry points.

### 50.2 Query and transaction boundary observations

- The audited functions touch Calendar-owned `CalendarSettings`, `CustomFestival`, `ChinaFestival`, `StatutoryRuleSet`, and `AnnualHolidaySchedule`, plus SSO-owned `User` and `AuthAuditEvent`. This is a bounded service map, not the full 24-table/225-column inventory.
- `getCalendarBootstrap` invokes settings and visible-festival reads concurrently with `Promise.all`. Each call owns a separate transaction and its own audit append; the combined bootstrap is therefore not one cross-query database snapshot. If either audited read fails, the bootstrap promise rejects rather than silently returning an unaudited partial result. This is an observed transaction boundary, not a proposed behavior change.
- The user festival GET route selects the admin public-list wrapper or the role-aware visible-list path after session resolution; the settings PATCH route validates bounded JSON and Zod input before session resolution, then invokes the audited upsert. These route mappings supplement the existing §42 five-method crosswalk and do not close their HTTP acceptance.
- No external HTTP/SMTP, filesystem, or key-provider work was identified in the reviewed Calendar query transaction callbacks. This statement is limited to the listed functions and does not close the transitive transaction/helper graph.

### 50.3 Named test evidence and limitations

- `tests/calendar-data.integration.test.ts` directly exercises the domain services with PostgreSQL. Named cases verify settings read does not create/rewrite a missing row; settings bootstrap defaults and year-change preference preservation; missing logical User rejection; role recheck for admin lists; current-role visibility; empty-result audit facts; audit failure on sensitive Server Component reads; and mutation rollback when audit append fails.
- The same suite uses `withRollbackTransaction` for ordinary integration cases. Those tests prove service/DB behavior inside the test transaction, not a separately committed HTTP request or cross-connection visibility unless a case explicitly uses independent connections.
- `tests/calendar.test.ts` covers pure Calendar date/festival calculations and persisted history DTO revalidation; it is not a database query or Route Handler suite.
- Existing §41/§42 crosswalks remain authoritative for the fifteen Calendar HTTP methods. Direct Route Handler status/body/header/authentication and database before/after assertions remain OPEN; no catalog outcome is promoted by this section.

### 50.4 Follow-up

- Continue remaining Calendar raw-SQL/query callers and SSO maintenance scripts; reconcile whole-row projections with DTO/response field usage without assuming unused columns.
- Preserve the current split transaction behavior of bootstrap unless a separately approved product/consistency requirement changes it.
- Add direct HTTP tests for the existing Calendar routes through the shared handler harness; assert status/body, auth denial, audit success/failure and persisted before/after state.
- No runtime, schema, migration, test behavior, workspace or CI workflow changed in this evidence-only batch. No source ownership disposition is silently changed.


## 51. SSO maintenance scripts, seed ownership and operational database boundary crosswalk (2026-12-28)

**Audited baseline:** `cd970c776f5114fc23a651388e198b741c5652f2`. This is a bounded read-only source review of selected `scripts/**` and remaining Calendar query/DTO helpers. It supplements §§46–50; it is not a full script inventory or a claim that all operational workflows are ready for production.

### 51.1 SSO key metadata maintenance

- `scripts/audit-auth-key-registry.ts` validates the deployment database target, obtains file-key inventory/active KEK from the configured provider, reads `OpaqueServerKeyVersion`, and calls the pure `auditKeyRegistry` comparator. It is read-only with respect to both key file and database; inconsistency returns a nonzero process exit.
- `scripts/register-auth-key-metadata.ts` validates the deployment target and key-file inventory, rejects duplicate IDs and ambiguous non-KEK purpose versions, then opens a SERIALIZABLE transaction and locks all existing `OpaqueServerKeyVersion` rows. It verifies file/database purpose, algorithm and lifecycle consistency, refuses missing non-retired file material or retired keys still present in the file, and inserts only missing metadata rows. Existing lifecycle state is not rewritten. Non-active KEK file versions are registered as `RETIRING`; this is metadata registration, not a rewrap or rotation executor.
- `tests/key-registry-audit.test.ts` covers the pure inventory consistency comparator. The inspected named test inventory contains no direct process-level/database integration test for `register-auth-key-metadata.ts`; the script's transaction and failure branches therefore remain a G4 evidence/test follow-up. Do not run the script as a substitute for an approved key lifecycle operation.

### 51.2 Seed scripts and cross-domain ownership

- `scripts/seed-admin.ts` validates the seed target and registration input, computes the password hash before opening a transaction, then upserts the SSO-owned `User` administrator and inserts Calendar-owned `CalendarSettings` in the same transaction. This is a second confirmed SSO-to-Calendar persistence coupling, alongside account registration in §46. It must be resolved during Stage 6/7 provisioning design; do not move or rewrite it in Stage 1 G4.
- `scripts/seed-china-festivals.ts` is Calendar-owned reference-data seeding: it validates a seed-reference target and upserts the CN festival catalog by (country,key) in one transaction.
- `scripts/seed-drizzle-system-data.ts` initializes and verifies the singleton `PasswordResetEmailControl` row using a dedicated one-connection pool and a seed-reference target. The inspected implementation does not wrap insert and verification in one explicit transaction; idempotent `ON CONFLICT DO NOTHING` plus post-write cardinality check is the observed contract.
- These scripts use distinct database-target purposes. Their future workspace/package ownership must follow data-domain ownership, not merely the current root `scripts/` location.

### 51.3 Test-only maintenance and audit/catalog gates

- `scripts/cleanup-test-audit-triggers.mjs` is explicitly test-only: it requires `DATABASE_ENVIRONMENT=test`, the expected test URL, both separated runtime/migrator URLs and roles, and matching PostgreSQL target identity before dropping named temporary failure triggers/functions. It uses the migration connection for DDL and does not belong in a production runtime package.
- `scripts/export-postgres-catalog.mjs` is restricted to test mode and exact equality between `DATABASE_URL` and `AUTH_PERSISTENCE_TEST_DATABASE_URL`; it reads PostgreSQL catalog state for evidence export.
- `scripts/assert-audit-ledger-privileges.mjs` is a read-only PostgreSQL catalog gate connected as `calendar_runtime`; it checks least privilege, ownership, role membership, and SELECT/INSERT-only audit ledger access.
- `scripts/check-audit-metadata-write-policy.mjs` and `scripts/audit-database-policy.ts` are static repository scanners, not application services. The former regex-scans `lib/app/scripts` audit INSERT patterns; the latter scans Drizzle schema and SQL migrations for physical relation/FK/trigger policy violations. Their pattern-based nature should not be represented as whole-program semantic proofs.
- `scripts/maintenance-db-target.mjs` compares protocol, host, port and database name, intentionally not credentials; it is a guard helper, not authorization by itself.

### 51.4 Legacy backup/restore scripts and Calendar pure/query helpers

- `scripts/backup-db.sh` and `scripts/restore-db.sh` invoke Docker Compose and a single `db` service. Restore drops and recreates the entire `public` schema after an interactive confirmation. These scripts are not compatible with the current user-directed local workflow (no Docker Compose; local DB is user-managed) and are not used or executed in this evidence pass. Their deployment ownership, target topology, backup encryption/retention and destructive restore safeguards require a later Stage 10 review; do not treat them as approved operational procedures.
- `lib/holiday-data.ts` reads statutory rule and annual schedule rows concurrently, filters active/effective rule sets in application code, validates stored documents with Zod, and selects the active schedule for the requested year. The two reads are separate queries and do not establish a shared transaction snapshot.
- `lib/holiday-history.ts` and `lib/festival-dto.ts` are pure parsing/DTO projection helpers; they perform no database I/O. `lib/calendar.ts` and `lib/china-holidays.ts` are domain calculation helpers, not persistence services.
- This review does not close the full Calendar SQL/query inventory, direct HTTP acceptance, or transitive transaction/helper graph.

### 51.5 Required disposition

- Stage 6/7: design SSO administrator provisioning separately from Calendar settings initialization; decide how Calendar settings defaults are provisioned without cross-database writes and preserve current product semantics.
- Stage 6/7: assign key registry read/register tools to the SSO operational boundary; require explicit operator approval and lifecycle preconditions for any mutating registration/rotation command.
- Stage 10: review and replace or formally retire Docker Compose backup/restore scripts; define independent migration/runtime connection targets, backup encryption, restore rehearsal and recovery acceptance before deployment.
- G4: add a process-level test for key metadata registration (duplicate/ambiguous inventory, mismatch, retired key, missing metadata insertion, SERIALIZABLE conflict/failure); keep all test-only DDL isolated to the disposable test database.
- No runtime, schema, migration, test behavior, workspace or CI workflow changed in this evidence-only batch.

## 52. Remaining operational scripts, database role provisioning and fixture boundaries (2026-12-28)

**Audited baseline:** `f0783bdc62fdc86a5aaac859f238676914f3f322`. This bounded source review covers the remaining operational and setup scripts not detailed in §51, together with their package-script entrypoints. Source blob SHAs are recorded in the asset manifest under `reviewAudit.operationalScriptOwnershipCrosswalk.sourceBlobs`. This is an ownership and side-effect map, not authorization to execute destructive maintenance commands.

### 52.1 Database target guards, role provisioning and reset

- `scripts/assert-database-target.ts` validates an explicit operation (`development`, `seed`, `seed-reference`, `reset`, or `deploy`), connects to the selected PostgreSQL URL, and checks the connected database name plus an optional expected server address. It is a target guard, not a substitute for operator authorization or least-privilege credentials.
- `scripts/provision-database-roles.mjs` requires explicit runtime, migration and admin URLs; all three must identify the same server/database. It requires `calendar_runtime` and `calendar_migrator` usernames, restricts development provisioning to loopback, and requires exact database-name confirmation in production. It creates/alters the two roles, changes schema/table/sequence/type ownership and grants runtime privileges, then rechecks role memberships and privilege flags.
- The role-provisioning script issues a sequence of DDL statements without one encompassing transaction. A mid-run failure can therefore leave a partially provisioned target; rerun/recovery must begin with catalog inspection, not an assumption of all-or-nothing rollback. It is an operator-controlled database maintenance tool, not an application runtime dependency. Its current grants and single-database assumptions must be revisited when Stage 6/7 establish independent app databases and ACLs.
- `scripts/reset-drizzle-database.ts` verifies the validated database identity, rejects production, and executes `DROP SCHEMA public CASCADE` plus schema recreation inside one transaction. The package command `db:reset` first invokes the explicit reset-target guard, then runs this destructive reset and reapplies migrations/seeds. Do not run it against a user-managed local database without explicit user-directed target selection; it is not a CI fixture cleanup substitute.
- `scripts/assert-no-physical-foreign-keys.ts` is restricted to an explicitly labeled test database and verifies both physical FK constraints and user-defined triggers. It is a catalog assertion, not a production migration tool.

### 52.2 Authentication key and OPAQUE bootstrap operations

- `scripts/init-auth-key-file.ts` is a one-time local secret bootstrap: it requires a normalized absolute path, POSIX ownership support, a non-root process with matching real/effective UID, a real owner-controlled directory with restrictive permissions, and exclusive no-follow creation. It refuses overwrite, creates a 0600 file, fsyncs the file and parent directory, and removes a partially written file on failure.
- `scripts/check-auth-key-file.ts` only obtains the configured key provider and runs its health check; it does not mutate key material.
- `scripts/init-opaque-server-setup.ts` and `scripts/init-opaque-dummy-record.ts` mutate the existing protected key file only when the relevant purpose/key ID is absent. Both validate the file structure and use the atomic digest-CAS replacement helper; they refuse replacement of existing setup/dummy material. Server setup emits the public key value for browser build configuration; dummy-record initialization performs a synthetic OPAQUE registration and persists the resulting fixed dummy record. These are sensitive, operator-run bootstrap commands, not request-time runtime operations.
- `scripts/seed-opaque-test-account.ts` refuses non-test targets and requires `DATABASE_URL` to exactly equal `AUTH_PERSISTENCE_TEST_DATABASE_URL`, database name `calendar_auth_test`, loopback host and an existing local key file. It creates a new User and OPAQUE credential in one transaction and refuses to reuse an existing email. It prints the generated/test password to stdout; callers must treat terminal and CI logs as secret-bearing output. It does not alter existing accounts, sessions or key files.
- `scripts/stress-opaque-malformed-input.ts` is a manual SDK stress harness: seven isolated child processes each exercise 5,000 malformed calls, enforce RSS/timeout guards and then complete a valid recovery handshake. Child environments deliberately omit database URLs and key-file configuration. The package script is not part of the always-on Shared CI suite; this is not evidence of production OPAQUE readiness or HTTP route acceptance.

### 52.3 Test runner, governance tools and deployment/build assets

- `scripts/run-integration-tests.mjs` discovers the named PostgreSQL integration files, runs them, then invokes test audit-trigger cleanup regardless of the test runner exit status. It reports both test and cleanup failures; a cleanup failure requires inspection of the disposable test database before reuse.
- `scripts/assert-typescript-config-policy.ts` and `scripts/audit-typescript-safety.ts` are repository-wide governance checks. The former requires every tsconfig to inherit the strict baseline; the latter reports explicit `any` and suppression directives, with strict failure only when explicitly requested. They belong to root engineering governance, not SSO or Calendar runtime packages.
- `scripts/deploy-ubuntu.sh` is a legacy single-application Docker Compose deployment path: it expects a root Next.js app, one PostgreSQL `db` service, one app service and Caddy; it provisions one database, runs the combined Drizzle migration and seeds the administrator. It conflicts with the approved future SSO/Calendar independent-database and application topology and is not the user's current local workflow. Stage 10 must either replace it with the approved topology or explicitly retire it; do not treat it as a validated production deployment procedure.
- `scripts/sync-fonts.mjs` is a Calendar Web asset-generation task that fetches Google Fonts CSS, WOFF2 subsets and the OFL license, then writes generated CSS and a manifest. It removes the existing output directory before all remote downloads complete; a network/download failure can leave a partial font asset set. This is a build-time asset pipeline, not runtime I/O or a database transaction.
- No script in this review was executed. No local database, key file, Docker Compose stack or deployment target was created or modified.

### 52.4 Ownership and acceptance disposition

- Root tooling: database target guards, role provisioning, destructive reset orchestration, test runner, TypeScript/governance scanners and legacy deployment orchestration remain root maintenance assets until their later-stage owners are established.
- SSO operational boundary (Stage 6): key-file bootstrap/health, OPAQUE setup/dummy material, key metadata registration/audit and isolated OPAQUE test fixture commands; secrets must remain server/operator-only.
- Calendar Web/build boundary (Stage 7): font synchronization and generated Calendar font assets.
- Stage 6/7: split database role provisioning and ACL setup by app database, with independent runtime/migrator credentials and no cross-app grants.
- Stage 10: replace or retire the legacy single-DB Docker Compose deployment path; define production topology and backup/restore acceptance before any deployment claim.
- G4 remains evidence-only: this section does not reduce the 13 `REVIEW_REQUIRED` assets, authorize a sixth package, create workspace manifests, move source, split databases, change runtime behavior or promote test acceptance.

## 53. Calendar read-query projection, history growth and version-lock boundary (2026-12-28)

**Audited baseline:** `4b63be1889fbacd356b5879d4c84080b18e2c631`. This bounded review refines the Calendar query/helper ownership and data-growth evidence using the exact source blob SHAs recorded in `reviewAudit.calendarQueryGrowthAndVersionLockCrosswalk.sourceBlobs`. It is an evidence-only review; no query, schema, index, isolation level, runtime behavior or test was changed.

### 53.1 Holiday read path and history growth

- `lib/holiday-data.ts:getHolidayDataForYear` issues two independent Drizzle reads concurrently: all CN `StatutoryRuleSet` rows ordered by effective date/creation date, and all CN `AnnualHolidaySchedule` rows ordered by creation date. It then filters active/effective rule versions and finds the active schedule for the requested year in application memory.
- Both reads currently use `select().from(...)`, so the row projection includes persisted `sourceYaml` and other columns that are not required to construct the public holiday response. The schedule query also reads historical years that cannot match the requested year. Rule rows are all materialized before effective-window filtering.
- This is not evidence of incorrect holiday selection; the existing code validates selected JSON documents and applies active/effective-date rules. It is a scale-sensitive read-amplification concern as historical imports accumulate.
- Stage 7 follow-up: push country/active/year/effective-window predicates into SQL where semantics permit; select only response-required columns; preserve deterministic ordering and built-in 2025 fallback/expiry semantics; add fixture-based query-result assertions and query-volume/latency baselines at defined data-volume thresholds. Do not optimize before tests pin the current legal-date semantics.
- The two reads are independent and run under `Promise.all`, not one shared database snapshot. This records a consistency boundary, not a proven defect: Stage 7 must decide whether holiday rules and annual schedules require one coherent snapshot for a page render and, if so, implement/test that explicitly.

### 53.2 Bootstrap and audited list read consistency

- `lib/calendar-bootstrap.ts:getCalendarBootstrap` concurrently calls `getCalendarSettingsWithAudit` and `listVisibleCustomFestivals`; each service opens its own transaction and writes its own read audit event. The settings/festival pair is therefore not one shared transaction snapshot. This is consistent with the previously recorded §50 boundary and remains a Stage 7 consistency decision.
- Admin festival pagination helpers perform a count query followed by a page query; their audited wrappers pass the same transaction executor and append the audit in that transaction. No explicit stronger isolation level is set at these call sites. Tests should assert result bounds and audit metadata, while any cross-statement snapshot guarantee must be separately specified rather than inferred from merely sharing a transaction.

### 53.3 Calendar version mutation serialization and audit boundary

- `lib/calendar-version-drizzle.ts` serializes annual schedule mutations with transaction-scoped advisory locks keyed by country/year and statutory-rule mutations with a country-level key. Activation paths re-read the candidate after acquiring the advisory lock before changing active rows; annual/statutory import paths update historical active/effective windows and insert the new version in one transaction.
- The reviewed rejected-mutation paths append a failure audit only after the mutation transaction has completed/rolled back, using a separate transaction. Successful mutation audit remains in the mutation transaction. This matches the existing fail-closed and rejected-operation audit design; do not collapse the separate rejection audit into the failed mutation transaction.
- `lib/security/calendar-audit.ts` enforces event-type/operation-key compatibility before inserting into the platform `AuthAuditEvent` table. It is a Calendar-domain adapter over the SSO-owned audit ledger, not a separate Calendar audit store.
- `lib/server/holiday-import.ts` performs YAML parsing and schema validation without DB or external network access; parsing is expected to occur before persistence transactions. The reviewed version mutation services accept already-validated document data and contain DB/advisory-lock/audit operations only.

### 53.4 Disposition

- Stage 1 G4: retain the existing query/service ownership map and do not change Calendar behavior or introduce a new shared package.
- Stage 7: optimize projection/filtering, define snapshot expectations, and add growth/latency evidence without changing legal-date semantics.
- Stage 10: include representative history-volume and query-performance checks in integration/security acceptance.
- This review does not close any of the 13 `REVIEW_REQUIRED` ownership assets, the logger-owner blocker, route-level HTTP acceptance, or the broader 24-table/225-column runtime statement map. It does not authorize workspace creation, source moves, database splitting or deployment changes.



## 54. SSO account-page audit, login-failure telemetry and recovery-code lifecycle (2026-12-28)

**Audited baseline:** `15be84cbcf1dcf91a55ff0361f7df9e6a7e3058a`. This bounded review maps the account-page audit helper, failed-login audit helper, OPAQUE recovery-registration challenge service, recovery-code consumption and issuance services, their direct route caller, and named PostgreSQL integration tests. Source blob SHAs are recorded in `reviewAudit.ssoRecoveryCodeAndTelemetryCrosswalk.sourceBlobs`. This section extends—not replaces—the prior password-reset, recovery-completion and route-acceptance maps.

### 54.1 Account-page and failed-login audit semantics

- `recordAccountPageAccess` opens a transaction, locks the owning `User` row, fails if the user no longer exists, and inserts `ACCOUNT_PAGE_ACCESSED` with the current session/device binding and operation key. The named integration suite verifies the exact audit metadata and bindings, missing-user rejection without a success event, and fail-closed behavior when audit insertion is fault-injected.
- `recordLoginFailure` inserts `LOGIN_FAILURE/FAILURE` in its own transaction and returns the inserted event ID. It catches persistence errors, logs only a generic message plus error class, and returns null so the generic authentication response and account-enumeration resistance are not changed. No dedicated named test for this audit-failure branch was identified in the reviewed test inventory.
- The login-failure helper is therefore an explicit best-effort telemetry boundary, unlike account-page access and protected state transitions that fail closed on audit-write failure. Stage 2/8 must classify whether this exception is permitted by the platform audit completeness policy, specify monitoring/alerting for dropped failure events, and add tests for both persistence success and failure. Do not silently generalize its catch-and-continue behavior to other audit events.

### 54.2 OPAQUE recovery-registration challenge

- `startOpaqueRecoveryRegistration` first performs a narrow, unlocked recovery-owner lookup, then opens a transaction and revalidates under the ordered `User → UserCredential → OpaqueAccountRecovery → OpaqueRecoveryRegistrationChallenge` lock sequence.
- It requires an OPAQUE credential with record/key ID, a factor-verified and unexpired recovery at the current credential version, consumes any prior outstanding challenge for that recovery, creates a five-minute challenge bound to user/recovery/credential version, and appends `OPAQUE_RECOVERY_REGISTRATION_STARTED` in the same transaction.
- The named PostgreSQL suite verifies owner/version binding, operation-key audit, replacement of the previous pending challenge, rejection before factor verification/after expiry/stale version, and concurrent starts leaving exactly one pending challenge. These are service/DB assertions, not direct HTTP status/body/header acceptance.

### 54.3 Recovery-code consumption and issuance

- `consumeOpaqueRecoveryCode` hashes the submitted code before opening its transaction; then locks `User → UserCredential → OpaqueAccountRecovery → OpaqueRecoveryCode`, checks OPAQUE credential/version and recovery state/expiry, conditionally consumes one unrevoked digest, advances recovery to `FACTOR_VERIFIED`, and writes `OPAQUE_RECOVERY_CODE_CONSUMED` in the same transaction. The transaction uses PostgreSQL `clock_timestamp()` and guarded `UPDATE … RETURNING` to enforce a single winner.
- `replaceOpaqueRecoveryCodeSet` locks `User → UserCredential`, checks the existing set for INITIAL/ROTATE semantics, invokes the caller-supplied fresh-proof callback on the same transaction, generates ten codes and stores only their hashes, revokes the prior unconsumed set on rotation, and appends the create/rotate audit atomically. The direct caller is `POST /api/account/opaque-recovery-codes`.
- That route consumes the encrypted OPAQUE login state and runs OPAQUE `finishLogin` inside the transaction callback before the code-set mutation commits. This preserves one-time state consumption and proof/code-set atomicity, but it also holds the user/credential locks during cryptographic proof processing. It is not evidence of external HTTP inside a transaction; Stage 2/8 should measure lock duration and preserve replay protection if this execution boundary is ever redesigned.
- Named PostgreSQL tests cover ten unique codes with digest-only persistence, no silent INITIAL recreation, atomic ROTATE revocation/replacement, stale credential and failed-proof rejection, one-winner concurrent proof use, and audit-failure rollback. The recovery-registration suite also exercises code consumption before registration challenge issuance.
- The route appears in the opt-in multi-route HTTP suite, but that suite is not enabled in always-on Shared CI. The route therefore remains HTTP_ACCEPTANCE_OPEN; service/DB tests and opt-in path inventory do not establish always-on HTTP acceptance.

### 54.4 Ownership and acceptance disposition

- The reviewed helpers and tables remain SSO-owned: `User`, `UserCredential`, `OpaqueAccountRecovery`, `OpaqueRecoveryRegistrationChallenge`, `OpaqueRecoveryCode`, and `AuthAuditEvent`; recovery-code proof also consumes `OpaqueLoginState` through the existing service boundary.
- Stage 2/8: classify best-effort `LOGIN_FAILURE` telemetry under platform audit completeness; add a fault-injected login-audit test; measure OPAQUE proof callback transaction/lock duration; retain the same-transaction one-time proof and code issuance semantics unless a separately tested design proves equivalent replay resistance.
- G4: retain the direct `POST /api/account/opaque-recovery-codes` HTTP gap in the unified 31-route acceptance inventory. Do not mark its opt-in suite as executed by Shared CI.
- This is evidence-only. No runtime, schema, migration, test behavior, workspace, CI workflow, database, key file or deployment target was changed or executed. It does not close any of the 13 `REVIEW_REQUIRED` assets, the logger-owner blocker, full 24-table/225-column statement mapping, transitive transaction/helper graph or route-level HTTP acceptance.


## 55. Audit evidence correction and OPAQUE recovery completion logical-reference/lock-order acceptance (2026-12-28)

**Correction to §54.1:** The initial bounded test-name scan missed `tests/login-failure-audit.integration.test.ts`. Direct inspection confirms two PostgreSQL integration cases: (1) legacy and OPAQUE failure events are persisted with method/reason metadata and without account identifiers; (2) an injected `AuthAuditEvent` insert failure is swallowed by `recordLoginFailure`, returns `null`, and leaves no event row. Therefore the best-effort telemetry behavior is explicitly fault-injection tested. §54's statement that no dedicated named failure-path test was identified is superseded by this correction. The policy classification/monitoring question remains open; the missing-test gap is closed by existing evidence, not by a new test.

### 55.1 Recovery completion statement and logical-reference safeguards

- `completeOpaqueAccountRecovery` first reads the challenge's candidate owner/recovery IDs, then locks `User → UserCredential → PasswordResetToken rows → OpaqueAccountRecovery → OpaqueRecoveryRegistrationChallenge`; it validates OPAQUE scheme/material, current credential version, factor-verified/unexpired recovery, and an unconsumed, unexpired challenge bound to the same owner and recovery.
- It then locks dependent rows in a deterministic sequence before mutation: recovery tokens, recovery codes, devices, sessions, pending device-enrollment challenges, secure channels, recovery challenges, OPAQUE login states, OPAQUE registration challenges and OPAQUE recovery-registration challenges. It updates the credential with a version-guarded CAS, completes the selected recovery, consumes/revokes sibling recovery artifacts, deletes legacy password-reset tokens, revokes sessions/devices/channels/challenges and consumes pending OPAQUE state, then writes `OPAQUE_ACCOUNT_RECOVERY_COMPLETED` in the same transaction.
- The service intentionally enforces challenge→recovery owner equality in application SQL rather than a physical FK. Tests explicitly mutate a challenge to reference another user's recovery and verify rejection without credential/recovery mutation; they also test dangling recovery and missing credential references. This is concrete Stage 3/4 evidence for logical-reference enforcement, but does not close the full schema-wide reference inventory.
- The completion suite includes a lock-order regression test: it holds an `AuthDevice` row lock, starts recovery completion, observes it waiting for the device lock, and verifies the corresponding `AuthSession` remains unlocked. This tests the documented device→session ordering and avoids claiming lock order solely from source inspection.
- The same suite tests concurrent finish single-use, credential-version advancement, audit cardinality, stale/expired/unsupported challenge rejection, and rollback of all mutations when either session revocation or audit persistence is fault-injected.
- Recovery-code consumption suite separately verifies owner mismatch, malformed/stale code, replay rejection, concurrent one-winner consumption, and rollback of both code consumption and recovery factor transition when audit insertion fails.

### 55.2 Disposition

- Correct the §54.1 evidence interpretation: LOGIN_FAILURE best-effort audit failure is tested; its policy status still requires Stage 2/8 classification under platform audit completeness.
- Stage 3/4: add the challenge→recovery owner invariant and its no-physical-FK test to the unified logical-reference inventory; do not infer that every logical reference is covered.
- Stage 2/8: retain deterministic dependent-row lock ordering and single-use revocation semantics; preserve the lock-order regression test and evaluate lock duration only with representative measurement.
- Stage 1 G4: this service/DB evidence does not substitute for the direct HTTP acceptance of the recovery-finish and recovery-code routes. Their route-level status/body/header/session behavior remains open.
- Evidence-only; no runtime/schema/migration/test/CI/workspace/DB/key-file/deployment changes or execution.


## 56. SSO authentication persistence and OPAQUE login execution-boundary follow-up (2026-12-28)

### 56.1 Revocation statements and lock boundaries

- Reviewed `lib/security/auth-persistence.ts` at blob `17ba2e6b0cb064f8a77ad8eed224719b8f578148`.
- Device-scoped revocation locks the device first, then locks its sessions in primary-key order, pending enrollment challenges, active secure channels and pending recovery challenges. It revokes the dependent state and appends `DEVICE_REVOKED` in the same transaction.
- User-wide revocation uses the User row as the serialization point, then locks sessions, enrollment challenges, secure channels and recovery challenges in deterministic ID order. It revokes these artifacts inside the caller transaction but does not append an independent audit event; the enclosing credential-change/recovery operation owns the overall audit outcome.
- Single-session revocation locks the session first, then dependent enrollment challenges, secure channels and recovery challenges. A `LOGOUT` event is appended only when the caller explicitly passes the `LOGOUT` event type. Automatic expiry/credential-version cleanup must not be silently equated with user-initiated logout; its audit semantics remain a Stage 2/8 catalog decision.
- `completeRecoveryWithChallenge` locks User → UserCredential → AuthDevice → AuthSession → RecoveryChallenge, conditionally consumes the challenge using PostgreSQL `clock_timestamp()` and an expiry/session predicate, and then invokes its injected callback. The previously bounded 31-route review found its callback use in integration tests and no production Route Handler caller in that reviewed scope; this is not a claim about every possible repository reference.

### 56.2 OPAQUE login and encrypted state

- Reviewed `login-audit.ts`, `opaque-login.ts`, and `opaque-login-state.ts` at the source blob SHAs recorded in `reviewAudit.ssoAuthPersistenceAndOpaqueLoginExecutionBoundary`.
- `recordLoginFailure` catches persistence errors and returns `null` to preserve generic authentication behavior. §55 already corrected the evidence: the PostgreSQL integration suite explicitly tests both metadata privacy and injected audit-insert failure. The remaining question is policy classification/monitoring, not missing test coverage.
- `completeOpaqueLogin` consumes the one-time state before protocol verification, checks the credential-version snapshot, validates the bounded protocol session key, and only then creates the application session. The OPAQUE protocol session key is not the application session token.
- `persistOpaqueLoginState` performs DEK generation/wrapping and encryption before the database transaction; the transaction then locks User → UserCredential, revalidates OPAQUE scheme/version/key binding, computes expiry from PostgreSQL time, prunes eligible rows, inserts the encrypted envelope and appends the challenge-issued audit atomically.
- `consumeOpaqueLoginState` claims the row using a conditional update and PostgreSQL time, then unwraps/decrypts through the supplied executor. If invoked with an already-open `DatabaseTransaction`, unwrap/decryption execute while that outer transaction remains open. The production caller and transaction scope must be reconstructed before classifying this as a runtime lock-duration issue; no timing measurement was performed.

### 56.3 KEK rotation boundary and disposition

- `startAuthKeyRotation` is only a guarded intent-creation operation: it locks old/new KEK metadata in sorted ID order, checks purposes/statuses and existing active rotations, then inserts a `PREPARING` intent under SERIALIZABLE isolation.
- This does not implement global write quiescence, crash recovery, persistent envelope reference scanning, online rewrap, reconciliation or retirement approval/execution. The existing KEK runbook limitation remains authoritative; do not run rotation or manually remove old KEKs.
- Stage 2/8 receives the automatic-session-revocation audit classification, LOGIN_FAILURE telemetry policy classification and any measured OPAQUE transaction-duration work. Stage 3/4 receives the ownership/version predicates and no-FK logical-reference mapping. Stage 1 G4 retains direct HTTP acceptance and full transaction/helper graph as open work.
- Evidence-only. No runtime/schema/migration/test behavior/workspace/CI workflow/database/key-file/deployment changes or execution. This five-file review does not close the full 24-table/225-column map, all 31 Route Handler HTTP acceptance items, the transitive transaction/helper graph, the 13 `REVIEW_REQUIRED` assets or the logger-owner blocker.


## 57. OPAQUE login production caller and database executor boundary correction (2026-12-28)

- Directly traced the OPAQUE login start and finish Route Handlers at the source blob SHAs recorded in reviewAudit.opaqueLoginProductionCallerBoundary.
- The finish route supplies the shared drizzleDb Database instance to consumeOpaqueLoginState, not a DatabaseTransaction. The conditional one-time UPDATE, subsequent SELECT, PostgreSQL clock read, KEK unwrap and AES-GCM decrypt therefore run through the database instance without an enclosing transaction in this production caller. The claim UPDATE commits independently before unwrap/decrypt. This corrects the conditional transaction-scope concern in §56.2 for the actual production path; no runtime timing measurement was made.
- completeOpaqueLogin awaits state claim/decryption, validates the stored credential-version snapshot, calls the OPAQUE protocol finish, then calls session creation. The protocol finish is not inside a database transaction.
- createOpaqueAuthSession generates the application token and reads expiry before persistOpaqueAuthSession opens its own transaction. That transaction locks User, revalidates OPAQUE scheme/version/key/record, inserts AuthSession and LOGIN_SUCCESS audit atomically. The HttpOnly cookie is written only after persistence succeeds.
- The start route likewise supplies the Database instance to persistOpaqueLoginState; DEK wrapping/encryption precedes its internal transaction, which locks User → UserCredential, revalidates the credential binding, inserts encrypted state and writes challenge-issued audit atomically.
- This establishes the production executor boundary, not HTTP acceptance. The existing normal Shared CI suite still does not prove enabled OPAQUE login start/finish status/body/no-store/cookie/DB outcomes. Keep those direct Route Handler acceptance items OPEN.
- Preserve one-time claim-before-finish semantics: failed protocol verification intentionally consumes the challenge. Preserve credential-version revalidation and atomic Session + LOGIN_SUCCESS persistence. Evidence-only; no runtime/schema/migration/test behavior/CI/database/key-file/deployment changes.


## 58. Drizzle schema and drizzle-zod persistence-validator boundary review (2026-12-28)

- Reviewed the seven Drizzle table modules, enum declarations, single schema export, drizzle-zod validator module and validator test at the exact source blob SHAs recorded in `reviewAudit.drizzleZodPersistenceValidatorBoundary`.
- The seven table modules declare the 24 current tables across auth-core (5), auth-keys (2), auth-recovery (4), auth-security (4), Calendar (5), OPAQUE login/registration state (2) and password-reset (2). The shared schema index exports all seven modules and the ten PostgreSQL enum declarations. This is source-level declaration inventory, not independent live-catalog parity proof.
- `validators.ts` exports one select, insert and update schema for each of the 24 tables (72 named schemas). Its module comment explicitly defines them as trusted server-side persistence-row validators, not HTTP DTOs; route handlers must continue using strict, purpose-specific Zod contracts.
- Insert/update schemas omit service-owned identity, ownership, lifecycle, credential, token and audit fields. The test demonstrates that user role/passwordHash and Calendar owner/scope fields are stripped, and that password-reset token and audit-event insert validators accept an empty object after all service-owned fields are omitted. This is intentional boundary behavior in the reviewed code, not evidence that these schemas are suitable for API request validation or direct generic inserts.
- The current validator test asserts the 24×3 export counts and exercises representative User, CalendarSettings, CustomFestival, PasswordResetToken and AuthAuditEvent cases. It does not individually assert the field allowlist, strictness, cross-field invariants or business semantics for every table's select/insert/update schemas. It also does not establish which production call sites consume these validators; that usage/call-graph review remains open.
- The source declarations include selected SQL invariants such as UserCredential OPAQUE record/key pairing, AuthSession device-owner consistency, DeviceEnrollmentChallenge status/hash/origin checks, key-rotation purpose/distinct-key checks, recovery state/hash/version checks, Calendar date/version/year checks and PasswordResetEmailControl singleton/counter checks. This review did not compare every declared column/default/index/predicate/check against a fresh PostgreSQL catalog; the catalog manifest and no-FK/no-trigger acceptance remain separate evidence gates.
- Stage 1 G4 disposition: retain the explicit separation between persistence validators and strict HTTP DTO schemas; do not route request bodies through generic drizzle-zod insert/update schemas. Before claiming full validator coverage, trace all validator imports/call sites and add table-by-table positive/negative assertions for intended writable fields and server-owned-field stripping. Preserve catalog-level verification as a separate gate.
- Evidence-only. No application/runtime/schema/migration/test behavior/CI/workspace/database/key-file/deployment changes or execution. This review does not close the 24-table/225-column CRUD map, complete live catalog parity, all 31 Route Handler HTTP acceptance items, transitive transaction/helper graph, 13 `REVIEW_REQUIRED` assets or logger-owner blocker.


## 59. Drizzle-zod production call-site and runtime-boundary audit (2026-12-28)

- Audited the complete recursive Git tree at commit `a48198a984e0a274b0f39ad82dca8d7ccd7a4ce3` (tree `fcf83c7aa34b085b052615dd7a34ec812f364fd1`; 475 tracked blobs; not truncated), then inspected all 31 `app/api/**/route.ts` files and all 71 TypeScript/TSX source files under `lib/` for imports/references to `lib/db/schema/validators.ts` and its generated schema exports.
- No Route Handler or `lib/` production source imports or references the generated drizzle-zod validators. The only confirmed importer in the inspected TypeScript test inventory is `tests/drizzle-zod-schema.test.ts`, which checks export counts and five representative groups of parse/strip behavior. `package.json` includes this test in `test:unit` and declares `drizzle-zod@0.8.3`; it does not declare a package export for the validators module.
- Therefore, the 72 schemas are currently declared and unit-tested as a standalone persistence-validator module, but there is no evidence in the audited production Route Handler/library source that they participate in runtime persistence reads/writes. Do not describe them as an enforced production-wide validation layer. This does not mean production validation is absent: routes and services have separate schema/explicit validation paths that require their own review.
- The negative call-site finding is scoped to the audited commit's 31 Route Handlers and 71 `lib/` TS/TSX files and the inspected test inventory; it is not a whole-repository semantic proof against computed/dynamic loading or non-TypeScript entrypoints.
- G4 disposition: classify `lib/db/schema/validators.ts` as currently standalone/test-consumed until a deliberate, reviewed production integration is designed. Do not mechanically wire generic drizzle-zod schemas into Route Handler request parsing or generic database writes. Any future integration must identify the owning persistence service, preserve server-owned-field derivation and business invariants, and retain strict endpoint DTOs as a separate boundary.
- No code/runtime/schema/migration/test behavior/CI/workspace/database/key-file/deployment changes or execution. The validator call-site review does not close table-by-table schema assertion coverage, 24-table/225-column CRUD mapping, live catalog parity, Route Handler HTTP acceptance, or the remaining G4 blockers.


## 60. Schema-column inventory versus service-property scan reconciliation (2026-12-28)

- Reconciled the existing 24-table/225-column Drizzle declaration inventory with the positive property-reference observations in the bounded 20-service-file scan. The inventory and scan are source artifacts, not a live PostgreSQL catalog dump.
- The mechanical comparison finds 71 of 225 declared columns without a matching property observation in that bounded scan. Three tables have every declared column represented in the scan: `AuthRateLimit`, `OpaqueLoginState` and `PasswordResetEmailControl`. The remaining 21 tables have at least one unobserved column. This is a scan-coverage signal only; it is not evidence that those columns are unused, orphaned or safe to remove.
- The unobserved set includes fields with plausible non-property paths: database-generated timestamps/defaults; fields read or written through tagged/raw SQL; whole-row `select()`/`returning()` paths; and data not exercised by the particular service files in the scan. The existing raw-SQL/whole-row/query-pattern audits independently establish several such paths. For example, Calendar year/admin paths read whole `ChinaFestival`, `StatutoryRuleSet` and `AnnualHolidaySchedule` rows; SSO revocation paths only cover a subset of `SecureChannel` fields, while other secure-channel lifecycle/traffic fields require their owning production paths to be located and mapped.
- Table-level triage details are stored in `reviewAudit.schemaUsageGapTriage`, including per-table declared count, observed count and exact columns not observed by the bounded scan. The comparison is intentionally reproducible from `schemaColumnInventory` and `serviceFieldUsageAudit` rather than treating the 71 names as a new authoritative CRUD map.
- Acceptance: for each unobserved column, classify it only after joining (1) schema/default/check/index declaration, (2) explicit Drizzle projection and tagged SQL read/write/filter/lock evidence, (3) whole-row and returning() caller reachability, (4) route/service/maintenance/test DB before-after assertions, and (5) ownership and lifecycle purpose. Do not infer unused columns from a negative grep/property scan, and do not narrow projections or alter schema in this evidence pass.
- No application/runtime/schema/migration/test behavior/CI/workspace/database/key-file/deployment changes or execution. This reconciliation remains PARTIAL and does not close 24-table/225-column CRUD mapping, fresh catalog parity, transaction/helper graph, Route Handler HTTP acceptance, 13 `REVIEW_REQUIRED` assets or logger-owner blocker.


## 61. SecureChannel schema-to-lifecycle evidence follow-up (2026-12-28)

### 61.1 Declared persistence contract

- Reviewed `lib/db/schema/auth-security.ts` at blob `2459624d3769b4dbf888100ac9012f14cf8169f2`. `SecureChannel` declares 17 columns: `id`, `userId`, `sessionId`, `deviceId`, `keyVersion`, `wrappedTrafficKeys`, `noncePrefixClient`, `noncePrefixServer`, `status`, `policyVersion`, `requestCount`, `bytesClientToServer`, `bytesServerToClient`, `lastActivityAt`, `expiresAt`, `revokedAt` and `createdAt`.
- The declaration has a primary key and three lookup indexes keyed by session/status/expiry, device/status/expiry and user/status/expiry. This source inspection is not a fresh PostgreSQL catalog comparison and does not establish runtime enforcement beyond the declared schema.

### 61.2 Production statement evidence

- Reviewed `lib/security/auth-persistence.ts` at blob `17ba2e6b0cb064f8a77ad8eed224719b8f578148`. The inspected device-, user- and session-scoped revocation paths select and lock matching SecureChannel IDs in deterministic order, then update only `status` and `revokedAt`; predicates use owner/session/device IDs, status in ACTIVE/ROTATION_REQUIRED and null revokedAt.
- In these production statements, the other channel fields are not projected or mutated. This is expected for revocation and is not evidence that the remaining fields are unused.
- The recursive tree contains no separately named `lib/security/secure-channel.ts` path. This path-name observation does not rule out implementation under another module or a non-obvious helper; the full transitive production caller inventory remains open.

### 61.3 Integration-test evidence and unresolved lifecycle

- Reviewed `tests/auth-persistence.integration.test.ts` at blob `1679b1ed51b4c3149ead0f156610daba5ac3ffa6`. The suite creates SecureChannel fixtures with key version, wrapped traffic keys, nonce prefixes and expiry; it reads rows back to assert revocation behavior, owner scoping and rollback. The test fixtures therefore prove those columns are required by the current insert shape and support revocation tests, not that the cryptographic channel lifecycle is implemented.
- No evidence in the reviewed production revocation statements or this integration suite establishes the owning path for key creation/wrapping, nonce allocation and uniqueness, policy-version negotiation, request/byte counter updates, last-activity updates, expiry enforcement/cleanup, or key rotation/re-wrap. These remain unassigned evidence questions, not confirmed missing features or defects.
- Column disposition: identity/ownership and status/revocation/expiry fields have partial production lifecycle evidence; key material, nonce prefixes, policy/counter/activity fields have schema and fixture evidence but no located production lifecycle caller in this bounded review; createdAt is database-defaulted in the declaration. No field is classified unused.

### 61.4 Required follow-up and constraints

- Continue tracing all production imports/callers and tagged/raw SQL touching SecureChannel; identify whether the secure-channel protocol is intentionally dormant/prototype-only or has an implementation owner outside the reviewed paths.
- If the feature is active or intended for Stage 2/8, define and test key/nonce lifecycle, replay and counter semantics, policy-version compatibility, expiry/revocation races, and audit behavior before enabling it. If intentionally dormant, record the explicit product disposition at the owning stage rather than deleting columns during G4.
- Preserve deterministic lock order and same-transaction revocation semantics already evidenced in `auth-persistence.ts`. Do not change schema, projection, retention or lifecycle behavior based on this partial review.
- Evidence-only: no runtime/schema/migration/test behavior/CI/workspace/database/key-file/deployment changes or execution. This does not close the 24-table/225-column CRUD map, live catalog parity, full transaction/helper graph, 31 Route Handler HTTP acceptance, 13 `REVIEW_REQUIRED` assets or logger-owner blocker.


## 62. Calendar version-history schema-to-lifecycle evidence (2026-12-28)

### 62.1 Sources and declared fields

- Reviewed `lib/db/schema/calendar.ts` blob `265a74c174d80f53e2e0f1833abb035991380800`, `lib/calendar-version-drizzle.ts` blob `b911aa90709714b6f1adf989951d9f1333cd3b6c`, `lib/holiday-data.ts` blob `609039c024fe9b7a54bf9bb1f20de5ffa4d375bd`, `lib/holiday-history.ts` blob `27de7f762bea55056f03cebbe522ae4c1946c981`, and `tests/calendar-data.integration.test.ts` blob `3650948ead3cdc8be11d67d7d1b4a2771afc4fb7`.
- `AnnualHolidaySchedule` declares 13 columns: id, country, schemaVersion, year, version, title, notice, holidayPeriods, makeupWorkdays, sourceYaml, isActive, importedById, createdAt.
- `StatutoryRuleSet` declares 13 columns: id, country, schemaVersion, version, title, legalBasis, effectiveFrom, effectiveTo, rules, sourceYaml, isActive, importedById, createdAt. Both tables have PK, country/version uniqueness, domain lookup indexes and check constraints; AnnualHolidaySchedule additionally has country/year/version uniqueness, country/year/isActive index and 1900–2100 year check. StatutoryRuleSet has country/isActive/effectiveFrom index and effective date range check.

### 62.2 Annual schedule production lifecycle

- Import locks/rechecks the administrator User row, takes a transaction-scoped advisory lock keyed by country/year, deactivates the prior active schedule for that country/year, inserts the new version and appends `ANNUAL_SCHEDULE_IMPORTED` in the same transaction.
- Insert mapping: document country/schemaVersion/year/version/title/notice/holidayPeriods/makeupWorkdays; exact source YAML is stored in sourceYaml; importedById is set to the authenticated admin; id is generated by the service; isActive is set true; createdAt uses the database default.
- Activation reads candidate and rereads after the advisory lock, deactivates the other active row for that country/year if activating, updates isActive and writes audit in the same transaction. Delete selects year, locks the same country/year key, deletes only CN row and writes audit atomically. Rejected/not-found outcomes are recorded in a separate audit transaction after the mutation transaction.
- Calendar read path selects all columns for all CN schedule history ordered by createdAt, then finds the active row for requested year. It validates schemaVersion/country/year/version/title/notice/holidayPeriods/makeupWorkdays using `annualScheduleDocumentSchema`; response derives publishedAt/documentNo/sourceUrl from notice and returns holidayPeriods/makeupWorkdays.
- Admin history mapper consumes id/title/version/createdAt/isActive/country/schemaVersion/year/notice/holidayPeriods/makeupWorkdays/sourceYaml; sourceYaml is returned as source details. importedById is set on insert, but no admin history projection of that actor was located in this bounded review.
- named integration evidence: concurrent imports and activations preserve one active version per country/year; foreign-country rows cannot be mutated by CN operations; non-admin direct service calls reject; missing targets emit bounded failure audit; mutation audit facts are asserted in the same transaction. These are service/DB tests, not direct HTTP route tests.

### 62.3 Statutory rule-set production lifecycle

- Import locks/rechecks administrator, takes transaction-scoped advisory lock by country, reads all active rows for the country, adjusts active timeline intervals (deactivate same start, close a prior overlapping interval to previous day, deactivate later rows covered by incoming interval), inserts new rule version and appends `STATUTORY_RULE_SET_IMPORTED` in the same transaction.
- Insert mapping: country/schemaVersion/version/title/legalBasis/rules, effectiveFrom/effectiveTo derived from legalBasis dates, exact source YAML stored in sourceYaml, importedById set to authenticated admin, generated id, isActive true, createdAt database default.
- Activation rereads candidate after country lock; if activating, finds active overlapping intervals and deactivates them, updates isActive and writes audit atomically. Delete is country-scoped and audit-atomic; rejected/not-found outcomes are separately audited after mutation transaction.
- Calendar read path selects all CN rows ordered by effectiveFrom and createdAt, filters isActive and effective-date overlap in application code, validates schemaVersion/country/version/title/legalBasis/rules and checks the effectiveFrom column equals legalBasis.effectiveFrom. Built-in fallback is used only under the existing documented future/no-import conditions.
- Admin history mapper consumes id/title/version/createdAt/isActive/country/schemaVersion/effectiveFrom/legalBasis/rules/sourceYaml; sourceYaml is returned in source details. effectiveTo is included in the row type and is used by interval mutation and calendar output; importedById is set at insert but no actor projection was located in this bounded review.
- named integration evidence: concurrent imports and activations serialize the effective timeline; foreign-country rows remain unchanged; non-admin direct service calls reject; missing-target operations emit failure audit; import/activate/deactivate/delete audit facts and actor session/device metadata are asserted. Direct Route Handler HTTP acceptance remains open.

### 62.4 Field disposition and unresolved acceptance

- The prior property-name scan listed AnnualHolidaySchedule fields schemaVersion/title/notice/holidayPeriods/makeupWorkdays/sourceYaml/importedById and StatutoryRuleSet fields schemaVersion/title/legalBasis/rules/sourceYaml/importedById as unobserved. This follow-up locates production and test consumers for all except an explicit read/projection of importedById; that field is written as the logical admin actor reference on import. Do not interpret a write-only actor field as unused without resolving its retention/audit/product purpose.
- createdAt is database-defaulted and used for stable history ordering/importedAt display. isActive and effective dates drive activation and filtering; the remaining document fields participate in validation, output, or history details.
- The two read helpers currently load full history rows and filter/project in application memory. This confirms the prior query-growth concern; it does not by itself prove a correctness defect. Stage 7 should benchmark representative history volume and only then consider SQL predicate pushdown/narrow projection while preserving built-in fallback and effective interval semantics.
- No fresh PostgreSQL catalog parity, HTTP-level status/body/cookie tests, or independent per-method audit-failure injection was performed here. Existing integration suite proves service/DB scenarios only.
- Evidence-only: no runtime/schema/migration/test behavior/CI/workspace/database/key-file/deployment changes or execution. Does not close full 24-table/225-column CRUD map, live catalog parity, full transaction/helper graph, 31 Route Handler HTTP acceptance, 13 REVIEW_REQUIRED assets or logger-owner blocker.


### 63. OPAQUE account recovery and recovery-registration challenge lifecycle

#### 63.1 Persistence ownership and logical references

- `OpaqueAccountRecovery` declares 12 columns: id, userId, credentialVersion, status, expiresAt, emailVerifiedAt, factorVerifiedAt, completedAt, revokedAt, createdAt, updatedAt. It has a user/id composite unique index, expiry/status and user/status/expiry indexes, nonnegative credentialVersion check, and a partial unique index allowing one active recovery per user across PENDING_EMAIL, EMAIL_VERIFIED, FACTOR_VERIFIED, CREDENTIAL_PREPARED. No physical FK is declared.
- `OpaqueRecoveryRegistrationChallenge` declares 7 columns: id, userId, recoveryId, credentialVersion, expiresAt, consumedAt, createdAt. Its logical user/recovery references are revalidated by production services; it has one unconsumed challenge per recovery partial unique index, expiry/consumption and owner/recovery lookup indexes, and a nonnegative credentialVersion check. No physical FK is declared.
- `OpaqueAccountRecoveryToken` stores a 64-character lowercase SHA-256 digest, not the raw email token; token digest and recoveryId are unique. `OpaqueRecoveryCode` stores code hashes and consumption/revocation references. The review did not treat these adjacent tables as part of the two target table column count.

#### 63.2 Production lifecycle and concurrency boundaries

- Email recovery start locks User then UserCredential, validates an existing OPAQUE credential, revokes prior active recovery rows, creates the PENDING_EMAIL recovery and token digest, and appends OPAQUE_ACCOUNT_RECOVERY_STARTED in the same transaction. Raw token is returned to the caller for delivery; email sending is outside the database transaction.
- Email confirmation first resolves the token digest, then in a transaction locks User -> UserCredential -> Recovery -> Token, rechecks owner/credential version/status/expiry, conditionally consumes the token, advances to EMAIL_VERIFIED, and appends the success audit atomically.
- Recovery-code consumption locks User -> UserCredential -> Recovery -> matching RecoveryCode, checks the credential version and expiry, consumes the code and advances to FACTOR_VERIFIED with same-transaction audit. The code hash is derived before entering the transaction; rejected diagnostics use fixed reason codes and do not log the submitted code or digest.
- Recovery registration start resolves the recovery owner without a lock, then locks/revalidates User -> UserCredential -> Recovery -> existing unconsumed Challenge. It consumes prior outstanding challenges, creates a five-minute challenge bound to user/recovery/credentialVersion, and appends OPAQUE_RECOVERY_REGISTRATION_STARTED in the same transaction. Concurrent-start integration coverage asserts that exactly one challenge remains unconsumed.
- The HTTP start route calls the database challenge transaction first and invokes `withOpaqueServer(...createRegistrationResponse...)` only after that transaction commits. This correctly keeps OPAQUE cryptographic work outside the DB transaction. It also means the challenge and STARTED audit can persist if OPAQUE response generation or HTTP delivery subsequently fails; this review records the audit event as challenge issuance/transaction creation evidence, not proof that the client received a response. The semantic distinction and cleanup/retry behavior remain an explicit review item, not a confirmed defect.
- Completion locks/revalidates User -> UserCredential -> Recovery -> Challenge, then locks dependent recovery tokens/codes and authorization artifacts in deterministic order. It conditionally replaces the OPAQUE record and increments credentialVersion, marks the recovery COMPLETED, consumes outstanding recovery challenges/tokens, revokes remaining active recoveries, recovery codes, password reset tokens, sessions, pending device-enrollment challenges, secure channels, devices, legacy recovery challenges, OPAQUE login states and OPAQUE registration challenges, then writes OPAQUE_ACCOUNT_RECOVERY_COMPLETED in the same transaction. It does not create a new session.

#### 63.3 Test evidence and remaining acceptance

- Named PostgreSQL integration suites cover token-digest-only persistence, audit rollback, single-use/expired/stale email confirmation, concurrent email confirmation and recovery starts, challenge owner/version binding, replacement of prior outstanding challenge, pre-factor/expired/stale-version rejection, concurrent challenge starts, completion single-use under concurrent submissions, cross-owner/dangling logical references, expired challenge/stale credential/unsupported key ID rejection, deterministic device-before-session locking, and rollback when downstream persistence/audit fails.
- The reviewed evidence is service/DB integration coverage. No direct HTTP Route Handler acceptance suite was located for the recovery start, email confirmation, verify-code, registration-start or registration-finish routes; status/body/no-store/rate-limit/network failure behavior and response-delivery semantics remain open.
- Challenge issuance audit is committed before OPAQUE response generation in the route. Decide whether the event name/meaning intentionally represents durable challenge issuance, or whether a separate response-generation/delivery outcome is required; do not move OPAQUE cryptographic/network work inside the transaction.
- Bounded source review does not establish complete cross-service lock-order proof against every password-reset, device-revocation and credential mutation path, nor a full transaction-helper call graph. Continue lock-order and caller crosswalk review before G4 closure.
- Evidence-only: no runtime/schema/migration/test behavior/CI/workspace/database/key-file/deployment changes or execution. Does not close full 24-table/225-column CRUD map, fresh catalog parity, 31 Route Handler HTTP acceptance, 13 REVIEW_REQUIRED assets or logger-owner blocker.


## 64. Password reset, email-control and request-rate persistence CRUD/catalog crosswalk (2026-12-28)

**Audited source baseline:** `d35289e61b849ab460696170f2a698dab39efade`. This is a bounded continuation of GOV-DB-006. It closes a named statement/test crosswalk for the three operational-control/token tables below and their User/UserCredential/AuthAuditEvent dependencies; it does not close all 24 tables or promote audit outcome coverage.

### 64.1 AuthRateLimit — 4 columns

- Schema: `lib/db/schema/auth-security.ts` (schema inventory blob `2459624d3769b4dbf888100ac9012f14cf8169f2`); production service: `lib/auth-rate-limit.ts` blob `411c1fb03fe15f3fd687ae57919124d8f662b9f7`.
- The service hashes scope + normalized identifier into `key`; UPSERT inserts `key/count/windowStartedAt/updatedAt`, and conflict-update atomically increments or resets `count`, conditionally advances `windowStartedAt`, and updates `updatedAt`. RETURNING reads `count/windowStartedAt` for the allow/deny and retry calculation. A best-effort cleanup deletes rows selected by stale `updatedAt` only on the application DB every 100 consumed buckets.
- Field disposition: all four declared columns have production write/read/filter evidence. The cleanup is deliberately asynchronous and outside any caller-supplied transaction; failure is swallowed and does not change the request's atomic bucket result.
- Tests: `tests/auth-persistence.integration.test.ts` blob `1679b1ed51b4c3149ead0f156610daba5ac3ffa6` covers concurrent atomic increments, window expiry/reset and account-write rate limiting. The tests assert committed bucket count and request decisions.

### 64.2 PasswordResetEmailControl — 8 columns

- Schema: `lib/db/schema/password-reset.ts` blob `2357a4261a98e6412617f5495b63feecc756c2b5`; service: `lib/security/password-reset-email-control.ts` blob `ad8e432998d37417ac141b37043cfa4e8cac0967`.
- Both reservation and SMTP-outcome recording use a transaction that locks singleton `id=1`. Reservation reads `budgetWindowStartedAt/budgetCount/consecutiveFailures/circuitOpenedUntil/probeLeaseUntil/generation`; writes window/count/probe lease/updatedAt. Outcome recording reads generation/failure count and writes failure count, circuit-open deadline, probe lease, generation and updatedAt. `id` is the singleton selector; the database clock is read inside the transaction. The schema/database defaults provide the initial row timestamps and singleton/counter constraints.
- Field disposition: all eight columns have a located service lifecycle role; `id` is the singleton key, the six state fields are read/written by the locked state machine, and `updatedAt` is advanced on mutations.
- Tests: `tests/password-reset-email-control.integration.test.ts` blob `0d691e1aaa13158f0e258db4f6152987bafa4c60` verifies concurrent global budget reservation, one half-open probe, generation fencing against late SMTP outcomes, and fail-closed behavior when PostgreSQL is unavailable.
- External-I/O boundary: SMTP delivery is called by the Route Handler after reservation commits; delivery outcome is persisted in a separate transaction. No SMTP call is inside the reviewed DB transaction callbacks.

### 64.3 PasswordResetToken — 5 columns and credential dependencies

- Schema: `lib/db/schema/password-reset.ts` blob `2357a4261a98e6412617f5495b63feecc756c2b5`; reservation/cleanup service: `lib/security/password-reset.ts` blob `58165b320f13d3f93741ed1e907c9e15efc98c74`; consumption service: `lib/security/password-reset-consumption.ts` blob `a3e6fb8e81af2470c8cc61879cfb2514df334ef4`.
- Reservation conditionally updates `User.passwordResetRequestedAt` using PostgreSQL `clock_timestamp()` as the per-user cooldown serialization point, reads `UserCredential.authScheme`, deletes prior owner tokens, and inserts `PasswordResetToken(id,userId,tokenHash,expiresAt)`. The raw token is never stored. The `createdAt` column is supplied by its database default and has no explicit service write.
- Consumption locks `User → UserCredential → PasswordResetToken`, conditionally deletes by token id, owner, digest and database expiry, then either rejects unsupported OPAQUE scheme or updates `User.passwordHash`, upserts/increments `UserCredential.credentialVersion`, revokes dependent sessions in the caller transaction, deletes remaining owner tokens and inserts `PASSWORD_RESET_COMPLETED` in `AuthAuditEvent`. The candidate lookup in the HTTP handler is not the authorization boundary; the transactional conditional delete is.
- Field disposition: `id/userId/tokenHash/expiresAt` have production insert/read/filter/delete evidence; `createdAt` is database-defaulted. This is not a basis for classifying the field as unused.
- Tests: `tests/auth-persistence.integration.test.ts` blob `1679b1ed51b4c3149ead0f156610daba5ac3ffa6` covers owner-scoped cleanup, single-use consumption, cross-owner token transplant rejection, rollback after revocation failure, OPAQUE credential handling and concurrent cooldown reservation. `tests/password-credential-audit.integration.test.ts` blob `b2774b343656905f027f17c78f9e1c5ca7766e12` verifies reset audit success/version increment and rollback when audit persistence fails.

### 64.4 Operation/Audit Catalog crosswalk

- `POST /api/auth/forgot-password` maps to `calendar.auth.forgotpassword.post` and `PASSWORD_RESET_REQUESTED`; catalog evidence names the handler, request-audit helper and request-audit tests. The handler preserves a generic response for known/unknown accounts and records request audit separately from token/email reservation.
- `POST /api/auth/reset-password` maps to `calendar.auth.resetpassword.post` and `PASSWORD_RESET_COMPLETED`; the operation key is passed into audit metadata by the transactional consumption service.
- The current catalog contains 39 entries over 31 route paths. All 39 entries have `implementationStatus=verified` and `operationKeyPersisted=true`; all 39 still have `outcomeCoverageStatus=pending`. These are separate states: catalog presence/persisted operation keys are evidenced, but exhaustive success/denial/failure/rollback/replay outcome closure is not claimed.
- Route Handler source blobs: forgot-password `c5f43371e5e47b7fc5e903c676a8432f5ae29040`; reset-password `099aa3bea8049c6514e82cdf09c175c27eaf03e5`. Request audit test blob: `a2c7656198a46c93cf4d3ff5e24f9769a4f9b5bb`.

### 64.5 Disposition and remaining boundary

- This batch establishes statement, column, transaction, named integration-test and catalog crosswalk evidence for AuthRateLimit, PasswordResetEmailControl and PasswordResetToken plus their credential/audit dependencies.
- The opt-in multi-route HTTP test is not enabled by the current Shared CI; service/DB tests do not satisfy direct Route Handler HTTP acceptance. The 31-route acceptance work remains a later, separately queued item.
- The 39 catalog entries remain outcome-pending. This batch does not close all-operation audit branch completeness or infer that every event outcome is covered.
- The 71-column bounded property-scan gap from §60 remains a scan signal, not an unused-field list. Other tables and fields still require statement/caller/test crosswalk; fresh PostgreSQL catalog parity remains separate.
- Evidence-only: no runtime, schema, migration, test behavior, CI workflow, workspace, database, key-file or deployment changes or execution. GOV-DB-006 remains the sole ACTIVE item and remains open.


## 65. OPAQUE login-state and registration-challenge CRUD/catalog crosswalk (2026-12-28)

**Audited source baseline:** `171ba9261d0dbfbd8bdffa6fd6e06addbd85ef57`. This is a bounded continuation of GOV-DB-006. The evidence below closes named production statement, field, transaction, caller and PostgreSQL-test crosswalks for two OPAQUE challenge tables; it does not close all 24 tables / 225 columns.

### 65.1 OpaqueLoginState — 9 columns

- Schema: `lib/db/schema/opaque-login-state.ts` (blob `693b3eeae86269fa891a8ad0d6f39cf8d84af13a`). Production persistence owner: `lib/security/opaque-login-state.ts` (blob `0d376d540ccae92f1a653ebd1eef8b1c7d457c60`); caller: `app/api/auth/opaque/login/start/route.ts` (blob `5585c9f3464c54c7d30f97532be898f5a5096f5f`).
- Insert writes `id/userId/wrappedDek/nonce/ciphertext/authTag/expiresAt`; `createdAt` is database-defaulted. Before insert, service locks User then UserCredential and revalidates OPAQUE scheme, credentialVersion, opaqueKeyId and record presence. It deletes superseded, expired or aged consumed states for the same owner. The caller first performs account/credential lookup and invokes the persistence helper after OPAQUE server start; no plaintext serverLoginState is stored.
- Consume atomically updates `consumedAt` with database clock under id + owner + unconsumed + unexpired predicates, then reads `id/userId/wrappedDek/nonce/ciphertext/authTag/expiresAt`; the row is claimed before decryption, so failed authentication/decryption does not make it reusable. Owner and database-clock expiry are rechecked.
- Field disposition: `id/userId` have insert/read/filter evidence; `wrappedDek/nonce/ciphertext/authTag` have insert/read/decrypt evidence; `expiresAt` has insert/read/filter/expiry evidence; `consumedAt` has conditional update/read/filter evidence; `createdAt` is database-defaulted and used by aged-consumed cleanup. All nine columns have a located lifecycle role.
- Test: `tests/opaque-login-state.integration.test.ts` (blob `1eb184ddad4b1236ed523174cab63c76de9e74e4`) uses rollback transactions and committed concurrency scenarios. Assertions cover ciphertext-only persistence, operation-key audit metadata, database-clock TTL, exact single consumption, cross-owner rejection, expiry, superseding starts, concurrent starts/finishes, and tamper/failure non-replay behavior.

### 65.2 OpaqueRegistrationChallenge — 6 columns

- Schema: `lib/db/schema/opaque-login-state.ts` (same schema blob). Production owner: `lib/security/opaque-registration.ts` (blob `9ec2604db8eec72d7de2edaae0a6604878972863`); caller: `app/api/auth/opaque/registration/start/route.ts` (blob `7d95d872ace8ea465df9104e73f73202b3034fc6`).
- Start locks User, revalidates the password-hash snapshot, locks/reads UserCredential and inserts a missing legacy credential if necessary; it rejects an already-OPAQUE or partially populated credential. It deletes prior unconsumed owner challenges, obtains PostgreSQL clock, inserts `id/userId/credentialVersion/expiresAt` (five-minute expiry), then appends `OPAQUE_REGISTRATION_STARTED` in the same transaction. `createdAt` is database-defaulted.
- Finish locks User, conditionally updates `consumedAt` by challenge id + owner + unconsumed + unexpired predicates and returns `credentialVersion`; it then locks/rechecks UserCredential, validates scheme/version and empty OPAQUE fields, conditionally writes the registration record/key ID and appends `OPAQUE_REGISTRATION_COMPLETED` atomically. Failed version/credential checks roll back challenge consumption.
- Field disposition: `id/userId/credentialVersion/expiresAt` have insert/read/filter evidence; `consumedAt` has conditional update/read/filter evidence; `createdAt` is database-defaulted. All six columns have a located lifecycle role.
- Test: `tests/opaque-registration-challenge.integration.test.ts` (blob `a8c14e6fd0f64a02dda44656545ebf85ca8a9934`) covers owner binding, operation-key/session/device audit metadata, single-use/replay, duplicate enrollment rejection, concurrent start replacement, stale password snapshot, credential-version mismatch rollback, expiry and concurrent finish single-winner behavior.

### 65.3 Key registry / rotation evidence boundary

- `OpaqueServerKeyVersion` is read by `scripts/audit-auth-key-registry.ts` and `scripts/register-auth-key-metadata.ts`; the latter locks existing rows and inserts missing key metadata in a serializable transaction. The read-only audit compares file key ID/purpose/status/algorithm against database rows. `AuthKeyRotation` currently has a production start helper that locks and validates old/new `OpaqueServerKeyVersion` rows, checks for an in-flight rotation, and inserts a PREPARING rotation row.
- This establishes only the observed read/initial-registration/rotation-start statements. Full rotation transition/update/reconciliation/rewrap/retirement callers, per-column tests and complete outcome catalog crosswalk were not established in this batch. Do not mark either key table CRUD-complete; retain the lifecycle gap for the next same-item batch.

### 65.4 Catalog and acceptance boundary

- The login-start and registration-start operation keys are asserted in the corresponding integration tests and passed to the persistence helpers; this batch did not claim exhaustive outcomes for their Route Handlers. Direct HTTP acceptance remains distinct from service/DB integration evidence.
- The 39-entry / 31-route Operation/Audit Catalog snapshot from §64 remains 39/39 implementation-verified and operation-key-persisted, with 39/39 outcome coverage still pending. This batch does not change those counts.
- Evidence-only: no runtime, schema, migration, test behavior, CI workflow, workspace, database, key-file or deployment changes or execution. GOV-DB-006 remains the sole ACTIVE item.


## 66. OpaqueServerKeyVersion / AuthKeyRotation schema-field and lifecycle evidence (2026-12-28)

**Audited source baseline:** `1b9ca0da4b786a5a9d0da1e996ff98bd76ebe2df`. This is an evidence-only continuation of GOV-DB-006. It distinguishes implemented registry operations and the rotation-start primitive from the documented-but-not-implemented rotation workflow.

### 66.1 OpaqueServerKeyVersion — 7 columns

- Schema: `lib/db/schema/auth-keys.ts` (blob `4c7be2e4c1a1c8ca54975b62af4cd28da778a9bf`). Production persistence surfaces: `scripts/register-auth-key-metadata.ts` (blob `b65b03e3b298f0da591d0804c555395de2e388ff`), `scripts/audit-auth-key-registry.ts` (blob `d79d6a119a7c23f5b77a99788fe04a5bf5ed6b0c`), and `lib/security/auth-key-rotation.ts` (blob `1a9347ed8a95a2857cc4efe405cac558f4e11549`).
- Registration reads all existing rows under FOR UPDATE in a SERIALIZABLE transaction; validates file/database identity, purpose, algorithm and lifecycle consistency; inserts missing file inventory rows only. Explicit insert fields are id/purpose/algorithm/status/activatedAt; createdAt is database-defaulted; existing lifecycle states are deliberately not overwritten.
- Read-only audit selects id/purpose/status/algorithm and compares the database inventory with key-file descriptors and active KEK selector. Rotation-start helper locks the old/new key rows and selects id/purpose/status; it validates KEK purpose and allowed statuses before inserting the rotation intent.
- Field disposition: id/purpose/algorithm/status have insert/read/validation evidence; createdAt has database-default evidence; activatedAt is explicitly populated on initial registration of active keys (null for non-active KEKs); retiredAt has schema-only evidence in the inspected production call graph. No production retirement update was found in this bounded source inspection. Therefore the table is PARTIAL, not CRUD-complete.
- Test evidence: tests/key-registry-audit.test.ts covers file/registry consistency, missing material/records, purpose/algorithm mismatch, active KEK mismatch, retired key still present, PREPARED KEK and non-KEK selector constraints. tests/init-auth-key-file.test.ts covers safe initial file creation refusal to overwrite. No database integration test was found in the inspected paths proving registration transaction field outcomes or key-version lifecycle transitions.

### 66.2 AuthKeyRotation — 10 columns

- Schema: lib/db/schema/auth-keys.ts (same blob). The only production DB access helper found in the inspected repository tree is startAuthKeyRotation in lib/security/auth-key-rotation.ts.
- The helper validates distinct bounded IDs, locks both registry rows in deterministic ID order, validates old KEK status ACTIVE/RETIRING and new KEK status PREPARED, rejects an existing in-flight rotation, then inserts a PREPARING intent in a SERIALIZABLE transaction. The partial unique index is an additional concurrent-writer guard; SQLSTATE 23505 / 40001 are converted to a null result.
- Explicit insert fields are id/oldKekId/oldKekPurpose/newKekId/newKekPurpose/updatedAt; status and startedAt use schema defaults. failureCode/completedAt have no production write/read caller found in this inspection. No production UPDATE/DELETE or state-transition caller was found for AuthKeyRotation.
- Field disposition: the inserted identity/key/purpose/updatedAt fields have creation evidence; status/startedAt have DB-default evidence and status is used by the in-flight predicate; failureCode/completedAt remain PENDING (schema declaration only); no production lifecycle transition advances PREPARING into the declared later statuses. All 10 columns are accounted for, but the table is INSERT-ONLY / LIFECYCLE-INCOMPLETE, not CRUD-complete.
- The test files inspected for key registry and key-file safety do not exercise startAuthKeyRotation against PostgreSQL. The schema's partial unique index/check constraints are schema-level protections, not evidence that transition/recovery/rewrap/retirement procedures exist.

### 66.3 Runbook vs implementation boundary

- docs/security/kek-rotation-runbook.md explicitly states automated rotation/recovery/retirement commands are not implemented and must not be simulated by manually editing production key files or database state. It describes retain-before-switch, dual-key availability, write-quiescence, fail-closed reconciliation, and zero-reference retirement invariants.
- lib/security/atomic-key-file.ts and tests/atomic-key-file.test.ts provide a guarded atomic replacement primitive (0600 temp file, fsync, atomic rename, expected SHA check, exclusive lock and fail-closed lock retention on directory-fsync uncertainty). This is a low-level file primitive only: it does not parse/validate lifecycle state, update registry rows, coordinate application writers, rewrap DEKs, reconcile crashes or authorize retirement.
- FileKeyProvider exposes key inventory and active KEK selector and has provider/key-buffer unit tests. It has no close/destroy lifecycle API; the security documentation requires process restart for key-file changes. This does not constitute an automated rotation workflow.
- Key IDs are not shown in the inspected current persistence call graph as live foreign-key references from encrypted business rows; zero-reference retirement therefore cannot be inferred from registry status. Existing security runbook requirements remain unfulfilled implementation work, not approval to retire keys.

### 66.4 GOV-DB-006 disposition

- OpaqueServerKeyVersion: PARTIAL CRUD; retirement timestamp/update lifecycle is not evidenced.
- AuthKeyRotation: INSERT-ONLY; all state transitions, failure/recovery outcomes, DEK rewrap, reconciliation and retirement remain unimplemented/unverified.
- Keep these gaps in GOV-DB-006; do not open a separate implementation work item or execute any key-file/database mutation as part of this evidence audit. No key material was read or changed. No local test or database command was executed in this batch.


## 67. AuthAuditEvent field lifecycle, write-path and catalog boundary (2026-12-28)

**Audited source baseline:** `13ffa281bdaae17345aa9b3b75f831fdfbf9e084`. This is a bounded continuation of GOV-DB-006; it does not claim exhaustive coverage of all audit callers or all 39 catalog outcome branches.

### 67.1 AuthAuditEvent — 8 columns

- Schema: `lib/db/schema/auth-security.ts` (`AuthAuditEvent`, 8 columns). Production write surfaces include the shared authentication/session persistence helpers and domain audit helpers for account/profile/avatar, device enrollment/revocation, OPAQUE registration/login/recovery, password lifecycle, rate-limit telemetry and Calendar operations. The bounded source set inspected includes `lib/security/auth-audit-metadata.ts`, `login-audit.ts`, `account-page-audit.ts`, `account-profile-audit.ts`, `calendar-audit.ts`, the session/auth-persistence and recovery/password services referenced by the existing statement maps.
- Insert shape: production helpers assign `id` (UUID), nullable `userId`/`sessionId`/`deviceId`, required `eventType` and `result`, and validated nullable `metadata`; `createdAt` is supplied by the database default. Actor identifiers are intentionally nullable for events such as failed authentication where the account may not be known.
- Field disposition: `id` has production insert and test read evidence; `userId`, `sessionId`, and `deviceId` have nullable insert/actor-binding evidence and test filtering/assertion evidence; `eventType` and `result` have insert and test predicate evidence; `metadata` is built through strict event-specific Zod schemas (unknown keys rejected, bounded enums/counts/identifiers) and is asserted by named integration/unit tests; `createdAt` is database-defaulted. No column is classified unused from absence in a bounded scan.
- The event metadata registry currently defines event-specific contracts for authentication, session/device, recovery, password, profile/avatar and Calendar audit events. Calendar operation keys are checked against an event-to-operation allowlist before insert. The catalog test verifies unique operation keys and route-method pairs, production-source presence for all cataloged keys, and explicit dispositions for maintenance scripts.

### 67.2 Test and transaction evidence

- Named tests include `tests/login-failure-audit.integration.test.ts`, `tests/login-logout-audit.integration.test.ts`, `tests/account-profile-audit.integration.test.ts`, `tests/account-page-audit.integration.test.ts`, `tests/audit-ledger-immutability.integration.test.ts`, `tests/auth-audit-metadata.test.ts`, `tests/audit-operation-catalog.test.mjs`, plus the existing auth-persistence, device, recovery, password-reset and Calendar integration suites.
- The bounded assertions establish: generic login failure telemetry is best-effort and does not alter authentication response; LOGIN_SUCCESS/session creation and explicit LOGOUT/revocation are atomic; injected audit persistence failure rolls back protected session mutations where the operation contract is transactional; metadata rejects invalid shapes; catalog keys are unique and present in production evidence; audit-ledger immutability is separately tested.
- Transaction semantics are intentionally not uniform: failed-login telemetry catches persistence failure and returns null; protected state changes that require durable audit append inside the same transaction and roll back together. Do not generalize best-effort login-failure telemetry to all audit events.

### 67.3 Remaining evidence boundary

- This batch does not establish a complete production read/query/retention/export path for every AuthAuditEvent column, nor exhaustive callsite and helper propagation across the entire repository. Fields or access paths not directly observed remain PENDING rather than unused.
- Operation/Audit Catalog remains 39 entries / 31 route paths: 39/39 implementation verified and 39/39 operation keys persisted; 39/39 outcome coverage remains PENDING. Presence of an operation key and primary event does not prove success, not-found, authorization-denial, exception, rollback, retry or replay branch coverage.
- The ledger immutability test is not a fresh PostgreSQL catalog parity check. No database was connected, no local test was run, and no runtime/schema/migration/test behavior/CI workflow/workspace/key/deployment change was made in this evidence-only batch.
- GOV-DB-006 remains the sole ACTIVE item. Continue the remaining 24-table/225-column field/caller/test crosswalk and catalog outcome reconciliation; do not start the separately queued 31 Route Handler HTTP acceptance.


## 68. AuthDevice and DeviceEnrollmentChallenge CRUD / lifecycle evidence (2026-12-28)

**Audited source baseline:** `745ab349ea04766ba984b1b78f679657fa84e2a6`. This batch is limited to two related device-enrollment tables; it does not imply that all device/session/recovery tables are closed.

### 68.1 AuthDevice — 10 columns

- Schema: `lib/db/schema/auth-core.ts`. Production creation is in `lib/security/device-enrollment.ts::completeDeviceEnrollment`; list projection is `lib/security/account-devices.ts::listAuthDevicesWithAudit`; device revocation and dependent-state cleanup are in `lib/security/auth-persistence.ts::revokeAuthDevice`.
- `id`: UUID generated for enrollment and used as the device identifier in session binding, list and revoke predicates; integration assertions verify identity.
- `userId`: owner supplied on insert; all list/revoke queries scope by owner; tests assert owner binding and cross-user proof rejection.
- `publicKeySpki`: inserted from the verified canonical P-256 SPKI; tests assert byte equality with generated public key. No production key rotation/update path was found in this bounded scan.
- `algorithm`: production insert sets the validated constant `ECDSA_P256_SHA256`; list DTO returns it; tests assert the value.
- `status`: insert defaults to ACTIVE; revoke updates ACTIVE to REVOKED under row lock; list returns it. Tests assert ACTIVE creation and revocation effects.
- `credentialVersion`: insert uses the current locked credential version; list returns it; tests assert version and stale-version rejection.
- `label`: optional enrollment input, length-validated, persisted on insert and returned in list DTO; no separate update path was established.
- `createdAt`: database CURRENT_TIMESTAMP default; list projection and test reads establish use.
- `lastSeenAt`: schema and list projection evidence only in this bounded scan; no production update callsite was found. Keep PENDING; do not infer unused.
- `revokedAt`: revoke sets a PostgreSQL-clock timestamp in the same transaction as dependent session/channel/challenge revocation; list projects it; tests cover revoked device state. No un-revoke path found.

### 68.2 DeviceEnrollmentChallenge — 10 columns

- Schema: `lib/db/schema/auth-core.ts`. Production issue/consume/replacement paths are in `lib/security/device-enrollment.ts`; session/device/user-wide revocation cleanup is in `lib/security/auth-persistence.ts`.
- `id`: generated challenge UUID; consumed/revoked by identifier; tests read and assert it.
- `userId`, `sessionId`: owner/session binding on insert; issue/finish predicates lock and validate user/session; revocation traverses owner/session; tests reject cross-user/session transplant and verify per-session isolation.
- `credentialVersion`: copied from locked current credential version; finish rechecks it; check constraint requires nonnegative; tests cover stale version and schema rejection.
- `nonceHash`: stores SHA-256 digest, not raw nonce; unique index and hex-format check; finish compares digest; tests verify uniqueness, malformed digest rejection and replay prevention.
- `status`: PENDING insert; prior pending challenge becomes REVOKED on replacement; successful proof changes it to CONSUMED; session/device/user revocation can change PENDING to REVOKED. Partial unique index enforces one pending challenge per session.
- `expiresAt`: inserted from PostgreSQL clock plus bounded TTL; issue/finish checks use PostgreSQL time; tests cover expired challenge rejection.
- `consumedAt`: set with the successful CONSUMED transition; schema check requires it exactly when status is CONSUMED; tests cover both valid and invalid combinations.
- `createdAt`: database CURRENT_TIMESTAMP default; tests read persisted rows.
- `origin`: validated canonical origin is stored and included in proof; finish checks exact origin equality; schema format check and integration tests reject cross-origin proof.

### 68.3 Transaction, audit and test evidence

- Challenge issuance serializes on User -> UserCredential -> AuthSession, revokes prior pending challenges, and inserts the new challenge with its issuance audit in one transaction. Finish verifies the proof, re-locks current state, atomically consumes the challenge, creates the ACTIVE device, binds AuthSession and appends DEVICE_ENROLLED audit. Audit failure rolls back challenge consumption, device creation and session binding.
- Device revocation locks the device and dependent rows, revokes sessions, secure channels, enrollment challenges and recovery challenges, and appends DEVICE_REVOKED audit in the same transaction. Device listing reads a bounded owner-scoped projection and appends DEVICES_LISTED audit transactionally, including empty results.
- Named tests: `tests/device-enrollment-challenge.integration.test.ts`, `tests/device-enrollment-issuance.integration.test.ts`, `tests/device-enrollment-finish.integration.test.ts`, `tests/account-devices-audit.integration.test.ts`, and related auth-persistence/session-version integration suites. They assert uniqueness/partial uniqueness, owner/session isolation, credential version, expiration, signature/origin binding, single-use/replay, concurrency single winner, audit outcomes and rollback on injected audit failure. Integration tests are configured to skip without `AUTH_PERSISTENCE_TEST_DATABASE_URL`; this review did not execute them.

### 68.4 Remaining evidence boundary

- `AuthDevice.lastSeenAt` has no production writer established in this bounded scan and remains PENDING. No separate device label/key update or un-revoke path was established; do not infer these are unused or required CRUD without broader callsite evidence.
- This batch does not close AuthSession, SecureChannel, RecoveryChallenge, or the remaining OPAQUE recovery tables. It does not establish complete route-level HTTP outcomes or every catalog outcome branch.
- No local test or database command was run; no schema/runtime/migration/test behavior/CI/workspace/key/deployment changes were made. GOV-DB-006 remains the sole ACTIVE item.


## 69. AuthSession field lifecycle, caller, transaction and test crosswalk (2026-12-28)

**Audited source baseline:** `0dd5ebc745b31bec97ebf271f8f35d0e67eaadca`. This is a bounded continuation of GOV-DB-006; it does not close all 24 tables or the Operation/Audit Catalog outcome branches.

### 69.1 AuthSession — 9 columns

- Schema: `lib/db/schema/auth-core.ts`. Production persistence and cookie/session resolution are in `lib/session.ts`; revocation and dependent authorization-artifact cleanup are in `lib/security/auth-persistence.ts`.
- `id`: generated UUID on legacy/OPAQUE login persistence and device enrollment binding; used in audit correlation, session lookup and dependent challenge/channel predicates.
- `tokenHash`: SHA-256 digest of the random cookie token, inserted uniquely; current-session lookup and logout hash the presented cookie and filter by this value. Raw cookie token is not persisted.
- `userId`: persisted owner on login; session resolution joins User; credential/session revocation and recovery predicates scope by owner. User-row lock serializes session creation against credential mutation.
- `expiresAt`: generated using PostgreSQL clock plus the 30-day session lifetime; insert helpers reject already-expired values using PostgreSQL time; session resolution checks expiry and revokes expired sessions. Recovery completion rechecks session expiry in its conditional challenge-consume statement.
- `createdAt`: database CURRENT_TIMESTAMP default; no application-supplied timestamp in the inspected login insert paths. Keep DB-default semantics explicit.
- `deviceId`: nullable on ordinary login insert; device enrollment binds it to the enrolled device in the enrollment transaction; device revocation traverses sessions by device ID. Recovery requires exact session/device binding.
- `credentialVersion`: legacy insert captures current UserCredential version (historical absence means zero); OPAQUE insert requires exact current version; session resolution compares stored/current version and revokes stale sessions. Device enrollment/recovery also rechecks it.
- `revokedAt`: null on creation; PostgreSQL-clock timestamp set by single-session logout/revocation, user-wide revocation, device revocation and dependent recovery flows. Current-session resolution rejects revoked rows.
- `deviceOwnerId`: nullable for legacy sessions; enrollment binds it to the authenticated owner; schema check requires it null when deviceId is null or equal to userId when deviceId is present. Recovery checks exact owner binding. Tests preserve legacy ownerless-device metadata behavior while rejecting cross-owner mismatches.

### 69.2 Transaction and test evidence

- Legacy and OPAQUE session persistence both lock User before reading credential state, validate the expected credential version and expiry, then insert AuthSession plus LOGIN_SUCCESS audit in one transaction. Injected audit failure tests assert session and audit writes both roll back.
- `revokeAuthSession` locks by tokenHash, sets revokedAt from PostgreSQL clock, locks and revokes session-bound enrollment challenges, secure channels and recovery challenges; LOGOUT audit is inserted in the same transaction when requested. `revokeUserAuthSessions` locks User then sessions in stable ID order and clears user-owned dependent artifacts. Device revocation locks device then dependent sessions in stable order and revokes every session bound to the device, including legacy rows with incomplete deviceOwnerId metadata.
- Session resolution is a read path using tokenHash, joins User and optional UserCredential, and projects session ID/revocation/version/expiry/device binding plus user identity/profile fields. Stale-version or expired sessions are revoked through the shared helper. No session listing, archival or expiry-sweeper path was established in this bounded review.
- Named tests: `tests/auth-session-version.integration.test.ts`, `tests/opaque-auth-session.integration.test.ts`, `tests/auth-persistence.integration.test.ts`, plus device enrollment/revocation and recovery completion suites. Assertions cover current/stale credential versions, historical version-zero compatibility, invalid expiry, serialization with credential changes, OPAQUE credential presence, LOGIN_SUCCESS audit correlation, audit-failure rollback, single-session isolation, user-wide/device-wide dependent cleanup, and owner metadata constraints.
- PostgreSQL integration suites are gated by `AUTH_PERSISTENCE_TEST_DATABASE_URL`; this evidence review did not connect to a database or execute local tests.

### 69.3 Remaining evidence boundary

- This section establishes the principal login, resolve, logout, user-wide/device-wide revocation and recovery consumers; it is not proof of every indirect caller or every catalog outcome. Session cleanup/retention policy and any expiry sweeper remain PENDING unless separately evidenced.
- AuthSession has production INSERT, SELECT, UPDATE and predicate/filter evidence; nullable device metadata and DB-default createdAt are intentional semantics, not unused fields. No physical foreign keys are introduced.
- Operation/Audit Catalog remains 39 entries / 31 route paths: 39/39 implementation verified, 39/39 operation-key persisted, and 39/39 outcome coverage PENDING. Do not equate service/DB assertions with Route Handler HTTP acceptance.
- No runtime, schema, migration, test behavior, CI workflow, workspace, database, key or deployment changes were made. GOV-DB-006 remains the sole ACTIVE item; do not start 31 Route Handler HTTP acceptance.


## 70. RecoveryChallenge persistence lifecycle and revocation crosswalk (2026-12-28)

**Audited source baseline:** `5c7a33c6555f1753163ef5a6c36e30ba77f785c2`. This is a bounded follow-up within GOV-DB-006, not a claim that the challenge-issuance lifecycle is fully implemented or that all 24 tables are closed.

### 70.1 RecoveryChallenge — 10 columns

Schema: `lib/db/schema/auth-security.ts`; persistence consumers in `lib/security/auth-persistence.ts`; named DB assertions in `tests/auth-persistence.integration.test.ts`.

- `id`: UUID primary key; completion selects and conditionally updates by challenge ID; revocation tests read back by ID. Production issuance writer was not located in the inspected production source set; test fixtures generate IDs.
- `userId`: owner binding checked during completion and used by user-wide pending-challenge cleanup; device revocation uses device scope. Test fixtures include same-owner, cross-owner and dangling logical references.
- `sessionId`: completion requires exact session binding and checks the live session in the conditional consume statement; logout locks/revokes pending challenges by session. Test assertions verify single-session isolation.
- `deviceId`: completion requires exact active device binding; device revocation locks and revokes pending challenges by device. Cross-owner dangling references are invalidated when the referenced device is revoked.
- `nonceHash`: completion requires exact supplied digest; schema varchar(64), unique index; tests use SHA-256 hex digests. No raw nonce is stored in these fixtures or helper inputs.
- `purpose`: schema default `DEVICE_RECOVERY`; completion predicate explicitly requires this purpose. No alternate-purpose producer or consumer established in this bounded scan.
- `status`: schema default `PENDING`; completion atomically changes PENDING → CONSUMED; logout, user-wide and device-wide revocation change pending rows to REVOKED. Tests assert single-use, isolation and cleanup. No reactivation transition located.
- `expiresAt`: required timestamp; completion's conditional UPDATE compares against PostgreSQL `clock_timestamp()` after lock acquisition; tests force expiry while waiting for a challenge lock and assert no consumption.
- `consumedAt`: nullable timestamp; completion writes it from the same PostgreSQL clock sample as CONSUMED. Tests assert it is set on success and remains null after expiry/failure. No schema CHECK tying it to status is declared in the inspected Drizzle table definition.
- `createdAt`: database CURRENT_TIMESTAMP default in schema; test fixtures omit it. No production insert path located in the bounded scan.

### 70.2 Transaction and test evidence

- `completeRecoveryWithChallenge` runs one transaction: locks User → UserCredential → device → session → challenge; checks active device, session owner/device binding and credential version; claims the challenge with a conditional PostgreSQL-clock UPDATE that rechecks challenge and session expiry; then invokes the caller callback in the same transaction. Callback failure rolls challenge consumption back.
- Session logout, user-wide credential revocation and device revocation lock pending challenge rows in stable ID order before updating status to REVOKED. Their surrounding session/device/user state transitions and audit behavior are documented in the adjacent lifecycle sections; this section records RecoveryChallenge's participation only.
- Named assertions in `tests/auth-persistence.integration.test.ts`: concurrent recovery has exactly one winner; challenge expiry while waiting for lock leaves PENDING/unconsumed; session expiry while waiting leaves PENDING/unconsumed; single-session logout revokes only its own challenge; user-wide revocation clears pending and dangling user-owned challenges; device revocation clears same-device and cross-owner dangling challenge references; failed callback rolls consumption back.
- The tests create challenge fixtures directly. They establish consumer/transition behavior, not production issuance, challenge delivery, HTTP response semantics or a complete lifecycle owner.
- Integration tests are gated by `AUTH_PERSISTENCE_TEST_DATABASE_URL`; no database connection or local test execution occurred in this evidence pass.

### 70.3 Open evidence and classification

- **PENDING:** production challenge creation/issuance owner and call path; whether any route or service writes RecoveryChallenge; createdAt/purpose insert semantics in production; cleanup/retention/expiry-sweeper policy; complete catalog outcome linkage.
- Do not infer the table is unused: production completion and revocation SQL demonstrably read/update it. Do not infer a missing feature solely from the bounded negative writer search. Keep the issuance lifecycle open for evidence.
- The current schema declares no consumedAt/status equivalence CHECK; tests establish application transition assertions only. Do not silently treat application tests as database constraint evidence.
- No runtime, schema, migration, test behavior, CI workflow, workspace, database, key or deployment changes. Catalog remains 39 entries / 31 route paths: implementation 39/39 verified, operation-key persistence 39/39, outcome coverage 39/39 PENDING. GOV-DB-006 remains sole ACTIVE; do not start HTTP acceptance.



## 71. SecureChannel field lifecycle, production revocation consumers and catalog crosswalk (2026-12-28)

**Audited source baseline:** `3c7e690e7b53effc97399099882553b1fee8f47a`. This is a bounded continuation of GOV-DB-006 within the existing 24-table / 225-column review. It does not create a separate SecureChannel work item and does not claim the channel-creation or cryptographic-use lifecycle is implemented.

### 71.1 SecureChannel — 17 columns

Schema: `lib/db/schema/auth-security.ts`. Production consumers inspected: `lib/security/auth-persistence.ts` and `lib/security/opaque-account-recovery-completion.ts`. Named PostgreSQL integration evidence: `tests/auth-persistence.integration.test.ts` and `tests/opaque-account-recovery-completion.integration.test.ts`.

- `id`: primary key; production revocation paths select IDs and lock matching rows in stable ID order. Test readbacks identify fixture rows.
- `userId`: production predicate for user-wide revocation and OPAQUE account-recovery revocation; test fixtures include ordinary and dangling owner-scoped rows.
- `sessionId`: production predicate for single-session logout/revocation; named tests assert only the selected session's channel is revoked while another session's channel remains ACTIVE.
- `deviceId`: production predicate for device-wide revocation; tests cover same-device and cross-owner dangling references.
- `keyVersion`: test fixture insert only in the inspected tests; no production channel creation, key-version resolution, read or update path established. PENDING.
- `wrappedTrafficKeys`: test fixture insert only; no production wrapping, unwrapping, read or update path established. PENDING. No key material was read.
- `noncePrefixClient` / `noncePrefixServer`: test fixture insert only; no production allocation, uniqueness/replay validation or consumption path established. PENDING.
- `status`: production revocation predicates select ACTIVE / ROTATION_REQUIRED channels (device/session/user revocation) and update status to REVOKED. OPAQUE account recovery updates all user-owned rows with null revokedAt to REVOKED. No production transition to ROTATION_REQUIRED or EXPIRED was established.
- `policyVersion`: schema default 1 only; no production negotiation/read/update path established. PENDING.
- `requestCount`, `bytesClientToServer`, `bytesServerToClient`: schema defaults 0 only; no production counter read/update path established. PENDING.
- `lastActivityAt`: schema CURRENT_TIMESTAMP default only; no production activity update path established. PENDING.
- `expiresAt`: required schema timestamp and indexed by owner/session/device status+expiry; no production expiry enforcement, state transition or cleanup path established. PENDING.
- `revokedAt`: production predicates require null and revocation writes a shared PostgreSQL-clock timestamp; OPAQUE account recovery samples PostgreSQL clock once and applies it to the user-wide revocation batch.
- `createdAt`: schema CURRENT_TIMESTAMP default; test fixtures omit it. No production channel INSERT path established.

No field is classified unused. Absence of a production creation/cryptographic-use path in this bounded inspection is recorded as PENDING, not as proof that the feature is unnecessary.

### 71.2 Production transaction and revocation evidence

- `revokeAuthSession`: locks the AuthSession by tokenHash, then locks matching SecureChannel rows by sessionId in SecureChannel.id order; updates ACTIVE / ROTATION_REQUIRED rows with null revokedAt to REVOKED and stamps the same PostgreSQL clock value. When explicitly requested, LOGOUT audit is written in the same transaction.
- `revokeUserAuthSessions`: after locking User and sessions, locks active/rotation-required channels by userId in stable ID order; user-wide revocation updates them to REVOKED with the shared PostgreSQL timestamp.
- `revokeAuthDevice`: locks device-bound channels by deviceId in stable ID order, then updates ACTIVE / ROTATION_REQUIRED rows with null revokedAt to REVOKED and stamps the device-revocation clock value. DEVICE_REVOKED audit and dependent-state changes commit atomically.
- `completeOpaqueAccountRecovery`: locks all SecureChannel rows for the user in ID order before mutation; updates rows with null revokedAt to REVOKED using the transaction's single PostgreSQL clock sample. Credential replacement, recovery completion, session/device/channel revocation and OPAQUE_ACCOUNT_RECOVERY_COMPLETED audit share one transaction.
- These paths establish production SELECT/lock predicates and UPDATE/revocation behavior only. They do not establish production INSERT, channel-key cryptography, channel request handling, counters, activity updates, expiry handling, rotation/re-wrap or retirement.

### 71.3 Named test evidence and limits

- `tests/auth-persistence.integration.test.ts`: fixture inserts establish test-only row construction; assertions cover single-session logout isolation, user-wide cleanup including dangling owner references, device revocation including cross-owner dangling references, revocation/recovery lock ordering and resulting status/revokedAt readback, and user-wide session revocation.
- `tests/opaque-account-recovery-completion.integration.test.ts`: fixture inserts a SecureChannel; successful recovery asserts the channel is REVOKED and the recovery audit reports one revoked channel. The lock-order test checks device-before-session acquisition. These assertions validate revocation participation, not production channel issuance or cryptographic use.
- Tests require `AUTH_PERSISTENCE_TEST_DATABASE_URL`. This evidence pass did not connect to a database or execute local tests.

### 71.4 Operation/Audit Catalog crosswalk and open evidence

- Related catalog operations are `calendar.auth.logout.post` (`/api/auth/logout`), `calendar.account.devices.deviceid.delete` (`/api/account/devices/[deviceId]`) and `calendar.auth.opaque.recovery.registration.finish.post` (`/api/auth/opaque/recovery/registration/finish`). SecureChannel is a dependent persistence effect of these flows, not a separately established route operation.
- The catalog remains 39 entries / 31 route paths: implementation 39/39 verified and operation-key persistence 39/39; outcome coverage remains 39/39 PENDING. The existing operation entries do not thereby establish exhaustive HTTP outcome coverage.
- **PENDING:** production channel creation/INSERT owner and caller; key wrapping/unwrapping and keyVersion ownership; nonce allocation and replay semantics; policy negotiation; request/byte counter writers; lastActivityAt writer; expiry enforcement/cleanup; rotation/re-wrap/retirement; complete field-to-operation outcome evidence.
- No schema/runtime/migration/test behavior/CI/workspace/database/key-file/deployment change was made. GOV-DB-006 remains the sole ACTIVE work item; no separate SecureChannel work item or Route Handler HTTP acceptance was started.



## 72. OpaqueRecoveryCode issuance, rotation, consumption and logical-owner crosswalk (2026-12-28)

**Audited source baseline:** `d78b094b60311b09539ac9dc94a7799ee7235a19`. This is a bounded continuation of GOV-DB-006 and covers one of the four tables in `lib/db/schema/auth-recovery.ts`; it does not close the other recovery tables or the 24-table / 225-column program.

### 72.1 OpaqueRecoveryCode — 8 columns

Schema: `lib/db/schema/auth-recovery.ts`. Production writer/consumer: `lib/security/opaque-recovery-code-store.ts` and `lib/security/opaque-recovery-code-consumption.ts`. HTTP callers: `app/api/account/opaque-recovery-codes/route.ts` and `app/api/auth/opaque/recovery/verify-code/route.ts`. Named PostgreSQL suites: `tests/opaque-recovery-code-store.integration.test.ts` and `tests/opaque-recovery-code-consumption.integration.test.ts`.

- `id`: generated UUID for each of the ten inserted rows; primary-key identity used by row-level consume update and test readback.
- `userId`: owner inserted with every code; issuance checks and scopes by user; consumption joins the code to the recovery owner and credential version. This is an application-layer logical reference; no physical FK is declared.
- `credentialVersion`: inserted with the current OPAQUE credential version; issuance and consumption both reject stale/mismatched versions. The version is also retained in audit metadata.
- `codeHash`: SHA-256 digest of the canonical recovery code; unique index and lowercase 64-hex CHECK; inserted as digest only, looked up by digest, and never returned by read paths. Raw recovery codes are returned once to the authenticated caller and are not persisted.
- `consumedAt`: null on issuance; consumption sets it from PostgreSQL `clock_timestamp()` in the same transaction as the recovery state transition and audit. Queries require null to claim a code; replay tests assert rejection.
- `revokedAt`: null on issuance; rotation stamps all still-unconsumed/unrevoked prior-set rows using one PostgreSQL clock sample. Consumption requires null; tests assert old set revoked and fresh set active.
- `consumedByRecoveryId`: null on issuance; consumption records the recovery transaction ID in the same UPDATE as `consumedAt`. Tests read back the association. It is a logical reference, not a physical FK; the consumer validates the recovery's owner and version before claiming the code.
- `createdAt`: database `CURRENT_TIMESTAMP` default; production insert omits it and test fixtures/readbacks rely on the default.

No column is classified unused.

### 72.2 Production statements and transaction boundaries

**Issuance / rotation — `replaceOpaqueRecoveryCodeSet`:**
1. Locks `User`, then the unique `UserCredential`; validates OPAQUE scheme, credential version, record and key ID.
2. Reads existing codes for that user/version to enforce INITIAL (must have none) or ROTATE (must have an existing set); only then invokes the supplied fresh-proof consumer in the same Drizzle transaction.
3. Generates ten unique recovery codes, hashes them, obtains a PostgreSQL clock sample; ROTATE revokes only prior rows with both `consumedAt IS NULL` and `revokedAt IS NULL`.
4. Inserts ten digest rows and requires exactly ten returned IDs; writes CREATED/ROTATED AuthAuditEvent in the same transaction. Failure of audit persistence rolls back all code mutations.
5. The account route consumes the one-time OPAQUE login state and verifies the fresh OPAQUE proof through the callback before the set is issued. It returns the plaintext codes only in a no-store response.

**Consumption — `consumeOpaqueRecoveryCodeForTransaction` / `consumeOpaqueRecoveryCode`:**
1. Validates the recovery ID format and resolves userId/credentialVersion from the recovery row before entering the transaction; the transactional helper then re-locks and revalidates authoritative User, UserCredential and recovery rows.
2. Lock order is User → UserCredential → OpaqueAccountRecovery → matching OpaqueRecoveryCode. It verifies OPAQUE scheme/version, recovery owner, EMAIL_VERIFIED state, matching version, unexpired recovery, and a matching unused/unrevoked code digest.
3. A conditional UPDATE sets `consumedAt` and `consumedByRecoveryId`; exactly one row must be returned. The same PostgreSQL clock sample advances OpaqueAccountRecovery to FACTOR_VERIFIED and sets factorVerifiedAt; the OPAQUE_RECOVERY_CODE_CONSUMED audit is in the same transaction.
4. The verify-code route passes only recoveryId and submitted code; owner/version are derived server-side. It rate-limits by IP and recovery transaction and returns a generic failure response without exposing the submitted code or digest.

No SMTP/HTTP call is made by these code-store/consumption persistence helpers. The audit establishes code-set persistence and factor verification boundaries, not the entire subsequent registration/completion HTTP lifecycle.

### 72.3 Named test evidence and limits

- `opaque-recovery-code-store.integration.test.ts`: ten unique digests only; raw code differs from persisted digest; initial duplicate cannot bypass fresh-proof callback; rotation revokes prior ten and persists ten fresh codes atomically; stale credential and failed proof issue nothing; concurrent rotations sharing one proof have one winner; audit failure rolls back issuance.
- `opaque-recovery-code-consumption.integration.test.ts`: valid code consumed once and advances recovery to FACTOR_VERIFIED; replay rejected; wrong owner, cross-owner recovery, malformed code and stale version rejected; expired or non-EMAIL_VERIFIED recovery rejected without consumption; concurrent attempts have one winner; server-side owner/version lookup; audit failure rolls back code consumption and recovery factor transition.
- Both suites are gated by `AUTH_PERSISTENCE_TEST_DATABASE_URL`. This evidence pass did not connect to PostgreSQL or execute local tests. Assertions are source-inspected only.

### 72.4 Operation/Audit Catalog crosswalk

- `calendar.account.opaquerecoverycodes.post` — `POST /api/account/opaque-recovery-codes`; CREATED/ROTATED audit events; issuance and rotation persistence.
- `calendar.auth.opaque.recovery.verifycode.post` — `POST /api/auth/opaque/recovery/verify-code`; OPAQUE_RECOVERY_CODE_CONSUMED event; one-time code consumption and FACTOR_VERIFIED transition.
- Both catalog entries are implementation verified and operation-key persisted; both retain `outcomeCoverageStatus: pending`. The focused persistence suites do not establish exhaustive HTTP success/validation/rate-limit/not-found/failure/authorization-denial/retry outcome coverage.
- Catalog baseline remains 39 entries / 31 route paths, 39/39 implementation verified, 39/39 operation-key persisted, 39/39 outcome coverage PENDING.

### 72.5 Remaining evidence

- The four-table `auth-recovery.ts` domain is not closed by this section: OpaqueAccountRecovery, OpaqueAccountRecoveryToken and OpaqueRecoveryRegistrationChallenge retain their own lifecycle and route/test crosswalks.
- Complete route-level outcome assertions and cross-operation audit outcome reconciliation remain pending.
- No schema/runtime/migration/test behavior/CI/workspace/database/key/deployment change or execution. GOV-DB-006 remains the sole ACTIVE item; no new work item or 31-route HTTP acceptance was started.


## 73. OpaqueAccountRecovery / OpaqueAccountRecoveryToken / OpaqueRecoveryRegistrationChallenge lifecycle crosswalk (2026-12-28)

**Exact source baseline:** `828e8dae55f7aa053240c2d1a3ef9b90103f627e`. Its PR Shared CI Run `52232537052` completed successfully (job `161523407097`); PR #72 remains Open / Draft / Unmerged.

This section closes the first bounded field/caller/transaction/test crosswalk for the remaining three tables in `lib/db/schema/auth-recovery.ts` (24 columns total). It does not certify all HTTP outcomes or the full 24-table inventory.

### 73.1 Field-level persistence evidence

**OpaqueAccountRecovery — 11 columns**

| Column | Production evidence / lifecycle role |
|---|---|
| `id` | Generated recovery UUID; inserted by `startOpaqueAccountRecovery`, used as the owner-scoped logical key by email confirmation, factor verification, registration challenge, and completion. |
| `userId` | Inserted from the locked User; scopes recovery revocation, candidate resolution, owner revalidation and all subsequent recovery operations. Logical reference; no physical FK. |
| `credentialVersion` | Snapshotted from locked OPAQUE UserCredential on start; rechecked on email confirmation, recovery-code consumption and registration challenge start/finish; completion increments the credential row and records the resulting version in audit metadata. |
| `status` | Insert defaults explicitly to `PENDING_EMAIL`; transitions through `EMAIL_VERIFIED`, `FACTOR_VERIFIED`, `COMPLETED`; superseded active recoveries transition to `REVOKED`. |
| `expiresAt` | Inserted from PostgreSQL `clock_timestamp()` plus bounded lifetime; checked during email confirmation, recovery-code consumption, registration start and completion. |
| `emailVerifiedAt` | Set from PostgreSQL clock only after conditional single-use email-token consumption and a valid PENDING_EMAIL/version/expiry recheck. |
| `factorVerifiedAt` | Set from the same PostgreSQL timestamp as successful one-time recovery-code consumption and FACTOR_VERIFIED transition. |
| `completedAt` | Set from the completion transaction's PostgreSQL clock when the credential replacement and recovery state transition commit. |
| `revokedAt` | Set with PostgreSQL clock when a new recovery request supersedes active recoveries; completion revokes other active recoveries. |
| `createdAt` | Schema default `CURRENT_TIMESTAMP`; production insert omits it. Do not classify as unused. |
| `updatedAt` | Explicitly set from PostgreSQL clock on start, supersession, email verification and completion/revocation updates. |

**OpaqueAccountRecoveryToken — 6 columns**

| Column | Production evidence / lifecycle role |
|---|---|
| `id` | Generated UUID on token insert; selected/locked and used as the conditional consume update identity. |
| `recoveryId` | Inserted as the parent recovery's logical ID; unique per recovery; joins to recovery for candidate owner resolution and token lifecycle operations. |
| `tokenHash` | Inserted as domain-separated SHA-256 digest of the 32-byte random bearer token; unique index and lowercase 64-hex CHECK; exact lookup predicate. Raw token is returned only to the delivery boundary and is not persisted. |
| `expiresAt` | Inserted from the same PostgreSQL-generated expiry as the recovery; checked against PostgreSQL clock before and during conditional consume. |
| `consumedAt` | Initially null; set with PostgreSQL clock by one-row conditional confirmation; recovery completion also consumes any remaining tokens for the user's recoveries. |
| `createdAt` | Schema `CURRENT_TIMESTAMP` default; omitted by production insert. |

**OpaqueRecoveryRegistrationChallenge — 7 columns**

| Column | Production evidence / lifecycle role |
|---|---|
| `id` | Generated UUID on registration start; returned to the client and used as the completion challenge lookup/lock identity. |
| `userId` | Derived from the locked recovery owner; persisted and revalidated in completion. Logical reference; no physical FK. |
| `recoveryId` | Binds challenge to one factor-verified recovery; candidate lookup, owner-scoped lock/revalidation and partial unique pending index. Logical reference; no physical FK. |
| `credentialVersion` | Snapshotted from locked OPAQUE credential; checked against both current credential and recovery at challenge creation/completion. |
| `expiresAt` | Set to PostgreSQL-derived start time plus five minutes; checked during completion before credential mutation. |
| `consumedAt` | New challenge starts null; a later challenge start consumes prior pending challenge rows; successful recovery completion consumes outstanding user challenges in the same transaction. |
| `createdAt` | Schema `CURRENT_TIMESTAMP` default; omitted by production insert. |

### 73.2 Production callers, SQL/Drizzle statements and transaction boundaries

- `POST /api/auth/opaque/recovery/start` -> `startOpaqueAccountRecovery`: after IP/email rate limits and account lookup, the helper locks User then UserCredential; revokes prior active recovery rows; inserts OpaqueAccountRecovery, OpaqueAccountRecoveryToken and OPAQUE_ACCOUNT_RECOVERY_STARTED audit atomically. The HTTP handler schedules email delivery after returning the same public response for unknown/legacy/OPAQUE addresses. SMTP reservation/delivery/outcome recording is outside the persistence transaction.
- `POST /api/auth/opaque/recovery/confirm-email` -> `confirmOpaqueAccountRecoveryEmail`: digest lookup joins token/recovery to identify a candidate; transaction re-locks User -> UserCredential -> Recovery -> Token, revalidates owner, scheme, version, state and expiry, conditionally consumes exactly one token and advances recovery to EMAIL_VERIFIED with OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED audit in the same transaction.
- `POST /api/auth/opaque/recovery/verify-code` -> `consumeOpaqueRecoveryCodeForTransaction` -> `consumeOpaqueRecoveryCode`: previously mapped in §72; its successful one-time code consumption advances this table from EMAIL_VERIFIED to FACTOR_VERIFIED and writes OPAQUE_RECOVERY_CODE_CONSUMED in the same transaction.
- `POST /api/auth/opaque/recovery/registration/start` -> `startOpaqueRecoveryRegistration`: resolves candidate owner, then locks User -> UserCredential -> Recovery -> prior pending challenge; verifies FACTOR_VERIFIED, current credential version and expiry; consumes previous pending challenge rows, inserts a five-minute challenge and OPAQUE_RECOVERY_REGISTRATION_STARTED audit atomically. OPAQUE registration-response generation occurs after the helper transaction returns.
- `POST /api/auth/opaque/recovery/registration/finish` -> `completeOpaqueAccountRecovery`: transaction revalidates challenge/recovery/credential owner and version, locks dependent rows in deterministic order, replaces the OPAQUE record and increments credentialVersion, completes the selected recovery, consumes registration challenges and outstanding recovery tokens, revokes other active recoveries and recovery codes, revokes sessions/devices/channels/challenges, and writes OPAQUE_ACCOUNT_RECOVERY_COMPLETED audit atomically. No session is created.
- All user/recovery/token/challenge references are application-layer logical references. The schema defines unique/partial indexes and checks, but no physical foreign keys. No external HTTP/SMTP call occurs inside these database transaction callbacks.

### 73.3 Named PostgreSQL integration-test evidence

- `opaque-account-recovery-email.integration.test.ts`: start stores only token digest; audit failure rolls back recovery and token; email confirmation is single-use and advances only to EMAIL_VERIFIED; new start revokes previous pending recovery; expired token and stale credential version are rejected; concurrent confirmation has one winner; concurrent starts serialize to one active recovery.
- `opaque-recovery-registration.integration.test.ts`: challenge is bound to factor-verified owner and credential version; restart consumes previous pending challenge; pre-factor, expired and stale-version starts are rejected; concurrent starts leave exactly one pending challenge.
- `opaque-account-recovery-completion.integration.test.ts`: credential replacement, recovery completion, token/challenge consumption, dependent authorization revocation and audit are atomic; lock order is checked against device revocation; concurrent finish has one winner; cross-owner/missing logical parents, expiry, stale credentials and unsupported key identifiers are rejected without mutation; audit failure rolls back.
- These suites require `AUTH_PERSISTENCE_TEST_DATABASE_URL`. The evidence review inspected source and assertions only; no local PostgreSQL connection or local test execution is claimed.

### 73.4 Operation/Audit Catalog crosswalk

| Operation key | Route | Relevant persisted events |
|---|---|---|
| `calendar.auth.opaque.recovery.start.post` | `POST /api/auth/opaque/recovery/start` | OPAQUE_ACCOUNT_RECOVERY_STARTED |
| `calendar.auth.opaque.recovery.confirmemail.post` | `POST /api/auth/opaque/recovery/confirm-email` | OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED |
| `calendar.auth.opaque.recovery.verifycode.post` | `POST /api/auth/opaque/recovery/verify-code` | OPAQUE_RECOVERY_CODE_CONSUMED |
| `calendar.auth.opaque.recovery.registration.start.post` | `POST /api/auth/opaque/recovery/registration/start` | OPAQUE_RECOVERY_REGISTRATION_STARTED |
| `calendar.auth.opaque.recovery.registration.finish.post` | `POST /api/auth/opaque/recovery/registration/finish` | OPAQUE_ACCOUNT_RECOVERY_COMPLETED |

All five entries are present in the existing 39-entry / 31-route catalog; implementation is verified and operation keys are persisted. Their `outcomeCoverageStatus` remains `pending`. Persistence integration tests do not establish exhaustive HTTP success, schema rejection, rate-limit, generic denial, 503, retry or response-header coverage.

### 73.5 Remaining limitations and disposition

- This closes the bounded production lifecycle crosswalk for the three tables' 24 columns; it does not close all remaining 24-table/225-column review obligations or the global Catalog outcome matrix.
- Token delivery/retention/expiry cleanup and recovery/challenge archival or sweeper behavior were not established as complete lifecycle operations; do not infer their absence from this bounded scan.
- No schema/runtime/migration/test behavior/CI workflow/workspace/database/key/deployment changes were made. GOV-DB-006 remains the sole ACTIVE item; 31 Route Handler HTTP acceptance remains unopened.


## 74. User / UserCredential field, credential-mutation, profile and session persistence crosswalk (2026-12-28)

**Exact source baseline:** `2aa407d63734374b366ec0d795e33770c1402c55`. Its PR Shared CI Run `52235097260` completed successfully. This is a bounded source/service/test crosswalk for the two core identity tables (20 columns); it is not a claim that every identity consumer, all route outcomes, or the entire schema graph is closed.

### 74.1 User — 11 columns

| Column | Production evidence / lifecycle role |
|---|---|
| `id` | Application-generated UUID on account registration; primary identity for owner-scoped profile, credential, session, recovery and audit operations. |
| `createdAt` | Database `CURRENT_TIMESTAMP` default; omitted by the registration insert and test fixtures that rely on the default. |
| `updatedAt` | Explicit PostgreSQL timestamp on account creation. No general production update writer was established in this bounded caller set; keep update semantics PENDING rather than infer it is unused. |
| `email` | Registration insert; unique index; login/account lookup; session projection and recovery owner resolution. Nullable legacy semantics are retained in the schema and session resolver rejects missing email. |
| `passwordHash` | Legacy registration insert; password verification; conditional password change and reset update. OPAQUE migration/recovery does not justify assuming the legacy hash is erased. |
| `role` | Database default `USER`; session DTO projection and account registration response/read paths. No end-user role mutation path established here. |
| `nickname` | Registration insert; profile update; current-session DTO projection. Profile mutation and PROFILE_UPDATED audit share one transaction. |
| `avatarData` | Profile/avatar write, read and delete; bytea payload is returned only from the authenticated avatar endpoint and omitted from audit metadata. |
| `avatarMimeType` | Saved with avatar bytes, projected for authenticated avatar response and used to derive hasAvatar in session DTO. |
| `avatarUpdatedAt` | Set on avatar save and cleared on delete; current writer uses application `new Date()`. No independent ordering/retention consumer established. |
| `passwordResetRequestedAt` | Conditional PostgreSQL `clock_timestamp()` update arbitrates per-account reset cooldown before token reservation; this is a write-side serialization field, not a user-visible timestamp. |

### 74.2 UserCredential — 9 columns

| Column | Production evidence / lifecycle role |
|---|---|
| `id` | Application-generated UUID on initial credential row insert/upsert; primary key. No separate public identifier consumer established. |
| `userId` | Unique owner binding; used by login/session, password mutation, OPAQUE registration/recovery, and credential-version revalidation. Logical reference; no physical FK. |
| `authScheme` | Database default and explicit initial `LEGACY_SCRYPT` value; read to select/reject legacy versus OPAQUE flows. A complete production scheme-transition writer was not established in this bounded scan; keep transition semantics PENDING. |
| `opaqueRecord` | Nullable OPAQUE record; read and validated by OPAQUE session/recovery paths; registration and recovery completion write replacement bytes. |
| `opaqueKeyId` | Nullable key identifier paired with opaqueRecord by schema CHECK; read/revalidated by OPAQUE login/session/recovery and written with registration/recovery record. |
| `credentialVersion` | Defaults to zero; checked by sessions, challenges and OPAQUE recovery; incremented by password change/reset and recovery credential replacement. This is the revocation/version fence. |
| `migratedAt` | No production writer or consumer established in this bounded source set; PENDING, not unused. |
| `createdAt` | Database `CURRENT_TIMESTAMP` default; omitted by production credential insert/upsert. |
| `updatedAt` | Explicitly written on credential creation and legacy password change/reset upsert. The recovery-completion raw UPDATE does not include this column in the inspected statement; retain exact path-specific semantics for later reconciliation, do not silently infer a global writer. |

### 74.3 Production callers, statements and transaction boundaries

- Account registration: `POST /api/auth/register` -> `createAccountWithAudit`; inserts User and UserCredential (LEGACY_SCRYPT, version 0) and USER_REGISTERED audit in one transaction. Registration uniqueness is protected by the database unique email index; HTTP route checks are advisory prechecks, not the integrity boundary.
- Profile/avatar: `PATCH /api/account/profile`, avatar GET/POST/DELETE -> `updateUserProfileWithAudit`, `recordAvatarAccessWithAudit`, `saveUserAvatarWithAudit`, `deleteUserAvatarWithAudit`. Profile/avatar mutation and corresponding audit are transactional; avatar bytes are not copied into audit metadata.
- Password change: `PATCH /api/account/password` -> `changeLegacyPassword`; locks User then UserCredential, rejects OPAQUE scheme, conditionally changes passwordHash against the expected old hash, upserts/increments credentialVersion, revokes user sessions, deletes reset tokens and writes PASSWORD_CHANGED audit atomically.
- Password reset reservation: `reservePasswordResetToken` updates User.passwordResetRequestedAt with a conditional PostgreSQL-clock UPDATE, checks scheme, deletes previous token and inserts the new digest in one transaction. SMTP budget/delivery is outside the DB callback; `discardPasswordResetToken` locks User before deleting the reserved digest.
- Password reset consumption: `consumePasswordResetToken` locks User -> UserCredential -> PasswordResetToken; conditionally consumes the token, handles unsupported scheme without password mutation, updates User.passwordHash, upserts/increments credentialVersion, revokes sessions, deletes remaining reset tokens and writes PASSWORD_RESET_COMPLETED audit in one transaction.
- OPAQUE registration: `startOpaqueRegistrationChallenge` and `finishOpaqueRegistrationChallenge` lock User and UserCredential, validate the legacy credential/version, replace the registration record/key ID and append audit atomically. OPAQUE response generation/verification and cryptographic work remain outside database transactions as defined by their callers.
- Login/session: legacy and OPAQUE login paths read User and UserCredential fields; `persistAuthSession` / `persistOpaqueAuthSession` lock User then read/revalidate UserCredential and atomically insert AuthSession + LOGIN_SUCCESS audit. Session resolution uses a bounded raw SQL projection joining User, UserCredential and AuthSession, checks current credentialVersion and expiry, and revokes stale sessions.
- OPAQUE account recovery: `completeOpaqueAccountRecovery` revalidates the locked credential and replaces OPAQUE record/key ID while incrementing credentialVersion in the same transaction as recovery completion, dependent authorization revocation and audit.

### 74.4 Named PostgreSQL integration-test evidence

- `account-registration-audit.integration.test.ts`: account and credential creation with registration audit.
- `account-profile-audit.integration.test.ts`: nickname update, avatar save/read/delete, no sensitive avatar bytes in audit metadata, missing owner handling and audit rollback.
- `password-credential-audit.integration.test.ts`: password change/reset state, credentialVersion increment, session revocation, token deletion, audit metadata and injected-failure rollback.
- `auth-persistence.integration.test.ts`: User/credential owner constraints, lock ordering, dependent session/device/channel/challenge revocation and rollback behavior.
- `opaque-auth-session.integration.test.ts`: OPAQUE scheme/record/key/version validation, session + LOGIN_SUCCESS atomicity, stale version and invalid record rejection.
- `opaque-account-recovery-completion.integration.test.ts`: OPAQUE credential replacement/version increment and full recovery transaction atomicity.
- These PostgreSQL suites are gated by `AUTH_PERSISTENCE_TEST_DATABASE_URL`. This review inspected source and test assertions only; it did not connect to local PostgreSQL or run local tests.

### 74.5 Catalog and unresolved evidence

Relevant existing Catalog operations include account profile PATCH, avatar GET/POST/DELETE, account password PATCH, account registration POST, legacy login POST, OPAQUE login start/finish, forgot-password POST, reset-password POST, and OPAQUE registration start/finish. Their implementation and operation-key evidence remains within the 39-entry baseline; outcome branch coverage remains PENDING and must be reconciled separately.

Open field/lifecycle items retained explicitly:
- User.updatedAt general update semantics; UserCredential.migratedAt production owner/semantics; complete authScheme transition writer; any additional writers/consumers outside the reviewed source set.
- Path-specific UserCredential.updatedAt behavior during OPAQUE recovery raw UPDATE.
- Exact HTTP success/invalid/schema/rate-limit/generic-denial/503/retry/cookie/header outcomes are not proven by these service/DB tests.
- No field is classified unused. No runtime/schema/migration/test behavior/CI/workspace/database/key/deployment change was made. GOV-DB-006 remains the only ACTIVE work item; 31 Route Handler HTTP acceptance remains unopened.


## 75. CalendarSettings / CustomFestival / ChinaFestival field, caller, transaction and test crosswalk (2026-12-28)

**Exact source baseline:** `fc214b6627be9680c5f2ec2ebcaf230e1d286530`. This bounded review covers three Calendar-owned tables (34 declared columns) and their production service paths. It supplements the existing Calendar version-history and query audits; it does not close all Calendar tables, all 24 tables / 225 columns, or the Catalog HTTP outcome matrix.

### 75.1 CalendarSettings — 15 columns

| Column | Production evidence / lifecycle role |
|---|---|
| `id` | Application `randomUUID()` on settings upsert and registration initialization; primary key. The synthetic no-row read default uses an empty string only in the returned DTO and is not persisted. |
| `userId` | Logical owner reference; unique index; used for settings lookup/upsert conflict target and user-bound initialization. Production read/write first locks the User row. |
| `year` | Required upsert input; read from stored row, otherwise the requested year is returned as a non-persisted default. |
| `paperSize` | Upsert insert/default and conflict-update input; whole-row settings read. |
| `orientation` | Upsert insert/default and conflict-update input; whole-row settings read. |
| `weekStart` | Upsert insert/default and conflict-update input; whole-row settings read. |
| `lunarFormat` | Upsert insert/default and conflict-update input; whole-row settings read. |
| `showLunar` | Upsert insert/default and conflict-update input; whole-row settings read. |
| `showSolarTerms` | Upsert insert/default and conflict-update input; whole-row settings read. |
| `showFestivals` | Upsert insert/default and conflict-update input; whole-row settings read. |
| `showChinaHolidays` | Upsert insert/default and conflict-update input; whole-row settings read. |
| `showCustomFestivals` | Upsert insert/default and conflict-update input; whole-row settings read. |
| `themeColor` | Upsert insert/default and conflict-update input; whole-row settings read. |
| `createdAt` | Database `CURRENT_TIMESTAMP` default; omitted by registration initialization and settings upsert. No production update path identified. |
| `updatedAt` | Explicit application `Date` on registration initialization and settings insert/upsert; refreshed on conflict update. |

Registration creates User, default CalendarSettings and USER_REGISTERED audit in one transaction. Settings read locks User, selects the stored row or synthesizes defaults without INSERT/UPDATE, then appends CALENDAR_SETTINGS_ACCESSED in the same transaction. Settings upsert locks User, INSERTs or ON CONFLICT(userId) UPDATEs the supplied preferences plus updatedAt, then appends CALENDAR_SETTINGS_SAVED atomically.

### 75.2 CustomFestival — 8 columns

| Column | Production evidence / lifecycle role |
|---|---|
| `id` | Application UUID on create; primary key and mutation target. |
| `userId` | Logical creator/owner reference; used by personal visibility and mutation ownership predicates. |
| `name` | Validated input on create; merged strict-schema validation and update on patch; search predicate for admin public listing. |
| `startDate` | Input date converted to UTC date value on create/patch; visibility ordering and optional year-overlap filter. |
| `endDate` | Input date converted to UTC date value on create/patch; optional year-overlap filter. Database CHECK enforces endDate >= startDate. |
| `createdAt` | Explicit application timestamp on create (overrides the schema default); no production update writer identified. |
| `updatedAt` | Explicit application timestamp on create and patch. |
| `scope` | Derived from the locked persisted User role at create (ADMIN → PUBLIC; otherwise PERSONAL); used by visibility, owner authorization and admin listing. Schema default is PERSONAL, but production create writes the derived value explicitly. |

Create locks User, derives scope from current role, inserts the row and appends CUSTOM_FESTIVAL_CREATED atomically. List locks User and returns full rows under role-sensitive predicates: ADMIN sees PUBLIC only; non-admin sees own PERSONAL plus PUBLIC; deterministic order is startDate/name/id. Patch locks User and target row, enforces current owner/scope, merges and revalidates the complete input, updates name/date/updatedAt and audits in the same transaction. Delete locks User and target, applies the same owner/scope rule, deletes exactly one row and audits atomically. Admin public listing uses count plus paginated full-row query and a bounded audit event.

### 75.3 ChinaFestival — 11 columns

| Column | Production evidence / lifecycle role |
|---|---|
| `id` | Application UUID on create; primary key and update/delete target. |
| `country` | Database default CN; production create explicitly writes CN; list and mutations are country-scoped to CN. |
| `key` | Required create value; optional patch value; admin search predicate; unique with country. |
| `name` | Required create value; optional patch value; admin search predicate and deterministic list ordering. |
| `dateRule` | Validated rule JSON on create/patch; persisted schema-version-aware value; admin list returns full row. |
| `description` | Nullable; create writes input description or null; patch updates only when supplied. |
| `isActive` | Database default true; dedicated activation/deactivation writer updates it and updatedAt. |
| `sortOrder` | Database default 0; create/patch writer; admin list ordering. |
| `createdAt` | Explicit application timestamp on create (overrides DB default); no production update writer identified. |
| `updatedAt` | Explicit application timestamp on create, patch and activation/deactivation. |
| `dateRuleSchemaVersion` | Database default 1; production create explicitly writes 1; patching dateRule also resets it to 1. Parser/test boundary rejects unknown schema versions and malformed version-1 values. |

All ChinaFestival mutations recheck ADMIN under a locked User row. Create, patch, activate/deactivate and delete each persist the corresponding audit event in the same transaction. List performs country/search count and deterministic sortOrder/name/id pagination, with admin recheck and audit in the same transaction. Mutation predicates restrict targets to country CN; unsupported country targets do not mutate.

### 75.4 Named test evidence and Catalog crosswalk

- `tests/calendar-data.integration.test.ts` (26 named cases): settings read does not create/rewrite a missing row; defaults and saved preferences survive year changes; missing logical User references are rejected; custom-festival role promotion/demotion, public visibility, owner/scope isolation and mutation authorization are checked; ChinaFestival country scoping, create/activation/delete and malformed/unknown date-rule schema behavior are checked; empty reads still audit; injected audit failures roll back sensitive reads/mutations and rejected version operations fail closed.
- `tests/calendar.test.ts`: pure calendar rule/date behavior and holiday-history JSON/schema revalidation; not a persistence or HTTP acceptance substitute.
- Integration tests are gated by `AUTH_PERSISTENCE_TEST_DATABASE_URL`. This review inspected source and assertions only; it did not connect to local PostgreSQL or execute tests.
- Existing Catalog operation families mapped to these callers include settings read/patch; custom festivals GET/POST/PATCH/DELETE; and admin ChinaFestival GET/POST/PATCH/DELETE. They remain within the existing 39-entry / 31-route baseline. Implementation and operation-key persistence remain 39/39 verified; all 39 outcome-coverage states remain PENDING. Service/DB assertions do not prove HTTP status/body/header/auth/rate-limit/503/retry outcomes.

### 75.5 Limitations and disposition

- This closes a bounded field/caller/transaction/test crosswalk for 34 columns across CalendarSettings, CustomFestival and ChinaFestival; it does not close StatutoryRuleSet or AnnualHolidaySchedule's remaining importedById/whole-row consumption questions, all Calendar read/query paths, or all 24 tables / 225 columns.
- CalendarSettings createdAt and CustomFestival/ChinaFestival createdAt are database-defaulted in schema but explicitly omitted or supplied by different production paths as described above; preserve path-specific semantics.
- No column is classified unused. No runtime/schema/migration/test behavior/CI/workspace/database/key/deployment change was made. GOV-DB-006 remains the sole ACTIVE item; 31 Route Handler HTTP acceptance remains unopened.


## 76. StatutoryRuleSet / AnnualHolidaySchedule complete field, caller, transaction and maintenance crosswalk (2026-12-28)

**Exact source baseline:** `4576d1e1d5728a61bccbe6fd820c7b79c685184a`. This work package closes the remaining two Calendar version-history tables (26 declared columns) at the bounded production-source/caller/test-evidence level. It supplements §62, §75 and the existing whole-row/query/route crosswalks. It does not close Catalog HTTP outcomes or the other 19 tables in the 24-table platform inventory.

### 76.1 StatutoryRuleSet — 13 columns

| Column | Production write/read/constraint evidence |
|---|---|
| `id` | Application UUID on import; primary key; used by timeline replacement updates, admin history DTO, activation and deletion targets. |
| `country` | Schema default CN; import writes validated document country (currently CN); production reads and mutation predicates scope to CN/document country. Unique version key is country + version. |
| `schemaVersion` | Written from validated import document; revalidated by `statutoryRulesDocumentSchema` when Calendar-year and admin-history consumers parse persisted rows; supported version is literal 1. |
| `version` | Written from validated document; unique with country; consumed by Calendar DTO and admin history display. |
| `title` | Written from validated document; consumed by Calendar DTO and admin history display. |
| `legalBasis` | Validated JSON written from document; admin history serializes validated legal basis; parser checks the date in its effectiveFrom member matches the dedicated effectiveFrom column. |
| `effectiveFrom` | Dedicated date written from legalBasis.effectiveFrom; used for timeline ordering, overlap/activation calculations, year-range selection and Calendar DTO. |
| `effectiveTo` | Nullable date written from optional legalBasis.effectiveTo; used for timeline overlap/truncation and requested-year filtering; omitted from DTO when null. |
| `rules` | Validated JSON written from document; revalidated when loaded for Calendar-year data and admin history; consumed as the statutory holiday rules payload. |
| `sourceYaml` | Exact source text persisted on import; intentionally included in admin history detail DTO; not included in Calendar-year runtime DTO. |
| `isActive` | Schema default true; import deactivates same-start/overlapping timeline versions as needed; activation/deactivation mutates this field; Calendar-year consumer filters active rows. |
| `importedById` | Import writes current administrator ID as a logical User reference. No production read/DTO consumer was established in this bounded caller graph; retain as PENDING owner/attribution consumption, not unused. |
| `createdAt` | Database CURRENT_TIMESTAMP default; used for admin-history display/order and deterministic tie-breaking in Calendar-year query. |

### 76.2 AnnualHolidaySchedule — 13 columns

| Column | Production write/read/constraint evidence |
|---|---|
| `id` | Application UUID on import; primary key; consumed by admin-history DTO and activation/deletion targets. |
| `country` | Schema default CN; import writes validated document country (currently CN); production read and mutation predicates scope to CN/document country. Unique version key is country + year + version. |
| `schemaVersion` | Written from validated import document; revalidated by annual document schema when loaded for Calendar-year and admin-history consumers; supported version is literal 1. |
| `year` | Written from validated document; unique key component; activation lock key and active peer selection; Calendar-year match and history ordering/display. DB CHECK bounds 1900–2100. |
| `version` | Written from validated document; unique with country/year; consumed by Calendar DTO and admin history display. |
| `title` | Written from validated document; consumed by admin history display. |
| `notice` | Validated JSON written from document; revalidated on Calendar-year/history read; supplies publishedAt, documentNo and sourceUrl to runtime DTO. |
| `holidayPeriods` | Validated JSON written from document; revalidated on read; supplies holiday period ranges to runtime DTO. |
| `makeupWorkdays` | Validated JSON written from document; revalidated on read; supplies makeup-workday dates to runtime DTO. |
| `sourceYaml` | Exact source text persisted on import; intentionally included in admin history detail DTO; not included in Calendar-year runtime DTO. |
| `isActive` | Schema default true; import deactivates prior active schedule for country/year; activation/deactivation mutates this field; Calendar-year consumer selects active row. |
| `importedById` | Import writes current administrator ID as a logical User reference. No production read/DTO consumer was established in this bounded caller graph; retain as PENDING owner/attribution consumption, not unused. |
| `createdAt` | Database CURRENT_TIMESTAMP default; used for history order/display and import ordering in Calendar-year query. |

### 76.3 Production caller and transaction graph

- Import entry points: `POST /api/admin/holiday-rules/import` and `POST /api/admin/annual-schedules/import`. Both obtain the authenticated actor, enforce route-level ADMIN, bound JSON input, validate strict YAML request schema, parse/validate the domain document, then invoke the domain service.
- Domain mutation owner: `lib/calendar-version-drizzle.ts`. Every import/activation/deactivation/delete re-locks the User row and rechecks persisted ADMIN inside the transaction. Annual schedule operations use transaction advisory key `annual-schedule:{country}:{year}`; statutory rules use `statutory-rules:{country}`.
- Annual import deactivates the active same-country/year row(s), inserts the new complete version, then appends success audit in the same transaction. Activation serializes by country/year, deactivates active peers when enabling, updates the target, and audits atomically. Delete serializes by country/year, deletes CN target and audits atomically.
- Statutory import reads active timeline rows under country lock, adjusts prior effectiveTo / isActive boundaries for same-start, earlier-overlapping and later-covered versions, inserts the validated new version, and audits atomically. Activation serializes by country, finds overlapping active effective-date ranges, deactivates peers, updates target and audits atomically. Delete serializes by country, deletes CN target and audits atomically.
- Missing/concurrent target outcomes are returned from the mutation transaction and written as bounded failure audit events in a follow-up transaction; failure to append the rejected-operation audit fails closed. No external HTTP/SMTP/filesystem work was found in these reviewed transaction callbacks.
- Read consumers: `lib/holiday-data.ts:getHolidayDataForYear` loads CN rule/schedule rows, orders them, applies active/effective-date/year predicates, revalidates persisted JSON/schema versions, and builds the Calendar DTO. `lib/calendar-drizzle.ts:listAdminHolidayHistoryWithAudit` reads full CN history rows and appends ADMIN_HOLIDAY_HISTORY_LISTED in the same transaction; `app/admin/holidays/page.tsx` maps them through `toAdminStatutoryRuleHistory` / `toAdminAnnualScheduleHistory`, which intentionally expose sourceYaml in admin detail.
- Import `importedById` is persisted but not consumed by the Calendar-year DTO or admin history DTO. Its future attribution/retention requirement remains PENDING; no projection or schema change is proposed.

### 76.4 Test evidence

- `tests/calendar-data.integration.test.ts`: named service/DB scenarios cover concurrent annual imports (one active per country/year), concurrent statutory imports (one active same-start version), annual/statutory activation serialization across administrators, CN-only mutation boundary, not-found failure audit metadata, rejected-audit failure fail-closed behavior, domain-level ADMIN rechecks and same-transaction audit/rollback.
- `tests/holiday-import.test.ts`: annual/statutory YAML valid documents, malformed YAML, duplicate mapping keys, unknown fields, impossible dates, cross-year/reversed/overlapping holiday ranges, duplicate or overlapping makeup days, duplicate rule IDs, statutory effective date order and partial-citizen beneficiary validation.
- `tests/calendar.test.ts`: persisted JSON revalidation for statutory and annual history DTOs, unsupported schema version and invalid date/range rejection.
- `tests/admin-api-schemas.test.ts`: strict active-state patch and UUID route ID contracts. These are schema tests, not HTTP handler acceptance.
- Integration suites require `AUTH_PERSISTENCE_TEST_DATABASE_URL`. This work package inspected source and assertions only; it did not connect to local PostgreSQL or execute tests.

### 76.5 HTTP and closure boundary

- The existing six-handler/ten-method admin Calendar route crosswalk remains `SOURCE_SERVICE_TEST_CROSSWALK_COMPLETE_HTTP_ACCEPTANCE_OPEN`. Import routes have known 401/403/400/413/422/201/409 branches; PATCH/DELETE routes have known auth, validation, missing-target, success and failure branches, but no dedicated HTTP invocation suite was found at the audited baseline.
- Service/database concurrency and audit assertions do not prove route status/body/header/auth/session/size-limit/catch-branch outcomes. Catalog baseline remains 39 entries / 31 paths, 39/39 implementation verified, 39/39 operation-key persisted, and 39/39 outcome coverage PENDING.
- This completes the bounded Calendar persistence evidence for all five Calendar-owned tables (CalendarSettings, CustomFestival, ChinaFestival, StatutoryRuleSet, AnnualHolidaySchedule), 60 declared columns, when read together with §§75–76 and existing §62. It does not close platform-wide 24-table/225-column evidence, transaction/helper completeness, Catalog outcomes, or HTTP acceptance. No field is classified unused.
- No runtime/schema/migration/test behavior/CI/workspace/database/key/deployment change was made. GOV-DB-006 remains the sole ACTIVE item; HTTP acceptance remains unopened until the overall GOV-DB-006 evidence review is formally closed.


## 77. OpaqueServerKeyVersion / AuthKeyRotation key-registry and rotation-intent evidence (2026-12-28)

**Exact source baseline:** `0b4dfb6b23deffb0b684eb555003103cf01025dd`. This bounded review covers the two remaining key-management tables (17 declared columns), the metadata registration/audit scripts, the rotation-intent writer, key-registry comparison logic, and named unit-test assertions. It does not implement or imply completion of an operational KEK rotation lifecycle.

### 77.1 OpaqueServerKeyVersion — 7 columns

| Column | Production write/read/constraint evidence |
|---|---|
| `id` | Key-provider key ID; registration script locks and indexes existing rows by ID, inserts missing metadata, registry audit compares file inventory by ID; primary key and logical key identity. |
| `purpose` | Registration writes the provider-declared purpose; audit compares file and DB purpose; rotation-intent service selects and verifies both endpoints are KEK. |
| `status` | Schema default ACTIVE; registration inserts non-active KEK inventory as RETIRING and other configured keys as ACTIVE; audit reads status and checks material/active-selector consistency; partial unique index permits at most one ACTIVE per purpose. |
| `algorithm` | Registration writes provider algorithm; audit compares the DB algorithm with metadata-only file inventory. |
| `createdAt` | Database `CURRENT_TIMESTAMP` default; registration omits it. |
| `activatedAt` | Registration explicitly supplies application `Date` for ACTIVE initial entries and null for non-active KEK entries. No subsequent activation transition writer was found in this bounded production caller graph; PENDING. |
| `retiredAt` | Nullable schema field. No production writer/retirement command was found in the bounded caller graph; PENDING, not unused. |

### 77.2 AuthKeyRotation — 10 columns

| Column | Production write/read/constraint evidence |
|---|---|
| `id` | `startAuthKeyRotation` creates an application UUID and returns it to the caller; primary key. |
| `oldKekId` | Rotation-intent writer locks the referenced key-version rows in stable ID order and validates the old endpoint is KEK and ACTIVE or RETIRING. |
| `newKekId` | Same locked endpoint validation; new endpoint must be KEK and PREPARED. |
| `status` | Schema default PREPARING; writer inserts an initial intent and checks for an existing nonterminal rotation. No status-transition writer was found. |
| `failureCode` | Nullable schema field; no production writer/consumer found in the bounded caller graph; PENDING. |
| `startedAt` | Database `CURRENT_TIMESTAMP` default; writer omits it. |
| `updatedAt` | Rotation-intent writer explicitly supplies application `Date` at initial INSERT; no subsequent update path found. |
| `completedAt` | Nullable schema field; no production completion/abort writer found. |
| `oldKekPurpose` | Writer explicitly writes KEK; database CHECK requires KEK. |
| `newKekPurpose` | Writer explicitly writes KEK; database CHECK requires KEK. |

### 77.3 SQL/Drizzle statements, transaction and helper graph

- `scripts/register-auth-key-metadata.ts`: reads key-file metadata and active KEK through KeyProvider before opening a serializable DB transaction; locks the existing `OpaqueServerKeyVersion` rows ordered by ID; verifies file/DB inventory, purpose, algorithm, retired-material and active-selector consistency; inserts only missing metadata and never rewrites existing lifecycle states. Key-provider/file I/O is outside the DB transaction.
- `scripts/audit-auth-key-registry.ts`: obtains file metadata and active selector, performs a read-only Drizzle SELECT of id/purpose/status/algorithm, and calls `auditKeyRegistry`; reports findings and exits nonzero without mutating either source. Provider I/O and database SELECT are not wrapped in a transaction.
- `lib/security/key-registry-audit.ts`: pure comparison helper; detects duplicate IDs, missing registry/material, purpose/algorithm mismatch, retired key material still present, active KEK mismatch/missing registration, ambiguous non-KEK selector and non-KEK active-state mismatch.
- `lib/security/auth-key-rotation.ts:startAuthKeyRotation`: validates input bounds and distinct IDs; in a serializable transaction locks both key rows ordered by ID, validates old/new KEK purposes and states, checks for an in-flight operation, and inserts one PREPARING intent. PostgreSQL unique violation and serialization failure are translated to a null conflict result. This is an intent-creation path only, not a state machine executor.
- No external HTTP/SMTP/filesystem operation occurs inside the reviewed database transaction callback. The registration script's provider/file reads are completed before the DB transaction begins.

### 77.4 Named tests and operational boundary

- `tests/key-registry-audit.test.ts`: named cases cover consistent inventory, separate OPAQUE dummy record, missing registry metadata, missing key material, retired material still in file, ambiguous non-KEK versions, non-KEK active registration, active KEK mismatch, purpose/algorithm mismatch, PREPARED KEK acceptance and PREPARED material absence/selector rejection.
- `tests/file-key-provider.test.ts` and `tests/init-auth-key-file.test.ts`: exercise key-file provider inventory, active KEK selection, wrap/unwrap context binding, invalid material/permissions and no-overwrite initialization behavior. These are unit tests, not PostgreSQL rotation-state transition acceptance.
- `docs/security/auth-key-management.md` and `docs/security/kek-rotation-runbook.md` explicitly state that automated prepare/switch/reconcile, envelope reference scanning, rewrap, retirement and crash recovery commands are not implemented. The runbook is a target procedure, not proof of operational implementation.
- These are maintenance/key-registry operations, not additions to the 39-entry / 31-route HTTP Operation Catalog. No Catalog entry or HTTP outcome is inferred from the script/service tests.

### 77.5 PENDING disposition and closure boundary

- OpaqueServerKeyVersion `activatedAt` subsequent transitions and `retiredAt` writer remain PENDING.
- AuthKeyRotation has only initial PREPARING intent creation established. All subsequent state transitions, failureCode/completedAt writers, crash reconciliation, cross-process rotation lock, prepare/switch, selector synchronization, persisted-envelope reference model/scan, rewrap, zero-reference retirement and operational audit remain PENDING.
- The schema's indexes/CHECKs and the serializable intent-creation transaction do not constitute the complete rotation protocol. Do not implement key rotation or modify key lifecycle behavior within this evidence-only work package.
- No field is classified unused. No runtime/schema/migration/test behavior/CI/workspace/database/key/deployment change was made. GOV-DB-006 remains the sole ACTIVE work item; the 31 Route Handler HTTP acceptance queue remains unopened.


## 78. Transaction callback body and indirect provider-I/O boundary audit (2026-12-28)

**Audited source baseline:** 33c4312f2df1ff212064f7bf863d12936a5b9b7d. This is a bounded continuation of GOV-DB-006; it does not close the repository-wide dynamic call graph or start Route Handler HTTP acceptance.

### 78.1 Literal transaction callback inventory

- Re-reviewed all 23 transaction-owning library modules and all 50 literal transaction callback bodies already recorded by the lexical inventory. Module/callback counts: lib/auth-rate-limit.ts 0 (atomic UPSERT, no transaction callback); lib/calendar-drizzle.ts 13; lib/calendar-version-drizzle.ts 7; lib/security/account-devices.ts 1; lib/security/account-profile-audit.ts 4; lib/security/account-registration.ts 1; lib/security/auth-key-rotation.ts 1; lib/security/auth-persistence.ts 3; lib/security/device-enrollment.ts 2; lib/security/login-audit.ts 1; lib/security/opaque-account-recovery-completion.ts 1; lib/security/opaque-account-recovery-email.ts 2; lib/security/opaque-login-state.ts 1; lib/security/opaque-recovery-code-consumption.ts 1; lib/security/opaque-recovery-code-store.ts 1; lib/security/opaque-recovery-registration.ts 1; lib/security/opaque-registration.ts 2; lib/security/password-change.ts 1; lib/security/password-reset-consumption.ts 1; lib/security/password-reset-email-control.ts 2; lib/security/password-reset-request-audit.ts 0 (direct insert, no transaction callback); lib/security/password-reset.ts 2; lib/session.ts 2.
- No direct HTTP/SMTP/network, filesystem, cookie, or key-provider API invocation was found in the 50 callback bodies. This is a source-body finding, not a proof that indirectly invoked callbacks/helpers cannot perform such work.
- Reviewed helper calls include Calendar row/admin locks, transaction-passed list/audit helpers, database-clock reads, auth audit metadata construction, session revocation, device proof-message serialization, and password-reset revocation. The known password-reset revokeSessions production default is the DB-only revokeUserAuthSessions(tx, userId); the throwing override is test fault injection. completeRecoveryWithChallenge retains a generic callback contract whose reviewed callers are test-only; no production route caller was established in the bounded direct-entry inventory.

### 78.2 Confirmed indirect cold-provider filesystem path

- Production entry: app/api/account/opaque-recovery-codes/route.ts calls replaceOpaqueRecoveryCodeSet(db, ..., consumeFreshAuthorization).
- lib/security/opaque-recovery-code-store.ts invokes consumeFreshAuthorization(tx, ...) while its PostgreSQL transaction is open.
- The production callback calls consumeOpaqueLoginState(tx, ...), then withOpaqueServer(... server.finishLogin(...)). Both helpers call getKeyProvider().
- lib/security/key-provider-factory.ts lazily initializes providerPromise with FileKeyProvider.create(configuredPath) when the process has no cached provider. FileKeyProvider.create performs filesystem operations including realpath, lstat, open, bounded file reads and handle close.
- Therefore, if the process/provider cache is cold on this route, key-file filesystem I/O can occur while the recovery-code replacement transaction is open. A warm cache avoids the file load, but does not eliminate the code-path possibility after process restart. The subsequent OPAQUE finishLogin is in-process protocol computation, not an HTTP request; it is also awaited inside the transaction callback.
- The normal OPAQUE login-finish route passes the application database to consumeOpaqueLoginState before invoking withOpaqueServer, so its reviewed sequence does not establish the same caller-owned transaction boundary. Do not generalize that normal login path to the recovery-code route.

### 78.3 Test and disposition boundary

- tests/opaque-login-http.integration.test.ts covers recovery-code issue/rotation, one-time proof replay rejection, persisted code hashes and audit events. Its reviewed flow does not establish a cold-provider restart between proof creation and recovery-code completion.
- tests/opaque-login-completion.integration.test.ts passes the database directly to consumeOpaqueLoginState; this does not test the transaction-passed consumer path used by recovery-code replacement.
- tests/opaque-login-state.integration.test.ts covers encryption, identity binding, expiry, single consumption, concurrency and tamper behavior; it does not prove the recovery-code route's cold-provider filesystem boundary is absent.
- Keep transactionHelperAudit / global helper graph PARTIAL_OPEN. Record the cold-provider filesystem edge as an explicit unresolved boundary for disposition in the existing GOV-DB-006 queue. Do not change runtime code, move provider initialization, alter transaction semantics, or claim the path is DB-only in this evidence-only batch.
- No direct external HTTP/SMTP call was identified in the reviewed transaction callbacks. The finding above is filesystem I/O via a lazy provider, not an HTTP call. Catalog remains 39 entries / 31 routes, 39/39 implementation verified, 39/39 operation-key persisted, and 39/39 outcome coverage PENDING. The 31 Route Handler HTTP acceptance work remains unstarted.
- Limitations: this review is bounded to the 23 inventoried modules, 50 literal callback bodies, and the named production callback path. It does not prove all computed/dynamic dispatch, every transitive helper or every provider adapter. No local PostgreSQL tests or runtime cold-start experiment was executed; no field is classified unused.


## 79. Cold-provider callback ordering and disposition evidence (2026-12-28)

**Follow-up source baseline:** 2fbf83c11f9459c5884d18d6abdd28a49b1f3030. This follow-up narrows the existing §78 finding to the exact production ordering and the missing cold-process test; it remains within GOV-DB-006 and does not implement a remediation.

### 79.1 Exact route and transaction ordering

- `app/api/account/opaque-recovery-codes/route.ts` performs a credential lookup, then calls `replaceOpaqueRecoveryCodeSet(db, ..., async (tx, authorization) => ...)`. The callback consumes the encrypted challenge through `consumeOpaqueLoginState(tx, ...)`, parses and validates the stored credential version, and then awaits `withOpaqueServer(... server.finishLogin(...))`.
- `replaceOpaqueRecoveryCodeSet` opens `database.transaction(async (tx) => ...)` before invoking the supplied `consumeFreshAuthorization(tx, ...)`. Therefore both key-provider accesses in the callback occur after the PostgreSQL transaction has opened.
- `consumeOpaqueLoginState` claims and reads the one-time state using the supplied transaction, then calls `getKeyProvider()` to unwrap the DEK. `withOpaqueServer` subsequently calls `getKeyProvider()` to load the OPAQUE server setup before running `finishLogin`.

### 79.2 Cold/warm process lifecycle

- `providerPromise` is module-scoped and initialized lazily by `getKeyProvider()`. A successful initialization is cached only in the current process. A process restart returns the module to the cold state.
- The recovery-code route has no explicit pre-transaction provider initialization. Consequently, a request handled by a process whose provider cache is empty can trigger `FileKeyProvider.create` inside the already-open replacement transaction.
- The file provider performs `realpath`, `lstat`, `open`, file `stat`, bounded `read`, and `close`. Warm-cache execution avoids this particular file load but cannot prove the cold-process path safe.
- The ordinary OPAQUE login-finish route's reviewed executor sequence is not equivalent: it does not establish the same caller-owned transaction around the transaction-passed recovery-code callback.

### 79.3 Test gap, disposition and closure conditions

- Existing `tests/opaque-login-http.integration.test.ts` verifies issue/rotation/replay and persisted hash/audit/database outcomes, but no reviewed test starts a fresh process with an empty provider cache and asserts filesystem-versus-transaction ordering. Direct-DB state-consumption tests are not equivalent to the recovery-code callback path.
- Disposition remains **UNDECIDED / PENDING**. No runtime, transaction, schema, migration, or test behavior change is authorized by this evidence-only continuation.
- Before closing this boundary, record whether filesystem key-provider initialization is permitted inside a PostgreSQL transaction. If it is not permitted, any remediation must load the provider/key material before opening the transaction while preserving one-time proof consumption, credential-version validation, atomic recovery-code replacement, replay rejection and audit rollback behavior.
- Required evidence: a fresh-process/cold-cache integration test proving the selected ordering; assertions for proof replay, rollback and persisted audit/database outcomes; and a renewed indirect callback review. Until then, keep the global transaction/helper graph `PARTIAL_OPEN` and do not classify this path as DB-only.
- Catalog remains 39 entries / 31 route paths: 39/39 implementation verified, 39/39 operation-key persisted, 39/39 outcome coverage PENDING. The 31 Route Handler HTTP acceptance queue remains unopened.


## 80. AuthAuditEvent production read-side and immutable-ledger ACL crosswalk (2026-12-28)

**Follow-up source baseline:** 18e7a9ee27e05f3c045a429535a25e87511feb56. This bounded continuation focuses on production read callers, query/UI surfaces, runtime ACL and named test readbacks for the existing eight-column AuthAuditEvent table. It remains within GOV-DB-006; it does not create an audit-query feature or alter the ledger.

### 80.1 Production read/write surface review

- Reviewed all 31 `app/api/**/route.ts` Route Handler files and 13 application page files. No direct `AuthAuditEvent` read/query reference was found in those route or page surfaces.
- Reviewed 21 bounded library service/schema files, including the existing audit helpers and SSO persistence callers. The observed production audit interactions are insert surfaces; no production `.from(authAuditEvent)` reader or UPDATE/DELETE writer was established in this set.
- Existing writer surfaces remain those listed in `reviewAudit.authAuditEventLifecycleCrosswalk.productionWriteSurfaces` and the OPAQUE/device/recovery/password persistence services. Do not interpret absence of a read path in this bounded scan as proof that no indirect/dynamic consumer exists.

### 80.2 Runtime ACL and immutable-ledger test evidence

- `drizzle/migrations/0001_audit_ledger_runtime_acl.sql` revokes all privileges on `AuthAuditEvent` from PUBLIC and `calendar_runtime`, then grants only SELECT and INSERT to `calendar_runtime`.
- `scripts/assert-audit-ledger-privileges.mjs` checks the runtime identity/table owner and the SELECT/INSERT versus UPDATE/DELETE privilege boundary. `tests/audit-ledger-immutability.integration.test.ts` verifies the runtime role can append/read audit events but cannot update, delete or truncate the ledger.
- Named audit integration tests read back rows to assert event IDs, actor/session binding, event type/result and atomic rollback behavior. Those are test readbacks and do not establish a production audit query API or UI.

### 80.3 Read-side disposition and stage boundary

- Production audit query route, admin audit page, retention/export consumer and their caller/test crosswalk were not established in the reviewed application surfaces. The runtime SELECT grant is permission evidence only; it is not proof of a production reader.
- Keep AuthAuditEvent read-side consumer, retention and export lifecycle PENDING in GOV-DB-006. Do not add a route, UI, query service, retention job or new Operation Catalog entry in this evidence-only work package. Any admin-facing audit-query product/governance workflow remains assigned to Stage 9.
- No column is classified unused. No runtime/schema/migration/test behavior/CI/workspace/database change was made. Catalog remains 39 entries / 31 route paths, 39/39 implementation verified, 39/39 operation-key persisted, and 39/39 outcome coverage PENDING; 31 Route Handler HTTP acceptance remains unopened.
- Limitations: bounded direct reference scan, not AST/whole-program SQL reachability; no live PostgreSQL catalog query or local integration test execution.


## 81. User / UserCredential timestamp and authScheme transition disposition (2026-12-28)

**Follow-up source baseline:** 0aee623ec0585dc8735f1a0556522d259e2c6da7. This bounded follow-up resolves the exact production write semantics behind the previously pending `User.updatedAt`, `UserCredential.updatedAt`, `UserCredential.migratedAt` and `authScheme` fields. It records current behavior only; no credential cutover or timestamp normalization is implemented.

### 81.1 User.updatedAt and UserCredential.updatedAt

- Drizzle schema declares both `User.updatedAt` and `UserCredential.updatedAt` NOT NULL without a database default. Registration explicitly supplies a timestamp for User; the dedicated OPAQUE test fixture also supplies it.
- Profile nickname update does not set `User.updatedAt`; avatar save/delete updates `avatarUpdatedAt` instead. Legacy password change/reset updates `passwordHash` without updating `User.updatedAt`. OPAQUE recovery completion locks User but does not mutate its timestamp. Therefore no uniform User last-modified semantic is established.
- `UserCredential.updatedAt` is explicitly set on legacy credential insert/upsert using PostgreSQL CURRENT_TIMESTAMP and on OPAQUE registration initialization/enrollment using a PostgreSQL clock value. The OPAQUE recovery completion raw UPDATE changes `opaqueRecord`, `opaqueKeyId` and `credentialVersion` without changing `UserCredential.updatedAt`; retain this path-specific discrepancy as PENDING rather than silently normalizing it.

### 81.2 migratedAt and authScheme cutover

- `UserCredential.migratedAt` is nullable with no default. No production writer or reader was found in the bounded source review; its intended migration contract remains PENDING, not unused.
- OPAQUE registration start/finish accepts only `LEGACY_SCRYPT` and writes `opaqueRecord` / `opaqueKeyId` while retaining `authScheme = LEGACY_SCRYPT`. OPAQUE login start/finish require `authScheme = OPAQUE`. OPAQUE recovery completion requires and preserves OPAQUE; it does not perform the cutover.
- `tests/opaque-login-http.integration.test.ts` explicitly documents the enrolled L1 state (LEGACY_SCRYPT plus an OPAQUE record) and asserts the scheme remains LEGACY_SCRYPT until an explicit cutover; the isolated `scripts/seed-opaque-test-account.ts` fixture inserts an OPAQUE account but is not a production transition path. No production authScheme transition to OPAQUE was found in the bounded services/routes.
- Therefore OPAQUE enrollment is not equivalent to OPAQUE scheme activation. The production cutover mechanism and migratedAt semantics remain PENDING; do not infer them from test fixtures or implement a cutover within GOV-DB-006.

### 81.3 Test and disposition boundary

- Named source/test evidence: `opaque-login-http`, `opaque-account-recovery-completion`, `account-profile-audit`, `password-credential-audit`, and `account-registration-audit` integration suites. Their reviewed assertions cover credential outcomes and the explicit L1 scheme behavior, but do not establish consistent User/UserCredential updatedAt semantics across all mutation paths.
- Keep these fields/path semantics PENDING; no field is classified unused. No runtime/schema/migration/test behavior change was made. Catalog remains 39 entries / 31 route paths, 39/39 implementation verified, 39/39 operation-key persisted, and 39/39 outcome coverage PENDING. Route Handler HTTP acceptance remains unopened.
- Limitations: bounded production source/test/fixture review, not a whole-program dynamic call graph; no local PostgreSQL connection or test execution.


## 82. Exact 24-table / 225-column schema-to-crosswalk parity reconciliation (2026-12-28)

**Reconciliation baseline:** `ecab155d4997ac1c6e4cf714cb373f1350f68623`. The existing `schemaColumnInventory` was compared programmatically against the existing table-specific field evidence/crosswalks. This is a manifest coverage reconciliation within GOV-DB-006, not a claim of runtime CRUD completeness.

### 82.1 Exact coverage result

- Schema inventory: 24 tables / 225 columns. Existing domain crosswalks: 24 tables / 225 columns. Exact table and column set comparison: 0 missing tables, 0 extra tables, 0 missing columns, 0 extra columns.
- Table counts: User 11; UserCredential 9; AuthDevice 10; AuthSession 9; DeviceEnrollmentChallenge 10; OpaqueServerKeyVersion 7; AuthKeyRotation 10; OpaqueAccountRecovery 11; OpaqueAccountRecoveryToken 6; OpaqueRecoveryCode 8; OpaqueRecoveryRegistrationChallenge 7; RecoveryChallenge 10; SecureChannel 17; AuthAuditEvent 8; AuthRateLimit 4; OpaqueLoginState 9; OpaqueRegistrationChallenge 6; PasswordResetEmailControl 8; PasswordResetToken 5; CalendarSettings 15; CustomFestival 8; ChinaFestival 11; StatutoryRuleSet 13; AnnualHolidaySchedule 13.
- Reused evidence sources are the existing User/Credential, device/enrollment, session, key-version/rotation, recovery, SecureChannel, audit-event, rate-limit/password-reset, OPAQUE login/registration, CalendarSettings/festival and Calendar version-history crosswalks. No parallel matrix or new tracker was created.

### 82.2 Interpretation and remaining boundaries

- This proves every declared column has an entry in the existing field-level or declared lifecycle crosswalk; it does not prove every lifecycle is implemented or every field has a production writer. Explicit PENDING statuses remain for missing writers/readers, database-default-only evidence, fixture-only use, incomplete key/channel/recovery lifecycle and unresolved timestamp/scheme/provider semantics.
- The earlier 71-column positive property-reference scan gap remains a scan signal only. The exact crosswalk match does not reclassify those fields as unused or erase their PENDING dispositions.
- This comparison does not replace runtime PostgreSQL catalog parity, whole-program dynamic caller analysis, transaction/helper disposition or named business-result tests. No schema/runtime/migration/test behavior/local DB/deployment change was made.
- GOV-DB-006 remains ACTIVE while the bounded transaction/helper graph and remaining catalog consistency evidence are reconciled. Catalog remains 39 entries / 31 route paths, 39/39 implementation verified, 39/39 operation-key persisted, and 39/39 outcome coverage PENDING. The 31 Route Handler HTTP acceptance queue remains unopened.


## 83. GOV-DB-006 bounded evidence closure and next G4 acceptance gate (2026-12-28)

**Closure baseline:** `ba7390a4d841a1dc20593ff43ec21e4f10c0886c`; PR Shared CI Run `52249793983` / Job `161578155084` completed success (46/46 steps). This closes the bounded 24-table / 225-column CRUD and Catalog consistency evidence work item, not Stage 1 G4 as a whole.

### 83.1 GOV-DB-006 closure evidence

- Exact schema-to-crosswalk reconciliation: 24/24 tables and 225/225 columns; no missing/extra table or column identities.
- Bounded transaction/helper review: 23 transaction-owning modules and 50 literal callback bodies reviewed; named indirect edges and the cold-provider filesystem path are recorded. The global graph is not represented as a whole-program dynamic proof; unresolved boundaries remain explicitly deferred.
- Catalog: 39/39 entries implementation-verified and 39/39 operation-key-persisted. Outcome coverage remains 39/39 PENDING and is not promoted to accepted by this closure.
- Unknown/unobserved columns remain PENDING, never unused. No runtime/schema/migration/test behavior change was made; no local PostgreSQL or local test execution was performed.
- GOV-DB-006 is CLOSED as a bounded evidence reconciliation item. Its deferred findings are assigned to their existing future stages in the manifest closure record; they do not create parallel active work items.

### 83.2 Next and only active item: GOV-API-001

- Activate the existing `GOV-API-001` for Stage 1 G4 actual-handler HTTP acceptance: 31 Route Handler paths / 39 HTTP methods. Reuse the existing `routeHandlerAudit`, Calendar user/admin acceptance audits and SSO acceptance audit; do not create a parallel route matrix.
- Existing detailed source/service crosswalks cover 5 Calendar user methods, 10 Calendar admin methods and 18 SSO core methods. The remaining six methods are avatar GET/POST/DELETE, profile PATCH, devices GET and device DELETE. All 39 methods remain HTTP-unaccepted.
- Every method must invoke the actual handler and assert status/body/DTO/headers/cookies/cache, auth/authorization/rate-limit/request parsing, DB before/after, audit metadata/outcome/rollback, and retry/replay branches as applicable. Deferred `after()` and SMTP outcomes must be covered where used.
- The suite must run in default PR Shared CI; the existing opt-in suite is not accepted coverage while its flag is absent. Service/DB tests do not substitute for HTTP handler tests.
- After GOV-API-001 closes, the only next item is the existing 13 REVIEW_REQUIRED asset and logger-owner disposition work package; do not activate it before route acceptance closes.
- Stage 1 G4 remains IN_PROGRESS. The 13 REVIEW_REQUIRED assets and logger ownership blocker remain in the existing queue and are not opened in parallel with GOV-API-001.


## 84. GOV-API-001 first HTTP acceptance batch — account profile, avatar and devices (2026-12-28)

### 84.1 Scope

The first actual-handler HTTP batch covers six methods across four existing route files: PATCH /api/account/profile; GET/POST/DELETE /api/account/avatar; GET /api/account/devices; and DELETE /api/account/devices/[deviceId]. This remains a bounded sub-batch of the single active GOV-API-001 work item; it does not open a second work item.

### 84.2 Test harness and evidence

- New integration suite: tests/account-management-http.integration.test.ts. It launches an isolated Next.js dev server with a unique NEXT_DIST_DIR, connects only to AUTH_PERSISTENCE_TEST_DATABASE_URL, creates unique user/session/device fixtures and removes user-owned fixtures after the HTTP run.
- The suite invokes actual HTTP methods and asserts authentication gates, profile JSON size/shape, persisted nickname and audit event; avatar form/file validation, 2 MiB file limit, Content-Type/Cache-Control/nosniff response headers, exact byte persistence/readback/delete and audit events; per-user 429 rate limiting; device owner scoping, list DTO, invalid/missing/foreign IDs, dependent session revocation, current-session cookie deletion and audit results. Content-Length is not asserted because it was not exposed by the observed Next.js dev HTTP Response; byte length is verified from the returned body.
- scripts/run-integration-tests.mjs already discovers all *.integration.test.ts files. The default PR Shared CI integration-test step now sets ACCOUNT_HTTP_TEST_ENABLED=true, so this test is not silently skipped in the required CI gate. Local execution remains opt-in and requires the explicitly configured test DB.
- The suite leaves immutable AuthAuditEvent rows as test evidence in the disposable CI database; fixture cleanup removes user-owned mutable rows. It never creates or resets a local database.

### 84.3 Explicit limits

- This batch does not accept all 39 HTTP methods; it covers six. HTTP database/audit failure-injection branches need a safe cross-process injection design and remain PENDING; existing service-level rollback tests are not substituted for HTTP acceptance.
- The batch is not accepted until the exact PR Shared CI run for its commit succeeds. GOV-API-001 remains the only active item; next sub-batch is the existing Calendar user/admin route acceptance group, not a parallel work item.


## 85. GOV-API-001 second HTTP acceptance batch — Calendar user routes (2026-12-28)

- 本工作包覆盖五个实际HTTP方法：GET/POST `/api/festivals`、PATCH/DELETE `/api/festivals/[id]`、PATCH `/api/settings`。仍属于唯一活动项GOV-API-001，不新建并行事项。
- 新增 `tests/calendar-user-http.integration.test.ts`，启动隔离Next.js dev server，仅使用显式 `AUTH_PERSISTENCE_TEST_DATABASE_URL`；创建唯一ADMIN/USER/session fixtures并清理用户拥有的数据。
- GET覆盖query校验、匿名拒绝、USER个人+公共可见性、foreign personal隔离、ADMIN分页DTO及read audit。POST覆盖malformed/oversized/schema-invalid、匿名拒绝、ADMIN创建PUBLIC与USER创建PERSONAL。PATCH/DELETE覆盖ID/body/date/owner边界、成功DTO及数据库更新/删除。Settings PATCH覆盖400/413/422、响应DTO/ISO updatedAt、DB读回及审计operationKey。
- 默认PR Shared CI新增 `CALENDAR_USER_HTTP_TEST_ENABLED=true`；集成runner自动发现测试文件。本地仍需显式启用并使用用户配置的测试数据库。
- 当前提交的精确PR Shared CI待验，五个方法保持IMPLEMENTED_PENDING_PR_SHARED_CI。HTTP audit/database failure injection与route rollback/catch分支仍PENDING；不得用service-level rollback替代HTTP证据。
- 前一账号管理六方法已由PR Shared CI Run `52253892300`（46/46）验证。当前批次CI通过后，唯一下一子批次为既有Calendar admin十个方法；SSO十八个方法继续留在同一工作项队列。
- 未修改生产Route Handler、service、schema、migration或数据库行为。


### §85 evidence reconciliation addendum — 2026-12-28

- The 31-path / 39-method inventory is unique and rechecked against routeHandlerAudit.behaviorCrosswalk. The previous detailed-group remainingMethods list double-counted GET/DELETE /api/account/devices already present in the SSO method crosswalk and omitted POST /api/auth/opaque/login/start and /finish. It is corrected to six unique methods: avatar GET/POST/DELETE, profile PATCH and OPAQUE login start/finish.
- Account-management six methods plus Calendar user five methods give 11 unique actual-handler HTTP suites executed in default Shared CI; 28 methods remain without an HTTP suite. Zero methods are fully accepted yet because failure-injection/catch-branch HTTP evidence remains open.


## 86. GOV-API-001 third HTTP acceptance batch — Calendar admin routes (2026-12-28)

### 86.1 Scope and actual methods

This bounded sub-batch covers the ten existing Calendar admin HTTP methods across six Route Handler files:
- GET/POST `/api/admin/china-festivals`;
- PATCH/DELETE `/api/admin/china-festivals/[id]`;
- POST `/api/admin/annual-schedules/import`;
- PATCH/DELETE `/api/admin/annual-schedules/[id]`;
- POST `/api/admin/holiday-rules/import`;
- PATCH/DELETE `/api/admin/holiday-rules/[id]`.

It remains inside the sole active GOV-API-001 work item. No production handler, service, schema, migration, or database behavior is changed.

### 86.2 HTTP harness and assertions

- New suite `tests/calendar-admin-http.integration.test.ts` starts an isolated Next.js dev server with a unique `NEXT_DIST_DIR`, uses only the explicitly configured `AUTH_PERSISTENCE_TEST_DATABASE_URL`, and creates unique ADMIN/USER/session fixtures.
- All ten methods are invoked over HTTP. The suite asserts anonymous rejection and persisted USER-role denial; ChinaFestival duplicate-query and Zod validation, paging DTO, create/conflict/update/activation/delete and PostgreSQL readback; both YAML imports' malformed-document rejection, successful response and persisted source/document fields; annual/statutory activation/deactivation, deletion, not-found behavior and DB absence.
- Successful handler outcomes are checked against persisted AuthAuditEvent event types and exact operationKey metadata. Test-owned festival/version/audit/user fixtures are removed in cleanup.
- Default PR Shared CI enables `CALENDAR_ADMIN_HTTP_TEST_ENABLED=true`; the existing integration runner discovers the suite without a parallel workflow or runner.

### 86.3 Acceptance limits

- The suite does not yet inject HTTP-path database/audit failures for every route/method, nor prove every Route Handler catch/rollback/fail-closed branch. Existing service-level rollback tests are not substituted for HTTP failure-branch evidence; these remain PENDING.
- The ten methods remain IMPLEMENTED_PENDING_PR_SHARED_CI until the exact PR Shared CI for the implementation commit succeeds. No local database was created or used; no local test execution is claimed.
- The preceding 11 methods (six account-management and five Calendar user) are CI_VERIFIED by their exact commit/run evidence. After this sub-batch's exact CI verification, the next and only sub-batch is the existing SSO core HTTP group; no parallel work item is opened.


## 87. GOV-API-001 Calendar admin CI cleanup correction (2026-12-28)

### 87.1 Exact failure evidence

- The first Calendar admin HTTP implementation commit `72ba1507dc92485d7c4b53ff3397e17f77b83dbc` ran under PR Shared CI Run `52256973051` and failed in the integration test job.
- The runner reported 154 tests: 152 passed, one skipped, one failed. The failing test was `tests/calendar-admin-http.integration.test.ts`; the failure occurred in its `finally` cleanup, when it attempted to DELETE `AuthAuditEvent` rows and PostgreSQL returned SQLSTATE `42501` (`permission denied for table AuthAuditEvent`).
- The route assertions had reached cleanup; the failure is a test-fixture cleanup defect, not a reason to weaken the append-only audit-ledger ACL.

### 87.2 Corrective boundary

- Remove the test's direct DELETE against `AuthAuditEvent`. Immutable audit rows generated by the test remain in the test database as append-only evidence; test-owned festival, annual/statutory schedule and user/session fixtures continue to be cleaned using their authorized ownership paths.
- Do not grant DELETE/TRUNCATE or otherwise relax the production audit privilege boundary to make test cleanup pass.
- The correction is a follow-up commit because the first implementation commit is already published and history rewriting is prohibited. The exact PR Shared CI for the correction must pass before the ten methods can be marked CI_VERIFIED.
- HTTP database/audit failure injection and route catch/rollback/fail-closed evidence remain separately PENDING.


## 88. GOV-API-001 Calendar festival empty PATCH validation correction (2026-12-28)

### 88.1 Exact CI failure evidence

- Follow-up commit `b2a8e7dad8338f70dac95d3d83db54222fdf664a` removed forbidden DELETE of append-only `AuthAuditEvent` rows, but exact PR Shared CI Run `52258006985` still failed in integration tests.
- The runner reported 154 tests: 152 passed, one skipped, one failed. Failure: `tests/calendar-admin-http.integration.test.ts:216`, where an empty PATCH body `{}` returned HTTP 200 instead of expected 422.
- Source inspection of `app/api/admin/china-festivals/[id]/route.ts` showed that `chinaFestivalInputSchema.partial()` can materialize the `sortOrder` default for an otherwise empty object. The route then saw a non-empty parsed object and incorrectly accepted a no-op PATCH.

### 88.2 Corrective change

- Reject null/non-object/array/empty-object PATCH bodies before either active-state or partial festival schema parsing, returning 422.
- Preserve the existing HTTP assertion that `PATCH {}` returns 422; do not weaken the test to match incorrect behavior.
- This is a production route input-validation fix. No database schema, migration, audit ACL or authorization policy is changed.
- The exact PR Shared CI for the correction must pass before Calendar admin methods can be marked CI_VERIFIED. HTTP DB/audit failure injection and route rollback/fail-closed evidence remain separately PENDING.


## 89. GOV-API-001 statutory rule DELETE response contract correction (2026-12-28)

### 89.1 Exact CI failure evidence

- The empty PATCH correction commit `7ceb8741b4a2167010e36741e7c288a4d7b6c907` passed the prior empty-PATCH validation path, but exact PR Shared CI Run `52258747128` failed the Calendar admin HTTP test at line 274.
- Runner result: 154 tests, 152 passed, one skipped, one failed. The sole assertion mismatch was the successful statutory rule DELETE response: actual `{ success: true, id: <deleted rule-set id> }`; test expected only `{ success: true }`.
- Route source `app/api/admin/holiday-rules/[id]/route.ts` returns the deleted resource identifier. This is an intentional and useful response contract, consistent with other Calendar DELETE endpoints. No production route defect was demonstrated.

### 89.2 Correction

- Strengthen the HTTP assertion to require the returned id to equal the exact statutory rule-set id created by the test, rather than dropping the response field or weakening response validation.
- Preserve the subsequent database readback assertion proving the row is absent.
- No production source, schema, migration, authorization, or audit behavior changes. Exact PR Shared CI for this test-contract correction must pass before Calendar admin methods are marked CI_VERIFIED.


## 90. GOV-API-001 Calendar admin HTTP suite CI reconciliation and OPAQUE route suite activation (2026-12-28)

### 90.1 Calendar admin exact CI evidence

- The Calendar admin HTTP suite covers ten unique actual-handler methods across ChinaFestival, annual schedule and statutory rule endpoints. Exact PR Shared CI Run `52260547145`, Job `161613055172`, verified commit `64cd00e15ba79b82cbb7d1aa2bbdfe99b10d57b3`; conclusion `success`.
- The job completed all 46 steps successfully, including monorepo boundary checks, strict TypeScript, PostgreSQL integration tests and production build. The ten methods are recorded as `SHARED_CI_HTTP_SUITE_EXECUTED_PARTIAL_ACCEPTANCE_OPEN`, not fully accepted.
- HTTP DB/audit failure injection and applicable route catch/rollback/fail-closed branches remain PENDING. Service-level rollback tests do not substitute for HTTP evidence.

### 90.2 Next bounded SSO HTTP suite activation

- Enable existing `tests/opaque-login-http.integration.test.ts` in default PR Shared CI with `OPAQUE_HTTP_TEST_ENABLED=true`; its isolated Next.js process explicitly sets `OPAQUE_PROTOTYPE_ENABLED=true`, uses a unique key file and the configured test PostgreSQL database.
- The three methods counted for this suite are POST `/api/auth/opaque/login/start`, POST `/api/auth/opaque/login/finish`, and POST `/api/account/opaque-recovery-codes`. The suite exercises challenge creation/finish, one-time concurrent finish, session cookie and token-hash persistence, recovery-code issue/rotation/replay and persisted hash outcomes.
- The same suite contains bounded-body probes and adjacent legacy-auth checks; these are not used to inflate the counted method set.
- At this commit: 21/39 unique methods have exact default-PR-CI HTTP suite evidence; three additional methods are enabled and pending this commit's exact PR Shared CI; 15 methods have no HTTP suite. Zero methods are fully accepted while HTTP failure-injection/catch-branch evidence remains open.
- Do not begin other SSO methods until the exact PR Shared CI for this activation commit passes. No local PostgreSQL database was created or used; no local test execution is claimed.


## 91. GOV-API-001 OPAQUE HTTP integration test isolation correction (2026-12-28)

### 91.1 Exact failure and root cause

- Exact PR Shared CI Run `52263002846`, Job `161621227026`, commit `09e138612226049b404ce8ce3cb1b750e46918dd`, failed only in `tests/password-reset-request-audit.integration.test.ts:20`: expected two `PASSWORD_RESET_REQUESTED` rows but observed three (153/154 tests passed).
- `scripts/run-integration-tests.mjs` passed every `*.integration.test.ts` file to one Node `--test` invocation. The runner executed independent files concurrently.
- The newly enabled `tests/opaque-login-http.integration.test.ts` starts a separate Next.js process and calls `POST /api/auth/forgot-password`, which commits an additional `PASSWORD_RESET_REQUESTED` audit event. The password-reset audit test queried by event type across the shared test database while that external HTTP write occurred. Its rollback transaction cannot hide another process's committed row.
- This is a test execution isolation defect; the failed assertion does not establish a production audit logic defect. Preserve the assertion and append-only audit behavior.

### 91.2 Bounded correction

- Keep the existing integration suite inventory and all test assertions. Execute all ordinary integration files first; then execute `tests/opaque-login-http.integration.test.ts` in a separate sequential Node test process; run audit-trigger cleanup after both groups.
- The runner must preserve and report failures from either group and cleanup independently. Add unit coverage for success, both group failures, spawn errors and cleanup failure.
- No test is disabled, no assertion is weakened, no audit row is deleted, and no product runtime code or database policy changes.
- Exact PR Shared CI for the correction must pass before the three OPAQUE methods can be marked CI_VERIFIED or the next SSO method batch begins. PR #72 remains Open / Draft / Unmerged.


## 92. GOV-API-001 — OPAQUE legacy-account registration HTTP acceptance batch (2026-12-28)

### 92.1 Exact route and source boundary

- Reviewed the actual handlers for POST /api/auth/opaque/registration/start and POST /api/auth/opaque/registration/finish, the opaque-registration service, the Drizzle challenge/credential/audit tables, and the existing isolated OPAQUE HTTP suite.
- Start requires the prototype feature flag, IP and user rate limits, an authenticated session, bounded JSON, strict Zod input, and re-verification of the current scrypt password. The service locks User then UserCredential, verifies the password-hash snapshot and LEGACY_SCRYPT scheme, rejects an existing OPAQUE record, replaces outstanding challenges, and atomically writes a five-minute owner/version-bound challenge plus STARTED audit before OPAQUE response generation.
- Finish requires the authenticated owner, strict bounded input and canonical Base64, decodes and bounds the record, then atomically consumes the owner-bound unexpired challenge, rechecks LEGACY_SCRYPT plus credentialVersion and absence of prior OPAQUE material, persists the record/key ID and COMPLETED audit. The route zeroes the decoded record buffer in finally. This enrollment intentionally leaves authScheme LEGACY_SCRYPT and does not cut over login authority.
- Existing service integration tests cover transaction/challenge lifecycle; they do not replace actual HTTP method acceptance.

### 92.2 Actual HTTP suite

- Extended tests/opaque-login-http.integration.test.ts, already enabled in default PR Shared CI with OPAQUE_HTTP_TEST_ENABLED=true; no second runner or parallel workflow was created.
- The suite provisions a legacy credential account, logs in through the actual HTTP login route, then calls both OPAQUE registration handlers over HTTP using the issued cookie and real OPAQUE client registration ceremony.
- Assertions cover anonymous start rejection, successful start/finish status and DTOs, no-store and no session-cookie side effects, challenge UUID and protocol identifiers, persisted binary registration record/key ID, unchanged LEGACY_SCRYPT scheme and credentialVersion, challenge consumption, LOGIN_SUCCESS/STARTED/COMPLETED audit outcomes and operation keys, and replay rejection (409).
- These two methods are implemented but must not be counted as CI-executed until the exact commit's default PR Shared CI passes. HTTP database/audit failure injection and applicable internal-failure branches remain PENDING.

### 92.3 Scope and gate

- No production runtime, schema, migration, dependency, feature-flag, test-runner or local database changes. No local tests were run; CI is the only execution evidence for this work package.
- The preceding runner-isolation correction is verified by exact PR Shared CI Run 52264821941 / Job 161627192537 on dc34a2fbc9d2a6867692c12dae0881969663d421. PR #72 remains Open / Draft / Unmerged.
- The current work package's exact PR Shared CI must pass before these two methods are added to the executed count. GOV-API-001 remains the only ACTIVE item; no other work item is opened.


## 93. GOV-API-001 — Registration HTTP suite TypeScript correction (2026-12-28)

- Exact PR Shared CI Run 52268147413 / Job 161638156488 failed at Typecheck before PostgreSQL tests or the HTTP suite. TS2451 identified duplicate block-scoped `enrolledCredential` declarations at lines 415 and 479 of `tests/opaque-login-http.integration.test.ts`.
- Corrected only the new registration-specific local name to `registrationEnrolledCredential`. The existing L1 password-change assertion and all behavior assertions remain unchanged.
- This is a test-source naming collision, not evidence of a product Route Handler or persistence defect. Both registration methods remain IMPLEMENTED_PENDING_PR_SHARED_CI until the exact corrective commit passes.
- GOV-API-001 remains the sole ACTIVE item. PR #72 remains Open / Draft / Unmerged.


## 94. GOV-API-001 — OPAQUE HTTP test password-policy fixture correction (2026-12-28)

- Exact PR Shared CI Run `52269518769` / Job `161642733797` on commit `8344dc6e491d4a65f4bc0ead8ce37b872b197497` passed Typecheck and the ordinary integration group, but failed in the isolated `tests/opaque-login-http.integration.test.ts` scenario.
- The failing assertion expected HTTP 409 from `PATCH /api/account/password` for an OPAQUE credential, but received 422. Source review confirmed the route's `passwordChangeSchema` correctly requires the new password to contain lowercase, uppercase and numeric characters. The test used an unconstrained random Base64URL value, which did not guarantee uppercase; schema validation therefore correctly stopped before the OPAQUE-scheme rejection branch.
- Correct the fixture by prefixing the generated replacement password with `Aa1-`. Preserve the 409 response assertion, unchanged password-hash readback, and active-session assertion. No production route, schema, or policy relaxation is warranted.
- The OPAQUE HTTP suite remains pending the exact corrective commit's PR Shared CI. Its five method inventory remains unchanged: three previously verified methods, two registration methods pending this CI, 13 of 39 methods without a suite, and zero of 39 fully accepted. HTTP DB/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING.
- GOV-API-001 remains the sole ACTIVE work item. PR #72 remains Open / Draft / Unmerged.


## 95. GOV-API-001 — Traceability evidence gate correction (2026-12-28)

- Exact PR Shared CI Run `52273173798` / Job `161654915981` on commit `9c8cacb1fc6d19338feb76a8b4e408f1aa478f81` passed earlier quality gates but failed `Validate global requirement traceability matrix`.
- The checker requires any GOV row whose status cell contains the lifecycle token `CI_VERIFIED` to include both a recognizable commit SHA and a workflow Run number in its evidence cell. GOV-API-001 summarized 24 executed methods as CI_VERIFIED but listed only the most recent failed run, omitting the exact success commit/run pairs.
- Corrected the single GOV-API-001 evidence cell to enumerate all four exact successful batch pairs: account management `4e5208b9b7a51d35a3ea3c6f4017f2e1b34bd42f` / Run `52253892300` / Job `161591331610`; Calendar user `b96ab17927c0f002fb310d0624f9e60ba63d5ac3` / Run `52255469406` / Job `161596407145`; Calendar admin `64cd00e15ba79b82cbb7d1aa2bbdfe99b10d57b3` / Run `52260547145` / Job `161613055172`; OPAQUE login and recovery-code `dc34a2fbc9d2a6867692c12dae0881969663d421` / Run `52264821941` / Job `161627192537`.
- Kept the executed count at 24/39, registration at 2/39 pending exact CI, 13/39 without suites, and 0/39 fully accepted. HTTP DB/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING.
- No test or production code changed. GOV-API-001 remains the sole ACTIVE item; PR #72 remains Open / Draft / Unmerged.


## 96. GOV-API-001 — OPAQUE registration HTTP suite exact CI closeout (2026-12-28)

- The corrective commit `9c8cacb1fc6d19338feb76a8b4e408f1aa478f81` passed exact PR Shared CI Run `52274057354` / Job `161657845382`; workflow conclusion `success`. The Typecheck, PostgreSQL integration suite, and production build were part of the shared quality-gate job.
- This validates actual HTTP-suite execution for POST `/api/auth/opaque/registration/start` and POST `/api/auth/opaque/registration/finish` in `tests/opaque-login-http.integration.test.ts`. The fixture password correction preserves the intended 409 OPAQUE-scheme conflict assertion and database/session readbacks.
- GOV-API-001 execution count is now 26/39 unique methods with exact PR Shared CI HTTP-suite evidence; 13/39 methods still have no HTTP suite. Zero of 39 methods are fully accepted because HTTP-layer DB/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING.
- Push Run `52274049613` completed successfully for the same SHA; its duplicate Shared CI job was skipped because PR #72 exists. PR Shared CI is the authoritative executed Shared CI evidence for this commit.
- GOV-API-001 remains the sole ACTIVE work item. PR #72 remains Open / Draft / Unmerged. The next bounded sub-batch is remaining SSO core HTTP methods; do not activate the queued 13 REVIEW_REQUIRED asset/logger-owner disposition work.


## 93. GOV-API-001 device-enrollment HTTP acceptance (2026-12-28)

### 93.1 Actual-handler methods and CI evidence

- The existing `tests/opaque-login-http.integration.test.ts` now exercises POST `/api/auth/device-enrollment/start` and POST `/api/auth/device-enrollment/finish` through an isolated Next.js server against the configured CI PostgreSQL test database.
- The start method asserts anonymous 401, cross-origin 403, per-user rate limit 429/Retry-After, no-store/no-cache and no Set-Cookie, challenge DTO and persisted nonce digest/origin, prior challenge revocation, and exact start audit outcomes/operation key.
- The finish method asserts invalid proof 409, content type 415, cross-origin 403, malformed 422, oversized 413, successful 200/no-store/no Set-Cookie, persisted device/SPKI, challenge single-use, session binding, successful audit/operation key, replay 409 and per-user rate limit 429/Retry-After.
- The first CI run exposed a test-origin mismatch: the fixture used 127.0.0.1 while Next.js request URL normalization yielded localhost. The strict proxy same-origin check was correct. The fixture now consistently uses localhost for its base URL, APP_URL and Origin; temporary diagnostics were removed. No production security check was weakened.
- Exact PR Shared CI commit `05d7e5a54a8e21ef81f7e6b66aabfd8db97ca5a2`, Run `52313146893`, Job `161788523801`: success. The isolated HTTP test reported 1 pass, 0 failures and 0 skipped; the full job's TypeScript, PostgreSQL integration and build gates passed.

### 93.2 Acceptance boundary

- These two methods are recorded as `SHARED_CI_HTTP_SUITE_EXECUTED_PARTIAL_ACCEPTANCE_OPEN`, not fully accepted.
- HTTP-layer DB/audit failure injection and applicable route catch/rollback/fail-closed branches remain pending. The current suite's successful DB/audit assertions do not prove injected failure behavior.
- Updated unique method count: 28/39 with exact default PR Shared CI HTTP-suite execution evidence; 11/39 without an HTTP suite; 0/39 fully accepted.
- The remaining SSO core HTTP methods are the only next sub-batch under GOV-API-001. The 13 REVIEW_REQUIRED asset/logger-owner dispositions remain queued until GOV-API-001 closes.


## 96. GOV-API-001 — SSO core legacy login/register/logout HTTP suite CI closeout (2026-12-28)

- The exact corrective source commit is `d89ec90b224b87e2404db96159c7e0911c4acd9d`. Push-triggered Run `52316880716` reported overall success but its Shared CI quality-gates job was skipped because an open PR existed; it is not counted as test execution evidence.
- The authoritative pull_request event is PR Shared CI Run `52316887326`, Job `161801311614`, on the exact same HEAD `d89ec90b224b87e2404db96159c7e0911c4acd9d`; conclusion `success`. The Shared CI job completed Typecheck, PostgreSQL integration tests and Next.js production build. Its isolated `tests/opaque-login-http.integration.test.ts` reported 1 test, 1 pass, 0 failures and 0 skipped.
- The suite invokes actual POST `/api/auth/login`, POST `/api/auth/register` and POST `/api/auth/logout` handlers. It asserts legacy login success/failure, cookie flags, persisted session and credential version, LOGIN_SUCCESS/LOGIN_FAILURE audit operation keys; registration validation, generic success/duplicate response, persisted USER account, no session/cookie and USER_REGISTERED audit; logout session revocation, expired cookie, LOGOUT audit and idempotent replay.
- The logout cookie assertion was corrected to the actual response contract: `Expires=Thu, 01 Jan 1970 00:00:00 GMT`; no production handler behavior was changed. Earlier TypeScript name collision and incorrect Max-Age assumption were test-only corrections.
- Unique actual-handler HTTP suite execution evidence is now 31/39 methods; 8/39 methods have no HTTP suite; 0/39 are fully accepted. This count records execution only, not completion of route acceptance.
- HTTP-layer DB/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING. GOV-API-001 remains the sole ACTIVE item. PR #72 remains Open / Draft / Unmerged.


## 97. GOV-API-001 — logout-before-recovery test ordering and exact PR Shared CI closeout (2026-12-28)

- Test-only correction commit `36ef963b72631aceeb24b2d5aef5ce408434532d` moves the existing logout HTTP assertion block before OPAQUE recovery registration finish. Recovery registration intentionally revokes prior sessions; running logout afterward returned the idempotent HTTP response but could not produce the expected LOGOUT audit for an already-revoked session. The correction preserves the original logout status, cookie, audit and replay assertions and changes no production handler behavior.
- Exact PR Shared CI: Run `52324177897`, Job `161826250985`, event `pull_request`, exact head SHA `36ef963b72631aceeb24b2d5aef5ce408434532d`, conclusion `success`. PR #72 remains Open / Draft / Unmerged at this exact head.
- CI invokes `pnpm test` → `pnpm test:all` → `pnpm test:integration`; the integration runner discovers `*.integration.test.ts`, executes core integration files first, then invokes `tests/opaque-login-http.integration.test.ts` in an isolated process when present. Shared CI sets `OPAQUE_HTTP_TEST_ENABLED=true`. The exact job completed successfully, including Typecheck, PostgreSQL tests and production build.
- Execution evidence remains 31/39 unique methods; 8/39 have no HTTP suite; 0/39 are fully accepted. This is not full route acceptance: HTTP-layer DB/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING.
- The CI job log retrieval was capped before the isolated suite's individual TAP summary; the invocation is established by the checked-in runner and CI environment, while the exact job success establishes that the runner exited successfully. No unsupported per-test count is asserted here.
- GOV-API-001 remains the sole ACTIVE work item. No other queued G4 work item is activated. PR #72 remains Open / Draft / Unmerged.


## 98. GOV-API-001 — Legacy password-reset email HTTP coverage and exact CI closeout (2026-12-29)

- The exact corrective test commit is `8eec9678a17734cefab6b0421b2e7a87d8a19b00`. PR Shared CI Run `52335599373`, Job `161865474208`, completed with conclusion `success`; TypeScript checks, PostgreSQL integration tests and production build completed in the same quality-gate job.
- The isolated `tests/opaque-login-http.integration.test.ts` reported 1 test, 1 pass, 0 failures and 0 skipped. The actual-handler flow now exercises POST `/api/auth/forgot-password` and POST `/api/auth/reset-password`: it verifies SMTP delivery, quoted-printable decoding, reset URL/token extraction, digest-only token persistence, HTTP token consumption, replay rejection, credential/session changes and audit outcome.
- The same test verifies the failed legacy login does not create a session and leaves no active session. Historical revoked Session rows are intentionally retained; the assertion compares before/after row counts rather than incorrectly requiring the table to contain one row.
- The two password-reset methods are newly added to the unique actual-handler execution evidence. Current count: 33/39 methods with exact default PR Shared CI HTTP-suite execution evidence; 6/39 without an HTTP suite; 0/39 fully accepted.
- This remains suite execution evidence, not full acceptance. HTTP-layer DB/audit failure injection and applicable catch/rollback/fail-closed branches remain pending. PostgreSQL integration logs also show the existing audit-failure injection tests executing; they do not substitute for missing per-route HTTP failure assertions.
- GOV-API-001 remains the sole ACTIVE work item; Stage 1 G4 remains IN_PROGRESS. PR #72 remains Open / Draft / Unmerged. No local database or local tests were used.


## 99. GOV-API-001 — 39-method HTTP suite inventory reconciliation (2026-12-29)

- Reconciled the canonical 31-route / 39-method inventory against actual HTTP calls in the four default-PR-Shared-CI suites. The stale manifest counters and per-method flags had lagged behind later additions to the existing OPAQUE suite; no new runtime or test behavior was needed for this reconciliation.
- Exact current-head PR Shared CI: commit `9ef0f013ca2b8be2004d643dcf40f82f6f8919c4`, Run `52428984504`, Job `162183441441`, conclusion `success`. Job logs show the core integration group passed 153 tests and the isolated `tests/opaque-login-http.integration.test.ts` passed 1 test with 0 failures and 0 skips. The same job passed Typecheck, governance/database checks and production build.
- The default runner executes account management (6 methods), Calendar user (5), Calendar admin (10), and the isolated OPAQUE suite (19 actual method calls). The OPAQUE suite overlaps account-management `PATCH /api/account/profile`; account device GET/DELETE are evidenced by the account-management suite. Deduplicating against the canonical inventory yields exactly 39/39 unique methods with default Shared CI execution evidence.
- The six methods reconciled from stale per-method records are `PATCH /api/account/password` and the five OPAQUE recovery routes: recovery registration start/finish, recovery start, confirm-email and verify-code. Their actual HTTP calls are present in the current OPAQUE suite and the suite ran successfully in the exact current-head PR Shared CI.
- Updated the existing Manifest, route crosswalks, active acceptance plan, execution ledger and central traceability row. No parallel matrix was created. Counters are now 39/39 with suite execution evidence, 0/39 without a suite, and 0/39 fully accepted.
- Acceptance remains open: HTTP-level DB/audit failure injection and applicable route catch/internal-failure/rollback/fail-closed assertions remain pending for all applicable methods. This reconciliation does not close GOV-API-001 or activate the next G4 queue item. PR #72 remains Open / Draft / Unmerged.


## 100. GOV-API-001 — cross-process HTTP audit-failure injection and first rollback assertion (2026-12-29)

### 100.1 Evidence and design

- The existing `installAuditFailureTrigger` test helper configures `carve_time.audit_failure` with transaction-local `set_config(..., true)`. That mechanism correctly tests service transactions on the same PostgreSQL connection, but it cannot control a Route Handler running in a separate Next.js process with an independent PostgreSQL pool.
- The HTTP failure-injection transport is test-only PostgreSQL connection startup configuration: the isolated Next.js process receives `PGOPTIONS=-c carve_time.audit_failure_b64=<base64-json>`. The existing temporary audit trigger decodes this setting and matches both the fixture `userId` and canonical `eventType`. The trigger remains installed only by the existing test bootstrap and is removed by `scripts/cleanup-test-audit-triggers.mjs`.
- The mechanism adds no production route behavior, production schema, persistent test-control table, or new database authority. Existing transaction-local GUC injection remains supported for service-level tests; HTTP injection is isolated to the spawned server process.

### 100.2 First bounded HTTP failure slice

- Extend `tests/account-management-http.integration.test.ts` for actual `PATCH /api/account/profile`: target one dedicated fixture account and `PROFILE_UPDATED` audit event; send a real authenticated HTTP request while the Next.js server's PostgreSQL connections carry the injected setting.
- Acceptance assertions: HTTP 500 and the route's stable error body; the pre-request nickname remains unchanged because the profile update and audit append share one transaction; no `PROFILE_UPDATED` row persists. Existing successful profile update assertions remain as the unaffected control path.
- This closes only the first applicable HTTP audit-failure slice after its exact PR Shared CI passes. It does not close the other 38 methods or imply that every route has an audit event; method-specific applicability and catch/rollback/fail-closed branches remain individually pending.

### 100.3 Verification boundary

- The default integration runner already installs temporary triggers for the core integration group and runs the isolated account/OPAQUE HTTP suites under Shared CI; its existing cleanup stage removes the temporary triggers and the final ACL/no-trigger checks remain mandatory.
- Exact implementation HEAD `ad7bada73c80e990d596dcbce2923f6802cba5d3` passed PR Shared CI Run `52436673204` / Job `162209369083`. The account-management HTTP test group passed; PostgreSQL logs confirm the targeted injected HTTP profile audit failure. The test's HTTP failure, nickname rollback and absent `PROFILE_UPDATED` event assertions therefore have exact CI execution evidence. Temporary trigger cleanup and final ACL/no-trigger checks also passed. No local PostgreSQL database or local tests are assumed or reported.


## 101. GOV-API-001 — first HTTP audit-failure slice exact CI closeout (2026-12-29)

- Commit `ad7bada73c80e990d596dcbce2923f6802cba5d3`; PR Shared CI Run `52436673204` / Job `162209369083`: success. PR #72 remains Open / Draft / Unmerged.
- Job logs show the account profile/avatar/device HTTP test group passed and PostgreSQL recorded the injected `HTTP profile audit failure` from the isolated HTTP process. The new test asserts the failure response, transaction rollback (nickname unchanged), and absence of a persisted `PROFILE_UPDATED` event; the success path is retained as a control.
- Typecheck, Unit/PostgreSQL integration tests, Next.js production build, Drizzle migration lifecycle checks, audit ownership/ACL checks, temporary trigger cleanup and final no-trigger checks passed.
- This verifies one applicable HTTP failure branch for `PATCH /api/account/profile`; it does not fully accept the method or any of the other 38 methods. The 39/39 suite-execution count and 0/39 fully accepted count remain unchanged.


## 102. GOV-API-001 — HTTP avatar-upload audit-failure rollback slice (2026-12-29)

### 102.1 Documentation-first scope and source evidence

- The preceding PATCH /api/account/profile audit-failure slice is CI-verified by commit ad7bada73c80e990d596dcbce2923f6802cba5d3, PR Shared CI Run 52436673204 / Job 162209369083. The documentation-only evidence closeout d94f7c8f987c869192dc1028ad61dd45fe877899 passed PR Shared CI Run 52442235595 / Job 162227853012.
- Source review of app/api/account/avatar/route.ts and lib/security/account-profile-audit.ts confirms POST performs avatar validation, then calls saveUserAvatarWithAudit; that service updates avatar bytes/MIME/timestamp and inserts AVATAR_UPLOADED in one database transaction. The handler catches failures and returns HTTP 500 with the stable upload error response.
- The current isolated HTTP server startup GUC accepts one failure specification. Extend the test-only trigger transport to accept either the existing object form (preserving transaction-local service tests) or an array of independent specifications, then target a dedicated fixture account and AVATAR_UPLOADED event alongside the already verified profile case.

### 102.2 Bounded HTTP acceptance assertions

- Exercise actual authenticated POST /api/account/avatar with a valid PNG fixture while the isolated Next.js server uses the startup-GUC injection.
- Inject only that fixture user's AVATAR_UPLOADED audit append failure. Assert HTTP 500 and the route's stable error body; assert avatar bytes, MIME type and updated timestamp remain null after transaction rollback; assert no AVATAR_UPLOADED success audit row persists.
- Preserve the existing successful avatar upload/read/delete flow as the unaffected control path. Do not change production route or service behavior.

### 102.3 Scope boundary

- This verifies one applicable HTTP failure branch for POST /api/account/avatar; it does not fully accept the method or any other method. The canonical count remains 39/39 methods with default HTTP suite execution evidence, 0/39 without a suite, and 0/39 fully accepted until all applicable per-method assertions are reconciled and CI-verified.
- Existing trigger bootstrap/cleanup and final ACL/no-trigger catalog gates remain mandatory. No local PostgreSQL database or local tests are assumed or reported.


### 102.4 Exact PR Shared CI acceptance closeout

- Exact implementation HEAD `b7e8b7a4d38d4b1d2e4c6908a36ae2fd08bd20aa`; PR Shared CI Run `52443319921` / Job `162231471440`: success. PR #72 remains Open / Draft / Unmerged and branch/PR head match.
- The default account profile/avatar/device Route Handler HTTP group passed. PostgreSQL logs explicitly record `injected HTTP avatar upload audit failure` in the isolated Next.js HTTP process, confirming the targeted AVATAR_UPLOADED failure injection executed.
- The actual POST `/api/account/avatar` assertions passed: stable HTTP 500 response, avatar bytes/MIME/timestamp remain null after transaction rollback, and no AVATAR_UPLOADED success audit row persists. Existing successful avatar upload remains the control path.
- The same Shared CI job passed Typecheck, 278 governance/unit tests, 153 core PostgreSQL integration tests, the isolated OPAQUE HTTP test (1/1), Drizzle lifecycle/baseline/idempotency checks, audit ownership/ACL checks, Next.js production build, temporary trigger cleanup and final catalog checks (0 user-defined triggers, 0 physical foreign keys).
- The test-only multi-spec startup-GUC trigger helper remains compatible with transaction-local object-form service tests. No production route/service/schema behavior changed.
- Acceptance is limited to this POST avatar failure branch; it does not fully accept POST avatar or any other method. Canonical counters remain 39/39 suite-executed, 0/39 without a suite, 0/39 fully accepted. The G4 asset ownership Manifest was reviewed and intentionally unchanged because this evidence-only work package changes no asset ownership/runtime/path disposition.


## 103. GOV-API-001 — HTTP avatar-deletion audit-failure rollback slice (2026-12-29)

### 103.1 Documentation-first scope and source evidence

- The preceding documentation closeout commit `fb2cf3f923a6a3d3319839e932f571350dbea531` passed PR Shared CI Run `52444591655` / Job `162235677629`: success. PR #72 remains Open / Draft / Unmerged.
- Source review of `app/api/account/avatar/route.ts` and `lib/security/account-profile-audit.ts` confirms DELETE calls `deleteUserAvatarWithAudit`; the service clears avatar bytes/MIME/timestamp and appends `AVATAR_DELETED` inside one database transaction. The handler catches persistence/audit failures and returns HTTP 500 with stable response `{ message: "头像删除失败，请稍后重试" }`.

### 103.2 Bounded HTTP acceptance assertions

- Seed a dedicated authenticated fixture with known PNG bytes, MIME type and timestamp before issuing a real HTTP DELETE.
- Inject only that fixture user's `AVATAR_DELETED` audit append failure in the isolated Next.js HTTP process. Assert HTTP 500 and the stable error body; assert avatar bytes, MIME type and timestamp remain unchanged after transaction rollback; assert no `AVATAR_DELETED` success audit row persists.
- Preserve the existing successful avatar deletion control path. No production route/service/schema behavior change is intended.

### 103.3 Scope boundary

- This is one applicable HTTP failure branch for DELETE /api/account/avatar; it does not fully accept the method or any other method. Canonical counters remain 39/39 methods with default HTTP suite execution evidence, 0/39 without a suite, and 0/39 fully accepted until all applicable per-method assertions are reconciled and exact CI-verified.
- Existing trigger bootstrap/cleanup and final ACL/no-trigger catalog gates remain mandatory. No local PostgreSQL database or local tests are assumed or reported.


## 104. GOV-API-001 — HTTP avatar-deletion audit-failure rollback exact CI closeout (2026-12-29)

### 104.1 Exact CI evidence

- Implementation commit: `b97c69eddaaa5e80b6bdc897b4d2bb5e0432c1e0`.
- PR Shared CI Run `52445815250`, Job `162239661336`: completed / success. PR #72 remains Open / Draft / Unmerged; branch HEAD and PR head match.
- The account-management HTTP integration suite executed the named test `avatar deletion rolls back if its immutable audit append fails` and reported it passed. PostgreSQL logs explicitly record `injected HTTP avatar deletion audit failure` from the isolated Next.js process, confirming that the actual HTTP DELETE path received the injected failure.
- The HTTP assertions passed: DELETE `/api/account/avatar` returns HTTP 500 with the stable error body; the avatar bytes, MIME type and timestamp remain exactly as seeded after transaction rollback; no successful `AVATAR_DELETED` audit row persists. The successful DELETE control path remains in the suite.

### 104.2 Shared CI quality-gate evidence

- Core PostgreSQL integration group: 153/153 passed.
- Typecheck, governance/database checks, Drizzle lifecycle/baseline/idempotency checks, AuthAuditEvent ownership/ACL checks, Next.js production build and temporary audit-trigger cleanup passed.
- Final PostgreSQL catalog checks report zero user-defined triggers and zero physical foreign-key constraints.
- No production route, service, schema, migration or runtime behavior changed. The asset ownership Manifest was reviewed and left unchanged because this test-only addition changes no tracked asset ownership/runtime/path disposition.

### 104.3 Acceptance boundary

- This closes only the `AVATAR_DELETED` audit-append failure branch for DELETE avatar. It does not fully accept DELETE `/api/account/avatar` or any other HTTP method.
- Canonical GOV-API-001 counters remain 39/39 methods with default PR Shared CI HTTP-suite execution evidence, 0/39 without a suite, and 0/39 fully accepted. Other applicable method-specific DB/audit failure, catch, rollback and fail-closed branches remain PENDING.
- GOV-API-001 remains the sole ACTIVE work item. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. Do not activate the next G4 queue item before the documentation closeout commit's exact PR Shared CI succeeds.


## 105. GOV-API-001 — PATCH account password audit-failure rollback slice (2026-12-29)

### 105.1 Source evidence and failure boundary

- `app/api/account/password/route.ts` obtains the authenticated session context, applies IP/user rate limits, parses bounded JSON, validates the current/new password, and verifies the current hash before calling `changeLegacyPassword`.
- `lib/security/password-change.ts` performs the password-hash update, credential-version insert/increment, password-reset-token deletion, prior-session revocation and `PASSWORD_CHANGED` success audit append in one Drizzle transaction. The audit append is the final transactional write. If it fails, all preceding mutations must roll back together.
- The route destroys the old session and creates a replacement session only after `changeLegacyPassword` returns. An audit failure must therefore return the stable HTTP 500 response `{ message: "密码修改失败，请稍后重试" }` without issuing a replacement cookie or revoking the original session.

### 105.2 Bounded HTTP acceptance assertions

- Extend the existing default `tests/opaque-login-http.integration.test.ts` actual-handler suite. Seed a dedicated historical legacy account (no `UserCredential` row), valid password, an outstanding password-reset token and a real cookie-backed login session.
- Use the existing temporary audit-trigger bootstrap and cross-process PostgreSQL startup GUC transport. Target only this fixture user's `PASSWORD_CHANGED` event in the isolated Next.js server; do not affect login-success or the existing successful password-change control fixture.
- Issue actual authenticated HTTP PATCH `/api/account/password` with the correct current password and a policy-valid new password. Assert HTTP 500 and stable error body; no replacement `Set-Cookie`; unchanged password hash; no inserted/updated `UserCredential` row; outstanding reset token remains; original session remains unrevoked; and no successful `PASSWORD_CHANGED` audit row exists.
- Preserve the existing successful password-change control flow and its assertions for replacement session, credential version, password hash and success audit.

### 105.3 Scope and acceptance boundary

- This is one applicable failure branch for PATCH `/api/account/password`; it does not fully accept the method. Exact PR Shared CI must show the named HTTP suite/test execution and the targeted PostgreSQL injection error before the branch can be marked CI_VERIFIED.
- No production route, service, schema, migration or runtime behavior change is intended. This remains within the sole ACTIVE GOV-API-001 item; canonical counters remain 39/39 methods with default HTTP-suite execution evidence, 0/39 without a suite, and 0/39 fully accepted. The three previously verified profile/avatar failure slices remain independently accepted; all other applicable failure/catch/rollback/fail-closed branches remain PENDING.


## 106. GOV-API-001 — PATCH account password audit-failure rollback exact CI closeout (2026-12-29)

### 106.1 Exact CI evidence

- Implementation commit: `2b601db6eb89ce4784898a7b553cd5cbc1f7e9e6`.
- PR Shared CI Run `52454430434`, Job `162268063178`: completed / success. PR #72 remains Open / Draft / Unmerged; branch HEAD and PR head match.
- The default isolated OPAQUE/password HTTP suite executed the actual-handler path. PostgreSQL logs explicitly record `injected HTTP password change audit failure` from the isolated Next.js process.
- HTTP PATCH `/api/account/password` assertions passed: HTTP 500 with stable body; no replacement Set-Cookie; unchanged password hash; no new UserCredential row/version; outstanding reset token preserved; original session remains unrevoked; and no successful `PASSWORD_CHANGED` audit row. Existing successful password-change control path remains passing.

### 106.2 Shared CI quality gates

- Core PostgreSQL integration: 153/153 passed. Governance/unit tests: 278/278 passed.
- Typecheck, governance/database checks, Drizzle lifecycle/baseline/idempotency, AuthAuditEvent ownership/ACL, Next.js production build, temporary audit-trigger cleanup and final PostgreSQL catalog checks passed.
- Final catalog: zero user-defined triggers and zero physical foreign-key constraints.
- This is a test-only change; no production route, service, schema, migration or runtime behavior changed.

### 106.3 Acceptance boundary and remaining work

- This closes only the `PASSWORD_CHANGED` audit-append failure branch for PATCH `/api/account/password`; it does not fully accept the method.
- Four failure branches are now CI-verified: `PROFILE_UPDATED`, `AVATAR_UPLOADED`, `AVATAR_DELETED`, and `PASSWORD_CHANGED`. Canonical GOV-API-001 counters remain 39/39 methods with default PR Shared CI HTTP-suite execution evidence, 0/39 without a suite, and 0/39 fully accepted.
- GOV-API-001 remains the sole ACTIVE work item. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED.
- Work-package sizing rule for the remaining scope: perform one consolidated inventory of remaining applicable HTTP failure/catch/rollback/fail-closed branches, then group related branches sharing a coherent service boundary and test harness into the largest independently reviewable package. Do not default to one endpoint or one failure branch per package. Complete source evidence, tests, blueprint, traceability/crosswalk and execution-ledger updates before creating exactly one commit for that package. Wait for that commit's exact PR Shared CI before proceeding; do not create a second ACTIVE item.


## 107. GOV-API-001 — consolidated 31-route source inventory and next complete package (2026-12-29)

### 107.1 GOV-GOVERNANCE-004 dependency closeout

- GOV-GOVERNANCE-004 complete-work-package amendment G0–G3 is complete. Exact commit `e5953c9452b1a7c94724529236c1c870010140d9`, PR Shared CI Run `52464907293`, Job `162302434937`: completed / success, no failed steps.
- The complete-work-package declaration fields are now enforced by the existing single-active-work-item policy and Shared CI. GOV-API-001 is reactivated as the sole ACTIVE item; no second GOV item is opened.

### 107.2 Consolidated Route Handler source inventory

All 31 `app/api/**/route.ts` source files were inspected on the current branch. The actual HTTP method inventory remains 39 unique methods and reconciles to the existing four default HTTP integration suites:

| Service / test boundary | Route files | HTTP methods | catch/finally syntax sites | Existing HTTP suite |
|---|---:|---:|---:|---|
| Account management | 6 | 8 | 8 | `tests/account-management-http.integration.test.ts` |
| Calendar admin | 6 | 10 | 12 | `tests/calendar-admin-http.integration.test.ts` |
| Auth / OPAQUE | 16 | 16 | 27 | `tests/opaque-login-http.integration.test.ts` plus existing auth integration suites |
| Calendar user | 3 | 5 | 5 | `tests/calendar-user-http.integration.test.ts` |
| **Total** | **31** | **39** | **52** | Four existing HTTP suite boundaries |

The 52 count is a source-level count of `catch` / `finally` syntax sites, not a claim that every site is a distinct applicable failure branch. Each site must be classified by whether it affects an HTTP outcome, database state, audit outcome, session/credential state, or a fail-closed boundary. Local parsing/cleanup catches and finally blocks must not be misclassified as database rollback gaps.

Canonical suite execution evidence remains 39/39 unique methods executed in default PR Shared CI, 0/39 without a suite, and 0/39 fully accepted. Four real HTTP audit-append failure branches are already CI-verified: `PROFILE_UPDATED` (Run `52436673204`), `AVATAR_UPLOADED` (Run `52443319921`), `AVATAR_DELETED` (Run `52445815250`), and `PASSWORD_CHANGED` (Run `52454430434`). These branch-level proofs do not imply full method acceptance.

### 107.3 Account management source evidence and next complete package

- `app/api/account/avatar/route.ts` GET calls `readUserAvatarWithAudit` and has no local catch. `lib/security/account-profile-audit.ts` reads avatar state and appends `AVATAR_ACCESSED` in the same transaction. If the append fails, the handler must fail closed and must not return avatar bytes; the actual HTTP suite should assert HTTP 500 and no response payload disclosure.
- `app/api/account/devices/route.ts` GET calls `listAuthDevicesWithAudit`. `lib/security/account-devices.ts` reads the owner-scoped device DTO and appends `DEVICES_LISTED` in one transaction. An audit append failure must prevent the device list from being returned; the HTTP suite should assert the failure response and absence of a successful `DEVICES_LISTED` row.
- `app/api/account/devices/[deviceId]/route.ts` DELETE calls `revokeAuthDevice`, then destroys the current session only after the transaction succeeds. `lib/security/auth-persistence.ts` updates the device, sessions, secure channels, enrollment challenges and recovery challenges, then appends `DEVICE_REVOKED` within the same transaction. The route maps failure to HTTP 503. Injected audit failure must roll back every state transition, preserve the actor session, and leave no successful `DEVICE_REVOKED` row.
- Existing `tests/account-management-http.integration.test.ts` already starts an isolated Next.js process, uses PostgreSQL startup-GUC audit-failure injection scoped by fixture user/event type, and covers profile/avatar audit rollback branches plus device list and device ownership behavior. Extend this same suite and its existing fixture/trigger transport; do not create a new runner or test harness.

**Current complete package:** add the three HTTP failure/fail-closed cases above—`AVATAR_ACCESSED`, `DEVICES_LISTED`, and `DEVICE_REVOKED`—to the existing Account Management HTTP suite. Include all related source evidence, isolated failure injection, response assertions, database/session rollback assertions, success controls, this blueprint update, central matrix update and execution-ledger closeout in one package and one commit. No production route/service/schema behavior change is planned unless source evidence reveals a correctness defect that must be separately documented before implementation.

### 107.4 Objective package boundaries and queued groups

The remaining source inventory is grouped only at genuine independent service and HTTP-test boundaries: Account Management (currently ACTIVE), Auth/OPAQUE, Calendar admin, and Calendar user. These groups use different service/state models and isolated HTTP suite fixtures; combining all of them into one test package would prevent common failure diagnosis and coherent acceptance. They remain serial packages under the single GOV-API-001 work item, not parallel ACTIVE items. The next group cannot be activated until the current Account Management package's exact PR Shared CI succeeds and its matrix/ledger evidence is closed.

No local PostgreSQL database or local tests are claimed. PR #72 remains Open / Draft / Unmerged.


## 108. GOV-API-001 — Account Management consolidated audit-failure acceptance package (2026-12-29)

### 108.1 Source evidence and transactional boundaries

- GET /api/account/avatar calls readUserAvatarWithAudit without a route-local catch. The service reads avatar bytes/MIME and appends AVATAR_ACCESSED in the same transaction. An append failure must surface as HTTP 500 and must not return avatar bytes.
- GET /api/account/devices calls listAuthDevicesWithAudit after authentication and rate limiting. The service reads owner-scoped device DTOs and appends DEVICES_LISTED in one transaction. An append failure must prevent the DTO from reaching the HTTP response.
- DELETE /api/account/devices/[deviceId] calls revokeAuthDevice. The service updates the device, dependent sessions, secure channels, device-enrollment challenges and recovery challenges, then appends DEVICE_REVOKED before commit. The route maps failure to HTTP 503 and only destroys the actor session after the transaction succeeds.
- All three cases reuse the isolated Next.js process and existing PostgreSQL startup-GUC audit-failure specs; no new runner or production behavior is introduced.

### 108.2 Consolidated HTTP/database assertions

- Avatar GET: seed a known PNG, inject AVATAR_ACCESSED, issue an authenticated GET, assert HTTP 500, prove PNG bytes are absent from the response, and assert no successful AVATAR_ACCESSED row.
- Device-list GET: inject DEVICES_LISTED, issue an authenticated GET, assert HTTP 500, prove fixture identity/device label are absent from the response, and assert no successful DEVICES_LISTED row.
- Device DELETE: create an actor session and a separate target-device session, inject DEVICE_REVOKED, assert HTTP 503/stable body, no replacement cookie, target device remains ACTIVE, target-device session remains unrevoked, actor session remains unrevoked, and no successful DEVICE_REVOKED row. Existing successful device flows remain controls.
- No route/service/schema/migration behavior change is intended; additions are limited to the existing Account Management HTTP suite.

### 108.3 Package boundary and acceptance status

- The three branches share one HTTP server, fixture lifecycle, PostgreSQL startup-GUC transport and persisted outcome assertions. They form one independently reviewable Account Management package, not endpoint-sized commits.
- Auth/OPAQUE, Calendar admin and Calendar user remain queued inside the sole GOV-API-001 item because their service/state models and HTTP integration harnesses are distinct.
- Exact implementation commit `fffce4dd50a383e05db38ec7121db730365f70ec`; PR Shared CI Run `52469853971`, Job `162318603382`: completed / success. Push CI Run `52469846734`: success. PR #72 remains Open / Draft / Unmerged and branch/PR HEAD match.
- The default Account Management HTTP integration test passed. PostgreSQL logs explicitly contain the three targeted errors `injected HTTP avatar access audit failure`, `injected HTTP device list audit failure`, and `injected HTTP device revoke audit failure` from the isolated Next.js process. The actual-handler test `account profile, avatar and device routes expose their HTTP and persisted outcomes` passed.
- HTTP assertions passed: avatar GET returned 500 without PNG bytes or a successful AVATAR_ACCESSED row; device-list GET returned 500 without fixture identity/device label or a successful DEVICES_LISTED row; device DELETE returned 503 with the stable body and no replacement cookie, while the device remained ACTIVE, target session and actor session remained unrevoked, and no DEVICE_REVOKED row persisted. Existing successful controls passed.
- Shared CI passed 279 governance/unit tests, 153 core PostgreSQL integration tests, isolated OPAQUE HTTP suite 1/1, Typecheck, governance/database checks, Drizzle lifecycle/baseline/idempotency, AuthAuditEvent ownership/ACL, Next.js production build, temporary trigger cleanup and final PostgreSQL catalog checks. Final catalog retained zero user-defined triggers and zero physical foreign keys.
- This closes the three Account Management failure branches `AVATAR_ACCESSED`, `DEVICES_LISTED`, and `DEVICE_REVOKED`. Together with the prior four, **seven** HTTP audit-failure branches are CI-verified. This is branch-level evidence, not full method acceptance. Canonical counters remain 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted.
- No production route/service/schema/migration/runtime behavior changed. GOV-API-001 remains the sole ACTIVE item; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED.


## 109. GOV-API-001 — Auth / OPAQUE consolidated HTTP failure inventory and next complete package (2026-12-29)

### 109.1 Source inventory and catch/finally classification

- The Auth/OPAQUE service boundary contains 16 Route Handler files and 16 unique POST methods, with 27 source-level catch/finally syntax sites. All 16 methods already execute in the default isolated `tests/opaque-login-http.integration.test.ts` suite; this package adds failure-path acceptance rather than another runner.
- Route-level transactional state transitions and success audit events were traced to their service implementations: USER_REGISTERED; LOGIN_SUCCESS (legacy and OPAQUE session creation); LOGOUT; DEVICE_ENROLLMENT_CHALLENGE_ISSUED; DEVICE_ENROLLED; OPAQUE_LOGIN_CHALLENGE_ISSUED; OPAQUE_REGISTRATION_STARTED; OPAQUE_REGISTRATION_COMPLETED; OPAQUE_ACCOUNT_RECOVERY_STARTED; OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED; OPAQUE_RECOVERY_CODE_CONSUMED; OPAQUE_RECOVERY_REGISTRATION_STARTED; OPAQUE_ACCOUNT_RECOVERY_COMPLETED; PASSWORD_RESET_COMPLETED.
- The 27 syntax sites are not 27 independent rollback branches. `decodeCanonicalBase64Url` catch is local input decoding; `finally` blocks wipe transient OPAQUE record bytes; duplicate-registration SQLSTATE 23505 is an expected concurrency normalization; forgot-password and OPAQUE recovery email/breaker catches handle external SMTP or best-effort delivery accounting and intentionally preserve enumeration-safe public responses. These are recorded as distinct semantics, not mislabeled as transactional rollback gaps.
- `LOGIN_FAILURE` persistence is best-effort inside `recordLoginFailure`; a failure to record a denied login does not create a session or turn a denied credential attempt into success. It must remain distinguishable from `LOGIN_SUCCESS` transactional session creation.
- Transactional failure handling requiring actual HTTP evidence must cover the listed operation events and assert both the route's public response and the complete persisted state rollback. For operations that deliberately map errors to enumeration-safe 200 responses (notably password/recovery request initiation), the acceptance condition is non-disclosure plus absence of partial transactional state; SMTP delivery uncertainty remains separately documented.

### 109.2 Next complete package boundary

- **Next ACTIVE sub-package within GOV-API-001: Auth / OPAQUE HTTP failure and fail-closed acceptance.** Extend only the existing isolated `tests/opaque-login-http.integration.test.ts` server and its PostgreSQL startup-GUC multi-spec audit-failure transport. No new runner, test database, workflow, or production route/service/schema behavior is planned.
- Package scope includes a full source-evidence disposition of all 16 routes / 27 syntax sites; dedicated fixtures and targeted audit-failure specs for applicable transactional events; real authenticated/anonymous HTTP calls as required; stable status/body/cache/cookie assertions; challenge, credential, reset-token, device, session, recovery-state and audit-row rollback assertions; successful controls; and this blueprint, central traceability matrix and execution-ledger update.
- The suite already contains SMTP sink, OPAQUE client/server ceremony helpers, temporary key-file lifecycle, real cookie-backed sessions, recovery lifecycle and isolated Next.js process. Reuse these fixtures and preserve serial runner isolation so global audit assertions cannot race across processes.
- Explicitly exclude local parsing catches, secret-zeroization `finally` blocks, duplicate unique-violation normalization and best-effort SMTP/breaker outcome catches from the transactional rollback set unless source evidence demonstrates a separate externally observable correctness gap. Do not change production behavior merely to make tests pass.
- The package is bounded by one Auth/OPAQUE service and one HTTP integration harness, and is the largest independently reviewable acceptance unit at that boundary. Calendar admin and Calendar user remain queued after it; no parallel ACTIVE item may be opened. Exact PR Shared CI for the Auth/OPAQUE package must pass before activating Calendar admin.

### 109.3 Acceptance counters

- Current canonical inventory: 31 Route Handler files / 39 unique methods; 39/39 have default PR Shared CI suite execution evidence; 0/39 lack a suite; 0/39 are fully accepted.
- Seven HTTP audit-failure branches are now CI-verified: PROFILE_UPDATED, AVATAR_UPLOADED, AVATAR_DELETED, PASSWORD_CHANGED, AVATAR_ACCESSED, DEVICES_LISTED and DEVICE_REVOKED. Branch-level proof does not equal full method acceptance.
- GOV-API-001 remains the sole ACTIVE item. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged.

## 110. GOV-API-001 — Auth / OPAQUE consolidated HTTP audit-failure implementation package (2026-12-29)

### 110.1 Test-boundary implementation

- Extended only the existing default isolated `tests/opaque-login-http.integration.test.ts` suite and `tests/helpers/install-audit-failure-trigger.ts`. The isolated Next.js process continues to receive a test-only PostgreSQL startup-GUC specification; the trigger remains temporary and is removed by the existing CI cleanup.
- Added 16 event-targeted failure specifications: `USER_REGISTERED`, `LOGIN_SUCCESS`, `LOGOUT`, `DEVICE_ENROLLMENT_CHALLENGE_ISSUED`, `DEVICE_ENROLLED`, `OPAQUE_LOGIN_CHALLENGE_ISSUED`, `OPAQUE_REGISTRATION_STARTED`, `OPAQUE_REGISTRATION_COMPLETED`, `OPAQUE_ACCOUNT_RECOVERY_STARTED`, `OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED`, `OPAQUE_RECOVERY_CODE_CONSUMED`, `OPAQUE_RECOVERY_REGISTRATION_STARTED`, `OPAQUE_ACCOUNT_RECOVERY_COMPLETED`, `PASSWORD_RESET_REQUESTED`, `PASSWORD_RESET_COMPLETED`, and `PASSWORD_CHANGED`.
- The test-only trigger supports an exact email selector for the single `USER_REGISTERED` event spec, because the registration route generates its own user UUID. The trigger resolves that email against the just-inserted User row in the same transaction; all other failure specs remain scoped to dedicated fixture UUIDs and exact event types. No wildcard behavior is introduced.
- No new runner, workflow, test database, production route/service/schema/migration behavior or asset ownership is introduced. The existing SMTP sink, OPAQUE ceremonies, temporary key file, real session cookies and isolated HTTP process are reused.

### 110.2 Actual HTTP failure and persisted-state assertions

- Registration and password reset: failed `USER_REGISTERED` rolls back the new account; failed `PASSWORD_RESET_COMPLETED` preserves password hash, outstanding reset token, credential row and session state. Failed `PASSWORD_RESET_REQUESTED` preserves the generic anti-enumeration response while explicitly asserting the independent SMTP/token side effect and absence of a successful audit row; this is not described as an atomic rollback.
- OPAQUE login and registration: failed `OPAQUE_LOGIN_CHALLENGE_ISSUED` leaves no encrypted login-state row; failed `LOGIN_SUCCESS` returns the credential-neutral HTTP failure, consumes the one-time challenge as designed, and creates no session/cookie; failed `OPAQUE_REGISTRATION_STARTED` rolls back a newly created credential row and challenge; failed `OPAQUE_REGISTRATION_COMPLETED` preserves the pending challenge and unchanged legacy credential.
- Device enrollment and logout: failed `DEVICE_ENROLLMENT_CHALLENGE_ISSUED` leaves no pending challenge; failed `DEVICE_ENROLLED` rolls back challenge consumption, device creation and session binding; failed `LOGOUT` preserves the active session and does not clear the cookie before the failed revocation transaction.
- OPAQUE recovery: failed `OPAQUE_ACCOUNT_RECOVERY_STARTED` retains the enumeration-safe response without recovery/token rows or queued mail; failed `OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED` preserves PENDING_EMAIL and the unconsumed bearer token; failed `OPAQUE_RECOVERY_CODE_CONSUMED` preserves EMAIL_VERIFIED and the unconsumed recovery code; failed `OPAQUE_RECOVERY_REGISTRATION_STARTED` leaves FACTOR_VERIFIED unchanged and creates no challenge; failed `OPAQUE_ACCOUNT_RECOVERY_COMPLETED` preserves the recovery state, challenge, credential version/record and active session.
- Every targeted case asserts the applicable real HTTP status/body and relevant cache/cookie behavior, unchanged or rolled-back database state, and absence of the targeted successful audit row. Existing successful lifecycle flows remain control paths.

### 110.3 Classification and acceptance boundary

- Exact implementation HEAD `c3cc71afc55f9bbc05b92ded1e40478c1b6c3975`; PR Shared CI Run `52474832015`, Job `162334938949`: completed / success. Typecheck, governance/database gates, Drizzle lifecycle/baseline/idempotency, AuthAuditEvent ownership/ACL, 279 governance/unit tests, 153 core PostgreSQL integration tests, isolated OPAQUE HTTP suite 1/1, Next.js production build, temporary trigger cleanup and final catalog checks all passed.
- SMTP delivery and breaker updates remain external/best-effort effects. In particular, a password-reset request may have sent an email and persisted a bearer token before its request-audit append fails; the test records that distinction and does not assert impossible cross-system rollback.
- Local decoding catches, secret-zeroization `finally` blocks, duplicate-registration SQLSTATE 23505 normalization and best-effort `LOGIN_FAILURE` audit persistence remain excluded from transactional failure counts.
- PostgreSQL logs explicitly contain all 16 targeted event failures from the isolated Next.js process, including both `PASSWORD_RESET_REQUESTED` audit attempts (SUCCESS and fallback FAILURE). The actual OPAQUE HTTP integration test passed with 1 test, 0 failures and 0 skips. Temporary test triggers were removed; final catalog reported zero user-defined triggers and zero physical foreign keys.
- The 16 event types include the previously verified `PASSWORD_CHANGED` branch, so this package adds 15 new CI-verified branches. Total GOV-API-001 branch-level proofs are now **22** (7 Account Management + 15 Auth/OPAQUE). This is not full method acceptance: canonical counters remain 39/39 suite-executed, 0/39 without a suite, 0/39 fully accepted.
- No local database or local test execution is claimed. The G4 asset ownership Manifest remains unchanged. Auth/OPAQUE package is CLOSED; GOV-API-001 remains the sole ACTIVE work item. The next serial sub-package is Calendar admin; Calendar user remains queued after it. PR #72 remains Open / Draft / Unmerged.


### CI correction — nullable test fixture email narrowing (2026-12-29)

- First PR Shared CI Run `52474136165` stopped at Typecheck before PostgreSQL/HTTP tests. Four TS2345 diagnostics came from passing nullable `user.email` values returned by the existing `createUserWithCredential` helper into SMTP-message `String.includes` predicates.
- Corrected the test by binding the two fixture email values to local constants and asserting non-null before using them in asynchronous predicates. No production code, database behavior or test semantics changed.
- The failed run is not acceptance evidence. The corrected commit's exact PR Shared CI remains pending; keep all 16 Auth/OPAQUE event cases IMPLEMENTED_PENDING_PR_SHARED_CI and keep the verified branch counter at seven until the injected PostgreSQL errors and actual HTTP assertions pass.


- Follow-up Typecheck Run `52474501026` exposed two remaining `String.includes` predicates in the corresponding `.find` callbacks that still referenced nullable model properties directly. Updated those predicates to use the already asserted local email constants. The corrected commit `c3cc71a` passed exact PR Shared CI Run `52474832015` / Job `162334938949`; no production behavior changed.


## 111. GOV-API-001 — Calendar admin consolidated HTTP failure and fail-closed package (2026-12-29)

### 111.1 Source inventory and failure semantics

- Calendar admin contains six Route Handler files and ten unique HTTP methods:
  - China festivals: `GET/POST /api/admin/china-festivals`, `PATCH/DELETE /api/admin/china-festivals/[id]` (four methods).
  - Annual schedules: `POST /api/admin/annual-schedules/import`, `PATCH/DELETE /api/admin/annual-schedules/[id]` (three methods).
  - Statutory rules: `POST /api/admin/holiday-rules/import`, `PATCH/DELETE /api/admin/holiday-rules/[id]` (three methods).
- The six handlers contain 12 catch sites and no finally blocks. Two import-parser catches are local YAML parsing/schema failures returning 422; they are not transactional rollback branches. The remaining service catches map database/audit failures to each route's existing HTTP contract.
- Transactional services were traced in `lib/calendar-drizzle.ts`, `lib/calendar-version-drizzle.ts` and `lib/security/calendar-audit.ts`. The event catalog contains 14 success event types plus `CALENDAR_OPERATION_REJECTED`: ADMIN_CHINA_FESTIVALS_LISTED; CHINA_FESTIVAL_CREATED/UPDATED/ACTIVATED/DEACTIVATED/DELETED; ANNUAL_SCHEDULE_IMPORTED/ACTIVATED/DEACTIVATED/DELETED; STATUTORY_RULE_SET_IMPORTED/ACTIVATED/DEACTIVATED/DELETED; CALENDAR_OPERATION_REJECTED.
- Version import and activation paths include advisory locks and multi-row state changes. Audit failure must roll back the inserted version and any prior active-version changes, not merely the final row.
- Rejected-version mutation audit is intentionally written in a separate transaction after the no-target/concurrent-change outcome. If that rejection audit append fails, the route must fail closed without claiming the operation was successfully rejected and audited.
- The China festival content PATCH catch currently maps generic failures, including an audit append failure, to its existing 404 response; create/import catches map generic failures to 409. The acceptance suite records these actual response contracts and verifies persisted state; this package does not silently remap production HTTP behavior.

### 111.2 Consolidated test package

- Extend only `tests/calendar-admin-http.integration.test.ts` and reuse `tests/helpers/install-audit-failure-trigger.ts`, the existing isolated Next.js process, PostgreSQL startup-GUC transport, session fixtures and current integration runner.
- A separate persisted ADMIN fixture scopes all event failures so existing successful controls continue to execute. No new runner, database, workflow, production route/service/schema/migration change or Docker Compose use.
- Inject failures for all 15 event types: ADMIN_CHINA_FESTIVALS_LISTED, CHINA_FESTIVAL_CREATED, CHINA_FESTIVAL_UPDATED, CHINA_FESTIVAL_ACTIVATED, CHINA_FESTIVAL_DEACTIVATED, CHINA_FESTIVAL_DELETED, ANNUAL_SCHEDULE_IMPORTED, ANNUAL_SCHEDULE_ACTIVATED, ANNUAL_SCHEDULE_DEACTIVATED, ANNUAL_SCHEDULE_DELETED, STATUTORY_RULE_SET_IMPORTED, STATUTORY_RULE_SET_ACTIVATED, STATUTORY_RULE_SET_DEACTIVATED, STATUTORY_RULE_SET_DELETED and CALENDAR_OPERATION_REJECTED.
- Actual HTTP assertions cover list failure/no DTO disclosure; festival create/update/activate/deactivate/delete; annual import/activate/deactivate/delete; statutory import/activate/deactivate/delete; and rejected-target PATCH/DELETE audit failure.
- Database assertions prove festival create/update/toggle/delete rollback; annual import restores the prior active version, activation restores both prior-active and target-inactive rows, deactivation preserves active state, and delete preserves the row; statutory import restores the previous active rule, activation restores overlapping active/inactive rows, deactivation preserves active state, and delete preserves the row. No targeted successful audit row may persist.
- Existing successful admin lifecycle calls and USER-role/anonymous authorization rejection remain control paths. The malformed YAML 422 cases continue to cover local parser failure separately.
- The package is the largest independently reviewable Calendar admin service/test boundary. Calendar user remains queued; no parallel work item may be opened.

### 111.3 Acceptance status

- Exact implementation HEAD `9f30b7bba3ddb45c92ff52610a36d2b08b0528de`; PR Shared CI Run `52477754264`, Job `162344547306`: completed / success. The Calendar admin HTTP integration test passed; PostgreSQL logs contain all 15 injected event failures.
- The Calendar admin test passed with 15 event-targeted audit failures. These are 15 new CI-verified branches; total GOV-API-001 branch-level proofs are now **37** (7 Account Management + 15 Auth/OPAQUE + 15 Calendar admin).
- Shared CI also passed 279 governance/unit tests, 153 core PostgreSQL integration tests, OPAQUE HTTP 1/1, Calendar admin HTTP 1/1, Typecheck, governance/database/Drizzle lifecycle checks and Next.js production build. Temporary test-only triggers were removed; final catalog checks reported zero user-defined triggers and zero physical foreign keys.
- Canonical inventory remains 31 Route Handler files / 39 unique methods; 39/39 have default PR Shared CI suite execution evidence, 0/39 lack a suite, and 0/39 are fully accepted. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. GOV-API-001 is the sole ACTIVE item. Calendar admin package is CLOSED; the next serial sub-package is Calendar user. PR #72 remains Open / Draft / Unmerged.
- No local PostgreSQL database or local tests are claimed. G4 asset ownership Manifest remains unchanged.


## 112. GOV-API-001 — Calendar user consolidated HTTP audit-failure package (2026-12-29)

### 112.1 Scope and source disposition

- Three Route Handler files / five methods: GET and POST `/api/festivals`; PATCH and DELETE `/api/festivals/[id]`; PATCH `/api/settings`.
- Transactional audit events in these handlers are CUSTOM_FESTIVALS_LISTED, CUSTOM_FESTIVAL_CREATED, CUSTOM_FESTIVAL_UPDATED, CUSTOM_FESTIVAL_DELETED and CALENDAR_SETTINGS_SAVED. CALENDAR_SETTINGS_ACCESSED belongs to a separate service read path and is not attributed to these five handlers.
- Existing HTTP suite covers authentication, role-derived public/personal scope, owner isolation, validation, DTOs, successful persistence and audit metadata, but did not inject audit failure through the handlers.

### 112.2 Consolidated failure package

- Reuse only `tests/calendar-user-http.integration.test.ts`, its isolated Next.js process, temporary PostgreSQL audit trigger and startup-GUC transport. A dedicated USER principal scopes five exact event specs; existing USER/ADMIN fixtures remain successful controls.
- Actual HTTP failure assertions: list returns its existing 500 contract; create returns 500 and inserted festival is absent; update returns 500 and original name/date remain; delete returns 500 and row remains; settings PATCH returns 500 and no settings row is partially created. No targeted success audit row may persist.
- No production behavior, schema, migration, runner, workflow, database or asset ownership changes.

### 112.3 Acceptance status

- Status: IMPLEMENTED_PENDING_PR_SHARED_CI. Exact CI must show all five PostgreSQL injections and the isolated Calendar user HTTP suite passing before branch counters increase or this package closes.
- Verified branch count remains 37; canonical inventory 31 route files / 39 methods, 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted. GOV-API-001 is sole ACTIVE; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 NOT_STARTED. PR #72 remains Open / Draft / Unmerged.


**CI correction record (2026-12-29):** PR Shared CI Run `52502740162` / Job `162428518050` failed in the Calendar user test fixture setup, before the HTTP suite ran. The fixture name exceeded `CustomFestival.name VARCHAR(50)` because its 15-character prefix plus UUID exceeded the column bound. The test-only fixture was shortened to `Rollback ` + UUID (45 characters). This run does not verify any of the five new HTTP failure cases; keep status pending and the verified counter at 37 until a subsequent exact PR Shared CI succeeds.


### 112.4 Exact PR Shared CI acceptance and closeout

- Exact implementation HEAD `891969fe45a5fecb920201ba5b159669bc956860`; PR Shared CI Run `52534300879`, Job `162535467270`: completed / success.
- The default isolated `tests/calendar-user-http.integration.test.ts` suite passed. CI output explicitly records `Calendar user Route Handlers expose HTTP, ownership, persistence and audit outcomes` as passed. PostgreSQL logs from the isolated Next.js process contain all five targeted injected failures: CUSTOM_FESTIVALS_LISTED, CUSTOM_FESTIVAL_CREATED, CUSTOM_FESTIVAL_UPDATED, CUSTOM_FESTIVAL_DELETED and CALENDAR_SETTINGS_SAVED.
- The suite's actual HTTP and database assertions cover list fail-closed behavior, create rollback, update rollback preserving original fields, delete rollback preserving the row, settings-save rollback with no partial row, and no corresponding successful audit event. Existing success/authorization/ownership/DTO/validation controls also passed.
- Shared CI passed Typecheck, 279 governance/unit tests, 153 core PostgreSQL integration tests, Drizzle lifecycle/baseline/idempotency and database policy gates, and Next.js production build. Temporary test-only triggers were removed; final catalog checks passed with zero user-defined triggers and zero physical foreign keys.
- The fixture-only correction changed the overlength test name to `Rollback ` + UUID (45 characters), within `CustomFestival.name VARCHAR(50)`; no production code or schema changed.
- Five new branches are CI_VERIFIED. GOV-API-001 total: **42** (7 Account Management + 15 Auth/OPAQUE + 15 Calendar admin + 5 Calendar user). Canonical inventory remains 31 route files / 39 methods, 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted. Branch-level failure evidence is not full method acceptance.
- Calendar user package CLOSED. GOV-API-001 remains the sole ACTIVE item; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local PostgreSQL database or local tests are claimed.
- This exact CI closeout supersedes the preceding pending-acceptance and fixture-correction status notes; those notes remain as historical records of the initial implementation and failed attempt.


## 113. GOV-API-001 — 39-method HTTP evidence crosswalk reconciliation (2026-12-29)

### 113.1 Source continuity and evidence correction

- The existing `reviewAudit.routeHandlerAudit` inventory covers all 31 `app/api/**/route.ts` files and 39 unique methods. Git tree blob-SHA comparison between audited source baseline `d89ec90b224b87e2404db96159c7e0911c4acd9d` and pre-reconciliation HEAD `0e75ef7e6a39aa0ca282f11bf534aaf63b809955` confirms all 31 route-handler files are unchanged (31/31 identical, 0 changed). The original direct-source inventory remains valid; the test/crosswalk evidence did not.
- The Manifest's route behavior crosswalk was stale: it still classified multiple Calendar admin, Calendar user, recovery and account routes as having no dedicated HTTP suite or only opt-in source evidence, while current default PR Shared CI runs all four isolated HTTP suites.
- Exact PR Shared CI Run `52535333312`, Job `162539054893`, at `0e75ef7e6a39aa0ca282f11bf534aaf63b809955` completed successfully. Logs show all four top-level isolated HTTP tests passed: Account Management, Auth/OPAQUE, Calendar admin, and Calendar user (4/4, 0 failures, 0 skips).
- The same run confirms 279 governance/unit tests and 153 core PostgreSQL integration tests; Typecheck, Drizzle lifecycle/baseline/idempotency and database policy gates, and Next.js production build passed.

### 113.2 Canonical method and suite mapping

| HTTP suite boundary | Unique methods | Route mapping |
|---|---:|---|
| Account Management | 6 | `/api/account/avatar` GET/POST/DELETE; `/api/account/devices` GET; `/api/account/devices/[deviceId]` DELETE; `/api/account/profile` PATCH |
| Auth / OPAQUE | 18 | 16 Auth/OPAQUE methods plus `/api/account/password` PATCH and `/api/account/opaque-recovery-codes` POST |
| Calendar admin | 10 | Six admin route files / ten methods |
| Calendar user | 5 | `/api/festivals` GET/POST; `/api/festivals/[id]` PATCH/DELETE; `/api/settings` PATCH |
| **Total** | **39** | **31 route files / 39 unique HTTP methods** |

- Every route entry in the Manifest behavior crosswalk now points to its current default-PR-Shared-CI suite, exact commit, Run `52535333312`, Job `162539054893`, and successful suite result.
- Canonical counters remain 39/39 methods with default HTTP suite execution evidence, 0/39 without a suite, and 0/39 fully accepted. Suite execution is not method acceptance.

### 113.3 HTTP audit-failure branch evidence

The exact CI run's isolated PostgreSQL logs and HTTP assertions support 42 unique CI-verified audit-failure branches:

- Account Management: 7 — PROFILE_UPDATED, AVATAR_UPLOADED, AVATAR_DELETED, PASSWORD_CHANGED, AVATAR_ACCESSED, DEVICES_LISTED, DEVICE_REVOKED.
- Auth/OPAQUE: 15 new branches — USER_REGISTERED, LOGIN_SUCCESS, LOGOUT, DEVICE_ENROLLMENT_CHALLENGE_ISSUED, DEVICE_ENROLLED, OPAQUE_LOGIN_CHALLENGE_ISSUED, OPAQUE_REGISTRATION_STARTED, OPAQUE_REGISTRATION_COMPLETED, OPAQUE_ACCOUNT_RECOVERY_STARTED, OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED, OPAQUE_RECOVERY_CODE_CONSUMED, OPAQUE_RECOVERY_REGISTRATION_STARTED, OPAQUE_ACCOUNT_RECOVERY_COMPLETED, PASSWORD_RESET_REQUESTED, PASSWORD_RESET_COMPLETED. PASSWORD_CHANGED also appears in this suite but is counted once.
- Calendar admin: 15 — ADMIN_CHINA_FESTIVALS_LISTED, CHINA_FESTIVAL_CREATED/UPDATED/ACTIVATED/DEACTIVATED/DELETED, ANNUAL_SCHEDULE_IMPORTED/ACTIVATED/DEACTIVATED/DELETED, STATUTORY_RULE_SET_IMPORTED/ACTIVATED/DEACTIVATED/DELETED, CALENDAR_OPERATION_REJECTED.
- Calendar user: 5 — CUSTOM_FESTIVALS_LISTED, CUSTOM_FESTIVAL_CREATED/UPDATED/DELETED, CALENDAR_SETTINGS_SAVED.

### 113.4 Remaining acceptance boundary and next step

- This package reconciles evidence authority; it does not claim that all 39 methods are fully accepted. Every method still requires a method-level disposition of its full HTTP contract: success and applicable failure status/body, headers and cookies, authentication/authorization ordering, rate-limit and request parsing behavior, persisted before/after state, audit and rollback, and applicable retry/replay/deferred SMTP outcomes. Non-applicable catch/finally sites must be excluded only with source evidence and an explicit rationale.
- No production route, service, schema, migration, runtime or test behavior changed. The four existing HTTP harnesses and current Shared CI were reused; no new runner or database was introduced.
- The next action remains within the sole ACTIVE GOV-API-001 item: use this corrected 39-method crosswalk to inventory residual method-level gaps and select the largest independently reviewable complete package. Do not activate the queued 13 REVIEW_REQUIRED asset/logger-owner disposition work until GOV-API-001 reaches 39/39 fully accepted.
- PR #72 remains Open / Draft / Unmerged. No local PostgreSQL database or local tests are claimed.


### CI correction — GOV-API-001 evidence crosswalk validator contract (2026-12-29)

- Exact PR Shared CI Run `52538251630` / Job `162549014213` failed only at `Validate global requirement traceability matrix`.
- The checker did not recognize Markdown-backticked SHA/Run tokens in the GOV-API-001 evidence cell and requires the exact ACTIVE work-item labels `完整工作包范围（含纳入项/排除项）`, `聚合依据（共同目标/服务边界/测试边界/验收依赖）`, and `必要拆分说明（无则明确写无；有则写客观理由、边界和依赖）`.
- Corrected only the traceability document field syntax; no project status, evidence count, runtime, tests, or package scope changed. Wait for the corrected exact PR Shared CI before proceeding.


## 114. GOV-API-001 — OPAQUE recovery-code issuance / rotation HTTP audit-failure package (2026-12-29)

### 114.1 Source and lifecycle boundary

- HTTP entry: `POST /api/account/opaque-recovery-codes`; one route exposes the `INITIAL` and `ROTATE` modes.
- Direct service: `lib/security/opaque-recovery-code-store.ts::replaceOpaqueRecoveryCodeSet`. The service locks User then UserCredential, validates OPAQUE scheme/version/record/key ID, validates the INITIAL/ROTATE precondition, consumes a fresh single-use OPAQUE login proof inside the same transaction, and then creates or rotates ten recovery-code digests.
- The success audit append is the final transactional write: `OPAQUE_RECOVERY_CODES_CREATED` for INITIAL or `OPAQUE_RECOVERY_CODES_ROTATED` for ROTATE. ROTATE first revokes prior unused/unrevoked rows, then inserts ten new hashes. An audit failure must roll back all of those changes and the consumed OPAQUE login state.
- Existing HTTP controls in `tests/opaque-login-http.integration.test.ts` cover actual INITIAL issuance, ten unique returned codes, digest-only persistence, no-store/no-cookie response, single-use proof replay rejection, ROTATE, old-code revocation and the resulting ten-code set. Existing PostgreSQL service tests cover duplicate INITIAL, stale credential version, invalid fresh proof, concurrent rotation and atomic audit failure at the persistence boundary.
- Gap found by source/test reconciliation: the default HTTP suite had no event-targeted failure injection for the two issuance/rotation audit event types. Persistence-level rollback tests do not replace the missing actual HTTP-handler proof.

### 114.2 Consolidated package scope

- Extend only the existing isolated `tests/opaque-login-http.integration.test.ts` process and its existing PostgreSQL startup-GUC audit-failure trigger. Add dedicated OPAQUE fixtures for INITIAL and ROTATE and exact per-user/event failure specifications.
- INITIAL failure assertion: real authenticated HTTP POST returns the stable 503 response, no Set-Cookie and Cache-Control no-store; no OpaqueRecoveryCode row or SUCCESS audit row persists; the fresh `opaqueLoginState.consumedAt` remains null.
- ROTATE failure assertion: the same public HTTP failure contract; all ten original code hashes remain present, unconsumed and unrevoked; no replacement rows or SUCCESS audit row persist; the fresh OPAQUE login state remains unconsumed.
- Preserve the existing successful INITIAL/ROTATE, replay, digest-only persistence and recovery-code consumption controls. Keep fixtures isolated by user and IP so the targeted event failures cannot affect other OPAQUE ceremonies.
- No production route, service, schema, migration, database, workflow, runner or deployment behavior change. Only the existing HTTP test suite and the G4 evidence documents change.

### 114.3 Aggregation and split rationale

- This is one complete OPAQUE recovery-code lifecycle package, not two event-sized tasks: INITIAL issuance and ROTATE are two modes of the same route, table, persistence function, transaction and isolated HTTP test harness. The service boundary includes proof consumption, row replacement, secret-digest persistence and audit append; both modes must be reviewed and accepted together.
- The package remains separate from the multi-route email/factor/recovery-registration workflow because those routes have distinct challenge/token state machines and SMTP side effects; those existing HTTP failure branches remain in the same Auth/OPAQUE suite but are not changed by this package.
- No further split is required. Do not create a new GOV ID or parallel ACTIVE item.

### 114.4 Acceptance boundary

- Existing branch-level proofs are now 44 CI_VERIFIED (Account Management 7, Auth/OPAQUE 17, Calendar admin 15, Calendar user 5). The two new branches `OPAQUE_RECOVERY_CODES_CREATED` and `OPAQUE_RECOVERY_CODES_ROTATED` passed exact PR Shared CI Run `52542623584` / Job `162564063103` at commit `adcee4373d845ae494f52f23e326245f6198b0b0`.
- Canonical HTTP inventory remains 31 route files / 39 unique methods; 39/39 mapped to default PR Shared CI suite execution, 0/39 without a suite, and 0/39 fully accepted. This package adds branch-level evidence only; full method acceptance still requires the remaining HTTP contract dimensions and source-backed non-applicability dispositions.
- GOV-API-001 remains the sole ACTIVE work item; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local PostgreSQL database or local tests are claimed.


### CI correction — recovery-code fixture format (2026-12-29)

- Initial implementation commit `ad6ed4eccc8977043ecd2c03efe9e4888ef1a330`; PR Shared CI Run `52541785786` / Job `162561207060` failed in the OPAQUE HTTP suite setup before the isolated Next.js server launched.
- Exact error: `OPAQUE recovery code has an invalid format` at the ROTATE fixture seed, because the fixture passed arbitrary hex strings to `hashOpaqueRecoveryCode`; production normalization requires canonical 26-character Crockford Base32 values.
- Correction: generate fixture values with the existing production `generateOpaqueRecoveryCode()` helper, then hash them. This is test-only fixture construction; no production behavior changes.
- The failed run provides no evidence for either new HTTP audit-failure branch. Keep the verified branch count at 42 and both new branches pending until a corrected exact PR Shared CI succeeds.


### 114.5 Exact PR Shared CI acceptance and closeout

- Implementation/fix HEAD: `adcee4373d845ae494f52f23e326245f6198b0b0`. PR Shared CI Run `52542623584` / Job `162564063103`: completed / success; 46/46 steps completed, zero failed steps.
- The default isolated `tests/opaque-login-http.integration.test.ts` test passed 1/1. PostgreSQL logs from the isolated Next.js process explicitly contain both targeted errors: `injected HTTP OPAQUE recovery-code creation audit failure` and `injected HTTP OPAQUE recovery-code rotation audit failure`.
- INITIAL failure assertions passed: HTTP 503 with the stable public body, no Set-Cookie, Cache-Control no-store, zero persisted OpaqueRecoveryCode rows, no SUCCESS `OPAQUE_RECOVERY_CODES_CREATED` row, and the OPAQUE login-state claim rolled back (`consumedAt = null`).
- ROTATE failure assertions passed: HTTP 503 with the stable public body, no Set-Cookie, Cache-Control no-store, all ten original code hashes preserved and still unconsumed/unrevoked, no replacement rows, no SUCCESS `OPAQUE_RECOVERY_CODES_ROTATED` row, and the OPAQUE login-state claim rolled back (`consumedAt = null`).
- Shared CI also passed Typecheck, 279 governance/unit tests, 153 core PostgreSQL integration tests, Calendar admin and Calendar user HTTP suites, Account Management HTTP suite, Drizzle lifecycle/baseline/idempotency, AuthAuditEvent ACL checks and Next.js production build. Temporary test-only audit triggers were removed; final catalog checks reported zero user-defined triggers and zero physical foreign-key constraints.
- The ROTATE fixture correction uses the existing production `generateOpaqueRecoveryCode()` helper before hashing; no production behavior changed. The earlier failed Run `52541785786` is retained as a historical fixture-format failure and does not count as acceptance evidence.
- Two new branches are CI_VERIFIED. GOV-API-001 total: **44** (Account Management 7 + Auth/OPAQUE 17 + Calendar admin 15 + Calendar user 5). Canonical method inventory remains 31 route files / 39 methods, 39/39 suite-executed, 0/39 without suite, **0/39 fully accepted**. Branch-level evidence does not close a whole method.
- OPAQUE recovery-code lifecycle HTTP audit-failure package CLOSED. GOV-API-001 remains the sole ACTIVE item; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local database or local tests are claimed.


## 115. GOV-API-001 — Auth / OPAQUE 18-method complete HTTP contract acceptance package (next ACTIVE sub-package)

### 115.1 Selection and boundary

- Selected from the corrected 39-method crosswalk because Auth/OPAQUE is the largest single HTTP test/service boundary: 16 Auth/OPAQUE Route Handler files / 16 methods plus `PATCH /api/account/password` and `POST /api/account/opaque-recovery-codes`, for 18 unique methods in the same default isolated `tests/opaque-login-http.integration.test.ts` suite.
- The boundary contains the shared OPAQUE ceremonies, cookie-backed session and credential-version lifecycle, device enrollment, password reset, email recovery, recovery-code lifecycle, SMTP sink and isolated key-file provider. The existing source inventory classifies 31 catch/finally syntax sites; those are not automatically 27 independent failure branches.
- This remains a sub-package of the sole ACTIVE GOV-API-001 item. It does not create another GOV ID or activate any other stage.

### 115.2 Complete package scope

- Produce a method-by-method source-to-test acceptance matrix for all 18 methods in this boundary. For each method reconcile success and applicable failure status/body, response headers/cache/cookies, authentication and authorization order, rate-limit and Retry-After behavior, request content-type/body-size/Zod parsing, persisted user/credential/device/session/challenge/recovery-token state before/after, audit append and transaction rollback, and applicable replay/concurrency/deferred SMTP behavior.
- Classify all 27 catch/finally sites using direct source evidence: transactional failure, fail-closed public response, enumeration-safe best-effort SMTP/accounting, local parsing, secret-zeroization cleanup, or expected concurrency normalization. Do not invent rollback requirements for local parsing/finally cleanup or best-effort external side effects.
- Reuse the existing OPAQUE HTTP harness, PostgreSQL startup-GUC audit trigger, SMTP sink, real OPAQUE client/server ceremonies, key-file lifecycle and sequential CI runner. Add or adjust tests only where the complete contract matrix demonstrates a real evidence gap.
- Include all source evidence review, tests, Manifest method-level evidence, blueprint, central traceability matrix and execution-ledger updates in one independently reviewable package and one implementation commit; wait for that exact SHA's PR Shared CI before selecting another package.

### 115.3 Acceptance and split rationale

- Acceptance requires every applicable method-level contract dimension above to have a real HTTP assertion and persisted-state outcome, with source-backed reasons for non-applicable branches. Existing 17 Auth/OPAQUE audit-failure branches are CI_VERIFIED; this package must preserve them and must not treat them as substitutes for full method acceptance.
- Account Management avatar/profile/device methods remain a distinct six-method route/test boundary; Calendar admin (10 methods) and Calendar user (5 methods) remain distinct service and harness boundaries. They stay serially queued under GOV-API-001, not parallel ACTIVE work.
- No further split is planned inside the 18-method Auth/OPAQUE boundary because its methods share the same security state machines, HTTP harness, fixtures, audit transport and acceptance dependencies. Split only if direct source evidence establishes an independent transaction/service or externally observable side-effect boundary that cannot be validated in the same package.


### 115.4 Source-inventory and Shared CI correction notes

- The initial source inventory count of 27 catch/finally syntax sites was low. A direct line-by-line scan of all 18 Route Handler source files found **31** sites. This count includes nested best-effort SMTP/error-accounting catches and local canonical-decoding/proof-normalization catches; it is a syntax inventory, not a count of 31 transactional failure branches. The method matrix must classify all 31 and give a source-backed non-applicability rationale where no HTTP failure assertion is appropriate.
- The current implementation commit `6146d50f3f98ceafe8ac86ea9bfcfc58446d9a80` added actual HTTP assertions for all 17 IP and 15 secondary rate-limit buckets. Its PR Shared CI Run `52546802769` / Job `162578534876` failed at `register:ip` because the test parent derived the bucket key without mirroring the isolated server's `AUTH_TRUSTED_CLIENT_IP_HEADER=x-real-ip` setting. The production child request uses the configured trusted header correctly; the test seeded a different fallback key and therefore received the route's expected schema 422.
- The correction mirrors the child process's trusted-header setting only during synchronous test-key derivation and restores the parent environment immediately. It does not change production rate limiting. The 32 bucket assertions remain PENDING until the corrected exact PR Shared CI succeeds.


### 115.5 Retry-After assertion correction

- After aligning the parent test's trusted IP header with the isolated Next.js child, Run `52549319538` / Job `162587193719` returned the expected 429 and stable body for `register:ip`. It then failed because the test regex was over-escaped as `/^[1-9]\\d*$/`, matching a literal backslash instead of decimal digits.
- The assertion is corrected to `/^[1-9]\d*$/`. This is test-only; production `Retry-After` generation is unchanged. Exact PR Shared CI must still execute all 32 bucket assertions before they are marked verified.


### 115.6 Additional HTTP contract gaps consolidated into the same package

- Source/test reconciliation found that the default-budget body parser's HTTP 413 mapping was not yet asserted for OPAQUE login finish and the three OPAQUE email/code-recovery endpoints. The shared helper is already unit-tested; this package adds actual HTTP requests for the 12 KiB login-finish limit and the default 16 KiB recovery limits, without duplicating route-specific parser implementations.
- The raw malformed-JSON `readLimitedJson` result is now asserted through an actual registration HTTP request (400 with the stable public body).
- The feature-disabled route suite previously covered only OPAQUE login start/finish. The actual isolated Next.js HTTP process is now restarted with `OPAQUE_PROTOTYPE_ENABLED=false`; all ten OPAQUE login, registration, recovery, and recovery-code methods are called with their per-route IP buckets pre-seeded at the configured ceiling. Each must still return its documented 404 body, issue no cookie, and leave the bucket unchanged. This proves the feature gate executes before rate limiting, authentication, parsing and service side effects.
- These additions remain within the same 18-method Auth/OPAQUE state-machine and HTTP harness boundary. They do not create a new runner, database, workflow, or production behavior change.


### 115.7 Deferred SMTP failure semantics

- The shared SMTP sink now supports one-shot recipient rejection. Actual HTTP tests exercise both legacy password-reset email delivery and OPAQUE account-recovery email delivery failures without changing production mail code.
- Legacy forgot-password still returns the enumeration-safe generic HTTP 200, persists only a SHA-256 reset-token digest, and commits the request audit event; an uncertain SMTP outcome retains the reserved token until expiry. No raw token is returned to the HTTP caller or test response.
- OPAQUE recovery start returns the same public HTTP 200 before its Next.js `after()` task finishes. A rejected SMTP recipient leaves the PENDING_EMAIL recovery transaction and token digest intact, writes the successful start audit, and does not expose the bearer token in the HTTP response. The following successful recovery-start control supersedes this pending transaction.
- SMTP failures remain outside database transaction callbacks. The nested breaker-accounting catches are classified as best-effort external-side-effect accounting; they do not imply rollback of the already committed request/recovery state.


### 115.8 Final request-order and proof-rejection controls

- Added actual HTTP checks for OPAQUE registration finish without a session (401), wrong current password at registration start (401 with no challenge/audit side effects), and malformed registration-finish payload (422). These make authentication-before-body/service ordering explicit for both registration methods.
- Added actual HTTP checks for unauthenticated recovery-code issuance (401), invalid request shape (422), and a fresh but cryptographically invalid OPAQUE proof during ROTATE (409). The invalid proof consumes only its one-time login state; all ten original recovery-code hashes remain unchanged, unconsumed and unrevoked.
- Added invalid-email validation for OPAQUE recovery start (422). These cases complete the method-specific authentication, Zod, and proof-rejection branches that were not explicit in the prior broad lifecycle scenario.


### 115.9 Exact PR Shared CI closeout — Auth / OPAQUE 18-method package

- Exact implementation HEAD `a072c19fc8c63233a37450bdf6b803544f97ead3`; PR Shared CI Run `52555518775` / Job `162608786771`: completed / success, 46/46 steps completed and zero failed.
- The default isolated Auth/OPAQUE HTTP test passed 1/1. The same Shared CI passed the Account Management, Calendar admin and Calendar user HTTP suites; 279 governance/unit tests; 153 core PostgreSQL integration tests; Typecheck; Drizzle lifecycle/baseline/idempotency and database-policy gates; AuthAuditEvent ACL; and Next.js production build. Temporary test-only audit triggers were removed; final catalog checks reported zero user-defined triggers and zero physical foreign keys.
- The 32 HTTP rate-limit buckets passed: 17 IP buckets and 15 secondary email/user/transaction/challenge buckets. Every applicable rejection returned 429, a positive integer Retry-After and Cache-Control no-store.
- All ten OPAQUE feature-disabled methods were exercised against a fresh isolated Next.js process with the feature disabled and each IP bucket pre-seeded at its ceiling. Every method returned its documented 404, no cookie, and no rate-limit bucket consumption.
- HTTP body-contract additions passed: malformed JSON 400; the 12 KiB OPAQUE login-finish budget; default 16 KiB recovery-start/confirm/verify budgets; and the existing legacy, device-enrollment and custom OPAQUE body limits.
- Actual SMTP recipient-rejection tests passed for legacy password-reset and deferred OPAQUE recovery email. The generic public responses remain enumeration-safe; reset/recovery token digests and pending recovery state remain committed as designed, with no bearer token returned to HTTP.
- Added actual HTTP request-order and proof-failure checks: unauthenticated OPAQUE registration finish 401; wrong current password at registration start 401 with no challenge/audit; invalid registration-finish shape 422; unauthenticated recovery-code issuance 401; invalid recovery-code request shape 422; invalid fresh OPAQUE proof 409 with only proof-state consumption and all ten existing recovery-code hashes unchanged.
- All 31 route-file catch/finally sites were classified in the Manifest (28 catches, 3 finally). Transactional/audit fail-closed sites are linked to the 17 CI-verified Auth/OPAQUE audit-failure branches; SMTP/accounting catches are documented as best-effort external side effects; local parsing and corrupt stored-state normalization do not imply database rollback; finally sites are secret-buffer zeroization.
- The 18 Auth/OPAQUE methods are now FULLY_ACCEPTED. Overall GOV-API-001: **18/39 fully accepted**, 21 remaining; all 39/39 have default Shared CI HTTP suite execution evidence, 0/39 without a suite. Audit-failure branch count remains **44** (Account 7, Auth/OPAQUE 17, Calendar admin 15, Calendar user 5). Branch count and method count remain separate measures.
- The failed Runs `52546802769` and `52549319538` were test-only fixture/assertion defects (trusted-IP key mismatch, then over-escaped Retry-After regex); both were corrected without production rate-limit changes. Run `52550406483` verified all 32 buckets. The final implementation Run above verifies the complete consolidated package.
- Auth/OPAQUE 18-method package CLOSED. GOV-API-001 remains the sole ACTIVE item; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local database or local tests are claimed.

## 116. GOV-API-001 — Calendar admin 10-method complete HTTP contract acceptance (next ACTIVE sub-package)

### 116.1 Selection and complete boundary

- Selected as the largest remaining independent HTTP/service/test boundary after Auth/OPAQUE 18-method closeout: ten unique methods in the existing `tests/calendar-admin-http.integration.test.ts` suite.
- Scope: `GET/POST /api/admin/china-festivals`; `PATCH/DELETE /api/admin/china-festivals/[id]`; `POST /api/admin/annual-schedules/import`; `PATCH/DELETE /api/admin/annual-schedules/[id]`; `POST /api/admin/holiday-rules/import`; and `PATCH/DELETE /api/admin/holiday-rules/[id]`.
- Complete method-by-method review covers HTTP status/body/DTO, headers/cache, authentication and admin authorization ordering, role/scope policy, rate limits and Retry-After, bounded YAML/JSON parsing, schema/semantic validation, version activation/deactivation and overlap behavior, persisted before/after state, audit metadata/outcomes, transaction rollback, idempotency and applicable replay/concurrency.
- Reuse the existing Calendar admin isolated Next.js HTTP harness, PostgreSQL startup-GUC audit-failure transport, existing dedicated fixtures, and default Shared CI runner. Preserve the 15 already CI-verified Calendar admin audit-failure branches; do not count them as full method acceptance by themselves.

### 116.2 Direct source evidence and HTTP acceptance dimensions

- Direct source inventory: 10 exported HTTP methods across six Route Handler files. Route handlers contain 12 catch blocks and no finally blocks; the two version service catch blocks normalize concurrent target changes and append a bounded rejection audit in a follow-up transaction. The shared bounded JSON reader contains three catch blocks and two cleanup finally blocks; the proxy contains two malformed Origin/Referer parsing catches that fail closed.
- ChinaFestival GET maps absent/non-admin context to 403 (not 401); other protected methods return 401 for absent session and 403 for persisted USER. Preserve this observed behavior.
- Rate limiting is NOT APPLICABLE to these ten methods: none calls `enforceAuthRateLimit`, and the central rate-limit policy table does not list Calendar admin endpoints. Do not invent 429 or Retry-After expectations.
- Six methods consume JSON. Import POST methods use a 1 MiB byte ceiling plus a 250,000-character YAML request schema limit; ChinaFestival POST/PATCH and annual/statutory PATCH use the shared 16 KiB reader. Parser failures map to 400/413; schema and YAML/domain failures map to 422.
- Mutating methods are protected by the shared proxy same-origin gate. Cross-site POST/PATCH/DELETE must be rejected with 403 and no-store before authentication, parsing or database work. The proxy adds nosniff, frame denial, Referrer-Policy and Permissions-Policy headers globally.
- Annual import deactivates active versions for the same country/year inside the import transaction; annual activation uses an advisory transaction lock and deactivates other active versions for that year. Statutory import adjusts intersecting effective windows (truncate predecessor, deactivate same-start/covered later versions); statutory activation serializes overlapping-window deactivation under a country advisory lock.
- Successful business mutation and success audit append share one transaction. A failed append must roll back business state. Version mutation not-found/concurrent outcomes append `CALENDAR_OPERATION_REJECTED` in a separate follow-up transaction; assert FAILURE result, operationKey, resourceType and reasonCode.
- No SMTP, deferred `after()` work, session issuance, cookie mutation or device side effect exists in this Calendar admin boundary. Verify JSON response media type, no Set-Cookie, DTO and persisted before/after state; do not invent cache headers where neither handler nor proxy specifies them.
- Exact implementation HEAD `ca0f32a2534a21e1e42b93fcbbcdf4a444b03ef5`; PR Shared CI Run `52565164971` / Job `162642375822`: completed / success, 46/46 steps completed and zero failed.
- The default isolated Calendar admin HTTP suite passed 1/1. All four isolated HTTP suites passed in the same Shared CI (Account Management, Calendar admin, Calendar user, Auth/OPAQUE); governance/unit tests 279/279; core PostgreSQL integration tests 153/153; Typecheck, Drizzle lifecycle/baseline/idempotency, database/physical-reference policy, AuthAuditEvent ACL and Next.js production build passed.
- Actual HTTP assertions include all nine cross-site mutation rejections, malformed JSON and configured body-size limits across six JSON-consuming methods, 250,000-character YAML schema cap, anonymous/USER/expired/revoked session ordering, semantic YAML and ID validation, annual import and activation state transitions, statutory effective-window adjustments, concurrent annual/statutory activation, success/rejection audit metadata, and the existing 15 Calendar admin audit-failure rollback branches.
- Calendar admin methods are now 10/10 FULLY_ACCEPTED. GOV-API-001 total is **28/39 fully accepted**, 11 remain (Account Management 6 + Calendar user 5). All 39 methods have default Shared CI HTTP suite execution evidence; 0 lack a suite. The 44 audit-failure branches remain unchanged (Account 7 + Auth/OPAQUE 17 + Calendar admin 15 + Calendar user 5).
- Source-backed non-applicability: no Calendar admin method invokes auth rate limiting, SMTP or deferred work; no 429/Retry-After or external-side-effect contract is inferred. No route-specific Cache-Control contract is invented.
- Final PostgreSQL catalog checks: zero physical foreign keys and zero user-defined triggers; temporary audit triggers were removed.
- Initial failed runs were test/documentation corrections only: Run 52562498766 failed the exact active-work split-heading policy; Run 52562948589 caught a UUID Set type inference issue; Run 52564748122 caught a duplicate test fixture variable name. Corrections were applied without production/runtime changes. Exact final acceptance is Run `52565164971`.


### 116.3 Aggregation and acceptance

- All ten methods share the Calendar admin resource/version lifecycle, authorization policy, audit pipeline, PostgreSQL transaction boundary and one existing HTTP test harness. They form one maximum independently reviewable and verifiable package; do not split by route file, resource family, YAML parser, individual audit event or test case.
- Include all source evidence review, test gap remediation, method-level Manifest evidence, blueprint, central traceability matrix and execution ledger in one package-level commit. Wait for that exact SHA's PR Shared CI before proceeding.
- Account Management's six methods and Calendar user's five methods remain serially queued within GOV-API-001. No parallel ACTIVE item or new GOV ID is created. After Calendar admin, select Account Management 6 methods, then Calendar user 5 methods, unless direct source evidence justifies a different independently verifiable boundary.
- GOV-API-001 closes only when all 39 methods are fully accepted. The 13 REVIEW_REQUIRED asset/logger-owner disposition items remain queued until then. PR #72 remains Open / Draft / Unmerged.


## 117. GOV-API-001 — Account Management 6-method complete HTTP contract acceptance (next ACTIVE sub-package)

### 117.1 Scope and aggregation

- Methods: `PATCH /api/account/profile`; `GET/POST/DELETE /api/account/avatar`; `GET /api/account/devices`; `DELETE /api/account/devices/[deviceId]`.
- Reuse the existing `tests/account-management-http.integration.test.ts` isolated Next.js HTTP suite and the default PR Shared CI runner. The six methods share account profile, avatar-byte storage, device/session ownership and audit boundaries; they form one complete independently reviewable package.
- Complete method contract: status/body/DTO and response headers/cache/cookies; authentication/session/credential-version/device ownership; IP/user rate-limit 429, Retry-After and no-store; bounded JSON/multipart/file validation; profile/avatar/device/session persisted before/after state; audit actor/operation metadata, failures and rollback; upload/read/delete byte integrity; device/current-session revocation; applicable replay/concurrency.
- Direct source inventory: six HTTP methods across four Route Handler files. Route handlers contain four catch blocks and no finally blocks: profile PATCH maps service/audit failure to 500; avatar POST/DELETE map failure to 500; device DELETE maps failure to 503; avatar GET and device-list GET have no route catch. The bounded multipart reader has two catch blocks and two cleanup finally blocks; avatar FormData parser has no catch/finally; auth rate-limit cleanup has one best-effort swallowed cleanup catch.
- Rate-limit policy is method-specific: profile PATCH 30/IP + 20/user per hour; avatar POST and DELETE share 30/IP + 10/user per hour; devices GET 120/IP + 120/user per hour; device DELETE 30/IP + 10/user per hour. Avatar GET has no limiter. Rejected requests return 429, positive Retry-After and Cache-Control no-store; rate limiting precedes body parsing/path-ID validation.
- Profile PATCH uses the shared 16 KiB bounded JSON reader and profilePatchSchema: malformed JSON 400, oversized 413, invalid schema 422. Profile update and PROFILE_UPDATED append share one DB transaction.
- Avatar POST requires multipart/form-data with boundary and exactly one File field named avatar; request ceiling is 2 MiB + 64 KiB and file ceiling is 2 MiB. Empty/oversized file maps 413; invalid form 400; invalid PNG/JPEG/WebP magic bytes 415. Signature bytes, not client MIME declaration or filename, select stored MIME. Avatar bytes/MIME/timestamp and AVATAR_UPLOADED/AVATAR_DELETED audit append share transactions.
- Avatar GET is audited even for a missing avatar; missing response is 404 with private,no-store. Existing avatar returns raw bytes with stored MIME, Content-Length, private,no-store and nosniff. Avatar read audit failure fails closed without returning bytes.
- Devices GET is owner-scoped, newest-first with deterministic ID tie-break and 100-row cap; returns no-store/Pragma no-cache and atomically appends DEVICES_LISTED. Device DELETE validates UUID (400), scopes by owner (foreign/missing/already-revoked => indistinguishable 404), and revokes the device plus sessions, secure channels, recovery challenges and pending enrollment challenges in one transaction with DEVICE_REVOKED audit. If the current session belongs to that device, the route clears the cookie after revocation; service/audit failure maps 503.
- No SMTP, external HTTP, deferred after() work or external object-storage side effect exists. All profile/avatar/device state is PostgreSQL-backed; no physical FK is assumed. Verify session/device actor IDs, byte-level avatar read-back, cascade counts/state, cookie clearing and audit metadata.
- Global proxy same-origin gate applies to profile PATCH, avatar POST/DELETE and device DELETE. Cross-site requests must be 403/no-store before authentication/body parsing and must leave DB state unchanged.
- Existing HTTP suite already injects and verifies audit-append failures for all six methods. The current extension additionally covers expired/revoked sessions, all mutation CSRF guards, per-user rate-limit thresholds for profile/avatar POST+DELETE/device list/device revoke, multipart request ceiling, concurrent device-revoke replay, and success audit actor/session/device metadata.

- Exact implementation HEAD `838b932285cd2f037b07584e0444e81393ff4dc6`; PR Shared CI Run `52569431397` / Job `162657507499`: completed / success, 46/46 steps completed and zero failed.
- The default isolated Account Management HTTP suite passed 1/1. All four isolated HTTP suites passed in the same Shared CI (Account Management, Calendar admin, Calendar user, Auth/OPAQUE); governance/unit tests 279/279; core PostgreSQL integration tests 153/153; Typecheck, Drizzle lifecycle/baseline/idempotency, database/physical-reference policy, AuthAuditEvent ACL and Next.js production build passed.
- The six methods are now 6/6 FULLY_ACCEPTED. HTTP evidence includes expired/revoked session rejection, four mutation CSRF guards, profile/avatar POST+DELETE/device-list/device-revoke per-user 429/Retry-After/no-store, multipart request cap, owner-scoped devices, device/session cascade and current-session cookie clearing, concurrent revoke replay, and all six HTTP audit-failure injection rollback branches.
- The 44 audit-failure branches remain unchanged. GOV-API-001 total is **34/39 fully accepted**, five Calendar user methods remain. All 39 have default Shared CI suite execution evidence; none lacks a suite.
- Final PostgreSQL catalog checks reported zero physical foreign keys and zero user-defined triggers.
- Account Management is one package; do not split profile/avatar/device into separate commits. Calendar user 5 methods remain the following serial package.

### 117.2 Acceptance boundary

- Preserve the existing 44 CI-verified audit-failure branches and all previously accepted 34 methods.
- Include source evidence review, HTTP tests, manifest method dispositions, blueprint, central traceability matrix and execution ledger in one package. Wait for the exact implementation HEAD's PR Shared CI before proceeding.
- GOV-API-001 remains the sole ACTIVE item. PR #72 remains Open / Draft / Unmerged.


## 118. GOV-API-001 — Calendar user 5-method complete HTTP contract acceptance

### 118.1 Selection and complete boundary

- Activated only after Account Management 6/6 methods were formally accepted by Run `52569431397` and the documentation closeout commit's PR Shared CI Run `52570984195` passed.
- The package contains the five remaining unique HTTP methods: GET/POST `/api/festivals`, PATCH/DELETE `/api/festivals/[id]`, and PATCH `/api/settings`, implemented by three Route Handler files and one existing isolated Next.js HTTP suite `tests/calendar-user-http.integration.test.ts`.
- These methods share Calendar user domain state, PUBLIC/PERSONAL festival visibility, logical user ownership, settings upsert, the same `User` row lock, PostgreSQL transaction boundary, Calendar audit append pipeline and a single test harness. They are one maximum independently reviewable package; do not split festivals from settings or split by route/method/audit event/test case.
- Existing five CI-verified audit-failure branches are preserved: `CUSTOM_FESTIVALS_LISTED`, `CUSTOM_FESTIVAL_CREATED`, `CUSTOM_FESTIVAL_UPDATED`, `CUSTOM_FESTIVAL_DELETED`, `CALENDAR_SETTINGS_SAVED`. Branch-level evidence remains separate from full method acceptance.

### 118.2 Direct source evidence and error/side-effect classification

- Route source:
  - `GET /api/festivals`: validates query first (422), then resolves the cookie session (401); persisted ADMIN uses audited paginated PUBLIC listing, USER uses audited PUBLIC + own PERSONAL visibility, optional year overlap filtering and response DTO Zod validation; unexpected query/service/DTO/audit failure maps to stable 500.
  - `POST /api/festivals`: reads the default 16 KiB bounded JSON body (400/413), strict input Zod validation (422), then session lookup (401); creation transaction locks the user row and derives PUBLIC for persisted ADMIN or PERSONAL for USER; returns 201 DTO; unexpected transaction/audit failure maps to stable 500.
  - `PATCH /api/festivals/[id]`: UUID validation first (400), bounded JSON (400/413), strict patch Zod (422), then session lookup (401); service locks user and target festival, conceals foreign/cross-scope resources as 404, validates merged date range (422), commits row update + success audit atomically and returns DTO 200; unexpected failure maps to stable 500.
  - `DELETE /api/festivals/[id]`: UUID validation first (400), then session lookup (401); service locks user and target, returns indistinguishable 404 for absent/foreign/cross-scope resources, deletes + appends audit in one transaction and returns `{success:true,id}`; unexpected failure maps to stable 500.
  - `PATCH /api/settings`: bounded JSON (400/413), strict complete settings schema (422), then session lookup (401); upsert inserts or conflict-updates the one row keyed by logical user ID, preserving row identity, and appends `CALENDAR_SETTINGS_SAVED` in the same transaction; returns the validated settings DTO with ISO timestamp; unexpected failure maps to stable 500.
- Shared service behavior: `lockUser` serializes role-derived policy and per-user writes; festival PATCH/DELETE additionally lock the target row. Every successful write and corresponding audit append shares one transaction. An audit failure propagates to the handler catch and rolls back business state. The existing isolated test's five PostgreSQL startup-GUC injections prove HTTP fail-closed behavior and rollback for all five methods.
- Catch/finally inventory:
  - Five Route Handler catch blocks: fail-closed HTTP 500 for list/create/update/delete/settings service or audit failures; all five are covered by actual HTTP audit-failure injection.
  - `readLimitedJson`: two catches (stream read failure and UTF-8/JSON parse failure) normalize to invalid JSON; one finally releases the reader lock; two `.catch()` cleanup calls suppress reader-cancel failures; byte buffers are zeroized. These are parser/cleanup outcomes, not DB rollback branches.
  - Global proxy: two catches normalize malformed Origin and Referer parsing to same-origin rejection. Actual HTTP tests cover valid hostile Origin, malformed Origin, malformed Referer and cross-site Fetch Metadata.
  - Calendar service transaction callbacks contain no local catch/finally; DB transaction rollback owns failure atomicity.
- Source-backed non-applicability:
  - No Calendar user route calls `enforceAuthRateLimit`; the central rate-limit policy does not assign these routes a bucket. No 429/Retry-After contract applies.
  - No route inspects Content-Type; `readLimitedJson` parses bounded request bytes without media-type dispatch. Do not invent a 415/media-type contract.
  - No route-specific Cache-Control policy is declared; the global proxy security headers still apply. Do not infer no-store for same-origin Calendar user responses.
  - No SMTP, deferred `after()`, external HTTP/object storage, session issuance, cookie mutation or device side effect exists in this boundary. DELETE has no request body.
- The proxy enforces same-origin for every mutating method before authentication, body parsing or database work; cross-origin returns 403/no-store and global nosniff/frame/referrer/permissions headers.

### 118.3 Complete HTTP test additions

- Expired and explicitly revoked session cookies are rejected by all five actual methods with 401 and no business-state mutation. Anonymous validation-order checks preserve source order: GET query, POST JSON, PATCH ID/body, DELETE ID and settings JSON validation occur before session lookup where the route source dictates.
- Cross-origin requests are rejected for all four mutation methods. Additional cases exercise malformed Origin, malformed Referer and `Sec-Fetch-Site: cross-site`; assertions include 403, stable body, no-store, global security headers, no Set-Cookie and unchanged festival/settings state.
- GET covers query year/page/pageSize/search constraints, ADMIN paginated/searchable PUBLIC-only results, USER PUBLIC + own PERSONAL results and foreign PERSONAL exclusion. Mutation cases cover ADMIN PUBLIC-only and USER PERSONAL/owner-only update/delete boundaries, with indistinguishable 404 responses for foreign/cross-scope targets.
- POST and PATCH cover malformed JSON, 16 KiB body ceiling, strict Zod fields, invalid date range, status/DTO and persisted state. DELETE covers malformed UUID, foreign/missing targets, stable success DTO and persisted deletion.
- Concurrent duplicate DELETE requests produce exactly one 200 state-changing winner and one 404 loser, with exactly one success audit event.
- Settings covers malformed/oversized/invalid JSON, full response DTO/ISO timestamp, first insert and conflict-upsert update while preserving the original settings row ID and replacing requested fields.
- Success audit evidence covers all five event types and operation keys, with persisted actor session ID and nullable device ID for USER and ADMIN. Existing five HTTP audit-failure injections remain and assert no SUCCESS audit row and the corresponding DB rollback.

### 118.4 Acceptance and CI boundary

- Implementation is limited to the existing Calendar user HTTP test suite and governance evidence. No production runtime, service, schema, migration, database policy or deployment behavior is changed.
- The exact implementation commit's default PR Shared CI must pass Typecheck, all four isolated HTTP suites, governance/unit tests, core PostgreSQL integration tests, Drizzle lifecycle/baseline/idempotency and DB policy, AuthAuditEvent ACL/trigger cleanup and Next.js production build.
- Do not increment full method acceptance from 34/39 until the exact PR Shared CI succeeds and logs prove the Calendar user suite passed with the extended scenarios. Preserve all 44 audit-failure branch proofs.
- On success, mark the five Calendar user methods FULLY_ACCEPTED and GOV-API-001 39/39, then close GOV-API-001. Only after that closeout may the existing 13 REVIEW_REQUIRED asset/logger-owner dispositions be activated serially. PR #72 remains Open / Draft / Unmerged.


### 118.5 CI correction — exact matrix evidence pointers

- Initial Run `52575190068` / Job `162677419078` stopped at the first traceability validator because the GOV-API-001 matrix row claimed the 44 CI-verified audit-failure branches without carrying the exact branch-evidence commit SHA and workflow Run in the same evidence cell.
- Corrected the matrix row to point to commit `adcee4373d845ae494f52f23e326245f6198b0b0` / Run `52542623584` for the 44 branch proofs, and commit `838b932285cd2f037b07584e0444e81393ff4dc6` / Run `52569431397` for the previously accepted 34 methods. No test or production code changed; the five Calendar user methods remain pending until a full exact PR Shared CI succeeds.


### 118.6 CI correction — evidence column is the validator input

- Run `52575599808` / Job `162678812117` confirmed the first correction was insufficient: the validator reads only the matrix's dedicated evidence column (column 8), not the adjacent test/check column. Exact SHA and `Run <id>` pointers are now present in the evidence cell itself. No implementation or test change and no acceptance count change.


### 118.7 Exact PR Shared CI closeout — Calendar user five-method package

- Implementation commit `76270d4ab473bc60468937a4265d9f9aee51c1b6`; final exact PR Shared CI HEAD `313880ad2e8bffad8798762d5cc6e649478821d5` / Run `52575971313` / Job `162680113811`: completed / success, 46/46 steps completed, zero failed.
- The isolated Calendar user HTTP suite passed 1/1. All four default isolated HTTP suites passed in the same run: Account Management, Calendar admin, Calendar user and Auth/OPAQUE. Governance/unit tests 279/279; core PostgreSQL integration tests 153/153; Typecheck, Drizzle lifecycle/baseline/idempotency, database policy, AuthAuditEvent ACL/cleanup and Next.js production build passed.
- The five Calendar user methods are now 5/5 FULLY_ACCEPTED. All five existing audit-failure injections were observed in PostgreSQL logs and all HTTP rollback assertions passed. The expanded method-level assertions cover expired/revoked sessions, all four CSRF mutations and malformed origin metadata, request validation order, bounded body and Zod/query schemas, PUBLIC/PERSONAL role and owner boundaries, admin search/pagination, settings upsert row identity, concurrent DELETE replay and audit actor metadata.
- Source-backed non-applicability is explicit: no auth rate limit or Retry-After; no Content-Type rejection; no route-specific cache contract; no SMTP/deferred/external side effects; no session issuance or cookie mutation.
- GOV-API-001 is now 39/39 FULLY_ACCEPTED and CLOSED; all 39 methods have default PR Shared CI execution evidence, 0 lack a suite. The 44 CI-verified audit-failure branches remain unchanged.
- The first two doc-gate attempts (Runs `52575190068`, `52575599808`) exposed a validator requirement that CI_VERIFIED claims must carry exact SHA/Run in the dedicated evidence column. This was corrected without test/runtime changes; final acceptance is Run `52575971313`.
- Stage 1 G4 remains IN_PROGRESS because 13 existing asset/logger-owner entries remain REVIEW_REQUIRED. Select the next package only after the closeout documentation commit itself passes PR Shared CI; do not activate any parallel work item. PR #72 remains Open / Draft / Unmerged.


### 118.8 Next work-item transition boundary

- GOV-API-001 is CLOSED at 39/39 FULLY_ACCEPTED. No new work item is activated in this closeout commit.
- The next serial selection must be made from the existing 13 `summary.reviewRequired` Manifest entries only. Their distinct apparent boundaries (Calendar shell files, shared Drizzle/schema/migration authority, shared logger runtime) must be checked against the approved future SSO/Calendar physical DB separation and platform package ownership before grouping; do not bundle unrelated ownership decisions or make implementation changes during selection.
- The exact PR Shared CI for this closeout commit must succeed before activating the next package. Stage 1 G4 remains IN_PROGRESS until all 13 entries have evidence-backed dispositions.


### 118.9 CI correction — retain GOV-API-001 as ACTIVE through its closeout gate

- Closeout Run `52577699323` / Job `162686154374` stopped at the traceability validator because `ACTIVE_WORK_ITEM: NONE` is invalid; the repository requires a valid GOV ID and non-empty title. The five Calendar user methods remain fully accepted at exact Run `52575971313`; only formal GOV-API-001 closure is pending.
- The active block now retains GOV-API-001 with the narrow title “39/39 HTTP method acceptance documentation closeout verification”. No next asset-disposition work item is activated until this closeout commit's exact PR Shared CI succeeds.


## 119. GOV-ARCH-004 — Stage 1 G4 13 项 asset/logger-owner disposition 工作包激活（2026-12-30）

- GOV-API-001 的 39/39 HTTP 方法已在精确验收 HEAD `313880ad2e8bffad8798762d5cc6e649478821d5` / PR Shared CI Run `52575971313` 完成 FULLY_ACCEPTED；44 个 audit-failure branches 由 commit `adcee4373d845ae494f52f23e326245f6198b0b0` / Run `52542623584` 验证。正式关闭提交 `2fb00c5c5fc0b2b2dcceedf3bcc8a02ca92d8367` 的 PR Shared CI Run `52578167401` completed / success，因此 GOV-API-001 CLOSED。
- 唯一下一 ACTIVE 工作项切换为既有 GOV-ARCH-004 的 Stage 1 G4 bounded sub-package：对 Manifest 13 项 REVIEW_REQUIRED asset/logger-owner 做完整证据与 disposition 审查。不是新增 GOV ID，也不创建并行事项。
- 范围按现有 Manifest 归为三类：shell/session composition 2 项；Drizzle config、combined migrations/snapshots/journal、跨域 client/schema/validators 10 项；server logger runtime ownership 1 项。13 项 source blob SHA 已逐项比较 audited HEAD `313880ad2e8bffad8798762d5cc6e649478821d5` 与当前 HEAD `2fb00c5c5fc0b2b2dcceedf3bcc8a02ca92d8367`，13/13 unchanged；本轮未变更 Manifest。
- 统一验收字段：精确 source blob、直接/传递消费者、runtime、当前 owner、目标 owner/路径或暂留位置、目标阶段、依赖、风险、明确 disposition、可验证关闭条件。仅做证据审查与文档更新；不创建 workspace、不移动源码、不改代码/schema/migrations、不拆数据库、不批准第六 package。
- 聚合依据：13 项共同属于同一 G4 asset ownership Manifest 的 REVIEW_REQUIRED 集合，且本轮无运行行为变更，统一按一套源证据/owner/runtime/target-stage/disposition 验收。若后续实施，shell、DB/schema/migration 与 logger 有独立生命周期和测试边界，届时按 Stage 5/6/7 等责任阶段分开实施，不在本次审查包内捆绑。
- 本工作包完成后，重新核对 Stage 1 G4 其余门禁；13 项 disposition 关闭不自动等于 Stage 1 G4 COMPLETE。


## 120. GOV-ARCH-004 — 13 项 G4 asset/logger-owner 源证据与消费者关系复核（2026-12-30）

- 复核基线：Manifest audited source HEAD `313880ad2e8bffad8798762d5cc6e649478821d5`；当前验证 HEAD `148bc9d4a873874ffafc2c3c0dc73c213fcc358f`。Git tree 完整且未截断；13/13 review asset blobs、52/52 直接 DB-client 消费者 blobs 均未变化；lib/app/components/scripts/tests 范围内 233/233 TS/JS 源 blob 与审计基线一致。13 个资产的精确当前 blob SHA 与复核结果写入既有 Manifest 的 `reviewAudit.assetDispositionReview`，不建立平行清单。
- **Shell 2 项：** `app/layout.tsx` 是唯一 root layout，覆盖 12 个 page entrypoints；当前 app tree 46 个文件，没有 nested layout/loading/error/not-found/template。Server Component 调用 `getCurrentUser()` 并将 AuthUser DTO 传给 client SiteHeader；DTO 字段为 id/email/nickname/hasAvatar/role。SiteHeader 同时承载 Calendar 导航与 SSO 账户/会话 UI。Logout API 在 session destroy 成功后返回 `{ success: true }`，但当前 client 忽略 HTTP status/body，对任何 resolved response 都 redirect；network rejection 无用户可见失败状态。Shell 两项继续 REVIEW_REQUIRED，下一 ACTIVE 子包冻结 browser-safe DTO/logout outcome 并补齐 HTTP/UI 验收，不移动源文件。
- **Drizzle maintenance 6 项：** root config 指向单一 `lib/db/schema/index.ts` 与 `drizzle/migrations`，使用 `MIGRATION_DATABASE_URL`；root scripts `db:init/db:reset/db:migrate/db:deploy/db:studio` 共用此 authority。Baseline 与两个 snapshots 均包含 24 tables / 10 enums；journal 为两个连续 migration entries。ACL migration 使用 `calendar_migrator` / `calendar_runtime`，并将 AuthAuditEvent runtime 权限限制为 SELECT/INSERT。保留单一 root maintenance authority；Stage 5 验证 Drizzle-first empty baseline/parity，Stage 6/7 在独立物理 DB 与 migrator 身份成立后拆分 histories。6 项继续 REVIEW_REQUIRED，不在 G4 修改 migration。
- **DB runtime/schema 4 项：** `lib/db/client.ts` 建立单一 pg Pool 与 Drizzle instance，加载聚合 schema 并导入 logger。当前有 26 个 lib + 26 个 app 直接 DB-client consumers；按当前路径分类，Calendar 8、SSO 44，且跨域 User/AuthAuditEvent 引用仍存在。schema barrel 聚合 Calendar 与 SSO 七个 table modules；10 enums 中 UserRole 为 shared、CustomFestivalScope 为 Calendar、其余 8 个为 SSO/auth。drizzle-zod validators 生成 24×3=72 schemas，唯一确认 importer 为 `tests/drizzle-zod-schema.test.ts`，未发现生产调用点；不得将 persistence validators 代替严格 HTTP DTO。4 项继续 REVIEW_REQUIRED，Stage 5/6/7 处理。
- **Logger 1 项：** Node stdout/stderr logger 的唯一直接 importer 为 `lib/db/client.ts`，有两个 logEvent call sites；无其他 logEvent references 出现在既有 228-file text scan 中。它不是 browser-safe runtime，默认 service name 为 `carve-time-calendar`。五 package target 当前没有已批准的 generic server-runtime owner；不得复制、移入 app/SDK/config 或隐式创建第六 package。保持 REVIEW_REQUIRED，需用户明确架构决定。
- 本轮只完成源证据、消费者关系和阶段分流核验；13/13 Manifest entries 仍 REVIEW_REQUIRED，workspace/source migration hard gate 仍生效。GOV-ARCH-004 的 13 项证据复核子包关闭；唯一下一 ACTIVE 子包切换为 shell/session browser contract 与 logout/UI acceptance。10 个 DB/migration assets 留在 Stage 5/6/7 队列；logger 保留 USER_ARCHITECTURE_DECISION_REQUIRED。Stage 1 G4 不因本次证据复核自动完成。


## GOV-ARCH-004 — shell/session browser-safe contract and logout UI acceptance

- The root Server Component resolves identity with server-only getCurrentUser(), then validates the allowlisted AuthUser shape using a strict Zod schema before passing a plain DTO to client components. Browser DTO fields are exactly id, email, nickname, hasAvatar and role; session IDs, credential versions, device references, cookie values, token hashes and database/server objects are rejected.
- Calendar navigation remains in SiteHeader; SSO account/session presentation is isolated in AccountMenu. This is a component boundary only; no workspace/package or source ownership move is authorized in Stage 1 G4. Client components import AuthUser as a type and do not import session, database or security runtime modules.
- Logout success requires HTTP success plus exact JSON { success: true }. Non-2xx or malformed responses are http-failure; fetch rejection is network-failure and is an ambiguous outcome. Only success redirects to /login. HTTP and network failures retain the current page with distinct safe feedback; pending state blocks duplicate submissions.
- The server logout route returns { success: false, code: LOGOUT_UNAVAILABLE } with HTTP 500 if session revocation or transactional LOGOUT audit fails. Cookie deletion occurs only after revocation resolves; audit failure therefore retains the cookie and rolls back session/artifact state. A previously revoked session is idempotently successful.
- Menu contract: native details/summary keyboard operation; Escape closes and restores focus; outside pointer and pathname changes close the menu; unavailable avatar image falls back to a user icon; pending logout is disabled; errors use an accessible alert region.
- Verification: strict DTO and client state-machine unit tests are in the default unit script; the isolated Next.js HTTP suite proves logout success, revoked-session replay, audit-failure stable response, no cookie deletion, unchanged session and absent success audit. Static source-contract assertions protect client/server import separation and menu behavior. Browser DOM automation is not in the current dependency set and is recorded as a limitation rather than claimed.


### 119. GOV-ARCH-004 — Shell/session browser-safe contract and logout UI acceptance

#### 119.1 Boundary and ownership disposition

- Scope: `app/layout.tsx`, `components/site-header.tsx`, `components/account-menu.tsx`, `lib/schemas/auth.ts`, `lib/logout-client.ts`, `app/api/auth/logout/route.ts`, and the default unit/isolated HTTP tests.
- Calendar owns the root document/layout, metadata, global styles, route shell and Calendar navigation. The root Server Component obtains identity through the existing server-only session service and validates the strict `AuthUser` DTO before passing it to browser components.
- The browser DTO is exactly `id`, `email`, `nickname`, `hasAvatar`, `role`; strict parsing rejects session IDs, credential versions, device references, token hashes, cookie values and other server-only state.
- `SiteHeader` owns Calendar navigation; SSO account/profile/logout presentation is isolated in SSO-owned `AccountMenu`. Browser components import `AuthUser` as a type only and do not import session, database or security runtime modules.
- The two existing Manifest entries `app/layout.tsx` and `components/site-header.tsx` move from `REVIEW_REQUIRED` to `PROPOSED` with explicit Calendar ownership and future target paths. This accepts the G4 boundary, not physical package separation. The files remain in the root tree; approved SSO browser contracts/SDK and actual package separation remain Stage 6/7 work.

#### 119.2 Logout outcome and server contract

- Client success requires both `response.ok` and the exact JSON object `{ success: true }`. Non-2xx, invalid JSON or an unexpected/extended body produce `http-failure`; fetch rejection produces `network-failure`, an ambiguous outcome. Only confirmed success redirects to `/login`.
- Pending state prevents duplicate submissions. HTTP and network failures retain the current page and display distinct safe, accessible feedback.
- The server route returns success only after `destroyAuthSession` resolves. If revocation or transactional LOGOUT audit persistence fails, it returns HTTP 500 with `{ success: false, code: "LOGOUT_UNAVAILABLE" }`; cookie deletion is not reached. Previously revoked-session replay remains idempotently successful.

#### 119.3 Account menu behavior and test limits

- Native `details/summary` provides keyboard-operable menu disclosure. Escape closes and restores focus; outside pointer and pathname changes close the menu. Avatar load failure falls back to a neutral user icon. Pending logout is disabled and failures use an accessible `role="alert"` region.
- `tests/logout-client.test.ts` contributes five default unit tests for strict DTO allowlisting, exact logout success, HTTP/body failures, ambiguous network failure and browser/server component boundaries.
- The default isolated Auth/OPAQUE Next.js HTTP suite proves logout success and cookie expiry, audit metadata, revoked-session replay, and injected LOGOUT audit failure with stable HTTP 500 body, no Set-Cookie, unchanged session and no SUCCESS audit.
- Browser DOM automation is not present in the dependency set. The package does not claim browser E2E evidence; menu behavior is covered by source-contract tests and remains a limitation for later E2E acceptance.

#### 119.4 Exact PR Shared CI evidence

- Implementation HEAD `db9ee3a3e44ba27f882175f37d6880f71b1b7369` initially failed only the monorepo asset ownership gate because three new tracked paths were not registered. The same work package corrected the canonical Manifest (tracked blobs 481 → 484; SSO owner count 127 → 130) without changing runtime behavior.
- Corrected HEAD `73b18c653f45af3ae4da16c8a74fb5969b06cc7d` PR Shared CI Run `52677724430` / Job `163024028091`: completed / success; all 46 primary CI steps succeeded.
- The default suite passed 284/284 governance/unit tests and 153/153 core PostgreSQL integration tests. All four isolated HTTP suites passed: Account Management, Auth/OPAQUE, Calendar admin and Calendar user. Typecheck, Drizzle lifecycle/empty baseline/idempotency, AuthAuditEvent ACL and cleanup, static DB policy, zero physical foreign keys, zero user-defined triggers and Next.js production build all passed.
- The isolated Auth/OPAQUE HTTP suite includes the actual logout success, replay and injected audit-failure assertions. PR Agent Review was skipped because PR #72 remains Draft; it is not represented as an executed gate.

#### 119.5 Closeout boundary and next selection

- The shell/session browser-safe boundary and logout UI acceptance sub-package is CI_VERIFIED. The two shell Manifest entries are resolved to PROPOSED with physical package moves explicitly deferred; 11 Manifest entries remain REVIEW_REQUIRED (10 DB/runtime/schema/migration assets and one logger asset).
- This package does not create a workspace, move source, split databases, alter schemas/migrations, approve a sixth package or implement Stage 2–10 work.
- Keep GOV-ARCH-004 as the sole active governance work item only for this closeout documentation commit's exact PR Shared CI. After it passes, select the largest independently reviewable remaining DB/runtime/schema/migration boundary. Keep the logger separately USER_ARCHITECTURE_DECISION_REQUIRED until the user decides its platform runtime ownership. Stage 1 G4 remains IN_PROGRESS.


### 120. GOV-ARCH-004 — Ten-asset Drizzle/database/runtime/schema/migration authority disposition

#### 120.1 Exact source and consumer parity

- Review HEAD: `c131e3bedd52945c31fadf5fe34a5bfb2b05271b`; comparison HEAD: `148bc9d4a873874ffafc2c3c0dc73c213fcc358f`. Complete Git trees confirm all 10 DB/migration asset blobs match the recorded evidence-review SHA and all 52 direct `lib/db/client.ts` consumer blobs are unchanged (26 under `lib/`, 26 under `app/`; path classification 8 Calendar / 44 SSO). The exact ten asset paths and blob SHAs are in Manifest `reviewAudit.assetDispositionReview.dbRuntimeSchemaMigration.evidence.currentSourceBlobShas`; consumer paths remain in `reviewAudit.directImportScan.dbClientImporters`.
- This is direct-import/source parity evidence, not a complete transitive transaction/call graph or final domain ownership proof. No inference is made that every path-classified SSO consumer owns an SSO table.

#### 120.2 Migration and maintenance authority — six assets

- `drizzle.config.ts` is the only Drizzle Kit config. It points to `lib/db/schema/index.ts` and `drizzle/migrations`, uses `MIGRATION_DATABASE_URL`, and has an intentionally unreachable fallback rather than silently connecting to a developer or production database.
- Root commands `db:init`, `db:reset`, `db:migrate`, `db:deploy`, `db:studio` remain the only maintenance entrypoints. `db:init/reset/deploy/studio` enforce target guards; `db:migrate` generates migration files and does not create another authority.
- The SQL stream consists of `0000_kind_madrox.sql` (combined Calendar + SSO/auth baseline) and `0001_audit_ledger_runtime_acl.sql`. The paired Drizzle Kit v7 PostgreSQL snapshots each contain the same 24 tables and 10 enums. The v7 journal has exactly two ordered entries, idx 0 and idx 1, paired with those SQL files.
- The ACL migration requires `current_user = calendar_migrator`, grants the current combined schema to `calendar_runtime`, then restricts `AuthAuditEvent` runtime privileges to SELECT/INSERT. This is a transitional single-database ACL, not the final per-app least-privilege model.
- Disposition for all six files: PROPOSED temporary root maintenance authority through Stage 5. Keep SQL, snapshots and journal together and unchanged during Stage 1 G4. Stage 6/7 may create independent SSO/Calendar migration histories and migrator/runtime roles only after physical database ownership is established.

#### 120.3 Runtime and schema authority — four assets

- `lib/db/client.ts` creates one node-postgres Pool and one typed Drizzle instance using `DATABASE_URL`, pool max 3–5, and the aggregate schema barrel. It rejects runtime URL/pool changes and reuses a process-global singleton. It imports the Node logger for pool lifecycle events.
- `lib/db/schema/index.ts` is the single schema entry point and aggregates seven modules: Calendar, auth-core, auth-keys, auth-security, auth-recovery, OPAQUE login state and password reset. Together they declare 24 tables across Calendar and SSO/auth domains.
- `lib/db/schema/enums.ts` exports 10 PostgreSQL enums: shared `UserRole`; Calendar `CustomFestivalScope`; and eight SSO/auth enums (`AuthScheme`, `AuthDeviceStatus`, `AuthChallengeStatus`, `OpaqueAccountRecoveryStatus`, `SecureChannelStatus`, `AuthKeyPurpose`, `AuthKeyStatus`, `AuthKeyRotationStatus`). SQL enum identity must be preserved while Stage 5/6/7 ownership is implemented.
- The generated Drizzle-zod module exposes 72 persistence schemas (24 × select/insert/update). The only confirmed importer is `tests/drizzle-zod-schema.test.ts`; no production call site was found. These persistence-row validators must not replace strict HTTP DTOs or public SSO contracts.
- The accepted empty-baseline catalog contract is 24 tables, 225 columns, 41 enum labels, 88 indexes, 47 constraints and zero triggers. CI's baseline verifier requires an explicit disposable `*_test` database, separate runtime/migration URLs targeting that same test database, PostgreSQL 16, empty starting catalog, repeat-migration no-op and no legacy Prisma migration ledger.
- Disposition for all four files: PROPOSED temporary root mixed runtime/schema authority. Stage 5 verifies Drizzle ORM authority and empty-baseline/schema parity; Stage 6/7 split per-app clients, tables, enums and persistence validators after the separate physical databases exist.

#### 120.4 Dependencies, risks and non-goals

- The 10 files form one bounded authority boundary: a single Drizzle config/journal/SQL/snapshot stream and the one runtime/schema barrel it consumes. Splitting this evidence review into per-file or per-table work packages would break the migration/schema pairing and duplicate the same consumer proof.
- The 52 direct consumers are unchanged, but the existing mixed client still exposes both domains and uses one database credential. Do not move the unchanged client into either future app or create a generic shared database package. Stage 5 must verify the Drizzle-first baseline and data model; Stage 6/7 must assign app-owned schemas/clients and independent physical databases/ACLs.
- The current root DB client imports `lib/observability/logger.ts`; logger ownership remains a separate unresolved decision. This dependency does not authorize logger duplication, a sixth package or moving it into `packages/config`.
- This package changes only the canonical Manifest and governance records. No SQL, schema, migration, database, runtime, test behavior, workspace or source path is changed.

#### 120.5 Exact CI boundary and next item

- The preceding shell/session closeout HEAD `c131e3bedd52945c31fadf5fe34a5bfb2b05271b` / PR Shared CI Run `52681471526` / Job `163036320170` passed 46/46 primary steps and verified the current four HTTP suites, 284 unit tests, 153 PostgreSQL integration tests, Drizzle lifecycle/baseline/idempotency, ACL/cleanup, database policy and build. The current DB source assets and consumers were unchanged at that HEAD.
- All ten DB/migration entries move from REVIEW_REQUIRED to PROPOSED temporary-root dispositions. Together with the two shell entries, 12/13 Manifest entries now have explicit evidence-backed dispositions. Only `lib/observability/logger.ts` remains REVIEW_REQUIRED and requires a user architecture decision.
- Keep GOV-ARCH-004 as the sole ACTIVE work item only for this DB-authority disposition closeout commit's exact PR Shared CI. After it passes, the sole remaining open G4 asset is logger ownership; ask the user to decide its target runtime owner rather than inventing a sixth package. Stage 1 G4 remains IN_PROGRESS.


### 121. GOV-ARCH-004 — Ten-asset Drizzle authority exact PR Shared CI closeout

- Disposition commit `60f81ecf43711f753a911d42229b19ef013d5ed7`; exact PR Shared CI Run `52682769233` / Job `163040596126`: completed / success, 46/46 primary steps succeeded.
- The run passed 284/284 governance/unit tests, 153/153 core PostgreSQL integration tests and all four default isolated HTTP suites. Typecheck, Drizzle lifecycle, empty baseline, deploy idempotency, AuthAuditEvent ACL/cleanup, static database policy and Next.js production build passed. Temporary test-only audit triggers were removed; the PostgreSQL catalog remains at zero physical foreign keys and zero user-defined triggers.
- All ten Drizzle/database/runtime/schema/migration assets now have `PROPOSED` temporary-root dispositions, verified by the exact CI run. The current combined root authority remains intact through Stage 5; physical SSO/Calendar database separation, per-app clients/schema/enums/validators, migration histories and ACLs remain Stage 6/7 work.
- Together with the two shell assets, 12/13 Manifest review entries now have evidence-backed dispositions. The sole remaining `REVIEW_REQUIRED` entry is `lib/observability/logger.ts`.
- The logger is a Node stdout/stderr runtime, imported directly only by `lib/db/client.ts`, with two `logEvent` call sites. There is no approved generic server-runtime owner and no sixth package is approved. Do not duplicate it, move it into `packages/config` or `packages/sso-sdk`, or assign it to either app without an explicit architecture decision.
- GOV-ARCH-004 remains the sole ACTIVE work item, now blocked on the user architecture decision for logger ownership. No other package is activated. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged.


## Logger temporary-root ownership decision (2026-12-30)

- **Decision:** User approved retaining the existing `lib/observability/logger.ts` at its current root path as an explicitly registered temporary root-runtime exception during Stage 1 G4.
- **Evidence:** The logger is Node-only and writes structured records to process stdout/stderr. The repository-wide 228-source text scan identifies `lib/db/client.ts` as its sole direct importer and two pool lifecycle/error call sites; no other `logEvent` references were found in that scan. The scan is direct text evidence, not a transitive AST/runtime graph proof.
- **Constraints:** Keep one implementation; do not duplicate it, create a sixth package, or move it into `apps/sso`, `apps/calendar`, `packages/sso-sdk`, or `packages/config`. Do not change logger code or runtime behavior as part of this disposition. This does not approve a permanent shared server-runtime package.
- **Reassessment:** Revisit the canonical logger owner/path before Stage 6/7 separate SSO and Calendar physical databases and app-owned DB clients. The temporary root exception does not authorize new root business/runtime assets.
- **G4 effect:** All 13 existing Manifest review entries now have explicit dispositions. This closes the logger ownership decision blocker only; it does not close Stage 1 G4 or authorize workspace creation/source movement. The next G4 work package must be selected serially after this documentation commit's exact PR Shared CI succeeds.


## 2026-12-30 — GOV-ARCH-004 persistence execution-boundary closure package activated

### Current evidence and gaps

- The canonical schema declaration inventory contains 24 PostgreSQL tables and 225 columns. The existing field-crosswalk parity audit matches 24/24 tables and 225/225 column names, but this is manifest coverage parity, not complete runtime CRUD proof. The earlier positive property-reference scan observed 154/225 columns; the remaining 71 are scan gaps, not unused-column findings.
- Existing source evidence covers 23 transaction-owning library modules and 50 literal transaction callback bodies. The graph remains incomplete for indirect/computed provider/helper edges, dynamic calls and operational scripts. Raw/tagged SQL and whole-row/returning projections have only bounded coverage; caller-consumed fields and test before/after assertions still need to be joined.
- The operational script ownership crosswalk covers a bounded 15 setup/maintenance scripts and remains partial. These paths must be included because they may read/write the same current database and schema authority.
- A concrete cold-provider boundary is confirmed: POST /api/account/opaque-recovery-codes opens the PostgreSQL replacement transaction, then its authorization callback may call getKeyProvider() through consumeOpaqueLoginState / withOpaqueServer. In a fresh process with an empty module cache, FileKeyProvider.create performs realpath/lstat/open/read/close while the transaction is open. Existing recovery-code tests do not assert cold-process filesystem ordering.

### Work package scope and acceptance

- Complete one coherent persistence-boundary crosswalk for all 24 tables / 225 columns, all production Drizzle/raw SQL statements and projections, every production persistence caller, 23 transaction-owning modules / 50 literal callbacks plus indirect helper/provider edges, all 15 operational/setup scripts, and the named database tests. Join the already accepted 39/39 HTTP methods to their service/table before-after outcomes; do not reopen accepted HTTP methods absent a newly evidenced gap.
- Every column must receive a supported lifecycle classification: read/write/filter/lock/returning/default/generated/reference/intentional write-only/fixture-only/pending. Negative property-reference evidence alone cannot establish unused status. Record source blob SHA and named test evidence for each conclusion.
- Resolve the cold-provider boundary explicitly. If filesystem I/O is disallowed inside a PostgreSQL transaction, initialize the provider before opening the transaction and add a cold-process actual-HTTP test proving ordering while preserving fresh-proof single-use, credential-version checks, atomic code replacement, rollback and audit outcomes. Do not weaken proof consumption or move it outside the atomic transaction.
- All indirect/computed helper and provider edges must either be traced to concrete implementations/callers or remain explicit bounded exceptions with risk, owner, target stage and closure conditions. No claim of whole-program proof from lexical scans alone.
- Exact PR Shared CI must pass. No local DB/test execution is assumed. No physical FK or persistent test trigger may be introduced.

### Aggregation and exclusions

This is the maximum coherent G4 persistence-boundary package: schema/column lifecycle, SQL/projection access, transaction/helper execution and maintenance-script access share the same current PostgreSQL executor, table ownership and transaction/test boundary. No split is proposed. Excluded are physical DB split, per-app clients, workspace/package creation, source movement, independent migration histories/ACLs, Stage 5 ORM-authority redesign and Stage 6/7 implementation. Existing migration authority remains unchanged.

### Prior package closeout

The logger temporary-root decision documentation commit 009a6865064635db18d5e422d61a3ffb0ad365c7 passed Push CI Run 52695071530 and exact PR Shared CI Run 52695077460. PR Agent Review Run 52695077471 was skipped. All 13 Manifest asset entries have explicit dispositions; the logger's temporary root-runtime exception is user-approved and its permanent owner remains deferred until Stage 6/7.


### 122. GOV-ARCH-004 — Persistence execution-boundary source reconciliation and cold-provider disposition

#### 122.1 Current evidence baseline

- Source baseline: `569fff728e83f6477df3aebedb24838c4cab15fa`; the canonical Manifest's stale source references were reconciled to the current source tree. Ten stale references were reviewed and seven newly added source files were inspected.
- The repository query-pattern inventory now covers 212 files: 73 `lib`, 31 Route Handler, 45 `scripts`, and 63 `tests`. New integration tests contain test-only DB setup/readbacks; they are not production persistence owners. The two changed Route Handlers add input/failure behavior only and introduce no new SQL statement.
- Schema coverage is 24/24 tables and 225/225 columns in the existing table-specific crosswalks. The positive property scan remains 154/225; the 71 unobserved fields are not unused. Explicit PENDING lifecycle entries remain recorded for SecureChannel, RecoveryChallenge issuance, key rotation execution, credential scheme/migration metadata and device last-seen semantics.
- Existing raw/tagged SQL and whole-row maps remain the source of truth for query evidence: 25 bounded SQL/projection source files, five production whole-row read/return sites, and the reset-password Route Handler's tagged clock predicate. This is not a SQL parser or whole-program AST proof; computed/dynamic call paths remain explicit bounded exceptions.
- Transaction map: 23 owning modules and 50 literal callback bodies. The indirect production provider edge is now traced and corrected below.

#### 122.2 Local transaction-boundary decision — OPAQUE recovery-code endpoint

- **Local disposition:** For `POST /api/account/opaque-recovery-codes`, protected key-file filesystem initialization must complete before the PostgreSQL recovery-code replacement transaction opens. This decision is scoped to the confirmed route and is not a new platform-wide transaction policy.
- The route now awaits `getKeyProvider()` after credential validation and before `replaceOpaqueRecoveryCodeSet(...)`. The callback's `consumeOpaqueLoginState(tx, ...)` and `withOpaqueServer(...)` reuse the initialized process-local provider. A failed preinitialization aborts before the replacement transaction.
- The fresh-proof claim, credential-version revalidation, code revocation/insertion and success audit remain in the same PostgreSQL transaction. Invalid proof remains single-use; audit failure still rolls back proof consumption and code mutations. No proof consumption was moved outside the transaction.
- The HTTP integration suite now persists a fresh proof in one process, stops that process, launches a new Next.js process with a cold provider cache, and submits the recovery-code request as the new process's first provider-dependent operation.
- The same suite retains replay rejection, atomic rotation and injected audit-failure rollback assertions. CI enables `OPAQUE_HTTP_TEST_ENABLED=true`; the integration runner executes this suite in isolation after core rollback tests and before audit-trigger cleanup.

#### 122.3 Script and HTTP acceptance reconciliation

- The 15-script operational/setup crosswalk has current source blob references. The current integration runner executes core integration tests, then the isolated OPAQUE HTTP suite, then test-trigger cleanup. It does not use a persistent trigger.
- Shared CI currently includes the isolated OPAQUE HTTP suite. The prior statement that it was only opt-in/manual is superseded by the current workflow's explicit environment setting.
- The two changed Route Handlers were re-reviewed: empty ChinaFestival PATCH bodies return 422; logout audit/revocation failure returns 500 without clearing the cookie or claiming success, and the HTTP test verifies the session remains unrevoked.
- GOV-API-001 remains closed at 31 route files / 39 unique HTTP methods, 39/39 FULLY_ACCEPTED and 44 audit-failure branches CI_VERIFIED.

#### 122.4 Explicitly deferred lifecycle and source-analysis boundaries

- Stage 6 / SSO: SecureChannel production creation/key/counter/expiry lifecycle; RecoveryChallenge issuance; AuthKeyRotation execution/terminal reconciliation; UserCredential scheme transition and migratedAt; AuthDevice.lastSeenAt.
- Stage 7 / Calendar: whether AnnualHolidaySchedule.importedById should be exposed in admin history; font-sync atomic output behavior.
- Stage 9 / audit governance: production AuthAuditEvent query, admin UI, retention and export consumers. Runtime SELECT privilege does not prove a production reader.
- Stage 10 / platform operations: sequential role-provisioning partial-application risk; legacy Docker Compose deployment and backup/restore topology.
- The repository scan is lexical/source-pattern evidence. Dynamic SQL, computed helper dispatch and reflective call edges remain bounded exceptions with the owners and closure conditions recorded in the Manifest. No column is classified unused from a negative scan.

#### 122.5 Acceptance and current status

- The complete persistence-boundary evidence and route-scoped cold-provider correction are consolidated in one GOV-ARCH-004 work package; no split was proposed.
- Exact implementation commit `929ebdd93af96929ee118f3af65400e76e48c950`; Push CI Run `52713264950` success; exact PR Shared CI Run `52713270643` / Job `163140496868` completed success with 44/44 steps. The cold-process OPAQUE HTTP suite, core PostgreSQL integration tests, Typecheck, Drizzle lifecycle/baseline/idempotency, AuthAuditEvent ACL/cleanup, static database policy and Next.js production build all passed.
- The bounded acceptance is closed without overstating whole-program completeness: 71 scan-unobserved columns are not unused; indirect/dynamic SQL/helper edges and explicitly deferred Stage 6/7/9/10 lifecycles remain documented exceptions with owners and closure conditions. No physical FK, schema/migration change or persistent test trigger was introduced.
- No local database or local test was executed. PR #72 remains Open / Draft / Unmerged.


### 123. GOV-ARCH-005 — Stage 1 G4 Batch 0 workspace skeleton and toolchain activation

#### 123.1 Selection and prerequisite closeout

- GOV-ARCH-004 closed only after exact commit `929ebdd93af96929ee118f3af65400e76e48c950` passed Push CI Run `52713264950` and PR Shared CI Run `52713270643` / Job `163140496868` (44/44 steps success). GOV-API-001 remains closed at 39/39 fully accepted methods and 44 CI-verified audit-failure branches.
- The canonical asset Manifest has 13/13 evidence-backed dispositions and `reviewRequiredCount=0`; the Node logger remains a user-approved temporary root-runtime exception, not a permanent package or sixth package. Existing G3 package/import/browser/server/change-impact gates are active and passed on the preceding source commits.
- This activation is the next Stage 1 G4 package defined by Batch 0 in §§1–6. It does not close G4 and does not admit Stage 2–10.

#### 123.2 Complete package boundary

- Create `pnpm-workspace.yaml` for only `apps/*` and `packages/*`; convert the root package to a private workspace orchestrator while retaining root governance/quality commands and lockfile integrity.
- Create exactly five target manifests: `apps/sso`, `apps/calendar`, `packages/sso-contracts`, `packages/sso-sdk`, and `packages/config`. No sixth package or UI/runtime shared package.
- Establish only the minimum pure contracts and development-config boundaries required for a valid workspace graph. Contracts must not import Next.js, React, Drizzle, database drivers or Node-only runtime; config must not contain application runtime. Do not prematurely extract business schemas or implementations beyond the documented minimum.
- Use `workspace:` for every internal dependency. Keep exports explicit; prohibit wildcard exports, app-to-app dependencies, cycles, alias/relative bypasses and browser/server transitive leaks.
- Adapt the existing root scripts, lockfile and existing G3/Shared CI only as required for workspace install and fail-closed package selection. Do not add a parallel workflow or weaken any required gate.
- Update the canonical asset Manifest for every new tracked path and maintain one owner/runtime per path. Preserve all current business source paths and the combined Drizzle authority unchanged in Batch 0.

#### 123.3 Acceptance and exclusions

- Workspace graph contains exactly the five approved packages; all package manifests and internal workspace references resolve from a clean locked install.
- Existing root-only compatibility is retained for all business source and runtime entrypoints; no route/page/service/database source is moved or behavior changed.
- G3 positive/negative fixtures verify dependency direction, package graph, explicit exports, browser/server transitive boundaries, changed-path impact and required-job coverage fail closed.
- Root orchestration selects and executes all required package quality gates; missing/unknown package targets fail closed. Typecheck, existing unit/PostgreSQL/HTTP suites and production build pass on the exact commit.
- Canonical Manifest path/owner/runtime parity is exact; all five package paths and workspace files are registered. Exact Push CI and PR Shared CI both succeed; PR #72 remains Open / Draft / Unmerged.
- Explicit exclusions: business source movement; app runtime migration; independent SSO/Calendar databases, credentials, migrations or ACLs; Drizzle/Prisma authority redesign; Stage 2–10 implementation; additional packages; local database creation or local test execution.

#### 123.4 Aggregation rationale and split decision

- Workspace declaration, five package manifests, minimum contracts/config boundaries, root package scripts/lockfile, G3 policy fixtures and CI required-job coverage share one package-graph/install/build/validation acceptance boundary. They must be validated together at one exact SHA; splitting by manifest or config file would create incomplete intermediate graphs.
- No split is proposed. Later Batch 1–5 work follows the distinct contracts extraction, SSO/Calendar ownership migration and SDK boundary dependencies already documented in §§3–6.



### 123.5 Traceability validator failure and correction

- The first documentation activation commit `7f5a9eed0bcc710863cfed26521c716d2595fffa` failed only the traceability matrix gate in PR Shared CI Run `52717278565` / Job `163153966349`. The validator required a literal `Run <digits>` evidence token (Markdown code ticks interrupted the token), an explicit lifecycle state for GOV-ARCH-005, and planned-path markers for package paths not yet present. It also interpreted a slash-separated command description as a repository path.
- The follow-up documentation correction preserves the checker and the truthful implementation state: CI evidence tokens are plain text; GOV-ARCH-005 declares PENDING + ACTIVE; future package paths are explicitly marked 待创建; command orchestration is no longer expressed as a path. No workspace source or package is created as a workaround.
- The failed run does not close GOV-ARCH-005 and does not authorize Batch 0 implementation. The corrected exact SHA must pass both Push CI and PR Shared CI first.


### 123.6 Batch 0 workspace skeleton implementation package (exact CI verified)

- Added `pnpm-workspace.yaml` with only `apps/*` and `packages/*`; the existing G3 scanner now rejects any declaration other than those two patterns and validates the resolved workspace path set against the exact approved five: `apps/sso`, `apps/calendar`, `packages/sso-contracts`, `packages/sso-sdk`, and `packages/config`.
- Added the five private workspace manifests. The two app manifests and SDK manifest are skeleton-only. The contracts package exports only compile-time branded `SubjectId` and `TenantId` types; the config package exposes the shared TypeScript baseline through an explicit `./typescript` export. No app-to-app or cross-package dependency is introduced in Batch 0.
- Kept the root `tsconfig.base.json` as the sole canonical strict compiler baseline because the repository TypeScript policy requires it to remain authoritative. `packages/config/tsconfig.base.json` is an explicit shared-package forwarder extending `../../tsconfig.base.json`; future app configs can inherit the shared entry without duplicating compiler settings.
- Added empty importer entries for all five workspace packages to the existing pnpm v9 lockfile; root dependencies and all root scripts/quality gates remain unchanged. No external dependency was added.
- Extended the existing G3 pure policy with exact-five workspace-set validation and positive/negative tests, retaining the 100% line/branch/function coverage requirement. The existing Shared CI gate invokes this validation; no parallel workflow or job was created.
- Updated the canonical ownership Manifest for all eight new tracked paths; source/summary counts are 492 tracked blobs, with owner counts recomputed from the complete entry set and zero REVIEW_REQUIRED entries. No existing business source path was moved or duplicated.
- First exact PR Shared CI Run 52721034275 failed at the G3 scanner with `ReferenceError: Cannot access 'errors' before initialization`: the exact-five declaration check had been placed before package-graph error-array initialization. The correction moves all workspace declaration/path validation after `errors` is created and makes an existing-but-empty workspace manifest fail closed; it does not change or weaken the package policy. The initial implementation Push CI Run 52721027440 succeeded only in its branch/PR deduplication job and skipped Shared CI. The correction commit must pass exact PR Shared CI and Push CI before Batch 0 closes. No local database or local tests were run. PR #72 remains Open / Draft / Unmerged.


### 123.7 First exact-CI failure and scanner initialization correction

- Exact implementation commit `3ba60f792629289477ccc33f944e8ff1b81485f7` had Push workflow Run `52721027440` complete successfully in the PR-deduplication job (the duplicate Shared CI job was skipped); exact PR Shared CI Run `52721034275` failed in the existing G3 scanner before package validation.
- Root cause: the newly added workspace declaration check attempted to append to `errors` before `const errors = validatePackageGraph(...)` initialized the binding. No lockfile, manifest, package graph, typecheck, test, or application build failure was observed because the scanner stopped first.
- Correction: move workspace pattern/path validation below package-manifest collection and error-array initialization. Track whether `pnpm-workspace.yaml` exists independently of the number of parsed patterns, so a present-but-empty declaration is rejected rather than silently treated as legacy root-only mode.
- This is a narrow initialization-order correction within GOV-ARCH-005; no checker relaxation, package addition, source move, or separate work item is authorized. The corrected exact SHA must pass the full existing PR Shared CI before Batch 0 closes.


### 123.8 TypeScript baseline ownership correction

- Exact PR Shared CI Run `52721385866` passed workspace install, document/governance gates, the exact-five G3 package/import/browser/server/change-impact scan and the G3 policy's 100% coverage test. It then failed at Typecheck because the repository's existing TypeScript policy requires `packages/config/tsconfig.base.json` to extend the root `tsconfig.base.json` baseline.
- The original Batch 0 change had inverted that authority by moving the canonical options into the config package and making the root file forward to it. This conflicts with the established repository-wide baseline policy and is not accepted.
- Correction restores the original root `tsconfig.base.json` byte-for-byte as the canonical strict baseline. The config package's `tsconfig.base.json` becomes a minimal forwarder extending `../../tsconfig.base.json`, and its explicit `./typescript` export remains unchanged. This preserves a single authority and gives future workspace packages a shared importable config boundary.
- No business source, package graph, workspace dependency, lockfile, database or runtime behavior changes. The exact corrected commit must rerun full Shared CI; GOV-ARCH-005 remains ACTIVE until both exact Push and PR CI evidence is complete.


## 124. GOV-ARCH-008 — Batch 1 cross-application pure contracts extraction

### 124.1 Source evidence baseline and candidate classification

- Source audit baseline: exact Batch 0 CI-verified HEAD `52b797d7350886fd0250a5128d63d40f281943f6`. The existing `lib/security/auth-audit-metadata.ts` imports only Zod and contains a closed allowlist of SSO and Calendar audit-event metadata schemas, `AuthAuditEventType`, `DeviceRevocationReason`, the deterministic `buildAuthAuditMetadata` validator, and the local device-reason normalizer.
- Confirmed consumers span both domains: SSO login, registration, OPAQUE recovery/registration, password change/reset, device enrollment/revocation, account/profile/device audit modules; Calendar `calendar-audit.ts` uses the same event-type contract and builder for Calendar settings, custom festivals, China festivals, holiday schedules and rule-set events. Existing `tests/auth-audit-metadata.test.ts` asserts both SSO and Calendar event payloads, unknown-key rejection, invalid enum/UUID/counter rejection and reason normalization.
- The audit metadata schema map is a pure Zod contract: no Next.js, React, Drizzle, database driver, Node built-in, filesystem, environment, secret or persistence imports. It is therefore the confirmed cross-application contract candidate for `packages/sso-contracts`.
- `lib/schemas/auth.ts` is not wholesale-shared: its register/login/profile/password schemas are SSO-local, while `AuthUser` currently includes the `USER | ADMIN` role consumed by Calendar navigation. That role is application-scoped under the approved RBAC model; extracting the entire `AuthUser` shape into SSO's universal contracts would blur platform identity and app-role ownership. Keep it at the current boundary pending a separately approved role/subject-view contract.
- `lib/schemas/calendar.ts`, `china-festival.ts`, `holiday-import.ts`, `admin-api.ts` and Calendar DTOs are Calendar-domain contracts, not platform-wide SSO contracts. `lib/session.ts`, OPAQUE identifiers/protocol services, database schemas, queries, audit persistence wrappers and transaction helpers are runtime/implementation, not pure shared contracts.

### 124.2 Approved extraction and compatibility boundary

- Move only the pure audit metadata Zod schema map, `AuthAuditEventType`, `DeviceRevocationReason` and deterministic metadata validation helper into `packages/sso-contracts/src/audit-metadata.ts`; export them through explicit package root and `./audit-metadata` subpaths.
- Keep `normalizeDeviceRevocationReason` in the SSO-local `lib/security/auth-audit-metadata.ts`; retain that file as a compatibility facade re-exporting the shared schema map, types and builder so existing SSO/Calendar callers and test paths do not change in this package.
- Declare Zod as a direct dependency of `@carve-time/sso-contracts`; declare the root application dependency using `workspace:*`; update the existing pnpm lockfile importers without adding or upgrading third-party packages.
- Preserve the existing event names, metadata fields, strictness, validation bounds, operationKey handling, thrown error identifiers, null/empty semantics and normalizer outputs. Do not change audit event catalog entries, audit writes, transaction boundaries, API response shapes or persistence schema. The audit-operation catalog checker must read the canonical package source, not the compatibility facade; the facade intentionally contains no event schema declarations.
- Keep `SubjectId` and `TenantId` compile-time-only types in the contracts root entry. Do not add runtime brands, parsing formats or DB identifier assumptions.

### 124.3 Tests and acceptance

- Existing audit metadata unit tests must continue to pass through the compatibility facade. Add direct contract assertions proving SSO and Calendar event schemas are exported and remain strict for unknown keys and invalid enum values. Add a catalog regression assertion that every referenced API and Server Component event exists in the canonical shared metadata schema map.
- The existing G3 scanner must verify the root package's workspace dependency, explicit package exports, package dependency direction and absence of browser/server leaks. Contracts may depend on pure external Zod but must not depend on an app, Next.js, React, Drizzle, database driver or Node runtime.
- Run the existing Shared CI end to end: frozen pnpm workspace install, G3 gates and 100% policy coverage, Typecheck, all unit/PostgreSQL/HTTP tests, database policy/cleanup and production build. No local database or local test is authorized or claimed.
- Update the canonical Manifest for the new contract source, close GOV-ARCH-005 with exact 46/46 CI evidence, and activate only GOV-ARCH-008 in the existing traceability matrix/ledger. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED.

### 124.4 Explicit exclusions and risk controls

- No extraction of `AuthUser` or Calendar's `USER | ADMIN` role into a universal SSO identity contract; no change to the current role model or navigation behavior.
- No Calendar domain schema/DTO, database schema, Drizzle relation, query, repository, session context, OPAQUE protocol, device-enrollment runtime, audit persistence or transaction helper is moved into contracts.
- No new audit event, metadata field, operation key, event catalog change, API behavior or audit write behavior. Any mismatch discovered by regression tests blocks this package rather than being silently normalized.
- No sixth package, app source movement, independent database/credential/migration boundary, Stage 2–10 implementation or parallel CI workflow.


### 124.5 Exact CI failure and in-package correction (2026-12-30)

- Implementation commit `b54d42bb30ed2857f3b7163dfebd5ade8162dbb2` passed Push CI Run `52723849973` but exact PR Shared CI Run `52723857219` failed at `Enforce audit operation catalog coverage` (Job `163176095785`). The checker read `lib/security/auth-audit-metadata.ts` and extracted event names with a source regex; after the intended extraction that file became a compatibility facade and no longer declares schemas, so the checker reported all catalog events as unknown.
- This is a migration-adjacent governance-tool source-path defect, not missing runtime event schemas or a business audit behavior failure. The checker must read `packages/sso-contracts/src/audit-metadata.ts`; add a regression test that every event referenced by API operations and Server Component reads exists in that canonical schema map. Keep the gate strict and preserve the compatibility facade for existing imports.
- No event schema, audit payload, persistence behavior, route, transaction, DB schema or migration change is authorized. GOV-ARCH-008 remains the sole ACTIVE item and the exact correction commit must pass Push and PR Shared CI before closure.


### 124.6 Exact CI acceptance and Batch 1 closeout (2026-12-30)

- Final exact HEAD: `80355b15f8bbec6fa6ac8cf774743abebe95931e`. Push CI Run `52770377765` completed / success. Exact PR Shared CI Run `52770384006` completed / success; Job `163333385514` completed **46/46 steps successfully, zero failed**.
- The exact run passed document governance/lifecycle/traceability, all G3 workspace and 100% policy coverage gates, TypeScript typecheck/safety, audit metadata allowlist and canonical operation-catalog coverage, Drizzle lifecycle and empty-database baseline/idempotency, audit ACL/cleanup, static DB policy, no-physical-FK/no-user-trigger catalog verification, unit and PostgreSQL integration tests, and Next.js production build.
- The 493-path canonical Manifest includes `packages/sso-contracts/src/audit-metadata.ts` as a `platform-shared` build-time contract and retains `lib/security/auth-audit-metadata.ts` as the SSO-owned compatibility facade/normalizer. Its exact-path/owner/runtime/summary gate passed on the final HEAD; `reviewRequiredCount=0`. No further Manifest path change was required by this documentation-only closeout.
- The final correction commit also corrected the GOV-AUDIT-001 matrix path list: explanatory facade text is outside the exact repository path tokens and explicitly identifies the root compatibility facade. No checker was weakened.
- GOV-ARCH-008 is **CLOSED** for the bounded Batch 1 pure-contract extraction. The two prior implementation/governance-tool failures and the two traceability path-annotation failures were corrected within the same package; final CI validates the corrected state. No audit event fields, strict schema semantics, persistence behavior, transaction boundary, route behavior or business source ownership changed.
- GOV-ARCH-005 Batch 0 remains CLOSED. Stage 1 G4 remains IN_PROGRESS because SSO/Calendar source ownership migration, SDK boundaries and root convergence remain outstanding. Stages 2–10 remain NOT_STARTED. GOV-API-001 remains CLOSED at 39/39 methods and 44 CI-verified audit-failure branches. PR #72 remains Open / Draft / Unmerged.
- The next planned sequence is Batch 2 SSO application ownership migration. It is **not activated** by this closeout. Before activation, complete a single bounded source-evidence review of SSO pages, Route Handlers, Server Components, services/security modules, static assets, tests/fixtures, scripts, consumers, package/import boundaries, DB/Drizzle dependencies, and route/test acceptance; then document its maximum coherent migration package and acceptance boundary. No SSO source movement is authorized before that review and package approval.


## 125. GOV-ARCH-009 — Stage 1 G4 Batch 2：最小 SSO SDK 与兼容接入边界（2026-12-30）

### 125.1 G0 决策与边界（用户已批准）

- 在五个既定 workspace package 内完成 SDK 与兼容接入边界；不新增 package、不新增平行 workflow。
- SSO 身份跨应用只暴露稳定 SubjectId；SSO AuthSession、Cookie、session ID、device ID、credentialVersion、密钥和 token 不进入共享 DTO。
- Calendar 现有 USER | ADMIN 是 Calendar app-scoped role，不是 universal SSO role；不抽取到 contracts，不映射为 platform role。
- 浏览器账号视图只含 email、nickname、hasAvatar；退出登录响应严格复用现有路由 success true / success false + LOGOUT_UNAVAILABLE。
- SDK server/browser 入口分离；identity provider 和 authorization provider 通过显式依赖注入。provider 缺失/身份非法/调用失败不得隐式放行。
- 不新增 session-context API，不发明 issuer/audience/token/cookie domain/endpoint，不实现 PDP/PEP runtime、授权决策 payload、跨库 Fence、OIDC provider 或 JWT/JWKS 验证；按批准架构后续工作包实施。
- 旧 lib/session.ts 保留 SSO owner；compat adapter 只输出 SubjectId。Calendar 自有 ApplicationSession 的建立与现有 audit context 的迁移归 Batch 4 Calendar ownership migration，不把 SSO AuthSession ID 伪装成 Calendar session。

### 125.2 源码证据与风险核对

- lib/session.ts 直接读取 calendar_auth HttpOnly Cookie，计算 token hash，访问 Drizzle AuthSession/User/UserCredential，校验撤销、过期和 credentialVersion，并调用 session revocation；其实现不是纯契约，不能进入 SDK。
- 当前 CurrentAuthSessionContext 含 user、sessionId、credentialVersion、deviceId、deviceOwnerId。Calendar 既有页面/API 将 user.id、sessionId、deviceId 用于领域操作与 audit context；这些内部字段不能全部照搬为跨应用 identity context。
- Calendar AuthUser schema 包含 id/email/nickname/hasAvatar/role；role 为 USER/ADMIN，页面和路由用于 Calendar 导航/管理权限。不得把该 role 当作平台身份属性。
- AccountMenu 只展示 nickname/hasAvatar，account view 另需 email；browser-safe DTO 可独立建模而不暴露 role。
- 现有 logout client 的结果只有 success/http-failure/network-failure；只有 HTTP success 且 body 是唯一字段 success: true 才允许导航。当前 POST /api/auth/logout 失败时返回 LOGOUT_UNAVAILABLE 且不清 Cookie。SDK browser helper 复用同样严格语义，不改路由。
- 已批准 SSO 安全规范要求 SSO AuthSession 与每个应用的 ApplicationSession 分离，应用维护本地服务端 Session，不共享 SSO Cookie 或 SSO 数据库；子应用通过 OIDC Authorization Code + PKCE/BFF 协议接入。现有仓库尚无独立 SSO session-context API，本包不新增。
- 根 package.json 是当前过渡期 Next.js runtime，packages/sso-sdk 已在 Batch 0 预留但无 exports/runtime；packages/sso-contracts 已含 SubjectId、TenantId 和 audit metadata。SDK 仅依赖 contracts；根兼容 adapter 是临时 SSO-owned root source，最终随 Batch 3 迁入 apps/sso。

### 125.3 实现文件与契约

- packages/sso-contracts/src/identity.ts 新增严格 ssoIdentityContextSchema、ssoAccountViewSchema、ssoLogoutResponseSchema；identity context 仅含 UUID SubjectId。
- packages/sso-sdk/src/server/index.ts 新增 SsoIdentityProvider、createSsoIdentityResolver、泛型 SsoAuthorizationProvider<Request, Decision> 与 requireSsoAuthorizationProvider。缺少 identity provider/authorization provider、身份 DTO 不合法时抛出稳定错误；provider 自身错误原样传播；没有默认 provider/默认 ALLOW。
- packages/sso-sdk/src/browser/index.ts 作为 use client 入口，从 packages/sso-contracts/browser 显式 browser subpath 导入，提供严格 account view parser 与 logout success predicate；contracts/browser 本身也以 use client 标记并只重导出浏览器安全 schema。
- lib/security/sso-sdk-compat.ts 暂时将旧 session resolver 注入 SDK，只映射 SubjectId；另提供 email/nickname/hasAvatar account view mapper。没有暴露 sessionId/deviceId/credentialVersion/deviceOwnerId/role。
- packages/sso-sdk/package.json 显式导出 ./server 和 ./browser，仅依赖 @carve-time/sso-contracts；根 package 声明 workspace SDK dependency；pnpm lockfile 仅更新两个 workspace importer，不新增/升级第三方依赖。
- tests/sso-sdk.test.ts 与 use-client tests/sso-sdk-browser.test.ts 分别验证 server/browser runtime 边界；覆盖 identity schema strictness、account DTO strictness、logout body、identity null/valid/malformed/provider-failure、缺少 provider fail-closed 与授权 provider ALLOW/DENY 透传。

### 125.4 明确未做事项与下一步边界

- 没有新增 API Route Handler/HTTP method/audit catalog item/audit event，也没有改 route、Cookie 名称、Cookie domain、token、OIDC issuer/audience、JWT/JWKS、PDP endpoint 或授权决策 payload。
- 没有移动 lib/session.ts、SSO/Calendar 页面/API/数据库/Drizzle schema/query/transaction helper 或 app runtime；没有改变 AuthUser 语义、Calendar role、审计字段或业务行为。
- 没有实现实际 OIDC client、SSO HTTP API client、PDP/PEP 执行管线、授权状态机、cross-database fence、ALLOW cache 或 token revocation semantics。
- 不声称本地测试或数据库测试执行；本包测试由现有 Shared CI 验证。
- GOV-ARCH-009 精确 Push CI 与 PR Shared CI 全部成功后，唯一下一项为 GOV-ARCH-010 Batch 3 SSO app ownership migration；不得并行激活 Calendar migration。

### 125.5 验收条件

1. workspace 仍恰好五个 package；SDK 仅依赖 contracts，contracts 不依赖 app；无 app-to-app 依赖。
2. SDK exports 只有显式 server/browser 子路径；browser entry 的完整传递图不含 server/Node/DB/secrets。
3. identity context 严格只含 SubjectId；account DTO 严格只含 email/nickname/hasAvatar；role、session internals、device/credential fields 不得进入。
4. identity provider 缺失、异常 DTO、provider failure 均不能变成 authenticated identity；authorization provider 缺失必须 fail closed，无隐式 ALLOW。
5. logout client 现有所有行为与 tests 保持；新 parser 只接受现有精确 success body。
6. Manifest 与实际 tracked tree 完整一致，0 REVIEW_REQUIRED；中央矩阵/执行台账/ADR/文档注册一致。
7. 精确实现 HEAD ea396bf63bce0d00edfaee09c4dddb5139da65dc 的 Push Run 52787135712 与 PR Shared CI Run 52787144859 / Job 163390680178 全部成功（46/46）；PR #72 仍 Open / Draft / Unmerged。


### 125.6 G3 boundary correction after exact PR Shared CI failure

- Initial implementation SHA a58c722dfe11157c84ed5e8b2f3a5ddd2c28a6af passed Push CI Run 52783488176; exact PR Shared CI Run 52783497495 failed at the existing monorepo boundary gate. Job 163378165709 identified four issues: the newly added ADR-035 Markdown file was omitted from the canonical Manifest; root logout-client was not explicitly marked as a client entry before importing the browser SDK; the server-entry SDK test imported a browser export; and the SDK browser entry imported the contracts root instead of an explicit browser/client contracts subpath.
- Manifest path/count parity was corrected in the in-package commit ad4f6b3f776afb728d4733e35763878f6b407b8d. The present correction marks logout-client as a client entry, adds the explicit use-client contracts/browser export, separates browser-entry tests from server-entry tests, and adds the two new tracked paths to the Manifest.
- These are real static-boundary defects; no gate is weakened. No business behavior, API, audit, session or DB implementation changed. GOV-ARCH-009 remains the sole ACTIVE item; rerun exact Push and PR Shared CI after this correction.

- Follow-up Typecheck evidence: exact PR Shared CI Run 52784128625 / Job 163380335078 passed all governance and G3 boundary gates, then Typecheck failed because three browser-helper assertions remained in the server-entry test after the runtime split. The browser assertions already exist in tests/sso-sdk-browser.test.ts; remove the stale references from tests/sso-sdk.test.ts. No production code or contract behavior changed. Rerun full exact Push/PR Shared CI.

- OPAQUE HTTP integration failure reproduced on a retry of the same exact SHA: PR Shared CI Run 52784480171 attempt 2 / Job 163384830896 again failed at tests/opaque-login-http.integration.test.ts:591 with recovery-start HTTP 500 (all 153 unit tests and 295 core integration tests passed). The failure is stable across two isolated HTTP attempts, so it is not treated as a transient runner flake. The assertion previously omitted response body and captured Next.js server output; add those diagnostics only, then use the next exact CI run to identify the underlying route/runtime error. This diagnostic test-only change does not modify OPAQUE route behavior or GOV-ARCH-009 SDK scope.

- Turbopack diagnostic result: PR Shared CI Run 52786176474 / Job 163387383562 showed the exact root cause. Next.js dev compilation failed in packages/sso-contracts/src/browser.ts because Turbopack could not resolve the relative ./identity.js specifier to identity.ts; the resulting root-layout compile error caused both GET / and POST /api/auth/opaque/recovery/start to return 500. This is not an OPAQUE recovery route or database defect. Change the newly added identity re-exports to extensionless relative source imports for the Next/Turbopack browser and root package entrypoints; retain the diagnostic assertion. Do not alter OPAQUE routes, recovery semantics or test gating.


### 125.7 GOV-ARCH-009 exact CI closeout

- Implementation SHA ea396bf63bce0d00edfaee09c4dddb5139da65dc: Push Run 52787135712 succeeded (PR deduplication check; duplicate Shared CI skipped by design); exact PR Shared CI Run 52787144859 / Job 163390680178 passed 46/46 steps, zero failed.
- Job evidence: G3 package/import/browser/server/change-impact gates and Typecheck passed; unit 153/153, PostgreSQL integration 295/295, isolated OPAQUE login HTTP 1/1, and Next.js production build passed. Drizzle lifecycle/baseline/deploy idempotency, audit ACL/cleanup and static DB no-FK/no-user-trigger checks passed.
- The OPAQUE HTTP 500 observed on earlier SHAs was caused by Turbopack failing to resolve a .js source specifier from the new contracts browser entry. The final extensionless relative imports corrected compilation; route code and OPAQUE behavior were not changed.
- Canonical Manifest: 501 tracked blobs; root-tooling 190 / SSO 132 / Calendar 160 / platform-shared 19; 0 REVIEW_REQUIRED. GOV-ARCH-009 is CLOSED. No next item is activated until the closeout documentation commit itself passes exact Push and PR Shared CI; next candidate GOV-ARCH-010 is SSO ownership migration, followed later by Calendar migration.

## 126. GOV-ARCH-010 — Batch 3 SSO ownership migration entry audit (2026-12-31)

### 126.1 Exact predecessor acceptance

- GOV-ARCH-009 implementation SHA `ea396bf63bce0d00edfaee09c4dddb5139da65dc`: PR Shared CI Run `52787144859` / Job `163390680178`, 46/46 successful.
- GOV-ARCH-009 closeout SHA `b321db869b816b4f072853816607bf978f6b86d8`: PR Shared CI Run `52789015107` / Job `163397087735`, 46/46 successful.
- PR #72 remains Open / Draft / Unmerged. GOV-ARCH-010 is the sole ACTIVE item; implementation status is BLOCKED.

### 126.2 Source ownership evidence

- The canonical 501-entry asset Manifest assigns SSO-owned auth/account/API/UI/schema/security/script/test assets to `apps/sso`. The Manifest is an intended ownership map, not proof that all runtime consumers are ready to move.
- The current session implementation `lib/session.ts` is SSO-owned and reads the aggregate Drizzle database. Its context contains Subject identity/profile, Calendar's legacy `user.role`, SSO `sessionId`, `credentialVersion`, `deviceId` and device-owner state.
- Calendar page/API entry points still call the legacy session resolver. Calendar consumers require `user.id`, Calendar app role, `sessionId` and `deviceId`; the approved SDK identity contract exposes only immutable `SubjectId`. The SDK must not be expanded with SSO AuthSession internals or Calendar roles.
- Calendar-owned `ApplicationSession` and the protocol that establishes it from an SSO-authenticated subject are not implemented or approved. Moving `lib/session.ts` now would break Calendar authorization and audit correlation; keeping a root adapter that imports SSO private implementation or shared DB would violate the package boundary.
- The current root Drizzle client is one `pg.Pool` and one Drizzle instance over the aggregate schema. `lib/db/schema/index.ts` exports Calendar and SSO tables together; SSO auth schema modules are consumed through this aggregate. There is one current migration authority. G4 forbids physical DB separation; Stage 6/7 own the later database split.
- `apps/sso/package.json` is only a minimal private package manifest. It has no independently runnable app entrypoint/config/runtime yet. This is an additional implementation dependency, not permission to invent new database or auth protocols.

### 126.3 Hard stop / non-goals

Until the session boundary is approved and its dependency work is completed:
1. Do not move `lib/session.ts`, auth schema/client dependencies, or any SSO source still imported by Calendar.
2. Do not add a session-context HTTP endpoint, token exchange, cookie/domain behavior, client credential, OIDC flow, or audit operation by assumption.
3. Do not pass SSO AuthSession ID, device ID, credentialVersion, cookie/token or Calendar role through the shared SDK.
4. Do not duplicate session logic, retain a hidden cross-app import, or relax G3 package/import/browser/server gates.
5. Do not split the aggregate Drizzle migration authority or physical PostgreSQL databases in G4.

### 126.4 Required architecture resolution before implementation

The approved G4 sequence (SSO ownership before Calendar ownership) currently has an unresolved dependency. Before source movement, the platform must approve a concrete SSO identity exchange and Calendar ApplicationSession establishment boundary, including the trusted server-to-server/browser flow, authentication and replay protections, failure semantics, audit correlation, test ownership, and route/API inventory impact. The protocol must preserve the rule that Calendar owns its ApplicationSession and app role while SSO remains the authority for Subject identity and authentication.

If that contract cannot be implemented within the approved G4 boundaries without advancing OIDC/database separation prematurely, formally revise the G4 batch dependency and defer SSO ownership movement until the prerequisite session boundary is ready. This is a decision point; no implementation choice is inferred here.

### 126.5 Status at the time of the original evidence audit

- Evidence audit: COMPLETE for the then-unresolved session-boundary dependency.
- GOV-ARCH-010 was ACTIVE / BLOCKED at that point; no source implementation or route/schema change had been made.
- The dependency was resolved through ADR-036 §127; current status and approved protocol are recorded below. Historical Manifest count in the original audit was 501; current repository Manifest is 494 tracked blobs / 0 REVIEW_REQUIRED at the exact CI checkout for commit 32c449f; the 502 figure in earlier status narrative is superseded by the exact tracked-tree count.


## 127. GOV-ARCH-010 — OIDC identity exchange 与 Calendar ApplicationSession G0–G3 准入决策（2026-12-31）

### 127.1 前置 CI 与设计依据

- 前置文档提交 SHA `6d9f527052af669ce65e534769dc32426df15ca7` 的 Push Run `52791948586` success；精确 PR Shared CI Run `52791955455` / Job `163407224122` **46/46 steps success**，包括 Typecheck、G3 boundaries、Drizzle baseline/deploy idempotency、PostgreSQL integration、audit ACL cleanup 与 Next.js production build。
- 用户先批准完成身份交换与 Calendar-owned ApplicationSession 的 G0–G3 准入设计；随后于 2026-12-31 明确批准 ADR-036 核心协议架构。
- 设计依据：OIDC Authorization Code + PKCE (S256)、confidential BFF、host-only application session、SSO AuthSession / ApplicationSession 分离、SDK 仅传 SubjectId（ADR-035）；不创建自定义 session-context endpoint。
- 精确 ADR-036 提交 `d10b86fb517e26caf1b548491a6cf6d10980a0db` 的 Push Run `52794789527` success；PR Shared CI Run `52794798213` / Job `163417037597` success，46/46 steps，0 failed。

### 127.2 当前建议协议

- Calendar confidential BFF 通过 OIDC Authorization Code + PKCE S256 登录；state/nonce/PKCE transaction 服务端保存并一次性消费；code 短时、单次、绑定 client/redirect/PKCE。
- Calendar 后端兑换 code 并验证 ID Token 的 issuer、audience、签名/算法、exp/iat、nonce 与适用的 azp/typ。Subject claim 仅使用不可变 SubjectId；不传 role、SSO AuthSession DB ID、credentialVersion、AuthDevice ID 或账户资料快照。
- 不增加自定义 session-context API；使用 OIDC Discovery/Authorization/Token/JWKS/RP-Initiated Logout 标准协议。
- Calendar 自己生成 ApplicationSession ID 和高熵 bearer；持久化 bearer hash，不保存原文。Session 仅存 SubjectId、issuer/client、时间、撤销状态和必要的 OIDC 外部 session correlation。
- 提议采用独立 opaque OIDC sid + OIDC Back-Channel Logout 精确撤销 Calendar app session；该 sid 不是 SSO AuthSession DB ID，也不进入通用 SDK identity context。
- Calendar USER/ADMIN 作为 Calendar-owned role data 单独迁移，不进入 ID Token/ApplicationSession/SDK；缺失/未知 role fail closed。
- Calendar local logout 先本地撤销并写本地 audit outbox；可选 federated logout 经 SSO RP-Initiated Logout；SSO Back-Channel Logout 撤销关联 Calendar sessions。
- SSO 与 Calendar 的审计各自归属；session/outbox 同事务；外部 HTTP 不在 DB transaction 内。GOV-AUDIT-002 Outbox runtime 是实现前置，不得以跨库直写或事务内 HTTP 绕过。

### 127.3 G0–G3 准入状态（核心架构已批准）

- **G0 — COMPLETE / APPROVED：** 用户于 2026-12-31 批准 OIDC Authorization Code + PKCE S256/confidential BFF、独立 opaque OIDC `sid` + Back-Channel Logout、Calendar-owned ApplicationSession、Calendar role data isolation、SSO 与 Calendar 审计所有权分离及无自定义 session-context API。
- **G1 — COMPLETE / DOCUMENTED：** ADR-036 已转 APPROVED；本蓝图、全局决策登记册、唯一文档注册表、中央追踪矩阵和执行台账同步登记。
- **G2 — COMPLETE / MAPPED：** 已覆盖 OIDC provider/client、Calendar BFF/ApplicationSession、role data migration、local/federated logout、Back-Channel Logout、audit/outbox、route-method/Operation Catalog、unit/contract/PostgreSQL integration/HTTP/E2E 与 G3 package/browser/server/database negative boundaries。
- **G3 — DESIGN COMPLETE：** 下节定义强制正向/负向自动化门禁与证据边界。门禁规范已定义，但 runtime OIDC/HTTP/E2E 测试必须随相应实现工作包交付；本次文档 CI 不代表 runtime acceptance。
- **G4 — NEXT IMPLEMENTATION WORK：** GOV-ARCH-010 保持唯一 ACTIVE；架构阻塞已解除，下一步进入 SSO ownership migration 的完整源码证据审查与实施。Calendar ApplicationSession adapter 必须在删除旧 session resolver 前就绪；不得直接搬迁造成 Calendar 中断。无本次源码/route/schema/migration/cookie/runtime 改动。

### 127.4 G3 强制自动化门禁与验收矩阵

| Gate | 自动化验证与负向场景 | 证据层 / 验收结果 |
|---|---|---|
| OIDC contract | exact issuer/client/redirect registration；state、nonce、PKCE S256、code 单次消费、并发重放拒绝；JWT signature/algorithm allowlist、aud/azp、exp/iat、nonce、unknown JWKS key、issuer substitution | Unit + Contract + actual HTTP；拒绝必须断言 status/body、无 code/token/session side effect |
| Identity minimization | ID Token 只映射不可变 SubjectId；拒绝缺失/畸形 sub；禁止 SDK/browser DTO 出现 sessionId、deviceId、credentialVersion、AuthSession DB ID、Calendar role、token/secret | Contract + package graph + browser/server transitive import tests；正反向 fixture |
| Calendar ApplicationSession | token hash-only、cookie host-only/Secure/HttpOnly/SameSite/Path、rotation、idle/absolute expiry、revocation、credential/subject disable propagation、concurrent logout、cross-subject isolation | Unit + PostgreSQL Integration + actual HTTP; DB state 与 cookie/header 精确断言 |
| OIDC sid / Back-Channel Logout | issuer/audience/signature/events/iat/jti/sid/subject binding；jti replay、sid mismatch、unknown client、duplicate delivery、retry/idempotency 与 partial failure | Unit + Contract + PostgreSQL Integration + actual HTTP; 仅匹配 sid 的 app sessions 被撤销 |
| Calendar role isolation | USER/ADMIN 完整迁移核对；未知/缺失/重复 role binding fail closed；不默认提升；admin role change 审计 | PostgreSQL Integration + HTTP + E2E; migration before/after counts and role distribution equality |
| Audit integrity | SSO auth/code/revoke events；Calendar session/outbox same-transaction；audit failure rollback；retry/dead-letter/recovery/idempotency；无 token/secret/verifier 日志 | Unit + PostgreSQL Integration + fault injection + log assertions; GOV-AUDIT-002 runtime acceptance prerequisite |
| Route/API inventory | 每个新增 method 精确登记 route/method/operationKey/event types；success/deny/failure/rollback/replay branches；不得把 GOV-API-001 39/39 基线改写 | route inventory + catalog diff + actual HTTP integration; 新增 delta 单独治理 |
| End-to-end lifecycle | 未登录→SSO 登录→callback→Calendar local session→受保护资源→local logout→global logout→back-channel revoke；SSO/Calendar 网络故障均 fail closed | E2E with real HTTP + isolated PostgreSQL; browser cookie and persisted postconditions |
| Package/security boundaries | Calendar 不导入 SSO private session/DB/schema；browser 不含 server SDK/secret/DB/token；无 app-to-app dependency、跨库 SQL、共享 cookie；SDK 不导出 Calendar role/SSO internals | G3 CI positive/negative boundary tests; exact dependency graph and forbidden-import fixtures |

### 127.5 参数冻结点与执行顺序

- §6.2 的 client authentication method、所有 TTL、Cookie 精确配置、ApplicationSession schema、role binding schema/provisioning、back-channel 运维阈值和 OIDC route/catalog 精确清单，必须在相应 runtime work package 的 G0/G1 冻结；未冻结前不得硬编码或创建 route。
- SSO ownership migration 不得删除旧 Calendar session resolver，直到 Calendar OIDC callback、Calendar-owned ApplicationSession、role mapping、local logout 与 back-channel revoke 的兼容适配完成并通过实际 HTTP/DB 验收。
- 先迁移 SSO 所有权与 OIDC Provider 能力，Calendar 继续通过稳定 OIDC 协议接入；随后完成 Calendar-owned adapter，再进入 Calendar workspace ownership migration。G4 不拆物理数据库；Stage 6/7 才执行物理隔离。
- GOV-AUDIT-002 Outbox runtime 未验收前，Calendar ApplicationSession 与审计不能以跨库直写、事务内 HTTP 或 best-effort logging 代替可靠 Outbox。
- GOV-API-001 保持历史 CLOSED 基线：31 Route Handler files / 39 methods、39/39 FULLY_ACCEPTED、44 audit-failure branches CI_VERIFIED；OIDC 新增 methods 作为单独 delta 登记。


## 128. GOV-ARCH-010 — SSO session resolver 源码消费者核对（2026-12-31）

- 以分支 SHA ddc0f42a92997d6c00d2b7349ccf1af040d33bb9 为审查基线，逐文件核对 lib/session.ts 的直接导入与调用。
- 实际发现 28 个页面/API 模块：6 个页面、22 个 Route Handler；另有 app/layout.tsx 与 lib/security/sso-sdk-compat.ts 两个基础设施调用点。该证据修正 ADR-036 早期“14 个页面/API 入口”的估计；不改变 GOV-API-001 已关闭基线。
- 28 个页面/API 模块清单与字段影响映射见 ADR-036 §9；不得在蓝图另建第二套 Manifest 或平行调用点清单。
- 调用点依赖并非单一身份字段：Calendar 页面/API 使用 Subject ID、Calendar role，并把 SSO session/device correlation 传给 Calendar audit；账户设备页面/撤销逻辑还依赖 deviceOwnerId；SSO 认证路由使用 session issue/revoke 能力。
- lib/session.ts 依赖聚合根 Drizzle client、AuthSession/User/UserCredential/AuthDevice schema、credentialVersion 检查、session cookie 与 SSO audit persistence。SSO app 目前尚无独立可运行 runtime；不能将单文件移动视为完成迁移。
- 处置：本次仅完成证据校正与迁移准备；不移动源码、不改 API/cookie/schema/migration、不建立第六 workspace、不拆 Stage 6/7 的物理数据库。逐调用点兼容替换必须依赖 Calendar-owned ApplicationSession/role mapping 适配通过实际 HTTP/DB 验收后，才能移除旧 resolver。
- 当前 GOV-ARCH-010 仍是唯一 ACTIVE；Stage 1 G4 IN_PROGRESS；GOV-API-001 CLOSED（39/39 FULLY_ACCEPTED，44 audit-failure branches CI_VERIFIED）。本次文档变更不改变十阶段 × G0–G4 的完成状态。


## 129. GOV-ARCH-010 — SSO 资产完整源码/import 审查与迁移阻塞证据（2026-12-31）

### 129.1 审查范围与证据基线

- 审查基线为分支精确 HEAD `022a7c72267d021f071017ce00fccc918fac7f42`。逐一读取并检查 Canonical Manifest 中全部 **131 个 owner=SSO** 路径的源码/配置/测试内容及直接 import 声明；未以目录名推断所有权。
- 资产构成：6 个页面、22 个 Route Handler 文件、6 个 UI 组件、1 个 SSO workspace manifest、1 个 audit operation catalog、7 个其他 lib 文件、6 个 SSO schema 模块、37 个 security 模块、9 个维护脚本、36 个测试文件，共 131 项；全部原始 disposition 为 PROPOSED。
- Manifest 当前仓库快照：494 tracked blobs；owner counts root-tooling=188 / SSO=131 / Calendar=160 / platform-shared=15；0 REVIEW_REQUIRED。将本次发现的拆分前置标记为 splitRequired=true，仍保留 PROPOSED，不伪称所有权迁移已完成。
- 本节是逐文件直接依赖/职责审查，不声称已完成全仓 AST 传递依赖图、动态 import、完整 transaction call graph 或运行时路由部署拓扑。已有 G3 静态边界门禁仍是最终自动化证据。

### 129.2 SSO 资产和消费者证据

- SSO 页面/API/UI：6 pages + 22 Route Handler files + 6 components；现有 SSO 路由与页面仍位于根 Next.js App Router。登录/注册/账户/设备/OPAQUE/密码恢复的实际 HTTP 路径和行为属于既有兼容面，不得在 G4 顺带改写。
- SSO 数据/服务：6 个 auth schema modules、37 个 security modules 和 7 个其他 lib modules。路由及服务广泛导入根 `lib/db/client.ts` 与聚合 `lib/db/schema`；`lib/session.ts` 另依赖 Next cookies、AuthSession/UserCredential/AuthDevice、credentialVersion 与 SSO audit persistence。
- Session consumer 交叉证据沿用 ADR-036 §9：28 个页面/API 模块（6 pages + 22 Route Handlers）和 2 个基础设施调用点（`app/layout.tsx`、`lib/security/sso-sdk-compat.ts`）。Calendar 仍需要旧 context 中的 Subject identity、Calendar role、session/device audit correlation、credentialVersion 或 deviceOwnerId；不得将这些内部字段扩入 SubjectId-only SDK。
- 维护与测试：9 个 SSO scripts、36 个 SSO tests；当前 root `package.json` 统一拥有命令、依赖和 Next.js build/test 入口，`apps/sso/package.json` 只有 private/type=module 基础声明，没有 scripts、dependencies、Next config 或独立 app runtime。HTTP 测试仍启动根 Next.js app，PostgreSQL 测试复用根 DB schema/client 与测试 helper。迁移时必须整体保留 test fixtures、rollback、isolated HTTP process、key-file fixture 和清理语义。

### 129.3 已证实的跨域耦合（必须先拆分或形成显式兼容边界）

1. **Calendar role 混入 SSO identity：** `lib/db/schema/auth-core.ts` 的 `User.role` 使用 `UserRole`；`lib/schemas/auth.ts` 的 `AuthUser` 暴露 USER/ADMIN；`app/login/page.tsx` 与 `app/register/page.tsx` 直接按 role 选择 Calendar redirect。该 role 是 Calendar app role，不是 SSO universal role。
2. **Calendar schema 被 SSO 页面消费：** login/register 页面从 `lib/schemas/calendar.ts` 导入 `sessionRedirectSchema`。迁移前应将纯 safe-redirect contract 从 Calendar 业务 schema 中分离；不能把整个 Calendar schema 引入 SSO app 或 SDK。
3. **账户创建跨域写入：** `lib/security/account-registration.ts` 在创建 SSO User 的同一事务中写入 Calendar `CalendarSettings`，并写入现有审计事件。直接移动该服务会使 SSO app 依赖 Calendar schema；拆分时必须明确一致性/失败补偿或同库事务边界，保留注册 API 的既有原子性与失败语义。
4. **管理员种子跨域写入：** `scripts/seed-admin.ts` 同时 upsert SSO User、设置 Calendar ADMIN role 并创建 CalendarSettings。应由根维护编排分别调用 SSO identity seed 与 Calendar role/settings provisioning；不能把 Calendar provisioning 迁入 SSO。
5. **会话 resolver 混合上下文：** `lib/session.ts` 是 SSO-owned session authority，但返回值包含 Calendar role 和 SSO session/device/credential internals。ADR-036 已批准 Calendar OIDC ApplicationSession 与 role isolation；旧 resolver 必须保留到 Calendar callback/session/role/logout/back-channel adapter 通过实际 HTTP+DB 验收。
6. **审计目录跨域：** `config/audit-operation-catalog.json` 声明 scope=calendar-api，39 个 operation entries 中覆盖 23 个 auth/account operations 与 16 个 Calendar/admin operations。它是当前根应用的合并目录；迁移时需要明确 per-app ownership/目录分区，但不得更名、删除或重写已验收的 operationKey，GOV-API-001 仍维持 39/39 基线。
7. **数据库运行时聚合：** 根 `lib/db/client.ts` 是单一 pg.Pool + Drizzle instance，`lib/db/schema/index.ts` 聚合 Calendar 与 SSO 表；单一 Drizzle migration authority 继续保留。G4 禁止物理数据库拆分与独立 migration histories，Stage 6/7 才处理物理 DB ownership。当前 SSO 业务源码大量直接导入该 root runtime/schema；既不能跨 app 私有 import，也不能把聚合 client/schema 原样复制到 apps/sso。
8. **审计所有权与账户数据：** account/profile/device 服务使用 AuthAuditEvent 与旧 session correlation；其中 account/profile audit operationKey 沿用 calendar.account.* 命名。迁移必须保留 event type、operationKey、审计失败 rollback 与调用方语义，并按 ADR-036 分清 SSO authentication audit 与 Calendar ApplicationSession audit/outbox，不得仅按目录搬动。

### 129.4 Manifest 处置

- 对以下 9 项设置 `splitRequired=true` 并保留 PROPOSED：`app/login/page.tsx`、`app/register/page.tsx`、`lib/schemas/calendar.ts`、`lib/db/schema/auth-core.ts`、`lib/schemas/auth.ts`、`lib/security/account-registration.ts`、`scripts/seed-admin.ts`、`config/audit-operation-catalog.json`、`lib/session.ts`。
- 原本已标记 splitRequired 的 root aggregate database client/schema/enums 继续保持；未将任何路径标记为 REVIEW_REQUIRED，因为本轮已确认这些依赖和其责任方向，剩余问题是拆分方案/实施前置而非无 owner 的资产。
- Manifest 仍为 494 entries / 0 REVIEW_REQUIRED；splitRequired 不代表已拆分，也不授权本提交移动源码或改变 schema/runtime。

### 129.5 当前阻塞与需要冻结的唯一架构决策

- **阻塞核心：** SSO 资产不能按 Manifest 路径直接迁入 `apps/sso`，因为服务端代码依赖 root aggregate Drizzle client/schema；Calendar 又仍依赖共享 session resolver、Calendar role 和混合注册/审计行为。现有目标五包不允许新增第六个 shared server-runtime package，G3 不允许 app-to-app/private root import，G4 又不允许物理 DB split 或第二套 migration authority。
- 在不改变物理 DB 与 migration authority 的前提下，需要用户明确以下实施边界之一：
  - A. 明确允许 root aggregate DB client/schema 作为受 G3 显式 allowlist 约束的临时共享 server-runtime 例外，直到 Stage 5/6/7 完成；这需要修订“root 仅 orchestration/tooling”及 app import 边界。
  - B. 允许 apps/sso 与 apps/calendar 分别拥有 schema-scoped Drizzle runtime clients，但仍指向同一物理 PostgreSQL 数据库、共用唯一 root Drizzle Kit migration stream；物理数据库/credentials/migration history 仍到 Stage 6/7 才分离。此方案改变当前单一 root pool/client 的过渡架构，必须重新核对连接池、transaction、test rollback、audit ACL 与 CI。
  - C. 暂缓 Batch 3 SSO ownership source migration，直到 Stage 6/7 物理 DB ownership 准备就绪；这会正式改变已批准的 G4 Batch 3/4 先后依赖。
- 不创建第六 package、不跨 app import、不复制数据库实现、不修改数据库/迁移/路由/cookie/session，也不默认选定 A/B/C。本次只记录证据和决策入口；源码迁移保持 BLOCKED。
- ADR-036 未冻结的 confidential client authentication method、OIDC/code/session/logout TTL 与 clock skew、Cookie exact parameters、ApplicationSession/role-binding schema/provisioning、Back-Channel Logout retry/dead-letter/recovery thresholds、JWKS/key rotation/cache 与新增 routes/catalog 仍必须在对应 runtime work package G0/G1 冻结；本次不推断默认值。

### 129.6 验收与下一步

- 本审查完成了 131/131 Manifest SSO assets 的逐文件内容/import review，并修正 9 项 splitRequired 标记；没有新增/删除 HTTP method、operationKey、audit event、workspace package、source file、schema、migration、cookie 或 runtime behavior。
- GOV-ARCH-010 仍是唯一 ACTIVE，Stage 1 G4 IN_PROGRESS；当前实现子项 BLOCKED 等待上述唯一 DB runtime/package boundary 决策。收到明确选择后，先更新 ADR/蓝图/Manifest/中央矩阵/执行台账，再冻结该实现包 G0–G3；不得在决策前移动源码。


## 130. GOV-ARCH-010 — ADR-037 方案 B：app-scoped Drizzle runtime 与单一 Migration Authority（2026-12-31）

### 130.1 用户批准与决策边界

- 用户于 2026-12-31 明确批准方案 B，正式决策见 [ADR-037](./ADR-037-schema-scoped-drizzle-runtime-ownership.md)。
- `apps/sso` 与 `apps/calendar` 分别拥有 schema-scoped Drizzle runtime clients / instances，分别绑定本应用 schema object set；应用业务代码只使用本应用 runtime，不导入根 aggregate runtime/schema 或另一 app 私有模块。
- Stage 1 G4 过渡期仍连接同一物理 PostgreSQL 实例；唯一根级 Drizzle Kit config、migration output directory、journal/history 和受控 migration command path 保持不变。
- 仍严格五个 workspace packages；不新增第六 shared database/runtime package；不允许 app-to-app private import。
- Stage 6/7 再分别完成物理数据库、credentials、migration history 与独立部署/CI 的隔离。

### 130.2 Schema scope 与安全解释

- schema-scoped 是 Drizzle runtime schema object ownership，不代表 PostgreSQL namespace/table relocation；现有表的物理 namespace/identifier 保持不变，除非另有批准。
- 两个 Drizzle clients 是代码/类型/依赖边界，不自动等于数据库 ACL 或安全隔离。Stage 1 不得宣称拥有独立 DB、凭据或权限域；连接池预算、pool lifecycle、DB role/grants 与 credentials 的过渡配置必须在 runtime implementation G0/G1 冻结。
- 禁止用根 aggregate client、宽泛 schema exports、search_path、未限定 raw SQL 或类型断言绕过 app scope。

### 130.3 迁移前置与业务语义保护

1. SSO runtime 仅能访问 SSO-owned tables；Calendar runtime 仅能访问 Calendar-owned tables。跨域 orchestration 不得导入另一 app 私有 client/schema/service。
2. 现有 account registration 在同一事务写入 SSO User 与 Calendar CalendarSettings。迁移前必须冻结跨域 bootstrap 的一致性、失败恢复、幂等、审计与实际 HTTP/DB 验收合同；不能自行改成异步最终一致或降低现有 API/rollback 语义。
3. `scripts/seed-admin.ts` 应作为根级维护 orchestration，分别调用 SSO identity 与 Calendar role/settings owner provisioning；失败/重试/部分成功必须可观测且幂等。
4. 合并 audit operation catalog 的分域不得更名/删除已验收 operationKey；SSO authentication audit 与 Calendar ApplicationSession audit/outbox 继续按 ADR-036 分离。
5. 28 个页面/API 模块与 2 个基础设施调用点的旧 session resolver 消费者边界保持 ADR-036 §9 为唯一清单；Calendar ApplicationSession、role mapping、local logout 与 Back-Channel Logout 适配未通过实际 HTTP + PostgreSQL 验收前不得删除旧 resolver。
6. app-specific DB tests 必须通过所属 runtime 的 transaction-bound client 回滚；真实 commit/concurrency/cross-connection 场景单独登记例外。不得假设两个 app clients 自动共享一个事务或连接。

### 130.4 G3 自动化门禁状态

- 已将 app schema ownership、package/import direction、唯一 migration authority、SQL ownership、transaction/pool lifecycle、cross-domain bootstrap、audit rollback 与 migration lifecycle 的正/负向门禁写入 G3 boundary specification §6。
- 已实现 ADR-037 静态 migration-authority / app DB import checker、目标 schema discovery glob、正负 fixtures 与 100% 策略覆盖率门禁，并接入现有 Shared CI；提交 b4f3106252fdce1eaa1c3f8f841a6ee3244f29bd 的 PR Shared CI Run 52897460168 全部通过，静态 G3 子门禁 CI_VERIFIED。
- 静态 checker 不冒充 runtime acceptance：pool budget/lifecycle、transaction injection、逐用例 rollback、cross-domain registration/seed consistency 仍须在 G4 运行时实现前冻结合同并以真实 PostgreSQL/HTTP tests 验收；静态 gate 通过不代表 app runtime/source migration 已获准。
- 不新建 parallel workflow；扩展现有 Shared CI。禁止通过放宽既有 G3 rules 或增加第六 package 来实现。

### 130.5 当前状态

- 方案 B 的架构选择与同步、可恢复 registration/provisioning saga 的 G0 决策均已获用户批准；ADR-037 静态 G3 gate 已在精确 PR Shared CI Run 52897460168 CI_VERIFIED，批准决策文档提交的 PR Shared CI Run 52904915594 success。pool/transaction/test rollback 的真实 runtime acceptance 仍待 G1/G2/G3 冻结与验收。
- GOV-ARCH-010 仍是唯一 ACTIVE；当前子步骤转为 saga G1 安全/生命周期合同冻结与 G2 identity writer/consumer 完整盘点。G4 runtime/source migration 尚未开始。
- §130.6 已从 G0 proposal 更新为 G0 APPROVED。批准不等于实现授权；无源码移动、无新 package、无 Route/API/Operation/Audit event、无 DB schema/migration/client/runtime 代码修改。



### 130.6 跨域账户注册 / Calendar provisioning 源码审查与 G0 已批准合同

#### 当前实现的精确事务与 HTTP 证据

- app/api/auth/register/route.ts 先执行 IP rate limit、limited JSON parsing、registerSchema、email rate limit 与密码 KDF；已存在邮箱与新账号均返回同一通用 HTTP 200 body。注册成功不创建 session、不设置 Cookie；基础设施异常返回既有 HTTP 500 body。
- lib/security/account-registration.ts 当前一个 Drizzle transaction 依次写入 SSO User（包括 passwordHash、nickname、旧 Calendar USER role）、Calendar CalendarSettings 与 AuthAuditEvent(USER_REGISTERED, SUCCESS)。CalendarSettings.userId 有 unique index；User.email 有 unique index。
- tests/opaque-login-http.integration.test.ts 通过实际 Next HTTP process 验证注册 422、成功 200、重复邮箱通用响应、无 Cookie/session、USER 默认 role、USER_REGISTERED event/operationKey 单次持久化；注入 USER_REGISTERED audit failure 时要求 500 且正式 User 不存在。
- tests/account-registration-audit.integration.test.ts 验证 User、CalendarSettings 与 USER_REGISTERED audit 当前同事务提交；withRollbackTransaction 使用外层 transaction 与 nested savepoint，测试成功后主动 rollback。
- scripts/seed-admin.ts 当前一个 transaction 同时 upsert SSO User、写 Calendar ADMIN role、确保 CalendarSettings；该脚本没有独立 audit event。
- 当前合并 audit catalog scope 为 calendar-api，共 39 entries；calendar.auth.register.post 对应 POST /api/auth/register、USER_REGISTERED，必须保留 operationKey，不得因 ownership 迁移改名。

#### 已批准的 G0 合同

- 已批准的同步、可恢复跨域 provisioning saga：SSO 先持久化仅 SSO-owned 的 RegistrationIntent（稳定 subjectId、normalized email、password hash、nickname；不创建正式 User）；Calendar 通过 public command 在自己的事务内幂等创建默认 USER role binding、CalendarSettings 与 provisioning receipt；随后 SSO 在自己的事务内创建正式 User、写入原 USER_REGISTERED 审计并消费 intent。
- 注册 API 只有两个 app commands 都成功后才返回原通用 HTTP 200。Calendar 失败或 SSO finalization/audit 失败均返回原 HTTP 500；失败后 intent 保留，重试复用同一 subjectId。SSO audit failure 时 User 与成功审计 rollback，Calendar provisioning receipt 留作不可访问、可幂等复用的待完成记录；不做跨 app compensation 或异步提前成功。
- pending intent 的 email uniqueness 与正式 User email uniqueness 必须受同一 SSO-owned reservation/serialization contract 保护；所有 SSO identity writers（含 seed-admin）必须共用该原语。精确锁/约束实现待 G2 writer inventory。
- scripts/seed-admin.ts 改为 root orchestration：SSO identity upsert 后调用 Calendar ADMIN role/settings provisioning；Calendar 失败时非零退出，缺失 ADMIN binding 必须 fail closed，安全重跑完成缺失步骤。
- G1 安全/生命周期合同已冻结，详见 ADR-037 §8.6 与本蓝图 §130.7；G2 writer/consumer inventory 和 G3 自动化门禁仍是实施前置。

#### G0 决策与后续准入

- 用户已明确批准 ADR-037 §8 的同步、可恢复 saga；G0 COMPLETE。数据库层严格 all-or-nothing 不是本次批准范围，若未来需要必须另行修订 ADR-037 并批准受限 transaction coordinator 例外。
- 当前下一步仅为本工作包内的 G1 安全/生命周期合同冻结，然后 G2 完整 writer/consumer inventory，再完成 G3 自动化门禁与精确 CI。全部通过前，不创建 intent/receipt/role schema、不改 route/事务、不移动业务源码。


#### G1 安全与生命周期合同冻结（ADR-037 §8.6）

- RegistrationIntent 是 SSO 内部的非认证临时预留，不是 User、Subject 登录凭据记录或授权主体。唯一允许的敏感字段为规范化 email、现有 KDF passwordHash 与正式 User 创建所需 nickname；不保存明文密码、完整请求、IP/UA、token、session/cookie、OPAQUE/MFA/recovery payload。
- Calendar owner command 只接收 subjectId、受控 USER/ADMIN provisioning intent 与 correlation/idempotency reference；不得传输 email、nickname、passwordHash 或认证材料。Calendar receipt 不包含 SSO PII/credential。
- 状态机为 PENDING → RECOVERY_REQUIRED → COMPLETED，或 PENDING/RECOVERY_REQUIRED → ABANDONED。公开凭据重试窗口为 24 小时；窗口到期只进入 RECOVERY_REQUIRED，不自动删 intent、不释放 email reservation。终态 tombstone 仅保留 intentId/subjectId/state/timestamps/correlationId，最长 30 天；完成/放弃时立即擦除 email、nickname、passwordHash。审计事件仍永久保留。
- 公开重试必须用现有 password verifier 校验；不同/错误凭据不覆盖 intent、不触发 Calendar，外部保持原通用响应。正确凭据复用同一 subjectId；现有 IP/email rate limit 不变。
- 放弃 pending intent 必须先由 Calendar closeProvisioningReservation(subjectId) 写入不可逆 ABANDONED fence；Calendar ensure 与 close 在域内串行化，确保二者不能双成功。SSO 只有收到 Calendar ABANDONED 后才释放 email reservation。
- reconciliation 仅由受信任 SSH/CI workload identity 执行；默认 dry-run，apply 需显式授权与 change/approval reference。使用独立 append-only control-plane audit sink，start/terminal run record；sink 不可用即禁止 apply。所有步骤仅调用两个域的 public commands。
- 详细字段、状态机、并发 fencing、审计 metadata allowlist、运维手册和 G1/G2/G3 验收条件见 ADR-037 §8.6。

#### 130.7 G1/G2 冻结后的准入状态

- G0：方案 B 与同步、可恢复 saga 均已明确批准，COMPLETE。
- G1：RegistrationIntent 安全/生命周期合同冻结，DOCUMENTED / COMPLETE（ADR-037 §8.6）；24h 是公开凭据重试窗口而非 TTL，RECOVERY_REQUIRED 不释放 reservation；terminal erasure/tombstone、Calendar close fence、trusted operator reconciliation 与独立运维审计均已记录。
- G2：SSO identity writer/consumer inventory 与邮箱仲裁合同 DOCUMENTED / COMPLETE（ADR-037 §8.7）；覆盖 register、seed-admin、test-only fixture、凭据变更、login/OPAQUE/Session/reset/recovery/Calendar consumers；冻结 canonical email normalizer、advisory lock、锁序、lease/fencing 与 recovery scan order。
- G3：saga-specific pre-runtime policy contract automation 已在精确 HEAD ``6d46f42332ec97f46be0182ef0ec25725c626ffe` 的 PR Shared CI Run 52927289926 通过；本次批准的 pool budget（SSO 3 / Calendar 2 / aggregate 5）已加入权威合同并由本提交 G3 policy gate 强制校验，不声称 PostgreSQL runtime behavior 已实现。
- G4：尚未创建 RegistrationIntent、Calendar receipt/role schema；未修改注册 route、seed-admin、事务或运行时源码。G3 CI 已通过；已批准连接预算为 SSO 3 / Calendar 2 / 同进程 aggregate 5；pool/transaction/test rollback runtime admission 尚未通过前不得开始业务 runtime/schema/source migration。

## 130.8 G2 — SSO identity writer / email arbitration / authentication consumer inventory

- G2 文档收口提交 `4826a76e67da2b08a191c588e4b01df3d1aa89be` 的 PR Shared CI Run `52917070328` 与 Push CI Run `52917065374` 均成功。
- 生产身份写入者、凭据变更者、test-only fixture、邮箱规范化与唯一性/并发缺口、seed-admin 竞争行为及认证消费者已完成源码盘点；具体合同见 ADR-037 §8.7。
- G2 未创建 schema/migration/helper/script，未修改生产 routes、seed-admin、credential/session runtime 或 audit catalog。

## 130.9 G3 — registration saga pre-runtime policy automation

- G3 静态门禁读取 ADR-037 §8.7、本文件 §130.7–§130.9 与 G3 boundary gates §7，校验规范化、邮箱仲裁、锁序、lease/fencing、恢复扫描、User-only principal、Calendar close fence、reconciliation 安全和审计失败语义的权威合同。
- G3 负向 fixtures 必须证明缺失/矛盾条款会失败；策略模块 100% line/branch/function coverage；接入现有 Shared CI reusable workflow，不新增 package/workflow。
- G3 不执行真实 PostgreSQL 并发，不声称已验证 advisory lock、CAS、Calendar ensure/close 或 Session/cookie 运行行为。
- G4 负责真实 schema/constraints/SQL、独立 PostgreSQL connections、lease fencing、Calendar ensure/close、audit rollback、HTTP/DB postconditions、pool lifecycle、连接预算及逐用例 rollback 测试准入。
- G3/G4 分界与完整准入条件见 ADR-037 §8.7.5、G3 boundary gates §7；任何 G3 静态检查通过都不得将 G4 runtime 标记为 IMPLEMENTED/CI_VERIFIED。


## 130.10 G4 pool / transaction / rollback runtime admission — approved connection budget

- 2026-12-31 用户批准 app-scoped PostgreSQL pool allocation：SSO `max = 3`，Calendar `max = 2`；两个 runtime 在同一 Node.js 进程共存时，per-process aggregate connection budget 为 `5`。
- 每个 app owner 独立创建并关闭自己的 pool；两个 pool 在 Stage 1 G4 仍连接同一物理 PostgreSQL。不得创建 root shared business pool，不得为两个 pool 各配置 5，不得存在绕过预算的额外 pool。
- 仅 SSO runtime 的进程上限 3；仅 Calendar runtime 的进程上限 2；两者同进程时总和 5。此为 per-process ceiling，不是跨副本总连接上限；Stage 10 根据进程/副本数核算数据库总体连接预算。
- 配置错误、超限或无法证明 pool ownership 时必须 fail closed。pool close 必须释放所有 client/连接；重复初始化不得泄漏或创建第二份 pool。
- Runtime admission 的测试必须覆盖：每个 app 精确一个 pool、schema scope、max 3/2、同进程 aggregate 不超过 5、pool error/close/reinitialize 生命周期、显式 transaction client injection、默认逐用例 rollback，以及真实 commit/跨连接测试的隔离和清理例外。
- G3 contract policy 只锁定本节预算文本；不得把静态合同通过描述为运行时验证。当前 G3 已在 PR Shared CI Run 52927289926 通过；pool/transaction/rollback runtime admission 仍 PENDING。G4 业务 schema、route、seed-admin 与源码 ownership migration 在该 admission 完成前仍禁止启动。


### 130.10.1 G1 — pool lifecycle, transaction injection and rollback harness contract

- Pool ownership is one process-singleton pool per app runtime, with fixed app-owned capacities SSO=3 and Calendar=2. Both use the existing transition `DATABASE_URL`; same-process aggregate is 5. No runtime env override, per-request pool, retry-created pool or implicit root fallback is allowed.
- First initialization is single-flight and immutable; repeated imports/HMR reuse the same owner instance. Each owner exposes idempotent async close and awaits `pool.end()`. Close errors propagate; no hidden replacement pool or automatic recreation is allowed. Pool error logs must not contain credentials/connection strings.
- The old root aggregate pool remains a legacy-only transitional runtime. Until all old root consumers and the Legacy Calendar Role Compatibility activation conditions pass, app pools may run only in isolated tests/CI and must not be enabled for production business traffic. Root pool plus two active app pools is forbidden.
- Every app service uses the owner-specific transaction type. A supplied transaction is authoritative through nested service calls; no singleton fallback, cross-app transaction, hidden connection or external network call inside a transaction.
- The rollback helper receives the exact owner runtime, wraps each ordinary PostgreSQL test in one outer transaction, passes the transaction-bound client through the complete call graph, uses nested savepoints where needed, and rolls back with a private sentinel. It must not import root `db` or infer the owner.
- Explicit commit exceptions are restricted to actual separate-connection concurrency/lock-wait tests, commit-visibility tests, pool lifecycle tests and isolated HTTP handlers running in another process. Every exception needs explicit isolation and cleanup/postcondition assertions.
- G4 runtime tests must prove pool count/capacity/lifecycle, single-flight initialization, aggregate budget, close/reuse rejection, error behavior, transaction propagation, savepoint nesting, rollback postconditions, and exception cleanup. This contract is DOCUMENTED, not IMPLEMENTED.


### 130.10.2 G3 static admission implementation (CI_VERIFIED)

- The read-only checker validates ADR-037 §9.1, this Blueprint subsection, G3 boundary gate §6.8, the central traceability matrix and the decision register.
- Its policy tests remove every required clause independently and inject forbidden claims that G3 has implemented runtime behavior. CI enforces 100% line/branch/function coverage.
- Initial exact PR Shared CI Run `52952188329` identified two checker wording mismatches against this canonical subsection; only the checker fragments are corrected. The contract text and required behavior remain unchanged.
- Exact Push CI Run `52953220084` and PR Shared CI Run `52953230987` both succeeded. The G3 checker, clause-by-clause negative fixtures and 100% line/branch/function coverage are CI_VERIFIED. This proves static contract consistency only; G4 runtime acceptance remains PENDING.


## 130.10.6 G4 — explicit executor injection closure (implementation and exact CI verified)

### Required executor APIs and production callsites

- `lib/calendar-drizzle.ts` now requires an explicit `CalendarDatabase` executor for all 16 exported service APIs; no public Calendar service retains `database = db`. Nested `.transaction()` calls remain intact, so a supplied outer transaction continues to use same-connection savepoints rather than opening a hidden root connection.
- `getCalendarBootstrap` requires a `Database` executor and passes that exact executor to both settings and festival services. The two service operations still run as independent transactions under `Promise.all`; this change does not claim a shared repeatable-read snapshot. `getHolidayDataForYear` likewise requires a `Database` executor; the Calendar year and festival-management pages pass the transitional root executor explicitly.
- The four Calendar Route Handler callsites that previously passed `undefined` to Calendar service defaults now pass the transitional root executor explicitly: admin ChinaFestival collection/item routes, custom-festival item route, and Calendar settings route. Existing explicit executor calls remain unchanged.
- `lib/session.ts` no longer imports or captures the root `db`. Current-session resolution, current-user projection, legacy session revocation, session expiry lookup, password-session issuance, OPAQUE session issuance and logout all require a caller-supplied `Database`. The 11 page/layout and 22 Route Handler modules that consume these APIs now pass the current transitional root executor explicitly. This is executor injection only: the resolver still reads existing SSO AuthSession/User/UserCredential records and the approved legacy `User.role` fact; no Calendar-owned ApplicationSession or role adapter is claimed.
- `enforceAuthRateLimit` no longer has a default `applicationDb` parameter. Every existing direct Route Handler call passes the transitional root executor explicitly. The existing cleanup scheduler remains conditional on executor identity being exactly `applicationDb`; the current explicit root singleton preserves behavior. Any future App-owned executor must provide an explicit cleanup lifecycle rather than silently losing or duplicating periodic cleanup.
- The rollback/test fixture helpers no longer import the root `db` implicitly. `withRollbackTransaction`, `deleteUserFixtures` and `createUserWithCredential` require an explicit `Database` argument. All 24 integration suites using the outer rollback helper, and all reviewed committed-fixture create/cleanup callers, pass the test executor explicitly. The sentinel rollback and nested savepoint behavior are unchanged. Separate-connection concurrency, commit-visibility and isolated Next.js HTTP tests remain registered exceptions with their existing cleanup/postconditions; append-only AuthAuditEvent rows remain retained.
- `calendarVersionDatabase` remains a named, explicit transitional root alias for version-service callers; it is not an implicit default parameter and is not an App-owned pool.

### Admission disposition and retained blockers

- This package makes executor ownership explicit at the reviewed Calendar, session, rate-limit, holiday-data and test-helper call boundaries. It does not create app pools, pool factories, App-owned schemas or per-app migration authorities. The legacy root aggregate runtime remains the only active runtime during this transition.
- No HTTP method, route path, Cookie/session contract, role value, Operation Catalog entry, operationKey, audit event name/metadata, schema, migration, ACL or business result semantics are intentionally changed. Existing legacy role reads remain fail-closed and are not moved into the SSO SDK or OIDC identity.
- Preserve the approved connection budget for the next runtime step: SSO max=3, Calendar max=2, same-process aggregate max=5. Do not enable production app pools alongside the legacy root pool. The current executor arguments are explicit transitional root references, not evidence of app-owned runtime ownership.
- Rate-limit cleanup still relies on exact root executor identity; the next app-owned runtime design must define cleanup ownership. Calendar bootstrap remains two independent transactions, not one snapshot. The Calendar version alias remains transitional.
- Separate blockers remain: recoverable cross-domain registration saga; Calendar-owned explicitly qualified parameterized raw-SQL AuthAuditEvent INSERT on the Calendar business transaction; Legacy Calendar Role Compatibility adapter and eventual Calendar-owned ApplicationSession; App-owned SSO/Calendar pool lifecycle; and isolated app-specific rollback/HTTP/concurrency runtime acceptance.
- Source commit `a2dbc766c16b3f0adb543ff4d3264e0df658b5d4` is CI_VERIFIED: Push CI Run `52969314645` Success (Shared CI intentionally skipped because the PR is open); exact PR Shared CI Run `52969319708` Success, 53/53 steps, including both G3 admission gates, Typecheck, unit/PostgreSQL integration tests, audit ACL/trigger cleanup and Next.js production build. CI used an isolated temporary PostgreSQL service; no local DB or local test run is claimed. Executor injection closure is IMPLEMENTED / CI_VERIFIED. Overall G4 runtime admission remains PENDING until App-owned pool lifecycle and subsequent real PostgreSQL transaction/rollback/exception acceptance complete.

## 130.10.7 G4 — isolated App-owned runtime / test lifecycle (implementation snapshot; exact CI passed)

### App-owned Pool lifecycle

- Added `apps/sso/db/runtime.ts` and `apps/calendar/db/runtime.ts`. Each module constructs exactly one owner-specific `pg.Pool` and one schema-scoped Drizzle client, with immutable constants SSO max=3 and Calendar max=2. Both use the approved transition `DATABASE_URL` and therefore connect to the same physical PostgreSQL during Stage 1 G4; their per-process aggregate configured maximum is 5.
- Runtime creation is process-singleton through app-specific `globalThis` state, so repeated imports/HMR reuse the same owner instance. The configured URL is immutable while initialized. Missing/non-PostgreSQL URL or any environment other than `DATABASE_ENVIRONMENT=test` fails closed. No `DATABASE_POOL_MAX` override is read; capacities are source-owned constants.
- Each owner exposes idempotent async `close()`; it returns the same close promise to concurrent/repeated callers and awaits `pool.end()`. A closing/closed runtime rejects new database getter access and rejects subsequent `get*DatabaseRuntime()` calls; no hidden replacement Pool or automatic recreation is allowed.
- Pool error handlers log only the structured event and PostgreSQL error code/name. Connection strings, credentials and query parameters are not emitted.
- `apps/sso/db/schema/index.ts` and `apps/calendar/db/schema/index.ts` are intentionally empty schema projections for lifecycle admission only. No business schema/table is moved, duplicated or newly created in this package. The root aggregate schema/runtime remains the only production business runtime during this transition; the App-owned clients have no production consumer and are guarded to test environments only.

### Isolated PostgreSQL runtime acceptance harness

- `withRollbackTransaction` is now an app-neutral generic test utility. It accepts the exact caller-owned database executor and no longer imports/infer/falls back to the root aggregate Database type. The sentinel rollback and nested-savepoint contract is retained.
- Added `tests/app-owned-runtime.integration.test.ts` plus one owner-local test bridge under each App. The root test imports neither App-private runtime; Node `--import` preloads each bridge, and each bridge imports only its own App runtime. Both Pools therefore coexist in the same isolated test process. The suite verifies repeated access returns the same singleton; the two owners are distinct; actual Pool diagnostics report one connection per owner and max 3/2; the simultaneously active configured aggregate max is 5; both connect to the same CI test database; owner-local outer rollback and nested-savepoint probes leave no temp table behind; and close is idempotent, awaited, and permanently rejects runtime/database reuse. The child process sets `DATABASE_POOL_MAX=1` to prove the App-owned capacities remain fixed.
- The test runner executes legacy-root integration suites in their existing child process, waits for that process to exit, then runs the App-owned runtime suite in a separate child process with both owner-local bridge modules preloaded via Node `--import`, and only afterward starts the isolated OPAQUE HTTP process. Thus SSO and Calendar App Pools coexist to prove aggregate max=5, while the transitional root Pool is never active in that process. The App-owned suite runs only against the CI temporary PostgreSQL service and closes both Pools before its process exits.
- Extended `check-drizzle-runtime-contract.mjs` to statically enforce one Pool per App, fixed 3/2 capacities, schema-scoped Drizzle construction, test-only activation, idempotent awaited close, no environment capacity override, safe error logging and Prisma-free scans including `apps/`.

### Admission limits and remaining work

- This is isolated CI/test runtime lifecycle scaffolding, not production runtime cutover. The App schema projections are empty; all production routes/services/session/rate-limit/holiday-data consumers continue using the legacy root runtime. Do not enable App pools for production traffic, and do not run them concurrently with the legacy root Pool.
- The current runtime integration test proves same-process SSO/Calendar pool coexistence, same-database connection, one connection per owner, fixed max budget, rollback/savepoint and close/reuse semantics. It does not yet close the complete G4 admission: pool error event injection/close-error behavior, compiler-derived transitive callback/dynamic-import ownership, explicit App-owned rate-limit cleanup scheduling, real HTTP/DB authorization and cross-connection concurrency/commit-visibility exception cleanup remain to be completed or explicitly evidenced.
- Separate business blockers remain unchanged: recoverable registration saga; Calendar-owned explicitly qualified parameterized raw-SQL AuthAuditEvent INSERT in the Calendar transaction; Legacy Calendar Role Compatibility adapter and Calendar-owned ApplicationSession; eventual SSO/Calendar business schema ownership migration; Stage 6/7 physical DB and credential/migration-history separation.
- Source and documentation package is committed at tested HEAD `0dc80b35e4a683c06ef0eccbea35ac52578a9bf1`; Push CI Run `53002452357` Success and PR Shared CI Run `53002462115` Success (53/53). The App-owned runtime integration subtest passed. No local DB or local tests are claimed. Overall G4 runtime admission remains PENDING until pool error/close-error fault injection, transitive callback/dynamic-import ownership, App-owned rate-limit cleanup, and remaining real PostgreSQL/HTTP/concurrency exception acceptance gates pass.

## 130.11 GOV-ARCH-010 — Calendar audit direct-append transition exception (2026-12-31)

- 用户明确选择 ADR-037 方案 B：Stage 1 G4 同一物理 PostgreSQL 过渡期，Calendar owner 可以继续向统一 `public."AuthAuditEvent"` 直接追加现有 Catalog 已登记的 Calendar 审计事件。
- Calendar audit writer 必须使用显式限定表名、参数化 INSERT；禁止导入 SSO 私有 schema/table/client/service，禁止 search_path 或未限定 raw SQL。AuthAuditEvent 不加入 Calendar schema projection，也不得在 SSO/Calendar 两份 projection 中重复定义。
- INSERT 必须使用所属 Calendar 业务 transaction；审计写入失败必须使对应 Calendar 业务写入 rollback。仅使用现有 ACL 授予的 INSERT 能力；禁止 UPDATE、DELETE、TRUNCATE、DDL、ownership 或 trigger。
- 只允许现有 Catalog operationKey/eventType 与严格 metadata allowlist；不得写入 SSO identity/credential/session/OPAQUE/device/authorization governance events，不改变 event names、operationKeys、HTTP/cookie/session 语义。
- 这是限于 Stage 1 G4 的表级 raw-SQL capability，不是 Calendar 获得统一审计账本所有权，也不是永久跨域访问许可。不得以此例外保留 root aggregate Drizzle runtime 或跨 app 私有 import。
- Stage 6/7 物理 DB 分离必须移除直接 INSERT，改为 Calendar-owned Outbox 与 Calendar 业务状态同事务提交，再由受控投递器调用 SSO audit receiver；必须覆盖幂等、重试、告警、死信/恢复、审计完整性与 fail-closed。不得无审计双写或自动延长例外。
- 本次仅冻结边界；pool/transaction/test rollback runtime admission 通过前，不修改 Calendar audit writer、schema、route、migration 或业务事务。G4 验收必须验证参数化/限定 INSERT、所属事务原子性、audit-failure rollback、ACL 与 metadata allowlist。
- 本例外 APPROVED / DOCUMENTED / CI_VERIFIED（PR Shared CI Run 52948304015 的 AuthAuditEvent ownership/ACL static policy gate）；尚未 IMPLEMENTED。

## 130.12 — Legacy Calendar Role Compatibility（2026-12-31，G0 approved）

用户已批准 ADR-036 §10 的限期旧单体角色兼容读取契约。旧根目录未迁移消费者暂时继续以现有 User.role 为唯一角色事实来源，但只能经明确标记的 root compatibility adapter 读取；缺失、未知、不一致或读取失败一律 fail closed，不得默认 USER 或放行 ADMIN。角色不得进入 SDK identity、OIDC claims、SSO schema projection 或平台角色模型。

该兼容路径不创建新表/package/API，不复制角色，也不允许 Calendar runtime 越权读取 SSO 私有表。旧根聚合 runtime 不得与正式双 app pools 并存形成第三个 pool。双 app runtime 正式启用前，必须完成旧消费者迁移、Calendar-owned ApplicationSession/role mapping/logout/back-channel adapter，并通过实际 HTTP、PostgreSQL、授权与撤销验收。角色数据逐用户核对完成前不得移除旧路径。

本决策只冻结 G0；G1/G2 文档和矩阵已同步，G3 自动化准入合同已实现并由精确 PR Shared CI Run 52948304015 CI_VERIFIED；这只验证文档/策略一致性，不代表旧 adapter 或 Calendar runtime 已实现。当前唯一 ACTIVE 仍为 GOV-ARCH-010；当前子步骤为既有 pool/transaction/rollback runtime admission，不启动业务源码迁移。

### 130.10.3 G4 runtime admission — current source evidence (2026-12-31)

- `lib/db/client.ts` is still the sole root aggregate runtime: one module-level `pg.Pool`, process-global singleton, aggregate schema import, and environment-configurable `DATABASE_POOL_MAX` constrained to 3–5. It does not yet expose app-owned pool factories, fixed SSO/Calendar capacities, single-flight async initialization, or an explicit idempotent awaited close lifecycle.
- `Database` and `DatabaseTransaction` are derived from that aggregate root schema/client. They are not yet owner-specific types suitable for proving schema-scoped SSO and Calendar runtimes.
- `apps/sso/package.json` and `apps/calendar/package.json` remain workspace shells. No app-owned schema entrypoint/runtime client has been established. `drizzle.config.ts` still includes `./lib/db/schema/index.ts` plus future app schema globs in the single root migration stream; moving table definitions must avoid duplicate exports/definitions.
- `lib/calendar-drizzle.ts` and `lib/calendar-version-drizzle.ts` still default to root `db`; both import the aggregate schema including SSO `User`, use `User.role` for Calendar authorization, and expose aliases to the root database. The Calendar version module also uses root transaction types. These are compatibility consumers, not evidence of Calendar-owned schema/runtime.
- `lib/session.ts` still uses root `db` and aggregate `AuthSession` / `UserCredential` / `User` data, including the transitional Calendar `User.role` read. The approved legacy compatibility boundary remains necessary until all old consumers are migrated and HTTP/DB/authorization/logout/back-channel acceptance is complete.
- `lib/security/account-registration.ts` currently writes SSO `User`, Calendar `CalendarSettings`, and `AuthAuditEvent` within one root transaction. This is a cross-domain writer that must be replaced by the approved synchronous recoverable provisioning saga before app-owned runtimes can be independently authoritative.
- `lib/security/calendar-audit.ts` currently inserts the shared `AuthAuditEvent` through the Drizzle table object. The approved transition contract instead requires Calendar-owned parameterized, explicitly qualified raw SQL INSERT on the Calendar business transaction; this writer has not yet been converted.
- `tests/helpers/with-rollback-transaction.ts` imports root `db` directly and opens the outer rollback transaction against that global runtime. Existing auth, Calendar data and OPAQUE integration suites use this helper. Calendar HTTP integration suites query root `db` from the test process while exercising a separate Next.js process and therefore need explicit classification as non-rollback/isolated HTTP exceptions with deterministic cleanup.
- Some SSO service APIs already accept `Database | DatabaseTransaction` injection, but this is only local function-level capability: the current types remain root-aggregate types and complete route-to-service transaction propagation has not been proven. `scripts/check-drizzle-runtime-contract.mjs` still asserts exactly one root shared pool, so its contract must be replaced as part of the controlled runtime cutover rather than weakened prematurely.
- This is a targeted source evidence snapshot, not a claim that every route/service consumer has been exhaustively inventoried. No app pool was instantiated, no schema/source was moved, and no database behavior changed. The next G4 substep is to complete the transitive consumer and test-exception inventory, then design an isolated runtime factory/test harness that cannot coexist with the legacy root pool in production.


## 130.10.4 G4 — direct runtime consumer and test-exception inventory (source snapshot 7b92b7f16154110c17a234dc658621a15511a1cb)

### Runtime and production consumer edges

- The source inventory reviewed all 31 `app/api/**/route.ts` Route Handler files, all server page/layout entrypoints in the current app tree, the DB-owning modules in `lib/`, and the DB-related maintenance/test scripts. This is a direct-import and bounded call-site inventory; it is not a claim that a complete static/dynamic transitive transaction call graph has been proven.
- Of the 31 Route Handler files, 22 directly import the root `lib/db/client` runtime and/or its aggregate schema. The remaining DB-backed paths reach it indirectly through `lib/session.ts`, `lib/calendar-drizzle.ts`, or `lib/calendar-version-drizzle.ts`. The server page/layout layer also continues to consume `lib/session.ts`; several Calendar pages pass the root `db` explicitly while other Calendar entrypoints rely on service defaults.
- `lib/session.ts` executes raw SQL against `AuthSession`, `User`, and `UserCredential`; it returns sessionId, credentialVersion, deviceId/deviceOwnerId and the legacy `User.role`. This remains the legacy compatibility dependency and cannot be moved into the SubjectId-only SDK. The transitional Calendar role read remains fail-closed and is not evidence of the future Calendar ApplicationSession adapter.
- `lib/calendar-drizzle.ts` imports the aggregate schema and root `db`; multiple service functions default their database argument to that root client. `lib/calendar-bootstrap.ts` explicitly passes `undefined` to those defaults and falls back to root `db`. Calendar admin authorization still locks/reads `User.role`.
- `lib/calendar-version-drizzle.ts` imports the root aggregate client/schema and exports `calendarVersionDatabase` as an alias of root `db`; its Route Handlers pass that alias explicitly. Its transaction-taking functions therefore still accept root-derived `Database | DatabaseTransaction` types.
- `lib/auth-rate-limit.ts` defaults to root `applicationDb`; 15 authentication/recovery Route Handler files call `enforceAuthRateLimit` without an owner-specific database argument. This is an explicit SSO runtime injection/cutover consumer set, not an independent pool.
- The core service modules accepting root-derived database/transaction types include account/device/profile audit, account registration, auth persistence/session revocation, device enrollment, login audit, OPAQUE registration/login-state/recovery, password change/reset and Calendar audit/data/version services. Local acceptance of `Database | DatabaseTransaction` does not establish that every caller passes the correct owner executor or that no default root fallback remains.
- Cross-domain blockers remain unchanged: `account-registration.ts` writes SSO User, CalendarSettings and AuthAuditEvent in one root transaction; `calendar-audit.ts` still uses the aggregate Drizzle table object instead of the approved Calendar-owned explicitly qualified parameterized INSERT; no Calendar ApplicationSession runtime exists.

### CLI and maintenance runtime consumers

- Five operational scripts still import the root `db/pool`: `seed-admin.ts`, `seed-china-festivals.ts`, `seed-opaque-test-account.ts`, `audit-auth-key-registry.ts`, and `register-auth-key-metadata.ts`. Their current explicit `pool.end()` calls are CLI lifecycle behavior, not an app-owned runtime factory.
- Other database maintenance paths create their own short-lived `pg.Pool` or `pg.Client`: system-data seeding, disposable baseline/forward-migration verification, catalog export, test-trigger cleanup, database-target assertions, role provisioning and reset. These must remain separately bounded CLI/migration lifecycles; they are not permission to create extra long-lived application pools.

### Integration test and cleanup classification

- The repository contains 64 test/spec files, including 30 PostgreSQL/HTTP/protocol integration suites. Twenty-four integration suites import `withRollbackTransaction`; this is a suite-level count, not a claim that every test case in those suites is rollback-only.
- The rollback helper itself imports root `db`, opens one outer transaction and rolls back via a sentinel exception. Ordinary tests pass the transaction-bound client into fixtures/services; nested Drizzle transactions become savepoints. The helper explicitly must not be used for cross-connection concurrency, lock waits, commit visibility or a separate HTTP process.
- Four suites exercise actual HTTP in isolated Next.js child processes: account management, Calendar admin, Calendar user and OPAQUE login. They stop the child process in `finally`, then invoke fixture cleanup. The integration runner executes the OPAQUE HTTP suite after the core suites because it commits audit rows, then runs the audit-trigger cleanup script.
- Real concurrency/commit exceptions also occur as individual test cases inside several helper-using suites. Source evidence identifies committed, separately connected fixture paths in auth persistence, Calendar data/version operations, device-enrollment completion/issuance, OPAQUE recovery completion/email/login-state/recovery-code/registration flows, and password-reset email-control. The dedicated `opaque-login-completion.integration.test.ts` is a separate-connection concurrency suite without the rollback helper; `opaque-protocol.integration.test.ts` does not use PostgreSQL. These concurrency cases must remain outside the outer rollback transaction and must retain their own fixture cleanup/postconditions.
- `deleteUserFixtures` and `createUserWithCredential` currently use root `db`. Fixture deletion spans both SSO and Calendar tables and therefore must be split into owner-specific cleanup operations or a deliberately isolated test orchestrator when app runtimes become separate. It deliberately does not delete `AuthAuditEvent`; committed test audit rows remain append-only and the runner orders suites to avoid contaminating global ledger assertions.
- `installAuditFailureTrigger` uses a separate `pg.Client` with the migration URL to install test-only triggers/functions under an advisory lock; `cleanup-test-audit-triggers.mjs` removes those objects after the suite runner. Trigger setup/cleanup is a distinct privileged test lifecycle and must not be hidden inside an application runtime pool.

### Admission disposition

- Direct runtime consumer and test-suite exception inventory is now documented for the reviewed source paths. No runtime, schema, migration, route, test behavior, CI workflow or Manifest asset path changed in this evidence-only batch.
- The transitive Route → Service → Transaction → DB graph is still PARTIAL_OPEN: every injected callback, nested transaction/savepoint, default argument, raw SQL executor and test fixture callsite must be verified before App-owned pools can be enabled. In particular, the root-bound session resolver, Calendar defaults/bootstrap, rate-limit default, dual-domain fixture helpers and cross-connection concurrency exceptions remain explicit migration prerequisites.
- G4 runtime admission remains PENDING. Do not instantiate production App pools, remove the legacy root runtime, migrate schema ownership, or begin business-source movement from this inventory alone. The transaction propagation/default-fallback closure identified by this inventory is now implemented and CI_VERIFIED in §130.10.6; the isolated App-owned rollback/runtime harness is now implemented and CI_VERIFIED in §130.10.7. The current next bounded substep is remaining runtime admission closure: pool error/close-error fault injection, transitive callback/dynamic-import ownership, rate-limit cleanup lifecycle ownership, and real PostgreSQL HTTP/DB/concurrency/commit-visibility exception acceptance.
- Exact source baseline: `7b92b7f16154110c17a234dc658621a15511a1cb`; exact Push CI Run `52957037172` and PR Shared CI Run `52957043039` passed before this documentation-only update. PR #72 remains Open / Draft / Unmerged.


## 130.10.5 G4 — transaction propagation and implicit root-executor review (source snapshot a382514e8c5fb5e6d5ac989f6f3f01b887fdcdd9)

### Root executor escape points

- Reviewed all 72 `lib/**/*.ts(x)` modules and all 31 API Route Handler files at the exact source snapshot. This closes the direct module inventory for the current tree; it does not prove a compiler-derived transitive call graph or runtime behavior.
- The existing root `lib/db/client.ts` exports one module/globalThis singleton `db` and `pool`, accepts `DATABASE_POOL_MAX` from 3 through 5, and exposes a root-bound `withDatabaseTransaction`. It has no App-owned lifecycle interface that performs idempotent close and awaits `pool.end()`. No SSO/Calendar App-owned pools are currently implemented.
- The following root-bound escape points are confirmed: `lib/session.ts` performs direct AuthSession/User/UserCredential SQL and calls `revokeAuthSession(db, ...)`; `createAuthSession` / `createOpaqueAuthSession` persist through root `db`; `lib/auth-rate-limit.ts` defaults its executor to `applicationDb`; `lib/calendar-drizzle.ts` has 15 service APIs with `database = db` defaults; `lib/calendar-version-drizzle.ts` exports `calendarVersionDatabase = db`; and `lib/holiday-data.ts` reads Calendar tables through root `db`.
- Four Calendar Route Handler files pass explicit `undefined` into Calendar service parameters, and `lib/calendar-bootstrap.ts` does the same for both settings and festival reads. This is an intentional JavaScript default-parameter fallback in the current code, but it hides runtime ownership at the call boundary. The calendar year page also imports root `db` directly for China festival data and calls `getHolidayDataForYear`, which itself reads through root `db`.
- Fifteen authentication/recovery Route Handler call sites invoke `enforceAuthRateLimit` without supplying its database argument. The rate-limit module's periodic cleanup is intentionally scheduled only when the executor is exactly the root `applicationDb`; a future injected App executor must preserve an explicit cleanup lifecycle rather than silently losing or duplicating cleanup.
- The 22 Route Handler files directly importing the root DB client/schema, the Calendar version alias users, and the Calendar default-parameter users are separate source-edge categories and must not be added together as though they were disjoint counts. The detailed route/service call map remains in the current source review notes; no source path changed in this evidence-only substep.

### Transaction propagation semantics

- Many service APIs accept `Database | DatabaseTransaction` and call `.transaction(...)` on the supplied executor. When the caller supplies a Drizzle transaction, this opens a nested transaction/savepoint on that same transaction connection; it does not, by itself, fall back to the root pool. The existing rollback test helper intentionally permits these nested savepoints under its outer rollback transaction. This behavior is therefore a propagation-preserving nesting pattern, not evidence of an extra pool, but the exact savepoint boundaries and error recovery semantics must remain covered by tests.
- Services that operate directly on their supplied executor include the rate-limit bucket UPSERT, password-reset request audit append, OPAQUE login-state consumption, and tx-only Calendar audit writers. `completeRecoveryWithChallenge` and `revokeUserAuthSessions` explicitly pass/use a transaction executor in their callback/argument contracts.
- The route/service preflight patterns reviewed are guarded by revalidation under transaction/locks: device-enrollment completion first locates a candidate and then locks/rechecks it in the transaction; OPAQUE account-recovery email confirmation follows a candidate-then-lock/recheck pattern; password-reset validates the token again during transactional consumption; login session issuance checks the credential version after locking the user. These preflight reads must not be mistaken for an unguarded write path.
- `getCalendarBootstrap` uses `Promise.all` for settings and festival service calls; those service calls each create their own transaction and audit append, so the combined bootstrap is not one repeatable-read snapshot. This is an observed consistency boundary requiring explicit acceptance or a shared transaction in a later design; it is not silently described as atomic.
- Password-reset email delivery occurs after token/email reservation transactions complete; no external HTTP call was found inside the reviewed DB transaction callbacks. OPAQUE library calls inside a transaction are in-process protocol operations, not outbound HTTP.

### Remaining cross-domain and runtime blockers

- `account-registration.ts` still creates User, CalendarSettings and AuthAuditEvent in one root transaction; the approved recoverable registration saga remains unimplemented.
- `calendar-audit.ts` still appends with `tx.insert(authAuditEvent)`, not the approved Calendar-owned explicitly qualified, parameterized raw SQL INSERT exception.
- The legacy `session.ts` role/session resolver remains a root SSO data dependency used by Calendar pages/routes. It must be replaced only after the Calendar-owned ApplicationSession and compatibility mapping are ready; do not remove the approved legacy role adapter prematurely.
- Root-bound fixture helpers and the rollback helper remain migration blockers. Their transaction/savepoint behavior must be retained for ordinary integration tests, while real concurrency, commit visibility and independent HTTP process suites remain isolated exceptions. Committed `AuthAuditEvent` rows remain retained; audit trigger setup/cleanup remains a separate migration-role test lifecycle.

### Admission disposition and next implementation boundary

- The 72-module library scan and 31-route scan are complete for direct imports, explicit executor arguments, default arguments and visible transaction call sites. The transitive graph remains PARTIAL_OPEN for callback-mediated calls and dynamic imports; the current findings identify the concrete root-executor escape points to close.
- The next source package identified by this snapshot is implemented and CI_VERIFIED in §130.10.6: required executor arguments are explicit across Calendar, session, rate-limit, holiday-data and rollback/fixture boundaries, while the legacy root runtime remains the explicit transitional executor. The follow-up isolated App-owned runtime/test lifecycle is also implemented and CI_VERIFIED in §130.10.7 (commit 0dc80b35e4a683c06ef0eccbea35ac52578a9bf1; Push CI 53002452357 Success; PR Shared CI 53002462115 Success, 53/53). The current next substep is remaining G4 runtime admission closure for pool fault injection, transitive executor graph, rate-limit cleanup ownership and real PostgreSQL HTTP/concurrency exceptions; preserve SSO max=3 / Calendar max=2 / same-process aggregate max=5.
- Preserve nested savepoint behavior where a service is intentionally called with an outer transaction; do not replace it with a second root connection. Keep the Calendar audit raw-SQL exception, registration saga, legacy session adapter and test cleanup as explicit separate blockers.
- This remains an evidence-only substep: no source, schema, migration, test behavior, CI workflow or Manifest path changed. G4 runtime admission remains PENDING. Exact source baseline: `a382514e8c5fb5e6d5ac989f6f3f01b887fdcdd9`; Push CI Run `52960751219` detected the PR and skipped duplicate Shared CI; PR Shared CI Run `52960758905` passed (51/51 steps). PR #72 remains Open / Draft / Unmerged.


## 130.10.8 G4 — App-owned Pool lifecycle fault-injection and terminal close semantics

- 用户批准：`pool.end()` 失败定义为终态失败（terminal failure）。runtime 不自动重试、不重建 Pool，向调用者传播原始失败；恢复由进程级生命周期管理者负责，而不是 runtime 自行恢复。
- SSO 与 Calendar runtime 将 Pool 构造和 Drizzle client 构造收敛到 owner-local factory。生产路径固定使用 `pg.Pool` 和 schema-scoped Drizzle client；test-only factory 仅在 `DATABASE_ENVIRONMENT=test` 下可调用，G3 checker 限制消费方为各自 owner 的 `apps/*/tests/runtime-test-bridge.ts`。
- lifecycle fault-injection 覆盖固定 pool budget、单次构造、Pool error event 的脱敏日志、close pending 时拒绝访问、close Promise 稳定幂等、成功关闭后终态拒绝访问、`pool.end()` rejection 原样传播、失败后不 retry、不重建 Pool。SSO max=3、Calendar max=2，aggregate=5 保持不变。
- 当前 runtime 的 close 语义明确为 open → closing → closed；close failure 也进入 closed。失败 Promise 被缓存，后续 close 返回同一 Promise。没有自动 retry 或 hidden replacement pool。
- 本次仅关闭 Pool lifecycle fault-injection 这一子项；rate-limit cleanup lifecycle owner、transitive executor graph 与真实 PostgreSQL HTTP/concurrency/commit-visibility exception inventory 仍保持 OPEN，不得据此宣称 G4 runtime admission 完成。
- 最终验收证据：HEAD `9ed234e52c253f35f8264db32c649a043996b664` 的 Push CI Run `53075525481` Success（检测到开放 PR 后 Shared CI job 按设计 skipped）；精确 PR Shared CI Run `53075529818` / Job `164352885266` Success，53/53 steps。该精确 SHA 已验证本节 fault-injection。详细剩余 runtime/test admission findings 见 §130.10.9；PR #72 继续 Open / Draft / Unmerged。


## 130.10.9 G4 — rate-limit cleanup ownership and integration-test exception inventory (source baseline `9ed234e52c253f35f8264db32c649a043996b664`)

### Rate-limit execution and cleanup ownership

- Reviewed `lib/auth-rate-limit.ts` and all direct Route Handler callers. Fifteen authentication/recovery Route Handler files explicitly pass the transitional root `db` singleton (some import it as `drizzleDb`) to `enforceAuthRateLimit`; there is no remaining implicit default executor. The rate-limit UPSERT itself executes on the supplied executor. The 15 caller paths are: `auth/device-enrollment/{start,finish}`, `auth/forgot-password`, `auth/login`, `auth/opaque/login/{start,finish}`, `auth/opaque/recovery/{start,confirm-email,verify-code,registration/start,registration/finish}`, `auth/opaque/registration/{start,finish}`, `auth/register`, and `auth/reset-password`. Logout has no rate-limit bucket.
- Cleanup is not a timer or separate worker. A module-local `cleanupCounter` increments after every consumed bucket; each process schedules a cleanup after every 100 bucket consumptions, including denied requests. It runs only when the exact executor object is the legacy root `applicationDb`; a transaction executor or either App-owned database does not trigger it.
- The cleanup is a detached best-effort `DELETE` on the same root Database object for `authRateLimit.updatedAt < now - 48 hours`. It is not part of the caller's business transaction. The Promise is neither retained nor awaited; all failures are silently caught. There is no single-flight guard, explicit drain hook, or root Pool close hook in `lib/db/client.ts`. Multiple application processes have independent counters and can each schedule their own cleanup.
- Current transitional owner is therefore the legacy root runtime by object identity and process lifetime, not an explicit managed background-task lifecycle. This is sufficient to describe current behavior but is not an accepted future SSO App-owned lifecycle: before rate-limit callers move to the SSO Pool, decide whether cleanup is removed, externally scheduled, or explicitly owned/drained by the SSO runtime before `pool.end()`. Do not make Calendar responsible for the SSO-owned `authRateLimit` table; do not attach cleanup to a request transaction; do not start a second root/App cleanup worker.

### Integration-test classification and real cleanup postconditions

- The current tree contains 31 `*.integration.test.ts` suites: 24 import the app-neutral `withRollbackTransaction(database, operation)` helper; four run actual Next.js HTTP child processes; one is the isolated App-owned runtime lifecycle suite; one dedicated OPAQUE login-completion suite exercises committed cross-connection concurrency without the rollback helper; and one OPAQUE protocol suite has no PostgreSQL dependency.
- The 24 rollback-helper suites are: account-devices-audit, account-page-audit, account-profile-audit, account-registration-audit, audit-ledger-immutability, auth-persistence, auth-session-version, calendar-data, device-enrollment-challenge, device-enrollment-finish, device-enrollment-issuance, login-failure-audit, login-logout-audit, opaque-account-recovery-completion, opaque-account-recovery-email, opaque-auth-session, opaque-login-state, opaque-recovery-code-consumption, opaque-recovery-code-store, opaque-recovery-registration, opaque-registration-challenge, password-credential-audit, password-reset-email-control, and password-reset-request-audit. The helper accepts the exact owner Database supplied by each test, opens one outer transaction, and throws its sentinel after a successful callback so PostgreSQL rolls back; nested Drizzle transactions remain same-connection savepoints. It does not import or fall back to the legacy root database.
- The rollback helper is a suite-level classification, not proof that every test case is rollback-only. Cross-connection concurrency, lock-wait/expiry revalidation, and commit-visibility cases use committed fixtures and explicit postconditions. Reviewed exception-bearing suites include auth-persistence (recovery single-consumption, lock-wait expiry, user-session revocation race, key-rotation race, 40-way rate-limit UPSERT); auth-session-version (User-row lock/session-credential race); calendar-data (version/import concurrency); device-enrollment-finish and device-enrollment-issuance (challenge completion/issuance/logout races); OPAQUE recovery completion/email/login-state/recovery-code-store/recovery-code-consumption/recovery-registration/registration-challenge (single-winner, lock-order, expiry-after-lock and per-owner serialization); opaque-login-completion (cross-connection login completion); and password-reset-email-control (shared singleton budget and half-open probe concurrency). Each such test must remain outside a single outer rollback transaction when it relies on multiple connections or committed visibility.
- Four HTTP suites—Account Management, Calendar admin, Calendar user and OPAQUE login—start real Next.js child processes. Their test fixtures are committed and read back through the test DB; `finally` stops the child and invokes `deleteUserFixtures`. The OPAQUE HTTP suite additionally closes its SMTP sink, removes its temporary key directory and Next build output, and deletes its explicitly seeded rate-limit keys. The runner executes core integration suites, then the isolated App-owned runtime suite, then OPAQUE HTTP, and finally the audit-trigger cleanup script. The OPAQUE suite is ordered last among HTTP/core suites because its committed audit event would contaminate global audit assertions if run concurrently.
- `deleteUserFixtures` uses its explicitly supplied Database and one cleanup transaction to remove SSO and Calendar-owned user fixtures in logical-reference order. It deliberately does not delete append-only `AuthAuditEvent` rows. Non-user fixtures have their own cleanup: rate-limit bucket tests delete their unique key; password-reset email-control tests restore the singleton control row in `finally`; key-rotation tests delete their created rotation/version rows; audit failure triggers/functions are provisioned with a separate migration-role `pg.Client` under an advisory lock and removed by the runner's final cleanup script.
- The App-owned runtime suite runs only after the legacy-root core integration process has exited, in a separate process with owner-local SSO and Calendar test bridges. It verifies each App runtime's own rollback postcondition (temporary table row absent after rollback), pool budget and close lifecycle; it does not yet run production Route Handlers against App-owned Pools.

### Admission disposition

- Rate-limit direct caller/executor ownership is now documented for all 15 Route Handler call sites. Current cleanup is legacy-root-owned but not drainable; future SSO Pool cleanup lifecycle remains OPEN and must be resolved before SSO rate-limit consumer migration.
- The integration suite and exception categories are documented, including fixture cleanup and retained audit rows. This is not yet a complete per-test-case matrix of every concurrency/commit/cleanup postcondition, and it does not prove every HTTP route has been rebound to its future App-owned executor. Preserve the 24 ordinary rollback suites and all real-connection/HTTP exceptions as separate acceptance classes.
- The whole-program Route → Service → callback → nested helper → DB graph remains PARTIAL_OPEN for computed/dynamic loading and callback-mediated paths outside this bounded rate-limit trace. Real App-owned HTTP/authorization acceptance remains PENDING. No production App Pool is enabled; the App runtimes remain test-only.
- No production source, schema, migration, route, test behavior, CI workflow or Manifest path was changed in this evidence/documentation pass. Manifest remains 513 tracked blobs / 0 REVIEW_REQUIRED (root-tooling=201 / SSO=134 / Calendar=163 / platform-shared=15). No local DB or local tests were run.
- Exact baseline `9ed234e52c253f35f8264db32c649a043996b664`: Push CI Run `53075525481` Success (duplicate Shared CI skipped because PR #72 is open); PR Shared CI Run `53075529818` / Job `164352885266` Success, 53/53 steps. Pool lifecycle fault-injection is CI_VERIFIED in §130.10.8. G4 runtime admission remains PENDING; PR #72 remains Open / Draft / Unmerged.

## 130.10.10 G4 — complete rate-limit caller and per-test exception crosswalk (source baseline \`2f72be21aff441c9eb6c08a47f33bb3ce313c52f\`)

### Direct rate-limit consumer inventory correction

- §130.10.9 enumerated the 15 authentication/recovery Route Handler files, but omitted six additional account Route Handler files. The complete inventory is **21 Route Handler files**; all 21 explicitly pass the transitional root \`db\` singleton to the required \`enforceAuthRateLimit(request, buckets, database)\` parameter. None currently uses either App-owned Pool.
- The original 15 authentication/recovery paths are: \`app/api/auth/device-enrollment/{start,finish}/route.ts\`; \`app/api/auth/forgot-password/route.ts\`; \`app/api/auth/login/route.ts\`; \`app/api/auth/opaque/login/{start,finish}/route.ts\`; \`app/api/auth/opaque/recovery/{start,confirm-email,verify-code}/route.ts\`; \`app/api/auth/opaque/recovery/registration/{start,finish}/route.ts\`; \`app/api/auth/opaque/registration/{start,finish}/route.ts\`; \`app/api/auth/register/route.ts\`; and \`app/api/auth/reset-password/route.ts\`.
- The six previously omitted account paths are: \`app/api/account/avatar/route.ts\` (POST/DELETE); \`app/api/account/password/route.ts\` (PATCH); \`app/api/account/profile/route.ts\` (PATCH); \`app/api/account/devices/route.ts\` (GET); \`app/api/account/devices/[deviceId]/route.ts\` (DELETE); and \`app/api/account/opaque-recovery-codes/route.ts\`. Logout has no rate-limit bucket.
- \`lib/auth-rate-limit.ts\` requires its database executor; \`applicationDb\` is used for exact object-identity ownership detection, not as a default parameter. The module-local \`cleanupCounter\` increments for every consumed bucket, including denied requests and calls supplied with a transaction executor. Cleanup launches only when the counter is divisible by 100 **and** the current executor is exactly \`applicationDb\`; current production route callers all pass that root object.
- Cleanup remains a detached best-effort \`DELETE\` against the root Pool for \`authRateLimit.updatedAt < now - 48 hours\`. It is outside the caller's business transaction; the Promise is neither retained nor awaited, failures are swallowed, and there is no single-flight guard or drain hook. \`lib/db/client.ts\` exports the process-global root Pool but no explicit close/drain lifecycle. Each Node process has its own counter and may independently launch cleanup.
- Current owner is the legacy root runtime by object identity and process lifetime. Before any rate-limit consumer moves to the SSO Pool, choose an SSO-owned cleanup model compatible with serverless-container lifecycle: (a) an explicitly managed/drainable SSO runtime task with a real lifecycle owner, or (b) a one-shot SSO-owned maintenance Job/scheduler using the SSO Pool and an auditable operation record. Do not attach cleanup to a request transaction, create a second root/App worker, or make Calendar the owner of the SSO-owned \`authRateLimit\` table. Removing cleanup is a separate retention-policy decision.

### Per-test-case rollback, concurrency, HTTP and cleanup crosswalk

- The repository contains 31 \`*.integration.test.ts\` suites: 24 use the app-neutral rollback helper; four run actual Next.js HTTP child processes; one runs isolated App-owned runtime lifecycle tests; one runs committed cross-connection OPAQUE login completion; and one is cryptographic OPAQUE protocol integration without PostgreSQL.
- The 24 rollback-helper suite list remains the list in §130.10.9. The helper receives the exact owner Database, opens one outer transaction, and forces rollback after a successful callback using a sentinel error; nested Drizzle transactions become same-connection savepoints. It has no root DB import/fallback. Suite membership is not a file-wide assertion that every test case uses rollback.
- **Committed/concurrent exception cases and database postconditions:**
  - \`auth-persistence.integration.test.ts\`: recovery challenge single-consumption; challenge/session expiry revalidation after lock waits; device revocation waits for in-flight recovery and then revokes device/session/channel; key-rotation race has one active winner; session revocation serializes with session creation and leaves both sessions revoked; 40-way rate-limit UPSERT admits exactly seven and persists count 40; password-reset reservation race leaves one token per cooldown. User fixtures are removed by \`deleteUserFixtures\`; key/version rows and unique rate-limit keys are deleted in \`finally\`; immutable audit rows remain.
  - \`auth-session-version.integration.test.ts\`: committed User/credential fixture holds the User lock while credentialVersion advances; stale session persistence rejects \`AUTH_CREDENTIAL_CHANGED\` and no Session remains; \`finally\` deletes user fixtures.
  - \`calendar-data.integration.test.ts\`: four committed-user cases cover annual imports, statutory timeline imports, annual activations and statutory activations; final active/effective version invariants are asserted; \`withUsers\` removes users and imported Calendar-owned rows in \`finally\`.
  - \`device-enrollment-finish.integration.test.ts\`: two completions of one committed challenge produce exactly one device; challenge is consumed, Session is bound and success audit is asserted; committed fixture is removed in \`finally\`.
  - \`device-enrollment-issuance.integration.test.ts\`: concurrent issuance leaves exactly one pending challenge; concurrent logout/issuance leaves no pending challenge and a revoked Session; committed user/session fixture is removed in \`finally\`.
  - \`opaque-account-recovery-completion.integration.test.ts\`: committed fixtures prove device-before-session lock order and single-use finish; one concurrent finish advances credentialVersion once and appends one success audit; \`close(f)\` deletes user fixtures in \`finally\`.
  - \`opaque-account-recovery-email.integration.test.ts\`: concurrent email confirmation has one token consumer and one success audit; concurrent starts leave one PENDING_EMAIL and one REVOKED recovery, and only the active token confirms; explicit cleanup deletes recovery tokens/recoveries/sessions/credentials/User.
  - \`opaque-login-state.integration.test.ts\`: committed User/credential fixtures support concurrent starts/consumes and lock-delayed expiry; only one state remains consumable and expiry is sampled after the User lock; \`finally\` removes user fixtures and temporary key file/directory.
  - \`opaque-recovery-code-consumption.integration.test.ts\`: two concurrent uses of one committed code have one winner, one consumed code and one audit; \`closeFixture\` removes user-owned fixtures.
  - \`opaque-recovery-code-store.integration.test.ts\`: concurrent rotation with the same one-time proof has one winner; committed credential fixture is removed in \`finally\`.
  - \`opaque-recovery-registration.integration.test.ts\`: concurrent starts leave exactly one unconsumed challenge for the recovery; committed fixture is deleted in \`finally\`.
  - \`opaque-registration-challenge.integration.test.ts\`: concurrent starts leave one current pending challenge; concurrent finish attempts have one winner; \`withUsers\` deletes committed users and user-owned rows in \`finally\`.
  - \`opaque-login-completion.integration.test.ts\`: committed challenge is submitted concurrently; exactly one completion succeeds and exactly one Session is persisted; committed users/children are removed in \`finally\`.
  - \`password-reset-email-control.integration.test.ts\`: 40 concurrent reservations admit exactly the configured budget; 12 half-open probes permit one and reject 11; singleton control row is restored in \`finally\`.
- **Four real HTTP suites:** Account Management, Calendar admin, Calendar user and OPAQUE login each start a separate Next.js child process and assert HTTP plus persisted PostgreSQL state. Their \`finally\` paths stop the child and clean user/domain fixtures; Calendar admin additionally deletes festival/version rows; OPAQUE login additionally closes SMTP and removes temporary key directory/build output. Runner order is core suites → isolated App-owned runtime suite → OPAQUE HTTP suite → audit-trigger cleanup. OPAQUE HTTP runs last because its immutable audit rows would contaminate other global audit assertions if concurrent.
- **Actual cleanup exceptions:** \`deleteUserFixtures\` deliberately preserves append-only \`AuthAuditEvent\` rows. Account Management HTTP does not delete route-generated \`AuthRateLimit\` rows; OPAQUE HTTP deletes explicitly seeded rate-limit assertion keys, but ordinary HTTP requests can leave recent buckets. These rows have no User FK and are not removed by \`deleteUserFixtures\`; the 48-hour best-effort cleanup eventually removes them. CI uses a disposable DB per run and identifiers are test-specific, but persistent manually managed test DBs can accumulate recent rows until cleanup runs.
- Other committed-fixture cleanup is explicit: password-reset email-control state is reset in \`finally\`; key-rotation/version rows and service-level unique rate-limit keys are deleted; audit-failure trigger/functions are created with a migration-role \`pg.Client\` under advisory lock and removed by the runner's final cleanup script. The App-owned runtime suite verifies SSO/Calendar rollback (temporary table absent after rollback), pool budgets, idempotent close and terminal close-failure propagation; it runs in a separate process after legacy-root core tests and does not bind production Route Handlers to App-owned Pools. OPAQUE protocol suite has no PostgreSQL fixture.
- The rollback helper's transaction rollback is the postcondition for ordinary cases; it does not itself issue an independent post-rollback SELECT for every case. Explicit committed exceptions above have concrete state/cleanup assertions. Do not misclassify suite-level helper membership as case-level rollback evidence.

### Admission disposition

- The 21 direct rate-limit Route Handler callers and current root executor are now enumerated; the prior 15 count remains the auth/recovery subset and is corrected with six account callers. Cleanup ownership is known but remains undrainable.
- Committed concurrency/lock/commit-visibility exceptions and four HTTP suites are cross-referenced with DB assertions and fixture cleanup. Recent rate-limit bucket residue in Account Management and OPAQUE HTTP is explicitly recorded as a 48-hour TTL cleanup exception.
- Whole-program Route → Service → callback → nested helper → DB tracing remains PARTIAL_OPEN outside this bounded caller set, especially computed/dynamic imports and callback-mediated paths. Production App-owned HTTP/authorization acceptance remains PENDING. App-owned runtimes remain test-only.
- Exact source baseline \`2f72be21aff441c9eb6c08a47f33bb3ce313c52f\`: Push CI Run \`53078017733\` Success (duplicate Shared CI skipped); PR Shared CI Run \`53078021372\` / Job \`164360870051\` Success, 53/53. No local DB or tests were run. PR #72 remains Open / Draft / Unmerged. G4 runtime admission remains PENDING.


### 130.10.11 SSO rate-limit cleanup — approved one-shot maintenance ownership

- 用户于 2027-01-01 批准 ADR-038：最终由 SSO-owned one-shot maintenance Job 执行 `authRateLimit.updatedAt < cutoff` 清理；cutoff 由 PostgreSQL `clock_timestamp() - interval '48 hours'` 在取得锁后读取一次。外部 scheduler 触发，Job 使用 SSO-owned Pool，并在 invocation 结束时关闭 Pool。禁止 Web 实例后台 timer，Calendar 不拥有该维护任务。
- 该批准解决了 §130.10.10 记录的 future SSO cleanup ownership 方向；它不改变当前 21 个 Route Handler 显式传入 legacy root executor 的现状，也不授权现在切换消费者、启用生产 App Pool 或并行运行 root cleanup 与 Job。
- G0 决策已登记于 ADR-037 §12 / ADR-038 §2。用户于 2027-01-01 批准 G1 生命周期/失败合同：一次外部调度对应一个独立 invocation；SSO Pool max=3；单条 48h cleanup DELETE 必须 await；Pool 在所有成功/失败/取消路径 await close；close 失败 terminal、无重试/重建；cleanup 与 close 双失败以 AggregateError 保留两个原始错误；SIGTERM/SIGINT、statement/platform timeout 均以非零终态结束并尽可能完成 Pool close。完整合同见 ADR-038 §§3–5。
- G1 保留严格早于 48h cutoff 的清理边界；G2 已冻结由 PostgreSQL `clock_timestamp()` 提供唯一时间权威，在取得 advisory lock 后读取一次并计算 cutoff；禁止使用应用 host clock 或 transaction-start `NOW()`。
- G3 尚需增加静态 admission 检查及正负向 fixtures。当前 21 个 Route Handler 仍使用 transitional root executor，root cleanup 仍保持现状；不得在 SSO schema/runtime ownership migration 与受控切换前启动 Job、移除旧 cleanup、启用生产 App Pool 或让两套 cleanup 并行。
- 实现切换前必须证明 legacy root 触发路径已被受控停用，避免双重清理；旧 root Pool 生命周期仍由进程级生命周期管理者负责，不在本工作项中擅自增加隐式 close/retry/recreate。
- 用户于 2027-01-01 批准 G2（ADR-038 §6）：Scheduler 使用 provider-neutral 短期 OIDC workload identity；Job 在创建 Pool 前验证签名、issuer、audience、subject allowlist 与 token 有效期；actor 从可信 issuer/subject 派生，禁止调用方自报 actor 或记录原始 token。
- 固定 audit operation key `maintenance.authratelimit.cleanup`，维护目录与 canonical catalog 必须覆盖 `apps/sso` app-owned maintenance entrypoint。事件阶段为 STARTED / SUCCEEDED / FAILED / SKIPPED_OVERLAP；STARTED 先持久化，DELETE 与 SUCCEEDED 同事务提交，失败回滚后独立写 FAILED，审计失败 fail-closed；无法写失败审计时保留未完成 STARTED 并保留全部原始错误。
- Scheduler concurrency limit=1 且不排队；PostgreSQL `pg_try_advisory_xact_lock` 是权威单飞机制，使用 transaction-scoped lock 以兼容 transaction pooling。Scheduler retries 共享稳定 runId，每次 attempt 使用唯一 invocationId；持久层对同一 operation/run 的成功终态实施唯一性约束，避免提交成功但响应丢失后的重复删除。
- 外部 Scheduler 最多 3 次总尝试（含首次），有界指数退避 + jitter；Job 内不重试。只重试暂时性基础设施故障；OIDC、配置、catalog/schema、审计权限或 metadata 拒绝属于永久失败。SKIPPED_OVERLAP 与已成功 run 的幂等重放为非失败。
- G2 将 G1 暂定应用时钟 cutoff 明确改为 PostgreSQL `clock_timestamp()`：取得锁后读取一次，cutoff=DB time−48h；DELETE 仍严格使用 `updatedAt < cutoff`，相等值保留。单条 DELETE 保留，G4 以代表性数据量验证耗时、锁等待、连接占用和回滚。
- connection / statement / Job hard / Scheduler deadline / shutdown grace 均必须有界；statement timeout < Job hard timeout，Job hard timeout 为审计处置与 Pool close 留足 grace，平台强制终止时限 > statement timeout + shutdown grace + 安全余量。具体数值由部署适配层给出，不在 G2 伪造统一秒数。
- G2 已 APPROVED / DOCUMENTED；G3 admission fixtures 与 checks 已 IMPLEMENTED / CI_VERIFIED（SHA `14a523a76708e1665dc353e508f8bb9cf6ffa9b8`；PR Shared CI Run `53093019850` / Job `164408692932`（49 个主步骤全部成功））；G4 schema/ACL 与 Worker/OIDC source 正进入静态交付；真实 OIDC/JWKS、PostgreSQL 并发/锁竞争、Scheduler 调度、故障注入、规模/timeout 实测与部署运行验收统一 DEFERRED_TO_STAGE_10。
- 本节是架构决策和准入边界记录，不代表 scheduler、Job、audit operation、schema、route、runtime consumer 或生产部署已经实现。

### 130.10.12 ADR-038 G3 — SSO rate-limit cleanup static admission

- ADR-038 G0/G1/G2 已 APPROVED / DOCUMENTED，G3 静态准入已 IMPLEMENTED / CI_VERIFIED。当前进入 G4 ownership/schema/runtime acceptance；不得把静态策略门禁混同真实 Job runtime、schema migration 或部署验收。
- G3 checker 覆盖 ADR-038 OIDC trust/actor、maintenance audit 四阶段与事务顺序、metadata allowlist、versioned catalog + inventory 的 planned SSO entrypoint、Scheduler concurrency、transaction-scoped advisory lock、runId/invocationId 幂等、三次外部 retry 分类、PostgreSQL `clock_timestamp()` 精确 cutoff、单条 DELETE 与 timeout ordering。
- Canonical catalog 使用独立 `plannedMaintenanceOperations` 记录 `maintenance.authratelimit.cleanup`；其 owner 为 SSO、entrypoint 为 `apps/sso/maintenance/auth-rate-limit-cleanup.ts`、状态保持 `planned` 直至阶段 10 真实运行验收。该记录不是可执行脚本，不加入现有 scripts tree parity，也不声称事件 schema/runtime 已实现。
- maintenance inventory 同步记录相同 operation key、owner、entrypoint、四个 event phase 和 metadata allowlist；现有 API `entries` 与 root `maintenanceScripts` 不改变。
- 正向/逐条负向 fixtures 验证文档和机器目录合同；纯策略模块通过 100% line/branch/function coverage 接入现有 Shared CI。该门禁不新增 workflow/package，也不运行数据库、OIDC 或 Scheduler。
- G4 明确保留：真实 OIDC 校验、SSO audit schema/migration、advisory-lock SQL、DELETE/SUCCEEDED 原子事务、FAILED 审计、独立连接幂等/重放、实际 retry/timeout/取消/Pool close 注入、代表性规模测试。
- 21 个 Route Handler 仍使用 transitional root executor；请求路径 cleanup 不在本包移除；SSO Job 不得在 migration 与受控切换前启用。
- G3 精确验收证据：SHA `14a523a76708e1665dc353e508f8bb9cf6ffa9b8`；PR Shared CI Run `53093019850` / Job `164408692932`（49 个主步骤全部成功）；Shared CI 中 ADR-038 checker、100% line/branch/function coverage、Typecheck、PostgreSQL tests、audit ACL 与 Next.js production build 均成功。该证据只验证静态合同及其 fixtures，不证明 G4 runtime。

### 130.10.13 G4 — AuthAuditEvent SSO ownership approval and migration boundary (2027-01-01)

- 状态：AuthAuditEvent 同表 SSO ownership 已按批准边界实现；Worker/OIDC source/static contract 正在交付；真实运行验收 DEFERRED_TO_STAGE_10。
- 用户批准：现有 `public."AuthAuditEvent"` 保持同一物理表与全部历史行，最终由 SSO 作为唯一领域 owner；禁止复制、重建或另建平行审计表。
- SSO 使用独立 `sso_runtime` 数据库身份；Calendar 在 Stage 1 G4 同一物理 PostgreSQL 过渡期继续保留受限 SELECT / INSERT。两种 runtime identity 均不得 UPDATE / DELETE / TRUNCATE 或获得 DDL/table-owner 权限；PUBLIC 不得访问。
- 权威 Drizzle schema 定义归 SSO，SSO/Calendar schema projection 不得重复声明同一表。迁移保持唯一 root Drizzle Kit stream，使用 forward-only additive changes，保留既有记录和事件语义。
- G2 maintenance audit 所需 workload actor、operation key、runId、invocationId、attempt 必须以持久化字段表达，不得只放入 JSON metadata；字段、索引和约束须在完整查询/消费者审查后定义。
- Calendar 直接访问是限期过渡例外；Stage 6/7 必须退出并改用 Calendar Outbox → SSO audit receiver。该决策不授权现在删除 Calendar ACL、切换 21 个 root-bound rate-limit consumers、启用生产 App Pool、启动 Scheduler/Job 或移除旧 request-path cleanup。
- 现有源码证据：`AuthAuditEvent` 与 `AuthRateLimit` 仍在 root aggregate schema；`apps/sso/db/schema/index.ts` 仍为空；`apps/sso/db/runtime.ts` 仍仅允许隔离测试环境；当前 ACL migration 只授予 `calendar_runtime` SELECT / INSERT。以上是 G4 实施前状态，不是已迁移结果。
- 当前 G4 准入下一步：完整审查 AuthAuditEvent 的所有写入/读取/测试/fixture/maintenance consumers 与 ACL owner；形成 additive migration、SSO schema projection、runtime identity grant/revoke、append-only catalog tests 和 historical-row preservation tests 的同一完整工作包。Pool/transaction/rollback、逐测试 rollback 与真实 HTTP/commit-visibility exceptions 仍按 GOV-ARCH-010 原有验收顺序执行。


## 130.10.14 G4 — AuthAuditEvent consumer / transaction / test / ACL evidence review (2027-01-01)

- 审查基线：`c88a7c164bbae0170009bad4e2b0a1542588524a`；仅源码与文档审查，没有本地数据库连接、迁移执行或本地测试声明。
- 生产写入源共 19 个模块：SSO 18 个（`lib/session.ts`、`lib/security/auth-persistence.ts`、`login-audit.ts`、`device-enrollment.ts`、`opaque-login-state.ts`、`opaque-registration.ts`、`opaque-account-recovery-email.ts`、`opaque-recovery-registration.ts`、`opaque-recovery-code-consumption.ts`、`opaque-recovery-code-store.ts`、`opaque-account-recovery-completion.ts`、`password-change.ts`、`password-reset-consumption.ts`、`password-reset-request-audit.ts`、`account-devices.ts`、`account-page-audit.ts`、`account-profile-audit.ts`、`account-registration.ts`）；Calendar 1 个 `lib/security/calendar-audit.ts`，被 `lib/calendar-drizzle.ts` 与 `lib/calendar-version-drizzle.ts` 调用。OPAQUE recovery completion 另有事务内参数化 raw SQL INSERT。
- 事务语义保留差异：LOGIN_FAILURE best-effort；LOGIN_SUCCESS、LOGOUT/device revocation、enrollment、credential/recovery transitions、profile/avatar 与 Calendar 业务审计按各自原事务原子提交；password-reset request 是单条 INSERT。不得统一重写失败语义。
- 生产读侧沿用此前 31 Route Handler、13 页面与 21 库服务的 bounded review：未发现生产审计查询 API/UI 或业务服务 reader；测试通过 SELECT 做 postcondition/readback。9 个 Server Component sensitive-read catalog entries 是业务资源读取的审计事件，不是审计账本查询界面。
- 当前 schema 8 列、两个索引；operationKey 只在 metadata；无 workload actor/runId/invocationId/attempt columns。Catalog 39/39 implementation verified，但 39/39 outcome coverage pending；9 Server Component reads、57 maintenance scripts；cleanup operation 仍 planned。
- 测试库存为 24 rollback-helper PostgreSQL suites + 4 HTTP suites。fixture cleanup 不删除 AuthAuditEvent，故测试用户清理后审计行仍保留。不可变性测试与 catalog gate 目前只验证 calendar_runtime；临时故障注入 triggers 只在测试环境由 migrator 安装并在 runner 收尾删除。
- ACL 事实：表 owner 为 calendar_migrator；provision script 只创建 calendar_migrator/calendar_runtime；当前 ACL migration 只授予 calendar_runtime SELECT/INSERT；无 sso_runtime role/grants/专属连接配置/真实测试。SSO runtime/schema projection 仍 test-only/empty。
- 迁移边界：空库 baseline 不替代既有表的 additive migration；保持同一 public.AuthAuditEvent、PK 空间和所有历史行。旧行新增 workload columns 应保持可空且不得伪造 actor/run 值；具体字段/约束在 G4 schema design 中结合查询合同冻结。禁止物理 FK、平行表、重建表、历史复制。
- Calendar writer 目前仍绑定 root schema/transaction；受控切换必须改为 Calendar-owned transaction 中显式限定参数化 INSERT，继续沿用临时 SELECT/INSERT ACL。account-registration 当前仍跨域 root transaction；已批准 saga 尚未实现。
- 本审查关闭当前 AuthAuditEvent bounded consumer/ACL evidence review；不关闭 G4 runtime acceptance。下一包须一次性实现 additive migration、canonical SSO schema、sso_runtime provisioning/ACL、Calendar 过渡 writer、完整测试和历史行保留验收。不得提前启动 Job/Scheduler 或移除 legacy request cleanup。


## 130.10.15 G4 — App-owned transaction injection and shared rollback-helper acceptance (CI pending)

- 在 `tests/app-owned-runtime.integration.test.ts` 中新增 SSO / Calendar 两套 App-owned Drizzle runtime 对共享 `withRollbackTransaction` 的真实 PostgreSQL 验收。
- 两个 runtime 的并发访问必须返回同一进程 singleton；保留固定 Pool max（SSO 3、Calendar 2）、同进程 aggregate 5、close 幂等、close failure terminal 与 post-close 禁止访问测试。
- 对每个 owner：在 helper 的外层 transaction 中创建 TEMP table；将该 owner 的 transaction 显式注入测试 service；service 使用 transaction 执行 INSERT，并使用 nested transaction/savepoint 执行第二个 INSERT；事务内确认两行可见；helper 返回后用 owner database 确认 TEMP table 已被 rollback。该用例同时验证 transaction injection、savepoint 和 per-test rollback，而不是只手写一次 transaction sentinel。
- 本工作包不改变生产 source、schema、migration、ACL、route、legacy root Pool 或 Scheduler/Job；两个 App runtime 仍 test-only。AuthAuditEvent ownership migration 与 sso_runtime ACL 仍未实现。
- 状态：IMPLEMENTED / CI_VERIFIED。该测试只关闭 pool/transaction/rollback runtime admission 中已覆盖的测试合同，不代表旧 root consumers 已迁移、Legacy Calendar Role Compatibility 已通过生产激活门禁或 G4 全部完成。


### 130.10.16 G4 App-owned transaction / rollback helper admission — CI verified

- Implementation commit `5514a8af241307a89d8308e8351acc8c6e5c02b6`; PR Shared CI Run `53100650100` / Job `164432684356` passed all 55 steps; Push CI Run `53100646436` succeeded.
- `tests/app-owned-runtime.integration.test.ts` executes the shared rollback helper against both App-owned database runtimes; explicit transaction injection, nested savepoint visibility, post-helper rollback absence, concurrent singleton access and 3/2/5 pool budget are CI_VERIFIED.
- This closes the specific shared rollback-helper/runtime injection admission item only. Production runtime activation, legacy consumer migration, role/session compatibility, AuthAuditEvent sso_runtime ACL/migration, and full G4 runtime acceptance remain PENDING.

## 130.15 GOV-ARCH-010 — AuthAuditEvent SSO ownership implementation package (2027-01-01; CI verified)

**状态：IMPLEMENTED / CI_VERIFIED。** 本节记录已提交并由精确 PR Shared CI 验证通过的源码/迁移/ACL/测试工作包。

- Canonical table definition：apps/sso/db/schema/auth-audit-event.ts，由 apps/sso/db/schema/index.ts 导出并绑定至 SSO runtime schema。Root compatibility 使用公开 @carve-time/sso/db-schema 子路径；lib/db/schema/auth-security.ts 不再声明第二份表定义。
- 受影响的 17 个 TypeScript SSO writer modules 统一从 @/lib/db/auth-audit-event 读取唯一 table export；lib/security/opaque-account-recovery-completion.ts 的原参数化 SQL 写入保留，不改变事务语义。
- Calendar 仅经 lib/security/calendar-audit.ts 的显式 schema-qualified parameterized INSERT 追加审计事件；原 DatabaseTransaction 不变，审计失败仍回滚调用方业务事务。
- 0002_sso_auth_audit_ownership.sql 是唯一 root Drizzle stream 的前向增量迁移。新增 nullable actor/operation/run/invocation/attempt/schemaVersion 字段、workload identity / execution tuple constraints、operation/run 与 invocationId 查询索引及成功终态唯一索引；不改写 0000 baseline、0001 ACL migration 或既有历史行。
- sso_runtime 独立连接 SSO_DATABASE_URL，只获得 AuthAuditEvent SELECT/INSERT；calendar_runtime 保留 Stage 1 G4 临时 SELECT/INSERT。CI catalog gate 同时检查两种身份、PUBLIC 零权限、owner/membership/DDL/其他表访问边界。
- CI 历史保全夹具严格在 0002 之前写入旧格式记录，再于迁移后用 sso_runtime 检查原字段与新增 NULL 字段。新增 SSO runtime ACL 集成测试覆盖 append/read 与 mutation/DDL 拒绝。
- Next.js 仅将 SSO workspace public schema package 纳入 transpilePackages；未暴露 SSO 私有 runtime/client/service 给 root。
- 不包括 OIDC 验证、advisory lock、maintenance audit phase writer、Scheduler/Job、生产 SSO Pool 激活、root service cutover、旧 request cleanup 移除或 Stage 6/7 物理 DB 拆分。上述仍 PENDING。

### 本工作包交付核对

| 边界 | 本包状态 |
| --- | --- |
| 单一 SSO canonical Drizzle definition / root public compatibility | IMPLEMENTED / CI_VERIFIED |
| Calendar explicit parameterized INSERT / same transaction | IMPLEMENTED / CI_VERIFIED |
| Additive migration / workload columns / uniqueness | IMPLEMENTED / CI_VERIFIED |
| sso_runtime + Calendar transitional ACL / PUBLIC deny | IMPLEMENTED / CI_VERIFIED |
| Pre-migration history fixture / post-migration preservation assertion | IMPLEMENTED / CI_VERIFIED |
| Both runtime identities PostgreSQL positive/negative ACL tests | IMPLEMENTED / CI_VERIFIED |
| Scheduler / OIDC / one-shot Job / cleanup cutover | PENDING (not part of this package) |

### 130.16 G4 AuthAuditEvent ownership — first Shared CI correction (historical)

- First PR Shared CI Run `53108928447` / Job `164458266917`: all migration/history/ACL/rollback/integration gates passed; Next.js build TypeScript phase failed on generated `artifacts/drizzle-pre-sso.config.ts` TS4111.
- Root cause was generated config template dot-access to `process.env.MIGRATION_DATABASE_URL`; corrected in `.github/workflows/ci-checks.yml` to bracket access. This is a CI-generated TypeScript fixture correction, not a change to schema, migration or runtime semantics.
- At the time of this first failure, a complete PR Shared CI rerun was required. The rerun subsequently passed; see §130.17.

### 130.17 G4 AuthAuditEvent ownership — exact Shared CI verified

Exact implementation commit `fa33eaa9f169eddd067f41e26cf4eab25da3aaf3`; PR Shared CI Run `53117160387` / Job `164483937501` completed successfully (all 103 workflow steps completed; no failed steps). Verified gates include Typecheck, migration baseline, pre-0002 legacy history seed, 0002 additive migration, historical AuthAuditEvent preservation, dual-runtime ACL catalog and PostgreSQL positive/negative tests, rollback/retry probe, unit/PostgreSQL integration tests, and Next.js production build.

- The package acceptance table in §130.16 is CI_VERIFIED at this exact HEAD.
- Scope remains bounded to schema ownership, public package export, compatibility adapter, Calendar transitional writer, additive migration, dual runtime ACL, and history preservation. Full G4 runtime admission/cutover remains pending; no production Pool, Scheduler/OIDC/Job, request cleanup removal, or physical DB split is authorized.


### 130.10.18 G4 — enforce the single canonical AuthAuditEvent Drizzle declaration (CI_VERIFIED)

- Source review at HEAD `21e927d76f2be40310fd4e9c54cc91acbc71f93e` found a residual duplicate declaration in `lib/db/schema/auth-security.ts`, despite the SSO canonical schema and root public compatibility adapter already being present. The root aggregate schema still exported that legacy declaration, and Drizzle Kit discovers both the root schema and SSO schema trees.
- Correction removes only the duplicate `AuthAuditEvent` table declaration from root `auth-security.ts`; RecoveryChallenge, SecureChannel and AuthRateLimit remain unchanged. Root `schema/index.ts` re-exports the same SSO-owned object via `@carve-time/sso/db-schema`; the existing compatibility adapter remains on the same public subpath. The canonical SSO runtime projection remains owner-local.
- Extend the existing Drizzle ownership policy/checker and 100% coverage test suite to assert zero root declarations, exactly one SSO declaration, inclusion in the SSO runtime schema, and public subpath exports from root schema/compatibility adapter. No new checker, package, migration stream or workflow is added.
- No DB migration, ACL, Route Handler, runtime consumer, Scheduler/Worker or cleanup cutover behavior changes. The manifest inventory path set and blob count are unchanged. Exact PR Shared CI must pass before this source correction is CI_VERIFIED.

## 全局验收时序修订（2027-01-01）

本蓝图中的 G4 真实运行验收条款按用户最新批准的全项目规则解释：当前及后续阶段均完成架构/源码实现、静态契约与非真实环境检查；允许在隔离 CI PostgreSQL 中补充确定性数据库集成证据，但不得将其表述为真实生产/部署运行验收。真实 OIDC provider/JWKS 网络信任、跨进程 Scheduler/Worker 生命周期、生产等价 PgBouncer/数据库、故障恢复、性能/容量、部署与最终端到端验收统一留到阶段 10。不得启动生产 Worker/Scheduler；延期项必须登记为 DEFERRED_TO_STAGE_10 并持续追踪。


### 130.10.15 Worker/OIDC source static implementation scope

- Worker source uses the SSO-owned schema-scoped Drizzle projection and a dedicated one-shot Pool; OIDC workload token verification precedes Pool construction; audit metadata is routed through the canonical contracts allowlist.
- Mocked JWKS/RS256 unit tests exercise signature, issuer, exact audience, subject, time claims, malformed token/JWKS, key selection and bounded response handling. These are non-real-environment unit tests only; no live identity provider or real JWKS endpoint is contacted.
- Static source policy checks enforce import-safe entrypoint, Pool ownership/close, advisory-lock, single database clock read, strict retention cutoff, one DELETE, audit phase order and Stage 10 deferral. It does not prove runtime behavior.


### 130.10.19 G4 — AuthRateLimit route interface decoupling and separate cleanup injection (CI pending)

- The exact 21 request Route Handler files / 33 rate-limit invocations use `enforceAuthRateLimit(request, buckets)`; routes no longer pass the Calendar Drizzle executor into the rate-limit boundary.
- `createAuthRateLimitEnforcer` accepts a bucket-consumer callback and an independent expired-bucket-cleanup callback. Tests can therefore bind consumption to the isolated SSO request identity while keeping the transitional Calendar cleanup handle separate.
- Production remains on the transitional Calendar adapter: bucket UPSERT uses `applicationDb`; legacy cleanup uses the Calendar handle, retains the 100-consumed-bucket cadence, detached best-effort semantics and strict 48-hour cutoff. This change does not switch the production identity.
- Static policy enumerates all 21 routes and 33 calls, rejects route-level database injection, rejects direct request-runtime imports, and asserts the production adapter remains Calendar-owned. Unit tests cover injected consumer/cleanup separation, cadence, 429/Retry-After and cleanup failure behavior.
- No production Pool, SSO request identity cutover, Worker/Scheduler activation, cleanupCounter retirement, Calendar ACL revocation, threshold/window/IP bucket behavior change, or merge action is included. Production route-level PostgreSQL acceptance remains deferred pending separate production Runtime admission; real runtime acceptance remains DEFERRED_TO_STAGE_10.
- Status: IMPLEMENTED / CI_VERIFIED at exact PR #72 HEAD `ae1a42a55ebc7363fd029478686df59d2b34a4ad`; Push CI `53275401001` and authoritative PR Shared CI `53275405768` / Job `164985596144` succeeded, including typecheck, unit/PostgreSQL integration and Next.js production build.


### 130.10.20 G4 — real AuthRateLimit consumer / Calendar cleanup composition test (CI pending)

- Extend the existing isolated SSO request-runtime PostgreSQL integration process with a composition test using the real `consumeAuthRateLimitBucket` function and a real SSO `sso_request_runtime` transaction.
- Inject the Calendar transitional cleanup adapter separately; the test checks `current_user` at each database boundary (`sso_request_runtime` for the UPSERT transaction, `calendar_runtime` for the cleanup connection).
- Verify first consumption is allowed, second consumption is denied with HTTP 429 and `Retry-After` / `Cache-Control: no-store`, the in-transaction count reaches two, and rollback leaves no bucket row behind.
- The Calendar callback runs only the existing strict 48-hour cleanup DELETE. The SSO role is not granted DELETE and does not execute cleanup SQL.
- A test-only structural type bridge preserves the private SSO schema projection while exercising the shared production consumer helper. Production adapter and route behavior are unchanged.
- This is isolated non-production integration evidence only. It does not authorize production SSO Pool admission, route consumer identity cutover, Worker/Scheduler activation, cleanup retirement, Calendar ACL revocation, or any merge/retarget action.


### 130.10.21 G4 — split consumer / cleanup integration evidence and observer failure hardening

- Exact baseline commit `523093e0fc10579ad081c9c6c27b5ae482426ef8`; Push CI Run `53277327413` and PR Shared CI Run `53277331342` / Job `164991762706` succeeded (58 primary steps). The composition case in §130.10.20 is therefore CI_VERIFIED at that exact baseline.
- The integration test uses the real bucket-consumer helper in an SSO request-runtime transaction and a separate Calendar cleanup connection. It asserts database identities, allow/deny response semantics, counter visibility and transaction rollback. It does not perform a production cutover.
- Follow-up test hardening captures cleanup adapter errors and always resolves the detached-cleanup observer in a `finally` block; the test asserts the captured error is absent. This prevents a rejected cleanup promise from leaving the integration test waiting indefinitely. The hardening is a new source change and must not be called CI_VERIFIED until its own exact PR Shared CI passes.
- Remaining boundary: production SSO Pool, route identity switch, Worker/Scheduler activation, legacy cleanup retirement and Calendar ACL revocation remain separate approval gates. Real deployment/runtime acceptance remains DEFERRED_TO_STAGE_10.


### 130.10.22 G4 — split cleanup observer failure hardening (exact CI verification)

- Exact commit `304476b3088ba66516e4e71d8767aefcba27fb45` includes the §130.10.20 real consumer/cleanup composition test and the §130.10.21 observer hardening.
- Push CI Run `53278269264` passed. PR Shared CI Run `53278273679` / Job `164994801937` passed with all 64 steps successful, including Typecheck, PostgreSQL integration tests, Drizzle migration/history and ACL gates, and Next.js production build.
- The cleanup callback records an exception instead of allowing the detached callback rejection to strand the test's observer; `finally` always resolves the observer and the test asserts the captured error is absent.
- Status: IMPLEMENTED / CI_VERIFIED at this exact SHA. PR Agent Review Run `53278273780` was skipped and is not represented as passed.
- This remains isolated CI evidence. Production route identity cutover, production SSO request Pool admission, Worker/Scheduler activation, cleanupCounter removal, Calendar ACL revocation, and Stage 10 real runtime acceptance remain separate gates.


### 130.10.23 G4 — documentation head CI retry evidence

- Exact documentation-only PR #72 head: `4940d22c4b80b0158d738f752d13ae2b16c19875`.
- Push CI Run `53279084906`: success.
- PR Shared CI Run `53279089398` Attempt 1 failed at the OPAQUE login HTTP integration test: valid single-use challenge completion returned HTTP 422 instead of the expected HTTP 200 (`tests/opaque-login-http.integration.test.ts`).
- The same workflow run was rerun without source changes. Attempt 2 / Job `164999774555` succeeded. Record this as successful CI on rerun, not as proof that the intermittent failure's root cause is known or fixed.
- PR Agent Review Run `53279089391` was skipped and is not a passed review gate.
- No source policy was weakened, no test was removed, and no production runtime boundary changed. The original failed attempt remains visible in GitHub Actions history.
- GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS; this evidence does not advance the 50-cell matrix or authorize production SSO request Pool admission, route identity cutover, Worker/Scheduler activation, cleanupCounter retirement, Calendar ACL revocation, or merge/retarget actions.


### 130.10.24 G4 — Worker isolated PostgreSQL runtime exact-head CI verification (2027-01-02)

- Exact implementation/test HEAD: `e8f17e7c700ba53ce0fa57b28ecb3b573382f9e6`; authoritative PR Shared CI Run [`53301443947`](https://github.com/lza/calendar/actions/runs/53301443947) completed SUCCESS, 66/66 steps, zero failures.
- The Worker isolated PostgreSQL integration suite exercises the one-shot Worker using the actual `sso_runtime` role and a disposable CI database. It verifies the 48-hour retention boundary and one cleanup DELETE, workload audit lifecycle metadata, advisory-lock overlap behavior, statement-timeout rollback/FAILED audit, and cancellation during a blocked DELETE with rollback rather than false SUCCEEDED.
- The deterministic lock observer was corrected to inspect ungranted transaction-ID locks through `pg_locks` joined to `pg_stat_activity`, scoped by the Worker `application_name`; it no longer relies on non-superuser visibility of activity wait fields. Timeout/cancellation assertions were retained.
- Documentation-head exact PR Shared CI Run [`53302313958`](https://github.com/lza/calendar/actions/runs/53302313958) also completed SUCCESS, 66/66 steps, zero failures. The subsequent documentation-only commit records the verification in this blueprint and the execution ledger.
- Scope is CI disposable-PostgreSQL evidence only. The injected in-process JWKS fixture does not establish live provider/JWKS network trust. No request consumer cutover, `cleanupCounter` retirement, Calendar ACL revocation, production Worker/Scheduler activation, or production/deployment runtime acceptance is implied. Those real-environment acceptance items remain `DEFERRED_TO_STAGE_10`.
- Status: Worker isolated PostgreSQL runtime sub-scope **IMPLEMENTED / CI_VERIFIED**. GOV-ARCH-010 and Stage 1 G4 remain **IN_PROGRESS**; the 50-cell matrix is unchanged.


### 130.10.25 G4 — canonical AuthAuditEvent declaration ownership exact-head CI verification

- The correction in §130.10.18 is included in exact PR #72 HEAD `e8f17e7c700ba53ce0fa57b28ecb3b573382f9e6`; PR Shared CI Run [`53301443947`](https://github.com/lza/calendar/actions/runs/53301443947) completed SUCCESS, 66/66 steps, zero failures.
- The gate verifies zero root AuthAuditEvent declarations, exactly one SSO-owned declaration, inclusion in the SSO runtime projection, public package-subpath compatibility exports, and positive/negative ownership policy fixtures.
- Status: IMPLEMENTED / CI_VERIFIED for this source/static sub-scope only. No database migration, ACL, request consumer, Worker/Scheduler activation, or production cutover is implied. GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS.


### 130.10.26 G4 — approved central SSO request-consumer cutover (implementation pending exact CI)

- User explicitly approved the single central-adapter request-consumer switch on 2027-01-02, including ADR-038 §§16.2–16.3 acceptance requirements.
- The central `lib/auth-rate-limit.ts` adapter now routes all existing 21 Route Handler files / 33 calls through `getSsoRequestRateLimitRuntime().database` and the existing `consumeAuthRateLimitBucket` helper. Route Handler signatures and imports remain unchanged.
- SSO request-consumer failures are not caught and cannot fall back to Calendar `applicationDb`; the request remains fail-closed.
- The Calendar-owned legacy cleanup callback remains separately bound to Calendar `applicationDb`, preserving the existing `cleanupCounter`, every-100-consumption cadence, detached best-effort behavior and 48-hour predicate. This change does not retire cleanup or grant DELETE to `sso_request_runtime`.
- Static route-boundary policy now requires the SSO request runtime consumer and rejects Calendar-backed bucket consumption. An isolated PostgreSQL integration test exercises the actual exported central adapter, verifies the SSO request role and persisted bucket count/429 headers, and proves runtime-admission failure does not write through Calendar.
- Existing Next.js HTTP integration suites exercise all 21 registered route files: account-management HTTP covers avatar, device-list, device-revocation and profile; OPAQUE/auth HTTP covers account password, OPAQUE recovery codes and the remaining authentication/recovery routes. The route-boundary policy test enforces this 21-file coverage map and the exact 33-call static inventory.
- The actual exported central adapter is exercised against isolated PostgreSQL; the test proves SSO request-role consumption, persisted allow/deny counter, 429 headers and fail-closed/no-Calendar-fallback behavior. Existing ACL negative tests, Calendar cleanup composition and runtime lifecycle checks remain active.
- Exact PR Shared CI commit `a24075b289acaa2ccc004ea03e82e07c92517e95`, Run [`53307385463`](https://github.com/lza/calendar/actions/runs/53307385463), Job `165086627377`: SUCCESS, 66/66 steps, zero failures. Logs confirm both HTTP suites and the central-adapter PostgreSQL case executed.
- Status: central request-consumer source/static/isolated-PostgreSQL/HTTP-suite sub-scope **IMPLEMENTED / CI_VERIFIED**. Real production traffic, PgBouncer/database, secrets/configuration and deployed HTTP-drain/Pool-close acceptance remain `DEFERRED_TO_STAGE_10`.
- Separate approvals remain required for `cleanupCounter` retirement, Calendar AuthRateLimit ACL revocation and production Worker/Scheduler activation. No such action, PR merge, retarget or history rewrite is included.
- Source commit for the central adapter: `10092aab47de8b3629f0a8c48692309115f5fc54`; supporting static policy/test and integration changes are on the same PR #72 branch.

### 130.10.27 G4 — Worker / Scheduler activation-readiness preparation (2027-01-02; not activated)

- User approval covers readiness preparation only: reconcile governance records, define a provider-neutral readiness contract, and add static/documentation checks. It does not authorize selecting/provisioning a Scheduler provider, creating production resources or credentials, deploying/invoking the Worker, relaxing its `DATABASE_ENVIRONMENT=test` admission guard, retiring legacy cleanup, revoking Calendar ACLs, or changing the canonical operation catalog status from `planned`.
- Current verified baseline: Worker/OIDC source and isolated PostgreSQL runtime suite are CI_VERIFIED; central request consumption is separately cut over to `sso_request_runtime` and CI_VERIFIED. Calendar's old cleanup callback remains bound to `applicationDb`, with `cleanupCounter`, every-100-consumption cadence, detached best-effort behavior and 48-hour predicate unchanged.
- Keep identities and ownership distinct: `sso_request_runtime` consumes request buckets and has no DELETE; `sso_runtime` is maintenance-only. No new privileges or production Pool activation are part of preparation.
- The provider-neutral readiness checklist is maintained in `docs/security/sso-rate-limit-worker-scheduler-readiness.md`; it covers exact OIDC issuer/audience/subject/JWKS trust, secretless token acquisition, outbound network policy, SSO database endpoint/role, Pool/connection budget, statement/Job/Scheduler/shutdown timeout inequalities, concurrency=1/no queue, three total attempts and bounded backoff, alerts, operational ownership and recovery.
- The future cleanup ownership transition must be reviewed as one coordinated cutover: stop the Calendar request-path cleanup and enable the SSO Worker/Scheduler as sole cleanup owner, then revoke Calendar AuthRateLimit ACL only after proving no Calendar cleanup consumer remains. Ordering, rollback and recovery must be explicitly reviewed before execution; this preparation approval authorizes none of those runtime actions.
- Live external OIDC/JWKS, provider token exchange, production-equivalent PgBouncer/database, deployed Scheduler invocation/retry, alert delivery/recovery, production scale, deployed process lifecycle and real end-to-end ownership cutover remain `DEFERRED_TO_STAGE_10`.
- Preserve `implementationStatus=planned`; readiness documentation or CI checks must never claim production activation or runtime acceptance. GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS and the 50-cell merge-freeze matrix is unchanged.
- Status: READINESS PREPARATION IN PROGRESS; NOT ACTIVATED.


- **Distributed drain-proof constraint (proposal only):** a per-process in-flight Promise registry alone cannot prove quiescence across multiple Calendar instances. Any future cutover design must establish distributed stop-new-cleanup plus acknowledgement/drain for all live instances. A shared Calendar/Worker transaction advisory lock is only a mutual-exclusion safety net, not old-owner retirement; Calendar DELETE ACL revocation is not an in-flight drain proof. See readiness contract §5.2. No runtime change or activation is authorized.
- **Cutover sequencing clarification (proposal only):** the readiness contract §5.1 now identifies the detached/best-effort Calendar cleanup as a drain-proof blocker. Future transfer must quiesce and prove absence of in-flight Calendar cleanup before enabling the SSO Worker; verify the SSO owner in Stage 10; revoke Calendar DELETE only afterward. Rollback must disable and drain SSO before restoring Calendar cleanup. A no-owner interval versus any alternative remains for separate review; overlapping cleanup owners are not permitted. This proposal does not authorize implementation or activation. Current Worker guard, Calendar cleanup, ACLs and catalog implementationStatus=planned remain unchanged.
- Exact-head CI evidence: PR Shared CI Run `53313485212` passed at head `f95c1e7aaa14c2114b4c5b874113f52063ffba56` (66/66 steps; zero failures). The follow-up source-tree review found no Scheduler/Cron production deployment resource candidates; the Worker remains test-only and the canonical operation remains `planned`. This evidence does not close provider-specific or Stage 10 runtime acceptance.

- **Candidate database-coordinated drain fence (proposal only):** readiness contract §5.3 / ADR-038 §20.8 describe a singleton control-row option using Calendar transaction SELECT FOR SHARE + DELETE and a control-plane disable UPDATE that waits for admitted cleanup transactions. It is valid only after every cleanup producer is gate-aware and all stale/ungated instances are drained; otherwise the fence is bypassable and Worker activation remains blocked. No table, migration, ACL, runtime gate or cleanup behavior is implemented or approved. Multiple-pool PostgreSQL proof and stale-instance negative tests are required before any separate design approval.

- **Stronger database-enforced gate candidate (proposal only):** readiness contract §5.4 / ADR-038 §20.9 notes stale Calendar binaries can bypass an app-level gate while retaining direct DELETE. A narrowly owned SECURITY DEFINER cleanup function plus effective Calendar direct-DELETE denial could make PostgreSQL enforce the gate. This requires a non-login least-privilege function owner, fixed search_path/schema-qualified SQL, separate control-plane authority, and proof of ACL lock/drain behavior and concurrent request UPSERT impact. No role/function/table/migration/ACL/runtime change is implemented or approved.
