import { describe, expect, it } from "vitest";
import {
  REPORT_ZONES,
  itemsForZone,
  jobUpdateProblem,
  reportProblem,
  requestStage,
} from "@/lib/campus-staff-repairs";

describe("Staff repair reporting", () => {
  it("staff can report staff accommodation, offices and wider campus — never student residences", () => {
    const zones = REPORT_ZONES.map((z) => z.type);
    expect(zones[0]).toBe("staff_accommodation");
    expect(zones).toContain("office");
    expect(zones).toContain("lecture_hall");
    expect(zones).toContain("garden");
    expect(zones.some((z) => /residence|student/.test(z))).toBe(false);
  });

  it("every place offers 'Something else' as well as its usual faults", () => {
    const items = itemsForZone("staff_accommodation");
    expect(items.map((i) => i.code)).toContain("stf_geyser");
    expect(items.at(-1)?.code).toBe("other");
  });

  it("a report needs a place, a fault and the exact spot", () => {
    expect(
      reportProblem({ zone: "office", itemCode: "off_socket", title: "", locationDetail: "B204" }),
    ).toBeNull();
    expect(
      reportProblem({ zone: "office", itemCode: "off_socket", title: "", locationDetail: " " }),
    ).toMatch(/exactly where/);
    expect(
      reportProblem({ zone: "office", itemCode: "other", title: "", locationDetail: "B204" }),
    ).toBe("Describe the problem");
    expect(
      reportProblem({ zone: "student_residence", itemCode: "x", title: "t", locationDetail: "y" }),
    ).toBe("Choose where the problem is");
  });

  it("maintenance staff must say what was done to close a job", () => {
    expect(jobUpdateProblem("assigned", "resolved", "  ", "")).toMatch(/what was done/);
    expect(jobUpdateProblem("assigned", "resolved", "Replaced geyser element", "850")).toBeNull();
    expect(jobUpdateProblem("assigned", "in_progress", "", "")).toBeNull();
  });

  it("a closed job cannot be changed again, and cost can't be negative", () => {
    expect(jobUpdateProblem("resolved", "in_progress", "", "")).toBe(
      "This request is already closed",
    );
    expect(jobUpdateProblem("open", "resolved", "done", "-5")).toMatch(/zero or more/);
  });

  it("the reporter sees plain progress steps", () => {
    expect(requestStage({ status: "open", team_id: null }).label).toBe("Received");
    expect(requestStage({ status: "open", team_id: "t" }).label).toBe("With the maintenance team");
    expect(requestStage({ status: "resolved", team_id: "t" }).label).toBe("Fixed");
  });
});
