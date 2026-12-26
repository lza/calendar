# Platform Governance & Closure 工作包

> 用户已批准。独立于业务 Stage 4；代码整改按全局架构依赖推进。基线：1cd43abf86221c1d04d4120f767471ece85d26a3。

## G0 — 冻结权威规范
- [x] 全局索引和决策登记册已存在。
- [ ] 校准被引用规范的状态、适用范围、技术栈和链接。
- [ ] 解决 Draft 与 APPROVED 决策不一致。
- [ ] 确保唯一入口只引用当前权威正文。

## G1 — 旧文档治理
- [x] 已修订 PostgreSQL、SSO 授权、Resource Manifest、部署、运行时、ER、Monorepo 盘点、测试迁移快照、历史逻辑引用清单、邮件和 OPAQUE 历史文档中的首批旧指令/状态。
- [ ] 继续逐一审查剩余安全、产品、README 和数据格式文档，并校准所有历史段落。
- [x] 历史 Prisma Migration、旧设计快照和历史决策证据均保留，未删除。
- [x] 已改写发现的 Prisma CLI 命令和过时物理 FK/Audit Writer 说明；commit `7202706beffe115424284408ca03598813dd2900` 的 PR CI Run `51985463251` / job `160731389981` 文档治理 step 9 已通过。随后暴露新维护脚本未进入 Audit Operation Catalog，已作为本批下一项修复。
- [ ] 完成所有剩余历史文档的统一标记和替代链接。

## G2 — 规范追踪矩阵
- [x] 建立唯一 Requirement ID 和基础矩阵。
- [x] 矩阵结构、唯一 ID、ADR 引用和状态声明校验已接入 PR CI；精确 SHA `334fb56b2b095f68d68c094ab88a15b1da5e30c5` / Run `51986729550` 全部通过。该门禁只验证结构与引用，不替代证据真实性审查。
- [ ] 精确映射代码入口、测试文件和 CI job。
- [x] 追踪矩阵增加 GOV Requirement ID 到 ADR 决策来源的显式关联列；ADR 关联不代表实施/验收完成。
- [ ] 继续逐条回填并核验实现 SHA、workflow run、job 和测试报告；当前已为追踪矩阵门禁本身登记精确证据。
- [ ] 未知项明确标记 PENDING/MISSING。

## G3 — 自动化硬门禁
- [ ] Unit/Integration/E2E 100% 覆盖目标分层报告和硬阈值。
- [ ] 统一 PEP、AuthorizationIntent、Execution Fence 入口覆盖。
- [ ] strict Operation Catalog release gate 成为 PR 必需检查。
- [ ] Outbox 可靠投递、幂等、重试、死信和恢复。
- [ ] 事务内外部网络调用静态/架构检查。
- [ ] E2E 流程与业务结果断言。
- [x] 文档过时指令、当前权威误述、relationMode 和 Tag/OCI 自动发布基础检查已接入 CI；范围尚不完整。
- [ ] 扩展失效链接、全部 Draft 状态、历史段落边界和跨文档冲突检查。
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
治理工作包持续进行：G0/G1 仍需全量核验；G2 的矩阵结构门禁已 CI_VERIFIED，但逐条实现证据映射仍未完成；G3 仅部分门禁已接入；G4 已开始 Calendar rejected-operation 第一批实现，尚待本批 CI。不得宣称全仓文档冲突清理、全部硬门禁或 PEP 运行时已完成。Stage 4 审计缺口仍为代码整改优先项。
