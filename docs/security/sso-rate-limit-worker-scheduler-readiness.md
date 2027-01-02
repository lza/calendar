# SSO AuthRateLimit Worker / Scheduler Readiness Contract

**Status: READINESS PREPARATION IN PROGRESS / NOT ACTIVATED.**  
**Scope: provider-neutral design and non-production evidence only.**

This document is not a deployment instruction or activation approval. The Worker remains restricted to `DATABASE_ENVIRONMENT=test`; no production Scheduler/provider, workload credential, production endpoint or resource may be created under the current approval.

## 1. Identity and trust

- [ ] Select a provider only through a separate decision and review its native workload-identity integration.
- [ ] Pin the exact OIDC issuer, one exact audience and exact subject. Reject wildcard or caller-controlled identity claims.
- [ ] Pin a trusted HTTPS JWKS URI and document key rotation, cache/freshness, timeout and unavailable-provider behavior.
- [ ] Obtain workload tokens without static client secrets. Define token lifetime, renewal and clock-skew handling.
- [ ] Restrict outbound network access to the required identity/JWKS endpoints and the approved SSO database endpoint.
- [ ] Never pass the request-path `sso_request_runtime` credentials to the Worker. The Worker uses only its dedicated `sso_runtime` identity.

## 2. Database and process budget

- [ ] Confirm the production endpoint, TLS/PgBouncer mode, database name and exact `sso_runtime` role before activation.
- [ ] Bound Pool size and connection count against the database role's total connection budget and all concurrent application workloads.
- [ ] Set explicit connect, statement, transaction, Worker hard, Scheduler attempt and process-shutdown deadlines.
- [ ] Demonstrate the strict timeout ordering with measured safety margins: database statement/lock timeout < transaction deadline < Worker hard timeout < Scheduler attempt timeout < overall invocation deadline.
- [ ] Ensure the process shutdown budget exceeds the maximum permitted in-flight transaction cleanup and awaited Pool close, while remaining below the Scheduler's hard deadline.
- [ ] Ensure token acquisition and JWKS verification finish before constructing the database Pool; no external HTTP call may occur inside a database transaction.

## 3. Scheduling, overlap and retry

- [ ] Configure concurrency to exactly one and disable queued overlap. A concurrent invocation must be skipped, not queued for later execution.
- [ ] Preserve the Worker advisory transaction lock as a database-level overlap fence; Scheduler concurrency settings are not a substitute.
- [ ] Limit the complete invocation to at most three total attempts, not three attempts per nested retry layer.
- [ ] Use bounded exponential backoff with jitter; define a maximum delay and ensure the total retry window fits inside the overall invocation deadline.
- [ ] Define cancellation and hard-timeout behavior so an interrupted transaction rolls back and the Worker awaits Pool close.
- [ ] Do not add an independent Scheduler retry loop that can multiply the Worker's attempt count.

## 4. Observability and operations

- [ ] Route STARTED, SKIPPED_OVERLAP, SUCCEEDED and FAILED outcomes to approved operational telemetry without logging tokens, secrets, connection strings or raw exceptions.
- [ ] Alert on repeated FAILED outcomes, missing expected successful runs, authentication/JWKS failures, database connectivity failures, lock contention and Pool-close failures.
- [ ] Name the service owner, on-call escalation path, alert receiver, incident commander and recovery authority.
- [ ] Document safe pause/resume, stuck invocation investigation, duplicate invocation handling and recovery after terminal Pool-close failure.
- [ ] Keep durable audit records and operational logs distinct; operational telemetry does not replace the AuthAuditEvent contract.

## 5. Atomic ownership transition and rollback

- [ ] Review one coordinated cutover that retires the Calendar request-path `cleanupCounter` cleanup and enables the SSO Worker/Scheduler as the sole cleanup owner.
- [ ] Prove the Calendar cleanup consumer is absent before revoking its transitional AuthRateLimit ACL. The request identity `sso_request_runtime` must never receive DELETE.
- [ ] Define the exact ordering, consistency window, rollback trigger and rollback procedure before seeking separate approval.
- [ ] Do not claim sole SSO cleanup ownership until the cutover and post-cutover database/consumer evidence are accepted.

## 6. Stage 10 acceptance register

The following are not established by source inspection or isolated CI and remain `DEFERRED_TO_STAGE_10`:

- [ ] Live external OIDC issuer/JWKS trust and provider token exchange.
- [ ] Production-equivalent PgBouncer/database identity, privileges, TLS and connection budget.
- [ ] Deployed Scheduler invocation, concurrency/no-queue behavior, retries, cancellation and hard timeout.
- [ ] Production alert delivery, operator response and recovery exercise.
- [ ] Representative production-scale duration, lock impact and capacity/timeout evidence.
- [ ] Real process/container shutdown, awaited Pool close and failure handling.
- [ ] End-to-end atomic cleanup ownership transition and proof of no remaining Calendar cleanup consumer.

## 7. Current hard blockers

- No Scheduler provider is selected or approved.
- No production workload identity, issuer/audience/subject/JWKS trust, credentials, database configuration or endpoint is provisioned or accepted.
- The Worker entrypoint remains test-only; do not relax its `DATABASE_ENVIRONMENT=test` guard.
- The canonical operation catalog remains `implementationStatus=planned`.
- Calendar `cleanupCounter`, its current cadence/semantics and transitional ACLs remain unchanged.
- No production Worker/Scheduler is deployed or invoked.

Completion of this checklist's preparation work must be reported as **READINESS PREPARED / NOT ACTIVATED**. It does not complete GOV-ARCH-010 / Stage 1 G4 or satisfy Stage 10 runtime acceptance.
