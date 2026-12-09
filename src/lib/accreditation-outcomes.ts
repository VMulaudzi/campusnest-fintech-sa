/**
 * Accreditation outcome reports: each residence's current result (Accredited, Conditionally accredited, Rejected)
 * and the items residences most often fail on.
 *
 * Rules
 * - A residence's result comes from its latest decided accreditation (status accredited / rejected / expired).
 * - Accredited with a "conditional" scorecard band = Conditionally accredited.
 * - Accredited past its valid-until date, or status expired = Expired.
 * - No decision yet = In progress (latest application).
 * - An item "not met" = checklist item Non-compliant (the score card is calculated from the checklist), or — on a decided
 *   accreditation — a mandatory item left unanswered.
 */

export type OutcomeKey = "accredited" | "conditional" | "rejected" | "expired" | "in_progress";
export type OutcomeFilter = "all" | "accredited" | "conditional" | "rejected";

export const OUTCOME_LABEL: Record<OutcomeKey, string> = {
  accredited: "Accredited",
  conditional: "Conditionally accredited",
  rejected: "Rejected",
  expired: "Expired",
  in_progress: "Not yet decided",
};

export const OUTCOME_FILTERS: { value: OutcomeFilter; label: string }[] = [
  { value: "all", label: "All residences" },
  { value: "accredited", label: "Accredited" },
  { value: "conditional", label: "Conditionally accredited" },
  { value: "rejected", label: "Rejected" },
];

export type OutcomeApp = {
  id: string;
  accommodation_id: string;
  status: string;
  pass_status: string | null;
  total_score: number | null;
  star_rating: number | null;
  decision_at: string | null;
  valid_until: string | null;
  updated_at?: string | null;
  created_at: string;
  accommodations?: { name: string } | null;
};

const DECIDED = new Set(["accredited", "rejected", "expired"]);

export function isDecided(a: Pick<OutcomeApp, "status">): boolean {
  return DECIDED.has(a.status);
}

/** Today's date (YYYY-MM-DD) in South African time. */
export function saToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg" }).format(now);
}

export function outcomeOf(
  a: Pick<OutcomeApp, "status" | "pass_status" | "valid_until">,
  today = saToday(),
): OutcomeKey {
  if (a.status === "rejected") return "rejected";
  if (a.status === "expired") return "expired";
  if (a.status === "accredited") {
    if (a.valid_until && a.valid_until < today) return "expired";
    return a.pass_status === "conditional" ? "conditional" : "accredited";
  }
  return "in_progress";
}

function when(a: OutcomeApp): number {
  return new Date(a.decision_at ?? a.updated_at ?? a.created_at).getTime();
}

/** One application per residence: the latest decided one, otherwise the latest application. */
export function currentPerResidence(apps: OutcomeApp[]): OutcomeApp[] {
  const best = new Map<string, OutcomeApp>();
  for (const a of apps) {
    const cur = best.get(a.accommodation_id);
    if (!cur) {
      best.set(a.accommodation_id, a);
      continue;
    }
    const aD = isDecided(a),
      cD = isDecided(cur);
    if (aD !== cD) {
      if (aD) best.set(a.accommodation_id, a);
      continue;
    }
    if (when(a) > when(cur)) best.set(a.accommodation_id, a);
  }
  return [...best.values()];
}

export function matchesFilter(o: OutcomeKey, f: OutcomeFilter): boolean {
  return f === "all" || o === f;
}

export type ResidenceOutcome = {
  accommodationId: string;
  name: string;
  appId: string;
  outcome: OutcomeKey;
  score: number | null;
  stars: number | null;
  decidedAt: string | null;
  validUntil: string | null;
  /** Accredited, but the score card (from the checklist) now says Reject — usually mandatory certificates without files. */
  scoreCardRejects: boolean;
};

/** An accreditation that stands while its own score card says Reject (e.g. decided before certificate files were required). */
export function scoreCardRejects(a: Pick<OutcomeApp, "status" | "pass_status">): boolean {
  return a.status === "accredited" && a.pass_status === "reject";
}

export function residenceOutcomes(apps: OutcomeApp[], today = saToday()): ResidenceOutcome[] {
  return currentPerResidence(apps)
    .map((a) => ({
      accommodationId: a.accommodation_id,
      name: a.accommodations?.name?.trim() || "Residence",
      appId: a.id,
      outcome: outcomeOf(a, today),
      score: a.total_score === null ? null : Math.round(Number(a.total_score) * 10) / 10,
      stars: a.star_rating,
      decidedAt: a.decision_at,
      validUntil: a.valid_until,
      scoreCardRejects: scoreCardRejects(a),
    }))
    .sort((x, y) => x.name.localeCompare(y.name));
}

export function outcomeCounts(
  rows: Pick<ResidenceOutcome, "outcome">[],
): Record<OutcomeKey, number> & { total: number } {
  const c = {
    accredited: 0,
    conditional: 0,
    rejected: 0,
    expired: 0,
    in_progress: 0,
    total: rows.length,
  };
  for (const r of rows) c[r.outcome] += 1;
  return c;
}

/** A single unmet item on one application. */
export type UnmetItem = {
  appId: string;
  key: string; // stable id: "req:<requirement id>" or "crit:<criterion title>"
  title: string;
  area: string;
  source: "checklist" | "scorecard";
};

export type ChecklistRow = { application_id: string; requirement_id: string; status: string };
export type RequirementRow = { id: string; title: string; category: string; is_mandatory: boolean };
export type ScoreRow = {
  application_id: string;
  criterion_id: string;
  score: number | null;
  is_not_applicable: boolean;
};
export type CriterionRow = {
  id: string;
  title: string;
  section_name: string;
  is_mandatory: boolean;
};

export function unmetItems(
  rows: ResidenceOutcome[],
  checklist: ChecklistRow[],
  requirements: RequirementRow[],
  scores: ScoreRow[],
  criteria: CriterionRow[],
): UnmetItem[] {
  const decided = new Map(rows.map((r) => [r.appId, r.outcome !== "in_progress"]));
  const reqs = new Map(requirements.map((r) => [r.id, r]));
  const crits = new Map(criteria.map((c) => [c.id, c]));
  const out: UnmetItem[] = [];
  const seen = new Set<string>();
  const push = (u: UnmetItem) => {
    const k = `${u.appId}|${u.key}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(u);
  };
  for (const i of checklist) {
    if (!decided.has(i.application_id)) continue;
    const r = reqs.get(i.requirement_id);
    if (!r) continue;
    const missingMandatory =
      i.status === "pending" && r.is_mandatory && decided.get(i.application_id);
    if (i.status === "non_compliant" || missingMandatory) {
      push({
        appId: i.application_id,
        key: `req:${r.id}`,
        title: r.title,
        area: r.category,
        source: "checklist",
      });
    }
  }
  for (const s of scores) {
    if (!decided.has(s.application_id) || s.is_not_applicable) continue;
    const c = crits.get(s.criterion_id);
    if (!c) continue;
    const zero = s.score !== null && Number(s.score) <= 0;
    const missingMandatory = s.score === null && c.is_mandatory && decided.get(s.application_id);
    if (zero || missingMandatory) {
      // Scorecards are copied per university, so group criteria by title + area.
      push({
        appId: s.application_id,
        key: `crit:${c.section_name}|${c.title}`,
        title: c.title,
        area: c.section_name,
        source: "scorecard",
      });
    }
  }
  return out;
}

export type CommonFailure = {
  key: string;
  title: string;
  area: string;
  source: "checklist" | "scorecard";
  residences: string[];
  count: number;
  /** Share of residences in the current filter that fail this item, 0–100. */
  percent: number;
};

export function commonFailures(
  rows: ResidenceOutcome[],
  unmet: UnmetItem[],
  filter: OutcomeFilter,
): CommonFailure[] {
  const inFilter = rows.filter((r) => matchesFilter(r.outcome, filter));
  const byApp = new Map(inFilter.map((r) => [r.appId, r]));
  const groups = new Map<string, CommonFailure>();
  for (const u of unmet) {
    const r = byApp.get(u.appId);
    if (!r) continue;
    let g = groups.get(u.key);
    if (!g) {
      g = {
        key: u.key,
        title: u.title,
        area: u.area,
        source: u.source,
        residences: [],
        count: 0,
        percent: 0,
      };
      groups.set(u.key, g);
    }
    if (!g.residences.includes(r.name)) g.residences.push(r.name);
  }
  const total = inFilter.length;
  return [...groups.values()]
    .map((g) => ({
      ...g,
      count: g.residences.length,
      percent: total ? Math.round((g.residences.length / total) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
}

export function unmetCountByApp(unmet: UnmetItem[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const u of unmet) m.set(u.appId, (m.get(u.appId) ?? 0) + 1);
  return m;
}

function csvCell(v: string | number | null): string {
  const s = v === null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function outcomesCsv(
  rows: ResidenceOutcome[],
  failures: CommonFailure[],
  filter: OutcomeFilter,
  unmetByApp: Map<string, number>,
): string {
  const label = OUTCOME_FILTERS.find((f) => f.value === filter)?.label ?? filter;
  const lines: string[] = [
    `Accreditation report — ${label}`,
    "",
    "Residence,Result,Score %,Stars,Decided,Valid until,Items not met",
  ];
  for (const r of rows.filter((x) => matchesFilter(x.outcome, filter))) {
    lines.push(
      [
        r.name,
        OUTCOME_LABEL[r.outcome],
        r.score,
        r.stars,
        r.decidedAt?.slice(0, 10) ?? "",
        r.validUntil ?? "",
        unmetByApp.get(r.appId) ?? 0,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  lines.push("", "Common items not met,Area,Residences,% of residences,Which residences");
  for (const f of failures)
    lines.push(
      [f.title, f.area, f.count, f.percent, f.residences.join("; ")].map(csvCell).join(","),
    );
  return lines.join("\n");
}
