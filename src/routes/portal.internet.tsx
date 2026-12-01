import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FileText, Loader2, Wifi } from "lucide-react";
import { SpeedTestRunner } from "@/components/speed-test-runner";
import { getMyInternetView, getSpeedTestHistory, type SpeedTestRow } from "@/lib/internet-speed.functions";

export const Route = createFileRoute("/portal/internet")({
  head: () => ({
    meta: [
      { title: "Residence internet speed — Grow-Link student portal" },
      {
        name: "description",
        content: "Measure the internet speed in your residence room and share the result with your residence team.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StudentInternetPage,
});

const RATING_BADGE: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  good: { label: "Good", variant: "default" },
  fair: { label: "Usable", variant: "secondary" },
  poor: { label: "Too slow", variant: "destructive" },
  unknown: { label: "Unknown", variant: "outline" },
};

const SATISFACTION_BADGE: Record<string, { label: string; variant: "default" | "secondary" | "destructive" }> = {
  excellent: { label: "Excellent", variant: "default" },
  good: { label: "Good", variant: "secondary" },
  poor: { label: "Poor", variant: "destructive" },
};

function ResultsTable({ rows }: { rows: SpeedTestRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">You have not run a test yet.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <caption className="sr-only">Your recent internet speed tests</caption>
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th scope="col" className="py-2 pr-4">When</th>
            <th scope="col" className="py-2 pr-4">Where</th>
            <th scope="col" className="py-2 pr-4">Download</th>
            <th scope="col" className="py-2 pr-4">Upload</th>
            <th scope="col" className="py-2 pr-4">Delay</th>
            <th scope="col" className="py-2 pr-4">Result</th>
            <th scope="col" className="py-2">Your rating</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const badge = RATING_BADGE[r.rating] ?? RATING_BADGE['unknown']!;
            return (
              <tr key={r.id} className="border-b last:border-0">
                <td className="py-2 pr-4">{new Date(r.createdAt).toLocaleString("en-ZA")}</td>
                <td className="py-2 pr-4">{r.locationNote ?? r.room ?? r.building ?? "—"}</td>
                <td className="py-2 pr-4">{r.downloadMbps.toFixed(1)} Mbps</td>
                <td className="py-2 pr-4">{r.uploadMbps == null ? "—" : `${r.uploadMbps.toFixed(1)} Mbps`}</td>
                <td className="py-2 pr-4">{r.latencyMs == null ? "—" : `${r.latencyMs.toFixed(0)} ms`}</td>
                <td className="py-2 pr-4">
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                </td>
                <td className="py-2">
                  {r.satisfaction ? (
                    <Badge variant={SATISFACTION_BADGE[r.satisfaction]?.variant ?? "secondary"}>
                      {SATISFACTION_BADGE[r.satisfaction]?.label ?? r.satisfaction}
                    </Badge>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Move-in / stay verification report the student can download as a PDF. */
function MyReportDownload() {
  const load = useServerFn(getSpeedTestHistory);
  const [from, setFrom] = useState(isoDay(new Date(Date.now() - 90 * 86_400_000)));
  const [to, setTo] = useState(isoDay(new Date()));
  const [busy, setBusy] = useState(false);

  const make = async () => {
    setBusy(true);
    try {
      const history = await load({
        data: {
          from: new Date(`${from}T00:00:00`).toISOString(),
          to: new Date(`${to}T23:59:59`).toISOString(),
          studentOnly: true,
        },
      });
      if (history.rows.length === 0) {
        toast.error("You have no saved tests between those dates.");
        return;
      }
      const { downloadSpeedReportPdf } = await import("@/lib/internet-report");
      downloadSpeedReportPdf(history, {
        title: "Residence internet verification",
        subject: history.rows[0]?.building ?? "My residence",
        fileName: `my-internet-report-${from}-to-${to}.pdf`,
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The report could not be created.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-dashed p-4">
      <div>
        <h3 className="text-sm font-medium">Download a report</h3>
        <p className="text-xs text-muted-foreground">
          A dated PDF of your tests — useful as proof at move-in and during your stay.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="report-from">From</Label>
          <Input id="report-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="report-to">To</Label>
          <Input id="report-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </div>
        <Button onClick={make} disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
          Download PDF
        </Button>
      </div>
    </div>
  );
}

function StudentInternetPage() {
  const load = useServerFn(getMyInternetView);
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["portal-internet"],
    queryFn: () => load({ data: undefined as never }),
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading your residence…
      </div>
    );
  }

  const residence = data?.residence ?? null;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          <Wifi className="h-6 w-6" aria-hidden="true" /> Internet speed
        </h1>
        <p className="text-muted-foreground">
          Run a quick test in your room. Your residence and university housing team use these results to fix slow WiFi.
        </p>
      </header>

      {residence ? (
        <SpeedTestRunner
          accommodationId={residence.accommodationId}
          roomId={residence.roomId}
          buildingLabel={residence.building}
          roomLabel={residence.room}
          testerRole="student"
          onSaved={() => void refetch()}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>No room linked yet</CardTitle>
            <CardDescription>
              Once your residence placement is confirmed you can test the internet in your room from here.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Your past tests</CardTitle>
          <CardDescription>Anything under 10 Mbps is flagged to your residence team as too slow for study.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ResultsTable rows={data?.tests ?? []} />
          <MyReportDownload />
        </CardContent>
      </Card>
    </div>
  );
}
