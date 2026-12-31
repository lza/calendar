import { createHash } from "node:crypto";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { and, eq, gt, sql } from "drizzle-orm";
import { passwordResetToken } from "@/lib/db/schema";
import { hashPassword } from "@/lib/password";
import { passwordSchema } from "@/lib/schemas/auth";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { consumePasswordResetToken } from "@/lib/security/password-reset-consumption";
import { z } from "zod";

export const runtime = "nodejs";
const resetSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/i), password: passwordSchema }).strict();
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function POST(request: Request) {
  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "reset-password:ip", identifier: "$ip", limit: 10, windowMs: 60 * 60 * 1000 },
  ], db);
  if (ipLimit) return ipLimit;
  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }
  const parsed = resetSchema.safeParse(bodyResult.value);
  if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "重置信息不合法" }, { status: 422 });

  try {
    const tokenHash = hashToken(parsed.data.token);
    const records = await db.select({ id: passwordResetToken.id, userId: passwordResetToken.userId })
      .from(passwordResetToken).where(and(
        eq(passwordResetToken.tokenHash, tokenHash),
        gt(passwordResetToken.expiresAt, sql`clock_timestamp()`),
      )).limit(1);
    const record = records[0];
    if (!record) return NextResponse.json({ message: "重置链接已失效，请重新申请。" }, { status: 400 });
    const passwordHash = await hashPassword(parsed.data.password);
    const resetResult = await consumePasswordResetToken(db, {
      tokenId: record.id, tokenHash, userId: record.userId, passwordHash,
      operationKey: "calendar.auth.resetpassword.post",
    });
    if (resetResult === "INVALID") return NextResponse.json({ message: "重置链接已失效，请重新申请。" }, { status: 400 });
    if (resetResult === "UNSUPPORTED_SCHEME") {
      return NextResponse.json({ message: "重置链接已失效或当前账号不支持此重置方式，请联系管理员。" }, { status: 400 });
    }
    return NextResponse.json({ message: "密码已重置，请使用新密码登录。" });
  } catch {
    console.error("Password reset failed");
    return NextResponse.json({ message: "密码重置失败，请稍后重试" }, { status: 500 });
  }
}
