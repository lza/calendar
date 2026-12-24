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
    const asRecord = (value: unknown): Record<string, unknown> | undefined =>
      value !== null && typeof value === "object"
        ? (value as Record<string, unknown>)
        : undefined;
    const meta = asRecord(asRecord(error)?.["meta"]);
    const cause = asRecord(asRecord(error)?.["cause"]);
    const nestedCause = asRecord(cause?.["cause"]);
    const driverAdapterError = asRecord(meta?.["driverAdapterError"]);
    const driverCause = asRecord(driverAdapterError?.["cause"]);
    const driverNestedCause = asRecord(driverCause?.["cause"]);
    const diagnosticRecords = [
      meta,
      cause,
      nestedCause,
      driverAdapterError,
      driverCause,
      driverNestedCause,
    ].filter((value): value is Record<string, unknown> => value !== undefined);
    const codeCandidates = diagnosticRecords.flatMap((record) => [
      record["code"],
      record["sqlState"],
      record["sqlstate"],
      record["originalCode"],
    ]);
    let databaseCode = codeCandidates.find(
      (value): value is string =>
        typeof value === "string" && /^[0-9A-Z]{5}$/.test(value) && !/^P[0-9]{4}$/.test(value),
    );
    if (!databaseCode) {
      // Adapter errors may expose only originalMessage. Extract a SQLSTATE
      // without logging the message, SQL text, or bound parameters.
      for (const record of diagnosticRecords) {
        const message = [record["message"], record["originalMessage"]].find(
          (value): value is string => typeof value === "string",
        );
        if (!message) continue;
        const match = message.match(/(?:SQLSTATE\s*|Code:\s*[\`']?)([0-9A-Z]{5})\b/i);
        const candidateCode = match?.[1];
        if (candidateCode && !/^P[0-9]{4}$/.test(candidateCode)) {
          databaseCode = candidateCode;
          break;
        }
      }
    }
    const safeKeys = (record: Record<string, unknown> | undefined) =>
      record
        ? Object.keys(record).filter((key) => /^[a-zA-Z0-9_]{1,40}$/.test(key)).sort()
        : [];
    const metadataKeys = safeKeys(meta);
    const driverAdapterErrorKeys = safeKeys(driverAdapterError);
    const driverCauseKeys = safeKeys(driverCause);
    const driverNestedCauseKeys = safeKeys(driverNestedCause);
    // PostgreSQL adapter exposes the undefined relation name as cause.table.
    // Log only a strictly validated identifier; never log originalMessage.
    const rawDatabaseTable = [driverCause?.["table"], driverNestedCause?.["table"]].find(
      (value): value is string =>
        typeof value === "string" && /^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(value),
    );

    console.error("OPAQUE account recovery email confirmation failed", {
      errorName,
      ...(errorCode ? { errorCode } : {}),
      ...(databaseCode ? { databaseCode } : {}),
      ...(rawDatabaseTable ? { databaseTable: rawDatabaseTable } : {}),
      ...(metadataKeys.length ? { metadataKeys } : {}),
      ...(driverAdapterErrorKeys.length ? { driverAdapterErrorKeys } : {}),
      ...(driverCauseKeys.length ? { driverCauseKeys } : {}),
      ...(driverNestedCauseKeys.length ? { driverNestedCauseKeys } : {}),
    });
    return NextResponse.json({ message: "暂时无法确认恢复请求，请稍后重试" }, { status: 503 });
  }
}
