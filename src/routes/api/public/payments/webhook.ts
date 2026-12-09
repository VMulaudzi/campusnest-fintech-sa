import { createFileRoute } from "@tanstack/react-router";
import { verifyWebhook, EventName, type PaddleEnv } from "@/lib/paddle.server";

const SELF_ASSESSMENT_PRICES = ["self_accreditation_first", "self_accreditation_repeat"];

/** Credit a completed card payment against the student's rent invoice. */
async function handleRentPaid(data: any, env: PaddleEnv) {
  const invoiceId = String(data.customData.invoiceId);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Idempotency: the payment row is created when checkout starts and only
  // moves to "paid" once — a replayed webhook updates nothing further.
  const { data: payment } = await supabaseAdmin
    .from("rent_payments")
    .select("id, amount, status, invoice_id")
    .eq("paddle_transaction_id", data.id)
    .maybeSingle();

  const amount =
    Number((payment as { amount?: number } | null)?.amount ?? 0) ||
    Number(data?.details?.totals?.total ?? 0) / 100;

  if (payment && (payment as { status?: string }).status === "paid") return;

  if (payment) {
    await supabaseAdmin
      .from("rent_payments")
      .update({ status: "paid" } as never)
      .eq("id", (payment as { id: string }).id);
  } else {
    const { data: inv } = await supabaseAdmin
      .from("invoices")
      .select("student_id")
      .eq("id", invoiceId)
      .maybeSingle();
    if (!inv) return;
    const { error: insErr } = await supabaseAdmin.from("rent_payments").insert({
      invoice_id: invoiceId,
      student_id: (inv as { student_id: string }).student_id,
      payer_user_id: data?.customData?.userId ?? null,
      amount,
      currency: data?.currencyCode ?? "ZAR",
      paddle_transaction_id: data.id,
      status: "paid",
      environment: env,
    } as never);
    if (insErr) return; // unique violation = already processed
  }

  const { data: invoice } = await supabaseAdmin
    .from("invoices")
    .select("id, amount, amount_paid")
    .eq("id", invoiceId)
    .maybeSingle();
  if (!invoice) return;
  const paid = Number((invoice as { amount_paid?: number }).amount_paid ?? 0) + amount;
  const total = Number((invoice as { amount?: number }).amount ?? 0);
  await supabaseAdmin
    .from("invoices")
    .update({
      amount_paid: paid,
      status: paid >= total - 0.01 ? "paid" : "partial",
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", invoiceId);
}

async function handleTransactionCompleted(data: any, env: PaddleEnv) {
  const userId = data?.customData?.userId;
  if (!userId) {
    console.error("Paddle webhook: no userId in customData");
    return;
  }

  // ---- Student rent payments (custom, non-catalog price) ----
  if (data?.customData?.kind === "rent" && data?.customData?.invoiceId) {
    await handleRentPaid(data, env);
    return;
  }

  const item = data?.items?.[0];
  const priceId = item?.price?.importMeta?.externalId;

  if (!priceId) {
    console.warn("Paddle webhook: skipping transaction, missing importMeta.externalId", {
      rawPriceId: item?.price?.id,
    });
    return;
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // ---- WhatsApp credit bundles ----
  if (priceId.startsWith("whatsapp_credits_")) {
    const { data: bundle } = await supabaseAdmin
      .from("whatsapp_credit_bundles")
      .select("key, credits")
      .eq("key", priceId)
      .maybeSingle();
    const credits = Number((bundle as { credits?: number } | null)?.credits ?? 0);
    if (!credits) {
      console.warn("Paddle webhook: unknown WhatsApp bundle", priceId);
      return;
    }
    // Idempotency: one purchase row per Paddle transaction.
    const { data: inserted, error: purchaseErr } = await supabaseAdmin
      .from("whatsapp_credit_purchases")
      .insert({
        user_id: userId,
        bundle_key: priceId,
        credits,
        amount_cents:
          Number(data?.details?.totals?.total ?? item?.price?.unitPrice?.amount ?? 0) || null,
        currency: data?.currencyCode ?? item?.price?.unitPrice?.currencyCode ?? "ZAR",
        paddle_transaction_id: data.id,
        status: "completed",
        environment: env,
      } as never)
      .select("id")
      .maybeSingle();
    if (purchaseErr) {
      console.error("Paddle webhook: WhatsApp credit purchase not recorded", purchaseErr);
      return;
    }
    if (!inserted) return; // already processed
    const { error: creditErr } = await supabaseAdmin.rpc("add_whatsapp_credits", {
      _user: userId,
      _amount: credits,
    } as never);
    if (creditErr) console.error("Paddle webhook: failed to add WhatsApp credits", creditErr);
    return;
  }

  if (priceId === "placement_once") {
    const batchId = data?.customData?.batchId;
    if (!batchId) {
      console.warn("Paddle webhook: placement payment without batchId");
      return;
    }
    const { error: pErr } = await supabaseAdmin
      .from("placement_charges")
      .update({
        status: "paid",
        paid_at: new Date().toISOString(),
        paddle_transaction_id: data.id,
        updated_at: new Date().toISOString(),
      })
      .eq("batch_id", batchId)
      .eq("provider_user_id", userId)
      .eq("environment", env);
    if (pErr) console.error("Paddle webhook: failed to mark placements paid", pErr);
    return;
  }

  if (!SELF_ASSESSMENT_PRICES.includes(priceId)) {
    console.log("Paddle webhook: ignoring unrelated price", priceId);
    return;
  }

  const { error } = await supabaseAdmin.from("self_assessment_purchases").upsert(
    {
      user_id: userId,
      paddle_transaction_id: data.id,
      paddle_customer_id: data.customerId ?? null,
      price_id: priceId,
      product_id: item?.price?.productId ?? null,
      amount_cents:
        Number(data?.details?.totals?.total ?? item?.price?.unitPrice?.amount ?? 0) || null,
      currency: data?.currencyCode ?? item?.price?.unitPrice?.currencyCode ?? null,
      status: "completed",
      environment: env,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "paddle_transaction_id" },
  );
  if (error) console.error("Paddle webhook: failed to record purchase", error);
}

async function handleSubscriptionUpsert(data: any, env: PaddleEnv) {
  const userId = data?.customData?.userId;
  const item = data?.items?.[0];
  const priceId = item?.price?.importMeta?.externalId;
  const productId = item?.product?.importMeta?.externalId ?? item?.price?.productId ?? null;
  if (!userId || !priceId) {
    console.warn("Paddle webhook: subscription missing userId or externalId");
    return;
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("subscriptions").upsert(
    {
      user_id: userId,
      paddle_subscription_id: data.id,
      paddle_customer_id: data.customerId ?? "",
      product_id: productId ?? priceId,
      price_id: priceId,
      quantity: Number(item?.quantity ?? 1) || 1,
      status: data.status,
      current_period_start: data?.currentBillingPeriod?.startsAt ?? null,
      current_period_end: data?.currentBillingPeriod?.endsAt ?? null,
      cancel_at_period_end: data?.scheduledChange?.action === "cancel",
      environment: env,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "paddle_subscription_id" },
  );
  if (error) console.error("Paddle webhook: failed to upsert subscription", error);
}

async function handleSubscriptionCanceled(data: any, env: PaddleEnv) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // End-of-period access: the provider keeps platform access until the paid
  // period they already covered runs out, then access lapses automatically.
  const periodEnd =
    data?.currentBillingPeriod?.endsAt ??
    data?.scheduledChange?.effectiveAt ??
    new Date().toISOString();
  const { error } = await supabaseAdmin
    .from("subscriptions")
    .update({
      status: "canceled",
      current_period_end: periodEnd,
      cancel_at_period_end: true,
      updated_at: new Date().toISOString(),
    })
    .eq("paddle_subscription_id", data.id)
    .eq("environment", env);
  if (error) console.error("Paddle webhook: failed to cancel subscription", error);
}

const REVERSAL_ACTIONS = [
  "refund",
  "chargeback",
  "chargeback_warning",
  "credit",
  "credit_reverse",
  "chargeback_reverse",
];

// Refunds / chargebacks: reverse the payment status, re-lock any assessment the
// provider has not used yet, and flag the ones they already consumed.
async function handleAdjustment(data: any, env: PaddleEnv) {
  const action = String(data?.action ?? "");
  if (!REVERSAL_ACTIONS.includes(action)) return;

  const transactionId = data?.transactionId ?? data?.transaction_id;
  if (!transactionId) {
    console.warn("Paddle webhook: adjustment without transactionId");
    return;
  }

  const reversed = action === "chargeback_reverse" || action === "credit_reverse";
  const pending = data?.status === "pending_approval";
  if (pending) return; // wait for the approved/reversed outcome

  const status = reversed
    ? "completed"
    : action === "chargeback" || action === "chargeback_warning"
      ? "chargeback"
      : "refunded";
  const reason = data?.reason ?? null;
  const amount = Number(data?.totals?.total ?? 0) || null;
  const now = new Date().toISOString();

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: purchases, error: findErr } = await supabaseAdmin
    .from("self_assessment_purchases")
    .select("id, consumed_at")
    .eq("paddle_transaction_id", transactionId)
    .eq("environment", env);
  if (findErr) console.error("Paddle webhook: failed to look up purchase", findErr);

  for (const purchase of purchases ?? []) {
    const { error } = await supabaseAdmin
      .from("self_assessment_purchases")
      .update({
        status,
        // Unconsumed purchases lose their unlock; consumed ones stay recorded but flagged.
        refunded_at: reversed ? null : now,
        refund_reason: reversed ? null : reason,
        refunded_cents: reversed ? null : amount,
        flagged: reversed ? false : !!purchase.consumed_at,
        updated_at: now,
      })
      .eq("id", purchase.id);
    if (error) console.error("Paddle webhook: failed to update purchase after adjustment", error);
  }

  const { error: placementErr } = await supabaseAdmin
    .from("placement_charges")
    .update({
      status: reversed ? "paid" : status,
      refunded_at: reversed ? null : now,
      refund_reason: reversed ? null : reason,
      updated_at: now,
    })
    .eq("paddle_transaction_id", transactionId)
    .eq("environment", env);
  if (placementErr)
    console.error(
      "Paddle webhook: failed to update placement charges after adjustment",
      placementErr,
    );
}

async function handleWebhook(req: Request, env: PaddleEnv) {
  const event = await verifyWebhook(req, env);

  switch (event.eventType) {
    case EventName.TransactionCompleted:
      await handleTransactionCompleted(event.data as any, env);
      break;
    case EventName.SubscriptionCreated:
    case EventName.SubscriptionUpdated:
      await handleSubscriptionUpsert(event.data as any, env);
      break;
    case EventName.SubscriptionCanceled:
      await handleSubscriptionCanceled(event.data as any, env);
      break;
    case "adjustment.created" as any:
    case "adjustment.updated" as any:
      await handleAdjustment(event.data as any, env);
      break;
    default:
      console.log("Unhandled Paddle event:", event.eventType);
  }
}

export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const env = (url.searchParams.get("env") || "sandbox") as PaddleEnv;
        try {
          await handleWebhook(request, env);
          return Response.json({ received: true });
        } catch (e) {
          console.error("Webhook error:", e);
          return new Response("Webhook error", { status: 400 });
        }
      },
    },
  },
});
