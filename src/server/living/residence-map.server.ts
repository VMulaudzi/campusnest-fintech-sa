import type { SupabaseClient } from "@supabase/supabase-js";
import { rateSpeed, type SpeedRating } from "@/lib/internet-speed.server";
import { geocodeAddress, type GeocodeResponse } from "@/server/integrations/maps.server";

export type ResidencePin = {
  id: string;
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  occupancy: {
    rooms: number;
    beds: number;
    occupied: number;
    vacant: number;
    ratePct: number | null;
  };
  maintenance: {
    open: number;
    urgent: number;
    completed: number;
    oldestOpenDays: number | null;
  };
  internet: {
    tests: number;
    medianDownload: number | null;
    medianUpload: number | null;
    rating: SpeedRating;
    lastTestedAt: string | null;
    networks: Array<{
      ssid: string;
      accessPoint: string;
      tests: number;
      avgDownload: number | null;
      avgUpload: number | null;
    }>;
  };
  payments: {
    releases: number;
    amount: number;
    lastReleasedAt: string | null;
  };
};

export type ResidenceMapData = {
  windowDays: number;
  totals: {
    residences: number;
    mapped: number;
    beds: number;
    occupied: number;
    openMaintenance: number;
    releaseAmount: number;
    poorInternet: number;
  };
  residences: ResidencePin[];
};

const num = (v: unknown): number => (v == null ? 0 : Number(v));
const round1 = (v: number) => Math.round(v * 10) / 10;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return round1(s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2);
}

/** Average download/upload grouped by the WiFi network and access point tested. */
function summariseNetworks(
  tests: Array<{
    download_mbps: number | string;
    upload_mbps: number | string | null;
    wifi_ssid: string | null;
    access_point: string | null;
  }>,
) {
  const groups = new Map<
    string,
    { ssid: string; accessPoint: string; downs: number[]; ups: number[] }
  >();
  for (const t of tests) {
    const ssid = t.wifi_ssid?.trim() || "Not named";
    const accessPoint = t.access_point?.trim() || "Not named";
    const key = `${ssid}|${accessPoint}`;
    const g = groups.get(key) ?? { ssid, accessPoint, downs: [], ups: [] };
    const down = Number(t.download_mbps);
    if (Number.isFinite(down)) g.downs.push(down);
    const up = t.upload_mbps == null ? null : Number(t.upload_mbps);
    if (up != null && Number.isFinite(up)) g.ups.push(up);
    groups.set(key, g);
  }
  const avg = (v: number[]) => (v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : null);
  return [...groups.values()]
    .map((g) => ({
      ssid: g.ssid,
      accessPoint: g.accessPoint,
      tests: g.downs.length,
      avgDownload: avg(g.downs),
      avgUpload: avg(g.ups),
    }))
    .sort((a, b) => b.tests - a.tests)
    .slice(0, 6);
}

/**
 * One row per residence the signed-in user may see (row-level security does the
 * scoping): occupancy, maintenance, internet and student payment releases.
 */
export async function buildResidenceMap(
  supabase: SupabaseClient,
  windowDays = 30,
): Promise<ResidenceMapData> {
  const since = new Date(Date.now() - windowDays * 86_400_000).toISOString();

  const accs = await supabase
    .from("accommodations")
    .select("id, name, address, latitude, longitude")
    .order("name")
    .limit(500);
  if (accs.error) throw new Error(accs.error.message);

  const residences = (accs.data ?? []) as Array<{
    id: string;
    name: string;
    address: string | null;
    latitude: number | string | null;
    longitude: number | string | null;
  }>;
  const ids = residences.map((a) => a.id);
  if (ids.length === 0) {
    return {
      windowDays,
      totals: {
        residences: 0,
        mapped: 0,
        beds: 0,
        occupied: 0,
        openMaintenance: 0,
        releaseAmount: 0,
        poorInternet: 0,
      },
      residences: [],
    };
  }

  const [roomsRes, maintRes, speedRes] = await Promise.all([
    supabase.from("rooms").select("id, accommodation_id, capacity").in("accommodation_id", ids),
    supabase
      .from("maintenance_requests")
      .select("id, accommodation_id, status, priority, created_at, completed_at")
      .in("accommodation_id", ids)
      .limit(5000),
    supabase
      .from("internet_speed_tests")
      .select("accommodation_id, created_at, download_mbps, upload_mbps, wifi_ssid, access_point")
      .in("accommodation_id", ids)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(5000),
  ]);

  const rooms = (roomsRes.data ?? []) as Array<{
    id: string;
    accommodation_id: string;
    capacity: number | null;
  }>;
  const roomIds = rooms.map((r) => r.id);

  const allocRes = roomIds.length
    ? await supabase
        .from("allocations")
        .select("id, room_id, student_id, status")
        .in("room_id", roomIds)
        .eq("status", "active")
        .limit(5000)
    : {
        data: [] as Array<{ id: string; room_id: string; student_id: string; status: string }>,
        error: null,
      };

  const allocs = (allocRes.data ?? []) as Array<{
    id: string;
    room_id: string;
    student_id: string;
  }>;
  const roomToAcc = new Map(rooms.map((r) => [r.id, r.accommodation_id]));
  const studentToAcc = new Map<string, string>();
  for (const a of allocs) {
    const acc = roomToAcc.get(a.room_id);
    if (acc) studentToAcc.set(a.student_id, acc);
  }

  // Student payment releases are only readable by finance/admin/funder roles —
  // providers simply see zero here, which is intentional.
  let payouts: Array<{
    student_id: string | null;
    net_amount: number | string | null;
    released_at: string | null;
  }> = [];
  if (studentToAcc.size > 0) {
    const payRes = await supabase
      .from("pay_student_payouts")
      .select("student_id, net_amount, released_at, status")
      .in("student_id", [...studentToAcc.keys()].slice(0, 1000))
      .not("released_at", "is", null)
      .gte("released_at", since)
      .limit(5000);
    payouts = (payRes.data ?? []) as typeof payouts;
  }

  const maint = (maintRes.data ?? []) as Array<{
    accommodation_id: string;
    status: string;
    priority: string;
    created_at: string;
    completed_at: string | null;
  }>;
  const speeds = (speedRes.data ?? []) as Array<{
    accommodation_id: string;
    created_at: string;
    download_mbps: number | string;
    upload_mbps: number | string | null;
    wifi_ssid: string | null;
    access_point: string | null;
  }>;

  const openStatuses = new Set(["open", "assigned", "in_progress", "awaiting_parts"]);

  const pins: ResidencePin[] = residences.map((a) => {
    const accRooms = rooms.filter((r) => r.accommodation_id === a.id);
    const beds = accRooms.reduce((sum, r) => sum + (r.capacity ?? 1), 0);
    const occupied = allocs.filter((al) => roomToAcc.get(al.room_id) === a.id).length;

    const accMaint = maint.filter((m) => m.accommodation_id === a.id);
    const open = accMaint.filter((m) => openStatuses.has(m.status));
    const oldest = open.reduce<number | null>((oldestDays, m) => {
      const days = Math.floor((Date.now() - new Date(m.created_at).getTime()) / 86_400_000);
      return oldestDays == null || days > oldestDays ? days : oldestDays;
    }, null);

    const accSpeeds = speeds.filter((s) => s.accommodation_id === a.id);
    const downloads = accSpeeds
      .map((s) => Number(s.download_mbps))
      .filter((v) => Number.isFinite(v));
    const uploads = accSpeeds
      .map((s) => (s.upload_mbps == null ? null : Number(s.upload_mbps)))
      .filter((v): v is number => v != null && Number.isFinite(v));
    const medDown = median(downloads);

    const accPayouts = payouts.filter(
      (p) => p.student_id && studentToAcc.get(p.student_id) === a.id,
    );
    const amount = accPayouts.reduce((sum, p) => sum + num(p.net_amount), 0);
    const lastReleasedAt =
      accPayouts
        .map((p) => p.released_at)
        .filter((v): v is string => Boolean(v))
        .sort()
        .at(-1) ?? null;

    return {
      id: a.id,
      name: a.name,
      address: a.address,
      latitude: a.latitude == null ? null : Number(a.latitude),
      longitude: a.longitude == null ? null : Number(a.longitude),
      occupancy: {
        rooms: accRooms.length,
        beds,
        occupied,
        vacant: Math.max(0, beds - occupied),
        ratePct: beds > 0 ? Math.round((occupied / beds) * 100) : null,
      },
      maintenance: {
        open: open.length,
        urgent: open.filter((m) => m.priority === "urgent" || m.priority === "high").length,
        completed: accMaint.filter((m) => m.completed_at && m.completed_at >= since).length,
        oldestOpenDays: oldest,
      },
      internet: {
        tests: accSpeeds.length,
        medianDownload: medDown,
        medianUpload: median(uploads),
        rating: rateSpeed(medDown),
        lastTestedAt: accSpeeds[0]?.created_at ?? null,
        networks: summariseNetworks(accSpeeds),
      },
      payments: {
        releases: accPayouts.length,
        amount: Math.round(amount * 100) / 100,
        lastReleasedAt,
      },
    };
  });

  return {
    windowDays,
    totals: {
      residences: pins.length,
      mapped: pins.filter((p) => p.latitude != null && p.longitude != null).length,
      beds: pins.reduce((s, p) => s + p.occupancy.beds, 0),
      occupied: pins.reduce((s, p) => s + p.occupancy.occupied, 0),
      openMaintenance: pins.reduce((s, p) => s + p.maintenance.open, 0),
      releaseAmount: Math.round(pins.reduce((s, p) => s + p.payments.amount, 0) * 100) / 100,
      poorInternet: pins.filter((p) => p.internet.rating === "poor").length,
    },
    residences: pins,
  };
}

/* ------------------------------ geocoding -------------------------------- */

type GeocodeResult = { id: string; name: string; ok: boolean; message: string };

/** Turn residence street addresses into map coordinates via Google Maps. */
export async function geocodeResidences(
  supabase: SupabaseClient,
  accommodationIds?: string[],
): Promise<GeocodeResult[]> {
  const mapsKey = process.env["GOOGLE_MAPS_API_KEY"];
  if (!mapsKey) {
    throw new Error("Google Maps is not connected yet, so addresses cannot be placed on the map.");
  }

  // Pins taken by GPS on site are authoritative — address lookups never overwrite them.
  let query = supabase
    .from("accommodations")
    .select("id, name, address, latitude, longitude")
    .or("location_source.is.null,location_source.neq.gps_on_site")
    .limit(60);
  if (accommodationIds?.length) query = query.in("id", accommodationIds.slice(0, 60));
  else query = query.is("latitude", null);

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as Array<{ id: string; name: string; address: string | null }>;
  const results: GeocodeResult[] = [];

  for (const row of rows) {
    if (!row.address?.trim()) {
      results.push({
        id: row.id,
        name: row.name,
        ok: false,
        message: "No street address captured",
      });
      continue;
    }
    const address = `${row.address}, South Africa`;
    let json: GeocodeResponse;
    try {
      json = await geocodeAddress(address);
    } catch (e) {
      console.error(`Geocoding failed: ${(e as Error).message}`);
      results.push({ id: row.id, name: row.name, ok: false, message: "Lookup failed" });
      continue;
    }
    const loc = json.results?.[0]?.geometry?.location;
    if (!loc) {
      results.push({ id: row.id, name: row.name, ok: false, message: "Address not found" });
      continue;
    }
    const upd = await supabase
      .from("accommodations")
      .update({
        latitude: loc.lat,
        longitude: loc.lng,
        geocoded_at: new Date().toISOString(),
        location_source: "address",
      })
      .eq("id", row.id);
    results.push(
      upd.error
        ? { id: row.id, name: row.name, ok: false, message: upd.error.message }
        : { id: row.id, name: row.name, ok: true, message: "Placed on the map" },
    );
  }

  return results;
}

/** Manually set or correct one residence's map position. */
export async function setResidenceLocation(
  supabase: SupabaseClient,
  accommodationId: string,
  latitude: number,
  longitude: number,
) {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)
    throw new Error("Enter a valid latitude.");
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)
    throw new Error("Enter a valid longitude.");
  const { error } = await supabase
    .from("accommodations")
    .update({ latitude, longitude, geocoded_at: new Date().toISOString() })
    .eq("id", accommodationId);
  if (error) throw new Error(error.message);
  return { ok: true };
}
