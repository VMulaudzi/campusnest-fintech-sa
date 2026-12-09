import { useState } from "react";
import {
  formatRatio,
  ratioOutcome,
  statusLabel,
  type AnswerType,
  type ItemStatus,
} from "@/lib/accreditation-ratios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Download, Eye, Loader2, XCircle } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useDocumentPreview } from "@/components/document-preview-dialog";
import { downloadScorecardPdfForApp } from "@/lib/scorecard-pdf";
import type { AreaResult } from "@/lib/accreditation-scoring";
import { categoryLabel } from "@/lib/accreditation-breakdown";
import {
  DecisionReasonsPanel,
  useDecisionReasons,
} from "@/components/accreditation-decision-reasons";

type App = {
  id: string;
  accommodation_id: string;
  reference: string | null;
  status: string;
  total_score: number | null;
  pass_status: string | null;
  has_critical_failure: boolean | null;
  scorecard_id: string | null;
  supervisor_decision: string | null;
  supervisor_notes: string | null;
  supervisor_decided_at: string | null;
  valid_from: string | null;
  valid_until: string | null;
  created_at: string;
  accommodations: { name: string; address: string | null } | null;
};
const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-ZA") : "—");
const passLabel = (s: string | null) =>
  s === "accredit"
    ? "Accredit"
    : s === "conditional"
      ? "Conditional"
      : s === "reject"
        ? "Not met"
        : "Not scored";

/** University approval tab: every accreditation report for linked residences, with the full report and a decision. */
export function UniversityAccreditationApprovals({ accIds }: { accIds: string[] }) {
  const [open, setOpen] = useState<App | null>(null);
  const [filter, setFilter] = useState<"pending" | "decided" | "all">("pending");
  const q = useQuery({
    queryKey: ["up-accreditation-apps", accIds],
    enabled: accIds.length > 0,
    queryFn: async (): Promise<App[]> => {
      const { data, error } = await supabase
        .from("accreditation_applications")
        .select(
          "id, accommodation_id, reference, status, total_score, pass_status, has_critical_failure, scorecard_id, supervisor_decision, supervisor_notes, supervisor_decided_at, valid_from, valid_until, created_at, accommodations(name, address)",
        )
        .in("accommodation_id", accIds)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as App[];
    },
  });
  const rows = (q.data ?? []).filter((a) =>
    filter === "all"
      ? true
      : filter === "pending"
        ? !a.supervisor_decision
        : !!a.supervisor_decision,
  );
  const pendingCount = (q.data ?? []).filter((a) => !a.supervisor_decision).length;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Accreditation approvals</CardTitle>
        <CardDescription>
          Open each residence's full accreditation report — its score card, every checklist item,
          compulsory document and inspection — then approve or decline it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["pending", `Awaiting approval (${pendingCount})`],
              ["decided", "Decided"],
              ["all", "All"],
            ] as const
          ).map(([k, l]) => (
            <Button
              key={k}
              size="sm"
              variant={filter === k ? "default" : "outline"}
              onClick={() => setFilter(k)}
            >
              {l}
            </Button>
          ))}
        </div>
        {q.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No accreditation reports here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Residence</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>Decision</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">{a.accommodations?.name ?? "—"}</TableCell>
                    <TableCell>{a.reference ?? "—"}</TableCell>
                    <TableCell>{a.total_score ?? 0}%</TableCell>
                    <TableCell>
                      <Badge variant={a.pass_status === "accredit" ? "default" : "secondary"}>
                        {passLabel(a.pass_status)}
                      </Badge>
                      {a.has_critical_failure ? (
                        <Badge variant="destructive" className="ml-1">
                          Critical failure
                        </Badge>
                      ) : null}
                    </TableCell>
                    <TableCell className="capitalize">
                      {a.supervisor_decision
                        ? `${a.supervisor_decision} · ${fmt(a.supervisor_decided_at)}`
                        : "Pending"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" onClick={() => setOpen(a)}>
                        <Eye className="mr-1 h-4 w-4" />
                        Full report
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
      {open ? <ReportDialog app={open} onClose={() => setOpen(null)} /> : null}
    </Card>
  );
}

function ReportDialog({ app, onClose }: { app: App; onClose: () => void }) {
  const qc = useQueryClient();
  const { preview, previewDialog } = useDocumentPreview();
  const [notes, setNotes] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const reasons = useDecisionReasons(app.id);
  const outcome = reasons.data?.canDecide ? reasons.data.outcome : null;

  const report = useQuery({
    queryKey: ["up-acc-report", app.id],
    queryFn: async () => {
      const [scored, checklist, docs, insp] = await Promise.all([
        supabase
          .from("accreditation_applications")
          .select("section_scores, student_count")
          .eq("id", app.id)
          .maybeSingle(),
        supabase
          .from("accreditation_checklist_items")
          .select(
            "id, status, evidence_note, provided_value, requirement:accreditation_requirements(code, title, category, requires_document, sort_order, is_mandatory, answer_type, ratio_students_per_unit, min_value, unit_label)",
          )
          .eq("application_id", app.id),
        supabase
          .from("accreditation_documents")
          .select("id, title, doc_type, storage_path, file_url, expires_on, created_at")
          .or(`application_id.eq.${app.id},accommodation_id.eq.${app.accommodation_id}`),
        supabase
          .from("accreditation_inspections")
          .select("id, scheduled_on, inspector_name, outcome, findings, follow_up_on")
          .eq("application_id", app.id)
          .order("scheduled_on"),
      ]);
      const scoredRow = scored.data as {
        section_scores: AreaResult[] | null;
        student_count: number | null;
      } | null;
      return {
        areas: scoredRow?.section_scores ?? [],
        checklist: (checklist.data ?? []) as unknown as {
          id: string;
          status: string;
          evidence_note: string | null;
          provided_value: number | null;
          requirement: {
            code: string;
            title: string;
            category: string;
            requires_document: boolean;
            sort_order: number;
            is_mandatory: boolean;
            answer_type: string;
            ratio_students_per_unit: number | null;
            min_value: number | null;
            unit_label: string | null;
          } | null;
        }[],
        studentCount: scoredRow?.student_count ?? null,
        docs: (docs.data ?? []) as {
          id: string;
          title: string;
          doc_type: string | null;
          storage_path: string | null;
          file_url: string | null;
          expires_on: string | null;
          created_at: string;
        }[],
        inspections: (insp.data ?? []) as {
          id: string;
          scheduled_on: string | null;
          inspector_name: string | null;
          outcome: string;
          findings: string | null;
          follow_up_on: string | null;
        }[],
      };
    },
  });

  const decide = useMutation({
    mutationFn: async (decision: "approved" | "rejected") => {
      if (!outcome) throw new Error("The score card is still loading.");
      if (decision === "rejected" && outcome !== "reject")
        throw new Error(
          "The score card doesn't reject this residence — a decline must come from score card items that are not met.",
        );
      if (decision === "approved" && outcome === "reject")
        throw new Error("The score card rejects this residence — it can't be approved.");
      const { data: u } = await supabase.auth.getUser();
      const patch: Record<string, unknown> = {
        supervisor_decision: decision,
        supervisor_notes: notes.trim() || null,
        supervisor_decided_at: new Date().toISOString(),
        supervisor_user_id: u.user?.id ?? null,
      };
      if (decision === "approved") {
        const until = new Date();
        until.setFullYear(until.getFullYear() + 1);
        Object.assign(patch, {
          status: "accredited",
          valid_from: new Date().toISOString().slice(0, 10),
          valid_until: until.toISOString().slice(0, 10),
        });
      } else Object.assign(patch, { status: "rejected" });
      const { error } = await supabase
        .from("accreditation_applications")
        .update(patch as never)
        .eq("id", app.id);
      if (error) throw error;
    },
    onSuccess: (_d, decision) => {
      toast.success(
        decision === "approved"
          ? outcome === "conditional"
            ? "Conditionally accredited — conditions recorded from the score card."
            : "Report approved — residence accredited."
          : "Report declined — reasons recorded from the score card.",
      );
      void qc.invalidateQueries({ queryKey: ["up-accreditation-apps"] });
      void qc.invalidateQueries({ queryKey: ["accreditation_decision_reasons", app.id] });
      onClose();
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not save the decision."),
  });

  const r = report.data;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {app.accommodations?.name ?? "Residence"} — accreditation report
          </DialogTitle>
          <DialogDescription>
            {app.reference ? `Ref ${app.reference} · ` : ""}Overall score {app.total_score ?? 0}% ·{" "}
            {passLabel(app.pass_status)}
            {app.accommodations?.address ? ` · ${app.accommodations.address}` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="outline"
            disabled={pdfBusy}
            onClick={async () => {
              setPdfBusy(true);
              try {
                await downloadScorecardPdfForApp(app.id);
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setPdfBusy(false);
              }
            }}
          >
            {pdfBusy ? (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-1 h-4 w-4" />
            )}
            Download PDF
          </Button>
        </div>

        {report.isLoading || !r ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <div className="space-y-6 text-sm">
            <section className="space-y-2">
              <h3 className="font-semibold">Score card (calculated from the checklist below)</h3>
              {r.areas.length === 0 ? (
                <p className="text-muted-foreground">No checklist answers yet.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Area</TableHead>
                      <TableHead className="text-right">Weight</TableHead>
                      <TableHead className="text-right">Items met</TableHead>
                      <TableHead className="text-right">Percent</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {r.areas.map((a) => (
                      <TableRow key={a.code}>
                        <TableCell className="font-medium">{categoryLabel(a.name)}</TableCell>
                        <TableCell className="text-right">
                          {a.is_mandatory ? "Pass / fail" : `${Number(a.weight)}%`}
                        </TableCell>
                        <TableCell className="text-right">
                          {a.scored} / {a.max}
                        </TableCell>
                        <TableCell className="text-right">
                          {Number(a.percent).toFixed(1)}%
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="font-semibold">Compliance checklist</h3>
              {r.studentCount !== null && (
                <p className="text-xs text-muted-foreground">
                  Students housed (used for the NSFAS ratios): {r.studentCount}
                </p>
              )}
              {r.checklist.length === 0 ? (
                <p className="text-muted-foreground">No checklist items recorded.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Requirement</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Note</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...r.checklist]
                      .sort(
                        (a, b) =>
                          (a.requirement?.sort_order ?? 0) - (b.requirement?.sort_order ?? 0),
                      )
                      .map((c) => (
                        <TableRow key={c.id}>
                          <TableCell>
                            {c.requirement?.code} {c.requirement?.title}{" "}
                            <span className="text-xs text-muted-foreground">
                              ({c.requirement?.category})
                            </span>
                            {c.requirement?.is_mandatory && (
                              <Badge variant="destructive" className="ml-1 text-[10px]">
                                Mandatory
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            {statusLabel(
                              (c.requirement?.answer_type ?? "status") as AnswerType,
                              c.status as ItemStatus,
                            )}
                            {c.requirement?.answer_type === "ratio" &&
                              c.requirement.ratio_students_per_unit &&
                              c.provided_value !== null &&
                              c.status !== "not_applicable" && (
                                <span className="block text-xs text-muted-foreground">
                                  {c.provided_value} provided ·{" "}
                                  {formatRatio(
                                    ratioOutcome(
                                      r.studentCount,
                                      c.provided_value,
                                      Number(c.requirement.ratio_students_per_unit),
                                    ).studentsPerUnit,
                                  )}{" "}
                                  (NSFAS 1 : {Number(c.requirement.ratio_students_per_unit)})
                                </span>
                              )}
                            {c.requirement?.answer_type === "minimum" &&
                              c.provided_value !== null &&
                              c.status !== "not_applicable" && (
                                <span className="block text-xs text-muted-foreground">
                                  {c.provided_value} {c.requirement.unit_label ?? ""} (minimum{" "}
                                  {Number(c.requirement.min_value)})
                                </span>
                              )}
                            {c.requirement?.answer_type === "wifi_points" &&
                              c.provided_value !== null &&
                              c.status !== "not_applicable" && (
                                <span className="block text-xs text-muted-foreground">
                                  Slowest of 4 points: {c.provided_value} Mbps (minimum{" "}
                                  {Number(c.requirement.min_value)} Mbps)
                                </span>
                              )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {c.evidence_note ?? "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="font-semibold">Compulsory documents ({r.docs.length})</h3>
              {r.docs.length === 0 ? (
                <p className="text-muted-foreground">No documents uploaded.</p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {r.docs.map((d) => (
                    <li
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-2"
                    >
                      <div>
                        <div className="font-medium">{d.title}</div>
                        <div className="text-xs text-muted-foreground">
                          {d.doc_type ?? "Document"} · uploaded {fmt(d.created_at)}
                          {d.expires_on ? ` · expires ${fmt(d.expires_on)}` : ""}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          d.storage_path
                            ? preview({
                                kind: "storage",
                                bucket: "accreditation-documents",
                                path: d.storage_path,
                              })
                            : d.file_url
                              ? preview({ kind: "url", url: d.file_url })
                              : undefined
                        }
                      >
                        <Eye className="mr-1 h-4 w-4" />
                        Open
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="font-semibold">Inspections</h3>
              {r.inspections.length === 0 ? (
                <p className="text-muted-foreground">No inspections recorded.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Inspector</TableHead>
                      <TableHead>Outcome</TableHead>
                      <TableHead>Findings</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {r.inspections.map((i) => (
                      <TableRow key={i.id}>
                        <TableCell>{fmt(i.scheduled_on)}</TableCell>
                        <TableCell>{i.inspector_name ?? "—"}</TableCell>
                        <TableCell className="capitalize">{i.outcome}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {i.findings ?? "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </section>

            <section className="space-y-2 rounded-md border p-3">
              <h3 className="font-semibold">University decision</h3>
              <DecisionReasonsPanel data={reasons.data} isLoading={reasons.isLoading} />
              {app.supervisor_decision || (reasons.data && !reasons.data.canDecide) ? (
                <p className="flex items-center gap-2">
                  {app.supervisor_decision === "approved" ||
                  (!app.supervisor_decision && app.status === "accredited") ? (
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                  ) : (
                    <XCircle className="h-4 w-4 text-destructive" />
                  )}
                  <span className="capitalize">{app.supervisor_decision ?? app.status}</span>
                  {app.supervisor_decided_at ? ` on ${fmt(app.supervisor_decided_at)}` : ""}
                  {app.supervisor_notes ? ` — ${app.supervisor_notes}` : ""}
                </p>
              ) : (
                <>
                  {app.has_critical_failure ? (
                    <p className="flex items-center gap-2 text-destructive">
                      <AlertTriangle className="h-4 w-4" /> This report has a critical failure.
                    </p>
                  ) : null}
                  <Textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Additional notes (optional) — the reasons above are recorded from the score card automatically"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    {outcome && outcome !== "reject" && (
                      <Button disabled={decide.isPending} onClick={() => decide.mutate("approved")}>
                        <CheckCircle2 className="mr-1 h-4 w-4" />
                        {outcome === "conditional" ? "Approve conditionally" : "Approve"}
                      </Button>
                    )}
                    {outcome === "reject" && (
                      <Button
                        variant="destructive"
                        disabled={decide.isPending}
                        onClick={() => decide.mutate("rejected")}
                      >
                        <XCircle className="mr-1 h-4 w-4" />
                        Decline — reasons from the score card
                      </Button>
                    )}
                    <span className="text-xs text-muted-foreground">
                      The decision follows the score card. To change it, the checklist answers must
                      change.
                    </span>
                  </div>
                </>
              )}
            </section>
          </div>
        )}
        {previewDialog}
      </DialogContent>
    </Dialog>
  );
}
