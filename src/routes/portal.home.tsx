import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ResidencePhotoStrip } from "@/components/residence-photo-strip";
import { Building2, Bus, Wrench, Wallet, Loader2 } from "lucide-react";

export const Route = createFileRoute("/portal/home")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "My residence — Grow-Link Student Portal" },
      { name: "description", content: "Your residence, bus times, maintenance requests and funding in one place." },
      { property: "og:title", content: "My residence — Grow-Link Student Portal" },
      { property: "og:description", content: "Your residence, bus times, maintenance requests and funding in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StudentHome,
});

const db = supabase as any;
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date().getDay()];

function StudentHome() {
  const q = useQuery({
    queryKey: ["student-home"],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) return null;
      const { data: student } = await db.from("students").select("id, first_name, last_name").eq("user_id", uid).maybeSingle();
      if (!student) return { student: null };
      const { data: alloc } = await db.from("allocations")
        .select("status, bed_label, lease_start, lease_end, monthly_rate, room:rooms(room_number, room_type, accommodation:accommodations(id, name, address))")
        .eq("student_id", student.id).in("status", ["active", "pending"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
      const accId = alloc?.room?.accommodation?.id;
      const [bus, maint, funding, rep] = await Promise.all([
        accId ? db.from("transport_schedules").select("*").eq("accommodation_id", accId).eq("active", true).order("departure_time") : { data: [] },
        db.from("maintenance_requests").select("id, title, status, created_at, category").eq("student_id", student.id).order("created_at", { ascending: false }).limit(5),
        db.from("pay_student_funding_profiles").select("funding_programme, academic_year, funding_status, funding_start, funding_end").eq("student_id", student.id).order("academic_year", { ascending: false }).limit(3),
        db.from("residence_reps").select("id").eq("user_id", uid).eq("active", true).limit(1),
      ]);
      return { student, alloc, bus: bus.data ?? [], maint: maint.data ?? [], funding: funding.data ?? [], isRep: (rep.data ?? []).length > 0 };
    },
  });

  if (q.isLoading) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (q.error) return <p className="text-sm text-destructive">{(q.error as Error).message}</p>;
  const d = q.data;
  if (!d?.student) return (
    <Card><CardContent className="space-y-3 py-8 text-center text-sm">
      <p>Your sign-in isn't linked to a student record yet.</p>
      <Button asChild><Link to="/portal/housing">Apply for housing</Link></Button>
    </CardContent></Card>
  );
  const acc = d.alloc?.room?.accommodation;
  const today = d.bus.filter((b: any) => (b.days ?? []).includes(DAY));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Hi {d.student.first_name ?? "there"}</h1>
        <p className="text-sm text-muted-foreground">Everything about your stay in one place.{d.isRep && " You're a student rep for your residence."}</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-4 w-4" /> My residence</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {acc ? <>
              <ResidencePhotoStrip accommodationId={acc.id} name={acc.name} />
              <p className="pt-2 font-medium">{acc.name}</p>
              {acc.address && <p className="text-muted-foreground">{acc.address}</p>}
              <p>Room {d.alloc.room.room_number}{d.alloc.bed_label ? ` · Bed ${d.alloc.bed_label}` : ""} <Badge variant="secondary" className="ml-1">{d.alloc.status}</Badge></p>
              {d.alloc.lease_start && <p className="text-muted-foreground">Lease {d.alloc.lease_start} → {d.alloc.lease_end ?? "open"}</p>}
              {d.alloc.monthly_rate != null && <p>Rent R{Number(d.alloc.monthly_rate).toLocaleString("en-ZA")}/month</p>}
            </> : <>
              <p className="text-muted-foreground">You haven't been placed in a room yet.</p>
              <Button asChild size="sm" variant="outline"><Link to="/portal/housing">View my application</Link></Button>
            </>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Bus className="h-4 w-4" /> Today's buses ({DAY})</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {today.length === 0 ? <p className="text-muted-foreground">No buses scheduled today.</p> : today.slice(0, 8).map((b: any) => (
              <p key={b.id}><span className="font-medium">{String(b.departure_time).slice(0, 5)}</span> · {b.direction === "to_campus" ? "To campus" : "Back to residence"}{b.pickup_point ? ` · from ${b.pickup_point}` : ""}</p>
            ))}
            <Button asChild size="sm" variant="outline" className="mt-2"><Link to="/portal/transport">Full schedule</Link></Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Wrench className="h-4 w-4" /> My maintenance requests</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {d.maint.length === 0 ? <p className="text-muted-foreground">No requests yet.</p> : d.maint.map((m: any) => (
              <p key={m.id} className="flex items-center gap-2"><span className="truncate">{m.title}</span><Badge variant="outline" className="ml-auto shrink-0">{String(m.status).replace(/_/g, " ")}</Badge></p>
            ))}
            <Button asChild size="sm" variant="outline" className="mt-2"><Link to="/portal/maintenance">{d.isRep ? "Report or track residence issues" : "Report an issue"}</Link></Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Wallet className="h-4 w-4" /> My funding</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {d.funding.length === 0 ? <p className="text-muted-foreground">No funding on record.</p> : d.funding.map((f: any, i: number) => (
              <p key={i}>{f.funding_programme ?? "Funding"} {f.academic_year} <Badge variant="secondary" className="ml-1">{f.funding_status}</Badge></p>
            ))}
            <Button asChild size="sm" variant="outline" className="mt-2"><Link to="/portal/funding">Open My funding</Link></Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
