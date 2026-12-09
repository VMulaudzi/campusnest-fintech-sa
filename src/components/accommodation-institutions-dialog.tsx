import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { AddInstitutionInline } from "@/components/institution-picker";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { GraduationCap, Loader2, Plus } from "lucide-react";

type Link = { university_id: string; distance_km: number | null };
type Campus = {
  id: string;
  name: string;
  university_id: string | null;
  institution: string | null;
};

/**
 * One residence can serve students from several universities — this manages
 * that many-to-many list (with an optional distance per institution), plus the
 * campuses attached to those institutions.
 */
export function AccommodationInstitutionsDialog({
  accommodationId,
  accommodationName,
}: {
  accommodationId: string;
  accommodationName: string;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<Record<string, { on: boolean; distance: string }>>({});
  const [campusId, setCampusId] = useState<string>("");
  const [newCampus, setNewCampus] = useState<{
    open: boolean;
    name: string;
    uni: string;
    city: string;
  }>({
    open: false,
    name: "",
    uni: "",
    city: "",
  });
  const [addingCampus, setAddingCampus] = useState(false);
  const qc = useQueryClient();

  const unis = useQuery({
    queryKey: ["universities-options"],
    queryFn: async () =>
      (await supabase.from("universities").select("id, name").order("name")).data ?? [],
  });

  const campuses = useQuery({
    queryKey: ["campuses-options", open],
    enabled: open,
    queryFn: async () =>
      ((
        await supabase.from("campuses").select("id, name, university_id, institution").order("name")
      ).data ?? []) as Campus[],
  });

  useQuery({
    queryKey: ["accommodation-universities", accommodationId, open],
    enabled: open,
    queryFn: async () => {
      const { data } = await supabase
        .from("accommodation_universities")
        .select("university_id, distance_km")
        .eq("accommodation_id", accommodationId);
      const next: Record<string, { on: boolean; distance: string }> = {};
      for (const l of (data ?? []) as Link[]) {
        next[l.university_id] = {
          on: true,
          distance: l.distance_km == null ? "" : String(l.distance_km),
        };
      }
      setDraft(next);
      const { data: acc } = await supabase
        .from("accommodations")
        .select("campus_id")
        .eq("id", accommodationId)
        .maybeSingle();
      setCampusId(acc?.campus_id ?? "");
      return data ?? [];
    },
  });

  const selectedUniIds = Object.entries(draft)
    .filter(([, v]) => v.on)
    .map(([id]) => id);

  // Campuses of the institutions this residence serves come first; the rest stay
  // reachable so an existing campus is never hidden.
  const campusOptions = (campuses.data ?? []).filter(
    (c) =>
      selectedUniIds.length === 0 || !c.university_id || selectedUniIds.includes(c.university_id),
  );

  const addCampus = async () => {
    const name = newCampus.name.trim();
    if (name.length < 2) return toast.error("Enter the campus name.");
    if (!newCampus.uni) return toast.error("Choose the institution this campus belongs to.");
    const institution = (unis.data ?? []).find((u) => u.id === newCampus.uni)?.name ?? name;
    setAddingCampus(true);
    const { data, error } = await supabase
      .from("campuses")
      .insert({
        name,
        institution,
        university_id: newCampus.uni,
        city: newCampus.city.trim() || null,
      })
      .select("id")
      .single();
    setAddingCampus(false);
    if (error || !data) {
      return toast.error("Could not add that campus", { description: error?.message });
    }
    await campuses.refetch();
    setCampusId(data.id);
    setDraft((d) => ({
      ...d,
      [newCampus.uni]: { on: true, distance: d[newCampus.uni]?.distance ?? "" },
    }));
    setNewCampus({ open: false, name: "", uni: "", city: "" });
    toast.success(`${name} added`);
  };

  const save = async () => {
    setSaving(true);
    const selected = Object.entries(draft).filter(([, v]) => v.on);
    const { error: delErr } = await supabase
      .from("accommodation_universities")
      .delete()
      .eq("accommodation_id", accommodationId);
    let error = delErr;
    if (!error && selected.length) {
      const rows = selected.map(([university_id, v]) => ({
        accommodation_id: accommodationId,
        university_id,
        distance_km: v.distance.trim() === "" ? null : Number(v.distance),
      }));
      error = (await supabase.from("accommodation_universities").insert(rows)).error;
    }
    if (!error) {
      error = (
        await supabase
          .from("accommodations")
          .update({ campus_id: campusId || null })
          .eq("id", accommodationId)
      ).error;
    }
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Institutions and campuses updated for ${accommodationName}.`);
    await qc.invalidateQueries();
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <GraduationCap className="mr-1.5 h-4 w-4" /> Institutions
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Institutions &amp; campuses</DialogTitle>
          <DialogDescription>
            Select every university whose students may be placed at {accommodationName}, add the
            travel distance, and set the campus it serves. Anything missing can be created right
            here.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="institutions">
          <TabsList className="flex h-auto flex-wrap justify-start">
            <TabsTrigger value="institutions">Institutions</TabsTrigger>
            <TabsTrigger value="campuses">Campuses</TabsTrigger>
          </TabsList>

          <TabsContent value="institutions" className="grid gap-2">
            {(unis.data ?? []).map((u) => {
              const row = draft[u.id] ?? { on: false, distance: "" };
              return (
                <div key={u.id} className="flex items-center gap-3 rounded-md border p-3">
                  <Checkbox
                    id={`uni-${u.id}`}
                    checked={row.on}
                    onCheckedChange={(v) =>
                      setDraft((d) => ({ ...d, [u.id]: { ...row, on: v === true } }))
                    }
                  />
                  <Label htmlFor={`uni-${u.id}`} className="flex-1 cursor-pointer font-normal">
                    {u.name}
                  </Label>
                  {row.on ? (
                    <Input
                      className="w-28"
                      type="number"
                      step="0.1"
                      min="0"
                      placeholder="km"
                      value={row.distance}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, [u.id]: { ...row, distance: e.target.value } }))
                      }
                    />
                  ) : null}
                </div>
              );
            })}
            {unis.data && unis.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">No institutions captured yet.</p>
            ) : null}
            <AddInstitutionInline
              label="Institution missing from this list?"
              onCreated={async (id) => {
                await unis.refetch();
                setDraft((d) => ({ ...d, [id]: { on: true, distance: "" } }));
              }}
            />
          </TabsContent>

          <TabsContent value="campuses" className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="accommodation-campus">Campus served</Label>
              <Select value={campusId} onValueChange={setCampusId}>
                <SelectTrigger id="accommodation-campus">
                  <SelectValue placeholder="Select campus" />
                </SelectTrigger>
                <SelectContent>
                  {campusOptions.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                      {c.institution ? ` — ${c.institution}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Only campuses of the institutions ticked on the previous tab are listed.
              </p>
            </div>

            {newCampus.open ? (
              <div className="space-y-2 rounded-md border bg-muted/40 p-3">
                <div className="space-y-1">
                  <Label htmlFor="new-campus-name" className="text-xs">
                    Campus name
                  </Label>
                  <Input
                    id="new-campus-name"
                    value={newCampus.name}
                    onChange={(e) => setNewCampus((s) => ({ ...s, name: e.target.value }))}
                    placeholder="e.g. Soshanguve South Campus"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="new-campus-uni" className="text-xs">
                    Institution
                  </Label>
                  <Select
                    value={newCampus.uni}
                    onValueChange={(v) => setNewCampus((s) => ({ ...s, uni: v }))}
                  >
                    <SelectTrigger id="new-campus-uni">
                      <SelectValue placeholder="Select institution" />
                    </SelectTrigger>
                    <SelectContent>
                      {(unis.data ?? []).map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <AddInstitutionInline
                    label="Institution missing?"
                    onCreated={async (id) => {
                      await unis.refetch();
                      setNewCampus((s) => ({ ...s, uni: id }));
                      setDraft((d) => ({ ...d, [id]: { on: true, distance: "" } }));
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="new-campus-city" className="text-xs">
                    City <span className="text-muted-foreground">(optional)</span>
                  </Label>
                  <Input
                    id="new-campus-city"
                    value={newCampus.city}
                    onChange={(e) => setNewCampus((s) => ({ ...s, city: e.target.value }))}
                    placeholder="e.g. Pretoria"
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void addCampus()}
                    disabled={addingCampus}
                  >
                    {addingCampus ? "Adding…" : "Add campus"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setNewCampus({ open: false, name: "", uni: "", city: "" })}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setNewCampus((s) => ({ ...s, open: true, uni: s.uni || selectedUniIds[0] || "" }))
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-primary underline underline-offset-2"
              >
                <Plus className="h-3 w-3" aria-hidden="true" /> Campus not listed? Add it here
              </button>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save institutions
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
