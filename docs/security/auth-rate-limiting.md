# 认证接口限流与客户端 IP 信任边界

## 客户端 IP

Next.js Route Handler 收到的标准 `Request` 不提供可直接信任的 TCP 对端地址。因此应用**不会默认信任** `X-Real-IP` 或 `X-Forwarded-For`。

只有当部署在可信反向代理之后，并且该代理会从实际 TCP 对端地址重新写入（覆盖，而不是追加或保留客户端传入值）`X-Real-IP` 时，才配置：

```bash
AUTH_TRUSTED_CLIENT_IP_HEADER=x-real-ip
```

应用只接受合法的单个 IPv4/IPv6 地址；不接受逗号分隔的地址列表，也不回退到 `X-Forwarded-For`。如果变量未设置或配置值不受支持，客户端 IP 统一归入 `unknown` 桶。这是 fail-closed 的安全默认值，但会使所有请求共享 IP 限流额度；正式部署必须先确认代理覆盖行为并配置该变量。

反向代理必须：
- 丢弃客户端提供的 `X-Real-IP`，使用代理实际观察到的 TCP 对端 IP 重写该头。
- 不允许绕过代理直接访问应用监听端口。
- 保证代理到应用的网络路径受控，避免其他内部客户端伪造该头。
- 不要仅因为请求带有 `X-Forwarded-For` 就将其视为可信来源。

如果代理无法满足上述条件，保持变量未设置，并在网络层限制应用只能由可信代理访问；不要改回直接读取任意转发头。

## 限流行为

当前限流按 PostgreSQL 持久化桶计数，使用单条 `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` 更新同一桶，因此同一桶的并发请求由数据库行冲突串行化，不依赖单个 Node.js 进程内存。

| 接口 | IP 维度 | 邮箱维度 |
|---|---:|---:|
| 登录 | 30 次 / 15 分钟 | 10 次 / 15 分钟 |
| 注册 | 8 次 / 1 小时 | 5 次 / 1 小时 |
| 忘记密码 | 10 次 / 1 小时 | 3 次 / 1 小时 |
| 个人资料 PATCH | 30 次 / 1 小时 | 20 次 / 1 小时（用户 ID） |
| 头像 POST / DELETE | 30 次 / 1 小时 | 10 次 / 1 小时（用户 ID） |

邮箱在进入限流前已由 Zod 规范化为 trim + lowercase。IP 与邮箱桶分别计数；命中任一维度即拒绝。成功登录和成功注册均不会清空计数，计数只会在窗口自然滚动后重置。

限流记录的过期清理按每 100 次已消费桶尝试触发，即使请求已被限流拒绝也会参与触发；清理是 best-effort，删除超过 48 小时未更新的记录。该机制限制长期累积，但不是对恶意分布式高基数流量的硬性存储配额。

个人资料与头像写入同样使用 PostgreSQL 持久化限流桶。Profile PATCH 在读取 JSON 前限流；Avatar POST 在读取 multipart body 前限流，Avatar DELETE 在数据库更新前限流。命中任一 IP / user 桶返回 429、`Retry-After` 与 `Cache-Control: no-store`。当前 PostgreSQL 集成测试覆盖同一桶 40 个并发消费时仅放行配置的 7 次，并核对数据库计数；尚无独立 Route 层测试直接断言 429 时 profile/avatar 数据未改变。

### 随仓库 Caddy 部署的可信 IP 传递

Ubuntu 部署脚本生成的 Caddy `reverse_proxy` 会使用 `{remote_host}` 覆盖 `X-Real-IP`，并将 `AUTH_TRUSTED_CLIENT_IP_HEADER=x-real-ip` 写入应用 `.env`。因此该部署拓扑下应用只信任 Caddy 覆盖后的对端地址，不采信客户端原始同名头。若 Caddy 前面还有云负载均衡 / CDN，`{remote_host}` 代表 Caddy 实际 TCP 对端，可能是上游代理而非最终用户；在确认并配置可信代理链之前，不应把它描述为最终用户 IP。其他部署方式默认留空，只有确认代理覆盖行为后才启用。

## 密码重置并发保护

忘记密码请求在同一数据库事务中锁定对应用户行、检查最近一分钟是否已有 Token，并在允许时替换旧 Token、创建新 Token。用户行锁是同一账户请求的串行化点；邮件只在事务提交后发送，避免持锁等待 SMTP。发送失败时按本次 Token 的唯一哈希删除，不会删除其他请求创建的 Token。该冷却控制是账户级节流，不替代 IP/邮箱限流或邮件服务商配额。

并发集成测试使用两个同时发起的请求竞争同一用户，断言只有一个取得 Token 预留资格，且数据库中仅保留一个 Token。需要设置 `AUTH_PERSISTENCE_TEST_DATABASE_URL` 才会实际执行。

## 限流桶并发验证

PostgreSQL 集成测试通过生产使用的 `consumeAuthRateLimitBucket()` 执行同一限流桶的并发消费，并核对放行数量及数据库最终计数。测试使用独立随机 key，完成后删除测试记录；需要设置 `AUTH_PERSISTENCE_TEST_DATABASE_URL` 才会实际执行。

## 验证与运维

- 任何生产代理配置变更，都应验证代理会覆盖 `X-Real-IP`，并从公网请求尝试伪造该头，确认应用仍按真实来源 IP 计数。
- 不要通过客户端可控的 `X-Forwarded-For`、`Forwarded` 或自定义请求字段来绕过代理信任边界。
- 当前限流计数存储在 PostgreSQL，所有应用实例共享同一计数；数据库不可用时认证接口无法可靠执行限流，应保持失败关闭，而不是回退到进程内存计数。
- 该限流策略不替代 WAF、代理层连接/请求速率限制、邮件服务商配额或异常流量监控。

## Account profile / avatar 写入拒绝路径测试

PostgreSQL 集成测试将隔离 Drizzle database client 注入共享 `enforceAuthRateLimit()`，验证超过用户桶额度时返回 429、包含 `Retry-After` 与 `Cache-Control: no-store`，且模拟 Route Handler 的 guard 不会继续执行用户字段更新。该测试覆盖共享 enforcement 层与写入守卫语义，不等同于真实 Next.js HTTP Route Handler E2E；Route 源码同时核对了限流调用位于 body parser / Drizzle update 之前。

## 认证 API 响应缓存策略

Next.js 全局响应头配置对 `/api/auth/:path*` 统一添加 `Cache-Control: no-store`。该策略在框架响应边界生效，覆盖所有 14 个认证 Route Handler 的成功、早期返回和错误分支，包括 prototype disabled、限流拒绝、请求体解析错误、字段校验错误、身份验证失败、冲突、无效 token 与 5xx；不依赖每个业务分支单独设置响应头。认证 Route Handler 不应通过其他配置覆盖此策略。

单元测试直接检查 Next.js 配置中认证路径规则存在且值严格为 `no-store`。个别敏感响应仍可显式设置同一值；框架级规则作为兜底。

## OPAQUE 邮箱恢复发起的并发语义

邮箱恢复入口使用 IP 与规范化邮箱双桶限流（分别 10 次 / 小时、3 次 / 小时）。通过邮箱限流后，`startOpaqueAccountRecovery()` 在同一事务内先锁定 User，再锁定 UserCredential；随后撤销该用户所有仍处于进行中的旧恢复事务，并创建新的恢复事务与 token digest。因而同一用户的并发发起由 User 行锁串行化，最终只保留一个可继续的活动事务；先前邮件即使延迟到达，其 token 也会因旧事务已撤销而无法确认。

该设计没有额外独立的用户级时间冷却；目前由邮箱桶的 3 次 / 小时限制发起频率，User 行锁负责状态互斥而非限流。PostgreSQL 集成测试分别覆盖顺序重发撤销旧事务，以及并发发起后仅一个活动事务、仅对应 token 可确认。不要将 User 行锁描述为冷却窗口。
