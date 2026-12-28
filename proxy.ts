import { NextRequest, NextResponse } from "next/server";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const originMatches = new URL(origin).origin === request.nextUrl.origin;
      if (!originMatches && process.env.NODE_ENV !== "production") {
        console.error("Same-origin diagnostic", JSON.stringify({
          pathname: request.nextUrl.pathname,
          origin,
          requestOrigin: request.nextUrl.origin,
          requestUrl: request.url,
          host: request.headers.get("host"),
          forwardedHost: request.headers.get("x-forwarded-host"),
          forwardedProto: request.headers.get("x-forwarded-proto"),
        }));
      }
      return originMatches;
    } catch {
      return false;
    }
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).origin === request.nextUrl.origin;
    } catch {
      return false;
    }
  }

  const fetchSite = request.headers.get("sec-fetch-site");
  return fetchSite === "same-origin" || fetchSite === "same-site";
}

function applySecurityHeaders(response: NextResponse) {
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

  if (process.env.NODE_ENV === "production") {
    response.headers.set("Strict-Transport-Security", "max-age=31536000");
  }

  return response;
}

export function proxy(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const isHttps = request.nextUrl.protocol === "https:" || forwardedProto === "https";
    if (!isHttps) {
      const destination = request.nextUrl.clone();
      destination.protocol = "https:";
      return applySecurityHeaders(NextResponse.redirect(destination, 308));
    }
  }

  if (
    request.nextUrl.pathname.startsWith("/api/") &&
    MUTATING_METHODS.has(request.method) &&
    !isSameOrigin(request)
  ) {
    return applySecurityHeaders(
      NextResponse.json({ message: "请求来源校验失败。" }, { status: 403, headers: { "Cache-Control": "no-store" } }),
    );
  }

  const response = NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/auth/")) {
    response.headers.set("Cache-Control", "no-store");
  }
  return applySecurityHeaders(response);
}

export const config = {
  matcher: ["/:path*"],
};
