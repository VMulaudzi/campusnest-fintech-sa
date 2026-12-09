/** Housing command-centre rules: residence traffic-light status and the decisions housing officials should take. */
import { WIFI_MIN_MBPS, isResolved, type IssueRow } from "@/lib/residence-issue-stats";
import type { OutcomeKey } from "@/lib/accreditation-outcomes";

/** Accreditations expiring within this many days are flagged for renewal. */
export const RENEWAL_WARNING_DAYS = 90;
/** This many overdue issues at one residence makes it a red (critical) residence. */
export const OVERDUE_CRITICAL = 5;

export type Rag = "green" | "amber" | "red";
export type DecisionLevel = "critical" | "warning" | "info";
export type DecisionTab = "issues" | "accreditation-trends" | "approvals";

export type ResidenceHealth = {
  id: string;
  name: string;
  outcome: OutcomeKey | null;
  score: number | null;
  validUntil: string | null;
  open: number;
  overdue: number;
  avgWifi: number | null;
  occupied: number;
  /** Accredited, but its checklist score card says Reject (mandatory certificates missing or without files). */
  certificatesMissing?: boolean;
};

export type Decision = {
  residenceId: string;
  residence: string;
  level: DecisionLevel;
  title: string;
  detail: string;
  tab: DecisionTab;
};

const wifiLow = (r: ResidenceHealth) => r.avgWifi != null && r.avgWifi < WIFI_MIN_MBPS;

export function residenceRag(r: ResidenceHealth): Rag {
  if (r.outcome === "rejected" || r.outcome === "expired" || r.overdue >= OVERDUE_CRITICAL)
    return "red";
  if (r.outcome !== "accredited" || r.certificatesMissing || r.overdue > 0 || wifiLow(r))
    return "amber";
  return "green";
}

function daysUntil(date: string, today: string) {
  return Math.round(
    (new Date(`${date}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000,
  );
}

const ORDER: Record<DecisionLevel, number> = { critical: 0, warning: 1, info: 2 };

/** Decisions a housing official should take, most urgent first. `today` is YYYY-MM-DD (SA time). */
export function housingDecisions(rows: ResidenceHealth[], today: string): Decision[] {
  const out: Decision[] = [];
  for (const r of rows) {
    const base = { residenceId: r.id, residence: r.name };
    if (r.outcome === "rejected") {
      out.push({
        ...base,
        level: "critical",
        tab: "accreditation-trends",
        title: r.occupied > 0 ? `Plan to move ${r.occupied} students` : "Stop placements",
        detail:
          r.occupied > 0
            ? "Accreditation was rejected while students live here. Agree a move-out or fix plan with the provider."
            : "Accreditation was rejected. Do not place students until the provider re-applies and passes.",
      });
    } else if (r.outcome === "expired") {
      out.push({
        ...base,
        level: "critical",
        tab: "accreditation-trends",
        title: "Accreditation expired",
        detail: "Require a new inspection before the next placement cycle.",
      });
    } else if (r.outcome === "conditional") {
      out.push({
        ...base,
        level: "warning",
        tab: "accreditation-trends",
        title: "Follow up conditional accreditation",
        detail: "Set a deadline for the items not met and re-check them.",
      });
    } else if (r.outcome === "in_progress" || r.outcome === null) {
      out.push({
        ...base,
        level: "info",
        tab: "approvals",
        title: "No accreditation decision yet",
        detail: "Schedule the inspection and score the checklist.",
      });
    }
    if ((r.outcome === "accredited" || r.outcome === "conditional") && r.certificatesMissing) {
      out.push({
        ...base,
        level: "warning",
        tab: "accreditation-trends",
        title: "Accredited without certificate files",
        detail:
          "The score card shows Reject because mandatory certificates are missing or have no file attached. Ask the provider to upload them — renewal is blocked until they do.",
      });
    }
    if ((r.outcome === "accredited" || r.outcome === "conditional") && r.validUntil) {
      const d = daysUntil(r.validUntil, today);
      if (d >= 0 && d <= RENEWAL_WARNING_DAYS) {
        out.push({
          ...base,
          level: "warning",
          tab: "accreditation-trends",
          title: `Renewal due in ${d} days`,
          detail: `Accreditation valid until ${r.validUntil}. Ask the provider to start the renewal.`,
        });
      }
    }
    if (r.overdue > 0) {
      out.push({
        ...base,
        level: r.overdue >= OVERDUE_CRITICAL ? "critical" : "warning",
        tab: "issues",
        title: `${r.overdue} overdue student issue${r.overdue === 1 ? "" : "s"}`,
        detail: "Past the provider's fix deadline. Escalate to the provider and set a final date.",
      });
    }
    if (wifiLow(r)) {
      out.push({
        ...base,
        level: "warning",
        tab: "issues",
        title: `Wi-Fi averages ${r.avgWifi} Mbps`,
        detail: `Below the ${WIFI_MIN_MBPS} Mbps minimum. Require the provider to upgrade the connection.`,
      });
    }
  }
  return out.sort(
    (a, b) => ORDER[a.level] - ORDER[b.level] || a.residence.localeCompare(b.residence),
  );
}

/** Open vs resolved issues per category, biggest first. */
export function categoryBreakdown(issues: IssueRow[]) {
  const m = new Map<string, { category: string; open: number; resolved: number }>();
  for (const i of issues) {
    const raw = (i.category || "other").replace(/_/g, " ");
    const k = raw === "ict" ? "Wi-Fi / ICT" : raw.charAt(0).toUpperCase() + raw.slice(1);
    const row = m.get(k) ?? { category: k, open: 0, resolved: 0 };
    if (isResolved(i)) row.resolved += 1;
    else row.open += 1;
    m.set(k, row);
  }
  return [...m.values()].sort((a, b) => b.open + b.resolved - (a.open + a.resolved));
}
