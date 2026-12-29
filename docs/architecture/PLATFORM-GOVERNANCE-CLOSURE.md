# Platform Governance & Closure 工作包

> 用户已批准。独立于业务 Stage 4；代码整改按全局架构依赖推进。基线：1cd43abf86221c1d04d4120f767471ece85d26a3。

## 本轮新增全局治理要求：GOV-GOVERNANCE-001

- [x] 用户已明确批准：每个新项目要求必须提醒是否纳入全局规范；确认纳入后自动完成 G0–G3，先文档后代码；该规则自身也必须受同一治理流程约束。
- [x] G0：新增权威规范 `requirement-intake-and-governance-lifecycle.md`，更新唯一索引与 ADR-027。
- [x] G1：新增权威文档纳入生命周期登记册；更新 AGENTS.md、PR 模板及治理闭环；历史文档语义核验仍需持续。
- [x] G2：分配 `GOV-GOVERNANCE-001`，关联 ADR-027、规范章节、计划检查器/测试/CI。
- [x] G3 检查器已实现：`scripts/check-requirement-governance-order.mjs`、`scripts/lib/requirement-governance-policy.mjs`；PR 模板要求明确新需求/全局范围/GOV/ADR/规范文档/文档提交 SHA/实现提交 SHA。
- [x] G3 共享 CI 已接入需求受理检查与策略模块 100% line/branch/function 覆盖率检查；首次 CI 验收待执行，Draft PR 按既定规则延后。
- [ ] G3 完成态仍待 CI 成功、负向路径验证和 PR 转 Ready 前的真实非Draft检查；不得把已接线等同于 CI_VERIFIED。

## G0 — 冻结权威规范
- [x] 全局索引和决策登记册已存在。
- [x] 已完成第一轮权威正文校准：技术栈、状态定义、全局适用范围与规范索引链接统一；机器检查阻止 canonical Draft 状态、过时 Prisma 可执行指令和断裂本地链接。
- [x] 全局权威文件与批准决策状态已分离；canonical Draft 状态纳入 CI 检查。
- [x] 唯一入口新增文档生命周期登记册；索引链接由 CI 检查。

## G1 — 旧文档治理
- [x] 已修订 PostgreSQL、SSO 授权、Resource Manifest、部署、运行时、ER、Monorepo 盘点、测试迁移快照、历史逻辑引用清单、邮件和 OPAQUE 历史文档中的首批旧指令/状态。
- [x] 51 份 Markdown 文件已建立生命周期登记册；历史文档必须有 HISTORICAL / SUPERSEDED 顶部标记和替代规范。ACTIVE 安全/产品/操作文档保留当前适用性；逐段内容核验仍需持续。
- [x] 历史 Prisma Migration、旧设计快照和历史决策证据均保留，未删除。
- [x] 已改写发现的 Prisma CLI 命令和过时物理 FK/Audit Writer 说明；commit `7202706beffe115424284408ca03598813dd2900` 的 PR CI Run `51985463251` / job `160731389981` 文档治理 step 9 已通过。随后暴露新维护脚本未进入 Audit Operation Catalog，已作为本批下一项修复。
- [x] 已知历史文档统一登记并要求显式标记/替代链接；新增文档遗漏登记会被 CI 阻断。

## G2 — 规范追踪矩阵
- [x] 建立唯一 Requirement ID 和基础矩阵。
- [x] 矩阵结构、唯一 ID、ADR 引用和状态声明校验已接入 PR CI；精确 SHA `334fb56b2b095f68d68c094ab88a15b1da5e30c5` / Run `51986729550` 全部通过。该门禁只验证结构与引用，不替代证据真实性审查。
- [ ] 继续逐条核验代码入口、测试断言、CI job 与证据 SHA 的语义对应；路径存在性已纳入矩阵检查。
- [x] 追踪矩阵增加 GOV Requirement ID 到 ADR 决策来源的显式关联列；ADR 关联不代表实施/验收完成。
- [ ] 继续逐条回填并核验实现 SHA、workflow run、job 和测试报告；当前已为追踪矩阵门禁本身登记精确证据。
- [x] 所有追踪行加入 APPROVED / DOCUMENTED / IMPLEMENTED / CI_VERIFIED / PENDING 等机器可识别状态；无证据项不得冒充验收。

## G3 — 自动化硬门禁
- [x] 用户新要求受理与文档优先检查器已加入共享 CI：要求声明、全局范围批准、GOV/ADR关联、权威文档登记、完整G0–G2基线，以及文档提交必须早于业务实现提交；Draft PR 延后，非Draft强制。
- [x] 需求治理策略模块配置 line/branch/function 100% 覆盖率阈值；CI 首次验收待执行。
- [x] Node 24.24 test runner 已为 `lib/security/audit-operation-change-review.mjs` 建立 line/branch/function 100% 硬门禁，验证覆盖率命令和CI接线；[ ] 全项目 Unit/Integration/E2E 100% 分层报告和硬阈值仍未完成。
- [ ] 统一 PEP、AuthorizationIntent、Execution Fence 入口覆盖。
- [x] 生产部署脚本 `scripts/deploy-ubuntu.sh` 已强制 strict Operation Catalog release gate；[x] PR 层新增变更路由必须同步更新 Catalog `changeReviews`，列明审计影响/无影响理由、operation keys 和测试证据；全量 outcome gate 仍被未验证条目阻塞。
- [ ] Outbox 可靠投递、幂等、重试、死信和恢复。
- [x] 事务内直接 HTTP/SMTP/常见网络调用的 TypeScript AST 检查已加入共享 CI；间接调用和运行时动态分派仍需代码审查补充。
- [ ] E2E 流程与业务结果断言。
- [x] 文档过时指令、当前权威误述、relationMode 和 Tag/OCI 自动发布基础检查已接入 CI；范围尚不完整。
- [x] 本地 Markdown 链接、canonical Draft、历史文档登记和替代链接已纳入 CI；跨段落语义冲突仍需人工审查。
- [x] 非 Draft PR 的测试层映射检查已通过 Run `51991167974`；Draft 阶段明确延后。
- [x] API 路由增量审计审查门禁与首个治理关键模块的 100% 覆盖率门禁已加入共享 CI；本批首次完整验收待执行。
- [x] 追踪矩阵完整性检查已通过 PR CI 并作为共享质量门禁持续执行；后续仍需扩充追踪内容与证据核验。

## G4 — 运行时代码整改
1. Calendar rejected-operation 合同及年度安排/法定规则四个服务的目标缺失失败事件已进入首批实现；本批 CI 待验收，CustomFestival/ChinaFestival、隐藏scope和竞态矩阵仍待完成。
2. 统一 PEP SDK/Adapter、Catalog 自动绑定和入口覆盖。
3. AuthorizationIntent 状态机、STEP_UP/审批/上下文复核和 COMMIT_GRANTED。
4. Execution Fence、撤权线性化、重放与并发双消费保护。
5. Audit Outbox/Receipt 统一运行时及恢复。
6. SSO 独立化、独立数据库/配置/测试/CI 和发布验收。

## 每批交付要求
记录 Requirement ID、规范章节、改动文件、测试文件/断言、CI workflow/run/job、commit SHA、遗留风险及批准例外。

## 当前状态
G0 权威规范首轮冻结、G1 全部 51 份 Markdown 生命周期登记和 11 份历史文档直接替代链接、G2 追踪矩阵结构/ADR/路径/状态检查均已在 PR Run `51990518796` / SHA `d06d990514ea060045547be46487195dd118d232` 通过。G0–G2 的语义冲突人工抽查和逐项证据真实性审查仍需持续维护。G3 已具备文档/矩阵/事务网络调用/审计目录/Drizzle/数据库策略/类型安全等 CI 硬门禁，并新增非 Draft PR 测试层映射检查（Run `51991167974` success）、API 路由增量审计审查门禁和一个治理关键模块的 100% line/branch/function 覆盖率门禁（首次验收待执行）；但全项目 100% 覆盖率、全量 E2E、全量审计 outcome、统一 PEP/Intent/Fence 和 Outbox 可靠性门禁仍未完成。G4 代码整改暂缓扩展，已提交的首批代码保留。不得宣称 G0–G3 全部完成。


## 新增全局决策：ADR-028 — 将十阶段顺序约束整合进现有 G0–G4 治理体系

- [x] 用户明确批准：十阶段必须按顺序逐项完成；每个阶段都必须经过 G0→G1→G2→G3→G4，不得跳跃执行。
- [x] G0：冻结阶段顺序、每阶段门禁语义、WP0 前置关系、既有成果证据复核原则和阶段关闭/下一阶段准入条件。
- [x] G1：新增十阶段顺序补充规范和 ADR-028；更新全局规范索引、文档生命周期登记册、AGENTS.md、研发交付规范和项目执行台账。明确沿用现有治理流程、GOV ID、中央追踪矩阵、CI workflow 与执行台账，不建立平行体系。
- [x] G2：复用现有 GOV ID 体系和中央追踪矩阵，建立十阶段 × G0–G4 的 50 单元逐项映射；最新 PR Run `52042498153` 通过矩阵完整性/唯一性/状态/顺序检查及逐单元下一步必填校验；stage-progress-matrix-policy lines/branches/functions 均 100%。
- [x] G3：首轮现有 CI/PR workflow 自动门禁已通过 Run `52039601571`；后续各阶段的专属覆盖仍须在对应阶段扩展和验收，不得据此跳过 G3。
- [ ] G4：按 WP0 → 阶段 1 → … → 阶段 10 的顺序逐项实施与验收；WP0 已 CLOSED，阶段 1 G0 COMPLETE、G1 IN_PROGRESS；阶段 1 尚无代码实现，阶段 2–10 未启动。

### G0 冻结决定

1. 阶段 1 至阶段 10 严格顺序，不得在前一阶段 CLOSED 前启动下一阶段 G0。
2. 每个阶段独立经过 G0/G1/G2/G3/G4；G3 通用门禁可以复用，但每阶段必须有自身覆盖和通过证据。
3. WP0 是阶段 1 先决工作包，不是新增纵向阶段；WP0 未关闭前不得启动阶段 1 G1–G4。
4. 历史后续阶段实现保留并重新映射证据；不得倒签、重写历史或以既有代码跳过阶段。
5. 阶段关闭必须具备完整 G0–G4 证据、适用 CI 通过、台账/矩阵更新和用户批准的关闭确认。
6. 本决策不自动授权 PR 合并、Draft 转 Ready、生产部署或生产数据库操作。


### GOV-GOVERNANCE-002：每次继续汇报十阶段 × G0–G4 逐项矩阵

- [x] 用户已明确确认：每次继续项目都必须完整汇报并更新十阶段 × G0–G4 的 50 个单元。
- [x] G0：要求范围为每次项目继续时的进度报告与 Git 证据同步；明确状态、证据、阻塞/待办、下一步四项内容。
- [x] G1：要求已写入 ADR-028、十阶段权威规范、全局规范索引、AGENTS、决策登记册和现有中央追踪矩阵；不创建新文档或平行矩阵。
- [x] G2：50 个单元已在 `PLATFORM-REQUIREMENTS-TRACEABILITY.md` 建立；WP0 CLOSED；阶段 1 G0 COMPLETE、G1 IN_PROGRESS；其余 48 个单元 NOT_STARTED。
- [ ] G3：现有矩阵 CI 检查需扩展以验证 50 个单元唯一、完整、状态合法、顺序一致；扩展现有 workflow，不新建平行 workflow。
- [ ] G4：每次继续时按实况更新矩阵和执行台账并完整汇报；本轮尚未开始阶段 1–10 的运行实现。

### ADR-028 补充澄清：复用现有治理体系，不建立平行流程

用户进一步明确，本决策的性质是对现有治理规范的明确补充，不是另造一套平行治理体系。该澄清纳入本 ADR 的解释和执行约束：

1. 项目既有 G0–G4 生命周期是唯一治理流程；本决策只增加十阶段顺序和阶段级证据要求。
2. GOV ID 沿用现有命名和分配规则；复用既有要求，不因十阶段复制十套 ID。
3. 十阶段 × G0–G4 的状态/证据映射写入现有中央追踪矩阵和项目执行台账，不新建平行矩阵或状态库。
4. G3 门禁扩展现有 CI/PR workflow，不新建平行 workflow 或治理平台。
5. ADR、权威文档登记、审批、审计、PR 模板、跨对话恢复继续使用既有入口和机制。
6. 本补充规范只定义顺序、阶段范围、证据映射和关闭条件；与现有治理生命周期的术语或机制发生冲突时，以现有治理生命周期为唯一流程定义，本规范作为其路线级补充解释。


## 新增全局决策：ADR-029 — WP0 证据边界与后续阶段整改分流

- [x] 用户已明确确认该规则纳入跨项目全局规范。
- [x] G0：冻结 WP0 仅承担证据盘点/只读核验/差距识别/阶段分流；后续整改归目标阶段；WP0 不因后续整改未完成而阻塞关闭。
- [x] G1：ADR-029、全局索引、需求治理生命周期、十阶段规范、AGENTS、决策登记册、中央矩阵、文档登记册、治理闭环和项目执行台账同步更新。
- [x] G2：分配 GOV-GOVERNANCE-003，关联 ADR-029 和现有中央追踪矩阵；检查器、测试与 CI 入口均如实标记 PENDING。
- [x] G3：现有 Shared CI 正负向检查、WP0 处置分类/十阶段待办完整性/G4 实施时机验证，以及 100% lines/branches/functions coverage 已通过 PR Run `52054406375`（SHA `baa2ef41d856bfea3afe7960b72830a88c39e739`）。
- [x] G4：不适用为本规则的业务实现；该决策不授权任何阶段提前实施。后续业务整改必须等对应阶段准入。

### 执行边界

WP0 关闭仅要求盘点证据充分、差距已分派到目标阶段或获批例外、验收条件明确。WP0 不要求完成阶段 1–10 的整改。所有阶段待办继续登记在既有阶段清单、中央矩阵与执行台账，不创建平行状态系统。


## GOV-GOVERNANCE-004 强化：完整工作包与禁止微型拆包（2026-12-29）

- [x] 用户明确批准：工作包本身必须足够完整，不能把本应整体交付的事项拆成一串微型工作包；适用于所有项目、模块、阶段、G0–G4 和执行者。
- [x] G0：冻结工作包聚合原则、禁止的微型拆分维度、客观拆分例外、包内交付范围、单包单提交与精确 PR Shared CI 验收要求。
- [x] G1：强化条款已写入 ADR-034、全局研发交付规范、十阶段 G0–G4 规范、全平台治理宪章、全局规范索引、AGENTS.md、决策登记册、文档登记册、中央追踪矩阵和项目执行台账；本提交为文档先行基线。
- [x] G2：复用 GOV-GOVERNANCE-004，不创建新 GOV ID；中央矩阵唯一活动项新增“完整工作包范围”“聚合依据”“必要拆分说明”字段，并关联现有策略模块、测试和 Shared CI。
- [ ] G3：扩展 scripts/lib/single-active-work-item-policy.mjs 与 tests/single-active-work-item-policy.test.mjs，将上述三项字段纳入必填校验；现有 Shared CI 保持唯一门禁入口；策略模块 line/branch/function 覆盖率 100% 和精确 PR Shared CI 验收待完成。
- [ ] G4：不适用为业务运行时代码；本规范是交付治理约束，不授权业务实现或改变阶段顺序。

### 当前边界

- GOV-GOVERNANCE-004 是唯一 ACTIVE 项，GOV-API-001 已正式转为 BLOCKED，待本次治理修订 G3 通过后恢复；没有第二个 ACTIVE 项。
- 本次 G0–G2 文档基线提交与后续 G3 自动化提交之间的顺序来自“先文档、后代码”的强制依赖，不构成按文件/章节/微任务拆包。
