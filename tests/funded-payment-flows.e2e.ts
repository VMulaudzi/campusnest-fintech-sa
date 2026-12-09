/**
 * Funded student payments, end to end — monthly release (student approves each month with PIN + one-time code)
 * and the full-year plan (finance-authorized, raised monthly), through the real Grow-Link Pay server code:
 *   plan → monthly run → student PIN/OTP → escrow condition → landlord gate → escrow-account approval
 *   → payout sign-off by the escrow agent AND the finance office → release → plan month closed.
 * Also tries every shortcut (student or finance writing straight to the database, wrong signatory, early release)
 * and expects each to be refused.
 *
 * Run with:  bun tests/funded-payment-flows.e2e.ts
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Never send real e-mail/SMS from a test run.
for (const k of ["LOVABLE_API_KEY", "RESEND_API_KEY", "TWILIO_API_KEY", "TWILIO_SMS_FROM"])
  delete process.env[k];

const URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });

const pay = await import("@/lib/growlink-pay.server");
const plans = await import("@/lib/pay-schedules.server");
const approvals = await import("@/lib/payout-approvals.server");

let failed = 0;
const check = (name: string, pass: boolean, detail = "") => {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`);
};
const cleanup: Array<() => PromiseLike<unknown>> = [];
const stamp = Date.now();
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const monthStart = new Date().toISOString().slice(0, 7) + "-01";

async function must<T>(
  p: PromiseLike<{ data: T; error: { message: string } | null }>,
  what: string,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}
async function refused(p: Promise<unknown>, pattern: RegExp): Promise<[boolean, string]> {
  try {
    await p;
    return [false, "went through"];
  } catch (e) {
    const m = (e as Error).message;
    return [pattern.test(m), m];
  }
}
const dbRefused = async (p: PromiseLike<{ error: { message: string } | null }>) => {
  const { error } = await p;
  return [!!error, error?.message ?? "went through"] as const;
};

type Who = { c: SupabaseClient; uid: string; ctx: { supabase: SupabaseClient; userId: string } };
async function signedIn(label: string, role: string | null): Promise<Who> {
  const email = `funded-flow-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  const uid = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(uid));
  cleanup.unshift(() => admin.from("notifications").delete().eq("user_id", uid));
  if (role) {
    cleanup.unshift(() => admin.from("user_roles").delete().eq("user_id", uid));
    await must(admin.from("user_roles").insert({ user_id: uid, role } as never), "role");
  }
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const s = await c.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return { c, uid, ctx: { supabase: c, userId: uid } };
}

const authRow = async (id: string) =>
  (await must(
    admin.from("pay_authorizations").select("*").eq("id", id).single(),
    "auth",
  )) as Record<string, any>;
const itemsOf = async (scheduleId: string) =>
  (await must(
    admin
      .from("pay_schedule_items")
      .select("*")
      .eq("schedule_id", scheduleId)
      .order("period_month"),
    "items",
  )) as Record<string, any>[];
const approvalFor = async (authId: string) =>
  (
    await admin
      .from("pay_payout_approvals")
      .select("*")
      .eq("authorization_id", authId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
  ).data as Record<string, any> | null;

try {
  const landlord = await signedIn("landlord", "accommodation_provider");
  const finance = await signedIn("finance", "finance_officer");
  const agent = await signedIn("agent", "payment_approver");
  const studentUser = await signedIn("student", "student");

  const rateBucket = `test-approval:${stamp}`;
  const attemptResults: boolean[] = [];
  for (let attempt = 0; attempt < 6; attempt++) {
    const result = await admin.rpc("consume_pay_authorization_attempt", {
      _actor_user_id: studentUser.uid,
      _bucket: rateBucket,
      _max_attempts: 5,
      _window_seconds: 900,
    });
    if (result.error) throw result.error;
    attemptResults.push(result.data);
  }
  check(
    "payment verification attempt limit blocks attempts beyond five",
    attemptResults.slice(0, 5).every(Boolean) && attemptResults[5] === false,
  );

  // ---------- Setup: residence, payee, student, escrow account ----------
  const res = (await must(
    admin
      .from("accommodations")
      .insert({
        name: `ZZ Funded Flow Res ${stamp}`,
        owner_user_id: landlord.uid,
        accreditation_status: "accredited",
        accreditation_expires_on: day(300),
      } as never)
      .select("id")
      .single(),
    "residence",
  )) as { id: string };
  cleanup.push(() => admin.from("accommodations").delete().eq("id", res.id));

  const merchant = (await must(
    admin
      .from("pay_merchants")
      .insert({
        name: `ZZ Funded Flow Payee ${stamp}`,
        merchant_type: "accommodation",
        accommodation_id: res.id,
        owner_user_id: landlord.uid,
        status: "active",
        bank_status: "verified",
        bank_verification_reference: `test-bank-verification-${stamp}`,
        bank_verified_at: new Date().toISOString(),
        bank_verified_by: finance.uid,
      } as never)
      .select("id")
      .single(),
    "merchant",
  )) as { id: string };
  cleanup.unshift(() => admin.from("pay_merchants").delete().eq("id", merchant.id));

  const student = (await must(
    admin
      .from("students")
      .insert({
        student_number: `ZZFUND${stamp}`,
        first_name: "Funded",
        last_name: "Flow",
        user_id: studentUser.uid,
      } as never)
      .select("id")
      .single(),
    "student",
  )) as { id: string };
  cleanup.unshift(() => admin.from("students").delete().eq("id", student.id));
  cleanup.unshift(() => admin.from("pay_wallets").delete().eq("student_id", student.id));

  const escrow = (await must(
    admin
      .from("pay_escrow_accounts")
      .insert({
        name: `ZZ Funded Flow Escrow ${stamp}`,
        accommodation_id: res.id,
        status: "pending_approval",
        agent_user_id: agent.uid,
        require_agent_approval: true,
        require_finance_approval: true,
        auto_approve_below: 0,
      } as never)
      .select("id")
      .single(),
    "escrow",
  )) as { id: string };
  cleanup.unshift(() => admin.from("pay_escrow_accounts").delete().eq("id", escrow.id));

  // Everything hanging off this student's wallet is removed at the end, children first.
  cleanup.unshift(async () => {
    const auths = (
      (await admin.from("pay_authorizations").select("id").eq("student_id", student.id)).data ?? []
    ).map((a: any) => a.id);
    const scheds = (
      (await admin.from("pay_schedules").select("id").eq("student_id", student.id)).data ?? []
    ).map((s: any) => s.id);
    const wallets = (
      (await admin.from("pay_wallets").select("id").eq("student_id", student.id)).data ?? []
    ).map((w: any) => w.id);
    if (auths.length)
      await admin.from("pay_payout_approvals").delete().in("authorization_id", auths);
    if (wallets.length) await admin.from("pay_events").delete().in("wallet_id", wallets);
    if (auths.length) await admin.from("pay_events").delete().in("authorization_id", auths);
    await admin.from("pay_events").delete().eq("actor_id", finance.uid);
    if (scheds.length)
      await admin
        .from("pay_schedule_items")
        .update({ authorization_id: null, allocation_id: null } as never)
        .in("schedule_id", scheds);
    if (auths.length) await admin.from("pay_authorizations").delete().in("id", auths);
    if (wallets.length) await admin.from("pay_allocations").delete().in("wallet_id", wallets);
    if (scheds.length) await admin.from("pay_schedule_items").delete().in("schedule_id", scheds);
    if (scheds.length) await admin.from("pay_schedules").delete().in("id", scheds);
  });

  // ================= Flow A: monthly release, student approves with PIN + code =================
  console.log("\n— Monthly release (student approves each month) —");
  await pay.setWalletPin(finance.ctx as never, { studentId: student.id, pin: "4826" });
  check(
    "a student cannot set their own wallet PIN",
    (
      await refused(
        pay.setWalletPin(studentUser.ctx as never, { studentId: student.id, pin: "1111" }),
        /finance office/i,
      )
    )[0],
  );

  const monthly = (await plans.createSchedule(finance.ctx as never, {
    studentId: student.id,
    merchantId: merchant.id,
    bursaryId: null,
    category: "accommodation",
    startMonth: monthStart,
    months: 2,
    monthlyAmount: 4500,
    escrowCondition: "Proof of occupancy",
    autoAuthorize: false,
    releaseDay: 1,
    manualRelease: false,
    notes: "e2e monthly",
  })) as { id: string };
  const mItems = await itemsOf(monthly.id);
  check(
    "monthly plan creates one line per month",
    mItems.length === 2 && mItems.every((i) => Number(i.amount) === 4500),
    `${mItems.length} lines`,
  );
  check(
    "a landlord cannot create a payment plan",
    (
      await refused(
        plans.createSchedule(landlord.ctx as never, {
          studentId: student.id,
          merchantId: merchant.id,
          bursaryId: null,
          category: "accommodation",
          startMonth: monthStart,
          months: 1,
          monthlyAmount: 1,
          escrowCondition: null,
          autoAuthorize: true,
          releaseDay: 1,
          manualRelease: false,
          notes: null,
        }),
        /finance office/i,
      )
    )[0],
  );

  // Landlord not verified yet → the instruction is raised but flagged as held.
  const run1 = await plans.processScheduleItems(admin, {
    today: mItems[0]!.release_on,
    actorId: null,
  });
  const mi = await itemsOf(monthly.id);
  check(
    "the monthly run raises only the month that is due",
    mi[0]!.status === "released_to_student" && mi[1]!.status === "scheduled",
    mi.map((i) => i.status).join(","),
  );
  check("the monthly run reported no errors", run1.errors.length === 0, run1.errors.join(" | "));
  const mAuthId = mi[0]!.authorization_id as string;
  let a = await authRow(mAuthId);
  check("month 1 waits for the student's approval", a.status === "awaiting_student", a.status);
  const held =
    (
      await admin
        .from("pay_events")
        .select("detail")
        .eq("authorization_id", mAuthId)
        .eq("action", "landlord_not_ready")
    ).data ?? [];
  check(
    "the run records that the landlord isn't ready (money held)",
    held.length === 1,
    JSON.stringify(held),
  );

  // Shortcuts a student might try.
  let [ok, msg] = await dbRefused(
    studentUser.c
      .from("pay_authorizations")
      .update({ status: "released", released_at: new Date().toISOString() } as never)
      .eq("id", mAuthId),
  );
  check("a student cannot mark their payment released", ok, msg);
  [ok, msg] = await dbRefused(
    studentUser.c.from("pay_authorizations").insert({
      wallet_id: a.wallet_id,
      student_id: student.id,
      accommodation_id: res.id,
      merchant_id: merchant.id,
      amount: 100,
      category: "accommodation",
      status: "released",
    } as never),
  );
  check("a student cannot create an already-released payment", ok, msg);
  [ok, msg] = await dbRefused(
    studentUser.c.from("pay_authorizations").insert({
      wallet_id: a.wallet_id,
      student_id: student.id,
      accommodation_id: res.id,
      merchant_id: merchant.id,
      amount: 100,
      category: "accommodation",
      status: "authorized",
    } as never),
  );
  check("a student cannot create a pre-authorized payment (skipping PIN and code)", ok, msg);

  [ok, msg] = await dbRefused(
    studentUser.c
      .from("pay_authorizations")
      .update({ status: "authorized", authorized_at: new Date().toISOString() } as never)
      .eq("id", mAuthId),
  );
  check("a student cannot approve straight in the database (skipping PIN and code)", ok, msg);
  [ok, msg] = await dbRefused(
    studentUser.c
      .from("pay_authorizations")
      .update({ otp_code: "111111", otp_expires_at: day(1) } as never)
      .eq("id", mAuthId),
  );
  check("a student cannot set their own one-time code", ok, msg);

  check(
    "wrong PIN is refused",
    (
      await refused(
        pay.approveAuthorization(studentUser.ctx as never, {
          authorizationId: mAuthId,
          pin: "0000",
          code: "000000",
        }),
        /PIN or one-time code is incorrect/i,
      )
    )[0],
  );
  let otp = await pay.issueOneTimeCode(studentUser.ctx as never, mAuthId);
  otp = await pay.issueOneTimeCode(studentUser.ctx as never, mAuthId);
  otp = await pay.issueOneTimeCode(studentUser.ctx as never, mAuthId);
  const otpLimit = await refused(
    pay.issueOneTimeCode(studentUser.ctx as never, mAuthId),
    /too many payment verification attempts/i,
  );
  check("OTP issuance is capped per authorization", otpLimit[0], otpLimit[1]);

  const storedOtp = await must(
    admin
      .from("pay_authorization_otp_codes")
      .select("code_hash")
      .eq("authorization_id", mAuthId)
      .single(),
    "stored OTP",
  );
  const legacyOtp = await must(
    admin.from("pay_authorizations").select("otp_code").eq("id", mAuthId).single(),
    "legacy OTP column",
  );
  check(
    "OTP is hashed in a server-only table and absent from the authorization row",
    storedOtp.code_hash !== otp.code && legacyOtp.otp_code === null,
  );
  const studentOtpRead = await studentUser.c
    .from("pay_authorization_otp_codes")
    .select("code_hash")
    .eq("authorization_id", mAuthId);
  check("students cannot read stored OTP hashes", !!studentOtpRead.error);

  check(
    "right PIN but wrong code is refused",
    (
      await refused(
        pay.approveAuthorization(studentUser.ctx as never, {
          authorizationId: mAuthId,
          pin: "4826",
          code: otp.code === "123456" ? "654321" : "123456",
        }),
        /one-time code is incorrect/i,
      )
    )[0],
  );
  const approved = await pay.approveAuthorization(studentUser.ctx as never, {
    authorizationId: mAuthId,
    pin: "4826",
    code: otp.code,
  });
  check(
    "PIN + code approves; escrow condition holds the money",
    approved.status === "held_in_escrow",
    approved.status,
  );

  [ok, msg] = await refused(
    pay.releasePayment(finance.ctx as never, mAuthId, "EFT-A1"),
    /escrow condition has not been confirmed/i,
  );
  check("finance cannot release before the escrow condition is confirmed", ok, msg);
  [ok, msg] = await dbRefused(
    finance.c
      .from("pay_authorizations")
      .update({ status: "released", released_at: new Date().toISOString() } as never)
      .eq("id", mAuthId),
  );
  check("finance cannot skip the escrow condition by writing to the database", ok, msg);

  check(
    "a landlord cannot confirm the escrow condition",
    (await refused(pay.markEscrowMet(landlord.ctx as never, mAuthId), /finance office/i))[0],
  );
  await pay.markEscrowMet(finance.ctx as never, mAuthId);
  a = await authRow(mAuthId);
  check(
    "escrow condition confirmed → authorized",
    a.status === "authorized" && !!a.escrow_met_at,
    a.status,
  );

  [ok, msg] = await refused(
    pay.releasePayment(finance.ctx as never, mAuthId, "EFT-A1"),
    /until the landlord is ready to be paid/i,
  );
  check("release held while the landlord isn't verified", ok, msg);

  // Landlord becomes ready.
  await must(
    admin.from("partner_verifications").insert({
      user_id: landlord.uid,
      partner_kind: "accommodation_provider",
      organization_name: `ZZ Funded Co ${stamp}`,
      status: "approved",
      declaration_accepted: true,
    } as never),
    "verification",
  );
  cleanup.unshift(() => admin.from("partner_verifications").delete().eq("user_id", landlord.uid));
  await must(
    admin.from("provider_compliance_documents").insert(
      ["company_registration", "id_document", "bank_confirmation"].map((doc_type) => ({
        user_id: landlord.uid,
        doc_type,
        review_status: "approved",
        expires_on: day(365),
      })) as never,
    ),
    "documents",
  );
  cleanup.unshift(() =>
    admin.from("provider_compliance_documents").delete().eq("user_id", landlord.uid),
  );

  [ok, msg] = await refused(
    pay.releasePayment(finance.ctx as never, mAuthId, "EFT-A1"),
    /awaiting escrow-agent approval/i,
  );
  check("release held until the escrow account is approved", ok, msg);
  [ok, msg] = await dbRefused(
    finance.c
      .from("pay_authorizations")
      .update({ status: "released", released_at: new Date().toISOString() } as never)
      .eq("id", mAuthId),
  );
  check("finance cannot skip escrow-account approval by writing to the database", ok, msg);

  await must(
    admin
      .from("pay_escrow_accounts")
      .update({ status: "approved", approved_at: new Date().toISOString() } as never)
      .eq("id", escrow.id),
    "approve escrow",
  );

  [ok, msg] = await refused(
    pay.releasePayment(finance.ctx as never, mAuthId, "EFT-A1"),
    /needs approval first/i,
  );
  check("first release attempt opens a payout sign-off request", ok, msg);
  let ap = await approvalFor(mAuthId);
  check(
    "sign-off needs both the escrow agent and the finance office",
    !!ap && ap.status === "pending" && ap.require_agent && ap.require_finance,
    JSON.stringify(ap),
  );
  [ok, msg] = await dbRefused(
    finance.c
      .from("pay_authorizations")
      .update({ status: "released", released_at: new Date().toISOString() } as never)
      .eq("id", mAuthId),
  );
  check("finance cannot skip the payout sign-off by writing to the database", ok, msg);

  check(
    "finance cannot sign as the escrow agent",
    (
      await refused(
        approvals.decidePayoutApproval(finance.ctx as never, {
          approvalId: ap!.id,
          as: "agent",
          decision: "approved",
          notes: "",
        }),
        /escrow agent/i,
      )
    )[0],
  );
  check(
    "the escrow agent cannot sign as finance",
    (
      await refused(
        approvals.decidePayoutApproval(agent.ctx as never, {
          approvalId: ap!.id,
          as: "finance",
          decision: "approved",
          notes: "",
        }),
        /finance officer/i,
      )
    )[0],
  );
  const s1 = await approvals.decidePayoutApproval(agent.ctx as never, {
    approvalId: ap!.id,
    as: "agent",
    decision: "approved",
    notes: "Occupancy checked",
  });
  check("agent signs → still waiting for finance", s1.status === "pending", s1.status);
  [ok, msg] = await refused(
    pay.releasePayment(finance.ctx as never, mAuthId, "EFT-A1"),
    /awaiting payout approval from the finance office/i,
  );
  check("release still refused with one signature", ok, msg);
  const s2 = await approvals.decidePayoutApproval(finance.ctx as never, {
    approvalId: ap!.id,
    as: "finance",
    decision: "approved",
    notes: "OK",
  });
  check("finance signs → payout approved", s2.status === "approved", s2.status);

  check(
    "a landlord cannot release a payment",
    (await refused(pay.releasePayment(landlord.ctx as never, mAuthId, "X"), /finance office/i))[0],
  );
  check(
    "a student cannot release a payment",
    (
      await refused(pay.releasePayment(studentUser.ctx as never, mAuthId, "X"), /finance office/i)
    )[0],
  );
  const rel = await pay.releasePayment(finance.ctx as never, mAuthId, "EFT-A1");
  a = await authRow(mAuthId);
  check(
    "finance releases month 1",
    a.status === "released" && a.released_by === finance.uid && a.release_reference === "EFT-A1",
    a.status,
  );
  check(
    "the plan's month 1 is closed as released",
    (await itemsOf(monthly.id))[0]!.status === "released",
  );
  const notes = (
    (
      await admin
        .from("notifications")
        .select("user_id")
        .eq("event_type", "pay_payment_released")
        .in("user_id", [studentUser.uid, landlord.uid])
    ).data ?? []
  ).map((n: any) => n.user_id);
  check(
    "student and landlord are told the payment was released",
    notes.includes(studentUser.uid) && notes.includes(landlord.uid),
    `student ${notes.includes(studentUser.uid)}, landlord ${notes.includes(landlord.uid)}`,
  );
  check(
    "a released payment cannot be released twice",
    (
      await refused(
        pay.releasePayment(finance.ctx as never, mAuthId, "EFT-A1"),
        /Only student-authorized/i,
      )
    )[0],
  );
  check("release reference recorded", !!rel.reference);

  // ================= Flow B: full-year plan, finance-authorized, raised monthly =================
  console.log("\n— Full-year plan (raised monthly, no student step) —");
  const year = (await plans.createSchedule(finance.ctx as never, {
    studentId: student.id,
    merchantId: merchant.id,
    bursaryId: null,
    category: "accommodation",
    startMonth: monthStart,
    months: 12,
    monthlyAmount: 4000,
    escrowCondition: null,
    autoAuthorize: true,
    releaseDay: 1,
    manualRelease: false,
    notes: "e2e full year",
  })) as { id: string };
  const plan = (await must(
    admin.from("pay_schedules").select("total_amount, months").eq("id", year.id).single(),
    "plan",
  )) as any;
  let yItems = await itemsOf(year.id);
  check(
    "full-year plan: 12 monthly lines, R48 000 total",
    yItems.length === 12 && Number(plan.total_amount) === 48000,
    `${yItems.length} lines, R${plan.total_amount}`,
  );
  check(
    "lines fall on consecutive months",
    new Set(yItems.map((i) => String(i.period_month).slice(0, 7))).size === 12,
  );

  await plans.processScheduleItems(admin, { today: yItems[0]!.release_on });
  yItems = await itemsOf(year.id);
  check(
    "the run raises month 1 only — later months stay in escrow",
    yItems[0]!.status === "authorized" && yItems.slice(1).every((i) => i.status === "scheduled"),
    yItems
      .map((i) => i.status)
      .slice(0, 3)
      .join(","),
  );
  const y1 = yItems[0]!.authorization_id as string;
  check(
    "full-year month 1 is authorized without a student step",
    (await authRow(y1)).status === "authorized",
  );

  [ok, msg] = await refused(
    pay.releasePayment(finance.ctx as never, y1, "EFT-B1"),
    /needs approval first/i,
  );
  check("full-year month 1 also needs payout sign-off", ok, msg);
  ap = await approvalFor(y1);
  await approvals.decidePayoutApproval(agent.ctx as never, {
    approvalId: ap!.id,
    as: "agent",
    decision: "approved",
    notes: "",
  });
  // Two people: an escrow agent who is also a finance officer still can't add the second signature.
  await must(
    admin.from("user_roles").insert({ user_id: agent.uid, role: "finance_officer" } as never),
    "dual role",
  );
  const dual = await refused(
    approvals.decidePayoutApproval(agent.ctx as never, {
      approvalId: ap!.id,
      as: "finance",
      decision: "approved",
      notes: "",
    }),
    /someone else/i,
  );
  await admin.from("user_roles").delete().eq("user_id", agent.uid).eq("role", "finance_officer");
  check("the same person cannot sign as both escrow agent and finance", dual[0], dual[1]);
  await approvals.decidePayoutApproval(finance.ctx as never, {
    approvalId: ap!.id,
    as: "finance",
    decision: "approved",
    notes: "",
  });
  await pay.releasePayment(finance.ctx as never, y1, "EFT-B1");
  check(
    "full-year month 1 released after both signatures",
    (await authRow(y1)).status === "released",
  );

  // Month 2: small payments under the account's auto-approve limit skip sign-off; the landlord gate still applies.
  await must(
    admin
      .from("pay_escrow_accounts")
      .update({ auto_approve_below: 5000 } as never)
      .eq("id", escrow.id),
    "threshold",
  );
  await must(
    admin
      .from("accommodations")
      .update({ accreditation_expires_on: day(-1) } as never)
      .eq("id", res.id),
    "lapse",
  );
  await plans.processScheduleItems(admin, { today: yItems[1]!.release_on });
  yItems = await itemsOf(year.id);
  const y2 = yItems[1]!.authorization_id as string;
  check(
    "month 2 raised on its release date",
    yItems[1]!.status === "authorized" && yItems[2]!.status === "scheduled",
  );
  const held2 =
    (
      await admin
        .from("pay_events")
        .select("detail")
        .eq("authorization_id", y2)
        .eq("action", "landlord_not_ready")
    ).data ?? [];
  check(
    "month 2 flagged as held: accreditation expired",
    JSON.stringify(held2).includes("accreditation_expired"),
    JSON.stringify(held2),
  );
  [ok, msg] = await refused(
    pay.releasePayment(finance.ctx as never, y2, "EFT-B2"),
    /not ready to be paid|accreditation/i,
  );
  check("month 2 release refused while accreditation has lapsed", ok, msg);
  await must(
    admin
      .from("accommodations")
      .update({ accreditation_expires_on: day(300) } as never)
      .eq("id", res.id),
    "renew",
  );
  await pay.releasePayment(finance.ctx as never, y2, "EFT-B2");
  check(
    "after renewal, month 2 (under R5 000 auto-approve limit) releases without sign-off",
    (await authRow(y2)).status === "released" && !(await approvalFor(y2)),
  );
  await must(
    admin
      .from("pay_escrow_accounts")
      .update({ auto_approve_below: 0 } as never)
      .eq("id", escrow.id),
    "threshold off",
  );

  // Escrow account suspended → nothing leaves.
  await plans.releaseScheduleMonth(finance.ctx as never, yItems[2]!.id);
  const y3 = (await itemsOf(year.id))[2]!.authorization_id as string;
  check("finance can raise a month early", (await authRow(y3)).status === "authorized");
  await must(
    admin
      .from("pay_escrow_accounts")
      .update({ status: "suspended" } as never)
      .eq("id", escrow.id),
    "suspend",
  );
  [ok, msg] = await refused(
    pay.releasePayment(finance.ctx as never, y3, "EFT-B3"),
    /is suspended/i,
  );
  check("release refused while the escrow account is suspended", ok, msg);
  [ok, msg] = await dbRefused(
    finance.c
      .from("pay_authorizations")
      .update({ status: "released", released_at: new Date().toISOString() } as never)
      .eq("id", y3),
  );
  check(
    "finance cannot release from a suspended escrow account by writing to the database",
    ok,
    msg,
  );
  await must(
    admin
      .from("pay_escrow_accounts")
      .update({ status: "approved" } as never)
      .eq("id", escrow.id),
    "unsuspend",
  );

  // Rejected sign-off blocks the release for good.
  [ok] = await refused(
    pay.releasePayment(finance.ctx as never, y3, "EFT-B3"),
    /needs approval first/i,
  );
  ap = await approvalFor(y3);
  check(
    "rejecting a payout needs a written reason",
    (
      await refused(
        approvals.decidePayoutApproval(agent.ctx as never, {
          approvalId: ap!.id,
          as: "agent",
          decision: "rejected",
          notes: "no",
        }),
        /at least 10 characters/i,
      )
    )[0],
  );
  await approvals.decidePayoutApproval(agent.ctx as never, {
    approvalId: ap!.id,
    as: "agent",
    decision: "rejected",
    notes: "Student moved out in March",
  });
  [ok, msg] = await refused(
    pay.releasePayment(finance.ctx as never, y3, "EFT-B3"),
    /rejected at payout approval/i,
  );
  check(
    "a rejected payout cannot be released",
    ok && (await authRow(y3)).status === "authorized",
    msg,
  );

  // Manual-release plan: the monthly run skips it; only finance releases each month by hand.
  const manual = (await plans.createSchedule(finance.ctx as never, {
    studentId: student.id,
    merchantId: merchant.id,
    bursaryId: null,
    category: "transport",
    startMonth: monthStart,
    months: 12,
    monthlyAmount: 600,
    escrowCondition: null,
    autoAuthorize: true,
    releaseDay: 1,
    manualRelease: true,
    notes: "e2e manual",
  })) as { id: string };
  const manPlanned = await itemsOf(manual.id);
  await plans.processScheduleItems(admin, { today: manPlanned[2]!.release_on });
  const man = await itemsOf(manual.id);
  check(
    "the monthly run never touches a manual-release plan",
    man.every((i) => i.status === "scheduled"),
    man.map((i) => i.status).join(","),
  );
  check(
    "a student cannot release a plan month",
    (
      await refused(
        plans.releaseScheduleMonth(studentUser.ctx as never, man[0]!.id),
        /finance office/i,
      )
    )[0],
  );
  await plans.releaseScheduleMonth(finance.ctx as never, man[0]!.id);
  check(
    "finance releases a manual month by hand",
    (await itemsOf(manual.id))[0]!.status === "authorized",
  );

  // Cancelling the full-year plan stops the remaining months.
  await plans.setScheduleStatus(finance.ctx as never, year.id, "cancelled");
  const after = await itemsOf(year.id);
  check(
    "cancelling the plan skips every month not yet raised",
    after.slice(3).every((i) => i.status === "skipped") && after[0]!.status === "released",
    after.map((i) => i.status).join(","),
  );
} catch (e) {
  failed++;
  console.error("ERROR", e);
} finally {
  for (const fn of cleanup) {
    try {
      await fn();
    } catch {
      /* best effort */
    }
  }
}

console.log(failed ? `\n${failed} check(s) failed` : "\nAll funded payment flow checks passed");
process.exit(failed ? 1 : 0);
