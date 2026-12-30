# ADR-035：最小 SSO SDK 与兼容接入边界

- 状态：APPROVED（用户于 2026-12-30 明确批准）；G0–G2 COMPLETE；G3 CI_VERIFIED；G4 CI_VERIFIED / CLOSED（实现 SHA ea396bf63bce0d00edfaee09c4dddb5139da65dc；PR Shared CI Run 52787144859 / Job 163390680178，46/46）。
- 适用范围：Stage 1 G4 Batch 2、SSO SDK 与所有未来通过 SDK 接入身份/授权能力的子应用。
- 关联：ADR-005、ADR-006、ADR-007、ADR-009、ADR-034；GOV-ARCH-009。

## 决策

1. SSO 对跨应用提供稳定身份契约，当前最小身份上下文只含不可变 SubjectId。不得通过共享 SDK 暴露 SSO AuthSession ID、Cookie/token、device ID、credentialVersion、deviceOwnerId、服务端密钥或数据库模型。
2. SSO AuthSession 与每个应用的 ApplicationSession 是不同会话域。应用维护自己的服务端 ApplicationSession；不得共享 SSO Cookie、SSO 会话表或把 SSO AuthSession ID 伪装成应用会话标识。
3. Calendar 当前 USER | ADMIN 是 Calendar app-scoped role，不是 SSO platform role。不得将其抽取到通用身份 contracts；随 Calendar ownership migration 保留为 Calendar-owned authorization input，之后按阶段 8授权模型演进。
4. 浏览器账号视图只含 email、nickname、hasAvatar；严格拒绝额外字段，尤其 role、session/device/credential fields。账号视图不是授权凭据。
5. 现有 logout route 的成功/失败响应作为当前兼容契约；浏览器仅接受精确 { success: true }，网络/HTTP/畸形响应均不得误报成功。不新增 logout route 或审计事件。
6. SDK 以显式 ./server 和 ./browser exports 分离运行环境；SDK 只依赖 @carve-time/sso-contracts，contracts 不依赖 app、Next.js、React、Drizzle、DB driver 或 Node runtime。
7. 身份提供者和授权提供者必须显式注入。身份提供者返回 null 表示未认证；畸形身份或 provider failure 必须失败关闭。授权 provider 缺失是配置错误，绝无默认 ALLOW。此 ADR 只冻结注入边界，不冻结未来 PDP 请求/响应、HTTP endpoint、token format 或授权决策 payload。
8. 现有 root lib/session.ts 暂时保留 SSO owner。兼容 adapter 只将当前有效身份映射为 SubjectId；不得把 sessionId/deviceId/credentialVersion/role 泄漏进共享契约。Calendar 现有 session/audit consumers 在 Batch 4 迁移时建立 Calendar-owned ApplicationSession，并完成审计关联的明确映射。
9. 不新增 session-context API，不发明 cookie domain、issuer/audience、token scheme、client secret 或 OIDC endpoint。OIDC Authorization Code + PKCE / confidential BFF 的真实协议实现按已批准安全架构在后续 ownership/protocol 工作包中实施。

## G0–G4 治理状态

- **G0 — COMPLETE：** 用户批准以上边界；明确 SDK 最小化、SSO/app session 分离、Calendar role 隔离、provider fail-closed、无新增 API。
- **G1 — COMPLETE：** 本 ADR、Stage 1 G4 blueprint §125、全局决策登记册与唯一文档注册表记录该决策。
- **G2 — COMPLETE：** GOV-ARCH-009 将决策映射到 contracts、SDK、legacy adapter、logout consumer、package graph、unit tests、G3 browser/server checks 与 Shared CI。
- **G3 — COMPLETE / CI_VERIFIED：** 既有 package graph / explicit exports / browser-server transitive graph 门禁通过；identity/account/logout/provider 正负向测试由精确 Shared CI 验证。
- **G4 — COMPLETE / CI_VERIFIED：** 实现 SHA ea396bf63bce0d00edfaee09c4dddb5139da65dc；Push Run 52787135712 success；PR Shared CI Run 52787144859 / Job 163390680178 success（46/46）。下一候选 GOV-ARCH-010 必须等待本次 closeout 文档提交精确 CI 通过后再激活。

## 禁止事项

- 不将 AuthUser、Calendar USER | ADMIN、Calendar DTO、Drizzle schema、query/repository、session persistence 或 transaction helper 放进 shared contracts/SDK。
- 不让 SDK 直接访问 SSO DB、Calendar DB、Cookie store、Next.js request context 或 app-private modules。
- 不新增 API Route Handler / HTTP method / audit catalog item / audit operationKey。
- 不提前实现 Stage 2 identity/authorization semantics、Stage 6/7 physical DB separation、Stage 8 PDP/PEP runtime 或 Stage 10 deployment.
