import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getStaffApprovalBatch,
  decideStaffStudents,
  submitStaffBatch,
  decideStaffBatch,
  type StaffBatchDetail,
} from "@/lib/staff-approvals.functions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Loader2, ArrowLeft, Check, X, AlertTriangle, Send } from "lucide-react";

export const Route = createFileRoute("/staff/batches/$batchId")({
  head: () => ({
    meta: [
      { title: "Review funded students — Grow-Link staff portal" },
      { name: "description", content: "Approve or exclude each funded student before the month is released." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StaffBatchPage,
});

const rands = (v: number) => `R${v.toLocaleString("en-ZA", { maximumFractionDigits: 0 })}`;

const DECISION_BADGE: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  approved: { label: "Approved", variant: "default" },
  rejected: { label: "Excluded", variant: "destructive" },
  mixed: { label: "Partly decided", variant: "outline" },
  pending: { label: "Not decided", variant: "secondary" },
};

function StaffBatchPage() {
  const { batchId } = useParams({ from: "/staff/batches/$batchId" });
  const load = useServerFn(getStaffApprovalBatch);
  const decideStudents = useServerFn(decideStaffStudents);
  const submit = useServerFn(submitStaffBatch);
  const decide = useServerFn(decideStaffBatch);

  const [detail, setDetail] = useState<StaffBatchDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [reason, setReason] = useState("");

  const refresh = async () => {
    setError(null);
    try {
      const next = await load({ data: { batchId } });
      setDetail(next);
      setSelected(new Set());
    } catch (e: any) {
      setError(e?.message ?? "Could not load this funding batch.");
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batchId]);

  const students = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!detail) return [];
    if (!q) return detail.students;
    return detail.students.filter(
      (s) => s.name.toLowerCase().includes(q) || (s.studentNumber ?? "").toLowerCase().includes(q),
    );
  }, [detail, search]);

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectedLineIds = useMemo(() => {
    if (!detail) return [];
    return detail.students.filter((s) => selected.has(s.key)).flatMap((s) => s.lines.map((l) => l.id));
  }, [detail, selected]);

  const run = async (fn: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(success);
      await refresh();
    } catch (e: any) {
      toast.error(e?.message ?? "That did not work.");
    } finally {
      setBusy(false);
    }
  };

  const decideSelected = (decision: "approve" | "reject") => {
    if (!selectedLineIds.length) return toast.error("Select at least one student first.");
    void run(
      () => decideStudents({ data: { batchId, itemIds: selectedLineIds, decision } }),
      decision === "approve" ? "Students approved" : "Students excluded from this month",
    );
  };

  const approveAll = () => {
    if (!detail) return;
    const ids = detail.students.filter((s) => !s.blocked).flatMap((s) => s.lines.map((l) => l.id));
    if (!ids.length) return toast.error("There is nothing to approve.");
    void run(() => decideStudents({ data: { batchId, itemIds: ids, decision: "approve" } }), "All students approved");
  };

  if (error) {
    return (
      <Card className="border-destructive/40">
        <CardContent className="flex items-start gap-2 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 text-destructive" />
          <div className="space-y-3">
            <p>{error}</p>
            <Button variant="outline" size="sm" asChild>
              <Link to="/staff">Back to approvals</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!detail) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <Link to="/staff">
          <ArrowLeft className="mr-1 h-4 w-4" /> All approvals
        </Link>
      </Button>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="font-serif text-xl">{detail.universityName}</CardTitle>
          <CardDescription>
            {detail.periodLabel}
            {detail.funderName ? ` · ${detail.funderName}` : ""} · {detail.reference}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">Students</dt>
              <dd className="text-lg font-semibold">{detail.totals.students}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Approved lines</dt>
              <dd className="text-lg font-semibold">{detail.totals.approved}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Excluded lines</dt>
              <dd className="text-lg font-semibold">{detail.totals.rejected}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Month total</dt>
              <dd className="text-lg font-semibold">{rands(detail.totals.amount)}</dd>
            </div>
          </dl>

          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={approveAll} disabled={busy}>
              <Check className="mr-1 h-4 w-4" /> Approve every student
            </Button>
            <Button size="sm" variant="outline" onClick={() => decideSelected("approve")} disabled={busy}>
              Approve selected ({selected.size})
            </Button>
            <Button size="sm" variant="outline" onClick={() => decideSelected("reject")} disabled={busy}>
              <X className="mr-1 h-4 w-4" /> Exclude selected
            </Button>
          </div>

          {detail.canSubmit ? (
            <div className="rounded-md border bg-muted/40 p-3 text-sm">
              <p className="mb-2 text-muted-foreground">
                When the list is correct, send it for the final institution approval.
              </p>
              <Button
                size="sm"
                disabled={busy}
                onClick={() => void run(() => submit({ data: { batchId } }), "Sent for approval")}
              >
                <Send className="mr-1 h-4 w-4" /> Send for approval
              </Button>
            </div>
          ) : null}

          {detail.awaitingDecision ? (
            <div className="space-y-2 rounded-md border bg-muted/40 p-3 text-sm">
              <p className="text-muted-foreground">
                This month is waiting for a final decision. Approving releases funding for every approved student.
                {detail.preparedByMe
                  ? " You prepared or sent this list, so a second staff member must approve it."
                  : ""}
              </p>
              <Textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (required when sending back, at least 10 characters)"
                rows={2}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => decide({ data: { batchId, decision: "approve", reason: reason || null } }),
                      "Month approved",
                    )
                  }
                >
                  <Check className="mr-1 h-4 w-4" /> Approve this month
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={busy}
                  onClick={() =>
                    void run(() => decide({ data: { batchId, decision: "reject", reason } }), "Sent back for changes")
                  }
                >
                  <X className="mr-1 h-4 w-4" /> Send back
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="flex items-center gap-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or student number"
          className="max-w-sm"
        />
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            setSelected((prev) => (prev.size === students.length ? new Set() : new Set(students.map((s) => s.key))))
          }
        >
          {selected.size === students.length && students.length > 0 ? "Clear selection" : "Select all shown"}
        </Button>
      </div>

      <div className="space-y-2">
        {students.map((s) => {
          const badge = DECISION_BADGE[s.decided]!;
          return (
            <Card key={s.key} className={s.blocked ? "border-destructive/40" : undefined}>
              <CardContent className="flex flex-wrap items-start gap-3 p-4">
                <Checkbox
                  checked={selected.has(s.key)}
                  onCheckedChange={() => toggle(s.key)}
                  aria-label={`Select ${s.name}`}
                  className="mt-1"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{s.name}</span>
                    {s.studentNumber ? (
                      <span className="text-xs text-muted-foreground">{s.studentNumber}</span>
                    ) : null}
                    {s.funderName ? <Badge variant="secondary">{s.funderName}</Badge> : null}
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                  </div>
                  <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                    {s.lines.map((l) => (
                      <li key={l.id} className="flex flex-wrap items-center gap-2">
                        <span className="capitalize">{l.category.replace(/_/g, " ")}</span>
                        <span className="font-medium text-foreground">{rands(l.amount)}</span>
                        {l.beneficiary ? <span>· {l.beneficiary}</span> : null}
                        {l.bankStatus && l.bankStatus !== "verified" && l.bankStatus !== "not_applicable" ? (
                          <span className="text-destructive">· bank details {l.bankStatus}</span>
                        ) : null}
                        {l.status === "rejected" ? <span className="text-destructive">· excluded</span> : null}
                        {l.issues.length ? <span className="text-destructive">· {l.issues.join("; ")}</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="text-right">
                  <div className="text-sm font-semibold">{rands(s.total)}</div>
                  <div className="mt-2 flex gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || s.blocked}
                      onClick={() =>
                        void run(
                          () =>
                            decideStudents({
                              data: { batchId, itemIds: s.lines.map((l) => l.id), decision: "approve" },
                            }),
                          `${s.name} approved`,
                        )
                      }
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () =>
                            decideStudents({
                              data: { batchId, itemIds: s.lines.map((l) => l.id), decision: "reject" },
                            }),
                          `${s.name} excluded`,
                        )
                      }
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
        {students.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No funded students match that search.
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
