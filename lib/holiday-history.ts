import {
  annualScheduleDocumentSchema,
  statutoryRulesDocumentSchema,
} from "@/lib/schemas/holiday-import";

type StatutoryRuleHistoryRow = {
  id: string;
  title: string;
  version: string;
  createdAt: Date;
  isActive: boolean;
  country: string;
  schemaVersion: number;
  effectiveFrom: Date;
  legalBasis: unknown;
  rules: unknown;
  sourceYaml: string;
};

type AnnualScheduleHistoryRow = {
  id: string;
  title: string;
  version: string;
  createdAt: Date;
  isActive: boolean;
  country: string;
  schemaVersion: number;
  year: number;
  notice: unknown;
  holidayPeriods: unknown;
  makeupWorkdays: unknown;
  sourceYaml: string;
};

export function parseStatutoryRuleSetDocument(row: Pick<StatutoryRuleHistoryRow, "country" | "schemaVersion" | "version" | "title" | "effectiveFrom" | "legalBasis" | "rules">) {
  const document = statutoryRulesDocumentSchema.parse({
    kind: "cn.statutory-holiday-rules",
    schemaVersion: row.schemaVersion,
    country: row.country,
    version: row.version,
    title: row.title,
    legalBasis: row.legalBasis,
    rules: row.rules,
  });
  if (row.effectiveFrom.toISOString().slice(0, 10) !== document.legalBasis.effectiveFrom) {
    throw new Error("Statutory rule effectiveFrom column does not match its validated legal basis.");
  }
  return document;
}

export function toAdminStatutoryRuleHistory(row: StatutoryRuleHistoryRow) {
  const document = parseStatutoryRuleSetDocument(row);

  return {
    id: row.id,
    title: row.title,
    version: row.version,
    importedAt: row.createdAt.toISOString(),
    isActive: row.isActive,
    detail: `${document.country} · ${row.effectiveFrom.toISOString().slice(0, 10)} 生效 · ${document.rules.length} 条规则`,
    details: {
      kind: "rules" as const,
      country: document.country,
      schemaVersion: document.schemaVersion,
      legalBasis: document.legalBasis,
      rules: document.rules,
      sourceYaml: row.sourceYaml,
    },
  };
}

export function toAdminAnnualScheduleHistory(row: AnnualScheduleHistoryRow) {
  const document = annualScheduleDocumentSchema.parse({
    kind: "cn.annual-holiday-schedule",
    schemaVersion: row.schemaVersion,
    country: row.country,
    year: row.year,
    version: row.version,
    title: row.title,
    notice: row.notice,
    holidayPeriods: row.holidayPeriods,
    makeupWorkdays: row.makeupWorkdays,
  });

  return {
    id: row.id,
    title: row.title,
    version: row.version,
    importedAt: row.createdAt.toISOString(),
    isActive: row.isActive,
    detail: `${document.year}年 · ${document.holidayPeriods.length} 个假期区间`,
    details: {
      kind: "schedule" as const,
      country: document.country,
      schemaVersion: document.schemaVersion,
      year: document.year,
      notice: document.notice,
      holidayPeriods: document.holidayPeriods,
      makeupWorkdays: document.makeupWorkdays,
      sourceYaml: row.sourceYaml,
    },
  };
}
