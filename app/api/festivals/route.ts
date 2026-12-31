import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";

import { readLimitedJson } from "@/lib/security/read-limited-json";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { toFestivalDto } from "@/lib/festival-dto";
import { createCustomFestival, listPublicCustomFestivalsAdminWithAudit, listVisibleCustomFestivals } from "@/lib/calendar-drizzle";
import { customFestivalInputSchema, customFestivalQuerySchema, customFestivalSchema } from "@/lib/schemas/calendar";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const query = customFestivalQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams.entries()));
  if (!query.success) return NextResponse.json({ message: "查询参数不合法", issues: query.error.issues }, { status: 422 });
  try {
    const context = await getCurrentAuthSessionContext(db);
    if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401 });
    const current = context.user;
    if (current.role === "ADMIN") {
      const result = await listPublicCustomFestivalsAdminWithAudit(
        current.id, query.data.year, query.data.page ?? 1, query.data.pageSize ?? 10, query.data.search ?? "", db, { sessionId: context.sessionId, deviceId: context.deviceId },
      );
      const parsed = customFestivalSchema.array().safeParse(result.items.map((row) => toFestivalDto(row, true)));
      if (!parsed.success) throw new Error("Database festival data failed response validation");
      return NextResponse.json({ ...result, items: parsed.data });
    }
    const visible = await listVisibleCustomFestivals(current.id, db, "calendar.festivals.get", { sessionId: context.sessionId, deviceId: context.deviceId });
    const year = query.data.year;
    const rows = year ? visible.items.filter((row) =>
      row.startDate <= new Date(Date.UTC(year, 11, 31)) && row.endDate >= new Date(Date.UTC(year, 0, 1)),
    ) : visible.items;
    const payload = rows.map((row) => toFestivalDto(
      row,
      visible.role === "ADMIN" || (row.userId === current.id && row.scope === "PERSONAL"),
    ));
    const parsed = customFestivalSchema.array().safeParse(payload);
    if (!parsed.success) throw new Error("Database festival data failed response validation");
    return NextResponse.json(parsed.data);
  } catch (error) {
    console.error("Failed to list custom festivals", error);
    return NextResponse.json({ message: "自定义节日读取失败" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) return NextResponse.json({ message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" }, { status: bodyResult.reason === "too_large" ? 413 : 400 });
  const parsed = customFestivalInputSchema.safeParse(bodyResult.value);
  if (!parsed.success) return NextResponse.json({ message: "节日信息不合法", issues: parsed.error.issues }, { status: 422 });
  try {
    const context = await getCurrentAuthSessionContext(db);
    if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401 });
    const current = context.user;
    const created = await createCustomFestival(current.id, parsed.data, db, { sessionId: context.sessionId, deviceId: context.deviceId });
    return NextResponse.json(customFestivalSchema.parse(toFestivalDto(created, true)), { status: 201 });
  } catch (error) {
    console.error("Failed to create custom festival", error);
    return NextResponse.json({ message: "自定义节日创建失败" }, { status: 500 });
  }
}
