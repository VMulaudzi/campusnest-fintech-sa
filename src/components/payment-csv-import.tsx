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

/** Spreadsheet columns accepted by the payments importer. */
const COLUMNS = [
  "invoice_reference",
  "student_number",
  "period_month",
  "amount",
  "payment_date",
  "payment_reference",
  "notes",
] as const;

const SAMPLE = [
  {
    invoice_reference: "INV-2026-07-0001",
    student_number: "",
    period_month: "",
    amount: 3500,
    payment_date: "2026-07-03",
    payment_reference: "EFT 884213",
    notes: "July rent",
  },
  {
    invoice_reference: "",
    student_number: "21900123",
    period_month: "2026-07",
    amount: 1750,
    payment_date: "2026-07-05",
    payment_reference: "EFT 884299",
    notes: "Part payment",
  },
];

type Invoice = {
  id: string;
  reference: string | null;
  period_month: string;
  amount: number;
  amount_paid: number;
  status: string;
  student_id: string;
  accommodation_id: string | null;
};

type Student = { id: string; student_number: string | null; first_name: string; last_name: string };

type ParsedRow = {
  rowNum: number;
  label: string;
  invoice: Invoice | null;
  amount: number;
  paymentDate: string;
  reference: string;
  notes: string;
  newPaid: number;
  newStatus: string;
  errors: string[];
};

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const money = (n: number) =>
  `R${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2 })}`;

/** Normalises 2026-07, 2026/07/01, 07/2026 and Excel dates to YYYY-MM. */
function monthKey(v: unknown): string {
  const s = str(v);
  if (!s) return "";
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    if (d) return `${d.y}-${String(d.m).padStart(2, "0")}`;
  }
  const iso = s.match(/^(\d{4})[-/](\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}`;
  const rev = s.match(/^(\d{1,2})[-/](\d{4})$/);
  if (rev) return `${rev[2]}-${rev[1].padStart(2, "0")}`;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime()))
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  return s;
}

/** Normalises any accepted date input to YYYY-MM-DD. */
function dateKey(v: unknown): string {
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    if (d) return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  const s = str(v);
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return "";
}

function downloadTemplate() {
  const ws = XLSX.utils.json_to_sheet(SAMPLE, { header: [...COLUMNS] });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "payments");
  saveWorkbook(wb, "payments-template.csv");
}

/**
 * Bulk payment importer: matches spreadsheet rows to existing rental invoices
 * (by invoice reference, or student number + period), then posts the payment to
 * the invoice balance and writes a matching income entry to the ledger.
 */
export function PaymentCsvImport() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ParsedRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{ applied: number; total: number; failed: string[] } | null>(
    null,
  );

  const refs = useQuery({
    queryKey: ["payment-import-refs"],
    queryFn: async () => {
      const [inv, stu] = await Promise.all([
        supabase
          .from("invoices")
          .select(
            "id, reference, period_month, amount, amount_paid, status, student_id, accommodation_id",
          ),
        supabase.from("students").select("id, student_number, first_name, last_name"),
      ]);
      if (inv.error) throw inv.error;
      if (stu.error) throw stu.error;
      return {
        invoices: (inv.data ?? []) as Invoice[],
        students: (stu.data ?? []) as Student[],
      };
    },
  });

  const parseFile = async (file: File) => {
    setResult(null);
    setFileName(file.name);
    const data = refs.data;
    if (!data) {
      toast.error("Still loading invoices — try again in a moment");
      return;
    }

    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array" });
    const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], {
      defval: "",
    });

    const byRef = new Map<string, Invoice>();
    for (const i of data.invoices) if (i.reference) byRef.set(i.reference.trim().toLowerCase(), i);
    const studentByNumber = new Map<string, Student>();
    for (const s of data.students)
      if (s.student_number) studentByNumber.set(s.student_number.trim().toLowerCase(), s);

    // Running tally so several payments against one invoice accumulate correctly.
    const paidSoFar = new Map<string, number>();

    const parsed: ParsedRow[] = raw.map((r, i) => {
      const errors: string[] = [];
      const ref = str(r.invoice_reference);
      const studentNo = str(r.student_number);
      const period = monthKey(r.period_month);
      let invoice: Invoice | null = null;
      let label = ref || studentNo || "—";

      if (ref) {
        invoice = byRef.get(ref.toLowerCase()) ?? null;
        if (!invoice) errors.push(`No invoice with reference "${ref}"`);
      } else if (studentNo) {
        const student = studentByNumber.get(studentNo.toLowerCase());
        if (!student) errors.push(`No student with number "${studentNo}"`);
        else {
          label = `${student.first_name} ${student.last_name} (${studentNo})`;
          const matches = data.invoices.filter(
            (inv) =>
              inv.student_id === student.id && (!period || monthKey(inv.period_month) === period),
          );
          if (matches.length === 0)
            errors.push(period ? `No invoice for ${period}` : "No invoices for this student");
          else if (matches.length > 1)
            errors.push("Multiple invoices match — add period_month or invoice_reference");
          else invoice = matches[0];
        }
      } else {
        errors.push("Provide invoice_reference or student_number");
      }

      const amount = Number(str(r.amount).replace(/[R,\s]/g, ""));
      if (!str(r.amount)) errors.push("Missing amount");
      else if (Number.isNaN(amount) || amount <= 0) errors.push("Amount must be a positive number");

      const paymentDate = dateKey(r.payment_date) || new Date().toISOString().slice(0, 10);

      let newPaid = 0;
      let newStatus = "";
      if (invoice) {
        const already = paidSoFar.get(invoice.id) ?? Number(invoice.amount_paid ?? 0);
        newPaid = already + (Number.isNaN(amount) ? 0 : amount);
        if (newPaid > Number(invoice.amount) + 0.009)
          errors.push(`Overpays invoice (${money(Number(invoice.amount))})`);
        newStatus =
          newPaid + 0.009 >= Number(invoice.amount)
            ? "paid"
            : newPaid > 0
              ? "part_paid"
              : invoice.status;
        if (errors.length === 0) paidSoFar.set(invoice.id, newPaid);
      }

      return {
        rowNum: i + 2,
        label,
        invoice,
        amount,
        paymentDate,
        reference: str(r.payment_reference),
        notes: str(r.notes),
        newPaid,
        newStatus,
        errors,
      };
    });

    setRows(parsed);
    if (!parsed.length) toast.error("No rows found in the file");
  };

  const valid = (rows ?? []).filter((r) => r.invoice && r.errors.length === 0);

  const runImport = async () => {
    setImporting(true);
    const failed: string[] = [];
    let applied = 0;
    let total = 0;

    for (const row of valid) {
      const inv = row.invoice!;
      const { error } = await supabase
        .from("invoices")
        .update({ amount_paid: Number(row.newPaid.toFixed(2)), status: row.newStatus })
        .eq("id", inv.id);
      if (error) {
        failed.push(`Row ${row.rowNum} (${row.label}): ${error.message}`);
        continue;
      }

      const ledger = await supabase.from("ledger_transactions").insert({
        amount: row.amount,
        direction: "income",
        source: "student_payment",
        student_id: inv.student_id,
        accommodation_id: inv.accommodation_id,
        txn_date: row.paymentDate,
        reference: row.reference || inv.reference,
        description: row.notes || `Rent payment — invoice ${inv.reference ?? inv.id.slice(0, 8)}`,
      });
      if (ledger.error)
        failed.push(
          `Row ${row.rowNum}: payment saved but ledger entry failed — ${ledger.error.message}`,
        );

      applied += 1;
      total += row.amount;
    }

    setImporting(false);
    setResult({ applied, total, failed });
    qc.invalidateQueries({ queryKey: ["table", "invoices"] });
    qc.invalidateQueries({ queryKey: ["table", "ledger_transactions"] });
    qc.invalidateQueries({ queryKey: ["payment-import-refs"] });
    if (applied)
      toast.success(`Applied ${applied} payment${applied === 1 ? "" : "s"} (${money(total)})`);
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
        <CardTitle className="text-base">Bulk upload payments</CardTitle>
        <CardDescription>
          Upload a CSV or spreadsheet of received payments. Rows match on{" "}
          <strong>invoice_reference</strong>, or on <strong>student_number</strong> plus{" "}
          <strong>period_month</strong>. Each payment updates the invoice balance and status, and
          posts an income entry to the ledger.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={downloadTemplate}>
            <Download className="mr-1 h-4 w-4" /> Download template
          </Button>
          <input
            ref={fileRef}
            id="payments-csv"
            type="file"
            className="hidden"
            accept=".csv,.xlsx,.xls"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void parseFile(f);
            }}
          />
          <Button size="sm" onClick={() => fileRef.current?.click()} disabled={refs.isLoading}>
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
              <Badge variant="outline">
                {money(valid.reduce((sum, r) => sum + r.amount, 0))} total
              </Badge>
            </div>

            <div className="max-h-[420px] overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-14">Row</TableHead>
                    <TableHead>Matched invoice</TableHead>
                    <TableHead>Payment</TableHead>
                    <TableHead>New balance</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.rowNum}>
                      <TableCell className="text-muted-foreground">{r.rowNum}</TableCell>
                      <TableCell>
                        <div className="font-medium">{r.invoice?.reference ?? r.label}</div>
                        <div className="text-xs text-muted-foreground">
                          {r.invoice
                            ? new Date(r.invoice.period_month).toLocaleDateString("en-ZA", {
                                month: "short",
                                year: "numeric",
                              })
                            : "Unmatched"}
                        </div>
                      </TableCell>
                      <TableCell>
                        {money(r.amount)}
                        <div className="text-xs text-muted-foreground">{r.paymentDate}</div>
                      </TableCell>
                      <TableCell>
                        {r.invoice ? money(Number(r.invoice.amount) - r.newPaid) : "—"}
                      </TableCell>
                      <TableCell>
                        {r.errors.length === 0 ? (
                          <Badge className="bg-success-soft text-success-ink">
                            {r.newStatus || "ready"}
                          </Badge>
                        ) : (
                          <span className="text-xs text-destructive">{r.errors.join("; ")}</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <Button onClick={runImport} disabled={importing || valid.length === 0}>
              {importing && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Apply {valid.length} payment{valid.length === 1 ? "" : "s"}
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
            <AlertTitle>
              {result.applied} payment{result.applied === 1 ? "" : "s"} applied (
              {money(result.total)})
            </AlertTitle>
            {result.failed.length > 0 && (
              <AlertDescription>
                <ul className="list-disc pl-4 text-sm">
                  {result.failed.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </AlertDescription>
            )}
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
