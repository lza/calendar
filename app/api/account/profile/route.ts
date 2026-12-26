import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { authAuditEvent, user } from "@/lib/db/schema";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";
import { getCurrentUser } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { profilePatchSchema } from "@/lib/schemas/auth";
export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const rateLimit = await enforceAuthRateLimit(request, [
    { scope: "profile-patch:ip", identifier: "$ip", limit: 30, windowMs: 60 * 60 * 1000 },
    { scope: "profile-patch:user", identifier: current.id, limit: 20, windowMs: 60 * 60 * 1000 },
  ]);
  if (rateLimit) return rateLimit;

  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }
  const parsed = profilePatchSchema.safeParse(bodyResult.value);
  if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "个人信息不合法" }, { status: 422 });
  try {
    const [updatedUser] = await db.update(user).set({ nickname: parsed.data.nickname })
      .where(eq(user.id, current.id))
      .returning({ id: user.id, email: user.email, nickname: user.nickname, role: user.role });
    if (!updatedUser) return NextResponse.json({ message: "账号不存在或已不可用" }, { status: 404 });
    return NextResponse.json({ user: updatedUser });
  } catch (error) {
    console.error("Profile update failed", error);
    return NextResponse.json({ message: "个人信息保存失败，请稍后重试" }, { status: 500 });
  }
}
