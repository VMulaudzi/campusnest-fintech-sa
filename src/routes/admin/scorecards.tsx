import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { RequireModule, IfCan } from "@/components/require-module";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Plus, Trash2, Check, ChevronsUpDown, Lock } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AccreditationChecklistManager } from "@/components/accreditation-checklist-manager";
import { STANDARD_CERTIFICATES_SUMMARY } from "@/lib/accreditation-standard";
import { DEFAULT_AREA_WEIGHT, type AreaWeight } from "@/lib/accreditation-scoring";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/scorecards")({
  head: () => ({ meta: [{ title: "Scoring rubric — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: () => (
    <RequireModule module="scorecards"><Page /></RequireModule>
  ),
});

type Scorecard = {
  id: string; name: string; version: string; description: string | null;
  pass_threshold: number; conditional_threshold: number; is_active: boolean;
  university_id: string | null;
};
type University = { id: string; name: string; short_code: string | null };
function UniversityFilterCombobox({
  value,
  onChange,
  universities,
  "aria-labelledby": ariaLabelledBy,
}: {
  value: string;
  onChange: (v: string) => void;
  universities: University[];
  "aria-labelledby"?: string;
}) {
  const [open, setOpen] = useState(false);
  const selectedLabel = useMemo(() => {
    if (value === "__all__") return "All universities";
    if (value === "__shared__") return "Shared (all universities)";
    const u = universities.find((x) => x.id === value);
    return u?.name ?? "Filter by university";
  }, [value, universities]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          type="button"
          aria-expanded={open}
          aria-label="Filter scorecards by university"
          aria-labelledby={ariaLabelledBy}
          aria-controls="uni-filter-list"
          className="w-[220px] justify-between"
        >
          <span className="truncate">{selectedLabel}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent id="uni-filter-list" className="w-[220px] p-0">
        <Command>
          <CommandInput placeholder="Search university…" aria-label="Search university" />
          <CommandList>
            <CommandEmpty>No university found.</CommandEmpty>
            <CommandGroup>
              <CommandItem
                value="__all__ all universities"
                onSelect={() => { onChange("__all__"); setOpen(false); }}
              >
                <Check className={cn("mr-2 h-4 w-4", value === "__all__" ? "opacity-100" : "opacity-0")} aria-hidden="true" />
                All universities
              </CommandItem>
              <CommandItem
                value="__shared__ shared all universities"
                onSelect={() => { onChange("__shared__"); setOpen(false); }}
              >
                <Check className={cn("mr-2 h-4 w-4", value === "__shared__" ? "opacity-100" : "opacity-0")} aria-hidden="true" />
                Shared (all universities)
              </CommandItem>
              {universities.map((u) => (
                <CommandItem
                  key={u.id}
                  value={`${u.id} ${u.name} ${u.short_code ?? ""}`}
                  onSelect={() => { onChange(u.id); setOpen(false); }}
                >
                  <Check className={cn("mr-2 h-4 w-4", value === u.id ? "opacity-100" : "opacity-0")} aria-hidden="true" />
                  <span className="truncate">{u.name}</span>
                  {u.short_code && <span className="ml-1 shrink-0 text-muted-foreground">({u.short_code})</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function Page() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [universityFilter, setUniversityFilter] = useState<string>("__all__");


  const scQ = useQuery({
    queryKey: ["scorecards_all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_scorecards").select("*")
        .order("is_active", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Scorecard[];
    },
  });

  const uniQ = useQuery({
    queryKey: ["universities_all_for_scorecards"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("universities").select("id, name, short_code").order("name");
      if (error) throw error;
      return (data ?? []) as University[];
    },
  });

  const scorecards = scQ.data ?? [];
  const universities = uniQ.data ?? [];
  const uniMap = new Map(universities.map((u) => [u.id, u]));

  const filteredScorecards = scorecards.filter((s) => {
    if (universityFilter === "__all__") return true;
    if (universityFilter === "__shared__") return s.university_id === null;
    return s.university_id === universityFilter;
  });

  useEffect(() => {
    if (scQ.isLoading || filteredScorecards.length === 0) return;
    if (!filteredScorecards.find((s) => s.id === selectedId)) {
      setSelectedId(filteredScorecards[0].id);
    }
  }, [filteredScorecards, selectedId, scQ.isLoading]);

  const active = filteredScorecards.find((s) => s.id === selectedId) ?? null;


  const createSc = useMutation({
    mutationFn: async (row: Partial<Scorecard>) => {
      const { data, error } = await supabase.from("accreditation_scorecards")
        .insert(row as never).select("id").single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ["scorecards_all"] });
      setSelectedId(id);
      toast.success("Scorecard created");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const copySc = useMutation({
    mutationFn: async (p: { sourceId: string; name: string; version: string; universityId: string | null }) => {
      const { data, error } = await supabase.rpc("copy_accreditation_scorecard", {
        _source_id: p.sourceId, _name: p.name, _version: p.version, _university_id: p.universityId as string,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ["scorecards_all"] });
      setSelectedId(id);
      toast.success("Scorecard created — set its pass marks, then switch it on");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const standardSc = scorecards.find((s) => s.university_id === null && s.is_active) ?? null;
  const [checklistScope, setChecklistScope] = useState<string>("__standard__");
  const scopeUni = universities.find((u) => u.id === checklistScope) ?? null;

  return (
    <div>
      <PageHeader
        title="Scoring rubric"
        description="Pass marks per scorecard and the weight of each checklist area. Scores are calculated from the inspection checklist."
        actions={
          <IfCan module="scorecards" action="write">
            <NewScorecardDialog universities={universities} standard={standardSc}
              onCreate={(row) => createSc.mutate(row)}
              onCopy={(p) => copySc.mutate(p)}
              pending={createSc.isPending || copySc.isPending} />
          </IfCan>
        }
      />

      <Tabs defaultValue="scorecards">
      <TabsList className="mb-4">
        <TabsTrigger value="scorecards">Scorecards</TabsTrigger>
        <TabsTrigger value="checklist">Inspection checklist</TabsTrigger>
      </TabsList>
      <TabsContent value="checklist" className="space-y-4">
        <Card className="p-4 text-sm text-muted-foreground shadow-soft">
          The <span className="font-medium text-foreground">standard checklist</span> applies to every university. Each university can add its own items,
          which appear only on accreditations of residences that serve it. Locked as mandatory everywhere: {STANDARD_CERTIFICATES_SUMMARY}.
        </Card>
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">Checklist</Label>
          <Select value={checklistScope} onValueChange={setChecklistScope}>
            <SelectTrigger className="w-full sm:w-[320px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__standard__">Standard checklist (all universities)</SelectItem>
              {universities.map((u) => <SelectItem key={u.id} value={u.id}>{u.name} additions</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <AccreditationChecklistManager
          universityId={scopeUni?.id ?? null}
          universityName={scopeUni?.name}
          universityShortCode={scopeUni?.short_code}
        />
      </TabsContent>
      <TabsContent value="scorecards">
      <Card className="mb-4 p-4 text-sm text-muted-foreground shadow-soft">
        Scores come only from the inspection checklist <Lock className="inline h-3.5 w-3.5" />. A scorecard here sets the pass and conditional marks;
        universities without their own use the standard (shared) one. To add a university's own items, use the Inspection checklist tab.
      </Card>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground" id="uni-filter-label">University</Label>
          <UniversityFilterCombobox
            value={universityFilter}
            onChange={setUniversityFilter}
            universities={universities}
            aria-labelledby="uni-filter-label"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">Scorecard</Label>
          <Select
            value={active?.id ?? ""}
            onValueChange={(v) => setSelectedId(v)}
          >
            <SelectTrigger className="w-[420px]"><SelectValue placeholder="Select scorecard" /></SelectTrigger>
            <SelectContent>
              {filteredScorecards.map((s) => {
                const uni = s.university_id ? uniMap.get(s.university_id) : null;
                const uniLabel = uni ? (uni.short_code || uni.name) : "Shared";
                return (
                  <SelectItem key={s.id} value={s.id}>
                    [{uniLabel}] {s.name} · v{s.version} {s.is_active ? "· active" : ""}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
      </div>


      {scQ.isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : !active ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          No scorecards yet. Click "New scorecard" to create one.
        </Card>
      ) : (
        <ScorecardEditor scorecard={active} universities={universities} />
      )}
      </TabsContent>
      </Tabs>
    </div>
  );
}

function ScorecardEditor({ scorecard, universities }: { scorecard: Scorecard; universities: University[] }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Scorecard>(scorecard);
  // Sync when switching scorecards
  if (form.id !== scorecard.id) setForm(scorecard);

  const saveSc = useMutation({
    mutationFn: async (patch: Partial<Scorecard>) => {
      const { error } = await supabase.from("accreditation_scorecards")
        .update(patch as never).eq("id", scorecard.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["scorecards_all"] });
      toast.success("Scorecard saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delSc = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("accreditation_scorecards")
        .delete().eq("id", scorecard.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["scorecards_all"] });
      toast.success("Scorecard deleted");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <Card className="p-5 shadow-soft">
        <div className="grid gap-4 md:grid-cols-6">
          <div className="md:col-span-2">
            <Label>Name</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <Label>Version</Label>
            <Input value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} />
          </div>
          <div>
            <Label>Pass %</Label>
            <Input type="number" min={0} max={100}
              value={form.pass_threshold}
              onChange={(e) => setForm({ ...form, pass_threshold: Number(e.target.value) })} />
          </div>
          <div>
            <Label>Conditional %</Label>
            <Input type="number" min={0} max={100}
              value={form.conditional_threshold}
              onChange={(e) => setForm({ ...form, conditional_threshold: Number(e.target.value) })} />
          </div>
          <div>
            <Label>University</Label>
            <Select
              value={form.university_id ?? "__shared__"}
              onValueChange={(v) => setForm({ ...form, university_id: v === "__shared__" ? null : v })}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__shared__">Shared (all universities)</SelectItem>
                {universities.map((u) => (
                  <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end gap-2">
            <div className="flex items-center gap-2">
              <Switch checked={form.is_active}
                onCheckedChange={(v) => setForm({ ...form, is_active: !!v })} />
              <span className="text-sm">Active (used for new applications)</span>
            </div>
          </div>
          <div className="md:col-span-6">
            <Label>Description</Label>
            <Textarea rows={2}
              value={form.description ?? ""}
              onChange={(e) => setForm({ ...form, description: e.target.value || null })} />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            The pass and conditional marks apply to the score calculated from the checklist.
          </p>
          <div className="flex gap-2">
            <IfCan module="scorecards" action="write">
              <Button variant="destructive" size="sm"
                onClick={() => { if (confirm("Delete this scorecard?")) delSc.mutate(); }}>
                <Trash2 className="mr-1 h-4 w-4" /> Delete
              </Button>
              <Button size="sm" onClick={() => saveSc.mutate({
                name: form.name, version: form.version, description: form.description,
                pass_threshold: form.pass_threshold, conditional_threshold: form.conditional_threshold,
                is_active: form.is_active, university_id: form.university_id,
              })}>Save scorecard</Button>
            </IfCan>
          </div>
        </div>
      </Card>

      <AreaWeightsEditor />
    </div>
  );
}

/** Score-card areas are the checklist areas; super admins set how much each counts. Shared by every scorecard. */
function AreaWeightsEditor() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["accreditation_area_weights"],
    queryFn: async () => {
      const [w, reqs] = await Promise.all([
        supabase.from("accreditation_area_weights").select("*").order("sort_order"),
        supabase.from("accreditation_requirements").select("category").eq("active", true),
      ]);
      if (w.error) throw w.error;
      if (reqs.error) throw reqs.error;
      const rows = (w.data ?? []) as AreaWeight[];
      const known = new Set(rows.map((r) => r.category));
      const counts = new Map<string, number>();
      for (const r of (reqs.data ?? []) as { category: string }[]) counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
      for (const c of counts.keys()) if (!known.has(c)) rows.push({ category: c, label: null, weight: DEFAULT_AREA_WEIGHT, is_gate: false, sort_order: 100 });
      return { rows, counts };
    },
  });
  const save = useMutation({
    mutationFn: async (row: AreaWeight) => {
      const { error } = await supabase.from("accreditation_area_weights").upsert({
        category: row.category, label: row.label, weight: row.weight, is_gate: row.is_gate, sort_order: row.sort_order,
        updated_at: new Date().toISOString(),
      } as never);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["accreditation_area_weights"] }); toast.success("Weight saved — open accreditations recalculated"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const rows = q.data?.rows ?? [];
  const total = rows.filter((r) => !r.is_gate).reduce((n, r) => n + Number(r.weight), 0);

  return (
    <Card className="overflow-hidden shadow-soft">
      <div className="border-b border-border bg-muted/40 px-4 py-3">
        <p className="font-serif text-lg font-semibold">Score card areas (from the checklist)</p>
        <p className="mt-1 text-xs text-muted-foreground">
          The score card is calculated from the inspection checklist — nobody scores it by hand. Each checklist area scores
          items met ÷ items that apply, then counts towards the total by its weight. Pass / fail areas (Building Compliance)
          carry no weight: every mandatory certificate must be met with evidence or the result is Reject. Changes recalculate
          accreditations that are not yet decided. Add or change items on the Inspection checklist tab.
        </p>
        <Badge variant={total === 100 ? "outline" : "destructive"} className="mt-2">
          Weights total {total}%{total !== 100 && " — should equal 100"}
        </Badge>
      </div>
      {q.isLoading ? <Skeleton className="h-48 w-full" /> : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Checklist area</TableHead>
                <TableHead className="w-24 text-right">Items</TableHead>
                <TableHead className="w-36">Pass / fail only</TableHead>
                <TableHead className="w-32">Weight %</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.category}>
                  <TableCell className="font-medium">{r.label ?? r.category}</TableCell>
                  <TableCell className="text-right">{q.data?.counts.get(r.category) ?? 0}</TableCell>
                  <TableCell>
                    <IfCan module="scorecards" action="write" fallback={<span className="text-sm">{r.is_gate ? "Yes" : "No"}</span>}>
                      <Switch checked={r.is_gate} aria-label={`${r.category} pass or fail only`}
                        onCheckedChange={(v) => save.mutate({ ...r, is_gate: !!v, weight: v ? 0 : (Number(r.weight) || DEFAULT_AREA_WEIGHT) })} />
                    </IfCan>
                  </TableCell>
                  <TableCell>
                    {r.is_gate ? <span className="text-sm text-muted-foreground">—</span> : (
                      <IfCan module="scorecards" action="write" fallback={<span className="text-sm">{Number(r.weight)}%</span>}>
                        <Input type="number" min={0} max={100} className="h-8 w-24" aria-label={`${r.category} weight`}
                          key={`${r.category}-${r.weight}`} defaultValue={Number(r.weight)}
                          onBlur={(e) => {
                            const v = Number(e.currentTarget.value);
                            if (!Number.isFinite(v) || v < 0 || v > 100) { toast.error("Enter a weight from 0 to 100."); return; }
                            if (v !== Number(r.weight)) save.mutate({ ...r, weight: v });
                          }} />
                      </IfCan>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}

function NewScorecardDialog({ onCreate, onCopy, pending, universities, standard }: {
  onCreate: (row: Partial<Scorecard>) => void;
  onCopy: (p: { sourceId: string; name: string; version: string; universityId: string | null }) => void;
  pending: boolean; universities: University[]; standard: Scorecard | null;
}) {
  const [open, setOpen] = useState(false);
  const [universityId, setUniversityId] = useState<string>("__shared__");
  const [start, setStart] = useState<"copy" | "blank">("copy");
  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (v) { setUniversityId("__shared__"); setStart(standard ? "copy" : "blank"); } }}>
      <DialogTrigger asChild><Button><Plus className="mr-1 h-4 w-4" />New scorecard</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>New scoring rubric</DialogTitle></DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            if (start === "copy" && standard) {
              onCopy({
                sourceId: standard.id, name: String(fd.get("name")),
                version: String(fd.get("version") || "1.0"),
                universityId: universityId === "__shared__" ? null : universityId,
              });
              setOpen(false);
              return;
            }
            onCreate({
              name: String(fd.get("name")),
              version: String(fd.get("version") || "1.0"),
              description: String(fd.get("description") || "") || null,
              pass_threshold: Number(fd.get("pass_threshold") || 85),
              conditional_threshold: Number(fd.get("conditional_threshold") || 70),
              is_active: false,
              university_id: universityId === "__shared__" ? null : universityId,
            });
            setOpen(false);
          }}
        >
          <div><Label>Name *</Label><Input name="name" required /></div>
          <div className="grid grid-cols-3 gap-2">
            <div><Label>Version</Label><Input name="version" defaultValue="1.0" /></div>
            <div><Label>Pass %</Label><Input name="pass_threshold" type="number" defaultValue={85} /></div>
            <div><Label>Conditional %</Label><Input name="conditional_threshold" type="number" defaultValue={70} /></div>
          </div>
          <div>
            <Label>University</Label>
            <Select value={universityId} onValueChange={setUniversityId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__shared__">Shared (all universities)</SelectItem>
                {universities.map((u) => (
                  <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Start from</Label>
            <Select value={start} onValueChange={(v) => setStart(v as "copy" | "blank")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {standard && <SelectItem value="copy">Copy of the standard scorecard's pass marks</SelectItem>}
                <SelectItem value="blank">Blank (standard certificates only)</SelectItem>
              </SelectContent>
            </Select>
            <p className="mt-1 text-xs text-muted-foreground">Scores always come from the inspection checklist, where the standard certificates ({STANDARD_CERTIFICATES_SUMMARY}) are locked as mandatory.</p>
          </div>
          <div><Label>Description</Label><Textarea name="description" rows={2} /></div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

