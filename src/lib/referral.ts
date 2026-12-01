/** Client-safe referral link helpers (no server-only imports). */

export const REFERRAL_STORAGE_KEY = "growlink_ref";
export const REFERRAL_BASE_KEY = "growlink_ref_base";

/** The Grow-Link branded domain resellers should share (no Lovable reference). */
export const BRAND_DOMAIN = "https://grow-link.co.za";

export type ReferralTarget = {
  value: string;
  label: string;
  description: string;
};

export const REFERRAL_TARGETS: ReferralTarget[] = [
  {
    value: "/living/list-your-property",
    label: "List your property",
    description: "Best for accommodation providers — opens the provider application form.",
  },
  {
    value: "/living",
    label: "Student Living overview",
    description: "Introduces Grow-Link Student Living before the application form.",
  },
  {
    value: "/auth",
    label: "Create an account",
    description: "Sends them straight to sign-up.",
  },
];

export function normaliseBase(input: string): string {
  const raw = (input ?? "").trim();
  if (!raw) return BRAND_DOMAIN;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, "");
}

export function isLovableDomain(base: string): boolean {
  return /lovable\.(app|dev)/i.test(base);
}

/** Short, unambiguous referral code (no lookalike characters). */
export function suggestReferralCode(seed: string): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const prefix = (seed || "GL")
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 4) || "GL";
  let suffix = "";
  for (let i = 0; i < 4; i += 1) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `${prefix}-${suffix}`;
}

export function buildReferralUrl(args: { base: string; code: string; target?: string }): string {
  const base = normaliseBase(args.base);
  const code = encodeURIComponent((args.code ?? "").trim());
  const target = args.target && args.target !== "/living/list-your-property" ? args.target : null;
  const query = target ? `?to=${encodeURIComponent(target)}` : "";
  return `${base}/r/${code}${query}`;
}

/** Remember the referral code that brought this visitor in (365 days). */
export function storeReferralCode(code: string): void {
  const value = (code ?? "").trim().slice(0, 40);
  if (!value) return;
  try {
    localStorage.setItem(REFERRAL_STORAGE_KEY, value);
  } catch {
    /* private browsing */
  }
  try {
    document.cookie = `${REFERRAL_STORAGE_KEY}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    /* ignore */
  }
}

export function getStoredReferralCode(): string | null {
  try {
    const stored = localStorage.getItem(REFERRAL_STORAGE_KEY);
    if (stored) return stored;
  } catch {
    /* ignore */
  }
  try {
    const match = document.cookie.match(new RegExp(`(?:^|; )${REFERRAL_STORAGE_KEY}=([^;]*)`));
    return match ? decodeURIComponent(match[1]!) : null;
  } catch {
    return null;
  }
}
