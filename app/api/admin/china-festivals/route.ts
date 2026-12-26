import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { authAuditEvent } from "@/lib/db/schema";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";
import { chinaFestivalAdminQuerySchema } from "@/lib/schemas/admin-api";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { getCurrentUser } from "@/lib/session";
import { createChinaFestival, listChinaFestivalsAdmin } from "@/lib/calendar-drizzle";
import {
  chinaFestivalInputSchema,
  chinaFestivalResponseSchema,
  parseChinaFestivalDateRule,
} from "@/lib/schemas/china-festival";

export const runtime = "nodejs";

async function admin() {
  const current = await getCurrentUser();
  return current?.role === "ADMIN" ? current : null;
}

function toResponse(row: {
  id: string; country: string; key: string; name: string; dateRule: unknown;
  dateRuleSchemaVersion: number; description: string | null; isActive: boolean;
  sortOrder: number; createdAt: Date; updatedAt: Date;
}) {
  return chinaFestivalResponseSchema.parse({
    ...row,
    dateRule: parseChinaFestivalDateRule(row.dateRule, row.dateRuleSchemaVersion),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

export async function GET(req: Request) {
  const current = await admin();
  if (!current) return NextResponse.json({ message: "无权访问" }, { status: 403 });
  const params = new URL(req.url).searchParams;
  const entries = [...params.entries()];
  if (new Set(entries.map(([key]) => key)).size !== entries.length) {
    return NextResponse.json({ message: "查询参数不能重复" }, { status: 400 });
  }
  const parsed = chinaFestivalAdminQuerySchema.safeParse(Object.fromEntries(entries));
  if (!parsed.success) return NextResponse.json({ message: "分页或搜索参数不合法", issues: parsed.error.issues }, { status: 422 });
  const result = await db.transaction(async (tx) => {
    const listed = await listChinaFestivalsAdmin(parsed.data.page, parsed.data.pageSize, parsed.data.search, tx);
    await tx.insert(authAuditEvent).values({
      id: randomUUID(), userId: current.id, eventType: "ADMIN_CHINA_FESTIVALS_LISTED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("ADMIN_CHINA_FESTIVALS_LISTED", {
        itemCount: listed.items.length, page: listed.page, pageSize: listed.pageSize,
        operationKey: "calendar.admin.chinafestivals.get",
      }),
    });
    return listed;
  });
  return NextResponse.json({ ...result, items: result.items.map(toResponse) });
}

export async function POST(req: Request) {
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  if (current.role !== "ADMIN") return NextResponse.json({ message: "无权访问" }, { status: 403 });
  const bodyResult = await readLimitedJson(req);
  if (!bodyResult.ok) return NextResponse.json({ message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" }, { status: bodyResult.reason === "too_large" ? 413 : 400 });
  const parsed = chinaFestivalInputSchema.safeParse(bodyResult.value);
  if (!parsed.success) return NextResponse.json({ message: "节日数据不合法", issues: parsed.error.issues }, { status: 422 });
  try {
    const row = await createChinaFestival(current.id, parsed.data);
    return NextResponse.json(toResponse(row), { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "无权访问" }, { status: 403 });
    return NextResponse.json({ message: "节日标识已存在或保存失败" }, { status: 409 });
  }
}
