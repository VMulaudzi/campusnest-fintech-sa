/** Server-side access to the landlord payout gate (see landlord-payout-readiness.ts). */
import { payoutHeldMessage, type PayoutBlocker } from "@/lib/landlord-payout-readiness";

export async function landlordPayoutBlockers(
  accommodationId: string | null | undefined,
  merchantId: string | null | undefined,
): Promise<PayoutBlocker[]> {
  if (!accommodationId && !merchantId) return [];
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as any).rpc("_landlord_payout_blockers", {
    _accommodation_id: accommodationId ?? null,
    _merchant_id: merchantId ?? null,
  });
  if (error) throw new Error(error.message);
  return ((data ?? []) as PayoutBlocker[]).map((b) => ({ code: b.code, message: b.message }));
}

/** Throw a plain-language error unless the landlord can be paid. */
export async function assertLandlordReady(
  accommodationId: string | null | undefined,
  merchantId: string | null | undefined,
  what = "This payment",
) {
  const blockers = await landlordPayoutBlockers(accommodationId, merchantId);
  if (blockers.length) throw new Error(payoutHeldMessage(blockers, what));
}
