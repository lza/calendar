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
  patchChinaFestival as patchChinaFestivalDrizzle,
  patchCustomFestival as patchCustomFestivalDrizzle,
  setChinaFestivalActive as setChinaFestivalActiveDrizzle,
  upsertCalendarSettings as upsertCalendarSettingsDrizzle,
} from "../lib/calendar-drizzle";
import type { AnnualScheduleDocument, StatutoryRulesDocument } from "../lib/schemas/holiday-import";
import { parseChinaFestivalDateRule } from "../lib/schemas/china-festival";
import { db as drizzleDb } from "../lib/db/client";
import { annualHolidaySchedule, calendarSettings, chinaFestival, customFestival, statutoryRuleSet, user } from "../lib/db/schema";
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
    await deleteUserFixtures(undefined, [ids.adminId, ids.secondAdminId, ids.userId, ids.otherUserId]);
  }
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
  await withUsers(async (db, ids) => {
    const festival = await createCustomFestivalDrizzle(ids.adminId, {
      name: "全站节日",
      startDate: "2098-05-01",
      endDate: "2098-05-01",
    });
    assert.equal(festival.scope, "PUBLIC");

    await db.update(user).set({ role: "USER" }).where(eq(user.id, ids.adminId));
    const visible = await listVisibleCustomFestivalsDrizzle(ids.userId);
    assert.ok(visible.some((item) => item.id === festival.id));
  });
});

test("custom festival ownership is enforced inside the mutation transaction", integrationOptions, async () => {
  await withUsers(async (db, ids) => {
    const festival = await createCustomFestivalDrizzle(ids.userId, {
      name: "个人节日",
      startDate: "2098-06-01",
      endDate: "2098-06-01",
    });
    const result = await patchCustomFestivalDrizzle(ids.otherUserId, festival.id, { name: "越权修改" });
    assert.equal(result.kind, "not-found");
    assert.equal(await deleteCustomFestivalDrizzle(ids.otherUserId, festival.id), false);
    const unchanged = await firstOrThrow(db.select().from(customFestival).where(eq(customFestival.id, festival.id)));
    assert.equal(unchanged.name, "个人节日");
  });
});

test("custom festival scope is derived from the locked current database role", integrationOptions, async () => {
  await withUsers(async (db, ids) => {
    await db.update(user).set({ role: "USER" }).where(eq(user.id, ids.adminId));
    const festival = await createCustomFestivalDrizzle(ids.adminId, {
      name: "角色降级后的节日",
      startDate: "2098-07-01",
      endDate: "2098-07-01",
    });
    assert.equal(festival.scope, "PERSONAL");
  });
});

test("calendar settings writes reject a missing logical user reference", integrationOptions, async () => {
  await withUsers(async (db) => {
    await assert.rejects(
      () => upsertCalendarSettingsDrizzle(randomUUID(), {
        year: 2098,
        paperSize: "A4",
        orientation: "landscape",
        weekStart: "monday",
        lunarFormat: "short",
        showLunar: true,
        showSolarTerms: true,
        showFestivals: true,
        showChinaHolidays: true,
        showCustomFestivals: true,
        themeColor: "#6486a5",
      }),
      /CALENDAR_USER_UNAVAILABLE/,
    );
  });
});

test("calendar settings bootstrap applies defaults and preserves saved preferences on year change", integrationOptions, async () => {
  await withUsers(async (db, ids) => {
    const created = await upsertCalendarSettingsDrizzle(ids.userId, { year: 2098 });
    assert.equal(created.paperSize, "A4");
    assert.equal(created.orientation, "landscape");
    assert.equal(created.weekStart, "monday");
    assert.equal(created.lunarFormat, "short");
    assert.equal(created.showLunar, true);
    assert.equal(created.themeColor, "#6486a5");
    const changed = await upsertCalendarSettingsDrizzle(ids.userId, { year: 2099, themeColor: "#123456", weekStart: "sunday" });
    assert.equal(changed.year, 2099);
    assert.equal(changed.themeColor, "#123456");
    assert.equal(changed.weekStart, "sunday");
    assert.equal(changed.paperSize, "A4");
    assert.equal(changed.showLunar, true);
    const stored = await db.select().from(calendarSettings).where(eq(calendarSettings.userId, ids.userId));
    assert.equal(stored.length, 1);
    assert.equal(stored[0]?.year, 2099);
    assert.equal(stored[0]?.themeColor, "#123456");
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
  await withUsers(async (db, ids) => {
    const suffix = randomUUID();
    const dateRule = {
      type: "solar-fixed",
      month: 1,
      day: 1,
      offsetDays: 0,
      durationDays: 1,
    };
    const [china] = await db.insert(chinaFestival).values({ id: randomUUID(), country: "CN", key: `cn-${suffix}`, name: "中国记录", dateRule, dateRuleSchemaVersion: 1, updatedAt: new Date() }).returning();
    assert.ok(china);
    const [foreign] = await db.insert(chinaFestival).values({ id: randomUUID(), country: "US", key: `us-${suffix}`, name: "境外记录", dateRule, dateRuleSchemaVersion: 1, updatedAt: new Date() }).returning();
    assert.ok(foreign);
    try {
      const rejected = await patchChinaFestivalDrizzle(ids.adminId, foreign.id, { name: "越权修改" });
      assert.equal(rejected, null);
      assert.equal(
        (await firstOrThrow(db.select().from(chinaFestival).where(eq(chinaFestival.id, foreign.id)))).name,
        "境外记录",
      );

      const updated = await patchChinaFestivalDrizzle(ids.adminId, china.id, { name: "中国记录已更新" });
      assert.equal(updated?.name, "中国记录已更新");
    } finally {
      await db.delete(chinaFestival).where(inArray(chinaFestival.id, [china.id, foreign.id]));
    }
  });
});

test("ChinaFestival create, activation and deletion stay inside the domain service boundary", integrationOptions, async () => {
  await withUsers(async (db, ids) => {
    const suffix = randomUUID();
    const dateRule = { type: "solar-fixed" as const, month: 1, day: 1, offsetDays: 0, durationDays: 1 };
    const created = await createChinaFestivalDrizzle(ids.adminId, {
      key: `service-${suffix.slice(0, 12)}`,
      name: "领域服务创建",
      dateRule,
      sortOrder: 10,
    });
    const [foreign] = await db.insert(chinaFestival).values({ id: randomUUID(), country: "US", key: `foreign-${suffix.slice(0, 12)}`, name: "境外节日", dateRule, dateRuleSchemaVersion: 1, updatedAt: new Date() }).returning();
    assert.ok(foreign);

    try {
      assert.equal(created.country, "CN");
      assert.equal(created.dateRuleSchemaVersion, 1);
      await assert.rejects(
        () => createChinaFestivalDrizzle(ids.userId, {
          key: `denied-${suffix.slice(0, 12)}`,
          name: "普通用户不得创建",
          dateRule,
          sortOrder: 0,
        }),
        /CALENDAR_ADMIN_REQUIRED/,
      );

      assert.equal(await setChinaFestivalActiveDrizzle(ids.adminId, foreign.id, false), false);
      assert.equal(await deleteChinaFestivalDrizzle(ids.adminId, foreign.id), false);
      const unchanged = await firstOrThrow(db.select().from(chinaFestival).where(eq(chinaFestival.id, foreign.id)));
      assert.equal(unchanged.country, "US");
      assert.equal(unchanged.isActive, true);

      assert.equal(await setChinaFestivalActiveDrizzle(ids.adminId, created.id, false), true);
      assert.equal((await firstOrThrow(db.select().from(chinaFestival).where(eq(chinaFestival.id, created.id)))).isActive, false);
      assert.equal(await deleteChinaFestivalDrizzle(ids.adminId, created.id), true);
      assert.equal((await db.select().from(chinaFestival).where(eq(chinaFestival.id, created.id)).limit(1))[0] ?? null, null);
    } finally {
      await db.delete(chinaFestival).where(inArray(chinaFestival.id, [created.id, foreign.id]));
    }
  });
});

test("holiday version mutation services reject records outside the China scope", integrationOptions, async () => {
  await withUsers(async (db, ids) => {
    const suffix = randomUUID().slice(0, 8);
    const year = 2093;
    const [annual] = await db.insert(annualHolidaySchedule).values({
      id: randomUUID(), country: "US", schemaVersion: 1, year, version: `foreign-${suffix}`,
      title: "境外年度安排",
      notice: { authority: "Test", documentNo: `FOREIGN-${suffix}`, issuedAt: "2093-01-01", sourceUrl: "https://example.com/foreign-schedule" },
      holidayPeriods: [{ name: "Foreign Holiday", startDate: "2093-01-01", endDate: "2093-01-02" }],
      makeupWorkdays: [], sourceYaml: "foreign fixture", isActive: true, importedById: ids.adminId,
    }).returning();
    assert.ok(annual);
    const [statutory] = await db.insert(statutoryRuleSet).values({
      id: randomUUID(), country: "US", schemaVersion: 1, version: `foreign-${suffix}`, title: "境外法定规则",
      legalBasis: { authority: "Test", documentNo: `FOREIGN-${suffix}`, issuedAt: "2093-01-01", effectiveFrom: "2093-01-01", sourceUrl: "https://example.com/foreign-rules" },
      effectiveFrom: new Date("2093-01-01T00:00:00.000Z"), effectiveTo: null, rules: [],
      sourceYaml: "foreign fixture", isActive: true, importedById: ids.adminId,
    }).returning();
    assert.ok(statutory);

    try {
      assert.equal(await setAnnualScheduleActiveDrizzle(drizzleDb, ids.adminId, annual.id, false), null);
      assert.equal(await setAnnualScheduleActiveDrizzle(drizzleDb, ids.adminId, annual.id, true), null);
      assert.equal(await deleteAnnualScheduleDrizzle(drizzleDb, ids.adminId, annual.id), false);

      assert.equal(await setStatutoryRuleActiveDrizzle(drizzleDb, ids.adminId, statutory.id, false), null);
      assert.equal(await setStatutoryRuleActiveDrizzle(drizzleDb, ids.adminId, statutory.id, true), null);
      assert.equal(await deleteStatutoryRuleSetDrizzle(drizzleDb, ids.adminId, statutory.id), false);

      const unchangedAnnual = await firstOrThrow(db.select().from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, annual.id)));
      const unchangedStatutory = await firstOrThrow(db.select().from(statutoryRuleSet).where(eq(statutoryRuleSet.id, statutory.id)));
      assert.equal(unchangedAnnual.country, "US");
      assert.equal(unchangedAnnual.isActive, true);
      assert.equal(unchangedStatutory.country, "US");
      assert.equal(unchangedStatutory.isActive, true);
    } finally {
      await db.delete(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, annual.id));
      await db.delete(statutoryRuleSet).where(eq(statutoryRuleSet.id, statutory.id));
    }
  });
});

test("ChinaFestival JSON data fails closed for unknown schema versions and malformed version 1 values", integrationOptions, async () => {
  await withUsers(async (db) => {
    const unknownKey = `schema-unknown-${randomUUID()}`;
    const malformedKey = `schema-malformed-${randomUUID()}`;
    try {
      const [unknown] = await db.insert(chinaFestival).values({ id: randomUUID(), country: "CN", key: unknownKey, name: "未知版本", dateRule: { type: "solar-fixed", month: 1, day: 1, offsetDays: 0, durationDays: 1 }, dateRuleSchemaVersion: 99, updatedAt: new Date() }).returning();
      assert.ok(unknown);
      assert.throws(
        () => parseChinaFestivalDateRule(unknown.dateRule, unknown.dateRuleSchemaVersion),
        /UNSUPPORTED_CHINA_FESTIVAL_DATE_RULE_SCHEMA/,
      );

      const [malformed] = await db.insert(chinaFestival).values({ id: randomUUID(), country: "CN", key: malformedKey, name: "无效规则", dateRule: { type: "solar-fixed", month: 13, day: 1, offsetDays: 0, durationDays: 1 }, dateRuleSchemaVersion: 1, updatedAt: new Date() }).returning();
      assert.ok(malformed);
      assert.throws(() => parseChinaFestivalDateRule(malformed.dateRule, malformed.dateRuleSchemaVersion));
    } finally {
      await db.delete(chinaFestival).where(and(eq(chinaFestival.country, "CN"), inArray(chinaFestival.key, [unknownKey, malformedKey])));
    }
  });
});

test("non-administrators cannot import annual schedules even when invoking the domain service directly", integrationOptions, async () => {
  await withUsers(async (db, ids) => {
    await assert.rejects(
      () => importAnnualScheduleDrizzle(drizzleDb, ids.userId, annualDocument(2096, "unauthorized"), "fixture"),
      /CALENDAR_ADMIN_REQUIRED/,
    );
    assert.equal((await db.select({ id: annualHolidaySchedule.id }).from(annualHolidaySchedule).where(and(eq(annualHolidaySchedule.year, 2096), eq(annualHolidaySchedule.version, "unauthorized")))).length, 0);
  });
});


test("all calendar version mutations recheck administrator role inside the domain service", integrationOptions, async () => {
  await withUsers(async (db, ids) => {
    const suffix = randomUUID().slice(0, 8);
    const annual = await importAnnualScheduleDrizzle(
      drizzleDb,
      ids.adminId,
      annualDocument(2094, `admin-boundary-${suffix}`),
      "admin-boundary-annual",
    );
    const statutory = await importStatutoryRulesDrizzle(
      drizzleDb,
      ids.adminId,
      statutoryDocument(`admin-boundary-${suffix}`),
      "admin-boundary-statutory",
    );

    await assert.rejects(
      () => importStatutoryRulesDrizzle(
        drizzleDb,
        ids.userId,
        statutoryDocument(`unauthorized-${suffix}`),
        "unauthorized",
      ),
      /CALENDAR_ADMIN_REQUIRED/,
    );
    await assert.rejects(
      () => setAnnualScheduleActiveDrizzle(drizzleDb, ids.userId, annual.id, false),
      /CALENDAR_ADMIN_REQUIRED/,
    );
    await assert.rejects(
      () => setStatutoryRuleActiveDrizzle(drizzleDb, ids.userId, statutory.id, false),
      /CALENDAR_ADMIN_REQUIRED/,
    );
    await assert.rejects(
      () => deleteAnnualScheduleDrizzle(drizzleDb, ids.userId, annual.id),
      /CALENDAR_ADMIN_REQUIRED/,
    );
    await assert.rejects(
      () => deleteStatutoryRuleSetDrizzle(drizzleDb, ids.userId, statutory.id),
      /CALENDAR_ADMIN_REQUIRED/,
    );

    assert.ok((await db.select().from(annualHolidaySchedule).where(eq(annualHolidaySchedule.id, annual.id)).limit(1))[0]);
    assert.ok((await db.select().from(statutoryRuleSet).where(eq(statutoryRuleSet.id, statutory.id)).limit(1))[0]);
    assert.equal(
      (await db.select({ id: annualHolidaySchedule.id }).from(annualHolidaySchedule).where(and(eq(annualHolidaySchedule.id, annual.id), eq(annualHolidaySchedule.isActive, true)))).length,
      1,
    );
    assert.equal(
      (await db.select({ id: statutoryRuleSet.id }).from(statutoryRuleSet).where(and(eq(statutoryRuleSet.id, statutory.id), eq(statutoryRuleSet.isActive, true)))).length,
      1,
    );
  });
});
