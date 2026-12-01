import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, LogOut, ClipboardCheck, Mail } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/allocations")({
  head: () => ({ meta: [{ title: "Allocations — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

type AllocStatus = "pending" | "active" | "ended" | "cancelled" | "waitlisted";
type Row = {
  id: string; student_id: string; room_id: string;
  lease_start: string; lease_end: string; monthly_rate: number;
  status: AllocStatus; end_reason: string | null; bed_label: string | null;
  students?: { first_name: string; last_name: string; student_number: string | null; email: string | null } | null;
  rooms?: { room_number: string; room_type: string; capacity: number; accommodation_id: string; accommodations?: { name: string; campus_id: string | null; campus?: { university?: { name: string | null } | null } | null } | null } | null;
};

const STATUS_BADGE: Record<AllocStatus, string> = {
  pending:    "bg-info-soft text-info",
  active:     "bg-success-soft text-success-ink",
  ended:      "bg-muted text-foreground",
  cancelled:  "bg-destructive-soft text-destructive-soft-foreground",
  waitlisted: "bg-warning-soft text-warning",
};

function Page() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<string>("active");
  const [moveOut, setMoveOut] = useState<Row | null>(null);

  const startVerification = useMutation({
    mutationFn: async (allocId: string) => {
      const { data: existing } = await supabase
        .from("asset_verifications")
        .select("id")
        .eq("allocation_id", allocId)
        .eq("verification_type", "intake")
        .maybeSingle();
      if (existing?.id) return existing.id;
      const { data, error } = await supabase
        .from("asset_verifications")
        .insert({ allocation_id: allocId, verification_type: "intake" })
        .select("id").single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: () => {
      toast.success("Intake verification ready. Add items below.");
      navigate({ to: "/admin/assets" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const q = useQuery({
    queryKey: ["allocations_roster", statusFilter],
    queryFn: async () => {
      let query = supabase
        .from("allocations")
        .select("*, students(first_name, last_name, student_number, email), rooms(room_number, room_type, capacity, accommodation_id, accommodations(name, campus_id, campus:campuses(university:universities(name))))")
        .order("lease_start", { ascending: false })
        .limit(500);
      if (statusFilter !== "all") query = query.eq("status", statusFilter as AllocStatus);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });

  const activeUpcoming = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return (q.data ?? []).filter((r) => r.status === "active" && r.lease_end >= today).length;
  }, [q.data]);

  const moveOutMut = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { data: existing, error: existingError } = await supabase
        .from("asset_verifications")
        .select("id")
        .eq("allocation_id", id)
        .eq("verification_type", "exit")
        .maybeSingle();
      if (existingError) throw existingError;

      let verificationId = existing?.id as string | undefined;
      if (!verificationId) {
        const { data: created, error: createError } = await supabase
          .from("asset_verifications")
          .insert({ allocation_id: id, verification_type: "exit", notes: reason || "Move-out" })
          .select("id")
          .single();
        if (createError) throw createError;
        verificationId = created.id;
      }

      const { data: intake } = await supabase
        .from("asset_verifications")
        .select("id")
        .eq("allocation_id", id)
        .eq("verification_type", "intake")
        .maybeSingle();
      if (intake?.id) {
        const [{ data: intakeItems }, { data: exitItems }] = await Promise.all([
          supabase.from("asset_verification_items").select("asset_name, quantity, bed_label").eq("verification_id", intake.id),
          supabase.from("asset_verification_items").select("asset_name").eq("verification_id", verificationId),
        ]);
        const existingNames = new Set((exitItems ?? []).map((i) => i.asset_name.toLowerCase()));
        const rows = (intakeItems ?? [])
          .filter((i) => !existingNames.has(i.asset_name.toLowerCase()))
          .map((i) => ({ verification_id: verificationId, asset_name: i.asset_name, quantity: i.quantity, condition: "good", bed_label: i.bed_label }));
        if (rows.length > 0) {
          const { error: seedError } = await supabase.from("asset_verification_items").insert(rows as never);
          if (seedError) throw seedError;
        }
      }

      const { error } = await supabase
        .from("allocations")
        .update({ status: "ended", end_reason: reason } as never)
        .eq("id", id);
      if (error) throw error;
      return verificationId;
    },
    onSuccess: (verificationId) => {
      toast.success("Move-out recorded. Exit verification is ready for after photos.");
      qc.invalidateQueries({ queryKey: ["allocations_roster"] });
      setMoveOut(null);
      navigate({ to: "/admin/assets" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div>
      <PageHeader title="Room allocations" description="Active leases, upcoming move-ins, and history." />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <Label className="text-xs">Status</Label>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="ended">Ended</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
              <SelectItem value="waitlisted">Waitlisted</SelectItem>
              <SelectItem value="all">All</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Badge variant="secondary" className="ml-auto">Active leases: {activeUpcoming}</Badge>
      </div>

      {q.isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">Property / Room</th>
                <th className="px-3 py-2">Start</th>
                <th className="px-3 py-2">End</th>
                <th className="px-3 py-2">Rate</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {(q.data ?? []).map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-3 py-2">
                    <p className="font-medium">{r.students ? `${r.students.first_name} ${r.students.last_name}` : "Unknown"}</p>
                    {r.students?.student_number && <p className="text-xs text-muted-foreground">#{r.students.student_number}</p>}
                  </td>
                  <td className="px-3 py-2">
                    <p>{r.rooms?.accommodations?.name ?? "—"}</p>
                    <p className="text-xs text-muted-foreground">
                      Room <span className="font-mono">{r.rooms?.room_number}{r.bed_label ? `-${r.bed_label}` : ""}</span> · {r.rooms?.room_type}
                      {r.rooms && r.rooms.capacity > 1 && !r.bed_label && <span className="text-warning"> · bed not set</span>}
                    </p>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{r.lease_start}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.lease_end}</td>
                  <td className="px-3 py-2">R {Number(r.monthly_rate).toLocaleString("en-ZA")}</td>
                  <td className="px-3 py-2"><Badge className={STATUS_BADGE[r.status]}>{r.status}</Badge></td>
                  <td className="px-3 py-2 text-right">
                    {(r.status === "active" || r.status === "pending") && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0"><MoreHorizontal className="h-4 w-4" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => startVerification.mutate(r.id)}>
                            <ClipboardCheck className="mr-2 h-4 w-4" /> Verify assets (intake)
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setMoveOut(r)}>
                            <LogOut className="mr-2 h-4 w-4" /> Move-out (end lease)
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </td>
                </tr>
              ))}
              {(q.data ?? []).length === 0 && (
                <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No allocations.</td></tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      {moveOut && (
        <MoveOutDialog
          alloc={moveOut}
          onCancel={() => setMoveOut(null)}
          onConfirm={(reason) => moveOutMut.mutate({ id: moveOut.id, reason })}
          submitting={moveOutMut.isPending}
        />
      )}
    </div>
  );
}

function MoveOutDialog({ alloc, onCancel, onConfirm, submitting }: {
  alloc: Row;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
  submitting: boolean;
}) {
  const [reason, setReason] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>End lease</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p>
            End the lease for <b>{alloc.students?.first_name} {alloc.students?.last_name}</b> in Room <span className="font-mono">{alloc.rooms?.room_number}{alloc.bed_label ? `-${alloc.bed_label}` : ""}</span>.
            An exit asset verification will be created automatically so you can upload after photos before sending the report.
          </p>
          <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-2 font-medium text-foreground"><Mail className="h-3.5 w-3.5" /> Report recipients</div>
            <p className="mt-1">Student: {alloc.students?.email ?? "No student email captured"}</p>
            <p>University Student Housing: {alloc.rooms?.accommodations?.campus?.university?.name ?? "University linked through the building"}</p>
          </div>
          <div>
            <Label>End reason</Label>
            <Textarea placeholder="Move-out reason (early termination, lease completion, transfer…)" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button onClick={() => onConfirm(reason || "Move-out")} disabled={submitting}>Confirm move-out</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
