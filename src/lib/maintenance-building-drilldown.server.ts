import type { SupabaseClient } from "@supabase/supabase-js";

const DAY = 86_400_000;
const round1 = (n: number) => Math.round(n * 10) / 10;
const money2 = (n: number) => Math.round(n * 100) / 100;

export type DrillRow = {
  key: string;
  label: string;
  sublabel: string | null;
  total: number;
  open: number;
  closed: number;
  urgent: number;
  cost: number;
  avgDaysToClose: number | null;
  lastReportedDays: number | null;
};

export type BuildingDrilldown = {
  accommodationId: string;
  building: string;
  window: { months: number; from: string };
  totals: {
    total: number;
    open: number;
    closed: number;
    urgent: number;
    cost: number;
    avgDaysToClose: number | null;
  };
  rooms: DrillRow[];
  commonAreas: DrillRow[];
  items: DrillRow[];
  services: DrillRow[];
  recentOpen: Array<{
    id: string;
    title: string;
    location: string;
    category: string;
    priority: string;
    status: string;
    ageDays: number;
  }>;
};

type Bucket = {
  label: string;
  sublabel: string | null;
  total: number;
  open: number;
  urgent: number;
  cost: number;
  closeDays: number[];
  lastReported: number;
};

const newBucket = (label: string, sublabel: string | null): Bucket => ({
  label,
  sublabel,
  total: 0,
  open: 0,
  urgent: 0,
  cost: 0,
  closeDays: [],
  lastReported: 0,
});

const finish = (map: Map<string, Bucket>, now: number): DrillRow[] =>
  [...map.entries()]
    .map(([key, b]) => ({
      key,
      label: b.label,
      sublabel: b.sublabel,
      total: b.total,
      open: b.open,
      closed: b.total - b.open,
      urgent: b.urgent,
      cost: money2(b.cost),
      avgDaysToClose: b.closeDays.length
        ? round1(b.closeDays.reduce((s, d) => s + d, 0) / b.closeDays.length)
        : null,
      lastReportedDays: b.lastReported ? round1((now - b.lastReported) / DAY) : null,
    }))
    .sort((a, b) => b.open - a.open || b.urgent - a.urgent || b.total - a.total)
    .slice(0, 30);

/**
 * Breaks one building's maintenance load down into the rooms, common areas,
 * item categories and service providers driving its open, closed and urgent
 * counts. Runs with the caller's RLS scope.
 */
export async function buildBuildingDrilldown(
  supabase: SupabaseClient,
  accommodationId: string,
  months: number,
): Promise<BuildingDrilldown> {
  const from = new Date(Date.now() - months * 30 * DAY).toISOString();

  const { data: reqs, error } = await supabase
    .from("maintenance_requests")
    .select(
      "id, title, description, room_id, category, status, priority, area_type, common_area, created_at, completed_at, final_cost, quoted_cost, assigned_provider_id",
    )
    .eq("accommodation_id", accommodationId)
    .gte("created_at", from)
    .order("created_at", { ascending: false })
    .limit(3000);
  if (error) throw error;
  const requests = reqs ?? [];

  const roomIds = [...new Set(requests.map((r) => r.room_id).filter(Boolean))] as string[];
  const providerIds = [
    ...new Set(requests.map((r) => r.assigned_provider_id).filter(Boolean)),
  ] as string[];

  const [accRes, roomsRes, provRes] = await Promise.all([
    supabase.from("accommodations").select("id, name").eq("id", accommodationId).maybeSingle(),
    roomIds.length
      ? supabase.from("rooms").select("id, room_number, room_type").in("id", roomIds)
      : Promise.resolve({
          data: [] as Array<{ id: string; room_number: string; room_type: string | null }>,
        }),
    providerIds.length
      ? supabase.from("service_providers").select("id, name, trade").in("id", providerIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string; trade: string | null }> }),
  ]);

  const roomInfo = new Map((roomsRes.data ?? []).map((r) => [r.id, r]));
  const provInfo = new Map((provRes.data ?? []).map((p) => [p.id, p]));

  const now = Date.now();
  const isOpen = (r: { status: string | null; completed_at: string | null }) =>
    !r.completed_at && r.status !== "completed" && r.status !== "cancelled" && r.status !== "paid";

  const rooms = new Map<string, Bucket>();
  const areas = new Map<string, Bucket>();
  const items = new Map<string, Bucket>();
  const services = new Map<string, Bucket>();

  let total = 0;
  let open = 0;
  let urgent = 0;
  let cost = 0;
  const closeDays: number[] = [];

  const bump = (
    b: Bucket,
    r: (typeof requests)[number],
    o: boolean,
    c: number,
    closed: number | null,
  ) => {
    b.total += 1;
    if (o) b.open += 1;
    if (r.priority === "urgent") b.urgent += 1;
    b.cost += c;
    if (closed !== null) b.closeDays.push(closed);
    const created = new Date(r.created_at).getTime();
    if (created > b.lastReported) b.lastReported = created;
  };

  for (const r of requests) {
    const o = isOpen(r);
    const c = Number(r.final_cost ?? r.quoted_cost ?? 0) || 0;
    const closed = r.completed_at
      ? Math.max(0, (new Date(r.completed_at).getTime() - new Date(r.created_at).getTime()) / DAY)
      : null;

    total += 1;
    if (o) open += 1;
    if (r.priority === "urgent") urgent += 1;
    cost += c;
    if (closed !== null) closeDays.push(closed);

    if (r.area_type === "common_area" || !r.room_id) {
      const label = r.common_area?.trim() || "Unspecified common area";
      const key = label.toLowerCase();
      const b = areas.get(key) ?? newBucket(label, "Common area");
      areas.set(key, b);
      bump(b, r, o, c, closed);
    } else {
      const room = roomInfo.get(r.room_id);
      const key = r.room_id;
      const b =
        rooms.get(key) ??
        newBucket(room ? `Room ${room.room_number}` : "Room (removed)", room?.room_type ?? null);
      rooms.set(key, b);
      bump(b, r, o, c, closed);
    }

    const cat = String(r.category ?? "other");
    const ib = items.get(cat) ?? newBucket(cat, null);
    items.set(cat, ib);
    bump(ib, r, o, c, closed);

    const pid = r.assigned_provider_id ?? "unassigned";
    const p = r.assigned_provider_id ? provInfo.get(r.assigned_provider_id) : null;
    const sb = services.get(pid) ?? newBucket(p?.name ?? "Not yet assigned", p?.trade ?? null);
    services.set(pid, sb);
    bump(sb, r, o, c, closed);
  }

  const recentOpen = requests
    .filter((r) => isOpen(r))
    .sort((a, b) => {
      const pa = a.priority === "urgent" ? 0 : 1;
      const pb = b.priority === "urgent" ? 0 : 1;
      return pa - pb || new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    })
    .slice(0, 15)
    .map((r) => {
      const room = r.room_id ? roomInfo.get(r.room_id) : null;
      return {
        id: r.id,
        title: r.title || r.description?.slice(0, 80) || "Maintenance request",
        location: room ? `Room ${room.room_number}` : r.common_area?.trim() || "Common area",
        category: String(r.category ?? "other"),
        priority: String(r.priority ?? "medium"),
        status: String(r.status ?? "open"),
        ageDays: round1((now - new Date(r.created_at).getTime()) / DAY),
      };
    });

  return {
    accommodationId,
    building: accRes.data?.name ?? "Building",
    window: { months, from: from.slice(0, 10) },
    totals: {
      total,
      open,
      closed: total - open,
      urgent,
      cost: money2(cost),
      avgDaysToClose: closeDays.length
        ? round1(closeDays.reduce((s, d) => s + d, 0) / closeDays.length)
        : null,
    },
    rooms: finish(rooms, now),
    commonAreas: finish(areas, now),
    items: finish(items, now),
    services: finish(services, now),
    recentOpen,
  };
}
