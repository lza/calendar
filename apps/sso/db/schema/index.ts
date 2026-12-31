/**
 * SSO-owned Drizzle schema projection.
 *
 * The projection is intentionally empty during the runtime lifecycle admission
 * package. SSO table ownership moves here only in a separately accepted source
 * migration package; the root aggregate schema remains transitional meanwhile.
 */
export const ssoSchema = {} as const;
