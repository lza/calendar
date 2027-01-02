import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { randomUUID } from "node:crypto";
import type { Database, DatabaseTransaction } from "@/lib/db/client";

import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

export type LoginFailureMethod = "LEGACY_SCRYPT" | "OPAQUE";
export type LoginFailureReason =
  | "ACCOUNT_NOT_FOUND"
  | "INVALID_CREDENTIALS"
  | "CREDENTIAL_VERSION_CHANGED"
  | "OPAQUE_CREDENTIAL_UNAVAILABLE"
  | "OPAQUE_FINISH_REJECTED";

export async function recordLoginFailure(
  db: Database | DatabaseTransaction,
  input: {
    userId: string | null;
    method: LoginFailureMethod;
    reasonCode: LoginFailureReason;
    operationKey?: string;
  },
): Promise<string | null> {
  try {
    return await db.transaction(async (tx) => {
      const [event] = await tx
        .insert(authAuditEvent)
        .values({
          id: randomUUID(),
          userId: input.userId,
          eventType: "LOGIN_FAILURE",
          result: "FAILURE",
          metadata: buildAuthAuditMetadata("LOGIN_FAILURE", {
            method: input.method,
            reasonCode: input.reasonCode,
            ...(input.operationKey ? { operationKey: input.operationKey } : {}),
          }),
        })
        .returning({ id: authAuditEvent.id });
      return event?.id ?? null;
    });
  } catch (error) {
    // Failed-login telemetry must not change the generic authentication
    // response or reveal account existence. Never log identifiers or input.
    console.error("Login failure audit persistence failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return null;
  }
}
