import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ message: "只有系统管理员可以管理法定节日规则" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 }); }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return NextResponse.json({ message: "isActive 必须是布尔值" }, { status: 422 });
  const payload = body as Record<string, unknown>;
  const isActive = payload.isActive;
  if (typeof isActive !== "boolean" || Object.keys(payload).length !== 1) return NextResponse.json({ message: "isActive 必须是布尔值" }, { status: 422 });
  const { id } = await context.params;
  const current = await prisma.statutoryRuleSet.findUnique({ where: { id } });
  if (!current) return NextResponse.json({ message: "法定节日规则版本不存在" }, { status: 404 });
  try {
    const updated = await prisma.$transaction(async (tx) => {
      if (isActive) await tx.statutoryRuleSet.updateMany({
        where: { country: current.country, isActive: true, id: { not: id }, effectiveFrom: { lte: current.effectiveTo ?? new Date("9999-12-31T00:00:00.000Z") }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: current.effectiveFrom } }] },
        data: { isActive: false },
      });
      return tx.statutoryRuleSet.update({ where: { id }, data: { isActive: isActive } });
    });
    return NextResponse.json({ id: updated.id, isActive: updated.isActive });
  } catch { return NextResponse.json({ message: "更新法定节日规则版本状态失败" }, { status: 500 }); }
}

export async function DELETE(_request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ message: "只有系统管理员可以删除法定节日规则" }, { status: 403 });
  const { id } = await context.params;
  const current = await prisma.statutoryRuleSet.findUnique({ where: { id }, select: { id: true } });
  if (!current) return NextResponse.json({ message: "法定节日规则版本不存在" }, { status: 404 });
  await prisma.statutoryRuleSet.delete({ where: { id } });
  return NextResponse.json({ success: true, id });
}
