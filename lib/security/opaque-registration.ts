import type { PrismaClient } from "@/app/generated/prisma/client";

const OPAQUE_KEY_ID = "opaque-ristretto255-v1";
const MAX_REGISTRATION_RECORD_BYTES = 16 * 1024;

export type StartOpaqueRegistrationChallengeResult = {
  accountId: string;
  challengeId: string;
};

/**
 * Starts a legacy-account OPAQUE enrollment challenge.
 *
 * The password hash is a snapshot from the pre-transaction password check.
 * User is locked and the snapshot is revalidated before credential/challenge
 * writes, so a concurrent password change or credential transition wins.
 */
export async function startOpaqueRegistrationChallenge(
  db: PrismaClient,
  input: { userId: string; expectedPasswordHash: string },
): Promise<StartOpaqueRegistrationChallengeResult> {
  return db.$transaction(async (tx) => {
    const lockedUsers = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `;
    if (lockedUsers.length !== 1) throw new Error("OPAQUE_ACCOUNT_UNAVAILABLE");

    const account = await tx.user.findUnique({
      where: { id: input.userId },
      select: { id: true, email: true, passwordHash: true },
    });
    if (
      !account?.email ||
      !account.passwordHash ||
      account.passwordHash !== input.expectedPasswordHash
    ) throw new Error("OPAQUE_ACCOUNT_UNAVAILABLE");

    const credential = await tx.userCredential.upsert({
      where: { userId: account.id },
      update: {},
      create: { userId: account.id, authScheme: "LEGACY_SCRYPT" },
      select: { authScheme: true, credentialVersion: true, opaqueRecord: true, opaqueKeyId: true },
    });
    if (credential.authScheme !== "LEGACY_SCRYPT") throw new Error("OPAQUE_SCHEME_UNAVAILABLE");
    if (credential.opaqueRecord !== null || credential.opaqueKeyId !== null) {
      throw new Error("OPAQUE_ALREADY_REGISTERED");
    }

    await tx.$executeRaw`
      DELETE FROM "OpaqueRegistrationChallenge"
      WHERE "userId" = ${account.id}::uuid AND "consumedAt" IS NULL
    `;
    const rows = await tx.$queryRaw<Array<{ expiresAt: Date }>>`
      SELECT clock_timestamp() + interval '5 minutes' AS "expiresAt"
    `;
    const expiresAt = rows[0]?.expiresAt;
    if (!expiresAt) throw new Error("Unable to read PostgreSQL clock");

    const challenge = await tx.opaqueRegistrationChallenge.create({
      data: {
        userId: account.id,
        credentialVersion: credential.credentialVersion,
        expiresAt,
      },
      select: { id: true },
    });
    return { accountId: account.id, challengeId: challenge.id };
  }, { isolationLevel: "ReadCommitted" });
}

/**
 * Consumes one owner-bound registration challenge and stores the prototype
 * record in the same transaction. A failed credential check rolls back the
 * challenge claim, and a concurrent/replayed finish cannot win twice.
 */
export async function finishOpaqueRegistrationChallenge(
  db: PrismaClient,
  input: { userId: string; challengeId: string; registrationRecord: Buffer },
): Promise<void> {
  if (
    !Buffer.isBuffer(input.registrationRecord) ||
    input.registrationRecord.length < 1 ||
    input.registrationRecord.length > MAX_REGISTRATION_RECORD_BYTES
  ) throw new Error("OPAQUE_REGISTRATION_RECORD_INVALID");

  await db.$transaction(async (tx) => {
    const lockedUsers = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User" WHERE "id" = ${input.userId}::uuid FOR UPDATE
    `;
    if (lockedUsers.length !== 1) throw new Error("OPAQUE_CHALLENGE_INVALID");

    const challenges = await tx.$queryRaw<Array<{ credentialVersion: number }>>`
      UPDATE "OpaqueRegistrationChallenge"
      SET "consumedAt" = clock_timestamp()
      WHERE "id" = ${input.challengeId}::uuid
        AND "userId" = ${input.userId}::uuid
        AND "consumedAt" IS NULL
        AND "expiresAt" > clock_timestamp()
      RETURNING "credentialVersion"
    `;
    const challenge = challenges[0];
    if (!challenge) throw new Error("OPAQUE_CHALLENGE_INVALID");

    let credential = await tx.userCredential.findUnique({
      where: { userId: input.userId },
      select: { authScheme: true, credentialVersion: true, opaqueRecord: true, opaqueKeyId: true },
    });
    if (!credential) {
      credential = await tx.userCredential.create({
        data: { userId: input.userId, authScheme: "LEGACY_SCRYPT" },
        select: { authScheme: true, credentialVersion: true, opaqueRecord: true, opaqueKeyId: true },
      });
    }
    if (
      credential.authScheme !== "LEGACY_SCRYPT" ||
      credential.credentialVersion !== challenge.credentialVersion
    ) throw new Error("OPAQUE_CREDENTIAL_CHANGED");
    if (credential.opaqueRecord !== null || credential.opaqueKeyId !== null) {
      throw new Error("OPAQUE_ALREADY_REGISTERED");
    }

    const updated = await tx.userCredential.updateMany({
      where: {
        userId: input.userId,
        authScheme: "LEGACY_SCRYPT",
        credentialVersion: challenge.credentialVersion,
        opaqueRecord: null,
        opaqueKeyId: null,
      },
      data: {
        opaqueRecord: new Uint8Array(input.registrationRecord),
        opaqueKeyId: OPAQUE_KEY_ID,
      },
    });
    if (updated.count !== 1) throw new Error("OPAQUE_CREDENTIAL_CHANGED");
  }, { isolationLevel: "ReadCommitted" });
}
