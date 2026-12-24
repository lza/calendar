import { NextResponse } from "next/server";
import { adminActivePatchSchema, adminRecordIdSchema } from "@/lib/schemas/admin-api";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { deleteChinaFestival, patchChinaFestival, setChinaFestivalActive } from "@/lib/calendar-integrity";
import {
  chinaFestivalInputSchema,
  chinaFestivalResponseSchema,
  parseChinaFestivalDateRule,
} from "@/lib/schemas/china-festival";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

function toResponse(row: {
  id: string;
  country: string;
  key: string;
  name: string;
  dateRule: unknown;
  dateRuleSchemaVersion: number;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}) {
  return chinaFestivalResponseSchema.parse({
    ...row,
    dateRule: parseChinaFestivalDateRule(row.dateRule, row.dateRuleSchemaVersion),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

export async function PATCH(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ message: "无权访问" }, { status: 403 });
  const params = await context.params;
  const parsedId = adminRecordIdSchema.safeParse(params.id);
  if (!parsedId.success) return NextResponse.json({ message: "节日 ID 格式不合法" }, { status: 422 });
  const id = parsedId.data;
  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) {
    return NextResponse.json({ message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" }, { status: bodyResult.reason === "too_large" ? 413 : 400 });
  }
  const body = bodyResult.value;

  const activePatch = adminActivePatchSchema.safeParse(body);
  if (activePatch.success) {
    try {
      const updated = await setChinaFestivalActive(prisma, user.id, id, activePatch.data.isActive);
      return updated ? NextResponse.json({ success: true }) : NextResponse.json({ message: "节日不存在" }, { status: 404 });
    } catch (error) {
      if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "无权访问" }, { status: 403 });
      return NextResponse.json({ message: "更新失败" }, { status: 500 });
    }
  }

  const parsed = chinaFestivalInputSchema.partial().safeParse(body);
  if (!parsed.success || !Object.keys(parsed.data ?? {}).length) return NextResponse.json({ message: "更新数据不合法" }, { status: 422 });
  try {
    const patch = {
      ...(parsed.data.key !== undefined ? { key: parsed.data.key } : {}),
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.dateRule !== undefined ? { dateRule: parsed.data.dateRule } : {}),
      ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
      ...(parsed.data.sortOrder !== undefined ? { sortOrder: parsed.data.sortOrder } : {}),
    };
    const row = await patchChinaFestival(prisma, user.id, id, patch);
    if (!row) return NextResponse.json({ message: "节日不存在" }, { status: 404 });
    return NextResponse.json(toResponse(row));
  } catch (error) {
    if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "无权访问" }, { status: 403 });
    return NextResponse.json({ message: "节日不存在或标识冲突" }, { status: 404 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ message: "无权访问" }, { status: 403 });
  const params = await context.params;
  const parsedId = adminRecordIdSchema.safeParse(params.id);
  if (!parsedId.success) return NextResponse.json({ message: "节日 ID 格式不合法" }, { status: 422 });
  const id = parsedId.data;
  try {
    const deleted = await deleteChinaFestival(prisma, user.id, id);
    return deleted ? NextResponse.json({ success: true }) : NextResponse.json({ message: "节日不存在" }, { status: 404 });
  } catch (error) {
    if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "无权访问" }, { status: 403 });
    return NextResponse.json({ message: "删除失败" }, { status: 500 });
  }
}
