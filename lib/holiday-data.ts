import { asc, eq } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { annualHolidaySchedule, statutoryRuleSet } from "@/lib/db/schema";
import { DEFAULT_STATUTORY_RULES } from "@/lib/holiday-defaults";
import type { ChinaHolidaySchedule, StatutoryRuleSetData } from "@/lib/holiday-types";
import { annualScheduleDocumentSchema } from "@/lib/schemas/holiday-import";
import { parseStatutoryRuleSetDocument } from "@/lib/holiday-history";

export async function getHolidayDataForYear(year: number, database: Database): Promise<{
  ruleSets: StatutoryRuleSetData[];
  schedule: ChinaHolidaySchedule | null;
}> {
  const from = new Date(Date.UTC(year, 0, 1));
  const to = new Date(Date.UTC(year, 11, 31));
  const [activeRuleRows, scheduleRows] = await Promise.all([
    database.select().from(statutoryRuleSet)
      .where(eq(statutoryRuleSet.country, "CN"))
      .orderBy(asc(statutoryRuleSet.effectiveFrom), asc(statutoryRuleSet.createdAt)),
    database.select().from(annualHolidaySchedule)
      .where(eq(annualHolidaySchedule.country, "CN"))
      .orderBy(asc(annualHolidaySchedule.createdAt)),
  ]);

  const activeRows = activeRuleRows.filter((row) => row.isActive);
  const ruleRows = activeRows.filter((row) =>
    row.effectiveFrom <= to && (!row.effectiveTo || row.effectiveTo >= from),
  );
  const importedRuleSets: StatutoryRuleSetData[] = ruleRows.map((row) => {
    const document = parseStatutoryRuleSetDocument(row);
    return {
      version: document.version,
      title: document.title,
      effectiveFrom: row.effectiveFrom.toISOString().slice(0, 10),
      ...(row.effectiveTo ? { effectiveTo: row.effectiveTo.toISOString().slice(0, 10) } : {}),
      documentNo: document.legalBasis.documentNo,
      rules: document.rules,
    };
  });
  const firstImportedFrom = importedRuleSets[0]?.effectiveFrom;
  // Use the bundled 2025 baseline only before the first imported law version, and never
  // resurrect it after an imported rule set has explicitly expired.
  const onlyFutureRuleSets = activeRows.length > 0 && activeRows.every((row) => row.effectiveFrom > to);
  const noImportedRuleSets = activeRows.length === 0;
  const needBuiltInFallback = year >= 2025 && (noImportedRuleSets || onlyFutureRuleSets);
  const builtInRuleSet: StatutoryRuleSetData = {
    version: "built-in-2025-01-01",
    title: "全国年节及纪念日放假办法（现行内置规则）",
    effectiveFrom: "2025-01-01",
    ...(firstImportedFrom && firstImportedFrom > "2025-01-01"
      ? { effectiveTo: new Date(new Date(`${firstImportedFrom}T00:00:00.000Z`).getTime() - 86400000).toISOString().slice(0, 10) }
      : {}),
    documentNo: "国务院令第795号",
    rules: DEFAULT_STATUTORY_RULES,
  };
  const ruleSets: StatutoryRuleSetData[] = [
    ...(needBuiltInFallback ? [builtInRuleSet] : []),
    ...importedRuleSets,
  ];

  const scheduleRow = scheduleRows.find((row) => row.isActive && row.year === year) ?? null;
  let schedule: ChinaHolidaySchedule | null = null;
  if (scheduleRow) {
    const validated = annualScheduleDocumentSchema.parse({
      kind: "cn.annual-holiday-schedule",
      schemaVersion: scheduleRow.schemaVersion,
      country: scheduleRow.country,
      year: scheduleRow.year,
      version: scheduleRow.version,
      title: scheduleRow.title,
      notice: scheduleRow.notice,
      holidayPeriods: scheduleRow.holidayPeriods,
      makeupWorkdays: scheduleRow.makeupWorkdays,
    });
    schedule = {
      year: validated.year,
      version: validated.version,
      publishedAt: validated.notice.issuedAt,
      documentNo: validated.notice.documentNo,
      sourceUrl: validated.notice.sourceUrl,
      holidayPeriods: validated.holidayPeriods,
      makeupWorkdays: validated.makeupWorkdays,
    };
  }
  return { ruleSets, schedule };
}
