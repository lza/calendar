import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ message: "只有系统管理员可以管理年度调休安排" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 }); }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return NextResponse.json({ message: "isActive 必须是布尔值" }, { status: 422 });
  const payload = body as Record<string, unknown>;
  const isActive = payload.isActive;
  if (typeof isActive !== "boolean" || Object.keys(payload).length !== 1) return NextResponse.json({ message: "isActive 必须是布尔值" }, { status: 422 });
  const { id } = await context.params;
  const current = await prisma.annualHolidaySchedule.findUnique({ where: { id } });
  if (!current) return NextResponse.json({ message: "年度调休安排版本不存在" }, { status: 404 });
  try {
    const updated = await prisma.$transaction(async (tx) => {
      if (isActive) await tx.annualHolidaySchedule.updateMany({ where: { country: current.country, year: current.year, isActive: true, id: { not: id } }, data: { isActive: false } });
      return tx.annualHolidaySchedule.update({ where: { id }, data: { isActive: isActive } });
    });
    return NextResponse.json({ id: updated.id, isActive: updated.isActive });
  } catch { return NextResponse.json({ message: "更新年度调休安排版本状态失败" }, { status: 500 }); }
}

export async function DELETE(_request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ message: "只有系统管理员可以删除年度调休安排" }, { status: 403 });
  const { id } = await context.params;
  const current = await prisma.annualHolidaySchedule.findUnique({ where: { id }, select: { id: true } });
  if (!current) return NextResponse.json({ message: "年度调休安排版本不存在" }, { status: 404 });
  await prisma.annualHolidaySchedule.delete({ where: { id } });
  return NextResponse.json({ success: true, id });
}
