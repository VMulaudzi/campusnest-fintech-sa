import { describe, expect, it } from "vitest";
import { housingDecisions, residenceRag, type ResidenceHealth } from "@/lib/housing-compliance";

const ok: ResidenceHealth = {
  id: "a",
  name: "A",
  outcome: "accredited",
  score: 94,
  validUntil: "2027-12-31",
  open: 2,
  overdue: 0,
  avgWifi: 26,
  occupied: 100,
};
const today = "2026-11-16";

describe("housing command centre rules", () => {
  it("an accredited residence with no overdue issues and Wi-Fi above 10 Mbps is green with no decisions", () => {
    expect(residenceRag(ok)).toBe("green");
    expect(housingDecisions([ok], today)).toEqual([]);
  });
  it("a rejected residence is red and asks to stop placements", () => {
    const r = { ...ok, outcome: "rejected" as const, occupied: 0 };
    expect(residenceRag(r)).toBe("red");
    const d = housingDecisions([r], today)[0]!;
    expect(d.level).toBe("critical");
    expect(d.title).toBe("Stop placements");
  });
  it("a rejected residence with students living there asks for a move plan", () => {
    expect(housingDecisions([{ ...ok, outcome: "rejected", occupied: 12 }], today)[0]!.title).toBe(
      "Plan to move 12 students",
    );
  });
  it("Wi-Fi averaging under 10 Mbps turns the residence amber and asks for an upgrade", () => {
    const r = { ...ok, avgWifi: 9.3 };
    expect(residenceRag(r)).toBe("amber");
    expect(housingDecisions([r], today).map((d) => d.title)).toEqual(["Wi-Fi averages 9.3 Mbps"]);
  });
  it("five or more overdue issues make the residence red and the decision critical", () => {
    const r = { ...ok, overdue: 5 };
    expect(residenceRag(r)).toBe("red");
    expect(housingDecisions([r], today)[0]!.level).toBe("critical");
    expect(residenceRag({ ...ok, overdue: 4 })).toBe("amber");
  });
  it("accreditation expiring within 90 days asks for renewal; 91 days does not", () => {
    expect(housingDecisions([{ ...ok, validUntil: "2027-02-14" }], today)[0]!.title).toBe(
      "Renewal due in 90 days",
    );
    expect(housingDecisions([{ ...ok, validUntil: "2027-02-15" }], today)).toEqual([]);
  });
  it("accredited but certificates missing is amber and asks for the certificate files", () => {
    const r = { ...ok, certificatesMissing: true };
    expect(residenceRag(r)).toBe("amber");
    const d = housingDecisions([r], today);
    expect(d.map((x) => [x.title, x.level])).toEqual([
      ["Accredited without certificate files", "warning"],
    ]);
  });
});
