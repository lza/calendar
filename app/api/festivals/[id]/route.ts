import { db } from "@/lib/db/client";
import { NextResponse } from "next/server";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { toFestivalDto } from "@/lib/festival-dto";
import { deleteCustomFestival, patchCustomFestival } from "@/lib/calendar-drizzle";
import { customFestivalIdSchema, customFestivalPatchSchema, festivalDeleteResponseSchema, customFestivalSchema } from "@/lib/schemas/calendar";

type RouteContext = { params: Promise<{ id: string }> };
export const runtime = "nodejs";

async function resolveId(context: RouteContext) {
  const { id } = await context.params;
  return customFestivalIdSchema.safeParse(id);
}

export async function PATCH(request: Request, context: RouteContext) {
  const idResult = await resolveId(context);
  if (!idResult.success) return NextResponse.json({ message: "节日 ID 格式不合法" }, { status: 400 });
  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) return NextResponse.json({ message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" }, { status: bodyResult.reason === "too_large" ? 413 : 400 });
  const patch = customFestivalPatchSchema.safeParse(bodyResult.value);
  if (!patch.success) return NextResponse.json({ message: "更新参数不合法", issues: patch.error.issues }, { status: 422 });
  try {
    const context = await getCurrentAuthSessionContext(db);
    if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401 });
    const current = context.user;
    const normalizedPatch = {
      ...(patch.data.name !== undefined ? { name: patch.data.name } : {}),
      ...(patch.data.startDate !== undefined ? { startDate: patch.data.startDate } : {}),
      ...(patch.data.endDate !== undefined ? { endDate: patch.data.endDate } : {}),
    };
    const result = await patchCustomFestival(current.id, idResult.data, normalizedPatch, db, { sessionId: context.sessionId, deviceId: context.deviceId });
    if (result.kind === "not-found") return NextResponse.json({ message: "节日不存在或无权修改" }, { status: 404 });
    if (result.kind === "invalid") return NextResponse.json({ message: "节日日期范围不合法", issues: result.issues }, { status: 422 });
    return NextResponse.json(customFestivalSchema.parse(toFestivalDto(result.row, true)));
  } catch (error) {
    console.error("Failed to update custom festival", error);
    return NextResponse.json({ message: "自定义节日更新失败" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const idResult = await resolveId(context);
  if (!idResult.success) return NextResponse.json({ message: "节日 ID 格式不合法" }, { status: 400 });
  try {
    const context = await getCurrentAuthSessionContext(db);
    if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401 });
    const current = context.user;
    const deleted = await deleteCustomFestival(current.id, idResult.data, db, { sessionId: context.sessionId, deviceId: context.deviceId });
    if (!deleted) return NextResponse.json({ message: "节日不存在或无权删除" }, { status: 404 });
    return NextResponse.json(festivalDeleteResponseSchema.parse({ success: true, id: idResult.data }));
  } catch (error) {
    console.error("Failed to delete custom festival", error);
    return NextResponse.json({ message: "自定义节日删除失败" }, { status: 500 });
  }
}
