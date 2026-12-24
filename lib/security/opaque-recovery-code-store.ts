import type { Prisma, PrismaClient } from "@/app/generated/prisma/client";
import {
  generateOpaqueRecoveryCodeSet,
  hashOpaqueRecoveryCode,
} from "./opaque-recovery-code";

export type OpaqueRecoveryCodeAuthorization = {
  userId: string;
  credentialVersion: number;
};

/**
 * The caller must verify and consume a fresh, single-use OPAQUE proof using
 * this transaction. A long-lived application Session is not sufficient.
 */
export type ConsumeFreshOpaqueRecoveryAuthorization = (
  tx: Prisma.TransactionClient,
  authorization: OpaqueRecoveryCodeAuthorization,
) => Promise<boolean>;

export type ReplaceOpaqueRecoveryCodeSetInput = {
  userId: string;
  credentialVersion: number;
  mode: "INITIAL" | "ROTATE";
};

export type ReplaceOpaqueRecoveryCodeSetResult = {
  codes: string[];
  credentialVersion: number;
};

/**
 * Creates or rotates the ten one-time account recovery codes.
 *
 * User -> UserCredential is the required lock order. Authorization is consumed
 * inside the same transaction as code revocation/insertion, so a failed write
 * rolls the authorization consumption back as well.
 *
 * Plaintext codes are returned only after commit. Only SHA-256 digests are
 * persisted. The INITIAL mode is permanently one-shot for a credentialVersion:
 * it cannot silently recreate a set after every code has been consumed.
 */
export async function replaceOpaqueRecoveryCodeSet(
  db: PrismaClient,
  input: ReplaceOpaqueRecoveryCodeSetInput,
  consumeFreshAuthorization: ConsumeFreshOpaqueRecoveryAuthorization,
): Promise<ReplaceOpaqueRecoveryCodeSetResult | null> {
  if (!Number.isSafeInteger(input.credentialVersion) || input.credentialVersion < 0) {
    throw new Error("OPAQUE credential version is invalid");
  }

  const generatedCodes = { value: null as string[] | null };
  try {
    const result = await db.$transaction(async (tx) => {
      const users = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "User"
        WHERE "id" = ${input.userId}::uuid
        FOR UPDATE
      `;
      if (users.length !== 1) return null;

      const credentials = await tx.$queryRaw<Array<{
        id: string;
        authScheme: string;
        credentialVersion: number;
        hasOpaqueRecord: boolean;
        hasOpaqueKeyId: boolean;
      }>>`
        SELECT
          "id",
          "authScheme",
          "credentialVersion",
          ("opaqueRecord" IS NOT NULL) AS "hasOpaqueRecord",
          ("opaqueKeyId" IS NOT NULL) AS "hasOpaqueKeyId"
        FROM "UserCredential"
        WHERE "userId" = ${input.userId}::uuid
        FOR UPDATE
      `;
      const credential = credentials[0];
      if (!credential ||
        credentials.length !== 1 ||
        credential.authScheme !== "OPAQUE" ||
        credential.credentialVersion !== input.credentialVersion ||
        !credential.hasOpaqueRecord ||
        !credential.hasOpaqueKeyId
      ) {
        return null;
      }

      const existingCount = await tx.opaqueRecoveryCode.count({
        where: {
          userId: input.userId,
          credentialVersion: input.credentialVersion,
        },
      });
      if (input.mode === "INITIAL" && existingCount !== 0) return null;
      if (input.mode === "ROTATE" && existingCount === 0) return null;

      const authorized = await consumeFreshAuthorization(tx, {
        userId: input.userId,
        credentialVersion: input.credentialVersion,
      });
      if (!authorized) return null;

      // Do not generate display-once plaintext codes until all ownership,
      // credential-version, mode, and fresh-proof checks have succeeded.
      const codes = generateOpaqueRecoveryCodeSet();
      generatedCodes.value = codes;
      const codeHashes = codes.map(hashOpaqueRecoveryCode);

      const clockRows = await tx.$queryRaw<Array<{ now: Date }>>`
        SELECT clock_timestamp() AS "now"
      `;
      const now = clockRows[0]?.now;
      if (!now) throw new Error("Unable to read PostgreSQL clock");

      if (input.mode === "ROTATE") {
        await tx.opaqueRecoveryCode.updateMany({
          where: {
            userId: input.userId,
            credentialVersion: input.credentialVersion,
            consumedAt: null,
            revokedAt: null,
          },
          data: { revokedAt: now },
        });
      }

      const inserted = await tx.opaqueRecoveryCode.createMany({
        data: codeHashes.map((codeHash) => ({
          userId: input.userId,
          credentialVersion: input.credentialVersion,
          codeHash,
        })),
      });
      if (inserted.count !== 10) {
        throw new Error("OPAQUE recovery code set was not fully persisted");
      }

      await tx.authAuditEvent.create({
        data: {
          userId: input.userId,
          eventType: input.mode === "INITIAL"
            ? "OPAQUE_RECOVERY_CODES_CREATED"
            : "OPAQUE_RECOVERY_CODES_ROTATED",
          result: "SUCCESS",
          metadata: {
            credentialVersion: input.credentialVersion,
            codeCount: inserted.count,
          } satisfies Prisma.InputJsonObject,
        },
      });

      return {
        codes,
        credentialVersion: input.credentialVersion,
      };
    }, { isolationLevel: "ReadCommitted" });

    if (!result) generatedCodes.value?.fill("");
    return result;
  } catch (error) {
    // Do not retain display-once plaintext if persistence or commit fails.
    generatedCodes.value?.fill("");
    throw error;
  }
}
