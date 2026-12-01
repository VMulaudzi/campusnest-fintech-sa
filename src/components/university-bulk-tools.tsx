import { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Download, Printer, Upload } from "lucide-react";
import { saveSheet, saveWorkbook } from "@/lib/workbook-download";
import { toast } from "sonner";

type Cell = string | number | null;
const thisYear = new Date().getFullYear();
const YEARS = [thisYear - 1, thisYear, thisYear + 1, thisYear + 2];
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

async function readSheet(file: File): Promise<Record<string, string>[]> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "", raw: false });
  return raw.map((r) => {
    const o: Record<string, string> = {};
    for (const [k, v] of Object.entries(r)) o[norm(k)] = String(v ?? "").trim();
    return o;
  });
}
const pick = (r: Record<string, string>, ...keys: string[]) => {
  for (const k of keys) if (r[norm(k)]) return r[norm(k)];
  return "";
};

const FUNDING_STATUSES = ["funded", "provisional", "not funded", "cancelled"];

/* ---------------- Funded list upload ---------------- */

type FundRow = { line: number; student_number: string; id_number: string; full_name: string; funder: string; status: string; allowance: number | null; total: number | null; error?: string };

export function FundedListUpload({ universityId }: { universityId: string }) {
  const qc = useQueryClient();
  const [year, setYear] = useState(String(thisYear + 1));
  const [rows, setRows] = useState<FundRow[]>([]);
  const [busy, setBusy] = useState(false);

  const template = () =>
    saveSheet(
      [["Student number", "ID or passport", "Full name", "Funder", "Funding status", "Accommodation allowance", "Total award"],
       ["20251234", "0101015800087", "Thandi Mokoena", "NSFAS", "funded", 4500, 72000]],
      "funded-list-template.xlsx", "Funded list");

  const onFile = async (f: File) => {
    const raw = await readSheet(f);
    const seen = new Set<string>();
    setRows(raw.map((r, i) => {
      const sn = pick(r, "Student number", "studentno", "student_number");
      const status = (pick(r, "Funding status", "status") || "funded").toLowerCase().replace("_", " ");
      const row: FundRow = {
        line: i + 2, student_number: sn, id_number: pick(r, "ID or passport", "ID number", "idnumber").replace(/\s/g, ""),
        full_name: pick(r, "Full name", "name"), funder: pick(r, "Funder"),
        status, allowance: Number(pick(r, "Accommodation allowance", "allowance")) || null,
        total: Number(pick(r, "Total award", "amount")) || null,
      };
      if (!sn) row.error = "Student number is missing";
      else if (seen.has(sn.toUpperCase())) row.error = "Duplicate student number in this file";
      else if (!FUNDING_STATUSES.includes(status)) row.error = `Unknown funding status "${status}"`;
      else if (row.id_number && /^\d+$/.test(row.id_number) && row.id_number.length !== 13) row.error = "SA ID number must be 13 digits";
      seen.add(sn.toUpperCase());
      return row;
    }));
  };

  const good = rows.filter((r) => !r.error);
  const apply = async () => {
    setBusy(true);
    try {
      const y = Number(year);
      const { data: existing, error } = await supabase.from("funded_list_entries")
        .select("id, student_number").eq("university_id", universityId).is("funder_id", null).eq("academic_year", y);
      if (error) throw error;
      const idBySn = new Map((existing ?? []).map((e) => [e.student_number.trim().toUpperCase(), e.id]));
      const payload = good.map((r) => ({
        university_id: universityId, funder_id: null, academic_year: y, student_number: r.student_number,
        full_name: r.full_name || null, id_number: r.id_number || null, funder_name: r.funder || null,
        funding_status: r.status, amount: r.total ?? r.allowance, funding_categories: r.allowance ? ["accommodation"] : [],
      }));
      const fresh = payload.filter((p) => !idBySn.has(p.student_number.toUpperCase()));
      const upd = payload.filter((p) => idBySn.has(p.student_number.toUpperCase()))
        .map((p) => ({ ...p, id: idBySn.get(p.student_number.toUpperCase())! }));
      for (let i = 0; i < fresh.length; i += 500) {
        const { error: e } = await supabase.from("funded_list_entries").insert(fresh.slice(i, i + 500) as never);
        if (e) throw e;
      }
      for (let i = 0; i < upd.length; i += 500) {
        const { error: e } = await supabase.from("funded_list_entries").upsert(upd.slice(i, i + 500) as never);
        if (e) throw e;
      }
      toast.success(`${fresh.length} added, ${upd.length} updated${rows.length - good.length ? `, ${rows.length - good.length} skipped` : ""}`);
      setRows([]);
      void qc.invalidateQueries();
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Upload funded list</CardTitle>
        <CardDescription>Bulk upload your bursary/funding list. Re-uploading the same year updates students instead of duplicating them.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1"><Label>Academic year</Label>
            <Select value={year} onValueChange={setYear}><SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>{YEARS.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent></Select>
          </div>
          <div className="space-y-1"><Label>Spreadsheet (.xlsx or .csv)</Label>
            <Input type="file" accept=".xlsx,.xls,.csv" className="w-64" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </div>
          <Button variant="outline" onClick={template}><Download className="mr-2 h-4 w-4" />Template</Button>
        </div>
        <PreviewTable
          rows={rows.map((r) => ({ line: r.line, cells: [r.student_number, r.full_name, r.funder, r.status, r.total ?? r.allowance ?? ""], error: r.error }))}
          headers={["Student number", "Name", "Funder", "Status", "Amount"]}
        />
        {rows.length ? (
          <Button disabled={busy || !good.length} onClick={apply}><Upload className="mr-2 h-4 w-4" />Apply {good.length} rows</Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

/* ---------------- Applications upload ---------------- */

type AppRow = { line: number; data: Record<string, string>; error?: string };

export function ApplicationsUpload({ universityId, residences }: { universityId: string; residences: { id: string; name: string }[] }) {
  const qc = useQueryClient();
  const [year, setYear] = useState(String(thisYear + 1));
  const [rows, setRows] = useState<AppRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [serverErrors, setServerErrors] = useState<{ row: number; student_number: string; error: string }[]>([]);
  const resNames = useMemo(() => new Set(residences.map((r) => r.name.trim().toLowerCase())), [residences]);

  const template = () =>
    saveSheet(
      [["Student number", "ID or passport", "Passport country", "Passport expiry", "Full name", "Email", "Mobile", "Residence", "Room type", "Funder"],
       ["20251234", "0101015800087", "", "", "Thandi Mokoena", "thandi@example.com", "0821234567", residences[0]?.name ?? "Residence name", "single", "NSFAS"]],
      "residence-applications-template.xlsx", "Applications");

  const onFile = async (f: File) => {
    setServerErrors([]);
    const raw = await readSheet(f);
    setRows(raw.map((r, i) => {
      const d = {
        student_number: pick(r, "Student number"), id_number: pick(r, "ID or passport", "ID number").replace(/\s/g, ""),
        passport_country: pick(r, "Passport country"), passport_expiry: pick(r, "Passport expiry"),
        full_name: pick(r, "Full name", "Name"), email: pick(r, "Email"), mobile: pick(r, "Mobile", "Phone"),
        residence: pick(r, "Residence"), room_type: pick(r, "Room type").toLowerCase().replace(/\s+/g, "_"), funder: pick(r, "Funder"),
      };
      let error: string | undefined;
      const isSa = /^\d+$/.test(d.id_number);
      if (!d.student_number) error = "Student number is missing";
      else if (!d.full_name) error = "Full name is missing";
      else if (!d.id_number) error = "ID or passport number is missing";
      else if (isSa && d.id_number.length !== 13) error = "SA ID number must be 13 digits";
      else if (!isSa && (!d.passport_country || !d.passport_expiry)) error = "Passport needs country and expiry date";
      else if (!resNames.has(d.residence.toLowerCase())) error = `Residence "${d.residence}" is not linked to your university`;
      return { line: i + 2, data: d, error };
    }));
  };

  const good = rows.filter((r) => !r.error);
  const apply = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("university_import_applications" as never, {
        _university_id: universityId, _rows: good.map((r) => ({ ...r.data, academic_year: Number(year) })),
      } as never);
      if (error) throw error;
      const res = data as unknown as { created: number; updated: number; errors: { row: number; student_number: string; error: string }[] };
      toast.success(`${res.created} applications created, ${res.updated} updated${res.errors.length ? `, ${res.errors.length} failed` : ""}`);
      setServerErrors(res.errors);
      setRows([]);
      void qc.invalidateQueries();
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Upload residence applications</CardTitle>
        <CardDescription>Bulk load student applications to residences linked to your university. Providers then review and approve them as usual.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1"><Label>Academic year</Label>
            <Select value={year} onValueChange={setYear}><SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>{YEARS.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent></Select>
          </div>
          <div className="space-y-1"><Label>Spreadsheet (.xlsx or .csv)</Label>
            <Input type="file" accept=".xlsx,.xls,.csv" className="w-64" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </div>
          <Button variant="outline" onClick={template}><Download className="mr-2 h-4 w-4" />Template</Button>
        </div>
        {!residences.length ? <p className="text-sm text-muted-foreground">No residences are linked to this university yet.</p> : null}
        <PreviewTable
          rows={rows.map((r) => ({ line: r.line, cells: [r.data.student_number, r.data.full_name, r.data.residence, r.data.room_type, r.data.funder], error: r.error }))}
          headers={["Student number", "Name", "Residence", "Room type", "Funder"]}
        />
        {rows.length ? <Button disabled={busy || !good.length} onClick={apply}><Upload className="mr-2 h-4 w-4" />Create {good.length} applications</Button> : null}
        {serverErrors.length ? (
          <div className="rounded-md border border-destructive/40 p-3 text-sm">
            <div className="mb-1 font-medium">Rows not saved</div>
            <ul className="space-y-1">{serverErrors.map((e) => <li key={e.row}>Row {e.row + 1} ({e.student_number}): {e.error}</li>)}</ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function PreviewTable({ rows, headers }: { rows: { line: number; cells: Cell[]; error?: string }[]; headers: string[] }) {
  if (!rows.length) return null;
  const bad = rows.filter((r) => r.error).length;
  return (
    <div className="space-y-2">
      <div className="flex gap-2 text-sm"><Badge>{rows.length - bad} ready</Badge>{bad ? <Badge variant="destructive">{bad} with errors</Badge> : null}</div>
      <div className="max-h-80 overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted"><tr className="text-left"><th className="p-2">Row</th>{headers.map((h) => <th key={h} className="p-2">{h}</th>)}<th className="p-2">Check</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.line} className="border-t">
              <td className="p-2">{r.line}</td>{r.cells.map((c, i) => <td key={i} className="p-2">{c ?? ""}</td>)}
              <td className={`p-2 ${r.error ? "text-destructive" : "text-success-ink"}`}>{r.error ?? "OK"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------- Funded list per residence report ---------------- */

type ReportRow = {
  residence_id: string; residence: string; source: string; student_name: string; student_number: string | null; id_number: string | null;
  room: string | null; bed: string | null; stay_status: string; funder: string | null; funding_status: string; amount: number | null;
};
const rand = (n: number | null) => (n == null ? "—" : `R ${Number(n).toLocaleString("en-ZA", { maximumFractionDigits: 2 })}`);

export function FundedResidenceReport({ universityId, universityName }: { universityId: string; universityName: string }) {
  const [year, setYear] = useState(String(thisYear + 1));
  const [residence, setResidence] = useState("all");
  const [status, setStatus] = useState("all");

  const q = useQuery({
    queryKey: ["uni-funded-report", universityId, year],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("university_funded_residence_report" as never, { _university_id: universityId, _year: Number(year) } as never);
      if (error) throw error;
      return (data ?? []) as unknown as ReportRow[];
    },
  });

  const all = q.data ?? [];
  const resList = useMemo(() => [...new Map(all.map((r) => [r.residence_id, r.residence])).entries()], [all]);
  const rows = all.filter((r) => (residence === "all" || r.residence_id === residence) && (status === "all" || r.funding_status === status));
  const groups = useMemo(() => {
    const m = new Map<string, ReportRow[]>();
    for (const r of rows) m.set(r.residence, [...(m.get(r.residence) ?? []), r]);
    return [...m.entries()];
  }, [rows]);
  const count = (list: ReportRow[], s: string) => list.filter((r) => r.funding_status === s).length;

  const exportXlsx = () => {
    const wb = XLSX.utils.book_new();
    const head = ["Student", "Student number", "ID number", "Type", "Room", "Bed", "Stay status", "Funder", "Funding status", "Amount"];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ["Residence", "Students", "Funded", "Provisional", "Not funded", "Cancelled", "No record"],
      ...groups.map(([n, l]) => [n, l.length, count(l, "funded"), count(l, "provisional"), count(l, "not funded"), count(l, "cancelled"), count(l, "no record")]),
    ]), "Summary");
    const used = new Set<string>();
    for (const [n, l] of groups) {
      let name = n.replace(/[\\/?*[\]:]/g, "").slice(0, 28) || "Residence";
      while (used.has(name)) name = name.slice(0, 26) + used.size;
      used.add(name);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...l.map((r) => [r.student_name, r.student_number, r.id_number, r.source, r.room, r.bed, r.stay_status, r.funder, r.funding_status, r.amount])]), name);
    }
    saveWorkbook(wb, `funded-list-by-residence-${universityName.replace(/\s+/g, "-")}-${year}.xlsx`);
  };

  return (
    <Card className="print:border-0 print:shadow-none">
      <CardHeader>
        <CardTitle className="text-base">Funded list per residence — {universityName} {year}</CardTitle>
        <CardDescription>Residents and applicants at each linked residence, matched to your funded list by student number or ID.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-3 print:hidden">
          <div className="space-y-1"><Label>Year</Label>
            <Select value={year} onValueChange={setYear}><SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
              <SelectContent>{YEARS.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><Label>Residence</Label>
            <Select value={residence} onValueChange={setResidence}><SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All residences</SelectItem>{resList.map(([id, n]) => <SelectItem key={id} value={id}>{n}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><Label>Funding status</Label>
            <Select value={status} onValueChange={setStatus}><SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All</SelectItem>{[...FUNDING_STATUSES, "no record"].map((s) => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}</SelectContent></Select></div>
          <Button variant="outline" disabled={!rows.length} onClick={exportXlsx}><Download className="mr-2 h-4 w-4" />Excel</Button>
          <Button variant="outline" disabled={!rows.length} onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Print / PDF</Button>
        </div>
        {q.isLoading ? <Skeleton className="h-24 w-full" /> : q.error ? <p className="text-sm text-destructive">{(q.error as Error).message}</p> :
          !groups.length ? <p className="text-sm text-muted-foreground">No residents or applicants found for these filters.</p> :
          groups.map(([name, list]) => (
            <div key={name} className="space-y-2 break-inside-avoid">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{name}</h3>
                <Badge variant="secondary">{list.length} students</Badge>
                <Badge>{count(list, "funded")} funded</Badge>
                <Badge variant="outline">{count(list, "provisional")} provisional</Badge>
                <Badge variant="destructive">{count(list, "not funded") + count(list, "cancelled")} not funded</Badge>
                <Badge variant="outline">{count(list, "no record")} no record</Badge>
              </div>
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-sm">
                  <thead className="bg-muted"><tr className="text-left">
                    {["Student", "Student no.", "ID", "Type", "Room / bed", "Stay", "Funder", "Funding", "Amount"].map((h) => <th key={h} className="p-2">{h}</th>)}
                  </tr></thead>
                  <tbody>{list.map((r, i) => (
                    <tr key={i} className="border-t">
                      <td className="p-2 font-medium">{r.student_name}</td><td className="p-2">{r.student_number ?? "—"}</td><td className="p-2">{r.id_number ?? "—"}</td>
                      <td className="p-2 capitalize">{r.source}</td><td className="p-2">{[r.room, r.bed].filter(Boolean).join(" / ") || "—"}</td>
                      <td className="p-2 capitalize">{r.stay_status.replaceAll("_", " ")}</td><td className="p-2">{r.funder ?? "—"}</td>
                      <td className="p-2"><Badge variant={r.funding_status === "funded" ? "default" : r.funding_status === "no record" ? "outline" : r.funding_status === "provisional" ? "secondary" : "destructive"} className="capitalize">{r.funding_status}</Badge></td>
                      <td className="p-2">{rand(r.amount)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
          ))}
      </CardContent>
    </Card>
  );
}
