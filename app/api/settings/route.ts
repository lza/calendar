import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { calendarSettingsResponseSchema, calendarSettingsSchema } from "@/lib/schemas/calendar";

export const runtime = "nodejs";

export async function PATCH(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 });
  }

  const parsed = calendarSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: "日历设置参数不合法", issues: parsed.error.issues }, { status: 422 });
  }

  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
    const userId = user.id;
    const settings = await prisma.calendarSettings.upsert({
      where: { userId },
      create: { userId, ...parsed.data },
      update: parsed.data,
    });
    const response = calendarSettingsResponseSchema.parse({
      ...parsed.data,
      updatedAt: settings.updatedAt.toISOString(),
    });
    return NextResponse.json(response);
  } catch (error) {
    console.error("Failed to save calendar settings", error);
    return NextResponse.json({ message: "设置保存失败，请检查数据库连接后重试" }, { status: 500 });
  }
}
