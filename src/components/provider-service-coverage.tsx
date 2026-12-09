import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, MapPin, Filter } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProviderMaintenanceRequestDialog } from "@/components/provider-maintenance-request-dialog";

export type CoverageBuilding = { id: string; name: string; campus: string | null };

const ROOM_TYPE_LABEL: Record<string, string> = {
  single: "Single rooms",
  sharing_double: "Sharing (double)",
  sharing_triple: "Sharing (triple)",
  ensuite: "Ensuite",
};

const typeLabel = (t: string) => ROOM_TYPE_LABEL[t] ?? t.replaceAll("_", " ");

/**
 * Service coverage: the campuses and building (room) types this provider
 * supports, with a campus/type filter that also scopes the maintenance
 * referral dialog to the matching buildings.
 */
export function ProviderServiceCoverage({ buildings }: { buildings: CoverageBuilding[] }) {
  const ids = useMemo(() => buildings.map((b) => b.id).sort(), [buildings]);
  const [campus, setCampus] = useState("all");
  const [type, setType] = useState("all");

  const roomsQ = useQuery({
    enabled: ids.length > 0,
    queryKey: ["provider-coverage-room-types", ids],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rooms")
        .select("accommodation_id, room_type")
        .in("accommodation_id", ids);
      if (error) throw error;
      return data ?? [];
    },
  });

  // Room types offered per building, derived from the live room register.
  const typesByBuilding = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const r of roomsQ.data ?? []) {
      if (!r.room_type) continue;
      const set = map.get(r.accommodation_id) ?? new Set<string>();
      set.add(r.room_type as string);
      map.set(r.accommodation_id, set);
    }
    return map;
  }, [roomsQ.data]);

  const campusOptions = useMemo(
    () => Array.from(new Set(buildings.map((b) => b.campus).filter(Boolean) as string[])).sort(),
    [buildings],
  );
  const typeOptions = useMemo(() => {
    const all = new Set<string>();
    for (const set of typesByBuilding.values()) for (const t of set) all.add(t);
    return Array.from(all).sort();
  }, [typesByBuilding]);

  const filtered = useMemo(
    () =>
      buildings.filter((b) => {
        if (campus !== "all" && b.campus !== campus) return false;
        if (type !== "all" && !(typesByBuilding.get(b.id)?.has(type) ?? false)) return false;
        return true;
      }),
    [buildings, campus, type, typesByBuilding],
  );

  if (buildings.length === 0) return null;

  return (
    <Card className="mb-4">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">Service coverage</CardTitle>
            <CardDescription>
              Campuses and building types you support. Filter to scope a maintenance referral.
            </CardDescription>
          </div>
          <ProviderMaintenanceRequestDialog
            buildings={filtered.map((b) => ({ id: b.id, name: b.name }))}
            {...(filtered[0] ? { defaultAccommodationId: filtered[0].id } : {})}
            trigger={
              <Button variant="outline" size="sm" disabled={filtered.length === 0}>
                Maintenance referral ({filtered.length})
              </Button>
            }
          />
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border p-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <MapPin className="h-3.5 w-3.5" aria-hidden /> Campuses covered (
              {campusOptions.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {campusOptions.length === 0 ? (
                <span className="text-xs text-muted-foreground">No campus linked yet.</span>
              ) : (
                campusOptions.map((c) => (
                  <Badge key={c} variant="secondary">
                    {c}
                  </Badge>
                ))
              )}
            </div>
          </div>
          <div className="rounded-lg border p-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Building2 className="h-3.5 w-3.5" aria-hidden /> Building types ({typeOptions.length}
              )
            </p>
            <div className="flex flex-wrap gap-1.5">
              {typeOptions.length === 0 ? (
                <span className="text-xs text-muted-foreground">
                  Add rooms to show the types you offer.
                </span>
              ) : (
                typeOptions.map((t) => (
                  <Badge key={t} variant="outline">
                    {typeLabel(t)}
                  </Badge>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Filter className="h-3.5 w-3.5" aria-hidden /> Referral filter
          </span>
          <Select value={campus} onValueChange={setCampus}>
            <SelectTrigger className="h-9 w-[220px]" aria-label="Filter coverage by campus">
              <SelectValue placeholder="All campuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All campuses</SelectItem>
              {campusOptions.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="h-9 w-[200px]" aria-label="Filter coverage by building type">
              <SelectValue placeholder="All building types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All building types</SelectItem>
              {typeOptions.map((t) => (
                <SelectItem key={t} value={t}>
                  {typeLabel(t)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {(campus !== "all" || type !== "all") && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setCampus("all");
                setType("all");
              }}
            >
              Clear
            </Button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {filtered.length === 0 ? (
            <span className="text-xs text-muted-foreground">
              No buildings match this coverage filter.
            </span>
          ) : (
            filtered.map((b) => (
              <Badge key={b.id} variant="secondary" className="font-normal">
                {b.name}
                {b.campus ? <span className="ml-1 text-muted-foreground">· {b.campus}</span> : null}
              </Badge>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}
