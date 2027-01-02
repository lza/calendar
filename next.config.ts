import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@carve-time/sso"],
  output: "standalone",
  // Allow isolated integration tests to use a private build directory without
  // colliding with a developer's concurrently running Next.js server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Apply no-store at the framework response boundary so every auth API path,
  // including early returns and error branches, receives the same policy.
  async headers() {
    return [
      {
        source: "/api/auth/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default nextConfig;
