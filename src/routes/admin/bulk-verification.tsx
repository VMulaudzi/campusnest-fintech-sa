import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/admin/bulk-verification")({
  head: () => ({
    meta: [
      { title: "Bulk asset verification — Grow-Link Admin" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type Alloc = {
  id: string;
  bed_label: string | null;
  status: string;
  students: { first_name: string | null; last_name: string | null; student_number: string | null } | null;
  rooms: { room_number: string | null; accommodation_id: string } | null;
};

type VerificationType = "intake" | "exit";

function Page() {
  const qc = useQueryClient();
  const [accommodationId, setAccommodationId] = useState<string>("");
  const [type, setType] = useState<VerificationType>("intake");
  const [notes, setNotes] = useState("");
  const [seedItems, setSeedItems] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const { data: buildings = [] } = useQuery({
    queryKey: ["bulkverif_buildings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("accommodations").select("id,name").order("name");
      if (error) throw error;
      return data as { id: string; name: string }[];
    },
  });

  const { data: allocs = [], isLoading } = useQuery({
    queryKey: ["bulkverif_allocs", accommodationId],
    enabled: !!accommodationId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("allocations")
        .select(
          "id,bed_label,status,students(first_name,last_name,student_number),rooms!inner(room_number,accommodation_id)",
        )
        .eq("status", "active")
        .eq("rooms.accommodation_id", accommodationId);
      if (error) throw error;
      return (data ?? []) as unknown as Alloc[];
    },
  });

  const { data: existing = new Set<string>() } = useQuery({
    queryKey: ["bulkverif_existing", accommodationId, type],
    enabled: !!accommodationId && allocs.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("asset_verifications")
        .select("allocation_id")
        .eq("verification_type", type)
        .in("allocation_id", allocs.map((a) => a.id));
      if (error) throw error;
      return new Set((data ?? []).map((r) => r.allocation_id as string));
    },
  });

  const { data: templates = [] } = useQuery({
    queryKey: ["room_asset_templates_default"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("room_asset_templates")
        .select("item_name,sort_order")
        .eq("is_default", true)
        .order("sort_order");
      if (error) throw error;
      return data as { item_name: string; sort_order: number }[];
    },
  });

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allocs.map((a) => ({
      ...a,
      name: [a.students?.first_name, a.students?.last_name].filter(Boolean).join(" ").trim() || "—",
      room: a.rooms?.room_number ? `${a.rooms.room_number}${a.bed_label ?? ""}` : "—",
      done: existing.has(a.id),
    }));
    const filtered = q
      ? list.filter((r) =>
          `${r.name} ${r.students?.student_number ?? ""} ${r.room}`.toLowerCase().includes(q),
        )
      : list;
    return filtered.sort((a, b) => a.room.localeCompare(b.room, "en", { numeric: true }));
  }, [allocs, existing, search]);

  const pending = rows.filter((r) => !r.done);
  const allPendingSelected = pending.length > 0 && pending.every((r) => selected.has(r.id));

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAll = () =>
    setSelected(allPendingSelected ? new Set() : new Set(pending.map((r) => r.id)));

  const create = useMutation({
    mutationFn: async () => {
      const ids = pending.filter((r) => selected.has(r.id)).map((r) => r.id);
      if (ids.length === 0) throw new Error("Select at least one student");
      const { data, error } = await supabase
        .from("asset_verifications")
        .insert(
          ids.map((allocation_id) => ({
            allocation_id,
            verification_type: type,
            notes: notes.trim() || null,
          })),
        )
        .select("id");
      if (error) throw error;
      const created = (data ?? []) as { id: string }[];

      if (seedItems && templates.length > 0 && created.length > 0) {
        const items = created.flatMap((v) =>
          templates.map((t) => ({
            verification_id: v.id,
            asset_name: t.item_name,
            quantity: 1,
            condition: "good" as const,
          })),
        );
        const { error: itemErr } = await supabase.from("asset_verification_items").insert(items);
        if (itemErr) throw new Error(`Verifications created, but items failed: ${itemErr.message}`);
      }
      return created.length;
    },
    onSuccess: (n) => {
      toast.success(`Created ${n} ${type} verification${n === 1 ? "" : "s"}`);
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["bulkverif_existing"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div>
      <PageHeader
        title="Bulk asset verification"
        description="Create intake or exit verifications for every resident in a building at once, pre-loaded with the standard asset checklist. Open each record in Intake & exit verification to capture photos and conditions."
      />

      <Card className="mb-4">
        <CardHeader><CardTitle className="text-base">1 · Choose building and type</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Building</Label>
            <Select value={accommodationId} onValueChange={(v) => { setAccommodationId(v); setSelected(new Set()); }}>
              <SelectTrigger><SelectValue placeholder="Select a building…" /></SelectTrigger>
              <SelectContent>
                {buildings.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Verification type</Label>
            <Select value={type} onValueChange={(v) => { setType(v as VerificationType); setSelected(new Set()); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="intake">Intake (lease start)</SelectItem>
                <SelectItem value="exit">Exit (lease end)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="bv-notes">Notes applied to every record (optional)</Label>
            <Textarea id="bv-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Checkbox checked={seedItems} onCheckedChange={(v) => setSeedItems(v === true)} />
            Pre-load the standard asset checklist ({templates.length} items) on each verification
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">2 · Select students ({pending.length} outstanding)</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="h-9 w-full sm:w-56"
              placeholder="Search name, student no., room…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Button variant="outline" size="sm" onClick={toggleAll} disabled={pending.length === 0}>
              {allPendingSelected ? "Clear all" : "Select all"}
            </Button>
            <Button size="sm" onClick={() => create.mutate()} disabled={create.isPending || selected.size === 0}>
              {create.isPending ? "Creating…" : `Verify ${selected.size} student${selected.size === 1 ? "" : "s"}`}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {!accommodationId ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Select a building to list its residents.</p>
          ) : isLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading residents…</p>
          ) : rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No active leases in this building.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th className="w-10 py-2"></th>
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3">Student no.</th>
                    <th className="py-2 pr-3">Room</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-2">
                        <Checkbox
                          checked={selected.has(r.id)}
                          disabled={r.done}
                          onCheckedChange={() => toggle(r.id)}
                          aria-label={`Select ${r.name}`}
                        />
                      </td>
                      <td className="py-2 pr-3 font-medium">{r.name}</td>
                      <td className="py-2 pr-3">{r.students?.student_number ?? "—"}</td>
                      <td className="py-2 pr-3">{r.room}</td>
                      <td className="py-2">
                        {r.done ? (
                          <Badge className="bg-success-soft text-success-ink">{type} done</Badge>
                        ) : (
                          <Badge className="bg-warning-soft text-warning">outstanding</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
