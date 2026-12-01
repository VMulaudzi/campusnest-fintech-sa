/** Monthly reseller statement building + CSV/PDF export (client-safe). */
import { downloadCSV, downloadPDF, type ExportCol } from "@/lib/table-export";
import { formatZar } from "@/lib/reseller";
import { KIND_TO_PRICE_KEY, taxBreakdown, type PriceRow } from "@/lib/pricing";

export type StatementEntry = {
  id: string;
  kind: string;
  status: string;
  gross_cents: number;
  amount_cents: number;
  rate: number;
  created_at: string;
  eligible_at?: string | null;
  paid_at?: string | null;
  company?: string | null;
  student?: string | null;
};

export type StatementLine = {
  kind: string;
  label: string;
  count: number;
  unitCents: number;
  chargedCents: number;
  rate: number;
  commissionCents: number;
  taxCents: number;
  payableCents: number;
};

export type Statement = {
  month: string; // YYYY-MM
  monthLabel: string;
  lines: StatementLine[];
  entries: StatementEntry[];
  totals: { charged: number; commission: number; tax: number; payable: number; count: number };
};

export const KIND_LABELS: Record<string, string> = {
  self_assessment: "Self-accreditation assessments",
  placement: "Student placements",
  subscription: "Property management subscriptions",
  provider_conversion: "Provider sign-up rewards",
  bonus: "Bonuses",
  adjustment: "Adjustments",
};

export function monthKey(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, 1).toLocaleDateString("en-ZA", { month: "long", year: "numeric" });
}

export function availableMonths(entries: StatementEntry[]): string[] {
  return Array.from(new Set(entries.map((e) => monthKey(e.created_at)))).sort().reverse();
}

export function buildStatement(
  entries: StatementEntry[],
  month: string,
  prices: PriceRow[] | undefined,
): Statement {
  const rows = entries.filter((e) => monthKey(e.created_at) === month && e.status !== "cancelled");
  const byKind = new Map<string, StatementEntry[]>();
  for (const row of rows) {
    const list = byKind.get(row.kind) ?? [];
    list.push(row);
    byKind.set(row.kind, list);
  }

  const lines: StatementLine[] = Array.from(byKind.entries()).map(([kind, list]) => {
    const price = prices?.find((p) => p.key === KIND_TO_PRICE_KEY[kind]);
    const charged = list.reduce((sum, r) => sum + (r.gross_cents ?? 0), 0);
    const commission = list.reduce((sum, r) => sum + (r.amount_cents ?? 0), 0);
    const { tax, gross } = taxBreakdown(commission, price?.tax_rate ?? 0, price?.tax_inclusive ?? true);
    return {
      kind,
      label: KIND_LABELS[kind] ?? kind.replaceAll("_", " "),
      count: list.length,
      unitCents: list[0]?.gross_cents ?? price?.amount_cents ?? 0,
      chargedCents: charged,
      rate: list[0]?.rate ?? price?.reseller_rate ?? 0,
      commissionCents: commission,
      taxCents: tax,
      payableCents: price?.tax_inclusive === false ? gross : commission,
    };
  });
  lines.sort((a, b) => b.payableCents - a.payableCents);

  return {
    month,
    monthLabel: monthLabel(month),
    lines,
    entries: rows,
    totals: {
      charged: lines.reduce((s, l) => s + l.chargedCents, 0),
      commission: lines.reduce((s, l) => s + l.commissionCents, 0),
      tax: lines.reduce((s, l) => s + l.taxCents, 0),
      payable: lines.reduce((s, l) => s + l.payableCents, 0),
      count: rows.length,
    },
  };
}

const LINE_COLS: ExportCol<StatementLine>[] = [
  { header: "Earning type", value: (l) => l.label },
  { header: "Items", value: (l) => l.count },
  { header: "Unit price", value: (l) => formatZar(l.unitCents) },
  { header: "Charged to providers", value: (l) => formatZar(l.chargedCents) },
  { header: "Your share", value: (l) => `${Math.round((l.rate ?? 0) * 100)}%` },
  { header: "Commission", value: (l) => formatZar(l.commissionCents) },
  { header: "GST / VAT", value: (l) => formatZar(l.taxCents) },
  { header: "Payable", value: (l) => formatZar(l.payableCents) },
];

function fileBase(statement: Statement, who: string) {
  return `reseller-statement-${who.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${statement.month}`;
}

export function exportStatementCSV(statement: Statement, resellerName: string) {
  const rows: StatementLine[] = [
    ...statement.lines,
    {
      kind: "total",
      label: "TOTAL",
      count: statement.totals.count,
      unitCents: 0,
      chargedCents: statement.totals.charged,
      rate: 0,
      commissionCents: statement.totals.commission,
      taxCents: statement.totals.tax,
      payableCents: statement.totals.payable,
    },
  ];
  downloadCSV(fileBase(statement, resellerName), rows, LINE_COLS);
}

export async function exportStatementPDF(statement: Statement, resellerName: string) {
  await downloadPDF(
    fileBase(statement, resellerName),
    `Reseller statement — ${statement.monthLabel}`,
    statement.lines,
    LINE_COLS,
    {
      subtitle: `${resellerName} · ${statement.totals.count} earning event(s)`,
      kpis: [
        { label: "Commission", value: formatZar(statement.totals.commission) },
        { label: "GST / VAT", value: formatZar(statement.totals.tax) },
        { label: "Payable", value: formatZar(statement.totals.payable) },
      ],
    },
  );
}
