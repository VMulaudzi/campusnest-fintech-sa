/**
 * Staff payments — money out to contractors.
 *
 * Lists finished maintenance jobs that still owe the contractor money, and
 * records what was actually paid. Reads and writes go through the signed-in
 * staff member's own row-level security, so they only ever see and settle jobs
 * at residences they look after. The audit row is written with the service
 * client so the trail cannot be skipped.
 */
import type { Tables } from "@/integrations/supabase/types";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

const num = (v: unknown) => Number(v ?? 0) || 0;

export type ContractorPaymentRow = {
  id: string;
  title: string;
  jobCardNumber: string | null;
  buildingName: string;
  providerName: string;
  providerTrade: string | null;
  providerEmail: string | null;
  status: string;
  completedAt: string | null;
  invoiceNumber: string | null;
  invoiceAmount: number;
  quotedCost: number;
  finalCost: number;
  amountDue: number;
  paidAt: string | null;
};

export type ContractorPaymentsWorkspace = {
  due: ContractorPaymentRow[];
  paid: ContractorPaymentRow[];
  totals: { dueCount: number; dueAmount: number; paidCount: number; paidAmount: number };
};

async function assertOperator(ctx: Ctx) {
  const { data, error } = await ctx.supabase.rpc("is_maintenance_operator", {
    _user_id: ctx.userId,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("You do not have permission to record contractor payments.");
}

type ContractorPaymentQueryRow = Pick<
  Tables<"maintenance_requests">,
  | "id"
  | "title"
  | "job_card_number"
  | "status"
  | "completed_at"
  | "paid_at"
  | "invoice_number"
  | "invoice_amount"
  | "quote_amount"
  | "quoted_cost"
  | "final_cost"
  | "assigned_provider_id"
> & {
  accommodations: Pick<Tables<"accommodations">, "name"> | null;
  service_providers: Pick<Tables<"service_providers">, "name" | "trade" | "email"> | null;
};

function mapRow(r: ContractorPaymentQueryRow): ContractorPaymentRow {
  const invoice = num(r.invoice_amount);
  const final = num(r.final_cost);
  const quoted = num(r.quote_amount) || num(r.quoted_cost);
  return {
    id: r.id,
    title: r.title ?? "Maintenance job",
    jobCardNumber: r.job_card_number ?? null,
    buildingName: r.accommodations?.name ?? "—",
    providerName: r.service_providers?.name ?? "Unassigned",
    providerTrade: r.service_providers?.trade ?? null,
    providerEmail: r.service_providers?.email ?? null,
    status: r.status,
    completedAt: r.completed_at ?? null,
    invoiceNumber: r.invoice_number ?? null,
    invoiceAmount: invoice,
    quotedCost: quoted,
    finalCost: final,
    amountDue: final || invoice || quoted,
    paidAt: r.paid_at ?? null,
  };
}

const SELECT =
  "id, title, job_card_number, status, completed_at, paid_at, invoice_number, invoice_amount, quote_amount, quoted_cost, final_cost, assigned_provider_id, accommodations(name), service_providers:assigned_provider_id(name, trade, email)";

export async function loadContractorPayments(ctx: Ctx): Promise<ContractorPaymentsWorkspace> {
  await assertOperator(ctx);

  const [dueRes, paidRes] = await Promise.all([
    ctx.supabase
      .from("maintenance_requests")
      .select(SELECT)
      .not("assigned_provider_id", "is", null)
      .in("status", ["completed"])
      .is("paid_at", null)
      .order("completed_at", { ascending: true })
      .limit(200),
    ctx.supabase
      .from("maintenance_requests")
      .select(SELECT)
      .not("paid_at", "is", null)
      .order("paid_at", { ascending: false })
      .limit(50),
  ]);
  if (dueRes.error) throw new Error(dueRes.error.message);
  if (paidRes.error) throw new Error(paidRes.error.message);

  const due = (dueRes.data ?? []).map(mapRow);
  const paid = (paidRes.data ?? []).map(mapRow);

  return {
    due,
    paid,
    totals: {
      dueCount: due.length,
      dueAmount: due.reduce((t, r) => t + r.amountDue, 0),
      paidCount: paid.length,
      paidAmount: paid.reduce((t, r) => t + (r.finalCost || r.amountDue), 0),
    },
  };
}

export async function recordContractorPayment(
  ctx: Ctx,
  input: {
    requestId: string;
    amount: number;
    reference?: string | null;
    paidOn?: string | null;
    note?: string | null;
  },
) {
  await assertOperator(ctx);
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0)
    throw new Error("Enter the amount you paid the contractor.");

  const { data: job, error: readError } = await ctx.supabase
    .from("maintenance_requests")
    .select("id, status, final_cost, paid_at, invoice_number, title")
    .eq("id", input.requestId)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!job) throw new Error("That job could not be found, or it is not at one of your residences.");
  if (job.paid_at) throw new Error("This job has already been marked as paid.");

  const paidAt = input.paidOn
    ? new Date(`${input.paidOn}T12:00:00Z`).toISOString()
    : new Date().toISOString();

  const { data: updated, error } = await ctx.supabase
    .from("maintenance_requests")
    .update({
      status: "paid",
      paid_at: paidAt,
      final_cost: amount,
      ...(input.reference ? { invoice_number: input.reference } : {}),
    })
    .eq("id", input.requestId)
    .is("paid_at", null)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!updated) throw new Error("The payment could not be recorded. Please refresh and try again.");

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error: auditError } = await supabaseAdmin.from("maintenance_request_audit").insert({
    request_id: input.requestId,
    action: "payment_recorded",
    actor_user_id: ctx.userId,
    actor_email: ctx.claims?.email ?? null,
    summary: `Contractor paid R ${amount.toLocaleString("en-ZA", { minimumFractionDigits: 2 })}${
      input.reference ? ` (${input.reference})` : ""
    }${input.note ? ` — ${input.note}` : ""}`,
    old_value: { status: job.status, final_cost: job.final_cost ?? null, paid_at: null },
    new_value: {
      status: "paid",
      final_cost: amount,
      paid_at: paidAt,
      reference: input.reference ?? null,
    },
  });
  if (auditError) throw new Error(auditError.message);

  return { ok: true as const, paidAt };
}
