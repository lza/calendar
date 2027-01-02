# Maintenance Operation Audit Inventory

Status: inventory established; durable audit implementation remains incomplete for the unverified production-capable operations listed below. Registration reconciliation remains a separate planned operation. The SSO auth-rate-limit cleanup now has Worker/OIDC source and isolated PostgreSQL CI evidence, but its canonical operation remains `planned` pending Stage 10 real-runtime acceptance and separately approved activation. This document is a release-control artifact, not a claim that every listed command emits durable audit records.

## Scope and rule

Every script under `scripts/` is inventoried in `config/audit-operation-catalog.json` under `maintenanceScripts`. The CI checker compares that inventory with the actual script tree, so adding or deleting a script requires an explicit classification.

Production-capable maintenance, deployment, backup/restore, key-management, privileged database mutation, and sensitive database/key-registry inspection commands require a stable operation key and a durable operator/run record. Test-only scripts require explicit disposable-target guards. Static repository checks and local asset tooling are explicitly classified as non-business-data operations.

## Production-capable operations requiring durable audit

| Script | Operation key | Current status | Required record |
|---|---|---|---|
| `backup-db.sh` | `maintenance.database.backup` | Unverified | Operator, source DB identity, backup manifest/checksum, start/end/result, destination reference |
| `restore-db.sh` | `maintenance.database.restore` | Unverified | Operator, target DB identity, source backup manifest, explicit approval/change ID, start/end/result and recovery verification |
| `provision-database-roles.mjs` | `maintenance.database.roles.provision` | Unverified | Operator, target DB, role/grant change summary, outcome; no passwords |
| `reset-drizzle-database.ts` | `maintenance.database.reset` | Unverified | Operator, exact target DB, explicit confirmation/change ID, pre/post schema fingerprints and outcome |
| `deploy-ubuntu.sh` | `maintenance.deployment.execute` | Unverified | Trusted CI/SSH actor, deployment/change ID, artifact digest, environment, migration/deployment result |
| `seed-admin.ts` | `maintenance.admin.seed` | Unverified | Actual operator actor, target environment, created/promoted subject ID, outcome; never treat the seeded admin as the actor |

GOV-ARCH-010 G2 source review confirms that the current seed-admin upsert overwrites the existing password hash and forces ADMIN on email conflict, while also writing Calendar role/settings in the same transaction. Before source migration, it must become root orchestration over SSO identity upsert and Calendar ADMIN/settings provisioning. The SSO identity command must acquire the shared normalized-email advisory lock and fail closed if an active RegistrationIntent exists; it must never preempt or adopt that intent. This is a documented target contract, not an implemented behavior.
| `seed-china-festivals.ts` | `maintenance.reference.chinafestivals.seed` | Unverified | Operator, target environment, inserted/updated counts, seed revision and outcome |
| `seed-drizzle-system-data.ts` | `maintenance.systemdata.seed` | Unverified | Operator, target environment, initialized control-data keys and outcome |
| `register-auth-key-metadata.ts` | `maintenance.authkeys.registry.register` | Unverified | Operator, key IDs, metadata revision and outcome; never key material |
| `audit-auth-key-registry.ts` | `maintenance.authkeys.registry.audit` | Unverified | Operator, registry/file key IDs, finding counts and outcome; never key material |
| `check-auth-key-file.ts` | `maintenance.authkeys.file.inspect` | Unverified | Operator, key IDs, permission/integrity findings and outcome; never file contents |
| `init-auth-key-file.ts` | `maintenance.authkeys.file.initialize` | Unverified | Operator, generated key IDs, file permission result and outcome; never secret bytes |
| `init-opaque-dummy-record.ts` | `maintenance.opaque.dummyrecord.initialize` | Unverified | Operator, algorithm/key version identifiers and outcome; never OPAQUE record or secret material |
| `init-opaque-server-setup.ts` | `maintenance.opaque.server.setup` | Unverified | Operator, key/configuration identifiers and outcome; never secret material |
| `assert-audit-ledger-privileges.mjs` | `maintenance.auditledger.privileges.inspect` | Unverified | Operator, target DB identity, ACL/ownership findings and outcome |
| `assert-no-physical-foreign-keys.ts` | `maintenance.database.foreignkeys.inspect` | Unverified | Operator, target DB identity, catalog finding counts and outcome |
| `audit-database-policy.ts` | `maintenance.database.policy.audit` | Unverified | Operator, target DB identity, policy finding counts and outcome |

The current inventory deliberately leaves these operations unverified. The Ubuntu deployment script now runs `pnpm audit:check-operation-catalog:release` inside the built app image before database startup or migration; it must fail until every production-capable operation has a verified durable audit implementation.

## Test-only operations

These scripts are explicitly classified as test-only in the machine-readable catalog:

- `cleanup-test-audit-triggers.mjs` — requires `DATABASE_ENVIRONMENT=test`, separated runtime/migration roles, and exact host/port/database identity equality for runtime, migration and disposable-test URLs before any DROP statement.
- `assert-audit-history-preserved.mjs` — requires `DATABASE_ENVIRONMENT=test`; `SSO_DATABASE_URL` must use `sso_runtime` and match the loopback host/port/database of `AUTH_PERSISTENCE_TEST_DATABASE_URL`; reads one fixed migration-preservation fixture.
- `seed-audit-history-before-sso-migration.mjs` — requires `DATABASE_ENVIRONMENT=test`; `DATABASE_URL` must exactly equal loopback `AUTH_PERSISTENCE_TEST_DATABASE_URL` and authenticate as `calendar_runtime`; inserts one fixed legacy-format fixture before migration 0002.
- `export-postgres-catalog.mjs`
- `run-integration-tests.mjs`
- `seed-opaque-test-account.ts`
- `stress-opaque-malformed-input.ts`
- `verify-drizzle-baseline.mjs`
- `verify-drizzle-forward-migration.mjs`

Their test-only classification is valid only while exact disposable-target guards remain in place. Any widening to development or production targets requires a new operation key, operator audit, and negative target-guard tests.

## Repository validation and local tooling

The remaining scripts are classified in the JSON inventory as read-only repository validation, database policy inspection, or local tooling: database-target guard, TypeScript policy checks, Drizzle lifecycle/runtime checks, legacy migration archive verification, audit source-policy checks, static database-policy checks, the PostgreSQL target-identity helper, the WP0 remediation-disposition policy helper (`scripts/lib/wp0-remediation-disposition-policy.mjs`), the registration saga G3 contract policy helper (`scripts/lib/registration-saga-g3-contract-policy.mjs`), and font synchronization.

If one of these scripts gains access to production data, performs a privileged mutation, reads key material, or changes deployed state, its classification must be upgraded before the code is accepted.

## Audit transport and trust requirements

- The operator identity must come from a trusted execution identity (for example, authenticated SSH principal or CI workload identity), not an arbitrary caller-supplied string.
- Each invocation needs a stable run ID and change/approval reference, with start and terminal success/failure records. Interrupted runs must remain visibly incomplete until reconciled.
- Backup, restore, schema reset, and role provisioning cannot rely solely on the target database's own audit table: that table may be unavailable, dropped, or being restored. They require an independent append-only control-plane audit sink, followed by a database-side event when safe and applicable.
- Database-side maintenance events must use a constrained writer identity and the same strict metadata allowlist. Key material, passwords, connection strings, cookies, tokens, OPAQUE records, recovery codes, and raw command environments must never be recorded.
- Backups must bind to a verifiable manifest/checksum. Restore must reference the exact backup manifest and record post-restore integrity checks. Backup rotation must never delete every durable copy of the audit ledger.
- Test-only setup/cleanup must remain isolated from production and must never create or remove production audit objects.

## Data growth and retrieval

Maintenance-run audit records follow the global data-growth and retrieval architecture: append-only authoritative records, stable run/operation keys, bounded cursor-based queries, verified backups, and measured indexing/partitioning decisions. External control-plane records must be independently retained and exportable for incident reconstruction. No maintenance log retention policy may shorten the permanent retention of security audit evidence.


## Source review addendum — 2026-12-27 (WP0 evidence only)

The following source-level checks were performed without executing any maintenance command or connecting to a database:

| Script / command | Directly observed control | Evidence gap / disposition |
|---|---|---|
| assert-database-target.ts and guarded pnpm entrypoints | Validates selected operation, target URL, connected database name, and optional expected server address | A target guard is not operator identity, approval, or durable run audit; retain as separate controls |
| reset-drizzle-database.ts | Revalidates reset target, checks connected database identity, rejects production, wraps schema recreation in a transaction | No independent operator/change audit observed; stage 10 evidence/debt |
| provision-database-roles.mjs | Requires runtime/migration/admin URLs to identify the same database; dedicated role names; loopback-only development; exact production confirmation | Role/ACL mutation has no trusted actor/run/change record in reviewed source; stage 10 |
| seed-china-festivals.ts, seed-drizzle-system-data.ts | Target guard plus idempotent upsert/singleton verification | Idempotency does not establish operator audit; seed operations remain unverified in catalog |
| init-auth-key-file.ts | Non-root service account, normalized absolute path, owner/mode checks, no-follow exclusive create, no overwrite | No durable operator/run record observed; never record key bytes; stage 10 |
| check-auth-key-file.ts | Reports provider health/provider type, catches errors without printing key material | Operator audit still unverified |
| backup-db.sh | Local gzip pg_dump; restrictive directory/file modes | No encryption, offsite copy, manifest/checksum, retention/restore verification or independent audit observed; stage 10 |
| restore-db.sh | Explicit interactive RESTORE confirmation and destructive schema recreation | No source manifest/checksum binding, pre-restore snapshot, post-restore integrity verification or independent audit observed; stage 10 |
| deploy-ubuntu.sh | Root/sudo deployment and generated .env handling | Trusted deployment actor/change ID/artifact digest audit incomplete; existing proxy-header Compose injection mismatch remains; stage 10 |
| seed-admin.ts | Zod input validation and seed target guard | Existing-email upsert replaces password hash and forces ADMIN role; requires approved admin bootstrap/recovery semantics and operator audit; stages 9/10 |

These are observations of the reviewed source revision, not proof of production deployment behavior. No scripts were executed. The machine-readable maintenance catalog continues to mark production-capable operations unverified; this review does not promote any entry to verified.


## Source review addendum — 2026-12-27 (second pass)

Additional source-level evidence:
- Key-registry audit compares file inventory/active KEK and DB metadata without printing key material; key metadata registration inserts only missing records under a serializable transaction and rejects inconsistent lifecycle state rather than silently repairing it.
- PostgreSQL ACL gate checks runtime/migrator role attributes, ownership, membership, and AuthAuditEvent ACL. The no-FK assertion is explicitly test-targeted and checks connected database identity.
- Catalog export requires DATABASE_ENVIRONMENT=test, exact equality with AUTH_PERSISTENCE_TEST_DATABASE_URL, and a *_test database; it exports schema metadata and rejects physical FKs/user triggers. Test trigger cleanup requires test environment, separated runtime/migration roles, and exact target matching before dropping fixed test-only objects.
- OPAQUE setup/dummy initialization validates the key-file structure, uses SHA-256 compare-and-replace and atomic file replacement, refuses overwrite, and prints only the server public key (not private setup material).
- OPAQUE test-account seeding is constrained to loopback calendar_auth_test and refuses existing accounts, but prints the test email and password to stdout. This creates a credential exposure risk if logs are retained/shared; stage 10 follow-up. Do not use real accounts or passwords.
- Malformed-input stress tool runs 5,000 iterations per seven OPAQUE entrypoints with child-process, RSS, and timeout guards. It is a bounded stress harness, not proof of browser E2E or production load safety.
- Drizzle baseline/forward migration harness is test-only and supports CI validation; formal stage 5 acceptance remains separate.
- Static governance checks are source scanners and do not substitute for runtime/business-outcome evidence.

No script was executed and no DB/key/deployment state was changed. This second pass does not promote any maintenance catalog item from unverified to verified.


## Planned maintenance contract — registration provisioning reconciliation (G1 frozen; implementation pending)

ADR-037 §8.6 defines a future root orchestration command for recovering SSO RegistrationIntent and Calendar provisioning. This is a design contract only; no command currently exists and no catalog entry is being claimed as implemented.

- Planned command: reconcile-registration-provisioning.ts; stable operation key: maintenance.registration.reconcile.
- Before implementation, add the script to config/audit-operation-catalog.json and this inventory in the same complete work package; the existing script-tree/catalog parity gate must remain strict.
- Trusted actor must come from authenticated SSH principal or CI workload identity. Require stable run ID, target environment, change/approval reference, start and terminal outcome. Never trust a caller-supplied actor string.
- Default mode is dry-run. Mutating apply requires explicit apply mode, a bounded target/batch, and a durable independent append-only control-plane audit sink. If the sink, trusted identity, approval reference, or exact target cannot be verified, fail closed.
- Run records may contain operation/step, intentId, subjectId, correlationId, bounded outcome/reason codes and counts only. Never record email, nickname, passwordHash, plaintext credentials, connection strings, tokens, cookies, OPAQUE material, recovery codes, request bodies, or raw exception objects.
- The command must call only SSO/Calendar public owner commands. It must not import app-private DB clients/schemas/services, issue cross-domain SQL, or execute compensating deletes.
- Interrupted runs remain visibly incomplete and require explicit reconciliation of the existing run/correlation. The command must report per-subject outcomes and must not report global success when any requested item failed or remained indeterminate.
- This planned command remains absent from the machine-readable catalog until implementation; adding a catalog row before the script exists would violate the current exact inventory gate.


## Registration saga G3 policy gate clarification — 2026-12-31

G1 and G2 are documented and complete. G3 is limited to automated integrity checks over ADR-037 §8.7, G3 boundary gates §7 and Blueprint §130.7–§130.9. It does not claim runtime verification and does not add an operational maintenance command. Its pure static policy helper is inventoried as read-only repository validation in the machine-readable script-tree catalog; this is inventory parity, not an operator-audited maintenance operation. Real PostgreSQL concurrency, schema/index/SQL, lease fencing, Calendar ensure/close, audit rollback, HTTP/DB postconditions, pool/transaction lifecycle and per-test rollback remain G4 acceptance. The reconciliation command remains planned only; no script or operation catalog entry exists.

## SSO auth-rate-limit cleanup — current G4 source and CI status (2027-01-02)

- Stable operation key: `maintenance.authratelimit.cleanup`; owner: SSO; entrypoint: `apps/sso/maintenance/auth-rate-limit-cleanup.ts`.
- Canonical catalog location: `plannedMaintenanceOperations[]`; `implementationStatus=planned`; `auditRequired=true`. This planned-operation record is deliberately separate from root `maintenanceScripts[]` filesystem parity.
- Required event phases: `STARTED`, `SUCCEEDED`, `FAILED`, `SKIPPED_OVERLAP`. Bounded metadata: `runId`, `invocationId`, `attempt`, `result`, `cutoff`, `deletedCount`. Workload actor is derived only from validated OIDC issuer/subject; caller-supplied actor and raw token/header/signature are prohibited.
- The Worker and OIDC workload-token verifier source now exist. The executable entrypoint is fail-closed and test-only: it requires `DATABASE_ENVIRONMENT=test`, the explicit enable flag and the exact `sso_runtime` database role. The Worker owns one independent SSO Pool; it does not use the request consumer identity.
- Worker isolated PostgreSQL integration, including retention, audit lifecycle, advisory-lock overlap, timeout/cancellation rollback and terminal Pool-close behavior, is CI_VERIFIED. The OIDC test uses a fixture-backed verifier path and is not live external provider/JWKS acceptance.
- The central request consumer separately uses `sso_request_runtime`. Calendar's transitional cleanup callback remains bound to Calendar `applicationDb`; `cleanupCounter`, every-100-consumption cadence, detached best-effort semantics and the 48-hour predicate remain unchanged. No Calendar AuthRateLimit ACL has been revoked.
- The source-only static contract checker and pure policy module are read-only governance tooling. They do not invoke the Worker, contact an identity provider or open a database connection.

## Worker / Scheduler activation-readiness checklist (provider-neutral; not activated)

This checklist is preparation evidence only. It does not select a vendor, provision resources, create credentials, relax the Worker test-only guard, or authorize a runtime ownership transition. Detailed acceptance requirements are maintained in `docs/security/sso-rate-limit-worker-scheduler-readiness.md`.

- [ ] Provider and adapter design reviewed in a separate decision; no provider is currently selected.
- [ ] Exact OIDC issuer, single exact audience, exact subject and trusted HTTPS JWKS URI documented and independently verified.
- [ ] Secretless workload-token acquisition, token lifetime/rotation, outbound network allowlist and JWKS failure behavior reviewed.
- [ ] Production SSO database endpoint and dedicated `sso_runtime` role reviewed; request role `sso_request_runtime` must never be reused.
- [ ] Pool/connection budget and database, Worker, Scheduler-attempt and overall deadline inequalities demonstrated with measured bounds.
- [ ] Concurrency is one with no queued overlap; overlap is skipped safely. At most three total attempts use bounded exponential backoff with jitter.
- [ ] Alert routing, actionable failure signals, named operational ownership and recovery/runbook responsibility established.
- [ ] Atomic cleanup ownership transition and rollback reviewed: retire Calendar request-path cleanup and activate the SSO Worker/Scheduler as one coordinated change; revoke Calendar AuthRateLimit ACL only after proving no Calendar cleanup consumer remains.
- [ ] Stage 10 live OIDC/JWKS, provider token exchange, production-equivalent PgBouncer/database, deployed Scheduler invocation/retry, alerts/recovery, scale/timeout, process lifecycle and end-to-end ownership evidence accepted.

All unchecked items remain blockers. The canonical catalog must remain `planned` until final real-runtime acceptance and separate activation authorization. The Worker remains test-only and Calendar cleanup/ACL behavior remains unchanged during readiness preparation.

## GOV-ARCH-010 G4 Worker/OIDC source/static contract CI evidence (2027-01-01)

PR #74 HEAD `1b50baefa3205bcb0392f1dcf89d6d60846de7c3` passed Shared CI Run `53135167200` / Job `164540293046` (61/61 steps). This verifies source/static contracts, type safety, audit metadata/catalog, migration and ACL assertions, unit and existing PostgreSQL integration suites, and Next.js production build. It does not verify live OIDC/JWKS, Worker invocation, scheduler behavior, PostgreSQL cleanup concurrency, rollback/audit atomicity under Worker failures, shutdown failure injection, scale/timeout, or deployment. These remain DEFERRED_TO_STAGE_10; operation status remains planned.
