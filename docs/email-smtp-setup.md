# 腾讯企业邮箱 SMTP 配置（当前批准方向）

密码找回邮件采用腾讯企业邮箱 SMTP + Nodemailer；不使用 Resend。个人邮箱仅可用于隔离的本地测试适配，不是生产默认方案。

## 环境变量

在项目根目录的 `.env` 中配置：

```dotenv
SMTP_HOST=smtp.exmail.qq.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your-mailbox@your-domain.com
SMTP_PASS=邮箱服务商提供的SMTP授权码
# 可选；不填写时使用 SMTP_USER 作为发件人
SMTP_FROM="雕刻时光 <your-mailbox@your-domain.com>"
APP_URL=http://localhost:3000
```

不要把真实邮箱密码或 SMTP 授权码提交到 Git，也不要将它们发送到聊天或公开渠道。

## 腾讯企业邮箱配置注意事项

生产配置必须以腾讯企业邮箱管理后台当前提供的 SMTP 主机、端口、TLS 模式和授权码要求为准；示例域名与账号必须替换为已验证的企业邮箱配置。不得将个人邮箱示例作为生产配置。

## 非生产测试适配器参考

| 邮箱服务 | SMTP_HOST | 端口 | SMTP_SECURE |
| --- | --- | ---: | --- |
| QQ 邮箱 | smtp.qq.com | 465 | true |
| 网易 163 邮箱 | smtp.163.com | 465 | true |
| Gmail | smtp.gmail.com | 465 | true |
| Outlook / Microsoft 365 | smtp.office365.com | 587 | false |

邮箱服务商可能要求先在网页邮箱设置中开启 SMTP/IMAP/POP 服务，并单独生成客户端授权码或应用专用密码。请以邮箱服务商当前的官方说明为准。对于 587 端口，使用 STARTTLS（`SMTP_SECURE=false`）；465 端口使用 TLS（`SMTP_SECURE=true`）。

## 配置步骤

1. 在个人邮箱设置中开启 SMTP 服务。
2. 生成 SMTP 授权码/应用专用密码。
3. 将邮箱服务器地址、端口、邮箱账号和授权码填入本地 `.env` 或部署平台的环境变量。
4. 将 `APP_URL` 设置为用户实际访问网站的完整地址。
5. 重启应用，提交一次找回密码请求，确认邮件能够正常送达。

如果发送失败，请检查 SMTP 服务是否已开启、授权码是否正确、端口与 TLS 配置是否匹配，以及部署环境是否允许向 SMTP 服务器建立出站连接。部分云平台会限制 SMTP 出站端口。
