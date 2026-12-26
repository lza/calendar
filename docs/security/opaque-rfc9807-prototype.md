# OPAQUE RFC 9807 技术预研与迁移历史

> **HISTORICAL / SUPERSEDED — OPAQUE RFC 9807 预研与原型阶段记录。** OPAQUE 依赖风险和恢复条件以 ADR-023 及当前 OPAQUE 专项状态为准；本文件中的旧 Prisma 命令、生成客户端版本和历史测试记录不得作为当前执行指令。当前 OPAQUE 目标架构以 [OPAQUE 生产架构规范](./opaque-production-architecture.md) 为准，恢复方案见 [OPAQUE 账号恢复设计](./opaque-account-recovery-plan.md)。
> 关联基础设施：`feat/auth-key-infrastructure`（PR #71）。

## 1. 目标与非目标

目标：

- 验证浏览器端与 Next.js Node.js Route Handler 端使用同一 OPAQUE 实现及配置完成注册、登录。
- 验证客户端与服务端得到相同的 `sessionKey`，且协议中不传输明文密码或 `sessionKey`。
- 验证错误密码、未知用户、过期/重复 challenge、并发注册、服务端重启和错误配置的行为。
- 原型阶段固定使用 `memory-constrained`；继续测量桌面与移动浏览器耗时/峰值内存，生产参数仍需独立安全评估。
- 为现有 scrypt 用户首次成功登录自动迁移制定可回滚流程。

非目标：

- 本阶段不替换现有注册、登录、找回密码 API。
- 不删除现有 scrypt 验证逻辑。
- 不在浏览器 localStorage/sessionStorage 保存长期密钥。
- 不把 OPAQUE `sessionKey` 直接发送给服务端、写入 Cookie、数据库或日志。
- 不把本阶段的实验结果视为生产安全认证。

## 2. 标准与实现选型

协议基准：RFC 9807（OPAQUE Augmented Password-Authenticated Key Exchange，2025-07）。

实现基线：统一采用 **Ristretto255** 套件，基于 `@serenity-kit/opaque@1.1.0` 完成 OPAQUE 功能实现、浏览器—Node.js 互操作和项目集成；不安装或混用 `@serenity-kit/opaque-p256`。依赖版本必须精确锁定，不使用 `latest`。上游仓库当前 `main` 分支的 `CHANGELOG.md` 已记录 PR #190 / commit `d0db6d485fdd4f391ad10eccc8fb090c36c4c571` 修复错误参数形状导致的 WASM 内存泄漏，但修复尚未进入当前正式 npm 包。

**已知风险与当前缓解：** `1.1.0` 存在畸形参数可能导致 WASM 内存泄漏/实例失效的已知风险。因此所有服务端外部输入必须先经过 Zod 严格校验（类型、长度、编码、允许值和嵌套结构），不得将原始 request body 直接传给 WASM；对协议调用设置请求体大小限制、速率限制和资源监控；异常时隔离/重建受影响的 WASM 实例，并避免让单次异常请求拖垮进程。畸形输入压力测试仍是必须验收项。该缓解降低暴露面，但不能声称消除了库本身的缺陷。

**待解决项（不阻塞实现）：** 等待 `@serenity-kit/opaque` 发布包含上述修复的正式版本。当前直接使用锁定的 `1.1.0` 完成实现；未来修复版本发布后，只升级 `@serenity-kit/opaque` 并执行完整回归测试，不需要因此暂停或推迟当前实现。

**未来升级验收要求：** 升级时核对 npm dist-tag、精确版本 tarball integrity 与 provenance/source commit，确认 `@serenity-kit/opaque` 发布版本包含修复；执行注册/登录互操作、畸形参数回归和同一 WASM 实例恢复能力测试，然后更新 lockfile。

选型理由：

- 本项目统一使用 RFC 9807 推荐的 Ristretto255 套件，不提供 P-256 fallback，也不在注册/登录时协商切换曲线。
- OPAQUE credential record、server setup 与协议消息均绑定所选套件；切换曲线属于凭据迁移，不是普通配置切换。
- 上游 README 声明实现 RFC 9807，底层基于 Rust `opaque-ke`，通过 WASM 提供 JS API。
- 同一包提供 client/server API，覆盖浏览器和 Node.js 使用场景，避免自行维护两套协议实现。
- API 提供注册和登录状态机，并可在客户端与服务端分别导出 `sessionKey`。
- 上游披露 7ASecurity 渗透测试与白盒安全审查；这不等同于对本项目集成、构建产物或部署环境的完整审计。

暂不采用 `@cloudflare/opaque-ts`：其 README 标注实现旧版 OPAQUE draft-07，不是 RFC 9807，不能与 RFC 9807 实现混用。

依赖必须锁定 `@serenity-kit/opaque@1.1.0` 的确切版本和 lockfile integrity；升级前重新跑跨端互操作测试。不得使用 `latest` 作为运行时依赖版本。

## 3. 协议配置与服务端密钥

当前已加入精确版本依赖 `@serenity-kit/opaque@1.1.0`、setup 初始化脚本，并已生成和提交 `pnpm-lock.yaml`。最新本地验收中，测试数据库的 19 个 migration 全部应用且 schema up to date；`pn typecheck`、`pn test`（69 项全部通过）和 `pn build` 均通过。

- 服务器 setup 是长期秘密，必须一次生成、备份并稳定保存；更换 setup 会使现有 OPAQUE credential records 无法继续使用。
- 不得在每次进程启动时重新生成 setup。
- setup 不存入普通业务表或日志；通过 `pnpm auth:opaque:setup:init` 在现有受保护的 auth key 文件中一次性生成并写入 Ristretto255 setup（原子替换、拒绝覆盖已有 setup）；随后运行 `pnpm auth:keys:register` 登记 `OPAQUE_SERVER_SETUP` 元数据。服务端操作通过 `lib/security/opaque-server.ts` 从 KeyProvider 读取 setup，禁止在应用启动时临时生成。
- 未知用户登录所需的 dummy registration record 单独通过 `pnpm auth:opaque:dummy:init` 一次生成；脚本使用现有稳定 setup 和随机临时密码生成 Ristretto255 record，将其写入同一受保护 key file 的 `OPAQUE_DUMMY_RECORD` 项，拒绝覆盖已有记录。随后运行 `pnpm auth:keys:register` 和 `pnpm auth:keys:audit`。dummy record 不是服务器 setup，二者使用不同 key purpose、key id 和算法标识。
- 注册与登录使用固定的协议 identifiers（`calendar.carve-time-client-v1` / `calendar.carve-time`），而不是按账户派生 client identifier。这样 dummy record 可走相同 identifiers 路径；真实用户仍以不可变内部 user id 作为服务端 `userIdentifier`。更改 identifiers 会使此前原型生成的记录失效，因此现有原型记录需重新注册；当前记录尚未启用为生产凭据。
- 浏览器端与服务端必须固定同一 OPAQUE 套件、标识符规则和 Argon2id 参数。本原型已选择 `memory-constrained`（Argon2id memory=2^16 KiB、iterations=3、parallelism=4），注册与未来登录必须使用同一配置；切换参数必须按凭据版本迁移处理。
- `@serenity-kit/opaque@1.1.0` 的本项目调用将 `keyStretching: OPAQUE_KEY_STRETCHING` 传入客户端 `finishRegistration` / `finishLogin`，而不是 `startRegistration` / `startLogin`；服务端不接收该参数。注册与每次登录必须使用相同配置。参数变更应视为 credential 版本迁移，不允许仅更新客户端配置。
- 客户端完成注册/登录后应校验服务端静态公钥与应用配置中的预期值；不能只因 TLS 请求成功就跳过协议层 server key pinning。
- 注册流程必须通过经过认证且具备机密性、完整性的通道（本项目为 HTTPS）。

## 4. 注册与登录消息流

### 注册

1. 浏览器调用 `client.startRegistration({ password })`，得到短期 `clientRegistrationState` 和 `registrationRequest`。
2. 浏览器通过 HTTPS 将 registration request 发送给服务端。
3. 服务端以稳定的 `serverSetup` 和不可变 user identifier 调用 `server.createRegistrationResponse`。
4. 浏览器调用 `client.finishRegistration`，传入固定 `identifiers` 和 `keyStretching: OPAQUE_KEY_STRETCHING`，验证预期 server static public key，并得到 `registrationRecord` 与客户端专有的 `exportKey`。
5. 浏览器将 registration record 发送回服务端；服务端验证 challenge/事务状态后原子写入 credential。
6. 本原型的 registration/start 会额外通过 HTTPS 接收 `currentPassword`，用于重新验证现有 scrypt 凭据；服务端不持久化或记录该密码，也不接收/保存客户端 registration state 或 export key。

### 登录

1. 浏览器调用 `client.startLogin({ password })`，得到短期 `clientLoginState` 和 `startLoginRequest`。
2. 服务端按用户 credential record 调用 `server.startLogin`，返回 login response，并保留短期 `serverLoginState`。
3. 浏览器调用 `client.finishLogin({ clientLoginState, loginResponse, password, identifiers, keyStretching: OPAQUE_KEY_STRETCHING })`。错误密码或认证失败时必须停止，不得向服务端提交 finish message。
4. 浏览器提交 `finishLoginRequest`；服务端调用 `server.finishLogin`。
5. 两端比较测试用派生结果，确认客户端和服务端 `sessionKey` 相同。真实协议中不得将 sessionKey 发送到对端。
6. 应用 Session 使用服务端独立随机 token、HttpOnly Cookie 和 AuthSession 持久化；OPAQUE `sessionKey` 仅作为协议验证结果，不直接用作 Session token。SecureChannel 建立属于后续集成阶段，不能与 OPAQUE 协议本身混淆。

所有短期状态均应有 TTL、一次性消费语义和大小限制；不得把 challenge state 交给客户端作为可自行修改的可信状态。

特别注意：服务端 `server.startLogin` 返回的 `serverLoginState` 是后续 `server.finishLogin` 所需的敏感协议状态。由于两步发生在不同 HTTP 请求中，必须将其保存在服务端受保护的短期存储中（例如加密后写入 PostgreSQL，绑定 user、challenge id 和过期时间），完成后原子消费；不能明文放入客户端 cookie/localStorage、日志，也不能仅依赖单进程内存，否则多实例部署或重启会导致流程不可靠。`clientLoginState` 则只保留在客户端内存中的短期流程状态，完成或取消后尽快丢弃。

`identifiers` 一旦设置，注册 finish、服务端 login start、客户端 login finish 必须使用完全一致的值；它们会被协议绑定。本项目固定 client identifier 为 `calendar.carve-time-client-v1`，server identifier 为 `calendar.carve-time`；真实账户的 `userIdentifier` 使用不可变内部 user id，dummy 路径使用固定 dummy user identifier。

## 5. 旧 scrypt 用户的首次登录迁移

迁移采用显式双阶段，不能在只完成 scrypt 校验后就将账号标记为 OPAQUE：

1. 用户使用现有登录流程提交密码；服务端照常执行 scrypt 校验。
2. 校验成功后，服务端为该 user 建立短期、一次性的 OPAQUE registration challenge。
3. 浏览器使用同一密码完成 OPAQUE registration ceremony。
4. 服务端收到 registration record 后，在事务中检查 challenge 未过期/未消费、用户 credentialVersion 未变化、账号仍处于 LEGACY_SCRYPT。
5. 原子保存 OPAQUE record、OPAQUE key/config version、迁移时间，并把 auth scheme 切换为 OPAQUE。
6. 只有迁移提交成功后，才签发新的认证 Session；若迁移失败，保留原 scrypt credential，用户可重试，不得留下半迁移状态。

并发登录/密码修改/密码重置必须通过行锁或 credentialVersion 条件更新避免旧密码迁移覆盖新凭据。迁移端点必须限流并记录不含秘密的审计事件。

## 6. 账号枚举与未知用户

- 注册、登录和迁移接口不得因 OPAQUE record 是否存在而返回明显不同的响应结构。
- 未知用户登录需要按 RFC/库推荐方式提供 dummy credential path，且不得为未知用户创建可被后续确认的持久账号。
- 统一响应并不能自动保证恒定时间；需测量并避免明显的数据库/协议分支差异。
- 对 OPAQUE 注册接口的账户存在性判断必须放在服务器端；不要将内部 user id 或 credential record 泄露给未认证客户端。

## 7. 第一阶段验收门槛

必须全部通过后才考虑接入业务登录：

- [x] 用户已通过浏览器注册原型验证 WASM 加载及浏览器 client / Next.js Node.js registration API 互操作；Next.js production build 通过。
- [x] 浏览器注册 -> Node.js server response -> 浏览器 finish registration -> Node.js registration/finish -> PostgreSQL 保存记录的注册互操作路径已由用户本地验证。
- [ ] 登录页 `AuthForm` 已接入浏览器 OPAQUE client flow（start、finish、公钥 pin 校验和服务端 finish）；真实浏览器自动化端到端验收仍未完成。
- [x] Node.js OPAQUE client/server 协议测试验证双方 `sessionKey` 字节级相同，错误密码不产生客户端登录结果。
- [ ] 浏览器实际运行时与 Node.js 服务端之间的跨运行时 `sessionKey` 一致性仍待浏览器端到端验收。
- [ ] 篡改任一消息、错误 user identifier、错误 server setup、公钥不匹配均失败。
- [ ] 对缺字段、错误类型、超长 Base64、畸形编码和未知 `keyStretching` 配置进行边界/模糊测试；服务端入口先用 Zod 对每个字段的类型、长度、编码和允许值做严格校验，绝不把未经校验的 request body 直接传给 WASM。
- [ ] SDK `1.1.0` 畸形输入压力测试曾在 `client.finishRegistration` 后的同进程恢复握手中触发 WASM `memory access out of bounds`；按用户决定暂停复测，等待正式 `1.1.1` 发布并完成包完整性、provenance 和上游修复对应关系核验后再恢复。
- [ ] 注册和登录短期 state 一次性消费；并发重复提交仅一个成功。
- [ ] 未知用户与已注册用户登录响应不泄露账号状态。
- [ ] 已新增 HTTP 回归：登录 start 后重启 Next.js，再用原 challenge 完成登录，以验证加密 `serverLoginState` 和稳定 setup 的跨进程连续性；待本地执行验收。
- [ ] 对已选 memory-constrained Argon2id 参数测量桌面浏览器、移动设备的时间和内存；生产启用前仍须完成安全评估与全部验收。
- [ ] （未来升级时）`@serenity-kit/opaque` 依赖、许可证、WASM 构建产物和上游安全报告经过审查；核对 npm dist-tag、精确版本 tarball integrity、provenance/source commit，并确认包含修复 WASM 泄漏的上游提交 `d0db6d485fdd4f391ad10eccc8fb090c36c4c571`。
- [x] 本轮本地验收：测试数据库 19 个 migration 全部应用、`prisma migrate status` 显示 up to date、`pn typecheck` 通过、`pn test` 69/69 通过、`pn build` 通过。

## 8. 当前结论

当前统一按 Ristretto255 套件、`@serenity-kit/opaque@1.1.0` 和 `memory-constrained` Argon2id profile 推进原型；不安装 `@serenity-kit/opaque-p256`。已知 WASM 畸形参数风险通过严格输入校验、请求限额和限流降低暴露面，但尚未消除。修复版本发布后只升级 `@serenity-kit/opaque` 并执行第 2 节的升级验收。固定 identifiers 在注册 finish、服务端 login start 和客户端 login finish 中保持一致。当前已加入 setup 与 dummy record 的受保护密钥初始化、KeyProvider 和 registry 支持，四个 guarded HTTP endpoints，以及 Node.js client/server 协议一致性与 dummy-password 失败测试；账户页浏览器注册原型已验证 client start/finish 与 Node.js registration response/record 保存路径，并校验 server static public key pin。登录页也已接入独立的浏览器 OPAQUE 登录原型入口：浏览器完成 client start/finish、公钥 pin 校验后才提交 finish message，服务端仅签发独立随机应用 Session；该入口仅在显式启用原型开关时显示。**本地最新回归验收仍以用户已提供的结果为准。** 生产登录继续使用现有 scrypt 流程；注册原型不会自动迁移凭据，只有 `authScheme=OPAQUE` 的隔离测试账号可走 OPAQUE 登录原型。真实浏览器自动化端到端验收、账号迁移、WASM 畸形输入压力和 Argon2id 性能验收仍未完成。


## 服务端登录状态持久化（原型基础设施）

为避免把 OPAQUE 的 `serverLoginState` 放在进程内存、cookie 或客户端存储中，原型新增 PostgreSQL 表 `OpaqueLoginState` 与 `lib/security/opaque-login-state.ts`：

- 状态使用随机 256-bit DEK + AES-256-GCM 加密；DEK 由现有 KeyProvider 的活动 KEK 包装，密文、nonce、tag 和 wrapped-DEK 一并持久化。
- AAD 绑定随机 state id 与 user id，wrapped-DEK 的 KeyProvider context 也绑定相同身份。
- 默认 TTL 为 5 分钟，可配置范围限制在 10 秒至 10 分钟；协议状态大小上限 16 KiB。
- 同一用户的新登录 start 会在事务内替换旧的未消费状态，避免匿名调用者占用唯一待处理状态槽位并阻断账号所有者登录；部分唯一索引仍保证每个用户最多一个未消费状态。
- 完成登录时通过单条 PostgreSQL 条件 UPDATE 原子 claim；过期、未知、用户不匹配或已消费的状态均返回空结果。解密失败时状态仍保持已消费，避免重放。
- 部分唯一索引限制每个用户最多一个未消费状态，防止并发 login-start 无限积累状态；插入前清理该用户过期状态，较旧的已消费状态保留最多约 24 小时。
- 删除用户时通过外键级联删除状态记录。状态明文和 DEK 在操作结束时尽力清零；JavaScript/WASM 内部副本无法保证完全擦除。

当前已建立持久化模型、迁移和加密/一次性消费 helper，并新增 `tests/opaque-login-state.integration.test.ts` 覆盖密文存储、身份绑定、过期、新登录挑战替换旧待处理状态、单用户待处理状态限制、并发原子消费和密文篡改后的不可重放行为；该集成测试已在本轮 69 项通过的本地测试中执行。四个 guarded HTTP route handlers 已接入该状态存储；浏览器登录端到端互操作仍未完成。后续测试仍需覆盖唯一索引冲突、路由重放/失败路径和端到端 Session，不得把原始错误或协议状态写入日志。


## OPAQUE 注册与登录 HTTP 原型（默认关闭）

已新增以下 Node.js Route Handler：

- `POST /api/auth/opaque/registration/start`
- `POST /api/auth/opaque/registration/finish`
- `POST /api/auth/opaque/login/start`
- `POST /api/auth/opaque/login/finish`

注册端点要求已有有效的 `calendar_auth` Session，并分别使用 IP 与用户维度限流。registration/start 还要求用户再次提交当前 scrypt 密码并由服务端重新验证；registration/finish 原子消费 PostgreSQL challenge，绑定用户和 credentialVersion，5 分钟过期；每个用户最多一个待处理挑战。密码修改和密码重置会递增 credentialVersion，使并发中的旧挑战失效。注册记录暂存到 `UserCredential.opaqueRecord`，key id 为 `opaque-ristretto255-v1`；`authScheme` 仍保持 `LEGACY_SCRYPT`，不设置 `migratedAt`，不清除旧 scrypt hash，也不改变现有登录路径。

登录 start 对真实 OPAQUE 凭据调用 `server.startLogin`，并将 `serverLoginState` 通过现有 AES-256-GCM + wrapped DEK 机制加密持久化；状态载荷绑定 credentialVersion。对未知用户、LEGACY_SCRYPT 用户或无效 OPAQUE record，使用受保护 key file 中固定 dummy record，并使用固定 dummy user identifier 执行相同的 OPAQUE start 路径；响应字段结构一致，但不为这些路径持久化可成功消费的状态。finish 只接受真实 OPAQUE 账户的有效、未消费状态，校验 credentialVersion 后调用 `server.finishLogin`。

应用 Session 使用独立随机 token 创建，不把 OPAQUE `sessionKey` 用作 Cookie、Session token 或数据库字段。Session 创建时在 User 行锁内再次检查 `authScheme`、OPAQUE key id 和 credentialVersion，避免凭据变更与签发会话竞态。

注册与登录使用固定协议 identifiers（`calendar.carve-time-client-v1` / `calendar.carve-time`），而不是按账户派生 client identifier。真实用户仍以不可变内部 user id 作为服务端 `userIdentifier`；dummy record 使用固定 dummy user identifier。更改 identifiers 会使此前原型生成的记录失效，因此旧原型记录需重新注册；这些记录尚未启用为生产凭据。

所有端点均使用流式请求体大小限制、严格 Zod schema、Base64 校验和 IP/用户限流。此类校验仅缩小 WASM 攻击面，不消除 `1.1.0` 已知缺陷。

**默认安全状态：** 所有四个端点只有在显式设置 `OPAQUE_PROTOTYPE_ENABLED=true` 时才会开放；默认返回 404。现有 LEGACY_SCRYPT 登录接口保持不变。当前已提供账户页浏览器注册原型，使用 `memory-constrained` 参数并校验静态服务端公钥 pin；但真实凭据切换、浏览器登录端到端互操作、生产迁移编排和 WASM 畸形输入压力验收仍未完成，因此不要在生产环境启用该开关。

## 浏览器注册互操作原型（已选 memory-constrained）

原型统一使用 `OPAQUE_KEY_STRETCHING = "memory-constrained"`，即 Argon2id memory=2^16 KiB（64 MiB）、iterations=3、parallelism=4。当前 SDK 集成在客户端 `finishRegistration` / `finishLogin` 调用中传入该参数；注册和登录必须保持完全一致，已有记录不能通过简单修改客户端配置切换到另一组参数。

### 服务端静态公钥 pin

OPAQUE server static public key 是公开验证材料，不是 server setup 私钥。初始化脚本会打印该公钥：首次运行时在安全保存 setup 后打印；若 setup 已存在，重复运行只从现有 setup 派生并打印公钥，不会重新生成、覆盖或轮换 setup。

```bash
pnpm auth:opaque:setup:init
```

将输出的公钥原样写入 `.env` 的 `NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY`，然后重启 Next.js 开发服务器或重新构建浏览器 bundle。该值会进入客户端构建产物，因此只允许放公钥，绝不能放 server setup 或其他秘密。客户端会将 `finishRegistration` 返回的 `serverStaticPublicKey` 与该构建时 pin 做精确比较；不匹配或未配置时停止提交 registration record。不能把同一个 HTTP 响应动态返回的公钥直接当成 pin。

### 本地运行步骤

1. 按项目现有方式初始化受保护的 auth key file，执行 `pnpm auth:opaque:setup:init`。若此前已经初始化过 OPAQUE setup，可安全重复执行该命令来重新导出公钥 pin；不会轮换 setup。
2. 复制命令输出的 server public key 到 `.env` 的 `NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY`。
3. 执行 `pnpm auth:keys:register`；如需测试 login dummy 路径，再按原有流程初始化 dummy record 并执行 registry audit。
4. 仅在本地隔离环境将 `OPAQUE_PROTOTYPE_ENABLED=true`，重启 `pnpm dev`。不要在生产环境设置此开关。
5. 登录后打开 `/account`，在“OPAQUE 注册互操作原型”区域输入当前密码并提交。
6. 浏览器执行 OPAQUE client start，服务端 Node.js route 生成 registration response，浏览器执行 finish 并校验静态公钥 pin，最后将 registration record 提交到 PostgreSQL。
7. 成功后账号仍保持 `authScheme=LEGACY_SCRYPT`，scrypt hash 和现有登录流程均不变。每个账号只允许保存一份原型 registration record；start 阶段发现已有 record/key id 时返回 409，finish 阶段再次检查并通过 `opaqueRecord IS NULL AND opaqueKeyId IS NULL` 条件更新防止并发覆盖。重复注册不会替换既有记录；如需重新做协议测试，应使用隔离测试账号/数据库，不要直接覆盖或删除生产记录。

**重要隐私边界：** 这是现有 scrypt 账号的重新验证式注册原型。为了证明当前登录用户确实掌握旧凭据，浏览器还会把当前密码作为 `currentPassword` 通过 HTTPS 发给 registration/start，服务端使用既有 scrypt hash 再验证一次。因此本阶段并不等同于“服务端从未接触密码”的完整 OPAQUE 登录体验；OPAQUE 的 registration request/response 和 registration record 仍按协议流转，客户端短期 state 仅保留在当前函数内存中，不写入 localStorage/sessionStorage。正式迁移应设计为经现有登录验证后的短时一次性授权，避免把本原型端点直接用于生产。

浏览器登录原型已接入登录页，但仅适用于 `authScheme=OPAQUE` 的账号。当前浏览器注册流程仍故意不把 `authScheme` 改成 `OPAQUE`，因此注册记录保存成功后，账号仍使用现有 scrypt 登录；如需验证 OPAQUE 登录，应使用 `pnpm auth:opaque:test-account` 在隔离测试数据库创建专用账号。该浏览器登录代码尚需真实浏览器端到端验收，不代表已具备生产登录能力。

### 浏览器发起 OPAQUE 恢复请求

当 `OPAQUE_PROTOTYPE_ENABLED=true` 时，`/forgot-password` 页面会额外显示“发送 OPAQUE 账号恢复邮件”入口；它调用专用 `/api/auth/opaque/recovery/start`，不复用传统 scrypt 密码重置接口。原型开关关闭时，该入口不渲染，专用 API 返回 404。

### 隔离恢复流程的真实邮箱测试账号

`pnpm auth:opaque:test-account` 默认只接受 `@example.invalid` 邮箱；如未指定 `OPAQUE_TEST_EMAIL`，会自动生成该保留域名下的随机地址。只有显式设置 `OPAQUE_TEST_ALLOW_EXTERNAL_EMAIL=true` 才允许指定真实邮箱，并且必须同时显式提供 `OPAQUE_TEST_EMAIL`。该开关只放宽测试账号邮箱校验，不放宽数据库保护：脚本仍要求 `DATABASE_URL` 与 `AUTH_PERSISTENCE_TEST_DATABASE_URL` 完全一致、数据库名为本机 `calendar_auth_test`，并要求已有 `AUTH_KEY_FILE`。真实邮箱必须是操作者本人控制的测试邮箱；不要使用他人邮箱或生产账号地址。


数据库完整性：新增 migration 为 `UserCredential.opaqueRecord` 与 `opaqueKeyId` 添加 CHECK constraint，要求两者同时为空或同时非空。

## OPAQUE 登录客户端与服务端重启回归（新增待运行）

登录页 `AuthForm` 已包含显式的“使用 OPAQUE 原型登录”按钮，仅在 `OPAQUE_PROTOTYPE_ENABLED=true` 时显示。浏览器端在内存中执行 `client.startLogin` / `client.finishLogin`，检查固定 identifiers、Argon2id 配置和构建时 server public key pin；只有客户端协议验证成功后才向 `/api/auth/opaque/login/finish` 提交 `finishLoginRequest`。`sessionKey` 不发送给服务端、不写入浏览器存储；服务端签发独立随机 HttpOnly 应用 Session。

新增的 HTTP 集成回归覆盖两项边界：
- 错误密码时，客户端 OPAQUE finish 不产生有效结果，因此不提交 finish message，也不创建应用 Session；随后正确的 start 会替换该账号先前未消费的挑战。
- 正确登录 start 后停止 Next.js 进程，再用相同 PostgreSQL 测试库和受保护 key file 启动新进程；原 challenge 仍应可完成，验证服务端加密状态没有依赖单进程内存。

上述测试已提交，**等待用户在隔离测试数据库环境本地执行**。它使用 Node.js SDK client 调用真实 Next.js HTTP routes，不等同于真实浏览器自动化测试；后者仍需单独验收。

## 畸形输入压力测试（隔离子进程）

运行 `pnpm auth:opaque:stress` 可启动独立 Node.js 子进程，对以下 7 个 OPAQUE API 入口分别执行 5,000 次畸形参数调用（共 35,000 次）：

- 客户端：`startRegistration`、`startLogin`、`finishRegistration`、`finishLogin`
- 服务端：`createRegistrationResponse`、`startLogin`、`finishLogin`

测试不连接 PostgreSQL，不读取或修改 `AUTH_KEY_FILE`，在内存中临时生成 server setup 和测试凭据。父进程设置 10 分钟超时；子进程限制 V8 heap，并在批次间监测 RSS，超过 1 GiB 或相对基线增长超过 512 MiB 时失败。任何子进程崩溃、超时、异常未捕获或畸形输入被接受都会返回非零退出码。

每个 API 入口现在分别运行在独立 Node.js 子进程中：每个子进程只对一个入口执行 5,000 次畸形调用，然后在**同一个子进程、同一个已初始化 WASM runtime** 中重新完成一次合法注册和登录，并比较双方 sessionKey。对 `client.finishRegistration` 和 `client.finishLogin`，每次迭代都会创建新的 client ceremony state，避免重复消费同一份握手状态造成测试干扰。这样既检查单个入口的运行时恢复能力，也避免一个入口的异常状态污染其他入口的诊断结果。七个子进程依次执行，总计仍为 35,000 次畸形调用。该恢复握手通过不等同于证明 WASM 不存在内存泄漏，也不替代上游修复版本审查。

**已观察到的失败（2026-12-18，SDK `@serenity-kit/opaque@1.1.0`，Node.js 22.12.0）：** 用户首次运行旧版合并进程压力测试时，七个入口各 5,000 次调用均捕获异常，但随后同一 WASM runtime 的合法恢复握手触发 `RuntimeError: memory access out of bounds`，调用栈包含 `panic_already_borrowed`、`__externref_table_alloc` 和 `startClientRegistration`。这说明“畸形输入抛出异常”本身不足以证明 runtime 健康。当前将每个入口拆分到独立子进程以定位触发来源。随后审查发现，旧版 `client.finishRegistration` / `client.finishLogin` 测试在 5,000 次迭代中重复传入同一份 client ceremony state；这会让测试重复消费同一握手状态，属于测试设计缺陷，不能据此单独归因于 SDK/WASM。现已改为每次迭代创建新状态，并保留同进程合法恢复握手；用户需重新运行以判断修正后的结果。在新结果出现前，不能宣称压力测试通过。

执行前无需设置 `DATABASE_URL`；建议显式确认当前没有覆盖数据库环境变量：

```bash
unset DATABASE_URL
pnpm auth:opaque:stress
```

本测试是针对固定畸形输入语料的重复压力回归，不是覆盖率导向的通用 fuzzing，也不证明已知 WASM 缺陷已修复。若进程异常退出或超过内存/时间限制，应保留完整终端输出并停止进一步扩大请求量。


## 2026-12-18 最新压力复测与上游根因确认（HEAD `fec58c067b3576f53140667eb0a8d8b2ceaf55d5`）

用户在最新 HEAD 实际执行 `pn typecheck`：通过；随后在 `unset DATABASE_URL` 环境下执行 `pnpm auth:opaque:stress`，结果如下：

- `client.startRegistration`：5,000 次异常全部捕获，合法恢复握手通过，RSS 163,565,568 bytes。
- `client.startLogin`：5,000 次异常全部捕获，合法恢复握手通过，RSS 162,971,648 bytes。
- `client.finishRegistration`：5,000 次异常全部捕获后，在下一次创建新的 registration state 时，WASM 触发 `RuntimeError: memory access out of bounds`；栈包含 `panic_already_borrowed`、`__externref_table_alloc` 和 `startClientRegistration`。该入口恢复握手失败，父进程以 exit 1 结束，因此本轮压力测试**失败**。其余 4 个入口尚未执行，不能推断它们通过或失败。

### 根因已与上游修复提交对应

进一步检查上游 `serenity-kit/opaque` 的提交 `d0db6d485fdd4f391ad10eccc8fb090c36c4c571`（2026-10-23，PR #190，标题 *Pass params across the WASM boundary as tsify::Ts*）后，发现其提交说明精确描述了本次现象：旧版 `tsify` 的 `from_wasm_abi` 在 WASM 参数边界执行 Serde 反序列化；当参数形状错误时，`wasm_bindgen::throw_str` 抛出的 JS 异常会越过 Rust 栈帧，导致析构函数未运行、栈指针未恢复，反复调用约 3,000–5,500 次后实例以 `memory access out of bounds` 失效。该提交将所有 client/server API 参数改为 `Ts<T>`，并在函数体内通过 `from_ts(params)` 反序列化，使错误以正常 `Result::Err` 返回、析构流程得以执行；同时增加 20,000 次错误调用后再执行合法调用的回归测试。上游当前 `main` 的 `src/lib.rs` 已包含这一实现和对应注释。

这与本项目当前观察到的 5,000 次错误参数调用、之后在同一 WASM runtime 中出现内存越界的次数范围及症状高度吻合。**目前可将问题定位为当前锁定 SDK 构建所使用的 WASM 参数反序列化边界缺陷；不能把它归因于复用 ceremony state。** 每轮 fresh state 的修正仍然正确，但并未修复 SDK 边界问题。

上游修复提交：<https://github.com/serenity-kit/opaque/commit/d0db6d485fdd4f391ad10eccc8fb090c36c4c571>
上游修复源文件：<https://github.com/serenity-kit/opaque/blob/main/src/lib.rs>

截至本次记录，npm 上 `@serenity-kit/opaque` 的 latest 仍为 `1.1.0`，尚未发现包含该修复的正式 npm 发布版本。因此不要只因上游 main 已修复就假设当前安装包包含修复，也不要在本 PR 中直接依赖未发布的 git commit。需要等待并核验正式发布包（包括 tarball integrity / provenance / 对应 source commit），再升级并重跑全部协议、HTTP、浏览器及畸形输入回归。

### 验收与运行边界

- `pn typecheck`：用户在 HEAD `fec58c0` 验收通过。
- `pnpm auth:opaque:stress`：**失败**；已确认的失败入口为 `client.finishRegistration`。脚本在第 3 个入口退出，剩余入口未运行。
- 压力测试没有设置或连接数据库，不读取或修改 `AUTH_KEY_FILE`；此次故障不涉及 PostgreSQL 或应用密钥。
- 在含有该修复的正式依赖版本发布并通过回归之前，不能把 OPAQUE 原型视为可部署认证实现；生产环境继续禁止设置 `OPAQUE_PROTOTYPE_ENABLED=true`。


## 上游 1.1.1 修复版本发布状态复核（2026-12-18）

继续核验上游 GitHub 后，确认修复已经进入上游 main，且上游随后有版本化提交 `e7b7664bcd0ad80453a4fa256b08f7f67791f949`（PR #191，Version Packages）：

- 上游 `build/ristretto/package.json` 已将 `@serenity-kit/opaque` 版本标记为 `1.1.1`。
- 上游 `build/ristretto/CHANGELOG.md` 的 1.1.1 patch changes 明确列出 PR #190 / commit `d0db6d4` 的畸形参数 WASM 内存泄漏修复。
- 但截至本次复核，npm 页面仍显示 latest / 最新发布为 `1.1.0`；尚无可验证的 npm 1.1.1 发布包。因此 **1.1.1 当前只能确认是上游仓库准备好的版本变更，不能视为已发布可安装依赖**。
- 上游仓库的 `build/ristretto` 目录只提交了 package.json 与 CHANGELOG 等元数据；生成的 `cjs/index.js`、`esm/index.js`、声明文件及内嵌 WASM 构建产物并未作为完整可安装包提交。因此不能简单把依赖改为 GitHub commit / git URL 就得到可用、可审计的 npm 包；从源码构建还需要 Rust、wasm32 target、wasm-bindgen CLI 及完整构建链。

验证来源：上游 PR #190（<https://github.com/serenity-kit/opaque/pull/190>）、版本提交 #191（<https://github.com/serenity-kit/opaque/commit/e7b7664bcd0ad80453a4fa256b08f7f67791f949>）、1.1.1 changelog（<https://github.com/serenity-kit/opaque/blob/e7b7664bcd0ad80453a4fa256b08f7f67791f949/build/ristretto/CHANGELOG.md>）、npm package page（<https://www.npmjs.com/package/@serenity-kit/opaque>）。

### 接入决策

- 保持当前正式依赖精确锁定 `@serenity-kit/opaque@1.1.0`，不修改 lockfile，不接入未发布源码构建。
- 不在本 PR 的主功能分支引入未经本项目独立构建、完整性核验及测试的第三方 WASM 二进制。
- 待 npm 1.1.1 正式发布后，先核验 registry dist-tags、版本元数据、tarball integrity、发布 provenance、包内 WASM 与上游修复提交的对应关系，再在隔离分支升级。
- 升级分支必须先运行当前 7 个 API 入口各 5,000 次的畸形参数压力测试及合法恢复握手，再运行协议测试、普通测试、HTTP 集成测试、typecheck、production build 和真实浏览器登录回归。

**当前状态仍为阻断项：** 1.1.0 的压力测试已由用户实测失败。即使 npm 发布 1.1.1，也必须由本项目实际跑完上述回归后才能重新评估，不因版本号或上游 changelog 自动解除风险。


## 项目 HTTP 输入边界复核（2026-12-18）

针对上游缺陷的可触发条件，进一步逐一检查本项目四个 OPAQUE HTTP routes：

- login/start：请求体先经 12 KiB 限制、严格 JSON 读取及 strict Zod schema；`email`、`startLoginRequest` 必须是字符串，后者还需 canonical Base64 校验。调用 SDK 时构造固定对象，不把原始 request body 传入 SDK。
- login/finish：同样先做请求体限制和 strict Zod schema；`challengeId` 必须为 UUID，`finishLoginRequest` 必须为 canonical Base64 字符串。SDK `server.finishLogin` 收到的是固定字段对象，`serverLoginState` 来自已消费的服务端持久化状态，不来自客户端 JSON。
- registration/start：先验证 Session、请求体大小和 strict Zod schema；`currentPassword` 与 `registrationRequest` 都必须是字符串，registrationRequest 还要通过 canonical Base64 校验。SDK 收到由服务端构造的固定对象。
- registration/finish：请求体先经大小限制和 strict Zod schema；challenge ID 必须是 UUID，registrationRecord 必须是 canonical Base64 字符串。此 route 不直接调用 OPAQUE SDK。

因此，按当前代码路径，外部 HTTP 请求不能直接把 `null`、数字、数组或缺失字段等错误形状透传给 SDK 参数反序列化边界；Zod 会在调用 SDK 之前拒绝。合法字符串但协议内容无效的消息，则在 SDK 函数体的 Base64 / protocol decode 阶段处理，与本次 `from_wasm_abi` 参数形状反序列化缺陷不是同一条路径。

这只是对当前 routes 的代码审查结论，不是对所有未来调用点的保证，也不证明 SDK 无风险：浏览器代码、内部脚本或未来新增 route 若把未验证的对象传给 SDK，仍可能触发旧版缺陷。保持严格 schema、禁止将原始 JSON 对象 spread/透传给 SDK，并尽快升级到经过核验的修复版本仍是必要措施。由于 OPAQUE endpoints 默认关闭，生产环境继续保持关闭。


## HTTP 参数形状拒绝回归测试（2026-12-18，新增待运行）

在真实 Next.js HTTP 集成测试中新增 12 个畸形请求体用例：login/start 与 login/finish 各覆盖 JSON 顶层 null、数字、数组、必填字段为 null、缺少必填字段、额外未知字段。所有用例预期在 Zod schema 层返回 422；这些用例使用隔离 HTTP 测试服务，不进入数据库查找或 OPAQUE SDK 调用路径。

该测试补强当前 route 的输入边界证据，但尚未由用户本地执行。待隔离测试数据库环境下运行 `OPAQUE_HTTP_TEST_ENABLED=true pn test`，确认新增用例与既有成功登录、Cookie、并发消费、重放、篡改消息、credentialVersion 测试一并通过。此项不替代对 SDK 修复版本的升级和畸形输入压力测试。


## 用户本地回归验收（2026-12-18，HEAD `d7035c0ec6234d78a43f4aeaa5c86e44ac15ea45`）

用户在本地完成以下验收：

- [x] `pn typecheck`：通过（Prisma Client 7.10.1 生成成功，TypeScript 无错误）。
- [x] 普通 `pn test`：75 项中 74 通过、0 失败、1 项按设计跳过；OPAQUE HTTP 测试因未设置显式开关而跳过。
- [x] `OPAQUE_HTTP_TEST_ENABLED=true pn test`：75/75 通过，0 失败、0 跳过；真实 HTTP 集成测试执行并通过，覆盖有效单次 challenge 的 Cookie 签发、并发/重放拒绝、篡改消息、credentialVersion 变化、未知用户 dummy 路径，以及新增的 12 个畸形 JSON 参数形状拒绝场景。
- [x] 两轮测试使用隔离的 `AUTH_PERSISTENCE_TEST_DATABASE_URL`；第二轮前已取消 `DATABASE_URL`，测试完成后再次执行 `unset DATABASE_URL`。没有执行数据库 reset，也没有修改正式密钥文件。
- [ ] 本轮未提供 `pn build` 结果，故不更新 build 验收状态。
- [ ] SDK 1.1.0 的畸形输入 WASM 压力测试仍未通过（此前在 `client.finishRegistration` 入口后恢复握手触发 memory access out of bounds）；本轮回归测试通过不改变这一结论。

**解释：** 当前 HTTP routes 的 strict Zod 输入校验回归通过，说明新增的错误 JSON 形状在进入 SDK 前被拒绝；这并不修复或证明 SDK WASM 参数边界安全。生产环境继续保持 `OPAQUE_PROTOTYPE_ENABLED=false`，PR 继续 Draft。


## 畸形输入压力测试暂停安排（用户确认，2026-12-18）

用户明确决定：暂时搁置当前 SDK 1.1.0 的畸形输入压力测试，等待 `@serenity-kit/opaque@1.1.1` 正式发布后再执行。

- 当前 1.1.0 的失败结果和上游根因记录保留，不删除、不改写为通过。
- 1.1.1 发布前不再要求用户重复运行 `pnpm auth:opaque:stress`，也不在 1.1.0 上反复尝试相同压力测试。
- 不修改依赖版本、不接入未发布 Git 源码或自建 WASM 包。
- 1.1.1 发布后先核验 npm dist-tag、版本元数据、tarball integrity / provenance，以及包内 WASM 与上游修复 commit `d0db6d485fdd4f391ad10eccc8fb090c36c4c571` 的对应关系；确认后在隔离分支升级，再恢复 7 个入口压力与合法恢复握手回归。
- 压力测试脚本保留在仓库，作为 1.1.1 发布后的验收工具，不作为当前日常测试门槛。

**此暂停仅针对 OPAQUE SDK 畸形输入压力测试。** 其他独立认证、安全、文档和工程工作继续推进。生产环境仍保持 `OPAQUE_PROTOTYPE_ENABLED=false`；本 PR 继续 Draft。


## 用户本地回归验收（2026-12-18，最新 HTTP 回归）

用户在当前分支完成以下本地验收：

- [x] `pn typecheck`：通过，Prisma Client 7.10.1 生成成功，TypeScript 无错误。
- [x] 普通 `pn test`：76 项中 75 通过、0 失败、1 项按设计跳过；OPAQUE HTTP 集成测试因未设置显式开关而跳过。
- [x] `OPAQUE_HTTP_TEST_ENABLED=true pn test`：76/76 通过，0 失败、0 跳过；OPAQUE HTTP 集成测试实际执行并通过。
- [x] HTTP 回归包括错误密码路径不创建应用 Session，以及 Next.js 服务进程重启后继续完成原登录 challenge；同时覆盖已有有效 challenge、Cookie 签发和一次性消费路径。
- [x] 两轮测试使用 `AUTH_PERSISTENCE_TEST_DATABASE_URL` 指向的隔离测试数据库；测试完成后执行 `unset DATABASE_URL`。未执行数据库 reset，未修改正式密钥文件。
- [ ] 本轮未提供 `pn build` 结果，因此不更新 build 验收状态。
- [ ] 本轮没有执行真实浏览器自动化端到端测试；Node.js SDK client 调用真实 Next.js HTTP routes 的集成测试不能替代浏览器运行时验收。
- [ ] OPAQUE SDK 1.1.0 畸形输入压力测试仍按用户决定暂停，既有失败记录保持不变；等待正式 1.1.1 发布并完成包完整性与上游修复对应关系核验后再恢复。

**结论：** 当前代码的类型检查、普通测试和启用 OPAQUE HTTP 集成测试均通过。此结果不改变 SDK 1.1.0 已知 WASM 风险及压力测试暂停结论，也不代表 OPAQUE 已具备生产部署条件。生产环境继续保持 `OPAQUE_PROTOTYPE_ENABLED=false`；PR 继续保持 Draft、Open、未合并。


## 用户本地生产构建验收（2026-12-18，HEAD `885c53db44b874af5fe931bb1189282b44a78e13`）

- [x] 用户执行 `pn build`，Prisma Client 7.10.1 生成成功。
- [x] Next.js 16.4.6 production build 编译成功，TypeScript 检查通过，19/19 静态页面生成成功。
- [x] 构建输出包含日历、后台管理、账户、常规认证及 OPAQUE prototype API 路由。
- [x] 构建期间出现 Turbopack 提示：仓库上级目录的 `/Users/leon/workspace/package-lock.json` 被忽略，因为它位于 Git 仓库外。该提示未影响构建结果；本次不为消除提示而修改 Turbopack root。
- [ ] 本轮未执行真实浏览器登录端到端验收。
- [ ] OPAQUE 1.1.0 畸形输入压力测试继续按用户决定暂停；生产环境继续保持 `OPAQUE_PROTOTYPE_ENABLED=false`。

**结论：** 当前 HEAD 的 typecheck、普通测试、启用 OPAQUE HTTP 集成测试及 production build 均已由用户本地验证通过。此结论不解除 OPAQUE SDK 1.1.0 已知 WASM 风险，也不构成生产启用许可。
