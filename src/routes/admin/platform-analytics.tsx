import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { downloadCSV, downloadPDF, type ExportCol } from "@/lib/table-export";
import { ROLE_LABELS, type AppRole } from "@/lib/rbac";
import { Download, Loader2, Users, Eye, Repeat, MousePointerClick } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/platform-analytics")({
  head: () => ({
    meta: [
      { title: "Platform analytics & partner reach — Grow-Link" },
      { name: "description", content: "Registration growth, engagement, return visits and audience profile for commercial partners." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="platform_analytics">
      <PlatformAnalyticsPage />
    </RequireModule>
  ),
});

type Bucket = { label: string; count: number };
type Overview = {
  range: { from: string; to: string };
  totals: {
    total_users: number;
    total_students: number;
    new_users: number;
    page_views: number;
    sessions: number;
    active_users: number;
  };
  daily: Array<{ day: string; signups: number; page_views: number; sessions: number; active_users: number }>;
  roles: Array<{ role: string; count: number }>;
  returning: {
    one_day: number;
    two_three: number;
    four_nine: number;
    ten_plus: number;
    returning_users: number;
    avg_days: number;
  };
  top_pages: Array<{ path: string; views: number; sessions: number }>;
  devices: Array<{ device: string; sessions: number }>;
  audience_university: Bucket[];
  audience_year: Bucket[];
  audience_province: Bucket[];
  audience_type: Bucket[];
  apply_funnel: Array<{ event: string; count: number }>;
  opportunity_funnel: { impressions: number; views: number; clicks: number };
  opportunity_applications: number;
};

const RANGES = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "365", label: "Last 12 months" },
];

const PIE_COLORS = [
  "var(--primary)",
  "var(--accent)",
  "var(--muted-foreground)",
  "var(--success)",
  "var(--gold)",
  "var(--violet)",
];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const nf = (n: number) => (n ?? 0).toLocaleString("en-ZA");
const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 1000) / 10}%` : "—");

const APPLY_LABELS: Record<string, string> = {
  apply_click: "Apply clicked",
  apply_signin_required: "Sign-in required",
  apply_return_after_auth: "Returned after sign-in",
  apply_form_view: "Application form opened",
  apply_submitted: "Application submitted",
};

function Kpi({ icon: Icon, label, value, hint }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; hint?: string }) {
  return (
    <Card className="shadow-soft">
      <CardContent className="p-4">
        <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
          <Icon className="h-3.5 w-3.5" />
          {label}
        </div>
        <p className="mt-2 font-serif text-2xl font-semibold">{value}</p>
        {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

function BucketTable({ title, rows }: { title: string; rows: Bucket[] }) {
  const total = rows.reduce((a, r) => a + Number(r.count), 0);
  return (
    <Card className="shadow-soft">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{nf(total)} student profiles</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Segment</TableHead>
              <TableHead className="text-right">Students</TableHead>
              <TableHead className="text-right">Share</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow><TableCell colSpan={3} className="text-sm text-muted-foreground">No data yet</TableCell></TableRow>
            ) : rows.map((r) => (
              <TableRow key={r.label}>
                <TableCell>{r.label}</TableCell>
                <TableCell className="text-right">{nf(Number(r.count))}</TableCell>
                <TableCell className="text-right text-muted-foreground">{pct(Number(r.count), total)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function PlatformAnalyticsPage() {
  const [range, setRange] = useState("30");
  const [exporting, setExporting] = useState(false);

  const { from, to } = useMemo(() => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - (Number(range) - 1));
    return { from: iso(start), to: iso(end) };
  }, [range]);

  const q = useQuery({
    queryKey: ["platform-usage-overview", from, to],
    queryFn: async (): Promise<Overview> => {
      const { data, error } = await supabase.rpc(
        "platform_usage_overview" as never,
        { _from: from, _to: to } as never,
      );
      if (error) throw error;
      return data as unknown as Overview;
    },
  });

  const d = q.data;
  const rangeLabel = RANGES.find((r) => r.value === range)?.label ?? "";

  const daily = (d?.daily ?? []).map((r) => ({
    ...r,
    label: new Date(r.day).toLocaleDateString("en-ZA", { day: "2-digit", month: "short" }),
  }));

  const returnBuckets = d
    ? [
        { label: "1 day only", count: d.returning.one_day },
        { label: "2–3 days", count: d.returning.two_three },
        { label: "4–9 days", count: d.returning.four_nine },
        { label: "10+ days", count: d.returning.ten_plus },
      ]
    : [];

  const activeTotal = returnBuckets.reduce((a, r) => a + Number(r.count), 0);
  const oppFunnel = d?.opportunity_funnel ?? { impressions: 0, views: 0, clicks: 0 };

  const cols: ExportCol<{ metric: string; value: string }>[] = [
    { header: "Metric", value: (r) => r.metric },
    { header: "Value", value: (r) => r.value },
  ];

  const exportRows = useMemo(() => {
    if (!d) return [];
    const rows: Array<{ metric: string; value: string }> = [
      { metric: "Reporting period", value: `${d.range.from} → ${d.range.to}` },
      { metric: "Registered users (all time)", value: nf(d.totals.total_users) },
      { metric: "Students (all time)", value: nf(d.totals.total_students) },
      { metric: "New registrations (period)", value: nf(d.totals.new_users) },
      { metric: "Page views (period)", value: nf(d.totals.page_views) },
      { metric: "Sessions (period)", value: nf(d.totals.sessions) },
      { metric: "Signed-in active users (period)", value: nf(d.totals.active_users) },
      { metric: "Returning users (2+ days)", value: nf(d.returning.returning_users) },
      { metric: "Average active days per user", value: String(d.returning.avg_days) },
      { metric: "Opportunity impressions", value: nf(oppFunnel.impressions) },
      { metric: "Opportunity views", value: nf(oppFunnel.views) },
      { metric: "Opportunity clicks", value: nf(oppFunnel.clicks) },
      { metric: "Opportunity applications", value: nf(d.opportunity_applications) },
    ];
    for (const r of d.roles) rows.push({ metric: `Users — ${ROLE_LABELS[r.role as AppRole] ?? r.role}`, value: nf(Number(r.count)) });
    for (const r of d.audience_university) rows.push({ metric: `Institution — ${r.label}`, value: nf(Number(r.count)) });
    for (const r of d.audience_year) rows.push({ metric: `Year of study — ${r.label}`, value: nf(Number(r.count)) });
    for (const r of d.audience_province) rows.push({ metric: `Province — ${r.label}`, value: nf(Number(r.count)) });
    for (const r of d.top_pages) rows.push({ metric: `Top page — ${r.path}`, value: `${nf(Number(r.views))} views` });
    return rows;
  }, [d, oppFunnel]);

  const kpis = d
    ? [
        { label: "Registered users", value: nf(d.totals.total_users), hint: `${nf(d.totals.total_students)} students` },
        { label: "New registrations", value: nf(d.totals.new_users), hint: rangeLabel },
        { label: "Sessions", value: nf(d.totals.sessions), hint: `${nf(d.totals.page_views)} page views` },
        { label: "Returning users", value: nf(d.returning.returning_users), hint: `${d.returning.avg_days} avg active days` },
      ]
    : [];

  const doExport = async (kind: "csv" | "pdf") => {
    if (!d) return;
    const name = `grow-link-platform-analytics-${from}-to-${to}`;
    if (kind === "csv") { downloadCSV(name, exportRows, cols); return; }
    setExporting(true);
    try {
      await downloadPDF(name, "Platform reach & engagement", exportRows, cols, {
        subtitle: rangeLabel,
        kpis,
        funnel: [
          { label: "Impressions", count: Number(oppFunnel.impressions) },
          { label: "Views", count: Number(oppFunnel.views) },
          { label: "Clicks", count: Number(oppFunnel.clicks) },
          { label: "Applications", count: Number(d.opportunity_applications) },
        ],
        funnelTitle: "Opportunity funnel",
        notes: {
          title: "Partner summary",
          body: `Grow-Link reached ${nf(d.totals.sessions)} sessions and ${nf(d.totals.page_views)} page views over ${rangeLabel.toLowerCase()}, with ${nf(d.totals.new_users)} new registrations and ${nf(d.returning.returning_users)} users returning on more than one day (average ${d.returning.avg_days} active days per user).`,
        },
      });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform analytics"
        description="Audience reach, engagement and return behaviour — the commercial data pack for partners and advertisers."
      />

      <div className="flex flex-wrap items-center gap-2">
        <Select value={range} onValueChange={setRange}>
          <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            {RANGES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Badge variant="secondary">{from} → {to}</Badge>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" disabled={!d} onClick={() => void doExport("csv")}>
            <Download className="mr-1.5 h-4 w-4" /> CSV
          </Button>
          <Button size="sm" disabled={!d || exporting} onClick={() => void doExport("pdf")}>
            {exporting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}
            Partner PDF
          </Button>
        </div>
      </div>

      {q.isLoading ? (
        <div className="p-8 text-sm text-muted-foreground">Loading analytics…</div>
      ) : q.error ? (
        <Card className="p-6 text-sm text-destructive">{(q.error as Error).message}</Card>
      ) : d ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi icon={Users} label="Registered users" value={nf(d.totals.total_users)} hint={`${nf(d.totals.total_students)} students`} />
            <Kpi icon={Users} label="New registrations" value={nf(d.totals.new_users)} hint={rangeLabel} />
            <Kpi icon={Eye} label="Sessions" value={nf(d.totals.sessions)} hint={`${nf(d.totals.page_views)} page views`} />
            <Kpi icon={Repeat} label="Returning users" value={nf(d.returning.returning_users)} hint={`${d.returning.avg_days} avg active days`} />
          </div>

          <Tabs defaultValue="growth">
            <TabsList className="flex-wrap">
              <TabsTrigger value="growth">Growth</TabsTrigger>
              <TabsTrigger value="engagement">Engagement</TabsTrigger>
              <TabsTrigger value="audience">Audience profile</TabsTrigger>
              <TabsTrigger value="funnel">Opportunity funnel</TabsTrigger>
            </TabsList>

            <TabsContent value="growth" className="space-y-4 pt-4">
              <Card className="shadow-soft">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Registrations over time</CardTitle>
                  <CardDescription>New accounts created per day</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={daily}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={16} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <RTooltip />
                      <Area type="monotone" dataKey="signups" name="Sign-ups" stroke="var(--primary)" fill="color-mix(in oklab, var(--primary) 20%, transparent)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <Card className="shadow-soft">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Users by role</CardTitle>
                  <CardDescription>Who makes up the Grow-Link audience</CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead>Role</TableHead><TableHead className="text-right">Users</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {d.roles.map((r) => (
                        <TableRow key={r.role}>
                          <TableCell>{ROLE_LABELS[r.role as AppRole] ?? r.role}</TableCell>
                          <TableCell className="text-right">{nf(Number(r.count))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="engagement" className="space-y-4 pt-4">
              <Card className="shadow-soft">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Sessions & page views</CardTitle>
                  <CardDescription>Daily platform activity</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={daily}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={16} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <RTooltip />
                      <Legend />
                      <Area type="monotone" dataKey="sessions" name="Sessions" stroke="var(--primary)" fill="color-mix(in oklab, var(--primary) 20%, transparent)" />
                      <Area type="monotone" dataKey="page_views" name="Page views" stroke="var(--accent)" fill="color-mix(in oklab, var(--accent) 20%, transparent)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="shadow-soft">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">How often students come back</CardTitle>
                    <CardDescription>Active days per signed-in user in this period</CardDescription>
                  </CardHeader>
                  <CardContent className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={returnBuckets}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                        <RTooltip />
                        <Bar dataKey="count" name="Users" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card className="shadow-soft">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Devices</CardTitle>
                    <CardDescription>Sessions by device type</CardDescription>
                  </CardHeader>
                  <CardContent className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={d.devices.map((x) => ({ name: x.device, value: Number(x.sessions) }))} dataKey="value" nameKey="name" outerRadius={80} label>
                          {d.devices.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                        </Pie>
                        <RTooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </div>

              <Card className="shadow-soft">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Most visited pages</CardTitle>
                  <CardDescription>Best inventory for partner placements</CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead>Page</TableHead><TableHead className="text-right">Views</TableHead><TableHead className="text-right">Sessions</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {d.top_pages.length === 0 ? (
                        <TableRow><TableCell colSpan={3} className="text-sm text-muted-foreground">No page views recorded yet — data starts accumulating from now.</TableCell></TableRow>
                      ) : d.top_pages.map((p) => (
                        <TableRow key={p.path}>
                          <TableCell className="font-mono text-xs">{p.path}</TableCell>
                          <TableCell className="text-right">{nf(Number(p.views))}</TableCell>
                          <TableCell className="text-right">{nf(Number(p.sessions))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="audience" className="grid gap-4 pt-4 lg:grid-cols-2">
              <BucketTable title="By institution" rows={d.audience_university} />
              <BucketTable title="By province" rows={d.audience_province} />
              <BucketTable title="By year of study" rows={d.audience_year} />
              <BucketTable title="By student type" rows={d.audience_type} />
            </TabsContent>

            <TabsContent value="funnel" className="space-y-4 pt-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Kpi icon={Eye} label="Impressions" value={nf(Number(oppFunnel.impressions))} />
                <Kpi icon={Eye} label="Detail views" value={nf(Number(oppFunnel.views))} hint={pct(Number(oppFunnel.views), Number(oppFunnel.impressions))} />
                <Kpi icon={MousePointerClick} label="Apply clicks" value={nf(Number(oppFunnel.clicks))} hint={pct(Number(oppFunnel.clicks), Number(oppFunnel.views))} />
                <Kpi icon={Users} label="Applications" value={nf(Number(d.opportunity_applications))} />
              </div>

              <Card className="shadow-soft">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Accommodation apply funnel</CardTitle>
                  <CardDescription>Housing intake steps in this period</CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead>Step</TableHead><TableHead className="text-right">Events</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {d.apply_funnel.length === 0 ? (
                        <TableRow><TableCell colSpan={2} className="text-sm text-muted-foreground">No apply activity in this period.</TableCell></TableRow>
                      ) : d.apply_funnel.map((f) => (
                        <TableRow key={f.event}>
                          <TableCell>{APPLY_LABELS[f.event] ?? f.event}</TableCell>
                          <TableCell className="text-right">{nf(Number(f.count))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>

          <p className="text-xs text-muted-foreground">
            Engagement figures count privacy-safe page views and sessions only — no personal details are stored in the tracking table. Signed-in activity is used to measure return visits ({nf(activeTotal)} users active in this period).
          </p>
        </>
      ) : null}
    </div>
  );
}
