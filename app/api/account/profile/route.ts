import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { profilePatchSchema } from "@/lib/schemas/auth";
export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 }); }
  const parsed = profilePatchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "个人信息不合法" }, { status: 422 });
  try {
    const user = await prisma.user.update({
      where: { id: current.id },
      data: { nickname: parsed.data.nickname, avatarUrl: parsed.data.avatarUrl },
      select: { id: true, email: true, nickname: true, avatarUrl: true, role: true },
    });
    return NextResponse.json({ user });
  } catch (error) {
    console.error("Profile update failed", error);
    return NextResponse.json({ message: "个人信息保存失败，请稍后重试" }, { status: 500 });
  }
}
