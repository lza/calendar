export type HolidayRuleScope = "all-citizens" | "partial-citizens";
export type HolidayDateRule =
  | { type: "solar-fixed"; month: number; day: number; offsetDays: number; durationDays: number }
  | { type: "lunar-fixed"; month: number; day: number; offsetDays: number; durationDays: number; includeLeapMonth?: boolean | undefined }
  | { type: "solar-term"; term: string; offsetDays: number; durationDays: number };
export type StatutoryHolidayRule = {
  id: string;
  name: string;
  scope: HolidayRuleScope;
  beneficiary?: string | undefined;
  durationMinutes: 240 | 480;
  dateRule: HolidayDateRule;
};
export type StatutoryRuleSetData = {
  version: string;
  title: string;
  effectiveFrom: string;
  effectiveTo?: string | undefined;
  documentNo: string;
  rules: StatutoryHolidayRule[];
};
export type ChinaHolidayPeriod = { name: string; startDate: string; endDate: string };
export type ChinaHolidaySchedule = {
  year: number;
  version?: string | undefined;
  publishedAt: string;
  documentNo: string;
  sourceUrl: string;
  holidayPeriods: ChinaHolidayPeriod[];
  makeupWorkdays: string[];
};
