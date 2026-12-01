import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { MetricInfo, METRIC_HELP, OpportunityFunnel } from "@/components/opportunity-funnel";
import { Button } from "@/components/ui/button";
import { ChevronDown, Download, FileText, Loader2 } from "lucide-react";
import { buildCSV, downloadCSV, downloadPDF, type ExportCol } from "@/lib/table-export";
import { ExportTemplateDialog, loadTemplates, type ExportSelection } from "@/components/export-template-dialog";
import { loadReportBranding } from "@/lib/report-branding";
import { ReportRecipientsDialog } from "@/components/report-recipients-dialog";
import { ReportPreviewDialog } from "@/components/report-preview-dialog";
import { toast } from "sonner";


const EXPORT_SCOPE = "opportunity-analytics";
const LAST_USED = "Last used";


export const Route = createFileRoute("/admin/opportunity-analytics")({
  head: () => ({
    meta: [
      { title: "Opportunity analytics — Grow-Link Nexus" },
      { name: "description", content: "Views, apply clicks and application rates for every Grow-Link opportunity listing." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type Row = {
  opportunity_id: string;
  title: string;
  provider_org: string;
  type: string;
  is_active: boolean;
  created_at: string;
  impressions: number;
  unique_impressions: number;
  views: number;
  unique_viewers: number;
  clicks: number;
  applications: number;
};

const RANGES = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "365", label: "Last 12 months" },
];

function pct(n: number, d: number) {
  if (!d) return 0;
  return Math.round((n / d) * 1000) / 10;
}

function Page() {
  const [days, setDays] = useState("30");
  const [search, setSearch] = useState("");

  const { data = [], isLoading, error } = useQuery({
    queryKey: ["opportunity-analytics", days],
    queryFn: async (): Promise<Row[]> => {
      const { data, error } = await supabase.rpc("opportunity_analytics", { _days: Number(days) });
      if (error) throw error;
      return (data ?? []).map((r) => ({
        ...r,
        impressions: Number(r.impressions ?? 0),
        unique_impressions: Number(r.unique_impressions ?? 0),
        views: Number(r.views ?? 0),
        unique_viewers: Number(r.unique_viewers ?? 0),
        clicks: Number(r.clicks ?? 0),
        applications: Number(r.applications ?? 0),
      })) as Row[];
    },
  });

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data;
    return data.filter(
      (r) => r.title.toLowerCase().includes(q) || r.provider_org.toLowerCase().includes(q),
    );
  }, [data, search]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (a, r) => ({
          impressions: a.impressions + r.impressions,
          views: a.views + r.views,
          viewers: a.viewers + r.unique_viewers,
          clicks: a.clicks + r.clicks,
          applications: a.applications + r.applications,
        }),
        { impressions: 0, views: 0, viewers: 0, clicks: 0, applications: 0 },
      ),
    [rows],
  );

  const kpis = [
    { id: "impressions", label: "Impressions", value: totals.impressions.toLocaleString(), hint: "Times listings appeared in results", help: METRIC_HELP.impressions },
    { id: "views", label: "Listing views", value: totals.views.toLocaleString(), hint: `${pct(totals.views, totals.impressions)}% of impressions`, help: METRIC_HELP.views },
    { id: "clicks", label: "Apply clicks", value: totals.clicks.toLocaleString(), hint: `${pct(totals.clicks, totals.views)}% click-through`, help: METRIC_HELP.clicks },
    { id: "applications", label: "Applications", value: totals.applications.toLocaleString(), hint: `${pct(totals.applications, totals.impressions)}% overall conversion`, help: METRIC_HELP.applications },
  ];

  const rangeLabel = RANGES.find((r) => r.value === days)?.label ?? `Last ${days} days`;
  const stamp = new Date().toISOString().slice(0, 10);
  const fileBase = `opportunity-analytics-${days}d-${stamp}`;

  const allExportCols: (ExportCol<Row> & { id: string })[] = [
    { id: "title", header: "Opportunity", value: (r) => r.title },
    { id: "provider", header: "Provider", value: (r) => r.provider_org },
    { id: "type", header: "Type", value: (r) => r.type.replace(/_/g, " ") },
    { id: "status", header: "Status", value: (r) => (r.is_active ? "Active" : "Inactive") },
    { id: "impressions", header: "Impressions", value: (r) => r.impressions },
    { id: "views", header: "Views", value: (r) => r.views },
    { id: "unique_viewers", header: "Unique viewers", value: (r) => r.unique_viewers },
    { id: "clicks", header: "Clicks", value: (r) => r.clicks },
    { id: "ctr", header: "CTR %", value: (r) => pct(r.clicks, r.views) },
    { id: "applications", header: "Applications", value: (r) => r.applications },
    { id: "application_rate", header: "Application rate %", value: (r) => pct(r.applications, r.views) },
  ];

  const allFunnelStages = [
    { id: "impressions", label: "Impressions", count: totals.impressions, note: "100%" },
    { id: "views", label: "Views", count: totals.views, note: `${pct(totals.views, totals.impressions)}% of impressions` },
    { id: "clicks", label: "Apply clicks", count: totals.clicks, note: `${pct(totals.clicks, totals.views)}% of views` },
    { id: "applications", label: "Applications", count: totals.applications, note: `${pct(totals.applications, totals.clicks)}% of clicks` },
  ];

  const [selection, setSelection] = useState<ExportSelection>(() => {
    const saved = loadTemplates(EXPORT_SCOPE).find((t) => t.name === LAST_USED);
    return (
      saved?.selection ?? {
        kpis: ["impressions", "views", "clicks", "applications"],
        stages: ["impressions", "views", "clicks", "applications"],
        columns: ["title", "provider", "type", "status", "impressions", "views", "unique_viewers", "clicks", "ctr", "applications", "application_rate"],
        branding: loadReportBranding(),
      }
    );
  });

  const exportCols = allExportCols.filter((c) => selection.columns.includes(c.id));
  const funnelStages = allFunnelStages.filter((s) => selection.stages.includes(s.id));
  const exportKpis = kpis.filter((k) => selection.kpis.includes(k.id));

  const handleSelectionChange = (next: ExportSelection) => {
    setSelection(next);
    try {
      const others = loadTemplates(EXPORT_SCOPE).filter((t) => t.name !== LAST_USED);
      window.localStorage.setItem(
        `growlink.export-templates.${EXPORT_SCOPE}`,
        JSON.stringify([...others, { name: LAST_USED, selection: next }]),
      );
    } catch {
      /* persistence is best-effort */
    }
  };

  const [exporting, setExporting] = useState(false);


  const handleCSV = () => {
    if (!rows.length) return toast.error("Nothing to export yet.");
    if (!exportCols.length) return toast.error("Your export template has no columns selected.");
    downloadCSV(fileBase, rows, exportCols);
    toast.success("CSV exported");
  };

  const handlePDF = async () => {
    if (!rows.length) return toast.error("Nothing to export yet.");
    if (!exportCols.length) return toast.error("Your export template has no columns selected.");
    setExporting(true);
    try {
      await downloadPDF(fileBase, "Opportunity analytics report", rows, exportCols, {
        subtitle: `${rangeLabel}${search.trim() ? ` · filtered by “${search.trim()}”` : ""}`,
        kpis: exportKpis.map((k) => ({ label: k.label, value: k.value, hint: k.hint })),
        funnel: funnelStages.map((s) => ({ label: s.label, count: s.count, note: s.note })),
        funnelTitle: "Conversion funnel (all listings in scope)",
        branding: selection.branding ?? loadReportBranding(),
      });
      toast.success("PDF report exported");
    } catch (e) {
      toast.error((e as Error).message || "Export failed");
    } finally {
      setExporting(false);
    }
  };

  const buildReport = useCallback(
    () => ({
      title: "Opportunity analytics report",
      subtitle: `${rangeLabel}${search.trim() ? ` · filtered by “${search.trim()}”` : ""}`,
      branding: selection.branding ?? loadReportBranding(),
      kpis: exportKpis.map((k) => ({ label: k.label, value: k.value, hint: k.hint })),
      funnel: funnelStages.map((s) => ({ label: s.label, count: s.count, note: s.note })),
      table: {
        headers: exportCols.map((c) => c.header),
        rows: rows.map((r) => exportCols.map((c) => c.value(r) ?? "")),
      },
    }),
    [rangeLabel, search, selection.branding, exportKpis, funnelStages, exportCols, rows],
  );

  const buildCsvAttachment = useCallback(
    () => (exportCols.length ? { filename: `${fileBase}.csv`, content: buildCSV(rows, exportCols) } : null),
    [exportCols, rows, fileBase],
  );


  return (
    <div>
      <PageHeader
        title="Opportunity analytics"
        description="Views, apply clicks and application rates for each listing. Recruiters see only their own opportunities."
      />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            {RANGES.map((r) => (
              <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          className="max-w-xs"
          placeholder="Search title or provider…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="ml-auto flex items-center gap-2">
          <ReportRecipientsDialog reportKey="opportunity_analytics" />
          <ReportPreviewDialog
            buildReport={buildReport}
            buildCsv={buildCsvAttachment}
            disabled={isLoading || !rows.length}
          />

          <ExportTemplateDialog
            scope={EXPORT_SCOPE}
            kpiFields={kpis.map((k) => ({ id: k.id, label: k.label }))}
            stageFields={allFunnelStages.map((s) => ({ id: s.id, label: s.label }))}
            columnFields={allExportCols.map((c) => ({ id: c.id, label: c.header }))}
            selection={selection}
            onSelectionChange={handleSelectionChange}
          />

          <Button variant="outline" size="sm" onClick={handleCSV} disabled={isLoading || !rows.length}>
            <Download className="mr-2 h-4 w-4" /> Export CSV
          </Button>
          <Button variant="outline" size="sm" onClick={handlePDF} disabled={isLoading || exporting || !rows.length}>
            {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
            Export PDF
          </Button>
        </div>
      </div>


      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label}>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1 text-sm font-medium text-muted-foreground">
                {k.label}
                <MetricInfo text={k.help} label={k.label.toLowerCase()} />
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="font-serif text-3xl font-semibold">{k.value}</p>
              <p className="mt-1 text-xs text-muted-foreground">{k.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Conversion funnel (all listings)
            <MetricInfo text={METRIC_HELP.conversion} label="overall conversion" />
          </CardTitle>
        </CardHeader>
        <CardContent>
          <OpportunityFunnel
            counts={{
              impressions: totals.impressions,
              views: totals.views,
              clicks: totals.clicks,
              applications: totals.applications,
            }}
          />
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Per-listing funnel</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {error ? (
            <p className="py-8 text-sm text-destructive">{(error as Error).message}</p>
          ) : isLoading ? (
            <p className="py-8 text-sm text-muted-foreground">Loading analytics…</p>
          ) : rows.length === 0 ? (
            <p className="py-8 text-sm text-muted-foreground">No opportunity activity in this period yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Opportunity</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">
                    <span className="inline-flex items-center gap-1">Impressions <MetricInfo text={METRIC_HELP.impressions} label="impressions" /></span>
                  </TableHead>
                  <TableHead className="text-right">
                    <span className="inline-flex items-center gap-1">Views <MetricInfo text={METRIC_HELP.views} label="views" /></span>
                  </TableHead>
                  <TableHead className="text-right">
                    <span className="inline-flex items-center gap-1">Clicks <MetricInfo text={METRIC_HELP.clicks} label="apply clicks" /></span>
                  </TableHead>
                  <TableHead className="text-right">
                    <span className="inline-flex items-center gap-1">CTR <MetricInfo text={METRIC_HELP.ctr} label="click-through rate" /></span>
                  </TableHead>
                  <TableHead className="text-right">
                    <span className="inline-flex items-center gap-1">Applications <MetricInfo text={METRIC_HELP.applications} label="applications" /></span>
                  </TableHead>
                  <TableHead className="w-[180px]">
                    <span className="inline-flex items-center gap-1">Application rate <MetricInfo text={METRIC_HELP.applicationRate} label="application rate" /></span>
                  </TableHead>
                  <TableHead className="w-[40px]"><span className="sr-only">Funnel</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <FunnelRow key={r.opportunity_id} row={r} />
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function FunnelRow({ row: r }: { row: Row }) {
  const [open, setOpen] = useState(false);
  const rate = pct(r.applications, r.views);
  return (
    <>
      <TableRow>
        <TableCell>
          <Link to="/opportunities/$id" params={{ id: r.opportunity_id }} className="font-medium hover:underline">
            {r.title}
          </Link>
          <div className="text-xs text-muted-foreground">
            {r.provider_org}
            {!r.is_active && " · inactive"}
          </div>
        </TableCell>
        <TableCell><Badge variant="secondary">{r.type.replace(/_/g, " ")}</Badge></TableCell>
        <TableCell className="text-right tabular-nums">{r.impressions}</TableCell>
        <TableCell className="text-right tabular-nums">{r.views}</TableCell>
        <TableCell className="text-right tabular-nums">{r.clicks}</TableCell>
        <TableCell className="text-right tabular-nums">{pct(r.clicks, r.views)}%</TableCell>
        <TableCell className="text-right tabular-nums">{r.applications}</TableCell>
        <TableCell>
          <div className="flex items-center gap-2">
            <Progress value={Math.min(rate, 100)} className="h-2" />
            <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">{rate}%</span>
          </div>
        </TableCell>
        <TableCell>
          <Button
            variant="ghost"
            size="icon"
            aria-label={open ? "Hide funnel" : "Show funnel"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
          </Button>
        </TableCell>
      </TableRow>
      {open && (
        <TableRow className="bg-muted/30 hover:bg-muted/30">
          <TableCell colSpan={9} className="p-4">
            <p className="mb-3 text-xs text-muted-foreground">
              Funnel for <span className="font-medium text-foreground">{r.title}</span> —{" "}
              {r.unique_impressions} unique people saw it, {r.unique_viewers} opened it.
            </p>
            <OpportunityFunnel
              counts={{
                impressions: r.impressions,
                views: r.views,
                clicks: r.clicks,
                applications: r.applications,
              }}
            />
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
