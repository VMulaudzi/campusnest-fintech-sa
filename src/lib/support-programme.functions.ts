import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { assertAnyRole } from "@/lib/authz";
import { scoreProgression, type ProgressionInputs } from "@/lib/progression";
import { chatWithBedrock } from "@/server/ai/bedrock.server";

const SUPPORT_ROLES = ["finance_officer", "manager"] as const;

export type SupportPlanAction = {
  title: string;
  category: "academic" | "wellbeing" | "financial" | "housing" | "career";
  detail: string;
  owner: string;
  due_in_weeks: number;
};

export type SupportPlan = {
  passProbability: number;
  completionProbability: number;
  riskBand: string;
  summary: string;
  drivers: Array<{ label: string; impact: number; note: string }>;
  actions: SupportPlanAction[];
  visitFocus: string;
};

type PlanInput = ProgressionInputs & {
  studentName: string;
  qualification?: string | null;
  yearOfStudy?: number | null;
  visitHistory?: string | null;
};

/**
 * Builds the progression prognosis and a structured support plan.
 * The deterministic model owns the probabilities; the narrative layer writes the narrative
 * and the intervention plan so funders always see an explainable number.
 */
export const generateSupportPlan = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: PlanInput) => data)
  .handler(async ({ data, context }): Promise<SupportPlan> => {
    await assertAnyRole(
      context.supabase as never,
      context.userId,
      [...SUPPORT_ROLES],
      "Only Grow-Link Pay staff can run the progression prognosis.",
      "generateSupportPlan",
    );

    const base = scoreProgression(data);

    const facts = [
      `Student: ${data.studentName}`,
      data.qualification ? `Qualification: ${data.qualification}` : null,
      data.yearOfStudy ? `Year of study: ${data.yearOfStudy}` : null,
      `Calculated chance of passing this year: ${base.passProbability}%`,
      `Calculated chance of completing the qualification: ${base.completionProbability}%`,
      `Risk band: ${base.riskBand}`,
      `Credits: ${data.credits_passed ?? "?"} passed of ${data.credits_attempted ?? "?"} attempted`,
      `Average mark: ${data.average_mark ?? "not captured"}`,
      `Attendance: ${data.attendance_pct ?? "not captured"}%`,
      `On-time assignment submissions: ${data.assignment_submission_pct ?? "not captured"}%`,
      `Ratings out of 5 — wellbeing ${data.wellbeing_score ?? "?"}, financial stress ${data.financial_stress_score ?? "?"}, housing stability ${data.housing_stability_score ?? "?"}, support engagement ${data.support_engagement_score ?? "?"}`,
      `Top drivers: ${base.drivers
        .slice(0, 4)
        .map((d) => `${d.label} (${d.impact > 0 ? "+" : ""}${d.impact})`)
        .join(", ")}`,
      data.visitHistory ? `Quarterly visit notes:\n${data.visitHistory}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    let raw: string;
    try {
      raw = await chatWithBedrock({
        system:
          "You are a South African bursary student-support specialist. You are given an already-calculated progression prognosis and the indicators behind it. " +
          "Do NOT change the probabilities. Write a short, practical support plan that a support officer can run over the next quarter. " +
          'Return ONLY minified JSON: {"summary":"2-3 sentences","visitFocus":"one sentence for the next quarterly visit","actions":[{"title","category","detail","owner","due_in_weeks"}]}. ' +
          '"category" must be one of academic, wellbeing, financial, housing, career. "owner" is a role such as "Support officer", "Academic mentor", "Funder", "Residence manager". ' +
          '"due_in_weeks" is an integer between 1 and 12. Give 3 to 5 actions, most urgent first. No markdown.',
        messages: [{ role: "user", content: facts }],
      });
    } catch {
      // Bedrock adapter throws when unconfigured or unreachable — fall back to the
      // calculated prognosis only, same shape the missing-key path used to return.
      return {
        passProbability: base.passProbability,
        completionProbability: base.completionProbability,
        riskBand: base.riskBand,
        summary: "Written narrative unavailable — showing the calculated prognosis only.",
        drivers: base.drivers,
        actions: [],
        visitFocus: "Review the weakest indicators at the next quarterly visit.",
      };
    }
    const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);

    let parsed: { summary?: string; visitFocus?: string; actions?: SupportPlanAction[] } = {};
    try {
      parsed = JSON.parse(json) as typeof parsed;
    } catch {
      parsed = {};
    }

    const allowed = ["academic", "wellbeing", "financial", "housing", "career"];
    const actions = (parsed.actions ?? [])
      .filter((a) => a && typeof a.title === "string" && a.title.trim())
      .slice(0, 6)
      .map((a) => ({
        title: String(a.title).slice(0, 160),
        category: (allowed.includes(a.category)
          ? a.category
          : "academic") as SupportPlanAction["category"],
        detail: String(a.detail ?? "").slice(0, 600),
        owner: String(a.owner ?? "Support officer").slice(0, 80),
        due_in_weeks: Math.min(12, Math.max(1, Math.round(Number(a.due_in_weeks) || 4))),
      }));

    return {
      passProbability: base.passProbability,
      completionProbability: base.completionProbability,
      riskBand: base.riskBand,
      summary: parsed.summary?.trim() || "No narrative returned — review the drivers below.",
      drivers: base.drivers,
      actions,
      visitFocus:
        parsed.visitFocus?.trim() || "Review the weakest indicators at the next quarterly visit.",
    };
  });
