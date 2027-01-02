import { db } from "@/lib/db/client";
import { NextResponse } from "next/server";
import { adminActivePatchSchema, adminRecordIdSchema } from "@/lib/schemas/admin-api";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { deleteChinaFestival, patchChinaFestival, setChinaFestivalActive } from "@/lib/calendar-drizzle";
import {
  chinaFestivalInputSchema,
  chinaFestivalResponseSchema,
  parseChinaFestivalDateRule,
} from "@/lib/schemas/china-festival";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

function toResponse(row: {
  id: string; country: string; key: string; name: string; dateRule: unknown;
  dateRuleSchemaVersion: number; description: string | null; isActive: boolean;
  sortOrder: number; createdAt: Date; updatedAt: Date;
}) {
  return chinaFestivalResponseSchema.parse({
    ...row,
    dateRule: parseChinaFestivalDateRule(row.dateRule, row.dateRuleSchemaVersion),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

export async function PATCH(request: Request, routeContext: Context) {
  const authContext = await getCurrentAuthSessionContext(db);
  if (!authContext) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  const current = authContext.user;
  if (current.role !== "ADMIN") return NextResponse.json({ message: "无权访问" }, { status: 403 });
  const { id: rawId } = await routeContext.params;
  const parsedId = adminRecordIdSchema.safeParse(rawId);
  if (!parsedId.success) return NextResponse.json({ message: "节日 ID 格式不合法" }, { status: 422 });
  const id = parsedId.data;
  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) return NextResponse.json({ message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" }, { status: bodyResult.reason === "too_large" ? 413 : 400 });
  const body = bodyResult.value;
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length === 0) {
    return NextResponse.json({ message: "更新数据不合法" }, { status: 422 });
  }
  const activePatch = adminActivePatchSchema.safeParse(body);
  if (activePatch.success) {
    try {
      const updated = await setChinaFestivalActive(current.id, id, activePatch.data.isActive, db, { sessionId: authContext.sessionId, deviceId: authContext.deviceId });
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
    const row = await patchChinaFestival(current.id, id, patch, db, { sessionId: authContext.sessionId, deviceId: authContext.deviceId });
    return row ? NextResponse.json(toResponse(row)) : NextResponse.json({ message: "节日不存在" }, { status: 404 });
  } catch (error) {
    if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "无权访问" }, { status: 403 });
    return NextResponse.json({ message: "节日不存在或标识冲突" }, { status: 404 });
  }
}

export async function DELETE(_request: Request, routeContext: Context) {
  const authContext = await getCurrentAuthSessionContext(db);
  if (!authContext) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  const current = authContext.user;
  if (current.role !== "ADMIN") return NextResponse.json({ message: "无权访问" }, { status: 403 });
  const { id: rawId } = await routeContext.params;
  const parsedId = adminRecordIdSchema.safeParse(rawId);
  if (!parsedId.success) return NextResponse.json({ message: "节日 ID 格式不合法" }, { status: 422 });
  try {
    const deleted = await deleteChinaFestival(current.id, parsedId.data, db, { sessionId: authContext.sessionId, deviceId: authContext.deviceId });
    return deleted ? NextResponse.json({ success: true }) : NextResponse.json({ message: "节日不存在" }, { status: 404 });
  } catch (error) {
    if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "无权访问" }, { status: 403 });
    return NextResponse.json({ message: "删除失败" }, { status: 500 });
  }
}
