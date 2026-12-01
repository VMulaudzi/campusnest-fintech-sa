import { gatewayFetch, type PaddleEnv } from "@/lib/paddle.server";

type BillingContext = { supabase: any; userId: string };

export type BillingSummary = {
  buildings: Array<{ id: string; name: string }>;
  buildingCount: number;
  subscription: {
    paddleSubscriptionId: string;
    status: string;
    quantity: number;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
  } | null;
  unbilledPlacements: number;
  pendingBatch: { batchId: string; count: number } | null;
  paidPlacements: number;
};

async function ownedBuildings(supabase: any, userId: string) {
  const { data } = await supabase
    .from("accommodations")
    .select("id, name")
    .eq("owner_user_id", userId)
    .order("name");
  return (data ?? []) as Array<{ id: string; name: string }>;
}

async function activeAllocationIds(supabase: any, buildingIds: string[]) {
  if (!buildingIds.length) return [] as Array<{ id: string; accommodation_id: string }>;
  const { data: rooms } = await supabase.from("rooms").select("id, accommodation_id").in("accommodation_id", buildingIds);
  const roomMap = new Map<string, string>((rooms ?? []).map((room: any) => [room.id, room.accommodation_id]));
  if (!roomMap.size) return [];
  const { data: allocations } = await supabase
    .from("allocations")
    .select("id, room_id, status")
    .in("room_id", Array.from(roomMap.keys()))
    .in("status", ["active", "ended"]);
  return (allocations ?? []).flatMap((allocation: any) => {
    const accommodationId = roomMap.get(allocation.room_id);
    return accommodationId ? [{ id: allocation.id, accommodation_id: accommodationId }] : [];
  });
}

export async function loadBillingSummary(
  context: BillingContext,
  environment: PaddleEnv,
): Promise<BillingSummary> {
  const { supabase, userId } = context;
  const buildings = await ownedBuildings(supabase, userId);
  const allocations: Array<{ id: string; accommodation_id: string }> = await activeAllocationIds(
    supabase,
    buildings.map((building) => building.id),
  );
  const { data: charges } = await supabase
    .from("placement_charges")
    .select("id, allocation_id, batch_id, status")
    .eq("provider_user_id", userId)
    .eq("environment", environment);
  const chargeRows = (charges ?? []) as Array<{ allocation_id: string; batch_id: string | null; status: string }>;
  const chargedIds = new Set(chargeRows.map((charge) => charge.allocation_id));
  const unbilled = allocations.filter((allocation) => !chargedIds.has(allocation.id));
  const pending = chargeRows.filter((charge) => charge.status === "pending" && charge.batch_id);
  const firstBatchId = pending[0]?.batch_id ?? null;
  const pendingBatch = firstBatchId
    ? { batchId: firstBatchId, count: pending.filter((charge) => charge.batch_id === firstBatchId).length }
    : null;
  const { data: subscription } = await supabase
    .from("subscriptions")
    .select("paddle_subscription_id, status, quantity, current_period_end, cancel_at_period_end")
    .eq("user_id", userId)
    .eq("environment", environment)
    .eq("price_id", "building_monthly")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return {
    buildings,
    buildingCount: buildings.length,
    subscription: subscription
      ? {
          paddleSubscriptionId: subscription.paddle_subscription_id,
          status: subscription.status,
          quantity: subscription.quantity ?? 1,
          currentPeriodEnd: subscription.current_period_end,
          cancelAtPeriodEnd: !!subscription.cancel_at_period_end,
        }
      : null,
    unbilledPlacements: unbilled.length,
    pendingBatch,
    paidPlacements: chargeRows.filter((charge) => charge.status === "paid").length,
  };
}

export async function stagePlacementBatch(context: BillingContext, environment: PaddleEnv) {
  const { supabase, userId } = context;
  const buildings = await ownedBuildings(supabase, userId);
  const allocations: Array<{ id: string; accommodation_id: string }> = await activeAllocationIds(
    supabase,
    buildings.map((building) => building.id),
  );
  const { data: charges } = await supabase
    .from("placement_charges")
    .select("allocation_id, batch_id, status")
    .eq("provider_user_id", userId)
    .eq("environment", environment);
  const rows = (charges ?? []) as Array<{ allocation_id: string; batch_id: string | null; status: string }>;
  const existingPending = rows.filter((charge) => charge.status === "pending" && charge.batch_id);
  const existingBatchId = existingPending[0]?.batch_id ?? null;
  if (existingBatchId) {
    return { batchId: existingBatchId, count: existingPending.filter((charge) => charge.batch_id === existingBatchId).length };
  }
  const chargedIds = new Set(rows.map((charge) => charge.allocation_id));
  const unbilled = allocations.filter((allocation) => !chargedIds.has(allocation.id));
  if (!unbilled.length) return { batchId: null as string | null, count: 0 };
  const { data: placementPriceRow } = await supabase.rpc("pricing_amount", { _key: "placement_once" });
  const placementPrice = typeof placementPriceRow === "number" ? placementPriceRow : 20000;
  const batchId = crypto.randomUUID();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("placement_charges").insert(
    unbilled.map((allocation) => ({
      provider_user_id: userId,
      allocation_id: allocation.id,
      accommodation_id: allocation.accommodation_id,
      batch_id: batchId,
      amount_cents: placementPrice,
      currency: "ZAR",
      status: "pending",
      environment,
    })),
  );
  if (error) throw new Error(error.message);
  return { batchId, count: unbilled.length };
}

export async function scheduleBuildingQuantity(context: BillingContext, environment: PaddleEnv) {
  const summary = await loadBillingSummary(context, environment);
  const subscription = summary.subscription;
  if (!subscription || !["active", "trialing"].includes(subscription.status)) {
    throw new Error("No active building subscription was found.");
  }
  if (summary.buildingCount < 1) throw new Error("Add at least one building before changing your plan.");
  if (summary.buildingCount === subscription.quantity) return { changed: false, quantity: summary.buildingCount };

  const priceResponse = await gatewayFetch(environment, "/prices?external_id=building_monthly");
  const priceResult = await priceResponse.json() as { data?: Array<{ id: string }> };
  const priceId = priceResult.data?.[0]?.id;
  if (!priceId) throw new Error("The building subscription price could not be resolved.");

  const response = await gatewayFetch(environment, `/subscriptions/${subscription.paddleSubscriptionId}`, {
    method: "PATCH",
    body: JSON.stringify({
      items: [{ price_id: priceId, quantity: summary.buildingCount }],
      effective_from: "next_billing_period",
      proration_billing_mode: "do_not_bill",
    }),
  });
  if (!response.ok) throw new Error("The plan change could not be scheduled.");
  return { changed: true, quantity: summary.buildingCount };
}
export type PurchaseHistoryRow = {
  id: string;
  description: string;
  amountCents: number;
  currency: string;
  status: string;
  occurredAt: string | null;
  unlockedAssessmentAt: string | null;
  invoiceUrl: string | null;
};

const LABELS: Record<string, string> = {
  building_monthly: "Building subscription",
  placement_once: "Student placement fee",
  self_accreditation: "Self-accreditation assessment",
  self_accreditation_repeat: "Self-accreditation assessment (repeat)",
};

/** Every Paddle checkout on this provider account, with amounts and assessment unlock dates. */
export async function loadPurchaseHistory(
  context: BillingContext,
  environment: PaddleEnv,
): Promise<PurchaseHistoryRow[]> {
  const { supabase, userId } = context;

  const [{ data: subs }, { data: assessments }, { data: charges }] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("paddle_customer_id, price_id, created_at")
      .eq("user_id", userId)
      .eq("environment", environment),
    supabase
      .from("self_assessment_purchases")
      .select("paddle_transaction_id, paddle_customer_id, price_id, amount_cents, currency, status, consumed_at, created_at")
      .eq("user_id", userId)
      .eq("environment", environment),
    supabase
      .from("placement_charges")
      .select("paddle_transaction_id, amount_cents, currency, status, paid_at, created_at")
      .eq("provider_user_id", userId)
      .eq("environment", environment)
      .eq("status", "paid"),
  ]);

  const assessmentRows = (assessments ?? []) as any[];
  const chargeRows = (charges ?? []) as any[];
  const unlockByTx = new Map<string, string | null>(
    assessmentRows.map((row) => [row.paddle_transaction_id, row.consumed_at ?? row.created_at]),
  );

  const customerIds = Array.from(
    new Set(
      [...((subs ?? []) as any[]), ...assessmentRows]
        .map((row) => row.paddle_customer_id)
        .filter((value): value is string => !!value),
    ),
  );

  const remote: PurchaseHistoryRow[] = [];
  for (const customerId of customerIds) {
    try {
      const response = await gatewayFetch(
        environment,
        `/transactions?customer_id=${encodeURIComponent(customerId)}&per_page=50&order_by=billed_at[DESC]`,
      );
      if (!response.ok) continue;
      const result = (await response.json()) as { data?: any[] };
      for (const transaction of result.data ?? []) {
        const priceId = transaction.items?.[0]?.price?.custom_data?.external_id
          ?? transaction.items?.[0]?.price?.name
          ?? "";
        const externalKey = Object.keys(LABELS).find((key) => String(priceId).toLowerCase().includes(key.split("_")[0]!));
        remote.push({
          id: transaction.id,
          description: LABELS[externalKey ?? ""] ?? "Grow-Link purchase",
          amountCents: Number(transaction.details?.totals?.total ?? 0),
          currency: transaction.details?.totals?.currency_code ?? transaction.currency_code ?? "ZAR",
          status: transaction.status ?? "unknown",
          occurredAt: transaction.billed_at ?? transaction.created_at ?? null,
          unlockedAssessmentAt: unlockByTx.get(transaction.id) ?? null,
          invoiceUrl: null,
        });
      }
    } catch {
      // fall through to the local records below
    }
  }

  const seen = new Set(remote.map((row) => row.id));
  const local: PurchaseHistoryRow[] = [];

  for (const row of assessmentRows) {
    if (seen.has(row.paddle_transaction_id)) continue;
    local.push({
      id: row.paddle_transaction_id,
      description: LABELS[row.price_id] ?? "Self-accreditation assessment",
      amountCents: row.amount_cents ?? 0,
      currency: row.currency ?? "ZAR",
      status: row.status ?? "completed",
      occurredAt: row.created_at,
      unlockedAssessmentAt: row.consumed_at ?? row.created_at,
      invoiceUrl: null,
    });
  }

  const batched = new Map<string, { amount: number; currency: string; at: string | null; count: number }>();
  for (const row of chargeRows) {
    const key = row.paddle_transaction_id ?? `placement-${row.created_at}`;
    if (seen.has(key)) continue;
    const entry = batched.get(key) ?? { amount: 0, currency: row.currency ?? "ZAR", at: row.paid_at ?? row.created_at, count: 0 };
    entry.amount += row.amount_cents ?? 0;
    entry.count += 1;
    batched.set(key, entry);
  }
  for (const [key, entry] of batched) {
    local.push({
      id: key,
      description: `Student placement fee × ${entry.count}`,
      amountCents: entry.amount,
      currency: entry.currency,
      status: "completed",
      occurredAt: entry.at,
      unlockedAssessmentAt: null,
      invoiceUrl: null,
    });
  }

  return [...remote, ...local].sort(
    (a, b) => new Date(b.occurredAt ?? 0).getTime() - new Date(a.occurredAt ?? 0).getTime(),
  );
}
