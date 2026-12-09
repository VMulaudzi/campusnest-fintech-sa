import { describe, it, expect } from "vitest";
import {
  buildTrendReport,
  cycleYear,
  directionOf,
  residenceTrend,
  type TrendApp,
} from "@/lib/accreditation-trends";

const app = (o: Partial<TrendApp>): TrendApp => ({
  id: Math.random().toString(36),
  accommodation_id: "res1",
  status: "accredited",
  total_score: 80,
  pass_status: "accredit",
  star_rating: 3,
  section_scores: [],
  decision_at: null,
  valid_from: null,
  submitted_at: null,
  score_computed_at: "2025-03-01T10:00:00Z",
  created_at: "2025-03-01T10:00:00Z",
  accommodations: { name: "Res One" },
  ...o,
});

describe("annual accreditation trend", () => {
  it("compares each year with the year before", () => {
    const t = residenceTrend([
      app({ decision_at: "2024-04-01T10:00:00Z", total_score: 70 }),
      app({ decision_at: "2025-04-01T10:00:00Z", total_score: 82 }),
      app({ decision_at: "2026-04-01T10:00:00Z", total_score: 78 }),
    ]);
    expect(t.map((y) => y.year)).toEqual([2024, 2025, 2026]);
    expect(t.map((y) => y.direction)).toEqual(["first", "up", "down"]);
    expect(t[1].change).toBe(12);
    expect(t[2].change).toBe(-4);
  });
  it("changes under one point count as steady", () => {
    expect(directionOf(0.5)).toBe("steady");
    expect(directionOf(-0.9)).toBe("steady");
    expect(directionOf(1)).toBe("up");
  });
  it("leaves draft inspections out", () => {
    const t = residenceTrend([app({ status: "draft", decision_at: "2026-02-01T10:00:00Z" })]);
    expect(t).toHaveLength(0);
  });
  it("keeps only the latest result in a year", () => {
    const t = residenceTrend([
      app({ decision_at: "2026-02-01T10:00:00Z", total_score: 60, status: "rejected" }),
      app({ decision_at: "2026-08-01T10:00:00Z", total_score: 85 }),
    ]);
    expect(t).toHaveLength(1);
    expect(t[0].score).toBe(85);
    expect(t[0].outcome).toBe("accredited");
  });
  it("uses South African time for the year", () => {
    expect(
      cycleYear({
        decision_at: "2025-12-31T23:00:00Z",
        valid_from: null,
        submitted_at: null,
        created_at: "x",
      }),
    ).toBe(2026);
  });
});

describe("university trend report", () => {
  it("counts improving and declining residences per year", () => {
    const r = buildTrendReport([
      app({ accommodation_id: "a", decision_at: "2025-04-01T10:00:00Z", total_score: 70 }),
      app({ accommodation_id: "a", decision_at: "2026-04-01T10:00:00Z", total_score: 80 }),
      app({ accommodation_id: "b", decision_at: "2025-04-01T10:00:00Z", total_score: 90 }),
      app({
        accommodation_id: "b",
        decision_at: "2026-04-01T10:00:00Z",
        total_score: 75,
        status: "rejected",
      }),
    ]);
    const y2026 = r.years.find((y) => y.year === 2026)!;
    expect(y2026.assessed).toBe(2);
    expect(y2026.improved).toBe(1);
    expect(y2026.declined).toBe(1);
    expect(y2026.averageScore).toBe(77.5);
    expect(y2026.accredited).toBe(1);
    expect(y2026.notAccredited).toBe(1);
  });
});
