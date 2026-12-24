# 认证密钥文件初始化

生产环境的密钥文件必须放在项目目录之外的受限目录中。不要把密钥文件提交到 Git、复制进容器镜像或放入数据库。应用进程应使用专用、非 root 的 Linux 服务账户运行。

## macOS 本地开发验证

本项目的 FileKeyProvider 可在 macOS 本地以当前非 root 用户运行。密钥目录需位于仓库目录之外，并由当前用户拥有，权限为 `0700`；密钥文件权限为 `0600`。例如可使用上面的 `$HOME/.config/carve-time/secrets` 路径。不要把真实密钥文件放入项目目录或提交到 Git。

本地验证数据库请使用独立的 `calendar_auth_test`，先设置 `AUTH_PERSISTENCE_TEST_DATABASE_URL`，再将它赋给当前命令的 `DATABASE_URL`。密钥元数据登记和审计都针对 `DATABASE_URL` 指向的数据库执行。

## Linux 初始化与运行

以下示例假设应用服务账户和用户组均为 `carve-time`。先由系统管理员创建目录，再以应用服务账户身份初始化密钥；初始化命令不会创建、修改或放宽现有目录权限：

```bash
sudo install -d -o carve-time -g carve-time -m 0700 /etc/carve-time/secrets
sudo -u carve-time pnpm auth:keys:init /etc/carve-time/secrets/keys.json
sudo -u carve-time test -r /etc/carve-time/secrets/keys.json
sudo stat -c '%U:%G %a %n' /etc/carve-time/secrets /etc/carve-time/secrets/keys.json
sudo -u carve-time env AUTH_KEY_FILE=/etc/carve-time/secrets/keys.json pnpm --dir /srv/carve-time/app auth:keys:check
```

预期目录由 `carve-time` 拥有且权限为 `700`，文件由 `carve-time` 拥有且权限为 `600`。最后一条命令以实际服务账户运行 FileKeyProvider 健康检查；将 `/srv/carve-time/app` 替换为项目部署目录。成功时只输出 Provider 健康状态，不会输出密钥材料。初始化和运行时均拒绝 root 进程。

在应用服务配置中设置：

```bash
AUTH_KEY_FILE=/etc/carve-time/secrets/keys.json
```

确保 systemd（或其他进程管理器）以 `carve-time` 身份启动应用，并且该账户能遍历密钥文件的所有父目录。不要通过给目录增加 group/other 权限来修复访问问题；应修正所有者或服务账户配置。不要以 root 运行 Web 应用。

## 文件系统防护

FileKeyProvider 要求应用以非 root 服务账户运行，密钥目录是规范化的真实路径，拒绝路径任意层级的符号链接；目录和密钥文件必须由当前应用服务账户拥有，目录权限为 `0700` 或更严格，文件权限为 `0600` 或更严格。密钥文件通过 `O_NOFOLLOW` 和非阻塞打开，再从同一文件句柄检查常规文件类型、所有者、权限和大小，并以 64 KiB 硬上限读取，避免检查后替换为符号链接或意外读取 FIFO。

初始化脚本要求目标目录预先存在、由当前服务账户拥有且权限受限。它使用独占创建，不覆盖已有文件；创建后同步文件和目录元数据。若文件已存在，命令会失败，不会覆盖或修改它。若部署在不支持 POSIX 所有者元数据或 `O_NOFOLLOW` 的平台，Provider 会 fail closed。

## 密钥备份与轮换

生成的 KEK 是随机 256-bit AES 密钥。请将密钥文件备份到独立的受控介质，并演练恢复；丢失 KEK 会导致已包装 DEK 无法解包。备份应保持同等或更严格的访问控制，且不得进入 Git、应用镜像或数据库。密钥轮换应先添加新版本、验证旧数据仍可解包，再切换活动版本；只有确认没有旧密钥引用后才能退役旧版本。

当前初始化命令生成 KEK 和 ECDSA P-256 服务器签名密钥。OPAQUE server setup 必须由最终选定的 OPAQUE 库按其正式 API 生成，不能用通用随机字节替代；将在 OPAQUE 登录实施阶段补充专用初始化/轮换命令。当前提交不会自动启用 OPAQUE 登录、设备恢复或 Secure API，也不会改变现有登录行为。不要将开发测试密钥用于生产。

## KEK 轮换设计规范

完整的轮换状态机、文件与数据库协调协议、故障恢复矩阵、重新包装和退役门槛见 [KEK 轮换设计与运维流程](./kek-rotation-runbook.md)。该文档是后续实现规范；当前尚未提供自动轮换或退役命令。实现完成并通过验收前，不要对真实密钥文件执行轮换或手工删除旧 KEK。

## KEK 轮换当前实现边界

当前 FileKeyProvider 已具备“新 KEK 写入、历史 KEK 解包”的基础行为：

1. 生成新的唯一 KEK ID 和 32-byte 随机材料，将新 KEK 追加到密钥文件的 `keys`，保留所有仍可能被引用的旧 KEK。
2. 将 `activeKekId` 切换到新 ID。新调用的 `wrapDek` 使用新 KEK；`unwrapDek` 根据 envelope 中的 `keyId` 查找旧 KEK，因此旧 envelope 仍可解包。
3. `getKeyProvider()` 会在每个 Node.js 进程内缓存 Provider 实例，不会监视或热加载密钥文件。更新文件后，必须按受控顺序重启所有应用进程，确保它们都加载同一份新密钥集合和活动 KEK；不能只更新文件而继续让旧进程运行。进程初始化 Provider 后若 `AUTH_KEY_FILE` 环境变量被改为另一条路径，工厂会明确报错要求重启，不会静默继续使用旧路径。
4. 在所有使用旧 KEK 包装的数据均已重新包装，且确认不存在仍需读取的旧 envelope、备份恢复点或离线任务后，才可从密钥文件中删除旧 KEK。删除后旧 envelope 将无法解包；这是不可逆的密钥退役动作。

目前该项目尚未实现自动 KEK 轮换命令、在线重新包装任务或退役前引用扫描。上面的行为由 Provider API 支持，并由单元测试覆盖，不代表已有自动化运维流程。不要手工删除旧 KEK 来“完成轮换”。

### 数据库版本元数据一致性（代码审查结论与当前限制）

`OpaqueServerKeyVersion` 是预留的数据库版本登记表，包含 key ID、purpose、algorithm 和生命周期状态；当前 FileKeyProvider 不会自动同步或校验该表。对 PR 当前分支的代码审查确认：

- `UserCredential.opaqueKeyId` 目前只定义在 Prisma Schema 和迁移中；当前注册/登录路由仍使用 `passwordHash`，没有 OPAQUE 注册记录写入、读取或密钥版本选择路径。因此它现在没有运行时引用。按目标架构，它应标识创建/验证该用户 OPAQUE registration record 所使用的 `OPAQUE_SERVER_SETUP` 版本，而不是 KEK 或服务器签名密钥。
- `SecureChannel.keyVersion` 目前也只定义在 Prisma Schema 和迁移中；当前没有 SecureChannel 创建、读取或解包实现。目标架构明确 traffic key 的包装使用 KEK，数据库需保存准确的 KEK version。因此该字段的预期语义应为包装 `wrappedTrafficKeys` 的 KEK ID；字段名 `keyVersion` 过于宽泛，建议在 SecureChannel 实现前改为 `kekKeyId`，避免与 OPAQUE setup/signing key 混淆。
- 上述字段目前均未通过数据库外键绑定到 `OpaqueServerKeyVersion`。当前没有实际记录需要迁移，也没有运行时写入路径可用于验证引用生命周期；本次审查不贸然添加外键或伪造引用数据。
- 新增的 partial unique index 只保证每种 purpose 最多一条 `ACTIVE` 元数据记录；它不证明该 ID 对应的密钥材料存在于 FileKeyProvider 文件中，也不保证每种 purpose 至少有一条 ACTIVE。
- 密钥文件仍是当前密钥材料及活动 KEK 的实际权威来源；数据库登记记录不能代替密钥文件。数据库中的 `ACTIVE / RETIRING / RETIRED` 也不能单独授权密钥退役。
- `pnpm auth:keys:register` 是受限的初始元数据登记命令：只补充缺失记录，不覆盖已有生命周期状态；当前只允许每种非 KEK 用途在文件中有一个版本，因为文件格式尚未为这些用途定义 active key selector。KEK 以文件中的 `activeKekId` 作为唯一活动版本，其余文件内 KEK 登记为 `RETIRING`。如果发现不一致、已退役密钥仍在文件中、活动 KEK 不匹配或无法唯一判断活动非 KEK 版本，命令会在事务中止且不修改数据库。
- `pnpm auth:keys:audit` 是只读一致性检查：逐项核对文件 key ID、purpose、algorithm 与数据库元数据；检查活动/退役状态与文件清单；核对文件活动 KEK 与数据库唯一活动 KEK。任何不一致都会以非零状态退出，不会打印密钥材料，也不会修改文件或数据库。
- 两个命令均要求 `AUTH_KEY_FILE` 和指向目标数据库的 `DATABASE_URL`。首次登记前应先对目标数据库执行迁移，再运行 register 和 audit。切勿将生产数据库 URL 用于本地测试。

macOS 本地首次验证示例（使用专用测试数据库）：

```bash
export AUTH_KEY_FILE="$HOME/.config/carve-time/secrets/keys.json"
mkdir -p "$(dirname "$AUTH_KEY_FILE")"
chmod 700 "$(dirname "$AUTH_KEY_FILE")"
# 仅在密钥文件尚不存在时初始化；已有文件不要重新生成或覆盖。
if [ ! -e "$AUTH_KEY_FILE" ]; then
  pnpm auth:keys:init "$AUTH_KEY_FILE"
fi
pnpm auth:keys:check

: "${AUTH_PERSISTENCE_TEST_DATABASE_URL:?请先设置专用 calendar_auth_test 数据库连接}"
export DATABASE_URL="$AUTH_PERSISTENCE_TEST_DATABASE_URL"
pnpm prisma migrate deploy
pnpm prisma generate
pnpm auth:keys:register
pnpm auth:keys:audit
```

初始化只在目标密钥文件不存在时执行；若文件已存在，不能重新初始化覆盖。注册命令只用于初始登记，不是轮换命令。当前还没有安全的 KEK 活动版本切换/引用扫描/退役命令，不要手工修改数据库状态来模拟轮换。

在 OPAQUE 和 SecureChannel 的实际创建/读取路径落地前，`UserCredential.opaqueKeyId` 与 `SecureChannel.keyVersion` 仍是预留字段，不允许用它们执行自动轮换或退役。后续应在对应功能阶段补齐用途严格匹配的引用约束（或等效数据库约束）、写入时的 purpose/algorithm 校验，以及只有零引用时才允许退役的事务化操作。OPAQUE Setup Key 的轮换还需遵循最终 OPAQUE 库定义的密钥兼容和凭据迁移语义，不能套用 KEK 的 DEK 重包装流程。

## PostgreSQL 认证状态事务

设备恢复状态操作必须使用 PostgreSQL 作为权威状态源，不得使用进程内存锁替代数据库并发控制。

- `completeRecoveryWithChallenge` 先按固定顺序锁定设备、Session、Challenge 行，再通过条件更新将仍有效的 `PENDING` Challenge 原子消费。Session 和 Challenge 的有效期在取得设备、Session、Challenge 全部行锁后，由 PostgreSQL `clock_timestamp()` 在最终条件消费更新时重新判定；消费时间戳也由数据库生成，避免应用实例时钟偏差及检查与更新之间的过期窗口。恢复完成回调在同一事务内执行；回调失败会回滚 Challenge 消费。
- `revokeAuthDevice` 在事务中锁定设备，并撤销其关联的全部 Session、活动 SecureChannel 和待处理 RecoveryChallenge，同时写入审计事件。
- 两条路径均先锁设备行，因此设备撤销与恢复竞争时会串行化；多实例部署也依赖同一 PostgreSQL 锁，而不是应用实例本地状态。
- 调用恢复完成回调时，必须在回调内完成需要与 Challenge 消费保持原子性的数据库写入；不得先提交消费，再在另一个事务创建 SecureChannel。

可选的 PostgreSQL 集成测试使用专用测试数据库，避免误操作开发/生产数据库。首次运行或新增迁移后，必须先把迁移部署到该测试数据库；`pnpm test` 本身只运行测试，不会自动迁移数据库：

```bash
export AUTH_PERSISTENCE_TEST_DATABASE_URL="postgresql://…/calendar_auth_test"
: "${AUTH_PERSISTENCE_TEST_DATABASE_URL:?请先设置专用测试数据库连接}"
export DATABASE_URL="$AUTH_PERSISTENCE_TEST_DATABASE_URL"
pnpm prisma migrate deploy
pnpm test
```

这里先将 `DATABASE_URL` 明确指向专用测试数据库，再执行迁移，避免误把测试迁移部署到日常开发数据库。未设置 `AUTH_PERSISTENCE_TEST_DATABASE_URL` 时，认证持久化集成测试会跳过；不要把生产数据库配置到此变量。


### 密钥文件原子替换基础模块（基础测试已通过；本轮强化待本地验收）

新增 `lib/security/atomic-key-file.ts`，为后续密钥轮换提供唯一受审查的文件替换入口：

- 使用 `getKeyFileSha256()` 获取受保护文件的 SHA-256 版本令牌。
- 使用 `replaceKeyFileAtomically()` 在同目录独占创建 0600 临时文件，写入并 fsync 后原子 rename，再 fsync 父目录。
- 通过 no-follow 打开目标文件，检查文件/目录类型、所有权、权限和文件大小；拒绝目标文件或父目录符号链接。
- 通过独占 lock file 串行化协作写入者，并在替换前再次校验预期摘要，避免陈旧快照覆盖更新。
- 普通异常时清理临时文件和锁；rename 已发生但目录 fsync 失败时明确报告结果不确定，并保留锁阻止后续写入。崩溃遗留锁不会自动清除，必须停止全部写入者、核验进程与文件/数据库状态后人工处理，具体步骤见 KEK runbook。
- 本轮增加同一快照的并发写入测试；并增加 Provider 工厂保护，防止运行中 `AUTH_KEY_FILE` 路径变化时静默继续使用缓存的旧 Provider。

该模块只负责安全替换字节内容，不解析 key file、不生成密钥、不改变活动 selector，也不执行轮换。调用方必须先完成 JSON schema 和密钥生命周期不变量校验。此前基础测试已由用户在 macOS 通过；本轮新增代码和测试尚待本地验收，完成前不要用于真实密钥文件。详细约束见 [KEK 轮换设计与运维流程](./kek-rotation-runbook.md)。


### Key material 的进程内存生命周期（审查补强）

- `FileKeyProvider` 的内部 `entries` 持有从密钥文件解码出的密钥 Buffer，生命周期与 Provider 实例一致。工厂在 Node.js 进程内缓存 Provider；当前没有热加载或显式销毁 API。因此密钥文件更新后必须停止并重新启动所有持有旧 Provider 的进程，不能期待文件变化自动清除旧内存副本。
- `getKey()` 返回独立的调用方所有 Buffer 副本。调用方必须在完成操作后尽快执行 `material.fill(0)`，不得把 `KeyMaterial` 长期缓存、写入日志、序列化或传入不受信任代码。清零副本不会影响 Provider 内部材料。
- Provider 初始化时，文件读取使用的临时 Buffer、分块副本和拼接后的原始字节 Buffer 会在读取结束后清零。JSON 解析完成后会尽快清空 `rawText` 变量引用；每条 Base64 材料解码后（包括解码失败时）会将解析对象中的 `material` 字段替换为空字符串，以缩短这些不可原地擦除的字符串引用生命周期。这只会尽力减少可达引用，不代表字符串底层存储已被覆写。每个已解码密钥在完成用途/算法校验前由初始化流程临时持有；若当前密钥校验失败，或后续条目/活动 KEK 校验失败，会清零尚未转移的 Buffer 及此前已加入临时 Map 的全部密钥 Buffer，并清空 Map。Base64 解码结果若格式校验失败，也会立即清零。只有整个文件验证成功后，密钥 Buffer 才转移给 Provider 实例。
- AES-GCM 的 `decipher.update()` 可能在认证标签由 `decipher.final()` 验证前产生临时明文。解包实现会在成功或失败路径清零 `update()`/`final()` 的中间输出 Buffer；只有验证成功后拼接产生的独立明文 Buffer 才会返回调用方。调用方仍须尽快清零返回值。此清理同样是 best-effort，无法约束 OpenSSL 内部副本。
- `wrapDek()`、`unwrapDek()` 和 `healthCheck()` 已在内部通过 `finally` 或紧邻检查完成后清零其临时 KEK 副本。`unwrapDek()` 返回的明文 DEK Buffer 归调用方所有；调用方必须在完成使用后尽快清零，并避免复制或长期保留。
- 这是尽力缩短 Buffer 驻留时间，不是可靠的进程内存擦除保证。Node.js/V8、JSON 解析、UTF-8 字符串、Base64 字符串、加密库内部和垃圾回收可能产生不可控副本；JavaScript 字符串不可原地清零。不能据此声称进程 dump、swap、崩溃转储或同 UID 内存读取风险已消除。
- 当前尚无 `KeyProvider.close()/destroy()` 生命周期协议；不要在 Provider 仍被请求使用时自行清空其内部 Map。当前可依赖的边界是受控终止并重启整个 Node.js 进程。若未来需要长时间运行进程内轮换或热替换，必须先设计并发请求排空、旧 Provider 引用失效、密钥 Buffer 清理和失败回滚的生命周期协议。
- 当前尚未发现业务路由调用 `getKey()`、`wrapDek()` 或 `unwrapDek()` 的完整持久化消费路径；这些 API 仍是基础设施能力。任何新增调用点都必须遵守调用方 Buffer 清理契约，并通过测试验证异常路径也会清理临时副本。
