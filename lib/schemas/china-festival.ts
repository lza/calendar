import { z } from "zod";

const solarTerm = z.enum([
  "小寒", "大寒", "立春", "雨水", "惊蛰", "春分", "清明", "谷雨",
  "立夏", "小满", "芒种", "夏至", "小暑", "大暑", "立秋", "处暑",
  "白露", "秋分", "寒露", "霜降", "立冬", "小雪", "大雪", "冬至",
]);

export const chinaFestivalRuleSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("solar-fixed"),
    month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(31),
    offsetDays: z.number().int().default(0),
    durationDays: z.number().int().min(1).max(31).default(1),
  }).strict(),
  z.object({
    type: z.literal("lunar-fixed"),
    month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(30),
    offsetDays: z.number().int().default(0),
    durationDays: z.number().int().min(1).max(31).default(1),
    includeLeapMonth: z.boolean().default(false),
  }).strict(),
  z.object({
    type: z.literal("lunar-last-day"),
    month: z.number().int().min(1).max(12),
    offsetDays: z.number().int().default(0),
    durationDays: z.number().int().min(1).max(31).default(1),
  }).strict(),
  z.object({
    type: z.literal("solar-term"),
    term: solarTerm,
    offsetDays: z.number().int().default(0),
    durationDays: z.number().int().min(1).max(31).default(1),
  }).strict(),
]);

export function parseChinaFestivalDateRule(value: unknown, schemaVersion: number) {
  if (schemaVersion !== 1) throw new Error("UNSUPPORTED_CHINA_FESTIVAL_DATE_RULE_SCHEMA");
  return chinaFestivalRuleSchema.parse(value);
}

export const chinaFestivalInputSchema = z.object({
  key: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60),
  name: z.string().trim().min(1).max(50),
  dateRule: chinaFestivalRuleSchema,
  description: z.string().max(300).optional().nullable(),
  sortOrder: z.number().int().min(0).max(10000).default(0),
}).strict();

export const chinaFestivalResponseSchema = z.object({
  id: z.string().uuid(),
  country: z.literal("CN"),
  key: z.string(),
  name: z.string(),
  dateRule: chinaFestivalRuleSchema,
  dateRuleSchemaVersion: z.literal(1),
  description: z.string().nullable(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).strict();

export type ChinaFestivalRule = z.infer<typeof chinaFestivalRuleSchema>;
export type ChinaFestivalInput = z.infer<typeof chinaFestivalInputSchema>;
export type ChinaFestivalResponse = z.infer<typeof chinaFestivalResponseSchema>;
