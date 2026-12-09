/**
 * Staff repair reporting for Campus Maintenance. Any university staff member reports problems in
 * staff accommodation, offices or anywhere on campus (never student residences); maintenance team
 * members work the jobs allocated to their team and close them with a note. Mirrors the
 * report_campus_issue / update_campus_job database functions, which enforce the same rules.
 */
import { ZONES, ZONE_BY_TYPE, type ZoneType } from "@/lib/campus-maintenance-models";

/** Staff kinds that carry no department data (stored as staff_university_assignments.departments). */
export const STAFF_KIND_LABEL = {
  staff: "General staff — report and follow repairs",
  maintenance: "Maintenance team — work allocated jobs",
} as const;

/** Where staff can report problems: every campus zone, staff accommodation first. */
export const REPORT_ZONES: { type: ZoneType; label: string }[] = [
  ...ZONES.filter((z) => z.type === "staff_accommodation"),
  ...ZONES.filter((z) => z.type === "office"),
  ...ZONES.filter((z) => z.type !== "staff_accommodation" && z.type !== "office"),
].map((z) => ({ type: z.type, label: z.label }));

export const OTHER_ITEM = "other";

export function itemsForZone(zone: string): { code: string; label: string; trade: string }[] {
  const z = ZONE_BY_TYPE[zone as ZoneType];
  return [
    ...(z?.items ?? []).map((i) => ({ code: i.code, label: i.label, trade: i.trade })),
    { code: OTHER_ITEM, label: "Something else", trade: "general" },
  ];
}

export type RepairReport = {
  zone: string;
  itemCode: string;
  title: string;
  locationDetail: string;
};

/** Problems with a staff report before it is sent, or null when it can go. */
export function reportProblem(r: RepairReport): string | null {
  if (!REPORT_ZONES.some((z) => z.type === r.zone)) return "Choose where the problem is";
  if (!r.itemCode) return "Choose what is wrong";
  if (r.itemCode === OTHER_ITEM && !r.title.trim()) return "Describe the problem";
  if (!r.locationDetail.trim()) return "Say exactly where (e.g. House 4, Office B204)";
  return null;
}

export type JobStatus = "in_progress" | "awaiting_parts" | "resolved";

/** Problems with a team member's update, or null when it can be saved. Closing always needs a note. */
export function jobUpdateProblem(
  currentStatus: string,
  next: JobStatus,
  note: string,
  cost: string,
): string | null {
  if (currentStatus === "resolved") return "This request is already closed";
  if (next === "resolved" && !note.trim()) return "Say what was done before closing the request";
  if (cost.trim() && (!Number.isFinite(Number(cost)) || Number(cost) < 0))
    return "Cost must be a number of zero or more";
  return null;
}

/** What the person who reported a problem sees as its progress. */
export function requestStage(i: { status: string; team_id: string | null }): {
  label: string;
  tone: "muted" | "progress" | "warning" | "done";
} {
  switch (i.status) {
    case "resolved":
      return { label: "Fixed", tone: "done" };
    case "in_progress":
      return { label: "Being fixed", tone: "progress" };
    case "awaiting_parts":
      return { label: "Waiting for parts", tone: "warning" };
    case "assigned":
      return { label: "With the maintenance team", tone: "progress" };
    default:
      return i.team_id
        ? { label: "With the maintenance team", tone: "progress" }
        : { label: "Received", tone: "muted" };
  }
}
