import type { SupabaseClient } from "@supabase/supabase-js";

/** Speed thresholds used across the student, provider and university views. */
export const SPEED_BANDS = {
  good: 25,
  fair: 10,
} as const;

export type SpeedRating = "good" | "fair" | "poor" | "unknown";

export function rateSpeed(downloadMbps: number | null): SpeedRating {
  if (downloadMbps == null) return "unknown";
  if (downloadMbps >= SPEED_BANDS.good) return "good";
  if (downloadMbps >= SPEED_BANDS.fair) return "fair";
  return "poor";
}

export type Satisfaction = "excellent" | "good" | "poor";

export type SpeedTestInput = {
  accommodationId: string;
  roomId?: string | null;
  downloadMbps: number;
  uploadMbps?: number | null;
  latencyMs?: number | null;
  jitterMs?: number | null;
  packetLossPct?: number | null;
  connectionType?: "wifi" | "ethernet" | "mobile";
  locationNote?: string | null;
  deviceLabel?: string | null;
  networkProvider?: string | null;
  wifiSsid?: string | null;
  accessPoint?: string | null;
  testerRole?: "student" | "provider" | "staff";
  source?: "in_app" | "manual";
  /** The tester's own verdict on the result — separate from the automatic speed rating. */
  satisfaction?: Satisfaction | null;
  /** Storage path of the Speedtest screenshot; required for manual entries. */
  screenshotPath?: string | null;
};

export type SpeedTestRow = {
  id: string;
  createdAt: string;
  accommodationId: string;
  building: string | null;
  room: string | null;
  downloadMbps: number;
  uploadMbps: number | null;
  latencyMs: number | null;
  jitterMs: number | null;
  packetLossPct: number | null;
  connectionType: string;
  locationNote: string | null;
  testerRole: string;
  rating: SpeedRating;
  satisfaction: Satisfaction | null;
};

const n = (v: unknown): number | null => (v == null || v === "" ? null : Number(v));
const round1 = (v: number) => Math.round(v * 10) / 10;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return round1(s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2);
}

/* ------------------------------ recording ------------------------------- */

export async function recordSpeedTest(
  supabase: SupabaseClient,
  userId: string,
  input: SpeedTestInput,
) {
  if (!input.accommodationId) throw new Error("Choose the residence the test was run in.");
  if (!Number.isFinite(input.downloadMbps) || input.downloadMbps <= 0) {
    throw new Error("The download speed could not be measured. Try the test again.");
  }
  const shot = input.screenshotPath?.trim() || null;
  if (input.source === "manual" && !shot) {
    throw new Error("Attach a screenshot of your Speedtest result.");
  }
  if (shot && !shot.startsWith(`${userId}/`)) throw new Error("Invalid screenshot.");

  // Link the test to the student record when the tester is a student.
  const student = await supabase.from("students").select("id").eq("user_id", userId).maybeSingle();

  const { data, error } = await supabase
    .from("internet_speed_tests")
    .insert({
      accommodation_id: input.accommodationId,
      room_id: input.roomId ?? null,
      student_id: input.testerRole === "student" ? (student.data?.id ?? null) : null,
      tested_by: userId,
      tester_role: input.testerRole ?? "student",
      download_mbps: round1(input.downloadMbps),
      upload_mbps: input.uploadMbps == null ? null : round1(input.uploadMbps),
      latency_ms: input.latencyMs == null ? null : round1(input.latencyMs),
      jitter_ms: input.jitterMs == null ? null : round1(input.jitterMs),
      packet_loss_pct: input.packetLossPct == null ? null : round1(input.packetLossPct),
      connection_type: input.connectionType ?? "wifi",
      location_note: input.locationNote?.trim() || null,
      device_label: input.deviceLabel?.trim() || null,
      network_provider: input.networkProvider?.trim() || null,
      wifi_ssid: input.wifiSsid?.trim() || null,
      access_point: input.accessPoint?.trim() || null,
      source: input.source ?? "in_app",
      satisfaction: input.satisfaction ?? null,
      screenshot_path: shot,
    })
    .select("id, created_at")
    .single();

  if (error) {
    if (error.code === "42501" || /row-level security/i.test(error.message)) {
      throw new Error(
        "You can only record a speed test for a residence you live in or manage. Ask your residence office to link you to the building.",
      );
    }
    throw new Error(error.message);
  }
  return { id: data.id as string, createdAt: data.created_at as string };
}

/* ------------------------------ my results ------------------------------ */

type TestRecord = {
  id: string;
  created_at: string;
  accommodation_id: string;
  room_id: string | null;
  download_mbps: number | string;
  upload_mbps: number | string | null;
  latency_ms: number | string | null;
  jitter_ms: number | string | null;
  packet_loss_pct: number | string | null;
  connection_type: string;
  location_note: string | null;
  tester_role: string;
  satisfaction: string | null;
};

async function labelMaps(supabase: SupabaseClient, accIds: string[], roomIds: string[]) {
  const [accs, rooms] = await Promise.all([
    accIds.length
      ? supabase.from("accommodations").select("id, name").in("id", accIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
    roomIds.length
      ? supabase.from("rooms").select("id, room_number").in("id", roomIds)
      : Promise.resolve({ data: [] as Array<{ id: string; room_number: string }> }),
  ]);
  return {
    buildings: new Map((accs.data ?? []).map((a) => [a.id, a.name])),
    rooms: new Map((rooms.data ?? []).map((r) => [r.id, r.room_number])),
  };
}

function toRow(
  r: TestRecord,
  buildings: Map<string, string>,
  rooms: Map<string, string>,
): SpeedTestRow {
  const download = Number(r.download_mbps);
  return {
    id: r.id,
    createdAt: r.created_at,
    accommodationId: r.accommodation_id,
    building: buildings.get(r.accommodation_id) ?? null,
    room: r.room_id ? (rooms.get(r.room_id) ?? null) : null,
    downloadMbps: download,
    uploadMbps: n(r.upload_mbps),
    latencyMs: n(r.latency_ms),
    jitterMs: n(r.jitter_ms),
    packetLossPct: n(r.packet_loss_pct),
    connectionType: r.connection_type,
    locationNote: r.location_note,
    testerRole: r.tester_role,
    rating: rateSpeed(download),
    satisfaction: (["excellent", "good", "poor"] as const).includes(r.satisfaction as never)
      ? (r.satisfaction as Satisfaction)
      : null,
  };
}

/** The residence (and room) the signed-in student currently lives in. */
export async function getMyResidence(supabase: SupabaseClient, userId: string) {
  const student = await supabase.from("students").select("id").eq("user_id", userId).maybeSingle();
  if (!student.data) return null;

  const alloc = await supabase
    .from("allocations")
    .select("room_id, bed_label, status, created_at")
    .eq("student_id", student.data.id)
    .in("status", ["active", "pending"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!alloc.data?.room_id) return null;

  const room = await supabase
    .from("rooms")
    .select("id, room_number, accommodation_id")
    .eq("id", alloc.data.room_id)
    .maybeSingle();
  if (!room.data) return null;

  const acc = await supabase
    .from("accommodations")
    .select("id, name, has_wifi")
    .eq("id", room.data.accommodation_id)
    .maybeSingle();

  return {
    accommodationId: room.data.accommodation_id as string,
    building: (acc.data?.name as string | undefined) ?? "Your residence",
    hasWifi: Boolean(acc.data?.has_wifi),
    roomId: room.data.id as string,
    room: room.data.room_number as string,
    bedLabel: (alloc.data.bed_label as string | null) ?? null,
  };
}

export async function listMyTests(supabase: SupabaseClient, userId: string, limit = 25) {
  const { data, error } = await supabase
    .from("internet_speed_tests")
    .select(
      "id, created_at, accommodation_id, room_id, download_mbps, upload_mbps, latency_ms, jitter_ms, packet_loss_pct, connection_type, location_note, tester_role, satisfaction",
    )
    .eq("tested_by", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as TestRecord[];
  const maps = await labelMaps(
    supabase,
    [...new Set(rows.map((r) => r.accommodation_id))],
    [...new Set(rows.map((r) => r.room_id).filter(Boolean) as string[])],
  );
  return rows.map((r) => toRow(r, maps.buildings, maps.rooms));
}

/** Residences the signed-in user may record a test against (providers, staff). */
export async function listTestableBuildings(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("accommodations")
    .select("id, name")
    .order("name")
    .limit(500);
  if (error) throw new Error(error.message);
  const ids = (data ?? []).map((a) => a.id as string);
  const rooms = ids.length
    ? await supabase.from("rooms").select("id, room_number, accommodation_id").in("accommodation_id", ids).order("room_number")
    : { data: [] as Array<{ id: string; room_number: string; accommodation_id: string }> };

  return (data ?? []).map((a) => ({
    id: a.id as string,
    name: a.name as string,
    rooms: ((rooms.data ?? []) as Array<{ id: string; room_number: string; accommodation_id: string }>)
      .filter((r) => r.accommodation_id === a.id)
      .map((r) => ({ id: r.id, label: r.room_number })),
  }));
}

/* ------------------------------- dashboard ------------------------------ */

export type BuildingSpeed = {
  accommodationId: string;
  building: string;
  tests: number;
  testers: number;
  medianDownload: number | null;
  medianUpload: number | null;
  medianLatency: number | null;
  worstDownload: number | null;
  bestDownload: number | null;
  belowFairPct: number;
  lastTestedAt: string | null;
  rating: SpeedRating;
  byConnection: Array<{ type: string; tests: number; medianDownload: number | null }>;
  rooms: Array<{ room: string; tests: number; medianDownload: number | null; rating: SpeedRating }>;
  weekly: Array<{ weekStart: string; tests: number; medianDownload: number | null }>;
};

export type InternetDashboard = {
  window: { days: number; from: string };
  totals: {
    buildings: number;
    tests: number;
    students: number;
    medianDownload: number | null;
    buildingsBelowFair: number;
  };
  buildings: BuildingSpeed[];
};

export async function buildInternetDashboard(
  supabase: SupabaseClient,
  days = 90,
): Promise<InternetDashboard> {
  const from = new Date(Date.now() - days * 86_400_000).toISOString();

  const { data, error } = await supabase
    .from("internet_speed_tests")
    .select(
      "id, created_at, accommodation_id, room_id, tested_by, tester_role, download_mbps, upload_mbps, latency_ms, connection_type",
    )
    .gte("created_at", from)
    .order("created_at", { ascending: false })
    .limit(5000);
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as Array<
    TestRecord & { tested_by: string }
  >;

  const maps = await labelMaps(
    supabase,
    [...new Set(rows.map((r) => r.accommodation_id))],
    [...new Set(rows.map((r) => r.room_id).filter(Boolean) as string[])],
  );

  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const list = groups.get(r.accommodation_id) ?? [];
    list.push(r);
    groups.set(r.accommodation_id, list);
  }

  const weekStart = (iso: string) => {
    const d = new Date(iso);
    const day = (d.getUTCDay() + 6) % 7; // Monday-based
    d.setUTCDate(d.getUTCDate() - day);
    return d.toISOString().slice(0, 10);
  };

  const buildings: BuildingSpeed[] = [...groups.entries()]
    .map(([accId, list]) => {
      const downloads = list.map((r) => Number(r.download_mbps)).filter((v) => Number.isFinite(v));
      const uploads = list.map((r) => n(r.upload_mbps)).filter((v): v is number => v != null);
      const latency = list.map((r) => n(r.latency_ms)).filter((v): v is number => v != null);

      const byConnection = [...new Set(list.map((r) => r.connection_type))].map((type) => {
        const sub = list.filter((r) => r.connection_type === type);
        return {
          type,
          tests: sub.length,
          medianDownload: median(sub.map((r) => Number(r.download_mbps))),
        };
      });

      const roomGroups = new Map<string, number[]>();
      for (const r of list) {
        const label = r.room_id ? (maps.rooms.get(r.room_id) ?? "Room") : "Common areas";
        roomGroups.set(label, [...(roomGroups.get(label) ?? []), Number(r.download_mbps)]);
      }

      const weekGroups = new Map<string, number[]>();
      for (const r of list) {
        const k = weekStart(r.created_at);
        weekGroups.set(k, [...(weekGroups.get(k) ?? []), Number(r.download_mbps)]);
      }

      const med = median(downloads);
      return {
        accommodationId: accId,
        building: maps.buildings.get(accId) ?? "Residence",
        tests: list.length,
        testers: new Set(list.map((r) => r.tested_by)).size,
        medianDownload: med,
        medianUpload: median(uploads),
        medianLatency: median(latency),
        worstDownload: downloads.length ? round1(Math.min(...downloads)) : null,
        bestDownload: downloads.length ? round1(Math.max(...downloads)) : null,
        belowFairPct: downloads.length
          ? Math.round((downloads.filter((v) => v < SPEED_BANDS.fair).length / downloads.length) * 100)
          : 0,
        lastTestedAt: list[0]?.created_at ?? null,
        rating: rateSpeed(med),
        byConnection: byConnection.sort((a, b) => b.tests - a.tests),
        rooms: [...roomGroups.entries()]
          .map(([room, vals]) => ({
            room,
            tests: vals.length,
            medianDownload: median(vals),
            rating: rateSpeed(median(vals)),
          }))
          .sort((a, b) => (a.medianDownload ?? 0) - (b.medianDownload ?? 0))
          .slice(0, 20),
        weekly: [...weekGroups.entries()]
          .map(([wk, vals]) => ({ weekStart: wk, tests: vals.length, medianDownload: median(vals) }))
          .sort((a, b) => a.weekStart.localeCompare(b.weekStart)),
      };
    })
    .sort((a, b) => (a.medianDownload ?? 0) - (b.medianDownload ?? 0));

  const allDownloads = rows.map((r) => Number(r.download_mbps));

  return {
    window: { days, from },
    totals: {
      buildings: buildings.length,
      tests: rows.length,
      students: new Set(rows.filter((r) => r.tester_role === "student").map((r) => r.tested_by)).size,
      medianDownload: median(allDownloads),
      buildingsBelowFair: buildings.filter((b) => b.rating === "poor").length,
    },
    buildings,
  };
}

/* ---------------------------------------------------------------------------
 * Targets and alerts
 * ------------------------------------------------------------------------ */

export type SpeedTarget = {
  id: string | null;
  accommodationId: string | null;
  building: string | null;
  targetDownloadMbps: number;
  intervalMinutes: number;
  minTests: number;
  isActive: boolean;
  notes: string | null;
  isDefault: boolean;
};

export type SpeedAlert = {
  id: string;
  accommodationId: string;
  building: string | null;
  windowStart: string;
  windowEnd: string;
  intervalMinutes: number;
  targetDownloadMbps: number;
  measuredDownloadMbps: number;
  testsCounted: number;
  status: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
};

type TargetRecord = {
  id: string;
  accommodation_id: string | null;
  target_download_mbps: number | string;
  interval_minutes: number;
  min_tests: number;
  is_active: boolean;
  notes: string | null;
};

const DEFAULT_TARGET = { target: 10, interval: 10, minTests: 1 };

function toTarget(r: TargetRecord, building: string | null): SpeedTarget {
  return {
    id: r.id,
    accommodationId: r.accommodation_id,
    building,
    targetDownloadMbps: Number(r.target_download_mbps),
    intervalMinutes: r.interval_minutes,
    minTests: r.min_tests,
    isActive: r.is_active,
    notes: r.notes,
    isDefault: r.accommodation_id == null,
  };
}

export async function listSpeedTargets(supabase: SupabaseClient): Promise<SpeedTarget[]> {
  const { data, error } = await supabase
    .from("internet_speed_targets")
    .select("id, accommodation_id, target_download_mbps, interval_minutes, min_tests, is_active, notes")
    .order("accommodation_id", { nullsFirst: true });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as TargetRecord[];
  const maps = await labelMaps(
    supabase,
    rows.map((r) => r.accommodation_id).filter(Boolean) as string[],
    [],
  );
  return rows.map((r) => toTarget(r, r.accommodation_id ? (maps.buildings.get(r.accommodation_id) ?? null) : null));
}

export async function saveSpeedTarget(
  supabase: SupabaseClient,
  userId: string,
  input: {
    accommodationId: string | null;
    targetDownloadMbps: number;
    intervalMinutes: number;
    minTests?: number;
    isActive?: boolean;
    notes?: string | null;
  },
) {
  if (!Number.isFinite(input.targetDownloadMbps) || input.targetDownloadMbps <= 0) {
    throw new Error("Enter a target speed greater than 0 Mbps.");
  }
  if (!Number.isInteger(input.intervalMinutes) || input.intervalMinutes < 1 || input.intervalMinutes > 1440) {
    throw new Error("Enter a checking interval between 1 minute and 24 hours.");
  }

  const payload = {
    accommodation_id: input.accommodationId,
    target_download_mbps: input.targetDownloadMbps,
    interval_minutes: input.intervalMinutes,
    min_tests: Math.max(1, Math.round(input.minTests ?? 1)),
    is_active: input.isActive ?? true,
    notes: input.notes?.trim() || null,
    created_by: userId,
  };

  const existing = await supabase
    .from("internet_speed_targets")
    .select("id")
    .filter("accommodation_id", input.accommodationId ? "eq" : "is", input.accommodationId ?? null)
    .maybeSingle();

  const { error } = existing.data?.id
    ? await supabase.from("internet_speed_targets").update(payload).eq("id", existing.data.id)
    : await supabase.from("internet_speed_targets").insert(payload);

  if (error) {
    if (error.code === "42501" || /row-level security/i.test(error.message)) {
      throw new Error("You can only change the internet target for residences you manage.");
    }
    throw new Error(error.message);
  }
  return { ok: true };
}

export async function deleteSpeedTarget(supabase: SupabaseClient, id: string) {
  const { error } = await supabase.from("internet_speed_targets").delete().eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true };
}

/** Group recent tests into fixed intervals and open an alert for every interval below target. */
export async function evaluateSpeedAlerts(supabase: SupabaseClient, lookbackHours = 168) {
  const targets = await listSpeedTargets(supabase);
  const fallback = targets.find((t) => t.isDefault && t.isActive) ?? null;
  const byBuilding = new Map(targets.filter((t) => t.accommodationId).map((t) => [t.accommodationId!, t]));

  const from = new Date(Date.now() - lookbackHours * 3_600_000).toISOString();
  const { data, error } = await supabase
    .from("internet_speed_tests")
    .select("accommodation_id, created_at, download_mbps")
    .gte("created_at", from)
    .order("created_at", { ascending: true })
    .limit(5000);
  if (error) throw new Error(error.message);

  type Bucket = { accId: string; start: Date; values: number[]; target: SpeedTarget };
  const buckets = new Map<string, Bucket>();

  for (const row of (data ?? []) as Array<{ accommodation_id: string; created_at: string; download_mbps: number | string }>) {
    const target = byBuilding.get(row.accommodation_id) ?? fallback;
    if (!target || !target.isActive) continue;
    const ms = target.intervalMinutes * 60_000;
    const start = new Date(Math.floor(new Date(row.created_at).getTime() / ms) * ms);
    const key = `${row.accommodation_id}|${start.toISOString()}|${target.intervalMinutes}`;
    const bucket = buckets.get(key) ?? { accId: row.accommodation_id, start, values: [], target };
    bucket.values.push(Number(row.download_mbps));
    buckets.set(key, bucket);
  }

  const breaches = [...buckets.values()]
    .map((b) => ({ ...b, measured: median(b.values) }))
    .filter(
      (b) =>
        b.values.length >= b.target.minTests &&
        b.measured != null &&
        b.measured < b.target.targetDownloadMbps,
    );

  if (breaches.length === 0) return { checked: buckets.size, opened: 0 };

  const rows = breaches.map((b) => ({
    accommodation_id: b.accId,
    window_start: b.start.toISOString(),
    window_end: new Date(b.start.getTime() + b.target.intervalMinutes * 60_000).toISOString(),
    interval_minutes: b.target.intervalMinutes,
    target_download_mbps: b.target.targetDownloadMbps,
    measured_download_mbps: b.measured!,
    tests_counted: b.values.length,
  }));

  const { data: inserted, error: insertError } = await supabase
    .from("internet_speed_alerts")
    .upsert(rows, { onConflict: "accommodation_id,window_start,interval_minutes", ignoreDuplicates: true })
    .select("id");
  if (insertError) throw new Error(insertError.message);

  return { checked: buckets.size, opened: (inserted ?? []).length };
}

export async function listSpeedAlerts(
  supabase: SupabaseClient,
  opts: { status?: "open" | "resolved" | "all"; days?: number } = {},
): Promise<SpeedAlert[]> {
  const from = new Date(Date.now() - (opts.days ?? 90) * 86_400_000).toISOString();
  let query = supabase
    .from("internet_speed_alerts")
    .select(
      "id, accommodation_id, window_start, window_end, interval_minutes, target_download_mbps, measured_download_mbps, tests_counted, status, resolved_at, resolution_note",
    )
    .gte("window_start", from)
    .order("window_start", { ascending: false })
    .limit(500);
  if (opts.status && opts.status !== "all") query = query.eq("status", opts.status);

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Array<{ accommodation_id: string }>;
  const maps = await labelMaps(supabase, [...new Set(rows.map((r) => r.accommodation_id))], []);

  return rows.map((r) => {
    const row = r as unknown as {
      id: string;
      accommodation_id: string;
      window_start: string;
      window_end: string;
      interval_minutes: number;
      target_download_mbps: number | string;
      measured_download_mbps: number | string;
      tests_counted: number;
      status: string;
      resolved_at: string | null;
      resolution_note: string | null;
    };
    return {
      id: row.id,
      accommodationId: row.accommodation_id,
      building: maps.buildings.get(row.accommodation_id) ?? null,
      windowStart: row.window_start,
      windowEnd: row.window_end,
      intervalMinutes: row.interval_minutes,
      targetDownloadMbps: Number(row.target_download_mbps),
      measuredDownloadMbps: Number(row.measured_download_mbps),
      testsCounted: row.tests_counted,
      status: row.status,
      resolvedAt: row.resolved_at,
      resolutionNote: row.resolution_note,
    };
  });
}

export async function resolveSpeedAlert(
  supabase: SupabaseClient,
  userId: string,
  id: string,
  note?: string | null,
) {
  const { error } = await supabase
    .from("internet_speed_alerts")
    .update({
      status: "resolved",
      resolved_at: new Date().toISOString(),
      resolved_by: userId,
      resolution_note: note?.trim() || null,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true };
}

/* ---------------------------------------------------------------------------
 * Aggregate trend: average download and upload per hour, day, week or month
 * ------------------------------------------------------------------------ */

export type TrendGranularity = "hour" | "day" | "week" | "month";

export type TrendBucket = {
  bucket: string;
  label: string;
  tests: number;
  avgDownload: number | null;
  avgUpload: number | null;
  medianDownload: number | null;
  minDownload: number | null;
  belowTargetPct: number;
};

export type SpeedTrend = {
  from: string;
  to: string;
  granularity: TrendGranularity;
  accommodationId: string | null;
  building: string | null;
  target: number;
  totals: {
    tests: number;
    avgDownload: number | null;
    avgUpload: number | null;
    belowTargetPct: number;
  };
  buckets: TrendBucket[];
};

function bucketKey(iso: string, granularity: TrendGranularity): string {
  const d = new Date(iso);
  if (granularity === "hour") return `${d.toISOString().slice(0, 13)}:00`;
  if (granularity === "day") return d.toISOString().slice(0, 10);
  if (granularity === "month") return `${d.toISOString().slice(0, 7)}-01`;
  const day = (d.getUTCDay() + 6) % 7; // Monday-based weeks
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}

function bucketLabel(key: string, granularity: TrendGranularity): string {
  const d = new Date(granularity === "hour" ? `${key}:00Z` : `${key}T00:00:00Z`);
  if (granularity === "hour")
    return d.toLocaleString("en-ZA", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  if (granularity === "month") return d.toLocaleString("en-ZA", { month: "long", year: "numeric" });
  if (granularity === "week")
    return `Week of ${d.toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" })}`;
  return d.toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" });
}

const mean = (values: number[]): number | null =>
  values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null;

export async function buildSpeedTrend(
  supabase: SupabaseClient,
  input: {
    from: string;
    to: string;
    granularity: TrendGranularity;
    accommodationId?: string | null;
    target?: number;
  },
): Promise<SpeedTrend> {
  const target = input.target && input.target > 0 ? input.target : SPEED_BANDS.fair;

  let query = supabase
    .from("internet_speed_tests")
    .select("accommodation_id, created_at, download_mbps, upload_mbps")
    .gte("created_at", input.from)
    .lte("created_at", input.to)
    .order("created_at", { ascending: true })
    .limit(10000);
  if (input.accommodationId) query = query.eq("accommodation_id", input.accommodationId);

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as Array<{
    accommodation_id: string;
    created_at: string;
    download_mbps: number | string;
    upload_mbps: number | string | null;
  }>;

  let building: string | null = null;
  if (input.accommodationId) {
    const acc = await supabase
      .from("accommodations")
      .select("name")
      .eq("id", input.accommodationId)
      .maybeSingle();
    building = (acc.data?.name as string | undefined) ?? null;
  }

  const groups = new Map<string, Array<{ down: number; up: number | null }>>();
  for (const r of rows) {
    const key = bucketKey(r.created_at, input.granularity);
    const list = groups.get(key) ?? [];
    list.push({ down: Number(r.download_mbps), up: n(r.upload_mbps) });
    groups.set(key, list);
  }

  const buckets: TrendBucket[] = [...groups.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, list]) => {
      const downs = list.map((v) => v.down).filter((v) => Number.isFinite(v));
      const ups = list.map((v) => v.up).filter((v): v is number => v != null);
      return {
        bucket: key,
        label: bucketLabel(key, input.granularity),
        tests: list.length,
        avgDownload: mean(downs),
        avgUpload: mean(ups),
        medianDownload: median(downs),
        minDownload: downs.length ? round1(Math.min(...downs)) : null,
        belowTargetPct: downs.length
          ? Math.round((downs.filter((v) => v < target).length / downs.length) * 100)
          : 0,
      };
    });

  const allDowns = rows.map((r) => Number(r.download_mbps)).filter((v) => Number.isFinite(v));
  const allUps = rows.map((r) => n(r.upload_mbps)).filter((v): v is number => v != null);

  return {
    from: input.from,
    to: input.to,
    granularity: input.granularity,
    accommodationId: input.accommodationId ?? null,
    building,
    target,
    totals: {
      tests: rows.length,
      avgDownload: mean(allDowns),
      avgUpload: mean(allUps),
      belowTargetPct: allDowns.length
        ? Math.round((allDowns.filter((v) => v < target).length / allDowns.length) * 100)
        : 0,
    },
    buckets,
  };
}

/* ---------------------------------------------------------------------------
 * Alert log — every checking window, including the near misses
 * ------------------------------------------------------------------------ */

export type AlertLogEntry = {
  accommodationId: string;
  building: string | null;
  windowStart: string;
  windowEnd: string;
  intervalMinutes: number;
  targetDownloadMbps: number;
  measuredDownloadMbps: number;
  worstDownloadMbps: number;
  tests: number;
  /** breached = below target, near = within 25% of the target, ok = comfortable */
  state: "breached" | "near" | "ok";
  marginMbps: number;
  networks: string[];
  alertId: string | null;
  alertStatus: string | null;
};

/**
 * Rebuild every fixed checking interval from the raw tests, so housing staff can
 * see the windows that triggered an alert and the ones that nearly did.
 */
export async function buildAlertLog(
  supabase: SupabaseClient,
  opts: { days?: number; accommodationId?: string | null; state?: "all" | "breached" | "near" } = {},
): Promise<AlertLogEntry[]> {
  const days = opts.days ?? 30;
  const from = new Date(Date.now() - days * 86_400_000).toISOString();

  const targets = await listSpeedTargets(supabase);
  const fallback = targets.find((t) => t.isDefault && t.isActive) ?? null;
  const byBuilding = new Map(targets.filter((t) => t.accommodationId).map((t) => [t.accommodationId!, t]));

  let query = supabase
    .from("internet_speed_tests")
    .select("accommodation_id, created_at, download_mbps, wifi_ssid, access_point")
    .gte("created_at", from)
    .order("created_at", { ascending: false })
    .limit(10000);
  if (opts.accommodationId) query = query.eq("accommodation_id", opts.accommodationId);

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as Array<{
    accommodation_id: string;
    created_at: string;
    download_mbps: number | string;
    wifi_ssid: string | null;
    access_point: string | null;
  }>;

  type Bucket = {
    accId: string;
    start: Date;
    intervalMinutes: number;
    target: number;
    values: number[];
    networks: Set<string>;
  };
  const buckets = new Map<string, Bucket>();

  for (const row of rows) {
    const t = byBuilding.get(row.accommodation_id) ?? fallback;
    const intervalMinutes = t?.intervalMinutes ?? DEFAULT_TARGET.interval;
    const target = t?.targetDownloadMbps ?? DEFAULT_TARGET.target;
    const ms = intervalMinutes * 60_000;
    const start = new Date(Math.floor(new Date(row.created_at).getTime() / ms) * ms);
    const key = `${row.accommodation_id}|${start.toISOString()}|${intervalMinutes}`;
    const bucket =
      buckets.get(key) ??
      ({ accId: row.accommodation_id, start, intervalMinutes, target, values: [], networks: new Set<string>() } as Bucket);
    bucket.values.push(Number(row.download_mbps));
    const net = [row.wifi_ssid, row.access_point].filter(Boolean).join(" · ");
    if (net) bucket.networks.add(net);
    buckets.set(key, bucket);
  }

  const accIds = [...new Set(rows.map((r) => r.accommodation_id))];
  const maps = await labelMaps(supabase, accIds, []);

  const alerts = accIds.length
    ? await supabase
        .from("internet_speed_alerts")
        .select("id, accommodation_id, window_start, interval_minutes, status")
        .in("accommodation_id", accIds)
        .gte("window_start", from)
        .limit(2000)
    : { data: [] as Array<Record<string, unknown>> };

  const alertMap = new Map(
    ((alerts.data ?? []) as Array<{ id: string; accommodation_id: string; window_start: string; interval_minutes: number; status: string }>).map(
      (a) => [`${a.accommodation_id}|${new Date(a.window_start).toISOString()}|${a.interval_minutes}`, a],
    ),
  );

  const entries: AlertLogEntry[] = [...buckets.entries()].map(([key, b]) => {
    const measured = median(b.values) ?? 0;
    const worst = round1(Math.min(...b.values));
    const state: AlertLogEntry["state"] =
      measured < b.target ? "breached" : measured < b.target * 1.25 ? "near" : "ok";
    const alert = alertMap.get(key) ?? null;
    return {
      accommodationId: b.accId,
      building: maps.buildings.get(b.accId) ?? null,
      windowStart: b.start.toISOString(),
      windowEnd: new Date(b.start.getTime() + b.intervalMinutes * 60_000).toISOString(),
      intervalMinutes: b.intervalMinutes,
      targetDownloadMbps: b.target,
      measuredDownloadMbps: measured,
      worstDownloadMbps: worst,
      tests: b.values.length,
      state,
      marginMbps: round1(measured - b.target),
      networks: [...b.networks],
      alertId: alert?.id ?? null,
      alertStatus: alert?.status ?? null,
    };
  });

  const filtered =
    opts.state && opts.state !== "all"
      ? entries.filter((e) => (opts.state === "breached" ? e.state === "breached" : e.state !== "ok"))
      : entries;

  return filtered.sort((a, b) => b.windowStart.localeCompare(a.windowStart)).slice(0, 500);
}

/* ---------------------------------------------------------------------------
 * WiFi network (SSID / access point) aggregation
 * ------------------------------------------------------------------------ */

export type WifiAggregateRow = {
  bucket: string;
  label: string;
  ssid: string;
  accessPoint: string;
  accommodationId: string;
  building: string | null;
  tests: number;
  avgDownload: number | null;
  avgUpload: number | null;
  minDownload: number | null;
  poorPct: number;
  fastPct: number;
  rating: SpeedRating;
};

export type WifiAggregation = {
  from: string;
  to: string;
  granularity: TrendGranularity;
  target: number;
  rows: WifiAggregateRow[];
  networks: Array<{
    ssid: string;
    accessPoint: string;
    building: string | null;
    tests: number;
    avgDownload: number | null;
    avgUpload: number | null;
    poorPct: number;
    fastPct: number;
    rating: SpeedRating;
  }>;
};

/** Average upload/download and poor/fast rates per WiFi network and access point. */
export async function buildWifiAggregation(
  supabase: SupabaseClient,
  input: {
    from: string;
    to: string;
    granularity: TrendGranularity;
    accommodationId?: string | null;
    target?: number;
  },
): Promise<WifiAggregation> {
  const target = input.target && input.target > 0 ? input.target : SPEED_BANDS.fair;

  let query = supabase
    .from("internet_speed_tests")
    .select("accommodation_id, created_at, download_mbps, upload_mbps, wifi_ssid, access_point")
    .gte("created_at", input.from)
    .lte("created_at", input.to)
    .order("created_at", { ascending: true })
    .limit(10000);
  if (input.accommodationId) query = query.eq("accommodation_id", input.accommodationId);

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as Array<{
    accommodation_id: string;
    created_at: string;
    download_mbps: number | string;
    upload_mbps: number | string | null;
    wifi_ssid: string | null;
    access_point: string | null;
  }>;

  const maps = await labelMaps(supabase, [...new Set(rows.map((r) => r.accommodation_id))], []);

  type Group = { downs: number[]; ups: number[] };
  const byBucket = new Map<string, Group & { key: string[] }>();
  const byNetwork = new Map<string, Group & { key: string[] }>();

  for (const r of rows) {
    const ssid = r.wifi_ssid?.trim() || "Not named";
    const ap = r.access_point?.trim() || "Not named";
    const bucket = bucketKey(r.created_at, input.granularity);
    const down = Number(r.download_mbps);
    const up = n(r.upload_mbps);

    const push = (map: Map<string, Group & { key: string[] }>, key: string, parts: string[]) => {
      const g = map.get(key) ?? { downs: [], ups: [], key: parts };
      if (Number.isFinite(down)) g.downs.push(down);
      if (up != null) g.ups.push(up);
      map.set(key, g);
    };

    push(byBucket, `${r.accommodation_id}|${ssid}|${ap}|${bucket}`, [r.accommodation_id, ssid, ap, bucket]);
    push(byNetwork, `${r.accommodation_id}|${ssid}|${ap}`, [r.accommodation_id, ssid, ap]);
  }

  const rate = (downs: number[]) => ({
    poorPct: downs.length ? Math.round((downs.filter((v) => v < target).length / downs.length) * 100) : 0,
    fastPct: downs.length
      ? Math.round((downs.filter((v) => v >= SPEED_BANDS.good).length / downs.length) * 100)
      : 0,
  });

  const aggregated: WifiAggregateRow[] = [...byBucket.values()]
    .map((g) => {
      const [accId, ssid, ap, bucket] = g.key as [string, string, string, string];
      const avg = mean(g.downs);
      return {
        bucket,
        label: bucketLabel(bucket, input.granularity),
        ssid,
        accessPoint: ap,
        accommodationId: accId,
        building: maps.buildings.get(accId) ?? null,
        tests: g.downs.length,
        avgDownload: avg,
        avgUpload: mean(g.ups),
        minDownload: g.downs.length ? round1(Math.min(...g.downs)) : null,
        ...rate(g.downs),
        rating: rateSpeed(avg),
      };
    })
    .sort((a, b) => b.bucket.localeCompare(a.bucket) || a.ssid.localeCompare(b.ssid));

  const networks = [...byNetwork.values()]
    .map((g) => {
      const [accId, ssid, ap] = g.key as [string, string, string];
      const avg = mean(g.downs);
      return {
        ssid,
        accessPoint: ap,
        building: maps.buildings.get(accId) ?? null,
        tests: g.downs.length,
        avgDownload: avg,
        avgUpload: mean(g.ups),
        ...rate(g.downs),
        rating: rateSpeed(avg),
      };
    })
    .sort((a, b) => (a.avgDownload ?? 0) - (b.avgDownload ?? 0));

  return { from: input.from, to: input.to, granularity: input.granularity, target, rows: aggregated, networks };
}

/* --------------------------- history & reports --------------------------- */

export type HistoryRow = SpeedTestRow & {
  student: string | null;
  wifiSsid: string | null;
  accessPoint: string | null;
  source: string;
};

export type SpeedHistory = {
  from: string;
  to: string;
  building: string | null;
  rows: HistoryRow[];
  summary: {
    tests: number;
    avgDownload: number | null;
    avgUpload: number | null;
    avgLatency: number | null;
    avgJitter: number | null;
    belowTarget: number;
    target: number;
  };
};

/** Every saved test between two dates, scoped by RLS to what the caller may see. */
export async function buildSpeedHistory(
  supabase: SupabaseClient,
  input: {
    from: string;
    to: string;
    accommodationId?: string | null;
    studentOnly?: boolean;
    userId?: string;
    target?: number;
  },
): Promise<SpeedHistory> {
  const target = input.target ?? SPEED_BANDS.fair;
  let q = supabase
    .from("internet_speed_tests")
    .select(
      "id, created_at, accommodation_id, room_id, student_id, download_mbps, upload_mbps, latency_ms, jitter_ms, packet_loss_pct, connection_type, location_note, tester_role, wifi_ssid, access_point, source, satisfaction",
    )
    .gte("created_at", input.from)
    .lte("created_at", input.to)
    .order("created_at", { ascending: false })
    .limit(2000);

  if (input.accommodationId) q = q.eq("accommodation_id", input.accommodationId);
  if (input.studentOnly && input.userId) q = q.eq("tested_by", input.userId);

  const { data, error } = await q;
  if (error) throw new Error(error.message);

  const records = (data ?? []) as Array<TestRecord & {
    student_id: string | null;
    wifi_ssid: string | null;
    access_point: string | null;
    source: string | null;
  }>;

  const maps = await labelMaps(
    supabase,
    [...new Set(records.map((r) => r.accommodation_id))],
    [...new Set(records.map((r) => r.room_id).filter(Boolean) as string[])],
  );

  const studentIds = [...new Set(records.map((r) => r.student_id).filter(Boolean) as string[])];
  const students = studentIds.length
    ? await supabase.from("students").select("id, first_name, last_name").in("id", studentIds)
    : { data: [] as Array<{ id: string; first_name: string | null; last_name: string | null }> };
  const studentNames = new Map(
    (students.data ?? []).map((s) => [s.id, [s.first_name, s.last_name].filter(Boolean).join(" ") || null]),
  );

  const rows: HistoryRow[] = records.map((r) => ({
    ...toRow(r, maps.buildings, maps.rooms),
    student: r.student_id ? (studentNames.get(r.student_id) ?? null) : null,
    wifiSsid: r.wifi_ssid,
    accessPoint: r.access_point,
    source: r.source ?? "in_app",
  }));

  const mean = (vals: Array<number | null>) => {
    const nums = vals.filter((v): v is number => v != null);
    return nums.length ? round1(nums.reduce((a, b) => a + b, 0) / nums.length) : null;
  };

  return {
    from: input.from,
    to: input.to,
    building: input.accommodationId ? (maps.buildings.get(input.accommodationId) ?? null) : null,
    rows,
    summary: {
      tests: rows.length,
      avgDownload: mean(rows.map((r) => r.downloadMbps)),
      avgUpload: mean(rows.map((r) => r.uploadMbps)),
      avgLatency: mean(rows.map((r) => r.latencyMs)),
      avgJitter: mean(rows.map((r) => r.jitterMs)),
      belowTarget: rows.filter((r) => r.downloadMbps < target).length,
      target,
    },
  };
}
