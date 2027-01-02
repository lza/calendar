# Logical Reference Inventory

> Audit artifact for Stage 4 (logical references and application integrity). The schema intentionally declares no physical PostgreSQL foreign keys. This inventory records the application-owned references, the service boundary responsible for preserving them, and the current regression evidence. It is not a claim that Stage 4 is complete.

## Identity and authorization references

| Source field(s) | Logical target / invariant | Enforcement boundary | Regression evidence |
|---|---|---|---|
| `UserCredential.userId` | At most one credential row per `User.id`; historical legacy accounts may have no row and are treated as credential version `0` until the first credential mutation provisions one | Unique index on `userId`; login/session compatibility paths use `LEFT JOIN` / version-0 semantics; credential mutations lock User and upsert the row | `auth-session-version.integration.test.ts` explicitly verifies missing-row version `0`, provisioning invalidation, and stale-version rejection; password/OPAQUE integration suites |
| `AuthDevice.userId` | Device belongs to one User | Device enrollment and revoke services bind owner from authenticated context; revoke predicates include both device ID and owner ID | `device-enrollment-finish.integration.test.ts`; auth persistence device-revocation tests |
| `AuthSession.userId` | Session belongs to one User | Session issuance locks User and reads current credential version; session resolution joins session to User and credential | `auth-session-version.integration.test.ts`, `auth-persistence.integration.test.ts` |
| `AuthSession.deviceId`, `deviceOwnerId` | Optional device binding must match the same owner as the session; revoking a device atomically revokes its sessions and dependent authorization state | Device enrollment locks User, credential, session and challenge; only then binds device ID and owner ID. Recovery proof consumption separately requires the referenced device to exist and be ACTIVE | `device-enrollment-finish.integration.test.ts` cross-user/session transplant case; `auth-persistence.integration.test.ts` mismatched session/device, legacy metadata, cross-owner dangling-reference, and concurrent revocation cases |
| `DeviceEnrollmentChallenge.userId`, `sessionId` | Challenge belongs to the exact user and session | Issue/finish services bind both IDs; finish rechecks them under row locks and consumes the challenge atomically | `device-enrollment-issuance.integration.test.ts`, `device-enrollment-finish.integration.test.ts` |
| `RecoveryChallenge.userId`, `sessionId`, `deviceId` | Recovery proof belongs to the exact active user/session/device tuple | Recovery authorization and consumption services recheck the tuple, expiry, status and credential version transactionally | `auth-persistence.integration.test.ts` recovery and mismatched-reference cases |
| `SecureChannel.userId`, `sessionId`, `deviceId` | Secure channel is bound to one user/session/device | Auth persistence/revocation transactions revoke by owner and dependent IDs; recovery completion locks related rows in deterministic order | `auth-persistence.integration.test.ts`; `opaque-account-recovery-completion.integration.test.ts` |
| `AuthAuditEvent.userId`, `sessionId`, `deviceId` | Optional historical attribution; references may outlive revoked/deleted authorization artifacts | Audit writes are committed in the same transaction as the security event; intentionally treated as historical/soft references, not live authorization joins | login/logout, password credential, device enrollment and recovery audit integration suites |
| `AuthKeyRotation.oldKekId`, `newKekId` | Rotation endpoints identify registered key versions | Rotation service locks/validates key registry rows and serializes in-flight rotations | `auth-persistence.integration.test.ts` key rotation tests |

## Recovery and credential references

| Source field(s) | Logical target / invariant | Enforcement boundary | Regression evidence |
|---|---|---|---|
| `OpaqueLoginState.userId` | Login state belongs to one account and is single-use | State persistence/consumption predicates include owner, expiry and consumed state | `opaque-login-state.integration.test.ts`, `opaque-login-completion.integration.test.ts` |
| `OpaqueRegistrationChallenge.userId` | Registration challenge belongs to the authenticated account | Start/finish services lock User and consume challenge only for the same user and credential snapshot | `opaque-registration-challenge.integration.test.ts` |
| `OpaqueAccountRecovery.userId` | Recovery transaction belongs to one account and credential version | Email start/confirmation, factor verification and completion lock User/credential/recovery rows and revalidate state | `opaque-account-recovery-email.integration.test.ts`, `opaque-account-recovery-completion.integration.test.ts` |
| `OpaqueAccountRecoveryToken.recoveryId` | One email token belongs to one recovery transaction | Unique recovery/token constraints plus token digest, expiry and atomic single-use consumption | `opaque-account-recovery-email.integration.test.ts` |
| `OpaqueRecoveryCode.userId`, `consumedByRecoveryId` | Code belongs to one user/version; optional consumption points to the recovery transaction that consumed it | Code store/consume services lock User, credential, recovery and code rows; owner/version/status are part of predicates | `opaque-recovery-code-store.integration.test.ts`, `opaque-recovery-code-consumption.integration.test.ts` |
| `OpaqueRecoveryRegistrationChallenge.userId`, `recoveryId` | Registration challenge is tied to the same owner and verified recovery; a missing recovery or cross-owner parent must fail closed | Start/finish services resolve owner then lock/revalidate User, credential, recovery and challenge | `opaque-recovery-registration.integration.test.ts`; `opaque-account-recovery-completion.integration.test.ts` cross-owner parent, missing recovery and missing credential regression |
| `PasswordResetToken.userId` | Reset token belongs to one account and cannot be transplanted by supplying another account's userId; token can be consumed once | Token digest/expiry and owner are rechecked during atomic consumption; credential version and dependent sessions are updated in the same transaction | `auth-persistence.integration.test.ts` single-use, OPAQUE rejection, rollback and cross-owner tokenId transplant cases; `password-credential-audit.integration.test.ts` |

## Calendar and domain references

| Source field(s) | Logical target / invariant | Enforcement boundary | Regression evidence |
|---|---|---|---|
| `CalendarSettings.userId` | One settings row per User | Settings service locks User and upserts by unique userId; route derives owner from session | `calendar-data.integration.test.ts` missing-user and bootstrap cases |
| `CustomFestival.userId` | Creator/owner of PERSONAL festival; PUBLIC scope is global | Create derives scope from locked persisted role; list filters by current role; patch/delete lock User and row and verify owner/scope | `calendar-data.integration.test.ts` ownership, role promotion/demotion and scope cases |
| `StatutoryRuleSet.importedById` | Importing administrator | Import/activate/delete services lock and recheck ADMIN; records and mutations are CN-scoped | `calendar-data.integration.test.ts` admin and country-scope cases |
| `AnnualHolidaySchedule.importedById` | Importing administrator | Import/activate/delete services lock and recheck ADMIN; records and mutations are CN-scoped | `calendar-data.integration.test.ts` admin and country-scope cases |
| `ChinaFestival` | Global catalog; no user owner reference; current application scope is CN | Admin service locks/rechecks ADMIN and constrains writes/reads to CN | `calendar-data.integration.test.ts` CN restriction and service-boundary cases |

## Intentionally independent / historical data

- `AuthRateLimit` is keyed by a one-way bucket hash and does not reference a User row; IP and email buckets must work before authentication and for unknown accounts.
- `PasswordResetEmailControl` is a singleton system-control row, not a user-owned record.
- `OpaqueServerKeyVersion` is the key registry root; rotation records reference its IDs.
- `StatutoryRuleSet` and `AnnualHolidaySchedule` are China-scoped versioned records; importer identity is attribution, not ownership of the version.
- `AuthAuditEvent` is an immutable historical ledger. Optional session/device references are not used to authorize requests and are not required to remain live.

## Stage 4 remaining verification

1. Cross-check every field above against all transaction branches, including cleanup/rollback paths, not only the happy path.
2. Confirm every reference whose target is security-critical has a negative test for mismatched owner, mismatched parent, missing parent, stale version, and concurrent revocation where applicable.
3. Decide and document retention semantics for historical audit references and cleanup semantics for orphaned non-audit rows.
4. Keep Stage 4 open until this matrix is reconciled with all 24 table definitions, all application write services, and the complete regression suite.


## 2026-12-26 — Recovery-code, email-token, and audit-ledger lifecycle review

### OpaqueRecoveryCode

- consumeOpaqueRecoveryCode starts one transaction and locks User, the unique UserCredential row, the recovery row selected by both recoveryId and userId, and the candidate code selected by userId, credentialVersion, digest, and unused/unrevoked state.
- The recovery must be EMAIL_VERIFIED, have the same credential version, and remain unexpired according to PostgreSQL's clock. The code's consumedAt and consumedByRecoveryId are written together; the recovery transition to FACTOR_VERIFIED and AuthAuditEvent insert share the transaction. Audit insert failure rolls the whole operation back.
- Existing integration coverage already includes wrong-user code use, a recovery owned by another user, malformed input, stale credential version, expired/non-email-verified recovery, concurrent single-winner consumption, server-side owner derivation, and audit-failure rollback. No duplicate test was added.
- ROTATE revokes only unused/unrevoked codes. Previously consumed rows and their consumedByRecoveryId attribution remain; recovery-start revokes active recovery transactions but does not erase consumed-code history. Credential-version checks prevent old-version codes from authorizing a later credential generation.
- There is no FK/trigger for consumedByRecoveryId; correctness is enforced by transactional owner/version predicates. The referenced recovery row is currently retained, so no dangling-reference cleanup is required by an existing deletion path.

### OpaqueAccountRecoveryToken and recovery rows

- Email confirmation joins token to recovery, then locks User → UserCredential → owner-matched recovery → token. It requires PENDING_EMAIL, matching credential version, unconsumed token, and both recovery/token expiry; token consumption and transition to EMAIL_VERIFIED are atomic.
- A new recovery start marks prior active recovery rows REVOKED. Their token rows are not deleted, but cannot confirm because the recovery status is no longer PENDING_EMAIL. Expired, consumed, and revoked token digests therefore remain stored as inert historical rows.
- No scheduled worker, cron, queue, or application cleanup path for these token/recovery rows was identified in the repository inventory. The schema has expiry/status indexes but no TTL behavior. Retention is therefore currently indefinite unless an operator performs out-of-band maintenance.
- Do not add opportunistic deletion to request paths: it would complicate concurrent confirmation and recovery evidence. A future retention job needs an explicit retention window, lock/order rules, and a policy for preserving recovery attribution before any deletion is implemented.

### AuthAuditEvent

- The current schema stores optional user/session/device attribution as scalar historical fields and indexes user/time and event-type/time. These references are not live authorization dependencies.
- The application writes audit rows in the same transaction as the corresponding security state transition. The repository's reviewed write paths are append-oriented; no product retention/cleanup workflow is currently defined.
- “Immutable” describes intended application ledger semantics, not a database-enforced property: the schema does not itself prohibit UPDATE/DELETE. No retention period or purge mechanism is currently specified. Any future retention must be a separately reviewed security-governance operation, not ordinary user/session/device cleanup.

### Lifecycle decision and remaining work

- Current behavior is retain recovery rows, token digests, recovery-code digests/consumption attribution, and audit events; no automatic cleanup. This is the observed implementation, not a claim that indefinite retention is the final compliance policy.
- Before production, define bounded retention and privacy requirements for expired/revoked recovery rows and token digests, and separately define audit-event retention/immutability controls. Until that decision is approved, preserve the rows and do not introduce deletion.
- Code-consumption owner-binding and rollback invariants are already covered by existing PostgreSQL tests; this review found no runtime defect requiring a code change. Stage 4 remains OPEN pending remaining 24-table/write-service reconciliation and full regression acceptance.

- Recovery completion additionally sets revokedAt on every remaining non-revoked OpaqueRecoveryCode row for the user, including previously consumed rows; it preserves consumedAt and consumedByRecoveryId as historical attribution. The completion integration suite asserts recovery-code revocation, and its rollback cases assert that a failed completion leaves the prior code set active.


## 审计账本追加约束（2026-12-26）

AuthAuditEvent 除应用层追加式写入外，必须满足数据库层不可变：runtime role 不得拥有表，也不得获得 UPDATE、DELETE、TRUNCATE、DDL 或 owner 权限；由独立 migration owner 管理结构，并以 PostgreSQL ACL/catalog gate 和 runtime-role 负向测试验证。项目禁止用户 Trigger 的约束保持不变。审计事件永久保留，不参与 TTL、普通清理或用户/设备/Session 清理。长期备份采用连续 WAL/PITR、独立故障域 WORM 副本、签名归档 manifest 和定期恢复校验。规模化检索按实际数据量分阶段引入索引优化、cursor pagination、只读检索副本、时间分区和冷归档；分区前必须解决 PostgreSQL 分区唯一键包含分区键与当前 UUID 单列主键的兼容问题。详细方案见 [审计事件不可变、永久保留与规模化架构](./security/audit-ledger-architecture.md)。当前仅完成架构决策登记，数据库 ACL、备份和检索扩展尚未实施。
