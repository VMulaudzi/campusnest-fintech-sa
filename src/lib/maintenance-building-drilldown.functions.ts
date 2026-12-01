import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type { BuildingDrilldown, DrillRow } from "@/lib/maintenance-building-drilldown.server";

export type { BuildingDrilldown, DrillRow };

/** Drill-down of one building's maintenance load by room, area, item and service. */
export const getBuildingDrilldown = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { accommodationId: string; months?: number }) => ({
    accommodationId: String(data.accommodationId),
    months: Math.min(36, Math.max(1, Number(data.months ?? 12))),
  }))
  .handler(async ({ context, data }): Promise<BuildingDrilldown> => {
    const { buildBuildingDrilldown } = await import("@/lib/maintenance-building-drilldown.server");
    return buildBuildingDrilldown(context.supabase, data.accommodationId, data.months);
  });
