import type { NextConfig } from "next";
import { getSecurityHeaders } from "./src/lib/security-headers.server";

/**
 * Next.js (App Router) configuration for the AWS Amplify target.
 *
 * The TanStack Start app still runs from vite.config.ts while pages move over
 * one slice at a time. Next uses its own tsconfig so it never rewrites the
 * Vite/TanStack tsconfig.json.
 */
const nextConfig: NextConfig = {
  typescript: { tsconfigPath: "tsconfig.next.json" },
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: Object.entries(getSecurityHeaders()).map(([key, value]) => ({ key, value })),
      },
    ];
  },
};

export default nextConfig;
