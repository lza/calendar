import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendPasswordResetEmail } from "@/lib/password-reset-email";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { z } from "zod";

export const runtime = "nodejs";
const requestSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()).refine((value) => value.length <= 254) }).strict();
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function POST(request: Request) {
  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "forgot-password:ip", identifier: "$ip", limit: 10, windowMs: 60 * 60 * 1000 },
  ]);
  if (ipLimit) return ipLimit;

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 }); }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: "请输入有效的邮箱地址" }, { status: 422 });

  const emailLimit = await enforceAuthRateLimit(request, [
    { scope: "forgot-password:email", identifier: parsed.data.email, limit: 3, windowMs: 60 * 60 * 1000 },
  ]);
  if (emailLimit) return emailLimit;

  try {
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { id: true, email: true } });
    if (user?.email && user.id) {
      const recentRequest = await prisma.passwordResetToken.findFirst({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 60 * 1000) } } });
      if (!recentRequest) {
        const token = randomBytes(32).toString("hex");
        const tokenHash = hashToken(token);
        await prisma.$transaction([
          prisma.passwordResetToken.deleteMany({ where: { userId: user.id } }),
          prisma.passwordResetToken.create({ data: { tokenHash, userId: user.id, expiresAt: new Date(Date.now() + 30 * 60 * 1000) } }),
        ]);
        const baseUrl = process.env.APP_URL;
        if (!baseUrl) throw new Error("APP_URL 未配置");
        const resetUrl = new URL(`/reset-password?token=${encodeURIComponent(token)}`, baseUrl).toString();
        try { await sendPasswordResetEmail(user.email, resetUrl); }
        catch (error) {
          await prisma.passwordResetToken.deleteMany({ where: { tokenHash } });
          console.error("Unable to deliver password reset email", error);
        }
      }
    }
    return NextResponse.json({ message: "如果该邮箱已注册，你将收到一封密码重置邮件。请检查收件箱。" });
  } catch (error) {
    console.error("Password recovery request failed", error);
    return NextResponse.json({ message: "如果该邮箱已注册，你将收到一封密码重置邮件。请检查收件箱。" });
  }
}
