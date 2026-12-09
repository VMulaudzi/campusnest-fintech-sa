import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Loader2, RefreshCw, Unlock } from "lucide-react";
import {
  getPaymentRecords,
  resyncPaymentStatus,
  retriggerAssessmentUnlock,
  type PaymentRecord,
} from "@/lib/payment-admin.functions";

export const Route = createFileRoute("/admin/payments")({
  head: () => ({
    meta: [
      { title: "Payment records — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Review every Grow-Link payment record, its test or live status, refunds, and manually re-trigger assessment unlocks.",
      },
      { property: "og:title", content: "Payment records — Grow-Link Admin" },
      {
        property: "og:description",
        content: "Admin review of payment records, statuses and manual unlocks.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="audit_log">
      <Page />
    </RequireModule>
  ),
});

const rand = (cents: number | null) =>
  cents == null ? "—" : `R${(cents / 100).toLocaleString("en-ZA")}`;
const fmt = (ts: string | null) =>
  ts ? new Date(ts).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : "—";

function statusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (["paid", "completed", "active", "trialing"].includes(status)) return "secondary";
  if (["refunded", "chargeback", "past_due", "canceled", "failed"].includes(status))
    return "destructive";
  return "outline";
}

function Page() {
  const fetchRecords = useServerFn(getPaymentRecords);
  const unlockFn = useServerFn(retriggerAssessmentUnlock);
  const resyncFn = useServerFn(resyncPaymentStatus);

  const [environment, setEnvironment] = useState<"all" | "sandbox" | "live">("all");
  const [kind, setKind] = useState<"all" | "assessment" | "placement" | "subscription">("all");
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState<PaymentRecord | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["admin-payment-records", environment],
    queryFn: () => fetchRecords({ data: { environment } }),
  });

  const records = query.data?.records;
  const totals = query.data?.totals;

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (records ?? []).filter((row) => {
      if (kind !== "all" && row.kind !== kind) return false;
      if (!term) return true;
      return [
        row.userEmail,
        row.userName,
        row.paddleTransactionId,
        row.paddleSubscriptionId,
        row.description,
        row.status,
      ].some((value) => value?.toLowerCase().includes(term));
    });
  }, [records, kind, search]);

  const runUnlock = async () => {
    if (!target) return;
    setBusy("unlock");
    try {
      await unlockFn({ data: { purchaseId: target.id.split(":")[1]!, reason } });
      toast.success("Assessment unlock re-triggered.");
      setTarget(null);
      setReason("");
      await query.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The unlock could not be re-triggered.");
    } finally {
      setBusy(null);
    }
  };

  const runResync = async (row: PaymentRecord) => {
    if (!row.paddleTransactionId || row.kind === "subscription") return;
    setBusy(row.id);
    try {
      const result = await resyncFn({
        data: {
          kind: row.kind as "assessment" | "placement",
          recordId: row.id.split(":")[1]!,
          transactionId: row.paddleTransactionId,
          environment: row.environment,
        },
      });
      toast.success(`Status synced: ${result.status}`);
      await query.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The status could not be synced.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment records"
        description="Review every payment taken through Grow-Link, check whether it was a test or live transaction, and re-trigger an assessment unlock when a provider was charged but not granted access."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Collected", value: rand(totals?.grossCents ?? 0) },
          { label: "Refunded", value: rand(totals?.refundedCents ?? 0) },
          { label: "Assessments unlocked", value: String(totals?.assessmentUnlocked ?? 0) },
          { label: "Needs attention", value: String(totals?.flagged ?? 0) },
        ].map((item) => (
          <Card key={item.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {item.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{item.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>All records</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search email, name or transaction"
              className="w-full sm:w-64"
              aria-label="Search payment records"
            />
            <Select
              value={environment}
              onValueChange={(value) => setEnvironment(value as typeof environment)}
            >
              <SelectTrigger className="w-36" aria-label="Filter by environment">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All modes</SelectItem>
                <SelectItem value="sandbox">Test</SelectItem>
                <SelectItem value="live">Live</SelectItem>
              </SelectContent>
            </Select>
            <Select value={kind} onValueChange={(value) => setKind(value as typeof kind)}>
              <SelectTrigger className="w-40" aria-label="Filter by record type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="assessment">Assessments</SelectItem>
                <SelectItem value="placement">Placement fees</SelectItem>
                <SelectItem value="subscription">Subscriptions</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="icon"
              onClick={() => query.refetch()}
              aria-label="Refresh records"
            >
              <RefreshCw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {query.isLoading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No payment records match these filters.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Unlocked</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap text-sm">
                      {fmt(row.createdAt)}
                    </TableCell>
                    <TableCell className="text-sm">
                      <div className="font-medium">{row.userName ?? "Unknown"}</div>
                      <div className="text-xs text-muted-foreground">
                        {row.userEmail ?? row.userId ?? "—"}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      <div>{row.description}</div>
                      <div className="text-xs text-muted-foreground">
                        {row.paddleTransactionId ?? row.paddleSubscriptionId ?? "—"}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={row.environment === "live" ? "default" : "outline"}>
                        {row.environment === "live" ? "Live" : "Test"}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{rand(row.amountCents)}</TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(row.status)}>{row.status}</Badge>
                      {row.flagged && (
                        <Badge variant="destructive" className="ml-1">
                          Flagged
                        </Badge>
                      )}
                      {row.refundedAt && (
                        <div className="mt-1 text-xs text-muted-foreground">
                          {row.refundReason ?? "Reversed"}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm">
                      {row.kind === "assessment" ? fmt(row.consumedAt) : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        {row.paddleTransactionId && row.kind !== "subscription" && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy === row.id}
                            onClick={() => runResync(row)}
                          >
                            {busy === row.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5" />
                            )}
                            <span className="ml-1 hidden sm:inline">Sync</span>
                          </Button>
                        )}
                        {row.unlockable && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setTarget(row);
                              setReason("");
                            }}
                          >
                            <Unlock className="h-3.5 w-3.5" />
                            <span className="ml-1 hidden sm:inline">Unlock</span>
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!target} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Re-trigger assessment unlock</DialogTitle>
            <DialogDescription>
              This marks the purchase as paid and unused again, so{" "}
              {target?.userEmail ?? "this provider"} can start their self-accreditation assessment.
              The action is recorded in the audit log.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="unlock-reason">Reason</Label>
            <Textarea
              id="unlock-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="e.g. Payment succeeded but the unlock did not apply."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button onClick={runUnlock} disabled={busy === "unlock"}>
              {busy === "unlock" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Re-trigger unlock
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
