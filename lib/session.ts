import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { AuthUser } from "@/lib/schemas/auth";

const AUTH_COOKIE = "calendar_auth";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
function hashToken(token: string) { return createHash("sha256").update(token).digest("hex"); }

export async function getCurrentUser(): Promise<AuthUser | null> {
  const store = await cookies();
  const token = store.get(AUTH_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/i.test(token)) return null;
  const session = await prisma.authSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { id: true, email: true, nickname: true, avatarMimeType: true, role: true } } },
  });
  if (!session || session.revokedAt) return null;
  if (session.expiresAt <= new Date() || !session.user.email) {
    await prisma.authSession.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return null;
  }
  return { id: session.user.id, email: session.user.email, nickname: session.user.nickname, hasAvatar: Boolean(session.user.avatarMimeType), role: session.user.role };
}

export async function createAuthSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  await prisma.authSession.create({ data: { tokenHash: hashToken(token), userId, expiresAt } });
  const store = await cookies();
  store.set(AUTH_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_MAX_AGE_SECONDS });
}

/**
 * Creates an OPAQUE-authenticated session only while the credential version
 * verified by the protocol is still current. The User row lock serializes
 * this with password changes/resets, which use the same lock order.
 */
export async function createOpaqueAuthSession(userId: string, expectedCredentialVersion: number) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE
    `;
    if (locked.length !== 1) throw new Error("OPAQUE_ACCOUNT_UNAVAILABLE");
    const credential = await tx.userCredential.findUnique({
      where: { userId },
      select: { authScheme: true, credentialVersion: true, opaqueKeyId: true },
    });
    if (
      credential?.authScheme !== "OPAQUE" ||
      credential.credentialVersion !== expectedCredentialVersion ||
      credential.opaqueKeyId !== "opaque-ristretto255-v1"
    ) {
      throw new Error("OPAQUE_CREDENTIAL_CHANGED");
    }
    await tx.authSession.create({
      data: {
        tokenHash: hashToken(token),
        userId,
        credentialVersion: expectedCredentialVersion,
        expiresAt,
      },
    });
  });
  const store = await cookies();
  store.set(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function destroyAuthSession() {
  const store = await cookies();
  const token = store.get(AUTH_COOKIE)?.value;
  if (token && /^[a-f0-9]{64}$/i.test(token)) {
    await prisma.$transaction(async (tx) => {
      const clockRows = await tx.$queryRaw<Array<{ now: Date }>>`
        SELECT clock_timestamp() AS "now"
      `;
      const now = clockRows[0]?.now;
      if (!now) throw new Error("Unable to read PostgreSQL clock");
      await tx.authSession.updateMany({
        where: { tokenHash: hashToken(token), revokedAt: null },
        data: { revokedAt: now },
      });
    });
  }
  store.delete(AUTH_COOKIE);
}
