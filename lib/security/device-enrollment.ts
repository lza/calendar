import { createHash, randomBytes } from "node:crypto";
import type { PrismaClient } from "@/app/generated/prisma/client";

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
export type IssueDeviceEnrollmentChallengeResult =
  | { ok: true; challengeId: string; nonce: string; expiresAt: Date }
  | { ok: false; reason: "SESSION_UNAVAILABLE" | "SESSION_ALREADY_BOUND" | "CREDENTIAL_CHANGED" };

export async function issueDeviceEnrollmentChallenge(
  db: PrismaClient,
  input: { userId: string; sessionId: string; expectedCredentialVersion: number },
): Promise<IssueDeviceEnrollmentChallengeResult> {
  if (!Number.isSafeInteger(input.expectedCredentialVersion) || input.expectedCredentialVersion < 0) {
    throw new Error("DEVICE_ENROLLMENT_INPUT_INVALID");
  }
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
      FROM "AuthSession"
      WHERE "id" = ${input.sessionId}::uuid AND "userId" = ${input.userId}::uuid
      FOR UPDATE
    `;
    const session = sessions[0];
    if (!session || session.revokedAt || !session.isUnexpired || session.credentialVersion !== currentVersion) {
      return { ok: false, reason: "SESSION_UNAVAILABLE" } as const;
    }
    if (session.deviceId !== null || session.deviceOwnerId !== null) return { ok: false, reason: "SESSION_ALREADY_BOUND" } as const;

    const pending = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "DeviceEnrollmentChallenge"
      WHERE "sessionId" = ${input.sessionId}::uuid AND "status" = 'PENDING'
      ORDER BY "id" FOR UPDATE
    `;
    if (pending.length) {
      await tx.deviceEnrollmentChallenge.updateMany({
        where: { id: { in: pending.map((row) => row.id) }, status: "PENDING" },
        data: { status: "REVOKED" },
      });
    }
    const clock = await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS "now"`;
    const now = clock[0]?.now;
    if (!now) throw new Error("DEVICE_ENROLLMENT_CLOCK_UNAVAILABLE");
    const challenge = await tx.deviceEnrollmentChallenge.create({
      data: {
        userId: input.userId, sessionId: input.sessionId, credentialVersion: currentVersion,
        nonceHash, expiresAt: new Date(now.getTime() + CHALLENGE_TTL_MS),
      },
      select: { id: true, expiresAt: true },
    });
    return { ok: true, challengeId: challenge.id, nonce, expiresAt: challenge.expiresAt } as const;
  }, { isolationLevel: "ReadCommitted" });
}
