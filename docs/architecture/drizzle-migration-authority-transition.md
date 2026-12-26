# Drizzle-Only Database Lifecycle and Prisma Retirement

> **HISTORICAL / SUPERSEDED — Drizzle migration authority transition record (2026-12-27).** Earlier D1.x sections are chronological implementation history; the final cutover evidence is retained below. Active rules are in [database-and-api-contract-standard.md](./database-and-api-contract-standard.md).\n>\n> **Current authority notice (2026-12-27):** This document's earlier D1.x sections are chronological implementation history. The final cutover state is recorded in the last section; current active rules are in [database-and-api-contract-standard.md](./database-and-api-contract-standard.md). No live Prisma runtime, schema, migration, package, or initialization path is permitted. Historical Prisma SQL remains read-only archive material.


> Status: user-approved target architecture; implementation is not yet authorized by this design note alone.
> Drizzle becomes the sole schema, migration, runtime ORM, and validation authority. Prisma migration SQL is retained only as immutable historical archive material.

## 1. User-approved architecture

The project is still pre-production and its database contents are test data. The migration strategy therefore does **not** preserve Prisma as an initialization or migration mechanism and does not need to adopt an existing Prisma migration ledger.

The target is a clean, Drizzle-owned database lifecycle:

1. The verified Drizzle schema is the source of truth for all 24 application tables, enums, indexes, primary keys, unique constraints, CHECK constraints, defaults, and PostgreSQL types.
2. Generate and review a complete first Drizzle baseline migration from that schema. This baseline creates the entire application schema from an empty PostgreSQL database.
3. Apply the baseline with the Drizzle migration runner to a fresh, empty PostgreSQL 16 database. The baseline must be deterministic, complete, and repeatable as part of the normal initialization path.
4. Every later schema change is a forward-only Drizzle migration generated from the current Drizzle schema and prior Drizzle snapshots, reviewed, committed, and applied in order.
5. Fresh environments initialize exclusively through the Drizzle baseline and subsequent Drizzle migrations. No Prisma command, schema, migration history, or migration ledger participates.
6. Because all current databases contain disposable test data, existing development/test databases will be reset/recreated from empty and initialized through Drizzle. No Prisma-to-Drizzle adoption or baseline-stamping operation is required.
7. Once all runtime repositories, scripts, seeds, routes, tests, and CI have moved to Drizzle, remove Prisma runtime code and dependencies completely.
8. Retain the historical Prisma migration SQL, migration lock metadata, and integrity manifest in a clearly named archive location. The archive is read-only evidence only: it must never be executed by application initialization, CI migration tests, deployment scripts, or runtime code.

## 2. Accepted schema baseline

D1.10 schema parity is accepted. The complete Drizzle schema currently represents:

- 24 application tables;
- 225 columns;
- 41 PostgreSQL enum labels;
- 88 indexes;
- 47 constraints;
- zero physical foreign keys;
- zero user-defined triggers.

The strict PostgreSQL 16 catalog comparator reported zero differences against the accepted application catalog. The Prisma metadata table `_prisma_migrations` is not an application table and will not appear in the new Drizzle baseline.

Schema parity is necessary but not sufficient for baseline acceptance. The generated initial migration must independently recreate the accepted catalog from an empty database, including exact column order, types, nullability, defaults, enum order, index definitions, named constraints, partial indexes, and all CHECK expressions. The zero-FK/zero-trigger policy remains mandatory.

## 3. Historical Prisma archive policy

- Never execute, regenerate, edit, reorder, or delete historical Prisma migration SQL.
- [x] Historical migration SQL, migration lock metadata, and the SHA-256 manifest are stored in `archive/prisma-migrations/`; the integrity checker verifies the unchanged SQL bytes.
- Update the historical integrity audit so it reads the archive path and remains a read-only integrity check; it must not require Prisma CLI, Prisma Client, a Prisma schema, or a Prisma migration table.
- [x] The live `prisma/schema.prisma` was deleted; only immutable SQL migration evidence, lock metadata, and the integrity manifest are retained.
- [x] Prisma packages, generated client imports, adapter usage, live config, runtime scripts, environment assumptions, and workflow steps have been removed.
- Do not create compatibility shims that continue to import or invoke Prisma.

## 4. Drizzle baseline construction and acceptance

### 4.1 Generate the initial baseline

- [ ] Freeze the accepted Drizzle schema and exact Drizzle ORM / Drizzle Kit / drizzle-zod versions for the baseline batch.
- [ ] Generate the first migration into the committed Drizzle migrations directory from an empty migration history. It must contain the full schema, not a delta against Prisma.
- [ ] Review generated SQL for all 24 tables, 10 enum types, columns, defaults, indexes, partial indexes, unique constraints, CHECK constraints, and absence of physical foreign keys and user triggers.
- [ ] Commit the Drizzle snapshot metadata alongside SQL so future `drizzle-kit generate` calls produce forward-only deltas.
- [ ] Keep generation and application separate. Do not use `drizzle-kit push` as the initialization or upgrade mechanism.

### 4.2 Fresh-database initialization proof

Use only CI-created disposable PostgreSQL 16 databases:

- [ ] Start from a genuinely empty database with no application tables and no Prisma metadata.
- [ ] Apply the complete Drizzle baseline through the selected Drizzle migration runner.
- [ ] Compare the resulting PostgreSQL catalog to the accepted D1.10 catalog; require exact equality for all application objects and zero differences.
- [ ] Verify the migration ledger is created and records the baseline exactly once.
- [ ] Run the migration command again; it must be a no-op and must not modify application objects or ledger history.
- [ ] Verify the initializer does not invoke Prisma, read archived SQL, or require `_prisma_migrations`.
- [ ] Retain the baseline SQL, snapshot, logs, catalog export, comparator report, and dependency/version evidence as CI artifacts.

### 4.3 Forward-migration proof

- [ ] Add an isolated additive fixture change to a temporary schema/table through the normal Drizzle schema + generate workflow.
- [ ] Apply the generated migration through the same runner used by application initialization.
- [ ] Verify the expected object/change appears once, and a second migration run is a no-op.
- [ ] Verify a deliberately failing disposable migration does not create a false successful ledger record; verify the documented recovery/retry behavior against the exact pinned versions.
- [ ] Remove the fixture and prove cleanup leaves no unrelated catalog changes.
- [ ] Confirm the migration sequence works from a blank database using baseline + all committed forward migrations.

### 4.4 Acceptance gate

The baseline toolchain is accepted only after Git records:

- the complete reviewed initial baseline and Drizzle snapshot;
- a fresh PostgreSQL 16 initialization from empty;
- exact catalog parity with the accepted schema;
- repeat-run/no-op proof;
- at least one additive forward migration and repeat-run proof;
- failure/retry semantics;
- proof that Prisma CLI, Prisma Client, Prisma migration SQL, and `_prisma_migrations` are not used;
- exact-HEAD Push CI and PR CI success, plus PostgreSQL 16 migration/catalog gates.

If Drizzle Kit 0.31.11 cannot produce a correct baseline or snapshot workflow, evaluate a deliberate pinned-version upgrade as a separate dependency change. Do not patch or seed Drizzle's migration ledger by hand to simulate success.

## 5. Runtime migration and full Prisma removal

After the baseline acceptance gate:

1. Implement a single Drizzle PostgreSQL client/pool lifecycle and typed transaction wrapper. Preserve pool sizing, connection lifecycle, database-target guards, transaction isolation, lock order, advisory locks, and transaction boundaries.
2. Migrate repository/service modules in bounded domains. Preserve all security-sensitive semantics, including row locks, conditional updates, single-use consumption, credentialVersion checks, and SSO authorization linearization.
3. Replace Prisma query helpers, raw SQL wrappers, nested writes, generated types, and all application imports. No dual-write or permanent Prisma compatibility layer.
4. Use drizzle-zod for insert/update/input schemas where it is the authoritative DB-derived validation layer; keep domain-specific refinements and API boundary rules explicit.
5. Migrate seed scripts, administrative scripts, auth/key registry scripts, test fixtures, and all integration tests.
6. Implement per-test transaction rollback for ordinary PostgreSQL integration tests. Concurrency, commit-visibility, advisory-lock, and independent-session tests must retain real independent transactions/connections.
7. Change `dev`, `build`, `typecheck`, test, database initialization/reset/migrate/deploy, seed, and CI workflows so none invokes Prisma.
8. Search the complete repository for `prisma`, `@prisma`, `PrismaClient`, generated client imports, `prisma generate`, `prisma migrate`, and `_prisma_migrations`. Every remaining occurrence must be either the explicit historical archive/integrity check or explanatory documentation; executable application/build/test/CI paths must contain none.
9. Only after all above gates pass, remove Prisma packages and live configuration, archive historical migration material, and run the complete blank-database initialization + integration + build suite.

## 6. Database initialization contract after cutover

The eventual command contract should be simple and Drizzle-only:

- `db:init`: assert a permitted empty development/test database target, run committed Drizzle migrations from baseline to HEAD, then run reference-data seeds.
- `db:reset`: assert an explicitly permitted reset target, drop/recreate the disposable development/test database according to the established guard, then invoke the same Drizzle-only initialization path and seeds.
- `db:migrate`: generate a migration locally from the current Drizzle schema; it must not apply to a database implicitly.
- `db:deploy`: apply committed Drizzle migrations only to an explicitly permitted non-production target during this development phase. Production remains a later Stage 10 decision.
- CI migration validation: start from empty PostgreSQL 16, apply the full committed Drizzle migration chain, run strict catalog audit, tests, and build. No Prisma baseline database or historical Prisma replay.

Exact script names and reset mechanics will be finalized when implementing the migration runner; this contract does not authorize destructive commands before target guards and disposable database checks exist.

## 7. Explicitly prohibited approaches

- Prisma migrations as the source of database initialization.
- Running Prisma migrations to create a database before switching to Drizzle.
- Adopting or stamping an existing Prisma migration history into Drizzle's ledger.
- Running a full Drizzle baseline against a non-empty Prisma-initialized database.
- `drizzle-kit push` as a substitute for committed migration history.
- Handwritten ledger rows or undocumented baseline shortcuts.
- Dual migration authority after the Drizzle cutover.
- Removing historical Prisma SQL from the repository without preserving the archive and integrity evidence.
- Any Actions workflow that commits or pushes code, dependency changes, lockfiles, or status documentation automatically.

## 8. Current execution state

- D1.10 complete: exact Drizzle schema parity for all 24 application tables.
- D1.11 previous existing-database adoption experiment is superseded and cancelled by the user's decision. No Prisma database adoption is required.
- D1.12a implementation is present: a CI-only probe generates the pinned-version full baseline, applies it to an actually empty PostgreSQL 16 database through Drizzle's Node PostgreSQL migrator, checks exact D1.10 catalog fingerprint parity, and proves the second migrate invocation is a no-op. The shared CI workflow now initializes its single PostgreSQL 16 service through the same Drizzle-only baseline path; it no longer invokes Prisma migration commands.
- The baseline probe generated an ephemeral CI candidate `0000_long_lady_vermin.sql` and one Drizzle snapshot; it applied successfully twice to disposable PostgreSQL 16.16, recorded exactly one Drizzle ledger row, matched the accepted catalog fingerprint `57a4fb31d0e73d71e13f5feee245d652f7e800d3e0a2555aec4f164f5530206b`, and confirmed no `_prisma_migrations` table. The baseline is not yet committed to `drizzle/migrations`; no persistent application database was modified. Prisma remains temporarily required by runtime consumers until the repository-wide cutover is complete.
- The Catalog Audit workflow no longer replays Prisma migrations. The shared CI workflow no longer invokes `pnpm db:deploy`; it creates the empty test schema through the Drizzle baseline and runs the system seed twice. GitHub Actions remain read-only; all source edits, commits, pushes, and PR updates remain manually controlled.
- PR #73 and PR #72 remain Open / Draft / Unmerged.


### D1.12b forward-migration proof

- The disposable CI schema starts from the generated Drizzle baseline and adds one temporary fixture table through a second `drizzle-kit generate` pass.
- The probe deliberately appends a failing statement to the second migration, expects the migrator to fail, and verifies PostgreSQL rolled back the preceding CREATE TABLE and did not advance the Drizzle ledger.
- It restores the generated migration, retries, verifies the additive table is created and ledger advances once, then invokes migrate again and verifies no-op behavior.
- The fixture is ephemeral and is never committed to the application schema. This proof passed on the accepted D1.12b HEAD and is a gate before committing the baseline and adopting the migration chain in local db scripts.


### D1.12b acceptance

- Exact HEAD `84fbc95ffcc7f3782d3f5c5f1bd35845da48f093` passed Push CI, PR CI, Dependency Probe, and PostgreSQL 16 Catalog Audit.
- The failure injection rolled back the created table and left the Drizzle ledger at one row; the corrected retry applied exactly once and the next migrate call was a no-op. All 24 application tables remained present.
- The shared CI completed 92 unit tests (92 passed) and 121 PostgreSQL integration tests (120 passed, 0 failed, 1 skipped), followed by a successful Next.js production build.
- The full baseline + additive fixture chain is available as CI artifact `17834485792`; the baseline SQL and snapshot are still to be committed under `drizzle/migrations`.


## 9. D1.13 implementation update

D1.13 is accepted on exact HEAD `46674d1bc69b76d0c3e810f54e4d0ac48f681848`: shared CI and the PostgreSQL 16 Catalog Audit now stage the committed `drizzle/migrations` chain in an isolated workspace and apply that exact baseline from an empty database. The additive failure/retry fixture is generated only in that workspace.

A partial local lifecycle cutover follows:
- `db:migrate` generates a forward migration with `drizzle-kit generate`; generation does not apply it.
- `db:deploy` uses the explicit deploy target guard and applies committed migrations with `drizzle-kit migrate`.
- `db:init`, `db:reset`, `db:studio`, application runtime, seeds, tests, and Prisma package removal remain pending. Prisma is intentionally retained for those consumers; there is not yet a Prisma-free application.


### D1.14 shared runtime implementation

The initial shared runtime now lives in `lib/db/client.ts`. It owns the only application `pg.Pool`, validates the same immutable DATABASE_URL / DATABASE_POOL_MAX process configuration, and exports the schema-aware Drizzle database and typed transaction boundary. The transitional Prisma adapter imports that pool rather than creating its own. This prevents the migration period from doubling pool capacity while both clients coexist.

The runtime foundation is not yet a repository migration. Existing Prisma query consumers remain on the compatibility client until each bounded domain is converted and verified. No Prisma migration or database initialization is part of this runtime setup.


### D1.14 build and transaction acceptance refinement

The first shared-runtime CI exposed a Next.js/Turbopack resolution issue in the schema barrel: explicit `.js` specifiers pointed at TypeScript-only source files. Schema-local imports and exports now use extensionless relative specifiers. A new disposable-PostgreSQL integration test checks that the Drizzle client exposes the exact shared `pg.Pool` and verifies rollback after a transaction callback throws. This test requires an exact match between `DATABASE_URL` and `AUTH_PERSISTENCE_TEST_DATABASE_URL` plus a `_test` database name.

D1.14 remains pending until the corrected exact HEAD passes all four workflow gates, including the production build.


### D1.15 authentication rate-limit migration

The authentication rate-limit service now uses the schema-typed Drizzle runtime. It retains a single PostgreSQL `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` statement for each bucket, so concurrent increments and window resets remain database-atomic. Cleanup is expressed through the Drizzle table declaration. Public routes keep their existing service API and use the shared Drizzle database by default; integration tests explicitly exercise the Drizzle path under the isolated PostgreSQL test database.

The runtime acceptance checks are split appropriately: CI statically verifies that Drizzle and the transitional Prisma adapter receive the same pool instance and that Prisma creates no second pool; PostgreSQL integration tests verify the Drizzle connection target and transaction rollback behavior.


### D1.16 session lifecycle migration

Session reads and writes now use the shared schema-typed Drizzle runtime. Legacy and OPAQUE issuance lock the User row before reading credential state, validate the supplied expected credentialVersion, validate expiry using PostgreSQL's clock, and insert the session plus LOGIN_SUCCESS audit record in one transaction. OPAQUE issuance also requires the exact OPAQUE scheme, pinned key identifier, current version and non-empty record.

Single-session revocation now uses Drizzle while retaining the session-row lock, a single PostgreSQL timestamp, ordered locks for enrollment challenges, secure channels and recovery challenges, conditional dependent-state updates, and optional atomic LOGOUT audit insertion. Tests for credential-version races, OPAQUE issuance, audit rollback and session revocation now exercise the Drizzle services. Device-wide and user-wide revocation and recovery completion remain Prisma consumers until their separate migration batch.


### D1.17 password-reset and user-wide revocation migration

Password-reset reservation, discard and consumption now run on Drizzle. Cooldown arbitration remains a conditional update on the User row using PostgreSQL's clock; token replacement and reservation remain atomic. Consumption locks User and UserCredential, conditionally consumes one unexpired digest, updates the password, increments credentialVersion, revokes all sessions and their dependent authorization artifacts, deletes sibling tokens, and writes the success audit event in one transaction. OPAQUE accounts consume stale legacy reset tokens without mutating their retained password hash.

User-wide revocation now uses a typed Drizzle transaction and preserves User -> ordered AuthSession -> DeviceEnrollmentChallenge -> SecureChannel -> RecoveryChallenge lock order. Existing concurrency, rollback, one-time token, cooldown and dependent-state tests are moved to the Drizzle services. Route handlers use Drizzle for token lifecycle operations; remaining Prisma use in those routes is limited to the still-unmigrated user lookup and email-control services.


### D1.18 device revocation migration

Device revocation now runs through Drizzle. It locks the AuthDevice row first, takes one PostgreSQL timestamp, conditionally revokes the device, then locks dependent sessions and authorization artifacts in deterministic primary-key order before updating them. The DEVICE_REVOKED audit event is part of the same transaction. The route and integration tests use the Drizzle service; fixture setup/cleanup remains temporarily Prisma-backed.


## 2026-12-26 Final cutover state

The following supersedes the earlier interim progress notes in this document:

- The application, scripts, seeds, tests, Dockerfile, deployment entry point, and CI use Drizzle only. No Prisma Client, adapter, CLI, live schema, config, or generated client remains.
- The 28 original SQL migration files and their migration lock metadata are preserved under `archive/prisma-migrations/`. The SHA-256 manifest preserves every original digest; only its path keys point to the new archive directory.
- The archive is not a migration source. Fresh databases initialize only from `drizzle/migrations/`; the historical checker reads archived SQL bytes without invoking Prisma.
- The active static database policy audit inspects Drizzle TypeScript schema files and both the immutable archive and active Drizzle migration chain.
- D4 per-test automatic rollback is still a separate follow-up: ordinary PostgreSQL integration tests have not all been converted to the rollback wrapper; real concurrency/commit-visibility tests must remain independent-transaction tests.
