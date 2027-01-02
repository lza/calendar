# Authentication request input boundaries

The public password-authentication endpoints and authenticated account JSON mutation endpoints use a bounded streaming reader before JSON parsing:

- `POST /api/auth/login`
- `POST /api/auth/register`
- `POST /api/auth/forgot-password`
- `POST /api/auth/reset-password`
- `PATCH /api/account/password`
- `PATCH /api/account/profile`

The maximum request body is 16 KiB. The reader checks a valid declared `Content-Length` as an early rejection hint and independently counts bytes actually received, so chunked requests and missing or misleading length headers remain bounded. Oversized bodies return HTTP 413; malformed JSON or invalid UTF-8 returns HTTP 400. Schema validation still runs after parsing and remains responsible for field types, lengths, and allowed keys.

The size limit is deliberately shared across these endpoints to keep the boundary predictable. It is not a substitute for per-IP/per-account rate limiting, password KDF limits, or reverse-proxy request limits; deployments should also configure an appropriate ingress body-size ceiling.

The streaming reader clears temporary byte buffers after parsing and on the oversized-body path. JavaScript strings and parsed values are immutable/managed by the runtime and cannot be reliably zeroized.


## Regression coverage

The bounded reader tests also cover invalid configured limits and a request stream that errors while being read. Stream read failures are treated as invalid request bodies rather than escaping as an unhandled route error; temporary chunks already read are cleared.

The opt-in isolated HTTP integration test sends an oversized JSON body to all four public password-auth endpoints and, after obtaining a valid isolated test session, both authenticated account mutation endpoints; each must return HTTP 413. These checks run only with `OPAQUE_HTTP_TEST_ENABLED=true` and the dedicated authentication test database. They do not replace ingress-level body-size limits.
