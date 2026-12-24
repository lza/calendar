import { Solar } from "lunar-javascript";
import type { StatutoryHolidayRule, ChinaHolidaySchedule as ChinaScheduleInput, StatutoryRuleSetData } from "@/lib/holiday-types";
import { DEFAULT_STATUTORY_RULES } from "@/lib/holiday-defaults";

export type { ChinaHolidaySchedule } from "@/lib/holiday-types";
type StaticHolidaySchedule = { year: number; publishedAt: string; documentNo: string; sourceUrl: string; holidayRanges: { start: string; end: string; name: string }[]; makeupWorkdays: string[] };

export type ChinaHolidayStatus = "statutory" | "adjusted-rest" | "makeup-work" | "weekend" | "workday";
export type ChinaHolidayInfo = {
  status: ChinaHolidayStatus;
  name: string;
  detail: string;
  hasOfficialSchedule: boolean;
  partialHolidayName: string;
  partialHolidayDetail: string;
};

/**
 * 国务院办公厅年度放假调休安排。
 * holidayRanges 是当年正式安排的连续放假区间（含周末）；
 * makeupWorkdays 是明确要求上班的调休日期。
 * 更新新年份时，只应录入国务院办公厅正式通知中公布的日期。
 */
export const CHINA_HOLIDAY_SCHEDULES: Record<number, StaticHolidaySchedule> = {
  2025: {
    year: 2025,
    publishedAt: "2024-11-12",
    documentNo: "国办发明电〔2024〕12号",
    sourceUrl: "https://big5.www.gov.cn/gate/big5/www.gov.cn/zhengce/zhengceku/202411/content_6986383.htm",
    holidayRanges: [
      { start: "2025-01-01", end: "2025-01-01", name: "元旦" },
      { start: "2025-01-28", end: "2025-02-04", name: "春节" },
      { start: "2025-04-04", end: "2025-04-06", name: "清明节" },
      { start: "2025-05-01", end: "2025-05-05", name: "劳动节" },
      { start: "2025-05-31", end: "2025-06-02", name: "端午节" },
      { start: "2025-10-01", end: "2025-10-08", name: "国庆节、中秋节" },
    ],
    makeupWorkdays: ["2025-01-26", "2025-02-08", "2025-04-27", "2025-09-28", "2025-10-11"],
  },
  2026: {
    year: 2026,
    publishedAt: "2025-11-04",
    documentNo: "国办发明电〔2025〕7号",
    sourceUrl: "https://big5.www.gov.cn/gate/big5/www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm",
    holidayRanges: [
      { start: "2026-01-01", end: "2026-01-03", name: "元旦" },
      { start: "2026-02-15", end: "2026-02-23", name: "春节" },
      { start: "2026-04-04", end: "2026-04-06", name: "清明节" },
      { start: "2026-05-01", end: "2026-05-05", name: "劳动节" },
      { start: "2026-06-19", end: "2026-06-21", name: "端午节" },
      { start: "2026-09-25", end: "2026-09-27", name: "中秋节" },
      { start: "2026-10-01", end: "2026-10-07", name: "国庆节" },
    ],
    makeupWorkdays: ["2026-01-04", "2026-02-14", "2026-02-28", "2026-05-09", "2026-09-20", "2026-10-10"],
  },
  2027: {
    year: 2027,
    publishedAt: "2026-11-05",
    documentNo: "国办发明电〔2026〕10号",
    sourceUrl: "https://www1.xinhuanet.com/politics/20261105/f90cd6ad4df94ab4833b141e52ccfc13/c.html",
    holidayRanges: [
      { start: "2027-01-01", end: "2027-01-03", name: "元旦" },
      { start: "2027-02-05", end: "2027-02-13", name: "春节" },
      { start: "2027-04-03", end: "2027-04-05", name: "清明节" },
      { start: "2027-05-01", end: "2027-05-05", name: "劳动节" },
      { start: "2027-06-09", end: "2027-06-09", name: "端午节" },
      { start: "2027-09-15", end: "2027-09-15", name: "中秋节" },
      { start: "2027-10-01", end: "2027-10-07", name: "国庆节" },
    ],
    makeupWorkdays: ["2027-01-31", "2027-02-14", "2027-05-08", "2027-09-26", "2027-10-09"],
  },
};

export function formatDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getChinaHolidaySchedule(year: number, override?: ChinaScheduleInput | null) {
  if (override && override.year === year) return {
    year: override.year,
    publishedAt: override.publishedAt,
    documentNo: override.documentNo,
    sourceUrl: override.sourceUrl,
    holidayRanges: override.holidayPeriods.map((range) => ({ start: range.startDate, end: range.endDate, name: range.name })),
    makeupWorkdays: override.makeupWorkdays,
  };
  return CHINA_HOLIDAY_SCHEDULES[year] ?? null;
}

function addDays(date: Date, amount: number) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + amount);
  return next;
}

function ruleMatches(date: Date, rule: StatutoryHolidayRule) {
  const spec = rule.dateRule;
  for (let durationOffset = 0; durationOffset < spec.durationDays; durationOffset += 1) {
    const anchorDate = addDays(date, -(spec.offsetDays + durationOffset));
    if (spec.type === "solar-fixed") {
      if (anchorDate.getMonth() + 1 === spec.month && anchorDate.getDate() === spec.day) return true;
      continue;
    }
    try {
      const solar = Solar.fromYmd(anchorDate.getFullYear(), anchorDate.getMonth() + 1, anchorDate.getDate());
      const lunar = solar.getLunar();
      if (spec.type === "lunar-fixed") {
        const month = lunar.getMonth();
        if (Math.abs(month) === spec.month && lunar.getDay() === spec.day && (spec.includeLeapMonth || month > 0)) return true;
      } else if (lunar.getJieQi?.() === spec.term) {
        return true;
      }
    } catch {
      // Skip dates outside the lunar library's supported conversion window.
    }
  }
  return false;
}

export function getStatutoryHolidayName(date: Date, rules: StatutoryHolidayRule[] = DEFAULT_STATUTORY_RULES) {
  return rules.find((rule) => rule.scope === "all-citizens" && ruleMatches(date, rule))?.name ?? "";
}

function getPartialCitizenHoliday(date: Date, rules: StatutoryHolidayRule[]) {
  const rule = rules.find((candidate) => candidate.scope === "partial-citizens" && ruleMatches(date, candidate));
  if (!rule) return { name: "", detail: "" };
  const time = rule.durationMinutes === 240 ? "半天假" : "放假1天";
  return { name: rule.name, detail: `${rule.beneficiary ?? "适用人群"}${time}` };
}

export function getChinaHolidayInfo(
  date: Date,
  _solar: ReturnType<typeof Solar.fromYmd>,
  _lunar: ReturnType<ReturnType<typeof Solar.fromYmd>["getLunar"]>,
  options?: { rules?: StatutoryHolidayRule[]; ruleSets?: StatutoryRuleSetData[]; schedule?: ChinaScheduleInput | null },
): ChinaHolidayInfo {
  const dateKey = formatDateKey(date);
  const dateKeyForRules = dateKey;
  const matchedRuleSet = options?.ruleSets?.find((set) =>
    set.effectiveFrom <= dateKeyForRules && (!set.effectiveTo || dateKeyForRules <= set.effectiveTo),
  );
  const rules = options?.ruleSets ? (matchedRuleSet?.rules ?? []) : (options?.rules ?? DEFAULT_STATUTORY_RULES);
  const schedule = getChinaHolidaySchedule(date.getFullYear(), options?.schedule);
  const partialHoliday = getPartialCitizenHoliday(date, rules);
  const common = { partialHolidayName: partialHoliday.name, partialHolidayDetail: partialHoliday.detail };
  const makeupWorkday = schedule?.makeupWorkdays.includes(dateKey) ?? false;
  const statutoryName = getStatutoryHolidayName(date, rules);
  const holidayRange = schedule?.holidayRanges.find((range) => dateKey >= range.start && dateKey <= range.end);
  const isWeekend = date.getDay() === 0 || date.getDay() === 6;

  if (makeupWorkday) return {
    status: "makeup-work", name: "调休补班",
    detail: `${holidayRange?.name ? `${holidayRange.name}假期` : "节假日"}调休补班`,
    hasOfficialSchedule: Boolean(schedule), ...common,
  };
  if (statutoryName) return {
    status: "statutory", name: statutoryName, detail: `${statutoryName}法定节假日`,
    hasOfficialSchedule: Boolean(schedule), ...common,
  };
  if (holidayRange) return {
    status: isWeekend ? "weekend" : "adjusted-rest",
    name: holidayRange.name,
    detail: isWeekend ? `${holidayRange.name}假期（周末）` : `${holidayRange.name}调休放假`,
    hasOfficialSchedule: true, ...common,
  };
  return {
    status: isWeekend ? "weekend" : "workday", name: "",
    detail: isWeekend ? "周末休息" : "工作日",
    hasOfficialSchedule: Boolean(schedule), ...common,
  };
}
