/**
 * Grow-Link Pay — student payment release, fees, failures and reversals.
 *
 * Life of a payment:
 *   awaiting_verification → ready (bank verified) → reserved (money held in
 *   escrow) → processing (sent to the bank, second approver) → paid, or
 *   failed / reversed, each releasing the reservation back to escrow.
 *
 * Maker-checker: whoever reserves a payment may not release it unless they
 * are a super admin.
 */
import { accountBalances, resolveProgrammeAccount } from "@/lib/pay-escrow.server";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";

type Ctx = AuthenticatedSessionContext;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const num = (v: unknown) => Number(v ?? 0) || 0;
const money = (v: unknown) => Math.round(num(v) * 100) / 100;

async function role(
  ctx: Ctx,
  name: "super_admin" | "grow_link_admin" | "finance_officer" | "manager",
) {
  const { data } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: name });
  return data === true;
}

async function assertOperator(ctx: Ctx) {
  const ok =
    (await role(ctx, "super_admin")) ||
    (await role(ctx, "grow_link_admin")) ||
    (await role(ctx, "finance_officer")) ||
    (await role(ctx, "manager"));
  if (!ok) throw new Error("Only the Grow-Link payments office can manage student payments.");
}

async function raise(
  db: Ctx["supabase"],
  input: { scope: string; payoutId?: string | null; code: string; reason: string; actorId: string },
) {
  await db.from("pay_exceptions").insert({
    scope: input.scope,
    payout_id: input.payoutId ?? null,
    code: input.code,
    reason: input.reason,
    actor_id: input.actorId,
  });
}

async function logEvent(
  db: Ctx["supabase"],
  ctx: Ctx,
  input: {
    payoutId: string;
    action: string;
    detail?: string | null;
    amount?: number | null;
    reference?: string | null;
  },
) {
  await db.from("pay_payout_events").insert({
    payout_id: input.payoutId,
    action: input.action,
    actor_id: ctx.userId,
    actor_email: ctx.claims?.email ?? null,
    detail: input.detail ?? null,
    amount: input.amount ?? null,
    reference: input.reference ?? null,
  });
}

/* ------------------------------- Types ----------------------------------- */

export type PayoutRow = {
  id: string;
  batchId: string | null;
  escrowAccountId: string | null;
  escrowAccountName: string | null;
  studentId: string | null;
  studentName: string;
  studentNumber: string | null;
  funderName: string | null;
  universityName: string | null;
  category: string;
  periodMonth: string | null;
  grossAmount: number;
  feeRate: number;
  feeAmount: number;
  feePayer: string;
  netAmount: number;
  status: string;
  settlementStatus: string;
  bankStatus: string | null;
  reference: string | null;
  exceptionReason: string | null;
  releasedAt: string | null;
  createdAt: string;
};

export type BankAccountRow = {
  id: string;
  studentId: string;
  studentName: string;
  bankName: string | null;
  accountHolder: string | null;
  accountNumberLast4: string | null;
  branchCode: string | null;
  accountType: string | null;
  status: string;
  holdReason: string | null;
  failureReason: string | null;
  verifiedAt: string | null;
  updatedAt: string | null;
};

export type FeeRuleRow = {
  id: string;
  name: string;
  scopeType: string;
  funderId: string | null;
  funderName: string | null;
  universityId: string | null;
  universityName: string | null;
  programmeCode: string | null;
  category: string | null;
  feeType: string;
  feeValue: number;
  feePayer: string;
  minAmount: number | null;
  maxAmount: number | null;
  vatTreatment: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  priority: number;
  isActive: boolean;
  notes: string | null;
};

export type ExceptionRow = {
  id: string;
  scope: string;
  code: string;
  reason: string | null;
  payoutId: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

export type PaymentsWorkspace = {
  payouts: PayoutRow[];
  bankAccounts: BankAccountRow[];
  exceptions: ExceptionRow[];
  totals: {
    gross: number;
    fees: number;
    net: number;
    awaiting: number;
    reserved: number;
    processing: number;
    paid: number;
    failed: number;
  };
  canOperate: boolean;
};

const studentName = (
  s: { first_name: string | null; last_name: string | null; student_number: string | null } | null,
) => [s?.first_name, s?.last_name].filter(Boolean).join(" ") || s?.student_number || "Student";

/* ------------------------------ Reading ---------------------------------- */

export async function loadPaymentsWorkspace(ctx: Ctx): Promise<PaymentsWorkspace> {
  await assertOperator(ctx);
  const db = await admin();

  const [payoutsRes, banksRes, excRes] = await Promise.all([
    db
      .from("pay_student_payouts")
      .select(
        "*, pay_escrow_accounts(name), students(first_name, last_name, student_number), funders(name), universities(name)",
      )
      .order("created_at", { ascending: false })
      .limit(500),
    db
      .from("pay_student_bank_accounts")
      .select("*, students(first_name, last_name, student_number)")
      .order("updated_at", { ascending: false })
      .limit(300),
    db
      .from("pay_exceptions")
      .select("id, scope, code, reason, payout_id, created_at, resolved_at")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const payouts: PayoutRow[] = (payoutsRes.data ?? []).map((r) => ({
    id: r.id,
    batchId: r.batch_id,
    escrowAccountId: r.escrow_account_id,
    escrowAccountName: r.pay_escrow_accounts?.name ?? null,
    studentId: r.student_id,
    studentName: studentName(r.students),
    studentNumber: r.students?.student_number ?? null,
    funderName: r.funders?.name ?? null,
    universityName: r.universities?.name ?? null,
    category: r.category,
    periodMonth: r.period_month,
    grossAmount: num(r.gross_amount),
    feeRate: num(r.fee_rate),
    feeAmount: num(r.fee_amount),
    feePayer: r.fee_payer ?? "waived",
    netAmount: num(r.net_amount),
    status: r.status,
    settlementStatus: r.settlement_status,
    bankStatus: r.bank_status,
    reference: r.reference,
    exceptionReason: r.exception_reason,
    releasedAt: r.released_at,
    createdAt: r.created_at,
  }));

  const totals = payouts.reduce(
    (acc, p) => {
      acc.gross += p.grossAmount;
      acc.fees += p.feeAmount;
      acc.net += p.netAmount;
      if (p.status === "awaiting_verification" || p.status === "ready" || p.status === "on_hold")
        acc.awaiting += 1;
      if (p.status === "reserved") acc.reserved += 1;
      if (p.status === "processing") acc.processing += 1;
      if (p.status === "paid") acc.paid += 1;
      if (p.status === "failed" || p.status === "reversed" || p.status === "rejected")
        acc.failed += 1;
      return acc;
    },
    { gross: 0, fees: 0, net: 0, awaiting: 0, reserved: 0, processing: 0, paid: 0, failed: 0 },
  );

  return {
    payouts,
    bankAccounts: (banksRes.data ?? []).map((r) => ({
      id: r.id,
      studentId: r.student_id,
      studentName: studentName(r.students),
      bankName: r.bank_name,
      accountHolder: r.account_holder,
      accountNumberLast4: r.account_number_last4,
      branchCode: r.branch_code,
      accountType: r.account_type,
      status: r.status,
      holdReason: r.hold_reason,
      failureReason: r.failure_reason,
      verifiedAt: r.verified_at,
      updatedAt: r.updated_at,
    })),
    exceptions: (excRes.data ?? []).map((r) => ({
      id: r.id,
      scope: r.scope,
      code: r.code,
      reason: r.reason,
      payoutId: r.payout_id,
      createdAt: r.created_at,
      resolvedAt: r.resolved_at,
    })),
    totals,
    canOperate: true,
  };
}

export type FeeWorkspace = {
  rules: FeeRuleRow[];
  audit: {
    id: string;
    ruleId: string | null;
    action: string;
    reason: string | null;
    createdAt: string;
  }[];
  funders: { id: string; name: string }[];
  universities: { id: string; name: string }[];
};

export async function loadFeeWorkspace(ctx: Ctx): Promise<FeeWorkspace> {
  await assertOperator(ctx);
  const db = await admin();
  const [rulesRes, auditRes, fundersRes, unisRes] = await Promise.all([
    db
      .from("pay_fee_rules")
      .select("*, funders(name), universities(name)")
      .order("priority", { ascending: false })
      .limit(300),
    db
      .from("pay_fee_rule_audit")
      .select("id, rule_id, action, reason, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
    db.from("funders").select("id, name").order("name").limit(300),
    db.from("universities").select("id, name").order("name").limit(300),
  ]);

  return {
    rules: (rulesRes.data ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      scopeType: r.scope_type,
      funderId: r.funder_id,
      funderName: r.funders?.name ?? null,
      universityId: r.university_id,
      universityName: r.universities?.name ?? null,
      programmeCode: r.programme_code,
      category: r.category,
      feeType: r.fee_type,
      feeValue: num(r.fee_value),
      feePayer: r.fee_payer,
      minAmount: r.min_amount === null ? null : num(r.min_amount),
      maxAmount: r.max_amount === null ? null : num(r.max_amount),
      vatTreatment: r.vat_treatment,
      effectiveFrom: r.effective_from,
      effectiveTo: r.effective_to,
      priority: r.priority,
      isActive: r.is_active,
      notes: r.notes,
    })),
    audit: (auditRes.data ?? []).map((r) => ({
      id: r.id,
      ruleId: r.rule_id,
      action: r.action,
      reason: r.reason,
      createdAt: r.created_at,
    })),
    funders: fundersRes.data ?? [],
    universities: unisRes.data ?? [],
  };
}

/* ------------------------------ Fee rules -------------------------------- */

export type FeeRuleInput = {
  id?: string | null;
  name: string;
  scopeType: string;
  funderId?: string | null;
  universityId?: string | null;
  programmeCode?: string | null;
  category?: string | null;
  feeType: string;
  feeValue: number;
  feePayer: string;
  minAmount?: number | null;
  maxAmount?: number | null;
  vatTreatment: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  priority?: number | null;
  isActive?: boolean;
  notes?: string | null;
  reason: string;
};

export async function saveFeeRule(ctx: Ctx, input: FeeRuleInput) {
  await assertOperator(ctx);
  if (!input.name?.trim()) throw new Error("Give the fee rule a name.");
  if ((input.reason ?? "").trim().length < 5)
    throw new Error("Give a reason for this fee change (at least 5 characters).");
  const db = await admin();

  const payload = {
    name: input.name.trim().slice(0, 160),
    scope_type: input.scopeType,
    funder_id: input.funderId || null,
    university_id: input.universityId || null,
    programme_code: input.programmeCode?.trim() || null,
    category: input.category || null,
    fee_type: input.feeType,
    fee_value: money(input.feeValue),
    fee_payer: input.feePayer,
    min_amount:
      input.minAmount === null || input.minAmount === undefined ? null : money(input.minAmount),
    max_amount:
      input.maxAmount === null || input.maxAmount === undefined ? null : money(input.maxAmount),
    vat_treatment: input.vatTreatment,
    effective_from: input.effectiveFrom,
    effective_to: input.effectiveTo || null,
    priority: Number(input.priority ?? 0) || 0,
    is_active: input.isActive !== false,
    notes: input.notes?.trim() || null,
  };

  if (input.id) {
    const before = await db.from("pay_fee_rules").select("*").eq("id", input.id).maybeSingle();
    const { error } = await db.from("pay_fee_rules").update(payload).eq("id", input.id);
    if (error) throw new Error(error.message);
    await db.from("pay_fee_rule_audit").insert({
      rule_id: input.id,
      action: "updated",
      old_rule: before.data ?? null,
      new_rule: payload,
      reason: input.reason.trim(),
      actor_id: ctx.userId,
    });
    return { id: input.id };
  }

  const { data, error } = await db
    .from("pay_fee_rules")
    .insert({ ...payload, created_by: ctx.userId })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  await db.from("pay_fee_rule_audit").insert({
    rule_id: data.id,
    action: "created",
    new_rule: payload,
    reason: input.reason.trim(),
    actor_id: ctx.userId,
  });
  return { id: data.id as string };
}

export async function setFeeRuleActive(
  ctx: Ctx,
  input: { ruleId: string; active: boolean; reason: string },
) {
  await assertOperator(ctx);
  if ((input.reason ?? "").trim().length < 5) throw new Error("Give a reason for this change.");
  const db = await admin();
  const before = await db.from("pay_fee_rules").select("*").eq("id", input.ruleId).maybeSingle();
  const { error } = await db
    .from("pay_fee_rules")
    .update({ is_active: input.active })
    .eq("id", input.ruleId);
  if (error) throw new Error(error.message);
  await db.from("pay_fee_rule_audit").insert({
    rule_id: input.ruleId,
    action: input.active ? "activated" : "deactivated",
    old_rule: before.data ?? null,
    new_rule: { ...(before.data ?? {}), is_active: input.active },
    reason: input.reason.trim(),
    actor_id: ctx.userId,
  });
  return { ok: true };
}

/* ---------------------------- Bank accounts ------------------------------ */

export type BankAccountInput = {
  studentId: string;
  bankName: string;
  accountHolder: string;
  accountNumberLast4: string;
  branchCode?: string | null;
  accountType?: string | null;
};

export async function saveStudentBankAccount(ctx: Ctx, input: BankAccountInput) {
  await assertOperator(ctx);
  const db = await admin();
  const last4 = (input.accountNumberLast4 ?? "").replace(/\D/g, "").slice(-4);
  if (!input.studentId) throw new Error("Choose the student.");
  if (!input.bankName?.trim() || !input.accountHolder?.trim() || last4.length !== 4)
    throw new Error(
      "Bank name, account holder and the last four digits of the account are all required.",
    );

  const existing = await db
    .from("pay_student_bank_accounts")
    .select("id, bank_name, account_number_last4, branch_code")
    .eq("student_id", input.studentId)
    .maybeSingle();

  const payload = {
    student_id: input.studentId,
    bank_name: input.bankName.trim().slice(0, 120),
    account_holder: input.accountHolder.trim().slice(0, 160),
    account_number_last4: last4,
    branch_code: input.branchCode?.trim() || null,
    account_type: input.accountType?.trim() || null,
    status: "pending",
    hold_reason: "Bank details changed — re-verification required before any payment.",
    failure_reason: null,
    verified_at: null,
    verified_by: null,
  };

  if (existing.data) {
    const changed =
      existing.data.bank_name !== payload.bank_name ||
      existing.data.account_number_last4 !== payload.account_number_last4 ||
      existing.data.branch_code !== payload.branch_code;
    const { error } = await db
      .from("pay_student_bank_accounts")
      .update(changed ? payload : { ...payload, status: "pending" })
      .eq("id", existing.data.id);
    if (error) throw new Error(error.message);
    if (changed) {
      // Any payment not yet sent to the bank goes on hold until re-verified.
      await db
        .from("pay_student_payouts")
        .update({
          status: "on_hold",
          bank_status: "pending",
          exception_reason: "Student bank details changed.",
        })
        .eq("student_id", input.studentId)
        .in("status", ["awaiting_verification", "ready"]);
      await raise(db, {
        scope: "bank",
        code: "bank_details_changed",
        reason: "Student bank details changed; payments held pending re-verification.",
        actorId: ctx.userId,
      });
    }
    return { id: existing.data.id as string };
  }

  const { data, error } = await db
    .from("pay_student_bank_accounts")
    .insert({ ...payload, created_by: ctx.userId })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { id: data.id as string };
}

export async function decideStudentBankAccount(
  ctx: Ctx,
  input: { accountId: string; decision: "verify" | "fail" | "hold"; reason?: string | null },
) {
  await assertOperator(ctx);
  const db = await admin();
  const acc = await db
    .from("pay_student_bank_accounts")
    .select("*")
    .eq("id", input.accountId)
    .maybeSingle();
  if (!acc.data) throw new Error("That bank account could not be found.");
  if (input.decision !== "verify" && (input.reason ?? "").trim().length < 5)
    throw new Error("Give a reason of at least 5 characters.");

  const patch =
    input.decision === "verify"
      ? {
          status: "verified",
          verified_at: new Date().toISOString(),
          verified_by: ctx.userId,
          hold_reason: null,
          failure_reason: null,
        }
      : input.decision === "fail"
        ? { status: "failed", failure_reason: input.reason!.trim(), verified_at: null }
        : { status: "on_hold", hold_reason: input.reason!.trim() };

  const { error } = await db
    .from("pay_student_bank_accounts")
    .update(patch)
    .eq("id", input.accountId);
  if (error) throw new Error(error.message);

  if (input.decision === "verify") {
    await db
      .from("pay_student_payouts")
      .update({ status: "ready", bank_status: "verified", exception_reason: null })
      .eq("student_id", acc.data.student_id)
      .in("status", ["awaiting_verification", "on_hold"]);
  } else {
    await db
      .from("pay_student_payouts")
      .update({
        status: "on_hold",
        bank_status: input.decision === "fail" ? "failed" : "on_hold",
        exception_reason: input.reason ?? null,
      })
      .eq("student_id", acc.data.student_id)
      .in("status", ["awaiting_verification", "ready"]);
    await raise(db, {
      scope: "bank",
      code: input.decision === "fail" ? "bank_verification_failed" : "bank_on_hold",
      reason: input.reason ?? "",
      actorId: ctx.userId,
    });
  }
  return { ok: true };
}

/* --------------------- Creating payments from a batch --------------------- */

export async function generatePayoutsForBatch(ctx: Ctx, batchId: string) {
  await assertOperator(ctx);
  return createPayoutsForBatch(ctx, batchId);
}

/**
 * Turn an approved batch into student payment lines. Callers MUST authorize
 * the actor first — the Grow-Link payments office via generatePayoutsForBatch,
 * or institution staff via the staff payments module.
 */
export async function createPayoutsForBatch(ctx: Ctx, batchId: string) {
  const db = await admin();
  const batch = await db.from("pay_batches").select("*").eq("id", batchId).maybeSingle();
  if (!batch.data) throw new Error("That funding batch could not be found.");
  if (
    !["university_approved", "funding_loaded", "awaiting_student_release"].includes(
      batch.data.status,
    )
  )
    throw new Error("Only a batch the university has approved can be turned into payments.");

  const items = await db
    .from("pay_batch_items")
    .select("*")
    .eq("batch_id", batchId)
    .in("status", ["valid", "approved", "loaded"]);

  const existing = await db
    .from("pay_student_payouts")
    .select("batch_item_id")
    .eq("batch_id", batchId);
  const done = new Set((existing.data ?? []).map((r) => r.batch_item_id));

  const account = await resolveProgrammeAccount(db, {
    funderId: batch.data.funder_id,
    universityId: batch.data.university_id,
    programmeCode: batch.data.programme_code,
  });
  if (!account) throw new Error("No active escrow account covers this funder and institution yet.");

  let created = 0;
  for (const item of items.data ?? []) {
    if (done.has(item.id) || !item.student_id) continue;
    const gross = money(item.approved_amount ?? item.amount);
    if (gross <= 0) continue;

    const { data: feeRows } = await db.rpc("pay_resolve_fee", {
      _amount: gross,
      _funder_id: item.funder_id ?? batch.data.funder_id,
      _university_id: batch.data.university_id,
      _programme_code: item.programme_code ?? batch.data.programme_code,
      _category: item.category,
      _merchant_id: item.merchant_id ?? null,
      _on: item.period_month ?? batch.data.period_month,
    });
    const fee = feeRows?.[0];
    const feeAmount = money(fee?.fee_amount);
    const feePayer = fee?.fee_payer ?? "waived";
    const net = feePayer === "recipient" ? money(gross - feeAmount) : gross;

    const bank = await db
      .from("pay_student_bank_accounts")
      .select("status")
      .eq("student_id", item.student_id)
      .maybeSingle();
    const bankStatus = bank.data?.status ?? "pending";

    const { error } = await db.from("pay_student_payouts").insert({
      batch_id: batchId,
      batch_item_id: item.id,
      escrow_account_id: account.id,
      student_id: item.student_id,
      funder_id: item.funder_id ?? batch.data.funder_id,
      university_id: batch.data.university_id,
      category: item.category,
      period_month: item.period_month ?? batch.data.period_month,
      gross_amount: gross,
      fee_rate: num(fee?.fee_rate),
      fee_amount: feeAmount,
      fee_payer: feePayer,
      net_amount: net,
      status: bankStatus === "verified" ? "ready" : "awaiting_verification",
      settlement_status: "unsettled",
      bank_status: bankStatus,
      created_by: ctx.userId,
    });
    if (error) throw new Error(error.message);
    created += 1;
  }

  if (created > 0 && batch.data.status !== "funding_loaded") {
    await db.from("pay_batches").update({ status: "funding_loaded" }).eq("id", batchId);
  }
  return { created };
}

/* ---------------------------- Release flow -------------------------------- */

async function payout(db: Ctx["supabase"], id: string) {
  const { data } = await db.from("pay_student_payouts").select("*").eq("id", id).maybeSingle();
  if (!data) throw new Error("That payment could not be found.");
  return data;
}

export async function reservePayout(ctx: Ctx, payoutId: string) {
  await assertOperator(ctx);
  const db = await admin();
  const p = await payout(db, payoutId);
  if (p.status !== "ready")
    throw new Error("Only a payment with verified bank details can be reserved.");
  if (!p.escrow_account_id) throw new Error("This payment has no escrow account.");
  if (p.bank_status !== "verified")
    throw new Error("The student's bank account has not been verified.");

  const bal = await accountBalances(db, p.escrow_account_id);
  const needed = money(
    p.fee_payer === "funder" ? num(p.gross_amount) + num(p.fee_amount) : p.gross_amount,
  );
  if (bal.available < needed) {
    await raise(db, {
      scope: "payout",
      payoutId,
      code: "insufficient_escrow_balance",
      reason: `Needed R${needed.toFixed(2)} but only R${bal.available.toFixed(2)} is available.`,
      actorId: ctx.userId,
    });
    await db
      .from("pay_student_payouts")
      .update({ status: "on_hold", exception_reason: "Insufficient escrow balance." })
      .eq("id", payoutId);
    throw new Error(
      "There is not enough available balance in the escrow account for this payment.",
    );
  }

  const { error } = await db.from("pay_escrow_ledger").insert({
    account_id: p.escrow_account_id,
    entry_type: "reservation",
    amount: needed,
    reference: p.reference ?? null,
    description: "Reserved for student payment",
    disbursement_id: null,
    batch_item_id: p.batch_item_id,
    created_by: ctx.userId,
  });
  if (error) throw new Error(error.message);

  await db
    .from("pay_student_payouts")
    .update({
      status: "reserved",
      reserved_at: new Date().toISOString(),
      exception_reason: null,
      created_by: p.created_by ?? ctx.userId,
    })
    .eq("id", payoutId);
  await logEvent(db, ctx, {
    payoutId,
    action: "reserved",
    detail: "Funds reserved against the escrow account",
    amount: needed,
  });
  await db.from("pay_payout_approvals").insert({
    payout_id: payoutId,
    escrow_account_id: p.escrow_account_id,
    student_id: p.student_id,
    amount: needed,
    purpose: `${p.category} payment`,
    status: "pending",
    requested_by: ctx.userId,
  });
  return { ok: true };
}

export async function releasePayout(ctx: Ctx, input: { payoutId: string; reference: string }) {
  await assertOperator(ctx);
  const db = await admin();
  const p = await payout(db, input.payoutId);
  if (p.status !== "reserved")
    throw new Error("Only a reserved payment can be released to the bank.");
  if (!p.escrow_account_id) throw new Error("This payment has no escrow account.");
  if (!(input.reference ?? "").trim()) throw new Error("Enter the bank release reference.");

  const isSuper = await role(ctx, "super_admin");
  const approval = await db
    .from("pay_payout_approvals")
    .select("id, requested_by")
    .eq("payout_id", input.payoutId)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .maybeSingle();
  if (approval.error) throw new Error(approval.error.message);

  // Maker-checker: the person who reserved this payment may not release it.
  const reservedBy = approval.data?.requested_by ?? p.created_by ?? null;
  if (!isSuper && reservedBy === ctx.userId) {
    await raise(db, {
      scope: "payout",
      payoutId: input.payoutId,
      code: "maker_checker_blocked",
      reason: "The person who reserved this payment tried to release it themselves.",
      actorId: ctx.userId,
    });
    throw new Error("A second approver must release a payment you reserved.");
  }

  const settle = money(
    p.fee_payer === "funder" ? num(p.gross_amount) + num(p.fee_amount) : p.gross_amount,
  );
  await db.from("pay_escrow_ledger").insert([
    {
      account_id: p.escrow_account_id,
      entry_type: "reservation_release",
      amount: settle,
      description: "Reservation released on payment",
      batch_item_id: p.batch_item_id,
      created_by: ctx.userId,
    },
    {
      account_id: p.escrow_account_id,
      entry_type: "settlement",
      amount: money(p.net_amount),
      reference: input.reference.trim(),
      description: "Student payment sent to bank",
      batch_item_id: p.batch_item_id,
      created_by: ctx.userId,
    },
    ...(num(p.fee_amount) > 0
      ? [
          {
            account_id: p.escrow_account_id,
            entry_type: "fee",
            amount: money(p.fee_amount),
            reference: input.reference.trim(),
            description: "Platform fee",
            batch_item_id: p.batch_item_id,
            created_by: ctx.userId,
          },
        ]
      : []),
  ]);

  const { error } = await db
    .from("pay_student_payouts")
    .update({
      status: "processing",
      settlement_status: "sent_to_bank",
      reference: input.reference.trim(),
      released_at: new Date().toISOString(),
      released_by: ctx.userId,
      exception_reason: null,
    })
    .eq("id", input.payoutId);
  if (error) throw new Error(error.message);
  await logEvent(db, ctx, {
    payoutId: input.payoutId,
    action: "released",
    detail: "Released to the bank with a second approver",
    amount: money(p.net_amount),
    reference: input.reference.trim(),
  });

  if (approval.data) {
    await db
      .from("pay_payout_approvals")
      .update({
        status: "approved",
        finance_decision: "approved",
        finance_decided_by: ctx.userId,
        finance_decided_at: new Date().toISOString(),
      })
      .eq("id", approval.data.id);
  }
  return { ok: true };
}

export async function settlePayout(
  ctx: Ctx,
  input: { payoutId: string; reference?: string | null },
) {
  await assertOperator(ctx);
  const db = await admin();
  const p = await payout(db, input.payoutId);
  if (p.status !== "processing")
    throw new Error("Only a payment sent to the bank can be marked as settled.");
  const { error } = await db
    .from("pay_student_payouts")
    .update({
      status: "paid",
      settlement_status: "settled",
      settled_at: new Date().toISOString(),
      reference: input.reference?.trim() || p.reference,
    })
    .eq("id", input.payoutId);
  if (error) throw new Error(error.message);
  await logEvent(db, ctx, {
    payoutId: input.payoutId,
    action: "settled",
    detail: "Confirmed settled in the student's bank account",
    amount: money(p.net_amount),
    reference: input.reference?.trim() || p.reference,
  });
  return { ok: true };
}

export async function failPayout(
  ctx: Ctx,
  input: { payoutId: string; reason: string; returned?: boolean },
) {
  await assertOperator(ctx);
  if ((input.reason ?? "").trim().length < 5)
    throw new Error("Give a reason of at least 5 characters.");
  const db = await admin();
  const p = await payout(db, input.payoutId);
  if (!["reserved", "processing"].includes(p.status))
    throw new Error("Only a reserved or processing payment can be marked as failed.");
  if (!p.escrow_account_id) throw new Error("This payment has no escrow account.");

  if (p.status === "reserved") {
    await db.from("pay_escrow_ledger").insert({
      account_id: p.escrow_account_id,
      entry_type: "reservation_release",
      amount: money(
        p.fee_payer === "funder" ? num(p.gross_amount) + num(p.fee_amount) : p.gross_amount,
      ),
      description: "Reservation released — payment failed",
      batch_item_id: p.batch_item_id,
      created_by: ctx.userId,
    });
  } else {
    await db.from("pay_escrow_ledger").insert({
      account_id: p.escrow_account_id,
      entry_type: "reversal",
      amount: money(p.net_amount),
      description: "Bank returned the payment",
      batch_item_id: p.batch_item_id,
      created_by: ctx.userId,
    });
  }

  const { error } = await db
    .from("pay_student_payouts")
    .update({
      status: "failed",
      settlement_status: input.returned ? "returned" : "unsettled",
      exception_reason: input.reason.trim(),
    })
    .eq("id", input.payoutId);
  if (error) throw new Error(error.message);
  await logEvent(db, ctx, {
    payoutId: input.payoutId,
    action: input.returned ? "returned" : "failed",
    detail: input.reason.trim(),
    amount: money(p.net_amount),
  });
  await raise(db, {
    scope: "payout",
    payoutId: input.payoutId,
    code: input.returned ? "payment_returned" : "payment_failed",
    reason: input.reason.trim(),
    actorId: ctx.userId,
  });
  return { ok: true };
}

export async function reversePayout(ctx: Ctx, input: { payoutId: string; reason: string }) {
  const isSuper = await role(ctx, "super_admin");
  const isFinance = await role(ctx, "finance_officer");
  if (!isSuper && !isFinance)
    throw new Error("Only a finance officer or super admin can reverse a settled payment.");
  if ((input.reason ?? "").trim().length < 5)
    throw new Error("Give a reason of at least 5 characters.");
  const db = await admin();
  const p = await payout(db, input.payoutId);
  if (p.status !== "paid") throw new Error("Only a settled payment can be reversed.");
  if (!p.escrow_account_id) throw new Error("This payment has no escrow account.");

  await db.from("pay_escrow_ledger").insert({
    account_id: p.escrow_account_id,
    entry_type: "reversal",
    amount: money(p.net_amount),
    reference: p.reference,
    description: "Payment reversed",
    batch_item_id: p.batch_item_id,
    created_by: ctx.userId,
  });
  const { error } = await db
    .from("pay_student_payouts")
    .update({
      status: "reversed",
      settlement_status: "reversed",
      exception_reason: input.reason.trim(),
    })
    .eq("id", input.payoutId);
  if (error) throw new Error(error.message);
  await logEvent(db, ctx, {
    payoutId: input.payoutId,
    action: "reversed",
    detail: input.reason.trim(),
    amount: money(p.net_amount),
  });
  await raise(db, {
    scope: "payout",
    payoutId: input.payoutId,
    code: "payment_reversed",
    reason: input.reason.trim(),
    actorId: ctx.userId,
  });
  return { ok: true };
}

export async function resolveException(ctx: Ctx, exceptionId: string) {
  await assertOperator(ctx);
  const db = await admin();
  const { error } = await db
    .from("pay_exceptions")
    .update({ resolved_at: new Date().toISOString(), resolved_by: ctx.userId })
    .eq("id", exceptionId);
  if (error) throw new Error(error.message);
  return { ok: true };
}

/* --------------------------- Statements ----------------------------------- */

export type StatementLine = {
  id: string;
  date: string;
  student: string;
  studentNumber: string | null;
  funder: string | null;
  university: string | null;
  category: string;
  periodMonth: string | null;
  gross: number;
  feeRate: number;
  fee: number;
  feePayer: string;
  net: number;
  status: string;
  settlementStatus: string;
  reference: string | null;
  account: string | null;
  history: { at: string; action: string; detail: string | null; by: string | null }[];
};

export type StatementReport = {
  lines: StatementLine[];
  totals: { gross: number; fee: number; net: number; settled: number; unsettled: number };
  escrow: {
    accountId: string;
    accountName: string;
    deposits: number;
    reserved: number;
    settled: number;
    fees: number;
    available: number;
  }[];
  variance: number;
  options: {
    funders: { id: string; name: string }[];
    universities: { id: string; name: string }[];
    accounts: { id: string; name: string }[];
  };
};

export type StatementFilters = {
  from?: string | null;
  to?: string | null;
  accountId?: string | null;
  funderId?: string | null;
  universityId?: string | null;
  studentId?: string | null;
};

function toLine(
  r: {
    id: string;
    created_at: string;
    students: {
      first_name: string | null;
      last_name: string | null;
      student_number: string | null;
    } | null;
    funders: { name: string | null } | null;
    universities: { name: string | null } | null;
    category: string;
    period_month: string | null;
    gross_amount: number;
    fee_rate: number;
    fee_amount: number;
    fee_payer: string | null;
    net_amount: number;
    status: string;
    settlement_status: string;
    reference: string | null;
    pay_escrow_accounts: { name: string | null } | null;
  },
  history: StatementLine["history"],
): StatementLine {
  return {
    id: r.id,
    date: r.created_at,
    student: studentName(r.students),
    studentNumber: r.students?.student_number ?? null,
    funder: r.funders?.name ?? null,
    university: r.universities?.name ?? null,
    category: r.category,
    periodMonth: r.period_month,
    gross: num(r.gross_amount),
    feeRate: num(r.fee_rate),
    fee: num(r.fee_amount),
    feePayer: r.fee_payer ?? "waived",
    net: num(r.net_amount),
    status: r.status,
    settlementStatus: r.settlement_status,
    reference: r.reference,
    account: r.pay_escrow_accounts?.name ?? null,
    history,
  };
}

const SELECT_LINE =
  "*, students(first_name, last_name, student_number), pay_escrow_accounts(name), funders(name), universities(name)";

async function historyFor(db: Ctx["supabase"], payoutIds: string[]) {
  const map = new Map<string, StatementLine["history"]>();
  if (payoutIds.length === 0) return map;
  const { data } = await db
    .from("pay_payout_events")
    .select("payout_id, action, detail, actor_email, created_at")
    .in("payout_id", payoutIds)
    .order("created_at", { ascending: true })
    .limit(5000);
  for (const e of data ?? []) {
    const list = map.get(e.payout_id) ?? [];
    list.push({ at: e.created_at, action: e.action, detail: e.detail, by: e.actor_email });
    map.set(e.payout_id, list);
  }
  return map;
}

function sumTotals(lines: StatementLine[]) {
  return lines.reduce(
    (a, l) => {
      a.gross += l.gross;
      a.fee += l.fee;
      a.net += l.net;
      if (l.settlementStatus === "settled") a.settled += l.net;
      else if (l.status !== "failed" && l.status !== "rejected") a.unsettled += l.net;
      return a;
    },
    { gross: 0, fee: 0, net: 0, settled: 0, unsettled: 0 },
  );
}

export async function loadStatements(ctx: Ctx, input: StatementFilters): Promise<StatementReport> {
  await assertOperator(ctx);
  const db = await admin();

  let q = db
    .from("pay_student_payouts")
    .select(SELECT_LINE)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (input.from) q = q.gte("created_at", `${input.from}T00:00:00Z`);
  if (input.to) q = q.lte("created_at", `${input.to}T23:59:59Z`);
  if (input.accountId) q = q.eq("escrow_account_id", input.accountId);
  if (input.funderId) q = q.eq("funder_id", input.funderId);
  if (input.universityId) q = q.eq("university_id", input.universityId);
  if (input.studentId) q = q.eq("student_id", input.studentId);

  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const history = await historyFor(
    db,
    rows.map((r) => r.id),
  );
  const lines = rows.map((r) => toLine(r, history.get(r.id) ?? []));
  const totals = sumTotals(lines);

  const accountsRes = await db
    .from("pay_escrow_accounts")
    .select("id, name")
    .order("name")
    .limit(200);
  const escrow = [] as StatementReport["escrow"];
  for (const a of accountsRes.data ?? []) {
    if (input.accountId && a.id !== input.accountId) continue;
    const b = await accountBalances(db, a.id);
    escrow.push({
      accountId: a.id,
      accountName: a.name,
      deposits: b.deposits,
      reserved: b.reserved,
      settled: b.settled,
      fees: b.fees,
      available: b.available,
    });
  }

  const [fundersRes, unisRes] = await Promise.all([
    db.from("funders").select("id, name").order("name").limit(300),
    db.from("universities").select("id, name").order("name").limit(300),
  ]);

  const settledInEscrow = escrow.reduce((s, e) => s + e.settled, 0);
  return {
    lines,
    totals,
    escrow,
    variance: Math.round((settledInEscrow - totals.settled) * 100) / 100,
    options: {
      funders: fundersRes.data ?? [],
      universities: unisRes.data ?? [],
      accounts: (accountsRes.data ?? []).map((a) => ({ id: a.id, name: a.name })),
    },
  };
}

/** A student's own proof-of-payment statement. RLS-free path, scoped by ownership. */
export async function loadMyStatement(ctx: Ctx): Promise<{
  lines: StatementLine[];
  totals: { gross: number; fee: number; net: number; settled: number; unsettled: number };
}> {
  const db = await admin();
  const { data: mine } = await db.from("students").select("id").eq("user_id", ctx.userId).limit(20);
  const ids = (mine ?? []).map((s) => s.id);
  if (ids.length === 0)
    return { lines: [], totals: { gross: 0, fee: 0, net: 0, settled: 0, unsettled: 0 } };

  const { data, error } = await db
    .from("pay_student_payouts")
    .select(SELECT_LINE)
    .in("student_id", ids)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const history = await historyFor(
    db,
    rows.map((r) => r.id),
  );
  const lines = rows.map((r) => toLine(r, history.get(r.id) ?? []));
  return { lines, totals: sumTotals(lines) };
}
