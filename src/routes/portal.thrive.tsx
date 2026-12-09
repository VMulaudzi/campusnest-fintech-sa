import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { HeartPulse, Loader2, Inbox, CheckCircle2 } from "lucide-react";
import { z } from "zod";

export const Route = createFileRoute("/portal/thrive")({
  head: () => ({
    meta: [
      { title: "Thrive quarterly check-in — Grow-Link Student Portal" },
      {
        name: "description",
        content:
          "Submit your quarterly attendance, wellbeing and status update to your Grow-Link Thrive support team.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Thrive quarterly check-in — Grow-Link" },
      {
        property: "og:description",
        content:
          "Quarterly attendance, wellbeing and progress check-in for Grow-Link Thrive students.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ThriveCheckinPage,
});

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

const ACADEMIC_STATUS = [
  "On track — passing all modules",
  "Mostly on track — one module at risk",
  "Struggling — multiple modules at risk",
  "Behind — considering deregistering a module",
  "Not attending — need urgent support",
];

const WELLBEING = [
  { value: "5", label: "5 — Thriving" },
  { value: "4", label: "4 — Good" },
  { value: "3", label: "3 — Coping" },
  { value: "2", label: "2 — Struggling" },
  { value: "1", label: "1 — In crisis" },
];

const schema = z.object({
  quarter: z.number().int().min(1).max(4),
  academic_year: z.number().int().min(2020).max(2100),
  classes_scheduled: z.number().int().min(0).max(2000),
  classes_attended: z.number().int().min(0).max(2000),
  wellbeing_rating: z.number().int().min(1).max(5),
  academic_status: z.string().trim().min(1, "Select your academic status"),
  status_update: z
    .string()
    .trim()
    .min(20, "Give at least 20 characters so your advisor can act on it")
    .max(2000),
  wellbeing_notes: z.string().trim().max(2000).optional(),
  concerns: z.string().trim().max(2000).optional(),
  support_requested: z.string().trim().max(2000).optional(),
});

function currentQuarter() {
  return Math.floor(new Date().getMonth() / 3) + 1;
}

function ThriveCheckinPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [quarter, setQuarter] = useState(String(currentQuarter()));
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [scheduled, setScheduled] = useState("");
  const [attended, setAttended] = useState("");
  const [wellbeing, setWellbeing] = useState("");
  const [status, setStatus] = useState("");
  const [update, setUpdate] = useState("");
  const [notes, setNotes] = useState("");
  const [concerns, setConcerns] = useState("");
  const [support, setSupport] = useState("");

  const studentQuery = useQuery({
    queryKey: ["thrive-checkin-student"],
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) return null;
      const { data } = await supabase
        .from("students")
        .select("id, first_name, last_name")
        .eq("user_id", uid)
        .maybeSingle();
      return data ?? null;
    },
  });
  const studentId = studentQuery.data?.id ?? null;

  const programmeQuery = useQuery({
    queryKey: ["thrive-checkin-programme", studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data } = await supabase
        .from("support_programmes")
        .select("id, academic_year, support_officer, status")
        .eq("student_id", studentId!)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data ?? null;
    },
  });

  const checkinsQuery = useQuery({
    queryKey: ["thrive-checkins", studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("thrive_student_checkins")
        .select("*")
        .eq("student_id", studentId!)
        .order("academic_year", { ascending: false })
        .order("quarter", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Checkin[];
    },
  });

  const checkins = useMemo(() => checkinsQuery.data ?? [], [checkinsQuery.data]);
  const doneThisQuarter = useMemo(
    () =>
      checkins.some(
        (c) => c.quarter === currentQuarter() && c.academic_year === new Date().getFullYear(),
      ),
    [checkins],
  );

  function resetForm() {
    setQuarter(String(currentQuarter()));
    setYear(String(new Date().getFullYear()));
    setScheduled("");
    setAttended("");
    setWellbeing("");
    setStatus("");
    setUpdate("");
    setNotes("");
    setConcerns("");
    setSupport("");
  }

  async function submit() {
    if (!studentId) {
      toast.error("We could not find your student record. Contact your support officer.");
      return;
    }
    const parsed = schema.safeParse({
      quarter: Number(quarter),
      academic_year: Number(year),
      classes_scheduled: Number(scheduled || 0),
      classes_attended: Number(attended || 0),
      wellbeing_rating: Number(wellbeing || 0),
      academic_status: status,
      status_update: update,
      wellbeing_notes: notes,
      concerns,
      support_requested: support,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Please complete the form");
      return;
    }
    if (parsed.data.classes_attended > parsed.data.classes_scheduled) {
      toast.error("Classes attended cannot be more than classes scheduled");
      return;
    }

    setSaving(true);
    const { error } = await supabase.from("thrive_student_checkins").insert({
      student_id: studentId,
      programme_id: programmeQuery.data?.id ?? null,
      ...parsed.data,
      wellbeing_notes: parsed.data.wellbeing_notes || null,
      concerns: parsed.data.concerns || null,
      support_requested: parsed.data.support_requested || null,
    });
    setSaving(false);

    if (error) {
      toast.error(
        error.code === "23505"
          ? "You already submitted a check-in for that quarter."
          : error.message,
      );
      return;
    }
    toast.success("Check-in submitted — your support advisor has been updated.");
    setOpen(false);
    resetForm();
    qc.invalidateQueries({ queryKey: ["thrive-checkins", studentId] });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-xl font-semibold sm:text-2xl">
            <HeartPulse className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            Thrive quarterly check-in
          </h1>
          <p className="text-sm text-muted-foreground">
            Tell your Student Success Advisor how your attendance, studies and wellbeing are going.
            Every check-in is added to your support history.
          </p>
        </div>
        <Button onClick={() => setOpen(true)} disabled={!studentId}>
          New check-in
        </Button>
      </div>

      {doneThisQuarter && (
        <div className="flex items-center gap-2 rounded-md border border-success-soft bg-success-soft p-3 text-sm text-success-ink">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          You have already submitted your Q{currentQuarter()} check-in. Thank you.
        </div>
      )}

      {programmeQuery.data && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Your support programme</CardTitle>
            <CardDescription>
              {programmeQuery.data.support_officer
                ? `Support officer: ${programmeQuery.data.support_officer}`
                : "A support officer will be assigned to you."}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Check-in history</CardTitle>
          <CardDescription>Your submitted quarterly updates and advisor feedback.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {checkinsQuery.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading…
            </div>
          ) : checkins.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
              <Inbox className="h-6 w-6" aria-hidden="true" />
              No check-ins yet. Submit your first one for this quarter.
            </div>
          ) : (
            checkins.map((c) => (
              <div key={c.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    Q{c.quarter} {c.academic_year}
                  </span>
                  <Badge variant="outline">
                    Attendance {c.attendance_pct != null ? `${c.attendance_pct}%` : "—"}
                  </Badge>
                  {c.wellbeing_rating != null && (
                    <Badge variant="outline">Wellbeing {c.wellbeing_rating}/5</Badge>
                  )}
                  <Badge
                    className={
                      c.reviewed_at
                        ? "bg-success-soft text-success-ink"
                        : "bg-warning-soft text-warning"
                    }
                  >
                    {c.reviewed_at ? "Reviewed" : "Awaiting review"}
                  </Badge>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {new Date(c.submitted_at).toLocaleDateString()}
                  </span>
                </div>
                {c.academic_status && <p className="mt-2 text-sm">{c.academic_status}</p>}
                {c.status_update && (
                  <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">
                    {c.status_update}
                  </p>
                )}
                {c.support_requested && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">Support requested: </span>
                    {c.support_requested}
                  </p>
                )}
                {c.review_note && (
                  <p className="mt-2 rounded bg-muted p-2 text-sm">
                    <span className="font-medium">Advisor: </span>
                    {c.review_note}
                  </p>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Quarterly check-in</DialogTitle>
            <DialogDescription>
              This goes straight to your Student Success Advisor and your Thrive support history.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="ci-quarter">Quarter</Label>
                <Select value={quarter} onValueChange={setQuarter}>
                  <SelectTrigger id="ci-quarter">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4].map((q) => (
                      <SelectItem key={q} value={String(q)}>
                        Quarter {q}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ci-year">Academic year</Label>
                <Input
                  id="ci-year"
                  inputMode="numeric"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="ci-sched">Classes scheduled</Label>
                <Input
                  id="ci-sched"
                  inputMode="numeric"
                  value={scheduled}
                  onChange={(e) => setScheduled(e.target.value)}
                  placeholder="e.g. 48"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ci-att">Classes attended</Label>
                <Input
                  id="ci-att"
                  inputMode="numeric"
                  value={attended}
                  onChange={(e) => setAttended(e.target.value)}
                  placeholder="e.g. 42"
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="ci-status">Academic status</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger id="ci-status">
                  <SelectValue placeholder="How are your modules going?" />
                </SelectTrigger>
                <SelectContent>
                  {ACADEMIC_STATUS.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="ci-well">Wellbeing this quarter</Label>
              <Select value={wellbeing} onValueChange={setWellbeing}>
                <SelectTrigger id="ci-well">
                  <SelectValue placeholder="Rate how you have been feeling" />
                </SelectTrigger>
                <SelectContent>
                  {WELLBEING.map((w) => (
                    <SelectItem key={w.value} value={w.value}>
                      {w.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="ci-update">Status update</Label>
              <Textarea
                id="ci-update"
                rows={3}
                maxLength={2000}
                value={update}
                onChange={(e) => setUpdate(e.target.value)}
                placeholder="What went well this quarter, and what got in the way?"
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="ci-notes">Wellbeing notes (optional)</Label>
              <Textarea
                id="ci-notes"
                rows={2}
                maxLength={2000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Health, stress, family or personal matters affecting you."
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="ci-concerns">Financial or housing concerns (optional)</Label>
              <Textarea
                id="ci-concerns"
                rows={2}
                maxLength={2000}
                value={concerns}
                onChange={(e) => setConcerns(e.target.value)}
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="ci-support">Support you are requesting (optional)</Label>
              <Textarea
                id="ci-support"
                rows={2}
                maxLength={2000}
                value={support}
                onChange={(e) => setSupport(e.target.value)}
                placeholder="Tutoring, counselling, device or data, food support…"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Submit check-in
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
