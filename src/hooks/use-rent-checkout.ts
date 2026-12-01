import { useState } from "react";
import { initializePaddle, getPaddleEnvironment } from "@/lib/paddle";
import { createRentCheckout } from "@/lib/rent-payment.functions";

/**
 * Card payment for a single rent invoice. The amount is decided server-side
 * from the invoice balance, so the browser only passes the invoice id.
 */
export function useRentCheckout() {
  const [loadingInvoiceId, setLoadingInvoiceId] = useState<string | null>(null);

  const payInvoice = async (invoiceId: string, onSuccessUrl?: string) => {
    setLoadingInvoiceId(invoiceId);
    try {
      const { transactionId } = await createRentCheckout({
        data: { invoiceId, environment: getPaddleEnvironment() },
      });
      await initializePaddle();
      window.Paddle.Checkout.open({
        transactionId,
        settings: {
          displayMode: "overlay",
          successUrl: onSuccessUrl || `${window.location.origin}/portal/housing/rent?paid=1`,
          allowLogout: false,
          variant: "one-page",
        },
      });
    } finally {
      setLoadingInvoiceId(null);
    }
  };

  return { payInvoice, loadingInvoiceId };
}
