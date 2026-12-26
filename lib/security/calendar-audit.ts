import { randomUUID } from "node:crypto";
import type { DatabaseTransaction } from "@/lib/db/client";
import { authAuditEvent } from "@/lib/db/schema";
import { buildAuthAuditMetadata, type AuthAuditEventType } from "@/lib/security/auth-audit-metadata";

export type CalendarAuditEventType = Extract<AuthAuditEventType,
  | "CALENDAR_SETTINGS_SAVED"
  | "CUSTOM_FESTIVAL_CREATED" | "CUSTOM_FESTIVAL_UPDATED" | "CUSTOM_FESTIVAL_DELETED"
  | "CHINA_FESTIVAL_CREATED" | "CHINA_FESTIVAL_UPDATED" | "CHINA_FESTIVAL_ACTIVATED" | "CHINA_FESTIVAL_DEACTIVATED" | "CHINA_FESTIVAL_DELETED"
  | "ANNUAL_SCHEDULE_IMPORTED" | "ANNUAL_SCHEDULE_ACTIVATED" | "ANNUAL_SCHEDULE_DEACTIVATED" | "ANNUAL_SCHEDULE_DELETED"
  | "STATUTORY_RULE_SET_IMPORTED" | "STATUTORY_RULE_SET_ACTIVATED" | "STATUTORY_RULE_SET_DEACTIVATED" | "STATUTORY_RULE_SET_DELETED"
>;

/** Append a calendar/admin audit fact in the same transaction as its business mutation. */
export async function appendCalendarAuditEvent(
  tx: DatabaseTransaction,
  userId: string,
  eventType: CalendarAuditEventType,
  metadata: unknown,
): Promise<void> {
  await tx.insert(authAuditEvent).values({
    id: randomUUID(),
    userId,
    eventType,
    result: "SUCCESS",
    metadata: buildAuthAuditMetadata(eventType, metadata),
  });
}
