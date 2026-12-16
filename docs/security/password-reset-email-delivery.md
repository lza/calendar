# Password-reset email delivery budget and circuit breaker

Password-reset email delivery is guarded by one PostgreSQL control row shared by all application instances.

## Default policy

| Setting | Default | Environment variable |
|---|---:|---|
| Global attempt budget | 100 attempts per rolling hour | `PASSWORD_RESET_EMAIL_HOURLY_BUDGET` |
| Consecutive SMTP failures to open | 5 | `PASSWORD_RESET_EMAIL_FAILURE_THRESHOLD` |
| Open duration | 5 minutes | `PASSWORD_RESET_EMAIL_CIRCUIT_OPEN_MS` |
| Half-open probe lease | 60 seconds | `PASSWORD_RESET_EMAIL_PROBE_LEASE_MS` |

The hourly window starts at the first attempt after the previous window expires; it is not aligned to a wall-clock hour. Every reserved SMTP attempt consumes budget, including failed attempts. Requests denied by the budget or breaker do not call SMTP.

## State and failure behavior

- PostgreSQL row locking serializes reservations and outcome updates across application instances.
- When the breaker is open, sends are rejected until the open interval expires.
- After the interval, one request may acquire a time-limited half-open probe lease. Other requests are rejected while that lease is active.
- A successful probe closes the breaker and resets the consecutive failure count. A failed probe reopens it for the configured duration.
- Expired probe leases recover automatically if an application process exits before recording an outcome.
- Database errors or a missing singleton control row fail closed: the request does not send email.
- The breaker records only counters and timestamps. Application logs must not include recipient addresses, reset tokens, reset URLs, SMTP credentials, or raw Nodemailer errors.

The SMTP transport timeouts remain 10 seconds for connection, 10 seconds for greeting, and 15 seconds for socket activity. The default 60-second probe lease intentionally exceeds those individual timeout values.

## Scope and limitations

This control currently protects password-reset email only. It does not replace per-IP, per-email, or per-account rate limits and does not impose quotas on unrelated email workflows. The budget counts attempts handed to the SMTP transport, not confirmed inbox delivery. A successful SMTP response means the relay accepted the message; it cannot guarantee final delivery.

The control row is seeded by the database migration. Do not delete it manually. Changing the policy environment variables takes effect on subsequent requests; no restart is required unless the deployment process snapshots environment configuration.
