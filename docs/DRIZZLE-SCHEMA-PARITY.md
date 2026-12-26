# Drizzle Schema Parity Inventory

> **HISTORICAL / SUPERSEDED — Drizzle Schema parity 历史盘点。** 本文仅保留迁移期字段与约束核对证据，不作为当前实施清单；当前数据库/API 契约以 [全局数据库与 API 契约规范](./architecture/database-and-api-contract-standard.md) 为准。
>
> **历史 Schema parity 盘点：** 本文记录 Drizzle 迁移初期对历史 Prisma schema/SQL 的字段和约束对照；其早期 D1 状态和未完成清单不代表当前迁移状态。当前完成情况以 [Drizzle 迁移计划](./DRIZZLE-MIGRATION-PLAN.md)、[Drizzle 生命周期权威记录](./architecture/drizzle-migration-authority-transition.md) 和项目执行台账为准。历史 Prisma 路径只用于审计来源追溯。


> Status: D1 in progress. This document records source-level inventory and migration-derived invariants; it is not yet a claim of live PostgreSQL catalog parity.

## Scope and evidence

- Baseline commit: `5174679402c09a662d1c7a42e2eec2652ac54d46` (the base of PR #73).
- Prisma schema: `prisma/schema.prisma`.
- Historical SQL: all 28 files under `prisma/migrations/*/migration.sql`.
- Inventory: 24 Prisma models, 10 PostgreSQL enum types, and 28 historical SQL migrations.
- Final physical foreign-key policy: no physical foreign keys in application schemas. The 2026-12-23 migration removes all historical FKs; subsequent migrations use scalar logical references. Do not recreate FKs or user triggers in Drizzle schema or generated migrations.

This is a source review of the schema and migration history. The next parity gate must compare the Drizzle schema and generated SQL against a fresh PostgreSQL 16 catalog, including column types, nullability, defaults, indexes, unique indexes, checks, enums, and the absence of FKs/triggers.

## Model inventory

The field names below are the exact Prisma model fields. PostgreSQL native types are controlled by the native annotations and the historical SQL, not by the TypeScript-facing Prisma scalar alone.

| Model / table | Fields (Prisma field names) |
|---|---|
| User | id, email, passwordHash, passwordResetRequestedAt, nickname, avatarData, avatarMimeType, avatarUpdatedAt, role, createdAt, updatedAt |
| UserCredential | id, userId, authScheme, opaqueRecord, opaqueKeyId, credentialVersion, migratedAt, createdAt, updatedAt |
| OpaqueServerKeyVersion | id, purpose, status, algorithm, createdAt, activatedAt, retiredAt |
| AuthKeyRotation | id, oldKekId, oldKekPurpose, newKekId, newKekPurpose, status, failureCode, startedAt, updatedAt, completedAt |
| AuthSession | id, tokenHash, userId, deviceId, deviceOwnerId, credentialVersion, expiresAt, revokedAt, createdAt |
| AuthDevice | id, userId, publicKeySpki, algorithm, status, credentialVersion, label, createdAt, lastSeenAt, revokedAt |
| DeviceEnrollmentChallenge | id, userId, sessionId, credentialVersion, nonceHash, origin, status, expiresAt, consumedAt, createdAt |
| RecoveryChallenge | id, userId, sessionId, deviceId, nonceHash, purpose, status, expiresAt, consumedAt, createdAt |
| SecureChannel | id, userId, sessionId, deviceId, keyVersion, wrappedTrafficKeys, noncePrefixClient, noncePrefixServer, status, policyVersion, requestCount, bytesClientToServer, bytesServerToClient, lastActivityAt, expiresAt, revokedAt, createdAt |
| AuthAuditEvent | id, userId, sessionId, deviceId, eventType, result, metadata, createdAt |
| AuthRateLimit | key, count, windowStartedAt, updatedAt |
| CalendarSettings | id, userId, year, paperSize, orientation, weekStart, lunarFormat, showLunar, showSolarTerms, showFestivals, showChinaHolidays, showCustomFestivals, themeColor, createdAt, updatedAt |
| CustomFestival | id, userId, name, startDate, endDate, scope, createdAt, updatedAt |
| ChinaFestival | id, country, key, name, dateRule, dateRuleSchemaVersion, description, isActive, sortOrder, createdAt, updatedAt |
| StatutoryRuleSet | id, country, schemaVersion, version, title, legalBasis, effectiveFrom, effectiveTo, rules, sourceYaml, isActive, importedById, createdAt |
| AnnualHolidaySchedule | id, country, schemaVersion, year, version, title, notice, holidayPeriods, makeupWorkdays, sourceYaml, isActive, importedById, createdAt |
| PasswordResetToken | id, tokenHash, userId, expiresAt, createdAt |
| PasswordResetEmailControl | id, budgetWindowStartedAt, budgetCount, consecutiveFailures, circuitOpenedUntil, probeLeaseUntil, generation, updatedAt |
| OpaqueLoginState | id, userId, wrappedDek, nonce, ciphertext, authTag, expiresAt, consumedAt, createdAt |
| OpaqueRegistrationChallenge | id, userId, credentialVersion, expiresAt, consumedAt, createdAt |
| OpaqueAccountRecovery | id, userId, credentialVersion, status, expiresAt, emailVerifiedAt, factorVerifiedAt, completedAt, revokedAt, createdAt, updatedAt |
| OpaqueAccountRecoveryToken | id, recoveryId, tokenHash, expiresAt, consumedAt, createdAt |
| OpaqueRecoveryCode | id, userId, credentialVersion, codeHash, consumedAt, revokedAt, consumedByRecoveryId, createdAt |
| OpaqueRecoveryRegistrationChallenge | id, userId, recoveryId, credentialVersion, expiresAt, consumedAt, createdAt |

## PostgreSQL type mapping rules

| Prisma declaration / usage | PostgreSQL representation to preserve |
|---|---|
| `String @db.Uuid` | `uuid` |
| `String @db.VarChar(n)` | `varchar(n)` |
| `String` without native annotation | `text` |
| `Bytes` | `bytea` |
| `Int` | `integer` |
| `BigInt` | `bigint` |
| `Boolean` | `boolean` |
| `Json` | `jsonb` |
| `DateTime @db.Timestamptz(3)` | `timestamp(3) with time zone` |
| `DateTime @db.Date` | `date` |
| Prisma enum | PostgreSQL enum with the exact type name, labels, and order from SQL |

All identifiers are case-sensitive quoted PostgreSQL names (for example, `"UserCredential"`, `"createdAt"`). Drizzle declarations must explicitly preserve the existing table and column names; do not silently convert to snake_case.

## Enum inventory

| PostgreSQL enum | Labels in the final Prisma schema |
|---|---|
| UserRole | USER, ADMIN |
| CustomFestivalScope | PERSONAL, PUBLIC |
| AuthScheme | LEGACY_SCRYPT, OPAQUE |
| AuthDeviceStatus | ACTIVE, REVOKED |
| AuthChallengeStatus | PENDING, CONSUMED, REVOKED, EXPIRED |
| OpaqueAccountRecoveryStatus | PENDING_EMAIL, EMAIL_VERIFIED, FACTOR_VERIFIED, CREDENTIAL_PREPARED, COMPLETED, EXPIRED, REVOKED, FAILED |
| SecureChannelStatus | ACTIVE, ROTATION_REQUIRED, REVOKED, EXPIRED |
| AuthKeyPurpose | OPAQUE_SERVER_SETUP, SERVER_SIGNING, KEK, OPAQUE_DUMMY_RECORD |
| AuthKeyStatus | PREPARED, ACTIVE, RETIRING, RETIRED |
| AuthKeyRotationStatus | PREPARING, READY_TO_SWITCH, SWITCHING, RECONCILING, ACTIVE, REWRAPPING, READY_TO_RETIRE, RETIRED, ABORTED |

## SQL migration invariants not fully represented by Prisma model declarations

These are required parity items. Drizzle schema definitions and/or explicit checked-in SQL migrations must preserve them.

| Table | Invariant / database object | Source / status |
|---|---|---|
| CustomFestival | CHECK `"endDate" >= "startDate"` | Initial migration; absent from Prisma model |
| StatutoryRuleSet | CHECK effectiveTo is null or >= effectiveFrom | Initial migration; absent from Prisma model |
| AnnualHolidaySchedule | CHECK year BETWEEN 1900 AND 2100 | Initial migration; absent from Prisma model |
| OpaqueServerKeyVersion | UNIQUE (`id`, `purpose`) | 2026-12-16 migration; represented by Prisma @@unique |
| OpaqueServerKeyVersion | Partial UNIQUE on `purpose` WHERE `status` = 'ACTIVE' | 2026-12-15 migration; absent from Prisma model |
| AuthKeyRotation | CHECK oldKekId <> newKekId | 2026-12-15 migration; absent from Prisma model |
| AuthKeyRotation | oldKekPurpose/newKekPurpose must both equal KEK | 2026-12-16 migration; absent from Prisma model |
| AuthKeyRotation | Partial UNIQUE single in-flight rotation (status not RETIRED/ABORTED) | 2026-12-15 migration; absent from Prisma model |
| UserCredential | OPAQUE record and key ID must both be null or both non-null | 2026-12-18 migration; absent from Prisma model |
| AuthSession | deviceId/deviceOwnerId nullability and owner-match CHECK | 2026-12-15 migration; represented only partially by fields/indexes |
| AuthSession | UNIQUE (userId, id, deviceId) | 2026-12-15 migration; represented by Prisma @@unique |
| AuthDevice | UNIQUE (userId, id) | 2026-12-15 migration; represented by Prisma @@unique |
| OpaqueLoginState | Partial UNIQUE one unconsumed row per user | 2026-12-16 migration; absent from Prisma model |
| OpaqueRegistrationChallenge | Partial UNIQUE one unconsumed row per user | 2026-12-17 migration; absent from Prisma model |
| OpaqueAccountRecovery | CHECK credentialVersion >= 0; partial UNIQUE one active recovery per user | 2026-12-18 migration; absent from Prisma model |
| OpaqueAccountRecoveryToken | CHECK tokenHash is 64 lowercase hex characters | 2026-12-18 migration; absent from Prisma model |
| OpaqueRecoveryCode | CHECK credentialVersion >= 0 and codeHash is 64 lowercase hex characters | 2026-12-18 migrations; absent from Prisma model |
| OpaqueRecoveryRegistrationChallenge | CHECK credentialVersion >= 0; partial UNIQUE one pending challenge per recovery | 2026-12-18 migration; absent from Prisma model |
| PasswordResetEmailControl | singleton id=1; non-negative budgetCount, consecutiveFailures, generation | 2026-12-16 migration; absent from Prisma model |
| ChinaFestival | CHECK dateRuleSchemaVersion > 0 | 2026-12-23 migration; absent from Prisma model |
| DeviceEnrollmentChallenge | non-negative credentialVersion; SHA-256 hex nonce; consumedAt/status consistency; partial UNIQUE pending challenge per session | 2026-12-24 migration; absent from Prisma model |
| DeviceEnrollmentChallenge | origin format CHECK | 2026-12-24 migration; absent from Prisma model |

### Historical objects intentionally removed

- The recovery-code ownership trigger/function introduced on 2026-12-18 was explicitly removed on 2026-12-22. Ownership is enforced in the transactional application service; do not recreate the trigger.
- Historical physical foreign keys were all removed by the 2026-12-23 migration. A later migration also removed SetNull reference actions so scalar historical references remain unchanged. Do not generate foreign keys from inferred Drizzle relations.
- Prisma relation declarations are not present in the current schema. Drizzle relation helpers, if later useful, must remain application query metadata only and must not create physical FK constraints.

## Defaults and timestamp semantics requiring exact treatment

- `createdAt` columns commonly have database `CURRENT_TIMESTAMP` defaults.
- Prisma `@updatedAt` fields generally have no database default in the historical DDL; they are supplied by the client layer. Do not add a DB default unless the SQL history has one.
- `PasswordResetEmailControl.budgetWindowStartedAt` and `updatedAt` are created with `clock_timestamp()` defaults in SQL, while the Prisma schema does not fully express those database defaults. Preserve the SQL behavior.
- Date-only values (`CustomFestival.startDate/endDate`, statutory effective dates) are PostgreSQL `date`, not timestamp values.
- BigInt counters in SecureChannel must remain PostgreSQL `bigint`, not JavaScript number-backed integer columns.

## Index parity checklist

The Drizzle inventory must include every primary key, unique index, ordinary index, and partial unique index from the final SQL state. Names are part of the audit surface because existing operational scripts and catalog assertions may inspect them. In particular, do not omit:
- the partial active-key index and one-in-flight key-rotation index;
- the one-pending-per-user indexes for OPAQUE login and registration state;
- the one-active-recovery-per-user and one-pending-recovery-registration-challenge indexes;
- the one-pending-device-enrollment-challenge-per-session index;
- the composite ownership unique indexes on AuthDevice and AuthSession.

The next revision of this document should add an exhaustive final index-name/column/predicate matrix after the catalog baseline has been generated and inspected.

## D1 completion gates

- [x] Count and enumerate all 24 Prisma models and 10 enums.
- [x] Review all 28 historical SQL migration files at source level.
- [x] Identify SQL-only CHECK constraints, partial unique indexes, and special defaults.
- [x] Identify historical trigger/FK removals that must not be reintroduced.
- [ ] Generate Drizzle declarations for all tables and enums without changing physical names/types.
- [ ] Produce a checked-in final catalog manifest (columns, defaults, indexes, constraints, enums).
- [ ] Compare generated Drizzle SQL against a fresh PostgreSQL 16 database and prove catalog parity.
- [ ] Add regression assertions for no physical foreign keys and no user triggers.
- [ ] Record SHA-256 hashes of the 28 historical migrations and enforce that they remain unchanged.

## Next actions

1. Review the SQL-only invariants above against the actual final PostgreSQL catalog, not only source DDL.
2. Select a Drizzle Kit version only after checking its complete dependency tree and advisory applicability. The stable 0.31.11 line currently declares esbuild `^0.25.4`; a public upstream issue identifies a Windows esbuild serve-mode advisory / dependency range concern. This does not by itself establish exploitability in this Linux CI use, but it is a release-blocking dependency review item until a supported upstream version or narrowly scoped, tested exception is documented.
3. Implement table/enum declarations in modular files and preserve quoted identifiers.
4. Add catalog parity tests before changing any application query or database runtime.


## D1.2 Dependency security decision and CI baseline (2026-12-25)

### Verified repository state
- PR #73 head before this record: `4ba48d2569f1462298c019e27803f25c5aa9ad56`.
- Push run [51567996629](https://github.com/lza/calendar/actions/runs/51567996629): completed / success. The open-PR de-duplication job succeeded; Shared CI and OCI jobs were intentionally skipped.
- PR run [51568006792](https://github.com/lza/calendar/actions/runs/51568006792): completed / success. Both required jobs succeeded: Independent PostgreSQL migration validation; Typecheck, PostgreSQL tests, build and container.
- PR #73 remains Open / Draft / Unmerged. PR #72 remains untouched.
- Current package manifest has no Drizzle dependencies. The lockfile already contains `esbuild@0.28.2` through the existing `tsx` toolchain; it does not yet contain Drizzle Kit or the deprecated `@esbuild-kit` chain.

### Drizzle Kit security assessment
- The current npm `latest` stable release is `drizzle-kit@0.31.11`; `1.0.0-rc.6` remains a prerelease. We continue to avoid the 1.0 RC migration engine during this ORM migration. See the [npm version listing](https://www.npmjs.com/package/drizzle-kit?activeTab=versions).
- The 0.31.11 package declares `@esbuild-kit/esm-loader` alongside esbuild and tsx. Its transitive `@esbuild-kit/core-utils` dependency can retain esbuild 0.18.20, affected by GHSA-67mh-4wv8-2f99. The advisory concerns the esbuild development server's cross-origin request handling; it is not evidence that Drizzle Kit's ordinary schema/CLI path exposes that server. See upstream issue [#5481](https://github.com/drizzle-team/drizzle-orm/issues/5481) and [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99).
- A narrow pnpm override to the already-present patched `esbuild@0.28.2` is the preferred stable-line candidate, rather than adopting a prerelease or a repackaged third-party fork. However, this is only a candidate until the exact resolved dependency graph is confirmed and Drizzle Kit commands are smoke-tested. A global override must be checked for compatibility with all consumers.
- Do not add Drizzle packages or hand-edit `pnpm-lock.yaml` until the dependency graph is reproducibly resolved with pnpm 10.12.1 and the frozen-lockfile CI install passes. The repository has no `pnpm-workspace.yaml`; pnpm overrides, if selected, belong in the root package manifest's pnpm configuration.
- Required dependency gate before pinning: inspect `pnpm why esbuild`, `pnpm list esbuild @esbuild-kit/esm-loader @esbuild-kit/core-utils drizzle-kit --depth 10`, and `pnpm audit`; verify no vulnerable esbuild version remains; run Drizzle schema export/generate and migration CLI against a disposable PostgreSQL 16 database; then run the full CI matrix.

### D1 status
- [x] Reconfirmed the exact PR #73 Push and PR CI results for `4ba48d2`.
- [x] Rechecked all 28 historical migration file paths exist in the branch tree.
- [x] Confirmed the current lockfile already resolves esbuild 0.28.2 for tsx, but does not yet include Drizzle Kit.
- [ ] Exact full transitive dependency graph and advisory audit after Drizzle Kit is added.
- [ ] Generate exhaustive final index-name / columns / predicate / constraint matrix from disposable PostgreSQL catalog.
- [ ] Add Drizzle table declarations, generated SQL and catalog parity assertions.
- [ ] Hash all 28 historical migration files and enforce immutability.

### Next execution
1. Add Drizzle dependencies with an explicit, reviewed pnpm override only after lockfile resolution and CLI compatibility are testable in CI.
2. Implement the complete Drizzle schema with quoted identifiers and explicit SQL-only CHECK / partial unique indexes; do not generate physical foreign keys or triggers.
3. Generate a baseline into a fresh PostgreSQL 16 database and compare catalog objects to the reviewed final SQL state.
4. Keep all application queries on Prisma until the schema parity gate is green.


## D1.3 Source-derived partial unique index and trigger disposition matrix (2026-12-25)

The following partial unique indexes are explicitly present in the historical SQL and must be preserved in the Drizzle schema or reviewed SQL migration:

| Index | Table | Key | Predicate |
|---|---|---|---|
| OpaqueServerKeyVersion_one_active_per_purpose_key | OpaqueServerKeyVersion | purpose | status = 'ACTIVE' |
| AuthKeyRotation_one_in_flight_key | AuthKeyRotation | constant expression (1) | status NOT IN ('RETIRED', 'ABORTED') |
| OpaqueLoginState_one_pending_per_user_idx | OpaqueLoginState | userId | consumedAt IS NULL |
| OpaqueRegistrationChallenge_one_pending_per_user_idx | OpaqueRegistrationChallenge | userId | consumedAt IS NULL |
| OpaqueAccountRecovery_one_active_per_user_idx | OpaqueAccountRecovery | userId | status IN ('PENDING_EMAIL', 'EMAIL_VERIFIED', 'FACTOR_VERIFIED', 'CREDENTIAL_PREPARED') |
| OpaqueRecoveryRegistrationChallenge_one_pending_per_recovery_idx | OpaqueRecoveryRegistrationChallenge | recoveryId | consumedAt IS NULL |
| DeviceEnrollmentChallenge_one_pending_per_session_key | DeviceEnrollmentChallenge | sessionId | status = 'PENDING' |

Important: the key-rotation index is a unique expression index on constant (1), not a unique index on status. Replacing it with a normal unique status index changes semantics and incorrectly limits terminal history rows.

### SQL CHECK constraints requiring explicit parity

- CustomFestival endDate >= startDate.
- StatutoryRuleSet effectiveTo is null or >= effectiveFrom.
- AnnualHolidaySchedule year range 1900–2100.
- AuthSession deviceId/deviceOwnerId nullability and owner-match invariant.
- AuthKeyRotation oldKekId differs from newKekId; oldKekPurpose and newKekPurpose must both equal KEK.
- PasswordResetEmailControl singleton id and non-negative budgetCount, consecutiveFailures, generation.
- UserCredential opaqueRecord and opaqueKeyId must both be null or both non-null.
- OpaqueAccountRecovery and OpaqueRecoveryCode credentialVersion >= 0.
- OpaqueAccountRecoveryToken tokenHash and OpaqueRecoveryCode codeHash are exactly 64 lowercase hexadecimal characters.
- ChinaFestival dateRuleSchemaVersion > 0.
- DeviceEnrollmentChallenge credentialVersion non-negative, nonce digest format, consumed-state consistency, and origin format.

### Trigger and foreign-key final state

- The only user-defined trigger/function found in the historical migrations is the temporary recovery-code ownership trigger/function. Migration 20261222181000_remove_opaque_recovery_owner_trigger explicitly drops both. Do not recreate it.
- Migration 20261223120000_remove_physical_foreign_keys dynamically removes all physical foreign keys in application schemas. Migration 20261222190000_remove_set_null_reference_actions explicitly removes remaining SetNull references. Final catalog must contain zero physical foreign keys.
- PostgreSQL internal/system triggers are outside this policy. The regression check must filter user-defined triggers on application tables and report its catalog query.

### Limits of this source audit

This matrix is derived from migration SQL source and does not claim a live catalog comparison. Before D1 sign-off, run all historical migrations against disposable PostgreSQL 16, query pg_indexes, pg_constraint, pg_trigger, pg_attribute, pg_type, and pg_attrdef, then compare those results with the Drizzle-created baseline. Do not infer that an index or check survives solely because a migration contains CREATE; later migrations may drop or replace it.


## D1.4 Live PostgreSQL 16.16 catalog audit (2026-12-25)

**Evidence**
- Catalog generated by GitHub Actions [run 51705425681](https://github.com/lza/calendar/actions/runs/51705425681), using disposable `postgres:16-alpine` and all 28 historical Prisma migrations.
- Artifact: `postgres-16-catalog-9bcb56053c68ebc098f3dc2006aacd33a0119e8b`; database `calendar_catalog_test`; PostgreSQL `16.16`.
- This is the post-migration live catalog, not an inference from CREATE/DROP source statements.

**Catalog totals**
- 1 application schema: `public`.
- 25 physical tables: 24 application tables plus Prisma bookkeeping table `_prisma_migrations`. The 24 application tables match all Prisma models.
- 233 columns including `_prisma_migrations`; 225 application columns.
- 10 PostgreSQL enum types with 41 labels; names and ordered values match Prisma schema.
- 89 indexes: 49 unique and 40 non-unique, including the Prisma bookkeeping index.
- 48 constraints: 25 primary keys, 22 CHECK constraints, 1 table-level UNIQUE constraint, zero foreign keys.
- Zero user-defined triggers.

**Seven live partial unique indexes**
1. `OpaqueServerKeyVersion_one_active_per_purpose_key`: `purpose` WHERE status = ACTIVE.
2. `AuthKeyRotation_one_in_flight_key`: constant expression `(1)` WHERE status is neither RETIRED nor ABORTED.
3. `OpaqueLoginState_one_pending_per_user_idx`: `userId` WHERE `consumedAt IS NULL`.
4. `OpaqueRegistrationChallenge_one_pending_per_user_idx`: `userId` WHERE `consumedAt IS NULL`.
5. `OpaqueAccountRecovery_one_active_per_user_idx`: `userId` for the four in-progress recovery states.
6. `OpaqueRecoveryRegistrationChallenge_one_pending_per_recovery_id`: `recoveryId` WHERE `consumedAt IS NULL`.
7. `DeviceEnrollmentChallenge_one_pending_per_session_key`: `sessionId` WHERE status = PENDING.

The KEK rotation index is confirmed by `pg_get_indexdef` as `USING btree ((1))`; do not replace it with a unique status index.

**22 live CHECK constraints**
- `AnnualHolidaySchedule_year_check`
- `AuthKeyRotation_distinct_keks_check`
- `AuthKeyRotation_newKekPurpose_is_KEK_check`
- `AuthKeyRotation_oldKekPurpose_is_KEK_check`
- `AuthSession_deviceOwner_matches_user_check`
- `ChinaFestival_dateRuleSchemaVersion_check`
- `CustomFestival_date_range_check`
- `DeviceEnrollmentChallenge_consumedAt_matches_status`
- `DeviceEnrollmentChallenge_credentialVersion_nonnegative`
- `DeviceEnrollmentChallenge_nonceHash_sha256_hex`
- `DeviceEnrollmentChallenge_origin_format`
- `OpaqueAccountRecovery_credentialVersion_check`
- `OpaqueAccountRecoveryToken_tokenHash_format_check`
- `OpaqueRecoveryCode_codeHash_format_check`
- `OpaqueRecoveryCode_credentialVersion_check`
- `OpaqueRecoveryRegistrationChallenge_credentialVersion_check`
- `PasswordResetEmailControl_budget_count_check`
- `PasswordResetEmailControl_failures_check`
- `PasswordResetEmailControl_generation_check`
- `PasswordResetEmailControl_singleton_id_check`
- `StatutoryRuleSet_effective_range_check`
- `UserCredential_opaqueRecord_keyId_consistent`

**Corrections from live evidence**
- Earlier source prose omitted `DeviceEnrollmentChallenge_consumedAt_matches_status` and `OpaqueRecoveryRegistrationChallenge_credentialVersion_check`; both are now included above.
- The extra physical table and eight columns are Prisma's `_prisma_migrations`, not missing application models. Do not add it to Drizzle application schema.
- D1.4 catalog gate: [x] 28 historical migrations applied; [x] 24/24 model tables and 10/10 enums; [x] seven partial unique indexes and 22 CHECK constraints; [x] zero FK and user-defined triggers.
- Still pending: Drizzle baseline generation and comparison against this catalog; historical migration SHA-256 manifest and CI immutability enforcement.


## Historical Prisma migration immutability baseline

- Baseline manifest: `prisma/migrations/legacy-sha256.json`.
- It records SHA-256 digests of the exact 28 historical `migration.sql` files, computed from raw file bytes using Node's `node:crypto`.
- CI validates the exact migration directory/path set and every file digest before dependency installation. Adding, removing, renaming, replacing, or editing a legacy migration file fails the audit.
- The manifest's `baselineCommit` identifies the branch HEAD whose migration files were hashed. The exporter explicitly uses `github.event.pull_request.head.sha` on pull requests (not the synthetic merge SHA); manual runs use `github.sha`.
- This immutable set applies only to the 28 legacy Prisma migrations. New Drizzle migrations must live outside `prisma/migrations` and follow the new migration workflow.


## D1.5 Exhaustive PostgreSQL Catalog inventory (2026-12-25)

**Source and scope**
- Source: PostgreSQL Catalog Audit [run 51706950812](https://github.com/lza/calendar/actions/runs/51706950812), artifact `postgres-16-catalog-and-legacy-hashes-4f69fe1e23a2c411bb590037de63f2205f7047c3`.
- The audit applied all 28 immutable historical Prisma migrations to a disposable `postgres:16-alpine` service (PostgreSQL 16.16).
- Live application catalog: 24 tables, 225 columns, 10 enum types / 41 ordered labels, 88 indexes, 47 constraints (24 PK, 22 CHECK, 1 table-level UNIQUE), zero FKs, zero user-defined triggers.
- Excluded from application schema: Prisma's internal `_prisma_migrations` table and its one index / one primary-key constraint.
- The audit artifact's digest manifest independently reports 28 SHA-256 entries. Its per-file digests are the same baseline set; its `baselineCommit` is the current PR head at export time.


### Exhaustive live index inventory (88 application indexes)

The following list is generated from `pg_indexes` after all 28 historical migrations. It includes primary-key indexes and unique indexes; `UNIQUE` marks uniqueness, and each parenthesized expression is the exact indexed key. Partial predicates are retained verbatim in normalized PostgreSQL form.

- **AnnualHolidaySchedule** (3): `AnnualHolidaySchedule_country_year_isActive_idx` (country, year, "isActive"); `AnnualHolidaySchedule_country_year_version_key` UNIQUE (country, year, version); `AnnualHolidaySchedule_pkey` UNIQUE (id)
- **AuthAuditEvent** (3): `AuthAuditEvent_eventType_createdAt_idx` ("eventType", "createdAt"); `AuthAuditEvent_pkey` UNIQUE (id); `AuthAuditEvent_userId_createdAt_idx` ("userId", "createdAt")
- **AuthDevice** (3): `AuthDevice_pkey` UNIQUE (id); `AuthDevice_userId_id_key` UNIQUE ("userId", id); `AuthDevice_userId_status_createdAt_idx` ("userId", status, "createdAt")
- **AuthKeyRotation** (5): `AuthKeyRotation_newKekId_idx` ("newKekId"); `AuthKeyRotation_oldKekId_idx` ("oldKekId"); `AuthKeyRotation_one_in_flight_key` UNIQUE ((1)) WHERE (status <> ALL (ARRAY['RETIRED'::"AuthKeyRotationStatus", 'ABORTED'::"AuthKeyRotationStatus"])); `AuthKeyRotation_pkey` UNIQUE (id); `AuthKeyRotation_status_startedAt_idx` (status, "startedAt")
- **AuthRateLimit** (2): `AuthRateLimit_pkey` UNIQUE (key); `AuthRateLimit_updatedAt_idx` ("updatedAt")
- **AuthSession** (5): `AuthSession_deviceId_revokedAt_idx` ("deviceId", "revokedAt"); `AuthSession_pkey` UNIQUE (id); `AuthSession_tokenHash_key` UNIQUE ("tokenHash"); `AuthSession_userId_expiresAt_idx` ("userId", "expiresAt"); `AuthSession_userId_id_deviceId_key` UNIQUE ("userId", id, "deviceId")
- **CalendarSettings** (2): `CalendarSettings_pkey` UNIQUE (id); `CalendarSettings_userId_key` UNIQUE ("userId")
- **ChinaFestival** (3): `ChinaFestival_country_isActive_sortOrder_idx` (country, "isActive", "sortOrder"); `ChinaFestival_country_key_key` UNIQUE (country, key); `ChinaFestival_pkey` UNIQUE (id)
- **CustomFestival** (5): `CustomFestival_pkey` UNIQUE (id); `CustomFestival_scope_endDate_idx` (scope, "endDate"); `CustomFestival_scope_startDate_idx` (scope, "startDate"); `CustomFestival_userId_endDate_idx` ("userId", "endDate"); `CustomFestival_userId_startDate_idx` ("userId", "startDate")
- **DeviceEnrollmentChallenge** (6): `DeviceEnrollmentChallenge_expiresAt_idx` ("expiresAt"); `DeviceEnrollmentChallenge_nonceHash_key` UNIQUE ("nonceHash"); `DeviceEnrollmentChallenge_one_pending_per_session_key` UNIQUE ("sessionId") WHERE (status = 'PENDING'::"AuthChallengeStatus"); `DeviceEnrollmentChallenge_pkey` UNIQUE (id); `DeviceEnrollmentChallenge_sessionId_status_expiresAt_idx` ("sessionId", status, "expiresAt"); `DeviceEnrollmentChallenge_userId_status_expiresAt_idx` ("userId", status, "expiresAt")
- **OpaqueAccountRecovery** (5): `OpaqueAccountRecovery_expiresAt_status_idx` ("expiresAt", status); `OpaqueAccountRecovery_one_active_per_user_idx` UNIQUE ("userId") WHERE status IN (PENDING_EMAIL, EMAIL_VERIFIED, FACTOR_VERIFIED, CREDENTIAL_PREPARED); `OpaqueAccountRecovery_pkey` UNIQUE (id); `OpaqueAccountRecovery_userId_id_key` UNIQUE ("userId", id); `OpaqueAccountRecovery_userId_status_expiresAt_idx` ("userId", status, "expiresAt")
- **OpaqueAccountRecoveryToken** (4): `OpaqueAccountRecoveryToken_expiresAt_consumedAt_idx` ("expiresAt", "consumedAt"); `OpaqueAccountRecoveryToken_pkey` UNIQUE (id); `OpaqueAccountRecoveryToken_recoveryId_key` UNIQUE ("recoveryId"); `OpaqueAccountRecoveryToken_tokenHash_key` UNIQUE ("tokenHash")
- **OpaqueLoginState** (4): `OpaqueLoginState_expiresAt_consumedAt_idx` ("expiresAt", "consumedAt"); `OpaqueLoginState_one_pending_per_user_idx` UNIQUE ("userId") WHERE ("consumedAt" IS NULL); `OpaqueLoginState_pkey` UNIQUE (id); `OpaqueLoginState_userId_expiresAt_idx` ("userId", "expiresAt")
- **OpaqueRecoveryCode** (4): `OpaqueRecoveryCode_codeHash_key` UNIQUE ("codeHash"); `OpaqueRecoveryCode_consumedByRecoveryId_idx` ("consumedByRecoveryId"); `OpaqueRecoveryCode_pkey` UNIQUE (id); `OpaqueRecoveryCode_userId_credentialVersion_consumedAt_revokedA` ("userId", "credentialVersion", "consumedAt", "revokedAt")
- **OpaqueRecoveryRegistrationChallenge** (5): `OpaqueRecoveryRegistrationChallenge_expiresAt_consumedAt_idx` ("expiresAt", "consumedAt"); `OpaqueRecoveryRegistrationChallenge_one_pending_per_recovery_id` UNIQUE ("recoveryId") WHERE ("consumedAt" IS NULL); `OpaqueRecoveryRegistrationChallenge_pkey` UNIQUE (id); `OpaqueRecoveryRegistrationChallenge_recoveryId_expiresAt_idx` ("recoveryId", "expiresAt"); `OpaqueRecoveryRegistrationChallenge_userId_expiresAt_idx` ("userId", "expiresAt")
- **OpaqueRegistrationChallenge** (4): `OpaqueRegistrationChallenge_expiresAt_consumedAt_idx` ("expiresAt", "consumedAt"); `OpaqueRegistrationChallenge_one_pending_per_user_idx` UNIQUE ("userId") WHERE ("consumedAt" IS NULL); `OpaqueRegistrationChallenge_pkey` UNIQUE (id); `OpaqueRegistrationChallenge_userId_expiresAt_idx` ("userId", "expiresAt")
- **OpaqueServerKeyVersion** (4): `OpaqueServerKeyVersion_id_purpose_key` UNIQUE (id, purpose); `OpaqueServerKeyVersion_one_active_per_purpose_key` UNIQUE (purpose) WHERE status = 'ACTIVE'; `OpaqueServerKeyVersion_pkey` UNIQUE (id); `OpaqueServerKeyVersion_purpose_status_idx` (purpose, status)
- **PasswordResetEmailControl** (1): `PasswordResetEmailControl_pkey` UNIQUE (id)
- **PasswordResetToken** (3): `PasswordResetToken_pkey` UNIQUE (id); `PasswordResetToken_tokenHash_key` UNIQUE ("tokenHash"); `PasswordResetToken_userId_expiresAt_idx` ("userId", "expiresAt")
- **RecoveryChallenge** (5): `RecoveryChallenge_deviceId_status_expiresAt_idx` ("deviceId", status, "expiresAt"); `RecoveryChallenge_expiresAt_idx` ("expiresAt"); `RecoveryChallenge_nonceHash_key` UNIQUE ("nonceHash"); `RecoveryChallenge_pkey` UNIQUE (id); `RecoveryChallenge_sessionId_status_expiresAt_idx` ("sessionId", status, "expiresAt")
- **SecureChannel** (4): `SecureChannel_deviceId_status_expiresAt_idx` ("deviceId", status, "expiresAt"); `SecureChannel_pkey` UNIQUE (id); `SecureChannel_sessionId_status_expiresAt_idx` ("sessionId", status, "expiresAt"); `SecureChannel_userId_status_expiresAt_idx` ("userId", status, "expiresAt")
- **StatutoryRuleSet** (3): `StatutoryRuleSet_country_isActive_effectiveFrom_idx` (country, "isActive", "effectiveFrom"); `StatutoryRuleSet_country_version_key` UNIQUE (country, version); `StatutoryRuleSet_pkey` UNIQUE (id)
- **User** (2): `User_email_key` UNIQUE (email); `User_pkey` UNIQUE (id)
- **UserCredential** (3): `UserCredential_authScheme_updatedAt_idx` ("authScheme", "updatedAt"); `UserCredential_pkey` UNIQUE (id); `UserCredential_userId_key` UNIQUE ("userId")

> There are 88 application indexes: 48 unique (including 24 primary keys) and 40 non-unique. The 89th index belongs to Prisma's internal `_prisma_migrations` table and is excluded from the Drizzle application schema.



### Exhaustive live CHECK constraint inventory (22)

| Table | Constraint | PostgreSQL definition |
|---|---|---|
| AnnualHolidaySchedule | AnnualHolidaySchedule_year_check | `CHECK (year >= 1900 AND year <= 2100)` |
| AuthKeyRotation | AuthKeyRotation_distinct_keks_check | `CHECK ("oldKekId" <> "newKekId")` |
| AuthKeyRotation | AuthKeyRotation_newKekPurpose_is_KEK_check | `CHECK ("newKekPurpose" = 'KEK')` |
| AuthKeyRotation | AuthKeyRotation_oldKekPurpose_is_KEK_check | `CHECK ("oldKekPurpose" = 'KEK')` |
| AuthSession | AuthSession_deviceOwner_matches_user_check | `CHECK ("deviceId" IS NULL AND "deviceOwnerId" IS NULL OR "deviceId" IS NOT NULL AND "deviceOwnerId" = "userId")` |
| ChinaFestival | ChinaFestival_dateRuleSchemaVersion_check | `CHECK ("dateRuleSchemaVersion" > 0)` |
| CustomFestival | CustomFestival_date_range_check | `CHECK ("endDate" >= "startDate")` |
| DeviceEnrollmentChallenge | DeviceEnrollmentChallenge_consumedAt_matches_status | `CHECK ((status = 'CONSUMED') = ("consumedAt" IS NOT NULL))` |
| DeviceEnrollmentChallenge | DeviceEnrollmentChallenge_credentialVersion_nonnegative | `CHECK ("credentialVersion" >= 0)` |
| DeviceEnrollmentChallenge | DeviceEnrollmentChallenge_nonceHash_sha256_hex | `CHECK ("nonceHash" ~ '^[0-9a-f]{64}$')` |
| DeviceEnrollmentChallenge | DeviceEnrollmentChallenge_origin_format | `CHECK ("origin" ~ '^https?://[^/]+$')` |
| OpaqueAccountRecovery | OpaqueAccountRecovery_credentialVersion_check | `CHECK ("credentialVersion" >= 0)` |
| OpaqueAccountRecoveryToken | OpaqueAccountRecoveryToken_tokenHash_format_check | `CHECK ("tokenHash" ~ '^[0-9a-f]{64}$')` |
| OpaqueRecoveryCode | OpaqueRecoveryCode_codeHash_format_check | `CHECK ("codeHash" ~ '^[0-9a-f]{64}$')` |
| OpaqueRecoveryCode | OpaqueRecoveryCode_credentialVersion_check | `CHECK ("credentialVersion" >= 0)` |
| OpaqueRecoveryRegistrationChallenge | OpaqueRecoveryRegistrationChallenge_credentialVersion_check | `CHECK ("credentialVersion" >= 0)` |
| PasswordResetEmailControl | PasswordResetEmailControl_budget_count_check | `CHECK ("budgetCount" >= 0)` |
| PasswordResetEmailControl | PasswordResetEmailControl_failures_check | `CHECK ("consecutiveFailures" >= 0)` |
| PasswordResetEmailControl | PasswordResetEmailControl_generation_check | `CHECK ("generation" >= 0)` |
| PasswordResetEmailControl | PasswordResetEmailControl_singleton_id_check | `CHECK (id = 1)` |
| StatutoryRuleSet | StatutoryRuleSet_effective_range_check | `CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom")` |
| UserCredential | UserCredential_opaqueRecord_keyId_consistent | `CHECK ("opaqueRecord" IS NULL AND "opaqueKeyId" IS NULL OR "opaqueRecord" IS NOT NULL AND "opaqueKeyId" IS NOT NULL)` |


**D1 implementation consequence**
- Drizzle declarations must use exact quoted PostgreSQL table/column names; do not silently camel-case physical identifiers.
- All ordinary and unique indexes above are part of parity. The seven partial unique indexes and all 22 CHECK constraints require explicit definitions or SQL-only migration statements.
- Do not model any scalar logical reference as a Drizzle foreign key. No `references()` declarations and no relation-generated FK DDL.
- The KEK in-flight uniqueness invariant must remain the expression index on constant `(1)`; a normal unique index on `status` is not equivalent.
- The next implementation batch will create modular Drizzle declarations from this catalog, then run generated DDL against a fresh PostgreSQL 16 database and compare the resulting catalog to this baseline.


## D1.7 Drizzle dependency and schema-tooling security decision (2026-12-25)

**Stable-line selection**
- Official Drizzle documentation currently identifies drizzle-orm 0.45.4 as the stable line and distinguishes the 1.0 release-candidate line as a breaking migration-engine/API transition. Keep the migration on stable 0.45.x; do not introduce a 1.0 RC merely to avoid a tooling advisory.
- Candidate runtime package: drizzle-orm@0.45.4.
- Candidate schema validator package: drizzle-zod@0.8.3 or a later verified compatible patch. Stable 0.45.x uses the standalone drizzle-zod package; do not import the v1-only drizzle-orm/zod path. The selected version must be checked against this repository's Zod 4 version and lockfile peer resolution before adoption.
- Candidate CLI: drizzle-kit@0.31.11 (stable). Its published dependency manifest includes @esbuild-kit/esm-loader, esbuild, and tsx; the @esbuild-kit packages are deprecated and the transitive chain can resolve vulnerable esbuild@0.18.20.

**Security finding and bounded remediation candidate**
- GHSA-67mh-4wv8-2f99 affects esbuild versions through 0.24.2; the issue concerns the esbuild development server's cross-origin request/response handling. This is a development-tool dependency, not evidence that the Drizzle CLI itself exposes the vulnerable server path.
- Do not accept esbuild@0.18.20 in the resolved dependency graph. Do not replace the official Drizzle package with a third-party repackaging.
- Candidate remediation is a narrowly scoped pnpm override for the deprecated @esbuild-kit/core-utils consumer, pinning its esbuild child to the already-used patched root-compatible 0.28.2; avoid a global override that changes unrelated esbuild consumers.
- This override is a candidate, not yet approved for merge: the generated lockfile must prove that the old nested 0.18.20 is absent, pnpm audit must report no matching advisory, and drizzle-kit generate plus config/schema loading must pass under Node 24. If the scoped override breaks the loader, stop and reassess rather than widening the override or adopting an RC without review.

**Implementation gate**
- [x] Confirm official stable Drizzle ORM line and stable/RC distinction.
- [x] Identify stable drizzle-kit dependency path and deprecated esbuild-kit chain.
- [x] Identify Zod 4-compatible stable drizzle-zod candidate.
- [ ] Add exact dependencies and scoped override using pnpm 10.12.1; regenerate, never hand-edit, pnpm-lock.yaml.
- [ ] Inspect the full resolved dependency tree and run pnpm audit.
- [ ] Smoke-test Drizzle Kit schema loading/generation and PostgreSQL 16 baseline application.
- [ ] Run Push CI, PR CI, and Catalog Audit on the resulting HEAD.

No dependency or lockfile change is made in this decision record. The current environment has no repository clone and cannot truthfully run pnpm or regenerate the lockfile; therefore the package installation step remains gated on the repository's normal pnpm environment.


## D1.8 Correction: current Drizzle Kit package metadata and Zod 4 peer compatibility (2026-12-25)

The D1.7 dependency-chain warning above was based on stale package metadata and is superseded by this current-source check. Do not apply the proposed esbuild override.

- The current official drizzle-kit@0.31.11 package manifest declares `@esbuild-kit/esm-loader` `^2.5.5`, `esbuild` `^0.25.4`, and `tsx` `^4.21.0`. The previously recorded assumption that this exact CLI release resolves esbuild 0.18.20 through that dependency chain is not supported by the current manifest. Do not force an esbuild override without evidence from the actual pnpm resolution graph.
- The repository's existing pnpm-lock.yaml already resolves esbuild@0.28.2 and zod@4.6.7; it currently contains no Drizzle packages. This is a lockfile inspection, not a new dependency install or CLI test.
- npm package metadata for drizzle-zod@0.8.3 reports peer dependencies `drizzle-orm >=0.36.0` and `zod ^3.25.0 || ^4.0.0`; therefore it is compatible with the project's Zod 4 line without a v3 namespace workaround. Continue using the standalone `drizzle-zod` package with stable Drizzle 0.45.x.
- The earlier blanket statement that stable 0.45.x must only use standalone drizzle-zod remains correct; the peer compatibility reason is now explicitly verified.
- Security gate is updated: add exact packages without a speculative override, regenerate lockfile with pnpm 10.12.1, inspect actual resolved dependency graph and run pnpm audit. Add an override only if the resolved graph demonstrates a vulnerable affected version and a documented compatibility-safe fix.

Evidence: official drizzle-kit package manifest (0.31.11), npm drizzle-zod@0.8.3 peer metadata, and the repository lockfile at the preceding HEAD.
