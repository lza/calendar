import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentAuthSessionContext } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { db } from "@/lib/db/client";
import { readLimitedJson } from "@/lib/security/read-limited-json";
import { completeDeviceEnrollment, getValidatedDeviceEnrollmentOrigin } from "@/lib/security/device-enrollment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const base64Url = z.string().regex(/^[A-Za-z0-9_-]+$/);
const requestSchema = z.object({
  challengeId: z.string().uuid(), nonce: z.string().length(43).regex(/^[A-Za-z0-9_-]{43}$/),
  publicKeySpki: base64Url.min(100).max(200), signature: base64Url.length(86),
  label: z.string().trim().min(1).max(100).optional(),
}).strict();
function decodeCanonicalBase64Url(value: string): Buffer | null {
  try { const bytes = Buffer.from(value, "base64url"); return bytes.length && bytes.toString("base64url") === value ? bytes : null; }
  catch { return null; }
}

export async function POST(request: Request) {
  const context = await getCurrentAuthSessionContext(db);
  if (!context) return NextResponse.json({ message: "请先登录" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const origin = getValidatedDeviceEnrollmentOrigin(request);
  if (!origin) return NextResponse.json({ message: "请求来源无效" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const mediaType = (request.headers.get("content-type") ?? "").split(";", 1)[0]?.trim().toLowerCase() ?? "";
  if (mediaType !== "application/json") {
    return NextResponse.json({ message: "请求内容类型无效" }, { status: 415, headers: { "Cache-Control": "no-store" } });
  }
  const limited = await enforceAuthRateLimit(request, [
    { scope: "device-enrollment-finish:ip", identifier: "$ip", limit: 20, windowMs: 60 * 60 * 1000 },
    { scope: "device-enrollment-finish:user", identifier: context.user.id, limit: 10, windowMs: 60 * 60 * 1000 },
  ], db);
  if (limited) return limited;
  const body = await readLimitedJson(request, 4 * 1024);
  if (!body.ok) return NextResponse.json({ message: body.reason === "too_large" ? "请求内容过大" : "请求内容必须是合法 JSON" }, {
    status: body.reason === "too_large" ? 413 : 400, headers: { "Cache-Control": "no-store" },
  });
  const parsed = requestSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ message: "设备登记信息不合法" }, { status: 422, headers: { "Cache-Control": "no-store" } });
  const publicKeySpki = decodeCanonicalBase64Url(parsed.data.publicKeySpki);
  const signature = decodeCanonicalBase64Url(parsed.data.signature);
  if (!publicKeySpki || !signature || publicKeySpki.byteLength < 80 || publicKeySpki.byteLength > 128 || signature.byteLength !== 64) {
    return NextResponse.json({ message: "设备登记证明无效" }, { status: 422, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const result = await completeDeviceEnrollment(db, {
      userId: context.user.id, sessionId: context.sessionId, expectedCredentialVersion: context.credentialVersion,
      challengeId: parsed.data.challengeId, nonce: parsed.data.nonce, origin, publicKeySpki, signature,
      operationKey: "calendar.auth.deviceenrollment.finish.post",
      ...(parsed.data.label !== undefined ? { label: parsed.data.label } : {}),
    });
    if (!result.ok) return NextResponse.json({ message: "设备登记挑战已失效或证明无效，请重新开始登记。" }, {
      status: 409, headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
    });
    return NextResponse.json({ deviceId: result.deviceId, status: "ACTIVE" }, {
      headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
    });
  } catch (error) {
    console.error("Device enrollment completion failed", { errorName: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ message: "设备登记暂时不可用，请稍后重试。" }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}
