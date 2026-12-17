import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { isCanonicalBase64, readLimitedJson } from "@/lib/security/read-limited-json";
import { withOpaqueServer } from "@/lib/security/opaque-server";

export const runtime = "nodejs";

const requestSchema = z.object({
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
  ]);
  if (ipLimit) return ipLimit;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const userLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-register-start:user", identifier: user.id, limit: 5, windowMs: 15 * 60 * 1000 },
  ]);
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
    const account = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, email: true, passwordHash: true },
    });
    if (!account?.email || !account.passwordHash) {
      return NextResponse.json({ message: "当前账号不支持 OPAQUE 原型注册" }, { status: 409 });
    }

    const credential = await prisma.userCredential.upsert({
      where: { userId: account.id },
      update: {},
      create: { userId: account.id, authScheme: "LEGACY_SCRYPT" },
      select: { authScheme: true, credentialVersion: true },
    });
    if (credential.authScheme !== "LEGACY_SCRYPT") {
      return NextResponse.json({ message: "当前账号已启用其他认证凭据" }, { status: 409 });
    }

    const challenge = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`DELETE FROM "OpaqueRegistrationChallenge"
        WHERE "userId" = ${account.id}::uuid AND "consumedAt" IS NULL`;
      const rows = await tx.$queryRaw<Array<{ expiresAt: Date }>>`
        SELECT clock_timestamp() + interval '5 minutes' AS "expiresAt"
      `;
      const expiresAt = rows[0]?.expiresAt;
      if (!expiresAt) throw new Error("Unable to read PostgreSQL clock");
      return tx.opaqueRegistrationChallenge.create({
        data: {
          userId: account.id,
          credentialVersion: credential.credentialVersion,
          expiresAt,
        },
        select: { id: true },
      });
    });

    const { registrationResponse } = await withOpaqueServer((server, serverSetup) =>
      server.createRegistrationResponse({
        serverSetup,
        userIdentifier: account.id,
        registrationRequest: parsed.data.registrationRequest,
      }),
    );

    if (typeof registrationResponse !== "string" || registrationResponse.length > 8192) {
      throw new Error("OPAQUE registration response has an invalid size");
    }

    return NextResponse.json({
      challengeId: challenge.id,
      registrationResponse,
      identifiers: { client: account.id, server: "calendar.carve-time" },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("OPAQUE registration start failed");
    return NextResponse.json({ message: "暂时无法开始 OPAQUE 注册，请稍后重试" }, { status: 503 });
  }
}
