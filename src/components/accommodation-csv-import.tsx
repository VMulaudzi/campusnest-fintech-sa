import { useRef, useState } from "react";
import * as XLSX from "xlsx";
import { saveWorkbook } from "@/lib/workbook-download";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertCircle, CheckCircle2, Download, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { validateAccommodation } from "@/lib/accommodation-validation";

/** Spreadsheet columns accepted by the importer. */
const COLUMNS = [
  "name",
  "contact_email",
  "contact_phone",
  "owner_company",
  "address",
  "campus_name",
  "distance_from_campus_km",
] as const;

const SAMPLE = [
  {
    name: "Fulo 885 P",
    contact_email: "manager@fulo885.co.za",
    contact_phone: "0821234567",
    owner_company: "Fulo Properties",
    address: "885 Fulo Street, Thohoyandou",
    campus_name: "Thohoyandou",
    distance_from_campus_km: 1.2,
  },
];

type Row = { id: string; name: string } & Record<string, unknown>;
type ParsedRow = {
  rowNum: number;
  name: string;
  target: Row | null;
  payload: Record<string, unknown>;
  errors: string[];
};

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

function downloadTemplate() {
  const ws = XLSX.utils.json_to_sheet(SAMPLE, { header: [...COLUMNS] });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "accommodations");
  saveWorkbook(wb, "accommodations-template.csv");
}

/**
 * CSV/spreadsheet importer that updates contact and location fields on existing
 * accommodations. Rows are matched by residence name and validated with the same
 * rules as the edit form before anything is written.
 */
export function AccommodationCsvImport() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ParsedRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{ updated: number; failed: string[] } | null>(null);

  const existing = useQuery({
    queryKey: ["accommodation-import-refs"],
    queryFn: async () => {
      const [acc, camp] = await Promise.all([
        supabase.from("accommodations").select("*"),
        supabase.from("campuses").select("id, name"),
      ]);
      if (acc.error) throw acc.error;
      if (camp.error) throw camp.error;
      return {
        accommodations: (acc.data ?? []) as unknown as Row[],
        campuses: (camp.data ?? []) as Array<{ id: string; name: string }>,
      };
    },
  });

  const parseFile = async (file: File) => {
    setResult(null);
    setFileName(file.name);
    const refs = existing.data;
    if (!refs) {
      toast.error("Still loading residences — try again in a moment");
      return;
    }

    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array" });
    const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], {
      defval: "",
    });

    const byName = new Map(refs.accommodations.map((a) => [a.name.trim().toLowerCase(), a]));
    const campusByName = new Map(refs.campuses.map((c) => [c.name.trim().toLowerCase(), c.id]));

    const parsed: ParsedRow[] = raw.map((data, i) => {
      const name = str(data.name);
      const target = byName.get(name.toLowerCase()) ?? null;
      const errors: string[] = [];
      const payload: Record<string, unknown> = {};

      if (!name) errors.push("Missing name");
      else if (!target) errors.push(`No residence named "${name}"`);

      for (const key of ["contact_email", "contact_phone", "owner_company", "address"] as const) {
        const v = str(data[key]);
        if (v !== "") payload[key] = v;
      }
      const dist = str(data.distance_from_campus_km);
      if (dist !== "") {
        const n = Number(dist);
        if (Number.isNaN(n)) errors.push("Distance must be a number");
        else payload.distance_from_campus_km = n;
      }
      const campusName = str(data.campus_name);
      if (campusName !== "") {
        const id = campusByName.get(campusName.toLowerCase());
        if (!id) errors.push(`Unknown campus "${campusName}"`);
        else payload.campus_id = id;
      }

      if (target && Object.keys(payload).length === 0) errors.push("No values to update");
      if (target) {
        for (const msg of validateAccommodation({ ...target, ...payload })) errors.push(msg);
      }

      return { rowNum: i + 2, name, target, payload, errors };
    });

    setRows(parsed);
    if (!parsed.length) toast.error("No rows found in the file");
  };

  const valid = (rows ?? []).filter((r) => r.target && r.errors.length === 0);

  const runImport = async () => {
    setImporting(true);
    const failed: string[] = [];
    let updated = 0;
    for (const row of valid) {
      const { error } = await supabase
        .from("accommodations")
        .update(row.payload as never)
        .eq("id", row.target!.id);
      if (error) failed.push(`Row ${row.rowNum} (${row.name}): ${error.message}`);
      else updated += 1;
    }
    setImporting(false);
    setResult({ updated, failed });
    qc.invalidateQueries({ queryKey: ["table", "accommodations"] });
    qc.invalidateQueries({ queryKey: ["accommodation-import-refs"] });
    if (updated) toast.success(`Updated ${updated} residence${updated === 1 ? "" : "s"}`);
    if (failed.length) toast.error(`${failed.length} row(s) failed`);
  };

  const reset = () => {
    setRows(null);
    setFileName("");
    setResult(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="text-base">Bulk update from CSV</CardTitle>
        <CardDescription>
          Upload a CSV or spreadsheet to fill in contact and location data. Rows are matched on the
          residence <strong>name</strong>; blank cells are left unchanged.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={downloadTemplate}>
            <Download className="mr-1 h-4 w-4" /> Download template
          </Button>
          <input
            ref={fileRef}
            id="accommodation-csv"
            type="file"
            className="hidden"
            accept=".csv,.xlsx,.xls"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void parseFile(f);
            }}
          />
          <Button size="sm" onClick={() => fileRef.current?.click()} disabled={existing.isLoading}>
            <Upload className="mr-1 h-4 w-4" /> Choose file
          </Button>
          {rows && (
            <Button variant="ghost" size="sm" onClick={reset}>
              Clear
            </Button>
          )}
          {fileName && (
            <span className="self-center text-sm text-muted-foreground">{fileName}</span>
          )}
        </div>

        {rows && rows.length > 0 && (
          <>
            <div className="flex flex-wrap gap-2 text-sm">
              <Badge variant="secondary">{rows.length} rows</Badge>
              <Badge className="bg-success text-success-foreground">{valid.length} ready</Badge>
              {rows.length - valid.length > 0 && (
                <Badge variant="destructive">{rows.length - valid.length} with issues</Badge>
              )}
            </div>

            <div className="max-h-[420px] overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-14">Row</TableHead>
                    <TableHead>Residence</TableHead>
                    <TableHead>Changes</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.rowNum}>
                      <TableCell className="text-muted-foreground">{r.rowNum}</TableCell>
                      <TableCell className="font-medium">{r.name || "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {Object.entries(r.payload)
                          .map(([k, v]) => `${k}: ${String(v)}`)
                          .join(" · ") || "—"}
                      </TableCell>
                      <TableCell>
                        {r.errors.length === 0 ? (
                          <span className="inline-flex items-center gap-1 text-sm text-success-ink">
                            <CheckCircle2 className="h-4 w-4" /> Ready
                          </span>
                        ) : (
                          <span className="text-sm text-destructive">{r.errors.join("; ")}</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <Button onClick={runImport} disabled={importing || valid.length === 0}>
              {importing && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Import {valid.length} row{valid.length === 1 ? "" : "s"}
            </Button>
          </>
        )}

        {result && (
          <Alert variant={result.failed.length ? "destructive" : "default"}>
            {result.failed.length ? (
              <AlertCircle className="h-4 w-4" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            <AlertTitle>Import finished</AlertTitle>
            <AlertDescription>
              {result.updated} residence{result.updated === 1 ? "" : "s"} updated.
              {result.failed.length > 0 && (
                <ul className="mt-1 list-disc pl-5">
                  {result.failed.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              )}
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
