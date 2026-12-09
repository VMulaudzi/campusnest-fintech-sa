import { describe, expect, it } from "vitest";
import {
  cellFor,
  requirementText,
  sortRequirements,
  tally,
  type Requirement,
} from "@/lib/accreditation-breakdown";
import type { ItemStatus } from "@/lib/accreditation-ratios";

const showers: Requirement = {
  id: "s",
  category: "Facility ratios (NSFAS)",
  title: "Showers",
  answer_type: "ratio",
  is_mandatory: false,
  ratio_students_per_unit: 5,
  min_value: null,
  unit_label: null,
  sort_order: 1,
};
const wifiReq: Requirement = {
  ...showers,
  id: "w",
  category: "ICT",
  title: "Wi-Fi",
  answer_type: "wifi_points",
  ratio_students_per_unit: null,
  min_value: 10,
};
const item = (v: number | null, status = "pending") => ({
  application_id: "a",
  requirement_id: "s",
  status,
  provided_value: v,
  evidence_note: null,
});

describe("accreditation breakdown", () => {
  it("showers are 1 per 5 students: 72 students need 15, so 4 showers are not met and short by 11", () => {
    expect(requirementText(showers)).toBe("1 per 5 students");
    const c = cellFor(showers, item(4), 72, []);
    expect(c.status).toBe("non_compliant");
    expect(c.detail).toBe("4 provided, needs 15 — short by 11");
  });
  it("112 students with 25 showers meets the 1:5 ratio", () => {
    expect(cellFor(showers, item(25), 112, []).status).toBe("compliant");
  });
  it("Wi-Fi fails when any of the 4 points is under 10 Mbps", () => {
    const tests = [12, 11, 9.9, 20].map((d, i) => ({
      application_id: "a",
      point_no: i + 1,
      location: `P${i + 1}`,
      download_mbps: d,
    }));
    const c = cellFor(wifiReq, item(null), null, tests);
    expect(c.status).toBe("non_compliant");
    expect(c.value).toBe("slowest 9.9 Mbps");
  });
  it("safety comes right after building compliance in the breakdown", () => {
    const s = sortRequirements([
      { category: "ICT", sort_order: 0, title: "x" },
      { category: "Safety", sort_order: 0, title: "y" },
      { category: "Building Compliance", sort_order: 0, title: "z" },
    ]);
    expect(s.map((r) => r.category)).toEqual(["Building Compliance", "Safety", "ICT"]);
  });
  it("N/A and pending items are left out of the met-of-assessed count", () => {
    const c = (status: ItemStatus) => ({ status, label: "", value: null, detail: null });
    expect(tally([c("compliant"), c("non_compliant"), c("not_applicable"), c("pending")])).toEqual({
      met: 1,
      notMet: 1,
      pending: 1,
      total: 2,
    });
  });
});
