import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";

export type DrilldownInvoice = {
  id: string;
  reference: string | null;
  periodMonth: string;
  status: string;
  amount: number;
  amountPaid: number;
  counted: number;
  student: string;
  building: string;
};

export type DrilldownMaintenance = {
  id: string;
  title: string;
  category: string;
  status: string;
  cost: number;
  dated: string;
  building: string;
};

export type DrilldownEntry = {
  id: string;
  entryDate: string;
  direction: string;
  category: string;
  amount: number;
  description: string | null;
  building: string;
};

export type DrilldownResult = {
  invoices: DrilldownInvoice[];
  maintenance: DrilldownMaintenance[];
  entries: DrilldownEntry[];
  totals: { income: number; expense: number; noi: number };
};

/** Underlying rent invoices, maintenance job costs and captured entries behind an NOI data point. */
export const getNoiDrilldown = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (data: { accommodationId?: string; months: string[]; category?: string; direction?: "income" | "expense" }) => ({
      accommodationId: data.accommodationId || undefined,
      months: (data.months ?? []).filter((m) => /^\d{4}-\d{2}$/.test(m)).slice(0, 120),
      category: data.category || undefined,
      direction: data.direction,
    }),
  )
  .handler(async ({ context, data }): Promise<DrilldownResult> => {
    const supabase = context.supabase;
    const wanted = new Set(data.months);
    if (!wanted.size) return { invoices: [], maintenance: [], entries: [], totals: { income: 0, expense: 0, noi: 0 } };

    const sorted = [...wanted].sort();
    const from = `${sorted[0]}-01`;
    const lastY = Number(sorted[sorted.length - 1]!.slice(0, 4));
    const lastM = Number(sorted[sorted.length - 1]!.slice(5, 7));
    const to = new Date(Date.UTC(lastY, lastM, 1)).toISOString().slice(0, 10);

    const key = (v: string | Date) => {
      const dt = typeof v === "string" ? new Date(v) : v;
      return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
    };
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const accId = data.accommodationId;
    const wantIncome = data.direction !== "expense";
    const wantExpense = data.direction !== "income";

    const invQ = supabase
      .from("invoices")
      .select("id, reference, period_month, amount, amount_paid, status, accommodation_id, student:students(first_name, last_name), accommodation:accommodations(name)")
      .gte("period_month", from)
      .lt("period_month", to);
    if (accId) invQ.eq("accommodation_id", accId);

    const maintQ = supabase
      .from("maintenance_requests")
      .select("id, title, category, status, final_cost, completed_at, created_at, accommodation:accommodations(name)")
      .not("final_cost", "is", null)
      .gte("created_at", `${from}T00:00:00.000Z`)
      .lt("created_at", `${to}T00:00:00.000Z`);
    if (accId) maintQ.eq("accommodation_id", accId);

    const entryQ = supabase
      .from("building_finance_entries")
      .select("id, entry_date, direction, category, amount, description, accommodation:accommodations(name)")
      .gte("entry_date", from)
      .lt("entry_date", to);
    if (accId) entryQ.eq("accommodation_id", accId);

    const [invRes, maintRes, entryRes] = await Promise.all([invQ, maintQ, entryQ]);

    const invoices: DrilldownInvoice[] = wantIncome
      ? (invRes.data ?? [])
          .filter((i) => i.status !== "void" && i.status !== "draft" && wanted.has(key(String(i.period_month))))
          .map((i) => {
            const paid = Number(i.amount_paid ?? 0);
            const st = i.student as unknown as { first_name: string; last_name: string } | null;
            return {
              id: i.id as string,
              reference: (i.reference as string | null) ?? null,
              periodMonth: key(String(i.period_month)),
              status: String(i.status),
              amount: r2(Number(i.amount ?? 0)),
              amountPaid: r2(paid),
              counted: r2(paid > 0 ? paid : Number(i.amount ?? 0)),
              student: st ? `${st.first_name} ${st.last_name}` : "—",
              building: (i.accommodation as unknown as { name: string } | null)?.name ?? "—",
            };
          })
          .sort((a, b) => b.periodMonth.localeCompare(a.periodMonth) || b.counted - a.counted)
      : [];

    const maintenance: DrilldownMaintenance[] = wantExpense
      ? (maintRes.data ?? [])
          .map((m) => {
            const when = (m.completed_at as string | null) ?? (m.created_at as string);
            return { m, when, mk: key(when) };
          })
          .filter(({ m, mk }) => {
            if (!wanted.has(mk)) return false;
            if (!data.category) return true;
            return `maintenance: ${String(m.category ?? "other")}` === data.category;
          })
          .map(({ m, when, mk }) => ({
            id: m.id as string,
            title: String(m.title ?? "Maintenance job"),
            category: `maintenance: ${String(m.category ?? "other")}`,
            status: String(m.status ?? ""),
            cost: r2(Number(m.final_cost ?? 0)),
            dated: mk === when.slice(0, 7) ? when.slice(0, 10) : when.slice(0, 10),
            building: (m.accommodation as unknown as { name: string } | null)?.name ?? "—",
          }))
          .sort((a, b) => b.dated.localeCompare(a.dated))
      : [];

    const entries: DrilldownEntry[] = (entryRes.data ?? [])
      .filter((e) => {
        if (!wanted.has(key(String(e.entry_date)))) return false;
        const dir = e.direction === "income" ? "income" : "expense";
        if (dir === "income" && !wantIncome) return false;
        if (dir === "expense" && !wantExpense) return false;
        if (data.category && !(dir === "expense" && String(e.category ?? "other") === data.category)) return false;
        return true;
      })
      .map((e) => ({
        id: e.id as string,
        entryDate: String(e.entry_date),
        direction: e.direction === "income" ? "income" : "expense",
        category: String(e.category ?? "other"),
        amount: r2(Number(e.amount ?? 0)),
        description: (e.description as string | null) ?? null,
        building: (e.accommodation as unknown as { name: string } | null)?.name ?? "—",
      }))
      .sort((a, b) => b.entryDate.localeCompare(a.entryDate));

    const income = r2(
      invoices.reduce((s, i) => s + i.counted, 0) +
        entries.filter((e) => e.direction === "income").reduce((s, e) => s + e.amount, 0),
    );
    const expense = r2(
      maintenance.reduce((s, m) => s + m.cost, 0) +
        entries.filter((e) => e.direction === "expense").reduce((s, e) => s + e.amount, 0),
    );

    return { invoices, maintenance, entries, totals: { income, expense, noi: r2(income - expense) } };
  });
