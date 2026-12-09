import { describe, it, expect } from "vitest";
import {
  areaPercent,
  passStatusFor,
  scoreChecklist,
  type AreaWeight,
} from "@/lib/accreditation-scoring";

const W: AreaWeight[] = [
  { category: "Building Compliance", label: null, weight: 0, is_gate: true, sort_order: 1 },
  { category: "Safety", label: null, weight: 20, is_gate: false, sort_order: 2 },
  { category: "Facility ratios (NSFAS)", label: null, weight: 20, is_gate: false, sort_order: 3 },
];

describe("score card comes from the checklist", () => {
  it("an area scores items met out of items that apply, ignoring N/A", () => {
    expect(areaPercent(["compliant", "compliant", "non_compliant", "not_applicable"])).toEqual({
      met: 2,
      applicable: 3,
      percent: 66.67,
    });
  });

  it("pending checklist items earn no points yet", () => {
    expect(areaPercent(["compliant", "pending"]).percent).toBe(50);
  });

  it("weights areas: Safety 100% and ratios 60% at equal weight gives 80", () => {
    const r = scoreChecklist(
      [
        ...Array(8).fill({ category: "Safety", status: "compliant" }),
        ...Array(3).fill({ category: "Facility ratios (NSFAS)", status: "compliant" }),
        ...Array(2).fill({ category: "Facility ratios (NSFAS)", status: "non_compliant" }),
      ],
      W,
      { mandatoryMissing: false, pass: 85, conditional: 70 },
    );
    expect(r.total).toBe(80);
    expect(r.status).toBe("conditional");
    expect(r.stars).toBe(2);
  });

  it("Building Compliance is a gate and adds no points", () => {
    const r = scoreChecklist(
      [
        { category: "Building Compliance", status: "non_compliant" },
        { category: "Safety", status: "compliant" },
      ],
      W,
      { mandatoryMissing: false, pass: 85, conditional: 70 },
    );
    expect(r.total).toBe(100);
  });

  it("a missing mandatory certificate rejects even a perfect score", () => {
    expect(passStatusFor(100, true, 85, 70)).toEqual({ status: "reject", stars: null });
  });

  it("pass and conditional thresholds decide the result", () => {
    expect(passStatusFor(85, false, 85, 70).status).toBe("accredit");
    expect(passStatusFor(69.9, false, 85, 70).status).toBe("reject");
  });
});
