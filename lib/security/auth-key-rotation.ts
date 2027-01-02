import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { authKeyRotation, opaqueServerKeyVersion } from "@/lib/db/schema";

const ACTIVE_ROTATION_STATUSES = [
  "PREPARING", "READY_TO_SWITCH", "SWITCHING", "RECONCILING",
  "ACTIVE", "REWRAPPING", "READY_TO_RETIRE",
] as const;

export type StartAuthKeyRotationInput = { oldKekId: string; newKekId: string };

function postgresErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === "object" && current !== null; depth += 1) {
    if ("code" in current && typeof current.code === "string") return current.code;
    current = "cause" in current ? current.cause : undefined;
  }
  return undefined;
}

/**
 * Creates a KEK rotation only after both key versions have been verified
 * under row locks. The partial unique index remains the concurrent-writer guard.
 */
export async function startAuthKeyRotation(
  db: Database,
  input: StartAuthKeyRotationInput,
): Promise<{ id: string } | null> {
  if (
    typeof input.oldKekId !== "string" || typeof input.newKekId !== "string" ||
    input.oldKekId.length < 1 || input.oldKekId.length > 80 ||
    input.newKekId.length < 1 || input.newKekId.length > 80 ||
    input.oldKekId === input.newKekId
  ) return null;

  try {
    return await db.transaction(async (tx) => {
      const keys = await tx.select({
        id: opaqueServerKeyVersion.id,
        purpose: opaqueServerKeyVersion.purpose,
        status: opaqueServerKeyVersion.status,
      }).from(opaqueServerKeyVersion)
        .where(inArray(opaqueServerKeyVersion.id, [input.oldKekId, input.newKekId]))
        .orderBy(opaqueServerKeyVersion.id)
        .for("update");
      if (keys.length !== 2) return null;

      const oldKey = keys.find((key) => key.id === input.oldKekId);
      const newKey = keys.find((key) => key.id === input.newKekId);
      if (
        !oldKey || !newKey || oldKey.purpose !== "KEK" || newKey.purpose !== "KEK" ||
        !["ACTIVE", "RETIRING"].includes(oldKey.status) || newKey.status !== "PREPARED"
      ) return null;

      const existing = await tx.select({ id: authKeyRotation.id })
        .from(authKeyRotation)
        .where(inArray(authKeyRotation.status, [...ACTIVE_ROTATION_STATUSES]))
        .limit(1);
      if (existing.length) return null;

      const inserted = await tx.insert(authKeyRotation).values({
        id: randomUUID(),
        oldKekId: input.oldKekId,
        oldKekPurpose: "KEK",
        newKekId: input.newKekId,
        newKekPurpose: "KEK",
        updatedAt: new Date(),
      }).returning({ id: authKeyRotation.id });
      return inserted[0] ?? null;
    }, { isolationLevel: "serializable" });
  } catch (error) {
    const code = postgresErrorCode(error);
    if (code === "23505" || code === "40001") return null;
    throw error;
  }
}
