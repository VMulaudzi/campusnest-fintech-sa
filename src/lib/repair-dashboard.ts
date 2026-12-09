/**
 * Student Housing repairs dashboard: open jobs, completion times and overdue work per residence,
 * grouped and compared private vs university-owned. Uses the same open/closed and overdue rules
 * as residence-issue-stats.ts so every Student Housing screen counts a job the same way.
 */
import { asOwnership, type Ownership } from "@/lib/accommodation-ownership";
import { findItem, type CampusIssue } from "@/lib/campus-maintenance-models";
import { isOverdue, isResolved, type IssueRow } from "@/lib/residence-issue-stats";

const DAY = 86400000;
const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);

export const COMPLETION_WINDOWS = [30, 90, 180] as const;
export type CompletionWindow = (typeof COMPLETION_WINDOWS)[number];

/** Completion-time bands shown as the "how fast" mix. Days are whole days from report to completion. */
export const COMPLETION_BANDS = [
  { key: "d2", label: "Within 2 days", max: 2 },
  { key: "d7", label: "3–7 days", max: 7 },
  { key: "d14", label: "8–14 days", max: 14 },
  { key: "slow", label: "Over 14 days", max: Infinity },
] as const;
export type BandKey = (typeof COMPLETION_BANDS)[number]["key"];

/**
 * Where a repair job sits: a private residence, a university-owned residence, or a university
 * campus building (offices, lecture halls, staff accommodation — Facilities, never Student Housing).
 */
export type RepairGroup = Ownership | "campus";
export const REPAIR_GROUP_LABEL: Record<RepairGroup, string> = {
  private: "Private residences",
  university: "University-owned residences",
  campus: "Campus buildings",
};

export type RepairResidence = {
  id: string;
  name: string;
  ownership?: string | null;
  group?: RepairGroup;
};
export const groupOf = (r: RepairResidence): RepairGroup => r.group ?? asOwnership(r.ownership);

/** Default target repair time when a campus item has none (matches isOverSla). */
const CAMPUS_DEFAULT_SLA_HOURS = 72;

/**
 * A campus maintenance issue in the same shape as a residence job, so one set of rules counts both:
 * due = reported + the item's target repair time (the Campus Maintenance "overdue" rule), and
 * "resolved" counts as completed.
 */
export type RepairJob = IssueRow & {
  assignment_key?: string | null;
  assignment_label?: string | null;
  assigned_at?: string | null;
};

export function campusIssueAsRepairJob(
  i: CampusIssue & {
    title?: string | null;
    trade?: string | null;
    team_id?: string | null;
    assigned_to?: string | null;
  },
  teamName?: string,
): RepairJob {
  const sla = findItem(i.item_code)?.slaHours ?? CAMPUS_DEFAULT_SLA_HOURS;
  return {
    id: i.id,
    accommodation_id: i.facility_id ?? "campus-unassigned",
    status: i.status === "resolved" ? "completed" : i.status,
    priority: i.priority,
    category: i.trade ?? i.zone_type,
    title: i.title ?? findItem(i.item_code)?.label ?? "Campus repair",
    created_at: i.created_at,
    completed_at: i.status === "resolved" ? i.resolved_at : null,
    due_at: new Date(new Date(i.created_at).getTime() + sla * 3600000).toISOString(),
    provider_notes: null,
    assignment_key: i.team_id ?? i.assigned_to ?? null,
    assignment_label:
      i.assigned_to || teamName || (i.team_id ? "Assigned campus team" : "Unassigned"),
  };
}

/** Days from report to completion (fractional), or null when the job has no completion date. */
export function completionDays(r: Pick<IssueRow, "created_at" | "completed_at">): number | null {
  if (!r.completed_at) return null;
  return Math.max(0, (new Date(r.completed_at).getTime() - new Date(r.created_at).getTime()) / DAY);
}

/** Whole days past the due date for an open job (0 when not overdue). */
export function daysOverdue(r: IssueRow, now = Date.now()): number {
  if (!r.due_at || !isOverdue(r, now)) return 0;
  return Math.floor((now - new Date(r.due_at).getTime()) / DAY);
}

/** A completed job counts as on time when it was finished by its due date (jobs without a due date are left out). */
export function completedOnTime(r: IssueRow): boolean | null {
  if (!r.completed_at || !r.due_at) return null;
  return new Date(r.completed_at).getTime() <= new Date(r.due_at).getTime();
}

export function bandFor(days: number): BandKey {
  const whole = Math.floor(days);
  return COMPLETION_BANDS.find((b) => whole <= b.max)?.key ?? "slow";
}

export type RepairFigures = {
  open: number;
  overdue: number;
  /** Open jobs not yet past their due date. */
  openOnTrack: number;
  urgentOpen: number;
  oldestOpenDays: number | null;
  /** Completed in the chosen window. */
  completed: number;
  avgCompletionDays: number | null;
  medianCompletionDays: number | null;
  onTimePct: number | null;
  bands: Record<BandKey, number>;
};

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  const middle = s[m];
  if (middle == null) return null;
  return s.length % 2 ? middle : ((s[m - 1] ?? middle) + middle) / 2;
}

/**
 * Figures for a set of jobs. Open and overdue count every open job whatever its age; completion
 * times use only jobs completed in the last `windowDays` days.
 */
export function repairFigures(
  jobs: IssueRow[],
  windowDays: number,
  now = Date.now(),
): RepairFigures {
  const open = jobs.filter((j) => !isResolved(j));
  const overdue = open.filter((j) => isOverdue(j, now));
  const since = now - windowDays * DAY;
  const done = jobs.filter(
    (j) =>
      isResolved(j) &&
      j.status !== "cancelled" &&
      j.completed_at &&
      new Date(j.completed_at).getTime() >= since &&
      new Date(j.completed_at).getTime() <= now,
  );
  const days = done.map(completionDays).filter((d): d is number => d != null && Number.isFinite(d));
  const timed = done.map(completedOnTime).filter((x): x is boolean => x != null);
  const bands = { d2: 0, d7: 0, d14: 0, slow: 0 } as Record<BandKey, number>;
  for (const d of days) bands[bandFor(d)]++;
  const ages = open.map((j) => Math.floor((now - new Date(j.created_at).getTime()) / DAY));
  const avg = days.length ? days.reduce((s, d) => s + d, 0) / days.length : null;
  const med = median(days);
  return {
    open: open.length,
    overdue: overdue.length,
    openOnTrack: open.length - overdue.length,
    urgentOpen: open.filter((j) => j.priority === "urgent" || j.priority === "high").length,
    oldestOpenDays: ages.length ? Math.max(...ages) : null,
    completed: done.length,
    avgCompletionDays: avg == null ? null : round1(avg),
    medianCompletionDays: med == null ? null : round1(med),
    onTimePct: pct(timed.filter(Boolean).length, timed.length),
    bands,
  };
}

export type ResidenceRepairRow = RepairResidence & { group: RepairGroup; figures: RepairFigures };

/** One row per residence, most overdue work first. */
export function repairsByResidence(
  residences: RepairResidence[],
  jobs: IssueRow[],
  windowDays: number,
  now = Date.now(),
): ResidenceRepairRow[] {
  return residences
    .map((r) => ({
      ...r,
      group: groupOf(r),
      figures: repairFigures(
        jobs.filter((j) => j.accommodation_id === r.id),
        windowDays,
        now,
      ),
    }))
    .sort(
      (a, b) =>
        b.figures.overdue - a.figures.overdue ||
        b.figures.open - a.figures.open ||
        a.name.localeCompare(b.name),
    );
}

export type GroupRepairs = {
  group: RepairGroup;
  residences: number;
  figures: RepairFigures;
  overdueSharePct: number | null;
};

/** Totals per group (private / university-owned / campus), each worked out from that group's own jobs (not an average of averages). */
export function repairsByGroup(
  residences: RepairResidence[],
  jobs: IssueRow[],
  windowDays: number,
  now = Date.now(),
): Record<RepairGroup, GroupRepairs> {
  const one = (group: RepairGroup): GroupRepairs => {
    const ids = new Set(residences.filter((r) => groupOf(r) === group).map((r) => r.id));
    const figures = repairFigures(
      jobs.filter((j) => ids.has(j.accommodation_id)),
      windowDays,
      now,
    );
    return {
      group,
      residences: ids.size,
      figures,
      overdueSharePct: pct(figures.overdue, figures.open),
    };
  };
  return { private: one("private"), university: one("university"), campus: one("campus") };
}

export type OverdueJob = IssueRow & { residence: string; group: RepairGroup; daysOverdue: number };

/** Every overdue job, longest overdue first. */
export function overdueJobs(
  residences: RepairResidence[],
  jobs: IssueRow[],
  now = Date.now(),
): OverdueJob[] {
  const byId = new Map(residences.map((r) => [r.id, r]));
  return jobs
    .filter((j) => byId.has(j.accommodation_id) && isOverdue(j, now))
    .flatMap((j) => {
      const r = byId.get(j.accommodation_id);
      return r
        ? [{ ...j, residence: r.name, group: groupOf(r), daysOverdue: daysOverdue(j, now) }]
        : [];
    })
    .sort((a, b) => b.daysOverdue - a.daysOverdue || a.residence.localeCompare(b.residence));
}

/** Assignment totals use current allocation; these are not counts of historic reassignments. */
export function assignmentAnalytics(jobs: RepairJob[], windowDays: number, now = Date.now()) {
  const groups = new Map<string, { label: string; jobs: RepairJob[] }>();
  for (const j of jobs) {
    const key = j.assignment_key || "unassigned";
    const existing = groups.get(key);
    if (existing) existing.jobs.push(j);
    else
      groups.set(key, {
        label: j.assignment_label || (j.assignment_key ? "Assigned provider" : "Unassigned"),
        jobs: [j],
      });
  }
  return [...groups.entries()]
    .map(([key, g]) => ({
      key,
      label: g.label,
      requests: g.jobs.length,
      ...repairFigures(g.jobs, windowDays, now),
    }))
    .sort((a, b) => b.open - a.open || a.label.localeCompare(b.label));
}

/** Requests and actual completions per SA calendar month; assignment dates only where recorded. */
export function repairActivity(jobs: RepairJob[], now = Date.now()) {
  const sa = new Date(now + 2 * 3600000);
  const keyOf = (date: string) =>
    new Date(new Date(date).getTime() + 2 * 3600000).toISOString().slice(0, 7);
  return Array.from({ length: 6 }, (_, ix) => {
    const date = new Date(Date.UTC(sa.getUTCFullYear(), sa.getUTCMonth() - 5 + ix, 1));
    const key = date.toISOString().slice(0, 7);
    return {
      month: date.toLocaleDateString("en-ZA", { month: "short", year: "2-digit", timeZone: "UTC" }),
      requests: jobs.filter((j) => keyOf(j.created_at) === key).length,
      assignments: jobs.filter((j) => j.assigned_at && keyOf(j.assigned_at) === key).length,
      completions: jobs.filter(
        (j) =>
          j.status !== "cancelled" &&
          isResolved(j) &&
          j.completed_at &&
          keyOf(j.completed_at) === key,
      ).length,
    };
  });
}
