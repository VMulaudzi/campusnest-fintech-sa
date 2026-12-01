/**
 * UMP demo: make [demo] Lowveld Student Village ready to receive Grow-Link Pay payouts
 * (fictional payee with verified bank account + approved landlord documents), so the
 * finance view shows a "ready" landlord next to residences whose payouts are held.
 * Run: set -a; . ./.env; set +a; bun scripts/ump-demo-payout-ready.ts
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
const db = supabaseAdmin as any;
const LOWVELD = "75816038-2d35-4f05-acea-af2554481043";

const { data: acc } = await db.from("accommodations").select("id, name, owner_user_id").eq("id", LOWVELD).single();
if (!acc?.owner_user_id) throw new Error("Lowveld has no landlord account");

const { data: existing } = await db.from("pay_merchants").select("id").eq("accommodation_id", LOWVELD).maybeSingle();
const payee = {
  name: "Lowveld Student Village (Demo payee)", merchant_type: "accommodation", accommodation_id: LOWVELD,
  owner_user_id: acc.owner_user_id, status: "active", bank_name: "Demo Bank", account_holder: "Lowveld Student Village (Pty) Ltd — demo",
  account_number_last4: "0000", branch_code: "000000", bank_status: "verified", bank_verified_at: new Date().toISOString(),
  notes: "Fictional payee for the UVU demo — not a real bank account.",
};
if (existing) await db.from("pay_merchants").update(payee).eq("id", existing.id);
else await db.from("pay_merchants").insert(payee);

const year = new Date().getFullYear();
for (const [doc_type, title] of [
  ["company_registration", "[Demo] Company registration (CIPC)"],
  ["id_document", "[Demo] Director ID document"],
  ["bank_confirmation", "[Demo] Bank confirmation letter"],
] as const) {
  const { data: d } = await db.from("provider_compliance_documents").select("id").eq("user_id", acc.owner_user_id).eq("doc_type", doc_type).maybeSingle();
  const row = { user_id: acc.owner_user_id, accommodation_id: LOWVELD, doc_type, title, review_status: "approved",
    reviewed_at: new Date().toISOString(), notes: "Fictional record for the UVU demo.", expires_on: doc_type === "company_registration" ? null : `${year + 2}-12-31` };
  if (d) await db.from("provider_compliance_documents").update(row).eq("id", d.id);
  else await db.from("provider_compliance_documents").insert(row);
}

const { data: blockers, error } = await db.rpc("_landlord_payout_blockers", { _accommodation_id: LOWVELD, _merchant_id: null });
console.log(acc.name, error?.message ?? (blockers.length ? blockers.map((b: any) => b.code).join(", ") : "READY"));
