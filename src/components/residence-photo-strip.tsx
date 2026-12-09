import { useQuery } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSignedPhotos } from "@/lib/accommodation-photos";

/** Loads a residence's listing photos and shows them as a cover image plus small thumbnails. */
export function ResidencePhotoStrip({
  accommodationId,
  name,
  max = 4,
}: {
  accommodationId: string;
  name: string;
  max?: number;
}) {
  const q = useQuery({
    queryKey: ["residence-photo-strip", accommodationId],
    queryFn: async () => {
      const { data } = await supabase
        .from("accommodations")
        .select("photos")
        .eq("id", accommodationId)
        .maybeSingle();
      return ((data?.photos ?? []) as string[]).filter(Boolean).slice(0, max);
    },
  });
  const paths = q.data ?? [];
  const signed = useSignedPhotos(
    paths.filter((p) => !p.startsWith("http")),
    accommodationId,
  );
  const urls = paths
    .map((p) => (p.startsWith("http") ? p : signed.data?.[p]))
    .filter(Boolean) as string[];
  if (urls.length === 0) {
    return (
      <div className="flex h-28 items-center justify-center rounded-md bg-muted text-xs text-muted-foreground">
        <Building2 className="mr-1 h-4 w-4" />{" "}
        {q.isLoading || signed.isLoading ? "Loading photos…" : "No photos yet"}
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <img
        src={urls[0]}
        alt={`${name} photo`}
        className="h-36 w-full rounded-md object-cover"
        loading="lazy"
      />
      {urls.length > 1 && (
        <div className="grid grid-cols-3 gap-1">
          {urls.slice(1, 4).map((u, i) => (
            <img
              key={u}
              src={u}
              alt={`${name} photo ${i + 2}`}
              className="h-14 w-full rounded object-cover"
              loading="lazy"
            />
          ))}
        </div>
      )}
    </div>
  );
}
