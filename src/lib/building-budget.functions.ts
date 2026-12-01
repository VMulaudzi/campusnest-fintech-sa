import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";

export type BudgetRow = {
  id: string;
  accommodation_id: string;
  accommodation_name: string | null;
  month: string; // YYYY-MM
  budget_income: number;
  budget_expense: number;
  threshold_pct: number;
  notes: string | null;
};

const monthKey = (d: string) => String(d).slice(0, 7);

/** Budgets for a building (or every visible building) from the given month onwards. */
export const listBuildingBudgets = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { accommodationId?: string; since?: string } | undefined) => ({
    accommodationId: data?.accommodationId || undefined,
    since: data?.since && /^\d{4}-\d{2}$/.test(data.since) ? `${data.since}-01` : undefined,
  }))
  .handler(async ({ context, data }): Promise<BudgetRow[]> => {
    let q = context.supabase
      .from("building_budgets")
      .select("id, accommodation_id, period_month, budget_income, budget_expense, threshold_pct, notes, accommodations(name)")
      .order("period_month", { ascending: true });
    if (data.accommodationId) q = q.eq("accommodation_id", data.accommodationId);
    if (data.since) q = q.gte("period_month", data.since);

    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);

    return (rows ?? []).map((r: any) => ({
      id: r.id as string,
      accommodation_id: r.accommodation_id as string,
      accommodation_name: r.accommodations?.name ?? null,
      month: monthKey(r.period_month),
      budget_income: Number(r.budget_income ?? 0),
      budget_expense: Number(r.budget_expense ?? 0),
      threshold_pct: Number(r.threshold_pct ?? 10),
      notes: (r.notes as string | null) ?? null,
    }));
  });

/** Create or update the budget for one building/month. */
export const upsertBuildingBudget = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    accommodationId: string;
    month: string;
    budgetIncome: number;
    budgetExpense: number;
    thresholdPct?: number;
    notes?: string | null;
  }) => {
    if (!data?.accommodationId) throw new Error("Select a residence");
    if (!/^\d{4}-\d{2}$/.test(data?.month ?? "")) throw new Error("Pick a valid month");
    return {
      accommodationId: data.accommodationId,
      month: data.month,
      budgetIncome: Math.max(0, Number(data.budgetIncome) || 0),
      budgetExpense: Math.max(0, Number(data.budgetExpense) || 0),
      thresholdPct: Math.min(100, Math.max(0, Number(data.thresholdPct ?? 10) || 0)),
      notes: data.notes?.trim() ? data.notes.trim() : null,
    };
  })
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("building_budgets")
      .upsert(
        {
          accommodation_id: data.accommodationId,
          period_month: `${data.month}-01`,
          budget_income: data.budgetIncome,
          budget_expense: data.budgetExpense,
          threshold_pct: data.thresholdPct,
          notes: data.notes,
          created_by: context.userId,
        },
        { onConflict: "accommodation_id,period_month" },
      );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Copy one month's budget across a range of following months. */
export const replicateBuildingBudget = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    accommodationId: string;
    month: string;
    count: number;
    budgetIncome: number;
    budgetExpense: number;
    thresholdPct?: number;
  }) => {
    if (!data?.accommodationId) throw new Error("Select a residence");
    if (!/^\d{4}-\d{2}$/.test(data?.month ?? "")) throw new Error("Pick a valid month");
    return {
      accommodationId: data.accommodationId,
      month: data.month,
      count: Math.min(24, Math.max(1, Number(data.count) || 1)),
      budgetIncome: Math.max(0, Number(data.budgetIncome) || 0),
      budgetExpense: Math.max(0, Number(data.budgetExpense) || 0),
      thresholdPct: Math.min(100, Math.max(0, Number(data.thresholdPct ?? 10) || 0)),
    };
  })
  .handler(async ({ context, data }) => {
    const [y, m] = data.month.split("-").map(Number);
    const rows = Array.from({ length: data.count }, (_, i) => {
      const d = new Date(Date.UTC(y, (m - 1) + i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
      return {
        accommodation_id: data.accommodationId,
        period_month: key,
        budget_income: data.budgetIncome,
        budget_expense: data.budgetExpense,
        threshold_pct: data.thresholdPct,
        created_by: context.userId,
      };
    });
    const { error } = await context.supabase
      .from("building_budgets")
      .upsert(rows, { onConflict: "accommodation_id,period_month" });
    if (error) throw new Error(error.message);
    return { ok: true, count: rows.length };
  });

export const deleteBuildingBudget = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { id: string }) => {
    if (!data?.id) throw new Error("Missing budget");
    return { id: data.id };
  })
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("building_budgets").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
