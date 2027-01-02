import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { eq, sql } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { authSession, userCredential } from "@/lib/db/schema";
import type { AuthUser } from "@/lib/schemas/auth";
import { revokeAuthSession } from "@/lib/security/auth-persistence";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

const AUTH_COOKIE = "calendar_auth";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

async function getDatabaseSessionExpiry(database: Database): Promise<Date> {
  const result = await database.execute<{ expiresAt: Date }>(
    sql`SELECT clock_timestamp() + (${SESSION_MAX_AGE_SECONDS} * INTERVAL '1 second') AS "expiresAt"`,
  );
  const rawExpiry = result.rows[0]?.expiresAt;
  const expiresAt = rawExpiry instanceof Date ? rawExpiry : new Date(rawExpiry as unknown as string);
  if (!Number.isFinite(expiresAt.getTime())) {
    throw new Error("AUTH_SESSION_EXPIRY_UNAVAILABLE");
  }
  return expiresAt;
}

export type CurrentAuthSessionContext = {
  user: AuthUser;
  sessionId: string;
  credentialVersion: number;
  deviceId: string | null;
  deviceOwnerId: string | null;
};

/** Resolve the authenticated user and exact server-side session behind the HttpOnly cookie. */
export async function getCurrentAuthSessionContext(database: Database): Promise<CurrentAuthSessionContext | null> {
  const store = await cookies();
  const token = store.get(AUTH_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/i.test(token)) return null;

  type CurrentSessionRow = {
    sessionId: string;
    sessionRevokedAt: Date | null;
    sessionCredentialVersion: number;
    userId: string;
    email: string | null;
    nickname: string;
    avatarMimeType: string | null;
    role: AuthUser["role"];
    currentCredentialVersion: number;
    isUnexpired: boolean;
    deviceId: string | null;
    deviceOwnerId: string | null;
  };

  const tokenHash = hashToken(token);
  const result = await database.execute<CurrentSessionRow>(sql`
    SELECT s."id" AS "sessionId", s."revokedAt" AS "sessionRevokedAt",
      s."credentialVersion" AS "sessionCredentialVersion", s."deviceId" AS "deviceId",
      s."deviceOwnerId" AS "deviceOwnerId", u."id" AS "userId",
      u."email" AS "email", u."nickname" AS "nickname", u."avatarMimeType" AS "avatarMimeType",
      u."role" AS "role", COALESCE(c."credentialVersion", 0)::int AS "currentCredentialVersion",
      (s."expiresAt" > clock_timestamp()) AS "isUnexpired"
    FROM "AuthSession" s
    INNER JOIN "User" u ON u."id" = s."userId"
    LEFT JOIN "UserCredential" c ON c."userId" = u."id"
    WHERE s."tokenHash" = ${tokenHash}
    LIMIT 1
  `);
  const session = result.rows[0];
  if (!session || session.sessionRevokedAt) return null;
  if (session.sessionCredentialVersion !== session.currentCredentialVersion) {
    await revokeAuthSession(database, tokenHash);
    return null;
  }
  if (!session.isUnexpired || !session.email) {
    await revokeAuthSession(database, tokenHash);
    return null;
  }

  return {
    user: {
      id: session.userId,
      email: session.email,
      nickname: session.nickname,
      hasAvatar: Boolean(session.avatarMimeType),
      role: session.role,
    },
    sessionId: session.sessionId,
    credentialVersion: session.currentCredentialVersion,
    deviceId: session.deviceId,
    deviceOwnerId: session.deviceOwnerId,
  };
}

export async function getCurrentUser(database: Database): Promise<AuthUser | null> {
  return (await getCurrentAuthSessionContext(database))?.user ?? null;
}

/**
 * Serialize session issuance against credential mutation on the User row.
 * User -> UserCredential is the shared lock order used by password and OPAQUE
 * credential transitions. Session and LOGIN_SUCCESS audit are one transaction.
 */
export async function persistAuthSession(
  database: Database | DatabaseTransaction,
  input: { userId: string; expectedCredentialVersion?: number; tokenHash: string; expiresAt: Date; operationKey?: string },
): Promise<number> {
  if (
    !/^[a-f0-9]{64}$/.test(input.tokenHash) ||
    !(input.expiresAt instanceof Date) ||
    !Number.isFinite(input.expiresAt.getTime())
  ) {
    throw new Error("AUTH_SESSION_INPUT_INVALID");
  }

  return database.transaction(async (tx) => {
    const locked = await tx.execute<{ id: string }>(sql`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `);
    if (locked.rows.length !== 1) throw new Error("AUTH_ACCOUNT_UNAVAILABLE");

    const credentials = await tx
      .select({ credentialVersion: userCredential.credentialVersion })
      .from(userCredential)
      .where(eq(userCredential.userId, input.userId))
      .limit(1);
    const currentVersion = credentials[0]?.credentialVersion ?? 0;
    if (
      input.expectedCredentialVersion !== undefined &&
      input.expectedCredentialVersion !== currentVersion
    ) {
      throw new Error("AUTH_CREDENTIAL_CHANGED");
    }

    const expiry = await tx.execute<{ valid: boolean }>(sql`
      SELECT (${input.expiresAt}::timestamptz > clock_timestamp()) AS "valid"
    `);
    if (expiry.rows[0]?.valid !== true) throw new Error("AUTH_SESSION_EXPIRY_INVALID");

    const sessionId = randomUUID();
    await tx.insert(authSession).values({
      id: sessionId,
      tokenHash: input.tokenHash,
      userId: input.userId,
      credentialVersion: currentVersion,
      expiresAt: input.expiresAt,
    });
    await tx.insert(authAuditEvent).values({
      id: randomUUID(),
      userId: input.userId,
      sessionId,
      eventType: "LOGIN_SUCCESS",
      result: "SUCCESS",
      metadata: buildAuthAuditMetadata("LOGIN_SUCCESS", input.operationKey ? { operationKey: input.operationKey } : {}),
    });
    return currentVersion;
  });
}

export async function createAuthSession(database: Database, userId: string, expectedCredentialVersion?: number, operationKey?: string) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = await getDatabaseSessionExpiry(database);
  await persistAuthSession(database, {
    userId,
    ...(expectedCredentialVersion !== undefined ? { expectedCredentialVersion } : {}),
    tokenHash: hashToken(token),
    expiresAt,
    ...(operationKey ? { operationKey } : {}),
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

export async function persistOpaqueAuthSession(
  database: Database | DatabaseTransaction,
  input: { userId: string; expectedCredentialVersion: number; tokenHash: string; expiresAt: Date; operationKey?: string },
): Promise<void> {
  if (
    !/^[a-f0-9]{64}$/.test(input.tokenHash) ||
    !Number.isSafeInteger(input.expectedCredentialVersion) ||
    input.expectedCredentialVersion < 0 ||
    !(input.expiresAt instanceof Date) ||
    !Number.isFinite(input.expiresAt.getTime())
  ) {
    throw new Error("OPAQUE_SESSION_INPUT_INVALID");
  }

  await database.transaction(async (tx) => {
    const locked = await tx.execute<{ id: string }>(sql`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `);
    if (locked.rows.length !== 1) throw new Error("OPAQUE_ACCOUNT_UNAVAILABLE");

    const credentials = await tx
      .select({
        authScheme: userCredential.authScheme,
        credentialVersion: userCredential.credentialVersion,
        opaqueKeyId: userCredential.opaqueKeyId,
        opaqueRecord: userCredential.opaqueRecord,
      })
      .from(userCredential)
      .where(eq(userCredential.userId, input.userId))
      .limit(1);
    const credential = credentials[0];
    if (
      credential?.authScheme !== "OPAQUE" ||
      credential.credentialVersion !== input.expectedCredentialVersion ||
      credential.opaqueKeyId !== "opaque-ristretto255-v1" ||
      !(credential.opaqueRecord instanceof Uint8Array) ||
      credential.opaqueRecord.byteLength === 0
    ) {
      throw new Error("OPAQUE_CREDENTIAL_CHANGED");
    }

    const expiry = await tx.execute<{ valid: boolean }>(sql`
      SELECT (${input.expiresAt}::timestamptz > clock_timestamp()) AS "valid"
    `);
    if (expiry.rows[0]?.valid !== true) throw new Error("OPAQUE_SESSION_EXPIRY_INVALID");

    const sessionId = randomUUID();
    await tx.insert(authSession).values({
      id: sessionId,
      tokenHash: input.tokenHash,
      userId: input.userId,
      credentialVersion: input.expectedCredentialVersion,
      expiresAt: input.expiresAt,
    });
    await tx.insert(authAuditEvent).values({
      id: randomUUID(),
      userId: input.userId,
      sessionId,
      eventType: "LOGIN_SUCCESS",
      result: "SUCCESS",
      metadata: buildAuthAuditMetadata("LOGIN_SUCCESS", input.operationKey ? { operationKey: input.operationKey } : {}),
    });
  });
}

export async function createOpaqueAuthSession(database: Database, userId: string, expectedCredentialVersion: number, operationKey?: string) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = await getDatabaseSessionExpiry(database);
  await persistOpaqueAuthSession(database, {
    userId,
    expectedCredentialVersion,
    tokenHash: hashToken(token),
    expiresAt,
    ...(operationKey ? { operationKey } : {}),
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

export async function destroyAuthSession(database: Database, operationKey?: string) {
  const store = await cookies();
  const token = store.get(AUTH_COOKIE)?.value;
  if (token && /^[a-f0-9]{64}$/i.test(token)) {
    await revokeAuthSession(database, hashToken(token), "LOGOUT", operationKey);
  }
  store.delete(AUTH_COOKIE);
}
