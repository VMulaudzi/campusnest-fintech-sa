import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Download,
  Minus,
  Printer,
  TrendingUp,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  buildTrendReport,
  residenceTrend,
  trendCsv,
  type Direction,
  type TrendApp,
  type YearResult,
} from "@/lib/accreditation-trends";

const SELECT =
  "id, accommodation_id, status, total_score, pass_status, star_rating, section_scores, decision_at, valid_from, submitted_at, score_computed_at, created_at, accommodations(name)";

const OUTCOME: Record<YearResult["outcome"], string> = {
  accredited: "Accredited",
  not_accredited: "Not accredited",
  in_progress: "In review",
};

export function DirectionBadge({
  direction,
  change,
}: {
  direction: Direction;
  change: number | null;
}) {
  if (direction === "first") {
    return (
      <Badge variant="outline" className="gap-1">
        <ArrowRight className="h-3 w-3" />
        First year
      </Badge>
    );
  }
  if (direction === "steady") {
    return (
      <Badge variant="outline" className="gap-1">
        <Minus className="h-3 w-3" />
        Steady {change !== null ? `(${change > 0 ? "+" : ""}${change})` : ""}
      </Badge>
    );
  }
  const up = direction === "up";
  return (
    <Badge
      className={`gap-1 ${up ? "bg-success-soft text-success-ink" : "bg-destructive-soft text-destructive-soft-foreground"}`}
    >
      {up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
      {up ? "Improving" : "Declining"} ({change! > 0 ? "+" : ""}
      {change} pts)
    </Badge>
  );
}

const tooltipStyle = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--popover-foreground)",
  fontSize: 12,
};

/** One residence's accreditation score year by year. */
export function ResidenceAccreditationTrend({ accommodationId }: { accommodationId: string }) {
  const q = useQuery({
    queryKey: ["accreditation-trend", accommodationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_applications")
        .select(SELECT)
        .eq("accommodation_id", accommodationId);
      if (error) throw error;
      return residenceTrend((data ?? []) as unknown as TrendApp[]);
    },
  });
  if (q.isLoading) return <Skeleton className="h-40 w-full" />;
  const years = q.data ?? [];
  const latest = years[years.length - 1];
  return (
    <Card className="mb-6 shadow-soft">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUp className="h-4 w-4" />
            Accreditation trend by year
          </CardTitle>
          {latest && <DirectionBadge direction={latest.direction} change={latest.change} />}
        </div>
        <CardDescription>
          Accreditation is done every year. Each year shows the final score, so you can see whether
          the residence is improving or declining.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {years.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">
            No completed accreditation yet. The trend starts once the first yearly accreditation is
            submitted.
          </p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={years.map((y) => ({ year: String(y.year), score: y.score }))}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="year" tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 12 }}
                    stroke="var(--muted-foreground)"
                  />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v}%`, "Score"]} />
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke="var(--chart-1)"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: "var(--chart-2)" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Year</TableHead>
                    <TableHead>Score</TableHead>
                    <TableHead>Result</TableHead>
                    <TableHead>Change</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...years].reverse().map((y) => (
                    <TableRow key={y.year}>
                      <TableCell className="font-medium">{y.year}</TableCell>
                      <TableCell>
                        {y.score}%{y.stars ? ` · ${"★".repeat(y.stars)}` : ""}
                      </TableCell>
                      <TableCell>{OUTCOME[y.outcome]}</TableCell>
                      <TableCell>
                        <DirectionBadge direction={y.direction} change={y.change} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Portfolio report of yearly accreditation trends. RLS limits rows to what the viewer may see. */
export function AccreditationTrendsReport({
  accIds,
  title = "Accreditation trends",
}: {
  accIds?: string[];
  title?: string;
}) {
  const q = useQuery({
    queryKey: ["accreditation-trend-report", accIds ?? "all"],
    enabled: accIds === undefined || accIds.length > 0,
    queryFn: async () => {
      let query = supabase.from("accreditation_applications").select(SELECT);
      if (accIds) query = query.in("accommodation_id", accIds);
      const { data, error } = await query;
      if (error) throw error;
      return buildTrendReport((data ?? []) as unknown as TrendApp[]);
    },
  });

  if (accIds && accIds.length === 0) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        No residences are linked to this university yet.
      </Card>
    );
  }
  if (q.isLoading) return <Skeleton className="h-72 w-full" />;
  if (q.error)
    return (
      <Card className="p-6 text-sm text-destructive">
        Could not load the trends: {(q.error as Error).message}
      </Card>
    );
  const report = q.data!;
  const latest = report.years[report.years.length - 1];
  const prior = report.years.length > 1 ? report.years[report.years.length - 2] : null;
  const avgChange =
    latest && prior ? Math.round((latest.averageScore - prior.averageScore) * 10) / 10 : null;
  const sectionNames = [...new Set(report.years.flatMap((y) => Object.keys(y.sections)))];
  const allYears = report.years.map((y) => y.year);

  const download = () => {
    const blob = new Blob([trendCsv(report)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `accreditation-trends-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <Card className="shadow-soft">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base">{title}</CardTitle>
              <CardDescription>
                Yearly accreditation results for every residence, showing who is improving and who
                is declining.
              </CardDescription>
            </div>
            <div className="flex gap-2 print:hidden">
              <Button
                size="sm"
                variant="outline"
                onClick={download}
                disabled={report.residences.length === 0}
              >
                <Download className="mr-1 h-4 w-4" />
                Download CSV
              </Button>
              <Button size="sm" variant="outline" onClick={() => window.print()}>
                <Printer className="mr-1 h-4 w-4" />
                Print
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {report.years.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              No completed yearly accreditations yet. Trends appear once residences have been
              accredited.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat
                label={`Average score ${latest.year}`}
                value={`${latest.averageScore}%`}
                hint={
                  avgChange === null
                    ? "First year on record"
                    : `${avgChange > 0 ? "+" : ""}${avgChange} pts vs ${prior!.year}`
                }
              />
              <Stat
                label={`Assessed in ${latest.year}`}
                value={String(latest.assessed)}
                hint={`${latest.accredited} accredited · ${latest.notAccredited} not accredited`}
              />
              <Stat
                label="Improving"
                value={String(latest.improved)}
                hint={prior ? `since ${prior.year}` : "needs two years"}
                tone="up"
              />
              <Stat
                label="Declining"
                value={String(latest.declined)}
                hint={prior ? `${latest.steady} steady` : "needs two years"}
                tone="down"
              />
            </div>
          )}
        </CardContent>
      </Card>

      {report.years.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="shadow-soft">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Average score per year</CardTitle>
            </CardHeader>
            <CardContent className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={report.years.map((y) => ({
                    year: String(y.year),
                    average: y.averageScore,
                  }))}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="year" tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 12 }}
                    stroke="var(--muted-foreground)"
                  />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v}%`, "Average"]} />
                  <Line
                    type="monotone"
                    dataKey="average"
                    stroke="var(--chart-1)"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: "var(--chart-2)" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
          <Card className="shadow-soft">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Results per year</CardTitle>
            </CardHeader>
            <CardContent className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={report.years.map((y) => ({
                    year: String(y.year),
                    Accredited: y.accredited,
                    "Not accredited": y.notAccredited,
                    "In review": y.inProgress,
                  }))}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="year" tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12 }}
                    stroke="var(--muted-foreground)"
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Accredited" stackId="a" fill="var(--chart-2)" />
                  <Bar dataKey="Not accredited" stackId="a" fill="var(--chart-3)" />
                  <Bar dataKey="In review" stackId="a" fill="var(--chart-4)" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}

      {sectionNames.length > 0 && (
        <Card className="shadow-soft">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Average by area per year</CardTitle>
            <CardDescription>
              Shows which areas (for example safety or building compliance) are getting better or
              worse across all residences.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Area</TableHead>
                  {allYears.map((y) => (
                    <TableHead key={y} className="text-right">
                      {y}
                    </TableHead>
                  ))}
                  <TableHead>Trend</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sectionNames.map((n) => {
                  const vals = report.years.map((y) => y.sections[n]);
                  const known = vals.filter((v): v is number => typeof v === "number");
                  const change =
                    known.length > 1
                      ? Math.round((known[known.length - 1] - known[known.length - 2]) * 10) / 10
                      : null;
                  const dir: Direction =
                    change === null
                      ? "first"
                      : change >= 1
                        ? "up"
                        : change <= -1
                          ? "down"
                          : "steady";
                  return (
                    <TableRow key={n}>
                      <TableCell className="font-medium">{n}</TableCell>
                      {vals.map((v, i) => (
                        <TableCell key={i} className="text-right">
                          {typeof v === "number" ? `${v}%` : "—"}
                        </TableCell>
                      ))}
                      <TableCell>
                        <DirectionBadge direction={dir} change={change} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {report.residences.length > 0 && (
        <Card className="shadow-soft">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Residences year on year</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Residence</TableHead>
                  {allYears.map((y) => (
                    <TableHead key={y} className="text-right">
                      {y}
                    </TableHead>
                  ))}
                  <TableHead>Latest result</TableHead>
                  <TableHead>Trend</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.residences.map((r) => (
                  <TableRow key={r.accommodationId}>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    {allYears.map((y) => {
                      const f = r.years.find((x) => x.year === y);
                      return (
                        <TableCell key={y} className="text-right">
                          {f ? `${f.score}%` : "—"}
                        </TableCell>
                      );
                    })}
                    <TableCell>{OUTCOME[r.latest.outcome]}</TableCell>
                    <TableCell>
                      <DirectionBadge direction={r.latest.direction} change={r.latest.change} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "up" | "down";
}) {
  return (
    <div className="rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={`mt-1 font-serif text-2xl font-semibold ${tone === "up" ? "text-success-ink" : tone === "down" ? "text-destructive" : ""}`}
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
