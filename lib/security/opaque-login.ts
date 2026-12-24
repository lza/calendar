import { z } from "zod";

const stateSchema = z.object({
  version: z.literal(1),
  credentialVersion: z.number().int().nonnegative(),
  serverLoginState: z.string().min(1).max(16 * 1024),
}).strict();

export type CompleteOpaqueLoginInput = {
  userId: string;
  challengeId: string;
  credentialVersion: number;
  finishLoginRequest: string;
};

export type CompleteOpaqueLoginDependencies = {
  consumeState(input: { id: string; userId: string }): Promise<string | null>;
  finishLogin(input: { finishLoginRequest: string; serverLoginState: string }): Promise<{ sessionKey: string }>;
  createSession(): Promise<void>;
};

/**
 * Completes the server-side OPAQUE login sequence.
 *
 * The challenge is consumed before protocol verification and is never reusable
 * after any failure. The credential version is checked against the snapshot
 * read by the route, then checked again atomically by createSession before a
 * cookie can be issued. The OPAQUE session key is only a protocol confirmation
 * value; it is never used as the application session token.
 */
export async function completeOpaqueLogin(
  input: CompleteOpaqueLoginInput,
  dependencies: CompleteOpaqueLoginDependencies,
): Promise<void> {
  const encryptedState = await dependencies.consumeState({
    id: input.challengeId,
    userId: input.userId,
  });
  if (!encryptedState) throw new Error("OPAQUE_LOGIN_STATE_UNAVAILABLE");

  let decoded: unknown;
  try {
    decoded = JSON.parse(encryptedState);
  } catch {
    throw new Error("OPAQUE_LOGIN_STATE_INVALID");
  }
  const parsed = stateSchema.safeParse(decoded);
  if (!parsed.success || parsed.data.credentialVersion !== input.credentialVersion) {
    throw new Error("OPAQUE_CREDENTIAL_CHANGED");
  }

  const result = await dependencies.finishLogin({
    finishLoginRequest: input.finishLoginRequest,
    serverLoginState: parsed.data.serverLoginState,
  });
  if (
    !result ||
    typeof result.sessionKey !== "string" ||
    result.sessionKey.length < 1 ||
    result.sessionKey.length > 512
  ) {
    throw new Error("OPAQUE_SESSION_KEY_INVALID");
  }

  await dependencies.createSession();
}
