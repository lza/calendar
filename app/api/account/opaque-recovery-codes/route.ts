import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { eq } from "drizzle-orm";
import { userCredential } from "@/lib/db/schema";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { readLimitedJson, isCanonicalBase64 } from "@/lib/security/read-limited-json";
import { replaceOpaqueRecoveryCodeSet } from "@/lib/security/opaque-recovery-code-store";
import { consumeOpaqueLoginState } from "@/lib/security/opaque-login-state";
import { withOpaqueServer } from "@/lib/security/opaque-server";
import { getKeyProvider } from "@/lib/security/key-provider-factory";

export const runtime = "nodejs";

const requestSchema = z.object({
  mode: z.enum(["INITIAL", "ROTATE"]),
  challengeId: z.uuid(),
  finishLoginRequest: z.string().min(1).max(8192).refine(isCanonicalBase64),
}).strict();

const stateSchema = z.object({
  version: z.literal(1),
  credentialVersion: z.number().int().nonnegative(),
  serverLoginState: z.string().min(1).max(16 * 1024),
}).strict();

export async function POST(request: Request) {
  if (process.env.OPAQUE_PROTOTYPE_ENABLED !== "true") {
    return NextResponse.json({ message: "Not found" }, { status: 404 });
  }

  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-recovery-codes:ip", identifier: "$ip", limit: 5, windowMs: 15 * 60 * 1000 },
  ], db);
  if (ipLimit) return ipLimit;

  const context = await getCurrentAuthSessionContext(db);
  if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  const user = context.user;

  const userLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-recovery-codes:user", identifier: user.id, limit: 5, windowMs: 60 * 60 * 1000 },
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
  if (!parsed.success) return NextResponse.json({ message: "OPAQUE 新鲜证明无效或已过期" }, { status: 422 });

  try {
    const credentialRows = await db.select({ authScheme: userCredential.authScheme, credentialVersion: userCredential.credentialVersion, opaqueKeyId: userCredential.opaqueKeyId })
      .from(userCredential).where(eq(userCredential.userId, user.id)).limit(1);
    const credential = credentialRows[0];
    if (
      credential?.authScheme !== "OPAQUE" ||
      credential.opaqueKeyId !== "opaque-ristretto255-v1"
    ) {
      return NextResponse.json({ message: "当前账号尚无可用的 OPAQUE 主凭据" }, { status: 409 });
    }

    // Ensure file-backed key loading finishes before the recovery-code transaction opens.
    // consumeOpaqueLoginState and withOpaqueServer reuse this process-local provider.
    await getKeyProvider();

    const result = await replaceOpaqueRecoveryCodeSet(
      db,
      {
        userId: user.id,
        credentialVersion: credential.credentialVersion,
        mode: parsed.data.mode,
        operationKey: "calendar.account.opaquerecoverycodes.post",
        actor: { sessionId: context.sessionId, deviceId: context.deviceId },
      },
      async (tx, authorization) => {
        const encryptedState = await consumeOpaqueLoginState(tx, {
          id: parsed.data.challengeId,
          userId: authorization.userId,
        });
        if (!encryptedState) return false;

        let decoded: unknown;
        try {
          decoded = JSON.parse(encryptedState);
        } catch {
          return false;
        }
        const state = stateSchema.safeParse(decoded);
        if (!state.success || state.data.credentialVersion !== authorization.credentialVersion) {
          return false;
        }

        try {
          const finish = await withOpaqueServer((server) =>
            server.finishLogin({
              finishLoginRequest: parsed.data.finishLoginRequest,
              serverLoginState: state.data.serverLoginState,
            }),
          );
          return Boolean(
            finish &&
            typeof finish.sessionKey === "string" &&
            finish.sessionKey.length > 0 &&
            finish.sessionKey.length <= 512
          );
        } catch {
          // A failed proof still commits the one-time state consumption.
          return false;
        }
      },
    );

    if (!result) {
      return NextResponse.json({
        message: "OPAQUE 新鲜证明无效、已使用，或恢复码操作与当前凭据状态不符。",
      }, { status: 409, headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({
      codes: result.codes,
      credentialVersion: result.credentialVersion,
      message: parsed.data.mode === "INITIAL"
        ? "恢复码已签发。请立即离线保存；关闭或离开此页面后无法再次查看。"
        : "恢复码已轮换。旧恢复码已全部撤销，请立即离线保存新恢复码。",
    }, { headers: { "Cache-Control": "no-store", "Pragma": "no-cache" } });
  } catch {
    console.error("OPAQUE recovery code issuance failed");
    return NextResponse.json({ message: "暂时无法签发恢复码，请稍后重试。" }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
