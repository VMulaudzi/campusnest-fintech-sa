import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useCan, PATH_TO_MODULE } from "@/lib/rbac";
import { stripMaskedStudentFields } from "@/lib/student-privacy-freeze";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Pencil, Plus, Trash2, Download, FileSpreadsheet, Search, X, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";
import { downloadCSV, downloadPDF, type ExportCol } from "@/lib/table-export";
import { GrowLinkMark } from "@/components/grow-link-mark";


export type FieldDef = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "textarea" | "boolean" | "select";
  required?: boolean;
  step?: string;
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
  defaultValue?: string | number | boolean;
};

export type Column<T> = { header: string; render: (row: T) => ReactNode };

export type FilterDef<T> = {
  key: string;
  label: string;
  options: Array<{ value: string; label: string }>;
  match: (row: T, value: string) => boolean;
};

export function CrudTable<T extends { id: string }>({
  table, title, columns, fields, orderBy = "created_at",
  select = "*", filter, exportColumns, exportFilename, rowActions,
  bulkActions, enableSelection, searchText, filters, searchPlaceholder, validate, createDefaults, scopeKey,
  deletable = true,
  creatable = true,
}: {


  table: string;
  title: string;
  columns: Array<Column<T>>;
  fields: FieldDef[];
  orderBy?: string;
  select?: string;
  filter?: (q: ReturnType<typeof supabase.from>) => ReturnType<typeof supabase.from>;
  exportColumns?: ExportCol<T>[];
  exportFilename?: string;
  rowActions?: (row: T) => ReactNode;
  enableSelection?: boolean;
  bulkActions?: (selected: T[], clear: () => void) => ReactNode;
  /** Enables the search box. Return all text that should be searchable for a row. */
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  /** Dropdown filters applied client-side to the loaded rows. */
  filters?: Array<FilterDef<T>>;
  /** Returns validation errors for a create/edit payload. Empty array = valid. */
  validate?: (payload: Record<string, unknown>, mode: "create" | "edit") => string[];
  /** Extra column values always merged into new rows (e.g. ownership columns). */
  createDefaults?: Record<string, unknown>;
  /** Distinguishes cached rows when `filter` narrows the query (e.g. per-owner scoping). */
  scopeKey?: string;
  /** Hides the row delete button (write permission still controls edit). */
  deletable?: boolean;
  /** Hides the generic "Add" button (use a dedicated create form instead). */
  creatable?: boolean;


}) {
  const qc = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const search = useRouterState({ select: (s) => s.location.search as Record<string, unknown> });
  const focusId = typeof search?.focus === "string" ? (search.focus as string) : null;
  const seg = pathname.replace(/^\/admin\/?/, "").split("/")[0] ?? "";
  const { canWrite, isLoading: rolesLoading } = useCan();
  const segModule = PATH_TO_MODULE[seg];
  const writable = rolesLoading || !segModule ? true : canWrite(segModule);
  const key = ["table", table, select, scopeKey ?? "all"];
  const { data: allRows, isLoading, error, refetch } = useQuery({
    queryKey: key,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let q: any = supabase.from(table as never).select(select).order(orderBy, { ascending: false }).limit(1000);
      if (filter) q = filter(q);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as T[];
    },
  });

  const [query, setQuery] = useState("");
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const activeFilters = Object.entries(filterValues).filter(([, v]) => v && v !== "all");
  const hasToolbar = !!searchText || !!(filters && filters.length);

  const data = (allRows ?? []).filter((row) => {
    if (query && searchText) {
      if (!searchText(row).toLowerCase().includes(query.toLowerCase())) return false;
    }
    for (const [k, v] of activeFilters) {
      const def = filters?.find((f) => f.key === k);
      if (def && !def.match(row, v)) return false;
    }
    return true;
  });
  const filtered = query.length > 0 || activeFilters.length > 0;


  const [open, setOpen] = useState(false);
  const [editRow, setEditRow] = useState<T | null>(null);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});
  useEffect(() => {
    if (!focusId || !data) return;
    const el = rowRefs.current[focusId];
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusId, data]);
  const selectionOn = enableSelection || !!bulkActions;
  const selectedRows = (data ?? []).filter((r) => selected.has(r.id));
  const clearSelection = () => setSelected(new Set());
  const toggleAll = (checked: boolean) => {
    if (!data) return;
    setSelected(checked ? new Set(data.map((r) => r.id)) : new Set());
  };
  const toggleOne = (id: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
  };

  const create = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const { error } = await supabase.from(table as never).insert({ ...payload, ...(createDefaults ?? {}) } as never);
      if (error) throw error;
    },

    onSuccess: () => { qc.invalidateQueries({ queryKey: ["table", table] }); setOpen(false); toast.success("Saved"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const update = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: Record<string, unknown> }) => {
      const { data, error } = await supabase
        .from(table as never)
        .update(payload as never)
        .eq("id", id)
        .select("id");
      if (error) throw error;
      // No rows came back = the record exists but your account may not change it.
      if (!data || (data as unknown[]).length === 0) {
        throw new Error(
          "Nothing was saved — your account doesn't have permission to change this record. Ask a Grow-Link admin, or sign in with an account that owns it.",
        );
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["table", table] }); setEditRow(null); toast.success("Changes saved"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from(table as never).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["table", table] }); toast.success("Deleted"); },
    onError: (e: Error) => toast.error(e.message),
  });

  /** Reads the dialog form into a payload of only the declared fields. */
  const readForm = (form: HTMLFormElement) => {
    const fd = new FormData(form);
    const payload: Record<string, unknown> = {};
    for (const f of fields) {
      const raw = fd.get(f.name);
      if (f.type === "boolean") payload[f.name] = raw === "on";
      else if (f.type === "number") payload[f.name] = raw === "" || raw == null ? null : Number(raw);
      else if (raw === "" || raw == null) payload[f.name] = null;
      else payload[f.name] = raw;
    }
    return payload;
  };

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const payload = readForm(e.currentTarget);
    const errs = validate?.(payload, "create") ?? [];
    setFormErrors(errs);
    if (errs.length) { toast.error(errs[0]); return; }
    create.mutate(payload);
  };

  const onEditSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editRow) return;
    // Strip freeze placeholders ("Hidden", "Student · Room X") so a save can
    // never overwrite a student's real name, student number or SA ID number.
    const payload = stripMaskedStudentFields(readForm(e.currentTarget));
    const errs = validate?.(payload, "edit") ?? [];
    setFormErrors(errs);
    if (errs.length) { toast.error(errs[0]); return; }
    update.mutate({ id: editRow.id, payload });
  };

  /**
   * Inline list of validation errors shown at the top of a dialog form.
   * Rendered via a plain function call (not <Component />): a component defined
   * inside render remounts on every re-render and wipes what the user typed.
   */
  const renderValidationErrors = () =>
    formErrors.length ? (
      <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3">
        <div className="flex items-center gap-2 text-sm font-medium text-destructive">
          <AlertTriangle className="h-4 w-4" /> Please fix the following
        </div>
        <ul className="mt-1 list-disc pl-6 text-sm text-destructive">
          {formErrors.map((m) => <li key={m}>{m}</li>)}
        </ul>
      </div>
    ) : null;


  /** Field inputs, optionally pre-filled from an existing record. Call as a function — see above. */
  const renderFieldInputs = (record?: Record<string, unknown>) => (
    <>
      {fields.map((f) => {
        const current = record ? record[f.name] : undefined;
        const value = current === null || current === undefined ? undefined : current;
        return (
          <div key={f.name}>
            <Label htmlFor={f.name}>{f.label}{f.required && <span className="text-destructive"> *</span>}</Label>
            {f.type === "textarea" ? (
              <Textarea id={f.name} name={f.name} required={f.required} placeholder={f.placeholder}
                defaultValue={(value ?? f.defaultValue) as string} />
            ) : f.type === "boolean" ? (
              <div className="mt-2 flex items-center gap-2">
                <Checkbox id={f.name} name={f.name} defaultChecked={record ? !!value : !!f.defaultValue} />
                <span className="text-sm text-muted-foreground">{f.placeholder ?? "Yes"}</span>
              </div>
            ) : f.type === "select" ? (
              <Select name={f.name} defaultValue={(value ?? f.defaultValue) as string | undefined}>
                <SelectTrigger id={f.name}><SelectValue placeholder={f.placeholder ?? "Select…"} /></SelectTrigger>
                <SelectContent>
                  {f.options?.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id={f.name} name={f.name} type={f.type ?? "text"} step={f.step}
                required={f.required} placeholder={f.placeholder}
                defaultValue={(value ?? f.defaultValue) as string | number | undefined}
              />
            )}
          </div>
        );
      })}
    </>
  );


  return (
    <Card className="overflow-hidden shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <GrowLinkMark size="sm" />
          <div>
            <p className="text-sm font-semibold">{title}</p>
            <p className="text-[11px] font-medium uppercase text-muted-foreground">One campus. Connected.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {exportColumns && exportColumns.length > 0 && (
            <>
              <Button size="sm" variant="outline" disabled={!data || data.length === 0}
                onClick={() => {
                  if (!data) return;
                  downloadCSV(exportFilename ?? table, data, exportColumns);
                  toast.success("CSV downloaded");
                }}>
                <FileSpreadsheet className="mr-1 h-4 w-4" /> CSV
              </Button>
              <Button size="sm" variant="outline" disabled={!data || data.length === 0}
                onClick={async () => {
                  if (!data) return;
                  try {
                    await downloadPDF(exportFilename ?? table, title, data, exportColumns);
                    toast.success("PDF downloaded");
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "PDF export failed");
                  }
                }}>
                <Download className="mr-1 h-4 w-4" /> PDF
              </Button>
            </>
          )}
          {writable && creatable && (
            <Dialog open={open} onOpenChange={(o) => { setOpen(o); setFormErrors([]); }}>
              <DialogTrigger asChild>
                <Button size="sm"><Plus className="mr-1 h-4 w-4" /> Add</Button>
              </DialogTrigger>
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader><DialogTitle>New {title.toLowerCase()}</DialogTitle></DialogHeader>
            <form onSubmit={onSubmit} className="space-y-3">
              {renderValidationErrors()}
              {renderFieldInputs()}
              <DialogFooter>
                <Button type="submit" disabled={create.isPending}>
                  {create.isPending ? "Saving…" : "Save"}
                </Button>
              </DialogFooter>
            </form>
            </DialogContent>
          </Dialog>
          )}
        </div>
      </div>
      {hasToolbar && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/30 px-4 py-2">
          {searchText && (
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder ?? "Search…"}
                className="h-9 pl-8"
                aria-label="Search records"
              />
            </div>
          )}
          {filters?.map((f) => (
            <Select
              key={f.key}
              value={filterValues[f.key] ?? "all"}
              onValueChange={(v) => setFilterValues((p) => ({ ...p, [f.key]: v }))}
            >
              <SelectTrigger className="h-9 w-[170px]" aria-label={f.label}>
                <SelectValue placeholder={f.label} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All {f.label.toLowerCase()}</SelectItem>
                {f.options.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
          {filtered && (
            <Button size="sm" variant="ghost" onClick={() => { setQuery(""); setFilterValues({}); }}>
              <X className="mr-1 h-3.5 w-3.5" /> Clear
            </Button>
          )}
          <span className="ml-auto text-xs text-muted-foreground">
            {data.length} of {allRows?.length ?? 0}
          </span>
        </div>
      )}
      {selectionOn && selectedRows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-primary/5 px-4 py-2">
          <span className="text-xs font-medium text-muted-foreground">
            {selectedRows.length} selected
          </span>
          <Button size="sm" variant="ghost" onClick={clearSelection}>Clear</Button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {bulkActions?.(selectedRows, clearSelection)}
          </div>
        </div>
      )}
      <div className="overflow-x-auto">
        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center text-sm">
            <AlertTriangle className="h-8 w-8 text-destructive" />
            <div>
              <p className="font-medium text-foreground">We couldn't load these records.</p>
              <p className="mt-1 max-w-md text-muted-foreground">
                {error instanceof Error ? error.message : "Unknown error"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                If this mentions permissions, your account may be missing a role for this module.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => refetch()}>Try again</Button>
          </div>
        ) : data.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center text-sm text-muted-foreground">
            <GrowLinkMark size="lg" />
            <div>
              {filtered ? (
                <>
                  <p className="font-medium text-foreground">No records match your filters.</p>
                  <p className="mt-1">
                    {allRows?.length ?? 0} record(s) are loaded — try clearing the search or filters.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-medium text-foreground">No links created yet.</p>
                  <p className="mt-1">Click "Add" to start building this record set.</p>
                </>
              )}
            </div>
          </div>
        ) : (

          <Table>
            <TableHeader>
              <TableRow>
                {selectionOn && (
                  <TableHead className="w-10">
                    <Checkbox
                      checked={data.length > 0 && selected.size === data.length}
                      onCheckedChange={(v) => toggleAll(!!v)}
                      aria-label="Select all"
                    />
                  </TableHead>
                )}
                {columns.map((c) => <TableHead key={c.header}>{c.header}</TableHead>)}
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((row) => (
                <TableRow
                  key={row.id}
                  ref={(el) => { rowRefs.current[row.id] = el; }}
                  className={focusId === row.id ? "bg-primary/10 ring-2 ring-primary/40" : selected.has(row.id) ? "bg-primary/5" : undefined}
                >
                  {selectionOn && (
                    <TableCell>
                      <Checkbox
                        checked={selected.has(row.id)}
                        onCheckedChange={(v) => toggleOne(row.id, !!v)}
                        aria-label="Select row"
                      />
                    </TableCell>
                  )}
                  {columns.map((c) => <TableCell key={c.header}>{c.render(row)}</TableCell>)}
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      {rowActions?.(row)}
                      {writable && (
                        <Button variant="ghost" size="icon" aria-label="Edit record" onClick={() => setEditRow(row)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      {writable && deletable && (
                        <Button variant="ghost" size="icon" onClick={() => {
                          if (confirm("Delete this record?")) del.mutate(row.id);
                        }}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      <Dialog open={!!editRow} onOpenChange={(o) => { if (!o) { setEditRow(null); setFormErrors([]); } }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>Edit {title.toLowerCase()}</DialogTitle></DialogHeader>
          {editRow && (
            <form onSubmit={onEditSubmit} className="space-y-3">
              {renderValidationErrors()}
              {renderFieldInputs(editRow as unknown as Record<string, unknown>)}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditRow(null)}>Cancel</Button>
                <Button type="submit" disabled={update.isPending}>
                  {update.isPending ? "Saving…" : "Save changes"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

// Async select helper for FK fields — loads options from a table
export function useFkOptions(table: string, labelCol: string, valueCol = "id") {
  return useQuery({
    queryKey: ["fk", table, labelCol, valueCol],
    queryFn: async () => {
      const { data, error } = await supabase.from(table as never).select(`${valueCol},${labelCol}` as never).limit(1000);
      if (error) throw error;
      return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
        value: String(r[valueCol]),
        label: String(r[labelCol] ?? r[valueCol]),
      }));
    },
  });
}
