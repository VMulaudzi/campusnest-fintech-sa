import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import {
  Loader2,
  Wallet,
  Banknote,
  Lock,
  ShieldCheck,
  Gavel,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { payoutHeldMessage, type PayoutBlocker } from "@/lib/landlord-payout-readiness";
import {
  loadPayAllocation,
  markPayEscrowMet,
  rejectPayPayment,
  releasePayPayment,
  setPayMonthlyLimit,
  setPayPin,
} from "@/lib/growlink-pay.functions";
import { funderDirectRelease } from "@/lib/pay-directives.functions";
import { PayScheduleManager } from "@/components/pay-schedule-manager";
import { PayMerchantsManager } from "@/components/pay-merchants-manager";
import { PayNotificationSettingsCard } from "@/components/pay-notification-settings-card";
import { PayOnboardingChecklist } from "@/components/pay-onboarding-checklist";
import { PayJourneySteps } from "@/components/pay-journey-steps";

export const Route = createFileRoute("/admin/growlink-pay")({
  head: () => ({
    meta: [
      { title: "Grow-Link Pay — bursary payment authorizations" },
      {
        name: "description",
        content:
          "Load student accommodation balances, review student-authorized payment instructions and release funds to registered accommodation providers.",
      },
      { property: "og:title", content: "Grow-Link Pay — bursary payment authorizations" },
      {
        property: "og:description",
        content: "Student-authorized bursary payments with a full audit trail.",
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
const monthISO = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;

const STATUS_LABEL: Record<string, string> = {
  awaiting_student: "Awaiting student",
  authorized: "Authorized",
  held_in_escrow: "Escrow hold",
  released: "Released",
  rejected: "Rejected",
  cancelled: "Cancelled",
  failed: "Failed",
};

const CATEGORIES = [
  "accommodation",
  "meals",
  "transport",
  "books",
  "data",
  "stipend",
  "emergency",
] as const;

type PayAuthorizationRow = Tables<"pay_authorizations"> & {
  accommodations: Pick<Tables<"accommodations">, "name"> | null;
  students: Pick<Tables<"students">, "first_name" | "last_name" | "student_number"> | null;
};
type PayCategory = (typeof CATEGORIES)[number];

const isPayCategory = (value: string): value is PayCategory =>
  CATEGORIES.some((category) => category === value);
const mutationErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

function Page() {
  const qc = useQueryClient();
  const loadFn = useServerFn(loadPayAllocation);
  const releaseFn = useServerFn(releasePayPayment);
  const rejectFn = useServerFn(rejectPayPayment);
  const escrowFn = useServerFn(markPayEscrowMet);
  const directFn = useServerFn(funderDirectRelease);

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [releasing, setReleasing] = useState<PayAuthorizationRow | null>(null);
  const [reference, setReference] = useState("");
  const [rejecting, setRejecting] = useState<PayAuthorizationRow | null>(null);
  const [reason, setReason] = useState("");
  const [directing, setDirecting] = useState<PayAuthorizationRow | null>(null);
  const [directReason, setDirectReason] = useState("");
  const [load, setLoad] = useState<{
    studentId: string;
    category: PayCategory;
    amount: string;
    periodMonth: string;
    notes: string;
  }>({
    studentId: "",
    category: "accommodation",
    amount: "",
    periodMonth: monthISO(),
    notes: "",
  });
  const [controls, setControls] = useState({ studentId: "", pin: "", monthlyLimit: "" });
  const pinFn = useServerFn(setPayPin);
  const limitFn = useServerFn(setPayMonthlyLimit);
  const savePin = useMutation({
    mutationFn: () => pinFn({ data: { studentId: controls.studentId, pin: controls.pin } }),
    onSuccess: () => {
      toast.success("Payment PIN set for the student.");
      setControls((c) => ({ ...c, pin: "" }));
    },
    onError: (e: unknown) => toast.error(mutationErrorMessage(e, "The PIN could not be saved.")),
  });
  const saveLimit = useMutation({
    mutationFn: () =>
      limitFn({
        data: { studentId: controls.studentId, monthlyLimit: Number(controls.monthlyLimit) },
      }),
    onSuccess: () => {
      toast.success("Monthly spending limit updated.");
    },
    onError: (e: unknown) => toast.error(mutationErrorMessage(e, "The limit could not be saved.")),
  });

  const authorizations = useQuery({
    queryKey: ["glpay-admin-auths"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pay_authorizations")
        .select("*, accommodations(name), students(first_name, last_name, student_number)")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  // Landlord payout gate for every open instruction (one lookup per residence / payee).
  const openPairs = useMemo(() => {
    const seen = new Map<string, { accommodationId: string | null; merchantId: string | null }>();
    for (const r of authorizations.data ?? []) {
      if (!["awaiting_student", "authorized", "held_in_escrow"].includes(r.status)) continue;
      if (!r.accommodation_id && !r.merchant_id) continue;
      seen.set(`${r.accommodation_id ?? ""}|${r.merchant_id ?? ""}`, {
        accommodationId: r.accommodation_id,
        merchantId: r.merchant_id,
      });
    }
    return [...seen.entries()];
  }, [authorizations.data]);

  const readiness = useQuery({
    queryKey: ["glpay-landlord-readiness", openPairs.map(([k]) => k).join(",")],
    enabled: openPairs.length > 0,
    queryFn: async () => {
      const out: Record<string, PayoutBlocker[]> = {};
      await Promise.all(
        openPairs.map(async ([key, p]) => {
          const { data, error } = await supabase.rpc("landlord_payout_blockers", {
            _accommodation_id: p.accommodationId as string,
            _merchant_id: p.merchantId as string,
          });
          if (!error) out[key] = (data ?? []) as PayoutBlocker[];
        }),
      );
      return out;
    },
  });
  const blockersFor = (row: PayAuthorizationRow): PayoutBlocker[] | undefined =>
    readiness.data?.[`${row.accommodation_id ?? ""}|${row.merchant_id ?? ""}`];

  const allocations = useQuery({
    queryKey: ["glpay-admin-allocations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pay_allocations")
        .select("*, pay_wallets(student_id, students(first_name, last_name, student_number))")
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return data ?? [];
    },
  });

  const students = useQuery({
    queryKey: ["glpay-students"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("students")
        .select("id, first_name, last_name, student_number")
        .order("last_name")
        .limit(1000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (authorizations.data ?? []).filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (!term) return true;
      const name = `${row.students?.first_name ?? ""} ${row.students?.last_name ?? ""}`;
      return [name, row.students?.student_number, row.reference, row.accommodations?.name].some(
        (v) => v?.toLowerCase().includes(term),
      );
    });
  }, [authorizations.data, statusFilter, search]);

  const totals = useMemo(() => {
    const list = authorizations.data ?? [];
    const sum = (pred: (r: PayAuthorizationRow) => boolean) =>
      list.filter(pred).reduce((acc, r) => acc + Number(r.amount), 0);
    return {
      awaiting: sum((r) => r.status === "awaiting_student"),
      authorized: sum((r) => r.status === "authorized"),
      escrow: sum((r) => r.status === "held_in_escrow"),
      released: sum((r) => r.status === "released"),
    };
  }, [authorizations.data]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["glpay-admin-auths"] });
    qc.invalidateQueries({ queryKey: ["glpay-landlord-readiness"] });
    qc.invalidateQueries({ queryKey: ["glpay-admin-allocations"] });
  };

  const doLoad = useMutation({
    mutationFn: () =>
      loadFn({
        data: {
          studentId: load.studentId,
          bursaryId: null,
          category: load.category,
          periodMonth: load.periodMonth,
          amount: Number(load.amount),
          notes: load.notes.trim() || null,
        },
      }),
    onSuccess: () => {
      toast.success("Balance loaded to the student's wallet.");
      setLoad({
        studentId: "",
        category: "accommodation",
        amount: "",
        periodMonth: monthISO(),
        notes: "",
      });
      refresh();
    },
    onError: (e: unknown) =>
      toast.error(mutationErrorMessage(e, "The balance could not be loaded.")),
  });

  const doRelease = useMutation({
    mutationFn: () => {
      if (!releasing) throw new Error("Select a payment to release.");
      return releaseFn({ data: { authorizationId: releasing.id, reference } });
    },
    onSuccess: () => {
      toast.success("Funds released and receipts issued.");
      setReleasing(null);
      setReference("");
      refresh();
    },
    onError: (e: unknown) =>
      toast.error(mutationErrorMessage(e, "The payment could not be released.")),
  });

  const doReject = useMutation({
    mutationFn: () => {
      if (!rejecting) throw new Error("Select a payment to reject.");
      return rejectFn({ data: { authorizationId: rejecting.id, reason } });
    },
    onSuccess: () => {
      toast.success("Payment rejected.");
      setRejecting(null);
      setReason("");
      refresh();
    },
    onError: (e: unknown) =>
      toast.error(mutationErrorMessage(e, "The payment could not be rejected.")),
  });

  const doDirect = useMutation({
    mutationFn: () => {
      if (!directing) throw new Error("Select a payment to direct.");
      return directFn({ data: { authorizationId: directing.id, reason: directReason } });
    },
    onSuccess: () => {
      toast.success("Payment authorized on the student's behalf. It is ready to release.");
      setDirecting(null);
      setDirectReason("");
      refresh();
    },
    onError: (e: unknown) =>
      toast.error(mutationErrorMessage(e, "The payment could not be directed.")),
  });

  const doEscrow = useMutation({
    mutationFn: (id: string) => escrowFn({ data: { authorizationId: id } }),
    onSuccess: () => {
      toast.success("Escrow condition confirmed — ready to release.");
      refresh();
    },
    onError: (e: unknown) =>
      toast.error(mutationErrorMessage(e, "The condition could not be confirmed.")),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Grow-Link Pay"
        description="Load monthly accommodation balances onto student wallets, review the payment instructions students authorize, and release funds to registered accommodation providers."
      />

      <PayJourneySteps />

      <PayOnboardingChecklist />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Awaiting student", value: zar(totals.awaiting) },
          { label: "Authorized to release", value: zar(totals.authorized) },
          { label: "Held in escrow", value: zar(totals.escrow) },
          { label: "Released", value: zar(totals.released) },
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

      <Tabs defaultValue="authorizations">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="authorizations">Payment instructions</TabsTrigger>
          <TabsTrigger value="load">Load balances</TabsTrigger>
          <TabsTrigger value="allocations">Loaded balances</TabsTrigger>
          <TabsTrigger value="schedules">Payment plans</TabsTrigger>
          <TabsTrigger value="merchants">Merchants</TabsTrigger>
          <TabsTrigger value="notifications">Notification settings</TabsTrigger>
        </TabsList>

        <TabsContent value="authorizations" className="mt-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Payment instructions</CardTitle>
                <CardDescription>
                  Only student-authorized instructions can be released, and only to a landlord who
                  is verified, has a verified bank account and runs an accredited residence.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search student or reference"
                  className="w-full sm:w-64"
                  aria-label="Search payment instructions"
                />
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-44" aria-label="Filter by status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    {Object.entries(STATUS_LABEL).map(([k, v]) => (
                      <SelectItem key={k} value={k}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {authorizations.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : rows.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No payment instructions match these filters.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Reference</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Merchant</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Authorized</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-xs">{row.reference}</TableCell>
                        <TableCell className="text-sm">
                          <div className="font-medium">
                            {row.students?.first_name} {row.students?.last_name}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {row.students?.student_number ?? "—"}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">
                          <div>{row.accommodations?.name ?? "—"}</div>
                          {["awaiting_student", "authorized", "held_in_escrow"].includes(
                            row.status,
                          ) &&
                            (() => {
                              const blockers = blockersFor(row);
                              if (!blockers) return null;
                              return blockers.length === 0 ? (
                                <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                                  <CheckCircle2 className="h-3 w-3 text-primary" />
                                  Landlord ready to be paid
                                </div>
                              ) : (
                                <div className="mt-1 max-w-xs text-xs text-destructive">
                                  <div className="flex items-center gap-1 font-medium">
                                    <AlertTriangle className="h-3 w-3" />
                                    Payout held — landlord not ready
                                  </div>
                                  <ul className="ml-4 list-disc text-muted-foreground">
                                    {blockers.map((b) => (
                                      <li key={b.code}>{b.message}</li>
                                    ))}
                                  </ul>
                                </div>
                              );
                            })()}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {zar(Number(row.amount))}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              row.status === "released"
                                ? "secondary"
                                : row.status === "rejected"
                                  ? "destructive"
                                  : "outline"
                            }
                          >
                            {STATUS_LABEL[row.status] ?? row.status}
                          </Badge>
                          {row.escrow_condition && (
                            <div className="mt-1 text-xs text-muted-foreground">
                              <Lock className="mr-1 inline h-3 w-3" />
                              {row.escrow_condition}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {fmt(row.authorized_at)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            {row.status === "held_in_escrow" && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => doEscrow.mutate(row.id)}
                              >
                                <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                                Confirm
                              </Button>
                            )}
                            {row.status === "authorized" && (
                              <Button
                                size="sm"
                                disabled={(blockersFor(row)?.length ?? 0) > 0}
                                title={
                                  (blockersFor(row)?.length ?? 0) > 0
                                    ? payoutHeldMessage(blockersFor(row)!)
                                    : undefined
                                }
                                onClick={() => {
                                  setReleasing(row);
                                  setReference("");
                                }}
                              >
                                <Banknote className="mr-1 h-3.5 w-3.5" />
                                Release
                              </Button>
                            )}
                            {["awaiting_student", "held_in_escrow"].includes(row.status) && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setDirecting(row);
                                  setDirectReason("");
                                }}
                              >
                                <Gavel className="mr-1 h-3.5 w-3.5" />
                                Funder release
                              </Button>
                            )}
                            {["awaiting_student", "authorized", "held_in_escrow"].includes(
                              row.status,
                            ) && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setRejecting(row);
                                  setReason("");
                                }}
                              >
                                Reject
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
        </TabsContent>

        <TabsContent value="load" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Load a student balance</CardTitle>
              <CardDescription>
                The balance is an authorization limit, not spendable cash. The student decides when
                to release it to their provider.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Student</Label>
                <Select
                  value={load.studentId}
                  onValueChange={(v) => setLoad((f) => ({ ...f, studentId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select a student" />
                  </SelectTrigger>
                  <SelectContent>
                    {(students.data ?? []).map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.first_name} {s.last_name}
                        {s.student_number ? ` · ${s.student_number}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Allowance</Label>
                <Select
                  value={load.category}
                  onValueChange={(v) => {
                    if (isPayCategory(v)) setLoad((f) => ({ ...f, category: v }));
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="glpay-amount">Amount (ZAR)</Label>
                <Input
                  id="glpay-amount"
                  inputMode="decimal"
                  value={load.amount}
                  onChange={(e) => setLoad((f) => ({ ...f, amount: e.target.value }))}
                  placeholder="4500"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="glpay-month">Period</Label>
                <Input
                  id="glpay-month"
                  type="date"
                  value={load.periodMonth}
                  onChange={(e) => setLoad((f) => ({ ...f, periodMonth: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="glpay-notes">Notes</Label>
                <Textarea
                  id="glpay-notes"
                  value={load.notes}
                  onChange={(e) => setLoad((f) => ({ ...f, notes: e.target.value }))}
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  onClick={() => doLoad.mutate()}
                  disabled={doLoad.isPending || !load.studentId || !(Number(load.amount) > 0)}
                >
                  {doLoad.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Wallet className="mr-2 h-4 w-4" />
                  )}
                  Load balance
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="mt-4">
            <CardHeader>
              <CardTitle>Wallet controls</CardTitle>
              <CardDescription>
                Only the finance office can set a student's payment PIN and monthly spending limit.
                Students can use their wallet but cannot change these.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Student</Label>
                <Select
                  value={controls.studentId}
                  onValueChange={(v) => setControls((c) => ({ ...c, studentId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select a student" />
                  </SelectTrigger>
                  <SelectContent>
                    {(students.data ?? []).map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.first_name} {s.last_name}
                        {s.student_number ? ` \u00b7 ${s.student_number}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="glpay-set-pin">Payment PIN (4\u20136 digits)</Label>
                <Input
                  id="glpay-set-pin"
                  inputMode="numeric"
                  maxLength={6}
                  value={controls.pin}
                  onChange={(e) =>
                    setControls((c) => ({ ...c, pin: e.target.value.replace(/\D/g, "") }))
                  }
                  placeholder="\u2022\u2022\u2022\u2022"
                />
                <Button
                  size="sm"
                  className="mt-2"
                  onClick={() => savePin.mutate()}
                  disabled={savePin.isPending || !controls.studentId || controls.pin.length < 4}
                >
                  {savePin.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Lock className="mr-2 h-4 w-4" />
                  )}
                  Set PIN
                </Button>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="glpay-set-limit">Monthly spending limit (ZAR)</Label>
                <Input
                  id="glpay-set-limit"
                  inputMode="decimal"
                  value={controls.monthlyLimit}
                  onChange={(e) => setControls((c) => ({ ...c, monthlyLimit: e.target.value }))}
                  placeholder="10000"
                />
                <Button
                  size="sm"
                  className="mt-2"
                  onClick={() => saveLimit.mutate()}
                  disabled={
                    saveLimit.isPending ||
                    !controls.studentId ||
                    !(Number(controls.monthlyLimit) >= 0) ||
                    controls.monthlyLimit.trim() === ""
                  }
                >
                  {saveLimit.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="mr-2 h-4 w-4" />
                  )}
                  Save limit
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="allocations" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Loaded balances</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {allocations.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : (allocations.data ?? []).length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No balances have been loaded yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Loaded</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Allowance</TableHead>
                      <TableHead>Period</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(allocations.data ?? []).map((row) => {
                      const s = row.pay_wallets?.students;
                      return (
                        <TableRow key={row.id}>
                          <TableCell className="whitespace-nowrap text-xs">
                            {fmt(row.created_at)}
                          </TableCell>
                          <TableCell className="text-sm">
                            {s ? `${s.first_name} ${s.last_name}` : "—"}
                          </TableCell>
                          <TableCell className="text-sm">{row.category}</TableCell>
                          <TableCell className="text-sm">{row.period_month}</TableCell>
                          <TableCell className="whitespace-nowrap">
                            {zar(Number(row.amount))}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{row.status}</Badge>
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

        <TabsContent value="schedules" className="mt-4">
          <PayScheduleManager />
        </TabsContent>

        <TabsContent value="merchants" className="mt-4">
          <PayMerchantsManager />
        </TabsContent>

        <TabsContent value="notifications" className="mt-4">
          <PayNotificationSettingsCard
            audience="merchant"
            description="Choose how you are notified about each payment release event on the merchant side, and customise the wording."
          />
        </TabsContent>
      </Tabs>

      <Dialog open={!!releasing} onOpenChange={(open) => !open && setReleasing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Release {releasing ? zar(Number(releasing.amount)) : ""}</DialogTitle>
            <DialogDescription>
              This confirms the electronic payment to the registered merchant and issues digital
              receipts to the student and the provider.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="release-ref">Bank / EFT reference</Label>
            <Input
              id="release-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g. EFT-2026-08-0142"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReleasing(null)}>
              Cancel
            </Button>
            <Button onClick={() => doRelease.mutate()} disabled={doRelease.isPending}>
              {doRelease.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Release
              funds
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!rejecting} onOpenChange={(open) => !open && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject payment</DialogTitle>
            <DialogDescription>The student sees this reason in their wallet.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="reject-reason">Reason</Label>
            <Textarea
              id="reject-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejecting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => doReject.mutate()}
              disabled={doReject.isPending || !reason.trim()}
            >
              {doReject.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!directing} onOpenChange={(open) => !open && setDirecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Funder-directed Grow-Link Pay release</DialogTitle>
            <DialogDescription>
              Use this when the student is unreachable or refuses to pay for a service already
              received. The payment is authorized without the student's Grow-Link Pay PIN, the
              reason is recorded on the audit trail, and the student is notified.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="direct-reason">Reason for directing this payment</Label>
            <Textarea
              id="direct-reason"
              rows={3}
              value={directReason}
              onChange={(e) => setDirectReason(e.target.value)}
              placeholder="e.g. Student has not responded since March; the provider has proof of occupancy for the period."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDirecting(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => doDirect.mutate()}
              disabled={doDirect.isPending || directReason.trim().length < 10}
            >
              {doDirect.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Authorize on
              behalf
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
