import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { isCanonicalBase64, readLimitedJson } from "@/lib/security/read-limited-json";

export const runtime = "nodejs";

const requestSchema = z.object({
  challengeId: z.string().uuid(),
  registrationRecord: z.string()
    .min(1)
    .max(32768)
    .refine(isCanonicalBase64),
}).strict();

const PROTOTYPE_ENABLED = process.env.OPAQUE_PROTOTYPE_ENABLED === "true";

export async function POST(request: Request) {
  if (!PROTOTYPE_ENABLED) {
    return NextResponse.json({ message: "OPAQUE 原型接口尚未启用" }, { status: 404 });
  }

  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-register-finish:ip", identifier: "$ip", limit: 5, windowMs: 15 * 60 * 1000 },
  ]);
  if (ipLimit) return ipLimit;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const userLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-register-finish:user", identifier: user.id, limit: 5, windowMs: 15 * 60 * 1000 },
  ]);
  if (userLimit) return userLimit;

  const body = await readLimitedJson(request, 40 * 1024);
  if (!body.ok) {
    return NextResponse.json(
      { message: body.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: body.reason === "too_large" ? 413 : 400 },
    );
  }
  const parsed = requestSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ message: "OPAQUE 注册结果不合法" }, { status: 422 });

  const normalizedRecord = parsed.data.registrationRecord.replace(/-/g, "+").replace(/_/g, "/");
  const record = Buffer.from(normalizedRecord, "base64");
  if (record.length < 1 || record.length > 16 * 1024) {
    record.fill(0);
    return NextResponse.json({ message: "OPAQUE 注册结果不合法" }, { status: 422 });
  }

  try {
    await prisma.$transaction(async (tx) => {
      const lockedUsers = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${user.id}::uuid FOR UPDATE
      `;
      if (lockedUsers.length !== 1) throw new Error("OPAQUE_CHALLENGE_INVALID");

      const challenges = await tx.$queryRaw<Array<{ credentialVersion: number }>>`
        UPDATE "OpaqueRegistrationChallenge"
        SET "consumedAt" = clock_timestamp()
        WHERE "id" = ${parsed.data.challengeId}::uuid
          AND "userId" = ${user.id}::uuid
          AND "consumedAt" IS NULL
          AND "expiresAt" > clock_timestamp()
        RETURNING "credentialVersion"
      `;
      const challenge = challenges[0];
      if (!challenge) throw new Error("OPAQUE_CHALLENGE_INVALID");

      let credential = await tx.userCredential.findUnique({
        where: { userId: user.id },
        select: { authScheme: true, credentialVersion: true, opaqueRecord: true, opaqueKeyId: true },
      });
      if (!credential) {
        credential = await tx.userCredential.create({
          data: { userId: user.id, authScheme: "LEGACY_SCRYPT" },
          select: { authScheme: true, credentialVersion: true, opaqueRecord: true, opaqueKeyId: true },
        });
      }
      if (
        credential.authScheme !== "LEGACY_SCRYPT" ||
        credential.credentialVersion !== challenge.credentialVersion
      ) {
        throw new Error("OPAQUE_CREDENTIAL_CHANGED");
      }
      if (credential.opaqueRecord !== null || credential.opaqueKeyId !== null) {
        throw new Error("OPAQUE_ALREADY_REGISTERED");
      }

      const updated = await tx.userCredential.updateMany({
        where: {
          userId: user.id,
          authScheme: "LEGACY_SCRYPT",
          credentialVersion: challenge.credentialVersion,
          opaqueRecord: null,
          opaqueKeyId: null,
        },
        data: {
          opaqueRecord: record,
          opaqueKeyId: "opaque-ristretto255-v1",
        },
      });
      if (updated.count !== 1) throw new Error("OPAQUE_CREDENTIAL_CHANGED");
    });

    return NextResponse.json({
      success: true,
      message: "OPAQUE 凭据原型记录已保存；当前账号仍使用原有 scrypt 登录。",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "OPAQUE_ALREADY_REGISTERED") {
      return NextResponse.json({ message: "当前账号已有 OPAQUE 原型凭据；为避免覆盖，已阻止重复注册。" }, { status: 409 });
    }
    if (error instanceof Error && (error.message === "OPAQUE_CHALLENGE_INVALID" || error.message === "OPAQUE_CREDENTIAL_CHANGED")) {
      return NextResponse.json({ message: "注册挑战已失效，请重新开始。" }, { status: 409 });
    }
    console.error("OPAQUE registration finish failed");
    return NextResponse.json({ message: "暂时无法保存 OPAQUE 注册结果" }, { status: 503 });
  } finally {
    record.fill(0);
  }
}
