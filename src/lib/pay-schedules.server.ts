/**
 * Grow-Link Pay — year schedules and monthly releases.
 *
 * A finance officer schedules a full academic year for a student and a
 * registered merchant (accommodation provider, bookshop, computer supplier,
 * canteen, …). Each month the due line is loaded onto the student's wallet and
 * a payment instruction is raised, with notifications to the student and the
 * merchant.
 */

import type { Database, TablesInsert } from "@/integrations/supabase/types";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

export type MerchantType =
  | "accommodation"
  | "accommodation_provider"
  | "university"
  | "books"
  | "computers"
  | "canteen"
  | "transport"
  | "data"
  | "stationery"
  | "other";

export type ScheduleInput = {
  studentId: string;
  merchantId: string;
  bursaryId: string | null;
  category: string;
  startMonth: string; // YYYY-MM-01
  months: number;
  monthlyAmount: number;
  escrowCondition: string | null;
  autoAuthorize: boolean;
  releaseDay: number; // day of month the instruction is raised
  manualRelease: boolean; // finance releases each month by hand instead of automatically
  notes: string | null;
};

const zar = (n: number) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const addMonths = (iso: string, n: number) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  d.setUTCDate(1);
  return d.toISOString().slice(0, 10);
};

const releaseDate = (monthIso: string, day: number) => {
  const d = new Date(`${monthIso.slice(0, 10)}T00:00:00Z`);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(Math.max(1, day), last));
  return d.toISOString().slice(0, 10);
};

const monthLabel = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-ZA", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

async function requireOperator(ctx: Ctx) {
  const { data, error } = await ctx.supabase.rpc("is_pay_operator");
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Only the bursary finance office can do this.");
}

/* ------------------------------- Merchants -------------------------------- */

export async function saveMerchant(
  ctx: Ctx,
  input: {
    id: string | null;
    name: string;
    merchantType: MerchantType;
    accommodationId: string | null;
    ownerUserId: string | null;
    contactName: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    bankReference: string | null;
    status: string;
  },
) {
  await requireOperator(ctx);
  if (!input.name.trim()) throw new Error("A merchant name is required.");
  const row = {
    name: input.name.trim(),
    merchant_type: input.merchantType,
    accommodation_id: input.accommodationId,
    owner_user_id: input.ownerUserId,
    contact_name: input.contactName,
    contact_email: input.contactEmail,
    contact_phone: input.contactPhone,
    bank_reference: input.bankReference,
    status: input.status,
  };
  const q = input.id
    ? ctx.supabase.from("pay_merchants").update(row).eq("id", input.id).select("id").single()
    : ctx.supabase
        .from("pay_merchants")
        .insert({ ...row, created_by: ctx.userId })
        .select("id")
        .single();
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return { id: data.id as string };
}

/* ------------------------------- Schedules -------------------------------- */

/** Create a full-year (or n-month) schedule with one line per month. */
export async function createSchedule(ctx: Ctx, input: ScheduleInput) {
  await requireOperator(ctx);
  if (!input.studentId) throw new Error("Choose a student.");
  if (!input.merchantId) throw new Error("Choose a registered merchant.");
  if (!(input.monthlyAmount > 0)) throw new Error("Enter a monthly amount greater than zero.");
  if (!(input.months >= 1 && input.months <= 24))
    throw new Error("Choose between 1 and 24 months.");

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

  const start = `${input.startMonth.slice(0, 7)}-01`;
  const total = Number((input.monthlyAmount * input.months).toFixed(2));

  const ins = await ctx.supabase
    .from("pay_schedules")
    .insert({
      wallet_id: wallet.id,
      student_id: input.studentId,
      merchant_id: input.merchantId,
      bursary_id: input.bursaryId,
      category: input.category,
      academic_year: Number(start.slice(0, 4)),
      start_month: start,
      months: input.months,
      monthly_amount: input.monthlyAmount,
      total_amount: total,
      escrow_condition: input.escrowCondition,
      auto_authorize: input.autoAuthorize,
      manual_release: input.manualRelease,
      notes: input.notes,
      created_by: ctx.userId,
    })
    .select("id")
    .single();

  if (ins.error) throw new Error(ins.error.message);

  const items = Array.from({ length: input.months }, (_, i) => {
    const period = addMonths(start, i);
    return {
      schedule_id: ins.data.id,
      period_month: period,
      release_on: releaseDate(period, input.releaseDay || 1),
      amount: input.monthlyAmount,
    };
  });
  const itemsRes = await ctx.supabase.from("pay_schedule_items").insert(items);
  if (itemsRes.error) throw new Error(itemsRes.error.message);

  await ctx.supabase.from("pay_events").insert({
    wallet_id: wallet.id,
    actor_id: ctx.userId,
    action: "schedule_created",
    detail: { scheduleId: ins.data.id, months: input.months, monthly: input.monthlyAmount, total },
  });

  // Tell the student and the merchant the year is scheduled.
  const [{ data: student }, { data: merchant }] = await Promise.all([
    ctx.supabase
      .from("students")
      .select("user_id, first_name, last_name")
      .eq("id", input.studentId)
      .maybeSingle(),
    ctx.supabase
      .from("pay_merchants")
      .select("name, owner_user_id")
      .eq("id", input.merchantId)
      .maybeSingle(),
  ]);
  const notes: TablesInsert<"notifications">[] = [];
  if (student?.user_id) {
    notes.push({
      user_id: student.user_id,
      title: "Payment plan scheduled",
      body: `${input.months} monthly payments of ${zar(input.monthlyAmount)} to ${merchant?.name ?? "your merchant"} start in ${monthLabel(start)}. You approve each month before funds are released.`,
      category: "payment",
      event_type: "pay_schedule_created",
      link: "/portal/pay",
    });
  }
  if (merchant?.owner_user_id) {
    notes.push({
      user_id: merchant.owner_user_id,
      title: "New payment plan registered",
      body: `${student?.first_name ?? "A student"} ${student?.last_name ?? ""} has ${input.months} monthly payments of ${zar(input.monthlyAmount)} scheduled to you from ${monthLabel(start)}.`,
      category: "payment",
      event_type: "pay_schedule_created",
      link: "/admin/growlink-pay",
    });
  }
  if (notes.length) {
    // Notifications are insert-only for the service role; the user-scoped client is denied.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: noteErr } = await supabaseAdmin.from("notifications").insert(notes);
    if (noteErr) console.error("pay schedule notification failed", noteErr.message);
  }

  return { id: ins.data.id as string, total };
}

/** Pause, resume or cancel a schedule. Remaining lines follow the schedule. */
export async function setScheduleStatus(
  ctx: Ctx,
  scheduleId: string,
  status: "active" | "paused" | "cancelled",
) {
  await requireOperator(ctx);
  const { error } = await ctx.supabase
    .from("pay_schedules")
    .update({ status })
    .eq("id", scheduleId);
  if (error) throw new Error(error.message);
  if (status === "cancelled") {
    await ctx.supabase
      .from("pay_schedule_items")
      .update({ status: "skipped", note: "Schedule cancelled" })
      .eq("schedule_id", scheduleId)
      .eq("status", "scheduled");
  }
  await ctx.supabase.from("pay_events").insert({
    actor_id: ctx.userId,
    action: `schedule_${status}`,
    detail: { scheduleId },
  });
  return { ok: true };
}

/** Skip a single month without touching the rest of the year. */
export async function skipScheduleItem(ctx: Ctx, itemId: string, note: string) {
  await requireOperator(ctx);
  const { error } = await ctx.supabase
    .from("pay_schedule_items")
    .update({
      status: "skipped",
      note: note || "Skipped by finance",
      processed_at: new Date().toISOString(),
    })
    .eq("id", itemId)
    .eq("status", "scheduled");
  if (error) throw new Error(error.message);
  return { ok: true };
}

/** Release the due (or a specific) month immediately, as the finance office. */
export async function releaseScheduleMonth(ctx: Ctx, itemId: string) {
  await requireOperator(ctx);
  const result = await processScheduleItems(ctx.supabase, { itemId, actorId: ctx.userId });
  if (result.processed === 0)
    throw new Error(result.errors[0] ?? "This month could not be released.");
  return result;
}

/* --------------------------- The monthly release --------------------------- */

export type ReleaseRunResult = {
  scanned: number;
  processed: number;
  notified: number;
  errors: string[];
};

/**
 * Loads the wallet balance and raises the payment instruction for every
 * schedule line that is due, then notifies the student and the merchant.
 * Runs from the monthly cron, or for one line when finance releases early.
 */
export async function processScheduleItems(
  db: SupabaseClient<Database>,
  opts: { itemId?: string; today?: string; limit?: number; actorId?: string | null } = {},
): Promise<ReleaseRunResult> {
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const errors: string[] = [];
  let processed = 0;
  let notified = 0;

  let query = db
    .from("pay_schedule_items")
    .select("*, pay_schedules(*, pay_merchants(*), students(user_id, first_name, last_name))")
    .eq("status", "scheduled")
    .order("release_on", { ascending: true })
    .limit(opts.limit ?? 200);
  if (opts.itemId) query = query.eq("id", opts.itemId);
  else query = query.lte("release_on", today);

  const { data: items, error } = await query;
  if (error) throw new Error(error.message);
  const rows = items ?? [];

  for (const item of rows) {
    const schedule = item.pay_schedules;
    if (!schedule || schedule.status !== "active") continue;
    // Manual plans are only released when finance releases the month explicitly.
    if (!opts.itemId && schedule.manual_release) continue;

    const merchant = schedule.pay_merchants;
    const student = schedule.students;

    try {
      const alloc = await db
        .from("pay_allocations")
        .insert({
          wallet_id: schedule.wallet_id,
          bursary_id: schedule.bursary_id,
          category: schedule.category,
          period_month: item.period_month,
          amount: item.amount,
          merchant_id: schedule.merchant_id,
          schedule_item_id: item.id,
          notes: `Scheduled payment — ${monthLabel(item.period_month)}`,
          created_by: opts.actorId ?? schedule.created_by ?? null,
        })
        .select("id")
        .single();
      if (alloc.error) throw new Error(alloc.error.message);

      const status = schedule.auto_authorize
        ? schedule.escrow_condition
          ? "held_in_escrow"
          : "authorized"
        : "awaiting_student";

      const auth = await db
        .from("pay_authorizations")
        .insert({
          wallet_id: schedule.wallet_id,
          student_id: schedule.student_id,
          accommodation_id: merchant?.accommodation_id ?? null,
          merchant_id: schedule.merchant_id,
          schedule_item_id: item.id,
          amount: item.amount,
          category: schedule.category,
          period_month: item.period_month,
          escrow_condition: schedule.escrow_condition,
          notes: `Monthly release from the ${schedule.academic_year} payment plan`,
          created_by: opts.actorId ?? schedule.created_by ?? null,
          status,
          authorized_at: status === "awaiting_student" ? null : new Date().toISOString(),
        })
        .select("id, reference")
        .single();
      if (auth.error) throw new Error(auth.error.message);

      const upd = await db
        .from("pay_schedule_items")
        .update({
          status: status === "awaiting_student" ? "released_to_student" : "authorized",
          allocation_id: alloc.data.id,
          authorization_id: auth.data.id,
          processed_at: new Date().toISOString(),
        })
        .eq("id", item.id);
      if (upd.error) throw new Error(upd.error.message);

      await db.from("pay_events").insert({
        authorization_id: auth.data.id,
        wallet_id: schedule.wallet_id,
        actor_id: opts.actorId ?? null,
        action: "schedule_month_released",
        detail: { scheduleId: schedule.id, period: item.period_month, amount: Number(item.amount) },
      });

      // The instruction is raised either way, but the money stays in escrow until the landlord is ready.
      const { landlordPayoutBlockers } = await import("@/lib/landlord-payout.server");
      const blockers = await landlordPayoutBlockers(
        merchant?.accommodation_id ?? null,
        schedule.merchant_id,
      );
      if (blockers.length) {
        await db.from("pay_events").insert({
          authorization_id: auth.data.id,
          wallet_id: schedule.wallet_id,
          actor_id: opts.actorId ?? null,
          action: "landlord_not_ready",
          detail: { blockers: blockers.map((b) => b.code) },
        });
      }

      // Notify the student and the merchant on the channels each chose.
      const { notifyPayEvent } = await import("@/lib/pay-notify.server");
      const studentName =
        `${student?.first_name ?? ""} ${student?.last_name ?? ""}`.trim() || "A student";
      const vars = {
        student_name: studentName,
        merchant_name: merchant?.name ?? schedule.category,
        amount: zar(Number(item.amount)),
        period: monthLabel(item.period_month),
        reference: auth.data.reference as string,
        status: status === "awaiting_student" ? "Awaiting student approval" : "Authorized",
        category: String(schedule.category ?? ""),
      };

      if (student?.user_id) {
        let contact: { email: string | null; phone: string | null } = { email: null, phone: null };
        const prof = await db
          .from("profiles")
          .select("email, phone")
          .eq("id", student.user_id)
          .maybeSingle();
        if (prof.data) contact = prof.data;
        notified += await notifyPayEvent(
          db,
          "pay_schedule_month_due",
          {
            userId: student.user_id,
            name: student?.first_name ?? "there",
            email: contact.email,
            phone: contact.phone,
            link: "/portal/pay",
          },
          vars,
          status === "awaiting_student"
            ? `${zar(Number(item.amount))} for ${vars.merchant_name} is on your wallet. Approve it with your PIN to send the payment instruction.`
            : `${zar(Number(item.amount))} for ${vars.merchant_name} has been authorized on your plan (${auth.data.reference}).`,
        );
      }

      if (merchant?.owner_user_id || merchant?.contact_email || merchant?.contact_phone) {
        notified += await notifyPayEvent(
          db,
          "pay_schedule_month_due",
          {
            userId: merchant?.owner_user_id ?? null,
            name: merchant?.contact_name ?? merchant?.name ?? "there",
            email: merchant?.contact_email ?? null,
            phone: merchant?.contact_phone ?? null,
            link: "/admin/growlink-pay",
          },
          vars,
        );
      }
      processed += 1;
    } catch (err) {
      errors.push(`${item.id}: ${err instanceof Error ? err.message : "failed"}`);
    }
  }

  return { scanned: rows.length, processed, notified, errors };
}
