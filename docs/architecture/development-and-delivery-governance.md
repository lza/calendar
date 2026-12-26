# 全局研发交付与助手执行规范

> 状态：用户批准的全项目强制规范。
> 适用范围：所有现有和未来模块、分支、PR、CI/CD、维护任务及由助手代为执行的仓库操作。

## 1. Git 工作流与分支治理

1. 日常变更必须在功能/修复/文档分支进行，不直接向受保护主分支提交。
2. 开始工作前读取全局规范索引、项目执行台账，并核对远程分支、当前 HEAD、PR 和 CI；以 GitHub 实时事实为准，不凭聊天记录猜测。
3. 变更通过 Git commit 和 Pull Request 交付。除非用户明确授权，不得合并 PR、关闭 PR、将 Draft PR 转为 Ready，或改变用户指定的 PR 生命周期状态。
4. 不重写已发布/共享分支历史，不使用 force push；更新 ref 必须使用预期 SHA/lease 保护并在冲突时重新读取最新 HEAD。
5. 助手根据工作需要控制提交边界、提交信息和提交时机；不得把源代码、锁文件、生成文件或进度文档的提交控制权交给自动化 Bot。
6. GitHub Actions 默认只读：不得自动 commit、push、创建提交或改写进度台账。Workflow permissions 使用完成任务所需的最小权限，常规质量门禁仅需 contents: read。
7. 不生成 ZIP 或其他压缩包作为代码交付方式；直接提交 Git 并通过 PR 提供可审查变更。只有用户明确要求特定归档制品时才例外。

## 2. CI 推进与失败处理

1. PR 是存在开放 PR 时的权威完整 CI 执行入口；Push workflow 负责检测开放 PR，避免对同一变更重复执行完整质量门禁。
2. Push 与 PR 入口必须复用同一套 reusable workflow，不维护两份重复质量检查逻辑。
3. CI 成功后，下一次可交互时主动检查确切 HEAD 的 Push/PR workflow、所有必需 jobs 和被 skip 的 jobs；若无用户决策依赖，继续当前阶段下一项，不要求用户重复发送“继续”。
4. CI 失败必须先读取失败 job/step/log，定位根因、修复并重新运行完整相关门禁；不得绕过、静默跳过或把失败描述成通过。
5. CI 仍在运行时不得声称验收完成。不得把旧 SHA 的成功结果套用到新提交。
6. 不宣称已运行本地命令、测试或构建，除非确实执行并有结果；没有本地仓库运行能力时，明确以 GitHub CI 作为验证证据。
7. 任务可以安全并行时优先并行；优先按同一依赖边界形成完整、可审查的变更批次，减少重复安装、重复 PostgreSQL 启动和重复 CI，但不得为了减少 CI 把不相关或高风险改动捆成不可诊断的大提交。
8. 所有 CI 例外、跳过项、失败重试和人工批准必须有可追溯记录。

## 3. 阶段推进、进度报告和跨对话恢复

每次实质推进遵循：

1. 读取 `docs/architecture/PLATFORM-ARCHITECTURE-STANDARDS.md`。
2. 读取 `docs/PROJECT-EXECUTION-STATUS.md`，确认整体阶段、当前子步骤、已完成/未完成事项、最新 commit/PR/CI。
3. 读取当前工作引用的专项文档和必要源代码。
4. 开始实施前，用简明方式说明当前总体阶段、当前子步骤、已完成、正在做和下一步；无需决策时直接继续，不制造不必要的确认环节。
5. 每次有实质变化，先更新 Git 执行台账，再报告用户；记录决策、文件、commit SHA、PR、确切 CI run/job、遗留事项和下一步。
6. 汇报必须区分设计完成、代码完成、CI 验证、OCI 构建/发布和生产验收。

## 4. 当前技术验证阶段的 CI/CD 决策

以下是用户已批准的全局工程与交付约束：

- Node.js 24 为运行时/CI 基线；pnpm 使用仓库锁定的版本和 frozen lockfile。
- CI PostgreSQL 使用 PostgreSQL 16 Alpine 服务镜像；镜像标签升级必须通过兼容性验证。
- Push/PR 共用 reusable workflow；同一分支已有开放 PR 时，Push 入口不得再重复跑完整质量门禁。
- 正常 PR/Push CI 执行类型检查、静态策略、Drizzle 空库/迁移验证、PostgreSQL 测试、审计 ACL/目录门禁、构建及适用的配置验证。
- **技术验证阶段的常规 CI/CD 不构建、不发布应用 OCI 镜像。** OCI 构建、签名、SBOM、provenance 和发布仅在明确批准的真实生产部署验证/发布流程中执行；不能因 tag push 自动触发生产镜像发布。
- Caddy 配置校验可以作为轻量配置门禁保留；它不是应用 OCI 镜像构建。
- 本地开发和本地数据库测试不以 Docker Compose 为前提；使用用户本机 PostgreSQL。CI 可使用隔离 PostgreSQL service container。
- 缓存只用于加速可重建产物，不得缓存秘密、数据库状态或跨项目可变测试数据。
- PR-Agent / AI review 只能作为辅助审查，不能替代 CI、安全门禁或人工决策，也不得自动提交代码。当前 PR-Agent 自动审查因 Gemini 配额/差异规模问题处于暂停状态；如恢复，使用仓库 Secret `GEMINI_API_KEY`，必须受限于 PR diff/配额，并保持只读，不得 commit/push。

## 5. 例外与禁止事项

- 不得用 `continue-on-error`、`|| true`、warning-only、宽泛 ignore 或删减测试来掩盖质量门禁失败。
- 不得因上下文切换擅自改变已批准架构决策。
- 例外必须经用户明确批准，记录范围、理由、风险、补偿控制、责任人和复审/到期条件。
- 本项目当前 PR #72 的 Open / Draft / Unmerged 状态是明确的用户约束；除非用户明确授权，不得改变。
