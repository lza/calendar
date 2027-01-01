import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const authAuditEvent = pgTable(
  "AuthAuditEvent",
  {
    id: uuid("id").notNull(),
    userId: uuid("userId"),
    sessionId: uuid("sessionId"),
    deviceId: uuid("deviceId"),
    eventType: varchar("eventType", { length: 80 }).notNull(),
    result: varchar("result", { length: 24 }).notNull(),
    metadata: jsonb("metadata"),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    actorType: varchar("actorType", { length: 24 }),
    actorIssuer: varchar("actorIssuer", { length: 512 }),
    actorSubject: varchar("actorSubject", { length: 255 }),
    operationKey: varchar("operationKey", { length: 160 }),
    runId: varchar("runId", { length: 128 }),
    invocationId: uuid("invocationId"),
    attempt: integer("attempt"),
    schemaVersion: integer("schemaVersion"),
  },
  (table) => [
    primaryKey({ name: "AuthAuditEvent_pkey", columns: [table.id] }),
    index("AuthAuditEvent_userId_createdAt_idx").on(table.userId, table.createdAt),
    index("AuthAuditEvent_eventType_createdAt_idx").on(table.eventType, table.createdAt),
    index("AuthAuditEvent_operationKey_runId_idx").on(table.operationKey, table.runId),
    index("AuthAuditEvent_invocationId_idx").on(table.invocationId),
    uniqueIndex("AuthAuditEvent_operationKey_runId_succeeded_key")
      .on(table.operationKey, table.runId)
      .where(
        sql`"eventType" = 'SUCCEEDED' AND "operationKey" IS NOT NULL AND "runId" IS NOT NULL`,
      ),
    check(
      "AuthAuditEvent_workload_actor_identity_check",
      sql`"actorType" IS DISTINCT FROM 'workload' OR ("actorIssuer" IS NOT NULL AND btrim("actorIssuer") <> '' AND "actorSubject" IS NOT NULL AND btrim("actorSubject") <> '' AND "operationKey" IS NOT NULL AND btrim("operationKey") <> '' AND "runId" IS NOT NULL AND btrim("runId") <> '' AND "invocationId" IS NOT NULL AND "attempt" IS NOT NULL AND "attempt" > 0 AND "schemaVersion" IS NOT NULL AND "schemaVersion" > 0)`,
    ),
    check(
      "AuthAuditEvent_workload_execution_fields_check",
      sql`("operationKey" IS NULL AND "runId" IS NULL AND "invocationId" IS NULL AND "attempt" IS NULL AND "schemaVersion" IS NULL) OR ("operationKey" IS NOT NULL AND btrim("operationKey") <> '' AND "runId" IS NOT NULL AND btrim("runId") <> '' AND "invocationId" IS NOT NULL AND "attempt" IS NOT NULL AND "attempt" > 0 AND "schemaVersion" IS NOT NULL AND "schemaVersion" > 0)`,
    ),
    check(
      "AuthAuditEvent_workload_actor_type_check",
      sql`("actorIssuer" IS NULL AND "actorSubject" IS NULL) OR ("actorIssuer" IS NOT NULL AND btrim("actorIssuer") <> '' AND "actorSubject" IS NOT NULL AND btrim("actorSubject") <> '' AND "actorType" = 'workload')`,
    ),
  ],
);
