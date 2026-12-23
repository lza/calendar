import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import {
  chinaFestivalInputSchema,
  chinaFestivalResponseSchema,
  parseChinaFestivalDateRule,
} from "@/lib/schemas/china-festival";

export const runtime = "nodejs";

async function admin() {
  const user = await getCurrentUser();
  return user?.role === "ADMIN" ? user : null;
}

function positiveInteger(value: string | null, fallback: number) {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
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

export async function GET(req: Request) {
  if (!await admin()) return NextResponse.json({ message: "无权访问" }, { status: 403 });
  const params = new URL(req.url).searchParams;
  const requestedPage = positiveInteger(params.get("page"), 1);
  const requestedPageSize = positiveInteger(params.get("pageSize"), 10);
  const pageSize = [10, 20, 50].includes(requestedPageSize) ? requestedPageSize : 10;
  const search = (params.get("search") ?? "").trim().slice(0, 80);
  const where = {
    country: "CN",
    ...(search ? {
      OR: [
        { name: { contains: search, mode: "insensitive" as const } },
        { key: { contains: search, mode: "insensitive" as const } },
      ],
    } : {}),
  };
  const total = await prisma.chinaFestival.count({ where });
  const totalPages = Math.ceil(total / pageSize);
  const page = totalPages === 0 ? 1 : Math.min(requestedPage, totalPages);
  const rows = await prisma.chinaFestival.findMany({
    where,
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  const items = rows.map(toResponse);
  return NextResponse.json({ items, total, page, pageSize, totalPages });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ message: "无权访问" }, { status: 403 });
  const parsed = chinaFestivalInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: "节日数据不合法", issues: parsed.error.issues }, { status: 422 });

  try {
    const row = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ role: "USER" | "ADMIN" }>>`
        SELECT "role" FROM "User" WHERE "id" = ${user.id}::uuid FOR UPDATE
      `;
      if (rows[0]?.role !== "ADMIN") throw new Error("CALENDAR_ADMIN_REQUIRED");
      return tx.chinaFestival.create({
        data: { ...parsed.data, country: "CN", dateRuleSchemaVersion: 1 },
      });
    });
    return NextResponse.json(toResponse(row), { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "无权访问" }, { status: 403 });
    return NextResponse.json({ message: "节日标识已存在或保存失败" }, { status: 409 });
  }
}
