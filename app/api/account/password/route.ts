import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, destroyAuthSession, createAuthSession } from "@/lib/session";
import { passwordChangeSchema } from "@/lib/schemas/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const rateLimit = await enforceAuthRateLimit(request, [
    { scope: "change-password:ip", identifier: "$ip", limit: 30, windowMs: 60 * 60 * 1000 },
    { scope: "change-password:user", identifier: current.id, limit: 10, windowMs: 60 * 60 * 1000 },
  ]);
  if (rateLimit) return rateLimit;

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 }); }
  const parsed = passwordChangeSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "密码参数不合法" }, { status: 422 });
  try {
    const account = await prisma.user.findUnique({ where: { id: current.id }, select: { passwordHash: true } });
    if (!account || !(await verifyPassword(parsed.data.currentPassword, account.passwordHash))) {
      return NextResponse.json({ message: "当前密码不正确" }, { status: 400 });
    }
    const passwordHash = await hashPassword(parsed.data.newPassword);
    await prisma.user.update({ where: { id: current.id }, data: { passwordHash } });
    // Revoke every existing session, then issue a fresh session for this browser.
    await prisma.authSession.deleteMany({ where: { userId: current.id } });
    await destroyAuthSession();
    await createAuthSession(current.id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Password change failed", error);
    return NextResponse.json({ message: "密码修改失败，请稍后重试" }, { status: 500 });
  }
}
