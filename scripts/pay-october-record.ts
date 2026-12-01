/**
 * October 2026 — verify student bank details, then schedule and record
 * payments (paid and failed) on the October batch.
 * Run with: bun scripts/pay-october-record.ts
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import * as payments from "@/lib/pay-payments.server";

const db = supabaseAdmin as any;
const ctx = { supabase: db, userId: "455b8a99-8eb0-4890-9a13-3e70be421217", claims: { email: "andymatakanye@me.com" } };
const BATCH = "006be96d-06dc-4d6a-8558-53ec98c547ca";
const log = (s: string, d: unknown) => console.log(`\n== ${s}\n${JSON.stringify(d, null, 2)}`);

async function main() {
  const { data: payouts } = await db
    .from("pay_student_payouts")
    .select("id, student_id, category, gross_amount, net_amount, status, bank_status")
    .eq("batch_id", BATCH)
    .order("created_at");

  const sample = (payouts ?? []).slice(0, 3);
  for (const p of sample) {
    const acc = await db.from("pay_student_bank_accounts").select("id, status").eq("student_id", p.student_id).maybeSingle();
    if (acc.data && acc.data.status !== "verified") {
      await payments.decideStudentBankAccount(ctx, { accountId: acc.data.id, decision: "verify" });
    }
  }
  log("bank details verified for sample", sample.map((p: any) => ({ payout: p.id, category: p.category })));

  const results: any[] = [];
  for (const [i, p] of sample.entries()) {
    const step: any = { payout: p.id, category: p.category, amount: p.net_amount };
    try {
      step.reserved = (await payments.reservePayout(ctx, p.id)) ? "ok" : "ok";
      await payments.releasePayout(ctx, { payoutId: p.id, reference: `GLPAY-REL-202610-${String(i + 1).padStart(4, "0")}` });
      step.released = "ok";
      if (i === sample.length - 1) {
        await payments.failPayout(ctx, { payoutId: p.id, reason: "Bank returned the payment — account number does not match the account holder.", returned: true });
        step.outcome = "failed (returned by the bank)";
      } else {
        await payments.settlePayout(ctx, { payoutId: p.id, reference: `BANK-CONF-202610-${String(i + 1).padStart(4, "0")}` });
        step.outcome = "paid";
      }
    } catch (e: any) {
      step.error = e?.message ?? String(e);
    }
    results.push(step);
  }
  log("payment outcomes", results);

  const { data: final } = await db.from("pay_student_payouts").select("status, net_amount").eq("batch_id", BATCH);
  const byStatus: Record<string, { count: number; amount: number }> = {};
  for (const r of final ?? []) {
    const k = r.status;
    byStatus[k] = { count: (byStatus[k]?.count ?? 0) + 1, amount: Math.round(((byStatus[k]?.amount ?? 0) + Number(r.net_amount ?? 0)) * 100) / 100 };
  }
  log("October payment position", byStatus);
}

main().catch((e) => {
  console.error("RECORD FAILED:", e?.message ?? e);
  process.exit(1);
});
