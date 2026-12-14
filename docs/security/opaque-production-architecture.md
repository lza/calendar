# OPAQUE 与登录后 API 应用层加密：生产架构设计

> 状态：评审稿。关联预研：[Draft PR #69](https://github.com/lza/calendar/pull/69)。
> 本文仅定义目标架构和实施路线，不启用 OPAQUE，不修改正式认证、Prisma Schema 或业务 API。

## 1. 目标与已确认决策

| 主题 | 决策 |
|---|---|
| 页面刷新后的通道恢复 | 设备级密钥恢复；刷新后重新协商新通道 |
| 应用层加密范围 | 所有需要登录的业务 API |
| 旧账号迁移 | 首次成功登录时自动迁移 |
| 浏览器验证范围 | Chrome 优先；目前只把 Chrome 作为已实测浏览器 |
| 传输安全 | 始终使用 HTTPS/TLS；应用层加密不能替代 TLS |

目标是让浏览器与服务端通过 OPAQUE 完成密码认证，登录后通过双向独立的 AES-256-GCM 通道传输所有业务 API；设备私钥保存在 IndexedDB 的不可导出 CryptoKey 中，刷新后通过有效 Session 和设备签名恢复新通道；支持多标签页、多实例、撤销、密码修改/重置和旧用户迁移。

**安全边界：这不是端到端加密。** 服务端必须解密业务数据才能执行日历业务，因此服务器、数据库访问层和运维权限仍处于信任边界。它不能抵御已控制页面源站的 XSS、恶意浏览器扩展或被攻陷的终端。TLS、HttpOnly Cookie、CSRF/Origin、CSP、限流、RBAC、资源级授权、审计和备份仍然必需。

预研中的 @serenity-kit/opaque@1.1.0 仍是候选实现，不视为已选定的生产依赖；需完成维护状态、依赖树、协议参数、安全审查和目标环境性能评估。

## 2. 总体架构

~~~text
Browser (HTTPS)
  Login UI -> OPAQUE client -> Auth / OPAQUE endpoints
  IndexedDB -> non-extractable device signing key
  Business UI -> Secure API Client
                  -> encrypt inner business request
                  -> POST /api/secure
                           |
                           v
Application Server
  Auth / OPAQUE service
  Session + Device + Challenge service
  Secure API gateway
    Session / Origin / CSRF / channel validation
    atomic replay validation
    decrypt + strict envelope validation
    allowlisted internal service dispatcher
    existing RBAC / ownership / Zod validation
    encrypt response
  PostgreSQL: credentials, sessions, devices, challenges,
              channel metadata, migration state, audit
  KeyProvider: FileKeyProvider（首期）或 KMS/HSM Provider；托管 OPAQUE setup、签名私钥和 wrapping KEKs
  Optional Redis: atomic replay coordination/cache
~~~

**/api/secure 不是通用 HTTP 代理。** 它只能将解密后的 method + canonical path 映射到明确登记的内部业务 handler/service。禁止接收任意 URL 后由服务端 fetch，避免 SSRF、路径混淆和绕过授权。

## 3. 密钥层次与用途隔离

| 材料 | 用途 | 持久化规则 |
|---|---|---|
| OPAQUE server setup material | OPAQUE 服务端运算 | 通过 KeyProvider 托管、版本化；首期可用服务器独立密钥文件保护 |
| OPAQUE registration record | 用户注册状态 | 数据库保存；不保存明文密码 |
| OPAQUE session_key | 当前认证会话的派生输入 | 仅内存短暂使用；不写日志或数据库 |
| OPAQUE export_key | 独立应用用途（如未来需要） | 与 session_key 分离；本方案不依赖它恢复通道 |
| Device signing private key | 设备恢复签名 | IndexedDB 保存不可导出的 CryptoKey |
| Device signing public key | 设备身份验证 | 数据库保存并绑定 userId、状态和生命周期 |
| Ephemeral ECDH private key | 单次恢复握手 | 仅内存；完成后销毁 |
| Traffic keys | SecureChannel 双向加密 | 客户端仅内存；服务端多实例场景以 KMS KEK 包装后短期保存 |
| Server signing private key | 签署恢复握手 | 通过 KeyProvider 托管；首期可由服务器独立密钥文件提供，禁止进入源码或镜像 |
| Server signing public key | 浏览器验证服务端身份 | 随可信前端发布并 pin；轮换必须有可信迁移链 |

从握手共享秘密使用 HKDF-SHA-256 派生不同方向的 client_to_server_key 和 server_to_client_key，使用不同 context label。AES-256-GCM 使用 96-bit nonce；同一密钥下 nonce 绝不重复。nonce 前缀与 sequence 的组合必须保证并发原子分配，并在序号上限前轮换通道。

AAD 至少绑定 protocol version、channelId、direction、method、canonical path、sequence、content type；响应还绑定 status code。用户/Session 身份由服务端认证上下文确定，不信任客户端声明。签名 transcript 和 AAD 必须使用唯一、规范化、版本化编码，不能依赖含糊字符串拼接或对象属性顺序。

OPAQUE session_key、export_key、设备私钥、ECDH 临时私钥和 API traffic keys 绝不可混用。

## 4. OPAQUE 登录与 Session

### 新用户注册

1. 浏览器通过 HTTPS 获取 OPAQUE 公开配置和服务端 key id。
2. 浏览器执行 OPAQUE RegistrationStart/Finish；密码只在浏览器内存参与协议。
3. 服务端验证并保存 registration record，关联 userId 和参数版本。
4. 服务端创建随机 HttpOnly Session Cookie；数据库仍只保存 token hash、userId、expiry 等会话元数据。
5. 登录后通过独立的设备恢复/握手建立 SecureChannel，不把 OPAQUE 内部密钥直接长期用于业务流量。

注册邮箱验证、密码策略、限流和角色分配仍由服务端负责；客户端不能指定 ADMIN 角色。

### 已注册用户登录

1. 服务端返回 OPAQUE credential request 所需公开配置和 key identifier。
2. 浏览器执行 OPAQUE ClientLoginStart/Finish。
3. 服务端完成验证；错误密码、未知用户和异常状态采用一致外部错误语义，避免账号枚举。
4. 成功后创建 HttpOnly Session，记录审计信息。
5. 浏览器加载或创建设备身份，协商新的 SecureChannel。
6. 登录后的业务请求只允许通过加密网关发送。

Session Cookie 继续采用 HttpOnly、Secure、SameSite=Lax，设置合理 Path/Domain；生产强制 HTTPS，并由服务端控制绝对过期和空闲过期。

## 5. 设备登记与刷新恢复

### 首次登记

- 浏览器通过 Web Crypto 生成 ECDSA P-256 设备身份密钥对；私钥不可导出，以 CryptoKey 形式保存在 IndexedDB。
- 仅允许经认证 Session 登记公钥；userId/sessionId 必须来自服务端认证上下文。
- 设备记录包含 deviceId、userId、publicKey、algorithm、status、createdAt、lastSeenAt、revokedAt、credentialVersion。
- 同一设备公钥不能被静默覆盖；换钥必须显式重新登记。
- 多标签页可以共享设备身份，但每个标签页必须建立独立 SecureChannel、nonce 前缀和序号空间。

### 恢复握手

1. 浏览器携带有效 HttpOnly Session 请求一次性 Challenge。
2. 服务端生成高熵 Challenge，绑定 userId、sessionId、deviceId、过期时间、协议版本和用途。
3. 服务端返回 Challenge、server ephemeral ECDH public key、server signing key id 和签名。
4. 浏览器使用随可信前端发布的 pinned server signing public key 验证服务端签名；不能盲信恢复接口同时返回的未知公钥。
5. 浏览器生成临时 ECDH P-256 密钥对，并对规范化 transcript 签名。签名必须覆盖完整 Challenge 和 client ephemeral ECDH public key，防止公钥替换。
6. 服务端检查 Session、Origin、设备状态、Challenge 未过期且未消费、设备签名有效，并原子消费 Challenge。
7. 双方执行 ECDH + HKDF 派生双向流量密钥。
8. 服务端建立 channel metadata；客户端只在当前页面内存持有通道密钥。刷新后重新恢复，不持久化旧 traffic key。
9. 双方销毁临时 ECDH 私钥。

Challenge 一次性消费、Session/设备绑定、服务端身份 pin、transcript 完整性、Origin/CSRF、限流和审计均为强制条件。Challenge 消费和设备状态检查必须处于同一原子事务/一致性边界。

### 服务端签名密钥信任与轮换

生产私钥必须由受控 KeyProvider 管理。首期没有 KMS/HSM/Secret Manager 时，允许使用服务器独立密钥文件（FileKeyProvider），但必须满足本节后文的文件隔离、权限、备份和轮换要求；不得把密钥放入项目目录、Git、镜像或数据库明文。浏览器 pin 的公钥必须经受信任应用发布渠道进入前端。轮换使用 key id、有效期和重叠窗口；新公钥由仍受信任的旧密钥签署，或随可信前端版本发布。pin 验证失败必须 fail closed，不得回退未签名握手或明文 API。PR #69 中公开的测试私钥绝不可复用。

## 6. 统一加密业务 API 网关

### 外层协议

建议固定入口 POST /api/secure。外层只暴露最少路由字段：

~~~json
{
  "version": 1,
  "channelId": "opaque-channel-id",
  "sequence": "2",
  "nonce": "base64url...",
  "ciphertext": "base64url..."
}
~~~

加密内层包含原业务请求：

~~~json
{
  "method": "PATCH",
  "path": "/api/settings",
  "query": {},
  "contentType": "application/json",
  "body": { "themeColor": "#6486a5" }
}
~~~

正式 schema 使用 Zod 严格定义并拒绝未知字段。外层不接受客户端声明的 userId、role 或 sessionId。

### 网关处理顺序

1. 限制请求体大小、内容类型和允许的 HTTP method。
2. 校验 HTTPS 代理信任配置、Origin、CSRF 策略及 Session Cookie。
3. 从服务端 Session 获取 userId/sessionId；校验 channelId 归属该 Session、设备和用户，且 active、未过期。
4. 原子校验 sequence/replay window，防并发重复提交、重放和窗口外消息。
5. 构造一致 AAD，验证 AES-GCM 并解密。
6. 严格解析内层 envelope，canonicalize method/path/query；拒绝路径歧义、编码绕过、未登记路由和非法 method。
7. 分派到显式 allowlist 内部 service/handler；禁止反向 fetch 自身 API。
8. 内部 handler 继续执行现有 Zod 输入校验、Session 身份、ADMIN/USER 角色、资源归属和数据库事务。
9. 将响应 status、允许返回的 headers、content type 和 body 组成响应 envelope，用反向方向密钥加密返回。
10. 记录不含明文、密钥、Cookie、完整密文的安全审计事件。

### 路由迁移约束

- 不允许登录后业务 API 同时存在可直接访问的明文旧入口。切换完成后，旧入口必须删除、关闭或强制返回错误。
- 迁移期间可用服务端 feature flag 控制发布阶段，但不能由用户参数绕过加密；兼容窗口结束后必须 fail closed。
- 不建议网关反向 fetch /api/...；应把 Route Handler 业务逻辑抽取到服务层，旧路由和 secure dispatcher 暂时共同调用服务层，最终移除明文路由。
- GET/HEAD 的 query 也放入加密内层，避免 URL 泄漏搜索词、资源 ID 和筛选条件；外层固定 POST 避免 GET body 语义问题。
- 头像与文件上传明确纳入第一批加密 API，不作为后续独立阶段；上传、读取/下载、替换和删除等相关业务操作均通过 Secure API 网关执行，禁止保留可绕过网关的明文上传或下载入口。
- 二进制数据采用有大小上限的分块加密协议；每块绑定 protocolVersion、channelId、方向、uploadId/fileId、chunkIndex、总块数（或明确的流式结束标记）、明文长度和内容类型等上下文，并将这些字段纳入规范化 AAD。每块使用唯一 nonce；不得在同一 traffic key 下复用 nonce。
- 服务端逐块验证通道、序号、AAD、密文认证标签、上传会话归属和配额，再将明文块交给受控临时存储/文件处理服务；不得在网关内将整个大文件一次性载入内存。临时块和未完成上传必须设置 TTL、容量上限与清理机制。
- 上传完成时验证块序列连续且无重复/缺失、总长度、整体摘要（由客户端声明并由服务端对实际字节重新计算）、文件类型与业务限制，再原子提交文件元数据并关联业务记录。未完成或校验失败的上传不得对用户可见。
- 下载/头像读取同样通过 Secure API 网关；服务端按现有资源归属与权限校验后分块加密响应，每块绑定文件标识、块序号、方向和通道上下文。不得因静态文件/CDN/对象存储直链而绕过授权并返回明文；若未来使用对象存储/CDN，必须采用私有对象与受控的加密传输代理/短时授权机制，并保持应用层加密边界。
- 头像通常体积较小，可复用同一分块协议并设置更严格的单文件大小/像素尺寸限制；文件上传需分别定义最大文件大小、块大小、并发上传数、单用户配额、超时和速率限制。所有限制由服务端执行，不能信任客户端参数。
- 二进制协议必须覆盖断点续传/重试的幂等语义：uploadId 与 chunkIndex 唯一约束、块摘要冲突检测、完成操作幂等；通道轮换后仅允许在重新认证和授权后续传，不能复用旧通道 nonce 或密钥。
- 首批验收必须覆盖头像上传与读取、普通文件上传与下载、篡改/错序/重复/缺块、跨用户文件 ID、超限文件、并发块、通道过期/撤销、上传中断与清理等测试。
- SSE、WebSocket、流式响应和后台回调不在首批范围，需另行定义帧级协议。

### 错误处理

通道建立前只返回最少错误信息；通道建立后的业务错误尽可能加密返回。AES-GCM 验证失败、AAD 不匹配、重放和未知 channel 不得返回解密细节或堆栈。严禁捕获加密错误后自动重试明文 API。

## 7. 多实例状态与持久化

### 概念数据模型

| 实体 | 关键字段 | 说明 |
|---|---|---|
| UserCredential | userId、authScheme、opaqueRecord、opaqueKeyId、credentialVersion、migratedAt | 区分 legacy/OPAQUE |
| OpaqueServerKeyVersion | keyId、configVersion、status、createdAt、retiredAt | 仅存元数据；秘密在 KMS |
| AuthSession | tokenHash、userId、expiresAt、revokedAt、credentialVersion | 保留 token hash |
| AuthDevice | deviceId、userId、publicKey、status、credentialVersion、lastSeenAt、revokedAt | 设备生命周期 |
| RecoveryChallenge | challengeId、sessionId、deviceId、nonceHash、expiresAt、consumedAt | 一次性挑战 |
| SecureChannel | channelId、sessionId、deviceId、keyVersion、wrappedTrafficKeys、expiresAt、revokedAt、sequence metadata | 短期通道状态；流量密钥只存 KMS 包装值 |
| AuthAuditEvent | userId、sessionId、deviceId、eventType、result、timestamp | 不记录秘密和业务明文 |

以上是逻辑模型，不是本次直接增加的 Prisma Schema。

### 一致性要求

- Challenge 消费使用条件更新（consumedAt IS NULL 且 expiresAt > now）或事务锁，保证并发只有一个成功。
- 设备撤销在事务中更新状态并使所有关联 Channel 失效；撤销后请求在解密前拒绝。
- Replay/sequence 必须跨进程原子更新。第一阶段明确只使用 PostgreSQL 事务、行锁和条件更新保证一致性，暂不引入 Redis。生产不能依赖每个 Node 进程各自的内存 Map。只有在代表性并发/峰值压测证明 PostgreSQL 无法满足吞吐或延迟目标后，才评估 Redis；引入后仍须定义权威状态边界、故障策略和原子语义，不能削弱防重放与撤销正确性。
- 多实例解密需要的服务端 traffic key 以当前 KeyProvider 提供的 KEK 包装后短期保存，设置 TTL；实例内存缓存只能是优化。FileKeyProvider 场景下所有实例必须安全获得同一活动 KEK 版本，且不能依赖本地各自生成的不同密钥。
- 密码修改、重置、凭据迁移或高风险事件可递增 credentialVersion，使旧 Session/Channel 按策略失效。
- 状态变化使用幂等键或唯一约束，避免重试产生重复设备/通道。

### SecureChannel 生命周期与可配置策略

以下参数作为生产初始默认值，全部由服务端统一配置，不应散落为代码常量。它们是工程策略起点，不是 RFC 9807 或 AES-GCM 强制规定的数值；上线前应结合实际请求量、恢复耗时、并发和 GCM 安全分析验证。

| 配置项 | 建议默认值 | 含义与生效规则 |
|---|---:|---|
| `SECURE_CHANNEL_IDLE_TIMEOUT_SECONDS` | `1800`（30 分钟） | 连续无成功加密业务请求的最长空闲时间 |
| `SECURE_CHANNEL_MAX_LIFETIME_SECONDS` | `28800`（8 小时） | 从通道创建起计算的绝对有效期；请求活动不能延长 |
| `SECURE_CHANNEL_ROTATE_AFTER_SECONDS` | `3600`（1 小时） | 达到后主动协商新通道，不等待绝对过期 |
| `SECURE_CHANNEL_MAX_REQUESTS` | `1000000` | 单通道累计成功加密请求数达到阈值后轮换 |
| `SECURE_CHANNEL_MAX_BYTES_PER_DIRECTION` | `1073741824`（1 GiB） | 单方向累计加密数据量达到阈值后轮换 |
| `SECURE_CHANNEL_REPLAY_WINDOW_SIZE` | `64` | 接收乱序窗口；必须与协议实现和持久化 replay 状态一致 |
| `RECOVERY_CHALLENGE_TTL_SECONDS` | `90` | 设备恢复 Challenge 有效期；短时一次性使用 |

#### 配置管理要求

- 建立唯一的 SecureChannel 配置模块/Provider，使用 Zod 在启动和配置变更时校验类型、单位、上下限及参数间关系；业务代码只读取该 Provider，不直接读取环境变量。
- 环境变量提供部署级默认值，便于本地、测试、预发和生产环境分别配置。生产可在后续提供受权限保护的系统配置管理入口/配置表覆盖默认值；配置修改必须经过管理员授权、审计、版本号和变更记录，不能允许普通用户或请求参数调整。
- 每次创建通道时，将当时生效的策略版本及关键阈值快照写入服务端通道元数据。已有通道按创建时策略执行，避免多实例配置热更新造成各节点对同一通道的判断不一致；紧急收紧策略可通过显式撤销/轮换通道生效。
- 多实例部署必须保证所有实例读取同一配置版本。配置更新采用版本化发布；先验证配置，再原子切换版本。读取不到有效配置或配置版本不一致时，不得放宽限制，应拒绝新建通道并告警。
- 配置变更不应修改既有通道的密钥、nonce 前缀或 sequence 状态。缩短 TTL、降低请求/字节阈值时，采用明确的强制轮换策略，而不是让不同实例各自解释新旧配置。
- 生产配置需设置安全上下界，禁止将 idle timeout、absolute lifetime、rotation interval 或 Challenge TTL 配成 0/负数或无限期；也禁止把轮换阈值配置得超过协议序号和经评审的 GCM 数据量安全上限。

#### 过期与轮换行为

- 只有成功验签/解密、通过 replay 检查并完成业务处理的请求才刷新空闲计时；无效密文、重放、授权失败请求和后台心跳不能延长空闲期限。
- 服务端是有效期和轮换阈值的最终裁决方；客户端可提前提示并发起恢复，但客户端时钟不能作为安全判断依据。
- 到达空闲超时、绝对有效期、请求数或任一方向数据量阈值时，通道进入 `rotation_required` 或 `expired` 状态；不再接受新的业务请求。通过仍有效的 HttpOnly Session 和设备签名恢复新通道；Session 已失效则重新 OPAQUE 登录。
- 主动轮换应在阈值前留出安全余量，避免并发请求越过阈值；服务端需原子预留 sequence/请求额度和字节额度。旧通道关闭后不得复用其 traffic keys 或 nonce 空间。
- 每个标签页的 SecureChannel 独立计算创建时间、空闲时间、请求数、双向字节量和 sequence；不得把多标签页额度合并或共享 nonce 状态。
- 写请求可能在服务端成功但响应丢失后被客户端重试。内层业务请求应携带幂等请求 ID，服务端按用户/Session/操作范围记录结果，避免通道恢复后重复创建或修改数据。
- Session 与 SecureChannel 的空闲/绝对过期策略相互独立；通道恢复不能延长 Session 的有效期。过期状态清理任务必须可重入。

## 8. 旧用户首次登录自动迁移

当前账号使用 Node.js scrypt 密码哈希。迁移只针对有效 legacy passwordHash 的用户；不批量解密、不导出、不回填明文密码，不要求用户重置密码。

**已确认决策：接受首次登录自动迁移。** 用户首次登录时，短暂沿用现有旧密码验证机制；旧密码验证成功后，浏览器使用同一密码在本地完成 OPAQUE 注册，服务端验证并接收 OPAQUE 注册结果，再原子写入 OPAQUE record、切换认证方案并清除旧密码哈希。用户无需额外重置密码。旧密码只在 HTTPS/TLS 保护的迁移步骤中短暂参与验证和浏览器端 OPAQUE 注册，不得写日志、持久化到迁移状态或发送到非可信服务。该兼容路径必须有明确截止和收敛策略。

### 状态机

~~~text
LEGACY
  | 用户提交旧密码（TLS）
  v
LEGACY_VERIFIED
  | 浏览器本地完成 OPAQUE Registration
  v
OPAQUE_RECORD_READY
  | 事务内校验 credentialVersion 未变化
  | 写入 OPAQUE record + authScheme=OPAQUE
  | 清除 legacy passwordHash + 递增 credentialVersion
  v
MIGRATED
  | 创建/轮换 Session，建立 SecureChannel
  v
ACTIVE
~~~

异常与并发处理：

- 旧密码错误：不进入迁移状态；统一错误语义并限流。
- OPAQUE 注册中断：保留 legacy 凭据，下次可重试；清理过期临时迁移上下文。
- 两标签页并发：credentialVersion 乐观锁/条件更新，只有一个事务完成迁移；另一个读取最终状态后走 OPAQUE 登录。
- 事务失败：保持 legacy 状态或完整回滚；不能出现 authScheme 已切换但 OPAQUE record 缺失。
- record 已创建但响应丢失：使用 migrationId 幂等恢复结果；不能无条件覆盖已有 record。
- 密码修改/重置期间：旧 migrationId 失效，以最新 credentialVersion 重新开始。
- 迁移后登录失败：不回退 scrypt，走 OPAQUE 登录恢复或密码重置。

正式实现前必须检查当前 login、密码重置、Session 创建和 passwordHash 生命周期，不能仅凭 schema 推断完整业务语义。

## 9. 密码修改、重置与设备生命周期

- 密码修改：当前 Session 重新认证后执行 OPAQUE 新凭据注册/替换；原子更新 credentialVersion，撤销旧 Session/Channel，并通知其他标签页失效。
- 密码重置：完成现有邮箱/重置令牌验证后创建新 OPAQUE credential；事务提交后撤销旧 Session/Channel 和待处理 Challenge。不能保留可用 legacy hash。
- 新凭据准备失败时，不先删除旧有效凭据；新记录准备完成后再原子切换。
- 设备撤销要求当前强认证 Session；撤销设备时必须同时使该设备所有关联 SecureChannel 和待处理恢复 Challenge 失效。设备数量上限、超限处理方式、批量退出开关、重新认证与二次确认要求均由服务端策略配置控制，详见第 19 节。
- “退出其他所有设备”保留当前操作设备，撤销该用户其余所有设备及其关联 Session、Channel 和待处理 Challenge；“退出所有设备”包括当前设备，撤销该用户全部设备、Session、Channel 和待处理 Challenge。后一操作成功后客户端清理本地通道/设备状态并跳转登录页，但客户端清理不能替代服务端撤销。
- 批量退出必须先完成服务端重新认证并通过明确的二次确认；是否启用、认证有效窗口及确认要求由服务端配置控制。批量撤销在事务/一致性边界内完成，或使用可恢复的批次状态确保部分失败可检测、可重试；所有实例必须立即拒绝已撤销状态。
- Session 退出撤销对应 Session 和关联 Channel；设备公钥可保留，除非用户显式移除设备。已撤销设备不得仅凭原 deviceId 或原公钥直接重新激活。
- 丢失设备通过其他已认证设备或账号恢复流程撤销；不能仅凭 deviceId 恢复。
- 管理员账号可配置更严格的设备上限、重新认证、Session TTL、设备通知和审计策略。

## 10. 数据库演进原则

正式实现时按 expand → migrate → contract：

1. 先增加 authScheme、credentialVersion 和 OPAQUE record 的受约束存储；长期可抽象为凭据表。
2. OPAQUE record 使用严格版本化格式，避免把不透明二进制误当 UTF-8。
3. 设备公钥、状态、撤销时间和 user 关联独立建表。
4. Challenge 有过期索引、消费状态和唯一 ID，不能放在进程内存。
5. Channel 元数据与包装密钥分离；数据库备份中的 wrapped key 仍属于敏感数据。
6. 为 credentialVersion、sessionId、deviceId、channelId、expiresAt 建立匹配查询的索引。
7. migration state 使用唯一 migrationId、状态、过期时间和幂等约束。
8. 先兼容扩展，再受控迁移，观测完成率后移除 legacy 字段和旧 endpoint。

## 11. 部署与运维要求

- 全站 HTTPS、HSTS；反向代理可信头只信任明确代理。
- 通过统一 KeyProvider 托管 OPAQUE setup、服务端签名私钥和 wrapping KEK；分环境、分用途、分版本。首期可使用 FileKeyProvider，后续替换为 KMS/HSM Provider。
- 开发 fixture 与生产构建完全隔离。
- 数据库最小权限、加密备份和恢复演练。
- CSP、严格输出编码、依赖审计、CSRF/Origin、登录/注册/恢复/secure gateway 限流。
- 日志禁止记录密码、OPAQUE message、session_key、traffic key、Cookie、设备私钥、解密业务 payload 或完整敏感密文。
- 监控 OPAQUE 成功/失败、迁移成功/中断、设备恢复失败、pin 验证失败、重放拒绝、设备撤销、通道过期和密钥轮换。
- 多实例必须共享 Session、Device、Challenge、Channel 和 Replay 状态；不能依赖 sticky session 保证安全正确性。
- 第一阶段使用 PostgreSQL 事务、条件更新和必要的行锁作为分布式状态的一致性基础，暂不引入 Redis。通过生产特征压测和监控数据证明 PostgreSQL 成为瓶颈后，再单独评估 Redis；不得仅为架构预留而提前增加 Redis 运维依赖。
- 当前 KeyProvider 不可用、密钥文件缺失/权限异常或版本不匹配时，新登录/恢复 fail closed，不退化到测试私钥或明文业务 API。

## 12. 威胁与控制矩阵

| 威胁 | 主要控制 | 残余风险 |
|---|---|---|
| 密码数据库泄露 | OPAQUE record、setup key 隔离 | 实现/参数错误仍有风险 |
| 网络窃听/篡改 | TLS + AES-GCM + AAD | 流量大小、时间、IP 仍可见 |
| 恢复服务端冒充 | 前端 pin + 签名 + 可信轮换 | 前端发布渠道被攻陷可替换 pin |
| Challenge 重放 | 短 TTL + 原子消费 + Session/device 绑定 | 共享状态故障必须 fail closed |
| ECDH 公钥替换 | 设备签名覆盖完整 transcript | transcript 编码必须规范 |
| API 请求重放 | channel sequence + 原子 replay window | 多实例必须共享一致状态 |
| 跨用户/Session 通道挪用 | channel 绑定 user/session/device | 每次请求重新检查状态 |
| 设备丢失 | 不可导出私钥 + 设备撤销 | 设备解锁时恶意软件仍可调用密钥 |
| XSS | CSP、输出编码、依赖审计 | 同源恶意脚本仍可读取明文 |
| 明文降级 | 移除旧路由、fail closed | 发布阶段需防旧客户端绕过 |
| 服务端/DB/KMS 被攻陷 | 最小权限、密钥隔离、审计 | 服务端能解密业务数据，不是 E2EE |

## 13. 分阶段实施与验收

| 阶段 | 内容 | 验收门槛 |
|---|---|---|
| 0. 预研收口 | 完成 #69 Chrome 恢复、多标签页、撤销和自动化回归；评审 OPAQUE 库 | 20/20 Node tests；Chrome 实测通过；限制记录完整 |
| 1. 认证/密钥基础设施 | KeyProvider、OPAQUE key version、credential model、Session version、设备表 | 密钥不进源码/镜像/数据库明文；文件权限、轮换和灾备演练通过 |
| 2. OPAQUE 新账号登录 | 新测试账号注册/登录，保留旧用户路径 | 错误密码、未知用户、限流、并发登录、Session 撤销通过 |
| 3. 设备恢复生产化 | 持久化 Challenge、server pin/rotation、ECDH、设备管理；实现管理员用户与设备管理页面 | 多实例并发、重放、撤销、过期、节点故障测试通过；管理员可检索用户、查看设备、识别在线用户并强制撤销目标用户全部设备会话 |
| 4. Secure API 样板 | 选一个低风险业务 API 抽离 service，接入 /api/secure | 加密请求/响应、错误、RBAC、资源权限、审计和限流通过 |
| 5. 全业务 API 迁移 | 逐个迁移登录后业务 handler | API 清单 100% 覆盖；明文路径不可访问；无降级 |
| 6. 旧用户自动迁移 | 首次登录状态机和并发/中断/重置处理 | 幂等、失败恢复、并发测试达标；旧 hash 清除 |
| 7. 收敛清理 | 移除 legacy 登录、旧 endpoint 和临时开关 | 无 legacy 流量；回滚与数据恢复演练通过 |

每阶段独立 PR；先测试环境，再内部账号/小流量，再全量。认证核心、设备恢复和 API 网关不得塞进一个大 PR。

## 14. 上线前 P0 阻断项

- [ ] 生产 OPAQUE 库完成维护活跃度、依赖树、协议参数、安全审查和浏览器性能评估。
- [ ] OPAQUE setup、服务端签名私钥和 KEK 接入受控 KeyProvider；首期 FileKeyProvider 必须通过文件权限、备份恢复、轮换和灾备验收，未来切换 KMS/HSM 不改变上层接口。
- [ ] 前端 signing public key pin 与可信轮换机制完成。
- [ ] Session、Device、Challenge、Channel、Replay 跨实例持久化且具备原子语义。
- [ ] secure gateway 覆盖所有登录后业务 API，旧明文路由不可绕过。
- [ ] 解密后现有 RBAC、资源归属、Zod、Origin/CSRF 和限流仍有效。
- [ ] 旧用户迁移覆盖并发、中断、重试、密码修改和密码重置。
- [ ] XSS/CSP、日志脱敏、审计、监控、备份恢复和安全测试完成。
- [ ] Chrome 目标版本完成真实生产构建测试；其他浏览器不在当前承诺范围，除非产品另行要求。

## 15. 当前原型证据与限制

关联 PR #69 的用户实测（2026-12-14）：

- Node 自动化测试 20/20 通过。
- Chrome 设备私钥不可导出；服务端签名验证和 HTTP 设备恢复成功。
- 两个标签页获得不同 channelId，序号独立，均完成加密请求/响应。
- 一个标签页撤销设备后，另一个标签页的既有通道请求被拒绝。
- 页面刷新后重新恢复，旧通道密钥不持久化。

这些结果证明原型路径可行，不证明生产安全或容量达标。Demo 仍使用公开测试签名 fixture、模拟 Session 和单进程内存状态；没有接入真实 OPAQUE 登录、正式日历 API、生产 KMS 或多实例共享状态。Node benchmark 也不代表浏览器 Argon2 峰值内存或生产负载。

## 16. 评审时需确认的事项

1. 首期采用服务器独立密钥文件（FileKeyProvider）还是直接接入 KMS？后续 KMS Provider 的目标部署与迁移窗口是什么？
2. 预期实例数量、并发在线用户和峰值 API QPS，用于验证第一阶段 PostgreSQL 事务方案的容量边界；Redis 仅在压测证明有必要时再评估。
3. SecureChannel 生命周期参数和设备管理策略已确认：普通用户设备上限 10 台、管理员 5 台；单设备不设固定通道数上限；超限拒绝新登记并要求先撤销旧设备；已撤销设备身份不可直接重新激活；批量退出按第 19 节执行。配置发布/回滚方式在实现阶段确定。
4. 是否接受首次登录时短暂 legacy 验证步骤，以及迁移兼容窗口截止策略。
5. 头像与文件上传已确认纳入第一批加密 API；分块加密协议、下载闭环和验收范围见第 6 节。

**评审建议：** 先批准架构原则和分阶段路线，不批准直接上线。下一份实现 PR 从“认证/密钥基础设施与 OPAQUE 新账号登录”开始；此前保持现有生产登录流程不变。


## 17. 首期密钥托管：FileKeyProvider

当部署环境暂时没有 KMS、HSM 或 Secret Manager 时，首期允许使用服务器独立密钥文件作为 KeyProvider 的实现。它是受控部署环境下的过渡方案，不等同于 KMS，也不能抵御已经取得服务器 root 权限或应用运行账户完整控制权的攻击者。

### Provider 抽象

上层密钥管理逻辑只依赖统一接口，不直接读取文件或环境变量：

- `FileKeyProvider`：首期实现，从服务器受限目录加载密钥材料。
- `EnvironmentKeyProvider`：仅用于本地开发/自动化测试或受控部署；不作为生产默认方案，避免环境变量进入进程诊断、崩溃转储或运维输出。
- `SystemdCredentialProvider`：Linux systemd 部署可优先考虑，利用 systemd credentials 将凭据安全交付给服务进程。
- `KmsKeyProvider`：后续接入云 KMS/HSM/Secret Manager，实现替换而不改变上层业务接口。

Provider 至少提供按 key purpose 与 key version 读取、包装/解包 DEK、查询活动版本和健康检查的能力。调用方不能请求任意文件路径，也不能直接取得不必要的主密钥明文；优先将加解密操作封装在 Provider 内。

### 文件布局与权限

生产密钥放在项目目录之外，例如：

```text
/etc/carve-time/
  app.env
  secrets/
    kek-v1.key
    opaque-server-setup-v1.key
    server-signing-v1.pem
```

建议目录由 root 管理，应用服务账户只获得读取所需密钥文件的最小权限。例如：

```bash
sudo chown -R root:carve-time /etc/carve-time
sudo chmod 750 /etc/carve-time
sudo chmod 750 /etc/carve-time/secrets
sudo chmod 640 /etc/carve-time/secrets/*
```

实际权限应按部署用户和组调整；如果某个密钥只在启动时加载，可进一步收紧访问面。密钥文件不得位于仓库、工作目录、Web 静态目录、容器镜像层或可被普通应用用户写入的目录。部署流程不得在日志中打印文件内容或密钥环境变量。

### 信封加密约束

- PostgreSQL 只保存密文、wrapped DEK、nonce、认证标签、算法标识、key purpose 和 KEK version；禁止保存 KEK 明文。
- 每份待保护材料使用独立随机 DEK；DEK 由 KEK 包装。AEAD 的 nonce 必须按算法要求唯一，密文需绑定用途、记录 ID、算法和版本等 AAD。
- KEK 文件丢失或损坏会使对应密文不可恢复；必须有独立、加密、离线且访问受控的灾备副本，并定期进行恢复演练。
- 数据库备份与 KEK 备份应分离存放、分权访问。仅备份数据库而没有匹配 KEK 版本，不构成可恢复备份；把明文 KEK 与数据库备份放在同一备份包中也不可接受。
- 应用启动时验证必需 key id、算法、版本和文件权限；密钥缺失、权限过宽、格式错误或版本不匹配时，相关认证/恢复能力必须 fail closed 并告警，不得自动生成替代生产密钥。
- 文件轮换应采用原子发布：先部署新版本并验证可用，再将其设为 active；保留旧版本用于解包历史 DEK，完成重新包装、备份验证和回滚窗口后才允许退役旧版本。

### 轮换与多实例

KEK 从 v1 轮换到 v2 时，新 DEK 使用 v2 包装；历史记录通过 v1 解包 DEK，再用 v2 重新包装 DEK。通常不需要重新加密底层密钥材料。数据库记录必须保存准确的 kekVersion，解包时按版本选择密钥，不允许尝试任意密钥或静默回退。

多实例部署必须通过安全配置管理向所有实例分发一致的 key id/version 和密钥文件，使用原子发布及版本检查。禁止每个实例独立生成 KEK。实例启动和周期性健康检查应确认活动版本一致；不一致时拒绝创建依赖该密钥的新凭据/通道，并告警。

### 风险边界与升级路线

FileKeyProvider 能降低数据库单独泄露造成的密钥暴露风险，但不能防止服务器 root、部署系统、应用进程或应用运行账户被攻陷后读取密钥。文件权限、磁盘加密和备份加密是纵深防御，不替代密钥隔离。对于更高风险环境，应升级到 KMS/HSM，并使用独立 IAM 权限和审计。

因此首期推荐：PostgreSQL 保存密钥密文及元数据；服务器独立文件保存 KEK 和必要的长期服务端秘密；应用内存只在必要时短暂使用明文；浏览器设备私钥仍留在 IndexedDB；SecureChannel traffic keys 默认不持久化，只有经多实例设计评审确有必要时才以 KEK 包装并设置短 TTL。


## 18. 已确认的实施决策补充

以下各项已由产品/项目方确认，后续实现阶段以此为基线，不再作为待选架构方案：

### 分布式状态：第一阶段 PostgreSQL-only

- 第一阶段不引入 Redis。Session、设备、Challenge、SecureChannel 元数据、Replay/sequence 状态及撤销状态以 PostgreSQL 为一致性基础。
- 使用事务、唯一约束、条件更新、行锁和合适的索引实现一次性 Challenge 消费、设备撤销、通道状态变更、请求额度预留和 replay window 原子更新。
- 多实例请求必须访问同一权威 PostgreSQL 状态；不得依赖进程内 Map、sticky session 或单实例内存锁提供安全保证。
- 对关键并发路径编写并发集成测试，覆盖同一 Challenge 仅消费一次、同一 sequence 仅接受一次、并发额度不超限、撤销后所有实例立即拒绝旧通道等场景。
- 通过代表性压测观测事务冲突、锁等待、连接池、QPS 和尾延迟。只有实测证明 PostgreSQL 无法满足目标，才启动 Redis 技术评估；Redis 不属于第一阶段交付依赖。

### 头像与文件：纳入第一批加密 API

- 头像和文件上传/读取/下载均纳入第一批 Secure API 覆盖范围，不设置“先明文上传、后续再加密”的过渡豁免。
- 二进制内容通过分块加密传输；每块具备唯一 nonce 和绑定文件/上传标识、块序号、方向、通道等上下文的 AAD。
- 上传侧执行分块认证、序列/长度/整体摘要校验、配额与类型限制；下载侧同样经授权后分块加密返回。临时上传状态、失败清理、断点续传和幂等行为均由服务端约束。
- 第一批验收包含头像和普通文件的完整上传—存储—读取/下载链路，以及篡改、重放、错序、跨用户访问、超限、并发、通道过期/撤销和中断恢复测试。
- 该决定确定的是第一批的覆盖范围；块大小、文件大小上限、并发数、配额、存储后端和具体传输帧格式仍需在实现设计中通过威胁建模与压测确定。
 
### 旧用户迁移：首次登录自动迁移

- 用户首次登录时，先通过现有旧密码验证路径完成一次性 legacy credential 验证；该步骤必须全程 HTTPS/TLS，并继续执行限流、账号状态检查和统一错误语义。
- 验证成功后，浏览器在本地使用同一密码执行 OPAQUE 注册流程；服务端只接收并验证 OPAQUE 协议消息及最终注册记录，不接收或保存明文密码。
- 服务端使用 migrationId 和 credentialVersion 实现幂等及并发控制；在单一数据库事务中确认凭据版本未变化、写入 OPAQUE record、切换 authScheme、清除旧 passwordHash 并递增 credentialVersion。不得出现新认证方案已启用但 OPAQUE record 缺失，或旧哈希提前删除导致账号无法登录的中间状态。
- 若 OPAQUE 注册或网络步骤中断，保留原有有效凭据状态，允许用户在兼容窗口内安全重试；成功提交后不得回退到旧密码认证。
- 旧密码只在迁移所需的短暂验证和浏览器端 OPAQUE 注册过程中存在于必要的内存范围，不得进入日志、埋点、URL、持久化迁移记录或错误信息。
- 迁移兼容窗口的截止时间、完成率目标和到期后未迁移账号的处理方式仍需在正式实施排期前确定；这不影响“首次登录自动迁移”这一已确认决策。



## 19. 设备数量上限与批量退出：服务端可配置策略

设备限制和批量退出行为均属于服务端安全策略，不在前端写死。前端通过受认证的策略读取接口获得当前用户适用的展示信息；真正的设备登记、限额判断、重新认证、撤销和通道失效必须由服务端执行。客户端提交的角色、设备数量、保留设备标识或策略值都不能作为授权依据。

### 设备数量上限

以下默认值已由项目方确认，均可通过服务端配置调整：

| 配置项 | 建议默认值 | 含义 |
|---|---:|---|
| `AUTH_DEVICE_MAX_ACTIVE_USER` | `10` | 普通用户最多可登记的有效设备数 |
| `AUTH_DEVICE_MAX_ACTIVE_ADMIN` | `5` | 管理员最多可登记的有效设备数 |
| `AUTH_DEVICE_LIMIT_POLICY` | `require_revoke_before_enroll` | 达到上限时拒绝新登记，用户先撤销一个或多个旧设备后再重试 |
| `AUTH_DEVICE_ALLOW_REENROLL_REVOKED_KEY` | `false` | 是否允许已撤销设备身份直接重新登记；默认禁止 |

- “设备数”只统计有效登记设备，不统计标签页或 SecureChannel 数量。一个设备可有多个标签页，每个标签页仍建立独立通道。单设备不设置固定的业务通道数量上限，服务端通过连接/并发资源保护、通道生命周期、请求数和字节额度等机制限制资源消耗；必要时可增加部署级资源阈值，但不能把标签页数量误算为设备数量。
- 普通用户与管理员上限分别配置；服务端根据数据库中的实际角色/权限确定适用上限，不能信任客户端声明。
- 首次登记和并发登记必须在 PostgreSQL 事务中锁定用户级设备额度边界，或使用等效的原子额度机制，避免两个并发请求同时通过检查导致超限；必要时配合唯一约束和重试。
- 达到上限时默认拒绝新设备登记，并返回稳定、可本地化的业务错误及当前有效设备数量/上限。不得静默撤销最旧设备，也不得自动删除用户设备。
- 用户可先在设备管理界面主动撤销旧设备，再重新登记。已撤销设备记录保留用于审计；同一被撤销公钥不得通过重复请求恢复为 active。若未来允许重新登记，必须定义新的设备身份轮换流程并单独安全评审。
- 降低上限不会自动删除现有设备；当现有有效设备数高于新上限时，阻止新增登记，并提示用户自行撤销设备，直至数量回到上限以内。紧急处置可通过显式管理员操作撤销设备并留下审计记录。

### 服务端配置项

| 配置项 | 建议默认值 | 含义 |
|---|---:|---|
| `AUTH_DEVICE_LOGOUT_OTHERS_ENABLED` | `true` | 是否开放“退出其他所有设备” |
| `AUTH_DEVICE_LOGOUT_ALL_ENABLED` | `true` | 是否开放“退出所有设备” |
| `AUTH_DEVICE_BULK_REVOKE_REQUIRE_REAUTH` | `true` | 批量退出前是否必须重新认证 |
| `AUTH_DEVICE_BULK_REVOKE_REAUTH_MAX_AGE_SECONDS` | `300`（5 分钟） | 可接受的重新认证结果最大年龄 |
| `AUTH_DEVICE_BULK_REVOKE_REQUIRE_CONFIRMATION` | `true` | 是否要求用户执行明确的二次确认 |
| `AUTH_DEVICE_REVOKE_BATCH_SIZE` | `100` | 服务端批量处理/事务分段的建议批次大小；必须保证最终撤销结果可追踪且不会留下可用旧通道 |

以上为已确认的服务端策略默认值，正式部署可按安全要求调整；调整只改变服务端策略，不需要修改前端代码。配置应纳入统一配置 Provider：环境变量只提供部署默认值，生产可由受权限保护的系统配置表覆盖；使用 Zod 校验类型、上下限、枚举和配置间关系。配置修改必须经过管理员授权、审计、版本化发布，并确保所有实例读取同一生效版本。普通用户不能修改这些策略。

### 两种批量退出的准确语义

**退出其他所有设备**
1. 用户在当前设备发起操作，服务端从当前 Session 和设备上下文识别“当前设备”，不接受客户端任意指定保留的 deviceId。
2. 服务端按配置要求完成重新认证和二次确认。
3. 服务端撤销该用户除当前设备外的全部有效设备，并使这些设备关联的 Session、SecureChannel、待处理 Challenge 失效。
4. 当前设备及当前操作 Session 保持有效；当前设备当前通道按实现策略保持有效或主动轮换，但不得影响已撤销设备的拒绝效果。
5. 返回撤销结果摘要；其他设备下一次请求必须在解密前被服务端拒绝，并要求重新登录/重新登记。

**退出所有设备**
1. 用户发起操作，服务端按配置要求完成重新认证和二次确认。
2. 服务端撤销该用户全部有效设备、全部 Session、全部 SecureChannel 和待处理 Challenge，包括当前设备和当前 Session。
3. 操作响应应允许当前请求完成必要的结果通知；服务端撤销状态提交后，任何后续请求均被拒绝。
4. 客户端收到成功结果后清除内存中的 SecureChannel、清理本地认证状态，并跳转登录页。是否同时删除本机 IndexedDB 设备私钥由设备移除策略决定；无论客户端是否清理，服务端撤销状态都是最终依据。
5. 重新登录后，用户按设备登记策略重新登记当前设备；原撤销设备身份不得静默复活。

### 一致性、审计与失败处理

- 单设备撤销、退出其他设备和退出所有设备都必须撤销服务端权威状态，而不是仅清 Cookie、清客户端 IndexedDB 或删除本地密钥。
- 批量撤销应通过 PostgreSQL 事务和条件更新实现；若设备数量导致必须分批处理，应建立批次状态/撤销屏障，在全部目标设备完成撤销前先阻止目标范围内的 Session/Channel 继续使用，支持幂等重试和最终完成检查。
- 每次操作记录操作者 userId、当前 session/device、操作类型、目标设备数量、结果、策略版本、时间和必要的请求关联 ID；不记录设备私钥、Session Cookie 或业务明文。
- 对管理员账号可通过独立配置提高重新认证强度、缩短认证有效窗口或禁用自助批量退出；具体值由部署安全策略决定。
- 配置缺失、版本不一致或校验失败时，不得放宽设备上限或跳过重新认证/二次确认；应 fail closed 并告警。
- 验收覆盖并发设备登记限额、角色上限、超限拒绝、撤销后旧通道跨实例拒绝、退出其他设备保留当前设备、退出所有设备包含当前设备、重新认证过期、二次确认取消、批量操作重试和部分失败恢复。


## 20. 管理员用户与设备管理页面

该页面依赖正式 OPAQUE 设备登记、Session/Channel 持久化和撤销机制，**安排在设备恢复生产化阶段（阶段 3）实施**。不基于当前仅有的 AuthSession 临时拼接设备信息，不先建设一套后续需要迁移的伪设备管理功能；在 OPAQUE 设备体系落地前，不修改现有登录流程来承载此页面。

### 用户列表

管理员后台新增“用户管理”页面，展示全站注册用户，支持服务端分页、排序和组合筛选。建议字段：

- 用户标识、邮箱、昵称、角色、账号状态、注册时间、最近登录时间、最近活动时间。
- 当前在线状态；在线用户在列表中使用明显但克制的状态标记，并可通过“在线状态”筛选项单独筛选在线/离线用户。
- 当前管理员本人对应的用户行额外标记“当前登录用户”，与在线标记分开呈现；两种标记可以同时出现。
- 关键词检索支持邮箱、昵称和用户标识；角色、账号状态、在线状态作为独立筛选条件，筛选、排序和分页均由服务端执行，避免一次性加载全量用户。

列表不展示密码、OPAQUE registration record、设备私钥、公钥原文、Session token/hash、SecureChannel 密钥或其他认证秘密。IP 地址等运维信息仅在展开设备详情时按权限显示，不作为普通用户列表的默认字段。

### 在线状态定义

“在线”必须是服务端根据权威认证状态计算的状态，不使用浏览器心跳 UI、客户端自报状态或仅凭 Cookie 是否存在判断：

- 用户至少存在一个未撤销、未过期的有效 Session，且该 Session 关联的设备处于 active 状态。
- 该用户至少一个有效设备/Session 在配置的在线判定窗口内有成功的认证业务活动（例如成功通过 Secure API 网关的请求），才标记为在线。
- 初始建议在线活动窗口为最近 5 分钟，配置项为 `AUTH_USER_ONLINE_WINDOW_SECONDS=300`；这是产品展示策略，不是安全认证有效期。上线前可根据业务活跃度调整。
- `lastSeenAt` 只能由服务端在成功认证并通过必要校验的请求中更新；无效密文、重放、被拒绝的请求、纯静态资源访问和客户端自行上报不得刷新在线时间。
- 在线状态是短时派生状态，不额外创建可被客户端控制的 online/offline 标志。用户可有多个设备，只要任一设备满足条件，用户即显示在线；展开设备列表时分别展示每台设备的最近活动和在线状态。
- 查询在线用户时，应在数据库侧按 Session/Device 状态与 lastSeenAt 窗口计算，并建立必要索引；不得为每个用户逐条查询设备造成 N+1。

### 设备信息列表

用户行可展开查看该用户登记的设备列表，展示：

- 设备友好名称（如用户可识别的设备名称；缺失时使用浏览器/平台组合生成的可读名称）、设备类型、浏览器及操作系统信息。
- 首次登记时间、最近活动时间、设备在线状态、设备当前状态（有效/已撤销）。
- 该用户当前管理会话所在设备标记“当前设备”（仅当展开的是管理员本人时显示）。
- 最近登录 IP 和必要的登录地理信息（若部署具备可靠解析能力）；IP 属于敏感运维信息，应限制访问、缩短保留周期并纳入审计，不依赖不准确的地理定位做安全判断。

设备名称、浏览器和平台信息属于客户端可伪造的展示元数据，不得用于身份认证或授权；设备身份以服务端登记的公钥指纹、deviceId 和生命周期状态为准。设备详情接口只返回展示所需字段，绝不返回公钥材料或认证秘密。

### 管理员强制退出用户

- 管理员可对目标用户执行“强制退出所有设备”。执行前展示目标用户身份和影响范围，并要求二次确认；成功后撤销该用户全部有效设备、全部 Session、全部 SecureChannel 和待处理 Recovery Challenge。
- 撤销必须在 PostgreSQL 权威状态中完成，并保证多实例立即拒绝被撤销 Session/Channel 的后续请求；不能只删除 Cookie、清理 IndexedDB 或依赖客户端主动登出。
- 目标用户所有设备的下一次请求均应在解密业务数据前被拒绝；客户端按统一未认证/设备已撤销语义清理本地通道和认证状态并跳转登录。
- 强制退出操作必须记录管理员 userId、管理员当前 session/device、目标 userId、撤销对象数量、操作时间、结果、策略版本和请求关联 ID；不得记录认证秘密。
- 管理员不能通过该功能修改目标用户密码、OPAQUE 凭据或角色；这些属于独立管理流程。
- 默认禁止管理员从该页面强制退出自己当前登录的账号，避免误操作造成管理会话中断；本人可使用个人安全设置中的“退出所有设备”。如未来确需支持管理员自我强制退出，应单独设计二次认证与恢复路径。

### 权限、隐私与验收

- 页面、列表查询、设备详情和强制退出 API 均必须在服务端验证 ADMIN 角色；不能仅靠隐藏菜单或客户端路由保护。
- 查询结果必须字段白名单化、Zod 校验筛选参数、限制分页大小并防止枚举/批量导出滥用。
- 所有列表、设备详情和强制退出操作均写入适当审计；敏感 IP 访问可单独记录审计事件。
- 用户列表的“当前登录用户”标记由服务端认证上下文与 userId 比较得出，不接受客户端传入 currentUserId。
- 在线状态与设备最近活动时间必须来自 PostgreSQL 权威数据；多实例下结果一致，不依赖进程内存或 sticky session。
- 验收覆盖：仅管理员可访问；用户/角色/状态/在线状态组合筛选；在线窗口边界；多设备用户任一设备在线的聚合规则；当前用户标记；设备详情字段脱敏；管理员强制退出后全部设备、Session、Channel 和 Challenge 失效；跨实例旧通道拒绝；操作审计；分页/筛选性能和索引计划。
