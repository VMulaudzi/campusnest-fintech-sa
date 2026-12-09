import { describe, expect, it } from "vitest";
import {
  formatRatio,
  minimumOutcome,
  ratioOutcome,
  requiredUnits,
  selectableStatuses,
} from "@/lib/accreditation-ratios";

describe("NSFAS facility ratios", () => {
  it("5 students per shower: 120 students need 24 showers", () => {
    expect(requiredUnits(120, 5)).toBe(24);
    expect(ratioOutcome(120, 24, 5).status).toBe("compliant");
    expect(ratioOutcome(120, 23, 5)).toMatchObject({ status: "non_compliant", shortfall: 1 });
  });

  it("7 students per basin: 120 students need 18 basins", () => {
    expect(requiredUnits(120, 7)).toBe(18);
    expect(ratioOutcome(120, 18, 7).status).toBe("compliant");
    expect(ratioOutcome(120, 17, 7).status).toBe("non_compliant");
  });

  it("calculates the residence's own ratio", () => {
    expect(formatRatio(ratioOutcome(120, 26, 5).studentsPerUnit)).toBe("1 : 4.6");
    expect(formatRatio(ratioOutcome(100, 20, 5).studentsPerUnit)).toBe("1 : 5");
  });

  it("stays pending until both the student number and the count are entered; zero provided fails", () => {
    expect(ratioOutcome(null, 10, 5).status).toBe("pending");
    expect(ratioOutcome(50, null, 5).status).toBe("pending");
    expect(ratioOutcome(50, 0, 5).status).toBe("non_compliant");
  });
});

describe("room size minimums", () => {
  it("sharing rooms need at least 14 m², singles at least 8 m²", () => {
    expect(minimumOutcome(14, 14)).toBe("compliant");
    expect(minimumOutcome(13.5, 14)).toBe("non_compliant");
    expect(minimumOutcome(8, 8)).toBe("compliant");
    expect(minimumOutcome(7.9, 8)).toBe("non_compliant");
  });
});

describe("yes / no items", () => {
  it("can only be answered Yes or No, never N/A", () => {
    expect(selectableStatuses("yes_no", false)).not.toContain("not_applicable");
  });
});
