/**
 * Accreditation checklist answer types and NSFAS facility-ratio maths.
 *
 * Mirrors the database trigger tg_checklist_item_answer_rules(), which is the source of truth:
 * - status  : Compliant / Non-compliant / N/A, chosen by the inspector
 * - yes_no  : Yes (compliant) / No (non-compliant) only, never N/A
 * - ratio   : units provided vs students housed; compliant when students ÷ units ≤ the NSFAS ratio
 * - minimum : measured value (e.g. smallest room in m²) must be at least the minimum
 * - wifi_points : speed tests at 4 points; every point must reach the minimum download (see accreditation-wifi.ts)
 */
export type AnswerType = "status" | "yes_no" | "ratio" | "minimum" | "wifi_points";
export type ItemStatus = "pending" | "compliant" | "non_compliant" | "not_applicable";

export const ANSWER_TYPES: { value: AnswerType; label: string; hint: string }[] = [
  {
    value: "status",
    label: "Compliant / Non-compliant",
    hint: "Inspector picks Compliant, Non-compliant or N/A.",
  },
  { value: "yes_no", label: "Yes / No", hint: "Only Yes or No — it can't be marked N/A." },
  {
    value: "ratio",
    label: "Ratio (students per unit)",
    hint: "Inspector enters how many the residence provides; the ratio is calculated.",
  },
  {
    value: "minimum",
    label: "Minimum measurement",
    hint: "Inspector enters a measurement; it must be at least the minimum.",
  },
  {
    value: "wifi_points",
    label: "Wi-Fi speed at 4 points",
    hint: "Inspector records a speed test at 4 points in the residence; every point must reach the minimum download.",
  },
];

export type RatioOutcome = {
  status: ItemStatus;
  /** Fewest units needed to meet the NSFAS ratio for this many students. */
  required: number | null;
  /** Students per unit at this residence, e.g. 4.6 means 1 unit per 4.6 students. */
  studentsPerUnit: number | null;
  /** Units still missing to meet the ratio (0 when compliant). */
  shortfall: number | null;
};

export function requiredUnits(students: number | null | undefined, perUnit: number): number | null {
  if (!students || students <= 0 || perUnit <= 0) return null;
  return Math.ceil(students / perUnit);
}

export function ratioOutcome(
  students: number | null | undefined,
  provided: number | null | undefined,
  perUnit: number,
): RatioOutcome {
  const required = requiredUnits(students, perUnit);
  if (provided === null || provided === undefined || !students || students <= 0) {
    return { status: "pending", required, studentsPerUnit: null, shortfall: null };
  }
  if (provided <= 0)
    return { status: "non_compliant", required, studentsPerUnit: null, shortfall: required };
  const studentsPerUnit = students / provided;
  const ok = studentsPerUnit <= perUnit;
  return {
    status: ok ? "compliant" : "non_compliant",
    required,
    studentsPerUnit,
    shortfall: required === null ? null : Math.max(0, required - provided),
  };
}

export function minimumOutcome(value: number | null | undefined, min: number): ItemStatus {
  if (value === null || value === undefined) return "pending";
  return value >= min ? "compliant" : "non_compliant";
}

/** "1 : 4.6" style ratio for display (one decimal, trailing .0 dropped). */
export function formatRatio(studentsPerUnit: number | null): string {
  if (studentsPerUnit === null) return "—";
  const n = Math.round(studentsPerUnit * 10) / 10;
  return `1 : ${Number.isInteger(n) ? n : n.toFixed(1)}`;
}

/** Statuses the inspector may choose by hand (ratio/minimum are calculated, except N/A). */
export function selectableStatuses(type: AnswerType, isMandatory: boolean): ItemStatus[] {
  if (type === "yes_no") return ["pending", "compliant", "non_compliant"];
  if (type === "ratio" || type === "minimum" || type === "wifi_points")
    return ["pending", "not_applicable"];
  return isMandatory
    ? ["pending", "compliant", "non_compliant"]
    : ["pending", "compliant", "non_compliant", "not_applicable"];
}

export function statusLabel(type: AnswerType, status: ItemStatus): string {
  if (type === "yes_no") {
    if (status === "compliant") return "Yes";
    if (status === "non_compliant") return "No";
  }
  return {
    pending: "Pending",
    compliant: "Compliant",
    non_compliant: "Non-compliant",
    not_applicable: "N/A",
  }[status];
}

/** Students housed suggested from the residence's beds (sum of room capacities). */
export function bedCount(rooms: { capacity: number | null }[]): number {
  return rooms.reduce((n, r) => n + (r.capacity ?? 0), 0);
}
