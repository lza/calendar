import { authAuditEvent } from "@/lib/db/auth-audit-event";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "@/lib/db/client";
import { user } from "@/lib/db/schema";
import type { CurrentAuthSessionContext } from "@/lib/session";
import { buildAuthAuditMetadata } from "@/lib/security/auth-audit-metadata";

type Executor = Database | DatabaseTransaction;
type AccountAuditContext = Pick<CurrentAuthSessionContext, "sessionId" | "deviceId"> & {
  user: Pick<CurrentAuthSessionContext["user"], "id">;
};

export async function updateUserProfileWithAudit(database: Executor, context: AccountAuditContext, nickname: string) {
  return database.transaction(async (tx) => {
    const [updated] = await tx.update(user).set({ nickname }).where(eq(user.id, context.user.id))
      .returning({ id: user.id, email: user.email, nickname: user.nickname, role: user.role });
    if (!updated) return null;
    await tx.insert(authAuditEvent).values({
      id: randomUUID(), userId: context.user.id, sessionId: context.sessionId, deviceId: context.deviceId,
      eventType: "PROFILE_UPDATED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("PROFILE_UPDATED", { changedFields: ["nickname"], operationKey: "calendar.account.profile.patch" }),
    });
    return updated;
  });
}

export async function readUserAvatarWithAudit(database: Executor, context: AccountAuditContext) {
  return database.transaction(async (tx) => {
    const [avatar] = await tx.select({ avatarData: user.avatarData, avatarMimeType: user.avatarMimeType })
      .from(user).where(eq(user.id, context.user.id)).limit(1);
    const metadata = avatar?.avatarData && avatar.avatarMimeType
      ? { found: true as const, mimeType: avatar.avatarMimeType, byteLength: avatar.avatarData.byteLength, operationKey: "calendar.account.avatar.get" }
      : { found: false as const, operationKey: "calendar.account.avatar.get" };
    await tx.insert(authAuditEvent).values({
      id: randomUUID(), userId: context.user.id, sessionId: context.sessionId, deviceId: context.deviceId,
      eventType: "AVATAR_ACCESSED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("AVATAR_ACCESSED", metadata),
    });
    return avatar;
  });
}

export async function saveUserAvatarWithAudit(database: Executor, context: AccountAuditContext, bytes: Buffer, mimeType: string) {
  return database.transaction(async (tx) => {
    const [updated] = await tx.update(user).set({ avatarData: bytes, avatarMimeType: mimeType, avatarUpdatedAt: new Date() })
      .where(eq(user.id, context.user.id)).returning({ id: user.id });
    if (!updated) return false;
    await tx.insert(authAuditEvent).values({
      id: randomUUID(), userId: context.user.id, sessionId: context.sessionId, deviceId: context.deviceId,
      eventType: "AVATAR_UPLOADED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("AVATAR_UPLOADED", { mimeType, byteLength: bytes.byteLength, operationKey: "calendar.account.avatar.post" }),
    });
    return true;
  });
}

export async function deleteUserAvatarWithAudit(database: Executor, context: AccountAuditContext) {
  return database.transaction(async (tx) => {
    const [updated] = await tx.update(user).set({ avatarData: null, avatarMimeType: null, avatarUpdatedAt: null })
      .where(eq(user.id, context.user.id)).returning({ id: user.id });
    if (!updated) return false;
    await tx.insert(authAuditEvent).values({
      id: randomUUID(), userId: context.user.id, sessionId: context.sessionId, deviceId: context.deviceId,
      eventType: "AVATAR_DELETED", result: "SUCCESS",
      metadata: buildAuthAuditMetadata("AVATAR_DELETED", { operationKey: "calendar.account.avatar.delete" }),
    });
    return true;
  });
}
