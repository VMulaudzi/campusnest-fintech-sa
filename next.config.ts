import type { NextConfig } from "next";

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
};

export default nextConfig;
