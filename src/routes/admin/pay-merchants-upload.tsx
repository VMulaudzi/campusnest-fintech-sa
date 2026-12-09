import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import * as XLSX from "xlsx";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Download, Upload, XCircle } from "lucide-react";
import { saveSheet } from "@/lib/workbook-download";
import {
  MERCHANT_HEADERS,
  mapMerchantRecord,
  merchantTemplateRows,
  type MerchantRowInput,
} from "@/lib/pay-merchant-upload";
import {
  applyMerchantBulkUpload,
  previewMerchantBulkUpload,
  type MerchantApplyResult,
  type MerchantPreviewResult,
} from "@/lib/pay-merchant-upload.functions";

export const Route = createFileRoute("/admin/pay-merchants-upload")({
  head: () => ({
    meta: [
      { title: "Merchant bulk upload — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Upload accommodation providers and institutions with their banking and profile details, checked field by field before import.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Merchant bulk upload — Grow-Link Pay" },
      {
        property: "og:description",
        content: "Import merchant profile and banking details with field-level validation.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<MerchantRowInput[]>([]);
  const [preview, setPreview] = useState<MerchantPreviewResult | null>(null);
  const [applied, setApplied] = useState<MerchantApplyResult | null>(null);

  const runPreview = useServerFn(previewMerchantBulkUpload);
  const runApply = useServerFn(applyMerchantBulkUpload);

  const previewMutation = useMutation({
    mutationFn: () => runPreview({ data: { rows } }),
    onSuccess: (r) => {
      setPreview(r as MerchantPreviewResult);
      setApplied(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const applyMutation = useMutation({
    mutationFn: () => runApply({ data: { rows } }),
    onSuccess: (r) => {
      const res = r as MerchantApplyResult;
      setApplied(res);
      toast.success(`${res.created} merchant(s) created, ${res.updated} updated.`);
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
      const mapped = records.map((rec, i) => mapMerchantRecord(rec, i + 2));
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
    const data = merchantTemplateRows();
    const aoa: (string | number | null)[][] = [
      [...MERCHANT_HEADERS],
      ...data.map((row) => MERCHANT_HEADERS.map((header) => row[header] ?? "")),
    ];
    saveSheet(aoa, "grow-link-merchant-upload.xlsx", "Merchants");
  }

  function downloadIssues() {
    if (!preview) return;
    const aoa: (string | number | null)[][] = [["Row", "Merchant", "Type", "Field", "What to fix"]];
    preview.rows.forEach((r) => {
      r.errors.forEach((e) => aoa.push([r.sourceRow, r.name, "Blocking", e.field, e.message]));
      r.warnings.forEach((w) => aoa.push([r.sourceRow, r.name, "Warning", w.field, w.message]));
    });
    saveSheet(aoa, "merchant-upload-issues.xlsx", "Issues");
  }

  return (
    <div className="container mx-auto max-w-6xl px-4 py-6">
      <PageHeader
        title="Merchant bulk upload"
        description="Import accommodation providers and institutions. Merchant codes and contact details are pulled from the residence registration — leave them as Auto Pull. Banking details come from the file and every field is checked before anything is saved."
        actions={
          <Button variant="outline" onClick={downloadTemplate}>
            <Download className="mr-2 h-4 w-4" /> Download template
          </Button>
        }
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>1 · Upload the merchants spreadsheet</CardTitle>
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
            disabled={rows.length === 0 || previewMutation.isPending}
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
            <CardTitle>2 · Review</CardTitle>
            <Button variant="outline" size="sm" onClick={downloadIssues}>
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
              <Badge variant="outline">{preview.total} rows</Badge>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Row</th>
                    <th className="py-2 pr-3">Merchant</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Residence</th>
                    <th className="py-2 pr-3">Contact</th>
                    <th className="py-2 pr-3">Banking</th>
                    <th className="py-2 pr-3">Will do</th>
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
                          {r.merchantCode ?? "no code"}
                          {r.merchantCodeSource ? ` · ${r.merchantCodeSource}` : ""}
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-xs">{r.merchantType}</td>
                      <td className="py-2 pr-3 text-xs">{r.residence ?? "—"}</td>
                      <td className="py-2 pr-3 text-xs">
                        {r.contact ?? "—"}
                        {r.contactSource ? (
                          <div className="text-muted-foreground">{r.contactSource}</div>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3 text-xs">{r.bankSummary}</td>
                      <td className="py-2 pr-3 text-xs">
                        {r.action}
                        {r.matchedOn ? (
                          <div className="text-muted-foreground">matched on {r.matchedOn}</div>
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

            <Button
              disabled={preview.blocked === preview.total || applyMutation.isPending}
              onClick={() => applyMutation.mutate()}
            >
              {applyMutation.isPending
                ? "Importing…"
                : `Import ${preview.total - preview.blocked} merchant(s)`}
            </Button>
          </CardContent>
        </Card>
      )}

      {applied && (
        <Card>
          <CardHeader>
            <CardTitle>3 · Imported</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>
              {applied.created} merchant(s) created, {applied.updated} updated, {applied.skipped}{" "}
              skipped.
            </p>
            {applied.errors.length > 0 && (
              <ul className="list-disc pl-5 text-muted-foreground">
                {applied.errors.slice(0, 20).map((e, i) => (
                  <li key={i}>
                    Row {e.row} — {e.field}: {e.message}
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
