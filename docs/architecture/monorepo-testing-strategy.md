# Monorepo 自动化测试架构与质量门禁

> 状态：全项目强制测试规范；具体实施状态以 CI 证据和项目执行台账为准。
>
> 适用范围：SSO、Calendar 和未来所有业务子项目。
>
> 本文定义测试边界、目录组织、自动化层级、数据库隔离、CI 执行策略和质量门禁。它是测试工程设计规范，不代表所有测试脚本、工作流或测试环境已经实现。

## 1. 目标

采用 pnpm Monorepo 后，测试必须以独立项目为基本组织单元。SSO 与 Calendar 拥有独立的测试生命周期、配置、依赖、数据源、命令、报告和 CI 工作流；不得将两个项目的测试用例、测试数据库或 fixtures 混合管理。

目标是尽可能通过自动化脚本完成单元测试、集成测试、契约测试和端到端测试，降低人工测试工作量。人工测试只用于自动化难以可靠覆盖的探索性体验、视觉判断或真实设备验证，不作为常规回归的主要手段。

## 2. 测试治理原则

1. **项目自治**：每个应用负责自身测试、质量门禁和测试环境。
2. **数据库物理隔离**：每个项目使用独立测试数据库实例/集群和独立凭据；不得共用生产数据库或其他项目的测试数据库。
3. **依赖边界清晰**：项目内部测试使用项目自己的模块和数据；跨项目测试只通过正式 API、OIDC、SDK、事件协议或用户可见流程。
4. **自动化优先**：可重复、可判定的测试必须优先编写为自动化脚本。
5. **分层反馈**：单元测试快速反馈；集成测试验证真实组件协作；契约测试验证服务边界；E2E 验证关键用户旅程。
6. **可重复和可并行**：测试不得依赖执行顺序、开发者本地状态或共享可变数据。
7. **失败可诊断**：失败报告包含项目、测试层级、测试用例、环境标识和必要日志，不输出凭据或敏感数据。
8. **默认安全**：目标数据库或环境无法确认时拒绝执行；测试不得对生产环境执行写入、迁移、清理或重置。
9. **测试代码也是代码**：测试用例必须可审查、版本控制、持续运行和维护。
10. **避免无效重复**：同一业务规则由其权威项目进行完整验证；其他项目只验证其消费的契约和边界行为。

## 3. 项目级目录和命令边界

建议每个应用维护自己的测试资产：

```text
apps/
  sso/
    package.json
    drizzle/
      schema.ts
      migrations/
    tests/
      unit/
      integration/
      contract/
      e2e/
      fixtures/
      helpers/
    playwright/
    vitest.config.ts        # 或项目选定的测试运行器配置
    playwright.config.ts
  calendar/
    package.json
    drizzle/
      schema.ts
      migrations/
    tests/
      unit/
      integration/
      contract/
      e2e/
      fixtures/
      helpers/
    playwright/
    vitest.config.ts
    playwright.config.ts
packages/
  ...                       # 共享 SDK/工具包各自维护自己的测试
```

以上是目标组织示意，不要求所有测试运行器配置文件必须采用相同名称。项目可以根据技术栈选型，但必须保持边界明确。

### 3.1 项目命令

每个项目的 `package.json` 应提供独立命令，例如：

- `test:unit`
- `test:integration`
- `test:contract`
- `test:e2e`
- `test:coverage`
- `test:ci`

根目录只提供 workspace 编排入口，例如通过 pnpm filter 调用指定项目的命令。根目录不得把 SSO 与 Calendar 的测试文件 glob 混在一个命令里，也不得让某项目的测试脚本默认连接另一个项目的数据库。

建议的调用方式示例：

```bash
pnpm --filter @app/sso test:unit
pnpm --filter @app/sso test:integration
pnpm --filter @app/calendar test:unit
pnpm --filter @app/calendar test:integration
```

示例 package 名称和命令须以实际 workspace 配置为准；不得在尚未创建相应脚本时宣称命令已可运行。

### 3.2 配置和数据独立

每个项目独立维护：

- 测试运行器配置和 setup/teardown。
- 测试环境变量模板及连接校验。
- 测试数据库初始化、Migration 和 Seed。
- Fixtures、Factory、Mock、测试辅助函数。
- 覆盖率配置、阈值和报告目录。
- E2E 测试账号、浏览器配置和服务启动方式。
- CI 工作流或可独立调用的 CI job。

共享测试工具只有在确实存在跨项目通用能力时才放入公共 package；不得共享带有项目业务语义的 fixtures、数据库连接或数据清理逻辑。

## 4. 测试层级与职责

### 4.1 单元测试（Unit）

目的：以低成本验证单个函数、模块、领域服务或纯业务规则。

要求：

- 不连接真实 PostgreSQL，不访问网络，不依赖其他项目服务。
- 对外部依赖使用可控 fake/mock；不得 mock 被测对象本身的核心逻辑。
- 覆盖正常路径、边界值、异常路径、权限拒绝和状态转换。
- 时间、随机数、ID 和外部响应应可控。
- 执行快速、可并行、无共享状态。
- 不把大量实现细节断言当作业务正确性证明。

SSO 单元测试重点：认证状态机、OPAQUE 流程编排边界、授权策略计算、Grant 合并/撤销、TenantMembership 继承、Manifest Schema 校验、风险 obligations、Execution Fence 状态判定、审计事件脱敏规则。

Calendar 单元测试重点：日期计算、农历/节气适配、节日规则、放假调休区间、日历展示数据转换、自定义节日范围和可见性规则。

### 4.2 集成测试（Integration）

目的：验证项目内部真实模块协作和数据库行为。

要求：

- 连接该项目独立、可销毁、可重建的 PostgreSQL 测试实例/数据库。
- 使用该项目真实 Drizzle database client、Migration 和必要的真实基础设施适配器。
- 验证事务、唯一约束、CHECK、并发竞争、幂等、回滚、索引相关查询行为和应用层逻辑引用校验。
- 每个测试或测试套件拥有明确数据隔离策略；可使用事务回滚、独立 schema/数据库或唯一测试数据命名空间。
- 对并发、一次性消费、版本冲突和状态转换编写确定性测试，不依赖任意 sleep。
- 测试结束清理仅限当前测试创建的数据；不得执行不受目标保护的全库清理。
- 测试数据库应由脚本初始化和迁移，不依赖人工预先建表或手工导入数据。

SSO 集成测试只能连接 SSO 测试数据库；Calendar 集成测试只能连接 Calendar 测试数据库。若 Calendar 需要 SSO 行为，应使用契约测试、受控 SSO 测试服务或专用 E2E 环境，不得直接读写 SSO 数据库。

### 4.3 契约测试（Contract）

目的：验证项目间协议兼容，不共享数据库。

覆盖：

- OIDC Authorization Code + PKCE、Token/JWKS、Session/BFF 接入约定。
- SSO SDK 的请求/响应 Schema、错误码、版本和超时语义。
- PDP/PEP 请求上下文、决策结构、obligations、versionVector 和 fail-closed 行为。
- Manifest 提交/发布协议、ResourceDefinition/Action/Permission 标识和版本兼容。
- Outbox/Receipt 事件 Schema、幂等键、重复消息和 payload hash 冲突。
- Web Component 概览注册、加载、生命周期和错误边界协议。

协议 Schema 应尽可能由可执行的 Zod/JSON Schema/OpenAPI 定义驱动测试。Provider 验证服务端实际响应；Consumer 验证客户端实际使用方式。契约变更必须在 CI 中发现不兼容情况。

契约测试不应把两个项目的内部数据库表结构作为跨项目契约。

### 4.4 端到端测试（E2E）

目的：从真实浏览器或外部客户端验证完整用户旅程和系统边界。

要求：

- 使用独立 E2E 环境、独立测试账号和独立测试数据库实例。
- 通过真实 HTTP/OIDC/浏览器交互完成流程，不绕过业务 API 直接修改数据库来制造主要测试结果。
- 可以通过受控管理 API、专用 Seed 或测试专用初始化脚本准备初始状态。
- 优先覆盖关键业务路径、权限边界、拒绝路径和故障恢复。
- 使用稳定 locator、明确等待条件和可复现数据；禁止依赖固定 sleep 或脆弱的页面坐标点击。
- 失败时保存截图、浏览器 trace、控制台错误和服务端关联日志；日志必须脱敏。
- E2E 测试必须可在 CI 无头模式执行。

SSO E2E 重点：注册/审核/邮箱验证、登录和 OPAQUE 升级、MFA、Tenant 选择、权限查看与申请、管理员授权/撤权、账号停用/逻辑删除/恢复、审计查询和敏感操作授权流程。

Calendar E2E 重点：SSO 登录接入、当前 Tenant 上下文、Calendar 入口概览、日历浏览、节假日显示、自定义节日 CRUD、权限拒绝、数据范围隔离和打印体验。

### 4.5 视觉与可访问性自动化

- 使用浏览器自动化执行关键页面截图回归；基线更新必须审查差异。
- 对关键页面运行可访问性自动扫描，验证语义结构、标签、键盘操作和对比度基础规则。
- 视觉快照不应取代业务断言；动态日期、随机内容和不稳定区域应固定或屏蔽。
- 人工视觉检查只作为补充，不得代替可自动判定的功能测试。

## 5. 跨项目测试边界

### 5.1 禁止事项

- Calendar 测试不得连接 SSO 数据库。
- SSO 测试不得连接 Calendar 数据库。
- 不得在一个项目的集成测试中直接 import 另一个项目的内部实现。
- 不得把跨项目数据库表、Drizzle table 或内部 SQL 当作服务契约。
- 不得在根目录执行一个无边界的测试 glob，把所有项目的测试混合运行。
- 不得使用同一个可写测试数据库供多个项目并行测试。

### 5.2 允许的跨项目验证

只保留必要的系统级场景：

1. OIDC/SDK 契约测试：验证 SSO 对接协议。
2. SSO + Calendar E2E：验证登录、授权、入口概览和业务访问。
3. 必要的故障注入：SSO 不可用、PDP 超时、版本不一致时 Calendar 必须 fail closed。
4. 兼容性测试：验证 SSO SDK 与 Calendar 当前接入版本兼容。

跨项目 E2E 环境可以同时部署两个项目，但必须使用两个独立数据库实例。测试数据准备与清理分别由各自项目的受控接口或脚本负责。

## 6. 测试数据库安全

### 6.1 独立实例

- SSO 单元测试不需要数据库；SSO 集成/E2E 使用 SSO 专属测试 PostgreSQL 实例。
- Calendar 单元测试不需要数据库；Calendar 集成/E2E 使用 Calendar 专属测试 PostgreSQL 实例。
- 跨项目 E2E 同时使用独立 SSO 测试实例和 Calendar 测试实例。
- 测试数据库与开发、预发布和生产数据库使用不同凭据和网络访问策略。
- 测试数据库实例可通过 CI 临时服务或专用隔离环境提供；不得要求使用 Docker Compose。
- **本地没有 CI 时不要求 Docker Compose，也不假设测试 PostgreSQL 已存在。** 当即将运行需要 PostgreSQL 的集成测试或 E2E 测试时，测试流程应先检查对应项目的专属测试数据库是否已配置且可连接；若不存在，应停止在数据库操作之前，明确提示用户手动创建该项目的独立测试数据库，并给出创建、连接身份核验和配置环境变量的步骤。
- 本地单元测试不需要为了测试而创建数据库。只有执行需要真实 PostgreSQL 的测试层级时才提示创建测试库。
- 测试脚本不得自动创建、猜测或回退到开发库/默认库/生产库；不得在未确认目标身份时运行 Migration、Seed、清理或测试写入。用户创建后，脚本仍须执行连接目标与项目归属校验。
- 本地 SSO 与 Calendar 测试数据库分别创建、分别配置、分别使用；跨项目 E2E 必须同时具备两个独立测试数据库。

### 6.2 连接目标保护

测试启动脚本必须在执行任何 Migration、Seed、DELETE、TRUNCATE 或测试写入前校验：

- DATABASE_URL 存在且格式有效。
- 目标 host、port、database 和用户符合当前项目测试环境白名单。
- 连接目标明确标记为测试环境。
- 数据库身份与当前项目匹配。
- 目标不是生产环境，也不是其他项目数据库。

缺少任何关键配置、目标无法识别或环境标记不匹配时立即失败。禁止默认回退到 localhost 的通用数据库名，禁止根据开发者机器默认配置推断测试目标。

### 6.3 初始化与清理

- Migration、Seed、清理和销毁由项目自己的脚本负责。
- 每次 CI job 使用独立数据库或独立实例，避免并发 job 相互污染。
- 清理脚本必须验证项目标识和测试环境标识后才能执行。
- 禁止在测试中使用未限定目标的 任何历史 Prisma reset 命令（当前使用 Drizzle 专用、目标受保护的测试数据库生命周期命令）。
- 不允许测试代码自动发现并清理“看起来像测试数据”的未知记录。
- 测试结束后保存必要报告，再销毁临时资源。

## 7. 自动化测试工具选型原则

不强制所有项目使用完全相同的测试框架，但要减少不必要的工具种类，并确保可在 CI 中无头运行。

建议：

- 单元/集成：根据项目技术栈选用 Node.js 原生测试运行器、Vitest 或 Jest；一个项目应尽量统一。
- 浏览器 E2E：Playwright。
- HTTP/API：使用真实 HTTP 调用的测试客户端或 Playwright APIRequest；Schema 契约可使用 Zod/OpenAPI 校验。
- 覆盖率：使用项目测试运行器支持的覆盖率工具，生成机器可读报告。
- 数据库：真实 PostgreSQL 测试实例；禁止用 SQLite 替代 PostgreSQL 来验证 PostgreSQL 专属行为。
- 静态质量：TypeScript、ESLint/等价 lint、格式检查、Drizzle schema 校验、Migration SQL 静态检查。

工具选择应服从可维护性，不为了追求“测试工具齐全”引入多个重复框架。

## 8. 测试用例设计与覆盖要求

每个测试用例应至少明确：

- 所属项目和测试层级。
- 对应需求、缺陷或安全不变量。
- 初始状态和数据准备方式。
- 执行步骤。
- 预期结果和失败语义。
- 是否访问数据库、网络或浏览器。
- 并发、幂等和清理要求。
- 是否涉及敏感数据及日志脱敏要求。

优先覆盖：

1. 正常路径。
2. 输入边界和非法输入。
3. 未授权、越权、跨 Tenant 和资源范围拒绝。
4. 状态机非法转换和重复请求。
5. 并发竞争、唯一约束冲突和幂等。
6. 依赖服务超时、不可用、响应异常和版本不一致。
7. 数据持久化、事务回滚和迁移兼容。
8. 账号停用/逻辑删除后历史引用保留。
9. 审计事件是否正确产生且不包含敏感信息。
10. 数据范围过滤在列表、分页、统计和导出中的一致性。

安全相关测试必须验证拒绝路径，不应只验证成功路径。

## 9. 覆盖率和质量门禁

- 覆盖率必须满足全局工程质量规范的 Unit / Integration / E2E 目标；100% 是强制目标，不得以风险指标表述降低要求。
- 对授权、认证、账号生命周期、Tenant 隔离、数据范围、恢复、审计和敏感操作栅栏等安全关键模块，设置更高的分支覆盖要求，并对关键状态转换逐项列测试。
- 不得通过无业务价值断言、排除安全关键文件或降低分支统计口径伪造覆盖率；每个断言必须验证业务结果。
- 新增业务逻辑必须新增对应自动化测试；修复缺陷必须添加可复现回归用例。
- CI 报告分别展示 SSO、Calendar 和共享 package 的测试结果、覆盖率及失败日志。
- 项目自己的质量门禁由该项目负责；根级 CI 负责 workspace 完整性、共享包兼容性和必要跨项目 E2E。
- 失败测试不得被静默跳过；Skip 必须有明确原因、责任人/恢复条件和可追踪记录。

## 10. CI 工作流与变更影响分析

### 10.1 项目级工作流

建议建立独立 workflow/job：

- SSO CI：SSO lint/typecheck/unit/integration/contract/build。
- Calendar CI：Calendar lint/typecheck/unit/integration/contract/build。
- Shared package CI：仅对受影响共享包执行自身测试，并运行必要消费者兼容检查。
- System E2E：在 SSO、Calendar 或接入协议发生相关变更时运行，使用两个独立测试数据库实例。

### 10.2 按变更范围执行

- 仅修改 `apps/sso/**`：运行 SSO 全部适用测试；如影响 OIDC/PDP/SDK/Manifest 等公开契约，再运行相关消费者契约测试和系统 E2E。
- 仅修改 `apps/calendar/**`：运行 Calendar 全部适用测试；若改变 SSO 接入行为，运行对应契约和系统 E2E。
- 修改共享 SDK/package：运行该 package 自身测试、所有受影响消费者的契约测试和必要集成测试。
- 修改根 workspace、pnpm 配置、公共构建工具或 CI：运行受影响项目的基础质量门禁。
- 修改数据库 Migration/Drizzle schema：运行所属项目的 Schema 校验、Migration 从空库部署测试、升级路径测试和集成测试。
- 影响认证/授权/租户/审计等安全边界的变更，必须运行相关安全回归测试，不得仅凭目录过滤跳过。

### 10.3 CI 并行与报告

- SSO、Calendar 和共享包的独立 job 可并行运行。
- 每个 job 使用独立测试数据库和独立数据命名空间。
- 测试失败时上传 JUnit/机器可读报告、覆盖率、E2E trace 和脱敏日志。
- 根级汇总只汇总结果，不把不同项目的测试数据或报告目录混成无法追溯的单一报告。
- CI 的 job 名称、缓存键和制品名称应包含项目与测试层级。

## 11. 测试环境与外部依赖

- 默认使用可控本地 fake/mock 或 CI 专用服务。
- 需要验证 OIDC、邮件、对象存储等外部集成时，优先使用官方测试模式、沙箱账号或可控适配器。
- 不使用真实用户邮箱、真实生产 Token、真实密钥或生产数据作为测试 fixture。
- 邮件测试通过本地捕获服务或测试适配器验证邮件内容、链接和一次性消费流程，不依赖人工打开邮箱。
- 时间相关测试使用可注入时钟；不得依赖真实日历日期导致用例不稳定。
- 不稳定的第三方服务测试应与核心 PR 门禁隔离，并有明确告警和重试策略；不得用无限重试掩盖产品缺陷。

## 12. 自动化成熟度路线

### 阶段一：边界与安全

1. 为 SSO、Calendar 建立独立测试命令和目录。
2. 为两者配置独立测试数据库实例与 fail-closed 连接保护。
3. 将现有混合测试按业务归属拆分；不改变测试语义时优先搬迁，必要时重写。
4. 建立每项目独立的 Migration 从空库部署测试。
5. CI 分别运行两个项目的基础测试。

### 阶段二：分层覆盖

1. 将纯业务逻辑从数据库/HTTP 适配层分离，增加单元测试。
2. 为事务、并发、约束、引用校验和状态机增加 PostgreSQL 集成测试。
3. 为 OIDC、PDP/PEP、Manifest、SDK 和事件协议增加契约测试。
4. 为每个项目建立 Playwright E2E 测试框架。

### 阶段三：关键旅程与安全回归

1. 自动化覆盖注册、登录、Tenant、授权、撤权、审计等 SSO 关键旅程。
2. 自动化覆盖 Calendar 主要日历浏览、节日管理和权限隔离旅程。
3. 建立跨项目登录、授权和 fail-closed 系统 E2E。
4. 将关键安全不变量映射到持续回归测试。

### 阶段四：质量治理

1. 按全局工程质量规范执行 Unit statements/branches 100%、Integration API/DB 分支 100%、E2E 业务流程 100% 目标；覆盖率报告和硬阈值未接入 CI 前，状态必须标记为未完成。
2. 增加视觉快照、可访问性、性能和数据库查询回归。
3. 依据变更影响自动选择测试矩阵。
4. 定期清理 flaky tests、过期 fixtures 和无效 mock。
5. 统计自动化覆盖、CI 时长、失败率和人工回归投入，持续降低测试人力需求。

## 13. 验收标准

测试架构达到可接受状态至少应满足：

- [ ] SSO 与 Calendar 各自拥有独立测试命令、配置、目录和报告。
- [ ] SSO 与 Calendar 的集成/E2E 测试使用不同 PostgreSQL 测试实例。
- [ ] 所有测试数据库连接在执行写操作前验证目标身份。
- [ ] 单元测试不依赖真实数据库或外部网络。
- [ ] 两个项目均有自动化 Migration 从空库部署和集成测试。
- [ ] 两个项目均有自动化 E2E 执行入口。
- [ ] 跨项目测试通过正式协议，不直接访问对方数据库或内部实现。
- [ ] 共享 SDK/契约变更能够触发受影响消费者验证。
- [ ] CI 可按变更范围执行项目级测试，并保留必要安全回归。
- [ ] 测试失败可定位到项目、层级和具体用例，且日志脱敏。
- [ ] 常规回归不依赖人工登录、手工改库、手工发邮件或人工逐项点击。
- [ ] 生产数据库不能成为任何自动化测试的数据源或写入目标。

## 14. 与其他架构规范的关系

- 数据库实例、迁移、连接保护和 SQL 规范遵循《PostgreSQL 数据库设计与开发规范》。
- SSO 授权、审计、Execution Fence 和数据范围测试遵循 SSO 授权架构及资源 Manifest 规范。
- 项目间认证、授权和事件协议测试遵循 SSO 接入协议与 SDK 契约。
- 本文只规定测试组织与验证方式，不改变各项目业务架构、授权语义或数据库权威边界。


## 15. 当前单体阶段的过渡命令（2026-12-22）

在 pnpm workspace 和 `apps/sso` / `apps/calendar` 尚未建立前，根目录先提供测试类型分离；这不是最终项目级拆分。

- `pnpm test:unit`：只运行不依赖 PostgreSQL 的单元测试。
- `pnpm test:integration`：先验证 `DATABASE_URL`、`DATABASE_ENVIRONMENT=test`、专用 `AUTH_PERSISTENCE_TEST_DATABASE_URL`、`*_test` 数据库名和实际 PostgreSQL 身份，再运行 `*.integration.test.ts`。
- `pnpm test:all`：先运行 unit，再运行 PostgreSQL integration。
- `pnpm test`：完整测试入口，等价于 `test:all`；没有专用测试库时会在集成测试启动前失败，不再静默跳过整组集成测试。
- `pnpm check`：typecheck、完整测试和 production build 的综合门禁。
- `pnpm db:audit-policy`：静态扫描 Drizzle schema 与 Migration，不连接数据库。
- `pnpm db:check-policy`：严格静态策略门禁，要求禁止 Drizzle `relations()`、`foreignKey()`、`.references()`、物理 FK/REFERENCES 和用户自定义 Trigger Migration；已接入 CI。`pnpm db:assert-no-physical-fks` 在隔离 PostgreSQL 中检查物理 FK 与用户定义 Trigger 目录均为零。

本地没有 CI 自动提供的 PostgreSQL 时，只有在需要运行 integration/E2E 时才需要测试库。此时先提示开发者创建独立测试数据库并设置项目专属 URL；不使用 Docker Compose，不自动创建，不回退到开发库或生产库。


## 16. 全局工程质量与数据库测试回滚强制规则（2026-12-27）

本节与 [全局工程质量规范](./global-engineering-quality-standard.md)、[全局数据库与 API 契约规范](./database-and-api-contract-standard.md) 一致，适用于所有模块，不因 Monorepo 尚未完成而延期其设计约束。

- Unit：Statements 100%、Branches 100%。
- Integration：所有 API 路由适用行为/分支和数据库交互分支 100%。
- E2E：每个定义的业务流程必须有端到端验证，覆盖成功、拒绝、失败、恢复和关键边界。
- 每个 PR 必须映射变更与 Unit / Integration / Contract / E2E；不适用层级必须说明理由。
- 每个数据库集成测试默认独立事务并在用例结束自动回滚；真实 COMMIT 可见性、跨连接并发、advisory lock、Migration/DDL、ACL 和 Outbox 投递等场景可例外，但必须登记理由、隔离方式和 teardown。
- 所有 API 输入使用 Zod；数据库派生基础 schema 使用 drizzle-zod；外部对象默认 strict，DTO 显式 allowlist。
- 测试必须断言业务结果和数据库状态；不能用 mock 替代需要真实 PostgreSQL 验证的锁、事务、约束和并发语义。
- 未达 100% 目标、缺少报告或门禁被 skip 均不能被称为达标。硬阈值及全流程覆盖门禁尚在实施中，直到代码与 CI 验收完成前持续标记为待完成。
