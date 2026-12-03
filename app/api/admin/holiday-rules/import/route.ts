import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { yamlImportRequestSchema } from "@/lib/schemas/holiday-import";
import { parseStatutoryRulesYaml } from "@/lib/server/holiday-import";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ message: "只有系统管理员可以导入国家法定节日规则" }, { status: 403 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 }); }
  const requestData = yamlImportRequestSchema.safeParse(body);
  if (!requestData.success) return NextResponse.json({ message: "导入文本不合法", issues: requestData.error.issues }, { status: 422 });

  let document;
  try { document = parseStatutoryRulesYaml(requestData.data.yamlText); }
  catch (error) {
    const message = error instanceof Error ? error.message : "YAML 文件解析或格式验证失败";
    return NextResponse.json({ message, issues: error && typeof error === "object" && "issues" in error ? error.issues : undefined }, { status: 422 });
  }

  try {
    const effectiveFrom = new Date(`${document.legalBasis.effectiveFrom}T00:00:00.000Z`);
    const effectiveTo = document.legalBasis.effectiveTo ? new Date(`${document.legalBasis.effectiveTo}T00:00:00.000Z`) : null;
    const result = await prisma.$transaction(async (tx) => {
      const previous = await tx.statutoryRuleSet.findMany({ where: { country: "CN", isActive: true } });
      const nextDay = new Date(effectiveFrom);
      nextDay.setUTCDate(nextDay.getUTCDate() - 1);
      for (const row of previous) {
        const sameStart = row.effectiveFrom.getTime() === effectiveFrom.getTime();
        const startsBeforeIncoming = row.effectiveFrom < effectiveFrom;
        const overlapsIncomingStart = (!row.effectiveTo || row.effectiveTo >= effectiveFrom);
        const incomingCoversLaterVersion = !effectiveTo || row.effectiveFrom <= effectiveTo;
        if (sameStart) {
          await tx.statutoryRuleSet.update({ where: { id: row.id }, data: { isActive: false } });
        } else if (startsBeforeIncoming && overlapsIncomingStart) {
          // Close the preceding effective period instead of creating a gap in the rule timeline.
          await tx.statutoryRuleSet.update({ where: { id: row.id }, data: { effectiveTo: nextDay } });
        } else if (row.effectiveFrom > effectiveFrom && incomingCoversLaterVersion) {
          await tx.statutoryRuleSet.update({ where: { id: row.id }, data: { isActive: false } });
        }
      }
      const created = await tx.statutoryRuleSet.create({
        data: {
          country: document.country,
          schemaVersion: document.schemaVersion,
          version: document.version,
          title: document.title,
          legalBasis: JSON.parse(JSON.stringify(document.legalBasis)),
          effectiveFrom,
          effectiveTo,
          rules: JSON.parse(JSON.stringify(document.rules)),
          sourceYaml: requestData.data.yamlText,
          isActive: true,
          importedById: user.id,
        },
      });
      return { id: created.id, version: created.version, effectiveFrom: document.legalBasis.effectiveFrom, count: document.rules.length };
    });
    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    console.error("Statutory rule import failed", error);
    return NextResponse.json({ message: "导入失败，版本可能已存在，请检查版本号" }, { status: 409 });
  }
}
