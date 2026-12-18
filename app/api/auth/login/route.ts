import { NextResponse } from "next/server";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { prisma } from "@/lib/prisma";
import { loginSchema } from "@/lib/schemas/auth";
import { verifyPassword } from "@/lib/password";
import { createAuthSession } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const ipLimit = await enforceAuthRateLimit(request, [
      { scope: "login:ip", identifier: "$ip", limit: 30, windowMs: 15 * 60 * 1000 },
    ]);
    if (ipLimit) return ipLimit;

    const bodyResult = await readLimitedJson(request);
    if (!bodyResult.ok) {
      return NextResponse.json(
        { message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
        { status: bodyResult.reason === "too_large" ? 413 : 400 },
      );
    }
    const body = bodyResult.value;
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ message: "登录信息不合法", issues: parsed.error.issues }, { status: 422 });

    const emailLimit = await enforceAuthRateLimit(request, [
      { scope: "login:email", identifier: parsed.data.email, limit: 10, windowMs: 15 * 60 * 1000 },
    ]);
    if (emailLimit) return emailLimit;

    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    const valid = await verifyPassword(parsed.data.password, user?.passwordHash ?? null);
    if (!user || !valid || !user.email) {
      return NextResponse.json({ message: "邮箱或密码不正确" }, { status: 401 });
    }

    await createAuthSession(user.id);
    return NextResponse.json({ user: { id: user.id, email: user.email, nickname: user.nickname, hasAvatar: Boolean(user.avatarMimeType), role: user.role } });
  } catch (error) {
    console.error("Login failed", error);
    return NextResponse.json({ message: "登录失败，请稍后重试" }, { status: 500 });
  }
}
