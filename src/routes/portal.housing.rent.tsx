import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, ReceiptText, CreditCard, CheckCircle2 } from "lucide-react";
import { useMyStudentIds } from "@/hooks/use-my-student-ids";
import { useRentCheckout } from "@/hooks/use-rent-checkout";
import { BackButton } from "@/components/back-button";
import { toast } from "sonner";

export const Route = createFileRoute("/portal/housing/rent")({
  head: () => ({
    meta: [
      { title: "Pay my rent — Grow-Link" },
      { name: "description", content: "View your rent invoices and pay the balance by card." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RentPage,
});

const money = (n: number) =>
  `R${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2 })}`;

type Invoice = {
  id: string;
  reference: string | null;
  period_month: string;
  amount: number;
  amount_paid: number;
  status: string;
  due_date: string | null;
};

function RentPage() {
  const { studentIds, userId, isLoading: loadingIdentity } = useMyStudentIds();
  const { payInvoice, loadingInvoiceId } = useRentCheckout();

  const q = useQuery({
    queryKey: ["portal-rent", userId, studentIds],
    enabled: !!userId && studentIds.length > 0,
    queryFn: async () => {
      const [invoices, payments] = await Promise.all([
        supabase
          .from("invoices")
          .select("id, reference, period_month, amount, amount_paid, status, due_date")
          .in("student_id", studentIds)
          .order("period_month", { ascending: false }),
        supabase
          .from("rent_payments")
          .select("id, amount, status, created_at, invoice_id")
          .in("student_id", studentIds)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      return {
        invoices: (invoices.data ?? []) as Invoice[],
        payments: (payments.data ?? []) as Array<{
          id: string;
          amount: number;
          status: string;
          created_at: string;
        }>,
      };
    },
  });

  if (loadingIdentity || (studentIds.length > 0 && q.isLoading)) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const invoices = q.data?.invoices ?? [];
  const outstanding = invoices.reduce(
    (sum, i) => sum + Math.max(0, Number(i.amount) - Number(i.amount_paid)),
    0,
  );

  const handlePay = async (invoiceId: string) => {
    try {
      await payInvoice(invoiceId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "We could not start the payment.");
    }
  };

  return (
    <div className="space-y-6">
      <BackButton />
      <div>
        <h1 className="font-serif text-xl font-semibold tracking-tight sm:text-2xl md:text-3xl">
          Pay my rent
        </h1>
        <p className="text-sm text-muted-foreground">
          Every rent invoice for your placement, and what is still owed.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ReceiptText className="h-4 w-4" /> Balance outstanding
          </CardTitle>
          <CardDescription>Total still due across all your invoices.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-semibold">{money(outstanding)}</div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Invoices</CardTitle>
        </CardHeader>
        <CardContent>
          {invoices.length ? (
            <ul className="divide-y text-sm">
              {invoices.map((inv) => {
                const balance = Math.max(0, Number(inv.amount) - Number(inv.amount_paid));
                return (
                  <li
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <div className="font-medium">
                        {new Date(inv.period_month).toLocaleDateString("en-ZA", {
                          month: "long",
                          year: "numeric",
                        })}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {inv.reference ?? ""}
                        {inv.due_date
                          ? ` · due ${new Date(inv.due_date).toLocaleDateString("en-ZA")}`
                          : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="font-medium">{money(inv.amount)}</div>
                        <Badge
                          variant={balance > 0 ? "secondary" : "outline"}
                          className="capitalize"
                        >
                          {balance > 0 ? `${money(balance)} due` : "Paid"}
                        </Badge>
                      </div>
                      {balance > 0 ? (
                        <Button
                          size="sm"
                          onClick={() => void handlePay(inv.id)}
                          disabled={loadingInvoiceId === inv.id}
                        >
                          {loadingInvoiceId === inv.id ? (
                            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                          ) : (
                            <CreditCard className="mr-1 h-4 w-4" />
                          )}
                          Pay now
                        </Button>
                      ) : (
                        <CheckCircle2
                          className="h-5 w-5 text-muted-foreground"
                          aria-label="Settled"
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No invoices yet. They appear once you are placed in a residence.{" "}
              <Link to="/portal/housing" className="text-primary underline underline-offset-2">
                Back to my housing
              </Link>
            </p>
          )}
        </CardContent>
      </Card>

      {q.data?.payments.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Payment history</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {q.data.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between py-2">
                  <span className="text-muted-foreground">
                    {new Date(p.created_at).toLocaleString("en-ZA")}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="font-medium">{money(p.amount)}</span>
                    <Badge variant="outline" className="capitalize">
                      {p.status}
                    </Badge>
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
