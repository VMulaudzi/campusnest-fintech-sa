/**
 * Landlord payout gate — no student payment (funded monthly release, full-year plan,
 * funder-directed, or self-paying rent) can be paid to a landlord until:
 *   - the residence has an active payee with independent bank-provider evidence,
 *   - the landlord's verification is approved,
 *   - company registration, director/owner ID and bank confirmation are approved and unexpired,
 *   - the residence is accredited and its accreditation has not expired.
 * The database refuses the release itself, so even the service role cannot bypass it.
 * Only the payments office and the residence's landlord can read the checklist.
 *
 * Run with:  bun tests/landlord-payout-gate.e2e.ts
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
let failed = 0;
const check = (name: string, pass: boolean, detail = "") => {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`);
};
const cleanup: Array<() => Promise<unknown>> = [];
const stamp = Date.now();
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

async function must<T>(
  p: PromiseLike<{ data: T; error: { message: string } | null }>,
  what: string,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

async function signedIn(role: string): Promise<{ c: SupabaseClient; uid: string }> {
  const email = `payout-gate-${role}-${stamp}-${Math.random().toString(36).slice(2, 6)}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  const uid = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(uid));
  cleanup.unshift(() => admin.from("user_roles").delete().eq("user_id", uid));
  await must(admin.from("user_roles").insert({ user_id: uid, role } as never), "role");
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  await c.auth.signInWithPassword({ email, password });
  return { c, uid };
}

const codes = (rows: unknown) => ((rows ?? []) as { code: string }[]).map((r) => r.code);

try {
  const landlord = await signedIn("accommodation_provider");
  const otherLandlord = await signedIn("accommodation_provider");
  const finance = await signedIn("finance_officer");
  const studentUser = await signedIn("student");

  const res = (await must(
    admin
      .from("accommodations")
      .insert({
        name: `ZZ Payout Res ${stamp}`,
        owner_user_id: landlord.uid,
        accreditation_status: "pending",
      } as never)
      .select("id")
      .single(),
    "residence",
  )) as { id: string };
  cleanup.push(() => admin.from("accommodations").delete().eq("id", res.id));
  // An approved escrow account without sign-off rules, so this test isolates the landlord gate
  // (escrow approval and payout sign-off are covered by tests/funded-payment-flows.e2e.ts).
  const escrow = (await must(
    admin
      .from("pay_escrow_accounts")
      .insert({
        name: `ZZ Payout Escrow ${stamp}`,
        accommodation_id: res.id,
        status: "approved",
        require_agent_approval: false,
        require_finance_approval: false,
      } as never)
      .select("id")
      .single(),
    "escrow",
  )) as { id: string };
  cleanup.unshift(() => admin.from("pay_escrow_accounts").delete().eq("id", escrow.id));

  const student = (await must(
    admin
      .from("students")
      .insert({
        student_number: `ZZPAY${stamp}`,
        first_name: "Payout",
        last_name: "Gate",
        user_id: studentUser.uid,
      } as never)
      .select("id")
      .single(),
    "student",
  )) as { id: string };
  cleanup.unshift(() => admin.from("students").delete().eq("id", student.id));
  const wallet = (await must(
    admin
      .from("pay_wallets")
      .insert({ student_id: student.id } as never)
      .select("id")
      .single(),
    "wallet",
  )) as { id: string };
  cleanup.unshift(() => admin.from("pay_wallets").delete().eq("id", wallet.id));

  const newAuth = async () => {
    const a = (await must(
      admin
        .from("pay_authorizations")
        .insert({
          wallet_id: wallet.id,
          student_id: student.id,
          accommodation_id: res.id,
          amount: 4500,
          category: "accommodation",
          status: "authorized",
          authorized_at: new Date().toISOString(),
        } as never)
        .select("id")
        .single(),
      "authorization",
    )) as { id: string };
    cleanup.unshift(() => admin.from("pay_events").delete().eq("authorization_id", a.id));
    cleanup.unshift(() => admin.from("pay_authorizations").delete().eq("id", a.id));
    return a.id;
  };
  // Released as the finance office would (a payments operator), straight against the database.
  const release = (id: string) =>
    finance.c
      .from("pay_authorizations")
      .update({ status: "released", released_at: new Date().toISOString() } as never)
      .eq("id", id)
      .select("id")
      .single();

  const authId = await newAuth();

  // Nothing in place yet.
  let r = await release(authId);
  check(
    "release refused while the landlord has nothing in place",
    !!r.error && /not ready to be paid/i.test(r.error.message),
    r.error?.message ?? "released",
  );
  const direct = await admin.from("pay_authorizations").insert({
    wallet_id: wallet.id,
    student_id: student.id,
    accommodation_id: res.id,
    amount: 1,
    category: "accommodation",
    status: "released",
  } as never);
  check(
    "an authorization cannot be inserted as already released",
    !!direct.error && /not ready to be paid|Payment held/i.test(direct.error.message),
    direct.error?.message ?? "inserted",
  );

  const fin = await finance.c.rpc("landlord_payout_blockers", { _accommodation_id: res.id });
  const finCodes = codes(fin.data);
  check(
    "finance sees every missing item",
    !fin.error &&
      [
        "no_payee",
        "landlord_unverified",
        "doc_company_registration",
        "doc_id_document",
        "doc_bank_confirmation",
        "residence_not_accredited",
      ].every((c) => finCodes.includes(c)),
    fin.error?.message ?? finCodes.join(","),
  );

  const own = await landlord.c.rpc("landlord_payout_blockers", { _accommodation_id: res.id });
  check(
    "the landlord can read their own residence checklist",
    !own.error && codes(own.data).length > 0,
    own.error?.message,
  );
  check(
    "another landlord cannot read it",
    !!(await otherLandlord.c.rpc("landlord_payout_blockers", { _accommodation_id: res.id })).error,
  );
  check(
    "a student cannot read it",
    !!(await studentUser.c.rpc("landlord_payout_blockers", { _accommodation_id: res.id })).error,
  );
  const anon = createClient(URL, ANON, { auth: { persistSession: false } });
  check(
    "an anonymous visitor cannot read it",
    !!(await anon.rpc("landlord_payout_blockers", { _accommodation_id: res.id })).error,
  );
  check(
    "the internal check is not callable by a signed-in user",
    !!(
      await finance.c.rpc("_landlord_payout_blockers", {
        _accommodation_id: res.id,
        _merchant_id: null,
      })
    ).error,
  );

  // Payee with an unverified bank account.
  const merchant = (await must(
    admin
      .from("pay_merchants")
      .insert({
        name: `ZZ Payout Payee ${stamp}`,
        merchant_type: "accommodation",
        accommodation_id: res.id,
        owner_user_id: landlord.uid,
        status: "active",
        bank_status: "pending",
      } as never)
      .select("id")
      .single(),
    "merchant",
  )) as { id: string };
  cleanup.unshift(() => admin.from("pay_merchants").delete().eq("id", merchant.id));
  const manualVerification = await finance.c
    .from("pay_merchants")
    .update({
      bank_status: "verified",
      bank_verified_at: new Date().toISOString(),
      bank_verified_by: finance.uid,
      bank_verification_reference: `staff-claim-${stamp}`,
    } as never)
    .eq("id", merchant.id);
  check("staff cannot self-assert provider bank verification", !!manualVerification.error);

  // Landlord verification + documents (ID document expired).
  await must(
    admin.from("partner_verifications").insert({
      user_id: landlord.uid,
      partner_kind: "accommodation_provider",
      organization_name: `ZZ Payout Co ${stamp}`,
      status: "approved",
      declaration_accepted: true,
    } as never),
    "verification",
  );
  cleanup.unshift(() => admin.from("partner_verifications").delete().eq("user_id", landlord.uid));
  await must(
    admin.from("provider_compliance_documents").insert([
      { user_id: landlord.uid, doc_type: "company_registration", review_status: "approved" },
      {
        user_id: landlord.uid,
        doc_type: "id_document",
        review_status: "approved",
        expires_on: day(-1),
      },
      { user_id: landlord.uid, doc_type: "bank_confirmation", review_status: "pending" },
    ] as never),
    "documents",
  );
  cleanup.unshift(() =>
    admin.from("provider_compliance_documents").delete().eq("user_id", landlord.uid),
  );
  await must(
    admin
      .from("accommodations")
      .update({ accreditation_status: "accredited", accreditation_expires_on: day(300) } as never)
      .eq("id", res.id),
    "accredit",
  );

  const mid = codes(
    (await finance.c.rpc("landlord_payout_blockers", { _accommodation_id: res.id })).data,
  );
  check("unverified bank account blocks payout", mid.includes("bank_unverified"), mid.join(","));
  check("expired ID document blocks payout", mid.includes("doc_id_document"), mid.join(","));
  check(
    "bank letter still under review blocks payout",
    mid.includes("doc_bank_confirmation"),
    mid.join(","),
  );
  check(
    "approved verification, registration and accreditation now pass",
    !mid.includes("landlord_unverified") &&
      !mid.includes("doc_company_registration") &&
      !mid.includes("residence_not_accredited") &&
      !mid.includes("no_payee"),
    mid.join(","),
  );
  r = await release(authId);
  check("release still refused while bank and documents are outstanding", !!r.error, "released");

  // Fix everything.
  await must(
    admin
      .from("pay_merchants")
      .update({
        bank_status: "verified",
        bank_verification_reference: `test-bank-verification-${stamp}`,
        bank_verified_at: new Date().toISOString(),
        bank_verified_by: finance.uid,
      } as never)
      .eq("id", merchant.id),
    "bank",
  );
  await must(
    admin
      .from("provider_compliance_documents")
      .update({ expires_on: day(365) } as never)
      .eq("user_id", landlord.uid)
      .eq("doc_type", "id_document"),
    "id doc",
  );
  await must(
    admin
      .from("provider_compliance_documents")
      .update({ review_status: "approved" } as never)
      .eq("user_id", landlord.uid)
      .eq("doc_type", "bank_confirmation"),
    "bank doc",
  );
  const ready = await finance.c.rpc("landlord_payout_blockers", { _accommodation_id: res.id });
  check(
    "landlord is ready once every check passes",
    !ready.error && codes(ready.data).length === 0,
    codes(ready.data).join(","),
  );
  r = await release(authId);
  check("release goes through for a ready landlord", !r.error, r.error?.message);

  // Accreditation lapses → the next month is held again.
  await must(
    admin
      .from("accommodations")
      .update({ accreditation_expires_on: day(-2) } as never)
      .eq("id", res.id),
    "expire",
  );
  const nextMonth = await newAuth();
  r = await release(nextMonth);
  check(
    "expired accreditation holds the next payment",
    !!r.error && /accreditation has expired/i.test(r.error.message),
    r.error?.message ?? "released",
  );
} catch (err) {
  failed++;
  console.error("ERROR", err);
} finally {
  for (const fn of cleanup) {
    try {
      await fn();
    } catch {
      /* ignore */
    }
  }
}

if (failed) {
  console.log(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll checks passed");
