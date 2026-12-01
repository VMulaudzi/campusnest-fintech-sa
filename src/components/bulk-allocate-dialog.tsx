import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { notifyRoomAllocated } from "@/lib/allocation-notify";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, CheckCircle2, AlertTriangle, Building2 } from "lucide-react";
import { assertStudentNotDoubleAllocated, friendlyAllocationError } from "@/lib/allocation-conflicts";

export type BulkAllocApp = {
  id: string;
  student_id: string;
  academic_year: number;
  accommodation_id: string | null;
  preferred_room_type: string | null;
  students?: { first_name: string; last_name: string; student_number: string | null } | null;
};

type RoomRow = {
  id: string; room_number: string; room_type: string; capacity: number;
  monthly_rate: number; accommodation_id: string;
  accommodations: { name: string } | null;
};

type BusyRow = {
  room_id: string; bed_label: string | null; lease_start: string; lease_end: string;
};

export type BulkAllocResult = {
  appId: string;
  name: string;
  ok: boolean;
  detail: string;
};

const BED_LABELS = ["A", "B", "C", "D", "E", "F"];

function studentName(a: BulkAllocApp) {
  return a.students ? `${a.students.first_name} ${a.students.last_name}` : "Unknown student";
}

export function BulkAllocateDialog({
  apps, onClose, onDone,
}: {
  apps: BulkAllocApp[];
  onClose: () => void;
  onDone: () => void;
}) {
  const defaultYear = apps[0]?.academic_year ?? new Date().getFullYear();
  const [start, setStart] = useState(new Date().toISOString().slice(0, 10));
  const [end, setEnd] = useState(`${defaultYear}-12-31`);
  const [scope, setScope] = useState<string>("preferred"); // "preferred" | accommodation id
  const [rateOverride, setRateOverride] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<BulkAllocResult[] | null>(null);

  const accomQ = useQuery({
    queryKey: ["bulk_alloc_accommodations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accommodations")
        .select("id, name")
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const roomsQ = useQuery({
    queryKey: ["bulk_alloc_rooms", start, end],
    queryFn: async () => {
      const [{ data: rooms, error }, { data: busy, error: e2 }] = await Promise.all([
        supabase
          .from("rooms")
          .select("id, room_number, room_type, capacity, monthly_rate, accommodation_id, accommodations(name)")
          .order("room_number"),
        supabase
          .from("allocations")
          .select("room_id, bed_label, lease_start, lease_end")
          .in("status", ["pending", "active"]),
      ]);
      if (error) throw error;
      if (e2) throw e2;
      return {
        rooms: (rooms ?? []) as unknown as RoomRow[],
        busy: (busy ?? []) as unknown as BusyRow[],
      };
    },
  });

  const overlapping = useMemo(
    () => (roomsQ.data?.busy ?? []).filter((b) => b.lease_start <= end && b.lease_end >= start),
    [roomsQ.data, start, end],
  );

  const capacityPreview = useMemo(() => {
    const rooms = roomsQ.data?.rooms ?? [];
    const scoped = scope === "preferred" ? rooms : rooms.filter((r) => r.accommodation_id === scope);
    const taken = new Map<string, number>();
    overlapping.forEach((b) => taken.set(b.room_id, (taken.get(b.room_id) ?? 0) + 1));
    const free = scoped.reduce((sum, r) => sum + Math.max(0, r.capacity - (taken.get(r.id) ?? 0)), 0);
    return { rooms: scoped.length, free };
  }, [roomsQ.data, scope, overlapping]);

  const datesValid = !!start && !!end && end >= start;

  async function run() {
    if (!datesValid) return;
    setRunning(true);
    setProgress(0);
    const out: BulkAllocResult[] = [];

    const rooms = roomsQ.data?.rooms ?? [];
    // Local availability ledger so the batch never double-books within itself.
    const taken = new Map<string, string[]>(); // room_id -> bed labels (or "_" for single rooms)
    overlapping.forEach((b) => {
      taken.set(b.room_id, [...(taken.get(b.room_id) ?? []), b.bed_label ?? "_"]);
    });

    for (const app of apps) {
      const name = studentName(app);
      try {
        const pool = rooms.filter((r) => {
          if (scope !== "preferred") return r.accommodation_id === scope;
          return app.accommodation_id ? r.accommodation_id === app.accommodation_id : true;
        });
        if (pool.length === 0) {
          out.push({ appId: app.id, name, ok: false, detail: "No rooms in the selected residence" });
          continue;
        }

        const candidates = pool
          .map((r) => {
            const used = taken.get(r.id) ?? [];
            return { r, free: r.capacity - used.length, used };
          })
          .filter((c) => c.free > 0)
          .sort((a, b) => {
            const ta = app.preferred_room_type && a.r.room_type === app.preferred_room_type ? 0 : 1;
            const tb = app.preferred_room_type && b.r.room_type === app.preferred_room_type ? 0 : 1;
            if (ta !== tb) return ta - tb;
            return b.free - a.free;
          });

        if (candidates.length === 0) {
          out.push({ appId: app.id, name, ok: false, detail: "No free bed for this lease period" });
          continue;
        }

        const pick = candidates[0];
        const bed = pick.r.capacity > 1
          ? BED_LABELS.slice(0, pick.r.capacity).find((b) => !pick.used.includes(b)) ?? null
          : null;
        if (pick.r.capacity > 1 && !bed) {
          out.push({ appId: app.id, name, ok: false, detail: "All beds taken in matching rooms" });
          continue;
        }

        const monthly = Number(rateOverride || pick.r.monthly_rate || 0);
        if (!monthly) {
          out.push({ appId: app.id, name, ok: false, detail: "No monthly rate on the room — set a rate override" });
          continue;
        }

        await assertStudentNotDoubleAllocated(app.student_id, start, end, null, {
          accommodationId: pick.r.accommodation_id,
          roomId: pick.r.id,
        });

        const { error } = await supabase.from("allocations").insert({
          student_id: app.student_id,
          room_id: pick.r.id,
          application_id: app.id,
          lease_start: start,
          lease_end: end,
          monthly_rate: monthly,
          status: "active",
          bed_label: bed,
        } as never);

        if (error) {
          out.push({ appId: app.id, name, ok: false, detail: friendlyAllocationError(error) });
        } else {
          void notifyRoomAllocated(app.id);
          taken.set(pick.r.id, [...(taken.get(pick.r.id) ?? []), bed ?? "_"]);
          out.push({
            appId: app.id, name, ok: true,
            detail: `${pick.r.accommodations?.name ?? "Residence"} · Room ${pick.r.room_number}${bed ? `-${bed}` : ""}`,
          });
        }
      } catch (e) {
        out.push({ appId: app.id, name, ok: false, detail: friendlyAllocationError(e) });
      }
      setProgress((p) => p + 1);
    }

    setResults(out);
    setRunning(false);
    onDone();
  }

  const okCount = results?.filter((r) => r.ok).length ?? 0;
  const failCount = results ? results.length - okCount : 0;

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !running) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Bulk allocate rooms</DialogTitle>
          <DialogDescription>
            Allocate {apps.length} approved application{apps.length === 1 ? "" : "s"} in one run. Each student is matched
            to a free bed for the same lease period; conflicts are skipped and reported.
          </DialogDescription>
        </DialogHeader>

        {!results ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="text-xs">Lease start</Label>
                <Input type="date" value={start} max={end || undefined} onChange={(e) => setStart(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Lease end</Label>
                <Input type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
              </div>
            </div>
            {!datesValid && (
              <p className="text-xs text-destructive">Lease end must be on or after the lease start date.</p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="text-xs">Residence</Label>
                <Select value={scope} onValueChange={setScope}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="preferred">Use each application’s preferred residence</SelectItem>
                    {(accomQ.data ?? []).map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Monthly rate override (optional)</Label>
                <Input
                  type="number" min={0} placeholder="Use each room’s rate"
                  value={rateOverride} onChange={(e) => setRateOverride(e.target.value)}
                />
              </div>
            </div>

            {roomsQ.isLoading ? (
              <Skeleton className="h-10 w-full" />
            ) : (
              <div className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                <Building2 className="h-4 w-4" />
                {capacityPreview.free} free bed{capacityPreview.free === 1 ? "" : "s"} across {capacityPreview.rooms} room
                {capacityPreview.rooms === 1 ? "" : "s"} for {start} → {end}.
                {capacityPreview.free < apps.length && (
                  <span className="font-medium text-warning"> Not enough beds for every selected student.</span>
                )}
              </div>
            )}

            <div className="max-h-48 overflow-auto rounded-md border">
              <table className="w-full text-sm">
                <tbody>
                  {apps.map((a) => (
                    <tr key={a.id} className="border-b last:border-0">
                      <td className="px-3 py-1.5">{studentName(a)}</td>
                      <td className="px-3 py-1.5 text-xs text-muted-foreground">
                        {a.students?.student_number ? `#${a.students.student_number}` : "—"}
                      </td>
                      <td className="px-3 py-1.5 text-xs text-muted-foreground">
                        {a.preferred_room_type ?? "any room type"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {running && (
              <p className="text-xs text-muted-foreground">Allocating {progress} of {apps.length}…</p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Badge className="bg-success-soft text-success-ink">{okCount} allocated</Badge>
              {failCount > 0 && <Badge className="bg-warning-soft text-warning">{failCount} skipped</Badge>}
            </div>
            <div className="max-h-72 overflow-auto rounded-md border">
              <table className="w-full text-sm">
                <tbody>
                  {results.map((r) => (
                    <tr key={r.appId} className="border-b last:border-0">
                      <td className="w-6 px-3 py-2">
                        {r.ok
                          ? <CheckCircle2 className="h-4 w-4 text-success-ink" />
                          : <AlertTriangle className="h-4 w-4 text-warning" />}
                      </td>
                      <td className="px-2 py-2 font-medium">{r.name}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{r.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <DialogFooter>
          {!results ? (
            <>
              <Button variant="outline" onClick={onClose} disabled={running}>Cancel</Button>
              <Button onClick={() => void run()} disabled={running || !datesValid || apps.length === 0}>
                {running && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {running ? `Allocating ${progress}/${apps.length}…` : `Allocate ${apps.length} student${apps.length === 1 ? "" : "s"}`}
              </Button>
            </>
          ) : (
            <Button onClick={onClose}>Done</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
