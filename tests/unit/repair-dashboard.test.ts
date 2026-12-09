import { describe, expect, it } from "vitest";
import {
  assignmentAnalytics,
  repairActivity,
  campusIssueAsRepairJob,
  completedOnTime,
  daysOverdue,
  overdueJobs,
  repairFigures,
  repairsByGroup,
  repairsByResidence,
} from "@/lib/repair-dashboard";
import { isOverSla } from "@/lib/campus-maintenance-models";
import type { IssueRow } from "@/lib/residence-issue-stats";

const NOW = new Date("2026-11-23T08:00:00Z").getTime();
const d = (daysAgo: number) => new Date(NOW - daysAgo * 86400000).toISOString();
let n = 0;
const job = (p: Partial<IssueRow>): IssueRow => ({
  id: `j${++n}`,
  accommodation_id: "pvt",
  status: "open",
  priority: "medium",
  category: "plumbing",
  title: "Leak",
  created_at: d(10),
  completed_at: null,
  due_at: d(-5),
  provider_notes: null,
  ...p,
});

const residences = [
  { id: "pvt", name: "Private House", ownership: "private" },
  { id: "uni", name: "Uni Lodge", ownership: "university" },
];

describe("repairs dashboard", () => {
  it("counts an open job past its due date as overdue, with whole days overdue", () => {
    const j = job({ due_at: d(3.5) });
    expect(daysOverdue(j, NOW)).toBe(3);
    expect(repairFigures([j], 90, NOW)).toMatchObject({ open: 1, overdue: 1, openOnTrack: 0 });
  });

  it("never counts completed or cancelled jobs as open or overdue", () => {
    const f = repairFigures(
      [
        job({ status: "completed", completed_at: d(1), due_at: d(4) }),
        job({ status: "cancelled", due_at: d(4) }),
      ],
      90,
      NOW,
    );
    expect(f.open).toBe(0);
    expect(f.overdue).toBe(0);
  });

  it("averages completion time only over jobs completed inside the chosen window", () => {
    const jobs = [
      job({ status: "completed", created_at: d(12), completed_at: d(10) }), // 2 days, inside 30
      job({ status: "completed", created_at: d(26), completed_at: d(20) }), // 6 days, inside 30
      job({ status: "completed", created_at: d(70), completed_at: d(50) }), // 20 days, outside 30
    ];
    expect(repairFigures(jobs, 30, NOW)).toMatchObject({
      completed: 2,
      avgCompletionDays: 4,
      medianCompletionDays: 4,
    });
    expect(repairFigures(jobs, 90, NOW).completed).toBe(3);
  });

  it("puts completion times into speed bands", () => {
    const f = repairFigures(
      [
        job({ status: "completed", created_at: d(5), completed_at: d(3) }),
        job({ status: "completed", created_at: d(10), completed_at: d(3) }),
        job({ status: "completed", created_at: d(20), completed_at: d(3) }),
      ],
      90,
      NOW,
    );
    expect(f.bands).toEqual({ d2: 1, d7: 1, d14: 0, slow: 1 });
  });

  it("treats a job finished by its due date as on time", () => {
    expect(completedOnTime(job({ completed_at: d(5), due_at: d(4) }))).toBe(true);
    expect(completedOnTime(job({ completed_at: d(3), due_at: d(4) }))).toBe(false);
    expect(completedOnTime(job({ completed_at: d(3), due_at: null }))).toBeNull();
  });

  it("compares private and university-owned residences from each group's own jobs", () => {
    const jobs = [
      job({ accommodation_id: "pvt", due_at: d(2) }),
      job({ accommodation_id: "pvt" }),
      job({ accommodation_id: "uni", due_at: d(1) }),
    ];
    const c = repairsByGroup(residences, jobs, 90, NOW);
    expect(c.private.figures).toMatchObject({ open: 2, overdue: 1 });
    expect(c.private.overdueSharePct).toBe(50);
    expect(c.university.figures).toMatchObject({ open: 1, overdue: 1 });
    expect(c.university.overdueSharePct).toBe(100);
  });

  it("lists residences with the most overdue work first and overdue jobs longest-overdue first", () => {
    const jobs = [
      job({ accommodation_id: "pvt", due_at: d(1) }),
      job({ accommodation_id: "uni", due_at: d(9) }),
      job({ accommodation_id: "uni", due_at: d(4) }),
    ];
    expect(repairsByResidence(residences, jobs, 90, NOW).map((r) => r.id)).toEqual(["uni", "pvt"]);
    expect(overdueJobs(residences, jobs, NOW).map((j) => j.daysOverdue)).toEqual([9, 4, 1]);
  });

  it("counts a campus job as overdue exactly when Campus Maintenance does (past the item's target repair time)", () => {
    const base = {
      id: "c1",
      facility_id: "lib",
      zone_type: "library",
      item_code: "nope",
      priority: "medium",
      cost: null,
      resolved_at: null,
    };
    const late = { ...base, status: "open", created_at: d(4) }; // default target 72 h
    const fresh = { ...base, id: "c2", status: "open", created_at: d(1) };
    for (const i of [late, fresh])
      expect(repairFigures([campusIssueAsRepairJob(i)], 90, NOW).overdue).toBe(
        isOverSla(i, NOW) ? 1 : 0,
      );
    expect(isOverSla(late, NOW)).toBe(true);
    expect(isOverSla(fresh, NOW)).toBe(false);
  });

  it("treats a resolved campus job as completed with its resolution time", () => {
    const j = campusIssueAsRepairJob({
      id: "c3",
      facility_id: "lib",
      zone_type: "library",
      item_code: "x",
      priority: "low",
      cost: null,
      status: "resolved",
      created_at: d(6),
      resolved_at: d(3),
    });
    expect(repairFigures([j], 90, NOW)).toMatchObject({
      open: 0,
      completed: 1,
      avgCompletionDays: 3,
    });
  });

  it("keeps campus buildings in their own group, separate from university-owned residences", () => {
    const places = [...residences, { id: "lib", name: "Library", group: "campus" as const }];
    const jobs = [
      job({ accommodation_id: "uni" }),
      job({ accommodation_id: "lib" }),
      job({ accommodation_id: "lib" }),
    ];
    const c = repairsByGroup(places, jobs, 90, NOW);
    expect(c.university.figures.open).toBe(1);
    expect(c.campus.figures.open).toBe(2);
  });
});

describe("repair request, assignment and completion analytics", () => {
  it("separates current technician workload and unassigned jobs", () => {
    const rows = assignmentAnalytics(
      [
        { ...job({}), assignment_key: "tech1", assignment_label: "Electrical team" },
        {
          ...job({ status: "completed", created_at: d(5), completed_at: d(2) }),
          assignment_key: "tech1",
          assignment_label: "Electrical team",
        },
        job({}),
      ],
      90,
      NOW,
    );
    expect(rows.find((r) => r.key === "tech1")).toMatchObject({
      requests: 2,
      open: 1,
      completed: 1,
      avgCompletionDays: 3,
    });
    expect(rows.find((r) => r.key === "unassigned")?.open).toBe(1);
  });
  it("counts requests, dated assignments and completions in their actual months", () => {
    const rows = repairActivity(
      [
        {
          ...job({
            created_at: "2026-10-31T23:00:00Z",
            status: "completed",
            completed_at: "2026-11-04T10:00:00Z",
          }),
          assigned_at: "2026-11-02T10:00:00Z",
        },
        job({ created_at: "2026-10-10T10:00:00Z" }),
      ],
      NOW,
    );
    expect(rows.find((r) => r.month === "Nov 26")).toMatchObject({
      requests: 1,
      assignments: 1,
      completions: 1,
    });
    expect(rows.find((r) => r.month === "Oct 26")?.requests).toBe(1);
  });
});
