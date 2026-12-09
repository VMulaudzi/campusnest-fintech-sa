import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { KeyRound, Loader2, ReceiptText, CalendarClock, CreditCard } from "lucide-react";
import { useMyStudentIds } from "@/hooks/use-my-student-ids";

export const Route = createFileRoute("/portal/housing/tenancy")({
  head: () => ({
    meta: [
      { title: "My tenancy — Grow-Link" },
      {
        name: "description",
        content: "Your room, lease dates, rent due dates and payment history in one place.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TenancyPage,
});

const money = (n: number) =>
  `R${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2 })}`;
const day = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-ZA") : "—");

function TenancyPage() {
  const { studentIds, userId, isLoading: loadingIdentity } = useMyStudentIds();

  const q = useQuery({
    queryKey: ["portal-tenancy", userId, studentIds],
    enabled: !!userId && studentIds.length > 0,
    queryFn: async () => {
      const [allocs, invoices, payments] = await Promise.all([
        supabase
          .from("allocations")
          .select(
            "id, lease_start, lease_end, monthly_rate, status, bed_label, room:rooms(room_number, room_type, accommodation:accommodations(name, address))",
          )
          .in("student_id", studentIds)
          .order("lease_start", { ascending: false }),
        supabase
          .from("invoices")
          .select("id, reference, period_month, amount, amount_paid, status, due_date")
          .in("student_id", studentIds)
          .order("period_month", { ascending: false }),
        supabase
          .from("rent_payments")
          .select("id, amount, status, created_at, invoice_id")
          .in("student_id", studentIds)
          .order("created_at", { ascending: false }),
      ]);
      return {
        allocs: allocs.data ?? [],
        invoices: invoices.data ?? [],
        payments: payments.data ?? [],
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

  const allocs = q.data?.allocs ?? [];
  const alloc = allocs.find((a) => a.status === "active") ?? allocs[0];
  const invoices = q.data?.invoices ?? [];
  const payments = q.data?.payments ?? [];
  const outstanding = invoices.reduce(
    (sum, i) => sum + Math.max(0, Number(i.amount ?? 0) - Number(i.amount_paid ?? 0)),
    0,
  );
  const nextDue = invoices
    .filter((i) => Number(i.amount ?? 0) - Number(i.amount_paid ?? 0) > 0 && i.due_date)
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-xl font-semibold tracking-tight sm:text-2xl md:text-3xl">
          My tenancy
        </h1>
        <p className="text-sm text-muted-foreground">
          Your room, lease dates, rent due dates and payment history.
        </p>
        <Link
          to="/portal/housing"
          className="mt-1 inline-block text-sm text-primary underline underline-offset-2"
        >
          Back to my housing
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4" /> Where you live
          </CardTitle>
          <CardDescription>Your current placement and lease period.</CardDescription>
        </CardHeader>
        <CardContent>
          {alloc ? (
            <div className="space-y-1 text-sm">
              <div className="font-medium">
                {(alloc.room as { accommodation?: { name?: string } } | null)?.accommodation
                  ?.name ?? "Residence"}
                {" — Room "}
                {(alloc.room as { room_number?: string } | null)?.room_number}
                {alloc.bed_label ? ` ${alloc.bed_label}` : ""}
              </div>
              <div className="text-muted-foreground">
                {(alloc.room as { accommodation?: { address?: string } } | null)?.accommodation
                  ?.address ?? ""}
              </div>
              <div className="text-muted-foreground">
                Lease {day(alloc.lease_start)} – {day(alloc.lease_end)} ·{" "}
                {money(alloc.monthly_rate)}/month
              </div>
              <Badge variant="secondary" className="mt-1 capitalize">
                {alloc.status}
              </Badge>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              You have no placement yet. Once your application is approved and a room is allocated,
              your tenancy will show here.
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="h-4 w-4" /> Next payment due
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">{nextDue ? day(nextDue.due_date) : "—"}</div>
            <p className="text-sm text-muted-foreground">
              {nextDue
                ? `${money(Number(nextDue.amount) - Number(nextDue.amount_paid ?? 0))} for ${new Date(nextDue.period_month).toLocaleDateString("en-ZA", { month: "long", year: "numeric" })}`
                : "Nothing due right now."}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ReceiptText className="h-4 w-4" /> Outstanding balance
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">{money(outstanding)}</div>
            <Button asChild size="sm" className="mt-3">
              <Link to="/portal/housing/rent">
                <CreditCard className="mr-1 h-4 w-4" /> Pay my rent
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Rent due dates</CardTitle>
        </CardHeader>
        <CardContent>
          {invoices.length ? (
            <ul className="divide-y text-sm">
              {invoices.map((inv) => {
                const due = Math.max(0, Number(inv.amount ?? 0) - Number(inv.amount_paid ?? 0));
                return (
                  <li key={inv.id} className="flex items-center justify-between gap-3 py-2">
                    <div>
                      <div className="font-medium">
                        {new Date(inv.period_month).toLocaleDateString("en-ZA", {
                          month: "long",
                          year: "numeric",
                        })}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {inv.reference ?? ""} {inv.due_date ? `· due ${day(inv.due_date)}` : ""}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-medium">{money(Number(inv.amount))}</div>
                      <div className="text-xs text-muted-foreground">
                        {due > 0 ? `${money(due)} outstanding` : "Settled"}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No rent invoices yet.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Payment history</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length ? (
            <ul className="divide-y text-sm">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                  <div>
                    <div className="font-medium">{money(Number(p.amount))}</div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(p.created_at).toLocaleString("en-ZA")}
                    </div>
                  </div>
                  <Badge
                    variant={
                      p.status === "completed" || p.status === "paid" ? "secondary" : "outline"
                    }
                    className="capitalize"
                  >
                    {String(p.status).replace(/_/g, " ")}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
