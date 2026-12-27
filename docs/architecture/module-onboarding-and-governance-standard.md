# 新模块登记与治理准入规范（Module Onboarding & Governance Standard）

> 状态：全平台强制规范；本文件落实 [全平台架构与治理宪章](./platform-architecture-governance-constitution.md) 的新模块继承要求。
> 适用对象：新增应用、模块、服务、Worker、Job、脚本、数据域、外部集成、基础设施组件，以及从现有模块拆出的独立交付单元。

## 1. 基本规则

1. 新模块必须先登记，再开展业务实现；登记不得替代当前阶段 G0–G4 准入。
2. 新模块自动继承全局架构规范，不需要逐项重新投票或由模块 owner 选择是否遵守。
3. 模块级规范只能细化或收紧全局规则；不能降低标准、复制平行身份/授权/审计系统或另建治理状态库。
4. 复用既有十阶段 × G0–G4 中央矩阵、GOV ID、文档状态登记册和执行台账。模块标识作为 Requirement/证据的归属维度，不建立第二套阶段矩阵。
5. WP0 只做证据盘点、只读核验、差距识别与整改分流；不得在 WP0 实施后续阶段整改。

## 2. 模块登记最低字段

| 字段 | 必填内容 |
|---|---|
| moduleId | 稳定、唯一、不可复用的模块标识 |
| name / purpose | 模块名称、业务目的和边界 |
| owner | 业务负责人、技术负责人和治理责任人 |
| lifecycle | PROPOSED / REGISTERED / ACTIVE / SUSPENDED / RETIRED |
| stage | 所属十阶段及当前允许的 G0–G4 环节 |
| domain ownership | 业务数据、数据库、事件和审计数据的权威 owner |
| identity / authorization | Subject、Tenant/Scope、Resource、operationKey、风险级别、PEP/PDP 责任 |
| audit | 事件目录、受控写入入口、outcome、幂等和恢复 |
| contracts | API/SDK/Event schema、版本、兼容策略和依赖方向 |
| data / retrieval | 数据分类、查询模式、索引、容量阈值、归档和恢复 |
| runtime / operations | 部署单元、环境、服务身份、Secret、连接池、维护入口 |
| quality | Unit/Integration/Contract/E2E 适用性、业务结果断言、覆盖率和 CI |
| exceptions | 不适用项、风险、补偿控制、批准人和有效期；无例外写 NONE |

登记记录必须链接权威架构文档、相关 ADR/GOV ID、数据流图、资源/operation catalog、审计目录和测试证据。信息暂缺时明确标记 PENDING 和责任人，不得编造或静默省略。

## 3. 标准准入流程

### 3.1 登记与分类
- 创建稳定 moduleId，确定 owner、业务边界、数据 owner、部署形态和生命周期。
- 识别模块类型：业务应用、共享平台服务、后台 Worker/Job、数据域、维护工具或外部集成。
- 确定所属十阶段和依赖阶段；登记跨模块依赖、信任边界和外部数据流。
- 新模块登记不允许将阶段 6 SSO 拆分、阶段 7 Calendar 拆分等后续工作提前实施。

### 3.2 WP0 证据盘点
- 只读盘点现有代码、API/入口、数据表/schema、Migration、外部依赖、Secret、测试、CI、部署和维护脚本。
- 核实证据真实性和当前实现状态，区分目标设计、代码存在、测试覆盖、CI 通过和发布验收。
- 对每项差距记录证据、风险/依赖、责任阶段、验收条件。
- 无法在 WP0 合理完成的整改分流到既有十阶段对应 backlog；WP0 不负责清空整改项。

### 3.3 G0–G4 顺序治理
- G0：冻结模块目标、范围、非目标、owner、依赖、风险和验收条件。
- G1：形成权威架构、数据所有权、接口契约、威胁模型和 ADR 基线。
- G2：建立 GOV ID 到规范、代码入口、测试、CI、证据和责任人的双向追踪。
- G3：把适用静态检查、负向测试、覆盖率、数据库/安全检查接入现有 CI，并验证门禁本身。
- G4：按已批准范围实施，完成测试、运行验收和证据归档。

每个阶段的 G0–G4 必须依序完成；前一阶段未关闭不得进入下一阶段。若项目级十阶段顺序对某模块有约束，模块任务必须登记在当前允许阶段，不能自行创建例外路线。

### 3.4 合并与发布准入
- PR 必须关联 moduleId、相关 GOV ID/ADR、变更影响的测试层和风险。
- 所有适用的共享 CI、模块检查和数据库/授权/审计/Secret 门禁通过后，才可满足合并条件。
- 发布前必须验证目标环境配置、服务身份、迁移、备份恢复、审计接收、告警和回滚路径；CI 成功不等于生产验收。
- 缺少受保护操作授权、审计或数据完整性证据时阻断发布。

## 4. 全局规范适用性判定

每个模块必须逐域判定：身份/租户、PEP/PDP、审计、数据库/逻辑引用、API/契约、工程质量、测试、数据检索、运行时/部署、维护操作。状态只能是 APPLICABLE、NOT_APPLICABLE_WITH_EVIDENCE 或 PENDING。

- APPLICABLE：必须关联相应 GOV ID、权威规范、代码入口、测试、CI 和验收证据。
- NOT_APPLICABLE_WITH_EVIDENCE：说明原因、风险、替代控制和批准依据；不得只写 N/A。
- PENDING：不得被视为通过；不得用于申请受保护能力发布。

## 5. 例外管理

例外按全平台宪章第 6 节执行，必须有具体范围、风险、补偿控制、批准人、期限、复核和撤销条件。例外进入现有决策登记册、中央追踪矩阵和执行台账。过期例外失效并恢复默认阻断；不可降低的安全底线不得豁免。

## 6. 追踪和证据

- moduleId 作为现有 GOV Requirement 的归属元数据，不创建 module-specific 平行 GOV 命名空间。
- 每项模块要求仍使用现有 GOV ID；跨模块共用规则引用同一 GOV ID，模块差异通过 evidence/implementation mapping 表达。
- 证据必须对应精确 commit SHA、测试报告、CI run、环境和验收主体。
- APPROVED、DOCUMENTED、IMPLEMENTED、CI_VERIFIED、RELEASE_ACCEPTED 分别记录；任何一个状态不能推导另一个状态。
- 模块退休时保留审计、历史引用、决策和证据，不得删除治理轨迹。

## 7. 当前实施边界

本规范定义准入要求，不声称已有完整模块注册表、生成器、PR 模板字段或 CI 阻断检查。其 G2/G3 自动化设计与实施必须在相应治理阶段执行；本次文档化不提前开展代码门禁实现。
