import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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

import { AlertTriangle, PencilRuler } from "lucide-react";
import { toast } from "sonner";
import { validateAccommodation } from "@/lib/accommodation-validation";

type AnyRow = { id: string; name: string } & Record<string, unknown>;

/** Editable fields exposed in the bulk editor. */
const FIELDS: ReadonlyArray<{ name: string; label: string; placeholder: string; type?: string }> = [
  { name: "contact_email", label: "Sign-in email", placeholder: "manager@residence.co.za" },
  { name: "contact_phone", label: "Cell number", placeholder: "0821234567" },
  { name: "owner_company", label: "Owner / operator", placeholder: "Company name" },
  { name: "address", label: "Address", placeholder: "Street, suburb, town" },
  { name: "distance_from_campus_km", label: "Distance (km)", placeholder: "1.5", type: "number" },
];

type FieldName = (typeof FIELDS)[number]["name"];

const val = (row: AnyRow, key: string) => {
  const v = row[key];
  return v === null || v === undefined ? "" : String(v);
};

/**
 * Bulk editor for filling in missing contact and location details on several
 * accommodations at once. Each row keeps its own values; the top "apply to all"
 * panel fills every selected record (optionally only the blank ones).
 */
export function BulkEditAccommodationsDialog({
  selected,
  clear,
  campusOptions,
}: {
  selected: AnyRow[];
  clear: () => void;
  campusOptions: Array<{ value: string; label: string }>;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  /** "blank" = only fill empty cells, "overwrite" = replace every selected value. */
  const [applyMode, setApplyMode] = useState<"blank" | "overwrite">("blank");
  const fillOnlyBlank = applyMode === "blank";
  const [errors, setErrors] = useState<string[]>([]);

  const reset = () => {
    setDrafts({});
    setErrors([]);
  };

  const current = (row: AnyRow, key: string) => drafts[row.id]?.[key] ?? val(row, key);

  const setField = (id: string, key: string, value: string) =>
    setDrafts((d) => ({ ...d, [id]: { ...(d[id] ?? {}), [key]: value } }));

  const applyToAll = (key: string, value: string) => {
    setDrafts((d) => {
      const next = { ...d };
      for (const row of selected) {
        const existing = next[row.id]?.[key] ?? val(row, key);
        if (fillOnlyBlank && existing.trim() !== "") continue;
        next[row.id] = { ...(next[row.id] ?? {}), [key]: value };
      }
      return next;
    });
  };

  /** Rows with at least one changed value, mapped to their update payload. */
  const changes = useMemo(() => {
    return selected
      .map((row) => {
        const draft = drafts[row.id] ?? {};
        const payload: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(draft)) {
          const trimmed = value.trim();
          const before = val(row, key);
          if (trimmed === before) continue;
          if (key === "distance_from_campus_km")
            payload[key] = trimmed === "" ? null : Number(trimmed);
          else payload[key] = trimmed === "" ? null : trimmed;
        }
        return { row, payload };
      })
      .filter((c) => Object.keys(c.payload).length > 0);
  }, [selected, drafts]);

  const save = useMutation({
    mutationFn: async () => {
      for (const { row, payload } of changes) {
        const { error } = await supabase
          .from("accommodations")
          .update(payload as never)
          .eq("id", row.id);
        if (error) throw new Error(`${row.name}: ${error.message}`);
      }
      return changes.length;
    },
    onSuccess: (n) => {
      qc.invalidateQueries({ queryKey: ["table", "accommodations"] });
      toast.success(`Updated ${n} residence${n === 1 ? "" : "s"}`);
      setOpen(false);
      reset();
      clear();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = () => {
    if (!changes.length) {
      toast.info("No changes to save");
      return;
    }
    const found: string[] = [];
    for (const { row, payload } of changes) {
      const merged = { ...row, ...payload } as Record<string, unknown>;
      for (const msg of validateAccommodation(merged)) found.push(`${row.name}: ${msg}`);
    }
    setErrors(found);
    if (found.length) {
      toast.error(found[0]);
      return;
    }
    save.mutate();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <PencilRuler className="mr-1 h-4 w-4" /> Bulk edit
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[88vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Bulk edit {selected.length} residence{selected.length === 1 ? "" : "s"}
          </DialogTitle>
          <DialogDescription>
            Fill in missing contact and location data. Values are validated per record before
            saving.
          </DialogDescription>
        </DialogHeader>

        {errors.length > 0 && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3">
            <div className="flex items-center gap-2 text-sm font-medium text-destructive">
              <AlertTriangle className="h-4 w-4" /> Fix these before saving
            </div>
            <ul className="mt-1 list-disc pl-6 text-sm text-destructive">
              {errors.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="rounded-md border p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium">Apply to all selected</span>
            <div className="flex items-center gap-1 rounded-md border p-0.5">
              <Button
                type="button"
                size="sm"
                variant={applyMode === "blank" ? "secondary" : "ghost"}
                className="h-7 text-xs"
                onClick={() => setApplyMode("blank")}
              >
                Only fill blanks
              </Button>
              <Button
                type="button"
                size="sm"
                variant={applyMode === "overwrite" ? "secondary" : "ghost"}
                className="h-7 text-xs"
                onClick={() => setApplyMode("overwrite")}
              >
                Overwrite existing
              </Button>
            </div>
          </div>
          {applyMode === "overwrite" && (
            <p className="mb-2 flex items-center gap-2 text-xs text-warning dark:text-warning">
              <AlertTriangle className="h-3.5 w-3.5" />
              Values you apply will replace existing data on all {selected.length} selected
              residences.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <Label className="text-xs">Campus</Label>
              <Select onValueChange={(v) => applyToAll("campus_id", v)}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Set campus…" />
                </SelectTrigger>
                <SelectContent>
                  {campusOptions.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {FIELDS.filter((f) => f.name !== "address").map((f) => (
              <ApplyAllField
                key={f.name}
                label={f.label}
                placeholder={f.placeholder}
                type={f.type}
                onApply={(v) => applyToAll(f.name, v)}
              />
            ))}
            <div className="sm:col-span-2 lg:col-span-3">
              <ApplyAllField
                label="Address"
                placeholder="Street, suburb, town"
                multiline
                onApply={(v) => applyToAll("address", v)}
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-[160px]">Residence</TableHead>
                <TableHead className="min-w-[170px]">Campus</TableHead>
                {FIELDS.map((f) => (
                  <TableHead key={f.name} className="min-w-[170px]">
                    {f.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {selected.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">{row.name}</TableCell>
                  <TableCell>
                    <Select
                      value={current(row, "campus_id") || undefined}
                      onValueChange={(v) => setField(row.id, "campus_id", v)}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue placeholder="Select campus…" />
                      </SelectTrigger>
                      <SelectContent>
                        {campusOptions.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  {FIELDS.map((f) => (
                    <TableCell key={f.name}>
                      <Input
                        className="h-9"
                        type={f.type ?? "text"}
                        step={f.type === "number" ? "0.1" : undefined}
                        placeholder={f.placeholder}
                        value={current(row, f.name)}
                        onChange={(e) => setField(row.id, f.name as FieldName, e.target.value)}
                      />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <span className="text-sm text-muted-foreground self-center">
            {changes.length} record{changes.length === 1 ? "" : "s"} changed
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setOpen(false);
                reset();
              }}
            >
              Cancel
            </Button>
            <Button onClick={submit} disabled={save.isPending || changes.length === 0}>
              {save.isPending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One "apply to all" input with its own local buffer and Apply button. */
function ApplyAllField({
  label,
  placeholder,
  type,
  multiline,
  onApply,
}: {
  label: string;
  placeholder?: string;
  type?: string;
  multiline?: boolean;
  onApply: (value: string) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <div className="flex gap-2">
        {multiline ? (
          <Textarea
            rows={2}
            placeholder={placeholder}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        ) : (
          <Input
            className="h-9"
            type={type ?? "text"}
            step={type === "number" ? "0.1" : undefined}
            placeholder={placeholder}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        )}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="h-9"
          disabled={value.trim() === ""}
          onClick={() => onApply(value.trim())}
        >
          Apply
        </Button>
      </div>
    </div>
  );
}
