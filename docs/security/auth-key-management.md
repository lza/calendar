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
