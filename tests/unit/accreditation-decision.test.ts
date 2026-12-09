import { describe, it, expect } from "vitest";
import {
  decisionAvailability,
  decisionReasonsFromChecklist,
  decisionSummary,
  scorecardOutcome,
} from "@/lib/accreditation-decision";

const reqs = [
  {
    id: "fire",
    code: "FIRE",
    title: "Fire Certificate",
    category: "Building Compliance",
    is_mandatory: true,
    sort_order: 1,
    standard_code: "FIRE",
    university_id: null,
  },
  {
    id: "roof",
    code: "ROOF",
    title: "Roof Loading Certificate",
    category: "Building Compliance",
    is_mandatory: true,
    sort_order: 2,
    standard_code: "ROOF",
    university_id: null,
  },
  {
    id: "shower",
    code: "RATIO-SHOWER",
    title: "Showers",
    category: "Facility ratios (NSFAS)",
    is_mandatory: false,
    sort_order: 10,
  },
  {
    id: "lamp",
    code: "ROOM-LAMP",
    title: "Study lamp",
    category: "Room compliance",
    is_mandatory: false,
    sort_order: 20,
  },
  {
    id: "fence",
    code: "SAF-02",
    title: "Electric fence",
    category: "Safety",
    is_mandatory: false,
    sort_order: 5,
  },
];
const area = (c: string) => ({
  label: c === "Safety" ? "Safety & security" : c,
  order: ["Building Compliance", "Safety", "Facility ratios (NSFAS)", "Room compliance"].indexOf(c),
});

describe("decision reasons come from the score card", () => {
  it("lists a mandatory certificate marked Compliant without a file as 'no certificate attached'", () => {
    const r = decisionReasonsFromChecklist(
      [
        { requirement_id: "fire", status: "compliant" },
        { requirement_id: "roof", status: "compliant" },
      ],
      reqs.slice(0, 2),
      (id) => (id === "roof" ? 1 : 0),
      area,
    );
    expect(r).toEqual([
      expect.objectContaining({ requirement_id: "fire", mandatory: true, reason: "no_evidence" }),
    ]);
  });

  it("lists a standard certificate missing from the checklist", () => {
    const r = decisionReasonsFromChecklist(
      [{ requirement_id: "fire", status: "compliant" }],
      reqs.slice(0, 2),
      () => 1,
      area,
    );
    expect(r.map((x) => [x.requirement_id, x.reason])).toEqual([["roof", "not_on_checklist"]]);
  });

  it("lists every non-mandatory item Not met or Pending, mandatory first then area order", () => {
    const r = decisionReasonsFromChecklist(
      [
        { requirement_id: "fire", status: "non_compliant" },
        { requirement_id: "roof", status: "compliant" },
        { requirement_id: "lamp", status: "non_compliant" },
        { requirement_id: "shower", status: "pending" },
        { requirement_id: "fence", status: "compliant" },
      ],
      reqs,
      () => 1,
      area,
    );
    expect(r.map((x) => [x.requirement_id, x.reason])).toEqual([
      ["fire", "not_met"],
      ["shower", "not_answered"],
      ["lamp", "not_met"],
    ]);
  });

  it("met and N/A items are never listed", () => {
    const r = decisionReasonsFromChecklist(
      [
        { requirement_id: "fire", status: "compliant" },
        { requirement_id: "roof", status: "compliant" },
        { requirement_id: "lamp", status: "not_applicable" },
        { requirement_id: "fence", status: "compliant" },
      ],
      reqs,
      () => 1,
      area,
    );
    expect(r).toEqual([]);
  });
});

describe("score card outcome the decision must follow", () => {
  const mand = [
    {
      requirement_id: "fire",
      code: "FIRE",
      title: "Fire Certificate",
      area: "Building Compliance",
      mandatory: true,
      reason: "not_met" as const,
    },
  ];
  const lamp = [
    {
      requirement_id: "lamp",
      code: "ROOM-LAMP",
      title: "Study lamp",
      area: "Room compliance",
      mandatory: false,
      reason: "not_met" as const,
    },
  ];
  it("any mandatory item missing rejects, even at 100%", () =>
    expect(scorecardOutcome(mand, 100, 80, 70)).toBe("reject"));
  it("between thresholds is conditional", () =>
    expect(scorecardOutcome(lamp, 76.33, 80, 70)).toBe("conditional"));
  it("below the conditional threshold rejects", () =>
    expect(scorecardOutcome(lamp, 66.08, 80, 70)).toBe("reject"));
  it("at the pass threshold accredits", () =>
    expect(scorecardOutcome([], 80, 80, 70)).toBe("accredit"));

  it("rejection text names the mandatory items and the low score", () => {
    const t = decisionSummary([...mand, ...lamp], "reject", 66.08, 80, 70);
    expect(t).toContain("Score card result: Reject (66.08%).");
    expect(t).toContain("Mandatory items missing (automatic reject): Fire Certificate (not met).");
    expect(t).toContain("below the 70% needed for conditional accreditation");
    expect(t).toContain("Items not met: Room compliance: Study lamp (not met).");
  });

  it("conditional text lists the items to fix", () => {
    expect(decisionSummary(lamp, "conditional", 76.33, 80, 70)).toBe(
      "Score card result: Conditional (76.33%, below the 80% needed for full accreditation). Conditions — fix these items: Room compliance: Study lamp (not met).",
    );
  });
});

describe("earlier approvals stay in place", () => {
  it("an accredited residence whose score card now rejects shows a warning, with no decision to record", () => {
    expect(decisionAvailability("accredited", "reject")).toEqual({
      canDecide: false,
      mismatch: true,
    });
  });
  it("an accredited residence whose score card still passes shows no warning", () => {
    expect(decisionAvailability("accredited", "accredit")).toEqual({
      canDecide: false,
      mismatch: false,
    });
  });
  it("rejected and expired applications are not re-decided", () => {
    expect(decisionAvailability("rejected", "accredit").canDecide).toBe(false);
    expect(decisionAvailability("expired", "reject").canDecide).toBe(false);
  });
  it("an application under review can be decided", () => {
    expect(decisionAvailability("under_review", "reject")).toEqual({
      canDecide: true,
      mismatch: false,
    });
  });
});
