import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { db as drizzleDb } from "@/lib/db/client";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { createOpaqueAuthSession } from "@/lib/session";
import { isCanonicalBase64, readLimitedJson } from "@/lib/security/read-limited-json";
import { consumeOpaqueLoginState } from "@/lib/security/opaque-login-state";
import { withOpaqueServer } from "@/lib/security/opaque-server";
import { completeOpaqueLogin } from "@/lib/security/opaque-login";
import { recordLoginFailure } from "@/lib/security/login-audit";

export const runtime = "nodejs";

const requestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()).refine((value) => value.length <= 254),
  challengeId: z.string().uuid(),
  finishLoginRequest: z.string().min(1).max(8192).refine(isCanonicalBase64),
}).strict();

const PROTOTYPE_ENABLED = process.env.OPAQUE_PROTOTYPE_ENABLED === "true";
const INVALID_CREDENTIALS = { message: "邮箱或密码不正确" };

export async function POST(request: Request) {
  if (!PROTOTYPE_ENABLED) {
    return NextResponse.json({ message: "OPAQUE 原型接口尚未启用" }, { status: 404 });
  }

  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-login-finish:ip", identifier: "$ip", limit: 20, windowMs: 15 * 60 * 1000 },
  ]);
  if (ipLimit) return ipLimit;

  const body = await readLimitedJson(request, 12 * 1024);
  if (!body.ok) {
    return NextResponse.json(
      { message: body.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: body.reason === "too_large" ? 413 : 400 },
    );
  }
  const parsed = requestSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ message: "登录信息不合法" }, { status: 422 });

  const emailLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-login-finish:email", identifier: parsed.data.email, limit: 8, windowMs: 15 * 60 * 1000 },
  ]);
  if (emailLimit) return emailLimit;

  let auditUserId: string | null = null;
  let failureStage: string = "challenge";
  try {
    const accounts = await prisma.$queryRaw<Array<{
      id: string;
      email: string | null;
      nickname: string;
      avatarMimeType: string | null;
      role: "USER" | "ADMIN";
      authScheme: string | null;
      opaqueKeyId: string | null;
      credentialVersion: number | null;
    }>>`
      SELECT
        u."id", u."email", u."nickname", u."avatarMimeType", u."role",
        c."authScheme", c."opaqueKeyId", c."credentialVersion"
      FROM "User" u
      LEFT JOIN "UserCredential" c ON c."userId" = u."id"
      WHERE u."email" = ${parsed.data.email}
      LIMIT 1
    `;
    const account = accounts[0];
    auditUserId = account?.id ?? null;
    const credential = account?.authScheme ? {
      authScheme: account.authScheme,
      opaqueKeyId: account.opaqueKeyId,
      credentialVersion: account.credentialVersion ?? 0,
    } : null;
    if (
      !account?.email ||
      credential?.authScheme !== "OPAQUE" ||
      credential.opaqueKeyId !== "opaque-ristretto255-v1"
    ) {
      await recordLoginFailure(prisma, {
        userId: auditUserId,
        method: "OPAQUE",
        reasonCode: account ? "OPAQUE_CREDENTIAL_UNAVAILABLE" : "ACCOUNT_NOT_FOUND",
      });
      return NextResponse.json(INVALID_CREDENTIALS, {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      });
    }

    await completeOpaqueLogin({
      userId: account.id,
      challengeId: parsed.data.challengeId,
      credentialVersion: credential.credentialVersion,
      finishLoginRequest: parsed.data.finishLoginRequest,
    }, {
      consumeState: (input) => consumeOpaqueLoginState(drizzleDb, input),
      finishLogin: async (input) => {
        failureStage = "protocol";
        const result = await withOpaqueServer((server) => server.finishLogin(input));
        if (typeof result?.sessionKey === "string" && result.sessionKey.length >= 1 && result.sessionKey.length <= 512) {
          failureStage = "session";
        }
        return result;
      },
      createSession: () => {
        failureStage = "session";
        return createOpaqueAuthSession(account.id, credential.credentialVersion);
      },
    });

    return NextResponse.json({
      user: {
        id: account.id,
        email: account.email,
        nickname: account.nickname,
        hasAvatar: Boolean(account.avatarMimeType),
        role: account.role,
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // Invalid finish messages, consumed states, and concurrent credential
    // changes all fail closed without revealing whether the email exists.
    if (failureStage !== "session") {
      await recordLoginFailure(prisma, {
        userId: auditUserId,
        method: "OPAQUE",
        reasonCode: "OPAQUE_FINISH_REJECTED",
      });
    }
    return NextResponse.json(INVALID_CREDENTIALS, {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
