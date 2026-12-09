import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardCheck,
  History,
  Loader2,
  Save,
  Undo2,
  CircleX,
  Image as ImageIcon,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CLOSE_ISSUE_REASONS,
  closeReasonError,
  formatCloseReason,
} from "@/components/close-issue-reasons";
import { useServerFn } from "@tanstack/react-start";
import {
  notifyMaintenanceCompleted,
  type CompletionNotifyResult,
} from "@/lib/maintenance-completion-notify.functions";

type AuditRow = {
  id: string;
  action: string;
  summary: string;
  actor_email: string | null;
  created_at: string;
};

type WorkflowDialogProps = {
  requestId: string;
  requestTitle: string;
  status: string;
  dueAt: string | null;
  completedAt: string | null;
  completionApprovedAt: string | null;
  completionApprovalNotes: string | null;
  providerNotes?: string | null;
  completedByName?: string | null;
  finalCost?: number | null;
  trigger?: React.ReactNode;
};

const toDatetimeLocal = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

const fromDatetimeLocal = (value: string) => (value ? new Date(value).toISOString() : null);

export function MaintenanceWorkflowDialog({
  requestId,
  requestTitle,
  status,
  dueAt,
  completedAt,
  completionApprovedAt,
  completionApprovalNotes,
  providerNotes,
  completedByName,
  finalCost,
  trigger,
}: WorkflowDialogProps) {
  const qc = useQueryClient();
  const notifyCompleted = useServerFn(notifyMaintenanceCompleted);
  const [open, setOpen] = useState(false);
  const [dueValue, setDueValue] = useState(toDatetimeLocal(dueAt));
  const [approvalNotes, setApprovalNotes] = useState(completionApprovalNotes ?? "");
  const [workNotes, setWorkNotes] = useState(providerNotes ?? "");
  const [doneBy, setDoneBy] = useState(completedByName ?? "");
  const [cost, setCost] = useState(finalCost != null ? String(finalCost) : "");
  const [reviewed, setReviewed] = useState(false);
  const [reworkNotes, setReworkNotes] = useState("");
  const [closeReason, setCloseReason] = useState("");
  const [closeNote, setCloseNote] = useState("");

  const auditQ = useQuery({
    enabled: open,
    queryKey: ["maintenance-request-audit", requestId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("maintenance_request_audit")
        .select("id, action, summary, actor_email, created_at")
        .eq("request_id", requestId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as AuditRow[];
    },
  });

  const reviewQ = useQuery({
    enabled: open,
    queryKey: ["maintenance-completion-review", requestId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("maintenance_requests")
        .select(
          "provider_notes, completed_by_name, final_cost, completed_at, provider_acknowledged_at, provider_accepted_by, photo_paths",
        )
        .eq("id", requestId)
        .maybeSingle();
      if (error) throw error;
      const paths = (data?.photo_paths ?? []) as string[];
      const photos: Array<{ path: string; url: string }> = [];
      for (const p of paths) {
        const { data: signed } = await supabase.storage
          .from("maintenance-photos")
          .createSignedUrl(p, 3600);
        if (signed?.signedUrl) photos.push({ path: p, url: signed.signedUrl });
      }
      return { row: data, photos };
    },
  });

  const review = reviewQ.data?.row ?? null;
  const reviewPhotos = reviewQ.data?.photos ?? [];
  const completed = status === "completed" || Boolean(completedAt);
  const approved = Boolean(completionApprovedAt);
  const statusLabel = useMemo(() => status.replaceAll("_", " "), [status]);

  const saveDue = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("maintenance_requests")
        .update({ due_at: fromDatetimeLocal(dueValue) })
        .eq("id", requestId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["table", "maintenance_requests"] });
      auditQ.refetch();
      toast.success("Due date updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const markCompleted = useMutation({
    mutationFn: async () => {
      const now = new Date().toISOString();
      const { error } = await supabase
        .from("maintenance_requests")
        .update({
          status: "completed",
          completed_at: now,
          completion_submitted_at: now,
          provider_notes: workNotes || null,
          completed_by_name: doneBy || null,
          final_cost: cost ? Number(cost) : null,
        })
        .eq("id", requestId);
      if (error) throw error;
      // Notify the student and the person who reported it, with technician,
      // notes, final cost and completion photos.
      return notifyCompleted({ data: { requestId } }).catch((e: Error) => {
        console.error("Completion notice failed", e);
        return null;
      });
    },
    onSuccess: (notice: CompletionNotifyResult | null) => {
      qc.invalidateQueries({ queryKey: ["table", "maintenance_requests"] });
      auditQ.refetch();
      const reached = notice?.recipients?.filter((r) => r.sent).length ?? 0;
      toast.success(
        reached
          ? `Marked as completed — notified ${reached} recipient${reached === 1 ? "" : "s"}`
          : "Marked as completed",
      );
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const approveCompletion = useMutation({
    mutationFn: async () => {
      const { data: userRes } = await supabase.auth.getUser();
      const userId = userRes.user?.id;
      if (!userId) throw new Error("Sign in again to approve completion");
      const { error } = await supabase
        .from("maintenance_requests")
        .update({
          status: "paid",
          completion_approved_at: new Date().toISOString(),
          completion_approved_by: userId,
          completion_approval_notes: approvalNotes || null,
        })
        .eq("id", requestId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["table", "maintenance_requests"] });
      auditQ.refetch();
      toast.success("Completion approved — job closed");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const closeIssue = useMutation({
    mutationFn: async () => {
      const problem = closeReasonError(closeReason, closeNote);
      if (problem) throw new Error(problem);
      const { error } = await supabase.rpc("close_maintenance_request", {
        _request_id: requestId,
        _reason: formatCloseReason(closeReason, closeNote),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["table", "maintenance_requests"] });
      auditQ.refetch();
      toast.success("Issue closed");
      setCloseReason("");
      setCloseNote("");
      setOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const sendBack = useMutation({
    mutationFn: async () => {
      if (!reworkNotes.trim()) throw new Error("Add a note explaining what the provider must redo");
      const { error } = await supabase
        .from("maintenance_requests")
        .update({
          status: "in_progress",
          completed_at: null,
          completion_approved_at: null,
          completion_approved_by: null,
          completion_approval_notes: `Sent back for rework: ${reworkNotes.trim()}`,
        })
        .eq("id", requestId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["table", "maintenance_requests"] });
      auditQ.refetch();
      reviewQ.refetch();
      setReviewed(false);
      setReworkNotes("");
      toast.success("Sent back to the provider for rework");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="ghost" size="icon" title="Workflow and audit history">
            <ClipboardCheck className="h-4 w-4" />
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Maintenance workflow</DialogTitle>
          <DialogDescription>{requestTitle}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
          <section className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="capitalize">
                {statusLabel}
              </Badge>
              {completed ? (
                <Badge className="bg-primary/10 text-primary">Completion sent</Badge>
              ) : null}
              {approved ? (
                <Badge className="bg-accent text-accent-foreground">Approved</Badge>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="maintenance-due">Due date and time</Label>
              <div className="flex gap-2">
                <Input
                  id="maintenance-due"
                  type="datetime-local"
                  value={dueValue}
                  onChange={(e) => setDueValue(e.target.value)}
                />
                <Button
                  variant="outline"
                  onClick={() => saveDue.mutate()}
                  disabled={saveDue.isPending}
                >
                  {saveDue.isPending ? (
                    <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="mr-1 h-4 w-4" />
                  )}
                  Save
                </Button>
              </div>
            </div>

            <div className="space-y-2 rounded-md border p-3">
              <Label htmlFor="work-notes">Mark the job as completed</Label>
              <Textarea
                id="work-notes"
                rows={3}
                value={workNotes}
                onChange={(e) => setWorkNotes(e.target.value)}
                placeholder="What was fixed, parts used, follow-up needed…"
              />
              <div className="flex gap-2">
                <Input
                  value={doneBy}
                  onChange={(e) => setDoneBy(e.target.value)}
                  placeholder="Completed by (name)"
                />
                <Input
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  type="number"
                  step="0.01"
                  placeholder="Final cost (ZAR)"
                  className="w-40"
                />
              </div>
              <Button
                variant="secondary"
                onClick={() => markCompleted.mutate()}
                disabled={markCompleted.isPending}
              >
                {markCompleted.isPending ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <ClipboardCheck className="mr-1 h-4 w-4" />
                )}
                {completed ? "Update completion details" : "Mark as completed"}
              </Button>
            </div>

            <div className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">Admin review &amp; close-out</span>
                {approved ? (
                  <Badge className="bg-accent text-accent-foreground">Closed</Badge>
                ) : (
                  <Badge variant="outline">Pending review</Badge>
                )}
              </div>

              {reviewQ.isLoading ? (
                <div className="flex justify-center p-4">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                </div>
              ) : !completed ? (
                <p className="text-xs text-muted-foreground">
                  The provider must submit completion before it can be reviewed and closed.
                </p>
              ) : (
                <div className="space-y-2 text-sm">
                  <div className="rounded-md bg-background p-2">
                    <p className="text-xs text-muted-foreground">Provider notes</p>
                    <p className="whitespace-pre-wrap">
                      {review?.provider_notes?.trim() || "— none submitted —"}
                    </p>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-md bg-background p-2">
                      <p className="text-xs text-muted-foreground">Completed by</p>
                      <p>{review?.completed_by_name || "—"}</p>
                    </div>
                    <div className="rounded-md bg-background p-2">
                      <p className="text-xs text-muted-foreground">Final cost</p>
                      <p>
                        {review?.final_cost != null
                          ? `R ${Number(review.final_cost).toFixed(2)}`
                          : "— not captured —"}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-md bg-background p-2">
                    <p className="mb-1 flex items-center gap-1 text-xs text-muted-foreground">
                      <ImageIcon className="h-3 w-3" /> Completion photos ({reviewPhotos.length})
                    </p>
                    {reviewPhotos.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No photos uploaded — consider sending the job back before closing.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {reviewPhotos.map((p) => (
                          <a
                            key={p.path}
                            href={p.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block"
                          >
                            <img
                              src={p.url}
                              alt="Completion evidence"
                              loading="lazy"
                              className="h-16 w-16 rounded-md border object-cover"
                            />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="approval-notes">Completion approval notes</Label>
                <Textarea
                  id="approval-notes"
                  rows={3}
                  value={approvalNotes}
                  onChange={(e) => setApprovalNotes(e.target.value)}
                  placeholder="Quality check, cost approval, follow-up notes…"
                />
              </div>

              {!approved ? (
                <label className="flex items-start gap-2 text-sm">
                  <Checkbox
                    checked={reviewed}
                    onCheckedChange={(v) => setReviewed(v === true)}
                    disabled={!completed}
                    aria-label="Confirm review of completion evidence"
                  />
                  <span>I reviewed the provider’s notes, final cost and completion photos.</span>
                </label>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() => approveCompletion.mutate()}
                  disabled={!completed || approved || !reviewed || approveCompletion.isPending}
                >
                  {approveCompletion.isPending ? (
                    <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                  ) : (
                    <ClipboardCheck className="mr-1 h-4 w-4" />
                  )}
                  {approved ? "Approved & closed" : "Approve & close job"}
                </Button>
                {completed && !approved ? (
                  <Button
                    variant="outline"
                    onClick={() => sendBack.mutate()}
                    disabled={sendBack.isPending}
                  >
                    {sendBack.isPending ? (
                      <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                    ) : (
                      <Undo2 className="mr-1 h-4 w-4" />
                    )}
                    Send back for rework
                  </Button>
                ) : null}
              </div>

              {!approved && status !== "cancelled" ? (
                <div className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 p-3">
                  <div>
                    <p className="text-sm font-medium">Close this issue now</p>
                    <p className="text-xs text-muted-foreground">
                      Use it when the problem is already sorted and no provider is needed. Say how
                      it was solved.
                    </p>
                  </div>
                  <Select value={closeReason} onValueChange={setCloseReason}>
                    <SelectTrigger aria-label="Reason for closing this issue">
                      <SelectValue placeholder="Why is this being closed?" />
                    </SelectTrigger>
                    <SelectContent>
                      {CLOSE_ISSUE_REASONS.map((r) => (
                        <SelectItem key={r.value} value={r.value}>
                          {r.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Textarea
                    rows={2}
                    value={closeNote}
                    onChange={(e) => setCloseNote(e.target.value.slice(0, 500))}
                    placeholder={
                      closeReason === "other" ? "What happened?" : "Add a note (optional)"
                    }
                  />
                  <Button
                    variant="destructive"
                    onClick={() => closeIssue.mutate()}
                    disabled={
                      closeIssue.isPending || Boolean(closeReasonError(closeReason, closeNote))
                    }
                  >
                    {closeIssue.isPending ? (
                      <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                    ) : (
                      <CircleX className="mr-1 h-4 w-4" />
                    )}
                    Close issue
                  </Button>
                </div>
              ) : null}

              {completed && !approved ? (
                <Textarea
                  rows={2}
                  value={reworkNotes}
                  onChange={(e) => setReworkNotes(e.target.value)}
                  placeholder="Reason for sending the job back to the provider…"
                />
              ) : null}
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <History className="h-4 w-4 text-primary" /> Audit history
            </div>
            <div className="max-h-[44vh] space-y-2 overflow-y-auto rounded-md border p-2">
              {auditQ.isLoading ? (
                <div className="flex justify-center p-6">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : (auditQ.data ?? []).length === 0 ? (
                <div className="p-6 text-center text-sm text-muted-foreground">
                  No workflow history recorded yet.
                </div>
              ) : (
                (auditQ.data ?? []).map((item) => (
                  <div key={item.id} className="rounded-md bg-muted/40 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium capitalize">
                        {item.action.replaceAll("_", " ")}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(item.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{item.summary}</p>
                    {item.actor_email ? (
                      <p className="mt-1 text-xs text-muted-foreground">By {item.actor_email}</p>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
