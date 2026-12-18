# 账号凭据渐进迁移设计（提案）

> 状态：设计提案，尚未实现。本文不授权切换任何真实账号，不改变当前认证行为。
>
> 当前依赖 `@serenity-kit/opaque@1.1.0` 的 WASM 畸形参数压力测试曾失败；按用户决定，压力测试暂停，等待正式发布并核验 1.1.1。生产环境必须保持 `OPAQUE_PROTOTYPE_ENABLED=false`。

## 1. 目标与非目标

目标：

- 让现有 `LEGACY_SCRYPT` 账号可选择性地登记 OPAQUE 凭据，并在准备充分后显式切换认证主凭据。
- 不因登记 OPAQUE record 就自动切换账号；不批量迁移；不让一次失败或浏览器关闭锁死账号。
- 让凭据切换、版本递增、挑战失效和 Session 撤销在同一数据库事务中完成。
- 为密码变更、密码重置、账号恢复、回滚和审计定义一致规则。

非目标：

- 本阶段不实现迁移 API、UI、数据库 migration 或生产开关。
- 不在当前 1.1.0 依赖上恢复压力测试。
- 不把 OPAQUE sessionKey 用作应用 Session，也不改变现有应用 Session cookie 设计。

## 2. 当前代码事实

当前模型与路由呈现两层状态：

- `User.passwordHash` 保存现有 scrypt 哈希。
- `UserCredential` 保存 `authScheme`、`opaqueRecord`、`opaqueKeyId`、`credentialVersion`、`migratedAt`。
- OPAQUE 注册完成只写入 record 与 key id，且明确保留 `authScheme=LEGACY_SCRYPT`。
- 传统 `POST /api/auth/login` 按 `UserCredential.authScheme` 限制认证方式；仅无凭据行的历史账号或 `LEGACY_SCRYPT` 可走 scrypt，`OPAQUE` 不会回退到旧哈希。
- OPAQUE 登录只接受 `authScheme=OPAQUE` 且 key id 匹配的凭据，并在创建 Session 时重新检查 credentialVersion。
- 密码修改和密码重置会递增 credentialVersion 并撤销现有 Sessions；但当前两条密码流程仍然只更新 scrypt 哈希。
- `getCurrentUser()` 检查 Session 撤销、过期、用户邮箱，并比较 Session 与当前 `credentialVersion`；版本不一致时拒绝并撤销该 Session。
- `AuthSession.credentialVersion` 已存在；传统 Session 创建会显式写入当前版本，并在密码验证与 Session 持久化之间通过 User 行锁和预期版本检查防止竞态。
- OPAQUE 登记 challenge 绑定 credentialVersion，并在 finish 时消费；数据库约束保证 opaqueRecord 与 opaqueKeyId 同时为空或同时非空。

以上意味着：**不能只把 authScheme 更新为 OPAQUE 就认为迁移安全完成。** 传统登录路由目前不会因 authScheme 改变而拒绝 scrypt；同时，密码修改/重置路由尚未按认证方案分流。迁移前必须先补齐这些强制边界。

## 3. 建议的状态机

| 状态 | authScheme | scrypt passwordHash | OPAQUE record | 允许的认证方式 |
|---|---|---|---|---|
| L0 传统账号 | LEGACY_SCRYPT | 必须存在 | 空 | 仅 scrypt |
| L1 已登记、未迁移 | LEGACY_SCRYPT | 必须存在 | 存在且 key id 有效 | 仅 scrypt |
| L2 切换处理中 | 不对外暴露中间状态 | 保持原值 | 必须存在 | 不签发新 Session |
| O1 OPAQUE 主凭据 | OPAQUE | 可在受控回滚期暂留，随后清除 | 必须存在且 key id 有效 | 仅 OPAQUE |
| R1 恢复处理中 | 维持原认证方案或暂时冻结 | 不直接覆盖 | 不直接覆盖 | 不签发新 Session，直至恢复事务完成 |

L1 是当前原型实际实现的状态。L1 不等于迁移成功，也不能被 OPAQUE 登录端点接受。

## 4. 建议迁移流程

### 阶段 A：先修认证分流，不改变账号状态

在任何真实迁移之前，先完成并测试：

1. 传统登录必须读取账号凭据状态。只有无 UserCredential（兼容尚未创建 credential row 的历史账号）或 `authScheme=LEGACY_SCRYPT` 时才允许 scrypt 验证；`OPAQUE` 账号必须拒绝传统 scrypt 登录。对 credential row 缺失的兼容策略应明确、可审计，不能把数据库异常当成 legacy。
2. OPAQUE 登录必须同时检查 `authScheme=OPAQUE`、record 存在、key id/套件受支持、credentialVersion 匹配。
3. 密码修改和密码重置必须按 authScheme 分流。OPAQUE 主凭据账号不能只更新 scrypt hash；必须使用专门的 OPAQUE 凭据更新/恢复流程，或明确拒绝旧密码接口。
4. Session 验证应考虑将 `AuthSession.credentialVersion` 与当前 `UserCredential.credentialVersion` 比较，作为撤销遗漏的纵深防御。需定义历史用户无 credential row 的兼容规则，并补充并发与回归测试。
5. 对任何认证方案不匹配、记录不完整或 key id 不支持的情况 fail closed，不尝试静默 fallback。

### 阶段 B：用户主动登记（当前原型的后续正式化）

1. 用户先通过现有 scrypt 登录，并在受信任的已登录 Session 下重新验证当前密码。
2. 服务端锁定 User 行，重新核验密码哈希未变化，再读取/创建 UserCredential。
3. 只允许从 L0 登记到 L1；已有 OPAQUE record 时拒绝覆盖。
4. challenge 绑定 userId、credentialVersion、过期时间，并且一次性消费。
5. 完成后只保存 OPAQUE record/key id，authScheme 仍为 LEGACY_SCRYPT；不改变既有登录行为。
6. 记录不包含密码、registration record、OPAQUE transcript 或 sessionKey 的审计事件。

### 阶段 C：显式切换到 OPAQUE 主凭据

仅在依赖修复版本核验、压力/恢复/性能回归、真实浏览器 E2E 和正式安全评审完成后开放。

1. 用户主动确认切换；使用当前已认证 Session + 新鲜的重新验证步骤，不能仅凭长期 Session。
2. 服务端锁定 User 行，按统一锁顺序读取 UserCredential；确认仍处于 L1、record/key id 有效、challenge 未过期且 credentialVersion 未变化。
3. 在同一 PostgreSQL 事务内：
   - 将切换 challenge 原子消费；
   - 将 authScheme 从 LEGACY_SCRYPT 条件更新为 OPAQUE；
   - 递增 credentialVersion；
   - 写入 migratedAt；
   - 撤销该用户全部现存 Sessions；
   - 使所有登记/登录/恢复挑战失效；
   - 写入不含凭据材料的审计事件。
4. 事务提交后才允许用户通过 OPAQUE 重新登录并取得新 Session。事务失败时保持 L1，不能留下半切换状态。
5. 切换完成后，传统登录必须拒绝 scrypt，即使数据库中暂时仍保留旧 passwordHash。

## 5. scrypt 哈希保留与回滚策略

建议分两个阶段处理旧哈希：

- **受控回滚窗口：** 可暂时保留旧 scrypt hash，但认证路由必须严格按 authScheme 拒绝其登录用途。保留期限应有限、可配置并有审计记录；旧哈希仍是离线攻击材料，不能无限期保留。
- **窗口结束：** 清除 `User.passwordHash`，并将该账号标记为 OPAQUE-only。清除操作须在用户已成功完成 OPAQUE 登录、恢复材料/支持流程可用且无未解决迁移事件后执行。

回滚不能通过静默 fallback 实现：

- 若旧 scrypt hash 仍在受控窗口内，回滚必须是显式、授权、审计的事务：重新确认用户身份，锁定 User，切回 LEGACY_SCRYPT，递增 credentialVersion，撤销所有 Sessions 和挑战，并记录原因。
- 若旧 hash 已清除，不能恢复旧哈希；用户必须通过正式账号恢复流程设置新的传统凭据，或重新建立 OPAQUE 凭据。恢复流程不得绕过身份验证。
- 回滚后 OPAQUE record 可暂时保留为未激活材料，但传统登录仍只认 LEGACY_SCRYPT；再次切换必须重新执行完整流程，不能复用过期挑战。

## 6. 密码变更、重置与恢复

> OPAQUE 账号凭据恢复的独立安全设计见 [OPAQUE 账号恢复设计](./opaque-account-recovery-plan.md)。该文档目前仍为提案，尚未实现 API、数据库 migration 或 UI。



- L0/L1：现有密码修改/重置流程可继续更新 scrypt hash；必须递增 credentialVersion、撤销全部 Sessions、清除重置 token，并使所有待处理 OPAQUE enrollment challenge 失效。L1 的 OPAQUE record 因绑定旧密码而不应继续被视为可用凭据；需要删除并重新登记，或设计经验证的同步更新流程。
- O1：不得通过现有 scrypt 密码接口只更新 passwordHash。密码变更必须通过 OPAQUE credential update 流程，在同一事务内替换 record、递增 credentialVersion、撤销 Sessions/挑战并审计。
- O1 遗失 OPAQUE 客户端状态/密码：走独立的恢复流程。恢复成功后必须轮换/替换 OPAQUE record、递增 credentialVersion、撤销全部 Sessions 和旧挑战。不能因为找回邮箱或管理员身份就直接把 authScheme 改回 LEGACY_SCRYPT。
- 邮箱重置链接本身不能成为切换认证方案的充分证明；应要求额外恢复因子或明确的高保证恢复策略。

## 7. 并发、事务与 Session 规则

- 对凭据变更统一使用锁顺序：User 行 -> UserCredential -> 对应 challenge/token -> AuthSession。所有相关流程必须遵守同一顺序，避免死锁。
- 所有状态切换使用条件更新/CAS（旧 authScheme、旧 credentialVersion、预期 record 状态），并检查更新行数恰为 1。
- challenge 必须短时、一次性、绑定 userId 和 credentialVersion；先消费还是后验证需明确失败语义，失败时不得复用。
- 凭据变更、版本递增、challenge 失效、Session 撤销和审计写入应在一个事务中完成。
- 新 Session 只能在认证状态最终确认后签发；cookie 只能在数据库 Session 成功持久化后写入。
- 建议在 Session 读取路径校验 credentialVersion，作为事务撤销之外的第二道保护；需考虑历史 Session 和无 UserCredential 行的兼容迁移。

## 8. 管理员与审计

管理员与普通用户使用相同的凭据迁移安全门槛。管理员角色不能作为跳过当前凭据验证的理由，也不能由管理员查看、导出或代替用户生成 OPAQUE 私密材料。

至少审计以下事件：OPAQUE 登记成功/失败、切换请求/成功/失败、回滚、密码变更/重置、恢复开始/完成/失败、凭据替换、旧哈希清除。日志只记录 userId、事件类型、结果、时间、策略版本和必要的非敏感原因码；禁止记录密码、哈希、registration record、协议消息、sessionKey、密钥材料或恢复秘密。

## 9. 上线门槛与验收清单

- [ ] 正式 npm 发布的 `@serenity-kit/opaque@1.1.1` 已核验 dist-tag、版本元数据、tarball integrity/provenance、包内 WASM 与上游修复 commit `d0db6d485fdd4f391ad10eccc8fb090c36c4c571` 的对应关系。
- [ ] 在隔离分支升级后，7 个 API 入口的畸形输入压力与同一 WASM runtime 合法恢复握手全部通过。
- [ ] 协议、普通测试、真实 HTTP、真实浏览器 E2E、typecheck、production build 全部通过。
- [ ] 传统登录对 OPAQUE 账号拒绝 scrypt；OPAQUE 登录对 LEGACY_SCRYPT 账号拒绝；不存在静默 fallback。
- [ ] L0 -> L1 登记不改变登录方式；L1 -> O1 切换原子且并发安全。
- [ ] 密码修改/重置、Session 版本校验、challenge 失效、并发登录和回滚均有集成测试。
- [ ] 恢复策略经安全评审；管理员与普通用户策略一致。
- [ ] 完成备份/恢复演练和监控告警；生产开关默认关闭，按小范围灰度逐步开放。

## 10. 当前决策

在以上门槛完成前：

- 所有现有账号继续使用 LEGACY_SCRYPT。
- 已登记 OPAQUE record 的账号仍使用 LEGACY_SCRYPT。
- 不执行批量迁移，不自动清除 scrypt hash，不修改 authScheme。
- 不运行 OPAQUE 1.1.0 压力测试；等待正式 1.1.1 并按用户确认的流程重新核验。
- 生产环境保持 `OPAQUE_PROTOTYPE_ENABLED=false`。
- PR #71 和 PR #72 均保持 Open + Draft + 未合并。


## 11. 实施进度记录

### 已完成（仅代码层面的第一道隔离）

- 传统密码登录现在读取 `UserCredential.authScheme`；存在凭据记录时，仅 `LEGACY_SCRYPT` 可通过 scrypt 登录。
- 历史上尚无 `UserCredential` 行的账号继续按 LEGACY_SCRYPT 兼容，避免部署后锁定旧账号。
- OPAQUE 账号即使在受控回滚窗口仍保留旧 `passwordHash`，传统密码登录也会走统一的 401 失败路径，不签发应用 Session。
- HTTP 集成测试增加了上述 OPAQUE 拒绝旧哈希、无凭据行 legacy 账号仍可登录，以及 L1（LEGACY_SCRYPT + 已登记 OPAQUE record）继续使用 scrypt 登录的覆盖。

该改动尚未由本地隔离 PostgreSQL 测试或 CI 验证；不能据此宣称测试通过。后续仍需完成 OPAQUE 认证状态完整性检查、Session credentialVersion 读取校验，以及密码修改/重置的认证方案分流。生产开关仍须关闭。


### 第二阶段：Session credentialVersion 强制校验（代码已提交，待验证）

- `getCurrentUser()` 读取 Session 时同时读取用户当前 `credentialVersion`；无 `UserCredential` 的历史账号按版本 `0` 处理。Session 版本不一致时拒绝认证并将该 Session 标记为 revoked。
- 传统登录在验证密码时读取凭据版本，并在创建 Session 时传入该版本。Session 持久化会先锁定 User 行，再读取当前凭据版本；若密码验证期间凭据已变化，则不签发 Session。
- 新建的传统 Session 显式保存当前版本，不再依赖数据库默认值。
- 密码修改和重置现在使用 `UserCredential.upsert` 递增版本；对历史上没有凭据行的账号也会创建版本 `1`，避免版本一直停留在 `0`。
- 新增隔离 PostgreSQL 集成测试，覆盖历史账号版本兼容、凭据版本变化后旧版本登录被拒绝，以及 Session 创建与凭据更新竞争时的行锁串行化。

此阶段只完成代码与测试用例提交，尚未由用户在隔离 PostgreSQL 环境执行验证，也没有 CI 结果；不得宣称测试通过。密码修改/重置按 `authScheme` 分流仍是下一项工作，生产 OPAQUE 开关保持关闭。

## 认证方案分流：传统密码修改与重置（新增实现，待本地验收）

- `PATCH /api/account/password` 在密码验证前检查 `UserCredential.authScheme`；OPAQUE 主凭据账号返回 409，不使用保留的 scrypt hash 修改密码。
- 密码修改事务先锁定 User 行，再重新读取认证方案，防止预检后并发切换到 OPAQUE；仅在仍为历史兼容状态或 `LEGACY_SCRYPT` 时执行原有密码哈希 CAS、credentialVersion 递增和 Session 撤销。
- `POST /api/auth/forgot-password` 对 OPAQUE 主凭据账号保持与其他账号相同的公开响应，但不签发传统密码重置 token，也不发送无法完成的 scrypt 重置邮件。
- `POST /api/auth/reset-password` 在锁定 User 行后重新读取认证方案；若为 OPAQUE，则原子消费可能在切换前签发的旧 reset token，但不修改保留的 scrypt hash、不递增凭据版本，也不撤销 OPAQUE Sessions。该请求返回通用不可用提示。
- 历史账号（无 UserCredential 行）与 L1（`LEGACY_SCRYPT` 且已有 OPAQUE enrollment record）仍可使用传统密码修改/重置；L1 不会因密码变更而丢失 OPAQUE record 或自动切换认证方案。
- 新增 HTTP 集成覆盖：OPAQUE 账号修改拒绝、旧 reset token 消费但不改 hash、forgot-password 不签发 token；同时覆盖 L1 密码修改和历史账号 reset 的兼容性。
- [x] 上述实现与新增 HTTP 集成用例已由用户在隔离 PostgreSQL 测试库完成 typecheck、普通测试、显式 HTTP 测试及 production build；详细结果见下方“本地验收记录”。
- [ ] OPAQUE 专用密码修改/恢复流程尚未设计或实现；OPAQUE 账号在该流程上线前需使用经评审的人工恢复支持流程，不得回退到 scrypt。

OPAQUE 1.1.0 压力测试继续暂停，生产环境继续保持 `OPAQUE_PROTOTYPE_ENABLED=false`。


### 本地验收记录（PR #72 HEAD `5a999dca21a64764920463e13c93e96b0b8bf503`）

用户于该提交执行以下命令，且测试期间将 `DATABASE_URL` 指向隔离测试数据库 `AUTH_PERSISTENCE_TEST_DATABASE_URL`，结束后执行 `unset DATABASE_URL`：

- `pn typecheck`：通过。
- `pn test`：78 项，77 通过、0 失败、1 跳过；跳过项为需显式启用的 OPAQUE HTTP route 集成测试。
- `OPAQUE_HTTP_TEST_ENABLED=true pn test`：78 项全部通过，0 失败、0 跳过；OPAQUE login HTTP route 集成测试实际运行并通过。
- `pn build`：成功；Next.js 16.4.6 production build 完成，TypeScript 检查通过，19/19 静态页面生成完成。

构建仅显示 Next.js 在仓库父目录发现 `package-lock.json` 的提示；本次构建成功。以上是该提交的用户本地隔离测试结果，不代表 GitHub CI 已通过，也不代表 OPAQUE 1.1.0 压力测试通过或具备生产启用条件。

OPAQUE 1.1.0 压力测试仍按用户决定暂停，等待正式 1.1.1 发布及完整供应链核验。生产环境继续保持 `OPAQUE_PROTOTYPE_ENABLED=false`。
