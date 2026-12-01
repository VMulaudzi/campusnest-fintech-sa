import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Download, Loader2, RefreshCw, Wifi } from "lucide-react";
import { downloadCSV } from "@/lib/table-export";
import { SpeedTestRunner } from "@/components/speed-test-runner";
import { InternetTargetsPanel } from "@/components/internet-targets-panel";
import { InternetHistoryPanel } from "@/components/internet-history-panel";
import { useCan } from "@/lib/rbac";
import {
  getInternetAlertLog,
  getInternetDashboard,
  getInternetTrend,
  getTestableBuildings,
  getWifiAggregation,
  listInternetTargets,
  type AlertLogEntry,
  type BuildingSpeed,
  type TrendBucket,
  type WifiAggregateRow,
} from "@/lib/internet-speed.functions";

export const Route = createFileRoute("/admin/internet-performance")({
  head: () => ({
    meta: [
      { title: "Internet performance per building — Grow-Link" },
      {
        name: "description",
        content: "Track measured internet speed for every residence, room by room, and spot buildings that are too slow.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="internet_performance">
      <InternetPerformancePage />
    </RequireModule>
  ),
});

const RATING: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  good: { label: "Good", variant: "default" },
  fair: { label: "Usable", variant: "secondary" },
  poor: { label: "Too slow", variant: "destructive" },
  unknown: { label: "No data", variant: "outline" },
};

const ALL_BUILDINGS = "__all__";
const CURRENT_CONNECTION = "__current_connection__";

const mbps = (v: number | null) => (v == null ? "—" : `${v.toFixed(1)} Mbps`);

function BuildingCard({ b }: { b: BuildingSpeed }) {
  const badge = RATING[b.rating] ?? RATING['unknown']!;
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>{b.building}</CardTitle>
            <CardDescription>
              {b.tests} test{b.tests === 1 ? "" : "s"} from {b.testers} people
              {b.lastTestedAt ? ` · last ${new Date(b.lastTestedAt).toLocaleDateString("en-ZA")}` : ""}
            </CardDescription>
          </div>
          <Badge variant={badge.variant}>{badge.label}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Typical download</p>
            <p className="text-xl font-semibold">{mbps(b.medianDownload)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Typical upload</p>
            <p className="text-xl font-semibold">{mbps(b.medianUpload)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Typical delay</p>
            <p className="text-xl font-semibold">{b.medianLatency == null ? "—" : `${b.medianLatency.toFixed(0)} ms`}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Tests below 10 Mbps</p>
            <p className="text-xl font-semibold">{b.belowFairPct}%</p>
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-medium">Slowest spots</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <caption className="sr-only">Rooms and areas in {b.building} ranked from slowest</caption>
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="py-2 pr-4">Room / area</th>
                  <th scope="col" className="py-2 pr-4">Tests</th>
                  <th scope="col" className="py-2 pr-4">Typical download</th>
                  <th scope="col" className="py-2">Result</th>
                </tr>
              </thead>
              <tbody>
                {b.rooms.map((r) => {
                  const rb = RATING[r.rating] ?? RATING['unknown']!;
                  return (
                    <tr key={r.room} className="border-b last:border-0">
                      <td className="py-2 pr-4">{r.room}</td>
                      <td className="py-2 pr-4">{r.tests}</td>
                      <td className="py-2 pr-4">{mbps(r.medianDownload)}</td>
                      <td className="py-2"><Badge variant={rb.variant}>{rb.label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {b.byConnection.length > 0 && (
          <p className="text-sm text-muted-foreground">
            By connection:{" "}
            {b.byConnection
              .map((c) => `${c.type === "wifi" ? "WiFi" : c.type === "ethernet" ? "Cable" : "Mobile data"} ${mbps(c.medianDownload)} (${c.tests})`)
              .join(" · ")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function InternetPerformancePage() {
  const loadDashboard = useServerFn(getInternetDashboard);
  const loadBuildings = useServerFn(getTestableBuildings);
  const [days, setDays] = useState("90");
  const [search, setSearch] = useState("");
  const [buildingId, setBuildingId] = useState<string>("");
  const [roomId, setRoomId] = useState<string>("");
  const { roles } = useCan();
  const isSuperAdmin = roles.includes("super_admin");
  const currentConnection = isSuperAdmin && buildingId === CURRENT_CONNECTION;

  const dashboard = useQuery({
    queryKey: ["internet-dashboard", days],
    queryFn: () => loadDashboard({ data: { days: Number(days) } }),
  });

  const buildings = useQuery({
    queryKey: ["internet-testable-buildings"],
    queryFn: () => loadBuildings({ data: undefined as never }),
  });

  const rows = useMemo(() => {
    const list = dashboard.data?.buildings ?? [];
    const q = search.trim().toLowerCase();
    return q ? list.filter((b) => b.building.toLowerCase().includes(q)) : list;
  }, [dashboard.data, search]);

  const selectedBuilding = (buildings.data ?? []).find((b) => b.id === buildingId) ?? null;

  const loadTargets = useServerFn(listInternetTargets);
  const targets = useQuery({
    queryKey: ["internet-targets-inline"],
    queryFn: () => loadTargets({ data: undefined as never }),
  });
  const activeTarget = useMemo(() => {
    const list = targets.data ?? [];
    const forBuilding = list.find((t) => t.accommodationId === buildingId && t.isActive);
    const fallback = list.find((t) => t.isDefault && t.isActive);
    return {
      targetDownloadMbps: forBuilding?.targetDownloadMbps ?? fallback?.targetDownloadMbps ?? 10,
      intervalMinutes: forBuilding?.intervalMinutes ?? fallback?.intervalMinutes ?? 10,
    };
  }, [targets.data, buildingId]);

  const exportCsv = () => {
    downloadCSV("internet-performance", dashboard.data?.buildings ?? [], [
      { header: "Building", value: (b) => b.building },
      { header: "Tests", value: (b) => b.tests },
      { header: "People", value: (b) => b.testers },
      { header: "Typical download (Mbps)", value: (b) => b.medianDownload },
      { header: "Typical upload (Mbps)", value: (b) => b.medianUpload },
      { header: "Typical delay (ms)", value: (b) => b.medianLatency },
      { header: "Slowest test (Mbps)", value: (b) => b.worstDownload },
      { header: "Fastest test (Mbps)", value: (b) => b.bestDownload },
      { header: "% below 10 Mbps", value: (b) => b.belowFairPct },
      { header: "Rating", value: (b) => RATING[b.rating]?.label ?? "" },
      { header: "Last tested", value: (b) => b.lastTestedAt },
    ]);
  };

  const totals = dashboard.data?.totals;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Internet performance"
        description="Measured internet speed per residence, reported by students, providers and housing staff."
      />

      <Tabs defaultValue="dashboard">
        <TabsList>
          <TabsTrigger value="dashboard">Per building</TabsTrigger>
          <TabsTrigger value="run">Run a test</TabsTrigger>
          <TabsTrigger value="trends">Trends</TabsTrigger>
          <TabsTrigger value="wifi">WiFi networks</TabsTrigger>
          <TabsTrigger value="history">History &amp; reports</TabsTrigger>
          <TabsTrigger value="log">Alerts log</TabsTrigger>
          <TabsTrigger value="targets">Targets &amp; alerts</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard" className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="internet-period">Period</Label>
              <Select value={days} onValueChange={setDays}>
                <SelectTrigger id="internet-period" className="w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="30">Last 30 days</SelectItem>
                  <SelectItem value="90">Last 90 days</SelectItem>
                  <SelectItem value="180">Last 6 months</SelectItem>
                  <SelectItem value="365">Last year</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="internet-search">Search building</Label>
              <Input
                id="internet-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Residence name"
                className="w-[220px]"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="internet-filter-building">Residence</Label>
              <Select value={search || ALL_BUILDINGS} onValueChange={(v) => setSearch(v === ALL_BUILDINGS ? "" : v)}>
                <SelectTrigger id="internet-filter-building" className="w-[240px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_BUILDINGS}>All residences</SelectItem>
                  {(buildings.data ?? []).map((b) => (
                    <SelectItem key={b.id} value={b.name}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" onClick={() => void dashboard.refetch()} disabled={dashboard.isFetching}>
              {dashboard.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              Refresh
            </Button>
            <Button variant="outline" onClick={exportCsv} disabled={!dashboard.data?.buildings.length}>
              <Download className="mr-2 h-4 w-4" /> Download CSV
            </Button>
          </div>

          {totals && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card><CardHeader className="pb-2"><CardDescription>Buildings tested</CardDescription><CardTitle>{totals.buildings}</CardTitle></CardHeader></Card>
              <Card><CardHeader className="pb-2"><CardDescription>Tests recorded</CardDescription><CardTitle>{totals.tests}</CardTitle></CardHeader></Card>
              <Card><CardHeader className="pb-2"><CardDescription>Typical download</CardDescription><CardTitle>{mbps(totals.medianDownload)}</CardTitle></CardHeader></Card>
              <Card><CardHeader className="pb-2"><CardDescription>Buildings too slow</CardDescription><CardTitle>{totals.buildingsBelowFair}</CardTitle></CardHeader></Card>
            </div>
          )}

          {dashboard.isLoading ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading internet results…
            </div>
          ) : rows.length === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Wifi className="h-5 w-5" aria-hidden="true" /> No tests yet</CardTitle>
                <CardDescription>
                  Ask students and residence managers to run a test from their portal. Results appear here per building.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <div className="space-y-4">
              {rows.map((b) => (
                <BuildingCard key={b.accommodationId} b={b} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="run" className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="internet-building">Residence</Label>
              <Select
                value={buildingId}
                onValueChange={(v) => {
                  setBuildingId(v);
                  setRoomId("");
                }}
              >
                <SelectTrigger id="internet-building" className="w-[260px]">
                  <SelectValue placeholder="Choose a residence" />
                </SelectTrigger>
                <SelectContent>
                  {isSuperAdmin && (
                    <SelectItem value={CURRENT_CONNECTION}>
                      Current Connection (testing only)
                    </SelectItem>
                  )}
                  {(buildings.data ?? []).map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {selectedBuilding && selectedBuilding.rooms.length > 0 && (
              <div className="space-y-1">
                <Label htmlFor="internet-room">Room (optional)</Label>
                <Select value={roomId} onValueChange={setRoomId}>
                  <SelectTrigger id="internet-room" className="w-[200px]">
                    <SelectValue placeholder="Common area" />
                  </SelectTrigger>
                  <SelectContent>
                    {selectedBuilding.rooms.map((r) => (
                      <SelectItem key={r.id} value={r.id}>{r.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <SpeedTestRunner
            accommodationId={currentConnection ? null : buildingId || null}
            roomId={currentConnection ? null : roomId || null}
            buildingLabel={currentConnection ? "your current connection" : selectedBuilding?.name ?? "this residence"}
            roomLabel={currentConnection ? null : selectedBuilding?.rooms.find((r) => r.id === roomId)?.label ?? null}
            testerRole="provider"
            thresholdMbps={activeTarget.targetDownloadMbps}
            thresholdIntervalMinutes={activeTarget.intervalMinutes}
            unsaved={currentConnection}
            onSaved={() => void dashboard.refetch()}
          />
        </TabsContent>
        <TabsContent value="trends">
          <InternetTrendPanel buildings={(buildings.data ?? []).map((b) => ({ id: b.id, name: b.name }))} />
        </TabsContent>
        <TabsContent value="wifi">
          <WifiNetworkPanel buildings={(buildings.data ?? []).map((b) => ({ id: b.id, name: b.name }))} />
        </TabsContent>
        <TabsContent value="history">
          <InternetHistoryPanel buildings={(buildings.data ?? []).map((b) => ({ id: b.id, name: b.name }))} />
        </TabsContent>
        <TabsContent value="log">
          <AlertLogPanel buildings={(buildings.data ?? []).map((b) => ({ id: b.id, name: b.name }))} />
        </TabsContent>
        <TabsContent value="targets">
          <InternetTargetsPanel buildings={(buildings.data ?? []).map((b) => ({ id: b.id, name: b.name }))} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function isoDaysAgo(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function InternetTrendPanel({ buildings }: { buildings: { id: string; name: string }[] }) {
  const load = useServerFn(getInternetTrend);
  const [from, setFrom] = useState(isoDaysAgo(30));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [granularity, setGranularity] = useState<"hour" | "day" | "week" | "month">("day");
  const [building, setBuilding] = useState(ALL_BUILDINGS);

  const trend = useQuery({
    queryKey: ["internet-trend", from, to, granularity, building],
    queryFn: () =>
      load({
        data: {
          from: new Date(`${from}T00:00:00.000Z`).toISOString(),
          to: new Date(`${to}T23:59:59.999Z`).toISOString(),
          granularity,
          accommodationId: building === ALL_BUILDINGS ? null : building,
        },
      }),
  });

  const exportTrend = () => {
    downloadCSV<TrendBucket>(`internet-trend-${granularity}`, trend.data?.buckets ?? [], [
      { header: "Period", value: (b) => b.label },
      { header: "Tests", value: (b) => b.tests },
      { header: "Average download (Mbps)", value: (b) => b.avgDownload ?? "" },
      { header: "Average upload (Mbps)", value: (b) => b.avgUpload ?? "" },
      { header: "Typical download (Mbps)", value: (b) => b.medianDownload ?? "" },
      { header: "Slowest download (Mbps)", value: (b) => b.minDownload ?? "" },
      { header: "% below target", value: (b) => b.belowTargetPct },
    ]);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="trend-from">From</Label>
          <Input id="trend-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-[170px]" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="trend-to">To</Label>
          <Input id="trend-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-[170px]" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="trend-granularity">Group by</Label>
          <Select value={granularity} onValueChange={(v) => setGranularity(v as typeof granularity)}>
            <SelectTrigger id="trend-granularity" className="w-[160px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="hour">Hour</SelectItem>
              <SelectItem value="day">Day</SelectItem>
              <SelectItem value="week">Week</SelectItem>
              <SelectItem value="month">Month</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="trend-building">Residence</Label>
          <Select value={building} onValueChange={setBuilding}>
            <SelectTrigger id="trend-building" className="w-[240px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_BUILDINGS}>All residences</SelectItem>
              {buildings.map((b) => (
                <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" onClick={() => void trend.refetch()} disabled={trend.isFetching}>
          {trend.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
          Refresh
        </Button>
        <Button variant="outline" onClick={exportTrend} disabled={!trend.data?.buckets.length}>
          <Download className="mr-2 h-4 w-4" /> Download CSV
        </Button>
      </div>

      {trend.data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card><CardHeader className="pb-2"><CardDescription>Tests</CardDescription><CardTitle>{trend.data.totals.tests}</CardTitle></CardHeader></Card>
          <Card><CardHeader className="pb-2"><CardDescription>Average download</CardDescription><CardTitle>{mbps(trend.data.totals.avgDownload ?? 0)}</CardTitle></CardHeader></Card>
          <Card><CardHeader className="pb-2"><CardDescription>Average upload</CardDescription><CardTitle>{mbps(trend.data.totals.avgUpload ?? 0)}</CardTitle></CardHeader></Card>
          <Card><CardHeader className="pb-2"><CardDescription>Below {trend.data.target} Mbps</CardDescription><CardTitle>{trend.data.totals.belowTargetPct}%</CardTitle></CardHeader></Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Download and upload over time</CardTitle>
          <CardDescription>Averages per {granularity} for the selected dates and residence.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {trend.isLoading ? (
            <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
          ) : (trend.data?.buckets.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">No tests were recorded in this period.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-2 pr-4">Period</th>
                  <th className="py-2 pr-4">Tests</th>
                  <th className="py-2 pr-4">Avg download</th>
                  <th className="py-2 pr-4">Avg upload</th>
                  <th className="py-2 pr-4">Slowest</th>
                  <th className="py-2">% below target</th>
                </tr>
              </thead>
              <tbody>
                {(trend.data?.buckets ?? []).map((b) => (
                  <tr key={b.bucket} className="border-t">
                    <td className="py-2 pr-4">{b.label}</td>
                    <td className="py-2 pr-4">{b.tests}</td>
                    <td className="py-2 pr-4">{b.avgDownload == null ? "—" : mbps(b.avgDownload)}</td>
                    <td className="py-2 pr-4">{b.avgUpload == null ? "—" : mbps(b.avgUpload)}</td>
                    <td className="py-2 pr-4">{b.minDownload == null ? "—" : mbps(b.minDownload)}</td>
                    <td className="py-2">{b.belowTargetPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function WifiNetworkPanel({ buildings }: { buildings: { id: string; name: string }[] }) {
  const load = useServerFn(getWifiAggregation);
  const [from, setFrom] = useState(isoDaysAgo(30));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [granularity, setGranularity] = useState<"day" | "week" | "month">("day");
  const [building, setBuilding] = useState(ALL_BUILDINGS);

  const wifi = useQuery({
    queryKey: ["wifi-aggregation", from, to, granularity, building],
    queryFn: () =>
      load({
        data: {
          from: new Date(`${from}T00:00:00.000Z`).toISOString(),
          to: new Date(`${to}T23:59:59.999Z`).toISOString(),
          granularity,
          accommodationId: building === ALL_BUILDINGS ? null : building,
        },
      }),
  });

  const exportCsv = () => {
    downloadCSV<WifiAggregateRow>(`wifi-networks-${granularity}`, wifi.data?.rows ?? [], [
      { header: "Period", value: (r) => r.label },
      { header: "Residence", value: (r) => r.building ?? "" },
      { header: "WiFi network (SSID)", value: (r) => r.ssid },
      { header: "Access point", value: (r) => r.accessPoint },
      { header: "Tests", value: (r) => r.tests },
      { header: "Average download (Mbps)", value: (r) => r.avgDownload ?? "" },
      { header: "Average upload (Mbps)", value: (r) => r.avgUpload ?? "" },
      { header: "Slowest download (Mbps)", value: (r) => r.minDownload ?? "" },
      { header: "% poor (below target)", value: (r) => r.poorPct },
      { header: "% fast (25 Mbps or more)", value: (r) => r.fastPct },
    ]);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="wifi-from">From</Label>
          <Input id="wifi-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-[170px]" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="wifi-to">To</Label>
          <Input id="wifi-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-[170px]" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="wifi-granularity">Group by</Label>
          <Select value={granularity} onValueChange={(v) => setGranularity(v as typeof granularity)}>
            <SelectTrigger id="wifi-granularity" className="w-[150px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="day">Day</SelectItem>
              <SelectItem value="week">Week</SelectItem>
              <SelectItem value="month">Month</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="wifi-building">Residence</Label>
          <Select value={building} onValueChange={setBuilding}>
            <SelectTrigger id="wifi-building" className="w-[240px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_BUILDINGS}>All residences</SelectItem>
              {buildings.map((b) => (
                <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" onClick={() => void wifi.refetch()} disabled={wifi.isFetching}>
          {wifi.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
          Refresh
        </Button>
        <Button variant="outline" onClick={exportCsv} disabled={!wifi.data?.rows.length}>
          <Download className="mr-2 h-4 w-4" /> Download CSV
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Each WiFi network and access point</CardTitle>
          <CardDescription>
            Averages across the whole period, slowest networks first. Poor means below the{" "}
            {wifi.data?.target ?? 10} Mbps target, fast means 25 Mbps or more.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {wifi.isLoading ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading networks…
            </div>
          ) : (wifi.data?.networks.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">
              No tests with a WiFi name yet. Ask testers to type the network name and access point when they save a result.
            </p>
          ) : (
            <table className="w-full min-w-[720px] text-sm">
              <caption className="sr-only">WiFi networks ranked from slowest</caption>
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="py-2 pr-4">WiFi network</th>
                  <th scope="col" className="py-2 pr-4">Access point</th>
                  <th scope="col" className="py-2 pr-4">Residence</th>
                  <th scope="col" className="py-2 pr-4">Tests</th>
                  <th scope="col" className="py-2 pr-4">Avg download</th>
                  <th scope="col" className="py-2 pr-4">Avg upload</th>
                  <th scope="col" className="py-2 pr-4">Poor</th>
                  <th scope="col" className="py-2">Fast</th>
                </tr>
              </thead>
              <tbody>
                {(wifi.data?.networks ?? []).map((netw) => (
                  <tr key={`${netw.building}-${netw.ssid}-${netw.accessPoint}`} className="border-b last:border-0">
                    <td className="py-2 pr-4">{netw.ssid}</td>
                    <td className="py-2 pr-4">{netw.accessPoint}</td>
                    <td className="py-2 pr-4">{netw.building ?? "—"}</td>
                    <td className="py-2 pr-4">{netw.tests}</td>
                    <td className="py-2 pr-4">{mbps(netw.avgDownload)}</td>
                    <td className="py-2 pr-4">{mbps(netw.avgUpload)}</td>
                    <td className="py-2 pr-4">{netw.poorPct}%</td>
                    <td className="py-2">{netw.fastPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Per {granularity === "day" ? "day" : granularity === "week" ? "week" : "month"}</CardTitle>
          <CardDescription>Average upload and download by network for each period.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <caption className="sr-only">WiFi network averages per period</caption>
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="py-2 pr-4">Period</th>
                <th scope="col" className="py-2 pr-4">WiFi network</th>
                <th scope="col" className="py-2 pr-4">Access point</th>
                <th scope="col" className="py-2 pr-4">Tests</th>
                <th scope="col" className="py-2 pr-4">Avg download</th>
                <th scope="col" className="py-2 pr-4">Avg upload</th>
                <th scope="col" className="py-2 pr-4">Poor</th>
                <th scope="col" className="py-2">Fast</th>
              </tr>
            </thead>
            <tbody>
              {(wifi.data?.rows ?? []).map((r) => (
                <tr key={`${r.bucket}-${r.ssid}-${r.accessPoint}-${r.accommodationId}`} className="border-b last:border-0">
                  <td className="py-2 pr-4">{r.label}</td>
                  <td className="py-2 pr-4">{r.ssid}</td>
                  <td className="py-2 pr-4">{r.accessPoint}</td>
                  <td className="py-2 pr-4">{r.tests}</td>
                  <td className="py-2 pr-4">{mbps(r.avgDownload)}</td>
                  <td className="py-2 pr-4">{mbps(r.avgUpload)}</td>
                  <td className="py-2 pr-4">{r.poorPct}%</td>
                  <td className="py-2">{r.fastPct}%</td>
                </tr>
              ))}
              {(wifi.data?.rows.length ?? 0) === 0 && (
                <tr><td colSpan={8} className="py-3 text-muted-foreground">Nothing recorded in this period.</td></tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

const STATE_BADGE: Record<AlertLogEntry["state"], { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  breached: { label: "Alert raised", variant: "destructive" },
  near: { label: "Nearly triggered", variant: "secondary" },
  ok: { label: "Above target", variant: "outline" },
};

function AlertLogPanel({ buildings }: { buildings: { id: string; name: string }[] }) {
  const load = useServerFn(getInternetAlertLog);
  const [days, setDays] = useState("30");
  const [building, setBuilding] = useState(ALL_BUILDINGS);
  const [state, setState] = useState<"all" | "breached" | "near">("all");

  const log = useQuery({
    queryKey: ["internet-alert-log", days, building, state],
    queryFn: () =>
      load({
        data: {
          days: Number(days),
          accommodationId: building === ALL_BUILDINGS ? null : building,
          state,
        },
      }),
  });

  const stamp = (iso: string) =>
    new Date(iso).toLocaleString("en-ZA", {
      day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
    });

  const exportCsv = () => {
    downloadCSV<AlertLogEntry>("internet-alert-log", log.data ?? [], [
      { header: "Residence", value: (r) => r.building ?? "" },
      { header: "Window start", value: (r) => r.windowStart },
      { header: "Window end", value: (r) => r.windowEnd },
      { header: "Interval (minutes)", value: (r) => r.intervalMinutes },
      { header: "Target (Mbps)", value: (r) => r.targetDownloadMbps },
      { header: "Measured (Mbps)", value: (r) => r.measuredDownloadMbps },
      { header: "Slowest test (Mbps)", value: (r) => r.worstDownloadMbps },
      { header: "Margin (Mbps)", value: (r) => r.marginMbps },
      { header: "Tests", value: (r) => r.tests },
      { header: "Outcome", value: (r) => STATE_BADGE[r.state].label },
      { header: "WiFi networks", value: (r) => r.networks.join(" | ") },
      { header: "Alert status", value: (r) => r.alertStatus ?? "" },
    ]);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="log-days">Period</Label>
          <Select value={days} onValueChange={setDays}>
            <SelectTrigger id="log-days" className="w-[170px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="log-building">Residence</Label>
          <Select value={building} onValueChange={setBuilding}>
            <SelectTrigger id="log-building" className="w-[240px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_BUILDINGS}>All residences</SelectItem>
              {buildings.map((b) => (
                <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="log-state">Show</Label>
          <Select value={state} onValueChange={(v) => setState(v as typeof state)}>
            <SelectTrigger id="log-state" className="w-[220px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Every checking window</SelectItem>
              <SelectItem value="near">Triggered or nearly triggered</SelectItem>
              <SelectItem value="breached">Triggered only</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" onClick={() => void log.refetch()} disabled={log.isFetching}>
          {log.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
          Refresh
        </Button>
        <Button variant="outline" onClick={exportCsv} disabled={!log.data?.length}>
          <Download className="mr-2 h-4 w-4" /> Download CSV
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Alerts log</CardTitle>
          <CardDescription>
            Every fixed checking window built from the saved tests, with the exact times used, the target
            it was measured against, and whether it raised an alert or came close.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {log.isLoading ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading the log…
            </div>
          ) : (log.data?.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">No checking windows in this period yet.</p>
          ) : (
            <table className="w-full min-w-[840px] text-sm">
              <caption className="sr-only">Checking windows and their outcome</caption>
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="py-2 pr-4">Window</th>
                  <th scope="col" className="py-2 pr-4">Residence</th>
                  <th scope="col" className="py-2 pr-4">Interval</th>
                  <th scope="col" className="py-2 pr-4">Target</th>
                  <th scope="col" className="py-2 pr-4">Measured</th>
                  <th scope="col" className="py-2 pr-4">Margin</th>
                  <th scope="col" className="py-2 pr-4">Tests</th>
                  <th scope="col" className="py-2 pr-4">WiFi</th>
                  <th scope="col" className="py-2">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {(log.data ?? []).map((r) => {
                  const badge = STATE_BADGE[r.state];
                  return (
                    <tr key={`${r.accommodationId}-${r.windowStart}-${r.intervalMinutes}`} className="border-b last:border-0">
                      <td className="py-2 pr-4 whitespace-nowrap">
                        {stamp(r.windowStart)}
                        <span className="block text-xs text-muted-foreground">to {stamp(r.windowEnd)}</span>
                      </td>
                      <td className="py-2 pr-4">{r.building ?? "—"}</td>
                      <td className="py-2 pr-4">{r.intervalMinutes} min</td>
                      <td className="py-2 pr-4">{r.targetDownloadMbps.toFixed(1)} Mbps</td>
                      <td className="py-2 pr-4">{r.measuredDownloadMbps.toFixed(1)} Mbps</td>
                      <td className={`py-2 pr-4 ${r.marginMbps < 0 ? "text-destructive" : ""}`}>
                        {r.marginMbps > 0 ? "+" : ""}{r.marginMbps.toFixed(1)} Mbps
                      </td>
                      <td className="py-2 pr-4">{r.tests}</td>
                      <td className="py-2 pr-4">{r.networks.length ? r.networks.join(", ") : "—"}</td>
                      <td className="py-2"><Badge variant={badge.variant}>{badge.label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
