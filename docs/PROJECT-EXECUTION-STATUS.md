# 项目总计划与持续执行台账

> **本文件是“雕刻时光 / Monorepo + 独立 SSO 平台”项目的跨对话恢复基线。**
> 每次继续工作前，必须先读取本文件及其引用的当前阶段实施文档；每次有实质进展后，必须在本文件追加会话记录并更新状态。
>
> 最后核对：2027-01-02；PR #72 HEAD affb34c92268c1f7f32720a7a8d01b4203b43dd2；本轮文档提交后以新 HEAD 的精确 CI 为准。  
> 当前分支：feat/opaque-rfc9807-prototype；PR #72 Open / Unmerged，base 保持 feat/auth-key-infrastructure；不合并、不 retarget、不改写历史。  
> WP0 CLOSED；Stage 1 G0–G3 COMPLETE、G4 IN_PROGRESS；GOV-ARCH-005/008/009 CLOSED；GOV-ARCH-010 是唯一 ACTIVE。Worker/Scheduler readiness preparation 已获准但仍 NOT ACTIVATED；Worker test-only guard、Calendar cleanupCounter/48h detached cleanup、当前 ACL 与 canonical operation catalog maintenance.authratelimit.cleanup=planned 均保持不变。  
> 已 CI_VERIFIED：SSO schema/ACL、Worker/OIDC source/static 与隔离 PostgreSQL 测试、sso_request_runtime request identity、21 routes / 33 calls central adapter cutover、Calendar cleanup composition、production request Pool admission/process lifecycle。最新 readiness/drain 设计 HEAD affb34c92268c1f7f32720a7d01b4203b43dd2 的 PR Shared CI Run 53316151567 SUCCESS（66/66，零失败）。真实 OIDC/JWKS、生产 Scheduler/Worker、生产 PgBouncer/DB、跨进程/部署/运行恢复验收统一 DEFERRED_TO_STAGE_10。  
> 十阶段 × G0–G4 矩阵：Stage 1 G0–G3 COMPLETE、G4 IN_PROGRESS；Stage 2–10 的 45 个单元 NOT_STARTED。WP0 CLOSED。

## 0. 执行规则与恢复协议

### 0.1 每轮必做

1. 先读取 [全局架构规范索引](./architecture/PLATFORM-ARCHITECTURE-STANDARDS.md) 与 [全局决策登记册](./architecture/PLATFORM-DECISION-REGISTER.md)，再读取本文件，确认十阶段路线、当前阶段、未完成子步骤、不可变决策和最近一条会话记录。
2. 读取本文件“当前阶段”引用的实施文档；不得只依赖摘要或聊天上下文。
3. 核对 GitHub 当前分支 HEAD、PR 状态、最新提交、Push/PR 两类 CI run 及 job/step 结果。
4. 只推进当前阶段最靠前的未完成工作；不得因上下文切换而跳过前置条件或擅自进入后续阶段。
5. 十阶段必须严格按 1→10 顺序逐项完成；每阶段必须独立通过 G0→G1→G2→G3→G4 并关闭后才可进入下一阶段。WP0 是阶段 1 的先决工作包。具体门槛见 [十阶段路线与 G0–G4 顺序治理规范](./architecture/ten-stage-g0-g4-governance.md)。
5. 代码/文档修改遵循 [全局研发交付规范](./architecture/development-and-delivery-governance.md)，通过功能分支和 GitHub PR 交付；CI 只读，不自动提交；不生成 ZIP。
6. 每轮完成后更新本文件：决策、具体文件/代码变化、提交 SHA、PR、CI run 与逐 job 结果、未完成项、下一步。
7. 汇报时区分：设计完成、代码完成、CI 通过、OCI Build 通过、OCI Release、生产 Migration/部署执行。任何一项不得替代另一项。

### 0.2 状态定义

- **未开始**：尚无可核实的设计/实现产物。
- **设计完成**：决策和实施规范已形成，但不代表代码实现。
- **进行中**：存在已完成子项，也有明确未完成子项。
- **代码完成 / 待验收**：实现已提交，但目标 CI/测试尚未通过。
- **CI 通过**：指定 HEAD 的所需 CI jobs 全部成功；被 skip 的 job 必须单独注明。
- **生产待执行**：CI 或隔离测试通过，但生产数据库/生产环境尚未执行。
- **完成**：该阶段所有明确验收标准均有证据，不得仅凭“主要代码已写”勾选。

### 0.3 用户已确认的工作方式

- 通过 GitHub 提交和 PR 推进优先；不要求用户在本地反复执行测试。
- GitHub Actions 完成后应在下一次可交互时主动核对结果；失败优先修复并重新验收，成功后继续当前阶段下一项。
- 本项目本地 PostgreSQL 开发流程不使用 Docker Compose；CI 可使用隔离 PostgreSQL 服务。
- Node.js 24 为项目 CI/运行时目标。
- **当前项目仍处于研发与测试阶段，尚未正式上线；现有数据库数据均为测试数据。阶段 3/5 不要求生产数据迁移、生产备份、生产维护窗口或生产 Migration；只验收研发/测试数据库。生产迁移、数据保全和上线演练统一放到阶段 10。**
- 不修改历史 Prisma Migration，只添加前向 Migration。
- PR #72 继续 Open、Draft、未合并，除非用户明确授权改变。
- 每轮进度记录写入 Git；不得只写在聊天回复或模型记忆中。
- 完整工作包必须集中完成相关源码证据审查；一次性更新蓝图、Manifest、中央矩阵和执行台账；内部核对后统一一个 commit；等待该提交精确 SHA 的 PR Shared CI，通过后继续、失败先修复当前包；仅在有明确技术/风险/验收边界时拆分并记录依据。

## 1. 十阶段总路线

| 阶段 | 范围 | 当前状态 | 完成边界 / 关键下一步 |
|---|---|---|---|
| 1 | Monorepo / SSO 总体架构 | **G0–G3 COMPLETE；G4 IN_PROGRESS（Batch 0 GOV-ARCH-005 CLOSED；Batch 1 GOV-ARCH-008 CLOSED；Batch 2 GOV-ARCH-009 CLOSED；Batch 3 GOV-ARCH-010 ACTIVE）** | ADR-037 冻结 app-scoped Drizzle runtime clients + 同一过渡 PostgreSQL + 唯一根级 migration authority。显式 executor closure、isolated App-owned runtime/test lifecycle、Pool lifecycle fault injection 均 CI_VERIFIED。GOV-ARCH-010 rate-limit cleanup G1 lifecycle 与 G2 Scheduler/OIDC、audit、advisory-lock/idempotency、retry、PostgreSQL clock_timestamp、单条 DELETE 规模和 timeout ordering 合同已 APPROVED / DOCUMENTED；G2 精确 HEAD PR Shared CI Run `53090389673` 已通过。G3 admission checks 与负向 fixtures 已 CI_VERIFIED（SHA `14a523a76708e1665dc353e508f8bb9cf6ffa9b8`；PR Shared CI Run `53093019850` / Job `164408692932`（49 个主步骤全部成功））；G4 AuthAuditEvent ownership implementation SUBMITTED / CI_PENDING；Scheduler adapter、one-shot Job 与生产切换仍 PENDING。21 个调用方仍使用 transitional root executor；旧 cleanup 不得与新 Job 并行。逐测试 rollback/concurrency/HTTP/cleanup exception acceptance 与 production App-owned HTTP/authorization acceptance 仍未完成。Manifest 536 blobs / 0 REVIEW_REQUIRED；PR #72 Open / Draft / Unmerged。 |
| 2 | 身份认证、授权、审计与多租户模型 | **设计基线已形成；实施未完成** | 已有 SSO 安全、授权、资源注册、ER、租户与审计规范；后续需在 SSO 独立应用中实现并验收。 |
| 3 | PostgreSQL 无物理外键规范 | **规范与 CI 门禁已建立；研发/测试环境验收持续进行** | 全局禁止物理 FK、Prisma `@relation` / navigation fields 和 `relationMode = "prisma"`；在研发/测试数据库完成 Migration 与 catalog 验收。生产环境不属于当前阶段范围，统一留到阶段 10。 |
| 4 | 逻辑引用与应用层完整性 | **NOT_STARTED（既有实现仅为候选证据）** | 对应阶段尚未准入；既有逻辑引用实现和审计记录在轮到阶段 4 时重新核验。WP0 仅记录引用语义和调用链证据。 |
| 5 | ORM 权威切换、逻辑引用与历史外键清理 | **NOT_STARTED（Drizzle 现有成果为候选证据）** | 当前已有 24 表、72 drizzle-zod schemas、2 Drizzle migrations 与 Prisma 历史归档证据；正式阶段 5 未准入，届时重新核验，不把已有产物倒签为阶段完成。 |
| 6 | SSO 独立化 | **未开始（等待前置阶段与迁移门槛）** | 建立独立 SSO app、数据库、身份/凭据/会话所有权和服务边界；不得提前把当前单体描述为已拆分。 |
| 7 | Calendar 子应用 | **未开始（等待 Monorepo / SSO 边界）** | Calendar 独立 package、数据库、测试与部署；保持既有业务行为。 |
| 8 | PDP / PEP 多租户授权 | **设计基线已形成；实现未开始** | 资源 Manifest、PDP/PEP、RBAC+ABAC+ReBAC、授权版本与撤权一致性按规范落地。 |
| 9 | 管理后台治理 | **设计基线已形成；实现未开始** | 应用/租户/角色/资源/用户/设备/审计/风险策略等管理能力按权限边界实施。 |
| 10 | 集成、安全验收与部署 | **未开始（部分 CI 基础设施已存在）** | 完成跨应用契约、E2E、安全与恢复演练、生产迁移、部署和运维验收。 |

**当前执行顺序：WP0 CLOSED；阶段 1 G0/G1/G2/G3 COMPLETE；阶段 1 G4 IN_PROGRESS。GOV-API-001 CLOSED（39/39 HTTP methods FULLY_ACCEPTED；44 audit-failure branches CI_VERIFIED）。GOV-ARCH-004、GOV-ARCH-005 Batch 0、GOV-ARCH-008 Batch 1、GOV-ARCH-009 Batch 2 均 CLOSED；当前唯一 ACTIVE 为 GOV-ARCH-010（Stage 1 G4 Batch 3 SSO ownership migration）。ADR-038 G1/G2 已批准并文档化；G2 精确 PR Shared CI Run `53090389673` 已通过；G3 static admission 已 CI_VERIFIED（SHA `14a523a76708e1665dc353e508f8bb9cf6ffa9b8`；PR Shared CI Run `53093019850` / Job `164408692932`（49 个主步骤全部成功））。用户现已批准 AuthAuditEvent 同表 SSO ownership、保留历史行及 Calendar 临时 SELECT/INSERT ACL。当前唯一活动工作项为 GOV-ARCH-010 G4 rate-limit maintenance Worker source/static contract 完整交付；AuthAuditEvent ownership 与 AuthRateLimit schema/ACL 源码基线已准备，Worker/OIDC 源码、metadata allowlist、static policy/test、Manifest 与治理文档正在同一工作包聚合。当前尚无 commit、PR 或新 CI；真实运行验收统一 DEFERRED_TO_STAGE_10。21 个限流调用点仍显式传递 transitional root executor，旧 detached cleanup 尚未移除。24 个 rollback suites、4 个 isolated HTTP suites、并发/commit-visibility 例外与 fixture cleanup crosswalk 已完成 suite-level 分类，逐用例验收仍未完成。Manifest 517 blobs / 0 REVIEW_REQUIRED；PR #72 Open / Draft / Unmerged。Stage 2–10 未准入；Stage 6/7 物理数据库分离仍留待对应阶段。

## 2. 当前阶段详细任务树

### 阶段 1：Monorepo / SSO 总体架构 — G3 边界门禁

**设计基线**
- [x] G2 精确 SHA 的 Shared CI 已通过；G3 设计范围和非目标已写入 docs/architecture/stage-1-monorepo-sso-g3-boundary-gates.md。
- [x] 明确当前 root-only 模式必须兼容通过；不得在 G3 创建 workspace、移动业务代码或实现独立 app。
- [ ] Package manifest/依赖图解析与重复/未知 package、循环依赖、跨 app dependency 正负向 fixtures。
- [ ] TypeScript AST 静态/动态/导出/CommonJS import 扫描与跨 app / contracts / SDK 依赖方向 fixtures。
- [ ] Browser/client 传递依赖扫描，阻断 server-only、DB、Node-only 和 secret/config imports。
- [ ] Changed-path impact 计算与 required-job coverage；未知路径、漏选 app/job 必须 fail closed。
- [ ] 接入现有 .github/workflows/ci-checks.yml；不创建平行 workflow。
- [ ] 真实 root-only 仓库扫描、全套正负测试和精确 SHA Shared CI 通过。

**G3 关闭条件**
1. 各门禁纯策略模块具备 100% 目标分支覆盖或明确的覆盖率验收证据，并有正/负 fixtures。
2. 真实仓库 root-only 模式通过，未来 workspace fixtures 的允许/禁止依赖断言通过。
3. AST 传递依赖检查和 change-impact / required-job contract 均 fail closed。
4. 现有 Shared CI 强制执行全部 G3 checks，精确 SHA 的 PR Shared CI 全部成功。
5. 更新中央矩阵和本台账的实现、测试、CI 证据后，才准入 G4。


### 阶段 1：Monorepo / SSO 总体架构 — G4 workspace 与源码所有权迁移（进行中）

**准入证据**
- [x] G4 蓝图与文档注册表已提交；修复后准入 SHA `99ebff649dd7a802c29e34a75ab1f2cdd946046a` 的 PR Shared CI Run `52080890916` / Job `161037112648` success，Push CI Run `52080884561` success。
- [x] PR #72 保持 Open / Draft / Unmerged；分支 HEAD 与 PR head SHA 一致。

**Batch 0 — GOV-ARCH-005 CLOSED**
- [x] 建立且仅建立五个 workspace packages：`apps/sso`、`apps/calendar`、`packages/sso-contracts`、`packages/sso-sdk`、`packages/config`；workspace patterns 仅为 `apps/*` 与 `packages/*`。
- [x] G3 exact-five workspace、package/import/browser-server/change-impact、Manifest parity 与 root TypeScript baseline forwarding 已接入既有 Shared CI。
- [x] 精确实现 SHA `52b797d7350886fd0250a5128d63d40f281943f6`：Push Run `52721748901` success；PR Shared CI Run `52721756912` / Job `163169011613` 46/46 steps success。

**Batch 1 — GOV-ARCH-008 CLOSED**
- [x] 仅将纯跨应用审计 metadata Zod schema map、事件类型、设备撤销原因类型及确定性 metadata builder 抽取到 `packages/sso-contracts/src/audit-metadata.ts`；根目录 `lib/security/auth-audit-metadata.ts` 保留 SSO-local normalizer 与兼容 re-exports。
- [x] 更新 operation catalog checker，使其读取 canonical package source；新增回归测试验证 API 与 Server Component 引用事件均存在于 canonical schema map。
- [x] Canonical Manifest 已覆盖新 contract path；当前 493 tracked blobs、owner 分布 root-tooling=187 / sso=131 / calendar=160 / platform-shared=15，reviewRequiredCount=0；本包未改变路径所有权清单以外的业务源码位置。
- [x] 最终精确 HEAD `80355b15f8bbec6fa6ac8cf774743abebe95931e`：Push CI Run `52770377765` success；PR Shared CI Run `52770384006` / Job `163333385514` 46/46 steps success。中间 PR Shared CI 失败均已记录并在本包内修复；最终门禁未降级。

**下一候选 — Batch 2 SSO 应用所有权迁移（尚未激活）**
- [ ] 对 SSO 页面、Route Handlers、Server Components、服务/安全模块、静态资源、测试/fixtures、脚本与跨域共享依赖进行完整源码及消费者证据审查。
- [ ] 证明每个迁移单元的唯一 owner、依赖图、DB/Drizzle 访问边界、测试层与验收条件；明确 root 兼容策略和最小可独立迁移边界。
- [ ] 在完成审查后，形成 GOV ID、蓝图、Manifest 影响清单、中央矩阵与执行台账的完整工作包定义，再单独激活；在准入前不移动 SSO 业务源码。

**禁止事项**
- 不重开 WP0；G4 Manifest 是持续维护的所有权证据，不代表已完成所有运行时迁移。
- 不提前拆分 SSO/Calendar 物理数据库（阶段 6/7），不提前改造 Drizzle/Prisma 权威边界（阶段 5），不重写授权/审计语义（阶段 2/8/9），不实施部署分离（阶段 10）。
- 所有迁移必须保持 PR #72 Open / Draft / Unmerged；不得改写历史或降低既有 CI 门禁。


### Batch 0 资产清单初始盘点（基于 41c1eeb99a0de4cf000ff6408febfbdedc083a4b）

- 资产清单：`docs/architecture/stage-1-g4-asset-ownership-manifest.json`，源树 474 个 tracked blobs，未截断；每个路径一条初始记录。
- 初始 owner 统计：root-tooling=180、sso=126、calendar=157、platform-shared=11。
- 当前有 13 个 REVIEW_REQUIRED 项，涉及跨域/过渡数据库runtime、共享schema/validator、全局layout/header、共享logger等；这些项目未被假装为最终归属审查完成。
- 当前清单是路径级初始盘点，不代表动态导入/实际消费者已审计。下一步以 AST/import graph、Next route entry 与 CI扫描结果逐项复核 owner、runtime、DB归属、消费者和目标路径。
- REVIEW_REQUIRED 项获得明确处置、资产完整性机器校验通过前，不创建 workspace manifests、不移动业务源码；此限制不重开 WP0。

### 阶段 4：逻辑引用与应用层完整性（历史候选证据；阶段状态 NOT_STARTED）


#### 4.1 历史关系与约束清点

- [x] 读取历史 Prisma Schema，确认 23 个 Model 中有 27 条 `@relation`：23 条正向关系、4 条反向导航。
- [x] 逐类识别历史 Cascade / SetNull / Restrict、复合引用和触发器风险。
- [x] 建立逻辑引用清单和权威服务归属。
- [x] 明确逻辑引用不等于物理外键；保留标量 ID，不建立跨库物理引用。

#### 4.2 应用层完整性方案与实现

- [x] 定义引用目标存在性、目标状态、所有权、作用域、版本一致性检查。
- [x] 定义事务内校验与写入、目标行锁、条件更新、唯一约束、advisory lock 等并发控制手段。
- [x] 定义历史引用保留、逻辑删除、停用/tombstone 和显式清理原则；不得隐式级联删除或改写历史用户引用。
- [x] CalendarSettings：User 行锁后按 userId upsert；管理员节日 Server Component 已移除直接 Prisma upsert，统一调用 upsertCalendarSettings()。
- [x] CustomFestival：事务内验证角色、PERSONAL/PUBLIC scope、所有权；更新/删除锁定目标行。
- [x] StatutoryRuleSet：按 country 使用 advisory lock。
- [x] AnnualHolidaySchedule：按 country + year 使用 advisory lock。
- [x] ChinaFestival：管理员事务内复核，JSONB 使用严格 Zod/schemaVersion 校验；普通字段 PATCH、启停和删除均限定 country=CN。
- [x] 管理员假期页面只读取 CN StatutoryRuleSet / AnnualHolidaySchedule。
- [x] 年度安排与法定规则的启停/删除领域服务均限定 CN；非 CN 目标返回 not-found/false，不能改变境外记录。
- [x] PasswordResetToken：签发、消费和清理使用事务服务。
- [x] OPAQUE 注册、登录状态、恢复、恢复码和恢复注册挑战：主要写入路径已事务化，并验证 owner、credentialVersion、状态、期限和单次消费。
- [x] AuthSession Legacy/OPAQUE 创建与撤销路径已有事务保护。
- [ ] 全量审计所有 API 读取路径是否存在跨用户/跨租户/跨作用域数据暴露，尤其对象级与字段级授权。
- [ ] 全量审计 Server Component、Route Handler、Server Action 的身份/角色快照来源与授权一致性。
- [ ] 全量审计原生 SQL、Prisma raw query、批量写入、Seed、脚本和后台任务，确认没有绕过领域服务。
- [ ] 补齐必要的目标状态并发变化、事务回滚、重复请求、跨作用域引用、历史引用保留测试。
- [ ] 审查 AuthDevice、SecureChannel、RecoveryChallenge 当前未启用的创建/签发路径；没有生产入口的功能保持“未启用/未来门槛”，不虚构补齐。
- [ ] AuthKeyRotation 创建服务和并发测试存在，但尚未接入生产轮换工作流；在对应工作流实现前保持未完成。
- [ ] 根据审计结果更新逻辑引用矩阵，逐项给出代码入口、事务边界、并发策略、失败语义和测试证据。

#### 4.3 阶段 4 关闭条件

只有以下全部完成才能关闭：
1. 所有逻辑引用均有权威服务、校验位置、状态规则和并发策略。
2. 所有可达写入入口均不能绕过完整性校验。
3. API 读取与字段级授权无未处理缺口。
4. 原生 SQL、批量写入、脚本、Seed、后台任务已纳入审计。
5. 关键负向、并发、回滚和历史保留测试通过。
6. 证据已写入逻辑引用清单及本台账。

### 阶段 5：Drizzle 权威切换、逻辑引用与历史外键清理（历史候选证据；阶段状态 NOT_STARTED）

#### 5.1 关系依赖清理

- [x] 完成 27 条历史 Prisma relation 的清点。
- [x] 认证查询从关系导航改为 JOIN / 标量 ID 查询。
- [x] User + CalendarSettings 嵌套注册写入改为同一事务显式写入。
- [x] User + UserCredential 测试 fixture 改为显式事务写入。
- [x] Seed 与 OPAQUE 注册路径移除关系嵌套依赖。
- [x] 当前 Prisma Schema 的 `@relation` 数量为 0；没有 Prisma relation navigation fields。
- [x] 没有启用 `relationMode = "prisma"`；没有保留显式 referential actions。
- [x] 新增前向 Migration：`archive/prisma-migrations/20261223120000_remove_physical_foreign_keys/migration.sql`。
- [ ] 在研发/测试数据库执行前向 Migration，确认迁移可重复部署、无意外数据丢失，并通过 PostgreSQL catalog gate。
- [ ] 在独立测试数据库执行完整集成回归，验证原 FK/Trigger 所承担的业务完整性均由应用层服务接管。
- [ ] 对研发/测试 Migration 的失败/重试/恢复路径进行验证；不能简单恢复历史 FK 替代应用层完整性。
- [ ] 生产数据库身份核验、备份、审批、生产 Migration 和生产恢复演练不属于当前阶段任务，统一登记在阶段 10。

#### 5.2 阶段 5 关闭条件

- Schema / Prisma 层关系依赖为 0。
- 前向 Migration 已在研发/测试数据库成功应用，且可由空库完整部署。
- 研发/测试数据库 catalog 证明没有禁止的 FK / Trigger。
- 应用层完整性测试覆盖原外键约束承担的行为。
- 测试数据中的历史引用与业务记录保持预期状态。
- CI、Migration、catalog 和业务回归证据进入 Git。
- 生产 Migration / 生产数据保全不作为阶段 5 关闭条件，留到阶段 10。

### 阶段 0 / WP0：Monorepo 迁移前盘点（阶段 1 的先决工作包）

> WP0 不是额外的第十一阶段；它是阶段 1 实施前置条件。WP0 只负责证据盘点、只读核验、差距识别与整改分流，不负责修复后续阶段的问题。不能在 WP0 合理完成的工作已登记到对应阶段待办清单；不得为清空 WP0 而提前实施。

- [x] 现有单体目录、Prisma Model、API、页面、测试文件和脚本初步盘点。
- [x] 测试文件归属初步确认：27 个测试文件 = 24 SSO + 2 Calendar + 1 根级工程工具。
- [x] 更正文档口径：`client-ip.test.ts` 与 `read-limited-json.test.ts` 归 SSO；根级工程工具只保留 `database-target.test.ts`。
- [ ] 完成 27 个 integration 文件逐用例 setup/teardown、fixture、事务传播、共享 pool、失败清理和真实提交例外的证据审查；只登记整改，不批量改造测试。
- [ ] 完成 API 入口、当前身份/角色检查和测试断言的只读映射；将统一 PEP、对象/字段授权与 outcome 补齐分派阶段 8/9，不在 WP0 实施。
- [ ] 完成 Server Component 身份与数据访问依赖盘点。
- [ ] 完成所有 Migration / 原生 SQL 的跨域依赖逐文件复核。
- [ ] 完成应用文件、Prisma Model、环境变量、脚本和部署资产的最终归属表。
- [ ] WP0 关闭后，仍须先启动阶段 1 G0 并按 G0→G4 完成；不得将 Calendar workspace 机械迁移提前放入 WP0。SSO 数据迁移或 OIDC 切换不属于 WP0。

## 3. 关键架构决策登记（不可因对话切换而重议）

### 3.1 数据库与引用完整性

- 所有数据库禁止物理 Foreign Key Constraint。
- Drizzle schema 禁止 `relations()`、`foreignKey()`、`.references()` 和任何物理 FK；历史 Prisma Schema 仅作为迁移审计证据。
- 允许主键、唯一约束、普通标量 ID、非外键 CHECK 约束与索引。
- 引用存在性、状态、类型、归属和版本由权威应用服务验证。
- 同库校验与写入必须在同一事务；按风险使用行锁、条件更新、唯一约束或 advisory lock。
- 跨库不宣称原子事务；通过服务端协议、版本、幂等和必要的 outbox/receipt 协调。

### 3.2 Subject、用户删除与历史数据

- User Subject ID 不可变、永不复用。
- 账号删除只做逻辑删除。
- SSO 与各子应用数据库中的用户引用数据保持不变；不级联删除、不改写、不匿名化。
- 邮箱规范化后全局唯一；逻辑删除后邮箱仍由原 Subject 占用，恢复时恢复原 Subject。
- 邮箱是产品层用户唯一标识，不是跨库外键；跨应用历史引用使用 Subject ID。

### 3.3 SSO 授权和撤权一致性

- SSO 在同一协调序列串行仲裁 `COMMIT_GRANTED` 与 `REVOKE_COMMITTED`。
- `COMMIT_GRANTED` 是敏感操作授权线性化点：提交许可先赢，操作可完成，即使子应用数据库稍后提交；撤权先赢则不签发新的提交许可。
- 管理员撤权事务提交后，所有后续授权请求必须基于最新授权版本，不得复用旧 ALLOW。
- 已授权普通读取/普通操作允许完成；删除、导出、批量修改和 HIGH/CRITICAL 操作执行或提交前再次校验授权状态。
- SubjectPermissionOverride 首期只表达显式 DENY；Subject 级 ALLOW 不允许；DENY 优先于 RBAC/ABAC/ReBAC ALLOW。
- 用户提出角色/权限授予或撤销申请，由一名有权管理员审批；HIGH/CRITICAL 管理员操作要求 step-up、理由、二次确认和强化审计，但不引入双人审批要求。

### 3.4 SSO / 子应用隔离

- SSO 是身份、凭据、Session、授权、资源注册和平台审计数据唯一权威写入方。
- Calendar 不直接访问 SSO 数据库，不复制用户凭据或角色表。
- 第一期子应用概览只使用 Web Components + Shadow DOM。
- 不实现 iframe、Module Federation、Worker/WASM 等其他 Renderer；只预留轻量稳定 Renderer 扩展接口。
- SSO 对业务应用提供稳定 API / OIDC / SDK；应用侧 PEP、SSO 侧 PDP。
- 第一阶段共享包保持少量：contracts、SDK、开发配置；不为抽象而提前拆出细碎包。

### 3.5 认证与生产安全

- OPAQUE 是 SSO 内部认证方式；业务应用通过标准 OIDC 等协议接入，不各自实现 OPAQUE。
- OPAQUE 1.1.0 已知 WASM 风险未解决前，不得将原型开关用于生产。
- OPAQUE 1.1.1 正式发布前，按用户决定暂停 1.1.0 畸形输入压力测试；升级后核验 tarball integrity / provenance / source commit 并完整回归。
- 登录后所有需要认证的业务 API 目标上通过 Secure API 应用层加密；TLS 仍然必需；不允许明文 fallback。
- 首期文件/头像上传下载也纳入 Secure API；采用有界分块协议与服务端配额。
- SecureChannel 状态首期以 PostgreSQL 事务/行锁/条件更新为权威；不先引入 Redis。

### 3.6 部署与验证

- Node.js 24。
- 独立应用独立构建、测试、类型检查、数据库和部署。
- 不用 Docker Compose 作为本地数据库开发前提。
- CI 的 OCI Build 不等于 OCI Release；CI 测试库结果不等于生产数据库状态。
- 任何生产数据库 Migration、密钥轮换、生产开关启用或 PR 合并，必须有用户明确授权及可审计证据。

## 4. 关键实施文档索引

| 全局规范入口 | 作用 |
|---|---|
| [全局架构规范索引](./architecture/PLATFORM-ARCHITECTURE-STANDARDS.md) | 所有全局强制架构/工程规范的唯一入口 |
| [全局决策登记册](./architecture/PLATFORM-DECISION-REGISTER.md) | 用户批准决策与 APPROVED/DOCUMENTED/IMPLEMENTED/CI_VERIFIED/RELEASE_ACCEPTED 状态 |
| [研发交付规范](./architecture/development-and-delivery-governance.md) | Git/PR/CI/助手执行规则及已批准技术交付决定 |
| [工程质量规范](./architecture/global-engineering-quality-standard.md) | TypeScript、Zod、ESLint/Prettier、测试和发布门禁 |
| [数据库/API 契约规范](./architecture/database-and-api-contract-standard.md) | Drizzle/drizzle-zod、API契约、逻辑引用和数据库测试回滚 |
| [文档权威与冲突解决](./architecture/document-authority-and-conflict-resolution.md) | 文档优先级、历史快照和例外治理 |

| 文档 | 作用 |
|---|---|
| [Monorepo / SSO 总体架构](./architecture/monorepo-sso-platform.md) | 总体目标目录、依赖方向、SSO/Calendar 边界 |
| [Monorepo 现状盘点](./architecture/monorepo-inventory.md) | 当前文件、API、Model、测试和迁移前盘点 |
| [数据库逻辑引用初始清单](./architecture/database-logical-reference-inventory.md) | 逻辑引用逐项范围 |
| [数据库引用完整性迁移方案](./architecture/database-reference-integrity-migration.md) | 历史关系、完整性迁移步骤与约束 |
| [PostgreSQL 开发规范](./architecture/postgresql-database-development-standard.md) | 全局数据库强制规范 |
| [测试迁移基线](./architecture/monorepo-testing-migration-baseline.md) | 测试归属和拆分前置条件 |
| [测试策略](./architecture/monorepo-testing-strategy.md) | unit/integration/contract/E2E 策略 |
| [SSO 安全总纲](./security/sso-security-architecture.md) | 身份、密钥、会话、设备、威胁模型 |
| [SSO 授权架构](./architecture/sso-authorization-architecture-v1.md) | RBAC/ABAC/ReBAC、撤权与线性化语义 |
| [SSO 资源 Manifest / RBAC](./architecture/sso-resource-manifest-rbac.md) | 资源注册、动作、绑定与授权模型 |
| [SSO 数据库 ER 模型](./architecture/sso-database-er-model.md) | SSO 领域数据模型和应用层引用 |
| [GitHub Actions CI/CD](./architecture/github-actions-ci-cd.md) | CI 门禁与发布流程 |
| [Serverless 部署架构](./architecture/serverless-deployment-architecture.md) | 云厂商中立部署目标 |

## 5. CI / PR / 提交证据台账

### 5.1 当前工作分支与 PR

- Repo：`lza/calendar`
- Branch：`feat/opaque-rfc9807-prototype`
- PR #72：[OPAQUE RFC 9807 注册登录预研与原型](https://github.com/lza/calendar/pull/72)
- PR 状态：Open / Draft / 未合并；必须保持。
- 本轮开始时最近已知 HEAD：`c521829a44f20b90d8bd3987b070ff895a3061c3`。
- 本轮开始时相关提交：
  - `79aec147...`：Calendar 管理版本操作管理员权限负向集成测试。
  - `e8030715...`：修复上述测试缺失的领域服务导入。
  - `caacabae093855c49dd6555bb10ac3f74c92a576`：修正历史 Prisma relation 计数为 27（23 正向 + 4 反向）。
  - `c521829a44f20b90d8bd3987b070ff895a3061c3`：修正测试资产归属为 24 SSO / 2 Calendar / 1 根级工程工具。

### 5.2 最新已完成 CI（2026-12-23）

| 触发 | Run ID | 结果 | 关键 jobs |
|---|---:|---|---|
| Push | [51278119453](https://github.com/lza/calendar/actions/runs/51278119453) | **completed / success** | Independent PostgreSQL Migration validation：success；Typecheck, PostgreSQL tests, build and container：success；Publish versioned OCI image：skipped |
| Pull Request | [51278126988](https://github.com/lza/calendar/actions/runs/51278126988) | **completed / success** | Independent PostgreSQL Migration validation：success；Typecheck, PostgreSQL tests, build and container：success；Publish versioned OCI image：skipped |

关键通过步骤：
- Node.js 24 / pnpm 安装。
- 空 PostgreSQL 数据库完整应用 Migration。
- 静态数据库策略检查。
- PostgreSQL catalog 检查无物理 FK、无用户 Trigger。
- Typecheck。
- 隔离测试数据库 Migration。
- Unit + PostgreSQL integration tests。
- Next.js production build。
- OCI container image build。

**严格边界：** 两个 CI run 均未发布 versioned OCI image；发布 job 是 skipped。CI PostgreSQL 是隔离环境，不能证明生产数据库已执行 `20261223120000_remove_physical_foreign_keys`。

### 5.3 更早 CI 失败与修复链

- Push run `51277204543` / PR run `51277211356`：Migration validation 通过，但 Typecheck 因新增测试漏导入 `deleteAnnualSchedule`、`deleteStatutoryRuleSet` 失败；后续测试/Build/OCI Build 被跳过。
- 随后提交 `e8030715...` 补齐导入。
- 后续最新 HEAD 的 Push / PR CI（上表）均通过。
- 被取消的旧 HEAD runs 不作为最新 HEAD 验收依据。

### 5.4 后续 Calendar 国家范围修复批次（2026-12-23）

| 触发 | Run ID | 当前结果 | 范围 |
|---|---:|---|---|
| Push | [51282990024](https://github.com/lza/calendar/actions/runs/51282990024) | **completed / success** | Migration validation、Typecheck、隔离 PostgreSQL tests、Next.js build、OCI Build 均成功；OCI Release skipped |
| Pull Request | [51283004921](https://github.com/lza/calendar/actions/runs/51283004921) | **completed / success** | Migration validation、Typecheck、隔离 PostgreSQL tests、Next.js build、OCI Build 均成功；OCI Release skipped |
| Push | [51284306414](https://github.com/lza/calendar/actions/runs/51284306414) | **superseded by later HEAD** | 旧 HEAD 的 Calendar 范围修复；不作为当前最新代码验收依据 |
| Pull Request | [51284313603](https://github.com/lza/calendar/actions/runs/51284313603) | **superseded by later HEAD** | 旧 HEAD 的 PR CI；不作为当前最新代码验收依据 |

**边界：** 512829/512830 对应 0ae1807 修复后的前一代码 HEAD，不覆盖本轮新增代码。512843 两个 run 才是本轮 Calendar 修复批次的验收依据。Versioned OCI Release 当前均不在本轮验收目标内。
### 5.5 ChinaFestival 写入领域服务收敛批次（2026-12-23）

| 触发 | Run ID | 核对时结果 | 范围 |
|---|---:|---|---|
| Push | [51284544857](https://github.com/lza/calendar/actions/runs/51284544857) | **completed / success** | 上一批 CalendarSettings / 假期国家范围修复；Migration、Typecheck、PostgreSQL tests、Next.js Build、OCI Build 均通过；OCI Release skipped |
| Pull Request | [51284556709](https://github.com/lza/calendar/actions/runs/51284556709) | **completed / success** | 同上；全部验收 jobs 通过；OCI Release skipped |
| Push | [51289717488](https://github.com/lza/calendar/actions/runs/51289717488) | **in_progress** | ChinaFestival 创建、启停、删除统一进入领域服务及 PostgreSQL 负向测试；独立 PostgreSQL Migration validation 正在执行 |
| Pull Request | [51289873377](https://github.com/lza/calendar/actions/runs/51289873377) | **in_progress** | 当前文档 HEAD 的 PR CI；独立 PostgreSQL Migration validation 正在执行。Push `51289859593` 仍待完成 |

**验收边界：** 51284544857 / 51284556709 只验收 `ceaa116` 及此前代码；不覆盖 ChinaFestival 本轮新增服务。核对时 `51289717488` 与 `51289873377` 均 in_progress，当前仅处于独立 Migration job；Typecheck、集成测试、Build、OCI Build 尚未验收。

## 6. 本轮会话记录

### 2026-12-23：恢复上下文、核验 CI、建立持续台账

**用户要求**
- 继续当前项目工作。
- 明确要求把整体计划和每次对话的进度写入 Git 文档，防止聊天超出上下文上限后计划偏移。

**本轮核实**
- Push run `51278119453`：completed / success。
- PR run `51278126988`：completed / success。
- 两个 run 的 Migration validation、Typecheck、PostgreSQL tests、Next.js production build、OCI container build 均成功。
- 两个 run 的 versioned OCI publish job 均 skipped。
- PR #72 仍 Open / Draft / 未合并。
- 现有文档仍保留较早 HEAD 的历史快照；本文件建立为跨对话的最新执行台账，后续应继续同步修订各专项文档中的过时快照。
- 当前 27 个测试文件的归属基线为 24 SSO、2 Calendar、1 根级工程工具；逐文件 setup/teardown 深度审查仍未完成。
- 当前主工作仍为阶段 4 应用层逻辑引用完整性审计；阶段 5 Schema/ORM 解耦子步骤已完成，但生产 Migration 未执行。

**本轮提交**
- 本文件首次创建提交：`ade8274c9574d22e00ecfa1c94a37055f062732b`。
- 本轮回填首次创建 SHA 的提交：`cd6ecd5d6edab3d785accf176c696a6ef4cbf143`。
- 代码未改动；未运行本地测试；未执行生产 Migration；未合并 PR。

**下一步（下一轮开始前必须做）**
1. 先核对本文件创建提交后的分支 HEAD、PR #72 状态和新 HEAD 对应的 Push/PR CI。
2. 保持 PR #72 Open / Draft / 未合并。
3. 继续阶段 4：优先完成 API 对象级/字段级授权、Server Component 数据访问、原生 SQL/批量写入/脚本/后台任务的完整性审计。
4. 审计结果回填 `database-logical-reference-inventory.md` 和本台账，并新增必要负向/并发/回滚测试。
5. 阶段 4 关闭前不得进入生产 FK Migration 执行；生产 Migration 需要单独核验目标、备份、审批和用户明确授权。
6. 不把 CI OCI Build 成功写成 OCI Release；不把 CI 空库 FK 检查写成生产数据库清理完成。

## 6.1 本轮台账落库补充（2026-12-23）

- [x] 新建权威执行台账 `docs/PROJECT-EXECUTION-STATUS.md`，包含十阶段路线、阶段 4/5 细颗粒度任务树、WP0 盘点、关键架构决策、实施文档索引、CI 证据和会话追加模板。
- [x] 在根目录 `AGENTS.md` 增加强制恢复规则：任何后续 Monorepo / SSO / Calendar 工作前必须读取本台账；每轮有实质进展后必须写回。
- [x] 台账创建提交：`ade8274c9574d22e00ecfa1c94a37055f062732b`。
- [x] 台账首次 SHA 回填提交：`cd6ecd5d6edab3d785accf176c696a6ef4cbf143`。
- [x] AGENTS 恢复入口提交：`9b76b97b7816501b2e442b1b3f72c2edc9194e32`。
- [ ] 上述文档提交后的最新 HEAD 专属 CI 尚未返回 workflow run；不能沿用前一 HEAD 的 CI 结果替代新 HEAD 验收。
- 当前已知分支 HEAD（台账本次更新前）：`9b76b97b7816501b2e442b1b3f72c2edc9194e32`；本次台账追加会再产生一个文档提交。
- PR #72 继续 Open / Draft / 未合并。

后续操作：先检查本次最新文档提交是否触发 CI；若无 workflow run，记录为“文档提交未触发/尚无 CI 结果”，不要推断通过。代码推进仍按阶段 4 未完成清单执行。



## 6.2 本轮范围校准与 Calendar API 对象范围修复（2026-12-23）

**用户新增确认：研发/测试阶段，不做生产数据迁移**
- 当前系统尚未正式上线，现有数据库数据均为测试数据。
- 阶段 3/5 的数据库验收范围限定为研发/测试数据库：Migration 可部署、catalog 门禁通过、应用层完整性回归通过。
- 不要求当前阶段执行生产备份、生产维护窗口、生产 Migration 或生产数据保全；这些工作统一放到阶段 10 的上线准备与部署验收。
- 独立数据库目标校验仍然保留，不能因为数据是测试数据就允许将测试命令指向任意数据库。

**本轮开始时基线**
- Branch：`feat/opaque-rfc9807-prototype`。
- PR #72：Open / Draft / 未合并，保持原状态。
- 先前台账将生产 Migration 列为阶段 5 未完成项；本轮按用户最新范围决策修正，不再作为阶段 3/5 阻塞条件。

**阶段 4 API 对象范围审计发现与修复**
- 审查 `app/api/admin/china-festivals/[id]/route.ts` 时发现：PATCH 的普通字段更新分支原先仅按全局 `id` 执行 `update`，没有与启停/删除分支一样限定 `country = 'CN'`。
- 这会使管理员接口在存在非 CN 的 ChinaFestival 记录时，可能通过已知 ID 修改不属于中国节日管理范围的数据。
- 新增 `patchChinaFestival()` 领域服务：事务内重新锁定并校验管理员 User，更新条件强制包含 `id + country = CN`；只有目标为 CN 记录时才返回更新结果。
- Route 改为调用该领域服务；跨国家记录返回 404，不泄露或修改目标记录。
- 新增 PostgreSQL 集成回归：境外记录更新被拒绝且原值不变；CN 记录更新正常。

**本轮文件与提交**
- `lib/calendar-integrity.ts` — `ea6d277ebd030a9bf6f0f33fd224e4ea91c68ac4`。
- `app/api/admin/china-festivals/[id]/route.ts` — `04e34b5cefc89b546cb4f13be3e4fffa3b036d89`。
- `tests/calendar-data.integration.test.ts` — `ee0b88f855fb398e87790b76a3533c837a74d7fe`。
- 本轮代码提交已产生；最终分支 HEAD 及 CI 结果需在本节后续补记。

**CI / 验收**
- 本轮代码提交后，尚未取得对应最新 HEAD 的 Push / PR workflow 结果；不得提前标记通过。
- 未运行本地测试；未执行任何生产数据库操作。

**仍未完成**
- 继续逐项审查其他 Calendar API 的对象范围、字段白名单和角色快照。
- 完成 Server Component / 页面读路径的身份与数据域审查。
- 完成原生 SQL、批量写入、Seed、脚本和后台任务绕过检查。
- 为剩余逻辑引用补齐负向、并发、回滚及目标状态变化测试。

**下一步**
1. 检查本轮最新代码 HEAD 对应 Push / PR CI；失败先修复，成功后继续。
2. 审计剩余 Calendar 管理 API 和只读页面的数据范围，重点检查国家、资源 ID、owner、角色快照和字段更新边界。
3. 把逐路由审计矩阵补充到 `database-logical-reference-inventory.md` 和 WP0 迁移盘点。
4. 阶段 4 完成后，再按研发/测试环境标准关闭阶段 5；生产迁移留到阶段 10。

## 6.3 阶段 4 Calendar 写入服务绕过与国家范围收敛（2026-12-23）

**开始时核验**
- 上轮修复提交 0ae18072ee520daffd1514f75a4a71b6a0f0757b 的 Push run 51282990024 和 PR run 51283004921 均 completed / success。
- 两组 CI 的 Migration validation、Typecheck、隔离 PostgreSQL tests、Next.js production build、OCI container build 均通过；versioned OCI publish job 均 skipped。
- PR #72 仍 Open / Draft / 未合并。
- 本轮代码基线提交 87c3fe2e0ad1b79bbda48ec43600d4ec3a861be8；本轮文档更新前最新代码已包含本轮修复。

**阶段 4 新发现与修复**
1. Admin festivals Server Component 直接调用 prisma.calendarSettings.upsert()，绕过事务领域服务。
   - 已改为调用 upsertCalendarSettings()，复用 User 行锁与 userId 引用校验。
2. Admin holidays 页面读取 StatutoryRuleSet / AnnualHolidaySchedule 时未限定 country。
   - 两个查询均增加 country=CN 条件。
3. 法定规则与年度安排的启停/删除领域服务仅按全局 ID 操作，没有将中国业务范围写入目标条件。
   - setAnnualScheduleActive()、setStatutoryRuleActive() 的候选读取、锁后重读和最终条件更新均限定 CN。
   - deleteAnnualSchedule()、deleteStatutoryRuleSet() 的候选读取和最终 deleteMany 均限定 CN。
   - advisory lock key 使用 CN 固定业务键。
4. 新增 PostgreSQL 集成测试，直接构造 US 年度安排和法定规则，验证启用、停用、删除全部被拒绝，且原记录仍存在并保持 active。

**文件与提交**
- app/admin/festivals/page.tsx — a5244d42982b27eb87fbc2d9460e28c49ecc9721
- app/admin/holidays/page.tsx — e8fbc46fd946e3254380591b0e538fe943ffb679
- lib/calendar-integrity.ts — 49181cc39ebedff4c720bdb170a62f5359ca6ab3
- tests/calendar-data.integration.test.ts — 87c3fe2e0ad1b79bbda48ec43600d4ec3a861be8
- docs/architecture/database-logical-reference-inventory.md — e216c62713335a319e3a8a557801da2d3e4c3946
- 本台账本轮追加提交由当前 update_file 操作产生；需在操作结果后回填其 SHA。

**CI / 验收**
- Push run 51284306414：queued（核对时）。
- PR run 51284313603：pending（核对时）。
- 尚未取得本轮代码的完整 CI 结果；不能沿用 512829/512830 作为本轮验收。
- 未运行本地测试；所有测试数据均由 CI 隔离 PostgreSQL fixtures 管理。
- 未执行生产数据库操作；当前研发/测试阶段不要求生产迁移。

**本轮完成**
- 已移除管理员节日页绕过 CalendarSettings 领域服务的直接写入。
- 已将假期管理只读查询限定中国范围。
- 已将法定规则/年度安排启停和删除限定中国范围。
- 已新增境外记录负向集成测试。
- 已更新逻辑引用专项清单和本台账。

**仍未完成**
- API 对象级/字段级授权逐路由审计。
- Server Component / Route Handler / Server Action 的身份、角色快照和读取范围审计。
- 原生 SQL、Prisma raw、批量写入、Seed、脚本、后台任务的完整绕过审计。
- 关键引用的目标状态并发变化、事务回滚、重复请求测试仍需逐项盘点。

**下一步**
1. 首先检查 51284306414 与 51284313603 的最终结果；失败优先修复。
2. CI 通过后继续剩余 Calendar 管理 API 与页面读路径审计，逐项检查 country、record ID、owner、role、字段白名单。
3. 把逐 API 对象级/字段级授权矩阵补入 Monorepo inventory / WP0 文档。
4. 阶段 4 的应用层完整性审计完成后，再按研发/测试标准收尾阶段 5。
## 6.4 阶段 4 ChinaFestival 写入领域服务收敛（2026-12-23）

**开始时核验**
- 上轮代码 HEAD `ceaa1168e2f88ac94572abb2e8d6eee04b9929d0` 的 Push run `51284544857` 和 PR run `51284556709` 均 completed / success。
- 两个 run 的空库 Migration、数据库策略与 catalog、Node.js 24 Typecheck、隔离 PostgreSQL tests、Next.js production build、OCI image build 全部通过；versioned OCI Release 均 skipped。
- PR #72 仍 Open / Draft / 未合并。
- 用户已明确当前为研发/测试阶段，所有数据均为测试数据；现阶段不执行、不等待生产数据库迁移，生产迁移留到阶段 10。

**本轮审计与改造**
- 发现 ChinaFestival 的 POST 创建、PATCH isActive、DELETE 虽然已在 Route 内有事务和角色锁，但仍直接写 Prisma，未统一经过 Calendar 领域服务；普通字段 PATCH 已使用 patchChinaFestival()。
- 在 lib/calendar-integrity.ts 新增 createChinaFestival()、setChinaFestivalActive()、deleteChinaFestival()。
- 三个服务均在同一事务内锁定 User 并重新验证当前数据库角色为 ADMIN；创建时服务端强制 country=CN 与 dateRuleSchemaVersion=1；启停/删除最终条件均包含 id + country=CN。
- POST、PATCH isActive、DELETE Route Handler 已改为调用领域服务；移除 id Route 中重复的 Route-local lockAdmin()。
- 新增 PostgreSQL 集成测试：普通用户直接调用 create 服务被拒绝；创建服务强制 CN；US 节日不能启停或删除且原记录保持 active；CN 记录可正常停用并删除。

**提交记录**
- cf712ed69de13a9b3ef166844459e04968fa28bf：新增 ChinaFestival 三个领域服务。
- d0a3450e274e4df68d4f3c3c2abb0bb4d2255525：POST 接入 createChinaFestival。
- 2bfd284f8d92da3c8d9e47dc22098c1e009b098a：保留 Route 使用的 Prisma Client 实例导入。
- 136d18386084427e15e7abbd9585678fcc068a33：PATCH 启停与 DELETE 接入领域服务。
- cdec4e5697996e7e8a66dcb3f846a1f4059c6a61：新增 PostgreSQL 集成测试。
- 0366ae82912a62dc8417f8b387f550ae3224318c：更新逻辑引用专项清单。
- 本台账本轮更新由当前 GitHub 文件提交操作生成；随后核验并回填提交 SHA。

**CI / 验收**
- 上一批 `ceaa116` Push `51284544857` 与 PR `51284556709` 已双双通过，不能将其当作本轮新代码验收。
- 本轮代码提交 `cdec4e5` 触发 Push run `51289717488`；核对时 queued，尚无最终结论。
- 当前 commit 查询未返回对应 PR workflow run；继续监控，不将旧 PR run 当作本轮验收。
- 未运行本地测试；本轮测试由 GitHub Actions 隔离 PostgreSQL 执行。
- 未执行生产数据库操作；当前阶段不要求生产迁移。

**本轮完成**
- ChinaFestival 的四类写操作（create、普通字段 patch、activate/deactivate、delete）现均通过领域服务；Route 负责身份前置检查、输入解析和 HTTP 映射。
- 服务内部统一锁定 User 并复核 ADMIN；所有目标写操作都限定 CN。
- 专项审计清单已追加第 31 节。

**仍未完成**
- 本轮新代码尚未通过 Push/PR 完整 CI。
- GET 列表查询仍由 Route 直接执行，但管理员会话校验与 CN 过滤已存在；暂不强制把纯只读查询抽为事务写服务。
- 27 个 Route Handler 的完整对象级/字段级授权审计仍未完成；当前表格属于静态初审。
- Server Component、Server Action、raw SQL、批量写入、Seed/脚本和后台任务的完整绕过审计仍待完成。

**下一步**
1. 首先检查 Push run `51289717488` 的所有 jobs / steps；若失败优先修复并重跑。
2. 确认 PR #72 是否出现覆盖当前 HEAD 的 PR workflow run；如果没有，记录 CI 触发机制事实，不以旧 HEAD 替代。
3. 本轮 CI 通过后，继续 Calendar 其他管理 API / Server Component 读路径和字段级授权矩阵审计。
4. 阶段 4 完成后按研发/测试数据库范围收尾阶段 5；生产数据库迁移不作为当前阻塞项。

### 2026-12-23：ChinaFestival 领域服务 CI 状态补记

- 最新代码变更仍是 `cdec4e5697996e7e8a66dcb3f846a1f4059c6a61`；专项清单更新提交 `0366ae82912a62dc8417f8b387f550ae3224318c`；此前台账提交 `7029d8318f62fa5d4da303409e1910b8a840833f`。
- Push run `51289717488` 当前 in_progress；Migration validation job in_progress。
- PR run `51289873377` 当前 in_progress；Migration validation job in_progress，初始化 PostgreSQL 容器正在执行。
- Push run `51289859593`（台账 HEAD）已创建，核对时 pending。
- 本轮仍未取得 Typecheck、PostgreSQL 集成测试、Next.js Build、OCI Build 最终结果；不提前宣布通过。
- 只读审查确认年度安排与法定规则导入/启停/删除 API 已调用领域服务；ChinaFestival 管理页读取限定 CN；Seed 脚本使用固定 CN upsert，属于独立受控初始化路径，不是 HTTP 用户写入入口。后续还需检查 Seed 数据库目标保护与完整执行约束。
- 下一步继续检查本批 CI 最终结果；失败先修复。CI 通过后继续 API 对象范围与页面读路径审计。

## 7. 每轮追加模板

后续每一轮在本节顶部追加新条目，旧记录保留，不覆盖历史证据：

```markdown
### YYYY-MM-DD：简短会话主题

**用户目标 / 新确认决策**
- ...

**开始时基线**
- Branch / HEAD：
- PR 状态：
- 上轮未完成事项：

**本轮实际工作**
- ...

**文件与提交**
- 文件：
- Commit SHA：

**CI / 验收**
- Push run：
- PR run：
- Jobs / skipped jobs：
- 生产环境是否执行：

**本轮状态变化**
- 完成：
- 仍未完成：

**下一步**
1. ...
```

> 任何未来会话若发现本台账与代码、PR 或 CI 事实不一致，必须先以 GitHub 当前事实核对，再在本文件追加“基线纠正”记录；不得静默改写历史会话证据。


## 6.5 阶段 4 管理历史读取与 Seed 入口补强（2026-12-23）

**开始时基线**
- Branch：`feat/opaque-rfc9807-prototype`
- HEAD：`dbbf9a43a5805d157650af3d51e794d46bcc9648`
- PR #72：Open / Draft / 未合并；目标分支 `feat/auth-key-infrastructure`。
- 最新 HEAD 的 Push run `51289996945` 与 PR run `51290006151` 均 completed / success。
- 两组 CI 的 Migration validation、静态数据库策略、PostgreSQL FK/Trigger catalog、Node.js 24 Typecheck、隔离 PostgreSQL tests、Next.js production build、OCI image build 全部成功；OCI Release 均 skipped。

**分支保护规则复核**
- 仓库当前可见一个 active Ruleset `feat/auth-key-infrastructure`，include 为 `refs/heads/feat/auth-key-infrastructure`。
- PR #72 base 正是该分支，因此 Ruleset 的作用目标正确。
- 规则要求两个 CI status checks，PR review thread resolution，禁止删除与非快进更新。
- 当前 PR head 分支显示未保护是预期现象；目标分支保护规则生效范围与 PR base 匹配。

**本轮发现与修复**
- 27 个 Route Handler 已完成第一轮静态入口定位；继续逐项核对 Calendar API、Account API、管理页、认证入口与 Seed。
- 发现管理员假期历史页对 JSONB 使用双重 TypeScript 类型断言，没有在读取时验证历史 schema。新增 `lib/holiday-history.ts`，对规则历史和年度安排历史重新执行完整 Zod schema 验证；页面改用 mapper，不再直接断言 JSONB。
- 新增 unit tests，覆盖有效历史映射与畸形规则/年度数据拒绝。
- 发现 Seed 数据库保护只在 package scripts 前置执行，直接运行 TS 脚本可以绕过。为 `seed-admin.ts` 增加进程内 `seed` 目标检查；为 `seed-china-festivals.ts` 增加进程内 `seed-reference` 目标检查。
- 核对 Seed 语义：seed-admin 会重置配置邮箱的密码并提升 ADMIN，同时将该用户现有节日设为 PUBLIC；这是高权限初始化副作用，已在专项清单明确记录，继续受数据库目标保护。

**读取/授权矩阵初步结果**
- `GET /api/festivals`：USER 只读本人 PERSONAL + PUBLIC；ADMIN 只读 PUBLIC，且分页。
- `POST /api/festivals`：经 createCustomFestival，事务内锁 User 并依据当前 DB role 决定 scope。
- `PATCH/DELETE /api/festivals/[id]`：经领域服务，USER 仅本人 PERSONAL；ADMIN 仅 PUBLIC；目标行锁定。
- `PATCH /api/settings`：经 upsertCalendarSettings，按当前 User ID 写入。
- ChinaFestival、法定规则和年度安排：管理接口角色检查、CN 范围和写入领域服务已核实；历史 JSONB 读时校验已补齐。
- Account avatar/profile 使用当前 Session Subject ID 限定本人字段；password 更新在事务内锁 User、CAS 密码 hash、递增 credentialVersion 并撤销旧 Session。
- Seed 入口保护已补齐；OPAQUE fixture 已有独立测试库限制。

**文件与提交**
- 待本轮 GitHub tree commit 完成后回填 commit SHA。

**CI / 验收**
- 当前新增代码尚未运行对应 CI；提交后检查 Push 与 PR 两组 workflow。
- 不执行本地测试或生产数据库操作；以 GitHub Actions 隔离 PostgreSQL 验收。
- OCI Release 不在本轮发布。

**仍未完成**
- 认证 raw SQL 查询条件和所有 security 领域服务需逐项审查。
- Account multipart 上传的请求体边界需单独检查。
- 继续检查 Server Component/组件读路径、Seed/脚本/后台任务以及测试 setup/teardown。
- 阶段 4 对象/字段授权矩阵仍未达到关闭条件；阶段 5 研发/测试 Migration 回归也未关闭。

**下一步**
1. 检查本轮提交 Push / PR CI 的所有 jobs 与 steps。
2. 继续审计认证 raw SQL 与 security 服务的 owner/status/version/expiry 条件。
3. 检查 Account multipart、Server Component 和脚本/后台任务边界。
4. 更新全量 27 Route 对象/字段授权矩阵；阶段 4 完成后再收尾阶段 5。


## 6.6 法定规则运行时 schema 版本与 DB 脚本保护（2026-12-23）

**前一批 CI 验收**
- 代码提交 `56d518210ef989915c2ac3106c52af252d6df85f)。
- Push run `51292064500`：completed / success。
- PR run `51292072982`：completed / success。
- 两组均通过独立 Migration validation、数据库静态策略、PostgreSQL FK/Trigger catalog、Node.js 24 Typecheck、隔离 PostgreSQL tests、Next.js production build 和 OCI image build；OCI Release skipped。

**进一步审计发现**
- 管理员历史页面已校验完整法定规则 JSONB，但日历实际读取 `getHolidayDataForYear()` 只校验 rules 数组，没有校验 schemaVersion 和 legalBasis。
- `StatutoryRuleSet.effectiveFrom` 与 JSONB `legalBasis.effectiveFrom` 是两个来源；若两者不一致，日历可能按错误生效日期使用规则。
- `register-auth-key-metadata.ts` 是数据库写入脚本，直接运行 TS 文件可绕过 package script 的 deploy 数据库目标检查。
- `audit-auth-key-registry.ts` 只读，但直接运行也缺少统一 DB environment 验证。
- `seed-opaque-test-account.ts` 已有严格测试库 URL/名称/loopback 检查，但直接运行未要求 `DATABASE_ENVIRONMENT=test`。

**本轮修复**
- 新增共享 `parseStatutoryRuleSetDocument()`：验证完整 statutory rules document schema，并要求数据库 effectiveFrom 与 legalBasis effectiveFrom 一致。
- 日历运行时与管理员历史页复用该解析函数；不再仅校验 rules 数组。
- 新增测试覆盖未知 schemaVersion 与标量/JSONB effectiveFrom 不一致。
- auth key metadata registration 与 audit 脚本现在加载 dotenv 并在数据库访问前验证目标环境。
- OPAQUE 测试账号脚本增加通用 test 环境校验，同时保留原有精确 URL、数据库名、loopback 和密钥文件保护。

**本轮提交与验收**
- 当前代码将作为下一提交进入 Git；提交后核对 Push / PR CI。
- 前一批 CI 通过只覆盖提交 `56d5182`，不覆盖本节新增改动。

**下一步**
1. 核对本轮新增提交的 Push / PR CI；失败优先修复。
2. 继续审计 Account multipart 上传大小边界与 Calendar API 请求体上限。
3. 继续审计认证 raw SQL 和 security 领域服务的 owner/status/version/expiry 条件。
4. 完成 27 个 Route 的字段级授权矩阵，再收尾阶段 4 与阶段 5 研发/测试验收。


## 6.8 API 请求体边界修复与 CI 验收（2026-12-23）

**前序 CI**
- HEAD `f9b5eb750a0315d62a8ce61e641e64d3a42fecaf` Push run `51292879886` 与 PR run `51292888006` 均 completed / success；Migration、数据库策略、FK/Trigger、Node 24 Typecheck、隔离 PostgreSQL tests、Next build、OCI image build 均通过；OCI Release skipped。

**发现**
- 头像接口先执行 `request.formData()`，再检查 2 MiB 文件大小，整个 multipart body 没有上限。
- 年度安排与法定规则导入先执行 `request.json()`，后续 YAML 字段 250 KB Zod 上限不能约束 JSON parser 的内存消耗。
- Calendar settings、CustomFestival、ChinaFestival 写入接口也存在直接 JSON parser 入口。

**提交**
- `9d3b1b49954be1a7f46a8ed97c64a09df923b844`：新增流式 multipart reader，头像上传在解析前限制整个请求体，并增加测试。
- `5d9f8fe084ab920043bfa88bb127b383854851fa`：年度/法定规则导入、Calendar settings、CustomFestival、ChinaFestival 写入接口统一使用流式 JSON body reader。

**请求体策略**
- Avatar：整个 multipart 请求不超过 2 MiB + 64 KiB；File 仍不超过 2 MiB。
- YAML import：JSON body 不超过 1 MiB；yamlText schema 仍不超过 250 KB。
- 其他本轮 JSON 写入：16 KiB 默认上限。
- 以上代码尚未获得 CI 验收；检查最新 HEAD 对应 Push / PR runs，不得用前序 run 代替。

**下一步**
1. 检查最新提交 CI 所有 jobs/steps；失败优先修复。
2. 继续完整盘点所有 API Route 的 request.json/formData 入口，避免遗漏。
3. 复核部署入口 body size / timeout。
4. 继续认证 raw SQL 与 security 服务的 owner/status/version/expiry 审计。


## 6.9 API 请求体边界修复 CI 验收与后续审计基线（2026-12-23）

**开始时核验**
- 本轮已核验提交 `4bc75112e0e50b124e8cd35e7e6668e0051fee76` 对应 Push run `51294448414` 与 PR run `51294460208` 均 completed / success。
- 两组均通过 Independent PostgreSQL migration validation、静态数据库策略、PostgreSQL 无物理 FK / 用户 Trigger 检查、Node.js 24 Typecheck、隔离 PostgreSQL tests、Next.js production build 和 OCI image build。
- 两组 Versioned OCI image publish 均 skipped；这不是 OCI Release 成功或镜像已发布的证据。
- PR #72 已再次核验为 Open / Draft / 未合并，head `feat/opaque-rfc9807-prototype`，base `feat/auth-key-infrastructure`。

**请求体边界验收结论**
- Avatar multipart 总请求体上限：2 MiB + 64 KiB；文件本身上限 2 MiB。
- 年度安排与法定规则 YAML 导入 JSON body 上限：1 MiB；其中 yamlText 仍由 schema 限制为 250 KB。
- 本轮纳入的 Calendar settings、CustomFestival、ChinaFestival JSON 写入接口上限：16 KiB。
- 上述限制代码已随提交 `4bc75112e0e50b124e8cd35e7e6668e0051fee76` 获得两组 CI 通过；不得把该结论扩大为所有 API Route 已完成请求体审计。

**阶段进度纠正**
- 阶段 4 仍在进行：全量 API 请求体入口、对象/字段级授权、页面读路径、认证 raw SQL 和 security 领域服务状态条件尚未全部审计。
- 阶段 5 的 Prisma relation 解耦子步骤已完成，但研发/测试验收仍未关闭。
- 当前研发/测试阶段不执行、不等待生产数据库迁移；生产迁移归入阶段 10。
- 本轮未运行本地测试、未执行生产数据库操作，也未触发 OCI Release。

**下一步**
1. 全量盘点剩余 Route Handler 的 `request.json()` / `request.formData()`，重点覆盖 Account、Auth、Admin API；区分已接入有界 reader 与仍未验证入口。
2. 检查部署/反向代理的 body size、header size、请求读取超时和 multipart 解析边界；应用层限制不能替代入口层限制。
3. 继续复核认证 raw SQL 与 security 领域服务的 owner、status、credentialVersion、expiry、revocation 条件。
4. 完成 Server Component、页面读路径、Seed/脚本/后台任务以及测试 fixture setup/teardown 审计。
5. 每批修复与文档一起提交，检查对应 HEAD 的 Push / PR CI；PR #72 保持 Open / Draft / 未合并。

## 6.10 27 个 API Route 请求体入口全量盘点与最后两处修复（2026-12-23）

**CI 基线**
- 进度台账提交 c77d0a130020ffb4b55b4b2b0e98d8365d037467 的 Push run 51298551749 与 PR run 51298566517 均 completed / success。
- 两组均通过 Independent PostgreSQL migration validation、数据库静态策略、FK/Trigger 检查、Node.js 24 Typecheck、隔离 PostgreSQL tests、Next.js production build、OCI image build；Versioned OCI image publish skipped。

**全量盘点**
- 从当前分支文件树枚举到 27 个 app/api/**/route.ts 文件，逐一读取并检查请求体解析入口。
- Account、Auth、OPAQUE、Recovery、Festival、Settings、ChinaFestival、两个 YAML import 路由以及 Avatar multipart 已使用共享有界 reader。
- 新发现仅剩两处直接 request.json()：PATCH /api/admin/annual-schedules/[id] 与 PATCH /api/admin/holiday-rules/[id]。

**修复**
- 两处改用默认 16 KiB 的 readLimitedJson()。
- 超限请求返回 413；非法 JSON/UTF-8 返回 400；保留原有 isActive 单字段校验、ADMIN gate 和事务领域服务。
- 本轮同时更新专项清单，记录全量扫描方法与未覆盖的部署入口边界。

**本轮提交与验收**
- 两个 Route 与两份进度/专项文档合并为一个提交。
- 提交后检查该 HEAD 的 Push / PR CI；在完成前不标记代码验收通过。

**下一步**
1. 核查新提交 Push / PR CI 的所有 jobs/steps。
2. 审计部署平台/反向代理 body size、header size、读取超时与请求缓冲设置。
3. 复核认证 raw SQL 与 security 领域服务 owner/status/credentialVersion/expiry/revocation 条件。
4. 完成 27 Route 对象/字段授权矩阵、页面读路径、Seed/后台任务与测试 fixture setup/teardown 审计。

## 6.11 API 请求体入口、认证 SQL 与测试 fixture 审计进展（2026-12-23）

**提交 77ba2f1 的 CI 验收**
- Push run 51300153130：completed / success。
- PR run 51300162357：completed / success。
- 两组均通过 Migration validation、数据库静态策略、FK/Trigger catalog、Node.js 24 Typecheck、隔离 PostgreSQL 单元/集成测试、Next.js Production Build 与 OCI Image Build；Versioned OCI image publish skipped。

**27 个 Route Handler 请求体审计**
- 枚举并逐一读取 27 个 app/api/**/route.ts 文件；发现此前遗漏的两个管理员版本 PATCH 直接 request.json()。
- PATCH /api/admin/annual-schedules/[id] 与 PATCH /api/admin/holiday-rules/[id] 已改为 readLimitedJson() 默认 16 KiB；超限 413、无效 JSON/UTF-8 400。
- 应用层 Route Handler 请求体入口已无直接 request.json/formData/text/arrayBuffer/blob 调用；所有实际读取 body 的 Route 使用有界 reader。

**认证 raw SQL / 状态条件第一轮复核**
- 已复核 auth-persistence、OPAQUE login state、registration、recovery email/code/completion、password reset 与 email control 等核心领域服务。
- 本轮检查的生产安全服务均使用 Prisma tagged-template 参数化 SQL，未发现 queryRawUnsafe / executeRawUnsafe。
- 关键路径具备 userId/owner 绑定、credentialVersion 比对、status 条件、数据库时钟 expiry 检查和条件更新/单次消费；账号恢复完成在同一事务递增 credentialVersion 并撤销旧授权状态。
- 测试中的 unsafe SQL 仅用于隔离 PostgreSQL 故障注入（随机测试标识和限定表名），不属于生产服务代码。
- 这是第一轮复核，仍需继续逐函数审计 SQL 锁顺序、所有权逻辑引用、并发异常和失败回滚，不能标记完整认证安全审计已完成。

**测试 fixture setup/teardown 第一轮复核**
- 27 个测试文件分布仍为 24 个 SSO、2 个 Calendar、1 个根级工程工具测试文件。
- PostgreSQL 集成测试使用 AUTH_PERSISTENCE_TEST_DATABASE_URL；数据库不可用时按策略跳过，而不是自动创建或回退数据库。
- deleteUserFixtures() 按逻辑引用顺序删除恢复挑战/Token、Session/Device/Channel、凭据、审计和用户数据；主要 fixture 使用 finally 清理并 disconnect。
- OPAQUE HTTP 集成测试在 finally 中停止子进程、清理临时密钥目录与隔离 distDir；文件密钥测试清理临时目录；PasswordResetEmailControl 测试前后重置全局控制状态。
- 仍需继续逐文件审计失败 setup 中途退出、trigger 清理、并行测试隔离与遗漏的全局 singleton 状态。

**本轮下一步**
1. 固定 Caddy 镜像与入口限制，增加 CI 配置验证。
2. 对认证 SQL 继续做锁顺序/owner/version/expiry 并发审计。
3. 完成 Server Component 页面读路径与 27 Route 对象/字段级授权矩阵。
4. 完成测试 setup 中途失败、trigger teardown、并发 fixture 隔离的剩余审计。
5. 继续阶段 4；阶段 5 研发/测试验收仍未关闭，生产数据库迁移不属于当前研发阻塞。


## 6.12 Caddy CI 验收与 Server Component 读路径第一轮审计（2026-12-23）

**开始时基线**
- Branch：`feat/opaque-rfc9807-prototype`
- HEAD：`390be0c7d1b298ce4942d57f22c9b2ff4c18db94`
- PR #72：Open / Draft；本轮未执行合并或关闭操作。
- 上轮遗留：Caddy 配置验证及完整 CI 尚未结束；Server Component 读路径审计进行中。

**CI 最终验收**
- Push run `51300971027`：completed / success。
- PR run `51300980447`：completed / success。
- 两组均通过 Independent PostgreSQL migration validation、数据库静态策略、PostgreSQL 无物理 FK / 用户 Trigger catalog、Node.js 24 Typecheck、隔离 PostgreSQL tests、Next.js production build、OCI image build。
- `Validate Caddy ingress configuration` step 在 Push / PR 两组均 completed / success。
- 两组 Versioned OCI image publish 均 skipped；仅确认 OCI image build，不代表 Release 已发布。
- PR run 的初始化容器及后续全部步骤已完成，不再处于 in_progress。

**Server Component 页面读取审计**
- `/account`：先调用 `getCurrentUser()`；未认证重定向登录页，已认证才渲染本人 AccountSettings，不读取其他用户对象。
- `/admin/china-festivals`：ADMIN gate 后仅查询 `country=CN`，排序稳定，首屏分页 10 条；JSON dateRule 经版本化解析器验证。
- `/admin/holidays`：ADMIN gate 后只读取 CN statutory rules / annual schedules；JSONB 历史文档通过共享 Zod mapper 验证，不再直接断言 JSONB 类型。
- `/admin/festivals`：ADMIN gate 后只查询 `scope=PUBLIC`，count 与分页查询均限制公共节日；DTO 对管理员标记公开可见。
- `/calendar/[year]`：要求有效 Session；节日查询限定 CN + isActive；法定规则由运行时完整 schema parser 读取；ChinaFestival dateRule 按 schemaVersion 解析；自定义节日经 `listVisibleCustomFestivals` 按 USER/ADMIN 角色与 PERSONAL/PUBLIC scope 过滤。
- `/calendar/[year]/festivals`：仅 USER 进入个人管理页；ADMIN 重定向到公共节日管理页；数据通过共享 bootstrap 读取。
- `getCurrentUser()` 的会话 SQL 在单条 statement snapshot 中读取 Session、User 当前 role/profile 与 UserCredential credentialVersion；验证 revokedAt、数据库时钟 expiry、credentialVersion。管理员角色不是从 Session 中的陈旧快照读取。
- 设备撤销路径在同一 PostgreSQL 事务中将设备标记 REVOKED，并撤销关联 Session、SecureChannel、RecoveryChallenge；因此即使页面身份查询不 JOIN AuthDevice，已完成提交的设备撤销也会通过 AuthSession.revokedAt 阻止后续会话读取。该结论仅针对已检查的设备撤销事务路径。

**发现的读路径副作用（未擅自修改）**
- `getCalendarBootstrap()` 在页面 GET 中调用 `upsertCalendarSettings(userId, {year})`；`/admin/festivals` 也调用同一 upsert 以读取 themeColor。
- 因而页面 GET 不只是读取：首次访问会创建 CalendarSettings，之后可能更新 year 与 updatedAt。该行为看起来可能承担“记录最近打开年份”的产品语义，但目前尚无明确决策证据。
- 本轮保留现有行为，不把它误报为越权，也不擅自改成纯读取。下一步需要确认：访问日历 URL 是否应持久化 last-opened year；若应保留，应将副作用写入意图明确化；若不应保留，应拆分只读读取与显式设置更新。

**当前结论与边界**
- 本轮已检查的 Server Component 未发现已证实的跨用户 PERSONAL 节日读取或跨国家节日读取问题。
- 这是页面读路径第一轮，不代表 27 个 API Route 对象/字段级授权矩阵已全部完成；也不代表 Server Actions、后台任务、Seed、所有安全领域服务和测试隔离审计已关闭。
- 设备撤销的原子级联逻辑已抽查，但认证 SQL 的完整锁顺序、并发竞争和失败回滚仍需逐服务复核。
- 当前为研发/测试阶段；未运行本地测试、未执行生产数据库操作、未部署 Caddy、未发布 OCI Release。

**文件与提交**
- 本轮更新本台账与逻辑引用专项清单；提交 SHA 以 GitHub 返回值为准。

**下一步**
1. 对所有 API Route 建立逐端点对象范围 / 字段白名单 / 角色 gate / owner-version / status-expiry 矩阵。
2. 继续认证事务锁顺序、设备/会话撤销、恢复并发和失败回滚审计。
3. 继续测试 fixture 中途 setup 失败、trigger teardown 与并行隔离审计。
4. 确认 CalendarSettings 的 GET 写入是否代表持久化最近访问年份，再决定是否调整实现。
5. 阶段 4 完成后，在研发/测试数据库范围收尾阶段 5；生产迁移留到阶段 10。


## 6.13 API Route 授权矩阵第一轮与认证并发边界复核（2026-12-23）

**CI 基线**
- 本轮审计开始前 HEAD：`fa496838ed8fb7546b79dece91f7c9dc85031a2d`。
- Push run `51302083550`（#170）：completed / success。
- PR run `51302094988`（#171）：completed / success。
- 两组均通过独立 Migration、静态 DB 策略、FK/Trigger catalog、Node 24 Typecheck、隔离 PostgreSQL tests、Caddy validate、Next build、OCI image build。
- Versioned OCI publish 两组均 skipped。

**API 授权矩阵第一轮**
- Calendar settings：`PATCH /api/settings` 先要求当前 Session，输入严格 Zod 校验，服务层锁定当前 User 后 upsert；对象目标来自认证上下文，不接受客户端 userId。
- CustomFestival：GET 要求 Session；ADMIN 仅列 PUBLIC；USER 通过 ownerId + PERSONAL 与 PUBLIC 范围读取。POST 由服务端角色决定 PERSONAL/PUBLIC；PATCH/DELETE 在事务中先锁 User，再锁目标记录，并按 ADMIN/PUBLIC 或 USER/ownerId/PERSONAL 条件更新/删除。
- ChinaFestival：列表与变更均为 ADMIN；服务层再次锁定并确认 User 当前 role，所有写操作限定 country=CN；更新/删除按 id + country=CN 条件执行。
- AnnualSchedule / StatutoryRule：导入、启停、删除均为 ADMIN；服务层事务内再次锁 ADMIN User；按 CN country 限定对象；版本导入/启用/删除使用 PostgreSQL transaction advisory lock 串行化同一逻辑版本或法定规则集合。
- Account profile / avatar：要求当前 Session；只更新或读取当前认证用户的 nickname/avatarData；头像入口先做有界 multipart 读取，再验证实际图片 magic bytes，GET 为 private no-store。
- Account password：要求当前 Session、IP/user rate limit、当前密码验证；OPAQUE scheme 被传统密码接口拒绝；User 行锁后重新检查 scheme，以 passwordHash compare-and-swap 防止并发密码更新；同事务递增 credentialVersion、删除旧 reset token、撤销全部 Session/Channel/Challenge，之后才签发新 Session。
- OPAQUE recovery code 签发/轮换：要求有效 Session、IP/user 限流，并要求本次新鲜 OPAQUE proof；proof state 与代码集合替换在同一事务消费；用户和 UserCredential 锁顺序明确；INITIAL 不可重复创建，ROTATE 撤销旧集合后创建 10 个新摘要。
- Login / OPAQUE login：legacy 登录只接受 LEGACY_SCRYPT（缺少 credential row 时按历史兼容规则）；OPAQUE scheme 不回退旧密码 hash。Session 持久化时锁 User 并复核 credentialVersion，防止密码/凭据变更竞争。OPAQUE login finish 消费一次性 state，校验 state credentialVersion，并在 Session 创建事务再次验证当前 OPAQUE scheme/version/key id。
- Forgot/reset password：请求端统一响应、IP/email 限流、只保存 token digest、数据库时钟 expiry；reset 消费事务锁 User、一次性删除 token、检查 scheme、更新凭据版本并撤销旧 Session 及关联授权状态。
- OPAQUE 注册/恢复各端点已抽查：原型开关关闭时 404；需要 Session 的注册接口绑定当前用户并限流；邮件恢复/恢复码使用一次性状态、user/credential version 绑定、数据库 expiry 和事务条件更新。仍需逐端点把所有分支与测试一一对照，不将本轮抽查描述为全部关闭。

**认证事务并发/锁顺序复核**
- 传统 Session 创建、OPAQUE Session 创建均锁 User 后读取最新 credential 状态；密码修改、reset token reserve/consume、OPAQUE credential recovery 也以 User 行作为主要串行化点。
- `revokeUserAuthSessions()` 锁 User，再按 Session -> SecureChannel -> RecoveryChallenge 顺序撤销；会话创建路径锁同一 User，避免撤销快照遗漏并发创建的新 Session。
- `completeRecoveryWithChallenge()` 使用 User -> UserCredential -> device -> session -> challenge 顺序；设备撤销路径从 device 开始，再处理 session/channel/challenge。已检查路径在设备行之后的依赖顺序保持一致。
- OPAQUE account recovery completion 会在同一事务锁定用户凭据、恢复 token/code、设备、Session、Channel、Challenge 和待处理 OPAQUE state，再递增 credentialVersion、撤销旧状态并写审计。
- 密码重置 token reservation 通过对 User 的条件 UPDATE 原子抢占 cooldown；同一 User 行锁串行化并发请求，随后才删除旧 token 并创建新 digest。token 消费与密码更新、版本递增、Session 撤销在同一事务。
- 本轮未发现已证实的跨用户对象读取或凭据版本绕过；仍未覆盖所有服务函数和所有并发交错，尤其需补足 lock graph 与失败注入测试映射。

**待进一步验证 / 非阻断观察**
- `revokeAuthDevice()` 的设备行按 `deviceId + userId` 锁定，但关联 Session/Channel/Challenge 更新目前主要按 `deviceId` 过滤，没有在每条 dependent update 上重复限定 owner 字段。deviceId 为全局 UUID 且写路径应维持 owner 一致；建议补充不一致逻辑引用的负向测试，并评估 dependent update 是否加 userId/deviceOwnerId 条件，避免损坏引用导致跨 owner 的过度撤销。当前这是防御性完整性观察，不是已确认的越权读取/授权漏洞。
- `AuthSession.deviceId` 可能为空的历史/登录态是否符合正式设备绑定策略仍需单独确认；本轮不据此认定缺陷。
- `CalendarSettings` GET upsert 副作用仍待产品确认，不作未经授权的语义变更。

**下一步**
1. 将上述矩阵补齐为逐 Route / HTTP method / status / field whitelist / ownership 条件表，并对照对应集成测试。
2. 对设备撤销补充跨 owner 损坏引用的负向测试，评估 owner 条件强化。
3. 完成认证服务 lock graph：列出每个事务的 row/advisory lock 顺序，识别所有可能环路；把 rollback 注入点与测试覆盖对应起来。
4. 继续测试 fixture 中途 setup 失败、trigger teardown 与并行隔离审计。
5. 确认 CalendarSettings GET 是否持久化最近打开年份。
6. 阶段 4 完成后再收尾阶段 5；生产数据库迁移仍属于阶段 10。


## 40. PostgreSQL 故障注入测试 SQL 引用修复与 CI 失败记录（2026-12-23）

### CI 结果（修复前 HEAD `775f74c2af6cc97e05a0a6e59ac020551b7953d0`）

- Push run [51303639958](https://github.com/lza/calendar/actions/runs/51303639958)：Independent PostgreSQL migration validation 成功；主 job 失败。
- PR run [51303650492](https://github.com/lza/calendar/actions/runs/51303650492)：Independent PostgreSQL migration validation 成功；主 job 失败。
- 两个主 job 均通过 Caddy ingress 配置验证、Node.js 24 Typecheck、Migration、静态数据库策略与 PostgreSQL FK/Trigger catalog 检查；在 Unit and PostgreSQL integration tests 阶段失败，因此 Next.js production build 与 OCI Image Build 被跳过，OCI Release 未发布。
- 失败测试为 `tests/opaque-account-recovery-completion.integration.test.ts` 中两个 rollback failure-injection 用例。根因是临时 PL/pgSQL 函数定义错误地使用单个美元符号作为函数体 delimiter（`AS $` / `$`），PostgreSQL 报 SQLSTATE 42601：syntax error at or near "$"。失败发生在安装测试触发器阶段，不是 recovery completion 业务事务断言失败。

### 修复提交

- 提交 `5d5eaeebc33cfc9a37b0d08cee1e029affb67ebe`：将 PL/pgSQL 函数体 delimiter 修正为成对的 `$$ ... $$`。
- 保留此前补齐的 setup/teardown 防泄漏逻辑：触发器创建失败时尝试删除已创建函数；删除 Trigger 失败仍尝试 DROP FUNCTION；fixture cleanup 失败仍关闭 Prisma client。
- 本次仅修改测试代码，不修改生产服务、Schema 或 Migration。
- 修复提交已推送到 `feat/opaque-rfc9807-prototype`；对应 Push / PR CI 待完成，必须以该提交的最新 run 结果为准。

### 当前状态与下一步

- 等待 Push 与 PR CI 全部 required jobs 完成；重点确认两个故障注入 rollback 用例、完整 PostgreSQL 集成测试、Next.js production build 和 OCI Image Build。
- 若 CI 再失败，先读取日志并修复；不得把 migration/catalog 成功等同于整体 CI 通过。
- PR #72 继续 Open / Draft / 未合并；生产数据库与生产部署均未触碰。


## 41. Recovery fixture 修复 CI 验收通过与跨用户设备引用审计（2026-12-23）

### CI 最终结果（HEAD `15de063b604772d9e21a7aa18c3f406e1ec00d26`）

- Push run [51304590100](https://github.com/lza/calendar/actions/runs/51304590100)：Independent PostgreSQL migration validation 成功；主 job 成功；Publish versioned OCI image 跳过。
- PR run [51304601816](https://github.com/lza/calendar/actions/runs/51304601816)：Independent PostgreSQL migration validation 成功；主 job 成功；Publish versioned OCI image 跳过。
- 两轮均通过 Caddy ingress validation、Node.js 24 Typecheck、隔离 PostgreSQL Migration、静态数据库策略、FK/Trigger catalog、Unit and PostgreSQL integration tests、Next.js production build、OCI Image Build。
- CI job log 明确设置 `AUTH_PERSISTENCE_TEST_DATABASE_URL` 指向隔离的 `calendar_auth_test`；auth-persistence 并发/过期/撤销测试实际执行并通过，不是仅因环境变量缺失而 skip。
- 两项 OPAQUE recovery completion rollback failure-injection 测试随完整集成套件通过。测试函数 delimiter 修复提交为 `5d5eaeebc33cfc9a37b0d08cee1e029affb67ebe`；本状态记录提交为 `15de063b604772d9e21a7aa18c3f406e1ec00d26`。
- OCI Image Build 成功不等于版本镜像已发布；本轮 Publish versioned OCI image job 为 skipped。

### 认证事务与撤销审计进展

- `completeRecoveryWithChallenge`：User → UserCredential → AuthDevice → AuthSession → RecoveryChallenge；设备/会话 owner、deviceId、credentialVersion、status、nonce、purpose 与数据库时钟 expiry 均参与校验；消费与完成回调同一事务。
- `revokeAuthDevice`：锁定 (userId, deviceId) 设备行，再以 deviceId 作为全局清理键撤销关联 Session → SecureChannel → RecoveryChallenge，并写 DEVICE_REVOKED 审计事件。
- `revokeUserAuthSessions`：先锁 User，再按 ID 顺序锁定并快照该用户 Session，之后按 sessionId 清理 Channel / Challenge；与所有 Session 创建路径共用 User 行锁。
- `revokeAuthSession`：锁 Session，再清理其 Channel / Challenge；与 recovery completion 的 Session 行锁串行化。
- `getCurrentUser` 在单条 SQL statement snapshot 中读取当前 User role/profile 与 credentialVersion，并校验 session revokedAt、expiry、credentialVersion；角色不是 Session 创建时的旧快照。
- auth-persistence 集成测试已实际执行覆盖 challenge 并发单次消费、锁等待期间过期、单 Session logout 隔离、设备撤销与 recovery 竞争、stale credentialVersion、错配 Session/device 拒绝、Session 创建与全用户撤销竞争、密码重置 cooldown 竞争和失败回滚。

### 跨用户设备引用语义（需继续验证）

- 当前 `revokeAuthDevice` 的 dependent updates 仅按全局唯一 `deviceId` 过滤，而不是增加 `userId` 条件。这有利于 fail-closed 清除不完整/错属历史引用，但如果其他用户记录错误地引用该 deviceId，会产生跨用户会话/通道撤销的可用性影响。
- `completeRecoveryWithChallenge` 则要求设备记录同时匹配 `id + userId`，Session 匹配 `id + userId + deviceId + deviceOwnerId`，因此错属引用不能通过 recovery completion。
- 测试中的 ownerless legacy session 场景已通过，但仍需把测试注释、最终数据库 CHECK 约束和 Migration 历史对齐核验；不得仅凭旧 Migration 片段推断当前最终约束，也不得未经验证改成 userId 过滤。
- 下一步补充跨用户错属引用负向测试和约束目录断言，明确是否仅允许 ownerless 历史 Session，是否允许 Channel / Challenge 出现对应不一致，以及撤销时 fail-closed 清理的边界。

### 当前阶段与下一步

- 阶段 4（逻辑引用与应用层完整性）继续进行；本轮 CI 通过不代表阶段 4 完成。
- 下一批：核对最终 DB CHECK/UNIQUE 约束；补充跨用户错属 deviceId 的 Session/Channel/Challenge 负向测试；继续审查 User/session/device/logout/credential mutation 的锁图与 rollback coverage。
- PR #72 保持 Open / Draft / 未合并；无生产 DB 操作、无部署、无历史 Migration 修改。


## 42. PostgreSQL CHECK 三值逻辑与跨用户设备引用负向测试（2026-12-23）

### 最终约束语义已解释

- 早期 Migration `20261215100000_auth_composite_ownership_constraints` 定义 `AuthSession_deviceOwner_matches_user_check`：
  `(deviceId IS NULL AND deviceOwnerId IS NULL) OR (deviceId IS NOT NULL AND deviceOwnerId = userId)`。
- PostgreSQL CHECK 只拒绝表达式结果为 FALSE；表达式结果为 UNKNOWN/NULL 时也会通过。因此 `deviceId` 有值且 `deviceOwnerId IS NULL` 的行可以通过该 CHECK；明确非空且与 Session.userId 不一致的 owner 值会被拒绝。这解释了既有 ownerless fixture 与 Migration 定义表面上的差异，无需假设后续 Migration 删除了该 CHECK。
- 该 CHECK 只比较 AuthSession 内部的 `deviceOwnerId` 与 `userId`，不能验证 `deviceId` 实际指向的 AuthDevice 是否属于该用户。移除物理 FK 后，跨用户设备 ID 错误引用必须由应用层拒绝。

### 新增负向集成测试

- 提交 `38a705619f60c198a6148041209a76d07928685e` 新增 `device revocation clears cross-owner dangling references without granting recovery`。
- 测试在隔离 PostgreSQL 中创建第二个用户，并构造 `AuthSession.userId=deviceOwnerId=User B`、但 `deviceId` 指向 User A 设备的逻辑错属引用，同时创建对应 SecureChannel / RecoveryChallenge。
- 测试读取 `pg_constraint` 中最终 CHECK 定义并确认约束已验证；验证 User B 无法借该引用完成设备恢复（设备所有权查询失败，完成回调不执行，挑战仍为 PENDING）。
- 随后由 User A 合法撤销自己的设备，验证按全局唯一 deviceId 的 fail-closed 清理同时撤销错属 Session / Channel / Challenge，且撤销计数准确。第二用户 fixture 在 finally 中显式清理。
- 这证明当前策略不会把错属引用转化为恢复授权，但会将错误引用对应的其他用户状态一并撤销，属于防止失效设备授权残留的 fail-closed 可用性代价；不应将其描述为跨用户授权成功。

### CI 与后续

- 新测试提交已推送；对应 Push / PR CI 尚待完成，重点核对 PostgreSQL CHECK 目录断言、新负向测试、完整集成测试、typecheck、production build 和 OCI Image Build。
- 当前未修改生产服务、Prisma Schema 或历史 Migration；无生产数据库操作、无部署。
- 阶段 4 继续进行：后续仍需审计设备/会话/通道/挑战创建入口的 owner 校验，补齐 API 对象级与字段级授权矩阵，以及并发锁图和回滚覆盖。
- PR #72 继续 Open / Draft / Unmerged。


## 43. Session / Device / SecureChannel 创建入口审计（2026-12-23）

### 审计范围与基线

- 审计基线：`fc015e1f66a91bdf3f5e1d719d4bc5277b58b228`。
- 检查了认证 API、Session 服务、OPAQUE login / registration / recovery 服务、认证持久化服务，以及 Prisma AuthSession / AuthDevice / SecureChannel / RecoveryChallenge 模型。
- 本轮 CI：Push run [51307519999](https://github.com/lza/calendar/actions/runs/51307519999) #192 与 PR run [51307527332](https://github.com/lza/calendar/actions/runs/51307527332) #193 均 completed / success。Migration、静态 DB policy、FK/Trigger catalog、Node 24 Typecheck、隔离 PostgreSQL tests、Next production build、OCI Image Build 全部通过；versioned OCI publish skipped。

### 已确认的 Session 创建边界

- 当前生产 Session 创建入口为 `createAuthSession()` 与 `createOpaqueAuthSession()`，分别由传统登录和 OPAQUE login finish 调用。
- 底层 `persistAuthSession()` / `persistOpaqueAuthSession()` 均在同一事务中先锁定 User，再读取最新 UserCredential 状态并检查 credentialVersion；OPAQUE 路径还校验 authScheme、opaqueKeyId 与 opaqueRecord。两条路径均使用 PostgreSQL 时钟检查 expiresAt。
- 两条 Session 创建路径目前都不写 `deviceId` / `deviceOwnerId`，因此创建的是 device-less Session；Schema 中这两个字段可空，当前逻辑与 nullable 设计一致。不得将其描述为已完成设备绑定登录。
- 登录入口不接受客户端传入 userId；userId 来自邮箱查询得到的 User 记录。Session 持久化服务仍重新锁定并校验该 User，防止认证快照与凭据变更竞争。

### Device / SecureChannel / RecoveryChallenge 的实现缺口

- 本轮审计的生产 TypeScript 认证代码中，未发现 `AuthDevice.create/createMany/upsert`、`SecureChannel.create/createMany/upsert` 或 `RecoveryChallenge.create/createMany/upsert` 的生产创建入口。
- `revokeAuthDevice()` 已实现设备撤销及其关联 Session / Channel / Challenge 的 fail-closed 清理；`completeRecoveryWithChallenge()` 已实现挑战消费与设备、Session 所有权及 credentialVersion 校验。但这两个服务并不构成设备注册、SecureChannel 建立或 RecoveryChallenge 签发流程。
- 当前 `RecoveryChallenge` 相关生产路径能验证并消费已存在挑战；本轮未找到对应的设备恢复挑战创建路径。因此现有跨 owner 负向测试验证的是服务对损坏引用的拒绝/清理语义，不代表端到端设备恢复功能已经可用。
- 这属于当前产品实现范围/功能闭环缺口，而不是本轮发现的越权漏洞。后续若进入设备级页面刷新恢复和 SecureChannel 实际加密 API 阶段，必须先定义设备注册/绑定、设备密钥证明、Channel 建立/轮换、RecoveryChallenge 签发与消费的完整状态机，再开放对应写入口；不得先增加仅凭客户端 deviceId 写入的接口。

### 阶段判断与下一步

- 阶段 4 的 Session 逻辑引用与凭据版本校验已有实现和 CI 覆盖；设备/Channel/挑战端到端 provisioning 尚未形成闭环，不能据撤销/消费服务已存在而标记完成。
- 下一步继续核对全部认证 HTTP Route 的方法级授权、请求字段白名单、速率限制和测试映射；补齐 User / Session / credential mutation 的锁图与 rollback coverage。
- 将 Device provisioning、SecureChannel 建立/轮换和设备恢复挑战签发作为明确的后续实现任务，待产品状态机与密钥证明边界设计完成后再实施。
- CalendarSettings GET upsert 副作用仍待产品语义确认；不作未经授权的实现变更。
- 阶段 4/5 继续在研发/测试数据库内推进；不执行生产迁移或部署。PR #72 保持 Open / Draft / 未合并。


## 44. 认证 API 字段白名单、限流与事务状态机第二轮审计（2026-12-23）

### CI 基线

- 前一轮审计提交 `48473339e0be50518d9f227fc7c64d5801ef6437` 对应 Push run [51308532914](https://github.com/lza/calendar/actions/runs/51308532914) #194、PR run [51308541584](https://github.com/lza/calendar/actions/runs/51308541584)，均 completed / success。
- 两轮均通过独立 PostgreSQL Migration、Caddy ingress validation、Node.js 24 Typecheck、静态 DB policy、FK/Trigger catalog、Unit/PostgreSQL integration tests、Next.js production build、OCI Image Build；versioned OCI publish skipped。

### 已审计认证 API 的请求与身份边界

- Legacy register/login、forgot/reset password、profile PATCH、password PATCH，以及 OPAQUE login、registration、recovery email、recovery code、recovery registration 路由均使用有界 JSON reader；avatar POST 使用有界 multipart reader。已检查的 JSON schema 对客户端输入采用 `.strict()`，未知字段会被拒绝；角色、owner userId、credentialVersion、authScheme 等授权字段不由客户端指定。
- Profile / avatar / password 写入均从 `getCurrentUser()` 获取目标 userId，不接受请求体中的 userId；profile 仅更新 nickname，avatar 仅更新当前用户的 avatarData / MIME metadata。
- 传统注册在数据库事务中创建 User 与 CalendarSettings；唯一邮箱竞争通过唯一约束冲突处理，统一对外响应，不自动创建 Session。
- Legacy login 只对 LEGACY_SCRYPT 或历史无 credential row 账号验证旧 hash；OPAQUE 账号不回退旧 hash。Session 创建服务锁 User 并重新校验 credentialVersion。
- Forgot password 对未知、Legacy、OPAQUE 邮箱使用统一公开响应；仅为可用 Legacy 账号创建 token digest。Reset password 先做有限期 token 查找，再在服务事务中锁 User、消费 token、检查 authScheme、递增 credentialVersion 并撤销旧 Session / Channel / Challenge。
- OPAQUE login start 对未知/非 OPAQUE 账号使用 dummy record，响应结构一致；真实账号的 serverLoginState 加密后按 userId、credentialVersion、keyId 持久化。Finish 消费一次性 state，协议失败不恢复已消费 state，并在 Session 持久化时再次检查当前凭据。
- OPAQUE recovery email link 只完成邮箱因素，不签发 Session；恢复码服务端只持久化摘要，并将恢复交易推进至 FACTOR_VERIFIED；后续 registration challenge 绑定 recoveryId / userId / credentialVersion，最终 completion 在单一事务更新 OPAQUE record、递增版本并撤销旧凭据相关状态。

### 限流与缓存观察

- 已审计的认证敏感端点具有 IP/email/user/recoveryId/challengeId 等相应限流桶；限流键使用 SHA-256 摘要存储。没有可信反向代理头配置时，不信任客户端自报 IP，而采用保守共享桶。
- Account profile PATCH 与 avatar POST/DELETE 已在 `getCurrentUser()` 后、读取请求体或执行写入前调用 `enforceAuthRateLimit()`，分别使用 IP + user 双桶；具体额度见 `docs/security/auth-rate-limiting.md`。本轮补充 PostgreSQL 集成测试验证共享限流入口返回 429、附带 `Retry-After` / `Cache-Control: no-store`，并在拒绝后保持用户字段不变。该测试覆盖共享 enforcement 层与数据库写入守卫语义，不替代完整 Next.js Route Handler 端到端测试。
- Logout POST 不单独限流；其操作为当前 cookie 对应 Session 的幂等撤销，不涉及可枚举高成本资源。本轮不把它列为阻断缺口。
- Reset password / recovery confirm 的 bearer token 为高熵随机值、仅保存 digest、数据库时钟过期并一次性消费；入口有 IP 限流。尚未增加 token digest 维度的独立限流桶，后续可结合异常流量观测评估，不以此推断 token 可猜测。

### 事务锁序交叉核对

- Recovery code verify：预查询 recovery owner/version（不持锁）后，事务内 User → UserCredential → OpaqueAccountRecovery → OpaqueRecoveryCode；所有 owner/status/version/expiry 条件在锁后重新验证。
- Recovery registration start：先解析 recovery owner，再 User → UserCredential → OpaqueAccountRecovery → pending registration challenge；同一 recovery 行锁串行化重复 start，并消费旧 pending challenge。
- Recovery email confirm：User → UserCredential → OpaqueAccountRecovery → OpaqueAccountRecoveryToken；token 消费与状态推进同一事务。
- Account recovery completion：User → UserCredential → PasswordResetToken → OpaqueAccountRecovery → recovery token/code → AuthDevice → AuthSession → SecureChannel → RecoveryChallenge → OPAQUE pending states；所有凭据替换、credentialVersion++、旧状态撤销和审计写入同一事务。
- Device revoke：AuthDevice → AuthSession → SecureChannel → RecoveryChallenge；Session revoke：AuthSession → SecureChannel → RecoveryChallenge；User-wide revoke：User → AuthSession → SecureChannel → RecoveryChallenge。已审阅路径未发现明确反向持锁边形成的死锁环，但尚未覆盖全部写服务与数据库触发器/外部调用，不标记完整 lock graph 已关闭。

### 当前判断与下一步

- 本轮未确认请求字段越权、跨用户对象更新、OPAQUE 回退、恢复因素绕过或 token 重放成功路径。
- 明确记录 profile/avatar 写限流缺口；下一批优先补充 IP + user 限流和测试，再完成认证 API 的错误响应/缓存策略及锁序矩阵。
- Device / SecureChannel / RecoveryChallenge 创建闭环仍未实现；不能因其消费/撤销服务已存在而标记设备级安全通道完成。
- CalendarSettings GET upsert 副作用仍待产品语义确认，不作擅自修改。
- 阶段 4 继续；阶段 5 在研发/测试 DB 范围收尾；生产迁移与部署留在阶段 10。PR #72 保持 Open / Draft / Unmerged。


## 45. Profile / Avatar 写限流与 Caddy 可信客户端 IP 传递（2026-12-23）

### 代码与 CI 基线

- 当前分支基线 `5dfdafba5ce9b79b2999c95cfff0e9a554546149` 已包含 `c3cc09f` 的 Profile PATCH IP + user 双桶限流，以及 `5dfdafb` 的 Avatar POST / DELETE IP + user 双桶限流。
- Push run [51309663921](https://github.com/lza/calendar/actions/runs/51309663921) #199 与 PR run [51309668638](https://github.com/lza/calendar/actions/runs/51309668638) #200 均 completed / success；独立 Migration、Caddy validate、Node 24 Typecheck、静态 DB policy、FK/Trigger catalog、Unit/PostgreSQL integration tests、Next production build、OCI Image Build 全部通过；versioned OCI publish skipped。
- `consumeAuthRateLimitBucket()` 使用 PostgreSQL 单条 `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`，并发集成测试 40 个并发消费仅放行 7 个，最终 DB count=40；桶 key 只保存 SHA-256 摘要。
- 客户端 IP 仅在 `AUTH_TRUSTED_CLIENT_IP_HEADER=x-real-ip` 时接受单个合法 `X-Real-IP`；未配置或配置不支持时归入 `unknown`，不信任 `X-Forwarded-For`。`tests/client-ip.test.ts` 已覆盖默认拒绝、显式配置、IPv6、畸形值和逗号列表拒绝。

### 发现并补齐的部署链路

- Profile / Avatar 应用代码已加入 IP + user 限流，但仓库 Caddy 示例和 Ubuntu 部署脚本此前没有覆盖 `X-Real-IP`，部署脚本生成的 `.env` 也未设置 `AUTH_TRUSTED_CLIENT_IP_HEADER`。因此即使限流代码配置正确，随仓库部署的 Caddy 路径仍会将 IP 桶归入共享 `unknown`，不能宣称按实际客户端 IP 隔离。
- `deploy/Caddyfile.example` 与 Ubuntu 脚本生成的有域名 / HTTP-only Caddyfile 现在均通过 `header_up X-Real-IP {remote_host}` 覆盖请求头；Ubuntu 脚本同时将 `AUTH_TRUSTED_CLIENT_IP_HEADER=x-real-ip` 写入应用 `.env`。
- `.env.example` 新增可选配置说明；非随仓库 Caddy 的部署仍默认留空，必须先确认可信代理覆盖行为。
- 如果 Caddy 前方还有云负载均衡或 CDN，`{remote_host}` 是 Caddy 实际 TCP 对端，可能是上游代理而非最终用户；必须先配置并验证可信代理链，不能直接声称取得最终用户 IP。

### 剩余验证边界

- 现有 PostgreSQL 集成测试覆盖限流桶原子并发计数；现有 IP 单元测试覆盖可信头解析。尚未发现 Profile / Avatar Route 层专门测试 429 时数据库字段不发生变化，列为下一批补测项。
- 当前未执行部署；本次修改只更新仓库示例与部署脚本，不改变任何已运行环境。未修改 Schema、Migration 或生产数据库。
- 阶段 4 继续；阶段 5 仍只在研发/测试 DB 范围收尾。PR #72 保持 Open / Draft / Unmerged。


## 46. Account 写限流拒绝路径集成测试（2026-12-24）

- `enforceAuthRateLimit()` 增加可选 PrismaClient 注入参数，生产默认仍使用共享 `prisma`；测试可将请求明确绑定隔离 `AUTH_PERSISTENCE_TEST_DATABASE_URL`，不触碰其他数据库。
- `tests/auth-persistence.integration.test.ts` 新增限流拒绝路径测试：首个请求通过并更新测试用户昵称；同桶第二次请求返回 429，验证 `Retry-After` 与 `Cache-Control: no-store`，并断言拒绝路径不执行后续更新，昵称保持原值。
- 此为共享限流 enforcement + 数据库写入守卫的 PostgreSQL 集成测试，不夸大为 Next.js Route Handler E2E；Profile / Avatar Route 的实际顺序已复核，均在 body parser / Prisma update 前返回限流响应。
- 本轮未修改 schema / migration，不部署、不执行生产数据库操作。阶段 4 继续；PR #72 保持 Open / Draft / Unmerged。


## 47. OPAQUE 与传统认证 Route 限流 / 响应缓存边界第三轮审计（2026-12-24）

### 本轮 CI 与分支基线

- HEAD：`216445287fe87484e1e641ae9c524b4ed4b000ad`。
- Push run [51485390695](https://github.com/lza/calendar/actions/runs/51485390695) #207 与 PR run [51485397232](https://github.com/lza/calendar/actions/runs/51485397232) #208 均 completed / success。
- 两轮均通过独立 PostgreSQL Migration、Caddy ingress validation、Node.js 24 Typecheck、静态 DB policy、FK/Trigger catalog、Unit/PostgreSQL integration tests、Next.js production build 与 OCI Image Build；versioned OCI publish skipped。
- PR #72 当前仍为 Open / Draft / Unmerged。

### 本轮逐路由复核范围

检查 27 个 `app/api/**/route.ts` 入口中的认证相关端点，重点读取：
- OPAQUE login start/finish；
- OPAQUE registration start/finish；
- OPAQUE recovery start、email confirm、recovery-code verify、recovery registration start/finish；
- Legacy login/register、forgot/reset password、logout。

### 已确认的速率限制与请求边界

- OPAQUE login start/finish：IP + normalized email 双桶；分别 20 次 / 15 分钟、8 次 / 15 分钟。
- OPAQUE registration start/finish：IP + authenticated user 双桶；5 次 / 15 分钟。
- OPAQUE recovery start：IP 10 次 / 小时 + normalized email 3 次 / 小时；账户查询和 SMTP 放在 Next.js `after()` 中，公开响应保持一致。
- OPAQUE recovery email confirm：IP 20 次 / 小时；token 为 256-bit 随机值的 hex 表示，数据库只存 digest，并在事务中一次性消费、校验 expiry。
- OPAQUE recovery-code verify：IP 20 次 / 小时 + recoveryId 10 次 / 小时；恢复码仅保存摘要，验证消费受事务与状态约束保护。
- OPAQUE recovery registration start/finish：IP 5 次 / 15 分钟 + recoveryId 或 challengeId 5 次 / 15 分钟；请求体分别 12 KiB / 40 KiB，Base64 canonical validation 后限制解码记录大小。
- Legacy login/register、forgot/reset password：已有 IP + normalized email 双桶；具体额度见 `docs/security/auth-rate-limiting.md`。
- Profile/avatar：IP + user 双桶；上一轮已增加共享限流入口拒绝后不写数据库的 PostgreSQL 集成测试。
- Logout 仍是当前 Cookie 对应 Session 的幂等撤销，不单独限流；不接受客户端目标 userId 或 sessionId。

### 本轮发现的缓存响应一致性缺口（待修复）

- OPAQUE success responses（challenge、registration response、recoveryId、credentialVersion、登录用户资料等）已显式设置 `Cache-Control: no-store`。
- 但部分认证端点的错误响应并未统一显式设置 no-store：例如 OPAQUE recovery email confirm 的无效 token / 503 分支、OPAQUE registration start/finish 的若干 4xx/503 分支、部分 OPAQUE login start 的 body validation / rate-limit 前后分支；传统 forgot/reset/login/register 也存在响应未统一设置该头的路径。
- POST Route Handler 响应通常不会像可缓存 GET 一样被常规缓存，但认证响应包含账户状态、一次性挑战或恢复流程信息，仍应统一采用明确的 no-store 响应策略，避免依赖中间层默认行为。
- 本轮只完成源码审计与差异记录，**尚未修改这些响应头，也没有声称该缺口已关闭**。下一批应新增共享认证 JSON response helper 或等价统一策略，将所有认证 Route Handler 的成功与错误响应统一 no-store，并增加 route-level HTTP assertions 覆盖 400/401/409/422/429/500/503 等代表性分支。

### 尚未发现的风险与边界

- 本轮未发现恢复码/挑战端点缺少 IP 级限流；recoveryId/challengeId 维度也已存在。
- token digest 维度的额外独立限流仍未设置；当前 reset/recovery bearer token 均为高熵随机值、仅存摘要、过期且一次性消费。后续可基于异常流量与共享限流存储容量评估是否增加，不将其误述为 token 可猜测。
- OPAQUE recovery start 的邮件投递由全局邮件 breaker / reservation 控制配合邮箱限流；需继续核对账号级重复恢复发起的冷却语义及旧 token/challenge 替换行为。
- 本轮未修改 Prisma Schema、Migration、认证业务状态机或部署配置；未执行生产数据库操作和部署。

### 当前阶段与下一步

- 当前仍为阶段 4（逻辑引用与应用层完整性），阶段 5 仅在研发/测试范围收尾；生产迁移仍属于阶段 10。
- 下一批优先实现认证 Route 全响应 no-store 统一策略并由 CI HTTP 测试验证；随后审计 OPAQUE recovery start 的用户级冷却 / 重复请求并发语义，再继续锁图与回滚覆盖。
- PR #72 保持 Open / Draft / Unmerged。


## 48. 统一认证 API 响应 no-store 策略（2026-12-24）

- 在 `next.config.ts` 增加全局响应头规则：`/api/auth/:path*` 一律返回 `Cache-Control: no-store`。此规则位于 Next.js 框架响应边界，覆盖认证 Route Handler 的所有成功、早期返回和错误分支，避免逐个分支维护导致遗漏。
- 覆盖仓库全部 14 个 `app/api/auth/**/route.ts` 端点：传统登录/注册/密码重置/登出，以及 OPAQUE 登录、注册、账号恢复、恢复码和恢复注册端点。
- 新增 `tests/auth-response-policy.test.ts`，直接断言 Next.js 全局配置包含精确的认证路径规则和值；加入 `test:unit`。
- 更新 `docs/security/auth-rate-limiting.md` 记录全局策略与新增认证 Route 的约束。既有显式 no-store 响应保持不变。
- 不改业务状态机、数据库 Schema、Migration、认证限流额度或部署配置；不执行生产 DB 操作。
- 当前阶段仍为阶段 4；阶段 5 继续在研发/测试范围收尾；PR #72 保持 Open / Draft / Unmerged。CI 尚待本提交触发并完成，未通过前不将本批标记为验收完成。


### 第 48 节验收结果补充（2026-12-24）

- 最终代码提交：`a2680d4f3f32ff1dd885fd69d61eb7ed6d5e6eea`。
- Push #216：[51493947701](https://github.com/lza/calendar/actions/runs/51493947701) completed / success。
- PR #217：[51493954413](https://github.com/lza/calendar/actions/runs/51493954413) completed / success。
- 两组工作流均通过：独立 PostgreSQL Migration 验证、Caddy ingress 校验、Node.js 24 Typecheck、静态 DB policy、无物理 FK / user trigger 检查、Unit 与 PostgreSQL 集成测试、Next.js production build、OCI image build；versioned OCI publish skipped。
- PR #72 仍为 Open / Draft / Unmerged。
- 本节验收仅代表当前 CI 隔离测试数据库与代码检查通过，不代表生产数据库迁移或生产部署已执行。


## 49. OPAQUE 邮箱恢复并发发起语义验证（2026-12-24）

- 复核 `app/api/auth/opaque/recovery/start/route.ts`：IP 10 次 / 小时、规范化邮箱 3 次 / 小时；公开响应一致；账号查询和 SMTP 工作通过 Next.js `after()` 延后执行。
- 复核 `startOpaqueAccountRecovery()`：事务按 User -> UserCredential 顺序加锁；撤销旧的 PENDING_EMAIL / EMAIL_VERIFIED / FACTOR_VERIFIED / CREDENTIAL_PREPARED 状态，再创建新的 PENDING_EMAIL 事务及 token digest。用户行锁保证同一用户并发请求串行，旧邮件延迟到达也不能确认已撤销事务。
- 明确区分：当前没有独立用户级时间冷却；发起频率由邮箱限流桶（3 次 / 小时）控制，User 行锁只保证并发状态互斥。
- 新增 PostgreSQL 集成测试：两个并发 start 请求最终只留下一个 PENDING_EMAIL，一个旧事务为 REVOKED；只有活动事务对应的 token 能完成邮箱确认。
- 该测试尚待 Push / PR CI 执行；当前仍为阶段 4，PR #72 保持 Open / Draft / Unmerged。


### 第 49 节 CI 验收结果补充（2026-12-24）

- 最终代码与测试提交：`0de5ca82035e65a8da9bfdff615f9979ef328aae`（并包含后续限流文档与状态文档提交）。
- Push #219：[51494546389](https://github.com/lza/calendar/actions/runs/51494546389) completed / success。
- PR #220：[51494553110](https://github.com/lza/calendar/actions/runs/51494553110) completed / success。
- 两组工作流均通过：独立 PostgreSQL Migration 验证、Caddy ingress 校验、Node.js 24 Typecheck、静态 DB policy、无物理 FK / user trigger 检查、Unit 与 PostgreSQL 集成测试（包括新增并发恢复发起测试）、Next.js production build、OCI image build；versioned OCI publish skipped。
- 最新分支 HEAD：`459ac6595af95ade078131936af01e9e6b68120d`；PR #72 保持 Open / Draft / Unmerged。
- CI 结果只代表当前隔离测试数据库与代码检查通过，不代表生产数据库迁移或生产部署已执行。


## 50. 认证撤销事务的显式依赖行锁顺序（2026-12-24）

### 本轮审计范围与发现

- 复核 `lib/security/auth-persistence.ts` 中 `revokeAuthDevice`、`revokeUserAuthSessions`、`revokeAuthSession`，并与 `completeRecoveryWithChallenge`、`completeOpaqueAccountRecovery`、OPAQUE 邮箱恢复/恢复码消费、密码重置事务的锁顺序交叉核对。
- 已确认的共同依赖顺序为：设备撤销路径 Device -> Session -> SecureChannel -> RecoveryChallenge；用户级撤销路径 User -> Session -> SecureChannel -> RecoveryChallenge；单 Session 登出路径 Session -> SecureChannel -> RecoveryChallenge。凭据恢复路径先锁 User / UserCredential，再按设备、Session、Channel、Challenge 顺序锁定授权状态。
- 发现撤销服务在取得父记录锁后，使用 Prisma `updateMany` 批量修改多个 Session / SecureChannel / RecoveryChallenge。SQL UPDATE 的执行计划不承诺按主键顺序取得行锁；此前注释所称的“确定性顺序”并未由代码显式保证。与另一条批量撤销事务并发时，多个重叠依赖行存在锁顺序不确定性，虽未复现死锁，但属于可收敛的锁图风险。
- 本轮没有发现已证实的反向锁边或可稳定复现的死锁；因此不把该项描述为已发生故障。

### 本轮代码调整

- 在 `revokeAuthDevice` 中，批量更新前先按 `id` 升序显式 `SELECT ... FOR UPDATE` 锁定匹配的 Session、SecureChannel、RecoveryChallenge，再执行状态更新。
- 在 `revokeUserAuthSessions` 中，先按 `id` 升序锁定用户全部 Session；随后通过这些已锁定的 Session ID 选出关联 Channel / Challenge，并分别按 `id` 升序加锁，再执行批量撤销。
- 在 `revokeAuthSession` 中，先锁定目标 Session，再按 `id` 升序锁定其 Channel / Challenge，然后执行撤销。
- 保持现有事务边界、数据库时间戳、幂等返回值、跨用户悬空引用的清理语义与审计事件不变；未新增 FK、trigger、Schema 或 Migration。

### 验收边界与后续

- 现有 PostgreSQL 集成测试覆盖单 Session 撤销、设备撤销（包括跨用户悬空引用清理）、用户级 Session 批量撤销、与并发 Session 创建的串行化，以及密码重置失败回滚；本轮修改仍需由 CI 重新执行。
- 本轮没有新增“死锁必现”测试，也不声称锁顺序风险已由并发压力完全证明消除；后续继续增加多设备、多 Session、多 Channel 并发撤销交错测试，并审计其余认证事务的锁图。
- 当前仍为阶段 4；阶段 5 仅在研发/测试范围收尾。生产数据迁移不是当前阻塞条件；未部署、未执行生产数据库操作。PR #72 必须保持 Open / Draft / Unmerged。

## 51. OPAQUE 恢复码事务的审计写入失败回滚验收（2026-12-24）

### 本轮审计发现

- 复核恢复码签发、恢复码消费两个事务及其 PostgreSQL 集成测试。现有服务均把业务状态变更与成功审计事件放在同一事务内，但原测试尚未直接注入审计表写入失败，因而缺少对这一原子性边界的回归证明。
- 恢复码签发的事务顺序为 User -> UserCredential -> 新鲜 OPAQUE 一次性证明消费 -> 旧码撤销（ROTATE）-> 新码摘要写入 -> 成功审计事件。
- 恢复码消费的事务顺序为 User -> UserCredential -> OpaqueAccountRecovery -> OpaqueRecoveryCode -> 因子状态推进 -> 成功审计事件。恢复码的明文只在签发响应中返回，数据库只保存摘要。
- 未发现需要改变服务实现的证据；本轮补强失败注入测试，不调整业务状态机。

### 本轮测试新增

- 在恢复码 INITIAL 签发事务中，注入仅针对测试用户和 `OPAQUE_RECOVERY_CODES_CREATED` 事件的 PostgreSQL BEFORE INSERT Trigger 故障；验证事务失败后 10 个恢复码摘要均未写入，成功审计事件也不存在。
- 在恢复码消费事务中，注入仅针对测试用户和 `OPAQUE_RECOVERY_CODE_CONSUMED` 事件的 PostgreSQL BEFORE INSERT Trigger 故障；验证恢复码仍未消费、恢复事务仍为 EMAIL_VERIFIED、factorVerifiedAt 仍为空且没有成功审计事件。
- 故障注入对象使用随机标识，并在 finally 中清理；只作用于隔离测试数据库。生产代码没有新增 Trigger、Migration 或物理 FK。
- 这些测试用于证明审计写入失败会回滚同一事务内的业务修改；它们不等同于数据库宕机、网络分区或进程崩溃的完整故障注入。

### 后续

- 本轮测试需由 CI 运行验收。下一步继续补齐多设备、多 Session、多 Channel 的并发撤销交错测试，并检查密码重置与 OPAQUE 注册/登录事务的审计失败回滚边界。
- 当前仍为第 4 阶段逻辑引用与应用层完整性收尾；第 5 阶段继续限于研发/测试验收。没有生产数据迁移或部署动作；PR #72 保持 Open / Draft / Unmerged。

## 6.50 凭据变更审计事务闭环（2026-12-24）

**本轮发现**
- 对照 `docs/security/3a-rbac-audit-plan.md`，密码重置与账户密码修改成功路径此前没有写入成功审计事件；这与凭据变更审计覆盖及高风险变更与审计同事务提交的要求不符。
- 密码重置由 `consumePasswordResetToken()` 完成；账户密码修改此前将事务逻辑内联在 API Route 中，难以直接进行领域服务级 PostgreSQL 回滚验收。

**本轮修复**
- 密码重置事务在密码 hash 更新、credentialVersion 递增、旧 Session/安全状态撤销、旧 reset token 清理后，写入 `PASSWORD_RESET_COMPLETED / SUCCESS`。
- 新增 `changeLegacyPassword()` 领域服务，将账户密码修改、credentialVersion 更新、旧 reset token 清理、用户会话/通道/挑战撤销和 `PASSWORD_CHANGED / SUCCESS` 审计写入收敛到同一 PostgreSQL 事务。
- API Route 保留原有当前密码验证、OPAQUE 拒绝、CAS 并发保护、旧 Cookie 清理和新 Session 签发行为；服务事务失败时不签发新 Session。
- 审计 metadata 仅包含 credentialVersion；不记录密码、密码 hash、reset token 或认证秘密。
- 新增 `tests/password-credential-audit.integration.test.ts`：覆盖密码修改与密码重置成功审计，以及两条路径的 PostgreSQL 审计 Trigger 故障注入回滚；验证密码 hash、credentialVersion、reset token 和审计行符合事务原子性。测试仅在 `AUTH_PERSISTENCE_TEST_DATABASE_URL` 指向的隔离数据库运行。

**验收边界与下一步**
- 代码与集成测试已提交；CI 尚待本轮最新 HEAD 触发并完成验收。
- 登录/登出、认证失败、敏感读取等其他审计覆盖仍需单独逐项核对；本轮不宣称 3A 审计计划全部完成。
- 仅使用隔离 PostgreSQL CI；不执行生产数据库操作、不部署、不合并 PR #72。

### CI 首轮类型检查失败与修复（2026-12-24）

- Push #235（51498364696）与 PR #236（51498371296）的独立 PostgreSQL Migration、静态数据库策略和无物理 FK/用户 Trigger 检查均通过。
- PR 主验收 job 的 Typecheck 首轮失败，暴露两处严格类型问题：账户密码 hash 类型为 `string | null`；新增集成测试的 `$queryRawUnsafe()` 结果为 `unknown`。
- 修复账户密码修改入口的 null hash 防御（空 hash 仍返回“当前密码不正确”），并为两处时间查询补充明确的 PostgreSQL 行结果类型。该修复需重新运行完整 Push / PR CI。
- 首轮 CI 尚未执行集成测试、Next.js build 或 OCI image build；不得把 Migration job 通过写成整条 CI 通过。

## 6.51 登录成功与主动登出审计闭环（2026-12-24）

### 审计发现
- 对照 3A 审计覆盖要求，密码修改/重置和恢复码事件已有事务审计，但登录成功与主动登出仍未形成一致的事务内审计。
- 传统登录与 OPAQUE 登录最终分别经 `persistAuthSession()` / `persistOpaqueAuthSession()` 写入 Session；主动登出经 `destroyAuthSession()` 调用 `revokeAuthSession()`。不能把 `revokeAuthSession()` 所有调用都标记为登出，因为 `getCurrentUser()` 也会在失效 Session 清理时调用它。

### 本轮修复
- 两种登录 Session 持久化路径均在同一事务中写入 `LOGIN_SUCCESS / SUCCESS`，并关联新建 sessionId；审计失败则 Session 创建回滚。
- `revokeAuthSession()` 增加显式可选的 `LOGOUT` 审计意图；只有用户主动调用 `destroyAuthSession()` 时传入该意图，失效会话清理仍不误记为主动登出。
- 主动登出事件与 Session、SecureChannel、RecoveryChallenge 撤销在同一事务提交；已撤销或不存在的 Session 不重复生成成功登出事件。
- 审计不包含密码、token、Cookie 或 OPAQUE 协议材料。

### 验收与后续
- 已补充隔离 PostgreSQL 成功事件及审计写入失败回滚测试；等待 Node.js 24 CI 验收。
- 登录失败、认证拒绝、敏感数据读取、授权拒绝等事件尚未完成逐项核查；本轮不宣称 3A 审计覆盖完整。
- 不执行生产数据库操作或部署；PR #72 保持 Open / Draft / Unmerged。

### 本轮测试补充
- 新增 `tests/login-logout-audit.integration.test.ts`：验证传统登录 Session 创建与 `LOGIN_SUCCESS` 同事务；显式登出与 `LOGOUT`、Session/依赖状态撤销同事务；重复登出不重复记成功事件。
- 新增 PostgreSQL `AuthAuditEvent` BEFORE INSERT 故障注入，分别验证 `LOGIN_SUCCESS` 审计写入失败时 Session 创建回滚，以及 `LOGOUT` 审计写入失败时 Session 撤销回滚且不产生成功登出审计。随机函数/Trigger 在 finally 清理，测试仅针对隔离用户。
- OPAQUE Session 持久化路径同样写入 `LOGIN_SUCCESS`；当前新增集成测试直接覆盖传统 Session 路径，OPAQUE 登录端到端路径仍需在其专用测试中继续验证。
- 测试补强已提交于 `488c480f`；Push / PR CI 尚未全部完成，不能将代码提交视为验收通过。
### 首轮 CI 故障与修复（2026-12-24）

- Push #240 / PR #241 的独立 Migration、数据库策略、无物理 FK/用户 Trigger、Caddy 验证和 Node.js 24 Typecheck 已通过。
- PR PostgreSQL 集成测试中，新增测试的 `CREATE TRIGGER ... EXECUTE FUNCTION` SQL 少了函数标识符的结束双引号，导致两项故障注入测试在安装 Trigger 时失败；登录成功与主动登出正常路径测试均通过。
- 已修正测试 DDL 的函数名引号；这属于测试夹具 SQL 拼接错误，不是生产认证事务失败。修复后需重新完整 CI 验收。
- 本轮失败未进入 Next.js Build / OCI Image Build；不把先前 Migration / Typecheck 通过误报为全 CI 通过。

### 登录失败与认证拒绝审计（2026-12-24，待 CI 验收）

- 传统 SCRYPT 登录对账号不存在、凭据错误和凭据版本竞争拒绝写入 `LOGIN_FAILURE / FAILURE`；OPAQUE finish 对账号不存在、账号无可用 OPAQUE 凭据、无效/已消费挑战及协议完成拒绝写入同一事件类型。
- 未知账号允许 `userId = null`；已知账号记录内部用户 ID。metadata 仅保存认证方式与固定 reasonCode，不保存邮箱、密码、请求体、OPAQUE 消息、挑战 ID、token、Cookie、IP 或原始异常。
- 登录失败审计采用 best-effort：审计存储异常只记录错误类别，不改变通用认证失败响应，避免审计表故障把认证响应变成账号枚举或 500；成功登录仍维持审计与 Session 同事务、fail-closed。
- 新增隔离 PostgreSQL 测试覆盖已知/未知账号失败事件及审计存储失败不外溢。测试 Trigger 仅作用于随机测试用户并在 finally 清理。
- 本轮不审计 OPAQUE login/start：该端点只发起协议挑战，尚未完成身份认证；finish 才是认证完成/拒绝边界。限流、格式校验和服务不可用不一律伪装成凭据失败事件。
- 本轮尚待 CI 验收；不执行生产数据库操作或部署，PR #72 保持 Open / Draft / Unmerged。


### OPAQUE 登录失败事件阶段边界修正（2026-12-24）

- 复核 `completeOpaqueLogin()` 后发现，其异常范围也包含 Session 签发；若 LOGIN_SUCCESS 审计写入失败，原先宽泛 catch 会额外产生一条 LOGIN_FAILURE，混淆“认证证明拒绝”与“认证成功后的 Session 持久化故障”。
- OPAQUE finish route 现在区分 challenge/state、protocol、session 阶段；只有 challenge/state 或协议证明阶段失败才记 `LOGIN_FAILURE`。协议证明已完成后 Session 创建/LOGIN_SUCCESS 审计故障不会被误记为凭据失败。
- 对外仍保持既有通用失败响应，不泄露账号存在性；此阶段修正等待 CI 验收。

- 测试夹具进一步确保未知账号（`userId = null`）审计行通过返回的 event ID 显式清理；避免污染共享隔离 PostgreSQL 测试库。失败写入返回 `null`，Route Handler 忽略返回值，保持 best-effort 语义。


### 登录失败审计 CI 类型检查修复（2026-12-24）

- 最新提交 `39be4f6` 的 Push #255 / PR #256：PostgreSQL migration validation 均成功；Typecheck 失败，错误为 `TS2367`。原因是 TypeScript 控制流分析不会将异步回调内对局部变量的赋值纳入外层 narrowing，误判 `failureStage` 仍为字面量 `challenge`。
- 将阶段标记声明为 `string`，保留运行时阶段分支语义，消除不正确的静态窄化；未改变认证流程或对外响应。修复等待最新 CI 验收。


## 52. OPAQUE 登录成功审计事务回滚验收（2026-12-24）

- 补齐 OPAQUE Session 持久化路径的专用 PostgreSQL 集成覆盖。成功路径现在明确断言 `LOGIN_SUCCESS / SUCCESS` 事件关联到本次创建的 Session，而不是仅检查 Session 本身存在。
- 新增审计写入失败注入测试：对随机测试用户安装临时 PostgreSQL BEFORE INSERT Trigger，仅在该用户写入 `LOGIN_SUCCESS` 时抛出异常；调用 `persistOpaqueAuthSession()` 后断言事务失败、Session 不存在、成功审计事件不存在。
- Trigger / Function 在 finally 中清理；测试仅使用 `AUTH_PERSISTENCE_TEST_DATABASE_URL` 隔离测试数据库，不触及生产数据库。
- 生产代码不变：OPAQUE Session 与成功审计仍在同一事务，审计失败时 Session 创建回滚。本轮是对既有事务语义补充直接回归证明，不代表 OPAQUE 协议全流程或设备绑定已完成。
- 下一步继续审计 Session / Device 撤销事件覆盖与 3A 计划差距；阶段 4/5 继续收尾，阶段 6 SSO 分离尚未开始。PR #72 保持 Open / Draft / Unmerged；不执行生产数据库操作或部署。


## 53. 设备撤销审计失败回滚验收（2026-12-24）

- 新增 `revokeAuthDevice()` 的 PostgreSQL 故障注入集成测试：仅针对随机测试用户的 `DEVICE_REVOKED` 审计事件触发失败。
- 断言审计失败会回滚 AuthDevice 状态、Session 撤销时间、SecureChannel 状态/时间、RecoveryChallenge 状态；同时不留下 `DEVICE_REVOKED` 事件。
- 测试 Trigger / Function 在 finally 中清理，且复用隔离测试数据库 fixture；没有修改生产撤销逻辑。
- 现有设备撤销成功路径已写入 `DEVICE_REVOKED / SUCCESS`，并与撤销操作处于同一事务；本测试补足 fail-closed 事务语义的直接回归证明。
- 后续继续核对 `revokeUserAuthSessions()` 的调用方事务边界和审计语义，区分用户主动登出、管理员强制撤销及凭据变更引起的系统撤销。阶段 4/5 持续收尾，阶段 6 尚未开始；PR #72 保持 Open / Draft / Unmerged。


## 54. 设备撤销成功审计与幂等语义验收（2026-12-24）

- 扩展设备撤销 PostgreSQL 集成测试：成功撤销后核对唯一的 `DEVICE_REVOKED / SUCCESS` 事件及 reason、sessionsRevoked、channelsRevoked、challengesRevoked 元数据与实际撤销结果一致。
- 对同一设备再次撤销，断言返回 `revoked: false`、所有计数为 0，且不会重复写入成功审计事件。
- 复核 `revokeUserAuthSessions()` 的调用边界：它是事务内状态撤销原语，不自行生成通用登出事件；当前密码修改与密码重置调用方分别在同一事务写入 `PASSWORD_CHANGED` / `PASSWORD_RESET_COMPLETED`。OPAQUE 账号恢复由独立事务写入 `OPAQUE_ACCOUNT_RECOVERY_COMPLETED`。主动登出仅由 `destroyAuthSession()` 显式传入 `LOGOUT` 审计意图，失效 Session 自动清理不会误记为用户主动登出。
- 本轮只增强测试和记录审计语义，没有修改生产认证/撤销逻辑、Schema 或 Migration。测试须由 Push 与 PR CI 重新执行。
- 阶段 4 继续收尾，阶段 5 继续限于研发/测试验收；阶段 6 SSO 分离尚未开始。PR #72 保持 Open / Draft / Unmerged；不执行生产数据库操作或部署。


## 55. CI/CD BuildKit 镜像层与 Next.js 构建缓存优化（2026-12-24）

### 现状与原因
- 原 CI OCI 校验使用普通 `docker build`，未启用 Buildx 的远程缓存；每个 GitHub-hosted Runner 都是新环境，无法稳定复用前次构建的镜像层。
- 版本化 OCI 发布虽然已使用 Buildx，但没有配置 `cache-from` / `cache-to`，发布构建同样缺少跨运行缓存。
- Next.js 构建未显式恢复 `.next/cache`，无法充分利用 Next.js 增量编译缓存。

### 本轮优化
- CI OCI 构建切换为 `docker/build-push-action@v7` + `docker/setup-buildx-action@v4`，保留 `push: false`、`load: true` 和原有本地校验镜像标签，不改变发布行为。
- CI 与版本化 OCI 发布统一使用 GitHub Actions BuildKit Cache（`type=gha`，`mode=max`，scope=`carve-time-oci`），使发布任务可复用 CI 已生成的镜像层，后续 CI 也可复用此前缓存。
- 在 Next.js 生产构建前使用 `actions/cache@v5` 恢复 `.next/cache`；缓存键绑定操作系统、pnpm lockfile 和关键源码/构建配置，源码变化时通过 lockfile 级 restore key 复用可安全增量复用的旧缓存。
- 未修改 Dockerfile、运行镜像内容、基础镜像版本、依赖锁文件、测试步骤或 OCI 发布触发条件；不调整 Migration / Typecheck / PostgreSQL 集成测试的验收门槛。

### 缓存边界与验证
- BuildKit 缓存只影响构建速度，不作为构建正确性或发布完整性的依据；缓存缺失/失效时仍须从源代码和锁文件完整构建。
- 本次提交后的首轮 CI 用于建立缓存；应继续观察下一轮相同分支构建的缓存命中和实际耗时，不能仅凭配置存在就宣称已经提速。
- 后续对比重点：OCI build 阶段耗时、Next.js build 阶段耗时、BuildKit cache import/export 日志与缓存命中情况。当前尚无足够的同口径历史耗时数据，先不设定未经测量的提速百分比。
- PR #72 保持 Open / Draft / Unmerged；只执行 GitHub Actions 隔离测试，不执行生产数据库操作或部署。

### 阶段进度
- 阶段 4「逻辑引用与应用层完整性」继续收尾；阶段 5「Prisma 关系清理与历史 FK 移除」继续研发/测试验收；阶段 6「SSO 分离」尚未开始。


## 56. CI 缓存首轮验收与 Node.js 24 Action 运行时对齐（2026-12-24）

### 首轮 CI 结果
- Push #265（Run `51513886382`）与 PR #266（Run `51513899919`）均完成：Independent PostgreSQL migration validation、Typecheck/PostgreSQL tests/build/container 全部 success；OCI Release 按非版本标签事件预期 skipped。
- BuildKit 日志确认成功导入 `type=gha` 缓存清单，但本轮构建日志仍显示依赖安装、builder build 等步骤实际执行，尚不能据此认定 Dockerfile 主要层已命中缓存；本轮是缓存策略启用后的首轮观测。
- Next.js `.next/cache` 的首次恢复日志为 cache miss，符合首次建立缓存的预期；本次 Next.js 编译成功，但日志仍提示无 build cache。下一次相同 lockfile/源码缓存键的 CI 用于确认缓存保存与恢复是否成功。
- 当前没有可靠的同口径历史耗时基线，因此不报告虚构的百分比提速；后续需记录命中情况与构建阶段实际耗时。

### Node.js 24 运行时警告处理
- 首轮日志另发现 `actions/cache@v4` 仍运行在 Node.js 20，并由 Runner 强制切换到 Node.js 24，产生弃用警告。
- 已核对官方 `actions/cache` 文档：`v5` 使用 Node.js 24，要求 Runner >= 2.327.1；GitHub-hosted `ubuntu-latest` 满足该运行时路线。来源：[actions/cache 官方仓库](https://github.com/actions/cache)。
- 将 Next.js 缓存步骤升级为 `actions/cache@v5`，与项目 Node.js 24 CI 基线一致；BuildKit cache action 不受此改动影响。
- 此为工程工具运行时升级，不改应用依赖、Docker 镜像、数据库 Schema/Migration 或发布条件。新提交会触发下一轮 Push/PR CI，同时验证 Next.js 缓存能否从首轮保存的键恢复。

### 后续验收
- [ ] 检查新一轮 Push 与 PR 的全部 job。
- [ ] 确认 Next.js cache restore 出现 exact hit 或可解释的 restore-key hit，且不再出现 `No build cache found`。
- [ ] 检查 BuildKit 缓存导入后的各 Dockerfile 步骤是否标记为 CACHED，并记录 OCI 构建耗时；若没有命中，继续检查 scope、权限和并发写入。
- [ ] 缓存命中不替代 Typecheck、PostgreSQL、Migration、Next.js build 或 OCI image build；所有门禁仍必须执行。
- PR #72 继续 Open / Draft / Unmerged；不执行生产数据库操作、部署或合并。


## 57. Prisma builder OpenSSL 运行时识别修复（2026-12-24）

### 日志发现
- Push #267 / PR #268 的完整 CI 均通过，BuildKit 已命中远程缓存；Next.js `.next/cache` 恢复精确缓存键成功。
- 复核 OCI builder 日志发现 Prisma 在生成 Client 时输出 `Prisma failed to detect the libssl/openssl version`，并回退到 `openssl-1.1.x`。此前 Dockerfile 只在最终 runner 阶段安装 OpenSSL，builder 使用的 `node:24-bookworm-slim` 未显式安装该依赖。
- 该警告不导致本轮构建失败，但可能使 Prisma Client 选择的 native engine 与 Debian Bookworm / OpenSSL 3 运行环境不一致，不能因 CI exit 0 就忽略。

### 本轮修复
- 在 Dockerfile 的公共 `base` 阶段安装 `openssl`，使 dependencies / builder 阶段 Prisma CLI 与 Client generation 能正确检测 OpenSSL。
- 保留 runner 阶段既有 `ca-certificates` + `openssl` 安装，确保最终运行镜像仍包含 Prisma engine 所需运行库。
- 只修改 Dockerfile 和本执行状态文档；不改 Node.js 24、pnpm 版本、Prisma 版本、依赖锁文件、Schema/Migration、应用逻辑或 OCI 发布条件。
- 此修改会使 base 层缓存失效一次，后续 BuildKit 缓存应重新保存带 OpenSSL 的基础层。

### 下一轮验收
- [ ] Push 与 PR Migration、Typecheck、PostgreSQL 测试、Next.js build、OCI image build 全部通过。
- [ ] Prisma Client generation 日志不再出现 libssl detection fallback 警告。
- [ ] 确认后续 Docker build 重新缓存新的 base / dependencies 层。
- [ ] PR #72 保持 Open / Draft / Unmerged；不执行生产数据库操作、部署或合并。


## 58. 会话撤销审计补充实际影响计数（2026-12-24）

### 3A 审计复核结论
- Push #269（Run `51515829758`）与 PR #270（Run `51515836701`）的 Migration、Typecheck、PostgreSQL 集成测试、Next.js build、OCI image build 均通过；Prisma builder 不再出现 OpenSSL 版本探测失败或 `openssl-1.1.x` fallback 警告。
- 已确认单 Session 主动登出记录 `LOGOUT`，设备撤销记录 `DEVICE_REVOKED` 及 sessions/channels/challenges 计数；密码修改/重置与 OPAQUE 账户恢复使用各自的成功审计事件覆盖凭据变更及伴随的全会话撤销。
- 原有 `LOGOUT` 事件只关联 sessionId，没有说明同时撤销了多少 SecureChannel / RecoveryChallenge；`PASSWORD_CHANGED` 与 `PASSWORD_RESET_COMPLETED` 事件也没有记录其事务内撤销的 Session 数量。

### 本轮补充
- `revokeAuthSession(..., "LOGOUT")` 现在在同一事务中收集实际撤销的 SecureChannel 与 RecoveryChallenge 数量，并写入 LOGOUT metadata；非主动登出的自动失效清理仍不写 LOGOUT。
- 密码修改与密码重置继续复用 `revokeUserAuthSessions()`，把实际撤销 Session 数量写入对应成功审计事件 metadata。
- 扩展隔离 PostgreSQL 测试：验证主动登出 metadata 与实际依赖撤销数量一致；审计写入失败时 Session、Channel、Challenge 均回滚；密码修改/重置成功事件记录 sessionsRevoked=1，审计失败时 Session 撤销也随事务回滚。
- metadata 只包含计数，不包含 token、凭据、IP 或秘密材料；未增加 Schema/Migration。

### 验收
- [ ] 当前新增代码等待 Push / PR CI 全量验收。
- PR #72 保持 Open / Draft / Unmerged；不执行生产数据库操作或部署。


### 首轮测试类型错误与修正（2026-12-24）
- Push #271 / PR #272 的 Migration validation 通过；主 CI 在 Typecheck 阶段失败，尚未进入 PostgreSQL tests / Next.js build / OCI build。
- 失败均来自本轮新增测试夹具：SecureChannel / RecoveryChallenge 的 Prisma create input 缺少必需 deviceId；密码重置成功用例重复声明 session，失败回滚用例漏声明 session。
- 已修正夹具：为 logout 测试建立真实 AuthDevice，并把 deviceId/deviceOwnerId 绑定到测试 Session，再创建 Channel / Challenge；修复 password reset 测试中的重复/遗漏变量声明。
- 生产代码的会话撤销与审计 metadata 逻辑没有触发 TypeScript 诊断；但仍必须通过后续 PostgreSQL 集成测试确认行为。


## 59. OPAQUE 账户恢复撤销影响计数审计（2026-12-24）

- 延续 3A Accounting 覆盖，OPAQUE 账户恢复完成会在同一事务中撤销旧 Session、SecureChannel、AuthDevice 与 RecoveryChallenge；此前事件只记录 recoveryId / credentialVersion，没有说明撤销影响范围。
- 现在 OPAQUE_ACCOUNT_RECOVERY_COMPLETED metadata 追加四类实际更新计数：sessionsRevoked、channelsRevoked、devicesRevoked、challengesRevoked。计数直接取事务内 Prisma updateMany 返回值，不做事后估算。
- 隔离 PostgreSQL 测试核对四类资源实际状态和审计计数一致；审计写入失败回滚测试也核对设备保持 ACTIVE，确保新增统计不会削弱事务 fail-closed 语义。
- metadata 不含设备公钥、Session token、Channel 密钥、RecoveryChallenge nonce 或其他秘密数据；不修改 Schema/Migration。
- [ ] 等待 Push / PR CI 全量验收。PR #72 保持 Open / Draft / Unmerged；不执行生产数据库操作或部署。


## 60. AuthDevice 登记与 Session 设备绑定缺口确认（2026-12-24）

### 整体路线与阶段位置

10 阶段路线：1 Monorepo/SSO 总体架构；2 身份认证授权审计与多租户模型；3 PostgreSQL 无物理 FK 标准；4 逻辑引用与应用层完整性；5 Prisma 关系清理与历史 FK 移除；6 SSO 分离；7 Calendar 子应用；8 PDP/PEP 多租户授权；9 管理治理；10 集成、安全验收与部署。

- 阶段 1/2：设计基线已存在，实施未完成。
- 阶段 3：研发/测试规范与 CI gates 已建立。
- 阶段 4：当前主要阶段，继续收尾逻辑引用、事务一致性与认证状态边界。
- 阶段 5：Prisma schema relation 解耦已完成，研发/测试验收继续。
- 阶段 6：SSO 分离尚未开始。

### 本轮审查发现

- 核对 Prisma AuthDevice、AuthSession、RecoveryChallenge、SecureChannel 模型，以及 lib/session.ts 的 legacy / OPAQUE Session 持久化和 lib/security/auth-persistence.ts 的设备撤销/恢复锁序。
- AuthDevice 虽有公钥字段，但没有生产设备登记 API，也没有私钥持有证明流程；不能把数据库字段存在等同于设备认证完成。
- AuthSession.deviceId / deviceOwnerId 可空；legacy 与 OPAQUE Session 创建路径均未写入这两个字段，登录成功后直接签发 HttpOnly Cookie。生产 Session 仍可能 device-less。
- RecoveryChallenge 要求已有 sessionId/deviceId，语义为设备恢复，不能安全复用为首次设备登记挑战。
- 设备撤销按 Device -> Session -> SecureChannel -> RecoveryChallenge 锁序；凭据变更和 Session 创建以 User 行锁串行化。登记事务必须先给出完整锁图和并发证明。

### 本轮产出

- 在 docs/security/opaque-production-architecture.md 新增第 22 节，定义 UNBOUND_SESSION、ENROLLMENT_PENDING、PROOF_VERIFIED、DEVICE_ACTIVE_AND_SESSION_BOUND、BOUND_SESSION、REVOKED 状态，以及挑战绑定字段、持有证明、原子事务、审计回滚、锁序和并发验收要求。
- 明确后续拆分：独立 DeviceEnrollmentChallenge Migration；登记 start/finish API；公钥持有证明；原子消费挑战/创建设备/绑定 Session；浏览器不可导出私钥；已登记设备后续登录证明；逐步收紧 Session 绑定；PostgreSQL 故障注入与并发测试。
- 明确禁止把 RecoveryChallenge 改成 deviceId 可空来复用首次登记、未证明持有就创建 ACTIVE 设备、登记失败静默降级，或在仍有 device-less Session 创建路径时宣称强绑定完成。

### CI 与项目边界

- 本轮为实施前安全架构审查与门禁定义，不更改认证运行逻辑、Schema、Migration 或生产行为；不把文档结论误报为功能完成。
- 本轮前最近已确认 Push Run 51517927582 与 PR Run 51517934440 全部通过；本提交需重新触发 Push / PR CI。
- PR #72 必须保持 Open / Draft / Unmerged；不执行生产数据库操作或部署。项目仍处于研发测试阶段，数据库数据均为测试数据，不把生产数据迁移列为阶段 4/5 阻塞项。

### 下一步

从独立 DeviceEnrollmentChallenge 数据模型和状态迁移开始，先补充 schema / migration / 状态约束与隔离 PostgreSQL 测试，再实现 route；完成持有证明与 Session 绑定前，不启用 SecureChannel 业务访问。


## 61. 独立设备登记挑战模型与数据库约束（2026-12-24）

### 阶段位置

仍处于阶段 4「逻辑引用与应用层完整性」收尾、阶段 5「Prisma 关系清理与历史 FK 移除」研发/测试验收；阶段 6 SSO 分离尚未开始。整体 10 阶段路线保持不变。

### 本轮实施

- 新增 Prisma 模型 DeviceEnrollmentChallenge，独立于 RecoveryChallenge；字段包括 userId、sessionId、credentialVersion、nonceHash、status、expiresAt、consumedAt、createdAt。userId/sessionId 均为标量逻辑引用，不添加 Prisma relation 或 PostgreSQL FK。
- 新增前向 Migration 20261224100000_device_enrollment_challenge；建立主键、nonceHash 唯一索引、用户/Session 状态期限索引和到期索引。
- Migration 增加数据库 CHECK：credentialVersion 非负、nonceHash 必须是 64 位小写 SHA-256 hex、仅 CONSUMED 状态可有 consumedAt 且 CONSUMED 必须有 consumedAt。
- 增加每个 sessionId 最多一个 PENDING 登记挑战的 PostgreSQL 部分唯一索引。重发挑战时，未来 service 必须在事务内先撤销旧 PENDING，再创建新挑战；并发冲突由数据库约束兜底。
- 测试夹具清理器按逻辑引用顺序先删除 DeviceEnrollmentChallenge，再删除 Session/User；新增隔离 PostgreSQL 集成测试覆盖成功创建、nonce 重复、同 Session 多个 pending、撤销后重发、跨 Session 并存和状态/consumedAt CHECK。

### 安全边界

本轮只建立挑战持久化边界，不签发挑战、不创建 AuthDevice、不验证公钥签名、不绑定 Session，也不开放 SecureChannel。start/finish API 与持有证明仍未实现；本轮数据库结构不代表设备认证已启用。

部分唯一索引不由 Prisma schema 表达，属于有意维护的 PostgreSQL 并发不变量；后续 schema drift 审查必须保留并核对该索引。Migration 不创建物理 FK 或触发器，必须由 CI 独立 Migration 验证和无 FK/trigger 检查确认。

### 验收与下一步

- Push Run 51523808958（#278）已通过 Migration validation、Typecheck、PostgreSQL tests、Next.js build 和 OCI image build；OCI Release 按非版本标签事件 skipped。
- 本轮新 Migration / Schema / 集成测试提交仍须等待 Push 与 PR CI 全量通过。
- 下一步先设计并验证挑战 start 的事务锁序、限流和失效语义，再实现 finish 的公钥持有证明；Session 登出、设备撤销、用户凭据变更的并发竞争必须有集成测试后才可开放生产入口。
- PR #72 保持 Open / Draft / Unmerged；项目仍处于研发测试阶段，所有 DB 数据均为测试数据，不执行生产数据库操作或部署。


## 62. 设备登记挑战签发服务与 Session 上下文（2026-12-24）

### 阶段位置
- 继续阶段 4「逻辑引用与应用层完整性」收尾及阶段 5「Prisma 关系清理与历史 FK 移除」验收；阶段 6 SSO 分离尚未开始。10 阶段总路线不变。
- 上一步独立 DeviceEnrollmentChallenge 表及 Migration 已通过 Push / PR CI；本轮在此基础上实现挑战签发，不代表设备持有证明或 Session 强绑定已完成。

### 本轮实施
- 新增 getCurrentAuthSessionContext()，从 HttpOnly Cookie 对应的 AuthSession 解析 userId、sessionId 与当前 credentialVersion；getCurrentUser() 复用该上下文，保持既有调用契约。
- 新增 issueDeviceEnrollmentChallenge()，事务锁序为 User → UserCredential → AuthSession → DeviceEnrollmentChallenge；核对账号、Session 所属关系、撤销/过期状态、凭据版本与未绑定状态。
- 重发时在事务内锁定并撤销旧 PENDING 挑战，再创建新挑战；挑战 TTL 为 5 分钟。nonce 使用 256-bit 随机值，响应只返回一次，数据库只保存 SHA-256 摘要。
- 新增 POST /api/auth/device-enrollment/start，复用 PostgreSQL 原子限流器，按 IP 30 次/小时、用户 10 次/小时限制；响应设置 no-store。
- 新增隔离 PostgreSQL 集成测试，覆盖 nonce 摘要持久化、重发撤销、旧凭据版本拒绝、Session 过期/撤销拒绝、已绑定 Session 拒绝及并发签发唯一 pending。
- 本轮不创建 AuthDevice、不验证签名、不绑定 Session、不建立 SecureChannel；不能将挑战签发能力表述为设备认证已启用。

### 后续安全收尾
- 后续 finish 必须在 User → UserCredential → Session → EnrollmentChallenge 锁序下重新核对所有状态，并在验证公钥持有证明后原子消费挑战、创建 AuthDevice、绑定 AuthSession、写入审计。
- 登出、设备撤销、全用户凭据撤销及 OPAQUE 恢复路径仍需补齐 DeviceEnrollmentChallenge 的显式失效/清理；即使 finish 二次核验会拒绝已失效 Session，也不能把残留 pending 当作正常生命周期。
- 需要补充签发与登出、凭据轮换的竞争测试，以及审计失败回滚测试。当前实现尚未声称这些路径全部完成。

### CI 与边界
- 本轮新增代码等待 Push / PR 的 Migration、Typecheck、PostgreSQL 测试、Next.js build、OCI image build 全量验收。
- PR #72 保持 Open / Draft / Unmerged；项目仍处于研发测试阶段，数据库数据均为测试数据；不执行生产数据库操作、部署或合并。


## 63. 日常 CI 与 OCI 镜像构建解耦（2026-12-24）

### 阶段位置
- 整体 10 阶段路线不变：1 Monorepo/SSO 总体架构；2 身份认证授权审计与多租户模型；3 PostgreSQL 无物理 FK 标准；4 逻辑引用与应用层完整性；5 Prisma 关系清理与历史 FK 移除；6 SSO 分离；7 Calendar 子应用；8 PDP/PEP 多租户授权；9 管理治理；10 集成、安全验收与部署。
- 当前仍处于阶段 4 收尾与阶段 5 研发/测试验收；阶段 6 尚未开始。项目未正式上线，数据库数据均为测试数据。

### 调整原因与决策
- 日常 Push / PR 已通过独立 Migration 验证、TypeScript、PostgreSQL 单元/集成测试、Next.js production build 和 Caddy 配置验证。OCI 镜像不是每次代码变更都必须重复执行的质量门槛。
- 将日常 CI 的 Buildx / OCI image build 移除；保留 Next.js production build，不降低应用代码、数据库和迁移门槛。
- workflow_dispatch 增加可选布尔输入 build_oci，默认 false。只有手动运行工作流并明确勾选时，才执行不推送 GHCR 的 OCI 镜像验证。
- 版本 Tag（v*）发布流程保持不变：通过必需 CI 后，publish job 仍构建 OCI 镜像、推送 GHCR，并生成 SBOM / provenance attestation。
- 手动 OCI 验证与版本发布继续共用 BuildKit GHA cache scope=carve-time-oci；缓存只是性能优化，不作为正确性依据。

### Required Status Checks 兼容性
- 已读取仓库可见的 Rulesets 列表及 feat/auth-key-infrastructure ruleset；该 ruleset 的分支条件不匹配当前 feat/opaque-rfc9807-prototype，因此不能据此断言它就是当前分支保护配置。
- 当前工作流 CI Job 的 Required Status Check context 为 Typecheck, PostgreSQL tests, build and container。本次保留该 Job ID 与显示名称，避免在未能读取当前目标分支保护配置时擅自更改必需检查名称；OCI 步骤已从该 Job 移出。该名称是兼容性保留，实际职责现为 Typecheck、PostgreSQL tests、Next.js build 与 Caddy 验证。
- 独立迁移验证的 Required Status Check context Independent PostgreSQL migration validation 保持不变。
- 后续如要清理旧 context 名称，应先在 GitHub Branch protection / Rulesets 中同步更新 Required Status Checks，再单独修改工作流名称并验证保护规则。

### 安全边界与验收
- 本次不删除 Dockerfile、BuildKit cache、GHCR 发布、SBOM 或 provenance；不触发生产部署、不推送测试镜像。
- Push / PR CI 必须确认 Migration、Typecheck、PostgreSQL tests、Next.js build 全部通过，且日常事件不再执行 OCI build。
- 手动 workflow_dispatch 默认不构建镜像；显式设置 build_oci=true 时必须执行 OCI build 且 push=false。
- v* Tag 的发布路径仍需验证 OCI build/push 与 attestations；不得因本次日常 CI 优化而跳过正式发布验证。
- PR #72 保持 Open / Draft / Unmerged；不执行生产数据库操作或部署。


## 64. 设备登记挑战撤销生命周期闭环（2026-12-24）

### 阶段位置
- 仍处于阶段 4「逻辑引用与应用层完整性」收尾、阶段 5「Prisma 关系清理与历史 FK 移除」研发/测试验收；阶段 6 SSO 分离尚未开始。整体 10 阶段路线不变。
- 项目仍处于研发测试阶段，所有数据库数据均为测试数据；本轮仅在隔离 PostgreSQL CI 中验收，不涉及生产数据迁移或部署。

### 本轮实施
- 补齐 `DeviceEnrollmentChallenge` 在单 Session 登出、设备撤销、用户全 Session 撤销/凭据变更、OPAQUE 账户恢复完成时的显式失效；统一将 PENDING 改为 REVOKED，不删除挑战历史。
- 单 Session 登出：Session → DeviceEnrollmentChallenge → SecureChannel → RecoveryChallenge；LOGOUT 审计增加 enrollmentChallengesRevoked 实际计数，审计失败时全部状态变更回滚。
- 设备撤销：Device → 全部关联 Session → DeviceEnrollmentChallenge → SecureChannel → RecoveryChallenge；覆盖已撤销 Session 仍残留的待处理挑战，以及无物理 FK 环境下跨所有者悬空 Session 引用。DEVICE_REVOKED 审计记录 enrollmentChallengesRevoked。
- 用户级凭据撤销：User → Session → DeviceEnrollmentChallenge → SecureChannel → RecoveryChallenge；按 userId 失效全部 pending 登记挑战，不依赖挑战的 sessionId 逻辑引用一定完整。
- OPAQUE 恢复完成：User → UserCredential → AuthDevice → AuthSession → DeviceEnrollmentChallenge → SecureChannel → RecoveryChallenge；恢复事务原子失效登记挑战，并在 OPAQUE_ACCOUNT_RECOVERY_COMPLETED 审计中记录 enrollmentChallengesRevoked。
- 新增/扩展隔离 PostgreSQL 测试，覆盖 Session logout、设备撤销、用户级撤销、OPAQUE 恢复、跨所有者悬空引用、审计失败回滚，以及登记签发与并发登出的竞争。

### 安全边界
- 这批工作只闭合待处理挑战的撤销生命周期；尚未实现登记 finish、公钥持有证明、AuthDevice 原子创建、AuthSession 设备绑定或 SecureChannel 放行。
- 仍不得把现有 device-less Session 视为强设备认证，也不得将挑战签发视为设备认证完成。
- 不新增 Schema/Migration，不创建物理 FK 或触发器；保留 PostgreSQL 逻辑引用和显式事务校验策略。

### 验收与下一步
- 本轮代码已提交，等待最新 Push / PR CI 的 Migration、TypeScript、PostgreSQL 集成测试、Next.js build 与 Caddy 配置验证。
- 若 CI 失败，先定位并修复，再重新验收；若通过，下一步实现登记 finish 的公钥持有证明及挑战消费/创建设备/绑定 Session/审计单事务。
- PR #72 保持 Open / Draft / Unmerged；不执行生产数据库操作、部署或合并。


## 65. 设备登记 finish、公钥持有证明与 Session 原子绑定（2026-12-24）

### 阶段位置
- 10 阶段路线不变：1 Monorepo/SSO 总体架构；2 身份认证授权审计与多租户模型；3 PostgreSQL 无物理 FK 标准；4 逻辑引用与应用层完整性；5 Prisma 关系清理与历史 FK 移除；6 SSO 分离；7 Calendar 子应用；8 PDP/PEP 多租户授权；9 管理治理；10 集成、安全验收与部署。
- 当前继续阶段 4 收尾及阶段 5 研发/测试验收；阶段 6 尚未开始。项目仍处于研发测试阶段，数据库数据均为测试数据，不把生产数据迁移作为阻塞条件。

### 本轮实施
- 上一批设备登记挑战撤销生命周期的 Push 与 PR CI 均已通过：Push Run 51532040503、PR Run 51532043707。两套均通过 Migration、Typecheck、PostgreSQL 集成测试、Next.js production build、Caddy 验证；日常 CI 按约定跳过 OCI 镜像构建。
- 新增 `DeviceEnrollmentChallenge.origin` 与前向 Migration `20261224110000_device_enrollment_origin`。迁移时撤销缺少可信 Origin 的遗留 PENDING 挑战；不修改历史 Migration、不新增 FK/trigger。
- start API 强制验证精确同源 Origin，将其写入挑战，并返回一次性 nonce、proofMessage、challengeId 和 expiresAt。
- 新增 finish API，强制账户 Session、同源 Origin、JSON content-type、4 KiB 请求体上限、canonical base64url、IP/用户双限流。
- 设备公钥仅接受 ECDSA P-256 DER/SPKI；签名为 SHA-256 / IEEE-P1363 64 字节。签名消息绑定 nonce、challengeId、userId、sessionId、credentialVersion、purpose、origin、audience，并使用域分离。
- 新增 `completeDeviceEnrollment()`：事务外验证签名，事务内按 User → UserCredential → AuthSession → DeviceEnrollmentChallenge 顺序重新锁定/校验；原子消费挑战、创建 ACTIVE AuthDevice、绑定 AuthSession.deviceId/deviceOwnerId、写 DEVICE_ENROLLED 审计。
- 审计失败时 challenge 消费、设备创建和 Session 绑定全部回滚。服务端不接受客户端提交的 userId/sessionId/credentialVersion/origin 作为授权依据。
- 新增隔离 PostgreSQL 集成测试与 Origin 单元测试；覆盖有效签名、重放、错误签名、跨 Origin、凭据版本变化、Session 撤销、挑战过期、并发 finish 和审计失败回滚。

### 尚未完成的安全边界
- 浏览器 WebCrypto P-256 密钥生成、不可导出私钥 IndexedDB 持久化和端到端 helper 尚未完成；目前完成服务端 start/finish 与服务层验收代码，不声称已有完整生产 UI 登记体验。
- legacy / OPAQUE 登录创建 Session 的路径仍可能产生 device-less Session；本轮只将当前完成登记的 Session 原子绑定，不宣称全站强设备绑定已启用。
- 尚未实现已登记设备登录时的持有证明、设备绑定强制策略、SecureChannel 建立/轮换和 Secure API 放行。finish 成功不自动创建 SecureChannel。

### 下一步与验收
- 当前提交等待 Push / PR 全量 CI；若失败优先修复 Migration、Prisma 生成/类型检查、PostgreSQL 集成测试或构建问题。
- CI 通过后，下一批实现浏览器端 WebCrypto + IndexedDB 非导出私钥存储、登记 start/finish 客户端调用、存储丢失/登记失败/重复点击/跨标签页并发处理，并在浏览器端与服务端证明消息上做一致性测试。
- 随后再处理已登记设备的登录持有证明和 device-less Session 受限访问；在此之前不开放 SecureChannel/Secure API。
- PR #72 保持 Open / Draft / Unmerged；不执行生产数据库操作、部署或合并。


## 66. 浏览器端设备密钥生成与 IndexedDB 持久化（2026-12-24）

### 阶段位置
- 继续阶段 4「逻辑引用与应用层完整性」收尾、阶段 5「Prisma 关系清理与历史 FK 移除」研发/测试验收；阶段 6 SSO 分离尚未开始。整体 10 阶段路线不变。
- 项目仍处于研发测试阶段，数据库数据均为测试数据；不涉及生产数据迁移、生产部署或合并 PR。

### 本轮实施
- 新增 `lib/security/device-enrollment-client.ts`，提供 `enrollCurrentBrowserDevice()`：WebCrypto 生成 ECDSA P-256 密钥对，私钥设置 `extractable=false)，公钥以 SPKI DER 导出。
- 私钥 CryptoKey 通过 IndexedDB structured clone 持久化；不使用 localStorage、不上传私钥、不提供明文导出或弱算法回退。若 WebCrypto / IndexedDB / Web Locks 不可用则 fail closed。
- Web Locks 在同一浏览器 profile 内串行化多标签页登记；网络失败后复用原私钥和公钥，重新签发新挑战，不因重试自动创建新设备身份。
- helper 自动调用 start/finish API，签署服务端提供的 proofMessage，并只上传 public SPKI、64-byte ECDSA 签名及一次性挑战数据。
- Origin 以 `APP_URL` 配置的公网 origin 为准，支持 Caddy TLS 终止后内部 HTTP upstream；生产环境缺少 APP_URL 时拒绝登记。生产环境必须将 APP_URL 配置为用户实际访问的 HTTPS origin。
- 集成测试使用 Node WebCrypto 生成不可导出私钥并签名，验证与服务端验证器互通；新增跨用户/Session proof 搬用拒绝测试及反向代理 origin 测试。

### 当前边界
- 客户端 helper 已实现，但尚未接入账户安全设置 UI；当前需要由客户端代码调用 helper，用户界面入口留待下一批。
- 传统与 OPAQUE 登录仍可创建 device-less Session；本轮仅完成当前 Session 首次登记及绑定，不代表所有登录都已执行设备持有证明。
- 尚未实现已登记设备登录持有证明、强制 device-bound Session 策略、SecureChannel 建立/轮换和 Secure API 放行。

### 验收与下一步
- 本轮代码等待 Push / PR 的 Migration、TypeScript、PostgreSQL 集成测试、Next.js build、Caddy 验证全量通过。
- 下一步在账户安全设置中提供设备登记入口、已登记设备列表/撤销入口，并为浏览器存储丢失、重复点击、并发标签页和登记失败重试补充 UI/集成验证。
- 随后实现已登记设备登录时的持有证明，再逐步收紧 device-less Session 权限；在此之前不开放 SecureChannel / Secure API。
- PR #72 保持 Open / Draft / Unmerged；不执行生产数据库操作、部署或合并。


## 67. 账户页设备登记入口与浏览器身份防重复登记（2026-12-24）

- 新增 `DEVICE_ENROLLMENT_PROTOTYPE_ENABLED=false` 默认关闭的开发验证开关；账户页只有显式开启后才展示当前浏览器设备登记卡片。
- `getCurrentAuthSessionContext()` 只读返回当前 Session 的 deviceId/deviceOwnerId；账户页区分 UNBOUND、BOUND、INCONSISTENT，不让客户端自行决定是否已绑定。
- 账户页调用 `enrollCurrentBrowserDevice()`，展示能力不支持、密钥异常、挑战失败和服务端成功/本地登记标记写入失败等状态；文案明确当前只绑定本次 Session，其他登录尚未切换为设备密钥认证。
- IndexedDB 成功登记后保存 deviceId marker；当前尚未实现已登记设备登录持有证明，因此同一浏览器再次遇到新的未绑定 Session 时拒绝创建重复设备，避免误把首次登记 helper 当作后续登录流程。
- 设备列表、设备撤销 UI、设备密钥登录证明和 SecureChannel 仍未完成；不开放 Secure API。


## 68. 账户页设备列表与主动撤销

- 新增 `GET /api/account/devices`，仅列出当前用户设备元数据，不暴露 publicKeySpki；返回当前 Session 设备标记。
- 新增 `DELETE /api/account/devices/:deviceId`，userId 由 HttpOnly Session 服务端解析；使用既有设备撤销事务，原因固定为 USER_REQUEST，IP 30 次/小时、用户 10 次/小时限流。
- 撤销当前 Session 设备后清除当前登录 Cookie 并跳转登录页；撤销其他设备只影响目标设备关联 Session，不影响操作者当前 Session。
- 账户页增加设备列表、最后活动时间、当前 Session 标记和主动撤销操作；保留已撤销设备历史。
- 所有入口继续受 DEVICE_ENROLLMENT_PROTOTYPE_ENABLED=false 默认开关保护；无新增 Migration、FK 或 trigger。
- 等待最新 Push/PR CI 验收。后续重点是已登记设备登录持有证明与 device-less Session 权限收紧。


## 69. Gemini PR-Agent 独立审查工作流与 AI/CI 综合验收机制（2026-12-24）

### 阶段位置与总体路线
- 十阶段路线不变：1 Monorepo/SSO 总体架构；2 身份认证授权审计与多租户模型；3 PostgreSQL 无物理 FK 标准；4 逻辑引用与应用层完整性；5 Prisma 关系清理与历史 FK 移除；6 SSO 分离；7 Calendar 子应用；8 PDP/PEP 多租户授权；9 管理治理；10 集成、安全验收与部署。
- 当前仍处于阶段 4 收尾、阶段 5 研发/测试验收；阶段 6 尚未开始。PR #72 保持 Open / Draft / Unmerged。
- PR-Agent 是研发质量辅助工具，不改变业务阶段顺序，也不替代传统 CI 或最终综合审查。

### 已新增文件
- 新增仓库根目录 `.pr_agent.toml`：建立项目级审查规则，覆盖十阶段架构与实施边界、无物理 FK / Prisma 标量逻辑引用、认证/OPAQUE/恢复、Session/设备登记/SecureChannel、授权/多租户/撤权一致性、审计/限流/HTTP/Caddy、Calendar 产品规则、SSO/Monorepo 边界、测试/CI/供应链及中文审查输出契约；通过 `repo_context_files` 额外读取受信任默认分支的 `AGENTS.md`、SSO/Monorepo、数据库标准、逻辑引用清单及认证安全架构文档，最多 1600 行，避免仅依赖 PR 自身提交的规则文本。
- 新增 `.github/workflows/pr-agent.yml`：独立 PR-Agent 工作流，使用固定不可变发布镜像标签 `pragent/pr-agent:0.51.0-github_action`；模型配置为 `gemini/gemini-3.8-flash`，密钥仅通过 `secrets.GEMINI_API_KEY` 注入。
- 自动执行 `/review`；自动 `/describe` 与 `/improve` 关闭。手动评论只允许仓库 OWNER / MEMBER / COLLABORATOR 发起 `/review`；不开放 `/improve`、`/describe` 或其他命令，避免额外功能和 PR 元数据变更。
- PR opened / reopened / ready_for_review / synchronize 事件触发审查；synchronize 确保新提交后重新审查。issue_comment 只处理 PR 评论，不处理普通 Issue。
- 工作流只授予 contents: read、issues: write、pull-requests: write；不授予 contents: write、actions: write、packages: write 或 administration 权限。
- 不使用 pull_request_target，不 checkout、不安装、不执行 PR head 的不可信代码。Fork PR 自动跳过，避免在不可信外部代码上下文中暴露 Gemini Secret。
- 独立工作流不设置为 Required Status Check，不依赖主 CI；Gemini 配额耗尽或 PR-Agent 服务故障不能阻断 Migration、Typecheck、PostgreSQL 测试、Next.js Build、Caddy 验证，也不能被解释为代码通过。
- 不启用自动代码修改、自动批准、自动合并或自动发布。PR-Agent 的结果仅作为 AI 审查意见。

### AI 与 CI 综合审查责任（用户明确确认）
- 不要求用户自行综合 CI 和 AI 意见。每轮由 ChatGPT 读取指定 HEAD 的 Push / PR CI job 与 step、失败日志，以及 PR-Agent review 评论/行内意见。
- ChatGPT 对照本台账、架构文档、已确认的产品/安全决策及当前 diff 独立复核；分类确认缺陷、潜在风险、误报、重复意见和信息性建议。
- 若 CI 失败，优先定位修复并重新运行；若 AI 报告有依据的问题，先修复并重新审查；不得因为 AI 无发现而跳过人工上下文审查。
- 只有指定 HEAD 的必需 CI 全部通过、AI 审查已完成或其失败原因已明确判定为工具故障且已由 ChatGPT 独立审查、所有实质问题均已处理后，才继续下一批研发工作。
- PR-Agent 不能自行批准、合并、修改源代码；PR #72 始终 Open / Draft / Unmerged，除非用户另行明确授权。

### 运行时待验收项
- 本轮 GitHub Contents API 连续提交了配置文件；截至台账更新时，尚未取得最新 PR-Agent workflow run 的可核验结果，也未确认 Gemini Free Tier 对指定模型在当前 AI Studio 项目实际可用。
- 首次运行需要确认镜像标签可拉取、PR-Agent 0.51.0 能识别 Gemini provider / API key、模型名称在项目免费配额内可调用、评论可正确发布，以及自动 synchronize 审查不会造成重复/循环评论。
- 若模型名称不可用或不在 Free Tier，先检查 AI Studio Rate Limits / 当前模型目录，再仅调整模型配置；不回显或请求用户提供 API Key。
- GitHub Actions repository secret `GEMINI_API_KEY` 已由仓库所有者在 Settings 中创建；工作流只引用该 Secret，不读取、输出或记录其值。
- 需要在后续验收中确认 issue_comment 权限门控和 fork 跳过条件的实际事件行为。工作流 YAML/运行失败时，优先修复；AI 工具故障不阻断主 CI。

### 下一步
1. 核对最新分支 HEAD、PR #72 状态以及 Push / PR 主 CI 和 PR-Agent 独立工作流运行结果。
2. 对 PR-Agent 首轮评论逐条进行 ChatGPT 独立复核，检查误报、漏报、行号定位、规则遵循和 Gemini 配额。
3. 根据真实审查效果调整项目审查规则，不降低既有安全不变量。
4. 继续当前阶段最靠前的设备生命周期 / 逻辑引用完整性工作；不因增加 AI 工具而提前进入阶段 6。

## 70. 强制研发闭环与跨对话执行协议（2026-12-24）

### 适用范围与优先级
- 本协议适用于本仓库所有后续研发批次、缺陷修复、重构、数据库变更、CI/CD 调整和安全工作；无论是否更换 ChatGPT 对话、模型或上下文窗口，均以本节和本台账最近记录为执行基线。
- 本协议是研发流程门禁，不改变十阶段路线、阶段先后顺序、架构决策、产品需求和 PR 权限边界。若本节与临时聊天摘要冲突，以仓库内最新台账、对应架构/安全规范和用户明确确认的决策为准；不得自行推翻已确认的不变量。
- 当前项目仍处于研发/测试阶段，数据库数据均为测试数据；不得把生产数据迁移、生产备份或生产部署擅自加入阶段 4/5 的阻塞条件。

### 标准闭环（每一批工作必须完整执行）
1. **恢复上下文与确定范围**：读取本台账、当前阶段实施文档、相关架构/安全决策和最近会话记录；核对实际分支 HEAD、PR 状态、工作区变更及当前阶段最靠前的未完成任务。明确本批目标、非目标、前置条件、验收标准和禁止触碰的边界。
2. **实施最小完整变更**：围绕当前最靠前任务实现，不提前跨阶段；同步补充必要的正向、负向、并发、回滚和权限边界测试。数据库变更只增加前向 Migration，不修改历史 Migration；本地 PostgreSQL 开发不使用 Docker Compose。
3. **提交并触发验证**：将代码、测试、配置和必要文档通过 Git 提交到当前工作分支；核对提交 SHA、PR #72 和触发的 Push / Pull Request 工作流。PR #72 在用户明确授权前必须保持 Open / Draft / Unmerged。
4. **检查传统 CI 的完整证据**：对本次 HEAD 分别检查 Push 与 PR CI 的 workflow run、每个 job、每个 step 的实际结论；失败、取消、跳过、等待和未运行必须分别记录。失败时读取具体日志定位根因，不能只看总览徽标或单个摘要。按当前工作流要求核验独立 PostgreSQL Migration、Typecheck、PostgreSQL 测试、Next.js production build、Caddy 配置验证等适用门禁；日常 CI 不构建 OCI 镜像，除非明确触发手动 OCI 验证或版本 Tag 发布流程。
5. **检查 AI 审查证据**：读取同一 HEAD 对应的 PR-Agent / Gemini workflow 运行结果、PR review、普通评论和行内 review threads。核对审查是否真正完成、审查的 commit 是否为当前 HEAD、是否因配额/模型/权限/服务故障而未完成；不得把 workflow 启动、镜像拉取成功或空评论误判为审查通过。
6. **独立综合复核**：ChatGPT 必须自行对照完整十阶段路线、当前阶段任务树、架构与安全文档、用户已确认决策、当前 diff、CI 日志和 AI 审查意见逐项复核。对每条发现分类为：已确认缺陷、需要进一步验证的风险、误报、重复意见、信息性建议；记录证据、影响、优先级、处置理由。PR-Agent 是辅助审查来源，不是最终裁决者；CI 通过也不能替代架构/安全审查。
7. **修复并重新验收**：修复所有有依据且影响本批验收的问题；对误报/重复意见记录理由，不为迎合 AI 而引入不必要改动。任何修复提交都视为新 HEAD，必须重新核对该 HEAD 的 Push / PR CI 和 AI 审查，不能沿用旧 SHA 的通过结果。必要时重复“实施修复 → 提交 → CI → AI 审查 → 独立综合复核”，直到闭环满足放行条件。
8. **放行判定**：只有当前 HEAD 的所有必需 CI 门禁均成功，AI 审查已完成且意见已逐条处置，或 AI 工具故障已被明确归因为工具侧问题并由 ChatGPT 完成等效独立审查，同时所有实质性缺陷/风险均已解决或有明确且合理的延期依据，才可判定本批通过并推进下一批。CI 失败、仍在运行、结果缺失、审查 SHA 过期或存在未处置实质问题时，不得放行。
9. **更新仓库台账**：每批结束后记录目标与范围、实际改动文件、关键实现/测试、所有提交 SHA、PR 状态、Push/PR/AI workflow run 链接与逐 job 结果、审查发现及分类、修复与复验结果、遗留风险、下一项唯一优先任务。状态必须区分设计完成、代码完成/待验收、CI 通过、AI 审查完成、综合验收通过；不得用模糊的“完成”覆盖不同状态。
10. **继续推进**：综合验收通过后，ChatGPT 应直接继续当前阶段下一项最靠前任务，不要求用户重复整理 CI/AI 反馈或再次发送确认性“继续”。只有遇到用户决策、权限授权、不可逆操作、关键需求歧义或无法安全继续的外部阻塞时，才暂停并提出一个明确问题。

### 证据与失败处理规则
- **以 SHA 为单位验收**：所有 CI、AI 评论和综合结论必须绑定明确 commit SHA；新提交产生后，旧 SHA 的通过状态不能作为新 HEAD 的验收证据。
- **双 CI 视角**：Push 与 Pull Request 工作流分别核对；若两者结果不同，查明触发上下文和差异，不得只选择较好结果汇报。
- **逐步检查**：job 成功不代表所有预期步骤均执行；必须识别 skipped / conditional / not run，并判断是否符合当前工作流设计。
- **AI 工具故障不等于代码通过或失败**：PR-Agent 配额耗尽、模型不可用、评论权限不足、服务故障等均单独记录；不得阻断主 CI，也不得将未完成审查伪装成审查通过。由 ChatGPT 扩大独立审查范围后才能作综合放行判断。
- **意见不盲从**：AI 提出的每项问题都要结合代码、调用链、事务边界、权限模型、测试和已确认架构决策核实；既不遗漏有效问题，也不机械采纳错误建议。
- **不伪造后台监控**：工具不能持续轮询时，不声称正在后台监控或会自动通知；在每次后续可交互时主动读取最新运行结果，并在结果尚未完成时明确标记为进行中。
- **不越权**：不得自动批准/合并 PR、关闭 PR、转 Ready、执行生产 Migration/部署、启用生产安全开关或执行其他需用户授权的操作。PR-Agent 不得获得自动改代码、批准、合并或发布权限。

### 每轮对用户的进度汇报格式
- 十阶段路线与当前阶段/子步骤（简明回顾）。
- 本批目标、已完成工作与当前状态。
- 当前 HEAD / 提交 SHA / PR 状态。
- Push CI、PR CI、PR-Agent 的实际运行状态及关键 job/step 结果；未完成项明确标记。
- ChatGPT 综合复核结论：确认问题、风险、误报/重复、修复和复验情况。
- 本批是否达到放行条件；若未达到，说明阻塞项和正在处理的下一步。
- 下一项优先任务及台账记录位置。

### 不可偏移的执行承诺
- 用户不负责手工汇总 CI 与 AI 审查结果；ChatGPT 承担证据读取、交叉核对、问题分类、修复推进和阶段放行判断。
- 不以“CI 绿灯”代替代码审查，不以“AI 无评论”代替独立审查，不以“AI workflow 成功”代替意见处置。
- 不因对话切换、摘要截断或上下文窗口变化改变阶段顺序、已确认决策、当前 HEAD 验收状态或未完成任务。
- 每批研发工作必须形成“计划与约束 → 实施与测试 → 提交 → CI → AI 审查 → ChatGPT 独立综合复核 → 修复与复验 → 台账更新 → 下一批”的可追溯闭环。


## 71. 全仓库强制工程质量与三级测试门禁（2026-12-24）

> **强制适用范围：** 本节适用于仓库全部现有及未来模块、应用、workspace、API、Server Action、脚本、后台任务和测试代码。它是第 70 节研发闭环的具体质量验收标准；不得因切换对话、阶段、分支或模块而弱化。PR-Agent 必须按本节逐项检查，ChatGPT 必须独立复核证据。

### 71.1 TypeScript 与运行时输入安全（强制）
- [ ] 全仓库禁止使用 TypeScript any 类型，包括显式注解、泛型参数、类型别名、断言、数组元素类型和测试代码；禁止通过 as any、ESLint disable、@ts-ignore 等方式绕过。使用 unknown、泛型、判别联合和类型守卫表达不确定数据。
- [x] 根 tsconfig.json 已启用 compilerOptions.strict: true。
- [x] 根 tsconfig.json 已启用 compilerOptions.noUncheckedIndexedAccess: true（本轮新增）。
- [ ] 所有子项目/继承配置必须保持上述两项有效，不得通过覆盖配置关闭或削弱；CI 必须验证最终生效配置。
- [ ] 每个 API 边界必须使用 Zod Schema 对所有不可信输入进行运行时校验后方可使用：path params、query、headers/cookies（适用时）、JSON body、multipart 元数据、webhook payload、Server Action 入参等。TypeScript 类型、类型断言或客户端校验不能替代服务端 Zod 校验。
- [ ] 禁止在数据库事务 callback 内、事务持锁期间或事务生命周期内调用外部 HTTP/网络服务。必须拆分为事务外请求与短事务复核/落库；按一致性需要采用幂等键、outbox 或 saga。事务内不得 await 外部网络 I/O。

### 71.2 静态检查与格式化（强制）
- [ ] 引入并全仓库执行严格 ESLint；至少强制禁止显式 any，检查危险类型逃逸、未处理 Promise/拒绝、被意外跳过的测试等问题。所有适用模块均纳入 lint 范围。
- [ ] 使用 Prettier 作为统一格式标准；CI 以只读检查模式（例如 prettier --check）覆盖约定范围内源代码、配置和文档，不允许 CI 自动格式化后掩盖提交差异。
- [ ] ESLint 与 Prettier 检查失败必须返回非零状态并阻断 CI；禁止通过 || true、warning-only、continue-on-error 或吞掉退出码降级。
- [ ] 禁止宽泛 ESLint/TypeScript 抑制；必要的局部抑制必须有原因、最小范围和明确批准。

### 71.3 三级测试与覆盖率硬门槛（强制）
**一级：单元测试**
- [ ] 所有纳入单元测试范围的业务生产代码，语句覆盖率（Statements）100%，分支覆盖率（Branches）100%。覆盖率必须由真实测试命令采集并设置硬阈值；没有报告、空报告或未采集均视为失败。

**二级：集成测试**
- [ ] 所有 API 路由的业务行为与分支覆盖率 100%。
- [ ] 所有数据库交互分支覆盖率 100%；涉及 PostgreSQL 事务、锁、并发、Migration、持久化语义时必须使用隔离真实 PostgreSQL 验证，不能只靠 mock。
- [ ] 覆盖成功、失败、权限拒绝、输入边界、事务回滚和并发路径（按具体行为适用）。

**三级：端到端测试**
- [ ] 所有已定义业务流程及其有意义的成功、失败、权限、恢复和边界分支覆盖率 100%。
- [ ] 必须验证真实用户可见流程与关键 DOM / 页面状态 / 网络交互结果，不得用单元测试替代端到端业务验收。

**覆盖率与排除规则**
- 100% 是强制验收目标，不是建议值。不得通过忽略代码、宽泛 coverage exclude、复制无意义断言或人为制造测试分支刷覆盖率。
- 生成代码、第三方 vendor 或框架内部代码如确有技术理由必须排除，只能做范围最小、明确记录的排除；不得排除自有业务逻辑来达标。排除项需说明理由并接受审查。
- 覆盖率工具必须设置硬阈值；任何低于阈值、缺少报告、采集失败、必需测试被 skip、测试失败，都必须非零退出。
- CI 必须把这些检查作为阻断门禁；不得继续执行依赖该结果的后续工作流，不得以警告或非阻断 job 代替。

### 71.4 测试断言质量（强制）
每个测试用例必须包含与业务目标对应的明确结果断言，例如：
- HTTP：校验具体状态码、响应结构、错误码/安全语义。
- 数据库：校验真实落库字段、状态变化、关联逻辑引用、回滚后数据未改变等。
- 授权/安全：校验越权被拒绝、撤权后旧授权不可复用、挑战被单次消费等。
- UI/E2E：校验关键 DOM 元素可见、交互后页面状态变化、错误/成功反馈。
- 单独使用 expect(res).toBeDefined()、非空判断或对象存在性判断，不构成有效业务断言；必须断言具体业务结果。可保留存在性断言作为补充，但不能作为唯一断言。

### 71.5 每个 PR 的变更影响分析与三级测试要求
每次准备正式提交/标记 Ready 的 PR，必须完成以下动作：
1. 审查完整 changed-file diff，列出新增/修改的业务行为、API、数据库路径、权限边界和用户流程。
2. 分析每项变更影响的单元测试、集成测试和端到端测试用例集合，形成“变更点 → 受影响测试集合 → 执行结果”的可追溯映射。
3. 对新增/修改代码补齐适用的三级测试；API 变更不得只补单元测试，数据库事务/持久化变更不得只用 mock，用户流程变更必须覆盖 E2E。
4. 设计的全部受影响测试集合必须执行并全部通过；测试断言必须满足 71.4，覆盖率必须满足 71.3。
5. 只有全部证据齐备后，PR 才能正式提交/从 Draft 转为 Ready。Draft 阶段允许持续开发和提交，但不得把未满足门槛的变更宣称为正式验收通过。
6. 若某一测试层确实不适用，必须写明该层为何不能提供额外验证、替代证据是什么，并由 ChatGPT 在综合审查中确认；不能默认跳过。

### 71.6 正式发版门禁
- [ ] 正式发版、创建发布 Tag 或发布 OCI artifact 前，必须在确切 release candidate SHA 上重新运行全仓库完整三级测试、100% 覆盖率、类型检查、ESLint、Prettier、Migration/catalog、安全策略和构建验证。
- [ ] PR 级测试不能替代发版前全量验证；历史 HEAD 的成功结果不能替代当前 release candidate SHA 的结果。
- [ ] 任一必需测试失败、覆盖率不达标、测试报告缺失或检查工具异常，均禁止发版；不得通过跳过测试或手工覆盖状态放行。

### 71.7 AI 质检必须逐项报告的清单
PR-Agent 与 ChatGPT 每次审查必须明确给出以下证据或标记为未完成/阻断：
- [ ] any 全量检索与类型逃逸审计。
- [ ] API 输入边界与 Zod Schema 对照表。
- [ ] 事务范围内外部 HTTP/网络调用审计。
- [ ] 所有 tsconfig 的最终 strict / noUncheckedIndexedAccess 生效值。
- [ ] ESLint 规则、执行范围、实际结果。
- [ ] Prettier 配置、执行范围、实际结果。
- [ ] 单元测试 Statements / Branches 覆盖率及阈值结果。
- [ ] API 路由与数据库分支集成测试覆盖率及真实 PostgreSQL 证据。
- [ ] E2E 业务流程覆盖率及关键业务断言。
- [ ] 每项 PR 变更与三级测试用例集合的映射、执行结果、skip/exclusion 明细。
- [ ] 覆盖率报告是否真实生成、门禁是否能以非零退出阻断 CI。
- [ ] 正式发版前全量三级测试证据（仅在发版阶段适用）。

AI 不得仅凭配置文件存在就宣称门禁已生效；必须核实依赖、脚本、配置、覆盖率报告、CI job wiring、退出码和分支保护状态。任何要求尚未落地的项目都必须标记为“未完成/阻断”，形成实施任务，不能默认为符合。

### 71.8 当前落地状态与后续顺序
- 本轮已将根 tsconfig.json 的 noUncheckedIndexedAccess 设为 true；原有 strict: true 保持开启。
- 本轮已在 .pr_agent.toml 新增第 11 节，将禁止 any、Zod 边界校验、事务外 HTTP、严格 ESLint、Prettier、三级测试与 100% 覆盖率、测试断言质量、PR 变更测试映射、CI 非零退出及发版前全量验证设为 AI 审查强制规则。
- **本节其余复选项均不得因规则写入而视为实现完成。** ESLint/Prettier 依赖与配置、覆盖率工具和阈值、三级测试基础设施、CI 阻断门禁、全量 API Zod 覆盖、事务外部调用审计、any 清理及新增 noUnchecked 类型错误修复，均需逐项实施和实测。
- 落地顺序：先检查新 TS 编译门禁产生的错误并修复；随后建立 no-any/Zod/事务网络调用静态门禁；再引入 ESLint/Prettier；随后建立单元、集成、E2E 各自覆盖率采集和硬阈值；最后完成 PR 变更映射和发布前全量验证。
- 这些任务必须纳入当前阶段工程质量基础工作，不得以阶段 4/5 尚未结束为由跳过，也不得因此擅自提前启动阶段 6 的业务实施。



## 72. noUncheckedIndexedAccess 首轮编译错误修复（2026-12-24）

### 72.1 首轮 CI 发现

- 基线 HEAD：`0f0b3dabb42441d22b41933e7a6eaaf09edc6e4c`。
- Push CI：run [51540681808](https://github.com/lza/calendar/actions/runs/51540681808)，PR CI：run [51540684514](https://github.com/lza/calendar/actions/runs/51540684514)。
- 两个 run 的 Independent PostgreSQL migration validation 均成功：空库完整 Migration、静态数据库策略、PostgreSQL catalog 无物理 FK / 用户 Trigger 均通过。
- 两个 run 的 Typecheck 均失败；后续隔离测试库 Migration、数据库策略、catalog、Unit/Integration tests、Next.js build 均因依赖失败而 skipped。OCI Release / Manual OCI validation skipped，不属于本轮失败根因。
- TypeScript 日志显示错误分布于生产代码和测试代码：数据库查询结果数组、固定格式解析、Buffer/TypedArray 索引、测试 fixture 索引及可选 Cookie 等。不能通过关闭 `noUncheckedIndexedAccess`、`skipLibCheck` 之外的宽泛抑制、`any` 或盲目非空断言绕过。
- PR-Agent run [51540684455](https://github.com/lza/calendar/actions/runs/51540684455) 因 Gemini Free Tier 429（每日请求配额和每分钟输入 token 配额耗尽）失败；不是代码审查通过。该 HEAD 未产生 review submission 或行内 review thread。

### 72.2 已提交的首轮修复范围

以下改动已提交到当前分支，目标是显式表达数据库查询无结果、数组索引缺失和字节读取失败的行为：

- 通用业务代码：`lib/auth-rate-limit.ts`、`lib/calendar.ts`、`lib/password.ts`、`lib/schemas/holiday-import.ts`。
- 认证与设备 API：`app/api/auth/device-enrollment/finish/route.ts`、`app/api/auth/opaque/recovery/confirm-email/route.ts`、`lib/security/device-enrollment-client.ts`。
- 数据库/密钥/OPAQUE 安全服务：`lib/security/auth-persistence.ts`、`lib/security/key-registry-audit.ts`、`lib/security/opaque-account-recovery-completion.ts`、`lib/security/opaque-account-recovery-email.ts`、`lib/security/opaque-login-state.ts`、`lib/security/opaque-recovery-code-consumption.ts`、`lib/security/opaque-recovery-code-store.ts`、`lib/security/opaque-recovery-code.ts`、`lib/security/opaque-recovery-registration.ts`。
- 工程脚本：`scripts/audit-database-policy.ts`。
- 测试：`tests/auth-persistence.integration.test.ts`、`tests/auth-session-version.integration.test.ts`、`tests/device-enrollment-finish.integration.test.ts`、`tests/file-key-provider.test.ts`、`tests/login-logout-audit.integration.test.ts`、`tests/opaque-account-recovery-completion.integration.test.ts`、`tests/opaque-auth-session.integration.test.ts`、`tests/opaque-login-completion.integration.test.ts`、`tests/opaque-login-http.integration.test.ts`、`tests/opaque-login-state.integration.test.ts`、`tests/opaque-protocol.integration.test.ts`、`tests/opaque-recovery-code-consumption.integration.test.ts`、`tests/opaque-recovery-code.test.ts`、`tests/opaque-recovery-registration.integration.test.ts`、`tests/opaque-registration-challenge.integration.test.ts`、`tests/password-credential-audit.integration.test.ts`、`tests/password-reset-email-control.integration.test.ts`。
- 处理原则：数据库查询结果在业务层明确返回 not-found / null 或抛出受控内部错误；时钟/随机元数据查询没有返回行时 fail closed；测试 fixture 使用显式索引断言；TypedArray 修改前验证字节存在；认证 Cookie 在构造请求前验证其存在。
- 本轮修复提交以 `7fdb85c37ee6f1fbf0e5db3102eb5793c7109ac3` 为当前代码 HEAD；随后本台账更新会产生新 HEAD。GitHub Contents API 每次更新单文件均产生独立提交，期间较早 workflow 被新 push supersede/cancel；不能将这些旧 run 当作最终验收结果。

### 72.3 当前验收状态与下一步

- [ ] 当前最终 HEAD 的 Push CI 完整通过。
- [ ] 当前最终 HEAD 的 PR CI 完整通过。
- [ ] 当前最终 HEAD 的 Typecheck 无残留错误；若仍失败，按新日志继续修复，不允许削弱 TS 配置。
- [ ] Typecheck 通过后，核对真实 PostgreSQL tests、Next.js production build、Caddy validation 和适用的 Migration/catalog jobs。
- [ ] 当前 HEAD 的 PR-Agent/Gemini 审查完成；若配额继续失败，记录工具故障，并由 ChatGPT 对完整 diff 做等效独立审查。
- [ ] 逐项复核本轮类型修复是否保留正确失败语义，特别是 OPAQUE credential/recovery/challenge 缺失、并发消费、Session 撤销和密钥注册分支。
- [ ] 对 PR #72 的全部变更继续保持 Open / Draft / Unmerged；不自动转 Ready、不批准、不合并。

**下一优先任务：** 先取得本台账更新后确切 HEAD 的 Push / PR CI 与 AI workflow 结果；以新 Typecheck 日志为准继续消化剩余错误。只有类型检查通过后，才继续阶段 4 最靠前的逻辑引用/权限审计与阶段 5 研发/测试 Migration 验收。工程质量门禁的下一实施步骤仍按第 71.8 节：no-any / Zod / 事务网络调用静态审计，随后 ESLint / Prettier，再建立三级覆盖率硬门禁；不得跳步。

### 72.4 第二轮 Typecheck 结果与定点修复

- 第二轮验收 HEAD：1450f269f76a05f987a08c466e164903c823846b。
- Push CI run https://github.com/lza/calendar/actions/runs/51542122399 与 PR CI run https://github.com/lza/calendar/actions/runs/51542131863 的独立 PostgreSQL Migration / 静态策略 / catalog 检查全部成功；PR CI 的 Caddy ingress 配置验证也成功。
- Typecheck 已从首轮大量错误收敛到 6 项，全部是测试文件的 Buffer/TypedArray 首字节访问、一个 OPAQUE login test helper 的时间查询结果数组访问。
- 已补充明确 undefined 分支失败处理，并将 session expiry 查询结果先检查再使用；涉及 tests/opaque-login-completion.integration.test.ts、tests/opaque-login-http.integration.test.ts、tests/opaque-login-state.integration.test.ts、tests/opaque-protocol.integration.test.ts。
- 这四个修复提交分别为 b3299ef31d9b2ff03e6515f4d6acb82694a038c3、2600533d9955b39abafff2e8ffc5403056b67ac8、65000d02cb04067b0dddc6c2b858c553f64b35ff、1450f269f76a05f987a08c466e164903c823846b。
- 第二轮 Typecheck 失败后，Migration 与 Caddy 通过不代表本批放行；数据库测试、Build 仍因 Typecheck 失败而跳过。当前代码 HEAD 为 1450f269f76a05f987a08c466e164903c823846b，本台账提交后会形成新的最终验收 SHA。
- PR-Agent 在 run https://github.com/lza/calendar/actions/runs/51542131779 再次因 Gemini Free Tier 输入 token/minute 上限 250,000 而失败；日志还显示 PR diff 估算约 478,987 tokens，默认 max_model_tokens=256000 且 large-PR chunking 未启用。PR 当前 177 个 changed files、约 25,216 additions；PR-Agent 未完成完整审查。下一步应采用受限 token budget + large-PR chunking，分块覆盖差异，而不是忽略或缩减需审查的业务文件。
- PR #72 当前状态由 GitHub 实际读取：Open、Draft、Unmerged；base 为 feat/auth-key-infrastructure，head 为 feat/opaque-rfc9807-prototype。不得自动改变状态。


## 73. Monorepo 统一 TypeScript 严格配置基线（2026-12-24）

### 73.1 配置适用性决策

- 采用 `tsconfig.base.json` 作为仓库级共享基线，所有根应用、packages、apps、未来 SSO 和未来子应用的 `tsconfig*.json` 都必须通过 `extends` 链继承该文件；根目录 Next.js `tsconfig.json` 已改为继承它。
- 统一强制：`strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、`noImplicitOverride`、`noImplicitReturns`、`noFallthroughCasesInSwitch`、`useUnknownInCatchVariables`、`noPropertyAccessFromIndexSignature`、`isolatedModules`、`verbatimModuleSyntax`、`resolveJsonModule`、`esModuleInterop`、`forceConsistentCasingInFileNames` 均为 true。
- `target: ES2022` 作为全仓库最低目标；子模块可以使用更高 target，不得降级。
- `skipLibCheck: true` 保留为第三方声明文件性能折衷，不豁免本仓库源码检查；若未来确有必要可在单独评审中改为 false（更严格）。
- 根 Next.js 应用保留环境配置：`lib: [ES2022, DOM, DOM.Iterable]`、`module: ESNext`、`moduleResolution: bundler`、`jsx: react-jsx`、Next plugin、paths、include/exclude 和 `incremental: true`。这些不是所有未来 Node-only packages 的通用默认值；未来 Node ESM 包可以选择 `NodeNext`，浏览器包可声明相应 DOM lib。
- `useUnknownInCatchVariables` 已包含于 `strict`，仍显式写出，避免配置阅读者误解或未来 strict 变更造成静默弱化。
- `incremental` 不放入共享基线，避免多个子项目共享 `.tsbuildinfo` 位置冲突；各项目按构建器配置。

### 73.2 已提交的实现

- 新增 `tsconfig.base.json`：提交 `fc831a736081fffd4296fbc6bb175ec46f76ca3f`。
- 根 `tsconfig.json` 继承共享基线并将应用 target/lib 显式调整为 ES2022：提交 `8f7d25c9434867e08624f1c3b831da2008eced4c`。
- 新增 `scripts/assert-typescript-config-policy.ts`：递归发现仓库内 `tsconfig*.json`，检查所有子配置 extends 链包含根共享基线，并验证解析后的有效配置未关闭任何强制选项或降低 target；忽略 node_modules、.git、.next、dist、coverage、build、out：提交 `d79187bf926f24478f7582ce8e60fa05c0fe21fe`。
- 新增 `pnpm typecheck:policy`，并将其纳入 `pnpm typecheck` 前置步骤；任何子配置绕过基线或弱化强制项均以非零退出阻断 Typecheck/CI：提交 `8692ab13d3b2e1022165968969f5be66337a0d7b`。

### 73.3 尚待验证

- [ ] 最新 HEAD 的 Push / PR CI Typecheck 通过；新启用 `exactOptionalPropertyTypes`、`noImplicitOverride`、`noImplicitReturns`、`noPropertyAccessFromIndexSignature`、`verbatimModuleSyntax` 会暴露既有源码问题，必须逐项修复，不得删除规则或用 `any`、`@ts-ignore`、宽泛断言绕过。
- [ ] 确认 `pnpm typecheck:policy` 能正确发现当前所有配置，并通过负向测试验证：子模块不继承基线、显式关闭强制项、target 降级均必须失败。
- [ ] 当前仓库尚未形成 pnpm workspace packages/apps 结构；未来创建新模块时必须添加继承 `tsconfig.base.json` 的配置，CI policy 扫描负责防止遗漏。
- [ ] 通过最新 Typecheck 后继续 PostgreSQL 集成测试、Next.js build、Caddy 验证与 PR-Agent/ChatGPT 独立审查。配置变更提交不能继承旧 SHA 验收结果。

**放行原则：** 配置和策略脚本已落库不等于检查通过。必须在最新 HEAD 上通过 policy 自身、Typecheck、完整适用 CI 和独立审查，才能标记本批完成。PR #72 保持 Open / Draft / Unmerged。



## 74. PR-Agent 免费 Gemini 大差异分块与配额保护（2026-12-24）

### 74.1 故障证据与根因

- 验收基线 HEAD：`df1e416ccd6e7a7dc080a3d2d03fd18220d8ec62`；PR #72 当前仍为 Open / Draft / Unmerged。
- PR-Agent run [51543956475](https://github.com/lza/calendar/actions/runs/51543956475) 的完整 job log 显示：PR-Agent 0.51.0 成功读取 PR 差异，估算约 484,140 tokens；默认 `config.max_model_tokens=256000` 导致差异被裁剪；随后 Gemini `gemini-3.8-flash` 返回 HTTP 429，明确指出 Free Tier `generate_content` 输入 token/minute 上限为 250,000，最终未生成 review。
- 本次 PR 元数据为 179 个 changed files，不是 GitHub 3,000 文件上限。较早一次运行曾出现 changed-file inventory incomplete 提示，但它不是上述最新 run 的直接失败原因。
- 已核对 PR-Agent 官方 v0.51.0 tag 源码：`pr_reviewer.py` 启动分块时调用 `run_chunk_batch` 未显式关闭并发；`chunk_runner.py` 的默认 `parallel=True` 使用 `asyncio.gather`。因此仅启用 large-PR chunking 仍可能把多个 Gemini 请求并发发出，不能满足免费 TPM 限额要求。

### 74.2 本次配置与保护措施

- 将 `.pr_agent.toml` 的 `config.max_model_tokens` 限制为 100,000，降低单次请求输入预算。
- 在 `[pr_reviewer]` 启用 `enable_large_pr_chunking=true`，将 `max_number_of_calls` 上限设为 12，并显式启用 `enable_review_coverage_footer=true)。分块数量由真实 token 预算决定；12 是上限，不代表固定发出 12 次调用。
- 更新 `.github/workflows/pr-agent.yml`：在 PR-Agent 进程启动前通过 Python `sitecustomize` 对 v0.51.0 的 chunk runner 做运行时包装，强制串行执行；每个分块完成后，下一块至少等待 65 秒；遇到 HTTP 429 时等待 65 秒后仅额外重试一次。
- 增加运行前 preflight：在与正式 review 相同的容器镜像中验证补丁确实被 PR reviewer 导入，并用模拟请求检查串行顺序、65 秒间隔及 429 冷却重试；preflight 失败则不会启动正式审查。
- PR-Agent 镜像固定为本次已运行验证过的 `pragent/pr-agent:0.51.0-github_action@sha256:94c7134dc1d6addde4e3d62738d6076996e3cf0ef561fc5e15eb72d46667e2dd`。
- 保持 Gemini 3.8 Flash 免费模型、`fallback_models=[]`；不引入付费模型、不自动审批/合并/修改源代码。Review job timeout 调整为 30 分钟，以容纳串行分块和冷却等待。

### 74.3 验收状态与放行条件

- [ ] 新 HEAD 的 PR-Agent workflow preflight 通过，确认串行节流补丁已生效。
- [ ] PR-Agent 在新 HEAD 上成功生成最终 review，且 review 明确包含所有分块汇总。
- [ ] Review coverage footer 未报告遗漏/裁剪的源文件；如存在遗漏，必须查明并补齐，不能把部分审查视为成功。
- [ ] 读取完整 Gemini job log、PR 总结评论和所有行内 review；逐项分类并处理真实问题、误报、重复及信息性建议。
- [ ] ChatGPT 对应新 HEAD 继续独立复核；AI 审查成功不替代独立审查。
- [ ] PR #72 继续保持 Open / Draft / Unmerged。

**当前唯一优先任务：** 在新 HEAD 验证上述免费 Gemini 分块节流方案，并取得覆盖完整的 PR-Agent review。在此之前暂停 TypeScript 错误修复和阶段 4/5 的其他研发工作；只有 PR-Agent 审查成功且覆盖完整后，才恢复原定计划。


### 74.4 首轮 preflight 的发现与修正

- 新配置 HEAD 的 PR-Agent workflow runs [51545402287](https://github.com/lza/calendar/actions/runs/51545402287) 与 [51545601658](https://github.com/lza/calendar/actions/runs/51545601658) 均在正式 Gemini review 前失败；失败步骤是本地 preflight，正式审查步骤被正确跳过，没有发出 Gemini 审查请求。
- 两次日志均为 `ModuleNotFoundError: No module named 'pr_agent'`。第一次 preflight 直接使用镜像的 `python` 入口，第二次增加 `--workdir /app` 后仍失败。复核发现 workflow 设置的 `PYTHONPATH` 覆盖了镜像原有 Python 搜索路径；应用源码位于 `/app/pr_agent`，因此仅设置 runner 临时目录会使 Python 无法导入 PR-Agent。
- 本次修正为将自定义补丁目录与镜像应用根目录同时加入 `PYTHONPATH`（`/github/runner_temp/pr-agent-rate-limit:/app`），并保留 `--workdir /app`。preflight 将继续验证 sitecustomize 成功加载、reviewer 实际绑定到补丁函数，以及串行间隔和 429 冷却行为。
- 以上失败均发生在调用 Gemini 之前，未消耗本轮审查的 Gemini 请求额度。修正后的新 HEAD 仍须重新通过 preflight 和完整 PR-Agent review。


### 74.5 正式运行配置未生效的根因与 fail-closed 修正（2026-12-24）

- 最新验收 HEAD `7ac9f4a3d154db5d471db5fd2346691bc912fcc9` 的 PR-Agent run `51545787263`：容器内串行补丁 preflight 通过，但正式 review 日志仍明确显示 `max_model_tokens=256000`，PR 差异约 486,973 tokens 被裁剪，且没有出现真实 chunk-call 计数；Gemini 随后发生 Free Tier HTTP 429、HTTP 503 和请求超时。该次运行没有生成 PR summary 或 inline review。
- 核对官方 PR-Agent v0.51.0 源码：`pr_reviewer.py` 的分块入口读取 `pr_reviewer.enable_large_pr_chunking` 与 `max_number_of_calls`；token 预算读取 `config.max_model_tokens`。官方配置安全过滤允许根目录 `.pr_agent.toml` 设置这些配置，但 per-directory 配置对预算/分块参数有限制；仅看到仓库配置文件存在，不能证明最终运行值。
- 本次修正将四个有效值同时显式注入正式 Docker Action 与独立容器 preflight：`config.max_model_tokens=100000`、`pr_reviewer.enable_large_pr_chunking=true`、`pr_reviewer.max_number_of_calls=12`、`pr_reviewer.enable_review_coverage_footer=true`。免费 Gemini 模型及空 fallback 策略保持不变。
- preflight 现在不仅验证 sitecustomize 和串行节流模拟，还从 PR-Agent 的 `get_settings()` 读取最终有效配置；任一值不符合预期即非零退出，正式 Gemini 步骤不会启动。preflight 会打印上述非敏感有效配置值，便于对照正式运行日志。
- 这一改动仍需在新 HEAD 实际运行验证；在正式日志确认真实分块调用、每个分块均成功、完整覆盖 footer 无遗漏并生成 summary/inline review 之前，不得标记 PR-Agent 审查成功。
- Gemini Free Tier 的日配额、TPM、服务端 503 与超时仍属于外部服务限制；本方案只能降低单次输入与并发突发风险，不能保证免费额度或服务可用性。不得以缩小审查范围或付费模型 fallback 规避。


## 75. TypeScript 严格模式错误收敛（2026-12-24）

### 75.1 新 HEAD 的 CI 错误基线

- 基线 HEAD：`37c52b44d918435336e1e5ad03aabe00234a5ba5`。
- PR CI run：https://github.com/lza/calendar/actions/runs/51547585791；Typecheck job `159311904947` 失败，后续 PostgreSQL 集成测试和 Next.js production build 因 Typecheck 失败而跳过。
- 从完整 Typecheck 日志统计：133 项错误，其中 TS4111 122 项、TS2322 2 项、TS2379 5 项、TS2375 4 项。Migration/catalog 静态验证及 Caddy ingress 配置验证通过；不代表完整 CI 通过。
- TS4111 大部分来自 `process.env` 的索引签名访问，少量来自经过运行时 object guard 后的 `Record<string, unknown>` 动态数据。不得关闭 `noPropertyAccessFromIndexSignature`。
- 本轮先增加集中式 NodeJS.ProcessEnv 可选字符串声明，覆盖仓库当前读取的环境变量名。声明仅提供静态类型，不代表变量已设置或通过验证；所有安全敏感配置仍须保留现有 fail-closed / Zod / 配置校验逻辑。其余 Record 索引访问、exact optional property 和数据类型不匹配继续按调用点逐项修复。
- PR-Agent 免费 Gemini 审查本日暂停，不再发起新的审查运行；明日再尝试。当前已启动的 run 不作为本轮代码验收条件，除非其结果自然完成并可供读取。
- 当前修复提交后必须重新执行 Push / PR CI，以新 SHA 的 Typecheck 错误为准；Typecheck 通过后才运行真实 PostgreSQL tests 与 Next.js build。不得因历史日志或局部修复宣称通过。


### 75.2 PR-Agent 当日暂停策略

- 用户决定将 PR-Agent 免费 Gemini 完整审查暂停至次日，不在今日继续消耗免费配额。
- 已将自动 PR opened/reopened/ready_for_review/synchronize 触发改为仅接受有权限协作者在 PR 评论中显式发送 `/review`；CI 仍按原规则运行。次日可通过 PR #72 评论 `/review` 再次启动审查。
- 本次暂停不代表审查成功或失败结论改变；此前 run 的输出仍按其真实状态记录，PR #72 保持 Open / Draft / Unmerged。


### 75.3 第一批严格类型修复（2026-12-24）

已在当前分支提交以下修复，均保留严格编译选项：

- `5fed7664efd52b27aa8981added3a88f277a1d83`：新增 `types/environment.d.ts`，为项目实际读取的 NodeJS 环境变量提供可选字符串声明。声明不把缺失变量视为有效配置，不替代运行时 Zod/配置验证。
- `4c72c777ca4773628f95925b887bfc49d8a24aab`：暂时暂停 PR-Agent 自动触发，只保留有权限协作者显式评论 `/review` 的入口；CI 仍正常触发。次日可手动发起 Gemini review。
- `ff3551a615f9ccae45132c79b339cd653d83727a` 与 `92a430d3c9ab1c9fc1fa6c6b8a3b733088ab0ede`：修正动态 `Record<string, unknown>` 的属性访问为显式索引访问，并保持原有验证与日志脱敏逻辑。
- `8a17173579a7f816f3f20e831348c95ebd79893c`：修正法定假期规则/年度数据的可选字段表达，省略不存在的 `effectiveTo`，并在日历构建时不向可选参数传递显式 `undefined`。
- `edc18414678d2a161842f6822dc975100d77c113`：修正管理端历史详情可选字段类型；设备登记 API 和会话创建仅在值存在时传入可选字段。
- `5207fb473f42ea08f808e3acabb8e022125f05a7`：设备登记 Prisma 写入和中国节日 patch/create 采用显式字段映射，避免把 `undefined` 写入 Prisma 可选字段。
- 本次再修正自定义节日 PATCH 路由的可选字段归一化，避免把 Zod partial 输出中的 `undefined` 传入业务服务。
- 上述提交尚未以最终 HEAD 完成 Typecheck 验收。此前多个 CI run 因后续提交到达而被取消，不得当作失败修复的最终验收；以最后一个提交触发的完整 CI 为准。


### 75.4 严格类型修复首轮 CI 验收（2026-12-24）

- 验收 HEAD：`45a4221452d6ecdfcd948259946121695d743bff`。
- Push CI run：https://github.com/lza/calendar/actions/runs/51549636472，结论 `success`。
- Pull request CI run：https://github.com/lza/calendar/actions/runs/51549644110，结论 `success`；该 run 对应最新 PR HEAD。
- 独立 PostgreSQL migration validation：成功。空数据库完整 migration、静态数据库策略检查、无物理外键与用户触发器检查均成功。
- 主 CI job：成功。Caddy ingress 配置验证、严格 Typecheck、隔离 PostgreSQL migration、静态数据库策略、无物理外键与用户触发器检查、Unit and PostgreSQL integration tests、Next.js production build 全部步骤成功。
- 本轮 Typecheck 已在最终 HEAD 成功，第一批严格类型修复通过 CI 验证；旧 HEAD 的 133 项错误不再作为当前错误基线。
- OCI 发布和手动镜像验证两个 job 均按研发阶段策略 `skipped`，不属于失败，也不代表镜像已构建或验证。
- PR-Agent Gemini job 按用户决定 `skipped`，不代表审查成功；后续须在用户决定恢复时通过有权限协作者评论 `/review` 手动启动。
- PR #72 当前仍为 Open / Draft / Unmerged，head 为上述 SHA，base 为 `feat/auth-key-infrastructure`。
- 下一步：进入严格工程质量门禁的下一批审计，先盘点全仓 `any` / 类型逃逸、API Zod 边界、事务内网络 I/O、ESLint/Prettier 和覆盖率硬门禁的现状；逐项补齐并为每个新 HEAD 运行完整 Push + PR CI。不得将本轮 CI 通过等同于阶段 4/5 全部验收完成。


## 76. Push / PR CI 可复用工作流拆分（2026-12-24）

### 76.1 重构目标与边界

- 已核实原先并不存在两份重复 CI YAML：`.github/workflows/ci-cd.yml` 同时监听 `push` 与 `pull_request`，两个事件分别产生 Actions run，但执行的是同一份工作流定义。
- 按用户确认，将公共质量检查抽取为 `.github/workflows/ci-checks.yml`，仅通过 `workflow_call` 暴露；Push 和 PR 分别使用轻量 caller workflow 调用同一套检查。
- Push 入口保留分支/tag push 与手动 `workflow_dispatch`；PR 入口保留 opened/synchronize/reopened/ready_for_review 触发类型。
- 公共工作流保留独立 PostgreSQL 空库 Migration/catalog job，以及 Caddy 配置验证、严格 Typecheck、隔离 PostgreSQL Migration、静态数据库策略、无物理 FK/用户 Trigger 检查、Unit/PostgreSQL integration tests 和 Next.js production build。
- OCI 手动验证与 tag 发布保留在 Push caller，权限仅在对应发布 job 提升；公共检查及 PR caller 均仅需 `contents: read`。普通 Push/PR 不构建 OCI 镜像。
- 两个 caller 保持原工作流显示名称 `CI and OCI Release`，以降低 Required Status Checks 名称变化风险；仍须在新 HEAD 实际检查 GitHub 生成的 check contexts，并确认 Branch Protection Required Status Checks 未失效。

### 76.2 当前实现与验收

- [x] 在一个 Git tree commit 中新增公共 reusable workflow、Push caller、PR caller，并删除旧的双事件 `ci-cd.yml`，避免中间态提交触发不完整 CI。
- [ ] YAML / GitHub Actions workflow_call 结构验证通过。
- [ ] 新 HEAD 的 Push caller 完整调用公共 workflow 并通过。
- [ ] 新 HEAD 的 PR caller 完整调用公共 workflow 并通过。
- [ ] 检查 Push 与 PR 的实际 job/check 名称及 Branch Protection Required Status Checks 兼容性。
- [ ] 验证 OCI 手动 Build 与 tag 发布逻辑保留且权限未扩散；本研发阶段不主动触发 OCI 构建或发布。
- [ ] PR #72 保持 Open / Draft / Unmerged。

**放行原则：** 只有当前最终 HEAD 的 Push 与 PR 两个入口都成功、公共 reusable workflow 的全部必需 job 成功、且 Branch Protection 检查上下文得到确认，才能关闭本项。PR-Agent 按用户暂停策略继续 skipped，不作为 CI 质量门禁成功的替代证据。

## 77. Push / PR 同一提交去重执行（2026-12-24）

### 77.1 执行策略

- 用户进一步明确要求：Push 和 PR 入口可以保留，但同一分支已有开放 PR 时，完整质量检查只能执行一次，避免重复创建 PostgreSQL 服务、安装依赖、Typecheck、测试和 Next.js Build。
- 采用 PR 优先策略：开放 PR 的 head 分支由 PR workflow 负责唯一完整 CI；Push workflow 在质量检查前查询该分支是否已有开放 PR，若存在则跳过 reusable quality workflow。
- 没有开放 PR 的普通分支 Push 仍执行完整 CI；Tag Push 与 workflow_dispatch 仍执行完整 CI，并保留原有手动 OCI 验证/tag 发布边界。
- PR caller 保持 pull_request 触发并完整执行公共 reusable workflow，确保检查针对 GitHub PR 事件的提交/合并上下文执行，避免依赖 Push 检查能否覆盖 PR merge ref 的不确定性。
- Push 的 PR 检测仅授予 contents: read 与 pull-requests: read；公共 reusable workflow 仍为 contents: read。PR 工作流不获取额外写权限。
- 如果先 Push、后创建 PR，Push 可能已经启动一次完整 CI，随后 PR opened 事件还会再运行一次；这是两个事件之间不可避免的首次交接重叠。PR 创建后的后续 Push/synchronize 将由 PR workflow 独占完整 CI。
- 对同一分支存在多个开放 PR 的非常规情形，每个 PR 仍需各自验证其 PR merge ref；Push 只在发现至少一个开放 PR 时跳过。

### 77.2 实施与验收

- [x] Push workflow 增加开放 PR 检测步骤，查询当前仓库中 head owner/ref 对应的开放 PR。
- [x] 检测到开放 PR 时，Push caller 跳过完整 reusable quality workflow；PR caller 继续执行。
- [x] 无开放 PR、Tag Push 和 workflow_dispatch 保持完整质量检查。
- [x] HEAD `b13974cb7d44cd70e65c4f02fa79e0cbc9f2502c` 的 Push CI run `51553272820` 成功：开放 PR 检测成功，quality、手动 OCI 验证和 tag 发布 job 均按策略跳过。
- [x] 同一 HEAD 的 PR CI run `51553288930` 成功：PR caller 完整执行公共 reusable workflow；独立 PostgreSQL migration validation 与主质量门禁全部成功。
- [ ] 确认 PR Required Status Checks 仍由 PR reusable workflow 的检查上下文满足。实际新 check contexts 已带 reusable caller 前缀，详见 77.3；当前连接无法读取 Branch Protection 配置，不能宣称已验证。
- [x] 静态检查 Push YAML：无开放 PR 的普通分支 Push 会执行 quality；Tag Push 与 workflow_dispatch 不会被开放 PR 检测误跳过；OCI 手动验证仍需 workflow_dispatch 显式勾选，tag 发布仍仅由 v* tag 触发。本研发阶段未实际构建/发布 OCI 镜像。
- [x] PR #72 仍保持 Open / Draft / Unmerged。

### 77.3 实际 Check Run 名称与 Branch Protection 待核对

- 新 reusable workflow 在 GitHub 实际生成的两个必需 job context 为：
  - `Shared CI quality gates / Independent PostgreSQL migration validation`
  - `Shared CI quality gates / Typecheck, PostgreSQL tests, build and container`
- 旧工作流的 Required Status Checks 曾配置为不带 `Shared CI quality gates /` 前缀的名称。Reusable workflow 引入后，名称发生变化；不能假定旧 Required Status Checks 会自动匹配新 context。
- 当前 GitHub 连接读取 branch protection endpoint 返回 403，无法直接核实规则是否已更新。用户需在 GitHub 仓库 Settings → Branches → 对应规则 → Require status checks 中，确认必需检查精确对应上述两个新名称；移除不再产生的旧名称。不要把 Push 检测 job 或 PR-Agent skipped 项设为必需检查。
- 在该设置核实前，CI 质量门禁本身虽已通过，但第 76/77 项的 Branch Protection 兼容性仍未关闭。

**放行原则：** 以最新 HEAD 的真实 Push/PR run、job/step 结论及 PR 合并门禁状态为准。Push job 被预期跳过不算失败；PR 必需质量门禁必须完整成功。

## 78. 阶段 4/5 工程质量门禁：TypeScript 逃逸点盘点与严格门禁（2026-12-24）

### 78.1 本轮代码基线复核

- 当前分支 HEAD：`0de354d602156349bd5ed09abc7f362531a8665b`；PR #72 保持 Open / Draft / Unmerged。
- Ruleset `protect-integration-branch` 已恢复为 Active，作用于 `feat/auth-key-infrastructure`；Required Status Checks 已精确匹配两个 reusable workflow job context。
- 认证设备登记已有 start/finish HTTP routes；finish 在单一 PostgreSQL 事务内消费 challenge、创建 AuthDevice、绑定 AuthSession 并写审计，且已有并发、重放、跨用户/会话、失效版本、审计失败回滚测试。
- 设备撤销、Session 撤销和 OPAQUE recovery completion 已显式失效其关联的 SecureChannel / RecoveryChallenge / DeviceEnrollmentChallenge。设备登记与撤销不能再按“完全没有生产入口”描述。
- KEK 轮换仍未形成生产轮换流程：当前只有 `startAuthKeyRotation` 的意图创建服务；轮换 runbook 明确禁止对真实密钥执行未完成的 prepare/switch/rewrap/retire。SecureChannel 的实际持久化 envelope 写入/读取和完整 KEK 引用扫描也尚未实现。不得为了关闭阶段 4/5 而提前开放密钥轮换或 SecureChannel 写入入口。

### 78.2 TypeScript 逃逸点盘点工具

- [x] 新增 `scripts/audit-typescript-safety.ts`：使用 TypeScript AST 盘点显式 `any` 与 `as any` / 类型断言为 any；使用 TypeScript scanner 识别 `@ts-ignore`、`@ts-nocheck`、`@ts-expect-error` 和 ESLint disable 注释。
- [x] 扫描范围覆盖仓库内 TS/TSX/MTS/CTS 源码；排除 node_modules、生成目录、构建产物和 Next.js 自动生成文件。
- [x] 默认 report-only，输出文件、行号、类别与数量；`--strict` 模式在存在任何逃逸项时失败。
- [x] 新增 `pnpm audit:types`，并在共享 CI 中以 `pnpm audit:types -- --strict` 强制执行，位于 Typecheck 之后。
- [x] HEAD `624e38aacc80bc1a2f6f5ab612bcf0f46331b5b1` 的 PR CI 实际扫描 161 个 TypeScript 源文件，报告 0 项 findings；完整日志确认不是仅看 job 成功状态。
- [x] 基线为 0 项 findings，无需批量修改现有业务代码；本轮补充 AST 与注释指令负向测试，覆盖显式 any、as any、泛型 any、TS suppression、ESLint suppression，并验证字符串/普通注释不误报。
- [x] 将扫描器拆出可测试的 `findTypeScriptSafetyFindings`，新增 `tests/audit-typescript-safety.test.ts` 并纳入 unit test；HEAD `0de354d602156349bd5ed09abc7f362531a8665b` 的 Push 与 PR CI 均已通过严格门禁。

### 78.3 下一顺序

1. 先从最新 CI 读取全仓 TypeScript 逃逸点 inventory，分类真实使用、测试断言、第三方边界和可移除 suppression。
2. 修复显式 any 与不必要断言，保留运行时校验；对外部数据使用 unknown + Zod。
3. 审计 API 路由的 Zod 边界和事务内网络 I/O，再建立相应静态/测试门禁。
4. 检查 ESLint/typed linting 与覆盖率硬门禁现状；先建立可信报告，再逐步变成 required gate。
5. 阶段 4/5 的逻辑引用读写、目录/孤儿引用核验继续单独验收；本轮 inventory 不代表阶段关闭。

**放行原则：** 先取得完整扫描证据，再按真实问题修复；每个新 HEAD 必须通过 Push 与 PR CI。PR #72 保持 Open / Draft / Unmerged。


## 79. API Zod 边界审计：管理接口首批修复（2026-12-24）

### 79.1 审计范围与发现

- 已对仓库 31 个 `app/api/**/route.ts` 路由逐项核对请求体、路径参数、查询参数和外部数据入口。
- 已确认登录、注册、密码修改/重置、个人资料、日历设置、自定义节日、OPAQUE 注册/登录/恢复、恢复码等主要接口已有 Zod 或专用有界解析器；设备/登出等无请求体路由需结合方法语义核对，不以“没有 zod 字样”直接判定缺陷。
- 首批明确缺口：年度调休与法定规则版本 PATCH 使用手写对象检查及 `as Record<string, unknown>`；两类版本 ID 未在路由边界验证；中国节日管理 GET 对分页参数采用静默回退；中国节日 PATCH 对状态字段使用手写检查和类型断言，路径 ID 未验证。
- 本轮不把文件上传的 FormData 误判为 JSON：头像上传采用有界 FormData 读取器，后续需单独核对 MIME、文件大小、文件签名和未知字段策略。

### 79.2 首批修复

- [x] 新增 `lib/schemas/admin-api.ts`：严格管理状态更新 schema、UUID 路径 ID schema、中国节日管理列表查询 schema。
- [x] 年度调休版本和法定规则版本 PATCH 改用 strict Zod schema，拒绝错误类型及额外字段；PATCH/DELETE 均验证 UUID ID。
- [x] 中国节日管理列表验证 page/pageSize/search，非法值明确返回 422，不再静默回退；重复 query key 返回 400。
- [x] 中国节日 PATCH 状态更新改用 strict Zod schema，移除 `as boolean`；PATCH/DELETE 验证 UUID ID。
- [x] 新增 `tests/admin-api-schemas.test.ts`，覆盖严格字段、布尔类型、UUID、分页边界、默认值、搜索长度和非法查询值。
- [ ] 当前新 HEAD 的 Push / PR CI 尚待完成；通过前不关闭本节。

### 79.3 后续审计

1. 核对其余 API 路由中的表单上传、URL 参数、动态路径、第三方回调与数据库 JSON 读取边界。
2. 对管理导入、批量变更及高风险写接口补充路由级集成测试，验证 400/413/422、未授权和未知字段行为。
3. 完成全路由清单及覆盖证据后，再审计事务内网络 I/O；不得在同一事务/锁持有期间执行外部 HTTP 或邮件发送。

**放行原则：** 不以 schema 文件存在作为路由边界合格证据；每个输入源均须在进入业务逻辑前被验证，且错误路径有测试。每个新 HEAD 必须通过 Push 与 PR CI，PR #72 保持 Open / Draft / Unmerged。


## 6.14 管理 API 严格 Zod 边界与头像 FormData 白名单（2026-12-24）

**开始时基线与 CI**
- HEAD：`872b771f12906795583f0f1dfc3cabda36e8e189`；PR #72 Open / Draft / Unmerged。
- Push run [51559074732](https://github.com/lza/calendar/actions/runs/51559074732)：completed / success；检测到已有开放 PR 后按去重策略跳过 Shared CI。
- PR run [51559084375](https://github.com/lza/calendar/actions/runs/51559084375)：completed / success。
- PR 两个必需 jobs 均通过：Independent PostgreSQL migration validation；Typecheck, PostgreSQL tests, build and container。Migration、静态 DB policy、无物理 FK/用户 Trigger catalog、Typecheck、TypeScript safety、隔离 PostgreSQL tests、Next.js production build 全部通过。

**本轮代码修复**
- 新增 `lib/security/avatar-form-data.ts`，把头像 multipart 表单字段收敛为严格白名单：只接受且必须恰好包含一个 `avatar` File。
- 明确拒绝重复 `avatar`、未知字段、缺失字段和非 File 值；不再通过 `form.get("avatar")` 隐式接受重复值或忽略额外字段。
- `app/api/account/avatar/route.ts` 在有界 `readLimitedFormData` 成功后调用该解析器，再进行文件大小、图片 magic bytes 和数据库写入校验。
- 新增 `tests/avatar-form-data.test.ts`，覆盖唯一合法 File、缺失、重复字段、未知字段及非 File 输入。
- 将新测试纳入 `test:unit`。
- 保留现有有界 multipart 读取、2 MiB 文件上限、请求总大小限制、IP/user 限流及 PNG/JPEG/WebP magic-byte 验证。

**安全边界**
- 本轮仅收紧头像上传的 FormData 字段边界，不改变图片格式、大小限制、存储模型或用户授权语义。
- 未修改 Schema、Migration、历史 Migration 或生产数据库；未部署、未发布 OCI Release。
- PR #72 继续 Open / Draft / Unmerged。

**本轮提交与验收**
- 代码与本台账更新在同一提交；提交后必须针对新 HEAD 分别核对 Push / PR workflow。不得沿用 `872b771f` 的 CI 结果作为新 HEAD 验收证据。
- 本轮未声称执行本地 pnpm 测试；以 GitHub Actions 对新 HEAD 的结果为准。

**阶段 4 当前状态**
- API 请求体审计已进入字段白名单与严格结构校验阶段；管理 API active PATCH、ChinaFestival 列表查询和头像 multipart 字段边界已有严格解析器。
- 尚未关闭：剩余 API path/query/body 的逐端点映射、对象级/字段级授权矩阵、Server Action 与后台任务审计、事务锁图与失败回滚测试、目录/孤儿引用核验。
- 阶段 5 仍需研发/测试数据库 Migration 与 catalog/业务回归验收；生产迁移仍统一留到阶段 10。

**下一步**
1. 核对本提交新 HEAD 的 Push / PR CI；失败优先修复。
2. 继续盘点 Admin imports 的文件上传与 YAML parsed output 边界，验证大小、字段、解析 schema 和错误语义。
3. 完成 OPAQUE recovery/email endpoints 的 Base64、JSON、token 与状态输入边界逐项对照。
4. 补齐 Route Handler path/query/body 与测试证据矩阵，再进入剩余事务与逻辑引用审计。


## 6.15 阶段 4 管理员 YAML 导入解析器负向测试（2026-12-24）

**开始时基线**
- HEAD：`77816a9cde7695f480a9ec81956966197ea4ad3a`；PR #72 Open / Draft / Unmerged。
- Push run `51559719710`：completed / success（检测到开放 PR，Shared CI 按去重策略 skipped）。
- PR run `51559728966`：completed / success。独立 PostgreSQL Migration validation 与 Typecheck / PostgreSQL tests / Next.js production build 主质量 job 均 success。
- 上一轮头像 FormData 严格白名单修复已通过新 HEAD 的 Push / PR 验收。

**本轮实现**
- 新增 `tests/holiday-import.test.ts`，直接调用 `parseAnnualScheduleYaml` 与 `parseStatutoryRulesYaml`，覆盖解析器实际执行路径。
- 年度安排测试覆盖：合法文件、畸形 YAML、重复 mapping key、顶层未知字段、无效日期、跨年份、倒置/重叠放假区间、重复补班日期、补班与假期重叠。
- 法定规则测试覆盖：合法文件、畸形 YAML、重复 key、未知字段、重复规则 ID、不存在的公历日期、生效区间倒置、部分公民规则缺少 beneficiary。
- 将测试加入 `package.json` 的 `test:unit`，不改变现有运行方式。
- 不修改导入器生产逻辑、Schema、数据库或 Migration；只增加测试覆盖。

**验收**
- 新 HEAD 必须独立通过 Push / PR CI；旧 HEAD `77816a9c` 的成功结果不构成本轮代码验收。
- 未声称执行本地 pnpm 测试；由 GitHub Actions 对新 HEAD 执行。
- PR #72 保持 Open / Draft / Unmerged；未执行生产数据库操作。

**下一步**
1. 检查本轮新 HEAD 的 Push / PR workflow 全部 jobs；若测试失败，先定位测试 fixture/Schema 行为并修复。
2. 通过后继续审计 OPAQUE recovery/email 路由的 token、Base64、JSON、状态与重放边界。
3. 随后补齐完整 API path/query/body/对象级授权矩阵及对应负向测试。


## 6.16 YAML 导入解析器负向测试 fixture 修复（2026-12-24）

**CI 失败定位**
- HEAD：`49e06eb12c69781e176f9e48c5211e773398b60a`；PR #72 保持 Open / Draft / Unmerged。
- Push run `51560520449`：completed / success（开放 PR 检测后按策略跳过 Shared CI）。
- PR run [51560527859](https://github.com/lza/calendar/actions/runs/51560527859)：completed / failure。
- 独立 PostgreSQL Migration validation job 成功；主质量 job 的 Typecheck、TypeScript safety、Migration、静态 DB policy、无物理 FK/Trigger catalog 均成功；失败发生在 Unit and PostgreSQL integration tests，导致后续 Next.js production build 按依赖关系 skipped。
- 4 个失败断言均为 `AssertionError: Missing expected exception`，定位到 `tests/holiday-import.test.ts` 的年度安排重叠区间、重复补班日期、法定规则重复键/未知字段、生效区间/beneficiary 测试。
- 根因确认：测试源码的若干 `replace()` 搜索/替换字符串使用了双重转义的 `\\\\n`，实际匹配的是字面反斜杠+n，而 YAML fixture 含真实换行，导致负向 fixture 没有被修改。另一个公历日期测试仅把 1 月 1 日改为 1 月 30 日，仍是合法日期，测试本身也不正确。

**本轮修复**
- 将 fixture 替换中的双重转义统一修正为正确的换行转义。
- 将不可能日期测试改为同时把首条规则的月份/日期改为 2 月 30 日，确保测试的是不存在的公历日期。
- 不修改 `lib/server/holiday-import.ts`、业务 schema、Migration 或生产逻辑；修复仅限测试 fixture。
- 重新运行当前 HEAD 的 Push / PR CI；只有两个必需 job 全部成功才恢复后续审计。

**阶段状态**
- 阶段 4 继续进行中；阶段 5 研发/测试 Migration 与 catalog/业务回归验收尚未关闭。
- PR #72 继续 Open / Draft / Unmerged；未执行合并、生产数据库操作或 OCI 构建/发布。


## 6.17 法定规则无效日期测试 fixture 精确修复（2026-12-24）

**CI 结果与根因**
- HEAD：`f9210fdc6574e2854ec520ffef24421e0f074064`。
- PR CI [51561628111](https://github.com/lza/calendar/actions/runs/51561628111)：独立 PostgreSQL Migration validation 成功；主质量 job 中 Typecheck、TypeScript safety、Migration、静态 DB policy、无物理 FK/Trigger catalog 均成功；92 项测试中 91 项通过，唯一失败位于 `tests/holiday-import.test.ts` 的无效公历日期断言。
- 失败原因：该断言的搜索字符串仍写成字面 `\\n`（反斜杠+n），没有匹配 YAML 文本中的实际换行，因此 fixture 未改变；这不是生产解析器缺陷。

**修复**
- 仅将无效日期测试的搜索/替换模板改为真实换行转义：匹配首条规则的 `month: 1` + 换行 + `day: 1`，替换为 `month: 2` + 换行 + `day: 30`。
- 不修改解析器、schema、业务逻辑或数据库结构。
- 推送后重新执行当前 HEAD 的 Push / PR CI；待两项必需 job 全部成功后才继续审计。

**阶段状态**
- 阶段 4 应用层完整性审计继续进行；阶段 5 仍处于研发测试验收。
- PR #72 维持 Open / Draft / Unmerged。


## 6.18 CI PostgreSQL 服务镜像切换 Alpine（2026-12-24）

**变更背景**
- 检查共享工作流 `.github/workflows/ci-checks.yml`：Migration validation 与主 CI job 原先均使用官方 `postgres:16`，不是 Alpine 变体。
- 两处均为 GitHub Actions service container；它们分别承担空库 Migration 验证和隔离 PostgreSQL 集成测试。

**本轮调整**
- [x] 将两个 service image 统一切换为官方 `postgres:16-alpine`。
- [x] 保持 PostgreSQL 主版本 16、POSTGRES_DB / USER / PASSWORD、端口映射、`pg_isready` 健康检查、Migration 与测试命令不变。
- [x] 不触碰本地 PostgreSQL 开发流程、Docker Compose、应用运行时镜像或 OCI 发布策略。
- [x] 新 HEAD 17d2f73fb45cf349849e57534837450e350f36fa 的 PR CI [51563299033](https://github.com/lza/calendar/actions/runs/51563299033) 两个必需 jobs 均 completed / success；两个 job 的 Initialize containers、PostgreSQL Migration/集成测试、静态策略、TypeScript safety 与 Next.js production build 均成功。
- [x] 同一 HEAD Push run [51563295065](https://github.com/lza/calendar/actions/runs/51563295065) completed / success；检测到开放 PR 后按去重策略跳过完整 Shared CI。
- [ ] 比较新旧 CI 中 Initialize containers 的精确耗时；当前 GitHub 连接返回的 job/step 结果不包含 started_at / completed_at 时间戳，暂时无法量化加速幅度。镜像更小不等于容器初始化必然更快，后续可从 Actions UI 对比。

**当前基线与状态**
- 变更父提交：`d23eae0d72c56facd8d20d5b561b94fe97ee6e68`。
- 父提交 PR CI [51562220524](https://github.com/lza/calendar/actions/runs/51562220524)：两个必需 job 均 completed / success。
- 父提交 Push run [51562211866](https://github.com/lza/calendar/actions/runs/51562211866)：开放 PR 检测成功，按去重策略跳过 Shared CI；OCI 发布/手动验证按研发阶段策略 skipped。
- PR #72 保持 Open / Draft / Unmerged；本轮不合并、不改变 PR 状态。

## 6.19 OPAQUE recovery 输入边界与事务语义审计（2026-12-24）

**审计基线**
- 审计开始基线 HEAD：17d2f73fb45cf349849e57534837450e350f36fa；修复提交 HEAD：`a63a610236d6c2ae66b317460bf12468e23270cf`；PR #72 Open / Draft / Unmerged。
- Alpine PostgreSQL 新镜像已通过 Push / PR CI；PR run [51563299033](https://github.com/lza/calendar/actions/runs/51563299033) 两个必需 jobs 均 success。Base64 parser/test 修复的 Push run [51564115412](https://github.com/lza/calendar/actions/runs/51564115412) 与 PR run [51564123853](https://github.com/lza/calendar/actions/runs/51564123853) 均 completed / success。PR 的两个必需 jobs：Independent PostgreSQL migration validation、Typecheck / PostgreSQL tests / build and container 均成功。
- 审计对象包括 recovery start、email confirm、recovery-code verify、registration start/finish、受限 JSON 读取器及其数据库领域服务/集成测试。

**已确认的边界与事务性质**
- [x] Recovery start：邮箱输入使用 strict Zod、规范化大小写/空格、254 字符上限；IP 与邮箱双重限流；响应对未知/旧式/OPAQUE 账号保持统一；异步邮件发送不在请求事务内执行。
- [x] Email confirmation：token 为 32 随机字节的十六进制表示；数据库仅保存带域分隔前缀的 SHA-256 digest；邮件 token 放 URL fragment；确认事务按 User → UserCredential → Recovery → Token 锁顺序复核 owner、credentialVersion、状态与期限，条件更新保证单次消费；只推进到 EMAIL_VERIFIED，不创建 Session。
- [x] Recovery code：HTTP 不接受 userId/credentialVersion；只接受 recoveryId 与有界 code；服务端先解析事务 owner，再在事务内按 User → UserCredential → Recovery → RecoveryCode 锁顺序重新校验；恢复码消费、状态推进和审计同一事务提交。
- [x] Registration start：recoveryId UUID、registrationRequest canonical Base64 与长度限制；IP / recovery transaction 双重限流；领域服务要求 FACTOR_VERIFIED、当前 credentialVersion、未过期，并将旧挑战单次失效后签发 5 分钟新挑战。
- [x] Registration finish：challengeId UUID、strict body、40 KiB 请求体限制、Base64 字符串上限与解码后 16 KiB 上限；完成服务在同一 PostgreSQL 事务中重新校验 challenge、恢复状态、因子验证和 credentialVersion，原子更新凭据版本并撤销旧 Session、Device、SecureChannel、Enrollment/Recovery challenge、登录/注册状态、恢复码及密码重置 token；审计失败会回滚全部变更，不签发新 Session。
- [x] readLimitedJson 对声明长度和流式实际字节数双重限额，UTF-8 fatal decode，拒绝畸形 JSON，并在成功/失败后清零缓冲区；已有超限、无效 UTF-8、畸形 JSON、流读取失败测试。
- [x] 现有集成测试覆盖 email token digest-only、单次消费、过期/版本失效、并发 winner；恢复码单次消费；注册挑战 owner/version/expiry、重复 start、并发；恢复完成原子撤权、并发 single-winner、锁顺序和审计/Session 写入失败回滚。

**本轮发现并修复**
- [x] isCanonicalBase64 原先会把标准 Base64 与 URL-safe Base64 字符统一归一化，因此单个输入中混用两套专用字符（例如 +_8 或 -/8）也可能通过规范化检查。虽然解码结果仍可确定，但与“只接受一种规范字母表”的严格边界意图不一致。
- [x] 解析器现在明确拒绝同一编码中同时出现标准专用字符 + / 与 URL-safe 专用字符 - _；仍接受标准或 URL-safe 单一字母表的 canonical 编码。
- [x] tests/read-limited-json.test.ts 增加标准、URL-safe 与混合字母表回归用例。
- [x] parser/test 修改已提交至 `a63a610236d6c2ae66b317460bf12468e23270cf` 并推送；Push run [51564115412](https://github.com/lza/calendar/actions/runs/51564115412) completed / success，PR run [51564123853](https://github.com/lza/calendar/actions/runs/51564123853) completed / success，两个必需 jobs 均通过。代码与 CI 验收完成。

**尚未关闭的审计项**
- [ ] 为 recovery HTTP Route Handler 补齐路由级集成测试：开关关闭、Content-Length / streamed 413、JSON 400、Zod 422、rate-limit 429、状态冲突 409、服务故障 503、Cache-Control no-store，以及恢复完成不创建 cookie/session。
- [ ] 进一步验证日志对 token、digest、恢复码、registrationRecord、邮箱和 SQL 参数无泄露；尤其检查 Next.js after() SMTP 错误与数据库异常边界。
- [ ] 复核 recovery registration start 在 OPAQUE response 生成失败时已落库挑战的清理语义；当前挑战有短期限且可被下一次 start 失效，但应明确失败清理/重试策略。
- [ ] 量化 Alpine 镜像切换前后的 Initialize containers 用时；当前工具响应没有 step timestamps，不能声称已测得加速。

**阶段状态与下一步**
- 阶段 4 仍进行中：本轮完成 recovery service 的静态事务/输入边界审计，并收紧 Base64 字母表一致性；尚未完成 Route Handler 级测试、全 API 授权矩阵和事务内网络 I/O 全仓审计。
- 阶段 5 仍待研发/测试 Migration 与 catalog/业务回归验收；生产数据迁移继续留到阶段 10。
- Base64 parser/test 代码及 CI 验收已完成；静态 service/transaction 审计已完成，但不代表 Route Handler 行为测试完成。
- 下一步补 recovery Route Handler 集成测试；PR #72 始终保持 Open / Draft / Unmerged。


## 6.20 OPAQUE recovery Base64 修复 CI 验收与后续路由测试（2026-12-24）

**本轮进展**
- 最新代码 HEAD `a63a610236d6c2ae66b317460bf12468e23270cf` 的 Push run [51564115412](https://github.com/lza/calendar/actions/runs/51564115412) completed / success；因存在开放 PR，按 Push/PR 去重策略跳过重复 Shared CI。
- 同一 HEAD 的 PR run [51564123853](https://github.com/lza/calendar/actions/runs/51564123853) completed / success。两个 required jobs 均成功：
  - Independent PostgreSQL migration validation：空库 Migration、静态 DB policy、PostgreSQL catalog 无物理 FK / 用户 Trigger。
  - Typecheck, PostgreSQL tests, build and container：Caddy ingress 配置验证、Typecheck、TypeScript safety、隔离 PostgreSQL Migration、静态 DB policy、catalog、Unit / PostgreSQL integration tests、Next.js production build。
- 因此第 6.19 节的 Base64 字母表一致性修复及回归测试已完成代码提交与 CI 验收；不能再描述为“尚未提交”或“待 CI”。

**当前审计边界**
- OPAQUE recovery service / transaction 静态审计已完成一轮；Base64 parser 单元测试已由新 HEAD 的完整 CI 覆盖。
- Recovery HTTP Route Handler 级集成测试尚未完成，特别是开关关闭、413、400、422、429、409、503、no-store 和恢复完成不创建 cookie/session。
- 日志脱敏、after() 邮件异常边界，以及 registration start 在 OPAQUE response 生成失败后的挑战清理/重试语义仍待审计。

**阶段状态**
- 阶段 4：继续进行中；不得将 service 静态审计等同于所有 API 路由、授权矩阵和事务内网络 I/O 审计完成。
- 阶段 5：继续等待研发/测试 Migration 与 catalog / 业务回归验收收尾；生产数据迁移不属于当前阻塞条件，统一留到阶段 10。
- PR #72 继续 Open / Draft / Unmerged；不合并、不改变 PR 状态。

**下一步**
1. 补齐 OPAQUE recovery Route Handler 集成测试并覆盖成功、输入错误、限流、状态冲突、服务故障与响应头/Session 副作用。
2. 审计 token / digest / recovery code / registrationRecord / email 的日志泄露风险及 Next.js after() 异常处理。
3. 复核 registration start 在 OPAQUE response 生成失败时的 challenge 清理与安全重试策略。
4. 每个新 HEAD 独立通过 Push / PR CI 后，再继续阶段 4 API 授权矩阵与阶段 5 数据库验收。


## 6.21 Prisma → Drizzle ORM 全项目迁移启动（2026-12-24）

**用户决策与当前基线**
- 用户决定将项目 ORM 从 Prisma 全面迁移至 Drizzle ORM，并采用 drizzle-zod 自动推导数据库表级校验 Schema；普通 PostgreSQL integration tests 希望每个用例结束自动 rollback，以降低测试执行时间。
- 当前基线 HEAD：5174679402c09a662d1c7a42e2eec2652ac54d46。该 HEAD 的 Push run [51565454945](https://github.com/lza/calendar/actions/runs/51565454945) success；PR run [51565461167](https://github.com/lza/calendar/actions/runs/51565461167) completed / success，两个 required jobs 均成功。
- PR #72 保持 Open / Draft / Unmerged。本轮创建独立迁移分支 feat/drizzle-migration，不修改 PR #72 的代码或状态。

**仓库盘点**
- Prisma schema 包含 24 models、10 enums；现有 Prisma SQL migration 共 28 个。
- app / lib / scripts / tests 下约 152 个 TypeScript / TSX 文件。
- lib/prisma.ts 已经使用 node-postgres Pool（连接池 max 3–5），因此 Drizzle 迁移可沿用 pg Pool，避免同时更换驱动和连接池。
- 当前业务事务依赖 interactive transaction、参数化 raw SQL、FOR UPDATE、CTE、条件 UPDATE、数据库时钟、显式锁顺序和原子回滚。
- 当前集成测试使用独立 PrismaClient、fixture 与 finally cleanup；并发测试依赖真实独立事务，不能全部塞进同一外层事务。
- 当前 CI 的 Migration validation 与主质量 job 顺序执行，分别安装依赖和启动 PostgreSQL service；主 job 还会再次 apply migrations。这是需要同步优化的重复成本。

**迁移计划**
- 新增 docs/DRIZZLE-MIGRATION-PLAN.md，定义 D0–D5 阶段、Schema parity、旧 migration 保留、Drizzle baseline、查询迁移顺序、测试 rollback 策略、CI 合并优化及完成验收标准。
- 技术选型暂定稳定 Drizzle ORM 0.45.x + drizzle-kit + 支持 Zod 4 的稳定 drizzle-zod 版本；不采用 Drizzle 1.0 RC，避免引入 migration engine breaking changes。
- drizzle-zod 负责表级 select / insert / update schema 推导；HTTP API 继续使用独立严格 Zod DTO，不能把数据库表结构直接暴露给客户端。
- 28 个旧 Prisma migrations 作为只读历史档案保留，不修改历史文件；新空库将由 Drizzle baseline 初始化，后续只执行 Drizzle 生成并审阅的 SQL migrations。
- 普通单连接测试通过注入 transaction handle，在每个测试用例结束时 rollback；并发、跨连接可见性、真实 COMMIT 和锁竞争测试必须保留真实独立事务，不得用单事务包装制造假并发。

**阶段状态**
- 十阶段主路线仍在阶段 4 收尾 / 阶段 5 验收准备；ORM 迁移作为跨阶段工程工作流并行启动，不改变主路线顺序。
- 当前处于 D0 盘点与迁移设计；尚未添加 Drizzle runtime、尚未生成新 schema/migration、尚未替换任何 Prisma 查询。
- 本轮不改数据库、不运行 pnpm、不声称已完成性能优化。

**下一步**
1. 完成 24 表 / 10 enum 的逐列 Schema parity 清单，特别核对 timestamptz(3)、date、bytea、jsonb、bigint、默认值、索引、唯一与 check constraints。
2. 建立 Drizzle schema / db connection 基础设施和 drizzle-zod schema，先用当前数据库 catalog 验证结构一致，不切换业务查询。
3. 为普通测试设计并验证 rollback harness，再迁移第一组低风险 Calendar / Festival repository。
4. 合并顺序 CI jobs 的重复依赖安装和 PostgreSQL service 初始化，保留空库 Migration 与主质量 required checks。
5. 每个迁移批次独立通过 Push / PR CI；PR #72 不合并、不改变状态。


## 6.21 Drizzle D1 Schema Parity 源码盘点（2026-12-24）

**CI 验收**
- PR #73 文档基线 HEAD：`ee13c43ce801226ead8fbb7afd88cc0ad017b8b1`。
- Push run [51566891873](https://github.com/lza/calendar/actions/runs/51566891873)：completed / success。
- PR run [51566908395](https://github.com/lza/calendar/actions/runs/51566908395)：completed / success；Independent PostgreSQL migration validation 与 Typecheck / PostgreSQL tests / build 主质量 job 均成功。
- PR #73 仍 Open / Draft / Unmerged；PR #72 未改变。

**D1 源码盘点**
- [x] 核实 `prisma/schema.prisma` 包含 24 models、10 enums。
- [x] 逐一检查 28 个历史 `migration.sql` 文件。
- [x] 新增 `docs/DRIZZLE-SCHEMA-PARITY.md`，列出 24 张表字段、10 个 enum、PostgreSQL 类型映射规则，以及 SQL-only CHECK / partial unique / special defaults。
- [x] 识别历史 SQL 中的 FK 与 recovery ownership trigger 后续被明确移除；Drizzle 不得重新引入这些对象。
- [x] 明确 Prisma `@updatedAt` 与数据库 timestamp default 不可混为一谈；PasswordResetEmailControl 的 clock_timestamp() 默认值必须保留。
- [ ] 尚未生成 Drizzle runtime/schema，不修改 package.json / pnpm-lock.yaml，不迁移任何业务查询。
- [ ] 尚未完成 live PostgreSQL catalog parity、最终索引矩阵与历史 Migration SHA-256 固化。
- [ ] 尚未选择 drizzle-kit 版本；0.31.11 的 esbuild 依赖范围存在需审查的上游安全问题，待依赖树与适用性审查后再锁定。

**D1 发现的关键风险**
- Prisma Schema 未表达全部 SQL 约束：部分唯一索引、CHECK、默认值必须从历史 SQL 恢复。
- 不能用 Drizzle relation helper 推导并创建物理外键；项目当前政策是应用层事务维护逻辑引用。
- 28 个旧 Prisma migrations 必须只读保留；后续新库 baseline 与本地测试库转换方案仍需单独验证。
- 本轮只完成源码级盘点，不能宣称已经达到数据库 catalog parity。

**下一步**
1. 继续完成 SQL index/constraint/default 的最终状态矩阵，并对照 schema 文件逐项复核。
2. 核验 drizzle-kit 完整依赖树、esbuild advisory 与安全修复可行性，确定稳定且可审计的版本锁定方案。
3. 开始模块化 Drizzle Schema，先做静态类型/DDL输出，不触碰业务读写路径。
4. 在空 PostgreSQL 16 数据库验证 baseline 与 catalog parity；确认后才进入 D2。


## 6.22 Drizzle D1.2 依赖安全评估与 CI 复核（2026-12-25）

**CI 验收**
- 复核 HEAD：`4ba48d2569f1462298c019e27803f25c5aa9ad56`。
- Push run [51567996629](https://github.com/lza/calendar/actions/runs/51567996629)：completed / success；开放 PR 去重检测成功，Shared CI 与 OCI job 按策略 skipped。
- PR run [51568006792](https://github.com/lza/calendar/actions/runs/51568006792)：completed / success；Independent PostgreSQL migration validation 与 Typecheck / PostgreSQL tests / build and container 两个必需 jobs 均成功。
- PR #73 仍 Open / Draft / Unmerged；PR #72 未改动。

**依赖安全审查**
- 核实当前 npm stable tag 为 `drizzle-kit@0.31.11`，`1.0.0-rc.6` 仍是预发布版本；继续采用 stable line，不在 ORM 迁移中叠加 RC migration engine 变化。
- 0.31.11 包含 `@esbuild-kit/esm-loader` 依赖链，可能引入旧 `esbuild@0.18.20`，涉及 GHSA-67mh-4wv8-2f99。该 advisory 影响 esbuild development server 的跨源请求处理；不能据此直接断言 Drizzle Kit CLI 的 schema 加载路径可利用，但也不能忽略传递依赖。
- 当前项目 lockfile 已有 `esbuild@0.28.2`（由 tsx 使用），尚无 drizzle-kit / @esbuild-kit 依赖。候选方案是在验证兼容性后通过根 package manifest 的 pnpm override 将整棵依赖图统一到 patched esbuild 0.28.2；不使用第三方重打包版本，也不为了规避告警转用 Drizzle 1.0 RC。
- 仓库不存在 `pnpm-workspace.yaml`；如采用 override，应放在根 package.json 的 pnpm 配置中。不得手工伪造 lockfile；必须使用 pnpm 10.12.1 生成并通过 frozen-lockfile 安装。
- 已明确后续门槛：检查完整依赖树与 pnpm audit；验证 Drizzle schema generate / migration CLI；在一次性 PostgreSQL 16 数据库执行 baseline / migration smoke test；再运行完整 CI。

**D1 当前状态**
- [x] 复核 28 个历史 Migration 路径。
- [x] 复核当前 package.json 与 lockfile：尚未引入 Drizzle runtime / drizzle-kit。
- [x] 复核 PR #73 本次 Push / PR CI。
- [ ] 添加依赖并审查完整传递依赖树。
- [ ] 完成最终 SQL catalog 索引、CHECK、默认值矩阵。
- [ ] 实现 24 张表 / 10 个 enum 的 Drizzle Schema。
- [ ] 生成新空库 baseline 并完成 PostgreSQL catalog parity。
- [ ] 固化 28 个历史 Migration 的 SHA-256，CI 强制只读。

**下一步**
1. 先建立 Drizzle dependency + patched esbuild override 的可重复 CI 验证，不修改业务查询。
2. 实现完整 Schema 与 SQL-only 约束，明确禁止 FK / Trigger。
3. 对新空 PostgreSQL 16 数据库生成 baseline 并做 catalog parity。
4. D1 通过后再进入 D2；Prisma 查询继续作为唯一业务访问路径。


## 6.23 Drizzle D1.3 部分唯一索引与 SQL 约束矩阵（2026-12-25）

**最新 CI 复核**
- HEAD f6733f13a92213337751f00509ae7f2a336a702b 的 Push run [51704380243](https://github.com/lza/calendar/actions/runs/51704380243)：completed / success。
- PR run [51704385726](https://github.com/lza/calendar/actions/runs/51704385726)：completed / success；两个 required jobs 均成功。PR Agent Review 按现有策略 skipped，不是 required check。
- PR #73 Open / Draft / Unmerged；PR #72 未修改。

**本轮 SQL 源码审计**
- [x] 分批读取并检查 28 个历史 Migration SQL 文件。
- [x] 识别 7 个关键部分唯一索引：active key per purpose、single in-flight KEK rotation、pending OPAQUE login / registration per user、active recovery per user、pending recovery-registration per recovery、pending device-enrollment challenge per session。
- [x] 特别确认 KEK rotation 索引使用常量表达式 (1)，不能错误替换成按 status 普通唯一索引。
- [x] 确认临时 recovery-code ownership trigger/function 在后续 Migration 被显式删除。
- [x] 确认全局移除物理外键的 Migration 位于后续历史链中；Drizzle baseline 必须零物理 FK / 零用户自定义 trigger。
- [x] 在 docs/DRIZZLE-SCHEMA-PARITY.md 增加部分唯一索引矩阵、CHECK 约束清单及 trigger/FK 最终状态说明。
- [ ] 仍需通过 PostgreSQL 16 实际执行完整历史 Migration 并查询 catalog，不能仅凭 CREATE/DROP 文本宣布最终状态。
- [ ] 仍需补齐所有普通索引、唯一索引、列默认值及 enum 顺序的最终 catalog manifest。
- [ ] 尚未写入 Drizzle runtime/schema 或更改 package dependencies。

**下一步**
1. 构建一次性 PostgreSQL 16 catalog audit workflow：完整执行旧历史 Migration，导出最终 catalog JSON。
2. 用 catalog 导出作为权威基线，生成 24 表 / 10 enum 的 Drizzle Schema 与显式 SQL-only constraints。
3. 为 28 个历史 Migration 增加 SHA-256 immutability check；由 Node crypto 在 CI 计算，不使用 Git blob SHA 冒充 SHA-256。
4. 依赖审查通过后再引入 Drizzle packages；业务查询仍保持 Prisma 单一写入路径。


## 6.24 Drizzle D1.4 PostgreSQL 16 Catalog Audit 自动化（2026-12-25）

**CI 验收与当前 HEAD**
- 最新 HEAD `dd40c5c893ae167e421b9396c4cd5a9bb11e4ecd`（`dd40c5c`）。
- Push run [51704914491](https://github.com/lza/calendar/actions/runs/51704914491)：completed / success；开放 PR 检测 job 成功，Shared CI 因 Push/PR 去重策略 skipped，OCI job 按研发阶段策略 skipped。
- PR run [51704921251](https://github.com/lza/calendar/actions/runs/51704921251)：completed / success；Independent PostgreSQL migration validation 与 Typecheck / PostgreSQL tests / build and container 两个必需 job 均成功。
- PR Agent Review run [51704921248](https://github.com/lza/calendar/actions/runs/51704921248) skipped，不是 required check。
- PR #73 保持 Open / Draft / Unmerged；PR #72 未修改。

**本轮实现**
- 新增 `scripts/export-postgres-catalog.mjs`：只允许显式 test 环境、两个数据库 URL 完全一致、数据库名以 `_test` 结尾，并核对实际连接数据库身份。
- JSON 导出 schema、table、column（类型、nullable、default、identity/generated）、enum 顺序、index（primary/unique/valid/access method/definition/predicate/expressions）、constraint（类型、验证状态、definition）及 user-defined trigger。
- 导出前强制断言物理 FK=0、用户自定义 Trigger=0。
- 新增 `.github/workflows/drizzle-catalog-audit.yml`：一次性 PostgreSQL 16 Alpine service，执行全部历史 Prisma migrations、数据库政策检查、Catalog JSON 导出并上传 artifact；支持 PR 路径触发和手动执行。
- 审计 workflow 非 required check，不改变 Branch Protection / Ruleset；不连接本地或生产数据库。
- 本轮不添加 Drizzle 依赖、不改 lockfile、不修改历史 Migration、不切换业务 ORM。

**下一步**
- 等待 Catalog workflow 实际运行并取得 artifact；未取得前不宣称 live catalog parity 完成。
- 基于真实 catalog 核对 24 tables / 10 enums、索引、约束、默认值和列类型；随后固化 28 个历史 Migration 的 SHA-256 manifest 与 CI immutability check。
- D1 完成后才进入 D2；Prisma 继续是唯一业务 ORM。


## 6.25 D1.4 live Catalog audit result and migration hash export（2026-12-25）

- Catalog workflow [51705425681](https://github.com/lza/calendar/actions/runs/51705425681) succeeded on HEAD `5d85d34`; PostgreSQL 16.16, disposable `postgres:16-alpine`.
- Retrieved and inspected artifact `postgres-16-catalog-9bcb56053c68ebc098f3dc2006aacd33a0119e8b`.
- Catalog: 24 application tables plus `_prisma_migrations`; 233 columns total (225 application); 10 enums / 41 labels; 89 indexes (49 unique, 40 non-unique); 48 constraints (25 PK, 22 CHECK, 1 UNIQUE); zero FK; zero user-defined triggers.
- All seven partial unique indexes match the source audit, including KEK constant expression `(1)`.
- Live catalog revealed two CHECK constraints omitted from earlier prose: `DeviceEnrollmentChallenge_consumedAt_matches_status` and `OpaqueRecoveryRegistrationChallenge_credentialVersion_check`; both were added to the parity matrix.
- Added `scripts/export-legacy-prisma-migration-sha256.mjs`, which hashes raw migration file bytes with Node crypto. Catalog workflow now uploads the generated manifest alongside catalog JSON. This first artifact run will provide the exact 28-file baseline; Git blob IDs are not used as SHA-256 substitutes.
- The hash manifest is not yet enforced. Next: retrieve the artifact, commit the manifest and checker, then rerun Push / PR CI.


## 6.26 Drizzle D1.5 历史 Prisma Migration SHA-256 固化与 CI 不可变性门禁（2026-12-25）

**CI 验收基线**
- 本轮变更前 HEAD：`adb2c89d7b8f609f16769e564f7dbc36a0144637`。
- Push run [51706158546](https://github.com/lza/calendar/actions/runs/51706158546)：completed / success；开放 PR 检测成功，公共检查按 Push/PR 去重策略不重复执行。
- PR run [51706165808](https://github.com/lza/calendar/actions/runs/51706165808)：completed / success；Independent PostgreSQL migration validation 与 Typecheck / PostgreSQL tests / build and container 两个 required jobs 均成功。
- Catalog audit run [51706165887](https://github.com/lza/calendar/actions/runs/51706165887)：completed / success；28 条历史 Prisma Migration 应用、零物理 FK / 零用户 Trigger 检查及 artifact 上传均成功。
- Artifact ID `17817171730` 包含 live catalog 与 SHA-256 manifest。清单包含 28 个 migration.sql 文件，哈希由 Node crypto 对原始文件字节计算，不使用 Git blob SHA。
- PR workflow 的 `GITHUB_SHA` 是合并测试引用；exporter 改为显式记录 PR head SHA（手动运行时回退到 `github.sha`），避免将合并提交误标为分支基线。

**本轮实现**
- 固化 `archive/prisma-migrations/legacy-sha256.json`，记录 28 个历史 migration.sql 的 SHA-256、格式版本、算法和基线提交。
- 新增 `scripts/check-legacy-prisma-migrations.mjs`：只使用 Node 内置模块，校验 manifest 格式、完整路径集合、28 个历史迁移目录集合、普通文件属性及每个文件的 SHA-256。
- Catalog Audit workflow 在 Checkout 后、依赖安装前执行不可变性检查；workflow path filters 覆盖历史 migration 文件、manifest、checker 与 exporter。
- 该门禁只保护 28 条既有 Prisma 历史 migration；未来 Drizzle migration 应放在独立目录。

**D1 状态**
- [x] 24 张应用表 / 10 个 enum 源码清点。
- [x] PostgreSQL 16.16 live catalog 核对：24 应用表、10 enums、7 个部分唯一索引、22 个 CHECK、零 FK、零用户 Trigger。
- [x] 28 个历史 Prisma migration.sql 文件 SHA-256 基线生成并固化。
- [ ] 等待本轮新 HEAD 的 Push / PR CI 与 Catalog Audit 复验。
- [ ] 补齐所有索引名称/列/谓词/默认值的最终矩阵。
- [ ] 生成 24 表 / 10 enum Drizzle schema，并在全新 PostgreSQL 16 数据库验证 DDL/catalog parity。
- [ ] 完成 Drizzle Kit 传递依赖安全审查与 CLI smoke test；此前确认不在依赖未审查前添加 Drizzle 包。

**下一步**
1. 验证 checker 在 CI 实际执行成功，并确认 workflow path filters 覆盖 manifest 与历史 migration 文件。
2. 继续 D1：按 live catalog 生成 Drizzle schema 与显式 SQL-only constraints/indexes；Prisma 仍保持唯一业务 ORM。
3. D1 通过后再进入 D2：测试事务 rollback harness；并发与真实提交测试保留独立连接/事务。
4. PR #73 与 PR #72 继续 Open / Draft / Unmerged；不改变 Branch Protection / Ruleset。


## 6.27 Drizzle D1.6 完整 live Catalog 索引 / CHECK 矩阵（2026-12-25）

- 本轮验收：Push run `51706945321`、PR run `51706950816`、Catalog Audit run `51706950812` 全部 completed / success。
- Catalog Audit 的实际步骤 `Verify historical Prisma migrations are immutable` completed / success；28 条历史 Prisma migrations 部署成功；FK / Trigger 断言成功；Catalog 与 SHA-256 artifact 上传成功。
- 新 artifact 的 digest manifest 为 28 个原始 SQL 文件生成 SHA-256，导出基线为 PR head `a335b43f7d950e40634d3f31e1eb1ff9269124b1`。仓库固定 manifest 仍以先前固定时的 `adb2c89d7b8f609f16769e564f7dbc36a0144637` 为 baseline；两者文件路径集合和摘要由同一不可变历史文件集生成。
- 完成 live catalog 的全部 88 个应用索引、22 个 CHECK 约束矩阵；确认 24 个应用表、225 列、10 enums / 41 labels、47 应用约束、零 FK / 零用户 Trigger。
- [x] 历史 Prisma migration SHA-256 固化与 CI 不可变性门禁。
- [x] 从 live PostgreSQL catalog 完成全部应用索引与 CHECK 清单。
- [ ] Drizzle schema 声明与 SQL-only constraints/indexes。
- [ ] 新建 PostgreSQL 16 数据库的 DDL / catalog parity。
- [ ] Drizzle Kit 依赖树审查及 CLI smoke test。

**下一步：** 先基于该矩阵生成完整 Drizzle schema 源码，再在独立提交中审查 Drizzle Kit 版本与 pnpm lockfile 变更；应用查询继续使用 Prisma，直至 parity gate 完成。


## 6.28 Drizzle D1.7 依赖安全审查与稳定版本决策（2026-12-25）

**当前验收基线**
- HEAD：05ab83730bfc0998d8514f1d90f1fdcb8d442641。
- Push run [51707529042](https://github.com/lza/calendar/actions/runs/51707529042)：completed / success。
- PR run [51707536571](https://github.com/lza/calendar/actions/runs/51707536571)：completed / success；两个 required jobs 全部成功。
- Catalog Audit run [51707536580](https://github.com/lza/calendar/actions/runs/51707536580)：completed / success；28 条历史 Prisma Migration 不可变性检查、PostgreSQL 16.16 catalog 导出与 artifact 上传全部成功。
- PR #73 与 PR #72 均保持 Open / Draft / Unmerged。

**依赖安全审查**
- 官方 Drizzle 文档当前将 drizzle-orm@0.45.4 标为 stable，并明确 1.0 RC 涉及 breaking API / migration engine 变化；继续采用 0.45.x stable，不为绕过依赖告警贸然升级 RC。
- drizzle-kit@0.31.11 是 stable CLI 候选，但其依赖包含已弃用的 @esbuild-kit/esm-loader；该链可能引入 esbuild@0.18.20。GHSA-67mh-4wv8-2f99 影响 esbuild <=0.24.2，涉及开发服务器跨源请求/响应处理；这是工具链依赖风险，不等于证明 Drizzle CLI 暴露该服务路径。
- drizzle-zod@0.8.3 是 Zod 4 兼容候选版本；stable 0.45.x 使用独立 drizzle-zod 包，不能使用仅适用于 v1 RC 的 drizzle-orm/zod 导入路径。添加前仍须以实际 peer resolution 和类型检查确认。
- 候选修复为仅对 @esbuild-kit/core-utils 的 esbuild 子依赖设置 pnpm scoped override 到 0.28.2，不做全局 esbuild override，不使用第三方 repackaging。
- 该 override 尚未视为通过：必须由 pnpm 10.12.1 重新生成 lockfile，确认解析树不再包含 0.18.20、pnpm audit 无对应 advisory，并验证 Node 24 下 drizzle-kit schema load/generate 和 PostgreSQL 16 baseline smoke test。

**当前状态与边界**
- [x] 完成 stable ORM / Kit / drizzle-zod 候选版本及 esbuild advisory 链路审查。
- [x] 明确稳定版优先、拒绝未经审查 RC、拒绝全局 override 的原则。
- [ ] 尚未添加 Drizzle 依赖或 override；尚未修改 pnpm-lock.yaml。
- [ ] 尚未完成 drizzle-kit CLI smoke test 与 Drizzle schema DDL parity。
- 当前工作环境没有项目 clone，不能声称已运行 pnpm、重建 lockfile 或完成本地测试；依赖安装步骤必须在仓库正常 pnpm 环境中完成。

**下一步**
1. 在项目 pnpm 10.12.1 环境添加 drizzle-orm@0.45.4、经 peer 校验的 drizzle-zod@0.8.3、drizzle-kit@0.31.11，使用 scoped esbuild override 并重新生成 lockfile。
2. 审查完整依赖树与 pnpm audit，验证 Node 24 下 CLI schema loading/generate。
3. 建立模块化 Drizzle declarations，覆盖 24 表 / 10 enum / 88 索引 / 22 CHECK，SQL-only 部分索引与 CHECK 不得丢失。
4. 在全新 PostgreSQL 16 数据库执行 Drizzle baseline，并与已归档 live catalog 做结构化 parity 比较；未通过前 Prisma 继续是唯一业务 ORM。


## 6.29 Drizzle 依赖审查纠正（2026-12-25）

复核官方 drizzle-kit@0.31.11 当前 package manifest 后，发现上一节 D1.7 对 esbuild 传递依赖的推断基于过期信息，现明确纠正：
- 官方 drizzle-kit@0.31.11 manifest 声明 `@esbuild-kit/esm-loader@^2.5.5`、`esbuild@^0.25.4`、`tsx@^4.21.0`。没有证据表明此版本必然解析到 esbuild 0.18.20；撤销“必须设置 scoped override”的建议，禁止按推测添加 override。
- 当前仓库 pnpm-lock.yaml 已有 esbuild@0.28.2、zod@4.6.7；当前 lockfile 尚无 drizzle 包。此项是静态 lockfile 检查，不代表已安装或测试 Drizzle。
- npm 元数据确认 drizzle-zod@0.8.3 peerDependencies 为 `drizzle-orm >=0.36.0` 和 `zod ^3.25.0 || ^4.0.0`，与项目 Zod 4 兼容，无需降级或使用 zod/v4 workaround。
- 后续只添加精确版本并通过 pnpm 10.12.1 重新生成 lockfile；审查真实解析树并执行 pnpm audit。只有实际解析结果证明存在受影响版本，才讨论最小化 override。
- D1.7 中关于 Drizzle stable 0.45.x、避免未经审查的 1.0 RC、使用独立 drizzle-zod 包的方向保留；仅 esbuild 漏洞链路与 override 建议被本节取代。



## 6.30 Drizzle D1.9 CI 复验与依赖安装执行边界（2026-12-25）

**最新 HEAD 验收**
- HEAD：`1ded7e7760eb603aa1f996c47ef26cd5974423fc`。
- Push run [51708823196](https://github.com/lza/calendar/actions/runs/51708823196)：completed / success；检测到 PR #73 后按去重策略跳过 Shared CI，不能单独视为 Push 质量门禁执行。
- PR run [51708827895](https://github.com/lza/calendar/actions/runs/51708827895)：completed / success；Independent PostgreSQL migration validation 与 Typecheck / PostgreSQL tests / build and container 两个 required jobs 均成功。
- Catalog Audit run [51708827979](https://github.com/lza/calendar/actions/runs/51708827979)：completed / success；PostgreSQL 16.16 历史迁移、SHA-256 不可变性、零物理 FK / 零用户 Trigger、Catalog 与 hash artifacts 均成功。
- PR #73 仍 Open / Draft / Unmerged；PR #72 未修改。

**D1.9 依赖安装边界**
- 已确认依赖候选：`drizzle-orm@0.45.4`、`drizzle-kit@0.31.11`、`drizzle-zod@0.8.3`；drizzle-zod 的 peer range 接受项目当前 Zod 4。
- 当前 package.json 与 pnpm-lock.yaml 仍未加入 Drizzle 依赖；不得把候选版本或静态 metadata 审查描述为已安装、已解析或已测试。
- 当前执行环境仅具备 GitHub 文件/提交/Actions 连接器，没有仓库工作区或 pnpm shell，不能在这里诚实地运行 pnpm 10.12.1、生成 lockfile、检查真实依赖树或执行 pnpm audit。不能手工拼接 pnpm-lock.yaml，也不能降低 frozen-lockfile CI 门禁。
- 因此本轮不提交不完整的 package.json 变更，也不使用未经实际解析验证的 esbuild override。待有可执行的仓库 pnpm 工作区后，先精确添加上述版本并由 pnpm 10.12.1 生成锁文件，再核对解析树、pnpm audit、Drizzle Kit CLI smoke test；之后才进入 schema 声明实现。

**下一步**
1. 在真实 pnpm 工作区完成 D1.9：安装三个精确版本、生成并审查 lockfile、运行依赖树与安全审计。
2. 以 live PostgreSQL catalog 为准，生成 24 表 / 10 enum 的模块化 Drizzle Schema，保留全部 88 应用索引、22 CHECK、特殊默认值及 SQL-only 部分索引；禁止物理 FK / 用户 Trigger。
3. 在全新 PostgreSQL 16 数据库执行 Drizzle baseline 并逐项比较 catalog；通过前 Prisma 仍是唯一业务 ORM。
4. D1 parity 完成后才进入 D2 测试事务 rollback harness；并发、跨事务和真实提交可见性测试继续使用独立事务策略。



## 6.31 Drizzle D1.9 可复现依赖解析探针（2026-12-25）

**上一提交验收**
- HEAD `7f95f78a8a9b55e3b46e66cec528e0523552c6f8` 的 PR CI run [51709312101](https://github.com/lza/calendar/actions/runs/51709312101)：completed / success；两个 required jobs 均通过。
- Catalog Audit run [51709312133](https://github.com/lza/calendar/actions/runs/51709312133)：completed / success。
- Push run [51709307059](https://github.com/lza/calendar/actions/runs/51709307059)：completed / success；共享质量检查因 PR 去重而 skipped。
- PR #73 仍 Open / Draft / Unmerged；PR #72 未修改。

**本轮工作**
- 新增非 required workflow `.github/workflows/drizzle-dependency-probe.yml`，原始版本误将源分支写入 pull_request.branches，未匹配本 PR 的目标分支，因此未触发；后续 6.32 已修正。修正后使用 Node 24 + pnpm 10.12.1，解析精确版本 `drizzle-orm@0.45.4`、`drizzle-zod@0.8.3`、`drizzle-kit@0.31.11`。
- 探针在 runner 临时工作区通过 pnpm 命令生成候选 package.json / pnpm-lock.yaml，不手工编辑锁文件；随后必须以 `pnpm install --frozen-lockfile` 验证候选锁文件可重现安装。
- 收集 `pnpm why esbuild`、深层依赖树、`pnpm audit --json)，并运行 Drizzle Kit CLI version smoke test。
- 上传候选 package.json、lockfile 和审计证据为 14 天 artifact。该 workflow 不自动提交文件、不更改仓库依赖、不接触数据库，也不属于 Branch Protection required checks。
- audit 发现任何 advisory 时探针失败并保留 artifact；先审查具体包、版本、advisory 与可达路径，再决定是否接受或最小化修复。不会预设 esbuild override。
- 本轮仅建立可重复的 CI 解析环境；Drizzle 依赖尚未正式写入仓库，Prisma 仍是唯一业务 ORM。

**下一步**
1. 等待依赖探针完成，下载并审查候选 lockfile、完整依赖树和 audit JSON。
2. 若 CLI / frozen install / audit 全部通过，将候选 package.json 与 pnpm-lock.yaml 正式纳入 PR；若 audit 有问题，先修复再纳入。
3. 建立 24 表 / 10 enum Drizzle schema，保持物理 FK / 用户 Trigger 为零，完整保留 88 个应用索引与 22 个 CHECK。
4. 在全新 PostgreSQL 16 数据库验证生成 DDL 的 catalog parity；通过前不迁移业务查询。


## 6.32 Drizzle dependency probe trigger correction and CI verification (2026-12-25)

- HEAD `eb67187c34c4e2bd2017caeaeb312cc4868cf148` 的 Push run [51709709529](https://github.com/lza/calendar/actions/runs/51709709529)：completed / success；开放 PR 检测成功，Shared CI / OCI 按去重及研发期策略 skipped。
- PR run [51709717146](https://github.com/lza/calendar/actions/runs/51709717146)：completed / success；Independent PostgreSQL migration validation 与 Typecheck / PostgreSQL tests / build and container 两个 required jobs 均成功。
- Catalog Audit run [51709717229](https://github.com/lza/calendar/actions/runs/51709717229)：completed / success；PostgreSQL 16 历史 migration、不可变性与 catalog 检查成功。
- 复核 GitHub Actions 事件规则后，确认 `pull_request.branches` 匹配 PR 的 base / target branch，而非 head / source branch。原探针使用 `feat/drizzle-migration`，与 PR #73 的 base `feat/opaque-rfc9807-prototype` 不匹配，因此该提交中探针没有运行。
- 已修正探针为匹配 `feat/opaque-rfc9807-prototype`，并移除当前不可依赖的 workflow_dispatch 入口；探针只在 PR 目标分支与路径过滤同时满足时运行。探针仍是非 required workflow，不影响 Branch Protection。
- PR #73 保持 Open / Draft / Unmerged；PR #72 未修改。

**下一步**
1. 运行修正后的探针，检查候选 package.json / pnpm-lock.yaml artifact、pnpm why/list、audit JSON 和 Drizzle Kit CLI smoke test。
2. 只有候选锁文件通过 frozen install、依赖审计与 CLI 检查后，才正式提交 package.json / pnpm-lock.yaml。
3. 之后生成完整 Drizzle Schema 并执行 PostgreSQL 16 fresh-database catalog parity；业务查询仍保持 Prisma。


## 6.33 Drizzle D1.9 dependency graph findings and scoped remediation plan (2026-12-25)

**CI evidence**
- HEAD `db53b86eb9b7731a56770b0da0fccbdb0a774466` Push run [51710113055](https://github.com/lza/calendar/actions/runs/51710113055)：completed / success；Shared CI skipped by PR de-duplication.
- PR run [51710118331](https://github.com/lza/calendar/actions/runs/51710118331)：completed / success；两个 required jobs 均成功。
- Catalog Audit run [51710118344](https://github.com/lza/calendar/actions/runs/51710118344)：completed / success。
- Dependency probe run [51710118459](https://github.com/lza/calendar/actions/runs/51710118459)：依赖安装、frozen-lockfile install、CLI version smoke test 和 artifact 上传成功；安全审计 gate 按设计失败。
- Artifact [17817599571](https://github.com/lza/calendar/actions/runs/51710118459) 已下载并检查。候选 lockfile 在 runner 内真实生成，不是手工编辑。

**Resolved graph and audit**
- `drizzle-kit@0.31.11` 实际解析到 `@esbuild-kit/esm-loader@2.6.5 -> @esbuild-kit/core-utils@3.3.2 -> esbuild@0.18.20`。同一依赖图还含 drizzle-kit 的 `esbuild@0.25.12` 和现有 tsx 的 `esbuild@0.28.2`。
- `esbuild@0.18.20` 命中 GHSA-67mh-4wv8-2f99（受影响范围 <=0.24.2；修复版本 >=0.25.0）。这是 Drizzle Kit 新增的实际嵌套依赖路径；不能只看 drizzle-kit 顶层 manifest。
- Audit 还报告 `effect@3.20.0` / GHSA-7589-6fvf-x4pw（CVE-2026-121707）及 `mysql2@3.24.4` / GHSA-f763-mv98-7rv9（CVE-2026-139877）。这两个确切版本均已存在于未加入 Drizzle 的基线 lockfile，且审计路径来自既有 Prisma 依赖链；作为既有依赖风险单独记录，不把它们误算为 Drizzle 引入。
- 已下载并检查候选 artifact：包含 package.json、pnpm-lock.yaml、完整 audit JSON、pnpm why/list 输出。依赖树与 advisory 版本和路径已核对。
- pnpm 官方文档支持父依赖限定的 override selector，例如 `parent>dependency`。因此下一次探针仅尝试 `@esbuild-kit/core-utils>esbuild: 0.28.2`，不设置全局 esbuild override；必须以重新生成的 lockfile、无 0.18.x 解析节点、Drizzle Kit config/schema SQL generation smoke test 验证兼容性。
- 安全门禁改为对比 PR base branch 的 pnpm audit 结果，阻止本次依赖新增 advisory / 新增受影响路径；不因既有 Prisma 告警误判为 Drizzle 回归。既有 Prisma advisories 不会被静默忽略，仍保留 artifact 与明确基线证据。
- 候选依赖尚未合入 package.json / pnpm-lock.yaml；Drizzle 尚未进入业务运行时。Prisma 仍是唯一业务 ORM。

**下一步**
1. 使用上述单一 scoped override 重建候选 lockfile，并对比 PR base 的 audit findings。
2. 验证没有 esbuild 0.18.x，运行 Drizzle Kit 配置加载 / SQL generation 和 drizzle-zod + Zod 4 smoke tests。
3. 下载并审查通过后的候选 artifact，再正式提交 package.json 与 pnpm-lock.yaml。
4. 继续完成 24 表 / 10 enum Schema、88 索引 / 22 CHECK、零 FK / 零用户 Trigger 的 PostgreSQL 16 fresh-catalog parity。


## 6.34 Drizzle dependency artifact commit guard (2026-12-25)

- The dependency probe now generates a candidate lockfile in a clean Node 24 / pnpm 10.12.1 runner, applies only the tested `@esbuild-kit/core-utils>esbuild: 0.28.2` override, compares candidate audit findings against the PR base branch, and tests Drizzle Kit SQL generation plus drizzle-zod / Zod 4 runtime compatibility.
- The candidate artifact is not committed until the workflow confirms that the PR CI and PostgreSQL Catalog Audit for the exact same PR HEAD have both completed successfully.
- The commit job is restricted to same-repository pull requests, downloads only the validated artifact, performs a second `pnpm install --frozen-lockfile`, appends the exact evidence to this status log, and pushes package.json + pnpm-lock.yaml + status documentation together.
- This sequencing preserves the rule against advancing HEAD while its required CI / catalog checks are still running. Pushes made by GITHUB_TOKEN do not substitute for the next connector-triggered PR validation; after the candidate commit, a follow-up status-log commit will trigger the full checks on the new HEAD.


## 6.35 Dependency candidate commit job shell quoting correction (2026-12-25)

- On HEAD `2d6ccd9d0363d4c5e7f4c44e85d4cb0e6550d0b1`, the dependency probe succeeded: scoped esbuild override, frozen install, no new audit findings, Drizzle Kit SQL generation and drizzle-zod / Zod 4 smoke tests all passed.
- The follow-up commit job correctly waited for exact-HEAD PR CI run [51710885175](https://github.com/lza/calendar/actions/runs/51710885175) and Catalog Audit run [51710885188](https://github.com/lza/calendar/actions/runs/51710885188), both of which succeeded.
- The job's documentation-recording step then failed because Markdown inline-code backticks were unescaped inside a JavaScript template literal. No dependency files were committed and no branch update was made by that job.
- Corrected the step to avoid nested backticks and use explicit environment variables. The candidate artifact remains reproducible; this is a workflow scripting correction, not a dependency or application-code failure.
- Next: rerun probe; it must again wait for exact-HEAD PR CI and Catalog success before committing the generated manifest, lockfile and status record.

## 6.34 Drizzle D1.9 stable dependency candidate committed from CI artifact (2026-12-25)

- Dependency probe run [51711367001](https://github.com/lza/calendar/actions/runs/51711367001) succeeded. Its candidate package.json and pnpm-lock.yaml were generated by pnpm 10.12.1 in CI and inspected before commit.
- Exact dependencies: drizzle-orm 0.45.4 and drizzle-zod 0.8.3; dev dependency drizzle-kit 0.31.11.
- Root pnpm scoped override: @esbuild-kit/core-utils>esbuild set to 0.28.2. Resolved graph now has core-utils using esbuild 0.28.2; drizzle-kit direct esbuild remains 0.25.12; no esbuild 0.18.x node remains.
- Frozen lockfile installation succeeded. Drizzle Kit config loading and PostgreSQL SQL generation succeeded; drizzle-zod runtime schema smoke test against project Zod 4 succeeded.
- Audit comparison: baseline and candidate each report the same two pre-existing Prisma-chain advisories (effect 3.20.0 and mysql2 3.24.4); no new advisory IDs, vulnerable versions, or affected paths were introduced.
- Before this candidate commit, exact HEAD 4bece0fda0ef1d8a7e83a238e3a958f8a4bf1140 passed PR CI [51711367079](https://github.com/lza/calendar/actions/runs/51711367079) and Catalog Audit [51711367096](https://github.com/lza/calendar/actions/runs/51711367096).
- The dependency probe commit job waited for both exact-HEAD workflows to complete successfully before pushing. Prisma remains the only business ORM; no application query was migrated.

**Next:** run the full PR CI and PostgreSQL 16 catalog audit against the committed dependency manifest/lockfile, then begin the modular Drizzle schema implementation.


## 6.36 Drizzle D1.9 dependency manifest and lockfile committed (2026-12-25)

**Generated dependency commit**
- CI dependency probe commit job created HEAD `da8ef8af18e0a7ea66c151f743764a31947b4e86` after waiting for parent HEAD `4bece0fda0ef1d8a7e83a238e3a958f8a4bf1140` PR CI [51711367079](https://github.com/lza/calendar/actions/runs/51711367079) and Catalog Audit [51711367096](https://github.com/lza/calendar/actions/runs/51711367096) to both complete successfully.
- The commit contains the candidate package.json and pnpm-lock.yaml generated by pnpm 10.12.1, plus this status record. No hand-edited lockfile was used.
- Added exact dependencies: drizzle-orm 0.45.4, drizzle-zod 0.8.3; dev dependency drizzle-kit 0.31.11.
- Added only the scoped pnpm override `@esbuild-kit/core-utils>esbuild: 0.28.2`. The resolved graph retains drizzle-kit direct esbuild 0.25.12 and core-utils resolves esbuild 0.28.2; no esbuild 0.18.x remains.
- Candidate lockfile passed `pnpm install --frozen-lockfile` in the probe and again in the commit job.
- Drizzle Kit loaded a TypeScript config and generated PostgreSQL SQL from a disposable schema; drizzle-zod runtime schema generation and parsing succeeded with the project's Zod 4.
- Candidate audit was compared against the exact PR base branch. Both baseline and candidate have the same two existing Prisma-chain advisories (effect 3.20.0 and mysql2 3.24.4); the Drizzle dependency change introduced no new advisory ID, vulnerable version or affected path.
- The dependency probe workflow's artifact and audit evidence are retained in run [51711367001](https://github.com/lza/calendar/actions/runs/51711367001).

**Validation still required**
- This generated commit was pushed by GITHUB_TOKEN, so it did not itself trigger the required PR checks. A follow-up status-document commit is being used to trigger PR CI and Catalog Audit against this exact dependency commit.
- Until those exact-HEAD checks pass, the dependencies are present in the PR branch but are not considered fully accepted.
- Prisma remains the sole business ORM; no business query, runtime connection, schema baseline or production database path has been switched to Drizzle.

## 6.34 Drizzle D1.9 stable dependency candidate committed from CI artifact (2026-12-25)

- Dependency probe run [51711707760](https://github.com/lza/calendar/actions/runs/51711707760) succeeded. Its candidate package.json and pnpm-lock.yaml were generated by pnpm 10.12.1 in CI and inspected before commit.
- Exact dependencies: drizzle-orm 0.45.4 and drizzle-zod 0.8.3; dev dependency drizzle-kit 0.31.11.
- Root pnpm scoped override: @esbuild-kit/core-utils>esbuild set to 0.28.2. Resolved graph now has core-utils using esbuild 0.28.2; drizzle-kit direct esbuild remains 0.25.12; no esbuild 0.18.x node remains.
- Frozen lockfile installation succeeded. Drizzle Kit config loading and PostgreSQL SQL generation succeeded; drizzle-zod runtime schema smoke test against project Zod 4 succeeded.
- Audit comparison: baseline and candidate each report the same two pre-existing Prisma-chain advisories (effect 3.20.0 and mysql2 3.24.4); no new advisory IDs, vulnerable versions, or affected paths were introduced.
- Before this candidate commit, exact HEAD da8ef8af18e0a7ea66c151f743764a31947b4e86 passed PR CI [51711707873](https://github.com/lza/calendar/actions/runs/51711707873) and Catalog Audit [51711707753](https://github.com/lza/calendar/actions/runs/51711707753).
- The dependency probe commit job waited for both exact-HEAD workflows to complete successfully before pushing. Prisma remains the only business ORM; no application query was migrated.

**Next:** run the full PR CI and PostgreSQL 16 catalog audit against the committed dependency manifest/lockfile, then begin the modular Drizzle schema implementation.

## 6.34 Drizzle D1.9 stable dependency candidate committed from CI artifact (2026-12-25)

- Dependency probe run [51712126097](https://github.com/lza/calendar/actions/runs/51712126097) succeeded. Its candidate package.json and pnpm-lock.yaml were generated by pnpm 10.12.1 in CI and inspected before commit.
- Exact dependencies: drizzle-orm 0.45.4 and drizzle-zod 0.8.3; dev dependency drizzle-kit 0.31.11.
- Root pnpm scoped override: @esbuild-kit/core-utils>esbuild set to 0.28.2. Resolved graph now has core-utils using esbuild 0.28.2; drizzle-kit direct esbuild remains 0.25.12; no esbuild 0.18.x node remains.
- Frozen lockfile installation succeeded. Drizzle Kit config loading and PostgreSQL SQL generation succeeded; drizzle-zod runtime schema smoke test against project Zod 4 succeeded.
- Audit comparison: baseline and candidate each report the same two pre-existing Prisma-chain advisories (effect 3.20.0 and mysql2 3.24.4); no new advisory IDs, vulnerable versions, or affected paths were introduced.
- Before this candidate commit, exact HEAD b94e7b74d941e3c72918d2909811cc503f1a70c6 passed PR CI [51712126266](https://github.com/lza/calendar/actions/runs/51712126266) and Catalog Audit [51712126163](https://github.com/lza/calendar/actions/runs/51712126163).
- The dependency probe commit job waited for both exact-HEAD workflows to complete successfully before pushing. Prisma remains the only business ORM; no application query was migrated.

**Next:** run the full PR CI and PostgreSQL 16 catalog audit against the committed dependency manifest/lockfile, then begin the modular Drizzle schema implementation.

## 6.35 GitHub Actions submission authority corrected (2026-12-25)

- User decision: GitHub Actions may execute validation, generate candidate artifacts, and report results; it must not independently commit or push repository changes. All source, dependency-manifest, lockfile, and progress-ledger commits are explicitly controlled by the assistant according to the approved work plan.
- Removed the `commit-candidate` job from `.github/workflows/drizzle-dependency-probe.yml`. The workflow now has read-only repository permissions and only resolves/audits dependencies, runs smoke tests, and uploads its candidate artifact for review.
- Root cause of repeated approval-required runs: the former job pushed a commit with repository `GITHUB_TOKEN`, updating the PR head and creating a `pull_request synchronize` event. GitHub places such workflow runs in an approval-required state to prevent recursive workflow execution.
- The dependency probe's resolver/audit job passed on HEAD `2a6b96b3e9134e7037f8e8c7b53813d55204bb9a`; its former auto-commit job failed only in its exact-HEAD check polling logic. PR CI run [51712888066](https://github.com/lza/calendar/actions/runs/51712888066) and Catalog Audit run [51712888075](https://github.com/lza/calendar/actions/runs/51712888075) both completed successfully on that exact HEAD.
- No GitHub Actions job is authorized to commit, push, create commits, or update branch refs. Future workflow changes must preserve this boundary unless the user explicitly approves a narrowly scoped exception.

**Next:** validate this workflow-only change on the new PR HEAD, then continue D1.10 schema work with all Git operations manually orchestrated.

## 6.36 D1.10 modular Drizzle schema foundation — PostgreSQL enums (2026-12-25)

- User confirmed GitHub Actions must validate only; commits and pushes remain explicitly controlled by the assistant. This batch was committed manually after the preceding read-only workflow set passed.
- Added `lib/db/schema/enums.ts` with all 10 PostgreSQL enum declarations and exact catalog type names, label values, and order from the reviewed Prisma schema / live PostgreSQL catalog.
- Added `lib/db/schema/index.ts` as the single schema export root and `drizzle.config.ts` pointing Drizzle Kit to that root. No database URL is needed for schema loading or SQL generation; no runtime DB client was introduced.
- This is only the enum foundation. No tables, indexes, CHECK constraints, migrations, application queries, Prisma runtime wiring, or physical relations were changed.
- The existing Prisma ORM remains the sole business/runtime ORM. No `references()`, relation helpers, foreign keys, or triggers were introduced.
- D1.10 next slice: add table modules by bounded domains, starting with the low-dependency calendar/reference-data tables; after each batch, run Drizzle Kit schema loading and compare generated SQL/catalog output against PostgreSQL 16 baseline.

**Acceptance boundary:** enum declarations are source-authored but not yet proven by a fresh PostgreSQL 16 apply/catalog comparison. Do not mark D1 schema parity complete until all 24 tables, 10 enums, 88 indexes, 22 CHECK constraints, exact defaults, and zero FK / zero user-defined trigger invariants are verified.


## 6.37 D1.10 actual project-schema generation gate (2026-12-25)

- The exact HEAD `5a34db046198722b399a290893b4a66bc837ff12` passed Push CI [51714194370](https://github.com/lza/calendar/actions/runs/51714194370), PR CI [51714200786](https://github.com/lza/calendar/actions/runs/51714200786), Drizzle Dependency Probe [51714200713](https://github.com/lza/calendar/actions/runs/51714200713), and PostgreSQL 16 Catalog Audit [51714200653](https://github.com/lza/calendar/actions/runs/51714200653). Push CI correctly skipped the shared quality job because an open PR exists; PR CI executed both independent PostgreSQL migration validation and the typecheck/test/build/container job. PR Agent Review [51714200656](https://github.com/lza/calendar/actions/runs/51714200656) was skipped and is non-blocking.
- Added a read-only dependency-probe step that invokes Drizzle Kit against the actual project schema export root `lib/db/schema/index.ts`, using the same PostgreSQL dialect and an isolated temporary output directory. It asserts that all 10 catalog enums are present in generated SQL and that the enum-only foundation emits no table DDL.
- The disposable-tooling smoke test remains separate; it does not substitute for this actual-project-schema gate. Generated probe files remain under the workflow artifact directory and are not committed to `drizzle/migrations`.
- The workflow retains `contents: read`; it has no commit/push/ref-update job. All repository changes remain manually controlled.
- PR #73 remains Open / Draft / Unmerged. This commit does not merge or change PR state.

**Next:** validate this new generation gate on its exact HEAD. If it passes, begin the first bounded table-schema batch (calendar/reference data), preserving exact PostgreSQL catalog names, types, nullability, defaults, indexes, and checks. Do not switch runtime Prisma queries or create production migrations in this batch.


## 6.38 D1.10 generated-enum SQL assertion correction (2026-12-25)

- The first real-schema generation run [51714699382](https://github.com/lza/calendar/actions/runs/51714699382) successfully loaded the project schema and generated an SQL file containing all 10 enum declarations, with zero tables. The check failed because its dynamically constructed regular expression incorrectly escaped the SQL identifier separator and whitespace tokens; this was a probe assertion defect, not a Drizzle schema-loading or generation failure.
- Inspected the exact generated artifact `drizzle-dependency-probe/project-migrations/0000_zippy_micromax.sql`. Drizzle emits declarations in the form `CREATE TYPE "public"."UserRole" AS ENUM(...)`, followed by statement-breakpoint markers. Replaced the fragile dynamic regular expression with a direct assertion against this exact qualified declaration format.
- The corrected check still requires all 10 named enums, rejects unexpected table DDL, and checks that source schema/config/migration directories are not modified by the probe. Generated SQL remains in the temporary probe directory only.
- The dependency probe is not considered accepted until this correction passes on a new exact HEAD. No table modules or runtime ORM changes are being advanced before that gate is green.


## 6.39 D1.10 calendar/reference-data schema batch 1 (2026-12-25)

- Exact-HEAD validation for parent `31af57450719a554dd705c7fb4babc155d9cf0b9` is green: Push CI [51714971019](https://github.com/lza/calendar/actions/runs/51714971019), PR CI [51714976654](https://github.com/lza/calendar/actions/runs/51714976654), Drizzle Dependency Probe [51714976646](https://github.com/lza/calendar/actions/runs/51714976646), and PostgreSQL 16 Catalog Audit [51714976648](https://github.com/lza/calendar/actions/runs/51714976648). PR CI completed independent migration validation, typecheck, database tests, production build, and container validation. The real project-schema SQL generation step now passed.
- Added `lib/db/schema/calendar.ts` with the first five catalog-backed table declarations: `CalendarSettings`, `CustomFestival`, `ChinaFestival`, `StatutoryRuleSet`, and `AnnualHolidaySchedule`; exported them from `lib/db/schema/index.ts`.
- Definitions follow the PostgreSQL 16 catalog's exact physical table/column names, column order, PostgreSQL types, nullability, defaults, timestamp precision/time-zone behavior, unique/index names and column order. The four existing CHECK constraints are represented explicitly with their catalog names and predicates.
- This batch represents 5 of the 24 application tables, 16 of the 88 indexes (including primary-key indexes), and 4 of the 22 CHECK constraints. The catalog artifact also contains the Prisma migration bookkeeping table, which is not an application model.
- No physical FK, relation helper, trigger, runtime database client, repository/service query, or Drizzle migration was introduced. Prisma remains the only business ORM. No historical migration file was modified.
- `id` columns intentionally have no database default: Prisma's `@default(uuid())` is client-generated in the current schema/catalog. `updatedAt` columns intentionally have no default, matching the catalog.
- Validation boundary: the source schema batch is now authored but has not yet passed a fresh PostgreSQL 16 Drizzle-generated-DDL apply and full catalog parity comparison. Do not mark D1.10 complete or switch runtime code until that comparison passes.

**Next:** run the read-only project-schema generation probe on this exact HEAD, inspect the generated SQL for these five tables, then build a dedicated parity gate that compares generated declarations against the authoritative PostgreSQL 16 catalog before adding the next domain batch.


## 6.40 D1.10 project-schema probe expanded for table batch 1 (2026-12-25)

- Exact HEAD `40beacafd85a88180ec23572fe3a529bc68f95b0`: Push CI [51715562974](https://github.com/lza/calendar/actions/runs/51715562974) and PR CI [51715567515](https://github.com/lza/calendar/actions/runs/51715567515) passed; PostgreSQL 16 Catalog Audit [51715567579](https://github.com/lza/calendar/actions/runs/51715567579) passed. The Drizzle Dependency Probe [51715567510](https://github.com/lza/calendar/actions/runs/51715567510) failed only at the project-schema assertion step.
- Inspected the uploaded generated SQL artifact `drizzle-dependency-probe/project-migrations/0000_cool_sprite.sql`. Drizzle Kit successfully loaded the real project schema and generated all 10 enums, the five intended application tables, 11 explicitly named secondary/unique indexes, primary-key constraints, and all four declared CHECK constraints. It generated no foreign keys.
- Root cause: the probe still contained the prior enum-only-stage assertion that rejected any `CREATE TABLE` or `ALTER TABLE`. That assertion became stale when the first five table declarations were added. This is a gate-maintenance defect, not a TypeScript, schema-loading, or SQL-generation failure.
- Updated the probe to assert the five expected table names and exact count, all 10 enums, all 11 named non-primary indexes, all four named CHECK constraints, and absence of physical foreign-key DDL. Added `drizzle.config.ts` and `lib/db/schema/**` to the workflow path filters so future schema-only edits trigger this gate.
- The separate PostgreSQL 16 historical migration/catalog audit remains green and unchanged. This probe validates generated DDL shape only; it does not yet prove full parity with the authoritative catalog or apply the Drizzle-generated SQL to a fresh PostgreSQL 16 database.
- No automatic commit/push job was introduced. Repository writes remain manually controlled. PR #73 remains Open / Draft / Unmerged.

**Next:** validate the updated gate on a new exact HEAD. If it passes, inspect and compare generated table/index/check definitions against the PostgreSQL 16 catalog artifact before adding another table batch. No runtime ORM switch or Drizzle migration until full catalog parity is demonstrated.


## 6.41 D1.10 PostgreSQL 16 catalog comparison — enum order correction (2026-12-25)

- Exact HEAD `d15070ac66b954b0889d485de96ce23ffcbd5582` passed Push CI [51716233228](https://github.com/lza/calendar/actions/runs/51716233228), PR CI [51716238756](https://github.com/lza/calendar/actions/runs/51716238756), Drizzle Dependency Probe [51716238752](https://github.com/lza/calendar/actions/runs/51716238752), and PostgreSQL 16 Catalog Audit [51716238802](https://github.com/lza/calendar/actions/runs/51716238802). PR Agent Review was skipped and is non-blocking.
- Inspected both exact-HEAD artifacts: generated project DDL and PostgreSQL 16.16 catalog export. The first five application tables contain 60 columns; generated SQL includes all five tables, 11 named secondary/unique indexes, five primary keys, and four CHECK constraints. PostgreSQL catalog confirms the corresponding five tables, 16 indexes including primary keys, and nine constraints including primary keys. The project schema declares all 10 enums / 41 labels; catalog-wide totals remain 25 tables including Prisma migration bookkeeping, 233 columns, 89 indexes, 48 constraints, and zero user-defined triggers.
- The comparison found one real parity defect: PostgreSQL enum label order for `AuthKeyStatus` is `ACTIVE, RETIRING, RETIRED, PREPARED`, not the Prisma source's declaration order. Historical migration evidence explains this: the initial migration created `ACTIVE, RETIRING, RETIRED`, and the later forward migration appended `PREPARED` using `ALTER TYPE ... ADD VALUE`. PostgreSQL enum order is observable and must follow the live catalog, not the current Prisma declaration order.
- Corrected `lib/db/schema/enums.ts` to the catalog order. Expanded the read-only dependency probe to assert the exact label sequence for all 10 enums, rather than merely checking that enum names exist. This prevents future schema declarations from silently changing PostgreSQL enum sort semantics.
- The remaining first-batch table/column types, nullability, named indexes, and CHECK constraint names/predicates matched the catalog review. The enum order mismatch means the first batch is **not yet accepted** until the correction passes the new exact-HEAD probe and catalog audit.
- No historical Prisma migration was modified. No Drizzle migration, runtime client, repository/query, physical FK, or trigger was introduced. Prisma remains the only business ORM. GitHub Actions remains read-only; repository commits and pushes are manually controlled.

**Next:** validate the enum-order correction on its exact HEAD. If the probe and catalog audit pass, record D1.10 batch 1 as catalog-parity accepted and then proceed to the next bounded table group. PR #73 remains Open / Draft / Unmerged.


## 6.42 D1.10 clean PostgreSQL 16 Drizzle catalog parity gate (2026-12-25)

- The exact HEAD `4f8b0d90fd066a3c8b651409db780f53f046c206` passed Push CI [51716805080](https://github.com/lza/calendar/actions/runs/51716805080), PR CI [51716810293](https://github.com/lza/calendar/actions/runs/51716810293), Drizzle Dependency Probe [51716810300](https://github.com/lza/calendar/actions/runs/51716810300), and PostgreSQL 16 historical Catalog Audit [51716810298](https://github.com/lza/calendar/actions/runs/51716810298). PR #73 remains Open / Draft / Unmerged.
- Inspected exact-HEAD artifacts. Correction to the prior progress note: the first five tables contain **60 columns** (not 63). Their DDL has 5 primary keys, 11 named secondary/unique indexes (16 indexes total), and 4 CHECK constraints (9 constraints including primary keys). The 10 enums contain 41 labels, including corrected `AuthKeyStatus` catalog order.
- The historical catalog audit applies unchanged Prisma migrations to a disposable PostgreSQL 16 database and exports the live catalog. The dependency probe generates Drizzle DDL and checks its structure, but does not apply that DDL to PostgreSQL. A fresh-database apply-and-compare gate is therefore required before accepting this batch.
- Added `scripts/validate-drizzle-schema-catalog.mjs` and extended the PostgreSQL 16 Catalog Audit workflow. It generates DDL from the actual `lib/db/schema/index.ts`, creates a separate disposable `calendar_drizzle_candidate_test` database, applies every generated statement, exports its real PostgreSQL catalog, and compares the five tables, all columns, ten enums / 41 labels, indexes, constraints, and triggers against the historical Prisma-migration catalog.
- The new gate expects 5 tables, 60 columns, 41 enum labels, 16 indexes, 9 constraints, and zero triggers. It compares actual catalog definitions (column types/defaults/nullability, index definitions, constraint definitions, and enum sort order), not only object names.
- No historical Prisma migration is modified. This remains schema validation only: no Drizzle migration is committed, no business runtime ORM/query is switched, no physical FK or trigger is introduced, and Prisma remains the only business ORM. All DB state is disposable test data.
- **Acceptance status:** first-batch Schema parity is pending the new exact-HEAD clean PostgreSQL 16 apply-and-compare workflow. Do not start the next table batch until this gate passes.

**Next:** verify the new clean-database catalog gate and all other required CI checks on the exact new HEAD. If exact parity passes, mark D1.10 batch 1 accepted and proceed to the next bounded schema group. Keep PR #73 Open / Draft / Unmerged; GitHub Actions remains read-only and all commits/pushes remain manually controlled.


## 6.43 D1.10 fresh-catalog comparator diagnostics (2026-12-25)

- Exact HEAD `ec9a4a6506096e4213c089a5d90fcf90d80f47c2`: Push CI and PR CI passed; Drizzle Dependency Probe passed; the fresh PostgreSQL 16 apply-and-compare step failed after successfully applying generated DDL and exporting the candidate catalog.
- The initial comparator compared raw `JSON.stringify` output for whole arrays. This produced an unhelpful category-level failure and did not expose row/field-level differences. The candidate counts were 5 tables, 60 columns, 41 enum labels, 16 indexes, 9 constraints, and 0 triggers.
- Replaced whole-array string comparison with identity-keyed catalog comparison and canonical object serialization. It now reports missing/unexpected rows and exact differing fields, while preserving enum order through PostgreSQL `sort_order`, column order through `ordinal_position`, and strict checks for all catalog attributes.
- The candidate catalog artifact is now uploaded even when parity validation fails, so future CI failures retain the complete expected/actual evidence for diagnosis. No mismatch is ignored or normalized away.
- This is a diagnostic-quality improvement only. It does not mark batch 1 accepted, relax parity requirements, change application schema, modify historical migrations, switch runtime ORM, or introduce automatic commits/pushes.
- PR #73 remains Open / Draft / Unmerged.

**Next:** run the improved comparator on a new exact HEAD. Fix any reported schema-level mismatches, then require a zero-difference fresh PostgreSQL 16 comparison and all required CI checks before accepting batch 1.


## 6.44 D1.10 timestamp default parity correction (2026-12-25)

- Exact HEAD `6ae169474789d589d53317e20b287dbb99f51465` passed PR CI [51724151491](https://github.com/lza/calendar/actions/runs/51724151491) and Drizzle Dependency Probe [51724151465](https://github.com/lza/calendar/actions/runs/51724151465); PostgreSQL 16 Catalog Audit [51724151489](https://github.com/lza/calendar/actions/runs/51724151489) failed only at fresh-catalog parity. Push CI entry checks completed successfully; PR CI covers the shared quality gates for this HEAD.
- The improved row-level comparator isolated the exact remaining mismatch: all five `createdAt` timestamp columns used Drizzle `.defaultNow()`, which generated PostgreSQL default `now()`, while the historical catalog stores `CURRENT_TIMESTAMP`. Counts, object identities, other fields, enum order, indexes and constraints were otherwise consistent in the reported diff.
- Corrected the five `createdAt` declarations in `lib/db/schema/calendar.ts` to explicit SQL defaults `sql\x60CURRENT_TIMESTAMP\x60`. This preserves the historical catalog expression rather than weakening comparator semantics. No other schema attributes or validation thresholds are changed.
- No historical Prisma migration is modified; no runtime ORM switch, repository/query, or Drizzle migration is introduced. Prisma remains the runtime ORM. Actions remain read-only; repository writes remain manually controlled.
- **Acceptance remains pending** until a new exact HEAD passes fresh PostgreSQL 16 apply-and-compare with zero differences and all required CI checks. PR #73 remains Open / Draft / Unmerged.

**Next:** validate the timestamp-default correction on its exact HEAD. Only after a zero-difference catalog comparison may D1.10 batch 1 be accepted and batch 2 begin.


## 6.45 D1.10 first-batch acceptance and second-batch auth-core schema (2026-12-25)

- Exact HEAD `eb6bc34e7257b53128c9ee6016d87e4d526eaa63` passed Push CI [51725020788](https://github.com/lza/calendar/actions/runs/51725020788), PR CI [51725025000](https://github.com/lza/calendar/actions/runs/51725025000), Drizzle Dependency Probe [51725024950](https://github.com/lza/calendar/actions/runs/51725024950), and PostgreSQL 16 Catalog Audit [51725024931](https://github.com/lza/calendar/actions/runs/51725024931). The fresh PostgreSQL 16 candidate database successfully applied generated Drizzle DDL and matched the historical catalog with zero row/field differences. D1.10 batch 1 is accepted: 5 tables, 60 columns, 41 enum labels, 16 indexes, 9 constraints, 0 triggers.
- Started bounded batch 2 for core identity/authentication tables: `User`, `UserCredential`, `AuthDevice`, `AuthSession`, and `DeviceEnrollmentChallenge`. Declarations follow catalog column order and exact nullability, defaults, enum use, named indexes, partial unique index, and CHECK predicates. No physical foreign keys or relation helpers are added.
- Expanded the fresh-catalog validator to compare both batches as one cumulative schema: 10 tables, 109 columns, 41 enum labels, 35 indexes, 20 constraints, and zero triggers. Expanded the dependency probe to assert the new table/index/check declarations. Added schema and Drizzle config path filters to the Catalog Audit workflow so schema-only changes cannot bypass the full PostgreSQL parity gate.
- This is schema-only work. No Drizzle migration is committed, Prisma remains the only runtime ORM, and no historical migration is changed. GitHub Actions remain read-only; no bot commit/push behavior is introduced.
- **Batch 2 acceptance is pending** a new exact-HEAD dependency probe, PR CI, and fresh PostgreSQL 16 apply-and-compare with zero differences. PR #73 remains Open / Draft / Unmerged.

**Next:** inspect exact-HEAD CI results. Resolve any SQL/catalog differences without weakening parity checks; only then accept batch 2 and select the next domain group.


## 6.46 D1.10 auth-core PostgreSQL bytea declaration correction (2026-12-25)

- Exact parent HEAD `a95317ae3cc853714e9d67e4ea7c44ab2c6bdd9a` had Push CI success [51725606452](https://github.com/lza/calendar/actions/runs/51725606452), but PR CI [51725612551](https://github.com/lza/calendar/actions/runs/51725612551), Drizzle Dependency Probe [51725612511](https://github.com/lza/calendar/actions/runs/51725612511), and PostgreSQL 16 Catalog Audit [51725612531](https://github.com/lza/calendar/actions/runs/51725612531) failed.
- All three failures had one root cause: the installed `drizzle-orm/pg-core` version 0.45.4 does not export `bytea`. Typecheck reported TS2305 and Drizzle Kit runtime reported `bytea is not a function`; the catalog job's missing generated SQL was a downstream symptom, not a separate parity mismatch.
- Replaced the unsupported import with Drizzle `customType<{ data: Buffer; driverData: Buffer }>` whose PostgreSQL data type is exactly `bytea`. This keeps the physical PostgreSQL type unchanged and uses the driver's Buffer representation; no catalog comparison was weakened.
- Manual source commits: `4789c210bf95c7f2e0d02496e41f8d0121cec9cf` (custom bytea declaration) and `7afbddbb5d638b2c61fc89726a4b9a7fa85421c6` (imports-before-declarations formatting). Current branch HEAD at this record is `7afbddbb5d638b2c61fc89726a4b9a7fa85421c6`.
- The first correction commit's Push run [51725919492](https://github.com/lza/calendar/actions/runs/51725919492) was cancelled after a subsequent manual formatting commit superseded its HEAD. PR checks observed for the intermediate commit `4789c210...` were queued/in progress at the time of inspection and do not validate the final `7afbddbb...` HEAD.
- No local pnpm command was run in this environment. No automatic Actions commit/push job was reintroduced; repository changes were committed manually. No Drizzle runtime query, business repository, migration, or historical Prisma migration changed.
- PR #73 remains Open / Draft / Unmerged. PR #72 remains Open / Draft / Unmerged.

**Acceptance status:** batch 2 remains pending. The final `7afbddbb...` HEAD must pass its own PR CI, Drizzle Dependency Probe, and fresh PostgreSQL 16 apply-and-compare Catalog Audit with zero differences before it is accepted.

**Next:** inspect the exact-HEAD workflow runs after the status-record commit. If checks expose a Buffer typing/driver mapping issue or catalog mismatch, correct the declaration to preserve bytea exactly; do not substitute text/JSON or relax the comparator. Only after all exact-HEAD gates pass should batch 2 be accepted and the next bounded schema group begin.


## 6.47 D1.10 PostgreSQL catalog visible-column ordinal normalization (2026-12-25)

- Exact HEAD `e32084feee45219caa6e99aaa3eada5aea73158d` passed Push CI [51725968051](https://github.com/lza/calendar/actions/runs/51725968051), PR CI [51725973629](https://github.com/lza/calendar/actions/runs/51725973629), and Drizzle Dependency Probe [51725973626](https://github.com/lza/calendar/actions/runs/51725973626). Fresh PostgreSQL 16 Catalog Audit [51725973684](https://github.com/lza/calendar/actions/runs/51725973684) failed with five column-identity mismatches, all confined to the `User` table.
- Inspected the exact expected and candidate catalog artifacts. All 109 columns and all other categories had matching counts; the actual `User` table's visible columns were in the correct logical order and had matching names/types/nullability/defaults. The historical table has a dropped-column slot at physical `pg_attribute.attnum=8`, so its visible columns have attnum values 9–12 where a freshly created candidate table naturally has dense attnum values 8–11. This historical storage gap caused the comparator's identity key to misalign four columns and report one missing plus one unexpected row.
- Corrected `scripts/export-postgres-catalog.mjs` to report `row_number() OVER (PARTITION BY c.oid ORDER BY a.attnum)` as visible `ordinal_position`, rather than exposing raw `attnum`. This preserves and verifies the relative order of all non-dropped columns while excluding a non-semantic physical storage gap that cannot be recreated by a normal CREATE TABLE statement.
- No schema field, column type, nullability, default, index, constraint, enum, or parity threshold was changed. The validator remains strict for the order of all visible columns and all other catalog attributes. No historical migration was modified.
- Manual commit: `4238e83079eeb43e7797a09fe99c1c4a6b6f922e` — `fix(db): normalize visible catalog column ordinals`.
- Batch 2 remains pending until a new exact-HEAD PR CI, dependency probe, and fresh PostgreSQL 16 apply-and-compare audit all pass. PR #73 remains Open / Draft / Unmerged; GitHub Actions remains read-only.

**Next:** validate the visible-column ordinal correction on its exact HEAD. If the catalog audit reports any remaining mismatch, inspect the actual fields and correct the schema/export logic without relaxing semantic parity. Do not start the next schema batch until exact-HEAD gates are green.


## 6.48 D1.10 second-batch acceptance and third-batch key-management schema (2026-12-25)

- Exact HEAD `144eedde45ab9adfcc10e6aca07c136088496eb8` passed Push CI [51726624014](https://github.com/lza/calendar/actions/runs/51726624014), PR CI [51726630408](https://github.com/lza/calendar/actions/runs/51726630408), Drizzle Dependency Probe [51726630328](https://github.com/lza/calendar/actions/runs/51726630328), and PostgreSQL 16 Catalog Audit [51726630370](https://github.com/lza/calendar/actions/runs/51726630370). The fresh candidate database applied the generated Drizzle DDL and matched the historical catalog with zero differences. D1.10 batch 2 is accepted: 10 tables, 109 columns, 41 enum labels, 35 indexes, 20 constraints, and zero triggers.
- Began bounded batch 3 for key-management metadata: `OpaqueServerKeyVersion` and `AuthKeyRotation`. The schema preserves historical column order, PostgreSQL enum types/defaults, partial unique indexes (one active key per purpose and one in-flight rotation), the constant-expression uniqueness guard, and all three CHECK constraints. No key material or secret values are stored in these metadata tables.
- Added `lib/db/schema/auth-keys.ts`, exported it from the single Drizzle schema entry point, and expanded the fresh PostgreSQL 16 parity validator and dependency probe to require 12 tables, 126 columns, 41 enum labels, 44 indexes, 26 constraints, and zero triggers.
- This remains schema-only. No key rotation workflow is enabled or executed, no KEK rotation is performed, no Drizzle migration/runtime query is introduced, Prisma remains the only business ORM, and no historical migration is modified. GitHub Actions remain read-only; all repository commits and pushes remain manually controlled.
- **Batch 3 acceptance is pending** exact-HEAD PR CI, dependency probe, and fresh PostgreSQL 16 apply-and-compare Catalog Audit with zero differences. PR #73 remains Open / Draft / Unmerged; PR #72 remains Open / Draft / Unmerged.

**Next:** validate the key-management schema against the historical PostgreSQL 16 catalog. If the partial-index or expression-index DDL differs, correct the Drizzle declaration to reproduce the catalog exactly; do not relax the comparator or execute key rotation.


## 6.49 D1.10 third-batch Catalog mismatch and correction (2026-12-25)

- Exact HEAD `3399a2024a2e0ecca34948ff4ed45a999311b34c`: Push CI [51727558731](https://github.com/lza/calendar/actions/runs/51727558731), PR CI [51727563286](https://github.com/lza/calendar/actions/runs/51727563286), and Drizzle Dependency Probe [51727563346](https://github.com/lza/calendar/actions/runs/51727563346) passed. PostgreSQL 16 Catalog Audit [51727563248](https://github.com/lza/calendar/actions/runs/51727563248) failed on one real catalog difference.
- Root cause: historical `OpaqueServerKeyVersion_id_purpose_key` is a PostgreSQL UNIQUE constraint, while the first Drizzle declaration emitted only a unique index. Although both enforce uniqueness, they are not catalog-equivalent: the candidate lacked the named constraint row.
- Corrected the declaration from `uniqueIndex(...)` to Drizzle's table-level `unique(...).on(id, purpose)`, preserving the exact constraint name and column order. The corresponding unique index remains generated by PostgreSQL as part of the constraint.
- No comparator relaxation, migration history edits, key operations, or key rotation. Batch 3 remains pending a fresh exact-HEAD PostgreSQL 16 catalog audit and all other required checks.


## 6.50 D1.10 third-batch UNIQUE-constraint probe correction (2026-12-25)

- Exact HEAD `07f979a32101fa8bcd007f8e12cf36ef236a50ef`: Push CI [51728273878](https://github.com/lza/calendar/actions/runs/51728273878), PR CI [51728281335](https://github.com/lza/calendar/actions/runs/51728281335), and PostgreSQL 16 Catalog Audit [51728281306](https://github.com/lza/calendar/actions/runs/51728281306) succeeded. Drizzle Dependency Probe [51728281300](https://github.com/lza/calendar/actions/runs/51728281300) failed in its generated-SQL assertion, not in dependency resolution, SQL generation, or catalog parity.
- The failure was caused by the probe treating `OpaqueServerKeyVersion_id_purpose_key` as an `INDEX` declaration after the schema was correctly changed to Drizzle's table-level `unique(...).on(id, purpose)`. Drizzle emits this object as a named table UNIQUE constraint; PostgreSQL creates its backing unique index as part of that constraint. The clean PostgreSQL 16 catalog audit already confirmed exact historical catalog parity.
- Updated the read-only dependency probe to assert this object separately as `CONSTRAINT "<name>" UNIQUE`, and removed it from the standalone index assertion list. The probe's expected shape now distinguishes 31 standalone secondary indexes, 12 primary keys, and one named UNIQUE constraint (whose backing index remains part of the 44-index PostgreSQL catalog total).
- No schema semantics, comparator strictness, migration history, or dependency policy were relaxed. No Actions auto-commit/push behavior is present or authorized.
- **Batch 3 remains pending** until the corrected probe and all required gates pass on the new exact HEAD. PR #73 and PR #72 remain Open / Draft / Unmerged.

**Next:** validate the probe correction on the new exact HEAD. Accept batch 3 only after PR CI, dependency probe, and fresh PostgreSQL 16 catalog audit pass; retain the current PR states.


## 6.51 D1.10 third-batch key-management schema acceptance (2026-12-25)

- Exact branch HEAD `1f438185079f019edec503c777edf2533f6ecb0a` passed all required checks: Push CI [51729690112](https://github.com/lza/calendar/actions/runs/51729690112); PR CI [51729697316](https://github.com/lza/calendar/actions/runs/51729697316), including independent PostgreSQL migration validation and typecheck/tests/build/container; Drizzle Dependency Probe [51729697302](https://github.com/lza/calendar/actions/runs/51729697302); and fresh PostgreSQL 16 historical Catalog Audit [51729697325](https://github.com/lza/calendar/actions/runs/51729697325).
- The corrected dependency probe separately asserts `OpaqueServerKeyVersion_id_purpose_key` as a named table UNIQUE constraint, rather than incorrectly requiring it to appear in the standalone index declaration list. The catalog audit passed with exact historical parity.
- D1.10 batch 3 is **accepted**: 12 tables, 126 columns, 41 enum labels, 44 indexes, 26 constraints, and zero triggers.
- The third batch remains schema-only: no Drizzle runtime query/client, no Drizzle migration applied to the application database, no key material stored, and no key rotation workflow enabled or executed. Prisma remains the runtime business ORM. Historical migrations and the strict catalog comparator remain unchanged.
- PR #73 remains Open / Draft / Unmerged and stacked on PR #72; PR #72 remains Open / Draft / Unmerged. GitHub Actions remain read-only; repository edits, commits, and pushes are manually controlled.

**Next:** inventory the remaining historical tables against the Prisma schema and catalog baseline, then define the next bounded schema batch. Do not begin runtime ORM cutover, create/apply Drizzle migrations, or execute KEK rotation as part of schema parity work.

## 6.52 D1.10 fourth-batch security schema implementation (2026-12-25)

- After exact HEAD `ad357dc39e37d09011affdc3038f4f79e2fbfd74` passed Push CI, PR CI, Drizzle Dependency Probe, and PostgreSQL 16 Catalog Audit, started the bounded fourth schema-parity batch.
- Added `lib/db/schema/auth-security.ts` for `RecoveryChallenge`, `SecureChannel`, `AuthAuditEvent`, and `AuthRateLimit`; exported it from the single Drizzle schema entry point.
- Column order, types, nullability, defaults, enum usage, named indexes, and primary keys were taken from the historical PostgreSQL 16 catalog artifact. `CURRENT_TIMESTAMP` defaults are explicit. `bytea`, `jsonb`, and `bigint` use matching Drizzle types.
- Extended the catalog comparator and dependency probe to cover 16 tables, 165 columns, 41 enum labels, 58 indexes, 30 constraints, and zero triggers. Strict field-by-field comparison remains enabled; no foreign keys are introduced.
- Schema-only: no runtime ORM cutover, new/applied migration, SecureChannel lifecycle change, KEK rotation, or historical migration modification.
- Fourth batch passed all exact-HEAD gates on `7cb674c9056e60266f3f06c109a77716cf8e4ef3`: Push CI [51731586064](https://github.com/lza/calendar/actions/runs/51731586064), PR CI [51731592729](https://github.com/lza/calendar/actions/runs/51731592729), Drizzle Dependency Probe [51731592605](https://github.com/lza/calendar/actions/runs/51731592605), and PostgreSQL 16 Catalog Audit [51731592596](https://github.com/lza/calendar/actions/runs/51731592596). The audit applied the generated DDL to a clean PostgreSQL 16.16 database and confirmed exact parity with zero differences: 16 tables, 165 columns, 41 enum labels, 58 indexes, 30 constraints, and zero triggers. D1.10 batch 4 is **accepted**.
- The Drizzle Kit BigInt serialization correction maps the three PostgreSQL `bigint` counters to JavaScript `number`; the physical type/default and catalog shape remain identical. Dependency probe, typecheck, PostgreSQL tests, build, Caddy validation, migration immutability, and zero-FK/trigger gates all passed.
- No runtime ORM cutover, application migration, business repository/query, SecureChannel lifecycle change, KEK rotation, or historical migration modification occurred. GitHub Actions remain read-only; no bot commit/push behavior was introduced.


## 6.53 D1.10 fourth-batch Drizzle Kit bigint serialization correction (2026-12-25)

- Exact HEAD `b768e7c1cc9d14d06f389dacf046c7664e3bc166` passed PR CI [51731117205](https://github.com/lza/calendar/actions/runs/51731117205) and Push CI [51731108949](https://github.com/lza/calendar/actions/runs/51731108949), but the Drizzle Dependency Probe [51731117174](https://github.com/lza/calendar/actions/runs/51731117174) and PostgreSQL 16 Catalog Audit [51731116994](https://github.com/lza/calendar/actions/runs/51731116994) failed while generating DDL from the actual project schema.
- Both failures share one cause: Drizzle Kit 0.31.11 attempted to JSON-serialize JavaScript `BigInt` values from the three `SecureChannel` counters, throwing `Do not know how to serialize a BigInt`. The catalog validator's subsequent missing-SQL error was downstream of the same generation failure; no PostgreSQL catalog mismatch was reached.
- Changed only the JavaScript mapping for the three PostgreSQL `bigint` counter columns from Drizzle `mode: "bigint"` / `0n` defaults to `mode: "number"` / `0` defaults. The physical PostgreSQL type remains `bigint`, the SQL default remains zero, and the historical catalog comparator remains strict. This treats these bounded operational counters as safe-integer application values; if future requirements need values beyond JavaScript's safe-integer range, use an exact string-backed mapping that Drizzle Kit can serialize.
- No migration, runtime query, business behavior, historical migration, or automated Actions commit/push behavior changed. Fourth-batch acceptance remains pending all exact-HEAD gates.

**Next:** validate this serialization-only correction on its exact HEAD with Push CI, PR CI, dependency probe, and a fresh PostgreSQL 16 apply-and-compare audit. Do not accept batch 4 or begin batch 5 until all checks pass.


## 6.54 D1.10 fourth-batch security schema acceptance (2026-12-25)

- Exact HEAD `7cb674c9056e60266f3f06c109a77716cf8e4ef3` passed Push CI [51731586064](https://github.com/lza/calendar/actions/runs/51731586064), PR CI [51731592729](https://github.com/lza/calendar/actions/runs/51731592729), Drizzle Dependency Probe [51731592605](https://github.com/lza/calendar/actions/runs/51731592605), and PostgreSQL 16 Catalog Audit [51731592596](https://github.com/lza/calendar/actions/runs/51731592596).
- PR CI passed independent historical migration validation, TypeScript typecheck, PostgreSQL tests, production build, Caddy ingress validation, static DB policy, and zero physical FK/user-trigger checks. Push CI correctly detected the open PR and skipped duplicate shared quality gates; it passed its branch-routing job. The separate PR CI run executed those shared gates successfully.
- The dependency probe successfully generated SQL from the actual project schema entry point, checked all ten enum label sequences and all sixteen tables, all named secondary indexes/primary keys, the named UNIQUE constraint and CHECK constraints, zero FKs, and drizzle-zod with Zod 4.
- The fresh PostgreSQL 16.16 candidate database applied the generated Drizzle DDL and matched the historical catalog exactly with **zero differences**: 16 tables, 165 columns, 41 enum labels, 58 indexes, 30 constraints, and zero triggers. Artifact `postgres-catalog.zip` (run 51731592596, artifact 17827298206) records the candidate comparison summary and an immutable historical migration SHA-256 manifest.
- D1.10 batch 4 is **accepted**. The fourth batch remains schema-only: no Drizzle runtime query/client, no application migration generated/applied, no business behavior change, no SecureChannel lifecycle change, no KEK rotation, and no historical migration modification. GitHub Actions remain read-only; repository commits/pushes remain manually controlled.
- PR #73 remains Open / Draft / Unmerged and stacked on PR #72; PR #72 remains Open / Draft / Unmerged.

**Next:** inventory the remaining historical tables and Prisma models, group the next bounded schema parity batch, and continue exact PostgreSQL catalog comparison. Do not start runtime ORM cutover or migration generation/application until the full schema parity and subsequent migration-toolchain gates are accepted.


## 6.55 D1.10 remaining-table inventory and fifth-batch OPAQUE account recovery schema (2026-12-25)

- Exact HEAD `b207b4ec0e22c1701c1274d95b85724fabaac4fc` passed its own Push CI [51735845096](https://github.com/lza/calendar/actions/runs/51735845096), PR CI [51735849954](https://github.com/lza/calendar/actions/runs/51735849954), Drizzle Dependency Probe [51735849940](https://github.com/lza/calendar/actions/runs/51735849940), and PostgreSQL 16 Catalog Audit [51735849874](https://github.com/lza/calendar/actions/runs/51735849874). PR Agent Review was skipped and is non-blocking. PR #73 remains Open / Draft / Unmerged.
- Inspected the exact historical PostgreSQL 16.16 catalog artifact and the full Prisma schema. The historical catalog contains 25 tables: 24 application models plus the Prisma migration metadata table `_prisma_migrations`. Sixteen application tables are already represented by accepted Drizzle schema batches 1–4; eight application tables remain. `_prisma_migrations` is migration-tool metadata and is intentionally excluded from the Drizzle application schema.
- Remaining application tables: `OpaqueAccountRecovery`, `OpaqueAccountRecoveryToken`, `OpaqueLoginState`, `OpaqueRecoveryCode`, `OpaqueRecoveryRegistrationChallenge`, `OpaqueRegistrationChallenge`, `PasswordResetEmailControl`, and `PasswordResetToken`.
- Fifth batch is bounded to the four-table OPAQUE account-recovery group: `OpaqueAccountRecovery`, `OpaqueAccountRecoveryToken`, `OpaqueRecoveryCode`, and `OpaqueRecoveryRegistrationChallenge`. This group adds 32 columns, 18 indexes including four primary keys, and nine CHECK/PK constraints; no new enum labels are required.
- Added `lib/db/schema/auth-recovery.ts` and exported it from the single schema entry point. The declarations preserve historical column order, PostgreSQL types, enum defaults, unique/partial indexes, index names, and CHECK constraints. No physical foreign keys are introduced.
- Updated the fresh PostgreSQL 16 catalog comparator and read-only dependency probe to require 20 application tables, 197 columns, 41 enum labels, 76 indexes, 39 constraints, and zero triggers. The comparator remains strict and continues to compare exact catalog definitions.
- This batch remains schema-only: no Drizzle runtime ORM cutover, application migration generation/application, OPAQUE recovery behavior change, credential issuance/revocation change, or historical Prisma migration modification. GitHub Actions remain read-only; commits and pushes remain manually controlled.
- **Fifth-batch acceptance is pending** exact-HEAD Push CI, PR CI, Drizzle Dependency Probe, and fresh PostgreSQL 16 apply-and-compare Catalog Audit with zero differences. PR #73 and PR #72 remain Open / Draft / Unmerged.

**Next:** inspect the exact fifth-batch HEAD's four required workflows. Correct any generated DDL or catalog mismatch without weakening the comparator; only after all exact-HEAD gates pass accept batch 5 and plan the remaining four application tables in bounded groups.


## 6.56 D1.10 fifth-batch acceptance and final four-table inventory (2026-12-25)

- Exact fifth-batch HEAD `607bb8442f6588b191cba49929836b25e29f1e17` passed its own Push CI [51736778514](https://github.com/lza/calendar/actions/runs/51736778514), PR CI [51736784748](https://github.com/lza/calendar/actions/runs/51736784748), Drizzle Dependency Probe [51736784736](https://github.com/lza/calendar/actions/runs/51736784736), and PostgreSQL 16 Catalog Audit [51736784735](https://github.com/lza/calendar/actions/runs/51736784735). PR Agent Review [51736784723](https://github.com/lza/calendar/actions/runs/51736784723) was skipped and is non-blocking. Both PR CI jobs passed: independent PostgreSQL migration validation, and TypeScript typecheck / PostgreSQL tests / Next.js build / container validation.
- Downloaded and inspected the Catalog Audit artifact `postgres-16-catalog-and-legacy-hashes-56449fe533621da885c6cb2a612833d94b1e3d9d` (artifact ID `17829845302`). Candidate PostgreSQL 16.16 catalog reports exactly 20 tables, 197 columns, 41 enum labels, 76 indexes, 39 constraints, zero physical foreign keys, zero triggers, and `comparison.differences = []`. The historical baseline remains 25 tables / 233 columns / 89 indexes / 48 constraints (including `_prisma_migrations` metadata); candidate schema contains the expected 20 application tables.
- **D1.10 fifth batch formally accepted.** The four OPAQUE account recovery tables now have exact catalog parity.
- Inspected all four remaining application tables in both Prisma schema and historical catalog. Remaining tables are `OpaqueLoginState` (9 columns; 3 secondary indexes, including one partial unique index), `OpaqueRegistrationChallenge` (6 columns; 3 secondary indexes, including one partial unique index), `PasswordResetEmailControl` (8 columns; four CHECK constraints, singleton ID default/check and clock_timestamp defaults), and `PasswordResetToken` (5 columns; unique tokenHash plus user/expiry index).
- Next bounded batch (sixth): only `OpaqueLoginState` and `OpaqueRegistrationChallenge`, because they are the same OPAQUE login/registration challenge lifecycle domain. Preserve exact PostgreSQL bytea/jsonb/timestamptz types, partial unique indexes, index order/names, and historical column order.
- Following batch (seventh): `PasswordResetEmailControl` and `PasswordResetToken`, kept together as one password-reset email delivery / token domain. Preserve clock_timestamp() defaults and all singleton/counter CHECK constraints exactly.
- No runtime ORM cutover, business Migration generation/application, application behavior change, or historical migration edit is part of these schema parity batches. Actions remain read-only; no workflow commits or pushes.
- PR #73 remains Open / Draft / Unmerged; PR #72 remains Open / Draft / Unmerged.

**Next:** implement the sixth batch for the two OPAQUE login/registration challenge tables, update the strict catalog comparator and dependency probe, then require exact-HEAD Push CI, PR CI, Dependency Probe, and PostgreSQL 16 Catalog Audit before acceptance.



## 6.57 D1.10 sixth-batch OPAQUE login-state schema implementation (2026-12-25)

- The documentation-only acceptance commit `732a26950321d34b3bb39064cb14a3ea30a11526` passed its own exact-HEAD Push CI [51737962611](https://github.com/lza/calendar/actions/runs/51737962611), PR CI [51737971094](https://github.com/lza/calendar/actions/runs/51737971094), Drizzle Dependency Probe [51737970863](https://github.com/lza/calendar/actions/runs/51737970863), and PostgreSQL 16 Catalog Audit [51737970879](https://github.com/lza/calendar/actions/runs/51737970879). PR Agent Review [51737970861](https://github.com/lza/calendar/actions/runs/51737970861) was skipped and is non-blocking. PR #73 remains Open / Draft / Unmerged.
- Implemented the sixth schema-parity batch in `lib/db/schema/opaque-login-state.ts`: `OpaqueLoginState` and `OpaqueRegistrationChallenge`. Preserved historical column order, UUID/integer/JSONB/BYTEA/timestamptz(3) types, nullability, CURRENT_TIMESTAMP defaults, primary-key names, all six secondary-index names and column orders, and both per-user pending partial unique indexes.
- Exported the module from `lib/db/schema/index.ts`. Extended the strict PostgreSQL catalog comparator and read-only Drizzle dependency probe to expect 22 application tables, 212 columns, 41 enum labels, 84 indexes, 41 constraints, and zero triggers. The probe now explicitly checks all six new secondary indexes and both table declarations.
- This is schema-only. No Drizzle runtime ORM cutover, migration generation/application to the application database, OPAQUE login/registration behavior change, challenge lifecycle change, or historical Prisma migration modification. Catalog comparison remains field-by-field and strict; no FK or trigger is introduced. GitHub Actions remain read-only; commits and pushes remain manually controlled.
- **Sixth-batch acceptance is pending** exact-HEAD Push CI, PR CI, Drizzle Dependency Probe, and fresh PostgreSQL 16 apply-and-compare Catalog Audit with zero differences. PR #73 and PR #72 remain Open / Draft / Unmerged.

**Next:** validate the sixth batch on its exact HEAD. Correct any generated DDL/catalog mismatch without weakening the comparator; only after all four exact-HEAD gates pass accept batch 6, then implement the final password-reset schema batch for `PasswordResetEmailControl` and `PasswordResetToken`.


### Sixth-batch acceptance — OPAQUE login-state schema parity (2026-12-25)

- Accepted implementation HEAD: `14e50ea661be04f07c0d638f451ad168cde7507d`.
- Exact-HEAD PR CI [51738718372](https://github.com/lza/calendar/actions/runs/51738718372), Drizzle Dependency Probe [51738718344](https://github.com/lza/calendar/actions/runs/51738718344), and PostgreSQL 16 Catalog Audit [51738718334](https://github.com/lza/calendar/actions/runs/51738718334) all succeeded. Push CI [51738712052](https://github.com/lza/calendar/actions/runs/51738712052) completed its branch/PR routing check successfully and correctly skipped shared gates because an open PR delegates those gates to PR CI.
- Inspected Catalog Audit artifact `17830181780`: PostgreSQL 16.16; 22 application tables, 212 columns, 41 enum labels, 84 indexes, 41 constraints, zero triggers, and zero physical foreign keys. The strict comparator reports `comparison.differences = []`. Historical Prisma migrations were verified immutable, replayed into the baseline database, and their SHA-256 manifest exported.
- The new `OpaqueLoginState` and `OpaqueRegistrationChallenge` tables preserve the historical PostgreSQL catalog exactly, including column order, types, nullability, defaults, primary keys, index definitions, and pending-per-user partial unique indexes.
- **Batch 6 accepted.** No runtime ORM cutover or application database migration has occurred. No business behavior, OPAQUE protocol flow, challenge lifecycle, or historical migration was changed. PR #73 and PR #72 remain Open / Draft / Unmerged.

**Next:** validate this acceptance-document commit on its own exact HEAD, then implement batch 7 for `PasswordResetEmailControl` and `PasswordResetToken`, preserving `clock_timestamp()` defaults, singleton/counter CHECK constraints, and unique token-hash semantics.

## 6.58 D1.10 seventh-batch password-reset schema parity acceptance (2026-12-25)

- Corrected the seventh-batch application-catalog count assertion: the historical baseline contains 25 tables, 233 columns, 89 indexes, and 48 constraints because it includes the Prisma migration metadata table `_prisma_migrations`; the Drizzle candidate intentionally contains only the 24 application tables. The correct application candidate totals are 24 tables, 225 columns, 41 enum labels, 88 indexes, 47 constraints, and zero triggers.
- Exact implementation HEAD `022ff2edf590b8d281fbb391bc88cd0d1f5f79ff` passed Push CI [51741089688](https://github.com/lza/calendar/actions/runs/51741089688), PR CI [51741095687](https://github.com/lza/calendar/actions/runs/51741095687), Drizzle Dependency Probe [51741095695](https://github.com/lza/calendar/actions/runs/51741095695), and PostgreSQL 16 Catalog Audit [51741095694](https://github.com/lza/calendar/actions/runs/51741095694). All four runs completed successfully on this exact HEAD.
- Downloaded and inspected Catalog Audit artifact `postgres-16-catalog-and-legacy-hashes-1e4eb49f48f5a12f1a56354fbffc6bb7208a96bc` (artifact ID `17831481501`). Candidate database `calendar_drizzle_candidate_test`, PostgreSQL 16.16, reports exactly 24 tables, 225 columns, 41 enum labels, 88 indexes, 47 constraints, zero physical foreign keys, and zero user-defined triggers. The strict field-by-field comparator reports `comparison.differences = []`; the historical migration SHA-256 manifest is also included in the artifact.
- **D1.10 batch 7 formally accepted.** All 24 application tables now have Drizzle schema declarations with exact PostgreSQL catalog parity. The `_prisma_migrations` metadata table remains intentionally excluded from the application schema.
- This acceptance covers schema parity only. No Drizzle runtime ORM cutover, Drizzle migration generation/application to the application database, business repository/query replacement, or historical Prisma migration modification has occurred. The strict comparator and zero-FK/trigger policy remain intact.
- GitHub Actions remain read-only: no workflow commit/push permission or automatic commit job has been reintroduced. Repository file edits, commits, pushes, and PR updates remain manually controlled. PR #73 and PR #72 remain Open / Draft / Unmerged; neither is authorized to merge or change state.

**Next:** validate this documentation-only acceptance commit on its own exact HEAD. After its required CI gates pass, proceed to the next planned Drizzle migration-toolchain/runtime-cutover readiness step; do not generate or apply application migrations until the toolchain and migration plan are explicitly validated.

## 6.59 D1.11 Drizzle migration authority transition plan (2026-12-25)

- D1.10 schema parity is fully accepted: all seven batches passed exact-HEAD Push CI, PR CI, Drizzle Dependency Probe, and PostgreSQL 16 Catalog Audit. The implementation HEAD `022ff2edf590b8d281fbb391bc88cd0d1f5f79ff` and its acceptance-document HEAD `699604bfb919ebf602b07c1cda618e3b92f89219` both passed all four gates; the latter is the current validated branch HEAD before this plan update.
- Added `docs/architecture/drizzle-migration-authority-transition.md` to define the safe migration authority handoff. It records the current pinned versions (Drizzle ORM 0.45.4 / Drizzle Kit 0.31.11 / drizzle-zod 0.8.3), immutable Prisma migration history, separate migration ledger, and the prohibition on applying a generated full-schema baseline to an already initialized application database.
- Identified a version-sensitive baseline risk: current Drizzle documentation describes `pull --init`, but the repository's pinned Drizzle Kit is 0.31.11. The CLI capability and exact migrator ledger contract must be verified from the frozen package and disposable PostgreSQL 16 tests; newer online documentation is not proof of support in the pinned version.
- No migration was generated or applied; no database was modified; no Prisma runtime or migration authority was changed; no historical migration was edited. No `drizzle-kit push` is authorized. GitHub Actions remain read-only and all commits/pushes remain manually controlled.
- PR #73 remains Open / Draft / Unmerged and stacked on PR #72. PR #72 remains Open / Draft / Unmerged.

**Next:** implement the D1.11 CI-only migration-adoption capability probe against disposable PostgreSQL 16, record the exact pinned CLI/migrator behavior, and prove baseline adoption plus one additive fixture migration and repeat-run no-op before authorizing any application migration workflow.


## 6.60 用户确认 Drizzle 全新基线与 Prisma 完全退役路线（2026-12-25）

- 用户明确调整数据库迁移目标：历史 Prisma Migration 只作为历史存档；不再研究或实现 Prisma 现存数据库的 Drizzle adoption / ledger stamping，也不允许依赖 Prisma 完成历史数据库初始化。
- 新的唯一迁移权威为 Drizzle：以已通过 D1.10 PostgreSQL 16 catalog parity 的完整 Drizzle Schema 生成第一版全量 baseline migration；从真正空的 PostgreSQL 16 数据库通过 Drizzle migration runner 初始化；之后所有结构变更均为有版本、有快照、可审查的前向 Drizzle Migration。
- 项目数据库目前全部为研发测试数据，因此已有开发/测试库在切换时应按显式 target guard 重建为空库，再由 Drizzle baseline + 后续 migrations 初始化。不做 Prisma migration history adoption，不手工写 Drizzle ledger，不运行 Prisma 初始化，也不对非空旧库执行全量 baseline。
- 历史 Prisma SQL、migration lock metadata 与 SHA-256 manifest 将在最终 Prisma 退役时移入只读归档（拟为 `archive/prisma-migrations/`）；完整性检查改为读取归档文件，不依赖 Prisma CLI/Client/schema。归档 SQL 永不进入应用初始化、CI migration chain 或部署执行路径。
- Drizzle 替换完成的最终定义扩大为：所有 repository/service、raw query、seed、脚本、测试 fixture、build/typecheck/dev/test/db scripts 与 CI 均迁移；删除 Prisma runtime imports、generated client、adapter、依赖、配置和可执行逻辑。历史 Prisma migration 仅保留归档与校验。
- 保留既定约束：24 张应用表、225 列、41 个 enum labels、88 个 indexes、47 个 constraints、0 物理 FK、0 user triggers；基线必须从空库重建并与该 catalog 精确一致。后续增量 Migration 必须通过同一 Drizzle runner 验证。
- D1.11 原“已有 Prisma DB adoption / ledger stamping”路线被用户决策取代并取消；新的下一步编号为 D1.12：验证锁定版本 Drizzle Kit 的 baseline 生成能力，以及 PostgreSQL 16 空库初始化、重复执行 no-op、增量 migration 和失败重试语义。
- 当前代码状态不变：Drizzle ORM 0.45.4 / Drizzle Kit 0.31.11 / drizzle-zod 0.8.3 已安装；Prisma 仍被当前 dev/build/typecheck/test/db scripts 与业务代码使用，尚未切换。没有生成/应用应用数据库 migration，没有修改任何数据库。
- 本轮开始前提交 `e38c103de622543fca831ea6c395b2e6e65f1c32` 的 Push CI、PR CI、Drizzle Dependency Probe、PostgreSQL 16 Catalog Audit 四项均在该精确 HEAD 成功：runs `51744399914`、`51744405677`、`51744405720`、`51744405652`。
- PR #73 仍 Open / Draft / Unmerged，head 为 `e38c103de622543fca831ea6c395b2e6e65f1c32`；PR #72 仍 Open / Draft / Unmerged。未改变任何 PR 状态。
- Actions 保持只读；禁止自动 commit/push。所有代码、依赖、lockfile、归档和状态文档更新由助手按计划手动控制。

**下一步：** 实施 D1.12 的 CI-only 空库 baseline 生成/初始化能力探针。先在临时工作目录生成全量 Drizzle baseline，并在 disposable PostgreSQL 16 上执行；验证 exact catalog parity、第二次 migrate no-op、后续增量 migration 与失败重试。通过前不修改应用数据库初始化脚本、不删除 Prisma、不迁移 runtime。


## 6.61 D1.12a Drizzle full-baseline empty-database proof (2026-12-25)

- Replaced the PostgreSQL Catalog Audit workflow's Prisma-based catalog source. It no longer runs `pnpm db:deploy`, replays `archive/prisma-migrations`, creates `_prisma_migrations`, or reads the historical Prisma archive. It now generates a complete candidate baseline from `lib/db/schema/index.ts` using pinned Drizzle Kit 0.31.11.
- Added `scripts/verify-drizzle-baseline.mjs`: it requires `DATABASE_ENVIRONMENT=test`, identical explicit `DATABASE_URL` / `AUTH_PERSISTENCE_TEST_DATABASE_URL`, a `*_test` database, PostgreSQL 16, and a genuinely empty database. It requires exactly one generated SQL migration, one journal entry and one snapshot; applies with `drizzle-orm/node-postgres/migrator`; verifies one Drizzle ledger row; runs migrate a second time; verifies unchanged ledger and application catalog; and rejects a Prisma migration ledger.
- Exact candidate HEAD `faccfb122f68425e9a151476d6c5d3088b809f37` passed Push CI [51746795553](https://github.com/lza/calendar/actions/runs/51746795553), Dependency Probe [51746801179](https://github.com/lza/calendar/actions/runs/51746801179), and PostgreSQL 16 Catalog Audit [51746801190](https://github.com/lza/calendar/actions/runs/51746801190). Catalog Audit and Dependency Probe succeeded; the PR CI typecheck/test/build job was still running at the time of this update.
- Downloaded and inspected baseline artifact [17833167261](https://github.com/lza/calendar/actions/runs/51746801190/artifacts/17833167261). Pinned Drizzle Kit generated `0000_long_lady_vermin.sql`, one snapshot and one journal entry. Fresh PostgreSQL 16.16 catalog fingerprint matched D1.10 exactly: `57a4fb31d0e73d71e13f5feee245d652f7e800d3e0a2555aec4f164f5530206b`; 24 tables, 225 columns, 41 enum labels, 88 indexes, 47 constraints, zero triggers. The second migrate invocation was a no-op; exactly one Drizzle ledger row existed; no `_prisma_migrations` table existed.
- The baseline SQL and snapshot remain CI candidate artifacts, not yet committed as the authoritative `drizzle/migrations` initial baseline. No persistent application database was changed.
- The shared `ci-checks.yml` still contained `pnpm db:deploy` at the start of this step. The next commit removes the separate duplicate migration-validation job, initializes the single CI PostgreSQL service through the Drizzle baseline + exact catalog probe, and retains static policy and zero-FK/trigger assertions. This also avoids starting two PostgreSQL containers serially.
- PR #73 description has been updated to reflect the Drizzle-only migration authority target and full Prisma retirement. PR #73 remains Open / Draft / Unmerged; PR #72 remains Open / Draft / Unmerged. GitHub Actions remain read-only; no automated commits or pushes.

**Next:** validate the shared CI workflow on its exact HEAD; then commit the reviewed baseline SQL and snapshot under `drizzle/migrations`, add an additive forward-migration + failure/retry proof, and only then switch the normal `db:init` / `db:reset` / `db:deploy` scripts to Drizzle. Runtime repository migration and final Prisma removal remain later bounded steps.


## 6.62 Drizzle system seed for password-reset control singleton (2026-12-25)

- The first shared-CI run on HEAD `51580f4a3a6b8a3ea83e703885c395136ab1315d` proved the Drizzle baseline and catalog checks passed, but three password-reset email-control integration cases failed because `PasswordResetEmailControl` had no singleton row. The historical migration `20261216130000_password_reset_email_control/migration.sql` explicitly inserted `(id=1)`; the old Prisma migration is used only as read-only evidence for this required initial-data contract, never executed.
- Added `scripts/seed-drizzle-system-data.ts`, using Drizzle ORM to insert `PasswordResetEmailControl(id=1)` with schema defaults and `ON CONFLICT DO NOTHING`. It validates the explicit `seed-reference` database target, verifies exactly one singleton row, and preserves existing breaker/budget state on repeat runs.
- Added `db:seed-system-data` package script. Shared CI now runs it twice after the Drizzle baseline to prove idempotency before executing Prisma-backed application integration tests. This keeps the current runtime usable while database creation and initial system data are Drizzle-owned.
- The failed PR CI run was `51747147441`; its failure was limited to the missing singleton row. Typecheck, Caddy validation, baseline generation/application, exact catalog probe, static DB policy, and zero-FK/trigger assertions all passed. Push CI `51747141890`, Catalog Audit `51747147440`, and Dependency Probe `51747147429` passed on the same HEAD.
- No historical Prisma SQL was modified or executed. No persistent database was modified. The next exact-HEAD CI run must pass the new seed step twice and all password-reset integration tests before this fix is accepted.

**Next:** validate this seed and shared CI change on its exact HEAD. After the full suite passes, commit the reviewed Drizzle baseline and snapshot, then add an additive forward-migration and failure/retry proof.


## 6.63 D1.12a full-baseline + system-seed CI acceptance (2026-12-25)

- Corrected the first Drizzle-only shared-CI failure by adding the required `PasswordResetEmailControl(id=1)` system row through an idempotent Drizzle seed. Historical SQL inspection across all 28 Prisma migration files found exactly one DML seed statement: the password-reset control singleton. No other historical migration contains INSERT/UPDATE/DELETE data initialization.
- Exact accepted HEAD: `bc99b71ece269092894160e275ced5e169d47d8b`.
- Exact-HEAD Push CI [51747575140](https://github.com/lza/calendar/actions/runs/51747575140), PR CI [51747580357](https://github.com/lza/calendar/actions/runs/51747580357), Drizzle Dependency Probe [51747580334](https://github.com/lza/calendar/actions/runs/51747580334), and PostgreSQL 16 Catalog Audit [51747580335](https://github.com/lza/calendar/actions/runs/51747580335) all succeeded.
- The shared CI now uses one PostgreSQL 16 Alpine service and one CI job. It no longer has a separate duplicate migration-validation job or calls `pnpm db:deploy`. It creates the complete candidate baseline from `lib/db/schema/index.ts`, applies through Drizzle, verifies exact catalog parity and second-run no-op, runs `db:seed-system-data` twice, then runs static database policy and zero-FK/trigger assertions before tests.
- Test results on exact HEAD: unit suite 92/92 passed; PostgreSQL integration suite 120 passed, 0 failed, 1 skipped; Next.js production build succeeded. The integration tests continue using Prisma Client for now, but their database was created exclusively by Drizzle and seeded exclusively by Drizzle.
- The Catalog Audit independently started from an empty PostgreSQL 16.16 database, generated `0000_long_lady_vermin.sql` and one snapshot, applied the migration twice through the Drizzle migrator, matched accepted D1.10 catalog fingerprint `57a4fb31d0e73d71e13f5feee245d652f7e800d3e0a2555aec4f164f5530206b`, and verified one Drizzle ledger row with no `_prisma_migrations`.
- All six current workflow files were scanned: none contains Prisma migration commands, Git push commands, or `contents: write`. Actions remain read-only.
- D1.12a is accepted. The generated baseline remains a CI artifact and has not yet been committed to `drizzle/migrations`; no persistent application database was modified.
- PR #73 remains Open / Draft / Unmerged at this acceptance HEAD; PR #72 remains Open / Draft / Unmerged.

**Next:** materialize and review the successful baseline SQL + snapshot into the committed `drizzle/migrations` history. Then prove one additive forward migration, second-run no-op, and failure/rollback/retry semantics against disposable PostgreSQL 16. Only after those gates pass should the normal local `db:init` / `db:reset` / `db:deploy` scripts be switched to Drizzle. Repository/runtime Prisma removal remains later.


## 6.64 D1.12b additive migration failure/retry probe implementation (2026-12-25)

- Added `scripts/verify-drizzle-forward-migration.mjs`. It requires an explicit disposable PostgreSQL 16 test database, expects the already-applied one-step baseline, then verifies a second generated migration.
- The probe injects a deliberate SQL error after the additive DDL, requires the migration to fail atomically, verifies the sentinel table is absent and ledger remains at one row, restores the valid generated SQL, retries successfully, and verifies a second migrate call is a no-op with two ledger rows. It also confirms all 24 original application tables remain present.
- Both shared CI and PostgreSQL Catalog Audit now generate a temporary fixture schema with one additive table, generate a second migration into the same candidate folder, and execute the rollback/retry probe. The fixture never changes the production Drizzle schema.
- The exact D1.12a acceptance commit `343a37550ed9bab9bbc14f0bdfb92bac775577a7` passed Push CI [51747888029](https://github.com/lza/calendar/actions/runs/51747888029), PR CI [51747895728](https://github.com/lza/calendar/actions/runs/51747895728), Dependency Probe [51747895652](https://github.com/lza/calendar/actions/runs/51747895652), and Catalog Audit [51747895659](https://github.com/lza/calendar/actions/runs/51747895659).
- D1.12b implementation is a candidate pending exact-HEAD CI. The committed baseline SQL/snapshot step is still pending; no persistent application database was modified. PR #73 and #72 remain Open / Draft / Unmerged.

**Next:** run the D1.12b exact-HEAD gates. If rollback/retry semantics pass, commit the generated baseline SQL and snapshot, then make all local database lifecycle scripts use Drizzle migrations and the Drizzle system seed.


## 6.65 D1.12b additive migration rollback/retry acceptance (2026-12-25)

- Exact candidate HEAD `84fbc95ffcc7f3782d3f5c5f1bd35845da48f093` passed Push CI [51748555034](https://github.com/lza/calendar/actions/runs/51748555034), PR CI [51748560099](https://github.com/lza/calendar/actions/runs/51748560099), Drizzle Dependency Probe [51748560223](https://github.com/lza/calendar/actions/runs/51748560223), and PostgreSQL 16 Catalog Audit [51748560063](https://github.com/lza/calendar/actions/runs/51748560063).
- Both the shared CI and Catalog Audit generated a temporary second migration that adds `drizzle_migration_probe`. The verifier injected `SELECT 1 / 0` after the generated DDL and observed the expected failure. PostgreSQL rolled back the DDL; the sentinel table was absent and the Drizzle ledger remained at one baseline row.
- The verifier restored the generated SQL, retried successfully, confirmed the sentinel table exists and the ledger advanced to two rows, then called migrate again and confirmed the ledger remained at two. All 24 original application tables remained present.
- Shared CI exact-HEAD test results: unit tests 92/92 passed; PostgreSQL integration tests 120 passed, 0 failed, 1 skipped; Next.js production build succeeded. Caddy validation, TypeScript strictness, static DB policy, zero-FK/trigger assertions, Drizzle baseline, forward-migration failure/retry and seed idempotency all passed.
- Catalog Audit artifact [17834485792](https://github.com/lza/calendar/actions/runs/51748560063/artifacts/17834485792) contains the generated baseline SQL, first snapshot, additive fixture SQL, second snapshot, two-entry journal and catalog evidence. The additive fixture remains CI-only and is not part of the application schema.
- D1.12b is accepted. The full baseline is still an ephemeral artifact and is not yet committed to `drizzle/migrations`; no persistent application database was modified.
- PR #73 remains Open / Draft / Unmerged; PR #72 remains Open / Draft / Unmerged. No GitHub Action created a commit or pushed a ref.

**Next:** D1.12c commits the reviewed baseline SQL and snapshot to `drizzle/migrations`. Then CI will stop generating a temporary baseline and instead apply the committed migration chain from an empty PostgreSQL 16 database. After that, switch local `db:init` / `db:reset` / `db:migrate` / `db:deploy` to Drizzle and remove Prisma migration execution paths.


## 6.66 D1.12c committed baseline exact-HEAD acceptance (2026-12-25)

- The reviewed first Drizzle baseline is committed in `drizzle/migrations` at exact HEAD `155027c611dded5c8a0eb0db02db16a9593ae820`: `0000_kind_madrox.sql`, `meta/0000_snapshot.json`, and a one-entry `meta/_journal.json`. The CI-only additive fixture migration and its snapshot were deliberately excluded.
- The committed SQL and snapshot Git blob IDs were independently compared with the extracted CI artifact's local Git object hashes and matched byte-for-byte. The curated one-entry journal was separately verified. The baseline represents 24 application tables and 10 enums; its SQL contains 24 CREATE TABLE, 10 CREATE TYPE and 63 CREATE INDEX statements, with no DML, physical foreign keys or user triggers.
- Exact-HEAD Push CI [51753099086](https://github.com/lza/calendar/actions/runs/51753099086), PR CI [51753104599](https://github.com/lza/calendar/actions/runs/51753104599), Drizzle Dependency Probe [51753104613](https://github.com/lza/calendar/actions/runs/51753104613), and PostgreSQL 16 Catalog Audit [51753104595](https://github.com/lza/calendar/actions/runs/51753104595) all completed successfully. PR Agent Review [51753104604](https://github.com/lza/calendar/actions/runs/51753104604) was skipped and is not an acceptance gate.
- The baseline commit is `155027c611dded5c8a0eb0db02db16a9593ae820`. PR #73 remains Open / Draft / Unmerged, stacked on `feat/opaque-rfc9807-prototype`; PR #72 remains Open / Draft / Unmerged. Actions remain read-only; no automated commit or push was performed.
- No application database was changed. Historical Prisma migrations remain untouched and are not part of the new initialization chain.

**Next:** D1.13 changes the shared CI and PostgreSQL 16 Catalog Audit to copy the committed `drizzle/migrations` chain into an isolated temporary workspace and apply that exact chain from an empty database. The additive rollback/retry fixture is generated only in that temporary copy, never in the committed application migration directory. Re-run Push CI, PR CI, Dependency Probe and Catalog Audit on the new exact HEAD before switching any normal database lifecycle scripts.


## 6.67 D1.13 committed baseline workflow acceptance and partial lifecycle cutover (2026-12-25)

- Exact HEAD `46674d1bc69b76d0c3e810f54e4d0ac48f681848` passed Push CI [51754749180](https://github.com/lza/calendar/actions/runs/51754749180), PR CI [51754754305](https://github.com/lza/calendar/actions/runs/51754754305), Drizzle Dependency Probe [51754754309](https://github.com/lza/calendar/actions/runs/51754754309), and PostgreSQL 16 Catalog Audit [51754754342](https://github.com/lza/calendar/actions/runs/51754754342).
- Shared CI and Catalog Audit now copy the committed one-entry `drizzle/migrations` baseline to an isolated artifact workspace and apply that exact SQL chain to an empty PostgreSQL 16 database. They no longer generate a new baseline from the schema during acceptance. The forward-migration failure/retry fixture is generated only in the temporary copy, not in the committed migration directory.
- D1.13 accepted: the committed baseline itself is the tested initialization source. No Prisma migration, Prisma migration ledger, or existing-database adoption participates in this path.
- First bounded lifecycle cutover: `db:migrate` now runs `drizzle-kit generate` to generate a reviewed forward migration without implicitly applying it; `db:deploy` now retains the explicit deploy database-target guard and applies committed migrations using `drizzle-kit migrate`. A static lifecycle-contract check is added to shared CI.
- Not yet cut over: `db:init`, `db:reset`, `db:studio`, dev/build/typecheck generation, seeds, runtime repositories, auth persistence, integration tests, and Prisma dependencies. These must remain explicitly tracked as Prisma consumers until migrated; do not describe the project as Prisma-free.
- New lifecycle changes are a partial transition only. The current Prisma runtime must remain until all application queries and transactional semantics have been migrated to Drizzle. No production data migration or production deployment is in scope.
- PR #73 and PR #72 remain Open / Draft / Unmerged. GitHub Actions are read-only; no automated commit/push is enabled.

**Next:** D1.14 introduces the Drizzle PostgreSQL runtime client/pool and a typed transaction boundary, then migrates a bounded repository domain while preserving query semantics. Continue to keep Prisma available for untouched consumers; remove Prisma only after the full repository, scripts, tests and workflows have been migrated and verified.


## 6.68 D1.14 shared Drizzle runtime and transaction boundary (2026-12-25)

- Exact prior HEAD `c25ce09df09233bbe375d2e43f6b555f3a19d2ff` passed Push CI [51755435268](https://github.com/lza/calendar/actions/runs/51755435268), PR CI [51755440486](https://github.com/lza/calendar/actions/runs/51755440486), Drizzle Dependency Probe [51755440518](https://github.com/lza/calendar/actions/runs/51755440518), and PostgreSQL 16 Catalog Audit [51755440564](https://github.com/lza/calendar/actions/runs/51755440564). PR Agent Review was skipped and is not an acceptance gate.
- Added the application Drizzle runtime in `lib/db/client.ts`: it creates the single shared `pg.Pool`, applies the existing DATABASE_URL sentinel and immutable runtime configuration guards, preserves DATABASE_POOL_MAX bounds (3–5), and exports schema-typed `db`, `Database`, `DatabaseTransaction`, and `withDatabaseTransaction`.
- Refactored `lib/prisma.ts` into a transitional Prisma adapter over the exact same exported pool. Prisma and Drizzle therefore do not create independent pools or double the configured pool maximum. Existing Prisma callers remain supported during bounded repository migration.
- This is the D1.14 runtime foundation, not a full runtime cutover: application services, session persistence, auth repositories, seeds, scripts, integration tests and lifecycle scripts still contain Prisma consumers. No application database was modified and no Prisma migration was run.
- The new HEAD must pass exact-HEAD Push CI, PR CI, Drizzle Dependency Probe and PostgreSQL 16 Catalog Audit before D1.14 runtime initialization is accepted. Typecheck/build must verify the Node PostgreSQL Drizzle API and typed transaction wrapper.
- PR #73 and PR #72 remain Open / Draft / Unmerged. Actions remain read-only and do not commit or push.

**Next:** accept the shared runtime on exact-HEAD CI, then migrate one bounded repository domain using Drizzle while retaining the existing security-sensitive transaction semantics. Continue the repository-wide Prisma consumer inventory before choosing subsequent domains.


## 6.69 D1.14 runtime build compatibility and transactional smoke coverage (2026-12-25)

- The first D1.14 exact-HEAD CI run confirmed TypeScript typecheck, unit tests, PostgreSQL integration tests, the Drizzle dependency probe, and the PostgreSQL 16 baseline/catalog/forward-migration audit all passed. The Next.js production build exposed a Turbopack module-resolution issue: schema barrel exports used explicit `.js` suffixes for TypeScript source files. This was not a database/schema parity failure.
- Normalized all Drizzle schema-local TypeScript imports/exports to extensionless relative specifiers so Next.js/Turbopack, TypeScript bundler resolution, and Drizzle Kit resolve the same source modules.
- Added PostgreSQL integration coverage proving the Drizzle runtime connects only to the explicit test target and that a thrown transaction callback rolls back its inserted row. A CI static contract check verifies Drizzle and the transitional Prisma adapter receive the same `pg.Pool`, and Prisma does not create a second pool. The test is enabled only when `DATABASE_URL` exactly matches the explicit `AUTH_PERSISTENCE_TEST_DATABASE_URL` and the database name has the required `_test` suffix.
- Previous exact HEAD `a2bde09c154f0a088df8e1c50bdaa08b6cd3d281`: Push entry succeeded and skipped duplicate shared gates because the branch already had an open PR; PR CI failed only at Next.js build; Dependency Probe and PostgreSQL Catalog Audit passed. Typecheck and the complete pre-build test step passed.
- The corrected schema source and new transaction tests are submitted together for one exact-HEAD CI cycle. D1.14 remains pending until Typecheck, the complete PostgreSQL suite, Next.js production build, Dependency Probe and Catalog Audit all pass on the corrected HEAD.
- No application database was modified, no Prisma migration was executed, and the Prisma compatibility adapter remains temporary.

**Next:** after exact-HEAD acceptance, migrate a bounded authentication persistence slice to Drizzle and update its PostgreSQL tests in the same batch, preserving conditional writes, row-lock order, single-use semantics, and credential-version checks.


## 6.70 D1.15 authentication rate-limit repository migration (2026-12-25)

- Migrated `lib/auth-rate-limit.ts` from Prisma Client to the typed Drizzle database. The bucket reset/increment remains one PostgreSQL `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` statement, preserving atomic increments under concurrent requests and the existing database-clock window semantics.
- The 48-hour stale-bucket cleanup now uses the Drizzle schema table. All public login, registration, password-reset, OPAQUE, and account mutation routes continue using the same service API; they now resolve to the shared Drizzle database by default.
- Updated the PostgreSQL concurrency integration test to execute the rate-limit service through Drizzle while retaining Prisma only for unrelated fixture setup/cleanup. The account write guard test also exercises the Drizzle path.
- Added a static runtime contract gate proving the Drizzle and transitional Prisma adapters use the same `pg.Pool`; added a guarded PostgreSQL integration test for runtime connectivity and transaction rollback. Removed an invalid test assumption about a non-public Drizzle `$client` property.
- This batch does not change the rate-limit table schema or migration history. No Prisma migration ran and no application database was modified.
- D1.15 is pending exact-HEAD Typecheck, PostgreSQL integration suite, production build, Dependency Probe and Catalog Audit.

**Next:** migrate session persistence and the session lookup path as one security-sensitive batch, then migrate the dependent revocation transaction APIs while preserving User-first lock order, credentialVersion checks, audit atomicity and session/channel/challenge invalidation.


## 6.71 D1.16 Drizzle session lifecycle migration (2026-12-25)

- Migrated session lookup, legacy and OPAQUE session issuance, expiry calculation, and single-session revocation from Prisma Client to the shared Drizzle runtime.
- Session issuance preserves the User-row serialization point, current credentialVersion recheck, PostgreSQL-clock expiry validation, and atomic AuthSession + LOGIN_SUCCESS audit insertion. OPAQUE issuance additionally verifies authScheme, exact credentialVersion, pinned opaqueKeyId and non-empty record under the same User lock.
- Single-session revocation preserves the session-row lock, PostgreSQL timestamp, deterministic dependent-row lock order (DeviceEnrollmentChallenge -> SecureChannel -> RecoveryChallenge), conditional updates, and optional atomic LOGOUT audit event.
- Updated legacy-session version/race tests, OPAQUE session credential/audit rollback tests, and auth-persistence revocation tests to invoke these services through Drizzle. Prisma remains in the fixture helpers and in not-yet-migrated persistence domains only.
- This batch does not alter schema or migrations. D1.16 is pending exact-HEAD Typecheck, all PostgreSQL tests, production build, Dependency Probe and Catalog Audit. No local test execution is claimed.
- No application database was modified and no Prisma migration was executed.

**Next:** migrate the remaining auth-persistence operations (device revocation, user-wide session revocation, recovery challenge completion) as one security-domain batch; preserve the User -> credential -> device -> session -> challenge lock order and the SSO authorization linearization guarantees.


### D1.16 test call-site audit correction

The first D1.16 Typecheck found three additional integration-test files still passing Prisma fixtures to the newly Drizzle-typed session/revocation services. Updated those call sites to use the shared Drizzle runtime while retaining Prisma only for fixture creation, trigger setup and cleanup. The failure was limited to test argument types; the new runtime service implementation had no TypeScript diagnostics in that run. The corrected exact HEAD must pass the full CI suite before D1.16 is accepted.


## 6.72 D1.17 password-reset and user-wide session revocation migration (2026-12-25)

- Migrated password-reset token reservation, SMTP-failure discard, single-use consumption, and legacy password change to Drizzle. The reservation remains a conditional PostgreSQL User-row UPDATE using `clock_timestamp()`; token replacement, cooldown claim and insertion are atomic.
- Password-reset consumption now locks User then UserCredential, conditionally deletes the exact unexpired token, rejects OPAQUE credentials without changing their retained password hash, updates the legacy password, atomically increments/upserts credentialVersion, revokes all user sessions and dependent authorization artifacts, deletes sibling reset tokens, and inserts the success audit event in one Drizzle transaction.
- Migrated user-wide session revocation to Drizzle with the same lock order: User -> AuthSession (ordered) -> DeviceEnrollmentChallenge -> SecureChannel -> RecoveryChallenge. It uses one PostgreSQL timestamp and updates dangling user-owned enrollment challenges as before.
- Updated forgot-password, reset-password, and account password-change routes to call the Drizzle services. Prisma remains only for account lookup and unrelated password-reset email-control state until those modules are migrated.
- Updated concurrency, one-time consumption, OPAQUE rejection, cooldown, token replacement, password-change, audit rollback, dangling challenge and user-lock serialization integration tests to invoke the new Drizzle paths. Test fixtures and assertions still use Prisma temporarily.
- No schema or migration changes were needed. D1.17 is pending exact-HEAD Typecheck, PostgreSQL integration, build, Dependency Probe and Catalog Audit. No local tests are claimed.
- No application database was modified and no Prisma migration was executed.

**Next:** migrate the remaining device-revocation and recovery-completion transaction services, then migrate the remaining OPAQUE challenge/state persistence modules in a grouped auth-domain batch.


### D1.17 TypeScript return-value narrowing correction

The first D1.17 typecheck after the password-change cutover found that `Number.isSafeInteger` does not narrow an optional Drizzle `returning()` field from `number | undefined` to `number`. Both password-change and password-reset consumption now explicitly check the returned value's runtime type before returning or persisting it. No query or transaction semantics changed; the corrected exact HEAD is submitted for a fresh CI cycle.


### D1.17 lock-observation test correction

The first D1.17 PostgreSQL run passed 122 tests and skipped one; one concurrency assertion failed because its `pg_stat_activity.query` probe used case-sensitive `LIKE '%FROM "User"%'`, while Drizzle emits lowercase `from`. The lock-observation predicate now uses case-insensitive `ILIKE`, preserving the assertion that user-wide revocation must wait behind an in-flight User-row lock. This corrects the test probe only; production locking code is unchanged. The exact corrected HEAD must rerun the full PostgreSQL suite and all CI gates.


## 6.73 D1.18 device revocation migration (2026-12-25)

- Migrated device revocation to the shared Drizzle runtime. It locks the owner-bound AuthDevice row, checks active/not-revoked state, samples one PostgreSQL timestamp, and conditionally revokes the device.
- Dependent AuthSession rows are locked in primary-key order, followed by DeviceEnrollmentChallenge, SecureChannel and RecoveryChallenge. The service then updates each dependent set and writes DEVICE_REVOKED audit metadata atomically.
- The account device-revocation route now invokes the Drizzle service; integration tests use Drizzle for the mutation while retaining Prisma fixture setup and assertions.
- The service remains idempotent for missing/already-revoked devices and preserves the existing incomplete legacy device-owner metadata behavior. No schema or migration changes were required.
- D1.18 exact-HEAD acceptance completed on `854d0dd508bd06f8145f479cccd1ad16533544de`: Push CI `51760905144` success (shared CI correctly skipped because an open PR exists); PR CI `51760913052` success (Typecheck, PostgreSQL integration tests and Next.js production build); Dependency Probe `51760912885` success; PostgreSQL 16 Catalog Audit `51760912881` success. The initial test-harness failures were corrected in this exact HEAD; all acceptance gates now pass. No local test execution is claimed.

**Next:** migrate recovery challenge completion and the OPAQUE recovery transaction callback to typed Drizzle transactions, then migrate the remaining OPAQUE registration/login challenge state repositories.


### D1.18 device-revocation test probe correction

The first D1.18 PostgreSQL run passed Typecheck and all database migration gates; the integration suite passed 121 tests and skipped one, with two test-harness assertions failing. The concurrent-recovery probe matched uppercase Prisma SQL with case-sensitive LIKE, while the Drizzle query is lowercase; it now uses ILIKE. The audit-failure test now inspects nested Drizzle query causes, as the database exception is wrapped by the driver. Device revocation production behavior is unchanged; the corrected exact HEAD must rerun all tests.


## 6.74 D1.19 recovery-registration service Drizzle cutover (2026-12-25)

- Migrated `startOpaqueRecoveryRegistration` from Prisma Client to the shared typed Drizzle runtime. The service resolves the recovery owner, then locks User -> UserCredential -> OpaqueAccountRecovery -> pending registration challenges, revalidates factor verification and credentialVersion, consumes the previous pending challenge, creates the replacement five-minute challenge, and writes its audit event in one PostgreSQL transaction.
- The recovery-registration start API and its integration-test service calls now use the shared Drizzle `db`; Prisma remains temporarily in test fixture setup/cleanup only.
- Preserved PostgreSQL clock authority, one-pending-challenge uniqueness, concurrent-start serialization via the User lock, and audit/challenge atomicity. No schema or migration change was required.
- Commit `0f927f66c1bbe61384f011a81a9d927690e393a8` submitted the code. A follow-up cleanup removes an unused schema import and records this checkpoint.
- This is the first D1.19 service slice only. Email-token persistence, recovery-code consumption/store and rotation callback, OPAQUE login-state persistence, and atomic recovery completion remain Prisma consumers and are not claimed migrated.
- No local pnpm tests/typecheck/build are claimed; exact-HEAD GitHub Actions acceptance is required. No application database or Prisma migration was run.
- PR #73 and PR #72 remain Open / Draft / Unmerged.

**Next:** accept the Drizzle recovery-registration slice on exact-HEAD CI, then migrate email-token and recovery-code services together with the OpaqueLoginState transaction callback so code rotation retains single-transaction proof consumption.


## 6.75 D1.19 recovery-registration CI correction (2026-12-25)

- Exact-HEAD CI for `7367ead7919c53b1cdd2cb4b4115b2b360ce856d` exposed a test-call-site migration omission: seven recovery-registration test invocations still passed the Prisma fixture client to the now-Drizzle service. The production service and API route typechecked at their call sites; TypeScript failed only at those stale test arguments.
- Corrected all remaining test invocations to use the shared Drizzle `db` connection (the Prisma fixture client remains limited to fixture setup, inspection, and cleanup in this transitional test file), and removed an unused schema import.
- The Push workflow completed successfully; the PR quality workflow failed at Typecheck before tests/build. Drizzle Dependency Probe and PostgreSQL 16 Catalog Audit passed on the failed SHA. This follow-up SHA requires a fresh complete CI run; no previous green result is being reused.


### D1.19 recovery-registration PostgreSQL timestamp adapter correction

- Exact-HEAD PR CI for `00f69a2487a7873547d39961f01241c2df71ce9d` passed Typecheck and all baseline/catalog gates, but three recovery-registration integration cases failed before assertions. The Drizzle timestamp column encoder received a string from the raw PostgreSQL clock query and raised `value.toISOString is not a function`.
- Normalize both PostgreSQL clock and calculated expiry values to validated JavaScript `Date` instances before passing them through Drizzle timestamp column encoders. This preserves PostgreSQL clock authority and the five-minute expiry calculation; it does not change challenge semantics.
- This corrective commit requires a fresh exact-HEAD Push/PR CI, Dependency Probe and Catalog Audit. The D1.19 recovery-registration slice remains pending acceptance until those checks pass.


### D1.19 Drizzle recovery-code persistence cutover

- The recovery-code issuance/rotation and consumption services now accept the shared Drizzle database/transaction types. User → UserCredential → Recovery/Code lock ordering is retained; fresh OPAQUE proof consumption remains inside the same transaction as recovery-code revocation/insertion.
- Recovery-code consumption, FACTOR_VERIFIED transition, and success audit are one transaction. PostgreSQL remains the clock authority; raw clock results are normalized to Date before timestamp writes.
- The recovery-code HTTP route now reads the credential and calls the services through Drizzle. Integration fixtures continue to use the transition Prisma client only for setup/assertion/cleanup; service execution uses the shared Drizzle client.
- This batch requires fresh exact-HEAD typecheck, PostgreSQL integration, build, Dependency Probe and Catalog Audit before acceptance.


### D1.19 Drizzle OPAQUE login-state single-use consumption

- OPAQUE login-state consumption now claims and reads the encrypted state through the shared Drizzle executor. The transaction parameter accepts the caller's Drizzle transaction, preserving atomicity with recovery-code proof consumption and replacement.
- The atomic claim still uses PostgreSQL clock time and a conditional update; decryption occurs only after the single-use claim, and ciphertext/key material cleanup remains in finally blocks.
- The integration test now exercises login-state consumption through Drizzle. Login-state persistence remains on the temporary Prisma path and is a separate follow-up slice.


### D1.19 Typecheck call-site correction after OPAQUE login-state consumption cutover

- Exact-HEAD CI for `e370f98f8fb5808e393490d34f936ff2b6a9b471` passed Push CI, Drizzle Dependency Probe and PostgreSQL 16 Catalog Audit; PR CI failed at Typecheck.
- Corrected the remaining OPAQUE login-finish route and login-completion integration-test call sites to pass the shared Drizzle database to `consumeOpaqueLoginState`. Prisma remains only for the route's still-unmigrated account lookup/audit path and the test's fixture setup/assertions/persistence until the next persistence slice.
- Corrected two stale integration-test references: recovery-code rotation now uses Drizzle rather than the Prisma fixture, and recovery-registration tests now call the Drizzle service through the imported `drizzleDb` (the local Prisma fixture remains for setup/assertion/cleanup).
- These are call-site/type-boundary corrections; no service contract was weakened and no schema or migration history changed. The corrected HEAD requires a fresh exact-HEAD Push/PR CI, Dependency Probe and Catalog Audit. No local pnpm checks are claimed.

**Next:** finish the OPAQUE login-state persistence cutover and recovery-email token services, then complete the atomic recovery credential replacement/revocation transaction.


### D1.19 recovery-code authorization test fixture correction

- Exact-HEAD CI for `aad3f85edcf91d350de13aa4192d989dcfa5dd32` passed Push CI, Drizzle Dependency Probe and PostgreSQL 16 Catalog Audit; PR CI failed at Typecheck on one remaining recovery-code-store test call that passed its Prisma fixture to the Drizzle service.
- Updated that authorization-rejection test to use the shared Drizzle database, consistent with the other service calls in the same test file. Prisma remains only for fixture setup, direct assertions and cleanup.
- No production behavior or schema changed. The new exact HEAD requires all four CI acceptance gates to pass again.


### D1.19 OPAQUE login-state GCM authentication-tag correction

- Exact-HEAD PR CI for `de2f77fc3002f5fcd8dbed76c8a32e7674ddc8d7` passed TypeScript typecheck and all Drizzle baseline, dependency and PostgreSQL catalog gates, but two PostgreSQL integration tests failed when decrypting OPAQUE login state with `Unsupported state or unable to authenticate data`.
- Root cause: persistence correctly stored the AES-256-GCM authentication tag, but the Drizzle consumption path created the decipher and set AAD without calling `decipher.setAuthTag(row.authTag)`. GCM finalization therefore rejected every otherwise valid ciphertext.
- The correction supplies the stored tag to the decipher before decryption. This preserves authentication failure for modified ciphertext/tag, identity-bound AAD, single-use claim-before-decrypt semantics, and fail-closed behavior.
- This is a security correctness fix, not a relaxation of validation. No schema or migration changed. Exact-HEAD PostgreSQL integration and full PR CI must pass before continuing the persistence cutover.
- PR #72 and PR #73 remain Open / Draft / Unmerged; no local test execution is claimed.


## 6.77 D1.19 OPAQUE login-state persistence and recovery-email token Drizzle cutover (2026-12-25)

- Migrated OPAQUE login-state persistence to the shared Drizzle runtime. User -> UserCredential row locking, exact authScheme/credentialVersion/opaqueKeyId/record checks, PostgreSQL-clock TTL sampling after locks, pending-state replacement, partial unique-index invariant, AES-256-GCM ciphertext/tag and wrapped-DEK persistence are preserved. The consumer already used Drizzle; both persistence and consumption now share the same runtime.
- Migrated OPAQUE account-recovery email start and confirmation services to Drizzle. Both flows preserve User -> UserCredential -> OpaqueAccountRecovery -> OpaqueAccountRecoveryToken lock order, digest-only 256-bit bearer tokens, PostgreSQL clock expiry, pending recovery revocation, one-time conditional token consumption, EMAIL_VERIFIED transition, and atomic audit insertion.
- Switched the recovery start and confirmation routes to invoke the Drizzle services. Account lookup and password-reset email-budget control remain transitional Prisma consumers and are not claimed migrated.
- Updated integration tests so Prisma is retained only for fixture setup, direct inspection and cleanup; the migrated services execute through the shared Drizzle runtime. Tests continue covering ciphertext-at-rest, identity binding, credential rotation, tamper rejection, TTL, replay, concurrent starts and one-winner email confirmation.
- No schema or migration changed. No local pnpm checks are claimed. This batch requires exact-HEAD typecheck, complete PostgreSQL integration suite, Next.js build, Drizzle Dependency Probe and PostgreSQL 16 Catalog Audit.
- PR #72 and PR #73 remain Open / Draft / Unmerged. No application database or Prisma migration was run.

**Next:** migrate remaining OPAQUE recovery completion/credential replacement and its routes/tests as one atomic domain slice; then continue registration/login challenge persistence and fixtures/scripts/lifecycle migration.


### D1.19 Drizzle cutover import normalization

- During post-commit source review of `c7168d60e9bc85c03c7d1dc9f7880eddb824cf18`, found a duplicate type-only import of the shared database types in `opaque-login-state.ts`. Consolidated it before accepting the CI result. No runtime behavior changed; the new exact HEAD must pass a fresh full CI cycle.


### D1.19 OPAQUE login-state persistence call-site correction

- Exact-HEAD PR CI for `b9a33fff31b37387903694523bb201f2fda0e388` passed the Drizzle Dependency Probe and PostgreSQL 16 baseline/catalog audit, but stopped at TypeScript typecheck before database tests/build.
- The login-start route still passed the transitional Prisma client to `persistOpaqueLoginState`, and the login-completion integration test did the same when creating challenges. Both now pass the shared Drizzle database. Prisma remains in the route only for the still-unmigrated account lookup; in the test it remains for fixture setup, inspection and cleanup.
- This corrects the adapter boundary only; no query semantics, schema or migration history changed. The new exact HEAD must pass typecheck, the complete PostgreSQL integration suite, build, Dependency Probe and Catalog Audit before D1.19 can be accepted.


## 6.78 D1.19 atomic OPAQUE recovery completion Drizzle cutover

- Migrated the final OPAQUE recovery completion transaction from Prisma Client to the shared typed Drizzle runtime. The recovery finish route and all completion-service integration calls now use Drizzle; Prisma remains in the integration file only for fixture creation, assertions, trigger injection and cleanup.
- Preserved the transaction's User -> UserCredential -> PasswordResetToken -> OpaqueAccountRecovery -> recovery registration challenge lock sequence, followed by deterministic locks for recovery tokens/codes and device -> session -> enrollment challenge -> channel -> recovery challenge -> OPAQUE login/registration challenges.
- Credential replacement, credentialVersion increment, recovery completion, stale recovery/token/code invalidation, legacy password-reset token deletion, session/channel/device/challenge revocation, and success audit insertion remain in one PostgreSQL transaction. The update uses exact credential-version and state predicates and fails the transaction on an unexpected row count.
- PostgreSQL remains the time authority; one validated clock_timestamp value is used for all completion timestamps. The audit metadata records affected-row counts from RETURNING results. No schema or migration change was made.
- This is a Drizzle adapter cutover, not yet an accepted completion until exact-HEAD TypeScript, PostgreSQL integration/concurrency/rollback tests, build, Dependency Probe and Catalog Audit pass. No local test execution or database migration is claimed.
- PR #72 and PR #73 remain Open / Draft / Unmerged.

**Next:** verify this exact recovery-completion cutover on CI. After acceptance, migrate remaining OPAQUE registration/login challenge persistence and remaining auth/key scripts, fixtures and database lifecycle commands before removing Prisma packages and generated runtime code.


## 6.79 D1.19 OPAQUE legacy registration challenge Drizzle cutover (2026-12-25)

- Migrated the authenticated legacy-account OPAQUE registration challenge start/finish service from Prisma Client to the shared typed Drizzle runtime.
- The start flow retains the User row lock, password-hash snapshot revalidation, LEGACY_SCRYPT scheme and empty-record checks, replacement of the previous pending challenge, five-minute PostgreSQL-clock expiry, credential-version snapshot, and one-pending-challenge uniqueness.
- The finish flow retains the User lock, owner-bound and unexpired conditional single-use challenge claim, credential-version validation, no-overwrite checks, and atomic credential-record update. A failed validation rolls back challenge consumption.
- Both registration API routes now call the shared Drizzle database. The integration tests execute the migrated services through Drizzle; Prisma remains only for fixture creation, direct inspection and cleanup.
- No schema or migration changed. The OPAQUE login-state persistence/consumption path is already on Drizzle; login-start account/credential lookup and login-finish account/audit lookups remain transitional Prisma consumers and are not claimed migrated.
- No local pnpm tests/typecheck/build are claimed. This exact commit requires full PR CI, PostgreSQL integration, build, Dependency Probe and PostgreSQL 16 Catalog Audit.
- PR #72 and PR #73 remain Open / Draft / Unmerged. No application database or Prisma migration was run.

**Next:** migrate the remaining OPAQUE login account/credential lookup and audit paths together with any associated fixture/script call sites, then continue the remaining auth/key and database lifecycle cutover.


### D1.19 OPAQUE registration cutover type-safety cleanup

- Removed an unused local binding around the explicit UserCredential row-lock query. The SQL lock itself remains unchanged; this is a TypeScript no-unused-locals cleanup discovered during post-commit review.
- The follow-up commit supersedes the just-pushed registration cutover SHA for acceptance; only the newest exact HEAD's full CI will be treated as authoritative.


### D1.19 OPAQUE registration Drizzle call-site correction

- Exact-HEAD PR CI for `6e9ee3b5f27d018cbc2cc322fe2aeb94dc56545a` passed the Drizzle Dependency Probe and PostgreSQL 16 Catalog Audit, but failed TypeScript typecheck before integration tests/build.
- Corrected the registration-start route's remaining Prisma account lookup to the shared Drizzle query API. The password-hash snapshot is still read before password verification and is revalidated under the User row lock inside the registration challenge transaction.
- Corrected all remaining registration integration service calls to pass `drizzleDb`; the separate Prisma fixture client is retained only for fixture setup, direct assertions and cleanup.
- This is a call-site adapter correction only. No schema, migration, lock ordering, password verification or challenge semantics changed. The corrected exact HEAD requires a fresh complete PR CI and all database gates; previous green checks are not reused.


### D1.19 OPAQUE registration challenge timestamp adapter correction

- Exact-HEAD PR CI for `496af66e6fc16faad27e36f414ba1d19da8e9c74` passed TypeScript typecheck and the Drizzle baseline/catalog gates, but five OPAQUE registration challenge integration tests failed before their assertions with Drizzle `PgTimestamp.mapToDriverValue` reporting `value.toISOString is not a function`.
- Root cause: when a legacy account had no `UserCredential` row yet, the registration-start service inserted the initial credential using the raw `clock_timestamp()` result without normalizing it. The later challenge-expiry clock path already normalized its result; the initial credential timestamp path did not.
- Normalize and validate the initial PostgreSQL clock result as a JavaScript `Date` before writing `UserCredential.updatedAt`. PostgreSQL remains the time authority; lock order, password-hash snapshot revalidation, credential-version snapshot, challenge expiry, single-use claim and transaction semantics are unchanged.
- The corrected exact HEAD requires a fresh full PR CI, including PostgreSQL integration and Next.js production build, plus Dependency Probe and PostgreSQL 16 Catalog Audit. No local checks are claimed.


### D1.19 OPAQUE registration challenge acceptance and login Drizzle cutover (2026-12-25)

- Exact HEAD `56d0d392d5961e0770c3486c9348b6b54cce6846` passed the full PR CI: TypeScript typecheck, all PostgreSQL integration tests, Next.js production build, Drizzle dependency probe, and PostgreSQL 16 catalog audit. The preceding timestamp adapter defect is resolved; registration challenge D1.19 cutover is accepted.
- Migrated OPAQUE login-start and login-finish account/credential lookup from Prisma raw SQL to typed Drizzle LEFT JOIN queries over User and UserCredential. The selected fields and nullable credential semantics remain equivalent.
- Migrated login failure audit persistence to the shared Drizzle database. The audit service retains best-effort behavior: database errors are logged only by coarse error class and return null, without changing generic authentication responses or exposing account existence.
- Both OPAQUE login routes no longer import or call Prisma. The legacy password login route also now passes the shared Drizzle database to the common login-failure audit service; its account/credential lookup remains a separate transitional Prisma query. The login failure audit integration test invokes the Drizzle service while retaining Prisma only for fixture setup, direct assertions, trigger injection, and cleanup.
- Existing protocol dummy-record behavior, rate limits, credential-version checks, one-time challenge consumption, generic 401 response, and session issuance flow are unchanged. No schema or migration changed.
- This login batch is pending exact-HEAD CI acceptance. No local pnpm checks are claimed; PR #72 and PR #73 remain Open / Draft / Unmerged.


### D1.19 Legacy password login Drizzle cutover (2026-12-25)

- Migrated the remaining legacy Scrypt login account/credential lookup from Prisma raw SQL to a typed Drizzle LEFT JOIN over User and UserCredential.
- The common login failure audit was already migrated to Drizzle in the preceding batch; this change removes the last Prisma dependency from the password login route.
- Legacy accounts without a UserCredential row still default to LEGACY_SCRYPT and credential version zero. OPAQUE accounts remain prohibited from falling back to a retained legacy password hash. Password verification, rate limits, generic 401 response, credential-version enforcement, session issuance and user response fields are unchanged.
- This exact-HEAD change is pending full PR CI and PostgreSQL integration acceptance. No schema or migration changed; no local pnpm checks are claimed.


### D1.19 Password-reset email control and reset-route Drizzle cutover (2026-12-25)

- Migrated the global SMTP budget / circuit-breaker service to typed Drizzle transactions over the singleton PasswordResetEmailControl row. PostgreSQL row-lock serialization, hourly budget, half-open probe lease, generation fencing, and database-clock semantics are retained.
- Migrated the forgot-password account/credential lookup to a Drizzle LEFT JOIN and moved SMTP reservation/outcome persistence to the shared Drizzle database. Generic public responses, OPAQUE-account exclusion, token discard on budget denial, and ambiguous SMTP-delivery handling are unchanged.
- Migrated reset-password token lookup to the typed Drizzle PasswordResetToken table; token consumption and credential/session mutation were already performed by the Drizzle domain service.
- Migrated SMTP breaker integration tests to the shared Drizzle database and typed schema queries. The suite retains explicit cleanup because it mutates the global singleton control row and exercises genuine concurrent transactions.
- This batch is committed as one exact-HEAD change and awaits full PR CI. No local pnpm checks are claimed. Device-enrollment and registration cutovers remain outstanding.


### D1.19 Exact-HEAD CI correction: OPAQUE recovery-start route adapter (2026-12-25)

- Exact-HEAD PR CI for `c95d5f48fc1fdc66117a82483f3a5afd65da866d` passed the Drizzle Dependency Resolution Probe and PostgreSQL 16 Catalog Audit; Push CI passed. PR CI failed at TypeScript typecheck because the OPAQUE recovery-start route still passed the transitional Prisma client to the already-Drizzle password-reset email budget and outcome services.
- Removed the route's remaining Prisma dependency. Account/credential lookup now uses a typed Drizzle LEFT JOIN, and SMTP reservation/outcome persistence uses the shared Drizzle database. OPAQUE record/key presence checks, generic public response, deferred work, token handling, and delivery-ambiguity behavior are retained.
- This is a missed call-site adapter migration discovered by exact-HEAD CI. No schema or migration changed. The corrective exact HEAD requires a fresh full PR CI, Dependency Probe and PostgreSQL 16 Catalog Audit; no prior green gate is reused.


## 2026-12-25 Drizzle 认证入口继续迁移

- `55ea20d` 的最新 HEAD 专属 Push CI、PR CI、Drizzle Dependency Probe 与 PostgreSQL Catalog Audit 全部通过；PR CI 的 PostgreSQL 集成测试和 Next.js production build 均已完成成功。
- 本轮将 `app/api/auth/register/route.ts` 从 Prisma 查询/事务切换到共享 Drizzle `db`：邮箱预查、User 创建和 CalendarSettings 初始化均由 Drizzle 完成；用户与设置仍处于同一数据库事务，账号创建仍不自动登录。
- 保留 IP / 邮箱限流、先执行密码 KDF 的重复邮箱路径、统一公开响应，以及并发唯一键冲突的幂等响应。PostgreSQL 唯一约束冲突按 SQLSTATE `23505` 处理。
- 当前提交只覆盖注册入口；设备登记服务及 start/finish 路由仍待迁移，相关 PostgreSQL 测试仍使用 Prisma fixture。不得把本次提交视为设备登记子任务完成。
- Drizzle 子任务：D1.19 OPAQUE 恢复/注册挑战与登录链路迁移已完成；密码重置邮件控制与 OPAQUE recovery start 调用方已迁移；本轮完成普通账号注册入口。设备登记、脚本/seeds/fixtures、数据库生命周期命令、Prisma 历史归档与运行时完全移除仍未完成。
- 本轮提交后必须以新 SHA 的 Push / PR CI 重新验收；不沿用 `55ea20d` 的绿灯。


## 2026-12-25 Device enrollment Drizzle cutover

- Migrated the device-enrollment challenge issuance and proof-completion services to the shared typed Drizzle database. User -> UserCredential -> Session -> EnrollmentChallenge lock order, PostgreSQL clock authority, pending-challenge replacement, single-use challenge consumption, P-256 SPKI/signature verification, atomic device creation/session binding/audit, and rollback on audit or binding failure are retained.
- Migrated both device-enrollment start/finish API routes to the shared Drizzle runtime. They no longer import the Prisma compatibility client.
- Updated issuance and completion integration tests to invoke the Drizzle services. Prisma remains in these tests only for transitional fixture creation, direct assertions, trigger setup, and cleanup; the dedicated schema-constraint challenge suite remains on the transitional fixture client.
- No schema or migration changed. No local pnpm checks are claimed. This batch requires exact-HEAD TypeScript, PostgreSQL integration/concurrency/rollback tests, Next.js build, Drizzle Dependency Probe and PostgreSQL 16 Catalog Audit.
- Device enrollment service/routes are no longer outstanding Prisma runtime consumers. Remaining Drizzle work includes remaining fixture/setup helpers, scripts/seeds/database lifecycle commands, and final Prisma archive/runtime/package removal.


## 2026-12-26 Drizzle key lifecycle and reference seed cutover

- Migrated KEK rotation creation to typed Drizzle with deterministic key-row locks, serializable isolation, and PostgreSQL unique/serialization conflict handling. Integration tests now exercise the Drizzle service while retaining transitional Prisma fixture setup/assertions.
- Migrated China festival reference seeding, administrator seeding, authentication key registry audit, and authentication key metadata registration to the shared Drizzle runtime.
- These scripts no longer import the Prisma compatibility client. Seed writes retain their prior idempotency and lifecycle consistency checks.
- No schema changes. The OPAQUE test-account fixture and recovery challenge completion are still Prisma consumers; remaining fixture helpers and database lifecycle commands remain outstanding.
- Exact-HEAD CI is required before the next batch.


## 2026-12-26 OPAQUE test-account fixture Drizzle cutover

- Migrated `scripts/seed-opaque-test-account.ts` from the Prisma compatibility client to the shared Drizzle runtime and typed User/UserCredential schema.
- Preserved strict local `calendar_auth_test` target checks, explicit external-email opt-in, unique new-account-only behavior, OPAQUE client/server registration, credential format validation, atomic User + UserCredential creation, and secret-buffer cleanup.
- The fixture now closes the shared PostgreSQL pool instead of disconnecting Prisma. No schema or migration changed.
- Exact-HEAD TypeScript, full PostgreSQL integration suite, Next.js build, Drizzle Dependency Probe and PostgreSQL 16 Catalog Audit are required before acceptance.


## 2026-12-26 Device recovery challenge Drizzle cutover

- Migrated `completeRecoveryWithChallenge` from Prisma Client transactions/raw queries to the shared typed Drizzle transaction runtime; all device-recovery persistence integration calls now invoke it through `drizzleDb`.
- Preserved the User -> UserCredential -> device -> session -> recovery challenge lock order, credential-version match, owner/device/session binding, pending-state checks, PostgreSQL-clock expiry enforcement, conditional single-use challenge consumption, and callback-in-transaction rollback semantics.
- The concurrent recovery-versus-device-revocation test remains a real multi-connection lock test; it was not converted to a rollback-only fixture transaction.
- No schema or migration changed. Exact-HEAD CI must verify TypeScript, all PostgreSQL integration/concurrency/rollback tests, Next.js build, Dependency Probe and Catalog Audit.


## 2026-12-26 recovery service migration syntax repair

- The first Drizzle cutover commit contained a malformed duplicated function declaration caused by an offset-based source replacement; exact-HEAD CI caught it at TypeScript parsing before integration tests ran.
- Replaced the complete function region using stable source boundaries. The function now has one Drizzle signature and retains the transaction/lock/expiry/single-use semantics documented above.
- No schema, migration, or workflow changes. Re-run the complete PR quality gates before further migration batches.


## 6.3 Drizzle 测试持久化迁移（2026-12-26）

- 基线分支：`feat/drizzle-migration`；本轮修改前 HEAD：`a87375eec245c1971887e73a5fe6c5fd7dee1f30`；PR #73 保持 Open / Draft / 未合并。
- 修改前 HEAD `a87375e` 的 Push CI、PR CI、Drizzle Dependency Resolution Probe、PostgreSQL Catalog Audit 均已通过。
- 将 `tests/opaque-account-recovery-email.integration.test.ts` 的 fixture 创建、数据断言、过期 token 更新、并发状态读取和清理全部切换到共享 Drizzle API；该文件不再依赖 Prisma Client 或 PrismaPg。
- 保留六项原有测试语义：token digest-only、邮件确认单次消费、重复请求撤销旧恢复事务、过期与 credentialVersion 失效、并发确认单一赢家、并发恢复请求串行化。
- 只改测试持久化层，不改变生产服务行为或数据库 Schema；清理通过 Drizzle transaction 按逻辑引用顺序显式执行。
- 下一步继续分批迁移其他 integration test 的 Prisma fixture/setup/assertion；真实并发用例保留独立连接/事务，不改造成单事务回滚测试。


## 2026-12-26 recovery email integration assertion correction

- Exact-HEAD PR CI for `f9d9498` passed TypeScript, Drizzle lifecycle contract, shared-pool contract, empty PostgreSQL 16 baseline, fixture rollback/retry, system seed, static database policy and PostgreSQL catalog checks. Push CI, Dependency Probe and Catalog Audit also passed.
- PostgreSQL integration tests exposed one incorrect assertion in the newly Drizzle-migrated recovery-email test: it counted every audit event for the fixture user, including the expected recovery-start event, while asserting that only the email-verification event existed.
- Narrowed the assertion to `OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED` with result `SUCCESS`. The concurrent confirmation result assertion itself was already passing; this is a test assertion correction, not a production-service concurrency change.
- No schema, migration, production service, or workflow change. The corrective commit requires fresh exact-HEAD Push/PR CI and the Drizzle-specific gates.


## 2026-12-26 Drizzle fixture helper compatibility correction

- Exact-HEAD PR CI for `945b8c3` passed the Drizzle Dependency Resolution Probe and PostgreSQL 16 Catalog Audit, while Push CI's PR-detection path succeeded. The PR quality-gate job failed at TypeScript typecheck because existing tests still passed transitional Prisma clients to the newly transaction-typed fixture helper.
- Kept existing call sites source-compatible temporarily, but made the first legacy client argument intentionally unused. Both `deleteUserFixtures` and `createUserWithCredential` now execute all persistence through the shared Drizzle pool and their own Drizzle transactions.
- This avoids retaining a Prisma dependency inside the helper and avoids a broad unrelated test-call-site rewrite in the same fix. The compatibility argument is transitional and can be removed as each remaining integration test is migrated.
- No schema, migration, production runtime, or test assertion behavior changed. Exact-HEAD PR CI must rerun typecheck, PostgreSQL integration suite, build, Dependency Probe and Catalog Audit.


## 2026-12-26 Drizzle fixture generated-field compatibility correction

- Exact-HEAD PR CI for `f767d6134064ad2c4a785782bfec725b115b31eb` passed the Drizzle Dependency Resolution Probe, PostgreSQL 16 Catalog Audit and Caddy ingress validation, but stopped at TypeScript typecheck. The migrated shared fixture helper's Drizzle insert types incorrectly required `User.id`, `User.updatedAt`, `UserCredential.id` and `UserCredential.updatedAt` at existing call sites that previously relied on Prisma-generated fixture defaults.
- Updated `createUserWithCredential` to make those four fields optional at the helper boundary and explicitly generate UUIDs plus timestamps when callers omit them. Explicit caller-supplied IDs/timestamps remain honored. Both inserts still execute in one Drizzle transaction through the shared pool.
- The first legacy Prisma-client parameter remains temporarily accepted but unused for call-site compatibility; it is not used for persistence.
- This correction changes test fixture construction only; no production service, schema, migration, workflow, or assertion semantics changed. The next exact-HEAD PR run must pass TypeScript before PostgreSQL integration and build can be considered.


## 2026-12-26 Account API Drizzle cutover

- Migrated `app/api/account/avatar/route.ts` GET/POST/DELETE persistence to typed Drizzle queries on the shared database pool. Binary image validation, size limits, response headers, rate limits and generic error handling are unchanged.
- Migrated `app/api/account/devices/route.ts` device listing to the typed Drizzle AuthDevice table, retaining the user scope, deterministic createdAt-desc/id-asc ordering, 100-row limit and current-session marker.
- Migrated `app/api/account/profile/route.ts` nickname update to Drizzle UPDATE ... RETURNING, preserving response fields and validation; a missing row now receives an explicit not-found response rather than assuming an update succeeded.
- Migrated `app/api/account/password/route.ts` account/password-hash and credential-scheme reads to Drizzle. The existing atomic password-change service was already Drizzle-backed; password verification, OPAQUE exclusion, credential-version mutation, session revocation/reissue and audit semantics are unchanged.
- No schema, migration or authorization policy changed. The adjacent device-revocation and OPAQUE recovery-code routes were already Drizzle-backed and were reviewed; neither needed a persistence change in this batch.
- This exact HEAD requires fresh Push/PR CI, TypeScript, PostgreSQL integration, Next.js production build, Dependency Probe and PostgreSQL 16 Catalog Audit. No local checks are claimed.


## 2026-12-26 Calendar and festival API Drizzle cutover

- Migrated the Calendar Settings PATCH endpoint to the shared Drizzle database. The settings upsert locks the logical User row, rejects unavailable users, and preserves the single-row-per-user upsert behavior.
- Migrated custom festival list/create/update/delete endpoints and their transaction-backed domain operations to Drizzle. User ownership and role are read under a User row lock; administrators create PUBLIC festivals, ordinary users create PERSONAL festivals, and mutation scope checks remain inside the transaction. Date-range validation and response schemas remain enforced.
- Migrated China Festival admin list/create/update/activation/delete endpoints to Drizzle. List pagination/search is typed, writes recheck ADMIN role under a row lock, and every mutation is constrained to country CN. JSON date-rule schema-version validation remains at the response boundary.
- Added a dedicated Drizzle calendar persistence module. Existing Prisma-backed calendar domain functions remain temporarily for the holiday-version import/history routes and their integration tests; this commit does not claim the entire calendar domain is Prisma-free.
- No schema or migration changed. Exact-HEAD TypeScript, PostgreSQL integration tests, Next.js build, Drizzle Dependency Probe and PostgreSQL 16 Catalog Audit are required before acceptance. No local pnpm checks are claimed.


## 2026-12-26 Calendar API exact-HEAD TypeScript correction

- Exact-HEAD PR CI for `928d29b01a6603581d53c6526328d1385ac81988` passed Push CI, Drizzle Dependency Resolution Probe and PostgreSQL 16 Catalog Audit. The PR quality gate stopped at TypeScript typecheck before integration tests/build.
- Corrected three type errors in the new calendar Drizzle persistence layer: imported the date-bound operators used by the admin public-festival year filter; handled the aggregate count query as a potentially empty result; and normalized Zod partial-patch fields so absent properties are omitted rather than passed as explicit `undefined` under `exactOptionalPropertyTypes`.
- No behavior, schema, migration, lock ordering, route contract or authorization policy changed. All prior green gates are tied to the old SHA and must be rerun on the corrective commit.


## 2026-12-26 Annual schedule and statutory rule version Drizzle cutover

- Added a dedicated typed Drizzle persistence module for annual holiday schedule and statutory rule version lifecycle operations: import, activate/deactivate, and delete.
- Migrated the annual-schedule and holiday-rules import/activation/deletion API routes away from the Prisma compatibility client. Admin role is rechecked under a locked User row in the same transaction; advisory transaction locks continue to serialize version mutations.
- Preserved annual schedule single-active-version-per-country/year behavior and statutory effective-date timeline clipping/deactivation rules. Country CN scope remains enforced for activation and deletion; imports retain the document country and unique-version enforcement.
- Updated calendar integration coverage to invoke the Drizzle version services while retaining transitional Prisma only for existing fixture creation, non-version calendar domain coverage, and independent read assertions. Concurrent import and activation cases remain real concurrent transactions.
- No schema or migration changed. Exact-HEAD CI must verify TypeScript, PostgreSQL integration/concurrency tests, Next.js build, Dependency Probe and Catalog Audit; no local checks are claimed.


## 2026-12-26 Calendar integration settings fixture type correction

- Exact-HEAD PR CI for `46a91b2` passed Push CI, Drizzle Dependency Resolution Probe, PostgreSQL 16 Catalog Audit and Caddy ingress validation. The PR quality gate stopped at TypeScript typecheck because the missing-user rejection test passed only `year` to `upsertCalendarSettings`, whose production contract correctly requires the complete `CalendarSettingsInput`.
- Updated that negative test to pass a complete, schema-valid settings object while retaining its randomly generated nonexistent user ID and the expected `CALENDAR_USER_UNAVAILABLE` assertion.
- This is a test-fixture typing correction only; no production code, schema, migration, workflow, or runtime behavior changed. Exact-HEAD PR CI must rerun before further migration work is stacked.


## 2026-12-26 Calendar integration suite Drizzle cutover

- Removed the Prisma client and Prisma PostgreSQL adapter from `tests/calendar-data.integration.test.ts`. The suite now creates its four role-specific User fixtures through the shared Drizzle pool and removes them through the Drizzle fixture cleanup helper.
- Migrated custom festival, ChinaFestival, annual schedule and statutory-rule fixture writes, reads, counts and cleanup statements to typed Drizzle table operations. Domain service calls remain on their already-migrated Drizzle implementations.
- Preserved the test scenarios and independent pool-backed concurrency behavior: annual schedule imports/activations and statutory-rule imports/activations still execute concurrent service transactions via `Promise.all`; no encompassing rollback transaction was introduced.
- No production runtime, schema, migration, or authorization behavior changed. Exact-HEAD TypeScript, PostgreSQL integration tests, Next.js build, Dependency Probe and Catalog Audit must pass before acceptance. No local test execution is claimed.


## 2026-12-26：Calendar Prisma 领域服务遗留模块清理

- 上一批代码 HEAD：`65387c68ec868f29d9fb2a1ac2886a8de6d68a59`；对应 Push CI、PR 主质量门、Drizzle Catalog Audit、Dependency Resolution Probe 均通过。
- Calendar 领域写服务已分别由 `lib/calendar-drizzle.ts` 与 `lib/calendar-version-drizzle.ts` 承接；日历集成测试已迁移到 Drizzle。
- 删除已被 Drizzle 领域服务替代的旧 `lib/calendar-integrity.ts`，避免保留一份仍依赖 Prisma Client 的重复实现。
- 本次删除以 CI Typecheck、测试和构建作为引用完整性验证；如发现残留导入，将在下一批优先修复，不会移除 Prisma 运行时兼容层或依赖，直到全仓库引用审计完成。
- 尚未修改 `lib/prisma.ts`、Prisma schema/client、历史 Prisma migrations、依赖或 package scripts。历史 Prisma migrations 继续仅作档案；Drizzle baseline 是空 PostgreSQL 初始化基线。
- 未运行本地测试；由新 HEAD 的 GitHub Actions 进行验收。未触碰 PR #72/#73 状态。


- CI 修复跟进：删除旧 Calendar integrity 模块后，Typecheck 揭示管理节日页面与日历 bootstrap 仍引用旧服务。已将管理页分页/计数改为 `listPublicCustomFestivalsAdmin`，设置写入和可见节日读取改为 Drizzle `calendar-drizzle`；同时移除这两个调用方对 Prisma 的读取依赖。该修复随新提交重新触发全套 CI。


### Drizzle calendar-settings bootstrap correction

- The `66c6897` PR quality gate exposed that calendar bootstrap and the admin festival page need a year-only settings upsert, not a replacement of the user's full preference record.
- Drizzle `upsertCalendarSettings` now accepts a required year plus optional preference fields. New rows receive the database-schema defaults; conflict updates modify only supplied fields, preserving existing user preferences.
- Added PostgreSQL integration coverage for default creation and partial preference updates. The new commit requires fresh CI acceptance.


## 2026-12-26 Drizzle Prisma 引用清理批次

- 精确 HEAD `fca4fc4ea3afcebbb197fd441d769e62006a8de3` 的 Push 工作流、PR 主质量门、Drizzle PostgreSQL Catalog Audit、Dependency Resolution Probe 均 completed / success；PR Agent Review 为 skipped。该提交的 CI 验收完成。
- 继续审计运行时代码后，定位到两个残留 Prisma 引用：`app/admin/holidays/page.tsx` 的法定规则/年度安排读取，以及设备撤销 Route Handler 中未使用的 Prisma import。
- 本批将管理员假期页的 CN 规则集和年度安排查询改为共享 Drizzle 数据库与 schema 表；保留原有管理员身份检查、CN 范围、排序和 DTO 映射。设备撤销路由移除无用 Prisma import，撤销仍由已迁移的 Drizzle 持久化服务执行。
- 本批不删除 Prisma 兼容层、依赖、配置或历史 Migration。待全仓库运行时/测试/脚本引用审计完成后，再统一切换 package scripts 和移除 Prisma runtime/CLI。
- 本提交尚待新的 Push / PR CI 验收；未声称本地执行测试。


## 2026-12-26：认证会话版本集成测试迁移到 Drizzle

- 将 `tests/auth-session-version.integration.test.ts` 从 Prisma Client / PrismaPg 改为共享 Drizzle DB 与 schema 查询；测试 fixture 创建和清理均通过 Drizzle helper。
- 保留无 UserCredential 历史用户的 version-zero 兼容语义、凭据版本升级后的旧会话拒绝、过期时间校验和无效会话不落库断言。
- 保留 credential update 与 session persistence 的真实跨连接竞争：测试事务持有 User 行锁，持久化服务通过共享 Pool 的另一连接等待后读取最新 credential version；未用单事务包装该并发路径。
- 本批尚未移除 Prisma runtime 或依赖。该提交须由精确 HEAD 的 Typecheck、PostgreSQL integration、build、Catalog Audit 与 Dependency Probe 验收。


## 2026-12-26 Login/logout audit and OPAQUE session integration tests Drizzle cutover

- Migrated `tests/login-logout-audit.integration.test.ts` and `tests/opaque-auth-session.integration.test.ts` from Prisma Client/PrismaPg to the shared typed Drizzle database.
- Replaced fixture creation, session/device/channel/challenge writes, audit and state assertions, credential-version updates, and cleanup with Drizzle schema operations.
- PostgreSQL clock-derived expiry values remain authoritative and are normalized from the node-postgres driver result. Failure-injection triggers remain explicit PostgreSQL DDL and are installed/removed through Drizzle SQL execution.
- Preserved login/logout audit atomicity, rollback on audit persistence failure, exact OPAQUE credential-version enforcement, expired-session rejection, missing-record rejection, and the existing integration test boundaries.
- No production service, schema, migration, or workflow behavior changed. Transitional fixture-helper call signatures remain until all Prisma test call sites are migrated.
- Exact-HEAD Push CI, PR quality gate, PostgreSQL 16 Catalog Audit, and Drizzle Dependency Resolution Probe are required; no local pnpm checks are claimed.


## 2026-12-26 Device enrollment challenge and issuance tests Drizzle cutover

- Migrated `tests/device-enrollment-challenge.integration.test.ts` and `tests/device-enrollment-issuance.integration.test.ts` to the shared Drizzle client and typed schema; removed per-test Prisma clients and adapter usage.
- Converted fixture setup, challenge/session/device/credential reads and writes, aggregate assertions, and fixture cleanup to Drizzle operations.
- Replaced Prisma `P2002` assertions with PostgreSQL unique-violation SQLSTATE `23505`, including nested driver-cause traversal.
- Preserved one-time nonce digest storage, per-session pending challenge uniqueness, challenge replacement, cross-session isolation, consumed-state constraints, stale credential rejection, session expiry/revocation, device-bound session rejection, concurrent issuance single-pending semantics, and logout-versus-issuance race coverage.
- No production service, schema, migration, or workflow changed. This commit requires fresh exact-HEAD PR quality gate, PostgreSQL integration tests, build, Drizzle Dependency Probe and PostgreSQL 16 Catalog Audit. The device-enrollment completion and OPAQUE login completion suites remain for the next batch.


## 2026-12-26 Device enrollment completion and OPAQUE login completion tests Drizzle cutover

- Migrated `tests/device-enrollment-finish.integration.test.ts` and `tests/opaque-login-completion.integration.test.ts` from Prisma Client/PrismaPg to the shared Drizzle pool and typed schema.
- Replaced fixture creation, session/device/challenge/credential assertions, clock-derived expiry reads, credential-version races, and explicit fixture cleanup with Drizzle operations.
- Kept the P-256 proof verification, replay rejection, invalid-signature/cross-origin rejection, stale credential/session/expiry checks, cross-user/session transplant rejection, concurrent one-winner completion, and audit-trigger rollback assertions.
- Kept OPAQUE protocol fixture generation and real protocol finish verification; retained single-use challenge consumption, concurrent one-winner session issuance, stale credential version rejection, malformed finish rejection, and password-reset-versus-session-persistence race coverage.
- Concurrency cases continue to use independent shared-pool connections; no encompassing rollback transaction was introduced. The file-key-provider test skip condition and temporary key-file lifecycle are unchanged.
- No production service, schema, migration, or workflow changed. Exact-HEAD CI must verify typecheck, PostgreSQL integration/concurrency tests, Next.js build, Drizzle Dependency Probe and PostgreSQL 16 Catalog Audit.


## 2026-12-26 Drizzle test migration typecheck correction

- The first CI pass for the device-enrollment-finish and OPAQUE-login-completion test cutover caught three Drizzle query-builder typing errors: timestamp fixture reads used select builders without a FROM clause, so the builder was not awaited as a query.
- Added a one-row SQL FROM source to each clock-derived fixture query, making the Drizzle query execute and return the typed result rows before destructuring.
- The initial failed run stopped at Typecheck; PostgreSQL integration tests and Next.js build did not run. A new exact-HEAD CI run is required.


- Follow-up static review tightened the clock fixture SELECTs to read from the already-inserted fixture User row rather than a raw SQL FROM fragment, keeping all fixture reads on typed Drizzle tables.


## 2026-12-26 Drizzle clock fixture runtime normalization

- Exact-HEAD CI for `d6dabb60` passed Typecheck, TypeScript safety policy, Drizzle lifecycle/shared-pool contracts, empty-database baseline and migration checks, seed idempotency, static DB policy, and PostgreSQL no-FK/no-trigger audit.
- PostgreSQL integration execution exposed a node-postgres runtime detail not represented by the `sql<Date>` TypeScript annotation: clock-derived timestamp expressions returned strings. Passing those values directly into Drizzle timestamp columns caused `value.toISOString is not a function` in the device-enrollment fixture; the OPAQUE session fixture similarly failed the strict Date input validation.
- Normalize both clock-derived fixture timestamps to JavaScript `Date` values at the test boundary before inserting/persisting sessions. This changes only integration-test fixture adaptation, not production expiry validation or database clock authority.
- The run reported 116 passing, 8 failing and 1 skipped tests; all 8 failures are accounted for by the shared device-enrollment fixture timestamp issue (7 cases) and OPAQUE session fixture timestamp issue (1 case). Next exact-HEAD CI must rerun the full quality gate, PostgreSQL integration suite, build, Catalog Audit and Dependency Probe.


## 2026-12-26 Device enrollment secondary-user fixture timestamp correction

- The exact-HEAD `2c2ad9c` run passed Typecheck, TypeScript safety policy, Drizzle lifecycle/runtime contracts, empty-database baseline, migration rollback/retry, idempotent seed, static database policy, PostgreSQL catalog audit and Dependency Probe.
- PostgreSQL integration tests reached 123 passing / 1 failing / 1 skipped. The sole remaining failure was the cross-user/session transplant test's secondary-user fixture, which had one clock-derived timestamp normalization call site not included in the prior correction.
- Normalize that secondary user's session expiry to a JavaScript `Date` before the Drizzle insert, matching the primary-user fixture. No production logic or test scenario changes.
- Next exact-HEAD CI must rerun the complete quality gate and build.


## 2026-12-26 — Auth persistence test migration (incremental)

- The two PostgreSQL rate-limit integration tests in `tests/auth-persistence.integration.test.ts` now use the shared Drizzle client for reads and cleanup; removed their per-test Prisma adapter/client instances.
- Preserved the 40-request atomic bucket contention assertion, window-expiry reset assertion, and guaranteed key-scoped cleanup.
- The remaining auth-persistence scenarios are still under migration; this is not the completion of the test-file or Prisma removal work.


## Drizzle ORM 替换执行补充（2026-12-26）

> 本节记录横向 ORM 替换子任务；它不改变上文十阶段主路线，也不表示阶段 4/5 已关闭。

- Drizzle 首版完整 baseline 已由空 PostgreSQL 16 数据库验证；重复迁移 no-op、失败回滚/重试、catalog fingerprint 与幂等 system seed 均已有 CI 门禁。
- 认证、设备、恢复、密码重置、Calendar API/页面及多组集成测试已迁移至 Drizzle。普通数据库 CRUD 测试逐步改为 Drizzle；真实并发、跨连接锁竞争和提交可见性测试继续使用独立连接。
- 当前横向子任务剩余重点：tests/auth-persistence.integration.test.ts 的 Prisma fixture/query/assertion 迁移；随后全仓 Prisma 引用盘点、移除 Prisma runtime/CLI/generated client/adapter 与配置。
- 本轮将 db:init、db:reset、db:studio 的命令入口切换为 Drizzle-only：初始化执行 Drizzle migration + system/reference seeds；reset 先经显式目标确认，在单一事务内重建 public schema，再执行完整 Drizzle migration 和 seeds；Studio 使用 drizzle-kit studio。
- scripts/check-drizzle-lifecycle-contract.mjs 同步扩展为检查五个数据库生命周期命令，阻止 Prisma 命令重新进入这些入口。
- 当前最新已核验代码基线：3ab748ee60a77ffa2cd9a277115d906426ce3323；Push CI、PR CI、Catalog Audit、Dependency Probe 均成功。PR #73 和 PR #72 保持 Open / Draft / Unmerged。
- 本轮数据库生命周期切换提交及其新 HEAD 的 CI 结果须在后续记录；此处不把基线 SHA 的绿色结果冒充新提交验收。


## 2026-12-26 — Drizzle auth-key rotation integration coverage

- Migrated the three key-rotation integration scenarios in `tests/auth-persistence.integration.test.ts` from isolated Prisma clients and Prisma CRUD to the shared Drizzle pool.
- Preserved KEK endpoint validation, one-in-flight rotation behavior, concurrent start arbitration, and the database partial unique index enforcing one ACTIVE key version per purpose.
- PostgreSQL unique-constraint assertions now check SQLSTATE `23505` rather than Prisma's adapter-specific `P2002`; test cleanup is scoped by generated rotation/key IDs.
- Remaining auth-persistence tests still contain Prisma fixture and query usage; Prisma runtime removal is not yet complete.


## 2026-12-26 — Drizzle unique-violation assertion correction

- The first exact-HEAD PR quality-gate run after the key-rotation test migration passed Typecheck, lifecycle/shared-pool contracts, empty-database baseline, rollback/retry, seed, static DB policy and catalog checks.
- PostgreSQL integration had one failure: Drizzle's node-postgres adapter wraps the underlying PostgreSQL error, placing SQLSTATE `23505` on the nested `cause` rather than the outer error object.
- Updated the partial-unique-index test assertion to inspect the wrapped PostgreSQL cause and still require SQLSTATE `23505`; this preserves verification of the actual database constraint rather than relying on adapter-specific Prisma codes.
- The same run's unit/integration summary was 1 failing assertion; all other tests passed and one existing guarded test was skipped. A new exact-HEAD full CI run is required.


## 2026-12-26 — Drizzle auth-persistence fixture migration CI acceptance

- Exact HEAD `ebbb64c981b209f71d01a282803fb7eb5f1d84eb` passed the PR shared quality gate: TypeScript typecheck, TypeScript safety policy, Drizzle lifecycle/shared-pool contracts, empty PostgreSQL baseline, migration rollback/retry, idempotent system seed, static database policy, no-physical-FK/no-user-trigger catalog check, unit and PostgreSQL integration tests, and Next.js production build.
- The same exact HEAD passed the independent PostgreSQL 16 Drizzle Catalog Audit, including applying the committed baseline twice and verifying the catalog fingerprint and additive migration rollback/retry behavior.
- Drizzle Dependency Resolution Probe also completed successfully. PR Agent Review was skipped; this is not a required code-quality gate.
- The latest auth-persistence test batch moved the common fixture inserts and PostgreSQL-clock expiry normalization to typed Drizzle operations. Prisma remains temporarily for legacy fixture callback reads/writes and selected transaction/lock-observation assertions; the test file is not yet Prisma-free.
- PR #73 remains Open / Draft / Unmerged. PR #72 remains Open / Draft / Unmerged. No merge or close action was taken.
- Next: continue migrating the remaining `tests/auth-persistence.integration.test.ts` fixture operations, CRUD assertions, and explicit PostgreSQL lock/trigger operations to Drizzle; preserve independent connections for concurrency tests. Then remove transitional Prisma test helpers and perform a repository-wide Prisma reference audit before deleting Prisma packages/runtime/configuration.


## 2026-12-26 — Drizzle auth-persistence session/device revocation test migration

- Exact HEAD `7aa13e4b73b5faf0c048b76ab7a740f893f22826` passed the PR shared quality gate, PostgreSQL 16 Catalog Audit and Drizzle Dependency Resolution Probe. The shared quality gate included typecheck, PostgreSQL integration tests and Next.js production build.
- Migrated the single-session logout integration scenario to a Drizzle-only fixture path. Its second session, recovery challenge and SecureChannel are inserted and asserted through typed Drizzle queries; the test confirms logout revokes only the selected session's artifacts.
- The next batch also migrates user-wide credential revocation and device revocation with incomplete legacy owner metadata to Drizzle-only fixture setup, inserts, reads and audit assertions. Repeated device revocation remains idempotent, and recovery remains denied after revocation.
- The test suite still contains Prisma-backed fixture/query usage in other scenarios; no claim of complete Prisma removal is made. The shared test fixture helper retains a temporary ignored legacy parameter until all remaining call sites have migrated.
- The new combined code + ledger commit requires exact-HEAD PR CI, PostgreSQL 16 Catalog Audit and Dependency Resolution Probe. PR #72 and #73 remain Open / Draft / Unmerged.


## 2026-12-26 — Drizzle recovery and cross-owner device-reference test migration

- Exact HEAD `3f34e865e9285f1ef83fdff0ec73a0ea9d601582` passed the PR shared quality gate, PostgreSQL 16 Catalog Audit and Dependency Resolution Probe. The shared quality gate included TypeScript checks, PostgreSQL integration tests and the Next.js production build.
- Migrated user-wide session/challenge revocation, device revocation with incomplete legacy owner metadata, cross-owner dangling device references, failed recovery rollback, stale credential-version recovery rejection, and mismatched session/device recovery guards to the Drizzle-only fixture path.
- Replaced Prisma CRUD and assertions in these scenarios with typed Drizzle inserts/selects and explicit Drizzle SQL for PostgreSQL catalog constraint inspection. The cross-owner case still verifies the database CHECK rejects an explicit owner/user mismatch while device revocation clears permitted dangling references without granting recovery.
- The independent in-flight recovery-versus-device-revocation lock test and expiry-while-waiting tests remain separate transaction/concurrency coverage and are not wrapped in a shared rollback transaction. Other auth-persistence cases still use transitional Prisma and remain to be migrated.
- The combined code + ledger commit requires exact-HEAD PR quality gate, Catalog Audit and Dependency Probe. PR #72/#73 remain Open / Draft / Unmerged.


## 2026-12-26 — Auth-persistence Drizzle migration TypeScript correction

- Exact-HEAD PR CI for `ea2aca437bb253356a8e04831d381ff877c4ac22` stopped at TypeScript typecheck before PostgreSQL integration tests or Next.js build. Catalog Audit and Dependency Resolution Probe both passed.
- Corrected the new typed Drizzle auth-persistence tests by importing the `userCredential` schema used by the stale-credential recovery case and explicitly narrowing the raw PostgreSQL catalog query result rows before accessing the named columns under `noPropertyAccessFromIndexSignature`.
- No production code, schema, migration, SQL policy, transaction boundary, or test assertion semantics changed. A new exact-HEAD PR CI run is required.


## 2026-12-26 — Drizzle auth-persistence credential fixture typing correction

- The first corrective exact-HEAD run for `6915ab7` advanced past the raw catalog result typing but still stopped at TypeScript: the Drizzle `userCredential` insert schema requires explicit `id` and `updatedAt` values in this repository's current schema declaration.
- Added a generated UUID and explicit timestamp to the legacy-credential test fixture. This is test fixture data only; credential-version and recovery rejection assertions are unchanged.
- Catalog Audit and Dependency Probe passed on the prior candidate; the next exact-HEAD PR quality gate must rerun before acceptance.


## 2026-12-26 — Drizzle recovery expiry and lock-contention test migration

- Exact HEAD `05860d1b8bbbb989580781b6d3fc6132c9df230e` passed the PR shared quality gate, PostgreSQL 16 Catalog Audit and Dependency Resolution Probe. Typecheck, PostgreSQL integration tests and Next.js production build all succeeded.
- Migrated recovery-challenge single-use concurrency, challenge-expiry-while-waiting, session-expiry-while-waiting, and in-flight recovery versus device-revocation tests to the Drizzle-only fixture path.
- Lock holders now use explicit Drizzle transactions and typed updates; lock-wait observation uses a separate shared-pool query connection. The service under test continues to execute on its own connection, preserving real PostgreSQL row-lock contention and database-clock expiry behavior.
- The remaining auth-persistence Prisma call sites are concentrated in session/user revocation concurrency, password-reset scenarios, and audit-failure trigger setup/assertions. The next exact-HEAD CI run must validate the new test batch.


## 2026-12-26 — Drizzle user-session revocation and password-reset test migration

- Exact HEAD `b5706049fd93a1807be984939f56943026c17aca` passed the PR shared quality gate, PostgreSQL 16 Catalog Audit and Dependency Resolution Probe, including the real recovery/device row-lock contention scenarios.
- Migrated password-change user-wide session revocation, concurrent session-creation versus user-revocation serialization, owner-scoped password-reset token cleanup, and single-use password-reset consumption to the Drizzle-only fixture path.
- The concurrent session creator now holds the User row through an explicit Drizzle transaction while the revocation service waits on a separate shared-pool connection; the test still verifies both sessions are revoked after the serialized commit.
- Password-reset tests now use Drizzle for user/credential/token setup and all postcondition reads. Token single-use, credential version increment, authorization-state revocation and token cleanup assertions are preserved.
- Other password-reset rollback/OPAQUE/cooldown tests and audit-failure trigger scenarios remain to migrate. The next exact-HEAD CI run is required for this batch.


## 2026-12-26 — Drizzle password-reset rollback coverage

- Exact HEAD `cece192775671e08af61151f2365f183800f3b01` passed the PR shared quality gate, PostgreSQL 16 Catalog Audit and Dependency Resolution Probe.
- Migrated password-reset rollback-on-session-revocation-failure and OPAQUE credential-protection tests to the Drizzle-only fixture path. User password, credential and token fixtures plus all postcondition reads now use typed Drizzle operations.
- Preserved the atomic rollback assertions for legacy credential reset and the unsupported-OPAQUE behavior, including token cleanup without mutating the OPAQUE credential or revoking sessions.
- Other password-reset cooldown/validation tests and audit-failure trigger coverage remain in migration scope. This batch requires exact-HEAD CI.


## 2026-12-26 — Drizzle password-reset cooldown and token-policy coverage

- Exact HEAD `e061b431c5134b7ec60aea85779da882b902178d` passed the PR shared quality gate, PostgreSQL 16 Catalog Audit and Dependency Resolution Probe.
- Migrated concurrent password-reset cooldown reservation, OPAQUE credential cooldown non-consumption, SHA-256 digest/timing-policy rejection, and atomic token-replacement/expiry validation tests to Drizzle-only fixtures and typed queries.
- Preserved the one-token-per-cooldown concurrency assertion, PostgreSQL-clock lifetime bounds, unchanged cooldown for unsupported OPAQUE credentials, and rollback of the previous token when a caller-supplied successor expiry is invalid.
- Account-write rate-limit and audit-trigger failure tests remain the final Prisma-backed scenarios in this integration suite; exact-HEAD CI is required for the current batch.


## 2026-12-26 — Auth-persistence integration suite fully migrated to Drizzle

- Exact HEAD `dc1018296e285e6ebd0833d47a41ca8466dff023` passed the PR shared quality gate, PostgreSQL 16 Catalog Audit and Drizzle Dependency Resolution Probe.
- Migrated the final account-write rate-limit and device-revocation audit-failure scenarios to the Drizzle-only fixture path. User mutations, rate-limit cleanup, state assertions, audit assertions, and temporary PostgreSQL trigger/function DDL now execute through the shared Drizzle pool.
- Preserved fail-closed 429 behavior, guaranteed rate-limit cleanup, audit-trigger injection, transactional rollback of device/session/channel/challenge changes, and guaranteed trigger/function removal in a finally block.
- Removed the last `PrismaClient` / `PrismaPg` imports, Prisma per-test client construction, legacy callback fixture helper, and `$disconnect` from `tests/auth-persistence.integration.test.ts`. All scenarios in this integration suite now use Drizzle for fixture creation, reads, writes, concurrency lock observation, and cleanup.
- The file-level migration is complete; other test files and repository runtime/scripts may still contain Prisma references. Next work is a repository-wide Prisma reference audit and migration of remaining test helpers/call sites before removing Prisma packages and runtime configuration.
- This combined code + ledger commit requires exact-HEAD PR quality gate, Catalog Audit and Dependency Probe.


## 2026-12-26 — Password credential and audit integration suite Drizzle cutover

- Exact HEAD `20abef39d4d0042941ffce8c6202b12b04c32500` passed the PR shared quality gate, PostgreSQL 16 Catalog Audit and Dependency Resolution Probe. The complete `auth-persistence.integration.test.ts` suite is now Prisma-free.
- Migrated `tests/password-credential-audit.integration.test.ts` to Drizzle-only fixture creation, active-session setup, audit queries, credential/password/token assertions, and cleanup.
- Password-change and password-reset audit-failure injection remains real PostgreSQL trigger DDL executed through Drizzle; triggers/functions are removed in finally blocks. Success audit metadata, credential-version increments, session revocation, and rollback-on-audit-failure assertions are retained.
- Removed Prisma Client/adapter and per-test Prisma connection lifecycle from this suite. The next exact-HEAD CI run must validate the migration.


## 2026-12-26 — OPAQUE login-state integration test Drizzle cutover

- Exact HEAD `4e0d2a866c372decce14141f9615ff1c9712dbab` passed the PR shared quality gate, PostgreSQL 16 Catalog Audit and Dependency Resolution Probe. The password credential audit suite is now Drizzle-only.
- Migrated `tests/opaque-login-state.integration.test.ts` away from Prisma Client/PrismaPg. User/credential fixtures and cleanup, encrypted-state reads, expiry updates, tamper mutations, credential-version updates, and assertions now use the shared Drizzle pool.
- Preserved the delayed-start timing test with a real Drizzle transaction holding the User row lock while the login-state persistence service waits on another pool connection; database clock values are normalized at the test boundary.
- Ciphertext, wrapped-DEK, GCM tag tampering, one-time consumption, identity binding, concurrent starts, expiry and stale credential-version rejection remain covered. Exact-HEAD CI must validate this migration.


## 2026-12-26 — OPAQUE login-state Drizzle cutover typecheck correction

- The first exact-HEAD run for `a3d01e74f3078de97e644b084d5cdc2342e25a5b` passed Catalog Audit and Dependency Probe but stopped at TypeScript before integration tests/build.
- Corrected the second owner fixture to use the Drizzle shared pool rather than the removed Prisma variable, and imported the `userCredential` schema for the credential-version mutation used by the test.
- No protocol assertions, cryptographic behavior, locking, expiry policy or production code changed. A new exact-HEAD PR quality gate is required.


## 2026-12-26 — OPAQUE recovery-code store integration suite Drizzle cutover

- Exact HEAD `e446b9e21d2ee6ebf8541ba4f58dea45c39e7826` passed the PR shared quality gate, PostgreSQL 16 Catalog Audit and Dependency Resolution Probe. The OPAQUE login-state suite now uses Drizzle exclusively.
- Migrated `tests/opaque-recovery-code-store.integration.test.ts` to Drizzle-only fixture creation/cleanup, recovery-code reads/counts, audit assertions, and temporary PostgreSQL trigger/function DDL.
- Preserved ten-digest-only storage, initial issuance idempotency, atomic rotation/revocation, stale credential-version rejection, one-time proof arbitration, and rollback when audit persistence fails. Trigger/function cleanup remains in finally blocks.
- Removed Prisma Client/adapter usage and per-test connection lifecycle from this suite. Exact-HEAD CI must validate the migration.


## 2026-12-26 — Recovery-code store test migration typecheck correction

- The first exact-HEAD run for `6f630d81710112274e62e531a6ecceffdd0f06d9` passed the PostgreSQL 16 Catalog Audit and Dependency Probe but stopped at TypeScript due duplicate Drizzle imports and a missing local `requiredAt` helper.
- Removed duplicate imports and added the bounded array accessor used by the Drizzle audit lookup. No application logic, test scenarios or assertions were changed.
- A new exact-HEAD PR quality gate is required.


## 2026-12-26 — OPAQUE recovery-code consumption integration suite Drizzle cutover

- Exact HEAD `fdb89126c924834b5f82c2b347e1bcfad1b1bda4` passed the PR shared quality gate, PostgreSQL 16 Catalog Audit and Dependency Resolution Probe after the recovery-code store suite was migrated.
- Migrated `tests/opaque-recovery-code-consumption.integration.test.ts` to the shared Drizzle pool for fixture creation/cleanup, credential and recovery state queries, recovery-code digest checks, audit counts, expiry/status mutations, and temporary PostgreSQL trigger/function injection.
- Preserved single-use consumption, replay rejection, wrong-user and malformed/stale-version rejection, expiry and email-state gates, concurrent single-winner consumption, server-derived owner/version lookup, and transaction rollback on audit failure.
- Removed Prisma Client/adapter construction and disconnect lifecycle from this suite. Exact-HEAD PR CI, Catalog Audit and Dependency Probe are required.


## 2026-12-26 — Recovery-code consumption fixture timestamp correction

- The first exact-HEAD run for `8c5301a92bd8b82971ec1b1585058944f2c9778d` passed Catalog Audit and Dependency Probe but TypeScript identified the required `updatedAt` field on the Drizzle `opaqueAccountRecovery` insert fixture.
- Added the explicit fixture update timestamp to both primary and cross-user recovery transaction inserts. No service logic or assertions changed.
- New exact-HEAD PR quality gate required.


## 2026-12-26 — Cross-user recovery fixture timestamp correction

- The exact-HEAD retry for `4ef29604806fcd81c2296a5b05f66278da70ea03` passed Catalog Audit and Dependency Probe but TypeScript identified the same required `updatedAt` field on the second, cross-user `opaqueAccountRecovery` fixture insert.
- Added the missing timestamp to that fixture as well. No runtime behavior or assertions changed; exact-HEAD CI is rerun.


## 2026-12-26 — OPAQUE account-recovery completion integration suite Drizzle cutover

- Migrated `tests/opaque-account-recovery-completion.integration.test.ts` to the shared Drizzle pool for user/credential and recovery fixtures, authorization-state setup, reads, counts, expiry updates, lock observation, and PostgreSQL failure-trigger injection.
- Preserved atomic OPAQUE credential replacement, credential-version advancement, revocation of sessions/devices/channels/enrollment and recovery challenges, login/registration state invalidation, recovery-code revocation, audit metadata, and the guarantee that recovery completion does not create a new session.
- Kept the device-before-session lock-order test as a real independent-connection PostgreSQL contention test; concurrent completion remains a two-submission single-winner test.
- Retained failure injection for both audit insertion and session revocation, verifying the full credential/recovery/authorization-state transaction rolls back and ensuring trigger/function cleanup in finally blocks.
- This is a test-suite-only Drizzle cutover. Exact-HEAD PR quality gate, PostgreSQL 16 Catalog Audit, and Dependency Resolution Probe are required before acceptance.


## 2026-12-26 — Remove legacy ORM arguments from Drizzle test fixtures

- Removed the ignored legacy-client parameter from `createUserWithCredential` and `deleteUserFixtures`; both helpers now expose Drizzle-only signatures.
- Updated all integration-test call sites to pass only the fixture data or user IDs. No test helper accepts a Prisma client for compatibility.
- This is a fixture API cleanup only. Four remaining integration suites still need their direct Prisma setup/query paths migrated before Prisma packages can be removed.


## 2026-12-26 — OPAQUE recovery-completion and HTTP integration fixtures moved off Prisma

- Reworked the recovery-completion integration suite to create, query, mutate, lock, and clean up all fixtures through the shared Drizzle pool. The independent-connection device-before-session lock-order assertion and concurrent single-winner behavior remain covered.
- The recovery-completion suite retains rollback assertions for both audit insertion failure and session-revocation failure, using PostgreSQL trigger/function injection through Drizzle.
- Migrated the OPAQUE login HTTP integration suite's fixture setup and all persistence assertions to Drizzle, including legacy accounts, credentials, sessions, password-reset tokens, recovery-code sets, audit events, and stale-version mutations.
- Removed the Prisma adapter/client from these suites; the HTTP test continues to exercise the isolated Next.js process and browser-facing OPAQUE flow. The OPAQUE HTTP test remains opt-in via its existing environment flag.


## 2026-12-26 — Complete the last Prisma-backed integration test cutovers

- The repository audit identified two additional direct Prisma integration suites that had not actually been migrated despite earlier progress notes: OPAQUE recovery completion and OPAQUE login HTTP.
- Both suites now use the shared Drizzle pool for fixture creation, reads, writes, counts, PostgreSQL clock queries, lock observation, trigger injection, and cleanup.
- Recovery completion preserves device-before-session lock-order verification, single-winner concurrency, credential/version and authorization-state assertions, and rollback checks for audit/session persistence failures.
- OPAQUE login HTTP preserves its opt-in isolated Next.js server test, session-cookie assertions, legacy-account behavior, recovery-code issuance/rotation, reset-token behavior, tamper rejection, and stale-credential rejection.
- With these two suites migrated, the full code scan found no remaining direct Prisma imports or Prisma Client calls in application, library, scripts, or test TypeScript/JavaScript sources. Runtime/configuration/lockfile removal is the next cutover step; the Prisma history archive remains separately classified.


## 2026-12-26 — Remove the Prisma runtime and build-toolchain compatibility layer

- All application/library/script/test source queries and fixtures have been moved to Drizzle; this cutover removes `lib/prisma.ts`, `prisma.config.ts`, and the executable Prisma schema. The original `archive/prisma-migrations` SQL, migration lock file, and SHA-256 manifest remain untouched as read-only historical evidence only.
- Removed Prisma Client, PostgreSQL adapter, and CLI dependencies from `package.json`; removed all Prisma generate hooks from dev/build/typecheck/unit/integration scripts.
- Replaced the transitional shared Drizzle/Prisma pool assertion with a Drizzle-only single-pool/schema-resolution contract and updated the CI step name.
- Updated the pnpm importer and resolved Drizzle peer snapshot so no Prisma runtime package is installed. Drizzle ORM's own optional peer metadata may still name Prisma because the upstream package supports optional integrations; it is not a project dependency or runtime import.
- Exact-HEAD CI, frozen-lockfile installation, all integration tests, Next.js build, catalog audit, and dependency probe remain required before this stage is accepted.


## 2026-12-26 — Avoid installing unused Drizzle optional database drivers

- The first Prisma-free Dependency Resolution Probe identified that pnpm's automatic peer installation pulled Drizzle's optional `mysql2` peer into the candidate graph, introducing an audited path unrelated to this PostgreSQL-only application.
- Disabled automatic peer installation for the workspace; all required peers remain explicit direct dependencies (`pg`, `@types/pg`, React and related framework peers).
- Removed the unused PGlite optional peer resolution from the Drizzle lock snapshot. Drizzle's upstream optional peer declarations remain intact, but optional drivers are no longer installed merely because Drizzle supports them.
- Re-run exact-HEAD frozen install, dependency probe, catalog audit and PR quality gate.


## 2026-12-26 — Make the static database policy audit Drizzle-native

- The first Prisma runtime-removal CI run exposed that `scripts/audit-database-policy.ts` still read `prisma/schema.prisma` to detect ORM relation declarations.
- Replaced that dependency with a recursive audit of the Drizzle TypeScript schema directory. The gate now rejects Drizzle `foreignKey()`, `.references()`, `relations()`, and unsafe delete-action declarations.
- Expanded migration SQL scanning to include both the immutable Prisma SQL archive and the active Drizzle migration chain. Historical SQL is classified separately; the strict gate continues to reject new physical foreign keys and triggers.
- No Prisma schema or CLI is required by database policy checks.


## 2026-12-26 — Move immutable Prisma migration history into the explicit archive

- Moved all 28 original Prisma migration SQL files, `migration_lock.toml`, and the SHA-256 manifest from `prisma/migrations/` to `archive/prisma-migrations/`.
- The 28 SQL blob contents are unchanged. The manifest's path keys were updated to the archive location; all digest values and the original baseline commit remain unchanged.
- Updated the historical integrity checker, manifest exporter, and static database policy audit to read the archive path. None invokes Prisma CLI, Client, schema, or migration ledger.
- Deleted the live Prisma schema earlier; the historical archive intentionally retains only the SQL migration evidence, lock metadata, and integrity manifest.


## 2026-12-26 — Gate the immutable archive integrity in CI

- Added a dedicated main-CI step that runs `scripts/check-legacy-prisma-migrations.mjs` against `archive/prisma-migrations/`.
- CI now verifies the exact 28-file archive directory set and SHA-256 digests on every PR/push quality run, in addition to the Drizzle-only static policy and PostgreSQL catalog checks.


## 2026-12-26 — Begin automatic rollback for ordinary PostgreSQL integration tests

- Added a reusable `withRollbackTransaction` test wrapper. It runs a test body in one outer Drizzle transaction and forces rollback after successful completion; nested service transactions are expected to use savepoints.
- Added a fixture helper that inserts users and credentials into an existing test transaction.
- Migrated the non-concurrency OPAQUE recovery-registration cases to the rollback wrapper. The concurrent single-winner case deliberately remains on independent committed fixtures because it must exercise separate PostgreSQL connections.
- This is the first bounded D4 batch, not completion of the overall test rollback requirement. Cross-connection lock/concurrency tests and separate-process HTTP tests remain explicitly outside the wrapper.


## 2026-12-26 — Extend automatic rollback to login-failure audit tests

- Migrated the ordinary login-failure audit cases to `withRollbackTransaction`; user fixtures, audit rows, and trigger DDL are now contained in one outer transaction.
- Wrapped the login-failure audit insert in a Drizzle transaction/savepoint so a deliberately injected PostgreSQL trigger error can be caught without poisoning the enclosing test transaction.
- Removed explicit fixture deletion from these rollback-managed cases. The OPAQUE recovery-registration tests now also assert that their user fixture is absent after the wrapper returns.
- Cross-connection concurrency and separate-process HTTP tests remain on the independent-fixture path.


## 2026-12-26 — Extend automatic rollback to login/logout session-audit tests

- Migrated all three login/logout audit integration cases to the outer rollback wrapper. User, device, session, channel, recovery, enrollment and audit fixtures are created and asserted inside the same transaction.
- Widened `persistAuthSession` and `revokeAuthSession` to accept an existing Drizzle transaction; their own transaction scopes become nested savepoints, preserving atomicity while allowing the test wrapper to roll back the complete case.
- PostgreSQL trigger DDL for injected login/logout audit failures is now transaction-scoped; explicit fixture and trigger cleanup is no longer required in these cases.


## 2026-12-26 — Extend automatic rollback to password and reset audit tests

- Migrated all four password-change/password-reset audit integration cases to the rollback wrapper. User, credential, session, reset-token and trigger fixtures now live entirely inside the test transaction.
- Widened the password-change and password-reset services to accept an existing Drizzle transaction. Their inner transaction scopes now nest as savepoints; PostgreSQL's default READ COMMITTED isolation is retained without forcing a new top-level isolation setting.
- Injected audit-trigger failures now roll back only the service savepoint, allowing the test to inspect unchanged credentials, reset tokens and sessions before the outer test transaction is rolled back.


## 2026-12-26 — Extend automatic rollback to password and OPAQUE session tests

- Migrated the four password-change/password-reset audit cases and both OPAQUE session persistence cases to the rollback wrapper.
- The OPAQUE session suite preserves credential-version mismatch, expiry, missing-record, encryption-at-rest, identity binding, replay rejection, and audit-failure rollback assertions inside one transaction.
- Password change and password reset now accept an existing Drizzle transaction and use nested savepoints. OPAQUE session persistence likewise accepts an existing transaction.
- The test cases in these suites do not depend on cross-connection lock waits or independent commit visibility, so outer rollback does not weaken their concurrency guarantees. The OPAQUE login-state concurrent-start test remains independent.


## 2026-12-26 — Roll back device-enrollment challenge constraint tests

- Migrated all seven device-enrollment challenge schema/constraint integration cases to the shared outer rollback transaction.
- User, session and challenge fixtures are now transaction-scoped; successful cases leave no rows behind and no fixture cleanup transaction is required.
- Expected PostgreSQL constraint failures run inside nested Drizzle savepoints, so a rejected insert does not poison the enclosing test transaction and later assertions remain meaningful.
- These cases test row shape, uniqueness and check constraints only; no cross-connection lock contention or commit-visibility behavior is hidden by rollback.


## 2026-12-26 Drizzle PostgreSQL 测试事务回滚覆盖

- 将 `tests/auth-session-version.integration.test.ts` 中普通凭据版本/会话生命周期测试改为共享 `withRollbackTransaction`：User、UserCredential、会话写入与断言全部在同一测试事务内完成，测试结束统一回滚，不再逐项清理测试数据。
- 保留同文件中的 `legacy session persistence serializes with credential changes on the User row` 为独立连接测试：它必须验证 User 行锁等待与跨连接提交可见性，不能放进外层回滚事务。
- `auth-persistence`、OPAQUE 单次消费/竞争、设备签发/完成竞争、密码重置预算原子性及 HTTP 独立进程测试继续保留独立事务；后续仅将其中可明确隔离的非竞争用例逐项迁移。
- 本轮代码提交后，以该新 HEAD 的 Push CI、PR 主质量门、Drizzle Dependency Probe、PostgreSQL 16 Catalog Audit 重新验收；PR #72/#73 维持 Open / Draft / Unmerged。


## 2026-12-26：Drizzle PostgreSQL 集成测试事务回滚覆盖与 CI 验收

### 本轮开始时精确 HEAD 验收
- Branch：`feat/drizzle-migration`。
- HEAD：`cc63f19cad90642a78c02be15bee1737ca0cfbe8`（`fix: type legacy session expiry fixture`）。
- Push run `51909800651`：completed / success；Push 质量门按工作流设计 skipped，Detect open PR 成功。
- PR run `51909806347`：主质量门 completed / success；Typecheck、TS safety、Drizzle lifecycle/shared-pool contract、空库 baseline、rollback/retry、seed、历史 Prisma archive integrity、静态 DB policy、无物理 FK/用户 Trigger、Unit + PostgreSQL integration tests、Next.js production build 全部成功。
- PostgreSQL 16 Catalog Audit `51909806334`：success。
- Drizzle Dependency Resolution Probe `51909806373`：success。
- PR #73 与 PR #72 均保持 Open / Draft / Unmerged；未经用户明确授权不改变状态。

### 测试事务边界复核
- `tests/auth-session-version.integration.test.ts`：普通凭据版本/过期 Session 场景使用 `withRollbackTransaction`；User 行锁与 credentialVersion 竞争场景继续使用独立事务和共享连接池，验证真实锁等待及提交可见性，不纳入回滚包装。
- `tests/login-failure-audit.integration.test.ts`：两个审计场景均使用 `withRollbackTransaction`；注入 Trigger 的预期数据库异常通过服务层 savepoint 语义处理，测试结束回滚外层事务。
- `tests/login-logout-audit.integration.test.ts`：成功登录/登出、登录审计失败回滚、登出审计失败回滚均经 `withRollbackTransaction` 执行。
- `tests/opaque-auth-session.integration.test.ts`：OPAQUE Session 凭据版本、过期拒绝和登录成功审计失败回滚场景均经 `withRollbackTransaction` 执行。
- `withRollbackTransaction` 使用外层事务 + sentinel rollback；嵌套服务事务使用 savepoint。不得用于跨连接并发、锁等待、提交可见性或独立 HTTP 进程测试。
- `tests/opaque-account-recovery-completion.integration.test.ts` 仍包含真实设备锁顺序和并发单赢家场景，当前整体采用已提交 fixture / cleanup；后续若拆分普通用例回滚包装，必须保持这两类测试使用独立事务，不得让未提交 fixture 被其他连接访问。
- `tests/opaque-recovery-code-consumption.integration.test.ts` 包含普通消费、重放/负向验证、审计失败回滚及并发单赢家场景；尚未整体改为外层回滚，需按用例拆分，保留并发用例真实独立连接。

### 本轮结果与下一步
- 本轮完成精确 SHA 的 Push / PR / Catalog / Dependency 四类 CI 结果核对；没有把旧 SHA 的绿灯用于替代当前 HEAD 验收。
- 本轮文档记录的是对现有事务边界的核实，不宣称上述未拆分测试已完成回滚迁移。
- 下一批优先拆分 OPAQUE recovery completion 与 recovery-code consumption 中的普通用例 fixture；并发、锁顺序、single-winner 测试继续保持已提交 fixture 和独立事务。每次提交后只按新 SHA 的完整 CI 结果验收，再推进下一批。


### Drizzle 集成测试回滚覆盖：OPAQUE 恢复码消费（本轮新增）

- [x] `tests/opaque-recovery-code-consumption.integration.test.ts` 的普通成功消费、重放拒绝、跨用户/畸形/旧版本拒绝、过期/未完成邮箱验证拒绝、服务端派生 owner/version、审计写入失败回滚场景改为 `withRollbackTransaction` 外层事务。
- [x] 恢复码 fixture 的 User、UserCredential、恢复事务和恢复码集合均在同一个 Drizzle transaction 中建立；恢复码服务调用同一事务，内部事务使用 savepoint。
- [x] 审计失败测试在外层事务中安装临时 PostgreSQL trigger；服务失败由内部 savepoint 回滚，最终外层 rollback 同时清理 fixture 与 trigger/function DDL。
- [x] 同一恢复码并发单赢家测试继续使用已提交 fixture 和共享池独立连接，避免外层未提交事务导致并发测试失真。
- [x] `consumeOpaqueRecoveryCodeForTransaction` 扩展为接受 `Database | DatabaseTransaction`，使 owner/version 查询与后续消费可以留在同一事务。
- [ ] 本提交尚待精确 HEAD 的 Push CI、PR 主质量门、Dependency Probe 和 PostgreSQL Catalog Audit 验收。


### Drizzle 集成测试回滚覆盖：OPAQUE 账户恢复完成

- 普通成功完成与过期/不支持 key 场景继续使用 withRollbackTransaction；User、credential、recovery、challenge 和授权状态 fixture 与断言全部处于同一事务。
- AuthAuditEvent / AuthSession 故障注入用例改为外层回滚事务；临时 PostgreSQL trigger/function 在该事务中创建，服务内部 savepoint 回滚后仍可断言所有业务写入均未发生，外层 rollback 同时清理 fixture 和 DDL。
- fixture 构造失败时，仅对独立 fixture 执行外部清理；事务 fixture 不再错误地通过共享连接池清理未提交数据。
- 保留设备锁顺序与并发单赢家用例为独立已提交 fixture，继续验证真实跨连接锁等待和 single-winner 行为。
- 本批变更待精确 HEAD 的 Push CI、PR 主质量门、Drizzle Dependency Probe 和 PostgreSQL 16 Catalog Audit 验收。


### Drizzle 集成测试回滚覆盖：OPAQUE 恢复码存储

- 普通初始签发、重复 INITIAL 拒绝、ROTATE 原子替换、旧 credentialVersion 与新鲜证明失败场景统一使用 withRollbackTransaction。
- User / UserCredential fixture 通过 createUserWithCredentialInTransaction 写入外层事务；恢复码服务、授权回调、审计和数据断言均复用同一事务，服务内部事务通过 savepoint 执行。
- 审计失败注入 trigger/function 在外层事务中创建；服务内部 savepoint 回滚后验证恢复码和审计均未写入，外层 rollback 同时清理 DDL 与 fixture。
- 保留 concurrent rotations 单赢家测试使用已提交 fixture 和共享池独立连接，继续覆盖真实跨连接锁竞争；没有将并发测试包装为回滚事务。
- 本批代码提交后待精确 HEAD 的 Push CI、PR 主质量门、Drizzle Dependency Probe 与 PostgreSQL 16 Catalog Audit 验收。


### Drizzle 集成测试回滚覆盖：OPAQUE 传统注册挑战

- [x] `startOpaqueRegistrationChallenge` 与 `finishOpaqueRegistrationChallenge` 接受 `Database | DatabaseTransaction`；传入已有事务时，服务内部事务成为 savepoint。
- [x] owner-bound / single-use 主流程、密码哈希快照失效、credentialVersion 不匹配、过期挑战拒绝等普通场景改用 `withRollbackTransaction`；用户、凭据、挑战、更新和断言均在同一事务。
- [x] 并发 start 替换旧挑战、并发 finish single-winner 两个场景继续使用已提交 fixture 与独立连接，不以外层回滚掩盖真实锁竞争。
- [ ] 本批提交后的精确 HEAD 尚待 Push / PR 主质量门 / Dependency Probe / PostgreSQL 16 Catalog Audit 验收。


## 2026-12-26 — Extend automatic rollback to OPAQUE recovery email tests

- Migrated the four ordinary recovery-email integration cases (digest-only token persistence, single-use confirmation, previous-request revocation, and expiry/stale credential rejection) to the shared outer rollback transaction.
- Widened recovery-email start and confirmation services to accept an existing Drizzle transaction; nested service transactions now use savepoints, keeping all fixture and assertion queries on the same connection.
- Kept both concurrent confirmation single-winner and concurrent recovery-start serialization tests on committed fixtures and independent pool connections. Their cross-connection locking/atomicity assertions remain real concurrency tests.
- This batch changes test transaction boundaries only; exact-HEAD PR CI, PostgreSQL Catalog Audit, and Dependency Resolution Probe are required before acceptance.


## 2026-12-26 — OPAQUE recovery-email rollback batch accepted

- Exact HEAD `892ebdece51894d51de50be89a41b26f00a5ff10` passed the Push CI quality workflow and the PR #73 main quality gate.
- Typecheck, unit and PostgreSQL integration tests, Next.js production build, Drizzle empty-database baseline and migration lifecycle checks all completed successfully.
- PostgreSQL 16 Catalog Audit and Drizzle Dependency Resolution Probe both completed successfully on the same SHA.
- The four ordinary recovery-email tests now run inside `withRollbackTransaction`; the two cross-connection concurrency tests remain on committed fixtures.
- Next bounded rollback candidate: the five ordinary cases in `tests/device-enrollment-issuance.integration.test.ts`. The two concurrent issuance/logout cases must remain independent-connection tests. Before changing the service boundary, confirm nested-transaction support and retain the existing User → UserCredential → Session → Challenge lock order.
- PR #72 and PR #73 remain Open / Draft / Unmerged.

## 2026-12-26 — Device-enrollment issuance rollback coverage

- `issueDeviceEnrollmentChallenge` now accepts either the shared Drizzle database or an existing `DatabaseTransaction`; its existing internal transaction becomes a savepoint when called from a rollback fixture.
- The five ordinary issuance scenarios (nonce digest persistence, replacement/revocation, stale credential version, expired/revoked session, and already-bound session) now create fixtures and run assertions inside `withRollbackTransaction`.
- Both concurrent issuance scenarios remain on committed fixtures and independent pool connections, preserving the actual row-lock and logout/issuance race assertions.
- Exact HEAD `471d6372ff52f0af0e24fc13c8bdadd9f09f7b7e` is awaiting its own Push/PR CI, PostgreSQL Catalog Audit, and Dependency Resolution Probe; no acceptance is claimed until those checks complete.


## 2026-12-26 — Roll back stale-generation SMTP breaker integration case

- The sequential stale-generation scenario in `tests/password-reset-email-control.integration.test.ts` now runs inside the shared outer rollback transaction; its singleton control-row reset, reservation/outcome transitions, and assertions all use the same transaction.
- The reservation service and outcome recorder accept an existing Drizzle transaction, so nested service transactions become savepoints and the test leaves the global control row unchanged.
- The 40-request budget contention test and the half-open probe single-winner test remain on independent committed connections; the unavailable-database fail-closed test remains a unit-style isolated fake.
- This batch intentionally does not wrap tests that assert actual concurrent PostgreSQL serialization.


## 2026-12-26 — OPAQUE login-state ordinary scenarios use rollback transactions

- `persistOpaqueLoginState` now accepts either the shared Drizzle database or an existing transaction, reusing the caller transaction through a nested savepoint.
- The ordinary OPAQUE login-state encryption, identity binding, expiry, pending-state replacement, tamper/tag rejection, stale-credential, and malformed-envelope scenarios now run in outer rollback transactions; fixture users/credentials remain committed test fixtures and are explicitly cleaned after the test.
- Real concurrency semantics remain on independent connections: concurrent start replacement, expiry sampled after a held User row lock, and competing single-use consume requests are intentionally outside rollback wrappers.
- This keeps the lock-wait and single-winner assertions meaningful while avoiding persistent login-state rows from ordinary scenarios.


## 2026-12-26 — Roll back ordinary device-enrollment completion integration cases

- `completeDeviceEnrollment` now accepts either the shared Drizzle database or an existing `DatabaseTransaction`; its atomic completion scope nests as a savepoint when called by the test wrapper.
- Six ordinary proof-validation, replay, stale-version/session/expiry, audit-failure rollback, and cross-owner/session-transplant cases now create their User/Session fixtures, execute the service, and assert results inside `withRollbackTransaction`.
- The injected audit trigger/function is created inside the outer transaction, allowing the test to inspect the service savepoint rollback; the outer rollback removes both DDL and fixtures.
- The concurrent same-challenge completion test deliberately remains on committed fixtures and independent pool connections, preserving its true single-winner guarantee.
- Exact HEAD CI acceptance is pending; no local test/typecheck/build execution is claimed.


- Follow-up CI correction: the expiry assertion is a separate ordinary scenario inside the stale/revoked/expired test and now also uses its own rollback fixture; the initial batch left that block on a removed legacy fixture helper. The initial exact-SHA typecheck exposed it before test execution.


## 2026-12-26 — Roll back owner-scoped password-reset token cleanup test

- The ordinary owner-scope / missing-owner / repeated-cleanup integration scenario now creates its User and token inside `withRollbackTransaction`, performs service calls and assertions on that same transaction, and verifies the User fixture is absent after rollback.
- `discardPasswordResetToken` accepts either the shared Drizzle database or an existing `DatabaseTransaction`; nested service transactions use a savepoint and preserve the User-row lock plus owner-scoped deletion predicate.
- No concurrency assertions were moved into a single transaction; the separate password-reset reservation and consumption race tests remain independent-connection tests.
- This commit is code-complete and awaiting exact-HEAD CI; no local test/typecheck/build execution is claimed.


## 2026-12-26 — Roll back ordinary session-revocation integration cases

- The single-session logout isolation scenario and user-wide session / enrollment-challenge revocation scenario now share an outer rollback fixture. Their fixture records, service operations, and assertions use the same Drizzle transaction; a post-rollback assertion verifies the User row is absent.
- `revokeAuthSession` already accepts the database or a transaction, so its nested work remains a savepoint. `revokeUserAuthSessions` continues to receive the existing transaction directly, preserving its user-row serialization lock and revocation ordering.
- Recovery lock-wait/expiry tests, cross-owner integrity cases, and true concurrent session-creation/revocation tests remain on independent connections.
- Exact-HEAD CI is required before another batch; no local test/typecheck/build execution is claimed.


## 2026-12-26 — Correct transaction binding in session-revocation rollback tests

- Follow-up source review caught two missed fixture-wrapper substitutions in the ordinary session-revocation cases before CI acceptance. Both tests now explicitly enter `withRollbackDrizzleFixture((tx, ids) => ...)`; all inserts, service calls, and reads use that transaction.
- The user-wide revocation call retains its direct transaction argument; the single-session logout repeat check also uses the transaction. The prior commit is superseded for acceptance by this correction.


## 2026-12-26 — Roll back ordinary device-revocation integration scenario

- The device-revocation case covering incomplete legacy owner metadata now runs inside the shared outer rollback fixture. The ownerless session, device/session/channel/recovery/enrollment records, service calls, audit assertions, idempotent second attempt, and recovery-denial check all use the same transaction.
- `revokeAuthDevice` and `completeRecoveryWithChallenge` accept an existing Drizzle transaction as well as the shared database; nested service transactions become savepoints while preserving the existing device/session/challenge lock order and atomic state transitions.
- The cross-owner dangling-reference case, device-revocation versus in-flight recovery lock race, and audit-failure rollback case remain independent committed fixtures or dedicated failure-injection transactions; no real concurrency assertion is hidden inside a single outer transaction.
- This batch is awaiting exact-HEAD Push CI, PR main quality gates, PostgreSQL 16 Catalog Audit, and Drizzle Dependency Probe. No local test/typecheck/build execution is claimed.


## 2026-12-26 — Extend rollback fixtures across ordinary recovery and session-revocation cases

- The simulated recovery-completion persistence failure, stale credential-version rejection, and mismatched application session/device guard now run with all fixtures, service operations, and state assertions inside the shared rollback transaction.
- The password-change session-revocation state-transition case also uses the outer transaction; both the initial revocation and idempotent repeat check operate on the same transaction, and session/channel/recovery/enrollment assertions no longer leave committed fixture rows.
- Recovery completion continues to use its nested savepoint, so the injected callback failure is still verified to leave the challenge pending within the test transaction. Lock-wait expiry, recovery single-winner, device-revocation/recovery lock race, and concurrent session creation tests remain independent-connection cases.
- Exact-HEAD Push CI, PR main quality gate, PostgreSQL 16 Catalog Audit, and Drizzle Dependency Probe are required before acceptance; no local test/typecheck/build execution is claimed.

Drizzle integration-test rollback coverage (2026-12-26): the ordinary password-reset revocation-failure and OPAQUE-credential reset-consumption scenarios in `tests/auth-persistence.integration.test.ts` now run inside the shared outer rollback fixture. Service calls and assertions use the fixture transaction; the concurrent single-use password-reset consumption scenario remains on independent committed connections so its race semantics are still exercised. No production service behavior or schema was changed in this batch.

Drizzle integration-test rollback coverage (2026-12-26): password-reset reservation scenarios for OPAQUE-account rejection, digest/timing-policy validation, and atomic token replacement now use the shared outer rollback fixture. `reservePasswordResetToken` and `discardPasswordResetToken` accept an existing Drizzle transaction as well as the shared database, preserving nested savepoint behavior and the existing User-row serialization point. True concurrent reservation tests remain on independent connections.

Drizzle integration-test rollback coverage (2026-12-26): device-revocation audit-failure injection now creates its PostgreSQL trigger/function inside the outer rollback fixture, invokes `revokeAuthDevice(tx, ...)`, and verifies all authorization state remains unchanged after the nested service transaction rolls back. Transactional DDL removes the test trigger/function automatically with the outer rollback, avoiding persistent test objects and explicit cleanup races.

CI correction (2026-12-26): the first transactional device-revocation audit-failure rewrite omitted the `CREATE TRIGGER` statement while moving trigger cleanup into the outer rollback fixture. The trigger is now created inside that transaction before invoking the service; the outer rollback still removes both trigger and function. The failed CI run was caused by the missing trigger, not by a production-code regression.

Drizzle integration-test rollback coverage (2026-12-26): the cross-owner dangling-reference device-revocation scenario now creates both user fixtures inside the outer rollback transaction and uses its transaction for recovery and revocation assertions. The intentionally rejected owner-mismatch insert runs in a nested savepoint so PostgreSQL's statement error does not abort the outer test transaction. This preserves the database CHECK assertion and cross-owner revocation behavior without committed fixture cleanup.

CI/source correction (2026-12-26): the cross-owner rollback fixture's two security-service invocations are explicitly bound to its transaction (`completeRecoveryWithChallenge(tx, ...)` and `revokeAuthDevice(tx, ...)`) so both observe the uncommitted second-user fixture and remain within the rollback boundary.

Drizzle integration-test rollback coverage (2026-12-26): the active-key-version uniqueness test now runs in an outer rollback transaction. Each expected partial-unique-index violation uses a nested savepoint, allowing the test to continue across all key purposes without aborting the outer transaction. Temporary ACTIVE anchors and the RETIRING row are automatically discarded by rollback; explicit fixture cleanup is no longer needed.

CI/source correction (2026-12-26): retained the key-purpose test's local unique suffix and purpose/algorithm matrix outside the rollback callback after moving its fixture setup into the transaction.

Drizzle integration-test rollback coverage (2026-12-26): the ordinary account-write rate-limit scenario now runs with its User fixture, rate-limit UPSERT, protected update, and assertions inside the shared outer rollback transaction. The rate-limit functions accept an existing Drizzle transaction. Periodic stale-bucket cleanup remains restricted to the shared application pool, so an injected transaction is never used by detached background cleanup; concurrent bucket-increment and expiry-window tests remain on independent connections.

CI/source correction (2026-12-26): the first account-write rate-limit rollback commit updated the test's operations to use `tx` but left the legacy `withDrizzleFixture` callback wrapper, which does not define that variable. The wrapper now uses `withRollbackDrizzleFixture(async (tx, ids) => ...)`; the source was re-read to verify the transaction binding before CI acceptance.

## 2026-12-26 — Drizzle cutover / Prisma residue audit

- Exact branch HEAD `df1d4ee0b3cb0e27583fc5fcada31a2cde980920` has no active `schema.prisma`, top-level `prisma/` directory, `lib/prisma/` directory, `@prisma/client` dependency, `prisma` devDependency, or Prisma-backed `db:init` / `db:deploy` scripts.
- `package.json` database lifecycle commands now use Drizzle Kit and the Drizzle-backed seed/reset scripts; runtime schema entrypoint is `lib/db/schema/index.ts`, and the active migration journal is under `drizzle/migrations/`.
- Remaining `archive/prisma-migrations/` content is intentionally retained as historical SQL migration evidence only. The two `scripts/*legacy-prisma-migrations*` utilities verify/export archival checksums; they are not runtime migration or database-initialization paths.
- `pnpm-lock.yaml` contains Prisma names only in Drizzle ORM's optional peer-dependency metadata; no Prisma package is a project dependency or resolved package entry.
- Exact HEAD CI acceptance: Typecheck, PostgreSQL integration tests, Next.js build/container checks, fresh PostgreSQL 16 Drizzle baseline/catalog audit, and Drizzle dependency-resolution probe all succeeded. Push workflow PR detection succeeded; shared quality/OCI jobs were skipped by PR policy.
- PR #73 remains Open / Draft / Unmerged; PR #72 remains Open / Draft / Unmerged. No merge or status transition was performed.

## 2026-12-26 — Calendar data integration-test rollback coverage

- Ordinary custom-festival visibility/ownership/scope and calendar-settings bootstrap/missing-user scenarios now use an outer rollback transaction; their domain-service calls accept the existing transaction and preserve nested savepoint behavior.
- Ordinary ChinaFestival CN-scope mutation, create/activate/delete, JSON schema-version validation, and annual/statutory version scope/admin-role scenarios now create fixtures, invoke services, and assert state in the same rollback transaction.
- `lib/calendar-drizzle.ts` accepts an optional `Database | DatabaseTransaction` for the calendar domain operations and read helpers; production callers retain the shared application database default. Calendar version services continue to receive the database/transaction explicitly.
- Four true concurrency tests (annual schedule/statutory import and activation serialization) remain on committed fixtures and independent connections. No concurrency/lock assertion was converted to a single outer transaction.
- Exact-HEAD CI is required before acceptance; no local typecheck, PostgreSQL test, or build execution is claimed.

CI/source correction (2026-12-26): post-commit source review found that the final calendar version-role test had been appended rather than replaced, leaving its previous committed-fixture variant duplicated. The duplicate legacy test block is removed; exactly one rollback-backed version-role test remains. The correction is recorded before accepting CI for this batch.


## 2026-12-26 — Stage 4 object-scope and Calendar API authorization audit (first pass)

- Re-read the current Drizzle logical-reference inventory and Monorepo/API inventory before continuing the main-line Stage 4 work.
- Reviewed the Calendar route handlers and their backing Drizzle services:
  - `GET /api/festivals`: ordinary users receive only their own PERSONAL rows plus PUBLIC rows; administrators receive PUBLIC rows only. Response DTOs are schema-validated.
  - `POST /api/festivals`: caller identity comes from the authenticated session; the request cannot choose `userId` or `scope`. The service locks the User row and derives PERSONAL/PUBLIC from the persisted role.
  - `PATCH/DELETE /api/festivals/[id]`: the service locks User and target festival, then checks persisted role, owner and scope; callers cannot mutate scope or owner fields.
  - `PATCH /api/settings`: the target user is the authenticated Subject; the settings service locks that User and upserts by the unique userId key.
  - ChinaFestival writes: routes validate ADMIN and the domain service independently locks/rechecks the persisted ADMIN role; mutations are constrained to country CN. Read listing is country-scoped and paginated.
  - Statutory-rule and annual-schedule imports: strict document schemas pin country to CN; import/activate/delete services lock/recheck ADMIN and serialize timeline mutations with PostgreSQL transaction advisory locks.
- Also sampled account routes:
  - Profile and avatar mutations use only the authenticated user's ID; profile accepts only nickname, and avatar handling enforces bounded request/file sizes, image signatures, private/no-store reads and rate limits.
  - Device listing filters by the authenticated user ID and returns a field allowlist rather than device public-key material.
  - Legacy password change delegates credential mutation to the transaction service, which rechecks the expected password snapshot and revokes prior authorization state.
- No cross-user object-scope bypass was found in these reviewed routes. This is a bounded source review, not a full Stage 4 authorization sign-off. There is not yet a shared PDP/PEP decision layer; route-level session checks and domain-service enforcement remain the current architecture.
- Read-only admin routes authorize from the current session snapshot; their queries are scoped, and writes recheck role under the User row lock. The broader revocation/decision consistency model remains a Stage 8 implementation concern.
- Direct profile/avatar updates are self-scoped User-row writes rather than logical-reference writes; they remain candidates for later account-domain service consolidation but are not evidence of a bypass of the reviewed Calendar ownership rules.
- Remaining Stage 4 work: complete the 27-Route-Handler object/field authorization map, audit Server Components and Server Actions, enumerate raw SQL/bulk/script/background write paths, and add any missing negative/concurrency tests. No phase is marked complete from this first pass.
- Exact code baseline `df1d4ee0b3cb0e27583fc5fcada31a2cde980920` passed PR quality run `51929584209`, PostgreSQL Catalog Audit `51929584140`, Dependency Probe `51929584153`, and Push CI `51929579544`. The ledger-only follow-up `4e1d546246c0b0d1f2effffb4d5d524673a9308b` also passed PR quality run `51930021825`, Catalog Audit `51930021787`, Dependency Probe `51930021777`, and Push CI `51930017432`. PR Agent Review was skipped and is not a quality gate.

## 2026-12-26 — Drizzle migration plan status reconciled

- Updated `docs/DRIZZLE-MIGRATION-PLAN.md` to distinguish the completed ORM code cutover / Prisma runtime removal from the still-open D4 per-test exception inventory, Stage 4 logical-reference and authorization audit, and CI wall-clock optimization.
- The plan now records exact current HEAD `db9e5d55b1c1c9888b8eeeb60b2778370a5454ef` and its successful PR quality, PostgreSQL 16 Catalog Audit, Dependency Probe and Push CI results.
- Production database Migration and deployment remain explicitly deferred to Stage 10; no PR was merged or changed from Draft.

## 2026-12-26 — D4 non-rollback integration-test exceptions classified (first pass)

- Recorded the current intentional exceptions in `docs/DRIZZLE-MIGRATION-PLAN.md`: OPAQUE login completion's true single-winner/file-key-provider test, real HTTP child-process login route test, pure OPAQUE protocol tests, explicit Drizzle runtime rollback probe, and selected cross-connection lock/concurrency cases.
- Reconfirmed that `auth-session-version` ordinary version checks, OPAQUE account recovery ordinary paths, and 11 ordinary Calendar data scope/role/settings/CRUD scenarios use rollback transactions; their concurrency/lock-order cases remain independent.
- This is a first-pass classification only. D4 remains open until every non-rollback case has a documented cleanup/connection-release reason and all ordinary cases have been individually checked.

## 2026-12-26 — Seed / script / raw SQL integrity audit (first pass)

- Audited tracked scripts for Prisma runtime use and database writes. Admin, ChinaFestival, system singleton, test-account seeds and key-metadata registration use Drizzle transactions/upserts; key-metadata registration uses SERIALIZABLE isolation and locks existing key rows.
- Removed a broad `seed-admin.ts` update that changed every custom festival owned by the seeded administrator to PUBLIC. This was an unnecessary direct scope rewrite outside the Calendar domain service: `createCustomFestival` already derives PUBLIC/PERSONAL from the persisted role at creation. Re-running an administrator seed must not promote historical PERSONAL records implicitly.
- `seed-opaque-test-account.ts` remains restricted to the exact local `calendar_auth_test` target, requires the test database environment and local key file, rejects existing accounts, and creates User + UserCredential atomically.
- `reset-drizzle-database.ts` is the only intentional destructive schema reset path; it revalidates the explicit target and connected database identity, rejects production, and executes the schema reset in a transaction. Seed entrypoints also call database-target guards.
- Raw `pg` SQL in baseline/forward-migration/catalog verification scripts is confined to isolated migration/catalog tests; historical Prisma checksum scripts only read archive manifests and never initialize a database.
- This is a first-pass scripts/seed audit. Remaining work is to enumerate application raw SQL, Server Components/Actions and all background/bulk write paths before Stage 4 can close.


## 2026-12-26 — Drizzle D4 收尾、validators 与 CI 验收

- 分支：`feat/drizzle-migration`；PR #73 base：`feat/opaque-rfc9807-prototype`。
- 当前验收代码 HEAD：`84f315f7d6c9391b0e406facc9ea1fe0430f32aa`。
- 新增表级 drizzle-zod validators：24 张表各导出 select / insert / update schema，共 72 个；insert/update 对服务端管理字段采用 omit 边界。新增 `tests/drizzle-zod-schema.test.ts`，并纳入 `pn test:unit`。
- D4 核对覆盖仓库全部 22 个 PostgreSQL integration test 文件。普通单事务路径使用 `withRollbackTransaction` 或其 fixture wrapper；真实并发、行锁、single-winner、独立 HTTP 子进程、文件密钥 Provider、纯协议测试保留独立连接/进程或不使用数据库。确认 `withUser`、`withOpaqueUser`、`withLegacyCredential` 内部均包装 rollback；独立 fixture 与 HTTP child process 均有 finally 清理；Password Reset Email 全局控制状态在 finally 重置。
- CI：PR 主质量门 `51932084286` success（Typecheck、Unit + PostgreSQL integration、Next.js production build）；Dependency Probe `51932084113` success；PostgreSQL 16 Catalog Audit `51932084152` success；Push CI `51932080652` success。PR Agent Review `51932084131` skipped，非质量门。
- GitHub Actions job steps 全部完成且成功，包括空库 Drizzle baseline、增量迁移失败回滚/重试、seed 幂等、历史 Prisma archive checksum、静态 DB policy、无物理 FK/trigger、单元与 PostgreSQL 集成测试及 production build。
- 未执行本地 pnpm 命令；本轮验收完全依据 GitHub Actions 对上述精确 HEAD 的结果。
- PR #73 仍 Open / Draft / Unmerged，尚未执行 merge；PR #72 保持 Open / Draft / Unmerged。用户已明确授权：Drizzle 子任务完成后优先合并 PR #73，再回到 `feat/opaque-rfc9807-prototype` 继续主线。
- 主线 Stage 4 object-scope / field-level authorization audit 仍未完成；Drizzle D4 完成不代表 Stage 4 完成。生产 Migration / 部署仍留到 Stage 10。


## 2026-12-26 — Drizzle 子任务合并并恢复主线

- PR #73 已按用户授权合并至 feat/opaque-rfc9807-prototype；精确合并提交：e4d2f91ae78c57d5807218fa9dac2c6210503b26。
- 合并前 PR #73 HEAD：ef8fc3ecb34815b6aabf5c643efc21fd0a7e3a52；该 HEAD 的 PR 主质量门 51932571849、Dependency Probe 51932571838、PostgreSQL 16 Catalog Audit 51932571919 均 success；Push CI 51932567901 success（PR 分支策略跳过共享质量门和 OCI 发布）。
- PR #73 状态已核实为 Closed / Merged；主线分支 feat/opaque-rfc9807-prototype 指向合并提交 e4d2f91ae78c57d5807218fa9dac2c6210503b26。
- PR #72 状态核实为 Open / Draft / Unmerged；未改变其状态。PR #73 合并前先转为 Ready for review（GitHub 不允许合并 Draft PR），合并后正常关闭。
- Drizzle 子任务 D0–D5 和 D4 rollback inventory 已完成。Stage 4 逻辑引用/字段级授权审计继续作为主线工作，不因 ORM 替换而关闭。

## 2026-12-26 — Stage 4 API / Server Component 审计（第二轮）

- 从合并后主线树重新枚举到 31 个 Route Handler 文件（此前计划中的 27 是旧盘点数量，已由当前树更新），覆盖 account、admin、auth/OPAQUE、festivals 和 settings。
- 首轮按路径/方法、session identity、role check、输入 schema、目标 ID 来源、service call 与 DB access 检查全部 31 个 Route Handler 的入口和关键调用；先前 Calendar/API first-pass 结论继续有效。
- Admin 写路径：Annual Schedule / Statutory Rule 的 import/activate/delete 服务在事务内锁定 User 并重新验证 ADMIN；ChinaFestival 写服务同样在事务内锁定并复核 ADMIN，且所有读写均约束 CN。Route 层 session role 检查只是早期拒绝，领域服务仍执行权威检查。
- Custom Festival：创建时由服务端 session identity 决定 userId，服务在事务内锁定 User 并从持久化 role 推导 PERSONAL/PUBLIC；PATCH/DELETE 锁定 User 与目标行并检查 owner/scope。请求 DTO 不接收 userId/scope。
- Calendar Settings：目标 userId 来源于 session，upsert 服务锁 User 后按唯一 userId 更新。
- Account routes：profile/avatar/password/device/recovery-code routes 均从 session 取主体；device list/revoke 带 userId 条件；profile 只接受 nickname；avatar 使用有界表单解析和 MIME/signature 检查；password change 进入带 password snapshot / credential-version 竞争保护的事务服务。
- Auth / OPAQUE routes：登录、注册、密码重置、设备登记和恢复流程使用严格 Zod 输入契约、请求体大小限制、速率限制和事务型服务；未知账号的登录/恢复响应使用统一外部响应。OPAQUE 原型 endpoints 仍默认关闭。
- Server Components：检查 account、admin ChinaFestival/admin festivals/admin holidays、calendar year/festival management、root/layout 等页面；admin 页面做服务端角色门禁，数据查询限定 CN 或 PUBLIC；用户节日页仅 USER 可访问；Calendar 页面要求登录并按 CN/active 过滤 ChinaFestival。
- 当前 app tree 中未发现独立 Server Action 模块；仍需对全树 TS/TSX 做字面 use server 指令检索，并覆盖非页面组件。
- 本轮尚未完成所有 service / raw SQL / bulk / scripts / background job 的字段级和逻辑引用审计；没有发现已审查路径中的跨用户对象级绕过，但这是有限范围审查，不是 Stage 4 sign-off。
- 继续检查 app 内组件与 server-only helpers、全部业务 SQL 写入点、脚本与后台任务；把发现的问题转成最小补丁和负向测试，不在证据不足时关闭 Stage 4。


## 2026-12-26 — Stage 4 service / raw SQL / seed write-path audit (second pass)

- Reviewed core Drizzle business services for logical-reference enforcement and transaction boundaries: calendar-drizzle, calendar-version-drizzle, auth-persistence, device-enrollment, opaque-account-recovery-completion, opaque-login-state, opaque-recovery-code-consumption/store, opaque-recovery-registration, opaque-registration, password-change, password-reset-consumption, password-reset and password-reset-email-control.
- Calendar services: all user-bound writes lock the User row; Custom Festival patch/delete also lock the target row and enforce owner/scope; ChinaFestival writes recheck ADMIN under User lock and constrain country=CN. Calendar version services recheck ADMIN under User lock, acquire transaction-scoped advisory locks for timeline keys, and scope version updates/deletes to CN.
- Auth/security services: raw SQL uses Drizzle sql tagged templates with bound parameters. Recovery completion locks User, credential and dependent authorization rows in documented deterministic order, scopes every mutation by userId/status/ownership and writes the audit event in the same transaction. Device enrollment locks User and credential before consuming challenge and binding device/session. Password change/reset serialize on User/credential and revoke dependent state in the same transaction.
- Login/recovery challenge, recovery-code consumption, password reset reservation and email control use conditional UPDATE / row locks / database clock / transaction boundaries for single-use and concurrency invariants; no unscoped cross-user mutation was identified in these reviewed service functions.
- Seed/script second pass: seed-admin validates the explicit seed database target and upserts only the configured administrator account plus its settings; it no longer broadly changes custom-festival scopes. ChinaFestival seed writes only CN rows and uses unique conflict keys. OPAQUE test-account seed requires DATABASE_URL to exactly match AUTH_PERSISTENCE_TEST_DATABASE_URL, test environment, local DB and explicit key file. Auth-key metadata registration validates target and serializes key registry writes. Drizzle reset validates the target and refuses production; baseline/forward migration probes require the explicit disposable test DB.
- Raw SQL in security/domain services is operational SQL for row locks, clock reads, conditional state transitions and audit writes; no string-concatenated user-controlled SQL was found in the inspected files. Catalog/baseline verifier SQL remains isolated to test/migration verification scripts.
- Scope limitation: this pass is source inspection, not a formal taint analysis. Remaining work includes complete literal search for all use-server directives and all DB write primitives, background/maintenance task enumeration, field-level response allowlist review for every API, and targeted negative tests for any uncovered owner/scope edges. Stage 4 remains open.


## 2026-12-26 — Stage 4 字段级响应与 Session 主体复核

- Custom Festival DTO 只输出 id/name/date/scope/canManage/timestamps，不输出数据库 userId；输入 schema strict 且不允许 client 指定 userId/scope。Calendar bootstrap 根据当前主体与持久化 festival owner/scope 计算 canManage。
- Account device list 使用显式 select allowlist，按当前 session userId 过滤；不返回设备公钥、凭据或挑战密文。Avatar GET 只查当前主体并设置 private/no-store 与 nosniff；上传 MIME 由文件签名识别并限制 2 MiB。
- Profile response 仅返回 id/email/nickname/role；profile patch 只允许 nickname。Password change body strict，密码验证后交由事务服务处理 snapshot/version 并发保护。
- Admin holiday history mapper 返回 sourceYaml 等管理审计材料，但页面在服务端先检查 ADMIN；规则/年度安排查询仅 CN。此为管理端受限数据，不进入普通用户 Calendar DTO。
- Session 主体查询每次通过 tokenHash 联结当前 User 与 UserCredential，role 从当前 User 行读取而非长期缓存于客户端；credentialVersion 不匹配/Session revoked 或 expired 时拒绝并撤销。Session 签发在事务中锁 User、复核 credentialVersion，并原子写 Session + LOGIN_SUCCESS audit。
- 以上检查未发现已审查 DTO 的跨用户字段泄露或对象 IDOR；但 admin read route 依赖当前 session snapshot/当前 User join 的时效性模型仍应在 Stage 8 PDP/PEP 统一决策时做全局复核。

## 2026-12-26 — Stage 4 app / lib / background-task source inventory (third pass)

- Enumerated all 54 tracked TypeScript/TSX files under `app/` and `components/`: 31 Route Handler files, 13 pages/layouts, and 10 client components. No `use server` directive or independent Server Action module was found in this tree. Client components call API routes; they do not import the database client or issue Drizzle queries directly.
- Enumerated all 64 tracked TypeScript/TSX files under `lib/` for server-action directives and database/SQL primitives. No `use server` directive or timer/worker scheduler was found. Domain DB writes are concentrated in the reviewed Calendar, Calendar Version, Auth Persistence, Device Enrollment, OPAQUE Recovery/Registration, Session, Password Change/Reset, rate-limit, email-control and key-rotation services.
- Remaining direct read queries are deliberate: `getHolidayDataForYear` selects CN rule/schedule rows only; Calendar page selects active CN festivals only; Admin Holidays selects CN statutory/annual history only after the ADMIN page gate. These are public-country data or admin-only history, not user-owned records.
- Account profile/avatar direct writes are self-scoped by `getCurrentUser()` and update only the authenticated user's own row. Account device reads are explicitly scoped to the session user; device mutation delegates to the transaction service. The session resolver selects an explicit AuthUser allowlist (id/email/nickname/avatar-presence/role), not password hash, avatar bytes, credential record or secret fields.
- One Next.js post-response task exists: `app/api/auth/opaque/recovery/start/route.ts` uses `after()` for enumeration-safe account lookup and SMTP recovery mail. It has rate limits, DB-backed email budget/circuit-breaker reservations, catches delivery/state-update failures, and does not expose account existence in the response. No separate queue/worker/cron entrypoint was found in the tracked app/lib/scripts tree; durable retry/outbox semantics remain a future reliability consideration, not an authorization bypass.
- `sql.raw` in runtime library code is limited to constant PostgreSQL clock expressions; other raw SQL uses tagged templates with bound interpolation for identifiers/values and row locks. No user-controlled string concatenation into SQL was found in the inspected lib services. Raw `pg` writes remain confined to the guarded destructive Drizzle reset and migration/catalog verification scripts.
- Stage 4 remains open: this pass is source inventory, not a formal taint analysis or PDP/PEP decision proof. Remaining work is to complete field-level response allowlists for all route outputs, test negative owner/scope cases for each exposed ID, and perform a final cross-check against the logical-reference inventory before sign-off.


## 2026-12-26 — Drizzle cutover 后清理与 CI 精简

- 对照 Drizzle 迁移验收工作流和主 CI，识别出一次性依赖解析探针、重复的独立 Catalog Audit、空库/前向迁移探针、静态 ORM 迁移契约、历史 Prisma SQL 哈希清单生成/校验工具，以及单独的 Drizzle 连接/回滚探针测试。这些均不承载产品运行时业务。
- 移除独立 `drizzle-dependency-probe` 与 `drizzle-catalog-audit` 工作流；主 CI 不再生成临时 schema、候选 lockfile 或 forward migration fixture，也不再运行重复的迁移专用契约和历史 Prisma 哈希校验。
- 主 CI 保留实际必需的数据库初始化，改为通过受保护的 `pnpm db:deploy` 应用已提交 Drizzle migration；随后保留系统数据幂等初始化、数据库策略检查、无物理外键检查、全部业务单元/集成测试和 Next.js build。
- 删除只为上述探针服务的脚本及 `drizzle-runtime.integration.test.ts`；保留唯一正式 Drizzle baseline SQL、schema/snapshot/journal、`drizzle-zod` 业务 schema 测试、数据库目标保护、事务回滚测试辅助器和全部业务集成测试。历史 Prisma SQL 文件继续只读归档，删除的是一次性哈希 manifest 与其生成/校验程序，不修改历史 SQL。
- 初次静态审查将 `lib/observability/logger.ts` 误判为未使用；清理后全量 CI 的 TypeScript 检查发现 `lib/db/client.ts` 仍通过它记录连接池初始化与客户端错误，因此已在后续修复提交中恢复该模块。未删除 `docker-compose.yml` 或 Ubuntu 部署脚本，因为 README 与 `deploy-ubuntu.sh` 仍将其作为生产部署路径使用（本地开发仍使用本机 PostgreSQL，不要求 Compose）。
- 本次清理尚待 GitHub CI 对新提交执行验证；不能将迁移任务旧 run 的成功结果视为清理后代码的 CI 结果。

- 清理后的首次完整 CI 还验证出 `drizzle.config.ts` 缺少 `dbCredentials.url`：此前基线探针直接使用 `pg`，没有覆盖 `drizzle-kit migrate`。已为 Drizzle Kit 增加显式 `DATABASE_URL` 配置和不可达默认哨兵；正式 `db:init` / `db:deploy` 仍先通过 `assert-database-target.ts` 校验目标，随后才连接数据库。该修复进入本轮复验。

- 清理与 Drizzle CLI 配置修复后的完整 CI 已通过：run `51934925484`（commit `92f1e8b8e3ab23bb9cfa5e2c25ef31de5a269893`）；Typecheck、TypeScript 安全审计、Drizzle migration apply、幂等 seed、DB policy、无物理 FK 检查、全部单元/PG 集成测试及 Next.js production build 均 success。完整质量门通过，PR #72 仍保持 Open / Draft / Unmerged。

## 2026-12-26 — CI gate recovery and consolidation

- `drizzle.config.ts` now explicitly supplies `dbCredentials.url` from `DATABASE_URL`, with an unreachable sentinel fallback; the exact HEAD `92f1e8b8e3ab23bb9cfa5e2c25ef31de5a269893` passed Typecheck, PostgreSQL integration, build/container and Push CI after this correction.
- Restoring migration gates into the single shared CI job: Drizzle runtime/lifecycle contracts, empty baseline + catalog fingerprint, forward migration failure rollback/retry, `pnpm db:deploy` idempotency, historical Prisma SQL SHA-256 archive verification, static database policy and no physical FK/trigger.
- Independent Catalog Audit and Dependency Probe workflows remain retired to avoid duplicate service startup and package installation; no essential gate is dropped from the shared quality job.
- The prior `ff2c596` cleanup removed `logger.ts` while it remained imported (restored in `01e7465`) and exposed missing `dbCredentials.url` (fixed in `92f1e8b`). The current recovery batch restores the missing migration regression scripts and adds the deploy CLI no-op check.


## 2026-12-26 — Stage 4 角色变更读取竞态修复与最新 CI 验收

- 继续复核 API / Server Component / service 的字段级响应与对象作用域时，发现 Custom Festival 可见性查询原先直接使用请求开始时从 Session 读取的 role。若 USER 在请求期间刚好晋升为 ADMIN，旧 role 可能使该请求仍读取该用户的 PERSONAL 节日，与“管理员仅读取 PUBLIC 节日”的策略不一致。
- 修复 `listVisibleCustomFestivals`：在数据库事务内锁定当前 User 行，读取持久化 role 后再决定 PERSONAL / PUBLIC 可见范围；返回该次读取所使用的 role，Calendar bootstrap 与 `GET /api/festivals` 使用同一角色快照计算 `canManage`。角色更新与该可见性决策现在通过同一 User 行锁串行化。
- 新增 PostgreSQL 集成回归：普通用户创建 PERSONAL 节日后晋升为 ADMIN，再读取可见节日时，该 PERSONAL 记录必须立即不可见；原有“创建者降级后 PUBLIC 节日仍可见”和跨用户修改/删除拒绝测试继续保留。
- 该改动先触发一次 Typecheck 失败：发现 `GET /api/festivals` 仍使用旧的数组返回契约；已同步迁移该 Route Handler 到新的 `{ role, items }` 结果。失败 run 为 `51936704880`，仅 Typecheck 阶段失败，未执行后续质量门。
- 另发现 `tests/drizzle-zod-schema.test.ts` 虽存在，但未列入 `package.json` 的 `test:unit`；已补入单元测试入口，确保 72 个 Drizzle-Zod schema 的字段边界测试实际参与 `pnpm test`。
- 最新代码 HEAD：`549d780d7d488d619c699ff7bce0e701a8691cc8`。完整 PR CI run `51936870324` success：Typecheck、TypeScript safety audit、Drizzle lifecycle/runtime contract、空库 baseline + catalog fingerprint、deploy no-op、前向 migration rollback/retry、幂等 seed、历史 Prisma SQL archive checksum、DB policy、无物理 FK/trigger、Unit + PostgreSQL integration tests、Next.js production build 全部成功。
- 本轮复核覆盖 account/profile/avatar/password/device/recovery、Calendar settings/custom festivals、ChinaFestival、法定规则/年度安排、登录/注册/密码重置、OPAQUE 登录/恢复/注册、设备登记及其相关 Server Components。已审查路径未发现跨用户对象 IDOR；管理员写服务仍在事务中重新锁定并校验 ADMIN，用户数据写入由 session subject 派生 owner ID。
- 当前仍不能关闭 Stage 4：尚需把全部 Route Handler 的响应 allowlist 与逻辑引用清单逐项最终交叉核对，并对剩余每类外部对象 ID 补齐必要的负向测试；本轮未执行形式化 taint analysis。Server Action / 独立 worker / cron 清单仍按此前源码盘点记录；唯一发现的 Next.js post-response 工作仍是 OPAQUE recovery email 的 `after()`。
- Drizzle migration acceptance gates 已在 `f1a7768752e289ad6e2aa5e3167b975cdf723d0a` 恢复到共享 CI；其 PR CI run `51935495760` success。CI 精简只移除重复的独立工作流入口，不再以“删除迁移验收门禁”描述当前状态。
- PR #72 保持 Open / Draft / Unmerged；本轮未修改 PR 状态。Stage 4 继续推进，未提前签署完成。


## 2026-12-26 — Stage 4 全仓入口与数据写入面复核

- 以当前分支 Git tree 为基准重新枚举：31 个 Route Handler、13 个 Server Component page/layout、10 个客户端业务组件；逐个读取全部 31 个 route 文件、13 个页面/布局以及 10 个客户端组件。
- 对 31 个 Route Handler 与 13 个页面/布局的源码检查未发现 Next.js `"use server"` 指令；10 个客户端组件也没有 `"use server"`、`formAction` 或原生 Server Action `action={...}` 绑定。仓库树中没有独立 actions、worker、cron、queue 或后台 job 模块。已知唯一延后执行入口仍是 OPAQUE recovery start route 的 Next.js `after()`，其工作为账户/凭据查询、恢复服务调用和邮件发送，不接受任意对象 ID 作为写入主体。
- 全量检查 31 个 API 响应路径的字段边界：个人资料使用显式 `returning({ id, email, nickname, role })`；设备列表显式选择 allowlist 且不返回公钥/凭据；自定义节日经 `toFestivalDto` + Zod 响应 schema 且不返回数据库 `userId`；ChinaFestival 使用响应 schema；设置使用 response schema；登录/OPAQUE 登录/设备登记返回显式字段；恢复码仅在新鲜 OPAQUE 证明成功后返回，并设置 `no-store`。管理员年度安排/法定规则的完整导入结果只向通过 ADMIN 检查的管理路由返回。
- 数据库写入 primitive 盘点覆盖全部 64 个 `lib/**/*.ts` 文件和 24 个 `scripts/*` 源文件。业务写入集中在 auth rate-limit、calendar/calendar-version、session/auth-persistence、device enrollment、login audit、OPAQUE registration/login/recovery、password change/reset、email control、auth-key rotation 等服务；所有受用户身份影响的写服务以 session subject 或显式 service userId 为输入，并在事务内执行 owner / role / country / state 检查。
- 独立维护脚本写入面：管理员 seed、ChinaFestival seed、system singleton seed、OPAQUE test-account seed、auth-key metadata registration、Drizzle reset。相关脚本通过 `validateDatabaseTarget` 或其命令入口的 `assert-database-target` 执行目标限制；OPAQUE test-account seed 要求 DATABASE_URL 精确等于 AUTH_PERSISTENCE_TEST_DATABASE_URL；reset 还要求精确数据库名确认。迁移验收探针仅允许显式 disposable test DB。
- 未发现额外的后台 worker/cron 写路径，也未发现新的跨用户对象 IDOR 或 API 响应字段泄露。当前剩余工作转为逐项核对逻辑引用（无物理 FK）在删除/停用/替换时的完整性策略，并将剩余需要的负向测试与实际 service transaction 边界对应；Stage 4 仍保持 OPEN。
- 本轮为只读审计与文档记录，没有代码变更；上一个代码提交 `549d780d7d488d619c699ff7bce0e701a8691cc8` 的完整 PR CI `51936870324` 已 success。本次文档提交不需要重复运行代码 CI。PR #72 继续保持 Open / Draft / Unmerged。


- 新增 `docs/LOGICAL-REFERENCE-INVENTORY.md`，将 User/Credential/Session/Device/Challenge/SecureChannel、OPAQUE 恢复链、PasswordResetToken、CalendarSettings/CustomFestival、管理员导入版本等逻辑引用按 source field → target/invariant → service enforcement → regression evidence 建立清单。审计已明确区分可授权的实时引用与 AuthAuditEvent 等历史软引用；清单标注为 Stage 4 工作底稿，不代表所有负向测试已逐项关闭。
- 本轮确认当前 schema 仍为应用层逻辑引用模式，无物理 FK；数据库写入口盘点发现的业务写服务及维护脚本均有明确 owner/role/state 或数据库目标校验。下一批按逻辑引用清单逐项核对缺失父记录、错误 owner、过期版本、并发撤销与清理路径，补齐实际缺口后再决定 Stage 4 是否可关闭。


## 2026-12-26 — Stage 4 user-wide authorization cleanup and logical-reference correction

- 对照 Session—Device 逻辑引用清单复核 `revokeAuthDevice`、`revokeAuthSession`、`revokeUserAuthSessions` 与恢复挑战消费路径。设备撤销已有测试覆盖 ownerless legacy session、跨用户悬空 session/channel/challenge 引用、恢复拒绝、并发恢复与设备撤销、幂等重复撤销及审计失败事务回滚；没有重复添加这些既有场景。
- 发现 `revokeUserAuthSessions` 对 `SecureChannel` 与 `RecoveryChallenge` 的清理先通过本用户的 AuthSession ID 集合间接定位。若无物理 FK 模式下存在同一用户拥有、但 sessionId 已悬空的 channel/challenge，撤销所有会话后这些仍处于 ACTIVE/PENDING 的授权材料会遗留。修复为直接按各记录自身的 userId 锁定并撤销所有活动 SecureChannel 与待处理 RecoveryChallenge；保留 User → sessions → enrollment challenges → channels → recovery challenges 的锁顺序。清理现在不依赖目标 Session 仍存在。
- 扩展 PostgreSQL 集成回归：在用户拥有的 enrollment challenge、RecoveryChallenge 和 SecureChannel 中额外插入引用不存在 session 的记录；执行 user-wide revocation 后断言所有这些记录均已撤销。
- 复核 `UserCredential.userId` 规则时确认历史 legacy 用户允许暂时没有 UserCredential 行，认证兼容路径将其视为 credentialVersion=0；首次凭据变更会创建记录并使旧版本 Session 失效。`auth-session-version.integration.test.ts` 已覆盖这一显式兼容契约，因此修正逻辑引用清单，避免错误要求每个历史用户预先存在 credential row。
- 本轮修改代码和测试后需以 GitHub Actions 对新 HEAD 的结果作为验收依据；Stage 4 仍 OPEN，后续继续审查其他 owner-bound 引用的 orphan cleanup 和负向路径。


## 2026-12-26 — Stage 4 orphan cleanup CI acceptance

- 最新代码与测试提交 `713ce71117a83055ff1187650571c287a49c0bcf` 已在临时无 PR 验证分支 `ci/stage4-orphan-cleanup-20261226` 上触发共享完整 CI；验证提交 `eff96fbfafda2f36be999c124d29e3c72515a7ac` 仅额外增加 CI 说明文档，应用代码和测试与上述提交完全一致。
- GitHub Actions run `51939233349` success。`Detect an open pull request`、共享质量门（Typecheck、TypeScript safety audit、Drizzle lifecycle/runtime contract、空库 baseline、deploy no-op、forward migration rollback/retry、seed idempotency、历史 Prisma migration archive integrity、DB policy、无物理 FK/trigger、Unit + PostgreSQL integration tests、Next.js production build）全部通过；Manual OCI image validation 与 OCI publish 按当前非发布阶段策略 skipped。
- Push 到 PR #72 所在分支触发的 run `51939121186` 仅执行 PR 检测并按 Draft PR 去重策略跳过共享质量门；因此采用无 PR 的临时验证分支执行了唯一一套完整质量门，未改变 PR #72 状态。PR #72 仍 Open / Draft / Unmerged。
- `AuthSession.deviceId` 清单表述已收紧为代码可证明的保证：设备撤销事务会原子撤销其会话及依赖状态；恢复证明另行检查设备 ACTIVE。不要把此服务保证误写成 Session resolver 当前会直接 JOIN 检查 AuthDevice。
- 本轮修复已通过完整 CI；Stage 4 继续 OPEN，下一批转向 OPAQUE recovery / password-reset 引用生命周期与 orphan cleanup 的交叉核对。


## 2026-12-26 — Stage 4 OPAQUE recovery logical-parent negative coverage

- 复核 OPAQUE recovery completion 的挑战候选读取、User / UserCredential / OpaqueAccountRecovery / OpaqueRecoveryRegistrationChallenge 锁定顺序与二次 owner/parent predicate。服务逻辑已有 fail-closed 检查，但此前集成测试主要覆盖过期、stale credential version、unsupported key、并发单次消费和事务回滚，没有直接验证 challenge.recoveryId 指向另一用户恢复记录的异常逻辑引用。
- 新增 PostgreSQL 集成回归：将某用户的 OpaqueRecoveryRegistrationChallenge.recoveryId 篡改为另一用户的有效 FACTOR_VERIFIED recovery，断言 completion 返回失败且双方 credential/recovery 状态均未改变；随后覆盖 dangling recovery parent 和缺失 UserCredential 两种情况，断言 challenge 未被消费。
- 修正逻辑引用清单中 OpaqueRecoveryRegistrationChallenge 的不变量和回归证据。没有改变恢复服务的业务逻辑；本轮是对已有服务边界的负向证明。
- 本轮代码/测试/文档提交后执行完整 GitHub Actions 共享质量门。Stage 4 保持 OPEN；下一步继续检查 recovery token/code cleanup 及 PasswordResetToken 的父记录和凭据版本边界。


## 2026-12-26 — Stage 4 OPAQUE recovery parent negative tests accepted by CI

- 完整验证分支：`ci/stage4-recovery-parent-negative-20261226`；应用代码/测试提交：`54286924f6183f08c31825e5540fcd43bb99c4be`；验证提交：`ac38fee969c9f9269c731e0094ab9f971c409415`（仅增加 CI 说明文档）。
- GitHub Actions run [51940101664](https://github.com/lza/calendar/actions/runs/51940101664) completed successfully. Shared CI quality gates 全部成功：Typecheck、TypeScript safety policy、Drizzle lifecycle/pool contract、empty baseline、deploy idempotency、forward migration rollback/retry、seed idempotency、historical Prisma archive integrity、static DB policy、no physical FK/trigger、Unit + PostgreSQL integration tests、Next.js production build。OCI validation/publish 按研发阶段策略 skipped。
- 新增负向测试覆盖挑战指向跨用户 recovery、缺失 recovery parent、缺失 UserCredential；三种情况均不应更换凭据或消费挑战。Stage 4 保持 OPEN。
- PR #72 状态核验：Open / Draft / Unmerged；未改变 PR 状态。下一项继续核对 PasswordResetToken 跨用户 tokenId 移植、credential 缺失/版本变化，以及恢复token/code的孤儿清理语义。


## 2026-12-26 — Stage 4 password-reset cross-owner token binding

- 对照 `PasswordResetToken.userId` 的实际消费 SQL 与既有回归，确认服务在锁定目标 User / UserCredential 后，使用 tokenId + userId + tokenHash + expiry 条件删除；但既有测试未直接构造“攻击者提交自己的 userId、却携带另一账户 tokenId/hash”的移植场景。
- 新增 PostgreSQL 集成回归：为账户 A 建立有效重置 token，为账户 B 建立独立 LEGACY_SCRYPT credential，然后使用 B 的 userId 搭配 A 的 tokenId/hash 调用消费服务。断言返回 INVALID、A 的 token 仍存在且归属不变、B 的密码哈希和 credentialVersion 不变。
- 更新逻辑引用清单，明确 PasswordResetToken.userId 的跨账户移植约束。此轮仅补充负向证明，不改变服务实现。
- 完整 CI 需在本批提交后重新执行；PR #72 继续保持 Open / Draft / Unmerged。


## 2026-12-26 — Stage 4 password-reset owner binding CI acceptance

- 本批代码/测试提交：`ac21b93192021bf153361444d5007e08c0907285`；完整 CI 验证分支：`ci/stage4-password-reset-owner-20261226`；验证提交：`e6d6ff340fa4ab4dccea2da3601a895e25d08cdf`（仅增加验证说明）。
- GitHub Actions run [51940595377](https://github.com/lza/calendar/actions/runs/51940595377) completed successfully。共享质量门完整通过：Typecheck、TypeScript safety policy、Drizzle lifecycle/pool contract、baseline/deploy/migration/seed/archive/DB policy、无物理 FK/trigger、Unit + PostgreSQL integration tests、Next.js production build。OCI validation/publish skipped（研发阶段策略）。
- 新增 PasswordResetToken 跨账户移植回归：用账户 B 的 userId 搭配账户 A 的有效 tokenId/hash，消费必须返回 INVALID；A 的 token 所有权保持不变，B 的密码哈希与 credentialVersion 不变。
- PR #72 仍 Open / Draft / Unmerged。Stage 4 继续 OPEN；接下来核对 RecoveryCode 的 consumedByRecoveryId 父记录归属和过期/撤销后的清理语义，以及 AuthAuditEvent 保留策略。


## 2026-12-26 — Correct OPAQUE recovery design-document drift

- 复核当前 Drizzle schema 后发现旧版 `docs/security/opaque-account-recovery-plan.md` 仍保留 Prisma 时代的设计描述，称摘要完整性 migration 会添加“同用户触发器”，并称恢复注册挑战通过复合外键绑定 recovery owner。这与当前项目的全局约束冲突：CI 明确禁止物理 FK 和用户触发器；Drizzle schema 中这些字段是标量逻辑引用。
- 修正文档：单列 CHECK/唯一索引继续承担可表达的数据库内约束；`OpaqueRecoveryCode.consumedByRecoveryId` 与 recovery owner 的跨表一致性由恢复码消费服务在同一事务中锁定并验证；`OpaqueRecoveryRegistrationChallenge.userId/recoveryId` 由 start/finish 服务验证，不使用物理复合 FK。明确旧 Prisma 设计描述不再代表当前实现。
- 这是安全架构文档纠偏，无运行时代码变更；最新完整 CI 对应代码/测试提交 `ac21b93192021bf153361444d5007e08c0907285`，run [51940595377](https://github.com/lza/calendar/actions/runs/51940595377) 全部共享质量门通过。PR #72 仍 Open / Draft / Unmerged。


## 2026-12-26 — Stage 4 recovery-code, recovery-token, and audit retention review

- Reviewed lib/security/opaque-recovery-code-consumption.ts, lib/security/opaque-recovery-code-store.ts, lib/security/opaque-account-recovery-email.ts, the Drizzle recovery schema, and relevant PostgreSQL integration suites.
- Recovery-code consumption is transactionally owner/version bound: User and credential are locked; recovery lookup includes both recovery ID and owner; code lookup includes owner, credential version, digest, and unused/unrevoked state; code consumedAt + consumedByRecoveryId, recovery factor transition, and audit event commit atomically. Existing tests prove cross-owner rejection, wrong-user rejection, stale-version/expiry/state rejection, single-winner concurrency, owner derivation, and rollback on audit failure. No redundant tests or runtime edits were needed.
- Code rotation revokes remaining unused codes but retains consumed-code rows and their recovery attribution. New recovery starts revoke earlier active recovery transactions; old email-token rows remain but cannot be confirmed because confirmation requires the parent recovery to remain PENDING_EMAIL. Expired/consumed token digests and revoked recovery history are currently retained; no automated cleanup job or TTL behavior was found in the repository inventory.
- AuthAuditEvent is application-append-oriented historical evidence, but immutability is not database-enforced by the Drizzle schema. No product retention/purge policy is defined. The logical-reference inventory now distinguishes intended append-only semantics from actual DB enforcement.
- Decision recorded: preserve recovery/audit rows as implemented; do not add request-path deletion or speculative cleanup. Before production, define explicit retention windows and privacy/security governance for recovery metadata and audit events, then implement a separately reviewed maintenance path if required.
- This was a read-only runtime audit and documentation-only update; no code CI rerun is needed. Last code/test CI remains run 51940595377 success. PR #72 remains Open / Draft / Unmerged; Stage 4 remains OPEN.


## 2026-12-26 — 审计数据不可变、永久保留与规模化架构要求

- 用户明确新增强制要求：除应用正常流程追加写入外，数据库本身必须保证审计记录不可修改；审计数据永久保留；必须设计数据增长后的备份、恢复、检索性能与冷热分层。
- 新增专项架构文档 `docs/security/audit-ledger-architecture.md`，区分当前事实、目标控制、实施阶段和验收门槛。
- 关键决策：继续遵守全局“不使用用户 Trigger”约束；通过独立 migration/table-owner 与 runtime DB role、PostgreSQL ACL、CI catalog 检查和 runtime-role 负向测试，使应用身份无法 UPDATE/DELETE/TRUNCATE/DDL。当前共享连接池尚未完成该身份分离，故不得声称数据库已具备不可变保证。
- 永久保留要求覆盖主库、PITR/WAL、独立故障域 WORM/Object Lock 备份、签名归档 manifest 和恢复演练。普通清理、TTL 和业务级删除均不得触及审计数据。
- 检索架构按阶段推进：先测量现有索引与查询；必要时引入 BRIN；cursor pagination；按指标决定时间分区和冷热分层；对象存储归档/搜索投影不能取代权威审计记录。
- 重要技术约束：PostgreSQL 分区唯一约束必须包含分区键；当前 UUID 单列主键不能未经方案设计直接分区。第一阶段保持单表，待数据量/查询计划证据支持再迁移。
- 生产前仍需确定 RPO/RTO、备份频率、跨区域策略、密钥托管与恢复演练要求；本轮没有连接生产数据库、没有实施 ACL migration 或备份基础设施。
- 本轮为架构决策与文档提交，不代表 Stage 4 已关闭。PR #72 继续保持 Open / Draft / Unmerged。


## 全项目数据增长与检索架构规范纳入强制基线（2026-12-26）

用户明确确认：将“数据增长后的检索架构”纳入整个项目的产品设计与技术架构规范，所有后续子项目必须遵守，不得因对话上下文切换、子项目拆分或技术栈调整而偏移。

- [x] 新增全局规范：docs/DATA-GROWTH-AND-RETRIEVAL-ARCHITECTURE.md。
- [x] 规范覆盖所有现有及未来子项目/数据域，不只限于AuthAuditEvent。
- [x] 固化五阶段演进：I 单库查询基线；II 查询/索引/模型优化；III 分区与冷热分层；IV 读写隔离与可重建检索投影；V 规模化容量治理。
- [x] 固化升级依据：关键查询延迟、扫描放大、表/索引体积、写入/WAL、锁与连接池、备份恢复窗口、投影延迟和成本；不虚构统一行数阈值。
- [x] 要求所有数据域说明权威来源、增长假设、查询模式、分页/索引、生命周期、升级触发器、授权/脱敏、备份恢复和验收证据。
- [x] 要求新子项目设计文档包含“数据增长与检索演进”章节；不适用项必须说明理由和替代控制。
- [x] 明确首批对象：审计账本、身份/凭据/Session/设备/恢复数据、Calendar/节日目录，以及未来SSO/PDP/PEP/租户/管理后台。
- [x] 审计专属架构文档已交叉引用全局规范。
- [ ] 尚未逐一为所有现有数据域补齐查询基线/分页/容量指标；规范入库不代表实施完成。
- [ ] 尚未部署生产级WORM归档、只读副本或专用搜索/分析系统；按研发阶段和实际容量证据分阶段推进。

**后续执行强制规则：** 每次继续项目前读取本规范；新增或修改数据域时同步更新对应设计文档和本台账；每个子项目PR必须说明规范适用性和阶段验收证据。当前主线仍为阶段4逻辑引用完整性与审计账本治理，阶段4未完成。


## 2026-12-26 — AuthAuditEvent 数据库不可变 ACL 第一阶段实现（CI 待验证）

- 当前分支：`feat/opaque-rfc9807-prototype`；PR #72 必须保持 Open / Draft / Unmerged。
- 原 CI 全部使用 PostgreSQL `postgres` 超级用户作为应用、迁移和测试连接；此前仅文档设计，不具备真实数据库不可变性。本轮改为双身份：
  - `DATABASE_URL`：`calendar_runtime`，应用与业务集成测试使用，非 owner、非 superuser、NOINHERIT。
  - `MIGRATION_DATABASE_URL`：`calendar_migrator`，Drizzle schema/migration owner，非 superuser。
  - `DATABASE_ADMIN_URL`：只供角色首次 provision，不进入应用运行环境。
- 新增 `scripts/provision-database-roles.mjs`：幂等配置角色、schema/table/type owner、连接权限、默认业务表权限和角色属性；拒绝 runtime 继承其他角色。
- 新增 Drizzle forward migration `0001_audit_ledger_runtime_acl.sql`：业务表保留所需 CRUD；AuthAuditEvent 对 runtime 只授予 SELECT/INSERT，撤销全部其他权限；默认权限只对 migrator 创建的普通业务表授权。
- Drizzle CLI 改用 `MIGRATION_DATABASE_URL`；reset/deploy guard 校验 runtime 与 migration URL 指向同一数据库且角色身份正确；baseline 验证只应用原始 0000 schema migration，之后再由 deploy 应用 0001 ACL migration。
- 新增 `scripts/assert-audit-ledger-privileges.mjs` PostgreSQL catalog gate，验证表 owner、runtime/migration 角色属性、role membership、schema 权限、PUBLIC ACL 及 runtime 的 SELECT/INSERT-only 权限；CI 在迁移后和全部集成测试后各执行一次。
- 新增 runtime integration regression，真实尝试 UPDATE / DELETE / TRUNCATE 均须以 PostgreSQL permission denied 失败，同时证明 INSERT / SELECT 成功。
- 既有测试通过 migration role 安装短生命周期故障注入 trigger；runtime 只通过事务级 test GUC 激活，不具备 CREATE FUNCTION/TRIGGER 权限。集成测试统一 runner 在所有测试结束后清理测试 trigger；fixture cleanup 不再删除 AuthAuditEvent。
- `.env.example` 已示例化两条独立连接；本轮没有访问或修改用户本地/生产数据库，也没有设置任何真实凭据。
- 代码与 CI 验收已通过（Run 51947902671）；生产数据库角色仍需实际环境配置。永久备份/WORM、签名归档、PITR、RPO/RTO 和长期检索仍是未完成工作。Stage 4 继续 OPEN。


## 2026-12-26 — AuthAuditEvent ACL 第一阶段 CI 验收通过

- 代码提交：`90d5fab762218536235f6880a7e56938aed59e05`（隔离 Push / PR 工作流并发组）。
- CI：<https://github.com/lza/calendar/actions/runs/51947902671>，结论 SUCCESS。
- 运行时与迁移角色 provision 成功；Drizzle 原始基线和新增 ACL forward migration 成功；生产 deploy 命令幂等性检查通过。
- PostgreSQL ACL catalog gate 通过：AuthAuditEvent owner 为 `calendar_migrator`；`calendar_runtime` 非 owner、非 superuser、无 BYPASSRLS、无角色继承/成员关系、无数据库/角色管理权限；只具备 SELECT/INSERT，不具备 UPDATE/DELETE/TRUNCATE，PUBLIC 也无修改权限。
- Runtime integration tests 验证 INSERT/SELECT 成功，UPDATE/DELETE/TRUNCATE/ALTER/DROP 被拒绝；集成测试结束后再次通过 ACL gate。
- 集成测试结果：127 tests，126 pass、0 fail、1 skipped；临时测试 trigger 已由 runner 清理，随后 no-physical-FK/no-trigger 检查通过。
- Typecheck、TypeScript policy、Drizzle lifecycle/pool contract、baseline/forward migration、历史 Prisma archive integrity、static DB policy、Next.js production build 全部通过。
- 发现 Push 与 PR 工作流共享 concurrency group，曾造成 PR 质量门在 PostgreSQL service 初始化期间被取消；现已将 `ci-push` 与 `ci-pr` 分组，后续提交不再互相取消。
- 本次 CI 使用一次性 PostgreSQL 容器与虚构测试密码；未访问或修改用户本地数据库/生产数据库。生产角色和连接 secret 仍需部署时配置。
- 审计 ACL 第一阶段可标记为代码与 CI 验收完成；WORM/Object Lock 永久副本、PITR/WAL、签名 manifest、RPO/RTO、恢复演练与增长后检索扩展仍未完成。Stage 4 继续 OPEN。


## 2026-12-26 — AuthAuditEvent metadata allowlist implementation

- Added `lib/security/auth-audit-metadata.ts`: strict, event-specific Zod schemas for all currently enumerated AuthAuditEvent event types. Unknown fields are rejected; UUIDs, enums, non-negative counters and credential versions are validated.
- Routed session issuance, login failure, logout, device enrollment/revocation, OPAQUE recovery start/email verification/code consumption/registration/completion, password change and password reset audit writes through the metadata validator.
- Device revocation reason strings are normalized to a bounded code set; arbitrary internal reason text is not retained.
- Added unit tests for allowed fields, unknown/sensitive keys, malformed values and bounded reason normalization; included the suite in `test:unit`.
- Updated device-revocation integration expectation for arbitrary test reasons to persist only `OTHER`.
- Commit: `69a0cfb24132b75e98424d3227f90059b000d388` (password metadata integration and revocation test update); preceding commits `032a021`, `cb0e52c`, `71ea9be` contain schema/tests and remaining audit writer integration.
- CI has not yet run against this metadata implementation. Audit metadata historical-data scan and external backup/WORM/PITR remain open. Stage 4 remains OPEN.


## 2026-12-26 — 审计 metadata allowlist CI 验收通过

- CI：<https://github.com/lza/calendar/actions/runs/51950350534>，结论 SUCCESS。
- 审计 metadata 严格 schema 与写入路径改造通过 TypeScript 检查、Drizzle lifecycle/pool contract、PostgreSQL baseline/ACL migration、数据库策略检查、历史 Prisma Migration archive integrity 和 Next.js production build。
- 测试：127 tests，126 pass、0 fail、1 skipped；包括审计 metadata schema 的未知字段拒绝、敏感字段拒绝、固定枚举/计数范围和事件 result 约束。
- 设备撤销事件不再永久保存自由文本 reason；未知/测试输入被归一化为 `OTHER`。
- ACL catalog gate 和测试后清理 gate 均通过；运行账号仍仅有 AuthAuditEvent SELECT/INSERT。
- Stage 4 审计账本第一阶段（运行身份隔离、数据库不可变 ACL、metadata allowlist）已完成代码与 CI 验收；WORM/Object Lock、PITR/WAL、签名归档、RPO/RTO、恢复演练和长期检索扩展仍未完成。


## 2026-12-26 — 审计 metadata 写入路径防漂移检查（待 CI）

- 新增静态检查脚本，扫描 `lib/`、`app/`、`scripts/` 中的 Drizzle AuthAuditEvent INSERT 和 raw SQL INSERT。
- 每一条写入都必须在实际 values/SQL block 内调用 `buildAuthAuditMetadata`；仅检查文件中是否导入 helper 不足以通过。
- CI 与 Drizzle lifecycle contract 同时锁定该脚本入口，防止未来子模块绕过严格 metadata allowlist。
- 该项是对已通过 CI 的 metadata schema 的持续防漂移保护，等待本轮 CI 验证。



## 2026-12-26：全系统审计完整性保障成为强制发布门槛

用户明确批准将 **Platform-wide Audit Completeness** 写入全局架构规范，并要求其不会因对话上下文切换而偏移。此项要求同步写入：
- `docs/DATA-GROWTH-AND-RETRIEVAL-ARCHITECTURE.md` 第 10 节：全项目强制规范和发布检查清单。
- `docs/security/audit-ledger-architecture.md` 第 9 节：统一事件契约、SSO/子应用事务语义、Outbox、入口覆盖、CI 门禁和故障策略。
- `docs/security/sso-security-architecture.md`：SSO、Calendar 和未来子应用的共同约束。

### 不可降低的发布要求

每一个受保护操作都必须有稳定 operation key / event definition、可信服务端身份与资源上下文、受控执行入口、可靠审计持久化、不可篡改/永久保留保障，以及 CI 自动化覆盖证据。SSO 同库事务写审计；子应用业务事务与 Outbox 同库提交，再由认证幂等接收端可靠投递。敏感读取、导出、管理员操作、后台任务和维护脚本均在覆盖范围内。未登记或未提供验收证据的受保护操作不得正式发布。普通页面渲染可不逐次记录，但须有明确边界。

### 重要实施边界

- 文档基线已建立，不等于统一 Audit SDK、事件目录、Outbox、覆盖率检查、WORM 或恢复演练已经实现。
- 后续所有 SSO、Calendar 和新子应用 PR 都必须引用规范，提供审计适用性清单和自动化证据。
- 此规范与全局数据增长/检索规范同级；仓库拆分、ORM/数据库更换、模块重构、对话切换均不构成豁免。
- 实施顺序：统一 Contract/catalog → SSO Writer/事务语义 → 子应用 Outbox/接收器 → CI 入口覆盖门禁 → 历史路径盘点和补齐 → WORM/完整性与恢复演练。

### 最新审计 metadata CI 验收事实

- CI Run [51950350534](https://github.com/lza/calendar/actions/runs/51950350534) 已完成并成功。
- Typecheck、静态策略、Drizzle lifecycle/pool contract、PostgreSQL baseline/ACL migration、数据库策略检查、历史 Prisma Migration archive integrity、Unit/PostgreSQL integration tests 和 Next.js production build 均通过。
- 测试结果：127 tests，126 pass、0 fail、1 skipped。
- 审计 metadata 严格 schema、未知字段/敏感字段拒绝、枚举与计数边界、设备撤销 reason 归一化均已通过该 CI。
- AuthAuditEvent ACL 与 metadata 首批改造已通过代码和 CI 验收；全平台统一事件目录、SDK、子应用 Outbox、操作覆盖门禁、WORM/PITR、签名归档和恢复演练仍是后续工作。
- PR #72 仍保持 Open / Draft / Unmerged。


## 2026-12-26 — CI发现并修复恢复码审计写入绕过metadata allowlist

- 文档基线提交 `305267e6971268fe3d85a2801c86fa25f48f3c39` 的主质量门禁 Run 51950970286 失败；Typecheck 通过，失败点为 `audit:check-metadata-writes`。
- CI 精确定位 `lib/security/opaque-recovery-code-store.ts`：恢复码创建/轮换路径存在一处 Drizzle AuthAuditEvent INSERT，metadata 使用内联对象，未经过严格 allowlist helper。
- 修复方式：新增 `OPAQUE_RECOVERY_CODES_CREATED` 与 `OPAQUE_RECOVERY_CODES_ROTATED` 两种事件 schema，只允许 `credentialVersion` 与固定 `codeCount: 10`；恢复码及其 hash 不进入审计 metadata。
- 恢复码写入现在调用 `buildAuthAuditMetadata`，且仍与fresh OPAQUE proof消费、恢复码替换同一数据库事务。
- 新增 unit assertions 覆盖两种事件及非10数量拒绝；同步更新审计事件目录文档。
- 修复代码已准备提交；本记录中的CI失败是实际缺口，不是静态检查误报。修复后的完整CI尚待执行。
- PR #72 保持 Open / Draft / Unmerged；Stage 4 继续 OPEN。


## 2026-12-26 — 建立可执行的 API 审计 operation catalog 基线

- 最新完整 CI Run `51951385952` 已成功：Typecheck、audit metadata allowlist、Drizzle baseline/deploy、AuthAuditEvent ACL、静态数据库策略、集成测试、测试后ACL清理和Next.js生产构建全部通过。
- 新增 `config/audit-operation-catalog.json`，为当前 `app/api` 的每个 HTTP method 建立稳定 operationKey、area、classification、auditRequired 和实现证据状态。
- 新增 `scripts/check-audit-operation-catalog.mjs`：动态发现 Route Handler 导出方法，校验 catalog 与源码一一对应，缺项、过期项、重复key/路由、未分类或静默豁免均使CI失败。
- 新增 `tests/audit-operation-catalog.test.mjs` 并纳入 `test:unit`；CI新增 `audit:check-operation-catalog` 门禁。
- 当前目录仅是第一阶段API入口盘点：条目实现状态明确标为 `unverified`，不把“已登记”伪装成“已审计”。普通CI强制入口登记；`--strict` 是正式发布门禁，当前因尚未逐项追踪所有入口的事件/事务/测试证据而保持阻断。
- 后续工作：逐项从Route追踪到Service、事务与AuthAuditEvent写入，补齐成功/失败/拒绝/回滚测试；随后扩展至敏感Server Component读取、维护脚本和未来异步任务。跨应用场景须使用Transactional Outbox。
- 数据增长与检索章节继续适用于审计账本及全部数据域；本次不引入专用搜索或分区设施。
- PR #72 仍保持 Open / Draft / Unmerged；Stage 4 未关闭。


## 2026-12-26 — 审计 operation catalog 增加证据校验与恢复发起回归

- 对第一版39个API operation逐项回溯事件写入路径；13项有明确事件、实现和测试证据的操作标为verified，其余26项保留unverified及明确reviewReason。
- catalog checker现在对verified条目校验：至少一个事件类型、至少一个证据文件、事件类型必须存在于严格metadata schema、所有证据路径必须存在；unverified必须说明审计核验缺口。strict模式仍阻断全部未验证项。
- 发现OPAQUE recovery start虽在service事务内写入 `OPAQUE_ACCOUNT_RECOVERY_STARTED`，旧测试未断言该事件。新增成功事件/metadata断言与审计写入失败回滚测试，确保recovery、token和audit同事务。
- 新增回归后，OPAQUE recovery start纳入verified证据集合。该补充尚待CI执行。
- 当前39项API catalog并不意味着全部完成审计；敏感读取、账户profile/avatar、Calendar写入、管理员读写、注册和部分认证入口仍待逐项补齐。


## 2026-12-26 — Calendar业务写入接入同事务审计

- 新增 `lib/security/calendar-audit.ts`，使用严格metadata allowlist追加Calendar审计事件；写入与业务数据变更共用同一Drizzle事务。
- 覆盖用户日历设置、个人/公共自定义节日创建/修改/删除、中国节日目录CRUD与启停、法定规则版本导入/启停/删除、年度安排版本导入/启停/删除。
- 新增17种严格事件metadata schema；仅存resourceId、scope、year、version等必要字段，不存sourceYaml、名称描述全文或原始业务payload。
- `calendar-data.integration.test.ts`新增覆盖全部17类事件的集成测试，并通过故障注入证明自定义节日写入与审计INSERT原子回滚。
- operation catalog中再将13个Calendar/管理员写入入口标为verified；目前39项API中预计26项verified、13项仍unverified，CI将校验事件类型与证据路径。
- 该批代码和测试尚待最新HEAD的CI完整验证；敏感读取、profile/avatar、注册及剩余认证流程继续列为未完成项。


## 2026-12-26 — 修复Calendar版本服务审计调用遗漏

- Run 51953238725 的 Typecheck、operation catalog、metadata allowlist、Drizzle迁移与静态数据库门禁均通过；PostgreSQL集成测试发现 `calendar-version-drizzle.ts` 的年度安排/法定规则服务审计调用未进入最终树，`ANNUAL_SCHEDULE_IMPORTED` 事件缺失。
- 根因：编辑时从分支原文件重新读取，覆盖了先前尚未提交的版本服务改动；并非服务逻辑或数据库事务问题。
- 已重新在当前分支文件上补齐 annual/statutory import、activate/deactivate、delete 共6处同事务审计写入，并保持Database/DatabaseTransaction兼容。
- 失败回归继续保留，待重新CI验证全部17种Calendar/管理员事件和原子回滚。


## 2026-12-26 — Calendar operationKey写入运行时审计metadata

- Calendar 13个已实现写操作不再只在catalog静态登记operationKey；事件metadata现在持久化稳定operationKey。
- `appendCalendarAuditEvent` 校验eventType与operationKey映射，防止调用方将事件归属到错误的API操作。
- `buildAuthAuditMetadata` 仅额外允许格式受控的保留字段operationKey，仍对事件payload执行严格schema校验并拒绝其他未知字段。
- catalog新增operationKeyPersisted，CI核对实现证据文件中确实存在对应key；strict release gate要求每个API入口都已完成运行时key绑定。
- 当前13个Calendar/管理员写操作已绑定；其余26个API操作尚未完成运行时key绑定，正式发布门禁保持阻断。
- 本批代码尚待CI验证。


## 2026-12-26 — 认证/账户审计operationKey绑定（第一批）

- Legacy login与OPAQUE login finish：登录成功和失败事件均携带对应Route Handler的稳定operationKey。
- Device enrollment finish、设备撤销、密码修改、密码重置：Route Handler向service传入operationKey，审计metadata在原有事务内保存。
- 密码修改和设备撤销引发的当前会话撤销事件，以及密码修改后的会话重建事件，均保留源操作operationKey；独立logout不受影响。
- Catalog相应条目增加Route Handler证据和真实事件集合。当前认证/账户六个入口已完成运行时绑定。
- 尚待CI验证。


## 2026-12-26 — OPAQUE恢复流程operationKey绑定（第二批）

- OPAQUE恢复开始、邮件确认、恢复注册开始/完成、恢复码验证、恢复码创建/轮换均由对应Route Handler传入稳定operationKey。
- 这些操作的审计metadata在原有状态变更事务内持久化operationKey；没有扩大审计payload白名单，也没有写入恢复token、恢复码、OPAQUE Record或密钥。
- Catalog增加六个入口的Route Handler证据并标记运行时绑定完成；当前39个目录入口中已有26个operationKey运行时绑定。
- 本批代码与前一批认证/账户operationKey绑定合并提交，等待同一轮CI验证。


## 2026-12-26 — 账户资料与头像审计覆盖

- PATCH /api/account/profile：昵称更新与PROFILE_UPDATED事件同事务提交，只记录changedFields，不记录昵称值。
- GET /api/account/avatar：成功读取头像时，在同一事务追加AVATAR_ACCESSED。
- POST/DELETE /api/account/avatar：头像变更与AVATAR_UPLOADED/AVATAR_DELETED事件同事务提交。
- 头像事件只保存MIME类型、字节长度及operationKey，不保存图片字节或原始请求体。
- Catalog四个入口已完成operationKey运行时绑定；但还需专门的PostgreSQL原子性/失败回滚集成测试，故implementationStatus暂不提前标记verified。
- 当前已完成运行时operationKey绑定30/39。


## 2026-12-26 — 注册、密码恢复与设备登记审计覆盖

- 用户注册在User和CalendarSettings创建事务内追加USER_REGISTERED。
- OPAQUE注册开始/完成在challenge创建/credential持久化事务内追加对应事件。
- 设备登记challenge签发与DEVICE_ENROLLMENT_CHALLENGE_ISSUED同事务提交。
- OPAQUE login start：真实OPAQUE凭据的login state与OPAQUE_LOGIN_CHALLENGE_ISSUED同事务提交；dummy/legacy/unknown路径写入不泄露账户存在性的LOGIN_FAILURE。
- forgot-password请求追加PASSWORD_RESET_REQUESTED，不保存邮箱、token或reset URL。
- Catalog新增六个Route Handler的operationKey运行时绑定；当前36/39。
- 新增事件路径仍需针对关键事务补充/核对PostgreSQL集成测试证据，implementationStatus暂不提前升级。


## 2026-12-26 — 敏感读取审计与全目录operationKey绑定

- GET /api/account/devices：设备列表查询与DEVICES_LISTED事件同事务提交，仅记录数量。
- GET /api/festivals：普通用户的PERSONAL/PUBLIC可见性读取在持有User锁的同一事务中追加CUSTOM_FESTIVALS_LISTED；管理员公共节日读取也在同一事务追加事件。
- GET /api/admin/china-festivals：管理员节日目录查询与ADMIN_CHINA_FESTIVALS_LISTED事件同事务提交，只记录结果数量和分页参数，不记录搜索词或返回记录。
- 39/39个API目录操作均已在运行时事件metadata中绑定稳定operationKey。
- 其中13个入口已完成writer和Route Handler绑定，但仍需补齐/核对专门的PostgreSQL集成证据；implementationStatus保持unverified，strict release gate继续阻断。


## 2026-12-26 — operationKey集成验收证据补强

- 为device enrollment challenge issuance、OPAQUE login start state、OPAQUE registration start/finish和custom-festival sensitive read增加PostgreSQL集成断言，直接核对数据库内operationKey。
- 抽取`lib/security/account-profile-audit.ts`作为账户昵称/头像读写的统一事务服务，Route Handler改为调用该服务。
- 新增`tests/account-profile-audit.integration.test.ts`：验证PROFILE_UPDATED、AVATAR_ACCESSED/UPLOADED/DELETED四类事件的operationKey，并通过注入审计INSERT失败证明头像写入回滚。
- 上述九个目录入口已有对应的集成测试证据，catalog状态由unverified提升为verified；当前35/39 verified，4项仍待验收。
- 00d7a8a的完整CI已通过；本次新增集成测试和状态更新尚待下一轮CI。


## 2026-12-26 — Calendar API operation catalog验收收口

- 抽取账户设备列表审计服务，并增加PostgreSQL集成测试：验证结果DTO、DEVICES_LISTED operationKey及审计写入失败时fail-closed。
- 抽取管理员ChinaFestival列表审计服务，在查询与ADMIN_CHINA_FESTIVALS_LISTED同事务提交；Calendar集成测试验证分页和operationKey。
- 抽取密码重置请求审计writer，覆盖已知账户/匿名账户路径，确保不记录邮箱或token。
- 抽取账号注册事务服务，User、CalendarSettings和USER_REGISTERED事件原子提交，并增加PostgreSQL集成测试。
- 当前39/39 API catalog entries均已绑定operationKey，39/39 implementationStatus=verified；本次更新尚待CI验收。
- 该结论仅限当前39个Calendar API catalog operations，不代表SSO尚未实现的operation、未来子应用、Server Component敏感读取、维护脚本/后台任务和远程Outbox消费端已完成审计验收。


## 2026-12-26 — Server Component敏感读取审计覆盖

- 复核发现API catalog的39/39验收不覆盖Server Component页面直连的敏感读取；已将页面读取纳入独立`serverComponentReads`清单。
- Calendar bootstrap的个人设置读取改为`getCalendarSettingsWithAudit`，节日可见性读取调用带operationKey的事务服务。
- 页面读取不再调用写入型`upsertCalendarSettings`：没有持久化设置时返回默认值，不创建/更新记录；新增`CALENDAR_SETTINGS_ACCESSED`事件和`calendar.settings.read`稳定operationKey。真正的PATCH仍写`CALENDAR_SETTINGS_SAVED`。
- 管理员ChinaFestival、公共自定义节日、法定规则与年度安排历史页面改为使用事务审计服务；服务在同一事务中重新锁定并确认ADMIN角色，防止页面会话角色快照过期。
- 新增settings read与admin holiday history PostgreSQL集成测试，验证operationKey、默认值读取不写DB、管理员角色负向检查；ChinaFestival列表服务也补充USER拒绝断言。
- catalog独立登记8条Server Component敏感读取，checker和unit test校验页面、operationKey、事件类型和证据文件。
- 39/39 API操作状态不变；新增Server Component覆盖是独立验收维度。当前变更尚未通过CI，不能视为已验收。


## 2026-12-26 — account Server Component read audit

- 复核`app/account/page.tsx`发现页面会展示个人资料与当前会话设备绑定状态，属于敏感读取。
- 新增`lib/security/account-page-audit.ts`，账户页在渲染前写入`ACCOUNT_PAGE_ACCESSED`，绑定当前sessionId与稳定operationKey `calendar.account.page.read`；审计写入失败时页面fail-closed。
- 新增PostgreSQL集成测试，覆盖session绑定、metadata allowlist和审计INSERT失败。
- Server Component敏感读取目录增加账户页，当前共9条；全局导航仅用于身份识别的最小session principal读取仍作为非敏感认证前置步骤排除。
- 本批次尚未CI验收。


## 2026-12-26 — harden test-only maintenance target identity

- Review of the maintenance inventory found that `cleanup-test-audit-triggers.mjs` only checked for the presence of `AUTH_PERSISTENCE_TEST_DATABASE_URL` and the migration role; it did not prove the migration URL pointed to that same database.
- Added `scripts/maintenance-db-target.mjs` to compare PostgreSQL protocol, host, port and database name while allowing runtime/migrator credentials to differ.
- Cleanup now requires `DATABASE_ENVIRONMENT=test`, the separated `calendar_runtime` and `calendar_migrator` identities, and exact target identity equality for both URLs before any DROP statement.
- Added four unit cases for matching target identity, mismatched database, mismatched host/port and invalid URLs; included the test in `test:unit`.
- Maintenance inventory now covers 34/34 scripts. This guard hardens only test-trigger cleanup; the 17 production-capable maintenance audit implementations remain unverified.


## 2026-12-26 — maintenance inventory release gate and page-query coverage

- `scripts/check-audit-operation-catalog.mjs` now scans every Server Component page/layout for direct Drizzle database query calls and rejects any page not present in the sensitive-read inventory.
- The checker also requires `scripts/deploy-ubuntu.sh` to invoke the strict audit completeness release gate.
- The deployment script runs `pnpm audit:check-operation-catalog:release` inside the built app image with `--no-deps`, before database startup or migration. Current 17 privileged maintenance audit gaps intentionally block production deployment.
- These changes are prepared but not yet included in a CI-validated commit.


## 2026-12-26 — avatar empty-result branch and outcome gate

- Avatar GET now appends `AVATAR_ACCESSED` whether avatar bytes exist or not. The metadata schema is a strict discriminated union: `found=true` includes bounded MIME/byte count; `found=false` includes no file metadata.
- PostgreSQL integration tests now assert both the existing-avatar and missing-avatar events; unit tests cover both metadata variants and reject contradictory fields.
- API catalog's 39/39 and Server Component catalog's 9/9 counts refer only to stable operation-key/primary-event implementation evidence. All 48 entries now explicitly remain `outcomeCoverageStatus=pending` until complete branch matrices are tested.
- Strict release gate now blocks incomplete outcome coverage in addition to the 17 unverified privileged maintenance operations.
- The previous strict-gate/deployment-scanner batch at commit `23c21a8` passed full CI run `51961508659`; this avatar/outcome batch is not yet CI-validated.


- 加强Server Component审计目录CI校验：每条敏感读取必须在证据文件中同时找到稳定operationKey、声明的全部eventType以及具体审计写入器（`appendCalendarAuditEvent`或`authAuditEvent`），避免仅凭目录声明/测试夹具字符串将实现标为verified。
- 账户页审计服务事务边界已复核：Drizzle嵌套事务使用savepoint；页面在数据库事务中写审计，集成测试在外层回滚事务内调用，审计INSERT失败会回滚服务savepoint并向页面传播错误。


- 新增Calendar敏感Server Component读取失败注入集成测试：覆盖设置读取、个人节日读取、管理员公共节日读取、ChinaFestival目录读取、法定规则/年度安排历史读取五个服务调用点；逐项断言审计INSERT失败时请求拒绝且不留下对应事件。
- 这仅补齐上述读取路径的audit-persistence-failure分支证据，不将48条API/页面操作的outcomeCoverageStatus提前标记为verified。


## 2026-12-26 — bind account-page audit to the exact authenticated device

- The account settings Server Component already resolved the authoritative `CurrentAuthSessionContext`, including sessionId and deviceId, but its audit writer persisted only sessionId.
- Updated `recordAccountPageAccess` to persist `context.deviceId` in the dedicated AuthAuditEvent.deviceId column. The value is derived from the server-side session lookup; it is not accepted from request parameters or client state.
- Strengthened the PostgreSQL integration assertion to use a bound session and verify exact userId/sessionId/deviceId linkage plus the bounded operation metadata. The audit-failure fail-closed test remains.
- This closes device attribution for this one sensitive page-read operation only. Calendar service audit calls and other account-profile/avatar paths still require explicit trusted session/device propagation; do not infer completion from this targeted change.
- CI validation is pending for this commit. PR #72 remains Open / Draft / Unmerged; Stage 4 and the platform-wide audit release gate remain open.


## 2026-12-26 — correct device-list audit device attribution

- PR CI exposed that `listAuthDevicesWithAudit` accepted the trusted deviceId in its context but omitted it from the AuthAuditEvent INSERT. The integration test correctly failed because the stored dedicated column was NULL.
- Persist `context.deviceId` alongside the exact sessionId. This remains nullable for unbound sessions and is sourced only from the authenticated server-side context.
- The existing integration test asserts the exact sessionId/deviceId values. Re-run the full PR quality gates before treating this as verified.


### 2026-12-26：账户资料与头像审计主体上下文补齐（待 CI 验收）

- 账户资料 PATCH 与头像 GET/POST/DELETE 统一改用 `getCurrentAuthSessionContext()`，不再只取得用户 ID。
- `account-profile-audit` 服务接收可信的会话上下文，并将 `userId`、`sessionId`、`deviceId` 写入 PROFILE_UPDATED、AVATAR_ACCESSED、AVATAR_UPLOADED、AVATAR_DELETED 审计事件。
- 业务变更/敏感读取与审计追加仍在同一 PostgreSQL 事务中；审计失败继续阻止资料/头像变更或头像数据返回。
- 集成测试新增对 session/device 归属的精确断言；未绑定设备的 null deviceId 仍为合法上下文。测试同时保留头像上传审计失败时业务写入回滚的负向覆盖。
- 本批仅覆盖账户资料和头像 API；不代表其他 Calendar 写入/读取服务已完成会话设备归属审计。
- 上一代码 HEAD `15654f1ccb0b9df9f4f2db79d1a48344aa8c64ac` 的 PR CI run `51964995263` 已完成，Typecheck、审计 metadata 与 operation catalog 门禁、PostgreSQL 集成测试和 production build 均成功。
- 本批代码尚未提交/尚未取得对应 HEAD 的 CI 结果；不得提前标记验收完成。


- **CI 首轮反馈与修复**：PR run `51965627832` 的 Typecheck 因 `AccountAuditContext` 误要求完整 `AuthUser` 而失败；实际服务只消费 `user.id`、`sessionId`、`deviceId`。已将类型收窄为 `user: Pick<AuthUser, "id">` 加 session/device 字段，保留从服务端 session resolver 获取上下文的边界。修复提交后的 CI 仍待执行，不能把首轮失败记为通过。


### 2026-12-26：Calendar API / Server Component 审计主体传递（待 CI 验收）

- Calendar settings、CustomFestival、ChinaFestival 领域服务的审计追加接口支持 session/device actor，并仍与领域数据变更或敏感读取处于同一事务。
- `/api/settings`、`/api/festivals`、`/api/festivals/[id]`、`/api/admin/china-festivals` 及其 ID 路由已改用 `getCurrentAuthSessionContext()`，向领域服务传递服务端 sessionId/deviceId。
- 管理员自定义节日页面和假期历史页面同样传递可信 session/device context；不从客户端输入构造审计主体。
- Calendar PostgreSQL 集成测试增加独立 USER/ADMIN 测试 actor，并对 settings、custom festival、ChinaFestival 事件的 session/device 归属进行断言。
- 领域服务为直接内部调用保留可空 actor 参数；生产 Route Handler / Server Component 本批均传递实际上下文。下一批需将同一模式扩展到年度安排和法定规则导入/启停/删除路径，并审查其管理页面读取。
- 账户资料/头像审计改造 PR CI run `51965830044` 已成功；Calendar actor 改造的 commits `5d2a7b0`、`57a253e`、`a801d49` 尚未完成对应 PR CI 验收。


### 2026-12-26：Calendar API / Server Component 审计主体传递（待 CI 验收）

- Calendar settings、CustomFestival、ChinaFestival 领域服务的审计追加接口支持 session/device actor，并仍与领域数据变更或敏感读取处于同一事务。
- `/api/settings`、`/api/festivals`、`/api/festivals/[id]`、`/api/admin/china-festivals` 及其 ID 路由已改用 `getCurrentAuthSessionContext()`，向领域服务传递服务端 sessionId/deviceId。
- 管理员自定义节日页面和假期历史页面同样传递可信 session/device context；不从客户端输入构造审计主体。
- Calendar PostgreSQL 集成测试增加独立 USER/ADMIN 测试 actor，并对 settings、custom festival、ChinaFestival 事件的 session/device 归属进行断言。
- 领域服务为直接内部测试/维护调用保留可空 actor 参数；生产 Route Handler / Server Component 本批均传递实际上下文。下一批需将同一模式扩展到年度安排和法定规则导入/启停/删除路径，并审查其管理页面读取。
- 账户资料/头像审计改造 PR CI run `51965830044` 已成功；Calendar actor 改造 commits `5d2a7b0`、`57a253e`、`a801d49`、`3d2e568` 尚未完成最新 HEAD PR CI 验收。


### 2026-12-26：年度安排与法定规则审计主体上下文（待 CI 验收）

- 年度安排导入/启停/删除与法定规则导入/启停/删除领域服务现在接受 Calendar audit actor，并将 sessionId/deviceId 与各自状态变更、审计追加保持同一事务。
- 对应六类管理员 API 路由改用 `getCurrentAuthSessionContext()`，传递真实服务端 session/device 信息。
- PostgreSQL 集成审计用例为 USER 与 ADMIN 使用各自独立测试 actor，并将年度安排、法定规则事件纳入管理员 actor 归属断言。
- 本批覆盖 Calendar 管理员的版本写入路径；仍需检查其他 Server Component 敏感读取、所有 Route Handler 的完整 operation catalog 覆盖，以及内部维护脚本的审计主体策略。
- 最新代码提交 `293a1e4` 后的 PR CI 尚待完成；不要将 Push workflow 或旧 HEAD PR CI 作为本批验收。


- **Calendar 主日历敏感读取补齐**：`getCalendarBootstrap` 现在要求显式 CalendarAuditActor；`/calendar/[year]` 使用 `getCurrentAuthSessionContext()` 并把 sessionId/deviceId 传给设置读取与自定义节日列表读取。避免主日历页面继续通过仅 userId 的旧入口写审计。

### 2026-12-26：Calendar 审计上下文 CI 类型错误修复（待复验）

- PR CI `51967220407` 在 Typecheck 阶段发现三个动态路由把 Next.js 路由参数 `context` 与认证上下文局部变量重名，以及个人节日管理页仍调用旧的两参数 Calendar bootstrap。
- 已将动态路由参数统一命名为 `routeContext`，认证主体命名为 `authContext`，保留 route params 解析与服务端 session/device 归属。
- `/calendar/[year]/festivals` 改用 `getCurrentAuthSessionContext()`，并向 Calendar bootstrap 传递认证 sessionId/deviceId。
- 本次修复只针对 CI 明确报告的编译错误；必须以新 HEAD PR CI 的 Typecheck、PostgreSQL integration、build 全部成功作为验收依据。


### 2026-12-26：账户凭据敏感操作审计主体补齐（待 CI 验收）

- `/api/account/password` 与 `/api/account/opaque-recovery-codes` 从仅获取 user 改为获取完整 `CurrentAuthSessionContext`；rate limit仍使用服务端用户ID。
- 传统密码修改与恢复码签发/轮换的审计事件现在写入发起操作的 sessionId/deviceId；仍在对应凭据/恢复码数据库事务中写入，审计失败会回滚业务变更。
- 未绑定设备的有效 session 允许 deviceId=null；sessionId始终来自已认证服务端上下文。
- 对应集成测试原有事务、并发与失败回滚断言继续适用；本次新字段的完整回归等待最新 PR CI。


- **账户凭据审计主体回归测试**：`password-credential-audit.integration.test.ts` 与 `opaque-recovery-code-store.integration.test.ts` 的成功路径现在显式传递测试 session/device ID，并断言数据库审计行的两个归属列精确匹配；原有 audit-write failure rollback、并发与单次证明测试保留。


- **OPAQUE 迁移注册审计主体补齐**：已登录用户的 OPAQUE registration start/finish Route Handler 改用 `getCurrentAuthSessionContext()`；注册挑战服务把 sessionId/deviceId 写入对应的 `OPAQUE_REGISTRATION_STARTED/COMPLETED` 事件，且仍与挑战创建/消费和凭据记录写入同一事务。集成测试现在断言两个事件的 session/device 归属。

- **设备撤销审计主体**：用户撤销设备 API 将当前认证 sessionId 传入 `revokeAuthDevice`；`DEVICE_REVOKED` 事件保留 `deviceId` 作为被撤销设备资源标识，同时在 `sessionId` 记录执行撤销的当前会话。集成测试验证两个维度不混淆。


### 2026-12-26：审计目录生产实现证据门禁加固

- 复核发现原 operation-catalog checker 在确认 `operationKeyPersisted` 时会扫描全部 evidence，其中包含测试文件；因此单靠测试fixture出现某个key，理论上可能掩盖生产实现遗漏。
- 已收紧检查：API operation key 必须出现在至少一个非 `tests/` 的生产实现证据文件；Server Component page/key/event/audit-writer绑定也只接受生产页面与服务代码，不接受测试文件代替。
- 对应unit test逐条读取每个API条目的生产证据并断言稳定operation key真实存在；文档明确静态存在检查不替代数据库持久化断言。
- 现有39个API条目、9个Server Component读取和34个维护脚本的既有分类不作虚假升级；48个API/页面结果分支矩阵仍pending，17个生产级维护操作仍未具备持久审计实现。
- 当前基线 `a7cc251` 的PR CI已通过；本次门禁加固需以新HEAD完整PR CI复验。

### 2026-12-26：审计操作分支矩阵——设备列表空结果分支

- 已复核最新 PR CI：run `51968998849` 对 HEAD `a2753b5f3af6a5ae1b5df3b40890bb7b1305b9ec` 的共享质量门禁 job `160679320107` 已完成且 success；PR #72 仍 Open / Draft / Unmerged。
- 在 `tests/account-devices-audit.integration.test.ts` 增加 PostgreSQL 集成回归：账户没有任何设备时，列表返回空数组，但仍必须在同一事务追加 `DEVICES_LISTED`，记录 `deviceCount: 0`、operation key、sessionId 和 null deviceId。
- 更新 `docs/security/audit-operation-branch-coverage.md`，将该证据明确限定为 `calendar.account.devices.get` 的 empty-result success 分支；现有非空成功与审计INSERT失败用例共同形成该操作的部分证据。
- **没有**将该操作或其他条目的 `outcomeCoverageStatus` 标为 verified：未完成的认证拒绝、路由输入分支、适用的重试语义等仍须逐项核实。全量48项矩阵和17个维护操作门槛保持未关闭。
- 本次新增集成测试尚未通过新 HEAD CI 验收；不得声称测试已执行成功。下一步以最新 PR CI 验证，再按同一证据标准扩展到其他读取操作。

### 2026-12-26：账户页审计缺失主体行分支

- 新增 `tests/account-page-audit.integration.test.ts` PostgreSQL 回归：传入已不存在的用户ID时，`recordAccountPageAccess` 必须在锁定主体查询后以 `ACCOUNT_PAGE_USER_UNAVAILABLE` 失败，且数据库中不得出现 `ACCOUNT_PAGE_ACCESSED` 成功事件。
- 更新审计分支覆盖文档，明确这只证明缺失主体行分支，不代表认证拒绝、session撤销竞态、重试/重放等分支已完成；目录状态仍为 pending。
- 上一提交 `0b64c22` 的PR CI run `51969604761` 已成功。本次新增测试需等待新HEAD CI验收。

### 2026-12-26：账户 Profile / Avatar 审计分支扩展

- 最新账户页缺失主体行提交 `d8a05bc` 的 PR CI run `51970103576` 已完成 success；Typecheck、审计 metadata/catalog 门禁、Drizzle 空库基线与 ACL 检查、单元/PostgreSQL 集成测试及 Next.js production build 均通过。
- 为 `account-profile-audit` 增加缺失主体写入分支：Profile 更新返回 null、Avatar 上传/删除返回 false，均不得追加成功审计事件。
- 增加 `PROFILE_UPDATED` 与 `AVATAR_DELETED` 审计 INSERT 故障注入测试，验证资料/头像状态变更回滚且不留下审计行；原有 `AVATAR_UPLOADED` 回滚测试保留。
- 这批只增加服务层分支证据，不将相关API的 `outcomeCoverageStatus` 标记为 verified；认证/授权拒绝、输入错误、session撤销竞态和适用的重试语义仍需覆盖。
- 新增测试及文档更新待最新 HEAD PR CI 验收。PR #72 保持 Open / Draft / Unmerged。

### 2026-12-26：Profile 回滚测试断言修正

- PR CI run `51970632092` 在 `profile mutation rolls back if its immutable audit append fails` 中失败，根因是测试误把fixture用户默认昵称假定为 null；实际schema默认值为 `用户`。
- 修复为在注入审计写入失败前读取原昵称，随后断言失败操作后昵称与原值相同；审计行仍必须为零。未修改业务实现。
- 同次CI中新增的目标缺失分支、头像删除回滚测试均通过；其余单元/PostgreSQL测试通过。修正提交待重新执行完整PR CI。


### 2026-12-26：Calendar 读取空结果分支（待 CI 验收）

- 新增 PostgreSQL 集成回归，批量验证个人节日空列表、管理员 ChinaFestival 无匹配搜索、管理员公共节日未来年份空列表，以及未持久化 CalendarSettings 的默认读取。
- 每个读取必须追加对应审计事件；空列表写入 `itemCount: 0`，默认设置写入 `stored: false`，并精确记录可信 sessionId/deviceId。
- 使用唯一无匹配搜索词和未来年份，避免依赖可变的共享节日目录数据。
- 该提交只补齐所列空结果/默认结果成功分支，不把对应 API 或 Server Component operation 的整体 outcomeCoverageStatus 标记为 verified。认证/授权拒绝、输入验证、审计失败和适用的重试/重放分支仍须分别验收。
- Drizzle 迁移已由 PR #73 合并；本批仅沿用 Drizzle PostgreSQL 集成测试，不存在待合并的 Drizzle 分支。
- 本批待 PR #72 最新 HEAD 完整 CI 验收；PR #72 必须保持 Open / Draft / Unmerged。


### 2026-12-26：修正 Calendar 默认设置审计测试年份边界

- PR CI 首次运行：Typecheck、TypeScript安全策略、审计metadata白名单、operation catalog、Drizzle空库baseline、ACL、静态数据库策略均通过；PostgreSQL集成测试新增用例失败。
- 根因：测试把默认设置年份设为2199，但生产 `CALENDAR_SETTINGS_ACCESSED` metadata契约将年份限制在1900–2100。属于测试夹具超出既定产品边界，不是生产实现缺陷。
- 已将该测试改为合法上边界2100，未放宽Zod schema、审计字段白名单或业务年份边界。
- 原提交新增的其余空结果审计分支保持不变；等待修复提交的完整PR CI复验。


## 2026-12-27 — Calendar holiday-history empty-result audit branch

- Latest baseline before this change: `d6c1fcad7c45e3ef5b857c834af50e4831ac7cec`; PR CI run `51972712683` passed all shared quality gates, including TypeScript, audit policy/catalog checks, Drizzle migration contracts, PostgreSQL integration tests, and Next.js production build.
- Extended `tests/calendar-data.integration.test.ts` so the Calendar empty-result regression deletes CN statutory-rule and annual-schedule rows only inside its outer rollback transaction, calls the admin holiday-history read service, and asserts empty collections plus the exact zero-count audit metadata and trusted session/device attribution.
- Updated `docs/security/audit-operation-branch-coverage.md` with the precise branch evidence and its limitation. No catalog operation was promoted from pending; this does not prove authorization denial, invalid route input, retries, or all other branches.
- No local tests are claimed. The exact new HEAD must pass the full PR CI before this evidence is accepted.


### 2026-12-27：管理员版本变更目标不存在时缺少失败审计（实现缺口）

- 最新提交 `d6fd39472294856859c8a8a6541a1d7b0e333625` 的 PR CI run `51973532607` 已全部通过：Typecheck、TypeScript安全策略、审计metadata/catalog门禁、Drizzle生命周期与空库基线、审计表ACL、无物理外键/用户Trigger检查、Unit/PostgreSQL集成测试、Next.js production build 均 success。
- 复核 `app/api/admin/annual-schedules/[id]/route.ts`、`app/api/admin/holiday-rules/[id]/route.ts` 及其领域服务发现：合法ADMIN对不存在目标执行PATCH/DELETE时，服务返回 `null`/`false`，路由返回404，但不会写入失败审计事件。
- 影响服务：`setAnnualScheduleActive`、`deleteAnnualSchedule`、`setStatutoryRuleActive`、`deleteStatutoryRuleSet`。这违反受保护操作必须覆盖失败结果的全系统审计完整性目标；目前按实现缺口登记，不能仅通过增加测试来合理化“无事件”。
- 后续需先扩展严格审计事件契约，定义失败事件、固定reason code、operation key、资源类型/标识策略、可信actor/session/device和result语义；再在业务事务确认not-found后，以独立事务持久化失败事件。失败事件写入失败必须显式失败关闭，不能静默返回404。
- 后续增加四个服务的PostgreSQL目标不存在事件断言、失败事件INSERT故障注入、并发删除/目标消失竞态覆盖。未经这些测试，不将对应catalog operation标记为verified。
- PR #72继续Open / Draft / Unmerged；Stage 4和全系统审计完整性发布门槛保持进行中。


### 2026-12-27：扩展复核 Calendar 变更拒绝/目标缺失审计缺口

- 在年度安排/法定规则四个版本变更入口之外，继续检查 `lib/calendar-drizzle.ts`，发现相同模式存在于 CustomFestival 与 ChinaFestival：
  - CustomFestival PATCH 对缺失用户、缺失目标、错误owner/scope及合并后输入校验失败返回typed outcome，但不写失败/拒绝审计。
  - CustomFestival DELETE 对缺失用户、缺失目标、错误owner/scope或删除影响行数为零返回false，不写失败/拒绝审计。
  - ChinaFestival PATCH、启停、DELETE 对缺失或非CN目标返回null/false，不写失败审计。
  - AnnualSchedule / StatutoryRuleSet启停、删除同样存在目标缺失无失败审计。
- 这些服务目前只在成功分支追加成功事件。对于故意隐藏的跨owner/scope资源，必须继续保持外部404/统一响应，不能通过审计修复引入资源枚举；内部事件使用有限reason code和最小化资源信息。
- 已扩展 `docs/security/audit-operation-branch-coverage.md` 记录上述范围与实现顺序：统一严格的rejected-operation事件合同、typed内部结果、成功事务原子审计、拒绝结果独立事务追加、审计写入失败fail closed，以及逐操作PostgreSQL负向/竞态测试。
- 目前只完成缺口发现和文档化，尚未实现失败事件类型/metadata schema/写入器，也没有把任何outcome coverage标为verified。后续优先设计并实现统一事件合同，避免每个服务各自发明失败日志。


### 2026-12-27：全局统一授权审计执行管线与多阶段授权规范确认

- 用户明确同意将“统一授权审计执行管线（Authorization & Audit Execution Pipeline）”与“策略驱动的多阶段授权执行框架（Policy-driven Multi-stage Authorization Execution Framework）”纳入全局强制架构规范，适用于 SSO、Calendar、所有现有模块和未来模块；不得因对话上下文切换、仓库拆分或技术栈替换而偏移。
- 新增 `docs/architecture/unified-authorization-audit-execution.md`，定义统一 PEP、Operation Catalog、AuthorizationIntent、PREPARE/RECHECK/STEP_UP/DUAL_APPROVAL/CONTEXT_RECHECK/TIME_DELAYED_COMMIT/COMMIT/EXECUTE 阶段、COMMIT_GRANTED 最终执行许可、Execution Fence、跨库 Outbox/Receipt、审计和 CI 发布门槛。
- 同步更新 SSO 授权架构与审计账本规范。框架支持 DUAL_APPROVAL，但明确不擅自改变既有产品决定：管理员直接管理操作仍为单人执行；用户角色/权限申请由一名有权管理员审批，申请人不得自批。未来只有显式批准的操作策略才可启用独立双人审批。
- 核心安全边界：PREPARE 不执行受保护变更；高风险多阶段操作只有最终 COMMIT_GRANTED 才能执行；许可绑定主体、会话/设备、应用、tenant、operationKey、资源摘要、授权/策略/manifest 版本和期限，并防重放、并发双消费和撤权竞态。
- **状态区分**：本轮完成的是全局设计规范与文档约束，不代表统一 PEP SDK、AuthorizationIntent 运行时、跨库 Receipt/Outbox 协调或新增 CI 状态机门禁已经实现。现有分散审计调用和 Calendar rejected-operation 缺口仍是待迁移/修复事项；全系统审计完整性发布门槛继续未关闭。
- 后续实施顺序：定义 Contract/状态机和 Catalog 扩展 → 统一 PEP SDK/Adapter → Intent/Fence/Receipt → 统一审计与Outbox → Calendar 首个迁移模块 → SSO 和其他入口迁移 → CI 全矩阵验收。


### 2026-12-27：规范索引与文档治理实施批次（已提交，PR CI 通过）

- 本批按用户批准创建全局架构规范唯一索引、全局决策登记册、全局工程质量规范、全局数据库/API契约规范、研发交付规范、产品决策登记册和文档权威/冲突解决规范。
- 将 TypeScript strict/no-any/Zod、ESLint/Prettier、Unit/Integration/E2E 100%目标、事务内禁止外部网络、数据库测试默认事务回滚及例外登记纳入全局规范。
- 将 Node.js 24、PostgreSQL 16 Alpine、Push/PR reusable workflow 单次执行、CI只读、助手控制提交、不使用 ZIP、本地不依赖 Docker Compose、技术验证阶段禁用常规 OCI build/release 纳入研发交付规范。
- 将 Drizzle + drizzle-zod 唯一权威、历史 Prisma 只读归档、API/DB/DTO 分层和数据库测试回滚默认策略纳入全局数据库/API契约规范。
- 修正 Monorepo、SSO ER、PostgreSQL、测试、CI/CD、Serverless、README、旧盘点和 3A 计划中的过时 Prisma/OCI/侵入式审计说明；历史事实保留并明确标注为快照。
- 本批规范与文档修正已提交：`a13f2bf8761ee1d8e27fc2518e307d5c38e6be44`（规范文件、README、AGENTS 与主工作流整理）；随后发现 Push workflow 原文件仍残留 tag/OCI jobs，已由 `f15fcf6eb33b6f5f0b50ba02cd8adedbd643c7e5` 移除所有常规 Push/Tag OCI 构建/发布路径。
- Push run `51981376551` success：检测到 PR #72 已开放，因此共享质量门禁按设计 skip；PR run `51981382996` 对精确 HEAD `f15fcf6...` 全部通过，包括 Typecheck、TS安全策略、审计metadata/catalog、Drizzle生命周期/空库baseline/迁移回滚、ACL、无物理FK/Trigger、Unit/PostgreSQL integration、Next.js production build。
- PR Agent Review run `51981382964` skipped，符合当前 PR-Agent 暂停决策。PR #72 仍为 Open / Draft / Unmerged。
- **规范状态**：APPROVED + DOCUMENTED；实现状态仍按决策登记册分别跟踪，不能因文档整理自动升级。100%覆盖硬阈值、全局ESLint/Prettier、全量E2E、统一PEP运行时和审计完整性仍未完成。


## 2026-12-27 — Platform Governance & Closure 工作包启动

- 用户批准集中治理：冻结权威规范、旧文档治理、建立规范—代码—测试—CI—SHA 追踪矩阵、补齐硬门禁、分批代码整改。
- 基线分支：feat/opaque-rfc9807-prototype；基线 SHA：1cd43abf86221c1d04d4120f767471ece85d26a3。
- 新增 PLATFORM-REQUIREMENTS-TRACEABILITY.md，分配 GOV-* Requirement ID；未核验的实现/测试/CI/SHA 明确保持 PENDING。
- 新增 PLATFORM-GOVERNANCE-CLOSURE.md，拆分 G0–G4 治理阶段。
- PR #72 必须保持 Open / Draft / Unmerged。
- 不宣称全仓文档冲突已清理、硬门禁已完成或 PEP 运行时已实现。


## 2026-12-27 — Platform Governance 文档治理与首次门禁反馈

- 新增 `docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md`，分配 GOV-* Requirement ID，并把主要数据库、审计、PEP、质量、交付要求映射到代码/测试/CI；未核验的路径和证据保持 PENDING。
- 新增 `docs/architecture/PLATFORM-GOVERNANCE-CLOSURE.md`，建立 G0–G4 工作包阶段。
- 更新全局规范索引、决策登记册（ADR-025/026）和本台账，确定规范唯一入口、追踪矩阵和硬门禁工作包。
- 修订 PostgreSQL 数据库规范、Monorepo 测试策略、SSO 授权规范、Resource Manifest/RBAC、SSO ER、Monorepo 平台架构、部署/运行时规范，移除旧 Draft 状态或将其改为已批准目标设计但明确实现未完成。
- 将旧 Prisma 单体盘点、旧逻辑引用清单、旧测试迁移基线、旧架构审查、旧 OPAQUE 原型记录、旧数据所有权快照标记为 HISTORICAL / SUPERSEDED；历史事实保留。
- 将过时 Prisma CLI 示例替换为 Drizzle 生命周期命令；修正旧复合物理外键措辞为逻辑引用校验；修正子应用私有 Audit Writer 表述为统一 PEP/审计管线 + 本地 Outbox + 中央接收路径。
- 更新 `AGENTS.md` 和 README 的规范入口指引；修正邮件配置文档为腾讯企业邮箱 SMTP 当前批准方向。
- 新增 `scripts/check-document-governance.mjs` 和 `pnpm docs:check-governance`，接入 `.github/workflows/ci-checks.yml`。首次 PR CI Run `51983858008` 在文档门禁失败，发现 9 处旧 Prisma 运行指令/关系模式/当前技术栈误述；没有跳过门禁，已修订对应文件。后续确切 SHA 的 CI 结果待确认。
- 代码尚未开始 Calendar rejected-operation 实现；仍以其为下一代码整改优先项。PR #72 保持 Open / Draft / Unmerged。


## 2026-12-27 — 文档治理门禁反馈与审计目录联动修复

- 提交 `7202706beffe115424284408ca03598813dd2900`：修正 PostgreSQL 开发规范中对旧 Schema Push 命令的否定性说明，避免被误判为可执行旧命令；从密钥管理操作示例删除旧 ORM 代码生成命令。
- PR CI Run `51985463251` / job `160731389981` 的文档治理 step 9 已通过，证明上述两处扫描失败已修复；该 run 随后在审计操作目录检查失败，原因是新建只读脚本 `scripts/check-document-governance.mjs` 尚未登记在 `config/audit-operation-catalog.json` 的 maintenanceScripts 清单。
- 该脚本只读取仓库 Markdown 并执行 CI 规则检查，不访问或修改受保护业务数据；本轮将按 repository-validation / read-only / auditRequired=false 登记，保留维护脚本完整盘点门禁，不降低审计要求。
- 同步增强追踪矩阵，为每条 GOV Requirement ID 增加 ADR 决策来源映射；ADR 关联只表示决策来源，不将 APPROVED/DOCUMENTED 误记为 IMPLEMENTED 或 CI_VERIFIED。
- 当前分支基于 `7202706beffe115424284408ca03598813dd2900`；PR #72 仍 Open / Draft / Unmerged。下一步重新执行完整 PR CI，并根据后续失败继续修复。

### 2026-12-27：Calendar 年度安排/法定规则拒绝审计第一批实现（待 CI 验收）

- 上一批治理 CI Run `51986729550` 对精确提交 `334fb56b2b095f68d68c094ab88a15b1da5e30c5` 全部通过：追踪矩阵校验、文档治理、TypeScript安全策略、审计metadata/catalog、Drizzle生命周期/空库基线/部署幂等性、ACL、无物理FK/Trigger、Unit/PostgreSQL integration和Next.js production build均成功。
- 为 Calendar 年度安排与法定规则的PATCH启停、DELETE目标缺失分支增加统一拒绝事件 `CALENDAR_OPERATION_REJECTED`；元数据只允许资源类型与封闭reason code，禁止写入资源ID和请求体。
- 四个服务在业务事务返回not-found/并发影响行数为零后，使用独立事务追加FAILURE事件；事件写入失败向调用方传播，保持fail-closed。成功业务变更与成功审计仍在同一事务。
- 启用版本时若目标在更新阶段消失，先抛出内部竞态哨兵以回滚同事务内此前对其他版本的停用，再独立写入失败事件，避免部分状态提交。
- 新增四个操作的PostgreSQL集成测试，断言operation key、reason、actor/session/device、无资源ID，以及审计写入失败时fail-closed。
- 本批代码和测试提交后，必须以PR CI为准；尚未验收前不标记G4子任务完成，不把这些操作的outcome coverage提升为verified。
- 后续仍需覆盖Calendar CustomFestival/ChinaFestival拒绝分支、隐藏scope/owner场景、竞态与重试矩阵，再推进统一PEP运行时。

### 2026-12-27：G0–G2 文档治理收敛与 G3 CI 基础门禁

- G0/G1/G2 治理批次提交：`513c9ca34941e5e8269425f43a0337978fe1a619`；修复失效相对链接与矩阵待建路径判定后，`f45a7f2c4cde0a03c813c81ab1441d958a244a85` 的 PR Run `51990008432` 全量成功（文档治理、生命周期登记、追踪矩阵、事务网络边界、TypeScript、安全策略、Drizzle 空库/部署、PostgreSQL ACL/静态策略、Unit/Integration、Next.js build）。
- 历史文档直接替代链接强化：提交 `d06d990514ea060045547be46487195dd118d232`；PR Run `51990518796` 成功。文档登记册覆盖 51 份 Markdown：17 AUTHORITATIVE、22 ACTIVE、11 HISTORICAL_SUPERSEDED、1 EXECUTION_LEDGER；所有历史文档要求顶部标记和至少一条直接替代规范链接。
- G0/G1/G2 的机器门禁已接入 CI：canonical Draft/过时 Prisma/本地 Markdown 链接、文档登记册全覆盖/历史链接、GOV ID/ADR/路径/状态/证据声明。
- G3 新增 TypeScript AST 事务网络调用扫描，覆盖 TypeScript/JavaScript 源文件和直接 HTTP/SMTP 常见调用；该检查在 PR Run `51990518796` 通过。它不能证明间接调用、动态派发或所有第三方 SDK 调用无网络副作用，仍需架构审查。
- G3 下一批新增 PR 模板和非 Draft PR 测试层映射门禁；当前提交的 CI 待验收。100% Unit/Integration/E2E 覆盖率、PEP/AuthorizationIntent/Execution Fence 运行时、全量审计 outcome 和 Outbox/Receipt 仍未完成，不能标记 G3 完成。
- 按用户优先级，暂停扩展 G4 业务代码，先继续收敛 G0–G3；PR #72 保持 Open/Draft/Unmerged。

### 2026-12-27：G3 Operation Catalog 增量审查与首个 100% 覆盖率门禁（待 CI）

- 前一批 `c26687f2708eceaddd95982327a6f15e1f641815` 的 PR Run `51991167974` 全量成功：新增 PR 测试层映射门禁、Unit/PostgreSQL integration、审计ACL清理和Next.js生产构建均通过。
- 新增 `lib/security/audit-operation-change-review.mjs`：对修改的API路由强制要求更新 Operation Catalog，并为每个HTTP method/route记录 `audit-impact` 或 `no-audit-impact`、具体理由、覆盖全部operationKey（如有审计影响）及tests/证据。
- 新增 `scripts/check-audit-operation-catalog-diff.mjs`：基于PR base/head不可变SHA检查增量API路由；Draft阶段延后，非Draft必须执行。共享CI checkout改为fetch-depth 0以保证三点diff可用。新增脚本登记为repository-validation/read-only。
- 新增纯函数单元测试覆盖正常审查、无审计影响、缺少Catalog更新、缺失操作、缺失审查/理由/测试、错误operationKey和不完整映射。
- 使用Node 24.24内置测试覆盖率，为该治理关键模块建立line/branch/function 100%硬门禁；这是首个可执行覆盖率切片，不代表整个Unit suite或Integration/E2E达到100%。
- 新增PR模板要求为每个变更API route提供Catalog changeReviews证据。当前分支仍为Draft，因此PR增量检查在Draft期间按规则跳过；转为Ready后强制执行。
- 本批 commit SHA 与 PR CI run 待补充；失败时先修复，不扩大到G4业务代码。
- 首次 PR CI Run `51992159696` 已验证增量审查脚本通过，但治理覆盖率测试文件有一处括号语法错误，导致 Node test runner 在收集阶段退出；已修复测试文件，保持100%阈值不变，等待下一轮 CI。

- 第二轮 PR CI Run `51992357741` 中，增量审查脚本通过；治理策略测试 15/15 通过，但 Node 覆盖报告显示 line 100%、function 100%、branch 93.02%，因此100%分支门禁正确阻断。新增无关route/review匹配与缺省reviewedOperationKeys分支测试，不降低阈值，等待复验。

- 第三轮 PR CI Run `51992572483` 中，增量审查门禁通过，治理策略测试17/17通过；line/function 100%，branch 95.65%。剩余分支为Catalog缺省 `entries` / `changeReviews` 时的nullish fallback，已补充缺省集合测试，继续保持全部100%阈值。


### 2026-12-27：GOV-GOVERNANCE-001 用户需求受理与文档优先治理规则（G0–G2 文档基线已建立，G3 待实现）

- 用户明确要求：以后提出任何新项目要求，助手必须提醒是否纳入全局规范；确认纳入后自动补齐 G0–G3；先文档、后代码；该流程自身也作为全局硬性规定，不得因对话上下文切换而偏移。
- G0：新增权威规范 `docs/architecture/requirement-intake-and-governance-lifecycle.md`；全局索引新增入口；ADR-027 记录用户批准决策。
- G1：文档登记册将新规范登记为 AUTHORITATIVE；更新 AGENTS.md、PR 模板和治理闭环。旧文档语义冲突抽查仍按持续治理要求执行。
- G2：新增唯一要求 ID `GOV-GOVERNANCE-001`，映射 ADR-027、权威规范、计划检查器/测试/CI；无实现和CI证据的部分明确 PENDING。
- G3：待实现PR需求受理声明校验、GOV/ADR/registry/matrix一致性校验、规范文档提交先于业务实现的提交序检查，并为检查器建立负向测试和自身覆盖率门禁。
- 顺序约束：本批只建立并提交规范文档基线；G3治理检查器作为下一阶段独立代码提交。受治理的业务功能不得先于G0–G3完成。

### 2026-12-27：GOV-GOVERNANCE-001 的 G3 自动门禁实现（CI 待验收）

- 新增 `scripts/lib/requirement-governance-policy.mjs` 和 `scripts/check-requirement-governance-order.mjs`。
- PR 必须声明是否存在新用户要求、用户是否批准全局范围、GOV ID、ADR、权威规范文件、文档基线提交 SHA、实现提交 SHA；无新增要求或局部要求必须给出具体理由。
- 对全局要求，检查唯一 GOV/ADR 格式、ADR 登记、GOV→ADR 追踪、权威文档 AUTHORITATIVE 登记、全局索引/ADR/traceability/registry/AGENTS 基线变更，以及文档基线提交必须严格早于业务实现提交；同一提交混入文档和业务实现会失败。
- PR 模板新增强制需求受理区；共享 CI 增加需求治理检查和策略模块 line/branch/function 100% 覆盖率门禁。
- 新增 `tests/requirement-governance-policy.test.mjs` 覆盖正常流程、局部/非新需求、缺少声明、GOV/ADR无效、文档登记缺失、矩阵映射缺失、缺少完整文档基线、实现先于文档、同提交混合、SHA不符和未声明实现提交等负向路径。
- 本批只实现治理检查器与CI门禁，不提前扩展业务代码；首轮CI及真实非Draft PR路径尚待验收。


### 2026-12-27：GOV-GOVERNANCE-001 首轮 CI 修复

**开始时基线**
- Branch：`feat/opaque-rfc9807-prototype`
- HEAD：`dbed159e137b71341185d78ab4c5b411f044f848`
- PR #72：Open / Draft / Unmerged；保持不变。
- 首轮 CI：run `51994087059`，失败于 `governance:test-requirement-policy`。

**本轮核查**
- 失败原因已从 GitHub Actions job log 确认：`tests/requirement-governance-policy.test.mjs` 中“accepts a justified local requirement without globalizing it”测试的对象字面量少一个右花括号，Node.js 在加载测试文件时抛出 SyntaxError。
- 由于测试文件未能解析，覆盖率报告为 0%；这不是实际业务分支覆盖不足，不得通过降低 100% 覆盖率门槛解决。
- PostgreSQL 服务仍使用 PostgreSQL 16 Alpine；本次失败与数据库无关。
- 新增的 PR Draft 延迟校验步骤均按预期 defer；PR #72 不会因此被转为 Ready。

**本轮修复**
- 修复上述测试用例语法，保留全部 100% statements/branches/functions 覆盖率门槛。
- 下一步提交后以新 HEAD 的 Push/PR CI 结果为准；在 CI 通过前，GOV-GOVERNANCE-001 的 G3 状态仍为待验证。

**尚未完成**
- 本次修复提交的 SHA 与新 CI run 尚待回填。
- 非 Draft PR 路径仍需通过独立测试/受控验证确认，不能将 Draft defer 误报为强制门禁已实测通过。


### 2026-12-27：GOV-GOVERNANCE-001 分支覆盖率补齐

- 修复后的首轮 PR CI run `51994507906` 已执行完整测试文件：19/19 tests passed；语句覆盖率 100%、函数覆盖率 100%，但分支覆盖率仅 89.71%，未满足强制 100% 门槛。
- 失败不是实现回归；报告说明新增测试还未覆盖部分短路/缺失字段分支。
- 本轮扩充边界用例：无效声明枚举、非字符串理由、缺失 GOV/ADR、无效 authority document 类型/扩展名、registry/decision register/traceability 缺失、无源代码路径、空白/非字符串 implementation commit 声明等。
- 保留 lines/branches/functions 全部 100% 的 CI 阈值；本轮新增测试仍待 CI 复核。


### 2026-12-27：GOV-GOVERNANCE-001 分支覆盖率最后一项补齐

- 第二轮 PR CI run `51994743788` 中 30/30 tests passed，语句覆盖率 100%、函数覆盖率 100%，分支覆盖率提升至 98.70%。
- 剩余未覆盖分支定位于完整 governance baseline commit 判断的第二个条件：提交包含全部强制治理基线文件、但未包含本次 authoritative document。
- 已补充该边界测试，验证不能把“治理基线齐全但权威规范文件不在同一提交”的提交误判为合格文档基线。
- 100% line/branch/function 阈值保持不变；等待下一轮 CI 验收。


### 2026-12-27：GOV-GOVERNANCE-001 最后一个注册表匹配分支

- PR CI run `51994952749` 执行 31/31 tests，语句/函数覆盖率 100%，分支覆盖率仍为 98.70%。
- 补查发现测试已覆盖注册文档匹配成功、匹配后状态错误、registry/documents 缺失，但未覆盖 documents 列表非空而路径完全不匹配时的 `find()` false 分支。
- 新增路径不匹配用例，验证同为 AUTHORITATIVE 的其他文档不能替代 PR 声明的权威文档。
- 下一轮 CI 将确认分支覆盖率是否达到 100%；门槛不变。


### 2026-12-27：GOV-GOVERNANCE-001 空提交集合边界

- PR CI run `51995145522` 执行 32/32 tests，分支覆盖率仍为 98.70%；此前补充的 registry path mismatch 测试未改变报告百分比。
- 继续补充 PR 尚无 commits 的空集合场景，覆盖 commit 扫描循环的零次迭代、无文档基线和无业务实现的组合；不放宽门槛。
- 如果下一轮仍未达到 100%，将改为通过 CI 暴露精确 V8 branch range，而不是继续猜测。


### 2026-12-27：GOV-GOVERNANCE-001 实现文件识别矩阵

- PR CI run `51995404426` 执行 33/33 tests，但覆盖率仍为 98.70%；空 commits 场景没有改变分支百分比。
- 为避免只验证 `app/` 入口，新增所有 implementation roots（apps/packages/lib/src/components/drizzle/db）及 TS/TSX/JS/JSX/MJS/CJS/SQL 扩展名的组合测试。
- 该测试同时验证多个 implementation commits 必须逐一声明，防止门禁只识别首个实现提交。
- 下一轮以实际覆盖率为准；不降低 100% 门槛。


### 2026-12-27：GOV-GOVERNANCE-001 文档基线 SHA 声明强化（CI 待复验）

- PR CI run `51995645563` 的 34/34 策略测试通过，line/function 为 100%，branch 为 98.72%；门禁仍失败，未降低阈值。
- 对照策略源码定位到文档基线 SHA 条件的短路分支：空字符串会跳过一致性检查，且 PR 模板要求提供 SHA，但检查器没有明确拒绝空值。
- 修复为强制要求非空文档基线 SHA，并增加负向测试；保持 GOV/ADR、文档先行和 100% 覆盖率规则。
- 本修复提交及 CI 结果待回填；PR #72 保持 Open / Draft / Unmerged。


### 2026-12-27：ADR-028 十阶段逐阶段 G0–G4 严格顺序治理（G0/G1 文档基线）

- 用户明确批准：十阶段按 1→10 顺序逐项完成；每阶段必须按 G0→G1→G2→G3→G4 依次闭环，不得跳跃执行。
- G0 已冻结：阶段 1–10 严格顺序；前一阶段 CLOSED 前不得开始下一阶段 G0；每阶段独立治理；WP0 是阶段 1 先决工作包而非第十一阶段；既有后续实现保留但必须在轮到时重新核验证据，不构成跳阶段依据。
- G1 文档基线本批更新：新增 `docs/architecture/ten-stage-g0-g4-governance.md` 和独立 ADR `docs/architecture/ADR-028-ten-stage-g0-g4-sequential-governance.md`；更新全局规范索引、决策登记册、文档生命周期登记册、AGENTS.md、研发交付规范、治理闭环和本执行台账。
- 当前状态：G0 COMPLETE；G1 文档基线已提交，文档治理 CI 验证待完成；G2 尚未开始；G3 尚未开始；G4 不得提前开始。
- 新顺序下，现有 WP0 尚有未完成盘点项，因此它是当前唯一允许推进的前置工作包；阶段 1–10 现有状态需在后续阶段逐一重新映射，不能凭历史台账直接关闭。
- 既有 PR #72 仍 Open / Draft / Unmerged；不改变其状态。当前 HEAD 的 PR CI run `52036602500` 失败于 `governance:test-requirement-policy`：line/function 100%，branch 98.75%，低于100%门槛；该失败属于既有 GOV-GOVERNANCE-001 G3 检查器覆盖率，不是 ADR-028 的 G1 文档验证。未降低门槛。


- 用户补充澄清：ADR-028 是对现有治理规范的明确补充，不是平行治理体系。现有 G0–G4 生命周期、GOV ID、中央追踪矩阵、CI workflow、审批机制和执行台账保持唯一权威；十阶段只增加阶段级范围与证据映射。该澄清纳入 G1 文档基线修订，G2 尚未开始。


### 2026-12-27：GOV-GOVERNANCE-002 每次继续汇报十阶段 × G0–G4 矩阵

- 用户明确确认：以后每次继续项目，必须完整报告并更新十阶段 × G0–G4 的 50 个单元，逐项显示状态、证据、阻塞/待办和下一步。
- 本要求作为 ADR-028 对现有治理体系的补充，复用 `PLATFORM-REQUIREMENTS-TRACEABILITY.md` 与本执行台账；不创建第二套矩阵、状态库、报告流程或 GOV ID 命名空间。
- G0：用户批准，范围与报告字段已冻结。
- G1：本轮文档基线正在提交，涉及十阶段规范、ADR-028、全局索引、决策登记册、文档登记册、AGENTS、治理闭环、中央矩阵和执行台账。
- G2：50 个单元已按 10 阶段 × 5 环节登记；WP0 为 IN_PROGRESS；阶段 1–10 的 50 个单元当前均 NOT_STARTED，原因是 WP0 尚未关闭。
- G3：现有矩阵检查器需扩展 50 单元完整性、唯一性、状态合法性和顺序约束；尚未实施。
- G4：尚未开始；每次继续时将根据最新 Git/CI 证据更新现有矩阵与台账。
- 当前 CI：PR run `52037674361` / job `160898834615` failed；36/36 策略测试通过，但 `scripts/lib/requirement-governance-policy.mjs` 分支覆盖率 98.75%，低于 100%；其余 typecheck、Drizzle、PostgreSQL tests、build 被前置门禁跳过。未降低阈值。
- PR #72 继续保持 Open / Draft / Unmerged；当前 branch HEAD 为 `dd1c86b1d347f1f0d2cfb21d544a5679cc55357a`。


### 2026-12-27：WP0 测试/API/Server Component/SQL 初步审查与矩阵下一步字段

- PR CI Run `52040501679` 在 SHA `a6c66aaf3f9f40fdf95854809b9310076bcd6770` 通过；Typecheck、PostgreSQL tests、build 全部 success。PR #72 仍 Open / Draft / Unmerged。
- 当前测试资产为 52 个 test/spec，其中 27 个 `.integration.test.ts`；另有 3 个 helper。逐文件静态检查已完成初筛，但 setup/teardown、所有 fixture 分支和跨连接/并发语义的人工核验仍未关闭。
- 已核验 `withRollbackTransaction` 通过外层事务 + sentinel exception 回滚；文档明确排除跨连接并发、锁等待、提交可见性和独立 HTTP 进程场景。候选例外包括真实 HTTP OPAQUE 测试、提交后由 `deleteUserFixtures` 清理的测试、以及个别直接 DB fixture/cleanup 路径；须逐项登记，不得把所有 integration tests 一概宣称已自动回滚。
- `run-integration-tests.mjs` 顺序执行根目录 `.integration.test.ts` 并运行 audit-trigger cleanup；仍需验证 cleanup 失败与 test failure 的组合退出语义、触发器安装/清理路径和隔离 DB 配置。
- 31 个 API Route Handler 的路径与导出方法已初步映射（39 个导出方法）。账户/设备/OPAQUE 注册及 Calendar 写入入口普遍使用 session context；公共认证/恢复入口依赖 Zod、限流、一次性 token/challenge 或协议证明。管理 API 仍有直接 `role === ADMIN` 检查，尚非统一 PEP；作为安全边界候选风险登记，WP0 只盘点不提前改造。
- 部分路由文件未出现直接 operationKey/audit 调用（包括 logout、部分 admin/recovery routes）；必须继续追踪到 service 层确认审计是否可靠写入，不能仅凭 route 文件缺少字符串判定缺失。
- Server Component 初审已核验 13 个 page/layout 入口（含根 layout）；根 layout 获取当前用户并传给 SiteHeader，Calendar 页面同时依赖 SSO session context 与 Calendar Drizzle 数据；管理员页面仍以角色快照控制跳转。未发现 page 文件中的 `use server` 声明；全仓 Server Action/动态导入扫描仍待完成。
- SQL 初审：2 个 Drizzle SQL migrations；首个 baseline 建立 24 张表，未包含 FK/REFERENCES/trigger；第二个 ACL migration 以 `calendar_migrator` 执行并单独限制 AuthAuditEvent runtime 权限。28 个历史 Prisma SQL migrations 包含历史 FK；归档中存在曾创建、后续删除的 recovery owner trigger，均不得重放。逐文件字段级/跨域依赖复核仍待完成。
- 中央矩阵 50 个单元保持 NOT_STARTED；本轮为每个单元补充独立“下一步”字段，满足每次继续逐项报告状态、证据/阻塞和下一步的要求。
- WP0 仍未关闭；当前仅完成静态盘点和初步分类，不开始 Monorepo workspace 迁移或阶段 1 G0。


### 2026-12-27：矩阵逐项下一步门禁完成与 WP0 深化盘点

- 最新 SHA `52610677b00e9fe3b9e717656d1eaa7364f046e5`；PR CI Run `52041974198` success，Push CI Run `52041968502` success；PR #72 仍 Open / Draft / Unmerged。
- 现有中央矩阵 50 个阶段治理单元均包含状态、当前证据/阻塞/待办和独立下一步字段；`stage-progress-matrix-policy.mjs` 的 14 项测试通过，lines/branches/functions 覆盖率均 100%，并纳入现有 Shared CI 与 test:unit。
- WP0 当前快照：31 个 API Route Handler、39 个 HTTP 方法、52 个 test/spec（27 integration）、3 个 helper、13 个 page/layout、2 个 Drizzle SQL migrations、28 个历史 Prisma SQL migrations、43 个脚本、4 个 workflow、23 个 .env.example 变量；pnpm workspace 尚不存在。
- Audit Operation Catalog 已覆盖 31 个 API route path / 39 个 operation entries；另有 9 个 Server Component read entries 和 43 个 maintenance script entries。39 个 API operation 与 9 个 Server Component read 的 outcomeCoverageStatus 当前均为 pending；主要操作键和基础事件已登记不代表成功/拒绝/失败/回滚/重试全分支验收完成。
- 测试生命周期初审：默认外层事务回滚 helper 已识别；真实 HTTP/跨连接、提交式 fixture 和显式 cleanup 需逐项登记为测试例外。当前仍未完成所有 52 个文件的完整语义审查。
- 生产部署盘点识别到 Stage 10 待修复项：Ubuntu deploy/Compose 仍按单一 `calendar_user` / `DATABASE_URL` 配置；缺少 `MIGRATION_DATABASE_URL`、`DATABASE_ENVIRONMENT`、`DATABASE_ADMIN_URL` 和 calendar_runtime/calendar_migrator role provisioning；而当前 Drizzle deploy guard 要求显式双身份与环境。Compose 也未传递 SMTP、AUTH_KEY_FILE、APP_URL、可信代理头等变量。该问题已归入阶段 10 候选验收，不在 WP0 阶段提前实施部署改造。
- WP0 仍未关闭：测试语义审查、API 方法/对象/字段授权与 PEP 映射、Server Component 依赖图、Migration/原生 SQL 跨域映射、环境变量/package/部署资产所有权表仍待完成。阶段 1–10 的 50 个治理单元保持 NOT_STARTED。


### 2026-12-27：WP0 测试事务边界与 Operation Catalog 语义复核

- 最新 SHA `ab55c65f38dbd3a3f2fa4fb6918ea02be7f31fe3`；PR CI Run `52042498153` success；Push CI Run `52042492926` success。PR #72 保持 Open / Draft / Unmerged。
- 测试生命周期初审已细化：27 个 integration tests 中 24 个调用 `withRollbackTransaction`，3 个不调用；其中 OPAQUE HTTP 测试跨独立 Next.js 进程/连接，OPAQUE login completion 使用提交式 fixture，OPAQUE protocol 测试不访问数据库。
- 另有 9 个 integration tests 在回滚包装内外直接使用全局 `db`；必须逐个确认这些写入是否属于传入 tx，不能因调用了 rollback helper 就假设全文件都回滚。测试 helper 只回滚传入的外层 transaction，不自动拦截全局 db 调用。
- `deleteUserFixtures` 在事务中按逻辑引用顺序删除 18 类 user-owned rows，但刻意不删除不可变 `AuthAuditEvent`。提交式/跨进程测试产生的审计事件可能留在测试 DB；CI 使用新建隔离 DB，持久本地 test DB 的累计与隔离策略仍需核验。
- 27 个 integration tests 未发现 `beforeEach/afterEach/beforeAll/afterAll` hooks；当前主要采用 per-test wrapper、committed fixture 和 finally cleanup。该静态事实不替代对每个 finally 分支、失败路径和临时文件/子进程回收的完整审查。
- Operation Catalog 复核：39 个 API operation entries 对应 31 个唯一 route path；39 项 `outcomeCoverageStatus` 全为 pending；9 项 Server Component read entries 也全部 pending；43 个 maintenance scripts 均有目录条目。目录存在/implementationStatus=verified 不等于 outcome coverage 已完成。
- 管理 API 仍存在直接 ADMIN role snapshot 检查，尚未完成统一 PEP 映射；部分 route 文件未显式写 audit operationKey，必须沿 service call chain 证明 audit outcome，不能仅以 route-level grep 判定。
- WP0 仍未关闭；当前下一步为核验 15 个 runtime shared-pool import 文件中是否有 DB 写入逃出 rollback wrapper，修复 integration runner 双失败退出码，并完成 31 routes 的主体/对象/字段/PEP/audit 映射。


### 2026-12-27：WP0 脚本、环境变量、package、CI 与部署资产集中审查

- 审查基线：f51da07cde83a287e923e0fbafcd336df1335f4c；该 SHA 的 PR CI run 52043238000 success，Push CI run 52043233622 success；PR #72 保持 Open / Draft / Unmerged。
- Git tree 重新核验为 575 entries；资产计数：31 API Route Handler、39 API HTTP operations、52 test/spec（27 integration）、3 helpers、13 page/layout、2 Drizzle SQL migrations、28 历史 Prisma SQL migrations、43 scripts、4 workflows、23 .env.example 变量。根包仍为 carve-time-calendar@1.0.0，未建立 pnpm workspace。
- 集中读取 43 个脚本、4 个 workflow、2 个 Drizzle migration、.env.example、Node 环境类型、Dockerfile、Compose、DB target guard、reset/seed/backup/restore/deploy/test runner。43 个 maintenance script 均在 Operation Catalog 登记，但登记不等于授权/审计/失败分支验收完成。
- 数据库目标 guard 证据：DATABASE_ENVIRONMENT 必须显式设置；运行时使用 calendar_runtime；迁移/reset 同时需要同一数据库上的 calendar_runtime 与 calendar_migrator。reset 需要目标数据库名二次确认并禁止 production；测试库必须 _test 且与 AUTH_PERSISTENCE_TEST_DATABASE_URL 完全一致。
- 新确认的 Stage 10 阻断：deploy-ubuntu.sh 首次部署调用 pnpm db:seed-admin，但 seed-admin 走普通 seed target guard，明确禁止 DATABASE_ENVIRONMENT=production。不得通过放宽通用 seed guard 规避；阶段 10 应设计独立、一次性、最小权限的管理员初始化流程。
- 部署链路既有不兼容仍成立：部署脚本默认 calendar_user 单一身份；Compose 未注入 MIGRATION_DATABASE_URL、DATABASE_ENVIRONMENT、SMTP、AUTH_KEY_FILE 等；当前 Drizzle deploy guard 要求双角色和显式环境。归属阶段 10，本轮只记录，不修改部署行为。
- 备份/恢复脚本已确认：备份为本地 gzip SQL；恢复会先删除 public schema 再导入。加密、异地副本、保留、完整性校验和恢复演练无验收证据。
- Integration runner 运行完测试后执行 audit-trigger cleanup；当测试与 cleanup 同时失败时，最终进程退出码由 cleanup 失败码覆盖，机器可见退出码不能同时表达两项失败。该项列为后续测试 runner 整改候选，需保留双失败诊断。
- Prisma 核验：根 package 没有 Prisma runtime/dev dependency；pnpm lockfile 的 Prisma 字符串来自 Drizzle ORM 可选 peer metadata，不是 Prisma Client 安装包。28 个历史 Prisma SQL migration 仅只读归档，并由 CI 完整性门禁校验。Drizzle baseline 24 张表、22 个 CHECK constraint、无 FK/REFERENCES/trigger 静态定义；CI 已通过空库 baseline、deploy 幂等性、ACL、无物理 FK/trigger 检查。
- WP0 当前状态仍为 IN_PROGRESS。剩余工作：逐一关闭测试文件事务归属/cleanup 例外；完成 39 API operation 与 9 Server Component read 的 outcome、对象/字段/租户权限及统一 PEP 证据；完成 RSC/Server Action/动态导入依赖图；完成每表/列/逻辑引用和 SSO/Calendar 所有权映射；补齐环境变量 owner/secret/runtime/CI 注入矩阵。阶段 1 G0 仍 NOT_STARTED，十阶段 50 个单元均 NOT_STARTED。


### 2026-12-27：WP0 测试层覆盖、API PEP 与 Drizzle 数据域归属复核

- 审查基线代码 SHA：f51da07cde83a287e923e0fbafcd336df1335f4c；对应 PR CI run 52043238000 与 Push CI run 52043233622 success。上一轮 WP0 文档提交 32b48f8d8661166a898dcca0a3a042c4bf693647 的 PR CI run 52044146206、Push CI run 52044141259 均 success。
- 测试资产复核：25 unit、27 PostgreSQL integration、0 E2E；无 Playwright/Cypress/WebDriver 资产和 E2E package script。整体 unit 100% statements/branches、integration 100% API/DB branches、E2E 100% business processes 目前没有整体门禁；CI 的 100% coverage 只覆盖三个治理策略模块。PR test mapping 是证据章节检查，Draft 阶段 defer，不是 E2E/coverage 执行。
- 27 个 integration files 已按运行时 import 与事务 wrapper 分类：24 个至少有 rollback-wrapped 路径，3 个不使用 wrapper（两个真实提交/HTTP DB 场景，一个纯协议）；15 个 runtime shared-pool imports、10 个 type-only DB imports。共享 pool 的 fixture/cleanup/并发写入仍须按用例确保没有绕过传入 transaction。install-audit-failure-trigger.ts 使用 before hook + migration role + advisory lock 安装临时触发器，测试 runner 结束后 cleanup；CI post-test no-trigger/ACL 检查通过。
- deleteUserFixtures 按逻辑引用顺序清理 18 类 user-owned rows，不删除不可变 AuthAuditEvent。CI 每轮 DB 为隔离 service；本地持久 test DB 可能积累审计事件，须按 disposable DB 使用。
- API 复核：31 route files / 39 HTTP operations；Catalog area 为 account 8、admin 10、authentication 16、calendar 5；39 API operation 与 9 Server Component read outcomeCoverageStatus 均 pending。6 个 admin route files 和 festivals route 的 ADMIN 分支直接检查角色快照；未找到可确认的统一运行时 PEP SDK/adapter。proxy.ts 仅执行 origin/CSRF、HTTPS redirect 和安全头，不构成 PEP。
- 输入验证复核：JSON body/query 普遍有 Zod request schema；avatar multipart 通过 parseAvatarFormData 手写字段和 File 类型检查，不是 Zod schema。drizzle-zod 已为 24 张表生成 72 个 Insert/Select/Update schema，但不能推导所有 API request DTO 都已使用表级 schema。
- 数据库归属初步分类：24 张表中 5 张属于 Calendar 业务域，19 张属于身份/认证/密钥/恢复/审计候选 SSO 域。Calendar 的 userId/importedById 为 User 主体逻辑引用；所有 Drizzle schema 未声明 .references() / relations()。AuthAuditEvent 仍在同库被 Calendar 业务读写；拆库后须走已批准的 Outbox/Receipt/恢复契约，不能依赖跨库事务。
- WP0 继续 IN_PROGRESS；剩余工作包括全部 52 test/spec 的副作用/业务断言审计、39 API operation 和 9 server read outcome 的成功/拒绝/失败/回滚/重试验证、PEP 入口映射、表/列/逻辑引用 ownership matrix、全量服务端依赖图、三层测试 coverage 计划与 Stage10 部署修复范围。阶段 1 G0 仍 NOT_STARTED，50 个治理单元均 NOT_STARTED。


### 2026-12-27：WP0 RSC / Client Component 边界与阶段发现分派

- 审查基线代码 SHA f51da07；最近两批 WP0 文档提交分别为 32b48f8d8661166a898dcca0a3a042c4bf693647 与 a7e9f72be48ac9fddaf88d62ceb8c7570d47ba32。后者 PR CI run 52044591124 success，Push CI run 52044584807 success。
- RSC/Client 边界静态复核：13 page/layout 中 12 Server + 1 Client；10 个 Client Components 没有直接导入 Drizzle client/session/PG server service；27 个 client fetch call sites 通过 API 路由与服务端交互。未发现 Server Action 文件、use server 指令或页面运行时动态 import；未发现显式 server-only import 标记。4 个 Server Components 直接导入 Drizzle client/schema；其余主要依赖 session 与 service/bootstrap。
- Client 侧共享模块初审：OPAQUE identifiers 为公开常量；device-enrollment-client 使用 WebCrypto + IndexedDB 保存不可导出的 P-256 设备私钥；calendar-studio 对 lib/calendar 的 import() 仅用于类型位置，不构成运行时动态导入。
- 新增 WP0 阶段发现归属表，把 workspace/Server-Client boundary、SSO identity/audit data ownership、无 FK、logical references、Drizzle/Prisma、SSO separation、Calendar、PEP、Admin、E2E/deploy/backup 分派至对应目标阶段。该分派只做依赖登记，不代表启动阶段 2–10；十阶段状态不变。
- WP0 仍 IN_PROGRESS。剩余重点为 52 test/spec 的完整副作用/业务断言审计、API operation outcome/PEP 和字段/对象范围、表/列/索引/逻辑引用矩阵、环境变量 secret owner/runtime injection、server-only 边界 CI 方案及所有未决项的阶段分派闭环。阶段 1 G0 仍 NOT_STARTED。


### 2026-12-27：WP0 全量测试资产文件级静态扫描与事务边界纠偏

- 当前 HEAD `43b03b916f15f788a8d3a684d256e0da6b564bca` 的 PR CI run `52045101414` success，Push CI run `52045097338` success；PR #72 保持 Open / Draft / Unmerged。
- 对 52 个 test/spec 文件完成文件级静态扫描：25 unit、27 PostgreSQL integration。明确区分 24 个至少包含 rollback-wrapped 路径的 integration files 与 3 个 non-wrapper 文件（2 个真实提交/HTTP DB 场景，1 个纯协议测试）。
- 修正之前“9 个直接全局 DB 使用文件”的旧统计：按非 type-only import 识别，实际有 15 个 integration files 引入共享 Drizzle pool；另有 10 个文件仅 type-import DB contract。共享 pool import 不代表所有 SQL 都逃出 rollback wrapper；下一步需按用例逐一核对 pool callsite 和 transaction 参数。
- 复核 `withRollbackTransaction`：外层事务 + sentinel rollback，嵌套 service transaction 使用 savepoint；不能用于真实跨连接并发/锁等待/提交可见性/独立 HTTP。
- 识别 runner 双失败状态覆盖问题：测试和 audit-trigger cleanup 同时失败时，cleanup 退出码覆盖 test 退出码。已记录为明确修复项，不降低测试门禁。
- 代表性集成断言已覆盖 API/领域结果、数据库状态、审计 metadata/operationKey、失败回滚和状态不变；仍不能证明 39 API operations、9 server reads 或全局三层 100% coverage 达标。
- WP0 仍 IN_PROGRESS；阶段 1 G0 与其余 49 个治理单元保持 NOT_STARTED。


### 2026-12-27：WP0 API Operation Catalog / 维护脚本 / 环境变量映射深化

- 精确 HEAD `8f81cb697dbda445e6016ee4bb808d68a61e5b40` 的 PR CI run `52045814888` success；Push CI run `52045810165` success。PR #72 保持 Open / Draft / Unmerged。
- 复核 39 个 API Catalog entries：account 8、admin 10、authentication 16、calendar 5；全部 implementationStatus=verified、operationKeyPersisted=true、auditRequired=true，但 outcomeCoverageStatus 仍全部 pending。9 个 Server Component reads 也全部 pending。
- 沿服务层确认 account avatar/devices、Calendar admin annual/statutory/ChinaFestival、CustomFestival、logout 和 device enrollment 等路径存在主审计写入；route 文件未直接出现审计字符串不等于 service 未审计。6 个 admin route files 的 10 个 operations 仍直接依赖 ADMIN role snapshot；未发现统一运行时 PEP adapter。
- 43 个 scripts 与 43 个 maintenance catalog entries 对齐；状态为 17 unverified、19 read-only、7 test-only。17 个未验证操作涵盖 backup/restore/deploy、role provisioning/reset、admin/reference/system seed、audit/database policy inspection、key/OPAQUE initialization与registry，必须补 operator identity 和可靠执行记录。
- 环境变量映射第一轮确认：.env.example 23 个变量；另有 8 个 operational-only/runtime variables；CI 双数据库角色注入已配置，但 Ubuntu deploy/Compose 仍是单角色 calendar_user / 单 DATABASE_URL，缺 migration URL、environment 和 SMTP/key runtime injection。该不兼容归阶段 10。
- WP0 仍 IN_PROGRESS；API outcome、PEP、维护脚本执行审计、变量 owner/secret classification、表列逻辑引用矩阵、全局测试覆盖率和部署闭环均未关闭。


### 2026-12-27：Integration runner 双失败退出语义实施契约冻结（文档先行）

- 文档基线父 SHA：`75ae6d9fdf119362500433c615a0d4a286e3e495`；本提交仅更新 WP0 盘点、执行台账和既有追踪矩阵，不修改运行时代码。
- 复核 `scripts/run-integration-tests.mjs`：test runner 与 audit-trigger cleanup 顺序执行；当前 cleanup 非零会覆盖 test runner 的退出状态。该缺陷已在 WP0 inventory 多处记录，本次将实施契约冻结为四种成功/失败组合均可明确判定，双失败必须保留两项诊断，spawn error 也必须非零。
- 下一批实施范围仅限 runner + 专项测试：以可注入/可替换的子进程执行器或等价纯函数方式验证 test/cleanup 退出组合；不触碰数据库事务 wrapper，不改必须真实提交/跨连接的并发和 HTTP fixture。
- 代码实施必须以本次文档提交为先行基线；随后单独提交实现与测试，执行现有 Shared CI。CI 通过后将 run/job/SHA 回填到本台账和中央矩阵。
- WP0 仍 IN_PROGRESS；测试生命周期域仍 PARTIAL；阶段 1 G0 与阶段 1–10 全部 50 个 G0–G4 单元仍 NOT_STARTED。


### 2026-12-27：WP0 runner 修复 CI 反馈与维护脚本目录同步

- 实现提交 `9355f1163a9a0fb90629e406df78b9e011b5089d` 的 PR CI run `52047151240` 失败；日志明确指出 `scripts/lib/integration-test-runner.mjs` 未登记在 Audit Operation Catalog 的 maintenanceScripts。失败发生在 `Enforce audit operation catalog coverage`，typecheck、文档治理、traceability、PR mapping、TypeScript safety 等此前步骤均通过；测试步骤因前置门禁失败而被跳过，不能将其称为测试失败。
- 根因是新增纯 helper 后未同步维护脚本 inventory。现已将该文件登记为 `policy-helper / read-only / auditRequired=false`，并同步将 scripts 与 maintenance catalog 统计从 43 更新为 44，read-only 数量从 19 更新为 20。
- 当前处理是补齐目录，不豁免检查、不降低门禁；下一步重跑完整 PR CI，并将 helper 的独立 spawn-error 组合测试纳入同一实现验收。
- WP0 仍 IN_PROGRESS；阶段 1 G0 和十阶段 50 个单元均 NOT_STARTED。


### 2026-12-27：WP0 runner CI 关闭、表所有权与环境变量矩阵第一轮批量完成

- PR #72 head `a74cb989988fbe8695faabe44c2056a2b638b682`；PR CI run `52047661012` success，Push workflow run `52047657173` success；PR 保持 Open / Draft / Unmerged。
- runner 修复验收：Unit + PostgreSQL integration tests success；post-test audit ACL / trigger cleanup success；Next.js production build success。此前 catalog inventory 缺项已补齐，44 scripts / 44 maintenance entries 全部对齐。
- 从 7 个 Drizzle schema 文件批量抽取 24 张表的候选所有者和逻辑引用字段：19 SSO/Auth、5 Calendar；明确列出 User / Session / Device / Recovery / Token / KeyVersion / Calendar identity references。所有 schema 文件未声明 .references()；当前 CI 无物理 FK/trigger gate 通过。
- 明确跨域风险：Calendar 4 个列引用 SSO User；AuthAuditEvent 候选归 SSO，但当前 Calendar 仍读写该表；拆库后必须走已批准的 Outbox/Receipt 和授权审计执行管线。
- 对 .env.example 23 个 active declarations、8 个 DB/operator/test-only variables、Compose/deploy variables、ambient process variables 做第一轮 owner/sensitivity/injection 对照。确认 Compose app 缺 MIGRATION_DATABASE_URL、DATABASE_ENVIRONMENT、SMTP、AUTH_KEY_FILE、APP_URL、AUTH_TRUSTED_CLIENT_IP_HEADER 等；Dockerfile 未声明 NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY build ARG；这些问题均归阶段 10，不提前改部署。
- 本批把表 ownership/reference matrix 与 environment injection matrix 写入既有 WP0 inventory；两项仅完成静态第一轮映射，服务层实际引用/变量 consumer 与 validator 仍待逐项闭环。
- WP0 继续 IN_PROGRESS；阶段 1 G0 和十阶段 50 个 G0–G4 单元均 NOT_STARTED。


### 2026-12-27：WP0 latest HEAD CI closure and integration transaction propagation second-pass review

- Current branch HEAD: `e838279d23d56edaab65a0da73f97421bd02eb2c`.
- PR #72: Open / Draft / Unmerged; PR head matches branch HEAD. No merge, draft-state change or history rewrite.
- PR CI run `52048118084`: completed / success. The shared job `160932453696` completed successfully; all 36 substantive steps passed, including Typecheck, governance/document checks, Drizzle lifecycle, empty test DB baseline, production deploy idempotency, ACL, fixture rollback/retry, historical Prisma archive integrity, no physical FK/trigger, Unit + PostgreSQL integration tests, post-test ACL/trigger cleanup and Next.js production build.
- Push workflow run `52048113665`: completed / success.
- Integration lifecycle second-pass source review covered all 27 integration files. The 24/27 rollback-helper count is only a file-level presence metric; it is not a per-test coverage metric. The three files without the helper are the committed OPAQUE login completion suite, independent Next.js HTTP suite, and pure protocol suite.
- Verified representative transaction propagation: `opaque-account-recovery-completion.fixture(tx)` binds its DB handle to the supplied transaction; committed lock/concurrency tests instead use fixture() plus explicit cleanup. Similar committed-fixture patterns are present in device-enrollment finish and OPAQUE recovery email tests. The initial suspicion that `f.db` escaped the wrapper in the recovery-completion test was ruled out by the fixture implementation.
- Remaining lifecycle work is now explicitly scoped to a per-test callsite/cleanup ledger across all 27 files, failure-path cleanup verification and API/DB outcome mapping. No blanket conversion of concurrency/HTTP/lock tests to rollback.
- No runtime code changed in this batch. WP0 remains IN_PROGRESS; Stage 1 G0 and all 50 Stage × G0–G4 cells remain NOT_STARTED.
- Next: complete the per-test transaction/callsite ledger in coherent batches, then finish API/Server Component outcome coverage and maintenance/environment source mapping before WP0 closure.


### 2026-12-27：Traceability gate evidence-format failure and correction

- Commit `7f95f26f3fe645bc27a06f2a996e3135dda75a99` PR CI Run `52049042277` failed at step 11, `Validate global requirement traceability matrix`; this was a governance evidence parser failure, not an application/test failure.
- Root cause: the evidence column wrapped the literal `Run 52048118084` / `Run 52048113665` tokens in Markdown inline-code delimiters. The checker intentionally requires a plain-text `Run <digits>` token when a row declares `CI_VERIFIED`.
- Corrected GOV-DB-001 and GOV-TEST-002 evidence cells to use full commit SHA `e838279d23d56edaab65a0da73f97421bd02eb2c` and plain-text workflow run identifiers. The CI gate itself was not weakened or changed.
- No code/test execution occurred in failed run `52049042277`, because the traceability step failed before Typecheck and all later gates were skipped.
- Re-run the full PR CI on the documentation correction; do not claim success until all steps complete.


### 2026-12-27：WP0 证据边界与十阶段整改分流规则补充

- 用户明确补充：无法在 WP0 合理完成的工作，应登记到十个阶段对应阶段的待办整改清单；WP0 只记录证据，不得为了强制完成 WP0 而提前实施后续阶段任务。
- 已在既有 WP0 inventory 第 27 节记录该规则，并建立阶段 1–10 的整改分流清单。清单沿用既有十阶段和中央矩阵，不建立平行状态系统；逐项保留当前证据、依赖/风险和目标阶段验收条件。
- WP0 关闭定义相应调整为：盘点范围证据充分、差距已归属目标阶段或获批例外、整改有验收条件；不要求后续阶段的整改在 WP0 内完成。目标阶段未准入时仅允许证据核验，不得提前实施。
- API / Server Component 第二轮入口复核已归档：31 Route Handler / 39 API operations；9 个 Server Component reads 分布于 6 个页面；avatar multipart 仍使用自定义 parseAvatarFormData；admin routes 仍有直接 ADMIN role snapshot 检查。39 API 与 9 Server read 的 outcome coverage 均保持 pending，分别将统一 PEP/outcome 工作分流至阶段 8、管理授权治理分流至阶段 9。
- 最新 HEAD 8e05e7c6b59337752cfd8577eb464b8cc44f78f3 的 PR CI run 52049319040 completed/success，Shared CI job 160936333580 全部步骤 success；Push CI run 52049313443 success。CI 覆盖 traceability、typecheck、Drizzle lifecycle、空库 baseline、deploy idempotency、ACL、rollback/retry、历史 Prisma archive、无物理 FK/trigger、Unit + PostgreSQL integration、post-test cleanup 与 Next.js production build。
- 本轮仅更新盘点/执行台账，不实施阶段 1–10 的架构或代码整改。WP0 仍 IN_PROGRESS；阶段 1 G0 与十阶段全部 50 个 G0–G4 单元均 NOT_STARTED。


### 2026-12-27：ADR-029 / GOV-GOVERNANCE-003 全局批准与 G0–G2 文档基线

- 用户明确确认将“WP0 只负责证据盘点、只读核验、差距识别与整改分流；无法或不应在 WP0 完成的整改登记到十个既定阶段对应待办；不得为清空 WP0 而提前实施；WP0 关闭以证据充分、差距分流完整、验收条件明确为准”纳入跨项目全局规范。
- 新增 ADR-029 与 GOV-GOVERNANCE-003；更新全局架构规范索引、需求治理生命周期、十阶段规范、决策登记册、AGENTS、中央追踪矩阵、治理闭环、文档生命周期登记册和本执行台账。
- G0：完成。G1：完成。G2：完成。G3：PENDING，需在现有 traceability / requirement-governance CI 中增加分类、阶段归属、证据/验收条件与禁止提前实施的正负向检查；不得创建平行 workflow。G4：本流程决策不涉及业务功能实现，不授权阶段提前实施。
- WP0 只继续证据工作；后续整改已在既有 WP0 inventory 第 27 节分派至阶段 1–10。阶段 4/5 既有成果在正式准入时重新核验，不再作为当前阶段状态。
- 最新基线 HEAD `14570a6e7bcaaa3f0c06a9c83cf5a244906fe511` 的 PR CI Run `52050359153` 已通过（40/40 步骤）；本次 G0–G2 文档提交需单独运行 CI 验证。


### 2026-12-27：ADR-029 / GOV-GOVERNANCE-003 traceability 修复与 CI 验收

- `d061cae775a7741ab4861f0a97a024bcb495cb9f` PR Run `52051505182` 在 traceability gate 失败：GOV-GOVERNANCE-003 未显式声明 DOCUMENTED 和实现/验证状态。
- `353e45e942dc6672739be8fdbd5c91af2e3e73d3` PR Run `52051638038` 再次在同一 gate 失败：待验证状态文本包含 CI_VERIFIED token，检查器要求 CI_VERIFIED 必须同时有 commit SHA 和 Run。未修改检查器。
- `d147059607910d2a62e7d34f254cfd74dc3bad4d` 将实现/自动验证缺口如实声明为 PENDING；PR Run `52051765487` / Job `160944238389` 42/42 steps success；Push Run `52051761823` success。
- WP0 逐文件/逐测试入口审查覆盖 27 个 integration 文件、150 个测试声明；详细 fixture/rollback/committed/HTTP/pure-protocol 分类写入既有 inventory 第 28 节。24/27 rollback helper 是文件级指标，不能推导每条测试都回滚。
- 本轮未实施阶段 1–10 业务整改。WP0 继续 IN_PROGRESS；十阶段 50 个 G0–G4 单元仍全部 NOT_STARTED。


### 2026-12-27：Maintenance / operator scripts WP0 源码证据复核

- 最新分支 HEAD 在本轮开始时为 e515d370cab78882853c600bdc4cd64693546345；PR #72 保持 Open / Draft / Unmerged。PR CI Run 52052201358 / Job 160945657450 已完成，所有 36 个主步骤及 post/cleanup 步骤 success；PR Agent Review Run 52052201364 为 skipped，不影响 CI 结论。
- 只读审查 package.json 命令入口及 12 个维护/运维脚本：target guard、Drizzle reset、DB role provisioning、reference/system seed、key-file init/check、backup/restore、Ubuntu deploy、admin seed。未执行脚本，未连接/修改数据库，未创建密钥或触发部署。
- 已确认 target guard、reset production 拒绝、role provisioning 的目标一致性/角色约束、reference seed 幂等性、key-file init 的非 root/权限/拒绝覆盖控制；同时确认这些控制不能替代可信操作者身份、审批、独立 append-only maintenance run audit。
- 发现 backup 当前为本地 gzip pg_dump，源码未见加密/异地/manifest/checksum/restore verification；restore 有交互确认但未见来源 manifest 校验、恢复前快照或恢复后完整性验证；deploy/operator audit 与 Compose proxy header 注入差异仍待核验；seed-admin 对同邮箱 upsert 会更新密码 hash 并强制 ADMIN role，需要阶段 9/10 的正式治理语义。
- 证据与分流写入 WP0 inventory 第 29 节和 maintenance operation inventory addendum。备份/恢复、部署、role provisioning、独立维护审计分流阶段 10；admin bootstrap/提权治理分流阶段 9/10。所有相关 machine catalog 状态保持 unverified，不在 WP0 实施修复。
- WP0 仍 IN_PROGRESS；尚余 44 项维护脚本逐项 source cross-check、环境变量 consumer/validator/default 映射、API/Server Component outcome 证据与 integration cleanup interruption 核验。十阶段 × G0–G4 的 50 个单元仍全部 NOT_STARTED。


### 2026-12-27：GOV-GOVERNANCE-003 G3 自动门禁实现（CI 待验证）

- 新增 `scripts/lib/wp0-remediation-disposition-policy.mjs`：校验 WP0 证据边界、十阶段 1–10 待办整改表完整性、每项证据/依赖/验收字段、WP0 状态及 G4 实施准入。
- 扩展现有 `scripts/check-requirements-traceability.mjs`，从 GOV-GOVERNANCE-003 文档基线 SHA 计算本 PR 后续变更；WP0 未关闭时阻止 app/apps/packages/lib/src/components/drizzle/db 下的业务实现文件变更；WP0 关闭后仍须存在 G4 IN_PROGRESS 才允许业务实现。仅复用现有 Shared CI，不创建平行 workflow。
- 新增 100% lines/branches/functions coverage 测试，并接入 `test:unit` 与既有 Shared CI。当前 G3 状态 IMPLEMENTED / CI PENDING；通过后再更新 CI_VERIFIED。


### 2026-12-27：Maintenance catalog second-pass evidence

- 本轮在已通过的基线 `8142246e87e42d18c0a3b4bf07ee40f691398252` 上完成只读源码第二轮：核对 key registry audit/register、PostgreSQL ACL/FK assertions、catalog export、test trigger cleanup、OPAQUE setup/dummy/test account、malformed-input stress、Drizzle migration harness 和静态治理脚本。
- 新发现：`seed-opaque-test-account.ts` 虽严格限制在 loopback `calendar_auth_test` 并拒绝覆盖现有账号，但会将测试邮箱和密码输出到 stdout；如果 CI/终端日志被留存或共享，会泄露测试凭据。只登记到阶段 10 的测试凭据/日志安全待办，不在 WP0 修改。
- Key metadata registration、key-file 初始化与 OPAQUE setup/dummy 初始化具有一致性检查和原子写入/拒绝覆盖控制，但仍缺可信 operator/change/run audit 证据，归阶段 10。
- catalog export 与 test trigger cleanup 有严格 test target / separated-role / connected identity 检查；不得将其当作生产运维工具。Drizzle baseline/forward migration harness 的 CI 证据不替代阶段 5 正式 G0–G4。
- 证据写入 WP0 inventory 第 30 节和 maintenance operation inventory addendum。未执行脚本、未连接本地数据库、未修改 key file/DB/部署；未提升任何维护 catalog 的 unverified 状态。
- `12a6ea3` 新增 WP0 disposition policy、100% coverage 测试和 Shared CI 门禁；PR CI Run `52053141558` 在既有 traceability gate 失败。根因是 lifecycle 状态检测的动态 RegExp 使用了 `"\b"` 的错误转义（实际形成退格字符），导致原有 GOV 状态 token 无法匹配；提交 `f63893f` 修复后，PR CI Run `52053463624` 通过 traceability、但在 WP0 policy coverage 测试处失败，根因是新测试文件中插入了字面量 `\n` 导致语法错误，并有两处测试文本未同步当前文档措辞。本次修正测试样例，不放宽门禁。
- WP0 仍 IN_PROGRESS；下一步继续环境变量 consumer/validator/default 对照、API 与 Server Component outcome 证据、剩余维护入口与测试清理失败/中断路径核验。十阶段 × G0–G4 的 50 个单元仍全部 NOT_STARTED。


### 2026-12-27：WP0 disposition policy coverage 第二轮修正

- PR CI Run 52053931038：traceability gate、需求治理 policy coverage、阶段矩阵 policy coverage 均 success；WP0 disposition policy 专项测试 17/18 通过，100% 覆盖率门禁如实阻断（line 98.20%、branch 98.80%）。
- 唯一失败来自负向测试只替换了首个“验收条件”，未删除 closure boundary 中所有该词，导致预期的缺失验收条件错误没有触发；已将测试输入改为 replaceAll，确保覆盖真实缺失分支。门禁不降级，不改动业务实现。
- 当前分支 HEAD：528a81a024babdb8ceaa396dc98b4fc748e2d8f4。待本次测试修正提交触发的新 PR CI 验证；WP0 仍 IN_PROGRESS，50 个阶段矩阵单元仍全部 NOT_STARTED。


### 2026-12-27：GOV-GOVERNANCE-003 G3 门禁接入 catalog

- PR CI Run 52054120860：WP0 disposition policy 正负向测试及 100% lines/branches/functions coverage 步骤（step 17）success；Typecheck success；随后在 audit operation catalog coverage（step 21）失败。
- 失败原因：新增纯只读治理 helper `scripts/lib/wp0-remediation-disposition-policy.mjs` 未登记到现有 `config/audit-operation-catalog.json` 的 maintenanceScripts 清单。该 helper 无数据库、外部网络或受保护业务数据副作用，应分类为 `repository-validation` / `read-only` / `auditRequired=false`；现已补齐 catalog 记录，不创建新 catalog。
- 全量 PR CI 仍为 failure，不能标记 GOV-GOVERNANCE-003 CI_VERIFIED；修复后重跑完整 PR CI。


### 2026-12-27：GOV-GOVERNANCE-003 G3 CI_VERIFIED

- WP0 evidence-only / stage remediation disposition gate 已接入现有 traceability check 与 Shared CI；检查十阶段待办清单、处置证据/依赖/验收条件、WP0 状态及 G4 实施时机。
- `scripts/lib/wp0-remediation-disposition-policy.mjs` 及测试已纳入 maintenance catalog（45/45）；策略模块 100% lines/branches/functions coverage 通过。
- PR Run `52054406375` / Job `160952724189`：43/43 steps success；Push Run `52054401492` success。覆盖新增 G3 gate、Typecheck、Drizzle lifecycle、空库 baseline、ACL、rollback/retry、Unit + PostgreSQL integration、post-test cleanup 和 Next.js production build。
- G3 状态现为 CI_VERIFIED；G4 对该流程治理决策不涉及业务功能实现，仍标记 NOT_APPLICABLE。WP0 仍 IN_PROGRESS；十阶段 50 个 G0–G4 单元均 NOT_STARTED。


### 2026-12-27：WP0 环境变量消费者第一轮交叉核验

- 当前分支提交 `c3d1d92a1ed7cae8f6e611501d342c363b472fc1` 的 PR CI Run `52054849623` success；Shared CI 主 job 全部 42 个步骤（含 Unit + PostgreSQL integration、cleanup、Next.js production build）通过。Push Run `52054846089` success；PR Agent Review Run `52054849622` skipped，不影响必需 CI 结论。
- 只读核对 `.env.example`、`types/environment.d.ts`、`lib/db/client.ts`、`lib/database-target.ts`、`drizzle.config.ts`、`lib/security/key-provider-factory.ts`、密码重置邮件/策略、OPAQUE 路由/浏览器组件、`docker-compose.yml`、`Dockerfile`、数据库角色 provisioning、admin seed、OPAQUE test-account 与 Ubuntu deploy 脚本。未执行部署、数据库管理、密钥或测试账号脚本。
- 确认运行时 DB pool 对缺失 `DATABASE_URL` 使用不可连接 sentinel，`DATABASE_POOL_MAX` 限定 3–5；Drizzle CLI 对缺失 `MIGRATION_DATABASE_URL` 同样使用不可连接 sentinel。Schema-changing 命令要求独立 `calendar_migrator`，应用连接要求 `calendar_runtime`，且两者必须指向同一数据库。
- `AUTH_KEY_FILE` 是 key provider 的强制入口；`APP_URL` 被密码重置与 OPAQUE 恢复邮件使用；SMTP 变量由邮件发送器逐项检查；密码重置 budget/circuit-breaker 变量在策略加载时进行正整数与上限校验；`AUTH_TRUSTED_CLIENT_IP_HEADER` 仅允许配置为可信代理覆盖的 `x-real-ip`。
- 部署差异再次得到源码确认：Compose app 仅注入 `DATABASE_URL`、`ADMIN_EMAIL`、`ADMIN_PASSWORD`，未注入 `MIGRATION_DATABASE_URL`、`DATABASE_ENVIRONMENT`、SMTP、`APP_URL`、`AUTH_KEY_FILE`、trusted proxy header、password-reset policy 与 prototype flags；deploy 脚本却在 app 容器内调用 Drizzle deploy。Dockerfile 未提供 `NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY` build arg，Compose 未挂载 `AUTH_KEY_FILE`；deploy 生成的 `AUTH_TRUSTED_CLIENT_IP_HEADER=x-real-ip` 也未透传 app 容器。
- 上述均为当前部署配置的证据差距，分流阶段 10；不在 WP0 修改 Compose、Dockerfile、部署脚本或生产配置。其余变量（含 test-only、CI-only、ambient/runtime metadata）仍需完成逐变量 consumer/default/validation/secret-scope 对照。
- WP0 仍 IN_PROGRESS；本轮只增加证据，不改变阶段准入。十阶段 × G0–G4 的 50 个单元仍全部 NOT_STARTED。


### 2026-12-27：Environment consumer 第二轮复核补充

- 进一步核实 DEVICE_ENROLLMENT_PROTOTYPE_ENABLED 只控制 account UI prop，API start/finish routes 不检查该 flag；生产 NODE_ENV origin gate 独立存在。该服务端 feature-gate 契约登记阶段 2 待办。
- 补齐 DEPLOYMENT_ENVIRONMENT / OTEL_SERVICE_NAME / npm_package_version、NEXT_DIST_DIR、OPAQUE_HTTP_TEST_ENABLED、OPAQUE_TEST_*、DATABASE_ROLE_PROVISION_CONFIRMATION、DATABASE_EXPECTED_SERVER_ADDRESS、ADMIN_INITIALIZED、APP_DOMAIN 等实际消费者；ambient typing 不视为 runtime validation。
- 最新分支 HEAD 8d38f3d9f813718f050c0028909aefa3a3bcc088 的 PR CI Run 52055449757 43/43 success；Push Run 52055444250 success。
- 本轮仍只做源码、配置、CI 和脚本的只读证据映射；阶段 2/10 整改留在对应待办，不在 WP0 实施。


### 2026-12-27：API operation direct HTTP evidence 第二轮复核

- 39 API operations / 31 routes 仍全部 outcomeCoverageStatus=pending。真实 Next.js HTTP integration file tests/opaque-login-http.integration.test.ts 对 9 个 operations 有直接请求证据，已补入 audit-operation-catalog evidence 数组；register/profile 仅证明 oversized-body 413，其余有更丰富的成功/拒绝/DB/cookie/audit 断言。
- 其余 30 operations 没有直接 HTTP integration evidence；9 个 Server Component reads 仍 pending。service-level tests 不自动等同于 route response/serialized DTO 证明。
- 全面逐 operation/read 的 outcome 证据归阶段 8，admin role snapshot 治理归阶段 9；WP0 只做入口、证据和覆盖边界记录。
- 当前 HEAD 6742641e735eb2fe9b012e6f96082697ecb4cb20 PR Run 52055851533 43/43 success；Push Run 52055845681 success。


### 2026-12-27：Server Component read evidence 第二轮复核

- 9 个 Server Component read entries 分布于 6 个页面，只有 2 个 integration evidence files（calendar-data、account-page-audit）；当前是 service/DB/audit 证据，不等同于页面 render、序列化 DTO 或所有拒绝/失败路径证明。
- 9/9 outcomeCoverageStatus 保持 pending；逐 read outcome 与统一 PEP 归阶段 8，admin page 的直接 role snapshot 治理归阶段 9。WP0 只记录 read/page/test 映射，不新增 render harness、不改页面。
- 最新 HEAD 8799502b9d6d2ef41b0c5a15d6bfe77b7c304505 的 PR Run 52056390611 42/42 success；Push Run 52056386804 success。


### 2026-12-27：Drizzle schema logical reference 字段级第二轮盘点

- 只读扫描 7 个 Drizzle schema 模块，覆盖 24 张表，识别 31 个候选逻辑引用字段 / 19 张源表；所有 schema 的 .references() 均为 0。CI 的无物理 FK 检查通过。
- 4 个 Calendar → SSO User 跨域字段、AuthSession/AuthAuditEvent/Recovery 的 nullable reference、AuthKeyRotation 的 varchar(80) key-version references 均已逐字段登记在 WP0 inventory 第 33 节。
- 该盘点不证明 service-layer writes/reads、tenant/object scope、raw SQL、deletion/revocation、concurrency 或 failure/audit semantics；这些均分流阶段 4/6/8，不在 WP0 实施。
- 最新 HEAD a6c74fcba3eada9ddc581d577cda5de42a4ee508 PR Run 52056783275 success；Push Run 52056779223 success。


### 2026-12-27：WP0 evidence ledger 当前验证基线

- 最新完整 CI 验证基线 `7978a0e783a4998e7ab6b0be95c3e2992a8010c9`：PR Run `52057280323` / Job `160961902056` 43/43 success；Push Run `52057275519` success。
- WP0 已归档 27 个 integration files / 150 test declarations 的事务与 fixture 分类；39 API operations 中 9 个具备真实 HTTP integration evidence、30 个没有直接 HTTP evidence，39/39 outcome 仍 pending；9 个 Server Component reads / 6 pages / 2 service-level test files 全部 pending。
- Drizzle schema 只读盘点覆盖 24 tables / 31 logical-reference candidate fields / 19 source tables；7 个 schema modules 的 .references() 均为 0；service-level reference semantics、raw SQL、tenant scope、deletion/revocation/concurrency evidence 仍待 WP0 补齐或分流阶段 4/6/8。
- 45 scripts / 45 maintenance catalog entries 对齐；环境变量 consumer / Compose / Dockerfile 注入证据已分流阶段 2/10。
- WP0 IN_PROGRESS；十阶段 × G0–G4 的 50 个单元仍全部 NOT_STARTED；PR #72 仍 Open / Draft / Unmerged。

## 2026-12-27 — WP0 正式关闭，阶段 1 G0 准入

- WP0 关闭核验基线：`184d285ba33a969be4469d1c95272294e1767aef`；该 HEAD 的 Push CI Run 52057727127 success；PR CI Run 52057731085 在本记录创建时仍 in_progress，关闭文档提交必须以新 SHA 的完整 PR/Push CI 重新验收。
- WP0 资产范围证据已完整归档：580 Git tree entries / 463 blobs；31 API routes / 39 operations；52 test/spec / 150 integration test declarations / 0 E2E；13 page/layout / 10 Client Components / 27 fetch call sites；24 Drizzle tables / 31 logical-reference field candidates / 19 source tables / 72 drizzle-zod schemas / 2 Drizzle migrations / 28 read-only Prisma archive migrations；45 scripts / maintenance entries；4 workflows；23 .env declarations + 8 operator/test-only variables。
- 测试生命周期、API/Server Component、schema/SQL、environment/package/deployment、maintenance/operator scripts 均已完成 WP0 范围的证据映射。尚未证明的逐业务 outcome、PEP、全局 coverage、逐用例异常中断清理、逻辑引用语义和部署安全整改均已分流至阶段 1–10 的对应 backlog，保留 pending/unverified 状态和验收条件。
- 按 ADR-029 / GOV-GOVERNANCE-003 的关闭定义：证据充分、差距明确归属、每项整改有依赖/风险和可执行验收条件；不要求后续阶段整改在 WP0 内完成。无未分配发现。
- WP0 状态由 IN_PROGRESS 更新为 CLOSED；阶段 1 G0 更新为 IN_PROGRESS。阶段 1 G1–G4 与阶段 2–10 的 45 个单元（合计 49 个治理单元）仍 NOT_STARTED；不实施业务代码、workspace 移动、数据库拆分、PEP 或部署改造。
- Drizzle 进度：Drizzle-only runtime/config/test/source cutover、空库 baseline、历史 Prisma SQL archive-only 和 CI 证据已存在；正式阶段 5 仍 NOT_STARTED，后续按顺序重新核验，不倒签。

## 2026-12-27 — 阶段 1 G0 范围冻结完成，G1 准入

- WP0 已关闭；关闭提交 `1f4893eed9a6f0cfa176c330b7a16a78e5574b0f` 的 PR CI `52058102733` 与 Push CI `52058098971` 均 success。
- 新增权威文档 `docs/architecture/stage-1-monorepo-sso-g0-scope.md` 并登记到 `DOCUMENT-STATUS-REGISTRY.json`，同时加入全局架构标准索引。
- G0 冻结目标、范围、非目标、输入/依赖、风险与验收条件；明确 SSO/Calendar 所有权、package/依赖方向、独立数据库和测试/CI/deploy 边界、跨应用契约与 Outbox/Receipt 原则。该文档汇总既有批准决策，不引入新选型。
- 阶段 1 G0：COMPLETE；阶段 1 G1：IN_PROGRESS。G1 当前只做架构文档、ADR、决策登记册与规范索引的一致性核验；不实施 workspace、目录移动、数据库拆分、PEP 或部署代码。
- 十阶段 × G0–G4：阶段 1 G0 COMPLETE、G1 IN_PROGRESS；其余 48 个治理单元 NOT_STARTED。


## 2026-12-27 — ADR-030 全平台架构宪章与新模块强制继承（用户已确认）

- 用户明确确认：将“全平台架构与治理宪章 + 新模块强制继承与准入机制”纳入全局强制规范，适用于 SSO、Calendar、所有现有模块及未来应用、模块、服务、Worker、Job、脚本、数据域、外部集成和基础设施单元。
- 新增权威规范：
  - `docs/architecture/platform-architecture-governance-constitution.md`：规范层级、全局强制架构域、继承关系、合规门禁、例外与豁免治理。
  - `docs/architecture/module-onboarding-and-governance-standard.md`：moduleId/owner/data owner/身份授权审计/契约/检索/运行时/测试登记，WP0 证据盘点与 G0–G4 顺序准入。
- 更新全局架构规范索引、Monorepo/SSO 架构文档索引、文档生命周期登记册、ADR-030、GOV-ARCH-003 和阶段 1 G1 追踪。
- 继续复用现有十阶段 × G0–G4 50 单元矩阵、GOV ID、文档登记册与项目执行台账；不创建模块级平行矩阵/状态库。
- 例外必须关联 GOV ID/ADR、具体模块/入口/环境、风险、补偿控制、批准人、期限、复核与撤销条件；不可降低的安全底线不得豁免。
- 自动模块注册表、模板生成、静态合规检查、CI 准入阻断和发布门禁尚未实现；仅列入后续 G2/G3 设计，不在 G1 文档工作中提前实现。
- 最新基线提交 `6172363555b2262a676c66772f0f9429fe3f36a8` 的 PR CI Run `52058802579` completed/success；本次文档提交产生新 SHA 后，必须以新 SHA 的 Push/PR CI 重新验收。
- PR #72 保持 Open / Draft / Unmerged；本批仅修改治理文档，不修改业务代码、workspace、数据库或部署配置。


### 2026-12-27：全平台宪章首轮 CI 反馈与 G1 一致性修正

- 文档提交 `7763a9113c39316cf11b3f5df44b1631b9f3629b` 的 PR CI Run `52059817302` failure；Push Run `52059816126` 按现有“存在开放 PR 时避免重复执行完整 CI”策略 skipped。
- 失败仅发生在 `Validate global requirement traceability matrix`。日志明确指出 GOV-ARCH-003 的状态单元包含 `CI_VERIFIED/PENDING` 与 `RELEASE_ACCEPTED/PENDING`，被现有检查器识别为声称完成状态但缺少 SHA / release evidence。根因是状态字段采用“状态名/PENDING”的表达方式，不是规范内容或业务代码失败。
- 已将状态改为自然语言“尚未实现/尚未完成”，保留 APPROVED、DOCUMENTED 与未实施事实；不修改检查器、不降低门禁。
- G1 继续核验时发现当前 AUTHORITATIVE 的 `sso-resource-manifest-rbac.md` 仍有 Prisma where / Prisma model / Prisma 迁移术语。将其修订为禁止 ORM 查询 DSL 嵌入策略、Drizzle schema 只保留标量逻辑引用并禁止 relation navigation；历史 Prisma 快照只保留在明确标记 HISTORICAL 的 Monorepo 盘点章节。
- 修正阶段 1 G3/G4 证据文字中“G0 尚未完成”的过期表述，改为等待 G1 完成。
- 本批仍仅文档修改；不实施模块注册表、生成器、静态门禁或业务代码。新 SHA 必须重新跑 PR CI。

## 2026-12-27 — 全平台技术架构复审与阶段整改分流（ADR-031 / GOV-ARCH-004）

- 用户确认接受全平台技术架构复审的全部建议，并授权按十阶段顺序推进；本轮只做证据审查、文档核验、差距分流，不提前实施阶段 2–10 的技术整改。
- 复审基线：`ed7a0443cdd3c89ab50416772afa395832bcfe2e`。确认当前仓库仍为根目录 Next.js 单体；尚无 pnpm workspace、apps/sso、apps/calendar、独立 contracts/SDK、独立 SSO/Calendar 数据库。
- 新增权威复审文档 `docs/architecture/platform-architecture-review-2026-12-27.md`；新增 ADR-031 与 GOV-ARCH-004；更新中央追踪矩阵、全局规范索引和文档登记册。
- 复审差距已分流：阶段 1 文档/契约基线；阶段 2 Subject/Session/Tenant/RLS 语义与审计隐私；阶段 3 数据库 catalog/角色权限；阶段 4 逻辑引用服务层语义与并发；阶段 5 Drizzle 空库基线/DTO/回滚例外复核；阶段 6 SSO/Calendar 数据边界与 Outbox/Receipt；阶段 7 Calendar 独立应用；阶段 8 PEP/PDP/Fence/RLS 执行语义；阶段 9 管理治理/敏感操作；阶段 10 PgBouncer、health checks、OTel、E2E、故障注入、OPAQUE 安全验证、SLO/RPO/RTO、备份恢复。
- 复审中对 PgBouncer 冲突的初步判断已纠正：运行时硬约束文档明确高于旧部署草案；当前问题是部署/兼容性未实现，不是规范优先级未决。
- 不引入 Kafka、Redis、Service Mesh、独立搜索引擎或额外 ORM；只有量化需求与批准 ADR 才重新评估。
- 当前阶段仍为阶段 1 G1 IN_PROGRESS；G1 只继续处理文档权威、目标/现状标注、契约边界与规范一致性。阶段 1 G2–G4、阶段 2–10 均未开始。
- 当前提交之前 PR #72 仍 Open / Draft / Unmerged；必须保持。文档提交后的 Push/PR CI 结果待新 SHA 验收。


## 2026-12-27 — ADR-032 / GOV-ARCH-006：媒体行业前端 UI 体系纳入全局规范

- 用户明确批准将基础 UI 选型纳入全局强制架构规范：shadcn/ui 作为基础组件源码与设计体系；Radix UI Primitives 作为其底层无障碍交互原语，不建设重复/平行的第二套成品组件库；Tailwind CSS 4 与 Lucide React 保留。
- 产品背景已确认：ToB 媒体行业多模态内容编、审、发平台；前端规范必须覆盖高密度工作台、结构化稿件、媒体资产、大文件上传、音视频预览/审阅、协作与审批分离、权限审计、资源释放和容量验收。
- 新增权威规范 `docs/architecture/media-platform-frontend-architecture.md`；新增 ADR-032 / GOV-ARCH-006；更新全局规范索引、中央追踪矩阵、文档生命周期登记册。
- 专业媒体能力（Tiptap/ProseMirror、Uppy/Tus、HLS.js、WaveSurfer.js、Yjs 等）仅列为候选技术方向，不是批准安装的依赖；须在所属阶段按业务范围、许可、供应链、兼容性、性能和安全证据专项验证。
- 目标 `packages/ui` / `packages/design-tokens` 与专业编辑器模块尚未创建；当前仓库实现状态不变。此项只完成决策和文档登记，未实施代码、依赖或 workspace 改造。
- 阶段 1 G1 仍 IN_PROGRESS；本次文档修改纳入 G1 权威规范一致性工作，不改变十阶段 × G0–G4 任何单元状态。阶段 2–10 不提前启动。
- 本次开始时 PR #72 Open / Draft / Unmerged；开始 HEAD `eb3c35ad6cce498de4ebbbef007ddc6f36778c9d`。PR CI Run 52061991051 success、Push CI Run 52061987878 success（仅作为开始 HEAD 的基线，不覆盖本次新文档提交）。
- 本次新提交 SHA、Push/PR CI 结果待补录；PR #72 必须继续 Open / Draft / Unmerged。


## 2026-12-27 — ADR-033 / GOV-ARCH-007：全局架构职责边界与统一技术路线

- 用户明确批准：全局架构不得将某一业务领域的专用模型、业务流程或专业技术栈强制推广为全平台约束；跨模块通用能力须经架构评审证明共同性与必要性。
- 明确保留平台统一技术路线：TypeScript + Next.js（Next.js 约束 Web 应用）；关系型数据库统一 PostgreSQL，TypeScript 数据访问统一 Drizzle + drizzle-zod，生产 PostgreSQL 连接池采用 PgBouncer；基础 UI 继续遵循 ADR-032。
- 明确业务自治：媒体稿件/资产/编审/发布领域模型、媒体编辑器、上传、音视频处理、实时协作等仅约束对应媒体业务模块，不要求 SSO、Calendar 或其他非媒体模块采用。
- 修订全平台治理宪章、新模块准入规范、全局架构规范索引和媒体前端架构文件的适用范围；新增 ADR-033、GOV-ARCH-007；更新现有中央追踪矩阵、文档登记册与本执行台账，不创建平行治理体系。
- 当前阶段仍为阶段 1 G1 IN_PROGRESS；本次只完成 G1 文档治理，不改变十阶段 × G0–G4 单元状态，不提前实施阶段 2–10 任务。
- 本次开始 HEAD 为 `cabe1856af33c83f60399339091b7a9e5af67685`；PR #72 保持 Open / Draft / Unmerged。开始 HEAD 的 PR CI Run `52064426613` 与 Push CI Run `52064422207` 均 success；本次新提交的 CI 结果待核验。


## 2026-12-27 — GOV-ARCH-007 G1 一致性复核补充

- 发现部署架构将 PgBouncer 描述为“需要时采用”，与生产运行硬约束的强制要求不一致；已统一为生产所有应用/API/Worker/定时任务/Migration Job 必须经 PgBouncer，按 transaction/session pooling 及 Drizzle/pg 兼容性要求验收。
- 修正 PostgreSQL 数据库开发规范中残留的“PostgreSQL 与 Prisma”章节标题及旧 ORM 表述；当前规则以 Drizzle 为准，Prisma 仅为历史迁移档案。
- 明确 PostgreSQL + Drizzle + drizzle-zod 的全局适用范围是关系型数据库与 TypeScript 数据访问，不把对象存储、文件存储等非关系型资源强制套入关系数据库模型。
- 本轮仍处阶段 1 G1；不改变十阶段 × G0–G4 单元状态，不提前实施阶段 2–10。


## 2026-12-27 — WP0 按 ADR-033 / GOV-ARCH-007 增量复核完成

**本轮范围**
- 用户批准：保留原 WP0，按新全局治理规范做增量复核；不从零重做资产盘点，不把后续阶段整改提前拉入 WP0。
- 复核基线：原 WP0 快照 184d285ba33a969be4469d1c95272294e1767aef；当前复核基线 30a45a6dbf1870c509e4135b5004895fe1c86fdd。
- GitHub compare 显示当前基线相对原快照 ahead 20 / behind 0；19 个变更文件均为 docs 文档。原代码资产快照 580 tree entries / 463 blobs 仍有效；当前 tree 为 586 / 469，差异来自治理文档与登记资料。
- 直接复核当前 package：Next.js 16.4.6 / React 19.2 / TypeScript 5.8 / Tailwind CSS 4.3 / lucide-react / PostgreSQL pg / Drizzle ORM 0.45.4 / drizzle-zod 0.8.3；未发现 shadcn/ui、Radix UI 或 pnpm workspace 已落地的依赖/目录证据。

**复核结论**
- ADR-033 全局边界与原 WP0 的资产事实、差距分流无实质冲突；Next.js 仅约束 Web 应用，PostgreSQL + Drizzle + drizzle-zod 仅约束关系型数据库，生产 PgBouncer 为强制路线但实际部署留在阶段 10。
- 媒体稿件/资产/编审发布模型与专业编辑器、上传、音视频、协作工具仅适用于媒体模块；SSO、Calendar 不继承这些媒体专项要求。Calendar 节假日与日期规则保持 Calendar 领域自治。
- 新模块准入的适用性矩阵是未来模块登记/拆分时的要求；当前 SSO/Calendar 尚未形成独立 package，不能描述为已注册或已自动门禁。
- UI 统一标准为目标规范；当前仅确认 Tailwind CSS 4 和 lucide-react，未确认 shadcn/ui、Radix UI 或共享 UI package 已实现。此差距留在阶段 1/7 既有计划，不阻断 WP0。
- 原 WP0 文件中第 15、19.4、20.4、22、23、27.5 节的 IN_PROGRESS / G0 NOT_STARTED 属关闭前历史中间状态；现已明确以第 34 节正式关闭记录和第 35 节复核结论为准。
- 没有新增未分配发现；沿用 GOV-GOVERNANCE-003 与 GOV-ARCH-007，不新建 GOV ID；WP0 原始关闭状态保持 CLOSED，增量复核 COMPLETE。

**文件更新**
- docs/architecture/wp0-monorepo-migration-inventory.md：增加补充复核状态、历史状态解释和第 35 节证据。
- docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md：更新 WP0 前置工作包记录，增加 GOV-ARCH-007 复核证据；不改变 50 单元矩阵状态。
- docs/PROJECT-EXECUTION-STATUS.md：追加本轮复核结论与文件变更记录。
- 不修改代码、数据库、Migration、测试逻辑、CI workflow、部署配置；不创建平行矩阵或状态库。

**状态与下一步**
- WP0：原始关闭 CLOSED；增量复核 COMPLETE。
- 阶段 1 G0：COMPLETE；阶段 1 G1：IN_PROGRESS；其余 48 个治理单元 NOT_STARTED。
- 当前分支 PR #72 必须保持 Open / Draft / Unmerged。
- 本次文档提交后的 Push CI / PR CI 尚待该新 SHA 的结果；不得沿用基线 SHA 的 CI 作为本次提交验收。


### 2026-12-27：WP0 增量复核文档门禁反馈与格式修正

- 首次复核提交：78b79e44bfdb41127396df1cdf88e6ca608004da。
- Push CI Run 52069719245：success。
- PR CI Run 52069723757：failure，仅失败于 Validate global requirement traceability matrix；失败前的文档治理与文档生命周期登记检查均 success，后续 Typecheck / PostgreSQL tests / Build 因前置门禁失败而 skipped。
- 根因：WP0 矩阵状态字段误写为复合文本“CLOSED；ADR-033 补充复核 COMPLETE”，而现有 stage-progress-matrix-policy 要求状态字段严格使用 CLOSED / IN_PROGRESS / NOT_STARTED / BLOCKED 等枚举。不是 WP0 证据、阶段顺序或门禁规则失败。
- 修正：将 WP0 状态单元恢复为精确 CLOSED；把 ADR-033 补充复核 COMPLETE 移入证据栏；在阶段 1 G1 单元补入 WP0 增量复核证据。没有修改检查器、没有降低门禁、没有改变任何 G0–G4 状态。
- 本次修正提交后的 Push / PR CI 必须绑定新 SHA 重新验收；PR #72 继续 Open / Draft / Unmerged。


## 2026-12-27 — 阶段 1 G1 全局规范一致性复核（运行时 / 检索 / 审计 / 测试 / 模块准入）

**审查基线与 CI**
- 基线 SHA：`a01833b50cbe9b830923e578a84cb6e091c639e6`；PR #72 Open / Draft / Unmerged。
- 该 SHA Push CI Run `52069852689` success；PR CI Run `52069858059` 已通过追踪矩阵、WP0 处置、文档生命周期、TypeScript、Drizzle 空库 baseline、ACL、历史 Prisma archive、无物理 FK/Trigger 等门禁，Unit/PostgreSQL Integration Tests 正在执行，尚未完成。
- 本轮继续只读检查权威规范、目标/现状说明和适用范围，不将 CI 运行中状态表述为最终通过。

**审查结论**
- 运行时：生产 PostgreSQL 必须经 PgBouncer；Web/API/Worker 使用 transaction pool，Migration 使用独立 session pool；应用进程内 Drizzle/pg pool 约束与 PgBouncer server pool 容量预算是不同层级，没有矛盾。PgBouncer 实际部署/兼容性仍属于阶段 10。
- 可观测性：结构化日志与 OpenTelemetry 是平台运行能力；当前规范明确未部署的事实。日志不得替代权威 AuditEvent。
- 数据增长/检索：跨数据域只强制生命周期、容量、分页、权限、归档/恢复和分阶段演进原则；具体查询模型、索引、搜索投影和引擎由数据域按证据决定。未要求统一引入 Kafka、Redis 或专用搜索集群。
- 审计：AuthAuditEvent 永久保留、append-only、运行身份 ACL 与独立 WORM/PITR/恢复属于平台 3A；普通业务数据仍按各自数据分类和保留策略定义，不把审计永久保留扩展为所有业务数据永久保留。
- 测试：Unit/Integration/Contract/E2E 按模块适用性执行；数据库测试默认回滚，真实提交/跨连接/并发等必须登记例外；100% 目标未完成范围继续 PENDING。
- 模块准入：新模块逐域标记 APPLICABLE / NOT_APPLICABLE_WITH_EVIDENCE / PENDING；不适用需证据和替代控制；当前尚无完整模块注册表/自动准入门禁。
- 媒体前端规范明确为媒体业务专项；平台 Next.js/UI 路线只约束 Web 应用及其基础 UI。未发现媒体编辑器、上传、音视频、协作工具成为 SSO/Calendar 的强制继承项。
- 发现并修正 3 项文档一致性问题：全局规范索引中两行表格游离于表格之外；阶段 1 G0 文件未引用 ADR-030–033；需求治理生命周期第 5/6 节验收标题重复但对象不同。
- 未发现需要新增 GOV ID 的独立要求；沿用 GOV-ARCH-007，阶段 1 G1 仍为 IN_PROGRESS，因仍需完成全局权威文档的最后交叉检查与 G1 收口证据。

**文件变更**
- `docs/architecture/PLATFORM-ARCHITECTURE-STANDARDS.md`：将平台 Web/UI 和媒体专项规范行纳入权威规范域表格。
- `docs/architecture/stage-1-monorepo-sso-g0-scope.md`：补齐 ADR-030–ADR-033 的权威输入引用；不改变 G0 冻结范围与状态。
- `docs/architecture/requirement-intake-and-governance-lifecycle.md`：明确区分两个验收章节对应的 GOV 决策。
- `docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md`：补入 G1 发现、处置和状态。
- `docs/PROJECT-EXECUTION-STATUS.md`：记录审查证据、CI 状态、文件变更与下一步。
- 不修改应用代码、数据库、Migration、测试逻辑、CI workflow、运行时配置或部署文件；不创建平行矩阵/状态系统。

**下一步**
- 等待基线 SHA `a01833b` 的 PR CI 完成；若失败，按具体失败步骤修复。
- 本轮文档提交后重新核验新 SHA 的 Push/PR CI。
- CI 通过后继续阶段 1 G1 最终交叉检查与收口评估；不进入 G2 或后续阶段。


### 2026-12-27：G1 追踪记录表格结构与中央矩阵证据校正

- 在提交 `5fc6db8da79c936cc9442763f0641728510428ad` 的自检中发现，新增 G1 复核表的标题行被误写成表头；现改为独立三级标题 + 标准四列表头，不修改任何规则或状态。
- 同步更新中央矩阵阶段 1 G1 证据，纳入运行时、检索、审计、测试、模块准入与媒体专项适用边界的实际审查结果，以及三项文档一致性修正。
- 不新增 GOV ID，不改变 G0–G4 状态；阶段 1 G1 继续 IN_PROGRESS，剩余工作是完成权威文档/ADR 交叉引用核验并等待本批精确 SHA CI。


## 2026-12-27 — 阶段 1 G0 新全局规范增量影响复核 / G1 决策适用范围校正

**复核范围与结论**
- 依据 ADR-030–ADR-033、GOV-ARCH-007、全局架构规范索引、全局决策登记册及阶段 1 G0 冻结文件，对 G0 的目标、范围、非目标、输入/依赖和验收条件逐项做影响判断。
- 结论：新治理规范未改变 G0 冻结内容；G0 未将媒体业务专项或 Calendar 领域规则推广为全局约束，Next.js、Drizzle、PgBouncer 与 UI 技术路线均按各自适用范围理解。G0 保持 COMPLETE，不重开、不重做。增量复核证据已写入 `stage-1-monorepo-sso-g0-scope.md`。
- 发现 G1 文档一致性问题：全局规范索引将全局决策登记册与产品决策登记册合并描述为“所有模块”适用；全局决策登记册首页也未明确其同时包含平台级与模块/产品级决策。已修订为“平台架构与工程决策”与“产品/业务决策”两类，并明确每项决策只在其声明范围内生效，不因收录于同一登记册而扩大范围。沿用 ADR-033 / GOV-ARCH-007，不新增 GOV ID。

**文件变更**
- `PLATFORM-ARCHITECTURE-STANDARDS.md`：拆分平台级决策与产品/业务决策的适用范围。
- `PLATFORM-DECISION-REGISTER.md`：澄清登记册收录范围与逐项适用原则。
- `stage-1-monorepo-sso-g0-scope.md`：增加 G0 增量影响复核证据，明确不重开 G0。
- `PLATFORM-REQUIREMENTS-TRACEABILITY.md`：更新阶段 1 G0/G1 对应矩阵单元的证据和下一步，保留原状态。
- 本台账：追加本轮审查、文件变更、状态和 CI 证据。

**状态与 CI**
- 开始 HEAD：`7cf70fc5e949d8fe2fe3fb8613d2c138d3fd484b`；Push CI Run `52070334931` success；PR CI Run `52070339299` success；PR Agent Review skipped（当前暂停配置）。
- PR #72 保持 Open / Draft / Unmerged；本次提交后的 Push/PR CI 待新 SHA 验证。
- WP0 CLOSED；阶段 1 G0 COMPLETE；阶段 1 G1 IN_PROGRESS；阶段 1 G2–G4 与阶段 2–10 仍 NOT_STARTED。没有修改代码、数据库、Migration、测试逻辑或 CI workflow。


## 2026-12-27 — 阶段 1 G1 权威文档交叉检查补充（ADR-032 / GOV-ARCH-006 范围一致性）

- 本轮开始 HEAD：`153e48cfb2768c171b54b100783519995ea277a0`；Push CI Run `52071115298` success；PR CI Run `52071119065` success。PR #72 保持 Open / Draft / Unmerged。
- 交叉检查发现 ADR-032 在决策登记册中仍将基础 UI 适用范围写成“全平台现有及未来应用”，与 ADR-033 的 Web 应用边界不一致；同时 GOV-ARCH-006 摘要仍使用“全平台统一基础 UI”表述。已统一为所有 Web 应用及其基础 UI，不要求纯共享库、SDK、CLI、Worker 或无 Web UI 的服务采用 Web 组件体系。
- 文档权威规范对 PLATFORM-DECISION-REGISTER 的定义已改为“平台架构与工程决策登记册”，明确其中可包含平台级及范围受限的模块/产品决策；单项决策不因收录于该登记册而扩大适用范围。
- 文件变更：`document-authority-and-conflict-resolution.md`、`PLATFORM-DECISION-REGISTER.md`、`PLATFORM-REQUIREMENTS-TRACEABILITY.md`、本台账。文档生命周期登记册中上述文件均已是 AUTHORITATIVE，本次未改变其生命周期状态，无需修改登记册。
- 沿用 ADR-032 / ADR-033 / GOV-ARCH-006 / GOV-ARCH-007，不新增 GOV ID；不修改 G0 冻结目标、范围、非目标、依赖或验收条件。WP0 CLOSED；阶段 1 G0 COMPLETE；阶段 1 G1 IN_PROGRESS；G2–G4 与阶段 2–10 维持 NOT_STARTED。
- 本批新 SHA 的 Push/PR CI 待执行并验收；PR #72 不得合并、不得转 Ready。


## 2026-12-27 — 阶段 1 G1 权威文档基线收口

- 最新分支 HEAD / PR #72 HEAD：`9b3b8868198ae3d3cdb00c264df4c50234b39a28`；PR CI Run `52071652888` completed/success，Shared CI Job `161007648337` success。通过文档治理与中央矩阵校验、TypeScript 类型检查、Drizzle 空库基线/部署幂等性/审计 ACL/回滚重试/历史 Prisma 归档/无物理 FK 与 Trigger 检查、Unit + PostgreSQL Integration Tests、测试后 ACL/Trigger 清理核验及 Next.js Production Build。
- 阶段 1 G1 权威文档与 ADR 交叉核验完成：复核全局索引、决策登记册、文档权威与生命周期、ADR-001–ADR-033、数据库/API/安全契约、运行时、检索、审计、测试、模块准入、Web/UI、媒体专项和 Calendar 领域边界；确认没有未解决的权威规范冲突。
- 关键适用边界均已明确：Next.js/UI 仅 Web 应用；PostgreSQL/Drizzle/drizzle-zod 仅关系型数据库及 TypeScript 数据访问；PgBouncer 仅生产 PostgreSQL；媒体专业模型/流程/工具仅媒体业务；Calendar 领域规则仅 Calendar。历史 Prisma migration 仅只读存档，不作为初始化/运行依赖。
- 结论：阶段 1 G1 标记 COMPLETE，文档基线 SHA 为 `9b3b8868198ae3d3cdb00c264df4c50234b39a28`。G0 继续 COMPLETE；G2 准入但尚未开始；G3/G4 与阶段 2–10 保持 NOT_STARTED。GOV-ARCH-007 的专项规范误标全局自动语义检查仍按 G2/G3 分流，不能因人工 G1 复核而标记完成。
- PR #72 保持 Open / Draft / Unmerged；未合并、未转 Ready、未改写历史。本次仅更新中央矩阵与执行台账，不修改应用代码、数据库、Migration、测试逻辑或 CI workflow。
- 下一步：启动阶段 1 G2，在现有中央矩阵中建立 G0 验收条款、G1 权威规范/ADR、实现入口、测试断言和 CI 门禁的双向追踪；先完成映射和缺口分流，不提前开展 G4 实现。


## 2026-12-27 — 阶段 1 G2 首轮双向追踪

**阶段与准入**
- WP0 保持 CLOSED；阶段 1 G0 COMPLETE；阶段 1 G1 COMPLETE；阶段 1 G2 进入 IN_PROGRESS。阶段 1 G3/G4 与阶段 2–10 的 45 个单元仍 NOT_STARTED。
- G1 文档基线：`9b3b8868198ae3d3cdb00c264df4c50234b39a28`。
- 当前现状快照 / 本轮开始 HEAD：`2195deae02b89cc36e99eeb6bfbd398ce0433fe2`。
- 收口提交 CI：PR Run `52072178318` / Shared CI Job `161009321672` completed / success；Typecheck、Drizzle baseline/deploy/ACL/rollback、历史 Prisma archive、无物理 FK/Trigger、Unit/PostgreSQL Integration Tests、测试后 ACL/Trigger 清理、Next.js Production Build 均通过。
- PR #72 继续 Open / Draft / Unmerged；本轮未改变 PR 生命周期。

**G2 首轮工作**
- 复用 `PLATFORM-REQUIREMENTS-TRACEABILITY.md` 原有 50 单元矩阵和现有 GOV ID，未创建新 ID、平行矩阵或状态系统。
- 将阶段 1 G0 的七项冻结要求逐项映射到 G1 权威规范、相关 GOV ID、当前实现入口、现有测试/断言、CI job 和缺口。
- 增加实现入口反向索引，明确当前单根 Next.js 应用、单数据库、共享 schema/Pool、缺少 workspace/contracts/SDK/per-app CI/跨 app security boundary 的事实。
- 将候选现有实现与目标架构验收分开：现有 Drizzle/认证/审计/测试门禁只能证明当前单体能力，不证明 SSO/Calendar 独立化。
- 没有修改应用代码、数据库、Migration、测试逻辑或 CI workflow；没有启动 G3/G4。

**当前缺口与下一步**
- G2 首轮映射已建立，但尚需完成缺口责任阶段/依赖复核、测试断言清单与逐项状态校准；G2 保持 IN_PROGRESS。
- 目标 package/workspace 与依赖边界归阶段 1 G4；跨应用 contracts/SDK 的首期结构归阶段 1 G4，授权/审计运行语义分别归阶段 2/6/8；物理无 FK 规则归阶段 3，Drizzle 权威/历史 Prisma 归阶段 5；SSO 独立 DB/deploy 归阶段 6，Calendar app/DB/test/deploy 归阶段 7，跨应用 E2E/生产恢复部署归阶段 10。
- G3 自动门禁需在 G2 完成后复核；不得提前修改 workflow 或用当前 Shared CI success 冒充 G3。
- PR #72 保持 Open / Draft / Unmerged，不合并、不转 Ready、不改写历史。


## 2026-12-27 — 阶段 1 G2 双向追踪收口

**阶段与 CI**
- 本轮开始 HEAD：`139e0792d43544b2d3df28169c720bdcb7d9e7cf`；其 G2 首轮追踪 PR CI Run `52072822575` / Job `161011316793` completed / success。
- PR #72 仍 Open / Draft / Unmerged；branch HEAD 与 PR HEAD 一致。本轮不改变 PR 生命周期。
- WP0 CLOSED；阶段 1 G0/G1/G2 标记 COMPLETE（本收口提交仍须由自身精确 SHA 的 PR CI 最终确认）；阶段 1 G3 NOT_STARTED，G4 与阶段 2–10 未准入。

**G2 收口内容**
- 在既有中央矩阵中为七项 G0 冻结要求补齐目标正向/负向测试断言、失败语义、测试责任阶段、G3/G4 门禁责任及跨阶段依赖。
- 对当前已有测试明确其仅验证单体行为；目标 workspace/package、跨应用所有权、双数据库隔离、契约兼容、per-app CI、PDP/PEP bypass 等测试仍标记 MISSING，不虚构测试已存在。
- 所有 MISSING/PENDING 均已映射到阶段 1 G3/G4 或阶段 2/3/4/5/6/7/8/9/10；未分配缺口为 NONE。未新增 GOV ID、未建立平行矩阵或状态系统。
- 更新阶段 1 G2 的双向入口索引和当前精确 CI 证据；确认 Shared CI 通过不能替代目标架构边界验收。
- 没有修改应用代码、数据库、Migration、测试逻辑或 workflow；未启动 G3/G4 实施。

**下一步**
- 本收口提交 PR CI 通过后，启动阶段 1 G3：复用现有 Shared CI，实施 package/import/server-browser/变更影响等可自动验证硬门禁，并为门禁本身建立正向/负向测试。
- G3 未通过前不得进入 G4 运行实现；阶段 2–10 仍按严格顺序等待阶段 1 CLOSED。


## 2026-12-27 — 阶段 1 G2 CI 验收与 G3 设计基线启动

**开始时基线**
- Branch / HEAD：feat/opaque-rfc9807-prototype / 1854c61539a98e8eb757070a200ca0caf8af892e。
- PR #72：Open / Draft / Unmerged；PR HEAD 与分支 HEAD 一致。
- G2 收口提交 PR Shared CI Run 52073511071 / Job 161013491253 completed / success；Typecheck、Drizzle baseline/deploy/ACL/rollback/archive/catalog、Unit + PostgreSQL Integration Tests、测试后 ACL/Trigger cleanup、Next.js production build 均通过。

**本轮文档工作**
- G2 从“CI 待确认”更新为 COMPLETE；没有把通用 Shared CI 成功误作 G3 验收。
- 依据 G2 七项 G0 要求与责任分流，建立 G3 设计基线：package graph、TS AST import、browser/server 传递依赖、change-impact / required-job coverage 和既有 Shared CI 接入。
- 明确 root-only 当前仓库兼容模式；真实 workspace/app/package 创建、源码移动、独立 DB、per-app build/deploy 和 PEP/PDP runtime 仍严格留在 G4 或阶段 2/6/7/8/10。
- 新增权威实施文档 docs/architecture/stage-1-monorepo-sso-g3-boundary-gates.md，登记到现有 Document Lifecycle Registry；未新增 GOV ID、未建立平行矩阵或状态系统。
- 本轮只更新治理文档；未修改业务代码、数据库、Migration、测试逻辑或 CI workflow。

**文件与状态**
- 中央矩阵：阶段 1 G0/G1/G2 COMPLETE；G3 IN_PROGRESS；G4 NOT_STARTED；阶段 2–10 全部 NOT_STARTED。
- 执行台账：当前工作树与 G3 任务树已更新；Drizzle 候选证据继续归阶段 5，不单独建立进度章节。
- 新增文件：docs/architecture/stage-1-monorepo-sso-g3-boundary-gates.md。
- 本轮提交及新 SHA 的 Push/PR CI 待执行；CI 通过前 G3 仅为设计完成，不得标记代码/门禁验收完成。
- PR #72 保持 Open / Draft / Unmerged，不合并、不关闭、不转 Ready、不改写历史。

**下一步**
1. 先提交本 G3 设计基线并由 Shared CI 验证文档治理与矩阵。
2. 设计基线 CI 通过后，实施纯策略模块、AST scanner、fixture tests 和 Shared CI step；尽量合并为一个实现提交。
3. G3 精确 SHA 的完整 PR Shared CI 通过后才进入阶段 1 G4。


## 2026-12-27 — 阶段 1 G3 静态边界门禁实现批次（CI 待验收）

**前置证据**
- G2 收口 PR Shared CI Run `52073511071` success。
- G3 设计基线提交 `da27b078dc3b0df57be8f10273fcd538529a352f` 的 PR Shared CI Run `52074182902` success（43/43 steps）。
- PR #72 保持 Open / Draft / Unmerged；分支与 PR HEAD 一致。

**实现内容**
- 新增纯策略 `scripts/lib/monorepo-boundary-policy.mjs`：workspace package graph、唯一 package 名、workspace dependency 解析、依赖方向、循环依赖；TypeScript AST import/export/dynamic import/require 抽取；跨 app/shared reverse import 检查；client 入口直接及本地传递依赖 server-only/DB/Node module 检查；changed path impact 与消费者传播；required CI job owner/observed job fail-closed 验证。
- 新增执行器 `scripts/check-monorepo-boundaries.mjs`：读取 root/workspace manifests、扫描 TS/JS 源码、读取 tsconfig alias、使用 PR base/push before SHA 计算 changed paths，检查当前 Shared CI job 和强制门禁。
- 新增 `tests/monorepo-boundary-policy.test.mjs`，纳入 unit suite；新增 100% 行/分支/函数覆盖率命令。源码与测试由中央需求追踪矩阵及 Git 提交追踪；Document Lifecycle Registry 仅登记 Markdown 文档，不登记源码/测试文件。
- 更新 package scripts 与既有 `.github/workflows/ci-checks.yml`，在 Typecheck 之前执行 G3 门禁；未新增 workflow/job、未改 PR/Push 复用方式。
- 本批次不创建 apps/packages、不移动业务源码、不拆分 DB、不改变应用 runtime；G4/阶段2/3/5/6/7/8/10边界保持不变。

**当前验收状态**
- 代码、fixtures、测试和 Shared CI 接入已提交；新 SHA 的 CI 负责验证覆盖率、真实 root-only 扫描、类型检查、PostgreSQL 测试和 build。
- 100%覆盖率和完整 CI 结果尚未取得，不将 G3 标记完成；G4 继续 NOT_STARTED。

**下一步**
1. 检查新 SHA Push CI 与 PR Shared CI。
2. 若策略测试覆盖率或真实仓库扫描失败，依据日志修复后再提交。
3. 精确 SHA 的 PR Shared CI 全部成功，补齐中央矩阵与台账最终证据后，才启动 G4。


## 2026-12-27 — G3 首轮 CI 失败定位与维护脚本登记修复

- PR Shared CI Run `52074988629` 失败；失败步骤 `Enforce audit operation catalog coverage`。日志明确指出 `scripts/check-monorepo-boundaries.mjs` 与 `scripts/lib/monorepo-boundary-policy.mjs` 未进入 `config/audit-operation-catalog.json` 的 maintenanceScripts inventory。此失败是仓库已有“scripts 目录必须逐项登记”的治理约束被新文件触发，不是边界扫描本身失败。
- 同一 Run 中 `Enforce monorepo package/import/browser/server/change-impact boundaries` 已成功：root-only 模式识别 `carve-time-calendar`，required package 为根 package，required job 为 `ci`，扫描 235 个源码文件。
- 修复：将两项新增静态治理脚本登记为 `repository-validation` / `auditRequired:false` / `implementationStatus:read-only`，不伪装为需业务审计的运维操作；并将已声明的 `governance:test-monorepo-boundaries`（100% lines/branches/functions）接入现有 Shared CI。
- 本次失败后已修复并重新提交；精确 SHA 的 PR Shared CI 仍待验收。G3 保持 IN_PROGRESS，G4 保持 NOT_STARTED。


## 2026-12-27 — G3 100% 覆盖率通过与 Drizzle 静态扫描器误报修复

- PR Shared CI Run `52077359408`：G3 root-only 扫描成功；策略测试 100% 行、100% 分支、100% 函数覆盖全部通过；全部 43 项策略测试通过（当前 CI step 数量 43）；类型检查也通过。
- 完整 Shared CI 随后在 `Verify shared Drizzle PostgreSQL pool contract` 失败。日志定位到 `scripts/check-drizzle-runtime-contract.mjs` 的 `legacyRuntimePattern` 扫描把 `scripts/lib/monorepo-boundary-policy.mjs` 内的 `@prisma/client` 禁止导入黑名单字符串误判为 Prisma runtime API。该文件是静态治理策略模块，不属于应用运行时。
- 修复：将 `scripts/lib/monorepo-boundary-policy.mjs` 加入 Drizzle runtime scanner 的 `excludedNonRuntimeChecks`；保留应用源码、数据库runtime、依赖清单的 Prisma-free 强制检查，不降低扫描器严格度、不改变运行时代码。
- 当前提交的完整 PR Shared CI 待重新验收。G3 仍 IN_PROGRESS，直到完整 CI 通过及中央矩阵/执行台账收口；G4 保持 NOT_STARTED。


## 2026-12-27 — 阶段 1 G3 package exports 与依赖声明边界补齐（CI 待验收）

- 在 G3 设计基线中已规定 package exports 子路径显式化、browser/server 不混用，以及跨 package import 通过 workspace dependency 与 exports contract；本轮实现补齐这些约束。
- `validatePackageGraph` 现在校验 wildcard exports、混合 subpath/condition 层级、无目标导出，以及 browser/client/server 导出目标的 server/DB/secret 与 browser/client 污染。
- `validateSourceBoundaries` 现在要求跨 package bare import 在源 package manifest 中声明 `workspace:` dependency，目标 package 显式 exports 被导入子路径；browser/client 入口拒绝 server subpath，server 入口拒绝 browser/client subpath；根导入必须有 browser/client condition 才能用于 client entry。
- 新增合法/非法 exports fixtures 与正负向 import tests。新策略需重新满足 100% 行/分支/函数覆盖并通过完整 Shared CI；G3 仍 IN_PROGRESS，G4 仍 NOT_STARTED。


## 2026-12-27 — 阶段 1 G3 验收收口

**G3 验收基线**
- 实现 SHA：`5268d3451c079be6dad751656121feff88166554`。
- PR Shared CI Run `52079389564` / Job `161032280199` completed / success。
- 52 项 G3 policy tests 全部通过；策略模块 100% lines / 100% branches / 100% functions。
- 真实 root-only 仓库扫描通过：根 package `carve-time-calendar`，235 个 TS/JS 源文件，required package `carve-time-calendar`，required CI job `ci`。
- Package graph、依赖方向、未知/重复 workspace dependency、循环依赖、AST import/export/dynamic import/require、跨 app 与 shared reverse import、client/server 传递依赖、显式 exports、源 package workspace dependency 声明、package export target 传递扫描、change-impact 和 required-job coverage 均有正/负 fixtures。
- 完整 Shared CI 通过：文档/治理 gates、typecheck、Drizzle contracts 与 empty baseline、PostgreSQL unit/integration、ACL/trigger cleanup、Next.js production build。

**收口清理**
- 删除仅用于诊断覆盖率的临时 V8 reporter workflow step 与测试辅助文件；正式 100% coverage gate 保留。
- 更新中央矩阵和本台账，将阶段 1 G3 标记 COMPLETE；本次清理/文档收口提交仍需新的精确 SHA PR Shared CI 验收。
- G4 保持 NOT_STARTED；最终提交 CI 通过后启动阶段 1 G4 实际 workspace/package 结构与源码迁移。仍不得提前拆分 SSO/Calendar 数据库、部署或实现 PDP/PEP runtime。
- PR #72 保持 Open / Draft / Unmerged。


## 2026-12-27 — 阶段 1 G4 文档先行准入准备

- G3 实现验收：SHA `5268d3451c079be6dad751656121feff88166554`；PR Shared CI Run `52079389564` / Job `161032280199` success；Push CI Run `52079383560` success。
- G3 收口清理与文档提交：SHA `b0d3b912fb895270a5e3588775bc192720c3d424`；PR Shared CI Run `52079817287` success；Push CI Run `52079812837` success。PR #72 仍 Open / Draft / Unmerged。
- 现进入阶段 1 G4 文档先行：新增实施蓝图，明确目标 workspace 为 `apps/sso`、`apps/calendar`、`packages/sso-contracts`、`packages/sso-sdk`、`packages/config`；先做源码/路由/API/Server Component/数据库 schema 与 query/认证会话/审计/测试/脚本的所有权冻结，再分批迁移。
- G4 仅实施 workspace 结构、package manifests、依赖方向、显式 exports、app 独立命令与根级编排；不提前拆分 SSO/Calendar 数据库（阶段 6/7）、不重写授权审计语义（阶段 2/8/9）、不执行部署分离（阶段 10），不改变 PostgreSQL/Drizzle/drizzle-zod 与无物理 FK 规范（阶段 3/5）。
- 本提交仅为文档与注册表/矩阵/台账更新，不创建 workspace、不移动源码、不改变运行时。当前 G4 仍 NOT_STARTED；待本提交完整 Shared CI 通过后，才将 G4 更新为 IN_PROGRESS 并开始实施。


### 2026-12-27：阶段 1 G4 蓝图 CI 格式校验修复

- 首轮蓝图提交 SHA `989d11659fd145f1cfc0e191a0d34d310966fba2` 的 PR Shared CI Run `52080458406` 失败，唯一失败步骤为 `Validate global requirement traceability matrix`。
- 原因：阶段矩阵的机器状态列必须严格使用 `NOT_STARTED` / `IN_PROGRESS` / `COMPLETE` / `PENDING` / `BLOCKED`；说明文字必须放在证据列。文档生命周期注册检查已通过。
- 修复仅将阶段 1 G4 状态单元格恢复为纯 `NOT_STARTED`，证据与下一步保留蓝图编制/CI准入说明；不提前启动 G4，不降低校验器约束。


### 2026-12-27：阶段 1 G4 蓝图准入 CI 通过，启动 Batch 0

**精确验收证据**
- G4 蓝图修复提交 SHA：`99ebff649dd7a802c29e34a75ab1f2cdd946046a`。
- Push CI Run `52080884561`：success。
- PR Shared CI Run `52080890916`：completed / success；唯一共享质量门禁 Job `161037112648`：completed / success。
- 分支 `feat/opaque-rfc9807-prototype` HEAD 与 PR #72 head 均为上述 SHA。
- PR #72 状态仍为 Open / Draft / Unmerged；base `feat/auth-key-infrastructure` 未变。

**状态更新**
- 阶段 1 G4 从 NOT_STARTED 更新为 IN_PROGRESS；G0/G1/G2/G3 保持 COMPLETE。
- G4 蓝图登记为实施中；Document Lifecycle Registry 中该蓝图继续保持 AUTHORITATIVE，不新增并行登记或进度系统。
- 当前进入 Batch 0：全仓资产所有权冻结、运行时入口清点与机器校验；之后才创建五个 workspace 骨架。
- 本次状态准入仅授权 Batch 0，不代表 workspace 已创建、源码已迁移或 G4 已完成。
- 阶段 2–10 继续 NOT_STARTED；WP0 保持 CLOSED；Drizzle 仍按既有规则纳入阶段 5任务，不另设独立进度栏目。

**下一步**
1. 从当前精确 HEAD 建立可核验的全仓资产清单，覆盖源码、路由、DB/Drizzle、身份安全、审计、测试、脚本、CI、文档和部署配置。
2. 补齐唯一 owner、目标路径、runtime、消费者、DB 归属、迁移批次、风险与验收证据，并加入 fail-closed 完整性检查。
3. Batch 0 骨架提交通过完整 PR Shared CI 与 Push CI 后，再进入 Batch 1；失败则先修复，不启动后续批次。


## 2026-12-27 — 阶段 1 G4 Batch 0：全仓资产初始清单

- 资产来源：Git tree `41c1eeb99a0de4cf000ff6408febfbdedc083a4b`，recursive tree 未截断，474 个 tracked blobs。
- 新增机器可读清单 `docs/architecture/stage-1-g4-asset-ownership-manifest.json`，逐项记录 path / owner / domain / runtime / target / shared / splitRequired / disposition / note。
- 初始归属统计：root-tooling=180、sso=126、calendar=157、platform-shared=11；13 项标记 REVIEW_REQUIRED，主要为跨域数据库runtime/聚合schema、layout/header、共享logger。
- 未核验消费者/动态依赖前不得移动业务源码；本提交不改运行时代码、数据库、Drizzle migration、测试行为或CI workflow；不创建workspace。
- 下一步：复核 REVIEW_REQUIRED 项和依赖图，补齐目标路径与运行时入口映射；添加fail-closed完整性验证后，再创建Batch 0 workspace skeleton。


## 2026-12-27 — 阶段 1 G4 Batch 0：首轮消费者与数据库边界复核

- 最新前置提交 `02474b5cb8ffc83977e90041f78d1a74ec2b6eef` 的 Push CI Run `52085517187` 与 PR Shared CI Run `52085524589` 均 completed / success；PR Shared CI 覆盖 Drizzle 空库 baseline、deploy 幂等、ACL、fixture rollback/retry、历史 Prisma migration archive、PostgreSQL Unit/Integration 与 Next.js production build。PR #72 仍 Open / Draft / Unmerged。
- 审阅根布局与导航：`app/layout.tsx` 调用 `getCurrentUser()` 并将身份信息传给客户端 `SiteHeader`；`components/site-header.tsx` 同时承载 Calendar 导航与登录/注册、账户菜单、头像、退出登录。二者仍 REVIEW_REQUIRED，必须先拆职责并定义受控 shell contract。
- 审阅数据库runtime：`lib/db/client.ts` 当前只有一个共享 pg Pool / Drizzle 实例。已确认直接消费者跨 Calendar 查询模块与 SSO session/security 服务；此为当前过渡runtime，不应在 G4 作为共享package或任一app的最终DB client直接搬迁。
- 审阅 schema：`index.ts` 聚合 Calendar 与 SSO 表；`enums.ts` 混合 Calendar/Auth enum；`validators.ts` 通过 drizzle-zod 为两域生成持久化schema，且明确不是HTTP DTO。保持单一聚合schema现状至阶段5权威验收，再按阶段6/7分库拆分。
- 审阅 migration：Drizzle Kit config 指向唯一聚合 schema 和唯一 migration目录；`0000` baseline 同时包含 Calendar 与 Auth 对象；`0001` 在 `calendar_migrator` / `calendar_runtime` 角色下配置权限并限制 `AuthAuditEvent`。快照与journal继续属于同一迁移序列。G4不得拆迁移authority或重写baseline。
- `lib/observability/logger.ts` 是 Node server structured logger，已确认 DB client 直接引用；完整消费者图和规范化平台runtime owner仍未确定，不复制实现、不把它塞入 `sso-sdk` 或 `config`，也不擅自扩充五包目标。
- 本轮将上述事实、未完成证据和阻塞写入 G4 蓝图与资产清单；13项全部继续 REVIEW_REQUIRED。GitHub code search 当前无可用索引结果，所选文件核验不能替代完整 AST/import/route/transaction graph。
- 本次仅更新治理文档与资产证据，不改运行时代码、数据库、migration、测试行为或 CI workflow；不创建 workspace、不移动业务源码。

**下一步**
1. 用可复现的全仓 AST/import 扫描补齐所有 importer/consumer，覆盖 server route、layout、transaction helper 和 logger。
2. 为每个混合 DB/schema/migration 资产补齐表级 owner、数据库归属、迁移批次、依赖风险和 unit/integration/HTTP 验收映射。
3. 解决 logger 的唯一承载边界，并在现有 monorepo G3 gate 中加入 manifest 完整性与 REVIEW_REQUIRED 阻断校验。
4. 只有全部 13 项完成明确处置且门禁通过后，才创建 Batch 0 workspace skeleton。


## 2026-12-27 — 阶段 1 G4 Batch 0：直接 importer 扫描扩展

- 首轮审计提交 `915ddefdb7c9f2285f2a607008ebed98ddc21517` 的 Push CI Run `52086467181` success；PR Shared CI Run `52086471628` completed / success。全部文档/矩阵/G3门禁、TypeScript、Drizzle baseline/deploy/ACL/rollback/archive、PostgreSQL Unit/Integration、清理和 production build 步骤通过；PR #72 仍 Open / Draft / Unmerged。
- 扩展文本级扫描至全部 72 个 `lib/**` 与 156 个 `app/**`、`components/**`、`scripts/**`、`tests/**` TS/JS 源文件，共 228 个文件。`lib/db/client.ts` 的直接 importer 已按路径完整记录在资产清单中，涵盖 Calendar 与 SSO；`components/scripts/tests` 未发现直接 DB client/schema/logger alias 引用。
- 在 228 个扫描文件中，`lib/observability/logger.ts` 的唯一已确认直接 importer 为 `lib/db/client.ts`；`logEvent` 未发现其他调用点。仍需解决规范化平台观测 runtime 的唯一 owner，不能复制实现或擅自增加第六个 workspace package。
- 当前 Git tree recursive 未截断，475 tracked blobs；资产清单已补入自身条目，归属统计更新为 root-tooling=181、SSO=126、Calendar=157、platform-shared=11。
- 扫描是文本级直接引用检查，不等同于持久化 AST/transitive import graph 或 transaction call graph。13项仍全部 REVIEW_REQUIRED；本轮无运行时代码、数据库、migration、测试行为或 CI workflow 变更，不创建 workspace。

**下一步**
1. 将直接 importer 证据纳入现有 G3 AST 扫描器的机器可读输出，补齐 relative/dynamic import、re-export、transitive graph 和 route-to-service 依赖。
2. 建立 table/query/transaction ownership 与测试层映射，按 SSO/Calendar 拆分混合壳的具体责任和验收。
3. 决定 logger 的规范化平台 runtime 承载边界，并为 13 项逐一给出可审计处置。
4. 全部 REVIEW_REQUIRED 清零且 fail-closed 校验通过后，才创建 workspace skeleton。


## 2026-12-27 — 阶段 1 G4 Batch 0：资产清单 fail-closed 门禁实现

- 直接 importer 证据提交 `b9f6cc0eac7767ad4072a6104f446cd38d46ae7f` 的 Push CI Run `52086948121` 与 PR Shared CI Run `52086952437` 均 completed / success；TypeScript、全部 PostgreSQL tests、Drizzle contracts/baseline/deploy/ACL/rollback/archive、G3 gates 与 Next.js production build 通过。
- 在现有 `scripts/lib/monorepo-boundary-policy.mjs` / `scripts/check-monorepo-boundaries.mjs` 中扩展资产清单校验，没有建立平行扫描器：校验 tracked path 一一覆盖、无重复/遗漏/虚构路径、owner/runtime/domain/target/shared/splitRequired/disposition/note 完整性、owner 统计、reviewRequired 双向一致、source/summary blob 数一致。
- 增加 workspace 准入阻断：只要 `pnpm-workspace.yaml` 声明 workspace 且清单仍有 REVIEW_REQUIRED，就 fail closed；当前 root-only 结构允许显式登记的待复核项继续存在，避免为了清零而提前迁移代码。
- 新增正/负向策略测试；既有 100% 行/分支/函数覆盖门禁继续适用。当前13项未处置前禁止创建workspace骨架或移动业务源码。
- 本次实现提交的精确 SHA CI 待验收；本轮仅修改现有治理脚本、测试和台账，不创建新 tracked paths，不改业务runtime/DB/migrations。


## 2026-12-27 — G4 资产门禁首轮 CI 失败与修复

- 提交 `97b59b91e8e1af0e98bb56c8edf8ec2cab8046a4` 的 Push CI `52087444297` success；PR Shared CI `52087450396` 在 `Enforce monorepo package/import/browser/server/change-impact boundaries` 失败。
- 唯一失败原因：`git ls-files -z` 的 NUL delimiter 在 checker 中被转义为普通反斜杠加字符 `0`，导致完整 tracked-path 列表被视为单一路径；不是 manifest 缺项或 owner 统计错误。
- 修复：使用真正的 NUL 分隔符，并补齐重复 entry path、无效 path 类型、空 owner/runtime vocabulary、重复 review summary、malformed review item 等负向测试；保留 fail-closed 完整性与 workspace 阻断语义。
- 本修复提交需重新执行精确 SHA 的 PR Shared CI；不降低覆盖率、不删除断言、不放宽门禁。


## 2026-12-27 — G4 manifest gate 100% coverage补齐

- 修正后的 NUL 路径读取使 G3 boundary gate 本身通过；PR Shared CI `52087723692` 随后在既有 `monorepo-boundary-policy` 100% coverage 子门禁失败，未覆盖两条 summary 分支：`reviewRequired` 非数组拒绝分支，以及 review path 数量不一致分支。
- 已补充对应负向测试，并增强 stale summary fixture 同时覆盖长度不匹配与重复路径；不降低100% line/branch/function门槛。
- 当前修复提交的 Push/PR Shared CI 待验收。


## 2026-12-27 — 阶段 1 G4 Batch 0：混合数据库与应用壳边界复核

- 精确基线 `8609f2200734ddda39071016f42c894aaea066e3` 的 Push CI Run `52087954891` 与 PR Shared CI Run `52087960489` 均 completed / success；PR #72 仍 Open / Draft / Unmerged。
- 递归 Git tree 未截断；资产清单覆盖 475 tracked blobs，owner counts root-tooling=181、SSO=126、Calendar=157、platform-shared=11。机器可读 JSON 资产清单由本 G4 权威实施蓝图引用；现有 DOCUMENT-STATUS-REGISTRY 只覆盖 Markdown 文档，因此不登记 JSON 资产清单。
- 审阅全部 31 个 `app/api/**/route.ts` Route Handler 的直接 import 边界：认证、账户、设备、凭据、OPAQUE recovery、password reset 入口使用当前共享 DB client/session/security services；Calendar festivals/settings/holiday administration 使用 Calendar 专属 Drizzle service/query modules，同时共享 session boundary。该结果是直接入口审阅，不声称完成 transitive/transaction graph。
- 从七个 schema 模块确认 24 张 PostgreSQL 表：auth-core 5、auth-keys 2、auth-recovery 4、auth-security 4、calendar 5、opaque-login-state 2、password-reset 2。另有 10 个 PG enums，分别涉及 SSO/auth、Calendar CustomFestivalScope 和 UserRole。
- `lib/db/client.ts` 仍是单一 pg.Pool + aggregate Drizzle schema runtime；manifest记录的直接 importer 为26个 lib 文件和26个 app 文件。`drizzle.config.ts`、0000 combined baseline、0001 audit/runtime ACL、两个 snapshots 和 journal共同构成一个跨域迁移权威，不能在G4拆分。
- `app/layout.tsx` 将 `getCurrentUser()` 结果传入混合 Calendar navigation / SSO account controls 的 `SiteHeader`。边界方向已明确为 Calendar shell/navigation + SSO SDK提供身份/账户视图；仍需 contract、loading/error/layout consumer 和UI/会话验收映射。
- `lib/observability/logger.ts` 只有 `lib/db/client.ts` 一个直接 importer和数据库池初始化/错误调用点。当前获批五包集合没有通用 server runtime package；不能把平台logger塞入 app、SDK或开发config，也不能复制或擅自新增第六包，故保留为显式架构阻塞。
- 13项 `REVIEW_REQUIRED` 全部保留；本轮仅更新资产证据、中央矩阵、执行台账、蓝图和文档注册表，不改业务runtime、DB、migrations、测试行为或CI workflow，不创建workspace。

**下一步**
1. 在现有 AST/import boundary gate 的基础上生成持久化 relative/dynamic/re-export/transitive graph，并把31个API入口映射到service/query/transaction helper。
2. 按24张表建立 table→query/service→route→unit/integration/HTTP test 的所有权与验收映射，明确审计表特殊ACL边界。
3. 补齐 root layout 与 SiteHeader 拆分后的 SSO SDK browser/server contract 和UI/session测试清单。
4. 解决平台 server logger 的唯一承载边界；13项未完成有证据处置且门禁通过前，不创建workspace骨架或移动业务源码。


## 2026-12-27 — G4 资产清单注册范围校正

- `822a9ae8feee014bbb4d585ba1325919e65fa028` Push CI Run `52088992914` success；PR Shared CI Run `52088997762` 在 `docs:check-registry` 失败，错误为 `Stale document registry entry: docs/architecture/stage-1-g4-asset-ownership-manifest.json`。
- 根因：现有 `scripts/check-document-registry.mjs` 明确只发现和登记 Markdown 文档；把 JSON 资产清单加入该 registry 属于超出注册表既定范围。该门禁行为正确，不修改脚本、不扩大注册表范围、不降低门禁。
- 已撤销 JSON manifest 的错误 registry entry；JSON 清单继续作为 tracked machine-readable G4 inventory，由 AUTHORITATIVE G4 Markdown blueprint 引用，并由现有资产清单校验器验证 tracked-path 覆盖与一致性。
- 本轮只修正文档登记和台账，不改运行时代码、数据库、测试行为或 CI workflow；修复提交的 Push/PR Shared CI 待验收。


## 2026-12-27 — G4 文档注册范围修复通过 CI

- 修复提交 `1a0058f780477c166831530442dd9a6a1e0d2efb` 保持 JSON 资产清单不进入 Markdown-only document lifecycle registry；JSON inventory 继续由 AUTHORITATIVE G4 blueprint 引用，并由现有 asset-manifest gate 校验。
- Push CI Run `52089160677` completed / success；PR Shared CI Run `52089165059` completed / success；Job `161063583492` 的全部步骤 success，包括文档注册、50 单元追踪矩阵、G3 monorepo 边界、Drizzle lifecycle/baseline/deploy/ACL/rollback/archive、PostgreSQL Unit/Integration、静态 DB policy、TypeScript 与 Next.js production build。
- PR #72 head 与分支 HEAD 均为 `1a0058f780477c166831530442dd9a6a1e0d2efb`，仍 Open / Draft / Unmerged。
- 13 项 REVIEW_REQUIRED 不因文档修复或 CI 通过而自动解除；workspace skeleton、业务源码迁移、数据库拆分和 migration authority 拆分继续禁止。

**下一步**
1. 补齐表级 owner 与 query/service/route/transaction/test-layer 映射。
2. 将现有 G3 AST 边界能力用于持久化 relative/dynamic/re-export/transitive dependency graph，并审阅遗漏入口。
3. 完成 Calendar shell 与 SSO SDK 的 browser/server contract、loading/error 与 UI/session test mapping。
4. 明确 logger canonical runtime owner；不得复制 logger、塞入 config/SDK 或擅自新增第六个 package。


## 2026-12-27 — G4 Batch 0：路由、服务、事务与测试映射深化

- 本轮基线 `ce52f2cda8924bd1da3a1a427514684b8b7f3913` 的 Push CI Run `52089846490` success；PR Shared CI Run `52089849533` success，Job `161065820146` 的 45/45 steps 全部完成。PR #72 仍 Open / Draft / Unmerged。
- 代表性 SSO route→service 直接入口已核验：OPAQUE login start/finish → `opaque-login-state` / `opaque-login` / `login-audit` / session service；OPAQUE registration start/finish → `opaque-registration` + session context；logout → session destroy；profile PATCH → `account-profile-audit`；device list → `account-devices`；forgot/reset password → password reset token/email-control/consumption services。
- 代表性 Calendar route→service 直接入口已核验：festivals collection/item → `calendar-drizzle`；settings PATCH → `calendar-drizzle`；ChinaFestival administration → `calendar-drizzle`；annual schedule / statutory rules import → `calendar-version-drizzle` + `server/holiday-import`。
- 候选测试证据已确认：`opaque-login-http.integration.test.ts` 覆盖 OPAQUE login HTTP 单次 challenge/cookie 行为并触及多条 auth/account HTTP 路由；`opaque-login-routes.test.ts` 覆盖 feature disabled 的 route fail-closed；`calendar-data.integration.test.ts` 覆盖 Calendar DB/service ownership、审计同事务、并发版本更新和失败回滚；`account-profile-audit.integration.test.ts` 覆盖 profile/avatar 读写与审计原子性；`auth-persistence.integration.test.ts` 覆盖 session/device/recovery/password reset 并发与事务回滚。以上为候选映射，不等同于 31 条路由均有独立 HTTP 断言或 24 张表均达到逐表覆盖。
- G3 `validateSourceBoundaries` 已用 TypeScript AST 提取静态 import/export、字符串字面量 dynamic import 和 require，并构造相对路径/alias 源码依赖边；另对 browser entry 执行传递 server-only 检查。但该 gate 只校验边界违规，不输出持久化完整依赖图；computed import specifier、运行时动态装载和部分外部包解析仍不能被视为完整图证据。
- `check-transaction-network-boundary.mjs` 只识别数据库 transaction callback 内的已知直接 HTTP/SMTP 调用名称；它不追踪 callback 调用的 helper 函数体，不能替代跨函数 transaction call graph。`check-pr-test-mapping.mjs` 对 Draft PR 明确 defer，故 PR #72 当前 Draft 状态不构成其测试分层内容已通过的证据。
- `app/layout.tsx` 服务端读取 session 并向 `SiteHeader` 传递 `AuthUser|null`；`SiteHeader` 同时包含 Calendar navigation、登录/注册、account/avatar、logout，并直接消费 Next pathname。后续 contract 应拆成 Calendar navigation contract 与 SSO browser account-view/logout contract；匿名/已登录/过期 session、错误边界、键盘可访问性和 logout 结果需明确测试责任。当前尚未拆分。
- 24 表按 schema module 已确认，但 table→query/service→route→transaction→test 的逐表映射仍未完整。logger 仍只有 DB client 直接消费，五包目标没有可承载 server runtime 的既定包，继续作为 G4 阻塞项。
- 本轮仅文档/证据审查，无业务 runtime、DB、migration、测试行为或 CI workflow 变更；13 项 REVIEW_REQUIRED 保持不变，不创建 workspace。

**下一步**
1. 生成可持久化的完整源码依赖图，并对无法静态解析的 computed/dynamic edge 显式报告 unresolved，而非静默忽略。
2. 按 24 张表补齐 query/service/transaction helper 与路由/测试引用映射，标注缺失的逐表/HTTP assertions。
3. 形成 Calendar shell 与 SSO SDK 的 browser/server contract 及测试矩阵。
4. 解决 logger 唯一规范化承载边界；13 项全部有证据处置且现有 fail-closed gate 通过后，才可创建 workspace skeleton。



## 2026-12-27 — 阶段 1 G4 Batch 0：24 表所有权与验收映射深化

- 精确基线 commit `d87837b93f32d16dddd8c3cb5c653191402541ae`：Push CI Run `52092015131` success；PR Shared CI Run `52092021651` success；Job `161072780280` 全部 79 steps success。包含 Drizzle lifecycle、空库 baseline、deploy 幂等、Prisma 历史归档完整性、静态 DB policy、无物理 FK/Trigger、Unit/PostgreSQL Integration、审计 ACL/trigger cleanup 与 Next.js production build。
- 按七个 schema 模块登记全部 24 张表及领域 owner：auth-core 5、auth-keys 2、auth-security 4、auth-recovery 4、opaque-login-state 2、password-reset 2、Calendar 5。新增逐模块的 service/query 候选、测试候选与未验证缺口；候选集成测试不再被表述为逐表验收，所有未证实的 table→route→transaction→HTTP test 边继续 PENDING。
- 更新 G4 蓝图，明确 Calendar shell 与 SSO account control 的目标责任边界及候选 browser/server contract；DTO字段、错误类型、logout结果语义与消费者完整性仍待源代码审阅，不虚构 API。
- 记录未来持久化 AST 依赖图与 transaction helper call graph 的设计要求：静态/重导出/literal dynamic/require 边需带来源位置和解析状态；computed/unresolved runtime load 必须显式列为 UNRESOLVED。当前 G3 gate 不变，不提前修改 checker。
- logger 唯一直接 importer 仍为 `lib/db/client.ts`；现有五包没有通用 server-runtime package。未作出未经批准的 owner 决策；不复制 logger、不塞入 config/SDK、不新增第六包。
- 13 项 `REVIEW_REQUIRED` 全部保留；本批仅文档/证据更新，无 runtime、DB、migration、测试行为或 CI workflow 变更；不创建 workspace、不移动源码。PR #72 保持 Open / Draft / Unmerged。

**下一步**
1. 审阅 24 表对应 query/service 的完整静态引用和写入点，补齐遗漏的表级证据与实际测试断言。
2. 对 31 个 API handlers 逐项补齐 route→service→transaction/helper→HTTP test mapping，并区分没有独立HTTP断言的入口。
3. 追踪 root layout / SiteHeader 的所有消费者、状态和 CSS/可访问性测试，冻结 SDK DTO 与 logout 语义。
4. 对 logger 唯一 owner 形成可审计决策；完成全部 13 项处置后再运行现有 fail-closed gate。


## 2026-12-27 — 阶段 1 G4 Batch 0：精确 SHA CI 收口与下一轮审查边界

- Commit `c2be1df702b3700ac655c99ed9e13208b8bd1fc1`：Push CI Run `52093153827` completed / success；PR Shared CI Run `52093159291` completed / success；Job `161076446608` 全部已执行步骤 success。PR #72 head 与分支 HEAD 均为该 SHA，仍 Open / Draft / Unmerged。
- Shared CI 通过文档治理/注册、50单元矩阵、WP0时序、G3 monorepo边界及100%策略覆盖、TypeScript safety、Drizzle lifecycle/pool/empty baseline/deploy幂等/ACL/rollback、历史 Prisma archive、静态DB策略、无物理FK/Trigger、PostgreSQL Unit/Integration、ACL/trigger cleanup、Next.js production build。
- 该结果只证明当前 root-only repository state 的质量门禁，不解除13项 REVIEW_REQUIRED，不授权创建workspace、迁移源码、拆分数据库或重写migration。
- 24表的实际 query/write-site 与 transaction/helper/test assertions 尚未逐项证明；31路由的直接入口盘点不等于逐路由 HTTP 验收；shell/SDK DTO/logout语义仍待对照源码；logger规范化owner仍未解决。
- 下一批先完成逐表 query/write-site、逐路由 transaction/helper/HTTP result assertions、layout/header消费者与真实browser/server契约核验；再对13项逐项形成有证据的处置。持久化依赖/调用图必须复用现有G3实现并显式记录 unresolved edges，维持100%覆盖和fail-closed；全部阻塞处置前不创建workspace。


## 2026-12-27 — 阶段 1 G4：31 路由入口与 shell 契约审查

- 源代码基线 `fc34ebd03b140f64249d83d6eb5093bc630a35fe`；PR Shared CI Run `52093930125` / Job `161078968130` 45/45 steps success。PR #72 Open / Draft / Unmerged。
- 完成全部31个 API Route Handler 的直接 imports/methods 盘点；完成24张表/7个schema模块声明核验；抽查Calendar、session、auth persistence、OPAQUE login state、password reset、account device/profile服务的表引用。
- 关键发现：Calendar业务service当前直接引用SSO-owned `user`；SiteHeader同时承担Calendar导航与SSO账户UI并依赖Next router；logout handler不检查HTTP response/result即跳转；logger仍没有获批的server-runtime owner。
- 候选测试映射只作为待审阅起点；不能据此声称每条HTTP路由均有独立断言。必须核验status/body、DB outcome、audit outcome、rollback和拒绝语义。
- 13项 REVIEW_REQUIRED 保持打开；十个混合DB/schema/migration资产在阶段5/6/7前维持单一root maintenance authority；两个shell资产等待contract/test plan；logger owner未解决。
- 下一批：完成24表全部query/write/raw SQL/transaction helper证据、31路由候选测试的实际断言核验、Calendar/SSO browser-server契约；全部阻塞处置和现有fail-closed gate通过前不创建workspace、不移动源码。


## 2026-12-27 — G4 Batch 0：测试层级实证与精确 SHA CI 收口

- 精确 HEAD `c40f31f6f733bd11f42d44bdad48cf74deb68edb` 的 PR Shared CI Run `52094629052` completed / success；Job `161081186556` 的所有主步骤和 post-job cleanup 步骤成功。PR #72 仍 Open / Draft / Unmerged。
- 逐个读取 `opaque-login-http.integration.test.ts`、`opaque-login-routes.test.ts`、`calendar-data.integration.test.ts`、`account-profile-audit.integration.test.ts`、`auth-persistence.integration.test.ts`、`login-logout-audit.integration.test.ts`、`admin-api-schemas.test.ts`、`holiday-import.test.ts`。确认前两者分别提供条件启用的多路由HTTP集成场景和OPAQUE disabled route fail-closed断言；Calendar/profile/auth-persistence/login-logout四套测试为service/DB integration，不直接调用HTTP Route Handler；admin schema与holiday import是unit/schema-parser测试。
- 纠正测试映射口径：service/DB测试可以证明领域服务、事务、审计、并发和回滚，不得作为HTTP route coverage；单个多路由HTTP场景也不等于31条路由逐条具备独立HTTP status/body/DB/audit assertions。31条route direct-entry inventory仍完整，但per-route HTTP assertion crosswalk仍PARTIAL。
- 13项 `REVIEW_REQUIRED` 继续保留；24表实际query/write/raw-SQL/transaction-helper graph未完成；Calendar对SSO-owned `user` 的跨域依赖、root layout/SiteHeader混合责任、logout UI缺少可靠结果判断、logger缺少获批server-runtime owner均未解决。
- 本批只做源代码只读核验和文档记录，不修改runtime/schema/migration/test behavior/CI workflow，不创建workspace、不移动源码、不拆数据库。

**下一步**：逐路由补齐HTTP assertions映射；完成24表读写/事务调用链；冻结Calendar导航与SSO浏览器账户/登出契约；解决logger owner。完成全部阻塞和现有fail-closed gate前，继续保持root-only。


## 2026-12-27 — G4 Batch 0：CI 矩阵格式失败定位与测试执行范围澄清

- Commit `6e69d4511d05d93d150144f33bf2f20d57b54e06` 的 PR Shared CI Run `52095296200` 唯一失败步骤为 `Validate global requirement traceability matrix`；错误定位为阶段1 G4矩阵行少了末尾单元格分隔符，导致列数不符并将1:G4误判为缺失。当前只修复文档行格式，不修改策略代码或放宽检查。
- 追加核对 Shared CI workflow 与 integration runner：CI 运行 integration runner，但未设置 `OPAQUE_HTTP_TEST_ENABLED=true`；`opaque-login-http.integration.test.ts` 因显式 opt-in 条件而跳过。unit suite 执行 `opaque-login-routes.test.ts`，覆盖的是原型关闭时 login start/finish 返回404，不是启用状态下的HTTP登录场景。
- 此修正收紧证据表述：HTTP opt-in 测试源码存在且可显式执行，但不把它计入当前 Shared CI 已执行覆盖；service/DB integration 与HTTP route coverage严格分开。


## 2026-12-27 — G4 Batch 0：Route Handler / 表访问映射深化

- PR Shared CI Run `52095464947` 对精确 SHA `87382ab95c29abe034abcbe37a7544991e59cb46` completed / success，Job `161083904515` 45/45 steps success。PR #72 保持 Open / Draft / Unmerged。
- 重新从完整 Git tree 枚举31个 Route Handler，逐文件读取其导出HTTP methods和直接 `@/lib/*` service imports；形成逐路由入口清单并明确Calendar业务API与SSO账户/认证API的暂定owner。该清单不等于逐路由行为验收。
- 逐文件核验7个schema模块的24个pgTable符号与SQL表名；对20个认证/安全/领域集成套件进行HTTP vs service/DB分层检查，并补充Route Handler直接入口与服务模块的关系证据。
- 确认当前CI未启用 `OPAQUE_HTTP_TEST_ENABLED`，因此多路由OPAQUE HTTP场景在CI跳过；CI执行的OPAQUE disabled Route Handler测试仅覆盖login start/finish的404路径。不得把opt-in源码测试算作当前CI覆盖。
- 首轮表→服务引用图已记录；raw SQL statement-level read/write map和跨函数transaction/helper graph仍不完整。13项 REVIEW_REQUIRED 不变，shell契约与logger owner未解决。
- 本批仅更新治理文档与manifest证据，不改runtime/schema/migration/test behavior/CI workflow；不创建workspace、不移动源码、不拆数据库。

## 2026-12-27 — G4 Batch 0：Calendar shell / SSO account-control 契约审查

- 精确基线：59e8405722b510a52158134c60f94cf3e1f650c0；该基线 PR Shared CI Run `52096602506` / Job `161087581779` completed / success，所有步骤通过。PR #72 保持 Open / Draft / Unmerged。
- 逐文件核验 `app/layout.tsx`、`components/site-header.tsx`、`lib/schemas/auth.ts` 与 `app/api/auth/logout/route.ts`。root Server Component 调用 `getCurrentUser()` 并将 `AuthUser|null` 传入 client header；AuthUser 提供 nickname/hasAvatar/role。Header 混合 Calendar pathname/navigation/admin links 与 SSO login/register/account/avatar/logout；因使用 Next Link/usePathname，不可整体迁入 framework-neutral SDK。
- Logout handler 正常路径返回 `{success:true}`；client 不检查 response.ok/body/typed error，任何已解析的 fetch response 都触发 /login redirect；网络 reject 不具备显式失败 UI。现有服务层 logout/audit integration 不证明浏览器端成功/失败行为。
- 形成 Calendar shell / SSO account-view / server session resolver / browser logout command-result 的职责划分和测试场景清单。anonymous、USER、ADMIN、expired/revoked、SSO unavailable、logout success/HTTP failure/network failure、avatar unavailable、Escape/outside-pointer、keyboard、route transitions 均列为待验收场景。
- `PRINTABLE CALENDAR` 英文副标题属于既有 Calendar 产品UI要求，记录为后续 Calendar 应用阶段事项，不提升为全局架构约束。DTO字段/error discriminants和完整消费者审计未冻结，app/layout.tsx 与 site-header.tsx 仍 REVIEW_REQUIRED。
- 本批只追加蓝图、中央矩阵、执行台账和manifest证据；未修改runtime/schema/migration/test behavior/CI workflow，不创建workspace、不移动源码、不拆DB。

**下一步**
1. 对24张表继续逐语句登记Drizzle/raw SQL读写表、字段、事务边界及helper调用；对跨多表恢复完成路径逐条核对SQL statement与断言。
2. 补齐31条Route Handler的HTTP status/body/auth-denial/session-cookie/DB-before-after/audit/rollback证据，不能将service integration视作HTTP覆盖。
3. 对shell DTO序列化字段、logout错误discriminants和客户端失败呈现确定唯一责任，并查找/补齐实际组件测试证据。
4. 逐项处置13项REVIEW_REQUIRED；logger owner仍需明确架构决策，不能擅自增加第六包。


## 2026-12-27 — G4 shell audit CI matrix-format correction

- Commit `4712369654c6a5b12316a37bef612721760bee05` 的 Push CI Run `52097269347` completed / success；PR Shared CI Run `52097276261` 唯一失败步骤为 `Validate global requirement traceability matrix`。
- 日志明确报告矩阵第65行必须恰好六列、并因此无法识别 `1:G4`。原因是新增单元格中的 `AuthUser|null` 含未转义的 Markdown 表格分隔符 `|`，被解析成额外列。
- 已将矩阵文本改为 `AuthUser / null`；不修改门禁脚本、不放宽列数/状态规则。修复提交后重新执行 Push / PR CI。

## 2026-12-27 — G4 Batch 0：OPAQUE recovery completion 15 表 SQL / transaction 审查

- 精确源码基线：cf946902fa790d58183d4d929024414f586ad2fe；PR Shared CI Run `52097436347` / Job `161090267093` completed / success，45/45 steps。该 CI 对应上一提交 `cf946902fa790d58183d4d929024414f586ad2fe`。
- 对 `lib/security/opaque-account-recovery-completion.ts` 逐条SQL语句核验，确认15个不同表名及其SELECT/锁/UPDATE/DELETE/INSERT用途。该服务在单一READ COMMITTED事务内完成凭证替换、credentialVersion递增、恢复状态更新、旧授权状态撤销和最终审计写入；User仅锁定，不修改；不触及Calendar表；服务函数体无外部网络调用。
- 记录依赖锁顺序：challenge → User → UserCredential → PasswordResetToken → selected recovery/challenge → recovery tokens/codes → devices → sessions → enrollment challenges → secure channels → recovery challenges → OPAQUE login state/registration challenges。设备先于session，与设备撤销路径对齐。
- 逐项读取 `tests/opaque-account-recovery-completion.integration.test.ts`，确认7个集成用例：原子凭证替换和撤销、device-before-session锁顺序、并发single-use、跨owner与缺失logical parent、过期/旧credential/unsupported key拒绝、AuthAuditEvent插入失败回滚、AuthSession撤销失败回滚。
- 识别成功路径断言缺口：未逐项断言其他恢复记录全部REVOKED、所有恢复token全部consumed、所有pending recovery-registration challenge全部consumed、各依赖行精确数量；无效challenge UUID、空/超大registration record、missing recovery、invalid stored OPAQUE key/record、多reset token基数也缺少专门断言。
- 大多数用例采用 `withRollbackTransaction`；锁顺序和并发用例使用独立事务/连接并显式清理，不能要求强制塞进单一外层rollback。
- 蓝图新增§17，manifest新增 `opaqueRecoveryCompletionAudit` 与对应测试断言缺口；中央矩阵同步记录。仅文档/manifest更新，未修改runtime/schema/migration/test behavior/CI workflow。该专项映射已完成，但平台其余23张表、transitive transaction helper graph和31路由HTTP验收仍未完成。

**下一步**
1. 以相同方法优先完成跨函数事务调用图：枚举 transaction callback 内部调用的本地 helper，沿 helper 实现递归检查HTTP/SMTP/network/filesystem等外部I/O；区分静态证据与未解析动态调用。
2. 对剩余23张表按服务/statement补齐读写与字段影响映射，避免仅以schema符号出现作为访问证据。
3. 对31条Route Handler建立逐路由HTTP status/body/auth denial/session-cookie/DB before-after/audit/rollback crosswalk。
4. 继续逐项处置13项REVIEW_REQUIRED；logger owner与五包目标边界保持阻塞，不擅自引入第六包。


## 2026-12-27 — G4 Batch 0：Transaction helper 递归审查首轮

- 精确源码基线 `cd22301659ab4cba6313f0fdf782e7ab95124a98`；前序 PR Shared CI Run `52098123585` completed / success（Job `161092473795` 全部步骤通过）。
- 已完成选定Calendar与SSO事务callback/helper首轮递归审查；确认Calendar两个审计列表包装器显式传递tx，Calendar版本审计拒绝分支在主事务外单独写入，selected SSO helper使用传入事务，OPAQUE key-provider操作在事务外。
- 未关闭注入式 `complete(tx)`、可注入 `revokeSessions` 和剩余事务服务边；不宣称全仓事务helper图完成。
- 本批仅更新蓝图、中央矩阵和manifest证据；无运行时代码、数据库、migration、测试行为或CI workflow变更。24表其余逐语句映射与31路由HTTP crosswalk仍OPEN；13项 REVIEW_REQUIRED未减少。

**下一步**：追踪所有注入回调的具体实现和调用点；完成剩余事务服务helper递归；并行推进剩余23表statement/column map与31路由HTTP断言矩阵。


## 2026-12-27 — G4 Batch 0：Transaction callback 注入边界闭合与服务扩展审查

- 精确源码基线 `a4d445adc0be018e7e4368e9b712ebfe573dd19d`；PR Shared CI Run `52098745859` completed / success，Job `161094440067` 45/45 steps success。
- `completeRecoveryWithChallenge` 已审调用位于 auth persistence integration tests，回调仅测试局部操作/返回值/模拟失败，不属于已审生产Route Handler路径；未来若增加生产调用，必须约束其callback合同。
- Password-reset生产Route Handler不注入 `revokeSessions`，使用默认 `revokeUserAuthSessions(tx)`；唯一已审注入覆盖为测试回滚故障注入。两个此前的callback疑点按当前生产调用路径闭合。
- 扩展核验 account registration/devices/profile audit、OPAQUE recovery-code consume/store、registration、password change、key rotation、reset email-control/token persistence、session事务服务。
- SMTP投递位于password-reset token/email budget reservation事务之外，并在投递后用独立事务记录结果；OPAQUE key-provider wrap/unwrap也位于数据库事务之外。
- 事务helper全图仍PARTIAL_OPEN；未修改运行时代码/数据库/migration/test behavior/CI workflow。23表statement/column map、31路由HTTP crosswalk和13项REVIEW_REQUIRED继续OPEN。

**下一步**：继续核验剩余事务调用点/provider实现边界；按域完成表级SQL/Drizzle读写列映射，并开始逐路由HTTP结果断言证据。


## 2026-12-27 — 阶段 1 G4 Batch 0：Calendar 五表 statement/column 与路由测试缺口核验

- 审计基线：`9946e1c3af90868a7d031a62bf767b75464f015f`。本轮只读核验 `lib/calendar-drizzle.ts`、`lib/calendar-version-drizzle.ts`、`lib/db/schema/calendar.ts`、`tests/calendar-data.integration.test.ts` 与五个 Calendar HTTP 方法对应的三个 Route Handler 文件。
- 完成 Calendar 五张领域表 `CalendarSettings`、`CustomFestival`、`ChinaFestival`、`AnnualHolidaySchedule`、`StatutoryRuleSet` 的逐语句读写列、过滤谓词、锁、写入列、事务与测试证据映射；明确 `User` 仅作为 SSO-owned identity row 被锁定、`AuthAuditEvent` 由 Calendar service 写入但仍属 SSO 平台审计。
- Calendar 年度安排与法定规则版本变更使用事务级 advisory lock；成功审计与业务写入同事务，拒绝审计在主事务结束后使用独立事务。未发现本轮审阅的事务回调包含 HTTP/SMTP/filesystem/provider I/O。
- `tests/calendar-data.integration.test.ts` 提供 service/DB integration、并发版本序列化、审计失败回滚等证据；它不调用 Route Handler。tracked tests 中未发现 Calendar 专用 Route Handler HTTP integration suite，故 `GET/POST /api/festivals`、`PATCH/DELETE /api/festivals/[id]`、`PATCH /api/settings` 的HTTP断言仍缺失。
- 蓝图新增 §20；manifest 增加 Calendar statement audit、事务与测试层证据；中央矩阵与执行台账同步。仅文档/manifest更新，无 runtime/schema/migration/test behavior/CI workflow变更。13 项 REVIEW_REQUIRED 不变，workspace仍不准入。
- 下一批：继续 SSO 表逐语句列映射和事务/provider边界；随后按31路由逐项补齐 HTTP status/body/auth/session/DB-before-after/audit/rollback 证据。



## 2026-12-27 — 阶段 1 G4 Batch 0：19 张 SSO 表首轮 statement-level operation map

- 审计基线：`8cfaa63b461c05514e8969bbc258d20613598d50`。审阅 auth-core/security/recovery/key/login-state/password-reset schema modules，以及 auth-persistence、session、device-enrollment、account profile/registration、OPAQUE login/recovery/registration、password change/reset、rate-limit、key rotation 与 key registry scripts。
- 完成全部19张SSO-owned PostgreSQL表的首轮源语句读写操作映射；与此前 Calendar 五表映射及 OPAQUE recovery completion 15表专项图合并后，24张表均具备首轮 statement/read-write evidence。该结果不等于每个调用者、每列影响或所有Route Handler的完整验收。
- 确认 SMTP 邮件投递位于 token/budget reservation 与 delivery outcome 两个DB事务之间；OPAQUE DEK wrap/unwrap、protocol work、device proof verification、密码/token hash和key-file filesystem操作均位于本轮审阅的DB事务回调之外。AuthRateLimit定期清理是事务外best-effort DB delete，不是外部网络调用。
- 明确 `AuthKeyRotation` 当前已审源码仅证明串行化的rotation-start guard/insert，不能据此宣称完整rewrap/reconcile/retire lifecycle已实现。
- 新增蓝图 §21 与 manifest `ssoStatementAudit`，更新中央矩阵和执行台账。仅文档/manifest更新，无 runtime/schema/migration/test behavior/CI workflow变更。
- Commit `8cfaa63b461c05514e8969bbc258d20613598d50`：Push CI Run `52100151556` success；PR Shared CI Run `52100155631` / Job `161098969928` 45/45 steps success。PR #72 仍 Open / Draft / Unmerged。
- 下一批：对24表映射补齐仍未逐列确认的调用者与断言；完成31条Route Handler HTTP acceptance crosswalk；继续事务helper递归和13项REVIEW_REQUIRED处置。workspace仍不准入。



## 2026-12-27 — 阶段 1 G4 Batch 0：31 个 Route Handler 源行为与 HTTP 测试交叉映射

- 审计基线：`d697328a3171ad9bec15ce13a429bee8f6241aef`。重新读取全部31个 `app/api/**/route.ts`，核验导出HTTP methods、显式状态码字面量和直接服务依赖；既有完整route direct-entry inventory保持不变。
- 蓝图新增 §22；manifest 的 `routeHandlerAudit.behaviorCrosswalk` 增加31条路径的方法、显式状态码与HTTP测试处置；明确共享限流helper可能提供429、隐式200成功不一定以字面量出现。
- 核验 `tests/opaque-login-http.integration.test.ts` 源码涉及九条路径，但依赖 `OPAQUE_HTTP_TEST_ENABLED=true` 和隔离数据库/密钥；当前 Shared CI 未设置该flag，不能计为本轮CI已执行覆盖。当前CI执行的 `opaque-login-routes.test.ts` 只验证OPAQUE prototype关闭时 login start/finish 返回404。
- Calendar/admin/device/recovery等service/DB integration仍不能作为Route Handler HTTP覆盖；PR #72 Draft状态下 test-layer mapping gate defer，不视为测试映射通过。31条路由的实际HTTP status/body/schema/auth/session-cookie/DB-before-after/audit/rollback断言仍是G4开放项。
- Commit `d697328a3171ad9bec15ce13a429bee8f6241aef`：Push CI Run `52100707942` success；PR Shared CI Run `52100712989` / Job `161100758512` 45/45 steps success。PR #72 继续 Open / Draft / Unmerged。
- 本批仅文档/manifest更新，无runtime/schema/migration/test behavior/CI workflow变更；13项REVIEW_REQUIRED不变。下一批应把逐路由HTTP验收设计与实际测试实现纳入后续适当阶段，不提前创建workspace或移动源码。



## 2026-12-27 — 阶段 1 G4 Batch 0：transaction owner lexical inventory 与 logger owner证据

- 审计基线：`461f42541a1726deaeca793dfae671afef7a298b`。扫描全部72个 tracked `lib/**` TS/JS源码文件及31个Route Handler文件；识别23个lib模块中的50处字面量 `.transaction(` 调用/入口。31个Route Handler均无直接 `.transaction(` 调用。
- 识别SMTP调用仅来自 `POST /api/auth/forgot-password` 与 `POST /api/auth/opaque/recovery/start`；两者的数据库reservation/recovery/outcome均分离事务，SMTP在事务外。Key file filesystem、OPAQUE wrap/unwrap、protocol/proof验证和hash计算均在已审查的事务回调之外。
- 新增账户页审计、Calendar audit helper、login failure telemetry与password-reset request audit的失败语义分类；明确LOGIN_FAILURE和密码重置请求审计的best-effort异常，不能扩展到受保护成功写入。
- logger证据：`lib/observability/logger.ts`当前唯一直接importer为`lib/db/client.ts`，只支持Node stdout/stderr，不具browser-safe contract。五个workspace无合适通用server-runtime owner；新增第六package或其他shared runtime owner需要用户明确决策，未获批准不创建。
- 蓝图新增 §23，manifest记录lexical inventory、I/O分离、audit例外和logger owner decision；中央矩阵/执行台账同步。事务helper全图仍PARTIAL_OPEN；13项REVIEW_REQUIRED不变。
- Commit `461f42541a1726deaeca793dfae671afef7a298b`：Push CI Run `52101178985` success；PR Shared CI Run `52101182859` / Job `161102229247` 45/45 steps success。PR #72 保持 Open / Draft / Unmerged。
- 本批仅文档/manifest更新，无runtime/schema/migration/test behavior/CI workflow变更。下一批继续动态/间接调用递归图及剩余review dispositions；logger owner仍是需用户决策的阻塞项。



### 2026-12-27：阶段 1 G4 定向事务 helper 递归审查更新

- 最新已核验基线：4bb79f89b4aaf917e6dbf43323ba5de68681c97d；Push CI Run 52101669506、PR Shared CI Run 52101674550 均成功，PR Shared Job 161103862746 全部步骤成功。
- 本轮只读复核 Calendar 事务 helper、版本锁与拒绝审计、设备注册 proof/nonce 边界、密码重置 session-revocation dependency、OPAQUE recovery/registration、session cookie 与 persistence 边界，以及 login-failure / forgot-password best-effort audit 例外。
- 受保护成功写入的审计 helper在审查路径中复用调用方 tx；SMTP、密钥文件、OPAQUE key/provider、签名验证、密码/token hash 均位于 DB transaction 外；设备 enrollment 的 databaseNow(tx) 仅为事务内 PostgreSQL clock query。
- 密码重置的 revokeSessions(tx,userId) 生产路径使用默认 DB-only helper；可注入 throw 的覆盖仅在已审查测试回滚场景中发现。
- 事务 helper 全图仍 PARTIAL_OPEN；动态/计算导入、未枚举 provider 与全仓间接调用边尚不能宣称完整证明。
- 31条 Route Handler 的逐方法 HTTP status/body/schema/auth/session-cookie/DB/audit/rollback 验收仍未完成；不得用 service/DB integration 替代。
- 13项 REVIEW_REQUIRED 与 logger owner blocker 未减少；未创建 workspace、未移动源码、未改变 runtime/schema/migration/test/CI。
- WP0 保持 CLOSED；阶段 1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段 2–10 的 G0–G4 保持 NOT_STARTED。


### 2026-12-27：13项 G4 REVIEW_REQUIRED 资产处置分类

- 基线 SHA：`324e092d8e7a06e5141c16cea86239910a0a6fe5`；Push CI Run `52102271771` success；PR Shared CI Run `52102275991` success（79/79）。PR #72 保持 Open / Draft / Unmerged。
- 13项资产按四组分类：2项 root shell（G4拆分前置）；6项 Drizzle config/combined migrations/snapshots/journal（Stage 1保留root authority，Stage5/6/7验收）；4项 mixed DB client/schema/enums/validators（Stage1保留root authority，Stage5/6/7按DB ownership拆分）；1项 server logger（共享server-runtime owner未决）。
- 分类只明确保留策略、阶段归属和验收条件，不清除任何 REVIEW_REQUIRED，不授权新增第六包、workspace骨架、源码移动、数据库拆分或迁移修改。
- WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10 G0–G4 NOT_STARTED。


## 2026-12-27 — 阶段 1 G4：Calendar 五个公开 Route Handler 方法验收审查

- 审计基线：`c759e98e1dd25e8c23e98b28bbacaeeb64c63f73`。逐文件读取三个 Calendar Route Handler：`/api/festivals`、`/api/festivals/[id]`、`/api/settings`，覆盖 GET/POST/PATCH/DELETE 五个方法；同时核验 `tests/calendar-data.integration.test.ts` 的实际调用对象。
- 已记录各方法源代码可观察的输入校验、401/404/422/413/201/200/500分支、成功响应schema，以及所需DB before/after、身份/所有权、审计原子性和审计失败回滚HTTP断言。详见G4蓝图§26与manifest `reviewAudit.calendarRouteAcceptanceAudit`。
- 确认现有 Calendar PostgreSQL integration tests 调用领域/持久化服务，不经过 Next.js Route Handler；不能视为HTTP status/body/auth/request parsing覆盖。当前tracked tests未发现专用Calendar Route Handler HTTP suite。
- 本轮只增加审查证据和验收crosswalk；未修改测试行为、运行时代码、schema、migration、workspace或CI workflow。五个方法HTTP验收仍未实现，不能据此减少31路由总体缺口。
- PR #72 保持 Open / Draft / Unmerged。基线 `c759e98e1dd25e8c23e98b28bbacaeeb64c63f73` 的 Push CI Run `52102809919` success；PR Shared CI Run `52102814396` success（79/79）。


## 2026-12-27 — 阶段 1 G4：Calendar Admin 路由验收审查

- 审计基线：`a95ded2c71817c92689e43be8f1fded657ec3dbc`。覆盖六个 Admin Route Handler 文件、十个导出HTTP方法。
- 已记录管理员权限/会话拒绝、输入和YAML解析、1 MiB导入体限制、版本冲突、响应状态和DB/audit验收断言。详情见G4蓝图§27和manifest `reviewAudit.calendarAdminRouteAcceptanceAudit`。
- 现有集成测试调用service/persistence函数；YAML测试只覆盖解析；schema测试只覆盖schema。均不能替代真实Next.js Route Handler HTTP测试。
- 本轮仅更新G4证据文档，不改测试、运行时代码、schema、migration、workspace或CI。Calendar公开路由5个方法与Admin路由10个方法的HTTP acceptance仍开放。
- 上一提交 `a95ded2c71817c92689e43be8f1fded657ec3dbc` 的Push CI Run `52103509612` success，PR Shared CI Run `52103515738` success。PR #72保持Open / Draft / Unmerged。


## 2026-12-27 — 阶段 1 G4：SSO / account Route Handler acceptance crosswalk

- CI 先决检查：commit `29731131f7661efe710e428e9ef13705a4fbffa1` 的 PR Shared CI Run `52104054604` completed / success；Job `161111495861` 全部 79 steps success。Push CI Run `52104049874` success。PR #72 保持 Open / Draft / Unmerged。
- 以该源码基线完成 SSO/account 22 个 Route Handler 文件、24 个 HTTP 方法的直接服务边界与显式状态码源观察；蓝图新增 §28，manifest 新增 `reviewAudit.ssoRouteAcceptanceAudit`。与 Calendar 公开 5 方法（§26）及 Admin 10 方法（§27）合计，31 个 Route Handler 文件 / 39 个方法均已纳入分域源码/验收缺口 crosswalk。
- 现有 `tests/opaque-login-http.integration.test.ts` 只覆盖九条路径的 opt-in 场景，需 `OPAQUE_HTTP_TEST_ENABLED=true`、隔离测试数据库及非 root file-key provider；当前 Shared CI 未设置 opt-in flag，因此该场景未执行。普通 CI 的 `tests/opaque-login-routes.test.ts` 只验证 OPAQUE login start/finish 两个方法在原型关闭时返回 404。
- Service/DB integration、schema 与 parser tests 不调用 Route Handler，不得算作 HTTP acceptance。Logout 仍需验证 HTTP failure、network failure、revoked session 与客户端呈现。24 表逐列/调用者图、事务 helper 动态/间接边、shell DTO/logout contract 和 13 项资产处置仍未完成。
- 本批仅修改蓝图、机器可读资产清单、中央追踪矩阵和执行台账；无 runtime/schema/migration/test behavior/workspace/CI workflow 变更。workspace skeleton、源码移动、数据库拆分仍不准入。
- 下一步：继续补齐 24 表逐列访问和事务 helper 间接调用图，并完成 shell consumers/DTO/logout contract；随后评估 13 项 REVIEW_REQUIRED 的证据处置。logger owner 仍未决，不擅自新增第六包。


## 2026-12-27 — 阶段 1 G4：24 张表 / 225 列 Drizzle schema inventory

- 先核验提交 `8eb377896aa95a41715fae08e4398c228259f0fa` 的 Push CI Run `52104848632` success，PR Shared CI Run `52104853651` success（Job `161114109135` 45/45）；PR #72 保持 Open / Draft / Unmerged。
- 逐一读取七个 Drizzle schema 模块，提取24张表、225列的property/physical-column/builder声明，写入manifest `reviewAudit.schemaColumnInventory`。
- 对身份/session/device、OPAQUE login/registration/recovery、password reset、key rotation、rate limit、Calendar persistence/version/audit服务进行限定范围的正向字段引用扫描，记录于 `reviewAudit.serviceFieldUsageAudit`。
- 该结果不宣称列级CRUD闭包：raw SQL、tagged SQL、whole-row select、spread/computed access、脚本与测试断言仍需单独追踪；没有把未命中字段判为unused。现有19张SSO表和5张Calendar表的operation-level audit状态不升级。
- 本批仅更新G4蓝图§29、manifest、中央矩阵和执行台账；无schema/migration/runtime/test/CI/workspace变化。下一步追踪raw SQL和whole-row读集，关联调用者与测试断言，再补齐逐列读写/过滤/更新/删除路径。


## 2026-12-27 — 阶段 1 G4：Raw SQL / tagged SQL / whole-row projection 首轮追踪

- 先核验精确 HEAD `a1f9c0195148b2420ea6aea5b17900f2b97491cb`：Push CI Run `52105664833` success；PR Shared CI Run `52105669354` success，Job `161116715060` 79/79 steps success。PR #72 仍 Open / Draft / Unmerged。
- 审阅此前20个服务文件和5个数据库/维护脚本，补充 raw SQL、tagged SQL、`execute()`、PostgreSQL行锁/条件更新/advisory lock、全行 `select()` 与未投影 `returning()` 的源证据；来源文件SHA及详细范围记录于 G4 蓝图§30和manifest `reviewAudit.rawSqlWholeRowAudit`。
- CalendarSettings、StatutoryRuleSet、AnnualHolidaySchedule、CustomFestival、ChinaFestival存在全行读取；Calendar若干写入返回完整行；`scripts/register-auth-key-metadata.ts` 对 OpaqueServerKeyVersion 全行锁定读取。25文件限定范围未发现字面量 `SELECT *`，但不能据此声称全仓无此类SQL。
- 本轮只完成部分源模式审查，不等于SQL AST全覆盖、24表逐列CRUD闭包或测试断言闭环；剩余全仓源文件、动态SQL、caller reachability、whole-row消费字段和route/test assertions继续OPEN。无运行时代码、schema、migration、测试行为、workspace或CI workflow变更。
- WP0 CLOSED；阶段1 G0/G1/G2/G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED。13项 REVIEW_REQUIRED、logger owner blocker不变；workspace skeleton与源码迁移仍不准入。


## 2026-12-27 — 阶段 1 G4：OPAQUE 恢复完成跨表 SQL 与路由入口补充审查

- 精确基线 `67749df9f24e96f0255eb8285d7e605d43b2763b` 的 Push CI Run `52106324985`、PR Shared CI Run `52106329516` 均通过；Shared CI Job `161118848936` 为79/79 steps success。PR #72保持Open / Draft / Unmerged。
- G4蓝图§31及manifest `reviewAudit.routeAndRecoveryRawSqlFollowup` 记录 OPAQUE恢复完成服务的跨表SQL锁序、凭据替换、授权状态撤销、审计原子性与集成测试后置断言。覆盖并发单次成功、跨owner引用、dangling logical parent、过期/旧credentialVersion等分支。
- 明确区分生产服务窄 `RETURNING` 与测试端全行 `select()`。密码重置route采用token窄投影、数据库时钟过期谓词、事务前密码hash、事务服务消费；预查与事务消费之间的并发语义仍需追踪。
- 本轮为目标性补充审查，不是全仓SQL闭包或逐路由HTTP验收；无运行时代码、schema、migration、测试行为、workspace或CI workflow变化。
- WP0 CLOSED；阶段1 G0/G1/G2/G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED。13项 REVIEW_REQUIRED、logger owner blocker仍未解除。


## 2026-12-27 — 阶段 1 G4：密码重置预查 / 事务消费与HTTP证据追踪

- 先核验上一提交 `6c1cbc0d36818c0454ae42c1d8deb8b3f0346825` 的 PR Shared CI Run `52107481476` completed / success，且 run head SHA 与提交完全一致；PR #72 保持 Open / Draft / Unmerged。
- G4蓝图新增§32，manifest新增 `reviewAudit.passwordResetTransactionAndRouteFollowup`。审阅 reset-password Route Handler、消费服务、token reservation、session revocation、password-change和相关PostgreSQL/opt-in HTTP tests，并记录来源文件SHA。
- 已确认事务前token candidate lookup不作为最终授权；事务内按 User → UserCredential 顺序锁定，按 token id + owner + digest + PostgreSQL expiry 条件删除并要求单行返回；User锁与密码变更/重置预留路径共享，现有service integration证明同一token并发消费仅一个APPLIED。
- APPLIED路径在同一事务更新密码、插入/递增credentialVersion、撤销Session及其授权状态、清除其余reset tokens并写入PASSWORD_RESET_COMPLETED/SUCCESS审计。测试覆盖owner transplant、并发单次消费、成功状态变更、注入撤销失败回滚和OPAQUE账号拒绝。
- 初步记录曾将密码重置成功审计/回滚测试标记为缺口；后续复核已更正：tests/password-credential-audit.integration.test.ts已断言PASSWORD_RESET_COMPLETED/SUCCESS metadata并注入审计写入失败验证整体回滚。当前未闭合的是HTTP operationKey与审计行关联、invalid/expired/replay/OPAQUE不支持分支结果矩阵，以及opt-in HTTP测试未在当前Shared CI执行。
- 本批仅更新既有G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


## 2026-12-27 — 阶段 1 G4：密码凭据审计证据更正与 OPAQUE 恢复逐表 SQL 映射

- 先核验文档提交 47a9fae2b8eae3965b9363fbf3c611ff38d3f8cb：Push CI Run 52108553782 success；PR Shared CI Run 52108558975 success，Job 161125985460 45/45 steps，run head SHA 与提交一致。PR #72 仍 Open / Draft / Unmerged。
- 复核发现 tests/password-credential-audit.integration.test.ts 已专门断言 PASSWORD_RESET_COMPLETED/SUCCESS、credentialVersion/session count metadata，并注入 audit INSERT failure 验证密码、credential、Session、token 和审计写入整体回滚。已修正§32与manifest此前“缺少成功审计/回滚测试”的不准确表述。
- 当前剩余审计缺口不是 service-level success/rollback：而是 Route Handler operationKey 与实际HTTP持久化审计行的关联、invalid/expired/replay/OPAQUE-unsupported分支的适用审计结果矩阵。catalog已标记该operation auditRequired=true、outcomeCoverageStatus=pending；不预设匿名无效token探测必须产生可归属账号的事件。
- G4蓝图新增§33、manifest新增 reviewAudit.recoveryCompletionSqlStatementMap：对 completeOpaqueAccountRecovery 精确列出31条SQL语句、15张表的读/过滤/锁定/更新/删除/返回列及事务锁顺序；区分生产窄SQL投影与集成测试全行 select() 读集。
- 本批仅追加既有G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


## 2026-12-27 — 阶段 1 G4：全仓查询模式扫描与新增 Calendar 全行读取证据

- 先核验文档提交 07d80baf11514464bda434998d278d842fa633a3：Push CI Run 52109269836 success；PR Shared CI Run 52109276028 success，Job 161128242408 45/45 steps，head SHA 精确匹配。PR #72 保持 Open / Draft / Unmerged。
- 对205个TypeScript/JavaScript源文件执行Drizzle SQL/execute/whole-row select()/returning()/SELECT * 行模式扫描：lib 72、app/api Route Handler 31、scripts 44、tests 58；另定向检查Calendar年视图Server Component。详见蓝图§34与manifest reviewAudit.repositoryQueryPatternScan。
- 新发现两个Calendar生产整表读：lib/holiday-data.ts的getHolidayDataForYear读取完整StatutoryRuleSet与AnnualHolidaySchedule行；app/calendar/[year]/page.tsx读取完整ChinaFestival行，但向CalendarStudio只传key/name/dateRule/dateRuleSchemaVersion。现有Calendar persistence/version全行读写和register-auth-key-metadata维护脚本整行锁读仍保持。
- Route Handler源码未发现无投影select()/returning()；reset-password保留窄投影与clock_timestamp()过期谓词。26个测试/辅助文件存在全行读取或SQL模式命中，作为测试读集单独归类。未发现字面量SELECT *，但正则行扫描不能证明动态/拆分SQL不存在，也未闭合computed access、object spread、helper/caller图。
- 同步更正密码重置审计记录：专用password-credential-audit.integration.test.ts已覆盖成功事件metadata与审计失败回滚；剩余是HTTP operationKey关联及失败/过期/重放/OPAQUE不支持结果矩阵，而不是缺少服务层成功/回滚测试。
- 本批只更新既有G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


## 2026-12-27 — 阶段 1 G4：Calendar 三个全行读取点的调用者字段闭合

- 先核验文档提交 75eb644233e5d8289baeeef264e4b102fd0d119c：Push CI Run 52110172894 success；PR Shared CI Run 52110180389 success，Job 161131122925 45/45 steps，head SHA 精确匹配。
- 沿schema declaration、lib/holiday-data.ts、holiday-history parser、holiday import schema、Calendar年视图Server Component与CalendarStudio props追踪三处整表读取：StatutoryRuleSet、AnnualHolidaySchedule、ChinaFestival。
- 记录每张表全部声明列、SQL过滤/排序列、调用者实际消费列、页面DTO序列化列，以及仅在该调用者未消费但不能据此判定全局unused的字段。未收窄任何SELECT投影，没有修改业务行为。
- 蓝图新增§35，manifest新增 reviewAudit.calendarWholeRowCallerFieldAudit；阶段1 G4继续保持IN_PROGRESS，其他阶段状态不变。
- 本批仅更新既有G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


## 2026-12-27 — 阶段 1 G4：Calendar 管理历史与版本变更调用者扩展

- 先核验文档提交 8cfab9a0ae11fef6b602e3926a949d4171aa4f0e：Push CI Run 52110661031 success；PR Shared CI Run 52110666455 success，Job 161132675832 45/45 steps，head SHA 精确匹配。
- 扩展§35调用者映射：管理节假日历史页通过toAdminStatutoryRuleHistory/toAdminAnnualScheduleHistory消费完整历史DTO（含sourceYaml）；ChinaFestival管理GET/POST/PATCH的toResponse使用完整行；importStatutoryRules只消费前序行id/effectiveFrom/effectiveTo；setAnnualScheduleActive只消费year及返回id/year/isActive；setStatutoryRuleActive只消费effectiveFrom/effectiveTo及返回id/isActive。
- 这些版本变更路径存在未来显式投影候选，但当前只记录证据，不修改查询、返回结构或业务逻辑；ChinaFestival管理接口的完整行与当前严格response schema相符。
- 本批仅更新既有G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


## 2026-12-27 — 阶段 1 G4：Calendar 三表直接引用范围核验

- 先核验文档提交 20af115439377fa5514d720d3a03e354b7ac91e2：Push CI Run 52111196639 success；PR Shared CI Run 52111201735 success，Job 161134388206 45/45 steps，head SHA 精确匹配。
- 对lib 72、app/api 31、scripts 44、tests 58及非API app页面13个源文件执行StatutoryRuleSet/AnnualHolidaySchedule/ChinaFestival字面表名引用扫描。生产持久化owner集中于calendar-drizzle.ts、calendar-version-drizzle.ts、holiday-data.ts和seed-china-festivals.ts；app/api通过已审查的服务边界调用，Calendar年视图是唯一直接页面表引用。
- 测试直接引用集中在admin-api-schemas.test.ts、calendar-data.integration.test.ts和delete-user-fixtures.ts。它们提供schema/service/DB证据，不替代31个Route Handler HTTP验收。
- 蓝图新增§36、manifest扩展calendarWholeRowCallerFieldAudit.referenceScan。该扫描是字面标识符核验，不证明别名、生成查询、动态导入或字符串拼接SQL不存在。
- 本批仅更新既有G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


## 2026-12-27 — 阶段 1 G4：Root shell consumers、AuthUser DTO 与 logout failure contract 审查

- 审计基线 HEAD `89fa40cbb2c19b78f8fba55645b359567110f6d5`；Push CI Run `52112420562` success；PR Shared CI Run `52112424363` success，Job `161138281970` success。PR #72 继续 Open / Draft / Unmerged。
- 递归Git tree核验46个app blobs：只有一个 `app/layout.tsx`，没有nested layout/loading/error/not-found/template；root layout覆盖12个page entrypoints。审阅SiteHeader、AuthUser Zod schema、logout Route Handler及现有logout/session integration tests。
- AuthUser DTO字段为id/email/nickname/hasAvatar/role；SiteHeader组合Calendar导航与SSO账户展示，仍受Next Link/usePathname/React client hooks耦合，不能整体放入framework-neutral SDK。
- Logout handler仅在destroyAuthSession成功后返回{success:true}；client未检查response.ok/body，任何已resolve HTTP response都会跳转，network rejection没有明确UI失败状态。现有logout integration覆盖DB revoke/audit/idempotency/rollback，不覆盖HTTP handler或浏览器redirect。
- 发现SiteHeader仍展示英文副标题PRINTABLE CALENDAR；按既有Calendar UI要求列为领域UI验收项，不提升为全局架构规范。
- §37与manifest shellContractAudit已更新；shell仍PARTIAL_BLOCKED，两项shell资产保持REVIEW_REQUIRED。无runtime/schema/migration/test behavior/workspace/CI workflow变化；WP0 CLOSED，阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED。


## 2026-12-27 — 阶段 1 G4：SSO 持久化服务调用者与事务边界补充审查

- 先核验前一提交 `d0c75d819d5e829c87009dfd7f80d94f2fd63a24`：Push CI Run `52113951528` success；PR Shared CI Run `52113956068` success，Job `161143167309` 的全部79个步骤完成。PR #72 继续 Open / Draft / Unmerged。
- 以该精确 HEAD 复核 account-devices、account-profile-audit、opaque-account-recovery-email、opaque-login-state、password-reset、password-reset-email-control、auth-rate-limit、auth-key-rotation 八个服务文件；精确 blob SHA、已证实的持久化边界和未完成调用者/测试证据记录在 G4 蓝图 §38 与 manifest `reviewAudit.ssoPersistenceFollowup`。
- 观察到设备/账户资料路径的显式投影与事务内审计；OPAQUE恢复的User/Credential/Recovery/Token锁定及条件状态转换；OPAQUE login state的key-provider wrap/unwrap位于DB事务外；密码重置cooldown/token预留与邮件预算/熔断状态使用PostgreSQL条件更新；rate-limit使用原子UPSERT；key rotation启动具备锁定/串行化，但尚不能据此证明完整rewrap/reconcile/retire生命周期执行器。
- 该批为八个命名服务的定向源审查，不等于24表/225列完整CRUD、全仓SQL AST、全程序事务调用图或所有分支测试闭合。31个Route Handler HTTP验收仍OPEN；13项REVIEW_REQUIRED和logger owner blocker不变。
- 仅更新既有G4蓝图、manifest、中央矩阵和执行台账；无运行时代码、schema、migration、测试行为、workspace或CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED。


## 2026-12-27 — 阶段 1 G4：SSO 路由调用者、测试分层与密钥生命周期交叉审查

- 审计基线 `fa1ec35ba9586d5e58b48994f91076cd6f9f3aed`：Push CI Run `52114529993` success；PR Shared CI Run `52114535851` success。分支与PR #72 HEAD一致，PR保持Open / Draft / Unmerged。
- 逐文件读取9组路由：账户设备列表/撤销、profile、avatar、OPAQUE recovery start/confirm/verify-code、forgot-password、reset-password，并关联其服务层和测试源。精确blob SHA及路由/测试分层结论记录在G4蓝图 §39、manifest `reviewAudit.ssoPersistenceFollowup.routeCallerAndTestCrosswalk`。
- 证实账户设备列表、profile/avatar、OPAQUE邮件恢复和密码邮件控制已有服务/DB集成证据；这些不能替代真实HTTP status/body/header/cookie/client结果验收。OPAQUE recovery start在Next `after()`中执行账户查找和SMTP；SMTP在数据库事务外。当前多路由HTTP suite是opt-in，不能算作always-on Shared CI覆盖。
- Key provider测试覆盖DEK wrap/unwrap、上下文绑定、旧/新KEK兼容模拟；atomic key-file测试覆盖摘要CAS/并发写入/目录fsync不确定性；registry audit测试只读核对文件与DB。它们均不构成端到端KEK rotation生命周期。Runbook明确轮换服务、全局锁、preflight、prepare/switch/reconcile、envelope引用扫描、online rewrap和退役审批/命令尚未实现。不得对生产密钥执行轮换或手工删除旧KEK。
- 邮件预算/熔断已有并发预算、half-open单探测、旧generation迟到结果和PostgreSQL不可用测试；但仓库树中没有专门的 `auth-rate-limit` 测试文件，也没有专门的 `auth-key-rotation` 生命周期集成测试（此结论限于命名测试资产清单）。
- 仅更新既有G4蓝图、manifest、中央矩阵和执行台账；无运行时代码、schema、migration、测试行为、workspace或CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


## 2026-12-27 — 阶段 1 G4：Rate-limit 与 opt-in HTTP 覆盖范围精确复核

- 先核验精确 HEAD `eae0f007e1d28dc6ee5ade6b5cec01799c84aa3d`：Push CI Run `52115151385` success；PR Shared CI Run `52115157073` success，Job `161146944430` 全部步骤完成。PR #72 仍 Open / Draft / Unmerged。
- G4 蓝图新增 §39.4 / §40；manifest 新增 `reviewAudit.ssoPersistenceFollowup.optInHttpSuite` 和 `rateLimitAudit`。准确列出 opt-in HTTP suite 的九条路径，确认 `ci-checks.yml` 未设置 `OPAQUE_HTTP_TEST_ENABLED`，因此 Shared CI 通过不代表 opt-in 场景执行。普通 feature-disabled route tests 只覆盖 OPAQUE login start/finish 两个404分支；邮件恢复、设备、avatar 不在该 suite 内。
- rate-limit 源码审查确认：bucket key 为归一化 scope/identifier 的 SHA-256；IP 只在明确配置可信代理头时采信，现有 `client-ip.test.ts` 已覆盖代理信任、unknown fallback、IPv6、畸形/列表头；bucket UPSERT 原子更新；多 bucket 顺序消费且后续拒绝不会回滚此前 bucket；429 返回 Retry-After/no-store；清理每100次、仅 applicationDb、48小时阈值、异步且吞掉清理错误。
- 新增验收计划：独立连接并发阈值、窗口过期、hash隐私、部分消费、Retry-After与数据库/应用时钟边界、429 headers、cleanup success/failure。未新增测试或改变运行时行为，故 rate-limit 并发与清理语义仍 OPEN。
- 本轮只修改既有 G4 蓝图、manifest、中央矩阵和执行台账；无 runtime/schema/migration/test behavior/workspace/CI workflow 变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项 REVIEW_REQUIRED 与 logger owner blocker不变。


## 2026-12-27 — 阶段 1 G4：Calendar 管理 API 十个 HTTP 方法证据交叉审查

- 先核验当前基线 `4b1240ef195d3e0dd37a53ef3710e4b9489755d7`：Push CI Run `52115769545` success；PR Shared CI Run `52115776257` / Job `161148940337` success。PR #72 保持 Open / Draft / Unmerged。
- 逐文件读取六个 Calendar Admin Route Handler：China Festivals collection/item、Holiday Rules import/item、Annual Schedules import/item；覆盖十个 HTTP methods。将 handler 的 session/role gate、bounded JSON、Zod/YAML parsing、service call、HTTP outcome映射到对应服务和测试。
- 现有 `tests/calendar-data.integration.test.ts` 有26个命名 Calendar PostgreSQL integration scenarios，覆盖 ChinaFestival list/create/patch/activation/delete、annual/statutory imports与并发激活、管理员角色复核、国家范围限制、not-found failure audit、same-transaction audit facts及部分审计失败回滚。它们直接调用服务层，不调用这六个 Route Handler。
- `tests/admin-api-schemas.test.ts`只测UUID/active patch/China Festival分页查询schema；`tests/holiday-import.test.ts`只测YAML解析和领域验证。当前tracked test tree没有专门的Calendar Admin HTTP route suite。不能将service/DB测试等同于十个HTTP方法验收。
- 记录了一个必须按现状测试而非顺手修改的HTTP差异：`GET /api/admin/china-festivals` 的helper把匿名和非管理员统一映射403；POST及其他Admin handler则区分未登录401和非管理员403。China Festival GET重复query key为400、非法query为422；两个import POST使用1 MiB请求体限制。
- G4蓝图新增§41；manifest `reviewAudit.calendarAdminRouteAcceptanceAudit.handlerServiceTestCrosswalk`记录十方法、源码blob SHA、对应服务/测试及HTTP验收缺口；中央矩阵阶段1 G4行更新本轮精确CI证据与待办。
- 本轮只更新既有G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


## 2026-12-27 — 阶段 1 G4：Calendar 用户 API 五个 HTTP 方法证据交叉审查

- 先核验上一提交 `72c876a9471ad213fb80e0259b919da999e3a1c2` 的 PR Shared CI Run `52128064316` completed / success；Job `161188154188` 全部79个步骤成功，覆盖文档治理、静态策略、Typecheck、Drizzle 空库 baseline/deploy/ACL/rollback/archive、PostgreSQL Unit/Integration、无物理 FK/Trigger和Next.js production build。Push workflow中Shared CI job因开放PR而skipped；以PR Shared CI为本次完整门禁证据。PR #72保持Open / Draft / Unmerged。
- G4蓝图新增§42；manifest新增 `reviewAudit.calendarRouteAcceptanceAudit.handlerServiceTestCrosswalk`，覆盖GET/POST festivals、PATCH/DELETE festivals/[id]、PATCH settings五个方法，并记录handler/service/test对应关系、源blob SHA、状态码与HTTP缺口。
- 现有 `tests/calendar-data.integration.test.ts` 的26个命名PostgreSQL场景证明服务/DB层的可见性、角色复核、所有权、settings默认与保留、逻辑引用、审计与选定回滚；没有直接调用这三个Route Handler文件的HTTP测试。五个方法全部保持HTTP_ACCEPTANCE_OPEN。
- 与§41合计完成Calendar 15个HTTP方法的source→service→named-test crosswalk；不代表HTTP acceptance。仍待真实handler HTTP断言：status/body/schema/authentication、数据库前后状态、审计元数据/失败回滚。
- 本轮只更新既有G4蓝图、资产清单、中央矩阵与执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10全部G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


## 2026-12-27 — 阶段 1 G4：SSO 账户、设备、认证与恢复路由交叉审查

- 先核验提交 `b875cf0ab748f5cd5ce57e805bbac8d2228e46bf` 的 PR Shared CI Run `52128885452` / Job `161190787115` success，79/79步骤通过。覆盖治理文档、静态边界、Typecheck、Drizzle空库基线与deploy、ACL、rollback/retry、历史Prisma归档、PostgreSQL unit/integration、无物理FK/trigger和Next.js production build。PR #72保持Open / Draft / Unmerged。
- G4蓝图新增§43，manifest新增 `reviewAudit.ssoRouteAcceptanceAudit`，盘点18个SSO Route Handler方法，覆盖账户恢复码/密码/设备、设备登记、legacy login/register/logout、OPAQUE注册/恢复注册、恢复开始/确认/恢复码验证、forgot/reset password；记录handler源blob SHA、服务入口、可识别service/DB测试及HTTP缺口。
- 已识别测试证据包括account devices audit、login/logout audit、auth session version、device enrollment、OPAQUE registration/recovery、password reset request audit、email control等服务/数据库测试；不把它们误称为handler HTTP测试。18个方法全部保持HTTP_ACCEPTANCE_OPEN。
- §39既有SSO route/test crosswalk与本轮存在部分重叠，作为补充证据保留，不重复计算为验收。Logout client仍不检查response.ok/body且无显式网络失败状态；OPAQUE recovery registration完成后的旧session撤销/不新建session需要实际HTTP验收。
- 本批只更新既有G4蓝图、manifest、中央矩阵、执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10全部G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。

## 2026-12-28 — 阶段 1 G4：SSO auth-persistence 八表 statement / transaction / test crosswalk

- 首先核验提交 `945d27be5e08dad06ec4617d79af8f6b2c5874b2`：PR Shared CI Run `52131219211` / Job `161198301449` success，79/79 steps；Push Run `52131213923` success。分支 HEAD 与 PR #72 head一致；PR仍 Open / Draft / Unmerged。
- 读取 `lib/security/auth-persistence.ts`、`tests/auth-persistence.integration.test.ts`、`auth-core.ts` 与 `auth-security.ts` schema。新增蓝图 §44 和 manifest `reviewAudit.authPersistenceStatementMap`，覆盖四个函数、38个 operation sites、8张表及列级 read/filter/lock/write；将每个函数映射到命名PostgreSQL并发、过期、回滚、撤权和审计测试。
- 记录四种锁序：恢复完成 User→Credential→Device→Session→Challenge；设备撤销 Device→Sessions→Enrollment→Channels→Recovery；用户级撤权 User→Sessions→Enrollment→Channels→Recovery；单会话撤权 Session→Enrollment→Channels→Recovery。确认本次审查回调内无外部HTTP/SMTP、文件系统或key-provider操作；通用恢复callback的命名调用只在集成测试中出现。
- 设备撤销的 DEVICE_REVOKED 审计与状态变更同事务；LOGOUT审计为可选同事务写入；审计插入失败的设备撤销整体回滚已有专门测试。服务/DB测试仍不等于Route Handler HTTP验收。
- 本批仅更新既有G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0/G1/G2/G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED和logger owner blocker不变。
- 下一步：继续映射 `device-enrollment.ts` 与 `session.ts`，比较共享身份/会话/设备表的锁顺序和测试后置断言；不创建workspace、不迁移源码、不拆分数据库。

## 2026-12-28 — 阶段 1 G4：Device Enrollment 与 Session 30 个数据库语句点交叉映射

- 首先核验上一提交 `be273cb60fb6119a43abe4794d537b5a74223dfe`：PR Shared CI Run `52134882961` / Job `161210005539` completed / success，全部步骤通过；Push Run `52134876223` success。PR #72 head与分支一致，仍 Open / Draft / Unmerged。
- 新增蓝图 §45 与manifest `reviewAudit.deviceEnrollmentAndSessionStatementMap`。读取 `device-enrollment.ts`、`session.ts`、auth-core/auth-security schema、设备登记挑战/签发/完成、Session版本、OPAQUE Session、login/logout和Origin测试；同时复核 legacy login、OPAQUE login finish、logout、device enrollment start/finish五个调用路由。
- 定向映射30个数据库查询/语句点：设备登记18、Session 12。设备登记锁顺序 User→UserCredential→AuthSession→DeviceEnrollmentChallenge；证明验证在事务外，挑战/凭据/session状态在锁内重新验证；挑战消费、AuthDevice创建、AuthSession绑定和DEVICE_ENROLLED审计原子提交。Session创建以User行锁串行化，LOGIN_SUCCESS与AuthSession同事务；cookie在提交后写入。
- 既有命名测试提供一次性nonce摘要存储、挑战替换、并发签发/登出、proof重放/移植拒绝、并发完成单设备、审计失败整体回滚、凭据版本串行化、OPAQUE credential约束和logout审计回滚等数据库证据。服务测试不等于HTTP验收。
- 明确记录审计待决项：过期或credential-version失效的Session清理调用`revokeAuthSession`时未指定LOGOUT事件；需与平台审计事件目录核对是否要求专用自动撤销事件。两个设备登记handler仍缺直接HTTP测试。
- 本批只更新既有G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10全部G0–G4 NOT_STARTED；13项REVIEW_REQUIRED和logger owner blocker不变。
- 下一步：先解决审计事件语义的文档处置，再继续剩余SSO/Calendar语句映射；不提前创建workspace、不迁移源码、不拆分数据库。

## 2026-12-28 — 阶段 1 G4：Account Registration / Password Change / OPAQUE Registration 交叉审查

- 首先核验上一提交 `cd0a909d080aac87e509f25611a4d5be8ed42b31`：PR Shared CI Run `52135771238` / Job `161212882943` completed / success，45/45 steps；Push Run `52135765517` success。PR #72 head与分支一致，仍 Open / Draft / Unmerged。
- 新增蓝图 §46 和manifest `reviewAudit.registrationPasswordOpaqueRegistrationMap`。审查 `account-registration.ts`、`password-change.ts`、`opaque-registration.ts`、对应auth/calendar/password-reset schema、account registration/password credential/OPAQUE registration集成测试，以及register/password/OPAQUE registration start/finish路由和审计目录。
- 记录account registration在一个事务内写User、CalendarSettings、USER_REGISTERED审计；发现其资产owner为SSO但写入Calendar-owned settings，属于阶段6/7分库时必须处理的跨域初始化依赖。阶段1 G4不提前拆分或改写。
- Password change事务执行User→UserCredential锁定、密码hash compare-and-swap、credentialVersion递增、reset token清理、委托user-wide Session/安全状态撤销及PASSWORD_CHANGED同事务审计。审计失败回滚有专门PostgreSQL测试；路由提交后cookie清理与新Session签发尚缺HTTP故障分支验收。
- OPAQUE registration start/finish使用User作为串行化锁；现有测试覆盖挑战owner/单次消费、并发start替换、密码快照过期、credential version rollback、挑战过期及finish并发单胜者。缺专门audit INSERT失败回滚与真实Route Handler HTTP测试。
- Catalog四个operation均已有生产operationKey绑定，但outcomeCoverageStatus均pending。密码修改的事件目录包含PASSWORD_CHANGED/LOGOUT/LOGIN_SUCCESS；需核实user-wide revoke后destroyAuthSession幂等调用是否按设计不产生额外LOGOUT。本轮只记录待核实，不改语义。
- 只更新既有G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10全部G0–G4 NOT_STARTED；13项REVIEW_REQUIRED和logger owner blocker不变。
- 下一步继续剩余SSO与Calendar persistence statement maps，并扩展统一HTTP验收清单；跨数据库所有权问题按阶段6/7处理。


## 2026-12-28 — 阶段 1 G4：密码重置预留、消费、审计与 HTTP 调用链交叉审查

- 首先核验上一提交 `c19d3ee9b4549723924bb732be7b22a5cf60d53a`：Push CI Run `52136399140` success；PR Shared CI Run `52136404955` / Job `161214921766` success，79/79步骤完成。分支 HEAD 与 PR #72 head一致，PR仍 Open / Draft / Unmerged。
- 新增蓝图 §47 和manifest `reviewAudit.passwordResetConsumptionStatementMap`。逐文件复核 `password-reset.ts`、`password-reset-consumption.ts`、forgot/reset Route Handler、password-reset schema、请求审计 helper、命名PostgreSQL测试、rollback helper及两条Audit Catalog operation。
- 映射token预留的User条件更新/冷却锁、UserCredential scheme复核、旧token清理、PostgreSQL clock expiry、仅摘要入库；映射撤销路径的User锁→token删除，以及消费路径User→UserCredential→PasswordResetToken→Session/授权产物锁定与状态变更顺序。消费事务会重新校验token owner/digest/expiry，不信任事务外candidate lookup；成功时密码hash、credentialVersion、旧Session/授权产物撤销、token清理和PASSWORD_RESET_COMPLETED审计原子提交。
- SMTP仅在forgot-password路由中、token/email预算预留之后、数据库事务之外调用。请求审计PASSWORD_RESET_REQUESTED与token/email流程分离；catch分支尝试记录FAILURE审计，但不与此前预留/邮件副作用原子化。公开响应保持generic。
- `password-credential-audit.integration.test.ts`有成功和audit INSERT失败回滚的服务/DB断言；`password-reset-request-audit.integration.test.ts`验证匿名/已知用户请求审计和不保存email/token材料。opt-in HTTP suite包含forgot/reset路径，但Shared CI未启用 `OPAQUE_HTTP_TEST_ENABLED`；不能计为always-on HTTP验收。两个Catalog outcome仍pending。
- 未在本轮改运行时代码、schema、migration、测试行为、workspace或CI workflow。真实Route Handler HTTP分支、unsupported scheme/expired/replayed/concurrent consumption专门测试、全仓24表/225列闭合及事务helper传递图仍OPEN；WP0 CLOSED，阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS，阶段2–10全部G0–G4 NOT_STARTED，13项REVIEW_REQUIRED与logger owner blocker不变。
- 下一步继续剩余SSO维护/持久化与Calendar versioning/raw-SQL调用链映射，再合并现有HTTP验收清单；不提前创建workspace、不迁移源码、不拆分数据库。


## 2026-12-28 — 阶段 1 G4：KEK 轮换生命周期边界与 Calendar 版本持久化语句映射

- 首先核验上一提交 `f11cce79bda427ef089a3ec5ee70e38deabea7b1`：Push CI Run `52137178663` success；PR Shared CI Run `52137184694` / Job `161217432846` success，45/45步骤完成。分支HEAD与PR #72 head一致，PR仍Open / Draft / Unmerged。
- 新增蓝图 §48 和manifest `reviewAudit.authKeyRotationLifecycleMap`。审查 `auth-key-rotation.ts`、auth key schema、FileKeyProvider、atomic-key-file、key registry audit/registration脚本、命名单元测试和KEK runbook。
- 确认 `startAuthKeyRotation` 仅创建PREPARING意图：按ID确定顺序锁定old/new key rows，校验两端均为KEK、old为ACTIVE/RETIRING、new为PREPARED，检查无进行中轮换，并在SERIALIZABLE事务插入记录；23505/40001拒绝为null。Schema只有用途/不同ID CHECK和单一进行中轮换partial unique index，不声明物理FK。
- FileKeyProvider提供受保护文件读取和DEK wrap/unwrap；atomic-key-file提供协作写入锁、SHA-256 CAS、0600临时文件、fsync/rename及目录fsync不确定时保留锁；registry audit是只读对账；register脚本仅初始登记。上述基础设施不等于prepare/switch/reconcile/rewrap/retire执行器。
- 发现并修正文档不一致：KEK runbook原称AuthKeyRotation endpoints由外键保护，与当前schema及平台无物理FK规范冲突。现改为服务层锁定验证逻辑引用，purpose CHECK及partial unique index提供数据库约束。未改变schema/migration。
- 明确KEK生命周期缺口：无全局写入静默/锁、完整preflight、跨文件与DB崩溃恢复、wrapped-DEK持久化引用扫描（包括备份/离线消费者）、online rewrap、退役审批/命令及专用PostgreSQL重启/故障注入集成测试。不得据当前零行或registry audit结果退役旧KEK。
- 新增蓝图 §49 和manifest `reviewAudit.calendarVersioningStatementMap`。映射Calendar版本服务的User（SSO owner）、AnnualHolidaySchedule、StatutoryRuleSet、AuthAuditEvent四表。确认User角色FOR UPDATE、按country/year或country的pg_advisory_xact_lock、版本导入/激活/删除的事务顺序、成功审计同事务、拒绝审计另开事务。
- `calendar-data.integration.test.ts`具备独立连接并发导入/激活、单活动版本断言、非管理员拒绝、CN范围约束、not-found审计、拒绝审计失败关闭、成功审计原子性和mutation审计失败回滚证据。它们是服务/数据库测试；六个admin handler直接HTTP验收仍由§41保持OPEN。
- 本批只更新既有G4蓝图、manifest、中央矩阵、执行台账和KEK runbook；无runtime/schema/migration/test behavior/workspace/CI workflow改动。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10全部G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。
- 下一步继续剩余SSO维护/操作脚本及Calendar query service语句映射，再整合真实HTTP验收清单；不创建workspace、不迁移源码、不拆分数据库。


## 2026-12-28 — 阶段 1 G4：Calendar Settings / Festival 查询与 Server Component 读取路径交叉映射

- 首先核验上一提交 `dc0a3e45fcdded3992b1c56b9fcff9b5795dca70`：Push CI Run `52138095944` success；PR Shared CI Run `52138101931` / Job `161220370600` success，79/79步骤完成。分支HEAD与PR #72 head一致，PR仍Open / Draft / Unmerged。
- 新增G4蓝图§50及manifest `reviewAudit.calendarReadQueryStatementMap`，复核 `lib/calendar-drizzle.ts`、`lib/calendar-bootstrap.ts`、`lib/security/calendar-audit.ts`、Calendar用户Route Handler和命名测试。
- 映射CalendarSettings读取/UPSERT、CustomFestival按数据库当前角色过滤、ChinaFestival分页count/page、管理员节日历史读取及其User行锁和AuthAuditEvent同事务写入。确认缺失设置读取返回内存默认值而不创建行；空结果列表仍写入审计；敏感Server Component读取的审计写入失败会fail closed。
- 发现 `getCalendarBootstrap` 使用 `Promise.all` 并发调用settings与visible-festival服务，各自开启独立事务并分别写审计；不能声称两个结果来自同一数据库快照。该行为只记录为当前边界，不擅自修改。
- `calendar-data.integration.test.ts`提供服务/DB层默认值、逻辑User引用、角色复核、可见性、空结果审计、审计失败关闭和mutation rollback证据；`calendar.test.ts`验证日期/节日计算及历史DTO重验证。它们不等于直接Route Handler HTTP验收；§41/§42既有15个Calendar HTTP方法继续OPEN。
- 本批仅更新既有G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。
- 下一步继续剩余Calendar raw-SQL/query caller和SSO维护脚本映射，再整合真实HTTP验收清单；不创建workspace、不迁移源码、不拆分数据库。


## 2026-12-28 — 阶段 1 G4：SSO维护脚本、Seed数据所有权与Calendar查询辅助模块审查

- 先核验上一提交 `cd970c776f5114fc23a651388e198b741c5652f2`：PR Shared CI Run `52138870345` / Job `161222829877` success，45/45步骤完成；Push workflow检测到开放PR后按规则跳过重复Shared CI。PR #72仍Open / Draft / Unmerged。
- 新增G4蓝图§51及manifest `reviewAudit.ssoMaintenanceAndCalendarQueryCrosswalk`，复核key registry audit/metadata registration、admin/festival/system seeds、test-only DDL、audit ACL/catalog gates、legacy backup/restore脚本和Calendar holiday query/pure helper。
- 确认 `audit-auth-key-registry.ts`只读；`register-auth-key-metadata.ts`在SERIALIZABLE事务中锁定现有key metadata并仅插入缺失记录，不是rewrap/rotation executor。现有命名测试覆盖纯registry comparator和key-file primitives，但未识别到该脚本的进程级数据库集成测试。
- 确认 `seed-admin.ts`在同一事务内upsert SSO User并写CalendarSettings，与§46 account-registration一样存在跨域写入；须在阶段6/7解决，不在G4提前改写。Calendar festival seed和SSO system singleton seed按各自数据域记录。
- Test-only audit trigger cleanup要求test环境、显式测试目标、分离runtime/migrator角色和相同数据库身份；catalog export也被限制在test目标。Audit ACL脚本以calendar_runtime只读检查最小权限。
- 发现旧backup/restore脚本依赖Docker Compose单一db服务；restore会DROP public schema CASCADE。它们不符合当前本地无Docker Compose、数据库由用户管理的工作流；本轮未执行。备份加密/保留、恢复演练与目标拓扑归Stage10审查。
- Calendar `holiday-data.ts`并发执行两个独立SELECT，无共同快照；holiday-history/festival DTO/domain helpers为纯函数，不执行数据库IO。
- 本批仅更新G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED和logger owner blocker不变。
- 下一步继续Calendar剩余query/raw SQL调用和SSO维护脚本；补齐key metadata registration测试证据；不创建workspace、不迁移源码、不拆分数据库。

## 2026-12-28 — 阶段 1 G4：剩余运维脚本、数据库角色与 OPAQUE 引导边界审查

- 核验上一精确 HEAD `f0783bdc62fdc86a5aaac859f238676914f3f322`：Push CI Run `52139506740` success；PR Shared CI Run `52139511268` / Job `161224901830` success，`45/45` steps；PR #72仍Open / Draft / Unmerged。
- 新增G4蓝图§52与manifest `reviewAudit.operationalScriptOwnershipCrosswalk`，逐项审查15个剩余运维/引导脚本及package.json命令入口，记录每个源文件blob SHA。
- 数据库边界：target guard显式验证operation和数据库身份；role provisioning要求runtime/migrator/admin URL同一目标并要求生产库名二次确认，但其角色/owner/grant DDL是顺序执行、没有一个总事务，存在中途失败后的部分应用状态；reset脚本拒绝production但会DROP public schema CASCADE，必须严格按用户明确指定的隔离目标使用。
- SSO密钥引导：auth key file初始化要求POSIX非root、owner/mode检查、O_EXCL/O_NOFOLLOW、0600及fsync；OPAQUE server setup/dummy record使用digest-CAS原子替换并拒绝覆盖已有密钥材料。它们是operator bootstrap，不是runtime。
- OPAQUE测试工具：测试账号fixture要求loopback、精确匹配 `calendar_auth_test` 和测试URL，仅新增账号，但会把密码输出到stdout；malformed-input stress为7个独立子进程、每个入口5000次畸形输入并完成有效恢复握手，不属于always-on Shared CI。integration runner在测试进程之后仍执行audit-trigger cleanup，并独立报告cleanup失败。
- 交付边界：`deploy-ubuntu.sh`仍假设单个Next.js app、单个Docker Compose PostgreSQL和合并DB，必须在Stage10替换或正式退役；`sync-fonts.mjs`归Calendar Web build资产，但先删除旧输出再下载，失败可能留下不完整资产目录。
- 本批只更新既有G4蓝图、manifest、中央矩阵和执行台账；没有执行任何脚本，没有创建/修改本地数据库、密钥文件、容器或部署目标；无runtime/schema/migration/test behavior/workspace/CI workflow变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。
- 下一步：继续剩余Calendar raw SQL/query调用和SSO表字段/测试映射，随后整合31路由HTTP验收清单；G4准入阻塞未解除前不创建workspace、不移动源码、不拆分数据库。

## 2026-12-28 — 阶段 1 G4：Calendar 查询增长与版本锁/审计边界复核

- 精确基线 `4b63be1889fbacd356b5879d4c84080b18e2c631` 的 Push CI Run `52140359119` success；PR Shared CI Run `52140360809` / Job `161227649030` success，45/45 steps。PR #72仍Open / Draft / Unmerged。
- 新增G4蓝图§53与manifest `reviewAudit.calendarQueryGrowthAndVersionLockCrosswalk`，记录8个Calendar查询、服务、审计适配器、导入解析和Schema源文件blob SHA。
- `getHolidayDataForYear` 当前并发读取全部CN法定规则历史和全部年度安排，再在应用层过滤；全行投影包含未用于公开结果的`sourceYaml`，年度安排也读取其他年份。记录为数据增长后的读取放大风险，不宣称为当前正确性缺陷。Stage7应在测试固定法律生效/内置2025 fallback语义后，评估SQL过滤、列投影和查询容量阈值。
- `getCalendarBootstrap`设置与节日读取分别开启事务、分别写审计，没有共享snapshot；管理员分页count/page共用事务executor，但调用点没有显式更强隔离级别。是否要求页面读模型同一snapshot留待Stage7定义。
- 年度安排按country/year、法定规则按country使用transaction-scoped advisory lock；激活路径加锁后重新读取候选；成功审计与变更同事务，拒绝操作审计在变更事务结束后单独写入。Calendar audit adapter校验event/operation-key后写SSO-owned AuthAuditEvent；YAML parse/schema validation为纯前置步骤。
- 本批只更新既有蓝图、manifest、中央矩阵和执行台账；没有SQL/schema/index/isolation/runtime/test/workspace/CI workflow改动，没有运行本地DB或benchmark。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10均NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。
- 下一步继续对齐24表/225列字段到具体读写语句、31个Route Handler HTTP验收缺口和事务helper调用边界；Stage7/10接收数据增长性能任务。不得提前创建workspace、移动源码或拆库。



## 2026-12-28 — 阶段 1 G4：SSO 账户审计、登录失败遥测与 OPAQUE 恢复码生命周期交叉审查

- 核验上一提交 `15be84cbcf1dcf91a55ff0361f7df9e6a7e3058a` 的 PR Shared CI Run `52141184459` / Job `161230305583`：completed / success，79/79步骤全部成功；Push Run `52141180028` success。PR #72保持Open / Draft / Unmerged，branch HEAD与PR head一致。
- 新增G4蓝图§54和manifest `reviewAudit.ssoRecoveryCodeAndTelemetryCrosswalk`，复核account-page audit、login-failure audit、OPAQUE recovery-registration challenge、recovery-code consumption/issuance及直接HTTP caller。
- account-page audit在User行锁事务中写审计；命名测试验证session/device绑定、missing-user拒绝和audit-write fail-closed。login-failure audit则明确catch-and-continue并返回null，未找到专门故障注入测试；将其标为需Stage2/8确认的best-effort telemetry策略例外，不将其行为推广到其他受保护操作。
- OPAQUE recovery registration按User→UserCredential→Recovery→Challenge锁顺序重验，消费旧挑战并原子创建五分钟新挑战及审计；命名测试覆盖owner/version、过期、挑战替换和并发唯一pending。
- 恢复码消费按User→UserCredential→Recovery→Code锁定，以数据库时钟和条件更新保证单次消费并推进恢复状态；恢复码签发/轮换保存十个digest，fresh proof消费、code-set mutation和审计在同一事务。命名测试覆盖digest-only、INITIAL/ROTATE、失败证明、并发single-winner与audit rollback。
- Route Handler在签发事务callback中执行OPAQUE finishLogin，User/Credential锁覆盖密码学证明处理；未发现外部HTTP调用证据，但需测量锁持有时间。该路由只在opt-in HTTP suite中出现，当前Shared CI未启用，不能视为HTTP验收完成。
- 仅更新既有G4蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/workspace/CI workflow变化，无本地数据库/密钥/部署操作。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。
- 下一步：继续剩余SSO service/raw-SQL statement map和transitive transaction/helper graph；统一31个Route Handler HTTP验收矩阵；阶段2/8明确LOGIN_FAILURE遥测失败策略及OPAQUE proof事务锁时长验收。不得提前创建workspace、迁移源码或拆分数据库。


## 2026-12-28 — 阶段 1 G4：审计证据纠正与 OPAQUE 恢复完成逻辑引用/锁顺序复核

- 上一提交 `51fab542ab5b679512dd965a2279411db9700247` 的 PR Shared CI Run `52141868068` / Job `161232466920` 成功，45/45步骤完成。
- 对§54.1作证据纠正：直接读取 `tests/login-failure-audit.integration.test.ts`，确认它已经测试LOGIN_FAILURE正常记录的metadata隐私和审计INSERT失败时返回null/不落库。撤销此前“未找到专门失败测试”的判断；策略例外的治理分类仍开放，但不再列为缺失测试。
- 新增G4蓝图§55和manifest `reviewAudit.opaqueRecoveryCompletionLogicalReferenceFollowup`：核对OPAQUE recovery finish的User/Credential/Recovery/Challenge及依赖artifact锁顺序、credential CAS、批量撤销、审计原子性和测试。
- 直接测试证据：跨用户challenge→recovery引用、dangling recovery、missing credential拒绝；AuthDevice锁等待期间AuthSession未提前锁定；并发finish single-winner；AuthSession更新或审计插入失败时全事务回滚。Recovery-code consumption测试覆盖wrong owner、replay、并发竞争和审计失败回滚。
- 仅更新现有G4蓝图、manifest、中央矩阵、执行台账；无代码/测试行为/schema/migration/CI workflow/workspace/数据库/密钥/部署变更或执行。
- 下一步继续完整SSO statement/column map和跨函数transaction/helper graph；把challenge→recovery等逻辑引用证据纳入阶段3/4统一清单。31路由HTTP验收仍开放。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED和logger owner blocker不变。


## 2026-12-28 — 阶段 1 G4：SSO 认证持久化与 OPAQUE 登录执行边界补充审查

- 核验精确基线 `8ecf3dd0c22fee5d61f2c7ead0776f056f31a965`：PR Shared CI Run `52142477770` / Job `161234406795` completed / success，45/45步骤全部成功；Branch HEAD与PR #72 head一致。PR #72保持Open / Draft / Unmerged。
- 新增G4蓝图§56与manifest `reviewAudit.ssoAuthPersistenceAndOpaqueLoginExecutionBoundary`，审查认证持久化、设备/用户/Session撤销、OPAQUE登录状态签发与消费、LOGIN_FAILURE best-effort telemetry及KEK rotation入口。
- 确认设备撤销按device→sessions→enrollment challenges→secure channels→recovery challenges的依赖顺序锁定并同事务写DEVICE_REVOKED；用户级撤销以User行锁作为串行化点；单Session只有显式LOGOUT调用才产生LOGOUT事件。自动Session过期/凭据版本失效的审计分类留待Stage2/8，不擅自增加事件。
- OPAQUE login先claim一次性状态，再执行协议finish和credential-version复核，之后才创建应用Session；opaque protocol sessionKey不作为应用Session token。状态签发先在事务外wrap DEK/encrypt，再在事务内复核User/Credential、保存密文状态和审计。状态消费通过传入executor解密；若调用方传入外层事务，unwrap/decrypt也会占用该事务作用域，必须先核实生产调用链再决定是否属于实际锁时长问题。
- KEK rotation仅创建PREPARING意图，不具备完整rewrap/reconcile/retire执行能力；未执行任何密钥操作。五文件审查为局部证据，不关闭全表CRUD图、事务helper传递图或HTTP验收。
- 本批仅更新既有G4蓝图、资产清单、中央矩阵、执行台账；无代码/测试行为/schema/migration/CI workflow/workspace/数据库/密钥/部署变化。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker仍OPEN。
- 下一步：核实 `consumeOpaqueLoginState` 的生产调用executor边界；继续剩余SSO/Calendar SQL statement-to-column映射和事务helper递归图；合并统一31 Route Handler HTTP验收追踪。G4准入阻塞未解除前不创建workspace、不迁移源码、不拆分数据库。


## 2026-12-28 — Stage 1 G4: OPAQUE login production caller and database executor boundary

- On exact baseline 17a22b382c84d0376e5fc08c268256210842bf2a, directly read the OPAQUE login start/finish Route Handlers, login service, state persistence and Session persistence; added blueprint §57 and manifest reviewAudit.opaqueLoginProductionCallerBoundary.
- Corrected the conditional transaction concern in §56.2: the finish Route Handler passes the shared drizzleDb Database instance, not a DatabaseTransaction. The state claim UPDATE commits independently; KEK unwrap/AES-GCM decrypt are not enclosed by an outer DB transaction in this caller. No runtime performance measurement was made.
- OPAQUE protocol finish occurs after state consumption/decryption and before the Session-creation transaction. That transaction re-locks User, validates credential version and OPAQUE key/record, and atomically writes AuthSession plus LOGIN_SUCCESS; HttpOnly cookie is written only after successful persistence.
- Start route DEK wrap/encryption occurs before its internal transaction; the transaction revalidates User/Credential and writes encrypted state and challenge audit.
- Do not mistake caller-boundary evidence for HTTP acceptance: enabled OPAQUE start/finish status, body, Cache-Control, cookie and DB-result assertions remain OPEN. Preserve challenge consumption on failed protocol finish.
- Only existing blueprint, manifest, central matrix and execution ledger changed; no runtime/schema/migration/test behavior/CI workflow/database/key-file/deployment changes. PR #72 remains Open / Draft / Unmerged.


## 2026-12-28 — Stage 1 G4: Drizzle schema and drizzle-zod persistence-validator boundary review

- 在精确HEAD `4b27fbbb359cd0b00f3869e5ad2b1023f7f82e63` 上审查7个Drizzle表模块、enum/index/validators和 `tests/drizzle-zod-schema.test.ts`；新增蓝图§58及manifest `reviewAudit.drizzleZodPersistenceValidatorBoundary`。
- 源码声明覆盖24张表、10个enum；drizzle-zod导出24套select、24套insert、24套update schemas。模块明确这些是trusted server-side persistence validators，不是HTTP DTO；route handlers必须继续使用strict、purpose-specific Zod schemas。
- Insert/update schemas omit服务端拥有的身份、owner、lifecycle、credential、token、audit字段。测试验证User role/passwordHash、Calendar owner/scope会被剔除，并验证PasswordResetToken/AuthAuditEvent在所有字段均被omit后接受空对象。这是当前声明行为，不应被误用为通用HTTP输入校验或直接insert许可。
- 测试只检查导出数量及五类代表性schema；未逐表验证allowlist、strictness、cross-field invariants和业务语义。生产validator import/call-site图仍未审查；live PostgreSQL catalog parity也未由本轮证明。
- 后续：追踪validator生产调用点；逐表补充正/负向字段边界断言；独立完成fresh catalog的列/默认值/index/predicate/check及无物理FK/无用户trigger核验。不得把validator导出数量等同于完整验证覆盖。
- 仅更新既有G4蓝图、资产清单、中央矩阵、执行台账；无runtime/schema/migration/test behavior/CI/workspace/数据库/密钥/部署变更或执行。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


## 2026-12-28 — Stage 1 G4: Drizzle-zod production call-site audit

- 在提交 `a48198a984e0a274b0f39ad82dca8d7ccd7a4ce3` 的完整Git tree（tree `fcf83c7aa34b085b052615dd7a34ec812f364fd1`，475 blobs，未截断）中审查31个API Route Handler和71个lib TS/TSX文件，查找 drizzle-zod persistence validators 的生产import/reference。
- 在该审查范围内没有发现生产调用点。测试源码中唯一确认的importer为 `tests/drizzle-zod-schema.test.ts`；该文件验证导出数量及User、CalendarSettings、CustomFestival、PasswordResetToken、AuthAuditEvent的代表性行为。package.json将其纳入unit tests并声明drizzle-zod 0.8.3。
- 结论限定为：72个schema当前是standalone/test-consumed模块；不能声称其已构成生产持久化验证层。也不能因此推断生产输入校验缺失，HTTP DTO和服务层现有校验仍需单独盘点。
- 后续处置：先确定是否确有生产持久化层统一校验需求，再由具体owner设计集成；不将通用drizzle-zod insert/update schema直接用作HTTP body schema或泛化写库入口。任何接入必须保留服务端owner/identity/lifecycle字段派生和领域不变量。
- 本轮仅更新既有蓝图§59、资产清单、中央矩阵和执行台账；无代码/runtime/schema/migration/test behavior/CI/workspace/数据库/密钥/部署变更或执行。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


## 2026-12-28 — Stage 1 G4: 24-table / 225-column inventory reconciliation

- 将既有Drizzle 24表/225列声明清单与20个service文件的正向字段引用观察作机械对照，得到71列在该有限property scan中未出现；仅AuthRateLimit、OpaqueLoginState、PasswordResetEmailControl三表全部列有正向观察。
- 该71列仅是后续证据核对队列，不是unused-column或schema defect结论。DB defaults、raw/tagged SQL、whole-row select()/returning()、helper/caller范围和维护脚本都可能产生property scan无法反映的访问。Calendar三张whole-row表已有局部caller审查；SecureChannel其他字段仍需定位完整生命周期调用链。
- 新增蓝图§60和manifest `reviewAudit.schemaUsageGapTriage`，逐表记录列数、观察数、未观察列。下一步逐列join schema constraints/defaults、SQL projection/read/write/filter/lock、caller/DTO、HTTP/service/maintenance test assertions及owner/lifecycle，再判断是否存在真实CRUD缺口。不得因grep未命中而删字段或收窄投影。
- 本轮仅更新既有四份G4治理文件；无代码/runtime/schema/migration/test behavior/CI/workspace/数据库/密钥/部署变更或执行。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。


## 2026-12-28 — 阶段 1 G4：SecureChannel 字段生命周期证据补充

- 在精确基线 `02d0edb5e545bcb79ec88bd5213b17d517fbf5e6` 上审查 `auth-security.ts`、`auth-persistence.ts` 和 `auth-persistence.integration.test.ts`，新增蓝图§61与manifest `reviewAudit.secureChannelLifecycleAudit`。
- SecureChannel声明17列。已审生产路径仅对设备/用户/会话维度的活动通道按ID顺序锁定，随后更新status与revokedAt；测试夹具创建含wrappedTrafficKeys、nonce前缀、keyVersion和expiry的记录，并验证撤销、owner范围及rollback。
- 尚未定位key wrapping/rotation、nonce分配、policyVersion、request/byte counters、lastActivityAt和expiry cleanup的生产owner/caller。此为有界证据缺口，不是确认功能缺失或字段无用。禁止据此删除字段或改写schema。
- 仅更新既有四份G4治理文件；无runtime/schema/migration/test behavior/CI/workspace/数据库/密钥/部署变更或执行。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker保持OPEN。
- 下一步：继续追踪SecureChannel的全仓生产caller与原生SQL，并继续24表字段分类及事务helper传递图；不提前创建workspace、迁移源码或拆分数据库。


## 2026-12-28 — 阶段 1 G4：Calendar 版本历史表生命周期审查

- 在基线 `aae283cd04ba69a21396e38baa0c4d86c046bcb8` 审查AnnualHolidaySchedule与StatutoryRuleSet各13列声明、Drizzle版本服务、Calendar读取/历史映射及PostgreSQL集成测试，新增蓝图§62和manifest `reviewAudit.calendarVersionHistoryLifecycleAudit`。
- 两表生产导入、激活/停用/删除、查询和审计链均已形成字段映射证据；并发版本锁分别按country/year与country工作。Calendar读取仍是全历史行读取后在应用层过滤，属于待量化的历史增长风险，不能未经基准测试直接改写。
- `importedById` 在写入时绑定认证管理员，但未定位历史读取投影消费；需确认逻辑引用和保留目的，不得据此删除。现有测试为服务/DB层证据，不替代HTTP路由验收。
- 本轮仅更新既有四份治理文件；无runtime/schema/migration/test behavior/CI/workspace/数据库/密钥/部署变更或执行。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED及logger owner blocker保持OPEN。
- 下一步：继续核对AnnualHolidaySchedule/StatutoryRuleSet的真实HTTP入口和逐方法断言，再转向OpaqueAccountRecovery/RecoveryRegistrationChallenge字段生命周期；继续维护24表/225列和事务helper图。


## 2026-12-28 — 阶段 1 G4：OPAQUE 账户恢复与恢复注册挑战生命周期审查

- 在精确源码基线 `de627acb75a1bb0f535d801e97441efd52005d8` 上审查 `OpaqueAccountRecovery`、`OpaqueRecoveryRegistrationChallenge` 两表声明，邮件token/恢复码/恢复注册/完成恢复服务，五个HTTP路由及四组命名PostgreSQL集成测试；新增蓝图§63与manifest `reviewAudit.opaqueAccountRecoveryLifecycleAudit`。
- 已核实邮件token仅保存SHA-256摘要；邮件确认和恢复码消费均有单次消费、owner/credentialVersion/expiry复核与同事务审计。恢复注册挑战绑定user/recovery/credentialVersion，有5分钟期限和每个recovery仅一个未消费挑战；并发start测试证明最终只留一个未消费挑战。
- 完成恢复在一个DB事务内替换OPAQUE记录并递增credentialVersion、完成恢复状态、消费恢复挑战/令牌、撤销恢复码/密码重置token/旧会话/设备/Enrollment Challenge/SecureChannel/旧Recovery Challenge/OPAQUE login和registration artifacts，审计同事务提交且不创建新Session。并发finish单赢家、跨owner/悬空逻辑引用拒绝、下游/审计失败回滚均有命名集成测试。
- 重要边界：registration-start先提交挑战及 `OPAQUE_RECOVERY_REGISTRATION_STARTED` 审计，之后才调用OPAQUE server生成响应。密码学操作位于事务外，符合禁止在DB事务内做外部/重型操作的约束；但响应生成/传输失败不会回滚已提交挑战。需要确认该事件代表“挑战已持久签发”而非“客户端已收到响应”，并补足失败/重试清理语义；本轮不把它定性为已确认安全缺陷。
- 直接HTTP Route Handler验收未定位，现有证据是服务/DB集成测试。五条路径的HTTP状态/响应/no-store/rate-limit/异常与网络失败验收仍OPEN；完整跨服务锁序/事务helper调用图仍需继续审查。
- 仅更新既有蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/CI/workspace/数据库/密钥/部署改动或执行。PR #72继续Open / Draft / Unmerged。WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED；13项REVIEW_REQUIRED与logger owner blocker不变。
- 下一步：补齐恢复五路由HTTP验收的现有测试映射/缺口，并继续全仓事务锁序图与24表/225列CRUD/catalog parity审查；不创建workspace、不迁移源码、不拆分数据库。


## 2026-12-28 — GOV-GOVERNANCE-004：单一主线、工作项串行推进与同项批量交付（G0–G2 文档基线）

- 用户明确指出此前阶段 1 G4 在前一开放事项未完成时又开启新的审查主题，导致多个未完成事项并行堆积；用户明确要求将“专注一个事项、完成验收后再做下一个；效率优先体现在同一事项内合并相关工作与提交”纳入全局治理规范。本要求视为用户已批准全局化，不重复询问。
- G0 完成：冻结全项目唯一 ACTIVE 工作项、完成/正式分流后切换、同项内安全并行/批量、非当前发现排队、既有阶段顺序优先、唯一状态源和验收条件。
- G1 完成：新增 ADR-034；更新十阶段 G0–G4 规范、需求受理生命周期、研发交付规范、全局架构索引、ADR-028补充条款、全局决策登记册、文档登记册和 AGENTS.md。先提交文档基线，未把门禁实现混入文档提交。
- G2 完成：分配唯一 GOV-GOVERNANCE-004，加入现有中央追踪矩阵；声明唯一 ACTIVE 工作项为本规则的 G3 CI 门禁建设。其他 PARTIAL_OPEN / REVIEW_REQUIRED 继续作为队列中的未解决证据项，不再同时展开。
- G3 PENDING：下一步只实现 scripts/lib/single-active-work-item-policy.mjs、策略测试并扩展现有 scripts/check-requirements-traceability.mjs / Shared CI；验证缺失、重复、无效格式和必填字段缺失均阻断。该门禁完成前不切换到 G4 其他审查事项。
- 当前阶段总状态不变：WP0 CLOSED；阶段1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段2–10所有G0–G4 NOT_STARTED。PR #72 保持 Open / Draft / Unmerged。当前活动项只有 GOV-GOVERNANCE-004；门禁通过后再回到 G4 既有待办顺序中的第一个未完成事项，不新开 §64 或其他主题。


### GOV-GOVERNANCE-004 文档基线 CI 失败处置

- PR Shared CI Run `52210899213` 在 `Validate global requirement traceability matrix` 失败。日志唯一错误：GOV-GOVERNANCE-004 的状态单元写入 `CI_VERIFIED/PENDING`，现有检查器按状态 token 检测到 CI_VERIFIED 后要求该行必须附带真实 commit SHA 与 Run；这是文档状态表达与既有检查器解析规则冲突，不是业务代码或测试失败。
- 修正：将该状态改为 `G3_PENDING; IMPLEMENTATION_PENDING; CI_PENDING`，不声称 CI_VERIFIED；保留真实 G0–G2 文档映射。随后重新运行完整 PR Shared CI 验证。


### GOV-GOVERNANCE-004 第二次文档 CI 失败处置

- PR Shared CI Run `52211051623` 在 `Validate global requirement traceability matrix` 失败。日志显示：GOV-GOVERNANCE-004 未声明 implementation/verification state。原因是状态值 `G3_PENDING` / `IMPLEMENTATION_PENDING` 的下划线会使现有检查器的词边界规则无法将其识别为独立 `PENDING` token。
- 修正：保留显式 G3_PENDING，同时增加独立 `PENDING` 状态词，并明确其含义为 G3 实现与 CI 验证尚未完成；不添加虚构 SHA/Run，不修改检查器语义。


### GOV-GOVERNANCE-004 G3 文档基线资产清单门禁失败处置

- PR Shared CI Run `52211195627` 的 `Enforce monorepo package/import/browser/server/change-impact boundaries` 失败。日志显示新增 `docs/architecture/ADR-034-single-active-work-item-governance.md` 未登记在 G4 asset ownership manifest，且 source/summary trackedBlobCount 仍为475。
- 修正：将新增 ADR 归类为 root-tooling / documentation，更新 manifest trackedBlobCount 为476、root-tooling owner count 为182，并记录本次清单基线。该更新只反映新增治理文档路径，不改变任何业务资产归属、workspace 或运行时边界。


## 2026-12-28 — GOV-GOVERNANCE-004 G3 实现与 CI 验收关闭

- G3 实现提交：`e7f56801d83d6400b3a4bd1a556e1cfad25c29de`。新增纯确定性单一活动项策略检查器及其单元测试，接入现有 `scripts/check-requirements-traceability.mjs`、`test:unit`、专用 100% 覆盖率脚本和现有 Shared CI；未创建平行 workflow。
- 策略验证：唯一活动项章节与声明唯一性、GOV ID/标题格式、声明必须位于指定章节、`目标/边界` / `验收条件` / `完成后的唯一下一项` 各自唯一且非空；覆盖 ASCII/全角冒号、缺失/重复/格式错误、空白标题、章节末尾及跨行匹配回归。
- 覆盖率：单一活动项策略测试的行、分支、函数覆盖率均达到 100%（由 CI 专项覆盖率门禁验证）。
- 精确 CI 证据：PR Shared CI Run `52213175620`，Job `161461586425`，completed / success；46 个步骤成功、0 个失败；Run head SHA 与实现提交完全一致。此前失败的审计操作目录登记缺口已由 `config/audit-operation-catalog.json` 补齐，并在本次成功 CI 中验证。
- GOV-GOVERNANCE-004：G0/G1/G2/G3 全部完成；G4 不适用（执行治理约束，不授权业务运行时代码）。本工作项关闭，不再保持 ACTIVE。
- 下一唯一活动项：`STAGE1-G4-24TABLE-CRUD-PARITY`，仅处理既有 G4 清单中的 24 张表 / 225 列 CRUD 与 Operation/Audit Catalog 一致性；验收前不得启动 31 Route Handler HTTP acceptance 或其他队列事项。
- 阶段视图：WP0 CLOSED；阶段 1 G0–G3 COMPLETE、G4 IN_PROGRESS；阶段 2–10 的 G0–G4 均 NOT_STARTED。PR #72 仍 Open / Draft / Unmerged，分支 HEAD 为 `e7f56801d83d6400b3a4bd1a556e1cfad25c29de`。


## 2026-12-28 — 文档验收失败处置（Run 52213782143）

- PR Shared CI Run `52213782143` / Job `161463557236` 在 `Validate global requirement traceability matrix` 失败；其余已执行步骤成功。错误来自文档字段与现有检查器合同不一致，并非业务测试或数据库测试失败。
- `GOV-GOVERNANCE-004` 的证据单元将 Run ID 包在 Markdown 反引号中，未满足现有校验器 `Run\\s+\\d+` 的可机器识别格式；已移除 Run ID 的反引号，保留精确 SHA / Run / Job / 成功结论。
- 活动工作项声明使用 `STAGE1-G4-24TABLE-CRUD-PARITY`，不符合既有活动项策略要求的 GOV ID + em dash + title。已将其登记到现有中央追踪矩阵为 `GOV-DB-006`，关联 ADR-003 / ADR-004；未新建任务系统。范围仍严格限定 24 张表 / 225 列 CRUD 与 Operation/Audit Catalog 一致性。
- ADR-034、中央矩阵和执行台账同步为 `GOV-DB-006` 唯一 ACTIVE；31 Route Handler HTTP acceptance 仍是唯一下一项。其他 G4 事项不启动。
- 本次为校验器合同驱动的文档修复；未修改运行时代码、schema、migration、测试行为或 CI workflow。等待修复后精确 SHA 的 PR Shared CI 验收。


## 2026-12-28 — GOV-DB-006：密码重置、邮件控制与请求限流持久化证据批次

- 精确审查基线：`d35289e61b849ab460696170f2a698dab39efade`。新增蓝图 §64 与既有 G4 asset manifest 的 `reviewAudit.passwordResetRateLimitCrudCatalogAudit`；未建立新追踪系统。
- 完成 AuthRateLimit（4列）、PasswordResetEmailControl（8列）、PasswordResetToken（5列）的生产语句/字段/事务/测试 crosswalk，并映射 User、UserCredential、AuthAuditEvent 的依赖写入。AuthRateLimit 4/4列、PasswordResetEmailControl 8/8列均有生产读写/筛选证据；PasswordResetToken 的4列由服务显式读写/筛选，createdAt 使用数据库默认值，不视为 unused。
- 已核对对应 PostgreSQL 集成证据：限流并发原子递增/窗口重置；SMTP预算并发预留、单一half-open probe、generation防旧结果覆盖；密码重置单次消费、跨owner拒绝、凭据版本递增、撤权/审计失败回滚。SMTP发送位于独立数据库事务之间，不在事务回调内。
- Catalog crosswalk：当前39条operation entry覆盖31个route path；39/39 implementationStatus=verified，39/39 operationKeyPersisted=true；39/39 outcomeCoverageStatus仍为pending。不得把目录存在/operation key持久化误报为所有成功、拒绝、失败、回滚和重放结果均已验收。
- 当前 Shared CI 未启用 opt-in 多路由 HTTP 测试；服务/DB集成测试不计作 Route Handler HTTP acceptance。31路由验收仍为后续独立队列项。71列 bounded property scan gap 仍只是扫描信号；其他表逐字段证据与新鲜 PostgreSQL catalog parity 仍未关闭。
- 本批仅更新既有蓝图、manifest和执行台账；无运行时代码、schema、migration、测试行为、CI workflow、workspace、数据库、密钥文件或部署变更/执行。GOV-DB-006 仍是唯一 ACTIVE，状态保持 G4_IN_PROGRESS。
- 下一步仍在 GOV-DB-006 内：继续剩余表的 SQL/Drizzle statement、字段、caller、事务和测试 crosswalk，优先核对 key registry / key rotation persistence 及其未实现的生命周期边界；不启动31路由HTTP acceptance。


## 2026-12-28 — GOV-DB-006：OPAQUE 登录状态与注册挑战 CRUD/catalog 证据批次

- 精确审查基线：`171ba9261d0dbfbd8bdffa6fd6e06addbd85ef57`。新增蓝图 §65，并在既有 G4 asset manifest 增加 `reviewAudit.opaqueLoginAndRegistrationChallengeCrudAudit`；未建立平行追踪体系。
- 完成 OpaqueLoginState（9列）与 OpaqueRegistrationChallenge（6列）的生产读写/过滤/条件消费、数据库默认值、调用入口、事务边界和命名 PostgreSQL 集成测试交叉核验。两表共15列均找到生命周期角色；数据库默认 createdAt 明确记为默认值证据，不误判 unused。
- OpaqueLoginState 测试证据覆盖密文/包装DEK持久化、owner绑定、数据库时钟TTL、单次消费、过期/替换、并发start/finish及篡改后不可重放。注册挑战测试覆盖owner绑定、审计元数据、单次消费、重复注册阻止、并发start替换、密码快照/credentialVersion失效回滚、过期和并发finish单赢家。
- 同批确认 key registry / rotation 的边界：OpaqueServerKeyVersion 当前有只读一致性审计、串行化初始登记和 AuthKeyRotation start 的行锁验证/插入证据；完整轮换状态转换、重新包装、协调恢复、退役和逐列测试证据尚未闭合，故不标记 CRUD complete。
- Operation/Audit Catalog 仍为39条/31路由；39/39 implementation verified、39/39 operationKeyPersisted；39/39 outcomeCoverageStatus 仍 pending。服务/DB测试不等同于直接HTTP验收。
- 本批仅更新既有蓝图、manifest、中央矩阵和执行台账；无runtime/schema/migration/test behavior/CI/workspace/数据库/密钥/部署变更或执行。GOV-DB-006仍是唯一ACTIVE；PR #72保持Open / Draft / Unmerged。
- 下一步仍在GOV-DB-006内：核验 OpaqueServerKeyVersion / AuthKeyRotation 全生命周期剩余调用与测试证据，随后再转入其余未闭合表；不启动31 Route Handler HTTP acceptance。


## 2026-12-28 — GOV-DB-006：密钥登记与轮换表字段/生命周期证据批次

- 精确源码审查基线：`1b9ca0da4b786a5a9d0da1e996ff98bd76ebe2df`。新增蓝图 §66，并更新既有 G4 asset manifest、中央追踪矩阵及执行台账。
- OpaqueServerKeyVersion（7列）：初始登记事务锁定并校验现有行、只插入缺失元数据；只读审计比较 key file 与数据库的 id/purpose/status/algorithm；轮换启动 helper 读取并锁定 old/new key。retiredAt 未找到生产更新调用，故标记 PARTIAL，不宣称 CRUD 完成。
- AuthKeyRotation（10列）：目前唯一生产 DB helper 为 startAuthKeyRotation；SERIALIZABLE 事务验证 old/new KEK、检查 in-flight 状态并插入 PREPARING。未找到生产状态 UPDATE/DELETE；failureCode/completedAt 仅 Schema 声明，保持 PENDING。该表定性为 INSERT-ONLY / LIFECYCLE-INCOMPLETE。
- 安全 runbook 明确自动轮换、恢复和退役命令尚未实现；原子 key-file 替换模块仅提供底层文件原子替换/摘要/锁保护，不实现状态机、应用写入静默、DEK rewrap、恢复对账或零引用退役。没有执行密钥文件或数据库变更，也没有读取密钥材料。
- 测试边界：key registry 单元测试验证清单一致性规则；key-file 测试验证初始化/原子替换/Provider 行为；本轮未找到针对 startAuthKeyRotation 的 PostgreSQL 生命周期集成测试。没有执行本地测试或数据库命令。
- GOV-DB-006 仍为唯一 ACTIVE；下一步继续同一工作项中剩余表的生产访问与测试证据，不启动密钥轮换实现，也不启动31路由HTTP acceptance。


## 2026-12-28 — GOV-DB-006：AuthAuditEvent 字段生命周期与审计目录边界（§67）

- 最新精确基线 `13ffa281bdaae17345aa9b3b75f831fdfbf9e084` 的 PR Shared CI Run 52219757946 / Job 161482661948 success，46/46 steps；同 SHA Push CI Run 52219752418 success。PR Agent Review skipped，不作为 CI 失败。PR #72 保持 Open / Draft / Unmerged。
- 新增蓝图 §67 与 manifest `reviewAudit.authAuditEventLifecycleCrosswalk`，完成 AuthAuditEvent（8列）的首轮字段级写入、默认值、metadata验证、测试与审计目录交叉映射。nullable actor IDs 允许匿名/未知账号登录失败事件；createdAt由数据库默认值生成。
- 明确区分审计事务语义：LOGIN_FAILURE telemetry采用best-effort，存储失败不改变通用认证响应；LOGIN_SUCCESS/session创建及显式LOGOUT/撤销等受保护状态变更与审计在同一事务内提交，审计失败时整体回滚。不得把best-effort策略推广到所有审计事件。
- 命名测试覆盖登录失败隐私/审计存储失败、登录成功和logout原子性、metadata严格schema、审计ledger不可变性及目录唯一键/生产实现证据。该批不构成完整AuthAuditEvent生产读取/保留/导出路径证明，也未完成全仓helper/caller闭合。
- Operation/Audit Catalog维持39条/31路由，39/39 implementation verified、39/39 operationKeyPersisted；39/39 outcomeCoverageStatus仍PENDING。未连接数据库、未运行本地测试、未修改runtime/schema/migration/test behavior/CI workflow/workspace/密钥/部署。
- GOV-DB-006仍是唯一ACTIVE。下一步仍在本项内继续其余24表/225列调用方、事务、测试与目录结果分支crosswalk；不启动31路由HTTP验收。


## 2026-12-28 — GOV-DB-006：AuthDevice / DeviceEnrollmentChallenge 字段、事务与测试证据（§68）

- 审查基线 `745ab349ea04766ba984b1b78f679657fa84e2a6`。该基线的 PR Shared CI Run 52220808218 与 Push CI Run 52220803811 均 success；46/46 steps（PR Shared CI）。新增蓝图§68及 manifest `reviewAudit.authDeviceAndEnrollmentChallengeCrosswalk`，更新中央矩阵和执行台账。
- AuthDevice（10列）：核验成功注册创建、owner-scoped list、设备撤销及依赖态清理。publicKeySpki来自已验证规范P-256 SPKI；status ACTIVE→REVOKED；credentialVersion与label有插入/读取证据；revokedAt由PostgreSQL clock写入。lastSeenAt仅有Schema/list投影证据，未在本次限界检索中找到生产writer，明确保持PENDING。
- DeviceEnrollmentChallenge（10列）：核验挑战签发、前序pending替换、一次性消费、过期/owner/session/credentialVersion/origin绑定，以及用户/会话/设备撤销时的级联逻辑清理。nonce仅以SHA-256摘要持久化；唯一约束、partial unique pending索引、状态/consumedAt一致性和格式约束均有命名集成测试。
- 事务证据：签发按User→UserCredential→AuthSession锁序执行并与签发审计同事务；完成时消费challenge、创建设备、绑定session及DEVICE_ENROLLED审计原子提交；注入审计失败会回滚全部状态。设备撤销将session/channel/enrollment/recovery challenge清理与DEVICE_REVOKED审计同事务；设备列表即使零结果也追加DEVICES_LISTED审计。
- 命名测试：device-enrollment-challenge、issuance、finish、account-devices-audit，以及相关auth-persistence/session-version integration suites。覆盖owner/session隔离、唯一性、过期、签名与origin绑定、重放、并发单赢家、审计结果和失败回滚。测试需AUTH_PERSISTENCE_TEST_DATABASE_URL；本轮未执行测试或数据库命令。
- 本轮未关闭AuthSession、SecureChannel、RecoveryChallenge及其他OPAQUE recovery表；未完成HTTP route acceptance或目录outcome分支验收。无runtime/schema/migration/test behavior/CI workflow/workspace/key/deployment变更。GOV-DB-006仍是唯一ACTIVE。
- 下一步：继续同一GOV-DB-006中尚未闭合表的字段/调用方/事务/测试crosswalk；保留lastSeenAt及未观测路径为PENDING，不启动31路由HTTP acceptance。


## 2026-12-28 — GOV-DB-006：AuthSession 字段、调用方、事务与测试证据（§69）

- 精确审查基线 `0dd5ebc745b31bec97ebf271f8f35d0e67eaadca`。新增蓝图§69与manifest `reviewAudit.authSessionLifecycleCrosswalk`，更新中央矩阵与执行台账。
- 完成AuthSession（9列）首轮字段crosswalk：legacy/OPAQUE登录INSERT、tokenHash摘要查找、当前session解析、credentialVersion比较、expiresAt PostgreSQL时钟校验、device enrollment绑定、单会话/用户级/设备级撤销及Recovery路径owner校验。createdAt为DB默认；deviceId/deviceOwnerId保留nullable legacy语义并受owner一致性约束。
- 事务证据：session创建锁User后读取凭据版本，AuthSession与LOGIN_SUCCESS审计同事务；登出/撤销使用PostgreSQL clock写revokedAt并清理关联challenge/channel；设备撤销涵盖设备绑定的历史owner metadata不完整session。当前会话读取对版本失效/过期session调用共享撤销helper。
- 命名测试：auth-session-version、opaque-auth-session、auth-persistence及device enrollment/revocation、OPAQUE recovery completion集成测试。覆盖版本/expiry/锁序/审计回滚/撤销范围/owner约束。集成测试需AUTH_PERSISTENCE_TEST_DATABASE_URL；本轮未连接数据库、未执行本地测试。
- 未建立session listing/archive/expiry sweeper/retention完整证据，继续PENDING。Catalog仍39条/31路由：39/39 implementation verified、39/39 operation key persisted、39/39 outcome coverage PENDING。未启动31路由HTTP验收；无runtime/schema/migration/test behavior/CI/workspace/DB/key/deployment变更。
- GOV-DB-006仍为唯一ACTIVE。下一步继续其余表字段、SQL/Drizzle statements、调用方、事务helper与测试crosswalk，并核对Catalog结果分支；不得启动31 Route Handler HTTP acceptance。


## 2026-12-28 — GOV-DB-006：RecoveryChallenge 消费与撤销证据（§70）

- 在精确源码基线 `5c7a33c6555f1753163ef5a6c36e30ba77f785c2` 审查RecoveryChallenge 10列及生产消费/撤销路径。新增蓝图§70、manifest `reviewAudit.recoveryChallengeLifecycleCrosswalk`，更新中央矩阵与执行台账。
- 已确认生产完成路径按User→UserCredential→device→session→challenge锁序；检查owner/device/session/credentialVersion，使用PostgreSQL clock与expiry/session条件原子消费，完成回调失败会回滚challenge消费。单会话登出、用户级/设备级撤销按稳定ID顺序锁定pending记录并置为REVOKED。
- 命名测试覆盖并发单赢家、锁等待过期、session过期、单会话隔离、用户/设备撤销、跨owner dangling reference清理和回调失败回滚。测试直接构造challenge，不能证明生产签发与delivery。
- 生产INSERT/签发owner、createdAt/purpose生产写入语义、清理/保留/过期清扫策略继续PENDING。不得判定unused；生产completion/revocation消费者已确证。schema未声明consumedAt/status CHECK，不将测试断言冒充DB约束。测试需AUTH_PERSISTENCE_TEST_DATABASE_URL；本轮未连接数据库或执行本地测试。
- Catalog 39/39 implementation、39/39 operation key persisted、39/39 outcome coverage PENDING。GOV-DB-006仍唯一ACTIVE；不启动31路由HTTP acceptance。无runtime/schema/migration/test behavior/CI/workspace/DB/key/deployment变更。



## 2026-12-28 — GOV-DB-006：SecureChannel 生产撤销消费者与字段证据（§71）

- 精确审查基线 `3c7e690e7b53effc97399099882553b1fee8f47a`；最新该 SHA 的 Push CI Run 52229038282 success，PR Shared CI Run 52229042926 success；PR Agent Review Run 52229042902 skipped（非 CI 失败）。PR #72 保持 Open / Draft / Unmerged。
- 新增蓝图 §71，并更新既有 manifest `reviewAudit.secureChannelLifecycleAudit`，未建立新追踪项或平行状态体系。SecureChannel 共17列：确认 id/userId/sessionId/deviceId/status/revokedAt 的生产锁定、过滤与撤销更新；createdAt/lastActivityAt 等数据库默认语义明确记录。
- 生产消费者包括单会话 logout、用户级 session/credential revoke、设备撤销及 OPAQUE account recovery completion。它们按 SecureChannel.id 稳定顺序锁行并以 PostgreSQL clock 写入 REVOKED/revokedAt；OPAQUE recovery 与凭据替换、会话/设备/渠道撤销及审计同事务。
- 没有在本轮限定源码中建立生产 SecureChannel INSERT/密钥包裹/解包/nonce 分配/策略协商/计数更新/lastActivityAt 更新/过期清扫/轮换重包路径。测试中的 SecureChannel INSERT 是 fixture；测试验证撤销范围、状态、锁顺序和审计计数，不构成生产创建或密码学使用证据。所有未观察字段保持 PENDING，不判 unused。
- Catalog 关联 logout、device delete、OPAQUE recovery registration finish 三个既有 operation entries；39/39 implementation 与 operation-key persistence 保持 verified，39/39 outcome coverage 仍 PENDING。测试依赖 `AUTH_PERSISTENCE_TEST_DATABASE_URL`，本轮未连接数据库或运行本地测试。
- 仅更新既有蓝图、manifest、中央矩阵和执行台账；无 runtime/schema/migration/test behavior/CI workflow/workspace/database/key/deployment 变更。GOV-DB-006 仍唯一 ACTIVE；未启动独立 SecureChannel 工作项或 31 Route Handler HTTP acceptance。
- 下一步：继续 GOV-DB-006 剩余表/列的生产 SQL/Drizzle statements、caller、事务/helper 与命名测试 crosswalk，并持续核对 Catalog outcome 分支。



## 2026-12-28 — GOV-DB-006：OpaqueRecoveryCode 8列签发、轮换、消费与目录 crosswalk（§72）

- 精确源码基线 `d78b094b60311b09539ac9dc94a7799ee7235a19`。该提交 PR Shared CI Run 52231200840 success，Push CI Run 52231193883 success；PR Agent Review skipped 不影响 CI。PR #72 保持 Open / Draft / Unmerged。
- 新增蓝图 §72，并更新既有 manifest `reviewAudit.opaqueRecoveryCodeLifecycleCrosswalk`、中央矩阵及执行台账。8列全部映射：id、userId、credentialVersion、codeHash、consumedAt、revokedAt、consumedByRecoveryId、createdAt。
- 已核实生产 INITIAL/ROTATE 签发路径：锁 User→UserCredential，检查当前 OPAQUE credential version 和 fresh proof；仅持久化十个 SHA-256 digest；轮换撤销旧的未消费集合并插入新集合；审计与写入同事务。已核实 verify-code 消费路径：从 recoveryId 派生 owner/version，事务内重新验证并按 User→UserCredential→Recovery→RecoveryCode 锁定，单次消费后推进 FACTOR_VERIFIED 并写审计。
- 命名集成测试覆盖十个 digest、初始重复阻断、旧码撤销/新码签发、proof/version拒绝、并发唯一胜者、重放拒绝、跨用户逻辑引用、过期/状态拒绝及审计失败回滚。测试受 `AUTH_PERSISTENCE_TEST_DATABASE_URL` 门控；本轮仅审查源码断言，没有连接数据库或执行本地测试。
- Catalog 两个关联条目 `calendar.account.opaquerecoverycodes.post` 与 `calendar.auth.opaque.recovery.verifycode.post` 均 implementation verified、operation-key persisted；outcome coverage 仍 pending。Catalog 总基线仍 39 entries / 31 route paths，39/39 outcome pending。
- 其余 OpaqueAccountRecovery、OpaqueAccountRecoveryToken、OpaqueRecoveryRegistrationChallenge 不因本节关闭。无 runtime/schema/migration/test behavior/CI/workspace/database/key/deployment变更；GOV-DB-006仍为唯一ACTIVE，未启动31路由HTTP验收。
- 下一步：继续 GOV-DB-006 内剩余表的生产SQL/Drizzle statement、字段、caller、事务/helper及命名测试crosswalk，并核对Catalog结果分支。


## 2026-12-28 — GOV-DB-006：OPAQUE Recovery 主事务、邮件 Token 与注册 Challenge 生命周期证据（§73）

- 精确源码审查基线 `828e8dae55f7aa053240c2d1a3ef9b90103f627e`；PR Shared CI Run `52232537052` / Job `161523407097` completed / success。PR #72 继续保持 Open / Draft / Unmerged。
- 新增蓝图 §73 与既有 manifest `reviewAudit.opaqueAccountRecoveryTokenRegistrationLifecycleCrosswalk`，更新 GOV-DB-006 中央矩阵；未建立平行台账或新工作项。
- 完成 OpaqueAccountRecovery（11列）、OpaqueAccountRecoveryToken（6列）、OpaqueRecoveryRegistrationChallenge（7列）字段级 crosswalk：恢复请求创建/替代撤销、邮件 token digest 单次消费、恢复码 factor verification、注册 challenge 签发/替代消费、最终凭据替换与完整授权状态撤销。数据库默认 createdAt 均明确记录；owner/recovery/challenge IDs 是逻辑引用，无物理 FK。
- 事务证据：User -> UserCredential -> Recovery -> Token/Challenge 锁顺序；start 写入 recovery/token/STARTED audit 原子提交；email confirm 单次 token 消费、EMAIL_VERIFIED 与 audit 原子提交；registration start 替代旧 challenge、插入新 challenge 与 audit 原子提交；completion 将凭据版本递增、恢复完成、token/challenge 消费、其他恢复撤销、会话/设备/channel/challenge 撤销及完成 audit 原子提交。SMTP delivery 与 OPAQUE registration response generation 均在对应数据库事务之外。
- 命名集成测试覆盖 token digest-only、单次确认、过期/旧凭据版本拒绝、并发 start/confirm、挑战 owner/version 绑定、替代 challenge、并发 start、completion 锁序、并发单赢家、跨 owner/缺失逻辑父项拒绝、审计失败整体回滚。测试由 `AUTH_PERSISTENCE_TEST_DATABASE_URL` 门控；本轮只审查源码和断言，未连接本地 PostgreSQL、未执行本地测试。
- Catalog 关联五条现有 operation entries（recovery start、confirm-email、verify-code、registration start、registration finish）均 implementation verified、operation-key persisted；其 outcomeCoverageStatus 仍 pending。总基线 39 entries / 31 route paths，39/39 outcome pending；不得把数据库集成测试当作 HTTP 全结果覆盖。
- Token retention/expiry cleanup 与 recovery/challenge archival/sweeper 生命周期尚未确证，保留为 PENDING；不据此判 unused。无 runtime/schema/migration/test behavior/CI workflow/workspace/database/key/deployment 变更。GOV-DB-006 仍是唯一 ACTIVE；31 Route Handler HTTP acceptance 未启动。
- 下一步：继续 GOV-DB-006 剩余表/字段、调用方、SQL/Drizzle statements、事务/helper、测试断言与 Catalog outcome reconciliation；不切换工作项。


## 2026-12-28 — GOV-DB-006：User / UserCredential 身份与凭据生命周期 crosswalk（§74）

- 最新父提交 `2aa407d63734374b366ec0d795e33770c1402c55` 的 PR Shared CI Run `52235097260` / Job `161531497261` completed success。新审查限定在该精确源码基线；PR #72 Open / Draft / Unmerged。
- 新增蓝图 §74、manifest `reviewAudit.userAndCredentialLifecycleCrosswalk`，更新既有 GOV-DB-006 中央矩阵；不创建新工作项。
- User 11列：核验 registration、email/login/session projection、password change/reset、profile/avatar、reset cooldown 的正向生产路径和数据库默认值。User.updatedAt 的通用更新语义仍 PENDING；avatarUpdatedAt 生产 writer 使用应用 Date；passwordResetRequestedAt 使用 PostgreSQL clock conditional UPDATE。
- UserCredential 9列：核验 id/userId、authScheme、opaqueRecord/keyId、credentialVersion、createdAt/updatedAt 的创建/读取/变更路径。migratedAt 的生产 writer/consumer 未在本次限定源码集中建立；authScheme 完整转换路径仍 PENDING；OPAQUE recovery raw UPDATE 未设置 updatedAt，按路径记录，不擅自修改。
- 事务证据：注册 User+UserCredential+audit；profile/avatar mutation+audit；密码变更锁 User→UserCredential 后更新 hash/version、撤销 session、清理 token 并 audit；reset reservation 的 cooldown+token 同事务；reset consumption 锁 User→UserCredential→Token 后更新凭据、撤销 session、清理 token 并 audit；OPAQUE registration 与 session issuance 复用 owner/version 锁序和事务审计；OPAQUE recovery completion 更新 record/key/version 并撤销依赖授权状态。
- 命名 PostgreSQL 集成测试已登记：account registration/profile、password credential、auth persistence、OPAQUE session、OPAQUE recovery completion。仅审查源码与断言；未连接本地 PostgreSQL、未执行本地测试。
- 关联 Catalog operation families 已识别；39 entries / 31 route paths 中实现与 key 持久化 39/39 已核验，但结果分支仍 39/39 pending。HTTP outcome acceptance 不因本节 service/DB crosswalk 而关闭。
- PENDING 保留：User.updatedAt 通用更新语义、UserCredential.migratedAt、完整 authScheme 转换写入者、OPAQUE recovery path-specific updatedAt 对齐审查，以及限定范围外消费者。无 runtime/schema/migration/test behavior/CI/workspace/database/key/deployment 变更。
- GOV-DB-006 仍是唯一 ACTIVE；31 Route Handler HTTP acceptance 未启动。下一步继续同一 24表/225列 CRUD、transaction/helper 与 Catalog outcome evidence reconciliation。



## 2026-12-28 — GOV-DB-006：CalendarSettings / CustomFestival / ChinaFestival 34列字段与事务证据（§75）

- 最新父提交 `fc214b6627be9680c5f2ec2ebcaf230e1d286530` 的 PR Shared CI Run `52237290875` / Job `161538437068` completed success；PR #72 保持 Open / Draft / Unmerged。
- 新增蓝图§75与manifest `reviewAudit.calendarSettingsCustomFestivalChinaFestivalCrosswalk`，更新既有中央矩阵；覆盖CalendarSettings（15列）、CustomFestival（8列）、ChinaFestival（11列），合计34列。
- 核验注册时User+CalendarSettings+USER_REGISTERED audit原子初始化；settings read锁User、读取或返回不落库默认值并写访问审计；settings upsert按userId冲突更新偏好与updatedAt并写审计。CustomFestival核验锁定role派生PUBLIC/PERSONAL、owner/scope授权、日期范围、patch重验证、CRUD及审计同事务。ChinaFestival核验CN域约束、admin重检、dateRule/schema version、active toggle、分页查询与CRUD审计同事务。
- 命名测试：calendar-data.integration.test.ts 26 cases及calendar.test.ts。覆盖默认设置不落库、保存偏好、缺失逻辑User、角色变化与可见性、所有权、CN域、日期规则schema拒绝、空结果审计、审计失败回滚。仅审查源码与断言；未连接本地PostgreSQL、未执行测试。
- Catalog关联settings/custom festival/ChinaFestival operation families仍属于39 entries / 31 routes；39/39 implementation和operation-key persistence verified，39/39 outcome coverage PENDING。服务/数据库集成测试不替代HTTP status/body/header/auth/rate-limit/503/retry验收。
- 本轮仅修改四份治理文档；无runtime/schema/migration/test behavior/CI/workspace/database/key/deployment变更。无字段判定unused。GOV-DB-006仍唯一ACTIVE；31 Route Handler HTTP acceptance未启动。
- 下一步：继续同一GOV-DB-006剩余Calendar字段、跨域调用方及whole-row/raw SQL/维护脚本证据；在证据审查闭合前不启动HTTP acceptance。



## 2026-12-28 — GOV-DB-006 工作包：Calendar version-history 两表字段与调用链闭合（§76）

- 父提交 `4576d1e1d5728a61bccbe6fd820c7b79c685184a` 的 PR Shared CI Run `52241231417` / Job `161550951403` completed success；PR #72保持Open / Draft / Unmerged。
- 本工作包一次性完成StatutoryRuleSet与AnnualHolidaySchedule共26列的field/caller/transaction/test crosswalk，新增蓝图§76及manifest `reviewAudit.calendarVersionHistoryFieldCallerTransactionTestCrosswalk`。
- 核验两个导入Route Handler、两个资源PATCH/DELETE Handler、`calendar-version-drizzle.ts`、`holiday-data.ts`、`calendar-drizzle.ts`、Calendar页和管理历史页。记录年度country/year与statutory country advisory锁、User行锁/ADMIN重检、时间线边界变更、成功审计同事务及拒绝审计独立事务语义。
- 逐列核实schema defaults、validated JSON、history/runtime DTO消费、unique/check约束及createdAt排序。importedById仅确认导入写入管理员逻辑引用；未发现生产读取消费者，保留PENDING，不判unused。
- 测试证据来自calendar-data.integration.test.ts、holiday-import.test.ts、calendar.test.ts、admin-api-schemas.test.ts；覆盖并发导入/启用、CN域、角色重检、审计回滚、YAML/日期/规则验证与history JSON重验。本轮只审查源码和断言，未连接本地PostgreSQL、未运行本地测试。
- 六个Calendar admin handler / 十个HTTP方法仍缺少直接HTTP验收。Catalog仍39/39实现与operation-key持久化核实，39/39 outcome coverage PENDING。不得将service tests视为HTTP验收。
- 与§75及既有§62合并，Calendar五张业务表60列已完成bounded evidence crosswalk；平台级24表/225列及Catalog outcome reconciliation仍未关闭。无runtime/schema/migration/test behavior/CI/workspace/database/key/deployment变更。
- 本工作包已按“一工作包一提交”原则整批更新四份既有治理文件；未按章节/表拆分提交。下一步仍在GOV-DB-006单一主线内，继续平台剩余表和跨域维护/原始SQL证据。


## 2026-12-28 — GOV-DB-006：OpaqueServerKeyVersion / AuthKeyRotation 17列密钥登记与轮换意图证据（§77）

- 审查基线：`1c98e95f0fe12fade71952173c14298fd7ff6bc2`。本次限定审查 schema、生产 metadata registration/audit scripts、rotation-intent service、key registry comparison helper、named unit assertions 与 key-management/runbook 边界。
- 新增蓝图 §77 与 manifest `reviewAudit.opaqueKeyVersionAndRotationIntentCrosswalk`；中央矩阵 GOV-DB-006 已补入本节证据。两表合计 17 列：OpaqueServerKeyVersion 7 列、AuthKeyRotation 10 列。
- OpaqueServerKeyVersion：确认 register 脚本在 serializable 事务中按 ID 锁定现有行、只插入缺失 metadata，不覆盖既有生命周期状态；audit 脚本只读对比文件 inventory 与 DB 的 ID/purpose/status/algorithm。createdAt 为 DB default；activatedAt 初始写入按 ACTIVE/RETIRING 分支；后续激活/retire writer 未确证，保持 PENDING。
- AuthKeyRotation：确认 startAuthKeyRotation 仅创建 PREPARING intent；serializable 事务按 key ID 稳定顺序锁定 old/new endpoint，校验 KEK purpose 与状态、检查 in-flight intent 后 INSERT。没有发现后续状态转换、failureCode/completedAt writer。
- 命名测试证据：key-registry-audit.test.ts 覆盖一致/缺失/冲突/退休/活动选择/PREPARED 等元数据分支；file-key-provider.test.ts 与 init-auth-key-file.test.ts 覆盖文件 provider 与初始化边界。没有将这些 unit tests 误报为 PostgreSQL rotation state transition tests。
- 运维文档明确自动 prepare/switch/reconcile、crash recovery、reference scan、rewrap、zero-reference retirement 尚未实现；runbook 是目标流程，不是实现证据。未发现对应 API operation，不增加 Operation Catalog entry。
- 所有未确证生命周期保持 PENDING；不判 unused，不实施密钥轮换或任何运行时/Schema/Migration/测试行为修改；GOV-DB-006 仍唯一 ACTIVE，31 Route Handler HTTP acceptance 未启动。
- 当前分支 HEAD 的治理文档增补和本节证据已提交；精确 SHA 的 PR Shared CI 尚待完成。为遵守禁止改写历史的约束，前一提交之后发现中央矩阵/执行台账未被实际更新，故以独立的文档完整性补正提交补齐；后续工作包恢复严格单包单提交流程。


## 2026-12-28 — GOV-DB-006：23个事务拥有模块 / 50个事务回调函数体与间接 provider 边界审查（§78）

- 在当前基线 33c4312f2df1ff212064f7bf863d12936a5b9b7d 复核既有词法盘点中的23个事务拥有模块、50个 literal transaction callback 函数体。逐模块计数已写入 Manifest reviewAudit.transactionCallbackBodyAudit。
- 50个回调函数体中未发现直接 HTTP/SMTP/网络、文件系统、Cookie 或 key-provider API 调用。该结论仅限直接函数体，不代表间接 helper/callback 图闭合。
- 发现并追踪生产间接路径：POST /api/account/opaque-recovery-codes → replaceOpaqueRecoveryCodeSet transaction → consumeFreshAuthorization(tx) → consumeOpaqueLoginState(tx) / withOpaqueServer → getKeyProvider()。provider cache 为空时，惰性 FileKeyProvider.create() 执行 realpath/lstat/open/read/close，因此密钥文件 I/O 可能发生在数据库事务内。OPAQUE finishLogin 同时在事务回调内执行，但属于进程内协议运算，不是 HTTP。
- tests/opaque-login-http.integration.test.ts 覆盖恢复码签发/轮换/重放与数据库/审计结果，但未验证该路由在 provider 冷缓存/进程重启后的事务边界；tests/opaque-login-completion.integration.test.ts 使用 DB executor 调用 consumeOpaqueLoginState，不等价于 transaction-passed 路径。未执行本地 PostgreSQL 测试或冷启动运行实验。
- 将冷 provider 文件系统边界登记为现有 GOV-DB-006 的未闭合证据/处置项；不创建平行工作项，不在本次证据审查中改动 runtime、事务语义或 provider 初始化。全局 transaction/helper graph 保持 PARTIAL_OPEN。
- Catalog 仍39 entries / 31 routes，39/39 implementation verified、39/39 operation-key persisted、39/39 outcome PENDING；31 Route Handler HTTP acceptance 未启动。无字段判定 unused。
- 本工作包一次性更新蓝图§78、Manifest、中央追踪矩阵和执行台账；内部核对后统一提交。


## 2026-12-28 — GOV-DB-006：冷 Provider 事务内文件系统边界调用顺序复核（§79）

- 精确审查基线：`2fbf83c11f9459c5884d18d6abdd28a49b1f3030`。确认恢复码路由在打开 `replaceOpaqueRecoveryCodeSet` 事务后才调用授权 callback；callback 内的 `consumeOpaqueLoginState(tx)` 与 `withOpaqueServer()` 均会触达惰性 `getKeyProvider()`。
- Provider cache 是进程内 module-scoped promise。进程重启后 cache 为空时，`FileKeyProvider.create` 的 realpath/lstat/open/stat/read/close 可能在 PostgreSQL transaction 打开期间执行；warm cache 不构成冷启动安全证据。
- 现有恢复码 HTTP integration 覆盖签发/轮换/重放及持久化 hash/audit/DB outcomes，但未覆盖 fresh-process 冷缓存下的事务边界。直接 DB executor state-consumption test 不等价于该 transaction-passed callback。
- 新增蓝图§79及 Manifest `reviewAudit.transactionCallbackBodyAudit.coldProviderBoundaryDispositionAudit`；更新中央追踪矩阵。本次仅完成证据与处置门槛记录，不修改 runtime、事务语义、schema、migration 或测试行为。
- 处置状态 UNDECIDED / PENDING。关闭前须明确文件系统 key-provider 初始化是否允许发生在数据库事务内；若不允许，后续变更必须在事务前完成 provider/key access，保持一次性证明消费、credentialVersion 校验、恢复码原子替换、重放拒绝及审计回滚，并提供冷进程集成测试证据。
- GOV-DB-006 仍唯一 ACTIVE；transaction/helper graph 保持 PARTIAL_OPEN。Catalog 39/39 implementation 与 operation-key persistence verified，39/39 outcome PENDING；31 Route Handler HTTP acceptance 未启动。PR #72 维持 Open / Draft / Unmerged。


## 2026-12-28 — GOV-DB-006：AuthAuditEvent 生产读路径与不可变 Ledger ACL 复核（§80）

- 精确源码基线 `18e7a9ee27e05f3c045a429535a25e87511feb56`。审查31个Route Handler、13个app页面、21个库服务/schema文件及ACL迁移/断言；未发现限定应用面的生产AuthAuditEvent直接读取者，已审查生产服务交互为INSERT，未发现UPDATE/DELETE writer。
- `0001_audit_ledger_runtime_acl.sql` 对PUBLIC/runtime撤销后仅授予 `calendar_runtime` SELECT、INSERT；ACL脚本和不可变Ledger集成测试验证不能UPDATE/DELETE/TRUNCATE。命名集成测试的SELECT仅作为事件/actor/session/result/rollback readback，不是生产审计查询功能。
- 生产查询API、管理审计页面、retention/export消费者仍未建立；SELECT权限不等于reader实现。读侧/保留/导出继续PENDING；管理审计查询产品归阶段9，不在阶段1 G4实现。
- 新增蓝图§80及Manifest `reviewAudit.authAuditEventLifecycleCrosswalk.productionReadPathAudit`，更新中央追踪矩阵。本工作包仅证据审查和治理文档，无runtime/schema/migration/test behavior/CI/workspace/database变更。
- Catalog保持39/39 implementation与operation-key persistence verified、39/39 outcome PENDING；31 Route Handler HTTP acceptance未启动。GOV-DB-006仍唯一ACTIVE。


## 2026-12-28 — GOV-DB-006：User / UserCredential 时间戳与 authScheme 切换语义复核（§81）

- 精确源码基线 `0aee623ec0585dc8735f1a0556522d259e2c6da7`。确认User.updatedAt及UserCredential.updatedAt均NOT NULL、无数据库默认；User注册写入时间，但昵称/头像/密码变更未统一维护User.updatedAt；OPAQUE recovery completion更新UserCredential凭据材料/版本但未同步updatedAt。保留路径差异，不擅自修改。
- UserCredential.migratedAt nullable、无默认值，限定生产源码未找到writer/reader，PENDING不判unused。OPAQUE enrollment写入record/keyId但保留LEGACY_SCRYPT；OPAQUE login要求OPAQUE；recovery completion只接受并保留OPAQUE。HTTP integration测试显式验证L1状态和“待显式cutover”，隔离seed创建OPAQUE fixture不构成生产切换实现。
- 新增蓝图§81与Manifest `reviewAudit.userAndCredentialLifecycleCrosswalk.timestampAndSchemeFollowup`，更新中央追踪矩阵。本工作包只记录字段/路径语义与测试缺口，无runtime/schema/migration/test behavior变更。
- GOV-DB-006仍唯一ACTIVE；39/39 Catalog outcomes PENDING；31 Route Handler HTTP acceptance未启动。


## 2026-12-28 — GOV-DB-006：24表 / 225列 Schema-to-crosswalk 精确一致性核对（§82）

- 在精确基线 `ecab155d4997ac1c6e4cf714cb373f1350f68623` 对既有Schema inventory与13组领域字段crosswalk执行程序化集合比对：24/24表、225/225列匹配；missing/extra tables/columns均为0。新增Manifest `reviewAudit.schemaUsageGapTriage.fieldCrosswalkParityAudit` 与蓝图§82，并更新中央矩阵。
- 此为字段交叉记录覆盖一致性，不等于CRUD生命周期全部实现；仍保留无writer/reader、DB default、fixture-only、key/channel/recovery生命周期、timestamp/scheme/provider等PENDING。71个正向属性扫描未观察列仍不判unused。
- 不替代PostgreSQL catalog parity、全程序动态调用图或业务结果测试；本工作包未修改或执行runtime/schema/migration/test behavior/local DB/deployment。
- GOV-DB-006仍唯一ACTIVE；Catalog 39/39 implementation与operation-key persistence verified，39/39 outcome PENDING；31 Route Handler HTTP acceptance未启动。


## 2026-12-28 — GOV-DB-006 有界证据工作项关闭；GOV-API-001 激活

- 关闭基线 `ba7390a4d841a1dc20593ff43ec21e4f10c0886c`；PR Shared CI Run `52249793983` / Job `161578155084` success（46/46）。PR #72保持Open / Draft / Unmerged。
- 24张表/225列与既有table-specific crosswalk精确匹配，无missing/extra。23个transaction-owning modules与50个literal callback bodies完成有界审查；冷Provider事务内文件I/O等未决边界保持PENDING并分派未来阶段。39/39 Catalog implementation和operation-key persistence verified；39/39 outcome仍PENDING。
- GOV-DB-006按bounded evidence scope CLOSED；这不等于Stage1 G4完成，也不等于whole-program dynamic transaction graph证明。71个属性扫描未观察字段仍不得判unused。
- 唯一下一项GOV-API-001现激活：31 Route Handler paths / 39 HTTP methods实际handler acceptance。复用现有routeHandlerAudit与Calendar/SSO crosswalk，不建立平行矩阵。每个方法必须验证真实HTTP状态/响应/headers/cookies/auth/rate-limit/request parsing、DB before/after、audit/rollback及适用retry/replay/deferred SMTP结果；必须纳入默认PR Shared CI。
- 现有详细crosswalk分组：Calendar user 5方法、Calendar admin 10方法、SSO core 18方法；另有avatar GET/POST/DELETE、profile PATCH、devices GET/DELETE 6方法。39方法均未被误报为已HTTP验收。
- 13项REVIEW_REQUIRED与logger owner blocker仍留在既有G4队列；Stage1 G4继续IN_PROGRESS；Stage2–10 G0–G4仍NOT_STARTED。


## 2026-12-28 — GOV-API-001 治理校验修复（Run 52250671492）

- GOV-DB-006关闭与GOV-API-001激活提交 `91d894f41d20c34ac9da13c34dcee554d654024c` 的PR Shared CI在 `Validate global requirement traceability matrix` 失败；Typecheck/测试/build尚未作为失败原因。检查器指出GOV-API-001状态字段必须包含显式实现/验证状态或PENDING gap，且当前唯一活动工作项必须包含且仅包含一个 `完成后的唯一下一项` 字段。
- 已按既有检查器合同将GOV-API-001状态恢复为 `APPROVED; DOCUMENTED; PENDING` 并补充HTTP acceptance进行中说明；为活动工作项补入唯一下一项（13项REVIEW_REQUIRED资产与logger owner复核，须等待GOV-API-001完成）。同步更新蓝图§83；无runtime/test/CI workflow变更。


## 2026-12-28 — GOV-API-001：账号管理6个HTTP方法首批验收测试

- 当前唯一活动工作项仍为GOV-API-001。新增 tests/account-management-http.integration.test.ts，实际启动隔离Next dev server，使用AUTH_PERSISTENCE_TEST_DATABASE_URL建立唯一用户/session/device fixtures。
- 覆盖profile PATCH；avatar GET/POST/DELETE；devices GET；device DELETE。断言认证拒绝、profile JSON边界/严格schema、头像multipart/文件大小/MIME/读写/删除/缓存头/429限流、设备列表所有权/无效和不存在设备/跨用户404/设备与session撤销/当前session cookie清除，以及DB与AuthAuditEvent读回。
- 默认PR Shared CI集成测试步骤启用 ACCOUNT_HTTP_TEST_ENABLED=true；集成runner自动发现新 .integration.test.ts 文件。测试本地默认跳过，需用户显式启用且配置测试DB；没有创建或重置本地DB。
- 明确缺口：HTTP路径上的DB/audit写入失败注入尚未覆盖；service-level rollback tests不计为HTTP acceptance。该批次需等待精确PR Shared CI通过。


## 2026-12-28 — GOV-API-001 HTTP测试资产归属清单修复（Run 52252370793）

- 首次HTTP验收提交的PR Shared CI在Monorepo package/import/browser/server/change-impact boundary检查失败：新增 tests/account-management-http.integration.test.ts 尚未登记到Stage1 G4 asset ownership manifest，trackedBlobCount与entries数量不一致。
- 已将该文件按现有account-profile/account-devices测试归属登记为owner=sso、domain=identity-test、runtime=test、target=apps/sso/tests/account-management-http.integration.test.ts、disposition=PROPOSED；entries、source.trackedBlobCount、summary.trackedBlobCount同步+1。没有改变测试逻辑或运行时代码。
- 这是同一GOV-API-001首批HTTP验收工作包的CI修正提交；不重写历史，等待新的精确PR Shared CI验证边界检查及后续typecheck/tests。


## 2026-12-28 — GOV-API-001 资产归属汇总计数二次修复（Run 52252659816）

- 首次补入新HTTP集成测试资产后，第二次PR Shared CI仍在monorepo boundary检查失败：entries、trackedBlobCount已一致，但summary.ownerCounts.sso仍为旧值126；实际SSO owner entries为127。
- 已按manifest entries自动重算全部ownerCounts（root-tooling 184、sso 127、calendar 157、platform-shared 11），总计479；同步source.commit为修复前准确HEAD c2819f6be7321b2e6c83e79c8ee263858775d214。测试代码与CI workflow未改。


## 2026-12-28 — GOV-API-001 HTTP测试 TypeScript strict-index-signature 修复（Run 52252906758）

- 资产清单两项计数修正后，PR Shared CI已通过monorepo boundary；Typecheck发现 tests/account-management-http.integration.test.ts 第15行直接属性访问 ACCOUNT_HTTP_TEST_ENABLED 违反noPropertyAccessFromIndexSignature（TS4111）。
- 已改为 process.env["ACCOUNT_HTTP_TEST_ENABLED"] 索引访问；仅修正严格TypeScript访问形式，不改变测试开关语义、HTTP断言或运行时逻辑。等待新PR Shared CI继续验证。


## 2026-12-28 — GOV-API-001 HTTP头像响应断言修正（Run 52253206443）

- 首次启用账号管理HTTP测试后，PR Shared CI已通过边界检查与Typecheck，并实际执行新集成测试。失败点仅为avatar GET响应的Content-Length断言：Next.js dev HTTP fetch Response未暴露该header（actual null），而响应body的8字节内容与持久化字节尚未到达后续断言。
- 已移除Content-Length header强断言，继续断言Content-Type、Cache-Control、X-Content-Type-Options以及响应body与数据库保存的精确字节相等；文档同步说明不把未暴露的传输header作为验收条件。未修改业务路由。


## 2026-12-28 — GOV-API-001：Calendar user 五个Route Handler HTTP验收批次

- 基线HEAD：`4e5208b9b7a51d35a3ea3c6f4017f2e1b34bd42f`；前一账号管理六方法的PR Shared CI Run `52253892300` 已success（46/46）。
- 新增 `tests/calendar-user-http.integration.test.ts`，覆盖GET/POST `/api/festivals`、PATCH/DELETE `/api/festivals/[id]`、PATCH `/api/settings` 五个真实HTTP方法。测试通过隔离Next dev server执行，只使用显式 `AUTH_PERSISTENCE_TEST_DATABASE_URL`，不创建或重置本地DB。
- 覆盖匿名拒绝、query/body/Zod校验、ADMIN/USER派生scope、个人/公共可见性、跨用户所有权、创建/更新/删除、settings响应和DB读回、成功审计事件与operationKey。
- 默认PR Shared CI新增 `CALENDAR_USER_HTTP_TEST_ENABLED=true`，runner自动发现测试文件。当前工作包提交的精确PR Shared CI待验；在成功前五个方法保持IMPLEMENTED_PENDING_PR_SHARED_CI。
- HTTP层audit/database failure injection及路由rollback/catch分支仍PENDING；不将service-level rollback测试替代HTTP证据。下一唯一子批次为既有Calendar admin十个HTTP方法。


## 2026-12-28 — GOV-API-001 Traceability CI evidence correction（Run 52255038990）

- Calendar user HTTP验收提交的PR Shared CI在traceability validator失败：GOV-API-001行声明6/39 CI_VERIFIED，但证据列没有写出对应commit SHA；虽有Run ID，检查器仍要求commit SHA与workflow run同时存在。
- 已在该行补入账号管理首批精确commit 4e5208b9b7a51d35a3ea3c6f4017f2e1b34bd42f、PR Shared CI Run 52253892300与Job 161591331610（46/46）。Calendar user 5方法仍明确为当前提交待CI，不提前标记通过。
- 本次只修复中央追踪矩阵证据合同，不修改HTTP测试或业务实现；等待新的精确PR Shared CI。


## 2026-12-28 — GOV-API-001 Calendar user HTTP suite CI执行结果与验收状态校准

- Calendar user五方法HTTP suite由PR Shared CI Run 52255469406 / Job 161596407145在commit b96ab17927c0f002fb310d0624f9e60ba63d5ac3上通过（46/46）。账号管理六方法首批由Run 52253892300 / Job 161591331610在commit 4e5208b9b7a51d35a3ea3c6f4017f2e1b34bd42f上通过。
- 纠正验收语义：两批合计11/39个唯一方法仅登记为HTTP suite执行成功，不标记完整HTTP acceptance。当前0/39方法完整接受，因为HTTP audit/database失败注入与适用catch/internalFailure分支仍未覆盖；service-level rollback tests不替代HTTP验收。
- 重新核对31路径/39方法清单：旧remainingMethods重复包含devices GET/DELETE且遗漏OPAQUE login start/finish；现已按behaviorCrosswalk校正为六个唯一方法（avatar GET/POST/DELETE、profile PATCH、OPAQUE login start/finish）。剩余28个方法尚无HTTP suite。
- 当前唯一活动子批次为Calendar admin 10方法；随后SSO core与OPAQUE login start/finish；全39方法suite执行后再统一补齐失败/回滚分支。



### GOV-API-001 — Calendar admin HTTP acceptance batch (2026-12-28)

- 本批覆盖六个现有Route Handler文件中的十个真实HTTP方法：ChinaFestival GET/POST/PATCH/DELETE四个方法；年度安排导入POST、版本PATCH/DELETE；法定规则导入POST、版本PATCH/DELETE。
- 新增 `tests/calendar-admin-http.integration.test.ts`：独立Next.js dev server、唯一ADMIN/USER/session fixtures、显式 `AUTH_PERSISTENCE_TEST_DATABASE_URL`；覆盖匿名拒绝、持久化USER角色拒绝、query/body/YAML校验、ChinaFestival分页/创建/冲突/更新/启停/删除、两类版本导入/启停/删除、响应DTO、数据库读回及成功审计event/operationKey。
- 默认PR Shared CI启用 `CALENDAR_ADMIN_HTTP_TEST_ENABLED=true`；复用既有integration runner自动发现机制。测试不创建或重置本地数据库。
- Manifest登记新增测试资产；tracked blob总数与Calendar owner计数同步更新；蓝图§86、中央矩阵与执行台账同步更新。
- 本工作包提交的精确PR Shared CI待验；十方法暂为IMPLEMENTED_PENDING_PR_SHARED_CI。HTTP层数据库/审计失败注入及每路由catch/rollback/fail-closed分支仍PENDING，不将service-level rollback测试计作HTTP证据。
- 前11方法已分别由精确PR Shared CI验证：账号管理6方法（Run 52253892300）与Calendar user 5方法（Run 52255469406）。本批CI通过后唯一下一子批次为SSO core十八方法。



### GOV-API-001 — Calendar admin HTTP CI failure diagnosis and correction (2026-12-28)

- 精确PR Shared CI Run `52256973051` / Job `161601500234` 在commit `72ba1507dc92485d7c4b53ff3397e17f77b83dbc` 上失败。integration runner结果154 tests：152 pass、1 skipped、1 fail。
- 唯一失败为 `tests/calendar-admin-http.integration.test.ts` 的 `finally` 清理：测试直接DELETE其创建的 `AuthAuditEvent`，被数据库append-only权限策略拒绝，SQLSTATE `42501`。路由断言已执行到finally阶段。
- 正确修复不是放宽审计表权限，而是停止删除审计事件；不可篡改审计记录保留为测试证据，其他测试拥有的节日/年度安排/法定规则/用户session fixtures仍按授权路径清理。
- 因原提交已发布且禁止改写历史，本修正作为同一唯一活动GOV-API-001下的有界CI修复跟进提交；十个Calendar admin方法继续IMPLEMENTED_PENDING_PR_SHARED_CI，直到修正提交的精确PR Shared CI通过。
- 本次不扩展SSO批次；HTTP audit/database failure injection及route catch/rollback/fail-closed仍PENDING。



### GOV-API-001 — Calendar festival empty PATCH body defect (2026-12-28)

- Exact PR Shared CI Run `52258006985` failed after the append-only audit cleanup correction. Integration runner: 154 tests, 152 pass, one skipped, one failed.
- The only failure was `tests/calendar-admin-http.integration.test.ts:216`: empty body `PATCH {}` returned 200 rather than 422.
- Root cause confirmed by route/schema source: `chinaFestivalInputSchema.partial()` inherited the `sortOrder` default, allowing an empty object to become a non-empty parsed patch.
- Fix: reject non-object, array, null and empty object bodies before schema parsing; retain the 422 HTTP acceptance assertion. No production database/audit policy change.
- Calendar admin 10 methods remain IMPLEMENTED_PENDING_PR_SHARED_CI until the exact PR Shared CI for the fix passes. No SSO batch is opened while this single work item remains active.



### GOV-API-001 — Statutory rule DELETE response assertion correction (2026-12-28)

- 精确PR Shared CI Run `52258747128` / Job `161607146098` 失败。Integration runner 154 tests：152 pass、1 skipped、1 fail。
- 唯一失败：`tests/calendar-admin-http.integration.test.ts:274`。实际 DELETE 响应为 `{ success: true, id: <rule-set id> }`，测试错误地只期待 `{ success: true }`。
- 路由实现明确返回删除资源 id，且该响应契约与其他 Calendar DELETE endpoint 一致；这是测试断言不完整，不是生产路由缺陷。
- 修正：断言 success 与 id 精确匹配本次创建的 statutoryBody.id，并保留 DB readback 断言验证行已删除。仅修改测试及对应文档追踪。
- Calendar admin 十个方法继续IMPLEMENTED_PENDING_PR_SHARED_CI；不启动SSO批次，直到修正提交的精确PR Shared CI成功。


## 2026-12-28 — GOV-API-001 Calendar admin CI closeout and OPAQUE HTTP suite activation

- Calendar admin ten-method suite `tests/calendar-admin-http.integration.test.ts` is verified by exact PR Shared CI Run `52260547145` / Job `161613055172` on commit `64cd00e15ba79b82cbb7d1aa2bbdfe99b10d57b3`; all 46 steps passed. PR #72 remains Open / Draft / Unmerged.
- Updated the existing Calendar admin acceptance audit to `SHARED_CI_HTTP_SUITE_EXECUTED_PARTIAL_ACCEPTANCE_OPEN`. The ten methods are not fully accepted: HTTP-path database/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING.
- Activated existing `tests/opaque-login-http.integration.test.ts` in default PR Shared CI with `OPAQUE_HTTP_TEST_ENABLED=true`. It is intended to cover three unique methods: OPAQUE login start, OPAQUE login finish and OPAQUE recovery-code issuance/rotation. Adjacent oversized-body/legacy-auth probes are not counted as full method acceptance.
- This activation commit has 21/39 previously CI-verified methods, 3/39 pending this commit's exact PR Shared CI, 15/39 without HTTP suite, and 0/39 fully accepted. No local database was created or tests run.
- GOV-API-001 remains the sole ACTIVE work item. The only next sub-batch after this exact CI succeeds is the remaining SSO core HTTP methods; failure-injection/catch branch work remains a later bounded acceptance pass within GOV-API-001.



### GOV-API-001 — OPAQUE HTTP CI failure diagnosis and test isolation correction

- Exact PR Shared CI Run `52263002846` / Job `161621227026` failed at `tests/password-reset-request-audit.integration.test.ts:20`: expected two `PASSWORD_RESET_REQUESTED` audit rows, observed three; 153/154 integration tests passed.
- Root cause: all integration test files were executed concurrently; OPAQUE HTTP suite's isolated Next.js process committed an additional forgot-password audit event while the rollback-transaction test performed a global event-type query. This is cross-process test-database interference, not evidence of a production audit defect.
- Correction: sequentially run ordinary integration files, then the OPAQUE HTTP suite in its own Node test process, then audit-trigger cleanup. Preserve all assertions and immutable audit rows; add runner helper tests for each failure path.
- No product runtime or schema changes; no local DB/test run. OPAQUE suite remains pending exact PR Shared CI for the corrective commit. PR #72 remains Open / Draft / Unmerged.
- GOV-API-001 remains the sole ACTIVE item; do not start the remaining SSO HTTP methods until this exact CI succeeds.


### GOV-API-001 — OPAQUE legacy-account registration HTTP acceptance batch (2026-12-28)

- Extended the existing default-Shared-CI OPAQUE HTTP suite to exercise POST /api/auth/opaque/registration/start and POST /api/auth/opaque/registration/finish against an isolated Next.js server and the configured CI PostgreSQL database.
- The actual HTTP flow authenticates a LEGACY_SCRYPT account, performs the client registration ceremony, and asserts response/cache/cookie contracts, persisted OPAQUE record and key ID, unchanged LEGACY_SCRYPT authority/version, challenge consumption, audit operation keys and one-time finish replay rejection.
- The prior runner-isolation correction is verified by exact PR Shared CI Run 52264821941 / Job 161627192537 on commit dc34a2fbc9d2a6867692c12dae0881969663d421.
- This implementation adds two methods pending the exact current commit's PR Shared CI; do not increment the executed count before that CI passes. Current verified execution evidence remains 24/39, 13/39 have no HTTP suite, and 0/39 are fully accepted. HTTP failure injection and applicable catch/fail-closed branches remain PENDING. No local DB/test was used.
- GOV-API-001 remains the sole ACTIVE work item. PR #72 remains Open / Draft / Unmerged.

| Stage | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO architecture | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 Identity / authz / audit / multitenancy | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL no physical FKs | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 Logical references / app-layer integrity | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM authority | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO separation | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar app | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP multitenant authorization | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 9 Admin governance | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 Integration / security acceptance / deploy | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |


### GOV-API-001 — Registration HTTP suite TypeScript correction (2026-12-28)

- Exact PR Shared CI Run 52268147413 / Job 161638156488 failed at Typecheck with TS2451: duplicate `enrolledCredential` declarations at lines 415 and 479 in `tests/opaque-login-http.integration.test.ts`.
- Renamed only the new registration local to `registrationEnrolledCredential`; retained the existing L1 assertion and all tests. Failure occurred before PostgreSQL/HTTP execution; no product defect is established.
- Counts remain 24/39 executed, 2 pending exact CI, 13 without suite, 0 fully accepted. No local tests or DB were run. GOV-API-001 remains the sole ACTIVE item.


### GOV-API-001 — OPAQUE HTTP password-policy fixture correction (2026-12-28)

- Exact PR Shared CI Run `52269518769` / Job `161642733797` on commit `8344dc6e491d4a65f4bc0ead8ce37b872b197497` completed with failure in the isolated OPAQUE HTTP suite; Typecheck and the ordinary integration group had passed.
- Failure: the OPAQUE-account legacy password-change assertion expected 409 but received 422. The route uses `passwordChangeSchema`, which correctly requires lowercase, uppercase and numeric characters. The test supplied an unconstrained random Base64URL replacement password that did not guarantee uppercase, so schema validation returned 422 before the intended OPAQUE-scheme conflict branch.
- Correction: prefix the generated test password with `Aa1-`, guaranteeing all required character classes and minimum length. Preserve the 409 assertion, unchanged password-hash DB readback, and active-session assertion. No production route/schema or policy relaxation.
- Counts remain 24/39 exact-PR-Shared-CI HTTP-suite executions, 2/39 methods implemented and pending this correction's exact CI, 13/39 without a suite, and 0/39 fully accepted. HTTP-layer DB/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING. No local tests or database were run.
- GOV-API-001 remains the sole ACTIVE item. PR #72 remains Open / Draft / Unmerged; no next SSO core batch starts until this correction's exact PR Shared CI passes.


### GOV-API-001 — Traceability matrix CI evidence correction (2026-12-28)

- Exact PR Shared CI Run `52273173798` / Job `161654915981` on commit `9c8cacb1fc6d19338feb76a8b4e408f1aa478f81` failed only at `Validate global requirement traceability matrix`: GOV-API-001 declared CI_VERIFIED in its status cell but the evidence cell lacked a commit SHA paired with a workflow Run number.
- Corrected the matrix evidence cell with exact successful commit/PR Shared CI Run/Job pairs for account management (6), Calendar user (5), Calendar admin (10), and OPAQUE login/recovery-code (3), totaling 24/39 executed HTTP suite methods. Kept 2 registration methods pending current exact CI, 13 methods without suites, and 0 fully accepted.
- This was a documentation traceability-gate failure, not a test/runtime failure. No test or production code changed. No local tests/database were run.
- GOV-API-001 remains the sole ACTIVE item. PR #72 remains Open / Draft / Unmerged.


### GOV-API-001 — OPAQUE registration HTTP suite exact CI closeout (2026-12-28)

- Corrective commit `9c8cacb1fc6d19338feb76a8b4e408f1aa478f81` passed exact PR Shared CI Run `52274057354` / Job `161657845382` with conclusion `success`; the Shared CI quality-gate job completed successfully.
- The two actual-handler methods POST `/api/auth/opaque/registration/start` and POST `/api/auth/opaque/registration/finish` are now counted as HTTP-suite executed. The deterministic `Aa1-` fixture prefix resolves the earlier password-policy 422 without weakening the expected OPAQUE 409 conflict, DB hash, or active-session assertions.
- Updated total: 26/39 unique methods have exact PR Shared CI HTTP-suite execution evidence; 13/39 still have no suite; 0/39 are fully accepted. HTTP DB/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING.
- Push Run `52274049613` succeeded for this SHA; its Shared CI job was skipped because an open PR exists. PR Shared CI Run `52274057354` is the authoritative execution evidence.
- GOV-API-001 remains the sole ACTIVE item. PR #72 remains Open / Draft / Unmerged. Next bounded sub-batch: remaining SSO core HTTP methods; the 13 REVIEW_REQUIRED asset/logger-owner disposition stays queued.


## 97. GOV-API-001 — Device enrollment HTTP acceptance and same-origin fixture correction (2026-12-28)

- Device enrollment actual-handler HTTP coverage was added to the existing default-PR-Shared-CI OPAQUE HTTP integration suite for POST `/api/auth/device-enrollment/start` and POST `/api/auth/device-enrollment/finish`. No parallel runner, workflow or route matrix was created.
- The first Shared CI attempt on commit `543378a23f7858a20a95e774370f3a9a0a247640`, Run `52312236464` / Job `161785452571`, failed because the isolated test server used a 127.0.0.1 URL while Next.js normalized `request.nextUrl.origin` to localhost. The proxy's strict same-origin check correctly rejected the mismatch; no security relaxation was made.
- Correction commit `05d7e5a54a8e21ef81f7e6b66aabfd8db97ca5a2` uses localhost consistently for the isolated server base URL, APP_URL and request Origin, and removes temporary development-only proxy diagnostics. Production proxy behavior and strict origin validation are unchanged.
- Exact PR Shared CI Run `52313146893` / Job `161788523801` passed for that exact commit. The isolated OPAQUE HTTP test reported 1 test, 1 pass, 0 fail, 0 skipped; the actual Next.js server suite therefore executed rather than being skipped. The job also completed TypeScript, PostgreSQL integration and build quality gates successfully.
- The two methods' HTTP assertions cover authentication, origin rejection, rate limiting, challenge persistence/replacement, proof verification, request parsing/body bounds, device persistence, challenge single-use, session binding, replay rejection, response/cache/cookie behavior and audit outcomes/operation keys.
- Updated unique HTTP-suite execution evidence: 28/39 methods; 11/39 methods still have no HTTP suite; 0/39 methods are fully accepted. HTTP-layer DB/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING. No service-level test is substituted for HTTP evidence.
- The existing routeHandlerAudit, SSO acceptance crosswalk, asset-ownership manifest, central GOV traceability row and this execution ledger are reconciled in one governance update. No local PostgreSQL database was created or used and no local tests were run.
- GOV-API-001 remains the sole ACTIVE work item. The next bounded sub-batch is the remaining SSO core HTTP methods; do not activate the 13 REVIEW_REQUIRED asset/logger-owner disposition work. PR #72 remains Open / Draft / Unmerged.


## 98. GOV-API-001 — SSO core login/register/logout HTTP acceptance CI closeout (2026-12-28)

- Exact source commit: `d89ec90b224b87e2404db96159c7e0911c4acd9d`. Push Run `52316880716` was overall success but its Shared CI quality-gates job was skipped; it is not the test evidence.
- Exact PR Shared CI Run `52316887326` / Job `161801311614` for the same commit passed. The actual isolated HTTP suite reported 1 test, 1 pass, 0 fail, 0 skipped; Typecheck, PostgreSQL integration and production build gates also passed.
- Added execution evidence for POST `/api/auth/login`, POST `/api/auth/register`, POST `/api/auth/logout`: login cookie/session/version and success/failure audit; registration schema/generic response/DB USER row/no session/duplicate behavior/audit; logout cookie-backed revocation/expired cookie/audit/idempotent replay.
- The earlier test-only corrections were a duplicate TypeScript local name and an assertion expecting Max-Age=0 where the handler actually returns an Expires epoch date. No production route behavior changed.
- Updated count: **31/39** unique methods have exact default PR Shared CI HTTP-suite execution evidence; **8/39** have no HTTP suite; **0/39** are fully accepted. HTTP-layer DB/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING.
- GOV-API-001 remains the sole ACTIVE work item; Stage 1 G4 remains IN_PROGRESS. PR #72 remains Open / Draft / Unmerged. No local PostgreSQL database or local tests were used.

| Stage | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO architecture | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 Identity / authz / audit / multitenancy | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL no physical FKs | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 Logical references / app-layer integrity | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM authority | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO separation | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar app | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP multitenant authorization | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 9 Admin governance | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 Integration / security acceptance / deploy | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |



## 99. GOV-API-001 — logout/recovery HTTP assertion ordering CI closeout (2026-12-28)

- Test-only commit `36ef963b72631aceeb24b2d5aef5ce408434532d` reorders the existing logout assertions to run before OPAQUE recovery registration finish revokes the active session. It preserves logout response/cookie/audit/replay assertions; no production code changed.
- Exact PR Shared CI Run `52324177897` / Job `161826250985`, event `pull_request`, exact head SHA `36ef963b72631aceeb24b2d5aef5ce408434532d`: success. PR #72 is still Open / Draft / Unmerged at this SHA.
- CI ran `pnpm test` → `pnpm test:all` → `pnpm test:unit` and `pnpm test:integration`; the checked-in integration runner executes the core integration group, then the isolated OPAQUE HTTP suite `tests/opaque-login-http.integration.test.ts` when present. CI sets `OPAQUE_HTTP_TEST_ENABLED=true`; the exact Shared CI job completed successfully, including Typecheck, PostgreSQL tests and production build.
- Current GOV-API-001 counters: **31/39** methods have default PR Shared CI HTTP-suite execution evidence; **8/39** have no HTTP suite; **0/39** are fully accepted. HTTP-layer DB/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING. The suite execution evidence must not be described as full acceptance.
- The raw job log returned by GitHub was truncated at the provider response limit before the isolated suite's individual TAP summary. The runner source and CI environment establish that the isolated suite is part of the successful test command; no per-test TAP count is asserted from the truncated log.
- Stage 1 G4 remains IN_PROGRESS; GOV-API-001 remains the sole ACTIVE work item. PR #72 remains Open / Draft / Unmerged. No local database or local tests were used.



## 2026-12-29 — GOV-API-001 legacy password-reset HTTP suite CI closeout

- Exact test correction commit: `8eec9678a17734cefab6b0421b2e7a87d8a19b00`; PR Shared CI Run `52335599373` / Job `161865474208` completed successfully.
- The isolated `tests/opaque-login-http.integration.test.ts` reported 1/1 passed, 0 failed and 0 skipped. Actual HTTP POST `/api/auth/forgot-password` and POST `/api/auth/reset-password` now have default PR Shared CI execution evidence, including SMTP quoted-printable decoding, reset link/token extraction, token digest persistence, successful consumption, replay rejection, credential/session state and audit outcome.
- The test also verifies that failed legacy login creates no new session and leaves no active session while preserving revoked historical Session records.
- Updated unique method count: **33/39** methods have exact default PR Shared CI HTTP-suite execution evidence; **6/39** have no HTTP suite; **0/39** are fully accepted. HTTP-layer DB/audit failure injection and applicable catch/rollback/fail-closed branches remain PENDING.
- GOV-API-001 remains the sole ACTIVE work item. Stage 1 G4 remains IN_PROGRESS; Stage 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local PostgreSQL database or local tests were used.


## 2026-12-29 — GOV-API-001 39-method HTTP suite inventory reconciliation

- 在唯一的31路由/39方法清单中逐项核对实际HTTP调用与默认PR Shared CI执行证据。旧Manifest和SSO crosswalk的字段标记滞后于后续对既有OPAQUE HTTP suite的扩展；本次只校准证据与计数，不新增测试或修改运行时代码。
- 精确当前HEAD `9ef0f013ca2b8be2004d643dcf40f82f6f8919c4` 的PR Shared CI Run `52428984504` / Job `162183441441`：success。日志确认core integration group 153/153通过，隔离的 `tests/opaque-login-http.integration.test.ts` 1/1通过、0失败、0跳过；Typecheck、治理/数据库门禁和production build均通过。
- 四个默认CI HTTP suite：account management 6方法、Calendar user 5方法、Calendar admin 10方法、OPAQUE suite 19个实际HTTP方法调用。OPAQUE suite与account suite的 `PATCH /api/account/profile` 重叠；devices GET/DELETE由account suite覆盖。按canonical inventory去重后为39/39，不重复计数。
- 纠正的六个过期缺口为 `PATCH /api/account/password` 和五个OPAQUE recovery POST方法（recovery registration start/finish、recovery start、confirm-email、verify-code）。这些调用已存在于OPAQUE suite，并随当前HEAD的默认PR Shared CI成功执行。
- 当前计数：**39/39** 有默认PR Shared CI实际HTTP suite执行证据；**0/39** 无HTTP suite；**0/39** 完整接受。HTTP层DB/audit failure injection及适用catch/internal-failure/rollback/fail-closed断言仍PENDING，因此GOV-API-001继续ACTIVE。
- 十阶段矩阵不变：Stage 1 G0–G3 COMPLETE、G4 IN_PROGRESS；Stage 2–10所有G0–G4 NOT_STARTED。WP0 CLOSED；PR #72仍Open / Draft / Unmerged。未连接本地数据库，未运行本地测试。


## 2026-12-29 — GOV-API-001 traceability evidence-gate repair

- 文档提交 `6521b0fad118d76f5baa0b5fc8981ca7af67f32b` 的 PR Shared CI Run `52432776636` / Job `162196221946` 在 `Validate global requirement traceability matrix` 失败；诊断为 GOV-API-001 的 CI_VERIFIED 证据栏缺少可识别的 commit SHA（此前误写成字面占位符 `${head}`）。
- 当前修复仅将该证据栏替换为真实测试证据 commit `9ef0f013ca2b8be2004d643dcf40f82f6f8919c4` 和 PR Shared CI Run `52428984504` / Job `162183441441`（success）。不改变 39/39 suite-execution 计数；失败注入与适用分支仍 PENDING。等待本修复提交的 PR Shared CI。


## 2026-12-29 — GOV-API-001 cross-process HTTP audit-failure injection, first slice

- Source review identified why the existing service-level failure injector could not prove Route Handler failure behavior: `set_config('carve_time.audit_failure', ..., true)` is transaction-local to the test connection, while actual HTTP calls execute in a separate Next.js process and PostgreSQL pool.
- Implemented a test-only cross-process transport using a base64-encoded JSON PostgreSQL startup GUC passed only to the isolated Next.js child process through `PGOPTIONS`. The existing temporary audit trigger decodes and matches the fixture user and event type; no production schema/runtime behavior or persistent control table is added.
- Added the first actual-handler failure case to `PATCH /api/account/profile`: injected `PROFILE_UPDATED` audit append failure must return HTTP 500, preserve the original nickname through transaction rollback, and leave no success audit row. Existing successful profile mutation remains the control case.
- The test uses the existing trigger bootstrap and cleanup lifecycle. Exact PR Shared CI for this commit is pending; no local database or local test run is claimed.
- GOV-API-001 counters remain 39/39 methods with default PR Shared CI HTTP-suite execution evidence, 0/39 without a suite, and 0/39 fully accepted. This commit adds one HTTP failure-branch assertion but does not mark the method fully accepted until its exact CI passes and all other applicable branches are reconciled. The remaining methods' applicable failure/catch/rollback/fail-closed coverage remains PENDING.
- GOV-API-001 remains the sole ACTIVE work item; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged.


## 2026-12-29 — GOV-API-001 TypeScript CI correction for HTTP failure injection

- PR Shared CI Run `52436338416` / Job `162208239560` failed only at Typecheck with TS4111 on `process.env.PGOPTIONS`; repository policy `noPropertyAccessFromIndexSignature` requires indexed environment access.
- Corrected the test-only child-process environment lookup to `process.env["PGOPTIONS"]`. No HTTP behavior, injection design, schema, or acceptance assertions changed.
- The failed CI run did not execute the database/HTTP integration suites because Typecheck stopped the quality-gate job. The indexed-access correction was subsequently verified by exact PR Shared CI Run `52436673204` / Job `162209369083` on commit `ad7bada73c80e990d596dcbce2923f6802cba5d3`.
- The exact job passed Typecheck, Unit and PostgreSQL integration tests, Next.js production build, temporary audit-trigger cleanup, final audit ACL/no-trigger checks, and all other required quality gates. Logs include the actual HTTP test's `injected HTTP profile audit failure` PostgreSQL error and the passing account profile/avatar/device Route Handler HTTP test group.
- The first `PATCH /api/account/profile` HTTP audit-failure slice is now CI-verified: the injected `PROFILE_UPDATED` append failure returned the asserted failure response, the profile mutation rolled back, and no success audit event persisted. Existing successful mutation remains the control path. No local PostgreSQL database or local tests are claimed.
- This closes only the first bounded HTTP failure slice. GOV-API-001 remains 39/39 suite-executed, 0/39 without suite, and 0/39 fully accepted; method-specific applicable failure/catch/rollback/fail-closed branches remain PENDING.


## 2026-12-29 — GOV-API-001 first cross-process HTTP audit-failure slice CI acceptance

- Exact HEAD `ad7bada73c80e990d596dcbce2923f6802cba5d3`; PR Shared CI Run `52436673204` / Job `162209369083`: completed / success. PR #72 remains Open / Draft / Unmerged; PR head and branch HEAD match.
- Typecheck, PostgreSQL Unit/Integration tests, Next.js production build, Drizzle lifecycle/baseline/idempotency checks, AuthAuditEvent ownership/ACL checks, temporary trigger cleanup and final no-trigger catalog checks all passed.
- HTTP evidence: the account profile/avatar/device Route Handler HTTP group passed; PostgreSQL logs show the targeted `injected HTTP profile audit failure` was raised in the HTTP server process. The new profile failure assertion verifies the HTTP failure response, unchanged nickname after transaction rollback, and absence of a persisted `PROFILE_UPDATED` event; the existing success path remains the control.
- The prior TS4111 Typecheck failure was corrected with indexed environment access `process.env["PGOPTIONS"]`; the corrected exact SHA passed the complete Shared CI job.
- The first bounded HTTP failure slice is verified, not the whole method: counters remain 39/39 with default HTTP suite execution evidence, 0/39 without suite, 0/39 fully accepted. Remaining applicable per-method failure/catch/rollback/fail-closed assertions stay PENDING.
- The Stage 1 G4 asset ownership manifest was reviewed and intentionally left unchanged: this evidence-only acceptance update adds no tracked runtime/test asset path and does not change ownership/runtime/disposition counts. The route/method acceptance manifest and crosswalk remain in the authoritative G4 blueprint; their acceptance state is updated there and in the central matrix.
- GOV-API-001 remains the sole ACTIVE work item. No next G4 queue item is activated; no local database/test execution is claimed.


## 2026-12-29 — GOV-API-001 next bounded slice selected: avatar upload audit rollback

- The preceding documentation closeout commit d94f7c8f987c869192dc1028ad61dd45fe877899 passed exact PR Shared CI Run 52442235595 / Job 162227853012: Typecheck, all governance/database checks, Unit/PostgreSQL integration tests, temporary trigger cleanup and Next.js production build succeeded. PR #72 remains Open / Draft / Unmerged at that SHA.
- Source evidence review selected POST /api/account/avatar as the next bounded failure slice. The Route Handler catches persistence/audit failures and returns HTTP 500; saveUserAvatarWithAudit updates avatar data/MIME/timestamp and appends AVATAR_UPLOADED within one transaction.
- Documentation-first acceptance contract is recorded in G4 blueprint section 102. The implementation extends the existing test-only cross-process PostgreSQL startup-GUC failure injector to support multiple targeted specs without changing production code or breaking object-form transaction-local tests.
- Required HTTP assertions: dedicated authenticated fixture, valid PNG request, injected AVATAR_UPLOADED append failure, stable HTTP 500 response, avatar fields remain null after rollback, and no success audit row persists. Existing successful avatar upload remains the control.
- This is a sub-slice of the sole ACTIVE GOV-API-001 item; no new work item or stage is opened. Counters remain 39/39 HTTP-suite executed, 0/39 without a suite, 0/39 fully accepted. No local database/tests are claimed.


## 2026-12-29 — GOV-API-001 HTTP avatar-upload audit-failure rollback exact CI closeout

- Exact implementation HEAD `b7e8b7a4d38d4b1d2e4c6908a36ae2fd08bd20aa`; PR Shared CI Run `52443319921` / Job `162231471440`: completed / success. PR #72 remains Open / Draft / Unmerged; branch HEAD and PR head match.
- Job logs confirm the default account profile/avatar/device Route Handler HTTP group passed. PostgreSQL recorded the targeted `injected HTTP avatar upload audit failure` in the isolated Next.js HTTP process after the profile failure injection, proving the AVATAR_UPLOADED failure path executed.
- The new actual HTTP POST `/api/account/avatar` assertion verifies the stable HTTP 500 response, rollback of avatar bytes/MIME/timestamp to null, and absence of a persisted `AVATAR_UPLOADED` success audit row. Existing successful avatar upload remains the control path. This verifies one applicable failure branch, not full acceptance of the method.
- Core PostgreSQL integration group: 153/153 passed; governance/unit group: 278/278 passed; isolated OPAQUE HTTP suite: 1/1 passed. Typecheck, Next.js production build, Drizzle baseline/deploy/idempotency checks, audit ownership/ACL, trigger cleanup and final no-trigger catalog checks passed. The final PostgreSQL catalog check reports 0 user-defined triggers and 0 physical foreign keys.
- The test-only trigger helper's multi-spec JSON support preserves the transaction-local object form and supports targeted HTTP startup-GUC specs. No production route/service/schema change was introduced.
- The G4 asset ownership manifest was reviewed and intentionally left unchanged: this evidence-only work package changes no tracked asset path, owner, runtime, consumer, or disposition.
- GOV-API-001 counters remain **39/39** methods with default PR Shared CI HTTP-suite execution evidence, **0/39** without a suite, and **0/39** fully accepted. HTTP failure/catch/rollback/fail-closed branches remain open per method; neither profile nor avatar slice alone makes its entire method fully accepted.
- GOV-API-001 remains the sole ACTIVE work item; Stage 1 G4 remains IN_PROGRESS. No local PostgreSQL database or local tests are claimed. Next step: update the existing route/method crosswalk acceptance evidence for this bounded slice, then select the next applicable failure branch only after this documentation commit's exact PR Shared CI passes.

| Stage | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO architecture | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 Identity / authz / audit / multitenancy | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL no physical FKs | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 Logical references / app-layer integrity | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM authority | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO separation | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar app | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP multitenant authorization | NOT_STARTED | NOT_STARTED | NOT STARTED | NOT_STARTED | NOT_STARTED |
| 9 Admin governance | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 Integration / security acceptance / deploy | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |


## 2026-12-29 — GOV-API-001 next bounded slice selected: avatar deletion audit rollback

- The previous documentation closeout commit `fb2cf3f923a6a3d3319839e932f571350dbea531` passed PR Shared CI Run `52444591655` / Job `162235677629`: success. PR #72 remains Open / Draft / Unmerged and branch/PR HEAD match.
- Source review of `app/api/account/avatar/route.ts` and `lib/security/account-profile-audit.ts` confirms DELETE calls `deleteUserAvatarWithAudit`; the service clears avatar bytes/MIME/timestamp and inserts `AVATAR_DELETED` inside one database transaction. The handler catches persistence/audit failures and returns HTTP 500 with the stable response `{ message: "头像删除失败，请稍后重试" }`.
- Documentation-first bounded acceptance: seed a dedicated authenticated fixture with a known PNG avatar, inject only that fixture's `AVATAR_DELETED` append failure through the existing isolated Next.js PostgreSQL startup-GUC transport, issue a real HTTP DELETE, and assert HTTP 500, unchanged avatar bytes/MIME/timestamp, and no persisted `AVATAR_DELETED` success event. Preserve the existing successful DELETE control path.
- No production route/service/schema change is planned. This remains a branch-level sub-slice of sole ACTIVE GOV-API-001; counters remain 39/39 methods with default HTTP suite evidence, 0/39 without suite, and 0/39 fully accepted. No local database/tests are claimed.


## 2026-12-29 — GOV-API-001 HTTP avatar-deletion audit-failure rollback exact CI closeout

- Exact implementation HEAD `b97c69eddaaa5e80b6bdc897b4d2bb5e0432c1e0`; PR Shared CI Run `52445815250` / Job `162239661336`: completed / success. PR #72 remains Open / Draft / Unmerged; branch HEAD and PR head match.
- The account-management HTTP integration group executed and passed the targeted avatar-deletion test: `avatar deletion rolls back if its immutable audit append fails`. PostgreSQL logs record `injected HTTP avatar deletion audit failure` from the isolated HTTP process, confirming the cross-process failure injection reached the actual DELETE handler.
- The actual HTTP DELETE `/api/account/avatar` assertions passed: stable HTTP 500 response/body, original avatar bytes/MIME/timestamp preserved after transaction rollback, and no persisted `AVATAR_DELETED` success audit row. Existing successful avatar deletion remains the control path.
- Core PostgreSQL integration group: 153/153 passed. Typecheck, governance/database checks, Drizzle lifecycle/baseline/idempotency checks, AuthAuditEvent ownership/ACL checks, Next.js production build, temporary trigger cleanup and final catalog checks passed; final catalog reports 0 user-defined triggers and 0 physical foreign keys.
- No production route/service/schema behavior changed. The asset ownership Manifest was reviewed and intentionally left unchanged because this evidence-only test addition changes no asset ownership/runtime/path disposition.
- This verifies one applicable failure branch for DELETE avatar, not full method acceptance. Counters remain **39/39** methods with default PR Shared CI HTTP-suite execution evidence, **0/39** without a suite, and **0/39** fully accepted. Other applicable method-specific failure/catch/rollback/fail-closed branches remain PENDING.
- GOV-API-001 remains the sole ACTIVE work item; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. No local PostgreSQL database or local tests are claimed.
- Next: wait for this evidence-only documentation commit's exact PR Shared CI; only after it passes, select the next bounded failure branch within GOV-API-001.


## 2026-12-29 — GOV-API-001 next bounded slice selected: password-change audit rollback

- The preceding evidence-only documentation commit `f6fa113494b5156395a88c6cc6933d11dcebc7c0` passed exact PR Shared CI Run `52452427192` / Job `162261531533`: success. PR #72 remains Open / Draft / Unmerged; branch and PR head match.
- Source review of `app/api/account/password/route.ts` and `lib/security/password-change.ts` confirms the legacy password PATCH calls `changeLegacyPassword`. Password hash update, credential-version insert/increment, reset-token deletion, prior-session revocation and `PASSWORD_CHANGED` append share one transaction. The handler catches audit persistence failure as HTTP 500; old-session destruction and replacement-session creation happen only after the transaction succeeds.
- Documentation-first contract is recorded in G4 blueprint §105. The isolated OPAQUE/password HTTP suite now adds a dedicated legacy fixture, real login cookie and outstanding reset token; injects only its `PASSWORD_CHANGED` append failure via the existing test-only startup-GUC transport; and asserts HTTP 500/stable body, no replacement cookie, unchanged password hash, no credential row/version change, preserved reset token, original session still active and no success audit row. Existing successful password-change flow remains the control.
- Implementation is test-only; no production route/service/schema behavior changes. The exact PR Shared CI for this work package is pending. No local database or local tests are claimed.
- GOV-API-001 remains sole ACTIVE. Counters remain 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted. The three prior profile/avatar audit-failure branches remain CI-verified; this password branch is PENDING until its exact CI log confirms the targeted injection and all assertions pass.


## 2026-12-29 — GOV-API-001 HTTP password-change audit-failure rollback exact CI closeout

- Exact implementation commit: `2b601db6eb89ce4784898a7b553cd5cbc1f7e9e6`. PR Shared CI Run `52454430434` / Job `162268063178`: completed / success. PR #72 remains Open / Draft / Unmerged; branch HEAD and PR head match.
- The default isolated OPAQUE/password HTTP integration test executed. PostgreSQL logs explicitly contain `injected HTTP password change audit failure` from the isolated Next.js process, proving the failure injection reached the actual authenticated HTTP PATCH handler.
- The HTTP assertions passed: PATCH `/api/account/password` returned HTTP 500 with the stable response; no replacement Set-Cookie was issued; password hash remained unchanged; no UserCredential row/version was created; the outstanding password-reset token remained; the original session remained unrevoked; and no successful `PASSWORD_CHANGED` audit row persisted. The existing successful password-change control path also passed.
- Shared CI passed 153 core PostgreSQL integration tests and 278 governance/unit tests, Typecheck, governance/database gates, Drizzle lifecycle/baseline/idempotency, AuthAuditEvent ownership/ACL, Next.js production build, temporary audit-trigger cleanup, and final catalog checks (0 user-defined triggers; 0 physical foreign keys).
- This closes one applicable audit-append failure branch for PATCH `/api/account/password`, not full method acceptance. Four failure branches are now CI-verified: profile update, avatar upload, avatar deletion, and password change. Canonical counters remain 39/39 methods with default HTTP-suite execution evidence, 0/39 without a suite, and 0/39 fully accepted.
- No production route/service/schema/migration/runtime behavior changed. No local PostgreSQL database or local tests are claimed. GOV-API-001 remains the sole ACTIVE work item; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED.
- Work-package sizing correction for the remaining GOV-API-001 scope: do not select the next individual route or isolated failure branch by default. First complete a consolidated source-and-test evidence inventory of the remaining applicable HTTP failure/catch/rollback/fail-closed branches, group branches that share a coherent service boundary and test harness into the largest independently reviewable acceptance package, and update the existing blueprint/crosswalk/ledger together. One complete package must still produce exactly one implementation/documentation commit, followed by its exact PR Shared CI. Keep a single ACTIVE item and do not open the next package until this closeout documentation commit passes CI.


## 2026-12-29 — 用户批准全局工作包完整性规范，GOV-GOVERNANCE-004 G0–G2 文档基线

- 用户明确批准将“工作包本身要足够完整，不能把一个本应整体交付的事项拆成一串微型工作包”纳入全局治理规范，适用于所有项目、阶段、G0–G4、模块和执行者；该规则已同步长期全局记忆。
- 当前总体阶段仍为阶段 1。密码修改 HTTP 审计失败回滚提交 2b601db6eb89ce4784898a7b553cd5cbc1f7e9e6 的 PR Shared CI Run 52454430434 / Job 162268063178 success；其文档收尾提交 5e3ba7c6925a60c2ad1871fe53a200867b6aa257 的 PR Shared CI Run 52461492447 / Job 162291223068 success。PR #72 保持 Open / Draft / Unmerged。
- G0：冻结完整工作包定义、最大可独立验收边界、禁止按单接口/单表/单文件/单章节/单测试/单失败分支微型拆包、客观拆分例外及拆分记录要求。
- G1：强化条款写入 ADR-034、development-and-delivery-governance、ten-stage-g0-g4-governance、platform-architecture-governance-constitution、全局索引、AGENTS、决策登记册、文档登记册、中央矩阵和治理闭环。
- G2：复用 GOV-GOVERNANCE-004；唯一活动工作项增加“完整工作包范围”“聚合依据”“必要拆分说明”三个必填字段，计划由既有单一活动工作项策略模块和 Shared CI 检查。
- 当前唯一 ACTIVE：GOV-GOVERNANCE-004（本次强化 G0–G2 已完成，G3 自动门禁待实施/验收）。GOV-API-001 正式 BLOCKED，原因是必须先完成用户批准的全局治理修订 G3；其 39/39 HTTP suite 证据、四个 CI 验证分支及 0/39 完整接受计数保持不变。没有并行 ACTIVE 工作项。
- G3 下一步：在现有策略模块/测试中强制三个字段非空且唯一，新增负向测试，维持 100% line/branch/function 覆盖率，并纳入现有 PR Shared CI。此为文档先行依赖后的治理门禁实现，不是将同一工作包按微任务拆分。

### 十阶段 × G0–G4 状态

| 阶段 | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO 架构 | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 身份 / 授权 / 审计 / 多租户 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL 无物理外键 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 逻辑引用 / 应用层完整性 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM 权威切换 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO 分离 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar 应用 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP 多租户授权 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 9 管理后台治理 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 集成 / 安全验收 / 部署 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |


## 2026-12-29 — GOV-GOVERNANCE-004 完整工作包门禁 G3 实现提交（等待精确 SHA CI）

- 前置文档基线提交 `4869a1fc6899137cbd997720e328fe19cbe41a39` 的 PR Shared CI Run `52463890279` / Job `162299078015`：completed / success；同一 SHA 的另一条 CI Run `52463883105`：success。PR #72 保持 Open / Draft / Unmerged。
- 完成现有单一活动工作项策略模块扩展：强制六项字段唯一且非空，新增三个完整工作包字段校验；测试对三个新字段分别覆盖缺失、重复和空值路径。
- 复用既有 `pnpm governance:test-single-active-work-item`，其 100% line/branch/function coverage 门槛和现有 Shared CI job 不变；没有创建新 workflow、GOV ID 或状态系统。
- 当前 GOV-GOVERNANCE-004 强化条款 G0/G1/G2 已完成；G3 实现已提交，精确 SHA 的 PR Shared CI 待验收。不得在 CI 成功前关闭本项或恢复 GOV-API-001。
- 文档登记册 `DOCUMENT-STATUS-REGISTRY.json` 已包含 ADR-034 的 AUTHORITATIVE 条目，且 registry policy 已载明完整工作包规则；本次无需新增登记条目。
- 当前唯一 ACTIVE 仍为 GOV-GOVERNANCE-004；GOV-API-001 继续 BLOCKED。Stage 1 G4 保持 IN_PROGRESS；Stages 2–10 保持 NOT_STARTED。


## 2026-12-29 — GOV-GOVERNANCE-004 G3 CI closeout and GOV-API-001 reactivation

- GOV-GOVERNANCE-004 complete-work-package amendment G0–G3 is COMPLETE. Exact G3 commit `e5953c9452b1a7c94724529236c1c870010140d9`, PR Shared CI Run `52464907293` / Job `162302434937`: completed / success, no failed steps. The six required active-work-item fields and the new missing/duplicate/empty negative tests passed the existing policy 100% line/branch/function coverage gate.
- GOV-API-001 is reactivated as the sole ACTIVE work item. A consolidated source inventory reviewed all 31 Route Handler files: Account management 6 files / 8 methods / 8 catch-finally sites; Calendar admin 6 / 10 / 12; Auth/OPAQUE 16 / 16 / 27; Calendar user 3 / 5 / 5; total 31 files / 39 methods / 52 catch-finally syntax sites. These syntax sites are not automatically 52 applicable failure branches.
- Canonical HTTP counters remain 39/39 methods with default PR Shared CI suite execution evidence, 0/39 without suite, 0/39 fully accepted. Four audit-failure branches are CI-verified: PROFILE_UPDATED, AVATAR_UPLOADED, AVATAR_DELETED, PASSWORD_CHANGED.
- Current complete Account Management package: add HTTP failure/fail-closed assertions for AVATAR_ACCESSED (avatar GET), DEVICES_LISTED (devices GET), and DEVICE_REVOKED (device DELETE) to the existing `tests/account-management-http.integration.test.ts` harness. The package includes source/service evidence, failure transport, response and database/session rollback assertions, success controls, blueprint/matrix/ledger updates, and exactly one commit.
- Auth/OPAQUE, Calendar admin, and Calendar user remain queued inside GOV-API-001, serially ordered by the existing G4 plan; no parallel ACTIVE item. Do not start the next service group before the current package's exact PR Shared CI succeeds.
- PR #72 remains Open / Draft / Unmerged. No local DB or local tests are claimed.

### 十阶段 × G0–G4 状态

| 阶段 | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO 架构 | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 身份 / 授权 / 审计 / 多租户 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL 无物理外键 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 逻辑引用 / 应用层完整性 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM 权威切换 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO 分离 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar 应用 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP 多租户授权 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 9 管理后台治理 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 集成 / 安全验收 / 部署 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |


## 2026-12-29 — GOV-API-001 Account Management consolidated HTTP failure package submitted for CI

- Added three actual-handler failure cases to tests/account-management-http.integration.test.ts: AVATAR_ACCESSED (GET avatar), DEVICES_LISTED (GET devices), and DEVICE_REVOKED (DELETE device).
- Source evidence is recorded in G4 blueprint §108. Avatar and device-list routes have no local catch; failed transactional audit append must return HTTP 500 without disclosing resource bytes/DTO. Device revocation updates device and dependent state before the final audit append; the route maps failure to HTTP 503 and destroys the actor session only after commit.
- Tests reuse the isolated Next.js process and existing multi-spec PostgreSQL startup-GUC injection. Assertions cover response status/body or non-disclosure, no success audit rows, avatar payload non-disclosure, device state rollback, target-session rollback, actor-session preservation and no replacement cookie. Existing successful flows remain controls.
- Test/governance-only package; no production route/service/schema/migration behavior is intended. G4 asset ownership Manifest unchanged because no path/owner/runtime disposition changed.
- GOV-API-001 remains sole ACTIVE. Counters remain 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted. Four prior branches remain CI-verified; these three remain PENDING until exact PR Shared CI proves injection and assertions. Other service groups remain serially queued. No local DB/tests claimed; PR #72 remains Open / Draft / Unmerged.

### 十阶段 × G0–G4 状态

| 阶段 | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO 架构 | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 身份 / 授权 / 审计 / 多租户 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL 无物理外键 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 逻辑引用 / 应用层完整性 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM 权威切换 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO 分离 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar 应用 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP 多租户授权 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 9 管理后台治理 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 集成 / 安全验收 / 部署 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |

## 2026-12-29 — GOV-API-001 Account Management package exact CI closeout

- Exact implementation commit `fffce4dd50a383e05db38ec7121db730365f70ec`; PR Shared CI Run `52469853971` / Job `162318603382`: completed / success. Push CI Run `52469846734`: success. PR #72 remains Open / Draft / Unmerged; branch and PR head match.
- The actual Account Management HTTP test passed. PostgreSQL logs explicitly contain `injected HTTP avatar access audit failure`, `injected HTTP device list audit failure`, and `injected HTTP device revoke audit failure` from the isolated Next.js process.
- Assertions passed: avatar GET HTTP 500/no PNG disclosure/no AVATAR_ACCESSED row; device-list GET HTTP 500/no fixture DTO disclosure/no DEVICES_LISTED row; device DELETE HTTP 503/stable body/no replacement cookie/device ACTIVE/target and actor sessions unrevoked/no DEVICE_REVOKED row. Existing success controls passed.
- Shared CI passed 279 governance/unit tests, 153 core PostgreSQL integration tests, isolated OPAQUE HTTP suite 1/1, Typecheck, governance/database checks, Drizzle lifecycle/baseline/idempotency, AuthAuditEvent ownership/ACL, Next.js production build, temporary trigger cleanup and final catalog checks (zero user-defined triggers; zero physical foreign keys).
- Seven HTTP audit-failure branches are now CI-verified: PROFILE_UPDATED, AVATAR_UPLOADED, AVATAR_DELETED, PASSWORD_CHANGED, AVATAR_ACCESSED, DEVICES_LISTED and DEVICE_REVOKED. Canonical counters remain 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted; branch-level evidence is not full method acceptance.
- The Account Management package is CLOSED. GOV-API-001 remains the sole ACTIVE work item; the next complete sub-package is Auth/OPAQUE, using the existing isolated `tests/opaque-login-http.integration.test.ts` harness. Its 16 routes / 16 methods / 27 catch-finally syntax sites have been source-reviewed and classified in G4 blueprint §109; syntax sites are not assumed to be independent rollback branches.
- Auth/OPAQUE package scope: actual HTTP failure/fail-closed acceptance for applicable transactional audit events and state transitions; reuse the existing multi-spec PostgreSQL startup-GUC transport, SMTP sink, OPAQUE ceremony fixtures, key-file lifecycle and isolated Next.js server. Local parsing, secret-zeroization finally blocks, expected unique-race normalization and best-effort SMTP/breaker catches are excluded from transactional rollback classification unless further evidence shows a correctness gap.
- Calendar admin and Calendar user remain queued serially after Auth/OPAQUE. No local database or local tests are claimed. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged.

### 十阶段 × G0–G4 状态

| 阶段 | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO 架构 | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 身份 / 授权 / 审计 / 多租户 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL 无物理外键 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 逻辑引用 / 应用层完整性 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM 权威切换 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO 分离 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar 应用 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP 多租户授权 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 9 管理后台治理 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 集成 / 安全验收 / 部署 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |

## 2026-12-29 — GOV-API-001 Auth / OPAQUE consolidated HTTP failure package prepared for exact PR Shared CI

- Extended the existing isolated OPAQUE HTTP integration suite with 16 event-targeted PostgreSQL audit-failure specifications spanning account registration, login/session creation, logout, device enrollment, OPAQUE login/registration, OPAQUE account recovery and password reset.
- Added real HTTP failure assertions for account creation rollback, password reset rollback, OPAQUE challenge/session behavior, registration challenge/credential rollback, device challenge/device/session-binding rollback, logout session preservation, recovery email-token/code/challenge/credential/session rollback, and the deliberately non-atomic enumeration-safe password-reset/recovery request side effects.
- The existing test-only PostgreSQL trigger now supports an exact email selector for the single USER_REGISTERED case because the route generates its own UUID; it resolves the email against the User row inserted in the same transaction. All other event injections remain scoped to dedicated fixture UUIDs and exact event types. Production code is unchanged.
- Reused the existing SMTP sink, OPAQUE client/server ceremonies, key-file lifecycle, cookie-backed sessions, isolated Next.js process and sequential CI runner. No new runner, database, workflow or Docker Compose usage.
- The 16 cases are IMPLEMENTED_PENDING_PR_SHARED_CI, not CI_VERIFIED. No local database/tests are claimed and no counters are increased. The seven previously CI-verified Account Management branches remain the verified total until exact CI logs prove these injections and assertions.
- The package is one Auth/OPAQUE service-boundary work package. Calendar admin and Calendar user remain queued; GOV-API-001 remains the sole ACTIVE item. PR #72 remains Open / Draft / Unmerged. G4 asset ownership Manifest remains unchanged.

### 十阶段 × G0–G4 状态

| 阶段 | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO 架构 | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 身份 / 授权 / 审计 / 多租户 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL 无物理外键 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 逻辑引用 / 应用层完整性 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM 权威切换 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO 分离 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar 应用 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP 多租户授权 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 9 管理后台治理 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 集成 / 安全验收 / 部署 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |


### CI correction — nullable test fixture email narrowing (2026-12-29)

- First PR Shared CI Run `52474136165` stopped at Typecheck before PostgreSQL/HTTP tests. Four TS2345 diagnostics came from passing nullable `user.email` values returned by the existing `createUserWithCredential` helper into SMTP-message `String.includes` predicates.
- Corrected the test by binding the two fixture email values to local constants and asserting non-null before using them in asynchronous predicates. No production code, database behavior or test semantics changed.
- The failed run is not acceptance evidence. The corrected commit's exact PR Shared CI remains pending; keep all 16 Auth/OPAQUE event cases IMPLEMENTED_PENDING_PR_SHARED_CI and keep the verified branch counter at seven until the injected PostgreSQL errors and actual HTTP assertions pass.


- Follow-up Typecheck Run `52474501026` exposed two remaining `String.includes` predicates in the corresponding `.find` callbacks that still referenced nullable model properties directly. Updated those predicates to use the already asserted local email constants. This is the same test-only nullability correction; no production behavior or acceptance count changes. The next exact PR Shared CI is pending.


## 2026-12-29 — GOV-API-001 Auth / OPAQUE consolidated HTTP failure package exact CI closeout

- Final implementation HEAD: `c3cc71afc55f9bbc05b92ded1e40478c1b6c3975`. PR Shared CI Run `52474832015`, Job `162334938949`: completed / success. PR #72 remains Open / Draft / Unmerged; branch and PR head match.
- The default isolated `tests/opaque-login-http.integration.test.ts` passed 1/1 with zero failures and zero skips. PostgreSQL logs explicitly show all 16 targeted audit-failure injections from the isolated Next.js process: USER_REGISTERED, LOGIN_SUCCESS, LOGOUT, DEVICE_ENROLLMENT_CHALLENGE_ISSUED, DEVICE_ENROLLED, OPAQUE_LOGIN_CHALLENGE_ISSUED, OPAQUE_REGISTRATION_STARTED, OPAQUE_REGISTRATION_COMPLETED, OPAQUE_ACCOUNT_RECOVERY_STARTED, OPAQUE_ACCOUNT_RECOVERY_EMAIL_VERIFIED, OPAQUE_RECOVERY_CODE_CONSUMED, OPAQUE_RECOVERY_REGISTRATION_STARTED, OPAQUE_ACCOUNT_RECOVERY_COMPLETED, PASSWORD_RESET_REQUESTED, PASSWORD_RESET_COMPLETED and PASSWORD_CHANGED.
- The HTTP/database assertions passed for account and password-reset rollback, OPAQUE challenge/session behavior, registration challenge/credential rollback, device challenge/device/session-binding rollback, logout session preservation, recovery token/code/challenge/credential/session rollback, and enumeration-safe request flows with SMTP/token side effects explicitly distinguished.
- Shared CI passed Typecheck, 279 governance/unit tests, 153 core PostgreSQL integration tests, isolated OPAQUE HTTP 1/1, all governance/database/Drizzle lifecycle/baseline/idempotency gates, AuthAuditEvent owner/ACL checks, Next.js production build and cleanup. Temporary test triggers were removed; final PostgreSQL catalog reported zero user-defined triggers and zero physical foreign keys.
- The 16 event specs overlap one earlier verified branch (PASSWORD_CHANGED), therefore this package adds 15 new verified branches. Total verified HTTP audit-failure branches: **22** (7 Account Management + 15 Auth/OPAQUE). This remains branch-level evidence, not full method acceptance. Canonical counters remain 31 route files / 39 unique methods; 39/39 suite-executed; 0/39 without suite; 0/39 fully accepted.
- The Auth/OPAQUE package is CLOSED. GOV-API-001 remains the sole ACTIVE work item; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. The next serial sub-package is Calendar admin; Calendar user remains queued after it. No local database/tests are claimed. PR #72 remains Open / Draft / Unmerged.

### 十阶段 × G0–G4 状态

| 阶段 | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO 架构 | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 身份 / 授权 / 审计 / 多租户 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL 无物理外键 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 逻辑引用 / 应用层完整性 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM 权威切换 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO 分离 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar 应用 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP 多租户授权 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 9 管理后台治理 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 集成 / 安全验收 / 部署 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |


## 2026-12-29 — GOV-API-001 Calendar admin package implementation pending exact PR Shared CI

- Source inventory: 6 Route Handler files / 10 unique HTTP methods / 12 catch sites / 0 finally blocks. Two YAML parse catches are local 422 input-validation branches, not transactional failure branches.
- Extended the existing `tests/calendar-admin-http.integration.test.ts` suite with 15 exact event-targeted PostgreSQL audit-failure specs, using a dedicated ADMIN fixture and the existing temporary trigger/isolated Next.js server. The test covers festival list/create/update/activate/deactivate/delete; annual schedule import/activate/deactivate/delete; statutory rule import/activate/deactivate/delete; and rejected-target audit failure.
- Assertions cover actual HTTP status/body, no list DTO disclosure, no audit row, and persisted rollback of festival data, annual active-version replacement, statutory effective-range overlap/active-version changes, and deleted records. Existing successful admin lifecycle and authorization controls remain.
- Local parser catches remain separately classified. No production behavior or schema changed. The China-festival content PATCH currently maps generic failures to its existing 404 contract; tests record that behavior instead of changing it without a separate decision.
- Status: IMPLEMENTED_PENDING_PR_SHARED_CI. Do not increment the 22 CI-verified audit-failure branch count until exact PR Shared CI logs prove all 15 injected events and assertions. Canonical counters remain 31 route files / 39 methods; 39/39 suite-executed; 0/39 without suite; 0/39 fully accepted.
- GOV-API-001 remains the sole ACTIVE item; Calendar admin is the current sub-package; Calendar user remains queued. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local database/tests are claimed.

### 十阶段 × G0–G4 状态

| 阶段 | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO 架构 | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 身份 / 授权 / 审计 / 多租户 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL 无物理外键 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 逻辑引用 / 应用层完整性 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM 权威切换 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO 分离 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar 应用 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP 多租户授权 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 9 管理后台治理 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 集成 / 安全验收 / 部署 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |


## 2026-12-29 — GOV-API-001 Calendar admin exact PR Shared CI closeout

- Implementation HEAD `9f30b7bba3ddb45c92ff52610a36d2b08b0528de`; PR Shared CI Run `52477754264`, Job `162344547306`: completed / success. PR #72 remains Open / Draft / Unmerged; branch and PR head match.
- All 15 targeted audit-failure events were confirmed in PostgreSQL logs: ADMIN_CHINA_FESTIVALS_LISTED; CHINA_FESTIVAL_CREATED/UPDATED/ACTIVATED/DEACTIVATED/DELETED; ANNUAL_SCHEDULE_IMPORTED/ACTIVATED/DEACTIVATED/DELETED; STATUTORY_RULE_SET_IMPORTED/ACTIVATED/DEACTIVATED/DELETED; CALENDAR_OPERATION_REJECTED (two rejected-target HTTP calls).
- `Calendar admin Route Handlers expose HTTP, authorization, persistence and audit outcomes` passed. The suite verifies real HTTP status/body and rollback of festival CRUD/toggles, annual schedule import/activation/deactivation/deletion, statutory rule import/overlapping activation/deactivation/deletion, no list DTO disclosure, no successful audit row, and rejected-target audit failure. Successful activation controls for all three resource families also pass.
- Shared CI passed Typecheck, 279 governance/unit tests, 153 core PostgreSQL integration tests, Calendar admin HTTP 1/1, OPAQUE HTTP 1/1, governance/database/Drizzle lifecycle gates and Next.js production build. Temporary test-only audit triggers were removed; final catalog checks reported zero user-defined triggers and zero physical foreign keys.
- Calendar admin adds 15 new CI-verified branches. Total verified audit-failure branches: **37** (7 Account Management + 15 Auth/OPAQUE + 15 Calendar admin). Canonical inventory remains 31 route files / 39 unique methods; 39/39 suite-executed; 0/39 without suite; 0/39 fully accepted.
- Calendar admin package CLOSED. GOV-API-001 remains the sole ACTIVE item; Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. The next serial sub-package is Calendar user. No local database/tests are claimed. PR #72 remains Open / Draft / Unmerged.

### 十阶段 × G0–G4 状态

| 阶段 | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO 架构 | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 身份 / 授权 / 审计 / 多租户 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL 无物理外键 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 逻辑引用 / 应用层完整性 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM 权威切换 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO 分离 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar 应用 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP 多租户授权 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 9 管理后台治理 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 集成 / 安全验收 / 部署 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |


## 2026-12-29 — GOV-API-001 Calendar user consolidated HTTP failure package implementation pending exact PR Shared CI

- Source scope: three Route Handler files / five unique methods: GET+POST `/api/festivals`, PATCH+DELETE `/api/festivals/[id]`, PATCH `/api/settings`. Five applicable transactional success events: CUSTOM_FESTIVALS_LISTED, CUSTOM_FESTIVAL_CREATED, CUSTOM_FESTIVAL_UPDATED, CUSTOM_FESTIVAL_DELETED and CALENDAR_SETTINGS_SAVED. CALENDAR_SETTINGS_ACCESSED is a separate service read not exposed by these five HTTP methods.
- Extended only the existing `tests/calendar-user-http.integration.test.ts` isolated Next.js suite. Reused the existing PostgreSQL startup-GUC audit-failure trigger, dedicated USER fixture and cookie-backed session. No new runner, workflow, database, production route/service/schema change or Docker Compose use.
- Added five exact event-targeted failures and actual HTTP assertions: list fails closed; create rolls back its row; update preserves original fields; delete preserves the row; settings save creates no partial row. Existing successful USER/ADMIN, ownership, DTO and validation controls remain.
- Status: IMPLEMENTED_PENDING_PR_SHARED_CI. Do not increment verified branches until exact CI logs prove all five injections and assertions. Existing verified total remains 37; canonical inventory 31 route files / 39 methods, 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted. GOV-API-001 remains sole ACTIVE; Calendar user is current sub-package. PR #72 remains Open / Draft / Unmerged. No local database/tests are claimed.


## 2026-12-29 — GOV-API-001 Calendar user HTTP fixture correction after Shared CI failure

- Exact PR Shared CI Run `52502740162`, Job `162428518050`, completed / failure at commit `423b76103a7403c7651a0b9f67457fbfa80d9824`.
- Typecheck and all preceding governance/database/Drizzle gates passed. Core PostgreSQL integration reported 152 passed / 1 failed. The sole failure occurred during Calendar user HTTP test fixture setup, before the isolated Next.js HTTP assertions: `failureFestivalName` used the 15-character prefix `Audit rollback festival ` plus a 36-character UUID, exceeding the existing `CustomFestival.name VARCHAR(50)` limit.
- Corrected the test-only fixture name to the bounded `Rollback ` prefix plus UUID (45 characters). No production behavior, schema, migration, workflow, or acceptance scope changed.
- This failed run is not acceptance evidence: the five Calendar user audit-failure HTTP cases were not reached. Keep the package `IMPLEMENTED_PENDING_PR_SHARED_CI`, verified audit-failure count at **37**, and do not close or start another work package until a new exact PR Shared CI passes and confirms all five injected failures and assertions.
- PR #72 remains Open / Draft / Unmerged. No local database or local tests are claimed.


## 2026-12-29 — GOV-API-001 Calendar user consolidated HTTP audit-failure package exact PR Shared CI closeout

- Exact implementation HEAD `891969fe45a5fecb920201ba5b159669bc956860`; PR Shared CI Run `52534300879`, Job `162535467270`: completed / success. Branch and PR head were verified at this commit. PR #72 remains Open / Draft / Unmerged.
- The isolated `tests/calendar-user-http.integration.test.ts` suite passed. CI log explicitly reports: `Calendar user Route Handlers expose HTTP, ownership, persistence and audit outcomes` passed. PostgreSQL logs from the isolated Next.js process contain all five exact injected failures: CUSTOM_FESTIVALS_LISTED, CUSTOM_FESTIVAL_CREATED, CUSTOM_FESTIVAL_UPDATED, CUSTOM_FESTIVAL_DELETED and CALENDAR_SETTINGS_SAVED.
- HTTP/database assertions in the suite cover list fail-closed behavior, create rollback/no inserted festival, update rollback/preserved original fields, delete rollback/preserved row, settings-save rollback/no partial row, and absence of the corresponding successful audit events. Existing USER/ADMIN success, authentication, scope, ownership, DTO and validation controls remain in the passing suite.
- The fixture-only correction from the preceding failed run shortened the generated name to 45 characters, within `CustomFestival.name VARCHAR(50)`. No production route/service/schema/migration/workflow changes were made for the correction.
- Exact Shared CI passed Typecheck, 279 governance/unit tests, 153 core PostgreSQL integration tests, the Calendar user HTTP suite, Drizzle lifecycle/baseline/idempotency and database policy gates, and Next.js production build. Temporary test-only audit triggers were removed; final PostgreSQL catalog checks passed with zero user-defined triggers and zero physical foreign keys.
- Calendar user adds five new CI-verified audit-failure branches. GOV-API-001 total is now **42** (7 Account Management + 15 Auth/OPAQUE + 15 Calendar admin + 5 Calendar user). Canonical inventory remains 31 route files / 39 unique methods; 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted. Branch-level failure evidence is not full HTTP-method acceptance.
- Calendar user package CLOSED. GOV-API-001 remains the sole ACTIVE item in Stage 1 G4; do not activate another work item until the next complete serial work-package boundary is selected from the existing source inventory/backlog and documented. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED.
- No local PostgreSQL database or local test execution is claimed. PR #72 remains Open / Draft / Unmerged.

### 十阶段 × G0–G4 状态

| 阶段 | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|
| 1 Monorepo / SSO 架构 | COMPLETE | COMPLETE | COMPLETE | COMPLETE | IN_PROGRESS |
| 2 身份 / 授权 / 审计 / 多租户 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 3 PostgreSQL 无物理外键 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 4 逻辑引用 / 应用层完整性 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 5 Drizzle + drizzle-zod / ORM 权威切换 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 6 SSO 分离 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 7 Calendar 应用 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 8 PDP / PEP 多租户授权 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 9 管理后台治理 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |
| 10 集成 / 安全验收 / 部署 | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED | NOT_STARTED |


## 2026-12-29 — GOV-API-001 39-method HTTP evidence crosswalk reconciliation package

- 选定依据：四个独立服务/HTTP harness 子包均已关闭，精确 Shared CI 已验证 42 个 audit-failure branches；但 G4 Manifest 的 `routeHandlerAudit.behaviorCrosswalk`、`httpAcceptanceEvidence` 和 `httpFailureInjection` 仍停留在早期提交，存在“无专用测试/仅 opt-in/仅首个 failure slice”的陈旧状态，不能作为后续工作包选择依据。
- Source continuity：比较 `d89ec90b224b87e2404db96159c7e0911c4acd9d` 与前置 HEAD `0e75ef7e6a39aa0ca282f11bf534aaf63b809955` 的 Git tree，31/31 个 `app/api/**/route.ts` blob SHA 完全一致；原 Route Handler 直接入口盘点有效，本包只更新测试证据与行为 crosswalk。
- Exact evidence：PR Shared CI Run `52535333312` / Job `162539054893` at `0e75ef7e6a39aa0ca282f11bf534aaf63b809955` success。日志明确显示 Account Management、Auth/OPAQUE、Calendar admin、Calendar user 四个隔离 HTTP 顶层测试均通过；Core PostgreSQL integration 153/153、governance/unit 279/279、Typecheck、Drizzle lifecycle/baseline/idempotency、database policy 和 Next.js production build 均通过。
- Reconciled suite mapping：Account Management 6 unique methods；Auth/OPAQUE 18 unique methods（16 Auth/OPAQUE + account password/recovery-code methods）；Calendar admin 10；Calendar user 5；合计 39。每条 Manifest route behavior entry 绑定当前 suite、commit、run、job 和 pass evidence。
- 42 unique CI-verified HTTP audit-failure branches：Account 7；Auth/OPAQUE 新增 15（PASSWORD_CHANGED 重复计数一次）；Calendar admin 15；Calendar user 5。具体事件列表已写入 Manifest `httpFailureInjection.verifiedBranches` 与蓝图 §113。
- Canonical counters remain 31 route files / 39 methods; 39/39 suite-executed; 0/39 without suite; **0/39 fully accepted**. 本包只纠正证据权威，不将 suite execution 或 branch-level failure proof升级为 method-level acceptance。
- 本包仅更新 Manifest、蓝图、中央追踪矩阵和本执行台账；没有生产源码、测试行为、schema、migration、runtime 或 workflow 变化。PR #72 保持 Open / Draft / Unmerged；未运行或声称本地 DB/测试。
- Package status: DOCUMENTATION_COMPLETE_PENDING_EXACT_PR_SHARED_CI. CI 通过后继续在 GOV-API-001 内基于 39-method crosswalk 盘点 residual acceptance gaps；13 项 REVIEW_REQUIRED asset/logger-owner disposition 仍不得提前激活。


## 2026-12-29 — GOV-API-001 evidence-crosswalk CI validator correction

- The first documentation reconciliation commit `51664e71b9b32354ac36627c9ef12119ded66a11` was evaluated by PR Shared CI Run `52538251630`, Job `162549014213`, which failed only at `Validate global requirement traceability matrix`.
- Validator diagnostics: GOV-API-001 evidence cell did not recognize the commit SHA / workflow Run because the values were Markdown-backticked; the ACTIVE work-item block used descriptive labels rather than the exact required field labels for package scope, aggregation basis, and split rationale.
- Corrected the evidence cell to plain SHA and Run/Job tokens and restored the exact governance field labels. No source code, test behavior, manifest evidence, requirement status, or package scope changed.
- The failed run is not acceptance evidence. The corrected documentation commit must pass its exact PR Shared CI before this evidence-reconciliation package is closed or another package is selected.


## 2026-12-29 — GOV-API-001 OPAQUE recovery-code lifecycle HTTP failure package submitted for CI

- Exact parent HEAD `9fbfe72bafda39497165fa253b75fd0823fa1014` passed PR Shared CI Run 52538620422 / Job 162550284361. PR #72 remains Open / Draft / Unmerged.
- Source evidence: `POST /api/account/opaque-recovery-codes` delegates to `replaceOpaqueRecoveryCodeSet`. INITIAL and ROTATE share one transaction with fresh OPAQUE proof consumption, recovery-code row changes, and the final `OPAQUE_RECOVERY_CODES_CREATED` / `OPAQUE_RECOVERY_CODES_ROTATED` success audit append.
- Existing actual HTTP controls already cover successful INITIAL issuance, ten unique codes, digest-only persistence, one-time proof replay rejection, ROTATE and old-code revocation. Existing PostgreSQL service tests cover transaction atomicity, concurrency and consumption. The HTTP suite lacked exact failure injection for the two issuance/rotation audit events.
- One complete lifecycle package adds two event-targeted failure specs to the existing isolated `tests/opaque-login-http.integration.test.ts` harness. INITIAL must return 503/no-store/no-cookie with zero persisted code rows, no success audit, and `opaqueLoginState.consumedAt` rolled back to null. ROTATE must preserve all ten original unconsumed/unrevoked hashes, create no replacements, persist no success audit, and roll back proof consumption.
- Both modes are one package because they share one route, persistence function, table, transaction and test harness; no split by event/mode. The distinct email/factor/recovery-registration workflows remain outside this package due to their separate token/challenge and SMTP side-effect boundaries.
- Added two pending HTTP branches: `OPAQUE_RECOVERY_CODES_CREATED` and `OPAQUE_RECOVERY_CODES_ROTATED`. Verified branch count remains 42 until exact PR Shared CI proves both actual HTTP injections and all assertions. Canonical method counters remain 39/39 suite-executed, 0/39 without suite, 0/39 fully accepted.
- No production route/service/schema/migration/runtime change, new runner, database, workflow, workspace, local DB/test run, or deployment. Only the existing OPAQUE HTTP suite and G4 Manifest/blueprint/traceability/ledger were changed.
- Package status: IMPLEMENTED_PENDING_EXACT_PR_SHARED_CI. The next work item cannot start until this exact commit's PR Shared CI passes; failures must be diagnosed and fixed within GOV-API-001.


### GOV-API-001 OPAQUE recovery-code package — CI fixture correction

- PR Shared CI Run `52541785786` / Job `162561207060` failed in `tests/opaque-login-http.integration.test.ts` setup before the isolated Next.js server launched. The failure was `OPAQUE recovery code has an invalid format` at the ROTATE fixture seed.
- Root cause: the test generated arbitrary hex strings and passed them to the production recovery-code hash normalizer, which correctly enforces canonical 26-character Crockford Base32 format.
- Test-only correction: import and use the existing `generateOpaqueRecoveryCode()` helper to generate valid fixture codes before hashing. No production code or package scope changes.
- The failed run does not verify the two new HTTP branches; verified count remains 42, with `OPAQUE_RECOVERY_CODES_CREATED` and `OPAQUE_RECOVERY_CODES_ROTATED` pending the next exact PR Shared CI.


## 2026-12-29 — GOV-API-001 OPAQUE recovery-code lifecycle HTTP audit-failure package exact CI closeout

- Exact implementation/fix HEAD `adcee4373d845ae494f52f23e326245f6198b0b0`; PR Shared CI Run `52542623584` / Job `162564063103`: completed / success, 46/46 steps completed and zero failed.
- The default isolated `tests/opaque-login-http.integration.test.ts` passed 1/1. PostgreSQL logs from the isolated Next.js process explicitly contain both `injected HTTP OPAQUE recovery-code creation audit failure` and `injected HTTP OPAQUE recovery-code rotation audit failure`.
- INITIAL failure returned HTTP 503 with the stable body, no Set-Cookie, Cache-Control no-store; no recovery-code rows or SUCCESS audit row persisted; the fresh OPAQUE login-state claim rolled back with `consumedAt = null`.
- ROTATE failure returned the same stable HTTP contract; all ten original code hashes remained present, unconsumed and unrevoked; no replacement rows or SUCCESS audit row persisted; fresh OPAQUE login-state claim rolled back with `consumedAt = null`.
- Shared CI passed Typecheck, 279 governance/unit tests, 153 core PostgreSQL integration tests, Account Management / Auth-OPAQUE / Calendar admin / Calendar user HTTP suites, Drizzle lifecycle/baseline/idempotency, AuthAuditEvent ACL and cleanup, and Next.js production build. Temporary audit triggers were removed; final catalog checks reported zero user-defined triggers and zero physical foreign-key constraints.
- Two new branches are now CI_VERIFIED. GOV-API-001 total: **44** (Account Management 7 + Auth/OPAQUE 17 + Calendar admin 15 + Calendar user 5). Canonical counters remain 31 route files / 39 unique methods, 39/39 suite-executed, 0/39 without suite, **0/39 fully accepted**.
- The earlier failed Run `52541785786` was caused by invalid hex recovery-code fixture values before the HTTP server launched; corrected with the production `generateOpaqueRecoveryCode()` helper. The failed run is historical and not acceptance evidence.
- OPAQUE recovery-code lifecycle package CLOSED. PR #72 remains Open / Draft / Unmerged; no local PostgreSQL database or local tests are claimed.

## GOV-API-001 — next ACTIVE sub-package: Auth / OPAQUE 18-method full HTTP contract acceptance

- Selection: 18 unique methods (16 Auth/OPAQUE methods plus `PATCH /api/account/password` and `POST /api/account/opaque-recovery-codes`) share the existing default isolated `tests/opaque-login-http.integration.test.ts` suite and one Auth/OPAQUE state-machine boundary.
- Scope: method-by-method source-to-test matrix for complete status/body, headers/cookies/cache, authentication/authorization ordering, rate limits/Retry-After, request content-type/size/Zod parsing, persisted user/credential/device/session/challenge/recovery-token before/after, audit/rollback, replay/concurrency and deferred SMTP semantics; classify all 27 catch/finally sites with source evidence.
- Reuse existing OPAQUE ceremonies, SMTP sink, key-file lifecycle, PostgreSQL audit-failure transport and sequential runner. Add tests only for demonstrated gaps; do not create another runner/database/workflow or alter production behavior without a source-backed defect.
- Aggregation: one shared security state-machine/test/transaction boundary, maximum independently reviewable package. Account Management's remaining six methods, Calendar admin ten and Calendar user five remain serially queued under the same GOV-API-001 item; no parallel ACTIVE item.
- PR #72 remains Open / Draft / Unmerged. GOV-API-001 remains sole ACTIVE; Stage 1 G4 IN_PROGRESS; Stages 2–10 NOT_STARTED.


### GOV-API-001 Auth/OPAQUE 18-method package — Shared CI rate-limit fixture correction

- PR Shared CI Run `52546802769` / Job `162578534876` failed in the isolated Auth/OPAQUE HTTP test at the first IP bucket assertion (`register:ip` expected 429 but received 422). All earlier quality gates and PostgreSQL/service checks reached completion; the failure is in test-side rate-limit bucket seeding.
- Root cause: the Next.js child process is deliberately launched with `AUTH_TRUSTED_CLIENT_IP_HEADER=x-real-ip`, while the parent Node test process calculated the seed key using its own unconfigured environment. The request was correctly bucketed by the child using the trusted X-Real-IP value, but the test seeded a different fallback identifier.
- Correction: temporarily mirror the child process's exact trusted-header setting only while synchronously deriving the expected identifier through the production `getClientIp` helper, then restore the parent environment in `finally`. No production rate-limit code or policy changes.
- The 32-bucket HTTP assertions remain pending exact PR Shared CI: 17 IP buckets plus 15 secondary email/user/transaction/challenge buckets. The failed run is not acceptance evidence. Keep the current package ACTIVE and do not advance until a new exact PR Shared CI passes.
- Source review also counted 31 route-file catch/finally syntax sites across the 18-method boundary (not 27 as previously recorded); the final method matrix will classify each site and distinguish handler failures from local parsing, best-effort SMTP, and zeroization cleanup. This is an inventory correction, not 31 independent required failure tests.
- No local database or local tests are claimed. PR #72 remains Open / Draft / Unmerged.


### GOV-API-001 Auth/OPAQUE 18-method package — Retry-After assertion correction

- Follow-up PR Shared CI Run `52549319538` / Job `162587193719` passed the previous IP-key mismatch point: the `register:ip` request returned the expected HTTP 429 and stable rate-limit body.
- The run then failed in the test assertion because the regular expression was over-escaped in the TypeScript source (`/^[1-9]\\d*$/`), which searched for a literal backslash plus `d` rather than decimal digits. This was a test assertion defect; the production `Retry-After` header was present and the route correctly rate-limited.
- Corrected the expression to `/^[1-9]\d*$/`. No production rate-limit behavior or policy changed. The full 32-bucket suite remains pending exact PR Shared CI because the failing assertion stopped execution at the first IP bucket.
- Keep the 44 audit-failure branches CI_VERIFIED at their prior exact evidence; rate-limit assertions are a separate HTTP-contract dimension and are not included in that branch count.


## 2026-12-29 — GOV-API-001 Auth/OPAQUE 18-method complete HTTP contract package exact CI closeout

- Exact implementation HEAD `a072c19fc8c63233a37450bdf6b803544f97ead3`; PR Shared CI Run `52555518775` / Job `162608786771`: completed / success, 46/46 steps completed and zero failed.
- All four default isolated HTTP suites passed in this Shared CI: Account Management, Calendar admin, Calendar user and Auth/OPAQUE. Governance/unit tests 279/279; core PostgreSQL integration tests 153/153; Typecheck, Drizzle lifecycle/baseline/idempotency, database/physical-reference policy, AuthAuditEvent ACL and Next.js production build passed. Temporary test-only audit triggers were removed; final catalog checks reported zero user-defined triggers and zero physical foreign keys.
- Auth/OPAQUE package accepts 18 unique methods: 16 Auth/OPAQUE Route Handler methods plus PATCH /api/account/password and POST /api/account/opaque-recovery-codes. The OPAQUE suite executes 19 calls because PATCH /api/account/profile overlaps the Account Management suite and is counted only once in the canonical 39-method inventory.
- Exact HTTP controls cover all applicable status/body/headers/cookies/cache, authentication ordering, request validation, persistence before/after, audit append/rollback, replay/concurrency and deferred SMTP outcomes. Added 32 rate-limit bucket assertions (17 IP + 15 secondary), ten feature-disabled OPAQUE methods (404 before pre-seeded rate limits/auth/body handling), malformed JSON 400, configured body-size 413 cases, wrong-password/anonymous request-order checks, invalid fresh proof 409, and SMTP recipient-rejection behavior for legacy password reset and deferred OPAQUE recovery.
- The two SMTP rejection flows preserve enumeration-safe public responses and digest-only state. OPAQUE recovery retains PENDING_EMAIL recovery/token state after deferred mail rejection; no raw bearer token is returned.
- Direct source review classified all **31** catch/finally sites (28 catch + 3 finally): transactional fail-closed, expected concurrency/credential normalization, local parsing/corrupt-state guards, best-effort SMTP/email-breaker/failure-audit accounting, and secret-buffer zeroization. The three finally sites are cleanup-only; best-effort external-side-effect accounting does not imply database rollback.
- Auth/OPAQUE 18 methods are now FULLY_ACCEPTED. GOV-API-001 counters: **18/39 fully accepted**, 21 remain; 39/39 methods have default Shared CI suite execution evidence, 0/39 lack a suite. The 44 CI-verified audit-failure branches remain unchanged (Account 7 + Auth/OPAQUE 17 + Calendar admin 15 + Calendar user 5).
- Historical CI failures Run 52546802769 (parent/child trusted-IP fixture mismatch) and Run 52549319538 (over-escaped Retry-After regex) were test-only defects. Corrections were verified by Run 52550406483; final consolidated HTTP controls passed in Run 52555518775. No production rate-limit code or policy changed.
- Auth/OPAQUE package CLOSED. GOV-API-001 remains the sole ACTIVE Stage 1 G4 item. The next serial package is Calendar admin 10-method full HTTP contract acceptance; Account Management 6 and Calendar user 5 remain queued. The 13 REVIEW_REQUIRED asset/logger-owner items remain blocked until all 39 methods are fully accepted.
- PR #72 remains Open / Draft / Unmerged. No local PostgreSQL database or local tests are claimed.

### GOV-API-001 — next ACTIVE sub-package: Calendar admin 10-method full HTTP contract acceptance

- Selected as the largest remaining independent suite/service boundary: ten methods in the existing `tests/calendar-admin-http.integration.test.ts` suite.
- Scope includes GET/POST /api/admin/china-festivals; PATCH/DELETE /api/admin/china-festivals/[id]; POST /api/admin/annual-schedules/import; PATCH/DELETE /api/admin/annual-schedules/[id]; POST /api/admin/holiday-rules/import; PATCH/DELETE /api/admin/holiday-rules/[id].
- Reconcile complete HTTP status/body/DTO/headers/cache, authentication/admin authorization order, role/scope, rate limits/Retry-After, bounded YAML/JSON/Zod and semantic parsing, version activation/deactivation/overlap, persisted state, audit metadata/outcomes/rollback, idempotency and applicable replay/concurrency.
- Reuse the existing isolated Calendar admin HTTP suite, PostgreSQL startup-GUC audit-failure transport and fixtures. Preserve 15 CI-verified audit-failure branches but do not treat them as full method acceptance.
- One complete package across all ten methods; no split by route, resource family, parser, audit event or test case. Account Management 6 methods and Calendar user 5 methods remain serially queued.
- GOV-API-001 remains sole ACTIVE; Stage 1 G4 IN_PROGRESS; Stages 2–10 NOT_STARTED. PR #72 remains Open / Draft / Unmerged.


## 2026-12-30 — GOV-API-001 Calendar admin 10-method full HTTP contract implementation pending exact Shared CI

- Reconciled all ten methods across six Route Handler files, the Calendar domain services, YAML/Zod schemas, bounded JSON reader, global proxy and existing audit-failure injection harness.
- Added actual HTTP assertions for cross-site POST/PATCH/DELETE rejection across all nine mutation methods, security headers/no-store/no-cookie behavior, malformed JSON and byte limits across all six JSON-consuming methods, auth/role-before-body ordering, duplicate-version conflict and semantic YAML validation, annual same-year and statutory overlapping-window concurrent activation, and SUCCESS/FAILURE audit metadata including session/device/operationKey.
- Source-backed non-applicability: no Calendar admin method invokes the auth rate limiter; no 429/Retry-After contract applies. No SMTP/deferred side effect, session issuance or cookie mutation exists in this service boundary. Cache behavior is not given an invented route-specific contract.
- Existing 15 Calendar admin audit-failure branches remain CI_VERIFIED; this package adds no new audit-failure branch count. GOV-API-001 remains 18/39 fully accepted until the exact PR Shared CI for this implementation succeeds.
- Route/service source classification: 12 route catch blocks, two version-service concurrency-normalization catch blocks, three bounded-reader catch blocks/two cleanup finally blocks, and two proxy Origin/Referer parse catches. All are classified in blueprint §116.2; no production behavior change is currently intended.
- Calendar admin remains the sole ACTIVE sub-package under GOV-API-001. Account Management six methods and Calendar user five methods remain serially queued. PR #72 remains Open / Draft / Unmerged; no local database or local tests are claimed.


## CI correction — Calendar admin package documentation gate

- Initial implementation commit `dbdafe914339493f13af7078f7dc3d6cd55acc56` PR Shared CI Run `52562498766` failed at the first global traceability validation step because the active work-item field used a shortened label instead of the repository's exact required split-disposition heading. No Typecheck, DB tests, HTTP suites or build ran in that attempt because downstream gates were skipped.
- Correct the exact required field label; no product/runtime/test assertion change is made in this correction. Re-run the full PR Shared CI against the corrected HEAD before accepting the Calendar admin package.


## CI correction — Calendar admin HTTP test TypeScript Set typing

- After restoring the exact traceability heading, PR Shared CI Run `52562948589` reached Typecheck and failed only at `tests/calendar-admin-http.integration.test.ts:628`: TypeScript inferred the concurrent UUID Set as a template-literal UUID type while the Drizzle result exposes string. The test assertion now declares `Set<string>` explicitly; no runtime or product code changes.
- Downstream PostgreSQL tests, isolated HTTP suite and build were skipped in that attempt. Re-run exact PR Shared CI after this correction.


## Calendar admin acceptance scope extension — HTTP timeline and session cases

- Added expired/revoked session rejection, import-specific YAML schema-size caps, remaining invalid/missing PATCH/DELETE identifier cases, annual import replacing the active same-year version, and statutory import effective-window truncation/replacement/preservation through real HTTP requests.
- These cases close source-evidence gaps found after the first green CI pass. Calendar admin remains ACTIVE until the exact extended HEAD passes PR Shared CI.


## CI correction — Calendar admin timeline fixture identifier

- Extended Calendar admin PR Shared CI Run `52564748122` reached Typecheck and failed only because the new annual import timeline fixture reused the existing `annualImportVersion` block-scoped name in the same HTTP test function. Renamed the new fixture to `annualTimelineVersion`; no test behavior or runtime code changed.
- The PostgreSQL/HTTP suites and build were skipped in this attempt. Re-run the exact PR Shared CI for the corrected HEAD.


## 2026-12-30 — GOV-API-001 Calendar admin 10-method full HTTP contract acceptance CLOSED

- Exact implementation HEAD `ca0f32a2534a21e1e42b93fcbbcdf4a444b03ef5`; PR Shared CI Run `52565164971` / Job `162642375822`: completed / success, 46/46 steps completed and zero failed.
- `tests/calendar-admin-http.integration.test.ts` passed 1/1 through actual isolated Next.js HTTP. Four HTTP suites all passed: Account Management, Calendar admin, Calendar user and Auth/OPAQUE. Governance/unit tests 279/279; core PostgreSQL integration tests 153/153; Typecheck, Drizzle lifecycle/baseline/idempotency, database policy, AuthAuditEvent ACL and Next.js production build all passed.
- Calendar admin 10/10 methods are FULLY_ACCEPTED. HTTP evidence covers all nine cross-site mutation blocks, six JSON-consuming methods' malformed/oversized body behavior, 1 MiB import byte limits and 250,000-character YAML cap, anonymous/USER/expired/revoked session ordering, semantic YAML and identifier validation, annual same-year import/activation state, statutory effective-window import adjustments, concurrent activation, success/rejection audit metadata and all 15 existing audit-failure rollback branches.
- Rate limiting and Retry-After are not applicable to these routes: no route calls `enforceAuthRateLimit`, and the central policy table excludes Calendar admin. No SMTP/deferred work, session issuance or device side effect exists in this boundary. No route-specific Cache-Control contract was invented.
- GOV-API-001 counters: **28/39 fully accepted**, 11 remain; 39/39 have default PR Shared CI HTTP suite execution evidence, 0/39 lack a suite; 44 audit-failure branches CI_VERIFIED (Account 7 + Auth/OPAQUE 17 + Calendar admin 15 + Calendar user 5).
- Final PostgreSQL catalog checks reported zero physical foreign keys and zero user-defined triggers; temporary test-only audit triggers were removed.
- CI corrections in Runs 52562498766 (traceability split-heading label), 52562948589 (UUID Set typing), and 52564748122 (duplicate annual fixture variable) were test/documentation-only; final exact acceptance is Run `52565164971`. No production/runtime behavior changed.
- Calendar admin package CLOSED. GOV-API-001 remains the sole ACTIVE Stage 1 G4 item; next package is Account Management 6-method full HTTP contract acceptance, followed by Calendar user 5 methods. The 13 REVIEW_REQUIRED asset/logger-owner items remain blocked until 39/39 methods are fully accepted.
- PR #72 remains Open / Draft / Unmerged. No local PostgreSQL database or local tests are claimed.


## 2026-12-30 — GOV-API-001 Account Management 6-method full HTTP contract implementation pending CI

- Activated only after Calendar admin 10/10 methods were formally closed and its exact documentation-closeout PR Shared CI Run 52566840461 passed.
- Source review reconciled six methods across profile PATCH, avatar GET/POST/DELETE, devices GET and device DELETE. Four route catch blocks / zero finally blocks; multipart parser and rate-limit cleanup catch/finally behavior is classified in blueprint §117.
- HTTP suite extension adds expired/revoked sessions, all four mutation CSRF guards, per-user rate-limit outcomes for profile/avatar POST+DELETE/device list/device revoke, multipart request ceiling distinct from file ceiling, concurrent device-revoke replay, and audit actor/session/device metadata.
- Existing six audit-failure injection cases remain part of the suite. Package is not accepted until exact PR Shared CI succeeds; GOV-API-001 remains the sole ACTIVE item and counts remain 28/39.


## Account Management HTTP extension implementation

- The six-method suite now includes expired/revoked session checks, four mutation CSRF guards, per-user 429/Retry-After/no-store for profile PATCH, avatar shared POST/DELETE, devices GET and device revoke DELETE; multipart request ceiling; and concurrent device-revoke replay with a single state-changing winner.
- Existing HTTP audit-failure injection remains for all six methods. The package is not accepted until the exact extended HEAD passes PR Shared CI.


## 2026-12-30 — GOV-API-001 Account Management 6-method full HTTP contract acceptance CLOSED

- Exact implementation HEAD `838b932285cd2f037b07584e0444e81393ff4dc6`; PR Shared CI Run `52569431397` / Job `162657507499`: completed / success, 46/46 steps completed and zero failed.
- `tests/account-management-http.integration.test.ts` passed 1/1 through the isolated Next.js HTTP server. Four HTTP suites all passed: Account Management, Calendar admin, Calendar user and Auth/OPAQUE. Governance/unit tests 279/279; core PostgreSQL integration tests 153/153; Typecheck, Drizzle lifecycle/baseline/idempotency, database policy, AuthAuditEvent ACL and Next.js production build all passed.
- Account Management 6/6 methods are FULLY_ACCEPTED. Evidence covers expired/revoked sessions, all four mutation CSRF guards, per-user rate limits across profile/avatar POST+DELETE/device list/device revoke, multipart request cap, concurrent device-revoke replay, owner isolation, session/device revocation and cookie clearing, actor session/device audit metadata, and all six HTTP audit-failure injection rollback branches.
- The suite's Content-Length header observation is documented as a Next.js dev fetch harness limitation; exact avatar persisted/read-back bytes and byte length are verified. No unsupported header contract is inferred.
- GOV-API-001 counters: **34/39 fully accepted**, five remain; 39/39 have default PR Shared CI HTTP suite execution evidence, 0/39 lack a suite; 44 audit-failure branches CI_VERIFIED (Account 7 + Auth/OPAQUE 17 + Calendar admin 15 + Calendar user 5).
- Final PostgreSQL catalog checks reported zero physical foreign keys and zero user-defined triggers; temporary test-only audit triggers were removed.
- Account Management package CLOSED. GOV-API-001 remains the sole ACTIVE Stage 1 G4 item; next package is Calendar user 5-method complete HTTP contract acceptance. The 13 REVIEW_REQUIRED asset/logger-owner items remain blocked until 39/39 methods are fully accepted.
- PR #72 remains Open / Draft / Unmerged. No local PostgreSQL database or local tests are claimed.


## 2026-12-30 — GOV-API-001 Calendar user five-method complete HTTP contract implementation pending exact PR Shared CI

- Selected only after the Account Management six-method package was formally closed by exact PR Shared CI Run `52569431397` and its documentation closeout Run `52570984195` succeeded at HEAD `a996db02bb3291bfeb2b16d929d496cd60188ed5`.
- Source review covers three Route Handler files / five unique methods: GET+POST `/api/festivals`, PATCH+DELETE `/api/festivals/[id]`, PATCH `/api/settings`; shared domain boundary is `lib/calendar-drizzle.ts`, calendar Zod schemas, session context, calendar audit pipeline and global proxy.
- The five route catches all map unexpected service/audit errors to stable HTTP 500; each method's final audit append is already injected through the isolated Next.js process and asserts fail-closed response plus transaction rollback/no SUCCESS audit. Existing five CI-verified Calendar user audit-failure branches remain part of the package.
- Extended the existing `tests/calendar-user-http.integration.test.ts` suite only. Added expired/revoked session rejection across all five methods; four mutation CSRF rejections plus malformed Origin/Referer and cross-site Fetch Metadata paths; security headers/no-store/no-cookie and unchanged state; anonymous validation-before-auth ordering; query page/pageSize/search validation; PATCH body ceiling; ADMIN PUBLIC-only and USER PERSONAL/owner boundaries; admin search/pagination; settings conflict-upsert row identity; concurrent duplicate DELETE one-winner semantics; and success audit session/device actor metadata.
- Source-backed non-applicability: none of these routes invokes auth rate limiting (no 429/Retry-After); no handler checks Content-Type; no route-specific Cache-Control contract is specified; no SMTP/deferred after(), external HTTP/object storage, session issuance or cookie mutation exists. DELETE is bodyless. The global proxy supplies security headers and same-origin enforcement.
- Catch/finally classification: five Route Handler catches are transactional fail-closed; shared bounded JSON reader has two catches and one cleanup finally plus two best-effort reader-cancel catches; proxy has two malformed Origin/Referer parse catches that fail closed. Service transaction callbacks contain no local catches; thrown audit failures roll back all business/audit writes.
- No production route/service/schema/migration/runtime behavior changed. Existing 44 audit-failure branches remain CI_VERIFIED; counters remain 34/39 fully accepted until exact PR Shared CI succeeds. Canonical inventory remains 31 route files / 39 methods, 39/39 suite-executed, 0/39 without suite, 5 methods awaiting full acceptance.
- This remains the sole ACTIVE sub-package within GOV-API-001. The 13 REVIEW_REQUIRED asset/logger-owner dispositions remain blocked until 39/39 methods are accepted. PR #72 remains Open / Draft / Unmerged. No local PostgreSQL database or local tests are claimed.


## CI correction — Calendar user package traceability evidence pointer

- Initial implementation HEAD `76270d4ab473bc60468937a4265d9f9aee51c1b6` PR Shared CI Run `52575190068` / Job `162677419078` failed at the first `Validate global requirement traceability matrix` gate. The validator requires any matrix row claiming `CI_VERIFIED` to carry its exact commit SHA and workflow Run in the same evidence cell.
- The GOV-API-001 row now explicitly binds the 44 audit-failure branches to commit `adcee4373d845ae494f52f23e326245f6198b0b0` / Run `52542623584`, and the 34 fully accepted methods to commit `838b932285cd2f037b07584e0444e81393ff4dc6` / Run `52569431397`. No acceptance count changes; Calendar user five-method extension remains pending exact Shared CI.
- This was a documentation-evidence validator failure only; downstream Typecheck, PostgreSQL, HTTP suites and build were not run in that attempt. Re-run the exact PR Shared CI after this correction.


## CI correction — GOV-API-001 evidence column binding

- Follow-up PR Shared CI Run `52575599808` / Job `162678812117` repeated the same first-gate traceability error. The previous correction had placed exact SHA/Run pointers in the test/check column; the validator specifically reads the dedicated evidence column (column 8) when the status column claims `CI_VERIFIED`.
- Moved both required exact pointers into that evidence cell: audit-failure branch evidence commit `adcee4373d845ae494f52f23e326245f6198b0b0` / Run `52542623584`; previous 34-method acceptance commit `838b932285cd2f037b07584e0444e81393ff4dc6` / Run `52569431397`. Also records current implementation commit `76270d4ab473bc60468937a4265d9f9aee51c1b6` pending CI. No acceptance count changes; downstream gates were not run.


## 2026-12-30 — GOV-API-001 Calendar user five-method complete HTTP contract acceptance CLOSED

- Calendar user implementation commit `76270d4ab473bc60468937a4265d9f9aee51c1b6`; final exact PR Shared CI HEAD `313880ad2e8bffad8798762d5cc6e649478821d5` / Run `52575971313` / Job `162680113811`: completed / success, 46/46 steps completed and zero failed.
- `tests/calendar-user-http.integration.test.ts` passed 1/1 through the isolated Next.js HTTP server. The same Shared CI passed all four default isolated HTTP suites: Account Management, Calendar admin, Calendar user and Auth/OPAQUE.
- Added method-level evidence across all five methods: expired/revoked sessions; all four mutation CSRF guards plus malformed Origin/Referer and cross-site Fetch Metadata; validation-before-auth ordering; query and 16 KiB bounded JSON/Zod limits; ADMIN PUBLIC-only and USER PERSONAL/owner-only visibility/mutation; admin pagination/search; settings conflict-upsert preserving row ID; concurrent DELETE one-winner semantics; audit operationKey and session/device actor metadata; global security headers/no-store/no-cookie for proxy rejection.
- PostgreSQL logs from the isolated Next.js process explicitly show all five existing injected failures: custom festival list/create/update/delete and calendar settings save. All corresponding HTTP 500 stable-body, fail-closed, no-success-audit and database rollback assertions passed.
- Source-backed non-applicability: no rate limiter/429/Retry-After; no Content-Type gate; no route-specific Cache-Control; no SMTP/deferred after(), external HTTP/object storage, session issuance, cookie mutation or device side effect.
- Shared CI passed Typecheck, 279/279 governance/unit tests, 153/153 core PostgreSQL integration tests, Drizzle lifecycle/baseline/idempotency, AuthAuditEvent ACL, static DB policy, Next.js production build and cleanup. Temporary test-only audit triggers were removed; final PostgreSQL catalog reported zero user-defined triggers and zero physical foreign-key constraints.
- Calendar user is now 5/5 FULLY_ACCEPTED. GOV-API-001 is **39/39 fully accepted and CLOSED** (Auth/OPAQUE 18 + Calendar admin 10 + Account Management 6 + Calendar user 5); all 39 have default PR Shared CI HTTP suite evidence; 0/39 lack a suite. The 44 CI-verified audit-failure branches remain unchanged (Account 7 + Auth/OPAQUE 17 + Calendar admin 15 + Calendar user 5).
- Historical doc-gate failures Runs `52575190068` and `52575599808` were caused by missing exact evidence pointers in the dedicated traceability evidence column. The pointer correction is in the accepted HEAD; no test/runtime behavior changed. Exact final acceptance is Run `52575971313`.
- Stage 1 G4 remains IN_PROGRESS because the existing 13 REVIEW_REQUIRED asset/logger-owner dispositions remain open. No next package is activated until this closeout commit's own PR Shared CI succeeds and the 13 manifest entries are reviewed for the largest independent work-package boundary.
- PR #72 remains Open / Draft / Unmerged. No local PostgreSQL database or local tests are claimed.


## CI correction — GOV-API-001 closeout requires a valid ACTIVE_WORK_ITEM

- Closeout documentation HEAD `9bd8d8750ecaf066e59ad6830a44881ac8971113` PR Shared CI Run `52577699323` / Job `162686154374` failed at the first `Validate global requirement traceability matrix` gate. The validator requires the active-work block to contain a valid GOV ID and a non-empty title separated by an em dash; it does not accept `ACTIVE_WORK_ITEM: NONE`.
- The 39/39 method acceptance remains valid at commit `313880ad2e8bffad8798762d5cc6e649478821d5` / Run `52575971313` / Job `162680113811` success. Only the formal GOV-API-001 closeout status remains pending until a corrected documentation commit's PR Shared CI succeeds. No Typecheck, DB, HTTP suite or build ran in the failed closeout attempt.
- Keep GOV-API-001 as the sole ACTIVE item, explicitly titled as documentation closeout verification. Do not activate the 13 asset/logger-owner dispositions before this exact closeout gate passes.


## 2026-12-30 — GOV-API-001 formal closeout exact PR Shared CI and GOV-ARCH-004 next work-item activation

- GOV-API-001 39/39 HTTP method acceptance remains backed by exact implementation HEAD `313880ad2e8bffad8798762d5cc6e649478821d5` / PR Shared CI Run `52575971313` / Job `162680113811` success; 44 audit-failure branches remain backed by commit `adcee4373d845ae494f52f23e326245f6198b0b0` / Run `52542623584`.
- The corrected closeout/transition documentation commit `2fb00c5c5fc0b2b2dcceedf3bcc8a02ca92d8367` passed its exact PR Shared CI Run `52578167401` / Job `162687766783`: completed / success. Requirement traceability, document governance/lifecycle, Typecheck, Drizzle lifecycle/runtime, PostgreSQL tests, AuthAuditEvent ACL, no-FK policy and Next.js production build passed. The requirement-governance check was explicitly deferred because PR #72 remains Draft; do not treat that deferred check as executed.
- GOV-API-001 is formally CLOSED at 39/39 FULLY_ACCEPTED. Canonical inventory remains 31 Route Handler files / 39 unique HTTP methods; 39/39 default Shared CI suite execution, 0/39 without suite; 44 audit-failure branches CI_VERIFIED. Branch count and method count remain separate.
- The next and only ACTIVE item is the existing GOV-ARCH-004, bounded to the Stage 1 G4 disposition review of all 13 existing Manifest REVIEW_REQUIRED assets/logger-owner entries. Manifest source inventory has 481 blobs and 13 review entries grouped as shell/session composition 2, cross-domain Drizzle/schema/migration/client 10, server logger runtime ownership 1.
- Direct Git tree comparison confirms all 13 source blobs are unchanged between audited source HEAD `313880ad2e8bffad8798762d5cc6e649478821d5` and current HEAD `2fb00c5c5fc0b2b2dcceedf3bcc8a02ca92d8367`; no source files or Manifest content were changed in the closeout transition.
- Work-package boundary is evidence-only: record each exact blob, direct/transitive consumers, runtime, current/target owner, target path or temporary root ownership, target stage, dependencies, risks, disposition and measurable closure conditions. Excludes workspace creation, source moves, production refactors, schema/migration edits, DB split, logger relocation, sixth-package approval and Stage 2–10 implementation.
- Aggregation: all 13 entries are one existing G4 asset ownership review set and share a single evidence/disposition acceptance boundary; no split is needed for this read-only review. Later implementation must remain split by the distinct shell, persistence/migration and logger lifecycle/test boundaries and be assigned to the appropriate later stages.
- Stage 1 G4 remains IN_PROGRESS; the 13 dispositions are now the sole ACTIVE sub-package. Their eventual closure does not automatically close G4; re-evaluate all remaining G4 acceptance gates. Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local database or local tests are claimed.


## 2026-12-30 — GOV-ARCH-004 13-item asset evidence reconciliation exact PR Shared CI closeout

- Exact source baseline HEAD `313880ad2e8bffad8798762d5cc6e649478821d5`; current review/transition HEAD `148bc9d4a873874ffafc2c3c0dc73c213fcc358f`. Complete Git trees show 13/13 review-asset blobs, 52/52 direct DB-client consumer blobs and 233/233 scoped code blobs unchanged. The original direct-import text scan covers 228 files; all listed direct consumer paths are preserved in Manifest `reviewAudit.directImportScan`.
- Shell review confirms one root layout across 12 page entrypoints, no nested layout/loading/error/not-found/template files, server-only `getCurrentUser()` composition, AuthUser DTO fields id/email/nickname/hasAvatar/role, and the current logout client defect: any resolved HTTP response redirects because status/body are ignored; network rejection has no user-visible error state.
- Database review confirms 26 lib + 26 app direct DB-client consumers (8 Calendar / 44 SSO path classifications), one pg Pool/Drizzle instance, one mixed schema entry, 24 tables / 10 enums, 72 drizzle-zod persistence schemas with only the dedicated unit-test importer, and one combined root migration authority with two journal entries. The two snapshots each contain the same 24 tables / 10 enums. ACL migration uses calendar_migrator/calendar_runtime and restricts AuthAuditEvent runtime to SELECT/INSERT.
- Logger review confirms only lib/db/client.ts imports it, with two logEvent call sites; implementation is Node stdout/stderr only and no approved generic server-runtime owner exists. No sixth package or duplication is authorized; explicit user architecture decision remains required.
- All 13 Manifest entries intentionally remain REVIEW_REQUIRED: this package reconciles evidence and stage disposition, not the shell/DB/logger acceptance conditions. The 10 DB/migration assets remain root and are assigned to Stage 5/6/7; logger is USER_ARCHITECTURE_DECISION_REQUIRED; shell pair becomes the next active G4 acceptance package. Workspace/source migration remains blocked.
- GOV-ARCH-004 13-item source evidence review sub-package CLOSED. The sole ACTIVE sub-package transitions to shell/session browser-safe contract, logout outcome and UI acceptance. No runtime/source/schema/migration/workspace changes in this evidence review. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local database/tests are claimed.


## 2026-12-30 — GOV-ARCH-004 shell/session browser-safe contract and logout UI implementation pending exact PR Shared CI

- Activated only after GOV-API-001 39/39 HTTP methods were formally closed and the 13-item asset evidence reconciliation package passed its exact documentation PR Shared CI. This remains the sole ACTIVE Stage 1 G4 work item.
- Package boundary: app/layout.tsx, components/site-header.tsx, new components/account-menu.tsx, lib/schemas/auth.ts, new browser-only lib/logout-client.ts, lib/session.ts, app/api/auth/logout/route.ts and their default unit/isolated HTTP tests. No workspace/package creation, source movement, DB/schema/migration changes or Stage 2–10 implementation.
- Root Server Component now validates the strict AuthUser browser DTO before passing it to client components. Calendar navigation remains in SiteHeader; SSO account/session UI is separated in AccountMenu. Client components import AuthUser as a type only and do not import server session/database/security runtime modules.
- Logout success requires HTTP success and exact JSON { success: true }. HTTP failure/invalid body and network failure are distinct non-success states; neither redirects. The network case is explicitly treated as an unknown outcome. Pending state prevents duplicate requests; errors are accessible; avatar failure falls back to a neutral icon; Escape/outside pointer/route transition close the account menu.
- Logout HTTP handler returns { success: false, code: "LOGOUT_UNAVAILABLE" } with HTTP 500 when revocation or transactional LOGOUT audit fails. Cookie deletion is not reached when destroyAuthSession rejects. Existing isolated Next.js HTTP test now asserts this stable body, no cookie clearing and unchanged session/audit state; existing success and revoked-session replay assertions remain.
- Default unit suite adds strict DTO, HTTP/body/network state-machine and source-contract assertions. Browser DOM automation is not present in current dependencies; this limitation is explicitly recorded. No local DB or local tests are claimed.
- Status: IMPLEMENTED_PENDING_PR_SHARED_CI. Do not close the two shell asset dispositions until exact PR Shared CI proves the unit suite, logout HTTP success/replay/failure and all default gates. GOV-API-001 remains CLOSED at 39/39 fully accepted; 44 audit-failure branches remain CI_VERIFIED. PR #72 remains Open / Draft / Unmerged.


## CI correction — GOV-ARCH-004 asset manifest registration

- The first implementation HEAD db9ee3a3e44ba27f882175f37d6880f71b1b7369 PR Shared CI Run 52677280296 / Job 163022573241 failed at the monorepo asset ownership gate. The checker identified three new tracked paths missing from the canonical manifest: components/account-menu.tsx, lib/logout-client.ts and tests/logout-client.test.ts. It also detected the corresponding tracked-blob and owner-count drift. No source/type/unit/PostgreSQL failure was reported before that gate.
- Corrected the existing asset ownership Manifest in this same GOV-ARCH-004 work package: tracked blob count 481 → 484; SSO owner count 127 → 130; registered all three paths with SSO browser/test ownership and their future apps/sso targets. The 13 existing REVIEW_REQUIRED dispositions remain unchanged; no workspace/source move is authorized.
- Re-run the exact PR Shared CI against the corrected manifest HEAD. GOV-ARCH-004 remains the sole ACTIVE item and IMPLEMENTED_PENDING_PR_SHARED_CI; no acceptance status or G4 stage status is advanced by the failed run.


## 2026-12-30 — GOV-ARCH-004 shell/session browser-safe contract and logout UI exact PR Shared CI closeout

- Implementation HEAD `db9ee3a3e44ba27f882175f37d6880f71b1b7369` first failed only the asset ownership gate because three new paths were absent from the canonical Manifest. The same package registered `components/account-menu.tsx`, `lib/logout-client.ts` and `tests/logout-client.test.ts`; no runtime/test failure was reported by that failed attempt.
- Corrected HEAD `73b18c653f45af3ae4da16c8a74fb5969b06cc7d` / PR Shared CI Run `52677724430` / Job `163024028091`: completed / success. All 46 primary CI steps succeeded; PR Agent Review was skipped because PR #72 remains Draft.
- CI passed 284/284 governance/unit tests, 153/153 core PostgreSQL integration tests and all four default isolated HTTP suites (Account Management, Auth/OPAQUE, Calendar admin, Calendar user). Typecheck, Drizzle lifecycle/empty baseline/idempotency, AuthAuditEvent ACL/cleanup, static DB policy and Next.js production build passed. Final PostgreSQL catalog: zero physical foreign keys and zero user-defined triggers.
- The Auth/OPAQUE HTTP suite proves actual logout success/cookie expiry and audit metadata, revoked-session replay, and injected LOGOUT audit failure returning HTTP 500 `LOGOUT_UNAVAILABLE`, no Set-Cookie, unchanged session and no SUCCESS audit. The five default logout-client unit tests prove strict DTO allowlisting, exact success, HTTP/body failure, ambiguous network failure and component boundary source contract.
- Browser DOM automation is not installed; keyboard/outside-click/pathname/avatar/error behavior is protected by source-contract assertions and is not claimed as browser E2E.
- Manifest shell entries `app/layout.tsx` and `components/site-header.tsx` are now `PROPOSED` with evidence-backed Calendar ownership and future package paths; physical package separation remains deferred to Stage 6/7. Remaining REVIEW_REQUIRED count is 11: 10 DB/runtime/schema/migration assets and one logger asset. The logger remains USER_ARCHITECTURE_DECISION_REQUIRED; no sixth package is approved.
- GOV-ARCH-004 shell/session acceptance sub-package is CI_VERIFIED. The sole ACTIVE item remains GOV-ARCH-004 only for this formal documentation closeout CI; after it succeeds, select the largest independently reviewable remaining DB/runtime/schema/migration work package. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local DB or local tests are claimed.


## 2026-12-30 — GOV-ARCH-004 ten-asset Drizzle/database/runtime/schema/migration authority disposition

- Review HEAD `c131e3bedd52945c31fadf5fe34a5bfb2b05271b`; compared with prior complete evidence-review HEAD `148bc9d4a873874ffafc2c3c0dc73c213fcc358f`. Git tree comparison confirms 10/10 DB/migration asset blobs and 52/52 direct `lib/db/client.ts` consumer blobs unchanged. The 52 consumers remain 26 lib + 26 app; path classification remains Calendar 8 / SSO 44. Direct imports are not represented as a full transaction/call graph.
- Maintenance boundary: one Drizzle Kit config, one root schema entry, one root migration directory, one two-entry journal, two paired snapshots and root db:init/reset/migrate/deploy/studio commands. The six maintenance assets are one indivisible migration authority; SQL/snapshot/journal pairs must not be split or regenerated separately during G4.
- Runtime/schema boundary: one pg Pool, one Drizzle instance, one DATABASE_URL, one aggregate schema barrel, seven domain modules, 24 tables, 10 enums (41 labels), 225 columns, 88 indexes and 47 constraints. The enum map is shared UserRole, Calendar CustomFestivalScope, and eight SSO/auth enums. Drizzle-zod exposes 72 persistence schemas; only tests/drizzle-zod-schema.test.ts imports them; no production call sites found.
- ACL source evidence: 0001 migration requires calendar_migrator and grants calendar_runtime across the current combined database, then restricts AuthAuditEvent to SELECT/INSERT. This is a transitional combined-database ACL; Stage 6/7 must establish separate per-app runtime/migrator identities and least-privilege grants.
- CI evidence for the preceding exact HEAD `c131e3bedd52945c31fadf5fe34a5bfb2b05271b` / Run `52681471526` / Job `163036320170` success includes Drizzle lifecycle, empty-baseline, deploy idempotency, ACL and static database policy. The baseline verifier enforces disposable *_test DB, PostgreSQL 16, separated runtime/migration URLs, exact catalog fingerprint (24 tables / 225 columns / 41 enum labels / 88 indexes / 47 constraints / 0 triggers), repeat migration no-op and absence of Prisma migration ledger.
- All ten assets now receive PROPOSED temporary-root dispositions. Stage 5 verifies Drizzle-first empty baseline, schema parity and ORM authority; Stage 6/7 own independent physical databases, app clients/schema/enums/validators, migration histories and ACLs. No workspace creation, source move, SQL/schema/migration edit, DB split or generic shared DB package is authorized in G4.
- Together with the two shell entries, 12/13 Manifest entries now have explicit evidence-backed dispositions. The only remaining REVIEW_REQUIRED asset is `lib/observability/logger.ts`: Node stdout/stderr runtime, sole direct importer `lib/db/client.ts`, two logEvent call sites, no approved generic server-runtime package. Do not duplicate it, move it into config/SDK or create a sixth package without user approval.
- GOV-ARCH-004 remains the sole ACTIVE item only for this DB-authority disposition closeout commit's exact PR Shared CI. After it succeeds, the next item is the explicit logger runtime ownership decision. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local DB/tests are claimed.


## 2026-12-30 — GOV-ARCH-004 ten-asset Drizzle authority disposition exact PR Shared CI closeout

- Exact disposition HEAD `60f81ecf43711f753a911d42229b19ef013d5ed7` / PR Shared CI Run `52682769233` / Job `163040596126`: completed / success, 46/46 primary steps succeeded.
- The run passed 284/284 governance/unit tests, 153/153 core PostgreSQL integration tests and all four default isolated HTTP suites. Typecheck, Drizzle lifecycle/empty-baseline/deploy-idempotency, AuthAuditEvent ACL/cleanup, static DB policy and Next.js production build passed. Temporary test-only audit triggers were removed; zero physical foreign keys and zero user-defined triggers remained.
- All ten DB/runtime/schema/migration assets now have CI-verified PROPOSED temporary-root dispositions; 10/10 source blobs and 52/52 direct DB-client consumer blobs were unchanged from the evidence review baseline. Shell/session two assets are also dispositioned, so 12/13 Manifest entries have evidence-backed dispositions.
- Only `lib/observability/logger.ts` remains REVIEW_REQUIRED. It is Node stdout/stderr-only, has one direct importer (`lib/db/client.ts`) and two call sites. No approved generic server-runtime owner exists; no sixth package is approved.
- GOV-ARCH-004 remains the sole ACTIVE item, now awaiting the user architecture decision on logger runtime ownership. No other work item is activated. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local database/tests are claimed.


## 2026-12-30 — GOV-ARCH-004 logger temporary-root ownership decision and documentation closeout pending exact PR Shared CI

- User explicitly approved temporary root ownership for `lib/observability/logger.ts`. The existing single Node stdout/stderr structured logger remains at its current root path as a registered temporary root-runtime exception during Stage 1 G4. This is not permanent ownership and does not approve a sixth package, a generic runtime package, duplication, or movement into either app, SDK or config.
- Source evidence remains bounded and explicit: the 228-source text scan found `lib/db/client.ts` as the only direct importer and two pool lifecycle/error call sites; no other `logEvent` references were found. The logger remains Node-only and browser-unsafe. No source/runtime behavior changed.
- The canonical Manifest now records the logger as PROPOSED with temporary root disposition; 13/13 review entries have explicit dispositions and reviewRequiredCount is zero. Permanent runtime ownership must be reassessed before Stage 6/7 split the combined DB client and physical databases.
- This documentation-only package updates the Manifest, ADR-031 decision record, platform architecture review, G4 blueprint, central traceability matrix and execution ledger together. No workspace creation, source move, DB split, migration/schema edit, or logger code change is included.
- GOV-ARCH-004 remains the sole ACTIVE item only for this documentation package's exact PR Shared CI. On success, select the next largest independently reviewable Stage 1 G4 package; Stage 1 G4 remains IN_PROGRESS and Stages 2–10 remain NOT_STARTED. PR #72 must remain Open / Draft / Unmerged. No local DB or local tests are claimed.


## 2026-12-30 — GOV-ARCH-004 logger temporary-root disposition exact PR Shared CI closeout and persistence-boundary package activation

- Exact documentation commit `009a6865064635db18d5e422d61a3ffb0ad365c7`; Push CI Run `52695071530` completed / success; exact PR Shared CI Run `52695077460` completed / success. PR #72 remains Open / Draft / Unmerged. PR Agent Review Run `52695077471` was Skipped and is not counted as an independent review.
- User-approved temporary root ownership for `lib/observability/logger.ts` is accepted. It remains one Node-only implementation at its existing root path during Stage 1 G4; no sixth package, duplication, app/SDK/config move or permanent shared-runtime decision. Reassess canonical ownership before Stage 6/7 database/client separation.
- Corrected the canonical Manifest's nested `reviewAudit.assetDispositionReview` status and logger decision fields to match the already recorded 13/13 disposition summary. This is a metadata reconciliation only; source blobs, code, schema, migrations, tests and runtime remain unchanged.
- **Next sole ACTIVE sub-package under GOV-ARCH-004:** complete database persistence execution-boundary evidence. Scope is the unified current PostgreSQL executor/schema boundary: all 24 tables / 225 columns; production Drizzle and raw/tagged SQL read/write/filter/lock/returning paths; whole-row reads and caller/DTO consumption; all 23 transaction-owning modules / 50 literal callback bodies plus indirect/computed helper/provider edges; all 15 operational/setup scripts; and links to the already FULLY_ACCEPTED 39 HTTP methods and their DB before/after assertions.
- A known open path must be resolved within this boundary: the OPAQUE recovery-code HTTP route can lazily initialize `FileKeyProvider` (realpath/lstat/open/read/close) inside the PostgreSQL transaction when a fresh process has an empty provider cache. Existing tests do not prove cold-process I/O ordering. The package must record the approved transaction boundary; if filesystem I/O is disallowed inside a transaction, implement pre-initialization outside the transaction and add a cold-process HTTP integration test preserving proof single-use, credential-version checks, atomic code replacement, rollback and audit outcomes.
- Aggregation basis: the schema/column lifecycle map, SQL projections, transaction/helper graph and maintenance-script consumers all share the same current Drizzle executor, table ownership and PostgreSQL transaction boundary; column semantics cannot be accepted without tracing caller/transaction/test outcomes. This is the maximum coherent G4 persistence-boundary package, not a collection of endpoint/file micro-packages.
- Excludes physical DB split, per-app DB clients, workspace/package creation, source movement, independent migration histories/ACLs, ORM-authority redesign and Stage 5/6/7 implementation; these remain assigned to their existing later stages. No schema or migration changes are authorized by this package absent a separately evidenced defect and approved boundary.
- Acceptance: every 225 column has an evidence-backed lifecycle classification (not merely scan presence); all production persistence statements and operational scripts are mapped to table/columns, owner, caller, transaction and named tests; all callback/helper/provider edges are resolved or explicitly bounded with risk/owner/next stage; cold-provider behavior is tested; existing HTTP and CI evidence remains correctly linked; exact PR Shared CI succeeds; no physical FK or persistent test trigger is introduced.
- Complete work package; no split is proposed. The only next item after this package closes is selected from remaining Stage 1 G4 gates after reviewing the updated canonical Manifest and blueprint. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. No local DB/tests are claimed.


## 2026-12-30 — GOV-ARCH-004 persistence execution-boundary source reconciliation

- Source baseline reviewed: `569fff728e83f6477df3aebedb24838c4cab15fa`; PR #72 remains Open / Draft / Unmerged. The preceding logger-disposition commit `009a6865064635db18d5e422d61a3ffb0ad365c7` passed Push CI Run `52695071530` and exact PR Shared CI Run `52695077460`.
- Reconciled all stale source SHA references in the canonical Manifest. Ten previously stale references were reviewed; seven newly added source files were also inspected. Current source query scan scope is 212 files: 73 lib, 31 Route Handler, 45 scripts and 63 tests. The seven additions contain no new production persistence statement owner; test-side DB setup/readbacks remain test evidence.
- Schema evidence: 24/24 tables and 225/225 columns have exact field-crosswalk entries. The positive property scan still observes 154 columns and misses 71; those 71 are not unused. Pending lifecycles remain explicit, including SecureChannel creation/key/counter/expiry, RecoveryChallenge issuance, key rotation terminal execution, credential scheme/migration metadata and AuthDevice.lastSeenAt.
- Transaction evidence: 23 transaction-owning modules / 50 literal callbacks. The cold OPAQUE provider path was confirmed. Local route-level disposition: for `POST /api/account/opaque-recovery-codes`, protected key-file initialization must finish before opening the PostgreSQL replacement transaction. This is not a platform-wide policy. The route now preinitializes `getKeyProvider()`; proof claim, credential-version recheck, recovery-code mutation and success audit remain atomic in the same transaction.
- The OPAQUE HTTP integration suite now restarts the Next.js process after persisting a fresh recovery proof and before the first recovery-code request, exercising the endpoint with a cold provider cache. Existing replay, atomic rotation and injected audit-failure rollback assertions remain. Shared CI explicitly sets `OPAQUE_HTTP_TEST_ENABLED=true`; the runner executes this suite separately after core rollback tests and before test-trigger cleanup.
- Operational/setup script crosswalk remains bounded at 15 named scripts; current runner behavior and source hashes were reconciled. Sequential DB role provisioning, legacy Docker Compose backup/restore/deploy scripts and font-sync partial-output risk remain explicitly assigned to their later stages.
- This complete package is not yet committed or CI-verified. No local database or local test was executed. The cold-provider implementation and HTTP test require the exact package commit's Push CI and PR Shared CI before closure.


## 2026-12-30 — GOV-ARCH-004 persistence execution-boundary exact PR Shared CI closeout and GOV-ARCH-005 Batch 0 activation

- Exact package commit `929ebdd93af96929ee118f3af65400e76e48c950`; Push CI Run `52713264950` completed / success; PR Shared CI Run `52713270643` / Job `163140496868` completed / success with **44/44 steps successful, zero failed**. PR Agent Review Run `52713270723` was Skipped because PR #72 remains Draft and is not counted as independent review.
- The exact Shared CI passed the cold-process OPAQUE recovery-code HTTP test, core PostgreSQL integration tests, Typecheck, governance and monorepo boundary gates, Drizzle lifecycle/empty-baseline/deploy-idempotency, AuthAuditEvent ACL and post-test cleanup, static database policy, and Next.js production build. Final database policy gates passed with zero physical foreign keys and zero user-defined triggers.
- GOV-ARCH-004 is CLOSED at its bounded evidence scope: 24/24 tables and 225/225 columns have crosswalk entries; 71 scan-unobserved columns remain explicitly not-unused; 23 transaction-owning modules / 50 literal callbacks and the cold-provider indirect edge are traced; 212-file query-pattern scope and 15 operational/setup scripts are reconciled; all 39 HTTP methods remain FULLY_ACCEPTED and 44 audit-failure branches remain CI_VERIFIED. Explicit lifecycle, dynamic SQL/helper and later-stage exceptions remain assigned to Stages 6/7/9/10; no whole-program proof or unused-field claim is made.
- Route-scoped decision remains limited to `POST /api/account/opaque-recovery-codes`: provider/key-file initialization completes before its PostgreSQL replacement transaction; proof consumption, credential-version revalidation, code mutation and success audit remain atomic. This is not a platform-wide transaction policy.
- Re-reviewed the G4 blueprint and canonical Manifest. All 13 asset entries have evidence-backed dispositions; `reviewRequiredCount=0`. The logger remains one user-approved temporary root-runtime exception; permanent owner reassessment remains before Stage 6/7.
- Activated the next and only ACTIVE item: **GOV-ARCH-005 — Stage 1 G4 Batch 0 workspace skeleton and toolchain**. The complete package includes `pnpm-workspace.yaml`, exactly five workspace manifests, minimum pure contracts/config boundaries, root package orchestration/lockfile, G3 package/import/browser/server/change-impact fixtures and existing Shared CI adaptation, canonical Manifest path/owner/runtime parity, and tests. No micro-splitting by manifest or file.
- Batch 0 exclusions: no business runtime/source movement, no independent SSO/Calendar physical DB, credentials, migration history or ACL, no Drizzle/Prisma authority change, no sixth package, no Stage 2–10 implementation, no local DB creation or local test execution. After Batch 0 exact Push and PR Shared CI pass, proceed to Batch 1 only.
- GOV-API-001 remains CLOSED: 31 Route Handler files / 39 unique methods, 39/39 FULLY_ACCEPTED, 0/39 without default suite, 44 audit-failure branches CI_VERIFIED. PR #72 remains Open / Draft / Unmerged.


## 2026-12-30 — GOV-ARCH-005 traceability gate failure diagnosis and correction

- Documentation commit `7f5a9eed0bcc710863cfed26521c716d2595fffa` Push workflow Run `52717269940` succeeded (the existing-PR branch correctly skipped the duplicate Shared CI job); exact PR Shared CI Run `52717278565` failed at `Validate global requirement traceability matrix` (Job `163153966349`).
- The failure was limited to the matrix validator: GOV-ARCH-004's evidence cell wrapped the word `Run` and run number in Markdown backticks, so the strict `Run <digits>` recognizer did not match; GOV-ARCH-005's status lacked an explicit lifecycle state; planned package paths were written without the validator's planned-path marker; and a descriptive phrase containing `scripts/typecheck/build/test` was lexically interpreted as a repository path.
- Corrected the matrix without creating implementation files: run identifiers are plain text; GOV-ARCH-005 explicitly declares PENDING and ACTIVE; not-yet-created paths are marked 待创建; command orchestration is described without a path-like string. No checker was weakened and no implementation status was promoted.
- Next exact Push CI and PR Shared CI must validate this correction before GOV-ARCH-005 implementation begins. Current ACTIVE remains GOV-ARCH-005; PR #72 remains Open / Draft / Unmerged.


## 2026-12-30 — GOV-ARCH-005 Batch 0 workspace skeleton implementation submitted; exact CI pending

- The documentation correction prerequisite SHA `d44c39231325fd0557e6a2651b361fadaab1ac87` passed Push CI Run `52719188374` and exact PR Shared CI Run `52719196135`. PR #72 remained Open / Draft / Unmerged.
- Implemented the complete Batch 0 package in one commit: exact two-pattern pnpm workspace declaration; exactly five private package manifests; compile-time-only SSO contracts; shared strict TypeScript config package with root compatibility forwarding; five empty workspace lockfile importers; exact-five workspace validation in the existing G3 scanner; positive/negative tests; and canonical Manifest path/owner/runtime parity.
- Root package dependencies, root scripts, business source locations, Next.js runtime, Drizzle schema/migrations and database authority remain unchanged. No sixth package, app runtime, physical DB split, independent credentials/migrations, local DB or local test was introduced.
- Canonical Manifest now covers 492 tracked blobs with zero REVIEW_REQUIRED entries; owner counts are recomputed from all entries. GOV-ARCH-005 remains the only ACTIVE work item and is IMPLEMENTED / PENDING exact Push + PR Shared CI. Do not activate Batch 1 until both exact runs succeed.
- GOV-API-001 remains CLOSED: 31 Route Handler files / 39 unique methods; 39/39 FULLY_ACCEPTED; 0/39 without default suite; 44 audit-failure branches CI_VERIFIED. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged.
- No local database or local tests were executed.


## 2026-12-30 — GOV-ARCH-005 Batch 0 G3 scanner CI failure and in-package correction

- Initial implementation commit `3ba60f792629289477ccc33f944e8ff1b81485f7`: Push workflow Run `52721027440` succeeded only for the branch/PR deduplication check and skipped the duplicate Shared CI job; exact PR Shared CI Run `52721034275` failed at the existing Monorepo G3 boundary step.
- Failure evidence from Job `163166588630`: `ReferenceError: Cannot access 'errors' before initialization` at the new workspace validation block. Frozen workspace install and all preceding document/governance checks passed. The scanner did not reach its package/manifest/typecheck/test/build stages.
- Correction moves workspace validation after package graph error-array initialization and explicitly distinguishes a missing workspace file (legacy root-only G3 mode) from a present-but-empty workspace declaration (invalid). The exact-five path and pattern rules remain fail closed.
- This correction remains inside GOV-ARCH-005 Batch 0; no new ACTIVE item is opened. The corrected commit's exact Push and PR Shared CI must both be checked before closure or Batch 1 activation. No local database or local tests were run.


## 2026-12-30 — GOV-ARCH-005 TypeScript baseline ownership correction

- Exact PR Shared CI Run `52721385866` passed frozen workspace installation, all document/governance gates, the exact-five G3 boundary scan and its 100% policy coverage test. Typecheck then failed because `packages/config/tsconfig.base.json` did not extend the repository's canonical root TypeScript baseline.
- Corrected the authority direction: restore root `tsconfig.base.json` to its original strict compiler settings; make `packages/config/tsconfig.base.json` a thin forwarder extending `../../tsconfig.base.json`. The config package continues to expose the forwarder through its explicit `./typescript` export.
- This preserves the existing repository TypeScript policy and prevents duplicate compiler-option authorities. No package count, dependency edge, business source path, lockfile dependency, DB schema/migration or runtime behavior changed.
- The correction remains within GOV-ARCH-005 Batch 0. The new exact Push and PR Shared CI results are required before closure or Batch 1 activation. No local database or local tests were run.


## 2026-12-30 — GOV-ARCH-005 Batch 0 exact CI closeout; GOV-ARCH-008 Batch 1 activation and source evidence

- GOV-ARCH-005 Batch 0 exact implementation SHA `52b797d7350886fd0250a5128d63d40f281943f6` passed Push workflow Run `52721748901` (PR-deduplication job success; duplicate Shared CI skipped) and PR Shared CI Run `52721756912` / Job `163169011613` with **46/46 steps successful, zero failed**. The run passed frozen workspace install, exact-five G3 boundaries and 100% policy coverage, Typecheck, PostgreSQL and HTTP tests, Drizzle lifecycle/baseline/idempotency, audit ACL/cleanup, static DB policy and Next.js production build. PR Agent Review Run `52721757962` was skipped because PR #72 remains Draft. GOV-ARCH-005 is CLOSED at the Batch 0 skeleton/toolchain boundary.
- Batch 0 delivered exactly five workspace packages, the two approved workspace patterns, contracts/config skeletons, root orchestration/lockfile, exact-five G3 validation and 492-path Manifest parity. The root TypeScript baseline remains authoritative; config package forwards to it. No business runtime/source movement, database split, ORM/migration authority change, sixth package or local DB/test was introduced.
- Source audit for the next package is anchored to the same exact CI-verified HEAD. The pure Zod audit metadata schema map is confirmed as the shared contract: SSO security modules and Calendar `calendar-audit.ts` use the same metadata builder/event types; the module contains no DB, Next.js, React, Node or persistence dependency. Existing tests cover SSO and Calendar event payloads and strict validation.
- Explicitly excluded from shared extraction: `AuthUser` includes the Calendar-app-scoped `USER | ADMIN` role; Calendar-only schemas/DTOs; OPAQUE protocol identifiers; session/DB runtime; audit persistence and transaction wrappers. Do not universalize the current app role.
- Activated the only next work item: **GOV-ARCH-008 — Stage 1 G4 Batch 1 cross-application pure contracts extraction**. Scope: extract only audit metadata Zod schemas/types and deterministic validation into `packages/sso-contracts`; retain a root compatibility facade and SSO-local device-reason normalizer; add direct contract tests; update package dependencies/exports/lockfile and Manifest; preserve every event field and runtime outcome.
- GOV-API-001 remains CLOSED: 31 Route Handler files / 39 unique methods; 39/39 FULLY_ACCEPTED; 0/39 without default suite; 44 audit-failure branches CI_VERIFIED. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged.
- No local database or local tests were executed.


## 2026-12-30 — GOV-ARCH-008 Batch 1 exact CI failure and catalog-source correction

- Exact implementation HEAD `b54d42bb30ed2857f3b7163dfebd5ade8162dbb2`; Push CI Run `52723849973` completed / success. Exact PR Shared CI Run `52723857219` completed / failure at `Enforce audit operation catalog coverage`, Job `163176095785`.
- The failure is caused by a stale source path in `scripts/check-audit-operation-catalog.mjs`: it extracts event names from `lib/security/auth-audit-metadata.ts`, which is now intentionally only a compatibility facade after extraction. The canonical event schema map resides in `packages/sso-contracts/src/audit-metadata.ts`; the checker therefore falsely reports every cataloged SSO/Calendar event as unknown.
- Correct the checker to scan the canonical package source and add a unit regression asserting that every event referenced by API catalog entries and sensitive Server Component reads exists in that schema map. Do not weaken the gate, restore duplicate schemas, or change event semantics. This is part of GOV-ARCH-008, not a new work item.
- GOV-ARCH-008 remains the sole ACTIVE Stage 1 G4 work item and IMPLEMENTED / PENDING exact corrected Push + PR Shared CI. GOV-ARCH-005 Batch 0 remains CLOSED. GOV-API-001 remains CLOSED: 31 Route Handler files / 39 methods, 39/39 FULLY_ACCEPTED, 44 audit-failure branches CI_VERIFIED. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local database or local tests were run.


## 2026-12-30 — GOV-ARCH-008 traceability path-gate correction

- PR Shared CI Run `52725973942` failed in the repository path-reference gate because the GOV-AUDIT-001 source-path cell included explanatory text inside a path token (`lib/security/auth-audit-metadata.ts（兼容门面）`). The actual compatibility facade exists; only the matrix path notation was invalid.
- Correct the traceability row to keep repository paths exact and move the explanatory compatibility-facade note outside the path token. No source implementation, audit semantics, package boundaries or test policy changes.
- GOV-ARCH-008 remains the sole ACTIVE Stage 1 G4 work item pending exact corrected PR Shared CI. No local tests/database were run. PR #72 remains Open / Draft / Unmerged.


## 2026-12-30 — GOV-ARCH-008 traceability path-gate follow-up

- Exact PR Shared CI Run 52731218940 failed at the global requirement traceability path validator (Job 163200999155). The GOV-AUDIT-001 row had attached the explanatory phrase “（前者为兼容门面）” to the final path token, causing the validator to interpret `lib/security/calendar-audit.ts（前者为兼容门面）` as a repository path. All preceding steps in the job succeeded; Push CI Run 52731211221 succeeded.
- Corrected the GOV-AUDIT-001 source-path cell to contain only exact repository paths. The compatibility-facade explanation is now ordinary descriptive text outside the path list and explicitly identifies the root auth-audit-metadata module; it does not imply that the shared package file is the facade.
- No source code, checker behavior, audit event/schema semantics, package boundaries or tests were changed. No gate was weakened. This is a documentation-only correction within GOV-ARCH-008.
- GOV-ARCH-008 remains the sole ACTIVE work item, pending exact Push CI and PR Shared CI for the correction. GOV-ARCH-005 Batch 0 and GOV-API-001 remain CLOSED. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. PR #72 remains Open / Draft / Unmerged. No local database or local tests were run.


## 2026-12-30 — GOV-ARCH-009 Batch 2 最小 SSO SDK 与兼容接入边界实施提交（精确 CI 待验收）

- 用户明确批准：不新增 session-context API；先建立注入式 SDK/兼容适配边界，provider 缺失时 fail closed。
- 激活唯一 ACTIVE：GOV-ARCH-009（ADR-035）。已完成 lib/session.ts、14 个 Calendar session consumers、AccountMenu/logout client、SSO/Calendar role 与 SSO AuthSession/ApplicationSession 边界的源码证据审查。
- 设计边界：共享 identity DTO 仅 SubjectId；SSO AuthSession ID、Cookie、device ID、credentialVersion、deviceOwnerId、Calendar USER/ADMIN role 均不跨 SDK 暴露。Calendar app-owned ApplicationSession 与 role 留待 Batch 4。
- 实现包括 contracts identity/account/logout schemas；SDK 显式 ./server / ./browser exports；注入式 identity provider 与 generic authorization provider seam；SSO-owned root compatibility adapter；现有 logout client 复用严格 SDK browser parser；新增 unit tests；更新 package dependency/lockfile、Manifest、blueprint、matrix、ADR、decision register 与 document registry。
- 不新增 API Route Handler / HTTP method / audit event / operation key；不改变 logout route、Cookie、OIDC/token 方案或数据库/Drizzle；不移动 SSO/Calendar business source；不声称本地测试或本地数据库执行。
- 当前提交等待精确 Push CI 与 PR Shared CI。通过后唯一下一项为 GOV-ARCH-010（Batch 3 SSO app ownership migration）；失败则修复 GOV-ARCH-009，不激活下一项。PR #72 保持 Open / Draft / Unmerged。


- 包内核对补正：首次 Manifest 汇总遗漏同一工作包新增的 ADR-035 文档路径。未改写历史；在同一 GOV-ARCH-009 范围内追加一次受控校正提交，将 Manifest 与实际 Git tree 统一为 499 tracked blobs（root-tooling 189、sso 132、calendar 160、platform-shared 18），0 REVIEW_REQUIRED。该修正不增加工作包范围或新 ACTIVE 项。

- G3 首轮失败后的同包修正：精确 PR Shared CI Run 52783497495 / Job 163378165709 在 Monorepo boundary gate 报告 Manifest 漏记 ADR-035、logout-client 缺少 client-entry 标记、server test 导入 browser export、browser SDK 未从 contracts/browser 显式入口导入。未降低门禁；按运行时边界修正并拆分 server/browser 测试入口。当前 Manifest 应为 501 tracked blobs、0 REVIEW_REQUIRED（platform-shared 19、root-tooling 190、sso 132、calendar 160）。本次修正仍属于 GOV-ARCH-009，不另开 ACTIVE。

- Typecheck correction within GOV-ARCH-009: PR Shared CI Run 52784128625 / Job 163380335078 passed document governance, lifecycle, traceability, single-active, transaction-network, test mapping, WP0 and G3 boundary/100%-coverage gates; Typecheck then failed on stale browser helper references in the now server-only test file. Browser helper assertions are already covered by the separate use-client browser test; remove only the stale server-test references. No SDK runtime/contract behavior changes. The corrected commit must pass exact Push and PR Shared CI before GOV-ARCH-009 can close.

- OPAQUE HTTP integration failure reproduced on retry: PR Shared CI Run 52784480171 attempt 2 / Job 163384830896 again returned HTTP 500 for recovery-start at test line 591; unit tests 153/153 and core integration tests 295/295 passed. Since the route response body and Next.js dev-server output were not included in the failing assertion, add a diagnostic assertion message and rerun. No route/runtime implementation changes or test skips.

- OPAQUE HTTP failure root cause identified from the diagnostic run (PR Shared CI Run 52786176474 / Job 163387383562): Next/Turbopack could not resolve ./identity.js from the new packages/sso-contracts/src/browser.ts entry, causing root-layout compilation failure and HTTP 500 before the recovery route ran. All 153 unit tests and 295 core integration tests passed. Correct only the new contracts entry re-export to extensionless relative source resolution; no OPAQUE route, DB or recovery business logic changes.


## 2026-12-30 — GOV-ARCH-009 Batch 2 exact CI closeout

- GOV-ARCH-009 implementation SHA ea396bf63bce0d00edfaee09c4dddb5139da65dc passed Push workflow Run 52787135712 (branch/PR deduplication check success; duplicate Shared CI skipped by design) and exact PR Shared CI Run 52787144859 / Job 163390680178: **46/46 steps successful, zero failed**. The job passed the G3 package/import/browser/server/change-impact boundaries, Typecheck, Drizzle lifecycle/shared-pool/empty-baseline/deploy-idempotency, AuthAuditEvent ACL and cleanup, static DB policy, no-physical-FK/no-user-trigger checks, unit and PostgreSQL integration suites, isolated OPAQUE HTTP suite, and Next.js production build.
- Exact test evidence in Job 163390680178: unit tests **153/153**; PostgreSQL integration tests **295/295**; isolated OPAQUE login HTTP test **1/1**; other package-scoped suites **14/14, 40/40, 14/14, 18/18, 58/58, 18/18**. The OPAQUE login test passed after correcting the Turbopack source-resolution issue described below. No tests were skipped or weakened to obtain this result.
- Root cause of the two earlier OPAQUE HTTP 500 attempts was not OPAQUE or PostgreSQL behavior: Next/Turbopack could not resolve the new ./identity.js re-export in packages/sso-contracts/src/browser.ts, which broke root-layout compilation before the recovery route executed. The final correction uses extensionless relative source imports in the new contracts browser/root entrypoints. The diagnostic assertion remains in the test; no OPAQUE route, recovery semantics, audit behavior, Cookie contract or DB logic changed.
- Delivered boundary: shared identity DTO exposes only SubjectId; browser account DTO only email/nickname/hasAvatar; explicit SDK ./server and ./browser exports; injected identity/authorization providers with fail-closed missing-provider behavior and no default ALLOW; SSO-owned compatibility adapter maps the legacy session resolver to SubjectId; existing logout client uses the strict browser parser. Calendar USER/ADMIN and ApplicationSession remain Calendar-owned for Batch 4.
- No new Route Handler/HTTP method/session API/audit event/operation key; no OIDC/PDP/PEP runtime; no SSO/Calendar business source or database ownership migration; no new third-party dependency; no local DB or local test execution claimed.
- Canonical Manifest matches the exact tracked tree: **501 tracked blobs**, owner counts root-tooling=190 / sso=132 / calendar=160 / platform-shared=19, **0 REVIEW_REQUIRED**.
- GOV-ARCH-009 is **CLOSED**. Stage 1 G4 remains IN_PROGRESS. GOV-ARCH-005 Batch 0 and GOV-ARCH-008 Batch 1 remain CLOSED. GOV-API-001 remains CLOSED: 31 Route Handler files / 39 unique HTTP methods, **39/39 FULLY_ACCEPTED**, 44 audit-failure branches CI_VERIFIED. PR #72 remains Open / Draft / Unmerged.
- No work item is active between packages. The next candidate is GOV-ARCH-010 — Stage 1 G4 Batch 3 SSO app ownership migration. Activate it only after this closeout documentation commit passes its exact Push and PR Shared CI; Calendar ownership migration remains later and must not run in parallel.

## 2026-12-31 — GOV-ARCH-010 SSO ownership migration entry audit (BLOCKED)

- GOV-ARCH-009 closeout was verified before opening this item: implementation SHA `ea396bf63bce0d00edfaee09c4dddb5139da65dc`, PR Shared CI Run `52787144859` / Job `163390680178` 46/46; closeout documentation SHA `b321db869b816b4f072853816607bf978f6b86d8`, PR Shared CI Run `52789015107` / Job `163397087735` 46/46. PR #72 remains Open / Draft / Unmerged.
- GOV-ARCH-010 is the sole ACTIVE work item, but implementation is BLOCKED pending an approved SSO-to-Calendar session boundary and migration order. This is a source-evidence finding, not a test failure.
- Current Calendar page/API consumers still depend on `lib/session.ts` / `getCurrentAuthSessionContext`. The consumed context includes `user.id`, Calendar-owned `user.role`, `sessionId`, and `deviceId`. The G4 inventory maps these assets to SSO ownership; the Calendar call sites cannot be redirected to the SDK as currently approved because SDK identity is intentionally limited to immutable `SubjectId`.
- GOV-ARCH-009 browser/server SDK contract intentionally excludes SSO AuthSession IDs, cookies/tokens, device IDs, credentialVersion and app roles. Calendar-owned `ApplicationSession` is not yet implemented. Moving `lib/session.ts` or its persistence dependencies now would either break Calendar authorization/audit context or require forbidden cross-app imports/shared DB/session internals.
- The Drizzle runtime is still a single root `pg.Pool` + Drizzle instance over the aggregate SSO/Calendar schema. `lib/db/schema/index.ts` aggregates both domains; the seven schema modules and one Drizzle migration stream remain authoritative. Moving only SSO schema/runtime while preserving Calendar access has no currently approved package boundary. G4 explicitly defers physical DB separation; Stage 6/7 own that later split.
- `apps/sso/package.json` is currently only a minimal private workspace manifest; no app runtime, app-local DB schema/config or independently runnable SSO entrypoint exists yet. The 501-entry Manifest maps SSO-owned source assets to `apps/sso`, but a target path is not proof that all consumers and runtime boundaries are ready to move.
- No route, API method, cookie, session endpoint, audit event, operation key, database schema, migration or runtime source was changed. No source move was attempted. Manifest remains 501 tracked blobs / 0 REVIEW_REQUIRED because this is an evidence-only blocked entry audit.
- Safe continuation requires an explicit architecture resolution: define and approve the SSO identity exchange + Calendar-owned ApplicationSession establishment contract and its G0–G3 security/test/route/audit impacts before either ownership move; or formally revise the G4 batch dependency so SSO ownership migration is deferred until that boundary exists. Do not assume OIDC/session endpoint details, token/cookie scheme, or cross-database protocol.


## 2026-12-31 — GOV-ARCH-010 OIDC / Calendar ApplicationSession G0–G3 design proposal

- Previous documentation commit `6d9f527052af669ce65e534769dc32426df15ca7` was verified: Push Run `52791948586` success; exact PR Shared CI Run `52791955455` / Job `163407224122` success, **46/46 steps, 0 failed**. This closes CI for the blocked-entry evidence commit; it does not remove the architecture blocker.
- User confirmed the execution order: complete the SSO identity exchange + Calendar-owned ApplicationSession G0–G3 admission design before SSO ownership source migration.
- Added ADR-036 as a PROPOSED design, not an approved implementation specification. It derives the core flow from already approved OIDC Authorization Code + PKCE S256 / confidential BFF / host-only app session / SSO-vs-app session separation.
- Proposed Calendar login uses OIDC code flow, server-held state/nonce/PKCE, server-side token exchange and strict ID Token validation. No custom session-context API is proposed. Calendar creates its own opaque ApplicationSession and stores only a hash of its bearer; SDK identity remains SubjectId-only.
- Proposed precise SSO-session revocation uses a per-client opaque OIDC `sid` that is explicitly not the internal SSO AuthSession DB ID, plus OIDC Back-Channel Logout. The sid is protocol-only and is not added to shared SDK/browser contracts.
- Calendar `USER | ADMIN` is extracted as Calendar-owned role data before removing the legacy SSO User.role dependency; no role enters ID Token/ApplicationSession/SDK. SSO AuthDevice IDs are not copied; existing deviceId consumers require per-callsite disposition.
- SSO auth/token/revocation audit remains SSO-owned. Calendar ApplicationSession state and its audit Outbox must commit atomically; GOV-AUDIT-002 Outbox runtime is not yet accepted and remains an implementation prerequisite. External OIDC HTTP calls stay outside DB transactions.
- New OIDC/Calendar routes, methods, Operation Catalog entries and audit operation keys are not implemented or enumerated in this proposal. GOV-API-001 remains CLOSED at 39/39 FULLY_ACCEPTED; future new methods must be separately inventoried and accepted.
- G0 detail is pending user approval; G1/G2 proposal documents and impact mapping are drafted; G3 gates are specified but not implemented. No runtime/source/route/schema/migration/cookie changes were made. GOV-ARCH-010 remains the sole ACTIVE / BLOCKED item; PR #72 remains Open / Draft / Unmerged.


- GOV-ARCH-010 ADR-036 proposal first CI attempt: Push Run `52794465046` success; PR Shared CI Run `52794474670` / Job `163415926246` failed only at the G3 asset ownership boundary because `source.trackedBlobCount` remained 501 after adding ADR-036, while the tracked tree and manifest summary were 502. All other completed steps passed, including document registry, traceability, Drizzle/PostgreSQL tests and production build. Corrected the manifest source count to 502; no policy relaxation or source/runtime change.


## 2026-12-31 — GOV-ARCH-010 ADR-036 core architecture approval and G0–G3 admission closeout

- Exact ADR-036 design commit: `d10b86fb517e26caf1b548491a6cf6d10980a0db`; Push Run `52794789527` success; PR Shared CI Run `52794798213` / Job `163417037597` success, **46/46 steps, 0 failed**.
- User explicitly approved the ADR-036 core architecture: OIDC Authorization Code + PKCE S256 with confidential BFF; independent opaque OIDC `sid` plus OIDC Back-Channel Logout as the precise Calendar ApplicationSession revocation channel; Calendar-owned ApplicationSession and Calendar-owned `USER | ADMIN` role data; strict separation from SSO AuthSession, device and credential internals; no custom session-context endpoint.
- Updated ADR-036 from PROPOSED to APPROVED; updated the unique document registry, platform decision register, G4 blueprint, central traceability matrix and this execution ledger. No parallel tracking system was created.
- G0 COMPLETE / APPROVED for core architecture. G1 COMPLETE / DOCUMENTED. G2 COMPLETE / MAPPED. G3 DESIGN_COMPLETE with explicit positive/negative automated gate matrix in blueprint §127.4; runtime HTTP/E2E/database tests remain mandatory in the corresponding implementation package and are not claimed as passed by this documentation CI.
- Deferred parameters remain explicit: confidential client authentication method; OIDC/code/transaction/logout TTLs and clock skew; exact Cookie naming/SameSite/deployment configuration; ApplicationSession and role-binding schemas/provisioning; back-channel retry/dead-letter/recovery thresholds; exact future OIDC routes/methods/operation keys/audit events; JWKS/key rotation/cache parameters. These must be frozen in the appropriate implementation package before coding; no defaults inferred.
- G4 architecture blocker is resolved. GOV-ARCH-010 remains the sole ACTIVE work item; next is complete source-evidence review and SSO ownership migration preparation. Do not remove the old Calendar session resolver until Calendar OIDC callback, Calendar-owned ApplicationSession, role mapping, local logout and Back-Channel Logout adapter are implemented and accepted.
- Current Manifest: 502 tracked blobs / 0 REVIEW_REQUIRED. GOV-API-001 remains CLOSED at 39/39 FULLY_ACCEPTED and 44 audit-failure branches CI_VERIFIED. PR #72 remains Open / Draft / Unmerged.


- Approval-registration documentation CI attempt: commit `b4d1c827760d0145e7d513e882c607377f82c271` Push Run `52881884333` succeeded; PR Shared CI Run `52881889918` / Job `163712370043` failed at `Validate document lifecycle registry` because the registry checker intentionally permits only AUTHORITATIVE / ACTIVE / HISTORICAL_SUPERSEDED / EXECUTION_LEDGER and does not define APPROVED as a lifecycle status. ADR decision approval is recorded separately in the platform decision register and ADR body; corrected the document lifecycle classification to AUTHORITATIVE without changing the approved decision or relaxing the checker.


## 2026-12-31 — GOV-ARCH-010 SSO session resolver consumer source audit

- Audited direct imports/calls against branch SHA ddc0f42a92997d6c00d2b7349ccf1af040d33bb9. Exact inventory: **28 page/API modules** (6 pages + 22 API Route Handlers) and 2 infrastructure call sites (app/layout.tsx, lib/security/sso-sdk-compat.ts). ADR-036's earlier 14-entry estimate is superseded; the complete path inventory is in ADR-036 §9.
- Field-level evidence: Calendar pages/API consume Subject identity and Calendar USER | ADMIN role; Calendar audit calls pass current sessionId and deviceId; account device surfaces use deviceOwnerId; device-enrollment endpoints require credentialVersion. SSO login/OPAQUE registration/logout routes invoke session issue/revoke operations.
- lib/session.ts is not a movable leaf: it imports the aggregate root Drizzle client and AuthSession/User/UserCredential/AuthDevice schema, validates credential version, owns the current SSO cookie and writes/revokes SSO audit/session state. The root DB schema/client remains shared across SSO and Calendar at this G4 boundary.
- Disposition: evidence review complete for the direct session-resolver consumer surface; no source move, endpoint, cookie, schema, migration, DB topology or runtime behavior change. Calendar adapter and role mapping must be implemented and accepted before deleting the legacy resolver. No cross-app private imports or hidden root compatibility bypass may be introduced.
- GOV-ARCH-010 remains the sole ACTIVE item. Stage 1 G4 remains IN_PROGRESS; Stages 2–10 remain NOT_STARTED. GOV-API-001 remains CLOSED at 39/39 FULLY_ACCEPTED, 44 audit-failure branches CI_VERIFIED. Manifest remains 502 tracked blobs / 0 REVIEW_REQUIRED. PR #72 remains Open / Draft / Unmerged.
- The exact source-audit documentation commit must pass its own Push CI and PR Shared CI before selecting or activating any subsequent work item. No local DB or local test execution is claimed.


## 2026-12-31 — GOV-ARCH-010 documentation CI correction

- Source-audit documentation commit b3adba758b174e62843a7fdafc9eeaf7a5dbd8af failed exact PR Shared CI Run 52883508135 / Job 163717741749 at Validate document lifecycle registry.
- Failure was a missing lifecycle registry declaration for the newly added ADR-036 document; governance document scan passed, and failure occurred before later test/build gates. No source/runtime/test failure was reported.
- Corrective disposition: register ADR-036 as AUTHORITATIVE in the existing DOCUMENT-STATUS-REGISTRY.json; retain the approved ADR and evidence scope unchanged. No checker relaxation or new lifecycle status is introduced.
- This is a CI repair within the same GOV-ARCH-010 documentation package. The corrective commit must pass its own exact PR Shared CI before the work package proceeds.


- Follow-up PR Shared CI Run `52885819335` / Job `163725561003` failed at `Enforce monorepo package/import/browser/server/change-impact boundaries`. The checker reported both Manifest `source.trackedBlobCount` and `summary.trackedBlobCount` mismatched with exact `git ls-files`, and the new ADR-036 path missing from the Manifest. All preceding governance checks, including document lifecycle and traceability, passed; later typecheck/database/build gates were skipped due to fail-fast.
- Exact Git tree for commit `32c449f66a7a02a28bc7b685729d0e0a6735322e` contains 494 tracked blobs. The earlier 502 figure in the status narrative did not match this exact CI checkout and is superseded for this branch snapshot. Corrective action: add ADR-036 as a root-tooling/documentation ownership entry, set both Manifest trackedBlobCount fields to 494, and increment root-tooling from 187 to 188. No source/runtime ownership, package boundary, or checker policy is changed.


## 2026-12-31 — GOV-ARCH-010 complete SSO asset source/import audit

- Exact audit baseline: `022a7c72267d021f071017ce00fccc918fac7f42`; reviewed all 131 SSO-owned Manifest assets, including pages, 22 Route Handler files, components, schemas, security services, maintenance scripts, tests and the SSO workspace manifest.
- Findings and detailed import/ownership evidence are recorded in G4 Blueprint §129. Nine Manifest assets now declare `splitRequired=true`; Manifest remains 494 entries / 0 REVIEW_REQUIRED.
- Confirmed cross-domain blockers: Calendar role in User/AuthUser/login/register; CalendarSettings writes during SSO registration and admin seed; Calendar safe-redirect schema imported by SSO pages; combined 39-operation audit catalog; shared root aggregate Drizzle runtime/schema; no independently runnable SSO app runtime.
- Exact preceding commit `022a7c72267d021f071017ce00fccc918fac7f42` passed PR Shared CI Run `52887051370` / Job `163729690327` (46/46) and Push Run `52887043158` success.
- Current source movement remains BLOCKED pending explicit DB runtime/package boundary selection. Options and consequences are recorded in Blueprint §129.5; do not create a sixth package, cross-import app-private modules, split physical databases/migration histories, or move source before approval.
- GOV-ARCH-010 remains the sole ACTIVE item; Stage 1 G4 IN_PROGRESS; Stages 2–10 NOT_STARTED. GOV-API-001 CLOSED at 39/39 methods and 44 CI-verified audit-failure branches. PR #72 remains Open / Draft / Unmerged. No local DB or local tests are claimed.


## 2026-12-31 — GOV-ARCH-010 方案 B 批准与 G3 门禁准入（文档冻结）

- 用户明确批准 ADR-037 方案 B：`apps/sso` 与 `apps/calendar` 分别拥有 schema-scoped Drizzle runtime clients；过渡期连接同一物理 PostgreSQL；保留唯一根级 Drizzle Kit configuration、migration output、journal/history 与 command path；不新增第六 package、不允许跨 app 私有导入；Stage 6/7 再拆物理数据库、credentials 与 migration history。
- 本次将决策登记为 ADR-037，并同步 G4 Blueprint §130、G3 boundary gates §6、Manifest、Platform Decision Register、Document Status Registry、中央追踪矩阵与本台账。Manifest 更新为 495 tracked blobs / 0 REVIEW_REQUIRED（root-tooling 189 / SSO 131 / Calendar 160 / platform-shared 15）。
- 明确 schema-scoped 指 Drizzle schema object ownership，不推断 PostgreSQL namespace/table relocation；代码边界不等于数据库安全隔离。Pool/driver lifecycle、连接预算、数据库 grants/credentials 与 transaction injection 参数必须在实现包 G0/G1 冻结。
- 当前跨域注册事务写入 CalendarSettings 的一致性/补偿方案仍是迁移前置；不得静默改成异步最终一致或丢失现有注册 API、audit rollback 语义。seed-admin 需由根维护编排分别调用域 owner provisioning。
- G0 APPROVED；G1 DOCUMENTATION IN PROGRESS（本次提交 CI 后确认）；G2 MAPPED；G3 gate design COMPLETE / automation and CI verification PENDING；G4 source/runtime implementation NOT STARTED。旧 session resolver、HTTP routes、schemas、migrations、cookies 与 runtime behavior 均未更改。
- Predecessor commit `b85c8c77f4c61c000253823134a87bf6b491dc1a` exact PR Shared CI Run `52889169613` completed success. Current PR #72 remains Open / Draft / Unmerged. GOV-API-001 remains CLOSED at 39/39 FULLY_ACCEPTED and 44 CI_VERIFIED audit-failure branches. No local database or local tests are claimed.


## 2026-12-31 — GOV-ARCH-010 ADR-037 静态 G3 门禁实现（精确 CI 待验收）

- PR #72 的方案 B 文档提交 \`5a9de74c2100c24eaf2b07c52d3c373cab37b2eb\` 已通过 PR Shared CI Run \`52892012324\`（40 个主要步骤全部成功）；PR #72 仍 Open / Draft / Unmerged。
- 在同一 GOV-ARCH-010 工作项内实现 ADR-037 静态 G3 门禁：唯一根级 Drizzle Kit config / output / migration commands；单一 config 同时发现当前 root transitional schema 与未来 SSO、Calendar app-owned schema source trees；app package 不得拥有独立 drizzle-kit/migration commands；app TS/JS AST imports 不得回流 root aggregate DB client/schema 或跨 app 私有源码。
- 新增纯策略模块与正/负 fixtures，要求 100% line / branch / function coverage；接入现有 Shared CI reusable workflow，未创建新 workflow 或 package。
- 当前真实仓库仍处于 pre-cutover：唯一 root aggregate DB runtime 保持现状；本次没有创建 app runtime client、移动业务源码、修改 schema SQL、生成 migration 或改变业务事务。schema discovery glob 只是让唯一根级 migration authority 预先覆盖两个目标 app-owned schema trees。
- 静态 gate 不替代 pool budget/lifecycle、transaction injection、app-specific transaction-bound test rollback、cross-domain registration/seed consistency 与 audit rollback 的真实 G4 PostgreSQL/HTTP 验收；这些仍是下一步迁移前置。不得提前进入 SSO source/runtime migration。
- Manifest 与 Git tree 目标为 498 tracked blobs / 0 REVIEW_REQUIRED（root-tooling 192 / SSO 131 / Calendar 160 / platform-shared 15）；本提交精确 PR Shared CI 待验收。无本地数据库或本地测试执行声明。
- GOV-ARCH-010 仍是唯一 ACTIVE；GOV-API-001 CLOSED：39/39 HTTP methods FULLY_ACCEPTED、44 audit-failure branches CI_VERIFIED。PR #72 保持 Open / Draft / Unmerged。


- G3 首轮 Shared CI Run \`52896824151\` 在 ADR-037 策略模块分支覆盖率 98.08% 处失败；补齐 malformed config/output inventory 与 absent app-manifest fixtures 后，第二轮 Run \`52897042642\` 的新 checker 与 100% coverage gates 均通过。该轮随后在既有 audit operation catalog gate 失败：新增的两个只读维护检查脚本尚未登记。现已将它们按 repository-validation/read-only 追加到现有 maintenanceScripts 清单，并同步 G3 规范；没有增加 audit operationKey 或降低既有门禁。


## 2026-12-31 — GOV-ARCH-010 ADR-037 静态 G3 门禁通过与跨域注册合同审查

- 最新前置提交 b4f3106252fdce1eaa1c3f8f841a6ee3244f29bd 的 Push CI Run 52897454313 success；PR Shared CI Run 52897460168 / Job 163763924491 success，48/48 steps，Unit and PostgreSQL integration tests、Next.js production build 均通过。分支 HEAD 与 PR #72 head 一致；PR #72 仍 Open / Draft / Unmerged。
- ADR-037 静态 migration-authority / app DB import checker、正负 fixtures、100% 策略覆盖率门禁与 Shared CI 集成正式 CI_VERIFIED。该结果不代表 app-scoped runtime clients 已创建，也不代表 runtime/pool/transaction/test rollback 验收完成。
- 对注册路径完成定点源码证据复核：实际 HTTP route、SSO account-registration service、User/CalendarSettings schema、audit catalog、seed-admin、实际 HTTP integration assertions 与 rollback integration helper。现状为一个事务写 SSO User + CalendarSettings + USER_REGISTERED audit；audit failure 时 HTTP 500 且 User 不存在；成功不签发 session/cookie；duplicate email 返回相同通用 200。
- seed-admin 当前同一事务 upsert SSO User/ADMIN role 并创建 CalendarSettings；需改为根 orchestration 分别调用 SSO identity owner 与 Calendar ADMIN/settings owner，失败非零退出、重跑幂等。
- 将“同步、可恢复 saga”记录为 ADR-037 §8 / G4 Blueprint §130.6 的 G0 proposal：SSO RegistrationIntent 预留稳定 subjectId/email/password hash/nickname；Calendar app transaction 幂等写默认 USER role、CalendarSettings 与 provisioning receipt；随后 SSO transaction 创建正式 User 并原子写入原 USER_REGISTERED audit；只有两域均成功才返回既有 HTTP 200。失败返回既有 500，pending intent 保留，同 subjectId 重试/reconciliation；不采用跨 app transaction、不异步提前成功、不做破坏 profile permanence 的补偿删除。seed-admin 使用同样的 app-owned public commands 顺序编排。
- 此方案尚未获用户批准，G0 保持 PROPOSED；不得创建 RegistrationIntent/receipt/role schema、修改注册路由、移动业务源码或改变事务语义。用户若要求跨域严格 all-or-nothing，必须先修订 ADR-037 批准受限 transaction coordinator 例外；不得暗中实现。
- 同步更新 ADR-037、G4 Blueprint、中央追踪矩阵与执行台账；Manifest 核验为 498 tracked blobs / 0 REVIEW_REQUIRED，owner counts root-tooling=192 / SSO=131 / Calendar=160 / platform-shared=15，无路径/owner 变化，故无需修改 Manifest。未修改 Operation Catalog、operationKey、HTTP method、audit event、workspace package、DB schema/migration/runtime。
- GOV-ARCH-010 仍是唯一 ACTIVE；Stage 1 G4 IN_PROGRESS。GOV-API-001 CLOSED：39/39 HTTP methods FULLY_ACCEPTED，44 audit-failure branches CI_VERIFIED。PR #72 保持 Open / Draft / Unmerged。无本地 DB 或本地测试执行声明。


## 2026-12-31 — GOV-ARCH-010 registration/provisioning saga G0 approval

- 用户明确批准 ADR-037 §8 的同步、可恢复 registration/provisioning saga；G0 COMPLETE。批准合同：SSO-owned RegistrationIntent 先预留稳定 subjectId 与必要身份资料；Calendar public command 在 Calendar-owned transaction 中幂等建立默认 USER role binding、CalendarSettings 与 provisioning receipt；随后 SSO-owned transaction 创建正式 User、写入既有 USER_REGISTERED / SUCCESS audit 并完成 intent。只有两域命令均成功才返回现有通用 HTTP 200；失败维持既有 HTTP 500、无 session/cookie 语义。pending retry/reconciliation 复用同一 subjectId；seed-admin 由 root orchestration 顺序调用两个域 owner commands。
- 明确不批准跨 app Drizzle transaction、异步提前成功、跨域私有 DB/schema/service import、补偿性删除 profile，或数据库层 strict all-or-nothing coordinator。后者若未来需要，必须另行修订 ADR-037 并取得明确批准。
- 本次同步更新 ADR-037 §7–§8、G4 Blueprint §130.5–§130.6、G3 boundary specification §6.5、Platform Decision Register、中央 traceability matrix 与本台账。Manifest 核验仍为 498 tracked blobs / 0 REVIEW_REQUIRED（root-tooling 192 / SSO 131 / Calendar 160 / platform-shared 15）；无路径/owner 变化，故不改 Manifest 或 Document Status Registry。
- 批准决策文档基线提交 `032db891337d2ae9258b379a08d44b363d6b5f16` 的 PR Shared CI Run `52904915594` completed success；Typecheck、PostgreSQL integration tests、Next.js production build 与治理门禁均通过。该 CI 验证的是文档/既有代码基线，不代表 saga runtime 已实现或验收。
- G1 尚待冻结 RegistrationIntent 敏感字段保护、pending retention/expiry、重试身份校验、reconciliation 权限/审计与操作手册；G2 尚待完整枚举 SSO User writers、email normalization/uniqueness/concurrency、seed-admin 竞争及 login/OPAQUE/session consumers；G3 saga-specific positive/negative automation 与 100% coverage 尚未实现。不得在 G1/G2/G3 准入完成前创建 intent/receipt/role schema、改 route/transaction 或移动业务源码。
- GOV-ARCH-010 仍为唯一 ACTIVE，Stage 1 G4 IN_PROGRESS；GOV-API-001 CLOSED：39/39 HTTP methods FULLY_ACCEPTED，44 audit-failure branches CI_VERIFIED。Manifest 498/0 REVIEW_REQUIRED。PR #72 仍 Open / Draft / Unmerged。未运行本地 DB 或本地测试；本次未修改 Operation Catalog、operationKey、HTTP method、audit event、workspace package、DB schema/migration/runtime。


## 2026-12-31 — GOV-ARCH-010 saga G1 security/lifecycle contract frozen

- PR Shared CI for predecessor 9ef5a1db5709e5bf8cc36e5ce74815ff7daa56ed completed success: Run 52905732579, Job 163790966021, 48/48 steps, 0 failures; includes Typecheck, PostgreSQL integration tests, ACL/trigger cleanup and Next.js production build. Push Run 52905727018 success. PR #72 remains Open / Draft / Unmerged.
- G1 is DOCUMENTED / COMPLETE. ADR-037 §8.6 and G4 Blueprint §130.7 freeze RegistrationIntent as a non-authenticating SSO-only reservation; minimum sensitive fields; existing password KDF/verifier; Calendar receives no email/passwordHash/nickname; 24-hour public retry window; transition to RECOVERY_REQUIRED without auto-delete or reservation release; terminal COMPLETED/ABANDONED erasure and 30-day minimal tombstone; Calendar-owned closeProvisioningReservation fence; trusted SSH/CI reconciliation identity; dry-run by default; explicit apply/change approval; independent append-only control-plane audit sink; fail-closed behavior; strict audit metadata allowlist and operations manual.
- The 24-hour window is not a storage TTL. Pending reservations remain held until successful completion or Calendar confirms a terminal ABANDONED fence; no cross-app SQL/transaction/compensating delete. Completed User + USER_REGISTERED remain one SSO transaction; audit is permanently retained. Exact email reservation constraint/lock/lease implementation is deliberately deferred to G2 writer/consumer inventory.
- Planned reconciliation command reconcile-registration-provisioning.ts and operation key maintenance.registration.reconcile are documented in maintenance-operation-inventory only; no script/catalog entry exists yet. Catalog parity must remain strict and the catalog row is added only with implementation.
- Updated ADR-037, G4 Blueprint, G3 boundary gate status, Platform Decision Register, central traceability matrix, execution ledger and maintenance operation inventory. No Manifest path/owner changes; Manifest remains 498 blobs / 0 REVIEW_REQUIRED (root-tooling 192 / SSO 131 / Calendar 160 / platform-shared 15).
- No schema, migration, runtime client, route, seed-admin, audit event implementation, operation catalog entry, workspace package or business source was changed. No local DB or local tests were run.
- GOV-ARCH-010 remains the sole ACTIVE item; Stage 1 G4 IN_PROGRESS. GOV-API-001 CLOSED: 39/39 HTTP methods FULLY_ACCEPTED and 44 audit-failure branches CI_VERIFIED. Current next substep is G2 complete SSO identity writer/email uniqueness/concurrency/seed-admin/login/OPAQUE/session consumer inventory; G3 saga-specific gates follow. PR #72 remains Open / Draft / Unmerged.


## 2026-12-31 — GOV-ARCH-010 saga G2 identity writer / consumer inventory frozen

- G1 commit `cf24429fefcb95e6871d5d7538e8acc54b9ca9af` 的 PR Shared CI Run `52913459210` / Job `163816187335` success；PR head 与 branch HEAD 一致，PR #72 仍 Open / Draft / Unmerged。
- 完成 G2 源码证据盘点：生产身份创建者为 register route/account-registration service 与 seed-admin；OPAQUE test account fixture 有严格本机测试库保护；profile/avatar 是非身份字段更新；password change/reset 与 OPAQUE recovery 是凭据变更路径。
- 明确现有并发缺口：User.email unique index 只能约束 User 表；未来 RegistrationIntent active-email index 不能单独约束 User 与 intent 跨表唯一。seed-admin 当前冲突时覆盖 passwordHash 并提升 ADMIN，必须与注册预留共用仲裁协议并在 active intent 存在时 fail closed。
- 冻结 canonical email normalizer（trim + lowercase，254 字符）、PostgreSQL transaction-scoped advisory lock、User/active intent 各自 unique constraints、email → intent → User → UserCredential → dependent auth state 锁序、leaseEpoch/token/expiry fencing 与 DB-clock recovery scanner。详细合同见 ADR-037 §8.7 / Blueprint §130.8。
- 认证消费者盘点覆盖 legacy/OPAQUE login、Session resolution/issuance、password reset/change、OPAQUE enrollment/recovery、Calendar protected API 与 account/device surfaces；正式 User 是唯一可登录 principal。
- 本次只更新 ADR、G4 Blueprint、G3 gates、中央追踪矩阵、决策登记册、执行台账与维护操作库存；无 schema/migration/runtime/API/audit catalog/Manifest 变更；未运行本地 DB 或本地测试。
- G2 设计/证据范围 COMPLETE；G3 saga 自动化门禁与 pool/transaction/test rollback runtime admission 仍待完成。GOV-ARCH-010 继续是唯一 ACTIVE；Stage 1 G4 IN_PROGRESS；GOV-API-001 CLOSED：39/39 methods FULLY_ACCEPTED，44 audit-failure branches CI_VERIFIED；PR #72 Open / Draft / Unmerged。


## 2026-12-31 — GOV-ARCH-010 G3 saga policy gate boundary freeze

- G2 收口 SHA `4826a76e67da2b08a191c588e4b01df3d1aa89be` 的 PR Shared CI Run `52917070328` 与 Push CI Run `52917065374` 均 success；PR #72 Open / Draft / Unmerged。
- G3 工作包将 saga pre-runtime static policy contract automation 与 G4 runtime acceptance 明确分离。G3 仅验证 ADR/G3 gates/Blueprint 的权威合同完整性与状态边界；不得将静态合同检查描述为 PostgreSQL/runtime 证明。
- G4 保留真实 schema/unique constraints/advisory-lock SQL、独立连接注册/seed-admin race、lease CAS/stale worker fencing、Calendar ensure/close serialization、unknown receipt recovery、audit rollback、HTTP/DB postconditions、pool/transaction lifecycle、连接预算与逐用例 rollback。
- 当前 G3 实现包括纯策略合同验证、正/负向文档 fixtures、100% line/branch/function coverage，并复用现有 Shared CI；不新增 package/workflow/script/catalog entry，不修改业务源码、schema、migration、runtime 或 Manifest ownership。
- GOV-ARCH-010 仍为唯一 ACTIVE；Stage 1 G4 IN_PROGRESS；G1/G2 COMPLETE；G3 当前实施；GOV-API-001 CLOSED（39/39 HTTP methods FULLY_ACCEPTED，44 audit-failure branches CI_VERIFIED）；PR #72 Open / Draft / Unmerged。无本地 DB 或本地测试。


## 2026-12-31 — GOV-ARCH-010 G3 Shared CI Manifest remediation

- PR Shared CI Run `52926051354` / Job `163857306409` failed at the existing monorepo boundary gate before the new G3 policy coverage step. Exact errors: trackedBlobCount mismatch and two newly tracked G3 governance paths missing from `stage-1-g4-asset-ownership-manifest.json`.
- This is an asset registration omission, not a policy test failure. Both new files are classified root-tooling: policy module runtime=build; contract test runtime=test. No existing asset ownership changed.
- Manifest reconciled to 500 tracked blobs; owner counts root-tooling=194, sso=131, calendar=160, platform-shared=15; REVIEW_REQUIRED=0. The source snapshot is commit `48729db3578bcc0d50f140acf4a5293c5563f8ca`.
- G3 remains the sole ACTIVE substep. Push CI for `48729db` passed; PR Shared CI failed before G3 policy tests ran. This remediation commit must pass exact PR Shared CI before G3 can be accepted. No local DB or local tests were run.


## 2026-12-31 — GOV-ARCH-010 G3 audit script-inventory parity remediation

- PR Shared CI Run `52926466804` passed Manifest ownership validation, monorepo boundary policy, Drizzle ownership policy, and registration saga G3/G4 contract policy with 100% coverage. It then failed at the existing audit operation catalog parity gate because the newly added pure helper `scripts/lib/registration-saga-g3-contract-policy.mjs` is discovered by the strict all-`scripts/` inventory scan but absent from `maintenanceScripts`.
- The helper is not an operational maintenance command and must not receive an operator operation key. It is explicitly classified as `repository-validation`, `auditRequired=false`, `implementationStatus=read-only`, with its pure/no-runtime-side-effect rationale. The maintenance inventory document now clarifies this distinction.
- No API route, audit event, protected data access, maintenance behavior, schema, migration, or runtime code changed. Manifest tracked count remains 500 / REVIEW_REQUIRED=0.
- G3 remains the sole ACTIVE substep. This parity fix requires a fresh exact-head PR Shared CI; no G4 runtime work begins until it passes and runtime admission is separately completed. No local DB or local tests were run.


## 2026-12-31 — GOV-ARCH-010 app-scoped Drizzle pool budget approval and G3 contract update

- 用户明确批准 ADR-037 连接预算：SSO Drizzle pool max=3；Calendar Drizzle pool max=2；两个 runtime 同一 Node.js 进程共存时 aggregate max=5。单 app 进程分别不得超过 SSO 3 / Calendar 2；该预算为 per-process，不是跨副本数据库总预算，Stage 10 按实际进程数核算总连接数。
- 已将预算写入 ADR-037 §9、G3 boundary gates §7.4、G4 blueprint §130.10；G3 contract policy 要求三份权威文档都必须包含精确 allocation，负向测试删除任一文档条款时必须失败。
- 当前 G3 精确前置 HEAD `6d46f42332ec97f46be0182ef0ec25725c626ffe` 的 PR Shared CI Run `52927289926` 已通过；本次文档/策略更新仍待自身精确 SHA 的 Push/PR Shared CI。
- 当前唯一子步骤转为 pool / transaction / test rollback runtime admission。尚未创建 RegistrationIntent/Calendar receipt schema，未修改注册 route、seed-admin、业务事务或运行时源码；未运行本地数据库或本地测试。PR #72 继续 Open / Draft / Unmerged。
- Manifest 维持 500 tracked blobs / 0 REVIEW_REQUIRED，owner counts root-tooling=194 / SSO=131 / Calendar=160 / platform-shared=15；本次没有新增/删除 tracked paths。


## 2026-12-31 — GOV-ARCH-010 pool budget G3 negative-fixture correction

- PR Shared CI Run `52932710326` 在 registration saga G3 contract policy 测试失败；失败点为负向测试夹具仅使用单次 `replace()`，而 ADR/蓝图存在重复预算条款，未完全移除全部副本，导致预期缺失条款数与实际不符。
- 正向文档合同、其余治理门禁和本次预算配置均未显示冲突；该失败属于负向 fixture 的测试构造问题。将预算条款移除操作改为 `replaceAll()`，确保负向输入确实删除权威文档中的全部重复副本，并保持 12 个预期缺失断言。
- 本次仅修复测试夹具并记录 CI 失败原因；不改变批准的 SSO 3 / Calendar 2 / 同进程 aggregate 5 预算，不修改任何业务 runtime/schema/migration/route。修复提交的 Push / PR Shared CI 待验收。


## 2026-12-31 — GOV-ARCH-010 pool budget negative-fixture assertion correction

- 修复后的 PR Shared CI Run `52932957961` 仍在同一 G3 测试文件失败：批量更新期望数量时，第一次出现的 `errors.length === 3` 属于“缺失文档内容”测试，而不是“删除全部权威预算条款”测试；误将前者改成 12、后者仍保留 3。
- 已按测试用例边界修正：缺失文档内容仍期望 3 个错误；删除 ADR/G3 gate/Blueprint 中全部 9 个预算条款副本，加上原有 3 个负向条款，共期望 12 个错误。预算合同与实现边界不变。
- 本次仅修正测试断言归属；业务 runtime/schema/migration/route 未改变。新提交的精确 PR Shared CI 待验收。


## 2026-12-31 — GOV-ARCH-010 Calendar AuthAuditEvent transition exception decision

- 用户明确选择方案 B：Stage 1 G4 过渡期 SSO 与 Calendar 仍连接同一物理 PostgreSQL，Calendar owner 暂时直接向统一 `public."AuthAuditEvent"` 追加现有 Catalog 已登记的 Calendar 事件。
- 已将其限定为表级 raw-SQL capability：只允许显式限定表名、参数化 INSERT；不导入 SSO 私有 schema/client/service；不将 AuthAuditEvent 加入 Calendar schema projection 或重复定义；不使用 search_path/未限定 SQL。
- Calendar audit INSERT 必须与对应 Calendar 业务状态变更处于同一 transaction；审计失败回滚业务事务。现有 ACL、append-only、永久保留、metadata allowlist、operationKey 与事件名称均不改变。
- Stage 6/7 物理数据库分离必须退出直接写入，切换 Calendar-owned Outbox（与业务状态同事务）→ 受控 SSO audit receiver；覆盖幂等、重试、告警、死信/恢复和 fail-closed，不得无审计双写或延长例外。
- 已同步 ADR-037 §10、审计账本 §9.3、统一授权审计规范 §9.1、G4 blueprint §130.11、ADR-037 决策登记与中央追踪矩阵；Manifest 对相关文档及 Calendar audit writer 的责任说明同步更新。未修改业务源码、schema、route、migration、ACL 或 operation catalog。
- 本次仅为架构决策与 G3 静态合同更新；精确 Push/PR Shared CI 待验收。pool/transaction/test rollback runtime admission 仍是 GOV-ARCH-010 唯一当前实施子步骤；无本地 DB/测试执行。PR #72 保持 Open / Draft / Unmerged。


## 2026-12-31 — GOV-ARCH-010 G3 Calendar audit exit-clause negative-fixture correction

- PR Shared CI Run `52937568173` failed in `tests/registration-saga-g3-contract.test.mjs`, test `rejects missing authoritative clauses across all three documents`. The validator correctly reported the missing required ADR clause `必须移除 Calendar 对 \`AuthAuditEvent\` 的直接 INSERT`; the test incorrectly searched for a different Stage 6/7 sentence prefix that is not the authoritative wording in ADR-037 §10.
- Corrected only the negative-fixture error assertion to match the exact required clause reported by the validator. No architecture decision, audit transition exception, pool budget, business source, schema, migration, route, seed, or runtime behavior changed.
- The failure occurred before Typecheck, PostgreSQL tests, and build; those steps were skipped and remain unverified for this exact HEAD. Runtime admission remains blocked until a fresh exact-head PR Shared CI passes.
- GOV-ARCH-010 remains the sole ACTIVE item; Stage 1 G4 Batch 3 remains in progress. GOV-API-001 remains CLOSED (39/39 HTTP methods FULLY_ACCEPTED; 44 audit-failure branches CI_VERIFIED). Manifest remains 503 tracked blobs / 0 REVIEW_REQUIRED (root-tooling=197, SSO=131, Calendar=160, platform-shared=15). PR #72 remains Open / Draft / Unmerged. No local database or local tests were run.

## 2026-12-31 — GOV-ARCH-010 Legacy Calendar Role Compatibility approval

- 用户明确批准 ADR-036 §10：旧根目录单体消费者在迁移完成前，继续以现有 User.role 为唯一旧 Calendar role 事实来源；只能通过临时、明确标记的 root compatibility adapter 读取。
- 缺失、未知、不一致、读取失败或 adapter 不可用均 fail closed；不得默认 USER，不得放行 ADMIN；不得把 role 加入 SDK identity、OIDC claims、SSO app schema projection 或平台角色模型。
- 旧根聚合 runtime 不得与正式双 app pools 并存形成第三个 pool；不得让 Calendar runtime 越权读取 SSO 私有表。正式启用双 app runtime 前，旧消费者与基础设施调用点必须全部迁移并通过实际 HTTP、PostgreSQL、角色授权和撤销验收。
- ADR-036、ADR-037、Blueprint、Decision Register、中央矩阵与本台账已同步；Canonical Manifest 不变（无资产路径/owner 变化）。
- 本轮仅做文档冻结；未改业务源码、schema、migration、route 或 runtime；未运行本地 DB/测试。
- 当前唯一 ACTIVE：Stage 1 G4 / GOV-ARCH-010。下一子步骤：把兼容读取准入要求纳入现有 G3 自动化门禁设计，并完成既有 pool/transaction/rollback runtime admission；前置通过前不启动业务源码迁移。
- PR #72 继续 Open / Draft / Unmerged；本次提交后的 Push CI 与 PR Shared CI 以新 HEAD 的实际 run 为准。

## 2026-12-31 — GOV-ARCH-010 Legacy Calendar Role Compatibility Manifest correction

- PR Shared CI Run 52947482339 在既有 Monorepo boundary gate 阶段失败：新增的三个 G3 checker/policy/test 文件未登记到 Canonical Asset Ownership Manifest，导致 trackedBlobCount 与 git ls-files 不一致。
- 未降低门禁或豁免新文件；已将三个文件全部登记为 root-tooling（maintenance ×2、test ×1），同步 source/summary trackedBlobCount=503、owner counts root-tooling=197 / SSO=131 / Calendar=160 / platform-shared=15，REVIEW_REQUIRED 仍为 0。
- Manifest source commit / auditedHead 指向本次清单修正的父提交 `fb8a56b39f96cfc45cbedad8b23c9a3e523f0512`，明确表示本次资产审计输入快照；本次新提交纳入的 Manifest 自身仍作为 tracked blob 计数。
- 该 CI 在 Monorepo boundary gate 失败，后续新 role compatibility gate、Typecheck、PostgreSQL tests 和 build 均未执行；Push CI Run 52947474750 success。修正后需以新 HEAD 重跑完整 PR Shared CI。
- 当前唯一 ACTIVE 仍为 Stage 1 G4 / GOV-ARCH-010；当前子步骤为 Legacy Calendar Role Compatibility G3 admission contract 与既有 pool/transaction/test rollback admission。无业务 runtime/schema/migration/route 变更，无本地 DB/测试。
- GOV-API-001 CLOSED：39/39 HTTP methods FULLY_ACCEPTED，44 audit-failure branches CI_VERIFIED。PR #72 Open / Draft / Unmerged。

## 2026-12-31 — GOV-ARCH-010 Legacy Calendar Role Compatibility G3 CI_VERIFIED

- Legacy Calendar Role Compatibility G3 pre-runtime admission checker、纯策略模块、正/负向测试与 100% line/branch/function coverage 已接入既有 Shared CI；checker 与 policy module 已登记在 Operation Catalog maintenanceScripts，三个新增 tracked paths 已纳入 Canonical Manifest。
- 精确 HEAD `4de74f40fdc93350fb552412365e4fa1a318246d` 的 PR Shared CI Run `52948304015` success；Push CI Run `52948299371` success。G3 文档一致性检查、策略覆盖率、Typecheck、Drizzle lifecycle/baseline/deploy、PostgreSQL unit/integration tests、ACL/trigger cleanup 与 Next.js production build 全部通过。
- 本轮两次 CI 失败均已在同一工作项内修复：先补齐 Manifest 资产路径/计数，再按权威 G3 条款校准 checker 的精确文案匹配；未降低任何门禁。
- Canonical Manifest：503 tracked blobs / 0 REVIEW_REQUIRED；owner counts root-tooling=197 / SSO=131 / Calendar=160 / platform-shared=15。
- 本 G3 结果只证明静态合同及其测试通过；没有实现 root compatibility adapter、Calendar ApplicationSession、角色数据迁移、双 app pools、transaction injection 或 rollback harness。
- 当前唯一 ACTIVE 仍为 Stage 1 G4 / GOV-ARCH-010；下一子步骤收敛为 pool/transaction/test rollback runtime admission。业务 schema、route、seed-admin 和 source ownership migration 在该 runtime admission 完成前仍不得开始。
- GOV-API-001 CLOSED：39/39 HTTP methods FULLY_ACCEPTED，44 audit-failure branches CI_VERIFIED。PR #72 保持 Open / Draft / Unmerged；无本地 DB/测试。

## 2026-12-31 — GOV-ARCH-010 G3 clause-by-clause negative fixture and audit exception CI evidence

- Strengthened Legacy Calendar Role Compatibility policy tests so every required normative clause is removed independently and must produce its exact validator error; this now matches the G3 boundary gate's clause-by-clause negative-fixture requirement.
- Updated the G3 policy checker to require the verified state across the decision register, traceability matrix and Blueprint, preventing stale PENDING status from silently reappearing after acceptance.
- The same exact PR Shared CI Run `52948304015` passed the AuthAuditEvent PostgreSQL ownership/ACL static policy gate; the Calendar direct-append transition exception is now documented and static-policy CI_VERIFIED, but is not runtime-implemented.
- No business runtime, schema, migration, route, ACL, audit operation catalog semantics or database behavior changed.

## 2026-12-31 — GOV-ARCH-010 pool / transaction / rollback G1 contract freeze

- 本轮先完成上一精确 HEAD `ce51f78e64e6493f7e22c667455df1934db7b4ca` 的 CI closeout：Push Run `52949397631` success；PR Shared CI Run `52949404674` success。PR #72 保持 Open / Draft / Unmerged。
- 对源码作定点证据复核：`lib/db/client.ts` 仍是 root aggregate singleton pool；`tests/helpers/with-rollback-transaction.ts` 仍绑定 root `db`；两个 app package manifest 仍为空壳 workspace；app-owned runtime/schema entrypoints 尚不存在。若干服务支持 transaction injection，但不能据此认定全调用图已迁移。
- 在 ADR-037 §9.1、G4 Blueprint §130.10.1 与 G3 boundary gates §6.8 冻结 pool lifecycle、transaction injection、rollback helper 与 commit exception 合同。关键约束：固定 SSO 3 / Calendar 2 / 同进程合计 5；单 app 单进程单 pool；single-flight/immutable config/idempotent awaited close；不得自动重建或隐式 root fallback；事务 client 必须沿调用图显式传播；普通 DB test 默认逐例外层 transaction rollback；真实并发/commit/HTTP 例外必须登记并清理。
- 旧 root aggregate runtime 只作为限期 legacy runtime 存在；在旧消费者、Calendar ApplicationSession/role mapping/logout/back-channel 与 HTTP/DB/授权验收完成前，两个 app pools 仅允许隔离 CI/test 使用，不得与旧 root pool 一同启用生产业务流量，避免第三 pool。
- 本轮仅冻结 G1 合同与同步中央矩阵/决策登记/Blueprint/执行台账；没有实现 app pool、移动 schema/source、修改 route/seed-admin、创建 schema/migration 或更改 DB 行为。G3 static admission 尚待实现；G4 runtime acceptance 尚未开始。没有本地 DB 或本地测试声明。
- Canonical Manifest 不变：503 tracked blobs / 0 REVIEW_REQUIRED（root-tooling=197 / SSO=131 / Calendar=160 / platform-shared=15）；本次无新增/删除 tracked path。
- GOV-ARCH-010 仍为唯一 ACTIVE；GOV-API-001 CLOSED：39/39 HTTP methods FULLY_ACCEPTED，44 audit-failure branches CI_VERIFIED。下一步是 G3 pool lifecycle contract checker、逐条正负 fixtures 与 100% coverage，然后精确 Shared CI；通过后才开始 G4 runtime implementation。

## 2026-12-31 — GOV-ARCH-010 pool lifecycle G3 checker first CI correction

- Added the read-only pool/transaction/rollback G3 checker, policy module, clause-by-clause negative fixtures and 100% coverage command; wired package scripts, Shared CI and maintenance script catalog. Manifest now records 506 tracked blobs / 0 REVIEW_REQUIRED (root-tooling=200, SSO=131, Calendar=160, platform-shared=15).
- Exact PR Shared CI Run `52952188329` failed at the new checker only. The failure was two non-canonical paraphrases in checker expected fragments: Blueprint says “nested service calls” rather than “nested services”; Blueprint says “wraps each ordinary PostgreSQL test in one outer transaction” rather than the checker’s reordered wording. Existing earlier governance checks passed. Coverage test and downstream tests were skipped because the checker is a required preceding step.
- Corrective action is limited to aligning those two checker fragments to the unchanged normative Blueprint text. No policy requirement was relaxed, no runtime/source/schema/route/migration was changed, and no local tests or local DB are claimed.
- G3 remains PENDING until the corrected exact PR Shared CI passes. G4 runtime acceptance remains PENDING. GOV-ARCH-010 is still the only ACTIVE work item; PR #72 remains Open / Draft / Unmerged.

## 2026-12-31 — GOV-ARCH-010 pool lifecycle G3 checker status-fragment correction

- Corrective CI Run `52952707659` again reached the new pool/transaction/rollback checker and failed on one stale expected matrix status fragment. The matrix had already been updated to explicitly say `G3 CI_VERIFIED pending`, while the policy expected `G3 acceptance PENDING`; the decision-register fragment was valid.
- Corrected the matrix status to the unambiguous `G3 static admission CI_PENDING` and aligned the policy's required fragment. This is a documentation/status wording correction; no normative pool/transaction/rollback clause is relaxed.
- Prior checker canonical wording corrections remain in place. G3 acceptance remains PENDING until the next exact Shared CI succeeds; G4 runtime remains PENDING.

## 2026-12-31 — GOV-ARCH-010 pool lifecycle G3 gate passed; catalog inventory correction

- Exact PR Shared CI Run `52952961625` verified the pool/transaction/rollback G3 static admission checker and its 100% line/branch/function coverage successfully. Typecheck and all preceding governance checks also passed.
- The same full Shared CI run then failed at the existing audit operation catalog gate because the newly added pure policy module `scripts/lib/pool-transaction-rollback-g3-policy.mjs` had not been registered as a maintenance script. This is an inventory omission, not a policy/test failure.
- Added the missing read-only maintenance script inventory entry. The G3 status remains CI_PENDING until the complete corrected Shared CI run passes; G4 runtime acceptance remains PENDING.


## 2026-12-31 — GOV-ARCH-010 pool / transaction / rollback G3 CI_VERIFIED and G4 source evidence snapshot
- Exact Push CI Run `52953220084` and PR Shared CI Run `52953230987` succeeded on HEAD `8ec00d8c632d5bd5ffa581d625efc78017b7ee17`. The pool/transaction/rollback G3 static checker, clause-by-clause negative fixtures and 100% line/branch/function coverage passed; Typecheck, PostgreSQL Unit/Integration Tests, migration baseline/deploy, audit ACL cleanup and Next.js production build also passed.
- Targeted source review confirms the legacy root aggregate Pool and schema remain active; app manifests are workspace shells; Calendar data modules default to root `db` and read SSO `User.role`; `lib/session.ts` still depends on root SSO session/credential tables and transitional role data; registration currently writes SSO User + CalendarSettings + audit in one root transaction; Calendar audit writer still uses the aggregate Drizzle table object; rollback helper remains root-db-bound. Existing service-level transaction injection does not prove complete call-graph propagation.
- G3 is now CI_VERIFIED; G4 runtime admission remains PENDING. The source review is a targeted snapshot, not a complete transitive consumer inventory. No business runtime/schema/migration/route changes, no local DB, and no local tests. Manifest remains 506 tracked blobs / 0 REVIEW_REQUIRED (root-tooling=200 / SSO=131 / Calendar=160 / platform-shared=15). GOV-API-001 CLOSED (39/39 HTTP methods FULLY_ACCEPTED; 44 audit-failure branches CI_VERIFIED). PR #72 remains Open / Draft / Unmerged.


## 2026-12-31 — GOV-ARCH-010 pool / transaction / rollback exact-head PR CI remediation

- Push CI Run `52956410176` completed its PR-detection job successfully; its Shared CI job was skipped because the branch has an open PR. The corresponding exact-head PR Shared CI Run `52956415568` (HEAD `8749c4341fe801019f0f16202e9c5d4948e7ead2`) failed at step 24, `Enforce Legacy Calendar Role Compatibility G3 admission contract`.
- The checker reported that the central traceability matrix lacked three exact evidence/status clauses for the already accepted Legacy Calendar Role Compatibility G3 gate. This was a matrix evidence wording omission; the ADR-036/ADR-037/G3 gate/Blueprint contract and underlying runtime boundary were not changed. Typecheck, pool/rollback gate, PostgreSQL tests and build were skipped after this earlier required gate failed.
- Corrected the existing GOV-ARCH-010 matrix row to retain the previously verified exact PR Shared CI Run `52948304015` evidence and include all three canonical clauses required by the unchanged checker. No checker was relaxed, no business source/runtime/schema/migration/route was changed, and no local DB or local tests were run.
- The corrected documentation commit requires a fresh exact-head Push CI and PR Shared CI. Pool/transaction/rollback G3 remains CI_VERIFIED at exact HEAD `8ec00d8c632d5bd5ffa581d625efc78017b7ee17` (PR Shared CI Run `52953230987`); G4 runtime admission remains PENDING. PR #72 remains Open / Draft / Unmerged.


## 2026-12-31 — GOV-ARCH-010 pool / transaction / rollback matrix clause remediation

- Exact-head PR Shared CI Run `52956826281` passed the Legacy Calendar Role Compatibility admission checker and its coverage step, then failed at the pool/transaction/rollback G3 static admission checker.
- The unchanged checker identified three missing exact evidence clauses in the GOV-ARCH-010 traceability row: the documented G1 contract references (ADR-037 §9.1 / Blueprint §130.10.1), the G3 checker implementation commit `a57065b1`, and the explicit G4 runtime admission verification scope (pool count/max/close, transaction injection, per-test rollback).
- Updated only the existing GOV-ARCH-010 matrix row to state those already-approved/documented facts explicitly. No policy, checker, runtime/source/schema/migration/route or test behavior was changed; Typecheck, PostgreSQL tests and build were skipped because this required gate failed first. No local DB or local tests were run.
- The new documentation commit requires a fresh exact-head Push CI and PR Shared CI. Legacy Calendar Role Compatibility G3 remains CI_VERIFIED (PR Shared CI Run `52948304015`); pool/transaction/rollback G3 remains CI_VERIFIED on its prior exact accepted HEAD `8ec00d8c632d5bd5ffa581d625efc78017b7ee17` (PR Shared CI Run `52953230987`); G4 runtime admission remains PENDING. PR #72 remains Open / Draft / Unmerged.


## 2026-12-31 — GOV-ARCH-010 direct runtime consumer and test-exception inventory

- Source baseline `7b92b7f16154110c17a234dc658621a15511a1cb`: reviewed all 31 API Route Handler files, server page/layout entrypoints, DB-owning `lib/` modules, 64 test/spec files (30 integration suites), and DB-related maintenance scripts. Detailed bounded evidence and exact suite/consumer categories are recorded in Blueprint §130.10.4.
- 22 of 31 Route Handler files directly import the root Drizzle client/aggregate schema; additional DB-backed routes reach it through the legacy session resolver or Calendar service defaults. Fifteen auth/recovery Route Handler files call the rate-limit service whose default executor is the root `applicationDb`. Calendar bootstrap explicitly passes undefined into Calendar service defaults; the version service exports the root database as `calendarVersionDatabase`.
- Five operational scripts still use the root `db/pool`. Other seed/migration/catalog/cleanup/role-management scripts create bounded short-lived PostgreSQL pools/clients and must remain separately classified CLI lifecycles.
- Twenty-four integration suites import the root-bound rollback helper; four suites run isolated Next.js HTTP processes; concurrency/commit exception test cases also exist inside several rollback-helper suites and in the dedicated OPAQUE login completion suite. The rollback-helper count is suite-level only. Fixture cleanup currently spans SSO and Calendar tables through root db and intentionally preserves append-only AuthAuditEvent rows; privileged audit-trigger setup/cleanup uses a separate migration-role client.
- This is a source evidence/documentation batch only: no runtime/schema/migration/route/test behavior/CI workflow or Manifest path changed. Manifest remains 506 tracked blobs / 0 REVIEW_REQUIRED (root-tooling=200 / SSO=131 / Calendar=160 / platform-shared=15). No local DB or local tests were run.
- Direct consumer/test-exception inventory is DOCUMENTED; the transitive Route → Service → Transaction → DB graph remains PARTIAL_OPEN. G4 runtime admission remains PENDING; no production App pool or source/schema migration is authorized. Exact Push CI Run `52957037172` and PR Shared CI Run `52957043039` passed on the source baseline; the documentation commit requires its own exact-head CI. PR #72 remains Open / Draft / Unmerged.


## 2026-12-31 — GOV-ARCH-010 transaction propagation / root-executor review

- Exact source baseline `a382514e8c5fb5e6d5ac989f6f3f01b887fdcdd9`: reviewed all 72 `lib/**/*.ts(x)` modules and all 31 API Route Handler files for direct imports, explicit executor args, default executor fallbacks and visible transaction call sites. Detailed evidence and admission disposition are in Blueprint §130.10.5.
- Confirmed root escape points: session resolver/session creation, auth rate-limit default executor, 15 Calendar service default-DB APIs, `calendarVersionDatabase = db`, holiday-data loader, calendar bootstrap's explicit undefined arguments and the calendar year page's direct root DB reads. Existing root pool is a globalThis singleton with configurable max 3–5 and no App-owned idempotent close lifecycle.
- Nested `.transaction()` calls on a supplied Drizzle transaction use same-connection savepoints and are compatible with the outer rollback harness; preserve their semantics. Preflight reads in device enrollment, OPAQUE recovery confirmation and password reset are revalidated under transactional locks/consumption. Calendar bootstrap currently performs two independent transactions through Promise.all and does not provide one shared snapshot.
- Cross-domain blockers remain: root-transaction registration (User + CalendarSettings + AuthAuditEvent), Calendar Drizzle table-object audit insertion rather than approved raw SQL exception, root-bound session and test fixture helpers. No source/schema/migration/test/CI/Manifest paths changed. Manifest remains 506 tracked blobs / 0 REVIEW_REQUIRED. No local DB or local tests were run.
- Next source package: make Calendar, rate-limit, session and holiday-data executor ownership explicit while retaining root runtime as transitional executor; do not instantiate App-owned Pools yet. G4 runtime admission remains PENDING. Push detection Run `52960751219`; exact PR Shared CI Run `52960758905` Success (51/51). PR #72 remains Open / Draft / Unmerged.


## 2026-12-31 — GOV-ARCH-010 explicit executor injection closure implementation (exact CI pending)

- 在既有 GOV-ARCH-010 唯一 ACTIVE 工作项内，按已通过的 pool/transaction/rollback G1/G3 合同实施显式 executor closure；当前变更基于源代码基线 `00d2d714de22ffae5ad88ab0995f71e90743871e`，尚待提交与精确 Push/PR Shared CI。
- `lib/calendar-drizzle.ts` 的 16 个公开服务 API 全部移除 `database = db` 隐式 root fallback，改为必需 executor；Calendar Route Handler 原先传入 `undefined` 的调用点显式传入过渡 root executor。Calendar bootstrap 与 holiday-data loader 同样改为必需 executor，年度页面显式传入当前 transitional root db。
- `lib/session.ts` 的 session resolve/read/create/OPAQUE create/destroy 与 DB expiry 查询全部改为必需 Database executor；11 个页面/layout 与 22 个 Route Handler consumer 显式传入当前 transitional root executor。旧 User.role 事实来源、session/cookie 语义与 fail-closed 行为不变；没有实现新的 Calendar ApplicationSession adapter。
- `enforceAuthRateLimit` 移除默认 root executor；所有直接 Route Handler 调用显式传入当前 root executor。周期清理仍仅在 executor 精确等于 `applicationDb` 时调度，当前显式传入同一 root singleton 保持既有行为；未来 App-owned executor 必须另行定义明确 cleanup lifecycle。
- 测试 rollback 与 fixture helpers 不再隐式导入 root `db`：`withRollbackTransaction`、`deleteUserFixtures`、`createUserWithCredential` 均要求调用方提供 Database；24 个 rollback integration suites 及所有已审查 fixture helper 调用点显式传入测试 executor。外层 rollback 与 nested savepoint 语义保留；跨连接并发、commit visibility 和独立 Next.js HTTP suites 仍按既有例外隔离。
- `calendarVersionDatabase` 仍是显式 transitional root alias；未创建 SSO/Calendar App-owned Pool，未移动 schema/source，未修改 migration、ACL、HTTP methods、Operation Catalog、operationKey、Cookie/session/audit event 语义。registration saga、Calendar raw-SQL audit writer、legacy session adapter 与 App-owned pool lifecycle 仍是后续独立验收阻塞。
- 本次未运行本地数据库或本地测试；精确 Push CI 与 PR Shared CI 待提交后执行。G4 runtime acceptance 不因源码改动自动关闭。Canonical Manifest 无路径变化，tracked blob 数不变。GOV-API-001 继续 CLOSED：39/39 HTTP methods FULLY_ACCEPTED、44 audit-failure branches CI_VERIFIED。PR #72 保持 Open / Draft / Unmerged。
- 下一步：完成提交前全量调用点/类型/差异核对，提交一个完整工作包；通过精确 CI 后，继续 app-owned runtime/test lifecycle 实施准备，仍不得让正式 app pools 与 legacy root pool 同时承载生产业务流量。


## 2026-12-31 — GOV-ARCH-010 explicit executor closure matrix evidence correction

- Commit `f838c27abbcedcdc36f72cb62e84cb1ecff8f443` 的 PR Shared CI Run `52968291927` failed at `Enforce Legacy Calendar Role Compatibility G3 admission contract` before Typecheck/PostgreSQL tests/build.
- Checker output identified three required exact clauses omitted when the GOV-ARCH-010 central matrix row was rewritten for the executor-closure status. The approved decision, Blueprint clauses, checker and implementation were not invalidated; the failure is a central-matrix evidence-preservation omission.
- Restored the three exact already-verified clauses, including the accepted Legacy Calendar Role Compatibility G3 PR Shared CI Run `52948304015`. No policy/checker relaxation, source/runtime/schema/migration/route change or local DB/test execution.
- This is a documentation correction within the same GOV-ARCH-010 work package. The corrected commit must pass its own exact PR Shared CI before proceeding. PR #72 remains Open / Draft / Unmerged.


## 2026-12-31 — GOV-ARCH-010 pool admission matrix evidence correction

- The corrected HEAD after restoring Legacy Calendar Role Compatibility clauses passed that G3 checker, then PR Shared CI Run `52968623099` failed at `Enforce pool, transaction and rollback G3 static admission contract`.
- The checker identified four exact pool/transaction/rollback evidence clauses missing from the rewritten GOV-ARCH-010 central matrix row and one exact `G4 runtime acceptance PENDING` status missing from ADR-037's Decision Register row. The underlying approved G1/G3 contract, checker and implementation were unchanged.
- Restored the exact canonical phrases from ADR-037 §9.1, Blueprint §130.10.1 and the previously CI-verified pool G3 checker record. Preserved the Legacy Calendar Role Compatibility clauses restored in the preceding correction. No checker/policy relaxation, runtime/source/schema/migration/route changes or local DB/tests.
- This is a second documentation-only correction within the same GOV-ARCH-010 work package. The corrected exact-head PR Shared CI must pass before any further implementation proceeds. PR #72 remains Open / Draft / Unmerged.


## 2026-12-31 — GOV-ARCH-010 executor closure Typecheck correction

- After restoring the required Legacy Calendar Role Compatibility and pool/transaction/rollback matrix evidence, the next exact PR Shared CI Run `52968926882` passed both G3 admission gates and failed Typecheck with two missing required executor arguments:
  - `app/admin/china-festivals/page.tsx`: `listChinaFestivalsAdminWithAudit` lacked the explicit Calendar executor.
  - `app/calendar/[year]/festivals/page.tsx`: `getCalendarBootstrap` lacked the explicit Calendar executor.
- Both pages already passed the explicit Session executor; the remaining Calendar-service call boundary was omitted from the first caller closure. Both now pass the same transitional root executor explicitly. No service semantics, route contract, audit event or policy checker changed.
- This is a source-callsite correction within GOV-ARCH-010. Exact-head Push/PR Shared CI is pending; no local DB/tests are claimed. PR #72 remains Open / Draft / Unmerged.


## 2026-12-31 — GOV-ARCH-010 explicit executor injection closure CI_VERIFIED

- Final source commit: `a2dbc766c16b3f0adb543ff4d3264e0df658b5d4`. It includes the complete explicit executor injection closure across Calendar service/query APIs, session APIs and all page/Route Handler consumers, auth rate-limit callers, holiday-data/bootstrap, and test rollback/fixture helpers. The two final missing Calendar page executor arguments were corrected in this commit.
- Push CI Run `52969314645`: Success (the shared job was skipped because the branch already has an open PR; this is expected).
- Exact PR Shared CI Run `52969319708`: Success, 53/53 steps. Both Legacy Calendar Role Compatibility and pool/transaction/rollback G3 static admission gates passed; Typecheck passed; unit/PostgreSQL integration tests passed; audit ACL and trigger cleanup passed; Next.js production build compiled successfully.
- CI used its isolated temporary PostgreSQL service. No local database was created or used, and no local test run is claimed. Manifest remains 506 blobs / 0 REVIEW_REQUIRED; no tracked paths were added or removed. GOV-API-001 remains CLOSED at 39/39 FULLY_ACCEPTED and 44 audit-failure branches CI_VERIFIED. PR #72 remains Open / Draft / Unmerged.
- Executor injection closure is now IMPLEMENTED / CI_VERIFIED. This does not close overall G4 runtime admission: App-owned SSO/Calendar Pool lifecycle, explicit rate-limit cleanup ownership for future App executors, real per-app PostgreSQL rollback/HTTP/concurrency exceptions, registration saga, Calendar raw-SQL audit writer and legacy Calendar session adapter remain outstanding.
- Historical next substep in this status snapshot: isolated App-owned runtime/test lifecycle (now IMPLEMENTED / CI_VERIFIED at commit 0dc80b35e4a683c06ef0eccbea35ac52578a9bf1; PR Shared CI 53002462115 Success, 53/53). Current next substep: close remaining G4 runtime admission gates—pool error/close-error fault injection, transitive callback/dynamic-import executor graph, rate-limit cleanup lifecycle ownership, and HTTP/DB authorization plus concurrency/commit-visibility/cleanup exceptions. Do not enable production App pools alongside the legacy root pool or begin schema/source ownership migration before those gates pass.


## 2027-01-01 — GOV-ARCH-010 isolated App-owned runtime / test lifecycle implementation (CI_VERIFIED)

- 在既有 GOV-ARCH-010 唯一 ACTIVE 工作项内，开始 G4 isolated App-owned runtime/test lifecycle 子步骤。新增 `apps/sso/db/runtime.ts` 与 `apps/calendar/db/runtime.ts`，分别固定 Pool max=3/2，使用同一过渡期 `DATABASE_URL`，每个 App 通过独立 globalThis process singleton 持有唯一 Pool。
- 两个 runtime 当前强制 `DATABASE_ENVIRONMENT=test` 才能初始化；不读取 `DATABASE_POOL_MAX` 覆盖容量；校验 DATABASE_URL 存在、为 PostgreSQL 且初始化后不可改变。Pool error 日志只记录 error code/name，不输出连接串、凭据或查询参数。
- 每个 runtime 提供显式幂等 `close()`，等待 `pool.end()`；关闭/关闭中状态拒绝再次取得 runtime 或通过 runtime getter 取得 database。新增 SSO/Calendar 空 schema projection，仅用于验证 Drizzle schema-scoped client 装配；本包没有移动任何业务表、创建 schema/migration 或启用 App 生产业务消费者。
- `withRollbackTransaction` 改为 app-neutral generic test helper，不再 import root Database 类型；调用方必须显式传入其 owner database。新增独立 App runtime PostgreSQL integration suite；Node --import 预载两个 App-local test bridge，各自只导入所属 App runtime，使两个 Pool 在同一隔离测试进程同时运行，验证 singleton、真实 Pool max 3/2、同进程合计 max 5、同一测试数据库、每个 Pool 各自仅建立一个连接、两个 owner 的 outer rollback/nested savepoint、temp-table 写入在 rollback 后不可见、close 幂等/await 与关闭后拒绝复用。根级测试文件不导入任何 App 私有 runtime；App-local bridge 仅用于测试。
- 集成测试 runner 将 legacy-root integration suites、App-owned runtime suite、OPAQUE HTTP suite 串行放入不同子进程。App runtime suite 仅在 legacy-root 测试进程退出后运行；通过 Node --import 预载两个 App-local test bridge，让 SSO/Calendar Pools 在同一隔离进程共存并验证 aggregate=5，同时确保 root Pool 不与 App Pools 同进程/并行存活。该 suite 完成后进程退出并关闭 App pools，再启动 OPAQUE HTTP process。
- 扩展 Drizzle runtime contract checker，验证两个 App runtime 的 Pool 数量、固定 max、schema-scoped Drizzle 构造、test-only guard、awaited idempotent close、不可配置容量及不泄漏连接信息的错误日志；Prisma-free source scan 纳入 apps/。Canonical asset manifest 已登记新增 5 个 blob，预期 513 blobs，owner counts root-tooling=201 / SSO=134 / Calendar=163 / platform-shared=15，0 REVIEW_REQUIRED。
- 本包已提交：runtime implementation commit `74621c2a0b56afa0c6dca9910cc57721daa242c3`；package-boundary correction `a50f3a9129f3ed7e5709dc9a999b49435898081e`；strict TypeScript correction `e431bb59360629386755fed836cf4b8378253218`、`d2e228b3d6b5f205428e484613fc526f4895444d`；contract-checker correction / final tested HEAD `0dc80b35e4a683c06ef0eccbea35ac52578a9bf1`。Final Push CI Run `53002452357` Success；PR Shared CI Run `53002462115` Success（53/53）；App-owned runtime integration subtest passed. 未运行本地 DB 或本地测试，不声称本地验收。真实生产 runtime 激活、业务 schema ownership、HTTP/session/rate-limit cleanup ownership、registration saga、Calendar raw-SQL audit writer、legacy Calendar session adapter 与跨连接并发验收仍未完成。PR #72 必须保持 Open / Draft / Unmerged。
- 下一步：在 GOV-ARCH-010 内完成剩余 G4 runtime admission closure：pool error/close-error fault injection、transitive callback/dynamic-import executor graph、rate-limit cleanup lifecycle ownership、HTTP/DB authorization 与跨连接并发/commit-visibility/cleanup exceptions 的实际 PostgreSQL 验收。保持 App runtime test-only，不启用生产 App pools，不允许 App pools 与 legacy root pool 同进程或生产并行。



## 2027-01-01 — GOV-ARCH-010 App-owned Pool lifecycle fault-injection（CI pending）

- 用户已批准 Pool shutdown failure 语义：`pool.end()` rejection 是 terminal failure；不自动 retry、不重建 Pool，原始错误传播；恢复责任属于进程级生命周期管理者。
- SSO / Calendar runtime 将 Pool 与 Drizzle 构造纳入 owner-local dependency seam；生产路径仍固定 `pg.Pool` 和 schema-scoped Drizzle client。测试 factory 仅允许 `DATABASE_ENVIRONMENT=test`，G3 contract checker 限定 test seam 只能由各自 owner-local test bridge 使用。
- App-owned runtime integration suite 增加 Pool error event 脱敏、close pending access rejection、稳定 close Promise、成功关闭终态、`pool.end()` rejection 原样传播、失败终态、不重试和不重建 Pool 的 fault-injection assertions；固定连接预算 SSO=3 / Calendar=2 / aggregate=5 不变。
- 本次只处理 Pool lifecycle fault-injection。rate-limit cleanup lifecycle ownership、transitive executor graph、真实 PostgreSQL HTTP/DB/concurrency/commit-visibility exception acceptance 仍未完成；G4 runtime admission 保持 PENDING。
- 当前源分支基线 `11394bfc6e4f9fc4717ba1e48dd1485910223dca`；本包尚未提交，精确 Push / PR Shared CI 待运行。没有运行本地数据库或本地测试。Manifest 路径未新增/删除；GOV-API-001 仍 CLOSED（39/39 FULLY_ACCEPTED；44 audit-failure branches CI_VERIFIED）；PR #72 保持 Open / Draft / Unmerged。


## 2027-01-01 — GOV-ARCH-010 Pool fault-injection CI closeout and rate-limit/test-exception source review

- Exact source HEAD: `9ed234e52c253f35f8264db32c649a043996b664`. Branch and PR #72 head remain identical; PR #72 remains Open / Draft / Unmerged.
- Push CI Run `53075525481`: Success; the duplicate Shared CI job was skipped because the branch already has an open PR. Exact PR Shared CI Run `53075529818` / Job `164352885266`: Success, 53/53 steps. This verifies §130.10.8 App-owned Pool lifecycle fault-injection, including terminal `pool.end()` failure semantics; it does not close G4 runtime admission.
- Reviewed `lib/auth-rate-limit.ts` and all 15 direct auth/recovery Route Handler callers. Every caller explicitly supplies the transitional root singleton; cleanup is process-local every 100 consumed buckets, guarded by exact root DB identity, detached from the request transaction, best-effort and silently caught. There is no tracked Promise/drain hook or root Pool close lifecycle. Current transitional ownership is identified; future SSO App cleanup lifecycle remains OPEN.
- Classified all 31 PostgreSQL/HTTP/protocol integration suites: 24 rollback-helper suites; four actual HTTP child-process suites; one isolated App-owned runtime suite; one dedicated committed OPAQUE login concurrency suite; one PostgreSQL-independent OPAQUE protocol suite. Cross-connection concurrency/lock-wait/commit visibility cases remain explicit committed-fixture exceptions; HTTP fixtures and non-user singleton/key/rate-limit fixtures have separate finally cleanup. `deleteUserFixtures` intentionally preserves append-only AuthAuditEvent rows; migration-role audit-trigger setup and post-run cleanup remain separate.
- Blueprint §130.10.9 and Manifest `reviewAudit.rateLimitCleanupAndIntegrationExceptionAudit` now record the bounded source evidence, exact blob SHAs, suite classification and cleanup contracts. The per-test-case exception crosswalk and future SSO cleanup drain decision remain PARTIAL_OPEN; the whole-program callback/dynamic-import graph remains PARTIAL_OPEN.
- Manifest remains 513 tracked blobs / 0 REVIEW_REQUIRED (root-tooling=201 / SSO=134 / Calendar=163 / platform-shared=15). GOV-API-001 remains CLOSED (39/39 HTTP methods FULLY_ACCEPTED; 44 audit-failure branches CI_VERIFIED). No production source/schema/migration/route/test behavior changed; no local database or local tests were run. No new work item or global rule was introduced.
- Next sole substep: resolve future SSO rate-limit cleanup lifecycle and complete the per-test-case rollback/concurrency/commit-visibility/HTTP/fixture-cleanup crosswalk, then perform App-owned HTTP/authorization acceptance. Keep App runtimes test-only; do not enable production App pools or start schema/source ownership migration.


## 2027-01-01 — GOV-ARCH-010 traceability exact-clause correction

- Documentation commit `b132a33dca12ec6b019e42219469592a180552ae` passed document governance, document registry, global traceability matrix and stage progress matrix checks, then PR Shared CI Run `53077825263` failed at `Enforce Legacy Calendar Role Compatibility G3 admission contract`.
- Failure was caused by the GOV-ARCH-010 traceability row omitting three exact canonical clauses already required by the unchanged checker: the Legacy Calendar Role Compatibility G3 PR Shared CI evidence, `Legacy Calendar Role Compatibility admission CI_VERIFIED`, and `G3 saga policy CI_VERIFIED / role compatibility admission CI_VERIFIED`. The correction restores those exact clauses and the exact pool/transaction/rollback runtime-admission scope wording; no checker or policy was relaxed.
- No runtime/source/schema/migration/route/test behavior changed. This is a documentation correction inside the same GOV-ARCH-010 work package. The correction commit requires its own exact Push CI and PR Shared CI before further work. PR #72 remains Open / Draft / Unmerged.


## 2027-01-01 — GOV-ARCH-010 complete rate-limit consumer and per-test exception crosswalk

- Exact source baseline `2f72be21aff441c9eb6c08a47f33bb3ce313c52f` passed Push CI Run `53078017733` (Success; duplicate Shared CI skipped) and PR Shared CI Run `53078021372` / Job `164360870051` (Success, 53/53). PR #72 remains Open / Draft / Unmerged; branch and PR head match.
- Corrected the prior bounded rate-limit inventory: the 15 authentication/recovery Route Handler callers remain accurate for that subset, but six account Route Handler files were omitted. All 21 direct callers explicitly pass the transitional root `db` singleton; none is yet bound to an App-owned Pool. The cleanup counter is module/process-local; only a count divisible by 100 on the exact root executor launches a detached best-effort 48-hour deletion. The Promise is not retained/awaited and the root Pool has no explicit close/drain hook.
- Completed the exception crosswalk for all 14 concurrency/committed-fixture suites, naming principal test cases, DB postconditions and cleanup paths. Reconfirmed 31 integration suites: 24 rollback-helper suites, four real Next.js HTTP suites, one isolated App-owned runtime suite, one committed OPAQUE login-completion suite and one PostgreSQL-independent OPAQUE protocol suite.
- HTTP fixture cleanup is described precisely. `deleteUserFixtures` preserves immutable `AuthAuditEvent` rows by design. Account Management HTTP leaves route-generated `AuthRateLimit` buckets; OPAQUE HTTP removes explicitly seeded assertion keys but ordinary route requests may leave recent buckets. They are not removed by user cleanup and rely on the 48-hour best-effort cleanup; persistent test DBs may accumulate them. Audit failure triggers/functions are removed by the runner after all suites.
- No source, route, schema, migration, test behavior, CI workflow or Manifest path changed. This is a source-evidence/governance-document correction within the same GOV-ARCH-010 work package. Manifest remains 513 tracked blobs / 0 REVIEW_REQUIRED (root-tooling=201 / SSO=134 / Calendar=163 / platform-shared=15). GOV-API-001 remains CLOSED (39/39 HTTP methods FULLY_ACCEPTED; 44 audit-failure branches CI_VERIFIED). No local DB or local tests were run.
- Remaining blockers: future SSO-owned rate-limit cleanup lifecycle requires an explicit model compatible with serverless container process lifetime; whole-program dynamic/callback executor graph and production App-owned HTTP/authorization acceptance remain open. Do not enable production App Pools or begin schema/source ownership migration. Current sole ACTIVE item remains Stage 1 G4 Batch 3 `GOV-ARCH-010`.


## 2027-01-01 — GOV-ARCH-010 ADR-038 SSO one-shot cleanup ownership approved

- 用户批准未来 `authRateLimit` 过期桶清理由 SSO-owned one-shot maintenance Job 承担：外部 scheduler 触发、使用 SSO-owned Pool、每次 invocation 结束后关闭 Pool；禁止 Web 实例后台 timer，Calendar 不拥有该维护任务。
- Decision registered as ADR-038 and ADR-037 §12. G0 APPROVED / DOCUMENTED. Existing 21 Route Handler callers continue using the transitional legacy root executor; no consumer or runtime was migrated.
- G1 lifecycle/failure contract, G2 scheduler identity / maintenance audit record / operation-catalog contract, and G3 admission checker/tests remain PENDING. Duplicate trigger, cross-invocation exclusion, retries, batching, partial recovery, timeout/cancellation and exit semantics require explicit contracts before implementation.
- No source, schema, migration, route, test behavior, scheduler, maintenance Job or audit event was implemented. No local DB or local tests were run. PR #72 remains Open / Draft / Unmerged; G4 remains IN_PROGRESS.


## 2027-01-01 — GOV-ARCH-010 ADR-038 G1 one-shot cleanup lifecycle contract approved

- 用户批准 ADR-038 G1 生命周期/失败合同：每次外部调度触发独立一次性 Job；只创建一个 SSO-owned Pool（max=3）；执行并等待单条 48h cleanup DELETE；所有成功、失败、取消路径均 await 一次 Pool close；不内部重试、不重建 Pool。
- 错误语义冻结：单一 cleanup/close/create failure 原样传播；cleanup 与 close 双失败使用 AggregateError 按固定顺序保留两个原始错误；Pool close failure 为 terminal failure；任何取消、超时或失败均非零退出。
- SIGTERM/SIGINT 不再启动新 statement；在途 statement settle/timeout 后才 close Pool。平台强制 kill 不承诺 finally 执行，必须作为失败处理。
- 48h cutoff 暂保持现有 UTC wall-clock 语义，在 DELETE 前计算一次；数据库时钟权威、Scheduler identity、audit operation/catalog、跨 invocation overlap/duplicate、外部重试、运行规模/批次策略及具体 timeout 配置留待 G2。
- ADR-038、ADR-037 §12、Blueprint §130.10.11、中央追踪矩阵、Manifest 与 Document Status Registry 已同步更新；本批仅文档/治理状态，无源码、schema、migration、route、test behavior、scheduler 或 Job 实现。
- PR #72 最新先前 HEAD `117e27e7fd7c13992bcaf32a72d16abd0d9a806a` 的 Push CI Run `53081765122` success，PR Shared CI Run `53081769501` success（47/47）。本次文档提交需等待其自身精确 HEAD 的 Push CI 与 PR Shared CI。
- G1 lifecycle contract DOCUMENTED / COMPLETE；G2 contract PENDING；G3 admission checks PENDING；G4 ownership migration / Job runtime PENDING。PR #72 保持 Open / Draft / Unmerged；不启动生产 App Pool，不迁移 21 个调用方，不并行运行 legacy cleanup 与未来 Job。
## 2027-01-01 — GOV-ARCH-010 ADR-038 G2 Scheduler / audit / concurrency / retry contract approved

- 用户批准 ADR-038 G2 全部合同：provider-neutral 短期 OIDC workload identity；可信 issuer/audience/subject/token validity 校验；actor 从已验证 workload identity 派生。
- 固定 operation key `maintenance.authratelimit.cleanup`；operation catalog / maintenance inventory 必须覆盖 `apps/sso` app-owned maintenance entrypoint。STARTED 先持久化，DELETE 与 SUCCEEDED 同事务提交，失败回滚后独立写 FAILED；审计失败 fail-closed，未能写入终态时保留未完成 STARTED，并保留全部原始错误。
- Scheduler concurrency limit=1 且不排队；PostgreSQL `pg_try_advisory_xact_lock` 为权威单飞机制。稳定 runId 跨 Scheduler retry，invocationId 每次尝试唯一；同一 operation/run 成功终态具备持久化唯一性，避免提交成功但响应丢失后的重复删除。
- 外部 Scheduler 最多 3 次总尝试（含首次），有界指数退避 + jitter；Job 内部不重试。永久性身份、配置、catalog/schema 和审计策略错误不自动重试；overlap skip 与已成功 run 的幂等重放为非失败结果。
- G2 将 G1 暂定应用 wall-clock cutoff 改为 PostgreSQL `clock_timestamp()`：取得 advisory lock 后读取一次，cutoff=DB time−48h；仍保留严格 `updatedAt < cutoff` 和单条 DELETE。G4 必须以代表性数据量测量 statement duration、锁影响、连接占用与回滚。
- connection / statement / Job hard / Scheduler deadline / shutdown grace 均必须有界，按 ADR-038 §6.7 的顺序关系验收；具体数值由部署适配层确定。
- 同步更新 ADR-038 §6、Blueprint §130.10.11、PLATFORM-DECISION-REGISTER、中央追踪矩阵、Manifest 与本台账；Manifest 保持 514 tracked blobs / 0 REVIEW_REQUIRED。Document Status Registry 中 ADR-038 继续 AUTHORITATIVE。
- 本工作包仅更新架构/治理文档；没有修改源码、schema、migration、route、tests、Scheduler、Worker、operation catalog 或生产配置。21 个 Route Handler 仍使用 transitional root executor；legacy cleanup 保持原样；没有启用新 Job。
- G2 APPROVED / DOCUMENTED；G3 admission fixtures / checks PENDING；G4 SSO audit schema/runtime ownership migration、Scheduler adapter 与 Job runtime PENDING。PR #72 保持 Open / Draft / Unmerged；本次提交必须等待精确 SHA 的 Push CI 与 PR Shared CI。

## 2027-01-01 — GOV-ARCH-010 G2 audit-start ordering clarification

- 内部一致性复核发现 ADR-038 §6.2.4 对 STARTED 审计失败路径的表述可能被误读为 Pool 创建前写审计，与 G1 的 SSO-owned Pool 生命周期不一致。
- 已澄清顺序：先验证 OIDC workload identity，再创建唯一 SSO Pool；随后持久化并提交 STARTED，只有 STARTED 成功后才允许 DELETE。STARTED 写入失败时不执行 DELETE，并按 G1 合同 await 关闭已创建 Pool。
- 该修正不改变已批准的 G2 安全/审计语义，也未引入额外 Pool、外部审计连接或实现代码；G2 文档包仍等待精确 HEAD 的 PR Shared CI。

## 2027-01-01 — GOV-ARCH-010 ADR-038 G3 static admission implementation（CI pending）

- G2 精确 HEAD `b80c2401da3c01634b30fde33cce43a2515d7456` 的 PR Shared CI Run `53090389673` 已 Success；Stage 1 G4 / GOV-ARCH-010 继续为唯一 ACTIVE 工作项。
- 本包将 ADR-038 §6 转成 G3 静态准入：新增 checker、纯 policy module、正向及逐条负向 fixtures；覆盖 OIDC trust/actor、STARTED 与终态审计语义、metadata allowlist、transaction advisory lock、runId/invocationId 幂等、三次外部 retry 分类、PostgreSQL clock_timestamp cutoff、单条 DELETE 和 timeout ordering。
- canonical audit catalog 新增独立 `plannedMaintenanceOperations` 记录 `maintenance.authratelimit.cleanup`，明确 SSO owner、未来 `apps/sso/maintenance/auth-rate-limit-cleanup.ts` entrypoint、workload actor、四个 event phase、metadata allowlist 和 `planned` 状态。它不加入现有 scripts filesystem parity，也不声称未来 entrypoint 已存在。maintenance inventory 同步登记。
- 将 G3 checker 与 100% line/branch/function coverage 接入现有 Shared CI；未新增 workflow/package。G3 仅验证文档和目录合同，不执行 OIDC、PostgreSQL、Scheduler 或 Job。
- 同步 ADR-038、G3 boundary gates、Blueprint、中央矩阵、Decision Register、Manifest 与本台账。Manifest 预计 517 tracked blobs / 0 REVIEW_REQUIRED（root-tooling=205、SSO=134、Calendar=163、platform-shared=15）。
- 没有修改现有限流请求行为、21 个 Route Handler、AuthAuditEvent schema、Drizzle migration、SSO runtime、Scheduler 或 Job；旧 detached cleanup 保持原样。G4 实际 OIDC/审计事务/锁/重试/时钟/timeout/规模验收仍 PENDING。无本地数据库或本地测试声明。
- 本提交状态为 IMPLEMENTED / CI_PENDING；必须等待精确 HEAD 的 Push CI 与 PR Shared CI。PR #72 继续 Open / Draft / Unmerged。


## 2027-01-01 — GOV-ARCH-010 ADR-038 G3 CI_VERIFIED and AuthAuditEvent ownership approved

- G3 exact implementation HEAD: `14a523a76708e1665dc353e508f8bb9cf6ffa9b8`; PR Shared CI Run `53093019850` / Job `164408692932` completed successfully. All 49 main workflow steps succeeded, including ADR-038 static admission contract, 100% policy coverage, Typecheck, migration/baseline, audit ACL, PostgreSQL integration tests and Next.js production build. This closes the G3 CI_PENDING marker; it does not prove G4 runtime behavior.
- 用户批准现有 `public."AuthAuditEvent"` 保持同一物理表与全部历史行，最终由 SSO 作为唯一领域 owner；SSO 使用独立 `sso_runtime` identity；Calendar 在 Stage 1 G4 过渡期保留受限 SELECT / INSERT；两者均不得 UPDATE / DELETE / TRUNCATE；Stage 6/7 Calendar 退出直接访问并改为 Outbox → SSO audit receiver。
- Existing source state remains unchanged: AuthAuditEvent/AuthRateLimit are still in the root aggregate schema; SSO schema projection remains empty; SSO runtime remains test-only; current ACL migration grants Calendar SELECT / INSERT only. No source/schema/migration/ACL/Job/route/runtime change was made by this approval record.
- G4 implementation must preserve all historical AuthAuditEvent rows and event semantics, use the single root Drizzle migration stream, add workload actor/operation/run/invocation/attempt as durable fields, and prove append-only ACL and rollback behavior with isolated PostgreSQL tests. No production App Pool, Scheduler or Job is enabled; legacy request-path cleanup remains active until controlled cutover.
- Manifest remains 517 tracked blobs / 0 REVIEW_REQUIRED (root-tooling=205 / SSO=134 / Calendar=163 / platform-shared=15). PR #72 remains Open / Draft / Unmerged.


## 2027-01-01 — GOV-ARCH-010 G4 AuthAuditEvent consumer / transaction / ACL evidence review

- 本轮在精确基线 `c88a7c164bbae0170009bad4e2b0a1542588524a` 完成 AuthAuditEvent bounded source evidence review；详细证据同步至 ADR-038 §9.1、Blueprint §130.10.14、Manifest `reviewAudit.authAuditEventG4Evidence`、Decision Register 与 Traceability。
- 当前生产 writer inventory 为 19 个模块（SSO 18、Calendar 1）；其中 OPAQUE recovery completion 使用事务内参数化 raw SQL。Calendar writer 仍引用 root aggregate schema/transaction；account registration 仍是旧跨域 root transaction，已批准 saga 尚未实现。
- 事务语义有差异：LOGIN_FAILURE best-effort；其他身份/凭据/设备/恢复/Calendar 受保护操作按既有事务原子性保留。未发现生产审计 ledger query API/UI；测试 SELECT/readback 不等于生产 reader。
- 测试库存 24 个 rollback-helper PostgreSQL suites + 4 个 HTTP suites；fixture cleanup 明确保留 AuthAuditEvent。当前 role provisioning 与 ACL gate 只验证 calendar_runtime/calendar_migrator；sso_runtime role/ACL/专属连接和真实 PostgreSQL acceptance 仍未实现。
- 当前表仍为 root schema 8 列、两个索引；operationKey 只在 metadata；workload actor/runId/invocationId/attempt 列缺失。必须用唯一 root Drizzle stream 做 additive migration，保留所有历史行与既有字段值，不伪造历史 actor；无物理 FK、无平行表/重建。
- 本次只更新证据与治理文档；没有本地 DB、迁移或本地测试执行声明，也没有源码/schema/migration/ACL/Job/Scheduler 实现变更。AuthAuditEvent owner decision APPROVED；G4 implementation PENDING。GOV-ARCH-010 仍是 Stage 1 G4 唯一 ACTIVE 工作项。


## 2027-01-01 — GOV-ARCH-010 G4 App-owned transaction injection / rollback helper admission (CI pending)

- 基于 ADR-037 §9.1 与 Blueprint §130.10.15，扩展 `tests/app-owned-runtime.integration.test.ts`：并发 SSO/Calendar runtime 访问共享各自 process singleton；固定 pool max 3/2、aggregate 5。
- 将通用 `withRollbackTransaction` helper 分别用于 SSO 与 Calendar App-owned database。每个测试显式把 owner transaction 注入 service callback，验证 nested savepoint 写入在外层事务内可见，helper 返回后 TEMP table 不存在，证明逐测试 rollback。
- 保留既有 lifecycle fault-injection、close idempotency、terminal close failure、不重建 Pool 和 post-close rejection 验收。
- 当前状态 IMPLEMENTED / CI_PENDING；尚未取得本提交精确 PR Shared CI 结果。未运行本地数据库或本地测试；未改生产源码/schema/migration/ACL/route/Job/Scheduler。G4 全部 runtime admission 与 AuthAuditEvent ownership migration 仍 PENDING。


## 2027-01-01 — GOV-ARCH-010 App-owned transaction / rollback helper runtime sub-scope CI verified

- Exact implementation commit `5514a8af241307a89d8308e8351acc8c6e5c02b6`; PR Shared CI Run `53100650100` / Job `164432684356` completed successfully with 55/55 steps; Push CI Run `53100646436` succeeded.
- SSO and Calendar App-owned runtimes both passed shared `withRollbackTransaction` helper integration: explicit owner transaction injection, nested savepoint writes visible inside transaction, and temporary table absent after rollback. Concurrent singleton access and Pool max 3/2/aggregate 5 were asserted.
- This closes only the tested pool/transaction/rollback helper admission sub-scope. Full G4 runtime admission, production activation, legacy consumer migration, role/session compatibility and AuthAuditEvent SSO schema/runtime/ACL migration remain PENDING. PR #72 remains Open / Draft / Unmerged.

## 2027-01-01 — GOV-ARCH-010 G4 AuthAuditEvent ownership implementation submitted (CI pending)

- 已完成唯一 SSO Drizzle schema definition 与公开 db-schema export；17 个 TypeScript SSO writer modules 通过 root compatibility adapter 使用该定义；OPAQUE completion raw SQL 保持参数化写入。
- Calendar audit adapter 改为 schema-qualified parameterized INSERT，继续使用同一业务事务。
- 新增 0002 additive migration，增加 workload actor/operation/run/invocation/attempt/schemaVersion 字段、约束和幂等索引；无历史数据回填。
- 新增 sso_runtime role、SSO_DATABASE_URL、双 runtime SELECT/INSERT-only ACL catalog gate 与 PostgreSQL 正负向测试；Calendar runtime 临时权限保留，PUBLIC 零权限。
- CI 将在 migration 0002 前写入旧格式历史行，并在迁移后通过 sso_runtime 核对原值与新增 NULL 列。当前状态 IMPLEMENTED / CI_PENDING；尚未宣称 CI_VERIFIED。
- 不启用生产 App Pool，不实现 Scheduler/OIDC/Job，不移除旧请求路径 cleanup，不进行 Stage 6/7 物理数据库拆分。PR #72 仍 Open / Draft / Unmerged。

## 2027-01-01 — G4 AuthAuditEvent ownership first Shared CI failure and correction

- Exact implementation branch HEAD `523a3bf417351ee51825fe4c36db102a74f6da9a`; PR Shared CI Run `53108928447` / Job `164458266917` failed only at Next.js production build TypeScript phase.
- All preceding gates passed: static governance and boundary checks, migration from empty baseline, pre-0002 historical row seed, 0002 deploy, historical row preservation assertion, both runtime ACL catalog gates, rollback/retry forward migration probe, no-physical-FK check, and unit/PostgreSQL integration tests.
- Failure root cause: CI-generated `artifacts/drizzle-pre-sso.config.ts` used dot access `process.env.MIGRATION_DATABASE_URL`, violating TS4111 (`noPropertyAccessFromIndexSignature`). This is a generated-config typing defect, not a migration/schema/ACL test failure.
- This correction changes the generated workflow template to bracket access `process.env['MIGRATION_DATABASE_URL']`. Status remained IMPLEMENTED / CI_PENDING until the corrected exact HEAD was revalidated. No local database/tests were run.


## 2027-01-01 — GOV-ARCH-010 G4 AuthAuditEvent ownership package CI_VERIFIED

- Exact implementation commit `fa33eaa9f169eddd067f41e26cf4eab25da3aaf3`; PR Shared CI Run `53117160387` / Job `164483937501` completed successfully (all 103 workflow steps completed; no failed steps). Verified gates include Typecheck, migration baseline, pre-0002 legacy history seed, 0002 additive migration, historical AuthAuditEvent preservation, dual-runtime ACL catalog and PostgreSQL positive/negative tests, rollback/retry probe, unit/PostgreSQL integration tests, and Next.js production build.
- The AuthAuditEvent ownership implementation package is now CI_VERIFIED: canonical SSO schema/public export, root compatibility adapter, Calendar transaction-bound parameterized writer, additive 0002 migration, `sso_runtime` and transitional `calendar_runtime` ACL, PUBLIC deny, and pre-migration historical row preservation all passed the exact Shared CI.
- This closes only the AuthAuditEvent schema/ownership/migration/ACL/writer acceptance package. Full G4 runtime admission and controlled production cutover remain open. No production App Pool activation, Scheduler/OIDC/Job implementation, legacy request-path cleanup removal, or Stage 6/7 physical DB split is authorized by this CI result. PR #72 remains Open / Draft / Unmerged.


## 2027-01-01 — GOV-ARCH-010 G4 canonical AuthAuditEvent schema declaration correction (CI pending)

- Exact source baseline `21e927d76f2be40310fd4e9c54cc91acbc71f93e` passed PR Shared CI Run `53117989909` / Job `164486566533` (103/103 steps). A subsequent bounded source review found the root legacy `lib/db/schema/auth-security.ts` still declared `AuthAuditEvent`, duplicating the canonical SSO-owned definition and contradicting the approved single-definition boundary.
- The correction removes only the duplicate root table declaration; RecoveryChallenge, SecureChannel and AuthRateLimit remain unchanged. Root `schema/index.ts` re-exports the exact SSO-owned table through `@carve-time/sso/db-schema`; root compatibility adapter remains on the same public subpath.
- The existing Drizzle ownership checker and 100% policy coverage now enforce one SSO declaration, zero root declarations, SSO projection inclusion and public-subpath compatibility. Manifest path inventory remains unchanged (524 blobs / 0 REVIEW_REQUIRED); its purpose statement now reflects the non-empty SSO AuthAuditEvent projection.
- Status: IMPLEMENTED / CI_PENDING. No migration, ACL, route, runtime consumer, Scheduler/Worker, cleanup cutover or physical DB split changed. No local DB/tests were run. PR #72 remains Open / Draft / Unmerged; G4 remains IN_PROGRESS.

## 2027-01-01 全局验收时序修订

用户已批准：后续所有阶段均先完成架构、源码、静态门禁及必要的非真实环境检查；真实运行验收统一推迟到阶段 10 的最终集成/安全/部署验收集中完成。此前本台账或阶段专项文档中“每阶段必须先完成真实运行验收才可进入下一阶段”的表述，均按 docs/architecture/final-runtime-acceptance-governance.md 修订解释。阶段 N 可在本阶段静态/非真实环境交付与精确 CI 通过后关闭；所有真实运行验收缺口必须持续标记 DEFERRED_TO_STAGE_10，不得伪装为已验证，也不得从中央矩阵、专项 ADR、Manifest 或台账移除。阶段 10 统一执行并关闭完整系统真实运行验收。


## 2027-01-01 — GOV-ARCH-010 G4 Worker/OIDC source/static contract package

- 用户确认全项目后续阶段统一采用“源码与静态/非真实环境检查先交付，真实运行验收集中到 Stage 10 最后完成”的规则；该规则适用于后续所有阶段。当前 operation catalog 的 `maintenance.authratelimit.cleanup` 继续保持 `planned`。
- PR [#74](https://github.com/lza/calendar/pull/74) Open / Draft / Unmerged；分支 `feat/gov-arch-010-g4-rate-limit-maintenance-worker`，stacked on PR #72，base `feat/opaque-rfc9807-prototype`。PR #72 未修改、未合并、未改写历史。
- Source/static commit `1b50baefa3205bcb0392f1dcf89d6d60846de7c3` 的 Shared CI Run `53135167200` / Job `164540293046` 61/61 steps 全部成功：Manifest/monorepo/doc governance、G3/G4 static policy 与 100% coverage、Typecheck、audit metadata/catalog、Drizzle migrations/forward rollback-retry、AuthAuditEvent/AuthRateLimit ACL、Unit/PostgreSQL integration tests、Next.js production build。
- CI 中间失败均已在后续提交修复并由上述精确 HEAD 全量重验：document registry registration、Manifest source count与跨包测试导入边界、旧 G3 ownership/status 断言、重复契约片段负向测试、严格 JWK 索引访问与 validator schema import、既有 audit ACL 对批准 AuthRateLimit 权限的识别、maintenance ACL SQL alias/ACL array、以及 ACL-only migration 的 Drizzle snapshot chain。
- 当前仅将 Worker/OIDC source/static contract 标记为 `CI_VERIFIED`。不代表 Worker 真实运行、Scheduler 调度、真实 OIDC/JWKS、PostgreSQL 并发/锁竞争、DELETE/rollback/audit 原子性、故障注入、规模/timeout 或部署验收完成；这些全部 `DEFERRED_TO_STAGE_10`。未启动生产 Worker/Scheduler，未改变 request-path cleanup，未执行 cutover。
- Manifest：537 tracked blobs，0 REVIEW_REQUIRED；root-tooling=219、SSO=140、Calendar=163、platform-shared=15。


## 2027-01-01 — PR #74 merged into PR #72; authoritative CI evidence mapping correction

- 按用户明确授权，PR #74 已合并到 PR #72，merge commit `7c8d32595e435be89dedd057053f2694a0787ba1`；保留提交历史。PR #72 的 base 仍为 `feat/auth-key-infrastructure`（PR #71），head 未改写。
- 固定交付/验收/合并顺序：PR #74 → PR #72 → PR #71 → main。PR #71 仍是未完成认证基础设施的基础依赖；PR #72 的 Shared CI 是 #71 + #72 组合交付的权威 CI 门禁，必须覆盖基础依赖门禁。不得 retarget #72 到 main，不得绕过 #71。
- 合并后精确 head：`7c8d32595e435be89dedd057053f2694a0787ba1`。
- Run `53139028581` 被取消于 Typecheck；Run `53139134216` 在 `Enforce PR test-layer mapping before review` 失败。日志根因是 PR 描述缺少固定的 Summary、GOV IDs、Unit/PostgreSQL/Contract/E2E、Authorization & audit、Migration & data retrieval、CI evidence 章节；不是源码测试失败。上述两次运行均未执行完整后续验证，不得标记为通过。
- 已在 PR #72 描述中补齐九个必需证据章节，逐项列出当前分支已有的测试、operation key、Drizzle migrations，并明确真实运行/E2E deferred to Stage 10；本次仅更新 PR 元数据，GitHub workflow 只监听 opened/synchronize/reopened/ready_for_review，因此该 metadata edit 本身不会触发新的 Shared CI。
- 本记录提交用于同步项目执行台账并触发 PR #72 的新 synchronize CI。新的精确 HEAD 必须重新执行完整 Shared CI；在其全部必需 jobs 成功前，PR #72 不得合并回 PR #71。PR #71 仍不合并，直到 #72 验收完成。


## 2027-01-01 — PR #72 requirement-intake metadata correction

- Shared CI Run `53140463280` passed the PR test-layer mapping check and failed the subsequent requirement-intake precondition because the PR body lacked the required heading.
- This PR introduces no new user requirement; its scope is completion/validation of previously approved authentication infrastructure and GOV-ARCH-010 delivery. PR #72 now explicitly records `New user requirement: NO` with the concrete scope reason required by the checker.
- The PR body metadata change does not trigger the current workflow (which listens to opened/synchronize/reopened/ready_for_review); this documentation commit intentionally triggers a fresh synchronize run on the corrected PR body. All prior cancelled/failed runs remain non-passing evidence.
- No business implementation or runtime behavior changed in this correction. The new exact HEAD must pass the full authoritative Shared CI before #72 can be accepted or merged into #71.


## 2027-01-01 — PR #72 incremental API audit review remediation and matrix evidence sync

- 当前唯一活动工作项仍为 Stage 1 G4 / GOV-ARCH-010；50 单元中央矩阵已同步：Stage 1 G0–G3 COMPLETE、G4 IN_PROGRESS；Stage 2–10 的 45 个单元保持 NOT_STARTED；WP0 CLOSED。
- PR #72 exact HEAD `ff7437ba7d4741a2937b2fbe41f0c9c4bbeb1e3f`，base `feat/auth-key-infrastructure`（PR #71）；PR #72 为 Open / Ready for Review。Push CI Run `53140793746` Success；PR Shared CI Run `53140797233` failed at `Enforce incremental audit operation review for changed API routes` before Typecheck/PostgreSQL/build.
- Failure root cause: the PR diff contains 31 changed API Route Handler files / 39 cataloged method+route operations, while `config/audit-operation-catalog.json` had an empty `changeReviews` list. The failure is an explicit governance evidence gap, not a demonstrated application test failure.
- Remediation adds one explicit `audit-impact` review per affected operation, enumerates its exact catalog operation key, and references the cataloged existing test evidence. The 39 reviews do not claim exhaustive audit outcome coverage; existing `outcomeCoverageStatus=pending` remains unchanged.
- No route implementation, schema, migration, runtime, Scheduler, Worker, or production configuration is changed by this remediation. No local database or local tests are run. The corrected exact commit must pass full PR Shared CI before Stage 1 G4 can close.
- Merge gate remains: complete and re-review all 50 Stage × G0–G4 matrix cells first; only afterwards perform PR #72 acceptance/merge into PR #71, then PR #71 acceptance/merge into main. No retarget or history rewrite.


## 2027-01-01 — PR #72 audit-impact remediation exact Shared CI verified

- Exact remediation commit `f48c33b481167ebf02a943f3bfddbb1166bf356c` passed Push CI Run `53141751138` (success) and authoritative PR Shared CI Run `53141755615` (success; full 56-step workflow). PR Agent Review Run `53141755578` was skipped and is not a required quality gate.
- The remediation records explicit audit-impact review for all 39 catalog operations across 31 changed API Route Handler files. Existing exhaustive audit outcome coverage remains `pending`; this change does not mark audit outcomes fully verified.
- PR #72 remains Open / unmerged, base `feat/auth-key-infrastructure` (PR #71). No retarget, merge, history rewrite, production Pool/Worker/Scheduler activation, or real-runtime acceptance occurred.
- The 50-cell matrix remains Stage 1 G0–G3 COMPLETE, Stage 1 G4 IN_PROGRESS, and Stage 2–10 (45 cells) NOT_STARTED; WP0 CLOSED. The only ACTIVE work item remains Stage 1 G4 / GOV-ARCH-010.


## 2027-01-01 — GOV-ARCH-010 G4 SSO request-path rate-limit identity separation (implementation pending exact PR Shared CI)

- 用户批准新增独立 `sso_request_runtime`，与维护 Worker 专用 `sso_runtime` 分离。请求身份仅允许 AuthRateLimit 列级 SELECT(key,count,windowStartedAt)、INSERT(key,count,windowStartedAt,updatedAt)、UPDATE(count,windowStartedAt,updatedAt)；禁止 DELETE/TRUNCATE、其他表、sequence、DDL、role membership/inheritance。
- 本实现包新增独立 role provisioning、root Drizzle migration 0004、CI PostgreSQL ACL catalog + 原子 UPSERT / DELETE-denial probe。维护 Worker 身份权限不扩大。
- 21 个 route files / 33 次限流调用仍使用 transitional calendar_runtime；本包不切换 consumer、不移除 cleanupCounter、不启用生产 App Pool 或 Scheduler/Worker。Calendar 过渡权限须待全部 consumer 迁移并完成 cutover admission 后撤销。
- 当前状态 IMPLEMENTED_PENDING_CI；仅在本提交精确 SHA 的 Push CI 与 PR Shared CI 全部通过后标记 CI_VERIFIED。GOV-ARCH-010 仍为唯一 ACTIVE；50 单元矩阵与 PR 合并冻结保持不变。


## CI correction record — request-path identity package (2027-01-01)

- Exact HEAD `85da970a0caa13ab6de47b36f6ebb973fd0aa6e8`; Push CI Run `53150585534` passed.
- PR Shared CI Run `53150593038` failed at the monorepo asset-ownership gate before typecheck/database/build. Root cause: the 3 new tracked paths (0004 ACL migration, 0004 snapshot and ACL assertion script) were not yet registered in `stage-1-g4-asset-ownership-manifest.json`; source and summary trackedBlobCount remained 537 while Git tracked 540.
- Corrective package updates the manifest to 540 with three root-tooling entries and strengthens the request-role ACL contract to explicitly deny privileges on all other public tables and sequences. This run does not verify the new migration or PostgreSQL ACL probe. New exact PR Shared CI is required.


## CI correction record — request ACL gate inventory (2027-01-01)

- Exact HEAD `b0e35c49c9f7417bf454b6bf71ee2328544c86a5`: Push CI Run `53151263614` passed; the asset ownership manifest now includes all 540 tracked blobs and the three new paths.
- PR Shared CI Run `53151271110` passed monorepo ownership and TypeScript checks, then failed at `Enforce audit operation catalog coverage`: the newly added CI-only PostgreSQL ACL assertion script was absent from the canonical `maintenanceScripts` inventory.
- The script is classified as `database-policy-inspection`, `auditRequired=false`, `implementationStatus=test-only`; its UPSERT probe is transaction-rolled-back and it performs no production/business mutation. Add the exact inventory record before rerunning Shared CI. The ACL migration/probe and downstream test/build steps remain unverified by this run.


## CI diagnosis record — Next.js build TypeScript stack overflow (2027-01-01)

- Exact HEAD `efee5adcb95812258c3fa398128daedf03df0bb6` failed authoritative PR Shared CI Run `53152526757` twice (original attempt and failed-job rerun). Both failures reproduce the same TypeScript 5.9.3 `RangeError: Maximum call stack size exceeded` during Next.js production build after standalone `pnpm typecheck`, PostgreSQL migration/ACL gates, and unit/integration tests passed.
- Successful prior combined-head Shared CI Run `53142881342` at `4b05b2a0ae1addf4977ca9d97ceffec03564b544` completed the same Next.js production build. The intervening change set contains no application source changes; it adds the request-role migration/snapshot, ACL assertion script, provisioning/config/docs, and CI ACL gate. The failure is therefore not yet attributed to the new runtime code.
- Diagnostic next step: run `next typegen` before the standalone TypeScript gate so generated App Router route types are fresh and independently checked before `next build`. This will distinguish a generated-route-type input issue from a Next build type-checker-specific failure. No `ignoreBuildErrors`, reduced TypeScript scope, or weakened strictness is permitted.
- G4 remains IN_PROGRESS / IMPLEMENTED_PENDING_CI. No route consumer cutover, cleanupCounter removal, production Pool/Worker/Scheduler activation, or merge action is authorized by this diagnostic.


## CI diagnosis record — Next.js build TypeScript stack overflow after fresh route type generation (2027-01-01)

- Exact HEAD `dc5430539981a747e9e62c397f4ff4c84fedb9ed`; Push CI Run `53154633953` passed, while authoritative PR Shared CI Run `53154638520` failed at Next.js production build.
- `next typegen` completed successfully; standalone `pnpm typecheck`, TypeScript safety policy, audit/governance gates, Drizzle migration/baseline/history/ACL checks, and unit/PostgreSQL integration tests all passed. The production build compiled successfully, then its own TypeScript phase reproduced the same TypeScript 5.9.3 `RangeError: Maximum call stack size exceeded` in `checkBinaryLikeExpressionWorker` / overload applicability.
- This rules out stale generated App Router route types as a sufficient explanation, but does not yet identify the expression/file or establish a TypeScript/Next.js defect.
- The failed job restored `.next/cache` from the existing cache key before running `next build`. The next diagnostic deliberately removes that restored cache immediately before the build, preserving the production TypeScript check, to distinguish stale incremental/build cache state from a reproducible clean-build checker failure.
- No TypeScript strictness, compiler scope, Next.js build type-check, or application behavior is weakened. G4 remains IN_PROGRESS / IMPLEMENTED_PENDING_CI; no route cutover, cleanupCounter removal, production App Pool/Worker/Scheduler activation, or merge action is authorized.


## 2027-01-01 — GOV-ARCH-010 G4 request-path AuthRateLimit identity package CI_VERIFIED

- Exact combined PR #72 HEAD `e2bbb18e7fd33c4c4b56cf645419bbc4614e9e5f`; Push CI Run `53156158041` completed successfully; authoritative PR Shared CI Run `53156165366` / Job `164606125898` completed successfully. All required Shared CI steps passed, including `next typegen`, standalone Typecheck, TypeScript safety, governance/Manifest checks, Drizzle empty baseline and migration chain, historical AuthAuditEvent preservation, `sso_runtime` and `sso_request_runtime` ACL positive/negative checks, Unit/PostgreSQL integration tests, and Next.js production build. PR Agent Review Run `53156165412` was skipped and is not a required quality gate.
- `sso_request_runtime` provisioning and migration `0004_sso_request_rate_limit_acl.sql` are CI_VERIFIED for exact column grants: SELECT(`key`,`count`,`windowStartedAt`), INSERT(`key`,`count`,`windowStartedAt`,`updatedAt`), UPDATE(`count`,`windowStartedAt`,`updatedAt`); DELETE and unrelated table/sequence/schema privileges are denied. The PostgreSQL probe verified initial UPSERT, conflict UPDATE and DELETE denial.
- `sso_runtime` remains maintenance-only. The 21 request routes / 33 calls remain on transitional `calendar_runtime`; no route cutover, cleanupCounter removal, Calendar privilege revocation, production SSO App Pool, Worker or Scheduler activation occurred.
- This closes only the request-path database identity / least-privilege ACL / isolated PostgreSQL UPSERT contract sub-scope. GOV-ARCH-010 and Stage 1 G4 remain IN_PROGRESS; real runtime acceptance remains DEFERRED_TO_STAGE_10.


## CI remediation — traceability matrix row delimiter (2027-01-01)

- Documentation commit `6f7d8394d2e69275e2a20998682b499b2ec4667f` Push CI Run `53157306907` passed; PR Shared CI Run `53157313207` failed only at `docs:check-traceability` / `validateStageProgressMatrix`.
- Root cause: Stage 1 G4 matrix row omitted its final Markdown pipe delimiter, so the parser observed five cells rather than six, omitted key `1:G4`, and consequently rejected the existing implementation changes as lacking an admitted G4.
- Corrective change restores the sixth-cell delimiter only. No policy relaxation, stage-state change, business code change, or test bypass. The corrected exact commit must pass PR Shared CI before the evidence ledger is marked CI_VERIFIED.


## 2027-01-01 — GOV-ARCH-010 G4 request-path identity evidence on corrected governance matrix

- Exact PR #72 HEAD `a9da47a7e0808bdfdb176dd3f028ebd378db7ac6`; Push CI Run `53157605943` succeeded and authoritative PR Shared CI Run `53157610277` / Job `164610672147` completed successfully (117 workflow steps completed; no failed steps).
- The Shared CI run verified the corrected six-cell Stage 1 G4 progress-matrix row and all applicable governance/Manifest gates, Next.js route type generation and TypeScript checks, Drizzle empty baseline and migration/history checks, AuthAuditEvent ownership and both runtime ACL contracts, `sso_request_runtime` UPSERT / DELETE-denial PostgreSQL probes, unit/PostgreSQL integration tests, and Next.js production build.
- This is CI evidence for the exact combined PR head and the existing request-path identity sub-scope. It does not authorize route consumer cutover, `cleanupCounter` removal, Calendar ACL revocation, production SSO App Pool / Worker / Scheduler activation, or merge/retarget actions.
- GOV-ARCH-010 remains the sole ACTIVE Stage 1 G4 work item; Stage 1 G4 remains IN_PROGRESS. Real runtime acceptance remains DEFERRED_TO_STAGE_10. PR #72 remains Open / Ready for Review / Unmerged and retains PR #71 as its base.


## 2027-01-01 — GOV-ARCH-010 SSO request-rate-limit Runtime source package (CI pending)

- 用户批准仅实现 SSO-owned request-rate-limit Runtime 的源码与隔离测试环境支持；生产 Pool、21 个 API routes / 33 次消费者调用切换、cleanupCounter 移除、Worker/Scheduler activation、Calendar transitional ACL revocation 均不在授权范围。
- 新增 `apps/sso/db/request-rate-limit-runtime.ts`：仅使用 `SSO_REQUEST_DATABASE_URL`，强制 `DATABASE_ENVIRONMENT=test` 和 `sso_request_runtime` URL identity；schema projection 仅含 `authRateLimit`，不含 AuthAuditEvent/maintenance cleanup；独立 Pool max=1；close failure terminal。
- 通过 `@carve-time/sso/request-rate-limit-runtime` 公开子路径导出。owner-local bridge + 独立 integration child process 验证数据库身份、真实角色 UPSERT/conflict UPDATE（事务回滚）、Pool lifecycle / terminal close failure。
- 该工作包状态 IMPLEMENTED_PENDING_EXACT_CI。尚未执行本地测试或本地数据库操作；以 PR #72 精确 HEAD 的 Push CI 与 PR Shared CI 为验收证据。CI 成功后只标记该 Runtime source/static + isolated PostgreSQL test sub-scope 为 CI_VERIFIED，不关闭 Stage 1 G4。
- 所有 request routes 仍使用 transitional calendar_runtime；不移除 cleanupCounter，不启用生产 SSO App Pool/Worker/Scheduler，不撤销 Calendar ACL。真实生产 runtime acceptance 仍 DEFERRED_TO_STAGE_10。


## 2027-01-01 — GOV-ARCH-010 SSO request-rate-limit Runtime sub-scope CI_VERIFIED

- Exact final implementation head: `69019b53f537eff5ded22e0a9741c0224092df33`.
- Push CI Run `53162859095`: success. Authoritative PR Shared CI Run `53162866251` / Job `164627161872`: success, all 64 steps completed, no failed steps. PR Agent Review Run `53162866252` was skipped and is non-required.
- Verified: governance / Manifest / package boundary checks; request-runtime static contract; Next.js route type generation and TypeScript safety; Drizzle empty baseline, migrations and historical audit preservation; request and maintenance ACL assertions; Unit and PostgreSQL Integration suites; new SSO request-runtime test against `sso_request_runtime` (database identity, initial insert, conflict update, rollback absence, idempotent close and terminal close failure); post-test ACL/trigger cleanup; Next.js production build.
- CI harness correction history: Shared CI Runs `53162373605` and `53162536962` both failed only at the runtime static contract assertion because the integration runner had not registered the new suite/bridge in the committed tree. Commit `69019b53f537eff5ded22e0a9741c0224092df33` explicitly registers and isolates the suite; the exact final Shared CI passed.
- This marks only the approved SSO request-rate-limit Runtime source/static + isolated PostgreSQL test sub-scope CI_VERIFIED. GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS; the 50-cell matrix is not advanced by this sub-scope.
- No route consumer cutover (21 files / 33 calls), no `cleanupCounter` removal, no production Pool, Worker or Scheduler activation, and no Calendar transitional ACL revocation. PR #72 remains Open / unmerged / base PR #71. Real production runtime acceptance remains `DEFERRED_TO_STAGE_10`.


## 2027-01-02 — GOV-ARCH-010 transitional AuthRateLimit route interface decoupling (CI pending)

- 21 Route Handler files / 33 `enforceAuthRateLimit()` calls no longer pass Calendar `db` / `drizzleDb` as an explicit route-level argument. The public request API is now `enforceAuthRateLimit(request, buckets)`.
- `createAuthRateLimitEnforcer` introduces independent bucket-consumption and cleanup callbacks. This is the approved test seam for an isolated SSO request-role consumer plus a separate Calendar transitional cleanup adapter.
- Production adapter remains bound to root Calendar `applicationDb` for both bucket UPSERT and the legacy cleanup. The 100-consumed-bucket cadence, detached best-effort cleanup, 48-hour cutoff, 429 and Retry-After semantics are preserved. No production SSO Runtime import or fallback path is introduced.
- Added unit coverage for independent consumer/cleanup injection, the 100-bucket cleanup cadence, denied-bucket cleanup, fail-closed 429 / Retry-After, and best-effort cleanup failure. Added a static route boundary policy covering the exact 21-file / 33-call inventory, two-argument API, and prohibition on direct SSO Runtime activation.
- This is interface decoupling and testability only. It does **not** mean production bucket consumption has switched to `sso_request_runtime`. Production Pool/lifecycle admission, route-level PostgreSQL identity/429/concurrency acceptance, Worker activation, cleanup retirement and full Calendar ACL revocation remain separately gated/authorized work.
- Status: IMPLEMENTED_PENDING_EXACT_CI. No local tests or local database operations were run. GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS; 50-cell matrix is unchanged; real runtime acceptance remains DEFERRED_TO_STAGE_10. PR #72 base remains PR #71; no merge or retarget action.


## 2027-01-02 — GOV-ARCH-010 AuthRateLimit route interface decoupling CI_VERIFIED

- Exact final PR #72 head: `ae1a42a55ebc7363fd029478686df59d2b34a4ad`.
- Push CI Run `53275401001`: success. Authoritative PR Shared CI Run `53275405768` / Job `164985596144`: success; all required steps completed, including Typecheck, audit catalog and incremental route audit review, Drizzle baseline/migration/history/ACL gates, unit and PostgreSQL integration tests, audit ACL/test-trigger cleanup, and Next.js production build.
- CI corrections were narrowly scoped: (1) update the existing rollback integration test to inject its transaction through the new enforcer factory; (2) register the new pure static policy in the canonical maintenance-script inventory; (3) constrain the static checker matcher to the current call's bucket array to avoid a false positive across later array literals. No policy or quality gate was weakened.
- The 21 route files / 33 invocations now use the two-argument API. Production still consumes buckets and performs legacy cleanup through Calendar `applicationDb`; the new independent SSO consumer / Calendar cleanup injection seam is test-only. No production `sso_request_runtime` cutover, Pool admission, Worker/Scheduler activation, cleanup retirement, or Calendar ACL revocation occurred.
- This closes the route-interface decoupling + test-injection + static-boundary source sub-scope only. GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS; 50-cell matrix unchanged; real runtime acceptance remains DEFERRED_TO_STAGE_10.
- PR #72 remains Open / Ready for Review / Unmerged and retains PR #71 (`feat/auth-key-infrastructure`) as base. No merge, retarget or history rewrite.


## 2027-01-02 — GOV-ARCH-010 real consumer / transitional cleanup composition test (CI pending)

- Added an isolated PostgreSQL integration case that composes the production `consumeAuthRateLimitBucket` implementation with the real SSO request-role database transaction and a separately injected Calendar cleanup adapter.
- The test asserts the counter transaction runs as `sso_request_runtime`, the cleanup adapter runs as `calendar_runtime`, the real UPSERT increments to two, the second request receives 429 with Retry-After and no-store, and the SSO transaction rollback leaves no persisted bucket.
- The Calendar cleanup adapter executes only the existing strict 48-hour retention DELETE; it is never invoked through the SSO role. The SSO request role continues to have no DELETE grant.
- A test-only structural type bridge is used because the canonical AuthRateLimit table object is shared while the SSO runtime intentionally exposes a narrow Drizzle schema projection. No production database type or runtime import boundary is widened.
- No production route identity cutover, production Pool admission, Worker/Scheduler activation, cleanupCounter removal, Calendar ACL revocation, or merge action is included.
- Status: IMPLEMENTED_PENDING_EXACT_CI. No local tests or local database operations were run. Stage 1 G4 remains IN_PROGRESS; 50-cell matrix unchanged; real runtime acceptance remains DEFERRED_TO_STAGE_10.


## 2027-01-02 — GOV-ARCH-010 request consumer / cleanup composition CI verification

- Current exact PR #72 head: `523093e0fc10579ad081c9c6c27b5ae482426ef8`; branch remains `feat/opaque-rfc9807-prototype`, base remains `feat/auth-key-infrastructure`; PR #72 remains open and unmerged.
- Composition integration test verifies actual AuthRateLimit UPSERT through `sso_request_runtime`, separate transitional cleanup through `calendar_runtime`, first request allow / second request HTTP 429, Retry-After and Cache-Control headers, in-transaction count, and rollback absence.
- Push CI Run `53277327413` succeeded. Authoritative PR Shared CI Run `53277331342` / Job `164991762706` succeeded; all 58 primary steps passed, including Typecheck, PostgreSQL integration tests, AuthRateLimit request/maintenance ACL checks, migration/history gates and Next.js production build. PR Agent Review Run `53277331225` was skipped and is not counted as a pass.
- The test's detached cleanup observation was hardened after review: cleanup errors are captured, the observer is always resolved in `finally`, and the test explicitly asserts cleanup success. This avoids a hanging integration test if the Calendar cleanup adapter rejects; the hardening itself awaits CI on its new exact SHA.
- Stage 1 G4 / GOV-ARCH-010 remains the sole active work item. The 50-cell matrix is unchanged: Stage 1 G0–G3 complete, G4 in progress; Stage 2–10 not started.
- No production route identity cutover, production SSO Pool admission, Worker/Scheduler activation, cleanupCounter retirement, Calendar AuthRateLimit ACL revocation, PR merge, retarget or history rewrite is included or authorized.


## 2027-01-02 — GOV-ARCH-010 split cleanup observer hardening CI verification

- Exact source commit: `304476b3088ba66516e4e71d8767aefcba27fb45` on `feat/opaque-rfc9807-prototype`.
- Push CI Run `53278269264`: success.
- PR Shared CI Run `53278273679` / Job `164994801937`: success; all 64 steps completed successfully, including Typecheck, governance/static gates, Drizzle baseline/history/migration and ACL checks, PostgreSQL integration tests, and Next.js production build.
- PR Agent Review Run `53278273780`: skipped; not counted as a successful review gate.
- The integration test now captures asynchronous Calendar cleanup failures, always resolves the observer in `finally`, and asserts cleanup success. This removes the prior possibility of an indefinitely pending observer when cleanup rejects.
- The source/test hardening is IMPLEMENTED / CI_VERIFIED at the exact SHA above. The preceding real composition assertions remain scoped to isolated test identities and rollback; they do not prove production route cutover or real deployment/runtime acceptance.
- Current PR #72 remains Open / Unmerged; base remains `feat/auth-key-infrastructure`. No retarget, merge, history rewrite, production Pool admission, route identity switch, Worker/Scheduler activation, cleanupCounter retirement, or Calendar ACL revocation was performed.
- Stage 1 G4 / GOV-ARCH-010 remains the sole active work item. The 50-cell matrix is unchanged; real runtime/deployment acceptance remains DEFERRED_TO_STAGE_10.


## 2027-01-02 — GOV-ARCH-010 documentation-head CI retry evidence

- Documentation-only exact head: `4940d22c4b80b0158d738f752d13ae2b16c19875`.
- Push CI Run `53279084906`: success.
- PR Shared CI Run `53279089398`, Attempt 1: failed in the isolated OPAQUE login HTTP integration test `tests/opaque-login-http.integration.test.ts`; valid single-use challenge completion returned HTTP 422 where the test expected HTTP 200.
- The same PR Shared CI run was rerun without source changes (Attempt 2, Job `164999774555`) and completed successfully. This confirms the latest head's PR Shared CI passed on rerun, but does not establish the root cause or eliminate the intermittent-test risk.
- PR Agent Review Run `53279089391`: skipped; not counted as a successful review.
- No source/test policy was weakened and no application source was changed to mask the first failure. The original failed attempt remains part of the CI history.
- This CI result does not advance the Stage 1 G4 governance cell or authorize production SSO request Pool admission, route identity cutover, Worker/Scheduler activation, cleanupCounter retirement, or Calendar ACL revocation.


## 2027-01-02 — GOV-ARCH-010 OPAQUE HTTP suite intermittent 422 diagnosis (fix pending CI)

- Re-examined the failed PR Shared CI log and exact assertion location. The failing `422 !== 200` was at the legacy `/api/account/password` PATCH in `tests/opaque-login-http.integration.test.ts` (the test title mentions OPAQUE login, but the failing assertion was not the OPAQUE login finish request).
- The test generated `enrolledNewPassword` from unconstrained Base64URL random bytes. The production `passwordChangeSchema` requires at least 10 characters and all three character classes: lowercase, uppercase and digit. Base64URL randomness does not guarantee those classes, so the test fixture could occasionally be rejected with HTTP 422.
- Corrected only the test fixture by prefixing the random suffix with `Aa1-`, deterministically satisfying the existing schema while retaining a high-entropy random suffix. No production validation or route behavior was weakened or changed.
- This is a source-level root-cause diagnosis and a deterministic fixture correction; it remains IMPLEMENTED_PENDING_EXACT_CI until the exact PR Shared CI run passes. The previous failed attempt and no-change successful rerun remain historical evidence.
- No production SSO Pool admission, request identity cutover, Worker/Scheduler activation, `cleanupCounter` retirement, Calendar ACL revocation, route behavior change, or merge/retarget action is included.

## 2027-01-02 — GOV-ARCH-010 deterministic password fixture exact-head CI verification

- Exact source head: `88bc4b270113ff12211fe14750733351d828f024`; PR #72 remains on `feat/opaque-rfc9807-prototype`, base `feat/auth-key-infrastructure`, Open / unmerged.
- Root cause was confirmed at the legacy `/api/account/password` PATCH assertion in `tests/opaque-login-http.integration.test.ts`: the unconstrained Base64URL fixture did not guarantee lowercase, uppercase and digit classes required by the existing production `passwordChangeSchema`. The fixture now prefixes the random suffix with `Aa1-`; production validation and route behavior are unchanged.
- Authoritative PR Shared CI Run `53281790897` / Job `165005960143`: success; all 64/64 steps completed, no failed steps. This includes Typecheck, governance/static gates, Drizzle baseline/migration/history and ACL checks, Unit and PostgreSQL integration tests, and Next.js production build.
- Push-triggered workflow Run `53281783954`: open-PR detection succeeded; its Shared CI job was skipped by the existing workflow policy because the branch has an open PR. This skipped job is not counted as a Push CI pass. PR Shared CI above is the passing quality-gate evidence.
- Gemini PR review Run `53281791025` was skipped and is not counted as a successful review gate.
- The deterministic test-fixture correction is now CI_VERIFIED at the exact SHA. No production behavior or validation was relaxed.
- GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS; the 50-cell matrix is unchanged. No production SSO Pool admission, route identity cutover, Worker/Scheduler activation, `cleanupCounter` retirement, Calendar ACL revocation, merge, retarget or history rewrite occurred. Real runtime acceptance remains DEFERRED_TO_STAGE_10.


## 2027-01-02 — GOV-ARCH-010 deterministic fixture evidence-ledger head CI verification

- Exact documentation head: `36d690135ed90b9b163e2fd12ac8b206fa76be98`.
- Authoritative PR Shared CI Run `53284498781` / Job `165014608094`: success; all 64/64 steps completed with no failed steps.
- The documentation ledger now records the exact source-head Shared CI result for `88bc4b270113ff12211fe14750733351d828f024`, including the correct diagnosis that the intermittent HTTP 422 occurred at the legacy password PATCH fixture assertion and not at OPAQUE login finish.
- The documentation commit is CI_VERIFIED. Push-triggered Shared CI was skipped by the open-PR policy; that skipped job is not counted as a Push CI pass. PR Shared CI is the authoritative passing gate for this head.
- GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS. The 50-cell matrix and merge freeze are unchanged. No production Pool admission, route identity cutover, Worker/Scheduler activation, cleanupCounter retirement, Calendar ACL revocation, merge, retarget or history rewrite occurred. Real runtime acceptance remains DEFERRED_TO_STAGE_10.


## 2027-01-02 — GOV-ARCH-010 documentation-ledger head CI verification

- Exact documentation head: `d6b6fdd2a4005eaf807a519d1e9597febfb993be`.
- Authoritative PR Shared CI Run `53286051936` / Job `165019652734`: success; all 64/64 steps completed, no failed steps.
- This exact head's Shared CI passed the applicable governance/static checks, TypeScript and route checks, Drizzle baseline/migration/history and ACL checks, unit/PostgreSQL integration suites, and Next.js production build.
- The Push-triggered workflow's Shared CI job was skipped under the existing open-PR policy; the PR Agent Review job was also skipped. Neither skipped job is counted as a pass. PR Shared CI is the authoritative successful quality-gate result.
- PR #72 remains Open / Unmerged and keeps `feat/auth-key-infrastructure` as its base. No merge, retarget, history rewrite, production SSO Pool admission, route identity cutover, Worker/Scheduler activation, `cleanupCounter` retirement, or Calendar ACL revocation occurred.
- GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS; the 50-cell matrix is unchanged. Real runtime/deployment acceptance remains DEFERRED_TO_STAGE_10.


## 2027-01-02 — GOV-ARCH-010 production request Pool admission / process lifecycle approval and implementation

- 用户明确批准设计并实现 `sso_request_runtime` 生产 Pool admission 与进程级生命周期接入。授权仅覆盖 runtime source admission 与 host lifecycle，不包含 21 个 API route files / 33 次调用的生产身份切换、cleanupCounter retirement、Calendar AuthRateLimit ACL revocation 或 Worker/Scheduler activation。
- 已核对当前部署形态：Dockerfile 运行 Next.js standalone `server.js`；Next.js 16.4.6 standalone server 的 SIGTERM/SIGINT cleanup 顺序是先关闭 HTTP listener 并 drain in-flight requests，再关闭 Next server，最后调用 `process.exit`。因此采用 wrapper entrypoint 在 Next 自身 drain 完成后 await SSO Pool close，不覆盖 Next signal handler，也不引入 custom HTTP server。
- 本次源码实现包括：production getter 只接受 `DATABASE_ENVIRONMENT=production` + `NODE_ENV=production` + managed standalone process marker；保持 `SSO_REQUEST_DATABASE_URL` 的角色校验、AuthRateLimit-only schema projection 与 max=1；instrumentation 只注册 shutdown callback、不 eager create Pool；standalone entrypoint 在 Next 最终 exit 前 await runtime close；close failure terminal、无 retry/recreate，原成功退出改为非零退出。
- 新增 standalone lifecycle 单元测试、100% coverage policy 与静态 source contract，并接入 Shared CI；更新 Docker standalone command。没有切换任何 route consumer，没有移除 legacy cleanup，没有改变 ACL。
- 真实生产 PgBouncer/DB、真实容器 SIGTERM/SIGINT、HTTP drain/Pool close 端到端时序与部署平台验收明确 DEFERRED_TO_STAGE_10。
- 本次完整工作包已写入 ADR-038 §15、Asset Ownership Manifest 与本执行台账；source 与 CI 状态以本工作包精确 commit SHA / PR Shared CI 为准。PR #72 保持 Open / Draft / Unmerged，base 仍为 `feat/auth-key-infrastructure`。50-cell matrix 不变，Stage 1 G4 继续 IN_PROGRESS。


## 2027-01-02 — GOV-ARCH-010 request Pool production admission/process lifecycle exact-head CI verification

- Exact source/test head: `7470a3219b4670a6777674d465b218b3b4cb69d0`; PR #72 remains Open / Unmerged, base `feat/auth-key-infrastructure`, no merge/retarget/history rewrite.
- Authoritative PR Shared CI Run `53292360413` / Job `165039464925`: SUCCESS, 66/66 steps completed. Asset ownership and monorepo boundary checks, Drizzle ownership, SSO ACL, Worker static contract, new request Pool production admission/process lifecycle static contract, both 100% coverage gates, TypeScript typecheck, Unit/PostgreSQL integration tests and Next.js production build all passed.
- CI remediation history: Run `53291544559` failed because Manifest source trackedBlobCount remained stale; Run `53291899563` failed because summary count was 552 instead of 549; Run `53292183471` failed because a negative mutation test used single-match replace on a repeated fragment and aborted before complete policy coverage. The corresponding corrections landed in `a915034e57ca1bfb5a802d11233eb461900d3fd8`, `029c0388de5724179df1c36cb29f5f7656ca8a5c` and `7470a3219b4670a6777674d465b218b3b4cb69d0`; no quality gate was weakened.
- Push-triggered Shared CI and Gemini PR review were skipped under the existing open-PR workflow policy; neither is counted as a pass. The PR Shared CI result above is authoritative.
- The production Pool admission/process lifecycle source/static + isolated-test sub-scope is now CI_VERIFIED. Production Pool creation remains lazy and no current route consumer has switched to `sso_request_runtime`.
- Explicit exclusions remain: route identity cutover (21 routes / 33 calls), legacy `cleanupCounter` retirement, Calendar AuthRateLimit ACL revocation, Worker/Scheduler production activation. Real PgBouncer/database, real container signal shutdown and production HTTP-drain/Pool-close end-to-end acceptance remain `DEFERRED_TO_STAGE_10`.
- Stage 1 G4 / GOV-ARCH-010 remains IN_PROGRESS; the 50-cell governance matrix and merge freeze are unchanged.


## 2027-01-02 — GOV-ARCH-010 request Pool lifecycle documentation-head verification and consumer-cutover design

- The previous documentation head `1dd099bacb9e153b09bfd7fe376eb4431ec380b8` passed authoritative PR Shared CI Run `53292962920`: SUCCESS, 66/66 steps, no failed steps. PR #72 remains Open / Unmerged, base `feat/auth-key-infrastructure`; no merge, retarget or history rewrite.
- Production `sso_request_runtime` Pool admission/process lifecycle source/static + isolated-test scope remains CI_VERIFIED at source head `7470a3219b4670a6777674d465b218b3b4cb69d0` (PR Shared CI Run `53292360413`, 66/66) and its governance documentation is now itself CI_VERIFIED at `1dd099b...`.
- Added ADR-038 §16 as a proposal only: exact inventory of 21 Route Handler files / 33 calls; a single atomic central adapter switch; SSO request-role consumption; Calendar-owned legacy cleanup retained separately; no fallback on SSO failure; route-level HTTP/DB acceptance requirements and Stage 10 runtime deferrals.
- No route consumer was switched. Production request consumption remains on Calendar `applicationDb`; `cleanupCounter` and Calendar cleanup remain unchanged. No Calendar ACL was revoked; no Worker/Scheduler was activated. The proposal explicitly requires separate user approval before the central consumer adapter changes.
- Stage 1 G4 / GOV-ARCH-010 remains the sole ACTIVE work item; the 50-cell matrix remains Stage 1 G0–G3 COMPLETE, Stage 1 G4 IN_PROGRESS, Stage 2–10 NOT_STARTED. The production Pool is still lazy and no production Pool has been instantiated by this work.
- Real production PgBouncer/database, container signal/HTTP-drain/Pool-close, live request traffic, production secrets/config and deployment acceptance remain `DEFERRED_TO_STAGE_10`.


## 2027-01-02 — GOV-ARCH-010 SSO maintenance Worker isolated PostgreSQL runtime sub-scope (implementation pending exact CI)

- 本批继续 Stage 1 G4 / GOV-ARCH-010 唯一 ACTIVE 工作项；不启动新的并行治理工作项。
- 维护 Worker 入口新增硬性 DATABASE_ENVIRONMENT=test 准入，并校验 SSO_DATABASE_URL 必须为 PostgreSQL 且数据库角色精确为 sso_runtime。这使 Worker 当前只能在隔离 CI 测试环境运行；canonical maintenance operation catalog 仍保持 implementationStatus=planned。
- 修复取消竞态：单条 DELETE 返回后、写入 SUCCEEDED 前再次检查 AbortSignal。若信号在 DELETE 等待行锁/执行期间到达，则抛出取消错误，使清理事务回滚；随后在独立事务写入 FAILED，并按既有规则 await Pool close。
- 扩展现有隔离 SSO PostgreSQL integration child process：以真实 sso_runtime 角色运行 Worker；使用测试 RSA 私钥和进程内 JWKS fixture 验证真实 RS256/issuer/audience/subject/expiry 路径；覆盖 512 个过期桶删除、较新桶保留、workload actor 与 STARTED/SUCCEEDED 审计、advisory-lock overlap、statement-timeout 回滚/FAILED、DELETE 等待期间取消回滚/FAILED。
- 测量值以 CI 输出记录；不把测试 fixture 解释为真实 OIDC provider 网络验收，也不把 CI disposable PostgreSQL 解释为生产运行验收。
- 当前 source/test/docs 状态：IMPLEMENTED_PENDING_EXACT_CI。必须以本工作包 exact PR Shared CI 结果决定是否转为 CI_VERIFIED。
- 明确未做：未切换 21 routes / 33 calls；未移除 cleanupCounter；未撤销 Calendar AuthRateLimit ACL；未激活生产 Worker/Scheduler；未改变 canonical operation catalog planned 状态；真实 provider、Scheduler retry/backoff、PgBouncer、生产规模/运维与部署验收继续延期 Stage 10。


- 测试传输层调整：取消对 globalThis.fetch 的 monkey-patch，改由 apps/sso/tests owner-local bridge 注入仅限 DATABASE_ENVIRONMENT=test 的 fetcher；Worker 生产入口仍固定使用进程原生 fetch。注入仅替换 JWKS transport，不绕过 RS256 签名、issuer/audience/subject/expiry/key selection 验证。该调整用于消除 CI 中全局 fetch 绑定/网络时序的不确定性。


## 2027-01-02 — GOV-ARCH-010 G4 Worker isolated PostgreSQL runtime exact-head CI_VERIFIED

- Exact PR #72 HEAD `e8f17e7c700ba53ce0fa57b28ecb3b573382f9e6`; authoritative PR Shared CI Run [`53301443947`](https://github.com/lza/calendar/actions/runs/53301443947), job `Shared CI quality gates / Typecheck, PostgreSQL tests and build`, completed SUCCESS with 66/66 steps and zero failed steps.
- The previous lock-wait observer depended on `pg_stat_activity` fields that were not reliably visible to the non-superuser test observer. It now detects the Worker's ungranted transaction-ID lock through `pg_locks` joined to `pg_stat_activity`, scoped by the Worker `application_name`; timeout and cancellation cases retain their rollback and terminal-failure assertions.
- Mark only the Worker isolated PostgreSQL runtime sub-scope CI_VERIFIED. This does not close GOV-ARCH-010 or Stage 1 G4, advance the 50-cell matrix, authorize request consumer cutover, retire `cleanupCounter`, revoke Calendar ACLs, or activate a production Worker/Scheduler. Real runtime/deployment acceptance remains DEFERRED_TO_STAGE_10.
- PR #72 remains Open / Draft / Unmerged, based on `feat/auth-key-infrastructure`; PR #71 and the merge-freeze order remain unchanged.


## 2027-01-02 — GOV-ARCH-010 G4 documentation clarification and canonical schema ownership exact-head CI verification

- The documentation head `81d90d971e8d8500afb173705020e56a68792b48` passed authoritative PR Shared CI Run [`53303511695`](https://github.com/lza/calendar/actions/runs/53303511695): SUCCESS, 66/66 steps, zero failed steps. Push CI Run `53303506316` also succeeded.
- ADR-038 §10.2 and Blueprint §§130.10.18 / 130.10.25 now record the canonical AuthAuditEvent declaration ownership correction as CI_VERIFIED, based on implementation/test HEAD `e8f17e7c700ba53ce0fa57b28ecb3b573382f9e6` and PR Shared CI Run `53301443947` (66/66).
- ADR-038 §19 clarifies the evidence boundary: Worker execution, retention, audit lifecycle, advisory-lock overlap, timeout rollback and cancellation rollback have isolated CI PostgreSQL evidence; live external OIDC/JWKS trust, production-equivalent PgBouncer/database, Scheduler operations, deployed process lifecycle, production capacity and operational recovery remain DEFERRED_TO_STAGE_10. The Worker catalog remains `implementationStatus=planned`.
- This closes only the documentation and canonical schema-ownership evidence sub-scopes. GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS; the 50-cell matrix remains Stage 1 G0–G3 COMPLETE, Stage 1 G4 IN_PROGRESS, Stage 2–10 NOT_STARTED. No request consumer cutover, `cleanupCounter` retirement, Calendar ACL revocation, production Worker/Scheduler activation, merge, retarget or history rewrite is authorized.


## 2027-01-02 — GOV-ARCH-010 approved central SSO request-consumer cutover

- 用户明确批准 ADR-038 §16 所述单一 central adapter 原子切换，授权仅限请求路径 bucket consumption 及 §§16.2–16.3 指定的非生产验收。
- central `lib/auth-rate-limit.ts` 已改为通过 `getSsoRequestRateLimitRuntime().database` 调用现有 `consumeAuthRateLimitBucket`。全部 21 个 Route Handler 文件 / 33 次调用继续使用原两参数接口；没有 route-local SSO imports 或 consumer 分裂。
- SSO runtime/连接/权限/UPSERT 失败不捕获、不 fallback 到 Calendar；请求保持 fail-closed。
- Calendar legacy cleanup 仍绑定 Calendar `applicationDb`，保留 `cleanupCounter`、每 100 次消费的 detached best-effort 清理及原 48 小时谓词。`sso_request_runtime` 仍无 DELETE；没有撤销 Calendar ACL。
- 新增静态边界门禁，要求 central consumer 使用 SSO request runtime 并拒绝 Calendar-backed bucket consumption；新增隔离 PostgreSQL integration case，调用真实导出的 `enforceAuthRateLimit`，检查 SSO request role、持久化 count、429 / Retry-After / Cache-Control，并检查 runtime admission 失败时不发生 Calendar fallback 写入。
- Source / test / governance docs 已提交到 PR #72 分支；central adapter source commit `10092aab47de8b3629f0a8c48692309115f5fc54`。后续支持提交：static policy `4182ac586dba8f7868232fc0348e5967e85bde09`、policy test `8168303ffbddb009bdfc45443dfc84df6265743e`、integration test `f9031a76486c3ccd3593edc3449a504eb1bc6bbc`、ADR `0471fbcb66388ed967f25e03b500a020c465776e`、blueprint `37b86f6d7e0c10746c9b288d7f3b7f63a2f7c4fe`。
- 当前工作包状态：IMPLEMENTED / CI_VERIFIED（精确验收证据见下方后续记录）。隔离 CI PostgreSQL / HTTP 证据不得描述为 Stage 10 真实生产运行验收。
- 仍需独立批准的事项：`cleanupCounter` retirement、Calendar AuthRateLimit ACL revocation、production Worker/Scheduler activation。无 PR merge、retarget 或 history rewrite；50-cell matrix 不变，Stage 1 G4 仍 IN_PROGRESS。

## 2027-01-02 — GOV-ARCH-010 central SSO request-consumer cutover exact-head CI_VERIFIED

- Exact PR #72 HEAD for source/static/HTTP-suite acceptance: `a24075b289acaa2ccc004ea03e82e07c92517e95`.
- Authoritative PR Shared CI Run [`53307385463`](https://github.com/lza/calendar/actions/runs/53307385463), Job `165086627377`: **SUCCESS**, all 66/66 steps completed, zero failed steps.
- The job logs confirm actual execution and success of `tests/account-management-http.integration.test.ts`, the central adapter isolated PostgreSQL test `central request adapter consumes through sso_request_runtime and fails closed without Calendar fallback`, and `tests/opaque-login-http.integration.test.ts`.
- The route-boundary test now maps all 21 registered rate-limit route files to the two actual Next.js HTTP integration suites; the route source inventory remains exactly 33 calls through the central two-argument interface. The central PostgreSQL test proves actual exported-adapter use, `sso_request_runtime` role, persisted bucket increments, allow/429 response headers and no Calendar fallback on runtime admission failure.
- The first cutover CI attempt at commit `31bb50f03d0f40f9d822ee58b19c5d82ace7f404` failed Typecheck because the narrow SSO schema projection was not assignable to the root aggregate Drizzle Database generic (`TS2379`). The explicit boundary cast to the existing shared `Database` type was added at `b9b2d9afb5bf50c8fb3314685d8b4c9d05dc09c8`; the static policy and fixture were aligned in `babd4da60ed4cbf0b8b256114cc0b98fc00d320b` and `e0cc219ca9e6fa5c8f3aff0aec23182189b28312`. No `any`, runtime fallback or policy relaxation was introduced.
- Status: central request-consumer source/static/isolated PostgreSQL/HTTP-suite sub-scope **IMPLEMENTED / CI_VERIFIED** at the exact head above. This does not close GOV-ARCH-010 / Stage 1 G4 or the 50-cell matrix.
- Remaining separate approval boundaries: `cleanupCounter` retirement, Calendar AuthRateLimit ACL revocation and production Worker/Scheduler activation. Real PgBouncer/database, live production traffic, deployment secrets/configuration and real container HTTP-drain/Pool-close remain `DEFERRED_TO_STAGE_10`. No merge, retarget or history rewrite.

## 2027-01-02 — GOV-ARCH-010 Worker / Scheduler activation-readiness preparation approved

- User approved readiness preparation only. This is not approval to select/provision a Scheduler provider, create production resources/credentials, deploy or invoke the Worker, relax its test-only admission guard, stop legacy cleanup, revoke Calendar ACLs, or activate production runtime.
- Reconciled current architecture scope in ADR-038 §20 and Blueprint §130.10.27. The current baseline is explicit: Worker/OIDC source and isolated PostgreSQL evidence are CI_VERIFIED; central request consumer uses `sso_request_runtime`; Calendar cleanup remains on Calendar `applicationDb` with `cleanupCounter` unchanged.
- Preserved the canonical maintenance operation catalog status `implementationStatus=planned`; no production Scheduler/Worker resource or credential was created, and no production runtime was invoked.
- Readiness checklist covers provider-neutral OIDC trust inputs, secretless token acquisition, network policy, database identity/connection budget, timeout inequalities, no-queue concurrency, retry/backoff, alerting and operational ownership.
- The eventual cleanup ownership transition remains a separate explicit decision: coordinated legacy cleanup retirement and SSO Worker/Scheduler activation, followed by Calendar AuthRateLimit ACL revocation only after the Calendar cleanup consumer is proven absent.
- Live external OIDC/JWKS, production-equivalent database/PgBouncer, deployed Scheduler retry/no-queue behavior, alerts/recovery, production scale and real deployment/process lifecycle remain `DEFERRED_TO_STAGE_10`.
- Status: READINESS PREPARATION IN PROGRESS / NOT ACTIVATED. GOV-ARCH-010 and Stage 1 G4 remain IN_PROGRESS; 50-cell matrix and merge-freeze order unchanged. PR #72 remains based on PR #71; no merge, retarget or history rewrite.


## 2027-01-02 — GOV-ARCH-010 Worker / Scheduler readiness contract and document-governance correction

- Added the provider-neutral readiness contract at `docs/security/sso-rate-limit-worker-scheduler-readiness.md`, covering workload identity/JWKS trust, secretless token acquisition, network policy, SSO database identity, Pool and timeout budgets, concurrency=1/no queue, at most three total attempts, bounded backoff/jitter, alerts, operational ownership/recovery, atomic cleanup ownership transition/rollback, and the Stage 10 acceptance register.
- Reconciled `docs/security/maintenance-operation-inventory.md` with the current implementation: Worker/OIDC source and isolated PostgreSQL CI evidence exist; the Worker remains test-only; Calendar `cleanupCounter` and transitional ACLs remain unchanged; canonical catalog status remains `implementationStatus=planned`.
- Extended the existing Worker static contract checker and tests to read the ADR, Blueprint, inventory and readiness contract together, assert the preparation-only boundaries, and reject stale pre-implementation inventory statements. No runtime behavior, Worker admission, database role, ACL, Scheduler resource or production credential was changed.
- Initial PR Shared CI Run `53312442453` stopped at `docs:check-registry` because the new Markdown readiness document had not yet been classified in `DOCUMENT-STATUS-REGISTRY.json`. This was a document lifecycle registration omission, not a source, typecheck or PostgreSQL test failure. The document is now registered as ACTIVE; the registry gate is included in the next exact-head CI run.
- Readiness status remains **READINESS PREPARATION IN PROGRESS / NOT ACTIVATED** until the exact-head CI passes and all preparation checks are reconciled. This does not close GOV-ARCH-010 / Stage 1 G4, advance the 50-cell matrix, authorize production activation, or alter the merge-freeze order.


- Follow-up exact-head CI Run `53312707569` passed the document lifecycle registry after the new readiness document was registered, then failed the monorepo asset-ownership boundary because the new tracked document was absent from the Stage 1 G4 asset manifest and its tracked-blob/owner totals. Corrected the manifest entry and totals (550 tracked blobs; root-tooling 230) and reconciled the stale purpose text to the already-completed `sso_request_runtime` central request-consumer cutover. No application source, runtime behavior, database ACL or production boundary was changed. A new exact-head PR Shared CI run is required.


- The next exact-head PR Shared CI Run `53313015283` passed document lifecycle registration and the asset ownership manifest after those corrections. It then exercised the new readiness static contract successfully, but the dedicated 100% coverage gate found 97.78% branch coverage because the two negative branches for rejecting stale pre-implementation inventory text were not yet directly exercised. Added explicit negative assertions for both stale statements; no checker condition was removed or weakened. Awaiting a new exact-head PR Shared CI result.


- The exact-head PR Shared CI Run `53313232386` passed the document registry, asset ownership manifest and Worker readiness static-policy 100% coverage checks (including both new negative stale-text branches). It then failed the older ADR-038 G3 inventory-parity checker because that checker still required the pre-G4 sentence claiming no Worker/Scheduler/runtime implementation existed. Updated the G3 policy's inventory clauses to require the current G4 source/test-only state, central `sso_request_runtime` consumer and unchanged Calendar cleanup/ACL boundary. The G3 test derives its mutation coverage from the canonical REQUIRED fragments, so it continues to exercise every required clause; no G3 architectural requirement was removed. A new exact-head PR Shared CI run is required.


## 2027-01-02 — GOV-ARCH-010 readiness static reconciliation and exact-head CI passed

- PR #72 exact head `f95c1e7aaa14c2114b4c5b874113f52063ffba56` passed PR Shared CI Run `53313485212`: 66/66 steps, zero failures, including TypeScript, unit/PostgreSQL integration tests, static governance checks and build.
- Final source/config review reconfirmed the Worker `DATABASE_ENVIRONMENT=test` guard, explicit enable flag, dedicated `sso_runtime` identity, OIDC-before-Pool ordering and canonical catalog `implementationStatus=planned`.
- Repository tree review found no Scheduler/Cron production deployment resource candidates. This is a bounded source-tree observation only.
- Calendar `cleanupCounter`, cadence and Calendar `applicationDb` callback remain unchanged; no Calendar AuthRateLimit ACL was revoked. No production Scheduler, Worker, credential, endpoint or resource was created or invoked.
- Readiness documentation/static reconciliation is advanced, but provider-specific review, production workload identity/database configuration, atomic ownership transition and Stage 10 runtime acceptance remain outstanding. Status: READINESS PREPARATION IN PROGRESS / NOT ACTIVATED. GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS; the 50-cell governance matrix and merge-freeze order are unchanged.

## 2027-01-02 — GOV-ARCH-010 candidate cleanup ownership-transfer protocol

- Continued the approved readiness-only work by documenting a provider-neutral candidate sequence and rollback protocol in the Worker/Scheduler readiness contract §5.1, with matching ADR-038 §20.6 and Blueprint §130.10.27 references.
- Identified a concrete prerequisite: Calendar cleanup currently runs through a detached/best-effort callback, so disabling future scheduling alone cannot prove that an already-started cleanup has drained. A verifiable drain mechanism or equivalent evidence is required before any future SSO Worker activation.
- Candidate order for separate review: quiesce Calendar cleanup while preserving request consumption; drain/prove no in-flight Calendar cleanup; separately approve and enable SSO Worker/Scheduler; perform Stage 10 runtime verification; then separately revoke Calendar AuthRateLimit DELETE. Rollback disables and drains SSO before restoring Calendar cleanup. No overlapping cleanup owners are permitted; acceptability of a no-owner interval remains unresolved.
- This is a design proposal, not an execution approval. No runtime code, admission guard, Scheduler resource, credential, database role, ACL, Calendar cleanup behavior or operation-catalog status changed. implementationStatus=planned; GOV-ARCH-010 / Stage 1 G4 remain IN_PROGRESS; Stage 10 runtime acceptance remains deferred.
- Exact-head CI for this documentation batch is pending; no PR state, base, merge state or branch history was changed.

## 2027-01-02 — GOV-ARCH-010 distributed cleanup drain-proof constraints

- Source review confirmed Calendar cleanup is launched as detached/best-effort work from the request enforcer, while the SSO Worker uses a transaction-scoped advisory lock. Expanded the readiness contract §5.2, ADR-038 §20.7 and Blueprint §130.10.27 to record distributed drain requirements.
- A process-local in-flight Promise registry alone cannot prove quiescence if multiple Calendar application processes/replicas can execute cleanup. A shared Calendar/Worker advisory lock is only a mutual-exclusion safety net; it does not retire Calendar as an owner. Calendar DELETE ACL revocation is a final privilege reduction, not proof that already-running statements have drained.
- Future design must combine a distributed stop-new-Calendar-cleanup control with verifiable drain/acknowledgement across all live instances and explicit fail-closed treatment for rolling deploys, autoscaling, crashed instances and partitions. If quiescence cannot be proved, do not activate Worker or revoke ACLs.
- Documentation/design only. No runtime code, advisory-lock behavior, process gate, DB role, ACL, Calendar cleanup semantics, Scheduler or production resource changed. Separate architecture review and approval remain required; Stage 1 G4 remains IN_PROGRESS.
- Exact-head PR Shared CI for this documentation update is pending.


## 2027-01-02 — GOV-ARCH-010 distributed cleanup drain candidate review

- 核对 PR #72 精确 HEAD affb34c92268c1f7f32720a7d01b4203b43dd2 的 PR Shared CI Run 53316151567：SUCCESS，66/66 steps，零失败。
- 源码复核确认 Calendar cleanup 当前仍是 request enforcer 发起的 detached/best-effort 直接 DELETE；SSO Worker 使用独立 transaction-scoped advisory lock。两者当前均未使用共享的 Calendar stop-new/drain control。
- 在 readiness contract §5.3 增加 database control-row stop-and-drain 候选方案，并同步 ADR-038 §20.8、Stage 1 G4 blueprint、中央 traceability matrix 与本台账。核心候选语义：gate-aware Calendar cleanup 在 READ COMMITTED 事务内 SELECT FOR SHARE + DELETE；control-plane disable UPDATE 与 share locks 冲突，等待已准入清理事务完成；提交 disabled 后后续 gate-aware cleanup 不再 DELETE；Worker 只能在该提交后另行批准启用。
- 识别关键限制：任何 stale/ungated Calendar 实例都能绕过控制行。因此所有 cleanup producers 必须先部署 gate-aware 代码并证明旧实例已排空；如果平台无法证明，则该机制不足，保持 Worker disabled。锁/语句超时、缺失/未知控制状态均 fail closed。ACL REVOKE 不能替代 in-flight drain proof。
- 本轮仅为设计提案与治理记录；未创建表/迁移/角色，未修改 runtime、advisory lock、cleanupCounter、cadence、ACL、Worker guard、Scheduler、生产资源或 operation catalog。GOV-ARCH-010 / Stage 1 G4 继续 IN_PROGRESS；Stage 2–10 未启动；50 单元矩阵状态不变。
- PR #72 保持 Open / Unmerged，base feat/auth-key-infrastructure；未合并、未 retarget、未改写历史。当前候选协议尚未批准实施，下一步仅在同一 ACTIVE 工作项内完成行锁语义/失败模式审查与隔离 PostgreSQL 测试设计。


## 2027-01-02 — GOV-ARCH-010 database-enforced drain variant review

- 已核实 migration 0001 将 calendar_runtime 授予 public schema 全表 SELECT/INSERT/UPDATE/DELETE，并配置同样的 default privileges；migration 0003 只收紧 sso_runtime 的 AuthRateLimit ACL，并未撤销 calendar_runtime 的 AuthRateLimit DELETE。因此旧 Calendar binary 仍可绕过应用层控制行，直接执行现有 DELETE。
- 在 readiness contract §5.4 / ADR-038 §20.9 增加更强的候选变体：由专用 non-login、least-privilege function owner 持有 AuthRateLimit DELETE；Calendar runtime 仅 EXECUTE 固定 search_path、完全限定对象、无动态 SQL 的 SECURITY DEFINER cleanup function；函数在单事务内锁定/验证控制行并执行 48h DELETE；Calendar effective direct DELETE（包括继承/PUBLIC 路径）被撤销，旧 binary 直接 DELETE 将在数据库层 fail closed。
- 该变体仍未批准。部署函数调用代码、切换 direct DELETE ACL、排空已在执行的旧 SQL、函数 owner 权限隔离及 concurrent sso_request_runtime UPSERT 影响均需独立 PostgreSQL 多 Pool 测试和审查；若 ACL 锁行为导致请求路径不可接受阻塞，或无法证明 legacy in-flight DELETE 已完成，应拒绝此方案。
- 另一候选 §5.3 row-lock protocol 仍有旧二进制绕过风险；control-row app-level gate 不可单独作为完整 drain proof。两个方案都不是实施决定。
- 未创建角色/函数/表/迁移，未更改任何 ACL、runtime、调用点、cleanupCounter、Worker guard、Scheduler 或 production resources；canonical operation catalog 仍 planned。Stage 1 G4 / GOV-ARCH-010 保持 IN_PROGRESS；Stage 2–10 未启动。
