import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Building2, CreditCard, Info, Loader2, ReceiptText, RefreshCw, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { usePaddleCheckout } from "@/hooks/usePaddleCheckout";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";
import { ProviderPaymentPlanCard } from "@/components/provider-payment-plan-card";
import { getPaddleEnvironment } from "@/lib/paddle";
import { changeBuildingQuantity, getBillingSummary, getPurchaseHistory, createPlacementBatch, type BillingSummary, type PurchaseHistoryRow } from "@/lib/billing.functions";
import { usePricing, priceOf, PRICE_KEYS } from "@/lib/pricing";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/admin/billing")({
  head: () => ({
    meta: [
      { title: "Billing & plans — Grow-Link" },
      { name: "description", content: "Manage your Grow-Link building subscription and pay placement fees for students placed through the platform." },
      { property: "og:title", content: "Billing & plans — Grow-Link" },
      { property: "og:description", content: "Building subscription and placement fee billing for accommodation providers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const rand = (cents: number) => `R${(cents / 100).toLocaleString("en-ZA")}`;

function Page() {
  const env = getPaddleEnvironment();
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [history, setHistory] = useState<PurchaseHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const { openCheckout } = usePaddleCheckout();
  const pricing = usePricing();
  const buildingPrice = priceOf(pricing.data, PRICE_KEYS.building);
  const placementPrice = priceOf(pricing.data, PRICE_KEYS.placement);

  const load = async () => {
    setLoading(true);
    try {
      setSummary(await getBillingSummary({ data: { environment: env } }));
    } catch (e) {
      console.error(e);
      toast.error("Could not load your billing summary.");
    } finally {
      setLoading(false);
    }
    setHistoryLoading(true);
    try {
      setHistory(await getPurchaseHistory({ data: { environment: env } }));
    } catch (e) {
      console.error(e);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentUser = async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) toast.error("Please sign in again before paying.");
    return data.user;
  };

  const subscribe = async () => {
    const user = await currentUser();
    if (!user || !summary) return;
    if (summary.buildingCount < 1) {
      toast.error("Add at least one building before subscribing.");
      return;
    }
    setBusy("sub");
    try {
      if (summary.subscription && ["active", "trialing"].includes(summary.subscription.status)) {
        const result = await changeBuildingQuantity({ data: { environment: env } });
        if (result.changed) {
          toast.success(`Your ${result.quantity}-building plan will begin at the next renewal.`);
          await load();
        } else {
          toast.info("Your subscription already matches your current building count.");
        }
        return;
      }
      await openCheckout({
        priceId: "building_monthly",
        quantity: summary.buildingCount,
        customerEmail: user.email ?? undefined,
        customData: { userId: user.id },
        successUrl: `${window.location.origin}/admin/billing/receipt?checkout=success`,
      });
    } catch (e) {
      console.error(e);
      toast.error("Could not open the payment window.");
    } finally {
      setBusy(null);
    }
  };

  const payPlacements = async () => {
    const user = await currentUser();
    if (!user) return;
    setBusy("placements");
    try {
      const batch = await createPlacementBatch({ data: { environment: env } });
      if (!batch.batchId || batch.count < 1) {
        toast.info("There are no placements to bill right now.");
        return;
      }
      await openCheckout({
        priceId: "placement_once",
        quantity: batch.count,
        customerEmail: user.email ?? undefined,
        customData: { userId: user.id, batchId: batch.batchId },
        successUrl: `${window.location.origin}/admin/billing/receipt?checkout=success`,
      });
    } catch (e) {
      console.error(e);
      toast.error("Could not start the placement payment.");
    } finally {
      setBusy(null);
    }
  };

  const sub = summary?.subscription;
  const periodEndFuture = !!sub?.currentPeriodEnd && new Date(sub.currentPeriodEnd) > new Date();
  const inGrace = !!sub && sub.status === "canceled" && periodEndFuture;
  const subActive = !!sub && (["active", "trialing"].includes(sub.status) || inGrace);
  const paymentFailed = sub?.status === "past_due";
  const dueNow = (summary?.unbilledPlacements ?? 0) + (summary?.pendingBatch?.count ?? 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing & plans"
        description="Your Grow-Link building subscription and placement fees."
      />
      <PaymentTestModeBanner />
      <ProviderPaymentPlanCard balanceCents={(summary?.unbilledPlacements ?? 0) * 20000} />

      <Alert>
        <Info className="h-4 w-4" />
        <AlertTitle>How Grow-Link charges</AlertTitle>
        <AlertDescription>
          {rand(buildingPrice)} per building per month for platform access, plus a once-off{" "}
          {rand(placementPrice)} for every student placed through Grow-Link. If you cancel, platform access stays open until the end of the period you have
          already paid for, then lapses automatically. Plan changes begin at your next renewal. A failed payment
          suspends access immediately until payment is restored.
        </AlertDescription>
      </Alert>




      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading your billing summary…
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Building2 className="h-4 w-4" aria-hidden /> Building subscription
              </CardTitle>
              <CardDescription>{rand(buildingPrice)} per building, per month.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-end gap-2">
                <span className="font-serif text-4xl font-semibold">
                  {rand(buildingPrice * Math.max(summary?.buildingCount ?? 0, 1))}
                </span>
                <span className="pb-1 text-sm text-muted-foreground">
                  / month for {summary?.buildingCount ?? 0} building{(summary?.buildingCount ?? 0) === 1 ? "" : "s"}
                </span>
              </div>
              <Separator />
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">Status:</span>
                {paymentFailed ? (
                  <Badge variant="destructive">Payment failed · access suspended</Badge>
                ) : inGrace ? (
                  <Badge variant="secondary">Cancelled · access until period end</Badge>
                ) : subActive ? (
                  <Badge>Active · {sub!.quantity} building{sub!.quantity === 1 ? "" : "s"}</Badge>
                ) : (
                  <Badge variant="secondary">{sub ? "Ended" : "Not subscribed"}</Badge>
                )}
                {subActive && sub?.currentPeriodEnd && (
                  <span className="text-muted-foreground">
                    {inGrace ? "access ends" : "renews"}{" "}
                    {new Date(sub.currentPeriodEnd).toLocaleDateString("en-ZA")}
                  </span>
                )}
              </div>
              <ul className="space-y-1 text-sm text-muted-foreground">
                {(summary?.buildings ?? []).map((b) => <li key={b.id}>• {b.name}</li>)}
                {!summary?.buildings.length && <li>No buildings linked to your account yet.</li>}
              </ul>
              <Button className="w-full" onClick={() => void subscribe()} disabled={busy === "sub"}>
                {busy === "sub" ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <CreditCard className="mr-2 h-4 w-4" aria-hidden />
                )}
                {subActive ? "Schedule building count change" : "Start subscription"}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4" aria-hidden /> Placement fees
              </CardTitle>
              <CardDescription>{rand(placementPrice)} for every student placed through Grow-Link.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-end gap-2">
                <span className="font-serif text-4xl font-semibold">{rand(placementPrice * dueNow)}</span>
                <span className="pb-1 text-sm text-muted-foreground">
                  due for {dueNow} placement{dueNow === 1 ? "" : "s"}
                </span>
              </div>
              <Separator />
              <p className="text-sm text-muted-foreground">
                {summary?.paidPlacements ?? 0} placement{(summary?.paidPlacements ?? 0) === 1 ? "" : "s"} already paid.
                {summary?.pendingBatch
                  ? ` ${summary.pendingBatch.count} placement(s) are staged and awaiting payment.`
                  : ""}
              </p>
              <Button
                className="w-full"
                onClick={() => void payPlacements()}
                disabled={busy === "placements" || dueNow < 1}
              >
                {busy === "placements" ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <CreditCard className="mr-2 h-4 w-4" aria-hidden />
                )}
                Pay {rand(placementPrice * dueNow)} placement fees
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ReceiptText className="h-4 w-4" aria-hidden /> Purchase history
          </CardTitle>
          <CardDescription>
            Every checkout on this account, with the amount charged and the date any assessment was unlocked.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {historyLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading your purchases…
            </div>
          ) : history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No purchases on this account yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <caption className="sr-only">Purchase history for this provider account</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Date</TableHead>
                    <TableHead scope="col">Item</TableHead>
                    <TableHead scope="col">Amount</TableHead>
                    <TableHead scope="col">Status</TableHead>
                    <TableHead scope="col">Assessment unlocked</TableHead>
                    <TableHead scope="col">Reference</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        {row.occurredAt ? new Date(row.occurredAt).toLocaleDateString("en-ZA") : "—"}
                      </TableCell>
                      <TableCell>{row.description}</TableCell>
                      <TableCell>
                        {row.currency === "ZAR"
                          ? rand(row.amountCents)
                          : `${row.currency} ${(row.amountCents / 100).toFixed(2)}`}
                      </TableCell>
                      <TableCell>
                        <Badge variant={["completed", "paid", "billed"].includes(row.status) ? "default" : "secondary"}>
                          {row.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {row.unlockedAssessmentAt
                          ? new Date(row.unlockedAssessmentAt).toLocaleDateString("en-ZA")
                          : "—"}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">{row.id}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Button variant="ghost" onClick={() => void load()} disabled={loading}>
        <RefreshCw className="mr-2 h-4 w-4" aria-hidden /> Refresh billing status
      </Button>
    </div>
  );
}
