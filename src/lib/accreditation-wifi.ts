/**
 * Wi-Fi coverage check for accreditation: a speed test at 4 points in the residence.
 * Mirrors the "wifi_points" branch of the database trigger tg_checklist_item_answer_rules(), which is the source of truth:
 * Pending until all 4 points are recorded, then Compliant only when every point reaches the minimum download speed.
 */
import type { ItemStatus } from "@/lib/accreditation-ratios";

export const WIFI_POINTS = 4;

export const WIFI_POINT_SUGGESTIONS = [
  "Ground-floor common room",
  "Top-floor corridor",
  "Furthest bedroom from the router",
  "Study area",
];

export type WifiTest = {
  id?: string;
  point_no: number;
  location: string;
  download_mbps: number;
  upload_mbps: number | null;
  ping_ms: number | null;
  tested_at?: string;
};

export type WifiOutcome = {
  status: ItemStatus;
  recorded: number;
  lowestDownload: number | null;
  averageDownload: number | null;
  /** Point numbers below the minimum download speed. */
  failingPoints: number[];
};

export function wifiOutcome(
  tests: Pick<WifiTest, "point_no" | "download_mbps">[],
  minDownload: number,
): WifiOutcome {
  const valid = tests.filter(
    (t) => t.point_no >= 1 && t.point_no <= WIFI_POINTS && Number.isFinite(Number(t.download_mbps)),
  );
  const recorded = new Set(valid.map((t) => t.point_no)).size;
  if (valid.length === 0)
    return {
      status: "pending",
      recorded: 0,
      lowestDownload: null,
      averageDownload: null,
      failingPoints: [],
    };
  const speeds = valid.map((t) => Number(t.download_mbps));
  const lowestDownload = Math.min(...speeds);
  const averageDownload = Math.round((speeds.reduce((a, b) => a + b, 0) / speeds.length) * 10) / 10;
  const failingPoints = valid
    .filter((t) => Number(t.download_mbps) < minDownload)
    .map((t) => t.point_no)
    .sort((a, b) => a - b);
  const status: ItemStatus =
    recorded < WIFI_POINTS ? "pending" : failingPoints.length === 0 ? "compliant" : "non_compliant";
  return { status, recorded, lowestDownload, averageDownload, failingPoints };
}

/** Validates one point's entry before saving; returns an error message or null. */
export function wifiEntryError(e: {
  location: string;
  download: string;
  upload: string;
  ping: string;
}): string | null {
  if (!e.location.trim()) return "Say where in the residence this point is.";
  if (e.location.trim().length > 120) return "Keep the place name under 120 characters.";
  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  const d = num(e.download);
  if (d === null || !Number.isFinite(d) || d < 0) return "Enter the download speed in Mbps.";
  for (const [label, v] of [
    ["upload", num(e.upload)],
    ["ping", num(e.ping)],
  ] as const) {
    if (v !== null && (!Number.isFinite(v) || v < 0))
      return `Enter a valid ${label} value (0 or more).`;
  }
  return null;
}
