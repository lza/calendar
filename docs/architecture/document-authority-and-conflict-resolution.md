# 文档权威、版本状态与冲突解决规范

> 状态：用户批准的全仓库强制规范。

## 1. 唯一入口与文档分类

- `docs/architecture/PLATFORM-ARCHITECTURE-STANDARDS.md` 是全项目架构与工程规范唯一索引入口。
- `docs/architecture/PLATFORM-DECISION-REGISTER.md` 是用户批准的全局决策登记册。
- `docs/architecture/product-decision-register.md` 是模块级产品决策入口。
- `docs/PROJECT-EXECUTION-STATUS.md` 是进度、阶段、提交、PR、CI 和遗留任务台账，不是规范正文，也不能推翻已批准规范。
- `docs/architecture/DOCUMENT-STATUS-REGISTRY.json` 是全仓 Markdown 文档生命周期登记册；每份文档必须且只能登记一次，历史文档必须标注 `HISTORICAL / SUPERSEDED` 并链接当前替代规范。
- 专项架构/安全/数据库/测试文档是对应领域的权威正文。
- 代码、Workflow 和 CI 结果用于证明实施事实；它们不能自动改变用户批准的规范。
- 历史盘点、迁移快照和旧设计稿必须标注日期、历史范围和当前是否仍适用。

## 2. 冲突优先级

出现不一致时按以下顺序判断：

1. 用户最新明确批准的决策及其全局决策登记。
2. 全局架构规范索引指向的当前权威规范正文。
3. 对应领域的专项规范。
4. 当前源代码、Drizzle schema/migrations、workflow 和确切 SHA 的 CI（只证明实现事实，不覆盖规范）。
5. 项目执行台账（只证明历史进度和当前待办）。
6. 历史快照、旧 README、过期计划和聊天摘要。

若更高优先级规范与低优先级文档冲突，必须修正低优先级文档；不能挑选更容易实现的一份作为准则。

## 3. 历史文档治理

- 不删除历史 Migration、历史决策证据或用于审计的原始快照。
- 旧文档顶部必须标注 `HISTORICAL / SUPERSEDED` 或明确“历史快照，不作为当前实施依据”。
- 历史 Prisma Schema/Migration 的描述仅作为迁移证据；当前数据库权威是 Drizzle。
- 历史 ER 的“外键”“复合 FK”等描述必须明确改写为逻辑引用/应用层校验；不得留下可被理解为允许物理 FK 的实现指令。
- 对过期技术方案，添加指向当前权威规范的链接和纠正说明；不要静默删除其历史事实。
- 文档登记册必须覆盖所有 `docs/**/*.md` 以及根目录 `README.md`、`AGENTS.md`、`PRODUCT_ANALYSIS.md`；新增、移动、删除文档必须同步更新登记册。

## 4. 文档更新要求

- 新增模块、API、数据库表、后台任务、维护脚本和安全边界时，必须更新适用的规范、决策登记和执行台账。
- 规范状态与实现状态分开记录：APPROVED、DOCUMENTED、IMPLEMENTED、CI_VERIFIED、RELEASE_ACCEPTED。
- 进度条目必须带日期、commit SHA/PR/CI 证据（如适用），不得只写“已完成”。
- 发现冲突先记录事实和修正，再继续依赖该文档的实施工作。
- 用户批准的长期要求必须进入 Git，不得只保存在对话或模型记忆。

## 5. 例外管理

任何偏离全局强制规范的例外都必须事先取得用户明确批准，记录范围、理由、风险、补偿控制、影响模块、责任人、到期/复审时间和撤销条件。安全底线、审计完整性、禁止物理外键、生产数据保护和授权执行围栏不得以“临时方便”为由静默豁免。
