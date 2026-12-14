# OPAQUE browser / Node.js proof of concept

This isolated research harness does not modify the production login flow, Prisma
schema, root package.json, or root pnpm lockfile.

## Candidate and scope

- Candidate: `@serenity-kit/opaque@1.1.0`, pinned for reproducibility.
- Verifies OPAQUE registration/login, client/server session-key equality, static
  server-key consistency, HKDF-SHA-256 directional keys, AES-256-GCM envelopes,
  AAD binding, nonce construction, and a replay-window primitive.
- This package version represents its session key as URL-safe Base64 encoding
  64 bytes; the POC decodes it before importing it into HKDF.
- Browser demo verifies a non-extractable ECDSA P-256 CryptoKey in IndexedDB can
  be used after reload, plus browser-native HKDF/AES-GCM.
- This is not production authentication or a production SecureChannel.

## Node.js tests

```sh
pnpm --dir research/opaque-poc install
pnpm --dir research/opaque-poc test
```

Tests use ephemeral OPAQUE setup and in-memory credentials only. They do not
access the calendar database or production environment variables.

## Browser device-key and Web Crypto smoke tests

```sh
pnpm --dir research/opaque-poc browser
```

Open http://localhost:4179 in the current stable Chrome release (Chrome-first
support scope). Generate the device key once, reload, then sign a fresh
challenge. Run the browser-channel button. Record Chrome version, OS, each
action, and errors. Safari, Firefox, and Edge are outside the planned validation
scope; no compatibility claim is made for them.


## Device recovery protocol prototype

The Node test harness exercises a complete cryptographic exchange between a
simulated authenticated server session and an enrolled device:

1. Enroll an ECDSA P-256 device public key (the private key stays client-side).
2. Issue a challenge bound to user, authenticated session, device, expiry, and
   a server ephemeral P-256 ECDH public key; sign the complete challenge with
   the server signing key.
3. Verify the server signature against an independently supplied pinned public
   key, then sign the challenge with the device key.
4. Complete recovery once, verify the device signature, derive the ECDH secret,
   and HKDF-derive independent client-to-server and server-to-client AES-256-GCM
   keys. The test confirms the peers' keys interoperate through authenticated
   encryption without exporting the non-extractable AES keys.
5. Reject mismatched bindings, reused/consumed challenges, expired challenges,
   invalid signatures, and revoked devices.

Run it with the existing command:

```sh
pnpm --dir research/opaque-poc test
```

Important prototype boundaries: the service uses in-memory maps, a process-local
clock, and a generated signing key; restart loses device/challenge state. The
tests pass the pinned server public key out-of-band. This code is not connected
to the browser demo, real HttpOnly sessions, Prisma, distributed atomic storage,
or a production key-management system. In a real app, user/session identity must
come from the authenticated server context, never from request-supplied identity
fields. The server signing public key must be pinned in trusted client code or
authenticated through a separately designed trust/rotation mechanism. ECDH
shared-secret byte arrays are short-lived but JavaScript does not guarantee
zeroization. No production API or login flow is changed by this prototype.

## OPAQUE Node.js benchmark

```sh
pnpm --dir research/opaque-poc benchmark
```

Runs one warm-up and three measured registration/login round trips. Reports
per-stage averages, process RSS/heap deltas, and installed package directory size.
Set `OPAQUE_BENCH_ITERATIONS=5` for more samples. Record Node version, OS, CPU,
and iteration count. RSS/heap deltas are coarse process-level observations, not
precise Argon2 peak-memory measurements. Node results do not replace desktop or
mobile browser measurements.

## Initial benchmark result (user-run)

Environment: Node.js v22.12.0, macOS (darwin) x64, three measured samples
after one warm-up. CPU model was not included in the report.

| Measurement | Result |
| --- | ---: |
| Installed package directory | 891,437 bytes (0.85 MiB) |
| Client registration start | 0.28 ms average |
| Server registration | 0.46 ms average |
| Client registration finish | 280.50 ms average |
| Client login start | 0.54 ms average |
| Server login | 1.57 ms average |
| Client login finish | 208.60 ms average |
| Server login finish | 0.06 ms average |
| Registration + login round trip | 492.00 ms average |
| Process RSS delta across run | +69,623,808 bytes (about 66.4 MiB) |
| Process heap-used delta | -790,928 bytes |

Interpretation: in this small Node.js sample, most measured cryptographic work
appears in the client-side registration-finish and login-finish steps; server
steps were comparatively short. Client registration-finish varied substantially
(about 198.5–431.9 ms across three samples), so these averages are preliminary,
not an SLO or a capacity estimate. The RSS delta is a process-level before/after
difference and must not be interpreted as Argon2 peak memory or per-request
incremental memory. Repeat with more iterations and benchmark the actual browser
WASM profile on target desktop/mobile devices before selecting production
parameters. This result is specific to the reported Node/macOS x64 environment.

## Security constraints

- Never use test setup or demo credentials in production; never log passwords,
  OPAQUE session keys, export keys, or private keys.
- HTTPS remains mandatory outside localhost. OPAQUE and application encryption
  do not replace TLS.
- OPAQUE session key is used in memory only and is never persisted.
- Directional traffic keys use distinct HKDF info labels.
- AES-GCM nonce is a 32-bit random prefix plus 64-bit sequence. Production must
  atomically allocate sequence state per channel/key and rotate before exhaustion.
- ReplayWindow is a single-process test primitive. Production multi-instance
  deployment requires atomic shared replay storage.
- The original browser device-key smoke-test buttons prove local persistence and
  signing only. A separate HTTP recovery demo now verifies a server challenge,
  device signature, ephemeral ECDH, and encrypted request/response end to end.
  That demo uses a public test signing-key fixture and in-memory state, so it is
  protocol wiring evidence only, not production server authentication.
- Production recovery requires one-time challenge consumption, server signature
  key pinning, device revocation, ephemeral ECDH, session binding, and abuse limits.

## Production design gates

The package's Argon2id browser profile may consume substantial time and memory.
Vendor reference timings are not measurements from this project. Benchmark the
actual browser/WASM build on target desktop and mobile devices before choosing
parameters. The OPAQUE server setup is long-lived secret material; production
backup, rotation, and disaster recovery must be designed.

Device recovery must not persist OPAQUE session_key. Proposed flow: authenticated
HttpOnly session -> one-time server challenge bound to user/session/device/expiry
-> device signature with non-extractable IndexedDB key -> authenticated ephemeral
P-256 ECDH -> HKDF-derived fresh channel keys. Server ephemeral key must be
authenticated by a pinned or otherwise trusted server signing key. Challenge
consumption and device revocation must be atomic across instances.

All authenticated business API payloads are intended to pass through one secure
envelope boundary (for example, a POST secure gateway), while retaining existing
authorization, CSRF/Origin checks, rate limits, and TLS. This POC does not refactor
business routes. This is application-layer encryption, not E2EE: the server can
decrypt payloads.

## References

- RFC 9807: https://datatracker.ietf.org/doc/rfc9807/
- Package: https://www.npmjs.com/package/@serenity-kit/opaque
- Integration guide: https://opaque-auth.com/docs/get-started/add-to-existing-project
- Upstream implementation: https://github.com/serenity-kit/opaque


## Browser smoke-test result (user-run, 2026-12-14)

The user reported the following successful manual run (browser name/version and
OS were not included):

- Device key creation returned `status: created`; the private key was
  `extractable: false`.
- After a page reload, signing a fresh challenge returned
  `status: signed-after-load`, with `verified: true` and
  `privateKeyExtractable: false`. This supports the IndexedDB CryptoKey
  persistence and post-reload signing assumption in the demo.
- Browser Web Crypto returned `status: browser-secure-channel-ok`, with
  payload `browser-webcrypto-ok`, ciphertext length 67 bytes, and
  `directionKeysSeparated: true`.

This is a successful browser-side smoke test only. The demo's `verified: true`
is its reported verification result; it does not establish that the complete
server-side device-recovery protocol has been implemented or independently
verified. Cross-browser coverage, real server challenge verification, server
ephemeral-key authentication, one-time challenge/replay handling, and device
revocation remain open validation items.


## Browser ↔ Node.js HTTP recovery integration

The browser page now includes **执行完整 HTTP 设备恢复**. Start it with:

```sh
pnpm --dir research/opaque-poc browser
```

Open http://localhost:4179, create the device key if needed, and run the complete
recovery button. It creates/reuses a local demo HttpOnly session cookie, enrolls
the IndexedDB public key, obtains a server-signed one-time challenge, verifies
the signature against a client-side fixture pin, signs the challenge with the
non-extractable device key, and exchanges ephemeral P-256 ECDH public keys.
Both peers derive directional AES-256-GCM keys and the browser sends an encrypted
HTTP request to the Node server, which decrypts it and returns an encrypted
response. Refresh the page and run it again: a fresh channel is negotiated using
the persisted device key; the prior channel keys are not persisted.

The demo session endpoint is deliberately unauthenticated and simulates an
already-authenticated local user. It is not a login implementation. The server
uses an in-memory session/device/challenge/channel store and a fixed public test
signing-key fixture whose matching private key is committed in this POC for
repeatability. Therefore the signature pin only tests the cryptographic wiring;
it is **not a security trust anchor**. Never reuse these keys or endpoints in
production. Production must use a separately protected signing key and a
trusted distribution/rotation mechanism for its public key, real HttpOnly
sessions, CSRF/Origin controls, atomic shared replay/challenge storage, expiry,
rate limits, device lifecycle management, and TLS.

HTTP integration tests are included in `pnpm --dir research/opaque-poc test`.
They cover authenticated-session gating, same-origin enforcement, full recovery,
encrypted request/response interoperability, one-time challenge consumption,
and replay rejection. The demo still does not integrate OPAQUE login or modify
the calendar application's production authentication or business APIs.


## Latest manual browser validation (user-run, 2026-12-14)

Environment: Google Chrome 159.0.8154.58 (stable), macOS x86_64.

- Device-key creation reported `privateKeyExtractable: false`.
- After a page reload, the IndexedDB-backed device key signed a fresh challenge;
  verification returned `true`.
- Browser Web Crypto reported a successful secure-channel round trip and
  separated directional keys.
- Browser-to-Node HTTP recovery completed successfully, including server
  challenge-signature verification and encrypted request/response.
- The user fully quit Chrome (ensuring the browser process had exited), reopened
  it, and repeated the HTTP recovery twice. Both attempts succeeded with
  non-extractable device keys and distinct channel IDs.

This validates the reported Chrome environment only; it is not cross-browser
coverage and does not validate production key management or a real login flow.

## Device-revocation lifecycle follow-up

The HTTP demo now records the owning user and device on each established channel.
Revoking a device invalidates all channels belonging to that device across the
user's authenticated sessions, rather than deleting only channels from the
session that issued the revoke request. Secure requests also verify the
user/session/device binding. A regression test covers cross-session revocation.

The cross-session revocation regression and an in-memory server-restart invalidation test have been added. These new tests have **not yet been executed** at the time of this commit. Re-run `pnpm --dir research/opaque-poc test` locally and report the complete result before treating these changes as validated. Multi-tab concurrent request stress testing remains an open follow-up.


## Lifecycle test failure follow-up (2026-12-14)

The first user-run execution of the two new lifecycle tests reported 15/17 passing.
The failures exposed test-harness state-lifetime issues rather than evidence that
the intended security checks had passed:

- The HTTP demo's `sessions` and `channels` Maps were module-scoped. Creating a
  second server in the same Node.js process therefore incorrectly retained state,
  unlike a real process restart. They are now scoped to each server instance.
- The cross-session revocation test now explicitly forces two fresh, distinct
  demo session cookies and verifies that the second session is valid before
  revocation. This makes the test's cross-session precondition observable.

These fixes are committed but **not yet verified by a subsequent test run**.


A follow-up user run exposed a regression in the previous isolation refactor:
the module-level `authenticatedSession` helper still referenced the old module
scope. It now receives the per-server `sessions` Map explicitly. The two
reported 401 failures were consistent with that unresolved reference. This
latest correction is committed but has not yet been rerun locally.


A subsequent run reached 16/17 tests. The remaining cross-session revocation
assertion exposed an HTTP status-classification bug: the generic error text
"Secure channel is not active for this session and device" contains the word
"session", so the catch handler incorrectly mapped a channel-state failure to
401. Authentication failures and origin failures now carry explicit status
codes (401 and 403); other protocol/channel failures default to 400. This
correction is committed but awaits another local test run.


## Multi-tab channel isolation test (new, awaiting user run)

A new Node HTTP integration test models two tabs sharing the same device
identity/public key while establishing separate authenticated sessions and
independent recovery channels. It checks:

- distinct session cookies, channel IDs, and directional nonce prefixes;
- concurrent requests from both channels, including independent sequence
  values beginning at 1 and advancing to 2;
- successful decryption of each tab's own response;
- rejection when one tab attempts to use the other tab's channel.

This is a server/protocol integration simulation, not a real browser automation
test of two tabs sharing IndexedDB. Browser-level multi-tab behavior and
cross-browser behavior still require manual validation. The new test has been
committed but has not yet been executed by the user.


## Replay-window and cross-tab revocation stress coverage (new, awaiting user run)

The multi-tab HTTP integration test now additionally exercises:

- out-of-order authenticated requests inside the replay window;
- two simultaneous copies of the same sequence, expecting exactly one success
  and one replay rejection;
- advancing the 64-sequence window and rejecting a request exactly 64 behind;
- revoking the shared device from one tab and rejecting the other tab's
  previously established channel.

A unit test also checks the exact 64-sequence boundary and unsigned 64-bit
sequence limits. These tests exercise the current single-process in-memory
server. They do not prove atomic replay/revocation behavior across multiple
server instances or workers; production requires shared atomic state.


## Real-browser multi-tab manual validation (new UI controls)

Start the demo:

```sh
pnpm --dir research/opaque-poc browser
```

Open `http://localhost:4179` in two tabs in the **same browser profile**.

1. In tab A, click **生成并保存设备密钥** once. Confirm
   `privateKeyExtractable: false`.
2. In both tabs, click **执行完整 HTTP 设备恢复**. Each tab should show a
   successful encrypted request/response and a channel ID. The browser session
   cookie and IndexedDB device identity are shared by the tabs, while each tab's
   JavaScript memory holds its own independently negotiated channel.
3. In both tabs, click **使用当前通道发送加密请求** several times. Each tab
   should succeed and its sequence should advance independently.
4. In tab A, click **撤销当前设备**.
5. Switch to tab B and click **使用当前通道发送加密请求**. The request should
   fail with an inactive-channel error, proving the server invalidated the
   other tab's channel. Tab B should then run recovery again; it should fail
   because the device is revoked.
6. The demo intentionally rejects re-enrollment of a revoked device, even
   when the same key is submitted again. To start a clean lifecycle test, stop
   and restart the Node demo server (its device/session/channel state is
   in-memory), then use the same browser profile. Create/enroll the key, complete
   recovery, fully quit the browser, reopen the same profile, and recover again.
   The new channel ID should differ; the device private key should remain
   non-extractable.

Record browser name/version, OS, whether tabs shared a profile, both channel IDs,
request sequence observations, revoke result, post-revocation error, and
restart/recovery result. Do not interpret this local demo as production-grade
session management: its signing key and server state are test fixtures.

The browser UI now keeps the active channel only in that tab's JavaScript memory
and provides explicit encrypted-request and device-revoke controls. A page
reload intentionally discards the in-memory traffic keys and requires a fresh
recovery handshake. This makes the two-tab lifecycle observable without
persisting traffic keys in IndexedDB.


Device re-enrollment guard: the recovery service treats enrollment as
idempotent only for the same user/device/public-key tuple. It rejects attempts
to replace an enrolled key or to re-enroll a revoked device. This is a POC
lifecycle guard, not a complete account recovery or device replacement policy.


## Chrome-first scope and production security review

The product validation scope is Chrome stable on macOS. Dedicated Safari,
Firefox, and Edge compatibility testing is intentionally skipped by user
decision. This is a scope decision, not a compatibility guarantee.

A production security review, including prioritized blockers and implementation
order, is maintained in [SECURITY_REVIEW.md](./SECURITY_REVIEW.md).

### Recovery transcript binding hardening

The device recovery protocol now has the device sign a canonical transcript
containing both the server-signed challenge and the client's ephemeral ECDH
public key. The server verifies that exact transcript before deriving the
channel secret. This prevents substitution of the client ephemeral key between
the device signature and recovery completion. A regression test attempts that
substitution and must be included in the next local test run.

This is still a research prototype. The latest transcript-binding change has
not yet been validated by the user or by a local test run in this environment.
Keep the PR in Draft and do not use the demo signing key or demo session flow in
production.
