# 认证密钥文件初始化

生产环境的密钥文件必须放在项目目录之外的受限目录中。不要把密钥文件提交到 Git、复制进容器镜像或放入数据库。

初始化示例（Linux；将 `carve-time` 替换为实际应用服务账户）：

```bash
sudo install -d -o carve-time -g carve-time -m 0700 /etc/carve-time/secrets
sudo -u carve-time pnpm auth:keys:init /etc/carve-time/secrets/keys.json
sudo chmod 0600 /etc/carve-time/secrets/keys.json
```

FileKeyProvider 要求密钥目录权限为 0700 或更严格，密钥文件权限为 0600 或更严格，并拒绝符号链接；运行时通过 no-follow 文件打开标志和文件句柄元数据检查，避免检查后文件被替换为符号链接。目录应由应用服务账户拥有，避免通过放宽权限让其他系统用户读取密钥。

生成的 KEK 是随机 256-bit AES 密钥。初始化脚本采用独占创建，不会覆盖已有文件。请将密钥文件备份到独立的受控介质，并演练恢复；丢失 KEK 会导致已包装 DEK 无法解包。密钥轮换应先添加新版本、验证旧数据仍可解包，再切换活动版本；只有确认没有旧密钥引用后才能退役旧版本。

当前初始化命令生成 KEK 和 ECDSA P-256 服务器签名密钥。OPAQUE server setup 必须由最终选定的 OPAQUE 库按其正式 API 生成，不能用通用随机字节替代；将在 OPAQUE 登录实施阶段补充专用初始化/轮换命令。当前提交不会自动启用 OPAQUE 登录、设备恢复或 Secure API，也不会改变现有登录行为。不要将开发测试密钥用于生产。

## PostgreSQL 认证状态事务

设备恢复状态操作必须使用 PostgreSQL 作为权威状态源，不得使用进程内存锁替代数据库并发控制。

- `completeRecoveryWithChallenge` 先按固定顺序锁定设备、Session、Challenge 行，再通过条件更新将仍有效的 `PENDING` Challenge 原子消费。恢复完成回调在同一事务内执行；回调失败会回滚 Challenge 消费。
- `revokeAuthDevice` 在事务中锁定设备，并撤销其关联的全部 Session、活动 SecureChannel 和待处理 RecoveryChallenge，同时写入审计事件。
- 两条路径均先锁设备行，因此设备撤销与恢复竞争时会串行化；多实例部署也依赖同一 PostgreSQL 锁，而不是应用实例本地状态。
- 调用恢复完成回调时，必须在回调内完成需要与 Challenge 消费保持原子性的数据库写入；不得先提交消费，再在另一个事务创建 SecureChannel。

可选的 PostgreSQL 集成测试使用专用测试数据库，避免误操作开发/生产数据库：

```bash
export AUTH_PERSISTENCE_TEST_DATABASE_URL="postgresql://…/calendar_auth_test"
pnpm test
```

未设置该变量时，认证持久化集成测试会跳过；不要把生产数据库配置到此变量。
