import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Loader2, ShieldCheck } from "lucide-react";
import {
  cancelPayout,
  decidePayout,
  getPayoutApprovals,
  savePayoutApprovalRules,
  type PayoutApproval,
  type PayoutRule,
} from "@/lib/payout-approvals.functions";

export const Route = createFileRoute("/admin/payout-approvals")({
  head: () => ({
    meta: [
      { title: "Payout approvals — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Set per-escrow disbursement approval rules and sign off each Grow-Link Pay payout before funds move.",
      },
      { property: "og:title", content: "Payout approvals — Grow-Link Pay" },
      {
        property: "og:description",
        content: "Escrow agent and finance sign-off for every disbursement.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const zar = (n: number) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmt = (ts: string | null) =>
  ts ? new Date(ts).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : "—";

function Page() {
  const qc = useQueryClient();
  const overviewFn = useServerFn(getPayoutApprovals);
  const saveRulesFn = useServerFn(savePayoutApprovalRules);
  const decideFn = useServerFn(decidePayout);
  const cancelFn = useServerFn(cancelPayout);

  const [drafts, setDrafts] = useState<Record<string, Partial<PayoutRule>>>({});
  const [deciding, setDeciding] = useState<{
    approval: PayoutApproval;
    as: "agent" | "finance";
    decision: "approved" | "rejected";
  } | null>(null);
  const [notes, setNotes] = useState("");

  const overview = useQuery({
    queryKey: ["payout-approvals"],
    queryFn: () => overviewFn({ data: undefined as never }),
  });
  const data = overview.data;
  const invalidate = () => qc.invalidateQueries({ queryKey: ["payout-approvals"] });
  const fail = (e: unknown) =>
    toast.error(e instanceof Error ? e.message : "Something went wrong.");

  const saveRules = useMutation({
    mutationFn: (rule: PayoutRule) =>
      saveRulesFn({
        data: {
          accountId: rule.accountId,
          requireAgentApproval: rule.requireAgentApproval,
          requireFinanceApproval: rule.requireFinanceApproval,
          autoApproveBelow: rule.autoApproveBelow,
        },
      }),
    onSuccess: () => {
      toast.success("Payout rules saved.");
      setDrafts({});
      invalidate();
    },
    onError: fail,
  });

  const decide = useMutation({
    mutationFn: () =>
      decideFn({
        data: {
          approvalId: deciding!.approval.id,
          as: deciding!.as,
          decision: deciding!.decision,
          notes,
        },
      }),
    onSuccess: (r) => {
      toast.success(
        r.status === "approved"
          ? "Payout approved — it can now be released."
          : r.status === "rejected"
            ? "Payout rejected."
            : "Sign-off recorded. Still awaiting the other approver.",
      );
      setDeciding(null);
      setNotes("");
      invalidate();
    },
    onError: fail,
  });

  const cancel = useMutation({
    mutationFn: (approvalId: string) => cancelFn({ data: { approvalId } }),
    onSuccess: () => {
      toast.success("Payout request cancelled.");
      invalidate();
    },
    onError: fail,
  });

  const merged = useMemo(
    () => (data?.rules ?? []).map((r) => ({ ...r, ...(drafts[r.accountId] ?? {}) }) as PayoutRule),
    [data?.rules, drafts],
  );
  const pending = (data?.approvals ?? []).filter((a) => a.status === "pending");
  const settled = (data?.approvals ?? []).filter((a) => a.status !== "pending");

  const canAct = (a: PayoutApproval, as: "agent" | "finance") =>
    as === "agent"
      ? a.requireAgent && !a.agentDecision && a.agentUserId === data?.userId
      : a.requireFinance && !a.financeDecision && !!data?.isFinance;

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Payout approvals"
        description="Per-escrow disbursement rules: the assigned escrow agent — and optionally the finance office — must approve each payout before funds move."
      />

      <Tabs defaultValue="queue">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="queue">
            Queue {pending.length ? `(${pending.length})` : ""}
          </TabsTrigger>
          <TabsTrigger value="rules">Approval rules</TabsTrigger>
          <TabsTrigger value="history">Decided</TabsTrigger>
        </TabsList>

        <TabsContent value="queue" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4" /> Awaiting sign-off
              </CardTitle>
              <CardDescription>
                Releases stay blocked until every required signatory approves.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {overview.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : pending.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No payouts are waiting for approval.
                </p>
              ) : (
                pending.map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border p-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="font-medium">
                        {zar(a.amount)} · {a.escrowAccountName ?? "Escrow account"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {a.reference ?? "—"} · {a.studentName ?? "No student"} · requested{" "}
                        {fmt(a.createdAt)}
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {a.requireAgent && (
                          <Badge variant={a.agentDecision === "approved" ? "default" : "secondary"}>
                            Agent{a.agentName ? ` (${a.agentName})` : ""}:{" "}
                            {a.agentDecision ?? "pending"}
                          </Badge>
                        )}
                        {a.requireFinance && (
                          <Badge
                            variant={a.financeDecision === "approved" ? "default" : "secondary"}
                          >
                            Finance: {a.financeDecision ?? "pending"}
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(["agent", "finance"] as const).map((as) =>
                        canAct(a, as) ? (
                          <div key={as} className="flex gap-2">
                            <Button
                              size="sm"
                              onClick={() => {
                                setDeciding({ approval: a, as, decision: "approved" });
                                setNotes("");
                              }}
                            >
                              Approve as {as}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setDeciding({ approval: a, as, decision: "rejected" });
                                setNotes("");
                              }}
                            >
                              Reject
                            </Button>
                          </div>
                        ) : null,
                      )}
                      {data?.isFinance && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => cancel.mutate(a.id)}
                          disabled={cancel.isPending}
                        >
                          Cancel
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="rules" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Per-escrow approval rules</CardTitle>
              <CardDescription>
                {data?.isFinance
                  ? "Choose who must sign off payouts on each escrow account. Payouts under the threshold are released without sign-off."
                  : "Only a finance officer or super admin can change these rules."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {overview.isLoading ? (
                <Skeleton className="h-40 w-full" />
              ) : merged.length === 0 ? (
                <p className="text-sm text-muted-foreground">No escrow accounts yet.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Escrow account</TableHead>
                      <TableHead>Agent approval</TableHead>
                      <TableHead>Finance approval</TableHead>
                      <TableHead>Auto-approve below</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {merged.map((r) => {
                      const dirty = !!drafts[r.accountId];
                      const patch = (p: Partial<PayoutRule>) =>
                        setDrafts((d) => ({
                          ...d,
                          [r.accountId]: { ...(d[r.accountId] ?? {}), ...p },
                        }));
                      return (
                        <TableRow key={r.accountId}>
                          <TableCell className="align-top">
                            <div className="font-medium">{r.accountName}</div>
                            <div className="text-xs text-muted-foreground">
                              {r.status} · agent: {r.agentName ?? "none assigned"}
                            </div>
                          </TableCell>
                          <TableCell className="align-top">
                            <div className="flex items-center gap-2">
                              <Switch
                                checked={r.requireAgentApproval}
                                disabled={!data?.isFinance}
                                onCheckedChange={(v) => patch({ requireAgentApproval: v })}
                                aria-label={`Require agent approval on ${r.accountName}`}
                              />
                              <span className="text-sm">
                                {r.requireAgentApproval ? "Required" : "Not required"}
                              </span>
                            </div>
                            {r.requireAgentApproval && !r.agentUserId && (
                              <div className="mt-1 text-xs text-destructive">
                                Assign an escrow agent first.
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="align-top">
                            <div className="flex items-center gap-2">
                              <Switch
                                checked={r.requireFinanceApproval}
                                disabled={!data?.isFinance}
                                onCheckedChange={(v) => patch({ requireFinanceApproval: v })}
                                aria-label={`Require finance approval on ${r.accountName}`}
                              />
                              <span className="text-sm">
                                {r.requireFinanceApproval ? "Required" : "Optional"}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="align-top">
                            <Label className="sr-only" htmlFor={`thr-${r.accountId}`}>
                              Auto-approve below
                            </Label>
                            <Input
                              id={`thr-${r.accountId}`}
                              className="w-32"
                              type="number"
                              min={0}
                              step="0.01"
                              disabled={!data?.isFinance}
                              value={String(r.autoApproveBelow ?? 0)}
                              onChange={(e) =>
                                patch({ autoApproveBelow: Number(e.target.value || 0) })
                              }
                            />
                          </TableCell>
                          <TableCell className="align-top text-right">
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                disabled={!dirty || !data?.isFinance || saveRules.isPending}
                                onClick={() => saveRules.mutate(r)}
                              >
                                {saveRules.isPending && (
                                  <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                                )}{" "}
                                Save
                              </Button>
                              {dirty && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    setDrafts((d) => {
                                      const next = { ...d };
                                      delete next[r.accountId];
                                      return next;
                                    })
                                  }
                                >
                                  Reset
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Decided payouts</CardTitle>
              <CardDescription>Every payout sign-off, newest first.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {settled.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing decided yet.</p>
              ) : (
                settled.map((a) => (
                  <div key={a.id} className="rounded-md border border-border p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">
                        {zar(a.amount)} · {a.escrowAccountName ?? "Escrow"}
                      </span>
                      <Badge variant={a.status === "approved" ? "default" : "destructive"}>
                        {a.status}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {a.reference ?? "—"} · agent {a.agentDecision ?? "n/a"}{" "}
                      {fmt(a.agentDecidedAt)} · finance {a.financeDecision ?? "n/a"}{" "}
                      {fmt(a.financeDecidedAt)}
                    </div>
                    {(a.agentNotes || a.financeNotes) && (
                      <div className="mt-1 text-xs">{a.financeNotes ?? a.agentNotes}</div>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!deciding} onOpenChange={(o) => !o && setDeciding(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {deciding?.decision === "approved" ? "Approve payout" : "Reject payout"}
            </DialogTitle>
            <DialogDescription>
              {deciding
                ? `${zar(deciding.approval.amount)} on ${deciding.approval.escrowAccountName ?? "this escrow account"} — signing as ${deciding.as}.`
                : ""}
              {deciding?.decision === "rejected"
                ? " Give a written reason (at least 10 characters)."
                : ""}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes for the audit trail"
            rows={4}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeciding(null)}>
              Cancel
            </Button>
            <Button onClick={() => decide.mutate()} disabled={decide.isPending}>
              {decide.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {deciding?.decision === "approved" ? "Approve" : "Reject"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
