import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Building2, KeyRound, Wrench, Search, Loader2, ReceiptText, Megaphone } from "lucide-react";
import { trackApplyClick } from "@/lib/apply-tracking";
import { useMyStudentIds } from "@/hooks/use-my-student-ids";
import { ClaimStudentRecordCard } from "@/components/claim-student-record-card";

export const Route = createFileRoute("/portal/housing/")({
  head: () => ({
    meta: [{ title: "My housing — Grow-Link" }, { name: "robots", content: "noindex" }],
  }),
  component: HousingHome,
});

const money = (n: number) =>
  `R${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2 })}`;

function HousingHome() {
  // Scope every read to the signed-in person's own student record(s); staff and
  // provider accounts can legitimately read many students' rows under RLS, so
  // an unfiltered query here would show them someone else's housing.
  const { studentIds, userId, isLoading: loadingIdentity } = useMyStudentIds();

  const q = useQuery({
    queryKey: ["portal-housing", userId, studentIds],
    enabled: !!userId && studentIds.length > 0,
    queryFn: async () => {
      const [apps, allocs, invoices] = await Promise.all([
        supabase
          .from("applications")
          .select("id, academic_year, status, submitted_at, preferred_room_type")
          .in("student_id", studentIds)
          .order("submitted_at", { ascending: false }),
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
          .order("period_month", { ascending: false })
          .limit(6),
      ]);
      return { apps: apps.data ?? [], allocs: allocs.data ?? [], invoices: invoices.data ?? [] };
    },
  });

  const messagesQ = useQuery({
    queryKey: ["portal-residence-messages", userId, studentIds],
    enabled: !!userId && studentIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("resident_messages")
        .select(
          "id, subject, body, audience, created_at, student_id, accommodation:accommodations(name)",
        )
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      // Broadcasts have no student_id; direct messages must be mine only.
      return (data ?? [])
        .filter((m) => !m.student_id || studentIds.includes(m.student_id))
        .slice(0, 10);
    },
  });

  if (loadingIdentity || (studentIds.length > 0 && q.isLoading)) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const alloc = q.data?.allocs.find((a) => a.status === "active") ?? q.data?.allocs[0];
  const messages = messagesQ.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl">
          My housing
        </h1>
        <p className="text-sm text-muted-foreground">
          Your accommodation application, placement, rent and maintenance in one place.
        </p>
      </div>

      <ClaimStudentRecordCard />

      {messages.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Megaphone className="h-4 w-4" /> Notices from your residence
            </CardTitle>
            <CardDescription>Messages from your accommodation provider.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {messages.map((m) => (
              <div key={m.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{m.subject}</span>
                  <Badge variant="outline" className="capitalize">
                    {m.audience === "student" ? "Direct" : "Building"}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {new Date(m.created_at).toLocaleString("en-ZA")}
                    {(m.accommodation as { name?: string } | null)?.name
                      ? ` · ${(m.accommodation as { name?: string }).name}`
                      : ""}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{m.body}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="h-4 w-4" /> Current placement
            </CardTitle>
            <CardDescription>Where you are placed for this academic year.</CardDescription>
          </div>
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
                {new Date(alloc.lease_start).toLocaleDateString("en-ZA")} –{" "}
                {new Date(alloc.lease_end).toLocaleDateString("en-ZA")} ·{" "}
                {money(alloc.monthly_rate)}/month
              </div>
              <Badge variant="secondary" className="mt-1 capitalize">
                {alloc.status}
              </Badge>
            </div>
          ) : (
            <div className="text-sm text-muted-foreground">
              You have no active placement yet.
              <div className="mt-3 flex flex-wrap gap-2">
                <Button asChild size="sm">
                  <Link
                    to="/portal/housing/apply"
                    search={{ accommodation: undefined }}
                    onClick={() => trackApplyClick("portal_housing")}
                  >
                    Apply for accommodation
                  </Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link to="/living/find">
                    <Search className="mr-1 h-4 w-4" /> Find options
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4" /> My applications
          </CardTitle>
        </CardHeader>
        <CardContent>
          {q.data?.apps.length ? (
            <ul className="divide-y text-sm">
              {q.data.apps.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                  <div>
                    <div className="font-medium">Academic year {a.academic_year}</div>
                    <div className="text-xs text-muted-foreground">
                      Submitted {new Date(a.submitted_at).toLocaleDateString("en-ZA")}
                      {a.preferred_room_type
                        ? ` · prefers ${String(a.preferred_room_type).replace(/_/g, " ")}`
                        : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="capitalize">
                      {String(a.status).replace(/_/g, " ")}
                    </Badge>
                    <Button asChild size="sm" variant="outline">
                      <Link to="/portal/housing/applications/$id" params={{ id: a.id }}>
                        Track
                      </Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No applications yet.{" "}
              <Link
                to="/portal/housing/apply"
                search={{ accommodation: undefined }}
                className="text-primary underline underline-offset-2"
              >
                Start one
              </Link>
              .
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-base">
            <ReceiptText className="h-4 w-4" /> Recent rent invoices
          </CardTitle>
          <Button asChild size="sm">
            <Link to="/portal/housing/rent">Pay my rent</Link>
          </Button>
        </CardHeader>

        <CardContent>
          {q.data?.invoices.length ? (
            <ul className="divide-y text-sm">
              {q.data.invoices.map((inv) => (
                <li key={inv.id} className="flex items-center justify-between py-2">
                  <div>
                    <div className="font-medium">
                      {new Date(inv.period_month).toLocaleDateString("en-ZA", {
                        month: "long",
                        year: "numeric",
                      })}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {inv.reference ?? ""}{" "}
                      {inv.due_date
                        ? `· due ${new Date(inv.due_date).toLocaleDateString("en-ZA")}`
                        : ""}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-medium">{money(inv.amount)}</div>
                    <Badge variant="secondary" className="capitalize">
                      {String(inv.status).replace(/_/g, " ")}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No invoices yet.</p>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/portal/housing/tenancy">
            <KeyRound className="mr-1 h-4 w-4" /> My tenancy
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link to="/portal/maintenance">
            <Wrench className="mr-1 h-4 w-4" /> Report maintenance
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link to="/portal/reports">Verification reports</Link>
        </Button>
      </div>
    </div>
  );
}
