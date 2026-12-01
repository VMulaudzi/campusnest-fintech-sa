import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, FileText, Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getSpeedTestHistory } from "@/lib/internet-speed.functions";
import { downloadFile, downloadSpeedReportPdf, speedHistoryCsv } from "@/lib/internet-report";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => iso(new Date(Date.now() - n * 86_400_000));

const RATING: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  good: { label: "Good", variant: "default" },
  fair: { label: "Usable", variant: "secondary" },
  poor: { label: "Too slow", variant: "destructive" },
  unknown: { label: "Unknown", variant: "outline" },
};

export function InternetHistoryPanel({ buildings }: { buildings: Array<{ id: string; name: string }> }) {
  const load = useServerFn(getSpeedTestHistory);
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(iso(new Date()));
  const [building, setBuilding] = useState("all");

  const fromIso = new Date(`${from}T00:00:00`).toISOString();
  const toIso = new Date(`${to}T23:59:59`).toISOString();

  const history = useQuery({
    queryKey: ["internet-history", fromIso, toIso, building],
    queryFn: () =>
      load({
        data: {
          from: fromIso,
          to: toIso,
          accommodationId: building === "all" ? null : building,
        },
      }),
  });

  const data = history.data;
  const label = building === "all" ? "All residences" : (buildings.find((b) => b.id === building)?.name ?? "Residence");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Test history and reports</CardTitle>
        <CardDescription>
          Pick a start and end date to see every saved test, then download it as a PDF report for move-in or
          stay verification.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="history-from">Start date</Label>
            <Input id="history-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="history-to">End date</Label>
            <Input id="history-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="history-building">Residence</Label>
            <Select value={building} onValueChange={setBuilding}>
              <SelectTrigger id="history-building" className="w-[240px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All residences</SelectItem>
                {buildings.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" onClick={() => void history.refetch()} disabled={history.isFetching}>
            {history.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Refresh
          </Button>
          <Button
            variant="outline"
            disabled={!data || data.rows.length === 0}
            onClick={() =>
              data && downloadFile(`internet-history-${from}-to-${to}.csv`, speedHistoryCsv(data), "text/csv")
            }
          >
            <Download className="mr-2 h-4 w-4" /> CSV
          </Button>
          <Button
            disabled={!data || data.rows.length === 0}
            onClick={() => data && downloadSpeedReportPdf(data, { subject: label })}
          >
            <FileText className="mr-2 h-4 w-4" /> PDF report
          </Button>
        </div>

        {data && (
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ["Tests", String(data.summary.tests)],
              ["Avg download", data.summary.avgDownload == null ? "—" : `${data.summary.avgDownload.toFixed(1)} Mbps`],
              ["Avg upload", data.summary.avgUpload == null ? "—" : `${data.summary.avgUpload.toFixed(1)} Mbps`],
              ["Avg delay", data.summary.avgLatency == null ? "—" : `${data.summary.avgLatency.toFixed(0)} ms`],
              ["Avg jitter", data.summary.avgJitter == null ? "—" : `${data.summary.avgJitter.toFixed(1)} ms`],
              [`Below ${data.summary.target} Mbps`, String(data.summary.belowTarget)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-md border p-3">
                <p className="text-xs text-muted-foreground">{k}</p>
                <p className="text-lg font-semibold tabular-nums">{v}</p>
              </div>
            ))}
          </div>
        )}

        {history.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading tests…
          </p>
        ) : !data || data.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No tests were saved between those dates.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <caption className="sr-only">Speed tests between the selected dates</caption>
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="py-2 pr-4">When</th>
                  <th scope="col" className="py-2 pr-4">Residence</th>
                  <th scope="col" className="py-2 pr-4">Room</th>
                  <th scope="col" className="py-2 pr-4">Student</th>
                  <th scope="col" className="py-2 pr-4">Download</th>
                  <th scope="col" className="py-2 pr-4">Upload</th>
                  <th scope="col" className="py-2 pr-4">Delay</th>
                  <th scope="col" className="py-2 pr-4">Jitter</th>
                  <th scope="col" className="py-2 pr-4">WiFi / AP</th>
                  <th scope="col" className="py-2 pr-4">Source</th>
                  <th scope="col" className="py-2">Result</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => {
                  const badge = RATING[r.rating] ?? RATING['unknown']!;
                  return (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-2 pr-4">{new Date(r.createdAt).toLocaleString("en-ZA")}</td>
                      <td className="py-2 pr-4">{r.building ?? "—"}</td>
                      <td className="py-2 pr-4">{r.room ?? "—"}</td>
                      <td className="py-2 pr-4">{r.student ?? "—"}</td>
                      <td className="py-2 pr-4 tabular-nums">{r.downloadMbps.toFixed(1)} Mbps</td>
                      <td className="py-2 pr-4 tabular-nums">{r.uploadMbps == null ? "—" : `${r.uploadMbps.toFixed(1)} Mbps`}</td>
                      <td className="py-2 pr-4 tabular-nums">{r.latencyMs == null ? "—" : `${r.latencyMs.toFixed(0)} ms`}</td>
                      <td className="py-2 pr-4 tabular-nums">{r.jitterMs == null ? "—" : `${r.jitterMs.toFixed(1)} ms`}</td>
                      <td className="py-2 pr-4">{[r.wifiSsid, r.accessPoint].filter(Boolean).join(" / ") || "—"}</td>
                      <td className="py-2 pr-4">{r.source === "manual" ? "Speedtest" : "In-app"}</td>
                      <td className="py-2">
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
