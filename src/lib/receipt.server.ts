/**
 * Server-only helpers that build a checkout receipt for the signed-in provider
 * and email them a copy of the purchase details.
 */
import { gatewayFetch, type PaddleEnv } from "@/lib/paddle.server";
import { sendEmail, sendSesEmail } from "@/server/email/ses.server";

type Ctx = { supabase: any; userId: string; claims?: { email?: string } | null };

export type ReceiptLine = { description: string; quantity: number; amountCents: number };

export type Receipt = {
  transactionId: string;
  status: string;
  occurredAt: string | null;
  currency: string;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  lines: ReceiptLine[];
  customerEmail: string | null;
  unlockedAssessmentAt: string | null;
  invoiceNumber: string | null;
  emailedTo: string | null;
};

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const rand = (cents: number, currency: string) =>
  currency === "ZAR"
    ? `R${(cents / 100).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `${currency} ${(cents / 100).toFixed(2)}`;

async function ownedCustomerIds(supabase: any, userId: string, environment: PaddleEnv) {
  const [{ data: subs }, { data: purchases }] = await Promise.all([
    supabase.from("subscriptions").select("paddle_customer_id").eq("user_id", userId).eq("environment", environment),
    supabase
      .from("self_assessment_purchases")
      .select("paddle_customer_id, paddle_transaction_id, consumed_at, created_at")
      .eq("user_id", userId)
      .eq("environment", environment),
  ]);
  return {
    customerIds: new Set(
      [...((subs ?? []) as any[]), ...((purchases ?? []) as any[])]
        .map((row) => row.paddle_customer_id)
        .filter(Boolean) as string[],
    ),
    purchases: (purchases ?? []) as any[],
  };
}

export async function loadReceipt(
  context: Ctx,
  environment: PaddleEnv,
  transactionId: string,
): Promise<Receipt> {
  const { supabase, userId } = context;
  const { customerIds, purchases } = await ownedCustomerIds(supabase, userId, environment);

  const response = await gatewayFetch(environment, `/transactions/${encodeURIComponent(transactionId)}`);
  if (!response.ok) throw new Error("This receipt could not be found.");
  const transaction = ((await response.json()) as { data?: any }).data;
  if (!transaction) throw new Error("This receipt could not be found.");

  const ownedByCustomer = transaction.customer_id && customerIds.has(transaction.customer_id);
  const ownedByCustomData = transaction.custom_data?.userId === userId;
  const { data: charge } = await supabase
    .from("placement_charges")
    .select("id")
    .eq("provider_user_id", userId)
    .eq("paddle_transaction_id", transactionId)
    .limit(1)
    .maybeSingle();
  if (!ownedByCustomer && !ownedByCustomData && !charge) {
    throw new Error("This receipt does not belong to your account.");
  }

  const totals = transaction.details?.totals ?? {};
  const currency = totals.currency_code ?? transaction.currency_code ?? "ZAR";
  const lines: ReceiptLine[] = (transaction.details?.line_items ?? transaction.items ?? []).map((item: any) => ({
    description:
      item.product?.name ?? item.price?.description ?? item.price?.name ?? "Grow-Link purchase",
    quantity: Number(item.quantity ?? 1),
    amountCents: Number(item.totals?.total ?? item.unit_totals?.total ?? 0),
  }));

  const assessment = purchases.find((row) => row.paddle_transaction_id === transactionId);

  return {
    transactionId,
    status: transaction.status ?? "unknown",
    occurredAt: transaction.billed_at ?? transaction.created_at ?? null,
    currency,
    subtotalCents: Number(totals.subtotal ?? 0),
    taxCents: Number(totals.tax ?? 0),
    totalCents: Number(totals.total ?? 0),
    lines,
    customerEmail: transaction.customer?.email ?? null,
    unlockedAssessmentAt: assessment ? assessment.consumed_at ?? assessment.created_at : null,
    invoiceNumber: transaction.invoice_number ?? null,
    emailedTo: null,
  };
}

/** Emails the provider their receipt. Sends once per transaction. */
export async function emailReceipt(context: Ctx, receipt: Receipt, to: string | null): Promise<string | null> {
  const address = (to ?? context.claims?.email ?? receipt.customerEmail ?? "").trim();
  if (!address || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return null;

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const contextKey = `receipt:${receipt.transactionId}`;
  const { data: already } = await supabaseAdmin
    .from("message_log")
    .select("id")
    .eq("context", contextKey)
    .eq("status", "sent")
    .limit(1)
    .maybeSingle();
  if (already) return address;

  const subject = `Grow-Link receipt — ${rand(receipt.totalCents, receipt.currency)}`;
  const rows = receipt.lines
    .map(
      (line) =>
        `<tr><td style="padding:6px 0">${esc(line.description)} × ${line.quantity}</td><td align="right">${rand(line.amountCents, receipt.currency)}</td></tr>`,
    )
    .join("");
  const date = receipt.occurredAt ? new Date(receipt.occurredAt).toLocaleDateString("en-ZA") : "—";
  const unlocked = receipt.unlockedAssessmentAt
    ? `<p>Your self-accreditation assessment was unlocked on ${new Date(receipt.unlockedAssessmentAt).toLocaleDateString("en-ZA")}.</p>`
    : "";
  const html = `<div style="font-family:Arial,sans-serif;color:#0f172a">
    <h2>Payment received</h2>
    <p>Thank you — your Grow-Link payment on ${date} was successful.</p>
    <table style="width:100%;max-width:480px;border-collapse:collapse">${rows}
      <tr><td style="padding-top:10px;border-top:1px solid #e2e8f0">Tax</td><td align="right" style="padding-top:10px;border-top:1px solid #e2e8f0">${rand(receipt.taxCents, receipt.currency)}</td></tr>
      <tr><td><strong>Total</strong></td><td align="right"><strong>${rand(receipt.totalCents, receipt.currency)}</strong></td></tr>
    </table>
    ${unlocked}
    <p style="color:#64748b;font-size:12px">Reference: ${esc(receipt.transactionId)}${receipt.invoiceNumber ? ` · Invoice ${esc(receipt.invoiceNumber)}` : ""}</p>
  </div>`;
  const text = `Payment received on ${date}. Total ${rand(receipt.totalCents, receipt.currency)}. Reference ${receipt.transactionId}.`;

  const from =
    process.env["BILLING_FROM_EMAIL"] || process.env["APPLICATION_FROM_EMAIL"];

  const log = (status: string, providerRef: string | null, error: string | null) =>
    supabaseAdmin.from("message_log").insert({
      user_id: context.userId,
      channel: "email",
      recipient: address,
      subject,
      body: text,
      status,
      provider_ref: providerRef,
      error: error ? error.slice(0, 2000) : null,
      context: contextKey,
    });

  try {
    const { id } = from
      ? await sendEmail({ from, to: [address], subject, html, text })
      : await sendSesEmail({ to: [address], subject, text, html });
    await log("sent", id, null);
    return address;
  } catch (e) {
    const body = (e as Error).message;
    console.error(`Receipt email failed: ${body}`);
    await log("failed", null, body);
    return null;
  }
}
