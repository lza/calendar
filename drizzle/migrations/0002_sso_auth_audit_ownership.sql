DO $$
BEGIN
  IF current_user <> 'calendar_migrator' THEN
    RAISE EXCEPTION 'SSO AuthAuditEvent ownership migration must run as calendar_migrator.';
  END IF;
END;
$$;
--> statement-breakpoint
ALTER TABLE public."AuthAuditEvent"
  ADD COLUMN "actorType" varchar(24),
  ADD COLUMN "actorIssuer" varchar(512),
  ADD COLUMN "actorSubject" varchar(255),
  ADD COLUMN "operationKey" varchar(160),
  ADD COLUMN "runId" varchar(128),
  ADD COLUMN "invocationId" uuid,
  ADD COLUMN "attempt" integer,
  ADD COLUMN "schemaVersion" integer;
--> statement-breakpoint
ALTER TABLE public."AuthAuditEvent"
  ADD CONSTRAINT "AuthAuditEvent_workload_actor_identity_check"
    CHECK ("actorType" IS DISTINCT FROM 'workload' OR ("actorIssuer" IS NOT NULL AND btrim("actorIssuer") <> '' AND "actorSubject" IS NOT NULL AND btrim("actorSubject") <> '' AND "operationKey" IS NOT NULL AND btrim("operationKey") <> '' AND "runId" IS NOT NULL AND btrim("runId") <> '' AND "invocationId" IS NOT NULL AND "attempt" IS NOT NULL AND "attempt" > 0 AND "schemaVersion" IS NOT NULL AND "schemaVersion" > 0)),
  ADD CONSTRAINT "AuthAuditEvent_workload_execution_fields_check"
    CHECK (("operationKey" IS NULL AND "runId" IS NULL AND "invocationId" IS NULL AND "attempt" IS NULL AND "schemaVersion" IS NULL) OR ("operationKey" IS NOT NULL AND btrim("operationKey") <> '' AND "runId" IS NOT NULL AND btrim("runId") <> '' AND "invocationId" IS NOT NULL AND "attempt" IS NOT NULL AND "attempt" > 0 AND "schemaVersion" IS NOT NULL AND "schemaVersion" > 0)),
  ADD CONSTRAINT "AuthAuditEvent_workload_actor_type_check"
    CHECK (("actorIssuer" IS NULL AND "actorSubject" IS NULL) OR ("actorIssuer" IS NOT NULL AND btrim("actorIssuer") <> '' AND "actorSubject" IS NOT NULL AND btrim("actorSubject") <> '' AND "actorType" = 'workload'));
--> statement-breakpoint
CREATE INDEX "AuthAuditEvent_operationKey_runId_idx"
  ON public."AuthAuditEvent" USING btree ("operationKey", "runId");
--> statement-breakpoint
CREATE INDEX "AuthAuditEvent_invocationId_idx"
  ON public."AuthAuditEvent" USING btree ("invocationId");
--> statement-breakpoint
CREATE UNIQUE INDEX "AuthAuditEvent_operationKey_runId_succeeded_key"
  ON public."AuthAuditEvent" USING btree ("operationKey", "runId")
  WHERE "eventType" = 'SUCCEEDED' AND "operationKey" IS NOT NULL AND "runId" IS NOT NULL;
--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public."AuthAuditEvent" FROM PUBLIC, calendar_runtime, sso_runtime;
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE public."AuthAuditEvent" TO calendar_runtime, sso_runtime;
