import { createServerFn } from "@tanstack/react-start";

export type ProviderInvoiceResult = {
  paymentRequestId: string;
  reference: string | null;
};

type Input = {
  token: string;
  invoiceNumber: string;
  amount: number;
  vatAmount?: number;
  materialsAmount?: number | null;
  labourAmount?: number | null;
  submittedBy?: string | null;
  fileName?: string | null;
  fileBase64?: string | null;
  mimeType?: string | null;
};

/**
 * Service-provider portal: submit an invoice for a closed job using the secret
 * job link. Stores the invoice file privately and raises a payment request that
 * the manager signs and the landlord / super admin approves.
 */
export const submitProviderInvoice = createServerFn({ method: "POST" })
  .inputValidator((d: Input) => {
    if (!d?.token) throw new Error("Missing job link");
    if (!d?.invoiceNumber?.trim()) throw new Error("An invoice number is required");
    if (!Number.isFinite(d?.amount) || d.amount <= 0)
      throw new Error("An invoice amount is required");
    return d;
  })
  .handler(async ({ data }): Promise<ProviderInvoiceResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Verify the job link before touching storage.
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(data.token))
    ) {
      throw new Error("This job link is not valid");
    }
    const { data: job } = await supabaseAdmin
      .from("maintenance_requests")
      .select("id")
      .eq("completion_token", data.token)
      .maybeSingle();
    if (!job) throw new Error("This job link is not valid");

    let filePath: string | null = null;
    if (data.fileBase64 && data.fileName) {
      const bytes = Buffer.from(data.fileBase64, "base64");
      if (bytes.byteLength > 10 * 1024 * 1024)
        throw new Error("The invoice file must be 10MB or smaller");
      const ext =
        (data.fileName.split(".").pop() ?? "pdf").toLowerCase().replace(/[^a-z0-9]/g, "") || "pdf";
      const path = `provider-invoices/${data.token}/${Date.now()}.${ext}`;
      const { error } = await supabaseAdmin.storage
        .from("payment-request-documents")
        .upload(path, bytes, { contentType: data.mimeType ?? "application/pdf", upsert: false });
      if (error) throw new Error(error.message);
      filePath = path;
    }

    const { data: prId, error: rpcErr } = await supabaseAdmin.rpc("provider_submit_invoice", {
      _token: data.token,
      _invoice_number: data.invoiceNumber.trim(),
      _amount: data.amount,
      _vat_amount: data.vatAmount ?? 0,
      _file_path: filePath,
      _file_name: data.fileName ?? null,
      _by: data.submittedBy?.trim() || null,
      _materials: data.materialsAmount ?? null,
      _labour: data.labourAmount ?? null,
    });
    if (rpcErr) throw new Error(rpcErr.message);

    const paymentRequestId = String(prId);
    const { data: pr } = await supabaseAdmin
      .from("payment_requests")
      .select("reference")
      .eq("id", paymentRequestId)
      .maybeSingle();

    return { paymentRequestId, reference: pr?.reference ?? null };
  });
