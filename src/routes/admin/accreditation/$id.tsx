import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger,
} from "@/components/ui/dialog";
import { AlertTriangle, ArrowLeft, CheckCircle2, XCircle, MinusCircle, Circle, Plus, Trash2, FileText, ClipboardList, ShieldCheck, Send, Gauge, Wrench, Building2, UserCheck, FileDown, Loader2, History } from "lucide-react";
import { downloadInspectionPdf } from "@/lib/scorecard-pdf";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { useState } from "react";
import { Progress } from "@/components/ui/progress";
import { ResidenceLocationCard, fetchResidenceLocation } from "@/components/residence-location-card";
import { ScorecardTab } from "@/components/accreditation-scorecard";
import { OUTCOME_LABEL, isDecided, outcomeOf } from "@/lib/accreditation-outcomes";
import { ResidenceAccreditationTrend } from "@/components/accreditation-trends";
import { AccreditationWifiPoints } from "@/components/accreditation-wifi-points";
import { RemediationTab } from "@/components/accreditation-remediation";
import { ApplicantTab } from "@/components/accreditation-applicant";
import { ApprovalTab } from "@/components/accreditation-approval";
import { DocumentsUploader } from "@/components/accreditation-documents";
import { AuditTrailTab } from "@/components/accreditation-audit-trail";
import { CriterionEvidence, evidenceQueryKey, fetchEvidence, type EvidenceDoc } from "@/components/accreditation-evidence";
import {
  APPROVAL_BLOCKER_LABEL, approvalBlockers, canMarkProvided, evidenceNeeded, outstandingChecklistItems, type OutstandingChecklistItem,
} from "@/lib/accreditation-evidence";
import { bedCount, formatRatio, ratioOutcome, selectableStatuses, statusLabel, type AnswerType } from "@/lib/accreditation-ratios";

export const Route = createFileRoute("/admin/accreditation/$id")({
  head: () => ({ meta: [{ title: "Accreditation detail — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: Detail,
});

type Application = {
  id: string; accommodation_id: string; reference: string | null; status: string;
  submitted_at: string | null; decision_at: string | null;
  valid_from: string | null; valid_until: string | null;
  assessor_name: string | null; reviewer_notes: string | null; rejection_reason: string | null;
  decision_reasons: unknown[] | null;
  total_score: number | null; pass_status: "accredit" | "conditional" | "reject" | null;
  has_critical_failure: boolean;
  student_count: number | null;
  accommodations?: { name: string; nsfas_reg_number: string | null } | null;
};

type Requirement = {
  id: string; category: string; code: string; title: string;
  description: string | null; requires_document: boolean; sort_order: number; is_mandatory: boolean;
  university_id: string | null; standard_code: string | null;
  answer_type: string; ratio_students_per_unit: number | null; min_value: number | null; unit_label: string | null;
};

type ChecklistItem = {
  id: string; application_id: string; requirement_id: string;
  status: "pending" | "compliant" | "non_compliant" | "not_applicable";
  evidence_note: string | null; verified_at: string | null; provided_value: number | null;
};

const itemStatusMeta: Record<string, { label: string; className: string; Icon: React.ComponentType<{ className?: string }> }> = {
  pending: { label: "Pending", className: "text-muted-foreground", Icon: Circle },
  compliant: { label: "Compliant", className: "text-success-ink", Icon: CheckCircle2 },
  non_compliant: { label: "Non-compliant", className: "text-destructive", Icon: XCircle },
  not_applicable: { label: "N/A", className: "text-muted-foreground", Icon: MinusCircle },
};

const appStatusColor = (s: string) =>
  s === "accredited" ? "bg-success-soft text-success-ink" :
  s === "rejected" || s === "expired" ? "bg-destructive-soft text-destructive-soft-foreground" :
  s === "under_review" || s === "inspection_scheduled" ? "bg-warning-soft text-warning" :
  s === "submitted" ? "bg-info-soft text-info" :
  "bg-muted text-foreground";

/** Short line under the assessor card: how many score-card items sit behind a decision. */
function decisionNote(app: Application): string {
  const n = Array.isArray(app.decision_reasons) ? app.decision_reasons.length : 0;
  if (app.status === "rejected") return n > 0 ? `Rejected — ${n} score card item${n === 1 ? "" : "s"} listed on Approval` : "Rejected";
  if (app.status === "accredited" && n > 0) return `Conditional — ${n} item${n === 1 ? "" : "s"} to fix, listed on Approval`;
  return "Decision reasons come from the score card";
}

function Detail() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState("applicant");
  const [outstanding, setOutstanding] = useState<OutstandingChecklistItem[] | null>(null);

  const appQ = useQuery({
    queryKey: ["accreditation_app", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_applications")
        .select("*, accommodations(name, nsfas_reg_number)")
        .eq("id", id).single();
      if (error) throw error;
      return data as unknown as Application;
    },
  });

  const requirementsQ = useQuery({
    queryKey: ["accreditation_requirements", "active"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_requirements")
        .select("*").eq("active", true).order("sort_order");
      if (error) throw error;
      return (data ?? []) as Requirement[];
    },
  });

  const itemsQ = useQuery({
    queryKey: ["accreditation_items", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_checklist_items")
        .select("*").eq("application_id", id);
      if (error) throw error;
      return (data ?? []) as ChecklistItem[];
    },
  });

  const docsQ = useQuery({
    queryKey: ["accreditation_docs", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_documents").select("*")
        .eq("application_id", id).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const inspectionsQ = useQuery({
    queryKey: ["accreditation_inspections", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_inspections").select("*")
        .eq("application_id", id).order("scheduled_on", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const updateApp = useMutation({
    mutationFn: async (patch: Record<string, unknown>) => {
      const { error } = await supabase.from("accreditation_applications").update(patch as never).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["accreditation_app", id] });
      qc.invalidateQueries({ queryKey: ["accreditation_applications"] });
      toast.success("Updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteApp = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("accreditation_applications").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Deleted");
      qc.invalidateQueries({ queryKey: ["accreditation_applications"] });
      navigate({ to: "/admin/accreditation" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (appQ.isLoading || requirementsQ.isLoading || itemsQ.isLoading) {
    return <div className="space-y-3"><Skeleton className="h-8 w-64" /><Skeleton className="h-40 w-full" /></div>;
  }
  if (!appQ.data) return <div>Not found.</div>;

  const app = appQ.data;
  const items = itemsQ.data ?? [];
  const reqs = requirementsQ.data ?? [];
  const compliant = items.filter((i) => i.status === "compliant").length;
  const applicable = items.filter((i) => i.status !== "not_applicable").length;
  const progress = applicable === 0 ? 0 : Math.round((compliant / applicable) * 100);
  const anyNonCompliant = items.some((i) => i.status === "non_compliant");

  const submit = async () => {
    const loc = app.accommodation_id ? await fetchResidenceLocation(app.accommodation_id) : null;
    if (loc?.location_source !== "gps_on_site") {
      toast.error("Capture the residence's GPS location on site before submitting.");
      document.getElementById("residence-location")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const pending = outstandingChecklistItems(items, reqs);
    if (pending.length > 0) {
      setOutstanding(pending);
      return;
    }
    updateApp.mutate({ status: "submitted", submitted_at: new Date().toISOString() });
  };
  return (
    <div>
      <div className="mb-4">
        <Button asChild variant="ghost" size="sm">
          <Link to="/admin/accreditation"><ArrowLeft className="mr-1 h-4 w-4" /> Back</Link>
        </Button>
      </div>
      <PageHeader
        title={app.accommodations?.name ?? "Application"}
        description={`Reference: ${app.reference ?? "Issued once accredited"} · Reg #: ${app.accommodations?.nsfas_reg_number ?? "—"}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const o = outcomeOf({ status: app.status, pass_status: app.pass_status, valid_until: app.valid_until ?? null });
              const cls = o === "accredited" ? "bg-success-soft text-success-ink"
                : o === "conditional" ? "bg-warning-soft text-warning"
                : o === "in_progress" ? "bg-muted text-muted-foreground"
                : "bg-destructive-soft text-destructive-soft-foreground";
              return <Badge className={cls}>{OUTCOME_LABEL[o]}</Badge>;
            })()}
            {!isDecided({ status: app.status }) && (
              <Badge variant="outline" className={`capitalize ${appStatusColor(app.status)}`}>{app.status.replace(/_/g, " ")}</Badge>
            )}
            {app.status === "draft" && <Button size="sm" onClick={submit}><Send className="mr-1 h-4 w-4" />Submit</Button>}
            {app.status === "submitted" && (
              <Button size="sm" variant="secondary" onClick={() => updateApp.mutate({ status: "under_review" })}>Mark under review</Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => { if (confirm("Delete this application?")) deleteApp.mutate(); }}>
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          </div>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Card className="p-4 shadow-soft">
          <p className="text-xs text-muted-foreground">Checklist compliance</p>
          <p className="mt-1 text-xl font-semibold">{progress}%</p>
          <Progress value={progress} className="mt-2" />
          <p className="mt-1 text-xs text-muted-foreground">{compliant}/{applicable} applicable items compliant</p>
        </Card>
        <Card className="p-4 shadow-soft">
          <p className="text-xs text-muted-foreground">Valid until</p>
          <p className="mt-1 text-xl font-semibold">{app.valid_until ?? "—"}</p>
          <p className="mt-1 text-xs text-muted-foreground">{app.decision_at ? `Decided ${new Date(app.decision_at).toLocaleDateString()}` : "No decision yet"}</p>
        </Card>
        <Card className="p-4 shadow-soft">
          <p className="text-xs text-muted-foreground">Assessor</p>
          <p className="mt-1 text-xl font-semibold">{app.assessor_name ?? "—"}</p>
          <p className="mt-1 text-xs text-muted-foreground">{decisionNote(app)}</p>
        </Card>
      </div>

      {app.accommodation_id && (
        <div id="residence-location" className="mb-6">
          <ResidenceLocationCard accommodationId={app.accommodation_id} />
        </div>
      )}
      {app.accommodation_id && <ResidenceAccreditationTrend accommodationId={app.accommodation_id} />}

      {app.status === "accredited" && (
        <AccreditedWithoutEvidenceBanner
          appId={id} app={app} items={items} reqs={reqs}
          onOpen={() => setTab("checklist")}
        />
      )}

      <OutstandingItemsDialog
        items={outstanding}
        onClose={() => setOutstanding(null)}
        onGoTo={(requirementId) => {
          setOutstanding(null);
          setTab("checklist");
          setTimeout(() => {
            document.getElementById(`req-${requirementId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
          }, 150);
        }}
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex flex-wrap">
          <TabsTrigger value="applicant"><Building2 className="mr-1 h-4 w-4" />Applicant</TabsTrigger>
          <TabsTrigger value="documents"><FileText className="mr-1 h-4 w-4" />Documents ({docsQ.data?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="checklist"><ClipboardList className="mr-1 h-4 w-4" />Checklist</TabsTrigger>
          <TabsTrigger value="scorecard"><Gauge className="mr-1 h-4 w-4" />Score card (from checklist)</TabsTrigger>
          <TabsTrigger value="inspections"><ShieldCheck className="mr-1 h-4 w-4" />Inspections ({inspectionsQ.data?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="remediation">
            <Wrench className="mr-1 h-4 w-4" />Remediation
            {app.pass_status === "conditional" && <Badge variant="secondary" className="ml-2 text-[10px]">Action</Badge>}
          </TabsTrigger>
          <TabsTrigger value="approval"><UserCheck className="mr-1 h-4 w-4" />Approval</TabsTrigger>
          <TabsTrigger value="audit"><History className="mr-1 h-4 w-4" />Audit trail</TabsTrigger>
        </TabsList>

        <TabsContent value="applicant" className="mt-4">
          <ApplicantTab applicationId={id} />
        </TabsContent>

        <TabsContent value="documents" className="mt-4">
          <DocumentsUploader applicationId={id} />
        </TabsContent>

        <TabsContent value="scorecard" className="mt-4">
          <ScorecardTab
            applicationId={id}
            onOpenChecklist={(requirementId) => {
              setTab("checklist");
              if (requirementId) setTimeout(() => {
                document.getElementById(`req-${requirementId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
              }, 150);
            }}
          />
        </TabsContent>

        <TabsContent value="checklist" className="mt-4">
          <Checklist appId={id} app={app} items={items} reqs={reqs} />
        </TabsContent>

        <TabsContent value="inspections" className="mt-4">
          <Inspections appId={id} inspections={inspectionsQ.data ?? []} />
        </TabsContent>

        <TabsContent value="remediation" className="mt-4">
          <RemediationTab applicationId={id} passStatus={app.pass_status} />
        </TabsContent>

        <TabsContent value="approval" className="mt-4">
          <ApprovalTab
            applicationId={id}
            onOpenChecklist={(requirementId) => {
              setTab("checklist");
              setTimeout(() => {
                document.getElementById(`req-${requirementId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
              }, 150);
            }}
          />
        </TabsContent>

        <TabsContent value="audit" className="mt-4">
          <AuditTrailTab applicationId={id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Checklist({ appId, app, items, reqs }: { appId: string; app: Application; items: ChecklistItem[]; reqs: Requirement[] }) {
  const qc = useQueryClient();
  const update = useMutation({
    mutationFn: async ({ itemId, patch }: { itemId: string; patch: Record<string, unknown> }) => {
      const { error } = await supabase.from("accreditation_checklist_items").update(patch as never).eq("id", itemId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["accreditation_items", appId] });
      // The score card is recalculated from the checklist on every answer.
      qc.invalidateQueries({ queryKey: ["accreditation_app", appId] });
      qc.invalidateQueries({ queryKey: ["scored_app", appId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveStudents = useMutation({
    mutationFn: async (n: number | null) => {
      const { error } = await supabase.from("accreditation_applications").update({ student_count: n } as never).eq("id", appId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["accreditation_app", appId] });
      qc.invalidateQueries({ queryKey: ["accreditation_items", appId] });
      toast.success("Students housed saved — ratios recalculated");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const bedsQ = useQuery({
    queryKey: ["accreditation_beds", app.accommodation_id],
    queryFn: async () => {
      const { data } = await supabase.from("rooms").select("capacity").eq("accommodation_id", app.accommodation_id);
      return bedCount((data ?? []) as { capacity: number | null }[]);
    },
  });
  const beds = bedsQ.data ?? 0;

  const evidenceQ = useQuery({ queryKey: evidenceQueryKey(appId), queryFn: () => fetchEvidence(appId) });
  const evidenceByReq = new Map<string, EvidenceDoc[]>();
  for (const d of evidenceQ.data ?? []) {
    if (!d.requirement_id) continue;
    evidenceByReq.set(d.requirement_id, [...(evidenceByReq.get(d.requirement_id) ?? []), d]);
  }

  const byReq = new Map(items.map((i) => [i.requirement_id, i]));
  // Only requirements on this application's checklist, so no empty category cards.
  const grouped = reqs.filter((r) => byReq.has(r.id)).reduce<Record<string, Requirement[]>>((acc, r) => {
    (acc[r.category] ||= []).push(r); return acc;
  }, {});

  const pendingCount = items.filter((i) => i.status === "pending").length;
  const hasRatios = reqs.some((r) => r.answer_type === "ratio" && byReq.has(r.id));
  const students = app.student_count;

  const saveValue = (item: ChecklistItem, raw: string) => {
    const v = raw.trim() === "" ? null : Number(raw);
    if (v !== null && (!Number.isFinite(v) || v < 0)) { toast.error("Enter a number of 0 or more."); return; }
    if (v === (item.provided_value ?? null)) return;
    update.mutate({ itemId: item.id, patch: { provided_value: v, ...(v === null ? { status: "pending" } : {}) } });
  };

  return (
    <div className="space-y-4">
      {hasRatios && (
        <Card className="p-4 shadow-soft">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label htmlFor="students-housed" className="text-xs">Students housed (used for the NSFAS ratios)</Label>
              <Input
                id="students-housed" type="number" min={0} inputMode="numeric" className="mt-1 w-40"
                key={students ?? "none"}
                defaultValue={students ?? ""}
                placeholder={beds ? String(beds) : "e.g. 120"}
                onBlur={(e) => {
                  const raw = e.currentTarget.value.trim();
                  const n = raw === "" ? null : Math.round(Number(raw));
                  if (n !== null && (!Number.isFinite(n) || n < 0)) { toast.error("Enter a number of 0 or more."); return; }
                  if (n !== (students ?? null)) saveStudents.mutate(n);
                }}
              />
            </div>
            {beds > 0 && students !== beds && (
              <Button size="sm" variant="outline" onClick={() => saveStudents.mutate(beds)}>
                Use bed count ({beds})
              </Button>
            )}
          </div>
          {!students && (
            <p className="mt-2 text-xs text-warning">Enter the number of students first — the ratios can't be calculated without it.</p>
          )}
        </Card>
      )}
      <BeforeApprovalPanel items={items} reqs={reqs} evidenceCount={(rid) => (evidenceByReq.get(rid) ?? []).length} loading={evidenceQ.isLoading} />
      {pendingCount > 0 && (
        <p className="rounded-md border border-border bg-warning-soft px-3 py-2 text-sm text-warning">
          {pendingCount} item{pendingCount === 1 ? " is" : "s are"} still Pending (highlighted below). Answer each one — or enter the number or measurement — before submitting.
        </p>
      )}
      {Object.entries(grouped).map(([category, group]) => (
        <Card key={category} className="overflow-hidden shadow-soft">
          <div className="border-b border-border bg-muted/40 px-4 py-2 text-sm font-semibold">{category}</div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-24">Code</TableHead>
                <TableHead>Requirement</TableHead>
                <TableHead className="w-48">{group.every((r) => r.answer_type === "ratio") ? "Provided" : "Status"}</TableHead>
                <TableHead>Evidence</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {group.map((r) => {
                const item = byReq.get(r.id);
                if (!item) return null;
                const type = (r.answer_type ?? "status") as AnswerType;
                const meta = itemStatusMeta[item.status];
                const docs = evidenceByReq.get(r.id) ?? [];
                const ratio = type === "ratio" && r.ratio_students_per_unit
                  ? ratioOutcome(students, item.provided_value, Number(r.ratio_students_per_unit)) : null;
                const calculated = type === "ratio" || type === "minimum" || type === "wifi_points";
                return (
                  <TableRow key={r.id} id={`req-${r.id}`} className={item.status === "pending" ? "bg-warning-soft/40" : undefined}>
                    <TableCell className="font-mono text-xs">{r.code}</TableCell>
                    <TableCell>
                      <p className="font-medium">{r.title}</p>
                      {r.description && <p className="text-xs text-muted-foreground">{r.description}</p>}
                      <div className="mt-1 flex flex-wrap gap-1">
                        {r.is_mandatory && <Badge variant="destructive" className="text-xs">Mandatory</Badge>}
                        {r.standard_code && <Badge variant="secondary" className="text-xs">Standard certificate</Badge>}
                        {r.university_id && <Badge variant="outline" className="text-xs">University addition</Badge>}
                        {r.requires_document && <Badge variant="outline" className="text-xs">Document required</Badge>}
                        {type === "yes_no" && <Badge variant="outline" className="text-xs">Yes / No</Badge>}
                        {type === "ratio" && r.ratio_students_per_unit && (
                          <Badge variant="outline" className="text-xs">NSFAS 1 : {Number(r.ratio_students_per_unit)}</Badge>
                        )}
                        {type === "wifi_points" && r.min_value && (
                          <Badge variant="outline" className="text-xs">4 points · min {Number(r.min_value)} Mbps</Badge>
                        )}
                        {type === "minimum" && r.min_value && (
                          <Badge variant="outline" className="text-xs">Minimum {Number(r.min_value)} {r.unit_label ?? ""}</Badge>
                        )}
                      </div>
                      {ratio && item.status !== "not_applicable" && (
                        <div className="mt-2 grid max-w-md grid-cols-3 gap-2 rounded-md border border-border bg-muted/30 p-2 text-xs">
                          <div>
                            <p className="text-muted-foreground">NSFAS ratio</p>
                            <p className="font-semibold">1 : {Number(r.ratio_students_per_unit)}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Needed</p>
                            <p className="font-semibold">{ratio.required ?? "—"}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">This residence</p>
                            <p className={`font-semibold ${ratio.status === "compliant" ? "text-success-ink" : ratio.status === "non_compliant" ? "text-destructive" : ""}`}>
                              {item.provided_value === null ? "—" : formatRatio(ratio.studentsPerUnit)}
                            </p>
                          </div>
                          {ratio.status === "non_compliant" && ratio.shortfall !== null && ratio.shortfall > 0 && (
                            <p className="col-span-3 text-destructive">
                              Short by {ratio.shortfall} {r.unit_label ?? "unit"}{ratio.shortfall === 1 ? "" : "s"}.
                            </p>
                          )}
                        </div>
                      )}
                      {type === "wifi_points" && item.status !== "not_applicable" && (
                        <AccreditationWifiPoints appId={appId} minDownload={Number(r.min_value ?? 10)} />
                      )}
                      <p className="mt-1.5 text-xs">
                        <span className="font-medium text-foreground">Evidence needed: </span>
                        <span className="text-muted-foreground">{evidenceNeeded(r)}</span>
                      </p>
                      {r.is_mandatory && item.status === "compliant" && docs.length === 0 && (
                        <p className="mt-1 flex items-start gap-1 text-xs font-medium text-destructive">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          Marked Compliant, but no certificate is attached — the score card counts it as missing and it blocks approval. Attach the file below.
                        </p>
                      )}
                      {r.is_mandatory && item.status !== "compliant" && (
                        <p className="mt-1 text-xs text-destructive">Required before approval — attach the certificate first, then mark Compliant.</p>
                      )}
                      <CriterionEvidence applicationId={appId} requirementId={r.id} criterionTitle={r.title} docs={docs} accommodationId={app.accommodation_id} />
                    </TableCell>
                    <TableCell className="align-top">
                      {calculated ? (
                        <div className="space-y-1.5">
                          {item.status !== "not_applicable" && type !== "wifi_points" && (
                            <div className="flex items-center gap-1">
                              <Input
                                type="number" min={0} step={type === "minimum" ? "0.1" : "1"} inputMode="decimal"
                                className="h-8 w-28"
                                aria-label={type === "ratio" ? `Number of ${r.title.toLowerCase()} provided` : `${r.title} measured`}
                                key={`${item.id}-${item.provided_value ?? "none"}`}
                                defaultValue={item.provided_value ?? ""}
                                placeholder={type === "ratio" ? "Count" : (r.unit_label ?? "")}
                                onBlur={(e) => saveValue(item, e.currentTarget.value)}
                              />
                              {type === "minimum" && <span className="text-xs text-muted-foreground">{r.unit_label}</span>}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-1 text-xs">
                            <meta.Icon className={`h-4 w-4 shrink-0 ${meta.className}`} />
                            <span className={`whitespace-nowrap ${meta.className}`}>{statusLabel(type, item.status)}</span>
                            {item.status !== "not_applicable" && <span className="whitespace-nowrap text-muted-foreground">· calculated</span>}
                          </div>
                          {item.status === "not_applicable" ? (
                            <button type="button" className="text-xs text-primary underline"
                              onClick={() => update.mutate({ itemId: item.id, patch: { status: "pending" } })}>
                              Undo N/A
                            </button>
                          ) : item.provided_value === null && (
                            <button type="button" className="text-xs text-muted-foreground underline"
                              onClick={() => update.mutate({ itemId: item.id, patch: { status: "not_applicable", provided_value: null } })}>
                              Mark N/A
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <meta.Icon className={`h-4 w-4 ${meta.className}`} />
                          <Select
                            value={item.status}
                            onValueChange={(v) => {
                              if (r.is_mandatory && v === "compliant" && !canMarkProvided(docs.length)) {
                                toast.error("Take a photo or upload the certificate first.");
                                return;
                              }
                              update.mutate({
                                itemId: item.id,
                                patch: { status: v, verified_at: v === "pending" ? null : new Date().toISOString() },
                              });
                            }}
                          >
                            <SelectTrigger className="h-8" aria-label={`Answer for ${r.title}`}><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {selectableStatuses(type, r.is_mandatory).map((s) => (
                                <SelectItem key={s} value={s}>{statusLabel(type, s)}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="align-top">
                      <Input
                        defaultValue={item.evidence_note ?? ""}
                        placeholder="Evidence / note"
                        onBlur={(e) => {
                          const v = e.currentTarget.value;
                          if (v !== (item.evidence_note ?? "")) {
                            update.mutate({ itemId: item.id, patch: { evidence_note: v || null } });
                          }
                        }}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      ))}
    </div>
  );
}

function goToRequirement(requirementId: string) {
  document.getElementById(`req-${requirementId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
}

/** Mandatory items that stop approval, with the reason for each — same rule as the database check. */
function BeforeApprovalPanel({ items, reqs, evidenceCount, loading }: {
  items: ChecklistItem[]; reqs: Requirement[]; evidenceCount: (requirementId: string) => number; loading: boolean;
}) {
  if (loading) return null;
  const blockers = approvalBlockers(items, reqs, evidenceCount);
  const mandatoryTotal = reqs.filter((r) => r.is_mandatory && items.some((i) => i.requirement_id === r.id)).length;
  if (blockers.length === 0) {
    return (
      <Card className="flex items-start gap-2 border-success/30 bg-success-soft p-4 text-sm text-success-ink shadow-soft">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        <p>All {mandatoryTotal} mandatory certificates are marked Compliant with a file attached. The remaining items decide the score.</p>
      </Card>
    );
  }
  return (
    <Card className="border-destructive/30 p-4 shadow-soft">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <AlertTriangle className="h-4 w-4 text-destructive" />
        Before approval: {blockers.length} mandatory certificate{blockers.length === 1 ? "" : "s"} still needed
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Each mandatory certificate must be marked Compliant <strong>and</strong> have its file attached (PDF/Word upload or an in-app camera photo).
        Until then the score card shows Reject and the residence can't be approved — whatever the other items score.
      </p>
      <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
        {blockers.map((b) => (
          <li key={b.requirementId}>
            <button
              type="button"
              onClick={() => goToRequirement(b.requirementId)}
              disabled={b.reason === "not_on_checklist"}
              className="flex w-full items-start gap-2 rounded-md border border-border px-3 py-2 text-left text-sm hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent"
            >
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <span>
                <span className="font-medium">{b.title}</span>
                <span className="block text-xs text-muted-foreground">{APPROVAL_BLOCKER_LABEL[b.reason]}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** An older accreditation whose certificates were never attached: stays accredited until expiry, but say so plainly. */
function AccreditedWithoutEvidenceBanner({ appId, app, items, reqs, onOpen }: {
  appId: string; app: Application; items: ChecklistItem[]; reqs: Requirement[]; onOpen: () => void;
}) {
  const evidenceQ = useQuery({ queryKey: evidenceQueryKey(appId), queryFn: () => fetchEvidence(appId) });
  if (!evidenceQ.data) return null;
  const counts = new Map<string, number>();
  for (const d of evidenceQ.data) if (d.requirement_id) counts.set(d.requirement_id, (counts.get(d.requirement_id) ?? 0) + 1);
  const blockers = approvalBlockers(items, reqs, (rid) => counts.get(rid) ?? 0);
  if (blockers.length === 0) return null;
  return (
    <Card className="mb-6 flex flex-wrap items-start gap-3 border-warning/40 bg-warning-soft p-4 shadow-soft">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold text-foreground">
          Accredited{app.valid_until ? ` until ${app.valid_until}` : ""}, but {blockers.length} mandatory certificate{blockers.length === 1 ? " is" : "s are"} missing
        </p>
        <p className="mt-1 text-muted-foreground">
          This accreditation was decided without the certificate files on record, so the score card (calculated from the checklist) shows Reject.
          The residence stays accredited until it expires, but it can't be renewed until these are attached: {blockers.map((b) => b.title).join(", ")}.
        </p>
      </div>
      <Button size="sm" variant="outline" onClick={onOpen}>Open checklist</Button>
    </Card>
  );
}

function OutstandingItemsDialog({ items, onClose, onGoTo }: {
  items: OutstandingChecklistItem[] | null;
  onClose: () => void;
  onGoTo: (requirementId: string) => void;
}) {
  const list = items ?? [];
  const mandatory = list.filter((i) => i.mandatory).length;
  return (
    <Dialog open={!!items} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Can't submit yet — {list.length} checklist item{list.length === 1 ? "" : "s"} not checked</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Answer each item below (Compliant, Non-compliant, Yes/No, or enter the number or measurement).
          {mandatory > 0 && ` ${mandatory} of them ${mandatory === 1 ? "is" : "are"} mandatory and need${mandatory === 1 ? "s" : ""} a certificate photo or document before it can be marked Compliant.`}
        </p>
        <ul className="max-h-80 space-y-1 overflow-y-auto">
          {list.map((i) => (
            <li key={i.itemId}>
              <button
                type="button"
                onClick={() => onGoTo(i.requirementId)}
                className="flex w-full items-start gap-2 rounded-md border border-border px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="flex-1">
                  <span className="font-medium">{i.title}</span>
                  <span className="block text-xs text-muted-foreground">{i.category}{i.code ? ` · ${i.code}` : ""}</span>
                </span>
                {i.mandatory && <Badge variant="destructive" className="text-[10px]">Mandatory</Badge>}
              </button>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          {list[0] && <Button onClick={() => onGoTo(list[0].requirementId)}>Go to first item</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type InspectionRow = {
  id: string; scheduled_on: string; inspector_name: string | null;
  outcome: string; findings: string | null; follow_up_on: string | null;
};

function Inspections({ appId, inspections }: { appId: string; inspections: InspectionRow[] }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const create = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const { error } = await supabase.from("accreditation_inspections").insert({ ...payload, application_id: appId } as never);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["accreditation_inspections", appId] }); setOpen(false); toast.success("Inspection saved"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("accreditation_inspections").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["accreditation_inspections", appId] }),
  });

  const outcomeColor = (o: string) =>
    o === "passed" ? "bg-success-soft text-success-ink" :
    o === "failed" ? "bg-destructive-soft text-destructive-soft-foreground" :
    o === "conditional" ? "bg-warning-soft text-warning" :
    "bg-muted text-foreground";

  return (
    <Card className="overflow-hidden shadow-soft">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <p className="text-sm font-semibold">Site inspections</p>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="mr-1 h-4 w-4" />Log inspection</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New inspection</DialogTitle></DialogHeader>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                create.mutate({
                  scheduled_on: String(fd.get("scheduled_on") ?? ""),
                  inspector_name: String(fd.get("inspector_name") ?? "") || null,
                  outcome: String(fd.get("outcome") ?? "pending"),
                  findings: String(fd.get("findings") ?? "") || null,
                  follow_up_on: String(fd.get("follow_up_on") ?? "") || null,
                });
              }}
            >
              <div><Label>Scheduled on *</Label><Input name="scheduled_on" type="date" required /></div>
              <div><Label>Inspector</Label><Input name="inspector_name" /></div>
              <div>
                <Label>Outcome</Label>
                <Select name="outcome" defaultValue="pending">
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="passed">Passed</SelectItem>
                    <SelectItem value="conditional">Conditional</SelectItem>
                    <SelectItem value="failed">Failed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Findings</Label><Textarea name="findings" rows={3} /></div>
              <div><Label>Follow-up on</Label><Input name="follow_up_on" type="date" /></div>
              <DialogFooter><Button type="submit" disabled={create.isPending}>{create.isPending ? "Saving…" : "Save"}</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {inspections.length === 0 ? (
        <div className="p-10 text-center text-sm text-muted-foreground">No inspections logged.</div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Inspector</TableHead>
              <TableHead>Outcome</TableHead>
              <TableHead>Findings</TableHead>
              <TableHead>Follow-up</TableHead>
              <TableHead className="w-20 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {inspections.map((i) => (
              <TableRow key={i.id}>
                <TableCell>{i.scheduled_on}</TableCell>
                <TableCell>{i.inspector_name ?? "—"}</TableCell>
                <TableCell><Badge className={outcomeColor(i.outcome)}>{i.outcome}</Badge></TableCell>
                <TableCell className="max-w-md truncate">{i.findings ?? "—"}</TableCell>
                <TableCell>{i.follow_up_on ?? "—"}</TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <InspectionPdfButton inspectionId={i.id} />
                    <Button variant="ghost" size="icon" onClick={() => { if (confirm("Delete?")) del.mutate(i.id); }}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}

function InspectionPdfButton({ inspectionId }: { inspectionId: string }) {
  const [loading, setLoading] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon"
      title="Download inspection PDF"
      disabled={loading}
      onClick={async () => {
        setLoading(true);
        try {
          await downloadInspectionPdf(inspectionId);
        } catch (e) {
          toast.error((e as Error).message || "Failed to generate PDF");
        } finally {
          setLoading(false);
        }
      }}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
    </Button>
  );
}
