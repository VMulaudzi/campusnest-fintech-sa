import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const ACCOMMODATION_PHOTO_BUCKET = "accommodation-photos";
export const MAX_ACCOMMODATION_PHOTOS = 4;

export type AmenityKey =
  | "has_wifi"
  | "has_backup_power"
  | "has_study_areas"
  | "has_security_24_7"
  | "has_daily_meals"
  | "has_transport_service";

export const AMENITY_LABELS: Record<AmenityKey, string> = {
  has_wifi: "Wi-Fi",
  has_backup_power: "Backup power",
  has_study_areas: "Study areas",
  has_security_24_7: "24/7 security",
  has_daily_meals: "Daily meals",
  has_transport_service: "Campus shuttle",
};

export function amenitiesOf(row: Partial<Record<AmenityKey, boolean | null>>): string[] {
  return (Object.keys(AMENITY_LABELS) as AmenityKey[])
    .filter((k) => row[k])
    .map((k) => AMENITY_LABELS[k]);
}

/** Best-effort audit entry for residence photo access (never throws). */
async function logPhotoAccess(params: {
  accommodationId?: string | null;
  photoCount: number;
  granted: boolean;
  reason?: string | null;
}) {
  try {
    await supabase.rpc(
      "log_residence_photo_access" as never,
      {
        _accommodation_id: params.accommodationId ?? null,
        _photo_count: params.photoCount,
        _granted: params.granted,
        _path: typeof window !== "undefined" ? window.location.pathname : null,
        _reason: params.reason ?? null,
      } as never,
    );
  } catch {
    // auditing must never break rendering
  }
}

/** Signs private accommodation photo paths so they can be rendered. */
export function useSignedPhotos(
  paths: string[] | null | undefined,
  accommodationId?: string | null,
) {
  const list = (paths ?? []).filter(Boolean);
  return useQuery({
    queryKey: ["accommodation-photo-urls", list.join("|")],
    enabled: list.length > 0,
    staleTime: 45 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from(ACCOMMODATION_PHOTO_BUCKET)
        .createSignedUrls(list, 60 * 60);
      if (error) {
        void logPhotoAccess({
          accommodationId,
          photoCount: list.length,
          granted: false,
          reason: error.message,
        });
        throw error;
      }
      const map: Record<string, string> = {};
      for (const item of data ?? []) {
        if (item.path && item.signedUrl) map[item.path] = item.signedUrl;
      }
      const granted = Object.keys(map).length;
      void logPhotoAccess({
        accommodationId,
        photoCount: granted,
        granted: granted > 0,
        reason: granted === 0 ? "No photos could be signed" : null,
      });
      return map;
    },
  });
}
