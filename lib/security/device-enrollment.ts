import { createHash, createPublicKey, randomBytes, verify as verifySignature } from "node:crypto";
import type { PrismaClient } from "@/app/generated/prisma/client";

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const DEVICE_ENROLLMENT_AUDIENCE = "carve-time-calendar:device-enrollment:v1";
const PURPOSE = "DEVICE_ENROLLMENT";
const ALGORITHM = "ECDSA_P256_SHA256";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
    try {
      const configuredOrigin = new URL(configuredAppUrl).origin;
      return configuredOrigin === origin ? origin : null;
    } catch { return null; }
  }
  // Production must pin the public origin explicitly; request.url may reflect
  // the private HTTP hop behind a TLS-terminating reverse proxy.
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
  db: PrismaClient,
  input: { userId: string; sessionId: string; expectedCredentialVersion: number; origin: string },
): Promise<IssueDeviceEnrollmentChallengeResult> {
  if (!UUID.test(input.userId) || !UUID.test(input.sessionId) ||
      !Number.isSafeInteger(input.expectedCredentialVersion) || input.expectedCredentialVersion < 0 ||
      !isAllowedDeviceEnrollmentOrigin(input.origin)) throw new Error("DEVICE_ENROLLMENT_INPUT_INVALID");
  const nonce = randomBytes(32).toString("base64url");
  const nonceHash = createHash("sha256").update(nonce).digest("hex");
  return db.$transaction(async (tx) => {
    // User -> UserCredential -> Session -> EnrollmentChallenge.
    const users = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `;
    if (users.length !== 1) return { ok: false, reason: "SESSION_UNAVAILABLE" } as const;
    const credentials = await tx.$queryRaw<Array<{ credentialVersion: number }>>`
      SELECT "credentialVersion" FROM "UserCredential" WHERE "userId" = ${input.userId}::uuid FOR UPDATE
    `;
    const currentVersion = credentials[0]?.credentialVersion ?? 0;
    if (currentVersion !== input.expectedCredentialVersion) return { ok: false, reason: "CREDENTIAL_CHANGED" } as const;
    const sessions = await tx.$queryRaw<Array<{
      id: string; credentialVersion: number; deviceId: string | null; deviceOwnerId: string | null;
      revokedAt: Date | null; isUnexpired: boolean;
    }>>`
      SELECT "id", "credentialVersion", "deviceId", "deviceOwnerId", "revokedAt",
        ("expiresAt" > clock_timestamp()) AS "isUnexpired"
      FROM "AuthSession" WHERE "id" = ${input.sessionId}::uuid AND "userId" = ${input.userId}::uuid FOR UPDATE
    `;
    const session = sessions[0];
    if (!session || session.revokedAt || !session.isUnexpired || session.credentialVersion !== currentVersion) return { ok: false, reason: "SESSION_UNAVAILABLE" } as const;
    if (session.deviceId !== null || session.deviceOwnerId !== null) return { ok: false, reason: "SESSION_ALREADY_BOUND" } as const;
    const pending = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "DeviceEnrollmentChallenge" WHERE "sessionId" = ${input.sessionId}::uuid AND "status" = 'PENDING' ORDER BY "id" FOR UPDATE
    `;
    if (pending.length) await tx.deviceEnrollmentChallenge.updateMany({
      where: { id: { in: pending.map((row) => row.id) }, status: "PENDING" }, data: { status: "REVOKED" },
    });
    const clock = await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS "now"`;
    const now = clock[0]?.now;
    if (!now) throw new Error("DEVICE_ENROLLMENT_CLOCK_UNAVAILABLE");
    const challenge = await tx.deviceEnrollmentChallenge.create({
      data: { userId: input.userId, sessionId: input.sessionId, credentialVersion: currentVersion,
        nonceHash, origin: input.origin, expiresAt: new Date(now.getTime() + CHALLENGE_TTL_MS) },
      select: { id: true, expiresAt: true },
    });
    return { ok: true, challengeId: challenge.id, nonce, expiresAt: challenge.expiresAt,
      proofMessage: createDeviceEnrollmentProofMessage({ challengeId: challenge.id, nonce,
        userId: input.userId, sessionId: input.sessionId, credentialVersion: currentVersion, origin: input.origin }) } as const;
  }, { isolationLevel: "ReadCommitted" });
}

export type CompleteDeviceEnrollmentInput = {
  userId: string; sessionId: string; expectedCredentialVersion: number;
  challengeId: string; nonce: string; origin: string;
  publicKeySpki: Uint8Array; signature: Uint8Array; label?: string;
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
    const message = createDeviceEnrollmentProofMessage({ challengeId: input.challengeId, nonce: input.nonce,
      userId: challenge.userId, sessionId: challenge.sessionId, credentialVersion: challenge.credentialVersion, origin: challenge.origin });
    return verifySignature("sha256", Buffer.from(message, "utf8"), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(input.signature));
  } catch { return false; }
}

/** Atomically consumes a proved challenge, creates the device, binds the Session and writes audit. */
export async function completeDeviceEnrollment(
  db: PrismaClient, input: CompleteDeviceEnrollmentInput,
): Promise<CompleteDeviceEnrollmentResult> {
  if (!UUID.test(input.userId) || !UUID.test(input.sessionId) || !UUID.test(input.challengeId) ||
      !Number.isSafeInteger(input.expectedCredentialVersion) || input.expectedCredentialVersion < 0 ||
      !isAllowedDeviceEnrollmentOrigin(input.origin) || !/^[A-Za-z0-9_-]{43}$/.test(input.nonce) ||
      input.publicKeySpki.byteLength < 80 || input.publicKeySpki.byteLength > 128 || input.signature.byteLength !== 64 ||
      (input.label !== undefined && (input.label.length < 1 || input.label.length > 100))) return { ok: false };
  const nonceHash = createHash("sha256").update(input.nonce).digest("hex");
  const candidates = await db.$queryRaw<Array<{
    userId: string; sessionId: string; credentialVersion: number; nonceHash: string; origin: string;
    isPending: boolean; isUnexpired: boolean;
  }>>`
    SELECT "userId", "sessionId", "credentialVersion", "nonceHash", "origin",
      ("status" = 'PENDING') AS "isPending", ("expiresAt" > clock_timestamp()) AS "isUnexpired"
    FROM "DeviceEnrollmentChallenge" WHERE "id" = ${input.challengeId}::uuid
  `;
  const candidate = candidates[0];
  if (!candidate || candidate.userId !== input.userId || candidate.sessionId !== input.sessionId ||
      candidate.credentialVersion !== input.expectedCredentialVersion || candidate.nonceHash !== nonceHash ||
      candidate.origin !== input.origin || !candidate.isPending || !candidate.isUnexpired || !verifyProof(input, candidate)) return { ok: false };

  return db.$transaction(async (tx) => {
    // Same User -> UserCredential -> Session -> EnrollmentChallenge order as issuance/revocation.
    const users = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE`;
    if (users.length !== 1) return { ok: false } as const;
    const credentials = await tx.$queryRaw<Array<{ credentialVersion: number }>>`SELECT "credentialVersion" FROM "UserCredential" WHERE "userId" = ${input.userId}::uuid FOR UPDATE`;
    const currentVersion = credentials[0]?.credentialVersion ?? 0;
    if (currentVersion !== input.expectedCredentialVersion) return { ok: false } as const;
    const sessions = await tx.$queryRaw<Array<{
      id: string; credentialVersion: number; deviceId: string | null; deviceOwnerId: string | null;
      revokedAt: Date | null; isUnexpired: boolean;
    }>>`
      SELECT "id", "credentialVersion", "deviceId", "deviceOwnerId", "revokedAt",
        ("expiresAt" > clock_timestamp()) AS "isUnexpired"
      FROM "AuthSession" WHERE "id" = ${input.sessionId}::uuid AND "userId" = ${input.userId}::uuid FOR UPDATE
    `;
    const session = sessions[0];
    if (!session || session.revokedAt || !session.isUnexpired || session.credentialVersion !== currentVersion ||
        session.deviceId !== null || session.deviceOwnerId !== null) return { ok: false } as const;
    const challenges = await tx.$queryRaw<Array<{
      status: string; credentialVersion: number; nonceHash: string; origin: string; isUnexpired: boolean;
    }>>`
      SELECT "status", "credentialVersion", "nonceHash", "origin", ("expiresAt" > clock_timestamp()) AS "isUnexpired"
      FROM "DeviceEnrollmentChallenge" WHERE "id" = ${input.challengeId}::uuid
        AND "userId" = ${input.userId}::uuid AND "sessionId" = ${input.sessionId}::uuid FOR UPDATE
    `;
    const challenge = challenges[0];
    if (!challenge || challenge.status !== "PENDING" || !challenge.isUnexpired || challenge.credentialVersion !== currentVersion ||
        challenge.nonceHash !== nonceHash || challenge.origin !== input.origin) return { ok: false } as const;
    const clock = await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS "now"`;
    const now = clock[0]?.now;
    if (!now) throw new Error("DEVICE_ENROLLMENT_CLOCK_UNAVAILABLE");
    const consumed = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE "DeviceEnrollmentChallenge" SET "status" = 'CONSUMED', "consumedAt" = ${now}
      WHERE "id" = ${input.challengeId}::uuid AND "status" = 'PENDING'
        AND "nonceHash" = ${nonceHash} AND "origin" = ${input.origin} AND "expiresAt" > ${now}
      RETURNING "id"
    `;
    if (consumed.length !== 1) return { ok: false } as const;
    const device = await tx.authDevice.create({
      data: { userId: input.userId, publicKeySpki: Buffer.from(input.publicKeySpki), algorithm: ALGORITHM,
        status: "ACTIVE", credentialVersion: currentVersion,
        ...(input.label !== undefined ? { label: input.label } : {}) },
      select: { id: true },
    });
    const bound = await tx.authSession.updateMany({
      where: { id: input.sessionId, userId: input.userId, credentialVersion: currentVersion,
        deviceId: null, deviceOwnerId: null, revokedAt: null, expiresAt: { gt: now } },
      data: { deviceId: device.id, deviceOwnerId: input.userId },
    });
    if (bound.count !== 1) throw new Error("DEVICE_ENROLLMENT_SESSION_BIND_RACE");
    await tx.authAuditEvent.create({ data: {
      userId: input.userId, sessionId: input.sessionId, deviceId: device.id,
      eventType: "DEVICE_ENROLLED", result: "SUCCESS",
      metadata: { algorithm: ALGORITHM, credentialVersion: currentVersion },
    } });
    return { ok: true, deviceId: device.id } as const;
  }, { isolationLevel: "ReadCommitted" });
}
