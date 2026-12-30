import { z } from "zod";
import type { SubjectId } from "./index.js";

/** Only stable Subject identity crosses the SSO boundary; session/device internals and app roles are excluded. */
export const ssoIdentityContextSchema = z.object({
  subjectId: z.string().uuid().transform((value): SubjectId => value as SubjectId),
}).strict();
export type SsoIdentityContext = z.infer<typeof ssoIdentityContextSchema>;

/** Browser-safe account presentation data; never includes an application role. */
export const ssoAccountViewSchema = z.object({
  email: z.email(),
  nickname: z.string().min(1).max(40),
  hasAvatar: z.boolean(),
}).strict();
export type SsoAccountView = z.infer<typeof ssoAccountViewSchema>;

/** Exact response bodies currently returned by the existing logout route. */
export const ssoLogoutResponseSchema = z.discriminatedUnion("success", [
  z.object({ success: z.literal(true) }).strict(),
  z.object({ success: z.literal(false), code: z.literal("LOGOUT_UNAVAILABLE") }).strict(),
]);
export type SsoLogoutResponse = z.infer<typeof ssoLogoutResponseSchema>;
