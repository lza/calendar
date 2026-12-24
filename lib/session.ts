import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { AuthUser } from "@/lib/schemas/auth";
import type { PrismaClient } from "@/app/generated/prisma/client";
import { revokeAuthSession } from "@/lib/security/auth-persistence";

const AUTH_COOKIE = "calendar_auth";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
function hashToken(token: string) { return createHash("sha256").update(token).digest("hex"); }

async function getDatabaseSessionExpiry(db: PrismaClient): Promise<Date> {
  const rows = await db.$queryRaw<Array<{ expiresAt: Date }>>`
    SELECT clock_timestamp() + (${SESSION_MAX_AGE_SECONDS} * INTERVAL '1 second') AS "expiresAt"
  `;
  const expiresAt = rows[0]?.expiresAt;
  if (!(expiresAt instanceof Date) || !Number.isFinite(expiresAt.getTime())) {
    throw new Error("AUTH_SESSION_EXPIRY_UNAVAILABLE");
  }
  return expiresAt;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const store = await cookies();
  const token = store.get(AUTH_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/i.test(token)) return null;
  type CurrentSessionRow = {
    sessionId: string;
    sessionRevokedAt: Date | null;
    sessionCredentialVersion: number;
    expiresAt: Date;
    userId: string;
    email: string | null;
    nickname: string;
    avatarMimeType: string | null;
    role: AuthUser["role"];
    currentCredentialVersion: number;
    isUnexpired: boolean;
  };
  // Keep session, account profile, and credential-version reads in one SQL
  // statement so they share a PostgreSQL statement snapshot. Scalar IDs and an
  // explicit JOIN avoid relying on Prisma relation navigation/emulation.
  const rows = await prisma.$queryRaw<CurrentSessionRow[]>`
    SELECT
      s."id" AS "sessionId",
      s."revokedAt" AS "sessionRevokedAt",
      s."credentialVersion" AS "sessionCredentialVersion",
      s."expiresAt" AS "expiresAt",
      u."id" AS "userId",
      u."email" AS "email",
      u."nickname" AS "nickname",
      u."avatarMimeType" AS "avatarMimeType",
      u."role" AS "role",
      COALESCE(c."credentialVersion", 0)::int AS "currentCredentialVersion",
      (s."expiresAt" > clock_timestamp()) AS "isUnexpired"
    FROM "AuthSession" s
    INNER JOIN "User" u ON u."id" = s."userId"
    LEFT JOIN "UserCredential" c ON c."userId" = u."id"
    WHERE s."tokenHash" = ${hashToken(token)}
    LIMIT 1
  `;
  const session = rows[0];
  if (!session || session.sessionRevokedAt) return null;
  if (session.sessionCredentialVersion !== session.currentCredentialVersion) {
    await revokeAuthSession(prisma, hashToken(token));
    return null;
  }
  if (!session.isUnexpired || !session.email) {
    await revokeAuthSession(prisma, hashToken(token));
    return null;
  }
  return {
    id: session.userId,
    email: session.email,
    nickname: session.nickname,
    hasAvatar: Boolean(session.avatarMimeType),
    role: session.role,
  };
}

/**
 * Persist a legacy application session only while the credential version
 * observed during password verification is still current. Locking the User
 * row serializes this with password changes and resets.
 */
export async function persistAuthSession(
  db: PrismaClient,
  input: {
    userId: string;
    expectedCredentialVersion?: number;
    tokenHash: string;
    expiresAt: Date;
  },
): Promise<number> {
  if (
    !/^[a-f0-9]{64}$/.test(input.tokenHash) ||
    !(input.expiresAt instanceof Date) ||
    !Number.isFinite(input.expiresAt.getTime())
  ) throw new Error("AUTH_SESSION_INPUT_INVALID");

  return db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `;
    if (locked.length !== 1) throw new Error("AUTH_ACCOUNT_UNAVAILABLE");
    const credential = await tx.userCredential.findUnique({
      where: { userId: input.userId },
      select: { credentialVersion: true },
    });
    const currentVersion = credential?.credentialVersion ?? 0;
    if (
      input.expectedCredentialVersion !== undefined &&
      input.expectedCredentialVersion !== currentVersion
    ) {
      throw new Error("AUTH_CREDENTIAL_CHANGED");
    }
    const expiry = await tx.$queryRaw<Array<{ valid: boolean }>>`
      SELECT (${input.expiresAt}::timestamptz > clock_timestamp()) AS "valid"
    `;
    if (expiry[0]?.valid !== true) throw new Error("AUTH_SESSION_EXPIRY_INVALID");

    const createdSession = await tx.authSession.create({
      data: {
        tokenHash: input.tokenHash,
        userId: input.userId,
        credentialVersion: currentVersion,
        expiresAt: input.expiresAt,
      },
      select: { id: true },
    });
    await tx.authAuditEvent.create({
      data: {
        userId: input.userId,
        sessionId: createdSession.id,
        eventType: "LOGIN_SUCCESS",
        result: "SUCCESS",
      },
    });
    return currentVersion;
  });
}

export async function createAuthSession(userId: string, expectedCredentialVersion?: number) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = await getDatabaseSessionExpiry(prisma);
  await persistAuthSession(prisma, {
    userId,
    expectedCredentialVersion,
    tokenHash: hashToken(token),
    expiresAt,
  });
  const store = await cookies();
  store.set(AUTH_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_MAX_AGE_SECONDS });
}

/**
 * Creates an OPAQUE-authenticated session only while the credential version
 * verified by the protocol is still current. The User row lock serializes
 * this with password changes/resets, which use the same lock order.
 */
export async function persistOpaqueAuthSession(
  db: PrismaClient,
  input: {
    userId: string;
    expectedCredentialVersion: number;
    tokenHash: string;
    expiresAt: Date;
  },
): Promise<void> {
  if (
    !/^[a-f0-9]{64}$/.test(input.tokenHash) ||
    !Number.isSafeInteger(input.expectedCredentialVersion) ||
    input.expectedCredentialVersion < 0 ||
    !(input.expiresAt instanceof Date) ||
    !Number.isFinite(input.expiresAt.getTime())
  ) throw new Error("OPAQUE_SESSION_INPUT_INVALID");

  await db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `;
    if (locked.length !== 1) throw new Error("OPAQUE_ACCOUNT_UNAVAILABLE");
    const credential = await tx.userCredential.findUnique({
      where: { userId: input.userId },
      select: { authScheme: true, credentialVersion: true, opaqueKeyId: true, opaqueRecord: true },
    });
    if (
      credential?.authScheme !== "OPAQUE" ||
      credential.credentialVersion !== input.expectedCredentialVersion ||
      credential.opaqueKeyId !== "opaque-ristretto255-v1" ||
      !(credential.opaqueRecord instanceof Uint8Array) ||
      credential.opaqueRecord.byteLength === 0
    ) {
      throw new Error("OPAQUE_CREDENTIAL_CHANGED");
    }
    const expiry = await tx.$queryRaw<Array<{ valid: boolean }>>`
      SELECT (${input.expiresAt}::timestamptz > clock_timestamp()) AS "valid"
    `;
    if (expiry[0]?.valid !== true) throw new Error("OPAQUE_SESSION_EXPIRY_INVALID");

    const createdSession = await tx.authSession.create({
      data: {
        tokenHash: input.tokenHash,
        userId: input.userId,
        credentialVersion: input.expectedCredentialVersion,
        expiresAt: input.expiresAt,
      },
      select: { id: true },
    });
    await tx.authAuditEvent.create({
      data: {
        userId: input.userId,
        sessionId: createdSession.id,
        eventType: "LOGIN_SUCCESS",
        result: "SUCCESS",
      },
    });
  });
}

export async function createOpaqueAuthSession(userId: string, expectedCredentialVersion: number) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = await getDatabaseSessionExpiry(prisma);
  await persistOpaqueAuthSession(prisma, {
    userId,
    expectedCredentialVersion,
    tokenHash: hashToken(token),
    expiresAt,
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
    await revokeAuthSession(prisma, hashToken(token), "LOGOUT");
  }
  store.delete(AUTH_COOKIE);
}
