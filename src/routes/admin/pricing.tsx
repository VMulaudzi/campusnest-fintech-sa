import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { BillingModelCard } from "@/components/billing-model-card";
import { PaymentReceiptsCard } from "@/components/payment-receipts-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Coins, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { formatZar } from "@/lib/reseller";
import { INTERVAL_LABELS, formatRate, taxBreakdown, usePricing, type PriceRow } from "@/lib/pricing";

export const Route = createFileRoute("/admin/pricing")({
  head: () => ({
    meta: [
      { title: "Pricing control — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Create and edit every Grow-Link price: building subscriptions, student placement fees, self-assessments, reseller shares and tax.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="invoices">
      <Page />
    </RequireModule>
  ),
});

type FormState = {
  id: string | null;
  key: string;
  label: string;
  description: string;
  amount: string;
  costPrice: string;
  currency: string;
  resellerRate: string;
  taxRate: string;
  taxInclusive: boolean;
  billingInterval: string;
  active: boolean;
};

const EMPTY: FormState = {
  id: null,
  key: "",
  label: "",
  description: "",
  amount: "",
  costPrice: "",
  currency: "ZAR",
  resellerRate: "50",
  taxRate: "15",
  taxInclusive: true,
  billingInterval: "once",
  active: true,
};

function Page() {
  const prices = usePricing();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);

  const startEdit = (row: PriceRow) => {
    setForm({
      id: row.id,
      key: row.key,
      label: row.label,
      description: row.description ?? "",
      amount: (row.amount_cents / 100).toFixed(2),
      costPrice: (Math.round(row.amount_cents * row.reseller_rate) / 100).toFixed(2),
      currency: row.currency,
      resellerRate: String(Math.round(row.reseller_rate * 1000) / 10),
      taxRate: String(Math.round(row.tax_rate * 1000) / 10),
      taxInclusive: row.tax_inclusive,
      billingInterval: row.billing_interval,
      active: row.active,
    });
    setOpen(true);
  };

  const save = useMutation({
    mutationFn: async () => {
      const amountCents = Math.round(Number(form.amount) * 100);
      if (!form.label.trim()) throw new Error("Give the price a name.");
      if (!form.key.trim()) throw new Error("Give the price a reference key.");
      if (!Number.isFinite(amountCents) || amountCents < 0) throw new Error("Enter a valid amount.");
      const payload = {
        key: form.key.trim(),
        label: form.label.trim(),
        description: form.description.trim() || null,
        amount_cents: amountCents,
        currency: form.currency,
        reseller_rate: Number(form.resellerRate) / 100,
        tax_rate: Number(form.taxRate) / 100,
        tax_inclusive: form.taxInclusive,
        billing_interval: form.billingInterval,
        active: form.active,
      };
      const query = form.id
        ? supabase.from("platform_pricing").update(payload).eq("id", form.id)
        : supabase.from("platform_pricing").insert(payload);
      const { error } = await query;
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(form.id ? "Price updated." : "Price created.");
      setOpen(false);
      setForm(EMPTY);
      void qc.invalidateQueries({ queryKey: ["platform-pricing"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pricing control"
        description="Create and edit every price Grow-Link charges, the reseller share it earns and the tax applied."
        actions={
          <Button
            onClick={() => {
              setForm(EMPTY);
              setOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" aria-hidden /> New price
          </Button>
        }
      />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">How Grow-Link earns</CardTitle>
          <CardDescription>Every stream, and who shares in it.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {[
            {
              t: "Building subscription",
              d: "Charged monthly per residence a landlord runs on the platform. Resellers earn 40%.",
            },
            {
              t: "Student placement fee",
              d: "Once-off when a student is placed. Split with the reseller (50%) and the approving institution (credit share).",
            },
            {
              t: "Self-accreditation assessment",
              d: "Once-off readiness score a provider buys. Resellers earn 50%.",
            },
            {
              t: "WhatsApp message credits",
              d: "Top-up bundles landlords buy, sold at cost plus 3%.",
            },
          ].map((s) => (
            <div key={s.t} className="rounded-lg border p-3">
              <p className="text-sm font-medium">{s.t}</p>
              <p className="mt-1 text-sm text-muted-foreground">{s.d}</p>
            </div>
          ))}
          <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 sm:col-span-2">
            <p className="text-sm">
              <span className="font-medium">Student rent is still in test mode.</span> Rent payments
              run through the sandbox and no money is collected until South African merchant details
              are added.
            </p>
          </div>
        </CardContent>
      </Card>


      <BillingModelCard />

      <PaymentReceiptsCard />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Coins className="h-4 w-4" aria-hidden /> Price list
          </CardTitle>
          <CardDescription>
            Changes apply immediately to new charges, reseller commissions and statements.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {prices.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : !prices.data?.length ? (
            <p className="text-sm text-muted-foreground">No prices configured yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <caption className="sr-only">Grow-Link platform prices</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Price</TableHead>
                    <TableHead scope="col">Selling price</TableHead>
                    <TableHead scope="col">Tax</TableHead>
                    <TableHead scope="col">Cost price (reseller commission)</TableHead>
                    <TableHead scope="col">Grow-Link keeps</TableHead>
                    <TableHead scope="col">Billing</TableHead>
                    <TableHead scope="col">Status</TableHead>
                    <TableHead scope="col" className="text-right">
                      Edit
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {prices.data.map((row) => {
                    const t = taxBreakdown(row.amount_cents, row.tax_rate, row.tax_inclusive);
                    const cost = Math.round(row.amount_cents * row.reseller_rate);
                    return (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="font-medium">{row.label}</div>
                          <div className="font-mono text-xs text-muted-foreground">{row.key}</div>
                        </TableCell>
                        <TableCell className="font-medium">
                          {row.percent_rate
                            ? `${formatRate(row.percent_rate)} of invoice`
                            : formatZar(row.amount_cents)}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {row.percent_rate
                            ? `${formatRate(row.tax_rate)} ${row.tax_inclusive ? "incl." : "excl."}`
                            : `${formatRate(row.tax_rate)} ${row.tax_inclusive ? "incl." : "excl."} · ${formatZar(t.tax)}`}
                        </TableCell>
                        <TableCell>
                          {row.percent_rate ? (
                            formatRate(row.reseller_rate)
                          ) : (
                            <>
                              {formatZar(cost)}{" "}
                              <span className="text-xs text-muted-foreground">
                                ({formatRate(row.reseller_rate)})
                              </span>
                            </>
                          )}
                        </TableCell>
                        <TableCell>
                          {row.percent_rate
                            ? formatRate(1 - row.reseller_rate)
                            : formatZar(row.amount_cents - cost)}
                        </TableCell>
                        <TableCell>{INTERVAL_LABELS[row.billing_interval] ?? row.billing_interval}</TableCell>
                        <TableCell>
                          <Badge variant={row.active ? "default" : "secondary"}>
                            {row.active ? "Active" : "Retired"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" onClick={() => startEdit(row)}>
                            <Pencil className="mr-2 h-4 w-4" aria-hidden /> Edit
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit price" : "New price"}</DialogTitle>
            <DialogDescription>
              The reference key links the price to the feature that charges it (for example
              building_monthly, placement_once, self_assessment).
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="label">Name</Label>
              <Input
                id="label"
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="key">Reference key</Label>
              <Input
                id="key"
                value={form.key}
                disabled={!!form.id}
                onChange={(e) => setForm({ ...form, key: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="description">Description</Label>
              <Input
                id="description"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="amount">Amount ({form.currency})</Label>
                <Input
                  id="amount"
                  inputMode="decimal"
                  value={form.amount}
                  onChange={(e) => {
                    const amount = e.target.value;
                    const sell = Number(amount);
                    const rate = Number(form.resellerRate);
                    setForm({
                      ...form,
                      amount,
                      costPrice:
                        sell > 0 && Number.isFinite(rate) && rate >= 0
                          ? ((sell * rate) / 100).toFixed(2)
                          : "",
                    });
                  }}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="interval">Billing</Label>
                <Select
                  value={form.billingInterval}
                  onValueChange={(v) => setForm({ ...form, billingInterval: v })}
                >
                  <SelectTrigger id="interval">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="once">Once-off</SelectItem>
                    <SelectItem value="month">Per month</SelectItem>
                    <SelectItem value="year">Per year</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="costPrice">Cost price — reseller commission ({form.currency})</Label>
                <Input
                  id="costPrice"
                  inputMode="decimal"
                  value={form.costPrice}
                  onChange={(e) => {
                    // Keep exactly what was typed; only translate it into a
                    // reseller percentage. The field is the source of truth for
                    // its own display so it never overwrites itself mid-typing.
                    const costPrice = e.target.value;
                    const sell = Number(form.amount);
                    const cost = Number(costPrice);
                    if (sell > 0 && Number.isFinite(cost) && cost >= 0) {
                      const ratePercent = (cost / sell) * 100;
                      setForm({
                        ...form,
                        costPrice,
                        resellerRate: String(Math.round(ratePercent * 10000) / 10000),
                      });
                    } else {
                      setForm({ ...form, costPrice });
                    }
                  }}
                  disabled={!(Number(form.amount) > 0)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="resellerRate">Reseller share (%)</Label>
                <Input
                  id="resellerRate"
                  inputMode="decimal"
                  value={form.resellerRate}
                  onChange={(e) => {
                    const resellerRate = e.target.value;
                    const sell = Number(form.amount);
                    const rate = Number(resellerRate);
                    setForm({
                      ...form,
                      resellerRate,
                      costPrice:
                        sell > 0 && Number.isFinite(rate) && rate >= 0
                          ? ((sell * rate) / 100).toFixed(2)
                          : "",
                    });
                  }}
                />
              </div>
            </div>
            {Number(form.amount) > 0 ? (
              <p className="text-xs text-muted-foreground">
                Selling price {formatZar(Math.round(Number(form.amount) * 100))} · reseller gets{" "}
                {formatZar(Math.round(Number(form.amount) * Number(form.resellerRate)))} · Grow-Link keeps{" "}
                {formatZar(Math.round(Number(form.amount) * (100 - Number(form.resellerRate))))}
              </p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="taxRate">GST / VAT (%)</Label>
                <Input
                  id="taxRate"
                  inputMode="decimal"
                  value={form.taxRate}
                  onChange={(e) => setForm({ ...form, taxRate: e.target.value })}
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <Label htmlFor="taxInclusive">Amount includes tax</Label>
              <Switch
                id="taxInclusive"
                checked={form.taxInclusive}
                onCheckedChange={(v) => setForm({ ...form, taxInclusive: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <Label htmlFor="active">Active</Label>
              <Switch
                id="active"
                checked={form.active}
                onCheckedChange={(v) => setForm({ ...form, active: v })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {form.id ? "Save changes" : "Create price"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
