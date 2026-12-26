import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, gte, ilike, lte, or } from "drizzle-orm";
import { db, type Database, type DatabaseTransaction } from "@/lib/db/client";
type CalendarDatabase = Database | DatabaseTransaction;
import { annualHolidaySchedule, calendarSettings, chinaFestival, customFestival, statutoryRuleSet, user } from "@/lib/db/schema";
import { customFestivalInputSchema, type CalendarSettingsInput, type CustomFestivalInput } from "@/lib/schemas/calendar";
import { appendCalendarAuditEvent, type CalendarAuditActor } from "@/lib/security/calendar-audit";
import type { ChinaFestivalInput } from "@/lib/schemas/china-festival";

async function lockUser(tx: DatabaseTransaction, userId: string) {
  const [row] = await tx.select({ id: user.id, role: user.role }).from(user).where(eq(user.id, userId)).for("update");
  return row ?? null;
}

async function lockAdmin(tx: DatabaseTransaction, userId: string) {
  const current = await lockUser(tx, userId);
  if (current?.role !== "ADMIN") throw new Error("CALENDAR_ADMIN_REQUIRED");
}

export async function getCalendarSettingsWithAudit(
  userId: string,
  year: number,
  database: CalendarDatabase = db,
  auditActor: CalendarAuditActor | null = null,
) {
  return database.transaction(async (tx) => {
    if (!await lockUser(tx, userId)) throw new Error("CALENDAR_USER_UNAVAILABLE");
    const [stored] = await tx.select().from(calendarSettings)
      .where(eq(calendarSettings.userId, userId)).limit(1);
    const settings = stored ?? {
      id: "",
      userId,
      year,
      paperSize: "A4" as const,
      orientation: "landscape" as const,
      weekStart: "monday" as const,
      lunarFormat: "short" as const,
      showLunar: true,
      showSolarTerms: true,
      showFestivals: true,
      showChinaHolidays: true,
      showCustomFestivals: true,
      themeColor: "#6486a5",
      updatedAt: new Date(),
    };
    await appendCalendarAuditEvent(tx, userId, "calendar.settings.read", "CALENDAR_SETTINGS_ACCESSED", {
      year, stored: Boolean(stored),
    }, auditActor);
    return settings;
  });
}

export async function listAdminHolidayHistoryWithAudit(userId: string, database: CalendarDatabase = db, auditActor: CalendarAuditActor | null = null) {
  return database.transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const [rules, schedules] = await Promise.all([
      tx.select().from(statutoryRuleSet).where(eq(statutoryRuleSet.country, "CN"))
        .orderBy(desc(statutoryRuleSet.createdAt)),
      tx.select().from(annualHolidaySchedule).where(eq(annualHolidaySchedule.country, "CN"))
        .orderBy(desc(annualHolidaySchedule.year), desc(annualHolidaySchedule.createdAt)),
    ]);
    await appendCalendarAuditEvent(tx, userId, "calendar.admin.holidayhistory.get", "ADMIN_HOLIDAY_HISTORY_LISTED", {
      ruleSetCount: rules.length, scheduleCount: schedules.length,
    }, auditActor);
    return { rules, schedules };
  });
}

export async function upsertCalendarSettings(
  userId: string,
  input: Pick<CalendarSettingsInput, "year"> & Partial<Omit<CalendarSettingsInput, "year">>,
  database: CalendarDatabase = db,
  auditActor: CalendarAuditActor | null = null,
) {
  return database.transaction(async (tx) => {
    if (!await lockUser(tx, userId)) throw new Error("CALENDAR_USER_UNAVAILABLE");
    const now = new Date();
    const [row] = await tx.insert(calendarSettings).values({
      id: randomUUID(), userId, year: input.year,
      paperSize: input.paperSize ?? "A4",
      orientation: input.orientation ?? "landscape",
      weekStart: input.weekStart ?? "monday",
      lunarFormat: input.lunarFormat ?? "short",
      showLunar: input.showLunar ?? true,
      showSolarTerms: input.showSolarTerms ?? true,
      showFestivals: input.showFestivals ?? true,
      showChinaHolidays: input.showChinaHolidays ?? true,
      showCustomFestivals: input.showCustomFestivals ?? true,
      themeColor: input.themeColor ?? "#6486a5",
      updatedAt: now,
    }).onConflictDoUpdate({
      target: calendarSettings.userId,
      set: { ...input, updatedAt: now },
    }).returning();
    if (!row) throw new Error("CALENDAR_SETTINGS_UPSERT_FAILED");
    await appendCalendarAuditEvent(tx, userId, "calendar.settings.patch", "CALENDAR_SETTINGS_SAVED", { year: input.year }, auditActor);
    return row;
  });
}

export async function createCustomFestival(userId: string, input: CustomFestivalInput, database: CalendarDatabase = db, auditActor: CalendarAuditActor | null = null) {
  return database.transaction(async (tx) => {
    const current = await lockUser(tx, userId);
    if (!current) throw new Error("CALENDAR_USER_UNAVAILABLE");
    const now = new Date();
    const [row] = await tx.insert(customFestival).values({
      id: randomUUID(),
      userId,
      name: input.name,
      startDate: new Date(`${input.startDate}T00:00:00.000Z`),
      endDate: new Date(`${input.endDate}T00:00:00.000Z`),
      scope: current.role === "ADMIN" ? "PUBLIC" : "PERSONAL",
      createdAt: now,
      updatedAt: now,
    }).returning();
    if (!row) throw new Error("CUSTOM_FESTIVAL_CREATE_FAILED");
    await appendCalendarAuditEvent(tx, userId, "calendar.festivals.post", "CUSTOM_FESTIVAL_CREATED", { resourceId: row.id, scope: row.scope }, auditActor);
    return row;
  });
}

export async function listVisibleCustomFestivals(userId: string, database: CalendarDatabase = db, operationKey?: "calendar.festivals.get", auditActor: CalendarAuditActor | null = null) {
  return database.transaction(async (tx) => {
    // Read visibility from the persisted role while holding the same User row
    // lock used by role-changing and user-bound write transactions. A role
    // promotion/demotion cannot race this policy decision.
    const current = await lockUser(tx, userId);
    if (!current) return { role: null, items: [] };

    const items = await tx.select().from(customFestival).where(
      current.role === "ADMIN"
        ? eq(customFestival.scope, "PUBLIC")
        : or(
            and(eq(customFestival.userId, userId), eq(customFestival.scope, "PERSONAL")),
            eq(customFestival.scope, "PUBLIC"),
          ),
    ).orderBy(asc(customFestival.startDate), asc(customFestival.name), asc(customFestival.id));
    if (operationKey) await appendCalendarAuditEvent(tx, userId, operationKey, "CUSTOM_FESTIVALS_LISTED", {
      itemCount: items.length, audience: current.role === "ADMIN" ? "PUBLIC_ONLY" : "PERSONAL_AND_PUBLIC",
    }, auditActor);
    return { role: current.role, items };
  });
}

export async function patchCustomFestival(
  userId: string,
  festivalId: string,
  patch: Partial<CustomFestivalInput>,
  database: CalendarDatabase = db,
  auditActor: CalendarAuditActor | null = null,
) {
  return database.transaction(async (tx) => {
    const current = await lockUser(tx, userId);
    if (!current) return { kind: "not-found" as const };
    const [existing] = await tx.select().from(customFestival).where(eq(customFestival.id, festivalId)).for("update");
    if (!existing || (current.role === "ADMIN"
      ? existing.scope !== "PUBLIC"
      : existing.userId !== userId || existing.scope !== "PERSONAL")) {
      return { kind: "not-found" as const };
    }
    const merged = customFestivalInputSchema.safeParse({
      name: patch.name ?? existing.name,
      startDate: patch.startDate ?? existing.startDate.toISOString().slice(0, 10),
      endDate: patch.endDate ?? existing.endDate.toISOString().slice(0, 10),
    });
    if (!merged.success) return { kind: "invalid" as const, issues: merged.error.issues };
    const [row] = await tx.update(customFestival).set({
      name: merged.data.name,
      startDate: new Date(`${merged.data.startDate}T00:00:00.000Z`),
      endDate: new Date(`${merged.data.endDate}T00:00:00.000Z`),
      updatedAt: new Date(),
    }).where(eq(customFestival.id, existing.id)).returning();
    if (!row) return { kind: "not-found" as const };
    await appendCalendarAuditEvent(tx, userId, "calendar.festivals.id.patch", "CUSTOM_FESTIVAL_UPDATED", { resourceId: row.id, scope: row.scope }, auditActor);
    return { kind: "updated" as const, row };
  });
}

export async function deleteCustomFestival(userId: string, festivalId: string, database: CalendarDatabase = db, auditActor: CalendarAuditActor | null = null) {
  return database.transaction(async (tx) => {
    const current = await lockUser(tx, userId);
    if (!current) return false;
    const [existing] = await tx.select({ id: customFestival.id, userId: customFestival.userId, scope: customFestival.scope })
      .from(customFestival).where(eq(customFestival.id, festivalId)).for("update");
    if (!existing || (current.role === "ADMIN"
      ? existing.scope !== "PUBLIC"
      : existing.userId !== userId || existing.scope !== "PERSONAL")) return false;
    const deleted = await tx.delete(customFestival).where(eq(customFestival.id, festivalId)).returning({ id: customFestival.id });
    if (deleted.length !== 1) return false;
    await appendCalendarAuditEvent(tx, userId, "calendar.festivals.id.delete", "CUSTOM_FESTIVAL_DELETED", { resourceId: existing.id, scope: existing.scope }, auditActor);
    return true;
  });
}

export async function createChinaFestival(userId: string, input: ChinaFestivalInput, database: CalendarDatabase = db, auditActor: CalendarAuditActor | null = null) {
  return database.transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const now = new Date();
    const [row] = await tx.insert(chinaFestival).values({
      id: randomUUID(), country: "CN", key: input.key, name: input.name,
      dateRule: input.dateRule, dateRuleSchemaVersion: 1,
      description: input.description ?? null, sortOrder: input.sortOrder,
      createdAt: now, updatedAt: now,
    }).returning();
    if (!row) throw new Error("CHINA_FESTIVAL_CREATE_FAILED");
    await appendCalendarAuditEvent(tx, userId, "calendar.admin.chinafestivals.post", "CHINA_FESTIVAL_CREATED", { resourceId: row.id }, auditActor);
    return row;
  });
}

export async function patchChinaFestival(userId: string, festivalId: string, patch: Partial<ChinaFestivalInput>, database: CalendarDatabase = db, auditActor: CalendarAuditActor | null = null) {
  return database.transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const [row] = await tx.update(chinaFestival).set({
      ...(patch.key !== undefined ? { key: patch.key } : {}),
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.dateRule !== undefined ? { dateRule: patch.dateRule, dateRuleSchemaVersion: 1 } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
      updatedAt: new Date(),
    }).where(and(eq(chinaFestival.id, festivalId), eq(chinaFestival.country, "CN"))).returning();
    if (!row) return null;
    await appendCalendarAuditEvent(tx, userId, "calendar.admin.chinafestivals.id.patch", "CHINA_FESTIVAL_UPDATED", { resourceId: row.id }, auditActor);
    return row;
  });
}

export async function setChinaFestivalActive(userId: string, festivalId: string, isActive: boolean, database: CalendarDatabase = db, auditActor: CalendarAuditActor | null = null) {
  return database.transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const rows = await tx.update(chinaFestival).set({ isActive, updatedAt: new Date() })
      .where(and(eq(chinaFestival.id, festivalId), eq(chinaFestival.country, "CN")))
      .returning({ id: chinaFestival.id });
    if (rows.length !== 1) return false;
    await appendCalendarAuditEvent(tx, userId, "calendar.admin.chinafestivals.id.patch", isActive ? "CHINA_FESTIVAL_ACTIVATED" : "CHINA_FESTIVAL_DEACTIVATED", { resourceId: festivalId }, auditActor);
    return true;
  });
}

export async function deleteChinaFestival(userId: string, festivalId: string, database: CalendarDatabase = db, auditActor: CalendarAuditActor | null = null) {
  return database.transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const rows = await tx.delete(chinaFestival)
      .where(and(eq(chinaFestival.id, festivalId), eq(chinaFestival.country, "CN")))
      .returning({ id: chinaFestival.id });
    if (rows.length !== 1) return false;
    await appendCalendarAuditEvent(tx, userId, "calendar.admin.chinafestivals.id.delete", "CHINA_FESTIVAL_DELETED", { resourceId: festivalId }, auditActor);
    return true;
  });
}


export async function listChinaFestivalsAdminWithAudit(
  userId: string,
  page: number,
  pageSize: number,
  search: string,
  database: CalendarDatabase = db,
  auditActor: CalendarAuditActor | null = null,
) {
  return database.transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const listed = await listChinaFestivalsAdmin(page, pageSize, search, tx);
    await appendCalendarAuditEvent(tx, userId, "calendar.admin.chinafestivals.get", "ADMIN_CHINA_FESTIVALS_LISTED", {
      itemCount: listed.items.length, page: listed.page, pageSize: listed.pageSize,
    }, auditActor);
    return listed;
  });
}

export async function listPublicCustomFestivalsAdminWithAudit(
  userId: string,
  year: number | undefined,
  page: number,
  pageSize: number,
  search: string,
  database: CalendarDatabase = db,
  auditActor: CalendarAuditActor | null = null,
) {
  return database.transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const listed = await listPublicCustomFestivalsAdmin(year, page, pageSize, search, tx);
    await appendCalendarAuditEvent(tx, userId, "calendar.festivals.get", "CUSTOM_FESTIVALS_LISTED", {
      itemCount: listed.items.length, audience: "PUBLIC_ONLY",
    }, auditActor);
    return listed;
  });
}

export async function listChinaFestivalsAdmin(page: number, pageSize: number, search: string, database: CalendarDatabase = db) {
  const where = and(
    eq(chinaFestival.country, "CN"),
    search ? or(ilike(chinaFestival.name, `%${search}%`), ilike(chinaFestival.key, `%${search}%`)) : undefined,
  );
  const countRows = await database.select({ total: count() }).from(chinaFestival).where(where);
  const total = countRows[0]?.total ?? 0;
  const totalPages = Math.ceil(total / pageSize);
  const currentPage = totalPages === 0 ? 1 : Math.min(page, totalPages);
  const items = await database.select().from(chinaFestival).where(where)
    .orderBy(asc(chinaFestival.sortOrder), asc(chinaFestival.name), asc(chinaFestival.id))
    .limit(pageSize).offset((currentPage - 1) * pageSize);
  return { items, total, page: currentPage, pageSize, totalPages };
}

export async function listPublicCustomFestivalsAdmin(
  year: number | undefined,
  page: number,
  pageSize: number,
  search: string,
  database: CalendarDatabase = db,
) {
  const where = and(
    eq(customFestival.scope, "PUBLIC"),
    year ? and(
      lte(customFestival.startDate, new Date(Date.UTC(year, 11, 31))),
      gte(customFestival.endDate, new Date(Date.UTC(year, 0, 1))),
    ) : undefined,
    search ? ilike(customFestival.name, `%${search}%`) : undefined,
  );
  const countRows = await database.select({ total: count() }).from(customFestival).where(where);
  const total = countRows[0]?.total ?? 0;
  const totalPages = Math.ceil(total / pageSize);
  const currentPage = totalPages === 0 ? 1 : Math.min(page, totalPages);
  const items = await database.select().from(customFestival).where(where)
    .orderBy(asc(customFestival.startDate), asc(customFestival.name), asc(customFestival.id))
    .limit(pageSize).offset((currentPage - 1) * pageSize);
  return { items, total, page: currentPage, pageSize, totalPages };
}
