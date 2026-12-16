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

This control currently protects password-reset email only. It does not replace per-IP, per-email, or per-account rate limits and does not impose quotas on unrelated email workflows. The budget counts attempts handed to the SMTP transport, not confirmed inbox delivery. A successful SMTP response is treated as successful only when Nodemailer reports the intended recipient in its accepted-recipient list; this means the relay accepted the message, not that the inbox received it. A transport error can be ambiguous (for example, the relay may have accepted the message before the connection failed), so the password-reset token is preserved after a send error. The token remains unguessable, expires normally, and is replaced by the next permitted reset request. This avoids sending a link that the application has already invalidated.

The control row is seeded by the database migration. Do not delete it manually. Changing the policy environment variables takes effect on subsequent requests; no restart is required unless the deployment process snapshots environment configuration.


## Token lifecycle and ambiguous SMTP outcomes

- A send attempt is counted before invoking Nodemailer.
- If Nodemailer reports the recipient as accepted, the breaker records success. If persisting that outcome fails, the token is preserved because the email may already be in the recipient's inbox; the half-open lease expires naturally if it cannot be cleared.
- If Nodemailer throws or does not report the recipient as accepted, the breaker records failure. The token is also preserved because a transport-level error does not always prove that the relay did not accept the message. The user can use the link if the message was delivered; otherwise the unguessable token expires after its normal 30-minute lifetime and is replaced by a later permitted request.
- Reset-token lookup and one-time consumption compare expiry against PostgreSQL `clock_timestamp()`, rather than the application host clock. Consumption is repeated inside the transaction after locking the user row, so an expired token cannot be used merely because it was valid during the initial lookup.
