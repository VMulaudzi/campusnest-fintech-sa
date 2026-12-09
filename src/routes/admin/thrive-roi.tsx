import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  Briefcase,
  Download,
  GraduationCap,
  Rocket,
  TrendingUp,
  Wallet,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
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
import { saveBlob } from "@/lib/download";

export const Route = createFileRoute("/admin/thrive-roi")({
  head: () => ({
    meta: [
      { title: "Thrive ROI — academic success & Nexus outcomes | Grow-Link" },
      {
        name: "description",
        content:
          "Return on investment for bursary funding: academic success rates from Grow-Link Thrive and employability or entrepreneurial outcomes from Grow-Link Nexus.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ThriveRoiPage,
});

const money = (n: number) =>
  `R ${Number(n || 0).toLocaleString("en-ZA", { maximumFractionDigits: 0 })}`;
const pct = (n: number) => `${(Number.isFinite(n) ? n : 0).toFixed(1)}%`;

// Nexus opportunity types split into the two outcome tracks funders care about.
const EMPLOYABILITY_TYPES = new Set([
  "job",
  "graduate_programme",
  "internship",
  "learnership",
  "vacation_work",
  "apprenticeship",
  "skills_programme",
  "work_placement",
  "part_time",
  "fellowship",
]);
const ENTREPRENEURIAL_TYPES = new Set(["entrepreneurship"]);
// Statuses that count as a realised outcome rather than an intention.
const OUTCOME_STATUSES = new Set(["offer"]);
const PROGRESS_STATUSES = new Set(["applied", "interview", "offer"]);

type BursaryRow = {
  id: string;
  academic_year: number;
  total_amount: number;
  status: string;
  student_id: string;
  funder_id: string;
  funders: { name: string } | null;
};

type DisbursementRow = {
  bursary_id: string;
  student_id: string;
  amount: number;
  status: string;
};

type ProgrammeRow = {
  id: string;
  student_id: string;
  bursary_id: string | null;
  academic_year: number;
  status: string;
  students: { first_name: string; last_name: string; user_id: string | null } | null;
};

type AssessmentRow = {
  id: string;
  programme_id: string;
  assessed_on: string;
  credits_attempted: number | null;
  credits_passed: number | null;
  average_mark: number | null;
  pass_probability: number | null;
  completion_probability: number | null;
  risk_band: string | null;
};

type NexusRow = {
  id: string;
  user_id: string;
  status: string;
  opportunities: { type: string; title: string; provider_org: string | null } | null;
};

function useRoiData() {
  const bursaries = useQuery({
    queryKey: ["thrive-roi", "bursaries"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bursaries")
        .select("id,academic_year,total_amount,status,student_id,funder_id,funders(name)");
      if (error) throw error;
      return (data ?? []) as unknown as BursaryRow[];
    },
  });

  const disbursements = useQuery({
    queryKey: ["thrive-roi", "disbursements"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("disbursements")
        .select("bursary_id,student_id,amount,status");
      if (error) throw error;
      return (data ?? []) as unknown as DisbursementRow[];
    },
  });

  const programmes = useQuery({
    queryKey: ["thrive-roi", "programmes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_programmes")
        .select(
          "id,student_id,bursary_id,academic_year,status,students(first_name,last_name,user_id)",
        );
      if (error) throw error;
      return (data ?? []) as unknown as ProgrammeRow[];
    },
  });

  const assessments = useQuery({
    queryKey: ["thrive-roi", "assessments"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("progression_assessments")
        .select(
          "id,programme_id,assessed_on,credits_attempted,credits_passed,average_mark,pass_probability,completion_probability,risk_band",
        )
        .order("assessed_on", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as AssessmentRow[];
    },
  });

  const nexus = useQuery({
    queryKey: ["thrive-roi", "nexus-applications"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("opportunity_applications")
        .select("id,user_id,status,opportunities(type,title,provider_org)");
      // Nexus outcomes are only readable by platform admins and finance; degrade quietly.
      if (error) return [] as NexusRow[];
      return (data ?? []) as unknown as NexusRow[];
    },
  });

  return { bursaries, disbursements, programmes, assessments, nexus };
}

function ThriveRoiPage() {
  const { bursaries, disbursements, programmes, assessments, nexus } = useRoiData();
  const [year, setYear] = useState("all");
  const [funder, setFunder] = useState("all");

  const loading =
    bursaries.isLoading || disbursements.isLoading || programmes.isLoading || assessments.isLoading;

  const years = useMemo(() => {
    const set = new Set<number>();
    for (const b of bursaries.data ?? []) set.add(b.academic_year);
    return [...set].sort((a, b) => b - a);
  }, [bursaries.data]);

  const funders = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of bursaries.data ?? []) map.set(b.funder_id, b.funders?.name ?? "Funder");
    return [...map].map(([id, name]) => ({ id, name }));
  }, [bursaries.data]);

  const model = useMemo(() => {
    const allBursaries = bursaries.data ?? [];
    const scoped = allBursaries.filter(
      (b) =>
        (year === "all" || String(b.academic_year) === year) &&
        (funder === "all" || b.funder_id === funder),
    );
    const bursaryIds = new Set(scoped.map((b) => b.id));
    const studentIds = new Set(scoped.map((b) => b.student_id));

    const committed = scoped.reduce((sum, b) => sum + Number(b.total_amount || 0), 0);
    const invested = (disbursements.data ?? [])
      .filter((d) => d.status === "paid" && bursaryIds.has(d.bursary_id))
      .reduce((sum, d) => sum + Number(d.amount || 0), 0);

    // Academic success — latest assessment per Thrive programme for funded students.
    const scopedProgrammes = (programmes.data ?? []).filter(
      (p) => studentIds.has(p.student_id) && (year === "all" || String(p.academic_year) === year),
    );
    const programmeById = new Map(scopedProgrammes.map((p) => [p.id, p]));
    const latest = new Map<string, AssessmentRow>();
    for (const a of assessments.data ?? []) {
      if (!programmeById.has(a.programme_id)) continue;
      if (!latest.has(a.programme_id)) latest.set(a.programme_id, a); // already date-sorted desc
    }
    const latestList = [...latest.values()];
    const creditsAttempted = latestList.reduce((s, a) => s + Number(a.credits_attempted || 0), 0);
    const creditsPassed = latestList.reduce((s, a) => s + Number(a.credits_passed || 0), 0);
    const academicSuccessRate = creditsAttempted > 0 ? (creditsPassed / creditsAttempted) * 100 : 0;
    const avgMark = latestList.length
      ? latestList.reduce((s, a) => s + Number(a.average_mark || 0), 0) / latestList.length
      : 0;
    const avgCompletion = latestList.length
      ? (latestList.reduce((s, a) => s + Number(a.completion_probability || 0), 0) /
          latestList.length) *
        100
      : 0;
    const riskBands = { green: 0, amber: 0, red: 0 } as Record<string, number>;
    for (const a of latestList) {
      const band = (a.risk_band ?? "").toLowerCase();
      if (band in riskBands) riskBands[band] = (riskBands[band] ?? 0) + 1;
    }

    // Nexus outcomes — employability vs entrepreneurial, for the same funded cohort.
    const userIds = new Set(
      scopedProgrammes.map((p) => p.students?.user_id).filter((v): v is string => Boolean(v)),
    );
    const scopedNexus = (nexus.data ?? []).filter((n) => userIds.has(n.user_id));
    const employedUsers = new Set<string>();
    const foundedUsers = new Set<string>();
    const engagedUsers = new Set<string>();
    let employabilityApplications = 0;
    let entrepreneurialApplications = 0;
    for (const n of scopedNexus) {
      const type = n.opportunities?.type ?? "";
      const employability = EMPLOYABILITY_TYPES.has(type);
      const entrepreneurial = ENTREPRENEURIAL_TYPES.has(type);
      if (employability) employabilityApplications += 1;
      if (entrepreneurial) entrepreneurialApplications += 1;
      if (PROGRESS_STATUSES.has(n.status)) engagedUsers.add(n.user_id);
      if (OUTCOME_STATUSES.has(n.status)) {
        if (employability) employedUsers.add(n.user_id);
        if (entrepreneurial) foundedUsers.add(n.user_id);
      }
    }
    const cohort = scopedProgrammes.length || studentIds.size;
    const outcomeUsers = new Set([...employedUsers, ...foundedUsers]);
    const employabilityRate = cohort > 0 ? (employedUsers.size / cohort) * 100 : 0;
    const entrepreneurialRate = cohort > 0 ? (foundedUsers.size / cohort) * 100 : 0;
    const transitionRate = cohort > 0 ? (outcomeUsers.size / cohort) * 100 : 0;

    const costPerStudent = cohort > 0 ? invested / cohort : 0;
    const costPerCredit = creditsPassed > 0 ? invested / creditsPassed : 0;
    const costPerOutcome = outcomeUsers.size > 0 ? invested / outcomeUsers.size : 0;
    // Blended ROI score: how much of the funded cohort both passes and transitions.
    const roiScore = (academicSuccessRate * 0.5 + transitionRate * 0.5) / 100;

    // Per-funder breakdown.
    const byFunder = new Map<
      string,
      {
        name: string;
        students: Set<string>;
        invested: number;
        passed: number;
        attempted: number;
        outcomes: number;
      }
    >();
    for (const b of scoped) {
      const key = b.funder_id;
      const row = byFunder.get(key) ?? {
        name: b.funders?.name ?? "Funder",
        students: new Set<string>(),
        invested: 0,
        passed: 0,
        attempted: 0,
        outcomes: 0,
      };
      row.students.add(b.student_id);
      byFunder.set(key, row);
    }
    const bursaryFunder = new Map(scoped.map((b) => [b.id, b.funder_id]));
    for (const d of disbursements.data ?? []) {
      if (d.status !== "paid") continue;
      const fid = bursaryFunder.get(d.bursary_id);
      if (!fid) continue;
      const row = byFunder.get(fid);
      if (row) row.invested += Number(d.amount || 0);
    }
    const studentFunder = new Map(scoped.map((b) => [b.student_id, b.funder_id]));
    for (const p of scopedProgrammes) {
      const fid = studentFunder.get(p.student_id);
      if (!fid) continue;
      const row = byFunder.get(fid);
      if (!row) continue;
      const a = latest.get(p.id);
      if (a) {
        row.attempted += Number(a.credits_attempted || 0);
        row.passed += Number(a.credits_passed || 0);
      }
      const uid = p.students?.user_id;
      if (uid && outcomeUsers.has(uid)) row.outcomes += 1;
    }

    return {
      committed,
      invested,
      cohort,
      academicSuccessRate,
      avgMark,
      avgCompletion,
      creditsPassed,
      creditsAttempted,
      riskBands,
      employabilityRate,
      entrepreneurialRate,
      transitionRate,
      employedCount: employedUsers.size,
      foundedCount: foundedUsers.size,
      engagedCount: engagedUsers.size,
      employabilityApplications,
      entrepreneurialApplications,
      costPerStudent,
      costPerCredit,
      costPerOutcome,
      roiScore,
      funderRows: [...byFunder.values()].map((r) => ({
        name: r.name,
        students: r.students.size,
        invested: r.invested,
        successRate: r.attempted > 0 ? (r.passed / r.attempted) * 100 : 0,
        outcomes: r.outcomes,
        costPerOutcome: r.outcomes > 0 ? r.invested / r.outcomes : 0,
      })),
    };
  }, [
    bursaries.data,
    disbursements.data,
    programmes.data,
    assessments.data,
    nexus.data,
    year,
    funder,
  ]);

  const exportCsv = () => {
    const lines = [
      ["Metric", "Value"],
      ["Academic year", year === "all" ? "All years" : year],
      ["Funded students in cohort", String(model.cohort)],
      ["Committed funding (R)", String(Math.round(model.committed))],
      ["Invested to date (R)", String(Math.round(model.invested))],
      ["Academic success rate (%)", model.academicSuccessRate.toFixed(1)],
      ["Average mark (%)", model.avgMark.toFixed(1)],
      ["Predicted completion (%)", model.avgCompletion.toFixed(1)],
      ["Employability outcomes", String(model.employedCount)],
      ["Entrepreneurial outcomes", String(model.foundedCount)],
      ["Transition rate (%)", model.transitionRate.toFixed(1)],
      ["Cost per funded student (R)", String(Math.round(model.costPerStudent))],
      ["Cost per credit passed (R)", String(Math.round(model.costPerCredit))],
      ["Cost per outcome (R)", String(Math.round(model.costPerOutcome))],
      [],
      [
        "Funder",
        "Students",
        "Invested (R)",
        "Academic success (%)",
        "Outcomes",
        "Cost per outcome (R)",
      ],
      ...model.funderRows.map((r) => [
        r.name,
        String(r.students),
        String(Math.round(r.invested)),
        r.successRate.toFixed(1),
        String(r.outcomes),
        String(Math.round(r.costPerOutcome)),
      ]),
    ];
    const csv = lines
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    saveBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `thrive-roi-${year}.csv`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Thrive ROI"
        description="Return on bursary investment measured by academic success and Nexus transitions into employment or entrepreneurship."
        actions={
          <Button variant="outline" onClick={exportCsv} className="gap-2">
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
          </Button>
        }
      />

      <div className="flex flex-wrap gap-3">
        <Select value={year} onValueChange={setYear}>
          <SelectTrigger className="w-[180px]" aria-label="Academic year">
            <SelectValue placeholder="Academic year" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All academic years</SelectItem>
            {years.map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={funder} onValueChange={setFunder}>
          <SelectTrigger className="w-[220px]" aria-label="Funder">
            <SelectValue placeholder="Funder" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All funders</SelectItem>
            {funders.map((f) => (
              <SelectItem key={f.id} value={f.id}>
                {f.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={Wallet}
              label="Invested to date"
              value={money(model.invested)}
              hint={`${money(model.committed)} committed · ${model.cohort} funded students`}
            />
            <StatCard
              icon={GraduationCap}
              label="Academic success rate"
              value={pct(model.academicSuccessRate)}
              hint={`${model.creditsPassed}/${model.creditsAttempted} credits passed · avg mark ${pct(model.avgMark)}`}
            />
            <StatCard
              icon={Briefcase}
              label="Employability outcomes"
              value={`${model.employedCount}`}
              hint={`${pct(model.employabilityRate)} of cohort · ${model.employabilityApplications} Nexus applications`}
            />
            <StatCard
              icon={Rocket}
              label="Entrepreneurial outcomes"
              value={`${model.foundedCount}`}
              hint={`${pct(model.entrepreneurialRate)} of cohort · ${model.entrepreneurialApplications} Nexus applications`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
                  Blended ROI score
                </CardTitle>
                <CardDescription>
                  Half academic success, half transition into work or venture.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-4xl font-semibold">{(model.roiScore * 100).toFixed(0)}</p>
                <Progress value={model.roiScore * 100} aria-label="Blended ROI score" />
                <p className="text-sm text-muted-foreground">
                  Predicted completion for the funded cohort is {pct(model.avgCompletion)}.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Cost efficiency</CardTitle>
                <CardDescription>What each unit of success costs the funder.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <Line label="Cost per funded student" value={money(model.costPerStudent)} />
                <Line label="Cost per credit passed" value={money(model.costPerCredit)} />
                <Line
                  label="Cost per employment or venture outcome"
                  value={money(model.costPerOutcome)}
                />
                <Line label="Students engaging Nexus" value={`${model.engagedCount}`} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Risk mix</CardTitle>
                <CardDescription>Latest Thrive assessment per funded student.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <Line
                  label={
                    <Badge className="border-0 bg-primary/10 text-primary">Green — on track</Badge>
                  }
                  value={`${model.riskBands["green"] ?? 0}`}
                />
                <Line
                  label={<Badge variant="secondary">Amber — watch</Badge>}
                  value={`${model.riskBands["amber"] ?? 0}`}
                />
                <Line
                  label={<Badge variant="destructive">Red — intervene</Badge>}
                  value={`${model.riskBands["red"] ?? 0}`}
                />
                <p className="text-muted-foreground">
                  Transition rate into employment or entrepreneurship: {pct(model.transitionRate)}.
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Award className="h-4 w-4 text-primary" aria-hidden="true" />
                Return by funder
              </CardTitle>
              <CardDescription>
                Investment against academic success and Nexus outcomes for each funding partner.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Funder</TableHead>
                    <TableHead className="text-right">Students</TableHead>
                    <TableHead className="text-right">Invested</TableHead>
                    <TableHead className="text-right">Academic success</TableHead>
                    <TableHead className="text-right">Outcomes</TableHead>
                    <TableHead className="text-right">Cost per outcome</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {model.funderRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center text-muted-foreground">
                        No bursary funding recorded for this selection yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    model.funderRows.map((r) => (
                      <TableRow key={r.name}>
                        <TableCell className="font-medium">{r.name}</TableCell>
                        <TableCell className="text-right">{r.students}</TableCell>
                        <TableCell className="text-right">{money(r.invested)}</TableCell>
                        <TableCell className="text-right">{pct(r.successRate)}</TableCell>
                        <TableCell className="text-right">{r.outcomes}</TableCell>
                        <TableCell className="text-right">
                          {r.outcomes > 0 ? money(r.costPerOutcome) : "—"}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Wallet;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-semibold">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function Line({ label, value }: { label: React.ReactNode; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
