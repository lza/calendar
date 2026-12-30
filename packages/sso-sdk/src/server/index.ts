/**
 * Server-only SSO SDK entry. No provider is created implicitly; provider
 * failures and malformed identity must never become authenticated identity.
 */
import { ssoIdentityContextSchema, type SsoIdentityContext } from "@carve-time/sso-contracts";

export interface SsoIdentityProvider {
  resolveIdentity(): Promise<unknown>;
}

export function createSsoIdentityResolver(provider: SsoIdentityProvider): () => Promise<SsoIdentityContext | null> {
  if (typeof provider !== "object" || provider === null || typeof provider.resolveIdentity !== "function") {
    throw new Error("SSO_IDENTITY_PROVIDER_REQUIRED");
  }
  return async () => {
    const candidate = await provider.resolveIdentity();
    if (candidate === null) return null;
    const parsed = ssoIdentityContextSchema.safeParse(candidate);
    if (!parsed.success) throw new Error("SSO_IDENTITY_CONTEXT_INVALID");
    return parsed.data;
  };
}

/** Generic injection seam; protocol request/decision shapes remain separately governed. */
export interface SsoAuthorizationProvider<Request, Decision> {
  authorize(request: Request): Promise<Decision>;
}

/** A missing authorization provider is a configuration failure, never an implicit ALLOW. */
export function requireSsoAuthorizationProvider<Request, Decision>(
  provider: SsoAuthorizationProvider<Request, Decision> | null | undefined,
): SsoAuthorizationProvider<Request, Decision> {
  if (typeof provider !== "object" || provider === null || typeof provider.authorize !== "function") {
    throw new Error("SSO_AUTHORIZATION_PROVIDER_UNAVAILABLE");
  }
  return provider;
}
