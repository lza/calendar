import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // Allow isolated integration tests to use a private build directory without
  // colliding with a developer's concurrently running Next.js server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
