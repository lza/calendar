import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { deleteUserFixtures } from "./helpers/delete-user-fixtures";
import {
  createChinaFestival as createChinaFestivalDrizzle,
  createCustomFestival as createCustomFestivalDrizzle,
  deleteChinaFestival as deleteChinaFestivalDrizzle,
  deleteCustomFestival as deleteCustomFestivalDrizzle,
  listVisibleCustomFestivals as listVisibleCustomFestivalsDrizzle,
  listChinaFestivalsAdminWithAudit as listChinaFestivalsAdminWithAuditDrizzle,
  listPublicCustomFestivalsAdminWithAudit as listPublicCustomFestivalsAdminWithAuditDrizzle,
  getCalendarSettingsWithAudit as getCalendarSettingsWithAuditDrizzle,
  listAdminHolidayHistoryWithAudit as listAdminHolidayHistoryWithAuditDrizzle,
  patchChinaFestival as patchChinaFestivalDrizzle,
  patchCustomFestival as patchCustomFestivalDrizzle,
  setChinaFestivalActive as setChinaFestivalActiveDrizzle,
  upsertCalendarSettings as upsertCalendarSettingsDrizzle,
} from "../lib/calendar-drizzle";
import type { AnnualScheduleDocument, StatutoryRulesDocument } from "../lib/schemas/holiday-import";
import { parseChinaFestivalDateRule } from "../lib/schemas/china-festival";
import { db as drizzleDb, type DatabaseTransaction } from "../lib/db/client";
import { withRollbackTransaction } from "./helpers/with-rollback-transaction";
import { annualHolidaySchedule, authAuditEvent, calendarSettings, chinaFestival, customFestival, statutoryRuleSet, user } from "../lib/db/schema";
import { installAuditFailureTrigger } from "./helpers/install-audit-failure-trigger";
import { importAnnualSchedule as importAnnualScheduleDrizzle, importStatutoryRules as importStatutoryRulesDrizzle, setAnnualScheduleActive as setAnnualScheduleActiveDrizzle, setStatutoryRuleActive as setStatutoryRuleActiveDrizzle, deleteAnnualSchedule as deleteAnnualScheduleDrizzle, deleteStatutoryRuleSet as deleteStatutoryRuleSetDrizzle } from "../lib/calendar-version-drizzle";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const integrationOptions = { skip: !databaseUrl, timeout: 30_000 };

async function withUsers(
  run: (db: typeof drizzleDb, ids: { adminId: string; secondAdminId: string; userId: string; otherUserId: string }) => Promise<void>,
) {
  if (!databaseUrl) return;
  const db = drizzleDb;
  const ids = { adminId: randomUUID(), secondAdminId: randomUUID(), userId: randomUUID(), otherUserId: randomUUID() };
  try {
    const now = new Date();
    await db.insert(user).values([
      { id: ids.adminId, email: `${ids.adminId}@calendar-test.invalid`, role: "ADMIN", createdAt: now, updatedAt: now },
      { id: ids.secondAdminId, email: `${ids.secondAdminId}@calendar-test.invalid`, role: "ADMIN", createdAt: now, updatedAt: now },
      { id: ids.userId, email: `${ids.userId}@calendar-test.invalid`, role: "USER", createdAt: now, updatedAt: now },
      { id: ids.otherUserId, email: `${ids.otherUserId}@calendar-test.invalid`, role: "USER", createdAt: now, updatedAt: now },
    ]);
    await run(db, ids);
  } finally {
    await deleteUserFixtures(testDb, [ids.adminId, ids.secondAdminId, ids.userId, ids.otherUserId]);
  }
}

async function withRollbackUsers(
  run: (tx: DatabaseTransaction, ids: { adminId: string; secondAdminId: string; userId: string; otherUserId: string }) => Promise<void>,
) {
  if (!databaseUrl) return;
  const ids = { adminId: randomUUID(), secondAdminId: randomUUID(), userId: randomUUID(), otherUserId: randomUUID() };
  await withRollbackTransaction(testDb, async (tx) => {
    const now = new Date();
    await tx.insert(user).values([
      { id: ids.adminId, email: `${ids.adminId}@calendar-test.invalid`, role: "ADMIN", createdAt: now, updatedAt: now },
      { id: ids.secondAdminId, email: `${ids.secondAdminId}@calendar-test.invalid`, role: "ADMIN", createdAt: now, updatedAt: now },
      { id: ids.userId, email: `${ids.userId}@calendar-test.invalid`, role: "USER", createdAt: now, updatedAt: now },
      { id: ids.otherUserId, email: `${ids.otherUserId}@calendar-test.invalid`, role: "USER", createdAt: now, updatedAt: now },
    ]);
    await run(tx, ids);
  });
}

function hasNestedErrorMessage(error: unknown, expected: string): boolean {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current.message.includes(expected)) return true;
    current = (current as Error & { cause?: unknown }).cause;
  }
  return false;
}

async function firstOrThrow<T>(query: PromiseLike<T[]>): Promise<T> {
  const [row] = await query;
  if (!row) throw new Error("Expected fixture row was not found.");
  return row;
}

function annualDocument(year: number, version: string): AnnualScheduleDocument {
  return {
    kind: "cn.annual-holiday-schedule",
    schemaVersion: 1,
    country: "CN",
    year,
    version,
    title: `测试年度安排 ${version}`,
    notice: {
      authority: "国务院",
      documentNo: `TEST-${version}`,
      issuedAt: `${year}-01-01`,
      sourceUrl: "https://example.com/annual-schedule",
    },
    holidayPeriods: [{ name: "测试假期", startDate: `${year}-01-01`, endDate: `${year}-01-02` }],
    makeupWorkdays: [`${year}-01-03`],
  };
}

function statutoryDocument(version: string): StatutoryRulesDocument {
  return {
    kind: "cn.statutory-holiday-rules",
    schemaVersion: 1,
    country: "CN",
    version,
    title: `测试法定规则 ${version}`,
    legalBasis: {
      authority: "国务院",
      documentNo: `TEST-${version}`,
      issuedAt: "2098-01-01",
      effectiveFrom: "2098-01-01",
      sourceUrl: "https://example.com/statutory-rules",
    },
    rules: [{
      id: "new-year",
      name: "元旦",
      scope: "all-citizens",
      durationMinutes: 480,
      dateRule: { type: "solar-fixed", month: 1, day: 1, offsetDays: 0, durationDays: 1 },
    }],
  };
}

test("PUBLIC custom festivals remain visible after their creator is no longer an administrator", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const festival = await createCustomFestivalDrizzle(ids.adminId, {
      name: "全站节日", startDate: "2098-05-01", endDate: "2098-05-01",
    }, tx);
    assert.equal(festival.scope, "PUBLIC");
    await tx.update(user).set({ role: "USER" }).where(eq(user.id, ids.adminId));
    const visible = await listVisibleCustomFestivalsDrizzle(ids.userId, tx);
    assert.ok(visible.items.some((item) => item.id === festival.id));
  });
});

test("admin ChinaFestival list read appends its bounded operation audit in the same transaction", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const listed = await listChinaFestivalsAdminWithAuditDrizzle(ids.adminId, 1, 10, "", tx);
    assert.equal(listed.page, 1);
    assert.equal(listed.pageSize, 10);
    const event = (await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, ids.adminId)))
      .find((row) => row.eventType === "ADMIN_CHINA_FESTIVALS_LISTED");
    assert.ok(event);
    const metadata = event.metadata as Record<string, unknown> | null;
    assert.equal(metadata?.["operationKey"], "calendar.admin.chinafestivals.get");
    assert.equal(metadata?.["itemCount"], listed.items.length);
    await assert.rejects(() => listChinaFestivalsAdminWithAuditDrizzle(ids.userId, 1, 10, "", tx), /CALENDAR_ADMIN_REQUIRED/);
  });
});

test("admin custom-festival list read rechecks the role under lock and appends its audit event", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const listed = await listPublicCustomFestivalsAdminWithAuditDrizzle(ids.adminId, undefined, 1, 10, "", tx);
    assert.equal(listed.page, 1);
    const event = (await tx.select().from(authAuditEvent).where(eq(authAuditEvent.userId, ids.adminId)))
      .find((row) => row.eventType === "CUSTOM_FESTIVALS_LISTED");
    assert.ok(event);
    const metadata = event.metadata as Record<string, unknown> | null;
    assert.equal(metadata?.["operationKey"], "calendar.festivals.get");
    assert.equal(metadata?.["audience"], "PUBLIC_ONLY");
  });
});

test("calendar settings read appends an access event without creating or rewriting settings", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const settings = await getCalendarSettingsWithAuditDrizzle(ids.userId, 2098, tx);
    assert.equal(settings.year, 2098);
    assert.equal(settings.themeColor, "#6486a5");
    assert.equal((await tx.select().from(calendarSettings).where(eq(calendarSettings.userId, ids.userId))).length, 0);
    const [event] = await tx.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "CALENDAR_SETTINGS_ACCESSED"),
    ));
    assert.ok(event);
    assert.deepEqual(event.metadata, { year: 2098, stored: false, operationKey: "calendar.settings.read" });
  });
});

test("admin holiday history read rechecks administrator role and appends a bounded audit event", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const history = await listAdminHolidayHistoryWithAuditDrizzle(ids.adminId, tx);
    assert.ok(Array.isArray(history.rules));
    assert.ok(Array.isArray(history.schedules));
    const [event] = await tx.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.adminId), eq(authAuditEvent.eventType, "ADMIN_HOLIDAY_HISTORY_LISTED"),
    ));
    assert.ok(event);
    assert.deepEqual(event.metadata, {
      ruleSetCount: history.rules.length,
      scheduleCount: history.schedules.length,
      operationKey: "calendar.admin.holidayhistory.get",
    });
    await assert.rejects(() => listAdminHolidayHistoryWithAuditDrizzle(ids.userId, tx), /CALENDAR_ADMIN_REQUIRED/);
  });
});


test("Calendar read operations append audit facts for empty result sets", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const actor = { sessionId: randomUUID(), deviceId: randomUUID() };
    const suffix = randomUUID();

    const personal = await listVisibleCustomFestivalsDrizzle(
      ids.userId, tx, "calendar.festivals.get", actor,
    );
    assert.equal(personal.items.length, 0);
    const [personalEvent] = await tx.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId),
      eq(authAuditEvent.eventType, "CUSTOM_FESTIVALS_LISTED"),
    ));
    assert.ok(personalEvent);
    assert.deepEqual(personalEvent.metadata, {
      itemCount: 0,
      audience: "PERSONAL_AND_PUBLIC",
      operationKey: "calendar.festivals.get",
    });
    assert.equal(personalEvent.sessionId, actor.sessionId);
    assert.equal(personalEvent.deviceId, actor.deviceId);

    const china = await listChinaFestivalsAdminWithAuditDrizzle(
      ids.adminId, 1, 10, `no-calendar-match-${suffix}`, tx, actor,
    );
    assert.equal(china.items.length, 0);
    assert.equal(china.total, 0);
    const [chinaEvent] = await tx.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.adminId),
      eq(authAuditEvent.eventType, "ADMIN_CHINA_FESTIVALS_LISTED"),
    ));
    assert.ok(chinaEvent);
    assert.deepEqual(chinaEvent.metadata, {
      itemCount: 0,
      page: 1,
      pageSize: 10,
      operationKey: "calendar.admin.chinafestivals.get",
    });
    assert.equal(chinaEvent.sessionId, actor.sessionId);
    assert.equal(chinaEvent.deviceId, actor.deviceId);

    const publicFestivals = await listPublicCustomFestivalsAdminWithAuditDrizzle(
      ids.adminId, 2199, 1, 10, `no-calendar-match-${suffix}`, tx, actor,
    );
    assert.equal(publicFestivals.items.length, 0);
    assert.equal(publicFestivals.total, 0);
    const [publicEvent] = await tx.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.adminId),
      eq(authAuditEvent.eventType, "CUSTOM_FESTIVALS_LISTED"),
    ));
    assert.ok(publicEvent);
    assert.deepEqual(publicEvent.metadata, {
      itemCount: 0,
      audience: "PUBLIC_ONLY",
      operationKey: "calendar.festivals.get",
    });
    assert.equal(publicEvent.sessionId, actor.sessionId);
    assert.equal(publicEvent.deviceId, actor.deviceId);

    const settings = await getCalendarSettingsWithAuditDrizzle(ids.otherUserId, 2100, tx, actor);
    assert.equal(settings.year, 2100);
    assert.equal((await tx.select().from(calendarSettings).where(eq(calendarSettings.userId, ids.otherUserId))).length, 0);
    const [settingsEvent] = await tx.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.otherUserId),
      eq(authAuditEvent.eventType, "CALENDAR_SETTINGS_ACCESSED"),
    ));
    assert.ok(settingsEvent);
    assert.deepEqual(settingsEvent.metadata, {
      year: 2100,
      stored: false,
      operationKey: "calendar.settings.read",
    });
    assert.equal(settingsEvent.sessionId, actor.sessionId);
    assert.equal(settingsEvent.deviceId, actor.deviceId);

    await tx.delete(statutoryRuleSet).where(eq(statutoryRuleSet.country, "CN"));
    await tx.delete(annualHolidaySchedule).where(eq(annualHolidaySchedule.country, "CN"));
    const holidayHistory = await listAdminHolidayHistoryWithAuditDrizzle(ids.adminId, tx, actor);
    assert.deepEqual(holidayHistory, { rules: [], schedules: [] });
    const [holidayHistoryEvent] = await tx.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.adminId),
      eq(authAuditEvent.eventType, "ADMIN_HOLIDAY_HISTORY_LISTED"),
    ));
    assert.ok(holidayHistoryEvent);
    assert.deepEqual(holidayHistoryEvent.metadata, {
      ruleSetCount: 0,
      scheduleCount: 0,
      operationKey: "calendar.admin.holidayhistory.get",
    });
    assert.equal(holidayHistoryEvent.sessionId, actor.sessionId);
    assert.equal(holidayHistoryEvent.deviceId, actor.deviceId);
  });
});

test("promoted administrators cannot read their former personal festivals", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const personal = await createCustomFestivalDrizzle(ids.userId, {
      name: "仅个人可见", startDate: "2098-05-10", endDate: "2098-05-10",
    }, tx);
    assert.equal(personal.scope, "PERSONAL");

    // Simulate a promotion completed before the visibility query starts.
    // The query must use the persisted role rather than a stale session snapshot.
    await tx.update(user).set({ role: "ADMIN" }).where(eq(user.id, ids.userId));
    const visible = await listVisibleCustomFestivalsDrizzle(ids.userId, tx);
    assert.equal(visible.role, "ADMIN");
    assert.equal(visible.items.some((item) => item.id === personal.id), false);
  });
});

test("custom festival ownership is enforced inside the mutation transaction", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const festival = await createCustomFestivalDrizzle(ids.userId, {
      name: "个人节日", startDate: "2098-06-01", endDate: "2098-06-01",
    }, tx);
    const result = await patchCustomFestivalDrizzle(ids.otherUserId, festival.id, { name: "越权修改" }, tx);
    assert.equal(result.kind, "not-found");
    assert.equal(await deleteCustomFestivalDrizzle(ids.otherUserId, festival.id, tx), false);
    const unchanged = await firstOrThrow(tx.select().from(customFestival).where(eq(customFestival.id, festival.id)));
    assert.equal(unchanged.name, "个人节日");
  });
});

test("custom festival scope is derived from the locked current database role", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    await tx.update(user).set({ role: "USER" }).where(eq(user.id, ids.adminId));
    const festival = await createCustomFestivalDrizzle(ids.adminId, {
      name: "角色降级后的节日", startDate: "2098-07-01", endDate: "2098-07-01",
    }, tx);
    assert.equal(festival.scope, "PERSONAL");
  });
});

test("calendar settings writes reject a missing logical user reference", integrationOptions, async () => {
  await withRollbackUsers(async (tx) => {
    await assert.rejects(() => upsertCalendarSettingsDrizzle(randomUUID(), {
      year: 2098, paperSize: "A4", orientation: "landscape", weekStart: "monday", lunarFormat: "short",
      showLunar: true, showSolarTerms: true, showFestivals: true, showChinaHolidays: true,
      showCustomFestivals: true, themeColor: "#6486a5",
    }, tx), /CALENDAR_USER_UNAVAILABLE/);
  });
});

test("calendar settings bootstrap applies defaults and preserves saved preferences on year change", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const created = await upsertCalendarSettingsDrizzle(ids.userId, { year: 2098 }, tx);
    assert.equal(created.paperSize, "A4"); assert.equal(created.orientation, "landscape");
    assert.equal(created.weekStart, "monday"); assert.equal(created.lunarFormat, "short");
    assert.equal(created.showLunar, true); assert.equal(created.themeColor, "#6486a5");
    const changed = await upsertCalendarSettingsDrizzle(ids.userId, { year: 2099, themeColor: "#123456", weekStart: "sunday" }, tx);
    assert.equal(changed.year, 2099); assert.equal(changed.themeColor, "#123456");
    assert.equal(changed.weekStart, "sunday"); assert.equal(changed.paperSize, "A4"); assert.equal(changed.showLunar, true);
    const stored = await tx.select().from(calendarSettings).where(eq(calendarSettings.userId, ids.userId));
    assert.equal(stored.length, 1); assert.equal(stored[0]?.year, 2099); assert.equal(stored[0]?.themeColor, "#123456");
  });
});

test("concurrent annual schedule imports serialize to one active version per country and year", integrationOptions, async () => {
  await withUsers(async (db, ids) => {
    const year = 2097;
    const results = await Promise.all([
      importAnnualScheduleDrizzle(drizzleDb, ids.adminId, annualDocument(year, "parallel-a"), "fixture-a"),
      importAnnualScheduleDrizzle(drizzleDb, ids.secondAdminId, annualDocument(year, "parallel-b"), "fixture-b"),
    ]);
    assert.equal(results.length, 2);
    const active = await db.select().from(annualHolidaySchedule).where(and(eq(annualHolidaySchedule.country, "CN"), eq(annualHolidaySchedule.year, year), eq(annualHolidaySchedule.isActive, true)));
    assert.equal(active.length, 1);
  });
});

test("concurrent statutory rule imports serialize updates to the effective timeline", integrationOptions, async () => {
  await withUsers(async (db, ids) => {
    const results = await Promise.all([
      importStatutoryRulesDrizzle(drizzleDb, ids.adminId, statutoryDocument("parallel-a"), "fixture-a"),
      importStatutoryRulesDrizzle(drizzleDb, ids.secondAdminId, statutoryDocument("parallel-b"), "fixture-b"),
    ]);
    assert.equal(results.length, 2);
    const active = await db.select().from(statutoryRuleSet).where(and(eq(statutoryRuleSet.country, "CN"), eq(statutoryRuleSet.isActive, true), eq(statutoryRuleSet.effectiveFrom, new Date("2098-01-01T00:00:00.000Z"))));
    assert.equal(active.length, 1);
  });
});


test("concurrent annual schedule activations serialize across different administrators", integrationOptions, async () => {
  await withUsers(async (db, ids) => {
    const year = 2095;
    const first = await importAnnualScheduleDrizzle(drizzleDb, ids.adminId, annualDocument(year, "activate-a"), "fixture-a");
    const second = await importAnnualScheduleDrizzle(drizzleDb, ids.secondAdminId, annualDocument(year, "activate-b"), "fixture-b");
    await Promise.all([
      setAnnualScheduleActiveDrizzle(drizzleDb, ids.adminId, first.id, true),
      setAnnualScheduleActiveDrizzle(drizzleDb, ids.secondAdminId, second.id, true),
    ]);
    const active = await db.select().from(annualHolidaySchedule).where(and(eq(annualHolidaySchedule.country, "CN"), eq(annualHolidaySchedule.year, year), eq(annualHolidaySchedule.isActive, true)));
    assert.equal(active.length, 1);
  });
});

test("concurrent statutory rule activations serialize across different administrators", integrationOptions, async () => {
  await withUsers(async (db, ids) => {
    const first = await importStatutoryRulesDrizzle(drizzleDb, ids.adminId, statutoryDocument("activate-a"), "fixture-a");
    const second = await importStatutoryRulesDrizzle(drizzleDb, ids.secondAdminId, statutoryDocument("activate-b"), "fixture-b");
    await Promise.all([
      setStatutoryRuleActiveDrizzle(drizzleDb, ids.adminId, first.id, true),
      setStatutoryRuleActiveDrizzle(drizzleDb, ids.secondAdminId, second.id, true),
    ]);
    const active = await db.select().from(statutoryRuleSet).where(and(eq(statutoryRuleSet.country, "CN"), eq(statutoryRuleSet.isActive, true), eq(statutoryRuleSet.effectiveFrom, new Date("2098-01-01T00:00:00.000Z"))));
    assert.equal(active.length, 1);
  });
});

test("ChinaFestival updates are restricted to CN records", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const suffix = randomUUID();
    const dateRule = { type: "solar-fixed", month: 1, day: 1, offsetDays: 0, durationDays: 1 };
    const [china] = await tx.insert(chinaFestival).values({ id: randomUUID(), country: "CN", key: `cn-${suffix}`, name: "中国记录", dateRule, dateRuleSchemaVersion: 1, updatedAt: new Date() }).returning();
    const [foreign] = await tx.insert(chinaFestival).values({ id: randomUUID(), country: "US", key: `us-${suffix}`, name: "境外记录", dateRule, dateRuleSchemaVersion: 1, updatedAt: new Date() }).returning();
    assert.ok(china); assert.ok(foreign);
    assert.equal(await patchChinaFestivalDrizzle(ids.adminId, foreign.id, { name: "越权修改" }, tx), null);
    assert.equal((await firstOrThrow(tx.select().from(chinaFestival).where(eq(chinaFestival.id, foreign.id)))).name, "境外记录");
    const updated = await patchChinaFestivalDrizzle(ids.adminId, china.id, { name: "中国记录已更新" }, tx);
    assert.equal(updated?.name, "中国记录已更新");
  });
});

test("ChinaFestival create, activation and deletion stay inside the domain service boundary", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const suffix = randomUUID();
    const dateRule = { type: "solar-fixed" as const, month: 1, day: 1, offsetDays: 0, durationDays: 1 };
    const created = await createChinaFestivalDrizzle(ids.adminId, { key: `service-${suffix.slice(0, 12)}`, name: "领域服务创建", dateRule, sortOrder: 10 }, tx);
    const [foreign] = await tx.insert(chinaFestival).values({ id: randomUUID(), country: "US", key: `foreign-${suffix.slice(0, 12)}`, name: "境外节日", dateRule, dateRuleSchemaVersion: 1, updatedAt: new Date() }).returning();
    assert.ok(foreign); assert.equal(created.country, "CN"); assert.equal(created.dateRuleSchemaVersion, 1);
    await assert.rejects(() => createChinaFestivalDrizzle(ids.userId, { key: `denied-${suffix.slice(0, 12)}`, name: "普通用户不得创建", dateRule, sortOrder: 0 }, tx), /CALENDAR_ADMIN_REQUIRED/);
    assert.equal(await setChinaFestivalActiveDrizzle(ids.adminId, foreign.id, false, tx), false);
    assert.equal(await deleteChinaFestivalDrizzle(ids.adminId, foreign.id, tx), false);
    const unchanged = await firstOrThrow(tx.select().from(chinaFestival).where(eq(chinaFestival.id, foreign.id)));
    assert.equal(unchanged.country, "US"); assert.equal(unchanged.isActive, true);
    assert.equal(await setChinaFestivalActiveDrizzle(ids.adminId, created.id, false, tx), true);
    assert.equal((await firstOrThrow(tx.select().from(chinaFestival).where(eq(chinaFestival.id, created.id)))).isActive, false);
    assert.equal(await deleteChinaFestivalDrizzle(ids.adminId, created.id, tx), true);
    assert.equal((await tx.select().from(chinaFestival).where(eq(chinaFestival.id, created.id)).limit(1))[0] ?? null, null);
  });
});

test("holiday version mutation services reject records outside the China scope", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const suffix = randomUUID().slice(0, 8); const year = 2093;
    const [annual] = await tx.insert(annualHolidaySchedule).values({ id: randomUUID(), country: "US", schemaVersion: 1, year, version: `foreign-${suffix}`, title: "境外年度安排", notice: { authority: "Test", documentNo: `FOREIGN-${suffix}`, issuedAt: "2093-01-01", sourceUrl: "https://example.com/foreign-schedule" }, holidayPeriods: [{ name: "Foreign Holiday", startDate: "2093-01-01", endDate: "2093-01-02" }], makeupWorkdays: [], sourceYaml: "foreign fixture", isActive: true, importedById: ids.adminId }).returning();
    const [statutory] = await tx.insert(statutoryRuleSet).values({ id: randomUUID(), country: "US", schemaVersion: 1, version: `foreign-${suffix}`, title: "境外法定规则", legalBasis: { authority: "Test", documentNo: `FOREIGN-${suffix}`, issuedAt: "2093-01-01", effectiveFrom: "2093-01-01", sourceUrl: "https://example.com/foreign-rules" }, effectiveFrom: new Date("2093-01-01T00:00:00.000Z"), effectiveTo: null, rules: [], sourceYaml: "foreign fixture", isActive: true, importedById: ids.adminId }).returning();
    assert.ok(annual); assert.ok(statutory);
    assert.equal(await setAnnualScheduleActiveDrizzle(tx, ids.adminId, annual.id, false), null);
    assert.equal(await setAnnualScheduleActiveDrizzle(tx, ids.adminId, annual.id, true), null);
    assert.equal(await deleteAnnualScheduleDrizzle(tx, ids.adminId, annual.id), false);
    assert.equal(await setStatutoryRuleActiveDrizzle(tx, ids.adminId, statutory.id, false), null);
    assert.equal(await setStatutoryRuleActiveDrizzle(tx, ids.adminId, statutory.id, true), null);
    assert.equal(await deleteStatutoryRuleSetDrizzle(tx, ids.adminId, statutory.id), false);
    const unchangedAnnual = await firstOrThrow(tx.select().from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, annual.id)));
    const unchangedStatutory = await firstOrThrow(tx.select().from(statutoryRuleSet).where(eq(statutoryRuleSet.id, statutory.id)));
    assert.equal(unchangedAnnual.country, "US"); assert.equal(unchangedAnnual.isActive, true);
    assert.equal(unchangedStatutory.country, "US"); assert.equal(unchangedStatutory.isActive, true);
  });
});

test("annual schedule and statutory rule not-found mutations append bounded failure audit events", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const actor = { sessionId: randomUUID(), deviceId: randomUUID() };
    const missingId = randomUUID();
    assert.equal(await setAnnualScheduleActiveDrizzle(tx, ids.adminId, missingId, true, actor), null);
    assert.equal(await deleteAnnualScheduleDrizzle(tx, ids.adminId, missingId, actor), false);
    assert.equal(await setStatutoryRuleActiveDrizzle(tx, ids.adminId, missingId, true, actor), null);
    assert.equal(await deleteStatutoryRuleSetDrizzle(tx, ids.adminId, missingId, actor), false);
    const events = await tx.select({ result: authAuditEvent.result, metadata: authAuditEvent.metadata, sessionId: authAuditEvent.sessionId, deviceId: authAuditEvent.deviceId })
      .from(authAuditEvent).where(and(eq(authAuditEvent.userId, ids.adminId), eq(authAuditEvent.eventType, "CALENDAR_OPERATION_REJECTED")));
    assert.equal(events.length, 4);
    assert.deepEqual(new Set(events.map((event) => (event.metadata as Record<string, unknown>)["operationKey"])), new Set(["calendar.admin.annualschedules.id.patch", "calendar.admin.annualschedules.id.delete", "calendar.admin.holidayrules.id.patch", "calendar.admin.holidayrules.id.delete"]));
    for (const event of events) {
      const metadata = event.metadata as Record<string, unknown>;
      assert.equal(event.result, "FAILURE");
      assert.equal(metadata["reasonCode"], "TARGET_NOT_FOUND");
      assert.ok(["ANNUAL_SCHEDULE", "STATUTORY_RULE_SET"].includes(String(metadata["resourceType"])));
      assert.equal(Object.hasOwn(metadata, "resourceId"), false);
      assert.equal(event.sessionId, actor.sessionId);
      assert.equal(event.deviceId, actor.deviceId);
    }
  });
});

test("calendar rejected-operation audit failure fails closed for version mutations", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    await installAuditFailureTrigger(tx, { userId: ids.adminId, eventType: "CALENDAR_OPERATION_REJECTED", message: "injected rejected-operation audit failure" });
    await assert.rejects(() => deleteAnnualScheduleDrizzle(tx, ids.adminId, randomUUID()), (error: unknown) => hasNestedErrorMessage(error, "injected rejected-operation audit failure"));
  });
});
test("ChinaFestival JSON data fails closed for unknown schema versions and malformed version 1 values", integrationOptions, async () => {
  await withRollbackTransaction(testDb, async (tx) => {
    const unknownKey = `schema-unknown-${randomUUID()}`; const malformedKey = `schema-malformed-${randomUUID()}`;
    const [unknown] = await tx.insert(chinaFestival).values({ id: randomUUID(), country: "CN", key: unknownKey, name: "未知版本", dateRule: { type: "solar-fixed", month: 1, day: 1, offsetDays: 0, durationDays: 1 }, dateRuleSchemaVersion: 99, updatedAt: new Date() }).returning();
    assert.ok(unknown);
    assert.throws(() => parseChinaFestivalDateRule(unknown.dateRule, unknown.dateRuleSchemaVersion), /UNSUPPORTED_CHINA_FESTIVAL_DATE_RULE_SCHEMA/);
    const [malformed] = await tx.insert(chinaFestival).values({ id: randomUUID(), country: "CN", key: malformedKey, name: "无效规则", dateRule: { type: "solar-fixed", month: 13, day: 1, offsetDays: 0, durationDays: 1 }, dateRuleSchemaVersion: 1, updatedAt: new Date() }).returning();
    assert.ok(malformed); assert.throws(() => parseChinaFestivalDateRule(malformed.dateRule, malformed.dateRuleSchemaVersion));
  });
});

test("non-administrators cannot import annual schedules even when invoking the domain service directly", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    await assert.rejects(() => importAnnualScheduleDrizzle(tx, ids.userId, annualDocument(2096, "unauthorized"), "fixture"), /CALENDAR_ADMIN_REQUIRED/);
    assert.equal((await tx.select({ id: annualHolidaySchedule.id }).from(annualHolidaySchedule).where(and(eq(annualHolidaySchedule.year, 2096), eq(annualHolidaySchedule.version, "unauthorized")))).length, 0);
  });
});

test("all calendar version mutations recheck administrator role inside the domain service", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const suffix = randomUUID().slice(0, 8);
    const annual = await importAnnualScheduleDrizzle(tx, ids.adminId, annualDocument(2094, `admin-boundary-${suffix}`), "admin-boundary-annual");
    const statutory = await importStatutoryRulesDrizzle(tx, ids.adminId, statutoryDocument(`admin-boundary-${suffix}`), "admin-boundary-statutory");
    await assert.rejects(() => importStatutoryRulesDrizzle(tx, ids.userId, statutoryDocument(`unauthorized-${suffix}`), "unauthorized"), /CALENDAR_ADMIN_REQUIRED/);
    await assert.rejects(() => setAnnualScheduleActiveDrizzle(tx, ids.userId, annual.id, false), /CALENDAR_ADMIN_REQUIRED/);
    await assert.rejects(() => setStatutoryRuleActiveDrizzle(tx, ids.userId, statutory.id, false), /CALENDAR_ADMIN_REQUIRED/);
    await assert.rejects(() => deleteAnnualScheduleDrizzle(tx, ids.userId, annual.id), /CALENDAR_ADMIN_REQUIRED/);
    await assert.rejects(() => deleteStatutoryRuleSetDrizzle(tx, ids.userId, statutory.id), /CALENDAR_ADMIN_REQUIRED/);
    assert.ok((await tx.select().from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, annual.id)).limit(1))[0]);
    assert.ok((await tx.select().from(statutoryRuleSet).where(eq(statutoryRuleSet.id, statutory.id)).limit(1))[0]);
    assert.equal((await tx.select({ id: annualHolidaySchedule.id }).from(annualHolidaySchedule).where(and(eq(annualHolidaySchedule.id, annual.id), eq(annualHolidaySchedule.isActive, true)))).length, 1);
    assert.equal((await tx.select({ id: statutoryRuleSet.id }).from(statutoryRuleSet).where(and(eq(statutoryRuleSet.id, statutory.id), eq(statutoryRuleSet.isActive, true)))).length, 1);
  });
});


test("calendar and administrator mutations append audit facts in the same transaction", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const userAuditActor = { sessionId: randomUUID(), deviceId: randomUUID() };
    const adminAuditActor = { sessionId: randomUUID(), deviceId: randomUUID() };
    await upsertCalendarSettingsDrizzle(ids.userId, { year: 2098 }, tx, userAuditActor);
    const custom = await createCustomFestivalDrizzle(ids.userId, {
      name: "审计个人节日", startDate: "2098-05-01", endDate: "2098-05-01",
    }, tx, userAuditActor);
    await patchCustomFestivalDrizzle(ids.userId, custom.id, { name: "审计个人节日更新" }, tx, userAuditActor);
    assert.equal(await deleteCustomFestivalDrizzle(ids.userId, custom.id, tx, userAuditActor), true);

    const china = await createChinaFestivalDrizzle(ids.adminId, {
      key: "audit-test-festival", name: "审计测试节日",
      dateRule: { type: "solar-fixed", month: 5, day: 1, offsetDays: 0, durationDays: 1 },
      sortOrder: 999,
    }, tx, adminAuditActor);
    await patchChinaFestivalDrizzle(ids.adminId, china.id, { name: "审计测试节日更新" }, tx, adminAuditActor);
    assert.equal(await setChinaFestivalActiveDrizzle(ids.adminId, china.id, false, tx, adminAuditActor), true);
    assert.equal(await setChinaFestivalActiveDrizzle(ids.adminId, china.id, true, tx, adminAuditActor), true);
    assert.equal(await deleteChinaFestivalDrizzle(ids.adminId, china.id, tx, adminAuditActor), true);

    const annual = await importAnnualScheduleDrizzle(tx, ids.adminId, annualDocument(2096, "audit-annual"), "test-fixture", adminAuditActor);
    assert.ok(await setAnnualScheduleActiveDrizzle(tx, ids.adminId, annual.id, false, adminAuditActor));
    assert.ok(await setAnnualScheduleActiveDrizzle(tx, ids.adminId, annual.id, true, adminAuditActor));
    assert.equal(await deleteAnnualScheduleDrizzle(tx, ids.adminId, annual.id, adminAuditActor), true);

    const statutory = await importStatutoryRulesDrizzle(tx, ids.adminId, statutoryDocument("audit-statutory"), "test-fixture", adminAuditActor);
    assert.ok(await setStatutoryRuleActiveDrizzle(tx, ids.adminId, statutory.id, false, adminAuditActor));
    assert.ok(await setStatutoryRuleActiveDrizzle(tx, ids.adminId, statutory.id, true, adminAuditActor));
    assert.equal(await deleteStatutoryRuleSetDrizzle(tx, ids.adminId, statutory.id, adminAuditActor), true);

    const rows = await tx.select({ eventType: authAuditEvent.eventType, metadata: authAuditEvent.metadata, sessionId: authAuditEvent.sessionId, deviceId: authAuditEvent.deviceId })
      .from(authAuditEvent).where(inArray(authAuditEvent.userId, [ids.userId, ids.adminId]));
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.eventType, (counts.get(row.eventType) ?? 0) + 1);
    const settingsAudit = rows.find((row) => row.eventType === "CALENDAR_SETTINGS_SAVED");
    assert.equal((settingsAudit?.metadata as Record<string, unknown> | null)?.["operationKey"], "calendar.settings.patch");
    for (const row of rows.filter((event) => ["CALENDAR_SETTINGS_SAVED", "CUSTOM_FESTIVAL_CREATED", "CUSTOM_FESTIVAL_UPDATED", "CUSTOM_FESTIVAL_DELETED"].includes(event.eventType))) {
      assert.equal(row.sessionId, userAuditActor.sessionId);
      assert.equal(row.deviceId, userAuditActor.deviceId);
    }
    for (const row of rows.filter((event) => ["CHINA_FESTIVAL_CREATED", "CHINA_FESTIVAL_UPDATED", "CHINA_FESTIVAL_DEACTIVATED", "CHINA_FESTIVAL_ACTIVATED", "CHINA_FESTIVAL_DELETED", "ANNUAL_SCHEDULE_IMPORTED", "ANNUAL_SCHEDULE_DEACTIVATED", "ANNUAL_SCHEDULE_ACTIVATED", "ANNUAL_SCHEDULE_DELETED", "STATUTORY_RULE_SET_IMPORTED", "STATUTORY_RULE_SET_DEACTIVATED", "STATUTORY_RULE_SET_ACTIVATED", "STATUTORY_RULE_SET_DELETED"].includes(event.eventType))) {
      assert.equal(row.sessionId, adminAuditActor.sessionId);
      assert.equal(row.deviceId, adminAuditActor.deviceId);
    }
    for (const eventType of [
      "CALENDAR_SETTINGS_SAVED",
      "CUSTOM_FESTIVAL_CREATED", "CUSTOM_FESTIVAL_UPDATED", "CUSTOM_FESTIVAL_DELETED",
      "CHINA_FESTIVAL_CREATED", "CHINA_FESTIVAL_UPDATED", "CHINA_FESTIVAL_DEACTIVATED", "CHINA_FESTIVAL_ACTIVATED", "CHINA_FESTIVAL_DELETED",
      "ANNUAL_SCHEDULE_IMPORTED", "ANNUAL_SCHEDULE_DEACTIVATED", "ANNUAL_SCHEDULE_ACTIVATED", "ANNUAL_SCHEDULE_DELETED",
      "STATUTORY_RULE_SET_IMPORTED", "STATUTORY_RULE_SET_DEACTIVATED", "STATUTORY_RULE_SET_ACTIVATED", "STATUTORY_RULE_SET_DELETED",
    ]) assert.equal(counts.get(eventType), 1, `expected exactly one ${eventType} event`);
  });
});


test("sensitive Calendar Server Component reads fail closed when their audit append fails", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    const cases = [
      {
        userId: ids.userId,
        eventType: "CALENDAR_SETTINGS_ACCESSED",
        message: "injected settings read audit failure",
        run: () => getCalendarSettingsWithAuditDrizzle(ids.userId, 2098, tx),
      },
      {
        userId: ids.userId,
        eventType: "CUSTOM_FESTIVALS_LISTED",
        message: "injected personal festival read audit failure",
        run: () => listVisibleCustomFestivalsDrizzle(ids.userId, tx, "calendar.festivals.get"),
      },
      {
        userId: ids.adminId,
        eventType: "CUSTOM_FESTIVALS_LISTED",
        message: "injected admin festival read audit failure",
        run: () => listPublicCustomFestivalsAdminWithAuditDrizzle(ids.adminId, 2098, 1, 10, "", tx),
      },
      {
        userId: ids.adminId,
        eventType: "ADMIN_CHINA_FESTIVALS_LISTED",
        message: "injected ChinaFestival read audit failure",
        run: () => listChinaFestivalsAdminWithAuditDrizzle(ids.adminId, 1, 10, "", tx),
      },
      {
        userId: ids.adminId,
        eventType: "ADMIN_HOLIDAY_HISTORY_LISTED",
        message: "injected holiday history read audit failure",
        run: () => listAdminHolidayHistoryWithAuditDrizzle(ids.adminId, tx),
      },
    ] as const;

    for (const entry of cases) {
      await installAuditFailureTrigger(tx, {
        userId: entry.userId,
        eventType: entry.eventType,
        message: entry.message,
      });
      await assert.rejects(entry.run, (error: unknown) => hasNestedErrorMessage(error, entry.message));
      assert.equal((await tx.select().from(authAuditEvent).where(and(
        eq(authAuditEvent.userId, entry.userId),
        eq(authAuditEvent.eventType, entry.eventType),
      ))).length, 0, `failed read must not leave an audit event: ${entry.eventType}`);
    }
  });
});

test("calendar mutation rolls back when its audit event cannot be appended", integrationOptions, async () => {
  await withRollbackUsers(async (tx, ids) => {
    await installAuditFailureTrigger(tx, {
      userId: ids.userId,
      eventType: "CUSTOM_FESTIVAL_CREATED",
      message: "injected calendar audit persistence failure",
    });
    await assert.rejects(
      createCustomFestivalDrizzle(ids.userId, {
        name: "不应创建", startDate: "2098-05-01", endDate: "2098-05-01",
      }, tx),
      (error: unknown) => hasNestedErrorMessage(error, "injected calendar audit persistence failure"),
    );
    assert.equal((await tx.select().from(customFestival).where(eq(customFestival.userId, ids.userId))).length, 0);
    assert.equal((await tx.select().from(authAuditEvent).where(and(
      eq(authAuditEvent.userId, ids.userId), eq(authAuditEvent.eventType, "CUSTOM_FESTIVAL_CREATED"),
    ))).length, 0);
  });
});
