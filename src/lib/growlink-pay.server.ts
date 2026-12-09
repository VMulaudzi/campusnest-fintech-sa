/**
 * Grow-Link Pay — server-only helpers for the student payment-authorization wallet.
 *
 * The wallet never holds spendable cash. It holds an accommodation (or other
 * allowance) balance loaded by the university/funder. The student authorizes a
 * payment to a registered accommodation merchant, which produces a payment
 * instruction the university then releases.
 */
import { randomBytes, randomInt } from "crypto";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { hashPayOtp, hashPayPin, verifyPayOtp, verifyPayPin } from "@/lib/pay-auth-crypto.server";

type Ctx = AuthenticatedSessionContext;

export type PayCategory =
  | "accommodation"
  | "meals"
  | "transport"
  | "books"
  | "data"
  | "stipend"
  | "emergency";

export type WalletSummary = {
  walletId: string;
  studentId: string;
  studentName: string;
  status: string;
  hasPin: boolean;
  monthlyLimit: number;
  balances: Record<string, number>;
  authorizedThisMonth: number;
};

async function consumePayAuthAttempt(ctx: Ctx, bucket: string, maxAttempts: number): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("consume_pay_authorization_attempt", {
    _actor_user_id: ctx.userId,
    _bucket: bucket,
    _max_attempts: maxAttempts,
    _window_seconds: 900,
  });
  if (error) {
    console.error("[Grow-Link Pay] Could not enforce authorization attempt limit.", error);
    throw new Error("Payment verification is temporarily unavailable. Please try again later.");
  }
  if (!data) throw new Error("Too many payment verification attempts. Please wait 15 minutes.");
}

function paymentOtpSecret(): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Payment OTP signing secret is not configured.");
  return secret;
}

async function requireStudent(ctx: Ctx) {
  const { data, error } = await ctx.supabase
    .from("students")
    .select("id, first_name, last_name")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("No student record is linked to this account yet.");
  return data;
}

async function logEvent(
  ctx: Ctx,
  row: {
    authorizationId?: string | null;
    walletId?: string | null;
    action: string;
    detail?: Json;
  },
) {
  await ctx.supabase.from("pay_events").insert({
    authorization_id: row.authorizationId ?? null,
    wallet_id: row.walletId ?? null,
    actor_id: ctx.userId,
    action: row.action,
    detail: row.detail ?? {},
  });
}

/** Fetch (or create) the signed-in student's wallet and its per-category balances. */
export async function loadWallet(ctx: Ctx): Promise<WalletSummary> {
  const student = await requireStudent(ctx);

  const { data: walletData, error } = await ctx.supabase
    .from("pay_wallets")
    .select("*")
    .eq("student_id", student.id)
    .maybeSingle();
  let wallet = walletData;
  if (error) throw new Error(error.message);

  if (!wallet) {
    const created = await ctx.supabase
      .from("pay_wallets")
      .insert({ student_id: student.id })
      .select("*")
      .single();
    if (created.error) throw new Error(created.error.message);
    wallet = created.data;
  }

  const [{ data: allocations }, { data: auths }] = await Promise.all([
    ctx.supabase
      .from("pay_allocations")
      .select("category, amount, status")
      .eq("wallet_id", wallet.id),
    ctx.supabase
      .from("pay_authorizations")
      .select("category, amount, status, created_at")
      .eq("wallet_id", wallet.id),
  ]);

  const balances: Record<string, number> = {};
  for (const row of allocations ?? []) {
    if (row.status !== "available") continue;
    balances[row.category] = (balances[row.category] ?? 0) + Number(row.amount);
  }
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  let authorizedThisMonth = 0;
  for (const row of auths ?? []) {
    if (!["authorized", "held_in_escrow", "released"].includes(row.status)) continue;
    balances[row.category] = (balances[row.category] ?? 0) - Number(row.amount);
    if (new Date(row.created_at) >= monthStart) authorizedThisMonth += Number(row.amount);
  }

  return {
    walletId: wallet.id,
    studentId: student.id,
    studentName: `${student.first_name} ${student.last_name}`.trim(),
    status: wallet.status,
    hasPin: !!wallet.pin_hash,
    monthlyLimit: Number(wallet.monthly_limit),
    balances,
    authorizedThisMonth,
  };
}

/** Staff set or replace a student's wallet PIN. Students cannot change it themselves. */
export async function setWalletPin(ctx: Ctx, input: { studentId: string; pin: string }) {
  await requirePayStaff(ctx);
  if (!/^\d{4,6}$/.test(input.pin)) throw new Error("The PIN must be 4 to 6 digits.");

  const { data: walletData, error } = await ctx.supabase
    .from("pay_wallets")
    .select("id")
    .eq("student_id", input.studentId)
    .maybeSingle();
  let wallet = walletData;
  if (error) throw new Error(error.message);
  if (!wallet) {
    const created = await ctx.supabase
      .from("pay_wallets")
      .insert({ student_id: input.studentId })
      .select("id")
      .single();
    if (created.error) throw new Error(created.error.message);
    wallet = created.data;
  }

  const salt = randomBytes(12).toString("hex");
  const upd = await ctx.supabase
    .from("pay_wallets")
    .update({ pin_salt: salt, pin_hash: await hashPayPin(input.pin, salt) })
    .eq("id", wallet.id);
  if (upd.error) throw new Error(upd.error.message);
  await logEvent(ctx, {
    walletId: wallet.id,
    action: "pin_set_by_staff",
    detail: { studentId: input.studentId },
  });
  return { ok: true };
}

/** Staff set the monthly spending limit on a student's wallet. */
export async function setWalletMonthlyLimit(
  ctx: Ctx,
  input: { studentId: string; monthlyLimit: number },
) {
  await requirePayStaff(ctx);
  if (!(input.monthlyLimit >= 0)) throw new Error("Enter a spending limit of zero or more.");

  const { data: walletData, error } = await ctx.supabase
    .from("pay_wallets")
    .select("id")
    .eq("student_id", input.studentId)
    .maybeSingle();
  let wallet = walletData;
  if (error) throw new Error(error.message);
  if (!wallet) {
    const created = await ctx.supabase
      .from("pay_wallets")
      .insert({ student_id: input.studentId })
      .select("id")
      .single();
    if (created.error) throw new Error(created.error.message);
    wallet = created.data;
  }

  const upd = await ctx.supabase
    .from("pay_wallets")
    .update({ monthly_limit: input.monthlyLimit })
    .eq("id", wallet.id);
  if (upd.error) throw new Error(upd.error.message);
  await logEvent(ctx, {
    walletId: wallet.id,
    action: "monthly_limit_set",
    detail: { studentId: input.studentId, monthlyLimit: input.monthlyLimit },
  });
  return { ok: true };
}

/** Only Grow-Link Pay staff may change wallet controls. */
async function requirePayStaff(ctx: Ctx) {
  const { data, error } = await ctx.supabase.rpc("is_pay_operator");
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Only the bursary finance office can change wallet controls.");
}

/** Student raises a payment request against their own balance. */
export async function createAuthorization(
  ctx: Ctx,
  input: {
    accommodationId: string | null;
    invoiceId: string | null;
    amount: number;
    category: PayCategory;
    periodMonth: string | null;
    escrowCondition: string | null;
    notes: string | null;
  },
) {
  const wallet = await loadWallet(ctx);
  if (wallet.status !== "active")
    throw new Error("This wallet is not active. Contact your bursary office.");
  if (!(input.amount > 0)) throw new Error("Enter an amount greater than zero.");

  const available = wallet.balances[input.category] ?? 0;
  if (input.amount > available) {
    throw new Error(`Only R${available.toFixed(2)} is available for ${input.category}.`);
  }
  if (wallet.authorizedThisMonth + input.amount > wallet.monthlyLimit) {
    throw new Error("This payment would exceed your monthly payment limit.");
  }

  const { data, error } = await ctx.supabase
    .from("pay_authorizations")
    .insert({
      wallet_id: wallet.walletId,
      student_id: wallet.studentId,
      accommodation_id: input.accommodationId,
      invoice_id: input.invoiceId,
      amount: input.amount,
      category: input.category,
      period_month: input.periodMonth,
      escrow_condition: input.escrowCondition,
      notes: input.notes,
      created_by: ctx.userId,
      status: "awaiting_student",
    })
    .select("id, reference")
    .single();
  if (error) throw new Error(error.message);

  await logEvent(ctx, {
    authorizationId: data.id,
    walletId: wallet.walletId,
    action: "authorization_created",
    detail: { amount: input.amount, category: input.category },
  });
  return data as { id: string; reference: string };
}

/** Issue a one-time code the student must enter to approve the payment. */
export async function issueOneTimeCode(ctx: Ctx, authorizationId: string) {
  const wallet = await loadWallet(ctx);
  const { data: authorization, error: authorizationError } = await ctx.supabase
    .from("pay_authorizations")
    .select("id")
    .eq("id", authorizationId)
    .eq("wallet_id", wallet.walletId)
    .eq("status", "awaiting_student")
    .maybeSingle();
  if (authorizationError) throw new Error(authorizationError.message);
  if (!authorization) throw new Error("This payment is not waiting for your approval.");

  await consumePayAuthAttempt(ctx, `otp-request-wallet:${wallet.walletId}`, 3);
  await consumePayAuthAttempt(ctx, `otp-request-authorization:${authorizationId}`, 3);

  const code = String(randomInt(100000, 999999));
  const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("pay_authorization_otp_codes").upsert(
    {
      authorization_id: authorization.id,
      code_hash: hashPayOtp(authorization.id, code, paymentOtpSecret()),
      expires_at: expires,
    },
    { onConflict: "authorization_id" },
  );
  if (error) throw new Error(error.message);
  await logEvent(ctx, { authorizationId, walletId: wallet.walletId, action: "otp_issued" });
  // Delivered in-app for now; SMS/e-mail delivery reuses the notification service.
  return { code, expiresAt: expires };
}

/** Student approves the payment with their PIN and one-time code. */
export async function approveAuthorization(
  ctx: Ctx,
  input: { authorizationId: string; pin: string; code: string },
) {
  const student = await requireStudent(ctx);
  const { data: wallet, error: wErr } = await ctx.supabase
    .from("pay_wallets")
    .select("id, pin_hash, pin_salt")
    .eq("student_id", student.id)
    .maybeSingle();
  if (wErr) throw new Error(wErr.message);
  if (!wallet) throw new Error("No wallet found.");
  if (!wallet.pin_hash || !wallet.pin_salt) throw new Error("Set your payment PIN first.");

  const { data: auth, error } = await ctx.supabase
    .from("pay_authorizations")
    .select("id, reference, status, escrow_condition, amount")
    .eq("id", input.authorizationId)
    .eq("wallet_id", wallet.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!auth) throw new Error("Payment request not found.");
  if (auth.status !== "awaiting_student")
    throw new Error("This payment has already been actioned.");

  await consumePayAuthAttempt(ctx, `approval-wallet:${wallet.id}`, 5);
  await consumePayAuthAttempt(ctx, `approval-authorization:${auth.id}`, 5);

  if (!/^\d{4,6}$/.test(input.pin) || !/^\d{6}$/.test(input.code)) {
    await logEvent(ctx, {
      authorizationId: auth.id,
      walletId: wallet.id,
      action: "approval_credentials_failed",
    });
    throw new Error("The PIN or one-time code is incorrect.");
  }

  const pinCheck = await verifyPayPin(input.pin, wallet.pin_salt, wallet.pin_hash);
  if (!pinCheck.valid) {
    await logEvent(ctx, {
      authorizationId: auth.id,
      walletId: wallet.id,
      action: "pin_failed",
    });
    throw new Error("The PIN or one-time code is incorrect.");
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (pinCheck.needsRehash) {
    const { error: pinUpdateError } = await supabaseAdmin
      .from("pay_wallets")
      .update({ pin_hash: await hashPayPin(input.pin, wallet.pin_salt) })
      .eq("id", wallet.id)
      .eq("pin_hash", wallet.pin_hash);
    if (pinUpdateError) throw new Error(pinUpdateError.message);
  }

  const { data: otp, error: otpError } = await supabaseAdmin
    .from("pay_authorization_otp_codes")
    .select("code_hash, expires_at")
    .eq("authorization_id", auth.id)
    .maybeSingle();
  if (otpError) throw new Error(otpError.message);
  if (!otp) throw new Error("The PIN or one-time code is incorrect.");
  if (new Date(otp.expires_at) < new Date()) {
    const { error: deleteError } = await supabaseAdmin
      .from("pay_authorization_otp_codes")
      .delete()
      .eq("authorization_id", auth.id);
    if (deleteError) throw new Error(deleteError.message);
    throw new Error("That one-time code has expired. Request a new one.");
  }
  if (!verifyPayOtp(auth.id, input.code, otp.code_hash, paymentOtpSecret())) {
    await logEvent(ctx, {
      authorizationId: auth.id,
      walletId: wallet.id,
      action: "otp_failed",
    });
    throw new Error("The PIN or one-time code is incorrect.");
  }

  const nextStatus = auth.escrow_condition ? "held_in_escrow" : "authorized";
  const upd = await supabaseAdmin
    .from("pay_authorizations")
    .update({
      status: nextStatus,
      authorized_at: new Date().toISOString(),
    })
    .eq("id", auth.id)
    .eq("status", "awaiting_student")
    .select("id, reference, status")
    .single();
  if (upd.error) throw new Error(upd.error.message);
  const { error: deleteOtpError } = await supabaseAdmin
    .from("pay_authorization_otp_codes")
    .delete()
    .eq("authorization_id", auth.id);
  if (deleteOtpError) throw new Error(deleteOtpError.message);

  await logEvent(ctx, {
    authorizationId: auth.id,
    walletId: wallet.id,
    action: nextStatus === "held_in_escrow" ? "authorized_escrow" : "authorized",
    detail: { amount: Number(auth.amount) },
  });
  return upd.data as { id: string; reference: string; status: string };
}

/** Student cancels their own request before it is released. */
export async function cancelAuthorization(ctx: Ctx, authorizationId: string, reason: string) {
  const wallet = await loadWallet(ctx);
  const { error } = await ctx.supabase
    .from("pay_authorizations")
    .update({ status: "cancelled", rejected_reason: reason })
    .eq("id", authorizationId)
    .eq("wallet_id", wallet.walletId)
    .in("status", ["awaiting_student", "authorized", "held_in_escrow"]);
  if (error) throw new Error(error.message);
  await logEvent(ctx, {
    authorizationId,
    walletId: wallet.walletId,
    action: "cancelled",
    detail: { reason },
  });
  return { ok: true };
}

/* ------------------------------- Operator side ------------------------------ */

async function requireOperator(ctx: Ctx) {
  const { data, error } = await ctx.supabase.rpc("is_pay_operator");
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Only the bursary finance office can do this.");
}

/** Load an accommodation (or other) balance onto a student's wallet. */
export async function loadAllocation(
  ctx: Ctx,
  input: {
    studentId: string;
    bursaryId: string | null;
    category: PayCategory;
    periodMonth: string;
    amount: number;
    notes: string | null;
  },
) {
  await requireOperator(ctx);
  if (!(input.amount > 0)) throw new Error("Enter an amount greater than zero.");

  const { data: walletData, error } = await ctx.supabase
    .from("pay_wallets")
    .select("id")
    .eq("student_id", input.studentId)
    .maybeSingle();
  let wallet = walletData;
  if (error) throw new Error(error.message);
  if (!wallet) {
    const created = await ctx.supabase
      .from("pay_wallets")
      .insert({ student_id: input.studentId })
      .select("id")
      .single();
    if (created.error) throw new Error(created.error.message);
    wallet = created.data;
  }

  const ins = await ctx.supabase
    .from("pay_allocations")
    .insert({
      wallet_id: wallet.id,
      bursary_id: input.bursaryId,
      category: input.category,
      period_month: input.periodMonth,
      amount: input.amount,
      notes: input.notes,
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (ins.error) throw new Error(ins.error.message);

  await logEvent(ctx, {
    walletId: wallet.id,
    action: "allocation_loaded",
    detail: { amount: input.amount, category: input.category, period: input.periodMonth },
  });
  return { ok: true, walletId: wallet.id as string };
}

/** Mark an escrow condition (proof of occupancy, university sign-off) as met. */
export async function markEscrowMet(ctx: Ctx, authorizationId: string) {
  await requireOperator(ctx);
  const { error } = await ctx.supabase
    .from("pay_authorizations")
    .update({ escrow_met_at: new Date().toISOString(), status: "authorized" })
    .eq("id", authorizationId)
    .eq("status", "held_in_escrow");
  if (error) throw new Error(error.message);
  await logEvent(ctx, { authorizationId, action: "escrow_condition_met" });
  return { ok: true };
}

/** University finance releases the funds to the merchant and issues the receipt. */
export async function releasePayment(ctx: Ctx, authorizationId: string, reference: string) {
  await requireOperator(ctx);
  const { data: auth, error } = await ctx.supabase
    .from("pay_authorizations")
    .select("*")
    .eq("id", authorizationId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!auth) throw new Error("Payment authorization not found.");
  if (auth.status !== "authorized") {
    throw new Error(
      auth.status === "held_in_escrow"
        ? "The escrow condition has not been confirmed yet."
        : "Only student-authorized payments can be released.",
    );
  }

  // The landlord must be verified, paid into a verified bank account and running an
  // accredited residence — for monthly, full-year and funder-directed payments alike.
  const { assertLandlordReady } = await import("@/lib/landlord-payout.server");
  await assertLandlordReady(auth.accommodation_id, auth.merchant_id, "This payment");

  // Funds may only leave once an escrow agent has approved the covering account.
  const { assertEscrowApproved, funderForStudent } = await import("@/lib/escrow-guard.server");
  const escrow = await assertEscrowApproved(ctx.supabase, {
    accommodationId: auth.accommodation_id,
    funderId: await funderForStudent(ctx.supabase, auth.student_id),
    what: "This payment",
  });

  // Per-escrow payout rules: agent (and optionally finance) must sign off.
  const { assertPayoutCleared } = await import("@/lib/payout-approvals.server");
  await assertPayoutCleared(ctx.supabase, escrow, {
    authorizationId: auth.id,
    studentId: auth.student_id,
    amount: Number(auth.amount),
    purpose: `Release ${auth.reference ?? ""}`.trim(),
    actorId: ctx.userId,
    what: "This payment",
  });

  const upd = await ctx.supabase
    .from("pay_authorizations")
    .update({
      status: "released",
      released_at: new Date().toISOString(),
      released_by: ctx.userId,
      release_reference: reference || null,
    })
    .eq("id", authorizationId)
    .select("id, reference")
    .single();
  if (upd.error) throw new Error(upd.error.message);

  await logEvent(ctx, {
    authorizationId,
    walletId: auth.wallet_id,
    action: "released",
    detail: {
      amount: Number(auth.amount),
      reference,
      escrowAccount: escrow.name,
      escrowAccountId: escrow.id,
    },
  });

  // Close off the scheduled month, if this payment came from a payment plan.
  if (auth.schedule_item_id) {
    await ctx.supabase
      .from("pay_schedule_items")
      .update({ status: "released", processed_at: new Date().toISOString() })
      .eq("id", auth.schedule_item_id);
  }

  // Notify the student and the merchant (accommodation provider, bookshop, canteen, …).
  // Looked up with the service role: a finance officer may not be allowed to read the student's record,
  // but the student must still hear that their payment went out.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: student } = await supabaseAdmin
    .from("students")
    .select("user_id")
    .eq("id", auth.student_id)
    .maybeSingle();
  const recipients: string[] = [];
  if (student?.user_id) recipients.push(student.user_id);
  if (auth.merchant_id) {
    const { data: merchant } = await supabaseAdmin
      .from("pay_merchants")
      .select("owner_user_id")
      .eq("id", auth.merchant_id)
      .maybeSingle();
    if (merchant?.owner_user_id) recipients.push(merchant.owner_user_id);
  }
  if (auth.accommodation_id) {
    const { data: acc } = await supabaseAdmin
      .from("accommodations")
      .select("owner_user_id")
      .eq("id", auth.accommodation_id)
      .maybeSingle();
    if (acc?.owner_user_id) recipients.push(acc.owner_user_id);
  }

  if (recipients.length) {
    // Notifications are insert-only for the service role; the user-scoped client is denied.
    const { error: noteErr } = await supabaseAdmin.from("notifications").insert(
      Array.from(new Set(recipients)).map((uid) => ({
        user_id: uid,
        title: "Grow-Link Pay: payment released",
        body: `Payment ${upd.data.reference} of R${Number(auth.amount).toFixed(2)} has been released.`,
        category: "payment",
        event_type: "pay_payment_released",
        link: "/portal/pay",
      })),
    );
    if (noteErr) console.error("pay release notification failed", noteErr.message);
  }
  return upd.data;
}

/** Finance rejects a payment instruction with a reason. */
export async function rejectPayment(ctx: Ctx, authorizationId: string, reason: string) {
  await requireOperator(ctx);
  if (!reason.trim()) throw new Error("A reason is required.");
  const { error } = await ctx.supabase
    .from("pay_authorizations")
    .update({ status: "rejected", rejected_reason: reason })
    .eq("id", authorizationId)
    .in("status", ["awaiting_student", "authorized", "held_in_escrow"]);
  if (error) throw new Error(error.message);
  await logEvent(ctx, { authorizationId, action: "rejected", detail: { reason } });
  return { ok: true };
}
