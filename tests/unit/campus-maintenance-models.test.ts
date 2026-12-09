import { describe, it, expect } from "vitest";
import {
  ZONES,
  repeatAlerts,
  forecastFailures,
  isOverSla,
  findItem,
  type CampusIssue,
} from "@/lib/campus-maintenance-models";

const now = new Date("2026-11-19T12:00:00Z").getTime();
const day = 86_400_000;
const mk = (daysAgo: number, code = "abl_flush", status = "open", fac = "f1"): CampusIssue => ({
  id: String(Math.random()),
  facility_id: fac,
  zone_type: "ablution",
  item_code: code,
  status,
  priority: "medium",
  created_at: new Date(now - daysAgo * day).toISOString(),
  resolved_at: null,
  cost: null,
});

describe("campus maintenance models", () => {
  it("covers institutional buildings only, never housing", () => {
    const types = ZONES.map((z) => z.type as string);
    expect(types).not.toContain("residence");
    for (const t of ["office", "admin_block", "lecture_hall", "library", "laboratory", "garden"])
      expect(types).toContain(t);
  });
  it("staff accommodation is maintained by University Maintenance, student residences are not", () => {
    const types = ZONES.map((z) => z.type as string);
    expect(types).toContain("staff_accommodation");
    expect(types.some((t) => /student|residence|housing/.test(t))).toBe(false);
  });
  it("flags 3 repeats of the same item at one facility within 90 days", () => {
    expect(repeatAlerts([mk(5), mk(30), mk(60)], now)).toHaveLength(1);
    expect(repeatAlerts([mk(5), mk(30), mk(120)], now)).toHaveLength(0);
  });
  it("forecasts from observed gaps when 2+ reports exist", () => {
    const [fc] = forecastFailures([mk(40), mk(20)], now);
    expect(fc.intervalDays).toBe(20);
    expect(fc.dueInDays).toBe(0);
  });
  it("forecasts from catalogue interval with one report", () => {
    const [fc] = forecastFailures([mk(10)], now);
    expect(fc.intervalDays).toBe(findItem("abl_flush")!.meanDaysBetweenFailures);
  });
  it("blocked toilet is over SLA after 4 hours, resolved never is", () => {
    const i = { ...mk(0, "abl_blocked"), created_at: new Date(now - 5 * 3_600_000).toISOString() };
    expect(isOverSla(i, now)).toBe(true);
    expect(isOverSla({ ...i, status: "resolved" }, now)).toBe(false);
  });
});

import {
  routeTeam,
  inspectionStatus,
  nextDueAfter,
  groupReport,
  type RoutingRule,
} from "@/lib/campus-maintenance-models";

describe("campus routing, inspections and reports", () => {
  const rule = (team: string, p: Partial<RoutingRule>): RoutingRule => ({
    id: team,
    team_id: team,
    created_at: "2026-01-01",
    facility_id: null,
    zone_type: null,
    trade: null,
    item_code: null,
    ...p,
  });
  const rules = [
    rule("plumbers", { trade: "plumbing" }),
    rule("library-team", { facility_id: "lib" }),
    rule("lab-gas", { item_code: "lab_gas" }),
  ];
  it("sends a request to the most specific matching team", () => {
    expect(
      routeTeam(rules, {
        facility_id: "x",
        zone_type: "ablution",
        trade: "plumbing",
        item_code: "abl_tap",
      }),
    ).toBe("plumbers");
    expect(
      routeTeam(rules, {
        facility_id: "lib",
        zone_type: "library",
        trade: "plumbing",
        item_code: "abl_tap",
      }),
    ).toBe("library-team");
    expect(
      routeTeam(rules, {
        facility_id: "lib",
        zone_type: "laboratory",
        trade: "gas",
        item_code: "lab_gas",
      }),
    ).toBe("lab-gas");
    expect(
      routeTeam(rules, {
        facility_id: "x",
        zone_type: "garden",
        trade: "grounds",
        item_code: "gar_tree",
      }),
    ).toBeNull();
  });
  it("marks inspections overdue, due today, due within 7 days", () => {
    expect(inspectionStatus("2026-11-17", "2026-11-19")).toEqual({ status: "overdue", days: 2 });
    expect(inspectionStatus("2026-11-19", "2026-11-19").status).toBe("due_today");
    expect(inspectionStatus("2026-11-26", "2026-11-19").status).toBe("due_soon");
    expect(inspectionStatus("2026-11-27", "2026-11-19").status).toBe("scheduled");
  });
  it("next due date counts from the day the inspection was done", () => {
    expect(nextDueAfter("2026-11-19", 30)).toBe("2026-12-19");
  });
  it("reports open, overdue, repair hours and cost per building", () => {
    const now = new Date("2026-11-19T12:00:00Z").getTime();
    const base = {
      zone_type: "office",
      item_code: "off_socket",
      priority: "medium",
      cost: null,
    } as const;
    const rows = groupReport(
      [
        {
          ...base,
          id: "1",
          facility_id: "A",
          status: "resolved",
          created_at: "2026-11-10T00:00:00Z",
          resolved_at: "2026-11-10T10:00:00Z",
          cost: 100,
        },
        {
          ...base,
          id: "2",
          facility_id: "A",
          status: "resolved",
          created_at: "2026-11-11T00:00:00Z",
          resolved_at: "2026-11-11T20:00:00Z",
          cost: 50,
        },
        {
          ...base,
          id: "3",
          facility_id: "A",
          status: "open",
          created_at: "2026-11-15T00:00:00Z",
          resolved_at: null,
        },
      ],
      (i) => i.facility_id ?? "-",
      (k) => k,
      now,
    );
    expect(rows[0]).toMatchObject({
      total: 3,
      open: 1,
      overdue: 1,
      avgRepairHours: 15,
      medianRepairHours: 15,
      cost: 150,
    });
  });
});
