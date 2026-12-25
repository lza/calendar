import { NextResponse } from "next/server";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { prisma } from "@/lib/prisma";
import { db as drizzleDb } from "@/lib/db/client";
import { loginSchema } from "@/lib/schemas/auth";
import { verifyPassword } from "@/lib/password";
import { createAuthSession } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { recordLoginFailure } from "@/lib/security/login-audit";
export const runtime = "nodejs";

export async function POST(request: Request) {
  let auditUserId: string | null = null;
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

    type LoginAccountRow = {
      id: string;
      email: string | null;
      passwordHash: string | null;
      nickname: string;
      avatarMimeType: string | null;
      role: "USER" | "ADMIN";
      authScheme: string | null;
      credentialVersion: number | null;
    };
    const rows = await prisma.$queryRaw<LoginAccountRow[]>`
      SELECT
        u."id", u."email", u."passwordHash", u."nickname",
        u."avatarMimeType", u."role",
        c."authScheme", c."credentialVersion"
      FROM "User" u
      LEFT JOIN "UserCredential" c ON c."userId" = u."id"
      WHERE u."email" = ${parsed.data.email}
      LIMIT 1
    `;
    const user = rows[0];
    auditUserId = user?.id ?? null;
    // Accounts without a credential row predate the auth-scheme table and
    // remain legacy-compatible. Once a row exists, only LEGACY_SCRYPT may
    // use this endpoint; never fall back from OPAQUE to a retained old hash.
    const authScheme = user?.authScheme ?? "LEGACY_SCRYPT";
    const legacyPasswordHash = authScheme === "LEGACY_SCRYPT" ? user?.passwordHash ?? null : null;
    const valid = await verifyPassword(parsed.data.password, legacyPasswordHash);
    if (!user || !valid || !user.email) {
      await recordLoginFailure(drizzleDb, {
        userId: auditUserId,
        method: "LEGACY_SCRYPT",
        reasonCode: user ? "INVALID_CREDENTIALS" : "ACCOUNT_NOT_FOUND",
      });
      return NextResponse.json({ message: "邮箱或密码不正确" }, { status: 401 });
    }

    await createAuthSession(user.id, user.credentialVersion ?? 0);
    return NextResponse.json({ user: { id: user.id, email: user.email, nickname: user.nickname, hasAvatar: Boolean(user.avatarMimeType), role: user.role } });
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_CREDENTIAL_CHANGED") {
      await recordLoginFailure(drizzleDb, {
        userId: auditUserId,
        method: "LEGACY_SCRYPT",
        reasonCode: "CREDENTIAL_VERSION_CHANGED",
      });
      return NextResponse.json({ message: "邮箱或密码不正确" }, { status: 401 });
    }
    console.error("Login failed", error);
    return NextResponse.json({ message: "登录失败，请稍后重试" }, { status: 500 });
  }
}
