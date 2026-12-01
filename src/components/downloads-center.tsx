import { useState } from "react";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadCSV, downloadPDF, type ExportCol } from "@/lib/table-export";
import { saveSheet } from "@/lib/workbook-download";

/**
 * Site-wide downloads panel.
 *
 * Every dataset gets the same three routes out of the app — CSV, Excel and
 * PDF — through the shared `saveBlob` pipeline, so a blocked download always
 * surfaces the "Open or save" recovery card instead of failing silently.
 */

export type DownloadDataset<T = Record<string, unknown>> = {
  key: string;
  label: string;
  description?: string;
  filename: string;
  rows: T[];
  cols: ExportCol<T>[];
};

export type DownloadTemplate = {
  key: string;
  label: string;
  description?: string;
  filename: string;
  headers: string[];
  sample?: (string | number | null)[][];
};

function rowsToMatrix<T>(rows: T[], cols: ExportCol<T>[]): (string | number | null)[][] {
  return [
    cols.map((c) => c.header),
    ...rows.map((r) => cols.map((c) => {
      const v = c.value(r);
      return v == null ? "" : (typeof v === "number" ? v : String(v));
    })),
  ];
}

export function DownloadsCenter({
  datasets,
  templates = [],
  title = "Reports & templates",
  description = "Download any list as CSV, Excel or PDF, or grab a blank import template.",
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  datasets: DownloadDataset<any>[];
  templates?: DownloadTemplate[];
  title?: string;
  description?: string;
}) {
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (id: string, fn: () => void | Promise<void>) => {
    setBusy(id);
    try {
      await fn();
      toast.success("File ready — check your downloads or the “Open or save” card.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Download failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {datasets.length === 0 && (
            <p className="text-sm text-muted-foreground">Nothing to export yet.</p>
          )}
          {datasets.map((d) => (
            <div key={d.key} className="rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{d.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {d.description ? `${d.description} · ` : ""}{d.rows.length} row{d.rows.length === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => run(`${d.key}-csv`, () => downloadCSV(`${d.filename}.csv`, d.rows, d.cols))}
                  >
                    {busy === `${d.key}-csv` ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1.5 h-3.5 w-3.5" />}
                    CSV
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => run(`${d.key}-xlsx`, () => saveSheet(rowsToMatrix(d.rows, d.cols), `${d.filename}.xlsx`, d.label.slice(0, 28)))}
                  >
                    {busy === `${d.key}-xlsx` ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" />}
                    Excel
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => run(`${d.key}-pdf`, () => downloadPDF(`${d.filename}.pdf`, d.label, d.rows, d.cols))}
                  >
                    {busy === `${d.key}-pdf` ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <FileText className="mr-1.5 h-3.5 w-3.5" />}
                    PDF
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {templates.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Import templates</CardTitle>
            <CardDescription>Blank spreadsheets with the exact columns the bulk importers expect.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {templates.map((t) => (
              <div key={t.key} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                <div>
                  <p className="text-sm font-medium">{t.label}</p>
                  {t.description && <p className="text-xs text-muted-foreground">{t.description}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => run(`${t.key}-csv`, () => saveSheet([t.headers, ...(t.sample ?? [])], `${t.filename}.csv`))}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" /> CSV
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => run(`${t.key}-xlsx`, () => saveSheet([t.headers, ...(t.sample ?? [])], `${t.filename}.xlsx`, "Template"))}
                  >
                    <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" /> Excel
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
