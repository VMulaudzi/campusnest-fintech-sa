import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { BackButton } from "@/components/back-button";
import {
  CalendarDays,
  ListChecks,
  Loader2,
  Plus,
  Target,
  Trash2,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";

export const Route = createFileRoute("/portal/nexus/academic-goals")({
  head: () => ({
    meta: [
      { title: "Academic Goals Tracker — Grow-Link Nexus" },
      {
        name: "description",
        content:
          "Track your subjects, target marks, check-ins and at-risk follow-up actions, and watch your progress over time.",
      },
      { property: "og:title", content: "Academic Goals Tracker — Grow-Link Nexus" },
      {
        property: "og:description",
        content: "Set subject targets, log marks and manage at-risk follow-ups in one place.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type Goal = {
  id: string;
  subject: string;
  module_code: string | null;
  academic_year: number;
  term: string | null;
  target_mark: number;
  current_mark: number | null;
  credits: number | null;
  priority: string;
  status: string;
  notes: string | null;
  created_at: string;
};

type Checkin = {
  id: string;
  goal_id: string;
  checkin_date: string;
  mark: number | null;
  assessment: string | null;
  confidence: string | null;
  comment: string | null;
};

type Followup = {
  id: string;
  goal_id: string;
  action: string;
  due_date: string | null;
  owner_note: string | null;
  completed: boolean;
};

const STATUS_META: Record<string, { label: string; className: string }> = {
  on_track: {
    label: "On track",
    className: "bg-success/15 text-success-ink dark:text-success-ink",
  },
  at_risk: { label: "At risk", className: "bg-warning/15 text-warning dark:text-warning" },
  achieved: { label: "Achieved", className: "bg-primary/15 text-primary" },
  missed: { label: "Missed", className: "bg-destructive/15 text-destructive" },
};

const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

function Page() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const goalsQuery = useQuery({
    queryKey: ["academic-goals"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("academic_goals")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Goal[];
    },
  });

  const goals = useMemo(() => goalsQuery.data ?? [], [goalsQuery.data]);
  const activeId =
    selectedId && goals.some((g) => g.id === selectedId) ? selectedId : (goals[0]?.id ?? null);
  const activeGoal = goals.find((g) => g.id === activeId) ?? null;

  const checkinsQuery = useQuery({
    queryKey: ["academic-goal-checkins", activeId],
    enabled: !!activeId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("academic_goal_checkins")
        .select("*")
        .eq("goal_id", activeId!)
        .order("checkin_date", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Checkin[];
    },
  });

  const followupsQuery = useQuery({
    queryKey: ["academic-goal-followups", activeId],
    enabled: !!activeId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("academic_goal_followups")
        .select("*")
        .eq("goal_id", activeId!)
        .order("completed", { ascending: true })
        .order("due_date", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return (data ?? []) as Followup[];
    },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["academic-goals"] });
    qc.invalidateQueries({ queryKey: ["academic-goal-checkins", activeId] });
    qc.invalidateQueries({ queryKey: ["academic-goal-followups", activeId] });
  };

  const deleteGoal = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("academic_goals").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Goal removed");
      setSelectedId(null);
      invalidate();
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not delete goal"),
  });

  const toggleFollowup = useMutation({
    mutationFn: async ({ id, completed }: { id: string; completed: boolean }) => {
      const { error } = await supabase
        .from("academic_goal_followups")
        .update({ completed, completed_at: completed ? new Date().toISOString() : null })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not update follow-up"),
  });

  const deleteFollowup = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("academic_goal_followups").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const summary = useMemo(() => {
    const atRisk = goals.filter((g) => g.status === "at_risk").length;
    const achieved = goals.filter((g) => g.status === "achieved").length;
    const withMark = goals.filter((g) => g.current_mark !== null);
    const avgGap = withMark.length
      ? Math.round(
          withMark.reduce((a, g) => a + (Number(g.current_mark) - Number(g.target_mark)), 0) /
            withMark.length,
        )
      : null;
    return { total: goals.length, atRisk, achieved, avgGap };
  }, [goals]);

  const chartData = (checkinsQuery.data ?? [])
    .filter((c) => c.mark !== null)
    .map((c) => ({
      date: c.checkin_date.slice(5),
      mark: Number(c.mark),
      target: Number(activeGoal?.target_mark ?? 0),
    }));

  const openFollowups = (followupsQuery.data ?? []).filter((f) => !f.completed);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      <BackButton />

      <div className="mt-3 mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl">
            Academic goals
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Set a target per subject, log your marks as they come in, and keep at-risk follow-ups
            from slipping.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link to="/portal/nexus/study-plan">
              <CalendarDays className="mr-1.5 h-3.5 w-3.5" /> Study plan
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link to="/portal/nexus/assignment-help">
              <ListChecks className="mr-1.5 h-3.5 w-3.5" /> Assignment help
            </Link>
          </Button>
          <GoalDialog
            onSaved={(id) => {
              setSelectedId(id);
              invalidate();
            }}
          />
        </div>
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <StatCard
          icon={<Target className="h-4 w-4" />}
          label="Subjects tracked"
          value={String(summary.total)}
        />
        <StatCard
          icon={<TriangleAlert className="h-4 w-4 text-warning" />}
          label="At risk"
          value={String(summary.atRisk)}
        />
        <StatCard
          icon={<TrendingUp className="h-4 w-4 text-success-ink" />}
          label="Targets achieved"
          value={String(summary.achieved)}
        />
        <StatCard
          icon={<TrendingUp className="h-4 w-4" />}
          label="Avg vs target"
          value={
            summary.avgGap === null ? "—" : `${summary.avgGap > 0 ? "+" : ""}${summary.avgGap}%`
          }
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">My subjects</CardTitle>
            <CardDescription>Select a subject to see its progress.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {goalsQuery.isLoading && (
              <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
            )}
            {!goalsQuery.isLoading && goals.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No goals yet — add your first subject to start tracking.
              </p>
            )}
            {goals.map((g) => {
              const meta = STATUS_META[g.status] ?? STATUS_META.on_track;
              const pct =
                g.current_mark !== null && Number(g.target_mark) > 0
                  ? Math.min(
                      100,
                      Math.round((Number(g.current_mark) / Number(g.target_mark)) * 100),
                    )
                  : 0;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedId(g.id)}
                  className={`w-full rounded-lg border p-3 text-left transition-colors ${
                    g.id === activeId ? "border-primary bg-primary/5" : "hover:bg-muted/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{g.subject}</p>
                      <p className="text-xs text-muted-foreground">
                        {[g.module_code, g.term, g.academic_year].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <Badge className={meta.className} variant="secondary">
                      {meta.label}
                    </Badge>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Progress value={pct} className="h-1.5" />
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {g.current_mark ?? "–"}/{g.target_mark}%
                    </span>
                  </div>
                </button>
              );
            })}
          </CardContent>
        </Card>

        <div className="space-y-5">
          {!activeGoal && (
            <Card className="border-dashed">
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                Add a subject to see progress, check-ins and follow-ups.
              </CardContent>
            </Card>
          )}

          {activeGoal && (
            <>
              <Card>
                <CardHeader className="flex-row items-start justify-between space-y-0">
                  <div>
                    <CardTitle className="text-base">{activeGoal.subject}</CardTitle>
                    <CardDescription>
                      Target {activeGoal.target_mark}% · current{" "}
                      {activeGoal.current_mark ?? "not recorded"}
                      {activeGoal.current_mark !== null ? "%" : ""}
                      {activeGoal.credits ? ` · ${activeGoal.credits} credits` : ""}
                    </CardDescription>
                  </div>
                  <div className="flex gap-2">
                    <GoalDialog goal={activeGoal} onSaved={() => invalidate()} />
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => deleteGoal.mutate(activeGoal.id)}
                      aria-label="Delete goal"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {activeGoal.notes && (
                    <p className="text-sm text-muted-foreground">{activeGoal.notes}</p>
                  )}
                  {chartData.length >= 2 ? (
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={chartData}
                          margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                          <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                          <RTooltip />
                          <Line
                            type="monotone"
                            dataKey="mark"
                            stroke="var(--primary)"
                            strokeWidth={2}
                            dot
                          />
                          <Line
                            type="monotone"
                            dataKey="target"
                            stroke="var(--muted-foreground)"
                            strokeDasharray="4 4"
                            dot={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                      Log at least two check-ins with a mark to see your trend line.
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle className="text-base">Check-ins</CardTitle>
                    <CardDescription>
                      Every mark or reflection you log for this subject.
                    </CardDescription>
                  </div>
                  <CheckinDialog goalId={activeGoal.id} onSaved={invalidate} />
                </CardHeader>
                <CardContent className="space-y-2">
                  {(checkinsQuery.data ?? []).length === 0 && (
                    <p className="py-4 text-center text-sm text-muted-foreground">
                      No check-ins yet.
                    </p>
                  )}
                  {[...(checkinsQuery.data ?? [])].reverse().map((c) => (
                    <div
                      key={c.id}
                      className="flex items-start justify-between gap-3 rounded-lg border p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium">
                          {c.assessment || "Check-in"}{" "}
                          <span className="text-xs font-normal text-muted-foreground">
                            {c.checkin_date}
                          </span>
                        </p>
                        {c.comment && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{c.comment}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {c.confidence && <Badge variant="outline">{c.confidence}</Badge>}
                        {c.mark !== null && <Badge variant="secondary">{c.mark}%</Badge>}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <TriangleAlert className="h-4 w-4 text-warning" /> At-risk follow-ups
                    </CardTitle>
                    <CardDescription>
                      {openFollowups.length} open action{openFollowups.length === 1 ? "" : "s"}
                    </CardDescription>
                  </div>
                  <FollowupDialog goalId={activeGoal.id} onSaved={invalidate} />
                </CardHeader>
                <CardContent className="space-y-2">
                  {(followupsQuery.data ?? []).length === 0 && (
                    <p className="py-4 text-center text-sm text-muted-foreground">
                      No follow-ups. Add one when a subject starts slipping.
                    </p>
                  )}
                  {(followupsQuery.data ?? []).map((f) => {
                    const overdue =
                      !f.completed &&
                      f.due_date &&
                      f.due_date < new Date().toISOString().slice(0, 10);
                    return (
                      <div key={f.id} className="flex items-start gap-3 rounded-lg border p-3">
                        <Checkbox
                          className="mt-0.5"
                          checked={f.completed}
                          onCheckedChange={(v) =>
                            toggleFollowup.mutate({ id: f.id, completed: v === true })
                          }
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm ${f.completed ? "text-muted-foreground line-through" : "font-medium"}`}
                          >
                            {f.action}
                          </p>
                          {f.owner_note && (
                            <p className="mt-0.5 text-xs text-muted-foreground">{f.owner_note}</p>
                          )}
                        </div>
                        {f.due_date && (
                          <Badge variant={overdue ? "destructive" : "outline"} className="shrink-0">
                            {overdue ? "Overdue " : "Due "}
                            {f.due_date}
                          </Badge>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Delete follow-up"
                          onClick={() => deleteFollowup.mutate(f.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                        </Button>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 py-4">
        <div className="rounded-md bg-muted p-2">{icon}</div>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-lg font-semibold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function GoalDialog({ goal, onSaved }: { goal?: Goal; onSaved: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    subject: goal?.subject ?? "",
    module_code: goal?.module_code ?? "",
    academic_year: goal?.academic_year ?? new Date().getFullYear(),
    term: goal?.term ?? "",
    target_mark: goal?.target_mark ?? 60,
    current_mark: goal?.current_mark ?? "",
    credits: goal?.credits ?? "",
    priority: goal?.priority ?? "medium",
    status: goal?.status ?? "on_track",
    notes: goal?.notes ?? "",
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!form.subject.trim()) throw new Error("Give the subject a name.");
      const payload = {
        subject: form.subject.trim(),
        module_code: form.module_code.trim() || null,
        academic_year: Number(form.academic_year) || new Date().getFullYear(),
        term: form.term.trim() || null,
        target_mark: Number(form.target_mark) || 0,
        current_mark: num(form.current_mark),
        credits: num(form.credits),
        priority: form.priority,
        status: form.status,
        notes: form.notes.trim() || null,
      };
      if (goal) {
        const { error } = await supabase.from("academic_goals").update(payload).eq("id", goal.id);
        if (error) throw error;
        return goal.id;
      }
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Please sign in again.");
      const { data, error } = await supabase
        .from("academic_goals")
        .insert({ ...payload, user_id: auth.user.id })
        .select("id")
        .single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: (id) => {
      toast.success(goal ? "Goal updated" : "Goal added");
      setOpen(false);
      onSaved(id);
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not save goal"),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {goal ? (
          <Button size="sm" variant="outline">
            Edit
          </Button>
        ) : (
          <Button size="sm">
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Add subject
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{goal ? "Edit goal" : "New academic goal"}</DialogTitle>
          <DialogDescription>Set the subject and the mark you're aiming for.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="g-subject">Subject / module</Label>
            <Input
              id="g-subject"
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              placeholder="e.g. Financial Accounting"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="g-code">Module code</Label>
            <Input
              id="g-code"
              value={form.module_code}
              onChange={(e) => setForm({ ...form, module_code: e.target.value })}
              placeholder="FAC1501"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="g-term">Term / semester</Label>
            <Input
              id="g-term"
              value={form.term}
              onChange={(e) => setForm({ ...form, term: e.target.value })}
              placeholder="Semester 2"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="g-year">Academic year</Label>
            <Input
              id="g-year"
              type="number"
              value={form.academic_year}
              onChange={(e) => setForm({ ...form, academic_year: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="g-credits">Credits</Label>
            <Input
              id="g-credits"
              type="number"
              value={form.credits}
              onChange={(e) => setForm({ ...form, credits: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="g-target">Target mark %</Label>
            <Input
              id="g-target"
              type="number"
              min={0}
              max={100}
              value={form.target_mark}
              onChange={(e) => setForm({ ...form, target_mark: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="g-current">Current mark %</Label>
            <Input
              id="g-current"
              type="number"
              min={0}
              max={100}
              value={form.current_mark}
              onChange={(e) => setForm({ ...form, current_mark: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="g-priority">Priority</Label>
            <select
              id="g-priority"
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="g-status">Status</Label>
            <select
              id="g-status"
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="on_track">On track</option>
              <option value="at_risk">At risk</option>
              <option value="achieved">Achieved</option>
              <option value="missed">Missed</option>
            </select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="g-notes">Notes</Label>
            <Textarea
              id="g-notes"
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Anything you want to remember about this subject"
            />
          </div>
        </div>
        <Separator />
        <DialogFooter>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…
              </>
            ) : (
              "Save goal"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CheckinDialog({ goalId, onSaved }: { goalId: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    checkin_date: new Date().toISOString().slice(0, 10),
    mark: "",
    assessment: "",
    confidence: "medium",
    comment: "",
  });

  const save = useMutation({
    mutationFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Please sign in again.");
      const { error } = await supabase.from("academic_goal_checkins").insert({
        goal_id: goalId,
        user_id: auth.user.id,
        checkin_date: form.checkin_date,
        mark: num(form.mark),
        assessment: form.assessment.trim() || null,
        confidence: form.confidence,
        comment: form.comment.trim() || null,
      });
      if (error) throw error;
      const mark = num(form.mark);
      if (mark !== null) {
        await supabase.from("academic_goals").update({ current_mark: mark }).eq("id", goalId);
      }
    },
    onSuccess: () => {
      toast.success("Check-in logged");
      setOpen(false);
      setForm({ ...form, mark: "", assessment: "", comment: "" });
      onSaved();
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not save check-in"),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Log check-in
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Log a check-in</DialogTitle>
          <DialogDescription>
            Record a test, assignment mark or a quick progress note.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="c-date">Date</Label>
            <Input
              id="c-date"
              type="date"
              value={form.checkin_date}
              onChange={(e) => setForm({ ...form, checkin_date: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-mark">Mark %</Label>
            <Input
              id="c-mark"
              type="number"
              min={0}
              max={100}
              value={form.mark}
              onChange={(e) => setForm({ ...form, mark: e.target.value })}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="c-assessment">Assessment</Label>
            <Input
              id="c-assessment"
              value={form.assessment}
              onChange={(e) => setForm({ ...form, assessment: e.target.value })}
              placeholder="Test 2, Assignment 1…"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-conf">Confidence</Label>
            <select
              id="c-conf"
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={form.confidence}
              onChange={(e) => setForm({ ...form, confidence: e.target.value })}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="c-comment">Comment</Label>
            <Textarea
              id="c-comment"
              rows={3}
              value={form.comment}
              onChange={(e) => setForm({ ...form, comment: e.target.value })}
            />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…
              </>
            ) : (
              "Save check-in"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FollowupDialog({ goalId, onSaved }: { goalId: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ action: "", due_date: "", owner_note: "" });

  const save = useMutation({
    mutationFn: async () => {
      if (!form.action.trim()) throw new Error("Describe the follow-up action.");
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Please sign in again.");
      const { error } = await supabase.from("academic_goal_followups").insert({
        goal_id: goalId,
        user_id: auth.user.id,
        action: form.action.trim(),
        due_date: form.due_date || null,
        owner_note: form.owner_note.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Follow-up added");
      setOpen(false);
      setForm({ action: "", due_date: "", owner_note: "" });
      onSaved();
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not save follow-up"),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Add follow-up
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>At-risk follow-up</DialogTitle>
          <DialogDescription>
            A concrete action to get this subject back on track.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="f-action">Action</Label>
            <Input
              id="f-action"
              value={form.action}
              onChange={(e) => setForm({ ...form, action: e.target.value })}
              placeholder="e.g. Book a consultation with the lecturer"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-due">Due date</Label>
            <Input
              id="f-due"
              type="date"
              value={form.due_date}
              onChange={(e) => setForm({ ...form, due_date: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-note">Note</Label>
            <Textarea
              id="f-note"
              rows={3}
              value={form.owner_note}
              onChange={(e) => setForm({ ...form, owner_note: e.target.value })}
              placeholder="Who is helping, what support you need…"
            />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…
              </>
            ) : (
              "Save follow-up"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
