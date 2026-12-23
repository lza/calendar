import type { PrismaClient } from "@/app/generated/prisma/client";

const ACTIVE_ROTATION_STATUSES = [
  "PREPARING",
  "READY_TO_SWITCH",
  "SWITCHING",
  "RECONCILING",
  "ACTIVE",
  "REWRAPPING",
  "READY_TO_RETIRE",
] as const;

export type StartAuthKeyRotationInput = {
  oldKekId: string;
  newKekId: string;
};

/**
 * Creates a KEK rotation only after the application layer has verified both
 * key-version references and their purposes/states under row locks.
 *
 * The partial unique index remains the final concurrent-writer guard for one
 * in-flight rotation. No physical foreign key is required for this workflow.
 */
export async function startAuthKeyRotation(
  db: PrismaClient,
  input: StartAuthKeyRotationInput,
): Promise<{ id: string } | null> {
  if (
    typeof input.oldKekId !== "string" ||
    typeof input.newKekId !== "string" ||
    input.oldKekId.length < 1 ||
    input.oldKekId.length > 80 ||
    input.newKekId.length < 1 ||
    input.newKekId.length > 80 ||
    input.oldKekId === input.newKekId
  ) return null;

  try {
    return await db.$transaction(async (tx) => {
      const keys = await tx.$queryRaw<Array<{
        id: string;
        purpose: string;
        status: string;
      }>>`
        SELECT "id", "purpose", "status"
        FROM "OpaqueServerKeyVersion"
        WHERE "id" IN (${input.oldKekId}, ${input.newKekId})
        ORDER BY "id"
        FOR UPDATE
      `;
      if (keys.length !== 2) return null;

      const oldKey = keys.find((key) => key.id === input.oldKekId);
      const newKey = keys.find((key) => key.id === input.newKekId);
      if (
        !oldKey ||
        !newKey ||
        oldKey.purpose !== "KEK" ||
        newKey.purpose !== "KEK" ||
        !["ACTIVE", "RETIRING"].includes(oldKey.status) ||
        newKey.status !== "PREPARED"
      ) return null;

      const existing = await tx.authKeyRotation.findFirst({
        where: { status: { in: [...ACTIVE_ROTATION_STATUSES] } },
        select: { id: true },
      });
      if (existing) return null;

      return tx.authKeyRotation.create({
        data: {
          oldKekId: input.oldKekId,
          oldKekPurpose: "KEK",
          newKekId: input.newKekId,
          newKekPurpose: "KEK",
        },
        select: { id: true },
      });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error.code === "P2002" || error.code === "P2034")
    ) return null;
    throw error;
  }
}
