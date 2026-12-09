import { gatewayFetch, type PaddleEnv } from "@/lib/paddle.server";
import type { Json } from "@/integrations/supabase/types";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";

export type PaymentRecordKind = "assessment" | "placement" | "subscription";

export type PaymentRecord = {
  id: string;
  kind: PaymentRecordKind;
  environment: PaddleEnv;
  description: string;
  userId: string | null;
  userEmail: string | null;
  userName: string | null;
  paddleTransactionId: string | null;
  paddleSubscriptionId: string | null;
  amountCents: number | null;
  currency: string;
  status: string;
  createdAt: string | null;
  paidAt: string | null;
  consumedAt: string | null;
  refundedAt: string | null;
  refundReason: string | null;
  flagged: boolean;
  /** Whether an admin can manually re-trigger the unlock for this record. */
  unlockable: boolean;
};

export type PaymentAdminOverview = {
  records: PaymentRecord[];
  totals: {
    grossCents: number;
    refundedCents: number;
    assessmentUnlocked: number;
    flagged: number;
  };
};

const LABELS: Record<string, string> = {
  building_monthly: "Building subscription",
  placement_once: "Student placement fee",
  self_accreditation: "Self-accreditation assessment",
  self_accreditation_repeat: "Self-accreditation assessment (repeat)",
};

function parsePaddleEnv(value: string): PaddleEnv {
  if (value === "sandbox" || value === "live") return value;
  throw new Error(`Unexpected Paddle environment: ${value}`);
}

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId">;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

type AdminClient = Awaited<ReturnType<typeof admin>>;

export async function assertPaymentsAdmin(supabase: Ctx["supabase"], userId: string) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "super_admin",
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Only super admins can review payment records.");
}

async function nameMap(adminClient: AdminClient, ids: string[]) {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (!unique.length) return new Map<string, { email: string | null; name: string | null }>();
  const { data, error } = await adminClient
    .from("profiles")
    .select("id, email, full_name")
    .in("id", unique);
  if (error) throw new Error(error.message);
  return new Map<string, { email: string | null; name: string | null }>(
    (data ?? []).map((row) => [row.id, { email: row.email ?? null, name: row.full_name ?? null }]),
  );
}

/** Every Paddle-backed payment record across all providers, for admin review. */
export async function loadPaymentRecords(
  context: Ctx,
  environment: PaddleEnv | "all",
): Promise<PaymentAdminOverview> {
  await assertPaymentsAdmin(context.supabase, context.userId);
  const supabaseAdmin = await admin();

  const assessmentQuery = supabaseAdmin
    .from("self_assessment_purchases")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  const placementQuery = supabaseAdmin
    .from("placement_charges")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(1000);
  const subscriptionQuery = supabaseAdmin
    .from("subscriptions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);

  const [assessments, placements, subs] = await Promise.all([
    environment === "all" ? assessmentQuery : assessmentQuery.eq("environment", environment),
    environment === "all" ? placementQuery : placementQuery.eq("environment", environment),
    environment === "all" ? subscriptionQuery : subscriptionQuery.eq("environment", environment),
  ]);

  if (assessments.error) throw new Error(assessments.error.message);
  if (placements.error) throw new Error(placements.error.message);
  if (subs.error) throw new Error(subs.error.message);

  const assessmentRows = assessments.data ?? [];
  const placementRows = placements.data ?? [];
  const subRows = subs.data ?? [];

  const people = await nameMap(supabaseAdmin, [
    ...assessmentRows.map((r) => r.user_id),
    ...placementRows.map((r) => r.provider_user_id),
    ...subRows.map((r) => r.user_id),
  ]);

  const records: PaymentRecord[] = [];

  for (const row of assessmentRows) {
    const person = people.get(row.user_id);
    records.push({
      id: `assessment:${row.id}`,
      kind: "assessment",
      environment: parsePaddleEnv(row.environment),
      description: LABELS[row.price_id] ?? "Self-accreditation assessment",
      userId: row.user_id,
      userEmail: person?.email ?? null,
      userName: person?.name ?? null,
      paddleTransactionId: row.paddle_transaction_id ?? null,
      paddleSubscriptionId: null,
      amountCents: row.amount_cents ?? null,
      currency: row.currency ?? "ZAR",
      status: row.status ?? "unknown",
      createdAt: row.created_at,
      paidAt: row.created_at,
      consumedAt: row.consumed_at,
      refundedAt: row.refunded_at,
      refundReason: row.refund_reason,
      flagged: !!row.flagged,
      unlockable: true,
    });
  }

  for (const row of placementRows) {
    const person = people.get(row.provider_user_id);
    records.push({
      id: `placement:${row.id}`,
      kind: "placement",
      environment: parsePaddleEnv(row.environment),
      description: "Student placement fee",
      userId: row.provider_user_id,
      userEmail: person?.email ?? null,
      userName: person?.name ?? null,
      paddleTransactionId: row.paddle_transaction_id ?? null,
      paddleSubscriptionId: null,
      amountCents: row.amount_cents ?? null,
      currency: row.currency ?? "ZAR",
      status: row.status ?? "unknown",
      createdAt: row.created_at,
      paidAt: row.paid_at,
      consumedAt: null,
      refundedAt: row.refunded_at,
      refundReason: row.refund_reason,
      flagged: false,
      unlockable: false,
    });
  }

  for (const row of subRows) {
    const person = people.get(row.user_id);
    records.push({
      id: `subscription:${row.id}`,
      kind: "subscription",
      environment: parsePaddleEnv(row.environment),
      description: `${LABELS[row.price_id] ?? "Subscription"} × ${row.quantity ?? 1}`,
      userId: row.user_id,
      userEmail: person?.email ?? null,
      userName: person?.name ?? null,
      paddleTransactionId: null,
      paddleSubscriptionId: row.paddle_subscription_id ?? null,
      amountCents: null,
      currency: "ZAR",
      status: row.status ?? "unknown",
      createdAt: row.created_at,
      paidAt: row.current_period_start,
      consumedAt: null,
      refundedAt: null,
      refundReason: null,
      flagged: false,
      unlockable: false,
    });
  }

  records.sort(
    (a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime(),
  );

  const paidStatuses = new Set(["paid", "completed", "active", "trialing"]);
  return {
    records,
    totals: {
      grossCents: records
        .filter((r) => paidStatuses.has(r.status))
        .reduce((sum, r) => sum + (r.amountCents ?? 0), 0),
      refundedCents: assessmentRows.reduce((sum, r) => sum + (r.refunded_cents ?? 0), 0),
      assessmentUnlocked: assessmentRows.filter((r) => r.status === "paid" && !r.consumed_at)
        .length,
      flagged: records.filter(
        (r) => r.flagged || r.status === "chargeback" || r.status === "refunded",
      ).length,
    },
  };
}

async function logAction(
  adminClient: AdminClient,
  actor: { userId: string; email: string | null },
  summary: string,
  entityId: string | null,
  newValue: Json,
) {
  const { error } = await adminClient.from("nexus_audit_log").insert({
    entity: "payment_record",
    entity_id: entityId,
    entity_label: summary,
    action: "manual_unlock",
    actor_user_id: actor.userId,
    actor_email: actor.email,
    summary,
    new_value: newValue,
  });
  if (error) throw new Error(error.message);
}

/** Manually re-open a self-accreditation assessment that a provider paid for. */
export async function retriggerUnlock(context: Ctx, purchaseId: string, reason: string) {
  await assertPaymentsAdmin(context.supabase, context.userId);
  const supabaseAdmin = await admin();

  const { data: purchase, error: purchaseError } = await supabaseAdmin
    .from("self_assessment_purchases")
    .select("*")
    .eq("id", purchaseId)
    .maybeSingle();
  if (purchaseError) throw new Error(purchaseError.message);
  if (!purchase) throw new Error("That purchase record could not be found.");

  const { error } = await supabaseAdmin
    .from("self_assessment_purchases")
    .update({
      status: "paid",
      consumed_at: null,
      flagged: false,
      updated_at: new Date().toISOString(),
    })
    .eq("id", purchaseId);
  if (error) throw new Error(error.message);

  const { data: actor, error: actorError } = await context.supabase
    .from("profiles")
    .select("email")
    .eq("id", context.userId)
    .maybeSingle();
  if (actorError) throw new Error(actorError.message);
  await logAction(
    supabaseAdmin,
    { userId: context.userId, email: actor?.email ?? null },
    `Assessment unlock re-triggered (${reason || "no reason given"})`,
    purchaseId,
    { previous_status: purchase.status, previous_consumed_at: purchase.consumed_at, reason },
  );

  return { ok: true as const };
}

/** Pull the live status of a Paddle transaction and write it back to the local record. */
export async function resyncPaddleStatus(
  context: Ctx,
  input: {
    kind: "assessment" | "placement";
    recordId: string;
    transactionId: string;
    environment: PaddleEnv;
  },
) {
  await assertPaymentsAdmin(context.supabase, context.userId);
  const response = await gatewayFetch(
    input.environment,
    `/transactions/${encodeURIComponent(input.transactionId)}`,
  );
  if (!response.ok) throw new Error("The payment provider did not return this transaction.");
  const result = (await response.json()) as { data?: { status?: string } };
  const remoteStatus = result.data?.status;
  if (!remoteStatus) throw new Error("The transaction has no status to sync.");

  const supabaseAdmin = await admin();
  const table = input.kind === "assessment" ? "self_assessment_purchases" : "placement_charges";
  const localStatus =
    remoteStatus === "completed" ? (input.kind === "assessment" ? "paid" : "paid") : remoteStatus;
  const { error } = await supabaseAdmin
    .from(table)
    .update({ status: localStatus, updated_at: new Date().toISOString() })
    .eq("id", input.recordId);
  if (error) throw new Error(error.message);
  return { status: localStatus, remoteStatus };
}
