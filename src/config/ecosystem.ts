import { Briefcase, GraduationCap, Home, Wallet, type LucideIcon } from "lucide-react";

import gLogo from "@/assets/grow-link-g-logo.png.asset.json";

/**
 * SINGLE SOURCE OF TRUTH for the Grow-Link ecosystem.
 *
 * Everything the marketing surfaces render — logos, names, taglines, blurbs,
 * destination URLs and each sub-brand's accent colour — is configured here.
 * Edit this file only; the home page, solutions page, ecosystem diagram,
 * brand lockups and the cross-link sections all read from it.
 */

export type PillarKey = "living" | "pay" | "nexus" | "thrive";

export type EcosystemPillar = {
  key: PillarKey;
  /** Full brand name, e.g. "Grow-Link Student Living". */
  name: string;
  /** Sub-brand word used in the lockup, e.g. "Student Living". */
  sub: string;
  tagline: string;
  blurb: string;
  /** Destination URL for every "Explore" / "Visit" link. */
  href: string;
  icon: LucideIcon;
  /** Optional custom logo. Falls back to the shared Grow-Link mark. */
  logoUrl?: string;
  /** Accent colour per theme. Any CSS colour value works (oklch, hsl, hex). */
  color: { light: string; dark: string };
};

export const ECOSYSTEM_CORE = {
  name: "Grow-Link",
  tagline: "One campus. Connected.",
  logoUrl: gLogo.url,
  eyebrow: "The Grow-Link ecosystem",
  heading: "One core. Four connected sub-brands.",
  intro:
    "Every solution carries the same Grow-Link mark and stands on its own — but the value compounds when a student lives, pays, grows and thrives inside one connected platform.",
} as const;

export const ECOSYSTEM_PILLARS: EcosystemPillar[] = [
  {
    key: "living",
    name: "Grow-Link Student Living",
    sub: "Student Living",
    tagline: "Accommodation management platform",
    blurb:
      "Accredited residences, applications, allocations and facilities in one managed system.",
    href: "/living",
    icon: Home,
    color: { light: "oklch(0.52 0.11 195)", dark: "oklch(0.78 0.11 195)" },
  },
  {
    key: "pay",
    name: "Grow-Link Pay",
    sub: "Pay",
    tagline: "Smart payments. Secure futures.",
    blurb: "Controlled student wallets, escrow-backed releases and auditable disbursements.",
    href: "/pay",
    icon: Wallet,
    color: { light: "oklch(0.58 0.17 245)", dark: "oklch(0.76 0.13 245)" },
  },
  {
    key: "nexus",
    name: "Grow-Link Nexus",
    sub: "Nexus",
    tagline: "Connect. Empower. Succeed.",
    blurb:
      "Bursaries, internships, learnerships and graduate pathways matched to each student.",
    href: "/nexus",
    icon: Briefcase,
    color: { light: "oklch(0.44 0.19 315)", dark: "oklch(0.76 0.15 315)" },
  },
  {
    key: "thrive",
    name: "Grow-Link Thrive",
    sub: "Thrive",
    tagline: "Thrive. Graduate. Lead.",
    blurb:
      "Academic monitoring, wellness support and quarterly success visits for funded students.",
    href: "/thrive",
    icon: GraduationCap,
    color: { light: "oklch(0.55 0.1 153)", dark: "oklch(0.82 0.09 151)" },
  },
];

export const PILLAR_BY_KEY: Record<PillarKey, EcosystemPillar> = Object.fromEntries(
  ECOSYSTEM_PILLARS.map((p) => [p.key, p]),
) as Record<PillarKey, EcosystemPillar>;

/** Tailwind classes bound to the `--pillar-*` tokens (values come from `color`). */
export const pillarClasses = (key: PillarKey) => ({
  text: `text-pillar-${key}`,
  bg: `bg-pillar-${key}`,
  ring: `ring-pillar-${key}/30`,
  glow: `bg-pillar-${key}/10 text-pillar-${key}`,
});

/**
 * Scope a subtree to one pillar. Children then use the theme-aware generic
 * tokens (`text-pillar`, `bg-pillar-soft`, `border-pillar`,
 * `text-pillar-contrast`, …) instead of per-key classes, so a light/dark
 * switch updates every element from the same variables.
 */
export const pillarVars = (key: PillarKey) =>
  ({
    "--pillar": `var(--pillar-${key})`,
    "--pillar-ink": `var(--pillar-${key}-ink)`,
    "--pillar-soft": `var(--pillar-${key}-soft)`,
    "--pillar-border": `var(--pillar-${key}-border)`,
    "--pillar-contrast": `var(--pillar-${key}-contrast)`,
  }) as React.CSSProperties;

/**
 * Derived, theme-aware tokens for one pillar accent.
 *
 * `ink`, `soft` and `border` are mixed against the *current* theme surfaces
 * (`--card`, `--foreground`, `--border`), so they resolve again automatically
 * whenever the light/dark tokens change — no duplicate palettes to maintain.
 */
const pillarTokens = (key: PillarKey, base: string, mode: "light" | "dark") => {
  const contrast = mode === "dark" ? "oklch(0.16 0.03 210)" : "oklch(0.99 0.005 250)";
  return [
    `--pillar-${key}:${base};`,
    `--pillar-${key}-ink:color-mix(in oklab, ${base} 86%, var(--foreground) 14%);`,
    `--pillar-${key}-soft:color-mix(in oklab, ${base} ${mode === "dark" ? 18 : 12}%, var(--card));`,
    `--pillar-${key}-border:color-mix(in oklab, ${base} 38%, var(--border));`,
    `--pillar-${key}-contrast:${contrast};`,
  ].join("");
};

const pillarBlock = (mode: "light" | "dark") =>
  ECOSYSTEM_PILLARS.map((p) => pillarTokens(p.key, p.color[mode], mode)).join("");

/** CSS emitted at runtime so colour edits in this file apply with no CSS change. */
export const ecosystemThemeCss = [
  `:root{${pillarBlock("light")}}`,
  `.dark,:root.dark,[data-theme="dark"]{${pillarBlock("dark")}}`,
].join("");
