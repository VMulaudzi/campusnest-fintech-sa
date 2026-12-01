import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SlidersHorizontal, Trash2 } from "lucide-react";
import { DEFAULT_REPORT_BRANDING, loadReportBranding, normalizeBranding, saveReportBranding, type ReportBranding } from "@/lib/report-branding";
import { toast } from "sonner";

export type ExportSelection = {
  kpis: string[];
  stages: string[];
  columns: string[];
  branding?: ReportBranding;
};

export type ExportTemplate = { name: string; selection: ExportSelection };

type Field = { id: string; label: string };

const NEW_TEMPLATE = "__new__";

export const TEMPLATE_STORAGE_PREFIX = "growlink.export-templates.";

function storageKey(scope: string) {
  return `${TEMPLATE_STORAGE_PREFIX}${scope}`;
}

export function loadTemplates(scope: string): ExportTemplate[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(scope));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as ExportTemplate[]) : [];
  } catch {
    return [];
  }
}

export function saveTemplates(scope: string, templates: ExportTemplate[]) {
  if (typeof window === "undefined") return;
  if (templates.length === 0) window.localStorage.removeItem(storageKey(scope));
  else window.localStorage.setItem(storageKey(scope), JSON.stringify(templates));
}

/** All scopes that currently have saved export templates. */
export function listTemplateScopes(): string[] {
  if (typeof window === "undefined") return [];
  const scopes: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key?.startsWith(TEMPLATE_STORAGE_PREFIX)) scopes.push(key.slice(TEMPLATE_STORAGE_PREFIX.length));
  }
  return scopes.sort();
}


function FieldGroup({
  title,
  description,
  fields,
  selected,
  onChange,
}: {
  title: string;
  description: string;
  fields: Field[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const allOn = selected.length === fields.length;
  const toggle = (id: string, on: boolean) =>
    onChange(on ? [...selected, id] : selected.filter((s) => s !== id));

  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-medium">{title}</h4>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onChange(allOn ? [] : fields.map((f) => f.id))}
        >
          {allOn ? "Clear all" : "Select all"}
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {fields.map((f) => {
          const id = `${title}-${f.id}`;
          return (
            <div key={f.id} className="flex items-center gap-2 rounded-md border p-2">
              <Checkbox
                id={id}
                checked={selected.includes(f.id)}
                onCheckedChange={(v) => toggle(f.id, v === true)}
              />
              <Label htmlFor={id} className="cursor-pointer text-sm font-normal">
                {f.label}
              </Label>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function BrandingFields({
  value,
  onChange,
}: {
  value: ReportBranding;
  onChange: (next: ReportBranding) => void;
}) {
  const set = <K extends keyof ReportBranding>(key: K, v: ReportBranding[K]) =>
    onChange({ ...value, [key]: v });

  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-medium">PDF branding</h4>
          <p className="text-xs text-muted-foreground">
            Logo, accent colour, watermark and footer applied to exported PDF reports.
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(DEFAULT_REPORT_BRANDING)}>
          Reset
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label className="text-xs" htmlFor="brand-name">Report brand name</Label>
          <Input id="brand-name" value={value.brandName} onChange={(e) => set("brandName", e.target.value)} />
        </div>
        <div>
          <Label className="text-xs" htmlFor="brand-tagline">Tagline</Label>
          <Input id="brand-tagline" value={value.brandTagline} onChange={(e) => set("brandTagline", e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <Label className="text-xs" htmlFor="brand-logo">Logo image URL</Label>
          <Input
            id="brand-logo"
            placeholder="https://…/logo.png"
            value={value.logoUrl}
            onChange={(e) => set("logoUrl", e.target.value)}
          />
          <p className="mt-1 text-xs text-muted-foreground">Public PNG or JPG URL. Leave blank for text-only header.</p>
        </div>
        <div>
          <Label className="text-xs" htmlFor="brand-color">Accent colour</Label>
          <div className="flex items-center gap-2">
            <Input
              id="brand-color"
              type="color"
              className="h-9 w-14 p-1"
              value={value.brandColor}
              onChange={(e) => set("brandColor", e.target.value)}
            />
            <Input value={value.brandColor} onChange={(e) => set("brandColor", e.target.value)} />
          </div>
        </div>
        <div>
          <Label className="text-xs" htmlFor="brand-watermark">Watermark text</Label>
          <Input
            id="brand-watermark"
            placeholder="e.g. CONFIDENTIAL"
            value={value.watermarkText}
            onChange={(e) => set("watermarkText", e.target.value)}
          />
        </div>
        <div>
          <Label className="text-xs" htmlFor="brand-opacity">
            Watermark opacity ({Math.round(value.watermarkOpacity * 100)}%)
          </Label>
          <Input
            id="brand-opacity"
            type="range"
            min={2}
            max={30}
            step={1}
            value={Math.round(value.watermarkOpacity * 100)}
            onChange={(e) => set("watermarkOpacity", Number(e.target.value) / 100)}
          />
        </div>
        <div>
          <Label className="text-xs" htmlFor="brand-footer">Footer text</Label>
          <Input id="brand-footer" value={value.footerText} onChange={(e) => set("footerText", e.target.value)} />
        </div>
        <div className="flex items-center gap-2 rounded-md border p-2 sm:col-span-2">
          <Checkbox
            id="brand-pages"
            checked={value.showPageNumbers}
            onCheckedChange={(v) => set("showPageNumbers", v === true)}
          />
          <Label htmlFor="brand-pages" className="cursor-pointer text-sm font-normal">
            Show “Page X of Y” in the footer
          </Label>
        </div>
      </div>
    </section>
  );
}

export function ExportTemplateDialog({
  scope,
  kpiFields,
  stageFields,
  columnFields,
  selection,
  onSelectionChange,
}: {
  scope: string;
  kpiFields: Field[];
  stageFields: Field[];
  columnFields: Field[];
  selection: ExportSelection;
  onSelectionChange: (next: ExportSelection) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ExportSelection>(selection);
  const [templates, setTemplates] = useState<ExportTemplate[]>([]);
  const [active, setActive] = useState<string>(NEW_TEMPLATE);
  const [name, setName] = useState("");

  useEffect(() => {
    if (open) {
      setDraft({ ...selection, branding: normalizeBranding(selection.branding ?? loadReportBranding()) });
      setTemplates(loadTemplates(scope));
    }
  }, [open, scope, selection]);

  const summary = useMemo(
    () => `${draft.columns.length}/${columnFields.length} columns`,
    [draft.columns.length, columnFields.length],
  );

  const applyTemplate = (value: string) => {
    setActive(value);
    if (value === NEW_TEMPLATE) {
      setName("");
      return;
    }
    const t = templates.find((x) => x.name === value);
    if (t) {
      setDraft(t.selection);
      setName(t.name);
    }
  };

  const handleSaveTemplate = () => {
    const trimmed = name.trim();
    if (!trimmed) return toast.error("Give the template a name first.");
    const next = [...templates.filter((t) => t.name !== trimmed), { name: trimmed, selection: draft }].sort(
      (a, b) => a.name.localeCompare(b.name),
    );
    setTemplates(next);
    saveTemplates(scope, next);
    setActive(trimmed);
    toast.success(`Template “${trimmed}” saved`);
  };

  const handleDeleteTemplate = () => {
    if (active === NEW_TEMPLATE) return;
    const next = templates.filter((t) => t.name !== active);
    setTemplates(next);
    saveTemplates(scope, next);
    setActive(NEW_TEMPLATE);
    setName("");
    toast.success("Template deleted");
  };

  const handleApply = () => {
    if (!draft.columns.length) return toast.error("Select at least one table column.");
    const branding = normalizeBranding(draft.branding);
    saveReportBranding(branding);
    onSelectionChange({ ...draft, branding });
    setOpen(false);
    toast.success("Export template applied");
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <SlidersHorizontal className="mr-2 h-4 w-4" /> Export template
        <span className="ml-2 hidden text-xs text-muted-foreground sm:inline">({summary})</span>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Export template</DialogTitle>
            <DialogDescription>
              Choose which KPIs, funnel stages and table columns appear in the CSV and PDF exports. Save
              combinations as reusable templates.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[200px] flex-1">
              <Label className="text-xs">Saved templates</Label>
              <Select value={active} onValueChange={applyTemplate}>
                <SelectTrigger><SelectValue placeholder="New template" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NEW_TEMPLATE}>New template…</SelectItem>
                  {templates.map((t) => (
                    <SelectItem key={t.name} value={t.name}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {active !== NEW_TEMPLATE && (
              <Button variant="ghost" size="icon" aria-label="Delete template" onClick={handleDeleteTemplate}>
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>

          <Separator />

          <div className="space-y-5">
            <FieldGroup
              title="KPI cards"
              description="Summary tiles printed at the top of the PDF."
              fields={kpiFields}
              selected={draft.kpis}
              onChange={(kpis) => setDraft((d) => ({ ...d, kpis }))}
            />
            <FieldGroup
              title="Funnel stages"
              description="Conversion stages drawn in the PDF funnel. Leave empty to omit the funnel."
              fields={stageFields}
              selected={draft.stages}
              onChange={(stages) => setDraft((d) => ({ ...d, stages }))}
            />
            <FieldGroup
              title="Table columns"
              description="Columns included in both the CSV and the PDF table."
              fields={columnFields}
              selected={draft.columns}
              onChange={(columns) => setDraft((d) => ({ ...d, columns }))}
            />
          </div>

          <Separator />

          <BrandingFields
            value={normalizeBranding(draft.branding)}
            onChange={(branding) => setDraft((d) => ({ ...d, branding }))}
          />

          <Separator />

          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[200px] flex-1">
              <Label className="text-xs" htmlFor="template-name">Save this selection as</Label>
              <Input
                id="template-name"
                placeholder="e.g. Board pack"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <Button variant="secondary" onClick={handleSaveTemplate}>Save template</Button>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={handleApply}>Apply to exports</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
