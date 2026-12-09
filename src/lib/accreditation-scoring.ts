/**
 * Accreditation score card = the inspection checklist. Nothing is scored by hand.
 *
 * Mirrors the database function compute_accreditation_score(), which is the source of truth:
 * - Each checklist area (category) is one score-card area. Area % = items Met ÷ items that apply (N/A removed).
 *   Pending items earn nothing until they are answered, so the score grows as the checklist is completed.
 * - Overall score = area percentages weighted by accreditation_area_weights (areas with no applicable items skipped).
 * - "Gate" areas (Building Compliance) carry no weight: every mandatory item must be Met with evidence, otherwise Reject.
 * - Result: any mandatory item missing → Reject; else ≥ pass threshold → Accredit (3 stars); ≥ conditional → Conditional (2 stars); else Reject.
 */
import type { ItemStatus } from "@/lib/accreditation-ratios";

export type AreaWeight = {
  category: string;
  label: string | null;
  weight: number;
  is_gate: boolean;
  sort_order: number;
};
export type PassStatus = "accredit" | "conditional" | "reject";

/** One area of the score card, as stored in accreditation_applications.section_scores. */
export type AreaResult = {
  code: string;
  name: string;
  weight: number;
  is_mandatory?: boolean;
  scored: number;
  max: number;
  percent: number;
  criteria_scored: number;
  criteria_total: number;
  met?: number;
  not_met?: number;
  pending?: number;
  na?: number;
};

export const DEFAULT_AREA_WEIGHT = 5;

export const ITEM_RESULT: Record<ItemStatus, { label: string; points: string }> = {
  compliant: { label: "Met", points: "1 / 1" },
  non_compliant: { label: "Not met", points: "0 / 1" },
  pending: { label: "Pending", points: "0 / 1" },
  not_applicable: { label: "N/A", points: "—" },
};

export function areaPercent(statuses: ItemStatus[]): {
  met: number;
  applicable: number;
  percent: number;
} {
  const applicable = statuses.filter((s) => s !== "not_applicable").length;
  const met = statuses.filter((s) => s === "compliant").length;
  return {
    met,
    applicable,
    percent: applicable > 0 ? Math.round((met / applicable) * 10000) / 100 : 0,
  };
}

export function passStatusFor(
  total: number,
  mandatoryMissing: boolean,
  pass: number,
  conditional: number,
): { status: PassStatus; stars: number | null } {
  if (mandatoryMissing) return { status: "reject", stars: null };
  if (total >= pass) return { status: "accredit", stars: 3 };
  if (total >= conditional) return { status: "conditional", stars: 2 };
  return { status: "reject", stars: null };
}

/** Same calculation as the database, for previews and tests. */
export function scoreChecklist(
  items: { category: string; status: ItemStatus }[],
  weights: AreaWeight[],
  opts: { mandatoryMissing: boolean; pass: number; conditional: number },
): {
  total: number;
  status: PassStatus;
  stars: number | null;
  areas: { category: string; percent: number; weight: number; gate: boolean }[];
} {
  const byCat = new Map<string, ItemStatus[]>();
  for (const i of items) byCat.set(i.category, [...(byCat.get(i.category) ?? []), i.status]);
  let sum = 0,
    wTotal = 0;
  const areas = [...byCat.entries()].map(([category, statuses]) => {
    const w = weights.find((x) => x.category === category);
    const weight = w ? Number(w.weight) : DEFAULT_AREA_WEIGHT;
    const gate = w?.is_gate ?? false;
    const { applicable, percent } = areaPercent(statuses);
    if (!gate && weight > 0 && applicable > 0) {
      sum += percent * weight;
      wTotal += weight;
    }
    return { category, percent, weight, gate };
  });
  const total = wTotal > 0 ? Math.round((sum / wTotal) * 100) / 100 : 0;
  return {
    total,
    ...passStatusFor(total, opts.mandatoryMissing, opts.pass, opts.conditional),
    areas,
  };
}
