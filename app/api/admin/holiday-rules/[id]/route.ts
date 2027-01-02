import { db } from "@/lib/db/client";
import { NextResponse } from "next/server";
import { adminActivePatchSchema, adminRecordIdSchema } from "@/lib/schemas/admin-api";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { deleteStatutoryRuleSet, setStatutoryRuleActive, calendarVersionDatabase } from "@/lib/calendar-version-drizzle";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, routeContext: Context) {
  const authContext = await getCurrentAuthSessionContext(db);
  if (!authContext) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  const user = authContext.user;
  if (user.role !== "ADMIN") return NextResponse.json({ message: "只有系统管理员可以管理法定节日规则" }, { status: 403 });
  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }
  const parsedBody = adminActivePatchSchema.safeParse(bodyResult.value);
  if (!parsedBody.success) return NextResponse.json({ message: "isActive 必须是布尔值，且不能包含其他字段" }, { status: 422 });
  const params = await routeContext.params;
  const parsedId = adminRecordIdSchema.safeParse(params.id);
  if (!parsedId.success) return NextResponse.json({ message: "版本 ID 格式不合法" }, { status: 422 });
  const id = parsedId.data;
  try {
    const updated = await setStatutoryRuleActive(calendarVersionDatabase, user.id, id, parsedBody.data.isActive, { sessionId: authContext.sessionId, deviceId: authContext.deviceId });
    if (!updated) return NextResponse.json({ message: "法定节日规则版本不存在" }, { status: 404 });
    return NextResponse.json({ id: updated.id, isActive: updated.isActive });
  } catch (error) {
    if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "只有系统管理员可以管理法定节日规则" }, { status: 403 });
    return NextResponse.json({ message: "更新法定节日规则版本状态失败" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, routeContext: Context) {
  const authContext = await getCurrentAuthSessionContext(db);
  if (!authContext) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  const user = authContext.user;
  if (user.role !== "ADMIN") return NextResponse.json({ message: "只有系统管理员可以删除法定节日规则" }, { status: 403 });
  const params = await routeContext.params;
  const parsedId = adminRecordIdSchema.safeParse(params.id);
  if (!parsedId.success) return NextResponse.json({ message: "版本 ID 格式不合法" }, { status: 422 });
  const id = parsedId.data;
  try {
    const deleted = await deleteStatutoryRuleSet(calendarVersionDatabase, user.id, id, { sessionId: authContext.sessionId, deviceId: authContext.deviceId });
    return deleted
      ? NextResponse.json({ success: true, id })
      : NextResponse.json({ message: "法定节日规则版本不存在" }, { status: 404 });
  } catch (error) {
    if (error instanceof Error && error.message === "CALENDAR_ADMIN_REQUIRED") return NextResponse.json({ message: "只有系统管理员可以删除法定节日规则" }, { status: 403 });
    return NextResponse.json({ message: "删除法定节日规则失败" }, { status: 500 });
  }
}
