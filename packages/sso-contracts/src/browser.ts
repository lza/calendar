"use client";

/** Explicit browser-safe contracts; do not re-export server identity internals here. */
export {
  ssoAccountViewSchema,
  ssoLogoutResponseSchema,
} from "./identity";
export type {
  SsoAccountView,
  SsoLogoutResponse,
} from "./identity";
