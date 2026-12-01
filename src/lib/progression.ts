/**
 * Progression prognosis model.
 *
 * A transparent, deterministic baseline that estimates a funded student's
 * chance of passing the current academic year and of completing the whole
 * qualification. The narrative layer (see support-programme.functions.ts) explains
 * and refines this baseline — it never replaces it, so every number shown to
 * a funder can be traced back to the indicators captured on the visit.
 */

export type ProgressionInputs = {
  credits_attempted: number | null;
  credits_passed: number | null;
  average_mark: number | null;
  attendance_pct: number | null;
  assignment_submission_pct: number | null;
  wellbeing_score: number | null;
  financial_stress_score: number | null;
  housing_stability_score: number | null;
  support_engagement_score: number | null;
  year_of_study?: number | null;
  years_remaining?: number | null;
};

export type Driver = { label: string; impact: number; note: string };

export type ProgressionResult = {
  passProbability: number;
  completionProbability: number;
  riskBand: "low" | "moderate" | "high" | "critical";
  drivers: Driver[];
};

const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
const num = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? null : Number(v));

/** Weights sum to 100 — each indicator contributes a share of the pass score. */
const WEIGHTS = {
  creditRatio: 30,
  averageMark: 25,
  attendance: 15,
  submissions: 10,
  wellbeing: 6,
  financial: 6,
  housing: 4,
  engagement: 4,
} as const;

/** Map a 1–5 rating to a 0–100 contribution (5 = best). */
const fromRating = (v: number | null, invert = false) => {
  if (v === null) return null;
  const pct = ((clamp(v, 1, 5) - 1) / 4) * 100;
  return invert ? 100 - pct : pct;
};

export function scoreProgression(input: ProgressionInputs): ProgressionResult {
  const attempted = num(input.credits_attempted);
  const passed = num(input.credits_passed);
  const creditRatio = attempted && attempted > 0 ? clamp(((passed ?? 0) / attempted) * 100) : null;

  const parts: Array<{ key: keyof typeof WEIGHTS; label: string; value: number | null; note: string }> = [
    {
      key: "creditRatio",
      label: "Credits passed vs attempted",
      value: creditRatio,
      note: creditRatio === null ? "No credit record captured yet" : `${Math.round(creditRatio)}% of credits passed`,
    },
    {
      key: "averageMark",
      label: "Average mark",
      value: num(input.average_mark) === null ? null : clamp(Number(input.average_mark)),
      note: num(input.average_mark) === null ? "No marks captured" : `${Math.round(Number(input.average_mark))}% average`,
    },
    {
      key: "attendance",
      label: "Class attendance",
      value: num(input.attendance_pct) === null ? null : clamp(Number(input.attendance_pct)),
      note: num(input.attendance_pct) === null ? "Attendance not captured" : `${Math.round(Number(input.attendance_pct))}% attendance`,
    },
    {
      key: "submissions",
      label: "Assignment submissions",
      value: num(input.assignment_submission_pct) === null ? null : clamp(Number(input.assignment_submission_pct)),
      note:
        num(input.assignment_submission_pct) === null
          ? "Submission rate not captured"
          : `${Math.round(Number(input.assignment_submission_pct))}% submitted on time`,
    },
    { key: "wellbeing", label: "Wellbeing", value: fromRating(num(input.wellbeing_score)), note: "Visit wellbeing rating" },
    {
      key: "financial",
      label: "Financial pressure",
      value: fromRating(num(input.financial_stress_score), true),
      note: "Higher stress lowers the score",
    },
    { key: "housing", label: "Housing stability", value: fromRating(num(input.housing_stability_score)), note: "Accommodation stability" },
    {
      key: "engagement",
      label: "Support engagement",
      value: fromRating(num(input.support_engagement_score)),
      note: "Turn-up rate for visits and interventions",
    },
  ];

  const available = parts.filter((p) => p.value !== null);
  const totalWeight = available.reduce((s, p) => s + WEIGHTS[p.key], 0);

  // With nothing captured, return a neutral prognosis rather than a fake number.
  const passProbability =
    totalWeight === 0
      ? 50
      : Math.round(available.reduce((s, p) => s + (p.value as number) * WEIGHTS[p.key], 0) / totalWeight);

  // Completion compounds the yearly chance over the years still to run.
  const yearsRemaining = Math.max(0, num(input.years_remaining) ?? 2);
  const yearly = clamp(passProbability, 5, 98) / 100;
  // A supported student improves slightly each year (experience + interventions).
  const completionProbability = Math.round(
    clamp(
      Array.from({ length: yearsRemaining }).reduce<number>(
        (acc, _v, i) => acc * Math.min(0.985, yearly + i * 0.03),
        100,
      ),
      1,
      99,
    ),
  );

  const riskBand: ProgressionResult["riskBand"] =
    passProbability >= 75 ? "low" : passProbability >= 60 ? "moderate" : passProbability >= 45 ? "high" : "critical";

  const drivers: Driver[] = available
    .map((p) => ({
      label: p.label,
      // Impact = distance from the overall score, weighted — what is pulling the student up or down.
      impact: Math.round((((p.value as number) - passProbability) * WEIGHTS[p.key]) / 100),
      note: p.note,
    }))
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));

  return { passProbability, completionProbability, riskBand, drivers };
}

export const RISK_LABEL: Record<ProgressionResult["riskBand"], string> = {
  low: "On track",
  moderate: "Watch",
  high: "At risk",
  critical: "Critical",
};

export const RISK_TONE: Record<ProgressionResult["riskBand"], string> = {
  low: "bg-primary/15 text-primary",
  moderate: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  high: "bg-orange-500/20 text-orange-700 dark:text-orange-400",
  critical: "bg-destructive/15 text-destructive",
};
