import type { PrismaClient } from "@/app/generated/prisma/client";

export type LoginFailureMethod = "LEGACY_SCRYPT" | "OPAQUE";
export type LoginFailureReason =
  | "ACCOUNT_NOT_FOUND"
  | "INVALID_CREDENTIALS"
  | "CREDENTIAL_VERSION_CHANGED"
  | "OPAQUE_CREDENTIAL_UNAVAILABLE"
  | "OPAQUE_FINISH_REJECTED";

export async function recordLoginFailure(
  db: PrismaClient,
  input: {
    userId: string | null;
    method: LoginFailureMethod;
    reasonCode: LoginFailureReason;
  },
): Promise<string | null> {
  try {
    const event = await db.authAuditEvent.create({
      data: {
        userId: input.userId,
        eventType: "LOGIN_FAILURE",
        result: "FAILURE",
        metadata: {
          method: input.method,
          reasonCode: input.reasonCode,
        },
      },
      select: { id: true },
    });
    return event.id;
  } catch (error) {
    // Failed-login telemetry must not change the generic authentication
    // response or reveal account existence. Never log identifiers or input.
    console.error("Login failure audit persistence failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return null;
  }
}
