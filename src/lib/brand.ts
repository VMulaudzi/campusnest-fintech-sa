import gLogo from "@/assets/grow-link-g-logo-fitted.png.asset.json";

/** Single source of truth for the Grow-Link G logo used in headers and sidebars. */
export const BRAND_LOGO_URL = gLogo.url;
/**
 * The same logo served from public/ for the Next.js app. Lovable's asset path
 * (BRAND_LOGO_URL) only exists on Lovable hosting, not on AWS Amplify.
 */
export const BRAND_LOGO_PATH = "/brand/grow-link-g-logo-fitted.png";
export const BRAND_NAME = "Grow-Link";
/** Un-fitted G mark served from public/ (Next.js app); Lovable's copy is ECOSYSTEM_CORE.logoUrl. */
export const BRAND_MARK_PATH = "/brand/grow-link-g-logo.png";
