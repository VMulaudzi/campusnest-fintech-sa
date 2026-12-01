import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AlertCircle, CheckCircle2, ChevronDown, FileWarning, ImageOff, Loader2, RefreshCw } from "lucide-react";

export const Route = createFileRoute("/admin/pdf-logs")({
  head: () => ({
    meta: [
      { title: "PDF generation logs — Grow-Link" },
      {
        name: "description",
        content:
          "Debug PDF report failures per user, per report type and per missing asset photo across previews, downloads and uploads.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type Log = {
  id: string;
  user_email: string | null;
  report_type: string;
  report_label: string | null;
  target_id: string | null;
  target_label: string | null;
  action: string;
  status: string;
  stage: string | null;
  error_message: string | null;
  duration_ms: number | null;
  item_count: number | null;
  missing_photo_count: number | null;
  missing_assets: string[] | null;
  context: Record<string, unknown> | null;
  user_agent: string | null;
  created_at: string;
};

const fmt = (v: string | null) =>
  v ? new Date(v).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : "—";

function StatusBadge({ status }: { status: string }) {
  if (status === "success")
    return (
      <Badge className="gap-1 bg-success text-success-foreground hover:bg-success">
        <CheckCircle2 className="h-3 w-3" /> Success
      </Badge>
    );
  return (
    <Badge variant="destructive" className="gap-1">
      <AlertCircle className="h-3 w-3" /> Failed
    </Badge>
  );
}

function Page() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");
  const [openRow, setOpenRow] = useState<string | null>(null);

  const { data: logs = [], isLoading, refetch, isFetching } = useQuery({
    queryKey: ["pdf-report-logs"],
    queryFn: async (): Promise<Log[]> => {
      const { data, error } = await (supabase as any)
        .from("pdf_report_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return (data ?? []) as Log[];
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (statusFilter !== "all" && l.status !== statusFilter) return false;
      if (actionFilter !== "all" && l.action !== actionFilter) return false;
      if (!q) return true;
      return [l.user_email, l.report_type, l.report_label, l.target_label, l.target_id, l.error_message, l.stage]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [logs, search, statusFilter, actionFilter]);

  const totals = useMemo(
    () => ({
      events: logs.length,
      failures: logs.filter((l) => l.status !== "success").length,
      missing: logs.reduce((a, l) => a + (l.missing_photo_count ?? 0), 0),
      users: new Set(logs.map((l) => l.user_email ?? "—")).size,
    }),
    [logs],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="PDF generation logs"
        description="Every report preview, download and upload attempt — who ran it, which report, how long it took, where it failed and which assets had no photo."
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            {isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Refresh
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Events recorded</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{totals.events}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Failures</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold text-destructive">{totals.failures}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Assets without photos</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold text-warning">{totals.missing}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Users involved</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{totals.users}</CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Input
          placeholder="Search by user, report, record or error…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-sm"
        />
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="sm:w-40">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="success">Success</SelectItem>
            <SelectItem value="failure">Failure</SelectItem>
          </SelectContent>
        </Select>
        <Select value={actionFilter} onValueChange={setActionFilter}>
          <SelectTrigger className="sm:w-40">
            <SelectValue placeholder="All actions" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All actions</SelectItem>
            <SelectItem value="preview">Preview</SelectItem>
            <SelectItem value="download">Download</SelectItem>
            <SelectItem value="upload">Upload</SelectItem>
            <SelectItem value="email">Email</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileWarning className="h-4 w-4" /> Activity
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading logs…
            </div>
          ) : !filtered.length ? (
            <p className="p-6 text-sm text-muted-foreground">
              No PDF activity recorded yet. Entries appear here as soon as someone previews, downloads or shares a
              report.
            </p>
          ) : (
            <div className="divide-y">
              {filtered.map((l) => (
                <Collapsible key={l.id} open={openRow === l.id} onOpenChange={(o) => setOpenRow(o ? l.id : null)}>
                  <CollapsibleTrigger className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-muted/50">
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${openRow === l.id ? "rotate-180" : ""}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">
                        {l.report_label ?? l.report_type} · {l.action}
                        {l.target_label ? ` · ${l.target_label}` : ""}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {fmt(l.created_at)} · {l.user_email ?? "unknown user"}
                        {l.duration_ms != null ? ` · ${l.duration_ms} ms` : ""}
                        {l.stage ? ` · stage: ${l.stage}` : ""}
                      </p>
                    </div>
                    {l.missing_photo_count ? (
                      <Badge variant="secondary" className="hidden shrink-0 gap-1 sm:flex">
                        <ImageOff className="h-3 w-3" /> {l.missing_photo_count} without photo
                      </Badge>
                    ) : null}
                    <StatusBadge status={l.status} />
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="space-y-2 border-t bg-muted/30 px-4 py-3 text-xs">
                      {l.error_message ? (
                        <p className="text-destructive">
                          <span className="font-medium">Error:</span> {l.error_message}
                        </p>
                      ) : null}
                      <p>
                        <span className="font-medium">Report type:</span> {l.report_type} ·{" "}
                        <span className="font-medium">Record:</span> {l.target_id ?? "—"} ·{" "}
                        <span className="font-medium">Rows:</span> {l.item_count ?? "—"}
                      </p>
                      {l.missing_assets?.length ? (
                        <div>
                          <p className="font-medium">Assets missing photo evidence</p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {l.missing_assets.map((a, i) => (
                              <Badge key={`${l.id}-${i}`} variant="outline" className="gap-1">
                                <ImageOff className="h-3 w-3" /> {a}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <p className="text-muted-foreground">All asset rows had photo evidence.</p>
                      )}
                      {l.context && Object.keys(l.context).length ? (
                        <p className="break-all text-muted-foreground">
                          <span className="font-medium">Context:</span> {JSON.stringify(l.context)}
                        </p>
                      ) : null}
                      {l.user_agent ? (
                        <p className="break-all text-muted-foreground">
                          <span className="font-medium">Browser:</span> {l.user_agent}
                        </p>
                      ) : null}
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
