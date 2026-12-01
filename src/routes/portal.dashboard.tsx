import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Briefcase, Wallet, CalendarClock, Loader2, FileText, Home, Wrench } from "lucide-react";

export const Route = createFileRoute("/portal/dashboard")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "My progress — Grow-Link Student Portal" },
      { name: "description", content: "Track your lease, housing applications, maintenance issues, jobs, payments and deadlines in one place." },
      { property: "og:title", content: "My progress — Grow-Link Student Portal" },
      { property: "og:description", content: "Track your lease, housing applications, maintenance issues, jobs, payments and deadlines in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StudentDashboard,
});

const db = supabase as any;
const rand = (n: unknown) => `R${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" }) : "—");
const OPEN_JOB = ["interested", "applied", "interview", "offer"];

type Deadline = { date: string; label: string; kind: string; to: string };

function StudentDashboard() {
  const q = useQuery({
    queryKey: ["student-dashboard"],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) return null;
      const { data: student } = await db.from("students").select("id, first_name").eq("user_id", uid).maybeSingle();
      const sid = student?.id;
      const none = { data: [] };
      const [jobs, payouts, invoices, rent, alloc, apps, maint, accepts, signed] = await Promise.all([
        db.from("opportunity_applications").select("id, status, applied_at, updated_at, opportunity:opportunities(title, type, provider_org, closes_at)").eq("user_id", uid).order("updated_at", { ascending: false }),
        sid ? db.from("pay_student_payouts").select("id, category, period_month, net_amount, status, released_at, settled_at, reference").eq("student_id", sid).order("period_month", { ascending: false }).limit(12) : none,
        sid ? db.from("invoices").select("id, reference, period_month, due_date, amount, amount_paid, status").eq("student_id", sid).order("due_date", { ascending: false }).limit(12) : none,
        sid ? db.from("rent_payments").select("id, amount, status, created_at").eq("student_id", sid).order("created_at", { ascending: false }).limit(6) : none,
        sid ? db.from("allocations").select("lease_start, lease_end, status, monthly_rate, bed_label, room:rooms(room_number, accommodation:accommodations(name))").eq("student_id", sid).in("status", ["active", "pending"]).order("created_at", { ascending: false }).limit(1).maybeSingle() : { data: null },
        sid ? db.from("applications").select("id, status, academic_year, submitted_at, updated_at, accommodation:accommodations!applications_accommodation_id_fkey(name)").eq("student_id", sid).order("created_at", { ascending: false }).limit(10) : none,
        sid ? db.from("maintenance_requests").select("id, title, status, priority, created_at, scheduled_for, completed_at").eq("student_id", sid).order("created_at", { ascending: false }).limit(10) : none,
        db.from("lease_acceptances").select("id, accepted_at, lease_document:lease_documents(title, doc_type)").eq("user_id", uid).order("accepted_at", { ascending: false }).limit(5),
        sid ? db.from("student_signed_leases").select("id, file_name, created_at").eq("student_id", sid).order("created_at", { ascending: false }).limit(5) : none,
      ]);
      return { student, jobs: jobs.data ?? [], payouts: payouts.data ?? [], invoices: invoices.data ?? [], rent: rent.data ?? [], alloc: alloc.data ?? null, leaseEnd: alloc.data?.lease_end ?? null, apps: apps.data ?? [], appsErr: apps.error?.message, maint: maint.data ?? [], accepts: accepts.data ?? [], signed: signed.data ?? [] };
    },
  });

  if (q.isLoading) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (q.error) return <p className="text-sm text-destructive">{(q.error as Error).message}</p>;
  const d = q.data;
  if (!d) return null;

  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const in60 = new Date(now.getTime() + 60 * 864e5).toISOString().slice(0, 10);
  const deadlines: Deadline[] = [];
  for (const j of d.jobs) {
    const c = j.opportunity?.closes_at?.slice(0, 10);
    if (c && c >= today && OPEN_JOB.includes(j.status)) deadlines.push({ date: c, label: `${j.opportunity.title} closes`, kind: "Job", to: "/portal/nexus" });
  }
  for (const i of d.invoices) {
    if (i.due_date && i.status !== "paid" && Number(i.amount_paid ?? 0) < Number(i.amount ?? 0)) deadlines.push({ date: i.due_date, label: `Rent ${i.reference ?? ""} due · ${rand(Number(i.amount) - Number(i.amount_paid ?? 0))}`, kind: i.due_date < today ? "Overdue" : "Rent", to: "/portal/housing/rent" });
  }
  if (d.leaseEnd && d.leaseEnd >= today && d.leaseEnd <= in60) deadlines.push({ date: d.leaseEnd, label: "Your lease ends", kind: "Lease", to: "/portal/lease" });
  deadlines.sort((a, b) => a.date.localeCompare(b.date));

  const openMaint = d.maint.filter((m: any) => !["completed", "paid", "cancelled"].includes(m.status)).length;

  const received = d.payouts.filter((p: any) => ["released", "settled", "paid"].includes(p.status)).reduce((s: number, p: any) => s + Number(p.net_amount ?? 0), 0);
  const owing = d.invoices.reduce((s: number, i: any) => s + Math.max(0, Number(i.amount ?? 0) - Number(i.amount_paid ?? 0)), 0);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-semibold">My progress</h1>
        <p className="text-sm text-muted-foreground">Your lease, housing applications, maintenance issues, jobs, payments and what's coming up next.</p>
      </div>

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
        <Stat label="Open maintenance issues" value={String(openMaint)} />
        <Stat label="Funding received" value={rand(received)} />
        <Stat label="Rent still owing" value={rand(owing)} />
        <Stat label="Upcoming deadlines" value={String(deadlines.length)} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><FileText className="h-4 w-4" /> My lease</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {d.alloc ? (
              <div className="rounded-md border p-2">
                <p className="font-medium">{d.alloc.room?.accommodation?.name ?? "Residence"} · Room {d.alloc.room?.room_number ?? "—"}{d.alloc.bed_label ? ` (${d.alloc.bed_label})` : ""}</p>
                <p className="text-xs text-muted-foreground">{fmt(d.alloc.lease_start)} – {fmt(d.alloc.lease_end)}{d.alloc.monthly_rate ? ` · ${rand(d.alloc.monthly_rate)}/month` : ""}</p>
                <Badge variant="secondary" className="mt-1 capitalize">{d.alloc.status}</Badge>
              </div>
            ) : <p className="text-muted-foreground">No room allocated yet.</p>}
            <p className="text-xs">Agreements accepted: {d.accepts.length ? d.accepts.map((a: any) => `${a.lease_document?.title ?? "Lease"} (${fmt(a.accepted_at)})`).join(", ") : "none yet"}</p>
            <p className="text-xs">Signed lease uploaded: {d.signed.length ? `${d.signed[0].file_name ?? "Yes"} (${fmt(d.signed[0].created_at)})` : "not yet"}</p>
            <Link to="/portal/lease" className="block text-xs underline">Open Lease & rules</Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Home className="h-4 w-4" /> My housing applications</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {d.apps.length === 0 ? (
              <p className="text-muted-foreground">No applications yet. <Link to="/portal/housing" className="underline">Apply for housing</Link></p>
            ) : d.apps.map((a: any) => (
              <Link key={a.id} to="/portal/housing/applications/$id" params={{ id: a.id }} className="flex items-center justify-between gap-2 rounded-md border p-2 hover:bg-muted">
                <div className="min-w-0">
                  <p className="truncate font-medium">{a.accommodation?.name ?? "Any residence"}</p>
                  <p className="text-xs text-muted-foreground">{a.academic_year ?? ""}{a.submitted_at ? ` · sent ${fmt(a.submitted_at)}` : ""}</p>
                </div>
                <Badge variant={a.status === "rejected" ? "destructive" : a.status === "approved" || a.status === "room_allocated" ? "default" : "secondary"} className="capitalize">{String(a.status).replace(/_/g, " ")}</Badge>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Wrench className="h-4 w-4" /> My maintenance issues</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {d.maint.length === 0 ? (
              <p className="text-muted-foreground">No issues reported. <Link to="/portal/maintenance" className="underline">Report one</Link></p>
            ) : d.maint.map((m: any) => (
              <div key={m.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{m.title}</p>
                  <p className="text-xs text-muted-foreground">Reported {fmt(m.created_at)}{m.scheduled_for ? ` · visit ${fmt(m.scheduled_for)}` : ""}{m.completed_at ? ` · fixed ${fmt(m.completed_at)}` : ""}</p>
                </div>
                <Badge variant={m.status === "completed" || m.status === "paid" ? "default" : "secondary"} className="capitalize">{String(m.status).replace(/_/g, " ")}</Badge>
              </div>
            ))}
            <Link to="/portal/maintenance" className="block text-xs underline">Go to Maintenance</Link>
          </CardContent>
        </Card>
      </div>


      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarClock className="h-4 w-4" /> Upcoming deadlines</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {deadlines.length === 0 ? <p className="text-muted-foreground">Nothing due right now.</p> : deadlines.slice(0, 10).map((x, i) => (
            <Link key={i} to={x.to} className="flex items-center justify-between gap-2 rounded-md border p-2 hover:bg-muted">
              <span className="min-w-0 truncate">{x.label}</span>
              <span className="flex shrink-0 items-center gap-2">
                <Badge variant={x.kind === "Overdue" ? "destructive" : "secondary"}>{x.kind}</Badge>
                <span className="text-muted-foreground">{fmt(x.date)}</span>
              </span>
            </Link>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Briefcase className="h-4 w-4" /> My jobs & opportunities</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {d.jobs.length === 0 ? (
              <p className="text-muted-foreground">No applications yet. <Link to="/portal/nexus" className="underline">Browse opportunities</Link></p>
            ) : d.jobs.slice(0, 8).map((j: any) => (
              <div key={j.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{j.opportunity?.title ?? "Opportunity"}</p>
                  <p className="truncate text-xs text-muted-foreground">{j.opportunity?.provider_org ?? ""}{j.opportunity?.closes_at ? ` · closes ${fmt(j.opportunity.closes_at)}` : ""}</p>
                </div>
                <Badge variant={j.status === "offer" ? "default" : j.status === "rejected" ? "destructive" : "secondary"} className="capitalize">{j.status}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Wallet className="h-4 w-4" /> My payments</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {d.payouts.length === 0 && d.rent.length === 0 ? <p className="text-muted-foreground">No payments yet.</p> : <>
              {d.payouts.slice(0, 6).map((p: any) => (
                <div key={p.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium capitalize">{String(p.category ?? "Funding").replace(/_/g, " ")}</p>
                    <p className="text-xs text-muted-foreground">{p.period_month ? fmt(p.period_month) : ""}{p.reference ? ` · ${p.reference}` : ""}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium">{rand(p.net_amount)}</p>
                    <Badge variant="secondary" className="capitalize">{p.status}</Badge>
                  </div>
                </div>
              ))}
              {d.rent.slice(0, 3).map((r: any) => (
                <div key={r.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
                  <div><p className="font-medium">Rent payment</p><p className="text-xs text-muted-foreground">{fmt(r.created_at)}</p></div>
                  <div className="text-right"><p className="font-medium">{rand(r.amount)}</p><Badge variant="secondary" className="capitalize">{r.status}</Badge></div>
                </div>
              ))}
              <Link to="/portal/funding" className="block text-xs underline">See all my funding</Link>
            </>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card><CardContent className="p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
    </CardContent></Card>
  );
}
