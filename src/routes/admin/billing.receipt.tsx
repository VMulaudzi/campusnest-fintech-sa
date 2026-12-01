import { createFileRoute, Link, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CheckCircle2, Loader2, Mail, ReceiptText, TriangleAlert } from "lucide-react";
import { getPaddleEnvironment } from "@/lib/paddle";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";
import { getCheckoutReceipt, type Receipt } from "@/lib/receipt.functions";

type Search = { _ptxn?: string; transaction?: string };

export const Route = createFileRoute("/admin/billing/receipt")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    _ptxn: typeof search._ptxn === "string" ? search._ptxn : undefined,
    transaction: typeof search.transaction === "string" ? search.transaction : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Payment receipt — Grow-Link" },
      { name: "description", content: "Confirmation and receipt for your Grow-Link payment, including the items purchased and the amount charged." },
      { property: "og:title", content: "Payment receipt — Grow-Link" },
      { property: "og:description", content: "Confirmation of a successful Grow-Link payment." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const money = (cents: number, currency: string) =>
  currency === "ZAR"
    ? `R${(cents / 100).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `${currency} ${(cents / 100).toFixed(2)}`;

function Page() {
  const search = useSearch({ from: "/admin/billing/receipt" });
  const transactionId = search.transaction ?? search._ptxn ?? "";
  const env = getPaddleEnvironment();
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (!transactionId) {
        setError("No payment reference was supplied.");
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const result = await getCheckoutReceipt({ data: { environment: env, transactionId } });
        if (!cancelled) setReceipt(result);
      } catch (e) {
        console.error(e);
        if (!cancelled) setError(e instanceof Error ? e.message : "This receipt could not be loaded.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [transactionId, env]);

  return (
    <div className="space-y-6">
      <PageHeader title="Payment receipt" description="Confirmation of your Grow-Link payment." />
      <PaymentTestModeBanner />

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Confirming your payment…
        </div>
      ) : error || !receipt ? (
        <Alert variant="destructive">
          <TriangleAlert className="h-4 w-4" aria-hidden />
          <AlertTitle>We couldn’t load this receipt</AlertTitle>
          <AlertDescription>
            {error ?? "This receipt could not be loaded."} Your payment may still have gone through — check your
            purchase history on the billing page.
          </AlertDescription>
        </Alert>
      ) : (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-5 w-5 text-primary" aria-hidden /> Payment successful
            </CardTitle>
            <CardDescription>
              {receipt.occurredAt
                ? `Paid on ${new Date(receipt.occurredAt).toLocaleString("en-ZA")}`
                : "Payment confirmed"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-end gap-2">
              <span className="font-serif text-4xl font-semibold">{money(receipt.totalCents, receipt.currency)}</span>
              <Badge className="mb-1">{receipt.status}</Badge>
            </div>
            <Separator />
            <ul className="space-y-2 text-sm">
              {receipt.lines.map((line, index) => (
                <li key={`${line.description}-${index}`} className="flex justify-between gap-4">
                  <span>
                    {line.description} × {line.quantity}
                  </span>
                  <span>{money(line.amountCents, receipt.currency)}</span>
                </li>
              ))}
              {receipt.taxCents > 0 && (
                <li className="flex justify-between gap-4 text-muted-foreground">
                  <span>Tax</span>
                  <span>{money(receipt.taxCents, receipt.currency)}</span>
                </li>
              )}
            </ul>
            <Separator />
            {receipt.unlockedAssessmentAt && (
              <p className="text-sm">
                Self-accreditation assessment unlocked on{" "}
                {new Date(receipt.unlockedAssessmentAt).toLocaleDateString("en-ZA")}.
              </p>
            )}
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Mail className="h-4 w-4" aria-hidden />
              {receipt.emailedTo
                ? `A copy of this receipt was emailed to ${receipt.emailedTo}.`
                : "We couldn’t email a copy right now — you can always view it here."}
            </p>
            <p className="font-mono text-xs text-muted-foreground">
              Reference: {receipt.transactionId}
              {receipt.invoiceNumber ? ` · Invoice ${receipt.invoiceNumber}` : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link to="/admin/billing">
                  <ReceiptText className="mr-2 h-4 w-4" aria-hidden /> Back to billing
                </Link>
              </Button>
              <Button variant="outline" onClick={() => window.print()}>
                Print receipt
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
