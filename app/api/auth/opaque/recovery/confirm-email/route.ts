import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { confirmOpaqueAccountRecoveryEmail } from "@/lib/security/opaque-account-recovery-email";

export const runtime = "nodejs";

const requestSchema = z.object({ token: z.string().regex(/^[0-9a-f]{64}$/) }).strict();

export async function POST(request: Request) {
  if (process.env.OPAQUE_PROTOTYPE_ENABLED !== "true") {
    return NextResponse.json({ message: "Not found" }, { status: 404 });
  }

  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-recovery-confirm:ip", identifier: "$ip", limit: 20, windowMs: 60 * 60 * 1000 },
  ]);
  if (ipLimit) return ipLimit;

  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }
  const parsed = requestSchema.safeParse(bodyResult.value);
  if (!parsed.success) return NextResponse.json({ message: "恢复链接无效或已过期" }, { status: 400 });

  try {
    const confirmed = await confirmOpaqueAccountRecoveryEmail(prisma, parsed.data.token);
    if (!confirmed) return NextResponse.json({ message: "恢复链接无效、已过期或已使用" }, { status: 400 });
    return NextResponse.json({
      message: "邮箱确认成功。下一步仍需验证你此前保存的一次性恢复码。",
      recoveryId: confirmed.recoveryId,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    // Log only bounded error metadata. Never log the token, its digest,
    // request body, SQL parameters, or the raw error message.
    const knownNames = new Set([
      "Error",
      "TypeError",
      "PrismaClientKnownRequestError",
      "PrismaClientUnknownRequestError",
      "PrismaClientRustPanicError",
      "PrismaClientInitializationError",
      "PrismaClientValidationError",
    ]);
    const errorName =
      error instanceof Error && knownNames.has(error.name) ? error.name : "UnknownError";
    const rawCode =
      error !== null && typeof error === "object" && "code" in error
        ? (error as { code?: unknown }).code
        : undefined;
    const errorCode =
      typeof rawCode === "string" && (/^P[0-9]{4}$/.test(rawCode) || /^[0-9A-Z]{5}$/.test(rawCode))
        ? rawCode
        : undefined;
    const meta =
      error !== null && typeof error === "object" && "meta" in error &&
      (error as { meta?: unknown }).meta !== null &&
      typeof (error as { meta?: unknown }).meta === "object"
        ? (error as { meta: Record<string, unknown> }).meta
        : undefined;
    const rawDatabaseCode = meta?.code;
    const databaseCode =
      typeof rawDatabaseCode === "string" && /^[0-9A-Z]{5}$/.test(rawDatabaseCode)
        ? rawDatabaseCode
        : undefined;

    console.error("OPAQUE account recovery email confirmation failed", {
      errorName,
      ...(errorCode ? { errorCode } : {}),
      ...(databaseCode ? { databaseCode } : {}),
    });
    return NextResponse.json({ message: "暂时无法确认恢复请求，请稍后重试" }, { status: 503 });
  }
}
