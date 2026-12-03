import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { yamlImportRequestSchema } from "@/lib/schemas/holiday-import";
import { parseAnnualScheduleYaml } from "@/lib/server/holiday-import";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ message: "只有系统管理员可以导入国务院年度安排" }, { status: 403 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 }); }
  const requestData = yamlImportRequestSchema.safeParse(body);
  if (!requestData.success) return NextResponse.json({ message: "导入文本不合法", issues: requestData.error.issues }, { status: 422 });

  let document;
  try { document = parseAnnualScheduleYaml(requestData.data.yamlText); }
  catch (error) {
    const message = error instanceof Error ? error.message : "YAML 文件解析或格式验证失败";
    return NextResponse.json({ message, issues: error && typeof error === "object" && "issues" in error ? error.issues : undefined }, { status: 422 });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.annualHolidaySchedule.updateMany({ where: { country: "CN", year: document.year, isActive: true }, data: { isActive: false } });
      const created = await tx.annualHolidaySchedule.create({
        data: {
          country: document.country,
          schemaVersion: document.schemaVersion,
          year: document.year,
          version: document.version,
          title: document.title,
          notice: JSON.parse(JSON.stringify(document.notice)),
          holidayPeriods: JSON.parse(JSON.stringify(document.holidayPeriods)),
          makeupWorkdays: JSON.parse(JSON.stringify(document.makeupWorkdays)),
          sourceYaml: requestData.data.yamlText,
          isActive: true,
          importedById: user.id,
        },
      });
      return { id: created.id, version: created.version, year: created.year, holidayCount: document.holidayPeriods.length, makeupCount: document.makeupWorkdays.length };
    });
    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    console.error("Annual schedule import failed", error);
    return NextResponse.json({ message: "导入失败，版本可能已存在，请检查版本号" }, { status: 409 });
  }
}
