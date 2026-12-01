import { createServerFn } from "@tanstack/react-start";
import { escapeHtml } from "@/lib/html-escape";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { sendSesEmail } from "@/server/email/ses.server";
import {
  validateCreateReseller,
  validateResellerReferral,
  type CreateResellerInput,
  type ResellerReferralInput,
} from "@/lib/reseller";

export type { CreateResellerInput, ResellerReferralInput };

type Ctx = {
  supabase: {
    rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown }>;
  };
  userId: string;
};

function siteUrl(): string {
  return (
    process.env['APP_BASE_URL'] ||
    process.env['PUBLIC_SITE_URL'] ||
    "https://campusnest-fintech-sa.lovable.app"
  ).replace(/\/$/, "");
}

/** Best-effort branded email. Never throws — a failed email must not undo the action. */
async function sendMail(args: { to: string; subject: string; html: string }): Promise<boolean> {
  try {
    await sendSesEmail({ to: [args.to], subject: args.subject, text: "", html: args.html });
    return true;
  } catch {
    return false;
  }
}

async function assertAdmin(context: Ctx) {
  const { supabase, userId } = context;
  const { data: isSuper } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "super_admin",
  });
  if (isSuper === true) return;
  const { data: isManager } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "manager",
  });
  if (isManager !== true) throw new Error("Only Grow-Link administrators can manage resellers.");
}

/** Resolve the caller's active reseller record, or fail. */
async function requireReseller(context: Ctx): Promise<string> {
  const { data } = await context.supabase.rpc("current_reseller_id");
  if (typeof data === "string" && data) return data;
  throw new Error("Your account is not set up as an active reseller.");
}

/**
 * Admin creates a reseller account: makes (or links) the login, grants the
 * reseller role and stores their commission share.
 */
export const createReseller = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validateCreateReseller)
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as Ctx);
    const email = data.email.trim().toLowerCase();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let userId: string | null = null;
    let invited = false;

    const created = await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${siteUrl()}/auth`,
      data: { full_name: data.fullName, role_requested: "reseller" },
    });
    if (created.error) {
      // Existing account: link it instead. We never set a password here.
      const { data: list } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
      const match = list?.users?.find((u) => (u.email ?? "").toLowerCase() === email);
      if (!match) throw new Error(created.error.message || "Could not create the reseller login.");
      userId = match.id;
    } else {
      userId = created.data.user?.id ?? null;
      invited = true;
    }
    if (!userId) throw new Error("Could not create the reseller login.");

    await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: userId, role: "reseller" }, { onConflict: "user_id,role" });

    const { data: row, error } = await supabaseAdmin
      .from("resellers")
      .upsert(
        {
          user_id: userId,
          full_name: data.fullName,
          email,
          phone: data.phone ?? null,
          company: data.company ?? null,
          commission_rate: data.commissionRate ?? 0.5,
          code: data.code ?? null,
          status: "active",
        },
        { onConflict: "user_id" },
      )
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    const emailed = await sendMail({
      to: email,
      subject: "You're now a Grow-Link reseller",
      html: `<p>Hi ${escapeHtml(data.fullName)},</p>
        <p>Your Grow-Link reseller account is ready. You earn:</p>
        <ul>
          <li><strong>50%</strong> of the R500 self-assessment fee for residences you signed up</li>
          <li><strong>50%</strong> of the R200 placement fee for every student you allocate, at any residence</li>
          <li><strong>40%</strong> of the R700 monthly management subscription for residences you signed up</li>
        </ul>
        <p><a href="${siteUrl()}/auth">Sign in to your reseller portal</a></p>`,
    });

    return { id: row.id as string, userId, invited, emailed };
  });

/**
 * A reseller registers a new accommodation provider they have signed up. This
 * creates the referral (which drives their commission) and a provider
 * application for the Grow-Link team to review, and emails the provider an
 * invitation to complete their sign-up.
 */
export const resellerSignUpProvider = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validateResellerReferral)
  .handler(async ({ data, context }) => {
    const resellerId = await requireReseller(context as unknown as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = data.contactEmail.trim().toLowerCase();

    const { data: app, error: appError } = await supabaseAdmin
      .from("provider_applications")
      .insert({
        company_name: data.companyName,
        property_name: data.propertyName,
        contact_person: data.contactPerson ?? null,
        contact_email: email,
        contact_phone: data.contactPhone ?? null,
        city: data.city ?? null,
        province: data.province ?? null,
        total_rooms: data.totalRooms ?? null,
        notes: data.notes ?? null,
        status: "submitted",
      })
      .select("id")
      .single();
    if (appError) throw new Error(appError.message);

    const { data: referral, error: refError } = await supabaseAdmin
      .from("reseller_referrals")
      .insert({
        reseller_id: resellerId,
        provider_application_id: app.id,
        company_name: data.companyName,
        property_name: data.propertyName,
        contact_person: data.contactPerson ?? null,
        contact_email: email,
        contact_phone: data.contactPhone ?? null,
        notes: data.notes ?? null,
        status: "invited",
      })
      .select("id")
      .single();
    if (refError) throw new Error(refError.message);

    const emailed = await sendMail({
      to: email,
      subject: `Join Grow-Link — ${data.companyName}`,
      html: `<p>Hi ${escapeHtml(data.contactPerson ?? data.companyName)},</p>
        <p>Your residence <strong>${escapeHtml(data.propertyName)}</strong> has been registered on Grow-Link.
        Create your provider account to manage applications, allocations, maintenance and billing.</p>
        <p><a href="${siteUrl()}/auth">Create your Grow-Link account</a></p>`,
    });

    return { referralId: referral.id as string, applicationId: app.id as string, emailed };
  });

/** Admin marks a batch of commissions as paid out to the reseller. */
export const markCommissionsPaid = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((input: { ids: string[] }) => {
    if (!Array.isArray(input?.ids) || input.ids.length === 0) {
      throw new Error("Select at least one commission.");
    }
    return { ids: input.ids.slice(0, 500) };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error, count } = await supabaseAdmin
      .from("reseller_commissions")
      .update({ status: "paid", paid_at: new Date().toISOString() }, { count: "exact" })
      .in("id", data.ids)
      .neq("status", "paid");
    if (error) throw new Error(error.message);
    return { updated: count ?? 0 };
  });

/**
 * Returns the caller's referral code, generating a unique one on first use so
 * every reseller can share a link tied to their account.
 */
export const ensureResellerCode = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const resellerId = await requireReseller(context as unknown as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: row, error } = await supabaseAdmin
      .from("resellers")
      .select("id, code, full_name, company")
      .eq("id", resellerId)
      .single();
    if (error) throw new Error(error.message);
    if (row.code) return { code: row.code as string, created: false };

    const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const seed =
      String(row.company ?? row.full_name ?? "GL")
        .toUpperCase()
        .replace(/[^A-Z]/g, "")
        .slice(0, 4) || "GL";

    for (let attempt = 0; attempt < 8; attempt += 1) {
      let suffix = "";
      for (let i = 0; i < 4; i += 1) {
        suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
      }
      const candidate = `${seed}-${suffix}`;
      const { data: updated, error: updateError } = await supabaseAdmin
        .from("resellers")
        .update({ code: candidate, updated_at: new Date().toISOString() })
        .eq("id", resellerId)
        .is("code", null)
        .select("code")
        .maybeSingle();
      if (!updateError && updated?.code) return { code: updated.code as string, created: true };
      // Someone else took the code (unique clash) or set it first — re-read.
      const { data: fresh } = await supabaseAdmin
        .from("resellers")
        .select("code")
        .eq("id", resellerId)
        .maybeSingle();
      if (fresh?.code) return { code: fresh.code as string, created: false };
    }
    throw new Error("Could not generate a referral code. Please try again.");
  });
