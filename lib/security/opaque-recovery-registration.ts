import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import {
  authAuditEvent,
  opaqueAccountRecovery,
  opaqueRecoveryRegistrationChallenge,
  user,
  userCredential,
} from "@/lib/db/schema";

const RECOVERY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type StartOpaqueRecoveryRegistrationResult =
  | { ok: true; userId: string; challengeId: string; credentialVersion: number }
  | { ok: false };

export async function startOpaqueRecoveryRegistration(
  database: Database,
  input: { recoveryId: string },
): Promise<StartOpaqueRecoveryRegistrationResult> {
  if (!RECOVERY_ID_PATTERN.test(input.recoveryId)) return { ok: false };

  // Resolve the owner without a lock, then acquire all locks in the shared
  // User -> UserCredential -> Recovery -> Challenge order and revalidate.
  const candidates = await database
    .select({ userId: opaqueAccountRecovery.userId })
    .from(opaqueAccountRecovery)
    .where(eq(opaqueAccountRecovery.id, input.recoveryId))
    .limit(1);
  const candidate = candidates[0];
  if (!candidate) return { ok: false };
  const userId = candidate.userId;

  return database.transaction(async (tx) => {
    const users = await tx.execute(sql`
      SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE
    `);
    if (users.rows.length !== 1) return { ok: false };

    const credentials = await tx.execute(sql`
      SELECT "authScheme", "credentialVersion",
        ("opaqueRecord" IS NOT NULL) AS "hasOpaqueRecord",
        ("opaqueKeyId" IS NOT NULL) AS "hasOpaqueKeyId"
      FROM "UserCredential" WHERE "userId" = ${userId}::uuid
      FOR UPDATE
    `);
    const credential = credentials.rows[0] as {
      authScheme: string;
      credentialVersion: number;
      hasOpaqueRecord: boolean;
      hasOpaqueKeyId: boolean;
    } | undefined;
    if (credentials.rows.length !== 1 || !credential ||
      credential.authScheme !== "OPAQUE" ||
      !credential.hasOpaqueRecord ||
      !credential.hasOpaqueKeyId
    ) return { ok: false };

    const recoveries = await tx.execute(sql`
      SELECT "id", "status", "credentialVersion",
        ("expiresAt" > clock_timestamp()) AS "isUnexpired"
      FROM "OpaqueAccountRecovery"
      WHERE "id" = ${input.recoveryId}::uuid AND "userId" = ${userId}::uuid
      FOR UPDATE
    `);
    const recovery = recoveries.rows[0] as {
      id: string;
      status: string;
      credentialVersion: number;
      isUnexpired: boolean;
    } | undefined;
    if (recoveries.rows.length !== 1 || !recovery ||
      recovery.status !== "FACTOR_VERIFIED" ||
      recovery.credentialVersion !== credential.credentialVersion ||
      recovery.isUnexpired !== true
    ) return { ok: false };

    await tx.execute(sql`
      SELECT "id" FROM "OpaqueRecoveryRegistrationChallenge"
      WHERE "recoveryId" = ${input.recoveryId}::uuid
        AND "consumedAt" IS NULL
      ORDER BY "id" FOR UPDATE
    `);
    const clockRows = await tx.execute(sql`SELECT clock_timestamp() AS "now"`);
    const now = (clockRows.rows[0] as { now?: Date } | undefined)?.now;
    if (!now) throw new Error("Unable to read PostgreSQL clock");

    await tx.update(opaqueRecoveryRegistrationChallenge)
      .set({ consumedAt: now })
      .where(and(
        eq(opaqueRecoveryRegistrationChallenge.recoveryId, input.recoveryId),
        isNull(opaqueRecoveryRegistrationChallenge.consumedAt),
      ));

    const challengeId = randomUUID();
    const expiresAtRows = await tx.execute(sql`
      SELECT ${now}::timestamptz + INTERVAL '5 minutes' AS "expiresAt"
    `);
    const expiresAt = (expiresAtRows.rows[0] as { expiresAt?: Date } | undefined)?.expiresAt;
    if (!expiresAt) throw new Error("Unable to calculate recovery challenge expiry");

    await tx.insert(opaqueRecoveryRegistrationChallenge).values({
      id: challengeId,
      userId,
      recoveryId: input.recoveryId,
      credentialVersion: credential.credentialVersion,
      expiresAt,
    });

    await tx.insert(authAuditEvent).values({
      id: randomUUID(),
      userId,
      eventType: "OPAQUE_RECOVERY_REGISTRATION_STARTED",
      result: "SUCCESS",
      metadata: {
        recoveryId: input.recoveryId,
        credentialVersion: credential.credentialVersion,
      },
    });

    return {
      ok: true,
      userId,
      challengeId,
      credentialVersion: credential.credentialVersion,
    };
  });
}
