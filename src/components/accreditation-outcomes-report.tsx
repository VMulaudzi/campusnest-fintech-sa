import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  BadgeCheck,
  CircleSlash,
  Download,
  ExternalLink,
  Printer,
  ShieldQuestion,
  Building2,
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
  OUTCOME_FILTERS,
  OUTCOME_LABEL,
  commonFailures,
  matchesFilter,
  outcomeCounts,
  outcomesCsv,
  residenceOutcomes,
  unmetCountByApp,
  unmetItems,
  type ChecklistRow,
  type OutcomeApp,
  type OutcomeFilter,
  type OutcomeKey,
  type RequirementRow,
} from "@/lib/accreditation-outcomes";
import { ResidenceThumb } from "@/components/residence-thumb";

const APP_SELECT =
  "id, accommodation_id, status, pass_status, total_score, star_rating, decision_at, valid_until, updated_at, created_at, accommodations(name, photos)";

const OUTCOME_STYLE: Record<OutcomeKey, string> = {
  accredited: "border-success-ink text-success-ink",
  conditional: "border-warning text-warning",
  rejected: "border-destructive text-destructive",
  expired: "border-muted-foreground text-muted-foreground",
  in_progress: "border-border text-muted-foreground",
};

const OUTCOME_FILL: Record<OutcomeKey, string> = {
  accredited: "var(--chart-2)",
  conditional: "var(--chart-4)",
  rejected: "var(--destructive)",
  expired: "var(--muted-foreground)",
  in_progress: "var(--chart-5)",
};

async function loadReport(accIds?: string[]) {
  let q = supabase.from("accreditation_applications").select(APP_SELECT);
  if (accIds) q = q.in("accommodation_id", accIds);
  const { data: apps, error } = await q;
  if (error) throw error;
  const rows = residenceOutcomes((apps ?? []) as unknown as OutcomeApp[]);
  const photos: Record<string, string[]> = {};
  for (const a of (apps ?? []) as unknown as {
    accommodation_id: string;
    accommodations?: { photos?: string[] | null } | null;
  }[]) {
    if (a.accommodations?.photos?.length) photos[a.accommodation_id] = a.accommodations.photos;
  }
  const appIds = rows.map((r) => r.appId);
  if (appIds.length === 0) return { rows, unmet: [], photos };

  // The score card is calculated from the checklist, so the checklist alone lists what was not met.
  const items = await supabase
    .from("accreditation_checklist_items")
    .select("application_id, requirement_id, status")
    .in("application_id", appIds)
    .in("status", ["non_compliant", "pending"]);
  if (items.error) throw items.error;
  const checklist = (items.data ?? []) as ChecklistRow[];
  const reqIds = [...new Set(checklist.map((i) => i.requirement_id))];
  const reqs = reqIds.length
    ? await supabase
        .from("accreditation_requirements")
        .select("id, title, category, is_mandatory")
        .in("id", reqIds)
    : { data: [] as RequirementRow[], error: null };
  if (reqs.error) throw reqs.error;
  return {
    rows,
    photos,
    unmet: unmetItems(rows, checklist, (reqs.data ?? []) as RequirementRow[], [], []),
  };
}

/** Accreditation results dashboard: Accredited / Conditionally accredited / Rejected, plus the items residences most often fail on. */
export function AccreditationOutcomesReport({
  accIds,
  title = "Accreditation results",
}: {
  accIds?: string[];
  title?: string;
}) {
  const [filter, setFilter] = useState<OutcomeFilter>("all");
  const q = useQuery({
    queryKey: ["accreditation-outcomes-report", accIds ?? "all"],
    enabled: accIds === undefined || accIds.length > 0,
    queryFn: () => loadReport(accIds),
  });

  const derived = useMemo(() => {
    if (!q.data) return null;
    const { rows, unmet } = q.data;
    return {
      rows,
      counts: outcomeCounts(rows),
      failures: commonFailures(rows, unmet, filter),
      unmetByApp: unmetCountByApp(unmet),
      shown: rows.filter((r) => matchesFilter(r.outcome, filter)),
    };
  }, [q.data, filter]);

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
        Could not load the accreditation results: {(q.error as Error).message}
      </Card>
    );
  const { rows, counts, failures, unmetByApp, shown } = derived!;
  const filterLabel = OUTCOME_FILTERS.find((f) => f.value === filter)!.label;

  const download = () => {
    const blob = new Blob([outcomesCsv(rows, failures, filter, unmetByApp)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `accreditation-results-${filter}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tiles: {
    key: OutcomeFilter;
    label: string;
    value: number;
    hint: string;
    Icon: typeof BadgeCheck;
    tone: string;
  }[] = [
    {
      key: "all",
      label: "All residences",
      value: counts.total,
      hint: `${counts.in_progress} not yet decided${counts.expired ? ` · ${counts.expired} expired` : ""}`,
      Icon: Building2,
      tone: "",
    },
    {
      key: "accredited",
      label: "Accredited",
      value: counts.accredited,
      hint: pct(counts.accredited, counts.total),
      Icon: BadgeCheck,
      tone: "text-success-ink",
    },
    {
      key: "conditional",
      label: "Conditionally accredited",
      value: counts.conditional,
      hint: pct(counts.conditional, counts.total),
      Icon: ShieldQuestion,
      tone: "text-warning",
    },
    {
      key: "rejected",
      label: "Rejected",
      value: counts.rejected,
      hint: pct(counts.rejected, counts.total),
      Icon: CircleSlash,
      tone: "text-destructive",
    },
  ];
  const chartData = (
    ["accredited", "conditional", "rejected", "expired", "in_progress"] as OutcomeKey[]
  )
    .map((k) => ({ key: k, name: SHORT_LABEL[k], value: counts[k] }))
    .filter(
      (d) =>
        d.value > 0 || d.key === "accredited" || d.key === "conditional" || d.key === "rejected",
    );
  const top = failures.slice(0, 10).map((f) => ({
    name: f.title.length > 34 ? `${f.title.slice(0, 33)}…` : f.title,
    full: f.title,
    value: f.count,
  }));

  return (
    <div className="space-y-4">
      <Card className="shadow-soft">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base">{title}</CardTitle>
              <CardDescription>
                Each residence's current accreditation result, and the items residences most often
                do not qualify on.
              </CardDescription>
            </div>
            <div className="flex gap-2 print:hidden">
              <Button size="sm" variant="outline" onClick={download} disabled={rows.length === 0}>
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
        <CardContent className="space-y-4">
          <div
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            role="group"
            aria-label="Filter the report"
          >
            {tiles.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setFilter(t.key)}
                aria-pressed={filter === t.key}
                className={`rounded-lg border p-3 text-left transition-colors hover:bg-muted/50 ${filter === t.key ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
              >
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <t.Icon className={`h-3.5 w-3.5 ${t.tone}`} />
                  {t.label}
                </p>
                <p className={`mt-1 font-serif text-2xl font-semibold ${t.tone}`}>{t.value}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{t.hint}</p>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Showing: <span className="font-medium text-foreground">{filterLabel}</span>. A
            residence's result is its latest decision; "Conditionally accredited" means it was
            accredited in the conditional score band.
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-soft">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Results across residences</CardTitle>
          </CardHeader>
          <CardContent className="h-60">
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No accreditations on record yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11 }}
                    stroke="var(--muted-foreground)"
                    interval={0}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12 }}
                    stroke="var(--muted-foreground)"
                  />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => [v, "Residences"]} />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {chartData.map((d) => (
                      <Cell key={d.key} fill={OUTCOME_FILL[d.key]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
        <Card className="shadow-soft">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">
              Most common items not met — {filterLabel.toLowerCase()}
            </CardTitle>
          </CardHeader>
          <CardContent className="h-80">
            {top.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No unmet items recorded for these residences.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={top}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 11 }}
                    stroke="var(--muted-foreground)"
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={170}
                    interval={0}
                    tick={{ fontSize: 11 }}
                    stroke="var(--muted-foreground)"
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v) => [v, "Residences"]}
                    labelFormatter={(_, p) => p?.[0]?.payload?.full ?? ""}
                  />
                  <Bar dataKey="value" fill="var(--chart-3)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-soft">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <AlertTriangle className="h-4 w-4 text-warning" />
            Common items residences do not qualify on
          </CardTitle>
          <CardDescription>
            An item counts when it was marked Non-compliant, scored 0, or (on a decided
            accreditation) a mandatory item was left unanswered. Percentages are of the{" "}
            {shown.length} residence{shown.length === 1 ? "" : "s"} in this view.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {failures.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing to report for {filterLabel.toLowerCase()}.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead>Area</TableHead>
                  <TableHead className="text-right">Residences</TableHead>
                  <TableHead className="text-right">Share</TableHead>
                  <TableHead>Which residences</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {failures.map((f) => (
                  <TableRow key={f.key}>
                    <TableCell className="font-medium">{f.title}</TableCell>
                    <TableCell className="text-muted-foreground">{f.area}</TableCell>
                    <TableCell className="text-right">{f.count}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="hidden h-1.5 w-16 overflow-hidden rounded bg-muted sm:block">
                          <div
                            className="h-full bg-destructive"
                            style={{ width: `${f.percent}%` }}
                          />
                        </div>
                        {f.percent}%
                      </div>
                    </TableCell>
                    <TableCell className="max-w-xs text-xs text-muted-foreground">
                      {f.residences.join(", ")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card className="shadow-soft">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">
            Residences — {filterLabel.toLowerCase()} ({shown.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">No residences in this group.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Residence</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead className="text-right">Score</TableHead>
                  <TableHead>Stars</TableHead>
                  <TableHead>Valid until</TableHead>
                  <TableHead className="text-right">Items not met</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((r) => (
                  <TableRow key={r.accommodationId}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-3">
                        <ResidenceThumb
                          photos={q.data?.photos?.[r.accommodationId]}
                          accommodationId={r.accommodationId}
                          name={r.name}
                        />
                        <span>{r.name}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant="outline" className={OUTCOME_STYLE[r.outcome]}>
                          {OUTCOME_LABEL[r.outcome]}
                        </Badge>
                        {r.scoreCardRejects &&
                          (r.outcome === "accredited" || r.outcome === "conditional") && (
                            <Badge
                              variant="outline"
                              className="border-warning text-warning"
                              title="The score card shows Reject: mandatory certificates are missing or have no file attached."
                            >
                              Certificates missing
                            </Badge>
                          )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      {r.score === null ? "—" : `${r.score}%`}
                    </TableCell>
                    <TableCell>{r.stars ? "★".repeat(r.stars) : "—"}</TableCell>
                    <TableCell>{r.validUntil ?? "—"}</TableCell>
                    <TableCell
                      className={`text-right ${(unmetByApp.get(r.appId) ?? 0) > 0 ? "text-destructive" : ""}`}
                    >
                      {unmetByApp.get(r.appId) ?? 0}
                    </TableCell>
                    <TableCell className="print:hidden">
                      <Button
                        asChild
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        aria-label={`Open ${r.name} accreditation`}
                      >
                        <Link to="/admin/accreditation/$id" params={{ id: r.appId }}>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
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

const SHORT_LABEL: Record<OutcomeKey, string> = {
  accredited: "Accredited",
  conditional: "Conditional",
  rejected: "Rejected",
  expired: "Expired",
  in_progress: "Undecided",
};

const tooltipStyle = {
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  fontSize: 12,
};

function pct(n: number, total: number): string {
  return total ? `${Math.round((n / total) * 100)}% of residences` : "—";
}
