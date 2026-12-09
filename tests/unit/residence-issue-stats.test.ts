import { describe, expect, it } from "vitest";
import { residenceStats, isOverdue, type IssueRow } from "@/lib/residence-issue-stats";
const now = new Date("2026-11-16T12:00:00Z").getTime();
const base: IssueRow = {
  id: "1",
  accommodation_id: "a",
  status: "open",
  priority: "high",
  category: "ict",
  title: "x",
  created_at: "2026-11-01T12:00:00Z",
  completed_at: null,
  due_at: "2026-11-05T12:00:00Z",
  provider_notes: null,
};
describe("residence issue stats", () => {
  it("an open issue past its due date is overdue; a resolved one is not", () => {
    expect(isOverdue(base, now)).toBe(true);
    expect(
      isOverdue({ ...base, status: "completed", completed_at: "2026-11-10T12:00:00Z" }, now),
    ).toBe(false);
  });
  it("Wi-Fi tests below 10 Mbps count against the residence", () => {
    const s = residenceStats(
      [],
      [
        { accommodation_id: "a", download_mbps: 9.9, created_at: "" },
        { accommodation_id: "a", download_mbps: 10, created_at: "" },
      ],
      now,
    );
    expect(s.wifiBelowPct).toBe(50);
  });
  it("average days to fix uses resolved issues only", () => {
    const s = residenceStats(
      [base, { ...base, id: "2", status: "completed", completed_at: "2026-11-05T12:00:00Z" }],
      [],
      now,
    );
    expect(s.avgFixDays).toBe(4);
    expect(s.open).toBe(1);
  });
});
