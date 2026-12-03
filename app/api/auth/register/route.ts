import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { registerSchema } from "@/lib/schemas/auth";
import { hashPassword } from "@/lib/password";
import { createAuthSession } from "@/lib/session";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 }); }
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: "注册信息不合法", issues: parsed.error.issues }, { status: 422 });

  try {
    const existing = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { id: true } });
    if (existing) return NextResponse.json({ message: "该邮箱已注册，请直接登录" }, { status: 409 });
    const passwordHash = await hashPassword(parsed.data.password);
    const user = await prisma.user.create({
      data: {
        email: parsed.data.email,
        passwordHash,
        role: "USER",
        settings: { create: {} },
      },
      select: { id: true, email: true, role: true },
    });
    await createAuthSession(user.id);
    return NextResponse.json({ user: { id: user.id, email: user.email ?? parsed.data.email, role: user.role } }, { status: 201 });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return NextResponse.json({ message: "该邮箱已注册" }, { status: 409 });
    }
    console.error("Registration failed", error);
    return NextResponse.json({ message: "注册失败，请检查数据库配置后重试" }, { status: 500 });
  }
}
