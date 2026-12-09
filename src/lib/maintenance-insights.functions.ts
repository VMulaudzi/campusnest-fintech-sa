import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";

export type Hotspot = {
  key: string;
  label: string;
  building: string;
  total: number;
  open: number;
  repeats: number;
  avgDaysToClose: number | null;
  lastReportedDays: number | null;
  topCategory: string | null;
  cost: number;
  riskScore: number;
};

export type CategoryStat = {
  category: string;
  total: number;
  open: number;
  avgDaysToClose: number | null;
  cost: number;
  urgent: number;
};

export type ProviderStat = {
  provider: string;
  trade: string | null;
  jobs: number;
  open: number;
  avgDaysToClose: number | null;
  cost: number;
};

export type BuildingStat = {
  id: string;
  building: string;
  total: number;
  open: number;
  closed: number;
  urgent: number;
  repeats: number;
  avgDaysToClose: number | null;
  cost: number;
  topCategory: string | null;
  topCategoryCount: number;
  riskScore: number;
};

export type MaintenanceIntel = {
  window: { months: number; from: string };
  totals: {
    requests: number;
    open: number;
    urgent: number;
    avgDaysToClose: number | null;
    cost: number;
    roomsAffected: number;
  };
  buildings: BuildingStat[];
  rooms: Hotspot[];
  commonAreas: Hotspot[];
  categories: CategoryStat[];
  providers: ProviderStat[];
  trend: Array<{ month: string; total: number; completed: number }>;
};

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) =>
  Math.max(0, (new Date(to).getTime() - new Date(from).getTime()) / DAY);
const round1 = (n: number) => Math.round(n * 10) / 10;

type Agg = {
  label: string;
  building: string;
  total: number;
  open: number;
  cost: number;
  closeDays: number[];
  categories: Map<string, number>;
  lastReported: number;
};

function emptyAgg(label: string, building: string): Agg {
  return {
    label,
    building,
    total: 0,
    open: 0,
    cost: 0,
    closeDays: [],
    categories: new Map(),
    lastReported: 0,
  };
}

function toHotspot(key: string, a: Agg, now: number): Hotspot {
  const repeats = [...a.categories.values()].reduce((s, n) => s + Math.max(0, n - 1), 0);
  const avg = a.closeDays.length
    ? round1(a.closeDays.reduce((s, d) => s + d, 0) / a.closeDays.length)
    : null;
  const lastDays = a.lastReported ? round1((now - a.lastReported) / DAY) : null;
  const recency = lastDays === null ? 0 : Math.max(0, 1 - lastDays / 90);
  const riskScore = Math.round(
    Math.min(
      100,
      a.total * 8 + a.open * 12 + repeats * 10 + recency * 20 + (avg && avg > 14 ? 10 : 0),
    ),
  );
  const topCategory = [...a.categories.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
  return {
    key,
    label: a.label,
    building: a.building,
    total: a.total,
    open: a.open,
    repeats,
    avgDaysToClose: avg,
    lastReportedDays: lastDays,
    topCategory,
    cost: Math.round(a.cost * 100) / 100,
    riskScore,
  };
}

/**
 * Maintenance demand intelligence: which rooms, items, common areas and services
 * drive maintenance load. Scoped by row-level security to the caller's buildings.
 */
export const getMaintenanceIntel = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { months?: number; accommodationId?: string } | undefined) => ({
    months: Math.min(36, Math.max(1, Number(data?.months ?? 12))),
    accommodationId:
      data?.accommodationId && data.accommodationId !== "all" ? data.accommodationId : undefined,
  }))
  .handler(async ({ context, data }): Promise<{ intel: MaintenanceIntel; analysis: string }> => {
    const supabase = context.supabase;
    const from = new Date(Date.now() - data.months * 30 * DAY).toISOString();

    let q = supabase
      .from("maintenance_requests")
      .select(
        "id, accommodation_id, room_id, category, status, priority, area_type, common_area, created_at, completed_at, final_cost, quoted_cost, assigned_provider_id",
      )
      .gte("created_at", from)
      .order("created_at", { ascending: false })
      .limit(5000);
    if (data.accommodationId) q = q.eq("accommodation_id", data.accommodationId);
    const { data: reqs, error } = await q;
    if (error) throw error;
    const requests = reqs ?? [];

    const accIds = [...new Set(requests.map((r) => r.accommodation_id))];
    const roomIds = [...new Set(requests.map((r) => r.room_id).filter(Boolean))] as string[];
    const providerIds = [
      ...new Set(requests.map((r) => r.assigned_provider_id).filter(Boolean)),
    ] as string[];

    const [accsRes, roomsRes, provRes] = await Promise.all([
      accIds.length
        ? supabase.from("accommodations").select("id, name").in("id", accIds)
        : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
      roomIds.length
        ? supabase.from("rooms").select("id, room_number, accommodation_id").in("id", roomIds)
        : Promise.resolve({
            data: [] as Array<{ id: string; room_number: string; accommodation_id: string }>,
          }),
      providerIds.length
        ? supabase.from("service_providers").select("id, name, trade").in("id", providerIds)
        : Promise.resolve({
            data: [] as Array<{ id: string; name: string; trade: string | null }>,
          }),
    ]);

    const accName = new Map((accsRes.data ?? []).map((a) => [a.id, a.name]));
    const roomInfo = new Map((roomsRes.data ?? []).map((r) => [r.id, r]));
    const provInfo = new Map((provRes.data ?? []).map((p) => [p.id, p]));

    const nowIso = new Date().toISOString();
    const now = Date.now();
    const isOpen = (r: { status: string | null; completed_at: string | null }) =>
      !r.completed_at &&
      r.status !== "completed" &&
      r.status !== "cancelled" &&
      r.status !== "paid";

    const roomAgg = new Map<string, Agg>();
    const buildingAgg = new Map<string, Agg & { urgent: number }>();
    const areaAgg = new Map<string, Agg>();
    const catAgg = new Map<
      string,
      { total: number; open: number; cost: number; closeDays: number[]; urgent: number }
    >();
    const provAgg = new Map<
      string,
      { jobs: number; open: number; cost: number; closeDays: number[] }
    >();
    const trendMap = new Map<string, { total: number; completed: number }>();

    let totalCost = 0;
    let openTotal = 0;
    let urgentTotal = 0;
    const allCloseDays: number[] = [];

    for (const r of requests) {
      const building = accName.get(r.accommodation_id) ?? "Unknown building";
      const open = isOpen(r);
      const cost = Number(r.final_cost ?? r.quoted_cost ?? 0) || 0;
      const closed = r.completed_at ? daysBetween(r.created_at, r.completed_at) : null;
      const category = String(r.category ?? "other");
      const created = new Date(r.created_at).getTime();

      totalCost += cost;
      if (open) openTotal += 1;
      if (r.priority === "urgent") urgentTotal += 1;
      if (closed !== null) allCloseDays.push(closed);

      const b = buildingAgg.get(r.accommodation_id) ?? {
        ...emptyAgg(building, building),
        urgent: 0,
      };
      b.total += 1;
      if (open) b.open += 1;
      if (r.priority === "urgent") b.urgent += 1;
      b.cost += cost;
      if (closed !== null) b.closeDays.push(closed);
      b.categories.set(category, (b.categories.get(category) ?? 0) + 1);
      if (created > b.lastReported) b.lastReported = created;
      buildingAgg.set(r.accommodation_id, b);

      const bucket = r.created_at.slice(0, 7);
      const t = trendMap.get(bucket) ?? { total: 0, completed: 0 };
      t.total += 1;
      if (r.completed_at) t.completed += 1;
      trendMap.set(bucket, t);

      const target =
        r.area_type === "common_area" || !r.room_id
          ? (() => {
              const label =
                r.common_area?.trim() || (r.room_id ? "Room (unnamed)" : "Unspecified common area");
              const key = `${r.accommodation_id}:${label.toLowerCase()}`;
              const agg = areaAgg.get(key) ?? emptyAgg(label, building);
              areaAgg.set(key, agg);
              return agg;
            })()
          : (() => {
              const room = roomInfo.get(r.room_id as string);
              const label = room ? `Room ${room.room_number}` : "Room (removed)";
              const key = r.room_id as string;
              const agg = roomAgg.get(key) ?? emptyAgg(label, building);
              roomAgg.set(key, agg);
              return agg;
            })();

      target.total += 1;
      if (open) target.open += 1;
      target.cost += cost;
      if (closed !== null) target.closeDays.push(closed);
      target.categories.set(category, (target.categories.get(category) ?? 0) + 1);
      if (created > target.lastReported) target.lastReported = created;

      const c = catAgg.get(category) ?? { total: 0, open: 0, cost: 0, closeDays: [], urgent: 0 };
      c.total += 1;
      if (open) c.open += 1;
      if (r.priority === "urgent") c.urgent += 1;
      c.cost += cost;
      if (closed !== null) c.closeDays.push(closed);
      catAgg.set(category, c);

      if (r.assigned_provider_id) {
        const p = provAgg.get(r.assigned_provider_id) ?? {
          jobs: 0,
          open: 0,
          cost: 0,
          closeDays: [],
        };
        p.jobs += 1;
        if (open) p.open += 1;
        p.cost += cost;
        if (closed !== null) p.closeDays.push(closed);
        provAgg.set(r.assigned_provider_id, p);
      }
    }

    const avgOf = (arr: number[]) =>
      arr.length ? round1(arr.reduce((s, d) => s + d, 0) / arr.length) : null;

    const intel: MaintenanceIntel = {
      window: { months: data.months, from: from.slice(0, 10) },
      totals: {
        requests: requests.length,
        open: openTotal,
        urgent: urgentTotal,
        avgDaysToClose: avgOf(allCloseDays),
        cost: Math.round(totalCost * 100) / 100,
        roomsAffected: roomAgg.size,
      },
      buildings: [...buildingAgg.entries()]
        .map(([id, a]) => {
          const h = toHotspot(id, a, now);
          return {
            id,
            building: a.label,
            total: a.total,
            open: a.open,
            closed: a.total - a.open,
            urgent: a.urgent,
            repeats: h.repeats,
            avgDaysToClose: h.avgDaysToClose,
            cost: h.cost,
            topCategory: h.topCategory,
            topCategoryCount: h.topCategory ? (a.categories.get(h.topCategory) ?? 0) : 0,
            riskScore: h.riskScore,
          };
        })
        .sort((a, b) => b.total - a.total || b.open - a.open),
      rooms: [...roomAgg.entries()]
        .map(([k, a]) => toHotspot(k, a, now))
        .sort((a, b) => b.riskScore - a.riskScore || b.total - a.total)
        .slice(0, 25),
      commonAreas: [...areaAgg.entries()]
        .map(([k, a]) => toHotspot(k, a, now))
        .sort((a, b) => b.riskScore - a.riskScore || b.total - a.total)
        .slice(0, 25),
      categories: [...catAgg.entries()]
        .map(([category, c]) => ({
          category,
          total: c.total,
          open: c.open,
          urgent: c.urgent,
          cost: Math.round(c.cost * 100) / 100,
          avgDaysToClose: avgOf(c.closeDays),
        }))
        .sort((a, b) => b.total - a.total),
      providers: [...provAgg.entries()]
        .map(([id, p]) => ({
          provider: provInfo.get(id)?.name ?? "Unassigned provider",
          trade: provInfo.get(id)?.trade ?? null,
          jobs: p.jobs,
          open: p.open,
          cost: Math.round(p.cost * 100) / 100,
          avgDaysToClose: avgOf(p.closeDays),
        }))
        .sort((a, b) => b.jobs - a.jobs),
      trend: [...trendMap.entries()]
        .map(([month, v]) => ({ month, ...v }))
        .sort((a, b) => a.month.localeCompare(b.month)),
    };

    if (requests.length === 0) {
      return {
        intel,
        analysis:
          "No maintenance requests were logged in this period, so there is nothing to analyse yet.",
      };
    }

    const key = process.env["LOVABLE_API_KEY"];
    if (!key)
      return {
        intel,
        analysis: "The analysis service is not configured, so only the metrics are shown.",
      };

    const compact = {
      window: intel.window,
      totals: intel.totals,
      buildings: intel.buildings.slice(0, 10),
      topRooms: intel.rooms.slice(0, 10),
      topCommonAreas: intel.commonAreas.slice(0, 8),
      categories: intel.categories,
      providers: intel.providers.slice(0, 8),
      trend: intel.trend,
      generatedAt: nowIso,
    };

    const prompt = [
      "You are a facilities analyst for South African student accommodation.",
      "Analyse the maintenance JSON below and predict where demand is building.",
      "Return plain text (no markdown symbols) with these sections, each heading on its own line:",
      "DEMAND: rank the buildings by maintenance load, naming open vs closed counts, then the worst rooms, with numbers.",
      "ITEMS: which item categories drive the load and how fast they close.",
      "COMMON AREAS: pressure points in shared spaces and services.",
      "FORECAST: up to three bullet lines starting with '- ' predicting the next 60-90 days.",
      "ACTIONS: up to three bullet lines starting with '- ', each concrete and doable this month.",
      "Maximum 220 words. Use the real numbers, never invent rooms.",
      JSON.stringify(compact),
    ].join("\n");

    try {
      // TODO(bedrock-streaming): this analysis streams SSE deltas from the gateway;
      // the Bedrock adapter cannot stream, so this path stays on the gateway for now.
      const res = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Lovable-API-Key": key,
          "X-Lovable-AIG-SDK": "fetch",
        },
        body: JSON.stringify({
          model: "openai/gpt-5.6-sol",
          input: prompt,
          stream: true,
          reasoning: { effort: "low", summary: "auto" },
        }),
      });
      if (res.status === 429)
        return {
          intel,
          analysis: "The analysis is rate limited right now — please try again shortly.",
        };
      if (res.status === 402)
        return {
          intel,
          analysis: "Analysis credits are exhausted. Top up credits to run the analysis.",
        };
      if (!res.ok || !res.body)
        return { intel, analysis: `The analysis could not be generated (${res.status}).` };

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let text = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const evt = JSON.parse(payload);
            if (evt.type === "response.output_text.delta" && typeof evt.delta === "string")
              text += evt.delta;
          } catch {
            /* partial SSE event */
          }
        }
      }
      return {
        intel,
        analysis: text.trim() || "The service returned no analysis text. Try again.",
      };
    } catch (e) {
      return { intel, analysis: `The analysis could not be generated: ${(e as Error).message}` };
    }
  });
