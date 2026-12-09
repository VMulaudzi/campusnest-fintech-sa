// Campus maintenance for INSTITUTIONAL buildings (offices, admin blocks, lecture halls,
// libraries, laboratories, grounds…) and STAFF ACCOMMODATION. Student housing/residences are never part of this —
// they keep their own maintenance flow. The database CHECK constraints mirror ZONE types.
// One source for the log form, response queue and trends.

export type ZoneType =
  | "office"
  | "admin_block"
  | "lecture_hall"
  | "library"
  | "laboratory"
  | "ablution"
  | "passage"
  | "parking"
  | "garden"
  | "dining"
  | "sports"
  | "staff_accommodation";

export type Trade =
  | "plumbing"
  | "electrical"
  | "carpentry"
  | "hvac"
  | "grounds"
  | "general"
  | "security"
  | "ict"
  | "gas";

export type FailureItem = {
  code: string;
  label: string;
  trade: Trade;
  /** Typical days between failures for one unit — drives the forecast. */
  meanDaysBetweenFailures: number;
  /** Target repair time in hours. */
  slaHours: number;
  parts?: string[];
};

export type Zone = {
  type: ZoneType;
  label: string;
  items: FailureItem[];
  preventive: { task: string; everyDays: number }[];
};

const f = (
  code: string,
  label: string,
  trade: Trade,
  mdbf: number,
  sla: number,
  parts?: string[],
): FailureItem => ({ code, label, trade, meanDaysBetweenFailures: mdbf, slaHours: sla, parts });

export const ZONES: Zone[] = [
  {
    type: "office",
    label: "Offices",
    items: [
      f("off_aircon", "Air-con not cooling", "hvac", 120, 48, ["Filter", "Gas top-up"]),
      f("off_socket", "Power socket dead", "electrical", 200, 24),
      f("off_light", "Ceiling light out", "electrical", 90, 48, ["LED panel"]),
      f("off_door", "Door closer / handle", "carpentry", 240, 72),
      f("off_network", "Network point down", "ict", 180, 24),
    ],
    preventive: [
      { task: "Air-con filter clean", everyDays: 90 },
      { task: "Electrical DB inspection", everyDays: 365 },
    ],
  },
  {
    type: "admin_block",
    label: "Admin blocks",
    items: [
      f("adm_lift", "Lift out of service", "electrical", 120, 8),
      f("adm_reception", "Reception / queue system fault", "ict", 180, 24),
      f("adm_access", "Access control / turnstile", "security", 150, 8),
      f("adm_roof", "Roof leak", "general", 365, 48),
      f("adm_generator", "Backup generator fault", "electrical", 180, 8),
    ],
    preventive: [
      { task: "Lift service", everyDays: 30 },
      { task: "Generator test run", everyDays: 30 },
      { task: "Roof & gutter inspection", everyDays: 180 },
    ],
  },
  {
    type: "ablution",
    label: "Ablutions",
    items: [
      f("abl_flush", "Leaking / broken flush valve", "plumbing", 60, 8, ["Flush valve kit"]),
      f("abl_blocked", "Blocked toilet / basin", "plumbing", 45, 4),
      f("abl_tap", "Dripping tap", "plumbing", 90, 24, ["Tap washer"]),
      f("abl_seat", "Broken toilet seat", "carpentry", 120, 48, ["Seat"]),
      f("abl_dispenser", "Soap / paper dispenser", "general", 60, 24),
      f("abl_shower", "Shower head / mixer", "plumbing", 120, 24, ["Shower head"]),
    ],
    preventive: [
      { task: "Flush valve & trap check", everyDays: 30 },
      { task: "Drain jetting", everyDays: 90 },
    ],
  },
  {
    type: "passage",
    label: "Passages & corridors",
    items: [
      f("pas_light", "Corridor light out", "electrical", 60, 48, ["LED tube"]),
      f("pas_emergency", "Emergency light / exit sign", "electrical", 180, 24, ["Battery pack"]),
      f("pas_closer", "Fire door closer", "carpentry", 180, 48),
      f("pas_floor", "Damaged floor tiles", "general", 365, 168),
    ],
    preventive: [
      { task: "Emergency light battery test", everyDays: 30 },
      { task: "Fire door inspection", everyDays: 90 },
    ],
  },
  {
    type: "library",
    label: "Library & study",
    items: [
      f("lib_hvac", "Climate control failure", "hvac", 120, 24),
      f("lib_power", "Desk power outlet", "electrical", 150, 48),
      f("lib_light", "Reading light", "electrical", 90, 48),
      f("lib_gate", "Access / security gate", "security", 180, 8),
    ],
    preventive: [
      { task: "HVAC service", everyDays: 90 },
      { task: "Access gate service", everyDays: 180 },
    ],
  },
  {
    type: "laboratory",
    label: "Laboratories",
    items: [
      f("lab_fumehood", "Fume cupboard extraction fault", "hvac", 120, 8),
      f("lab_gas", "Gas tap / supply leak", "gas", 240, 2),
      f("lab_eyewash", "Eye-wash / safety shower", "plumbing", 180, 8),
      f("lab_bench_power", "Bench power / data point", "electrical", 150, 24),
      f("lab_sink", "Lab sink / chemical drain blocked", "plumbing", 90, 24),
    ],
    preventive: [
      { task: "Fume cupboard airflow test", everyDays: 180 },
      { task: "Eye-wash & safety shower flush", everyDays: 7 },
      { task: "Gas line pressure check", everyDays: 90 },
    ],
  },
  {
    type: "parking",
    label: "Parking & access",
    items: [
      f("par_boom", "Boom gate fault", "security", 90, 8),
      f("par_flood", "Floodlight out", "electrical", 120, 48, ["Floodlight lamp"]),
      f("par_pothole", "Pothole / surface", "grounds", 365, 168),
      f("par_marking", "Faded bay markings", "grounds", 365, 336),
    ],
    preventive: [
      { task: "Boom gate service", everyDays: 90 },
      { task: "Night lighting walk", everyDays: 30 },
    ],
  },
  {
    type: "garden",
    label: "Gardens & grounds",
    items: [
      f("gar_irrigation", "Irrigation pipe burst", "grounds", 120, 24),
      f("gar_tree", "Tree hazard / branch", "grounds", 365, 24),
      f("gar_drain", "Blocked storm-water drain", "grounds", 180, 48),
      f("gar_fence", "Perimeter fence damage", "security", 240, 24),
    ],
    preventive: [
      { task: "Tree inspection", everyDays: 180 },
      { task: "Storm-water drain clearing", everyDays: 90 },
    ],
  },
  {
    type: "lecture_hall",
    label: "Lecture halls",
    items: [
      f("lec_projector", "Projector / AV fault", "ict", 90, 24),
      f("lec_seat", "Broken seat", "carpentry", 180, 168),
      f("lec_aircon", "Air-con not cooling", "hvac", 120, 48),
    ],
    preventive: [{ task: "AV equipment check", everyDays: 30 }],
  },
  {
    type: "dining",
    label: "Dining & kitchens",
    items: [
      f("din_fridge", "Cold room / fridge fault", "electrical", 150, 8),
      f("din_extractor", "Extractor fan", "hvac", 180, 48),
      f("din_grease", "Grease trap blocked", "plumbing", 60, 24),
    ],
    preventive: [{ task: "Grease trap clean", everyDays: 30 }],
  },
  {
    type: "sports",
    label: "Sports facilities",
    items: [
      f("spo_light", "Field lighting", "electrical", 180, 72),
      f("spo_change", "Change-room plumbing", "plumbing", 90, 24),
    ],
    preventive: [{ task: "Field lighting check", everyDays: 90 }],
  },
  // Staff housing is the university's own property, so University Maintenance looks after it (not Student Housing).
  {
    type: "staff_accommodation",
    label: "Staff accommodation",
    items: [
      f("stf_geyser", "Geyser / no hot water", "plumbing", 240, 24, ["Element", "Thermostat"]),
      f("stf_leak", "Leaking pipe / tap", "plumbing", 120, 24, ["Tap washer"]),
      f("stf_power", "Power fault / tripping", "electrical", 180, 8),
      f("stf_stove", "Stove / oven fault", "electrical", 240, 72),
      f("stf_lock", "Door lock / burglar bar", "security", 240, 24),
      f("stf_roof", "Roof leak / ceiling damage", "general", 365, 72),
    ],
    preventive: [
      { task: "Geyser & pressure valve check", everyDays: 180 },
      { task: "Electrical compliance inspection", everyDays: 365 },
      { task: "Roof & gutter inspection", everyDays: 180 },
    ],
  },
];

export const ZONE_BY_TYPE = Object.fromEntries(ZONES.map((z) => [z.type, z])) as Record<
  ZoneType,
  Zone
>;

export function findItem(code: string): (FailureItem & { zone: ZoneType }) | null {
  for (const z of ZONES) {
    const it = z.items.find((i) => i.code === code);
    if (it) return { ...it, zone: z.type };
  }
  return null;
}

export const ISSUE_STATUSES = [
  "open",
  "assigned",
  "in_progress",
  "awaiting_parts",
  "resolved",
] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];
export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;

export type CampusIssue = {
  id: string;
  facility_id: string | null;
  zone_type: string;
  item_code: string;
  status: string;
  priority: string;
  created_at: string;
  resolved_at: string | null;
  cost: number | null;
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Past the item's target repair time and not resolved. */
export function isOverSla(issue: CampusIssue, now = Date.now()): boolean {
  if (issue.status === "resolved") return false;
  const sla = findItem(issue.item_code)?.slaHours ?? 72;
  return now - new Date(issue.created_at).getTime() > sla * HOUR;
}

/** Same item at the same facility 3+ times within 90 days = systemic, not wear. */
export const REPEAT_THRESHOLD = 3;
export const REPEAT_WINDOW_DAYS = 90;

export type RepeatAlert = { facility_id: string | null; item_code: string; count: number };

export function repeatAlerts(issues: CampusIssue[], now = Date.now()): RepeatAlert[] {
  const counts = new Map<string, RepeatAlert>();
  for (const i of issues) {
    if (now - new Date(i.created_at).getTime() > REPEAT_WINDOW_DAYS * DAY) continue;
    const k = `${i.facility_id ?? "-"}|${i.item_code}`;
    const cur = counts.get(k) ?? { facility_id: i.facility_id, item_code: i.item_code, count: 0 };
    cur.count++;
    counts.set(k, cur);
  }
  return [...counts.values()]
    .filter((a) => a.count >= REPEAT_THRESHOLD)
    .sort((a, b) => b.count - a.count);
}

export type ItemForecast = {
  item_code: string;
  label: string;
  zone: ZoneType;
  history: number;
  lastAt: string;
  intervalDays: number;
  nextExpected: string;
  dueInDays: number;
};

/**
 * Next expected failure per facility+item: average observed gap between reports
 * (needs 2+), otherwise the catalogue's mean days between failures.
 */
export function forecastFailures(issues: CampusIssue[], now = Date.now()): ItemForecast[] {
  const groups = new Map<string, CampusIssue[]>();
  for (const i of issues) {
    const k = `${i.facility_id ?? "-"}|${i.item_code}`;
    groups.set(k, [...(groups.get(k) ?? []), i]);
  }
  const out: ItemForecast[] = [];
  for (const list of groups.values()) {
    const item = findItem(list[0].item_code);
    if (!item) continue;
    const times = list.map((i) => new Date(i.created_at).getTime()).sort((a, b) => a - b);
    let interval = item.meanDaysBetweenFailures;
    if (times.length >= 2) {
      interval = Math.max(
        1,
        Math.round((times[times.length - 1] - times[0]) / DAY / (times.length - 1)),
      );
    }
    const last = times[times.length - 1];
    const next = last + interval * DAY;
    out.push({
      item_code: item.code,
      label: item.label,
      zone: item.zone,
      history: times.length,
      lastAt: new Date(last).toISOString(),
      intervalDays: interval,
      nextExpected: new Date(next).toISOString(),
      dueInDays: Math.round((next - now) / DAY),
    });
  }
  return out.sort((a, b) => a.dueInDays - b.dueInDays);
}

export type ZoneStat = {
  zone: ZoneType;
  label: string;
  total: number;
  open: number;
  overSla: number;
  cost: number;
  avgHoursToResolve: number | null;
  topItem: string | null;
};

export function zoneStats(issues: CampusIssue[], now = Date.now()): ZoneStat[] {
  return ZONES.map((z) => {
    const list = issues.filter((i) => i.zone_type === z.type);
    const resolved = list.filter((i) => i.resolved_at);
    const hours = resolved.map(
      (i) => (new Date(i.resolved_at!).getTime() - new Date(i.created_at).getTime()) / HOUR,
    );
    const counts = new Map<string, number>();
    list.forEach((i) => counts.set(i.item_code, (counts.get(i.item_code) ?? 0) + 1));
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      zone: z.type,
      label: z.label,
      total: list.length,
      open: list.filter((i) => i.status !== "resolved").length,
      overSla: list.filter((i) => isOverSla(i, now)).length,
      cost: list.reduce((s, i) => s + Number(i.cost ?? 0), 0),
      avgHoursToResolve: hours.length
        ? Math.round(hours.reduce((a, b) => a + b, 0) / hours.length)
        : null,
      topItem: top ? (findItem(top[0])?.label ?? top[0]) : null,
    };
  }).filter((s) => s.total > 0);
}

export function topItems(
  issues: CampusIssue[],
  limit = 8,
): { code: string; label: string; count: number }[] {
  const counts = new Map<string, number>();
  issues.forEach((i) => counts.set(i.item_code, (counts.get(i.item_code) ?? 0) + 1));
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([code, count]) => ({ code, label: findItem(code)?.label ?? code, count }));
}

// ---------------------------------------------------------------------------
// Routing: which team gets a request. Mirrors public.campus_route_team().
// Most specific rule wins: exact issue 8, building 4, area type 2, trade 1.
// Empty rule fields match anything; filled fields must match.

export const TRADES: Trade[] = [
  "plumbing",
  "electrical",
  "carpentry",
  "hvac",
  "grounds",
  "general",
  "security",
  "ict",
  "gas",
];

export type RoutingRule = {
  id: string;
  team_id: string;
  created_at: string;
  facility_id: string | null;
  zone_type: string | null;
  trade: string | null;
  item_code: string | null;
};
export type RouteInput = {
  facility_id: string | null;
  zone_type: string;
  trade: string | null;
  item_code: string;
};

export function ruleScore(r: RoutingRule): number {
  return (
    (r.item_code ? 8 : 0) + (r.facility_id ? 4 : 0) + (r.zone_type ? 2 : 0) + (r.trade ? 1 : 0)
  );
}

export function routeTeam(
  rules: RoutingRule[],
  input: RouteInput,
  activeTeamIds?: Set<string>,
): string | null {
  const matches = rules.filter(
    (r) =>
      (!activeTeamIds || activeTeamIds.has(r.team_id)) &&
      (!r.facility_id || r.facility_id === input.facility_id) &&
      (!r.zone_type || r.zone_type === input.zone_type) &&
      (!r.trade || r.trade === input.trade) &&
      (!r.item_code || r.item_code === input.item_code),
  );
  matches.sort((a, b) => ruleScore(b) - ruleScore(a) || a.created_at.localeCompare(b.created_at));
  return matches[0]?.team_id ?? null;
}

// ---------------------------------------------------------------------------
// Inspections: overdue is derived from the next due date (SA calendar day).

export const INSPECTION_DUE_SOON_DAYS = 7;
export const REMINDER_LEAD_DAYS = 3; // mirrors campus_inspection_reminders()

export function saToday(now = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg" }).format(
    new Date(now),
  );
}

const dayNum = (iso: string) =>
  Math.round(new Date(`${iso.slice(0, 10)}T00:00:00Z`).getTime() / DAY);

export type InspectionStatus = "overdue" | "due_today" | "due_soon" | "scheduled";

export function inspectionStatus(
  nextDue: string,
  today = saToday(),
): { status: InspectionStatus; days: number } {
  const diff = dayNum(nextDue) - dayNum(today);
  if (diff < 0) return { status: "overdue", days: -diff };
  if (diff === 0) return { status: "due_today", days: 0 };
  if (diff <= INSPECTION_DUE_SOON_DAYS) return { status: "due_soon", days: diff };
  return { status: "scheduled", days: diff };
}

/** Next due date after an inspection done on `doneOn` (mirrors tg_campus_inspection_done). */
export function nextDueAfter(doneOn: string, everyDays: number): string {
  return new Date((dayNum(doneOn) + everyDays) * DAY).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Reports: open, overdue (past target repair time), repair hours and cost.

export type ReportRow = {
  key: string;
  label: string;
  total: number;
  open: number;
  overdue: number;
  resolved: number;
  avgRepairHours: number | null;
  medianRepairHours: number | null;
  cost: number;
};

export function groupReport<I extends CampusIssue>(
  issues: I[],
  keyOf: (i: I) => string,
  labelOf: (key: string) => string,
  now = Date.now(),
): ReportRow[] {
  const groups = new Map<string, I[]>();
  for (const i of issues) {
    const k = keyOf(i);
    groups.set(k, [...(groups.get(k) ?? []), i]);
  }
  return [...groups.entries()]
    .map(([key, list]) => {
      const hours = list
        .filter((i) => i.status === "resolved" && i.resolved_at)
        .map((i) => (new Date(i.resolved_at!).getTime() - new Date(i.created_at).getTime()) / HOUR)
        .sort((a, b) => a - b);
      const mid = Math.floor(hours.length / 2);
      return {
        key,
        label: labelOf(key),
        total: list.length,
        open: list.filter((i) => i.status !== "resolved").length,
        overdue: list.filter((i) => isOverSla(i, now)).length,
        resolved: list.filter((i) => i.status === "resolved").length,
        avgRepairHours: hours.length
          ? Math.round(hours.reduce((a, b) => a + b, 0) / hours.length)
          : null,
        medianRepairHours: hours.length
          ? Math.round(hours.length % 2 ? hours[mid] : (hours[mid - 1] + hours[mid]) / 2)
          : null,
        cost: list.reduce((s, i) => s + Number(i.cost ?? 0), 0),
      };
    })
    .sort((a, b) => b.open - a.open || b.total - a.total);
}
