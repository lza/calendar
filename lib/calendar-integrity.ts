import { PrismaClient, type Prisma } from "@/app/generated/prisma/client";
import { customFestivalInputSchema, type CalendarSettingsInput, type CustomFestivalInput } from "@/lib/schemas/calendar";
import type { ChinaFestivalInput } from "@/lib/schemas/china-festival";
import type { AnnualScheduleDocument, StatutoryRulesDocument } from "@/lib/schemas/holiday-import";



async function lockUser(tx: Prisma.TransactionClient, userId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string; role: "USER" | "ADMIN" }>>`
    SELECT "id", "role" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE
  `;
  return rows[0] ?? null;
}

async function lockAdmin(tx: Prisma.TransactionClient, userId: string) {
  const user = await lockUser(tx, userId);
  if (user?.role !== "ADMIN") throw new Error("CALENDAR_ADMIN_REQUIRED");
}

export async function patchChinaFestival(
  db: PrismaClient,
  userId: string,
  festivalId: string,
  patch: Partial<ChinaFestivalInput>,
) {
  return db.$transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const result = await tx.chinaFestival.updateMany({
      where: { id: festivalId, country: "CN" },
      data: {
        ...(patch.key !== undefined ? { key: patch.key } : {}),
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.dateRule !== undefined ? { dateRule: patch.dateRule, dateRuleSchemaVersion: 1 } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
      },
    });
    if (result.count !== 1) return null;
    return tx.chinaFestival.findFirst({ where: { id: festivalId, country: "CN" } });
  });
}

export async function createChinaFestival(
  db: PrismaClient,
  userId: string,
  input: ChinaFestivalInput,
) {
  return db.$transaction(async (tx) => {
    await lockAdmin(tx, userId);
    return tx.chinaFestival.create({
      data: {
        country: "CN",
        key: input.key,
        name: input.name,
        dateRule: input.dateRule,
        dateRuleSchemaVersion: 1,
        ...(input.description !== undefined ? { description: input.description } : {}),
        sortOrder: input.sortOrder,
      },
    });
  });
}

export async function setChinaFestivalActive(
  db: PrismaClient,
  userId: string,
  festivalId: string,
  isActive: boolean,
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const result = await tx.chinaFestival.updateMany({
      where: { id: festivalId, country: "CN" },
      data: { isActive },
    });
    return result.count === 1;
  });
}

export async function deleteChinaFestival(
  db: PrismaClient,
  userId: string,
  festivalId: string,
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const result = await tx.chinaFestival.deleteMany({
      where: { id: festivalId, country: "CN" },
    });
    return result.count === 1;
  });
}

async function lockVersionKey(tx: Prisma.TransactionClient, key: string) {
  const rows = await tx.$queryRaw<Array<{ lockResult: string }>>`
    SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text AS "lockResult"
  `;
  if (rows.length !== 1) throw new Error("CALENDAR_VERSION_LOCK_FAILED");
}

export async function upsertCalendarSettings(
  db: PrismaClient,
  userId: string,
  input: Pick<CalendarSettingsInput, "year"> & Partial<CalendarSettingsInput>,
) {
  return db.$transaction(async (tx) => {
    if (!await lockUser(tx, userId)) throw new Error("CALENDAR_USER_UNAVAILABLE");
    return tx.calendarSettings.upsert({
      where: { userId },
      create: { userId, ...input },
      update: input,
    });
  });
}

export async function createCustomFestival(
  db: PrismaClient,
  userId: string,
  input: CustomFestivalInput,
) {
  return db.$transaction(async (tx) => {
    const user = await lockUser(tx, userId);
    if (!user) throw new Error("CALENDAR_USER_UNAVAILABLE");
    return tx.customFestival.create({
      data: {
        userId,
        name: input.name,
        startDate: new Date(`${input.startDate}T00:00:00.000Z`),
        endDate: new Date(`${input.endDate}T00:00:00.000Z`),
        scope: user.role === "ADMIN" ? "PUBLIC" : "PERSONAL",
      },
    });
  });
}

export async function patchCustomFestival(
  db: PrismaClient,
  userId: string,
  festivalId: string,
  patch: Partial<CustomFestivalInput>,
) {
  return db.$transaction(async (tx) => {
    const user = await lockUser(tx, userId);
    if (!user) return { kind: "not-found" as const };
    await tx.$queryRaw`SELECT "id" FROM "CustomFestival" WHERE "id" = ${festivalId}::uuid FOR UPDATE`;
    const where = user.role === "ADMIN"
      ? { id: festivalId, scope: "PUBLIC" as const }
      : { id: festivalId, userId, scope: "PERSONAL" as const };
    const existing = await tx.customFestival.findFirst({ where });
    if (!existing) return { kind: "not-found" as const };
    const merged = customFestivalInputSchema.safeParse({
      name: patch.name ?? existing.name,
      startDate: patch.startDate ?? existing.startDate.toISOString().slice(0, 10),
      endDate: patch.endDate ?? existing.endDate.toISOString().slice(0, 10),
    });
    if (!merged.success) return { kind: "invalid" as const, issues: merged.error.issues };
    const updated = await tx.customFestival.update({
      where: { id: existing.id },
      data: {
        name: merged.data.name,
        startDate: new Date(`${merged.data.startDate}T00:00:00.000Z`),
        endDate: new Date(`${merged.data.endDate}T00:00:00.000Z`),
      },
    });
    return { kind: "updated" as const, row: updated };
  });
}

export async function deleteCustomFestival(
  db: PrismaClient,
  userId: string,
  festivalId: string,
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const user = await lockUser(tx, userId);
    if (!user) return false;
    await tx.$queryRaw`SELECT "id" FROM "CustomFestival" WHERE "id" = ${festivalId}::uuid FOR UPDATE`;
    const where = user.role === "ADMIN"
      ? { id: festivalId, scope: "PUBLIC" as const }
      : { id: festivalId, userId, scope: "PERSONAL" as const };
    const result = await tx.customFestival.deleteMany({ where });
    return result.count === 1;
  });
}

export async function listVisibleCustomFestivals(
  db: PrismaClient,
  userId: string,
  role: "USER" | "ADMIN" = "USER",
) {
  return db.customFestival.findMany({
    where: role === "ADMIN"
      ? { scope: "PUBLIC" }
      : {
          OR: [
            { userId, scope: "PERSONAL" },
            { scope: "PUBLIC" },
          ],
        },
    orderBy: [{ startDate: "asc" }, { name: "asc" }],
  });
}

export async function importAnnualSchedule(
  db: PrismaClient,
  userId: string,
  document: AnnualScheduleDocument,
  sourceYaml: string,
) {
  return db.$transaction(async (tx) => {
    await lockAdmin(tx, userId);
    await lockVersionKey(tx, `annual-schedule:${document.country}:${document.year}`);
    await tx.annualHolidaySchedule.updateMany({
      where: { country: document.country, year: document.year, isActive: true },
      data: { isActive: false },
    });
    const created = await tx.annualHolidaySchedule.create({
      data: {
        country: document.country,
        schemaVersion: document.schemaVersion,
        year: document.year,
        version: document.version,
        title: document.title,
        notice: JSON.parse(JSON.stringify(document.notice)),
        holidayPeriods: JSON.parse(JSON.stringify(document.holidayPeriods)),
        makeupWorkdays: JSON.parse(JSON.stringify(document.makeupWorkdays)),
        sourceYaml,
        isActive: true,
        importedById: userId,
      },
    });
    return {
      id: created.id,
      version: created.version,
      year: created.year,
      holidayCount: document.holidayPeriods.length,
      makeupCount: document.makeupWorkdays.length,
    };
  });
}

export async function importStatutoryRules(
  db: PrismaClient,
  userId: string,
  document: StatutoryRulesDocument,
  sourceYaml: string,
) {
  return db.$transaction(async (tx) => {
    await lockAdmin(tx, userId);
    await lockVersionKey(tx, `statutory-rules:${document.country}`);
    const effectiveFrom = new Date(`${document.legalBasis.effectiveFrom}T00:00:00.000Z`);
    const effectiveTo = document.legalBasis.effectiveTo
      ? new Date(`${document.legalBasis.effectiveTo}T00:00:00.000Z`)
      : null;
    const previous = await tx.statutoryRuleSet.findMany({
      where: { country: document.country, isActive: true },
    });
    const previousDay = new Date(effectiveFrom);
    previousDay.setUTCDate(previousDay.getUTCDate() - 1);
    for (const row of previous) {
      const sameStart = row.effectiveFrom.getTime() === effectiveFrom.getTime();
      const startsBeforeIncoming = row.effectiveFrom < effectiveFrom;
      const overlapsIncomingStart = !row.effectiveTo || row.effectiveTo >= effectiveFrom;
      const incomingCoversLaterVersion = !effectiveTo || row.effectiveFrom <= effectiveTo;
      if (sameStart) {
        await tx.statutoryRuleSet.update({ where: { id: row.id }, data: { isActive: false } });
      } else if (startsBeforeIncoming && overlapsIncomingStart) {
        await tx.statutoryRuleSet.update({ where: { id: row.id }, data: { effectiveTo: previousDay } });
      } else if (row.effectiveFrom > effectiveFrom && incomingCoversLaterVersion) {
        await tx.statutoryRuleSet.update({ where: { id: row.id }, data: { isActive: false } });
      }
    }
    const created = await tx.statutoryRuleSet.create({
      data: {
        country: document.country,
        schemaVersion: document.schemaVersion,
        version: document.version,
        title: document.title,
        legalBasis: JSON.parse(JSON.stringify(document.legalBasis)),
        effectiveFrom,
        effectiveTo,
        rules: JSON.parse(JSON.stringify(document.rules)),
        sourceYaml,
        isActive: true,
        importedById: userId,
      },
    });
    return {
      id: created.id,
      version: created.version,
      effectiveFrom: document.legalBasis.effectiveFrom,
      count: document.rules.length,
    };
  });
}

export async function setAnnualScheduleActive(
  db: PrismaClient,
  userId: string,
  id: string,
  isActive: boolean,
) {
  return db.$transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const candidate = await tx.annualHolidaySchedule.findFirst({ where: { id, country: "CN" } });
    if (!candidate) return null;
    await lockVersionKey(tx, `annual-schedule:CN:${candidate.year}`);
    const current = await tx.annualHolidaySchedule.findFirst({ where: { id, country: "CN" } });
    if (!current) return null;
    if (isActive) {
      await tx.annualHolidaySchedule.updateMany({
        where: {
          country: "CN",
          year: current.year,
          isActive: true,
          id: { not: id },
        },
        data: { isActive: false },
      });
    }
    const updated = await tx.annualHolidaySchedule.updateMany({
      where: { id, country: "CN" },
      data: { isActive },
    });
    if (updated.count !== 1) return null;
    return tx.annualHolidaySchedule.findFirst({ where: { id, country: "CN" } });
  });
}

export async function setStatutoryRuleActive(
  db: PrismaClient,
  userId: string,
  id: string,
  isActive: boolean,
) {
  return db.$transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const candidate = await tx.statutoryRuleSet.findFirst({ where: { id, country: "CN" } });
    if (!candidate) return null;
    await lockVersionKey(tx, "statutory-rules:CN");
    const current = await tx.statutoryRuleSet.findFirst({ where: { id, country: "CN" } });
    if (!current) return null;
    if (isActive) {
      await tx.statutoryRuleSet.updateMany({
        where: {
          country: "CN",
          isActive: true,
          id: { not: id },
          effectiveFrom: { lte: current.effectiveTo ?? new Date("9999-12-31T00:00:00.000Z") },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: current.effectiveFrom } }],
        },
        data: { isActive: false },
      });
    }
    const updated = await tx.statutoryRuleSet.updateMany({
      where: { id, country: "CN" },
      data: { isActive },
    });
    if (updated.count !== 1) return null;
    return tx.statutoryRuleSet.findFirst({ where: { id, country: "CN" } });
  });
}

export async function deleteAnnualSchedule(db: PrismaClient, userId: string, id: string) {
  return db.$transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const candidate = await tx.annualHolidaySchedule.findFirst({ where: { id, country: "CN" } });
    if (!candidate) return false;
    await lockVersionKey(tx, `annual-schedule:CN:${candidate.year}`);
    const result = await tx.annualHolidaySchedule.deleteMany({ where: { id, country: "CN" } });
    return result.count === 1;
  });
}

export async function deleteStatutoryRuleSet(db: PrismaClient, userId: string, id: string) {
  return db.$transaction(async (tx) => {
    await lockAdmin(tx, userId);
    const candidate = await tx.statutoryRuleSet.findFirst({ where: { id, country: "CN" } });
    if (!candidate) return false;
    await lockVersionKey(tx, "statutory-rules:CN");
    const result = await tx.statutoryRuleSet.deleteMany({ where: { id, country: "CN" } });
    return result.count === 1;
  });
}
