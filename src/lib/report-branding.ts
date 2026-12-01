export type ReportBranding = {
  /** Organisation / brand name printed in the PDF header. */
  brandName: string;
  /** Small line under the brand name. */
  brandTagline: string;
  /** Accent colour used for the header rule, bars and brand text. */
  brandColor: string;
  /** Absolute URL of a logo image (PNG/JPG) shown in the header. */
  logoUrl: string;
  /** Diagonal watermark text drawn behind every page. Empty = no watermark. */
  watermarkText: string;
  /** Watermark opacity, 0.02 – 0.30. */
  watermarkOpacity: number;
  /** Left-hand footer text (e.g. confidentiality notice). */
  footerText: string;
  /** Show "Page X of Y" on the right of the footer. */
  showPageNumbers: boolean;
};

export const DEFAULT_REPORT_BRANDING: ReportBranding = {
  brandName: "Grow-Link",
  brandTagline: "One campus. Connected.",
  brandColor: "#0f766e",
  logoUrl: "",
  watermarkText: "",
  watermarkOpacity: 0.08,
  footerText: "Grow-Link · Confidential",
  showPageNumbers: true,
};

export function normalizeBranding(input?: Partial<ReportBranding> | null): ReportBranding {
  const b = { ...DEFAULT_REPORT_BRANDING, ...(input ?? {}) };
  return {
    ...b,
    watermarkOpacity: Math.min(0.3, Math.max(0.02, Number(b.watermarkOpacity) || 0.08)),
  };
}

const KEY = "growlink.report-branding";

export function loadReportBranding(): ReportBranding {
  if (typeof window === "undefined") return DEFAULT_REPORT_BRANDING;
  try {
    const raw = window.localStorage.getItem(KEY);
    return normalizeBranding(raw ? JSON.parse(raw) : null);
  } catch {
    return DEFAULT_REPORT_BRANDING;
  }
}

export function saveReportBranding(branding: ReportBranding) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(normalizeBranding(branding)));
  } catch {
    /* persistence is best-effort */
  }
}
