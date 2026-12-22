import { NextResponse } from "next/server";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, destroyAuthSession, createAuthSession } from "@/lib/session";
import { passwordChangeSchema } from "@/lib/schemas/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { revokeUserAuthSessions } from "@/lib/security/auth-persistence";
export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const rateLimit = await enforceAuthRateLimit(request, [
    { scope: "change-password:ip", identifier: "$ip", limit: 30, windowMs: 60 * 60 * 1000 },
    { scope: "change-password:user", identifier: current.id, limit: 10, windowMs: 60 * 60 * 1000 },
  ]);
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
    const account = await prisma.user.findUnique({
      where: { id: current.id },
      select: { passwordHash: true },
    });
    const initialCredential = await prisma.userCredential.findUnique({
      where: { userId: current.id },
      select: { authScheme: true },
    });
    if (initialCredential?.authScheme === "OPAQUE") {
      return NextResponse.json(
        { message: "该账号使用 OPAQUE 凭据，暂不支持通过传统密码接口修改密码。" },
        { status: 409 },
      );
    }
    if (!account || !(await verifyPassword(parsed.data.currentPassword, account.passwordHash))) {
      return NextResponse.json({ message: "当前密码不正确" }, { status: 400 });
    }
    const passwordHash = await hashPassword(parsed.data.newPassword);
    const credentialVersion = await prisma.$transaction(async (tx) => {
      // Serialize with credential cutover and password resets before checking
      // the scheme again; the preflight read above is not authoritative.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${current.id}::uuid FOR UPDATE
      `;
      if (locked.length !== 1) throw new Error("PASSWORD_CHANGED_CONCURRENTLY");
      const credentialState = await tx.userCredential.findUnique({
        where: { userId: current.id },
        select: { authScheme: true },
      });
      if (credentialState?.authScheme === "OPAQUE") throw new Error("PASSWORD_SCHEME_UNSUPPORTED");
      // Compare-and-swap prevents two concurrent password changes from both
      // succeeding with the same previously verified password.
      const updated = await tx.user.updateMany({
        where: { id: current.id, passwordHash: account.passwordHash },
        data: { passwordHash },
      });
      if (updated.count !== 1) throw new Error("PASSWORD_CHANGED_CONCURRENTLY");
      const credential = await tx.userCredential.upsert({
        where: { userId: current.id },
        update: { credentialVersion: { increment: 1 } },
        create: { userId: current.id, credentialVersion: 1 },
        select: { credentialVersion: true },
      });
      await tx.passwordResetToken.deleteMany({ where: { userId: current.id } });
      await revokeUserAuthSessions(tx, current.id);
      return credential.credentialVersion;
    });
    // The old cookie now points to a revoked row; clear it before issuing a
    // fresh session for this browser.
    await destroyAuthSession();
    await createAuthSession(current.id, credentialVersion);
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
