// Annual accreditation trends: one result per residence per year, compared year on year.

export type TrendApp = {
  id: string;
  accommodation_id: string;
  status: string;
  total_score: number | null;
  pass_status: string | null;
  star_rating: number | null;
  section_scores: { name: string; percent: number; is_mandatory?: boolean }[] | null;
  decision_at: string | null;
  valid_from: string | null;
  submitted_at: string | null;
  score_computed_at: string | null;
  created_at: string;
  accommodations?: { name: string } | null;
};

export type Direction = "up" | "down" | "steady" | "first";

export type YearResult = {
  year: number;
  appId: string;
  score: number;
  stars: number | null;
  outcome: "accredited" | "not_accredited" | "in_progress";
  sections: Record<string, number>;
  change: number | null;
  direction: Direction;
};

/** Score changes smaller than this (in percentage points) count as steady. */
export const STEADY_BAND = 1;

/** Drafts are inspections still in progress and stay out of the trend. */
const COUNTED = new Set([
  "submitted",
  "under_review",
  "inspection_scheduled",
  "accredited",
  "rejected",
  "expired",
]);

export function isCounted(a: Pick<TrendApp, "status" | "score_computed_at">): boolean {
  return COUNTED.has(a.status) && !!a.score_computed_at;
}

/** Accreditation cycle year in South African time. */
export function cycleYear(
  a: Pick<TrendApp, "decision_at" | "valid_from" | "submitted_at" | "created_at">,
): number {
  const raw = a.decision_at ?? a.valid_from ?? a.submitted_at ?? a.created_at;
  const d = new Date(raw.length === 10 ? `${raw}T12:00:00+02:00` : raw);
  return Number(
    new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", year: "numeric" }).format(
      d,
    ),
  );
}

export function directionOf(change: number | null): Direction {
  if (change === null) return "first";
  if (change >= STEADY_BAND) return "up";
  if (change <= -STEADY_BAND) return "down";
  return "steady";
}

function outcomeOf(status: string): YearResult["outcome"] {
  if (status === "accredited") return "accredited";
  if (status === "rejected" || status === "expired") return "not_accredited";
  return "in_progress";
}

function stamp(a: TrendApp): number {
  return new Date(a.decision_at ?? a.score_computed_at ?? a.created_at).getTime();
}

/** One residence's yearly results, oldest first, each compared with the year before. */
export function residenceTrend(apps: TrendApp[]): YearResult[] {
  const byYear = new Map<number, TrendApp>();
  for (const a of apps) {
    if (!isCounted(a)) continue;
    const y = cycleYear(a);
    const cur = byYear.get(y);
    if (!cur || stamp(a) > stamp(cur)) byYear.set(y, a);
  }
  const years = [...byYear.keys()].sort((x, y) => x - y);
  const out: YearResult[] = [];
  years.forEach((y, i) => {
    const a = byYear.get(y)!;
    const score = Math.round(Number(a.total_score ?? 0) * 10) / 10;
    const prev = i > 0 ? out[i - 1].score : null;
    const change = prev === null ? null : Math.round((score - prev) * 10) / 10;
    const sections: Record<string, number> = {};
    for (const s of a.section_scores ?? [])
      if (!s.is_mandatory) sections[s.name] = Number(s.percent);
    out.push({
      year: y,
      appId: a.id,
      score,
      stars: a.star_rating ?? null,
      outcome: outcomeOf(a.status),
      sections,
      change,
      direction: directionOf(change),
    });
  });
  return out;
}

export type ResidenceRow = {
  accommodationId: string;
  name: string;
  years: YearResult[];
  latest: YearResult;
  previous: YearResult | null;
};

export type YearSummary = {
  year: number;
  assessed: number;
  averageScore: number;
  accredited: number;
  notAccredited: number;
  inProgress: number;
  improved: number;
  declined: number;
  steady: number;
  sections: Record<string, number>;
};

export type TrendReport = { residences: ResidenceRow[]; years: YearSummary[] };

const avg = (xs: number[]) =>
  xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : 0;

/** Portfolio report: yearly averages, outcomes and how many residences moved up or down. */
export function buildTrendReport(apps: TrendApp[]): TrendReport {
  const groups = new Map<string, TrendApp[]>();
  for (const a of apps) {
    const list = groups.get(a.accommodation_id) ?? [];
    list.push(a);
    groups.set(a.accommodation_id, list);
  }
  const residences: ResidenceRow[] = [];
  for (const [id, list] of groups) {
    const years = residenceTrend(list);
    if (years.length === 0) continue;
    residences.push({
      accommodationId: id,
      name: list.find((a) => a.accommodations?.name)?.accommodations?.name ?? "Residence",
      years,
      latest: years[years.length - 1],
      previous: years.length > 1 ? years[years.length - 2] : null,
    });
  }
  residences.sort((a, b) => a.name.localeCompare(b.name));

  const yearSet = new Set<number>();
  residences.forEach((r) => r.years.forEach((y) => yearSet.add(y.year)));
  const years: YearSummary[] = [...yearSet]
    .sort((a, b) => a - b)
    .map((year) => {
      const rs = residences
        .map((r) => r.years.find((y) => y.year === year))
        .filter((y): y is YearResult => !!y);
      const sectionNames = new Set<string>();
      rs.forEach((r) => Object.keys(r.sections).forEach((n) => sectionNames.add(n)));
      const sections: Record<string, number> = {};
      for (const n of sectionNames)
        sections[n] = avg(rs.filter((r) => n in r.sections).map((r) => r.sections[n]));
      return {
        year,
        assessed: rs.length,
        averageScore: avg(rs.map((r) => r.score)),
        accredited: rs.filter((r) => r.outcome === "accredited").length,
        notAccredited: rs.filter((r) => r.outcome === "not_accredited").length,
        inProgress: rs.filter((r) => r.outcome === "in_progress").length,
        improved: rs.filter((r) => r.direction === "up").length,
        declined: rs.filter((r) => r.direction === "down").length,
        steady: rs.filter((r) => r.direction === "steady").length,
        sections,
      };
    });
  return { residences, years };
}

export function trendCsv(report: TrendReport): string {
  const allYears = report.years.map((y) => y.year);
  const head = [
    "Residence",
    ...allYears.map((y) => `${y} score %`),
    "Latest result",
    "Change vs previous year",
    "Trend",
  ];
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const label: Record<Direction, string> = {
    up: "Improving",
    down: "Declining",
    steady: "Steady",
    first: "First year",
  };
  const lines = report.residences.map((r) =>
    [
      r.name,
      ...allYears.map((y) => {
        const f = r.years.find((x) => x.year === y);
        return f ? String(f.score) : "";
      }),
      r.latest.outcome.replace("_", " "),
      r.latest.change === null ? "" : String(r.latest.change),
      label[r.latest.direction],
    ]
      .map(esc)
      .join(","),
  );
  return [head.map(esc).join(","), ...lines].join("\n");
}
