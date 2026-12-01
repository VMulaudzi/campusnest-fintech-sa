import { createServerFn } from "@tanstack/react-start";
import { escapeHtml } from "@/lib/html-escape";
import { requireSessionAuth, type AuthenticatedSessionContext } from "@/lib/session-auth-middleware";
import { sendSesEmail } from "@/server/email/ses.server";

/**
 * Partner logins for the Graduate & Alumni Office. A partner login gets no app
 * role — only membership of one partner, which lets it submit opportunities
 * that the university must approve before students see them.
 */

const UUID = /^[0-9a-f-]{36}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function siteUrl(): string {
  return (process.env['APP_BASE_URL'] || process.env['PUBLIC_SITE_URL'] || "https://grow-link.co.za").replace(/\/$/, "");
}

async function sendMail(args: { to: string; subject: string; html: string }): Promise<boolean> {
  try {
    await sendSesEmail({ to: [args.to], subject: args.subject, text: "", html: args.html });
    return true;
  } catch {
    return false;
  }
}

/** The caller must run the alumni office of the partner's institution. Returns the partner. */
async function assertOfficeOfPartner(ctx: AuthenticatedSessionContext, partnerId: string) {
  const { data: partner } = await ctx.supabase
    .from("alumni_partners")
    .select("id, name, university_id")
    .eq("id", partnerId)
    .maybeSingle();
  if (!partner) throw new Error("This partner was not found.");
  const { data: ok } = await ctx.supabase.rpc("can_manage_alumni", { _university_id: partner.university_id });
  if (ok !== true) throw new Error("You cannot manage logins for this partner.");
  return partner;
}

export const createPartnerLogin = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((input: { partnerId: string; fullName: string; email: string }) => {
    const partnerId = String(input?.partnerId ?? "").trim();
    const fullName = String(input?.fullName ?? "").trim();
    const email = String(input?.email ?? "").trim().toLowerCase();
    if (!UUID.test(partnerId)) throw new Error("Choose a partner.");
    if (fullName.length < 2) throw new Error("Enter the person's full name.");
    if (!EMAIL.test(email)) throw new Error("Enter a valid email address.");
    return { partnerId, fullName, email };
  })
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as AuthenticatedSessionContext;
    const partner = await assertOfficeOfPartner(ctx, data.partnerId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let userId: string | null = null;
    let invited = false;
    const created = await supabaseAdmin.auth.admin.inviteUserByEmail(data.email, {
      redirectTo: `${siteUrl()}/reset-password`,
      data: { full_name: data.fullName },
    });
    if (created.error) {
      const { data: list } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const match = list?.users?.find((u) => (u.email ?? "").toLowerCase() === data.email);
      if (!match) throw new Error(created.error.message || "Could not create the login.");
      userId = match.id;
    } else {
      userId = created.data.user?.id ?? null;
      invited = true;
    }
    if (!userId) throw new Error("Could not create the login.");

    const { error: memberError } = await supabaseAdmin
      .from("alumni_partner_members")
      .upsert(
        { partner_id: partner.id, user_id: userId, email: data.email, full_name: data.fullName, created_by: ctx.userId },
        { onConflict: "partner_id,user_id" },
      );
    if (memberError) throw new Error(memberError.message);

    let signInUrl = `${siteUrl()}/partner-portal`;
    const link = await supabaseAdmin.auth.admin.generateLink({
      type: invited ? "invite" : "magiclink",
      email: data.email,
      options: { redirectTo: `${siteUrl()}/reset-password` },
    });
    if (link.data?.properties?.action_link) signInUrl = link.data.properties.action_link;

    const { data: uni } = await supabaseAdmin.from("universities").select("name").eq("id", partner.university_id).maybeSingle();
    const uniName = uni?.name ?? "the university";
    const emailed = await sendMail({
      to: data.email,
      subject: `Post opportunities for ${uniName} graduates on Grow-Link`,
      html: `<p>Hi ${escapeHtml(data.fullName)},</p>
        <p>${escapeHtml(uniName)}'s Graduate &amp; Alumni Office has given <strong>${escapeHtml(partner.name)}</strong> a Grow-Link partner login.
        You can post jobs, internships, bursaries and other opportunities. The university reviews each post before students and graduates see it.</p>
        <p><a href="${signInUrl}">Set your password and sign in</a></p>
        <p>Next time, sign in at ${siteUrl()}/partner-portal.</p>
        <p style="color:#666">This link can only be used once and expires 24 hours after it was sent.</p>`,
    });

    return { invited, emailed, link: emailed ? null : signInUrl };
  });

export const sendPartnerLoginReset = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((input: { partnerId: string; memberId: string }) => {
    const partnerId = String(input?.partnerId ?? "").trim();
    const memberId = String(input?.memberId ?? "").trim();
    if (!UUID.test(partnerId) || !UUID.test(memberId)) throw new Error("Choose a partner login.");
    return { partnerId, memberId };
  })
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as AuthenticatedSessionContext;
    await assertOfficeOfPartner(ctx, data.partnerId);
    // Only logins already attached to this partner can be reset from here.
    const { data: member } = await ctx.supabase
      .from("alumni_partner_members")
      .select("email")
      .eq("id", data.memberId)
      .eq("partner_id", data.partnerId)
      .maybeSingle();
    if (!member) throw new Error("This login is not attached to this partner.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: link, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: member.email,
      options: { redirectTo: `${siteUrl()}/reset-password` },
    });
    if (error) throw new Error(error.message);
    const url = link?.properties?.action_link;
    if (!url) throw new Error("Could not create a reset link.");
    const emailed = await sendMail({
      to: member.email,
      subject: "Reset your Grow-Link partner password",
      html: `<p>Use the link below to set a new password, then sign in at ${siteUrl()}/partner-portal.</p>
        <p><a href="${url}">Set a new password</a></p>`,
    });
    return { emailed, link: emailed ? null : url };
  });
