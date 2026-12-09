import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useCan } from "@/lib/rbac";
import {
  additionCode,
  checklistRights,
  STANDARD_CERTIFICATES_SUMMARY,
} from "@/lib/accreditation-standard";
import { ANSWER_TYPES, type AnswerType } from "@/lib/accreditation-ratios";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type ChecklistRequirement = {
  id: string;
  category: string;
  code: string;
  title: string;
  description: string | null;
  requires_document: boolean;
  is_mandatory: boolean;
  active: boolean;
  sort_order: number;
  university_id: string | null;
  standard_code: string | null;
  answer_type: AnswerType;
  ratio_students_per_unit: number | null;
  min_value: number | null;
  unit_label: string | null;
};

const COLS =
  "id, category, code, title, description, requires_document, is_mandatory, active, sort_order, university_id, standard_code, answer_type, ratio_students_per_unit, min_value, unit_label";

/**
 * Standard accreditation checklist plus one university's own additions.
 * `universityId = null` manages the standard checklist (super admin only).
 */
export function AccreditationChecklistManager({
  universityId,
  universityName,
  universityShortCode,
}: {
  universityId: string | null;
  universityName?: string;
  universityShortCode?: string | null;
}) {
  const qc = useQueryClient();
  const { isSuper, roles } = useCan();
  const isUniStaff = roles.includes("university_staff") || roles.includes("campus_admin");
  const viewer = {
    isSuperAdmin: isSuper,
    manageableUniversityIds: universityId && isUniStaff ? [universityId] : [],
  };
  const key = ["accreditation_checklist_manager", universityId ?? "standard"];
  const [editing, setEditing] = useState<Partial<ChecklistRequirement> | null>(null);

  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      let req = supabase.from("accreditation_requirements").select(COLS);
      req = universityId
        ? req.or(`university_id.is.null,university_id.eq.${universityId}`)
        : req.is("university_id", null);
      const { data, error } = await req.order("sort_order");
      if (error) throw error;
      return (data ?? []) as unknown as ChecklistRequirement[];
    },
  });

  const all = useMemo(() => q.data ?? [], [q.data]);
  const standard = all.filter((r) => r.university_id === null && r.active);
  const additions = all.filter((r) => r.university_id !== null);
  const categories = useMemo(() => [...new Set(all.map((r) => r.category))].sort(), [all]);
  const canAdd = universityId
    ? viewer.isSuperAdmin || viewer.manageableUniversityIds.includes(universityId)
    : isSuper;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["accreditation_checklist_manager"] });
    qc.invalidateQueries({ queryKey: ["accreditation_requirements"] });
  };

  const save = useMutation({
    mutationFn: async (row: Partial<ChecklistRequirement>) => {
      const patch = {
        category: (row.category ?? "").trim(),
        title: (row.title ?? "").trim(),
        description: row.description?.trim() || null,
        requires_document: !!row.requires_document,
        is_mandatory: !!row.is_mandatory,
        answer_type: row.standard_code ? "status" : (row.answer_type ?? "status"),
        ratio_students_per_unit:
          row.answer_type === "ratio" ? Number(row.ratio_students_per_unit) || null : null,
        min_value:
          row.answer_type === "minimum" || row.answer_type === "wifi_points"
            ? Number(row.min_value) || null
            : null,
        unit_label:
          row.answer_type === "wifi_points"
            ? "Mbps"
            : row.answer_type === "ratio" || row.answer_type === "minimum"
              ? row.unit_label?.trim() || null
              : null,
      };
      if (!patch.category || !patch.title) throw new Error("Add a section and a title.");
      if (
        patch.answer_type === "ratio" &&
        !(patch.ratio_students_per_unit && patch.ratio_students_per_unit > 0)
      ) {
        throw new Error("Enter how many students may share one unit (e.g. 5).");
      }
      if (patch.answer_type === "minimum" && !(patch.min_value && patch.min_value > 0)) {
        throw new Error("Enter the minimum value (e.g. 14).");
      }
      if (patch.answer_type === "wifi_points" && !(patch.min_value && patch.min_value > 0)) {
        throw new Error("Enter the minimum download speed in Mbps (e.g. 10).");
      }
      if (row.id) {
        const { error } = await supabase
          .from("accreditation_requirements")
          .update(patch as never)
          .eq("id", row.id);
        if (error) throw error;
      } else {
        const nextSort = (all.reduce((n, r) => Math.max(n, r.sort_order), 0) || 0) + 10;
        const { error } = await supabase.from("accreditation_requirements").insert({
          ...patch,
          university_id: universityId,
          sort_order: nextSort,
          code: additionCode(
            universityId ? (universityShortCode ?? universityName ?? null) : "STD",
            Date.now(),
          ),
        } as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      invalidate();
      setEditing(null);
      toast.success("Checklist saved — open accreditations now include it");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setActive = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { error } = await supabase
        .from("accreditation_requirements")
        .update({ active } as never)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("accreditation_requirements").delete().eq("id", id);
      if (!error) return "deleted" as const;
      // Already scored on an accreditation: keep the history, switch it off for new ones.
      const off = await supabase
        .from("accreditation_requirements")
        .update({ active: false } as never)
        .eq("id", id);
      if (off.error) throw off.error;
      return "switched_off" as const;
    },
    onSuccess: (r) => {
      invalidate();
      toast.success(
        r === "deleted"
          ? "Item removed"
          : "Item switched off — it was already used, so past results keep it",
      );
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.isLoading) return <Skeleton className="h-64 w-full" />;

  const renderRows = (rows: ChecklistRequirement[], showToggle: boolean) => {
    const grouped = rows.reduce<Record<string, ChecklistRequirement[]>>((acc, r) => {
      (acc[r.category] ||= []).push(r);
      return acc;
    }, {});
    return Object.entries(grouped).map(([cat, group]) => (
      <div key={cat} className="border-t border-border first:border-t-0">
        <p className="bg-muted/40 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {cat}
        </p>
        <ul className="divide-y divide-border">
          {group.map((r) => {
            const rights = checklistRights(r, viewer);
            return (
              <li
                key={r.id}
                className="flex flex-wrap items-start justify-between gap-2 px-4 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm font-medium ${r.active ? "" : "text-muted-foreground line-through"}`}
                  >
                    {r.title}
                  </p>
                  {r.description && (
                    <p className="text-xs text-muted-foreground">{r.description}</p>
                  )}
                  <div className="mt-1 flex flex-wrap gap-1">
                    {r.standard_code && (
                      <Badge variant="secondary" className="text-[10px]">
                        <Lock className="mr-0.5 h-3 w-3" />
                        Standard certificate
                      </Badge>
                    )}
                    {r.is_mandatory && (
                      <Badge variant="destructive" className="text-[10px]">
                        Mandatory
                      </Badge>
                    )}
                    {r.requires_document && (
                      <Badge variant="outline" className="text-[10px]">
                        Document required
                      </Badge>
                    )}
                    {r.answer_type === "yes_no" && (
                      <Badge variant="outline" className="text-[10px]">
                        Yes / No
                      </Badge>
                    )}
                    {r.answer_type === "ratio" && r.ratio_students_per_unit && (
                      <Badge variant="outline" className="text-[10px]">
                        Ratio 1 : {Number(r.ratio_students_per_unit)} students
                      </Badge>
                    )}
                    {r.answer_type === "wifi_points" && r.min_value && (
                      <Badge variant="outline" className="text-[10px]">
                        Wi-Fi at 4 points · min {Number(r.min_value)} Mbps
                      </Badge>
                    )}
                    {r.answer_type === "minimum" && r.min_value && (
                      <Badge variant="outline" className="text-[10px]">
                        Minimum {Number(r.min_value)} {r.unit_label ?? ""}
                      </Badge>
                    )}
                    {!r.active && (
                      <Badge variant="outline" className="text-[10px]">
                        Switched off
                      </Badge>
                    )}
                  </div>
                </div>
                {rights.edit && (
                  <div className="flex items-center gap-1">
                    {showToggle && rights.remove && (
                      <Switch
                        aria-label={`Use ${r.title}`}
                        checked={r.active}
                        onCheckedChange={(v) => setActive.mutate({ id: r.id, active: !!v })}
                      />
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Edit ${r.title}`}
                      onClick={() => setEditing(r)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    {rights.remove && (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Remove ${r.title}`}
                        onClick={() => {
                          if (confirm(`Remove "${r.title}" from the checklist?`))
                            remove.mutate(r.id);
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    ));
  };

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div>
            <p className="text-sm font-semibold">Standard checklist · every university</p>
            <p className="text-xs text-muted-foreground">
              {standard.length} items. {STANDARD_CERTIFICATES_SUMMARY} are always mandatory and need
              a photo or document.
            </p>
          </div>
          {!universityId && canAdd && (
            <Button
              size="sm"
              onClick={() => setEditing({ requires_document: false, is_mandatory: false })}
            >
              <Plus className="mr-1 h-4 w-4" />
              Add standard item
            </Button>
          )}
        </div>
        {renderRows(universityId ? standard : all, !universityId)}
      </Card>

      {universityId && (
        <Card className="overflow-hidden shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div>
              <p className="text-sm font-semibold">{universityName ?? "University"} additions</p>
              <p className="text-xs text-muted-foreground">
                Extra items only for residences that serve {universityName ?? "this university"}.
                They are added to every open accreditation for those residences.
              </p>
            </div>
            {canAdd && (
              <Button
                size="sm"
                onClick={() => setEditing({ requires_document: true, is_mandatory: false })}
              >
                <Plus className="mr-1 h-4 w-4" />
                Add university item
              </Button>
            )}
          </div>
          {additions.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              No additions yet — residences use the standard checklist only.
            </p>
          ) : (
            renderRows(additions, true)
          )}
        </Card>
      )}

      <Dialog
        open={!!editing}
        onOpenChange={(v) => {
          if (!v) setEditing(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing?.id
                ? "Edit checklist item"
                : universityId
                  ? `Add ${universityName ?? "university"} item`
                  : "Add standard item"}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate(editing);
              }}
            >
              <div>
                <Label htmlFor="cl-cat">Section *</Label>
                <Input
                  id="cl-cat"
                  list="cl-cats"
                  value={editing.category ?? ""}
                  placeholder="e.g. Safety"
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                />
                <datalist id="cl-cats">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div>
                <Label htmlFor="cl-title">Item *</Label>
                <Input
                  id="cl-title"
                  value={editing.title ?? ""}
                  placeholder="e.g. PSIRA-registered security guard"
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="cl-desc">Notes for the inspector</Label>
                <Textarea
                  id="cl-desc"
                  rows={2}
                  value={editing.description ?? ""}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                />
              </div>
              {!editing.standard_code && (
                <div>
                  <Label>How is it answered?</Label>
                  <Select
                    value={editing.answer_type ?? "status"}
                    onValueChange={(v) => setEditing({ ...editing, answer_type: v as AnswerType })}
                  >
                    <SelectTrigger className="mt-1" aria-label="How is it answered?">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ANSWER_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {ANSWER_TYPES.find((t) => t.value === (editing.answer_type ?? "status"))?.hint}
                  </p>
                </div>
              )}
              {editing.answer_type === "ratio" && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label htmlFor="cl-ratio">Students per unit *</Label>
                    <Input
                      id="cl-ratio"
                      type="number"
                      min={1}
                      value={editing.ratio_students_per_unit ?? ""}
                      placeholder="e.g. 5"
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          ratio_students_per_unit:
                            e.target.value === "" ? null : Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor="cl-unit">Unit name</Label>
                    <Input
                      id="cl-unit"
                      value={editing.unit_label ?? ""}
                      placeholder="e.g. shower"
                      onChange={(e) => setEditing({ ...editing, unit_label: e.target.value })}
                    />
                  </div>
                </div>
              )}
              {editing.answer_type === "minimum" && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label htmlFor="cl-min">Minimum *</Label>
                    <Input
                      id="cl-min"
                      type="number"
                      min={0}
                      step="0.1"
                      value={editing.min_value ?? ""}
                      placeholder="e.g. 14"
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          min_value: e.target.value === "" ? null : Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor="cl-unit2">Unit</Label>
                    <Input
                      id="cl-unit2"
                      value={editing.unit_label ?? ""}
                      placeholder="e.g. m²"
                      onChange={(e) => setEditing({ ...editing, unit_label: e.target.value })}
                    />
                  </div>
                </div>
              )}
              {editing.answer_type === "wifi_points" && (
                <div>
                  <Label htmlFor="cl-wifi-min">Minimum download at every point (Mbps) *</Label>
                  <Input
                    id="cl-wifi-min"
                    type="number"
                    min={0}
                    step="0.1"
                    className="w-40"
                    value={editing.min_value ?? ""}
                    placeholder="e.g. 10"
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        min_value: e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </div>
              )}
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={!!editing.requires_document}
                  disabled={!!editing.is_mandatory}
                  onCheckedChange={(v) => setEditing({ ...editing, requires_document: !!v })}
                />
                Needs a photo or document
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={!!editing.is_mandatory}
                  disabled={!!editing.standard_code}
                  onCheckedChange={(v) =>
                    setEditing({
                      ...editing,
                      is_mandatory: !!v,
                      requires_document: v ? true : editing.requires_document,
                    })
                  }
                />
                Mandatory — a residence can't be accredited without it
              </label>
              {editing.standard_code && (
                <p className="text-xs text-muted-foreground">
                  This is a standard certificate: it always stays mandatory and can't be removed.
                </p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={save.isPending}>
                  {save.isPending ? "Saving…" : "Save"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
