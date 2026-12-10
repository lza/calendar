import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { toDateOnlyDate, toFestivalDto } from "@/lib/festival-dto";
import {
  customFestivalInputSchema,
  customFestivalQuerySchema,
  customFestivalSchema,
} from "@/lib/schemas/calendar";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawQuery = Object.fromEntries(searchParams.entries());
  const query = customFestivalQuerySchema.safeParse(rawQuery);
  if (!query.success) {
    return NextResponse.json({ message: "查询参数不合法", issues: query.error.issues }, { status: 422 });
  }

  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

    // Admins manage all shared festivals. Ordinary users see only their own
    // personal festivals plus PUBLIC festivals created by an administrator.
    const visibilityWhere = user.role === "ADMIN"
      ? { scope: "PUBLIC" as const }
      : {
          OR: [
            { userId: user.id, scope: "PERSONAL" as const },
            { scope: "PUBLIC" as const, user: { is: { role: "ADMIN" as const } } },
          ],
        };
    const year = query.data.year;

    if (user.role === "ADMIN") {
      const pageSize = query.data.pageSize ?? 10;
      const requestedPage = query.data.page ?? 1;
      const search = query.data.search ?? "";
      const where = {
        AND: [
          visibilityWhere,
          ...(year ? [{
            startDate: { lte: new Date(Date.UTC(year, 11, 31)) },
            endDate: { gte: new Date(Date.UTC(year, 0, 1)) },
          }] : []),
          ...(search ? [{ name: { contains: search, mode: "insensitive" as const } }] : []),
        ],
      };
      const total = await prisma.customFestival.count({ where });
      const totalPages = Math.ceil(total / pageSize);
      const page = totalPages === 0 ? 1 : Math.min(requestedPage, totalPages);
      const rows = await prisma.customFestival.findMany({
        where,
        orderBy: [{ startDate: "asc" }, { name: "asc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      });
      const payload = rows.map((row) => toFestivalDto(row, true));
      const parsed = customFestivalSchema.array().safeParse(payload);
      if (!parsed.success) throw new Error("Database festival data failed response validation");
      return NextResponse.json({ items: parsed.data, total, page, pageSize, totalPages });
    }

    const rows = await prisma.customFestival.findMany({
      where: year
        ? {
            AND: [
              visibilityWhere,
              {
                startDate: { lte: new Date(Date.UTC(year, 11, 31)) },
                endDate: { gte: new Date(Date.UTC(year, 0, 1)) },
              },
            ],
          }
        : visibilityWhere,
      orderBy: [{ startDate: "asc" }, { name: "asc" }],
    });
    const payload = rows.map((row) => toFestivalDto(
      row,
      row.userId === user.id && row.scope === "PERSONAL",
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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 });
  }

  const parsed = customFestivalInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: "节日信息不合法", issues: parsed.error.issues }, { status: 422 });
  }

  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

    // Role determines visibility on the server; clients cannot choose scope.
    const scope = user.role === "ADMIN" ? "PUBLIC" : "PERSONAL";
    const created = await prisma.customFestival.create({
      data: {
        userId: user.id,
        name: parsed.data.name,
        startDate: toDateOnlyDate(parsed.data.startDate),
        endDate: toDateOnlyDate(parsed.data.endDate),
        scope,
      },
    });
    const payload = customFestivalSchema.parse(toFestivalDto(created, true));
    return NextResponse.json(payload, { status: 201 });
  } catch (error) {
    console.error("Failed to create custom festival", error);
    return NextResponse.json({ message: "自定义节日创建失败" }, { status: 500 });
  }
}
