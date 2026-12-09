import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, XAxis, YAxis } from "recharts";
import { AlertTriangle, Download, Loader2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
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
import { ResidenceThumb } from "@/components/residence-thumb";
import {
  WIFI_MIN_MBPS,
  ageDays,
  isOverdue,
  isResolved,
  monthlyTrend,
  residenceStats,
  type IssueRow,
  type SpeedRow,
} from "@/lib/residence-issue-stats";

type Res = { id: string; name: string; photos?: string[] | null };
const db = supabase;
const chartConfig = {
  raised: { label: "Raised", color: "var(--destructive)" },
  resolved: { label: "Resolved", color: "var(--chart-2)" },
} satisfies ChartConfig;
const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-ZA") : "—");
const label = (s: string) => s.replace(/_/g, " ");

function downloadCsv(name: string, rows: IssueRow[]) {
  const head = [
    "Title",
    "Category",
    "Priority",
    "Status",
    "Reported",
    "Resolved",
    "Days",
    "Resolution note",
  ];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const body = rows.map((r) =>
    [
      r.title,
      r.category,
      r.priority,
      label(r.status),
      fmt(r.created_at),
      fmt(r.completed_at),
      ageDays(r),
      r.provider_notes,
    ]
      .map(esc)
      .join(","),
  );
  const blob = new Blob([[head.join(","), ...body].join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name.replace(/[^\w]+/g, "-")}-issues.csv`;
  a.click();
}

/** Issues, trends, Wi-Fi and accreditation reports per residence for university housing officials. */
export function ResidenceIssuesInsights({ residences }: { residences: Res[] }) {
  const ids = residences.map((r) => r.id);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<string | null>(null);

  const q = useQuery({
    enabled: ids.length > 0,
    queryKey: ["residence-issues-insights", ids],
    queryFn: async () => {
      const since = new Date(Date.now() - 200 * 86400000).toISOString();
      const [iss, sp, acc, ph] = await Promise.all([
        db
          .from("maintenance_requests")
          .select(
            "id, accommodation_id, status, priority, category, title, created_at, completed_at, due_at, provider_notes",
          )
          .in("accommodation_id", ids)
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .limit(2000),
        db
          .from("internet_speed_tests")
          .select("accommodation_id, download_mbps, created_at")
          .in("accommodation_id", ids)
          .gte("created_at", new Date(Date.now() - 90 * 86400000).toISOString())
          .limit(5000),
        db
          .from("accreditation_applications")
          .select(
            "id, accommodation_id, reference, status, pass_status, total_score, star_rating, decision_at, valid_until",
          )
          .in("accommodation_id", ids)
          .not("decision_at", "is", null)
          .order("decision_at", { ascending: false }),
        db.from("accommodations").select("id, photos").in("id", ids),
      ]);
      if (iss.error) throw iss.error;
      return {
        issues: (iss.data ?? []) as IssueRow[],
        speeds: (sp.data ?? []) as SpeedRow[],
        reports: acc.data ?? [],
        photos: Object.fromEntries((ph.data ?? []).map((p) => [p.id, p.photos ?? []])) as Record<
          string,
          string[]
        >,
      };
    },
  });

  const data = q.data;
  const rows = useMemo(
    () =>
      residences
        .map((r) => ({
          ...r,
          stats: residenceStats(
            (data?.issues ?? []).filter((i) => i.accommodation_id === r.id),
            (data?.speeds ?? []).filter((s) => s.accommodation_id === r.id),
          ),
          report: (data?.reports ?? []).find((a) => a.accommodation_id === r.id),
        }))
        .sort((a, b) => b.stats.overdue - a.stats.overdue || b.stats.open - a.stats.open),
    [residences, data],
  );
  const trend = useMemo(
    () =>
      monthlyTrend(
        (data?.issues ?? []).filter((i) => filter === "all" || i.accommodation_id === filter),
      ),
    [data, filter],
  );

  if (ids.length === 0)
    return (
      <p className="text-sm text-muted-foreground">No residences linked to this institution yet.</p>
    );
  if (q.isLoading)
    return (
      <div className="flex justify-center p-8">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  if (q.error)
    return (
      <p className="text-sm text-destructive">
        Could not load residence issues: {(q.error as Error).message}
      </p>
    );

  const all = residenceStats(data!.issues, data!.speeds);
  const openRes = rows.find((r) => r.id === open);
  const openIssues = data!.issues.filter((i) => i.accommodation_id === open);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Issues reported", all.total],
          ["Resolved", `${all.resolved} (${all.resolvedPct ?? 0}%)`],
          ["Outstanding", all.open],
          ["Overdue", all.overdue],
        ].map(([l, v]) => (
          <Card key={String(l)}>
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">{l}</div>
              <div className="text-2xl font-semibold">{v}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Issues per residence</CardTitle>
          <CardDescription>
            What students reported, what providers fixed and how fast, plus Wi-Fi against the{" "}
            {WIFI_MIN_MBPS} Mbps minimum. Select a residence to see every issue.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Residence</TableHead>
                <TableHead className="text-right">Reported</TableHead>
                <TableHead className="text-right">Resolved</TableHead>
                <TableHead className="text-right">Outstanding</TableHead>
                <TableHead className="text-right">Overdue</TableHead>
                <TableHead className="text-right">Avg days to fix</TableHead>
                <TableHead className="text-right">Wi-Fi avg</TableHead>
                <TableHead>Accreditation</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow
                  key={r.id}
                  className={`cursor-pointer ${open === r.id ? "bg-accent/40" : ""}`}
                  onClick={() => setOpen(open === r.id ? null : r.id)}
                >
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-3">
                      <ResidenceThumb
                        photos={data!.photos[r.id]}
                        accommodationId={r.id}
                        name={r.name}
                      />
                      <span className="underline underline-offset-2">{r.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right">{r.stats.total}</TableCell>
                  <TableCell className="text-right">{r.stats.resolved}</TableCell>
                  <TableCell className="text-right">{r.stats.open}</TableCell>
                  <TableCell className="text-right">
                    {r.stats.overdue > 0 ? (
                      <Badge variant="destructive">
                        <AlertTriangle className="mr-1 h-3 w-3" />
                        {r.stats.overdue}
                      </Badge>
                    ) : (
                      0
                    )}
                  </TableCell>
                  <TableCell className="text-right">{r.stats.avgFixDays ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    {r.stats.avgWifi == null ? (
                      "—"
                    ) : (
                      <span
                        className={
                          r.stats.avgWifi < WIFI_MIN_MBPS ? "font-medium text-destructive" : ""
                        }
                      >
                        {r.stats.avgWifi} Mbps
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {r.report ? (
                      <Badge
                        variant={
                          r.report.status === "rejected"
                            ? "destructive"
                            : r.report.pass_status === "conditional"
                              ? "secondary"
                              : "default"
                        }
                      >
                        {r.report.status === "rejected"
                          ? "Rejected"
                          : r.report.pass_status === "conditional"
                            ? "Conditional"
                            : r.report.status === "accredited"
                              ? "Accredited"
                              : label(r.report.status)}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {openRes && (
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
            <div>
              <CardTitle className="text-base">{openRes.name}: all issues</CardTitle>
              <CardDescription>
                {openRes.stats.open} outstanding · {openRes.stats.resolved} resolved ·{" "}
                {openRes.stats.wifiBelowPct ?? 0}% of Wi-Fi tests below {WIFI_MIN_MBPS} Mbps (last
                90 days)
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => downloadCsv(openRes.name, openIssues)}
            >
              <Download className="mr-1 h-4 w-4" />
              Download issues
            </Button>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Issue</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Reported</TableHead>
                  <TableHead className="text-right">Days</TableHead>
                  <TableHead>Resolution</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {openIssues.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="font-medium">{i.title}</TableCell>
                    <TableCell className="capitalize">{label(i.category)}</TableCell>
                    <TableCell className="capitalize">{i.priority}</TableCell>
                    <TableCell>
                      {isResolved(i) ? (
                        <Badge>{label(i.status)}</Badge>
                      ) : isOverdue(i) ? (
                        <Badge variant="destructive">{label(i.status)} · overdue</Badge>
                      ) : (
                        <Badge variant="secondary">{label(i.status)}</Badge>
                      )}
                    </TableCell>
                    <TableCell>{fmt(i.created_at)}</TableCell>
                    <TableCell className="text-right">{ageDays(i)}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {i.provider_notes ?? "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
          <div>
            <CardTitle className="text-base">Issues raised vs resolved</CardTitle>
            <CardDescription>Last six months</CardDescription>
          </div>
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All residences</SelectItem>
              {residences.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent>
          <ChartContainer config={chartConfig} className="h-64 w-full">
            <BarChart data={trend}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="month" tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Legend />
              <Bar dataKey="raised" fill="var(--color-raised)" radius={4} />
              <Bar dataKey="resolved" fill="var(--color-resolved)" radius={4} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Reports issued per residence</CardTitle>
          <CardDescription>Accreditation decisions on record.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Residence</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Result</TableHead>
                <TableHead className="text-right">Score</TableHead>
                <TableHead>Stars</TableHead>
                <TableHead>Issued</TableHead>
                <TableHead>Valid until</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data!.reports.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-sm text-muted-foreground">
                    No reports issued yet.
                  </TableCell>
                </TableRow>
              ) : (
                data!.reports.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">
                      {residences.find((r) => r.id === a.accommodation_id)?.name}
                    </TableCell>
                    <TableCell>{a.reference ?? "—"}</TableCell>
                    <TableCell>
                      {a.status === "rejected"
                        ? "Rejected"
                        : a.pass_status === "conditional"
                          ? "Conditionally accredited"
                          : a.status === "accredited"
                            ? "Accredited"
                            : label(a.status)}
                    </TableCell>
                    <TableCell className="text-right">
                      {a.total_score != null ? `${Number(a.total_score).toFixed(1)}%` : "—"}
                    </TableCell>
                    <TableCell>{a.star_rating ?? "—"}</TableCell>
                    <TableCell>{fmt(a.decision_at)}</TableCell>
                    <TableCell>{fmt(a.valid_until)}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
