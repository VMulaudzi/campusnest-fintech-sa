import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";

export type RentCheckoutInput = { invoiceId: string; environment?: "sandbox" | "live" };
export type RentCheckoutResult = { transactionId: string; amount: number };

function validate(d: RentCheckoutInput): RentCheckoutInput {
  const invoiceId = String(d?.invoiceId ?? "").trim();
  if (invoiceId.length !== 36) throw new Error("Invalid invoice.");
  return { invoiceId, environment: d?.environment === "live" ? "live" : "sandbox" };
}

/**
 * Start a card payment for one rent invoice. The invoice is read as the caller
 * (RLS keeps students to their own invoices) and the outstanding balance — not
 * a client-supplied amount — is what gets charged.
 */
export const createRentCheckout = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validate)
  .handler(async ({ data, context }): Promise<RentCheckoutResult> => {
    const { supabase, userId } = context;
    const env = data.environment === "live" ? "live" : "sandbox";

    const { data: invoice, error } = await supabase
      .from("invoices")
      .select(
        "id, student_id, accommodation_id, reference, period_month, amount, amount_paid, status",
      )
      .eq("id", data.invoiceId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!invoice) throw new Error("Invoice not found.");

    const balance = Number(invoice.amount ?? 0) - Number(invoice.amount_paid ?? 0);
    if (balance <= 0) throw new Error("This invoice is already settled.");

    // Same landlord payout gate as funded payments: no collection for a landlord who can't be paid.
    const { landlordPayoutBlockers } = await import("@/lib/landlord-payout.server");
    const blockers = await landlordPayoutBlockers(invoice.accommodation_id as string | null, null);
    if (blockers.length) {
      throw new Error(
        "Online rent payment for this residence isn't open yet — the landlord's verification and bank details are still being checked. Please pay using your residence's usual method for now.",
      );
    }

    const cents = Math.round(balance * 100);
    const period = new Date(invoice.period_month as string).toLocaleDateString("en-ZA", {
      month: "long",
      year: "numeric",
    });

    const { gatewayFetch } = await import("@/lib/paddle.server");
    const res = await gatewayFetch(env, "/transactions", {
      method: "POST",
      body: JSON.stringify({
        items: [
          {
            quantity: 1,
            price: {
              description: `Rent for ${period}`,
              name: invoice.reference ? `Rent ${invoice.reference}` : `Rent ${period}`,
              unit_price: { amount: String(cents), currency_code: "ZAR" },
              product: { name: "Grow-Link rent", tax_category: "standard" },
            },
          },
        ],
        custom_data: { kind: "rent", invoiceId: invoice.id, userId },
      }),
    });
    const payload = (await res.json()) as { data?: { id?: string }; error?: { detail?: string } };
    const transactionId = payload?.data?.id;
    if (!res.ok || !transactionId) {
      console.error("Rent checkout: Paddle transaction failed", payload?.error);
      throw new Error("We could not start the payment. Please try again shortly.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("rent_payments").insert({
      invoice_id: invoice.id,
      student_id: invoice.student_id,
      payer_user_id: userId,
      amount: balance,
      currency: "ZAR",
      paddle_transaction_id: transactionId,
      status: "pending",
      environment: env,
    } as never);

    return { transactionId, amount: balance };
  });
