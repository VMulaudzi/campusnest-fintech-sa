import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertTriangle, CheckCircle2, Download } from "lucide-react";
import { downloadCSV } from "@/lib/table-export";
import { usePricing, priceOf, priceRow, PRICE_KEYS } from "@/lib/pricing";

export const Route = createFileRoute("/admin/revenue")({
  head: () => ({
    meta: [
      { title: "Revenue dashboard — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Building subscriptions, placement fees, self-accreditation assessments and WhatsApp credit sales by institution and month, with payout statements and reconciliation.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="ledger">
      <Page />
    </RequireModule>
  ),
});

type RevenueRow = {
  month: string;
  stream: string;
  institution: string;
  amount_cents: number;
  txn_count: number;
};

const STREAM_LABELS: Record<string, string> = {
  building_monthly: "Building subscriptions",
  placement_once: "Student placement fees",
  self_assessment: "Self-accreditation assessments",
  whatsapp_credits: "WhatsApp message credits",
};

const rand = (cents: number) =>
  (cents / 100).toLocaleString("en-ZA", { style: "currency", currency: "ZAR" });

const monthLabel = (v: string) =>
  new Date(v).toLocaleDateString("en-ZA", { month: "long", year: "numeric" });

function Page() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Revenue"
        description="Every earning stream on the platform, who it came from, what each partner is owed, and whether the money lines up with the records."
      />
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Dashboard</TabsTrigger>
          <TabsTrigger value="simulator">Earnings simulator</TabsTrigger>
          <TabsTrigger value="statements">Payout statements</TabsTrigger>
          <TabsTrigger value="reconciliation">Reconciliation</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="mt-4">
          <RevenueTab />
        </TabsContent>
        <TabsContent value="simulator" className="mt-4">
          <SimulatorTab />
        </TabsContent>
        <TabsContent value="statements" className="mt-4">
          <StatementsTab />
        </TabsContent>
        <TabsContent value="reconciliation" className="mt-4">
          <ReconciliationTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ---------------------------------------------------------------- revenue */

function RevenueTab() {
  const revenue = useQuery({
    queryKey: ["revenue-overview"],
    queryFn: async (): Promise<RevenueRow[]> => {
      const { data, error } = await supabase.rpc("revenue_overview" as never);
      if (error) throw error;
      return (data ?? []) as unknown as RevenueRow[];
    },
  });

  const rows = revenue.data ?? [];
  const byStream = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.stream, (m.get(r.stream) ?? 0) + Number(r.amount_cents));
    return m;
  }, [rows]);
  const total = [...byStream.values()].reduce((a, b) => a + b, 0);

  const byInstitution = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows.filter((r) => r.stream === "placement_once"))
      m.set(r.institution, (m.get(r.institution) ?? 0) + Number(r.amount_cents));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const byMonth = useMemo(() => {
    const m = new Map<string, Map<string, number>>();
    for (const r of rows) {
      const inner = m.get(r.month) ?? new Map<string, number>();
      inner.set(r.stream, (inner.get(r.stream) ?? 0) + Number(r.amount_cents));
      m.set(r.month, inner);
    }
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [rows]);

  if (revenue.isLoading) return <Skeleton className="h-64 w-full" />;

  if (rows.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          No completed payments recorded yet. Totals appear here as soon as the first subscription,
          placement fee, assessment or credit bundle is paid.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Metric label="Total earned" value={rand(total)} />
        {Object.keys(STREAM_LABELS).map((k) => (
          <Metric key={k} label={STREAM_LABELS[k]!} value={rand(byStream.get(k) ?? 0)} />
        ))}
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base">Month by month</CardTitle>
            <CardDescription>Each earning stream, newest month first.</CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadCSV("grow-link-revenue", rows, [
                { header: "Month", value: (r) => monthLabel(r.month) },
                { header: "Stream", value: (r) => STREAM_LABELS[r.stream] ?? r.stream },
                { header: "Institution", value: (r) => r.institution },
                { header: "Amount (ZAR)", value: (r) => (Number(r.amount_cents) / 100).toFixed(2) },
                { header: "Transactions", value: (r) => r.txn_count },
              ])
            }
          >
            <Download className="mr-2 h-4 w-4" /> Download CSV
          </Button>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                {Object.keys(STREAM_LABELS).map((k) => (
                  <TableHead key={k} className="text-right">
                    {STREAM_LABELS[k]}
                  </TableHead>
                ))}
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {byMonth.map(([month, inner]) => {
                const monthTotal = [...inner.values()].reduce((a, b) => a + b, 0);
                return (
                  <TableRow key={month}>
                    <TableCell className="font-medium">{monthLabel(month)}</TableCell>
                    {Object.keys(STREAM_LABELS).map((k) => (
                      <TableCell key={k} className="text-right">
                        {rand(inner.get(k) ?? 0)}
                      </TableCell>
                    ))}
                    <TableCell className="text-right font-medium">{rand(monthTotal)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Placement fees by institution</CardTitle>
          <CardDescription>Where the students placed through Grow-Link studied.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {byInstitution.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No placement fees collected yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Institution</TableHead>
                  <TableHead className="text-right">Placement fees</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {byInstitution.map(([name, cents]) => (
                  <TableRow key={name}>
                    <TableCell>{name}</TableCell>
                    <TableCell className="text-right">{rand(cents)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------- simulator */

function SimulatorTab() {
  const pricing = usePricing();
  const [buildings, setBuildings] = useState(10);
  const [placements, setPlacements] = useState(50);
  const [assessments, setAssessments] = useState(5);
  const [messages, setMessages] = useState(500);
  const [creditShare, setCreditShare] = useState(25);

  const rows = pricing.data;
  const building = priceOf(rows, PRICE_KEYS.building);
  const placement = priceOf(rows, PRICE_KEYS.placement);
  const assessment = priceOf(rows, PRICE_KEYS.selfAssessment);
  const messageCost = 40; // R0.40 per message, sold at cost + 3%
  const messageRevenue = Math.round(messages * messageCost * 1.03);

  const buildingRate = priceRow(rows, PRICE_KEYS.building)?.reseller_rate ?? 0.4;
  const placementRate = priceRow(rows, PRICE_KEYS.placement)?.reseller_rate ?? 0.5;
  const assessmentRate = priceRow(rows, PRICE_KEYS.selfAssessment)?.reseller_rate ?? 0.5;

  const gross =
    buildings * building + placements * placement + assessments * assessment + messageRevenue;
  const resellerPayout =
    buildings * building * buildingRate +
    placements * placement * placementRate +
    assessments * assessment * assessmentRate;
  const institutionPayout = placements * placement * (creditShare / 100);
  const net = gross - resellerPayout - institutionPayout;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Assumptions for one month</CardTitle>
          <CardDescription>
            Change the volumes to see what everyone earns at current prices.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <NumberField label="Buildings on subscription" value={buildings} onChange={setBuildings} />
          <NumberField label="Students placed" value={placements} onChange={setPlacements} />
          <NumberField
            label="Self-accreditation assessments sold"
            value={assessments}
            onChange={setAssessments}
          />
          <NumberField label="WhatsApp messages topped up" value={messages} onChange={setMessages} />
          <NumberField
            label="Institution credit share (%)"
            value={creditShare}
            onChange={setCreditShare}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Estimated outcome</CardTitle>
          <CardDescription>Before VAT and payment-provider charges.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <Line label="Building subscriptions" value={rand(buildings * building)} />
          <Line label="Placement fees" value={rand(placements * placement)} />
          <Line label="Self-accreditation assessments" value={rand(assessments * assessment)} />
          <Line label="WhatsApp credits" value={rand(messageRevenue)} />
          <div className="border-t pt-2">
            <Line label="Gross platform income" value={rand(gross)} strong />
          </div>
          <Line label="Paid to resellers" value={`− ${rand(resellerPayout)}`} />
          <Line label="Paid to institutions (credit share)" value={`− ${rand(institutionPayout)}`} />
          <div className="border-t pt-2">
            <Line label="Kept by Grow-Link" value={rand(net)} strong />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
      />
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "font-semibold" : ""}`}>
      <span className={strong ? "" : "text-muted-foreground"}>{label}</span>
      <span>{value}</span>
    </div>
  );
}

/* ------------------------------------------------------------- statements */

type CreditLine = {
  id: string;
  university_id: string;
  amount_cents: number;
  basis_key: string;
  status: string;
  created_at: string;
  universities: { name: string } | null;
};

type CommissionLine = {
  id: string;
  reseller_id: string;
  kind: string;
  amount_cents: number;
  status: string;
  created_at: string;
  resellers: { name: string } | null;
};

type PlacementLine = {
  id: string;
  amount_cents: number;
  status: string;
  created_at: string;
  accommodations: { name: string } | null;
};

function StatementsTab() {
  const credits = useQuery({
    queryKey: ["rev-credits"],
    queryFn: async (): Promise<CreditLine[]> => {
      const { data, error } = await supabase
        .from("university_credits")
        .select("id, university_id, amount_cents, basis_key, status, created_at, universities(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as CreditLine[];
    },
  });

  const commissions = useQuery({
    queryKey: ["rev-commissions"],
    queryFn: async (): Promise<CommissionLine[]> => {
      const { data, error } = await supabase
        .from("reseller_commissions")
        .select("id, reseller_id, kind, amount_cents, status, created_at, resellers(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as CommissionLine[];
    },
  });

  const placements = useQuery({
    queryKey: ["rev-placements"],
    queryFn: async (): Promise<PlacementLine[]> => {
      const { data, error } = await supabase
        .from("placement_charges")
        .select("id, amount_cents, status, created_at, accommodations(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as PlacementLine[];
    },
  });

  const loading = credits.isLoading || commissions.isLoading || placements.isLoading;
  if (loading) return <Skeleton className="h-56 w-full" />;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <StatementCard
        title="Institutions"
        description="Credit share earned on approved placements."
        count={(credits.data ?? []).length}
        total={(credits.data ?? []).reduce((a, r) => a + Number(r.amount_cents), 0)}
        onDownload={() =>
          downloadCSV("institution-payout-statement", credits.data ?? [], [
            { header: "Institution", value: (r) => r.universities?.name ?? "—" },
            { header: "Line item", value: (r) => r.basis_key.replaceAll("_", " ") },
            { header: "Amount (ZAR)", value: (r) => (Number(r.amount_cents) / 100).toFixed(2) },
            { header: "Status", value: (r) => r.status },
            { header: "Date", value: (r) => new Date(r.created_at).toLocaleDateString("en-ZA") },
          ])
        }
      />
      <StatementCard
        title="Resellers"
        description="Commission on subscriptions, placements and assessments."
        count={(commissions.data ?? []).length}
        total={(commissions.data ?? []).reduce((a, r) => a + Number(r.amount_cents), 0)}
        onDownload={() =>
          downloadCSV("reseller-payout-statement", commissions.data ?? [], [
            { header: "Reseller", value: (r) => r.resellers?.name ?? "—" },
            { header: "Line item", value: (r) => r.kind.replaceAll("_", " ") },
            { header: "Amount (ZAR)", value: (r) => (Number(r.amount_cents) / 100).toFixed(2) },
            { header: "Status", value: (r) => r.status },
            { header: "Date", value: (r) => new Date(r.created_at).toLocaleDateString("en-ZA") },
          ])
        }
      />
      <StatementCard
        title="Landlords"
        description="Placement fees charged per residence."
        count={(placements.data ?? []).length}
        total={(placements.data ?? []).reduce((a, r) => a + Number(r.amount_cents), 0)}
        onDownload={() =>
          downloadCSV("landlord-fee-statement", placements.data ?? [], [
            { header: "Residence", value: (r) => r.accommodations?.name ?? "—" },
            { header: "Line item", value: () => "Student placement fee" },
            { header: "Amount (ZAR)", value: (r) => (Number(r.amount_cents) / 100).toFixed(2) },
            { header: "Status", value: (r) => r.status },
            { header: "Date", value: (r) => new Date(r.created_at).toLocaleDateString("en-ZA") },
          ])
        }
      />
    </div>
  );
}

function StatementCard({
  title,
  description,
  count,
  total,
  onDownload,
}: {
  title: string;
  description: string;
  count: number;
  total: number;
  onDownload: () => void;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-2xl font-semibold">{rand(total)}</p>
        <p className="text-sm text-muted-foreground">{count} line items</p>
        <Button variant="outline" size="sm" onClick={onDownload} disabled={count === 0}>
          <Download className="mr-2 h-4 w-4" /> Download statement
        </Button>
      </CardContent>
    </Card>
  );
}

/* -------------------------------------------------------- reconciliation */

function ReconciliationTab() {
  const check = useQuery({
    queryKey: ["rev-reconciliation"],
    queryFn: async () => {
      const [charges, credits, invoices, payments] = await Promise.all([
        supabase.from("placement_charges").select("id, allocation_id, amount_cents, status"),
        supabase.from("university_credits").select("id, application_id, amount_cents, status"),
        supabase.from("invoices").select("id, reference, amount, amount_paid, status"),
        supabase.from("rent_payments").select("id, invoice_id, amount, status"),
      ]);
      const paidByInvoice = new Map<string, number>();
      for (const p of payments.data ?? []) {
        if (p.status !== "paid" || !p.invoice_id) continue;
        paidByInvoice.set(p.invoice_id, (paidByInvoice.get(p.invoice_id) ?? 0) + Number(p.amount));
      }
      const mismatched = (invoices.data ?? []).filter((i) => {
        const paid = paidByInvoice.get(i.id) ?? 0;
        return Math.abs(paid - Number(i.amount_paid ?? 0)) > 0.01;
      });
      const orphanPayments = (payments.data ?? []).filter(
        (p) => !p.invoice_id || !(invoices.data ?? []).some((i) => i.id === p.invoice_id),
      );
      const unbookedCredits = (credits.data ?? []).filter((c) => !c.application_id);
      const unlinkedCharges = (charges.data ?? []).filter(
        (c) => c.status === "paid" && !c.allocation_id,
      );
      return {
        invoiceCount: (invoices.data ?? []).length,
        paymentCount: (payments.data ?? []).length,
        mismatched: mismatched.map((i) => ({
          reference: i.reference ?? i.id.slice(0, 8),
          expected: Number(i.amount_paid ?? 0),
          received: paidByInvoice.get(i.id) ?? 0,
        })),
        orphanPayments: orphanPayments.length,
        unbookedCredits: unbookedCredits.length,
        unlinkedCharges: unlinkedCharges.length,
      };
    },
  });

  if (check.isLoading) return <Skeleton className="h-56 w-full" />;
  const r = check.data;
  if (!r) return null;
  const clean =
    r.mismatched.length === 0 &&
    r.orphanPayments === 0 &&
    r.unbookedCredits === 0 &&
    r.unlinkedCharges === 0;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Money against the records</CardTitle>
          <CardDescription>
            Every rent invoice, placement fee and institution credit checked against the payments
            recorded for it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {clean ? (
            <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 p-3 text-sm">
              <CheckCircle2 className="h-4 w-4 text-success-ink" />
              Everything balances across {r.invoiceCount} invoices and {r.paymentCount} payments.
            </div>
          ) : (
            <div className="space-y-2">
              <Issue
                count={r.mismatched.length}
                label="rent invoices where the amount recorded as paid does not match the payments received"
              />
              <Issue count={r.orphanPayments} label="payments not attached to any invoice" />
              <Issue
                count={r.unbookedCredits}
                label="institution credits with no application behind them"
              />
              <Issue
                count={r.unlinkedCharges}
                label="paid placement fees not linked to a room allocation"
              />
            </div>
          )}
        </CardContent>
      </Card>

      {r.mismatched.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-base">Invoices to check</CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                downloadCSV("revenue-reconciliation", r.mismatched, [
                  { header: "Invoice", value: (m) => m.reference },
                  { header: "Recorded as paid", value: (m) => m.expected.toFixed(2) },
                  { header: "Payments received", value: (m) => m.received.toFixed(2) },
                  {
                    header: "Difference",
                    value: (m) => (m.received - m.expected).toFixed(2),
                  },
                ])
              }
            >
              <Download className="mr-2 h-4 w-4" /> Download
            </Button>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice</TableHead>
                  <TableHead className="text-right">Recorded as paid</TableHead>
                  <TableHead className="text-right">Payments received</TableHead>
                  <TableHead className="text-right">Difference</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.mismatched.slice(0, 100).map((m) => (
                  <TableRow key={m.reference}>
                    <TableCell className="font-medium">{m.reference}</TableCell>
                    <TableCell className="text-right">R {m.expected.toFixed(2)}</TableCell>
                    <TableCell className="text-right">R {m.received.toFixed(2)}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant="secondary">
                        R {(m.received - m.expected).toFixed(2)}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Issue({ count, label }: { count: number; label: string }) {
  if (count === 0) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-ink" />
      <span>
        <span className="font-medium">{count}</span> {label}.
      </span>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="mt-1 text-xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}
