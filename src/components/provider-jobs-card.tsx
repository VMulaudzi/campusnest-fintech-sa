import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { CalendarCheck, Star } from "lucide-react";
import { Input } from "@/components/ui/input";
import { formatDateTimeSA } from "@/lib/dates";
import { JobDocumentsDialog } from "@/components/job-documents-dialog";

type Job = {
  id: string;
  job_card_number: string | null;
  title: string;
  description: string | null;
  category: string | null;
  priority: string | null;
  status: string;
  accommodation_name: string | null;
  room_label: string | null;
  common_area: string | null;
  student_id: string | null;
  student_name: string | null;
  due_at: string | null;
  created_at: string;
  assigned_at: string | null;
  scheduled_for: string | null;
  work_started_at: string | null;
  provider_acknowledged_at: string | null;
  completed_at: string | null;
  provider_notes: string | null;
  my_rating: number | null;
};

const STATUS_CHOICES = [
  { value: "assigned", label: "Assigned to me" },
  { value: "in_progress", label: "On site / in progress" },
  { value: "awaiting_parts", label: "Waiting for parts" },
  { value: "completed", label: "Work finished" },
];

const TONE: Record<string, string> = {
  open: "bg-info-soft text-info",
  assigned: "bg-info-soft text-info",
  in_progress: "bg-warning-soft text-warning",
  awaiting_parts: "bg-warning-soft text-warning",
  completed: "bg-success-soft text-success-ink",
  paid: "bg-success text-success-foreground",
  cancelled: "bg-muted text-muted-foreground",
};

/** Turn a stored timestamp into the value a datetime-local input expects. */
function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function label(value: string) {
  return value.replace(/_/g, " ");
}

/** Jobs assigned to the signed-in contractor: confirm the visit, move the job on, rate the student. */
export function ProviderJobsCard({ contactPerson }: { contactPerson?: string | null }) {
  const qc = useQueryClient();
  const jobsQ = useQuery({
    queryKey: ["contractor-jobs"],
    queryFn: async (): Promise<Job[]> => {
      const { data, error } = await supabase.rpc("contractor_my_jobs");
      if (error) throw new Error(error.message);
      return (data ?? []) as Job[];
    },
  });

  const confirm = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("contractor_confirm_visit", {
        _request_id: id,
        _accepted_by: contactPerson ?? "",
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Visit confirmed — the residence has been updated");
      void qc.invalidateQueries({ queryKey: ["contractor-jobs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.rpc("contractor_update_job_status", {
        _request_id: id,
        _status: status,
        _completed_by_name: contactPerson ?? undefined,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Job updated");
      void qc.invalidateQueries({ queryKey: ["contractor-jobs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const schedule = useMutation({
    mutationFn: async ({ id, when }: { id: string; when: string }) => {
      const { error } = await supabase.rpc("contractor_schedule_visit", {
        _request_id: id,
        _scheduled_for: new Date(when).toISOString(),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Visit booked — the residence can see the date");
      void qc.invalidateQueries({ queryKey: ["contractor-jobs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const jobs = jobsQ.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarCheck className="h-4 w-4 text-primary" aria-hidden /> My bookings
        </CardTitle>
        <CardDescription>
          Jobs booked for you. Confirm the visit so the residence knows you are coming, then keep
          the status up to date as you work.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {jobsQ.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading your bookings…</p>
        ) : null}
        {!jobsQ.isLoading && jobs.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No bookings yet. Once a residence books you for a job it appears here.
          </p>
        ) : null}
        {jobs.map((j) => (
          <div key={j.id} className="rounded-lg border border-border p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{j.title}</span>
                  <Badge className={TONE[j.status] ?? "bg-muted text-foreground"}>
                    {label(j.status)}
                  </Badge>
                  {j.priority ? <Badge variant="outline">{label(j.priority)}</Badge> : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  {[
                    j.job_card_number,
                    j.accommodation_name,
                    j.room_label ? `Room ${j.room_label}` : j.common_area,
                    j.due_at ? `Due ${new Date(j.due_at).toLocaleDateString()}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {j.provider_acknowledged_at ? (
                  <Badge variant="outline">Visit confirmed</Badge>
                ) : (
                  <Button
                    size="sm"
                    disabled={confirm.isPending}
                    onClick={() => confirm.mutate(j.id)}
                  >
                    Confirm visit
                  </Button>
                )}
                <Select
                  value={STATUS_CHOICES.some((s) => s.value === j.status) ? j.status : undefined}
                  onValueChange={(v) => setStatus.mutate({ id: j.id, status: v })}
                >
                  <SelectTrigger className="h-9 w-[190px]">
                    <SelectValue placeholder="Update status" />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_CHOICES.map((s) => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <JobDocumentsDialog
                  requestId={j.id}
                  requestTitle={j.title}
                  side="contractor"
                  trigger={
                    <Button size="sm" variant="outline">
                      Quote / invoice
                    </Button>
                  }
                />
                <RateStudentDialog job={j} />
              </div>
            </div>
            {j.description ? (
              <p className="mt-2 text-sm text-muted-foreground">{j.description}</p>
            ) : null}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Label htmlFor={`when-${j.id}`} className="text-xs text-muted-foreground">
                Visit date &amp; time
              </Label>
              <Input
                id={`when-${j.id}`}
                type="datetime-local"
                className="h-9 w-[220px]"
                defaultValue={j.scheduled_for ? toLocalInput(j.scheduled_for) : ""}
                onBlur={(e) => {
                  const v = e.currentTarget.value;
                  const prev = j.scheduled_for ? toLocalInput(j.scheduled_for) : "";
                  const year = Number(v.slice(0, 4));
                  if (!v || v === prev || year < 2000 || Number.isNaN(new Date(v).getTime()))
                    return;
                  schedule.mutate({ id: j.id, when: v });
                }}
              />
              {j.scheduled_for ? (
                <Badge variant="outline">Booked for {formatDateTimeSA(j.scheduled_for)}</Badge>
              ) : null}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {[
                j.assigned_at ? `Assigned ${formatDateTimeSA(j.assigned_at)}` : null,
                j.provider_acknowledged_at
                  ? `Accepted ${formatDateTimeSA(j.provider_acknowledged_at)}`
                  : null,
                j.work_started_at ? `Started ${formatDateTimeSA(j.work_started_at)}` : null,
                j.completed_at ? `Finished ${formatDateTimeSA(j.completed_at)}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {j.student_name ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Student: {j.student_name}
                {j.my_rating ? ` · you rated ${j.my_rating}/5` : ""}
              </p>
            ) : null}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function RateStudentDialog({ job }: { job: Job }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState<number>(job.my_rating ?? 5);
  const [comment, setComment] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      const { data: me } = await supabase.auth.getUser();
      const { data: provider, error: pErr } = await supabase
        .from("service_providers")
        .select("id")
        .eq("account_user_id", me.user?.id ?? "")
        .maybeSingle();
      if (pErr) throw new Error(pErr.message);
      if (!provider) throw new Error("Your contractor account isn't linked yet.");
      const { error } = await supabase.from("provider_student_ratings").insert({
        provider_id: provider.id,
        maintenance_request_id: job.id,
        student_id: job.student_id,
        rating,
        comment: comment.trim().slice(0, 1000) || null,
        created_by: me.user?.id ?? null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Thanks — your rating was saved");
      setOpen(false);
      setComment("");
      void qc.invalidateQueries({ queryKey: ["contractor-jobs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!job.student_id) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Star className="mr-1 h-3.5 w-3.5" aria-hidden /> Rate student
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rate this student</DialogTitle>
          <DialogDescription>
            How did the visit go with {job.student_name ?? "the student"}? Only you and Grow-Link
            staff can see this.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Score</Label>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <Button
                  key={n}
                  type="button"
                  size="icon"
                  variant={n <= rating ? "default" : "outline"}
                  aria-label={`${n} out of 5`}
                  onClick={() => setRating(n)}
                >
                  <Star className="h-4 w-4" aria-hidden />
                </Button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`rate-note-${job.id}`}>Comment (optional)</Label>
            <Textarea
              id={`rate-note-${job.id}`}
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Was the student there, was access easy?"
            />
          </div>
        </div>
        <DialogFooter>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Saving…" : "Save rating"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
