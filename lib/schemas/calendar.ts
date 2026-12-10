import { z } from "zod";

export const calendarYearSchema = z.coerce.number().int().min(1900).max(2100);

export const calendarSettingsSchema = z.object({
  year: z.number().int().min(1900).max(2100),
  paperSize: z.enum(["A4", "A3", "Letter"]),
  orientation: z.enum(["landscape", "portrait"]),
  weekStart: z.enum(["monday", "sunday"]),
  lunarFormat: z.enum(["short", "full"]),
  showLunar: z.boolean(),
  showSolarTerms: z.boolean(),
  showFestivals: z.boolean(),
  showChinaHolidays: z.boolean(),
  showCustomFestivals: z.boolean(),
  themeColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "主题颜色必须是六位十六进制颜色"),
}).strict();

export const calendarSettingsResponseSchema = calendarSettingsSchema.extend({
  updatedAt: z.iso.datetime(),
});

export const isoDateSchema = z.iso.date().refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  const year = Number(value.slice(0, 4));
  return year >= 1900 && year <= 2100 && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "日期必须是 1900 至 2100 年之间的有效日期");

const customFestivalFieldsSchema = z.object({
  name: z.string().trim().min(1, "请输入节日名称").max(50, "节日名称不能超过 50 个字符"),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
}).strict();

export const customFestivalInputSchema = customFestivalFieldsSchema.refine(
  (value) => value.startDate <= value.endDate,
  { message: "结束日期不能早于开始日期", path: ["endDate"] },
);

export const customFestivalPatchSchema = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "至少提供一个需要更新的字段",
});

export const customFestivalIdSchema = z.string().uuid();
export const festivalDeleteResponseSchema = z.object({ success: z.literal(true), id: z.string().uuid() });
export const sessionRedirectSchema = z.string().max(2048).refine((value) => value.startsWith("/") && !value.startsWith("//") && !value.includes("\\"));

export const customFestivalQuerySchema = z.object({
  year: z.coerce.number().int().min(1900).max(2100).optional(),
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().refine((value) => [10, 20, 50].includes(value)).optional(),
  search: z.string().trim().max(80).optional(),
}).strict();

export const customFestivalSchema = customFestivalFieldsSchema.extend({
  id: z.string().uuid(),
  scope: z.enum(["PERSONAL", "PUBLIC"]),
  canManage: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).refine((value) => value.startDate <= value.endDate, {
  message: "结束日期不能早于开始日期",
  path: ["endDate"],
});

export const calendarBootstrapSchema = z.object({
  settings: calendarSettingsResponseSchema,
  festivals: z.array(customFestivalSchema),
});

export type CalendarSettingsInput = z.infer<typeof calendarSettingsSchema>;
export type CustomFestivalInput = z.infer<typeof customFestivalInputSchema>;
export type CustomFestivalDto = z.infer<typeof customFestivalSchema>;
export type CalendarBootstrap = z.infer<typeof calendarBootstrapSchema>;
