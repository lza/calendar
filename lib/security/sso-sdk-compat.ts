/**
 * Transitional SSO-owned adapter for the pre-monorepo root implementation.
 * Only Subject identity crosses the shared boundary. AuthSession ID, Cookie,
 * device ID, credential version and Calendar USER/ADMIN remain private.
 */
import { createSsoIdentityResolver } from "@carve-time/sso-sdk/server";
import { ssoAccountViewSchema, type SsoAccountView } from "@carve-time/sso-contracts";
import { getCurrentAuthSessionContext } from "@/lib/session";
import type { AuthUser } from "@/lib/schemas/auth";

export const resolveCurrentSsoIdentity = createSsoIdentityResolver({
  async resolveIdentity() {
    const context = await getCurrentAuthSessionContext();
    if (!context) return null;
    return { subjectId: context.user.id };
  },
});

export function toSsoAccountView(user: Pick<AuthUser, "email" | "nickname" | "hasAvatar">): SsoAccountView {
  return ssoAccountViewSchema.parse({ email: user.email, nickname: user.nickname, hasAvatar: user.hasAvatar });
}
