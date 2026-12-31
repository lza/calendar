import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { isCanonicalBase64, readLimitedJson } from "@/lib/security/read-limited-json";
import { withOpaqueServer } from "@/lib/security/opaque-server";
import { verifyPassword } from "@/lib/password";
import { OPAQUE_IDENTIFIERS } from "@/lib/security/opaque-identifiers";
import { startOpaqueRegistrationChallenge } from "@/lib/security/opaque-registration";

export const runtime = "nodejs";

const requestSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  registrationRequest: z.string()
    .min(1)
    .max(8192)
    .refine(isCanonicalBase64),
}).strict();

const PROTOTYPE_ENABLED = process.env.OPAQUE_PROTOTYPE_ENABLED === "true";

export async function POST(request: Request) {
  if (!PROTOTYPE_ENABLED) {
    return NextResponse.json({ message: "OPAQUE 原型接口尚未启用" }, { status: 404 });
  }

  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-register-start:ip", identifier: "$ip", limit: 5, windowMs: 15 * 60 * 1000 },
  ], db);
  if (ipLimit) return ipLimit;

  const context = await getCurrentAuthSessionContext(db);
  if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  const user = context.user;

  const userLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-register-start:user", identifier: user.id, limit: 5, windowMs: 15 * 60 * 1000 },
  ], db);
  if (userLimit) return userLimit;

  const body = await readLimitedJson(request, 12 * 1024);
  if (!body.ok) {
    return NextResponse.json(
      { message: body.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: body.reason === "too_large" ? 413 : 400 },
    );
  }
  const parsed = requestSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ message: "OPAQUE 注册请求不合法" }, { status: 422 });

  try {
    const initialAccount = await db.query.user.findFirst({
      where: (users, { eq }) => eq(users.id, user.id),
      columns: { email: true, passwordHash: true },
    });
    if (
      !initialAccount?.email ||
      !initialAccount.passwordHash ||
      !(await verifyPassword(parsed.data.currentPassword, initialAccount.passwordHash))
    ) {
      return NextResponse.json({ message: "当前密码不正确" }, { status: 401 });
    }

    const enrollment = await startOpaqueRegistrationChallenge(db, {
      userId: user.id,
      expectedPasswordHash: initialAccount.passwordHash,
      operationKey: "calendar.auth.opaque.registration.start.post",
      actor: { sessionId: context.sessionId, deviceId: context.deviceId },
    });
    const accountId = enrollment.accountId;

    const { registrationResponse } = await withOpaqueServer((server, serverSetup) =>
      server.createRegistrationResponse({
        serverSetup,
        userIdentifier: accountId,
        registrationRequest: parsed.data.registrationRequest,
      }),
    );

    if (typeof registrationResponse !== "string" || registrationResponse.length > 8192) {
      throw new Error("OPAQUE registration response has an invalid size");
    }

    return NextResponse.json({
      challengeId: enrollment.challengeId,
      registrationResponse,
      identifiers: OPAQUE_IDENTIFIERS,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "OPAQUE_ALREADY_REGISTERED") {
      return NextResponse.json({ message: "当前账号已有 OPAQUE 原型凭据；为避免覆盖，已阻止重复注册。" }, { status: 409 });
    }
    if (error instanceof Error && (error.message === "OPAQUE_ACCOUNT_UNAVAILABLE" || error.message === "OPAQUE_SCHEME_UNAVAILABLE")) {
      return NextResponse.json({ message: "当前账号不支持 OPAQUE 原型注册" }, { status: 409 });
    }
    console.error("OPAQUE registration start failed");
    return NextResponse.json({ message: "暂时无法开始 OPAQUE 注册，请稍后重试" }, { status: 503 });
  }
}
