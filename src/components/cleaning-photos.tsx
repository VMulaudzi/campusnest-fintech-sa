import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const CLEANING_BUCKET = "cleaning-photos";

/** Thumbnails for private cleaning photos (signed links, valid for one hour). */
export function CleaningPhotos({ paths, size = "h-16 w-16" }: { paths: string[]; size?: string }) {
  const q = useQuery({
    queryKey: ["cleaning-photo-urls", paths],
    enabled: paths.length > 0,
    staleTime: 30 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(CLEANING_BUCKET).createSignedUrls(paths, 3600);
      if (error) throw error;
      return (data ?? []).map((d) => d.signedUrl).filter(Boolean) as string[];
    },
  });
  if (!paths.length) return null;
  if (q.isLoading) return <p className="text-xs text-muted-foreground">Loading photos…</p>;
  if (q.error) return <p className="text-xs text-muted-foreground">Photos unavailable</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {(q.data ?? []).map((url, i) => (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open photo ${i + 1}`}>
          <img src={url} alt={`Cleaning photo ${i + 1}`} className={`${size} rounded-md border object-cover`} loading="lazy" />
        </a>
      ))}
    </div>
  );
}

/** Upload photos to the residence folder; returns stored paths (removes partial uploads on failure). */
export async function uploadCleaningPhotos(files: File[], makePath: (f: File) => string): Promise<string[]> {
  const done: string[] = [];
  for (const f of files) {
    const path = makePath(f);
    const { error } = await supabase.storage.from(CLEANING_BUCKET).upload(path, f, {
      contentType: f.type || "image/jpeg", upsert: false,
    });
    if (error) {
      if (done.length) void supabase.storage.from(CLEANING_BUCKET).remove(done);
      throw error;
    }
    done.push(path);
  }
  return done;
}
