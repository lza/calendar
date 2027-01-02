import { db } from "@/lib/db/client";
import { NextResponse } from "next/server";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { yamlImportRequestSchema } from "@/lib/schemas/holiday-import";
import { parseStatutoryRulesYaml } from "@/lib/server/holiday-import";
import { importStatutoryRules, calendarVersionDatabase } from "@/lib/calendar-version-drizzle";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const context = await getCurrentAuthSessionContext(db);
  if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  const user = context.user;
  if (user.role !== "ADMIN") return NextResponse.json({ message: "只有系统管理员可以导入国家法定节日规则" }, { status: 403 });

  const bodyResult = await readLimitedJson(request, 1024 * 1024);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }
  const requestData = yamlImportRequestSchema.safeParse(bodyResult.value);
  if (!requestData.success) return NextResponse.json({ message: "导入文本不合法", issues: requestData.error.issues }, { status: 422 });

  let document;
  try { document = parseStatutoryRulesYaml(requestData.data.yamlText); }
  catch (error) {
    const message = error instanceof Error ? error.message : "YAML 文件解析或格式验证失败";
    return NextResponse.json({ message, issues: error && typeof error === "object" && "issues" in error ? error.issues : undefined }, { status: 422 });
  }

  try {
    const result = await importStatutoryRules(calendarVersionDatabase, user.id, document, requestData.data.yamlText, { sessionId: context.sessionId, deviceId: context.deviceId });
    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    console.error("Statutory rule import failed", error);
    if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") {
      return NextResponse.json({ message: "只有系统管理员可以导入国家法定节日规则" }, { status: 403 });
    }
    return NextResponse.json({ message: "导入失败，版本可能已存在，请检查版本号" }, { status: 409 });
  }
}
