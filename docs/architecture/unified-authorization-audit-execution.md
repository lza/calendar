# 统一授权审计执行管线与多阶段授权架构规范

> 状态：全局强制架构规范（设计基线已确认；运行时实现与 CI 验收尚未完成）。
> 适用范围：SSO、Calendar、所有现有模块，以及未来新增的子应用、服务、管理模块、后台任务和维护入口。
> 本规范不因仓库拆分、对话上下文切换、ORM/语言/数据库替换或团队交接而失效。任何例外必须经过架构评审，并同步更新本文件、SSO 授权规范、审计规范和执行台账。

## 1. 架构目标与不可变原则

平台采用 **Authorization & Audit Execution Pipeline（统一授权审计执行管线）** 与 **Policy-driven Multi-stage Authorization Execution Framework（策略驱动的多阶段授权执行框架）**。二者是同一受控执行体系的两个方面：PDP 负责决策，PEP 负责强制执行，审计子系统负责证明授权决策和受保护操作的完整生命周期。

核心目标：

1. 子应用不再自行实现一套鉴权流程或审计写入机制；必须通过统一 PEP SDK 和入口适配器执行受保护操作。
2. 子应用仍须声明业务操作、资源语义、可信属性来源、业务执行器和领域完整性规则。统一平台不能猜测业务资源含义，也不能替代业务 Service 的所有权、状态和数据完整性校验。
3. 支持单阶段和多阶段授权。阶段由版本化 Operation Catalog / Operation Risk Policy 声明，可组合，不由业务代码临时拼接。
4. 高风险及配置为多阶段的操作，只有最终 `COMMIT_GRANTED` 能产生执行许可；`PREPARE` 或任一中间阶段绝不能执行受保护变更。
5. 授权、撤权和实际业务提交必须遵守已选定的 Authorization Execution Fence / 线性化协议；不能以长效缓存、旧 token 或第一次授权结果代替最终许可。
6. 每个受保护操作的成功、拒绝、失败、回滚、重试、重复投递及必要的敏感读取必须可审计。审计覆盖完整性与账本不可修改是两个同时成立的要求。
7. SSO 同库事务和子应用独立数据库 Outbox 的事务边界必须明确；不得声称跨库天然原子。
8. 未有自动化验收证据的受保护操作不得进入正式发布。

## 2. 统一执行管线

标准路径：

1. **入口适配器**：Route Handler、Server Component 敏感读取、Server Action、内部 API、后台任务、定时任务、管理命令和维护脚本均转换为统一执行请求。
2. **可信上下文解析**：由服务端认证上下文获取 actor/subject、session、device、application、tenant、认证强度和 request/correlation ID；不得信任客户端提交的主体、角色、租户或授权版本。
3. **Operation Catalog 解析**：校验稳定 operationKey、操作版本、资源类型/action、风险等级、授权阶段策略、审计策略和业务入口绑定。
4. **PDP 决策**：执行 RBAC + ABAC + ReBAC、租户/应用/资源 scope、显式 DENY、属性可信度及授权版本检查。
5. **阶段控制器**：按策略执行 PREPARE、RECHECK、STEP_UP、DUAL_APPROVAL、CONTEXT_RECHECK、TIME_DELAYED_COMMIT 等阶段。
6. **PEP 执行围栏**：只有满足最终许可条件的受控执行凭证才能进入业务执行器；凭证绑定主体、租户、operationKey、资源集合摘要、上下文摘要、策略/授权/manifest 版本、过期时间和一次性消费标识。
7. **业务事务执行**：由所属子应用 Service 执行业务规则、资源所有权/状态检查和数据库写入。
8. **统一审计保障**：记录授权阶段、最终决策、业务结果及 Outbox/Receipt 投递事实；严格白名单、幂等、可靠重试、永久保留和不可修改。
9. **恢复与核对**：处理超时、撤权竞态、重复提交、业务提交后响应丢失、Outbox 延迟、接收端不可用和人工恢复。

PEP 是受保护执行的唯一受信任入口。仅在页面隐藏按钮、Middleware、前端路由守卫或业务 Service 中散落调用 PDP，不构成完整执行控制。

## 3. Operation Catalog 是跨模块控制契约

每个受保护操作必须注册稳定、全局唯一且不可因 URL/页面改名而变化的 operationKey，并声明至少：

- application/module、operationKey、contractVersion；
- 入口类型和生产代码 binding；
- resourceType、action、资源标识解析方式、tenant/scope 语义；
- 风险等级与不可由模块降低的平台安全底线；
- 授权阶段策略、阶段顺序、每阶段的输入/输出和失败语义；
- 是否要求 STEP_UP、近期认证强度、独立审批、上下文复核、延迟提交；
- 授权意图有效期、资源集合大小限制、重放/幂等策略；
- 最终执行事务适配器及 Execution Fence 要求；
- 审计事件类型、字段 allowlist、成功/失败/拒绝/回滚分支；
- 业务执行证据、PostgreSQL/契约测试、CI 证据及状态。

新增 Route、Service、资源动作、敏感读取、后台任务、维护命令或跨应用 API 时，必须同步登记。Catalog 未登记、入口未绑定、阶段策略缺失或审计证据未验收时，CI 必须失败。

## 4. 多阶段授权模型

### 4.1 阶段语义

- **PREPARE**：验证当前主体可启动流程；读取并固定本次操作意图。不得执行敏感业务变更，不得产生可直接提交的长期授权。
- **RECHECK**：在执行前重新查询当前身份、成员资格、角色/权限、显式 DENY、策略和授权版本；第一次授权不能代替此检查。
- **STEP_UP**：要求更高认证保证，例如近期 MFA 或重新认证。验证结果只证明认证强度，不自动授予业务权限。认证秘密、挑战材料和凭据不得写入审计。
- **DUAL_APPROVAL**：要求独立审批主体作出明确决定；申请人不得审批自己的请求。审批主体、审批范围和审批时策略版本必须绑定意图。
- **CONTEXT_RECHECK**：重新读取资源存在性、所有权、状态、版本、tenant/scope、业务前置条件和风险属性；对不可见资源维持统一外部响应，审计使用封闭原因代码。
- **TIME_DELAYED_COMMIT**：达到策略要求的冷却/延迟窗口后再次验证意图、授权、资源和风险条件；等待期间撤权、资源变化或策略变化可使意图失效。
- **COMMIT**：完成所有必需阶段后请求最终 PDP 决策，并通过执行围栏与撤权仲裁。
- **EXECUTE**：仅使用与最终 COMMIT 决策绑定的一次性执行许可进入业务事务；不得重新解释或扩大原资源范围。

一次授权操作也必须经过统一 PEP。其阶段策略可以是简化的 PREPARE + COMMIT，也可以在明确的低风险策略下采用等价的单次最终授权路径；不能绕过统一执行管线。

### 4.2 AuthorizationIntent

需要多阶段交互的操作使用服务端管理的 AuthorizationIntent。概念字段包括：

- intentId、operationKey、contractVersion、state、stage sequence；
- actorSubjectId、sessionId、deviceId、applicationId、tenantId；
- resourceType、规范化 resource IDs 或不可变 resource-set digest；
- 规范化操作参数摘要（不存储秘密或不必要的原始请求体）；
- initialDecisionId、policyVersion、authorizationVersion、manifestVersion；
- requiredStages、step-up assurance、approver constraints；
- expiresAt、nonce/idempotencyKey、创建/更新时间；
- 最终 decisionId、executionFenceId、一次性消费状态和完成结果引用。

Intent 必须服务端持有、不可由客户端任意改写、短时有效、一次性提交，并绑定主体、会话/设备、租户、操作和确切资源集合。客户端只持有不可猜测的引用/受保护凭证，不持有可自行扩权的授权声明。Intent 状态转换必须通过条件更新/行锁/版本控制原子完成。

建议状态：PREPARED、STEP_UP_PENDING、APPROVAL_PENDING、READY_TO_COMMIT、COMMIT_GRANTED、REJECTED、EXPIRED、CANCELLED、EXECUTING、COMPLETED、EXECUTION_FAILED、RECONCILIATION_REQUIRED。实际状态图必须禁止跳级、回退重放和并发双消费。

### 4.3 最终许可和执行围栏

- 对需要多阶段授权的操作，只有最终 `COMMIT_GRANTED` 是执行许可；PREPARE/STEP_UP/APPROVAL 单独通过都不是许可。
- COMMIT_GRANTED 必须绑定主体、tenant、application、operationKey、资源摘要、授权/策略/manifest 版本、认证保证、Intent 和过期时间。
- 执行许可一次性消费；拒绝重复、并发重放、跨主体使用、跨租户使用、资源替换、参数摘要变化和过期使用。
- 授权撤销和执行许可发放/业务提交遵守全局 Authorization Execution Fence 与已选定的语义 A：`COMMIT_GRANTED` 与 `REVOKE_COMMITTED` 在明确的仲裁点线性化。执行开始前发现撤权已提交则不得继续；已经进入受保护提交临界区的操作按 Fence 协议完成或中止，不能凭时间戳猜测先后。
- 最终授权之后，业务 Service 仍必须在本地事务内重查资源所有权、状态和业务不变量；授权许可不能取代业务完整性校验。
- 跨数据库无法获得 SSO 授权库与子应用业务库的天然原子提交。必须使用执行许可消费、子应用事务内 Receipt/Outbox、幂等键和恢复协调，明确处理“许可已发放但业务未提交”与“业务已提交但响应丢失”。

### 4.4 审批策略与既有产品决定

框架提供 DUAL_APPROVAL 能力，但不自动将其施加于所有高风险操作，也不改变已确认的管理治理政策：

- 管理员直接执行管理操作仍为一名具备相应权限的管理员执行；HIGH/CRITICAL 默认通过 STEP_UP、理由、二次确认、冷却期、通知和增强审计控制，不自动要求第二名管理员。
- 用户提交的角色/权限授予或撤销申请，仍由一名有权管理员审批，申请人不得审批自己的申请。
- 只有未来明确批准的业务策略/operation policy 才能启用独立双人审批；必须明确审批主体分离、权限范围、审批时版本复核和防重放。不能仅因风险等级高就擅自启用双人审批。

## 5. 统一审计管线

PEP/阶段控制器必须自动产生并关联适用事件：意图创建、阶段要求、step-up 结果、审批结果、最终授权通过/拒绝、执行开始、业务成功/失败、回滚、过期、取消、重放拒绝和恢复/重试。普通非敏感导航不要求逐次永久审计；Operation Catalog 决定敏感读取与受保护操作的审计适用性。

所有事件使用统一 Audit Event Contract 和稳定 operationKey，通过 intentId、decisionId、executionFenceId、eventId、requestId/correlationId 形成可验证链路。事件字段严格 allowlist，reasonCode 为封闭枚举；禁止写入密码、Token、Cookie、OPAQUE record/message、恢复码、私钥、原始敏感请求体和未脱敏异常对象。

- SSO 自身状态变化、授权阶段持久状态与 SSO AuditEvent 必须遵循同库事务边界。
- 子应用业务变化与本地 Transactional Outbox/执行 Receipt 必须在同一个业务数据库事务中提交。
- Outbox 采用至少一次投递，接收端以稳定 eventId/idempotencyKey 去重；失败重试、退避、积压告警、死信与恢复重放均可观测。
- 鉴权拒绝等没有子应用业务事务的事件，由可信 SSO 审计入口记录；不能要求子应用私自写入统一审计数据库。
- 审计写入不可用时，高风险/安全关键操作 fail closed；其他可降级操作必须在 Catalog 中有明确风险批准、替代持久化路径和恢复时限。
- Audit Storage 继续执行数据库 ACL 不可修改、永久保留、独立 WORM/对象锁副本、签名完整性验证、备份恢复与分阶段检索治理。

## 6. 子应用接入边界

子应用通过统一 PEP SDK/标准 Adapter 提交操作声明和领域执行器。SDK 负责上下文、Catalog、阶段、PDP 调用、最终许可、审计策略、Outbox/Receipt 契约与错误语义。

子应用仍负责：
- 正确声明 resourceType、resource ID、租户/范围语义和业务输入摘要；
- 实施资源所有权、状态、业务约束、逻辑引用完整性与本地事务；
- 在本地事务中消费执行许可并写入 Receipt/Outbox；
- 提供业务结果分类和领域级并发/回滚测试。

禁止：
- 在子应用另建一套 PDP/PEP、审计 writer 或私有 operation catalog；
- 仅在 UI/Middleware 鉴权；
- 通过客户端 actor/role/tenant/decision 字段决定权限；
- 在第一次授权通过后长期缓存可执行许可；
- 绕过 PEP 直接调用受保护写 Service；
- 通过通用执行层绕过业务 Service 的所有权和数据完整性检查。

## 7. 入口适配器与覆盖范围

统一管线必须覆盖 Route Handler、Server Component 敏感读取、Server Action（启用时）、服务间 API、内部 Service 的受保护入口、队列消费者、后台任务、定时任务、管理员脚本、迁移/备份/恢复/密钥维护命令、审计查询/详情/导出和跨应用调用。每类入口有对应 Adapter 和静态/动态发现门禁。

普通页面渲染、静态资源、非敏感公共目录读取可按 Catalog 例外处理；必须明确登记排除理由和替代控制，不能依靠未发现入口作为排除依据。

## 8. CI 与发布门槛

CI 必须验证：

1. Catalog 与所有 API、敏感 Server Component、Service、job、script、resource-action 入口完整映射；没有未登记的受保护入口。
2. 所有受保护操作经统一 PEP；不存在裸 PDP、裸 audit writer 或可绕过执行器。
3. 阶段状态机合法：禁止跳级、越权状态转换、过期提交、并发双消费、重复审批和资源/参数替换。
4. PREPARE 绝不产生受保护业务变更；只有 COMMIT_GRANTED 可执行。
5. STEP_UP 认证保证验证正确但不代替业务授权；DUAL_APPROVAL 的审批主体分离；既有单人管理员执行政策不被误改。
6. 授权版本变化、角色/租户撤销、策略/Manifest 变化、设备/会话撤销与 COMMIT 的并发竞态通过故障注入测试。
7. 资源缺失、所有权不匹配、scope 不匹配、状态变化、stale version、无效参数、业务冲突、并发目标消失均按安全响应语义处理并有审计证据。
8. SSO 同库事务原子性、子应用 Outbox 原子性、接收端幂等、重试/积压/死信/恢复和审计故障 fail-closed 行为通过测试。
9. 成功、拒绝、失败、回滚、取消、过期、重放、重复投递及敏感读取的适用分支有 PostgreSQL/契约测试；业务结果和持久化事件均有断言。
10. 事件 metadata 白名单、秘密字段排除、runtime ACL 不可修改、永久保留和审计查询自身审计门禁通过。
11. 新增模块/子应用的架构评审、PR 和发布证据引用本规范及全局数据增长/检索规范。

Catalog 中的受保护操作只要存在未验证分支、未绑定 PEP、未实现 Outbox/事务证据或未通过状态机测试，就不得标记为 verified；严格发布门禁必须拒绝。

## 9. 迁移策略与当前实施状态

### 9.1 Stage 1 G4 的 ADR-037 过渡例外

全局长期边界仍为：SSO 自身审计在 SSO 同库事务内提交；子应用业务状态与本地 Outbox 同事务提交，再由受控投递器调用 SSO 审计接收入口。仅对当前 Stage 1 G4，用户于 2026-12-31 明确选择 ADR-037 方案 B：由于 SSO 与 Calendar 暂时仍连接同一物理 PostgreSQL，Calendar 可对现有统一 `public."AuthAuditEvent"` 执行显式限定、参数化 INSERT，并与 Calendar 业务变更保持同事务原子性。该表级 raw-SQL 例外只覆盖当前 Catalog 已登记的 Calendar 事件，不允许导入 SSO 私有 schema/client/service，不允许任何历史事件修改或 DDL，也不改变 append-only ACL。Stage 6/7 物理数据库分离时必须切换到 Calendar-owned Outbox + SSO audit receiver；不得把该例外当作长期规则。权威边界与退出条件见 ADR-037 §10、审计账本架构 §9.3。

这是全局目标架构，不代表仓库当前已具备完整运行时实现。采用渐进迁移，不一次性替换现有安全实现：

1. 建立统一 Contract、Operation Catalog 扩展和阶段状态机 schema。
2. 建立统一 PEP SDK 核心与 Route/Service/Server Component/Script Adapter。
3. 建立 AuthorizationIntent、COMMIT_GRANTED、Execution Fence、Receipt 和恢复协调实现。
4. 建立统一审计事件与 SSO/子应用 Outbox Adapter。
5. 以 Calendar 作为首个迁移和验证模块；优先解决当前已登记的失败/拒绝审计缺口，并在迁移中消除重复审计调用。
6. 迁移 SSO 身份、授权治理、敏感读取、管理操作和后台维护入口。
7. 所有未来模块从第一天起使用统一 PEP，不允许先形成侵入式私有审计再补迁移。

在运行时代码、自动化测试、CI 证据全部完成之前，文档状态只能标记为“设计基线已确认 / 实施进行中”，不得宣称全局审计或多阶段授权已经落地。

## 10. 决策持久性

本规范是跨模块、跨仓库、跨技术栈的强制架构约束。任何后续实施计划、PR、模块拆分和对话恢复必须读取并遵守本文件。变更只能通过显式架构评审，并同步更新：
- 本文件；
- `docs/architecture/sso-authorization-architecture-v1.md`；
- `docs/security/audit-ledger-architecture.md`；
- `docs/PROJECT-EXECUTION-STATUS.md`；
- 对应 Operation Catalog、测试和 CI 门禁。

不得通过删除文档、改变对话上下文、局部项目约定或技术替换降低要求。
