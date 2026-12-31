import { NextResponse } from "next/server";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { eq } from "drizzle-orm";
import { user, userCredential } from "@/lib/db/schema";
import { db } from "@/lib/db/client";
import { getCurrentAuthSessionContext, destroyAuthSession, createAuthSession } from "@/lib/session";
import { passwordChangeSchema } from "@/lib/schemas/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { changeLegacyPassword } from "@/lib/security/password-change";
export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const context = await getCurrentAuthSessionContext(db);
  if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  const current = context.user;

  const rateLimit = await enforceAuthRateLimit(request, [
    { scope: "change-password:ip", identifier: "$ip", limit: 30, windowMs: 60 * 60 * 1000 },
    { scope: "change-password:user", identifier: current.id, limit: 10, windowMs: 60 * 60 * 1000 },
  ], db);
  if (rateLimit) return rateLimit;

  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }
  const parsed = passwordChangeSchema.safeParse(bodyResult.value);
  if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "密码参数不合法" }, { status: 422 });
  try {
    const [account] = await db.select({ passwordHash: user.passwordHash })
      .from(user).where(eq(user.id, current.id)).limit(1);
    const [initialCredential] = await db.select({ authScheme: userCredential.authScheme })
      .from(userCredential).where(eq(userCredential.userId, current.id)).limit(1);
    if (initialCredential?.authScheme === "OPAQUE") {
      return NextResponse.json(
        { message: "该账号使用 OPAQUE 凭据，暂不支持通过传统密码接口修改密码。" },
        { status: 409 },
      );
    }
    if (!account?.passwordHash || !(await verifyPassword(parsed.data.currentPassword, account.passwordHash))) {
      return NextResponse.json({ message: "当前密码不正确" }, { status: 400 });
    }
    const passwordHash = await hashPassword(parsed.data.newPassword);
    const credentialVersion = await changeLegacyPassword(db, {
      userId: current.id,
      expectedPasswordHash: account.passwordHash,
      nextPasswordHash: passwordHash,
      operationKey: "calendar.account.password.patch",
      actor: { sessionId: context.sessionId, deviceId: context.deviceId },
    });
    // The old cookie now points to a revoked row; clear it before issuing a
    // fresh session for this browser.
    await destroyAuthSession(db, "calendar.account.password.patch");
    await createAuthSession(db, current.id, credentialVersion, "calendar.account.password.patch");
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "PASSWORD_SCHEME_UNSUPPORTED") {
      return NextResponse.json(
        { message: "该账号使用 OPAQUE 凭据，暂不支持通过传统密码接口修改密码。" },
        { status: 409 },
      );
    }
    if (error instanceof Error && error.message === "PASSWORD_CHANGED_CONCURRENTLY") {
      return NextResponse.json({ message: "密码状态已发生变化，请重新登录后再试。" }, { status: 409 });
    }
    console.error("Password change failed", error);
    return NextResponse.json({ message: "密码修改失败，请稍后重试" }, { status: 500 });
  }
}
