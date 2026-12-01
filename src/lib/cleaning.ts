/**
 * Residence cleaning rules shared by the landlord cleaning page and the
 * student cleaning page: area types with starter checklists, schedule days,
 * "is it due / done today" status in South African time, photo paths and the
 * untidy-room message.
 */

export const CLEANING_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export type CleaningDay = (typeof CLEANING_DAYS)[number];

export const AREA_TYPES = [
  { id: "kitchen", label: "Kitchen", checklist: ["Wipe counters and stove", "Clean sinks", "Sweep and mop floor", "Empty kitchen bins"] },
  { id: "bathroom", label: "Bathroom / showers", checklist: ["Clean toilets", "Clean showers and basins", "Mop floor", "Refill toilet paper and soap"] },
  { id: "passage", label: "Passage / stairs", checklist: ["Sweep floor", "Mop floor", "Wipe rails and light switches"] },
  { id: "study_room", label: "Study room", checklist: ["Wipe desks and chairs", "Sweep and mop floor", "Empty bins"] },
  { id: "tv_room", label: "TV room / lounge", checklist: ["Wipe surfaces", "Vacuum or sweep floor", "Straighten furniture", "Empty bins"] },
  { id: "laundry", label: "Laundry", checklist: ["Wipe machines", "Clean lint filters", "Mop floor"] },
  { id: "grounds", label: "Outside grounds", checklist: ["Pick up litter", "Sweep walkways and entrance", "Check garden and parking"] },
  { id: "bins", label: "Bins / refuse area", checklist: ["Empty bins into skip", "Rinse bins", "Sweep refuse area"] },
  { id: "other", label: "Other area", checklist: ["Sweep and mop", "Wipe surfaces", "Empty bins"] },
] as const;
export type AreaType = (typeof AREA_TYPES)[number]["id"];

export function areaTypeLabel(id: string): string {
  return AREA_TYPES.find((a) => a.id === id)?.label ?? "Other area";
}

export function defaultChecklist(id: string): string[] {
  return [...(AREA_TYPES.find((a) => a.id === id)?.checklist ?? AREA_TYPES[AREA_TYPES.length - 1].checklist)];
}

/** Turn a typed list (one task per line or comma-separated) into clean checklist items. */
export function parseChecklist(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/\n|,/)) {
    const t = part.trim().replace(/\s+/g, " ").slice(0, 120);
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out;
}

/** Today's date (YYYY-MM-DD) and weekday in South African time. */
export function saToday(now: Date = new Date()): { date: string; day: CleaningDay } {
  const parts = new Intl.DateTimeFormat("en-ZA", {
    timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = get("weekday").slice(0, 3) as CleaningDay;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, day };
}

/** "HH:MM" from a stored time like "08:00:00". */
export function shortTime(t: string | null | undefined): string {
  return String(t ?? "").slice(0, 5);
}

export type TodayStatus = "not_scheduled" | "done" | "partly_done" | "due" | "overdue";

/**
 * Status of one area for today. A clean is "overdue" once the scheduled time
 * has passed by more than two hours with nothing recorded.
 */
export function areaTodayStatus(
  area: { days: string[]; clean_time: string },
  todaysLogs: Array<{ tasks_done: number; tasks_total: number }>,
  now: Date = new Date(),
): TodayStatus {
  const { day } = saToday(now);
  if (todaysLogs.length > 0) {
    const full = todaysLogs.some((l) => l.tasks_total === 0 || l.tasks_done >= l.tasks_total);
    return full ? "done" : "partly_done";
  }
  if (!area.days.includes(day)) return "not_scheduled";
  const hm = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(now);
  const [h, m] = hm.split(":").map(Number);
  const [sh, sm] = shortTime(area.clean_time).split(":").map(Number);
  const minsNow = h * 60 + m;
  const minsDue = (sh || 0) * 60 + (sm || 0);
  return minsNow > minsDue + 120 ? "overdue" : "due";
}

export const TODAY_STATUS_LABEL: Record<TodayStatus, string> = {
  not_scheduled: "Not scheduled today",
  done: "Cleaned today",
  partly_done: "Partly cleaned",
  due: "Due today",
  overdue: "Not done yet",
};

/** A clean needs every ticked task counted and at least one photo. */
export function validateCleanLog(input: { photoCount: number; tasksDone: number; tasksTotal: number }): string | null {
  if (input.photoCount < 1) return "Add at least one photo of the cleaned area.";
  if (input.tasksTotal > 0 && input.tasksDone === 0) return "Tick the tasks you completed.";
  return null;
}

export function validateRating(rating: number | null): string | null {
  if (rating == null || !Number.isInteger(rating) || rating < 1 || rating > 5) return "Choose 1 to 5 stars.";
  return null;
}

/** Storage path for a cleaning photo: first folder is the residence so access follows residence rights. */
export function cleaningPhotoPath(accommodationId: string, kind: "clean" | "room", fileName: string, now = Date.now()): string {
  const ext = (fileName.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  return `${accommodationId}/${kind}/${now}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
}

/** Suggested untidy-room message the cleaner can edit before sending. */
export function tidyMessage(firstName: string | null | undefined, roomNumber: string | null | undefined, issue: string): string {
  const name = (firstName ?? "").trim() || "there";
  const room = (roomNumber ?? "").trim();
  const what = issue.trim() || "your room needs tidying";
  return `Hi ${name}, during cleaning today we noticed ${room ? `room ${room}` : "your room"}: ${what}. Please tidy up within 24 hours. Thank you.`;
}

export const TIDY_ISSUES = [
  "dirty dishes left in the room",
  "rubbish not taken out",
  "clothes and items on the floor",
  "food left out",
  "bad smell from the room",
] as const;
