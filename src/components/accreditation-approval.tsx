import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, CheckCircle2, XCircle, ShieldCheck, UserCheck } from "lucide-react";
import { toast } from "sonner";
import {
  DecisionReasonsPanel,
  decisionReasonsQueryKey,
  useDecisionReasons,
} from "@/components/accreditation-decision-reasons";

type App = {
  id: string;
  status: string;
  pass_status: "accredit" | "conditional" | "reject" | null;
  has_critical_failure: boolean;
  total_score: number | null;
  assessor_name: string | null;
  assessor_user_id: string | null;
  supervisor_name: string | null;
  supervisor_user_id: string | null;
  supervisor_decision: string | null;
  supervisor_notes: string | null;
  supervisor_decided_at: string | null;
  reviewer_notes: string | null;
  rejection_reason: string | null;
  valid_from: string | null;
  valid_until: string | null;
};

const decisionMeta = {
  approved: {
    label: "Approved",
    cls: "bg-success-soft text-success-ink border-success-soft",
    Icon: CheckCircle2,
  },
  rejected: {
    label: "Rejected",
    cls: "bg-destructive-soft text-destructive-soft-foreground border-destructive/40",
    Icon: XCircle,
  },
  pending: {
    label: "Pending sign-off",
    cls: "bg-warning-soft text-warning border-warning-soft",
    Icon: AlertTriangle,
  },
} as const;

const DECISION_FROM_SCORECARD = {
  accredit: { label: "Approve — Accredit residence", button: "Sign off: Accredit" },
  conditional: {
    label: "Approve — Conditional accreditation (conditions listed above)",
    button: "Sign off: Conditional accreditation",
  },
  reject: { label: "Reject — reasons taken from the score card", button: "Sign off: Reject" },
} as const;

export function ApprovalTab({
  applicationId,
  onOpenChecklist,
}: {
  applicationId: string;
  onOpenChecklist?: (requirementId: string) => void;
}) {
  const qc = useQueryClient();
  const reasons = useDecisionReasons(applicationId);

  const q = useQuery({
    queryKey: ["acc_approval", applicationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_applications")
        .select(
          "id, status, pass_status, has_critical_failure, total_score, assessor_name, assessor_user_id, supervisor_name, supervisor_user_id, supervisor_decision, supervisor_notes, supervisor_decided_at, reviewer_notes, rejection_reason, valid_from, valid_until",
        )
        .eq("id", applicationId)
        .single();
      if (error) throw error;
      return data as unknown as App;
    },
  });

  const save = useMutation({
    mutationFn: async (patch: Partial<App>) => {
      const { error } = await supabase
        .from("accreditation_applications")
        .update(patch as never)
        .eq("id", applicationId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["acc_approval", applicationId] });
      qc.invalidateQueries({ queryKey: ["accreditation_app", applicationId] });
      qc.invalidateQueries({ queryKey: decisionReasonsQueryKey(applicationId) });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  /** The decision follows the score card; the database writes the rejection reason from the failing items. */
  const submitSupervisor = async (
    outcome: "accredit" | "conditional" | "reject",
    name: string,
    notes: string,
  ) => {
    const { data: u } = await supabase.auth.getUser();
    const patch: Partial<App> = {
      supervisor_name: name,
      supervisor_decision: outcome === "reject" ? "rejected" : "approved",
      supervisor_notes: notes || null,
      supervisor_decided_at: new Date().toISOString(),
      supervisor_user_id: u?.user?.id ?? null,
    };
    if (outcome === "reject") {
      patch.status = "rejected";
    } else {
      const from = new Date();
      const until = new Date();
      until.setFullYear(until.getFullYear() + 1);
      patch.status = "accredited";
      patch.valid_from = from.toISOString().slice(0, 10);
      patch.valid_until = until.toISOString().slice(0, 10);
    }
    save.mutate(patch, {
      onSuccess: () =>
        toast.success(
          outcome === "accredit"
            ? "Application accredited"
            : outcome === "conditional"
              ? "Conditionally accredited — conditions recorded from the score card"
              : "Application rejected — reasons recorded from the score card",
        ),
    });
  };

  if (q.isLoading || !q.data) return <Skeleton className="h-96 w-full" />;
  const app = q.data;
  const decMeta = decisionMeta[(app.supervisor_decision as keyof typeof decisionMeta) ?? "pending"];
  const outcome = reasons.data?.canDecide ? reasons.data.outcome : null;

  return (
    <div className="space-y-6">
      {/* Assessor section */}
      <Card className="p-5 shadow-soft">
        <div className="mb-4 flex items-center gap-2">
          <UserCheck className="h-4 w-4 text-primary" />
          <h3 className="font-serif text-lg font-semibold">Assessor (Inspector)</h3>
        </div>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const { data: u } = await supabase.auth.getUser();
            save.mutate(
              {
                assessor_name: String(fd.get("assessor_name") ?? "") || null,
                assessor_user_id: u?.user?.id ?? null,
                reviewer_notes: String(fd.get("reviewer_notes") ?? "") || null,
              },
              { onSuccess: () => toast.success("Assessor recorded") },
            );
          }}
        >
          <div>
            <Label>Assessor full name *</Label>
            <Input
              name="assessor_name"
              defaultValue={app.assessor_name ?? ""}
              required
              maxLength={200}
            />
          </div>
          <div className="flex items-end text-xs text-muted-foreground">
            Save assigns the current signed-in user as the responsible inspector.
          </div>
          <div className="sm:col-span-2">
            <Label>Assessor findings & recommendation to supervisor</Label>
            <Textarea
              name="reviewer_notes"
              defaultValue={app.reviewer_notes ?? ""}
              rows={4}
              maxLength={2000}
              placeholder="Summarise inspection findings and what you recommend the supervisor decide."
            />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" variant="secondary">
              Save assessor record
            </Button>
          </div>
        </form>
      </Card>

      {/* Score card result + the items behind a Reject or Conditional result */}
      <DecisionReasonsPanel
        data={reasons.data}
        isLoading={reasons.isLoading}
        onOpenChecklist={onOpenChecklist}
      />

      {/* Supervisor section */}
      <Card className="p-5 shadow-soft">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <h3 className="font-serif text-lg font-semibold">Supervisor sign-off</h3>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${decMeta.cls}`}
          >
            <decMeta.Icon className="h-3.5 w-3.5" /> {decMeta.label}
          </span>
        </div>

        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const notes = String(fd.get("supervisor_notes") ?? "");
            const name = String(fd.get("supervisor_name") ?? "");
            if (!name) return toast.error("Supervisor name is required");
            if (!outcome) return toast.error("This application already has a decision on record.");
            submitSupervisor(outcome, name, notes);
          }}
        >
          <div>
            <Label>Supervisor full name *</Label>
            <Input
              name="supervisor_name"
              defaultValue={app.supervisor_name ?? ""}
              required
              maxLength={200}
            />
          </div>
          <div>
            <Label>Decision (from the score card)</Label>
            <p className="mt-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
              {outcome
                ? DECISION_FROM_SCORECARD[outcome].label
                : reasons.data?.mismatch
                  ? "Accredited — stays in place until an authorised review changes it"
                  : reasons.data && !reasons.data.canDecide
                    ? "Decision on record — see the result above"
                    : "Waiting for the score card…"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              The decision can't differ from the score card. To change it, update the answers on the
              Checklist.
            </p>
          </div>
          <div className="sm:col-span-2">
            <Label>Additional supervisor notes (optional)</Label>
            <Textarea
              name="supervisor_notes"
              defaultValue={app.supervisor_notes ?? ""}
              rows={3}
              maxLength={2000}
              placeholder="The reasons are listed from the score card automatically. Add anything else the residence should know."
            />
          </div>
          <div className="sm:col-span-2 flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              {app.supervisor_decided_at
                ? `Last decided ${new Date(app.supervisor_decided_at).toLocaleString()}`
                : "Not yet signed off."}
              {app.valid_until && ` · Valid until ${app.valid_until}`}
            </p>
            <Button
              type="submit"
              disabled={save.isPending || !outcome}
              variant={outcome === "reject" ? "destructive" : "default"}
            >
              {outcome
                ? DECISION_FROM_SCORECARD[outcome].button
                : reasons.data?.mismatch
                  ? "Accredited — review required"
                  : "Decision on record"}
            </Button>
          </div>
        </form>

        {app.rejection_reason && (
          <div className="mt-4 rounded-md border border-destructive/40 bg-destructive-soft p-3 text-xs text-destructive-soft-foreground">
            <p className="font-semibold">
              Rejection reason on record (written from the score card)
            </p>
            <p className="mt-0.5">{app.rejection_reason}</p>
          </div>
        )}
      </Card>

      <div className="text-xs text-muted-foreground">
        Approval workflow:{" "}
        <Badge variant="outline" className="mx-1">
          Assessor inspects
        </Badge>
        →
        <Badge variant="outline" className="mx-1">
          Scorecard computed
        </Badge>
        →
        <Badge variant="outline" className="mx-1">
          Supervisor signs off
        </Badge>
        → Residence accredited.
      </div>
    </div>
  );
}
