# Drizzle Schema Parity Inventory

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
