"use client";

/** Explicit browser-safe contracts; do not re-export server identity internals here. */
export {
  ssoAccountViewSchema,
  ssoLogoutResponseSchema,
} from "./identity.js";
export type {
  SsoAccountView,
  SsoLogoutResponse,
} from "./identity.js";
