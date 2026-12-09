import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";

type Accommodation = {
  id: string;
  name: string;
  address: string | null;
  owner_user_id: string | null;
};
type Pref = { id: string; accommodation_id: string | null };

export function ProviderAssignResidences({
  providerId,
  providerName,
}: {
  providerId: string;
  providerName: string;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const residences = useQuery({
    queryKey: ["assignable-residences"],
    enabled: open,
    queryFn: async (): Promise<Accommodation[]> => {
      const { data, error } = await supabase
        .from("accommodations")
        .select("id, name, address, owner_user_id")
        .order("name");
      if (error) throw new Error(error.message);
      return (data ?? []) as Accommodation[];
    },
  });

  const prefs = useQuery({
    queryKey: ["provider-assignments", providerId],
    enabled: open,
    queryFn: async (): Promise<Pref[]> => {
      const { data, error } = await supabase
        .from("provider_preferences")
        .select("id, accommodation_id")
        .eq("provider_id", providerId);
      if (error) throw new Error(error.message);
      return (data ?? []) as Pref[];
    },
  });

  const current = useMemo(
    () => (prefs.data ?? []).map((p) => p.accommodation_id).filter((v): v is string => Boolean(v)),
    [prefs.data],
  );

  useEffect(() => {
    if (open && prefs.data) setSelected(current);
  }, [open, prefs.data, current]);

  const save = useMutation({
    mutationFn: async () => {
      const list = residences.data ?? [];
      const toAdd = selected.filter((id) => !current.includes(id));
      const toRemove = current.filter((id) => !selected.includes(id));

      if (toRemove.length) {
        const { error } = await supabase
          .from("provider_preferences")
          .delete()
          .eq("provider_id", providerId)
          .in("accommodation_id", toRemove);
        if (error) throw new Error(error.message);
      }
      if (toAdd.length) {
        const rows = toAdd.map((accommodationId) => {
          const owner = list.find((a) => a.id === accommodationId)?.owner_user_id;
          if (!owner)
            throw new Error("That residence has no owner on file yet, so it cannot be assigned.");
          return {
            provider_id: providerId,
            accommodation_id: accommodationId,
            owner_user_id: owner,
          };
        });
        const { error } = await supabase.from("provider_preferences").insert(rows);
        if (error) throw new Error(error.message);
      }
    },
    onSuccess: () => {
      toast.success(`${providerName} updated`);
      void qc.invalidateQueries({ queryKey: ["provider-assignments", providerId] });
      void qc.invalidateQueries({ queryKey: ["provider-directory"] });
      setOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Building2 className="mr-1 h-4 w-4" aria-hidden /> Assign residences
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Assign {providerName} to residences</DialogTitle>
          <DialogDescription>
            Tick every residence this contractor may be booked for. Untick to remove them.
          </DialogDescription>
        </DialogHeader>
        {residences.isLoading || prefs.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading residences…</p>
        ) : (residences.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No residences on file yet.</p>
        ) : (
          <ScrollArea className="max-h-72 pr-3">
            <ul className="space-y-2">
              {(residences.data ?? []).map((a) => (
                <li key={a.id} className="flex items-start gap-2">
                  <Checkbox
                    id={`res-${providerId}-${a.id}`}
                    checked={selected.includes(a.id)}
                    onCheckedChange={(v) =>
                      setSelected((prev) =>
                        v === true ? [...new Set([...prev, a.id])] : prev.filter((x) => x !== a.id),
                      )
                    }
                  />
                  <label htmlFor={`res-${providerId}-${a.id}`} className="text-sm leading-tight">
                    <span className="font-medium">{a.name}</span>
                    {a.address ? (
                      <span className="block text-xs text-muted-foreground">{a.address}</span>
                    ) : null}
                  </label>
                </li>
              ))}
            </ul>
          </ScrollArea>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Saving…" : "Save residences"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
