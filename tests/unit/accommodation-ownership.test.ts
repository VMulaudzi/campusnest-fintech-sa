import { describe, expect, it } from "vitest";
import {
  compareOwnership,
  filterByOwnership,
  landlordLabel,
  occupancyByOwnership,
  ownershipCounts,
} from "@/lib/accommodation-ownership";

const rows = [
  {
    id: "p1",
    ownership: "private",
    outcome: "accredited",
    score: 100,
    beds: 100,
    occupied: 90,
    open: 2,
    overdue: 0,
    avgWifi: 25,
    avgFixDays: 2,
  },
  {
    id: "p2",
    ownership: "private",
    outcome: "rejected",
    score: 40,
    beds: 50,
    occupied: 10,
    open: 6,
    overdue: 5,
    avgWifi: 6,
    avgFixDays: 9,
  },
  {
    id: "u1",
    ownership: "university",
    outcome: "conditional",
    score: 74,
    beds: 80,
    occupied: 80,
    open: 3,
    overdue: 1,
    avgWifi: 12,
    avgFixDays: 4,
  },
  {
    id: "u2",
    ownership: "university",
    outcome: "in_progress",
    score: 0,
    beds: 20,
    occupied: 0,
    open: 0,
    overdue: 0,
    avgWifi: null,
    avgFixDays: null,
  },
];

describe("Student Housing: private vs university-owned residences", () => {
  it("the filter keeps only the chosen kind of residence, and All keeps both", () => {
    expect(filterByOwnership(rows, "private").map((r) => r.id)).toEqual(["p1", "p2"]);
    expect(filterByOwnership(rows, "university").map((r) => r.id)).toEqual(["u1", "u2"]);
    expect(filterByOwnership(rows, "all")).toHaveLength(4);
    expect(ownershipCounts(rows)).toEqual({ all: 4, private: 2, university: 2 });
  });

  it("a residence with no ownership recorded counts as private", () => {
    expect(filterByOwnership([{ ownership: null }], "private")).toHaveLength(1);
  });

  it("the landlord of a university-owned residence is the university's Student Housing unit", () => {
    expect(landlordLabel({ ownership: "university", landlord_name: "Someone" }, "UVU")).toBe(
      "UVU Student Housing",
    );
    expect(landlordLabel({ ownership: "private", landlord_name: "Fulo Properties" }, "UVU")).toBe(
      "Fulo Properties",
    );
  });

  it("compares both kinds side by side; undecided accreditations don't drag the average score down", () => {
    const c = compareOwnership(rows);
    expect(c.private).toMatchObject({
      residences: 2,
      beds: 150,
      occupied: 100,
      occupancyPct: 67,
      accreditedBedsPct: 67,
      avgScore: 70,
      open: 8,
      overdue: 5,
      avgFixDays: 5.5,
      wifiBelow: 1,
      wifiTested: 2,
    });
    expect(c.university).toMatchObject({
      residences: 2,
      beds: 100,
      occupied: 80,
      occupancyPct: 80,
      accreditedBedsPct: 80,
      avgScore: 74,
      open: 3,
      overdue: 1,
      avgFixDays: 4,
      wifiBelow: 0,
      wifiTested: 1,
    });
  });
});

describe("Student Housing occupancy chart: beds and vacancy per residence", () => {
  const res = [
    { id: "p1", name: "Alpha", ownership: "private", beds: 100, occupied: 90 },
    { id: "p2", name: "Beta", ownership: "private", beds: 50, occupied: 10 },
    { id: "u1", name: "Riverside", ownership: "university", beds: 60, occupied: 52 },
    { id: "u2", name: "KaNyamazane", ownership: "university", beds: 45, occupied: 36 },
  ];

  it("works out empty beds and vacancy rate for each residence", () => {
    const o = occupancyByOwnership(res);
    expect(o.university.residences.find((r) => r.id === "u1")).toMatchObject({
      beds: 60,
      occupied: 52,
      vacant: 8,
      vacancyPct: 13,
      occupancyPct: 87,
    });
    expect(o.university.residences.find((r) => r.id === "u2")).toMatchObject({
      vacant: 9,
      vacancyPct: 20,
    });
  });

  it("totals each kind of residence separately", () => {
    const o = occupancyByOwnership(res);
    expect(o.private).toMatchObject({ beds: 150, occupied: 100, vacant: 50, vacancyPct: 33 });
    expect(o.university).toMatchObject({ beds: 105, occupied: 88, vacant: 17, vacancyPct: 16 });
  });

  it("lists the emptiest residences first", () => {
    expect(occupancyByOwnership(res).private.residences.map((r) => r.id)).toEqual(["p2", "p1"]);
  });

  it("never shows negative empty beds when more students are recorded than beds", () => {
    const o = occupancyByOwnership([
      { id: "x", name: "Full", ownership: "private", beds: 10, occupied: 12 },
    ]);
    expect(o.private.residences[0]).toMatchObject({ vacant: 0, vacancyPct: 0, occupancyPct: 100 });
  });

  it("a residence with no beds recorded has no vacancy rate", () => {
    expect(
      occupancyByOwnership([
        { id: "z", name: "New", ownership: "university", beds: 0, occupied: 0 },
      ]).university.residences[0]?.vacancyPct,
    ).toBeNull();
  });
});
