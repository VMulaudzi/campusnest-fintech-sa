import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  RotateCcw,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";

type Remediation = {
  id: string;
  application_id: string;
  resubmission_date: string;
  status: "open" | "submitted" | "closed" | "cancelled";
  summary: string | null;
  submitted_at: string | null;
  reinspection_application_id: string | null;
  created_at: string;
};

type RemItem = {
  id: string;
  remediation_id: string;
  criterion_id: string | null;
  title: string;
  description: string | null;
  is_critical: boolean;
  original_score: number | null;
  max_score: number | null;
  action_required: string | null;
  evidence_note: string | null;
  is_done: boolean;
  completed_at: string | null;
  sort_order: number;
};

const statusMeta: Record<Remediation["status"], { label: string; cls: string }> = {
  open: { label: "In progress", cls: "bg-warning-soft text-warning border-warning-soft" },
  submitted: {
    label: "Submitted for re-inspection",
    cls: "bg-info-soft text-info border-info-soft",
  },
  closed: { label: "Closed", cls: "bg-success-soft text-success-ink border-success-soft" },
  cancelled: { label: "Cancelled", cls: "bg-muted text-foreground border-border" },
};

export function RemediationTab({
  applicationId,
  passStatus,
}: {
  applicationId: string;
  passStatus: "accredit" | "conditional" | "reject" | null;
}) {
  const qc = useQueryClient();

  const remQ = useQuery({
    queryKey: ["remediation", applicationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_remediations" as never)
        .select("*")
        .eq("application_id", applicationId)
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as Remediation | null;
    },
  });

  const itemsQ = useQuery({
    enabled: !!remQ.data?.id,
    queryKey: ["remediation_items", remQ.data?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_remediation_items" as never)
        .select("*")
        .eq("remediation_id", remQ.data!.id)
        .order("sort_order");
      if (error) throw error;
      return (data ?? []) as unknown as RemItem[];
    },
  });

  const openPlan = useMutation({
    mutationFn: async ({
      resubmission_date,
      summary,
    }: {
      resubmission_date: string;
      summary: string | null;
    }) => {
      const { error } = await supabase.rpc(
        "open_remediation_plan" as never,
        {
          _application_id: applicationId,
          _resubmission_date: resubmission_date,
          _summary: summary,
        } as never,
      );
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["remediation", applicationId] });
      toast.success("Remediation plan opened");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updatePlan = useMutation({
    mutationFn: async (patch: Partial<Remediation>) => {
      const { error } = await supabase
        .from("accreditation_remediations" as never)
        .update(patch as never)
        .eq("id", remQ.data!.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["remediation", applicationId] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const updateItem = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<RemItem> }) => {
      const { error } = await supabase
        .from("accreditation_remediation_items" as never)
        .update(patch as never)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["remediation_items", remQ.data?.id] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const submitReinspection = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc(
        "submit_reinspection" as never,
        {
          _remediation_id: remQ.data!.id,
        } as never,
      );
      if (error) throw error;
      return data as unknown as string;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["remediation", applicationId] });
      qc.invalidateQueries({ queryKey: ["accreditation_applications"] });
      toast.success("New inspection round created");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (remQ.isLoading) return <Skeleton className="h-64 w-full" />;

  if (!remQ.data) {
    if (passStatus !== "conditional") {
      return (
        <Card className="p-6 text-sm text-muted-foreground">
          Remediation plans apply to applications with a <b>Conditional Pass</b> outcome. Current
          status: {passStatus ?? "not scored"}.
        </Card>
      );
    }
    return (
      <OpenPlanForm
        onOpen={(d, s) => openPlan.mutate({ resubmission_date: d, summary: s })}
        loading={openPlan.isPending}
      />
    );
  }

  const rem = remQ.data;
  const items = itemsQ.data ?? [];
  const done = items.filter((i) => i.is_done).length;
  const progress = items.length === 0 ? 0 : Math.round((done / items.length) * 100);
  const allDone = items.length > 0 && done === items.length;
  const meta = statusMeta[rem.status];
  const isEditable = rem.status === "open";
  const daysLeft = Math.ceil((new Date(rem.resubmission_date).getTime() - Date.now()) / 86400000);
  const overdue = daysLeft < 0 && rem.status === "open";

  return (
    <div className="space-y-6">
      <Card className="p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.cls}`}
              >
                <ClipboardCheck className="h-3.5 w-3.5" /> {meta.label}
              </span>
              {overdue && (
                <Badge variant="destructive">
                  <AlertTriangle className="mr-1 h-3 w-3" />
                  Overdue
                </Badge>
              )}
            </div>
            <p className="mt-2 flex items-center gap-2 text-sm">
              <CalendarClock className="h-4 w-4 text-muted-foreground" />
              Resubmission deadline: <b>{new Date(rem.resubmission_date).toLocaleDateString()}</b>
              {rem.status === "open" && (
                <span className="text-xs text-muted-foreground">
                  ({daysLeft >= 0 ? `${daysLeft} days left` : `${-daysLeft} days overdue`})
                </span>
              )}
            </p>
            {rem.reinspection_application_id && (
              <p className="mt-1 text-sm">
                Follow-up inspection:{" "}
                <Link
                  to="/admin/accreditation/$id"
                  params={{ id: rem.reinspection_application_id }}
                  className="text-primary underline"
                >
                  Open new round →
                </Link>
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {isEditable && (
              <>
                <Button
                  size="sm"
                  onClick={() => submitReinspection.mutate()}
                  disabled={!allDone || submitReinspection.isPending}
                >
                  <Send className="mr-1 h-4 w-4" />
                  Submit for re-inspection
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    if (confirm("Cancel this remediation plan?"))
                      updatePlan.mutate({ status: "cancelled" });
                  }}
                >
                  Cancel plan
                </Button>
              </>
            )}
            {rem.status === "submitted" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => updatePlan.mutate({ status: "closed" })}
              >
                <CheckCircle2 className="mr-1 h-4 w-4" /> Mark closed
              </Button>
            )}
            {rem.status === "cancelled" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => updatePlan.mutate({ status: "open" })}
              >
                <RotateCcw className="mr-1 h-4 w-4" /> Reopen
              </Button>
            )}
          </div>
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">Checklist progress</p>
            <p className="text-xs font-medium">
              {done}/{items.length} items complete
            </p>
          </div>
          <Progress value={progress} className="mt-1" />
          {!allDone && isEditable && (
            <p className="mt-2 text-xs text-muted-foreground">
              Complete every item before submitting for re-inspection.
            </p>
          )}
        </div>

        {isEditable && (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <div>
              <Label className="text-xs">Resubmission deadline</Label>
              <Input
                type="date"
                defaultValue={rem.resubmission_date}
                onBlur={(e) => {
                  const v = e.currentTarget.value;
                  if (v && v !== rem.resubmission_date) updatePlan.mutate({ resubmission_date: v });
                }}
              />
            </div>
            <div>
              <Label className="text-xs">Plan summary</Label>
              <Textarea
                rows={2}
                defaultValue={rem.summary ?? ""}
                placeholder="Overall remediation strategy…"
                onBlur={(e) => {
                  const v = e.currentTarget.value || null;
                  if (v !== rem.summary) updatePlan.mutate({ summary: v });
                }}
              />
            </div>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden shadow-soft">
        <div className="border-b border-border bg-muted/40 px-4 py-2 text-sm font-semibold">
          Remediation checklist
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            Auto-seeded from criteria that scored below full marks
          </span>
        </div>
        {itemsQ.isLoading ? (
          <div className="p-4">
            <Skeleton className="h-32 w-full" />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">
            All criteria scored full marks — no items to remediate.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14">Done</TableHead>
                <TableHead>Criterion</TableHead>
                <TableHead className="w-24 text-right">Score</TableHead>
                <TableHead>Action required</TableHead>
                <TableHead>Evidence of fix</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((it) => (
                <TableRow
                  key={it.id}
                  className={
                    it.is_done
                      ? "bg-success-soft/40"
                      : it.is_critical
                        ? "bg-destructive-soft/30"
                        : undefined
                  }
                >
                  <TableCell>
                    <Checkbox
                      checked={it.is_done}
                      disabled={!isEditable}
                      onCheckedChange={(v) =>
                        updateItem.mutate({
                          id: it.id,
                          patch: {
                            is_done: !!v,
                            completed_at: v ? new Date().toISOString() : null,
                          },
                        })
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{it.title}</span>
                      {it.is_critical && (
                        <Badge variant="destructive" className="text-[10px]">
                          Critical
                        </Badge>
                      )}
                    </div>
                    {it.description && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{it.description}</p>
                    )}
                  </TableCell>
                  <TableCell className="text-right text-xs">
                    {it.original_score ?? 0} / {it.max_score ?? "—"}
                  </TableCell>
                  <TableCell>
                    <Input
                      defaultValue={it.action_required ?? ""}
                      placeholder="What needs to change"
                      disabled={!isEditable}
                      onBlur={(e) => {
                        const v = e.currentTarget.value || null;
                        if (v !== it.action_required)
                          updateItem.mutate({ id: it.id, patch: { action_required: v } });
                      }}
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      defaultValue={it.evidence_note ?? ""}
                      placeholder="Photo, invoice, doc…"
                      disabled={!isEditable}
                      onBlur={(e) => {
                        const v = e.currentTarget.value || null;
                        if (v !== it.evidence_note)
                          updateItem.mutate({ id: it.id, patch: { evidence_note: v } });
                      }}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}

function OpenPlanForm({
  onOpen,
  loading,
}: {
  onOpen: (date: string, summary: string | null) => void;
  loading: boolean;
}) {
  const defaultDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const [date, setDate] = useState(defaultDate);
  const [summary, setSummary] = useState("");
  return (
    <Card className="p-6 shadow-soft">
      <h3 className="font-serif text-lg font-semibold">Open a remediation plan</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        This will auto-generate a checklist from every criterion that scored below full marks.
        Submitting the plan creates a new inspection round (a new scorecard version) linked to this
        application.
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div>
          <Label>Resubmission deadline</Label>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <Label>Plan summary (optional)</Label>
          <Textarea
            rows={2}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="High-level remediation strategy…"
          />
        </div>
      </div>
      <div className="mt-4">
        <Button onClick={() => onOpen(date, summary || null)} disabled={!date || loading}>
          <ClipboardCheck className="mr-1 h-4 w-4" /> Open remediation plan
        </Button>
      </div>
    </Card>
  );
}
