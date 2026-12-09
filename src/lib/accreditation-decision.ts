/**
 * Accreditation decisions come from the score card (= the checklist). A Reject or Conditional
 * result lists the exact checklist items behind it.
 *
 * Mirrors the database: accreditation_decision_reasons(), accreditation_decision_summary() and the
 * tg_accreditation_decision_from_scorecard trigger, which snapshots the list into
 * accreditation_applications.decision_reasons and writes rejection_reason when a decision is made.
 */
import { passStatusFor, type PassStatus } from "@/lib/accreditation-scoring";

export type DecisionReasonCode = "not_on_checklist" | "not_answered" | "not_met" | "no_evidence";

export type DecisionReason = {
  requirement_id: string;
  code: string | null;
  title: string;
  area: string;
  mandatory: boolean;
  reason: DecisionReasonCode;
};

export const DECISION_REASON_LABEL: Record<DecisionReasonCode, string> = {
  not_on_checklist: "Not on the checklist",
  not_answered: "Not checked",
  not_met: "Not met",
  no_evidence: "No certificate attached",
};

const SUMMARY_LABEL: Record<DecisionReasonCode, string> = {
  not_on_checklist: "not on the checklist",
  not_answered: "not checked",
  not_met: "not met",
  no_evidence: "no certificate attached",
};

type Item = { requirement_id: string; status: string };
type Req = {
  id: string;
  code?: string | null;
  title: string;
  category: string;
  is_mandatory: boolean;
  sort_order?: number | null;
  standard_code?: string | null;
  university_id?: string | null;
  active?: boolean;
};

/** Same list as the database function, for the live preview before a decision is saved. */
export function decisionReasonsFromChecklist(
  items: Item[],
  reqs: Req[],
  evidenceCount: (requirementId: string) => number,
  areaInfo: (category: string) => { label: string; order: number },
): DecisionReason[] {
  const reqById = new Map(reqs.map((r) => [r.id, r]));
  const onChecklist = new Set(items.map((i) => i.requirement_id));
  const out: (DecisionReason & { areaOrder: number; sortOrder: number })[] = [];
  const push = (r: Req, reason: DecisionReasonCode, mandatory: boolean) => {
    const a = areaInfo(r.category);
    out.push({
      requirement_id: r.id,
      code: r.code ?? null,
      title: r.title,
      area: a.label,
      mandatory,
      reason,
      areaOrder: a.order,
      sortOrder: r.sort_order ?? 0,
    });
  };
  for (const i of items) {
    const r = reqById.get(i.requirement_id);
    if (!r) continue;
    if (r.is_mandatory) {
      if (i.status === "compliant") {
        if (evidenceCount(r.id) === 0) push(r, "no_evidence", true);
      } else push(r, i.status === "pending" ? "not_answered" : "not_met", true);
    } else if (i.status === "non_compliant" || i.status === "pending") {
      push(r, i.status === "pending" ? "not_answered" : "not_met", false);
    }
  }
  for (const r of reqs) {
    if (r.standard_code && !r.university_id && r.active !== false && !onChecklist.has(r.id))
      push(r, "not_on_checklist", true);
  }
  return out
    .sort(
      (a, b) =>
        Number(b.mandatory) - Number(a.mandatory) ||
        a.areaOrder - b.areaOrder ||
        a.sortOrder - b.sortOrder ||
        a.title.localeCompare(b.title),
    )
    .map(({ areaOrder: _a, sortOrder: _s, ...r }) => r);
}

/** The score card result the decision must follow. */
export function scorecardOutcome(
  reasons: DecisionReason[],
  total: number | null,
  pass: number,
  conditional: number,
): PassStatus {
  return passStatusFor(
    Number(total ?? 0),
    reasons.some((r) => r.mandatory),
    pass,
    conditional,
  ).status;
}

export function groupByArea(
  reasons: DecisionReason[],
): { area: string; items: DecisionReason[] }[] {
  const map = new Map<string, DecisionReason[]>();
  for (const r of reasons) map.set(r.area, [...(map.get(r.area) ?? []), r]);
  return [...map.entries()].map(([area, items]) => ({ area, items }));
}

const pct = (n: number) => `${Math.round(n * 100) / 100}%`;

/** Plain-language reason text — same wording the database stores as rejection_reason. */
export function decisionSummary(
  reasons: DecisionReason[],
  outcome: PassStatus,
  total: number | null,
  pass: number,
  conditional: number,
): string {
  const t = Number(total ?? 0);
  const mand = reasons
    .filter((r) => r.mandatory)
    .map((r) => `${r.title} (${SUMMARY_LABEL[r.reason]})`)
    .join("; ");
  const other = reasons
    .filter((r) => !r.mandatory)
    .map(
      (r) => `${r.area}: ${r.title} (${r.reason === "not_answered" ? "not checked" : "not met"})`,
    )
    .join("; ");
  const parts: string[] = [];
  if (outcome === "reject") {
    parts.push(`Score card result: Reject (${pct(t)}).`);
    if (mand) parts.push(`Mandatory items missing (automatic reject): ${mand}.`);
    if (t < conditional)
      parts.push(
        `Score is below the ${Math.round(conditional)}% needed for conditional accreditation.`,
      );
    if (other) parts.push(`Items not met: ${other}.`);
  } else if (outcome === "conditional") {
    parts.push(
      `Score card result: Conditional (${pct(t)}, below the ${Math.round(pass)}% needed for full accreditation).`,
    );
    if (other) parts.push(`Conditions — fix these items: ${other}.`);
  } else {
    parts.push(`Score card result: Accredit (${pct(t)}).`);
  }
  return parts.join(" ");
}

/**
 * Whether a decision can still be recorded, and whether an earlier approval now disagrees with the score card.
 * Accredited, rejected and expired applications are never re-decided from the approval screens: an earlier
 * approval stays in place (shown as a warning) until an authorised review — a new accreditation — changes it.
 */
export function decisionAvailability(
  status: string,
  liveOutcome: PassStatus,
): { canDecide: boolean; mismatch: boolean } {
  const closed = status === "accredited" || status === "rejected" || status === "expired";
  return { canDecide: !closed, mismatch: status === "accredited" && liveOutcome !== "accredit" };
}
