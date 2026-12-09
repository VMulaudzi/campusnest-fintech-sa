import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type { ResidenceMapData, ResidencePin } from "@/server/living/residence-map.server";

export type { ResidenceMapData, ResidencePin };

/** Every residence the caller may see, with its live operating summary. */
export const getResidenceMap = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { days?: number }) => ({
    days: Math.min(365, Math.max(7, Number(data?.days ?? 30))),
  }))
  .handler(async ({ context, data }): Promise<ResidenceMapData> => {
    const { buildResidenceMap } = await import("@/server/living/residence-map.server");
    return buildResidenceMap(context.supabase, data.days);
  });

/** Place residences on the map from their street address. */
export const geocodeResidenceAddresses = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { accommodationIds?: string[] }) => ({
    accommodationIds: Array.isArray(data?.accommodationIds)
      ? data.accommodationIds.map(String).slice(0, 60)
      : undefined,
  }))
  .handler(async ({ context, data }) => {
    const { geocodeResidences } = await import("@/server/living/residence-map.server");
    return geocodeResidences(context.supabase, data.accommodationIds);
  });

/** Correct one residence's pin by hand. */
export const saveResidenceLocation = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { accommodationId: string; latitude: number; longitude: number }) => ({
    accommodationId: String(data.accommodationId),
    latitude: Number(data.latitude),
    longitude: Number(data.longitude),
  }))
  .handler(async ({ context, data }) => {
    const { setResidenceLocation } = await import("@/server/living/residence-map.server");
    return setResidenceLocation(
      context.supabase,
      data.accommodationId,
      data.latitude,
      data.longitude,
    );
  });
