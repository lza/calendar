/**
 * These identifiers are cryptographically bound into every prototype
 * registration record and must remain identical during login.
 *
 * A stable client identifier (rather than a per-account value) is required
 * so the fixed dummy record can exercise the same OPAQUE identifier path for
 * unknown accounts without revealing whether a credential exists.
 */
export const OPAQUE_IDENTIFIERS = {
  client: "calendar.carve-time-client-v1",
  server: "calendar.carve-time",
} as const;
export const OPAQUE_DUMMY_USER_IDENTIFIER = "carve-time:opaque-dummy-user:v1";

/** Fixed Argon2id profile for every Ristretto255 prototype credential. */
export const OPAQUE_KEY_STRETCHING = "memory-constrained" as const;
