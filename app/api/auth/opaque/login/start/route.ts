import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { user, userCredential } from "@/lib/db/schema";
import { db } from "@/lib/db/client";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { isCanonicalBase64, readLimitedJson } from "@/lib/security/read-limited-json";
import { withOpaqueServer } from "@/lib/security/opaque-server";
import { withOpaqueDummyRecord } from "@/lib/security/opaque-dummy-record";
import {
  OPAQUE_DUMMY_USER_IDENTIFIER,
  OPAQUE_IDENTIFIERS,
} from "@/lib/security/opaque-identifiers";
import { persistOpaqueLoginState } from "@/lib/security/opaque-login-state";
import { recordLoginFailure } from "@/lib/security/login-audit";

export const runtime = "nodejs";

const requestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()).refine((value) => value.length <= 254),
  startLoginRequest: z.string().min(1).max(8192).refine(isCanonicalBase64),
}).strict();

const PROTOTYPE_ENABLED = process.env.OPAQUE_PROTOTYPE_ENABLED === "true";

function isOpaqueRecord(value: Uint8Array | null | undefined): value is Uint8Array {
  // UserCredential.opaqueRecord stores the decoded binary registration record,
  // not its Base64 transport representation.
  return value instanceof Uint8Array &&
    value.byteLength > 0 &&
    value.byteLength <= 16 * 1024;
}

export async function POST(request: Request) {
  if (!PROTOTYPE_ENABLED) {
    return NextResponse.json({ message: "OPAQUE 原型接口尚未启用" }, { status: 404 });
  }

  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-login-start:ip", identifier: "$ip", limit: 20, windowMs: 15 * 60 * 1000 },
  ], db);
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
    { scope: "opaque-login-start:email", identifier: parsed.data.email, limit: 8, windowMs: 15 * 60 * 1000 },
  ], db);
  if (emailLimit) return emailLimit;

  let failureStage = "account_lookup";
  try {
    const accounts = await db
      .select({
        id: user.id,
        authScheme: userCredential.authScheme,
        opaqueRecord: userCredential.opaqueRecord,
        opaqueKeyId: userCredential.opaqueKeyId,
        credentialVersion: userCredential.credentialVersion,
      })
      .from(user)
      .leftJoin(userCredential, eq(userCredential.userId, user.id))
      .where(eq(user.email, parsed.data.email))
      .limit(1);
    const account = accounts[0];
    const credential = account?.authScheme ? {
      authScheme: account.authScheme,
      opaqueRecord: account.opaqueRecord,
      opaqueKeyId: account.opaqueKeyId,
      credentialVersion: account.credentialVersion ?? 0,
    } : null;
    const hasOpaqueCredential =
      Boolean(account) &&
      credential?.authScheme === "OPAQUE" &&
      credential.opaqueKeyId === "opaque-ristretto255-v1" &&
      isOpaqueRecord(credential.opaqueRecord);

    let loginResponse: string;
    let serverLoginState: string | undefined;
    if (hasOpaqueCredential && account && credential?.opaqueRecord) {
      const recordBytes = Buffer.from(credential.opaqueRecord);
      // OPAQUE SDK APIs exchange the registration record as unpadded Base64URL text.
      // The database stores decoded bytes, so restore that exact transport encoding.
      const registrationRecord = recordBytes.toString("base64url");
      try {
        failureStage = "opaque_server_setup_load";
        const result = await withOpaqueServer((server, serverSetup) => {
          failureStage = "opaque_sdk_start_login";
          return server.startLogin({
            serverSetup,
            userIdentifier: account.id,
            registrationRecord,
            startLoginRequest: parsed.data.startLoginRequest,
            identifiers: OPAQUE_IDENTIFIERS,
          });
        });
        loginResponse = result.loginResponse;
        serverLoginState = result.serverLoginState;
      } finally {
        recordBytes.fill(0);
      }
    } else {
      failureStage = "opaque_dummy_setup_load";
      const result = await withOpaqueServer((server, serverSetup) =>
        withOpaqueDummyRecord((registrationRecord) =>
          server.startLogin({
            serverSetup,
            userIdentifier: OPAQUE_DUMMY_USER_IDENTIFIER,
            registrationRecord,
            startLoginRequest: parsed.data.startLoginRequest,
            identifiers: OPAQUE_IDENTIFIERS,
          }),
        ),
      );
      loginResponse = result.loginResponse;
      await recordLoginFailure(db, {
        userId: account?.id ?? null, method: "OPAQUE",
        reasonCode: "OPAQUE_CREDENTIAL_UNAVAILABLE",
        operationKey: "calendar.auth.opaque.login.start.post",
      });
    }

    if (
      typeof loginResponse !== "string" ||
      loginResponse.length < 1 ||
      loginResponse.length > 8192
    ) {
      throw new Error("OPAQUE login response has an invalid size");
    }

    // The response shape and challenge id are identical for real, legacy and
    // unknown accounts. Only a real OPAQUE credential gets a persisted state.
    let challengeId: string = randomUUID();
    if (serverLoginState && account && credential) {
      failureStage = "persist_login_state";
      const persisted = await persistOpaqueLoginState(db, {
        userId: account.id,
        expectedCredentialVersion: credential.credentialVersion,
        expectedOpaqueKeyId: credential.opaqueKeyId ?? "",
        operationKey: "calendar.auth.opaque.login.start.post",
        serverLoginState: JSON.stringify({
          version: 1,
          credentialVersion: credential.credentialVersion,
          serverLoginState,
        }),
      });
      challengeId = persisted.id;
    }

    return NextResponse.json(
      { challengeId, loginResponse, identifiers: OPAQUE_IDENTIFIERS },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof Error && error.message === "OPAQUE_CREDENTIAL_CHANGED") {
      return NextResponse.json({ message: "账号凭据已发生变化，请重新开始登录。" }, {
        status: 409,
        headers: { "Cache-Control": "no-store" },
      });
    }
    // Log only a coarse stage and error class; never log protocol input,
    // registration records, serverLoginState, account identifiers, or secrets.
    console.error("OPAQUE login start failed", {
      stage: failureStage,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json({ message: "暂时无法登录，请稍后重试" }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
