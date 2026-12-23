import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/app/generated/prisma/client";
import { getCurrentUser } from "@/lib/session";
import {
  chinaFestivalInputSchema,
  chinaFestivalResponseSchema,
  parseChinaFestivalDateRule,
} from "@/lib/schemas/china-festival";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

async function lockAdmin(tx: Prisma.TransactionClient, userId: string) {
  const rows = await tx.$queryRaw<Array<{ role: "USER" | "ADMIN" }>>`
    SELECT "role" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE
  `;
  if (rows[0]?.role !== "ADMIN") throw new Error("CALENDAR_ADMIN_REQUIRED");
}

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
  const { id } = await context.params;
  const body = await request.json().catch(() => null);

  if (body && typeof body === "object" && "isActive" in body && Object.keys(body).length === 1 && typeof body.isActive === "boolean") {
    try {
      const result = await prisma.$transaction(async (tx) => {
        await lockAdmin(tx, user.id);
        return tx.chinaFestival.updateMany({ where: { id, country: "CN" }, data: { isActive: body.isActive as boolean } });
      });
      return result.count ? NextResponse.json({ success: true }) : NextResponse.json({ message: "节日不存在" }, { status: 404 });
    } catch (error) {
      if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "无权访问" }, { status: 403 });
      return NextResponse.json({ message: "更新失败" }, { status: 500 });
    }
  }

  const parsed = chinaFestivalInputSchema.partial().safeParse(body);
  if (!parsed.success || !Object.keys(parsed.data ?? {}).length) return NextResponse.json({ message: "更新数据不合法" }, { status: 422 });
  try {
    const row = await prisma.$transaction(async (tx) => {
      await lockAdmin(tx, user.id);
      return tx.chinaFestival.update({
        where: { id },
        data: {
          ...parsed.data,
          ...(parsed.data.dateRule ? { dateRuleSchemaVersion: 1 } : {}),
        },
      });
    });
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
  const { id } = await context.params;
  try {
    const result = await prisma.$transaction(async (tx) => {
      await lockAdmin(tx, user.id);
      return tx.chinaFestival.deleteMany({ where: { id, country: "CN" } });
    });
    return result.count ? NextResponse.json({ success: true }) : NextResponse.json({ message: "节日不存在" }, { status: 404 });
  } catch (error) {
    if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "无权访问" }, { status: 403 });
    return NextResponse.json({ message: "删除失败" }, { status: 500 });
  }
}
