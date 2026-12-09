import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ShieldAlert,
  Users,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { downloadCSV, downloadPDF, type ExportCol } from "@/lib/table-export";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/thrive-reports")({
  head: () => ({
    meta: [
      { title: "Thrive monthly sponsor reports | Grow-Link" },
      {
        name: "description",
        content:
          "Sponsor-ready monthly reporting on Grow-Link Thrive risk alerts, follow-up completion and student outcomes, broken down by funder and campus.",
      },
      { property: "og:title", content: "Thrive monthly sponsor reports | Grow-Link" },
      {
        property: "og:description",
        content:
          "Monthly Thrive risk alert, follow-up and outcome reporting per funder and campus.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ThriveReportsPage,
});

const pct = (n: number) => `${(Number.isFinite(n) ? n : 0).toFixed(1)}%`;
const num = (n: number) => Number(n || 0).toLocaleString("en-ZA");
const money = (n: number) =>
  `R ${Number(n || 0).toLocaleString("en-ZA", { maximumFractionDigits: 0 })}`;

const monthLabel = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-ZA", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
};

const monthRange = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  const start = new Date(Date.UTC(y || 1970, (m || 1) - 1, 1));
  const end = new Date(Date.UTC(y || 1970, m || 1, 1));
  return { start, end };
};

const currentMonth = () => new Date().toISOString().slice(0, 7);

type AlertRow = {
  id: string;
  programme_id: string;
  band: string | null;
  status: string;
  required_followups: number | null;
  respond_by: string | null;
  escalated: boolean | null;
  created_at: string;
  closed_at: string | null;
  support_programmes: {
    id: string;
    academic_year: number | null;
    support_officer: string | null;
    student_id: string;
    students: {
      first_name: string | null;
      last_name: string | null;
      campus_id: string | null;
      campuses: { name: string | null; institution: string | null } | null;
    } | null;
    bursaries: {
      id: string;
      total_amount: number | null;
      funder_id: string | null;
      funders: { name: string | null } | null;
    } | null;
  } | null;
};

type FollowupRow = { id: string; alert_id: string; occurred_on: string; created_at: string };
type CheckinRow = {
  id: string;
  programme_id: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  attendance_pct: number | null;
  wellbeing_rating: number | null;
};
type InterventionRow = { id: string; programme_id: string; status: string; updated_at: string };

/** One reporting line: either a funder or a campus grouping. */
type GroupStats = {
  key: string;
  name: string;
  detail: string;
  students: Set<string>;
  opened: number;
  red: number;
  amber: number;
  green: number;
  closed: number;
  openAtEnd: number;
  overdue: number;
  escalated: number;
  followups: number;
  requiredFollowups: number;
  compliantAlerts: number;
  closeDays: number[];
  checkins: number;
  checkinsReviewed: number;
  attendance: number[];
  wellbeing: number[];
  interventionsDone: number;
  funding: number;
};

const emptyGroup = (key: string, name: string, detail: string): GroupStats => ({
  key,
  name,
  detail,
  students: new Set(),
  opened: 0,
  red: 0,
  amber: 0,
  green: 0,
  closed: 0,
  openAtEnd: 0,
  overdue: 0,
  escalated: 0,
  followups: 0,
  requiredFollowups: 0,
  compliantAlerts: 0,
  closeDays: [],
  checkins: 0,
  checkinsReviewed: 0,
  attendance: [],
  wellbeing: [],
  interventionsDone: 0,
  funding: 0,
});

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function useThriveReportData(month: string) {
  const { start, end } = monthRange(month);

  const alerts = useQuery({
    queryKey: ["thrive-report", "alerts", month],
    queryFn: async (): Promise<AlertRow[]> => {
      const { data, error } = await supabase
        .from("thrive_risk_alerts")
        .select(
          "id, programme_id, band, status, required_followups, respond_by, escalated, created_at, closed_at, support_programmes(id, academic_year, support_officer, student_id, students(first_name, last_name, campus_id, campuses(name, institution)), bursaries(id, total_amount, funder_id, funders(name)))",
        )
        .lt("created_at", end.toISOString())
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as AlertRow[];
    },
  });

  const followups = useQuery({
    queryKey: ["thrive-report", "followups", month],
    queryFn: async (): Promise<FollowupRow[]> => {
      const { data, error } = await supabase
        .from("thrive_alert_followups")
        .select("id, alert_id, occurred_on, created_at")
        .lt("created_at", end.toISOString());
      if (error) throw error;
      return (data ?? []) as FollowupRow[];
    },
  });

  const checkins = useQuery({
    queryKey: ["thrive-report", "checkins", month],
    queryFn: async (): Promise<CheckinRow[]> => {
      const { data, error } = await supabase
        .from("thrive_student_checkins")
        .select("id, programme_id, submitted_at, reviewed_at, attendance_pct, wellbeing_rating")
        .gte("submitted_at", start.toISOString())
        .lt("submitted_at", end.toISOString());
      if (error) throw error;
      return (data ?? []) as CheckinRow[];
    },
  });

  const interventions = useQuery({
    queryKey: ["thrive-report", "interventions", month],
    queryFn: async (): Promise<InterventionRow[]> => {
      const { data, error } = await supabase
        .from("support_interventions")
        .select("id, programme_id, status, updated_at")
        .gte("updated_at", start.toISOString())
        .lt("updated_at", end.toISOString());
      if (error) throw error;
      return (data ?? []) as InterventionRow[];
    },
  });

  return { alerts, followups, checkins, interventions };
}

function ThriveReportsPage() {
  const [month, setMonth] = useState(currentMonth());
  const [funderFilter, setFunderFilter] = useState("all");
  const [campusFilter, setCampusFilter] = useState("all");

  const { alerts, followups, checkins, interventions } = useThriveReportData(month);
  const loading =
    alerts.isLoading || followups.isLoading || checkins.isLoading || interventions.isLoading;
  const failure = alerts.error || followups.error || checkins.error || interventions.error;

  const report = useMemo(() => {
    const { start, end } = monthRange(month);
    const alertRows = alerts.data ?? [];
    const followRows = followups.data ?? [];
    const checkinRows = checkins.data ?? [];
    const interventionRows = interventions.data ?? [];

    // Follow-ups indexed by alert, split into "logged during the month" and "total to date".
    const followupsInMonth = new Map<string, number>();
    const followupsToDate = new Map<string, number>();
    for (const f of followRows) {
      const at = new Date(f.created_at);
      followupsToDate.set(f.alert_id, (followupsToDate.get(f.alert_id) ?? 0) + 1);
      if (at >= start && at < end) {
        followupsInMonth.set(f.alert_id, (followupsInMonth.get(f.alert_id) ?? 0) + 1);
      }
    }

    const funderOptions = new Map<string, string>();
    const campusOptions = new Map<string, string>();
    const byFunder = new Map<string, GroupStats>();
    const byCampus = new Map<string, GroupStats>();
    const programmeGroups = new Map<string, { funder: string; campus: string }>();

    const bursarySeen = new Set<string>();

    for (const a of alertRows) {
      const prog = a.support_programmes;
      const funderId = prog?.bursaries?.funder_id ?? "unfunded";
      const funderName = prog?.bursaries?.funders?.name ?? "No linked funder";
      const campusId = prog?.students?.campus_id ?? "no-campus";
      const campusName = prog?.students?.campuses?.name ?? "No campus recorded";
      const institution = prog?.students?.campuses?.institution ?? "Institution not recorded";

      funderOptions.set(funderId, funderName);
      campusOptions.set(campusId, campusName);
      if (prog?.id) programmeGroups.set(prog.id, { funder: funderId, campus: campusId });

      if (funderFilter !== "all" && funderId !== funderFilter) continue;
      if (campusFilter !== "all" && campusId !== campusFilter) continue;

      if (!byFunder.has(funderId)) {
        byFunder.set(funderId, emptyGroup(funderId, funderName, "Sponsor / bursary funder"));
      }
      if (!byCampus.has(campusId)) {
        byCampus.set(campusId, emptyGroup(campusId, campusName, institution));
      }
      const groups = [byFunder.get(funderId)!, byCampus.get(campusId)!];

      const created = new Date(a.created_at);
      const closedAt = a.closed_at ? new Date(a.closed_at) : null;
      const openedThisMonth = created >= start && created < end;
      const closedThisMonth = !!closedAt && closedAt >= start && closedAt < end;
      const openAtEnd = !closedAt || closedAt >= end;
      const respondBy = a.respond_by ? new Date(`${a.respond_by}T23:59:59Z`) : null;
      const required = a.required_followups ?? 0;
      const logged = followupsToDate.get(a.id) ?? 0;

      const bursaryId = prog?.bursaries?.id;
      const bursaryAmount = Number(prog?.bursaries?.total_amount ?? 0);

      for (const g of groups) {
        if (prog?.student_id) g.students.add(prog.student_id);
        g.followups += followupsInMonth.get(a.id) ?? 0;

        if (openedThisMonth) {
          g.opened += 1;
          if (a.band === "red") g.red += 1;
          else if (a.band === "amber") g.amber += 1;
          else g.green += 1;
          g.requiredFollowups += required;
          if (logged >= required) g.compliantAlerts += 1;
        }
        if (closedThisMonth) {
          g.closed += 1;
          g.closeDays.push(Math.max(0, (closedAt!.getTime() - created.getTime()) / 86_400_000));
        }
        if (openAtEnd) {
          g.openAtEnd += 1;
          if (respondBy && respondBy < end) g.overdue += 1;
        }
        if (a.escalated) g.escalated += 1;

        const bkey = `${g.key}:${bursaryId ?? ""}`;
        if (bursaryId && !bursarySeen.has(bkey)) {
          bursarySeen.add(bkey);
          g.funding += bursaryAmount;
        }
      }
    }

    for (const c of checkinRows) {
      const g = c.programme_id ? programmeGroups.get(c.programme_id) : undefined;
      if (!g) continue;
      for (const target of [byFunder.get(g.funder), byCampus.get(g.campus)]) {
        if (!target) continue;
        target.checkins += 1;
        if (c.reviewed_at) target.checkinsReviewed += 1;
        if (c.attendance_pct != null) target.attendance.push(Number(c.attendance_pct));
        if (c.wellbeing_rating != null) target.wellbeing.push(Number(c.wellbeing_rating));
      }
    }

    for (const i of interventionRows) {
      if (i.status !== "completed" && i.status !== "done") continue;
      const g = programmeGroups.get(i.programme_id);
      if (!g) continue;
      const funderStats = byFunder.get(g.funder);
      if (funderStats) funderStats.interventionsDone += 1;
      const campusStats = byCampus.get(g.campus);
      if (campusStats) campusStats.interventionsDone += 1;
    }

    const sortRows = (rows: GroupStats[]) =>
      rows.sort((a, b) => b.opened - a.opened || a.name.localeCompare(b.name));

    const funders = sortRows([...byFunder.values()]);
    const campuses = sortRows([...byCampus.values()]);

    const totals = emptyGroup("all", "All sponsors", "Portfolio total");
    for (const g of funders) {
      g.students.forEach((s) => totals.students.add(s));
      totals.opened += g.opened;
      totals.red += g.red;
      totals.amber += g.amber;
      totals.green += g.green;
      totals.closed += g.closed;
      totals.openAtEnd += g.openAtEnd;
      totals.overdue += g.overdue;
      totals.escalated += g.escalated;
      totals.followups += g.followups;
      totals.requiredFollowups += g.requiredFollowups;
      totals.compliantAlerts += g.compliantAlerts;
      totals.closeDays.push(...g.closeDays);
      totals.checkins += g.checkins;
      totals.checkinsReviewed += g.checkinsReviewed;
      totals.attendance.push(...g.attendance);
      totals.wellbeing.push(...g.wellbeing);
      totals.interventionsDone += g.interventionsDone;
      totals.funding += g.funding;
    }

    return {
      funders,
      campuses,
      totals,
      funderOptions: [...funderOptions.entries()].sort((a, b) => a[1].localeCompare(b[1])),
      campusOptions: [...campusOptions.entries()].sort((a, b) => a[1].localeCompare(b[1])),
    };
  }, [
    alerts.data,
    followups.data,
    checkins.data,
    interventions.data,
    month,
    funderFilter,
    campusFilter,
  ]);

  const completion = (g: GroupStats) => (g.opened ? (g.compliantAlerts / g.opened) * 100 : 0);
  const closureRate = (g: GroupStats) => (g.opened ? (g.closed / g.opened) * 100 : 0);

  const cols: ExportCol<GroupStats>[] = [
    { header: "Group", value: (r) => r.name },
    { header: "Detail", value: (r) => r.detail },
    { header: "Students", value: (r) => r.students.size },
    { header: "Alerts opened", value: (r) => r.opened },
    { header: "Red", value: (r) => r.red },
    { header: "Amber", value: (r) => r.amber },
    { header: "Green", value: (r) => r.green },
    { header: "Closed", value: (r) => r.closed },
    { header: "Open at month end", value: (r) => r.openAtEnd },
    { header: "Overdue", value: (r) => r.overdue },
    { header: "Follow-ups logged", value: (r) => r.followups },
    { header: "Follow-up completion", value: (r) => pct(completion(r)) },
    { header: "Avg days to close", value: (r) => avg(r.closeDays).toFixed(1) },
    { header: "Check-ins", value: (r) => `${r.checkinsReviewed}/${r.checkins} reviewed` },
    { header: "Avg attendance", value: (r) => pct(avg(r.attendance)) },
    { header: "Avg wellbeing (1-5)", value: (r) => avg(r.wellbeing).toFixed(1) },
    { header: "Interventions completed", value: (r) => r.interventionsDone },
    { header: "Bursary value", value: (r) => money(r.funding) },
  ];

  const kpis = [
    {
      label: "Alerts opened",
      value: num(report.totals.opened),
      hint: `${report.totals.red} red · ${report.totals.amber} amber`,
    },
    {
      label: "Closed in month",
      value: num(report.totals.closed),
      hint: pct(closureRate(report.totals)) + " of opened",
    },
    {
      label: "Follow-up completion",
      value: pct(completion(report.totals)),
      hint: `${num(report.totals.followups)} follow-ups logged`,
    },
    {
      label: "Open at month end",
      value: num(report.totals.openAtEnd),
      hint: `${report.totals.overdue} past deadline`,
    },
    {
      label: "Students supported",
      value: num(report.totals.students.size),
      hint: `${num(report.totals.checkins)} check-ins`,
    },
  ];

  const exportRows = (scope: "funder" | "campus") =>
    scope === "funder" ? report.funders : report.campuses;

  const exportCsv = (scope: "funder" | "campus") => {
    const rows = exportRows(scope);
    if (!rows.length) return toast.error("Nothing to export for this month yet.");
    downloadCSV(`thrive-sponsor-report-${month}-by-${scope}`, rows, cols);
  };

  const exportPdf = async (scope: "funder" | "campus") => {
    const rows = exportRows(scope);
    if (!rows.length) return toast.error("Nothing to export for this month yet.");
    try {
      await downloadPDF(
        `thrive-sponsor-report-${month}-by-${scope}`,
        `Grow-Link Thrive — monthly sponsor report (${scope === "funder" ? "by funder" : "by campus"})`,
        rows,
        cols,
        {
          subtitle: `${monthLabel(month)} · risk alerts, follow-up completion and student outcomes`,
          kpis,
          notes: {
            title: "How to read this report",
            body: "Alerts opened counts risk alerts raised during the reporting month. Follow-up completion is the share of those alerts with at least the required number of documented follow-ups. Open at month end and overdue reflect the position on the last day of the month. Outcomes cover quarterly student check-ins submitted and reviewed, and support interventions completed in the month.",
          },
        },
      );
      toast.success("Sponsor report downloaded.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not build the PDF.");
    }
  };

  const renderTable = (rows: GroupStats[], scopeLabel: string) => (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{scopeLabel}</TableHead>
            <TableHead className="text-right">Students</TableHead>
            <TableHead className="text-right">Opened</TableHead>
            <TableHead>Bands</TableHead>
            <TableHead className="text-right">Closed</TableHead>
            <TableHead className="text-right">Open / overdue</TableHead>
            <TableHead className="text-right">Follow-ups</TableHead>
            <TableHead className="text-right">Completion</TableHead>
            <TableHead className="text-right">Avg close (days)</TableHead>
            <TableHead className="text-right">Check-ins reviewed</TableHead>
            <TableHead className="text-right">Interventions done</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={11} className="text-center text-sm text-muted-foreground">
                No Thrive activity recorded for {monthLabel(month)} with the current filters.
              </TableCell>
            </TableRow>
          ) : (
            rows.map((r) => (
              <TableRow key={r.key}>
                <TableCell>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-muted-foreground">{r.detail}</div>
                </TableCell>
                <TableCell className="text-right">{num(r.students.size)}</TableCell>
                <TableCell className="text-right font-medium">{num(r.opened)}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    <Badge variant="destructive">{r.red} red</Badge>
                    <Badge variant="secondary">{r.amber} amber</Badge>
                    <Badge variant="outline">{r.green} green</Badge>
                  </div>
                </TableCell>
                <TableCell className="text-right">{num(r.closed)}</TableCell>
                <TableCell className="text-right">
                  {num(r.openAtEnd)}
                  {r.overdue > 0 ? (
                    <span className="ml-1 text-xs text-destructive">({r.overdue} late)</span>
                  ) : null}
                </TableCell>
                <TableCell className="text-right">{num(r.followups)}</TableCell>
                <TableCell className="text-right">{pct(completion(r))}</TableCell>
                <TableCell className="text-right">
                  {r.closeDays.length ? avg(r.closeDays).toFixed(1) : "—"}
                </TableCell>
                <TableCell className="text-right">
                  {r.checkins ? `${r.checkinsReviewed}/${r.checkins}` : "—"}
                </TableCell>
                <TableCell className="text-right">{num(r.interventionsDone)}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Thrive monthly sponsor reports"
        description="Sponsor-ready summaries of risk alerts, follow-up completion and student outcomes for each funder and campus."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Reporting period</CardTitle>
          <CardDescription>
            Pick the month and narrow the report to a single sponsor or campus before exporting.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="report-month">Month</Label>
            <Input
              id="report-month"
              type="month"
              value={month}
              max={currentMonth()}
              onChange={(e) => setMonth(e.target.value || currentMonth())}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="report-funder">Funder</Label>
            <Select value={funderFilter} onValueChange={setFunderFilter}>
              <SelectTrigger id="report-funder">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All funders</SelectItem>
                {report.funderOptions.map(([id, name]) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="report-campus">Campus</Label>
            <Select value={campusFilter} onValueChange={setCampusFilter}>
              <SelectTrigger id="report-campus">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All campuses</SelectItem>
                {report.campusOptions.map(([id, name]) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end">
            <p className="text-sm text-muted-foreground">
              <CalendarDays className="mr-1 inline h-4 w-4" aria-hidden="true" />
              Reporting on {monthLabel(month)}
            </p>
          </div>
        </CardContent>
      </Card>

      {failure ? (
        <Card>
          <CardContent className="p-6 text-sm text-destructive">
            Could not load Thrive reporting data: {(failure as Error).message}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {loading
          ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24" />)
          : kpis.map((k) => (
              <Card key={k.label}>
                <CardHeader className="pb-2">
                  <CardDescription>{k.label}</CardDescription>
                  <CardTitle className="text-2xl">{k.value}</CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-muted-foreground">{k.hint}</CardContent>
              </Card>
            ))}
      </div>

      <Tabs defaultValue="funder">
        <TabsList className="flex-wrap">
          <TabsTrigger value="funder">
            <Users className="mr-2 h-4 w-4" aria-hidden="true" />
            By funder
          </TabsTrigger>
          <TabsTrigger value="campus">
            <Building2 className="mr-2 h-4 w-4" aria-hidden="true" />
            By campus
          </TabsTrigger>
        </TabsList>

        {(["funder", "campus"] as const).map((scope) => (
          <TabsContent key={scope} value={scope} className="mt-4">
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base">
                    {scope === "funder" ? "Sponsor summary" : "Campus summary"} —{" "}
                    {monthLabel(month)}
                  </CardTitle>
                  <CardDescription>
                    {scope === "funder"
                      ? "One reporting line per bursary funder, ready to send with the monthly sponsor pack."
                      : "Campus-level view for institution partners and student affairs teams."}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => exportCsv(scope)}>
                    <FileSpreadsheet className="mr-2 h-4 w-4" aria-hidden="true" />
                    CSV
                  </Button>
                  <Button size="sm" onClick={() => exportPdf(scope)}>
                    <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                    Sponsor PDF
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <Skeleton className="h-48" />
                ) : (
                  renderTable(
                    scope === "funder" ? report.funders : report.campuses,
                    scope === "funder" ? "Funder" : "Campus",
                  )
                )}
              </CardContent>
            </Card>
          </TabsContent>
        ))}
      </Tabs>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">What sponsors see</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm text-muted-foreground sm:grid-cols-3">
          <p>
            <ShieldAlert className="mr-1 inline h-4 w-4" aria-hidden="true" />
            Risk alerts raised in the month, split into red, amber and green bands with the position
            at month end.
          </p>
          <p>
            <CheckCircle2 className="mr-1 inline h-4 w-4" aria-hidden="true" />
            Follow-up completion: the share of alerts with at least the required documented
            follow-ups, plus average days to close.
          </p>
          <p>
            <Users className="mr-1 inline h-4 w-4" aria-hidden="true" />
            Outcomes: quarterly check-ins submitted and reviewed, attendance and wellbeing averages,
            and interventions completed.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
