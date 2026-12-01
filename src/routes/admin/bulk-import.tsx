import { createFileRoute } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import * as XLSX from "xlsx";
import { saveWorkbook } from "@/lib/workbook-download";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Download, Upload, FileSpreadsheet, CheckCircle2, AlertCircle, Loader2, ThumbsUp, RotateCcw, XCircle } from "lucide-react";

export const Route = createFileRoute("/admin/bulk-import")({ component: BulkImportPage });

type Kind = "students" | "applications" | "allocations" | "asset_allocations";
type ConflictMode = "skip" | "update" | "error";

const ASSET_CONDITIONS = ["new", "good", "fair", "poor", "damaged", "missing"] as const;

/** Columns a sheet must contain for each import stage — checked before any row parsing. */
const REQUIRED_COLUMNS: Record<Kind, string[]> = {
  students: ["first_name", "last_name"],
  applications: ["student_number_or_email"],
  allocations: ["student_number_or_email", "room_number"],
  asset_allocations: ["student_number_or_email", "asset_name"],
};


type ParsedRow = {
  rowNum: number;
  data: Record<string, any>;
  errors: string[];
  /** Non-blocking issues (e.g. over-capacity rooms) surfaced in the validation report. */
  warnings?: string[];
  resolved?: Record<string, any>;
  existingId?: string | null;
};


const TEMPLATES: Record<Kind, { columns: string[]; sample: any[] }> = {
  students: {
    columns: ["first_name", "last_name", "email", "student_number", "id_number", "phone", "course", "year_of_study", "nsfas_reference"],
    sample: [{ first_name: "Thabo", last_name: "Mokoena", email: "thabo@example.com", student_number: "STU001", id_number: "9801015800081", phone: "0721234567", course: "BCom", year_of_study: 2, nsfas_reference: "NSFAS-001" }],
  },
  applications: {
    columns: ["student_number_or_email", "academic_year", "preferred_room_type", "approval_status", "status", "notes"],
    sample: [
      { student_number_or_email: "STU001", academic_year: 2026, preferred_room_type: "single", approval_status: "approved", status: "", notes: "Pre-approved for allocation" },
      { student_number_or_email: "STU002", academic_year: 2026, preferred_room_type: "sharing_double", approval_status: "pending", status: "", notes: "Awaiting review" },
    ],
  },
  allocations: {
    columns: ["student_number_or_email", "room_number", "bed_label", "lease_start", "lease_end", "monthly_rate", "status", "notes"],
    sample: [{ student_number_or_email: "STU001", room_number: "101", bed_label: "A", lease_start: "2026-02-01", lease_end: "2026-11-30", monthly_rate: 3500, status: "active", notes: "" }],
  },
  asset_allocations: {
    columns: ["student_number_or_email", "asset_name", "quantity", "condition", "bed_label", "remarks"],
    sample: [
      { student_number_or_email: "STU001", asset_name: "Bed", quantity: 1, condition: "good", bed_label: "A", remarks: "" },
      { student_number_or_email: "STU001", asset_name: "Desk", quantity: 1, condition: "good", bed_label: "A", remarks: "" },
      { student_number_or_email: "STU001", asset_name: "Chair", quantity: 1, condition: "good", bed_label: "A", remarks: "" },
    ],
  },
};

function downloadTemplate(kind: Kind) {
  const t = TEMPLATES[kind];
  const ws = XLSX.utils.json_to_sheet(t.sample, { header: t.columns });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, kind);
  saveWorkbook(wb, `${kind}-template.xlsx`);
}

const KIND_ORDER: Kind[] = ["students", "applications", "allocations", "asset_allocations"];

function downloadCombinedTemplate() {
  const wb = XLSX.utils.book_new();
  for (const kind of KIND_ORDER) {
    const t = TEMPLATES[kind];
    const ws = XLSX.utils.json_to_sheet(t.sample, { header: t.columns });
    XLSX.utils.book_append_sheet(wb, ws, kind);
  }
  // Instructions sheet at the front
  const info = [
    { step: "1. Students", notes: "Add every student first. Duplicates matched on id_number → student_number → email." },
    { step: "2. Applications", notes: "Students must exist. Set approval_status to approved or pending. Matched on student + academic year." },
    { step: "3. Allocations", notes: "Rooms must exist in the selected building. Matched on student + room + lease start." },
    { step: "4. Asset allocations", notes: "Students must have an allocation. An intake verification is created (or reused) per student." },
  ];
  const infoWs = XLSX.utils.json_to_sheet(info, { header: ["step", "notes"] });
  XLSX.utils.book_append_sheet(wb, infoWs, "README");
  // Reorder so README is first
  wb.SheetNames = ["README", ...KIND_ORDER];
  saveWorkbook(wb, `bulk-import-template.xlsx`);
}

/**
 * One flat sheet that carries the student, their application and their room
 * allocation on a single row. Uploading it fans the row out into the same
 * students → applications → allocations pipeline, so every room gets allocated
 * from one spreadsheet.
 */
const FLAT_COLUMNS = [
  "template_version", "residence_name", "university_name",
  "first_name", "last_name", "email", "student_number", "id_number", "phone", "course", "year_of_study",
  "academic_year", "preferred_room_type", "approval_status",
  "room_number", "bed_label", "lease_start", "lease_end", "monthly_rate", "allocation_status",
  "assets", "asset_condition", "notes",
];

const FLAT_SAMPLE = [
  {
    template_version: "1.0", residence_name: "Example Residence", university_name: "Example University",
    first_name: "Thabo", last_name: "Mokoena", email: "thabo@example.com", student_number: "STU001",
    id_number: "9801015800081", phone: "0721234567", course: "BCom", year_of_study: 2,
    academic_year: 2026, preferred_room_type: "single", approval_status: "approved",
    room_number: "101", bed_label: "", lease_start: "2026-02-01", lease_end: "2026-11-30",
    monthly_rate: 3500, allocation_status: "active", assets: "Bed;Table;Chair;Bin;Curtain", asset_condition: "good", notes: "",
  },
  {
    template_version: "1.0", residence_name: "Example Residence", university_name: "Example University",
    first_name: "Naledi", last_name: "Dlamini", email: "naledi@example.com", student_number: "STU002",
    id_number: "0002026800082", phone: "0837654321", course: "BSc", year_of_study: 1,
    academic_year: 2026, preferred_room_type: "sharing_double", approval_status: "approved",
    room_number: "102", bed_label: "A", lease_start: "2026-02-01", lease_end: "2026-11-30",
    monthly_rate: 2800, allocation_status: "active", assets: "Bed;Table;Chair;Bin;Curtain", asset_condition: "good", notes: "",
  },
];

function downloadFlatTemplate() {
  const ws = XLSX.utils.json_to_sheet(FLAT_SAMPLE, { header: FLAT_COLUMNS });
  ws["!cols"] = FLAT_COLUMNS.map((name) => ({ wch: Math.max(14, name.length + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "all_in_one");
  const guide = XLSX.utils.aoa_to_sheet([
    ["GROW-LINK PERMANENT ALL-IN-ONE TEMPLATE", "Version 1.0 — do not rename column headings"],
    ["One row", "One student placement. Use this format for every current or future residence."],
    ["Rooms", "Missing room numbers are created automatically. For sharing rooms repeat the room and use bed A/B/C."],
    ["Decision", "approval_status: approved, pending, rejected, or waitlisted."],
    ["Assets", "Separate items with semicolons. Standard: Bed;Table;Chair;Bin;Curtain."],
    ["Dates", "Use YYYY-MM-DD. Blank dates default to the current academic lease period."],
  ]);
  guide["!cols"] = [{ wch: 24 }, { wch: 100 }];
  XLSX.utils.book_append_sheet(wb, guide, "READ_ME");
  wb.SheetNames = ["READ_ME", "all_in_one"];
  saveWorkbook(wb, "Grow-Link-permanent-all-in-one-template-v1.xlsx");
}

function rowsToFile(rows: Record<string, any>[], kind: Kind): File | null {
  if (!rows.length) return null;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), kind);
  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  return new File([buf], `${kind}.xlsx`, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

const val = (row: Record<string, any>, key: string) => String(row[key] ?? "").trim();

/** Detects a flat sheet: one row per student carrying application + allocation columns. */
function isFlatSheet(rows: Record<string, any>[]) {
  if (!rows.length) return false;
  const keys = Object.keys(rows[0]).map((k) => k.trim().toLowerCase());
  return keys.includes("room_number") && (keys.includes("student_number") || keys.includes("email"));
}

/** Fans a flat sheet out into per-stage files consumed by the existing panels. */
function splitFlatSheet(rows: Record<string, any>[]): Partial<Record<Kind, File>> {
  const students: Record<string, any>[] = [];
  const applications: Record<string, any>[] = [];
  const allocations: Record<string, any>[] = [];
  const assetAllocations: Record<string, any>[] = [];

  for (const raw of rows) {
    const row: Record<string, any> = {};
    for (const [k, v] of Object.entries(raw)) row[k.trim().toLowerCase()] = v;
    const ref = val(row, "student_number") || val(row, "email");
    if (!ref) continue;

    if (val(row, "first_name") || val(row, "last_name") || val(row, "email")) {
      students.push({
        first_name: row.first_name ?? "", last_name: row.last_name ?? "", email: row.email ?? "",
        student_number: row.student_number ?? "", id_number: row.id_number ?? "", phone: row.phone ?? "",
        course: row.course ?? "", year_of_study: row.year_of_study ?? "", nsfas_reference: row.nsfas_reference ?? "",
      });
    }

    // A row that carries a room is an approved placement even when the sheet
    // omits the application columns — otherwise nothing ever gets approved.
    const hasRoom = !!val(row, "room_number");
    if (val(row, "academic_year") || val(row, "approval_status") || val(row, "preferred_room_type") || hasRoom) {
      applications.push({
        student_number_or_email: ref,
        academic_year: val(row, "academic_year") || new Date().getFullYear(),
        preferred_room_type: row.preferred_room_type ?? "",
        approval_status: val(row, "approval_status") || "approved",
        status: "",
        notes: row.notes ?? "",
      });
    }

    if (hasRoom) {
      allocations.push({
        student_number_or_email: ref,
        room_number: row.room_number ?? "",
        bed_label: row.bed_label ?? "",
        lease_start: row.lease_start ?? "",
        lease_end: row.lease_end ?? "",
        monthly_rate: row.monthly_rate ?? "",
        status: val(row, "allocation_status") || "active",
        notes: row.notes ?? "",
      });
      const assets = val(row, "assets") || "Bed;Table;Chair;Bin;Curtain";
      for (const asset of assets.split(/[;,]/).map((item) => item.trim()).filter(Boolean)) {
        assetAllocations.push({
          student_number_or_email: ref, asset_name: asset, quantity: 1,
          condition: val(row, "asset_condition") || "good", bed_label: row.bed_label ?? "", remarks: row.notes ?? "",
        });
      }
    }

  }

  const out: Partial<Record<Kind, File>> = {};
  const s = rowsToFile(students, "students"); if (s) out.students = s;
  const a = rowsToFile(applications, "applications"); if (a) out.applications = a;
  const al = rowsToFile(allocations, "allocations"); if (al) out.allocations = al;
  const aa = rowsToFile(assetAllocations, "asset_allocations"); if (aa) out.asset_allocations = aa;
  return out;
}

function sheetToFile(wb: XLSX.WorkBook, sheetName: string, kind: Kind): File | null {
  if (!wb.SheetNames.includes(sheetName)) return null;
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, { defval: "" });
  if (!rows.length) return null;
  const singleWb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(singleWb, ws, kind);
  const buf = XLSX.write(singleWb, { type: "array", bookType: "xlsx" });
  return new File([buf], `${kind}.xlsx`, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}


function excelDateToISO(v: any): string | null {
  if (v == null || v === "") return null;
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    if (!d) return null;
    return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  const s = String(v).trim();
  const d = new Date(s);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

type Tab = Kind | "approvals" | "combined" | "rooms";

function BulkImportPage() {
  const [tab, setTab] = useState<Tab>("combined");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold">Bulk import</h1>
        <p className="text-muted-foreground">
          Use <strong>All-in-one</strong> to upload a single workbook with students, applications, allocations, and assets in one go. Or use the individual tabs to import each stage on its own.
        </p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList>
          <TabsTrigger value="combined">All-in-one</TabsTrigger>
          <TabsTrigger value="rooms">Rooms</TabsTrigger>
          <TabsTrigger value="students">Students</TabsTrigger>
          <TabsTrigger value="applications">Applications</TabsTrigger>
          <TabsTrigger value="approvals">Approvals</TabsTrigger>
          <TabsTrigger value="allocations">Room allocations</TabsTrigger>
          <TabsTrigger value="asset_allocations">Asset allocations</TabsTrigger>
        </TabsList>
        <TabsContent value="combined"><CombinedPanel /></TabsContent>
        <TabsContent value="rooms"><RoomsImportPanel /></TabsContent>
        <TabsContent value="students"><ImportPanel kind="students" /></TabsContent>
        <TabsContent value="applications"><ImportPanel kind="applications" /></TabsContent>
        <TabsContent value="approvals"><ApprovalsPanel /></TabsContent>
        <TabsContent value="allocations"><ImportPanel kind="allocations" /></TabsContent>
        <TabsContent value="asset_allocations"><ImportPanel kind="asset_allocations" /></TabsContent>
      </Tabs>
    </div>
  );
}

function RoomsImportPanel() {
  const qc = useQueryClient();
  const [accommodationId, setAccommodationId] = useState<string>("");
  const [rows, setRows] = useState<Array<{ rowNum: number; data: Record<string, any>; errors: string[]; existingId?: string | null }>>([]);
  const [conflictMode, setConflictMode] = useState<ConflictMode>("skip");
  const [importing, setImporting] = useState(false);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<{ ok: number; updated: number; skipped: number; fail: number } | null>(null);

  const { data: buildings = [] } = useQuery({
    queryKey: ["bulk-rooms-buildings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("accommodations").select("id, name").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const ROOM_TYPES = ["single", "sharing_double", "sharing_triple", "ensuite"];

  function downloadRoomsTemplate() {
    const cols = ["room_number", "room_type", "capacity", "monthly_rate", "is_available"];
    const sample = [
      { room_number: "101", room_type: "single", capacity: 1, monthly_rate: 3500, is_available: "TRUE" },
      { room_number: "102", room_type: "sharing_double", capacity: 2, monthly_rate: 2800, is_available: "TRUE" },
    ];
    const ws = XLSX.utils.json_to_sheet(sample, { header: cols });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "rooms");
    saveWorkbook(wb, "rooms-template.xlsx");
  }

  async function handleFile(file: File) {
    if (!accommodationId) { toast.error("Pick a building first"); return; }
    setResult(null); setFileName(file.name);
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf);
    const ws = wb.Sheets[wb.SheetNames[0]];
    const raw = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: "" });
    const parsed = raw.map((data, i) => ({ rowNum: i + 2, data, errors: [] as string[], existingId: null as string | null }));

    for (const r of parsed) {
      const num = String(r.data.room_number || "").trim();
      if (!num) r.errors.push("room_number required");
      const rt = String(r.data.room_type || "single").trim().toLowerCase();
      if (!ROOM_TYPES.includes(rt)) r.errors.push(`room_type must be one of ${ROOM_TYPES.join("/")}`);
      const cap = r.data.capacity === "" || r.data.capacity == null ? 1 : Number(r.data.capacity);
      if (isNaN(cap) || cap < 1) r.errors.push("capacity invalid");
      const rate = r.data.monthly_rate === "" || r.data.monthly_rate == null ? 0 : Number(r.data.monthly_rate);
      if (isNaN(rate) || rate < 0) r.errors.push("monthly_rate invalid");
    }

    const nums = parsed.map((r) => String(r.data.room_number || "").trim()).filter(Boolean);
    if (nums.length) {
      const { data: existing } = await supabase
        .from("rooms").select("id, room_number")
        .eq("accommodation_id", accommodationId)
        .in("room_number", nums);
      const byNum = new Map<string, string>();
      for (const e of existing ?? []) byNum.set(String(e.room_number), e.id);
      for (const r of parsed) r.existingId = byNum.get(String(r.data.room_number).trim()) ?? null;
    }
    setRows(parsed);
    const dupes = parsed.filter((r) => r.existingId && r.errors.length === 0).length;
    toast.success(`Parsed ${parsed.length} rows${dupes ? ` · ${dupes} match existing rooms` : ""}`);
  }

  async function runImport() {
    const valid = rows.filter((r) => r.errors.length === 0);
    if (!valid.length) { toast.error("No valid rows"); return; }
    setImporting(true);
    let ok = 0, updated = 0, skipped = 0, fail = 0;
    for (const r of valid) {
      const truthy = (v: any) => /^(true|1|yes|y|available)$/i.test(String(v ?? "").trim());
      const payload = {
        accommodation_id: accommodationId,
        room_number: String(r.data.room_number).trim(),
        room_type: String(r.data.room_type || "single").trim().toLowerCase() as "single" | "sharing_double" | "sharing_triple" | "ensuite",
        capacity: Number(r.data.capacity ?? 1),
        monthly_rate: Number(r.data.monthly_rate ?? 0),
        is_available: r.data.is_available === "" || r.data.is_available == null ? true : truthy(r.data.is_available),
      };
      try {
        if (r.existingId) {
          if (conflictMode === "skip") { skipped++; continue; }
          if (conflictMode === "error") { fail++; continue; }
          const { error } = await supabase.from("rooms").update(payload).eq("id", r.existingId);
          if (error) throw error;
          updated++;
        } else {
          const { error } = await supabase.from("rooms").insert(payload);
          if (error) throw error;
          ok++;
        }
      } catch { fail++; }
    }
    setImporting(false);
    setResult({ ok, updated, skipped, fail });
    qc.invalidateQueries({ queryKey: ["table", "rooms"] });
    toast.success(`Imported ${ok} · updated ${updated} · skipped ${skipped}${fail ? ` · ${fail} failed` : ""}`);
  }

  const dupCount = rows.filter((r) => r.existingId && r.errors.length === 0).length;
  const errCount = rows.filter((r) => r.errors.length > 0).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Bulk upload rooms</CardTitle>
        <CardDescription>Upload rooms per building — room number, type, capacity, monthly rate.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="min-w-[240px]">
            <Label>Building *</Label>
            <Select value={accommodationId} onValueChange={setAccommodationId}>
              <SelectTrigger><SelectValue placeholder="Select building" /></SelectTrigger>
              <SelectContent>
                {buildings.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" onClick={downloadRoomsTemplate}><Download className="h-4 w-4 mr-1" /> Template</Button>
          <label className="inline-flex">
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" id="rooms-file"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.currentTarget.value = ""; }} />
            <Button asChild disabled={!accommodationId}>
              <label htmlFor="rooms-file" className="cursor-pointer"><Upload className="h-4 w-4 mr-1" /> Upload file</label>
            </Button>
          </label>
          {fileName && <Badge variant="secondary">{fileName}</Badge>}
        </div>

        {rows.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Label className="text-xs">On duplicate room number:</Label>
              <RadioGroup value={conflictMode} onValueChange={(v) => setConflictMode(v as ConflictMode)} className="flex gap-4">
                <label className="flex items-center gap-1 text-sm"><RadioGroupItem value="skip" /> Skip</label>
                <label className="flex items-center gap-1 text-sm"><RadioGroupItem value="update" /> Update</label>
                <label className="flex items-center gap-1 text-sm"><RadioGroupItem value="error" /> Error</label>
              </RadioGroup>
              <Badge variant={errCount ? "destructive" : "secondary"}>{errCount} errors</Badge>
              <Badge variant="secondary">{dupCount} duplicates</Badge>
              <Button onClick={runImport} disabled={importing} className="ml-auto">
                {importing ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-1" />} Import
              </Button>
            </div>
            <div className="max-h-[400px] overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead><TableHead>Room</TableHead><TableHead>Type</TableHead>
                    <TableHead>Cap</TableHead><TableHead>Rate</TableHead><TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.rowNum}>
                      <TableCell>{r.rowNum}</TableCell>
                      <TableCell className="font-mono">{r.data.room_number}</TableCell>
                      <TableCell>{r.data.room_type}</TableCell>
                      <TableCell>{r.data.capacity}</TableCell>
                      <TableCell>{r.data.monthly_rate}</TableCell>
                      <TableCell>
                        {r.errors.length ? <Badge variant="destructive">{r.errors.join("; ")}</Badge>
                          : r.existingId ? <Badge variant="secondary">duplicate</Badge>
                          : <Badge className="bg-success-soft text-success-ink">new</Badge>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
        {result && (
          <Alert>
            <AlertTitle>Import complete</AlertTitle>
            <AlertDescription>
              {result.ok} created · {result.updated} updated · {result.skipped} skipped{result.fail ? ` · ${result.fail} failed` : ""}
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}


function ImportPanel({ kind, initialFile, sharedAccommodationId }: { kind: Kind; initialFile?: File | null; sharedAccommodationId?: string }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [accommodationId, setAccommodationId] = useState<string>(sharedAccommodationId ?? "");
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [conflictMode, setConflictMode] = useState<ConflictMode>("skip");
  const [result, setResult] = useState<{ ok: number; updated: number; skipped: number; fail: number } | null>(null);
  const [missingColumns, setMissingColumns] = useState<string[]>([]);


  const needsBuilding = kind === "allocations" || kind === "asset_allocations";

  useEffect(() => {
    if (sharedAccommodationId !== undefined) setAccommodationId(sharedAccommodationId);
  }, [sharedAccommodationId]);

  useEffect(() => {
    if (initialFile) {
      // Wait a tick so accommodationId (if shared) is applied first
      const t = setTimeout(() => { handleFile(initialFile); }, 0);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  const { data: buildings = [] } = useQuery({
    queryKey: ["bulk-import-buildings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("accommodations").select("id, name, campus:campuses(name, university:universities(name))").order("name");
      if (error) throw error;
      return data as any[];
    },
  });

  async function detectStudentDuplicates(parsed: ParsedRow[]) {
    const ids = parsed.map((r) => String(r.data.id_number || "").trim()).filter(Boolean);
    const nums = parsed.map((r) => String(r.data.student_number || "").trim()).filter(Boolean);
    const emails = parsed.map((r) => String(r.data.email || "").trim().toLowerCase()).filter(Boolean);
    if (!ids.length && !nums.length && !emails.length) return;
    const { data } = await supabase
      .from("students")
      .select("id, email, student_number, id_number")
      .or([
        ids.length ? `id_number.in.(${ids.map((x) => `"${x}"`).join(",")})` : "",
        nums.length ? `student_number.in.(${nums.map((x) => `"${x}"`).join(",")})` : "",
        emails.length ? `email.in.(${emails.map((x) => `"${x}"`).join(",")})` : "",
      ].filter(Boolean).join(","));
    const byId = new Map<string, string>();
    const byNum = new Map<string, string>();
    const byEmail = new Map<string, string>();
    for (const s of data ?? []) {
      if (s.id_number) byId.set(String(s.id_number), s.id);
      if (s.student_number) byNum.set(String(s.student_number), s.id);
      if (s.email) byEmail.set(String(s.email).toLowerCase(), s.id);
    }
    for (const r of parsed) {
      const idn = String(r.data.id_number || "").trim();
      const num = String(r.data.student_number || "").trim();
      const em = String(r.data.email || "").trim().toLowerCase();
      r.existingId = (idn && byId.get(idn)) || (num && byNum.get(num)) || (em && byEmail.get(em)) || null;
    }
  }

  async function detectApplicationDuplicates(parsed: ParsedRow[]) {
    const pairs = parsed
      .filter((r) => r.resolved?.student_id && r.resolved?.payload?.academic_year)
      .map((r) => ({ sid: r.resolved!.student_id, yr: r.resolved!.payload.academic_year }));
    if (!pairs.length) return;
    const sids = [...new Set(pairs.map((p) => p.sid))];
    const yrs = [...new Set(pairs.map((p) => p.yr))];
    const { data } = await supabase
      .from("applications")
      .select("id, student_id, academic_year")
      .in("student_id", sids)
      .in("academic_year", yrs);
    const key = (s: string, y: number) => `${s}|${y}`;
    const map = new Map<string, string>();
    for (const a of data ?? []) map.set(key(a.student_id, a.academic_year), a.id);
    for (const r of parsed) {
      if (!r.resolved?.payload) continue;
      r.existingId = map.get(key(r.resolved.student_id, r.resolved.payload.academic_year)) || null;
    }
  }

  async function detectAllocationDuplicates(parsed: ParsedRow[]) {
    const rowsWithPayload = parsed.filter((r) => r.resolved?.payload?.room_id && r.resolved?.payload?.lease_start);
    if (!rowsWithPayload.length) return;
    const sids = [...new Set(rowsWithPayload.map((r) => r.resolved!.student_id))];
    const rids = [...new Set(rowsWithPayload.map((r) => r.resolved!.payload.room_id))];
    const { data } = await supabase
      .from("allocations")
      .select("id, student_id, room_id, lease_start")
      .in("student_id", sids)
      .in("room_id", rids);
    const key = (s: string, rm: string, ls: string) => `${s}|${rm}|${ls}`;
    const map = new Map<string, string>();
    for (const a of data ?? []) map.set(key(a.student_id, a.room_id, a.lease_start), a.id);
    for (const r of parsed) {
      if (!r.resolved?.payload) continue;
      r.existingId = map.get(key(r.resolved.student_id, r.resolved.payload.room_id, r.resolved.payload.lease_start)) || null;
    }
  }

  async function handleFile(file: File) {
    setResult(null);
    setFileName(file.name);
    setMissingColumns([]);
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf);
    const ws = wb.Sheets[wb.SheetNames[0]];
    const raw = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: "" });
    if (raw.length === 0) {
      toast.error("File has no rows");
      return;
    }

    // Header-level check so missing columns are reported once, not per row.
    const headers = new Set(
      Object.keys(raw[0] ?? {}).map((h) => String(h).trim().toLowerCase()),
    );
    setMissingColumns(REQUIRED_COLUMNS[kind].filter((c) => !headers.has(c)));

    const parsed: ParsedRow[] = raw.map((data, i) => ({ rowNum: i + 2, data, errors: [], warnings: [], existingId: null }));


    if (kind === "students") {
      for (const r of parsed) {
        if (!r.data.first_name) r.errors.push("first_name required");
        if (!r.data.last_name) r.errors.push("last_name required");
        if (!r.data.email && !r.data.student_number && !r.data.id_number) r.errors.push("need email, student_number, or id_number");
      }
      await detectStudentDuplicates(parsed);
    }

    if (kind === "applications" || kind === "allocations") {
      const keys = parsed.map((r) => String(r.data.student_number_or_email || "").trim()).filter(Boolean);
      // Match case-insensitively by sending both the raw and lower-cased key.
      const lookup = [...new Set(keys.flatMap((k) => [k, k.toLowerCase()]))];
      const list = lookup.map((k) => `"${k}"`).join(",");
      const { data: students } = lookup.length
        ? await supabase
            .from("students")
            .select("id, email, student_number")
            .or(`email.in.(${list}),student_number.in.(${list})`)
        : { data: [] as Array<{ id: string; email: string | null; student_number: string | null }> };

      const byKey = new Map<string, string>();
      for (const s of students ?? []) {
        if (s.email) byKey.set(String(s.email).toLowerCase(), s.id);
        if (s.student_number) byKey.set(String(s.student_number).toLowerCase(), s.id);
      }

      let rooms: any[] = [];
      if (kind === "allocations") {
        if (!accommodationId) {
          toast.error("Pick a building first");
          return;
        }
        const { data } = await supabase.from("rooms").select("id, room_number, capacity").eq("accommodation_id", accommodationId);
        rooms = data ?? [];

        // Rooms listed in the sheet but not yet in the building are created on the
        // fly, so one spreadsheet can allocate the whole residence.
        const have = new Set(rooms.map((r) => String(r.room_number).trim().toLowerCase()));
        const wanted = new Map<string, { room_number: string; count: number; rate: number }>();
        for (const r of parsed) {
          const num = String(r.data.room_number || "").trim();
          if (!num || have.has(num.toLowerCase())) continue;
          const prev = wanted.get(num.toLowerCase());
          const rate = Number(r.data.monthly_rate);
          if (prev) prev.count += 1;
          else wanted.set(num.toLowerCase(), { room_number: num, count: 1, rate: isNaN(rate) ? 0 : rate });
        }
        if (wanted.size > 0) {
          const payload = [...wanted.values()].map((w) => ({
            accommodation_id: accommodationId,
            room_number: w.room_number,
            room_type: (w.count >= 3 ? "sharing_triple" : w.count === 2 ? "sharing_double" : "single") as any,
            capacity: w.count,
            monthly_rate: w.rate,
            is_available: true,
          }));
          const { data: created, error: rerr } = await supabase.from("rooms").insert(payload).select("id, room_number, capacity");
          if (rerr) toast.error(`Could not create missing rooms: ${rerr.message}`);
          else {
            rooms = [...rooms, ...(created ?? [])];
            toast.success(`Created ${created?.length ?? 0} new room${created?.length === 1 ? "" : "s"} in this building`);
          }
        }
      }
      const roomByNum = new Map(rooms.map((r) => [String(r.room_number).trim().toLowerCase(), r.id]));


      for (const r of parsed) {
        const key = String(r.data.student_number_or_email || "").trim().toLowerCase();
        if (!key) { r.errors.push("student_number_or_email required"); continue; }
        const sid = byKey.get(key);
        if (!sid) { r.errors.push(`unknown student "${r.data.student_number_or_email}"`); continue; }
        r.resolved = { student_id: sid };

        if (kind === "applications") {
          const yr = Number(r.data.academic_year);
          if (!yr || yr < 2000) r.errors.push("academic_year invalid");
          const rt = r.data.preferred_room_type ? String(r.data.preferred_room_type).trim() : null;
          if (rt && !["single", "sharing_double", "sharing_triple", "ensuite"].includes(rt)) r.errors.push(`preferred_room_type invalid`);
          const approvalRaw = r.data.approval_status ? String(r.data.approval_status).trim().toLowerCase() : "";
          let st: string;
          if (approvalRaw) {
            const map: Record<string, string> = { approved: "approved", pending: "submitted", rejected: "rejected", waitlisted: "waitlisted", under_review: "under_review", withdrawn: "withdrawn" };
            if (!map[approvalRaw]) { r.errors.push(`approval_status invalid (use approved or pending)`); st = "submitted"; }
            else st = map[approvalRaw];
          } else {
            st = r.data.status ? String(r.data.status).trim() : "submitted";
          }
          if (!["submitted", "under_review", "approved", "rejected", "waitlisted", "withdrawn"].includes(st)) r.errors.push(`status invalid`);
          r.resolved.payload = {
            student_id: sid,
            academic_year: yr,
            preferred_room_type: rt || null,
            status: st,
            notes: r.data.notes || null,
            accommodation_id: accommodationId || null,
          };
        }

        if (kind === "allocations") {
          const roomNum = String(r.data.room_number || "").trim();
          if (!roomNum) { r.errors.push("room_number required"); continue; }
          const rid = roomByNum.get(roomNum.toLowerCase());
          if (!rid) { r.errors.push(`unknown room "${roomNum}" in this building`); continue; }
          // Sheets often omit lease dates and rate; fall back to the standard
          // academic-year lease and the room rate instead of failing the row.
          const yr = new Date().getFullYear();
          const ls = excelDateToISO(r.data.lease_start) ?? `${yr}-02-01`;
          const le = excelDateToISO(r.data.lease_end) ?? `${yr}-11-30`;
          const rawRate = String(r.data.monthly_rate ?? "").trim();
          const rate = rawRate === "" ? 0 : Number(rawRate);
          if (isNaN(rate) || rate < 0) r.errors.push("monthly_rate invalid");

          const rawSt = r.data.status ? String(r.data.status).trim().toLowerCase().replace(/\s+/g, "_") : "active";
          const stMap: Record<string, string> = {
            approved: "active", allocated: "active", occupied: "active", placed: "active", confirmed: "active",
            active: "active", pending: "pending", submitted: "pending", waitlisted: "waitlisted",
            ended: "ended", moved_out: "ended", cancelled: "cancelled", canceled: "cancelled",
          };
          const st = stMap[rawSt] ?? rawSt;
          if (!["pending", "active", "ended", "cancelled", "waitlisted"].includes(st)) r.errors.push(`status invalid`);

          const bed = r.data.bed_label ? String(r.data.bed_label).trim().toUpperCase() : null;
          if (bed && !/^[A-D]$/.test(bed)) r.errors.push("bed_label must be A-D");
          r.resolved.payload = {
            student_id: sid,
            room_id: rid,
            lease_start: ls,
            lease_end: le,
            monthly_rate: rate,
            status: st,
            bed_label: bed,
            notes: r.data.notes || null,
          };
        }
      }

      if (kind === "allocations") {
        // Capacity check: sheet placements + beds already occupied vs room capacity.
        const capByRoom = new Map<string, { capacity: number; number: string }>(
          rooms.map((rm) => [rm.id as string, { capacity: Number(rm.capacity) || 1, number: String(rm.room_number) }]),
        );
        const rids = [...capByRoom.keys()];
        const takenByRoom = new Map<string, number>();
        if (rids.length) {
          const { data: existing } = await supabase
            .from("allocations")
            .select("room_id, student_id")
            .in("room_id", rids)
            .in("status", ["active", "pending"]);
          const sheetStudents = new Set(parsed.map((r) => r.resolved?.student_id).filter(Boolean));
          for (const a of existing ?? []) {
            // Rows already in the sheet aren't double counted.
            if (sheetStudents.has(a.student_id)) continue;
            takenByRoom.set(a.room_id, (takenByRoom.get(a.room_id) ?? 0) + 1);
          }
        }
        const sheetByRoom = new Map<string, ParsedRow[]>();
        for (const r of parsed) {
          const rid = r.resolved?.payload?.room_id as string | undefined;
          if (!rid || r.errors.length) continue;
          sheetByRoom.set(rid, [...(sheetByRoom.get(rid) ?? []), r]);
        }
        for (const [rid, group] of sheetByRoom) {
          const info = capByRoom.get(rid);
          if (!info) continue;
          const total = group.length + (takenByRoom.get(rid) ?? 0);
          if (total > info.capacity) {
            for (const r of group) {
              r.warnings = [
                ...(r.warnings ?? []),
                `room ${info.number} over capacity — ${total} placements for ${info.capacity} bed${info.capacity === 1 ? "" : "s"}`,
              ];
            }
          }
        }
      }



      if (kind === "applications") await detectApplicationDuplicates(parsed);
      if (kind === "allocations") await detectAllocationDuplicates(parsed);
    }

    if (kind === "asset_allocations") {
      if (!accommodationId) { toast.error("Pick a building first"); return; }
      const keys = parsed.map((r) => String(r.data.student_number_or_email || "").trim()).filter(Boolean);
      const { data: students } = await supabase
        .from("students").select("id, email, student_number")
        .or(`email.in.(${keys.map((k) => `"${k}"`).join(",")}),student_number.in.(${keys.map((k) => `"${k}"`).join(",")})`);
      const byKey = new Map<string, string>();
      for (const s of students ?? []) {
        if (s.email) byKey.set(String(s.email).toLowerCase(), s.id);
        if (s.student_number) byKey.set(String(s.student_number).toLowerCase(), s.id);
      }

      const sids = [...new Set((students ?? []).map((s) => s.id))];
      const allocByStudentBed = new Map<string, string>();
      const allocByStudent = new Map<string, string>();
      if (sids.length) {
        const { data: allocs } = await supabase
          .from("allocations")
          .select("id, student_id, bed_label, status, rooms!inner(accommodation_id)")
          .in("student_id", sids)
          .in("status", ["active", "pending"])
          .eq("rooms.accommodation_id", accommodationId);
        for (const a of (allocs ?? []) as any[]) {
          if (a.bed_label) allocByStudentBed.set(`${a.student_id}|${String(a.bed_label).toUpperCase()}`, a.id);
          if (!allocByStudent.has(a.student_id)) allocByStudent.set(a.student_id, a.id);
        }
      }

      for (const r of parsed) {
        const key = String(r.data.student_number_or_email || "").trim().toLowerCase();
        if (!key) { r.errors.push("student_number_or_email required"); continue; }
        const sid = byKey.get(key);
        if (!sid) { r.errors.push(`unknown student "${r.data.student_number_or_email}"`); continue; }
        const asset = String(r.data.asset_name || "").trim();
        if (!asset) { r.errors.push("asset_name required"); continue; }
        const qty = r.data.quantity === "" || r.data.quantity == null ? 1 : Number(r.data.quantity);
        if (isNaN(qty) || qty < 1) r.errors.push("quantity invalid");
        const cond = r.data.condition ? String(r.data.condition).trim().toLowerCase() : "good";
        if (!ASSET_CONDITIONS.includes(cond as any)) r.errors.push(`condition must be one of ${ASSET_CONDITIONS.join("/")}`);
        const bed = r.data.bed_label ? String(r.data.bed_label).trim().toUpperCase() : null;
        if (bed && !/^[A-D]$/.test(bed)) r.errors.push("bed_label must be A-D");
        const allocId = (bed && allocByStudentBed.get(`${sid}|${bed}`)) || allocByStudent.get(sid) || null;
        if (!allocId) { r.errors.push("no active/pending allocation for this student in the selected building"); continue; }
        r.resolved = {
          student_id: sid,
          allocation_id: allocId,
          item: { asset_name: asset, quantity: qty, condition: cond, bed_label: bed, remarks: r.data.remarks || null },
        };
      }

      // Duplicate detection: existing intake verifications + items
      const allocIds = [...new Set(parsed.filter((r) => r.resolved?.allocation_id).map((r) => r.resolved!.allocation_id))];
      if (allocIds.length) {
        const { data: verifs } = await supabase
          .from("asset_verifications").select("id, allocation_id")
          .in("allocation_id", allocIds).eq("verification_type", "intake");
        const verifByAlloc = new Map<string, string>();
        for (const v of verifs ?? []) verifByAlloc.set(v.allocation_id, v.id);
        const verifIds = [...verifByAlloc.values()];
        const itemKey = new Map<string, string>();
        if (verifIds.length) {
          const { data: items } = await supabase
            .from("asset_verification_items").select("id, verification_id, asset_name, bed_label")
            .in("verification_id", verifIds);
          for (const it of items ?? []) {
            itemKey.set(`${it.verification_id}|${String(it.asset_name).toLowerCase()}|${it.bed_label ?? ""}`, it.id);
          }
        }
        for (const r of parsed) {
          if (!r.resolved?.allocation_id) continue;
          const vid = verifByAlloc.get(r.resolved.allocation_id) || null;
          r.resolved.verification_id = vid;
          if (vid) {
            r.existingId = itemKey.get(`${vid}|${r.resolved.item.asset_name.toLowerCase()}|${r.resolved.item.bed_label ?? ""}`) || null;
          }
        }
      }
    }

    setRows(parsed);
    const dupes = parsed.filter((r) => r.existingId && r.errors.length === 0).length;
    toast.success(`Parsed ${parsed.length} rows${dupes ? ` · ${dupes} match existing records` : ""}`);
  }

  async function runImport() {
    const valid = rows.filter((r) => r.errors.length === 0);
    if (valid.length === 0) { toast.error("No valid rows"); return; }
    setImporting(true);
    let ok = 0, updated = 0, skipped = 0, fail = 0;
    const next = [...rows];
    const verifCache = new Map<string, string>();

    for (let i = 0; i < next.length; i++) {
      const r = next[i];
      if (r.errors.length > 0) continue;

      const buildStudentPayload = () => ({
        first_name: String(r.data.first_name).trim(),
        last_name: String(r.data.last_name).trim(),
        email: r.data.email ? String(r.data.email).trim() : null,
        student_number: r.data.student_number ? String(r.data.student_number).trim() : null,
        id_number: r.data.id_number ? String(r.data.id_number).trim() : null,
        phone: r.data.phone ? String(r.data.phone).trim() : null,
        course: r.data.course ? String(r.data.course).trim() : null,
        year_of_study: r.data.year_of_study ? Number(r.data.year_of_study) : null,
        nsfas_reference: r.data.nsfas_reference ? String(r.data.nsfas_reference).trim() : null,
      });

      if (kind === "asset_allocations") {
        if (r.existingId && conflictMode === "skip") {
          skipped++;
          next[i] = { ...r, resolved: { ...r.resolved, status: "skipped" } };
          continue;
        }
        try {
          let verificationId = r.resolved!.verification_id as string | null;
          if (!verificationId) {
            // Check cache first (an earlier row in this batch may have just created it)
            const cached = verifCache.get(r.resolved!.allocation_id);
            if (cached) {
              verificationId = cached;
            } else {
              const { data: created, error: cerr } = await supabase
                .from("asset_verifications")
                .insert({ allocation_id: r.resolved!.allocation_id, verification_type: "intake" })
                .select("id").single();
              if (cerr) throw cerr;
              verificationId = created.id;
              verifCache.set(r.resolved!.allocation_id, verificationId!);
            }
            r.resolved!.verification_id = verificationId;
          }
          const item = r.resolved!.item;
          if (r.existingId && conflictMode === "update") {
            const { error } = await supabase.from("asset_verification_items").update(item).eq("id", r.existingId);
            if (error) throw error;
            updated++;
            next[i] = { ...r, resolved: { ...r.resolved, status: "updated" } };
          } else {
            const { error } = await supabase
              .from("asset_verification_items")
              .insert({ verification_id: verificationId, ...item });
            if (error) throw error;
            ok++;
            next[i] = { ...r, resolved: { ...r.resolved, status: "inserted" } };
          }
        } catch (e: any) {
          fail++;
          next[i] = { ...r, errors: [...r.errors, e.message ?? String(e)] };
        }
        continue;
      }

      const table = kind as "students" | "applications" | "allocations";
      const payload = kind === "students" ? buildStudentPayload() : r.resolved!.payload;

      if (r.existingId && conflictMode === "skip") {
        skipped++;
        next[i] = { ...r, resolved: { ...r.resolved, status: "skipped" } };
        continue;
      }

      let err: any = null;
      if (r.existingId && conflictMode === "update") {
        const { error } = await supabase.from(table).update(payload).eq("id", r.existingId);
        err = error;
        if (!err) { updated++; next[i] = { ...r, resolved: { ...r.resolved, status: "updated" } }; }
      } else {
        const { error } = await supabase.from(table).insert(payload);
        err = error;
        if (!err) { ok++; next[i] = { ...r, resolved: { ...r.resolved, status: "inserted" } }; }
      }
      if (err) { fail++; next[i] = { ...r, errors: [...r.errors, err.message] }; }
    }
    setRows(next);
    setResult({ ok, updated, skipped, fail });
    setImporting(false);
    const parts = [];
    if (ok) parts.push(`${ok} inserted`);
    if (updated) parts.push(`${updated} updated`);
    if (skipped) parts.push(`${skipped} skipped`);
    if (parts.length) toast.success(parts.join(" · "));
    if (fail) toast.error(`${fail} rows failed`);
    qc.invalidateQueries();
  }

  const validCount = rows.filter((r) => r.errors.length === 0).length;
  const errorCount = rows.length - validCount;
  const dupeCount = rows.filter((r) => r.existingId && r.errors.length === 0).length;
  const columns = TEMPLATES[kind].columns;

  // Flat list of every row-level issue found during the pre-import check.
  const issues = rows.flatMap((r) => [
    ...r.errors.map((message) => ({ rowNum: r.rowNum, severity: "Error" as const, message, r })),
    ...(r.warnings ?? []).map((message) => ({ rowNum: r.rowNum, severity: "Warning" as const, message, r })),
  ]);
  const warningCount = rows.filter((r) => (r.warnings?.length ?? 0) > 0).length;

  function downloadValidationReport() {
    const ref = (r: ParsedRow) =>
      String(r.data.student_number_or_email ?? r.data.student_number ?? r.data.email ?? "");
    const body = issues.map((i) => ({
      row: i.rowNum,
      severity: i.severity,
      issue: i.message,
      student: ref(i.r),
      room_number: String(i.r.data.room_number ?? ""),
    }));
    const header = missingColumns.map((c) => ({
      row: "sheet",
      severity: "Error",
      issue: `missing column "${c}"`,
      student: "",
      room_number: "",
    }));
    const ws = XLSX.utils.json_to_sheet([...header, ...body]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Validation");
    void saveWorkbook(wb, `${kind}-validation-report.xlsx`);
  }


  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><FileSpreadsheet className="h-5 w-5" /> {kind.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())} bulk upload</CardTitle>
        <CardDescription>
          {kind === "students" && "Import student roster. Duplicates matched on id_number, student_number, or email."}
          {kind === "applications" && "Students must already exist. Set approval_status to approved or pending to gate room allocation. Duplicates matched on student + academic year."}
          {kind === "allocations" && "Pick the building, then upload leases. Duplicates matched on student + room + lease start."}
          {kind === "asset_allocations" && "Pick the building, then upload per-student assets. Each student must already have an active or pending allocation here — an intake verification is created (or reused) and items are added. Duplicates matched on asset + bed within the same verification."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {needsBuilding && (
          <div className="max-w-md space-y-2">
            <Label>Building</Label>
            <Select value={accommodationId} onValueChange={(v) => { setAccommodationId(v); setRows([]); }}>
              <SelectTrigger><SelectValue placeholder="Select a building" /></SelectTrigger>
              <SelectContent>
                {buildings.map((b: any) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name} <span className="text-muted-foreground">— {b.campus?.university?.name}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="space-y-2">
          <Label>When a row matches an existing record</Label>
          <RadioGroup value={conflictMode} onValueChange={(v) => setConflictMode(v as ConflictMode)} className="flex flex-wrap gap-4">
            <div className="flex items-center gap-2">
              <RadioGroupItem value="skip" id={`${kind}-skip`} />
              <Label htmlFor={`${kind}-skip`} className="font-normal cursor-pointer">Skip duplicates</Label>
            </div>
            <div className="flex items-center gap-2">
              <RadioGroupItem value="update" id={`${kind}-update`} />
              <Label htmlFor={`${kind}-update`} className="font-normal cursor-pointer">Update existing</Label>
            </div>
            <div className="flex items-center gap-2">
              <RadioGroupItem value="error" id={`${kind}-error`} />
              <Label htmlFor={`${kind}-error`} className="font-normal cursor-pointer">Error on duplicates</Label>
            </div>
          </RadioGroup>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => downloadTemplate(kind)}>
            <Download className="mr-2 h-4 w-4" /> Download template
          </Button>
          <Button
            onClick={() => fileRef.current?.click()}
            disabled={needsBuilding && !accommodationId}
          >
            <Upload className="mr-2 h-4 w-4" /> Choose Excel file
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; }}
          />
          {fileName && <span className="self-center text-sm text-muted-foreground">{fileName}</span>}
        </div>

        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Expected columns</AlertTitle>
          <AlertDescription className="text-xs font-mono">{columns.join(" · ")}</AlertDescription>
        </Alert>

        {missingColumns.length > 0 && (
          <Alert variant="destructive">
            <XCircle className="h-4 w-4" />
            <AlertTitle>Missing columns</AlertTitle>
            <AlertDescription className="text-xs font-mono">
              {missingColumns.join(" · ")} — add these headers to the sheet and upload again.
            </AlertDescription>
          </Alert>
        )}

        {rows.length > 0 && (
          <Card className="border-warning/40">
            <CardHeader className="pb-3">
              <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                <AlertCircle className="h-4 w-4" /> Validation report
                <Badge variant={issues.length ? "destructive" : "secondary"}>
                  {issues.length} issue{issues.length === 1 ? "" : "s"}
                </Badge>
                {warningCount > 0 && (
                  <Badge variant="outline" className="border-warning text-warning">
                    {warningCount} capacity warning{warningCount === 1 ? "" : "s"}
                  </Badge>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="ml-auto"
                  onClick={downloadValidationReport}
                  disabled={issues.length === 0 && missingColumns.length === 0}
                >
                  <Download className="mr-2 h-4 w-4" /> Download report
                </Button>
              </CardTitle>
              <CardDescription>
                Every row-level issue found before importing — missing values, unknown room codes and
                rooms allocated beyond capacity. Errors block a row; warnings still import.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {issues.length === 0 && missingColumns.length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 text-success" /> No issues found — all {rows.length} rows are ready to import.
                </p>
              ) : (
                <div className="max-h-64 overflow-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-16">Row</TableHead>
                        <TableHead className="w-24">Severity</TableHead>
                        <TableHead>Issue</TableHead>
                        <TableHead>Student</TableHead>
                        <TableHead>Room</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {missingColumns.map((c) => (
                        <TableRow key={`col-${c}`}>
                          <TableCell className="text-muted-foreground">Sheet</TableCell>
                          <TableCell><Badge variant="destructive">Error</Badge></TableCell>
                          <TableCell className="text-xs">missing column “{c}”</TableCell>
                          <TableCell />
                          <TableCell />
                        </TableRow>
                      ))}
                      {issues.map((i, idx) => (
                        <TableRow key={`${i.rowNum}-${idx}`}>
                          <TableCell className="text-muted-foreground">{i.rowNum}</TableCell>
                          <TableCell>
                            {i.severity === "Error" ? (
                              <Badge variant="destructive">Error</Badge>
                            ) : (
                              <Badge variant="outline" className="border-warning text-warning">Warning</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">{i.message}</TableCell>
                          <TableCell className="text-xs">
                            {String(i.r.data.student_number_or_email ?? i.r.data.student_number ?? i.r.data.email ?? "")}
                          </TableCell>
                          <TableCell className="text-xs">{String(i.r.data.room_number ?? "")}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        )}


        {rows.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Badge variant="secondary">{rows.length} total</Badge>
              <Badge className="bg-success hover:bg-success"><CheckCircle2 className="mr-1 h-3 w-3" /> {validCount} valid</Badge>
              {dupeCount > 0 && <Badge variant="outline" className="border-warning text-warning">{dupeCount} match existing</Badge>}
              {errorCount > 0 && <Badge variant="destructive"><AlertCircle className="mr-1 h-3 w-3" /> {errorCount} with errors</Badge>}
              <div className="ml-auto flex gap-2">
                <Button variant="ghost" onClick={() => { setRows([]); setFileName(""); setResult(null); setMissingColumns([]); }}>Clear</Button>
                <Button onClick={runImport} disabled={importing || validCount === 0}>
                  {importing ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Importing…</> : <>Import {validCount} rows</>}
                </Button>
              </div>
            </div>

            {result && (
              <Alert>
                <CheckCircle2 className="h-4 w-4" />
                <AlertTitle>Import complete</AlertTitle>
                <AlertDescription>
                  {result.ok} inserted · {result.updated} updated · {result.skipped} skipped · {result.fail} failed
                </AlertDescription>
              </Alert>
            )}

            <div className="max-h-[500px] overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">Row</TableHead>
                    <TableHead>Status</TableHead>
                    {columns.map((c) => <TableHead key={c}>{c}</TableHead>)}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => {
                    const status = r.resolved?.status as string | undefined;
                    return (
                      <TableRow key={r.rowNum} className={r.errors.length > 0 ? "bg-destructive/5" : ""}>
                        <TableCell className="text-muted-foreground">{r.rowNum}</TableCell>
                        <TableCell>
                          {r.errors.length > 0 ? (
                            <span className="text-xs text-destructive">{r.errors.join("; ")}</span>
                          ) : status === "updated" ? (
                            <Badge className="bg-info hover:bg-info">Updated</Badge>
                          ) : status === "skipped" ? (
                            <Badge variant="secondary">Skipped</Badge>
                          ) : status === "inserted" ? (
                            <Badge className="bg-success hover:bg-success">Inserted</Badge>
                          ) : r.existingId ? (
                            <Badge variant="outline" className="border-warning text-warning">Duplicate</Badge>
                          ) : (
                            <Badge variant="outline" className="text-success-ink border-success-ink">OK</Badge>
                          )}
                        </TableCell>
                        {columns.map((c) => (
                          <TableCell key={c} className="whitespace-nowrap text-xs">{String(r.data[c] ?? "")}</TableCell>
                        ))}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

type ApprovalStatus = "submitted" | "under_review" | "approved" | "rejected" | "waitlisted" | "withdrawn";

function ApprovalsPanel() {
  const qc = useQueryClient();
  const [buildingFilter, setBuildingFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<ApprovalStatus | "pending_any">("pending_any");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const { data: buildings = [] } = useQuery({
    queryKey: ["bulk-import-buildings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("accommodations").select("id, name").order("name");
      if (error) throw error;
      return data as any[];
    },
  });

  const { data: apps = [], isLoading } = useQuery({
    queryKey: ["approvals-apps", buildingFilter, statusFilter],
    queryFn: async () => {
      let q = supabase
        .from("applications")
        .select("id, status, academic_year, preferred_room_type, submitted_at, notes, accommodation_id, student:students(first_name, last_name, email, student_number), accommodation:accommodations!applications_accommodation_id_fkey(name)")
        .order("submitted_at", { ascending: false })
        .limit(500);
      if (buildingFilter !== "all") q = q.eq("accommodation_id", buildingFilter);
      if (statusFilter === "pending_any") q = q.in("status", ["submitted", "under_review"]);
      else q = q.eq("status", statusFilter);
      const { data, error } = await q;
      if (error) throw error;
      return data as any[];
    },
  });

  const allSelected = apps.length > 0 && apps.every((a) => selected.has(a.id));
  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(apps.map((a) => a.id)));
  };
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };

  async function bulkSet(status: ApprovalStatus) {
    const ids = [...selected];
    if (!ids.length) { toast.error("Select applications first"); return; }
    setBusy(true);
    const { error } = await supabase.from("applications").update({ status }).in("id", ids);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`${ids.length} application${ids.length === 1 ? "" : "s"} → ${status.replace("_", " ")}`);
    setSelected(new Set());
    qc.invalidateQueries({ queryKey: ["approvals-apps"] });
  }

  const pendingCount = apps.filter((a) => a.status === "submitted" || a.status === "under_review").length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ThumbsUp className="h-5 w-5" /> Approvals</CardTitle>
        <CardDescription>
          Review applications that came in via bulk import. Approve to unlock room allocation, mark as pending for further review, or reject.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label>Building</Label>
            <Select value={buildingFilter} onValueChange={setBuildingFilter}>
              <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All buildings</SelectItem>
                {buildings.map((b: any) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Status</Label>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
              <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="pending_any">Pending (submitted + under review)</SelectItem>
                <SelectItem value="submitted">Submitted</SelectItem>
                <SelectItem value="under_review">Under review</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
                <SelectItem value="waitlisted">Waitlisted</SelectItem>
                <SelectItem value="withdrawn">Withdrawn</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={!selected.size || busy} onClick={() => bulkSet("under_review")}>
              <RotateCcw className="mr-2 h-4 w-4" /> Mark pending
            </Button>
            <Button size="sm" variant="outline" className="border-destructive text-destructive hover:bg-destructive/10" disabled={!selected.size || busy} onClick={() => bulkSet("rejected")}>
              <XCircle className="mr-2 h-4 w-4" /> Reject
            </Button>
            <Button size="sm" disabled={!selected.size || busy} onClick={() => bulkSet("approved")}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ThumbsUp className="mr-2 h-4 w-4" />}
              Approve {selected.size || ""}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Badge variant="secondary">{apps.length} shown</Badge>
          {statusFilter === "pending_any" && pendingCount > 0 && (
            <Badge className="bg-warning hover:bg-warning">{pendingCount} pending review</Badge>
          )}
          {selected.size > 0 && <Badge className="bg-success hover:bg-success">{selected.size} selected</Badge>}
        </div>

        <div className="max-h-[560px] overflow-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox checked={allSelected} onCheckedChange={toggleAll} aria-label="Select all" />
                </TableHead>
                <TableHead>Student</TableHead>
                <TableHead>Year</TableHead>
                <TableHead>Preferred</TableHead>
                <TableHead>Building</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Submitted</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8"><Loader2 className="inline h-4 w-4 animate-spin" /></TableCell></TableRow>
              )}
              {!isLoading && apps.length === 0 && (
                <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">No applications match these filters.</TableCell></TableRow>
              )}
              {apps.map((a: any) => {
                const name = a.student ? `${a.student.first_name ?? ""} ${a.student.last_name ?? ""}`.trim() : "—";
                const sub = a.student?.student_number || a.student?.email || "—";
                return (
                  <TableRow key={a.id} className={selected.has(a.id) ? "bg-muted/50" : ""}>
                    <TableCell><Checkbox checked={selected.has(a.id)} onCheckedChange={() => toggle(a.id)} /></TableCell>
                    <TableCell>
                      <div className="font-medium">{name || "—"}</div>
                      <div className="text-xs text-muted-foreground">{sub}</div>
                    </TableCell>
                    <TableCell>{a.academic_year}</TableCell>
                    <TableCell className="text-xs">{a.preferred_room_type ?? "—"}</TableCell>
                    <TableCell className="text-xs">{a.accommodation?.name ?? "—"}</TableCell>
                    <TableCell>
                      <Badge variant={a.status === "approved" ? "default" : a.status === "rejected" ? "destructive" : "secondary"}>
                        {String(a.status).replace("_", " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {a.submitted_at ? new Date(a.submitted_at).toLocaleDateString("en-ZA") : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <Alert>
          <CheckCircle2 className="h-4 w-4" />
          <AlertTitle>Next step</AlertTitle>
          <AlertDescription>
            After approving, switch to <strong>Room allocations</strong> to assign approved students to rooms, then <strong>Asset allocations</strong> to record intake items.
          </AlertDescription>
        </Alert>
      </CardContent>
    </Card>
  );
}

function CombinedPanel() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [accommodationId, setAccommodationId] = useState<string>("");
  const [sheetFiles, setSheetFiles] = useState<Partial<Record<Kind, File>>>({});
  const [uploadName, setUploadName] = useState<string>("");

  const { data: buildings = [] } = useQuery({
    queryKey: ["bulk-import-buildings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("accommodations").select("id, name, campus:campuses(name, university:universities(name))").order("name");
      if (error) throw error;
      return data as any[];
    },
  });

  async function handleWorkbook(file: File) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf);
    const next: Partial<Record<Kind, File>> = {};
    let found = 0;
    for (const kind of KIND_ORDER) {
      const f = sheetToFile(wb, kind, kind);
      if (f) { next[kind] = f; found++; }
    }

    if (!found) {
      // Single flat sheet: one row per student carrying application + room.
      const first = wb.SheetNames[0] ? XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[wb.SheetNames[0]], { defval: "" }) : [];
      if (isFlatSheet(first)) {
        const split = splitFlatSheet(first);
        const kinds = Object.keys(split) as Kind[];
        if (kinds.length) {
          setUploadName(file.name);
          setSheetFiles(split);
          toast.success(`Single sheet detected — split into ${kinds.join(", ")}. Review and import each section in order.`);
          return;
        }
      }
      toast.error("Workbook has no matching sheets, and the first sheet has no room_number + student_number/email columns.");
      return;
    }
    setUploadName(file.name);
    setSheetFiles(next);
    toast.success(`Loaded ${found} sheet${found === 1 ? "" : "s"} from ${file.name}. Review and import each section below in order.`);
  }


  const activeKinds = KIND_ORDER.filter((k) => sheetFiles[k]);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><FileSpreadsheet className="h-5 w-5" /> All-in-one bulk upload</CardTitle>
          <CardDescription>
            Upload <strong>one single sheet</strong> with a row per student (student details + application + room number) and every room is allocated in one pass. A multi-sheet workbook with
            <strong> students</strong>, <strong>applications</strong>, <strong>allocations</strong> and <strong>asset_allocations</strong> sheets also still works.
          </CardDescription>

        </CardHeader>
        <CardContent className="space-y-4">
          <div className="max-w-md space-y-2">
            <Label>Building (used for allocations & asset allocations)</Label>
            <Select value={accommodationId} onValueChange={setAccommodationId}>
              <SelectTrigger><SelectValue placeholder="Select a building" /></SelectTrigger>
              <SelectContent>
                {buildings.map((b: any) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name} <span className="text-muted-foreground">— {b.campus?.university?.name}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={downloadFlatTemplate}>
              <Download className="mr-2 h-4 w-4" /> Single-sheet template
            </Button>
            <Button variant="outline" onClick={downloadCombinedTemplate}>
              <Download className="mr-2 h-4 w-4" /> Multi-sheet template
            </Button>

            <Button onClick={() => fileRef.current?.click()}>
              <Upload className="mr-2 h-4 w-4" /> Upload workbook
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleWorkbook(f); e.target.value = ""; }}
            />
            {uploadName && <span className="self-center text-sm text-muted-foreground">{uploadName}</span>}
          </div>

          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Recommended order</AlertTitle>
            <AlertDescription className="text-xs">
              1) Students → 2) Applications → 3) Allocations → 4) Asset allocations. Each section below runs its own preview and import so you can review before writing.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      {activeKinds.map((k) => (
        <div key={k} className="rounded-md border-l-4 border-primary/60 pl-2">
          <ImportPanel kind={k} initialFile={sheetFiles[k] ?? null} sharedAccommodationId={accommodationId} />
        </div>
      ))}
    </div>
  );
}
