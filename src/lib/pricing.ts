/** Shared platform pricing helpers (client-safe). */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type PriceRow = {
  id: string;
  key: string;
  label: string;
  description: string | null;
  amount_cents: number;
  percent_rate: number | null;
  currency: string;
  reseller_rate: number;
  tax_rate: number;
  tax_inclusive: boolean;
  billing_interval: string;
  active: boolean;
};

export const PRICE_KEYS = {
  building: "building_monthly",
  placement: "placement_once",
  selfAssessment: "self_assessment",
  facilityFee: "facility_fee",
} as const;

export const FALLBACK_PRICES: Record<string, number> = {
  building_monthly: 70000,
  placement_once: 20000,
  self_assessment: 50000,
};

/** Commission kind → pricing key. */
export const KIND_TO_PRICE_KEY: Record<string, string> = {
  subscription: "building_monthly",
  placement: "placement_once",
  self_assessment: "self_assessment",
};

export function usePricing() {
  return useQuery({
    queryKey: ["platform-pricing"],
    queryFn: async (): Promise<PriceRow[]> => {
      const { data, error } = await supabase
        .from("platform_pricing")
        .select(
          "id, key, label, description, amount_cents, percent_rate, currency, reseller_rate, tax_rate, tax_inclusive, billing_interval, active",
        )
        .order("label");
      if (error) throw new Error(error.message);
      return (data ?? []) as PriceRow[];
    },
  });
}

export function priceOf(rows: PriceRow[] | undefined, key: string): number {
  const row = rows?.find((r) => r.key === key && r.active);
  return row?.amount_cents ?? FALLBACK_PRICES[key] ?? 0;
}

export function priceRow(rows: PriceRow[] | undefined, key: string): PriceRow | undefined {
  return rows?.find((r) => r.key === key);
}

/** Splits an amount into net / tax / gross using the price's tax settings. */
export function taxBreakdown(amountCents: number, taxRate: number, inclusive: boolean) {
  const rate = Number.isFinite(taxRate) ? taxRate : 0;
  if (rate <= 0) return { net: amountCents, tax: 0, gross: amountCents };
  if (inclusive) {
    const net = Math.round(amountCents / (1 + rate));
    return { net, tax: amountCents - net, gross: amountCents };
  }
  const tax = Math.round(amountCents * rate);
  return { net: amountCents, tax, gross: amountCents + tax };
}

export function formatRate(rate: number): string {
  return `${Math.round((rate ?? 0) * 1000) / 10}%`;
}

export const INTERVAL_LABELS: Record<string, string> = {
  once: "Once-off",
  month: "Per month",
  year: "Per year",
  per_invoice: "Per invoice",
};
