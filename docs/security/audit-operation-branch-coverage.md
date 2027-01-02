# Audit Operation Outcome Branch Coverage

Status: branch-matrix work is in progress. Stable operation-key binding and primary event persistence are not equivalent to complete audit coverage.

## Current inventory state

- 39/39 Calendar API operations have a stable operation key and a primary audit event path with implementation evidence.
- 9/9 sensitive Server Component reads have a stable operation key and primary event path.
- All 48 API/page entries currently carry `outcomeCoverageStatus: pending`. This is deliberate: exhaustive branch evidence has not yet been completed for every operation.
- 17 production-capable maintenance operations remain separately unverified in the maintenance script inventory.

## Required branch dimensions

The required dimensions depend on the operation class; irrelevant dimensions must be explicitly marked not applicable with a reason, not silently omitted.

| Dimension | Read operations | Mutating operations | Authentication/recovery |
|---|---|---|---|
| Primary success | Required | Required | Required |
| Empty/not found | Required where resource may be absent | Required where target may be absent | Required for missing challenge/token/account states |
| Invalid input | Required for validated API inputs | Required | Required |
| Authorization denied | Required for role/ownership boundaries | Required | Required for protected state transitions |
| Audit persistence failure | Must fail closed | Must fail closed and roll back mutation | Must fail closed and roll back credential/session state |
| Concurrency/replay | Required for mutable visibility/ownership decisions | Required | Required for single-use challenges, tokens and recovery codes |
| Retry/idempotency | Required where retry is supported | Required where retry is supported | Required for replay-safe protocol transitions |
| Stale version/parent mismatch | Required where versioned references exist | Required | Required for credential and recovery state |

## Evidence rules

- A catalog entry may be marked `outcomeCoverageStatus: verified` only when each applicable branch has a named automated test and the test asserts the durable database event or the absence of mutation after a failed audit append.
- A route's primary event type alone does not prove failure, denial, rollback, or replay coverage.
- Tests must verify bounded metadata and prove that passwords, tokens, cookies, raw request bodies, OPAQUE records, recovery codes, and secret key bytes never enter the audit ledger.
- For multi-database or asynchronous delivery, retry, duplicate delivery, dead-letter/alerting and recovery must be tested; a successful enqueue is not proof of final delivery.
- The catalog checker validates that every API/page entry has an explicit outcome coverage state and gap reason. The strict release gate rejects every entry still marked pending.

## Known branch gap found during this review

The avatar GET handler returned 404 when no avatar was stored, but the audit service only appended `AVATAR_ACCESSED` when bytes existed. This left a successful authenticated read attempt without an event. The service now appends an event for both `found: true` and `found: false`, with a strict discriminated metadata schema and PostgreSQL regression assertions.

## Release rule

The current API/page counts are inventory and primary-path evidence only. Production deployment remains blocked until all applicable branch dimensions are verified and the 17 production-capable maintenance operations have durable trusted-actor audit records.


## Additional Server Component read-failure evidence

The Calendar integration suite now injects audit INSERT failures independently for the settings read, personal festival read, admin festival read, ChinaFestival catalog read, and statutory/annual holiday-history read services. Each path must reject and leave no corresponding event row. This proves fail-closed behavior for these five read call sites; it does not yet close their full outcome matrices (for example empty-result, authorization, and any applicable replay/retry branches).


## Production-source binding gate

The catalog checker and unit test now require every API operation key marked as persisted to appear in at least one non-test implementation evidence file. Test fixtures can no longer make a missing production operation-key binding appear verified. Sensitive Server Component operation-key matching is likewise restricted to production page/service evidence. This is a static source-presence check; runtime persistence and event durability still require PostgreSQL integration assertions.

## Account device-list empty-result branch (2026-12-26)

- Added a PostgreSQL integration regression for a valid authenticated account with no registered devices.
- The service returns an empty DTO list and still appends exactly one `DEVICES_LISTED` event with `deviceCount: 0`, the stable operation key, the trusted sessionId, and a null deviceId for an unbound session.
- This closes the empty-result success branch for `calendar.account.devices.get`; the existing non-empty result test covers the populated success branch, and the existing injected INSERT failure test covers fail-closed behavior.
- The operation remains `pending`: authentication denial, invalid request handling at the route boundary, any applicable retry semantics, and complete branch evidence are not all established by these tests. No catalog entry is promoted to verified.

## Account page missing-principal-row branch (2026-12-26)

- Added a PostgreSQL integration regression for a session context whose user row is no longer present at the point of account-page audit.
- `recordAccountPageAccess` must reject with `ACCOUNT_PAGE_USER_UNAVAILABLE` after the locked principal lookup and must not append an `ACCOUNT_PAGE_ACCESSED` success event.
- This documents the missing-principal-row failure branch only. It does not establish route authentication denial, session revocation races, or retry/replay coverage; the operation remains pending.

## Account profile and avatar mutation branches (2026-12-26)

- Added PostgreSQL integration evidence for missing-principal mutation outcomes: profile update returns null, avatar upload/delete return false, and no success audit event is appended when the target user row does not exist.
- Added injected immutable-audit INSERT failure coverage for `PROFILE_UPDATED` and `AVATAR_DELETED`. Each test asserts the underlying user/profile or avatar state remains unchanged and no event row is committed.
- Existing coverage continues to prove successful profile/avatar mutations, avatar reads with and without stored bytes, exact trusted session/device attribution, bounded metadata, and upload rollback on audit failure.
- These cases close only the named service-level branches. Route authentication/authorization denial, malformed input, session revocation races, and applicable retry semantics remain separately unverified; no catalog entry is promoted to verified.

- CI run `51970632092` initially exposed a test-fixture assumption: `withUser` receives the schema default nickname `用户`, not null. The profile rollback assertion now captures and compares the pre-mutation value, proving rollback without relying on an incorrect default assumption.

## Calendar empty-result read branches (2026-12-26)

- Added one PostgreSQL integration regression that exercises an empty personal/public festival list, a no-match ChinaFestival search, and the default settings path where no persisted settings row exists.
- Each read must append the operation-specific event with zero item count or `stored: false`, and the persisted event must retain the trusted sessionId/deviceId context.
- The test uses a unique no-match search term and a future calendar year so it does not depend on mutable shared catalog fixtures.
- This closes only the named empty-result/default-result success branches. The operation catalog remains pending until all applicable route validation, authentication/authorization denial, failure, and retry/replay branches are evidenced.

- CI follow-up: the first run rejected the test fixture's settings year (2199), because the production audit contract intentionally bounds calendar settings years to 1900–2100. The fixture now uses the valid upper boundary (2100); the production schema and strict metadata allowlist remain unchanged.


## Calendar holiday-history empty-result branch (2026-12-27)

- Extended the PostgreSQL Calendar empty-result regression to remove CN statutory-rule and annual-schedule rows inside the per-test rollback transaction, then read the administrator holiday-history view.
- The service must return empty rule/schedule collections and append exactly the bounded `ADMIN_HOLIDAY_HISTORY_LISTED` event with `ruleSetCount: 0`, `scheduleCount: 0`, the stable operation key, and the trusted sessionId/deviceId.
- The fixture changes are transaction-local and are rolled back after the test; they do not alter shared catalog data.
- This closes only the holiday-history empty-result success branch. The corresponding operation and all other Calendar operation entries remain pending until the full applicable outcome matrix is evidenced.


## Admin version mutation target-not-found audit gap (2026-12-27)

- Source review of `app/api/admin/annual-schedules/[id]/route.ts` and `app/api/admin/holiday-rules/[id]/route.ts` found that authenticated ADMIN PATCH/DELETE requests with a syntactically valid but nonexistent CN record receive HTTP 404.
- The domain services `setAnnualScheduleActive`, `deleteAnnualSchedule`, `setStatutoryRuleActive`, and `deleteStatutoryRuleSet` currently return `null`/`false` before appending an audit event when the target row is absent. Thus the failed protected attempt is not durably represented in the audit ledger.
- This is an implementation gap, not merely missing test coverage. Do not add a test that treats absence of an event as acceptable completion, and do not mark the four operation catalog entries verified.
- Required follow-up: define a bounded failure/rejection event contract (including stable operation key, resource type, opaque/nonexistent resource identifier policy, reason code, trusted actor/session/device, and result semantics); append the failure event in a separate transaction after the mutation transaction returns not-found, while ensuring an audit-write failure is surfaced rather than silently returning 404. Avoid logging untrusted raw identifiers or request payloads.
- Extend PostgreSQL integration tests for all four operations to assert 404-equivalent service outcomes and exactly one bounded failure event; add injected failure coverage for the failure-event append path. Revisit concurrency semantics so a row disappearing between lookup and mutation cannot bypass failure auditing.
- The full success mutation remains atomic with its success event. This finding is limited to target-not-found branches; unauthenticated/unauthorized and invalid-input route branches need a separate policy decision on whether and how they are durably audited.


## Expanded Calendar mutation rejection/not-found audit gap (2026-12-27)

A second pass over the Calendar domain services found the same missing failure-event pattern beyond annual/statutory versions:

- `patchCustomFestival`: missing user, missing target, wrong owner/scope, and merged-payload validation failure return a result discriminator without appending an audit event.
- `deleteCustomFestival`: missing user, missing target, wrong owner/scope, or a lost delete race return `false` without a failure/denial event.
- `patchChinaFestival`, `setChinaFestivalActive`, and `deleteChinaFestival`: a missing/non-CN target returns `null`/`false` without a failure event.
- Annual schedule and statutory rule activate/deactivate/delete services have the same not-found behavior, as recorded above.

These branches include both ordinary not-found and deliberately concealed ownership/scope denial. Preserve the existing anti-enumeration HTTP response behavior; the audit event should use a bounded reason code and must not reveal whether a concealed target belongs to another user. Do not persist arbitrary user-supplied resource IDs or validation payloads in metadata.

Required implementation sequence: (1) define a shared strict rejected-operation event contract and metadata allowlist; (2) make the domain service return a typed outcome that distinguishes safe internal reasons without leaking them to the caller; (3) commit success mutations and success events atomically; (4) after a rejected outcome, append a failure/denial event in a separate transaction using the trusted actor context; (5) fail closed if that event cannot be persisted; (6) add per-operation PostgreSQL tests for not-found, concealed owner/scope denial, invalid merged state, race-to-zero affected rows, and failure-event append failure. The outcome catalog remains pending until the applicable matrix is tested.

## Annual schedule and statutory rule target-not-found rejection events (2026-12-27)

- Added the strict `CALENDAR_OPERATION_REJECTED` metadata contract. Its allowlist contains only `resourceType` and bounded `reasonCode`; the stable operation key is validated and persisted separately. No target ID, request body, or user-controlled value is stored.
- Added a shared rejection writer that records `result=FAILURE` with trusted actor/session/device context.
- Updated annual schedule/statutory rule activation and deletion services. Each mutation first completes its business transaction; if the target is absent or the affected-row race is lost, the service then appends the rejection event in a separate transaction. A failure to append is propagated (fail closed). Successful mutations and success events remain atomic in the original transaction.
- For a lost-row race during activation, the business transaction throws before leaving the transaction so any earlier deactivation of overlapping records is rolled back before the failure event is written.
- Added PostgreSQL integration coverage for all four not-found operations, exact operation keys, bounded metadata, result semantics, absence of resource IDs, actor attribution, and rejection-event INSERT failure.
- Existing anti-enumeration response behavior remains unchanged. This first slice is limited to annual schedule/statutory rule activation/deletion. CustomFestival and ChinaFestival rejection branches, route-level auth/validation outcomes, concealed-scope cases, and full concurrency/retry matrix remain open. No catalog operation is promoted to outcome-verified by this change.
