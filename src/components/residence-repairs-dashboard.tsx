import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Hammer,
  Loader2,
  School,
  Timer,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { OwnershipBadge } from "@/components/ownership-badge";
import { isOverdue, isResolved, type IssueRow } from "@/lib/residence-issue-stats";
import {
  COMPLETION_BANDS,
  COMPLETION_WINDOWS,
  REPAIR_GROUP_LABEL,
  assignmentAnalytics,
  repairActivity,
  campusIssueAsRepairJob,
  overdueJobs,
  repairFigures,
  repairsByGroup,
  repairsByResidence,
  type RepairJob,
  type CompletionWindow,
  type GroupRepairs,
  type RepairFigures,
  type RepairGroup,
  type RepairResidence,
  type ResidenceRepairRow,
} from "@/lib/repair-dashboard";

const db = supabase;

/** Read every permitted row, avoiding the Data API default page limit. */
async function readPages<T>(
  query: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const result: T[] = [];
  for (let start = 0; ; start += 500) {
    const page = await query(start, start + 499);
    if (page.error) throw page.error;
    result.push(...(page.data ?? []));
    if ((page.data?.length ?? 0) < 500) return result;
  }
}

/** Same ownership colours as the occupancy chart and badges; campus buildings get their own. */
const OWN_COLOR: Record<RepairGroup, string> = {
  private: "var(--chart-2)",
  university: "var(--primary)",
  campus: "var(--chart-4)",
};
const GROUP_ORDER: RepairGroup[] = ["private", "university", "campus"];

/** Ownership badge for residences; a separate badge for campus buildings. */
function GroupBadge({ group, className }: { group: RepairGroup; className?: string }) {
  if (group !== "campus") return <OwnershipBadge ownership={group} className={className} />;
  return (
    <Badge
      variant="outline"
      className={`gap-1 whitespace-nowrap border-chart-4/40 bg-chart-4/10 text-foreground ${className ?? ""}`}
    >
      <School className="h-3 w-3" aria-hidden />
      Campus building
    </Badge>
  );
}
const BAND_COLOR = ["var(--success)", "var(--chart-4)", "var(--warning)", "var(--destructive)"];
const label = (s: string) => s.replace(/_/g, " ");
const shortName = (s: string) => s.replace(/^\[Demo\]\s*/, "").trim();
const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-ZA") : "—");
const days = (v: number | null) => (v == null ? "—" : `${v} ${v === 1 ? "day" : "days"}`);

function downloadCsv(rows: ResidenceRepairRow[], windowDays: number) {
  const head = [
    "Residence / building",
    "Type",
    "Open jobs",
    "Overdue",
    "Urgent/high open",
    "Oldest open (days)",
    `Completed (last ${windowDays} days)`,
    "Avg days to complete",
    "Median days",
    "On time %",
  ];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const body = rows.map((r) =>
    [
      shortName(r.name),
      REPAIR_GROUP_LABEL[r.group],
      r.figures.open,
      r.figures.overdue,
      r.figures.urgentOpen,
      r.figures.oldestOpenDays ?? "",
      r.figures.completed,
      r.figures.avgCompletionDays ?? "",
      r.figures.medianCompletionDays ?? "",
      r.figures.onTimePct ?? "",
    ]
      .map(esc)
      .join(","),
  );
  const blob = new Blob([[head.join(","), ...body].join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = `repairs-by-residence-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Student Housing repairs dashboard: open jobs, completion times and overdue work for every
 * residence, private and university-owned side by side. Follows the portal's ownership filter.
 */
export function ResidenceRepairsDashboard({
  residences,
  scopeLabel,
  campusUniversityId,
}: {
  residences: RepairResidence[];
  scopeLabel: string;
  /** Set only for leaders with both Student Housing and Facilities access: adds the university's campus buildings. */
  campusUniversityId?: string | null;
}) {
  const ids = residences.map((r) => r.id);
  const [windowDays, setWindowDays] = useState<CompletionWindow>(90);
  const [source, setSource] = useState("all");
  const [open, setOpen] = useState<string | null>(null);

  const q = useQuery({
    enabled: ids.length > 0,
    queryKey: ["residence-repairs-dashboard", ids],
    queryFn: async () => {
      const since = new Date(Date.now() - 365 * 86400000).toISOString();
      const cols =
        "id, accommodation_id, status, priority, category, title, created_at, completed_at, due_at, provider_notes, assigned_at, assigned_provider_id, service_providers!maintenance_requests_assigned_provider_id_fkey(name)";
      type RawJob = IssueRow & {
        assigned_at: string | null;
        assigned_provider_id: string | null;
        service_providers: { name: string } | null;
      };
      const [recent, stillOpen] = await Promise.all([
        readPages<RawJob>((start, end) =>
          db
            .from("maintenance_requests")
            .select(cols)
            .in("accommodation_id", ids)
            .or(`created_at.gte.${since},completed_at.gte.${since},assigned_at.gte.${since}`)
            .order("id")
            .range(start, end),
        ),
        readPages<RawJob>((start, end) =>
          db
            .from("maintenance_requests")
            .select(cols)
            .in("accommodation_id", ids)
            .not("status", "in", "(completed,paid,cancelled)")
            .order("id")
            .range(start, end),
        ),
      ]);
      const byId = new Map<string, RepairJob>();
      for (const r of [...recent, ...stillOpen])
        byId.set(r.id, {
          ...r,
          assignment_key: r.assigned_provider_id ? `provider:${r.assigned_provider_id}` : null,
          assignment_label:
            r.service_providers?.name ??
            (r.assigned_provider_id ? "Assigned provider" : "Unassigned"),
        });
      return [...byId.values()];
    },
  });

  const campus = useQuery({
    enabled: !!campusUniversityId,
    queryKey: ["repairs-dashboard-campus", campusUniversityId],
    queryFn: async () => {
      if (!campusUniversityId) return { buildings: [], jobs: [] };
      type CampusRow = Parameters<typeof campusIssueAsRepairJob>[0];
      const [buildings, issues, teams] = await Promise.all([
        readPages<{ id: string; name: string }>((start, end) =>
          db
            .from("campus_facilities")
            .select("id, name")
            .eq("university_id", campusUniversityId)
            .order("id")
            .range(start, end),
        ),
        readPages<CampusRow>((start, end) =>
          db
            .from("campus_maintenance_issues")
            .select(
              "id, facility_id, zone_type, item_code, status, priority, created_at, resolved_at, cost, title, trade, team_id, assigned_to",
            )
            .eq("university_id", campusUniversityId)
            .order("id")
            .range(start, end),
        ),
        readPages<{ id: string; name: string }>((start, end) =>
          db
            .from("campus_maintenance_teams")
            .select("id, name")
            .eq("university_id", campusUniversityId)
            .order("id")
            .range(start, end),
        ),
      ]);
      const places: RepairResidence[] = buildings.map((f) => ({
        id: f.id,
        name: f.name,
        group: "campus",
      }));
      if (issues.some((i) => !i.facility_id))
        places.push({
          id: "campus-unassigned",
          name: "Campus — no building given",
          group: "campus",
        });
      const names = new Map(teams.map((t) => [t.id, t.name]));
      return {
        buildings: places,
        jobs: issues.map((i) =>
          campusIssueAsRepairJob(i, i.team_id ? names.get(i.team_id) : undefined),
        ),
      };
    },
  });

  const places = useMemo(
    () => [
      ...(source !== "campus" ? residences : []),
      ...(campusUniversityId && source !== "residences" ? (campus.data?.buildings ?? []) : []),
    ],
    [residences, campus.data, campusUniversityId, source],
  );
  const jobs = useMemo(
    () => [
      ...(source !== "campus" ? (q.data ?? []) : []),
      ...(campusUniversityId && source !== "residences" ? (campus.data?.jobs ?? []) : []),
    ],
    [q.data, campus.data, campusUniversityId, source],
  );
  const now = Date.now();
  const rows = useMemo(
    () => repairsByResidence(places, jobs, windowDays),
    [places, jobs, windowDays],
  );
  const groups = useMemo(
    () => repairsByGroup(places, jobs, windowDays),
    [places, jobs, windowDays],
  );
  const overdue = useMemo(() => overdueJobs(places, jobs), [places, jobs]);
  const assignments = useMemo(() => assignmentAnalytics(jobs, windowDays), [jobs, windowDays]);
  const activity = useMemo(() => repairActivity(jobs), [jobs]);
  const all = useMemo(() => repairFigures(jobs, windowDays), [jobs, windowDays]);

  if (places.length === 0 && !campus.isLoading)
    return (
      <p className="text-sm text-muted-foreground">No residences linked to this institution yet.</p>
    );
  if (q.isLoading || campus.isLoading)
    return (
      <div className="flex justify-center p-8">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  if (q.error || campus.error)
    return (
      <p className="text-sm text-destructive">
        Could not load repair jobs: {((q.error ?? campus.error) as Error).message}
      </p>
    );

  const shown = GROUP_ORDER.filter((o) => groups[o].residences > 0);
  const maxOpen = Math.max(1, ...rows.map((r) => r.figures.open));
  const maxDays = Math.max(1, ...rows.map((r) => r.figures.avgCompletionDays ?? 0));
  const openRow = rows.find((r) => r.id === open);
  const openJobs = jobs
    .filter((j) => j.accommodation_id === open && !isResolved(j))
    .sort(
      (a, b) =>
        Number(isOverdue(b, now)) - Number(isOverdue(a, now)) ||
        a.created_at.localeCompare(b.created_at),
    );

  return (
    <div className="space-y-4">
      <Card className="shadow-soft">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 pb-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-success">
              Repairs dashboard · {scopeLabel}
            </p>
            <CardTitle className="mt-1 text-lg">
              Open repair jobs, completion times and overdue work
            </CardTitle>
            <CardDescription>
              Outstanding jobs of every age · Completions in the last {windowDays} days
              {campusUniversityId ? " · Campus deadlines follow item repair targets" : ""}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {campusUniversityId && (
              <Select
                value={source}
                onValueChange={(v) => {
                  setSource(v);
                  setOpen(null);
                }}
              >
                <SelectTrigger className="w-60 max-w-full" aria-label="Repair buildings">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Residences + campus buildings</SelectItem>
                  <SelectItem value="residences">Student residences only</SelectItem>
                  <SelectItem value="campus">Campus buildings only</SelectItem>
                </SelectContent>
              </Select>
            )}
            <Select
              value={String(windowDays)}
              onValueChange={(v) => setWindowDays(Number(v) as CompletionWindow)}
            >
              <SelectTrigger className="w-60 max-w-full" aria-label="Completion period">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COMPLETION_WINDOWS.map((w) => (
                  <SelectItem key={w} value={String(w)}>
                    Completed in last {w} days
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" onClick={() => downloadCsv(rows, windowDays)}>
              <Download className="mr-1.5 h-4 w-4" />
              Download CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi
            icon={Hammer}
            label="Open repair jobs"
            value={String(all.open)}
            hint={`${all.urgentOpen} urgent or high priority`}
          />
          <Kpi
            icon={AlertTriangle}
            tone={all.overdue ? "bad" : "good"}
            label="Overdue"
            value={String(all.overdue)}
            hint={
              all.open
                ? `${Math.round((all.overdue / all.open) * 100)}% of open jobs`
                : "Nothing outstanding"
            }
          />
          <Kpi
            icon={Timer}
            label="Average time to complete"
            value={days(all.avgCompletionDays)}
            hint={`Median ${days(all.medianCompletionDays)} · ${all.completed} completed`}
          />
          <Kpi
            icon={CheckCircle2}
            tone={all.onTimePct == null ? undefined : all.onTimePct >= 80 ? "good" : "bad"}
            label="Completed on time"
            value={all.onTimePct == null ? "—" : `${all.onTimePct}%`}
            hint="Finished by the due date"
          />
        </CardContent>
      </Card>

      {shown.length > 1 && (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map((o) => (
            <GroupCard
              key={o}
              g={groups[o]}
              others={shown.filter((x) => x !== o).map((x) => groups[x])}
            />
          ))}
        </div>
      )}

      <Card className="min-w-0">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            Open and overdue jobs by residence and building
          </CardTitle>
          <CardDescription>
            Bars share one scale. Red is work past its due date. Select a residence to see its open
            jobs.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {shown.map((o) => (
            <div key={o} className="space-y-2">
              <GroupBadge group={o} />
              {rows
                .filter((r) => r.group === o)
                .map((r) => (
                  <Button
                    variant="ghost"
                    key={r.id}
                    type="button"
                    onClick={() => setOpen(open === r.id ? null : r.id)}
                    className={`grid h-auto w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 whitespace-normal rounded-lg px-2 py-2 text-left text-sm hover:bg-accent/40 sm:grid-cols-[minmax(0,14rem)_1fr_auto] ${open === r.id ? "bg-accent/50" : ""}`}
                  >
                    <span
                      className="min-w-0 break-words font-medium underline-offset-2 hover:underline"
                      title={r.name}
                    >
                      {shortName(r.name)}
                    </span>
                    <span
                      className="col-span-2 row-start-2 flex h-4 overflow-hidden rounded bg-muted sm:col-span-1 sm:row-auto"
                      aria-hidden
                    >
                      <span
                        style={{
                          width: `${(r.figures.openOnTrack / maxOpen) * 100}%`,
                          background: OWN_COLOR[o],
                        }}
                      />
                      <span
                        className="bg-destructive"
                        style={{ width: `${(r.figures.overdue / maxOpen) * 100}%` }}
                      />
                    </span>
                    <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                      <b className="text-foreground">{r.figures.open}</b> open
                      {r.figures.overdue > 0 && (
                        <>
                          {" "}
                          · <b className="text-destructive">{r.figures.overdue}</b> overdue
                        </>
                      )}
                    </span>
                  </Button>
                ))}
            </div>
          ))}
          <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
            {shown.map((o) => (
              <span key={o} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: OWN_COLOR[o] }} />
                On track — {REPAIR_GROUP_LABEL[o].toLowerCase()}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-destructive" />
              Overdue
            </span>
          </div>
        </CardContent>
      </Card>

      {openRow && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              {shortName(openRow.name)} <GroupBadge group={openRow.group} />
            </CardTitle>
            <CardDescription>
              {openRow.figures.open} open · {openRow.figures.overdue} overdue · oldest open job{" "}
              {days(openRow.figures.oldestOpenDays)} old
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {openJobs.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                No open repair jobs at this residence.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Job</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Reported</TableHead>
                    <TableHead>Due</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {openJobs.map((j) => (
                    <TableRow key={j.id}>
                      <TableCell className="font-medium">{j.title}</TableCell>
                      <TableCell className="capitalize">{label(j.category)}</TableCell>
                      <TableCell className="capitalize">{j.priority}</TableCell>
                      <TableCell>
                        {isOverdue(j, now) ? (
                          <Badge variant="destructive">{label(j.status)} · overdue</Badge>
                        ) : (
                          <Badge variant="secondary" className="capitalize">
                            {label(j.status)}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>{fmtDate(j.created_at)}</TableCell>
                      <TableCell>{fmtDate(j.due_at)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="min-w-0">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Completion times by residence and building</CardTitle>
          <CardDescription>
            Average days from report to completion for jobs finished in the last {windowDays} days,
            with how quickly they were done.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Residence / building</TableHead>
                <TableHead className="text-right">Completed</TableHead>
                <TableHead className="min-w-40">Average days</TableHead>
                <TableHead className="text-right">Median</TableHead>
                <TableHead className="text-right">On time</TableHead>
                <TableHead className="min-w-40">Speed mix</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...rows]
                .sort(
                  (a, b) =>
                    (b.figures.avgCompletionDays ?? -1) - (a.figures.avgCompletionDays ?? -1),
                )
                .map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <span className="font-medium">{shortName(r.name)}</span>
                        <GroupBadge group={r.group} className="w-fit" />
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.figures.completed}</TableCell>
                    <TableCell>
                      {r.figures.avgCompletionDays == null ? (
                        <span className="text-xs text-muted-foreground">No completed jobs</span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 rounded"
                            style={{
                              width: `${Math.max(4, (r.figures.avgCompletionDays / maxDays) * 100)}%`,
                              maxWidth: "8rem",
                              background: OWN_COLOR[r.group],
                            }}
                          />
                          <span className="tabular-nums">{r.figures.avgCompletionDays}</span>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.figures.medianCompletionDays ?? "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.figures.onTimePct == null ? (
                        "—"
                      ) : (
                        <span
                          className={r.figures.onTimePct < 80 ? "font-medium text-destructive" : ""}
                        >
                          {r.figures.onTimePct}%
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <BandBar f={r.figures} />
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
            {COMPLETION_BANDS.map((b, i) => (
              <span key={b.key} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: BAND_COLOR[i] }} />
                {b.label}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Repair requests and job completions</CardTitle>
          <CardDescription>Last six months · South Africa calendar dates</CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer
            config={{
              requests: { label: "Requests", color: "var(--primary)" },
              completions: { label: "Completions", color: "var(--chart-2)" },
              assignments: { label: "Dated provider assignments", color: "var(--chart-4)" },
            }}
            className="h-64 w-full"
          >
            <BarChart data={activity}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="month" tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} width={30} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Legend />
              <Bar dataKey="requests" fill="var(--color-requests)" radius={3} />
              <Bar dataKey="completions" fill="var(--color-completions)" radius={3} />
              <Bar dataKey="assignments" fill="var(--color-assignments)" radius={3} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>
      <Card className="min-w-0">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Technician, provider and team assignments</CardTitle>
          <CardDescription>
            Current allocation · Completed in last {windowDays} days. Campus assignment dates are
            not recorded; campus workload appears below.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Allocated to</TableHead>
                <TableHead className="text-right">Requests</TableHead>
                <TableHead className="text-right">Open</TableHead>
                <TableHead className="text-right">Overdue</TableHead>
                <TableHead className="text-right">Completed</TableHead>
                <TableHead className="text-right">Average days</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {assignments.length ? (
                assignments.map((a) => (
                  <TableRow key={a.key}>
                    <TableCell className="font-medium">{a.label}</TableCell>
                    <TableCell className="text-right">{a.requests}</TableCell>
                    <TableCell className="text-right">{a.open}</TableCell>
                    <TableCell className={`text-right ${a.overdue ? "text-destructive" : ""}`}>
                      {a.overdue}
                    </TableCell>
                    <TableCell className="text-right">{a.completed}</TableCell>
                    <TableCell className="text-right">{days(a.avgCompletionDays)}</TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground">
                    No repair requests recorded.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card className="min-w-0">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4 text-destructive" />
            Overdue work ({overdue.length})
          </CardTitle>
          <CardDescription>
            Every open job past its due date, longest overdue first.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {overdue.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No overdue repair jobs.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Job</TableHead>
                  <TableHead>Residence / building</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Due</TableHead>
                  <TableHead className="text-right">Days overdue</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {overdue.map((j) => (
                  <TableRow key={j.id}>
                    <TableCell className="font-medium">
                      {j.title}
                      <div className="text-xs capitalize text-muted-foreground">
                        {label(j.category)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <span>{shortName(j.residence)}</span>
                        <GroupBadge group={j.group} className="w-fit" />
                      </div>
                    </TableCell>
                    <TableCell className="capitalize">
                      {j.priority === "urgent" || j.priority === "high" ? (
                        <Badge variant="destructive" className="capitalize">
                          {j.priority}
                        </Badge>
                      ) : (
                        j.priority
                      )}
                    </TableCell>
                    <TableCell className="capitalize">{label(j.status)}</TableCell>
                    <TableCell>{fmtDate(j.due_at)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums text-destructive">
                      {j.daysOverdue}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function BandBar({ f }: { f: RepairFigures }) {
  if (!f.completed) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span
      className="flex h-3 w-full max-w-48 overflow-hidden rounded bg-muted"
      title={COMPLETION_BANDS.map((b) => `${b.label}: ${f.bands[b.key]}`).join(" · ")}
    >
      {COMPLETION_BANDS.map((b, i) => (
        <span
          key={b.key}
          style={{ width: `${(f.bands[b.key] / f.completed) * 100}%`, background: BAND_COLOR[i] }}
        />
      ))}
    </span>
  );
}

function GroupCard({ g, others }: { g: GroupRepairs; others: GroupRepairs[] }) {
  const f = g.figures;
  /** Green when this group beats every other group shown on that measure. */
  const best = (pick: (x: GroupRepairs) => number | null, low: boolean) => {
    const a = pick(g);
    const rest = others.map(pick).filter((x): x is number => x != null);
    return a != null && rest.length > 0 && rest.every((b) => (low ? a < b : a > b));
  };
  const Item = ({ k, v, good }: { k: string; v: string; good?: boolean }) => (
    <div className="rounded-lg bg-muted/50 p-2.5">
      <div className="text-[11px] text-muted-foreground">{k}</div>
      <div className={`text-lg font-semibold tabular-nums ${good ? "text-success-ink" : ""}`}>
        {v}
      </div>
    </div>
  );
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <GroupBadge group={g.group} />
        <span className="text-xs text-muted-foreground">
          {g.residences}{" "}
          {g.group === "campus"
            ? g.residences === 1
              ? "building"
              : "buildings"
            : g.residences === 1
              ? "residence"
              : "residences"}
        </span>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Item k="Open jobs" v={String(f.open)} />
        <Item
          k="Overdue"
          v={`${f.overdue}${g.overdueSharePct != null ? ` (${g.overdueSharePct}%)` : ""}`}
          good={best((x) => x.overdueSharePct, true)}
        />
        <Item k="Oldest open" v={days(f.oldestOpenDays)} />
        <Item
          k="Avg to complete"
          v={days(f.avgCompletionDays)}
          good={best((x) => x.figures.avgCompletionDays, true)}
        />
        <Item k="Median" v={days(f.medianCompletionDays)} />
        <Item
          k="On time"
          v={f.onTimePct == null ? "—" : `${f.onTimePct}%`}
          good={best((x) => x.figures.onTimePct, false)}
        />
      </CardContent>
    </Card>
  );
}

function Kpi({
  icon: Icon,
  label: l,
  value,
  hint,
  tone,
}: {
  icon: typeof Hammer;
  label: string;
  value: string;
  hint: string;
  tone?: "good" | "bad" | undefined;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon
          className={`h-4 w-4 ${tone === "bad" ? "text-destructive" : tone === "good" ? "text-success-ink" : "text-primary"}`}
        />
        {l}
      </div>
      <div
        className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "bad" ? "text-destructive" : ""}`}
      >
        {value}
      </div>
      <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
    </div>
  );
}
