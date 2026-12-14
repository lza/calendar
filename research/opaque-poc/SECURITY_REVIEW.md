# Production security review — Chrome-first OPAQUE / SecureChannel

**Status:** research findings and release gates only. This document does not authorize production rollout. The current HTTP demo remains intentionally insecure in several places and must never be exposed beyond a developer workstation.

## Scope and validated evidence

The user selected Chrome-first support on macOS and explicitly deferred Safari, Firefox, and Edge testing. Manual Chrome validation reported successful IndexedDB persistence of a non-extractable P-256 device key, page-reload recovery, full Chrome-process-restart recovery, independent channels in two tabs, and cross-tab revocation. The 19-test Node suite was also reported passing before the latest protocol change.

Those results validate the demonstrated paths in the local single-process prototype. They do **not** establish production authentication, distributed consistency, production key management, XSS resistance, or complete API coverage.

## Code-review finding addressed in this branch

### High: device signature did not authenticate the client ECDH public key

Previously, the device signed only the server challenge. The completion request separately carried `clientEphemeralSpki`. A party able to substitute that field after observing the device signature could cause the server to derive its channel secret with a different ECDH public key. The legitimate browser would derive with its own ephemeral private key, so the resulting channel would not be the one the device intended to establish.

**Change made:** the device now signs the canonical transcript `{ challenge, clientEphemeralSpki }`; the server verifies that same transcript before deriving the shared secret. The browser demo and Node HTTP/unit test helpers were updated, and a regression test attempts to substitute a different ephemeral public key. This change still requires a fresh local test run and Chrome manual recovery run.

## Production blockers — must be resolved before any real user traffic

### P0 — Authentication and trust anchors

1. **Remove demo authentication.** `POST /api/poc/session` currently manufactures a local demo session for a fixed user. Production identity must come only from the existing authenticated server session after OPAQUE login; never from request JSON, headers supplied by the client, or a client-selected user ID.
2. **Replace the committed signing-key fixture.** The demo's matching server signing private key is committed in source. Generate a production key outside the application repository and keep it in a managed secret/KMS/HSM boundary. The public key pin must have a defined trusted distribution, overlap/rotation, revocation, and recovery process. A public key shipped in trusted application code is only as trustworthy as the integrity of that code-delivery path.
3. **Keep TLS mandatory.** Application encryption does not replace HTTPS. Use secure cookies in production (`Secure; HttpOnly; SameSite`) and validate the externally configured origin behind trusted proxies.
4. **Define XSS defenses.** A same-origin script running in the page can invoke the device key and read plaintext before encryption. Non-extractable keys do not make a compromised origin safe. CSP, output encoding, dependency controls, and a strict script policy remain essential.

### P0 — Atomic state and lifecycle

1. Move users, devices, sessions, challenges, channels, key versions, and revocation state into durable storage with explicit ownership and expiry.
2. Consume a challenge atomically (for example, a conditional database update from `issued` to `consumed`) so two workers cannot both complete it.
3. Enforce replay windows atomically across workers/instances. The current in-memory `ReplayWindow` is process-local and is not safe as a multi-instance replay authority.
4. Make device revocation a transaction that marks the device revoked and invalidates every active channel. Every secure request must check current device/session/channel status, not only a stale in-memory channel object.
5. Enforce server-side session expiry and revocation. The demo cookie's browser Max-Age is not a substitute for server-side expiration.

### P0 — Secure API boundary

1. Do not expose a plaintext fallback for authenticated business APIs. Define one audited secure-envelope boundary and route every authenticated operation through it.
2. Authenticate and authorize each decrypted operation using the existing server-side role/ownership rules. Encryption is not authorization.
3. Bind the complete canonical request context into AAD: protocol version, channel, direction, method, normalized route, canonical query, content type, sequence, and relevant request metadata. Bind response status and response content type as well. Reject ambiguous path/query normalization.
4. Specify encrypted error responses and behavior for malformed envelopes, expired channels, authorization failures, and key rotation. Avoid leaking sensitive distinctions through error details.
5. Define a separate chunked authenticated-encryption protocol for avatar/file uploads and downloads; do not buffer unbounded binary bodies in JSON envelopes.
6. Keep Origin/CSRF validation, rate limiting, request-size limits, audit logging, and TLS around the gateway. The local demo's Origin check is not a production reverse-proxy/origin policy.

### P0 — OPAQUE lifecycle and legacy-user migration

1. Persist OPAQUE registration records and versioned server setup material securely. Design backup, restore, rotation, and account-recovery behavior before deployment.
2. Keep OPAQUE `session_key`, export key, and traffic keys separate. Do not persist OPAQUE session keys or log any secret material.
3. For first-login migration, verify the legacy password using the existing verifier, then perform OPAQUE registration with the password on the client and persist the resulting registration record. Use an atomic compare-and-swap/version transition so concurrent logins cannot overwrite newer credentials.
4. Never store or transmit the plaintext password as a migration artifact. TLS remains mandatory because the legacy verification and OPAQUE messages still traverse the network.
5. Define failure and rollback states: legacy verification succeeds but OPAQUE registration is interrupted; multiple tabs race; a session expires mid-migration; a user changes password during migration; or a legacy verifier is already upgraded. Avoid silently downgrading an OPAQUE account to legacy authentication.
6. Preserve account-level rate limits, lockouts, password-reset policy, session invalidation, and audit events across the migration.

## Additional hardening before a production implementation

- Add per-user/device enrollment limits, challenge issuance throttles, and anomaly monitoring.
- Define trusted device naming, listing, last-used timestamps, explicit replacement/re-enrollment authorization, and recovery after device loss.
- Specify key/channel lifetimes, rotation triggers, sequence exhaustion behavior, and graceful in-flight request handling.
- Ensure client and server canonical serialization is byte-for-byte specified and tested with malformed/duplicate fields.
- Consider response replay protection and strict response-to-request sequence correlation on the client.
- Bound all decoded Base64 fields and reject non-canonical encodings before expensive cryptographic operations.
- Review browser storage backup/restore and profile cloning: a structured-cloned non-extractable CryptoKey is not guaranteed to be hardware-bound or immune to malware operating as the user.
- Add structured security telemetry without logging passwords, OPAQUE records, session/export/traffic keys, device private keys, or plaintext payloads.

## Recommended implementation order

1. Finish this isolated protocol review and regression tests.
2. Write the production threat model and data/state schema (no production code changes yet).
3. Decide the server key-management and OPAQUE server-setup lifecycle.
4. Implement a production-grade shared challenge/replay/device state service with concurrency tests.
5. Design and test the authenticated secure API gateway on one non-sensitive sample endpoint, with no plaintext fallback.
6. Design first-login legacy migration as an explicit state machine and test interruption/concurrency cases.
7. Only after review, split the formal authentication and API-encryption implementation into separately reviewable PRs.

**Decision:** keep PR #69 Draft. Do not merge this prototype or enable it for real users based solely on the successful Chrome demo.
