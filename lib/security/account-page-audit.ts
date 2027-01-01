import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { randomUUID } from "node:crypto";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { eq } from "drizzle-orm";
import { user } from "@/lib/db/schema";
import type { CurrentAuthSessionContext } from "@/lib/session";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

export type AccountPageDeviceStatus = "UNBOUND" | "BOUND" | "INCONSISTENT";

export async function recordAccountPageAccess(
  database: Database | DatabaseTransaction,
  context: CurrentAuthSessionContext,
  currentSessionDeviceStatus: AccountPageDeviceStatus,
): Promise<void> {
  await database.transaction(async (tx) => {
    const [current] = await tx.select({ id: user.id }).from(user)
      .where(eq(user.id, context.user.id)).for("update");
    if (!current) throw new Error("ACCOUNT_PAGE_USER_UNAVAILABLE");
    await tx.insert(authAuditEvent).values({
      id: randomUUID(),
      userId: context.user.id,
      sessionId: context.sessionId,
      deviceId: context.deviceId,
      eventType: "ACCOUNT_PAGE_ACCESSED",
      result: "SUCCESS",
      metadata: buildAuthAuditMetadata("ACCOUNT_PAGE_ACCESSED", {
        currentSessionDeviceStatus,
        operationKey: "calendar.account.page.read",
      }),
    });
  });
}
