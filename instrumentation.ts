import { closeSsoRequestRateLimitRuntimeForProcessShutdown } from "@carve-time/sso/request-rate-limit-runtime";

type SsoRequestRateLimitLifecycleGlobal = typeof globalThis & {
  __carveTimeSsoRequestRateLimitProcessLifecycleManaged?: boolean;
  __carveTimeSsoRequestRateLimitShutdown?: () => Promise<void>;
};
const lifecycleGlobal = globalThis as SsoRequestRateLimitLifecycleGlobal;

/** Register shutdown without eagerly opening a Pool. */
export function register(): void {
  if (process.env["NEXT_RUNTIME"] !== "nodejs") return;
  if (process.env["NODE_ENV"] !== "production" || process.env["NEXT_PHASE"] === "phase-production-build") return;
  if (process.env["DATABASE_ENVIRONMENT"] !== "production") return;
  if (lifecycleGlobal.__carveTimeSsoRequestRateLimitProcessLifecycleManaged !== true) {
    throw new Error("Production SSO request-rate-limit runtime requires server-entrypoint.mjs lifecycle ownership.");
  }
  lifecycleGlobal.__carveTimeSsoRequestRateLimitShutdown = closeSsoRequestRateLimitRuntimeForProcessShutdown;
}
