import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Scale, AlertTriangle, Building2, GraduationCap, Download, FileText } from "lucide-react";
import {
  getEscrowReconciliation,
  type ReconIssue,
  type ReconLine,
} from "@/lib/escrow-reconciliation.functions";
import { downloadCSV, downloadPDF, type ExportCol } from "@/lib/table-export";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/escrow-reconciliation")({
  component: EscrowReconciliationPage,
  head: () => ({
    meta: [
      { title: "Escrow reconciliation | Grow-Link Pay" },
      {
        name: "description",
        content:
          "Match Grow-Link Pay escrow account movements to student disbursements and review discrepancies by institution and by student.",
      },
      { property: "og:title", content: "Escrow reconciliation | Grow-Link Pay" },
      {
        property: "og:description",
        content: "Reconcile escrow movements against student disbursements and resolve variances.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const ISSUE_LABEL: Record<ReconIssue, { label: string; tone: string }> = {
  matched: { label: "Matched", tone: "bg-primary/10 text-primary" },
  no_escrow_movement: { label: "No escrow movement", tone: "bg-destructive/10 text-destructive" },
  amount_mismatch: { label: "Amount mismatch", tone: "bg-destructive/10 text-destructive" },
  escrow_not_approved: {
    label: "Escrow not approved",
    tone: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  no_escrow_account: {
    label: "No escrow account",
    tone: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  orphan_movement: { label: "Unmatched movement", tone: "bg-destructive/10 text-destructive" },
};

const rand = (n: number) =>
  `R ${Number(n || 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (v: string | null) => (v ? new Date(v).toLocaleDateString("en-ZA") : "—");

function EscrowReconciliationPage() {
  const load = useServerFn(getEscrowReconciliation);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [issueFilter, setIssueFilter] = useState<string>("issues");
  const [search, setSearch] = useState("");

  const report = useQuery({
    queryKey: ["escrow-reconciliation", from, to],
    queryFn: () => load({ data: { from: from || null, to: to || null } }),
  });
  const data = report.data;

  const lines = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.lines ?? []).filter((l) => {
      if (issueFilter === "issues" && l.issue === "matched") return false;
      if (issueFilter !== "issues" && issueFilter !== "all" && l.issue !== issueFilter)
        return false;
      if (!term) return true;
      return [
        l.studentName,
        l.studentNumber,
        l.funderName,
        l.accommodationName,
        l.escrowAccountName,
        l.reference,
      ].some((v) => (v ?? "").toLowerCase().includes(term));
    });
  }, [data, issueFilter, search]);

  const cols: ExportCol<ReconLine>[] = [
    { header: "Date", value: (r) => day(r.date) },
    { header: "Student", value: (r) => r.studentName },
    { header: "Student number", value: (r) => r.studentNumber ?? "" },
    { header: "Funder", value: (r) => r.funderName },
    { header: "Residence", value: (r) => r.accommodationName ?? "" },
    { header: "Escrow account", value: (r) => r.escrowAccountName ?? "None" },
    { header: "Category", value: (r) => r.category },
    { header: "Disbursed", value: (r) => r.disbursedAmount.toFixed(2) },
    { header: "Escrow movement", value: (r) => r.escrowAmount.toFixed(2) },
    { header: "Variance", value: (r) => r.variance.toFixed(2) },
    { header: "Finding", value: (r) => ISSUE_LABEL[r.issue].label },
    { header: "Detail", value: (r) => r.detail },
  ];

  const exportCsv = () => {
    if (!lines.length) return toast.error("Nothing to export with the current filters.");
    downloadCSV("growlink-pay-escrow-reconciliation", lines, cols);
  };
  const exportPdf = async () => {
    if (!lines.length) return toast.error("Nothing to export with the current filters.");
    try {
      await downloadPDF(
        "growlink-pay-escrow-reconciliation",
        "Escrow reconciliation report",
        lines,
        cols,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not build the PDF.");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Escrow reconciliation"
        description="Match Grow-Link Pay escrow account movements against student disbursements, then review the differences per institution and per student."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          icon={Scale}
          label="Disbursed to students"
          value={rand(data?.totals.disbursed ?? 0)}
        />
        <Stat
          icon={Building2}
          label="Escrow movements"
          value={rand(data?.totals.escrowMovements ?? 0)}
        />
        <Stat
          icon={AlertTriangle}
          label="Net variance"
          value={rand(data?.totals.variance ?? 0)}
          tone={Math.abs(data?.totals.variance ?? 0) >= 0.01 ? "text-destructive" : undefined}
        />
        <Stat icon={FileText} label="Discrepancies" value={String(data?.totals.issues ?? 0)} />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Report period and filters</CardTitle>
          <CardDescription>
            Leave the dates blank to reconcile everything on record.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="recon-from">From</Label>
            <Input
              id="recon-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-40"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="recon-to">To</Label>
            <Input
              id="recon-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-40"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="recon-search">Search</Label>
            <Input
              id="recon-search"
              className="w-56"
              placeholder="Student, funder, residence…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>Finding</Label>
            <Select value={issueFilter} onValueChange={setIssueFilter}>
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="issues">Discrepancies only</SelectItem>
                <SelectItem value="all">All lines</SelectItem>
                {Object.entries(ISSUE_LABEL)
                  .filter(([k]) => k !== "matched")
                  .map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v.label}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" onClick={exportCsv}>
              <Download className="mr-2 h-4 w-4" />
              CSV
            </Button>
            <Button variant="outline" onClick={exportPdf}>
              <FileText className="mr-2 h-4 w-4" />
              PDF
            </Button>
          </div>
        </CardContent>
      </Card>

      {report.isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : report.isError ? (
        <Card>
          <CardContent className="p-6 text-sm text-destructive">
            {report.error instanceof Error
              ? report.error.message
              : "Could not load the reconciliation report."}
          </CardContent>
        </Card>
      ) : (
        <Tabs defaultValue="lines">
          <TabsList className="flex h-auto flex-wrap justify-start gap-1">
            <TabsTrigger value="lines">Line detail</TabsTrigger>
            <TabsTrigger value="institutions">By institution</TabsTrigger>
            <TabsTrigger value="students">By student</TabsTrigger>
          </TabsList>

          <TabsContent value="lines" className="mt-4">
            <Card>
              <CardContent className="overflow-x-auto p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Escrow account</TableHead>
                      <TableHead className="text-right">Disbursed</TableHead>
                      <TableHead className="text-right">Escrow</TableHead>
                      <TableHead className="text-right">Variance</TableHead>
                      <TableHead>Finding</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="py-10 text-center text-sm text-muted-foreground"
                        >
                          Nothing to reconcile for this period — every disbursement matches an
                          escrow movement.
                        </TableCell>
                      </TableRow>
                    ) : (
                      lines.map((l) => (
                        <TableRow key={`${l.kind}-${l.id}`}>
                          <TableCell className="whitespace-nowrap">{day(l.date)}</TableCell>
                          <TableCell>
                            <div className="font-medium">{l.studentName}</div>
                            <div className="text-xs text-muted-foreground">
                              {l.studentNumber ? `${l.studentNumber} · ` : ""}
                              {l.funderName}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div>{l.escrowAccountName ?? "—"}</div>
                            <div className="text-xs text-muted-foreground">
                              {l.accommodationName ?? l.category}
                            </div>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {rand(l.disbursedAmount)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {rand(l.escrowAmount)}
                          </TableCell>
                          <TableCell
                            className={`text-right tabular-nums ${Math.abs(l.variance) >= 0.01 ? "text-destructive" : ""}`}
                          >
                            {rand(l.variance)}
                          </TableCell>
                          <TableCell>
                            <Badge className={ISSUE_LABEL[l.issue].tone} variant="secondary">
                              {ISSUE_LABEL[l.issue].label}
                            </Badge>
                            <div className="mt-1 max-w-72 text-xs text-muted-foreground">
                              {l.detail}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="institutions" className="mt-4">
            <GroupTable
              icon={Building2}
              title="Institution view"
              description="Escrow account, funder and residence totals with the value still to be explained."
              rows={data?.byInstitution ?? []}
            />
          </TabsContent>

          <TabsContent value="students" className="mt-4">
            <GroupTable
              icon={GraduationCap}
              title="Student view"
              description="What each student was disbursed versus what moved through escrow on their behalf."
              rows={data?.byStudent ?? []}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

function GroupTable({
  icon: Icon,
  title,
  description,
  rows,
}: {
  icon: typeof Building2;
  title: string;
  description: string;
  rows: {
    key: string;
    label: string;
    sublabel: string | null;
    disbursedTotal: number;
    escrowTotal: number;
    variance: number;
    lines: number;
    issues: number;
  }[];
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="h-4 w-4" />
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="text-right">Disbursed</TableHead>
              <TableHead className="text-right">Escrow</TableHead>
              <TableHead className="text-right">Variance</TableHead>
              <TableHead className="text-right">Discrepancies</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                  No records for this period.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((g) => (
                <TableRow key={g.key}>
                  <TableCell>
                    <div className="font-medium">{g.label}</div>
                    {g.sublabel && (
                      <div className="text-xs text-muted-foreground">{g.sublabel}</div>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {rand(g.disbursedTotal)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{rand(g.escrowTotal)}</TableCell>
                  <TableCell
                    className={`text-right tabular-nums ${Math.abs(g.variance) >= 0.01 ? "text-destructive" : ""}`}
                  >
                    {rand(g.variance)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {g.issues} of {g.lines}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof Scale;
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className="rounded-md bg-primary/10 p-2 text-primary">
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className={`truncate text-lg font-semibold ${tone ?? ""}`}>{value}</div>
        </div>
      </CardContent>
    </Card>
  );
}
