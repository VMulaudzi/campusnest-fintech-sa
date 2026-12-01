import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/allocation-conflicts")({
  head: () => ({
    meta: [
      { title: "Placement conflicts — Grow-Link Admin" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type Conflict = {
  id: string;
  student_id: string;
  existing_allocation_id: string | null;
  reason: string;
  status: string;
  requires_university_approval: boolean;
  university_approved_at: string | null;
  resolution: string | null;
  resolution_notes: string | null;
  raised_by_email: string | null;
  created_at: string;
  students: { first_name: string; last_name: string; student_number: string | null } | null;
  existing: { name: string } | null;
  requested: { name: string } | null;
};

function Page() {
  const qc = useQueryClient();
  const [notes, setNotes] = useState<Record<string, string>>({});

  const conflictsQ = useQuery({
    queryKey: ["allocation_conflicts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("allocation_conflicts")
        .select(
          "id, student_id, existing_allocation_id, reason, status, requires_university_approval, university_approved_at, resolution, resolution_notes, raised_by_email, created_at, students(first_name, last_name, student_number), existing:accommodations!allocation_conflicts_existing_accommodation_id_fkey(name), requested:accommodations!allocation_conflicts_requested_accommodation_id_fkey(name)",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Conflict[];
    },
  });

  const approveUni = useMutation({
    mutationFn: async (id: string) => {
      const { data: userRes } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("allocation_conflicts")
        .update({
          university_approved_by: userRes.user?.id ?? null,
          university_approved_at: new Date().toISOString(),
        } as never)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("University approval recorded");
      void qc.invalidateQueries({ queryKey: ["allocation_conflicts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const resolve = useMutation({
    mutationFn: async ({ c, outcome }: { c: Conflict; outcome: "approved" | "rejected" }) => {
      if (outcome === "approved" && c.requires_university_approval && !c.university_approved_at) {
        throw new Error("The university Student Housing official must approve this move first.");
      }
      const { data: userRes } = await supabase.auth.getUser();

      // Approving the move frees the student's current bed: the existing lease
      // is ended so the new residence can allocate them without tripping the
      // double-placement guard.
      if (outcome === "approved" && c.existing_allocation_id) {
        const { error: allocErr } = await supabase
          .from("allocations")
          .update({
            status: "ended",
            ended_at: new Date().toISOString(),
            end_reason: "Placement conflict resolved — move to another residence approved",
          } as never)
          .eq("id", c.existing_allocation_id);
        if (allocErr) throw allocErr;
      }

      const { error } = await supabase
        .from("allocation_conflicts")
        .update({
          status: outcome,
          resolution:
            outcome === "approved"
              ? "Move approved — current lease ended; the new room can now be allocated."
              : "Move declined — student stays in the current residence.",
          resolution_notes: notes[c.id] ?? null,
          resolved_by: userRes.user?.id ?? null,
          resolved_at: new Date().toISOString(),
        } as never)
        .eq("id", c.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Conflict resolved");
      void qc.invalidateQueries({ queryKey: ["allocation_conflicts"] });
      void qc.invalidateQueries({ queryKey: ["allocations"] });
      void qc.invalidateQueries({ queryKey: ["provider-dashboard"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = conflictsQ.data ?? [];
  const open = rows.filter((r) => r.status === "open");
  const closed = rows.filter((r) => r.status !== "open");

  return (
    <div>
      <PageHeader
        title="Placement conflicts"
        description="Students already housed in another residence on Grow-Link cannot be allocated twice. Resolve each conflict here; where a university places the student, the Student Housing official must approve first."
      />

      {conflictsQ.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-warning" />
                Open conflicts ({open.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {open.length === 0 && (
                <p className="text-sm text-muted-foreground">No open placement conflicts.</p>
              )}
              {open.map((c) => (
                <div key={c.id} className="rounded-lg border p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      {c.students ? `${c.students.first_name} ${c.students.last_name}` : "Student"}
                    </span>
                    {c.students?.student_number && (
                      <span className="text-xs text-muted-foreground">#{c.students.student_number}</span>
                    )}
                    {c.requires_university_approval && (
                      <Badge className={c.university_approved_at ? "bg-success-soft text-success-ink" : "bg-warning-soft text-warning"}>
                        <ShieldCheck className="mr-1 h-3 w-3" />
                        {c.university_approved_at ? "University approved" : "Awaiting university approval"}
                      </Badge>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground">{c.reason}</p>
                  <p className="text-xs text-muted-foreground">
                    Currently at {c.existing?.name ?? "—"} · requested by {c.requested?.name ?? "—"}
                    {c.raised_by_email ? ` · raised by ${c.raised_by_email}` : ""}
                  </p>
                  <Textarea
                    rows={2}
                    placeholder="Resolution notes (optional)"
                    value={notes[c.id] ?? ""}
                    onChange={(e) => setNotes((n) => ({ ...n, [c.id]: e.target.value }))}
                  />
                  <div className="flex flex-wrap gap-2">
                    {c.requires_university_approval && !c.university_approved_at && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => approveUni.mutate(c.id)}
                        disabled={approveUni.isPending}
                      >
                        <ShieldCheck className="mr-1.5 h-3.5 w-3.5" /> University approval
                      </Button>
                    )}
                    <Button
                      size="sm"
                      onClick={() => resolve.mutate({ c, outcome: "approved" })}
                      disabled={resolve.isPending}
                    >
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Approve move
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => resolve.mutate({ c, outcome: "rejected" })}
                      disabled={resolve.isPending}
                    >
                      Keep current placement
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Resolved ({closed.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {closed.length === 0 && <p className="text-sm text-muted-foreground">Nothing resolved yet.</p>}
              {closed.map((c) => (
                <div key={c.id} className="rounded-md border px-3 py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      {c.students ? `${c.students.first_name} ${c.students.last_name}` : "Student"}
                    </span>
                    <Badge variant="outline">{c.status}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {new Date(c.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{c.resolution ?? c.reason}</p>
                  {c.resolution_notes && (
                    <p className="text-xs text-muted-foreground">Notes: {c.resolution_notes}</p>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
