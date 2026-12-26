import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, type Database, type DatabaseTransaction } from "@/lib/db/client";
import { user, annualHolidaySchedule, statutoryRuleSet } from "@/lib/db/schema";
import { appendCalendarAuditEvent, appendCalendarRejectedOperationAuditEvent, type CalendarAuditActor, type CalendarRejectedReasonCode, type CalendarRejectedResourceType, type CalendarOperationKey } from "@/lib/security/calendar-audit";
import type { AnnualScheduleDocument, StatutoryRulesDocument } from "@/lib/schemas/holiday-import";

async function lockAdmin(tx: DatabaseTransaction, userId: string) {
  const rows = await tx.select({ id: user.id, role: user.role }).from(user).where(eq(user.id, userId)).for("update");
  if (rows[0]?.role !== "ADMIN") throw new Error("CALENDAR_ADMIN_REQUIRED");
}

async function lockVersionKey(tx: DatabaseTransaction, key: string) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

async function recordRejectedVersionMutation(database: Database | DatabaseTransaction, userId: string, operationKey: CalendarOperationKey, resourceType: CalendarRejectedResourceType, reasonCode: CalendarRejectedReasonCode, auditActor: CalendarAuditActor | null): Promise<void> {
  await database.transaction(async (tx) => { await appendCalendarRejectedOperationAuditEvent(tx, userId, operationKey, resourceType, reasonCode, auditActor); });
}

export async function importAnnualSchedule(
  database: Database | DatabaseTransaction, userId: string, document: AnnualScheduleDocument, sourceYaml: string,
  auditActor: CalendarAuditActor | null = null,
) {
  return database.transaction(async (tx) => {
    await lockAdmin(tx, userId);
    await lockVersionKey(tx, `annual-schedule:${document.country}:${document.year}`);
    await tx.update(annualHolidaySchedule).set({ isActive: false }).where(and(
      eq(annualHolidaySchedule.country, document.country),
      eq(annualHolidaySchedule.year, document.year),
      eq(annualHolidaySchedule.isActive, true),
    ));
    const [created] = await tx.insert(annualHolidaySchedule).values({
      id: randomUUID(), country: document.country, schemaVersion: document.schemaVersion,
      year: document.year, version: document.version, title: document.title,
      notice: document.notice, holidayPeriods: document.holidayPeriods,
      makeupWorkdays: document.makeupWorkdays, sourceYaml, isActive: true, importedById: userId,
    }).returning({ id: annualHolidaySchedule.id, version: annualHolidaySchedule.version, year: annualHolidaySchedule.year });
    if (!created) throw new Error("ANNUAL_SCHEDULE_INSERT_FAILED");
    await appendCalendarAuditEvent(tx, userId, "calendar.admin.annualschedules.import.post", "ANNUAL_SCHEDULE_IMPORTED", { resourceId: created.id, year: created.year, version: created.version }, auditActor);
    return { id: created.id, version: created.version, year: created.year,
      holidayCount: document.holidayPeriods.length, makeupCount: document.makeupWorkdays.length };
  });
}

export async function importStatutoryRules(
  database: Database | DatabaseTransaction, userId: string, document: StatutoryRulesDocument, sourceYaml: string,
  auditActor: CalendarAuditActor | null = null,
) {
  return database.transaction(async (tx) => {
    await lockAdmin(tx, userId);
    await lockVersionKey(tx, `statutory-rules:${document.country}`);
    const effectiveFrom = new Date(`${document.legalBasis.effectiveFrom}T00:00:00.000Z`);
    const effectiveTo = document.legalBasis.effectiveTo
      ? new Date(`${document.legalBasis.effectiveTo}T00:00:00.000Z`) : null;
    const previous = await tx.select().from(statutoryRuleSet).where(and(
      eq(statutoryRuleSet.country, document.country), eq(statutoryRuleSet.isActive, true),
    ));
    const previousDay = new Date(effectiveFrom);
    previousDay.setUTCDate(previousDay.getUTCDate() - 1);
    for (const row of previous) {
      const sameStart = row.effectiveFrom.getTime() === effectiveFrom.getTime();
      const startsBeforeIncoming = row.effectiveFrom < effectiveFrom;
      const overlapsIncomingStart = !row.effectiveTo || row.effectiveTo >= effectiveFrom;
      const incomingCoversLaterVersion = !effectiveTo || row.effectiveFrom <= effectiveTo;
      if (sameStart) {
        await tx.update(statutoryRuleSet).set({ isActive: false }).where(eq(statutoryRuleSet.id, row.id));
      } else if (startsBeforeIncoming && overlapsIncomingStart) {
        await tx.update(statutoryRuleSet).set({ effectiveTo: previousDay }).where(eq(statutoryRuleSet.id, row.id));
      } else if (row.effectiveFrom > effectiveFrom && incomingCoversLaterVersion) {
        await tx.update(statutoryRuleSet).set({ isActive: false }).where(eq(statutoryRuleSet.id, row.id));
      }
    }
    const [created] = await tx.insert(statutoryRuleSet).values({
      id: randomUUID(), country: document.country, schemaVersion: document.schemaVersion,
      version: document.version, title: document.title, legalBasis: document.legalBasis,
      effectiveFrom, effectiveTo, rules: document.rules, sourceYaml, isActive: true, importedById: userId,
    }).returning({ id: statutoryRuleSet.id, version: statutoryRuleSet.version });
    if (!created) throw new Error("STATUTORY_RULE_SET_INSERT_FAILED");
    await appendCalendarAuditEvent(tx, userId, "calendar.admin.holidayrules.import.post", "STATUTORY_RULE_SET_IMPORTED", { resourceId: created.id, version: created.version }, auditActor);
    return { id: created.id, version: created.version, effectiveFrom: document.legalBasis.effectiveFrom, count: document.rules.length };
  });
}

export async function setAnnualScheduleActive(database: Database | DatabaseTransaction, userId: string, id: string, isActive: boolean, auditActor: CalendarAuditActor | null = null) {
  let outcome: { value: typeof annualHolidaySchedule.$inferSelect; rejection: null } | { value: null; rejection: "TARGET_NOT_FOUND" };
  try {
    outcome = await database.transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const [candidate] = await tx.select().from(annualHolidaySchedule).where(and(
      eq(annualHolidaySchedule.id, id), eq(annualHolidaySchedule.country, "CN"),
    ));
    if (!candidate) return { value: null, rejection: "TARGET_NOT_FOUND" as const };
    await lockVersionKey(tx, `annual-schedule:CN:${candidate.year}`);
    const [current] = await tx.select().from(annualHolidaySchedule).where(and(
      eq(annualHolidaySchedule.id, id), eq(annualHolidaySchedule.country, "CN"),
    ));
    if (!current) return { value: null, rejection: "TARGET_NOT_FOUND" as const };
    if (isActive) await tx.update(annualHolidaySchedule).set({ isActive: false }).where(and(
      eq(annualHolidaySchedule.country, "CN"), eq(annualHolidaySchedule.year, current.year),
      eq(annualHolidaySchedule.isActive, true),
    ));
    const [updated] = await tx.update(annualHolidaySchedule).set({ isActive }).where(and(
      eq(annualHolidaySchedule.id, id), eq(annualHolidaySchedule.country, "CN"),
    )).returning();
    if (!updated) throw new Error("CALENDAR_VERSION_MUTATION_TARGET_CHANGED");
    await appendCalendarAuditEvent(tx, userId, "calendar.admin.annualschedules.id.patch", isActive ? "ANNUAL_SCHEDULE_ACTIVATED" : "ANNUAL_SCHEDULE_DEACTIVATED", { resourceId: updated.id, year: updated.year }, auditActor);
    return { value: updated, rejection: null };
    });
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "CALENDAR_VERSION_MUTATION_TARGET_CHANGED") throw error;
    await recordRejectedVersionMutation(database, userId, "calendar.admin.annualschedules.id.patch", "ANNUAL_SCHEDULE", "CONCURRENT_CHANGE", auditActor);
    return null;
  }
  if (outcome.rejection) {
    await recordRejectedVersionMutation(database, userId, "calendar.admin.annualschedules.id.patch", "ANNUAL_SCHEDULE", outcome.rejection, auditActor);
    return null;
  }
  return outcome.value;
}

export async function setStatutoryRuleActive(database: Database | DatabaseTransaction, userId: string, id: string, isActive: boolean, auditActor: CalendarAuditActor | null = null) {
  let outcome: { value: typeof statutoryRuleSet.$inferSelect; rejection: null } | { value: null; rejection: "TARGET_NOT_FOUND" };
  try {
    outcome = await database.transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const [candidate] = await tx.select().from(statutoryRuleSet).where(and(
      eq(statutoryRuleSet.id, id), eq(statutoryRuleSet.country, "CN"),
    ));
    if (!candidate) return { value: null, rejection: "TARGET_NOT_FOUND" as const };
    await lockVersionKey(tx, "statutory-rules:CN");
    const [current] = await tx.select().from(statutoryRuleSet).where(and(
      eq(statutoryRuleSet.id, id), eq(statutoryRuleSet.country, "CN"),
    ));
    if (!current) return { value: null, rejection: "TARGET_NOT_FOUND" as const };
    if (isActive) {
      const end = current.effectiveTo ?? new Date("9999-12-31T00:00:00.000Z");
      const overlapping = await tx.select({ id: statutoryRuleSet.id }).from(statutoryRuleSet).where(and(
        eq(statutoryRuleSet.country, "CN"), eq(statutoryRuleSet.isActive, true),
        sql`${statutoryRuleSet.id} <> ${id}`,
        sql`${statutoryRuleSet.effectiveFrom} <= ${end}`,
        sql`(${statutoryRuleSet.effectiveTo} IS NULL OR ${statutoryRuleSet.effectiveTo} >= ${current.effectiveFrom})`,
      ));
      for (const row of overlapping) await tx.update(statutoryRuleSet).set({ isActive: false }).where(eq(statutoryRuleSet.id, row.id));
    }
    const [updated] = await tx.update(statutoryRuleSet).set({ isActive }).where(and(
      eq(statutoryRuleSet.id, id), eq(statutoryRuleSet.country, "CN"),
    )).returning();
    if (!updated) throw new Error("CALENDAR_VERSION_MUTATION_TARGET_CHANGED");
    await appendCalendarAuditEvent(tx, userId, "calendar.admin.holidayrules.id.patch", isActive ? "STATUTORY_RULE_SET_ACTIVATED" : "STATUTORY_RULE_SET_DEACTIVATED", { resourceId: updated.id }, auditActor);
    return { value: updated, rejection: null };
    });
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "CALENDAR_VERSION_MUTATION_TARGET_CHANGED") throw error;
    await recordRejectedVersionMutation(database, userId, "calendar.admin.holidayrules.id.patch", "STATUTORY_RULE_SET", "CONCURRENT_CHANGE", auditActor);
    return null;
  }
  if (outcome.rejection) {
    await recordRejectedVersionMutation(database, userId, "calendar.admin.holidayrules.id.patch", "STATUTORY_RULE_SET", outcome.rejection, auditActor);
    return null;
  }
  return outcome.value;
}

export async function deleteAnnualSchedule(database: Database | DatabaseTransaction, userId: string, id: string, auditActor: CalendarAuditActor | null = null) {
  const outcome = await database.transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const [candidate] = await tx.select({ year: annualHolidaySchedule.year }).from(annualHolidaySchedule).where(and(
      eq(annualHolidaySchedule.id, id), eq(annualHolidaySchedule.country, "CN"),
    ));
    if (!candidate) return { deleted: false, rejection: "TARGET_NOT_FOUND" as const };
    await lockVersionKey(tx, `annual-schedule:CN:${candidate.year}`);
    const deleted = await tx.delete(annualHolidaySchedule).where(and(
      eq(annualHolidaySchedule.id, id), eq(annualHolidaySchedule.country, "CN"),
    )).returning({ id: annualHolidaySchedule.id });
    if (deleted.length !== 1) return { deleted: false, rejection: "CONCURRENT_CHANGE" as const };
    await appendCalendarAuditEvent(tx, userId, "calendar.admin.annualschedules.id.delete", "ANNUAL_SCHEDULE_DELETED", { resourceId: id, year: candidate.year }, auditActor);
    return { deleted: true, rejection: null };
  });
  if (outcome.rejection) {
    await recordRejectedVersionMutation(database, userId, "calendar.admin.annualschedules.id.delete", "ANNUAL_SCHEDULE", outcome.rejection, auditActor);
    return false;
  }
  return outcome.deleted;
}

export async function deleteStatutoryRuleSet(database: Database | DatabaseTransaction, userId: string, id: string, auditActor: CalendarAuditActor | null = null) {
  const outcome = await database.transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const [candidate] = await tx.select({ id: statutoryRuleSet.id }).from(statutoryRuleSet).where(and(
      eq(statutoryRuleSet.id, id), eq(statutoryRuleSet.country, "CN"),
    ));
    if (!candidate) return { deleted: false, rejection: "TARGET_NOT_FOUND" as const };
    await lockVersionKey(tx, "statutory-rules:CN");
    const deleted = await tx.delete(statutoryRuleSet).where(and(
      eq(statutoryRuleSet.id, id), eq(statutoryRuleSet.country, "CN"),
    )).returning({ id: statutoryRuleSet.id });
    if (deleted.length !== 1) return { deleted: false, rejection: "TARGET_NOT_FOUND" as const };
    await appendCalendarAuditEvent(tx, userId, "calendar.admin.holidayrules.id.delete", "STATUTORY_RULE_SET_DELETED", { resourceId: id }, auditActor);
    return { deleted: true, rejection: null };
  });
  if (outcome.rejection) {
    await recordRejectedVersionMutation(database, userId, "calendar.admin.holidayrules.id.delete", "STATUTORY_RULE_SET", outcome.rejection, auditActor);
    return false;
  }
  return outcome.deleted;
}

export { db as calendarVersionDatabase };
