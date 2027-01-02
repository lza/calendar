import assert from "node:assert/strict";
import test from "node:test";
import { buildCalendarYear, type CalendarConfig, type ChinaFestivalRule } from "../lib/calendar";
import { toAdminAnnualScheduleHistory, toAdminStatutoryRuleHistory } from "../lib/holiday-history";

const config: CalendarConfig = {
  year: 2024,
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
};

const rules: ChinaFestivalRule[] = [
  { key: "new-year", name: "元旦", dateRule: { type: "solar-fixed", month: 1, day: 1, offsetDays: 0, durationDays: 1 } },
  { key: "spring", name: "春节", dateRule: { type: "lunar-fixed", month: 1, day: 1, offsetDays: 0, durationDays: 1 } },
  { key: "qingming", name: "清明节", dateRule: { type: "solar-term", term: "清明", offsetDays: 0, durationDays: 1 } },
  { key: "chuxi", name: "除夕", dateRule: { type: "lunar-last-day", month: 12, offsetDays: 0, durationDays: 1 } },
];

function festivalOn(date: string, festivalRules = rules) {
  const months = buildCalendarYear(config, [], [], null, festivalRules);
  const [year, month, day] = date.split("-").map(Number);
  return months.flatMap((item) => item.days).find((item) =>
    item.year === year && item.month === month && item.day === day,
  )?.festival ?? "";
}

test("公历固定节日只在匹配日期展示", () => {
  assert.equal(festivalOn("2024-01-01"), "元旦");
  assert.equal(festivalOn("2024-01-02"), "");
});

test("农历固定节日按农历日期展示", () => {
  assert.equal(festivalOn("2024-02-10"), "春节");
});

test("节气规则按节气日期展示", () => {
  assert.equal(festivalOn("2024-04-04"), "清明节");
});

test("除夕使用农历腊月最后一天而非固定腊月三十", () => {
  assert.equal(festivalOn("2024-02-09"), "除夕");
});

test("不再从农历库自动引入未配置的西方节日", () => {
  assert.equal(festivalOn("2024-12-25"), "");
});

test("日期偏移和连续天数规则按完整区间生效", () => {
  const offsetAndDuration: ChinaFestivalRule[] = [
    { key: "sample", name: "测试节", dateRule: { type: "solar-fixed", month: 1, day: 1, offsetDays: 1, durationDays: 3 } },
  ];
  assert.equal(festivalOn("2024-01-01", offsetAndDuration), "");
  assert.equal(festivalOn("2024-01-02", offsetAndDuration), "测试节");
  assert.equal(festivalOn("2024-01-03", offsetAndDuration), "测试节");
  assert.equal(festivalOn("2024-01-04", offsetAndDuration), "测试节");
  assert.equal(festivalOn("2024-01-05", offsetAndDuration), "");
});


test("管理员法定规则历史在展示前重新验证持久化 JSON", () => {
  const row = {
    id: "rule-history-id",
    title: "法定节日规则",
    version: "2026-v1",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    isActive: true,
    country: "CN",
    schemaVersion: 1,
    effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
    legalBasis: {
      authority: "国务院",
      documentNo: "国令第1号",
      issuedAt: "2025-12-01",
      effectiveFrom: "2026-01-01",
      sourceUrl: "https://example.gov.cn/rules",
    },
    rules: [{
      id: "new-year",
      name: "元旦",
      scope: "all-citizens",
      durationMinutes: 480,
      dateRule: { type: "solar-fixed", month: 1, day: 1, offsetDays: 0, durationDays: 1 },
    }],
    sourceYaml: "kind: cn.statutory-holiday-rules",
  };
  const parsed = toAdminStatutoryRuleHistory(row);
  assert.equal(parsed.details.kind, "rules");
  assert.equal(parsed.details.rules[0]?.name, "元旦");
  assert.throws(() => toAdminStatutoryRuleHistory({ ...row, schemaVersion: 2 }));
  assert.throws(() => toAdminStatutoryRuleHistory({
    ...row,
    effectiveFrom: new Date("2025-12-31T00:00:00.000Z"),
  }));
  assert.throws(() => toAdminStatutoryRuleHistory({
    ...row,
    rules: [{
      id: "invalid",
      name: "错误日期",
      scope: "all-citizens",
      durationMinutes: 480,
      dateRule: { type: "solar-fixed", month: 2, day: 31, offsetDays: 0, durationDays: 1 },
    }],
  }));
});

test("管理员年度安排历史在展示前重新验证持久化 JSON", () => {
  const row = {
    id: "schedule-history-id",
    title: "年度放假安排",
    version: "2026-v1",
    createdAt: new Date("2025-12-01T00:00:00.000Z"),
    isActive: true,
    country: "CN",
    schemaVersion: 1,
    year: 2026,
    notice: {
      authority: "国务院办公厅",
      documentNo: "国办发〔2025〕1号",
      issuedAt: "2025-12-01",
      sourceUrl: "https://example.gov.cn/schedule",
    },
    holidayPeriods: [{ name: "元旦", startDate: "2026-01-01", endDate: "2026-01-03" }],
    makeupWorkdays: ["2026-01-04"],
    sourceYaml: "kind: cn.annual-holiday-schedule",
  };
  const parsed = toAdminAnnualScheduleHistory(row);
  assert.equal(parsed.details.kind, "schedule");
  assert.equal(parsed.details.year, 2026);
  assert.throws(() => toAdminAnnualScheduleHistory({
    ...row,
    holidayPeriods: [{ name: "跨年区间", startDate: "2025-12-31", endDate: "2026-01-02" }],
  }));
});
