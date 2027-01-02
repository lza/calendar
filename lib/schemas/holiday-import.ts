import { z } from "zod";

const dateOnly = z.iso.date().refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "必须使用真实存在的 YYYY-MM-DD 日期");

const idSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "标识符使用小写英文、数字和连字符");
const sourceSchema = z.string().url().max(500);
const solarTermSchema = z.enum([
  "小寒", "大寒", "立春", "雨水", "惊蛰", "春分", "清明", "谷雨",
  "立夏", "小满", "芒种", "夏至", "小暑", "大暑", "立秋", "处暑",
  "白露", "秋分", "寒露", "霜降", "立冬", "小雪", "大雪", "冬至",
]);
const dateRuleSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("solar-fixed"), month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(31), offsetDays: z.number().int().min(-31).max(31),
    durationDays: z.number().int().min(1).max(31),
  }).strict(),
  z.object({
    type: z.literal("lunar-fixed"), month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(30), offsetDays: z.number().int().min(-31).max(31),
    durationDays: z.number().int().min(1).max(31), includeLeapMonth: z.boolean().default(false),
  }).strict(),
  z.object({
    type: z.literal("solar-term"), term: solarTermSchema,
    offsetDays: z.number().int().min(-31).max(31), durationDays: z.number().int().min(1).max(31),
  }).strict(),
]).superRefine((rule, ctx) => {
  if (rule.type !== "solar-fixed") return;
  // Leap year 2000 permits Feb 29 while rejecting impossible dates such as Feb 30 or Apr 31.
  const candidate = new Date(Date.UTC(2000, rule.month - 1, rule.day));
  if (candidate.getUTCMonth() + 1 !== rule.month || candidate.getUTCDate() !== rule.day) {
    ctx.addIssue({ code: "custom", path: ["day"], message: "公历月日组合不存在（允许2月29日）" });
  }
});

export const statutoryHolidayRuleSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1).max(40),
  scope: z.enum(["all-citizens", "partial-citizens"]),
  beneficiary: z.string().trim().min(1).max(100).optional(),
  durationMinutes: z.union([z.literal(240), z.literal(480)]),
  dateRule: dateRuleSchema,
}).strict();

export const statutoryRulesDocumentSchema = z.object({
  kind: z.literal("cn.statutory-holiday-rules"),
  schemaVersion: z.literal(1),
  country: z.literal("CN"),
  version: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(160),
  legalBasis: z.object({
    authority: z.string().min(1).max(80),
    documentNo: z.string().min(1).max(80),
    issuedAt: dateOnly,
    effectiveFrom: dateOnly,
    effectiveTo: dateOnly.optional(),
    sourceUrl: sourceSchema,
  }).strict(),
  rules: z.array(statutoryHolidayRuleSchema).min(1).max(100),
}).strict().superRefine((data, ctx) => {
  if (data.legalBasis.effectiveTo && data.legalBasis.effectiveTo < data.legalBasis.effectiveFrom) {
    ctx.addIssue({ code: "custom", path: ["legalBasis", "effectiveTo"], message: "法规失效日期不能早于生效日期" });
  }
  if (!data.rules.some((rule) => rule.scope === "all-citizens")) {
    ctx.addIssue({ code: "custom", path: ["rules"], message: "国家法定节日规则至少应包含一条全体公民放假规则" });
  }
  const ids = new Set<string>();
  for (const [index, rule] of data.rules.entries()) {
    if (ids.has(rule.id)) ctx.addIssue({ code: "custom", path: ["rules", index, "id"], message: "节日规则标识不能重复" });
    ids.add(rule.id);
    if (rule.scope === "partial-citizens" && !rule.beneficiary) {
      ctx.addIssue({ code: "custom", path: ["rules", index, "beneficiary"], message: "部分公民假日必须说明适用人群" });
    }
    if (rule.scope === "all-citizens" && rule.durationMinutes !== 480) {
      ctx.addIssue({ code: "custom", path: ["rules", index, "durationMinutes"], message: "全体公民法定节日应使用480分钟（1天）" });
    }
  }
});

export const annualScheduleDocumentSchema = z.object({
  kind: z.literal("cn.annual-holiday-schedule"),
  schemaVersion: z.literal(1),
  country: z.literal("CN"),
  year: z.number().int().min(1900).max(2100),
  version: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(160),
  notice: z.object({
    authority: z.string().min(1).max(80),
    documentNo: z.string().min(1).max(80),
    issuedAt: dateOnly,
    sourceUrl: sourceSchema,
  }).strict(),
  holidayPeriods: z.array(z.object({
    name: z.string().trim().min(1).max(40),
    startDate: dateOnly,
    endDate: dateOnly,
  }).strict()).min(1).max(30),
  makeupWorkdays: z.array(dateOnly).max(100),
}).strict().superRefine((data, ctx) => {
  for (const [index, range] of data.holidayPeriods.entries()) {
    if (range.startDate.slice(0, 4) !== String(data.year) || range.endDate.slice(0, 4) !== String(data.year)) {
      ctx.addIssue({ code: "custom", path: ["holidayPeriods", index], message: "放假区间必须属于文档声明的年份" });
    }
    if (range.endDate < range.startDate) {
      ctx.addIssue({ code: "custom", path: ["holidayPeriods", index, "endDate"], message: "结束日期不能早于开始日期" });
    }
  }
  const sortedRanges = [...data.holidayPeriods].sort((a, b) => a.startDate.localeCompare(b.startDate));
  for (let index = 1; index < sortedRanges.length; index += 1) {
    const current = sortedRanges[index];
    const previous = sortedRanges[index - 1];
    if (current && previous && current.startDate <= previous.endDate) {
      ctx.addIssue({ code: "custom", path: ["holidayPeriods"], message: "放假区间不能相互重叠" });
    }
  }
  const uniqueDates = new Set<string>();
  for (const [index, day] of data.makeupWorkdays.entries()) {
    if (day.slice(0, 4) !== String(data.year)) {
      ctx.addIssue({ code: "custom", path: ["makeupWorkdays", index], message: "补班日期必须属于文档声明的年份" });
    }
    if (uniqueDates.has(day)) ctx.addIssue({ code: "custom", path: ["makeupWorkdays", index], message: "补班日期不能重复" });
    uniqueDates.add(day);
    if (data.holidayPeriods.some((range) => day >= range.startDate && day <= range.endDate)) {
      ctx.addIssue({ code: "custom", path: ["makeupWorkdays", index], message: "补班日期不能与放假区间重叠" });
    }
  }
});

export const yamlImportRequestSchema = z.object({ yamlText: z.string().min(1).max(250_000) }).strict();
export type StatutoryHolidayRuleInput = z.infer<typeof statutoryHolidayRuleSchema>;
export type StatutoryRulesDocument = z.infer<typeof statutoryRulesDocumentSchema>;
export type AnnualScheduleDocument = z.infer<typeof annualScheduleDocumentSchema>;

export const statutoryRuleImportResponseSchema = z.object({
  success: z.literal(true), id: z.string().uuid(), version: z.string(), effectiveFrom: dateOnly, count: z.number().int().nonnegative(),
}).strict();
export const annualScheduleImportResponseSchema = z.object({
  success: z.literal(true), id: z.string().uuid(), version: z.string(), year: z.number().int(),
  holidayCount: z.number().int().nonnegative(), makeupCount: z.number().int().nonnegative(),
}).strict();
