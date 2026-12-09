/** Per-residence issue, Wi-Fi and trend figures for housing officials. */
export const WIFI_MIN_MBPS = 10;
export const CLOSED_STATUSES = ["completed", "paid", "cancelled"];

export type IssueRow = {
  id: string;
  accommodation_id: string;
  status: string;
  priority: string;
  category: string;
  title: string;
  created_at: string;
  completed_at: string | null;
  due_at: string | null;
  provider_notes: string | null;
};
export type SpeedRow = {
  accommodation_id: string;
  download_mbps: number | string;
  created_at: string;
};

export const isResolved = (r: IssueRow) => CLOSED_STATUSES.includes(r.status);
export const isOverdue = (r: IssueRow, now = Date.now()) =>
  !isResolved(r) && !!r.due_at && new Date(r.due_at).getTime() < now;
export const ageDays = (r: IssueRow, now = Date.now()) =>
  Math.floor(
    ((r.completed_at ? new Date(r.completed_at).getTime() : now) -
      new Date(r.created_at).getTime()) /
      86400000,
  );

export function residenceStats(issues: IssueRow[], speeds: SpeedRow[], now = Date.now()) {
  const resolved = issues.filter(isResolved);
  const fixed = resolved.filter((r) => r.completed_at);
  const avgFix = fixed.length
    ? fixed.reduce((s, r) => s + ageDays(r, now), 0) / fixed.length
    : null;
  const dl = speeds.map((s) => Number(s.download_mbps));
  const avgWifi = dl.length ? dl.reduce((a, b) => a + b, 0) / dl.length : null;
  return {
    total: issues.length,
    open: issues.length - resolved.length,
    resolved: resolved.length,
    overdue: issues.filter((r) => isOverdue(r, now)).length,
    avgFixDays: avgFix == null ? null : Math.round(avgFix * 10) / 10,
    resolvedPct: issues.length ? Math.round((resolved.length / issues.length) * 100) : null,
    avgWifi: avgWifi == null ? null : Math.round(avgWifi * 10) / 10,
    wifiBelowPct: dl.length
      ? Math.round((dl.filter((v) => v < WIFI_MIN_MBPS).length / dl.length) * 100)
      : null,
  };
}

/** Raised vs resolved per calendar month, last `months` months (oldest first). */
export function monthlyTrend(issues: IssueRow[], months = 6, now = new Date()) {
  const out: { month: string; raised: number; resolved: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    out.push({
      month: d.toLocaleDateString("en-ZA", { month: "short", year: "2-digit" }),
      raised: issues.filter((r) => r.created_at.slice(0, 7) === key).length,
      resolved: issues.filter((r) => isResolved(r) && r.completed_at?.slice(0, 7) === key).length,
    });
  }
  return out;
}
