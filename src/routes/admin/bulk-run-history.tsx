import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Download, History, Mail, RefreshCw, Search, X } from "lucide-react";
import { getBulkAccountRuns, getEmailProviderStatus, sendRunWelcomeEmailsFn } from "@/lib/bulk-accounts.functions";
import type { ProvisionRow, RunLogEntry } from "@/lib/bulk-accounts";
import { saveBlob } from "@/lib/download";

export const Route = createFileRoute("/admin/bulk-run-history")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Bulk sign-in run history — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Status and detailed results of every bulk sign-in provisioning run: accounts created, linked, reset, skipped or failed.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BulkRunHistoryPage,
});

type Outcome = ProvisionRow["outcome"];

const OUTCOME_LABEL: Record<Outcome, string> = {
  created: "Created",
  linked: "Linked",
  password_reset: "Password reset",
  skipped: "Skipped",
  error: "Failed",
};

function outcomeVariant(outcome: Outcome): "default" | "secondary" | "outline" | "destructive" {
  if (outcome === "created") return "default";
  if (outcome === "error" || outcome === "skipped") return "destructive";
  return "secondary";
}

/** A run is healthy only when nothing was skipped and nothing failed. */
function runStatus(run: RunLogEntry): { label: string; variant: "default" | "secondary" | "destructive" } {
  if (run.failed_count > 0) return { label: "Completed with failures", variant: "destructive" };
  if (run.skipped_count > 0) return { label: "Completed with skips", variant: "secondary" };
  return { label: "Completed", variant: "default" };
}

function csvCell(v: unknown): string {
  const t = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

function exportRows(run: RunLogEntry, rows: ProvisionRow[]) {
  const header = [
    "run_at", "run_id", "kind", "run_by", "scope",
    "record_id", "name", "email", "outcome", "detail", "reason_codes", "emailed", "email_error",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        run.created_at, run.id, run.kind, run.actor_email ?? "", run.scope,
        r.id, r.label, r.email, r.outcome, r.detail ?? "",
        (r.reasons ?? []).map((x) => `${x.field}:${x.code}`).join(" | "),
        r.emailed ? "yes" : "no", r.emailError ?? "",
      ].map(csvCell).join(","),
    );
  }
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  saveBlob(blob, `bulk-run-${run.kind}-${run.created_at.slice(0, 10)}.csv`);
  toast.success(`${rows.length} record(s) exported`);
}

function Kpi({ label, value, tone }: { label: string; value: number; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={`text-2xl font-semibold ${
          tone === "bad" ? "text-destructive" : tone === "good" ? "text-primary" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function RunDetail({ run, onRefresh }: { run: RunLogEntry; onRefresh: () => void }) {
  const [filter, setFilter] = useState<"all" | Outcome>("all");
  const [q, setQ] = useState("");
  const [sending, setSending] = useState<"pending" | "shown" | null>(null);
  const rows = run.rows ?? [];

  const emailStatus = useServerFn(getEmailProviderStatus);
  const sendEmails = useServerFn(sendRunWelcomeEmailsFn);
  const providerQ = useQuery({
    queryKey: ["email-provider-status"],
    queryFn: () => emailStatus(),
    staleTime: 5 * 60 * 1000,
  });
  const emailReady = Boolean((providerQ.data as { configured?: boolean } | undefined)?.configured);

  const emailable = (r: ProvisionRow) =>
    r.outcome !== "skipped" && r.outcome !== "error" && Boolean(r.email) && r.email !== "—";

  async function send(mode: "pending" | "shown", ids?: string[]) {
    setSending(mode);
    try {
      const res = (await sendEmails({ data: { runId: run.id, ids } })) as {
        attempted: number;
        sent: number;
        failed: number;
      };
      if (res.attempted === 0) toast.info("No records needed a welcome email.");
      else if (res.failed === 0) toast.success(`${res.sent} welcome email(s) sent`);
      else toast.warning(`${res.sent} sent, ${res.failed} failed — see the Welcome email column`);
      onRefresh();
    } catch (e) {
      toast.error((e as Error).message || "Could not send the welcome emails");
    } finally {
      setSending(null);
    }
  }


  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== "all" && r.outcome !== filter) return false;
      if (!needle) return true;
      return [r.label, r.email, r.outcome, r.detail ?? "", ...(r.reasons ?? []).map((x) => `${x.field} ${x.code} ${x.message}`)]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [rows, filter, q]);

  const count = (o: Outcome) => rows.filter((r) => r.outcome === o).length;
  const pendingCount = rows.filter((r) => emailable(r) && !r.emailed).length;

  return (
    <Card className="shadow-soft">
      <CardHeader className="pb-3">
        <CardTitle className="text-base capitalize">
          {run.kind} run · {new Date(run.created_at).toLocaleString()}
        </CardTitle>
        <CardDescription>
          Run by {run.actor_email ?? "—"} · scope {run.scope} ·{" "}
          {run.reset_existing ? "existing passwords reset" : "existing passwords kept"} ·{" "}
          {run.send_welcome_email ? "welcome emails on" : "welcome emails off"}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Kpi label="Total records" value={run.total} />
          <Kpi label="Created" value={run.created_count} tone="good" />
          <Kpi label="Linked" value={run.linked_count} />
          <Kpi label="Password reset" value={run.reset_count} />
          <Kpi label="Skipped" value={run.skipped_count} tone={run.skipped_count ? "bad" : undefined} />
          <Kpi label="Failed" value={run.failed_count} tone={run.failed_count ? "bad" : undefined} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, email or reason…"
              className="pl-8"
            />
          </div>
          <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
            <SelectTrigger className="w-[190px]">
              <SelectValue placeholder="Outcome" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All outcomes ({rows.length})</SelectItem>
              <SelectItem value="created">Created ({count("created")})</SelectItem>
              <SelectItem value="linked">Linked ({count("linked")})</SelectItem>
              <SelectItem value="password_reset">Password reset ({count("password_reset")})</SelectItem>
              <SelectItem value="skipped">Skipped ({count("skipped")})</SelectItem>
              <SelectItem value="error">Failed ({count("error")})</SelectItem>
            </SelectContent>
          </Select>
          {(q || filter !== "all") && (
            <Button variant="ghost" size="sm" onClick={() => { setQ(""); setFilter("all"); }}>
              <X className="mr-1 h-3 w-3" /> Clear
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => exportRows(run, visible)} disabled={visible.length === 0}>
            <Download className="mr-2 h-4 w-4" /> Export shown ({visible.length})
          </Button>
          <Button
            size="sm"
            onClick={() => send("pending")}
            disabled={!emailReady || sending !== null || pendingCount === 0}
            title={emailReady ? undefined : "Connect an email provider to send welcome emails"}
          >
            <Mail className="mr-2 h-4 w-4" />
            {sending === "pending" ? "Sending…" : `Send welcome emails (${pendingCount})`}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => send("shown", visible.filter(emailable).map((r) => r.id))}
            disabled={!emailReady || sending !== null || visible.filter(emailable).length === 0}
            title={emailReady ? undefined : "Connect an email provider to send welcome emails"}
          >
            {sending === "shown" ? "Resending…" : `Resend shown (${visible.filter(emailable).length})`}
          </Button>
        </div>

        {visible.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No records match this view.</p>
        ) : (
          <div className="max-h-[28rem] overflow-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Sign-in email</TableHead>
                  <TableHead>Outcome</TableHead>
                  <TableHead>Welcome email</TableHead>
                  <TableHead>Reason / detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((r) => (
                  <TableRow key={`${run.id}-${r.id}`}>
                    <TableCell className="text-xs font-medium">{r.label}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{r.email}</TableCell>
                    <TableCell className="text-xs">
                      <Badge variant={outcomeVariant(r.outcome)} className="text-[10px]">
                        {OUTCOME_LABEL[r.outcome]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.emailed ? (
                        <Badge variant="secondary" className="text-[10px]">Sent</Badge>
                      ) : (
                        <span className="text-muted-foreground" title={r.emailError}>
                          {r.emailError ? "Failed" : "—"}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      {(r.reasons ?? []).length > 0 ? (
                        <span className="flex flex-wrap gap-1">
                          {(r.reasons ?? []).map((x) => (
                            <span
                              key={`${r.id}-${x.field}-${x.code}`}
                              className="inline-flex items-center gap-1 rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] text-destructive"
                              title={x.value ? `${x.message} (got: ${x.value})` : x.message}
                            >
                              <code className="font-mono">{x.field}</code>
                              <span className="font-semibold">{x.code}</span>
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{r.detail ?? "—"}</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function BulkRunHistoryPage() {
  const fetchRuns = useServerFn(getBulkAccountRuns);
  const runsQ = useQuery({ queryKey: ["bulk-account-runs"], queryFn: () => fetchRuns() });
  const runs = ((runsQ.data as RunLogEntry[] | undefined) ?? []);

  const [kind, setKind] = useState<"all" | "student" | "provider">("all");
  const [selected, setSelected] = useState<string | null>(null);

  const filtered = useMemo(() => runs.filter((r) => kind === "all" || r.kind === kind), [runs, kind]);
  const current = filtered.find((r) => r.id === selected) ?? filtered[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bulk sign-in run history"
        description="Status and per-record results of every bulk sign-in provisioning run — created, linked, password reset, skipped or failed."
      />

      <Card className="shadow-soft">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4" /> Runs ({filtered.length})
          </CardTitle>
          <CardDescription>Select a run to inspect every account it touched.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
              <SelectTrigger className="w-[170px]"><SelectValue placeholder="Type" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="student">Students</SelectItem>
                <SelectItem value="provider">Providers</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={() => runsQ.refetch()} disabled={runsQ.isFetching}>
              <RefreshCw className={`mr-2 h-4 w-4 ${runsQ.isFetching ? "animate-spin" : ""}`} /> Refresh
            </Button>
          </div>

          {runsQ.isLoading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : filtered.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No runs recorded yet.</p>
          ) : (
            <div className="max-h-80 overflow-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Run by</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Breakdown</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((run) => {
                    const status = runStatus(run);
                    return (
                      <TableRow key={run.id} className={current?.id === run.id ? "bg-muted/50" : undefined}>
                        <TableCell className="text-xs">{new Date(run.created_at).toLocaleString()}</TableCell>
                        <TableCell className="text-xs capitalize">{run.kind}</TableCell>
                        <TableCell className="text-xs">{run.actor_email ?? "—"}</TableCell>
                        <TableCell className="text-xs">
                          <Badge variant={status.variant} className="text-[10px]">{status.label}</Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          <span className="flex flex-wrap gap-1">
                            <Badge variant="secondary" className="text-[10px]">{run.created_count} created</Badge>
                            <Badge variant="outline" className="text-[10px]">{run.linked_count} linked</Badge>
                            {run.reset_count > 0 && (
                              <Badge variant="outline" className="text-[10px]">{run.reset_count} reset</Badge>
                            )}
                            {run.skipped_count > 0 && (
                              <Badge variant="destructive" className="text-[10px]">{run.skipped_count} skipped</Badge>
                            )}
                            {run.failed_count > 0 && (
                              <Badge variant="destructive" className="text-[10px]">{run.failed_count} failed</Badge>
                            )}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" onClick={() => setSelected(run.id)}>
                            View
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {current && <RunDetail key={current.id} run={current} onRefresh={() => runsQ.refetch()} />}
    </div>
  );
}
