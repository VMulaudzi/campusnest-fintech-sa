/**
 * Grow-Link Pay — funder-directed releases and QR checkout confirmation.
 *
 * Funder direction: a funder who funds the student (or the bursary finance
 * office) may authorize a payment on the student's behalf when the student has
 * gone absent or refuses to pay for a service already received. Every direction
 * is recorded with a reason and notified to the student.
 *
 * QR checkout: a student turns an authorized payment into a short-lived QR
 * code. The merchant scans it at checkout and confirms the authorization.
 */
import { randomBytes } from "crypto";
import type { Database, TablesInsert } from "@/integrations/supabase/types";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

const zar = (n: number) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function loadAuthorization(db: SupabaseClient<Database>, authorizationId: string) {
  const { data, error } = await db
    .from("pay_authorizations")
    .select(
      "*, pay_merchants(name, owner_user_id, contact_email), students(user_id, first_name, last_name)",
    )
    .eq("id", authorizationId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Payment instruction not found.");
  return data;
}

/** Funder (or finance) authorizes a payment in place of the student. */
export async function directRelease(ctx: Ctx, input: { authorizationId: string; reason: string }) {
  const reason = input.reason.trim();
  if (reason.length < 10) throw new Error("Give a written reason of at least 10 characters.");

  const db = await admin();
  const auth = await loadAuthorization(db, input.authorizationId);

  const { data: allowed, error: permErr } = await ctx.supabase.rpc("can_direct_student_funds", {
    _student_id: auth.student_id,
  });
  if (permErr) throw new Error(permErr.message);
  if (!allowed)
    throw new Error(
      "Only this student's funder or the bursary finance office can direct this payment.",
    );

  if (!["awaiting_student", "held_in_escrow"].includes(auth.status)) {
    throw new Error(
      auth.status === "authorized"
        ? "This payment is already authorized and ready to release."
        : "This payment can no longer be directed.",
    );
  }

  // A funder direction may only proceed against an approved escrow account.
  const { assertEscrowApproved, funderForStudent } = await import("@/lib/escrow-guard.server");
  const escrow = await assertEscrowApproved(db, {
    accommodationId: auth.accommodation_id,
    funderId: await funderForStudent(db, auth.student_id),
    what: "This funder-directed payment",
  });

  // Per-escrow payout rules: agent (and optionally finance) must sign off.
  const { assertPayoutCleared } = await import("@/lib/payout-approvals.server");
  await assertPayoutCleared(db, escrow, {
    authorizationId: auth.id,
    studentId: auth.student_id,
    amount: Number(auth.amount),
    purpose: `Funder-directed ${auth.reference ?? ""}`.trim(),
    actorId: ctx.userId,
    what: "This funder-directed payment",
  });

  const now = new Date().toISOString();
  const upd = await db
    .from("pay_authorizations")
    .update({
      status: "authorized",
      authorized_at: now,
      otp_code: null,
      funder_directed: true,
      funder_direction_reason: reason,
      funder_directed_by: ctx.userId,
      funder_directed_at: now,
      escrow_met_at: auth.escrow_condition ? now : auth.escrow_met_at,
    })
    .eq("id", auth.id)
    .select("id, reference, status")
    .single();
  if (upd.error) throw new Error(upd.error.message);

  await db.from("pay_events").insert({
    authorization_id: auth.id,
    wallet_id: auth.wallet_id,
    actor_id: ctx.userId,
    action: "funder_directed_release",
    detail: {
      amount: Number(auth.amount),
      reason,
      escrowAccount: escrow.name,
      escrowAccountId: escrow.id,
    },
  });

  const notes: TablesInsert<"notifications">[] = [];
  if (auth.students?.user_id) {
    notes.push({
      user_id: auth.students.user_id,
      title: "Payment authorized by your funder",
      body: `${zar(Number(auth.amount))} (${upd.data.reference}) has been authorized on your behalf by your funder. Reason: ${reason}`,
      category: "payment",
      event_type: "pay_funder_directed",
      link: "/portal/pay",
    });
  }
  if (auth.pay_merchants?.owner_user_id) {
    notes.push({
      user_id: auth.pay_merchants.owner_user_id,
      title: "Payment authorized",
      body: `${zar(Number(auth.amount))} (${upd.data.reference}) has been authorized and is awaiting release.`,
      category: "payment",
      event_type: "pay_funder_directed",
      link: "/admin/growlink-pay",
    });
  }
  if (notes.length) await db.from("notifications").insert(notes);

  return upd.data as { id: string; reference: string; status: string };
}

/* --------------------------------- QR flow -------------------------------- */

export type QrRequest = {
  token: string;
  expiresAt: string;
  reference: string;
  amount: number;
  category: string;
  status: string;
  merchantName: string | null;
  studentName: string;
  periodMonth: string | null;
  confirmedAt: string | null;
};

/** Student turns their payment into a QR code the merchant can scan. */
export async function issueQrCode(ctx: Ctx, authorizationId: string): Promise<QrRequest> {
  const db = await admin();
  const auth = await loadAuthorization(db, authorizationId);
  if (!auth.reference) throw new Error("This payment does not have a reference.");

  const { data: student, error: sErr } = await ctx.supabase
    .from("students")
    .select("id")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (sErr) throw new Error(sErr.message);

  let permitted = student?.id === auth.student_id;
  if (!permitted) {
    const { data: operator, error } = await ctx.supabase.rpc("is_pay_operator");
    if (error) throw new Error(error.message);
    permitted = operator === true;
  }
  if (!permitted) throw new Error("Only the student can create this payment QR code.");

  if (!["awaiting_student", "authorized", "held_in_escrow"].includes(auth.status)) {
    throw new Error("A QR code can only be created for an open payment request.");
  }

  const token = randomBytes(18).toString("base64url");
  const expiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();
  const upd = await db
    .from("pay_authorizations")
    .update({ qr_token: token, qr_expires_at: expiresAt })
    .eq("id", auth.id);
  if (upd.error) throw new Error(upd.error.message);

  await db.from("pay_events").insert({
    authorization_id: auth.id,
    wallet_id: auth.wallet_id,
    actor_id: ctx.userId,
    action: "qr_issued",
    detail: { expiresAt },
  });

  return {
    token,
    expiresAt,
    reference: auth.reference,
    amount: Number(auth.amount),
    category: auth.category,
    status: auth.status,
    merchantName: auth.pay_merchants?.name ?? null,
    studentName: `${auth.students?.first_name ?? ""} ${auth.students?.last_name ?? ""}`.trim(),
    periodMonth: auth.period_month,
    confirmedAt: auth.merchant_confirmed_at ?? null,
  };
}

async function loadByToken(db: SupabaseClient<Database>, token: string) {
  const { data, error } = await db
    .from("pay_authorizations")
    .select(
      "*, pay_merchants(name, owner_user_id), accommodations(name, owner_user_id), students(user_id, first_name, last_name)",
    )
    .eq("qr_token", token)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("This payment code is not valid.");
  if (!data.qr_expires_at || new Date(data.qr_expires_at) < new Date()) {
    throw new Error("This payment code has expired. Ask the student to generate a new one.");
  }
  if (!data.reference) throw new Error("This payment does not have a reference.");
  return data;
}

async function assertMerchantSide(ctx: Ctx, auth: Awaited<ReturnType<typeof loadByToken>>) {
  if (auth.pay_merchants?.owner_user_id === ctx.userId) return;
  if (auth.accommodations?.owner_user_id === ctx.userId) return;
  const { data: operator, error } = await ctx.supabase.rpc("is_pay_operator");
  if (error) throw new Error(error.message);
  if (operator === true) return;
  throw new Error("Only the merchant on this payment can confirm it.");
}

/** Merchant scans the code and reads the payment being presented. */
export async function readQrRequest(ctx: Ctx, token: string): Promise<QrRequest> {
  const db = await admin();
  const auth = await loadByToken(db, token);
  await assertMerchantSide(ctx, auth);
  const expiresAt = auth.qr_expires_at;
  if (!expiresAt)
    throw new Error("This payment code has expired. Ask the student to generate a new one.");
  const reference = auth.reference;
  if (!reference) throw new Error("This payment does not have a reference.");
  return {
    token,
    expiresAt,
    reference,
    amount: Number(auth.amount),
    category: auth.category,
    status: auth.status,
    merchantName: auth.pay_merchants?.name ?? auth.accommodations?.name ?? null,
    studentName: `${auth.students?.first_name ?? ""} ${auth.students?.last_name ?? ""}`.trim(),
    periodMonth: auth.period_month,
    confirmedAt: auth.merchant_confirmed_at ?? null,
  };
}

/** Merchant confirms the authorization at checkout. */
export async function confirmQrRequest(ctx: Ctx, token: string) {
  const db = await admin();
  const auth = await loadByToken(db, token);
  await assertMerchantSide(ctx, auth);
  if (auth.merchant_confirmed_at)
    throw new Error("This payment has already been confirmed at checkout.");
  if (auth.status === "awaiting_student") {
    throw new Error(
      "The student has not approved this payment yet. Ask them to approve it with their PIN.",
    );
  }
  if (!["authorized", "held_in_escrow", "released"].includes(auth.status)) {
    throw new Error("This payment is no longer open.");
  }

  const now = new Date().toISOString();
  const upd = await db
    .from("pay_authorizations")
    .update({ merchant_confirmed_at: now, merchant_confirmed_by: ctx.userId, qr_token: null })
    .eq("id", auth.id)
    .select("id, reference")
    .single();
  if (upd.error) throw new Error(upd.error.message);

  await db.from("pay_events").insert({
    authorization_id: auth.id,
    wallet_id: auth.wallet_id,
    actor_id: ctx.userId,
    action: "merchant_confirmed",
    detail: { amount: Number(auth.amount) },
  });

  if (auth.students?.user_id) {
    await db.from("notifications").insert({
      user_id: auth.students.user_id,
      title: "Merchant confirmed your payment",
      body: `${auth.pay_merchants?.name ?? "The merchant"} confirmed ${zar(Number(auth.amount))} (${upd.data.reference}) at checkout.`,
      category: "payment",
      event_type: "pay_merchant_confirmed",
      link: "/portal/pay",
    });
  }

  return { ok: true, reference: upd.data.reference as string };
}
