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
import { Loader2, ShieldCheck, Wallet, Lock, Receipt, KeyRound, QrCode } from "lucide-react";
import { PayScheduleSummary } from "@/components/pay-schedule-summary";
import { StudentPaymentStatement } from "@/components/student-payment-statement";
import { TransportAllowanceCard } from "@/components/transport-allowance-card";

import { PayQrDialog } from "@/components/pay-qr-dialog";
import { PayNotificationSettingsCard } from "@/components/pay-notification-settings-card";

import {
  approvePayAuthorization,
  cancelPayAuthorization,
  createPayAuthorization,
  getMyWallet,
  requestPayCode,
} from "@/lib/growlink-pay.functions";

export const Route = createFileRoute("/portal/pay")({
  head: () => ({
    meta: [
      { title: "Grow-Link Pay — my payment wallet" },
      {
        name: "description",
        content:
          "Review your bursary accommodation balance and authorize rent payments to your registered accommodation provider.",
      },
      { property: "og:title", content: "Grow-Link Pay — my payment wallet" },
      { property: "og:description", content: "Student-controlled bursary payment authorization." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PayPage,
});

const zar = (n: number) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthISO = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
const fmt = (ts: string | null) =>
  ts ? new Date(ts).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : "—";

const STATUS_LABEL: Record<string, string> = {
  awaiting_student: "Awaiting your approval",
  authorized: "Authorized — awaiting release",
  held_in_escrow: "Held in escrow",
  released: "Paid",
  rejected: "Rejected",
  cancelled: "Cancelled",
  failed: "Failed",
};

const CATEGORIES = [
  { value: "accommodation", label: "Accommodation" },
  { value: "meals", label: "Meals" },
  { value: "transport", label: "Transport" },
  { value: "books", label: "Books" },
  { value: "data", label: "Internet / data" },
] as const;

type PayCategory = (typeof CATEGORIES)[number]["value"];
type PayAuthorizationRow = Tables<"pay_authorizations"> & {
  accommodations: Pick<Tables<"accommodations">, "name"> | null;
};
const isPayCategory = (value: string): value is PayCategory =>
  CATEGORIES.some((category) => category.value === value);
const mutationErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

function PayPage() {
  const qc = useQueryClient();
  const walletFn = useServerFn(getMyWallet);
  const createFn = useServerFn(createPayAuthorization);
  const codeFn = useServerFn(requestPayCode);
  const approveFn = useServerFn(approvePayAuthorization);
  const cancelFn = useServerFn(cancelPayAuthorization);

  const wallet = useQuery({
    queryKey: ["glpay-wallet"],
    queryFn: () => walletFn({ data: undefined as never }),
  });

  const payments = useQuery({
    queryKey: ["glpay-authorizations", wallet.data?.walletId],
    enabled: !!wallet.data?.walletId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pay_authorizations")
        .select("*, accommodations(name)")
        .eq("wallet_id", wallet.data!.walletId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const residences = useQuery({
    queryKey: ["glpay-residences"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accommodations")
        .select("id, name")
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const [requestOpen, setRequestOpen] = useState(false);
  const [form, setForm] = useState<{
    accommodationId: string;
    amount: string;
    category: PayCategory;
    escrowCondition: string;
    notes: string;
  }>({
    accommodationId: "",
    amount: "",
    category: "accommodation",
    escrowCondition: "",
    notes: "",
  });
  const [approving, setApproving] = useState<PayAuthorizationRow | null>(null);
  const [approvePin, setApprovePin] = useState("");
  const [code, setCode] = useState("");
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [qrRow, setQrRow] = useState<{ id: string; reference: string; amount: number } | null>(
    null,
  );

  const balance = useMemo(
    () => wallet.data?.balances?.[form.category] ?? 0,
    [wallet.data, form.category],
  );
  const accommodationBalance = wallet.data?.balances?.accommodation ?? 0;

  const submitRequest = useMutation({
    mutationFn: () =>
      createFn({
        data: {
          accommodationId: form.accommodationId || null,
          invoiceId: null,
          amount: Number(form.amount),
          category: form.category,
          periodMonth: monthISO(),
          escrowCondition: form.escrowCondition.trim() || null,
          notes: form.notes.trim() || null,
        },
      }),
    onSuccess: (res) => {
      toast.success(
        `Payment request ${res.reference} created. Approve it to send the instruction.`,
      );
      setRequestOpen(false);
      setForm({
        accommodationId: "",
        amount: "",
        category: "accommodation",
        escrowCondition: "",
        notes: "",
      });
      qc.invalidateQueries({ queryKey: ["glpay-authorizations"] });
    },
    onError: (e: unknown) =>
      toast.error(mutationErrorMessage(e, "The payment request could not be created.")),
  });

  const openApprove = async (row: PayAuthorizationRow) => {
    setApproving(row);
    setApprovePin("");
    setCode("");
    setIssuedCode(null);
    try {
      const res = await codeFn({ data: { authorizationId: row.id } });
      setIssuedCode(res.code);
    } catch (e: unknown) {
      toast.error(mutationErrorMessage(e, "A one-time code could not be issued."));
    }
  };

  const confirmApprove = useMutation({
    mutationFn: () => {
      if (!approving) throw new Error("Select a payment to approve.");
      return approveFn({ data: { authorizationId: approving.id, pin: approvePin, code } });
    },
    onSuccess: (res) => {
      toast.success(
        res.status === "held_in_escrow"
          ? "Approved. Funds are reserved until the condition is confirmed."
          : "Approved. The payment instruction is with your university.",
      );
      setApproving(null);
      qc.invalidateQueries({ queryKey: ["glpay-authorizations"] });
      wallet.refetch();
    },
    onError: (e: unknown) =>
      toast.error(mutationErrorMessage(e, "The payment could not be approved.")),
  });

  const cancelRow = useMutation({
    mutationFn: (id: string) =>
      cancelFn({ data: { authorizationId: id, reason: "Cancelled by student" } }),
    onSuccess: () => {
      toast.success("Payment request cancelled.");
      qc.invalidateQueries({ queryKey: ["glpay-authorizations"] });
      wallet.refetch();
    },
    onError: (e: unknown) => toast.error(mutationErrorMessage(e, "It could not be cancelled.")),
  });

  if (wallet.isLoading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
    );
  }

  if (wallet.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Grow-Link Pay</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          {mutationErrorMessage(wallet.error, "Your wallet could not be opened.")}
        </CardContent>
      </Card>
    );
  }

  const w = wallet.data!;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Grow-Link Pay"
        description="Empowering students. Securing every payment. Your accommodation balance is released to your provider only once you authorize it."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Accommodation balance
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{zar(accommodationBalance)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Authorized this month
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{zar(w.authorizedThisMonth)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Monthly limit
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{zar(w.monthlyLimit)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Wallet security
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center gap-2">
            <Badge variant={w.hasPin ? "secondary" : "destructive"}>
              {w.hasPin ? "PIN set" : "No PIN"}
            </Badge>
            <span className="text-xs text-muted-foreground">
              <KeyRound className="mr-1 inline h-3.5 w-3.5" />
              Your PIN and monthly limit are managed by the bursary finance office.
            </span>
          </CardContent>
        </Card>
      </div>

      <PayScheduleSummary />

      <TransportAllowanceCard />

      <StudentPaymentStatement />

      <PayNotificationSettingsCard
        audience="student"
        description="Choose whether each payment release event reaches you by email, SMS or an in-portal notice, and set your own wording."
      />

      <PayQrDialog
        authorization={qrRow}
        onOpenChange={(o) => {
          if (!o) setQrRow(null);
        }}
      />

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>My payments</CardTitle>
            <CardDescription>
              Every authorization, release and receipt in one place.
            </CardDescription>
          </div>
          <Button onClick={() => setRequestOpen(true)} disabled={w.status !== "active"}>
            <Wallet className="mr-2 h-4 w-4" />
            Authorize a payment
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {payments.isLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : (payments.data ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No payments yet. Once your university loads your accommodation balance you can
              authorize your first payment.
            </p>
          ) : (
            (payments.data ?? []).map((row) => (
              <div key={row.id} className="rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{zar(Number(row.amount))}</span>
                      <Badge
                        variant={
                          row.status === "released"
                            ? "secondary"
                            : row.status === "awaiting_student"
                              ? "outline"
                              : "default"
                        }
                      >
                        {STATUS_LABEL[row.status] ?? row.status}
                      </Badge>
                      <span className="text-xs text-muted-foreground">{row.reference}</span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {row.accommodations?.name ?? "Merchant not set"} · {row.category}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Created {fmt(row.created_at)}
                      {row.authorized_at ? ` · Approved ${fmt(row.authorized_at)}` : ""}
                      {row.released_at ? ` · Paid ${fmt(row.released_at)}` : ""}
                    </p>
                    {row.escrow_condition && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        <Lock className="mr-1 inline h-3 w-3" />
                        Escrow: {row.escrow_condition}
                        {row.escrow_met_at ? " (confirmed)" : ""}
                      </p>
                    )}
                    {row.rejected_reason && (
                      <p className="mt-1 text-xs text-destructive">{row.rejected_reason}</p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    {row.status === "awaiting_student" && (
                      <>
                        <Button size="sm" onClick={() => openApprove(row)}>
                          <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => cancelRow.mutate(row.id)}
                        >
                          Cancel
                        </Button>
                      </>
                    )}
                    {["authorized", "held_in_escrow"].includes(row.status) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setQrRow({
                            id: row.id,
                            reference: row.reference,
                            amount: Number(row.amount),
                          })
                        }
                      >
                        <QrCode className="mr-1 h-3.5 w-3.5" />
                        Show QR
                      </Button>
                    )}
                    {row.merchant_confirmed_at && (
                      <Badge variant="secondary">Merchant confirmed</Badge>
                    )}
                    {row.status === "released" && (
                      <Badge variant="secondary">
                        <Receipt className="mr-1 h-3 w-3" />
                        Receipt {row.release_reference ?? row.reference}
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* New authorization */}
      <Dialog open={requestOpen} onOpenChange={setRequestOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Authorize a payment</DialogTitle>
            <DialogDescription>
              Choose your registered accommodation provider and the amount from your balance.
              Nothing moves until you approve it with your PIN.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Allowance</Label>
              <Select
                value={form.category}
                onValueChange={(v) => {
                  if (isPayCategory(v)) setForm((f) => ({ ...f, category: v }));
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Available: {zar(balance)}</p>
            </div>
            <div className="space-y-1.5">
              <Label>Accommodation provider</Label>
              <Select
                value={form.accommodationId}
                onValueChange={(v) => setForm((f) => ({ ...f, accommodationId: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select your residence" />
                </SelectTrigger>
                <SelectContent>
                  {(residences.data ?? []).map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-amount">Amount (ZAR)</Label>
              <Input
                id="pay-amount"
                inputMode="decimal"
                value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                placeholder="4500"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-escrow">Hold until (optional)</Label>
              <Input
                id="pay-escrow"
                value={form.escrowCondition}
                onChange={(e) => setForm((f) => ({ ...f, escrowCondition: e.target.value }))}
                placeholder="e.g. Proof of occupancy confirmed"
              />
              <p className="text-xs text-muted-foreground">
                If set, funds are reserved and only released once your university confirms this.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-notes">Note to finance (optional)</Label>
              <Textarea
                id="pay-notes"
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRequestOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => submitRequest.mutate()}
              disabled={
                submitRequest.isPending || !form.accommodationId || !(Number(form.amount) > 0)
              }
            >
              {submitRequest.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create
              request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Approve */}
      <Dialog open={!!approving} onOpenChange={(open) => !open && setApproving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Approve {approving ? zar(Number(approving.amount)) : ""}</DialogTitle>
            <DialogDescription>
              Enter your payment PIN and the one-time code to release this instruction to your
              university.
            </DialogDescription>
          </DialogHeader>
          {issuedCode && (
            <div className="rounded-md border border-border bg-muted p-3 text-sm">
              Your one-time code is{" "}
              <span className="font-mono font-semibold tracking-widest">{issuedCode}</span>. It
              expires in 10 minutes.
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="approve-pin">Payment PIN</Label>
              <Input
                id="approve-pin"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={approvePin}
                onChange={(e) => setApprovePin(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="approve-code">One-time code</Label>
              <Input
                id="approve-code"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproving(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => confirmApprove.mutate()}
              disabled={confirmApprove.isPending || approvePin.length < 4 || code.length !== 6}
            >
              {confirmApprove.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Approve
              payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
