import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { ArrowRight, Banknote, CreditCard, GraduationCap, Handshake, ReceiptText, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/admin/hub")({
  head: () => ({
    meta: [
      { title: "Admin hub — Grow-Link Admin" },
      {
        name: "description",
        content:
          "One place for Grow-Link billing operations: pricing control, reseller onboarding, payment requests and the payout schedule, with live counts.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="dashboard">
      <Page />
    </RequireModule>
  ),
});

const zar = (cents: number) =>
  new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR", maximumFractionDigits: 0 })
    .format((cents ?? 0) / 100);

function Page() {
  const stats = useQuery({
    queryKey: ["admin-hub-stats"],
    queryFn: async () => {
      const [openReqs, pendingCommission, activeResellers, pricing, credits, creditRowsRaw, payouts] = await Promise.all([
        supabase
          .from("payment_requests")
          .select("id", { count: "exact", head: true })
          .in("status", ["submitted", "approved"]),
        supabase.from("reseller_commissions").select("amount_cents, status"),
        supabase.from("resellers").select("id", { count: "exact", head: true }).eq("status", "active"),
        supabase.from("platform_pricing").select("key, amount_cents").order("key"),
        supabase.rpc("university_credit_summary" as never),
        supabase.from("university_credits" as never).select("amount_cents, status"),
        supabase
          .from("payment_payouts")
          .select("id, reference, payee_name, amount_cents, payout_date, status, paid_at")
          .order("payout_date", { ascending: true })
          .limit(50),
      ]);
      const payoutRows = (payouts.data ?? []) as {
        id: string;
        reference: string | null;
        payee_name: string | null;
        amount_cents: number;
        payout_date: string;
        status: string;
        paid_at: string | null;
      }[];
      const creditRows = (credits.data ?? []) as unknown as {
        university_id: string;
        university_name: string;
        share_percent: number;
        credits: number;
        earned_cents: number;
        outstanding_cents: number;
        paid_cents: number;
      }[];
      const pendingCents = (pendingCommission.data ?? [])
        .filter((c) => c.status === "pending" || c.status === "eligible")
        .reduce((sum, c) => sum + (c.amount_cents ?? 0), 0);
      return {
        openRequests: openReqs.count ?? 0,
        pendingCents,
        resellers: activeResellers.count ?? 0,
        pricing: (pricing.data ?? []) as { key: string; amount_cents: number }[],
        credits: creditRows,
        creditsOutstanding: creditRows.reduce((s, r) => s + Number(r.outstanding_cents ?? 0), 0),
        creditsInvoiced: ((creditRowsRaw.data ?? []) as unknown as { amount_cents: number; status: string }[])
          .filter((r) => r.status === "invoiced")
          .reduce((s, r) => s + Number(r.amount_cents ?? 0), 0),
        payouts: payoutRows,
        payoutsScheduledCents: payoutRows
          .filter((r) => r.status === "scheduled")
          .reduce((s, r) => s + Number(r.amount_cents ?? 0), 0),
        payoutsPaidCents: payoutRows
          .filter((r) => r.status === "paid")
          .reduce((s, r) => s + Number(r.amount_cents ?? 0), 0),
      };
    },
  });

  const tools = [
    {
      to: "/admin/pricing" as const,
      label: "Pricing control",
      icon: CreditCard,
      description: "Set the self-assessment, placement and subscription amounts used across the platform.",
    },
    {
      to: "/admin/reseller-onboarding" as const,
      label: "Reseller onboarding",
      icon: Handshake,
      description: "Create resellers with a commission share and referral code, and email monthly statements.",
    },
    {
      to: "/admin/payment-requests" as const,
      label: "Payment requests",
      icon: ReceiptText,
      description: "Review signed requests, check invoices and approve or decline payment.",
    },
    {
      to: "/admin/reseller-payouts" as const,
      label: "Payout schedule",
      icon: Wallet,
      description: "See what becomes payable on the 7th and mark batches as paid.",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin hub"
        description="Everything money-related in one place — live counts plus a direct link to each tool."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Payment requests awaiting action" value={stats.data?.openRequests} loading={stats.isLoading} />
        <Stat label="Commission still to pay out" value={stats.data ? zar(stats.data.pendingCents) : undefined} loading={stats.isLoading} />
        <Stat label="Active resellers" value={stats.data?.resellers} loading={stats.isLoading} />
        <Stat
          label="Approved payouts scheduled"
          value={stats.data ? zar(stats.data.payoutsScheduledCents) : undefined}
          loading={stats.isLoading}
        />
        <Stat
          label="Institution credit invoiced"
          value={stats.data ? zar(stats.data.creditsInvoiced) : undefined}
          loading={stats.isLoading}
        />
        <Stat
          label="Institution credit owed"
          value={stats.data ? zar(stats.data.creditsOutstanding) : undefined}
          loading={stats.isLoading}
        />
      </div>

      {stats.data && stats.data.credits.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <GraduationCap className="h-4 w-4 text-primary" aria-hidden /> Institution credit share
            </CardTitle>
            <CardDescription>
              Booked automatically each time an institution approves a housing application.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {stats.data.credits.map((c) => (
              <div
                key={c.university_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3"
              >
                <div>
                  <p className="font-medium">{c.university_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.credits} approved placement{c.credits === 1 ? "" : "s"} · {Number(c.share_percent)}% share
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-primary">{zar(Number(c.outstanding_cents))} owed</p>
                  <p className="text-xs text-muted-foreground">
                    {zar(Number(c.earned_cents))} earned · {zar(Number(c.paid_cents))} paid
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}


      {stats.data && stats.data.payouts.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Banknote className="h-4 w-4 text-primary" aria-hidden /> Approved payouts
            </CardTitle>
            <CardDescription>
              Recorded automatically when a payment request is approved. {zar(stats.data.payoutsPaidCents)} already
              paid out.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {stats.data.payouts.slice(0, 8).map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3"
              >
                <div>
                  <p className="font-medium">{p.payee_name ?? "Payee to confirm"}</p>
                  <p className="text-xs text-muted-foreground">
                    {p.reference ?? "—"} ·{" "}
                    {p.status === "paid" && p.paid_at
                      ? `Paid ${new Date(p.paid_at).toLocaleDateString("en-ZA")}`
                      : `Payout date ${new Date(p.payout_date).toLocaleDateString("en-ZA")}`}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-primary">{zar(Number(p.amount_cents))}</span>
                  <Badge variant="secondary" className="capitalize">
                    {p.status}
                  </Badge>
                </div>
              </div>
            ))}
            <Button asChild variant="outline" className="mt-2">
              <Link to="/admin/payment-requests">
                Open payment requests <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}


      <div className="grid gap-4 md:grid-cols-2">
        {tools.map((t) => (
          <Card key={t.to}>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <t.icon className="h-4 w-4 text-primary" aria-hidden /> {t.label}
              </CardTitle>
              <CardDescription>{t.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <Link to={t.to}>
                  Open {t.label.toLowerCase()} <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {stats.data && stats.data.pricing.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Current pricing</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {stats.data.pricing.map((p) => (
              <div key={p.key} className="rounded-lg border border-border p-3">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  {p.key.replaceAll("_", " ")}
                </p>
                <p className="mt-1 text-lg font-semibold text-primary">{zar(p.amount_cents)}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function Stat({
  label,
  value,
  loading,
}: {
  label: string;
  value: string | number | undefined;
  loading: boolean;
}) {
  return (
    <Card>
      <CardContent className="pt-6">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        {loading ? (
          <Skeleton className="mt-2 h-7 w-24" />
        ) : (
          <p className="mt-1 text-2xl font-semibold text-primary">{value ?? 0}</p>
        )}
      </CardContent>
    </Card>
  );
}
