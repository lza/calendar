import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { createHash, createPublicKey, randomBytes, randomUUID, verify as verifySignature } from "node:crypto";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { authDevice, authSession, deviceEnrollmentChallenge, user, userCredential } from "@/lib/db/schema";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const DEVICE_ENROLLMENT_AUDIENCE = "carve-time-calendar:device-enrollment:v1";
const PURPOSE = "DEVICE_ENROLLMENT";
const ALGORITHM = "ECDSA_P256_SHA256";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function postgresDate(value: unknown): Date {
  const date = value instanceof Date ? value : new Date(value as string);
  if (!Number.isFinite(date.getTime())) throw new Error("DEVICE_ENROLLMENT_CLOCK_UNAVAILABLE");
  return date;
}
async function databaseNow(tx: DatabaseTransaction): Promise<Date> {
  const result = await tx.execute<{ now: Date }>(sql`SELECT clock_timestamp() AS "now"`);
  return postgresDate(result.rows[0]?.now);
}

export function isAllowedDeviceEnrollmentOrigin(origin: string): boolean {
  if (typeof origin !== "string" || origin.length < 8 || origin.length > 255) return false;
  try {
    const url = new URL(origin);
    if (url.origin !== origin || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return false;
    if (url.protocol === "https:") return true;
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch { return false; }
}
export function getValidatedDeviceEnrollmentOrigin(request: Request): string | null {
  const origin = request.headers.get("origin");
  if (!origin || origin === "null" || !isAllowedDeviceEnrollmentOrigin(origin)) return null;
  const configuredAppUrl = process.env.APP_URL;
  if (configuredAppUrl) {
    try { return new URL(configuredAppUrl).origin === origin ? origin : null; }
    catch { return null; }
  }
  if (process.env.NODE_ENV === "production") return null;
  try { return new URL(request.url).origin === origin ? origin : null; }
  catch { return null; }
}
export function createDeviceEnrollmentProofMessage(input: {
  challengeId: string; nonce: string; userId: string; sessionId: string;
  credentialVersion: number; origin: string;
}): string {
  return JSON.stringify([
    "carve-time-device-enrollment-proof", "v1", input.challengeId, input.nonce,
    input.userId, input.sessionId, input.credentialVersion, PURPOSE, input.origin,
    DEVICE_ENROLLMENT_AUDIENCE,
  ]);
}
export type IssueDeviceEnrollmentChallengeResult =
  | { ok: true; challengeId: string; nonce: string; expiresAt: Date; proofMessage: string }
  | { ok: false; reason: "SESSION_UNAVAILABLE" | "SESSION_ALREADY_BOUND" | "CREDENTIAL_CHANGED" };

export async function issueDeviceEnrollmentChallenge(
  db: Database | DatabaseTransaction,
  input: { userId: string; sessionId: string; expectedCredentialVersion: number; origin: string; operationKey?: string },
): Promise<IssueDeviceEnrollmentChallengeResult> {
  if (!UUID.test(input.userId) || !UUID.test(input.sessionId) ||
      !Number.isSafeInteger(input.expectedCredentialVersion) || input.expectedCredentialVersion < 0 ||
      !isAllowedDeviceEnrollmentOrigin(input.origin)) throw new Error("DEVICE_ENROLLMENT_INPUT_INVALID");
  const nonce = randomBytes(32).toString("base64url");
  const nonceHash = createHash("sha256").update(nonce).digest("hex");
  return db.transaction(async (tx) => {
    // Serialize with credential mutation and session revocation in canonical order.
    const users = await tx.select({ id: user.id }).from(user).where(eq(user.id, input.userId)).for("update").limit(1);
    if (!users.length) return { ok: false, reason: "SESSION_UNAVAILABLE" } as const;
    const credentials = await tx.select({ credentialVersion: userCredential.credentialVersion })
      .from(userCredential).where(eq(userCredential.userId, input.userId)).for("update").limit(1);
    const version = credentials[0]?.credentialVersion ?? 0;
    if (version !== input.expectedCredentialVersion) return { ok: false, reason: "CREDENTIAL_CHANGED" } as const;
    const sessions = await tx.select({
      id: authSession.id, credentialVersion: authSession.credentialVersion,
      deviceId: authSession.deviceId, deviceOwnerId: authSession.deviceOwnerId,
      revokedAt: authSession.revokedAt, expiresAt: authSession.expiresAt,
    }).from(authSession).where(and(eq(authSession.id, input.sessionId), eq(authSession.userId, input.userId)))
      .for("update").limit(1);
    const session = sessions[0];
    if (!session || session.revokedAt || session.credentialVersion !== version) {
      return { ok: false, reason: "SESSION_UNAVAILABLE" } as const;
    }
    if (session.deviceId !== null || session.deviceOwnerId !== null) return { ok: false, reason: "SESSION_ALREADY_BOUND" } as const;
    const pending = await tx.select({ id: deviceEnrollmentChallenge.id }).from(deviceEnrollmentChallenge)
      .where(and(eq(deviceEnrollmentChallenge.sessionId, input.sessionId), eq(deviceEnrollmentChallenge.status, "PENDING")))
      .orderBy(deviceEnrollmentChallenge.id).for("update");
    if (pending.length) await tx.update(deviceEnrollmentChallenge).set({ status: "REVOKED" })
      .where(and(inArray(deviceEnrollmentChallenge.id, pending.map((row) => row.id)), eq(deviceEnrollmentChallenge.status, "PENDING")));
    const now = await databaseNow(tx);
    if (session.expiresAt <= now) return { ok: false, reason: "SESSION_UNAVAILABLE" } as const;
    const challengeId = randomUUID();
    const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_MS);
    await tx.insert(deviceEnrollmentChallenge).values({
      id: challengeId, userId: input.userId, sessionId: input.sessionId, credentialVersion: version,
      nonceHash, origin: input.origin, expiresAt, status: "PENDING",
    });
    await tx.insert(authAuditEvent).values({
      id: randomUUID(), userId: input.userId, sessionId: input.sessionId,
      eventType: "DEVICE_ENROLLMENT_CHALLENGE_ISSUED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("DEVICE_ENROLLMENT_CHALLENGE_ISSUED", {
        credentialVersion: version, ...(input.operationKey ? { operationKey: input.operationKey } : {}),
      }),
    });
    return {
      ok: true, challengeId, nonce, expiresAt,
      proofMessage: createDeviceEnrollmentProofMessage({
        challengeId, nonce, userId: input.userId, sessionId: input.sessionId,
        credentialVersion: version, origin: input.origin,
      }),
    } as const;
  }, { isolationLevel: "read committed" });
}

export type CompleteDeviceEnrollmentInput = {
  userId: string; sessionId: string; expectedCredentialVersion: number;
  challengeId: string; nonce: string; origin: string;
  publicKeySpki: Uint8Array; signature: Uint8Array; label?: string; operationKey?: string;
};
export type CompleteDeviceEnrollmentResult = { ok: true; deviceId: string } | { ok: false };
function verifyProof(input: CompleteDeviceEnrollmentInput, challenge: {
  userId: string; sessionId: string; credentialVersion: number; origin: string;
}): boolean {
  try {
    if (input.publicKeySpki.byteLength < 80 || input.publicKeySpki.byteLength > 128 || input.signature.byteLength !== 64) return false;
    const key = createPublicKey({ key: Buffer.from(input.publicKeySpki), format: "der", type: "spki" });
    if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1") return false;
    if (!Buffer.from(key.export({ format: "der", type: "spki" })).equals(Buffer.from(input.publicKeySpki))) return false;
    const message = createDeviceEnrollmentProofMessage({
      challengeId: input.challengeId, nonce: input.nonce, userId: challenge.userId,
      sessionId: challenge.sessionId, credentialVersion: challenge.credentialVersion, origin: challenge.origin,
    });
    return verifySignature("sha256", Buffer.from(message, "utf8"), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(input.signature));
  } catch { return false; }
}

/** Atomically consumes a proved challenge, creates the device, binds the Session and writes audit. */
export async function completeDeviceEnrollment(
  db: Database | DatabaseTransaction, input: CompleteDeviceEnrollmentInput,
): Promise<CompleteDeviceEnrollmentResult> {
  if (!UUID.test(input.userId) || !UUID.test(input.sessionId) || !UUID.test(input.challengeId) ||
      !Number.isSafeInteger(input.expectedCredentialVersion) || input.expectedCredentialVersion < 0 ||
      !isAllowedDeviceEnrollmentOrigin(input.origin) || !/^[A-Za-z0-9_-]{43}$/.test(input.nonce) ||
      input.publicKeySpki.byteLength < 80 || input.publicKeySpki.byteLength > 128 || input.signature.byteLength !== 64 ||
      (input.label !== undefined && (input.label.length < 1 || input.label.length > 100))) return { ok: false };
  const nonceHash = createHash("sha256").update(input.nonce).digest("hex");
  const candidates = await db.select({
    userId: deviceEnrollmentChallenge.userId, sessionId: deviceEnrollmentChallenge.sessionId,
    credentialVersion: deviceEnrollmentChallenge.credentialVersion, nonceHash: deviceEnrollmentChallenge.nonceHash,
    origin: deviceEnrollmentChallenge.origin,
  }).from(deviceEnrollmentChallenge).where(and(
    eq(deviceEnrollmentChallenge.id, input.challengeId), eq(deviceEnrollmentChallenge.status, "PENDING"),
    gt(deviceEnrollmentChallenge.expiresAt, sql`clock_timestamp()`),
  )).limit(1);
  const candidate = candidates[0];
  if (!candidate || candidate.userId !== input.userId || candidate.sessionId !== input.sessionId ||
      candidate.credentialVersion !== input.expectedCredentialVersion || candidate.nonceHash !== nonceHash ||
      candidate.origin !== input.origin || !verifyProof(input, candidate)) return { ok: false };

  return db.transaction(async (tx) => {
    const users = await tx.select({ id: user.id }).from(user).where(eq(user.id, input.userId)).for("update").limit(1);
    if (!users.length) return { ok: false } as const;
    const credentials = await tx.select({ credentialVersion: userCredential.credentialVersion })
      .from(userCredential).where(eq(userCredential.userId, input.userId)).for("update").limit(1);
    const version = credentials[0]?.credentialVersion ?? 0;
    if (version !== input.expectedCredentialVersion) return { ok: false } as const;
    const sessions = await tx.select({
      id: authSession.id, credentialVersion: authSession.credentialVersion,
      deviceId: authSession.deviceId, deviceOwnerId: authSession.deviceOwnerId,
      revokedAt: authSession.revokedAt, expiresAt: authSession.expiresAt,
    }).from(authSession).where(and(eq(authSession.id, input.sessionId), eq(authSession.userId, input.userId)))
      .for("update").limit(1);
    const session = sessions[0];
    if (!session || session.revokedAt || session.credentialVersion !== version ||
        session.deviceId !== null || session.deviceOwnerId !== null) return { ok: false } as const;
    const rows = await tx.select({
      id: deviceEnrollmentChallenge.id, status: deviceEnrollmentChallenge.status,
      credentialVersion: deviceEnrollmentChallenge.credentialVersion, nonceHash: deviceEnrollmentChallenge.nonceHash,
      origin: deviceEnrollmentChallenge.origin, expiresAt: deviceEnrollmentChallenge.expiresAt,
    }).from(deviceEnrollmentChallenge).where(and(
      eq(deviceEnrollmentChallenge.id, input.challengeId), eq(deviceEnrollmentChallenge.userId, input.userId),
      eq(deviceEnrollmentChallenge.sessionId, input.sessionId),
    )).for("update").limit(1);
    const challenge = rows[0];
    const now = await databaseNow(tx);
    if (!challenge || session.expiresAt <= now || challenge.status !== "PENDING" || challenge.expiresAt <= now ||
        challenge.credentialVersion !== version || challenge.nonceHash !== nonceHash || challenge.origin !== input.origin) {
      return { ok: false } as const;
    }
    const consumed = await tx.update(deviceEnrollmentChallenge).set({ status: "CONSUMED", consumedAt: now })
      .where(and(eq(deviceEnrollmentChallenge.id, input.challengeId), eq(deviceEnrollmentChallenge.status, "PENDING"),
        eq(deviceEnrollmentChallenge.nonceHash, nonceHash), eq(deviceEnrollmentChallenge.origin, input.origin),
        gt(deviceEnrollmentChallenge.expiresAt, now))).returning({ id: deviceEnrollmentChallenge.id });
    if (consumed.length !== 1) return { ok: false } as const;
    const deviceId = randomUUID();
    await tx.insert(authDevice).values({
      id: deviceId, userId: input.userId, publicKeySpki: Buffer.from(input.publicKeySpki),
      algorithm: ALGORITHM, status: "ACTIVE", credentialVersion: version,
      ...(input.label !== undefined ? { label: input.label } : {}),
    });
    const bound = await tx.update(authSession).set({ deviceId, deviceOwnerId: input.userId })
      .where(and(eq(authSession.id, input.sessionId), eq(authSession.userId, input.userId),
        eq(authSession.credentialVersion, version), isNull(authSession.deviceId), isNull(authSession.deviceOwnerId),
        isNull(authSession.revokedAt), gt(authSession.expiresAt, now))).returning({ id: authSession.id });
    if (bound.length !== 1) throw new Error("DEVICE_ENROLLMENT_SESSION_BIND_RACE");
    await tx.insert(authAuditEvent).values({
      id: randomUUID(), userId: input.userId, sessionId: input.sessionId, deviceId,
      eventType: "DEVICE_ENROLLED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("DEVICE_ENROLLED", { algorithm: ALGORITHM, credentialVersion: version, ...(input.operationKey ? { operationKey: input.operationKey } : {}) }),
    });
    return { ok: true, deviceId } as const;
  }, { isolationLevel: "read committed" });
}
