import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { ResellerStatementCard } from "@/components/reseller-statement-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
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
import { CalendarClock, CheckCircle2, Layers, XCircle } from "lucide-react";
import { toast } from "sonner";
import { formatZar, COMMISSION_STATUS_LABELS } from "@/lib/reseller";
import { KIND_LABELS, type StatementEntry } from "@/lib/reseller-statement";

export const Route = createFileRoute("/admin/reseller-payouts")({
  head: () => ({
    meta: [
      { title: "Reseller payouts — Grow-Link Admin" },
      {
        name: "description",
        content:
          "See when each reseller commission becomes eligible for payout and track payout batches by pending, processed or failed status.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="resellers">
      <Page />
    </RequireModule>
  ),
});

type Commission = StatementEntry & {
  reseller_id: string;
  payout_batch_id: string | null;
  resellers?: { full_name: string | null; company: string | null } | null;
};

type Batch = {
  id: string;
  reference: string;
  period_start: string;
  period_end: string;
  status: string;
  total_cents: number;
  entry_count: number;
  failure_reason: string | null;
  processed_at: string | null;
  created_at: string;
  payment_reference: string | null;
  payment_date: string | null;
  payment_method: string | null;
};

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  processed: "default",
  pending: "secondary",
  failed: "destructive",
};

const day = (value: string | null) =>
  value ? new Date(value).toLocaleDateString("en-ZA", { dateStyle: "medium" }) : "—";

function Page() {
  const qc = useQueryClient();
  const [reseller, setReseller] = useState<string>("all");
  const [failNote, setFailNote] = useState<Record<string, string>>({});
  const [pay, setPay] = useState<Record<string, { date?: string; ref?: string; method?: string }>>(
    {},
  );

  const resellers = useQuery({
    queryKey: ["payouts", "resellers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("resellers")
        .select("id, full_name, company")
        .order("full_name");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const commissions = useQuery({
    queryKey: ["payouts", "commissions"],
    queryFn: async (): Promise<Commission[]> => {
      const { data, error } = await supabase
        .from("reseller_commissions")
        .select(
          "id, reseller_id, kind, status, gross_cents, amount_cents, rate, created_at, eligible_at, paid_at, payout_batch_id, resellers(full_name, company)",
        )
        .order("eligible_at", { ascending: true });
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as Commission[];
    },
  });

  const batches = useQuery({
    queryKey: ["payouts", "batches"],
    queryFn: async (): Promise<Batch[]> => {
      const { data, error } = await supabase
        .from("reseller_payout_batches")
        .select(
          "id, reference, period_start, period_end, status, total_cents, entry_count, failure_reason, processed_at, created_at, payment_reference, payment_date, payment_method",
        )
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as Batch[];
    },
  });

  const rows = useMemo(
    () => (commissions.data ?? []).filter((c) => reseller === "all" || c.reseller_id === reseller),
    [commissions.data, reseller],
  );

  const now = Date.now();
  const dueNow = rows.filter(
    (c) =>
      !c.payout_batch_id &&
      ["pending", "payable"].includes(c.status) &&
      c.eligible_at &&
      new Date(c.eligible_at).getTime() <= now,
  );
  const scheduled = rows.filter(
    (c) =>
      !c.payout_batch_id &&
      ["pending", "payable"].includes(c.status) &&
      (!c.eligible_at || new Date(c.eligible_at).getTime() > now),
  );

  const createBatch = useMutation({
    mutationFn: async () => {
      if (!dueNow.length) throw new Error("There are no commissions eligible for payout yet.");
      const dates = dueNow.map((c) => new Date(c.eligible_at ?? c.created_at).getTime());
      const total = dueNow.reduce((sum, c) => sum + (c.amount_cents ?? 0), 0);
      const reference = `PO-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${Math.random()
        .toString(36)
        .slice(2, 6)
        .toUpperCase()}`;
      const { data: batch, error } = await supabase
        .from("reseller_payout_batches")
        .insert({
          reference,
          period_start: new Date(Math.min(...dates)).toISOString().slice(0, 10),
          period_end: new Date(Math.max(...dates)).toISOString().slice(0, 10),
          status: "pending",
          total_cents: total,
          entry_count: dueNow.length,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      const { error: linkError } = await supabase
        .from("reseller_commissions")
        .update({ payout_batch_id: batch.id, status: "payable" })
        .in(
          "id",
          dueNow.map((c) => c.id),
        );
      if (linkError) throw new Error(linkError.message);
    },
    onSuccess: () => {
      toast.success("Payout batch created and marked pending.");
      void qc.invalidateQueries({ queryKey: ["payouts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setStatus = useMutation({
    mutationFn: async (args: { batch: Batch; status: "processed" | "failed" | "pending" }) => {
      const { batch, status } = args;
      const p = pay[batch.id] ?? {};
      const date = p.date || new Date().toISOString().slice(0, 10);
      if (status === "processed" && !p.ref?.trim())
        throw new Error("Enter the bank payment reference first.");
      const { error } = await supabase
        .from("reseller_payout_batches")
        .update({
          status,
          processed_at: status === "processed" ? new Date().toISOString() : null,
          failure_reason:
            status === "failed" ? failNote[batch.id]?.trim() || "Payment failed" : null,
          payment_reference: status === "processed" ? p.ref!.trim() : null,
          payment_date: status === "processed" ? date : null,
          payment_method: status === "processed" ? p.method?.trim() || "EFT" : null,
        })
        .eq("id", batch.id);
      if (error) throw new Error(error.message);
      const { error: cErr } = await supabase
        .from("reseller_commissions")
        .update(
          status === "processed"
            ? { status: "paid", paid_at: new Date(`${date}T12:00:00`).toISOString() }
            : { status: "payable", paid_at: null },
        )
        .eq("payout_batch_id", batch.id);
      if (cErr) throw new Error(cErr.message);
    },
    onSuccess: () => {
      toast.success("Payout batch updated.");
      void qc.invalidateQueries({ queryKey: ["payouts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const selectedName =
    reseller === "all"
      ? "All resellers"
      : (resellers.data?.find((r) => r.id === reseller)?.full_name ?? "Reseller");

  const scheduleTable = (list: Commission[], emptyText: string) =>
    list.length === 0 ? (
      <p className="text-sm text-muted-foreground">{emptyText}</p>
    ) : (
      <div className="overflow-x-auto">
        <Table>
          <caption className="sr-only">Reseller commission payout schedule</caption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Reseller</TableHead>
              <TableHead scope="col">Earning</TableHead>
              <TableHead scope="col">Earned</TableHead>
              <TableHead scope="col">Eligible</TableHead>
              <TableHead scope="col">Status</TableHead>
              <TableHead scope="col">Commission</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((c) => (
              <TableRow key={c.id}>
                <TableCell>{c.resellers?.full_name ?? "—"}</TableCell>
                <TableCell>{KIND_LABELS[c.kind] ?? c.kind}</TableCell>
                <TableCell>{day(c.created_at)}</TableCell>
                <TableCell>{day(c.eligible_at ?? null)}</TableCell>
                <TableCell>
                  <Badge variant="outline">{COMMISSION_STATUS_LABELS[c.status] ?? c.status}</Badge>
                </TableCell>
                <TableCell className="font-medium">{formatZar(c.amount_cents)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reseller payouts"
        description="When each commission becomes eligible for payout, and the batches used to settle them."
        actions={
          <Select value={reseller} onValueChange={setReseller}>
            <SelectTrigger className="w-[220px]" aria-label="Filter by reseller">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All resellers</SelectItem>
              {(resellers.data ?? []).map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.full_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Eligible now</CardDescription>
            <CardTitle className="text-2xl">
              {formatZar(dueNow.reduce((s, c) => s + c.amount_cents, 0))}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {dueNow.length} entr{dueNow.length === 1 ? "y" : "ies"} ready to batch
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Scheduled later</CardDescription>
            <CardTitle className="text-2xl">
              {formatZar(scheduled.reduce((s, c) => s + c.amount_cents, 0))}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Released on the 7th of the month after each earning
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Paid to date</CardDescription>
            <CardTitle className="text-2xl">
              {formatZar(
                rows.filter((c) => c.status === "paid").reduce((s, c) => s + c.amount_cents, 0),
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Across {batches.data?.filter((b) => b.status === "processed").length ?? 0} processed
            batch(es)
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="h-4 w-4" aria-hidden /> Payout schedule
            </CardTitle>
            <CardDescription>
              Every unpaid commission with the date it becomes eligible for payout.
            </CardDescription>
          </div>
          <Button
            onClick={() => createBatch.mutate()}
            disabled={createBatch.isPending || !dueNow.length}
          >
            <Layers className="mr-2 h-4 w-4" aria-hidden /> Create payout batch
          </Button>
        </CardHeader>
        <CardContent className="space-y-6">
          {commissions.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : (
            <>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Eligible now</h3>
                {scheduleTable(dueNow, "Nothing is eligible for payout yet.")}
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Scheduled</h3>
                {scheduleTable(scheduled, "No future-dated commissions.")}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Layers className="h-4 w-4" aria-hidden /> Payout batches
          </CardTitle>
          <CardDescription>Track each payout run as pending, processed or failed.</CardDescription>
        </CardHeader>
        <CardContent>
          {batches.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : !batches.data?.length ? (
            <p className="text-sm text-muted-foreground">No payout batches yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <caption className="sr-only">Reseller payout batches</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Reference</TableHead>
                    <TableHead scope="col">Period</TableHead>
                    <TableHead scope="col">Entries</TableHead>
                    <TableHead scope="col">Total</TableHead>
                    <TableHead scope="col">Status</TableHead>
                    <TableHead scope="col">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batches.data.map((batch) => (
                    <TableRow key={batch.id}>
                      <TableCell className="font-mono text-xs">{batch.reference}</TableCell>
                      <TableCell>
                        {day(batch.period_start)} – {day(batch.period_end)}
                      </TableCell>
                      <TableCell>{batch.entry_count}</TableCell>
                      <TableCell className="font-medium">{formatZar(batch.total_cents)}</TableCell>
                      <TableCell>
                        <Badge variant={STATUS_VARIANT[batch.status] ?? "outline"}>
                          {batch.status}
                        </Badge>
                        {batch.failure_reason ? (
                          <div className="mt-1 text-xs text-muted-foreground">
                            {batch.failure_reason}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          {batch.status === "processed" ? (
                            <div className="text-xs">
                              <div>Paid {batch.payment_date ? day(batch.payment_date) : "—"}</div>
                              <div className="font-mono">
                                {batch.payment_reference ?? "No reference"}
                              </div>
                              {batch.payment_method ? (
                                <div className="text-muted-foreground">{batch.payment_method}</div>
                              ) : null}
                            </div>
                          ) : (
                            <>
                              <Input
                                type="date"
                                className="h-9 w-36"
                                aria-label={`Payment date for ${batch.reference}`}
                                value={pay[batch.id]?.date ?? new Date().toISOString().slice(0, 10)}
                                onChange={(e) =>
                                  setPay({
                                    ...pay,
                                    [batch.id]: { ...pay[batch.id], date: e.target.value },
                                  })
                                }
                              />
                              <Input
                                className="h-9 w-40"
                                placeholder="Bank reference"
                                aria-label={`Bank reference for ${batch.reference}`}
                                value={pay[batch.id]?.ref ?? ""}
                                onChange={(e) =>
                                  setPay({
                                    ...pay,
                                    [batch.id]: { ...pay[batch.id], ref: e.target.value },
                                  })
                                }
                              />
                              <Input
                                className="h-9 w-32"
                                placeholder="Method (EFT)"
                                aria-label={`Payment method for ${batch.reference}`}
                                value={pay[batch.id]?.method ?? ""}
                                onChange={(e) =>
                                  setPay({
                                    ...pay,
                                    [batch.id]: { ...pay[batch.id], method: e.target.value },
                                  })
                                }
                              />
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={setStatus.isPending}
                                onClick={() => setStatus.mutate({ batch, status: "processed" })}
                              >
                                <CheckCircle2 className="mr-2 h-4 w-4" aria-hidden /> Record payment
                              </Button>
                            </>
                          )}
                          <Input
                            className="h-9 w-40"
                            placeholder="Failure reason"
                            aria-label={`Failure reason for ${batch.reference}`}
                            value={failNote[batch.id] ?? ""}
                            onChange={(e) =>
                              setFailNote({ ...failNote, [batch.id]: e.target.value })
                            }
                          />
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={batch.status === "failed" || setStatus.isPending}
                            onClick={() => setStatus.mutate({ batch, status: "failed" })}
                          >
                            <XCircle className="mr-2 h-4 w-4" aria-hidden /> Failed
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <ResellerStatementCard
        entries={rows}
        resellerName={selectedName}
        loading={commissions.isLoading}
      />
    </div>
  );
}
