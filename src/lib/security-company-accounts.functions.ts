import { createServerFn } from "@tanstack/react-start";
import { escapeHtml } from "@/lib/html-escape";
import {
  requireSessionAuth,
  type AuthenticatedSessionContext,
} from "@/lib/session-auth-middleware";
import { sendSesEmail } from "@/server/email/ses.server";

/**
 * Control-room logins for U-Alert security companies. A login gets no app role —
 * only membership of one company, which lets it see and respond to emergency
 * alerts from residences that chose that company. Only Grow-Link staff create them.
 */

const UUID = /^[0-9a-f-]{36}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function siteUrl(): string {
  return (
    process.env["APP_BASE_URL"] ||
    process.env["PUBLIC_SITE_URL"] ||
    "https://grow-link.co.za"
  ).replace(/\/$/, "");
}

async function sendMail(args: { to: string; subject: string; html: string }): Promise<boolean> {
  try {
    await sendSesEmail({ to: [args.to], subject: args.subject, text: "", html: args.html });
    return true;
  } catch (err) {
    console.error("security login email error", err);
    return false;
  }
}

export const createSecurityCompanyLogin = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((input: { companyId: string; fullName: string; email: string }) => {
    const companyId = String(input?.companyId ?? "").trim();
    const fullName = String(input?.fullName ?? "")
      .trim()
      .slice(0, 120);
    const email = String(input?.email ?? "")
      .trim()
      .toLowerCase();
    if (!UUID.test(companyId)) throw new Error("Choose a security company.");
    if (fullName.length < 2) throw new Error("Enter the person's full name.");
    if (!EMAIL.test(email)) throw new Error("Enter a valid email address.");
    return { companyId, fullName, email };
  })
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as AuthenticatedSessionContext;
    const { data: isStaff } = await ctx.supabase.rpc("is_portfolio_admin");
    if (isStaff !== true)
      throw new Error("Only Grow-Link staff can create security company logins.");
    const { data: company } = await ctx.supabase
      .from("security_companies")
      .select("id, name, status")
      .eq("id", data.companyId)
      .maybeSingle();
    if (!company) throw new Error("This security company was not found.");
    if (company.status !== "active")
      throw new Error("Reactivate this company before adding logins.");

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
      .from("security_company_members")
      .upsert(
        {
          company_id: company.id,
          user_id: userId,
          email: data.email,
          full_name: data.fullName,
          created_by: ctx.userId,
        },
        { onConflict: "company_id,user_id" },
      );
    if (memberError) throw new Error(memberError.message);

    let signInUrl = `${siteUrl()}/security-portal`;
    const link = await supabaseAdmin.auth.admin.generateLink({
      type: invited ? "invite" : "magiclink",
      email: data.email,
      options: { redirectTo: `${siteUrl()}/reset-password` },
    });
    if (link.data?.properties?.action_link) signInUrl = link.data.properties.action_link;

    const emailed = await sendMail({
      to: data.email,
      subject: `Your U-Alert control-room login for ${company.name}`,
      html: `<p>Hi ${escapeHtml(data.fullName)},</p>
        <p>Grow-Link has given <strong>${escapeHtml(company.name)}</strong> a U-Alert control-room login.
        When a student at a residence that uses your company presses the emergency button, the alert appears in your control room with the residence, room and location.
        You accept it, say who is responding and when they'll arrive, mark arrival and close it with a note. The student and the residence team see each step.</p>
        <p><a href="${signInUrl}">Set your password and sign in</a></p>
        <p>Next time, sign in at ${siteUrl()}/security-portal and keep that page open in the control room.</p>
        <p style="color:#666">This link can only be used once and expires 24 hours after it was sent.</p>`,
    });
    return { invited, emailed, link: emailed ? null : signInUrl };
  });
