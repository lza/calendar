# 全局工程质量与自动化验证规范

> 状态：用户批准的全项目强制规范。
> 适用范围：所有生产代码、测试代码、脚本、Migration、CI 工具、共享 package、API、Worker 和未来模块。

## 1. TypeScript 与类型安全

- 所有 TypeScript 项目启用 `strict`。
- 全项目禁止显式 `any`，包括测试、脚本和临时工具；不得通过 eslint-disable、ts-ignore、类型断言或宽泛排除隐藏真实类型问题。
- 强制启用并验证 `noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、`noImplicitOverride`、`noImplicitReturns`、`noFallthroughCasesInSwitch` 等严格选项；若某个工具/生成目录确需例外，必须明确限定路径并证明不影响业务代码。
- 禁止不安全的类型逃逸、未验证的 unknown 转换和不必要的非空断言；外部数据必须先校验再进入领域层。
- CI 必须对 tsconfig 实际解析结果执行策略检查，而不是只检查配置文件文本中是否出现选项。

## 2. 输入校验与边界契约

- 所有外部输入必须在信任边界校验：HTTP body、query、path params、headers、cookies、webhook、文件导入、环境变量、CLI 参数、队列消息和跨服务事件。
- API 输入必须使用 Zod schema；数据库派生字段基础校验优先使用 drizzle-zod，再通过业务 schema 完成权限上下文、字段白名单、跨字段规则和领域约束。
- 所有对象输入默认 strict，拒绝未声明字段；禁止将请求对象直接 spread 到 Drizzle insert/update。
- actor、subject、tenant、owner、role、scope、authorizationVersion 等安全敏感字段必须从可信服务端上下文派生，不能信任客户端提供值。
- 输出 DTO 必须显式 allowlist；不得直接返回数据库行或包含内部 owner/credential/security fields 的对象。
- 环境变量和配置在进程启动或命令执行前校验；缺失或不合法的安全配置必须 fail closed。

## 3. ESLint、格式和静态策略

- 所有模块使用严格 ESLint 和 Prettier，CI 执行 lint 与 format-check；CI 只验证，不自动改写源文件。
- 禁止将 lint、typecheck、测试、覆盖率、Migration 或安全策略降级为 warning-only。
- 禁止新增未处理 Promise、危险动态 SQL、日志敏感数据、测试静默 skip、宽泛 coverage exclude 和未审批的 lint-disable/ts-ignore。
- 对数据库事务内外部网络调用、权限绕过、审计旁路、危险 schema 变更建立可自动执行的静态或结构化检查。

## 4. 事务与外部副作用

- 数据库事务只承载数据库操作；禁止在事务打开期间调用外部 HTTP、SMTP、对象存储、支付、第三方 SDK 或其他不可回滚网络副作用。
- 需要跨数据库/外部系统协调时使用 Transactional Outbox、Inbox/Receipt、幂等键、重试、失败告警和恢复状态机；不得声称跨系统天然原子。
- 业务状态和本地 Outbox 必须同一数据库事务提交；SSO 内审计事件与受保护状态变更必须遵循同库原子性。
- 重试必须有明确幂等语义，不得重复执行不可逆副作用。

## 5. 测试分层和覆盖目标

所有模块按适用性建立 Unit、Integration、Contract 和 E2E 四类自动化验证；用户明确的三级质量目标为最低发布要求：

| 层级 | 强制目标 |
|---|---|
| Unit | Statements 100%、Branches 100% |
| Integration | 所有 API 路由适用业务行为与分支 100%；所有数据库交互分支 100% |
| E2E | 所有定义的业务流程 100% 有端到端验证，包含成功、拒绝、失败、恢复和关键边界路径 |

补充规则：

- 每个测试必须断言业务结果，不得只断言函数被调用或 HTTP status；需要验证持久化状态、授权结果、审计事件和副作用。
- 安全测试必须覆盖拒绝、跨租户/跨 owner、状态变化、重放、并发、失败回滚和恢复分支。
- 每个 PR 必须给出变更 → Unit / Integration / Contract / E2E 的测试映射；不适用层级须说明原因。
- 不允许通过降低覆盖阈值、排除业务文件、mock 掉关键数据库行为或静默 skip 达成表面通过。
- 覆盖率目标尚未由当前仓库全部实现硬门禁；在实现之前仍然是强制目标，不能把未执行报告当作达标。

## 6. CI 发布门禁

每个 PR 的适用质量门至少包括：

1. 锁文件一致的依赖安装。
2. TypeScript 配置策略、类型检查和 ESLint/Prettier。
3. 外部输入 schema、数据库策略和危险事务/网络调用检查。
4. Unit 与 PostgreSQL Integration，按变更影响运行 Contract/E2E。
5. 100% 覆盖目标报告和阈值检查。
6. 审计 operation catalog、统一 PEP 覆盖、Outbox/Receipt 和状态机测试。
7. Drizzle migration 空库初始化、前向 Migration 失败回滚/重试、catalog/ACL 检查。
8. Next.js/应用构建与必要运行时配置验证。

缺少必需报告、门禁被 skip、报告无法解析或覆盖率低于目标均视为失败。正式发布必须在确切 Release Candidate SHA 上重跑完整适用门禁。

## 7. 规则状态

本规范已获批准并形成文档约束；TypeScript 的部分策略、Drizzle、审计 metadata/catalog、PostgreSQL ACL 和部分测试门禁已经实施。全仓 ESLint/Prettier、100% 覆盖率硬阈值、全部 E2E 流程覆盖、事务内网络调用检查及统一 PEP 状态机 CI 仍须逐项实施和验证。不得将规范批准等同于实施完成。
