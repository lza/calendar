import { NextResponse } from "next/server";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { eq } from "drizzle-orm";
import { user, userCredential } from "@/lib/db/schema";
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
    ], drizzleDb);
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
    ], drizzleDb);
    if (emailLimit) return emailLimit;

    const rows = await drizzleDb
      .select({
        id: user.id,
        email: user.email,
        passwordHash: user.passwordHash,
        nickname: user.nickname,
        avatarMimeType: user.avatarMimeType,
        role: user.role,
        authScheme: userCredential.authScheme,
        credentialVersion: userCredential.credentialVersion,
      })
      .from(user)
      .leftJoin(userCredential, eq(userCredential.userId, user.id))
      .where(eq(user.email, parsed.data.email))
      .limit(1);
    const account = rows[0];
    auditUserId = account?.id ?? null;
    // Accounts without a credential row predate the auth-scheme table and
    // remain legacy-compatible. Once a row exists, only LEGACY_SCRYPT may
    // use this endpoint; never fall back from OPAQUE to a retained old hash.
    const authScheme = account?.authScheme ?? "LEGACY_SCRYPT";
    const legacyPasswordHash = authScheme === "LEGACY_SCRYPT" ? account?.passwordHash ?? null : null;
    const valid = await verifyPassword(parsed.data.password, legacyPasswordHash);
    if (!account || !valid || !account.email) {
      await recordLoginFailure(drizzleDb, {
        userId: auditUserId,
        method: "LEGACY_SCRYPT",
        reasonCode: account ? "INVALID_CREDENTIALS" : "ACCOUNT_NOT_FOUND",
        operationKey: "calendar.auth.login.post",
      });
      return NextResponse.json({ message: "邮箱或密码不正确" }, { status: 401 });
    }

    await createAuthSession(drizzleDb, account.id, account.credentialVersion ?? 0, "calendar.auth.login.post");
    return NextResponse.json({ user: { id: account.id, email: account.email, nickname: account.nickname, hasAvatar: Boolean(account.avatarMimeType), role: account.role } });
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_CREDENTIAL_CHANGED") {
      await recordLoginFailure(drizzleDb, {
        userId: auditUserId,
        method: "LEGACY_SCRYPT",
        reasonCode: "CREDENTIAL_VERSION_CHANGED",
        operationKey: "calendar.auth.login.post",
      });
      return NextResponse.json({ message: "邮箱或密码不正确" }, { status: 401 });
    }
    console.error("Login failed", error);
    return NextResponse.json({ message: "登录失败，请稍后重试" }, { status: 500 });
  }
}
