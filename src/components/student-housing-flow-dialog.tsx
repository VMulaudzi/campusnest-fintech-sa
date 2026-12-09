import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { notifyRoomAllocated } from "@/lib/allocation-notify";
import { supabase } from "@/integrations/supabase/client";
import {
  assertNoDoubleBooking,
  assertStudentNotDoubleAllocated,
  friendlyAllocationError,
} from "@/lib/allocation-conflicts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { CheckCircle2, KeyRound, ClipboardCheck, Circle } from "lucide-react";
import { toast } from "sonner";

type Status =
  | "submitted"
  | "under_review"
  | "approved"
  | "rejected"
  | "waitlisted"
  | "withdrawn"
  | "room_allocated";

type AppRow = {
  id: string;
  student_id: string;
  status: Status;
  academic_year: number;
  accommodation_id: string | null;
  preferred_campus_id: string | null;
};

type AllocRow = {
  id: string;
  status: string;
  lease_start: string;
  lease_end: string;
  bed_label: string | null;
  monthly_rate: number;
  rooms?: { room_number: string; accommodations?: { name: string } | null } | null;
};

type RoomOpt = {
  id: string;
  room_number: string;
  room_type: string;
  capacity: number;
  monthly_rate: number | null;
  accommodation_id: string;
  accommodations?: { name: string } | null;
  taken: number;
  beds_taken: string[];
};

const STATUS_BADGE: Record<Status, string> = {
  submitted: "bg-muted text-foreground",
  under_review: "bg-info-soft text-info",
  approved: "bg-success-soft text-success-ink",
  room_allocated: "bg-success-soft text-success-ink",
  waitlisted: "bg-warning-soft text-warning",
  rejected: "bg-destructive-soft text-destructive-soft-foreground",
  withdrawn: "bg-muted text-foreground",
};

/** Steps taken to reach "approved" from any current status (mirrors the DB transition guard). */
function pathToApproved(from: Status): Status[] {
  switch (from) {
    case "approved":
    case "room_allocated":
      return [];
    case "submitted":
      return ["under_review", "approved"];
    case "under_review":
    case "waitlisted":
      return ["approved"];
    case "rejected":
    case "withdrawn":
      return ["under_review", "approved"];
    default:
      return ["approved"];
  }
}

const TS_FIELD: Partial<Record<Status, string>> = {
  under_review: "under_review_at",
  approved: "approved_at",
  waitlisted: "waitlisted_at",
};

export function StudentHousingFlowDialog({
  student,
  onClose,
}: {
  student: { id: string; first_name: string; last_name: string; student_number?: string | null };
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const name = `${student.first_name} ${student.last_name}`;

  const appQ = useQuery({
    queryKey: ["student_flow_app", student.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("applications")
        .select("id, student_id, status, academic_year, accommodation_id, preferred_campus_id")
        .eq("student_id", student.id)
        .order("academic_year", { ascending: false })
        .order("submitted_at", { ascending: false })
        .limit(1);
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as AppRow | null;
    },
  });

  const allocQ = useQuery({
    queryKey: ["student_flow_alloc", student.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("allocations")
        .select(
          "id, status, lease_start, lease_end, bed_label, monthly_rate, rooms(room_number, accommodations(name))",
        )
        .eq("student_id", student.id)
        .in("status", ["pending", "active"])
        .order("lease_start", { ascending: false })
        .limit(1);
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as unknown as AllocRow | null;
    },
  });

  const app = appQ.data ?? null;
  const alloc = allocQ.data ?? null;
  const year = app?.academic_year ?? new Date().getFullYear();

  const [start, setStart] = useState(new Date().toISOString().slice(0, 10));
  const [end, setEnd] = useState("");
  const leaseEnd = end || `${year}-12-31`;
  const [roomId, setRoomId] = useState("");
  const [bedLabel, setBedLabel] = useState("");
  const [rate, setRate] = useState("");

  const roomsQ = useQuery({
    enabled: !alloc,
    queryKey: ["student_flow_rooms", start, leaseEnd],
    queryFn: async () => {
      const [{ data: all, error }, { data: busy }] = await Promise.all([
        supabase
          .from("rooms")
          .select(
            "id, room_number, room_type, capacity, monthly_rate, accommodation_id, accommodations(name)",
          )
          .order("room_number"),
        supabase
          .from("allocations")
          .select("room_id, bed_label, lease_start, lease_end, status")
          .in("status", ["pending", "active"]),
      ]);
      if (error) throw error;
      const counts = new Map<string, number>();
      const beds = new Map<string, string[]>();
      (busy ?? []).forEach((a) => {
        if (a.lease_start > leaseEnd || a.lease_end < start) return;
        counts.set(a.room_id, (counts.get(a.room_id) ?? 0) + 1);
        if (a.bed_label) beds.set(a.room_id, [...(beds.get(a.room_id) ?? []), a.bed_label]);
      });
      return (all ?? []).map((r) => ({
        ...r,
        taken: counts.get(r.id) ?? 0,
        beds_taken: beds.get(r.id) ?? [],
      })) as unknown as RoomOpt[];
    },
  });

  const available = useMemo(
    () => (roomsQ.data ?? []).filter((r) => r.taken < r.capacity),
    [roomsQ.data],
  );
  const selectedRoom = available.find((r) => r.id === roomId) ?? null;
  const bedOptions = useMemo(() => {
    if (!selectedRoom || selectedRoom.capacity <= 1) return [];
    return ["A", "B", "C", "D"]
      .slice(0, selectedRoom.capacity)
      .map((b) => ({ value: b, taken: selectedRoom.beds_taken.includes(b) }));
  }, [selectedRoom]);

  const approved = !!app && (app.status === "approved" || app.status === "room_allocated");

  const approve = useMutation({
    mutationFn: async () => {
      if (!app) throw new Error("This student has no housing application yet.");
      for (const step of pathToApproved(app.status)) {
        const payload: Record<string, unknown> = { status: step };
        const ts = TS_FIELD[step];
        if (ts) payload[ts] = new Date().toISOString();
        const { error } = await supabase
          .from("applications")
          .update(payload as never)
          .eq("id", app.id);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Application approved");
      qc.invalidateQueries({ queryKey: ["student_flow_app", student.id] });
      qc.invalidateQueries({ queryKey: ["applications_pipeline"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const allocate = useMutation({
    mutationFn: async () => {
      if (!roomId || !selectedRoom) throw new Error("Pick a room");
      if (selectedRoom.capacity > 1 && !bedLabel) throw new Error("Pick a bed (A/B/…)");
      const monthly = Number(rate || selectedRoom.monthly_rate || 0);
      if (!monthly) throw new Error("Set a monthly rate");
      const bed = selectedRoom.capacity > 1 ? bedLabel : null;
      await assertStudentNotDoubleAllocated(student.id, start, leaseEnd, null, { roomId });
      await assertNoDoubleBooking({
        roomId,
        bedLabel: bed,
        leaseStart: start,
        leaseEnd,
        studentId: student.id,
      });
      const { data, error } = await supabase
        .from("allocations")
        .insert({
          student_id: student.id,
          room_id: roomId,
          application_id: app?.id ?? null,
          lease_start: start,
          lease_end: leaseEnd,
          monthly_rate: monthly,
          status: "active",
          bed_label: bed,
        } as never)
        .select("id")
        .single();
      if (error) throw new Error(friendlyAllocationError(error));
      await notifyRoomAllocated(app?.id ?? null);
      return data.id as string;
    },
    onSuccess: () => {
      toast.success("Room allocated");
      qc.invalidateQueries({ queryKey: ["student_flow_alloc", student.id] });
      qc.invalidateQueries({ queryKey: ["student_flow_app", student.id] });
      qc.invalidateQueries({ queryKey: ["allocations_roster"] });
      qc.invalidateQueries({ queryKey: ["applications_pipeline"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const intake = useMutation({
    mutationFn: async () => {
      if (!alloc) throw new Error("Allocate a room first");
      const { data: existing, error: exErr } = await supabase
        .from("asset_verifications")
        .select("id")
        .eq("allocation_id", alloc.id)
        .eq("verification_type", "intake")
        .maybeSingle();
      if (exErr) throw exErr;
      if (existing?.id) return existing.id as string;
      const { data, error } = await supabase
        .from("asset_verifications")
        .insert({ allocation_id: alloc.id, verification_type: "intake" } as never)
        .select("id")
        .single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: () => {
      toast.success("Intake verification ready — add the room assets and photos.");
      qc.invalidateQueries({ queryKey: ["table", "asset_verifications"] });
      onClose();
      navigate({ to: "/admin/assets" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const loading = appQ.isLoading || allocQ.isLoading;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="max-h-[90vh] max-w-2xl overflow-y-auto"
        aria-busy={loading || approve.isPending || allocate.isPending || intake.isPending}
      >
        <DialogHeader>
          <DialogTitle>Housing workflow — {name}</DialogTitle>
          <DialogDescription>
            Approve the application, allocate a room and start the intake verification without
            leaving this page.
          </DialogDescription>
        </DialogHeader>

        <p role="status" aria-live="polite" className="sr-only">
          {loading
            ? "Loading housing workflow"
            : approve.isPending
              ? "Approving application, please wait"
              : allocate.isPending
                ? "Allocating room, please wait"
                : intake.isPending
                  ? "Preparing intake verification, please wait"
                  : "Housing workflow ready"}
        </p>

        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <div className="space-y-4 text-sm">
            {/* Step 1 — approve */}
            <section className="rounded-lg border p-3">
              <div className="mb-2 flex items-center gap-2">
                {approved ? (
                  <CheckCircle2 className="h-4 w-4 text-success-ink" />
                ) : (
                  <Circle className="h-4 w-4 text-muted-foreground" />
                )}
                <span className="font-medium">1. Approve application</span>
                {app && (
                  <Badge className={STATUS_BADGE[app.status]}>{app.status.replace("_", " ")}</Badge>
                )}
              </div>
              {!app ? (
                <p className="text-muted-foreground">
                  No housing application on record for this student. Capture one on the Applications
                  board first.
                </p>
              ) : approved ? (
                <p className="text-muted-foreground">
                  Application for {app.academic_year} is approved.
                </p>
              ) : (
                <div className="flex items-center gap-3">
                  <p className="text-muted-foreground">Academic year {app.academic_year}</p>
                  <Button
                    size="sm"
                    className="ml-auto"
                    onClick={() => approve.mutate()}
                    disabled={approve.isPending}
                  >
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    {approve.isPending ? "Approving…" : "Approve now"}
                  </Button>
                </div>
              )}
            </section>

            {/* Step 2 — allocate */}
            <section className="rounded-lg border p-3">
              <div className="mb-2 flex items-center gap-2">
                {alloc ? (
                  <CheckCircle2 className="h-4 w-4 text-success-ink" />
                ) : (
                  <Circle className="h-4 w-4 text-muted-foreground" />
                )}
                <span className="font-medium">2. Allocate room</span>
              </div>
              {alloc ? (
                <p className="text-muted-foreground">
                  {alloc.rooms?.accommodations?.name ?? "Residence"} · Room{" "}
                  <span className="font-mono">
                    {alloc.rooms?.room_number}
                    {alloc.bed_label ? `-${alloc.bed_label}` : ""}
                  </span>{" "}
                  · {alloc.lease_start} → {alloc.lease_end}
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label className="text-xs">Lease start</Label>
                      <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
                    </div>
                    <div>
                      <Label className="text-xs">Lease end</Label>
                      <Input
                        type="date"
                        value={leaseEnd}
                        onChange={(e) => setEnd(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">Room</Label>
                    <Select
                      value={roomId}
                      onValueChange={(v) => {
                        setRoomId(v);
                        setBedLabel("");
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue
                          placeholder={
                            roomsQ.isLoading ? "Loading rooms…" : "Pick an available room"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {available.map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {r.accommodations?.name ?? "Residence"} · {r.room_number} (
                            {r.capacity - r.taken} free)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {bedOptions.length > 0 && (
                    <div>
                      <Label className="text-xs">Bed</Label>
                      <Select value={bedLabel} onValueChange={setBedLabel}>
                        <SelectTrigger>
                          <SelectValue placeholder="Pick a bed" />
                        </SelectTrigger>
                        <SelectContent>
                          {bedOptions.map((b) => (
                            <SelectItem key={b.value} value={b.value} disabled={b.taken}>
                              Bed {b.value}
                              {b.taken ? " (taken)" : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <div>
                    <Label className="text-xs">Monthly rate (R)</Label>
                    <Input
                      type="number"
                      placeholder={
                        selectedRoom?.monthly_rate ? String(selectedRoom.monthly_rate) : "0"
                      }
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                    />
                  </div>
                  {!approved && (
                    <p className="text-xs text-warning">
                      Approve the application first for a clean audit trail.
                    </p>
                  )}
                  <Button
                    size="sm"
                    onClick={() => allocate.mutate()}
                    disabled={allocate.isPending || !roomId}
                  >
                    <KeyRound className="mr-2 h-4 w-4" />
                    {allocate.isPending ? "Allocating…" : "Allocate room"}
                  </Button>
                </div>
              )}
            </section>

            {/* Step 3 — intake */}
            <section className="rounded-lg border p-3">
              <div className="mb-2 flex items-center gap-2">
                <Circle className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">3. Intake verification</span>
              </div>
              <div className="flex items-center gap-3">
                <p className="text-muted-foreground">
                  Creates (or reopens) the intake asset check for this lease and takes you to
                  Assets.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="ml-auto"
                  onClick={() => intake.mutate()}
                  disabled={!alloc || intake.isPending}
                >
                  <ClipboardCheck className="mr-2 h-4 w-4" />
                  {intake.isPending ? "Preparing…" : "Start intake"}
                </Button>
              </div>
            </section>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
