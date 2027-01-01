import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { randomUUID } from "node:crypto";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { calendarSettings, user } from "@/lib/db/schema";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

export async function createRegisteredAccountWithAudit(
  database: Database | DatabaseTransaction,
  input: { id: string; email: string; passwordHash: string; nickname: string },
): Promise<void> {
  await database.transaction(async (tx) => {
    const now = new Date();
    await tx.insert(user).values({
      id: input.id,
      email: input.email,
      passwordHash: input.passwordHash,
      nickname: input.nickname,
      role: "USER",
      updatedAt: now,
    });
    await tx.insert(calendarSettings).values({
      id: randomUUID(),
      userId: input.id,
      updatedAt: now,
    });
    await tx.insert(authAuditEvent).values({
      id: randomUUID(),
      userId: input.id,
      eventType: "USER_REGISTERED",
      result: "SUCCESS",
      metadata: buildAuthAuditMetadata("USER_REGISTERED", { operationKey: "calendar.auth.register.post" }),
    });
  });
}
