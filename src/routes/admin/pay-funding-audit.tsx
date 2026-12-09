import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getFundingAudit, type AuditRow } from "@/lib/pay-funding-audit.functions";

export const Route = createFileRoute("/admin/pay-funding-audit")({
  head: () => ({
    meta: [
      { title: "Funded student audit — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Review every funded student row with its merchant, bank status and validation result in one list.",
      },
      { property: "og:title", content: "Funded student audit — Grow-Link Pay" },
      {
        property: "og:description",
        content:
          "Every funded student with merchant, bank verification and the checks that would block a payment.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PayFundingAuditPage,
});

const money = (v: number) =>
  new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: "ZAR",
    maximumFractionDigits: 2,
  }).format(v || 0);

const ALL = "__all__";

const RESULT_LABEL: Record<AuditRow["result"], string> = {
  ready: "Ready",
  warning: "Needs attention",
  blocked: "Blocked",
};

function ResultBadge({ result }: { result: AuditRow["result"] }) {
  return (
    <Badge
      variant={result === "ready" ? "default" : result === "warning" ? "secondary" : "destructive"}
    >
      {RESULT_LABEL[result]}
    </Badge>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl">{value}</CardTitle>
      </CardHeader>
      {hint ? (
        <CardContent className="pt-0 text-xs text-muted-foreground">{hint}</CardContent>
      ) : null}
    </Card>
  );
}

function csvCell(v: unknown) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function PayFundingAuditPage() {
  const load = useServerFn(getFundingAudit);
  const [year, setYear] = useState<string>(ALL);
  const [funderId, setFunderId] = useState<string>(ALL);
  const [universityId, setUniversityId] = useState<string>(ALL);
  const [result, setResult] = useState<string>(ALL);
  const [search, setSearch] = useState("");

  const filters = {
    academicYear: year === ALL ? null : Number(year),
    funderId: funderId === ALL ? null : funderId,
    universityId: universityId === ALL ? null : universityId,
    result: result === ALL ? null : (result as AuditRow["result"]),
  };

  const query = useQuery({
    queryKey: ["pay-funding-audit", filters],
    queryFn: () => load({ data: filters }),
    retry: 1,
  });

  const data = query.data;

  const rows = useMemo(() => {
    if (!data) return [] as AuditRow[];
    const term = search.trim().toLowerCase();
    if (!term) return data.rows;
    return data.rows.filter((r) =>
      [r.name, r.studentNumber, r.funderName, r.residenceName, r.merchantName, r.merchantCode]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term)),
    );
  }, [data, search]);

  function downloadCsv() {
    const header = [
      "Student",
      "Student number",
      "Funder",
      "Institution",
      "Year",
      "Residence",
      "Room",
      "Merchant",
      "Merchant code",
      "Merchant bank status",
      "Student bank status",
      "Approved",
      "Paid",
      "Result",
      "Issues",
    ];
    const lines = [header.join(",")];
    for (const r of rows) {
      lines.push(
        [
          r.name,
          r.studentNumber,
          r.funderName,
          r.universityName,
          r.academicYear,
          r.residenceName,
          r.roomLabel,
          r.merchantName,
          r.merchantCode,
          r.merchantBankStatus,
          r.studentBankStatus,
          r.approved,
          r.paid,
          RESULT_LABEL[r.result],
          r.issues.map((i) => `${i.field}: ${i.message}`).join(" | "),
        ]
          .map(csvCell)
          .join(","),
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `funded-student-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Funded student audit"
        description="Every funded student in one list — funder, residence merchant, bank verification and what would stop a payment."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metric
          label="Rows shown"
          value={String(rows.length)}
          hint={data ? `${data.totals.rows} match the filters` : undefined}
        />
        <Metric label="Ready to pay" value={String(data?.totals.ready ?? 0)} />
        <Metric label="Needs attention" value={String(data?.totals.warning ?? 0)} />
        <Metric
          label="Blocked"
          value={String(data?.totals.blocked ?? 0)}
          hint="Something must be fixed before payment"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
          <CardDescription>Narrow the list, then download it for your records.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-5">
          <div className="space-y-1.5">
            <Label htmlFor="audit-search">Search</Label>
            <Input
              id="audit-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, number, residence"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Academic year</Label>
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger>
                <SelectValue placeholder="All years" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All years</SelectItem>
                {(data?.academicYears ?? []).map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Funder</Label>
            <Select value={funderId} onValueChange={setFunderId}>
              <SelectTrigger>
                <SelectValue placeholder="All funders" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All funders</SelectItem>
                {(data?.funders ?? []).map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Institution</Label>
            <Select value={universityId} onValueChange={setUniversityId}>
              <SelectTrigger>
                <SelectValue placeholder="All institutions" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All institutions</SelectItem>
                {(data?.universities ?? []).map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Result</Label>
            <Select value={result} onValueChange={setResult}>
              <SelectTrigger>
                <SelectValue placeholder="All results" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All results</SelectItem>
                <SelectItem value="ready">Ready</SelectItem>
                <SelectItem value="warning">Needs attention</SelectItem>
                <SelectItem value="blocked">Blocked</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end gap-2 md:col-span-5">
            <Button variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>
              {query.isFetching ? "Refreshing…" : "Refresh"}
            </Button>
            <Button variant="outline" onClick={downloadCsv} disabled={!rows.length}>
              Download list (CSV)
            </Button>
          </div>
        </CardContent>
      </Card>

      {query.isError ? (
        <Alert variant="destructive">
          <AlertTitle>We could not load the audit</AlertTitle>
          <AlertDescription>
            {(query.error as Error)?.message ?? "Please try again."}
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Funded students</CardTitle>
          <CardDescription>One row per funded student record.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {query.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No funded student records match these filters yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Funder / institution</TableHead>
                  <TableHead>Residence &amp; room</TableHead>
                  <TableHead>Merchant</TableHead>
                  <TableHead>Bank status</TableHead>
                  <TableHead className="text-right">Approved</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead>Result</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.profileId}>
                    <TableCell>
                      <div className="font-medium">{r.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.studentNumber ?? "No student number"} · {r.academicYear} ·{" "}
                        {r.residenceStatus || "—"}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      <div>{r.funderName ?? "No funder"}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.universityName ?? "No institution"}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      <div>{r.residenceName ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.roomLabel ? `Room ${r.roomLabel}` : "No room"}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      <div>{r.merchantName ?? "None"}</div>
                      <div className="text-xs text-muted-foreground">{r.merchantCode ?? "—"}</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div>
                        Merchant: {r.merchantBankStatus ?? "none"}
                        {r.merchantBank ? ` · ${r.merchantBank}` : ""}
                      </div>
                      <div className="text-muted-foreground">
                        Student: {r.studentBankStatus ?? "none"}
                        {r.studentBank ? ` · ${r.studentBank}` : ""}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">{money(r.approved)}</TableCell>
                    <TableCell className="text-right">{money(r.paid)}</TableCell>
                    <TableCell>
                      <ResultBadge result={r.result} />
                      {r.issues.length ? (
                        <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                          {r.issues.map((i, idx) => (
                            <li key={idx}>
                              <span
                                className={
                                  i.severity === "blocking" ? "text-destructive" : undefined
                                }
                              >
                                {i.field}:
                              </span>{" "}
                              {i.message}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
