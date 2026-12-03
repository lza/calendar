import { prisma } from "@/lib/prisma";
import { DEFAULT_STATUTORY_RULES } from "@/lib/holiday-defaults";
import type { ChinaHolidaySchedule, StatutoryRuleSetData } from "@/lib/holiday-types";
import { statutoryHolidayRuleSchema, annualScheduleDocumentSchema } from "@/lib/schemas/holiday-import";

export async function getHolidayDataForYear(year: number): Promise<{
  ruleSets: StatutoryRuleSetData[];
  schedule: ChinaHolidaySchedule | null;
}> {
  const from = new Date(Date.UTC(year, 0, 1));
  const to = new Date(Date.UTC(year, 11, 31));
  const [activeRuleRows, scheduleRow] = await Promise.all([
    prisma.statutoryRuleSet.findMany({
      where: { country: "CN", isActive: true },
      orderBy: [{ effectiveFrom: "asc" }, { createdAt: "asc" }],
    }),
    prisma.annualHolidaySchedule.findFirst({
      where: { country: "CN", year, isActive: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const ruleRows = activeRuleRows.filter((row) =>
    row.effectiveFrom <= to && (!row.effectiveTo || row.effectiveTo >= from),
  );
  const importedRuleSets: StatutoryRuleSetData[] = ruleRows.map((row) => ({
    version: row.version,
    title: row.title,
    effectiveFrom: row.effectiveFrom.toISOString().slice(0, 10),
    effectiveTo: row.effectiveTo?.toISOString().slice(0, 10),
    documentNo: typeof row.legalBasis === "object" && row.legalBasis !== null && "documentNo" in row.legalBasis ? String(row.legalBasis.documentNo) : "",
    rules: statutoryHolidayRuleSchema.array().parse(row.rules),
  }));
  const firstImportedFrom = importedRuleSets[0]?.effectiveFrom;
  // Use the bundled 2025 baseline only before the first imported law version, and never
  // resurrect it after an imported rule set has explicitly expired.
  const onlyFutureRuleSets = activeRuleRows.length > 0 && activeRuleRows.every((row) => row.effectiveFrom > to);
  const noImportedRuleSets = activeRuleRows.length === 0;
  const needBuiltInFallback = year >= 2025 && (noImportedRuleSets || onlyFutureRuleSets);
  const builtInRuleSet: StatutoryRuleSetData = {
    version: "built-in-2025-01-01",
    title: "全国年节及纪念日放假办法（现行内置规则）",
    effectiveFrom: "2025-01-01",
    effectiveTo: firstImportedFrom && firstImportedFrom > "2025-01-01"
      ? new Date(new Date(`${firstImportedFrom}T00:00:00.000Z`).getTime() - 86400000).toISOString().slice(0, 10)
      : undefined,
    documentNo: "国务院令第795号",
    rules: DEFAULT_STATUTORY_RULES,
  };
  const ruleSets: StatutoryRuleSetData[] = [
    ...(needBuiltInFallback ? [builtInRuleSet] : []),
    ...importedRuleSets,
  ];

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
