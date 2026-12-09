import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ShieldAlert,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import {
  EvidenceStagingField,
  FollowupAttachments,
  uploadFollowupEvidence,
  useFollowupAttachments,
  type StagedEvidence,
} from "@/components/thrive-evidence-attachments";
import { Badge } from "@/components/ui/badge";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ThriveNotificationSettingsCard } from "@/components/thrive-notification-settings-card";

export const Route = createFileRoute("/admin/thrive-alerts")({
  head: () => ({
    meta: [
      { title: "Thrive risk alerts — advisor workflow | Grow-Link" },
      {
        name: "description",
        content:
          "Route Green, Amber and Red Grow-Link Thrive students to the right Student Success Advisor actions with documented follow-ups.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ThriveAlertsPage,
});

const BAND_META: Record<string, { label: string; tone: string; sla: string; response: string }> = {
  red: {
    label: "Red — intervene now",
    tone: "bg-destructive/15 text-destructive",
    sla: "48 hours",
    response: "Crisis session, recovery plan, funder and guardian notification, weekly check-ins.",
  },
  amber: {
    label: "Amber — watch closely",
    tone: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    sla: "7 days",
    response:
      "Advisor contact, term performance review, two corrective actions, tutoring referral.",
  },
  green: {
    label: "Green — on track",
    tone: "bg-primary/15 text-primary",
    sla: "30 days",
    response: "Affirmation touchpoint and a Nexus opportunity nudge at the next quarterly visit.",
  },
};

const ACTION_TYPES = [
  { value: "call", label: "Phone call" },
  { value: "meeting", label: "One-on-one meeting" },
  { value: "campus_visit", label: "Campus / residence visit" },
  { value: "online_session", label: "Online session" },
  { value: "referral", label: "Referral (tutor, counsellor, financial aid)" },
  { value: "academic_plan", label: "Academic recovery plan" },
  { value: "wellness_check", label: "Wellness check" },
  { value: "guardian_contact", label: "Guardian / funder contact" },
  { value: "other", label: "Other documented action" },
];

type AlertRow = {
  id: string;
  programme_id: string;
  band: string;
  risk_band: string | null;
  pass_probability: number | null;
  status: string;
  advisor: string | null;
  assigned_to: string | null;
  playbook: string[] | null;
  required_followups: number;
  respond_by: string | null;
  escalated: boolean;
  closure_note: string | null;
  closed_at: string | null;
  created_at: string;
  support_programmes: {
    academic_year: number;
    qualification: string | null;
    support_officer: string | null;
    students: { first_name: string; last_name: string; student_number: string | null } | null;
  } | null;
};

type FollowupRow = {
  id: string;
  alert_id: string;
  action_type: string;
  occurred_on: string;
  summary: string;
  student_present: boolean;
  next_step: string | null;
  evidence_url: string | null;
  created_at: string;
};

type AuditRow = {
  id: string;
  alert_id: string;
  action: string;
  previous_advisor: string | null;
  new_advisor: string | null;
  reason: string | null;
  actor_email: string | null;
  created_at: string;
};

type AdvisorOption = { id: string; name: string; email: string | null };

const studentName = (a: AlertRow) => {
  const s = a.support_programmes?.students;
  return s ? `${s.first_name} ${s.last_name}`.trim() : "Funded student";
};

const isOverdue = (a: AlertRow) =>
  a.status !== "closed" && !!a.respond_by && new Date(a.respond_by) < new Date();

function ThriveAlertsPage() {
  const qc = useQueryClient();
  const [band, setBand] = useState("all");
  const [view, setView] = useState("open");
  const [active, setActive] = useState<AlertRow | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  const alerts = useQuery({
    queryKey: ["thrive-alerts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("thrive_risk_alerts")
        .select(
          "id,programme_id,band,risk_band,pass_probability,status,advisor,assigned_to,playbook,required_followups,respond_by,escalated,closure_note,closed_at,created_at,support_programmes(academic_year,qualification,support_officer,students(first_name,last_name,student_number))",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as AlertRow[];
    },
  });

  const advisors = useQuery({
    queryKey: ["thrive-advisor-options"],
    queryFn: async (): Promise<AdvisorOption[]> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,full_name,email")
        .order("full_name", { ascending: true });
      if (error) throw error;
      return (data ?? []).map((p) => ({
        id: p.id,
        name: (p.full_name ?? "").trim() || p.email || "Unnamed advisor",
        email: p.email,
      }));
    },
  });

  const followups = useQuery({
    queryKey: ["thrive-alert-followups"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("thrive_alert_followups")
        .select(
          "id,alert_id,action_type,occurred_on,summary,student_present,next_step,evidence_url,created_at",
        )
        .order("occurred_on", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as FollowupRow[];
    },
  });

  const countsByAlert = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of followups.data ?? []) map.set(f.alert_id, (map.get(f.alert_id) ?? 0) + 1);
    return map;
  }, [followups.data]);

  const rows = useMemo(() => {
    return (alerts.data ?? []).filter((a) => {
      if (band !== "all" && a.band !== band) return false;
      if (view === "open") return a.status !== "closed";
      if (view === "overdue") return isOverdue(a) || a.escalated;
      if (view === "closed") return a.status === "closed";
      return true;
    });
  }, [alerts.data, band, view]);

  const totals = useMemo(() => {
    const open = (alerts.data ?? []).filter((a) => a.status !== "closed");
    return {
      red: open.filter((a) => a.band === "red").length,
      amber: open.filter((a) => a.band === "amber").length,
      green: open.filter((a) => a.band === "green").length,
      overdue: open.filter((a) => isOverdue(a) || a.escalated).length,
    };
  }, [alerts.data]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["thrive-alerts"] });
    void qc.invalidateQueries({ queryKey: ["thrive-alert-followups"] });
    void qc.invalidateQueries({ queryKey: ["thrive-alert-audit"] });
  };

  const selectableIds = useMemo(
    () => rows.filter((a) => a.status !== "closed").map((a) => a.id),
    [rows],
  );
  const selectedRows = useMemo(
    () => rows.filter((a) => selected.includes(a.id) && a.status !== "closed"),
    [rows, selected],
  );

  const toggleOne = (id: string, on: boolean) =>
    setSelected((prev) => (on ? [...new Set([...prev, id])] : prev.filter((x) => x !== id)));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Thrive risk alerts"
        description="Every progression assessment opens an alert. Green, Amber and Red students each get their own advisor playbook, response deadline and documented follow-up requirement."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          icon={ShieldAlert}
          label="Open Red alerts"
          value={totals.red}
          hint="Respond within 48 hours"
        />
        <Stat
          icon={AlertTriangle}
          label="Open Amber alerts"
          value={totals.amber}
          hint="Respond within 7 days"
        />
        <Stat
          icon={CheckCircle2}
          label="Open Green alerts"
          value={totals.green}
          hint="Affirm within 30 days"
        />
        <Stat
          icon={Clock}
          label="Overdue / escalated"
          value={totals.overdue}
          hint="Past the response deadline"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={view} onValueChange={setView}>
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="open">Open</TabsTrigger>
            <TabsTrigger value="overdue">Overdue</TabsTrigger>
            <TabsTrigger value="closed">Closed</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="notifications">Notifications</TabsTrigger>
          </TabsList>
        </Tabs>
        {view !== "notifications" ? (
          <Select value={band} onValueChange={setBand}>
            <SelectTrigger className="w-[200px]" aria-label="Risk band">
              <SelectValue placeholder="Risk band" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All bands</SelectItem>
              <SelectItem value="red">Red</SelectItem>
              <SelectItem value="amber">Amber</SelectItem>
              <SelectItem value="green">Green</SelectItem>
            </SelectContent>
          </Select>
        ) : null}
      </div>

      {view !== "notifications" && selectableIds.length > 0 ? (
        <BulkReassignBar
          selectableIds={selectableIds}
          selectedRows={selectedRows}
          advisors={advisors.data ?? []}
          onSelectAll={(on) => setSelected(on ? selectableIds : [])}
          onClear={() => setSelected([])}
          onChanged={refresh}
        />
      ) : null}

      {view === "notifications" ? (
        <ThriveNotificationSettingsCard />
      ) : alerts.isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            No alerts in this view. Alerts appear automatically when a progression assessment is
            saved on a student success programme.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {rows.map((a) => {
            const meta = BAND_META[a.band] ?? BAND_META["amber"]!;
            const done = countsByAlert.get(a.id) ?? 0;
            return (
              <Card key={a.id} className={isOverdue(a) ? "border-destructive/50" : undefined}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      {a.status !== "closed" ? (
                        <Checkbox
                          className="mt-1"
                          checked={selected.includes(a.id)}
                          onCheckedChange={(v) => toggleOne(a.id, v === true)}
                          aria-label={`Select alert for ${studentName(a)}`}
                        />
                      ) : null}
                      <div>
                        <CardTitle className="text-base">{studentName(a)}</CardTitle>
                        <CardDescription>
                          {a.support_programmes?.qualification ?? "Qualification not captured"} ·{" "}
                          {a.support_programmes?.academic_year ?? "—"} · Advisor:{" "}
                          {a.advisor ?? a.support_programmes?.support_officer ?? "Unassigned"}
                        </CardDescription>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={`border-0 ${meta.tone}`}>{meta.label}</Badge>
                      {a.escalated ? <Badge variant="destructive">Escalated</Badge> : null}
                      {a.status === "closed" ? (
                        <Badge variant="secondary">Closed</Badge>
                      ) : isOverdue(a) ? (
                        <Badge variant="destructive">Overdue</Badge>
                      ) : (
                        <Badge variant="outline">Respond by {a.respond_by ?? "—"}</Badge>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm text-muted-foreground">{meta.response}</p>
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    <span
                      className={
                        done >= a.required_followups
                          ? "font-medium text-primary"
                          : "font-medium text-muted-foreground"
                      }
                    >
                      {done}/{a.required_followups} documented follow-ups
                    </span>
                    <span className="text-muted-foreground">
                      Pass probability{" "}
                      {a.pass_probability !== null ? `${Math.round(a.pass_probability)}%` : "—"}
                    </span>
                    <Button size="sm" variant="outline" onClick={() => setActive(a)}>
                      <ClipboardCheck className="mr-2 h-4 w-4" aria-hidden="true" />
                      Open advisor actions
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {active ? (
        <AlertDialog
          alert={active}
          followups={(followups.data ?? []).filter((f) => f.alert_id === active.id)}
          onClose={() => setActive(null)}
          onChanged={refresh}
        />
      ) : null}
    </div>
  );
}

function BulkReassignBar({
  selectableIds,
  selectedRows,
  advisors,
  onSelectAll,
  onClear,
  onChanged,
}: {
  selectableIds: string[];
  selectedRows: AlertRow[];
  advisors: AdvisorOption[];
  onSelectAll: (on: boolean) => void;
  onClear: () => void;
  onChanged: () => void;
}) {
  const [advisorId, setAdvisorId] = useState("");
  const [reason, setReason] = useState("");
  const allSelected = selectedRows.length > 0 && selectedRows.length === selectableIds.length;

  const reassign = useMutation({
    mutationFn: async () => {
      const target = advisors.find((a) => a.id === advisorId);
      if (!target)
        throw new Error("Choose the Student Success Advisor who takes these alerts over.");
      if (reason.trim().length < 10) {
        throw new Error(
          "Give a reason of at least 10 characters so the audit trail is meaningful.",
        );
      }
      const { data: auth } = await supabase.auth.getUser();
      const ids = selectedRows.map((a) => a.id);

      const { error } = await supabase
        .from("thrive_risk_alerts")
        .update({ advisor: target.name, assigned_to: target.id })
        .in("id", ids);
      if (error) throw error;

      const { error: auditError } = await supabase.from("thrive_alert_audit").insert(
        selectedRows.map((a) => ({
          alert_id: a.id,
          action: "reassigned",
          previous_advisor: a.advisor ?? a.support_programmes?.support_officer ?? null,
          previous_assigned_to: a.assigned_to,
          new_advisor: target.name,
          new_assigned_to: target.id,
          reason: reason.trim(),
          actor_id: auth.user?.id ?? null,
          actor_email: auth.user?.email ?? null,
        })),
      );
      if (auditError) throw auditError;
      return ids.length;
    },
    onSuccess: (count) => {
      toast.success(`${count} alert(s) reassigned and logged to the audit trail.`);
      setReason("");
      setAdvisorId("");
      onClear();
      onChanged();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <Users className="h-4 w-4 text-primary" aria-hidden="true" />
          Bulk reassign open alerts
        </CardTitle>
        <CardDescription>
          Select open alerts below, choose the receiving Student Success Advisor and record why the
          handover happened. Every change is written to the Thrive audit trail.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={allSelected}
              onCheckedChange={(v) => onSelectAll(v === true)}
              aria-label="Select all open alerts in view"
            />
            Select all open alerts in view ({selectableIds.length})
          </label>
          <span className="text-sm text-muted-foreground">{selectedRows.length} selected</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="bulk-advisor">Reassign to</Label>
            <Select value={advisorId} onValueChange={setAdvisorId}>
              <SelectTrigger id="bulk-advisor">
                <SelectValue placeholder="Choose an advisor" />
              </SelectTrigger>
              <SelectContent>
                {advisors.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="bulk-reason">Reason for the handover</Label>
            <Input
              id="bulk-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Caseload rebalance, advisor on leave, campus change…"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => reassign.mutate()}
            disabled={selectedRows.length === 0 || reassign.isPending}
          >
            Reassign {selectedRows.length || ""} alert(s)
          </Button>
          {selectedRows.length ? (
            <Button variant="ghost" onClick={onClear}>
              Clear selection
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Clock;
  label: string;
  value: number;
  hint: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-semibold">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function AlertDialog({
  alert,
  followups,
  onClose,
  onChanged,
}: {
  alert: AlertRow;
  followups: FollowupRow[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const meta = BAND_META[alert.band] ?? BAND_META["amber"]!;
  const [actionType, setActionType] = useState("call");
  const [occurredOn, setOccurredOn] = useState(new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = useState("");
  const [nextStep, setNextStep] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [evidenceFiles, setEvidenceFiles] = useState<StagedEvidence[]>([]);
  const [present, setPresent] = useState(true);
  const [closureNote, setClosureNote] = useState(alert.closure_note ?? "");

  const remaining = Math.max(0, alert.required_followups - followups.length);
  const attachments = useFollowupAttachments(followups.map((f) => f.id));

  const auditTrail = useQuery({
    queryKey: ["thrive-alert-audit", alert.id],
    queryFn: async (): Promise<AuditRow[]> => {
      const { data, error } = await supabase
        .from("thrive_alert_audit")
        .select("id,alert_id,action,previous_advisor,new_advisor,reason,actor_email,created_at")
        .eq("alert_id", alert.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as AuditRow[];
    },
  });

  const logFollowup = useMutation({
    mutationFn: async () => {
      if (summary.trim().length < 20) {
        throw new Error(
          "Describe the follow-up in at least 20 characters so the record stands up to audit.",
        );
      }
      const { data: auth } = await supabase.auth.getUser();
      const { data: inserted, error } = await supabase
        .from("thrive_alert_followups")
        .insert({
          alert_id: alert.id,
          action_type: actionType,
          occurred_on: occurredOn,
          summary: summary.trim(),
          student_present: present,
          next_step: nextStep.trim() || null,
          evidence_url: evidenceUrl.trim() || null,
          created_by: auth.user?.id ?? null,
        })
        .select("id")
        .single();
      if (error) throw error;
      if (evidenceFiles.length && inserted?.id) {
        await uploadFollowupEvidence(inserted.id, alert.id, evidenceFiles);
      }
    },
    onSuccess: () => {
      setSummary("");
      setNextStep("");
      setEvidenceUrl("");
      setEvidenceFiles([]);
      toast.success("Follow-up documented.");
      onChanged();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const closeAlert = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("thrive_risk_alerts")
        .update({ status: "closed", closure_note: closureNote.trim() })
        .eq("id", alert.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Alert closed with a documented outcome.");
      onChanged();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{studentName(alert)}</DialogTitle>
          <DialogDescription>
            {meta.label} · respond within {meta.sla} · {followups.length}/{alert.required_followups}{" "}
            documented follow-ups recorded.
          </DialogDescription>
        </DialogHeader>

        <section className="space-y-2">
          <h3 className="text-sm font-medium">Advisor playbook</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {(alert.playbook ?? []).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        </section>

        <Separator />

        <section className="space-y-2">
          <h3 className="text-sm font-medium">Documented follow-ups</h3>
          {followups.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>
          ) : (
            <ul className="space-y-2">
              {followups.map((f) => (
                <li key={f.id} className="rounded-lg border border-border p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {ACTION_TYPES.find((t) => t.value === f.action_type)?.label ?? f.action_type}
                    </span>
                    <span className="text-muted-foreground">{f.occurred_on}</span>
                  </div>
                  <p className="mt-1 text-muted-foreground">{f.summary}</p>
                  {f.next_step ? <p className="mt-1">Next step: {f.next_step}</p> : null}
                  {!f.student_present ? (
                    <p className="mt-1 text-muted-foreground">Student did not attend.</p>
                  ) : null}
                  {f.evidence_url ? (
                    <p className="mt-1 text-xs">
                      <a
                        className="underline"
                        href={f.evidence_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Evidence link
                      </a>
                    </p>
                  ) : null}
                  <FollowupAttachments
                    followupId={f.id}
                    alertId={alert.id}
                    canManage={alert.status !== "closed"}
                    attachments={(attachments.data ?? []).filter((a) => a.followup_id === f.id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <Separator />

        <section className="space-y-2">
          <h3 className="text-sm font-medium">Audit trail</h3>
          {(auditTrail.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No advisor changes recorded.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {(auditTrail.data ?? []).map((e) => (
                <li key={e.id} className="rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      Reassigned {e.previous_advisor ?? "Unassigned"} → {e.new_advisor ?? "—"}
                    </span>
                    <span className="text-muted-foreground">{e.created_at.slice(0, 10)}</span>
                  </div>
                  {e.reason ? <p className="mt-1 text-muted-foreground">{e.reason}</p> : null}
                  {e.actor_email ? (
                    <p className="mt-1 text-xs text-muted-foreground">By {e.actor_email}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        {alert.status !== "closed" ? (
          <>
            <Separator />
            <section className="space-y-3">
              <h3 className="text-sm font-medium">Record a follow-up</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="fu-type">Action taken</Label>
                  <Select value={actionType} onValueChange={setActionType}>
                    <SelectTrigger id="fu-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ACTION_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="fu-date">Date</Label>
                  <Input
                    id="fu-date"
                    type="date"
                    value={occurredOn}
                    onChange={(e) => setOccurredOn(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="fu-summary">What happened (required)</Label>
                <Textarea
                  id="fu-summary"
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Outcome of the contact, what the student committed to, and any risks raised."
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="fu-next">Next step</Label>
                  <Input
                    id="fu-next"
                    value={nextStep}
                    onChange={(e) => setNextStep(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="fu-evidence">Evidence link (optional)</Label>
                  <Input
                    id="fu-evidence"
                    value={evidenceUrl}
                    onChange={(e) => setEvidenceUrl(e.target.value)}
                    placeholder="https://"
                  />
                </div>
              </div>
              <EvidenceStagingField files={evidenceFiles} onChange={setEvidenceFiles} />

              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={present} onCheckedChange={(v) => setPresent(v === true)} />
                Student attended or responded
              </label>
              <Button onClick={() => logFollowup.mutate()} disabled={logFollowup.isPending}>
                Save follow-up
              </Button>
            </section>

            <Separator />

            <section className="space-y-3">
              <h3 className="text-sm font-medium">Close the alert</h3>
              <p className="text-sm text-muted-foreground">
                {remaining > 0
                  ? `${remaining} more documented follow-up(s) required before this ${alert.band} alert can close.`
                  : "Capture the closing outcome for the funder record."}
              </p>
              <Textarea
                rows={3}
                value={closureNote}
                onChange={(e) => setClosureNote(e.target.value)}
                placeholder="Closing outcome: what changed for the student and why the alert can close."
                aria-label="Closure note"
              />
              <Button
                variant="secondary"
                onClick={() => closeAlert.mutate()}
                disabled={remaining > 0 || closureNote.trim().length < 10 || closeAlert.isPending}
              >
                Close alert
              </Button>
            </section>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Closed {alert.closed_at?.slice(0, 10)} — {alert.closure_note}
          </p>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
