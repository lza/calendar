import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { deleteStatutoryRuleSet, setStatutoryRuleActive } from "@/lib/calendar-integrity";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ message: "只有系统管理员可以管理法定节日规则" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 }); }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return NextResponse.json({ message: "isActive 必须是布尔值" }, { status: 422 });
  const payload = body as Record<string, unknown>;
  if (typeof payload.isActive !== "boolean" || Object.keys(payload).length !== 1) return NextResponse.json({ message: "isActive 必须是布尔值" }, { status: 422 });
  const { id } = await context.params;
  try {
    const updated = await setStatutoryRuleActive(prisma, user.id, id, payload.isActive);
    if (!updated) return NextResponse.json({ message: "法定节日规则版本不存在" }, { status: 404 });
    return NextResponse.json({ id: updated.id, isActive: updated.isActive });
  } catch (error) {
    if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "只有系统管理员可以管理法定节日规则" }, { status: 403 });
    return NextResponse.json({ message: "更新法定节日规则版本状态失败" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ message: "只有系统管理员可以删除法定节日规则" }, { status: 403 });
  const { id } = await context.params;
  try {
    const deleted = await deleteStatutoryRuleSet(prisma, user.id, id);
    return deleted
      ? NextResponse.json({ success: true, id })
      : NextResponse.json({ message: "法定节日规则版本不存在" }, { status: 404 });
  } catch (error) {
    if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "只有系统管理员可以删除法定节日规则" }, { status: 403 });
    return NextResponse.json({ message: "删除法定节日规则失败" }, { status: 500 });
  }
}
