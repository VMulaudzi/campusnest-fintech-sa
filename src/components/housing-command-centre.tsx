import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  BedDouble,
  CheckCircle2,
  Clock,
  Info,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Star,
  Wifi,
  Wrench,
  XCircle,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ResidenceThumb } from "@/components/residence-thumb";
import { ResidenceIssuesSheet } from "@/components/residence-issues-sheet";
import { useUniversityAccommodations } from "@/components/university-portal-extras";
import {
  WIFI_MIN_MBPS,
  monthlyTrend,
  residenceStats,
  type IssueRow,
  type SpeedRow,
} from "@/lib/residence-issue-stats";
import {
  OUTCOME_LABEL,
  outcomeCounts,
  residenceOutcomes,
  saToday,
  type OutcomeApp,
  type OutcomeKey,
} from "@/lib/accreditation-outcomes";
import {
  categoryBreakdown,
  housingDecisions,
  residenceRag,
  type DecisionTab,
  type Rag,
  type ResidenceHealth,
} from "@/lib/housing-compliance";
import {
  OWNERSHIP_LABEL,
  compareOwnership,
  filterByOwnership,
  type Ownership,
  type OwnershipFilter,
} from "@/lib/accommodation-ownership";
import { OwnershipBadge } from "@/components/ownership-badge";
import { OccupancyComparisonChart } from "@/components/occupancy-comparison-chart";

const db = supabase;

const OUTCOME_COLOR: Record<OutcomeKey, string> = {
  accredited: "var(--success-ink)",
  conditional: "var(--warning)",
  rejected: "var(--destructive)",
  expired: "var(--chart-3)",
  in_progress: "var(--muted-foreground)",
};
const RAG_DOT: Record<Rag, string> = {
  green: "bg-success-ink",
  amber: "bg-warning",
  red: "bg-destructive",
};
const RAG_LABEL: Record<Rag, string> = { green: "On track", amber: "Watch", red: "Act now" };

const trendConfig = {
  raised: { label: "Raised by students", color: "var(--chart-3)" },
  resolved: { label: "Resolved by providers", color: "var(--chart-2)" },
} satisfies ChartConfig;
const categoryConfig = {
  open: { label: "Outstanding", color: "var(--chart-3)" },
  resolved: { label: "Resolved", color: "var(--chart-2)" },
} satisfies ChartConfig;
const scoreConfig = {
  score: { label: "Accreditation score %", color: "var(--chart-1)" },
} satisfies ChartConfig;
const wifiConfig = {
  wifi: { label: "Average Mbps", color: "var(--chart-4)" },
} satisfies ChartConfig;
const mixConfig = Object.fromEntries(
  (Object.keys(OUTCOME_LABEL) as OutcomeKey[]).map((k) => [
    k,
    { label: OUTCOME_LABEL[k], color: OUTCOME_COLOR[k] },
  ]),
) satisfies ChartConfig;

/** Chart label: the residence's distinctive first word(s), short enough not to collide under a bar. */
const short = (s: string) => {
  const words = s
    .replace(/^\[Demo\]\s*/, "")
    .trim()
    .split(/\s+/);
  const t = words[0].length >= 5 || words.length === 1 ? words[0] : `${words[0]} ${words[1]}`;
  return t.length > 12 ? `${t.slice(0, 11)}…` : t;
};

type Props = {
  universityId: string;
  universityName: string | null;
  residences: { id: string; name: string; ownership?: Ownership }[];
  /** Private, university-owned or all — the dashboard follows it; the comparison always shows both. */
  ownershipFilter?: OwnershipFilter;
  onOpenTab: (tab: DecisionTab | "residences") => void;
};

type ResidenceBarDatum = { payload?: { id?: string; full?: string } };

/** Housing command centre: monitor every residence, see what needs enforcing and decide — first thing housing officials see. */
export function HousingCommandCentre({
  universityId,
  universityName,
  residences,
  ownershipFilter = "all",
  onOpenTab,
}: Props) {
  const ids = useMemo(() => residences.map((r) => r.id), [residences]);
  const occ = useUniversityAccommodations(universityId);
  const [openRes, setOpenRes] = useState<{ id: string; name: string } | null>(null);

  const q = useQuery({
    enabled: ids.length > 0,
    queryKey: ["housing-command-centre", ids],
    queryFn: async () => {
      const since = new Date(Date.now() - 200 * 86400000).toISOString();
      const [iss, sp, acc] = await Promise.all([
        db
          .from("maintenance_requests")
          .select(
            "id, accommodation_id, status, priority, category, title, created_at, completed_at, due_at, provider_notes",
          )
          .in("accommodation_id", ids)
          .gte("created_at", since)
          .limit(3000),
        db
          .from("internet_speed_tests")
          .select("accommodation_id, download_mbps, created_at")
          .in("accommodation_id", ids)
          .gte("created_at", new Date(Date.now() - 90 * 86400000).toISOString())
          .limit(5000),
        db
          .from("accreditation_applications")
          .select(
            "id, accommodation_id, status, pass_status, total_score, star_rating, decision_at, valid_until, updated_at, created_at, accommodations(name)",
          )
          .in("accommodation_id", ids),
      ]);
      if (iss.error) throw iss.error;
      if (acc.error) throw acc.error;
      return {
        issues: (iss.data ?? []) as IssueRow[],
        speeds: (sp.data ?? []) as SpeedRow[],
        apps: (acc.data ?? []) as OutcomeApp[],
      };
    },
  });

  const view = useMemo(() => {
    if (!q.data) return null;
    const today = saToday();
    const outcomes = residenceOutcomes(q.data.apps, today);
    const occById = new Map((occ.data ?? []).map((o) => [o.accommodation_id, o]));
    const allRows = residences.map((r) => {
      const s = residenceStats(
        q.data.issues.filter((i) => i.accommodation_id === r.id),
        q.data.speeds.filter((x) => x.accommodation_id === r.id),
      );
      const o = outcomes.find((x) => x.accommodationId === r.id) ?? null;
      const oc = occById.get(r.id);
      const health: ResidenceHealth = {
        id: r.id,
        name: r.name,
        outcome: o?.outcome ?? null,
        score: o?.score ?? null,
        validUntil: o?.validUntil ?? null,
        open: s.open,
        overdue: s.overdue,
        avgWifi: s.avgWifi,
        occupied: oc?.occupied ?? 0,
        certificatesMissing: o?.scoreCardRejects ?? false,
      };
      return {
        ...health,
        ownership: r.ownership ?? "private",
        stats: s,
        stars: o?.stars ?? null,
        beds: oc?.beds ?? 0,
        photos: oc?.photos ?? [],
        rag: residenceRag(health),
      };
    });
    const comparison = compareOwnership(
      allRows.map((r) => ({ ...r, avgFixDays: r.stats.avgFixDays })),
    );
    const rows = filterByOwnership(allRows, ownershipFilter);
    const rowIds = new Set(rows.map((r) => r.id));
    const issues = q.data.issues.filter((i) => rowIds.has(i.accommodation_id));
    const speeds = q.data.speeds.filter((x) => rowIds.has(x.accommodation_id));
    const ragOrder: Record<Rag, number> = { red: 0, amber: 1, green: 2 };
    rows.sort(
      (a, b) =>
        ragOrder[a.rag] - ragOrder[b.rag] || b.overdue - a.overdue || a.name.localeCompare(b.name),
    );

    const counts = outcomeCounts(rows.map((r) => ({ outcome: r.outcome ?? "in_progress" })));
    const all = residenceStats(issues, speeds);
    const beds = rows.reduce((s, r) => s + r.beds, 0);
    const occupied = rows.reduce((s, r) => s + r.occupied, 0);
    const accreditedBeds = rows
      .filter((r) => r.outcome === "accredited" || r.outcome === "conditional")
      .reduce((s, r) => s + r.beds, 0);
    // Only decided accreditations count — an undecided draft's 0% would drag the average down.
    const scored = rows.filter(
      (r) => r.score != null && r.outcome != null && r.outcome !== "in_progress",
    );
    const avgScore = scored.length
      ? Math.round(scored.reduce((s, r) => s + (r.score ?? 0), 0) / scored.length)
      : null;
    const wifiRows = rows.filter((r) => r.avgWifi != null);
    const wifiLow = wifiRows.filter((r) => (r.avgWifi ?? 0) < WIFI_MIN_MBPS).length;
    return {
      rows,
      counts,
      all,
      beds,
      occupied,
      accreditedBeds,
      avgScore,
      wifiLow,
      wifiRows,
      comparison,
      hasBoth: comparison.private.residences > 0 && comparison.university.residences > 0,
      decisions: housingDecisions(rows, today),
      trend: monthlyTrend(issues),
      categories: categoryBreakdown(issues).slice(0, 7),
      mix: (Object.keys(OUTCOME_LABEL) as OutcomeKey[])
        .map((k) => ({ key: k, name: OUTCOME_LABEL[k], value: counts[k] }))
        .filter((d) => d.value > 0),
    };
  }, [q.data, occ.data, residences, ownershipFilter]);

  if (ids.length === 0) return null;
  if (q.isLoading || occ.isLoading || !view) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-48 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (q.error)
    return (
      <p className="text-sm text-destructive">
        Could not load the Student Housing dashboard: {(q.error as Error).message}
      </p>
    );

  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
  const critical = view.decisions.filter((d) => d.level === "critical").length;

  return (
    <div className="space-y-5">
      {/* Hero */}
      <section
        className="relative overflow-hidden rounded-2xl p-6 text-primary-foreground shadow-soft sm:p-8"
        style={{ background: "var(--gradient-hero)" }}
      >
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-20"
          style={{ background: "var(--gradient-accent)" }}
        />
        <div className="relative grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-end">
          <div className="space-y-3">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-success">
              Student Housing command centre{universityName ? ` · ${universityName}` : ""}
              {ownershipFilter !== "all" ? ` · ${OWNERSHIP_LABEL[ownershipFilter]}` : ""}
            </p>
            <h2 className="font-serif text-2xl leading-tight sm:text-3xl">
              One honest picture of every residence you place students in.
            </h2>
            <p className="max-w-xl text-sm opacity-80">
              Students report issues, providers fix them, and you see the results, the standards and
              the decisions to take — in real time.
            </p>
            <div className="flex flex-wrap gap-2 pt-1 print:hidden">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onOpenTab("accreditation-trends")}
              >
                <ShieldCheck className="mr-1.5 h-4 w-4" />
                Accreditation item breakdown
              </Button>
              <Button size="sm" variant="secondary" onClick={() => onOpenTab("issues")}>
                <Wrench className="mr-1.5 h-4 w-4" />
                Issues & trends
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
                onClick={() => window.print()}
              >
                <Printer className="mr-1.5 h-4 w-4" />
                Print
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <HeroFigure
              value={`${pct(view.accreditedBeds, view.beds)}%`}
              label="of beds in accredited housing"
            />
            <HeroFigure
              value={String(view.occupied)}
              label={`students housed in ${view.rows.length} residences`}
            />
            <HeroFigure
              value={`${view.all.resolvedPct ?? 0}%`}
              label="of student issues resolved"
            />
          </div>
        </div>
      </section>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          icon={BadgeCheck}
          tone="success"
          label="Accredited"
          value={view.counts.accredited}
          hint={`${view.counts.conditional} conditional`}
          onClick={() => onOpenTab("accreditation-trends")}
        />
        <Kpi
          icon={XCircle}
          tone="destructive"
          label="Rejected or expired"
          value={view.counts.rejected + view.counts.expired}
          hint={`${view.counts.in_progress} not yet decided`}
          onClick={() => onOpenTab("accreditation-trends")}
        />
        <Kpi
          icon={Star}
          tone="primary"
          label="Average standards score"
          value={view.avgScore == null ? "—" : `${view.avgScore}%`}
          hint="latest decided accreditation per residence"
          onClick={() => onOpenTab("accreditation-trends")}
        />
        <Kpi
          icon={BedDouble}
          tone="primary"
          label="Beds occupied"
          value={`${pct(view.occupied, view.beds)}%`}
          hint={`${view.occupied} of ${view.beds} beds`}
          onClick={() => onOpenTab("residences")}
        />
        <Kpi
          icon={Wrench}
          tone="warning"
          label="Outstanding issues"
          value={view.all.open}
          hint={`${view.all.total} reported in 6 months`}
          onClick={() => onOpenTab("issues")}
        />
        <Kpi
          icon={AlertTriangle}
          tone="destructive"
          label="Overdue issues"
          value={view.all.overdue}
          hint="past the provider's fix date"
          onClick={() => onOpenTab("issues")}
        />
        <Kpi
          icon={Clock}
          tone="primary"
          label="Average days to fix"
          value={view.all.avgFixDays ?? "—"}
          hint="resolved issues"
          onClick={() => onOpenTab("issues")}
        />
        <Kpi
          icon={Wifi}
          tone={view.wifiLow ? "warning" : "success"}
          label={`Wi-Fi below ${WIFI_MIN_MBPS} Mbps`}
          value={`${view.wifiLow} of ${view.wifiRows.length}`}
          hint="residences, last 90 days"
          onClick={() => onOpenTab("issues")}
        />
      </div>

      {/* Private vs university-owned */}
      {view.hasBoth && <OwnershipComparison c={view.comparison} universityName={universityName} />}

      {/* Beds and vacancy per residence — follows the ownership filter; All shows both side by side */}
      <OccupancyComparisonChart
        rows={view.rows}
        onOpenResidence={setOpenRes}
        universityName={universityName}
        scopeLabel={ownershipFilter === "all" ? "All residences" : OWNERSHIP_LABEL[ownershipFilter]}
      />

      {/* Decisions + mix */}
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="min-w-0 shadow-soft lg:col-span-3">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="h-4 w-4 text-destructive" />
              Decisions needed
            </CardTitle>
            <CardDescription>
              {critical > 0 ? `${critical} need action now. ` : ""}Drawn from accreditation results,
              overdue issues and Wi-Fi tests.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {view.decisions.length === 0 ? (
              <p className="flex items-center gap-2 rounded-lg bg-success-soft p-3 text-sm text-success-soft-foreground">
                <CheckCircle2 className="h-4 w-4" />
                Every residence is on track. Nothing to enforce right now.
              </p>
            ) : (
              view.decisions.slice(0, 8).map((d, i) => {
                const Icon =
                  d.level === "critical"
                    ? AlertOctagon
                    : d.level === "warning"
                      ? AlertTriangle
                      : Info;
                const tone =
                  d.level === "critical"
                    ? "border-destructive/30 bg-destructive/5 text-destructive"
                    : d.level === "warning"
                      ? "border-warning/30 bg-warning-soft text-warning-soft-foreground"
                      : "border-border bg-muted/40 text-muted-foreground";
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() =>
                      d.tab === "issues"
                        ? setOpenRes({ id: d.residenceId, name: d.residence })
                        : onOpenTab(d.tab)
                    }
                    className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-accent/40 ${tone}`}
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-foreground">
                        {d.residence} — {d.title}
                      </span>
                      <span className="block text-xs text-muted-foreground">{d.detail}</span>
                    </span>
                    <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>
        <Card className="min-w-0 shadow-soft lg:col-span-2">
          <CardHeader className="pb-0">
            <CardTitle className="text-base">Accreditation results</CardTitle>
            <CardDescription>Latest decision per residence</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={mixConfig} className="mx-auto aspect-square max-h-60">
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent nameKey="key" hideLabel />} />
                <Pie
                  data={view.mix}
                  dataKey="value"
                  nameKey="key"
                  innerRadius="58%"
                  outerRadius="85%"
                  paddingAngle={3}
                  strokeWidth={0}
                >
                  {view.mix.map((m) => (
                    <Cell key={m.key} fill={OUTCOME_COLOR[m.key]} />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>
            <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
              {view.mix.map((m) => (
                <li key={m.key} className="flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: OUTCOME_COLOR[m.key] }}
                  />
                  {m.name}
                  <span className="ml-auto font-semibold">{m.value}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {/* Scorecard */}
      <Card className="min-w-0 shadow-soft">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Residence scorecard</CardTitle>
          <CardDescription>
            Accreditation, student issues and Wi-Fi side by side — residences needing action first.
            Click a residence to see every issue.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Residence</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Accreditation</TableHead>
                <TableHead className="text-right">Students</TableHead>
                <TableHead className="text-right">Outstanding</TableHead>
                <TableHead className="text-right">Overdue</TableHead>
                <TableHead className="text-right">Days to fix</TableHead>
                <TableHead className="text-right">Wi-Fi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.rows.map((r) => (
                <TableRow
                  key={r.id}
                  className="cursor-pointer"
                  onClick={() => setOpenRes({ id: r.id, name: r.name })}
                >
                  <TableCell className="font-medium">
                    <div className="flex min-w-48 items-center gap-3">
                      <ResidenceThumb photos={r.photos} accommodationId={r.id} name={r.name} />
                      <span className="underline decoration-dotted underline-offset-4">
                        {r.name}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <OwnershipBadge ownership={r.ownership} />
                  </TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium">
                      <span className={`h-2.5 w-2.5 rounded-full ${RAG_DOT[r.rag]}`} />
                      {RAG_LABEL[r.rag]}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-0.5 whitespace-nowrap">
                      <Badge
                        variant="outline"
                        className="w-fit border-transparent text-xs"
                        style={{
                          background: `color-mix(in oklab, ${OUTCOME_COLOR[r.outcome ?? "in_progress"]} 16%, transparent)`,
                          color: OUTCOME_COLOR[r.outcome ?? "in_progress"],
                        }}
                      >
                        {OUTCOME_LABEL[r.outcome ?? "in_progress"]}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {r.score != null ? `${r.score}%` : "No score"}
                        {r.stars ? ` · ${"★".repeat(r.stars)}` : ""}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    {r.occupied}
                    <span className="text-xs text-muted-foreground"> / {r.beds}</span>
                  </TableCell>
                  <TableCell className="text-right">{r.open}</TableCell>
                  <TableCell className="text-right">
                    {r.overdue > 0 ? <Badge variant="destructive">{r.overdue}</Badge> : 0}
                  </TableCell>
                  <TableCell className="text-right">{r.stats.avgFixDays ?? "—"}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {r.avgWifi == null ? (
                      "—"
                    ) : (
                      <span
                        className={
                          r.avgWifi < WIFI_MIN_MBPS
                            ? "font-semibold text-destructive"
                            : "text-success-ink"
                        }
                      >
                        {r.avgWifi} Mbps
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Trends */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="min-w-0 shadow-soft">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Student issues: raised vs resolved</CardTitle>
            <CardDescription>Last six months, all residences</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={trendConfig} className="h-60 w-full">
              <AreaChart data={view.trend} margin={{ left: 0, right: 8 }}>
                <defs>
                  <linearGradient id="hcRaised" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-raised)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--color-raised)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="hcResolved" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-resolved)" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="var(--color-resolved)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="month" tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Area
                  type="monotone"
                  dataKey="raised"
                  stroke="var(--color-raised)"
                  fill="url(#hcRaised)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="resolved"
                  stroke="var(--color-resolved)"
                  fill="url(#hcResolved)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>
        <Card className="min-w-0 shadow-soft">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">What students report most</CardTitle>
            <CardDescription>Issues by category, outstanding vs resolved</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={categoryConfig} className="h-60 w-full">
              <BarChart data={view.categories} layout="vertical" margin={{ left: 8, right: 8 }}>
                <CartesianGrid horizontal={false} />
                <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={92}
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                  tick={{ fontSize: 11 }}
                />
                <ChartTooltip content={<ChartTooltipContent />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar dataKey="resolved" stackId="a" fill="var(--color-resolved)" />
                <Bar dataKey="open" stackId="a" fill="var(--color-open)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
        <Card className="min-w-0 shadow-soft">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Accreditation score by residence</CardTitle>
            <CardDescription>Latest result, coloured by outcome</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={scoreConfig} className="h-60 w-full">
              <BarChart
                data={view.rows
                  .filter(
                    (r) => r.score != null && r.outcome != null && r.outcome !== "in_progress",
                  )
                  .map((r) => ({
                    id: r.id,
                    full: r.name,
                    name: short(r.name),
                    score: r.score,
                    key: r.outcome ?? "in_progress",
                  }))}
                margin={{ left: 0, right: 8 }}
              >
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="name"
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                  tick={{ fontSize: 10 }}
                />
                <YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={32} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar
                  dataKey="score"
                  radius={[6, 6, 0, 0]}
                  className="cursor-pointer"
                  onClick={(datum: ResidenceBarDatum) => {
                    const { id, full } = datum.payload ?? {};
                    if (id && full) setOpenRes({ id, name: full });
                  }}
                >
                  {view.rows
                    .filter(
                      (r) => r.score != null && r.outcome != null && r.outcome !== "in_progress",
                    )
                    .map((r) => (
                      <Cell key={r.id} fill={OUTCOME_COLOR[r.outcome ?? "in_progress"]} />
                    ))}
                </Bar>
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
        <Card className="min-w-0 shadow-soft">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Wi-Fi speed by residence</CardTitle>
            <CardDescription>
              Average download, last 90 days — line marks the {WIFI_MIN_MBPS} Mbps minimum
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={wifiConfig} className="h-60 w-full">
              <BarChart
                data={view.wifiRows.map((r) => ({
                  id: r.id,
                  full: r.name,
                  name: short(r.name),
                  wifi: r.avgWifi,
                }))}
                margin={{ left: 0, right: 8 }}
              >
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="name"
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                  tick={{ fontSize: 10 }}
                />
                <YAxis tickLine={false} axisLine={false} width={32} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <ReferenceLine
                  y={WIFI_MIN_MBPS}
                  stroke="var(--destructive)"
                  strokeDasharray="4 4"
                  label={{
                    value: `${WIFI_MIN_MBPS} Mbps`,
                    position: "insideTopLeft",
                    fontSize: 10,
                    fill: "var(--destructive)",
                  }}
                />
                <Bar
                  dataKey="wifi"
                  radius={[6, 6, 0, 0]}
                  className="cursor-pointer"
                  onClick={(datum: ResidenceBarDatum) => {
                    const { id, full } = datum.payload ?? {};
                    if (id && full) setOpenRes({ id, name: full });
                  }}
                >
                  {view.wifiRows.map((r) => (
                    <Cell
                      key={r.id}
                      fill={
                        (r.avgWifi ?? 0) < WIFI_MIN_MBPS
                          ? "var(--destructive)"
                          : "var(--success-ink)"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>
      <ResidenceIssuesSheet
        residence={openRes}
        issues={q.data?.issues ?? []}
        speeds={q.data?.speeds ?? []}
        onClose={() => setOpenRes(null)}
      />
    </div>
  );
}

function OwnershipComparison({
  c,
  universityName,
}: {
  c: ReturnType<typeof compareOwnership>;
  universityName: string | null;
}) {
  const p = c.private;
  const u = c.university;
  const fmtPct = (v: number | null) => (v == null ? "—" : `${v}%`);
  const lines: { label: string; p: string; u: string; better?: "p" | "u" | null }[] = [
    { label: "Residences", p: String(p.residences), u: String(u.residences) },
    { label: "Beds", p: String(p.beds), u: String(u.beds) },
    {
      label: "Beds occupied",
      p: fmtPct(p.occupancyPct),
      u: fmtPct(u.occupancyPct),
      better: cmp(p.occupancyPct, u.occupancyPct, "high"),
    },
    {
      label: "Beds in accredited housing",
      p: fmtPct(p.accreditedBedsPct),
      u: fmtPct(u.accreditedBedsPct),
      better: cmp(p.accreditedBedsPct, u.accreditedBedsPct, "high"),
    },
    {
      label: "Average standards score",
      p: fmtPct(p.avgScore),
      u: fmtPct(u.avgScore),
      better: cmp(p.avgScore, u.avgScore, "high"),
    },
    {
      label: "Outstanding student issues",
      p: String(p.open),
      u: String(u.open),
      better: cmp(p.open, u.open, "low"),
    },
    {
      label: "Overdue issues",
      p: String(p.overdue),
      u: String(u.overdue),
      better: cmp(p.overdue, u.overdue, "low"),
    },
    {
      label: "Average days to fix",
      p: p.avgFixDays == null ? "—" : String(p.avgFixDays),
      u: u.avgFixDays == null ? "—" : String(u.avgFixDays),
      better: cmp(p.avgFixDays, u.avgFixDays, "low"),
    },
    {
      label: `Wi-Fi below ${WIFI_MIN_MBPS} Mbps`,
      p: `${p.wifiBelow} of ${p.wifiTested}`,
      u: `${u.wifiBelow} of ${u.wifiTested}`,
      better: cmp(
        p.wifiTested ? p.wifiBelow / p.wifiTested : null,
        u.wifiTested ? u.wifiBelow / u.wifiTested : null,
        "low",
      ),
    },
  ];
  return (
    <Card className="min-w-0 shadow-soft">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Private vs university-owned accommodation</CardTitle>
        <CardDescription>
          Same standards, side by side. University-owned residences have{" "}
          {universityName ?? "the university"} Student Housing as landlord.
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Measure</TableHead>
              <TableHead className="text-right">
                <span className="inline-flex justify-end">
                  <OwnershipBadge ownership="private" />
                </span>
              </TableHead>
              <TableHead className="text-right">
                <span className="inline-flex justify-end">
                  <OwnershipBadge ownership="university" />
                </span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l) => (
              <TableRow key={l.label}>
                <TableCell className="text-sm">{l.label}</TableCell>
                <TableCell
                  className={`text-right tabular-nums ${l.better === "p" ? "font-semibold text-success-ink" : ""}`}
                >
                  {l.p}
                </TableCell>
                <TableCell
                  className={`text-right tabular-nums ${l.better === "u" ? "font-semibold text-success-ink" : ""}`}
                >
                  {l.u}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function cmp(a: number | null, b: number | null, good: "high" | "low"): "p" | "u" | null {
  if (a == null || b == null || a === b) return null;
  return (good === "high" ? a > b : a < b) ? "p" : "u";
}

function HeroFigure({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-xl bg-primary-foreground/10 p-3 backdrop-blur-sm">
      <div className="font-serif text-2xl text-success sm:text-3xl">{value}</div>
      <div className="mt-1 text-[11px] leading-snug opacity-80">{label}</div>
    </div>
  );
}

const KPI_TONE = {
  success: "bg-success-soft text-success-soft-foreground",
  warning: "bg-warning-soft text-warning-soft-foreground",
  destructive: "bg-destructive/10 text-destructive",
  primary: "bg-primary/10 text-primary",
} as const;

function Kpi({
  icon: Icon,
  tone,
  label,
  value,
  hint,
  onClick,
}: {
  icon: typeof Star;
  tone: keyof typeof KPI_TONE;
  label: string;
  value: string | number;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group rounded-xl border bg-card p-4 text-left shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/30"
    >
      <div className="flex items-center gap-2">
        <span className={`grid h-8 w-8 place-items-center rounded-lg ${KPI_TONE[tone]}`}>
          <Icon className="h-4 w-4" />
        </span>
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
      </div>
      <div className="mt-2 font-serif text-2xl text-foreground">{value}</div>
      <div className="text-[11px] text-muted-foreground">{hint}</div>
    </button>
  );
}
