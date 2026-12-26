import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { authAuditEvent, calendarSettings, user } from "@/lib/db/schema";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";
import { readLimitedJson } from "@/lib/security/read-limited-json";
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

    const bodyResult = await readLimitedJson(request);
    if (!bodyResult.ok) {
      return NextResponse.json(
        { message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
        { status: bodyResult.reason === "too_large" ? 413 : 400 },
      );
    }
    const parsed = registerSchema.safeParse(bodyResult.value);
    if (!parsed.success) {
      return NextResponse.json({ message: "注册信息不合法", issues: parsed.error.issues }, { status: 422 });
    }

    const emailLimit = await enforceAuthRateLimit(request, [
      { scope: "register:email", identifier: parsed.data.email, limit: 5, windowMs: 60 * 60 * 1000 },
    ]);
    if (emailLimit) return emailLimit;

    // Keep duplicate and new-account paths comparable by doing the password KDF first.
    const passwordHash = await hashPassword(parsed.data.password);
    const existing = await db.select({ id: user.id }).from(user).where(eq(user.email, parsed.data.email)).limit(1);
    if (existing.length) return NextResponse.json(REGISTRATION_RESPONSE, { status: 200 });

    try {
      await db.transaction(async (tx) => {
        const now = new Date();
        const userId = randomUUID();
        await tx.insert(user).values({
          id: userId,
          email: parsed.data.email,
          passwordHash,
          nickname: parsed.data.nickname,
          role: "USER",
          updatedAt: now,
        });
        await tx.insert(calendarSettings).values({
          id: randomUUID(),
          userId,
          updatedAt: now,
        });
        await tx.insert(authAuditEvent).values({
          id: randomUUID(), userId, eventType: "USER_REGISTERED", result: "SUCCESS",
          metadata: buildAuthAuditMetadata("USER_REGISTERED", { operationKey: "calendar.auth.register.post" }),
        });
      });
    } catch (error) {
      // A concurrent registration may win after the preflight lookup.
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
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
