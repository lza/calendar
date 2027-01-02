# OPAQUE 账号恢复设计（提案）

> 状态：安全设计与实现跟踪文档。阶段 A/B/C 的恢复持久化、邮箱确认、恢复码验证、凭据替换服务和恢复码签发/轮换原型已实现；真实浏览器恢复 E2E 与 OPAQUE record 独立协议语义验证仍未完成。本文不批准生产启用，也不改变现有生产账号认证行为。
>
> 当前生产环境必须保持 `OPAQUE_PROTOTYPE_ENABLED=false`。OPAQUE 1.1.0 畸形输入压力测试按用户决定继续暂停，等待正式 1.1.1 发布并完成供应链核验。本文不构成恢复测试通过或生产启用批准。

## 1. 范围与术语

本文只讨论用户遗失 OPAQUE 密码/客户端状态后，如何重新建立账号主凭据。

它与现有的设备恢复（`RecoveryChallenge`、设备公钥签名、SecureChannel 恢复）是两种不同流程：

- **设备恢复**：用户仍拥有可用的账号认证 Session 或其他已授权设备，恢复某台设备的安全通道。
- **账号凭据恢复**：用户无法再使用当前 OPAQUE 凭据，需要通过独立恢复因子证明身份，并替换 OPAQUE record。

不得复用现有 `RecoveryChallenge` 来承载账号凭据恢复，也不得把设备通道恢复成功视为已经证明用户可以更改 OPAQUE 主凭据。

## 2. 不可妥协的安全原则

1. **邮箱链接不是充分证明。** 邮箱链接只用于确认恢复请求的投递通道、通知用户或定位恢复事务；单独持有邮箱/重置链接不能替换 OPAQUE record、切换认证方案或签发正式 Session。
2. **不允许降级。** OPAQUE 账号始终保持 `authScheme=OPAQUE`。恢复期间不允许 scrypt 登录，不允许用保留的 `passwordHash` 作为 fallback；正式迁移完成后应按既定保留策略清除旧哈希。
3. **独立恢复因子。** 正常自助恢复必须要求用户预先配置并仍可持有的独立因子，例如一次性恢复码，或未来正式实现的 TOTP/其他经评审因素。不能把同一邮箱的两个链接算作两个因素。
4. **先准备、后原子切换。** 新 OPAQUE record 必须先在客户端成功生成并提交；只有所有证明和新 record 都验证通过后，才在一个数据库事务中消费恢复授权、替换 record、递增版本并撤销旧状态。
5. **不因恢复请求锁死账号。** 发起、邮件发送、客户端生成或提交失败不得删除/覆盖当前凭据；旧凭据在成功提交前保持原状。
6. **管理员不能代用户生成秘密。** 管理员不能查看/导出 OPAQUE record、恢复码或密码，也不能仅凭管理员角色直接将账号改为 LEGACY_SCRYPT。
7. **Fail closed。** 恢复因子校验、密钥 Provider、数据库事务、版本检查或审计写入任一失败，都不得签发 Session 或留下半完成状态。

## 3. 恢复等级与准入策略

### R0：仍能使用当前 OPAQUE 凭据

这不是账号找回，而是已认证用户主动更改密码/轮换凭据：

- 要求当前 OPAQUE 凭据重新认证（fresh OPAQUE proof），不能仅凭长期 Session。
- 在已认证 Session 上发起短时、一次性更新 challenge。
- 客户端使用新密码在本地生成新 OPAQUE registration record。
- 事务内校验原 credentialVersion、消费 challenge、替换 record、递增 credentialVersion、撤销其他 Sessions/Channels 并写审计。
- 仅在事务提交后签发新的应用 Session。

不得将传统 `PATCH /api/account/password` 接口扩展成只更新 scrypt hash 的方式。

### R1：遗失 OPAQUE 凭据，但仍持有预先配置的恢复因子

建议的首期自助恢复策略：

- 恢复码：每个账号生成 10 个独立随机恢复码，每个至少 128 bit 熵；使用 CSPRNG 生成 16 字节随机值，再以不易混淆的 Crockford Base32 编码（26 个字符，建议按 5-5-5-5-6 分组）。明文只展示一次，服务端仅保存摘要。每个恢复码只能成功消费一次。
- 恢复码轮换：必须通过 fresh OPAQUE proof 或已完成的高保证账号恢复授权；在事务中撤销该账号当前 credentialVersion 的全部未消费恢复码并插入新的一组 10 个码。旧码不可恢复。若生成响应丢失，用户必须重新认证并轮换，不提供取回明文旧码的接口。
- 邮箱：已验证邮箱只用于发出短时恢复链接、恢复通知和异常告警；它不替代恢复码。
- 未来如上线 TOTP，可将“邮箱恢复链接 + 当前 TOTP”作为另一条策略路径；若用户已启用 TOTP，不得因忘记 OPAQUE 密码而静默跳过 TOTP。恢复码可以作为明确的 TOTP 丢失恢复路径，但必须消费一次并触发重新绑定要求。
- 每个账号的恢复码应支持整体轮换；重新生成时必须要求 fresh OPAQUE proof 或已完成的高保证恢复，旧恢复码全部失效。

恢复码是高价值 bearer secret：应采用足够熵（建议至少 128 bit），分组显示便于人工输入；数据库保存带用途域分离前缀的 SHA-256 摘要（例如对固定版本前缀与规范化恢复码拼接后求摘要）。由于恢复码具有至少 128 bit 的随机熵，数据库泄露后无法通过现实可行的离线穷举恢复明文；此设计避免引入额外 HMAC 主密钥及其轮换依赖。不得使用用户密码或低熵 PIN 作为恢复码。日志、分析事件、邮件和客户端持久化中均不得出现恢复码明文。

### R2：遗失 OPAQUE 凭据，也没有可用恢复因子

不提供“仅凭邮箱链接”的自动恢复。

进入人工协助流程前，必须制定并评审独立身份核验标准。建议要求：
- 有明确、可审计的工单与风险等级；
- 身份核验材料由授权支持流程处理，不写入普通应用日志或 AuthAuditEvent；
- 至少双人审批（发起人与批准人分离），管理员不能单人绕过；
- 采用冷静期/延迟通知策略，向原验证邮箱和已有安全通知渠道告知恢复申请；
- 高风险或证据不足时拒绝恢复，不提供后台直接改写 `authScheme`、`opaqueRecord` 或 passwordHash 的手工 SQL 途径。

具体身份核验材料、冷静期长度、审批角色和例外处理需在产品/法务/安全评审中单独确认；本提案不虚构或预设已经存在的人工核验能力。

## 4. 推荐的 R1 自助恢复流程

1. **发起**：用户提交邮箱。接口对存在/不存在账号返回相同状态码、响应结构和近似时序；对 OPAQUE 账号创建短期恢复事务并发送邮件。不得泄露账号是否存在或当前认证方案。
2. **邮箱确认**：用户打开邮件链接。链接包含高熵随机 token；服务端只存 token 摘要。token 绑定 userId、credentialVersion、恢复事务 ID、用途和过期时间。链接确认只把事务推进到“邮箱已确认”，不签发 Session、不替换凭据。
3. **恢复因子验证**：用户在受信任页面输入一个尚未使用的恢复码；若未来支持 TOTP，则按该账号启用的策略校验 TOTP 或符合政策的恢复码。错误响应不得暴露账号状态或剩余恢复码内容。
4. **客户端创建新凭据**：只有恢复因子验证成功后，服务端签发绑定该恢复事务的短时 finish challenge。浏览器本地使用用户新密码完成 OPAQUE Registration，提交新的 registration record。明文密码和 OPAQUE session key 不发送到服务器。
5. **完成事务**：服务端重新锁定 User 行并验证：
   - 账号仍为 `OPAQUE`；
   - 当前 credentialVersion 与事务记录版本完全一致；
   - 邮箱 token、恢复码和 finish challenge 均属于同一 user/transaction，未消费、未撤销且未过期；
   - 新 record 格式、大小、套件及 key id 合法；
   - 恢复事务状态允许完成。
6. **原子切换**：同一个 PostgreSQL 事务内消费邮箱授权、消费恢复码、消费 finish challenge，条件更新 OPAQUE record 和 credentialVersion，撤销全部现有 Sessions，撤销/失效所有 SecureChannels、OPAQUE login states、registration challenges、其他恢复事务和待处理设备恢复挑战，按政策撤销旧设备信任，并写入不含秘密的审计事件。
7. **完成通知**：事务提交后向验证邮箱发送凭据已更换通知。若通知发送失败，不回滚已提交的凭据变更；记录可重试的通知任务并告警。恢复完成响应不自动签发应用 Session，用户必须使用新 OPAQUE 凭据重新登录。
8. **客户端收尾**：清除本地旧 OPAQUE 状态、旧 Session cookie 和 SecureChannel 缓存；跳转登录页。客户端清理仅是体验措施，不能替代服务端撤销。

## 5. 持久化模型建议

不要把账号恢复记录混入现有 `RecoveryChallenge` 或 `PasswordResetToken`：

- `OpaqueAccountRecovery`：userId、transactionId、credentialVersion、状态、发起时间、过期时间、邮箱确认时间、完成时间、失败/撤销原因码、必要的策略版本。
- `OpaqueAccountRecoveryToken`（或等价独立 token 字段）：tokenHash、恢复事务 ID、用途、expiresAt、consumedAt；数据库只存摘要。
- `OpaqueRecoveryCode`：userId、codeHash、createdAt、consumedAt、revokedAt、credentialVersion、可选 consumedByRecoveryId；每个 codeHash 唯一，按 userId/credentialVersion/消费状态建索引。恢复码摘要采用版本化用途域分离 SHA-256。
- 可选 `OpaqueRecoveryNotification` outbox：通知类型、恢复事务 ID、投递状态、重试次数和下次重试时间；不得存 token 或恢复码明文。

状态至少区分 `PENDING_EMAIL`、`EMAIL_VERIFIED`、`FACTOR_VERIFIED`、`CREDENTIAL_PREPARED`、`COMPLETED`、`EXPIRED`、`REVOKED`、`FAILED`。状态只能单向推进；失败或过期事务不能复活。完成操作使用条件更新/CAS，确保并发 finish 只有一个成功。

当前实现已将上述模型落入 Drizzle schema 与前向 Migration。摘要格式与版本字段通过 CHECK 约束、唯一索引等数据库内单表约束保护；`OpaqueRecoveryCode.consumedByRecoveryId` 与 `OpaqueAccountRecovery.userId` 的跨表同用户不变量由恢复码消费服务在同一事务内锁定并校验 User、credential、recovery 与 code 后建立。项目统一禁止物理外键和用户触发器，因此不得把早期 Prisma 设计稿中的“同用户触发器”描述当作当前实现或验收条件。

## 6. 并发、锁顺序与失效规则

所有涉及凭据的写事务采用统一锁顺序：

1. User 行；
2. UserCredential 行；
3. OpaqueAccountRecovery 行；
4. 邮箱 token / recovery code / finish challenge；
5. AuthSession、SecureChannel、AuthDevice 及其他待处理挑战。

并发规则：

- 同一账号最多允许一个可完成的 R1 恢复事务；新事务可撤销旧 pending 事务，但不能影响当前凭据。
- 两个 finish 并发时，只有一个事务能消费 token/code/challenge 并完成 credentialVersion CAS。
- 恢复开始后发生密码/凭据变更时，credentialVersion 不匹配，旧恢复事务全部失效。
- 恢复因子消费与新凭据替换必须同事务提交；事务回滚时恢复码不能被单独消耗。
- 数据库不可用、锁超时、KeyProvider 异常或审计写入失败时，不返回成功、不签发 Session。
- 过期清理任务可重入；安全性不能依赖定时清理，所有 API 必须实时检查 expiresAt 和状态。

## 7. 限流、隐私与滥用控制

- 发起接口按 IP、账号标识摘要、设备/风险信号限流；对未知邮箱也执行等价成本路径。
- 邮件发送使用既有全局预算和 SMTP breaker；恢复邮件不能绕过现有发送预算。
- 邮箱 token、恢复码、OPAQUE record、协议消息、密码、Session token、密钥材料不得写日志。
- 审计只记录 userId、eventType、result、时间、策略版本和非敏感原因码。
- 账号枚举防护必须覆盖状态码、响应体、邮件提示和可观察的处理时序。
- 恢复成功、失败、撤销和新恢复码生成均发送安全通知；通知不能包含秘密。
- 支持人员查询只展示恢复事务状态与非敏感事件，不展示恢复因子、token 摘要或凭据材料。

## 8. 设备、Session 与管理员策略

- 恢复成功后撤销全部 AuthSession，并使所有关联 SecureChannel 失效；旧 cookie 即使仍存在也不能通过服务端校验。
- 默认将所有现存设备标记为需要重新验证/重新绑定；是否保留某个用于证明身份的设备，必须作为明确策略，并且只能保留经过独立签名验证的设备。不能仅因设备记录仍在数据库中就继续信任它。
- 撤销所有待处理 OPAQUE 登录、注册和账号恢复挑战；旧的 email token 与恢复码全部失效。
- 管理员账号执行相同或更严格的恢复因子要求，不允许管理员通过角色权限跳过步骤。
- 恢复成功后不自动改变角色、邮箱、用户资料或权限；这些操作需单独认证和审计。

## 9. 验收矩阵（实现前必须转成自动化测试）

- 邮箱链接单独使用：不能验证恢复因子、不能替换 record、不能签发 Session。
- 错误/过期/已消费恢复码：统一拒绝，当前 OPAQUE record、credentialVersion 和 Sessions 不变。
- 正确恢复码 + 邮箱确认：可生成新 record 并完成一次恢复。
- 同一恢复码并发提交：最多一个成功。
- 两个恢复事务并发 finish：最多一个成功；另一个不能覆盖新 record。
- 恢复中途密码/凭据版本变化：旧事务失效。
- 新 record 无效、套件/key id 不支持或 payload 超限：拒绝且不消费可重试的合法授权（具体消费语义需在实现时明确，建议所有校验先完成再同事务消费）。
- DB/KeyProvider/审计故障：不签发 Session、不产生半完成状态。
- 恢复成功：旧 Sessions、Channels、登录/注册挑战和恢复挑战全部失效；旧密码/旧恢复码不可用。
- 邮件投递失败：凭据事务结果保持一致，通知进入可重试 outbox。
- 未知邮箱与已知邮箱的公开响应不可区分；限流和邮件预算生效。
- 管理员账号不具备绕过恢复因子的路径。
- 恢复成功后必须使用新 OPAQUE 凭据重新登录；传统 scrypt 登录仍拒绝。

## 10. 分阶段实现建议

**阶段 A — schema 与策略（持久化骨架已提交并完成隔离数据库验收）**
- 已新增独立 `OpaqueAccountRecovery`、`OpaqueAccountRecoveryToken`、`OpaqueRecoveryCode` 模型及 migration；不复用设备恢复挑战或传统密码重置 token。
- 已增加每账号一个活动恢复事务的部分唯一索引；活动状态覆盖邮件确认、恢复因子确认和凭据准备阶段。
- 恢复码策略收敛为每组 10 个、每个 128 bit CSPRNG 随机值、Crockford Base32 展示一次；仅保存带用途域分离前缀的 SHA-256 摘要。轮换需 fresh OPAQUE proof 或高保证恢复授权，并原子撤销旧码。
- 邮箱 token 使用独立 256 bit CSPRNG 随机值，数据库仅存 SHA-256 摘要；其用途仅限邮箱确认。
- 首期不实现 TOTP；当前 schema 不代表已有 TOTP 能力。
- 本阶段不开放任何 API，也不改变认证行为。用户已在隔离 PostgreSQL `calendar_auth_test` 上完成 `prisma validate`、`generate`、`migrate deploy`、`migrate status`、`typecheck` 与普通测试；恢复及完整性加固 migration 均已应用，21 个 migration 均已应用。后续在提交 `6f1516313ed865836b970c2447ad7b18a3e4d41a` 上，`pn typecheck` 通过，`pn test` 共 83 项，82 通过、0 失败、1 项按设计跳过。
- 完整性加固 Migration（摘要格式检查、版本范围 CHECK 与索引）已在隔离数据库成功应用；当前项目无物理外键和用户触发器，跨表同用户不变量由应用服务事务验证。阶段 A 的数据库验收完成。

**阶段 B — 邮箱确认与恢复因子**

- 已先实现独立的恢复码密码学基础模块：16 字节 CSPRNG 熵、26 字符 Crockford Base32、每组生成 10 个唯一代码、版本化用途域分离 SHA-256 摘要，以及仅用于展示的分组格式化。
- 该模块当前不连接数据库、不写日志、不提供 API；调用方必须只持久化摘要，并且只在创建/轮换时向用户展示明文一次。该模块已通过上述 TypeScript 类型检查与单元测试验收。
- 已添加单元测试覆盖编码长度/字符集、批量唯一性、格式化归一化、摘要稳定性及非法输入拒绝。用户已在提交 `6f1516313ed865836b970c2447ad7b18a3e4d41a` 上完成本地验收：`pn typecheck` 通过；`pn test` 共 83 项，82 通过、0 失败、1 项按设计跳过（需显式启用的 OPAQUE HTTP route 集成测试）。新增的 5 项恢复码测试全部通过。测试使用隔离测试数据库配置，结束后已执行 `unset DATABASE_URL`。
- 实现 start/verify API、邮件模板和 outbox。
- 已实现恢复码生成、一次性展示数据返回、仅摘要持久化、初次签发与轮换；User/UserCredential 行锁、credentialVersion 与 OPAQUE 状态校验、同事务 fresh-proof 授权消费、旧码撤销、新码插入和非敏感审计写入在一个事务中完成。
- 已添加持久化服务集成测试，覆盖仅保存摘要、初次签发不可重复、轮换撤销旧码、版本过期拒绝、授权失败及同一一次性授权的并发竞争；用户已在提交 `65b9849072c557e7d09690e4c18c6eb954a80013` 上完成本地验收：`pn typecheck` 通过；`pn test` 共 88 项，87 通过、0 失败、1 项按设计跳过（需显式启用的 OPAQUE HTTP route 集成测试）。新增的 5 项持久化集成测试全部通过。测试使用隔离 PostgreSQL 测试数据库，结束后已执行 `unset DATABASE_URL`。服务尚未接入 HTTP API，也没有实现账号恢复完成流程。
- 已新增独立恢复码消费服务：仅允许 EMAIL_VERIFIED 且未过期的恢复事务，校验当前 OPAQUE credentialVersion 和用户归属；在固定行锁顺序下将恢复码原子标记为已消费，并将事务推进到 FACTOR_VERIFIED。拒绝重放、跨用户、格式错误、过期事务及过期凭据版本。
- 已新增 5 项消费服务数据库集成测试，覆盖成功消费/状态推进、重放拒绝、跨用户与格式错误拒绝、过期/未验证邮箱事务拒绝及并发单赢家；这些新增测试尚待用户本地执行。

**阶段 C — OPAQUE record 替换**
- 实现客户端新凭据生成、finish API、原子替换和全量撤销。
- 补充并发、故障注入、账号枚举、重放、过期和浏览器 E2E。
- 只有完成依赖版本核验和安全评审后才允许进入预生产。

**阶段 D — 人工恢复与运营**
- 定义双人审批、身份核验、冷静期、通知和审计查询流程。
- 在操作规程、权限模型和告警上线前，不开放无恢复因子账号的人工恢复。

## 11. 当前决策与明确未实现事项

- 本文定义设计及阶段 A 实施边界。当前分支已新增 Prisma 持久化模型、migration 与跨表完整性约束，且用户已在隔离 PostgreSQL 验证 21 个 migration。已新增恢复码生成工具及独立持久化服务，但尚未新增恢复 endpoint、UI 或账号恢复完成流程。
- 现有 `PasswordResetToken` 仅服务传统密码流程，不得直接复用为 OPAQUE recovery token。
- 现有设备 `RecoveryChallenge` 仅服务设备恢复，不得复用为账号凭据恢复。
- OPAQUE 账号不能通过传统 scrypt 密码修改/重置流程更换凭据。
- 邮箱链接单独不能恢复 OPAQUE 账号；无恢复因子用户暂时只能进入尚待评审的人工协助流程。
- 不进行真实账号迁移，不清除现有账号 hash，不修改 `authScheme`。
- OPAQUE 1.1.0 压力测试继续暂停；正式 1.1.1 未核验前生产开关保持关闭。
- PR #71 与 PR #72 保持 Open + Draft + 未合并。


## 阶段 B 实现进度：邮箱恢复请求（2026-12-18，待本地验收）

已在 PR #72 新增第一段邮箱确认链路：

- `POST /api/auth/opaque/recovery/start`：严格 Zod 输入、16 KiB 有界 JSON、IP 与邮箱限流；只为当前 `authScheme=OPAQUE` 且同时具有 OPAQUE record/key id 的账号启动事务。未知邮箱、传统账号和有效 OPAQUE 账号返回相同公开响应。
- 恢复请求在事务内按 `User -> UserCredential -> OpaqueAccountRecovery -> token` 顺序锁定；新请求撤销该账号之前尚未完成的恢复事务，但不改变当前凭据、不撤销 Session。事务绑定当前 credentialVersion，生成 256-bit CSPRNG 邮箱令牌；数据库只保存带用途域分离前缀的 SHA-256 摘要。
- 邮件通过现有 SMTP 配置发送，并复用全局密码重置邮件预算与 SMTP breaker。邮件投递在 Next.js `after()` 中执行，公开响应不等待 SMTP；链接令牌放在 URL fragment，不进入初始 HTTP 请求、服务器访问日志或 Referer。
- `POST /api/auth/opaque/recovery/confirm-email`：重新锁定 User、UserCredential、恢复事务和令牌；检查 OPAQUE 状态、credentialVersion、状态和数据库时钟有效期；原子消费令牌并将事务从 `PENDING_EMAIL` 推进到 `EMAIL_VERIFIED`，写入不含秘密的审计事件。重复提交、过期、撤销和凭据版本变化均拒绝。
- 新增 `/opaque-recovery/confirm` 页面。页面不会在加载时自动消费令牌，用户必须显式点击“确认邮箱并继续”，以降低邮件安全扫描器自动打开链接造成令牌提前消费的风险。
- 两个 API 均受 `OPAQUE_PROTOTYPE_ENABLED=true` 显式开关保护；生产默认关闭。邮箱确认不签发 Session、不替换 OPAQUE record、不改变 credentialVersion、不撤销现有 Session。
- 新增 5 项隔离 PostgreSQL 集成测试，覆盖 token 摘要持久化、邮箱确认单次消费、旧事务撤销、过期/旧 credentialVersion 拒绝和并发确认单赢家；**尚待用户在隔离测试数据库运行**。

### 当前边界与后续事项

- 现有 User 模型没有独立的 `emailVerifiedAt` 字段，注册流程也没有全局邮箱验证。因此本阶段的邮箱令牌只证明用户在本次恢复请求期间能够访问账号当前登记邮箱；它不会把账号邮箱标记为全局已验证。恢复仍必须继续通过独立的一次性恢复码。
- 邮件发送目前复用 SMTP 全局预算和 breaker，并在 `after()` 中发送；尚未建立持久化通知 outbox。进程在事务提交后、邮件发送前终止时，用户可重新发起请求，但系统不会自动重试该封邮件。后续应评估具备加密载荷/可重试语义的通知 outbox。
- 恢复码验证 HTTP API、浏览器输入界面，以及 FACTOR_VERIFIED 后的新 OPAQUE registration/finish challenge、凭据原子替换和旧 Session/Channel 全量撤销仍未实现。
- 本轮代码尚未由用户执行 `pn typecheck`、定点集成测试、普通测试、显式 OPAQUE HTTP 测试及 `pn build`；不得标记验收通过。
- OPAQUE 1.1.0 WASM 畸形输入压力测试继续按用户决定暂停；生产环境继续保持 `OPAQUE_PROTOTYPE_ENABLED=false`。


## 阶段 B 实现进度：恢复码验证入口（2026-12-18，待本地验收）

已在 PR #72 新增第二段恢复因子验证链路：

- `POST /api/auth/opaque/recovery/verify-code`：受 `OPAQUE_PROTOTYPE_ENABLED=true` 保护；使用有界 JSON、严格请求结构、IP 限流及恢复事务级限流。恢复码错误、事务不存在、过期、状态不符或凭据版本过期均使用统一失败响应。
- 客户端只提交 `recoveryId` 与恢复码；不接受客户端提供的 `userId` 或 `credentialVersion`。服务端先从恢复事务读取 owner/version，再调用现有消费服务；消费服务在固定行锁顺序中重新验证 OPAQUE 凭据、版本、事务状态和有效期，避免信任客户端身份字段。
- 成功后恢复事务原子推进到 `FACTOR_VERIFIED`，恢复码只消费一次并写入非敏感审计事件；不签发 Session、不替换 OPAQUE record、不递增 credentialVersion，也不撤销现有会话。
- 邮箱确认页面现在可输入恢复码；错误时保留当前恢复事务并允许重试。恢复码成功后明确提示：新凭据创建与原子替换尚未完成，现有凭据和会话保持不变。
- 新增数据库集成测试覆盖服务端解析恢复事务 owner/version、成功推进状态、未知事务与非法 ID 拒绝。
- 本次没有新增 migration。

### 本阶段仍未完成

- 当前仅完成邮箱确认和恢复码验证；没有创建新 OPAQUE registration challenge，也没有新凭据提交/finish API。
- 尚未实现凭据原子替换、credentialVersion 递增、全量 Session/Channel/挑战撤销及恢复完成通知。
- 尚未实现 durable email outbox；阶段 B 邮件仍使用 Next.js `after()`，不是持久化队列。
- 上述新增代码尚未用户本地验收；不得标记通过。生产环境继续保持 `OPAQUE_PROTOTYPE_ENABLED=false`。


## 阶段 B 验收记录与阶段 C 设计边界（2026-12-18）

用户已在提交 `11fc6d4ba6efca00a9907fdd35c7981f7b6bcf4b` 上完成本地验收，使用隔离 PostgreSQL 测试库：

- 恢复码消费定点集成测试：6/6 通过。
- `pn typecheck`：通过。
- 普通 `pn test`：98 pass、0 fail、1 skip（显式启用的 OPAQUE HTTP 路由集成测试）。
- `OPAQUE_HTTP_TEST_ENABLED=true pn test`：99/99 pass、0 fail、0 skip。
- `pn build`：成功，23/23 页面生成。
- 测试结束后执行 `unset DATABASE_URL`。
- Next.js 仅提示忽略仓库外层的 `/Users/leon/workspace/package-lock.json`；不影响本次构建。
- 以上不代表 OPAQUE 1.1.0 malformed-input 压力测试通过，也不代表恢复凭据替换已实现。

### 阶段 C 的实现约束

- 恢复流程不能调用现有需要登录 Session 的 `/api/auth/opaque/registration/start` 与 `finish`；必须建立独立的 recovery registration start/finish API。
- 不能复用当前 `OpaqueRegistrationChallenge`：它面向已登录用户的普通注册/迁移，只有 userId 与 credentialVersion，没有绑定恢复事务及 `FACTOR_VERIFIED` 状态。阶段 C 应新增专用恢复注册挑战模型，保存标量 userId/recoveryId，并由 start/finish 服务在事务内验证两者指向同一用户的恢复记录；不得新增物理外键或触发器。
- 新挑战只能在服务端确认恢复事务为 `FACTOR_VERIFIED`、尚未过期、credentialVersion 与当前 OPAQUE 凭据一致后签发；finish 必须重新验证同一组条件及 challenge 单次有效性。
- finish 事务统一按 `User -> UserCredential -> OpaqueAccountRecovery -> recovery registration challenge -> recovery token/code -> sessions/channels/challenges` 的锁顺序；在同一事务内替换 OPAQUE record、更新 key id、递增 credentialVersion、标记 recovery COMPLETED、撤销旧 Sessions/SecureChannels/未完成登录与注册状态、撤销其他恢复事务与恢复码，并写入审计事件。
- 不创建或设置应用 Session cookie；成功后客户端清理本地状态并跳转登录页，必须用新 OPAQUE 凭据重新登录。
- 对新 record 的协议格式、长度、字符集、静态公钥 pin 与 key id 必须在消费 challenge/code 之前完成可完成的输入验证；任何失败不得留下半完成状态。数据库更新、审计写入或撤销失败必须整体回滚。
- 需要覆盖单次 finish、并发 finish 单赢家、过期/旧版本/跨用户挑战拒绝、事务回滚、旧 Session 与 Channel 失效、旧恢复码/旧登录状态失效，以及恢复成功后不签发 cookie 的 HTTP 集成测试。
- 此阶段仍不做真实账号迁移、不删除旧 passwordHash，不更改生产认证配置；生产 `OPAQUE_PROTOTYPE_ENABLED=false`。


## 阶段 C1：专用恢复注册挑战与 start API（2026-12-18，待本地验收）

已新增恢复注册挑战持久化模型与 migration：

- `OpaqueRecoveryRegistrationChallenge` 独立于普通 `OpaqueRegistrationChallenge`，保存标量 `(userId, recoveryId)` 逻辑引用；start/finish 服务在锁定 User、UserCredential、Recovery 和 Challenge 后验证同一 owner 与 credentialVersion，不使用物理复合外键。
- 挑战快照保存 `credentialVersion`，有效期 5 分钟，使用 `consumedAt` 实现单次消费。
- 每个恢复事务最多一个未消费挑战；重新开始会先消费旧挑战，再创建新挑战。
- 新服务 `startOpaqueRecoveryRegistration` 按 `User -> UserCredential -> OpaqueAccountRecovery -> recovery challenge` 顺序加锁，必须满足 OPAQUE 凭据存在、版本匹配、恢复状态为 `FACTOR_VERIFIED` 且恢复事务未过期。
- 新接口 `POST /api/auth/opaque/recovery/registration/start` 不要求现有登录 Session；仅接受 recoveryId 和 OPAQUE registrationRequest，返回服务端 registrationResponse 与 challengeId。接口受 `OPAQUE_PROTOTYPE_ENABLED=true` 控制，使用 IP 与恢复事务限流、有界 JSON 和严格 Zod schema。
- 新增隔离 PostgreSQL 集成测试覆盖 owner/version 绑定、状态/过期/版本拒绝、重新开始替换旧挑战及并发启动时唯一 pending 挑战。
- 新增 migration：`20261218150000_opaque_recovery_registration_challenge`。仅此 migration；本阶段尚未实现 finish、凭据替换或旧会话撤销。

### 验收前提与未完成项

- 本地测试库必须先应用新 migration；仅允许对 `AUTH_PERSISTENCE_TEST_DATABASE_URL` 指向的隔离库执行。
- 当前 start API 只是签发新 OPAQUE registration response 和短期 challenge，不会更改现有凭据、credentialVersion 或 Session。
- 下一阶段 finish 必须重新校验 challenge、recovery、当前凭据版本，并在一个事务内替换 record、递增版本、撤销旧 Session/SecureChannel/认证挑战与恢复码、完成恢复和写审计；不能自动签发 Session。
- 生产继续保持 `OPAQUE_PROTOTYPE_ENABLED=false`。


## 恢复码签发与轮换入口（2026-12-18）

账户页在原型开关开启时提供恢复码管理入口。首次签发和轮换均要求客户端执行一次新的 OPAQUE login ceremony；只持有长期应用 Session 不足以授权。

- 浏览器使用当前 OPAQUE 密码执行 login start/finish 的客户端步骤，并校验构建时固定的服务端公钥 pin。
- 服务端将 login challenge 的一次性消费、OPAQUE finish 验证、恢复码写入和审计事件放在同一个 PostgreSQL 事务内。
- 事务锁顺序为 User -> UserCredential -> OpaqueLoginState / recovery code records；账号凭据版本在事务中重新核对。
- OPAQUE proof 失败时仍消费该 login state；成功签发的 10 个明文恢复码只在当前 HTTP 响应中返回，响应设置 no-store。
- 数据库只保存域分离 SHA-256 摘要；INITIAL 对当前 credentialVersion 永久只允许一次，ROTATE 原子撤销旧码并写入新的一组。
- HTTP 集成测试覆盖首次签发、仅存摘要、同一 proof 重放拒绝和轮换撤销旧码；需在隔离 PostgreSQL + 临时 key provider 的 opt-in HTTP suite 中运行。

此入口目前只适用于隔离 OPAQUE 原型账号。OPAQUE_PROTOTYPE_ENABLED 在生产必须保持 false；OPAQUE 1.1.0 WASM malformed-input 风险仍未解决。
