import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, CheckCircle2, ShieldAlert, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchEvidence, evidenceQueryKey } from "@/components/accreditation-evidence";
import type { AreaResult, PassStatus } from "@/lib/accreditation-scoring";
import {
  DECISION_REASON_LABEL,
  decisionAvailability,
  decisionReasonsFromChecklist,
  decisionSummary,
  groupByArea,
  scorecardOutcome,
  type DecisionReason,
} from "@/lib/accreditation-decision";

export type DecisionReasonsData = {
  outcome: PassStatus;
  reasons: DecisionReason[];
  /** true = the list captured when the decision was made; false = live from the current checklist. */
  onRecord: boolean;
  total: number;
  pass: number;
  conditional: number;
  summary: string;
  /** Application status (draft, submitted, accredited, rejected…). */
  status: string;
  /** Still open for a decision — accredited/rejected/expired applications are never re-decided from here. */
  canDecide: boolean;
  /** Accredited earlier, but the current score card no longer supports full accreditation (e.g. certificate files now missing). */
  mismatch: boolean;
};

type AppRow = {
  status: string;
  total_score: number | null;
  pass_status: PassStatus | null;
  section_scores: AreaResult[] | null;
  decision_reasons: DecisionReason[] | null;
  accreditation_scorecards: { pass_threshold: number; conditional_threshold: number } | null;
};

export function decisionReasonsQueryKey(applicationId: string) {
  return ["accreditation_decision_reasons", applicationId] as const;
}

/** Score-card reasons for one application: the snapshot on record once decided, otherwise live from the checklist. */
export function useDecisionReasons(applicationId: string) {
  const evidenceQ = useQuery({
    queryKey: evidenceQueryKey(applicationId),
    queryFn: () => fetchEvidence(applicationId),
  });
  const q = useQuery({
    queryKey: [...decisionReasonsQueryKey(applicationId), evidenceQ.dataUpdatedAt],
    enabled: evidenceQ.isSuccess,
    refetchOnMount: "always",
    queryFn: async (): Promise<DecisionReasonsData> => {
      const [appRes, itemsRes, stdRes] = await Promise.all([
        supabase
          .from("accreditation_applications")
          .select(
            "status, total_score, pass_status, section_scores, decision_reasons, accreditation_scorecards(pass_threshold, conditional_threshold)",
          )
          .eq("id", applicationId)
          .single(),
        supabase
          .from("accreditation_checklist_items")
          .select(
            "requirement_id, status, requirement:accreditation_requirements(id, code, title, category, is_mandatory, sort_order, standard_code, university_id, active)",
          )
          .eq("application_id", applicationId),
        supabase
          .from("accreditation_requirements")
          .select(
            "id, code, title, category, is_mandatory, sort_order, standard_code, university_id, active",
          )
          .eq("active", true)
          .is("university_id", null)
          .not("standard_code", "is", null),
      ]);
      if (appRes.error) throw appRes.error;
      if (itemsRes.error) throw itemsRes.error;
      if (stdRes.error) throw stdRes.error;
      const app = appRes.data as unknown as AppRow;
      const pass = Number(app.accreditation_scorecards?.pass_threshold ?? 80);
      const conditional = Number(app.accreditation_scorecards?.conditional_threshold ?? 60);
      const total = Number(app.total_score ?? 0);
      const decided = app.status === "rejected" || app.status === "accredited";

      if (decided && Array.isArray(app.decision_reasons)) {
        const reasons = app.decision_reasons;
        const outcome: PassStatus =
          app.status === "rejected" ? "reject" : reasons.length > 0 ? "conditional" : "accredit";
        return {
          outcome,
          reasons,
          onRecord: true,
          total,
          pass,
          conditional,
          summary: decisionSummary(reasons, outcome, total, pass, conditional),
          status: app.status,
          canDecide: false,
          mismatch: false,
        };
      }

      type ItemRow = {
        requirement_id: string;
        status: string;
        requirement: Parameters<typeof decisionReasonsFromChecklist>[1][number] | null;
      };
      const items = (itemsRes.data ?? []) as unknown as ItemRow[];
      const reqs = new Map<string, Parameters<typeof decisionReasonsFromChecklist>[1][number]>();
      for (const i of items) if (i.requirement) reqs.set(i.requirement.id, i.requirement);
      for (const r of stdRes.data ?? []) if (!reqs.has(r.id)) reqs.set(r.id, r);
      const areas = app.section_scores ?? [];
      const evidence = new Map<string, number>();
      for (const d of evidenceQ.data ?? [])
        if (d.requirement_id)
          evidence.set(d.requirement_id, (evidence.get(d.requirement_id) ?? 0) + 1);

      const reasons = decisionReasonsFromChecklist(
        items,
        [...reqs.values()],
        (id) => evidence.get(id) ?? 0,
        (category) => {
          const idx = areas.findIndex((a) => a.code === category);
          return idx >= 0
            ? { label: areas[idx].name, order: idx }
            : { label: category, order: 100 };
        },
      );
      const outcome = scorecardOutcome(reasons, total, pass, conditional);
      return {
        outcome,
        reasons,
        onRecord: false,
        total,
        pass,
        conditional,
        summary: decisionSummary(reasons, outcome, total, pass, conditional),
        status: app.status,
        ...decisionAvailability(app.status, outcome),
      };
    },
  });
  return {
    data: q.data,
    isLoading: q.isLoading || evidenceQ.isLoading,
    error: q.error ?? evidenceQ.error,
  };
}

const OUTCOME_META: Record<PassStatus, { label: string; cls: string; Icon: typeof CheckCircle2 }> =
  {
    accredit: {
      label: "Accredit",
      cls: "border-success-soft bg-success-soft/40",
      Icon: CheckCircle2,
    },
    conditional: {
      label: "Conditional accreditation",
      cls: "border-warning-soft bg-warning-soft/60",
      Icon: AlertTriangle,
    },
    reject: { label: "Reject", cls: "border-destructive/40 bg-destructive-soft/50", Icon: XCircle },
  };

/** The score card result and, for Reject or Conditional, every checklist item behind it. */
export function DecisionReasonsPanel({
  data,
  isLoading,
  onOpenChecklist,
}: {
  data: DecisionReasonsData | undefined;
  isLoading?: boolean;
  onOpenChecklist?: (requirementId: string) => void;
}) {
  if (isLoading || !data) return <Skeleton className="h-32 w-full" />;
  if (data.mismatch) return <MismatchWarning data={data} onOpenChecklist={onOpenChecklist} />;
  const meta = OUTCOME_META[data.outcome];
  const mandatory = data.reasons.filter((r) => r.mandatory);
  const others = data.reasons.filter((r) => !r.mandatory);
  const heading =
    data.outcome === "reject"
      ? `Reasons for rejection — ${data.reasons.length} score card item${data.reasons.length === 1 ? "" : "s"}`
      : data.outcome === "conditional"
        ? `Conditions — ${data.reasons.length} score card item${data.reasons.length === 1 ? "" : "s"} to fix`
        : "No items holding back accreditation";

  return (
    <div className={`rounded-lg border p-4 ${meta.cls}`} data-testid="decision-reasons">
      <div className="flex items-start gap-3">
        <meta.Icon
          className={`mt-0.5 h-5 w-5 shrink-0 ${data.outcome === "accredit" ? "text-success-ink" : data.outcome === "conditional" ? "text-warning" : "text-destructive"}`}
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            Score card result: {meta.label} ({data.total.toFixed(2).replace(/\.00$/, "")}%)
          </p>
          <p className="text-xs text-muted-foreground">
            Accredit ≥ {data.pass}% · Conditional {data.conditional}–{data.pass}% · Reject below{" "}
            {data.conditional}% or any mandatory item missing.
            {data.onRecord
              ? " Recorded when the decision was made."
              : " Taken live from the checklist — it updates as answers change."}
          </p>

          {data.outcome !== "accredit" && (
            <>
              <p className="mt-3 text-sm font-semibold">{heading}</p>
              {data.outcome === "reject" && (
                <p className="text-xs text-muted-foreground">
                  {mandatory.length > 0 &&
                    `${mandatory.length} mandatory item${mandatory.length === 1 ? "" : "s"} missing — automatic reject. `}
                  {data.total < data.conditional &&
                    `Score below the ${data.conditional}% needed for conditional accreditation.`}
                </p>
              )}

              {mandatory.length > 0 && (
                <div className="mt-2">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
                    <ShieldAlert className="h-3.5 w-3.5" /> Mandatory certificates
                  </p>
                  <ReasonList items={mandatory} onOpenChecklist={onOpenChecklist} />
                </div>
              )}
              {groupByArea(others).map((g) => (
                <div key={g.area} className="mt-2">
                  <p className="text-xs font-semibold">{g.area}</p>
                  <ReasonList items={g.items} onOpenChecklist={onOpenChecklist} />
                </div>
              ))}
              {data.reasons.length === 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  No individual items recorded — the checklist has no answers yet.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Previously accredited, but today's score card disagrees: a warning only — the status stays until an authorised review. */
function MismatchWarning({
  data,
  onOpenChecklist,
}: {
  data: DecisionReasonsData;
  onOpenChecklist?: (requirementId: string) => void;
}) {
  const mandatory = data.reasons.filter((r) => r.mandatory);
  const others = data.reasons.filter((r) => !r.mandatory);
  return (
    <div
      className="rounded-lg border border-warning-soft bg-warning-soft/60 p-4"
      data-testid="decision-reasons"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Accredited — score card mismatch</p>
          <p className="text-xs text-muted-foreground">
            This residence was approved earlier and stays accredited. Today's score card would show{" "}
            {data.outcome === "reject" ? "Reject" : "Conditional"} (
            {data.total.toFixed(2).replace(/\.00$/, "")}%) because of the items below. Its status
            only changes through an authorised review — resolve these items before renewal.
          </p>
          {mandatory.length > 0 && (
            <div className="mt-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-warning">
                <ShieldAlert className="h-3.5 w-3.5" /> Certificates missing ({mandatory.length})
              </p>
              <ReasonList items={mandatory} onOpenChecklist={onOpenChecklist} />
            </div>
          )}
          {groupByArea(others).map((g) => (
            <div key={g.area} className="mt-2">
              <p className="text-xs font-semibold">{g.area}</p>
              <ReasonList items={g.items} onOpenChecklist={onOpenChecklist} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ReasonList({
  items,
  onOpenChecklist,
}: {
  items: DecisionReason[];
  onOpenChecklist?: (requirementId: string) => void;
}) {
  return (
    <ul className="mt-1 space-y-1">
      {items.map((r) => (
        <li key={r.requirement_id} className="flex flex-wrap items-center gap-2 text-xs">
          {onOpenChecklist ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 text-left underline-offset-2 hover:underline"
              onClick={() => onOpenChecklist(r.requirement_id)}
            >
              {r.code ? <span className="text-muted-foreground">{r.code}</span> : null} {r.title}{" "}
              <ArrowRight className="h-3 w-3" />
            </button>
          ) : (
            <span>
              {r.code ? <span className="text-muted-foreground">{r.code} </span> : null}
              {r.title}
            </span>
          )}
          <Badge variant="outline" className="text-[10px]">
            {DECISION_REASON_LABEL[r.reason]}
          </Badge>
        </li>
      ))}
    </ul>
  );
}
