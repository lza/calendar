import { z } from "zod";

export const adminRecordIdSchema = z.string().uuid();

export const adminActivePatchSchema = z.object({
  isActive: z.boolean(),
}).strict();

const positivePageQuerySchema = z.string()
  .regex(/^[1-9][0-9]*$/, "page 必须是正整数")
  .transform(Number)
  .pipe(z.number().int().max(Number.MAX_SAFE_INTEGER));

export const chinaFestivalAdminQuerySchema = z.object({
  page: positivePageQuerySchema.optional(),
  pageSize: z.enum(["10", "20", "50"]).transform(Number).optional(),
  search: z.string().trim().max(80).optional(),
}).strict().transform((value) => ({
  page: value.page ?? 1,
  pageSize: value.pageSize ?? 10,
  search: value.search ?? "",
}));
