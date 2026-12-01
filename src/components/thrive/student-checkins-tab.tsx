import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

type Checkin = {
  id: string;
  quarter: number;
  academic_year: number;
  classes_attended: number;
  classes_scheduled: number;
  attendance_pct: number | null;
  wellbeing_rating: number | null;
  wellbeing_notes: string | null;
  academic_status: string | null;
  status_update: string | null;
  concerns: string | null;
  support_requested: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  review_note: string | null;
};

/** Quarterly self-reported check-ins submitted by the student in their portal. */
export function StudentCheckinsTab({ studentId }: { studentId: string }) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["thrive-checkins-admin", studentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("thrive_student_checkins")
        .select("*")
        .eq("student_id", studentId)
        .order("academic_year", { ascending: false })
        .order("quarter", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Checkin[];
    },
  });

  async function markReviewed(c: Checkin) {
    const note = (notes[c.id] ?? "").trim();
    if (note.length < 10) {
      toast.error("Add a short review note (at least 10 characters).");
      return;
    }
    setSavingId(c.id);
    const { data: userData } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("thrive_student_checkins")
      .update({
        reviewed_at: new Date().toISOString(),
        reviewed_by: userData.user?.id ?? null,
        review_note: note,
      })
      .eq("id", c.id);
    setSavingId(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Check-in reviewed.");
    void query.refetch();
  }

  if (query.isLoading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading check-ins…
      </p>
    );
  }

  const rows = query.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Student quarterly check-ins</CardTitle>
        <CardDescription>
          Self-reported attendance, wellbeing and status updates. Each submission is logged to the
          student's intervention history.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No check-ins submitted yet.</p>
        ) : (
          rows.map((c) => (
            <div key={c.id} className="rounded-md border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  Q{c.quarter} {c.academic_year}
                </span>
                <Badge variant="outline">
                  Attendance {c.attendance_pct != null ? `${c.attendance_pct}%` : "—"} (
                  {c.classes_attended}/{c.classes_scheduled})
                </Badge>
                {c.wellbeing_rating != null && (
                  <Badge variant="outline">Wellbeing {c.wellbeing_rating}/5</Badge>
                )}
                <Badge
                  className={
                    c.reviewed_at ? "bg-success-soft text-success-ink" : "bg-warning-soft text-warning"
                  }
                >
                  {c.reviewed_at ? "Reviewed" : "Needs review"}
                </Badge>
                <span className="ml-auto text-xs text-muted-foreground">
                  {new Date(c.submitted_at).toLocaleDateString()}
                </span>
              </div>

              {c.academic_status && <p className="mt-2 text-sm font-medium">{c.academic_status}</p>}
              {c.status_update && (
                <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{c.status_update}</p>
              )}
              {c.wellbeing_notes && (
                <p className="mt-1 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">Wellbeing: </span>
                  {c.wellbeing_notes}
                </p>
              )}
              {c.concerns && (
                <p className="mt-1 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">Concerns: </span>
                  {c.concerns}
                </p>
              )}
              {c.support_requested && (
                <p className="mt-1 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">Support requested: </span>
                  {c.support_requested}
                </p>
              )}

              {c.reviewed_at ? (
                c.review_note && (
                  <p className="mt-2 rounded bg-muted p-2 text-sm">
                    <span className="font-medium">Advisor note: </span>
                    {c.review_note}
                  </p>
                )
              ) : (
                <div className="mt-3 grid gap-2">
                  <Label htmlFor={`rev-${c.id}`}>Advisor review note</Label>
                  <Textarea
                    id={`rev-${c.id}`}
                    rows={2}
                    maxLength={2000}
                    value={notes[c.id] ?? ""}
                    onChange={(e) => setNotes((n) => ({ ...n, [c.id]: e.target.value }))}
                    placeholder="Action taken, referrals made, follow-up date…"
                  />
                  <div>
                    <Button size="sm" onClick={() => markReviewed(c)} disabled={savingId === c.id}>
                      {savingId === c.id && (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                      )}
                      Mark reviewed
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
