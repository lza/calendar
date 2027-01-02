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


### 5.1 Candidate single-owner cutover protocol (design proposal; not approved for execution)

The following sequence is a review artifact only. It does not authorize a production deployment, code change, Scheduler invocation, ACL mutation or ownership transition. The intended invariant is **at most one active cleanup owner**. A bounded interval with no cleanup owner is safer than overlapping Calendar and SSO cleanup, but whether and how that interval is acceptable must be decided in the separate cutover approval.

1. **Preflight:** approve the provider-specific deployment and workload identity separately; prepare independently controllable Calendar-cleanup and SSO-Worker gates; confirm the exact database roles, rollback operator and observability. Keep the Worker production-deny guard closed until the separate activation decision.
2. **Quiesce Calendar:** stop scheduling new Calendar cleanup executions without disabling ordinary request-path rate-limit consumption. The current callback is detached/best-effort, so a code-level drain mechanism or equivalent verifiable proof of completion is a prerequisite; merely disabling future callbacks does not prove already-started cleanup has finished.
3. **Drain and prove absence:** wait for every in-flight Calendar cleanup to finish; verify no Calendar cleanup transaction or DELETE consumer remains, and record the evidence. If absence cannot be proved, stop here and leave the Worker disabled.
4. **Transfer ownership:** only under the separately approved change window, enable the SSO Worker/Scheduler after the Calendar cleanup path is demonstrably quiescent. Do not run both owners concurrently. If a no-owner interval is not accepted, the cutover design must be revised and re-reviewed rather than improvising overlap.
5. **Verify:** confirm the expected Worker invocation, OIDC verification, lock behavior, outcome telemetry and successful cleanup against the approved production-equivalent environment. These are Stage 10 runtime acceptance items; source/CI evidence is insufficient.
6. **Revoke legacy privilege:** only after post-cutover evidence proves the Calendar cleanup consumer is absent, separately revoke Calendar's AuthRateLimit DELETE privilege and verify the resulting ACL. sso_request_runtime must remain without DELETE; sso_runtime remains the dedicated maintenance identity.

**Rollback proposal:** disable further Scheduler invocations first, then prove no Worker invocation or cleanup transaction remains in flight. Only after that proof may the Calendar cleanup path be re-enabled. If Worker quiescence cannot be established, keep Calendar cleanup disabled and escalate to the named operator; never restore Calendar cleanup while SSO cleanup may still be active. If the Calendar ACL has already been revoked, its restoration is a separate privileged rollback step requiring explicit authorization and post-change ACL verification. The rollback must not broaden either SSO role's privileges.

**Unresolved prerequisites:** the current detached Calendar cleanup has no established drain proof in this document; implementation and evidence for quiescence, the exact no-owner window, operator controls and rollback timing must be reviewed before the separate atomic ownership-transition approval. This proposal does not claim those mechanisms already exist.


### 5.2 Drain-proof design constraints (proposal; implementation not approved)

The drain proof must cover every Calendar application process capable of running the cleanup callback, not just the process receiving a shutdown signal.

- A process-local in-flight Promise registry plus a stop-new-work gate can drain one process, but is not sufficient by itself when more than one Next.js/server process or replica may serve requests. Any such design must establish complete instance membership and obtain a quiescence acknowledgement from every live instance, including a defined treatment for instances that disappear or fail to acknowledge.
- A database-coordinated fence is a candidate stronger mechanism: make the Calendar cleanup transaction and SSO Worker transaction acquire the same transaction-scoped advisory lock before issuing DELETE. The Worker already has an advisory-lock fence; adapting Calendar to the same lock would require a separately reviewed runtime change and matching integration tests. This prevents concurrent cleanup transactions but does not, by itself, stop Calendar from winning the lock after the Worker starts.
- Therefore combine a distributed stop-new-Calendar-cleanup control with a verifiable drain/fence: after disabling new Calendar cleanup, prove that all pre-existing Calendar transactions have completed and that no Calendar consumer can start another DELETE. Only then enable the Worker. A shared lock is a mutual-exclusion safety net, not a substitute for quiescing the old owner.
- Revoking Calendar's DELETE privilege is a final least-privilege step, not the drain mechanism: it can reject future statements but does not establish that a statement already executing has completed. Verify in-flight transaction/session absence separately before and after the ACL change.
- Define behavior for rolling deploys, autoscaling, crashed instances, stale replicas and control-plane partitions. If complete quiescence cannot be proved, do not enable the Worker or revoke ACLs; retain the existing approved ownership state and escalate.

No process-local registry, distributed gate, advisory-lock change, ACL action or runtime modification is implemented or authorized by this design note. The exact mechanism and evidence format require a separate architecture review before the atomic ownership-transition approval.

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
