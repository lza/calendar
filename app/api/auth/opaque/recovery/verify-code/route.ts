import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import {
  consumeOpaqueRecoveryCodeForTransaction,
  type OpaqueRecoveryCodeDiagnostics,
} from "@/lib/security/opaque-recovery-code-consumption";

export const runtime = "nodejs";

const requestSchema = z.object({
  recoveryId: z.uuid(),
  // Copy/paste may include surrounding line breaks or spaces. Trim only the
  // edges; the recovery-code parser still rejects internal whitespace.
  code: z.string().trim().min(26).max(30),
}).strict();

export async function POST(request: Request) {
  if (process.env.OPAQUE_PROTOTYPE_ENABLED !== "true") {
    return NextResponse.json({ message: "Not found" }, { status: 404 });
  }

  const ipLimit = await enforceAuthRateLimit(request, [
    { scope: "opaque-recovery-code:ip", identifier: "$ip", limit: 20, windowMs: 60 * 60 * 1000 },
  ], db);
  if (ipLimit) return ipLimit;

  const bodyResult = await readLimitedJson(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { message: bodyResult.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }

  const parsed = requestSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    console.warn("OPAQUE recovery code verification rejected", { reason: "request-validation-failed" });
    return NextResponse.json({ message: "恢复码无效或恢复请求已过期。" }, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const transactionLimit = await enforceAuthRateLimit(request, [
    {
      scope: "opaque-recovery-code:transaction",
      identifier: parsed.data.recoveryId,
      limit: 10,
      windowMs: 60 * 60 * 1000,
    },
  ], db);
  if (transactionLimit) return transactionLimit;

  try {
    const diagnostics: OpaqueRecoveryCodeDiagnostics = {};
    const accepted = await consumeOpaqueRecoveryCodeForTransaction(db, { ...parsed.data, operationKey: "calendar.auth.opaque.recovery.verifycode.post" }, diagnostics);
    if (!accepted) {
      // Log only a fixed internal reason code. Never log the submitted code,
      // its digest, email address, token, or other recovery secret.
      console.warn("OPAQUE recovery code verification rejected", {
        reason: diagnostics.rejectionReason ?? "unknown-rejection",
      });
      return NextResponse.json({ message: "恢复码无效或恢复请求已过期。" }, {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      });
    }
    return NextResponse.json({
      message: "恢复码验证成功。下一步将创建新的 OPAQUE 凭据；当前凭据和登录会话尚未改变。",
      recoveryId: parsed.data.recoveryId,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("OPAQUE recovery code verification failed");
    return NextResponse.json({ message: "暂时无法验证恢复码，请稍后重试。" }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
