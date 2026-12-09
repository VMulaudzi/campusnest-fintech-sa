import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type { BuildingStat } from "@/lib/maintenance-insights.functions";

export type BuildingRankingFilters = {
  accommodationId?: string;
  campusId?: string;
  from?: string;
  to?: string;
  categories?: string[];
  priorities?: string[];
};

export type BuildingRanking = {
  buildings: BuildingStat[];
  totals: { requests: number; open: number; urgent: number; cost: number; buildings: number };
  appliedFrom: string | null;
  appliedTo: string | null;
};

const DAY = 86_400_000;
const round1 = (n: number) => Math.round(n * 10) / 10;
const clean = (v: unknown) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s && s !== "all" ? s : undefined;
};
const cleanList = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : [];

/**
 * Buildings ranked by maintenance demand with campus, date range, category and
 * urgency filters applied before ranking. Row-level security scopes the rows to
 * the caller's buildings.
 */
export const getBuildingRanking = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: BuildingRankingFilters | undefined) => ({
    accommodationId: clean(data?.accommodationId),
    campusId: clean(data?.campusId),
    from: clean(data?.from),
    to: clean(data?.to),
    categories: cleanList(data?.categories),
    priorities: cleanList(data?.priorities),
  }))
  .handler(async ({ context, data }): Promise<BuildingRanking> => {
    const supabase = context.supabase;

    // Buildings the caller can see, optionally narrowed to one campus.
    let accQ = supabase.from("accommodations").select("id, name, campus_id");
    if (data.campusId) accQ = accQ.eq("campus_id", data.campusId);
    if (data.accommodationId) accQ = accQ.eq("id", data.accommodationId);
    const { data: accs, error: accErr } = await accQ;
    if (accErr) throw accErr;
    const allowed = accs ?? [];
    const accName = new Map(allowed.map((a) => [a.id, a.name]));

    if (allowed.length === 0) {
      return {
        buildings: [],
        totals: { requests: 0, open: 0, urgent: 0, cost: 0, buildings: 0 },
        appliedFrom: data.from ?? null,
        appliedTo: data.to ?? null,
      };
    }

    let q = supabase
      .from("maintenance_requests")
      .select(
        "id, accommodation_id, category, status, priority, created_at, completed_at, final_cost, quoted_cost",
      )
      .in(
        "accommodation_id",
        allowed.map((a) => a.id),
      )
      .order("created_at", { ascending: false })
      .limit(5000);
    if (data.from) q = q.gte("created_at", new Date(data.from).toISOString());
    if (data.to) q = q.lte("created_at", new Date(`${data.to}T23:59:59.999Z`).toISOString());
    if (data.categories.length) q = q.in("category", data.categories as never[]);
    if (data.priorities.length) q = q.in("priority", data.priorities as never[]);

    const { data: reqs, error } = await q;
    if (error) throw error;
    const requests = reqs ?? [];

    const isOpen = (r: { status: string | null; completed_at: string | null }) =>
      !r.completed_at &&
      r.status !== "completed" &&
      r.status !== "cancelled" &&
      r.status !== "paid";

    type Agg = {
      total: number;
      open: number;
      urgent: number;
      cost: number;
      closeDays: number[];
      categories: Map<string, number>;
      lastReported: number;
    };
    const agg = new Map<string, Agg>();
    let openTotal = 0;
    let urgentTotal = 0;
    let costTotal = 0;

    for (const r of requests) {
      const a = agg.get(r.accommodation_id) ?? {
        total: 0,
        open: 0,
        urgent: 0,
        cost: 0,
        closeDays: [],
        categories: new Map<string, number>(),
        lastReported: 0,
      };
      const open = isOpen(r);
      const cost = Number(r.final_cost ?? r.quoted_cost ?? 0) || 0;
      const category = String(r.category ?? "other");
      const created = new Date(r.created_at).getTime();

      a.total += 1;
      if (open) {
        a.open += 1;
        openTotal += 1;
      }
      if (r.priority === "urgent") {
        a.urgent += 1;
        urgentTotal += 1;
      }
      a.cost += cost;
      costTotal += cost;
      if (r.completed_at) {
        a.closeDays.push(Math.max(0, (new Date(r.completed_at).getTime() - created) / DAY));
      }
      a.categories.set(category, (a.categories.get(category) ?? 0) + 1);
      if (created > a.lastReported) a.lastReported = created;
      agg.set(r.accommodation_id, a);
    }

    const now = Date.now();
    const buildings: BuildingStat[] = [...agg.entries()]
      .map(([id, a]) => {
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
          id,
          building: accName.get(id) ?? "Unknown building",
          total: a.total,
          open: a.open,
          closed: a.total - a.open,
          urgent: a.urgent,
          repeats,
          avgDaysToClose: avg,
          cost: Math.round(a.cost * 100) / 100,
          topCategory,
          topCategoryCount: topCategory ? (a.categories.get(topCategory) ?? 0) : 0,
          riskScore,
        };
      })
      .sort((a, b) => b.total - a.total || b.open - a.open);

    return {
      buildings,
      totals: {
        requests: requests.length,
        open: openTotal,
        urgent: urgentTotal,
        cost: Math.round(costTotal * 100) / 100,
        buildings: buildings.length,
      },
      appliedFrom: data.from ?? null,
      appliedTo: data.to ?? null,
    };
  });
