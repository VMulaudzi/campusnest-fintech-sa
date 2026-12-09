import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarDays, Download, FileSpreadsheet, Users } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
} from "recharts";

import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { downloadCSV, downloadPDF, type ExportCol } from "@/lib/table-export";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/thrive-advisors")({
  head: () => ({
    meta: [
      { title: "Thrive advisor workload & SLA | Grow-Link" },
      {
        name: "description",
        content:
          "Per-advisor Grow-Link Thrive dashboard: risk alert volume, 48h/7d/30d SLA status, overdue counts and monthly trends.",
      },
      { property: "og:title", content: "Thrive advisor workload & SLA | Grow-Link" },
      {
        property: "og:description",
        content: "Track advisor alert volume, SLA compliance and overdue Thrive follow-ups.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ThriveAdvisorsPage,
});

const num = (n: number) => Number(n || 0).toLocaleString("en-ZA");
const pct = (n: number) => `${(Number.isFinite(n) ? n : 0).toFixed(1)}%`;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

const SLA_BY_BAND: Record<string, { label: string; hours: number }> = {
  red: { label: "48h", hours: 48 },
  amber: { label: "7d", hours: 24 * 7 },
  green: { label: "30d", hours: 24 * 30 },
};

const slaFor = (band: string | null) =>
  SLA_BY_BAND[(band ?? "green").toLowerCase()] ?? SLA_BY_BAND["green"]!;

type AlertRow = {
  id: string;
  band: string | null;
  status: string;
  advisor: string | null;
  assigned_to: string | null;
  required_followups: number | null;
  respond_by: string | null;
  escalated: boolean | null;
  acknowledged_at: string | null;
  created_at: string;
  closed_at: string | null;
  support_programmes: { id: string; student_id: string; support_officer: string | null } | null;
};

type FollowupRow = { id: string; alert_id: string; created_at: string };

type AdvisorStats = {
  key: string;
  name: string;
  detail: string;
  students: Set<string>;
  total: number;
  red: number;
  amber: number;
  green: number;
  open: number;
  closed: number;
  overdue: number;
  dueSoon: number;
  escalated: number;
  onTimeClosed: number;
  lateClosed: number;
  sla48Total: number;
  sla48Breach: number;
  sla7Total: number;
  sla7Breach: number;
  sla30Total: number;
  sla30Breach: number;
  followups: number;
  requiredFollowups: number;
  compliantAlerts: number;
  closeDays: number[];
};

const emptyAdvisor = (key: string, name: string, detail: string): AdvisorStats => ({
  key,
  name,
  detail,
  students: new Set(),
  total: 0,
  red: 0,
  amber: 0,
  green: 0,
  open: 0,
  closed: 0,
  overdue: 0,
  dueSoon: 0,
  escalated: 0,
  onTimeClosed: 0,
  lateClosed: 0,
  sla48Total: 0,
  sla48Breach: 0,
  sla7Total: 0,
  sla7Breach: 0,
  sla30Total: 0,
  sla30Breach: 0,
  followups: 0,
  requiredFollowups: 0,
  compliantAlerts: 0,
  closeDays: [],
});

const monthKey = (d: Date) => d.toISOString().slice(0, 7);
const monthShort = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y || 1970, (m || 1) - 1, 1)).toLocaleDateString("en-ZA", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
};

function useAdvisorData(months: number) {
  const since = useMemo(() => {
    const d = new Date();
    d.setUTCDate(1);
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCMonth(d.getUTCMonth() - (months - 1));
    return d;
  }, [months]);

  const alerts = useQuery({
    queryKey: ["thrive-advisors", "alerts", months],
    queryFn: async (): Promise<AlertRow[]> => {
      const { data, error } = await supabase
        .from("thrive_risk_alerts")
        .select(
          "id, band, status, advisor, assigned_to, required_followups, respond_by, escalated, acknowledged_at, created_at, closed_at, support_programmes(id, student_id, support_officer)",
        )
        .gte("created_at", since.toISOString())
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as AlertRow[];
    },
  });

  const followups = useQuery({
    queryKey: ["thrive-advisors", "followups", months],
    queryFn: async (): Promise<FollowupRow[]> => {
      const { data, error } = await supabase
        .from("thrive_alert_followups")
        .select("id, alert_id, created_at");
      if (error) throw error;
      return (data ?? []) as FollowupRow[];
    },
  });

  const profiles = useQuery({
    queryKey: ["thrive-advisors", "profiles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name, email");
      if (error) throw error;
      return (data ?? []) as { id: string; full_name: string | null; email: string | null }[];
    },
  });

  return { alerts, followups, profiles, since };
}

function ThriveAdvisorsPage() {
  const [months, setMonths] = useState(6);
  const [bandFilter, setBandFilter] = useState("all");
  const [advisorFilter, setAdvisorFilter] = useState("all");

  const { alerts, followups, profiles, since } = useAdvisorData(months);
  const loading = alerts.isLoading || followups.isLoading || profiles.isLoading;
  const failure = alerts.error || followups.error || profiles.error;

  const model = useMemo(() => {
    const now = new Date();
    const alertRows = alerts.data ?? [];
    const followRows = followups.data ?? [];
    const profileMap = new Map((profiles.data ?? []).map((p) => [p.id, p]));

    const followupCount = new Map<string, number>();
    for (const f of followRows) {
      followupCount.set(f.alert_id, (followupCount.get(f.alert_id) ?? 0) + 1);
    }

    const byAdvisor = new Map<string, AdvisorStats>();
    const advisorOptions = new Map<string, string>();
    const trendMonths: string[] = [];
    const cursor = new Date(since);
    while (cursor <= now) {
      trendMonths.push(monthKey(cursor));
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    const trend = new Map<
      string,
      {
        month: string;
        opened: number;
        closed: number;
        overdue: number;
        red: number;
        amber: number;
        green: number;
      }
    >(
      trendMonths.map((m) => [
        m,
        { month: m, opened: 0, closed: 0, overdue: 0, red: 0, amber: 0, green: 0 },
      ]),
    );

    for (const a of alertRows) {
      const prof = a.assigned_to ? profileMap.get(a.assigned_to) : undefined;
      const name =
        prof?.full_name?.trim() ||
        prof?.email ||
        a.advisor?.trim() ||
        a.support_programmes?.support_officer?.trim() ||
        "Unassigned";
      const key =
        a.assigned_to ??
        (a.advisor?.trim() || a.support_programmes?.support_officer?.trim() || "unassigned");
      advisorOptions.set(key, name);

      const band = (a.band ?? "green").toLowerCase();
      if (bandFilter !== "all" && band !== bandFilter) continue;
      if (advisorFilter !== "all" && key !== advisorFilter) continue;

      if (!byAdvisor.has(key)) {
        byAdvisor.set(
          key,
          emptyAdvisor(
            key,
            name,
            prof?.email ??
              (key === "unassigned" ? "No advisor assigned" : "Student Success Advisor"),
          ),
        );
      }
      const g = byAdvisor.get(key)!;

      const created = new Date(a.created_at);
      const closedAt = a.closed_at ? new Date(a.closed_at) : null;
      const sla = slaFor(band);
      const deadline = a.respond_by
        ? new Date(`${a.respond_by}T23:59:59Z`)
        : new Date(created.getTime() + sla.hours * 3_600_000);
      const required = a.required_followups ?? 0;
      const logged = followupCount.get(a.id) ?? 0;
      const isOpen = !closedAt && a.status !== "closed";
      const breached = closedAt ? closedAt > deadline : now > deadline;

      if (a.support_programmes?.student_id) g.students.add(a.support_programmes.student_id);
      g.total += 1;
      if (band === "red") g.red += 1;
      else if (band === "amber") g.amber += 1;
      else g.green += 1;
      g.followups += logged;
      g.requiredFollowups += required;
      if (logged >= required) g.compliantAlerts += 1;
      if (a.escalated) g.escalated += 1;

      if (band === "red") {
        g.sla48Total += 1;
        if (breached) g.sla48Breach += 1;
      } else if (band === "amber") {
        g.sla7Total += 1;
        if (breached) g.sla7Breach += 1;
      } else {
        g.sla30Total += 1;
        if (breached) g.sla30Breach += 1;
      }

      if (isOpen) {
        g.open += 1;
        if (breached) g.overdue += 1;
        else if (deadline.getTime() - now.getTime() < 48 * 3_600_000) g.dueSoon += 1;
      } else if (closedAt) {
        g.closed += 1;
        g.closeDays.push(Math.max(0, (closedAt.getTime() - created.getTime()) / 86_400_000));
        if (breached) g.lateClosed += 1;
        else g.onTimeClosed += 1;
      }

      const bucket = trend.get(monthKey(created));
      if (bucket) {
        bucket.opened += 1;
        if (band === "red") bucket.red += 1;
        else if (band === "amber") bucket.amber += 1;
        else bucket.green += 1;
        if (breached) bucket.overdue += 1;
      }
      if (closedAt) {
        const cb = trend.get(monthKey(closedAt));
        if (cb) cb.closed += 1;
      }
    }

    const rows = [...byAdvisor.values()].sort(
      (a, b) => b.overdue - a.overdue || b.total - a.total || a.name.localeCompare(b.name),
    );

    const totals = emptyAdvisor("all", "All advisors", "Portfolio total");
    for (const g of rows) {
      g.students.forEach((s) => totals.students.add(s));
      totals.total += g.total;
      totals.red += g.red;
      totals.amber += g.amber;
      totals.green += g.green;
      totals.open += g.open;
      totals.closed += g.closed;
      totals.overdue += g.overdue;
      totals.dueSoon += g.dueSoon;
      totals.escalated += g.escalated;
      totals.onTimeClosed += g.onTimeClosed;
      totals.lateClosed += g.lateClosed;
      totals.sla48Total += g.sla48Total;
      totals.sla48Breach += g.sla48Breach;
      totals.sla7Total += g.sla7Total;
      totals.sla7Breach += g.sla7Breach;
      totals.sla30Total += g.sla30Total;
      totals.sla30Breach += g.sla30Breach;
      totals.followups += g.followups;
      totals.requiredFollowups += g.requiredFollowups;
      totals.compliantAlerts += g.compliantAlerts;
      totals.closeDays.push(...g.closeDays);
    }

    return {
      rows,
      totals,
      advisorOptions: [...advisorOptions.entries()].sort((a, b) => a[1].localeCompare(b[1])),
      trend: trendMonths.map((m) => ({ ...trend.get(m)!, label: monthShort(m) })),
    };
  }, [alerts.data, followups.data, profiles.data, since, bandFilter, advisorFilter]);

  const slaCompliance = (g: AdvisorStats) => {
    const breach = g.sla48Breach + g.sla7Breach + g.sla30Breach;
    return g.total ? ((g.total - breach) / g.total) * 100 : 100;
  };
  const completion = (g: AdvisorStats) => (g.total ? (g.compliantAlerts / g.total) * 100 : 0);

  const cols: ExportCol<AdvisorStats>[] = [
    { header: "Advisor", value: (r) => r.name },
    { header: "Students", value: (r) => r.students.size },
    { header: "Alerts", value: (r) => r.total },
    { header: "Red (48h)", value: (r) => `${r.sla48Total} (${r.sla48Breach} breached)` },
    { header: "Amber (7d)", value: (r) => `${r.sla7Total} (${r.sla7Breach} breached)` },
    { header: "Green (30d)", value: (r) => `${r.sla30Total} (${r.sla30Breach} breached)` },
    { header: "Open", value: (r) => r.open },
    { header: "Overdue", value: (r) => r.overdue },
    { header: "Due within 48h", value: (r) => r.dueSoon },
    { header: "Closed", value: (r) => r.closed },
    { header: "Closed on time", value: (r) => r.onTimeClosed },
    { header: "SLA compliance", value: (r) => pct(slaCompliance(r)) },
    { header: "Follow-up completion", value: (r) => pct(completion(r)) },
    {
      header: "Avg days to close",
      value: (r) => (r.closeDays.length ? avg(r.closeDays).toFixed(1) : "—"),
    },
    { header: "Escalated", value: (r) => r.escalated },
  ];

  const kpis = [
    {
      label: "Alerts in period",
      value: num(model.totals.total),
      hint: `${model.totals.red} red · ${model.totals.amber} amber · ${model.totals.green} green`,
    },
    {
      label: "Open now",
      value: num(model.totals.open),
      hint: `${model.totals.dueSoon} due within 48h`,
    },
    {
      label: "Overdue",
      value: num(model.totals.overdue),
      hint: `${model.totals.escalated} escalated`,
    },
    {
      label: "SLA compliance",
      value: pct(slaCompliance(model.totals)),
      hint: `${model.totals.onTimeClosed} closed on time`,
    },
    {
      label: "Advisors active",
      value: num(model.rows.length),
      hint: `${num(model.totals.students.size)} students covered`,
    },
  ];

  const exportCsv = () => {
    if (!model.rows.length) return toast.error("No advisor activity to export yet.");
    downloadCSV(`thrive-advisor-sla-last-${months}-months`, model.rows, cols);
  };

  const exportPdf = async () => {
    if (!model.rows.length) return toast.error("No advisor activity to export yet.");
    try {
      await downloadPDF(
        `thrive-advisor-sla-last-${months}-months`,
        "Grow-Link Thrive — advisor workload & SLA",
        model.rows,
        cols,
        {
          subtitle: `Last ${months} months · risk alert volume, SLA status and overdue follow-ups per advisor`,
          kpis,
          notes: {
            title: "SLA definitions",
            body: "Red alerts must be actioned within 48 hours, Amber within 7 days and Green within 30 days of being raised. An alert breaches SLA when it is still open past its deadline, or was closed after it. SLA compliance is the share of an advisor's alerts that did not breach.",
          },
        },
      );
      toast.success("Advisor SLA report downloaded.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not build the PDF.");
    }
  };

  const slaCell = (total: number, breach: number, label: string) => (
    <div className="text-right">
      <div className="font-medium">{num(total)}</div>
      <div className={`text-xs ${breach > 0 ? "text-destructive" : "text-muted-foreground"}`}>
        {breach > 0 ? `${breach} past ${label}` : `all within ${label}`}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Thrive advisor workload & SLA"
        description="Per-advisor risk alert volume, 48h/7d/30d response deadlines, overdue counts and month-on-month trends."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Reporting window</CardTitle>
          <CardDescription>
            Choose how far back to look and narrow to a single risk band or advisor.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="adv-window">Period</Label>
            <Select value={String(months)} onValueChange={(v) => setMonths(Number(v))}>
              <SelectTrigger id="adv-window">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[3, 6, 12, 24].map((m) => (
                  <SelectItem key={m} value={String(m)}>
                    Last {m} months
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adv-band">Risk band</Label>
            <Select value={bandFilter} onValueChange={setBandFilter}>
              <SelectTrigger id="adv-band">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All bands</SelectItem>
                <SelectItem value="red">Red — 48h</SelectItem>
                <SelectItem value="amber">Amber — 7 days</SelectItem>
                <SelectItem value="green">Green — 30 days</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adv-advisor">Advisor</Label>
            <Select value={advisorFilter} onValueChange={setAdvisorFilter}>
              <SelectTrigger id="adv-advisor">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All advisors</SelectItem>
                {model.advisorOptions.map(([id, name]) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <FileSpreadsheet className="mr-2 h-4 w-4" aria-hidden="true" />
              CSV
            </Button>
            <Button variant="outline" size="sm" onClick={exportPdf}>
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              PDF
            </Button>
          </div>
        </CardContent>
      </Card>

      {failure ? (
        <Card>
          <CardContent className="p-6 text-sm text-destructive">
            Could not load advisor data: {(failure as Error).message}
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

      <Tabs defaultValue="trend">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="trend">Trends</TabsTrigger>
          <TabsTrigger value="workload">Advisor workload</TabsTrigger>
        </TabsList>

        <TabsContent value="trend" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                <CalendarDays className="mr-2 inline h-4 w-4" aria-hidden="true" />
                Alerts opened, closed and breached
              </CardTitle>
              <CardDescription>Month-on-month movement across the selected window.</CardDescription>
            </CardHeader>
            <CardContent className="h-[300px]">
              {loading ? (
                <Skeleton className="h-full w-full" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={model.trend}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis dataKey="label" fontSize={12} />
                    <YAxis allowDecimals={false} fontSize={12} />
                    <ReTooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="opened"
                      name="Opened"
                      stroke="hsl(var(--primary))"
                      strokeWidth={2}
                    />
                    <Line
                      type="monotone"
                      dataKey="closed"
                      name="Closed"
                      stroke="hsl(var(--chart-2, var(--muted-foreground)))"
                      strokeWidth={2}
                    />
                    <Line
                      type="monotone"
                      dataKey="overdue"
                      name="SLA breached"
                      stroke="hsl(var(--destructive))"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Risk band mix by month</CardTitle>
              <CardDescription>
                Red (48h), Amber (7 days) and Green (30 days) alerts raised.
              </CardDescription>
            </CardHeader>
            <CardContent className="h-[280px]">
              {loading ? (
                <Skeleton className="h-full w-full" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={model.trend}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis dataKey="label" fontSize={12} />
                    <YAxis allowDecimals={false} fontSize={12} />
                    <ReTooltip />
                    <Legend />
                    <Bar dataKey="red" name="Red" stackId="b" fill="hsl(var(--destructive))" />
                    <Bar dataKey="amber" name="Amber" stackId="b" fill="hsl(var(--accent))" />
                    <Bar dataKey="green" name="Green" stackId="b" fill="hsl(var(--primary))" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="workload" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                <Users className="mr-2 inline h-4 w-4" aria-hidden="true" />
                Alert volume per advisor
              </CardTitle>
              <CardDescription>
                Open vs closed load, with overdue alerts highlighted.
              </CardDescription>
            </CardHeader>
            <CardContent className="h-[300px]">
              {loading ? (
                <Skeleton className="h-full w-full" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={model.rows.slice(0, 12).map((r) => ({
                      name: r.name,
                      open: r.open,
                      closed: r.closed,
                      overdue: r.overdue,
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis
                      dataKey="name"
                      fontSize={11}
                      interval={0}
                      angle={-15}
                      textAnchor="end"
                      height={60}
                    />
                    <YAxis allowDecimals={false} fontSize={12} />
                    <ReTooltip />
                    <Legend />
                    <Bar dataKey="open" name="Open" fill="hsl(var(--primary))" />
                    <Bar dataKey="closed" name="Closed" fill="hsl(var(--muted-foreground))" />
                    <Bar dataKey="overdue" name="Overdue" fill="hsl(var(--destructive))" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Advisor SLA scorecard</CardTitle>
              <CardDescription>
                Red must be actioned within 48 hours, Amber within 7 days, Green within 30 days.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Advisor</TableHead>
                    <TableHead className="text-right">Students</TableHead>
                    <TableHead className="text-right">Alerts</TableHead>
                    <TableHead className="text-right">Red · 48h</TableHead>
                    <TableHead className="text-right">Amber · 7d</TableHead>
                    <TableHead className="text-right">Green · 30d</TableHead>
                    <TableHead className="text-right">Open</TableHead>
                    <TableHead className="text-right">Overdue</TableHead>
                    <TableHead className="text-right">Avg close (days)</TableHead>
                    <TableHead className="w-[160px]">SLA compliance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={10}>
                        <Skeleton className="h-24 w-full" />
                      </TableCell>
                    </TableRow>
                  ) : model.rows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} className="text-center text-sm text-muted-foreground">
                        No Thrive risk alerts in the selected window.
                      </TableCell>
                    </TableRow>
                  ) : (
                    model.rows.map((r) => (
                      <TableRow key={r.key}>
                        <TableCell>
                          <div className="font-medium">{r.name}</div>
                          <div className="text-xs text-muted-foreground">{r.detail}</div>
                        </TableCell>
                        <TableCell className="text-right">{num(r.students.size)}</TableCell>
                        <TableCell className="text-right font-medium">{num(r.total)}</TableCell>
                        <TableCell>{slaCell(r.sla48Total, r.sla48Breach, "48h")}</TableCell>
                        <TableCell>{slaCell(r.sla7Total, r.sla7Breach, "7d")}</TableCell>
                        <TableCell>{slaCell(r.sla30Total, r.sla30Breach, "30d")}</TableCell>
                        <TableCell className="text-right">
                          {num(r.open)}
                          {r.dueSoon > 0 ? (
                            <div className="text-xs text-muted-foreground">
                              {r.dueSoon} due soon
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right">
                          {r.overdue > 0 ? (
                            <Badge variant="destructive">
                              <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />
                              {r.overdue}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {r.closeDays.length ? avg(r.closeDays).toFixed(1) : "—"}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Progress
                              value={slaCompliance(r)}
                              className="h-2"
                              aria-label={`SLA compliance for ${r.name}`}
                            />
                            <span className="w-12 text-right text-xs tabular-nums">
                              {pct(slaCompliance(r))}
                            </span>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
