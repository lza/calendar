import { createHash } from "node:crypto";
import { readLimitedJson } from "@/lib/security/read-limited-json";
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

  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }
  const body = bodyResult.value;
  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "重置信息不合法" }, { status: 422 });

  try {
    const tokenHash = hashToken(parsed.data.token);
    // PostgreSQL is the authoritative clock for token validity. This avoids
    // application-host clock skew changing the effective token lifetime.
    const records = await prisma.$queryRaw<Array<{ id: string; userId: string }>>`
      SELECT "id", "userId"
      FROM "PasswordResetToken"
      WHERE "tokenHash" = ${tokenHash}
        AND "expiresAt" > clock_timestamp()
      LIMIT 1
    `;
    const record = records[0];
    if (!record) {
      return NextResponse.json({ message: "重置链接已失效，请重新申请。" }, { status: 400 });
    }
    const passwordHash = await hashPassword(parsed.data.password);
    const resetApplied = await prisma.$transaction(async (tx) => {
      // Keep the lock order consistent with password changes: user first,
      // then reset tokens, then sessions. This avoids a token/user lock cycle.
      const users = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${record.userId}::uuid FOR UPDATE
      `;
      if (users.length !== 1) throw new Error("RESET_TOKEN_INVALID");
      const credential = await tx.userCredential.findUnique({
        where: { userId: record.userId },
        select: { authScheme: true },
      });
      const consumed = await tx.$queryRaw<Array<{ id: string }>>`
        DELETE FROM "PasswordResetToken"
        WHERE "id" = ${record.id}::uuid
          AND "tokenHash" = ${tokenHash}
          AND "expiresAt" > clock_timestamp()
        RETURNING "id"
      `;
      if (consumed.length !== 1) throw new Error("RESET_TOKEN_INVALID");
      // An OPAQUE account must never have its retained legacy hash changed by
      // this recovery path. Consume any pre-cutover token to prevent replay.
      if (credential?.authScheme === "OPAQUE") return false;
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
      await tx.userCredential.upsert({
        where: { userId: record.userId },
        update: { credentialVersion: { increment: 1 } },
        create: { userId: record.userId, credentialVersion: 1 },
      });
      await revokeUserAuthSessions(tx, record.userId);
      await tx.passwordResetToken.deleteMany({ where: { userId: record.userId } });
      return true;
    });
    if (!resetApplied) {
      return NextResponse.json({ message: "重置链接已失效或当前账号不支持此重置方式，请联系管理员。" }, { status: 400 });
    }
    return NextResponse.json({ message: "密码已重置，请使用新密码登录。" });
  } catch (error) {
    if (error instanceof Error && error.message === "RESET_TOKEN_INVALID") return NextResponse.json({ message: "重置链接已失效，请重新申请。" }, { status: 400 });
    console.error("Password reset failed");
    return NextResponse.json({ message: "密码重置失败，请稍后重试" }, { status: 500 });
  }
}
