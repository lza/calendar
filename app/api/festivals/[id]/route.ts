import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { toDateOnlyDate, toFestivalDto } from "@/lib/festival-dto";
import {
  customFestivalIdSchema,
  customFestivalPatchSchema,
  festivalDeleteResponseSchema,
  customFestivalSchema,
  customFestivalInputSchema,
} from "@/lib/schemas/calendar";

type RouteContext = { params: Promise<{ id: string }> };

export const runtime = "nodejs";

async function resolveId(context: RouteContext) {
  const { id } = await context.params;
  return customFestivalIdSchema.safeParse(id);
}

function editableFestivalWhere(user: { id: string; role: "USER" | "ADMIN" }, id: string) {
  return user.role === "ADMIN"
    ? { id, scope: "PUBLIC" as const }
    : { id, userId: user.id, scope: "PERSONAL" as const };
}

export async function PATCH(request: Request, context: RouteContext) {
  const idResult = await resolveId(context);
  if (!idResult.success) {
    return NextResponse.json({ message: "节日 ID 格式不合法" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 });
  }

  const patch = customFestivalPatchSchema.safeParse(body);
  if (!patch.success) {
    return NextResponse.json({ message: "更新参数不合法", issues: patch.error.issues }, { status: 422 });
  }

  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
    const where = editableFestivalWhere(user, idResult.data);
    const existing = await prisma.customFestival.findFirst({ where });
    if (!existing) return NextResponse.json({ message: "节日不存在或无权修改" }, { status: 404 });

    const merged = customFestivalInputSchema.safeParse({
      name: patch.data.name ?? existing.name,
      startDate: patch.data.startDate ?? existing.startDate.toISOString().slice(0, 10),
      endDate: patch.data.endDate ?? existing.endDate.toISOString().slice(0, 10),
    });
    if (!merged.success) {
      return NextResponse.json({ message: "节日日期范围不合法", issues: merged.error.issues }, { status: 422 });
    }

    const updated = await prisma.customFestival.update({
      where: { id: existing.id },
      data: {
        name: merged.data.name,
        startDate: toDateOnlyDate(merged.data.startDate),
        endDate: toDateOnlyDate(merged.data.endDate),
      },
    });
    const payload = customFestivalSchema.parse(toFestivalDto(updated, true));
    return NextResponse.json(payload);
  } catch (error) {
    console.error("Failed to update custom festival", error);
    return NextResponse.json({ message: "自定义节日更新失败" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const idResult = await resolveId(context);
  if (!idResult.success) {
    return NextResponse.json({ message: "节日 ID 格式不合法" }, { status: 400 });
  }

  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
    const deleted = await prisma.customFestival.deleteMany({
      where: editableFestivalWhere(user, idResult.data),
    });
    if (deleted.count === 0) return NextResponse.json({ message: "节日不存在或无权删除" }, { status: 404 });
    const response = festivalDeleteResponseSchema.parse({ success: true, id: idResult.data });
    return NextResponse.json(response);
  } catch (error) {
    console.error("Failed to delete custom festival", error);
    return NextResponse.json({ message: "自定义节日删除失败" }, { status: 500 });
  }
}
