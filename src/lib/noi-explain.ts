import type { NoiResult } from "@/lib/building-noi.functions";

export type CostDriver = {
  category: string;
  current: number;
  previous: number;
  delta: number;
  deltaPct: number | null;
  shareOfExpense: number | null;
  contributionToChange: number | null;
};

export type SensitivityRow = {
  label: string;
  incomeChangePct: number;
  income: number;
  expense: number;
  noi: number;
  noiDelta: number;
  opexRatio: number | null;
};

export type PeriodChange = {
  metric: string;
  current: number;
  previous: number;
  delta: number;
  deltaPct: number | null;
  format: "money" | "percent";
};

export type NoiExplain = {
  windowMonths: number;
  currentLabel: string;
  previousLabel: string;
  hasPrevious: boolean;
  current: { income: number; expense: number; noi: number; opexRatio: number | null };
  previous: { income: number; expense: number; noi: number; opexRatio: number | null };
  changes: PeriodChange[];
  drivers: CostDriver[];
  sensitivity: SensitivityRow[];
  breakevenIncomeDropPct: number | null;
  variableCostShare: number;
  headlines: string[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const pctChange = (cur: number, prev: number) => (prev !== 0 ? r2(((cur - prev) / Math.abs(prev)) * 100) : null);
const sum = (arr: number[]) => arr.reduce((s, n) => s + n, 0);
const label = (ms: { month: string }[]) =>
  ms.length ? (ms.length === 1 ? ms[0]!.month : `${ms[0]!.month} → ${ms[ms.length - 1]!.month}`) : "—";

const fmtMoney = (v: number) => `R ${Math.round(v).toLocaleString("en-ZA")}`;

/**
 * Deterministic explainability factors behind the Decision brief:
 * top cost drivers, revenue sensitivity, and what changed since the last period.
 */
export function computeNoiExplain(d: NoiResult, windowMonths = 6): NoiExplain {
  const active = d.months.filter((m) => m.income !== 0 || m.expense !== 0);
  const series = active.length ? active : d.months;
  const w = Math.max(1, Math.min(windowMonths, Math.max(1, Math.floor(series.length / 2) || 1)));

  const currentMonths = series.slice(-w);
  const previousMonths = series.slice(Math.max(0, series.length - w * 2), series.length - w);
  const hasPrevious = previousMonths.length > 0;

  const agg = (ms: typeof currentMonths) => {
    const income = r2(sum(ms.map((m) => m.income)));
    const expense = r2(sum(ms.map((m) => m.expense)));
    return { income, expense, noi: r2(income - expense), opexRatio: income > 0 ? r2(expense / income) : null };
  };
  const current = agg(currentMonths);
  const previous = agg(previousMonths);

  const curSet = new Set(currentMonths.map((m) => m.month));
  const prevSet = new Set(previousMonths.map((m) => m.month));
  const byCat = new Map<string, { current: number; previous: number }>();
  for (const row of d.expenseByCategoryMonth ?? []) {
    const slot = byCat.get(row.category) ?? { current: 0, previous: 0 };
    if (curSet.has(row.month)) slot.current += row.total;
    else if (prevSet.has(row.month)) slot.previous += row.total;
    byCat.set(row.category, slot);
  }

  const totalDelta = current.expense - previous.expense;
  const drivers: CostDriver[] = [...byCat.entries()]
    .map(([category, v]) => ({
      category,
      current: r2(v.current),
      previous: r2(v.previous),
      delta: r2(v.current - v.previous),
      deltaPct: pctChange(v.current, v.previous),
      shareOfExpense: current.expense > 0 ? r2(v.current / current.expense) : null,
      contributionToChange: totalDelta !== 0 ? r2((v.current - v.previous) / totalDelta) : null,
    }))
    .filter((x) => x.current !== 0 || x.previous !== 0)
    .sort((a, b) => b.current - a.current || Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 8);

  // Revenue sensitivity: a share of operating cost moves with occupancy/income.
  const variableCostShare = 0.35;
  const monthlyIncome = current.income / (currentMonths.length || 1);
  const monthlyExpense = current.expense / (currentMonths.length || 1);
  const sensitivity: SensitivityRow[] = [-15, -10, -5, 0, 5, 10, 15].map((p) => {
    const income = r2(monthlyIncome * (1 + p / 100));
    const expense = r2(monthlyExpense * (1 + (p / 100) * variableCostShare));
    const noi = r2(income - expense);
    return {
      label: `${p > 0 ? "+" : ""}${p}% revenue`,
      incomeChangePct: p,
      income,
      expense,
      noi,
      noiDelta: r2(noi - (monthlyIncome - monthlyExpense)),
      opexRatio: income > 0 ? r2(expense / income) : null,
    };
  });

  // Income drop (%) at which monthly NOI hits zero, given the variable-cost share.
  const denom = monthlyIncome - monthlyExpense * variableCostShare;
  const breakevenIncomeDropPct =
    monthlyIncome > 0 && denom > 0 ? r2(((monthlyIncome - monthlyExpense) / denom) * 100) : null;

  const changes: PeriodChange[] = [
    { metric: "Income", current: current.income, previous: previous.income, delta: r2(current.income - previous.income), deltaPct: pctChange(current.income, previous.income), format: "money" },
    { metric: "Operating expenses", current: current.expense, previous: previous.expense, delta: r2(current.expense - previous.expense), deltaPct: pctChange(current.expense, previous.expense), format: "money" },
    { metric: "Net operating income", current: current.noi, previous: previous.noi, delta: r2(current.noi - previous.noi), deltaPct: pctChange(current.noi, previous.noi), format: "money" },
    {
      metric: "Operating expense ratio",
      current: (current.opexRatio ?? 0) * 100,
      previous: (previous.opexRatio ?? 0) * 100,
      delta: r2(((current.opexRatio ?? 0) - (previous.opexRatio ?? 0)) * 100),
      deltaPct: pctChange(current.opexRatio ?? 0, previous.opexRatio ?? 0),
      format: "percent",
    },
  ];

  const topDriver = [...drivers].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
  const headlines: string[] = [];
  headlines.push(
    `NOI for ${label(currentMonths)} is ${fmtMoney(current.noi)}${
      hasPrevious ? ` vs ${fmtMoney(previous.noi)} in the prior ${previousMonths.length} months (${current.noi >= previous.noi ? "up" : "down"} ${fmtMoney(Math.abs(current.noi - previous.noi))}).` : "."
    }`,
  );
  if (current.opexRatio != null)
    headlines.push(
      `Operating expense ratio is ${(current.opexRatio * 100).toFixed(1)}%${
        previous.opexRatio != null ? ` (was ${(previous.opexRatio * 100).toFixed(1)}%)` : ""
      }.`,
    );
  if (topDriver && topDriver.delta !== 0)
    headlines.push(
      `Largest cost movement: ${topDriver.category} ${topDriver.delta > 0 ? "up" : "down"} ${fmtMoney(Math.abs(topDriver.delta))}${
        topDriver.contributionToChange != null ? ` (${Math.round(topDriver.contributionToChange * 100)}% of the total expense change)` : ""
      }.`,
    );
  if (breakevenIncomeDropPct != null)
    headlines.push(`Revenue can fall about ${breakevenIncomeDropPct.toFixed(1)}% before monthly NOI reaches breakeven.`);

  return {
    windowMonths: currentMonths.length,
    currentLabel: label(currentMonths),
    previousLabel: hasPrevious ? label(previousMonths) : "—",
    hasPrevious,
    current,
    previous,
    changes,
    drivers,
    sensitivity,
    breakevenIncomeDropPct,
    variableCostShare,
    headlines,
  };
}
