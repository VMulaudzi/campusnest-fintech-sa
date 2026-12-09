import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Download, Upload, XCircle } from "lucide-react";
import { saveSheet } from "@/lib/workbook-download";
import {
  FUNDED_HEADERS,
  fundedTemplateRows,
  mapRecord,
  type FundedRowInput,
} from "@/lib/pay-bulk-upload";
import {
  applyFundedStudentUpload,
  previewFundedStudentUpload,
  type ApplyResult,
  type PreviewResult,
} from "@/lib/pay-bulk-upload.functions";

export const Route = createFileRoute("/admin/pay-bulk-upload")({
  head: () => ({
    meta: [
      { title: "Funded student bulk upload — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Upload the funded student spreadsheet, choose the target month and review every validation error before anything is saved.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Funded student bulk upload — Grow-Link Pay" },
      {
        property: "og:description",
        content:
          "Upload funded students, preview validation errors and load the monthly funding batch.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function thisMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const money = (n: number) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Page() {
  const [universityId, setUniversityId] = useState("");
  const [funderId, setFunderId] = useState("");
  const [periodMonth, setPeriodMonth] = useState(thisMonth());
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<FundedRowInput[]>([]);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [applied, setApplied] = useState<ApplyResult | null>(null);

  const { data: universities = [] } = useQuery({
    queryKey: ["bulk-upload-universities"],
    queryFn: async () => {
      const { data, error } = await supabase.from("universities").select("id, name").order("name");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const { data: funders = [] } = useQuery({
    queryKey: ["bulk-upload-funders"],
    queryFn: async () => {
      const { data, error } = await supabase.from("funders").select("id, name").order("name");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const runPreview = useServerFn(previewFundedStudentUpload);
  const runApply = useServerFn(applyFundedStudentUpload);

  const previewMutation = useMutation({
    mutationFn: () =>
      runPreview({ data: { universityId, funderId: funderId || null, periodMonth, rows } }),
    onSuccess: (r) => {
      setPreview(r);
      setApplied(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const applyMutation = useMutation({
    mutationFn: () =>
      runApply({ data: { universityId, funderId: funderId || null, periodMonth, rows } }),
    onSuccess: (r) => {
      setApplied(r);
      toast.success(`${r.linesAccepted} funding line(s) added to the ${periodMonth} batch.`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function onFile(file: File) {
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]!];
      if (!sheet) throw new Error("That file has no sheets.");
      const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "",
        raw: false,
      });
      const mapped = records.map((rec, i) => mapRecord(rec, i + 2));
      setRows(mapped);
      setFileName(file.name);
      setPreview(null);
      setApplied(null);
      toast.success(`${mapped.length} row(s) read from ${file.name}.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That file could not be read.");
    }
  }

  function downloadTemplate() {
    const data = fundedTemplateRows();
    const aoa: (string | number | null)[][] = [
      [...FUNDED_HEADERS],
      ...data.map((row) => FUNDED_HEADERS.map((header) => row[header] ?? "")),
    ];
    saveSheet(aoa, "grow-link-funded-student-upload.xlsx", "Student Upload");
  }

  function downloadErrors() {
    if (!preview) return;
    const aoa: (string | number | null)[][] = [["Row", "Student", "Type", "Field", "What to fix"]];
    preview.rows.forEach((r) => {
      r.errors.forEach((e) => aoa.push([r.sourceRow, r.name, "Blocking", e.field, e.message]));
      r.warnings.forEach((w) => aoa.push([r.sourceRow, r.name, "Warning", w.field, w.message]));
    });
    saveSheet(aoa, `funded-student-upload-issues-${periodMonth}.xlsx`, "Issues");
  }

  const canPreview = !!universityId && !!periodMonth && rows.length > 0;
  const canApply = canPreview && !!preview && preview.blocked < preview.total;
  const total = useMemo(
    () => preview?.rows.reduce((s, r) => s + (r.amount || 0), 0) ?? 0,
    [preview],
  );

  return (
    <div className="container mx-auto max-w-6xl px-4 py-6">
      <PageHeader
        title="Funded student bulk upload"
        description="Upload the funded student spreadsheet, choose the month it belongs to, review every problem, then load it into the monthly batch."
        actions={
          <Button variant="outline" onClick={downloadTemplate}>
            <Download className="mr-2 h-4 w-4" /> Download template
          </Button>
        }
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>1 · Choose the run</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="uni">Institution</Label>
            <Select value={universityId} onValueChange={setUniversityId}>
              <SelectTrigger id="uni">
                <SelectValue placeholder="Select institution" />
              </SelectTrigger>
              <SelectContent>
                {universities.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="funder">Funder (optional)</Label>
            <Select value={funderId} onValueChange={setFunderId}>
              <SelectTrigger id="funder">
                <SelectValue placeholder="From the file" />
              </SelectTrigger>
              <SelectContent>
                {funders.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="month">Target month</Label>
            <Input
              id="month"
              type="month"
              value={periodMonth}
              onChange={(e) => setPeriodMonth(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>2 · Upload the spreadsheet</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
            }}
          />
          {fileName && (
            <p className="text-sm text-muted-foreground">
              {rows.length} row(s) read from <span className="font-medium">{fileName}</span>.
            </p>
          )}
          <Button
            disabled={!canPreview || previewMutation.isPending}
            onClick={() => previewMutation.mutate()}
          >
            <Upload className="mr-2 h-4 w-4" />
            {previewMutation.isPending ? "Checking…" : "Check the file"}
          </Button>
        </CardContent>
      </Card>

      {preview && (
        <Card className="mb-6">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle>
              3 · Review — {preview.universityName}, {preview.periodMonth.slice(0, 7)}
            </CardTitle>
            <Button variant="outline" size="sm" onClick={downloadErrors}>
              <Download className="mr-2 h-4 w-4" /> Download issues
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge className="bg-success-soft text-success-ink">{preview.ready} ready</Badge>
              <Badge className="bg-warning-soft text-warning">{preview.warned} with warnings</Badge>
              <Badge className="bg-destructive-soft text-destructive-soft-foreground">
                {preview.blocked} blocked
              </Badge>
              <Badge variant="outline">
                {preview.total} rows · {money(total)}
              </Badge>
            </div>

            {preview.merchantAudit.length > 0 && (
              <div className="rounded-lg border p-4">
                <h3 className="mb-1 text-sm font-semibold">Residence to merchant audit</h3>
                <p className="mb-3 text-xs text-muted-foreground">
                  How every residence named in your file was matched, and whether that merchant can
                  be paid.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3">Residence in file</th>
                        <th className="py-2 pr-3">Matched residence</th>
                        <th className="py-2 pr-3">Merchant code in file</th>
                        <th className="py-2 pr-3">Merchant record</th>
                        <th className="py-2 pr-3">Bank details</th>
                        <th className="py-2">Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.merchantAudit.map((a) => (
                        <tr key={a.residenceName} className="border-t align-top">
                          <td className="py-2 pr-3">
                            <div className="font-medium">{a.residenceName}</div>
                            <div className="text-xs text-muted-foreground">
                              Row(s) {a.rows.join(", ")}
                            </div>
                          </td>
                          <td className="py-2 pr-3">
                            {a.accommodationName ?? (
                              <span className="text-destructive">No match</span>
                            )}
                            {a.accreditationStatus ? (
                              <div className="text-xs text-muted-foreground">
                                {a.accreditationStatus}
                              </div>
                            ) : null}
                          </td>
                          <td className="py-2 pr-3 text-xs">{a.merchantCodeInFile ?? "—"}</td>
                          <td className="py-2 pr-3">
                            {a.merchantName ? (
                              <>
                                <div>{a.merchantName}</div>
                                <div className="text-xs text-muted-foreground">
                                  {a.merchantCode ?? "no code"} · {a.merchantStatus ?? "no status"}
                                </div>
                              </>
                            ) : (
                              <span className="text-destructive">None linked</span>
                            )}
                          </td>
                          <td className="py-2 pr-3 text-xs">
                            {a.bankName ? (
                              <>
                                <div>
                                  {a.bankName} ····{a.accountLast4 ?? "????"}
                                </div>
                                <div className="text-muted-foreground">
                                  {a.accountHolder ?? "no account holder"}
                                </div>
                                <div
                                  className={a.bankVerified ? "text-success-ink" : "text-warning"}
                                >
                                  {a.bankVerified
                                    ? "Verified"
                                    : `Bank status: ${a.bankStatus ?? "not verified"}`}
                                </div>
                              </>
                            ) : (
                              <span className="text-destructive">No banking details</span>
                            )}
                          </td>
                          <td className="py-2 text-xs">
                            {a.outcome === "matched" && a.bankVerified && (
                              <span className="inline-flex items-center gap-1 text-success-ink">
                                <CheckCircle2 className="h-3.5 w-3.5" /> Payable
                              </span>
                            )}
                            {a.outcome === "matched" && !a.bankVerified && (
                              <span className="inline-flex items-center gap-1 text-warning">
                                <AlertTriangle className="h-3.5 w-3.5" /> Merchant found, banking
                                not verified
                              </span>
                            )}
                            {a.outcome === "no_merchant" && (
                              <span className="inline-flex items-center gap-1 text-destructive">
                                <XCircle className="h-3.5 w-3.5" /> No merchant linked to this
                                residence
                              </span>
                            )}
                            {a.outcome === "no_residence" && (
                              <span className="inline-flex items-center gap-1 text-destructive">
                                <XCircle className="h-3.5 w-3.5" /> Residence name not found
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {preview.rows.some((r) => r.errors.length > 0 || r.warnings.length > 0) && (
              <div className="rounded-lg border bg-muted/30 p-4">
                <h3 className="mb-2 text-sm font-semibold">Why rows did not pass</h3>
                <ul className="space-y-2 text-sm">
                  {preview.rows
                    .filter((r) => r.errors.length > 0 || r.warnings.length > 0)
                    .map((r) => (
                      <li
                        key={`f${r.sourceRow}`}
                        className="border-t pt-2 first:border-t-0 first:pt-0"
                      >
                        <div className="font-medium">
                          Row {r.sourceRow} · {r.name} · {r.category}
                          {r.residence ? ` · ${r.residence}` : ""}
                          {r.merchant ? ` · ${r.merchant}` : ""}
                        </div>
                        {r.errors.map((e, i) => (
                          <div key={`fe${i}`} className="text-destructive">
                            Blocking — {e.field}: {e.message}
                          </div>
                        ))}
                        {r.warnings.map((w, i) => (
                          <div key={`fw${i}`} className="text-warning">
                            Warning — {w.field}: {w.message}
                          </div>
                        ))}
                      </li>
                    ))}
                </ul>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Row</th>
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Monthly</th>
                    <th className="py-2 pr-3">Approved for the year</th>
                    <th className="py-2 pr-3">Will do</th>
                    <th className="py-2 pr-3">Residence / merchant</th>
                    <th className="py-2">Issues</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.sourceRow} className="border-t align-top">
                      <td className="py-2 pr-3">{r.sourceRow}</td>
                      <td className="py-2 pr-3">
                        <div className="font-medium">{r.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {r.studentNumber ?? "—"}
                        </div>
                      </td>
                      <td className="py-2 pr-3">{r.category}</td>
                      <td className="py-2 pr-3">{money(r.amount)}</td>
                      <td className="py-2 pr-3">
                        {money(r.annualApproved)}
                        <div className="text-xs text-muted-foreground">{r.months} month(s)</div>
                      </td>
                      <td className="py-2 pr-3 text-xs">
                        Student: {r.studentAction} · Bank: {r.bankAction} · Profile:{" "}
                        {r.profileAction}
                        {r.source ? <div className="text-muted-foreground">{r.source}</div> : null}
                      </td>
                      <td className="py-2 pr-3 text-xs">
                        {r.residence ?? "—"}
                        {r.merchant ? (
                          <div className="text-muted-foreground">{r.merchant}</div>
                        ) : null}
                      </td>

                      <td className="py-2 text-xs">
                        {r.errors.length === 0 && r.warnings.length === 0 && (
                          <span className="inline-flex items-center gap-1 text-success-ink">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                          </span>
                        )}
                        {r.errors.map((e, i) => (
                          <div key={`e${i}`} className="flex items-start gap-1 text-destructive">
                            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>
                              <strong>{e.field}:</strong> {e.message}
                            </span>
                          </div>
                        ))}
                        {r.warnings.map((w, i) => (
                          <div key={`w${i}`} className="flex items-start gap-1 text-warning">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>
                              <strong>{w.field}:</strong> {w.message}
                            </span>
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                disabled={!canApply || applyMutation.isPending}
                onClick={() => applyMutation.mutate()}
              >
                {applyMutation.isPending
                  ? "Applying…"
                  : `Apply ${preview.total - preview.blocked} row(s)`}
              </Button>
              {preview.blocked > 0 && (
                <p className="text-sm text-muted-foreground">
                  {preview.blocked} blocked row(s) will be skipped and listed in the issues file.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {applied && (
        <Card>
          <CardHeader>
            <CardTitle>4 · Applied</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>
              {applied.studentsCreated} student(s) created, {applied.studentsUpdated} updated,{" "}
              {applied.bankAccounts} banking record(s) saved, {applied.profiles} funding profile(s)
              saved, {applied.allocations} category allowance(s) written to the students' funding
              pages.
            </p>
            <p>
              {applied.linesAccepted} funding line(s) accepted into the{" "}
              {applied.batchCreated ? "new" : "existing"} monthly batch, {applied.linesRejected}{" "}
              rejected.
            </p>
            {applied.errors.length > 0 && (
              <ul className="list-disc pl-5 text-muted-foreground">
                {applied.errors.slice(0, 20).map((e, i) => (
                  <li key={i}>
                    Row {e.row} — {e.field}: {e.reason}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
