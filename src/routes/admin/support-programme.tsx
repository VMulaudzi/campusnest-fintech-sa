import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Brain,
  CalendarCheck,
  GraduationCap,
  Loader2,
  MonitorSmartphone,
  Plus,
  Save,
  TrendingUp,
  Users,
  Video,
} from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StudentCheckinsTab } from "@/components/thrive/student-checkins-tab";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { RISK_LABEL, RISK_TONE, scoreProgression, type ProgressionInputs } from "@/lib/progression";
import { generateSupportPlan, type SupportPlan } from "@/lib/support-programme.functions";

export const Route = createFileRoute("/admin/support-programme")({
  head: () => ({
    meta: [
      { title: "Grow-Link Thrive — Student success programmes" },
      {
        name: "description",
        content: "Quarterly student visits and progression prognosis for funded students.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type Programme = {
  id: string;
  student_id: string;
  academic_year: number;
  year_of_study: number | null;
  qualification: string | null;
  support_officer: string | null;
  status: string;
  notes: string | null;
};

type Visit = {
  id: string;
  programme_id: string;
  quarter: number;
  mode: string;
  scheduled_for: string | null;
  completed_at: string | null;
  status: string;
  attended: boolean | null;
  location: string | null;
  academic_rating: number | null;
  wellbeing_rating: number | null;
  financial_rating: number | null;
  concerns: string | null;
  actions: string | null;
  officer: string | null;
};

type Assessment = {
  id: string;
  programme_id: string;
  assessed_on: string;
  term: string | null;
  pass_probability: number | null;
  completion_probability: number | null;
  risk_band: string | null;
  ai_summary: string | null;
  drivers: unknown;
  recommended_actions: unknown;
};

type Intervention = {
  id: string;
  programme_id: string;
  title: string;
  category: string;
  detail: string | null;
  owner: string | null;
  due_date: string | null;
  status: string;
  outcome: string | null;
};

type StudentRow = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  student_number: string | null;
};

const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : `${Math.round(Number(v))}%`;

function useStudents() {
  return useQuery({
    queryKey: ["support-students"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("students")
        .select("id, first_name, last_name, student_number")
        .order("last_name")
        .limit(500);
      if (error) throw error;
      return (data ?? []) as StudentRow[];
    },
  });
}

const studentLabel = (s?: StudentRow) =>
  !s
    ? "Unknown student"
    : `${s.first_name ?? ""} ${s.last_name ?? ""}`.trim() || s.student_number || "Unnamed student";

/* ------------------------------------------------------------------ */

function NewProgrammeDialog({ onCreated }: { onCreated: () => void }) {
  const students = useStudents();
  const [open, setOpen] = useState(false);
  const [studentId, setStudentId] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [yearOfStudy, setYearOfStudy] = useState("1");
  const [qualification, setQualification] = useState("");
  const [officer, setOfficer] = useState("");
  const [saving, setSaving] = useState(false);

  const create = async () => {
    if (!studentId) {
      toast.error("Choose a student first.");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("support_programmes").insert({
      student_id: studentId,
      academic_year: Number(year),
      year_of_study: Number(yearOfStudy) || null,
      qualification: qualification.trim() || null,
      support_officer: officer.trim() || null,
    });
    setSaving(false);
    if (error) {
      toast.error(
        error.message.includes("duplicate")
          ? "This student already has a programme for that year."
          : error.message,
      );
      return;
    }
    toast.success("Thrive programme created with 4 quarterly visits (2 in person, 2 online).");
    setOpen(false);
    setStudentId("");
    onCreated();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-2 h-4 w-4" aria-hidden />
          Enrol a student
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Enrol a student on Grow-Link Thrive</DialogTitle>
          <DialogDescription>
            Four quarterly visits are scheduled automatically — Q1 and Q3 in person, Q2 and Q4
            online.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="sp-student">Student</Label>
            <Select value={studentId} onValueChange={setStudentId}>
              <SelectTrigger id="sp-student">
                <SelectValue placeholder="Select a funded student" />
              </SelectTrigger>
              <SelectContent>
                {(students.data ?? []).map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {studentLabel(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="sp-year">Academic year</Label>
              <Input
                id="sp-year"
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="sp-yos">Year of study</Label>
              <Input
                id="sp-yos"
                type="number"
                min="1"
                max="8"
                value={yearOfStudy}
                onChange={(e) => setYearOfStudy(e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="sp-qual">Qualification</Label>
            <Input
              id="sp-qual"
              value={qualification}
              onChange={(e) => setQualification(e.target.value)}
              placeholder="BCom Accounting"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="sp-officer">Support officer</Label>
            <Input
              id="sp-officer"
              value={officer}
              onChange={(e) => setOfficer(e.target.value)}
              placeholder="Who runs the visits"
            />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => void create()} disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}Create
            programme
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

function VisitCard({ visit, onSaved }: { visit: Visit; onSaved: () => void }) {
  const [form, setForm] = useState(visit);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof Visit>(k: K, v: Visit[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    const { error } = await supabase
      .from("support_visits")
      .update({
        scheduled_for: form.scheduled_for || null,
        status: form.status,
        attended: form.attended,
        location: form.location,
        academic_rating: form.academic_rating,
        wellbeing_rating: form.wellbeing_rating,
        financial_rating: form.financial_rating,
        concerns: form.concerns,
        actions: form.actions,
        officer: form.officer,
        completed_at:
          form.status === "completed" ? (form.completed_at ?? new Date().toISOString()) : null,
      })
      .eq("id", visit.id);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Quarter ${visit.quarter} visit saved.`);
    onSaved();
  };

  const Icon = form.mode === "online" ? Video : MonitorSmartphone;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Icon className="h-4 w-4" aria-hidden /> Quarter {visit.quarter} ·{" "}
            {form.mode === "online" ? "Online" : "In person"}
          </CardTitle>
          <Badge variant={form.status === "completed" ? "default" : "secondary"}>
            {form.status}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor={`d-${visit.id}`}>Date</Label>
            <Input
              id={`d-${visit.id}`}
              type="date"
              value={form.scheduled_for ?? ""}
              onChange={(e) => set("scheduled_for", e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`s-${visit.id}`}>Status</Label>
            <Select value={form.status} onValueChange={(v) => set("status", v)}>
              <SelectTrigger id={`s-${visit.id}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="planned">Planned</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="missed">Missed</SelectItem>
                <SelectItem value="rescheduled">Rescheduled</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`l-${visit.id}`}>
              {form.mode === "online" ? "Platform" : "Location"}
            </Label>
            <Input
              id={`l-${visit.id}`}
              value={form.location ?? ""}
              onChange={(e) => set("location", e.target.value)}
              placeholder={form.mode === "online" ? "Video call" : "Residence / campus"}
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {(
            [
              ["academic_rating", "Academic (1-5)"],
              ["wellbeing_rating", "Wellbeing (1-5)"],
              ["financial_rating", "Financial comfort (1-5)"],
            ] as const
          ).map(([k, label]) => (
            <div key={k} className="grid gap-2">
              <Label htmlFor={`${k}-${visit.id}`}>{label}</Label>
              <Input
                id={`${k}-${visit.id}`}
                type="number"
                min="1"
                max="5"
                value={form[k] ?? ""}
                onChange={(e) => set(k, e.target.value === "" ? null : Number(e.target.value))}
              />
            </div>
          ))}
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`c-${visit.id}`}>Concerns raised</Label>
          <Textarea
            id={`c-${visit.id}`}
            rows={2}
            value={form.concerns ?? ""}
            onChange={(e) => set("concerns", e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`a-${visit.id}`}>Agreed actions</Label>
          <Textarea
            id={`a-${visit.id}`}
            rows={2}
            value={form.actions ?? ""}
            onChange={(e) => set("actions", e.target.value)}
          />
        </div>
        <Button variant="secondary" onClick={() => void save()} disabled={saving}>
          {saving ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Save className="mr-2 h-4 w-4" aria-hidden />
          )}
          Save visit
        </Button>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */

const EMPTY_INPUTS: ProgressionInputs = {
  credits_attempted: null,
  credits_passed: null,
  average_mark: null,
  attendance_pct: null,
  assignment_submission_pct: null,
  wellbeing_score: null,
  financial_stress_score: null,
  housing_stability_score: null,
  support_engagement_score: null,
};

function PrognosisTab({
  programme,
  studentName,
  visits,
  onSaved,
}: {
  programme: Programme;
  studentName: string;
  visits: Visit[];
  onSaved: () => void;
}) {
  const [inputs, setInputs] = useState<ProgressionInputs>(EMPTY_INPUTS);
  const [term, setTerm] = useState("");
  const [plan, setPlan] = useState<SupportPlan | null>(null);
  const [saving, setSaving] = useState(false);
  const runPlan = useServerFn(generateSupportPlan);

  const yearsRemaining = Math.max(0, 3 - (programme.year_of_study ?? 1) + 1);
  const live = useMemo(
    () => scoreProgression({ ...inputs, years_remaining: yearsRemaining }),
    [inputs, yearsRemaining],
  );

  const set = <K extends keyof ProgressionInputs>(k: K, v: string) =>
    setInputs((f) => ({ ...f, [k]: v === "" ? null : Number(v) }) as ProgressionInputs);

  const ai = useMutation({
    mutationFn: async () =>
      runPlan({
        data: {
          ...inputs,
          years_remaining: yearsRemaining,
          studentName,
          qualification: programme.qualification,
          yearOfStudy: programme.year_of_study,
          visitHistory:
            visits
              .filter((v) => v.concerns || v.actions)
              .map(
                (v) =>
                  `Q${v.quarter} (${v.mode}, ${v.status}): ${v.concerns ?? "no concerns"} | actions: ${v.actions ?? "none"}`,
              )
              .join("\n") || null,
        },
      }),
    onSuccess: (result) => {
      setPlan(result);
      toast.success("Prognosis and support plan generated.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveAssessment = async () => {
    setSaving(true);
    const { data, error } = await supabase
      .from("progression_assessments")
      .insert({
        programme_id: programme.id,
        term: term.trim() || null,
        credits_attempted: inputs.credits_attempted,
        credits_passed: inputs.credits_passed,
        average_mark: inputs.average_mark,
        attendance_pct: inputs.attendance_pct,
        assignment_submission_pct: inputs.assignment_submission_pct,
        wellbeing_score: inputs.wellbeing_score,
        financial_stress_score: inputs.financial_stress_score,
        housing_stability_score: inputs.housing_stability_score,
        support_engagement_score: inputs.support_engagement_score,
        pass_probability: live.passProbability,
        completion_probability: live.completionProbability,
        risk_band: live.riskBand,
        drivers: live.drivers,
        recommended_actions: plan?.actions ?? [],
        ai_summary: plan?.summary ?? null,
        model: plan ? "google/gemini-3-flash-preview" : null,
      })
      .select("id")
      .single();

    if (error) {
      setSaving(false);
      toast.error(error.message);
      return;
    }

    if (plan?.actions?.length) {
      const today = new Date();
      const rows = plan.actions.map((a) => ({
        programme_id: programme.id,
        assessment_id: data.id,
        title: a.title,
        category: a.category,
        detail: a.detail,
        owner: a.owner,
        due_date: new Date(today.getTime() + a.due_in_weeks * 7 * 86400000)
          .toISOString()
          .slice(0, 10),
      }));
      const { error: iErr } = await supabase.from("support_interventions").insert(rows);
      if (iErr) toast.error(`Assessment saved, but the plan actions failed: ${iErr.message}`);
    }

    setSaving(false);
    toast.success("Prognosis saved to the student's record.");
    onSaved();
  };

  const fields: Array<[keyof ProgressionInputs, string, string]> = [
    ["credits_attempted", "Credits attempted", "number"],
    ["credits_passed", "Credits passed", "number"],
    ["average_mark", "Average mark (%)", "number"],
    ["attendance_pct", "Attendance (%)", "number"],
    ["assignment_submission_pct", "On-time submissions (%)", "number"],
    ["wellbeing_score", "Wellbeing (1-5)", "number"],
    ["financial_stress_score", "Financial stress (1-5, 5 = worst)", "number"],
    ["housing_stability_score", "Housing stability (1-5)", "number"],
    ["support_engagement_score", "Support engagement (1-5)", "number"],
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Indicators</CardTitle>
          <CardDescription>
            Capture what you observed this term. Blank fields are simply left out of the
            calculation.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="pg-term">Term / semester</Label>
            <Input
              id="pg-term"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Semester 1"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map(([k, label, type]) => (
              <div key={k} className="grid gap-2">
                <Label htmlFor={`pg-${k}`}>{label}</Label>
                <Input
                  id={`pg-${k}`}
                  type={type}
                  value={(inputs[k] as number | null) ?? ""}
                  onChange={(e) => set(k, e.target.value)}
                />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4" aria-hidden /> Progression prognosis
            </CardTitle>
            <CardDescription>Calculated live from the indicators on the left.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-sm">
                <span>Chance of passing this year</span>
                <span className="font-semibold">{live.passProbability}%</span>
              </div>
              <Progress value={live.passProbability} className="mt-1" />
            </div>
            <div>
              <div className="flex items-center justify-between text-sm">
                <span>Chance of completing the qualification</span>
                <span className="font-semibold">{live.completionProbability}%</span>
              </div>
              <Progress value={live.completionProbability} className="mt-1" />
            </div>
            <Badge className={RISK_TONE[live.riskBand]}>{RISK_LABEL[live.riskBand]}</Badge>
            <Separator />
            <div className="space-y-2">
              <p className="text-sm font-medium">What is moving the score</p>
              {live.drivers.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Capture some indicators to see the drivers.
                </p>
              ) : (
                live.drivers.slice(0, 5).map((d) => (
                  <div key={d.label} className="flex items-start justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">
                      {d.label} — {d.note}
                    </span>
                    <span
                      className={
                        d.impact >= 0 ? "font-medium text-primary" : "font-medium text-destructive"
                      }
                    >
                      {d.impact > 0 ? "+" : ""}
                      {d.impact}
                    </span>
                  </div>
                ))
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => ai.mutate()} disabled={ai.isPending}>
                {ai.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Brain className="mr-2 h-4 w-4" aria-hidden />
                )}
                Build Support plan
              </Button>
              <Button variant="secondary" onClick={() => void saveAssessment()} disabled={saving}>
                {saving ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Save className="mr-2 h-4 w-4" aria-hidden />
                )}
                Save to student record
              </Button>
            </div>
          </CardContent>
        </Card>

        {plan && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Support plan</CardTitle>
              <CardDescription>{plan.visitFocus}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm">{plan.summary}</p>
              <Separator />
              {plan.actions.map((a) => (
                <div key={a.title} className="rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium">{a.title}</span>
                    <Badge variant="secondary">{a.category}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{a.detail}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {a.owner} · due in {a.due_in_weeks} weeks
                  </p>
                </div>
              ))}
              <p className="text-xs text-muted-foreground">
                Saving the prognosis also adds these actions to the student's support plan.
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function PlanTab({ programme, onSaved }: { programme: Programme; onSaved: () => void }) {
  const items = useQuery({
    queryKey: ["support-interventions", programme.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_interventions")
        .select("*")
        .eq("programme_id", programme.id)
        .order("due_date", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Intervention[];
    },
  });

  const setStatus = async (id: string, status: string) => {
    const { error } = await supabase.from("support_interventions").update({ status }).eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await items.refetch();
    onSaved();
  };

  const rows = items.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Improvement plan</CardTitle>
        <CardDescription>
          Every action agreed at a visit or generated by the prognosis tool.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No actions yet. Build a plan from the Prognosis tab.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Action</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Due</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((i) => (
                <TableRow key={i.id}>
                  <TableCell>
                    <span className="font-medium">{i.title}</span>
                    {i.detail && <p className="text-xs text-muted-foreground">{i.detail}</p>}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{i.category}</Badge>
                  </TableCell>
                  <TableCell>{i.owner ?? "—"}</TableCell>
                  <TableCell>{i.due_date ?? "—"}</TableCell>
                  <TableCell>
                    <Select value={i.status} onValueChange={(v) => void setStatus(i.id, v)}>
                      <SelectTrigger className="w-[140px]" aria-label={`Status for ${i.title}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="open">Open</SelectItem>
                        <SelectItem value="in_progress">In progress</SelectItem>
                        <SelectItem value="done">Done</SelectItem>
                        <SelectItem value="cancelled">Cancelled</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */

function ProgrammeDetail({
  programme,
  studentName,
}: {
  programme: Programme;
  studentName: string;
}) {
  const qc = useQueryClient();
  const visits = useQuery({
    queryKey: ["support-visits", programme.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_visits")
        .select("*")
        .eq("programme_id", programme.id)
        .order("quarter");
      if (error) throw error;
      return (data ?? []) as Visit[];
    },
  });

  const history = useQuery({
    queryKey: ["support-assessments", programme.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("progression_assessments")
        .select("*")
        .eq("programme_id", programme.id)
        .order("assessed_on", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Assessment[];
    },
  });

  const refresh = () => {
    void visits.refetch();
    void history.refetch();
    void qc.invalidateQueries({ queryKey: ["support-programmes"] });
  };

  return (
    <Tabs defaultValue="visits" className="w-full">
      <TabsList className="flex h-auto flex-wrap">
        <TabsTrigger value="visits">Quarterly visits</TabsTrigger>
        <TabsTrigger value="checkins">Student check-ins</TabsTrigger>
        <TabsTrigger value="prognosis">Prognosis</TabsTrigger>
        <TabsTrigger value="plan">Support plan</TabsTrigger>
        <TabsTrigger value="history">History</TabsTrigger>
      </TabsList>

      <TabsContent value="visits" className="mt-4 grid gap-4 lg:grid-cols-2">
        {(visits.data ?? []).map((v) => (
          <VisitCard key={v.id} visit={v} onSaved={refresh} />
        ))}
      </TabsContent>

      <TabsContent value="checkins" className="mt-4">
        <StudentCheckinsTab studentId={programme.student_id} />
      </TabsContent>


      <TabsContent value="prognosis" className="mt-4">
        <PrognosisTab
          programme={programme}
          studentName={studentName}
          visits={visits.data ?? []}
          onSaved={refresh}
        />
      </TabsContent>

      <TabsContent value="plan" className="mt-4">
        <PlanTab programme={programme} onSaved={refresh} />
      </TabsContent>

      <TabsContent value="history" className="mt-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Prognosis history</CardTitle>
            <CardDescription>How this student's outlook has moved over the year.</CardDescription>
          </CardHeader>
          <CardContent>
            {(history.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No saved assessments yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Term</TableHead>
                    <TableHead>Pass</TableHead>
                    <TableHead>Completion</TableHead>
                    <TableHead>Risk</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(history.data ?? []).map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>{a.assessed_on}</TableCell>
                      <TableCell>{a.term ?? "—"}</TableCell>
                      <TableCell>{pct(a.pass_probability)}</TableCell>
                      <TableCell>{pct(a.completion_probability)}</TableCell>
                      <TableCell>{a.risk_band ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}

/* ------------------------------------------------------------------ */

function Page() {
  const students = useStudents();
  const [selected, setSelected] = useState<string | null>(null);

  const programmes = useQuery({
    queryKey: ["support-programmes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_programmes")
        .select("*")
        .order("academic_year", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Programme[];
    },
  });

  const summary = useQuery({
    queryKey: ["support-summary"],
    queryFn: async () => {
      const [v, a] = await Promise.all([
        supabase.from("support_visits").select("id, status, mode, programme_id"),
        supabase
          .from("progression_assessments")
          .select("programme_id, risk_band, pass_probability, assessed_on")
          .order("assessed_on", { ascending: false }),
      ]);
      if (v.error) throw v.error;
      if (a.error) throw a.error;
      return {
        visits: (v.data ?? []) as Array<{ status: string; mode: string; programme_id: string }>,
        assessments: (a.data ?? []) as Array<{
          programme_id: string;
          risk_band: string | null;
          pass_probability: number | null;
        }>,
      };
    },
  });

  const rows = programmes.data ?? [];
  const nameFor = (id: string) => studentLabel((students.data ?? []).find((s) => s.id === id));

  const latestFor = (programmeId: string) =>
    summary.data?.assessments.find((a) => a.programme_id === programmeId);
  const visitsFor = (programmeId: string) =>
    (summary.data?.visits ?? []).filter((v) => v.programme_id === programmeId);

  const kpis = useMemo(() => {
    const all = summary.data?.visits ?? [];
    const completed = all.filter((v) => v.status === "completed");
    const atRisk = (summary.data?.assessments ?? []).filter(
      (a) => a.risk_band === "high" || a.risk_band === "critical",
    );
    const probs = (summary.data?.assessments ?? [])
      .map((a) => Number(a.pass_probability ?? 0))
      .filter(Boolean);
    return {
      students: rows.length,
      visits: `${completed.length}/${all.length}`,
      atRisk: new Set(atRisk.map((a) => a.programme_id)).size,
      avgPass: probs.length
        ? `${Math.round(probs.reduce((s, n) => s + n, 0) / probs.length)}%`
        : "—",
    };
  }, [summary.data, rows.length]);

  const active = rows.find((r) => r.id === selected) ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Grow-Link Thrive — student success programmes"
        description="Visit every funded student four times a year — twice in person, twice online — and use the progression prognosis to plan the support that lifts their results."
        actions={<NewProgrammeDialog onCreated={() => void programmes.refetch()} />}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Students supported", value: String(kpis.students), icon: Users },
          { label: "Visits completed", value: kpis.visits, icon: CalendarCheck },
          { label: "Students at risk", value: String(kpis.atRisk), icon: TrendingUp },
          { label: "Average pass outlook", value: kpis.avgPass, icon: GraduationCap },
        ].map((k) => (
          <Card key={k.label}>
            <CardContent className="flex items-center gap-3 pt-6">
              <k.icon className="h-5 w-5 text-primary" aria-hidden />
              <div>
                <p className="text-xs text-muted-foreground">{k.label}</p>
                <p className="font-serif text-2xl font-semibold">{k.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Programme roster</CardTitle>
          <CardDescription>
            Select a student to capture visits, run the prognosis, and manage their support plan.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {programmes.isLoading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading programmes…
            </p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No students enrolled yet. Use “Enrol a student” to start a programme.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Year</TableHead>
                  <TableHead>Qualification</TableHead>
                  <TableHead>Visits</TableHead>
                  <TableHead>Pass outlook</TableHead>
                  <TableHead>Risk</TableHead>
                  <TableHead className="text-right">Manage</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => {
                  const latest = latestFor(p.id);
                  const vs = visitsFor(p.id);
                  const band = (latest?.risk_band ?? "moderate") as keyof typeof RISK_LABEL;
                  return (
                    <TableRow key={p.id} data-state={selected === p.id ? "selected" : undefined}>
                      <TableCell className="font-medium">{nameFor(p.student_id)}</TableCell>
                      <TableCell>
                        {p.academic_year}
                        {p.year_of_study ? ` · Y${p.year_of_study}` : ""}
                      </TableCell>
                      <TableCell>{p.qualification ?? "—"}</TableCell>
                      <TableCell>
                        {vs.filter((v) => v.status === "completed").length}/{vs.length || 4}
                      </TableCell>
                      <TableCell>{pct(latest?.pass_probability)}</TableCell>
                      <TableCell>
                        {latest ? (
                          <Badge className={RISK_TONE[band]}>{RISK_LABEL[band]}</Badge>
                        ) : (
                          <span className="text-muted-foreground">Not assessed</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant={selected === p.id ? "secondary" : "ghost"}
                          size="sm"
                          onClick={() => setSelected(selected === p.id ? null : p.id)}
                        >
                          {selected === p.id ? "Close" : "Open"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {active && (
        <section
          aria-label={`Thrive programme for ${nameFor(active.student_id)}`}
          className="space-y-4"
        >
          <h2 className="font-serif text-xl font-semibold">
            {nameFor(active.student_id)} · {active.academic_year}
          </h2>
          <ProgrammeDetail programme={active} studentName={nameFor(active.student_id)} />
        </section>
      )}
    </div>
  );
}
