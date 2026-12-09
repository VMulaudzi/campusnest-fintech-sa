import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getStaffPayments,
  scheduleStaffMonthPayments,
  recordStaffStudentPayment,
  type StaffPaymentsWorkspace,
} from "@/lib/staff-payments.functions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { toast } from "sonner";
import { Loader2, RefreshCw, CalendarClock, Check, X, AlertTriangle } from "lucide-react";

export const Route = createFileRoute("/staff/payments")({
  head: () => ({
    meta: [
      { title: "Payments — Grow-Link staff portal" },
      {
        name: "description",
        content: "Schedule each approved student's monthly payment and record what the bank paid.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StaffPaymentsPage,
});

const rands = (v: number) =>
  `R${v.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;
const day = (v: string | null) =>
  v
    ? new Date(v).toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" })
    : "—";

const STATUS: Record<
  string,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
  awaiting_verification: { label: "Waiting on bank details", variant: "outline" },
  ready: { label: "Ready to pay", variant: "secondary" },
  reserved: { label: "Money held", variant: "secondary" },
  processing: { label: "With the bank", variant: "secondary" },
  on_hold: { label: "On hold", variant: "destructive" },
  paid: { label: "Paid", variant: "default" },
  failed: { label: "Failed", variant: "destructive" },
  rejected: { label: "Rejected", variant: "destructive" },
  reversed: { label: "Reversed", variant: "destructive" },
};

function StaffPaymentsPage() {
  const load = useServerFn(getStaffPayments);
  const schedule = useServerFn(scheduleStaffMonthPayments);
  const record = useServerFn(recordStaffStudentPayment);

  const [data, setData] = useState<StaffPaymentsWorkspace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [batchId, setBatchId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [payOn, setPayOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [dialog, setDialog] = useState<{
    id: string;
    name: string;
    amount: number;
    outcome: "paid" | "failed";
  } | null>(null);

  const refresh = async (id = batchId) => {
    setError(null);
    try {
      setData(await load({ data: { batchId: id === "all" ? null : id } }));
    } catch (error: unknown) {
      setError(errorMessage(error, "Could not load payments."));
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = data?.payments ?? [];
    if (!q) return all;
    return all.filter(
      (p) =>
        p.studentName.toLowerCase().includes(q) ||
        (p.studentNumber ?? "").toLowerCase().includes(q),
    );
  }, [data, search]);

  const selectedBatch = data?.batches.find((b) => b.id === batchId) ?? null;

  const runSchedule = async () => {
    if (!selectedBatch) return toast.error("Choose a funding month to schedule first.");
    setBusy(true);
    try {
      const res = await schedule({ data: { batchId: selectedBatch.id, payOn } });
      toast.success(
        res.created
          ? `${res.created} payment${res.created === 1 ? "" : "s"} created for ${selectedBatch.periodLabel}.`
          : "Payments were already created; the pay date has been updated.",
      );
      await refresh();
    } catch (error: unknown) {
      toast.error(errorMessage(error, "Could not schedule these payments."));
    } finally {
      setBusy(false);
    }
  };

  const submitRecord = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!dialog) return;
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    try {
      await record({
        data: {
          payoutId: dialog.id,
          outcome: dialog.outcome,
          reference: String(fd.get("reference") ?? "") || null,
          paidOn: String(fd.get("paidOn") ?? "") || null,
          note: String(fd.get("note") ?? "") || null,
        },
      });
      toast.success(dialog.outcome === "paid" ? "Payment recorded" : "Failure recorded");
      setDialog(null);
      await refresh();
    } catch (error: unknown) {
      toast.error(errorMessage(error, "Could not record this payment."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold">Payments</h1>
          <p className="text-sm text-muted-foreground">
            Once a month&apos;s allowances are approved, schedule the payments here and record what
            the bank paid for each student.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={busy}>
          <RefreshCw className="mr-1 h-4 w-4" /> Refresh
        </Button>
      </div>

      {error ? (
        <Card className="border-destructive/40">
          <CardContent className="flex items-start gap-2 p-4 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 text-destructive" />
            <span>{error}</span>
          </CardContent>
        </Card>
      ) : null}

      {data === null ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Schedule a month</CardTitle>
              <CardDescription>
                Creates one payment line per approved student and category, and sets the date they
                should go out.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
                <div>
                  <Label>Funding month</Label>
                  <Select
                    value={batchId}
                    onValueChange={(v) => {
                      setBatchId(v);
                      void refresh(v);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="All months" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All months</SelectItem>
                      {data.batches.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.periodLabel} · {b.universityName}
                          {b.funderName ? ` · ${b.funderName}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="payOn">Pay out on</Label>
                  <Input
                    id="payOn"
                    type="date"
                    value={payOn}
                    onChange={(e) => setPayOn(e.target.value)}
                  />
                </div>
                <Button onClick={runSchedule} disabled={busy || !selectedBatch?.canSchedule}>
                  {busy ? (
                    <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                  ) : (
                    <CalendarClock className="mr-1 h-4 w-4" />
                  )}
                  Schedule payments
                </Button>
              </div>
              {selectedBatch && !selectedBatch.canSchedule ? (
                <p className="text-sm text-muted-foreground">
                  This month is still {selectedBatch.status.replace(/_/g, " ")} — approve the
                  student list first.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Metric label="Payment lines" value={String(data.totals.lines)} />
            <Metric label="Scheduled" value={String(data.totals.scheduled)} />
            <Metric label="Paid" value={String(data.totals.paid)} />
            <Metric label="Failed" value={String(data.totals.failed)} />
            <Metric label="Paid to date" value={rands(data.totals.paidAmount)} />
          </div>

          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student name or number"
            className="max-w-sm"
          />

          <div className="space-y-2">
            {rows.map((p) => {
              const badge = STATUS[p.status] ?? {
                label: p.status.replace(/_/g, " "),
                variant: "secondary" as const,
              };
              return (
                <Card key={p.id}>
                  <CardContent className="flex flex-wrap items-start gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{p.studentName}</span>
                        {p.studentNumber ? (
                          <span className="text-xs text-muted-foreground">{p.studentNumber}</span>
                        ) : null}
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        <span className="capitalize">{p.category.replace(/_/g, " ")}</span> ·{" "}
                        {p.periodLabel}
                        {p.scheduledFor ? ` · due ${day(`${p.scheduledFor}T00:00:00Z`)}` : ""}
                        {p.status === "paid" ? ` · paid ${day(p.paidOn)}` : ""}
                        {p.reference ? ` · ref ${p.reference}` : ""}
                      </p>
                      {p.bankStatus && p.bankStatus !== "verified" ? (
                        <p className="text-sm text-destructive">
                          Bank details {p.bankStatus.replace(/_/g, " ")}
                        </p>
                      ) : null}
                      {p.note ? <p className="text-sm text-muted-foreground">{p.note}</p> : null}
                    </div>
                    <div className="text-right">
                      <div className="font-semibold">{rands(p.netAmount)}</div>
                      {p.feeAmount ? (
                        <div className="text-xs text-muted-foreground">
                          fee {rands(p.feeAmount)}
                        </div>
                      ) : null}
                      <div className="mt-2 flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={p.status === "paid"}
                          onClick={() =>
                            setDialog({
                              id: p.id,
                              name: p.studentName,
                              amount: p.netAmount,
                              outcome: "paid",
                            })
                          }
                        >
                          <Check className="mr-1 h-4 w-4" /> Record payment
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={p.status === "paid"}
                          onClick={() =>
                            setDialog({
                              id: p.id,
                              name: p.studentName,
                              amount: p.netAmount,
                              outcome: "failed",
                            })
                          }
                          aria-label={`Record a failed payment for ${p.studentName}`}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            {rows.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-sm text-muted-foreground">
                  No payments yet. Choose an approved funding month above and schedule it.
                </CardContent>
              </Card>
            ) : null}
          </div>
        </>
      )}

      <Dialog open={!!dialog} onOpenChange={(o) => (!o ? setDialog(null) : null)}>
        <DialogContent>
          <form onSubmit={submitRecord}>
            <DialogHeader>
              <DialogTitle>
                {dialog?.outcome === "paid" ? "Record payment" : "Record a failed payment"}
              </DialogTitle>
              <DialogDescription>
                {dialog ? `${dialog.name} · ${rands(dialog.amount)}` : ""}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-3">
              {dialog?.outcome === "paid" ? (
                <>
                  <div>
                    <Label htmlFor="reference">Bank reference</Label>
                    <Input
                      id="reference"
                      name="reference"
                      required
                      placeholder="e.g. EFT-2026-09-00123"
                    />
                  </div>
                  <div>
                    <Label htmlFor="paidOn">Date paid</Label>
                    <Input
                      id="paidOn"
                      name="paidOn"
                      type="date"
                      defaultValue={new Date().toISOString().slice(0, 10)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="note">Note (optional)</Label>
                    <Input id="note" name="note" placeholder="Anything worth remembering" />
                  </div>
                </>
              ) : (
                <div>
                  <Label htmlFor="note">What went wrong?</Label>
                  <Input
                    id="note"
                    name="note"
                    required
                    placeholder="e.g. Account number rejected by the bank"
                  />
                </div>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null} Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="p-3">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="text-lg font-semibold">{value}</div>
      </CardContent>
    </Card>
  );
}
