/**
 * Student Housing residence ownership: private accommodation (a landlord) or university-owned
 * (the university's Student Housing unit is the landlord). One portal manages both, and every
 * filter/report offers All / Private / University-owned plus a side-by-side comparison.
 * Mirrors accommodations.ownership / owner_university_id and the owns_accommodation() rule.
 */
import { WIFI_MIN_MBPS } from "@/lib/residence-issue-stats";

export const OWNERSHIPS = ["private", "university"] as const;
export type Ownership = (typeof OWNERSHIPS)[number];
export type OwnershipFilter = "all" | Ownership;

export const OWNERSHIP_LABEL: Record<Ownership, string> = {
  private: "Private accommodation",
  university: "University-owned",
};
export const OWNERSHIP_SHORT: Record<Ownership, string> = {
  private: "Private",
  university: "University-owned",
};

export const OWNERSHIP_FILTERS: { value: OwnershipFilter; label: string }[] = [
  { value: "all", label: "All residences" },
  { value: "private", label: "Private accommodation" },
  { value: "university", label: "University-owned" },
];

export const asOwnership = (v: string | null | undefined): Ownership =>
  v === "university" ? "university" : "private";

export function filterByOwnership<T extends { ownership?: string | null }>(
  rows: T[],
  filter: OwnershipFilter,
): T[] {
  if (filter === "all") return rows;
  return rows.filter((r) => asOwnership(r.ownership) === filter);
}

export function ownershipCounts(
  rows: { ownership?: string | null }[],
): Record<OwnershipFilter, number> {
  const university = rows.filter((r) => asOwnership(r.ownership) === "university").length;
  return { all: rows.length, private: rows.length - university, university };
}

/** The landlord shown for a residence: the university's Student Housing unit for university-owned ones. */
export function landlordLabel(
  r: { ownership?: string | null; landlord_name?: string | null },
  universityShort?: string | null,
): string {
  if (asOwnership(r.ownership) === "university")
    return `${universityShort?.trim() || "University"} Student Housing`;
  return r.landlord_name?.trim() || "Private landlord";
}

export type ComparableResidence = {
  ownership?: string | null;
  outcome: string | null;
  score: number | null;
  beds: number;
  occupied: number;
  open: number;
  overdue: number;
  avgWifi: number | null;
  avgFixDays?: number | null;
};

export type OwnershipSummary = {
  ownership: Ownership;
  residences: number;
  beds: number;
  occupied: number;
  occupancyPct: number | null;
  accreditedBedsPct: number | null;
  avgScore: number | null;
  open: number;
  overdue: number;
  avgFixDays: number | null;
  wifiBelow: number;
  wifiTested: number;
};

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
const avg = (xs: number[]) =>
  xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null;

/** Private vs university-owned side by side. Only decided accreditations count towards the average score. */
export function compareOwnership(rows: ComparableResidence[]): Record<Ownership, OwnershipSummary> {
  const one = (ownership: Ownership): OwnershipSummary => {
    const g = rows.filter((r) => asOwnership(r.ownership) === ownership);
    const beds = g.reduce((s, r) => s + r.beds, 0);
    const occupied = g.reduce((s, r) => s + r.occupied, 0);
    const accreditedBeds = g
      .filter((r) => r.outcome === "accredited" || r.outcome === "conditional")
      .reduce((s, r) => s + r.beds, 0);
    const decided = g.filter(
      (r) => r.score != null && r.outcome != null && r.outcome !== "in_progress",
    );
    const wifi = g.filter((r) => r.avgWifi != null);
    return {
      ownership,
      residences: g.length,
      beds,
      occupied,
      occupancyPct: pct(occupied, beds),
      accreditedBedsPct: pct(accreditedBeds, beds),
      avgScore: decided.length
        ? Math.round(decided.reduce((s, r) => s + (r.score ?? 0), 0) / decided.length)
        : null,
      open: g.reduce((s, r) => s + r.open, 0),
      overdue: g.reduce((s, r) => s + r.overdue, 0),
      avgFixDays: avg(g.map((r) => r.avgFixDays).filter((x): x is number => x != null)),
      wifiBelow: wifi.filter((r) => (r.avgWifi ?? 0) < WIFI_MIN_MBPS).length,
      wifiTested: wifi.length,
    };
  };
  return { private: one("private"), university: one("university") };
}

export type ResidenceOccupancy = {
  id: string;
  name: string;
  ownership: Ownership;
  beds: number;
  occupied: number;
  /** Empty beds; never negative even if more students are recorded than beds. */
  vacant: number;
  occupancyPct: number | null;
  /** Share of beds standing empty; null when the residence has no beds recorded. */
  vacancyPct: number | null;
};

export type OwnershipOccupancy = {
  ownership: Ownership;
  residences: ResidenceOccupancy[];
  beds: number;
  occupied: number;
  vacant: number;
  vacancyPct: number | null;
};

/** Beds, students and vacancy per residence, grouped private vs university-owned; emptiest residences first. */
export function occupancyByOwnership(
  rows: { id: string; name: string; ownership?: string | null; beds: number; occupied: number }[],
): Record<Ownership, OwnershipOccupancy> {
  const one = (ownership: Ownership): OwnershipOccupancy => {
    const residences = rows
      .filter((r) => asOwnership(r.ownership) === ownership)
      .map((r): ResidenceOccupancy => {
        const beds = Math.max(0, r.beds);
        const occupied = Math.max(0, r.occupied);
        const vacant = Math.max(0, beds - occupied);
        return {
          id: r.id,
          name: r.name,
          ownership,
          beds,
          occupied,
          vacant,
          occupancyPct: pct(Math.min(occupied, beds), beds),
          vacancyPct: pct(vacant, beds),
        };
      })
      .sort((a, b) => (b.vacancyPct ?? -1) - (a.vacancyPct ?? -1) || a.name.localeCompare(b.name));
    const beds = residences.reduce((s, r) => s + r.beds, 0);
    const occupied = residences.reduce((s, r) => s + r.occupied, 0);
    const vacant = residences.reduce((s, r) => s + r.vacant, 0);
    return { ownership, residences, beds, occupied, vacant, vacancyPct: pct(vacant, beds) };
  };
  return { private: one("private"), university: one("university") };
}
