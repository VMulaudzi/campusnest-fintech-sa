import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { KeyRound, GraduationCap, Building2, ShieldAlert, RefreshCw, Link2, History, Download, Search, X } from "lucide-react";
import {
  getStudentAccountCandidates,
  getProviderAccountCandidates,
  createStudentAccounts,
  createProviderAccounts,
  getBulkAccountRuns,
} from "@/lib/bulk-accounts.functions";
import type { CandidateRow, ProvisionResult, RunLogEntry } from "@/lib/bulk-accounts";
import { saveBlob } from "@/lib/download";

export const Route = createFileRoute("/admin/bulk-accounts")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Bulk sign-in accounts — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Create sign-in accounts for bulk-uploaded students and accommodation providers and link them to their records.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BulkAccountsPage,
});

function ResultSummary({ result }: { result: ProvisionResult }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 text-xs">
        <Badge variant="secondary">{result.created} created</Badge>
        <Badge variant="secondary">{result.linked} already existed</Badge>
        <Badge variant="secondary">{result.reset} password reset</Badge>
        <Badge variant="outline">{result.skipped} skipped</Badge>
        <Badge variant="secondary">{result.emailed} onboarding email(s) sent</Badge>
        {result.failed > 0 && <Badge variant="destructive">{result.failed} failed</Badge>}
      </div>
      {result.summaryEmail && (
        <p className={`text-xs ${result.summaryEmail.sent ? "text-muted-foreground" : "text-warning"}`}>
          {result.summaryEmail.sent
            ? `Run summary with the CSV attached emailed to ${result.summaryEmail.to}.`
            : `Run summary email not sent: ${result.summaryEmail.error}`}
        </p>
      )}
      {result.rows.some((r) => r.emailError) && (
        <div className="max-h-40 overflow-y-auto rounded-lg border border-warning/40 bg-warning/5 text-xs">
          {result.rows
            .filter((r) => r.emailError)
            .map((r) => (
              <div key={`mail-${r.id}`} className="flex gap-2 border-b px-3 py-1.5 last:border-b-0">
                <span className="font-medium">{r.label}</span>
                <span className="text-muted-foreground">Onboarding email not sent — {r.emailError}</span>
              </div>
            ))}
        </div>
      )}
      {result.rows.some((r) => r.outcome === "error" || r.outcome === "skipped") && (
        <div className="max-h-56 overflow-y-auto rounded-lg border text-xs">
          {result.rows
            .filter((r) => r.outcome === "error" || r.outcome === "skipped")
            .map((r) => (
              <div key={r.id} className="flex gap-2 border-b px-3 py-1.5 last:border-b-0">
                <span className="font-medium">{r.label}</span>
                <span className="text-muted-foreground">
                  {(r.reasons ?? []).length
                    ? (r.reasons ?? []).map((x) => `${x.field}: ${x.code} — ${x.message}`).join("; ")
                    : (r.detail ?? r.outcome)}
                </span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

function CandidateTable({
  rows,
  secretLabel,
  loading,
}: {
  rows: CandidateRow[];
  secretLabel: string;
  loading: boolean;
}) {
  if (loading) return <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>;
  if (rows.length === 0)
    return <p className="py-6 text-center text-sm text-muted-foreground">No records to provision yet.</p>;
  return (
    <div className="max-h-80 overflow-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Username (email)</TableHead>
            <TableHead>{secretLabel}</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-medium">{r.label}</TableCell>
              <TableCell className="text-xs">{r.email ?? "—"}</TableCell>
              <TableCell className="text-xs">{r.secret ? "•".repeat(Math.min(r.secret.length, 10)) : "—"}</TableCell>
              <TableCell className="text-xs">
                {r.issue ? (
                  <span className="text-destructive">{r.issue}</span>
                ) : r.linked ? (
                  <Badge variant="secondary" className="text-[11px]">Linked</Badge>
                ) : (
                  <Badge variant="outline" className="text-[11px]">Ready</Badge>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Tracks every candidate that has ever been blocked, so we can re-run linking once details are corrected. */
function useBlockedTracker(rows: CandidateRow[] | undefined) {
  const seen = useRef<Map<string, string>>(new Map());
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!rows) return;
    let changed = false;
    for (const r of rows) {
      if (r.issue && !seen.current.has(r.id)) {
        seen.current.set(r.id, r.issue);
        changed = true;
      }
    }
    if (changed) setVersion((v) => v + 1);
  }, [rows]);

  return useMemo(() => {
    void version;
    const current = rows ?? [];
    const stillBlocked = current.filter((r) => r.issue);
    const fixed = current.filter((r) => seen.current.has(r.id) && !r.issue && !r.linked);
    return { stillBlocked, fixed };
  }, [rows, version]);
}

function BlockedPanel({
  stillBlocked,
  fixed,
  onRecheck,
  onLink,
  rechecking,
  linking,
  hint,
}: {
  stillBlocked: CandidateRow[];
  fixed: CandidateRow[];
  onRecheck: () => void;
  onLink: (ids: string[]) => void;
  rechecking: boolean;
  linking: boolean;
  hint: string;
}) {
  if (stillBlocked.length === 0 && fixed.length === 0) return null;
  return (
    <div className="space-y-3 rounded-lg border border-warning/40 bg-warning/5 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium">Blocked accounts</p>
        <Badge variant="outline" className="text-[11px]">{stillBlocked.length} still blocked</Badge>
        {fixed.length > 0 && (
          <Badge variant="secondary" className="text-[11px]">{fixed.length} now fixed</Badge>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
      {stillBlocked.length > 0 && (
        <div className="max-h-40 overflow-y-auto rounded-md border bg-background text-xs">
          {stillBlocked.map((r) => (
            <div key={`blocked-${r.id}`} className="flex gap-2 border-b px-3 py-1.5 last:border-b-0">
              <span className="font-medium">{r.label}</span>
              <span className="text-destructive">{r.issue}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={onRecheck} disabled={rechecking}>
          <RefreshCw className={`mr-2 h-4 w-4 ${rechecking ? "animate-spin" : ""}`} />
          {rechecking ? "Re-checking…" : "Re-check details"}
        </Button>
        <Button
          size="sm"
          onClick={() => onLink(fixed.map((r) => r.id))}
          disabled={linking || fixed.length === 0}
        >
          <Link2 className="mr-2 h-4 w-4" />
          {linking ? "Linking…" : `Re-run linking (${fixed.length})`}
        </Button>
      </div>
    </div>
  );
}

const CSV_HEADERS = [
  "run_at","run_id","kind","run_by","scope","reset_existing","welcome_email",
  "record_id","record","username_email","outcome","linked_or_blocked","detail","reason_fields","reason_codes","reason_details","onboarding_emailed","email_error",
];

function csvCell(v: unknown): string {
  const t = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

type RowFilter = "all" | "linked" | "blocked";

function isBlocked(outcome: string) {
  return outcome === "skipped" || outcome === "error";
}

/** One CSV line per record in each run, optionally narrowed to linked-only or blocked-only rows. */
function runsToCsv(runs: RunLogEntry[], filter: RowFilter = "all"): string {
  const lines = [CSV_HEADERS.join(",")];
  for (const run of runs) {
    const matching = (run.rows ?? []).filter(
      (r) => filter === "all" || (filter === "blocked" ? isBlocked(r.outcome) : !isBlocked(r.outcome)),
    );
    if (filter !== "all" && matching.length === 0) continue;
    const rows = matching.length ? matching : [null];
    for (const r of rows) {
      const status = !r ? "no records" : isBlocked(r.outcome) ? "blocked" : "linked";
      lines.push(
        [
          run.created_at, run.id, run.kind, run.actor_email ?? "", run.scope,
          run.reset_existing, run.send_welcome_email,
          r?.id ?? "", r?.label ?? "", r?.email ?? "", r?.outcome ?? "", status,
          r?.detail ?? "",
          (r?.reasons ?? []).map((x) => x.field).join(" | "),
          (r?.reasons ?? []).map((x) => x.code).join(" | "),
          (r?.reasons ?? []).map((x) => `${x.field}:${x.code} — ${x.message}${x.value ? ` (got: ${x.value})` : ""}`).join(" | "),
          r?.emailed ? "yes" : "no", r?.emailError ?? "",
        ].map(csvCell).join(","),
      );
    }
  }
  return lines.join("\n");
}

function countRows(runs: RunLogEntry[], filter: RowFilter) {
  return runs.reduce(
    (n, run) =>
      n +
      (run.rows ?? []).filter(
        (r) => filter === "all" || (filter === "blocked" ? isBlocked(r.outcome) : !isBlocked(r.outcome)),
      ).length,
    0,
  );
}

function downloadCsv(runs: RunLogEntry[], filter: RowFilter = "all") {
  const blob = new Blob([runsToCsv(runs, filter)], { type: "text/csv;charset=utf-8" });
  const suffix = filter === "all" ? "" : `-${filter}`;
  saveBlob(blob, `bulk-account-runs${suffix}-${new Date().toISOString().slice(0, 10)}.csv`);
}

function RunHistory({
  runs,
  loading,
  onRefresh,
  refreshing,
}: {
  runs: RunLogEntry[];
  loading: boolean;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | "student" | "provider">("all");
  const [status, setStatus] = useState<"all" | "blocked" | "clean" | "created" | "failed">("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return runs.filter((run) => {
      if (kind !== "all" && run.kind !== kind) return false;

      const blocked = (run.rows ?? []).filter((r) => isBlocked(r.outcome)).length;
      if (status === "blocked" && blocked === 0) return false;
      if (status === "clean" && blocked > 0) return false;
      if (status === "created" && run.created_count === 0) return false;
      if (status === "failed" && run.failed_count === 0) return false;

      const day = run.created_at.slice(0, 10);
      if (from && day < from) return false;
      if (to && day > to) return false;

      if (!needle) return true;
      const haystack = [
        run.actor_email ?? "",
        run.kind,
        run.scope,
        ...(run.rows ?? []).flatMap((r) => [
          r.label, r.email, r.outcome, r.detail ?? "",
          ...(r.reasons ?? []).flatMap((x) => [x.field, x.code, x.message]),
        ]),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [runs, q, kind, status, from, to]);

  const activeFilters = Boolean(q || kind !== "all" || status !== "all" || from || to);
  const clearFilters = () => {
    setQ("");
    setKind("all");
    setStatus("all");
    setFrom("");
    setTo("");
  };

  return (
    <Card className="shadow-soft">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <History className="h-4 w-4" /> Run history ({filtered.length}{activeFilters ? ` of ${runs.length}` : ""})
        </CardTitle>
        <CardDescription>
          Every provisioning run is logged with who ran it, the options used and which records were linked or blocked.
          Search by person, residence, email or status, and narrow by type and date. Exports follow the filters below.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative sm:col-span-2">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, email, admin or reason…"
              className="pl-8"
            />
          </div>
          <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
            <SelectTrigger><SelectValue placeholder="Type" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              <SelectItem value="student">Students</SelectItem>
              <SelectItem value="provider">Providers</SelectItem>
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
            <SelectTrigger><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any status</SelectItem>
              <SelectItem value="blocked">Has blocked records</SelectItem>
              <SelectItem value="clean">No blocked records</SelectItem>
              <SelectItem value="created">Created accounts</SelectItem>
              <SelectItem value="failed">Had failures</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex items-center gap-1">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
            <span className="text-xs text-muted-foreground">to</span>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          </div>
        </div>
        {activeFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters} className="h-7 px-2 text-xs">
            <X className="mr-1 h-3 w-3" /> Clear filters
          </Button>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={refreshing}>
            <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? "animate-spin" : ""}`} /> Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => {
              downloadCsv(filtered);
              toast.success("Audit log exported");
            }}
            disabled={filtered.length === 0}
          >
            <Download className="mr-2 h-4 w-4" /> Export all ({countRows(filtered, "all")})
          </Button>
          <Button
            size="sm"
            variant="destructive"
            onClick={() => {
              downloadCsv(filtered, "blocked");
              toast.success("Blocked records exported");
            }}
            disabled={countRows(filtered, "blocked") === 0}
          >
            <Download className="mr-2 h-4 w-4" /> Export blocked ({countRows(filtered, "blocked")})
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              downloadCsv(filtered, "linked");
              toast.success("Linked records exported");
            }}
            disabled={countRows(filtered, "linked") === 0}
          >
            <Download className="mr-2 h-4 w-4" /> Export linked ({countRows(filtered, "linked")})
          </Button>
        </div>
        {loading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {runs.length === 0 ? "No runs recorded yet." : "No runs match these filters."}
          </p>
        ) : (
          <div className="max-h-96 overflow-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Run by</TableHead>
                  <TableHead>Scope</TableHead>
                  <TableHead>Outcome</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((run) => {
                  const blocked = (run.rows ?? []).filter((r) => isBlocked(r.outcome));
                  return (
                    <Fragment key={run.id}>
                      <TableRow>
                        <TableCell className="text-xs">{new Date(run.created_at).toLocaleString()}</TableCell>
                        <TableCell className="text-xs capitalize">{run.kind}</TableCell>
                        <TableCell className="text-xs">{run.actor_email ?? "—"}</TableCell>
                        <TableCell className="text-xs">{run.scope}</TableCell>
                        <TableCell className="text-xs">
                          <span className="flex flex-wrap gap-1">
                            <Badge variant="secondary" className="text-[11px]">{run.created_count} created</Badge>
                            <Badge variant="outline" className="text-[11px]">{run.linked_count} linked</Badge>
                            {run.reset_count > 0 && (
                              <Badge variant="outline" className="text-[11px]">{run.reset_count} reset</Badge>
                            )}
                            {blocked.length > 0 && (
                              <Badge variant="destructive" className="text-[11px]">{blocked.length} blocked</Badge>
                            )}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setOpenId(openId === run.id ? null : run.id)}
                          >
                            {openId === run.id ? "Hide" : "Details"}
                          </Button>
                        </TableCell>
                      </TableRow>
                      {openId === run.id && (
                        <TableRow>
                          <TableCell colSpan={6} className="bg-muted/40 text-xs">
                            <div className="max-h-56 space-y-1 overflow-y-auto">
                              {(run.rows ?? []).map((r) => (
                                <div key={`${run.id}-${r.id}`} className="flex flex-wrap gap-2">
                                  <span className="font-medium">{r.label}</span>
                                  <span className="text-muted-foreground">{r.email}</span>
                                  <Badge
                                    variant={
                                      isBlocked(r.outcome) ? "destructive" : "secondary"
                                    }
                                    className="text-[10px]"
                                  >
                                    {isBlocked(r.outcome) ? "blocked" : "linked"} · {r.outcome}
                                  </Badge>
                                  {(r.reasons ?? []).length > 0 ? (
                                    <span className="flex flex-wrap items-center gap-1">
                                      {(r.reasons ?? []).map((x) => (
                                        <span
                                          key={`${run.id}-${r.id}-${x.field}-${x.code}`}
                                          className="inline-flex items-center gap-1 rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] text-destructive"
                                          title={x.value ? `${x.message} (got: ${x.value})` : x.message}
                                        >
                                          <code className="font-mono">{x.field}</code>
                                          <span className="font-semibold">{x.code}</span>
                                          <span className="text-destructive/80">— {x.message}</span>
                                        </span>
                                      ))}
                                    </span>
                                  ) : (
                                    r.detail && <span className="text-muted-foreground">{r.detail}</span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function BulkAccountsPage() {
  const [resetExisting, setResetExisting] = useState(false);
  const [sendWelcomeEmail, setSendWelcomeEmail] = useState(true);
  const [studentResult, setStudentResult] = useState<ProvisionResult | null>(null);
  const [providerResult, setProviderResult] = useState<ProvisionResult | null>(null);

  const fetchStudents = useServerFn(getStudentAccountCandidates);
  const fetchProviders = useServerFn(getProviderAccountCandidates);
  const runStudents = useServerFn(createStudentAccounts);
  const runProviders = useServerFn(createProviderAccounts);

  const studentsQ = useQuery({ queryKey: ["bulk-account-students"], queryFn: () => fetchStudents() });
  const providersQ = useQuery({ queryKey: ["bulk-account-providers"], queryFn: () => fetchProviders() });
  const fetchRuns = useServerFn(getBulkAccountRuns);
  const runsQ = useQuery({ queryKey: ["bulk-account-runs"], queryFn: () => fetchRuns() });

  const studentBlocked = useBlockedTracker(studentsQ.data);
  const providerBlocked = useBlockedTracker(providersQ.data);

  const students = useMutation({
    mutationFn: (ids?: string[]) =>
      runStudents({ data: { resetExisting, sendWelcomeEmail, ...(ids?.length ? { ids } : {}) } }),
    onSuccess: (r) => {
      setStudentResult(r);
      studentsQ.refetch();
      runsQ.refetch();
      toast.success(`${r.created} student login(s) created`, {
        description: `${r.linked} already existed, ${r.skipped} skipped, ${r.failed} failed, ${r.emailed} onboarding email(s) sent.`,
      });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const providers = useMutation({
    mutationFn: (ids?: string[]) =>
      runProviders({ data: { resetExisting, sendWelcomeEmail, ...(ids?.length ? { ids } : {}) } }),
    onSuccess: (r) => {
      setProviderResult(r);
      providersQ.refetch();
      runsQ.refetch();
      toast.success(`${r.created} provider login(s) created`, {
        description: `${r.linked} already existed, ${r.skipped} skipped, ${r.failed} failed, ${r.emailed} onboarding email(s) sent.`,
      });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bulk sign-in accounts"
        description="Give bulk-uploaded students and accommodation providers a login and link it to their existing records."
      />

      <Card className="border-warning/40 bg-warning/5 shadow-soft">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
            <p className="text-sm text-muted-foreground">
              Student numbers and cell numbers are first-time passwords only. Ask everyone to change their password
              after their first sign-in — anyone who knows the number can otherwise sign in as them.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Switch id="reset" checked={resetExisting} onCheckedChange={setResetExisting} />
              <Label htmlFor="reset" className="text-xs">Reset password on existing accounts</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch id="welcome" checked={sendWelcomeEmail} onCheckedChange={setSendWelcomeEmail} />
              <Label htmlFor="welcome" className="text-xs">Email new accounts their next steps</Label>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-soft">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <GraduationCap className="h-4 w-4" /> Students ({studentsQ.data?.length ?? 0})
          </CardTitle>
          <CardDescription>
            Username is the student's email, password is their student number. Each login links to that student's
            approvals, allocations, intake and exit verifications and maintenance requests.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <CandidateTable rows={studentsQ.data ?? []} secretLabel="Password (student number)" loading={studentsQ.isLoading} />
          <Button onClick={() => students.mutate(undefined)} disabled={students.isPending}>
            <KeyRound className="mr-2 h-4 w-4" />
            {students.isPending ? "Creating logins…" : "Create student logins"}
          </Button>
          <BlockedPanel
            stillBlocked={studentBlocked.stillBlocked}
            fixed={studentBlocked.fixed}
            rechecking={studentsQ.isFetching}
            linking={students.isPending}
            onRecheck={() => studentsQ.refetch()}
            onLink={(ids) => students.mutate(ids)}
            hint="Add the missing email or student number on the student record, then re-check and re-run linking for just those students."
          />
          {studentResult && <ResultSummary result={studentResult} />}
        </CardContent>
      </Card>

      <Card className="shadow-soft">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4" /> Accommodation providers ({providersQ.data?.length ?? 0})
          </CardTitle>
          <CardDescription>
            Username is the residence contact email, password is the cell number. Each login links to that residence,
            its rooms, university links, accreditation applications, allocations and maintenance. Add a contact email
            and cell number on the accommodation record to make it eligible.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <CandidateTable rows={providersQ.data ?? []} secretLabel="Password (cell number)" loading={providersQ.isLoading} />
          <Button onClick={() => providers.mutate(undefined)} disabled={providers.isPending}>
            <KeyRound className="mr-2 h-4 w-4" />
            {providers.isPending ? "Creating logins…" : "Create provider logins"}
          </Button>
          <BlockedPanel
            stillBlocked={providerBlocked.stillBlocked}
            fixed={providerBlocked.fixed}
            rechecking={providersQ.isFetching}
            linking={providers.isPending}
            onRecheck={() => providersQ.refetch()}
            onLink={(ids) => providers.mutate(ids)}
            hint="Add the provider sign-in email and cell number on the accommodation record, then re-check and re-run linking for just those residences."
          />
          {providerResult && <ResultSummary result={providerResult} />}
        </CardContent>
      </Card>

      <RunHistory
        runs={(runsQ.data as RunLogEntry[] | undefined) ?? []}
        loading={runsQ.isLoading}
        refreshing={runsQ.isFetching}
        onRefresh={() => runsQ.refetch()}
      />
    </div>
  );
}
