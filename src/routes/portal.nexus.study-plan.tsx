import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { CalendarDays, Clock, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  generateStudyPlan,
  type StudyDeadline,
  type StudyExam,
  type StudyPlanResult,
} from "@/lib/nexus.functions";

export const Route = createFileRoute("/portal/nexus/study-plan")({
  head: () => ({
    meta: [
      { title: "Study Plan Generator — Grow-Link Nexus" },
      {
        name: "description",
        content:
          "Build a weekly study schedule around your exams, assignment deadlines and available study hours.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

function nextMonday() {
  const d = new Date();
  const day = d.getDay(); // 0 Sun .. 6 Sat
  const diff = day === 1 ? 0 : (8 - day) % 7 || 7;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

function Page() {
  const qc = useQueryClient();
  const generate = useServerFn(generateStudyPlan);

  const [title, setTitle] = useState("");
  const [weekStart, setWeekStart] = useState(nextMonday());
  const [notes, setNotes] = useState("");
  const [exams, setExams] = useState<StudyExam[]>([
    { subject: "", date: "", confidence: "medium" },
  ]);
  const [deadlines, setDeadlines] = useState<StudyDeadline[]>([
    { title: "", subject: "", date: "" },
  ]);
  const [hours, setHours] = useState<Record<string, number>>({
    Monday: 2,
    Tuesday: 2,
    Wednesday: 2,
    Thursday: 2,
    Friday: 1,
    Saturday: 4,
    Sunday: 3,
  });
  const [plan, setPlan] = useState<StudyPlanResult | null>(null);

  const { data: history } = useQuery({
    queryKey: ["study-plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("study_plans")
        .select("id, title, plan, availability, created_at")
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return data ?? [];
    },
  });

  const totalHours = Object.values(hours).reduce((a, b) => a + (Number(b) || 0), 0);

  const run = useMutation({
    mutationFn: async () => {
      const cleanExams = exams.filter((e) => e.subject.trim() && e.date);
      const cleanDeadlines = deadlines.filter((d) => d.title.trim() && d.date);
      // Half-filled rows are dropped above, so say so plainly instead of
      // letting the server return a confusing "add at least one" message.
      if (cleanExams.length === 0 && cleanDeadlines.length === 0) {
        const partial =
          exams.some((e) => e.subject.trim() || e.date) ||
          deadlines.some((d) => d.title.trim() || d.date);
        throw new Error(
          partial
            ? "Each exam needs both a subject and a date, and each deadline needs both a title and a date."
            : "Add at least one exam or one assignment deadline before generating a plan.",
        );
      }
      return await generate({
        data: {
          title: title.trim() || `Study plan — week of ${weekStart}`,
          weekStart,
          exams: cleanExams,
          deadlines: cleanDeadlines,
          availability: hours,
          notes: notes.trim() || undefined,
        },
      });
    },
    onSuccess: (r) => {
      setPlan(r.plan);
      toast.success("Your weekly study plan is ready");
      qc.invalidateQueries({ queryKey: ["study-plans"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removePlan = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("study_plans").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["study-plans"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl flex flex-wrap items-center gap-2">
          <CalendarDays className="h-5 w-5 shrink-0 text-primary" /> Study Plan Generator
        </h1>
        <p className="text-sm text-muted-foreground">
          Tell us your exams, deadlines and how many hours you can study each day — we'll build a
          realistic weekly schedule.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. Your week</CardTitle>
            <CardDescription>Plans run Monday to Sunday.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="plan-title">Plan name</Label>
                <Input
                  id="plan-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="June exam prep"
                  maxLength={120}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="week-start">Week starting (Monday)</Label>
                <Input
                  id="week-start"
                  type="date"
                  value={weekStart}
                  onChange={(e) => setWeekStart(e.target.value)}
                />
              </div>
            </div>

            <Separator />

            <div className="space-y-2">
              <Label className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" /> Available study hours per day
              </Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {DAYS.map((d) => (
                  <div key={d} className="space-y-1">
                    <span className="text-xs text-muted-foreground">{d.slice(0, 3)}</span>
                    <Input
                      type="number"
                      min={0}
                      max={16}
                      step={0.5}
                      value={hours[d] ?? 0}
                      onChange={(e) =>
                        setHours((h) => ({
                          ...h,
                          [d]: Math.max(0, Math.min(16, Number(e.target.value) || 0)),
                        }))
                      }
                      aria-label={`Available hours on ${d}`}
                    />
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {totalHours} hours available this week.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">2. Exams &amp; deadlines</CardTitle>
            <CardDescription>Add what you're working towards.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label>Exams / tests</Label>
              {exams.map((ex, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto_auto_auto] gap-2">
                  <Input
                    value={ex.subject}
                    placeholder="Module (e.g. ACC2601)"
                    maxLength={80}
                    onChange={(e) =>
                      setExams((v) =>
                        v.map((x, j) => (j === i ? { ...x, subject: e.target.value } : x)),
                      )
                    }
                  />
                  <Input
                    type="date"
                    value={ex.date}
                    className="w-[9.5rem]"
                    onChange={(e) =>
                      setExams((v) =>
                        v.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)),
                      )
                    }
                  />
                  <select
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                    value={ex.confidence ?? "medium"}
                    aria-label="Confidence"
                    onChange={(e) =>
                      setExams((v) =>
                        v.map((x, j) => (j === i ? { ...x, confidence: e.target.value } : x)),
                      )
                    }
                  >
                    <option value="low">Struggling</option>
                    <option value="medium">Okay</option>
                    <option value="high">Confident</option>
                  </select>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remove exam"
                    onClick={() => setExams((v) => v.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setExams((v) => [...v, { subject: "", date: "", confidence: "medium" }])
                }
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Add exam
              </Button>
            </div>

            <div className="space-y-2">
              <Label>Assignment deadlines</Label>
              {deadlines.map((dl, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto_auto] gap-2">
                  <Input
                    value={dl.title}
                    placeholder="Assignment / task"
                    maxLength={120}
                    onChange={(e) =>
                      setDeadlines((v) =>
                        v.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)),
                      )
                    }
                  />
                  <Input
                    type="date"
                    value={dl.date}
                    className="w-[9.5rem]"
                    onChange={(e) =>
                      setDeadlines((v) =>
                        v.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)),
                      )
                    }
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remove deadline"
                    onClick={() => setDeadlines((v) => v.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDeadlines((v) => [...v, { title: "", subject: "", date: "" }])}
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Add deadline
              </Button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="plan-notes">Anything else? (optional)</Label>
              <Textarea
                id="plan-notes"
                value={notes}
                maxLength={500}
                rows={2}
                placeholder="I work Fridays, and I learn best in the morning."
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <Button onClick={() => run.mutate()} disabled={run.isPending} className="w-full">
              {run.isPending ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="mr-1.5 h-4 w-4" />
              )}
              {run.isPending ? "Building your plan…" : "Generate weekly plan"}
            </Button>
            {run.isPending && (
              <p className="text-center text-xs text-muted-foreground">
                This can take up to a minute — keep this page open.
              </p>
            )}
            {run.isError && (
              <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                {run.error instanceof Error
                  ? run.error.message
                  : "Could not build the plan. Please try again."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {plan && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your week of {weekStart}</CardTitle>
            <CardDescription>{plan.summary}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {plan.priorities?.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {plan.priorities.map((p, i) => (
                  <Badge key={i} variant="secondary">
                    {p}
                  </Badge>
                ))}
              </div>
            )}
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {(plan.days ?? []).map((d) => (
                <div key={d.day} className="rounded-lg border p-3">
                  <div className="flex items-baseline justify-between">
                    <p className="font-medium">{d.day}</p>
                    <span className="text-xs text-muted-foreground">
                      {d.date} · {d.totalHours}h
                    </span>
                  </div>
                  <div className="mt-2 space-y-2">
                    {(d.blocks ?? []).length === 0 && (
                      <p className="text-xs text-muted-foreground">Rest day.</p>
                    )}
                    {(d.blocks ?? []).map((b, i) => (
                      <div key={i} className="rounded-md bg-muted p-2 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{b.subject}</span>
                          <span className="text-xs text-muted-foreground">
                            {b.start}–{b.end}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {b.focus}
                          {b.type ? ` · ${b.type}` : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {plan.tips?.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {plan.tips.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Saved plans</CardTitle>
          <CardDescription>Your last 10 generated study plans.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {(history ?? []).length === 0 && (
            <p className="text-sm text-muted-foreground">No plans yet.</p>
          )}
          {(history ?? []).map((row) => (
            <div
              key={row.id}
              className="flex items-center justify-between gap-3 rounded-md border p-2"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{row.title}</p>
                <p className="text-xs text-muted-foreground">
                  {new Date(row.created_at).toLocaleString()}
                </p>
              </div>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setPlan(row.plan as unknown as StudyPlanResult)}
                >
                  View
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Delete plan"
                  onClick={() => removePlan.mutate(row.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
