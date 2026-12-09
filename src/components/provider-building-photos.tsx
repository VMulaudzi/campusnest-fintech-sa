import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { AccommodationPhotosManager } from "@/components/accommodation-photos-manager";
import { ProviderBuildingDescription } from "@/components/provider-building-description";

export function ProviderBuildingPhotos({ accIds }: { accIds: string[] }) {
  const qc = useQueryClient();

  const photosQ = useQuery({
    enabled: accIds.length > 0,
    queryKey: ["provider-dashboard", "building-photos", accIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accommodations")
        .select("id, name, photos, description")
        .in("id", accIds)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  if (photosQ.isLoading) {
    return (
      <div className="flex justify-center p-8">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (photosQ.isError) {
    return (
      <p className="text-sm text-destructive">
        Could not load building photos. Please refresh and try again.
      </p>
    );
  }

  const buildings = photosQ.data ?? [];
  if (buildings.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">No buildings linked to your account yet.</p>
    );
  }

  return (
    <div className="space-y-4">
      {buildings.map((b) => (
        <div key={b.id} className="space-y-3">
          <div className="text-sm font-medium">{b.name}</div>
          <AccommodationPhotosManager
            accommodationId={b.id}
            photos={(b.photos ?? []) as string[]}
            onChanged={() =>
              void qc.invalidateQueries({ queryKey: ["provider-dashboard", "building-photos"] })
            }
          />
          <ProviderBuildingDescription
            accommodationId={b.id}
            name={b.name}
            description={b.description ?? null}
            onSaved={() =>
              void qc.invalidateQueries({ queryKey: ["provider-dashboard", "building-photos"] })
            }
          />
        </div>
      ))}
    </div>
  );
}
