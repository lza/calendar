# 全平台技术架构复审与整改分流（2026-12-27）

> 复审性质：阶段 1 G1 的只读架构证据审查。基线提交：`ed7a0443cdd3c89ab50416772afa395832bcfe2e`。
> 结论：总体技术方向可保留；当前主要风险不是缺少更多基础设施，而是目标架构与实际工程边界之间存在落差，以及跨数据库授权/审计协议仍需明确。本文只记录事实、差距、阶段归属和验收条件，不授权提前实施阶段 2–10 工作。

## 1. 复审原则与范围

- 区分 APPROVED / DOCUMENTED / IMPLEMENTED / CI_VERIFIED / RELEASE_ACCEPTED；文档目标不能冒充实现。
- 以 GitHub 仓库指定 SHA 的文件、目录、配置和现有测试为证据；未看到的实现一律记为 PENDING。
- WP0 已关闭；本次属于阶段 1 G1 的架构文档审查与整改分流，不重开 WP0，也不借复审提前执行后续阶段任务。
- 继续使用唯一全局架构索引、ADR、GOV ID、十阶段 × G0–G4 中央矩阵和项目执行台账。
- 暂不引入 Kafka、Redis、Service Mesh、独立搜索引擎或额外 ORM。现有 PostgreSQL、Drizzle、Outbox/Receipt、平台 SDK 和 OpenTelemetry 标准优先；新组件必须先有量化需求、容量/故障证据和批准 ADR。

## 2. 证据基线：当前实现与目标架构的差异

| 领域 | 当前仓库可确认事实 | 目标状态 / 差距 | 责任阶段 |
|---|---|---|---|
| 工程拓扑 | 根目录 Next.js 应用；没有 pnpm workspace、`apps/sso`、`apps/calendar`、独立 contracts/SDK 工程目录 | Monorepo 目标仍是设计，不是已完成拆分；须建立应用依赖方向、独立 build/typecheck/test/config | 阶段 1；具体拆分阶段 6/7 |
| PEP/PDP | `proxy.ts` 负责 Origin/CSRF/安全头等入口保护；业务路径仍有 `lockAdmin()` 和直接角色检查；审计 writer 仍有业务侧调用 | 统一 PEP 必须成为 Route/Service/Worker/maintenance 的受控服务端执行边界；UI 和 Proxy 不能替代 PEP | 阶段 8；模块准入规则由阶段 1 文档约束 |
| 数据库边界 | 当前单体共享 Drizzle schema、migration、连接池和数据库；Calendar 路径仍访问 AuthAuditEvent | SSO 与 Calendar 独立数据库后，禁止跨库直接读写；必须明确事件与审计所有权 | 阶段 6/7 |
| 跨库审计 | 目标规范已有 Outbox/Receipt 原则；当前未形成 SSO/Calendar 两个数据库之间的完整可靠投递/回执/恢复闭环 | 本地业务变更与 Outbox 同事务；远端至少一次投递、幂等去重、签名来源、Receipt 和积压恢复 | 阶段 6；统一执行语义阶段 8；故障演练阶段 10 |
| 授权 Fence | 文档定义 COMMIT_GRANTED / REVOKE_COMMITTED 与 Execution Fence；未见可验收的跨库线性化运行时 | 明确许可签发、消费、业务提交、撤权排空、过期、崩溃恢复及争议仲裁点；单次短 TTL/Token 不足以证明撤权竞态安全 | 阶段 8；安全并发验收阶段 10 |
| 逻辑引用 | WP0 盘点 24 表、31 个候选引用字段；schema 盘点不证明服务层所有权/状态/并发语义 | 建立逐引用 owner、scope、lifecycle、concurrency、failure semantics 和测试证据 | 阶段 4；跨库引用阶段 6；租户授权阶段 8 |
| RLS / Tenant Context | 目标要求必要时使用 RLS；尚无完整的逐表适用性与连接池上下文负向验收证据 | 明确强制 RLS 表、应用层授权表、全局表；可信 Tenant Context 使用事务局部设置，验证连接复用/回滚/后台任务，Runtime 不得绕过 RLS | 阶段 2（语义与数据分类）；阶段 8（执行和负向测试） |
| Subject / Session | 已有身份/Session 设计与实现候选，但统一新模型、认证强度和超时策略仍需按权威 ER/安全规范核验 | 明确邮箱规范化/验证、Subject 生命周期、Credential 版本、idle/absolute timeout、authTime、assurance level、设备信任与撤销 | 阶段 2 |
| API / SDK 契约 | 目标架构已有 contracts/SDK 方向；尚未证明 OpenAPI 生成、兼容性策略和跨应用消费者契约门禁完整 | 契约版本化、破坏性变更检查、消费者兼容测试、稳定错误语义、服务端/客户端 DTO 分层 | 阶段 1（契约基线）；阶段 6/7（消费者实现）；阶段 10（端到端兼容验收） |
| PgBouncer | `serverless-runtime-hard-requirements.md` 明确生产应用、Worker、Migration Job 均必须经过 PgBouncer；部署架构中的概括性表述以该硬约束文件为准，未构成未解决的规范冲突 | 当前尚无 PgBouncer 生产部署、transaction/session 双池和 Drizzle/advisory-lock 兼容性验收；Migration 必须经独立 session-pooling 端点 | 阶段 10 |
| Health checks | 现有 Compose/Docker 健康检查尚未按平台目标证明独立 liveness/readiness 行为 | 分离存活与就绪；依赖故障不得造成重启风暴；探针不得执行副作用 | 阶段 10 |
| Observability | 有结构化 logger 代码与 OTel 目标规范；未证明完整 OTel SDK、W3C trace propagation、关键 span/metric 已覆盖 | 统一 trace/correlation、DB、PDP/PEP、Outbox、Worker、Migration、密钥轮换；日志不得替代永久审计 | 阶段 10 |
| E2E / 故障注入 | WP0 基线为 0 E2E artifacts | 增加 Playwright 关键流程、跨应用契约、授权负向、Outbox 堆积、DB 故障、密钥轮换、恢复与回滚演练 | 阶段 10 |
| 审计隐私 | 永久审计、不可篡改和字段脱敏已有权威方向 | 永久保留必须与数据最小化、字段白名单、个人资料分离、加密和访问审计共同定义；不能永久保存不必要个人资料/原始认证载荷 | 阶段 2（身份/审计语义）；阶段 9（管理访问）；阶段 10（保留与恢复验收） |
| SLO / DR | 已有数据增长、部署与备份恢复方向；缺少逐关键服务量化 SLO/RPO/RTO 和演练证据 | 分别定义登录、授权、审计、Calendar 查询的可用性/延迟/降级/恢复目标；明确 fail-closed/fail-open、依赖超时、重试和熔断 | 阶段 10 |
| OPAQUE 依赖 | 当前锁定 `@serenity-kit/opaque@1.1.0`；专项压力测试仍暂停，生产开关保持关闭 | 等官方修复版本和供应链证据后，执行畸形输入、WASM 恢复、内存压力与互操作验收；未验收不得启用生产原型 | 阶段 10 |

## 3. 需要保留的架构原则

1. SSO 是身份、认证、授权策略、PDP、资源注册和平台身份审计权威；不拥有所有子应用业务数据。
2. 每个独立应用拥有自己的 PostgreSQL 数据边界、Drizzle schema/migrations、Runtime/Migrator 身份和独立测试。
3. 禁止物理 FK、ORM relation navigation 和用户自定义 Trigger；逻辑引用由 owner service 验证。
4. 所有受保护服务端入口必须统一经过 PEP；Proxy、UI 可见性和客户端角色都不是授权证明。
5. 业务事务不得调用外部 HTTP/SMTP；跨服务用 Outbox/Receipt、幂等与恢复。
6. 审计事实与普通日志分离；本地业务事件与中央审计账本的所有权和投递状态必须可追踪。
7. 数据增长/检索继续采用分阶段演进；投影和缓存不是权威数据源，查询必须执行租户/授权过滤。
8. 安全相关授权、撤权、审计和密钥路径默认 fail-closed，除非经过明确风险评估和受控批准。
9. 新增基础设施必须由量化吞吐、延迟、可用性或运营需求触发，不得为“未来可能”预先堆叠组件。

## 4. 阶段整改分流与可验证验收条件

### 阶段 1 — Monorepo / SSO 总体架构（当前 G1）
- 差距：目标目录/依赖方向、当前单体事实、模块 SDK/Contracts、服务契约和独立运行边界需要在权威文档中明确区分。
- 验收：架构文档与实际目录一致；目标/现状/待实现标签明确；依赖图无环；每个共享契约有 owner、版本策略、兼容边界；文档索引/登记册/ADR/矩阵一致。
- 当前只做文档核验和修正；workspace 移动、SDK 实现、数据库拆分不在本 G1 工作范围。

### 阶段 2 — 身份、授权、审计与多租户模型
- 差距：Subject/邮箱规范化、Session 生命周期与认证强度、Tenant Membership 语义、RLS 适用表、审计个人信息最小化规则需冻结。
- 验收：权威 ER/数据字典/威胁模型覆盖 Subject、Credential、Session、Device、Membership、RoleAssignment、Override、Audit；RLS 逐表矩阵明确；邮箱与 Session 边界有正/负向测试设计；审计字段分类/保留/访问模型完整。
- 不在阶段 1 G1 实施身份 schema 或 RLS 代码。

### 阶段 3 — PostgreSQL 无物理 FK
- 差距：已有静态 FK/Trigger 证据不能替代所有目标数据库、迁移、角色权限和数据库级行为验收。
- 验收：隔离 PostgreSQL catalog 证明无物理 FK/用户 Trigger；Runtime/Migrator 权限矩阵通过；新空库初始化和 schema drift 检查通过。
- 不在本轮执行数据库修改。

### 阶段 4 — 逻辑引用与应用层完整性
- 差距：31 个候选引用字段仍需服务层语义核验；并发删除/状态变化、历史引用、跨域 owner 语义待验证。
- 验收：每个引用有 owner service、存在性/状态/作用域校验、事务和并发策略、失败语义、负向/并发/回滚测试；无裸 SQL/批量写入绕过。
- 不在阶段 1 G1 重构服务或测试。

### 阶段 5 — Drizzle 权威切换
- 差距：Drizzle-only 既有成果仍是候选证据；需在阶段 5 重新验证空库 baseline、历史 Prisma archive-only、drizzle-zod DTO 分层和事务回滚例外。
- 验收：空库从 Drizzle 初始 baseline 到最终 schema；Prisma runtime/dependency/CLI 全部移除，历史 SQL 只读；API/领域 schema 与 DB schema 分层；逐用例 rollback/例外清单可审计。
- 不在阶段 1 G1 变更 ORM 或 Migration。

### 阶段 6 — SSO 独立化
- 差距：SSO 与 Calendar 的数据库、服务身份、审计/业务事件所有权及跨应用 Outbox/Receipt 尚未独立运行。
- 验收：SSO/Calendar 无跨库直连；各自 DB/schema/migration/credentials/tests/CI 独立；本地 Outbox 与业务事务原子写入；中央接收幂等、可恢复、可核对。
- 不在阶段 1 G1 移动目录或拆数据库。

### 阶段 7 — Calendar 子应用
- 差距：Calendar 仍处于根目录应用状态，独立 package 和数据边界尚未形成。
- 验收：Calendar 独立 build/typecheck/test/config/DB/migration；不直接访问 SSO DB；通过 SDK/Contracts 使用身份/授权/审计协议；关键流程兼容测试通过。
- 不在阶段 1 G1 迁移 Calendar。

### 阶段 8 — PDP / PEP 多租户授权
- 差距：统一 PEP adapter、AuthorizationIntent、Execution Fence、撤权排空、RLS 上下文和跨库仲裁仍未完成。
- 验收：所有受保护 API/Server Action/Server Component 敏感读/Worker/maintenance entry 都登记 operationKey 并绑定 PEP；默认拒绝；Fence 有唯一消费、版本/租约、撤权并发与 crash-recovery 证据；RLS 连接池隔离负向测试通过；PDP 不可用时策略明确。
- 不在阶段 1 G1 实现 PEP/Fence/RLS。

### 阶段 9 — 管理后台治理
- 差距：平台/租户/应用管理员的跨租户授权、敏感字段访问、密钥/备份/审计运维权限及双人/审批策略需要落地。
- 验收：管理操作目录、职责分离、授权范围、审计字段白名单、break-glass/恢复路径、例外审批和定期复核均有测试和审计证据。
- 不在阶段 1 G1 实施后台权限或运维系统。

### 阶段 10 — 集成、安全验收与部署
- 差距：PgBouncer、健康检查、OTel、E2E、故障注入、密钥供应链/轮换、OPAQUE 上游修复、隐私保留、SLO/RPO/RTO、备份恢复尚无完整目标环境证据。
- 验收：PgBouncer transaction/session 双池兼容测试；独立 liveness/readiness；OTel 关键 span/metric/trace 传播；Playwright 和跨应用契约测试；DB/网络/Outbox/密钥故障注入；OPAQUE 安全压力与供应链验证；SLO/RPO/RTO 演练和恢复报告。
- 不在阶段 1 G1 启用 OPAQUE 生产开关、部署 PgBouncer 或执行生产发布。

## 5. 规范冲突与复审校正

- **PgBouncer**：复审中初步观察到部署架构与运行硬约束可能冲突；进一步核验发现 `serverless-runtime-hard-requirements.md` 明确声明“与旧部署草案冲突时，以本文为准”，且要求所有生产应用、Worker、Migration Job 经过 PgBouncer。因此当前权威性已明确，不登记为未解决文档冲突；实际 PgBouncer 部署与兼容性仍是阶段 10 待办。
- **Health checks**：目标规范要求区分 liveness/readiness；当前 Compose/Docker 配置尚未提供同等级的验收证据，分流阶段 10。
- 任何其他规范冲突均先依据文档权威规范解决；不能以“两个文件都 AUTHORITATIVE”作为自行选择标准。

## 6. 非目标与禁止提前引入的复杂度

本次复审不建议现在增加 Kafka、Redis、Service Mesh、独立搜索引擎或第二套 ORM。现有架构优先通过 PostgreSQL、Drizzle、统一 Contracts/SDK、Outbox/Receipt、OpenTelemetry 和分阶段检索策略满足当前需求。若未来容量/延迟/可靠性指标证明现有方案不足，再以 ADR 评估单一组件引入成本、故障模式、数据权威性和回退路径。

## 7. 本次复审结论与状态

- 复审方向：**保留既有总体架构，补齐跨库授权/审计协议、租户隔离、身份生命周期、契约、可观测性、恢复和量化可靠性目标。**
- 本文件为阶段 1 G1 的只读证据与差距分流产物，不表示任何后续阶段设计/实现/CI/发布验收完成。
- 本文件提交后，必须登记在 `DOCUMENT-STATUS-REGISTRY.json` 和全局架构规范索引；ADR-031 / GOV-ARCH-004 / 中央矩阵 / 项目执行台账须同步。
- 状态：APPROVED（用户确认复审建议）；DOCUMENTED（本文件提交后）；IMPLEMENTED / CI_VERIFIED / RELEASE_ACCEPTED：PENDING。


## Addendum — temporary root ownership for the server logger (2026-12-30)

The user approved a temporary root-runtime disposition for `lib/observability/logger.ts`. Keep the existing Node stdout/stderr structured logger at its current root path as one implementation during Stage 1 G4. The source scan records `lib/db/client.ts` as the sole direct importer and two pool lifecycle/error call sites. This is a temporary path/ownership exception only: it does not approve a sixth workspace package, a permanent shared-runtime package, logger duplication, or movement into either app, SDK or config. Reassess the canonical owner and path before Stage 6/7 split the current combined database client and physical databases. This decision resolves the outstanding logger ownership question but does not close Stage 1 G4 or authorize workspace creation/source movement.


## Exact CI closeout — temporary root logger ownership (2026-12-30)

The temporary root-runtime disposition was recorded in commit 009a6865064635db18d5e422d61a3ffb0ad365c7; Push CI Run 52695071530 and PR Shared CI Run 52695077460 both completed successfully. The canonical Manifest now records 13/13 dispositions. The logger remains one Node-only implementation at the existing root path during Stage 1 G4; permanent ownership is deferred until Stage 6/7 database/client separation. PR Agent Review was skipped and is not counted as an independent review. This closeout does not close Stage 1 G4.


## Stage 1 G4 implementation note — local OPAQUE key-provider transaction boundary (2026-12-30)

The persistence-boundary source review found that the recovery-code route could lazily initialize the file-backed OPAQUE key provider from inside its PostgreSQL transaction. The route now preinitializes the provider before opening that transaction, and the isolated HTTP suite restarts the Next.js process between proof creation and recovery-code issuance to exercise a cold provider cache. Proof consumption, credential-version checks, recovery-code changes and success audit remain atomic. This is a route-scoped implementation disposition under GOV-ARCH-004, not a new platform-wide rule for all filesystem or database operations. Exact package CI is pending.
