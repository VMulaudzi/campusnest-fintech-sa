import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  Printer,
  Download,
  Loader2,
  Star,
  ClipboardList,
  Paperclip,
  Lock,
  ArrowRight,
} from "lucide-react";
import { toast } from "sonner";
import { downloadScorecardPdfForApp } from "@/lib/scorecard-pdf";
import { fetchEvidence, evidenceQueryKey } from "@/components/accreditation-evidence";
import { statusLabel, type AnswerType, type ItemStatus } from "@/lib/accreditation-ratios";
import { ITEM_RESULT, type AreaResult } from "@/lib/accreditation-scoring";
import { categoryLabel } from "@/lib/accreditation-breakdown";

type ScoredApp = {
  id: string;
  total_score: number | null;
  section_scores: AreaResult[] | null;
  pass_status: "accredit" | "conditional" | "reject" | null;
  has_critical_failure: boolean;
  star_rating: number | null;
  score_computed_at: string | null;
  reference: string | null;
  assessor_name: string | null;
  student_count: number | null;
  accreditation_scorecards?: {
    name: string;
    version: string;
    pass_threshold: number;
    conditional_threshold: number;
  } | null;
};
type Req = {
  id: string;
  code: string | null;
  title: string;
  category: string;
  is_mandatory: boolean;
  answer_type: string | null;
  unit_label: string | null;
  sort_order: number | null;
};
type Item = {
  id: string;
  requirement_id: string;
  status: ItemStatus;
  provided_value: number | null;
  evidence_note: string | null;
  requirement: Req | null;
};

const statusMeta = {
  accredit: {
    label: "Accredit",
    cls: "bg-success-soft text-success-ink border-success-soft",
    Icon: CheckCircle2,
  },
  conditional: {
    label: "Conditional pass",
    cls: "bg-warning-soft text-warning border-warning-soft",
    Icon: AlertTriangle,
  },
  reject: {
    label: "Reject",
    cls: "bg-destructive-soft text-destructive-soft-foreground border-destructive/40",
    Icon: XCircle,
  },
} as const;

const resultCls: Record<ItemStatus, string> = {
  compliant: "text-success-ink",
  non_compliant: "text-destructive",
  pending: "text-warning",
  not_applicable: "text-muted-foreground",
};

/** Read-only score card. Every figure comes from the inspection checklist — change answers on the Checklist tab. */
export function ScorecardTab({
  applicationId,
  onOpenChecklist,
}: {
  applicationId: string;
  onOpenChecklist?: (requirementId?: string) => void;
}) {
  const qc = useQueryClient();

  const appQ = useQuery({
    queryKey: ["scored_app", applicationId],
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_applications")
        .select(
          "id, total_score, section_scores, pass_status, has_critical_failure, star_rating, score_computed_at, reference, assessor_name, student_count, accreditation_scorecards(name, version, pass_threshold, conditional_threshold)",
        )
        .eq("id", applicationId)
        .single();
      if (error) throw error;
      return data as unknown as ScoredApp;
    },
  });

  const itemsQ = useQuery({
    queryKey: ["scorecard_items", applicationId],
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_checklist_items")
        .select(
          "id, requirement_id, status, provided_value, evidence_note, requirement:accreditation_requirements(id, code, title, category, is_mandatory, answer_type, unit_label, sort_order)",
        )
        .eq("application_id", applicationId);
      if (error) throw error;
      return (data ?? []) as unknown as Item[];
    },
  });

  const evidenceQ = useQuery({
    queryKey: evidenceQueryKey(applicationId),
    queryFn: () => fetchEvidence(applicationId),
  });

  if (appQ.isLoading || itemsQ.isLoading) return <Skeleton className="h-96 w-full" />;
  if (!appQ.data)
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        This accreditation could not be loaded.
      </Card>
    );

  const app = appQ.data;
  const items = itemsQ.data ?? [];
  const evidenceCount = new Map<string, number>();
  for (const d of evidenceQ.data ?? [])
    if (d.requirement_id)
      evidenceCount.set(d.requirement_id, (evidenceCount.get(d.requirement_id) ?? 0) + 1);

  const areas = app.section_scores ?? [];
  const byArea = new Map<string, Item[]>();
  for (const i of items) {
    const c = i.requirement?.category ?? "Other";
    byArea.set(c, [...(byArea.get(c) ?? []), i]);
  }
  for (const list of byArea.values())
    list.sort((a, b) => (a.requirement?.sort_order ?? 0) - (b.requirement?.sort_order ?? 0));

  const answered = items.filter((i) => i.status !== "pending").length;
  const missingMandatory = items.filter(
    (i) =>
      i.requirement?.is_mandatory &&
      (i.status !== "compliant" || !evidenceCount.get(i.requirement_id)),
  );

  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-start justify-between gap-3 border-primary/30 bg-primary/5 p-4 shadow-soft">
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <p className="text-sm font-semibold">Filled automatically from the Checklist</p>
            <p className="text-xs text-muted-foreground">
              The score card can't be edited. Each checklist item that is Met earns its point; N/A
              items are left out; Pending items earn nothing until answered. To change a result,
              update the answer on the Checklist.
            </p>
          </div>
        </div>
        {onOpenChecklist && (
          <Button size="sm" variant="outline" onClick={() => onOpenChecklist()}>
            <ClipboardList className="mr-1 h-4 w-4" /> Open checklist
          </Button>
        )}
      </Card>

      <ScoreSummary
        app={app}
        answered={answered}
        total={items.length}
        missing={missingMandatory}
        onOpenChecklist={onOpenChecklist}
      />

      <AreaBreakdown areas={areas} />

      {areas.map((area) => {
        const list = byArea.get(area.code) ?? [];
        if (list.length === 0) return null;
        const gate = !!area.is_mandatory;
        return (
          <Card
            key={area.code}
            className={`overflow-hidden shadow-soft ${gate ? "border-warning-soft" : ""}`}
          >
            <div
              className={`flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 ${gate ? "bg-warning-soft" : "bg-muted/40"}`}
            >
              <div>
                <div className="text-sm font-semibold">
                  {categoryLabel(area.name)}{" "}
                  {gate ? (
                    <Badge variant="destructive" className="ml-2 text-[10px]">
                      Pass / fail
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="ml-2 text-[10px]">
                      Weight {Number(area.weight)}%
                    </Badge>
                  )}
                </div>
                {gate && (
                  <p className="mt-0.5 text-xs text-warning">
                    Every certificate must be Met with a photo or document. One missing = automatic
                    reject.
                  </p>
                )}
              </div>
              {!gate && (
                <div className="text-right">
                  <p className="font-serif text-lg font-semibold">
                    {Number(area.percent).toFixed(1)}%
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {area.scored} of {area.max} items met
                  </p>
                </div>
              )}
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-24">Code</TableHead>
                    <TableHead>Checklist item</TableHead>
                    <TableHead className="w-40">Result</TableHead>
                    <TableHead className="w-20 text-right">Points</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((i) => {
                    const r = i.requirement;
                    if (!r) return null;
                    const type = (r.answer_type ?? "status") as AnswerType;
                    const res = ITEM_RESULT[i.status];
                    const docs = evidenceCount.get(r.id) ?? 0;
                    const flagged =
                      i.status === "non_compliant" ||
                      (r.is_mandatory && (i.status !== "compliant" || docs === 0));
                    const answer = statusLabel(type, i.status);
                    const value =
                      i.provided_value != null && i.status !== "not_applicable"
                        ? `${i.provided_value}${type === "wifi_points" ? " Mbps (slowest point)" : type === "minimum" ? ` ${r.unit_label ?? ""}` : " provided"}`
                        : null;
                    return (
                      <TableRow
                        key={i.id}
                        className={flagged ? "bg-destructive-soft/50" : undefined}
                      >
                        <TableCell className="align-top font-mono text-xs">
                          {r.code ?? "—"}
                        </TableCell>
                        <TableCell className="align-top">
                          <button
                            type="button"
                            className="text-left font-medium hover:underline disabled:no-underline"
                            disabled={!onOpenChecklist}
                            onClick={() => onOpenChecklist?.(r.id)}
                          >
                            {r.title}
                          </button>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {r.is_mandatory && (
                              <Badge variant="destructive" className="text-[10px]">
                                Mandatory
                              </Badge>
                            )}
                            {docs > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground">
                                <Paperclip className="h-3 w-3" />
                                {docs} evidence
                              </span>
                            )}
                            {r.is_mandatory && docs === 0 && (
                              <span className="text-[11px] text-destructive">
                                No evidence attached
                              </span>
                            )}
                          </div>
                          {i.evidence_note && (
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {i.evidence_note}
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          <p className={`text-sm font-medium ${resultCls[i.status]}`}>
                            {res.label}
                          </p>
                          {answer !== res.label && (
                            <p className="text-xs text-muted-foreground">Checklist: {answer}</p>
                          )}
                          {value && <p className="text-xs text-muted-foreground">{value}</p>}
                        </TableCell>
                        <TableCell className="align-top text-right font-mono text-xs">
                          {gate
                            ? i.status === "compliant" && docs > 0
                              ? "Pass"
                              : "Fail"
                            : res.points}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </Card>
        );
      })}

      <Card className="p-4 shadow-soft">
        <Label className="text-xs" htmlFor="inspector-name">
          Inspector name
        </Label>
        <Input
          id="inspector-name"
          className="mt-1 max-w-xs"
          defaultValue={app.assessor_name ?? ""}
          placeholder="Full name of inspector"
          onBlur={async (e) => {
            const v = e.currentTarget.value || null;
            if (v === (app.assessor_name ?? null)) return;
            const { error } = await supabase
              .from("accreditation_applications")
              .update({ assessor_name: v } as never)
              .eq("id", applicationId);
            if (error) toast.error(error.message);
            else qc.invalidateQueries({ queryKey: ["scored_app", applicationId] });
          }}
        />
      </Card>
    </div>
  );
}

function StarRatingRow({
  rating,
  passStatus,
}: {
  rating: number | null;
  passStatus: ScoredApp["pass_status"];
}) {
  const stars = Math.min(rating ?? 0, 3);
  const rejected = passStatus === "reject";
  const labels: Record<number, string> = { 3: "Excellent", 2: "Good", 1: "Basic" };
  return (
    <div className="mt-2 flex items-center gap-2" aria-label={`Star rating ${stars} of 3`}>
      <div className="flex" role="img" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <Star
            key={i}
            className={`h-5 w-5 ${!rejected && i <= stars ? "fill-warning text-warning" : "text-muted-foreground/30"}`}
          />
        ))}
      </div>
      <span className="text-xs text-muted-foreground">
        {rejected
          ? "Unrated — accreditation rejected"
          : stars > 0
            ? `${stars} of 3 stars · ${labels[stars]}`
            : "Not yet rated"}
      </span>
    </div>
  );
}

function ScoreSummary({
  app,
  answered,
  total,
  missing,
  onOpenChecklist,
}: {
  app: ScoredApp;
  answered: number;
  total: number;
  missing: Item[];
  onOpenChecklist?: (requirementId?: string) => void;
}) {
  const score = Number(app.total_score ?? 0);
  const passT = Number(app.accreditation_scorecards?.pass_threshold ?? 80);
  const condT = Number(app.accreditation_scorecards?.conditional_threshold ?? 60);
  const status = app.pass_status ? statusMeta[app.pass_status] : null;
  const progress = total === 0 ? 0 : Math.round((answered / total) * 100);
  const [downloading, setDownloading] = useState(false);

  return (
    <Card className="overflow-hidden shadow-soft">
      <div className="grid gap-4 p-5 md:grid-cols-4">
        <div className="md:col-span-2">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">
            Accreditation score card
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-3">
            <p className="font-serif text-4xl font-semibold">{score.toFixed(1)}%</p>
            {status && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${status.cls}`}
              >
                <status.Icon className="h-3.5 w-3.5" /> {status.label}
              </span>
            )}
          </div>
          <StarRatingRow rating={app.star_rating} passStatus={app.pass_status} />
          <p className="mt-1 text-xs text-muted-foreground">
            Accredit ≥ {passT}% · Conditional {condT}–{passT}% · Reject below {condT}%
            {app.score_computed_at &&
              ` · Updated ${new Date(app.score_computed_at).toLocaleString()}`}
          </p>
          {app.has_critical_failure && missing.length > 0 && (
            <div className="mt-3 rounded-md border border-destructive/40 bg-destructive-soft p-3 text-xs text-destructive-soft-foreground">
              <p className="flex items-center gap-1.5 font-semibold">
                <ShieldAlert className="h-4 w-4" /> Automatic reject — {missing.length} mandatory
                item{missing.length === 1 ? "" : "s"} not met
              </p>
              <ul className="mt-1.5 space-y-1">
                {missing.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 underline-offset-2 hover:underline"
                      onClick={() => onOpenChecklist?.(m.requirement_id)}
                    >
                      {m.requirement?.title} <ArrowRight className="h-3 w-3" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="md:col-span-2">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">Checklist completed</p>
            <p className="text-xs font-medium">
              {answered} of {total} items answered
            </p>
          </div>
          <Progress value={progress} className="mt-2" />
          {answered < total && (
            <p className="mt-2 text-xs text-warning">
              {total - answered} item{total - answered === 1 ? " is" : "s are"} still Pending — the
              score rises as they are answered.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={downloading}
              onClick={async () => {
                setDownloading(true);
                try {
                  await downloadScorecardPdfForApp(app.id);
                  toast.success("Score card PDF downloaded");
                } catch (e) {
                  toast.error((e as Error).message || "Could not create the PDF");
                } finally {
                  setDownloading(false);
                }
              }}
            >
              {downloading ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <Download className="mr-1 h-4 w-4" />
              )}
              Download PDF report
            </Button>
            <Button size="sm" variant="outline" onClick={() => window.print()}>
              <Printer className="mr-1 h-4 w-4" /> Print
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

function AreaBreakdown({ areas }: { areas: AreaResult[] }) {
  const scored = areas.filter((a) => !a.is_mandatory && Number(a.weight) > 0 && a.max > 0);
  const wTotal = scored.reduce((n, a) => n + Number(a.weight), 0);
  return (
    <Card className="overflow-hidden shadow-soft">
      <div className="border-b border-border bg-muted/40 px-4 py-2 text-sm font-semibold">
        Score by checklist area
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Area</TableHead>
              <TableHead className="w-24 text-right">Weight</TableHead>
              <TableHead className="w-28 text-right">Items met</TableHead>
              <TableHead className="w-24 text-right">Percent</TableHead>
              <TableHead className="w-32 text-right">Adds to score</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {areas.map((a) => {
              const counts = !a.is_mandatory && Number(a.weight) > 0 && a.max > 0;
              const contribution =
                counts && wTotal > 0 ? (Number(a.percent) * Number(a.weight)) / wTotal : null;
              return (
                <TableRow key={a.code}>
                  <TableCell className="font-medium">{categoryLabel(a.name)}</TableCell>
                  <TableCell className="text-right">
                    {a.is_mandatory ? "Pass / fail" : `${Number(a.weight)}%`}
                  </TableCell>
                  <TableCell className="text-right">
                    {a.scored} / {a.max}
                  </TableCell>
                  <TableCell className="text-right">{Number(a.percent).toFixed(1)}%</TableCell>
                  <TableCell className="text-right font-medium">
                    {contribution === null ? "—" : contribution.toFixed(2)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
