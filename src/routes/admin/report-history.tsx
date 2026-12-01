import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AlertCircle, CheckCircle2, ChevronDown, Clock, History, Loader2, RefreshCw } from "lucide-react";

export const Route = createFileRoute("/admin/report-history")({
  head: () => ({
    meta: [
      { title: "Report delivery history — Grow-Link" },
      {
        name: "description",
        content:
          "Every scheduled and test analytics report run, the stakeholders it was sent to, and whether each email succeeded or failed.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type Run = {
  id: string;
  report_key: string;
  frequency: string;
  trigger_source: string;
  period_label: string | null;
  status: string;
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  subject: string | null;
  error: string | null;
  triggered_by_email: string | null;
  started_at: string;
  finished_at: string | null;
};

type Delivery = {
  id: string;
  run_id: string;
  full_name: string | null;
  email: string;
  organization: string | null;
  frequency: string | null;
  status: string;
  provider_ref: string | null;
  error: string | null;
  sent_at: string | null;
  delivery_status: string | null;
  failure_reason: string | null;
  bounce_type: string | null;
  last_event_at: string | null;
};


const fmt = (v: string | null) => (v ? new Date(v).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : "—");

function StatusBadge({ status }: { status: string }) {
  if (status === "completed" || status === "sent")
    return (
      <Badge className="gap-1 bg-success text-success-foreground hover:bg-success">
        <CheckCircle2 className="h-3 w-3" /> {status === "sent" ? "Sent" : "Completed"}
      </Badge>
    );
  if (status === "failed")
    return (
      <Badge variant="destructive" className="gap-1">
        <AlertCircle className="h-3 w-3" /> Failed
      </Badge>
    );
  if (status === "partial")
    return (
      <Badge variant="secondary" className="gap-1">
        <AlertCircle className="h-3 w-3" /> Partial
      </Badge>
    );
  if (status === "skipped") return <Badge variant="outline">Skipped</Badge>;
  return (
    <Badge variant="secondary" className="gap-1">
      <Clock className="h-3 w-3" /> {status}
    </Badge>
  );
}

function ProviderBadge({ status }: { status: string }) {
  const good = status === "delivered" || status === "opened" || status === "clicked";
  const bad = status === "bounced" || status === "failed" || status === "complained";
  if (good)
    return (
      <Badge className="gap-1 bg-success text-success-foreground hover:bg-success">
        <CheckCircle2 className="h-3 w-3" /> {status}
      </Badge>
    );
  if (bad)
    return (
      <Badge variant="destructive" className="gap-1">
        <AlertCircle className="h-3 w-3" /> {status}
      </Badge>
    );
  return (
    <Badge variant="secondary" className="gap-1">
      <Clock className="h-3 w-3" /> {status}
    </Badge>
  );
}


function DeliveryRows({ runId }: { runId: string }) {
  const { data = [], isLoading } = useQuery({
    queryKey: ["report-deliveries", runId],
    queryFn: async (): Promise<Delivery[]> => {
      const { data, error } = await (supabase as any)
        .from("analytics_report_deliveries")
        .select("*")
        .eq("run_id", runId)
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as Delivery[];
    },
  });

  if (isLoading)
    return (
      <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading recipients…
      </div>
    );

  if (!data.length) return <p className="p-4 text-sm text-muted-foreground">No recipient records for this run.</p>;

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Recipient</TableHead>
          <TableHead>Email</TableHead>
          <TableHead>Organization</TableHead>
          <TableHead>Outcome</TableHead>
          <TableHead>Provider status</TableHead>
          <TableHead>Sent at</TableHead>
          <TableHead>Detail</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.map((d) => (
          <TableRow key={d.id}>
            <TableCell className="font-medium">{d.full_name ?? "—"}</TableCell>
            <TableCell className="font-mono text-xs">{d.email}</TableCell>
            <TableCell>{d.organization ?? "—"}</TableCell>
            <TableCell>
              <StatusBadge status={d.status} />
            </TableCell>
            <TableCell>
              {d.delivery_status ? (
                <div className="space-y-1">
                  <ProviderBadge status={d.delivery_status} />
                  {d.last_event_at ? (
                    <p className="text-[11px] text-muted-foreground">{fmt(d.last_event_at)}</p>
                  ) : null}
                </div>
              ) : (
                <span className="text-xs text-muted-foreground">Awaiting callback</span>
              )}
            </TableCell>
            <TableCell className="whitespace-nowrap text-sm">{fmt(d.sent_at)}</TableCell>
            <TableCell className="max-w-[320px] text-xs text-muted-foreground">
              {d.failure_reason ? (
                <span className="text-destructive">
                  {d.failure_reason}
                  {d.bounce_type ? ` (${d.bounce_type})` : ""}
                </span>
              ) : (
                (d.error ?? (d.provider_ref ? `Ref ${d.provider_ref}` : "—"))
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}


function Page() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [openRun, setOpenRun] = useState<string | null>(null);

  const { data: runs = [], isLoading, refetch, isFetching } = useQuery({
    queryKey: ["report-runs"],
    queryFn: async (): Promise<Run[]> => {
      const { data, error } = await (supabase as any)
        .from("analytics_report_runs")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as Run[];
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return runs.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return [r.report_key, r.subject, r.period_label, r.triggered_by_email, r.trigger_source]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [runs, search, statusFilter]);

  const totals = useMemo(
    () => ({
      runs: runs.length,
      sent: runs.reduce((a, r) => a + (r.sent_count ?? 0), 0),
      failed: runs.reduce((a, r) => a + (r.failed_count ?? 0), 0),
    }),
    [runs],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Report delivery history"
        description="Every scheduled and test analytics report run, who it went to, and whether each email succeeded."
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            {isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Refresh
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Runs recorded</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{totals.runs}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Emails delivered</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold text-success-ink">{totals.sent}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Emails failed</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold text-destructive">{totals.failed}</CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Input
          placeholder="Search by report, subject or sender…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-sm"
        />
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="sm:w-48">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="partial">Partial</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
            <SelectItem value="running">Running</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4" /> Runs
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading history…
            </div>
          ) : !filtered.length ? (
            <p className="p-6 text-sm text-muted-foreground">
              No report runs yet. Runs appear here after a scheduled report fires or you send a test report from
              Opportunity analytics.
            </p>
          ) : (
            <div className="divide-y">
              {filtered.map((run) => (
                <Collapsible
                  key={run.id}
                  open={openRun === run.id}
                  onOpenChange={(o) => setOpenRun(o ? run.id : null)}
                >
                  <CollapsibleTrigger className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-muted/50">
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${openRun === run.id ? "rotate-180" : ""}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{run.subject ?? run.report_key}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {fmt(run.started_at)} · {run.trigger_source} · {run.frequency}
                        {run.triggered_by_email ? ` · ${run.triggered_by_email}` : ""}
                      </p>
                    </div>
                    <div className="hidden shrink-0 text-right text-xs text-muted-foreground sm:block">
                      {run.sent_count}/{run.recipient_count} delivered
                      {run.failed_count ? ` · ${run.failed_count} failed` : ""}
                    </div>
                    <StatusBadge status={run.status} />
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    {run.error ? (
                      <p className="border-t bg-destructive/5 px-4 py-2 text-xs text-destructive">{run.error}</p>
                    ) : null}
                    <div className="border-t bg-muted/30">
                      {openRun === run.id ? <DeliveryRows runId={run.id} /> : null}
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
