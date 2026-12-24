import { NextResponse } from "next/server";
import { chinaFestivalAdminQuerySchema } from "@/lib/schemas/admin-api";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { createChinaFestival } from "@/lib/calendar-integrity";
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
  const entries = [...params.entries()];
  if (new Set(entries.map(([key]) => key)).size !== entries.length) {
    return NextResponse.json({ message: "查询参数不能重复" }, { status: 400 });
  }
  const parsedQuery = chinaFestivalAdminQuerySchema.safeParse(Object.fromEntries(entries));
  if (!parsedQuery.success) {
    return NextResponse.json({ message: "分页或搜索参数不合法", issues: parsedQuery.error.issues }, { status: 422 });
  }
  const { page: requestedPage, pageSize, search } = parsedQuery.data;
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
  const bodyResult = await readLimitedJson(req);
  if (!bodyResult.ok) {
    return NextResponse.json({ message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" }, { status: bodyResult.reason === "too_large" ? 413 : 400 });
  }
  const parsed = chinaFestivalInputSchema.safeParse(bodyResult.value);
  if (!parsed.success) return NextResponse.json({ message: "节日数据不合法", issues: parsed.error.issues }, { status: 422 });

  try {
    const row = await createChinaFestival(prisma, user.id, parsed.data);
    return NextResponse.json(toResponse(row), { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "无权访问" }, { status: 403 });
    return NextResponse.json({ message: "节日标识已存在或保存失败" }, { status: 409 });
  }
}
