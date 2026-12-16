import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/password";
import { passwordSchema } from "@/lib/schemas/auth";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { revokeUserAuthSessions } from "@/lib/security/auth-persistence";
import { z } from "zod";

export const runtime = "nodejs";
const resetSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/i), password: passwordSchema }).strict();
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function POST(request: Request) {
  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "reset-password:ip", identifier: "$ip", limit: 10, windowMs: 60 * 60 * 1000 },
  ]);
  if (ipLimit) return ipLimit;

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "请求内容必须是合法 JSON" }, { status: 400 }); }
  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "重置信息不合法" }, { status: 422 });

  try {
    const tokenHash = hashToken(parsed.data.token);
    const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!record || record.expiresAt <= new Date()) {
      if (record) await prisma.passwordResetToken.deleteMany({ where: { id: record.id } });
      return NextResponse.json({ message: "重置链接已失效，请重新申请。" }, { status: 400 });
    }
    const passwordHash = await hashPassword(parsed.data.password);
    await prisma.$transaction(async (tx) => {
      // Keep the lock order consistent with password changes: user first,
      // then reset tokens, then sessions. This avoids a token/user lock cycle.
      const users = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${record.userId}::uuid FOR UPDATE
      `;
      if (users.length !== 1) throw new Error("RESET_TOKEN_INVALID");
      const consumed = await tx.passwordResetToken.deleteMany({ where: { id: record.id, tokenHash, expiresAt: { gt: new Date() } } });
      if (consumed.count !== 1) throw new Error("RESET_TOKEN_INVALID");
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
      await revokeUserAuthSessions(tx, record.userId);
      await tx.passwordResetToken.deleteMany({ where: { userId: record.userId } });
    });
    return NextResponse.json({ message: "密码已重置，请使用新密码登录。" });
  } catch (error) {
    if (error instanceof Error && error.message === "RESET_TOKEN_INVALID") return NextResponse.json({ message: "重置链接已失效，请重新申请。" }, { status: 400 });
    console.error("Password reset failed", error);
    return NextResponse.json({ message: "密码重置失败，请稍后重试" }, { status: 500 });
  }
}
