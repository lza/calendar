## Requirement intake & documentation-first governance

New user requirement: YES/NO

Global scope approved by user: YES/NO/N/A

GOV ID: GOV-XXX-001 / N/A

ADR: ADR-000 / N/A

Authority document: docs/architecture/example-standard.md / N/A

Documentation baseline commit: [full SHA] / N/A

Implementation commit(s): [full SHA(s)] / N/A

Scope/reason: [Explain local scope or why no new requirement applies.]

## Summary

<!-- Describe the user-visible or platform-level change. -->

## Governance requirements (GOV IDs)

<!-- List affected GOV-xxx-yyy IDs. If none, explain why this change has no governance impact. -->

## Unit tests

<!-- List exact test files and business-result assertions, or state N/A with a reason. -->

## PostgreSQL integration tests

<!-- List exact test files, database outcome assertions, and rollback behavior. If a real COMMIT/concurrency test is required, cite its registered exception. -->

## Contract tests

<!-- List API/schema/SDK contract tests, or state N/A with a reason. -->

## E2E tests

<!-- List user/business flows and success/denial/failure/recovery assertions, or state N/A with a reason. -->

## Authorization & audit

<!-- List operationKey values, PEP stages, success/denial/failure/rollback/retry coverage, and Outbox/Receipt behavior. For every changed API route, add config/audit-operation-catalog.json changeReviews with disposition, reason, reviewedOperationKeys, and tests/ evidence. If not applicable, explain why. -->

## Migration & data retrieval

<!-- Describe Drizzle migration/baseline impact, logical-reference integrity, query/index/pagination/retention impact, or state N/A with a reason. -->

## CI evidence

<!-- List required workflow run, jobs, conclusions, and any skipped jobs with justification. -->
