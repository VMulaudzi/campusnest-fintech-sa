import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import {
  getMaintenanceIntel,
  type Hotspot,
  type MaintenanceIntel,
} from "@/lib/maintenance-insights.functions";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, Activity, Download } from "lucide-react";
import { downloadCSV } from "@/lib/table-export";
import {
  MaintenanceForecastFeedback,
  type FeedbackTarget,
} from "@/components/maintenance-forecast-feedback";
import { MaintenanceDigestCard } from "@/components/maintenance-digest-card";
import { MaintenanceAlertCard } from "@/components/maintenance-alert-card";
import { BuildingDrilldownDialog } from "@/components/maintenance-building-drilldown-dialog";
import { BuildingRankingPanel } from "@/components/maintenance-building-ranking-panel";

export const Route = createFileRoute("/admin/maintenance-insights")({
  head: () => ({
    meta: [
      { title: "Maintenance demand insights — Grow-Link" },
      {
        name: "description",
        content:
          "See which rooms, items, common areas and services drive maintenance demand across your buildings.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="maintenance">
      <MaintenanceInsightsPage />
    </RequireModule>
  ),
});

const CATEGORY_LABELS: Record<string, string> = {
  electrical: "Electrical",
  plumbing: "Plumbing",
  hot_water: "Hot water",
  cleaning: "Cleaning",
  waste: "Waste & bins",
  doors_windows: "Doors & windows",
  appliances: "Appliances",
  carpentry: "Carpentry",
  security: "Security",
  other: "Other",
};
const catLabel = (c: string | null) => (c ? (CATEGORY_LABELS[c] ?? c) : "—");
const money = (n: number) => `R${n.toLocaleString("en-ZA", { maximumFractionDigits: 0 })}`;

function riskBadge(score: number) {
  if (score >= 60) return { label: "High demand", variant: "destructive" as const };
  if (score >= 30) return { label: "Watch", variant: "secondary" as const };
  return { label: "Stable", variant: "outline" as const };
}

function HotspotTable({ rows, unitLabel }: { rows: Hotspot[]; unitLabel: string }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No requests recorded for this period.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <caption className="sr-only">{unitLabel} ranked by maintenance demand</caption>
        <thead>
          <tr className="border-b text-left text-xs uppercase text-muted-foreground">
            <th scope="col" className="py-2 pr-3">
              {unitLabel}
            </th>
            <th scope="col" className="py-2 pr-3">
              Building
            </th>
            <th scope="col" className="py-2 pr-3">
              Requests
            </th>
            <th scope="col" className="py-2 pr-3">
              Open
            </th>
            <th scope="col" className="py-2 pr-3">
              Repeat issues
            </th>
            <th scope="col" className="py-2 pr-3">
              Avg days to close
            </th>
            <th scope="col" className="py-2 pr-3">
              Last reported
            </th>
            <th scope="col" className="py-2 pr-3">
              Main item
            </th>
            <th scope="col" className="py-2 pr-3">
              Spend
            </th>
            <th scope="col" className="py-2">
              Demand
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const badge = riskBadge(r.riskScore);
            return (
              <tr key={r.key} className="border-b last:border-0">
                <td className="py-2 pr-3 font-medium">{r.label}</td>
                <td className="py-2 pr-3 text-muted-foreground">{r.building}</td>
                <td className="py-2 pr-3">{r.total}</td>
                <td className="py-2 pr-3">{r.open}</td>
                <td className="py-2 pr-3">{r.repeats}</td>
                <td className="py-2 pr-3">{r.avgDaysToClose ?? "—"}</td>
                <td className="py-2 pr-3">
                  {r.lastReportedDays === null ? "—" : `${r.lastReportedDays}d ago`}
                </td>
                <td className="py-2 pr-3">{catLabel(r.topCategory)}</td>
                <td className="py-2 pr-3">{money(r.cost)}</td>
                <td className="py-2">
                  <Badge variant={badge.variant}>
                    {badge.label} · {r.riskScore}
                  </Badge>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs uppercase text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-semibold">{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function MaintenanceInsightsPage() {
  const run = useServerFn(getMaintenanceIntel);
  const [months, setMonths] = useState("12");
  const [drillId, setDrillId] = useState<string | null>(null);
  const [accommodationId, setAccommodationId] = useState("all");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ intel: MaintenanceIntel; analysis: string } | null>(null);

  const accs = useQuery({
    queryKey: ["maintenance-intel-accs"],
    queryFn: async () =>
      (await supabase.from("accommodations").select("id, name").order("name")).data ?? [],
  });

  const generate = async () => {
    setBusy(true);
    try {
      const res = await run({ data: { months: Number(months), accommodationId } });
      setResult(res);
    } finally {
      setBusy(false);
    }
  };

  const intel = result?.intel;

  const accById = new Map((accs.data ?? []).map((a) => [a.name, a.id]));
  const idFor = (buildingName: string) =>
    accommodationId !== "all" ? accommodationId : (accById.get(buildingName) ?? null);

  const feedbackTargets: FeedbackTarget[] = intel
    ? [
        ...intel.buildings.map((b) => ({
          type: "building" as const,
          key: b.id,
          label: b.building,
          building: b.building,
          score: b.riskScore,
          accommodationId: b.id,
        })),
        ...intel.rooms.map((r) => ({
          type: "room" as const,
          key: r.key,
          label: r.label,
          building: r.building,
          score: r.riskScore,
          accommodationId: idFor(r.building),
        })),
        ...intel.commonAreas.map((r) => ({
          type: "common_area" as const,
          key: r.key,
          label: r.label,
          building: r.building,
          score: r.riskScore,
          accommodationId: idFor(r.building),
        })),
      ]
    : [];

  const exportBuildings = () => {
    if (!intel) return;
    downloadCSV(
      `growlink-maintenance-by-building-${new Date().toISOString().slice(0, 10)}`,
      intel.buildings,
      [
        { header: "Building", value: (b) => b.building },
        { header: "Total issues", value: (b) => b.total },
        { header: "Open", value: (b) => b.open },
        { header: "Closed", value: (b) => b.closed },
        { header: "Urgent", value: (b) => b.urgent },
        { header: "Avg days to close", value: (b) => b.avgDaysToClose ?? "" },
        { header: "Top issue", value: (b) => catLabel(b.topCategory) },
        { header: "Top issue count", value: (b) => b.topCategoryCount },
        { header: "Spend (R)", value: (b) => b.cost },
        { header: "Demand score", value: (b) => b.riskScore },
      ],
    );
  };

  const exportRooms = () => {
    if (!intel) return;
    downloadCSV(
      `growlink-maintenance-demand-${new Date().toISOString().slice(0, 10)}`,
      [...intel.rooms, ...intel.commonAreas],
      [
        { header: "Location", value: (r) => r.label },
        { header: "Building", value: (r) => r.building },
        { header: "Requests", value: (r) => r.total },
        { header: "Open", value: (r) => r.open },
        { header: "Repeat issues", value: (r) => r.repeats },
        { header: "Avg days to close", value: (r) => r.avgDaysToClose ?? "" },
        { header: "Last reported (days)", value: (r) => r.lastReportedDays ?? "" },
        { header: "Main item", value: (r) => catLabel(r.topCategory) },
        { header: "Spend (R)", value: (r) => r.cost },
        { header: "Demand score", value: (r) => r.riskScore },
      ],
    );
  };

  return (
    <div className="p-4 md:p-6">
      <PageHeader
        title="Maintenance demand insights"
        description="Rank buildings, rooms, items, common areas and services by maintenance demand, and see what is likely to break next."
        actions={
          intel ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={exportBuildings}>
                <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                Buildings CSV
              </Button>
              <Button variant="outline" onClick={exportRooms}>
                <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                Hotspots CSV
              </Button>
            </div>
          ) : undefined
        }
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-base">Run an analysis</CardTitle>
          <CardDescription>Only buildings linked to your account are included.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="min-w-[180px] flex-1">
            <label htmlFor="mi-building" className="mb-1 block text-xs text-muted-foreground">
              Building
            </label>
            <Select value={accommodationId} onValueChange={setAccommodationId}>
              <SelectTrigger id="mi-building">
                <SelectValue placeholder="All buildings" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All buildings</SelectItem>
                {(accs.data ?? []).map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-[150px]">
            <label htmlFor="mi-window" className="mb-1 block text-xs text-muted-foreground">
              Period
            </label>
            <Select value={months} onValueChange={setMonths}>
              <SelectTrigger id="mi-window">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="3">Last 3 months</SelectItem>
                <SelectItem value="6">Last 6 months</SelectItem>
                <SelectItem value="12">Last 12 months</SelectItem>
                <SelectItem value="24">Last 24 months</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => void generate()} disabled={busy}>
            {busy ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Activity className="mr-2 h-4 w-4" aria-hidden="true" />
            )}
            {busy ? "Analysing…" : "Analyse demand"}
          </Button>
        </CardContent>
      </Card>

      <div className="mb-6 space-y-6">
        <MaintenanceAlertCard />
        <MaintenanceDigestCard />
      </div>

      <BuildingDrilldownDialog
        accommodationId={drillId}
        months={Number(months)}
        open={!!drillId}
        onOpenChange={(v) => !v && setDrillId(null)}
      />

      <div aria-live="polite">
        {intel && (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Kpi
                label="Requests"
                value={String(intel.totals.requests)}
                hint={`Since ${intel.window.from}`}
              />
              <Kpi
                label="Still open"
                value={String(intel.totals.open)}
                hint={`${intel.totals.urgent} urgent`}
              />
              <Kpi
                label="Avg days to close"
                value={
                  intel.totals.avgDaysToClose === null ? "—" : String(intel.totals.avgDaysToClose)
                }
              />
              <Kpi label="Rooms affected" value={String(intel.totals.roomsAffected)} />
              <Kpi label="Maintenance spend" value={money(intel.totals.cost)} />
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Demand read-out & forecast</CardTitle>
                <CardDescription>Generated from your live maintenance history.</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{result?.analysis}</p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <Tabs defaultValue="buildings">
                  <TabsList>
                    <TabsTrigger value="buildings">Buildings</TabsTrigger>
                    <TabsTrigger value="rooms">Rooms</TabsTrigger>
                    <TabsTrigger value="areas">Common areas</TabsTrigger>
                    <TabsTrigger value="items">Items</TabsTrigger>
                    <TabsTrigger value="services">Services</TabsTrigger>
                    <TabsTrigger value="trend">Trend</TabsTrigger>
                  </TabsList>

                  <TabsContent value="buildings" className="mt-4">
                    <BuildingRankingPanel
                      fallback={intel.buildings}
                      months={Number(months)}
                      accommodationId={accommodationId}
                      onDrill={setDrillId}
                    />
                  </TabsContent>

                  <TabsContent value="rooms" className="mt-4">
                    <HotspotTable rows={intel.rooms} unitLabel="Room" />
                  </TabsContent>

                  <TabsContent value="areas" className="mt-4">
                    <HotspotTable rows={intel.commonAreas} unitLabel="Common area" />
                  </TabsContent>

                  <TabsContent value="items" className="mt-4">
                    {intel.categories.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No item data for this period.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[560px] text-sm">
                          <caption className="sr-only">Maintenance load by item category</caption>
                          <thead>
                            <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                              <th scope="col" className="py-2 pr-3">
                                Item
                              </th>
                              <th scope="col" className="py-2 pr-3">
                                Requests
                              </th>
                              <th scope="col" className="py-2 pr-3">
                                Open
                              </th>
                              <th scope="col" className="py-2 pr-3">
                                Urgent
                              </th>
                              <th scope="col" className="py-2 pr-3">
                                Avg days to close
                              </th>
                              <th scope="col" className="py-2">
                                Spend
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {intel.categories.map((c) => (
                              <tr key={c.category} className="border-b last:border-0">
                                <td className="py-2 pr-3 font-medium">{catLabel(c.category)}</td>
                                <td className="py-2 pr-3">{c.total}</td>
                                <td className="py-2 pr-3">{c.open}</td>
                                <td className="py-2 pr-3">{c.urgent}</td>
                                <td className="py-2 pr-3">{c.avgDaysToClose ?? "—"}</td>
                                <td className="py-2">{money(c.cost)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </TabsContent>

                  <TabsContent value="services" className="mt-4">
                    {intel.providers.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No jobs were assigned to a service provider in this period.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[560px] text-sm">
                          <caption className="sr-only">
                            Service provider workload and turnaround
                          </caption>
                          <thead>
                            <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                              <th scope="col" className="py-2 pr-3">
                                Service provider
                              </th>
                              <th scope="col" className="py-2 pr-3">
                                Trade
                              </th>
                              <th scope="col" className="py-2 pr-3">
                                Jobs
                              </th>
                              <th scope="col" className="py-2 pr-3">
                                Open
                              </th>
                              <th scope="col" className="py-2 pr-3">
                                Avg days to close
                              </th>
                              <th scope="col" className="py-2">
                                Spend
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {intel.providers.map((p) => (
                              <tr key={p.provider} className="border-b last:border-0">
                                <td className="py-2 pr-3 font-medium">{p.provider}</td>
                                <td className="py-2 pr-3 text-muted-foreground">
                                  {p.trade ?? "—"}
                                </td>
                                <td className="py-2 pr-3">{p.jobs}</td>
                                <td className="py-2 pr-3">{p.open}</td>
                                <td className="py-2 pr-3">{p.avgDaysToClose ?? "—"}</td>
                                <td className="py-2">{money(p.cost)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </TabsContent>

                  <TabsContent value="trend" className="mt-4">
                    {intel.trend.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Not enough history to plot a trend.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {intel.trend.map((t) => {
                          const max = Math.max(...intel.trend.map((x) => x.total), 1);
                          return (
                            <li key={t.month} className="flex items-center gap-3 text-sm">
                              <span className="w-20 shrink-0 text-muted-foreground">{t.month}</span>
                              <span className="h-2 flex-1 rounded bg-muted" aria-hidden="true">
                                <span
                                  className="block h-2 rounded bg-primary"
                                  style={{ width: `${(t.total / max) * 100}%` }}
                                />
                              </span>
                              <span className="w-32 shrink-0 text-right text-muted-foreground">
                                {t.total} logged · {t.completed} closed
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>

            <MaintenanceForecastFeedback targets={feedbackTargets} windowMonths={Number(months)} />
          </div>
        )}
      </div>
    </div>
  );
}
