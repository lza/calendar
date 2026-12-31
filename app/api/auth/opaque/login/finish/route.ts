import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { user, userCredential } from "@/lib/db/schema";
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
  ], drizzleDb);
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
  ], drizzleDb);
  if (emailLimit) return emailLimit;

  let auditUserId: string | null = null;
  let failureStage: string = "challenge";
  try {
    const accounts = await drizzleDb
      .select({
        id: user.id,
        email: user.email,
        nickname: user.nickname,
        avatarMimeType: user.avatarMimeType,
        role: user.role,
        authScheme: userCredential.authScheme,
        opaqueKeyId: userCredential.opaqueKeyId,
        credentialVersion: userCredential.credentialVersion,
      })
      .from(user)
      .leftJoin(userCredential, eq(userCredential.userId, user.id))
      .where(eq(user.email, parsed.data.email))
      .limit(1);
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
      await recordLoginFailure(drizzleDb, {
        userId: auditUserId,
        method: "OPAQUE",
        reasonCode: account ? "OPAQUE_CREDENTIAL_UNAVAILABLE" : "ACCOUNT_NOT_FOUND",
        operationKey: "calendar.auth.opaque.login.finish.post",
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
        return createOpaqueAuthSession(drizzleDb, account.id, credential.credentialVersion, "calendar.auth.opaque.login.finish.post");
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
      await recordLoginFailure(drizzleDb, {
        userId: auditUserId,
        method: "OPAQUE",
        reasonCode: "OPAQUE_FINISH_REJECTED",
        operationKey: "calendar.auth.opaque.login.finish.post",
      });
    }
    return NextResponse.json(INVALID_CREDENTIALS, {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
