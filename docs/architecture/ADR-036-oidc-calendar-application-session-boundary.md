# ADR-036：OIDC 身份交换与 Calendar ApplicationSession 边界

- 状态：**APPROVED（核心协议架构；用户于 2026-12-31 明确批准）**。G0 核心架构决策完成；G1/G2 文档与影响映射完成；G3 自动化门禁规范完成，具体运行时测试随对应实现工作包落地。未冻结的 client authentication method、TTL、cookie 具体参数和 back-channel 运维阈值不得擅自硬编码。
- 日期：2026-12-31
- 适用范围：SSO 与 Calendar；仅定义二者的认证身份交换、应用会话、角色隔离、撤销与审计边界，不将 Calendar 领域模型推广为全平台通用模型。
- 关联：ADR-005、ADR-007、ADR-035；GOV-ARCH-010；《Monorepo 与独立 SSO 平台架构方案》Phase 2–4 / Work Package 3–4；《SSO 安全架构总纲》§2–5；Stage 1 G4 Blueprint §126–§127。

## 1. 背景与必须解决的问题

当前源码核对发现共有 **28 个页面/API 模块**直接依赖根目录 `lib/session.ts`：6 个页面与 22 个 API Route Handler（其中 7 个位于 /api/auth，其余 15 个位于 account/admin/calendar 等路径）。此外，根布局 app/layout.tsx 与 lib/security/sso-sdk-compat.ts 还有 2 个基础设施调用点。该数量以 2026-12-31 的分支源码逐文件核对为准，取代早期盘点中的 14 个入口估计。该 resolver 从聚合 Drizzle 数据库读取 SSO AuthSession、User、UserCredential 和 AuthDevice，并返回：

- Subject identity/profile：`user.id`、email、nickname、avatar、Calendar 旧 `user.role`；
- SSO 内部会话字段：`sessionId`、`credentialVersion`；
- SSO 设备字段：`deviceId`、`deviceOwnerId`。

GOV-ARCH-009 / ADR-035 已冻结跨应用 SDK 身份仅含不可变 `SubjectId`；浏览器账号 DTO 仅含 email/nickname/hasAvatar；SSO AuthSession 与 ApplicationSession 是不同会话域；Calendar `USER | ADMIN` 是 Calendar app-scoped role。SDK 不得承载 SSO session/device/credential internals 或 Calendar role。

平台已批准的安全协议基线是 OIDC Authorization Code Flow + PKCE (S256)、服务端 confidential BFF、严格 issuer/audience/nonce/state/签名校验，以及每个应用独立的服务端 ApplicationSession。这里将该基线具体化为 Calendar 接入方案，不另造自定义 session-context API。

## 2. 提议的协议决策

### 2.1 身份交换：OIDC Authorization Code + PKCE

1. Calendar 作为独立 OIDC confidential client；SSO 是唯一 OpenID Provider。
2. 浏览器只执行到 SSO issuer 的顶层重定向；Calendar 不读取、转发或共享 SSO Cookie。SSO Cookie 保持 SSO host-only；Calendar Cookie 保持 Calendar host-only。
3. Calendar BFF 为每次登录生成高熵 `state`、`nonce` 和 PKCE verifier/challenge（S256）。OIDC transaction 由服务端保存并绑定 client、精确 redirect URI、创建时间和一次性消费状态；浏览器不得决定 subject、role、tenant 或 callback target。
4. SSO authorization endpoint 只在当前 SSO AuthSession 有效、用户状态允许且 client/redirect/scope 精确匹配时签发短时、单次 Authorization Code。Code 绑定 client、redirect URI、PKCE challenge 和 OIDC transaction。
5. Calendar callback 先校验 state 并原子消费 transaction，再由 Calendar BFF 通过后端 HTTPS 调用 SSO token endpoint 兑换 code；外部 HTTP 不得放在数据库事务内。
6. Calendar server SDK 验证 ID Token：精确 issuer、Calendar client audience、签名算法白名单、签名/JWKS、exp/iat、nonce、适用时 azp/typ；任何缺失、超时、未知 key、签名/claims 不匹配均 fail closed。授权码重复兑换、state/nonce 重放均拒绝。
7. ID Token 的最小身份 claims 为 `iss`、`aud`、`sub`、`exp`、`iat`、`nonce`；按风险策略可包含 `auth_time`、`acr`、`amr`。不得包含 Calendar role、tenant role、email/profile 快照、SSO AuthSession 数据库主键、credentialVersion 或 AuthDevice 主键。
8. 不建立自定义 `/session-context` 或 `/current-session` API；采用 OIDC Discovery、Authorization、Token、JWKS 与 RP-Initiated Logout 标准协议端点。UserInfo 不属于本次身份建立的必要依赖，Calendar 不为展示资料而复制 SSO 账户资料。
9. Confidential client 的具体 client-authentication method（例如 secret-based 或 asymmetric assertion）须在 SSO client registration / secret lifecycle 设计中单独冻结；本 ADR 不默认为某一种方式，也不得将 client secret 放入代码或浏览器。

### 2.2 OIDC session correlation 与 SSO 撤销

提议采用 OIDC Back-Channel Logout 1.0，使 SSO AuthSession 撤销可以准确撤销对应 Calendar ApplicationSession，而不暴露 SSO 内部 AuthSession 主键：

- SSO 为每个 client + SSO AuthSession 生成独立、高熵、不可推导的 OIDC `sid`；它是协议层 RP session correlation identifier，不是数据库 AuthSession ID，不可反查内部主键。
- ID Token 可包含该 OIDC `sid`；Calendar 仅将它作为本地会话撤销关联值保存，不放入通用 `SsoIdentityContext` 或浏览器 DTO。
- SSO logout / account disable / session revoke 时，向已登记的 Calendar back-channel logout URI 发送签名 Logout Token。Calendar 验证 issuer、audience、签名、iat、events、jti 与 `sid`/subject 绑定；`jti` 必须防重放，重复投递幂等。
- Calendar 按 `issuer + clientId + sid` 精确撤销匹配的本地 ApplicationSession；若仅有 subject 级注销事件，则按明确策略撤销该 subject 的全部 Calendar sessions。未知 issuer/client、无效签名、过期 token、重放 token 不执行撤销，并产生受控安全审计。
- Back-channel 投递需有重试/失败告警和可恢复语义；对高风险受保护操作仍由后续统一 PEP/PDP 实时检查，不能将异步注销通知当作唯一授权控制，也不能缓存 ALLOW。
- 若不批准 OIDC `sid` + Back-Channel Logout，则必须另行批准 subject-wide revoke 或等效的可靠撤销协议；不得默认为“只等本地 session 过期”。

### 2.3 Calendar-owned ApplicationSession

Calendar 在自己的数据所有权边界内建立本地会话。建议记录：

- Calendar 自己生成的 `applicationSessionId`；
- 不可变 `subjectId`；
- `issuer`、`clientId`、协议层 opaque `oidcSid`；
- `authenticatedAt`、`createdAt`、`lastSeenAt`；
- `idleExpiresAt`、`absoluteExpiresAt`；
- `revokedAt`、受控 `revocationReason`；
- 随机会话 bearer 的安全摘要（如采用 opaque cookie），绝不保存原始 cookie/token。

Cookie 必须由 Calendar host 独立设置，生产使用 Secure + HttpOnly + Path=/ + 无 Domain 的 host-only cookie，并采用适当 SameSite；优先使用满足部署约束的 `__Host-` 前缀。所有变更请求执行 Origin/Fetch Metadata 与 CSRF 防护。登录、会话轮换、注销、过期、撤销均由 Calendar 服务端执行。

ApplicationSession 不包含 SSO AuthSession ID、SSO Cookie/token、credentialVersion、AuthDevice ID、SSO deviceOwnerId 或任何 SSO 数据库行。Calendar 不保存 OPAQUE state/session key，也不把 OIDC bearer 长期放入浏览器。会话 idle/absolute timeout 必须受 SSO session policy 和 Calendar 本地风险策略共同约束；具体时长由后续会话策略决策冻结，不在此猜定。

### 2.4 Calendar 角色与设备边界

- Calendar 的 `USER | ADMIN` 继续是 Calendar-owned application authorization input，不进入 OIDC ID Token、SSO identity contract 或 ApplicationSession 的身份字段。
- 在移除旧 `User.role` 依赖之前，必须将现存角色值显式迁移到 Calendar-owned role binding/profile 数据；逐用户核对数量与角色分布，禁止无声默认、丢失或提升权限。新用户的默认 USER 行为必须由 Calendar provisioning 明确写入，而不是在 session resolver 中隐式补默认。
- 缺少、重复、未知或不一致的 Calendar role binding 必须 fail closed 并触发治理/修复流程；ADMIN 变更需沿用受控审计路径。
- SSO AuthDevice / deviceOwnerId 不传给 Calendar。若 Calendar 确实需要设备级限制，另行建立 Calendar-owned device context；否则将既有 deviceId 消费点映射为 Calendar applicationSessionId 级审计关联或删除无业务意义的依赖，必须逐调用点举证。

### 2.5 注销语义

1. Calendar local logout 首先在 Calendar 数据库事务中撤销当前 ApplicationSession、写入本地审计 Outbox 并清除 Calendar Cookie；操作必须幂等。
2. 若用户选择全局 SSO logout，Calendar 随后通过浏览器重定向到已登记的 SSO RP-Initiated Logout endpoint，使用 client_id、精确登记的 post_logout_redirect_uri 和一次性 state；不把 SSO Cookie 发送给 Calendar，也不让 Calendar 读取它。
3. SSO 完成全局注销后通过 Back-Channel Logout 撤销该 client 对应的 ApplicationSession。若 SSO 暂时不可用，Calendar local logout 仍必须成功；不能把本地注销失败伪装成全局注销成功。
4. 登录/回调/注销都不得记录 code、verifier、cookie、token 原文或 client secret。

## 3. 审计与事务边界

- SSO 负责 Authorization Code 签发/消费、认证状态、SSO session 撤销及 Back-Channel Logout 投递的权威安全审计。
- Calendar 负责本地 ApplicationSession 创建、轮换、注销、过期、Back-Channel Logout 接收/拒绝等应用侧事件；业务 DB 状态变更与 Calendar transactional audit Outbox 必须同事务提交。统一审计接收端负责幂等、验证与持久化。
- 当前 GOV-AUDIT-002 Outbox runtime 尚未验收；在可靠 Outbox 能力未就绪前，不得通过跨库直写 AuthAuditEvent、同步 HTTP 写审计或在业务事务内调用 SSO 来绕过它。审计写入失败时，受保护的 session 创建/撤销按 fail-closed / rollback 规则处理。
- 新增 OIDC/回调/注销 Route Handler 和操作必须先更新 route-method inventory、Operation Catalog、operationKey、成功/拒绝/失败/回滚分支矩阵与 HTTP integration tests。GOV-API-001 的既有 39/39 FULLY_ACCEPTED 是已关闭基线，不被覆盖；新增方法单独追踪。
- Audit payload 只含必要的 subject/session correlation、client、结果和稳定 reasonCode；不包含 token、secret、verifier 或认证材料。

## 4. 迁移顺序与阶段边界

1. **当前 GOV-ARCH-010 设计准入：** 完成并批准本 ADR；确认 OIDC claims、client authentication、sid/back-channel revocation、Calendar role migration、session lifetime、audit/route/test contract。
2. **SSO ownership migration（当前 G4 Batch 3）：** SSO OIDC Provider、issuer/client registration、code/token/JWKS/logout 与平台审计实现随 SSO ownership 迁入；保持当前 OPAQUE 内部认证与既有 SSO AuthSession 语义。不能把 Calendar role、Calendar ApplicationSession 或 Calendar DB schema 迁入 SSO。
3. **Calendar session compatibility adapter（Batch 3 的必要接入前置）：** 在根目录 Calendar 仍可运行的前提下，完成 Calendar BFF OIDC callback、Calendar-owned ApplicationSession、role 数据隔离、logout/back-channel handler 与上述 28 个页面/API 模块及两个基础设施调用点的等价替换；此适配先于删除旧 SSO resolver，且不等同于完整 Calendar workspace ownership migration。
4. **Calendar ownership migration（G4 Batch 4）：** 将上述已独立的 Calendar session/role/业务实现整体迁入 `apps/calendar`，不再依赖 SSO 私有实现。
5. **物理 PostgreSQL 实例/凭据/备份/迁移器隔离仍属于 Stage 6/7。** G4 不拆物理数据库，不创建跨库 FK/FDW/dblink，不允许 Calendar 访问 SSO DB；当前聚合 DB 只是过渡研发结构，不构成最终部署架构。

## 5. G0–G3 准入与验收映射

### G0 — 详细协议决策（当前待批准）

需明确批准或修改：
- OIDC Authorization Code + PKCE S256 + confidential BFF；
- OIDC `sid` 是独立 opaque client/session correlation ID，不等于 SSO AuthSession DB ID；
- OIDC Back-Channel Logout 作为精确 session revoke 主通道；
- Calendar ApplicationSession 的字段、cookie、过期、撤销和 fail-closed 语义；
- Calendar USER/ADMIN 的独立数据所有权与无默认权限迁移；
- Calendar audit Outbox、SSO audit 与新 Route/API Catalog 的边界；
- client authentication method 与 timeout 的后续具体参数冻结点。

### G1 — 权威文档

批准后，本 ADR 升为 APPROVED；同步 ADR-035 交叉引用、Monorepo SSO architecture、G4 blueprint、Manifest（仅路径/owner 变化时）、中央矩阵、执行台账和文档注册。任何协议实现先于文档批准均禁止。

### G2 — 完整影响与验收映射

- Contracts：只新增标准 OIDC claims / logout protocol schemas（若 SDK 需要），不扩展通用 identity context 的 session/device/role 字段。
- SSO：issuer/discovery、authorization code、token、JWKS、client registry、logout、back-channel delivery、key rotation、audit/catalog、rate limit 与错误语义。
- Calendar：OIDC transaction、callback、ApplicationSession persistence、host-only cookie、local/federated logout、back-channel receiver、Calendar role mapping、transactional audit Outbox。
- Data：无物理 FK；subject/client/sid 仅逻辑引用；code/jti/session bearer 防重放与唯一性；敏感数据不落日志。
- Route/API：逐 method 登记，不假设方法数；GOV-API-001 的 39/39 基线保持 CLOSED，新增 delta 独立追踪。
- Tests：Unit / Contract / PostgreSQL Integration / actual HTTP / E2E 分层，见下节。

### G3 — 自动化与安全门禁（实现前必须落地）

1. OIDC 正向/负向：state、nonce、PKCE、redirect URI、issuer/audience、签名、算法、exp/iat、azp、未知 key、code 单次消费、并发重复 callback。
2. Calendar session：cookie flags、session token hash-only、session rotation、idle/absolute expiry、credential/subject 状态变化、撤销、跨 subject 访问、角色缺失/未知、并发 logout。
3. Back-channel：合法 token、错误 issuer/audience/signature/events、过期、jti 重放、sid/subject 不匹配、重复投递、部分失败与重试。
4. Audit：session/outbox 同事务、audit failure rollback、投递重试/幂等、拒绝与失败分支、日志无 token/secret。
5. HTTP：所有新增 Route Handler 的真实 HTTP status/body/header/cookie/DB/outbox postcondition；不得仅调用 handler 函数代替。
6. E2E：未登录→SSO 登录→Calendar callback→本地会话→访问受保护页面/API→local logout→global SSO logout→back-channel revoke；并验证 SSO/Calendar 故障时 fail closed。
7. G3：禁止 Calendar 导入 SSO 私有 session/DB/schema；禁止 browser bundle 含 server SDK/secret/DB/token；禁止 app 间 Cookie/DB/跨库 SQL；禁止 SDK 导出 Calendar role 或 SSO session/device internals。
8. 覆盖率按全局质量门禁执行；每个受保护操作成功、拒绝、失败、回滚均有结果与数据库断言。

## 6. 已批准决策与仍待冻结的实施参数

### 6.1 已批准的核心架构（G0 COMPLETE）

- OIDC Authorization Code Flow + PKCE S256 + server-side confidential BFF。
- 每个业务应用独立 OIDC client；SSO AuthSession 与 Calendar ApplicationSession 分离；不共享 Cookie、数据库或 SSO session internals。
- OIDC `sid` 是独立 opaque client/session correlation identifier，绝不等同或编码 SSO AuthSession 数据库主键；采用 OIDC Back-Channel Logout 作为精确 Calendar ApplicationSession 撤销主通道。
- Calendar 自有 ApplicationSession、角色数据与本地会话生命周期；Calendar `USER | ADMIN` 不进入 ID Token、SDK identity context 或 SSO platform role。
- SDK identity 仍仅含不可变 SubjectId；不增加自定义 session-context API；OIDC 标准端点承担身份交换。
- SSO 与 Calendar 各自写入权威审计事实；Calendar session/outbox 同事务；外部 OIDC HTTP 不在 DB transaction 内；GOV-AUDIT-002 可靠 Outbox 未验收前，不得以同步跨库写入绕过。

### 6.2 仍待实施前冻结的参数（不阻塞核心架构批准）

- Confidential client authentication method：secret-based 或 asymmetric client assertion；必须与 SSO client registration、secret storage/rotation、deployment identity 一并决定。
- idle timeout、absolute timeout、OIDC authorization code、transaction state、logout token 的具体 TTL 与时钟偏差容忍度。
- Cookie 的精确名称（包括是否采用 `__Host-`）、SameSite 具体值、代理/TLS 部署约束与 CSRF 策略参数；必须保持 host-only、Secure、HttpOnly、Path=/ 的安全基线。
- Calendar ApplicationSession 最终表结构、索引/唯一性、token digest 算法与 session rotation policy。
- Calendar USER/ADMIN 最终 role-binding schema、初始数据核对脚本、默认 USER provisioning 的显式写入点与 ADMIN 变更审计入口。
- Back-channel endpoint 网络附加保护、重试窗口、退避、死信、告警、人工恢复阈值及 subject-wide logout 的精确规则。
- 新增 OIDC Route Handler、HTTP method、Operation Catalog operationKey、audit event 与负向分支的精确清单；必须在任何路由实现前完成逐 method inventory。
- ID Token/JWKS algorithm allowlist、key rotation/cache TTL、issuer/client registration 参数；不得接受动态/任意 issuer 或算法降级。

上述参数必须在对应运行时工作包的 G0/G1 中冻结，并在 G2/G3 中映射到测试和自动化门禁；本 ADR 不为其提供默认值。

## 7. 非目标与禁止事项

- 不新增自定义 session-context API。
- 不把 SSO AuthSession ID、SSO Cookie/token、credentialVersion、AuthDevice ID 或 Calendar role 加入共享 SDK identity context。
- 不共享 SSO/Calendar Cookie、数据库、Drizzle client、schema 私有导入或连接凭据。
- 不提前实现 Stage 8 PDP/PEP 全量授权运行时；OIDC 登录仅证明身份，不授予业务权限。
- 不提前执行 Stage 6/7 物理数据库拆分；G4 不改变 PostgreSQL 实例拓扑。
- 不删除或改写 OPAQUE 认证协议、密钥/恢复语义。
- 不改写 GOV-API-001 的既有 39/39 接受结果。

## 8. 当前状态

- 用户已批准“先完成身份交换与 Calendar ApplicationSession 的 G0–G3 准入设计，再进行 SSO ownership migration”的执行顺序，并于 2026-12-31 批准本 ADR 的核心协议架构。
- G0 核心架构 COMPLETE / APPROVED；G1 COMPLETE / DOCUMENTED；G2 COMPLETE / MAPPED；G3 自动化门禁 DESIGN_COMPLETE。G3 runtime/HTTP/E2E/PostgreSQL 测试必须随对应实现工作包完成，不因本次文档 CI 而视为通过。
- confidential client authentication method、TTL/clock skew、Cookie 精确参数、ApplicationSession 与 role-binding schema/provisioning、Back-Channel Logout retry/dead-letter/recovery 阈值、JWKS/key rotation/cache 参数及新增 routes/catalog 仍须在对应 runtime work package 的 G0/G1 冻结；不得推断默认值。
- GOV-ARCH-010 保持唯一 ACTIVE；下一步为完成 SSO ownership migration 的源码证据审查与实施准备。不得在 Calendar OIDC callback、Calendar-owned ApplicationSession、role mapping、local logout 与 Back-Channel Logout adapter 实现并验收前删除旧 resolver。
- 本次源码证据快照发现 28 个页面/API 模块与 2 个基础设施调用点依赖 lib/session.ts，详见 §9。尚未移动源码或改变 route/schema/migration/cookie/runtime。

## 9. 2026-12-31 源码消费者证据快照

本节记录对分支 ddc0f42a92997d6c00d2b7349ccf1af040d33bb9 的直接导入核对。计数只代表源码模块直接调用/导入 lib/session.ts，不代表这些模块均应迁入同一 workspace，也不代表迁移已完成。

### 9.1 页面消费者（6）

- app/account/page.tsx
- app/admin/china-festivals/page.tsx
- app/admin/festivals/page.tsx
- app/admin/holidays/page.tsx
- app/calendar/[year]/festivals/page.tsx
- app/calendar/[year]/page.tsx

### 9.2 API Route Handler 消费者（22）

- app/api/account/avatar/route.ts
- app/api/account/devices/route.ts
- app/api/account/devices/[deviceId]/route.ts
- app/api/account/opaque-recovery-codes/route.ts
- app/api/account/password/route.ts
- app/api/account/profile/route.ts
- app/api/admin/annual-schedules/[id]/route.ts
- app/api/admin/annual-schedules/import/route.ts
- app/api/admin/china-festivals/[id]/route.ts
- app/api/admin/china-festivals/route.ts
- app/api/admin/holiday-rules/[id]/route.ts
- app/api/admin/holiday-rules/import/route.ts
- app/api/auth/device-enrollment/finish/route.ts
- app/api/auth/device-enrollment/start/route.ts
- app/api/auth/login/route.ts
- app/api/auth/logout/route.ts
- app/api/auth/opaque/login/finish/route.ts
- app/api/auth/opaque/registration/finish/route.ts
- app/api/auth/opaque/registration/start/route.ts
- app/api/festivals/[id]/route.ts
- app/api/festivals/route.ts
- app/api/settings/route.ts

### 9.3 基础设施调用点（2）

- app/layout.tsx 调用 getCurrentUser()。
- lib/security/sso-sdk-compat.ts 调用 getCurrentAuthSessionContext()，承担现有兼容适配。

### 9.4 迁移影响

- Calendar 页面/API 使用 Subject ID 与 Calendar 角色进行页面/操作授权，并将当前 SSO sessionId / deviceId 传入 Calendar 审计上下文；账户设备页面与撤销路由还使用 deviceId / deviceOwnerId 判断当前会话与设备归属。
- SSO 认证 API 直接使用 createAuthSession、createOpaqueAuthSession、destroyAuthSession 等根目录会话写入/撤销能力。
- lib/session.ts 自身依赖根目录聚合 Drizzle client、SSO AuthSession/User/UserCredential/AuthDevice 表、认证版本校验及审计持久化。单纯移动文件会保留或制造跨应用私有依赖，不构成所有权迁移。
- 后续必须按调用点分别确定：Calendar ApplicationSession ID 如何替代审计关联中的 SSO session ID；哪些设备关联应改为 Calendar-owned 关联、哪些应删除；SSO credentialVersion/device-owner 语义留在 SSO 内部；Calendar role 必须独立归属 Calendar。
- 本节不授权新增 endpoint、cookie/token 方案、数据库/Drizzle 拆分、业务源码移动或跨应用私有导入。参数冻结与实现仍按本 ADR §6.2、§127 G3 及对应工作包执行。

## 10. 2026-12-31 — Legacy Calendar Role Compatibility（G0 approved）

用户于 2026-12-31 明确批准本过渡读取契约。它只适用于当前根目录单体应用及尚未迁移的旧页面、Route Handler 和基础设施调用点；不改变 ADR-036 已批准的最终身份/角色所有权边界。

1. **唯一旧事实来源：** 在旧消费者迁移完成前，现有 SSO User 行中的 role 值仍是旧根应用 Calendar USER | ADMIN 的唯一兼容读取事实来源。不得复制角色数据、创建临时角色表、改变角色值或在 session resolver 中隐式补默认。
2. **唯一读取边界：** 旧角色只能由根目录明确标记为临时兼容用途的 adapter/resolver 读取。旧角色不得进入 SSO SDK、Subject identity、OIDC claims、SSO app schema projection、平台角色模型或新的跨应用契约；不得通过 Calendar app runtime 查询 SSO 私有表规避此边界。
3. **Fail closed：** 角色缺失、未知、数据不一致、读取错误或兼容 adapter 不可用时，受保护操作必须拒绝；不得默认 USER，不得在读取失败时放行 ADMIN 操作。
4. **有限范围与禁止扩张：** 例外只覆盖仍未迁移的旧根应用消费者；不新增 schema/table/package/API，不建立永久共享 session，不改变 HTTP、Cookie、OIDC、审计或现有业务语义。
5. **运行时准入约束：** 旧根级聚合 Drizzle runtime 是该兼容读取路径的临时承载者，不得与正式启用的 SSO/Calendar 双 app pools 并存而形成第三个业务 pool、重复连接预算或隐性共享 runtime。双 app runtime 的正式启用必须以旧消费者不再依赖根级聚合 runtime/旧 role adapter 为准；在此之前只允许按 ADR-037 已批准预算进行不改变生产流量归属的隔离验证，不得把双 app runtime 宣称为已启用。
6. **退出条件：** Calendar-owned ApplicationSession、Calendar role mapping、local logout 与 Back-Channel Logout adapter 完成；全部旧消费者和两个基础设施调用点完成迁移；实际 HTTP、PostgreSQL、角色授权及撤销验收通过后，才可删除旧 role adapter 与旧 resolver。角色迁移须逐用户核对数量、角色分布及异常项；任何缺失、重复、未知或不一致均须先修复并 fail closed。
7. **与最终架构的关系：** 该例外不改变 Calendar role 最终由 Calendar 持有的决策，也不改变 SDK identity 仅含不可变 SubjectId 的合同；它是有范围、有期限、有退出条件的旧单体兼容路径，不构成双 app runtime 的永久过渡共享接口。

本节批准仅冻结 G0 架构契约；文档映射与自动化准入门禁仍须按现有 G1–G3 治理流程完成。
