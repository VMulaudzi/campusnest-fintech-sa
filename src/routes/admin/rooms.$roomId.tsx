import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import {
  ArrowLeft, DoorOpen, KeyRound, Wifi, Zap, BookOpen, ShieldCheck,
  UtensilsCrossed, Bus, Flame, HeartPulse, MapPin, Building2,
} from "lucide-react";

export const Route = createFileRoute("/admin/rooms/$roomId")({
  head: () => ({ meta: [{ title: "Room detail — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: RoomDetail,
  notFoundComponent: () => <div className="p-6 text-sm text-muted-foreground">Room not found.</div>,
  errorComponent: ({ error, reset }) => {
    const router = useRouter();
    return (
      <div className="p-6">
        <p className="text-sm text-destructive">Failed to load: {(error as Error).message}</p>
        <button className="mt-3 text-sm text-primary underline underline-offset-2"
          onClick={() => { reset(); router.invalidate(); }}>Retry</button>
      </div>
    );
  },
});

type Lease = {
  id: string; bed_label: string | null; lease_start: string | null; lease_end: string | null;
  monthly_rate: number | null;
  student: { first_name: string; last_name: string; student_number: string | null; phone: string | null; email: string | null } | null;
};

function useRoom(roomId: string) {
  return useQuery({
    queryKey: ["room-detail", roomId],
    queryFn: async () => {
      const roomR = await supabase.from("rooms").select("*").eq("id", roomId).maybeSingle();
      if (roomR.error) throw roomR.error;
      if (!roomR.data) return null;
      const room = roomR.data;

      const accR = await supabase.from("accommodations").select("*").eq("id", room.accommodation_id).maybeSingle();
      if (accR.error) throw accR.error;
      const acc = accR.data;

      const allocR = await supabase.from("allocations")
        .select("id,bed_label,lease_start,lease_end,monthly_rate,status,student:students(first_name,last_name,student_number,phone,email)")
        .eq("status", "active").eq("room_id", roomId);
      if (allocR.error) throw allocR.error;

      return { room, acc, leases: (allocR.data ?? []) as unknown as Lease[] };
    },
  });
}

const zar = (n: number | null | undefined) =>
  n == null ? "—" : "R " + Number(n).toLocaleString("en-ZA", { maximumFractionDigits: 0 });

function RoomDetail() {
  const { roomId } = Route.useParams();
  const { data, isLoading, error } = useRoom(roomId);

  if (isLoading) {
    return <div><PageHeader title="Room" description="Loading…" /><Card className="p-6"><Skeleton className="h-24 w-full" /></Card></div>;
  }
  if (error) return <div className="p-6 text-sm text-destructive">Failed to load: {(error as Error).message}</div>;
  if (!data) return <div className="p-6 text-sm text-muted-foreground">Room not found.</div>;

  const { room, acc, leases } = data;
  const active = leases.length;
  const vacancy = Math.max(0, room.capacity - active);
  const occ = room.capacity ? Math.round((active / room.capacity) * 100) : 0;

  const facilities: Array<{ key: string; label: string; on: boolean; icon: React.ComponentType<{ className?: string }> }> = acc ? [
    { key: "wifi", label: "Wi-Fi", on: !!acc.has_wifi, icon: Wifi },
    { key: "power", label: "Backup power", on: !!acc.has_backup_power, icon: Zap },
    { key: "study", label: "Study areas", on: !!acc.has_study_areas, icon: BookOpen },
    { key: "sec", label: "24/7 security", on: !!acc.has_security_24_7, icon: ShieldCheck },
    { key: "meals", label: "Daily meals", on: !!acc.has_daily_meals, icon: UtensilsCrossed },
    { key: "transport", label: "Transport service", on: !!acc.has_transport_service, icon: Bus },
    { key: "fire", label: "Fire safety cert", on: !!acc.has_fire_safety_cert, icon: Flame },
    { key: "health", label: "Health & safety cert", on: !!acc.has_health_safety_cert, icon: HeartPulse },
    { key: "zoning", label: "Zoning cert", on: !!acc.has_zoning_cert, icon: MapPin },
  ] : [];

  return (
    <div>
      {acc && (
        <Link
          to="/admin/accommodations/$accommodationId"
          params={{ accommodationId: acc.id }}
          className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Back to {acc.name}
        </Link>
      )}
      <PageHeader
        title={`Room ${room.room_number}`}
        description={[acc?.name, room.room_type].filter(Boolean).join(" · ") || "Room capacity, facilities and active leases."}
      />

      <div className="flex flex-wrap items-center gap-2">
        {room.room_type && <Badge variant="outline">{room.room_type}</Badge>}
        <Badge variant={room.is_available ? "default" : "secondary"}>
          {room.is_available ? "Available" : "Unavailable"}
        </Badge>
        {acc?.accreditation_status && (
          <Badge variant={acc.accreditation_status === "accredited" ? "default" : "secondary"}>
            Building {String(acc.accreditation_status).replace(/_/g, " ")}
          </Badge>
        )}
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-4">
        <Card className="p-4 shadow-soft">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Capacity (beds)</p>
          <p className="mt-2 font-serif text-2xl font-semibold">{room.capacity}</p>
        </Card>
        <Card className="p-4 shadow-soft">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Active leases</p>
          <p className="mt-2 font-serif text-2xl font-semibold">{active}</p>
        </Card>
        <Card className="p-4 shadow-soft">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Vacancy</p>
          <p className="mt-2 font-serif text-2xl font-semibold">{vacancy}</p>
          <Progress value={occ} className="mt-2 h-1.5" />
          <p className="mt-1 text-[11px] text-muted-foreground">{occ}% occupied</p>
        </Card>
        <Card className="p-4 shadow-soft">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Monthly rate</p>
          <p className="mt-2 font-serif text-2xl font-semibold">{zar(room.monthly_rate)}</p>
        </Card>
      </div>

      <Card className="mt-6 shadow-soft">
        <CardContent className="p-5">
          <p className="font-serif text-base font-semibold">Accredited facilities</p>
          <p className="text-xs text-muted-foreground">Inherited from {acc?.name ?? "the building"}.</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 md:grid-cols-3">
            {facilities.map((f) => (
              <div key={f.key} className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${
                f.on ? "border-primary/30 bg-primary/5 text-foreground" : "border-border/60 bg-muted/30 text-muted-foreground"
              }`}>
                <f.icon className={`h-4 w-4 ${f.on ? "text-primary" : ""}`} />
                <span className="flex-1">{f.label}</span>
                <span className="text-[11px] uppercase tracking-wider">{f.on ? "Yes" : "No"}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="mt-6 shadow-soft">
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-serif text-base font-semibold">Active leases</p>
              <p className="text-xs text-muted-foreground">Students currently housed in this room.</p>
            </div>
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <KeyRound className="h-3.5 w-3.5" /> {active} of {room.capacity} beds ·
              <DoorOpen className="h-3.5 w-3.5" /> {vacancy} vacant
            </span>
          </div>
          {leases.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No active leases in this room.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Student</th>
                    <th className="py-2 pr-3 font-medium">Student #</th>
                    <th className="py-2 pr-3 font-medium">Contact</th>
                    <th className="py-2 pr-3 font-medium">Bed</th>
                    <th className="py-2 pr-3 font-medium">Lease</th>
                    <th className="py-2 pr-3 font-medium text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {leases.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 pr-3">{l.student ? `${l.student.first_name} ${l.student.last_name}` : "—"}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{l.student?.student_number ?? "—"}</td>
                      <td className="py-2 pr-3 text-muted-foreground">
                        {l.student?.phone ?? l.student?.email ?? "—"}
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground">{l.bed_label ?? "—"}</td>
                      <td className="py-2 pr-3 text-muted-foreground">
                        {l.lease_start ?? "—"}{l.lease_end ? ` → ${l.lease_end}` : ""}
                      </td>
                      <td className="py-2 pr-3 text-right">{zar(l.monthly_rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {!acc && (
        <Card className="mt-6 p-5 text-sm text-muted-foreground">
          <div className="flex items-center gap-2"><Building2 className="h-4 w-4" /> Parent building not found.</div>
        </Card>
      )}
    </div>
  );
}
