import { describe, expect, it } from "vitest";
import {
  commonFailures,
  currentPerResidence,
  scoreCardRejects,
  outcomeOf,
  residenceOutcomes,
  unmetItems,
  type OutcomeApp,
} from "@/lib/accreditation-outcomes";
import { wifiEntryError, wifiOutcome } from "@/lib/accreditation-wifi";

const app = (p: Partial<OutcomeApp> & { id: string; accommodation_id: string }): OutcomeApp => ({
  status: "draft",
  pass_status: null,
  total_score: null,
  star_rating: null,
  decision_at: null,
  valid_until: null,
  created_at: "2026-01-01T08:00:00Z",
  accommodations: { name: p.accommodation_id.toUpperCase() },
  ...p,
});

describe("accreditation outcome", () => {
  const today = "2026-11-16";
  it("accredited in the conditional band is conditionally accredited", () => {
    expect(
      outcomeOf(
        { status: "accredited", pass_status: "conditional", valid_until: "2027-11-01" },
        today,
      ),
    ).toBe("conditional");
  });
  it("accredited in the pass band is accredited", () => {
    expect(
      outcomeOf(
        { status: "accredited", pass_status: "accredit", valid_until: "2027-11-01" },
        today,
      ),
    ).toBe("accredited");
  });
  it("rejected stays rejected", () => {
    expect(outcomeOf({ status: "rejected", pass_status: "reject", valid_until: null }, today)).toBe(
      "rejected",
    );
  });
  it("accredited past its valid-until date is expired", () => {
    expect(
      outcomeOf(
        { status: "accredited", pass_status: "accredit", valid_until: "2026-11-15" },
        today,
      ),
    ).toBe("expired");
  });
  it("a draft is not yet decided", () => {
    expect(outcomeOf({ status: "draft", pass_status: "reject", valid_until: null }, today)).toBe(
      "in_progress",
    );
  });
  it("a residence's latest decided accreditation wins over a newer draft", () => {
    const picked = currentPerResidence([
      app({
        id: "old",
        accommodation_id: "a",
        status: "accredited",
        decision_at: "2025-11-01T08:00:00Z",
      }),
      app({
        id: "draft",
        accommodation_id: "a",
        status: "draft",
        created_at: "2026-10-01T08:00:00Z",
      }),
      app({
        id: "new",
        accommodation_id: "a",
        status: "rejected",
        decision_at: "2026-11-01T08:00:00Z",
      }),
    ]);
    expect(picked.map((a) => a.id)).toEqual(["new"]);
  });
});

describe("common items not met", () => {
  const rows = residenceOutcomes(
    [
      app({
        id: "1",
        accommodation_id: "a",
        status: "accredited",
        pass_status: "accredit",
        valid_until: "2099-01-01",
      }),
      app({
        id: "2",
        accommodation_id: "b",
        status: "accredited",
        pass_status: "conditional",
        valid_until: "2099-01-01",
      }),
      app({ id: "3", accommodation_id: "c", status: "rejected", pass_status: "reject" }),
    ],
    "2026-11-16",
  );
  const reqs = [
    { id: "fire", title: "Fire Certificate", category: "Building Compliance", is_mandatory: true },
    { id: "wifi", title: "Wi-Fi coverage", category: "ICT", is_mandatory: false },
  ];
  const unmet = unmetItems(
    rows,
    [
      { application_id: "2", requirement_id: "wifi", status: "non_compliant" },
      { application_id: "3", requirement_id: "wifi", status: "non_compliant" },
      { application_id: "3", requirement_id: "fire", status: "pending" },
      { application_id: "1", requirement_id: "wifi", status: "compliant" },
    ],
    reqs,
    [
      { application_id: "3", criterion_id: "c1", score: 0, is_not_applicable: false },
      { application_id: "1", criterion_id: "c1", score: 0, is_not_applicable: true },
    ],
    [{ id: "c1", title: "Burglar bars", section_name: "Safety", is_mandatory: false }],
  );

  it("ranks the item most residences fail on first, as a share of all residences", () => {
    const f = commonFailures(rows, unmet, "all");
    expect(f[0]).toMatchObject({ title: "Wi-Fi coverage", count: 2, percent: 67 });
  });
  it("counts a missing mandatory certificate on a decided accreditation as not met", () => {
    const f = commonFailures(rows, unmet, "rejected");
    expect(f.map((x) => x.title).sort()).toEqual([
      "Burglar bars",
      "Fire Certificate",
      "Wi-Fi coverage",
    ]);
  });
  it("ignores N/A scores and filters to the chosen result", () => {
    expect(commonFailures(rows, unmet, "accredited")).toEqual([]);
    expect(commonFailures(rows, unmet, "conditional").map((x) => x.title)).toEqual([
      "Wi-Fi coverage",
    ]);
  });
});

describe("Wi-Fi at 4 points", () => {
  const pts = (speeds: number[]) => speeds.map((s, i) => ({ point_no: i + 1, download_mbps: s }));
  it("stays pending until all 4 points are recorded", () => {
    expect(wifiOutcome(pts([50, 40, 30]), 10).status).toBe("pending");
  });
  it("is compliant when every point reaches 10 Mbps", () => {
    expect(wifiOutcome(pts([50, 40, 30, 10]), 10)).toMatchObject({
      status: "compliant",
      lowestDownload: 10,
    });
  });
  it("is non-compliant when any point is below 10 Mbps and names that point", () => {
    expect(wifiOutcome(pts([50, 9.9, 30, 12]), 10)).toMatchObject({
      status: "non_compliant",
      failingPoints: [2],
    });
  });
  it("needs a place and a download speed", () => {
    expect(wifiEntryError({ location: "", download: "20", upload: "", ping: "" })).not.toBeNull();
    expect(
      wifiEntryError({ location: "Study area", download: "", upload: "", ping: "" }),
    ).not.toBeNull();
    expect(
      wifiEntryError({ location: "Study area", download: "20", upload: "5", ping: "30" }),
    ).toBeNull();
  });
});

describe("accredited while the score card says Reject", () => {
  it("flags only accredited applications whose checklist score card is Reject", () => {
    expect(scoreCardRejects({ status: "accredited", pass_status: "reject" })).toBe(true);
    expect(scoreCardRejects({ status: "accredited", pass_status: "accredit" })).toBe(false);
    expect(scoreCardRejects({ status: "draft", pass_status: "reject" })).toBe(false);
    expect(scoreCardRejects({ status: "rejected", pass_status: "reject" })).toBe(false);
  });
});
