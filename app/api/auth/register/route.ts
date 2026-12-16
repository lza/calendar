import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { registerSchema } from "@/lib/schemas/auth";
import { hashPassword } from "@/lib/password";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
export const runtime = "nodejs";

const REGISTRATION_RESPONSE = {
  message: "如果该邮箱尚未注册，账号创建成功后即可登录；如果已注册，请直接登录或找回密码。",
};

export async function POST(request: Request) {
  try {
    const ipLimit = await enforceAuthRateLimit(request, [
      { scope: "register:ip", identifier: "$ip", limit: 8, windowMs: 60 * 60 * 1000 },
    ]);
    if (ipLimit) return ipLimit;

    let body: unknown;
    try { body = await request.json(); } catch { return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 }); }
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ message: "注册信息不合法", issues: parsed.error.issues }, { status: 422 });

    const emailLimit = await enforceAuthRateLimit(request, [
      { scope: "register:email", identifier: parsed.data.email, limit: 5, windowMs: 60 * 60 * 1000 },
    ]);
    if (emailLimit) return emailLimit;

    // Perform the password KDF before checking account existence so duplicate
    // addresses do not take the obvious fast path.
    const passwordHash = await hashPassword(parsed.data.password);
    const existing = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { id: true } });
    if (existing) return NextResponse.json(REGISTRATION_RESPONSE, { status: 200 });

    try {
      await prisma.user.create({
        data: { email: parsed.data.email, passwordHash, nickname: parsed.data.nickname, role: "USER", settings: { create: {} } },
        select: { id: true },
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
        // A concurrent registration may win after the existence check.
        return NextResponse.json(REGISTRATION_RESPONSE, { status: 200 });
      }
      throw error;
    }

    return NextResponse.json(REGISTRATION_RESPONSE, { status: 200 });
  } catch (error) {
    console.error("Registration failed", error);
    return NextResponse.json({ message: "注册失败，请检查数据库配置后重试" }, { status: 500 });
  }
}
