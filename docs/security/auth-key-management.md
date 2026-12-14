# 认证密钥文件初始化

生产环境的密钥文件必须放在项目目录之外的受限目录中。不要把密钥文件提交到 Git、复制进容器镜像或放入数据库。

初始化示例（Linux）：

```bash
sudo install -d -o root -g carve-time -m 0700 /etc/carve-time/secrets
sudo -u carve-time pnpm auth:keys:init /etc/carve-time/secrets/keys.json
sudo chown root:carve-time /etc/carve-time/secrets/keys.json
sudo chmod 0640 /etc/carve-time/secrets/keys.json
```

> 当前 FileKeyProvider 的默认策略要求密钥文件权限为 0600 或更严格、目录权限为 0700 或更严格。若由 root 创建并交付给应用组读取，请在后续实现中显式配置受控组读取策略；不要自行放宽权限检查。

生成的 KEK 是随机 256-bit AES 密钥。该脚本使用独占创建，不会覆盖已有文件。请将密钥文件备份到独立的受控介质，并演练恢复；丢失 KEK 会导致已包装 DEK 无法解包。密钥轮换应先添加新版本、验证解包旧数据，再切换活动版本，最后在确认没有旧密钥引用后退役旧版本。

目前此提交只提供 FileKeyProvider 基础能力和元数据表，不会自动启用 OPAQUE 登录、设备恢复或 Secure API，也不会改变现有登录行为。不要将开发测试密钥用于生产。
