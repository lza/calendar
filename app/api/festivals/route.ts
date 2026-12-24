import { NextResponse } from "next/server";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { toFestivalDto } from "@/lib/festival-dto";
import { createCustomFestival, listVisibleCustomFestivals } from "@/lib/calendar-integrity";
import {
  customFestivalInputSchema,
  customFestivalQuerySchema,
  customFestivalSchema,
} from "@/lib/schemas/calendar";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = customFestivalQuerySchema.safeParse(Object.fromEntries(searchParams.entries()));
  if (!query.success) {
    return NextResponse.json({ message: "查询参数不合法", issues: query.error.issues }, { status: 422 });
  }

  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
    const year = query.data.year;

    if (user.role === "ADMIN") {
      const pageSize = query.data.pageSize ?? 10;
      const requestedPage = query.data.page ?? 1;
      const search = query.data.search ?? "";
      const where = {
        AND: [
          { scope: "PUBLIC" as const },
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

    const visibleRows = await listVisibleCustomFestivals(prisma, user.id);
    const rows = year
      ? visibleRows.filter((row) =>
          row.startDate <= new Date(Date.UTC(year, 11, 31)) &&
          row.endDate >= new Date(Date.UTC(year, 0, 1)),
        )
      : visibleRows;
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
  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) {
    return NextResponse.json({ message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" }, { status: bodyResult.reason === "too_large" ? 413 : 400 });
  }
  const parsed = customFestivalInputSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json({ message: "节日信息不合法", issues: parsed.error.issues }, { status: 422 });
  }

  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
    const created = await createCustomFestival(prisma, user.id, parsed.data);
    return NextResponse.json(customFestivalSchema.parse(toFestivalDto(created, true)), { status: 201 });
  } catch (error) {
    console.error("Failed to create custom festival", error);
    return NextResponse.json({ message: "自定义节日创建失败" }, { status: 500 });
  }
}
