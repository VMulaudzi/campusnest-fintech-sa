import { describe, expect, it } from "vitest";
import { buildOccupancyReportPdf, occupancyHeadline, occupancyReportFileName } from "@/lib/occupancy-report";
import { occupancyByOwnership } from "@/lib/accommodation-ownership";

const rows = [
  { id: "p1", name: "Lowveld Student Village", ownership: "private", beds: 120, occupied: 112 },
  { id: "p2", name: "Sunrise Student Heights", ownership: "private", beds: 54, occupied: 0 },
  { id: "u1", name: "Riverside Student Lodge", ownership: "university", beds: 60, occupied: 52 },
  { id: "u2", name: "KaNyamazane Campus House", ownership: "university", beds: 45, occupied: 36 },
];

describe("Occupancy PDF report", () => {
  it("states which kind of residence has fewer empty beds, and by how much", () => {
    expect(occupancyHeadline(occupancyByOwnership(rows))).toBe(
      "University-owned residences have 20 percentage points fewer empty beds than private accommodation (16% vs 36% vacant).",
    );
  });

  it("has no comparison sentence when only one kind of residence is in the report", () => {
    expect(occupancyHeadline(occupancyByOwnership(rows.filter((r) => r.ownership === "private")))).toBeNull();
  });

  it("prints every residence's beds and vacancy rate in the PDF", () => {
    const pdf = buildOccupancyReportPdf(rows, { universityName: "Ubuntu Valley University", generatedAt: new Date("2026-11-20T10:00:00Z") }).output();
    for (const name of ["Lowveld Student Village", "Sunrise Student Heights", "Riverside Student Lodge", "KaNyamazane Campus House"]) expect(pdf).toContain(name);
    expect(pdf).toContain("13% vacant");
    expect(pdf).toContain("100% vacant");
  });

  it("names the file after the university and the South African date", () => {
    expect(occupancyReportFileName("Ubuntu Valley University", new Date("2026-11-20T23:30:00Z"))).toBe("occupancy-private-vs-university-ubuntu-valley-university-2026-11-21.pdf");
  });
});
