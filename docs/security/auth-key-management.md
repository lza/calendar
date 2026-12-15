# 认证密钥文件初始化

生产环境的密钥文件必须放在项目目录之外的受限目录中。不要把密钥文件提交到 Git、复制进容器镜像或放入数据库。应用进程应使用专用、非 root 的 Linux 服务账户运行。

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

## KEK 轮换当前实现边界

当前 FileKeyProvider 已具备“新 KEK 写入、历史 KEK 解包”的基础行为：

1. 生成新的唯一 KEK ID 和 32-byte 随机材料，将新 KEK 追加到密钥文件的 `keys`，保留所有仍可能被引用的旧 KEK。
2. 将 `activeKekId` 切换到新 ID。新调用的 `wrapDek` 使用新 KEK；`unwrapDek` 根据 envelope 中的 `keyId` 查找旧 KEK，因此旧 envelope 仍可解包。
3. `getKeyProvider()` 会在每个 Node.js 进程内缓存 Provider 实例，不会监视或热加载密钥文件。更新文件后，必须按受控顺序重启所有应用进程，确保它们都加载同一份新密钥集合和活动 KEK；不能只更新文件而继续让旧进程运行。
4. 在所有使用旧 KEK 包装的数据均已重新包装，且确认不存在仍需读取的旧 envelope、备份恢复点或离线任务后，才可从密钥文件中删除旧 KEK。删除后旧 envelope 将无法解包；这是不可逆的密钥退役动作。

目前该项目尚未实现自动 KEK 轮换命令、在线重新包装任务或退役前引用扫描。上面的行为由 Provider API 支持，并由单元测试覆盖，不代表已有自动化运维流程。不要手工删除旧 KEK 来“完成轮换”。

### 数据库版本元数据一致性（当前限制）

`OpaqueServerKeyVersion` 是预留的数据库版本登记表，包含 key ID、purpose、algorithm 和生命周期状态；但当前 FileKeyProvider 不会自动同步或校验该表。当前 `SecureChannel.keyVersion` 和 `UserCredential.opaqueKeyId` 也尚未通过数据库外键绑定到该表。因此：

- 密钥文件是当前 KEK 材料和活动 KEK 的实际权威来源；数据库登记记录不能代替密钥文件，也不能证明对应密钥材料存在。
- `ACTIVE / RETIRING / RETIRED` 状态目前只是元数据字段，尚无数据库约束确保每个 purpose 仅有一个 ACTIVE，也没有通用逻辑阻止被引用的版本进入 RETIRED。
- 在实现一致性检查和引用约束之前，不应把数据库状态当作退役许可。轮换/退役必须由人工核对文件与数据库记录，并保留可恢复备份。

后续实现应补齐：数据库与密钥文件的双向一致性检查、每个用途唯一活动版本约束、引用记录的外键/索引或明确的引用扫描，以及只有零引用时才允许退役的事务化操作。OPAQUE Setup Key 的轮换还需遵循最终 OPAQUE 库定义的密钥兼容和凭据迁移语义，不能简单套用 KEK 的 DEK 重包装流程。

## PostgreSQL 认证状态事务

设备恢复状态操作必须使用 PostgreSQL 作为权威状态源，不得使用进程内存锁替代数据库并发控制。

- `completeRecoveryWithChallenge` 先按固定顺序锁定设备、Session、Challenge 行，再通过条件更新将仍有效的 `PENDING` Challenge 原子消费。Session 和 Challenge 的有效期在取得设备、Session、Challenge 全部行锁后，由 PostgreSQL `clock_timestamp()` 在最终条件消费更新时重新判定；消费时间戳也由数据库生成，避免应用实例时钟偏差及检查与更新之间的过期窗口。恢复完成回调在同一事务内执行；回调失败会回滚 Challenge 消费。
- `revokeAuthDevice` 在事务中锁定设备，并撤销其关联的全部 Session、活动 SecureChannel 和待处理 RecoveryChallenge，同时写入审计事件。
- 两条路径均先锁设备行，因此设备撤销与恢复竞争时会串行化；多实例部署也依赖同一 PostgreSQL 锁，而不是应用实例本地状态。
- 调用恢复完成回调时，必须在回调内完成需要与 Challenge 消费保持原子性的数据库写入；不得先提交消费，再在另一个事务创建 SecureChannel。

可选的 PostgreSQL 集成测试使用专用测试数据库，避免误操作开发/生产数据库：

```bash
export AUTH_PERSISTENCE_TEST_DATABASE_URL="postgresql://…/calendar_auth_test"
pnpm test
```

未设置该变量时，认证持久化集成测试会跳过；不要把生产数据库配置到此变量。
