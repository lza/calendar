import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { DatabaseTransaction } from "@/lib/db/client";
import { buildAuthAuditMetadata, type AuthAuditEventType } from "@/lib/security/auth-audit-metadata";

export type CalendarAuditActor = { sessionId: string | null; deviceId: string | null };

export type CalendarAuditEventType = Extract<AuthAuditEventType,
  | "CALENDAR_SETTINGS_SAVED" | "CALENDAR_SETTINGS_ACCESSED" | "ADMIN_HOLIDAY_HISTORY_LISTED" | "CUSTOM_FESTIVALS_LISTED" | "ADMIN_CHINA_FESTIVALS_LISTED"
  | "CUSTOM_FESTIVAL_CREATED" | "CUSTOM_FESTIVAL_UPDATED" | "CUSTOM_FESTIVAL_DELETED"
  | "CHINA_FESTIVAL_CREATED" | "CHINA_FESTIVAL_UPDATED" | "CHINA_FESTIVAL_ACTIVATED" | "CHINA_FESTIVAL_DEACTIVATED" | "CHINA_FESTIVAL_DELETED"
  | "ANNUAL_SCHEDULE_IMPORTED" | "ANNUAL_SCHEDULE_ACTIVATED" | "ANNUAL_SCHEDULE_DEACTIVATED" | "ANNUAL_SCHEDULE_DELETED"
  | "STATUTORY_RULE_SET_IMPORTED" | "STATUTORY_RULE_SET_ACTIVATED" | "STATUTORY_RULE_SET_DEACTIVATED" | "STATUTORY_RULE_SET_DELETED"
  | "CALENDAR_OPERATION_REJECTED"
>;

export type CalendarOperationKey =
  | "calendar.settings.patch" | "calendar.settings.read" | "calendar.festivals.get" | "calendar.admin.chinafestivals.get" | "calendar.admin.holidayhistory.get"
  | "calendar.festivals.post" | "calendar.festivals.id.patch" | "calendar.festivals.id.delete"
  | "calendar.admin.chinafestivals.post" | "calendar.admin.chinafestivals.id.patch" | "calendar.admin.chinafestivals.id.delete"
  | "calendar.admin.annualschedules.import.post" | "calendar.admin.annualschedules.id.patch" | "calendar.admin.annualschedules.id.delete"
  | "calendar.admin.holidayrules.import.post" | "calendar.admin.holidayrules.id.patch" | "calendar.admin.holidayrules.id.delete";

const operationKeysByEvent: Record<CalendarAuditEventType, readonly CalendarOperationKey[]> = {
  CALENDAR_SETTINGS_SAVED: ["calendar.settings.patch"],
  CALENDAR_SETTINGS_ACCESSED: ["calendar.settings.read"],
  ADMIN_HOLIDAY_HISTORY_LISTED: ["calendar.admin.holidayhistory.get"],
  CUSTOM_FESTIVALS_LISTED: ["calendar.festivals.get"],
  ADMIN_CHINA_FESTIVALS_LISTED: ["calendar.admin.chinafestivals.get"],
  CUSTOM_FESTIVAL_CREATED: ["calendar.festivals.post"],
  CUSTOM_FESTIVAL_UPDATED: ["calendar.festivals.id.patch"],
  CUSTOM_FESTIVAL_DELETED: ["calendar.festivals.id.delete"],
  CHINA_FESTIVAL_CREATED: ["calendar.admin.chinafestivals.post"],
  CHINA_FESTIVAL_UPDATED: ["calendar.admin.chinafestivals.id.patch"],
  CHINA_FESTIVAL_ACTIVATED: ["calendar.admin.chinafestivals.id.patch"],
  CHINA_FESTIVAL_DEACTIVATED: ["calendar.admin.chinafestivals.id.patch"],
  CHINA_FESTIVAL_DELETED: ["calendar.admin.chinafestivals.id.delete"],
  ANNUAL_SCHEDULE_IMPORTED: ["calendar.admin.annualschedules.import.post"],
  ANNUAL_SCHEDULE_ACTIVATED: ["calendar.admin.annualschedules.id.patch"],
  ANNUAL_SCHEDULE_DEACTIVATED: ["calendar.admin.annualschedules.id.patch"],
  ANNUAL_SCHEDULE_DELETED: ["calendar.admin.annualschedules.id.delete"],
  STATUTORY_RULE_SET_IMPORTED: ["calendar.admin.holidayrules.import.post"],
  STATUTORY_RULE_SET_ACTIVATED: ["calendar.admin.holidayrules.id.patch"],
  STATUTORY_RULE_SET_DEACTIVATED: ["calendar.admin.holidayrules.id.patch"],
  STATUTORY_RULE_SET_DELETED: ["calendar.admin.holidayrules.id.delete"],
  CALENDAR_OPERATION_REJECTED: ["calendar.admin.annualschedules.id.patch", "calendar.admin.annualschedules.id.delete", "calendar.admin.holidayrules.id.patch", "calendar.admin.holidayrules.id.delete"],
};

export async function appendCalendarAuditEvent(
  tx: DatabaseTransaction,
  userId: string,
  operationKey: CalendarOperationKey,
  eventType: CalendarAuditEventType,
  metadata: Record<string, unknown>,
  actor: CalendarAuditActor | null = null,
): Promise<void> {
  if (!operationKeysByEvent[eventType].includes(operationKey)) {
    throw new Error(`CALENDAR_AUDIT_OPERATION_KEY_MISMATCH:${eventType}`);
  }
  await tx.execute(sql`
    INSERT INTO public."AuthAuditEvent"
      ("id", "userId", "sessionId", "deviceId", "eventType", "result", "metadata")
    VALUES (
      ${randomUUID()}::uuid, ${userId}::uuid, ${actor?.sessionId ?? null}::uuid,
      ${actor?.deviceId ?? null}::uuid, ${eventType}, 'SUCCESS',
      ${JSON.stringify(buildAuthAuditMetadata(eventType, { ...metadata, operationKey }))}::jsonb
    )
  `);
}


export type CalendarRejectedResourceType = "ANNUAL_SCHEDULE" | "STATUTORY_RULE_SET";
export type CalendarRejectedReasonCode = "TARGET_NOT_FOUND" | "CONCURRENT_CHANGE";

export async function appendCalendarRejectedOperationAuditEvent(
  tx: DatabaseTransaction, userId: string, operationKey: CalendarOperationKey,
  resourceType: CalendarRejectedResourceType, reasonCode: CalendarRejectedReasonCode,
  actor: CalendarAuditActor | null = null,
): Promise<void> {
  if (!operationKeysByEvent.CALENDAR_OPERATION_REJECTED.includes(operationKey)) throw new Error("CALENDAR_AUDIT_OPERATION_KEY_MISMATCH:CALENDAR_OPERATION_REJECTED");
  await tx.execute(sql`
    INSERT INTO public."AuthAuditEvent"
      ("id", "userId", "sessionId", "deviceId", "eventType", "result", "metadata")
    VALUES (
      ${randomUUID()}::uuid, ${userId}::uuid, ${actor?.sessionId ?? null}::uuid,
      ${actor?.deviceId ?? null}::uuid, 'CALENDAR_OPERATION_REJECTED', 'FAILURE',
      ${JSON.stringify(buildAuthAuditMetadata("CALENDAR_OPERATION_REJECTED", { operationKey, resourceType, reasonCode }))}::jsonb
    )
  `);
}
