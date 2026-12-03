import type { StatutoryHolidayRule } from "@/lib/holiday-types";

export const DEFAULT_STATUTORY_RULES: StatutoryHolidayRule[] = [
  { id: "new-year", name: "元旦", scope: "all-citizens", durationMinutes: 480, dateRule: { type: "solar-fixed", month: 1, day: 1, offsetDays: 0, durationDays: 1 } },
  { id: "spring-festival", name: "春节", scope: "all-citizens", durationMinutes: 480, dateRule: { type: "lunar-fixed", month: 1, day: 1, offsetDays: -1, durationDays: 4, includeLeapMonth: false } },
  { id: "qingming", name: "清明节", scope: "all-citizens", durationMinutes: 480, dateRule: { type: "solar-term", term: "清明", offsetDays: 0, durationDays: 1 } },
  { id: "labor-day", name: "劳动节", scope: "all-citizens", durationMinutes: 480, dateRule: { type: "solar-fixed", month: 5, day: 1, offsetDays: 0, durationDays: 2 } },
  { id: "dragon-boat", name: "端午节", scope: "all-citizens", durationMinutes: 480, dateRule: { type: "lunar-fixed", month: 5, day: 5, offsetDays: 0, durationDays: 1, includeLeapMonth: false } },
  { id: "mid-autumn", name: "中秋节", scope: "all-citizens", durationMinutes: 480, dateRule: { type: "lunar-fixed", month: 8, day: 15, offsetDays: 0, durationDays: 1, includeLeapMonth: false } },
  { id: "national-day", name: "国庆节", scope: "all-citizens", durationMinutes: 480, dateRule: { type: "solar-fixed", month: 10, day: 1, offsetDays: 0, durationDays: 3 } },
  { id: "womens-day", name: "妇女节", scope: "partial-citizens", beneficiary: "妇女", durationMinutes: 240, dateRule: { type: "solar-fixed", month: 3, day: 8, offsetDays: 0, durationDays: 1 } },
  { id: "youth-day", name: "青年节", scope: "partial-citizens", beneficiary: "14周岁以上的青年", durationMinutes: 240, dateRule: { type: "solar-fixed", month: 5, day: 4, offsetDays: 0, durationDays: 1 } },
  { id: "childrens-day", name: "儿童节", scope: "partial-citizens", beneficiary: "不满14周岁的少年儿童", durationMinutes: 480, dateRule: { type: "solar-fixed", month: 6, day: 1, offsetDays: 0, durationDays: 1 } },
  { id: "army-day", name: "中国人民解放军建军纪念日", scope: "partial-citizens", beneficiary: "现役军人", durationMinutes: 240, dateRule: { type: "solar-fixed", month: 8, day: 1, offsetDays: 0, durationDays: 1 } },
];
