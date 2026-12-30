"use client";

/** Browser-only, presentation-safe SSO SDK entry. */
import { ssoAccountViewSchema, ssoLogoutResponseSchema, type SsoAccountView } from "@carve-time/sso-contracts/browser";

export function parseSsoAccountView(value: unknown): SsoAccountView {
  return ssoAccountViewSchema.parse(value);
}

/** Only the exact success response accepted by the existing logout route is success. */
export function isSsoLogoutSuccessful(value: unknown): boolean {
  const parsed = ssoLogoutResponseSchema.safeParse(value);
  return parsed.success && parsed.data.success;
}
