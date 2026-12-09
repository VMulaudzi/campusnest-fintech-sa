import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { Download, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { getResidenceInsights, type ResidenceStats } from "@/lib/residence-insights.functions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadPDF } from "@/lib/table-export";

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold">{value}</div>
    </div>
  );
}

/** Automated read-out of occupancy and maintenance responsiveness for the provider's buildings. */
export function ResidenceInsightsCard() {
  const run = useServerFn(getResidenceInsights);
  const [stats, setStats] = useState<ResidenceStats | null>(null);
  const [analysis, setAnalysis] = useState<string>("");
  const [from, setFrom] = useState<string>("");
  const [to, setTo] = useState<string>("");
  const [range, setRange] = useState<{ from: string | null; to: string | null }>({
    from: null,
    to: null,
  });
  const [exporting, setExporting] = useState(false);

  const rangeLabel =
    range.from || range.to ? `${range.from ?? "earliest"} to ${range.to ?? "today"}` : "All time";

  async function exportPdf() {
    if (!stats) return;
    setExporting(true);
    try {
      await downloadPDF(
        `residence-insights-${range.from ?? "all"}-${range.to ?? "today"}.pdf`,
        "Residence insights report",
        stats.byCategory,
        [
          { header: "Category", value: (c) => c.category.replaceAll("_", " ") },
          { header: "Total jobs", value: (c) => c.total },
          { header: "Open jobs", value: (c) => c.open },
          { header: "Closed jobs", value: (c) => c.total - c.open },
        ],
        {
          subtitle: `Maintenance period: ${rangeLabel}`,
          kpis: [
            {
              label: "Occupancy",
              value: `${stats.occupancyRate}%`,
              hint: `${stats.activeAllocations}/${stats.capacity} beds`,
            },
            {
              label: "Residences",
              value: String(stats.accommodations),
              hint: `${stats.rooms} rooms`,
            },
            { label: "Total jobs", value: String(stats.maintenanceTotal) },
            { label: "Open jobs", value: String(stats.maintenanceOpen) },
            {
              label: "Avg days to close",
              value: stats.avgDaysToClose == null ? "—" : String(stats.avgDaysToClose),
            },
            {
              label: "Oldest open (days)",
              value: stats.oldestOpenDays == null ? "—" : String(stats.oldestOpenDays),
            },
          ],
          notes: analysis ? { title: "Analysis", body: analysis } : undefined,
        },
      );
      toast.success("Insights PDF downloaded");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  const generate = useMutation({
    mutationFn: async () => run({ data: { from: from || undefined, to: to || undefined } }),
    onSuccess: (res) => {
      setStats(res.stats);
      setAnalysis(res.analysis);
      setRange(res.range);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="text-base">Residence insights</CardTitle>
          <CardDescription>
            Occupancy, maintenance turnaround and where attention is needed this week.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-end justify-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="insights-from" className="text-xs text-muted-foreground">
              From
            </Label>
            <Input
              id="insights-from"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
              className="h-9 w-[9.5rem]"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="insights-to" className="text-xs text-muted-foreground">
              To
            </Label>
            <Input
              id="insights-to"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
              className="h-9 w-[9.5rem]"
            />
          </div>
          <Button onClick={() => generate.mutate()} disabled={generate.isPending}>
            {generate.isPending ? (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="mr-1 h-4 w-4" />
            )}
            {stats ? "Refresh analysis" : "Generate analysis"}
          </Button>
          <Button variant="outline" onClick={exportPdf} disabled={!stats || exporting}>
            {exporting ? (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-1 h-4 w-4" />
            )}
            Export PDF
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!stats && !generate.isPending ? (
          <p className="text-sm text-muted-foreground">
            Run the analysis to see occupancy and maintenance performance for your buildings.
          </p>
        ) : null}

        {stats ? (
          <>
            <p className="text-xs text-muted-foreground">Maintenance period: {rangeLabel}</p>
            <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
              <Stat label="Occupancy" value={`${stats.occupancyRate}%`} />
              <Stat label="Beds filled" value={`${stats.activeAllocations}/${stats.capacity}`} />
              <Stat label="Open jobs" value={stats.maintenanceOpen} />
              <Stat label="Total jobs" value={stats.maintenanceTotal} />
              <Stat label="Avg days to close" value={stats.avgDaysToClose ?? "—"} />
              <Stat label="Oldest open (days)" value={stats.oldestOpenDays ?? "—"} />
            </div>

            {stats.byCategory.length ? (
              <div className="flex flex-wrap gap-2">
                {stats.byCategory.map((c) => (
                  <Badge key={c.category} variant="outline" className="capitalize">
                    {c.category.replaceAll("_", " ")}: {c.total} ({c.open} open)
                  </Badge>
                ))}
              </div>
            ) : null}

            {analysis ? (
              <div className="whitespace-pre-wrap rounded-md border bg-muted/30 p-4 text-sm leading-relaxed">
                {analysis}
              </div>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
