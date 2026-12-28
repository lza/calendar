# 仓库协作与执行规范

> 全局架构、工程质量、数据库/API 契约和研发交付的唯一规范入口：[PLATFORM-ARCHITECTURE-STANDARDS.md](docs/architecture/PLATFORM-ARCHITECTURE-STANDARDS.md)。开始任务前必须读取该索引、[文档生命周期登记册](docs/architecture/DOCUMENT-STATUS-REGISTRY.json)和 [项目执行台账](docs/PROJECT-EXECUTION-STATUS.md)。Git/PR/CI 与助手执行遵循 [development-and-delivery-governance.md](docs/architecture/development-and-delivery-governance.md)。

# 页面文案与标题规范

## 不使用英文小标题

- 页面顶部只展示中文主标题；需要补充说明时，使用简洁的中文说明文字。
- 不要在页面主标题上方添加英文 eyebrow、英文眉题、英文栏目标签或装饰性英文副标题（例如 `ACCOUNT SETTINGS`、`ACCOUNT RECOVERY`）。
- 新增页面、改造页面或复用页面标题组件时，均遵循此规范；不要重新引入这类英文小标题。
- 品牌名称、产品名、必要的技术术语、表单占位符及正文中的专有名词不属于这里所说的英文小标题，不受此规则限制。

## 项目计划与跨对话进度恢复

- 开始任何 Monorepo / SSO / Calendar 架构迁移工作前，必须先完整阅读 `docs/PROJECT-EXECUTION-STATUS.md`。
- 该台账是整体十阶段路线、关键决策、当前阶段任务树、提交/PR/CI 证据和每轮会话记录的权威恢复入口。
- 每轮有实质进展后，必须先更新台账，再向用户汇报；不得只依赖聊天记录或模型上下文。
- 若专项文档与台账冲突，先核对当前 GitHub 代码、PR 和 CI 事实，再追加基线纠正记录；不得静默抹除历史证据。


# 全局架构与研发交付规范（强制）

- 每轮工作开始前，必须先阅读 [全局架构规范索引](docs/architecture/PLATFORM-ARCHITECTURE-STANDARDS.md)，再阅读 [全局决策登记册](docs/architecture/PLATFORM-DECISION-REGISTER.md) 与 [项目执行台账](docs/PROJECT-EXECUTION-STATUS.md)。
- 所有现有及未来模块必须遵守索引引用的全局工程质量、数据库/API 契约、统一授权审计、多阶段授权、数据增长与检索、研发交付和文档权威规范。
- 十阶段路线必须按 1→10 顺序逐阶段推进；每阶段必须独立完成 G0→G1→G2→G3→G4，前一阶段未关闭不得启动下一阶段；WP0 是阶段 1 的先决工作包。WP0 只做证据盘点、只读核验、差距识别与阶段整改分流；后续整改登记到对应阶段，不得为清空 WP0 而提前实施。WP0 以证据充分、差距分流完整、验收条件明确为关闭标准。执行时必须遵循 [十阶段路线与 G0–G4 顺序治理规范](docs/architecture/ten-stage-g0-g4-governance.md) 与 ADR-029。
- 每次用户要求继续项目时，必须先核验并完整汇报现有中央追踪矩阵中的十阶段 × G0–G4 50 个单元；逐项更新状态、证据、阻塞/待办和下一步，并同步执行台账；不得另建平行矩阵。
- 每轮实质进展必须先更新项目执行台账；CI 只读，不得由 Bot 自动提交或推送；通过 Git 分支/PR 交付，不生成 ZIP。
- 若本文件、旧专项文档与全局规范索引冲突，以用户最新批准的决策和全局规范正文为准，并按文档冲突解决规范修正文档。


# 新需求受理与规范优先规则（强制）

- 每当用户提出新的项目要求，必须先提醒确认是否纳入全局规范；用户已明确表示全局化时，视为已确认，不重复询问。
- 用户确认纳入后，必须按 [用户需求受理与全局规范治理生命周期](docs/architecture/requirement-intake-and-governance-lifecycle.md) 自动完成 G0–G3；先提交规范、ADR、文档登记和追踪矩阵，再实现治理 CI 门禁，最后才进入业务代码实现。
- 任何新要求必须获得唯一 GOV ID；未完成的 G0–G3 项保持 PENDING，不得虚报。该受理流程自身也必须受相同 CI 门禁约束。
- 跨对话恢复必须读取上述权威规范；不得因聊天上下文切换、执行者变化或仓库拆分而跳过。


# 单一主线与工作项串行执行（强制）

- 任一时点只允许一个 ACTIVE 工作项；必须读取并更新 docs/architecture/PLATFORM-REQUIREMENTS-TRACEABILITY.md 的唯一活动项字段，并与 docs/PROJECT-EXECUTION-STATUS.md 同步。
- 当前事项完成验收并更新现有矩阵/台账后，才可启动下一事项。不能因一个子项部分完成就宣告整体关闭。
- 新发现先登记为 QUEUED / BLOCKED / DEFERRED，记录证据、依赖、风险、优先级和验收条件；不得自动扩展当前主线。
- 并行和批量只允许发生在同一工作项内部，且目标、依赖边界和验收条件一致；不捆绑无关事项，不为减少 CI 扩大范围。
- 多个待办存在时，按当前阶段既有顺序处理最靠前的未完成项。例外暂停必须记录原因、影响、责任角色和恢复条件。
- 遵循 ADR-034、GOV-GOVERNANCE-004 与 docs/architecture/ten-stage-g0-g4-governance.md；不得建立第二套任务矩阵或状态系统。


## 工作包交付顺序与单包单提交（强制）

- 一个工作包内集中完成全部相关源码证据审查；同一包不得按表、章节、文件或小步骤拆分成碎片提交。
- 工作包完成时一次性更新蓝图、Manifest、中央追踪矩阵和项目执行台账；完成内部核对后统一创建一个 commit。
- 等待该精确提交的 PR Shared CI；通过后继续下一工作包，失败则先修复当前工作包并重新验收。
- 只有存在明确技术、风险或独立验收边界时才可拆分；拆分前说明并记录依据、边界、依赖和顺序。
- 此规则复用 ADR-034 / GOV-GOVERNANCE-004 与现有治理矩阵，不得因跨对话上下文切换而偏移。
