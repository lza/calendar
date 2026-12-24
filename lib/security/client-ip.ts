import { isIP } from "node:net";

/**
 * Resolve a client IP only from a header explicitly configured as overwritten
 * by a trusted reverse proxy. Next.js Request does not expose the peer socket
 * address, so untrusted forwarding headers must never be used as a fallback.
 */
export function getTrustedClientIp(request: Request, trustedHeader: string | undefined) {
  if (trustedHeader !== "x-real-ip") return "unknown";
  const candidate = request.headers.get("x-real-ip")?.trim();
  if (!candidate || isIP(candidate) === 0) return "unknown";
  return candidate;
}
