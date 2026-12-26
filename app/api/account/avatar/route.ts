import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { authAuditEvent, user } from "@/lib/db/schema";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";
import { getCurrentUser } from "@/lib/session";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { readLimitedFormData } from "@/lib/security/read-limited-form-data";
import { parseAvatarFormData } from "@/lib/security/avatar-form-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const MAX_AVATAR_REQUEST_BYTES = MAX_AVATAR_BYTES + 64 * 1024;

async function enforceAvatarWriteLimit(request: Request, userId: string) {
  return enforceAuthRateLimit(request, [
    { scope: "avatar-write:ip", identifier: "$ip", limit: 30, windowMs: 60 * 60 * 1000 },
    { scope: "avatar-write:user", identifier: userId, limit: 10, windowMs: 60 * 60 * 1000 },
  ]);
}

function detectImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export async function GET() {
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  const avatar = await db.transaction(async (tx) => {
    const [record] = await tx.select({ avatarData: user.avatarData, avatarMimeType: user.avatarMimeType }).from(user).where(eq(user.id, current.id)).limit(1);
    if (record?.avatarData && record.avatarMimeType) {
      await tx.insert(authAuditEvent).values({
        id: randomUUID(), userId: current.id, eventType: "AVATAR_ACCESSED", result: "SUCCESS",
        metadata: buildAuthAuditMetadata("AVATAR_ACCESSED", {
          mimeType: record.avatarMimeType, byteLength: record.avatarData.byteLength,
          operationKey: "calendar.account.avatar.get",
        }),
      });
    }
    return record;
  });
  if (!avatar?.avatarData || !avatar.avatarMimeType) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  return new Response(Buffer.from(avatar.avatarData), {
    headers: { "Content-Type": avatar.avatarMimeType, "Content-Length": String(avatar.avatarData.byteLength), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export async function POST(request: Request) {
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  const rateLimit = await enforceAvatarWriteLimit(request, current.id);
  if (rateLimit) return rateLimit;

  try {
    const formResult = await readLimitedFormData(request, MAX_AVATAR_REQUEST_BYTES);
    if (!formResult.ok) {
      return NextResponse.json(
        { message: formResult.reason === "too_large" ? "头像上传请求过大" : "头像上传表单不合法" },
        { status: formResult.reason === "too_large" ? 413 : 400 },
      );
    }
    const avatarResult = parseAvatarFormData(formResult.value);
    if (!avatarResult.ok) {
      return NextResponse.json(
        { message: avatarResult.reason === "missing_avatar" ? "请选择头像图片" : "头像上传表单字段不合法" },
        { status: 400 },
      );
    }
    const file = avatarResult.file;
    if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) return NextResponse.json({ message: "头像大小必须在 1 B 至 2 MB 之间" }, { status: 413 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mimeType = detectImageMime(bytes);
    if (!mimeType) return NextResponse.json({ message: "仅支持有效的 JPG、PNG 或 WebP 图片" }, { status: 415 });
    await db.transaction(async (tx) => {
      await tx.update(user).set({ avatarData: Buffer.from(bytes), avatarMimeType: mimeType, avatarUpdatedAt: new Date() }).where(eq(user.id, current.id));
      await tx.insert(authAuditEvent).values({
        id: randomUUID(), userId: current.id, eventType: "AVATAR_UPLOADED", result: "SUCCESS",
        metadata: buildAuthAuditMetadata("AVATAR_UPLOADED", {
          mimeType, byteLength: bytes.byteLength, operationKey: "calendar.account.avatar.post",
        }),
      });
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Avatar upload failed", error);
    return NextResponse.json({ message: "头像上传失败，请稍后重试" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ message: "请先登录" }, { status: 401 });
  const rateLimit = await enforceAvatarWriteLimit(request, current.id);
  if (rateLimit) return rateLimit;

  try {
    await db.transaction(async (tx) => {
      await tx.update(user).set({ avatarData: null, avatarMimeType: null, avatarUpdatedAt: null }).where(eq(user.id, current.id));
      await tx.insert(authAuditEvent).values({
        id: randomUUID(), userId: current.id, eventType: "AVATAR_DELETED", result: "SUCCESS",
        metadata: buildAuthAuditMetadata("AVATAR_DELETED", { operationKey: "calendar.account.avatar.delete" }),
      });
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Avatar deletion failed", error);
    return NextResponse.json({ message: "头像删除失败，请稍后重试" }, { status: 500 });
  }
}
