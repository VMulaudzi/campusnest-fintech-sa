import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";

export type MonthPoint = {
  month: string; // YYYY-MM
  income: number;
  expense: number;
  noi: number;
  opexRatio: number | null; // expense / income
};

export type SeasonPoint = {
  monthIndex: number; // 1-12
  label: string;
  avgExpense: number;
  avgIncome: number;
  avgNoi: number;
  samples: number;
};

export type YearPoint = {
  year: string;
  income: number;
  expense: number;
  noi: number;
  opexRatio: number | null;
  margin: number | null;
};

export type NoiResult = {
  building: { id: string | null; name: string };
  months: MonthPoint[];
  seasonality: SeasonPoint[];
  years: YearPoint[];
  totals: { income: number; expense: number; noi: number; opexRatio: number | null };
  expenseByCategory: Array<{ category: string; total: number }>;
  expenseByCategoryMonth: Array<{ category: string; month: string; total: number }>;
  forecast: Array<{ month: string; income: number; expense: number; noi: number }>;
};

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthKey = (d: string | Date) => {
  const dt = typeof d === "string" ? new Date(d) : d;
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

function buildMonthRange(months: number): string[] {
  const out: string[] = [];
  const now = new Date();
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push(monthKey(d));
  }
  return out;
}

/** Simple least-squares trend + calendar-month seasonality forecast. */
function forecastSeries(months: MonthPoint[], horizon: number) {
  const pts = months.filter((m) => m.income > 0 || m.expense > 0);
  if (pts.length < 3) return [];

  const fit = (key: "income" | "expense") => {
    const n = pts.length;
    const xs = pts.map((_, i) => i);
    const ys = pts.map((p) => p[key]);
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0) || 1;
    const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i]! - my), 0) / den;
    const intercept = my - slope * mx;
    // seasonal multiplier per calendar month
    const season = new Map<number, number[]>();
    pts.forEach((p, i) => {
      const trend = intercept + slope * i;
      if (trend <= 0) return;
      const mi = Number(p.month.slice(5, 7));
      const arr = season.get(mi) ?? [];
      arr.push(p[key] / trend);
      season.set(mi, arr);
    });
    return { slope, intercept, n, season };
  };

  const fi = fit("income");
  const fe = fit("expense");
  const last = pts[pts.length - 1]!.month;
  const [ly, lm] = [Number(last.slice(0, 4)), Number(last.slice(5, 7))];
  const out: Array<{ month: string; income: number; expense: number; noi: number }> = [];

  for (let h = 1; h <= horizon; h++) {
    const d = new Date(Date.UTC(ly, lm - 1 + h, 1));
    const mi = d.getUTCMonth() + 1;
    const idx = fi.n - 1 + h;
    const sm = (f: typeof fi) => {
      const arr = f.season.get(mi) ?? [];
      return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 1;
    };
    const income = Math.max(0, (fi.intercept + fi.slope * idx) * sm(fi));
    const expense = Math.max(0, (fe.intercept + fe.slope * idx) * sm(fe));
    out.push({ month: monthKey(d), income: round2(income), expense: round2(expense), noi: round2(income - expense) });
  }
  return out;
}

/** Income / expense / NOI series for a building (or the whole visible portfolio). */
export const getBuildingNoi = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { accommodationId?: string; months?: number } | undefined) => ({
    accommodationId: data?.accommodationId || undefined,
    months: Math.min(60, Math.max(6, Number(data?.months ?? 24))),
  }))
  .handler(async ({ context, data }): Promise<NoiResult> => {
    const supabase = context.supabase;
    const accId = data.accommodationId;

    let name = "All visible residences";
    if (accId) {
      const { data: acc } = await supabase.from("accommodations").select("name").eq("id", accId).maybeSingle();
      name = acc?.name ?? "Residence";
    }

    const range = buildMonthRange(data.months);
    const since = `${range[0]}-01`;

    const invQ = supabase
      .from("invoices")
      .select("accommodation_id, period_month, amount, amount_paid, status")
      .gte("period_month", since);
    if (accId) invQ.eq("accommodation_id", accId);

    const maintQ = supabase
      .from("maintenance_requests")
      .select("accommodation_id, category, final_cost, completed_at, created_at, status")
      .not("final_cost", "is", null)
      .gte("created_at", `${since}T00:00:00.000Z`);
    if (accId) maintQ.eq("accommodation_id", accId);

    const entryQ = supabase
      .from("building_finance_entries")
      .select("accommodation_id, entry_date, direction, category, amount")
      .gte("entry_date", since);
    if (accId) entryQ.eq("accommodation_id", accId);

    const [invRes, maintRes, entryRes] = await Promise.all([invQ, maintQ, entryQ]);

    const map = new Map<string, { income: number; expense: number }>();
    range.forEach((m) => map.set(m, { income: 0, expense: 0 }));
    const bump = (m: string, key: "income" | "expense", v: number) => {
      if (!Number.isFinite(v) || v === 0) return;
      const cur = map.get(m);
      if (!cur) return;
      cur[key] += v;
    };
    const catTotals = new Map<string, number>();
    const catMonthTotals = new Map<string, number>(); // `${category}||${month}`
    const bumpCat = (cat: string, month: string, v: number) => {
      if (!Number.isFinite(v) || v === 0) return;
      catTotals.set(cat, (catTotals.get(cat) ?? 0) + v);
      const k = `${cat}||${month}`;
      catMonthTotals.set(k, (catMonthTotals.get(k) ?? 0) + v);
    };

    for (const inv of invRes.data ?? []) {
      if (inv.status === "void" || inv.status === "draft") continue;
      const paid = Number(inv.amount_paid ?? 0);
      const value = paid > 0 ? paid : Number(inv.amount ?? 0);
      bump(monthKey(String(inv.period_month)), "income", value);
    }

    for (const m of maintRes.data ?? []) {
      const cost = Number(m.final_cost ?? 0);
      if (!cost) continue;
      const when = (m.completed_at as string | null) ?? (m.created_at as string);
      bump(monthKey(when), "expense", cost);
      bumpCat(`maintenance: ${String(m.category ?? "other")}`, monthKey(when), cost);
    }

    for (const e of entryRes.data ?? []) {
      const amt = Number(e.amount ?? 0);
      const dir = e.direction === "income" ? "income" : "expense";
      bump(monthKey(String(e.entry_date)), dir, amt);
      if (dir === "expense") bumpCat(String(e.category ?? "other"), monthKey(String(e.entry_date)), amt);
    }

    const months: MonthPoint[] = range.map((m) => {
      const v = map.get(m)!;
      return {
        month: m,
        income: round2(v.income),
        expense: round2(v.expense),
        noi: round2(v.income - v.expense),
        opexRatio: v.income > 0 ? Math.round((v.expense / v.income) * 1000) / 1000 : null,
      };
    });

    const seasonAgg = new Map<number, { income: number; expense: number; n: number }>();
    for (const m of months) {
      if (m.income === 0 && m.expense === 0) continue;
      const mi = Number(m.month.slice(5, 7));
      const cur = seasonAgg.get(mi) ?? { income: 0, expense: 0, n: 0 };
      cur.income += m.income;
      cur.expense += m.expense;
      cur.n += 1;
      seasonAgg.set(mi, cur);
    }
    const seasonality: SeasonPoint[] = MONTH_LABELS.map((label, i) => {
      const cur = seasonAgg.get(i + 1);
      const n = cur?.n ?? 0;
      return {
        monthIndex: i + 1,
        label,
        avgIncome: n ? round2(cur!.income / n) : 0,
        avgExpense: n ? round2(cur!.expense / n) : 0,
        avgNoi: n ? round2((cur!.income - cur!.expense) / n) : 0,
        samples: n,
      };
    });

    const yearAgg = new Map<string, { income: number; expense: number }>();
    for (const m of months) {
      const y = m.month.slice(0, 4);
      const cur = yearAgg.get(y) ?? { income: 0, expense: 0 };
      cur.income += m.income;
      cur.expense += m.expense;
      yearAgg.set(y, cur);
    }
    const years: YearPoint[] = [...yearAgg.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([year, v]) => ({
        year,
        income: round2(v.income),
        expense: round2(v.expense),
        noi: round2(v.income - v.expense),
        opexRatio: v.income > 0 ? Math.round((v.expense / v.income) * 1000) / 1000 : null,
        margin: v.income > 0 ? Math.round(((v.income - v.expense) / v.income) * 1000) / 1000 : null,
      }));

    const totalIncome = round2(months.reduce((s, m) => s + m.income, 0));
    const totalExpense = round2(months.reduce((s, m) => s + m.expense, 0));

    return {
      building: { id: accId ?? null, name },
      months,
      seasonality,
      years,
      totals: {
        income: totalIncome,
        expense: totalExpense,
        noi: round2(totalIncome - totalExpense),
        opexRatio: totalIncome > 0 ? Math.round((totalExpense / totalIncome) * 1000) / 1000 : null,
      },
      expenseByCategory: [...catTotals.entries()]
        .map(([category, total]) => ({ category, total: round2(total) }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 12),
      expenseByCategoryMonth: [...catMonthTotals.entries()].map(([k, total]) => {
        const [category, month] = k.split("||");
        return { category: category!, month: month!, total: round2(total) };
      }),
      forecast: forecastSeries(months, 12),
    };
  });

/** Written commentary + decision guidance on an NOI series. */
export const analyseNoi = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { payload: unknown }) => ({ payload: data.payload }))
  .handler(async ({ data }): Promise<{ analysis: string }> => {
    const key = process.env["LOVABLE_API_KEY"];
    if (!key) return { analysis: "Analysis is unavailable — the analysis key is not configured." };

    const prompt = [
      "You are a property finance analyst for South African student accommodation (amounts in ZAR).",
      "Analyse the JSON below: monthly income, operating expenses, net operating income (NOI), operating expense ratios, calendar-month seasonality, yearly totals, top expense categories, a statistical 12-month forecast, and a precomputed 'explainability' block (current vs previous period totals, top cost drivers with their share of opex and contribution to the expense movement, revenue sensitivity scenarios and breakeven headroom).",
      "Be explainable: quote the driver numbers from the explainability block rather than inventing figures.",
      "Return plain text (no markdown symbols), each section on its own line prefixed with the heading:",
      "PERFORMANCE: NOI level and trend, one or two sentences with real numbers.",
      "COST RATIO: operating expense ratio trend and how it compares year on year.",
      "SEASONALITY: which calendar months are consistently most costly and why that likely happens.",
      "COST DRIVERS: name the two or three categories driving cost, with rand values and their share of the total expense movement.",
      "REVENUE SENSITIVITY: what a 5-10 percent revenue swing does to monthly NOI and the opex ratio, plus the breakeven headroom.",
      "CHANGED: what changed since the previous comparable period and the most likely cause.",
      "FORECAST: interpret the projected 12 months, state confidence and the main assumption risk.",
      "ACTIONS: up to four bullet lines starting with '- ', concrete budget or operational decisions.",
      "Max 320 words total.",
      JSON.stringify(data.payload),
    ].join("\n");

    try {
      // TODO(bedrock-streaming): this analysis streams SSE deltas from the gateway;
      // the Bedrock adapter cannot stream, so this path stays on the gateway for now.
      const res = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Lovable-API-Key": key, "X-Lovable-AIG-SDK": "fetch" },
        body: JSON.stringify({ model: "openai/gpt-5.6-sol", input: prompt, stream: true, reasoning: { effort: "low", summary: "auto" } }),
      });
      if (res.status === 429) return { analysis: "Analysis is rate limited right now — please try again shortly." };
      if (res.status === 402) return { analysis: "Analysis credits are exhausted. Top up credits to run the analysis." };
      if (!res.ok || !res.body) return { analysis: `Analysis failed (${res.status}).` };

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let text = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const evt = JSON.parse(payload);
            if (evt.type === "response.output_text.delta" && typeof evt.delta === "string") text += evt.delta;
          } catch {
            /* partial event */
          }
        }
      }
      return { analysis: text.trim() || "The service returned no analysis text. Try again." };
    } catch (e) {
      return { analysis: `Analysis failed: ${(e as Error).message}` };
    }
  });
