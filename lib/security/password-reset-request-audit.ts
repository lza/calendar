import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { randomUUID } from "node:crypto";
import type { Database, DatabaseTransaction } from "@/lib/db/client";

import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

export async function recordPasswordResetRequestAudit(
  database: Database | DatabaseTransaction,
  userId: string | null,
  result: "SUCCESS" | "FAILURE",
): Promise<void> {
  await database.insert(authAuditEvent).values({
    id: randomUUID(),
    userId,
    eventType: "PASSWORD_RESET_REQUESTED",
    result,
    metadata: buildAuthAuditMetadata("PASSWORD_RESET_REQUESTED", {
      operationKey: "calendar.auth.forgotpassword.post",
    }),
  });
}
