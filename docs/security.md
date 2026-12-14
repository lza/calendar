# 安全配置说明

## HTTP 与 HTTPS

- 本地开发（NODE_ENV=development）继续使用 http://localhost:3000，不会强制跳转 HTTPS。
- 生产环境自动将 HTTP 请求以 308 重定向到 HTTPS，并返回 HSTS（max-age=31536000）。
- 生产环境的 TLS 应由应用服务器或可信反向代理终止。反向代理必须正确设置并覆盖 X-Forwarded-Proto，不能让外部客户端自行控制该请求头。
- 不要在不支持 HTTPS 的本地或临时环境中设置生产环境变量 NODE_ENV=production。
- HSTS 仅在生产环境响应中发送；本地 HTTP 调试不受影响。

## Cookie 与会话

认证 Cookie 保持 HttpOnly、SameSite=Lax、Path=/；Secure 仅在生产环境启用。会话令牌仍使用高熵随机值，数据库只存储 SHA-256 摘要。

## API 来源校验

所有修改状态的 API 请求（POST、PUT、PATCH、DELETE）都会校验 Origin；没有 Origin 时回退检查 Referer 和 Fetch Metadata。缺少全部来源信息或来源不匹配时会收到 403。Cookie 的 SameSite 策略仍作为纵深防御，不应移除来源校验。

## 认证接口限流

登录、注册、忘记密码、重置密码和登录后的密码修改使用 PostgreSQL 持久化限流桶。桶键只保存 SHA-256 摘要，不保存原始 IP 或邮箱。

当前阈值：
- 登录：每 IP 30 次 / 15 分钟；每邮箱 10 次 / 15 分钟。成功登录后清除对应 IP 和邮箱桶。
- 注册：每 IP 8 次 / 1 小时；每邮箱 5 次 / 1 小时。
- 忘记密码：每 IP 10 次 / 1 小时；每邮箱 3 次 / 1 小时。
- 重置密码：每 IP 10 次 / 1 小时。
- 修改密码：每 IP 30 次 / 1 小时；每账号 10 次 / 1 小时。

限流依赖 PostgreSQL。更新已有数据库时执行 pnpm prisma generate && pnpm db:deploy；全新环境按项目初始化流程执行 pnpm db:init。多实例部署可共享数据库限流状态。

如果应用位于反向代理之后，必须让代理覆盖 X-Real-IP 或 X-Forwarded-For，并且只信任来自该代理的请求头；否则客户端可能伪造 IP 以绕过 IP 维度限流。不要将登录请求体、密码、重置令牌或 Cookie 写入应用日志、代理访问日志或错误追踪事件。
