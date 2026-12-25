# Drizzle Migration Authority Transition

> Status: design and validation plan; no migration authority switch or database write has been approved.
> Applies to the current root application while Prisma remains the runtime ORM and historical migration authority.

## 1. Current baseline

- Drizzle ORM `0.45.4`, Drizzle Kit `0.31.11`, and drizzle-zod `0.8.3` are pinned in the current branch.
- D1.10 has established exact PostgreSQL 16 catalog parity for all 24 application tables, 225 columns, 41 enum labels, 88 indexes, and 47 constraints; the strict comparator reports zero differences.
- The historical Prisma SQL migrations remain immutable and continue to describe how existing databases reached the current schema.
- Drizzle schema declarations are currently a parallel, read-only representation. No Drizzle migration has been generated for application use, applied to an application database, or made authoritative.
- The Prisma migration metadata table `_prisma_migrations` is intentionally not part of the Drizzle application schema.

## 2. Non-negotiable migration safety rules

1. Never edit, delete, rename, reorder, or regenerate an already committed Prisma migration. Preserve the historical SHA-256 manifest and continue checking it in CI.
2. Do not run `drizzle-kit push` against a development, test, staging, or production application database. Direct schema push has no committed migration artifact and is not the chosen release path.
3. The target workflow is reviewed SQL files generated from the Drizzle schema, followed by a controlled migration runner. Generation and application are separate operations.
4. Do not run a generated initial `CREATE TABLE` baseline against a database whose 24 application tables already exist.
5. Do not create or manually seed Drizzle's migration ledger in any persistent application database until the exact pinned-version behavior has been demonstrated against disposable PostgreSQL 16 databases.
6. Preserve the existing zero-physical-FK / zero-user-trigger policy, all named constraints, and the exact catalog comparator. Do not weaken catalog assertions to accommodate migration tooling.
7. Keep database credentials out of committed config. Any future migration command must use the existing explicit test/development/deploy target guard and must reject a production target unless a separately approved release procedure invokes it.
8. No application migration, production migration, ORM runtime cutover, or Prisma removal is authorized by this document.

## 3. Migration adoption problem

The project is not starting from an empty database. Existing databases already contain the application schema and the complete Prisma migration history. A naive first Drizzle migration generated from the complete 24-table schema would describe object creation; applying it to an already initialized database would attempt to create objects that already exist.

Drizzle's documented code-first flow uses `generate` to compare the current schema against prior migration snapshots and write SQL migration artifacts. Its migrator reads those SQL artifacts, consults a migration log table, applies pending migrations, and records successful applications. The default PostgreSQL log table is `drizzle.__drizzle_migrations`; its schema/table can be configured. See the official [generate](https://orm.drizzle.team/docs/drizzle-kit-generate), [migrate](https://orm.drizzle.team/docs/drizzle-kit-migrate), and [configuration](https://orm.drizzle.team/docs/drizzle-config-file) documentation.

The official documentation currently describes a `pull --init` path for adopting an existing database. However, the project pins Drizzle Kit `0.31.11`, and current online documentation may describe behavior from a different release line. Do not assume that a flag or migration-ledger behavior documented for a newer release exists or is safe in 0.31.11. The exact installed CLI help, package source, and disposable-database behavior must be verified before selecting a baseline strategy.

## 4. Required version-specific proof (D1.11)

Run only in CI-created disposable PostgreSQL 16 databases. The source database must remain untouched.

### 4.1 Capability and contract discovery

- [ ] Record exact `drizzle-kit --version`, `drizzle-orm` version, and `drizzle-kit pull --help` output for the frozen lockfile.
- [ ] Determine whether the pinned CLI supports an official existing-database baseline operation. Do not infer support from unversioned/latest docs.
- [ ] Inspect the exact pinned migrator implementation and document the migration-ledger schema, hash calculation, ordering/timestamp semantics, and repeat-run behavior.
- [ ] Confirm how the configured migration schema/table are created and whether the migration runner requires privileges beyond the application role.

### 4.2 Disposable adoption experiment

- [ ] Create a fresh PostgreSQL 16 database and apply the already-reviewed full Drizzle candidate DDL only to this disposable database.
- [ ] Clone that schema into a second disposable database representing an existing Prisma-managed database. Keep the original catalog source read-only.
- [ ] Establish a baseline using only a version-supported and source-verified mechanism. Do not handcraft ledger rows unless the exact pinned migrator contract has been independently proven and the custom operation has its own tests.
- [ ] Generate one isolated additive sentinel migration in a temporary fixture schema/table, apply it through the pinned Drizzle migrator, and verify the expected object appears exactly once.
- [ ] Run the migrator a second time and verify it is a no-op; verify no historical Prisma migration SQL was replayed and no existing application object changed.
- [ ] Verify the Drizzle migration ledger contents and ensure the ledger is isolated from the 24 application tables.
- [ ] Export the post-migration PostgreSQL catalog and prove that only the intended sentinel change occurred; retain logs and artifact evidence.
- [ ] Test failure before ledger recording and retry semantics on disposable databases. Never infer transactional behavior from documentation alone.
- [ ] Remove the temporary fixture database and ensure no persistent development/test database was altered.

### 4.3 Acceptance gate

D1.11 is complete only when all of the following are recorded in Git:

- exact pinned-version capability report;
- source-backed explanation of the migration ledger contract;
- repeatable disposable PostgreSQL 16 adoption test;
- successful additive migration and repeat-run/no-op test;
- proof that no legacy Prisma SQL is replayed;
- before/after catalog diff containing only the intended fixture change;
- CI Push and PR checks on the exact acceptance HEAD.

If the pinned version has no safe supported baseline path, stop and evaluate a controlled alternative (including a deliberate Drizzle Kit upgrade) as a separate dependency/security decision. Do not invent or silently patch migration-ledger state.

## 5. Work sequence after D1.11

1. Accept the migration baseline/adoption proof.
2. Design the runtime Drizzle client and transaction wrapper while preserving current pool limits, test database guards, transaction boundaries, and security-sensitive locking semantics.
3. Build a compatibility layer so repositories can migrate in bounded domains without changing business behavior.
4. Migrate read/write repositories and drizzle-zod validators with regression tests.
5. Implement the per-test rollback harness for ordinary PostgreSQL integration tests; retain real independent transactions for concurrency, commit-visibility, and lock-contention tests.
6. Only after all repositories, scripts, seeds, routes, and tests have moved, plan Prisma removal and the final migration authority transition.
7. Keep production deployment, production database migration, and any production-data operation in the later Stage 10 acceptance scope.

## 6. Current decision

**D1.11 is a validation task, not an implementation shortcut.** The next code change should add a dedicated CI-only migration-adoption proof using the exact lockfile versions. It must never add automatic commits, automatic pushes, or persistent-database migration behavior.
