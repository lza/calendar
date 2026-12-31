import { db } from "@/lib/db/client";
import { NextResponse } from "next/server";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { calendarSettingsResponseSchema, calendarSettingsSchema } from "@/lib/schemas/calendar";
import { upsertCalendarSettings } from "@/lib/calendar-drizzle";

export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) {
    return NextResponse.json({ message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" }, { status: bodyResult.reason === "too_large" ? 413 : 400 });
  }
  const parsed = calendarSettingsSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json({ message: "日历设置参数不合法", issues: parsed.error.issues }, { status: 422 });
  }
  try {
    const context = await getCurrentAuthSessionContext(db);
    if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401 });
    const settings = await upsertCalendarSettings(context.user.id, parsed.data, db, { sessionId: context.sessionId, deviceId: context.deviceId });
    return NextResponse.json(calendarSettingsResponseSchema.parse({
      ...parsed.data,
      updatedAt: settings.updatedAt.toISOString(),
    }));
  } catch (error) {
    console.error("Failed to save calendar settings", error);
    return NextResponse.json({ message: "设置保存失败，请检查数据库连接后重试" }, { status: 500 });
  }
}
